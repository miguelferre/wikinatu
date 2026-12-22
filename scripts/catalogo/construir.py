"""Catálogo WikiNatu, fase 1: aves y rutas de la Xunta.

Cruza cada ruta (margen de 500 m) con los registros de aves de GBIF 2017-2025,
cuenta días-visita y escribe cifras por ruta. No publica registros ni coordenadas de observadores.
Valida con años retenidos (entreno 2017-2023, prueba 2024-2025). Los criterios están escritos
en CRITERIOS antes de ver el resultado.

Uso: python construir.py   (con el venv de ocelot-galicia)
Entradas: ver RUTAS_GEOJSON y REGISTROS. Salidas: web/data/catalogo/*.json y validacion.json.
"""
import json, os, re, sys
from pathlib import Path
import numpy as np, pandas as pd, geopandas as gpd

# Datos de entrada, fuera del repo. CATALOGO_DATOS cambia la carpeta.
MIA = Path(os.environ.get("CATALOGO_DATOS", Path(__file__).resolve().parents[3] / "MIA" / "_wip"))
RUTAS_GEOJSON = MIA / "wikinatu-catalogo" / "datos" / "xunta_sendas.geojson"
REGISTROS = MIA / "ocelot-galicia" / "datos" / "gbif_aves_galicia.parquet"
SALIDA = Path(__file__).resolve().parents[2] / "web" / "data" / "catalogo"
MARGEN_M = 500
EBIRD = "4fa7b334-ce0d-4e88-aaae-2e0c138d049e"
INAT = "50c9509d-22c7-4a22-a47d-8c48425ef4a7"

# Escritos antes de ver el resultado (decisión del plan, afirmación 4).
CRITERIOS = {
    "entreno": (2017, 2023), "prueba": (2024, 2025),
    "diasMinEntreno": 10, "diasMinPrueba": 10,   # por ruta, para comparar a igual esfuerzo
    "rutasMinPorCaso": 15,                        # un caso (especie, mes) necesita 15 rutas con días en ambos periodos
    "ndcgSobreAzarMin": 1.2,
    "especiesMin": 30,                            # mínimo de especies evaluables para dar el criterio por bueno
    "ordenRutas": {"spearmanMin": 0.5, "diasRiqueza": 20, "diasPrueba": 10},
    "estacionalidadSpearmanMin": 0.7,
}
MIN_DIAS_TASA = 10   # días mínimos en una ruta (o ruta y mes) para publicar una tasa
RIQUEZA_DIAS = 20
rng = np.random.default_rng(0)


def cargar():
    r = gpd.read_file(RUTAS_GEOJSON, encoding="utf-8").to_crs(25829)
    r = r[r.geometry.notna()].copy()
    ag = r.dissolve(by="ID", aggfunc={"NAME": "first", "TIPO_ITINERARIO": "first"}).reset_index()
    ag["km"] = ag.geometry.length / 1000
    buf = ag[["ID", "geometry"]].copy(); buf["geometry"] = ag.geometry.buffer(MARGEN_M)
    o = pd.read_parquet(REGISTROS)
    o = o[o.occurrencestatus == "PRESENT"].dropna(subset=["lat", "lon", "eventdate", "species"])
    o = gpd.GeoDataFrame(o, geometry=gpd.points_from_xy(o.lon, o.lat), crs=4326).to_crs(25829)
    j = gpd.sjoin(o[["species", "eventdate", "year", "datasetkey", "geometry"]], buf, predicate="within")
    j = pd.DataFrame(j.drop(columns="geometry"))
    j["eventdate"] = pd.to_datetime(j.eventdate)
    j["mes"] = j.eventdate.dt.month - 1
    j["sp"] = j.species.str.lower().str.replace(r"[^a-z]+", "_", regex=True).str.strip("_")
    return ag, j


