"""The contacts page."""

from blocks import page_head
from common import cta_link, esc, requisites


def card(title, body):
    return f'<section class="card"><h2>{esc(title)}</h2>{body}</section>'


def contacts_body(c):
    p = c["contacts"]
    mail = esc(c["email"])
    write = "".join(f"<li>{esc(item)}</li>" for item in p["write"])
    seller = "<br>".join(esc(line) for line in requisites(c["lang"]) if line.strip())
    # the offer and the privacy policy are the first links after the company site in the footer
    docs = "".join(f'<li><a href="{esc(href)}">{esc(label)}</a></li>' for label, href in c["foot"][1:3])
    cards = [
        card(p["email_h"], f'<p><a class="big-link" href="mailto:{mail}">{mail}</a></p><p>{esc(p["email_p"])}</p>'),
        card(p["apply_h"], f'<p>{esc(p["apply_p"])}</p><p>{cta_link(c, "btn btn-primary")}</p>'),
        card(p["write_h"], f'<ul class="ticks">{write}</ul>'),
        card(p["docs_h"], f'<ul class="doc-links">{docs}</ul>'),
    ]
    if seller:
        cards.append(card(p["seller_h"], f"<p>{seller}</p>"))
    return "\n".join((page_head(p), f'<section class="sec sec-first"><div class="wrap cards">{"".join(cards)}</div></section>'))
