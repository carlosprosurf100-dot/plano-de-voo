"""Confere as imagens geradas: a cor mais comum e o violeta da marca e nenhum pixel e do rosa antigo.

    python testes/conferir_icones.py

Imprime "icones ok: N arquivos" e sai com 0; ou diz qual arquivo falhou (ou que faltam as imagens do Android) e sai
com 1.
"""
from __future__ import annotations

import sys
from collections import Counter
from pathlib import Path

from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
RES = RAIZ / "app" / "android" / "app" / "src" / "main" / "res"
VIOLETA = (90, 63, 214)
# o Android tem 21 imagens (10 icones e 11 aberturas): uma pasta vazia ou fora do lugar nao pode passar como "ok"
MINIMO_ANDROID = 20
ROSA = (176, 18, 107)


def arquivos() -> list[Path]:
    achados = sorted(RES.glob("mipmap-*/ic_launcher.png")) + sorted(RES.glob("mipmap-*/ic_launcher_round.png"))
    achados += sorted(RES.glob("drawable*/splash.png"))
    achados += [RAIZ / "dist" / "icone.png", RAIZ / "dist-app" / "icone.png"]
    return achados


def problema(arquivo: Path) -> str | None:
    if not arquivo.exists():
        return "nao existe"
    with Image.open(arquivo) as img:
        dados = img.convert("RGBA").tobytes()
    pixels = [tuple(dados[i:i + 3]) for i in range(0, len(dados), 4) if dados[i + 3] == 255]
    if not pixels:
        return "nenhum pixel opaco"
    cores = Counter(pixels)
    if cores.most_common(1)[0][0] != VIOLETA:
        return f"cor mais comum {cores.most_common(1)[0][0]}, esperado {VIOLETA}"
    if cores[ROSA]:
        return f"{cores[ROSA]} pixels do rosa antigo {ROSA}"
    return None


def main() -> int:
    lista = arquivos()
    android = [a for a in lista if RES in a.parents]
    if len(android) < MINIMO_ANDROID:
        print(f"icones FALHOU: so {len(android)} imagens do Android em {RES}, esperado pelo menos {MINIMO_ANDROID}")
        return 1
    for a in lista:
        erro = problema(a)
        if erro:
            print(f"icones FALHOU: {a.relative_to(RAIZ)}: {erro}")
            return 1
    print(f"icones ok: {len(lista)} arquivos")
    return 0


if __name__ == "__main__":
    sys.exit(main())