def riqueza(dias_sp, n, veces=100):
    """Media y desviación de especies en n días elegidos al azar (rarefacción)."""
    if len(dias_sp) < n: return None
    v = [len(set().union(*dias_sp.sample(n, random_state=int(rng.integers(1e9))))) for _ in range(veces)]
    return float(np.mean(v)), float(np.std(v))


def ndcg(rank_por, rel, k=10):
    """NDCG@k de ordenar por rank_por (mayor primero) con relevancia rel."""
    k = min(k, len(rel))
    d = 1 / np.log2(np.arange(2, k + 2))
    orden = np.argsort(-(rank_por + rng.random(len(rank_por)) * 1e-9))[:k]
    ideal = np.sort(rel)[::-1][:k]
    ig = (ideal * d).sum()
    return (rel[orden] * d).sum() / ig if ig > 0 else np.nan


def ndcg_azar(rel, veces=200, k=10):
    return np.nanmean([ndcg(rng.random(len(rel)), rel, k) for _ in range(veces)])


def tabla_tasas(j, ids_ok, anio0, anio1, mes=None):
    """Tasa de cada especie por ruta: días con la especie / días con aves, en el periodo."""
    s = j[(j.year >= anio0) & (j.year <= anio1)]
    if mes is not None: s = s[s.mes == mes]
    dias = s.groupby("ID").eventdate.nunique()
    par = s.groupby(["ID", "sp"]).eventdate.nunique().rename("n").reset_index()
    par["dias"] = par.ID.map(dias)
    par["tasa"] = par.n / par.dias
    return dias, par


