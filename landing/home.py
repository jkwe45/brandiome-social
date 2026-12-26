"""The start page."""

from blocks import faq, final
from common import (NETWORKS, cta_link, esc, icon_img, login_link, network_label, page_path)
from pricing import money, period_label

# Hero mock: (day column, vertical slot, networks) for each of mock.posts.
MOCK_SLOTS = (
    (0, 0, ("instagram", "facebook")),
    (1, 2, ("threads",)),
    (2, 1, ("instagram", "youtube")),
    (3, 0, ("facebook", "pinterest")),
    (4, 1, ("tiktok", "youtube")),
)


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
    h = c["home"]
    return f"""<section class="hero"><div class="wrap hero-in">
<div class="hero-text">
<h1>{esc(h["h1"])}</h1>
<p class="lead">{esc(h["lead"])}</p>
<div class="btns">{cta_link(c, "btn btn-primary")}{login_link(c, "btn btn-ghost")}</div>
<p class="hero-note">{esc(h["hero_note"])}</p>
</div>
{mock(c, assets)}
</div></section>"""


def steps(c):
    h = c["home"]
    items = "".join(
        f'<li class="step"><span class="step-n">{n}</span><h3>{esc(title)}</h3><p>{esc(text)}</p></li>'
        for n, (title, text) in enumerate(h["steps"], 1)
    )
    return f'<section class="sec sec-alt"><div class="wrap"><h2>{esc(h["steps_h"])}</h2><ol class="steps">{items}</ol></div></section>'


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
    h = c["home"]
    cards = "".join(
        f'<li class="feat feat-{esc(f["id"])}"><div class="feat-text"><h3>{esc(f["h"])}</h3><p>{esc(f["p"])}</p></div>'
        f'{feature_art(c, assets, f["id"])}</li>'
        for f in h["features"]
    )
    return (f'<section class="sec"><div class="wrap"><h2>{esc(h["features_h"])}</h2><ul class="bento">{cards}</ul>'
            f'<p class="more"><a class="btn btn-ghost" href="{esc(page_path(c, "features"))}">{esc(h["more"])}</a></p></div></section>')


def networks(c, assets):
    def group(kind):
        items = "".join(
            f'<li data-network="{key}">{icon_img(assets, key, 40 if kind == "now" else 28)}<span>{esc(network_label(c, key))}</span></li>'
            for key in NETWORKS[kind])
        return f'<div class="net-group net-{kind}"><h3>{esc(c["home"][f"networks_{kind}_h"])}</h3><ul>{items}</ul></div>'

    return (f'<section class="sec sec-alt" id="networks"><div class="wrap"><h2>{esc(c["home"]["networks_h"])}</h2>'
            f'{group("now")}<div class="net-rest">{group("own")}{group("soon")}</div>'
            f'<p class="note">{esc(c["home"]["networks_note"])}</p></div></section>')


def teaser(c):
    h = c["home"]
    items = "".join(
        f'<li><h3>{esc(p["name"])}</h3><p><span class="num">{money(p["m"])}</span> <span class="period">{esc(period_label(c, p))}</span></p></li>'
        for p in c["plans"]
    )
    return (f'<section class="sec"><div class="wrap"><div class="sec-head"><h2>{esc(h["teaser_h"])}</h2><p>{esc(h["teaser_p"])}</p></div>'
            f'<ul class="teaser">{items}</ul><p class="note">{esc(c["payment_note"])}</p>'
            f'<p class="more"><a class="btn btn-ghost" href="{esc(page_path(c, "pricing"))}">{esc(h["teaser_more"])}</a></p></div></section>')


def home_body(c, assets):
    return "\n".join((hero(c, assets), steps(c), features(c, assets), networks(c, assets), teaser(c),
                      faq(c["home"], "sec-alt"), final(c)))
