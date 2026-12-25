"""Para las especies sin foto libre como principal, busca otra foto con licencia abierta entre las del taxón."""
import json, time, urllib.request
from pathlib import Path
from texto import arreglar
DIR = Path(__file__).resolve().parents[2] / "web" / "data" / "catalogo"
ABIERTAS = {"cc0", "cc-by", "cc-by-sa", "cc-by-nc", "cc-by-nc-sa", "cc-by-nd", "cc-by-nc-nd"}
f = json.loads((DIR / "fotos.json").read_text(encoding="utf-8"))
for k, v in f.items():
    if v.get("foto") or not v.get("taxon"): continue
    try:
        rq = urllib.request.Request(f"https://api.inaturalist.org/v1/taxa/{v['taxon']}", headers={"User-Agent": "WikiNatu-catalogo/1.0 (proyecto personal)"})
        t = json.load(urllib.request.urlopen(rq, timeout=30))["results"][0]
        for tp in t.get("taxon_photos", []):
            p = tp["photo"]
            if (p.get("license_code") or "").lower() in ABIERTAS:
                v.update({"foto": p.get("medium_url") or p.get("url", "").replace("square", "medium"), "autor": arreglar(p.get("attribution")), "licencia": p["license_code"].lower()}); break
    except Exception as ex: print("fallo", k, ex)
    time.sleep(1)
(DIR / "fotos.json").write_text(json.dumps(f, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("con foto:", sum(1 for v in f.values() if v.get("foto")), "de", len(f))
