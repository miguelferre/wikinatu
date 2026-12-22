# Decisiones del catálogo de Galicia

Qué se decidió, por qué y cómo se comprobó. Cada cifra del catálogo (`web/catalogo.html`) pasa por estas reglas. El script es `scripts/catalogo/construir.py`.

## Qué decide el catálogo

1. ¿Qué ruta de Galicia elijo para ver más especies de aves?
2. ¿Qué ruta elijo para ver una especie concreta, y en qué mes?

## Decisiones

| Decisión | Elección | Por qué |
|---|---|---|
| Medida de «más especies» | Especies en 20 visitas elegidas al azar, repetido 100 veces | La riqueza cruda de una ruta sigue a su esfuerzo: Spearman 0,96 con los días de datos. Con el mismo esfuerzo baja a 0,60 y el orden cambia (7 de las 10 primeras coinciden) |
| Unidad de visita | Un día distinto con registros en el margen de la ruta | El conjunto de datos no trae observador |
| Margen de la ruta | 500 m | Las coordenadas de eBird tienen mediana de 25 m de incertidumbre |
| Medida de «una especie» | Tasa: días con la especie entre días con aves, por ruta y mes | Corrige el esfuerzo: una ruta muy visitada no gana por visitada |
| Rutas con pocos datos | Menos de 20 días: sin riqueza, con el aviso «pocos datos». Menos de 10 días (o de 10 en un mes): sin tasa | Se prefiere no dar cifra a dar una frágil. La estimación con modelo de satélite queda para la entrega 3 |
| Qué se publica | Cifras por ruta y la fuente. Ni registros ni coordenadas de observadores | Cumple CC BY (eBird) y CC BY-NC (iNaturalist) sin redistribuir registros |
| Especies sensibles | Se muestran todas las que da la fuente. Se descartan las posiciones que iNaturalist desplaza | Una posición desplazada daría una ruta falsa. El riesgo de furtivismo se valoró como bajo para esta web (2026-12-07) |
| Rutas | Itinerarios de interés paisajístico de la Xunta (IDEG, 266) | Descarga abierta y licencia compatible con CC BY. No son los GR ni los PR |
| Primera entrega | Aves y rutas de la Xunta | Es el grupo con más datos (72 % de los registros) |

## La prueba de años retenidos

El cálculo ve 2017 a 2023. Se compara con 2024 y 2025, que no vio. Los criterios se escribieron en `CRITERIOS` antes de ver el resultado. Se comparan rutas con al menos 10 días en los dos periodos.

| Criterio | Mínimo | Resultado |
|---|---|---|
| Orden de las rutas por riqueza (144 rutas): Spearman entre 2017-23 y 2024-25 | 0,5 | 0,86 |
| Orden de rutas para una especie: NDCG@10 sobre el azar, mediana de 267 especies | 1,2 | 8,7 |
| Lo mismo contra el simple esfuerzo (ordenar por días de visita) | La tasa debe ganar | Gana en 260 de 267 especies (mediana del esfuerzo: 1,6) |
| Pares especie y mes con orden validado | Cada par se juzga solo | Ver `web/data/catalogo/validacion.json` |
| Perfil mensual de una especie, 2017-23 frente a 2024-25 | 0,7 | Mediana 0,86 |

Una especie solo sale en el buscador si su orden anual pasa. Un mes solo sale con su propio orden si ese par pasa; si no, el mapa usa el dato de todo el año y lo avisa.

## Límites conocidos

- El orden de rutas por riqueza predice menos de lo que el esfuerzo se predice a sí mismo (0,86 frente a 0,93): una parte del orden sigue siendo cuántas personas visitan la ruta.
- eBird es el 91 % del dato dentro del margen. Hay más sesgo hacia lo que mira un observador de aves que hacia lo que vive allí.
- La costa mezcla hábitat y esfuerzo: la prueba no los separa.
- Solo aves. El resto de grupos entra en las entregas siguientes y cada uno necesita su propia prueba.
- Las 266 rutas son itinerarios de paisaje. Los GR y los PR no están todavía.

## Fuentes

- Rutas: IET – Xunta de Galicia, IDEG, capa `sendas/sendas/0`. Consultado el 2026-12-06.
- Aves: GBIF (Galicia, `gadmGid=ESP.12_1`), 2017-2025, eBird (CC BY 4.0), iNaturalist (CC BY-NC 4.0) y otros conjuntos.
- Nombres y fotos: iNaturalist, solo licencias abiertas con autor.
