"""Junta os arquivos de src/ num arquivo so, pronto para publicar.

    python montar.py

Sai:
  dist/plano-de-voo.html  a pagina que e publicada como artefato
  dist/previa.html        a mesma pagina com cabecalho proprio, para abrir no navegador
  dist/app.js             so o JavaScript, para conferir a sintaxe (node --check)
"""
import json
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
SRC, DIST = RAIZ / "src", RAIZ / "dist"
ORDEM = ["config.js", "dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "anotacoes.js", "registro.js", "ajuda.js", "voo.js", "telas.js", "telas-planos.js", "hangar.js", "folhas.js", "assistente.js", "telas-avisos.js", "agora.js", "programa.js", "nativo.js", "lugar.js", "nuvem.js", "entrar.js", "visor.js", "arrastar.js", "acoes.js"]

# os tipos de aviso de fabrica: um arquivo so, usado pela pagina, pelo app Android e pelo Ditado
TIPOS = (SRC / "tipos-padrao.json").read_text(encoding="utf-8")
partes = [(SRC / nome).read_text(encoding="utf-8") for nome in ORDEM]
# tudo vira um script so: uma `function` com o nome de outra a substitui sem erro nenhum
onde = {}
for nome, texto in zip(ORDEM, partes):
    for funcao in re.findall(r"^(?:async\s+)?function\s+(\w+)", texto, re.M):
        assert funcao not in onde, f"a funcao {funcao} existe em {onde[funcao]} e em {nome}: uma apagaria a outra"
        onde[funcao] = nome
partes.insert(1, "const TIPOS_PADRAO = " + json.dumps(json.loads(TIPOS), ensure_ascii=False) + ";")
js = "\n".join(partes)
assert "</script" not in js.lower(), "o JavaScript nao pode conter </script"
css = (SRC / "estilo.css").read_text(encoding="utf-8")
# a biblioteca do Supabase vai como arquivo ao lado: embutida, ela quebra ("Automatic publicPath")
pagina = (SRC / "pagina.html").read_text(encoding="utf-8").replace("/*CSS*/", css).replace("/*JS*/", js)

DIST.mkdir(exist_ok=True)
(DIST / "supabase.js").write_bytes((RAIZ / "vendor" / "supabase.js").read_bytes())
if (RAIZ / "plano-de-voo.ico").exists() and not (DIST / "icone.png").exists():
    print("aviso: gere dist/icone.png a partir de plano-de-voo.ico (Pillow)")
(DIST / "plano-de-voo.html").write_text(pagina, encoding="utf-8")
(DIST / "app.js").write_text(js, encoding="utf-8")
documento = (
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
    '<meta name="theme-color" content="#b0126b"><link rel="icon" href="icone.png">'
    "<style>:root{color-scheme:light}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style>"
    "</head><body>" + pagina + "</body></html>")
(DIST / "index.html").write_text(documento, encoding="utf-8")
(DIST / "previa.html").write_text(
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
    "<style>:root{color-scheme:light}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style>"
    "</head><body>" + pagina + "</body></html>", encoding="utf-8")
print(f"montado: {len(pagina) // 1024} KB")

# Fase 2: o mesmo site, empacotado dentro do app Android (Capacitor le daqui)
APP = RAIZ / "dist-app"
APP.mkdir(exist_ok=True)
(APP / "tipos-padrao.json").write_bytes((SRC / "tipos-padrao.json").read_bytes())
for nome in ("index.html", "supabase.js", "icone.png"):
    if (DIST / nome).exists():
        (APP / nome).write_bytes((DIST / nome).read_bytes())
