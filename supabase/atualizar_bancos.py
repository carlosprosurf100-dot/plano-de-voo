"""Aplica o esquema em TODOS os bancos (o do Carlos e o de cada pessoa) e prova que estao fechados.

    python supabase/atualizar_bancos.py

Roda sozinho no comeco de publicar_site.py: o site so sobe se todos os bancos estiverem em dia.
Um banco com problema nao impede os outros de serem atualizados; o resultado final e 1 se algum falhou.
Nunca imprime token nem chave: so o nome do banco, "ok" ou o problema.
"""
from __future__ import annotations

import sys
import urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import conferir as _conferir  # noqa: E402
import novo_banco  # noqa: E402
from conferir import Alvo, alvo_do_carlos  # noqa: E402
from criar_projeto import chamar  # noqa: E402


class ApiReal:
    def estado(self, alvo: Alvo) -> str:
        return chamar("GET", f"/projects/{alvo.ref}", token=alvo.token)["status"]

    def aplicar_esquema(self, alvo: Alvo) -> None:
        _conferir.aplicar_esquema(alvo)

    def conferir(self, alvo: Alvo) -> bool:
        return _conferir.conferir(alvo)


def bancos() -> list[tuple[str, Alvo]]:
    """O do Carlos primeiro; depois cada pessoa com setup completo (SUPABASE_REF), em ordem de nome de arquivo."""
    lista = [("carlos", alvo_do_carlos())]
    pasta = Path(novo_banco.PASTA)
    if not pasta.is_dir():
        return lista
    for arq in sorted(pasta.glob("*.env")):
        env = novo_banco.ler_pessoa(arq.stem)
        if not env.get("SUPABASE_REF"):
            continue  # setup dessa pessoa ainda nao terminou
        lista.append((arq.stem, Alvo(env["SUPABASE_REF"], env.get("SUPABASE_URL", ""), env.get("SUPABASE_ANON", ""),
                                     env.get("SUPABASE_ACCESS_TOKEN"))))
    return lista


def atualizar(nome: str, alvo: Alvo, api=None) -> str | None:
    """Devolve o texto do problema, ou None se o banco ficou em dia."""
    api = api or ApiReal()
    try:
        estado = api.estado(alvo)
        if estado != "ACTIVE_HEALTHY":
            return f"{nome}: banco {estado} (pausado ou parado). Religue em supabase.com > projeto plano-de-voo > Resume project."
        api.aplicar_esquema(alvo)
        if not api.conferir(alvo):
            return f"{nome}: conferir falhou"
    except urllib.error.HTTPError as e:
        return f"{nome}: o Supabase recusou (HTTP {e.code})"
    except Exception as e:  # noqa: BLE001 - so o nome da classe: a mensagem pode conter chave
        return f"{nome}: erro ao atualizar ({type(e).__name__})"
    return None


def main(api=None) -> int:
    falhou = False
    for nome, alvo in bancos():
        erro = atualizar(nome, alvo, api)
        print(f"ok {nome}" if erro is None else erro)
        falhou |= erro is not None
    return 1 if falhou else 0


if __name__ == "__main__":
    sys.exit(main())
