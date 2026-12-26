"""Offer and privacy policy kept with the site; the English originals live on brandiome.com."""

import json

from common import ROOT, document, esc, head, load, requisites

def legal_section(section, address):
    email = f'<a href="mailto:{address}">{address}</a>'
    text = lambda value: esc(value).replace("{email}", email)
    paragraphs = "".join(f"<p>{text(p)}</p>" for p in section.get("p", ()))
    items = "".join(f"<li>{text(i)}</li>" for i in section.get("l", ()))
    links = "".join(f'<li><a href="{esc(href)}">{esc(label)}</a></li>' for label, href in section.get("links", ()))
    return (f'<section><h2>{esc(section["h"])}</h2>{paragraphs}'
            + (f"<ul>{items}</ul>" if items else "")
            + (f'<ul class="doc-links">{links}</ul>' if links else "") + "</section>")


def legal_page(c, assets, logo, doc):
    body = "".join(legal_section(s, c["email"]) for s in doc["sections"])
    path = f"/{doc['slug']}/"
    alternates = ((c["lang"], c["host"] + path), ("en", doc["original"]), ("x-default", doc["original"]))
    return document(c, head(c, assets, doc, path, alternates), logo,
                    f'<article class="wrap doc"><h1>{esc(doc["h1"])}</h1>{body}</article>')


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


def lower_first(item):
    """Lower case inside a sentence; words that start with an abbreviation (API, PDF) stay."""
    return item if item[:2].isupper() else item[0].lower() + item[1:]


def plan_line(c, plan):
    """One tariff of the offer, from the same data as the price cards, so the two cannot differ."""
    price = f'{plan["m"]} {c["per_month"]} {c["or_year"].format(y=plan["y"])}' if "y" in plan else c["free"]
    contents = ", ".join([plan["l"][0], *(lower_first(i) for i in plan["l"][1:])])
    return f'{plan["name"]}: {price}. {contents[0].upper() + contents[1:]}.'


def legal_docs(lang):
    texts = load_legal(lang)
    return [texts[key] for key in ("terms", "privacy")] if texts else []


