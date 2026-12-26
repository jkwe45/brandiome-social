#!/usr/bin/env python3
"""Render the Brandiome Social site (ru + en) into dist/. Standard library only."""

import re
import shutil

from common import DIST, LANGS, PAGES, ROOT, Assets, document, esc, head, load, page_file, page_path
from contacts import contacts_body
from features import features_body
from home import home_body
from legal import legal_docs, legal_page
from pricing import pricing_body

# signed-in sections of the app and pages behind personal links
ROBOTS_DISALLOW = (
    "/auth", "/api/", "/start/", "/launches", "/inbox", "/approvals", "/approve/", "/channel-health",
    "/analytics", "/media", "/settings", "/billing", "/agents", "/automations", "/plugs", "/third-party",
    "/admin", "/integrations", "/p/", "/invite", "/oauth/", "/provider/", "/modal/", "/delete-account/",
)


def collect_assets(assets):
    for font in sorted((ROOT / "fonts").glob("*.woff2")):
        assets.add(f"fonts/{font.name}", font)
    for icon in sorted((ROOT / "icons").glob("*.png")):
        assets.add(f"icons/{icon.name}", icon)
    assets.add("favicon.svg", ROOT / "src" / "favicon.svg")
    for lang in LANGS:
        assets.add(f"og-{lang}.png", ROOT / "og" / f"{lang}.png")
    for shot in sorted((ROOT / "shots").glob("*/*.webp")):
        assets.add(f"shots/{shot.parent.name}/{shot.name}", shot)
    css = (ROOT / "src" / "styles.css").read_text(encoding="utf-8")
    css = re.sub(r"url\((fonts/[\w.-]+)\)", lambda m: f"url({assets.urls[m.group(1)]})", css)
    assets.add_bytes("site.css", css.encode("utf-8"))


def render(c, assets, logo, page):
    body = {
        "home": lambda: home_body(c, assets),
        "features": lambda: features_body(c, assets),
        "pricing": lambda: pricing_body(c),
        "contacts": lambda: contacts_body(c),
    }[page]()
    contents = {lang: load(lang) for lang in LANGS}
    hosts = {lang: other["host"] + page_path(other, page) for lang, other in contents.items()}
    alternates = (("ru", hosts["ru"]), ("en", hosts["en"]), ("x-default", hosts["en"]))
    return document(c, head(c, assets, c[page], page_path(c, page), alternates), logo, body, page)


def robots(c):
    rules = "".join(f"Disallow: {path}\n" for path in ROBOTS_DISALLOW)
    return f"User-agent: *\nAllow: /\n{rules}\nSitemap: {c['host']}/sitemap.xml\n"


def sitemap(c):
    paths = [page_path(c, page) for page in PAGES] + [f"/{doc['slug']}/" for doc in legal_docs(c["lang"])]
    urls = "".join(f'  <url><loc>{esc(c["host"] + path)}</loc></url>\n' for path in paths)
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            f"{urls}</urlset>\n")


def outputs(lang, assets, logo):
    c = load(lang)
    pages = {page_file(c, page): render(c, assets, logo, page) for page in PAGES}
    legal = {f"{lang}-{doc['slug']}.html": legal_page(c, assets, logo, doc) for doc in legal_docs(lang)}
    return {**pages, **legal, f"robots-{lang}.txt": robots(c), f"sitemap-{lang}.xml": sitemap(c)}


def build():
    shutil.rmtree(DIST, ignore_errors=True)
    assets = Assets(DIST / "assets")
    collect_assets(assets)
    logo = (ROOT / "src" / "logo.svg").read_text(encoding="utf-8").strip()
    for lang in LANGS:
        for name, text in outputs(lang, assets, logo).items():
            (DIST / name).write_text(text, encoding="utf-8")


if __name__ == "__main__":
    build()
