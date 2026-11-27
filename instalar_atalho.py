"""Cria o atalho "Plano de Voo" na Area de Trabalho e no Menu Iniciar.

O atalho abre a pagina numa janela propria do Chrome (sem abas nem barra de
endereco), com icone proprio - o Plano de Voo como programa do PC. Usa o perfil
do Chrome do dia a dia, que ja esta logado no Claude.

    python instalar_atalho.py            cria o icone e os atalhos
    python instalar_atalho.py --remover  apaga os atalhos

Precisa do Pillow para desenhar o icone (use o Python do Ditado:
C:\\Users\\Usuario\\ditado\\.venv\\Scripts\\python.exe).
"""
from __future__ import annotations

import math
import os
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
URL = "https://claude.ai/artifact/3RSWVncXDGAW2LgKYyiHJW"
NOME = "Plano de Voo.lnk"
ICONE = RAIZ / "plano-de-voo.ico"
CHROMES = [Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Google/Chrome/Application/chrome.exe",
           Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Google/Chrome/Application/chrome.exe",
           Path(os.environ.get("LOCALAPPDATA", "")) / "Google/Chrome/Application/chrome.exe"]
# o mesmo aviao do mapa (src/voo.js), apontando para a direita
AVIAO = [(17, 0), (4, -3), (-3, -14), (-7, -14), (-4, -3), (-12, -2.5), (-15, -7), (-17.5, -7), (-16, 0),
         (-17.5, 7), (-15, 7), (-12, 2.5), (-4, 3), (-7, 14), (-3, 14), (4, 3)]


def desenhar_icone() -> None:
    from PIL import Image, ImageDraw

    lado = 256
    img = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((6, 6, lado - 6, lado - 6), fill=(176, 18, 107, 255))
    giro, escala = math.radians(-28), 5.6
    pontos = [(128 + (x * math.cos(giro) - y * math.sin(giro)) * escala, 130 + (x * math.sin(giro) + y * math.cos(giro)) * escala) for x, y in AVIAO]
    d.polygon(pontos, fill=(255, 255, 255, 255))
    img.save(ICONE, sizes=[(256, 256), (64, 64), (48, 48), (32, 32), (16, 16)])


def pastas() -> list[Path]:
    saida = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command",
                            "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('Desktop'); [Environment]::GetFolderPath('Programs')"],
                           capture_output=True, text=True, encoding="utf-8", check=True).stdout.split("\n")
    return [Path(l.strip()) for l in saida if l.strip()]


def instalar() -> list[Path]:
    chrome = next((c for c in CHROMES if c.exists()), None)
    if chrome is None:
        raise FileNotFoundError("nao achei o Google Chrome neste computador")
    desenhar_icone()
    criados = []
    for pasta in pastas():
        atalho = pasta / NOME
        subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command",
                        "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:PV_LNK); $s.TargetPath=$env:PV_ALVO; "
                        "$s.Arguments=$env:PV_ARGS; $s.IconLocation=$env:PV_ICONE; $s.Description='Plano de Voo'; $s.Save()"],
                       env={**os.environ, "PV_LNK": str(atalho), "PV_ALVO": str(chrome), "PV_ARGS": f"--app={URL}", "PV_ICONE": f"{ICONE},0"},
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
