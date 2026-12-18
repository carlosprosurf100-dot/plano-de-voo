"""Monta o banco de UMA pessoa com o token de administracao dela e escreve o link e a mensagem de WhatsApp.

    python supabase/novo_banco.py <pessoa> [--nome "Vera"]

Le  ~/.plano-de-voo-bancos/<pessoa>.env   (PESSOA, EMAIL_APP, SUPABASE_ACCESS_TOKEN)
Grava no mesmo arquivo SUPABASE_REF, SUPABASE_URL, SUPABASE_ANON e cria <pessoa>-mensagem.txt.
Pode rodar de novo a qualquer momento: nada que ja existe e criado outra vez.
A chave service_role vive so na memoria; o link so vai para o arquivo, nunca para a tela.
"""
from __future__ import annotations

import argparse
import json
import re
import secrets
import string
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import conferir as _conferir  # noqa: E402
from conferir import Alvo  # noqa: E402
from conexao import link_de_conexao  # noqa: E402
from criar_projeto import API, NOME, REGIAO, chamar  # noqa: E402

PASTA = Path.home() / ".plano-de-voo-bancos"
ORG_PADRAO = "Plano de Voo"
TENTATIVAS, ESPERA = 90, 10  # 15 minutos


def _arquivo(nome: str, sufixo: str) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9_-]+", nome or ""):
        raise SystemExit(f"nome de pessoa invalido: use so letras, numeros, - e _ ({nome!r})")
    return PASTA / f"{nome}{sufixo}"


def ler_pessoa(nome: str) -> dict:
    p = _arquivo(nome, ".env")
    if not p.exists():
        raise SystemExit(f"nao achei {p}: crie o arquivo com PESSOA=, EMAIL_APP= e SUPABASE_ACCESS_TOKEN=")
    env = {}
    for linha in p.read_text(encoding="utf-8").splitlines():
        if "=" in linha and not linha.lstrip().startswith("#"):
            k, v = linha.split("=", 1)
            env[k.strip()] = v.strip()
    return env


def gravar_pessoa(nome: str, valores: dict) -> None:
    """Mantem todas as linhas; troca so as chaves dadas e acrescenta as que faltam."""
    p = _arquivo(nome, ".env")
    linhas = p.read_text(encoding="utf-8").splitlines() if p.exists() else []
    falta = dict(valores)
    for i, linha in enumerate(linhas):
        if "=" in linha and not linha.lstrip().startswith("#"):
            k = linha.split("=", 1)[0].strip()
            if k in falta:
                linhas[i] = f"{k}={falta.pop(k)}"
    linhas += [f"{k}={v}" for k, v in falta.items()]
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text("\n".join(linhas) + "\n", encoding="utf-8")


def mensagem(nome_visivel: str, link: str) -> str:
    return f"""Oi, {nome_visivel}! Seu Plano de Voo está pronto.

No computador: abra este link e entre com o seu e-mail (chega um código de 6 números):
{link}

No celular (Android):
1. Instale o app pelo arquivo que vou te mandar (o celular pede para permitir "instalar apps desta fonte").
2. Abra o app e toque em "Usar outro banco".
3. Cole este mesmo link e toque em "Conectar".
4. Entre com o seu e-mail e o código.

Entre primeiro no celular e só depois no computador: o código por e-mail tem limite por hora.

Seus dados ficam num banco só seu, no Supabase. Eu tenho acesso de administrador a ele para instalar as atualizações.
Se um dia aparecer "banco pausado", é porque ficou uma semana sem uso: me avise que eu religo.
"""


def _email_do_membro(m) -> str:
    if isinstance(m, str):
        return m
    u = m.get("user") if isinstance(m.get("user"), dict) else {}
    return m.get("email") or m.get("user_email") or u.get("email") or ""


