"""Prova, no banco de verdade, como edicoes e respostas se juntam - e DESFAZ tudo no fim.

    python supabase/testar_juncao.py

Manda numa transacao so: esquema.sql + testes_juncao.sql. O teste termina com um erro de
proposito ("TUDO_OK"), que obriga o Postgres a desfazer tudo, inclusive as mudancas do esquema.
Qualquer outra resposta, ate "deu certo", e falha.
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
CONFIG = "select dados from public.config order by dono"
TEM_RESPOSTAS = "select to_regclass('public.respostas') is not null as tem"
TEM_HISTORICO = "select to_regclass('public.historico') is not null as tem"


def rodar() -> str:
    """O texto da resposta do banco (erro ou resultado)."""
    consulta = "begin;\nset local lock_timeout = '5s';\nset local statement_timeout = '40s';\n" + "\n".join(
        (PASTA / nome).read_text(encoding="utf-8") for nome in ("esquema.sql", "testes_juncao.sql")) + "\nrollback;"
    try:
        return "sem erro: " + str(sql(consulta))
    except urllib.error.HTTPError as e:
        return e.read().decode(errors="replace")


def main() -> int:
    tinha = sql(TEM_RESPOSTAS)[0]["tem"]
    tinha_historico = sql(TEM_HISTORICO)[0]["tem"]
    config_antes = sql(CONFIG)
    resposta = rodar()
    passou = "TUDO_OK" in resposta
    print("OK    todos os casos (TUDO_OK)" if passou else "FALHA " + resposta[:700])
    sobra = sql("select ((select count(*) from public.itens where id like 'teste-%') + "
                "(select count(*) from public.planos where id like 'teste-%'))::int n")[0]["n"]
    print(f"{'OK   ' if sobra == 0 else 'FALHA'} {sobra} linhas de teste no banco")
    tem = sql(TEM_RESPOSTAS)[0]["tem"]
    print(f"{'OK   ' if tem == tinha else 'FALHA'} esquema desfeito (respostas existe: antes {tinha}, depois {tem})")
    config_igual = sql(CONFIG) == config_antes
    print(f"{'OK   ' if config_igual else 'FALHA'} config intacta")
    tem_historico = sql(TEM_HISTORICO)[0]["tem"]
    historico_igual = tem_historico == tinha_historico
    print(f"{'OK   ' if historico_igual else 'FALHA'} historico desfeito (antes {tinha_historico}, depois {tem_historico})")
    return 0 if passou and sobra == 0 and tem == tinha and config_igual and historico_igual else 1


if __name__ == "__main__":
    sys.exit(main())
