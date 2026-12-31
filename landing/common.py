"""Shared pieces of every page: data, assets, head, header and footer. Standard library only."""

import hashlib
import html
import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
ASSET_PREFIX = "/landing-assets/"
LANGS = ("ru", "en")
OG_LOCALE = {"ru": "ru_RU", "en": "en_US"}
YEAR = 2026
PAGES = ("home", "features", "pricing", "contacts")

# Network ids match icon file names. Meta networks carry an asterisk when meta_star is set.
NETWORKS = {
    "now": ("facebook", "instagram", "threads", "youtube", "tiktok", "pinterest"),
    "own": ("bluesky", "wordpress", "medium", "devto", "hashnode", "lemmy", "nostr"),
    "soon": ("vk", "telegram", "linkedin", "x"),
}
NETWORK_NAMES = {
    "facebook": "Facebook", "instagram": "Instagram", "threads": "Threads",
    "youtube": "YouTube", "tiktok": "TikTok", "pinterest": "Pinterest",
    "bluesky": "Bluesky", "wordpress": "WordPress", "medium": "Medium",
    "devto": "Dev.to", "hashnode": "Hashnode", "lemmy": "Lemmy", "nostr": "Nostr",
    "vk": "VK", "telegram": "Telegram", "linkedin": "LinkedIn", "x": "X",
}
LOCAL_NAMES = {"ru": {"vk": "ВКонтакте"}}
META_NETWORKS = ("facebook", "instagram", "threads")

# Hero mock: (day column, vertical slot, networks) for each of mock.posts.
MOCK_SLOTS = (
    (0, 0, ("instagram", "facebook")),
    (1, 2, ("threads",)),
    (2, 1, ("instagram", "youtube")),
    (3, 0, ("facebook", "pinterest")),
    (4, 1, ("tiktok", "youtube")),
)


def esc(value):
    return html.escape(str(value), quote=True)


def digest(data):
    return hashlib.sha256(data).hexdigest()[:10]


class Assets:
    """Copies files into dist/assets and returns versioned absolute URLs."""

    def __init__(self, out):
        self.out = out
        self.urls = {}

    def add_bytes(self, name, data):
        target = self.out / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        self.urls[name] = f"{ASSET_PREFIX}{name}?v={digest(data)}"
        return self.urls[name]

    def add(self, name, source):
        return self.add_bytes(name, source.read_bytes())


def network_label(c, key):
    name = LOCAL_NAMES.get(c["lang"], {}).get(key, NETWORK_NAMES[key])
    return name + "*" if c["meta_star"] and key in META_NETWORKS else name


def icon_img(assets, key, size, lazy=True):
    loading = ' loading="lazy"' if lazy else ""
    return (f'<img class="ni" src="{assets.urls[f"icons/{key}.png"]}" alt="" '
            f'width="{size}" height="{size}"{loading} decoding="async">')


def load(lang):
    return json.loads((ROOT / "content" / f"{lang}.json").read_text(encoding="utf-8"))


def page_path(c, page):
    """Address of a page on the site of its language."""
    return "/" if page == "home" else f"/{c[page]['slug']}/"


def page_file(c, page):
    return f"{c['lang']}.html" if page == "home" else f"{c['lang']}-{c[page]['slug']}.html"


def requisites(lang):
    """Seller's details: personal data, so the file stays out of the public repository."""
    path = ROOT / f"requisites.{lang}.txt"
    return path.read_text(encoding="utf-8").split("\n") if path.exists() else []


def webp_size(path):
    """Width and height from the header of a WebP file."""
    data = path.read_bytes()[:30]
    kind = data[12:16]
    if kind == b"VP8 ":
        width, height = struct.unpack("<HH", data[26:30])
        return width & 0x3FFF, height & 0x3FFF
    if kind == b"VP8L":
        bits = int.from_bytes(data[21:25], "little")
        return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    if kind == b"VP8X":
        return int.from_bytes(data[24:27], "little") + 1, int.from_bytes(data[27:30], "little") + 1
    raise ValueError(f"not a WebP file: {path}")


