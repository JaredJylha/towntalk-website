#!/usr/bin/env python3
"""Builds every client's white-label tool into tools/dist/ (served at https://tools.towntalk.ca).

  tools/clients/<slug>/client.json   one file per client: brand, contact, lead key, rebate set
  tools/clients/<slug>/logo.*        the client's logo (svg, png, jpg or webp)
  tools/rebates/<name>.json          shared rebate amounts, used by every client that names them
  tools/template/                    the tool itself (page, styles, script), plus sales mode (sales.*)
  tools/embed.js                     the loader client websites paste in

Run from the repo root:  python3 tools/build_tools.py
It checks each client file, warns about weak colour contrast, writes tools/dist/, and writes
tools/clients/<slug>/INSTALL.txt with the exact code to paste on that client's website.
"""
import html, json, pathlib, re, shutil, sys

HERE = pathlib.Path(__file__).resolve().parent
DIST = HERE / "dist"
TOOLS_URL = "https://tools.towntalk.ca"

DEFAULTS = {
    "headline": "See what Ontario will pay you to insulate.",
    "intro": "Answer a few questions to see your estimated rebate. Then we'll quote the work and connect you with "
             "an energy advisor, so your home gets assessed, upgraded and reassessed fast.",
    "button": "Get my quote and advisor referral",
    "font": "Archivo",
    "headingFont": "",
    "headingCase": "none",
    "corners": "square",
    "rebates": "ontario-hrs",
    "rebateOverrides": {},
    "upgrades": ["attic", "walls", "basement", "crawl", "header", "slab", "windows", "air"],
    "domains": [],
    "platform": "",
    "phone": "",
    "leadKey": "",
    "leadSubject": "New rebate quote request",
    "thankYou": "",
    "privacyUrl": "",
    "ga4Id": "",
    "salesMode": False,
}
COLOR_DEFAULTS = {"brand": "#1F1F1F", "brandText": "#FFFFFF", "background": "#F5F5F2", "surface": "#FFFFFF", "text": "#1F1F1F"}
UPGRADES = {"attic", "walls", "basement", "crawl", "header", "slab", "windows", "air"}
SYSTEM_FONTS = {"", "system", "system-ui", "Arial", "Helvetica", "Georgia", "Verdana"}
# Site builders show embeds from their own editor domains, so those must be allowed to frame the tool.
PLATFORM_FRAMERS = {
    "wix": ["https://*.filesusr.com", "https://*.wixsite.com", "https://*.wix.com"],
    "squarespace": ["https://*.squarespace.com"],
    "shopify": ["https://*.myshopify.com", "https://admin.shopify.com"],
    "wordpress": [],
}

problems, warnings = [], []


