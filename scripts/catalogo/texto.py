"""Repara tildes rotas. iNaturalist devuelve algunos autores ya mal codificados (UTF-8 leído como cp1252)."""
import re


def _palabra(m):
    s = m.group()
    for _ in range(3):  # a veces viene roto dos veces
        try: n = s.encode("cp1252").decode("utf-8")
        except UnicodeError: break
        if n == s: break
        s = n
    return s


def arreglar(texto):
    return re.sub(r"\S+", _palabra, texto) if texto else texto
