"""Sections used by several pages."""

from common import cta_link, esc


def page_head(p, extra=""):
    return (f'<section class="page-head"><div class="wrap"><h1>{esc(p["h1"])}</h1>'
            f'<p class="lead">{esc(p["lead"])}</p>{extra}</div></section>')


def faq(p, tone=""):
    items = "".join(f"<details><summary>{esc(q)}</summary><p>{esc(a)}</p></details>" for q, a in p["faq"])
    return (f'<section class="sec {tone}"><div class="wrap faq-in"><h2>{esc(p["faq_h"])}</h2>'
            f'<div class="faq">{items}</div></div></section>')


def final(c):
    return (f'<section class="sec"><div class="wrap"><div class="final"><h2>{esc(c["final_h"])}</h2>'
            f'<p>{esc(c["final_p"])}</p>{cta_link(c, "btn btn-light")}</div></div></section>')
