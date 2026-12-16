"""Desenha os icones e a tela de abertura do app Android a partir do aviao do Plano de Voo.

    <python com Pillow> icones.py

Escreve em android/app/src/main/res: ic_launcher (quadrado e redondo) em todas as densidades,
ic_launcher_foreground (icone adaptativo, aviao dentro da area segura), fundo violeta,
ic_stat_aviao (icone pequeno das notificacoes: silhueta branca) e as telas de abertura
(splash) no tamanho que o projeto ja usa.
"""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

RES = Path(__file__).resolve().parent / "android" / "app" / "src" / "main" / "res"
DESTAQUE = (90, 63, 214, 255)
BRANCO = (255, 255, 255, 255)
AVIAO = [(17, 0), (4, -3), (-3, -14), (-7, -14), (-4, -3), (-12, -2.5), (-15, -7), (-17.5, -7), (-16, 0),
         (-17.5, 7), (-15, 7), (-12, 2.5), (-4, 3), (-7, 14), (-3, 14), (4, 3)]
DENSIDADES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
SUPER = 4  # desenha grande e reduz: borda suave


def aviao(d: ImageDraw.ImageDraw, cx: float, cy: float, escala: float, cor) -> None:
    giro = math.radians(-28)
    d.polygon([(cx + (x * math.cos(giro) - y * math.sin(giro)) * escala, cy + (x * math.sin(giro) + y * math.cos(giro)) * escala)
               for x, y in AVIAO], fill=cor)


def icone(lado: int, redondo: bool) -> Image.Image:
    L = lado * SUPER
    img = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if redondo:
        d.ellipse((L * 0.04, L * 0.04, L * 0.96, L * 0.96), fill=DESTAQUE)
    else:
        d.rounded_rectangle((L * 0.04, L * 0.04, L * 0.96, L * 0.96), radius=L * 0.2, fill=DESTAQUE)
    aviao(d, L / 2, L / 2 + L * 0.01, L / 52, BRANCO)
    return img.resize((lado, lado), Image.LANCZOS)


def frente(lado: int) -> Image.Image:
    """Icone adaptativo: 108 dp com area segura de 66 dp no meio."""
    L = lado * SUPER
    img = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    aviao(ImageDraw.Draw(img), L / 2, L / 2, L / 82, BRANCO)
    return img.resize((lado, lado), Image.LANCZOS)


def notificacao(lado: int) -> Image.Image:
    L = lado * SUPER
    img = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    aviao(ImageDraw.Draw(img), L / 2, L / 2, L / 38, BRANCO)
    return img.resize((lado, lado), Image.LANCZOS)


def abertura(largura: int, altura: int) -> Image.Image:
    img = Image.new("RGBA", (largura, altura), DESTAQUE)
    lado = int(min(largura, altura) * 0.28)
    marca = Image.new("RGBA", (lado * SUPER, lado * SUPER), (0, 0, 0, 0))
    aviao(ImageDraw.Draw(marca), lado * SUPER / 2, lado * SUPER / 2, lado * SUPER / 40, BRANCO)
    marca = marca.resize((lado, lado), Image.LANCZOS)
    img.alpha_composite(marca, ((largura - lado) // 2, (altura - lado) // 2))
    return img


def main() -> None:
    for nome, k in DENSIDADES.items():
        pasta = RES / f"mipmap-{nome}"
        pasta.mkdir(exist_ok=True)
        icone(int(48 * k), False).save(pasta / "ic_launcher.png")
        icone(int(48 * k), True).save(pasta / "ic_launcher_round.png")
        frente(int(108 * k)).save(pasta / "ic_launcher_foreground.png")
        nota = RES / f"drawable-{nome}"
        nota.mkdir(exist_ok=True)
        notificacao(int(24 * k)).save(nota / "ic_stat_aviao.png")
    (RES / "values" / "ic_launcher_background.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#5A3FD6</color>\n'
        '    <color name="ic_entrada_fundo">#ECE8FB</color>\n</resources>\n', encoding="utf-8")
    for splash in RES.glob("drawable*/splash.png"):
        with Image.open(splash) as antigo:
            tamanho = antigo.size
        abertura(*tamanho).convert("RGB").save(splash)
    print("icones e aberturas desenhados")


if __name__ == "__main__":
    main()
