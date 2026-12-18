"""Cria o projeto Supabase do Plano de Voo e grava as chaves.

    python supabase/criar_projeto.py

- Projeto `plano-de-voo` na organizacao paga do Carlos (custo aprovado em 27/11/2026: ~US$ 10/mes).
- Segredos (senha do banco, chave service_role) vao para `.env.local` (fora do git).
- `src/config.js` recebe so a URL e a chave publica (anon), que sao publicas por desenho.
Se o projeto ja existir, so le as chaves de novo (nao cria outro).
"""
from __future__ import annotations

import json
import secrets
import string
import time
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ORG = "rplpwtpmymmltioddxxc"
NOME, REGIAO = "plano-de-voo", "sa-east-1"
API = "https://api.supabase.com/v1"


def token_do_carlos() -> str:
    for linha in (Path.home() / "vestinsx-esteira" / ".env.local").read_text(encoding="utf-8").splitlines():
        if linha.startswith("SUPABASE_MGMT_TOKEN="):
            return linha.split("=", 1)[1].strip()
    raise SystemExit("token de administracao nao encontrado")


def chamar(metodo: str, caminho: str, corpo=None, token=None):
    """`token=None` usa o do Carlos (~/vestinsx-esteira/.env.local); senao, o token dado (ex.: o de outra pessoa)."""
    req = urllib.request.Request(API + caminho, method=metodo, data=None if corpo is None else json.dumps(corpo).encode(),
                                 headers={"Authorization": f"Bearer {token_do_carlos() if token is None else token}", "Content-Type": "application/json",
                                          "User-Agent": "plano-de-voo-setup"})
    with urllib.request.urlopen(req, timeout=60) as r:
        texto = r.read().decode()
    return json.loads(texto) if texto else None


def ler_env() -> dict:
    p = RAIZ / ".env.local"
    if not p.exists():
        return {}
    return dict(l.split("=", 1) for l in p.read_text(encoding="utf-8").splitlines() if "=" in l and not l.startswith("#"))


def gravar_env(valores: dict) -> None:
    (RAIZ / ".env.local").write_text("".join(f"{k}={v}\n" for k, v in valores.items()), encoding="utf-8")


def main() -> None:
    env = ler_env()
    projeto = next((p for p in chamar("GET", "/projects") if p.get("name") == NOME and p.get("organization_id") == ORG), None)
    if projeto is None:
        senha = "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(32))
        env["DB_SENHA"] = senha
        gravar_env(env)  # grava antes de criar: se algo cair no meio, a senha nao se perde
        projeto = chamar("POST", "/projects", {"organization_id": ORG, "name": NOME, "region": REGIAO,
                                                "db_pass": senha, "desired_instance_size": "micro"})
        print("projeto criado:", projeto["id"])
    ref = projeto["id"]
    for _ in range(90):
        estado = chamar("GET", f"/projects/{ref}")["status"]
        if estado == "ACTIVE_HEALTHY":
            break
        time.sleep(10)
    else:
        raise SystemExit(f"projeto ainda nao ficou pronto (estado {estado})")
    chaves = {k["name"]: k["api_key"] for k in chamar("GET", f"/projects/{ref}/api-keys") if k.get("name") in ("anon", "service_role")}
    url = f"https://{ref}.supabase.co"
    env.update({"SUPABASE_REF": ref, "SUPABASE_URL": url, "SUPABASE_ANON": chaves["anon"], "SUPABASE_SERVICE": chaves["service_role"]})
    gravar_env(env)
    (RAIZ / "src" / "config.js").write_text(
        '"use strict";\n/* Banco padrao (o do Carlos) e chave PUBLICA (anon); conexao.js escolhe o banco do aparelho: link, guardado ou este. */\n'
        f'const NUVEM = conexaoNaPartida({{ url: "{url}", chave: "{chaves["anon"]}" }}, globalThis.localStorage, globalThis.location, globalThis.history);\n', encoding="utf-8")
    print("pronto:", ref, "| estado ACTIVE_HEALTHY | chaves gravadas")


if __name__ == "__main__":
    main()
