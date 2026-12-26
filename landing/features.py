"""The features page: groups of blocks, each with a screenshot of the product."""

from blocks import final, page_head
from common import ROOT, cta_link, esc, webp_size


def size_of(lang, name):
    return webp_size(ROOT / "shots" / lang / f"{name}.webp")


def picture(c, assets, block, lazy):
    """A screenshot, with a closer crop for phones when there is one."""
    lang, name = c["lang"], block["shot"]
    mobile = block.get("mobile", f"{name}-m")
    source = ""
    if (ROOT / "shots" / lang / f"{mobile}.webp").exists():
        width, height = size_of(lang, mobile)
        source = (f'<source media="(max-width: 640px)" srcset="{assets.urls[f"shots/{lang}/{mobile}.webp"]}" '
                  f'width="{width}" height="{height}">')
    width, height = size_of(lang, name)
    loading = ' loading="lazy"' if lazy else ""
    return (f'<picture class="shot">{source}<img src="{assets.urls[f"shots/{lang}/{name}.webp"]}" '
            f'alt="{esc(block["alt"])}" width="{width}" height="{height}"{loading} decoding="async"></picture>')


def feature_block(c, assets, block, lazy):
    items = "".join(f"<li>{esc(item)}</li>" for item in block.get("l", ()))
    items = f'<ul class="ticks">{items}</ul>' if items else ""
    plans = f'<p class="in-plans"><span class="badge">{esc(block["plans"])}</span></p>' if "plans" in block else ""
    return (f'<article class="block" id="{esc(block["id"])}"><div class="block-text"><h3>{esc(block["h"])}</h3>'
            f'<p>{esc(block["p"])}</p>{items}{plans}</div>{picture(c, assets, block, lazy)}</article>')


def group(c, assets, data, number):
    blocks = "".join(feature_block(c, assets, b, number > 0 or i > 0) for i, b in enumerate(data["blocks"]))
    tone = " sec-alt" if number % 2 else ""
    return (f'<section class="sec{tone}" id="{esc(data["id"])}"><div class="wrap">'
            f'<h2>{esc(data["h"])}</h2>{blocks}</div></section>')


def band(c):
    return (f'<section class="band"><div class="wrap band-in"><p>{esc(c["features"]["mid_h"])}</p>'
            f'{cta_link(c, "btn btn-primary")}</div></section>')


def features_body(c, assets):
    f = c["features"]
    anchors = "".join(f'<li><a href="#{esc(g["id"])}">{esc(g["h"])}</a></li>' for g in f["groups"])
    extra = (f'<nav class="anchors" aria-label="{esc(f["anchors_label"])}"><ul>{anchors}</ul></nav>'
             f'<p class="hero-note">{esc(f["example_note"])}</p>')
    sections = []
    for number, data in enumerate(f["groups"]):
        sections.append(group(c, assets, data, number))
        # a call to action after every second group, the last one is the final block
        if number % 2 and number < len(f["groups"]) - 1:
            sections.append(band(c))
    return "\n".join((page_head(f, extra), *sections, final(c)))
