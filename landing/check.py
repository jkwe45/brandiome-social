#!/usr/bin/env python3
"""Verify the built site in dist/. Exits non-zero on any failure."""

import re
import sys
from html.parser import HTMLParser
from urllib.parse import urlsplit

from build import ROBOTS_DISALLOW
from common import (ASSET_PREFIX, DIST, LANGS, NETWORKS, PAGES, load, network_label, page_file, page_path,
                    requisites)
from legal import legal_docs

# Hosts a page may link to; anything else is treated as a typo or an unwanted external link.
ALLOWED_HOSTS = {"social.brandiome.com", "social.brandiome.ru", "brandiome.com", "brandiome.ru", "github.com",
                 # linked from the legal pages
                 "www.youtube.com", "policies.google.com", "security.google.com", "developers.google.com"}
# the only template allowed in a page: the web server picks a link for visitors or for signed-in people
LOGIN_TEMPLATE = re.compile(r'\{\{if \.Cookie "auth"\}\}(<a [^{}]*?</a>)\{\{else\}\}(<a [^{}]*?</a>)\{\{end\}\}')
META_NAMES = re.compile(r"(?:Facebook|Instagram|Threads)(?![*\w])")


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.tags = []
        self.text = []
        self.title = ""
        self.headings = []
        self._in_title = False
        self.mock_depth = 0
        self.mock_focusable = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.tags.append((tag, attrs))
        self._in_title = tag == "title"
        if re.fullmatch(r"h[1-6]", tag):
            self.headings.append(int(tag[1]))
        if self.mock_depth or "mock" in (attrs.get("class") or "").split():
            if tag in ("a", "button", "input", "select", "textarea", "summary") or "tabindex" in attrs:
                self.mock_focusable.append(tag)
            if tag not in ("img", "br", "input"):
                self.mock_depth += 1

    def handle_startendtag(self, tag, attrs):
        self.tags.append((tag, dict(attrs)))

    def handle_endtag(self, tag):
        self._in_title = False
        if self.mock_depth:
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


def site_paths(c):
    return [page_path(c, page) for page in PAGES] + [f"/{doc['slug']}/" for doc in legal_docs(c["lang"])]


def check_head(page, c, meta, path, alternates, fail):
    url = c["host"] + path
    if len(page.all("h1")) != 1:
        fail("expected exactly one h1")
    if any(b > a + 1 for a, b in zip([0, *page.headings], page.headings)):
        fail(f"heading levels skip: {page.headings}")
    if page.title != meta["title"]:
        fail("title mismatch")
    if [a.get("content") for a in page.all("meta", name="description")] != [meta["description"]]:
        fail("description mismatch")
    if [a.get("href") for a in page.all("link", rel="canonical")] != [url]:
        fail("canonical mismatch")
    found = {a.get("hreflang"): a.get("href") for a in page.all("link", rel="alternate")}
    if found != alternates:
        fail(f"hreflang mismatch: {found}")
    og = {a["property"]: a.get("content") for a in page.all("meta") if "property" in a}
    for key, value in (("og:type", "website"), ("og:title", meta["title"]),
                       ("og:description", meta["description"]), ("og:url", url)):
        if og.get(key) != value:
            fail(f"bad {key}")
    image = og.get("og:image", "")
    if not (image.startswith(c["host"] + ASSET_PREFIX) and asset_exists(image)):
        fail(f"bad og:image {image}")


def check_links(page, raw, c, fail):
    ids = [a["id"] for _, a in page.tags if "id" in a]
    if len(ids) != len(set(ids)):
        fail("duplicate ids")
    for ref in re.findall(r"""%s[^"'\s)]+""" % ASSET_PREFIX, raw):
        if not asset_exists(ref):
            fail(f"missing asset {ref}")
    for tag, attrs in page.tags:
        # everything a browser loads must come from our own assets
        loaded = [attrs.get("src"), attrs.get("srcset")]
        if tag == "link" and attrs.get("rel") in ("stylesheet", "preload", "icon"):
            loaded.append(attrs.get("href"))
        for url in filter(None, loaded):
            if not asset_exists(url):
                fail(f"external or missing resource in <{tag}>: {url}")
        url = attrs.get("href") if tag == "a" else None
        if url is None:
            continue
        if url.startswith("#"):
            if url[1:] not in ids:
                fail(f"missing anchor {url}")
        elif url in site_paths(c) or url.startswith("mailto:") or url in (c["login_url"], "/launches"):
            continue
        else:
            parts = urlsplit(url)
            if parts.scheme != "https" or parts.hostname not in ALLOWED_HOSTS:
                fail(f"bad link: {url}")


