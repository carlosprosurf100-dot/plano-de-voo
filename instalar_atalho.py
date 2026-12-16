"""Cria o atalho "Plano de Voo" na Area de Trabalho e no Menu Iniciar.

O atalho nao abre uma janela nova: ele avisa o Ditado (que fica ao lado do
relogio e ja mantem o Plano de Voo aberto em segundo plano) para mostrar a
janela. Se o Ditado nao estiver rodando, o atalho o liga e abre a janela.

    python instalar_atalho.py            cria o icone e os atalhos
    python instalar_atalho.py --remover  apaga os atalhos

Precisa do Pillow para desenhar o icone (use o Python do Ditado:
<pasta do usuario>/ditado/.venv/Scripts/python.exe).
"""
from __future__ import annotations

import math
import os
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
NOME = "Plano de Voo.lnk"
ICONE = RAIZ / "plano-de-voo.ico"
DITADO = Path.home() / "ditado"
# o mesmo aviao do mapa (src/voo.js), apontando para a direita
AVIAO = [(17, 0), (4, -3), (-3, -14), (-7, -14), (-4, -3), (-12, -2.5), (-15, -7), (-17.5, -7), (-16, 0),
         (-17.5, 7), (-15, 7), (-12, 2.5), (-4, 3), (-7, 14), (-3, 14), (4, 3)]


def imagem_do_icone():
    """A imagem de 256 px do icone: circulo violeta com o aviao branco. Desenhada 4 vezes maior e reduzida, como em
    app/icones.py, para a borda sair suave. O icone do site (dist/icone.png e dist-app/icone.png) e esta imagem
    reduzida a 192 px (Image.LANCZOS)."""
    from PIL import Image, ImageDraw

    lado, k = 256, 4
    img = Image.new("RGBA", (lado * k, lado * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    fim = (lado - 6 + 1) * k - 1  # a caixa do Pillow inclui o ultimo pixel: o circulo fica do tamanho do de 1x
    d.ellipse((6 * k, 6 * k, fim, fim), fill=(90, 63, 214, 255))
    giro, escala = math.radians(-28), 5.6
    pontos = [((128 + (x * math.cos(giro) - y * math.sin(giro)) * escala) * k, (130 + (x * math.sin(giro) + y * math.cos(giro)) * escala) * k) for x, y in AVIAO]
    d.polygon(pontos, fill=(255, 255, 255, 255))
    return img.resize((lado, lado), Image.LANCZOS)


def desenhar_icone() -> None:
    imagem_do_icone().save(ICONE, sizes=[(256, 256), (64, 64), (48, 48), (32, 32), (16, 16)])


def pastas() -> list[Path]:
    saida = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command",
                            "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('Desktop'); [Environment]::GetFolderPath('Programs')"],
                           capture_output=True, text=True, encoding="utf-8", check=True).stdout.split("\n")
    return [Path(l.strip()) for l in saida if l.strip()]


def instalar() -> list[Path]:
    pythonw = DITADO / ".venv" / "Scripts" / "pythonw.exe"
    if not pythonw.exists():
        raise FileNotFoundError(f"nao achei o Ditado em {DITADO}")
    desenhar_icone()
    criados = []
    for pasta in pastas():
        atalho = pasta / NOME
        subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command",
                        "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:PV_LNK); $s.TargetPath=$env:PV_ALVO; "
                        "$s.Arguments=$env:PV_ARGS; $s.WorkingDirectory=$env:PV_PASTA; $s.IconLocation=$env:PV_ICONE; "
                        "$s.Description='Plano de Voo'; $s.Save()"],
                       env={**os.environ, "PV_LNK": str(atalho), "PV_ALVO": str(pythonw), "PV_ARGS": "-m ditado --abrir-plano",
                            "PV_PASTA": str(DITADO), "PV_ICONE": f"{ICONE},0"},
                       check=True)
        criados.append(atalho)
    return criados


def remover() -> None:
    for pasta in pastas():
        (pasta / NOME).unlink(missing_ok=True)


if __name__ == "__main__":
    if "--remover" in sys.argv[1:]:
        remover()
        print("atalhos removidos")
    else:
        for a in instalar():
            print("atalho criado:", a)
