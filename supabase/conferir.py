"""Aplica o esquema (opcional) e PROVA que estranhos nao chegam aos dados.

    python supabase/conferir.py            so confere
    python supabase/conferir.py --esquema  aplica so o esquema.sql antes (tudo ou nada)
    python supabase/conferir.py --aplicar  aplica esquema.sql e configura o login antes

Usa a chave PUBLICA (anon), sem login, como faria qualquer pessoa na internet.
"""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import criar_projeto  # noqa: E402
from criar_projeto import RAIZ, chamar  # noqa: E402
from conexao import SITE  # noqa: E402

TABELAS = ("itens", "planos", "config", "tipos_aviso", "respostas", "historico", "processos", "pessoas", "compartilhamentos",
           "pagamentos", "chaves_entrada")
# As unicas funcoes que quem esta logado chama (listas compartilhadas; a chave do atalho do iPhone, em Ajustes).
FUNCOES_DO_APP = ("pv_ve_lista", "pv_item_comum", "convidar", "responder_convite", "sair_do_compartilhamento",
                  "retratar_lista", "mudar_meu_nome", "gerar_chave_entrada", "estado_chave_entrada", "apagar_chave_entrada")
# A unica que a chave publica (anon) chama: o atalho do iPhone guarda na caixa de entrada de quem e a chave.
FUNCOES_DO_ATALHO = ("guardar_na_entrada",)

MODELO_EMAIL = """<h2>Seu código do Plano de Voo</h2>
<p style="font-size:28px;letter-spacing:6px;font-family:monospace"><b>{{ .Token }}</b></p>
<p>Digite este código na tela de entrar. Ele vale por 10 minutos.</p>
<p style="color:#777">Se não foi você que pediu, ignore este e-mail.</p>"""


class Alvo(NamedTuple):
    """Um projeto Supabase: ref, URL, chave publica (anon) e token de administracao (None = o do Carlos)."""
    ref: str
    url: str
    anon: str
    token: str | None


def alvo_do_carlos() -> Alvo:
    """O unico lugar que le o .env.local; so roda quando chamado."""
    env = criar_projeto.ler_env()
    return Alvo(env["SUPABASE_REF"], env["SUPABASE_URL"], env["SUPABASE_ANON"], None)


def sql(alvo: Alvo, consulta: str):
    return chamar("POST", f"/projects/{alvo.ref}/database/query", {"query": consulta}, token=alvo.token)


def publico(alvo: Alvo, metodo: str, caminho: str, corpo=None, so_apikey=False) -> tuple[int, str]:
    """Um pedido com a chave publica, sem login. so_apikey: so os cabecalhos que o atalho do iPhone manda."""
    cabecalhos = {"apikey": alvo.anon, "Content-Type": "application/json"}
    if not so_apikey:
        cabecalhos["Authorization"] = f"Bearer {alvo.anon}"
    req = urllib.request.Request(alvo.url + caminho, method=metodo, data=None if corpo is None else json.dumps(corpo).encode(),
                                 headers=cabecalhos)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def aplicar_esquema(alvo: Alvo) -> None:
    """Numa transacao so (se algo falhar, nada fica pela metade) e sem esperar mais de 5 s por uma tabela em uso."""
    sql(alvo, "begin;\nset local lock_timeout = '5s';\nset local statement_timeout = '40s';\n"
        + (RAIZ / "supabase" / "esquema.sql").read_text(encoding="utf-8") + "\ncommit;")
    print("esquema aplicado")


def aplicar(alvo: Alvo) -> None:
    aplicar_esquema(alvo)
    configurar_login(alvo)


def configurar_login(alvo: Alvo) -> None:
    chamar("PATCH", f"/projects/{alvo.ref}/config/auth", {
        "disable_signup": True,
        "site_url": SITE, "uri_allow_list": SITE + "**",
        "mailer_otp_exp": 600, "mailer_otp_length": 6,
        "mailer_subjects_magic_link": "Seu código do Plano de Voo",
        "mailer_templates_magic_link_content": MODELO_EMAIL,
        "mailer_subjects_confirmation": "Seu código do Plano de Voo",
        "mailer_templates_confirmation_content": MODELO_EMAIL,
        "external_email_enabled": True,
    }, token=alvo.token)
    print("login configurado")


def configurar_remetente(alvo: Alvo, email: str, senha: str) -> None:
    """Um Gmail como remetente do codigo (o remetente embutido do plano gratuito recusa modelo proprio).

    rate_limit_email_sent: o Supabase deixa 2 e-mails por hora, e a pessoa pede 3 codigos no primeiro dia
    (celular, computador e Ditado). Com remetente proprio o limite pode subir; 30 por hora fica muito abaixo
    do que o Gmail aceita mandar por dia."""
    chamar("PATCH", f"/projects/{alvo.ref}/config/auth", {
        "smtp_admin_email": email, "smtp_user": email, "smtp_pass": senha,
        "smtp_host": "smtp.gmail.com", "smtp_port": "465", "smtp_sender_name": "Plano de Voo",
        "rate_limit_email_sent": 30,
    }, token=alvo.token)
    print("remetente configurado")