class ApiReal:
    """Fala com o Supabase com o token da pessoa. A service_role so passa por aqui, em memoria."""

    def __init__(self, token: str):
        self.token = token

    def _c(self, metodo, caminho, corpo=None):
        return chamar(metodo, caminho, corpo, token=self.token)

    def organizacoes(self):
        return self._c("GET", "/organizations") or []

    def criar_organizacao(self, nome):
        return self._c("POST", "/organizations", {"name": nome})

    def membros(self, slug):
        return [e for e in (_email_do_membro(m) for m in (self._c("GET", f"/organizations/{slug}/members") or [])) if e]

    def projetos(self):
        return self._c("GET", "/projects") or []

    def criar_projeto(self, org_id, nome, regiao, senha):
        return self._c("POST", "/projects", {"organization_id": org_id, "name": nome, "region": regiao, "db_pass": senha})

    def estado(self, ref):
        return self._c("GET", f"/projects/{ref}")["status"]

    def chaves(self, ref):
        return {k["name"]: k["api_key"] for k in self._c("GET", f"/projects/{ref}/api-keys") or [] if k.get("name") in ("anon", "service_role")}

    def _admin(self, metodo, url, service, corpo=None):
        req = urllib.request.Request(url + "/auth/v1/admin/users" + ("?per_page=1000" if metodo == "GET" else ""), method=metodo,
                                     data=None if corpo is None else json.dumps(corpo).encode(),
                                     headers={"apikey": service, "Authorization": f"Bearer {service}", "Content-Type": "application/json",
                                              "User-Agent": "plano-de-voo-setup"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                texto = r.read().decode()
        except urllib.error.HTTPError as e:
            raise SystemExit(f"o Supabase recusou {metodo} em auth/admin/users (HTTP {e.code})") from None
        return json.loads(texto) if texto else None

    def usuarios(self, url, service):
        r = self._admin("GET", url, service)
        lista = r.get("users", []) if isinstance(r, dict) else (r or [])
        return [u.get("email", "") for u in lista if u.get("email")]

    def criar_usuario(self, url, service, email):
        self._admin("POST", url, service, {"email": email, "email_confirm": True})

    def aplicar_esquema(self, alvo):
        _conferir.aplicar_esquema(alvo)

    def configurar_login(self, alvo):
        _conferir.configurar_login(alvo)

    def conferir(self, alvo):
        return _conferir.conferir(alvo)


def _passo(nome: str, novo: bool) -> None:
    print(f"passo: {nome} … {'ok' if novo else 'ja existia'}")


def montar(pessoa: str, api=None, nome: str | None = None) -> str:
    env = ler_pessoa(pessoa)
    falta = [k for k in ("SUPABASE_ACCESS_TOKEN", "EMAIL_APP") if not env.get(k)]
    if falta:
        raise SystemExit(f"falta preencher em {_arquivo(pessoa, '.env')}: {', '.join(falta)}")
    token, email = env["SUPABASE_ACCESS_TOKEN"], env["EMAIL_APP"]
    api = api or ApiReal(token)

    orgs = api.organizacoes()
    if len(orgs) > 1:
        raise SystemExit("a conta tem mais de uma organizacao no Supabase; diga qual usar. Organizacoes: " + ", ".join(o.get("name", o.get("id", "?")) for o in orgs))
    novo = not orgs
    org = api.criar_organizacao(ORG_PADRAO) if novo else orgs[0]
    _passo("organizacao", novo)

    if email.lower() not in {m.lower() for m in api.membros(org["id"])}:
        raise SystemExit(f"O e-mail {email} não é membro da organização do Supabase: o Supabase só manda o código para membros. "
                         "Use o e-mail da conta Supabase ou convide este e-mail na equipe.")
    _passo("e-mail na equipe", True)

    projeto = next((p for p in api.projetos() if p.get("name") == NOME and p.get("organization_id") == org["id"]), None)
    novo = projeto is None
    if novo:
        senha = "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(32))  # nunca guardada nem impressa
        projeto = api.criar_projeto(org["id"], NOME, REGIAO, senha)
    ref = projeto["id"]
    estado = None
    for _ in range(TENTATIVAS):
        estado = api.estado(ref)
        if estado == "ACTIVE_HEALTHY":
            break
        time.sleep(ESPERA)
    else:
        raise SystemExit(f"o projeto {ref} ainda nao ficou pronto depois de 15 minutos (estado {estado}); rode de novo mais tarde")
    _passo("projeto", novo)

    chaves = api.chaves(ref)
    if not chaves.get("anon"):
        raise SystemExit("O projeto não tem a chave anon antiga; o app precisa dela.")
    if not chaves.get("service_role"):
        raise SystemExit("O projeto não tem a chave service_role; preciso dela para criar o usuário.")
    anon, service, url = chaves["anon"], chaves["service_role"], f"https://{ref}.supabase.co"
    gravar_pessoa(pessoa, {"SUPABASE_REF": ref, "SUPABASE_URL": url, "SUPABASE_ANON": anon})
    _passo("chaves", True)

    alvo = Alvo(ref, url, anon, token)
    api.aplicar_esquema(alvo)
    _passo("esquema", True)
    api.configurar_login(alvo)
    _passo("login", True)
    existe = email.lower() in {u.lower() for u in api.usuarios(url, service)}
    if not existe:
        api.criar_usuario(url, service, email)
    _passo("usuario", not existe)

    if not api.conferir(alvo):
        raise SystemExit(1)
    _passo("conferencia", True)

    visivel = nome or env.get("PESSOA", pessoa).capitalize()
    link = link_de_conexao(ref, anon, visivel)
    arquivo = _arquivo(pessoa, "-mensagem.txt")
    arquivo.write_text(mensagem(visivel, link), encoding="utf-8")
    print(f"pronto: {ref} | link e mensagem em {arquivo}")
    return link


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pessoa")
    ap.add_argument("--nome", help="nome que aparece no link (padrao: PESSOA com inicial maiuscula)")
    a = ap.parse_args()
    montar(a.pessoa, nome=a.nome)
