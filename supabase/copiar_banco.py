"""Copia de seguranca do banco num arquivo JSON, em .backup/ (fora do git). So le.

    python supabase/copiar_banco.py                        faz a copia e confere a contagem
    python supabase/copiar_banco.py --comparar ARQUIVO     confere se tudo o que esta na copia continua igual no banco

As fotos nao entram: ficam no armazenamento de arquivos, que as mudancas do esquema nao tocam.
"""
from __future__ import annotations

import json
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from conferir import alvo_do_carlos, sql as _sql  # noqa: E402
from criar_projeto import RAIZ  # noqa: E402


def sql(consulta: str):
    """Sempre no banco do Carlos (esses scripts so mexem nele)."""
    return _sql(alvo_do_carlos(), consulta)

PASTA = RAIZ / ".backup"
CHAVES = {"itens": "id", "planos": "id", "config": "dono", "tipos_aviso": "id", "respostas": "id", "historico": "id", "processos": "id",
          "pessoas": "id", "compartilhamentos": "id", "pagamentos": "id"}


def existentes() -> list[str]:
    nomes = ",".join(f"'{t}'" for t in CHAVES)
    achadas = {l["tablename"] for l in sql(f"select tablename from pg_tables where schemaname = 'public' and tablename in ({nomes})")}
    return [t for t in CHAVES if t in achadas]


def ler() -> dict:
    """Tudo numa consulta so: uma foto do mesmo instante."""
    tabelas = existentes()
    campos = ", ".join(f"(select coalesce(json_agg(x order by x.{CHAVES[t]}), '[]') from public.{t} x) as {t}" for t in tabelas)
    return {t: v for t, v in sql("select " + campos)[0].items()}


def copiar() -> Path:
    PASTA.mkdir(exist_ok=True)
    destino = PASTA / f"banco-{time.strftime('%Y-%m-%d-%H%M%S')}.json"
    ignorado = subprocess.run(["git", "check-ignore", "-q", str(destino)], cwd=RAIZ).returncode == 0
    if not ignorado:
        raise SystemExit("PARADO: a pasta .backup nao esta fora do git (o repositorio e publico)")
    destino.write_text(json.dumps(ler(), ensure_ascii=False, indent=1), encoding="utf-8")
    copia = json.loads(destino.read_text(encoding="utf-8"))
    for t in existentes():
        n = sql(f"select count(*)::int n from public.{t}")[0]["n"]
        if n != len(copia[t]):
            raise SystemExit(f"PARADO: {t} tem {n} linhas no banco e {len(copia[t])} na copia")
        print(f"OK    {t}: {n} linhas na copia e no banco")
    print("copia:", destino)
    return destino


def comparar(arquivo: Path) -> bool:
    """Colunas novas nao contam; linha que sumiu ou valor diferente conta (e pode ser ele usando o app agora)."""
    antes, agora, igual = json.loads(Path(arquivo).read_text(encoding="utf-8")), ler(), True
    for t, linhas in antes.items():
        atuais = {l[CHAVES[t]]: l for l in agora.get(t, [])}
        sumiram = [l[CHAVES[t]] for l in linhas if l[CHAVES[t]] not in atuais]
        mudaram = [l[CHAVES[t]] for l in linhas if l[CHAVES[t]] in atuais and any(atuais[l[CHAVES[t]]].get(k) != v for k, v in l.items())]
        ok = not sumiram and not mudaram
        igual &= ok
        print(f"{'OK   ' if ok else 'ATENCAO'} {t}: {len(linhas)} na copia, {len(atuais)} agora, {len(sumiram)} sumiram, {len(mudaram)} mudaram"
              + ("" if ok else "  ids: " + ", ".join(str(i)[:10] for i in (sumiram + mudaram)[:6])))
    return igual


if __name__ == "__main__":
    if "--comparar" in sys.argv:
        sys.exit(0 if comparar(Path(sys.argv[sys.argv.index("--comparar") + 1])) else 1)
    copiar()
