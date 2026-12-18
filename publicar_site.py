"""Publica o site do Plano de Voo no GitHub Pages (branch gh-pages).

    python montar.py && python publicar_site.py

So vao para o ar: index.html, supabase.js, icone.png e a pasta fontes/. O branch gh-pages e refeito do zero a
cada publicacao (um commit so), entao nada de dev (previas, prints) vaza para o site.
"""
from __future__ import annotations

import shutil
import subprocess
import tempfile
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
sys.path.insert(0, str(RAIZ / "supabase"))
import atualizar_bancos  # noqa: E402
ARQUIVOS = ["index.html", "supabase.js", "icone.png", "fontes"]
REMOTO = "https://github.com/carlosprosurf100-dot/plano-de-voo.git"


def git(*args, cwd):
    subprocess.run(["git", *args], cwd=cwd, check=True)


def main() -> None:
    if atualizar_bancos.main() != 0:
        raise SystemExit("um banco nao esta em dia: nada foi publicado")
    faltando = [a for a in ARQUIVOS if not (RAIZ / "dist" / a).exists()]
    if faltando:
        raise SystemExit(f"rode python montar.py antes (faltam {faltando})")
    with tempfile.TemporaryDirectory() as tmp:
        for a in ARQUIVOS:
            origem = RAIZ / "dist" / a
            if origem.is_dir():
                shutil.copytree(origem, Path(tmp) / a)
            else:
                shutil.copy2(origem, Path(tmp) / a)
        (Path(tmp) / ".nojekyll").write_text("")
        git("init", "-q", "-b", "gh-pages", cwd=tmp)
        git("add", ".", cwd=tmp)
        git("-c", "user.name=Carlos Rocha", "-c", "user.email=carlosprosurf100-dot@users.noreply.github.com",
            "commit", "-q", "-m", "site do Plano de Voo", cwd=tmp)
        git("push", "-q", "-f", REMOTO, "gh-pages", cwd=tmp)
    print("publicado: https://carlosprosurf100-dot.github.io/plano-de-voo/")


if __name__ == "__main__":
    main()