def validar(j):
    e0, e1 = CRITERIOS["entreno"]; p0, p1 = CRITERIOS["prueba"]
    res = {"criterios": {k: (list(v) if isinstance(v, tuple) else v) for k, v in CRITERIOS.items()}}
    # 1. Orden de rutas por riqueza a igual esfuerzo
    dias_e = j[(j.year >= e0) & (j.year <= e1)].groupby(["ID", "eventdate"]).sp.apply(set)
    dias_p = j[(j.year >= p0) & (j.year <= p1)].groupby(["ID", "eventdate"]).sp.apply(set)
    ne = CRITERIOS["ordenRutas"]["diasRiqueza"]; np_ = CRITERIOS["ordenRutas"]["diasPrueba"]
    filas = []
    for i in set(dias_e.index.get_level_values(0)) & set(dias_p.index.get_level_values(0)):
        a = riqueza(dias_e.loc[i], ne, 50); b = riqueza(dias_p.loc[i], np_, 50)
        if a and b: filas.append((i, a[0], b[0], len(dias_e.loc[i]), len(dias_p.loc[i])))
    d = pd.DataFrame(filas, columns=["ID", "ent", "pru", "dias_e", "dias_p"])
    rho = d[["ent", "pru"]].corr("spearman").iloc[0, 1] if len(d) > 5 else np.nan
    rho_crudo = d[["dias_e", "dias_p"]].corr("spearman").iloc[0, 1] if len(d) > 5 else np.nan
    res["ordenRutas"] = {"rutas": int(len(d)), "spearman": round(float(rho), 3),
                         "spearmanDiasContraDias": round(float(rho_crudo), 3),
                         "pasa": bool(rho >= CRITERIOS["ordenRutas"]["spearmanMin"])}
    # 2. Una especie, todo el año, y una especie y un mes
    def caso(mes):
        de, te = tabla_tasas(j, None, e0, e1, mes); dp, tp = tabla_tasas(j, None, p0, p1, mes)
        oke = de[de >= CRITERIOS["diasMinEntreno"]].index; okp = dp[dp >= CRITERIOS["diasMinPrueba"]].index
        rutas = sorted(set(oke) & set(okp))
        out = {}; out_esf = {}
        if len(rutas) < CRITERIOS["rutasMinPorCaso"]: return out, len(rutas)
        te = te[te.ID.isin(rutas)].pivot(index="ID", columns="sp", values="tasa").reindex(rutas).fillna(0)
        tp = tp[tp.ID.isin(rutas)].pivot(index="ID", columns="sp", values="tasa").reindex(rutas).fillna(0)
        for sp in te.columns.intersection(tp.columns):
            rel = tp[sp].values
            if (rel > 0).sum() < 5: continue          # sin presencia en prueba no se puede juzgar
            a = ndcg(te[sp].values, rel); b = ndcg_azar(rel, 100)
            if b and b > 0:
                out[sp] = float(a / b)
                esf = ndcg(de.reindex(rutas).values.astype(float), rel)   # referencia: ordenar solo por días de visita
                out_esf[sp] = float(esf / b)
        caso.esf = out_esf
        return out, len(rutas)
    anual, nr = caso(None)
    esf_anual = dict(caso.esf)
    res["especieAnual"] = {"rutasComparables": nr, "especies": len(anual),
                           "pasan": int(sum(v >= CRITERIOS["ndcgSobreAzarMin"] for v in anual.values())),
                           "mediana": round(float(np.median(list(anual.values()))), 2) if anual else None}
    gana = [anual[k] > esf_anual[k] for k in anual if k in esf_anual]
    res["especieAnual"]["frenteAEsfuerzo"] = {"ganaLaTasa": int(sum(gana)), "de": len(gana),
        "medianaEsfuerzo": round(float(np.median(list(esf_anual.values()))), 2)}
    res["especieAnual"]["pasa"] = bool(res["especieAnual"]["especies"] >= CRITERIOS["especiesMin"] and
                                       res["especieAnual"]["mediana"] and res["especieAnual"]["mediana"] >= CRITERIOS["ndcgSobreAzarMin"])
    meses = []
    for m in range(12):
        c, n = caso(m); meses.append((c, n))
    res["especieMes"] = [{"mes": m + 1, "rutasComparables": n, "especies": len(c),
                          "pasan": int(sum(v >= CRITERIOS["ndcgSobreAzarMin"] for v in c.values()))} for m, (c, n) in enumerate(meses)]
    # 3. Estacionalidad nacional: perfil mensual de cada especie, entreno frente a prueba
    def perfil(a0, a1):
        s = j[(j.year >= a0) & (j.year <= a1)]
        dm = s.groupby("mes").apply(lambda x: x.groupby(["ID", "eventdate"]).ngroups)
        pm = s.groupby(["sp", "mes"]).apply(lambda x: x.groupby(["ID", "eventdate"]).ngroups)
        return (pm / dm).unstack("mes").reindex(columns=range(12)).fillna(0)
    pe, pp = perfil(e0, e1), perfil(p0, p1)
    est = {}
    for sp in pe.index.intersection(pp.index):
        if pe.loc[sp].sum() < 0.05 or pp.loc[sp].sum() < 0.05: continue
        est[sp] = float(pd.Series(pe.loc[sp].values).corr(pd.Series(pp.loc[sp].values), method="spearman"))
    res["estacionalidad"] = {"especies": len(est), "pasan": int(sum(v >= CRITERIOS["estacionalidadSpearmanMin"] for v in est.values())),
                             "mediana": round(float(np.nanmedian(list(est.values()))), 2) if est else None}
    res["porEspecie"] = {"anual": {k: round(v, 2) for k, v in anual.items()},
                         "meses": {str(m + 1): {k: round(v, 2) for k, v in c.items()} for m, (c, n) in enumerate(meses)},
                         "estacionalidad": {k: round(v, 2) for k, v in est.items()}}
    return res


