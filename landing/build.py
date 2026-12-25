#!/usr/bin/env python3
"""Render the Brandiome Social landing page (ru + en) into dist/. Standard library only."""

import hashlib
import html
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
ASSET_PREFIX = "/landing-assets/"
LANGS = ("ru", "en")
OG_LOCALE = {"ru": "ru_RU", "en": "en_US"}
YEAR = 2026
CONTACT_EMAIL = "hello@brandiome.com"
ROBOTS_DISALLOW = ("/auth", "/api/", "/launches")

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


def collect_assets(assets):
    for font in sorted((ROOT / "fonts").glob("*.woff2")):
        assets.add(f"fonts/{font.name}", font)
    for icon in sorted((ROOT / "icons").glob("*.png")):
        assets.add(f"icons/{icon.name}", icon)
    assets.add("favicon.svg", ROOT / "src" / "favicon.svg")
    for lang in LANGS:
        assets.add(f"og-{lang}.png", ROOT / "og" / f"{lang}.png")
    css = (ROOT / "src" / "styles.css").read_text(encoding="utf-8")
    css = re.sub(r"url\((fonts/[\w.-]+)\)", lambda m: f"url({assets.urls[m.group(1)]})", css)
    assets.add_bytes("site.css", css.encode("utf-8"))


def network_label(c, key):
    name = LOCAL_NAMES.get(c["lang"], {}).get(key, NETWORK_NAMES[key])
    return name + "*" if c["meta_star"] and key in META_NETWORKS else name


def icon_img(assets, key, size, lazy=True):
    loading = ' loading="lazy"' if lazy else ""
    return (f'<img class="ni" src="{assets.urls[f"icons/{key}.png"]}" alt="" '
            f'width="{size}" height="{size}"{loading} decoding="async">')


def head(c, assets, doc=None):
    """Head of the landing page, or of a legal page when doc is given."""
    url = c["host"] + (f"/{doc['slug']}/" if doc else "/")
    title, description = (doc or c)["title"], (doc or c)["description"]
    other_host = {lang: load(lang)["host"] + "/" for lang in LANGS}
    subsets = ("latin", "cyrillic") if c["lang"] == "ru" else ("latin",)
    preloads = "".join(
        f'<link rel="preload" href="{assets.urls[f"fonts/{family}-{subset}.woff2"]}" '
        'as="font" type="font/woff2" crossorigin>\n'
        for family in ("geologica", "onest") for subset in subsets
    )
    alternates = "".join(
        f'<link rel="alternate" hreflang="{code}" href="{esc(other_host[lang])}">\n'
        for code, lang in (("ru", "ru"), ("en", "en"), ("x-default", "en"))
    )
    if doc:
        alternates = "".join(
            f'<link rel="alternate" hreflang="{code}" href="{esc(href)}">\n'
            for code, href in ((c["lang"], url), ("en", doc["original"]), ("x-default", doc["original"])))
    og_image = c["host"] + assets.urls[f"og-{c['lang']}.png"]
    meta = (
        ("og:type", "website"), ("og:site_name", "Brandiome Social"),
        ("og:locale", OG_LOCALE[c["lang"]]), ("og:title", title),
        ("og:description", description), ("og:url", url),
        ("og:image", og_image), ("og:image:width", "1200"), ("og:image:height", "630"),
    )
    og = "".join(f'<meta property="{k}" content="{esc(v)}">\n' for k, v in meta)
    return f"""<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(description)}">
<link rel="canonical" href="{esc(url)}">
{alternates}{og}<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#f5f6f8">
<link rel="icon" href="{assets.urls["favicon.svg"]}" type="image/svg+xml">
{preloads}<link rel="stylesheet" href="{assets.urls["site.css"]}">
</head>"""


def header(c, logo, doc=None):
    # on a legal page the sections of the landing page are one level up
    home, other_url = ("/", doc["original"]) if doc else ("", c["other_url"])
    other = "en" if c["lang"] == "ru" else "ru"
    nav = "".join(f'<li><a href="{esc(home + href)}">{esc(label)}</a></li>' for label, href in c["nav"])
    return f"""<a class="skip" href="#main">{esc(c["skip"])}</a>
<header class="top"><div class="wrap top-in">
<a class="brand" href="/">{logo}<span class="brand-word">Social</span></a>
<nav class="top-nav"><ul>{nav}<li><a class="lang" href="{esc(other_url)}" hreflang="{other}" lang="{other}">{esc(c["other_lang"])}</a></li></ul></nav>
<div class="top-actions"><a class="btn btn-ghost btn-sm" href="{esc(c["login_url"])}">{esc(c["login"])}</a><a class="btn btn-primary btn-sm top-cta" href="{esc(c["cta_url"])}">{esc(c["cta"])}</a></div>
</div></header>"""


