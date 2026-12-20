"""Monta o banco de UMA pessoa com o token de administracao dela e escreve o link e a mensagem de WhatsApp.

    python supabase/novo_banco.py <pessoa> [--nome "Ana"]
    python supabase/novo_banco.py <pessoa> --so-mensagem --ditado <link>   (so reescreve a mensagem, sem rede)

Le  ~/.plano-de-voo-bancos/<pessoa>.env   (PESSOA, EMAIL_APP, SUPABASE_ACCESS_TOKEN e, se a pessoa tiver, SMTP_SENHA)
O remetente do codigo de login (passo "configurar o remetente", logo antes de "configurar o login") e:
  - o Gmail da pessoa, se o arquivo dela tiver SMTP_SENHA (a senha de app do Gmail de EMAIL_APP, com ou sem espacos);
  - senao, o remetente comum de ~/.plano-de-voo-bancos/remetente.txt (SMTP_USUARIO= e SMTP_SENHA=), o mesmo para
    todas as pessoas. Termina em .txt de proposito: atualizar_bancos.py so le *.env, entao ele nunca vira banco.
Grava no mesmo arquivo SUPABASE_REF, SUPABASE_URL, SUPABASE_ANON e cria <pessoa>-mensagem.txt.
So no ultimo passo, depois de tudo conferido, grava PRONTO=1: e esse marcador que faz atualizar_bancos.py
passar a contar o banco dessa pessoa (um banco pela metade nao trava as publicacoes do Carlos).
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
from conexao import conexao_do_link, link_de_conexao  # noqa: E402
from criar_projeto import API, NOME, REGIAO, chamar  # noqa: E402

PASTA = Path.home() / ".plano-de-voo-bancos"
ORG_PADRAO = "Plano de Voo"
ARQUIVO_REMETENTE = "remetente.txt"  # .txt, nao .env: atualizar_bancos.py so le *.env
TENTATIVAS, ESPERA = 90, 10  # 15 minutos
MORTOS = {"REMOVED", "INIT_FAILED", "PAUSE_FAILED", "RESTORE_FAILED", "GOING_DOWN"}  # nao adianta esperar


def _arquivo(nome: str, sufixo: str) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9_-]+", nome or ""):
        raise SystemExit(f"nome de pessoa invalido: use so letras, numeros, - e _ ({nome!r})")
    return PASTA / f"{nome}{sufixo}"


def ler_pessoa(nome: str) -> dict:
    p = _arquivo(nome, ".env")
    if not p.exists():
        raise SystemExit(f"nao achei {p}: crie o arquivo com PESSOA=, EMAIL_APP= e SUPABASE_ACCESS_TOKEN= (e SMTP_SENHA=, se a pessoa tiver senha de app)")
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


def mensagem(nome_visivel: str, link: str, link_ditado: str = "") -> str:
    bloco = ""
    entre = "Entre primeiro no celular e só depois no computador: o código por e-mail tem limite por hora."
    if link_ditado:
        bloco = f"""No computador, para ditar por voz (Windows 10 ou 11, 64 bits, 8 GB de memória):
1. Baixe o instalador: {link_ditado}
   Se o navegador avisar que o arquivo não é baixado com frequência, escolha "Manter".
2. Abra o arquivo "Instalar Ditado.exe". Se aparecer "O Windows protegeu o computador", clique em "Mais informações" e depois em "Executar assim mesmo" (a imagem que vou te mandar mostra onde).
3. Na primeira vez ele baixa a voz (700 MB) e pede o mesmo link de cima; depois, o seu e-mail e o código.
4. Escolha um nome de chamada: dizer esse nome e uma frase anota direto no seu Plano de Voo.

"""
        entre = "Entre primeiro no celular e só depois no computador e no Ditado: o código por e-mail tem limite por hora."
    return f"""Oi, {nome_visivel}! Seu Plano de Voo está pronto.

No computador: abra este link e entre com o seu e-mail (chega um código de 6 números):
{link}

No celular (Android):
1. Instale o app pelo arquivo que vou te mandar (o celular pede para permitir "instalar apps desta fonte").
2. Abra o app e toque em "Usar outro banco".
3. Cole este mesmo link e toque em "Conectar".
4. Entre com o seu e-mail e o código.

{bloco}{entre}