def check_meta_asterisk(page, c, fail):
    values = [v or "" for _, a in page.tags for k, v in a.items() if k in ("alt", "content", "aria-label", "title")]
    # the footnote itself names the company's networks after its own asterisk
    body = " ".join(["".join(page.text), *values]).replace(c["legal"], "")
    if META_NAMES.search(body):
        fail("Meta network named without an asterisk")
    if c["legal"] not in "".join(page.text):
        fail("legal footnote missing")


def check_common(page, raw, c, current, fail):
    """What every page has: menu, seller details, sized images, no scripts, the asterisk rule."""
    for name, _ in c["menu"]:
        if not page.all("a", href=page_path(c, name)):
            fail(f"menu link missing: {name}")
    marked = [a.get("href") for _, a in page.tags if a.get("aria-current") == "page"]
    if marked != ([page_path(c, current)] if current in dict(c["menu"]) else []):
        fail(f"aria-current wrong: {marked}")
    if page.all("script") or any(k.startswith("on") for _, a in page.tags for k in a):
        fail("unexpected script")
    text = "".join(page.text)
    if any(line.strip() not in text for line in requisites(c["lang"])):
        fail("seller details missing")
    for img in page.all("img"):
        if "alt" not in img or not img.get("width") or not img.get("height"):
            fail(f"image without alt or size: {img.get('src')}")
    if page.mock_focusable:
        fail(f"focusable elements in mock: {page.mock_focusable}")
    if c["meta_star"]:
        check_meta_asterisk(page, c, fail)
    check_links(page, raw, c, fail)


def read_page(name, c, fail):
    """The page as the web server would send it to a visitor and to a signed-in person."""
    raw = (DIST / name).read_text(encoding="utf-8")
    pairs = LOGIN_TEMPLATE.findall(raw)
    if not pairs:
        fail("login template missing")
    for signed_in, visitor in pairs:
        if (f'href="/launches">{c["open_app"]}<' not in signed_in
                or f'href="{c["login_url"]}">{c["login"]}<' not in visitor):
            fail("login template has wrong links")
    variants = [LOGIN_TEMPLATE.sub(lambda m, i=i: m.group(i), raw) for i in (2, 1)]
    if any("{{" in v or "}}" in v for v in variants):
        fail("unexpected template syntax")
    for variant in variants:
        parsed = Page(variant)
        text = " ".join(parsed.text) + " ".join(v or "" for _, a in parsed.tags for v in a.values())
        if re.search(r"\{[a-zA-Z_]*\}", text):
            fail("unresolved placeholder")
    return variants


def expected_texts(c, page):
    p = c[page]
    if page == "home":
        values = [p["h1"], p["lead"], p["hero_note"], p["networks_note"], c["payment_note"]]
        values += [v for step in p["steps"] for v in step]
        values += [v for f in p["features"] for v in (f["h"], f["p"])]
        values += [network_label(c, key) for keys in NETWORKS.values() for key in keys]
    elif page == "features":
        blocks = [b for g in p["groups"] for b in g["blocks"]]
        values = [p["h1"], p["lead"], p["example_note"], p["mid_h"]] + [g["h"] for g in p["groups"]]
        values += [v for b in blocks for v in (b["h"], b["p"], *b.get("l", ()))]
    elif page == "pricing":
        values = [p["h1"], p["lead"], c["payment_note"]] + [name for name, _ in p["rows"]]
        values += [v for plan in c["plans"] for v in (plan["name"], plan["for"], *plan["l"])]
    else:
        values = [p["h1"], p["lead"], c["email"], *p["write"]]
    return values + [v for item in p.get("faq", ()) for v in item]