def mock(c, assets):
    m = c["mock"]
    days = "".join(f'<span class="cal-day" style="--col:{i + 1}">{esc(d)}</span>' for i, d in enumerate(m["days"]))
    posts = "".join(
        f'<div class="post post-{i + 1}" style="--col:{col + 1};--row:{slot + 2}">'
        f'<span class="post-day">{esc(m["days"][col])}</span>'
        f'<span class="post-icons">{"".join(icon_img(assets, n, 16, lazy=False) for n in nets)}</span>'
        f'<span class="post-text">{esc(text)}</span></div>'
        for i, (text, (col, slot, nets)) in enumerate(zip(m["posts"], MOCK_SLOTS))
    )
    cols = "".join(f'<span class="cal-col" style="--col:{i + 1}"></span>' for i in range(len(m["days"])))
    return f"""<div class="mock" role="img" aria-label="{esc(m["alt"])}">
<div class="mock-in" aria-hidden="true">
<div class="cal">
<div class="cal-bar"><span class="cal-rings"></span><span class="cal-month">{esc(m["month"])}</span><span class="cal-pills"><i></i><i></i></span></div>
<div class="cal-grid">{cols}{days}{posts}</div>
</div>
<div class="inbox-card">
<div class="inbox-head"><span class="inbox-title">{esc(m["inbox"])}</span><span class="badge">{esc(m["lead"])}</span></div>
<div class="msg">{icon_img(assets, "instagram", 28, lazy=False)}<p>{esc(m["comment"])}</p></div>
<span class="reply">{esc(m["reply"])}</span>
</div>
</div>
</div>"""


def hero(c, assets):
    return f"""<section class="hero"><div class="wrap hero-in">
<div class="hero-text">
<h1>{esc(c["h1"])}</h1>
<p class="lead">{esc(c["lead"])}</p>
<div class="btns"><a class="btn btn-primary" href="{esc(c["cta_url"])}">{esc(c["cta"])}</a><a class="btn btn-ghost" href="{esc(c["login_url"])}">{esc(c["login"])}</a></div>
<p class="hero-note">{esc(c["hero_note"])}</p>
</div>
{mock(c, assets)}
</div></section>"""


def steps(c):
    items = "".join(
        f'<li class="step"><span class="step-n">{n}</span><h3>{esc(title)}</h3><p>{esc(text)}</p></li>'
        for n, (title, text) in enumerate(c["steps"], 1)
    )
    return f'<section class="sec sec-alt"><div class="wrap"><h2>{esc(c["steps_h"])}</h2><ol class="steps">{items}</ol></div></section>'


def feature_art(c, assets, key):
    """Decorative CSS mini-illustrations; hidden from assistive tech."""
    icons = lambda *names: "".join(icon_img(assets, n, 22) for n in names)
    if key == "calendar":
        filled = {2: "a", 5: "b", 8: "a", 11: "c", 13: "drag", 16: "b", 19: "a"}
        cells = "".join(f'<i class="{filled.get(i, "")}"></i>' for i in range(21))
        body = f'<div class="art-week">{cells}</div>'
    elif key == "adapt":
        variants = "".join(
            f'<div class="art-var art-var-{i}">{icons(net)}<b></b><b></b></div>'
            for i, net in enumerate(("instagram", "youtube", "threads"), 1))
        body = f'<div class="art-source"><b></b><b></b><b></b></div><div class="art-vars">{variants}</div>'
    elif key == "inbox":
        body = "".join(
            f'<div class="art-row">{icons(net)}<span><b></b><b></b></span><em></em></div>'
            for net in ("youtube", "instagram", "threads"))
    elif key == "leads":
        body = (f'<div class="art-quote">{esc(c["mock"]["comment"])}</div>'
                '<div class="art-link"></div><div class="art-mail"></div>')
    elif key == "stats":
        body = "".join(f'<i style="--h:{h}%"></i>' for h in (34, 52, 41, 70, 58, 88, 76))
    else:
        body = '<i></i><i></i><i></i><i class="add"></i>'
    return f'<div class="art art-{key}" aria-hidden="true">{body}</div>'


