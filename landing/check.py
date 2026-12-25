#!/usr/bin/env python3
"""Verify the built landing pages in dist/. Exits non-zero on any failure."""

import re
import sys
from html.parser import HTMLParser
from urllib.parse import urlsplit

from build import ASSET_PREFIX, DIST, LANGS, NETWORKS, ROBOTS_DISALLOW, legal_docs, load, network_label, requisites

# Hosts the page may link to; anything else is treated as a typo or an unwanted external link.
ALLOWED_HOSTS = {"social.brandiome.com", "social.brandiome.ru", "brandiome.com", "brandiome.ru", "github.com",
                 # linked from the legal pages
                 "www.youtube.com", "policies.google.com", "security.google.com", "developers.google.com"}
INTERNAL = {"/terms/", "/privacy/", "/#features", "/#networks", "/#pricing", "/#faq"}
VOID = {"meta", "link", "img", "br", "input", "path", "circle"}


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.tags = []
        self.text = []
        self.title = ""
        self._in_title = False
        self.mock_depth = 0
        self.mock_focusable = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.tags.append((tag, attrs))
        self._in_title = tag == "title"
        if self.mock_depth or "mock" in (attrs.get("class") or "").split():
            if tag in ("a", "button", "input", "select", "textarea", "summary") or "tabindex" in attrs:
                self.mock_focusable.append(tag)
            if tag not in VOID:
                self.mock_depth += 1

    def handle_startendtag(self, tag, attrs):
        self.tags.append((tag, dict(attrs)))

    def handle_endtag(self, tag):
        self._in_title = False
        if self.mock_depth and tag not in VOID:
            self.mock_depth -= 1

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        self.text.append(data)

    def all(self, tag_name, /, **match):
        return [a for t, a in self.tags if t == tag_name and all(a.get(k) == v for k, v in match.items())]


def asset_exists(url):
    path = urlsplit(url).path
    return path.startswith(ASSET_PREFIX) and (DIST / "assets" / path[len(ASSET_PREFIX):]).is_file()


def check_head(page, c, fail):
    home = c["host"] + "/"
    if len(page.all("h1")) != 1:
        fail("expected exactly one h1")
    if page.title != c["title"]:
        fail("title mismatch")
    if [a.get("content") for a in page.all("meta", name="description")] != [c["description"]]:
        fail("description mismatch")
    if [a.get("href") for a in page.all("link", rel="canonical")] != [home]:
        fail("canonical mismatch")
    alternates = {a.get("hreflang"): a.get("href") for a in page.all("link", rel="alternate")}
    hosts = {lang: load(lang)["host"] + "/" for lang in LANGS}
    if alternates != {"ru": hosts["ru"], "en": hosts["en"], "x-default": hosts["en"]}:
        fail(f"hreflang mismatch: {alternates}")
    og = {a["property"]: a.get("content") for a in page.all("meta") if "property" in a}
    for key in ("og:type", "og:title", "og:description", "og:url", "og:image"):
        if not og.get(key):
            fail(f"missing {key}")
    image = og.get("og:image", "")
    if not (image.startswith(c["host"] + ASSET_PREFIX) and asset_exists(image)):
        fail(f"bad og:image {image}")


def check_links(page, raw, fail):
    ids = [a["id"] for _, a in page.tags if "id" in a]
    if len(ids) != len(set(ids)):
        fail("duplicate ids")
    for ref in re.findall(r"""%s[^"'\s)]+""" % ASSET_PREFIX, raw):
        if not asset_exists(ref):
            fail(f"missing asset {ref}")
    for tag, attrs in page.tags:
        for name in ("href", "src"):
            url = attrs.get(name)
            if url is None:
                continue
            if url.startswith("#"):
                if url[1:] not in ids:
                    fail(f"missing anchor {url}")
            elif url == "/" or url.startswith((ASSET_PREFIX, "mailto:")) or url in INTERNAL:
                continue
            else:
                parts = urlsplit(url)
                if parts.scheme != "https" or parts.hostname not in ALLOWED_HOSTS:
                    fail(f"bad external link in <{tag}>: {url}")