def wanted_links(c, page):
    links = {
        "home": [page_path(c, "features"), page_path(c, "pricing"), c["cta_url"]],
        "features": [c["cta_url"]] + [f"#{g['id']}" for g in c["features"]["groups"]],
        "pricing": [c["cta_url"]],
        "contacts": [c["cta_url"], "mailto:" + c["email"]] + [href for _, href in c["foot"][1:3]],
    }[page]
    return links + [href for _, href in c["foot"]]


def check_page(lang, name, errors):
    def fail(message):
        errors.append(f"{lang}/{name}: {message}")

    c = load(lang)
    others = {code: load(code) for code in LANGS}
    alternates = {code: other["host"] + page_path(other, name) for code, other in others.items()}
    alternates["x-default"] = alternates["en"]
    for raw in read_page(page_file(c, name), c, fail):
        page = Page(raw)
        check_head(page, c, c[name], page_path(c, name), alternates, fail)
        check_common(page, raw, c, name, fail)
        text = "".join(page.text)
        for value in expected_texts(c, name):
            if value not in text:
                fail(f"text not rendered: {value}")
        if len(page.all("details")) != len(c[name].get("faq", ())):
            fail("faq count mismatch")
        for url in wanted_links(c, name):
            if not page.all("a", href=url):
                fail(f"link not rendered: {url}")


def check_legal(lang, doc, errors):
    def fail(message):
        errors.append(f"{lang}/{doc['slug']}: {message}")

    c = load(lang)
    path = f"/{doc['slug']}/"
    alternates = {lang: c["host"] + path, "en": doc["original"], "x-default": doc["original"]}
    for raw in read_page(f"{lang}-{doc['slug']}.html", c, fail):
        page = Page(raw)
        check_head(page, c, doc, path, alternates, fail)
        check_common(page, raw, c, None, fail)
        text = "".join(page.text)
        for section in doc["sections"]:
            for value in [section["h"], *section.get("p", ()), *section.get("l", ())]:
                if any(part not in text for part in value.split("{email}")):
                    fail(f"text not rendered: {value}")


def check_site(lang, errors):
    def fail(message):
        errors.append(f"{lang}: {message}")

    c = load(lang)
    robots = (DIST / f"robots-{lang}.txt").read_text(encoding="utf-8").splitlines()
    for line in ["Allow: /", f"Sitemap: {c['host']}/sitemap.xml"] + [f"Disallow: {p}" for p in ROBOTS_DISALLOW]:
        if line not in robots:
            fail(f"robots missing line: {line}")
    blocked = [p for p in site_paths(c) if any(p.startswith(rule) for rule in ROBOTS_DISALLOW)]
    if blocked:
        fail(f"robots block pages of the site: {blocked}")
    sitemap = (DIST / f"sitemap-{lang}.xml").read_text(encoding="utf-8")
    if re.findall(r"<loc>(.*?)</loc>", sitemap) != [c["host"] + path for path in site_paths(c)]:
        fail("sitemap must list every page")
    for name in PAGES:
        check_page(lang, name, errors)
    for doc in legal_docs(lang):
        check_legal(lang, doc, errors)


def check_assets(errors):
    css = (DIST / "assets" / "site.css").read_text(encoding="utf-8")
    for ref in re.findall(r"url\(([^)]+)\)", css):
        if not asset_exists(ref.strip("'\"")):
            errors.append(f"css: missing or relative url {ref}")
    for shot in (DIST / "assets" / "shots").rglob("*.webp"):
        if shot.stat().st_size > 120 * 1024:
            errors.append(f"picture over 120 KB: {shot.name}")


def main():
    errors = []
    for lang in LANGS:
        check_site(lang, errors)
    check_assets(errors)
    for message in sorted(set(errors)):
        sys.stderr.write(f"FAIL {message}\n")
    if errors:
        return 1
    for lang in LANGS:
        c = load(lang)
        names = [page_file(c, page) for page in PAGES] + [f"{lang}-{d['slug']}.html" for d in legal_docs(lang)]
        sizes = ", ".join(f"{n} {(DIST / n).stat().st_size / 1024:.0f} KB" for n in names)
        sys.stdout.write(f"OK {lang}: {sizes}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
