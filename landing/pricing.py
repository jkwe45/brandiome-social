"""Plan cards, the comparison table and the pricing page."""

from blocks import faq, final, page_head
from common import esc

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
<div class="plan-head"><h2>{esc(plan["name"])}</h2>{badge}</div>
<p class="plan-for">{esc(plan["for"])}</p>
<p class="price"><span class="num">{money(plan["m"])}</span> <span class="period">{period}</span></p>
{year}
<ul class="plan-list">{items}</ul>
</li>"""


def period_label(c, plan):
    return c["per_month"] if "y" in plan else c["free"]


def cell(p, value):
    if isinstance(value, bool):
        kind, label = ("yes", p["yes"]) if value else ("no", p["no"])
        return f'<td role="cell"><span class="mark mark-{kind}" aria-hidden="true"></span><span class="sr">{esc(label)}</span></td>'
    return f'<td role="cell">{esc(value)}</td>'


def compare(c):
    p = c["pricing"]
    heads = "".join(f'<th scope="col" role="columnheader">{esc(plan["name"])}</th>' for plan in c["plans"])
    rows = "".join(
        f'<tr role="row"><th scope="row" role="rowheader">{esc(name)}</th>{"".join(cell(p, v) for v in values)}</tr>'
        for name, values in p["rows"]
    )
    return (f'<section class="sec sec-alt" id="compare"><div class="wrap"><h2>{esc(p["table_h"])}</h2>'
            f'<table class="compare" role="table"><thead role="rowgroup"><tr role="row">'
            f'<th scope="col" role="columnheader">{esc(p["table_first"])}</th>{heads}</tr></thead>'
            f'<tbody role="rowgroup">{rows}</tbody></table></div></section>')


def pricing_body(c):
    cards = "".join(plan_card(c, plan) for plan in c["plans"])
    plans = (f'<section class="sec sec-first"><div class="wrap"><ul class="plans">{cards}</ul>'
             f'<p class="note">{esc(c["payment_note"])}</p></div></section>')
    return "\n".join((page_head(c["pricing"]), plans, compare(c), faq(c["pricing"]), final(c)))
