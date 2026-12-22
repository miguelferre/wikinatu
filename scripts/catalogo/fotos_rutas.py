"""Una foto de paisaje por ruta, de Wikimedia Commons: geolocalizada a menos de 1 km de la ruta y con licencia abierta.
Escribe web/data/catalogo/rutas-fotos.json {id: {foto, pagina, titulo, autor, licencia, m}} (m = distancia en metros)."""
import json, re, time, math, urllib.parse, urllib.request
from pathlib import Path

DIR = Path(__file__).resolve().parents[2] / "web" / "data" / "catalogo"
API = "https://commons.wikimedia.org/w/api.php"
OK = re.compile(r"^(cc[- ]by(-sa)?[- ]\d|cc0|public domain|pd)", re.I)
MAL = re.compile(r"\b(map|mapa|mapas|escudo|logo|coat|bandera|flag|cartel|panel|plano|diagram|gr[ _-]?\d|señal|se[ñn]al|sello|stamp)\b|\.svg|\.pdf|\.tif", re.I)
dest = DIR / "rutas-fotos.json"
out = json.loads(dest.read_text(encoding="utf-8")) if dest.exists() else {}


def pedir(params):
    url = API + "?" + urllib.parse.urlencode({**params, "format": "json", "formatversion": 2})
    rq = urllib.request.Request(url, headers={"User-Agent": "WikiNatu-catalogo/1.0 (proyecto personal; https://github.com/miguelferre/wikinatu)"})
    with urllib.request.urlopen(rq, timeout=40) as r:
        return json.load(r)


def puntos(r):
    ls = sorted(r["lineas"], key=len, reverse=True)[0]
    n = len(ls)
    return [ls[int(n * f)] for f in (0.1, 0.35, 0.6, 0.85)] if n > 4 else [ls[0], ls[-1]]


def candidatas(lon, lat):
    d = pedir({"action": "query", "generator": "geosearch", "ggscoord": f"{lat}|{lon}", "ggsradius": 1000, "ggsnamespace": 6, "ggslimit": 15,
               "prop": "imageinfo|coordinates", "iiprop": "url|extmetadata|mime", "iiurlwidth": 640})
    res = []
    for p in d.get("query", {}).get("pages", []):
        ii = (p.get("imageinfo") or [None])[0]
        if not ii or ii.get("mime") != "image/jpeg" or MAL.search(p["title"]): continue
        em = ii.get("extmetadata", {})
        lic = em.get("LicenseShortName", {}).get("value", "")
        if not OK.search(lic): continue
        autor = re.sub(r"<[^>]+>", "", em.get("Artist", {}).get("value", "")).strip()
        if not autor: continue
        ct = (p.get("coordinates") or [{}])[0]
        dist = ct.get("dist") if ct.get("dist") is not None else (p.get("index", 99) * 50)
        res.append({"foto": ii["thumburl"], "pagina": ii["descriptionurl"], "titulo": re.sub(r"^File:|\.\w+$", "", p["title"]), "autor": autor[:120], "licencia": lic, "m": round(dist)})
    return res


rutas = json.loads((DIR / "rutas.json").read_text(encoding="utf-8"))["rutas"]
for i, r in enumerate(rutas):
    if r["id"] in out: continue
    mejor = None
    try:
        for lon, lat in puntos(r):
            for c in candidatas(lon, lat):
                if mejor is None or c["m"] < mejor["m"]: mejor = c
            time.sleep(0.6)
    except Exception as ex:
        print("fallo", r["id"], ex, flush=True); time.sleep(3)
    out[r["id"]] = mejor or {}
    if i % 20 == 0:
        dest.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"); print(i, sum(1 for v in out.values() if v), flush=True)
dest.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("hecho", len(out), "con foto:", sum(1 for v in out.values() if v))