def publicar(ag, j, val):
    SALIDA.mkdir(parents=True, exist_ok=True)
    # rutas.json: líneas simplificadas
    g = ag.copy(); g["geometry"] = g.geometry.simplify(30)
    g = g.to_crs(4326)
    rutas = []
    for _, f in g.iterrows():
        geom = f.geometry
        partes = [geom] if geom.geom_type == "LineString" else list(geom.geoms)
        lineas = [[[round(x, 4), round(y, 4)] for x, y, *_ in p.coords] for p in partes if p.geom_type == "LineString"]
        rutas.append({"id": f"xunta:{f.ID}", "nombre": f.NAME, "tipo": f.TIPO_ITINERARIO, "km": round(float(ag.loc[_, "km"]), 1), "lineas": lineas})
    (SALIDA / "rutas.json").write_text(json.dumps({"fuente": "IET – Xunta de Galicia, itinerarios de interés paisajístico (IDEG)", "rutas": rutas},
                                       ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # rutas-aves.json
    pasa_anual = {k for k, v in val["porEspecie"]["anual"].items() if v >= CRITERIOS["ndcgSobreAzarMin"]}
    out = []
    for i, s in j.groupby("ID"):
        dias_sp = s.groupby("eventdate").sp.apply(set)
        dias = len(dias_sp)
        mes_dias = s.groupby("mes").eventdate.nunique().reindex(range(12)).fillna(0).astype(int).tolist()
        rq = riqueza(dias_sp, RIQUEZA_DIAS) if dias >= RIQUEZA_DIAS else None
        tasas = {}
        if dias >= MIN_DIAS_TASA:
            par = s.groupby(["sp", "mes"]).eventdate.nunique().unstack("mes").reindex(columns=range(12)).fillna(0)
            anual_n = s.groupby("sp").eventdate.nunique()
            for sp in anual_n.index[anual_n >= 3]:
                fila = [round(100 * par.loc[sp, m] / mes_dias[m]) if mes_dias[m] >= MIN_DIAS_TASA else None for m in range(12)]
                fila.append(round(100 * anual_n[sp] / dias))
                tasas[sp] = fila
        fu = s.datasetkey.map(lambda k: "eBird" if k == EBIRD else ("iNaturalist" if k == INAT else "otras")).value_counts()
        out.append({"id": f"xunta:{i}", "dias": dias,
                    "riqueza20": {"media": round(rq[0], 1), "sd": round(rq[1], 1)} if rq else None,
                    "especies": int(s.sp.nunique()), "porMes": mes_dias, "tasas": tasas,
                    "fuentes": {k: int(fu.get(k, 0)) for k in ("eBird", "iNaturalist", "otras")},
                    "fiabilidad": "suficiente" if dias >= RIQUEZA_DIAS else "insuficiente"})
    (SALIDA / "rutas-aves.json").write_text(json.dumps({"grupo": "aves", "margenM": MARGEN_M, "periodo": [2017, 2025], "rutas": out},
                                            ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # especies.json: ids, nombre científico y marca de validación
    nombres = j.drop_duplicates("sp").set_index("sp").species
    esp = []
    est = val["porEspecie"]["estacionalidad"]
    for sp, nombre in nombres.items():
        a = val["porEspecie"]["anual"].get(sp)
        ms = [val["porEspecie"]["meses"][str(m + 1)].get(sp) for m in range(12)]
        esp.append({"id": sp, "cientifico": nombre, "grupo": "aves",
                    "validaAnual": bool(a is not None and a >= CRITERIOS["ndcgSobreAzarMin"]),
                    "validaMes": [bool(x is not None and x >= CRITERIOS["ndcgSobreAzarMin"]) for x in ms],
                    "estacional": bool(est.get(sp, -1) >= CRITERIOS["estacionalidadSpearmanMin"])})
    (SALIDA / "especies.json").write_text(json.dumps(esp, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    pub = {k: v for k, v in val.items() if k != "porEspecie"}
    (SALIDA / "validacion.json").write_text(json.dumps(pub, ensure_ascii=False, indent=1), encoding="utf-8")
    return len(out), len(esp)


if __name__ == "__main__":
    ag, j = cargar()
    print("rutas:", len(ag), "| registros en margen:", len(j), flush=True)
    val = validar(j)
    print(json.dumps({k: v for k, v in val.items() if k not in ("porEspecie", "criterios")}, ensure_ascii=False, indent=1), flush=True)
    print(publicar(ag, j, val))