def login_link(c, classes):
    """One link for visitors and another for signed-in people: the web server picks it (Caddy templates)."""
    return ('{{if .Cookie "auth"}}'
            f'<a class="{classes}" href="/launches">{esc(c["open_app"])}</a>'
            "{{else}}"
            f'<a class="{classes}" href="{esc(c["login_url"])}">{esc(c["login"])}</a>'
            "{{end}}")


def cta_link(c, classes):
    return f'<a class="{classes}" href="{esc(c["cta_url"])}">{esc(c["cta"])}</a>'


def head(c, assets, meta, path, alternates):
    """meta has title and description; alternates are (hreflang, address) pairs."""
    url = c["host"] + path
    subsets = ("latin", "cyrillic") if c["lang"] == "ru" else ("latin",)
    preloads = "".join(
        f'<link rel="preload" href="{assets.urls[f"fonts/{family}-{subset}.woff2"]}" '
        'as="font" type="font/woff2" crossorigin>\n'
        for family in ("geologica", "onest") for subset in subsets
    )
    links = "".join(f'<link rel="alternate" hreflang="{code}" href="{esc(href)}">\n' for code, href in alternates)
    og_image = c["host"] + assets.urls[f"og-{c['lang']}.png"]
    tags = (
        ("og:type", "website"), ("og:site_name", "Brandiome Social"),
        ("og:locale", OG_LOCALE[c["lang"]]), ("og:title", meta["title"]),
        ("og:description", meta["description"]), ("og:url", url),
        ("og:image", og_image), ("og:image:width", "1200"), ("og:image:height", "630"),
    )
    og = "".join(f'<meta property="{k}" content="{esc(v)}">\n' for k, v in tags)
    return f"""<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(meta["title"])}</title>
<meta name="description" content="{esc(meta["description"])}">
<link rel="canonical" href="{esc(url)}">
{links}{og}<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#f5f6f8">
<link rel="icon" href="{assets.urls["favicon.svg"]}" type="image/svg+xml">
{preloads}<link rel="stylesheet" href="{assets.urls["site.css"]}">
</head>"""


def header(c, logo, current=None):
    def item(page, label):
        mark = ' aria-current="page"' if page == current else ""
        return f'<li><a href="{esc(page_path(c, page))}"{mark}>{esc(label)}</a></li>'

    nav = "".join(item(page, label) for page, label in c["menu"])
    return f"""<a class="skip" href="#main">{esc(c["skip"])}</a>
<header class="top"><div class="wrap top-in">
<a class="brand" href="/">{logo}<span class="brand-word">Social</span></a>
<nav class="top-nav" aria-label="{esc(c["menu_label"])}"><ul>{nav}</ul></nav>
<div class="top-actions">{login_link(c, "btn btn-ghost btn-sm")}{cta_link(c, "btn btn-primary btn-sm top-cta")}</div>
</div></header>"""


def seller_lines(c):
    """Requisites for the footer and contacts: the legal status goes before the name."""
    lines = [line.strip() for line in requisites(c["lang"]) if line.strip()]
    status = c.get("seller_status")
    return [f"{status} {lines[0]}", *lines[1:]] if status and lines else lines


def footer(c, logo):
    links = "".join(f'<li><a href="{esc(href)}">{esc(label)}</a></li>' for label, href in c["foot"])
    legal = f'<p class="legal">{esc(c["legal"])}</p>' if c["legal"] else ""
    seller = "<br>".join(esc(line) for line in seller_lines(c))
    seller = f'<p class="copy requisites">{seller}</p>' if seller else ""
    return f"""<footer class="foot"><div class="wrap">
<div class="foot-top"><a class="brand" href="/">{logo}<span class="brand-word">Social</span></a><ul class="foot-links">{links}</ul></div>
{legal}{seller}<p class="copy">© {YEAR} Brandiome</p>
</div></footer>"""


def document(c, head_html, logo, body, current=None):
    return (f'<!doctype html>\n<html lang="{c["lang"]}">\n{head_html}\n<body>\n{header(c, logo, current)}\n'
            f'<main id="main">\n{body}\n</main>\n{footer(c, logo)}\n</body>\n</html>\n')