def conferir(alvo: Alvo) -> bool:
    ok = True

    def prova(nome, condicao, detalhe=""):
        nonlocal ok
        ok &= bool(condicao)
        print(f"{'OK   ' if condicao else 'FALHA'} {nome}{'  ' + detalhe if detalhe and not condicao else ''}")

    for t in TABELAS:
        st, corpo = publico(alvo, "GET", f"/rest/v1/{t}?select=*")
        prova(f"estranho nao le {t}", st in (401, 403) or (st == 200 and corpo.strip() == "[]"), f"{st} {corpo[:80]}")
    st, corpo = publico(alvo, "POST", "/rest/v1/itens", {"id": "invasor", "lista": "entrada", "dados": {}})
    prova("estranho nao grava em itens", st in (401, 403), f"{st} {corpo[:80]}")
    st, corpo = publico(alvo, "POST", "/rest/v1/respostas", {"id": "invasor", "item": "x", "quando": "x", "resposta": "visto", "em": 1})
    prova("estranho nao grava em respostas", st in (401, 403), f"{st} {corpo[:80]}")
    st, corpo = publico(alvo, "POST", "/storage/v1/object/list/fotos", {"prefix": ""})
    prova("estranho nao lista fotos", st in (400, 401, 403) or corpo.strip() == "[]", f"{st} {corpo[:80]}")
    # O atalho do iPhone: a chave errada e recusada com a frase de sempre, inclusive so com a apikey (como o atalho)
    for nome, so_apikey in (("chave errada nao grava", False), ("o atalho chega so com a apikey", True)):
        st, corpo = publico(alvo, "POST", "/rest/v1/rpc/guardar_na_entrada", {"chave": "0" * 64, "texto": "teste-conferir"},
                            so_apikey=so_apikey)
        prova(nome, st == 400 and "Chave não reconhecida" in _mensagem(corpo), f"{st} {corpo[:80]}")
    nomes = ",".join(f"'{t}'" for t in TABELAS)
    linhas = sql(alvo, f"select relname, relrowsecurity from pg_class where relname in ({nomes}) and relnamespace = 'public'::regnamespace")
    todas = len(linhas) == len(TABELAS)
    prova(f"RLS ligada nas {len(TABELAS)} tabelas", todas and all(l["relrowsecurity"] for l in linhas), str(linhas))
    linhas = sql(alvo, "select has_table_privilege('authenticated', 'public.respostas', 'update') or "
                 "has_table_privilege('authenticated', 'public.respostas', 'delete') as muda") if todas else [{"muda": True}]
    prova("resposta dada nao se muda nem se apaga", not linhas[0]["muda"], str(linhas))
    linhas = sql(alvo, "select has_table_privilege('authenticated', 'public.historico', 'insert') or "
                 "has_table_privilege('authenticated', 'public.historico', 'update') or "
                 "has_table_privilege('authenticated', 'public.historico', 'delete') as grava") if todas else [{"grava": True}]
    prova("registro so se le", not linhas[0]["grava"], str(linhas))
    privilegios = " or ".join(f"has_table_privilege('authenticated', 'public.{t}', '{p}')"
                              for t in ("compartilhamentos", "pessoas") for p in ("insert", "update", "delete"))
    linhas = sql(alvo, f"select {privilegios} as muda") if todas else [{"muda": True}]
    prova("compartilhamento so muda por funcao", not linhas[0]["muda"], str(linhas))
    do_app = ",".join(f"'{f}'" for f in FUNCOES_DO_APP)
    do_atalho = ",".join(f"'{f}'" for f in FUNCOES_DO_ATALHO)
    for papel, fora, rotulo in (("anon", do_atalho, "fora o atalho do iPhone"), ("authenticated", do_app, "fora as do app")):
        linhas = sql(alvo, "select count(*)::int n from pg_proc p join pg_namespace n on n.oid = p.pronamespace "
                     f"where n.nspname = 'public' and has_function_privilege('{papel}', p.oid, 'execute') and p.proname not in ({fora})")
        prova(f"nenhuma funcao do banco aberta a {papel} ({rotulo})", linhas[0]["n"] == 0, str(linhas))
    return ok


def _mensagem(corpo: str) -> str:
    """O `message` da resposta do PostgREST (ou o corpo inteiro, se nao vier JSON)."""
    try:
        return str(json.loads(corpo).get("message", corpo))
    except (ValueError, AttributeError):
        return corpo


if __name__ == "__main__":
    alvo = alvo_do_carlos()
    if "--aplicar" in sys.argv:
        aplicar(alvo)
    elif "--esquema" in sys.argv:
        aplicar_esquema(alvo)
    sys.exit(0 if conferir(alvo) else 1)
