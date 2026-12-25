"""Nombres comunes (es) y foto con licencia abierta de cada especie del catálogo, desde la API de iNaturalist.
Escribe web/data/catalogo/fotos.json: {id: {es, en, foto, autor, licencia, taxon}}. Una consulta por segundo."""
import json, time, urllib.parse, urllib.request
from pathlib import Path
from texto import arreglar

DIR = Path(__file__).resolve().parents[2] / "web" / "data" / "catalogo"
ABIERTAS = {"cc0", "cc-by", "cc-by-sa", "cc-by-nc", "cc-by-nc-sa", "cc-by-nd", "cc-by-nc-nd"}
esp = json.loads((DIR / "especies.json").read_text(encoding="utf-8"))
dest = DIR / "fotos.json"
out = json.loads(dest.read_text(encoding="utf-8")) if dest.exists() else {}


def pedir(url):
    rq = urllib.request.Request(url, headers={"User-Agent": "WikiNatu-catalogo/1.0 (proyecto personal)"})
    with urllib.request.urlopen(rq, timeout=30) as r:
        return json.load(r)


for i, e in enumerate(esp):
    if e["id"] in out: continue
    try:
        q = urllib.parse.urlencode({"q": e["cientifico"], "rank": "species", "locale": "es", "per_page": 5})
        r = pedir("https://api.inaturalist.org/v1/taxa?" + q)["results"]
        t = next((x for x in r if x["name"].lower() == e["cientifico"].lower()), r[0] if r else None)
        if not t: out[e["id"]] = {}; continue
        f = t.get("default_photo") or {}
        lic = (f.get("license_code") or "").lower()
        ficha = {"es": t.get("preferred_common_name"), "taxon": t["id"]}
        if f and lic in ABIERTAS:
            ficha.update({"foto": f.get("medium_url"), "autor": arreglar(f.get("attribution")), "licencia": lic})
        out[e["id"]] = ficha
    except Exception as ex:
        print("fallo", e["id"], ex, flush=True)
    if i % 25 == 0:
        dest.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"); print(i, flush=True)
    time.sleep(1.0)
dest.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("hecho", len(out), "con foto:", sum(1 for v in out.values() if v.get("foto")))
