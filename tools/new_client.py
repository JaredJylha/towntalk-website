#!/usr/bin/env python3
"""Starts a new client from the example.  python3 tools/new_client.py smith-insulation "Smith Insulation Ltd."

Creates tools/clients/<slug>/client.json with the business name filled in and the example's
settings everywhere else. Then edit that file, add the client's logo, and run build_tools.py."""
import json, pathlib, re, sys

HERE = pathlib.Path(__file__).resolve().parent
if len(sys.argv) < 3:
    sys.exit('Usage: python3 tools/new_client.py <slug> "<Business name>"   e.g. smith-insulation "Smith Insulation Ltd."')
slug, business = sys.argv[1].strip().lower(), sys.argv[2].strip()
if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", slug):
    sys.exit("The slug must be lowercase letters, numbers and dashes, like smith-insulation. It becomes the web address.")
dest = HERE / "clients" / slug
if dest.exists():
    sys.exit(f"tools/clients/{slug} already exists. Edit its client.json instead.")
c = json.loads((HERE / "clients" / "example-insulation" / "client.json").read_text())
c.update({"business": business, "domains": [], "platform": "", "phone": "", "leadKey": "", "privacyUrl": "", "ga4Id": "",
          "thankYou": f"Thanks! Someone from {business} will be in touch within one business day."})
c["intro"] = c["intro"].replace("our team", business)
dest.mkdir(parents=True)
(dest / "client.json").write_text(json.dumps(c, indent=2, ensure_ascii=False) + "\n")
print(f"""Created tools/clients/{slug}/client.json

Next:
  1. Fill in domains, platform, phone, colors, font and leadKey in that file.
  2. Save the client's logo as tools/clients/{slug}/logo.svg (or logo.png).
  3. Run: python3 tools/build_tools.py
  4. Preview: https://tools.towntalk.ca/{slug}/ after it deploys (or the branch preview URL).""")