def features(c, assets):
    cards = "".join(
        f'<li class="feat feat-{esc(f["id"])}"><div class="feat-text"><h3>{esc(f["h"])}</h3><p>{esc(f["p"])}</p></div>'
        f'{feature_art(c, assets, f["id"])}</li>'
        for f in c["features"]
    )
    return f'<section class="sec" id="features"><div class="wrap"><h2>{esc(c["features_h"])}</h2><ul class="bento">{cards}</ul></div></section>'


def networks(c, assets):
    def group(kind):
        items = "".join(
            f'<li data-network="{key}">{icon_img(assets, key, 40 if kind == "now" else 28)}<span>{esc(network_label(c, key))}</span></li>'
            for key in NETWORKS[kind])
        return f'<div class="net-group net-{kind}"><h3>{esc(c[f"networks_{kind}_h"])}</h3><ul>{items}</ul></div>'

    return (f'<section class="sec sec-alt" id="networks"><div class="wrap"><h2>{esc(c["networks_h"])}</h2>'
            f'{group("now")}<div class="net-rest">{group("own")}{group("soon")}</div>'
            f'<p class="note">{esc(c["networks_note"])}</p></div></section>')


def money(value):
    # the brand mono font has no rouble sign, so it is set in the system sans
    return esc(value).replace("₽", '<span class="cur">₽</span>')


def plan_card(c, plan):
    featured = plan.get("featured", False)
    badge = f'<span class="badge">{esc(c["popular"])}</span>' if featured else ""
    if "y" in plan:
        before, after = c["or_year"].split("{y}")
        period = esc(c["per_month"])
        year = f'<p class="year">{esc(before)}<span class="num">{money(plan["y"])}</span>{esc(after)}</p>'
    else:
        period = esc(c["free"])
        year = '<p class="year"></p>'
    items = "".join(f"<li>{esc(item)}</li>" for item in plan["l"])
    return f"""<li class="plan{" plan-featured" if featured else ""}">
<div class="plan-head"><h3>{esc(plan["name"])}</h3>{badge}</div>
<p class="plan-for">{esc(plan["for"])}</p>
<p class="price"><span class="num">{money(plan["m"])}</span> <span class="period">{period}</span></p>
{year}
<ul class="plan-list">{items}</ul>
</li>"""


def pricing(c):
    cards = "".join(plan_card(c, plan) for plan in c["plans"])
    return (f'<section class="sec" id="pricing"><div class="wrap"><div class="sec-head"><h2>{esc(c["pricing_h"])}</h2>'
            f'<p>{esc(c["pricing_p"])}</p></div><ul class="plans">{cards}</ul>'
            f'<p class="note">{esc(c["pricing_note"])}</p></div></section>')


def faq(c):
    items = "".join(f"<details><summary>{esc(q)}</summary><p>{esc(a)}</p></details>" for q, a in c["faq"])
    return (f'<section class="sec sec-alt" id="faq"><div class="wrap faq-in"><h2>{esc(c["faq_h"])}</h2>'
            f'<div class="faq">{items}</div></div></section>')


def final(c):
    return (f'<section class="sec"><div class="wrap"><div class="final"><h2>{esc(c["final_h"])}</h2>'
            f'<p>{esc(c["final_p"])}</p><a class="btn btn-light" href="{esc(c["cta_url"])}">{esc(c["cta"])}</a></div></div></section>')


def requisites(lang):
    """Seller's details for the footer: personal data, so the file stays out of the public repository."""
    path = ROOT / f"requisites.{lang}.txt"
    return path.read_text(encoding="utf-8").split("\n") if path.exists() else []


def footer(c, logo):
    links = "".join(f'<li><a href="{esc(href)}">{esc(label)}</a></li>' for label, href in c["foot"])
    legal = f'<p class="legal">{esc(c["legal"])}</p>' if c["legal"] else ""
    seller = "<br>".join(esc(line) for line in requisites(c["lang"]) if line.strip())
    seller = f'<p class="copy requisites">{seller}</p>' if seller else ""
    return f"""<footer class="foot"><div class="wrap">
<div class="foot-top"><a class="brand" href="/">{logo}<span class="brand-word">Social</span></a><ul class="foot-links">{links}</ul></div>
{legal}{seller}<p class="copy">© {YEAR} Brandiome</p>
</div></footer>"""