Seus dados ficam num banco só seu, no Supabase. Eu tenho acesso de administrador a ele para instalar as atualizações.
Se um dia aparecer "banco pausado", é porque ficou uma semana sem uso: me avise que eu religo.
"""


def _link_validado(ref: str, anon: str, visivel: str) -> str:
    """Monta o link de conexao e confere que o app o aceita (mesmo caminho do montar e do --so-mensagem)."""
    link = link_de_conexao(ref, anon, visivel)
    certo = conexao_do_link(link)
    if not certo or (certo["ref"], certo["chave"], certo["nome"]) != (ref, anon, visivel.strip()):
        raise SystemExit(f"o link gerado nao passa na validacao do app (nome {visivel!r}): o nome precisa ter de 1 a 40 caracteres, "
                         "sem quebra de linha; use --nome. Se o nome esta certo, a chave anon do projeto e que nao vale.")
    return link


def _detalhe(corpo: str) -> str:
    """O `message`/`code` do JSON de erro do Supabase, ou o comeco do corpo; sempre ate 200 caracteres."""
    try:
        o = json.loads(corpo)
    except ValueError:
        o = None
    if isinstance(o, dict):
        partes = [str(o[k]) for k in ("message", "code") if o.get(k)]
        if partes:
            return " | ".join(partes)[:200]
    return (corpo or "").strip()[:200]


def falha_http(passo: str, e: urllib.error.HTTPError) -> SystemExit:
    try:
        corpo = e.read().decode("utf-8", "replace")
    except Exception:  # noqa: BLE001
        corpo = ""
    return SystemExit(f"falhou em {passo}: HTTP {e.code}. {_detalhe(corpo)}".rstrip())


def _no_passo(passo: str, funcao, *args):
    """Roda uma chamada de administracao; se o Supabase recusar, para dizendo em que passo e por que."""
    try:
        return funcao(*args)
    except urllib.error.HTTPError as e:
        raise falha_http(passo, e) from None


class ApiReal:
    """Fala com o Supabase com o token da pessoa. A service_role so passa por aqui, em memoria."""

    def __init__(self, token: str):
        self.token = token

    def _c(self, passo, metodo, caminho, corpo=None):
        return _no_passo(passo, chamar, metodo, caminho, corpo, self.token)

    def organizacoes(self):
        return self._c("listar organizacoes", "GET", "/organizations") or []

    def criar_organizacao(self, nome):
        return self._c("criar organizacao", "POST", "/organizations", {"name": nome})

    def projetos(self):
        return self._c("listar projetos", "GET", "/projects") or []

    def criar_projeto(self, org_id, nome, regiao, senha):
        return self._c("criar projeto", "POST", "/projects", {"organization_id": org_id, "name": nome, "region": regiao, "db_pass": senha})

    def estado(self, ref):
        return self._c("ler estado do projeto", "GET", f"/projects/{ref}")["status"]

    def restaurar(self, ref):
        return self._c("religar projeto pausado", "POST", f"/projects/{ref}/restore", {})

    def chaves(self, ref):
        return {k["name"]: k["api_key"] for k in self._c("ler chaves do projeto", "GET", f"/projects/{ref}/api-keys") or [] if k.get("name") in ("anon", "service_role")}

    def _admin(self, metodo, url, service, corpo=None):
        req = urllib.request.Request(url + "/auth/v1/admin/users" + ("?per_page=1000" if metodo == "GET" else ""), method=metodo,
                                     data=None if corpo is None else json.dumps(corpo).encode(),
                                     headers={"apikey": service, "Authorization": f"Bearer {service}", "Content-Type": "application/json",
                                              "User-Agent": "plano-de-voo-setup"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                texto = r.read().decode()
        except urllib.error.HTTPError as e:
            raise falha_http("listar usuarios" if metodo == "GET" else "criar usuario", e) from None
        return json.loads(texto) if texto else None

    def usuarios(self, url, service):
        r = self._admin("GET", url, service)
        lista = r.get("users", []) if isinstance(r, dict) else (r or [])
        return [u.get("email", "") for u in lista if u.get("email")]

    def criar_usuario(self, url, service, email):
        self._admin("POST", url, service, {"email": email, "email_confirm": True})

    def aplicar_esquema(self, alvo):
        _conferir.aplicar_esquema(alvo)

    def configurar_remetente(self, alvo, email, senha):
        _conferir.configurar_remetente(alvo, email, senha)

    def configurar_login(self, alvo):
        _conferir.configurar_login(alvo)

    def conferir(self, alvo):
        return _conferir.conferir(alvo)


def remetente(pessoa: str, env: dict) -> tuple[str, str]:
    """(Gmail que envia o codigo, senha de app sem espacos): o da pessoa, se ela tiver senha; senao o comum."""
    if env.get("SMTP_SENHA"):
        return env["EMAIL_APP"], "".join(env["SMTP_SENHA"].split())
    comum = PASTA / ARQUIVO_REMETENTE
    if not comum.exists():
        raise SystemExit(
            f"falta o remetente do codigo: ponha SMTP_SENHA= em {_arquivo(pessoa, '.env')} (a senha de app do Gmail de EMAIL_APP) "
            f"ou crie {comum} com SMTP_USUARIO= (o Gmail que envia) e SMTP_SENHA= (a senha de app desse Gmail)")
    valores = {}
    for linha in comum.read_text(encoding="utf-8").splitlines():
        if "=" in linha and not linha.lstrip().startswith("#"):
            k, v = linha.split("=", 1)
            valores[k.strip()] = v.strip()
    falta = [k for k in ("SMTP_USUARIO", "SMTP_SENHA") if not valores.get(k)]
    if falta:
        raise SystemExit(f"falta preencher em {comum}: {', '.join(falta)}")
    return valores["SMTP_USUARIO"], "".join(valores["SMTP_SENHA"].split())


def _inicial_maiuscula(s: str) -> str:
    """So a primeira letra: .capitalize() poria o resto em minuscula ("Ana Maria" viraria "Ana maria")."""
    return s[:1].upper() + s[1:]


def _passo(nome: str, novo: bool) -> None:
    print(f"passo: {nome} … {'ok' if novo else 'ja existia'}")


def montar(pessoa: str, api=None, nome: str | None = None) -> str:
    env = ler_pessoa(pessoa)
    falta = [k for k in ("SUPABASE_ACCESS_TOKEN", "EMAIL_APP") if not env.get(k)]
    if falta:
        raise SystemExit(f"falta preencher em {_arquivo(pessoa, '.env')}: {', '.join(falta)}")
    token, email = env["SUPABASE_ACCESS_TOKEN"], env["EMAIL_APP"]
    usuario_smtp, senha_smtp = remetente(pessoa, env)
    api = api or ApiReal(token)

    orgs = api.organizacoes()
    if len(orgs) > 1:
        raise SystemExit("a conta tem mais de uma organizacao no Supabase; diga qual usar. Organizacoes: " + ", ".join(o.get("name", o.get("id", "?")) for o in orgs))
    novo = not orgs
    org = api.criar_organizacao(ORG_PADRAO) if novo else orgs[0]
    _passo("organizacao", novo)

    projeto = next((p for p in api.projetos() if p.get("name") == NOME), None)  # so uma organizacao: o nome basta
    novo = projeto is None
    if novo:
        senha = "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(32))  # nunca guardada nem impressa
        projeto = api.criar_projeto(org["id"], NOME, REGIAO, senha)
    ref = projeto["id"]
    estado, religado = None, False
    for _ in range(TENTATIVAS):
        estado = api.estado(ref)
        if estado == "ACTIVE_HEALTHY":
            break
        if estado == "INACTIVE" and not religado:
            print("projeto pausado: religando")
            api.restaurar(ref)
            religado = True
        elif estado in MORTOS:
            raise SystemExit(f"o projeto {ref} esta em estado {estado} e nao volta sozinho; veja no painel do Supabase")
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
    _no_passo("aplicar o esquema", api.aplicar_esquema, alvo)
    _passo("esquema", True)
    _no_passo("configurar o remetente", api.configurar_remetente, alvo, usuario_smtp, senha_smtp)
    _passo("remetente", True)
    _no_passo("configurar o login", api.configurar_login, alvo)
    _passo("login", True)
    existe = email.lower() in {u.lower() for u in api.usuarios(url, service)}
    if not existe:
        api.criar_usuario(url, service, email)
    _passo("usuario", not existe)

    if not api.conferir(alvo):
        raise SystemExit(1)
    _passo("conferencia", True)

    visivel = nome or _inicial_maiuscula(env.get("PESSOA") or pessoa)
    link = _link_validado(ref, anon, visivel)
    arquivo = _arquivo(pessoa, "-mensagem.txt")
    arquivo.write_text(mensagem(visivel, link), encoding="utf-8")
    gravar_pessoa(pessoa, {"PRONTO": "1"})  # por ultimo: so agora o banco conta para atualizar_bancos.py
    print(f"pronto: {ref} | link e mensagem em {arquivo}")
    return link


def so_mensagem(pessoa: str, link_ditado: str, nome: str | None = None) -> Path:
    """Reescreve <pessoa>-mensagem.txt com o link do Ditado, so com o que ja esta no arquivo da pessoa. Sem rede."""
    env = ler_pessoa(pessoa)
    if env.get("PRONTO") != "1":
        raise SystemExit(f"o banco de {pessoa} ainda nao esta PRONTO: rode novo_banco.py {pessoa} antes")
    ref, anon = env.get("SUPABASE_REF", ""), env.get("SUPABASE_ANON", "")
    if not env.get("SUPABASE_URL") or not anon or not ref:
        raise SystemExit(f"falta SUPABASE_URL/SUPABASE_ANON/SUPABASE_REF no arquivo de {pessoa}: rode novo_banco.py {pessoa} antes")
    visivel = nome or _inicial_maiuscula(env.get("PESSOA") or pessoa)
    link = _link_validado(ref, anon, visivel)
    arquivo = _arquivo(pessoa, "-mensagem.txt")
    arquivo.write_text(mensagem(visivel, link, link_ditado), encoding="utf-8")
    print(f"mensagem com o Ditado em {arquivo}")
    return arquivo


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pessoa")
    ap.add_argument("--nome", help="nome que aparece no link (padrao: PESSOA, com a primeira letra maiuscula)")
    ap.add_argument("--so-mensagem", action="store_true", help="so reescreve a mensagem, sem chamar o Supabase (exige --ditado)")
    ap.add_argument("--ditado", metavar="URL", help="link do instalador do Ditado; so com --so-mensagem")
    a = ap.parse_args()
    if a.ditado and not a.so_mensagem:
        ap.error("--ditado so vale junto com --so-mensagem")
    if a.so_mensagem:
        if not a.ditado:
            ap.error("--so-mensagem precisa de --ditado URL")
        so_mensagem(a.pessoa, a.ditado, nome=a.nome)
    else:
        montar(a.pessoa, nome=a.nome)


if __name__ == "__main__":
    main()
