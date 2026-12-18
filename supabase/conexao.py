"""O link de conexao do Plano de Voo (o mesmo de src/conexao.js): leva o banco de uma pessoa para o aparelho dela.

    https://carlosprosurf100-dot.github.io/plano-de-voo/#conectar=<carga>

<carga> = base64url, sem "=", do JSON {"u": ref, "k": chave anon, "n": nome}, nessa ordem, sem espacos e sem
escapar acento. So vale com chave PUBLICA (anon) do proprio ref: service_role nunca entra num link.
"""
from __future__ import annotations

import base64
import json
import re

SITE = "https://carlosprosurf100-dot.github.io/plano-de-voo/"
_MARCA = "#conectar="


def _b64_texto(carga: str):
    try:
        return json.loads(base64.urlsafe_b64decode(carga + "=" * (-len(carga) % 4)).decode("utf-8"))
    except Exception:
        return None


def _chave_vale(chave, ref: str) -> bool:
    if not isinstance(chave, str):
        return False
    partes = chave.split(".")
    if len(partes) != 3 or not all(re.fullmatch(r"[A-Za-z0-9_-]+", p) for p in partes):
        return False
    corpo = _b64_texto(partes[1])
    return isinstance(corpo, dict) and corpo.get("role") == "anon" and corpo.get("ref") == ref


def _nome_vale(nome) -> bool:
    if not isinstance(nome, str):
        return False
    limpo = nome.strip()
    return 1 <= len(limpo.encode("utf-16-le")) // 2 <= 40 and not re.search(r"[\x00-\x1f\x7f-\x9f]", limpo)


def link_de_conexao(ref: str, anon: str, nome: str) -> str:
    corpo = json.dumps({"u": ref, "k": anon, "n": nome}, separators=(",", ":"), ensure_ascii=False)
    return SITE + _MARCA + base64.urlsafe_b64encode(corpo.encode("utf-8")).decode("ascii").rstrip("=")


def conexao_do_link(texto: str) -> dict | None:
    """O link inteiro ou so a carga; espaco em volta e texto depois da carga (o resto do WhatsApp) nao contam."""
    t = (texto or "").strip()
    i = t.find(_MARCA)
    achou = re.match(r"[A-Za-z0-9_-]+", t[i + len(_MARCA):] if i >= 0 else t)
    if not achou:
        return None
    o = _b64_texto(achou.group(0))
    if not isinstance(o, dict):
        return None
    ref, chave, nome = o.get("u"), o.get("k"), o.get("n")
    if not (isinstance(ref, str) and re.fullmatch(r"[a-z]{20}", ref) and _chave_vale(chave, ref) and _nome_vale(nome)):
        return None
    return {"ref": ref, "url": f"https://{ref}.supabase.co", "chave": chave, "nome": nome.strip()}