def check_content(page, c, fail):
    text = "".join(page.text)
    expected = [c["h1"], c["lead"], c["hero_note"], c["networks_note"], c["pricing_note"], c["final_h"]]
    expected += [value for step in c["steps"] for value in step]
    expected += [value for f in c["features"] for value in (f["h"], f["p"])]
    expected += [value for p in c["plans"] for value in [p["name"], p["for"], p["m"], p.get("y", "")] + p["l"]]
    expected += [value for item in c["faq"] for value in item]
    expected += [network_label(c, key) for keys in NETWORKS.values() for key in keys]
    expected += [c["legal"]] if c["legal"] else []
    for value in expected:
        if value not in text:
            fail(f"text not rendered: {value}")
    if len(page.all("details")) != len(c["faq"]):
        fail("faq count mismatch")
    if sum("data-network" in a for _, a in page.tags) != sum(map(len, NETWORKS.values())):
        fail("network count mismatch")
    for url in [c["login_url"], c["cta_url"], "mailto:" + c["email"]] + [href for _, href in c["foot"]]:
        if not page.all("a", href=url):
            fail(f"link not rendered: {url}")
    if re.search(r"\{[a-zA-Z_]*\}", text + " ".join(v or "" for _, a in page.tags for v in a.values())):
        fail("unresolved placeholder")
    if page.mock_focusable:
        fail(f"focusable elements in mock: {page.mock_focusable}")
    if page.all("script"):
        fail("unexpected script")


def check_legal(lang, c, doc, errors):
    def fail(message):
        errors.append(f"{lang}/{doc['slug']}: {message}")

    raw = (DIST / f"{lang}-{doc['slug']}.html").read_text(encoding="utf-8")
    page = Page(raw)
    text = "".join(page.text)
    if len(page.all("h1")) != 1 or page.title != doc["title"]:
        fail("h1 or title mismatch")
    if [a.get("href") for a in page.all("link", rel="canonical")] != [f"{c['host']}/{doc['slug']}/"]:
        fail("canonical mismatch")
    for section in doc["sections"]:
        for value in [section["h"], *section.get("p", ()), *section.get("l", ())]:
            if any(part not in text for part in value.split("{email}")):
                fail(f"text not rendered: {value}")
    if "{" in text:
        fail("unresolved placeholder")
    check_links(page, raw, fail)


def check_lang(lang, errors):
    def fail(message):
        errors.append(f"{lang}: {message}")

    c = load(lang)
    raw = (DIST / f"{lang}.html").read_text(encoding="utf-8")
    page = Page(raw)
    check_head(page, c, fail)
    check_links(page, raw, fail)
    check_content(page, c, fail)

    for name in [f"{lang}.html"] + [f"{lang}-{doc['slug']}.html" for doc in legal_docs(lang)]:
        built = (DIST / name).read_text(encoding="utf-8")
        for line in requisites(lang):
            if line not in built:
                fail(f"{name}: seller details missing")

    robots = (DIST / f"robots-{lang}.txt").read_text(encoding="utf-8").splitlines()
    wanted = ["Allow: /", f"Sitemap: {c['host']}/sitemap.xml"] + [f"Disallow: {p}" for p in ROBOTS_DISALLOW]
    for line in wanted:
        if line not in robots:
            fail(f"robots missing line: {line}")
    sitemap = (DIST / f"sitemap-{lang}.xml").read_text(encoding="utf-8")
    slugs = [doc["slug"] for doc in legal_docs(lang)]
    if re.findall(r"<loc>(.*?)</loc>", sitemap) != [f"{c['host']}/"] + [f"{c['host']}/{slug}/" for slug in slugs]:
        fail("sitemap must list / and the legal pages")
    for doc in legal_docs(lang):
        check_legal(lang, c, doc, errors)


def main():
    errors = []
    for lang in LANGS:
        check_lang(lang, errors)
    css = (DIST / "assets" / "site.css").read_text(encoding="utf-8")
    for ref in re.findall(r"url\(([^)]+)\)", css):
        if not asset_exists(ref.strip("'\"")):
            errors.append(f"css: missing or relative url {ref}")
    for message in errors:
        sys.stderr.write(f"FAIL {message}\n")
    if errors:
        return 1
    sizes = {lang: (DIST / f"{lang}.html").stat().st_size + len(css.encode()) for lang in LANGS}
    icons = sum(p.stat().st_size for p in (DIST / "assets" / "icons").iterdir())
    for lang, size in sizes.items():
        sys.stdout.write(f"OK {lang}: html+css+icons = {(size + icons) / 1024:.0f} KB (without fonts)\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
