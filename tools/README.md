# Town Talk client tools (tools.towntalk.ca)

White-label versions of the rebate finder, one per client, hosted by Town Talk and embedded on
client websites with a two-line snippet. The demo on towntalk.ca (`src/rebate-finder.js`) is
unchanged; this folder is the client product.

```
tools/
  clients/<slug>/client.json   one per client: name, colours, font, logo, phone, lead key, upgrades
  clients/<slug>/logo.svg      the client's logo (svg, png, jpg or webp)
  clients/<slug>/INSTALL.txt   written by the build: the exact code to paste on their site
  rebates/ontario-hrs.json     shared rebate amounts; edit once, every client updates
  template/                    the tool page, styles and script (no per-client edits)
  embed.js                     the loader client sites paste in
  build_tools.py               builds tools/dist/ from all of the above
  new_client.py                starts a new client from the example
  dist/                        the built site, deployed as-is
```

## Add a client

```
python3 tools/new_client.py smith-insulation "Smith Insulation Ltd."
# edit tools/clients/smith-insulation/client.json, add logo.svg or logo.png
python3 tools/build_tools.py
git add tools && git commit -m "Add Smith Insulation" && git push
```

The build stops with a plain-English message if something in a client file is wrong, and warns
about weak colour contrast, a missing logo or a missing lead key.

## client.json fields

| Field | What it does |
| --- | --- |
| `business` | Name shown in the consent line, thank-you message, disclaimer and lead emails |
| `domains` | The client's website domains, e.g. `["smithinsulation.ca"]`. Only these sites may embed the tool. Leave `[]` to allow any site (handy while testing) |
| `platform` | `wordpress`, `wix`, `squarespace` or `shopify`. Lets that builder's editor preview the tool |
| `phone` | Shown top right as a tap-to-call link |
| `colors.brand` / `brandText` | Buttons, selected answers, totals / the text on them |
| `colors.background` / `surface` / `text` | Page background / card background / main text |
| `font`, `headingFont` | Any Google Fonts name, e.g. `Inter`, `Montserrat`. `system` uses the device font |
| `headingCase` | `none` or `uppercase` |
| `corners` | `square` or `rounded` |
| `headline`, `intro`, `button`, `thankYou` | The words on the tool |
| `leadKey` | Web3Forms access key created with the client's lead inbox. Empty = preview mode, nothing sent |
| `showcase` | `true` on one example client builds the `/demo/` pages from it. Leave `false` for real clients |
| `salesMode` | `true` adds the rep's quote page at `/<slug>/sales/` (see Sales mode below). Default `false` |
| `leadSubject` | Start of the lead email subject line |
| `privacyUrl` | Link to the client's privacy policy, shown beside the consent box |
| `ga4Id` | Client's GA4 ID (G-XXXX). Only used when the standalone page is opened directly, e.g. from ads |
| `rebates` | Which file in `rebates/` to use |
| `rebateOverrides` | Change an amount for this client only, e.g. `{"walls": {"low": 1000}}` |
| `upgrades` | Which upgrades to show: `attic`, `walls`, `basement`, `crawl`, `header`, `slab`, `windows`, `air` |

## How it works

- Each client gets one self-contained page at `tools.towntalk.ca/<slug>/` with its own fonts and
  styles, so the client's theme can't change how it looks.
- `embed.js` turns `<div class="towntalk-tool" data-client="<slug>">` into an iframe of that page,
  resizes it as the tool grows, and sends a `rebate_lead` event to the client's GA4 (gtag or GTM).
- Leads post to Web3Forms with the client's key, so they go to the client's inbox only.
- `dist/_headers` sets `frame-ancestors` per client from `domains` and `platform`.

## Sales mode (the rep's "Your Real Cost" sheet)

Set `"salesMode": true` in a client's `client.json` and the build adds a second page at
`https://tools.towntalk.ca/<slug>/sales/`. A rep opens it on a tablet or laptop, enters the
homeowner's name and address, the upgrades, and their actual quote total, then taps **Save as PDF**.
The browser's print window makes a one-page, client-branded sheet:

  quote (plus the $600 + HST assessment fee, when the job needs assessments)
  − estimated rebates (same rebate maths and data as the homeowner tool)
  = the homeowner's real cost, with next steps, a signature line and the estimate disclaimer.

- Everything runs in the browser. Nothing is saved or sent, and Clear empties the form for the next homeowner (keeping the rep's name).
- For attic-only jobs the 50%-of-cost limit is applied using the quote total.
- The page is unlisted (`noindex`, not linked anywhere, can't be framed), but anyone with the link can open it.
  It shows no private data, so that's fine for now; put it behind Cloudflare Access if a client wants a login.
- Files: `template/sales.html`, `sales.css`, `sales.js`. The homeowner questions are shared with the main tool
  through `template/form.html`, so a change there updates both pages.

## Showcase demos for prospects

The client with `"showcase": true` (the made-up example, `example-insulation`) is also built as
two standalone demo pages with a dark "Demo" ribbon explaining who each tool is for:

- `https://tools.towntalk.ca/demo/` both tools side by side
- `https://tools.towntalk.ca/demo/rebate-calculator/` the homeowner lead magnet for the client's website
- `https://tools.towntalk.ca/demo/sales-quote/` the sales team's quote sheet, with a "Fill in an example homeowner" button

The ribbon never appears on a client's own pages. `/example-insulation/` keeps working for links already sent.

## One-time Cloudflare setup

1. Cloudflare dashboard → Workers & Pages → Create → Import a repository → this repo.
2. Project name `towntalk-tools`, root directory `tools`, build command empty, deploy command
   `npx wrangler deploy`.
3. After the first deploy: the Worker → Settings → Domains & Routes → Add custom domain
   `tools.towntalk.ca`.