def page(c, assets, logo):
    body = "\n".join((
        hero(c, assets), steps(c), features(c, assets), networks(c, assets),
        pricing(c), faq(c), final(c),
    ))
    return (f'<!doctype html>\n<html lang="{c["lang"]}">\n{head(c, assets)}\n<body>\n'
            f'{header(c, logo)}\n<main id="main">\n{body}\n</main>\n{footer(c, logo)}\n</body>\n</html>\n')


def legal_section(section):
    email = f'<a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>'
    text = lambda value: esc(value).replace("{email}", email)
    paragraphs = "".join(f"<p>{text(p)}</p>" for p in section.get("p", ()))
    items = "".join(f"<li>{text(i)}</li>" for i in section.get("l", ()))
    links = "".join(f'<li><a href="{esc(href)}">{esc(label)}</a></li>' for label, href in section.get("links", ()))
    return (f'<section><h2>{esc(section["h"])}</h2>{paragraphs}'
            + (f"<ul>{items}</ul>" if items else "")
            + (f'<ul class="doc-links">{links}</ul>' if links else "") + "</section>")


def legal_page(c, assets, logo, doc, texts):
    body = "".join(legal_section(s) for s in doc["sections"])
    note = (f'<p class="doc-note">{esc(texts["note"])} '
            f'<a href="{esc(doc["original"])}" hreflang="en">{esc(texts["note_link"])}</a></p>')
    return (f'<!doctype html>\n<html lang="{c["lang"]}">\n{head(c, assets, doc)}\n<body>\n{header(c, logo, doc)}\n'
            f'<main id="main"><article class="wrap doc"><h1>{esc(doc["h1"])}</h1>{note}{body}</article></main>\n'
            f'{footer(c, logo)}\n</body>\n</html>\n')


def robots(c):
    rules = "".join(f"Disallow: {path}\n" for path in ROBOTS_DISALLOW)
    return f"User-agent: *\nAllow: /\n{rules}\nSitemap: {c['host']}/sitemap.xml\n"


def sitemap(c):
    slugs = [doc["slug"] + "/" for doc in legal_docs(c["lang"])]
    urls = "".join(f'  <url><loc>{esc(c["host"])}/{slug}</loc></url>\n' for slug in ["", *slugs])
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            f"{urls}</urlset>\n")


def load(lang):
    return json.loads((ROOT / "content" / f"{lang}.json").read_text(encoding="utf-8"))


def load_legal(lang):
    """Legal texts kept with the landing page; the English originals live on brandiome.com."""
    path = ROOT / "content" / f"legal.{lang}.json"
    if not path.exists():
        return {}
    # name and tax number come from the file that is not in git; a build without it is only good for a preview
    seller = ", ".join(line.strip() for line in requisites(lang) if line.strip()) or "Brandiome"
    texts = json.loads(path.read_text(encoding="utf-8").replace("{seller}", seller))
    for section in texts["terms"]["sections"]:
        if section.get("l") == "{plans}":
            section["l"] = [plan_line(load(lang), plan) for plan in load(lang)["plans"]]
    return texts


def plan_line(c, plan):
    """One tariff of the offer, from the same data as the price cards, so the two cannot differ."""
    price = f'{plan["m"]} {c["per_month"]} {c["or_year"].format(y=plan["y"])}' if "y" in plan else c["free"]
    contents = ", ".join([plan["l"][0], *(i if i.isupper() else i[0].lower() + i[1:] for i in plan["l"][1:])])
    return f'{plan["name"]}: {price}. {contents[0].upper() + contents[1:]}.'


def legal_docs(lang):
    texts = load_legal(lang)
    return [texts[key] for key in ("terms", "privacy")] if texts else []


def build():
    shutil.rmtree(DIST, ignore_errors=True)
    assets = Assets(DIST / "assets")
    collect_assets(assets)
    logo = (ROOT / "src" / "logo.svg").read_text(encoding="utf-8").strip()
    for lang in LANGS:
        c = load(lang)
        outputs = {
            f"{lang}.html": page(c, assets, logo),
            f"robots-{lang}.txt": robots(c),
            f"sitemap-{lang}.xml": sitemap(c),
        }
        for doc in legal_docs(lang):
            outputs[f"{lang}-{doc['slug']}.html"] = legal_page(c, assets, logo, doc, load_legal(lang))
        for name, text in outputs.items():
            (DIST / name).write_text(text, encoding="utf-8")


if __name__ == "__main__":
    build()