def luminance(hex_):
    r, g, b = (int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5))
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def contrast(a, b):
    la, lb = sorted((luminance(a), luminance(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def merge(base, extra):
    out = dict(base)
    for k, v in extra.items():
        out[k] = merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else v
    return out


def font_stack(name):
    return (f'"{name}", ' if name not in SYSTEM_FONTS else "") + 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'


def load_client(folder):
    slug = folder.name
    try:
        raw = json.loads((folder / "client.json").read_text())
    except json.JSONDecodeError as e:
        problems.append(f"{slug}/client.json is not valid JSON (line {e.lineno}): {e.msg}. Check for a missing comma or quote.")
        return None
    c = merge(DEFAULTS, {k: v for k, v in raw.items() if not k.startswith("_")})
    c["slug"] = slug
    c["colors"] = merge(COLOR_DEFAULTS, raw.get("colors", {}))
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", slug):
        problems.append(f"Folder name '{slug}' must be lowercase letters, numbers and dashes, like smith-insulation.")
    if not c.get("business"):
        problems.append(f"{slug}: 'business' is required (the name homeowners see).")
    for k, v in c["colors"].items():
        if not re.fullmatch(r"#[0-9A-Fa-f]{6}", str(v)):
            problems.append(f"{slug}: colour '{k}' is '{v}'. Use a 6-digit hex code like #0B5A3C.")
    bad = set(c["upgrades"]) - UPGRADES
    if bad:
        problems.append(f"{slug}: unknown upgrades {sorted(bad)}. Choose from {sorted(UPGRADES)}.")
    if not (HERE / "rebates" / f"{c['rebates']}.json").exists():
        problems.append(f"{slug}: rebate file tools/rebates/{c['rebates']}.json doesn't exist.")
    if c["platform"] and c["platform"] not in PLATFORM_FRAMERS:
        warnings.append(f"{slug}: platform '{c['platform']}' isn't one of {sorted(PLATFORM_FRAMERS)}; no editor domains added.")
    if not problems:
        col = c["colors"]
        for a, b, what in (("brand", "brandText", "button text on the brand colour"), ("text", "surface", "main text on cards"),
                           ("brand", "surface", "brand colour on white cards (totals, highlights)")):
            r = contrast(col[a], col[b])
            if r < 4.5:
                warnings.append(f"{slug}: {what} has contrast {r:.1f}:1 (aim for 4.5:1). Consider a darker '{a}' or a different '{b}'.")
    if not c["leadKey"]:
        warnings.append(f"{slug}: no leadKey yet, so the tool runs in preview mode and sends nothing.")
    logos = sorted(p for p in folder.glob("logo.*") if p.suffix.lower() in (".svg", ".png", ".jpg", ".jpeg", ".webp"))
    c["_logo"] = logos[0] if logos else None
    if not logos:
        warnings.append(f"{slug}: no logo file found, so the business name is shown as text.")
    return c


def frame_ancestors(c):
    if not c["domains"]:
        return "*"
    hosts = ["'self'", "https://towntalk.ca", "https://www.towntalk.ca"]
    for d in c["domains"]:
        d = re.sub(r"^https?://", "", d).strip("/")
        hosts += [f"https://{d}", f"https://www.{d}"] if not d.startswith("www.") else [f"https://{d}", f"https://{d[4:]}"]
    hosts += PLATFORM_FRAMERS.get(c["platform"], [])
    return " ".join(dict.fromkeys(hosts))


def render(c, tpl, css_tpl, js, form_tpl, sales=False):
    e = lambda s: html.escape(str(s), quote=True)
    rebates = merge(json.loads((HERE / "rebates" / f"{c['rebates']}.json").read_text()), c["rebateOverrides"])
    col = c["colors"]
    heading = c["headingFont"] or c["font"]
    fams = [f for f in dict.fromkeys([c["font"], heading]) if f not in SYSTEM_FONTS]
    fonts = ""
    if fams:
        q = "&".join("family=" + f.replace(" ", "+") + ":wght@400;600;700" for f in fams)
        fonts = ('<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
                 f'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?{q}&display=swap">')
    css_vals = {
        "color_brand": col["brand"], "color_brandText": col["brandText"], "color_background": col["background"],
        "color_surface": col["surface"], "color_text": col["text"],
        "font_stack": font_stack(c["font"]), "heading_stack": font_stack(heading),
        "heading_case": "uppercase" if c["headingCase"] == "uppercase" else "none",
        "radius": "8px" if c["corners"] == "rounded" else "0",
    }
    css = re.sub(r"\{\{(\w+)\}\}", lambda m: css_vals[m.group(1)], css_tpl)
    up = "../" if sales else ""  # the sales page lives one folder down, at /<slug>/sales/
    logo_inner = (f'<img src="{up}logo{c["_logo"].suffix.lower()}" alt="{e(c["business"])}">' if c["_logo"]
                  else f'<span class="rb-logo-text">{e(c["business"])}</span>')
    logo = f'<div class="rb-logo">{logo_inner}</div>'
    tel = re.sub(r"[^0-9+]", "", c["phone"])
    phone = f'<a class="rb-phone" href="tel:{tel}">{e(c["phone"])}</a>' if c["phone"] else ""
    privacy = f' <a href="{e(c["privacyUrl"])}" target="_blank" rel="noopener">Privacy policy</a>' if c["privacyUrl"] else ""
    ga4 = ""
    if c["ga4Id"]:
        gid = re.sub(r"[^A-Za-z0-9-]", "", c["ga4Id"])
        # Only when the page is opened directly (ads, links). Inside the iframe, embed.js reports to the client's own GA.
        ga4 = ("<script>if(window.parent===window){var s=document.createElement('script');s.async=1;"
               f"s.src='https://www.googletagmanager.com/gtag/js?id={gid}';document.head.appendChild(s);"
               f"window.dataLayer=window.dataLayer||[];window.gtag=function(){{dataLayer.push(arguments)}};gtag('js',new Date());gtag('config','{gid}');}}</script>")
    public = {k: c[k] for k in ("slug", "business", "phone", "leadKey", "leadSubject", "thankYou", "upgrades")}
    vals = {
        "title": e(f'Rebate calculator | {c["business"]}'), "intro": e(c["intro"]), "headline": e(c["headline"]),
        "button": e(c["button"]), "business": e(c["business"]), "favicon": "", "fonts": fonts, "ga4": ga4,
        "logo": logo, "phone": phone, "privacy": privacy, "program": e(rebates.get("program", "rebate program")),
        "checked": e(rebates.get("checked", "")), "css": css, "js": js,
        "config_json": json.dumps({"client": public, "rebates": rebates}).replace("</", "<\\/"),
    }
    form_vals = {"step_home": "2" if sales else "1", "step_upgrades": "3" if sales else "2",
                 "upgrades_title": "Upgrades in the quote" if sales else "Upgrades you're considering"}
    vals["form"] = re.sub(r"\{\{(\w+)\}\}", lambda m: form_vals[m.group(1)], form_tpl)
    if sales:
        site = re.sub(r"^https?://", "", c["domains"][0]).strip("/") if c["domains"] else ""
        vals.update({
            "title": e(f'Sales mode: Your Real Cost sheet | {c["business"]}'),
            "sheet_logo": logo_inner,
            "contact": " · ".join(e(x) for x in (c["business"], c["phone"], site) if x),
            "phone_suffix": f" at {e(c['phone'])}" if c["phone"] else "",
            "assessment_fee": e(f'${rebates.get("assessmentCost", 600):,} + HST'),
            "deadline": e(rebates.get("deadline", "")),
        })
    return re.sub(r"\{\{(\w+)\}\}", lambda m: vals[m.group(1)], tpl)


def install_text(c):
    url = f"{TOOLS_URL}/{c['slug']}/"
    return f"""Install code for {c['business']}
Standalone page (for ads, emails and buttons): {url}

1) Recommended: paste this where the calculator should appear (WordPress Custom HTML block,
   Squarespace Code block, Shopify Custom Liquid section, Wix Embed HTML):

<div class="towntalk-tool" data-client="{c['slug']}"></div>
<script src="{TOOLS_URL}/embed.js" async></script>

2) Fallback when the site won't run scripts (fixed height; set 2400 on mobile if needed):

<iframe src="{url}" title="Rebate calculator" style="display:block;width:100%;height:1600px;border:0"></iframe>

On Wix, set the embed box to full width, about 1600 px tall on desktop and 2400 px on mobile.
"""


def main():
    tpl = (HERE / "template" / "index.html").read_text()
    css_tpl = (HERE / "template" / "rebate-finder.css").read_text()
    js = (HERE / "template" / "rebate-finder.js").read_text()
    form_tpl = (HERE / "template" / "form.html").read_text()
    sales_tpl = (HERE / "template" / "sales.html").read_text()
    sales_css = css_tpl + "\n" + (HERE / "template" / "sales.css").read_text()
    sales_js = js + "\n" + (HERE / "template" / "sales.js").read_text()
    clients = [load_client(f) for f in sorted((HERE / "clients").iterdir()) if f.is_dir() and (f / "client.json").exists()]
    if problems:
        print("Build stopped. Fix these, then run it again:\n  - " + "\n  - ".join(problems))
        sys.exit(1)
    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir()
    shutil.copy(HERE / "embed.js", DIST / "embed.js")
    headers = ["/*", "  X-Content-Type-Options: nosniff", "  Referrer-Policy: strict-origin-when-cross-origin",
               "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()", "",
               "/embed.js", "  Access-Control-Allow-Origin: *", "  Cache-Control: public, max-age=300", ""]
    for c in clients:
        out = DIST / c["slug"]
        out.mkdir()
        (out / "index.html").write_text(render(c, tpl, css_tpl, js, form_tpl))
        if c["salesMode"]:
            (out / "sales").mkdir()
            (out / "sales" / "index.html").write_text(render(c, sales_tpl, sales_css, sales_js, form_tpl, sales=True))
        if c["_logo"]:
            shutil.copy(c["_logo"], out / ("logo" + c["_logo"].suffix.lower()))
        headers += [f"/{c['slug']}/*", f"  Content-Security-Policy: frame-ancestors {frame_ancestors(c)}", ""]
        if c["salesMode"]:
            # The rep's page: not for search engines, and never shown inside another site.
            headers += [f"/{c['slug']}/sales/*", "  X-Robots-Tag: noindex, nofollow", "  X-Frame-Options: DENY", ""]
        (HERE / "clients" / c["slug"] / "INSTALL.txt").write_text(install_text(c))
    (DIST / "_headers").write_text("\n".join(headers))
    (DIST / "index.html").write_text('<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex">'
                                     '<title>Town Talk tools</title><p>Tools by <a href="https://towntalk.ca">Town Talk Marketing Solutions</a>.</p>')
    (DIST / "robots.txt").write_text("User-agent: *\nDisallow: /\n")
    print(f"Built {len(clients)} client tool(s) into tools/dist/: " + ", ".join(c["slug"] for c in clients))
    for w in warnings:
        print("  note: " + w)
    for c in clients:
        if c["salesMode"]:
            print(f"Sales mode for {c['slug']}: {TOOLS_URL}/{c['slug']}/sales/  (private link for the client's reps)")
    print("Install code for each client is in tools/clients/<slug>/INSTALL.txt")


if __name__ == "__main__":
    main()
