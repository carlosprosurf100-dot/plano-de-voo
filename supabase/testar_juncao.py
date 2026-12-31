"""Prova, no banco de verdade, como edicoes e respostas se juntam - e DESFAZ tudo no fim.

    python supabase/testar_juncao.py

Cada arquivo de ARQUIVOS vai numa transacao propria, com o esquema.sql na frente. Cada teste termina
com um erro de proposito ("TUDO_OK"), que obriga o Postgres a desfazer tudo, inclusive as mudancas do
esquema. Qualquer outra resposta, ate "deu certo", e falha.
"""
from __future__ import annotations

import sys
import urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from conferir import alvo_do_carlos, sql as _sql  # noqa: E402
from criar_projeto import RAIZ  # noqa: E402


def sql(consulta: str):
    """Sempre no banco do Carlos (esses scripts so mexem nele)."""
    return _sql(alvo_do_carlos(), consulta)

PASTA = RAIZ / "supabase"
ARQUIVOS = ("testes_juncao.sql", "testes_compartilhar.sql", "testes_pagamentos.sql", "testes_atalho.sql")
CONFIG = "select dados from public.config order by dono"
TEM_RESPOSTAS = "select to_regclass('public.respostas') is not null as tem"
TEM_HISTORICO = "select to_regclass('public.historico') is not null as tem"
TEM_COMPARTILHAMENTOS = "select to_regclass('public.compartilhamentos') is not null as tem"
TEM_PAGAMENTOS = "select to_regclass('public.pagamentos') is not null as tem"
# Atalho do iPhone: os itens dele tem id "atalho-..." (fora da conta de "teste-"), e as chaves de verdade
# nao podem mudar. As chaves (dono e resumo) so ficam na memoria: nunca se imprimem.
ITENS_DO_ATALHO = "select count(*)::int n from public.itens where id like 'atalho-%'"
TEM_CHAVES = "select to_regclass('public.chaves_entrada') is not null as tem"
CHAVES = "select dono, hash from public.chaves_entrada order by dono"


def rodar(arquivo: str) -> str:
    """O texto da resposta do banco (erro ou resultado) a esquema.sql + `arquivo`, numa transacao so."""
    consulta = "begin;\nset local lock_timeout = '5s';\nset local statement_timeout = '40s';\n" + "\n".join(
        (PASTA / nome).read_text(encoding="utf-8") for nome in ("esquema.sql", arquivo)) + "\nrollback;"
    try:
        return "sem erro: " + str(sql(consulta))
    except urllib.error.HTTPError as e:
        return e.read().decode(errors="replace")


def contar_sobra() -> int:
    """Linhas de teste que ficaram no banco. `compartilhamentos` e `pagamentos` so contam se a tabela ja existe de
    verdade."""
    partes = ["(select count(*) from public.itens where id like 'teste-%')",
              "(select count(*) from public.planos where id like 'teste-%')"]
    if sql(TEM_COMPARTILHAMENTOS)[0]["tem"]:
        partes.append("(select count(*) from public.compartilhamentos where lista like 'teste-%')")
    if sql(TEM_PAGAMENTOS)[0]["tem"]:
        partes.append("(select count(*) from public.pagamentos where id like 'teste-%')")
    return sql("select (" + " + ".join(partes) + ")::int n")[0]["n"]


def retrato_do_atalho() -> tuple[int, bool, list | None]:
    """Quantos itens do atalho ha, se a tabela de chaves existe e, se existe, as chaves (so na memoria)."""
    tem = sql(TEM_CHAVES)[0]["tem"]
    return sql(ITENS_DO_ATALHO)[0]["n"], tem, sql(CHAVES) if tem else None


def main() -> int:
    tinha = sql(TEM_RESPOSTAS)[0]["tem"]
    tinha_historico = sql(TEM_HISTORICO)[0]["tem"]
    tinha_compart = sql(TEM_COMPARTILHAMENTOS)[0]["tem"]
    tinha_pag = sql(TEM_PAGAMENTOS)[0]["tem"]
    config_antes = sql(CONFIG)
    atalho_antes = retrato_do_atalho()
    passou = True
    for arquivo in ARQUIVOS:
        resposta = rodar(arquivo)
        ok = "TUDO_OK" in resposta
        passou = passou and ok
        print(f"OK    {arquivo} (TUDO_OK)" if ok else f"FALHA {arquivo} " + resposta[:700])
    sobra = contar_sobra()
    print(f"{'OK   ' if sobra == 0 else 'FALHA'} {sobra} linhas de teste no banco")
    tem = sql(TEM_RESPOSTAS)[0]["tem"]
    tem_compart = sql(TEM_COMPARTILHAMENTOS)[0]["tem"]
    tem_pag = sql(TEM_PAGAMENTOS)[0]["tem"]
    desfeito = tem == tinha and tem_compart == tinha_compart and tem_pag == tinha_pag
    print(f"{'OK   ' if desfeito else 'FALHA'} esquema desfeito (respostas existe: antes {tinha}, depois {tem}; "
          f"compartilhamentos existe: antes {tinha_compart}, depois {tem_compart}; "
          f"pagamentos existe: antes {tinha_pag}, depois {tem_pag})")
    config_igual = sql(CONFIG) == config_antes
    print(f"{'OK   ' if config_igual else 'FALHA'} config intacta")
    tem_historico = sql(TEM_HISTORICO)[0]["tem"]
    historico_igual = tem_historico == tinha_historico
    print(f"{'OK   ' if historico_igual else 'FALHA'} historico desfeito (antes {tinha_historico}, depois {tem_historico})")
    atalho_depois = retrato_do_atalho()
    atalho_igual = atalho_depois == atalho_antes
    (itens_antes, tinha_chaves, chaves_antes), (itens_depois, tem_chaves, chaves_depois) = atalho_antes, atalho_depois
    print(f"{'OK   ' if atalho_igual else 'FALHA'} atalho desfeito (itens do atalho: antes {itens_antes}, depois {itens_depois}; "
          f"chaves_entrada existe: antes {tinha_chaves}, depois {tem_chaves}; "
          f"chaves {'iguais' if chaves_antes == chaves_depois else 'mudaram'}: "
          f"antes {len(chaves_antes or [])}, depois {len(chaves_depois or [])})")
    return 0 if passou and sobra == 0 and desfeito and config_igual and historico_igual and atalho_igual else 1


if __name__ == "__main__":
    sys.exit(main())
