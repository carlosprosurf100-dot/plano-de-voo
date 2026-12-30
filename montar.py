"""Junta os arquivos de src/ num arquivo so, pronto para publicar.

    python montar.py

Sai:
  dist/plano-de-voo.html  a pagina que e publicada como artefato
  dist/previa.html        a mesma pagina com cabecalho proprio, para abrir no navegador
  dist/app.js             so o JavaScript, conferido no fim com node --check
  dist/fontes/            as fontes (vendor/fontes), tambem em dist-app/fontes para o app

Recusa montar se um nome de primeiro nivel (function, class, const, let, var) aparece em dois
lugares, e falha se o node --check recusar dist/app.js. Um modulo ainda vazio (so o comentario)
entra na ORDEM sem problema.
"""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
SRC, DIST = RAIZ / "src", RAIZ / "dist"
ORDEM = ["conexao.js", "config.js", "dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "mapa.js", "recorrencia.js", "antecipados.js", "pagamentos.js", "financeiros.js", "importar.js", "anotacoes.js", "percepcoes.js", "registro.js", "agente-ia.js", "listas.js", "desempenho.js", "compartilhar.js", "listas-nome.js", "lembranca.js", "semdata.js", "operacoes.js", "listas-acoes.js", "celebracao.js", "processos.js", "financeiro-acoes.js", "semana.js", "busca.js", "gatilhos.js", "ajuda.js", "nucleo.js", "componentes.js", "efeitos.js", "gestos.js", "blocos.js", "voo.js", "captura.js", "triagem.js", "telas-entrada.js", "ficha.js", "folhas-tarefa.js", "telas-antecipados.js", "telas-hoje.js", "telas-semana.js", "telas-agenda.js", "telas-acoes.js", "telas-planos.js", "telas-mapa.js", "assistente.js", "hangar.js", "telas-avisos.js", "telas-gatilhos.js", "telas-processos.js", "telas-financeiro.js", "ficha-pagamento.js", "folhas-financeiro.js", "telas-importar.js", "telas-memoria.js", "telas-percepcoes.js", "telas-listas.js", "telas-compartilhar.js", "telas-performance.js", "telas-progresso.js", "telas-registro.js", "revisao.js", "ajustes.js", "voz.js", "nativo.js", "lugar.js", "nuvem.js", "entrar.js", "visor.js", "arrastar.js", "acoes.js"]

# os tipos de aviso de fabrica: um arquivo so, usado pela pagina, pelo app Android e pelo Ditado
TIPOS = (SRC / "tipos-padrao.json").read_text(encoding="utf-8")
partes = [(SRC / nome).read_text(encoding="utf-8") for nome in ORDEM]
# tudo vira um script so: uma `function` com o nome de outra a substitui sem erro nenhum, e um
# const/let/class repetido impede a pagina inteira de abrir. Vale o primeiro nome da linha (coluna 0).
DECLARACAO = re.compile(r"^(?:(?:async\s+)?function\s*\*?\s*|class\s+|(?:const|let|var)\s+)([A-Za-z_$][\w$]*)", re.M)
onde = {}
for nome, texto in zip(ORDEM, partes):
    for declarado in DECLARACAO.findall(texto):
        assert declarado not in onde, f"o nome {declarado} existe em {onde[declarado]} e em {nome}: no script unico, um apagaria o outro ou a pagina nem abriria"
        onde[declarado] = nome
partes.insert(1, "const TIPOS_PADRAO = " + json.dumps(json.loads(TIPOS), ensure_ascii=False) + ";")
js = "\n".join(partes)
assert "</script" not in js.lower(), "o JavaScript nao pode conter </script"
css = (SRC / "estilo.css").read_text(encoding="utf-8")
# a biblioteca do Supabase vai como arquivo ao lado: embutida, ela quebra ("Automatic publicPath")
pagina = (SRC / "pagina.html").read_text(encoding="utf-8").replace("/*CSS*/", css).replace("/*JS*/", js)

DIST.mkdir(exist_ok=True)
(DIST / "supabase.js").write_bytes((RAIZ / "vendor" / "supabase.js").read_bytes())
# as fontes vao como arquivos ao lado (estilo.css as pede em fontes/): o celular sem internet nao cai na fonte do sistema
FONTES = RAIZ / "vendor" / "fontes"
shutil.copytree(FONTES, DIST / "fontes", dirs_exist_ok=True)
if (RAIZ / "plano-de-voo.ico").exists() and not (DIST / "icone.png").exists():
    print("aviso: gere dist/icone.png a partir de plano-de-voo.ico (Pillow)")
(DIST / "plano-de-voo.html").write_text(pagina, encoding="utf-8")
(DIST / "app.js").write_text(js, encoding="utf-8")
documento = (
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
    '<meta name="theme-color" content="#5a3fd6"><link rel="icon" href="icone.png">'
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
shutil.copytree(FONTES, APP / "fontes", dirs_exist_ok=True)

# a pagina inteira tem de abrir: o que escapar da conta de nomes acima aparece aqui
node = shutil.which("node")
if not node:
    print("aviso: node nao esta no PATH; dist/app.js nao foi conferido (node --check)")
else:
    conferido = subprocess.run([node, "--check", str(DIST / "app.js")], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if conferido.returncode != 0:
        print((conferido.stderr or conferido.stdout).strip(), file=sys.stderr)
        sys.exit("erro: dist/app.js nao passa no node --check; a pagina nao abriria")
