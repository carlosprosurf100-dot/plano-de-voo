"""Abre dist/previa.html (rode montar.py antes) no Edge escondido, percorre as telas e confere/fotografa.
Usa so os exemplos, num perfil separado do navegador: nao toca em dados de verdade.

    python ver.py conferir          -> erros, rolagem lateral e botoes cortados, em 360, 390 e 880 px
    python ver.py fotos 390 [dark] cena1,cena2,...   -> todas.png
"""
import io
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent.parent
AQUI = os.path.join(tempfile.gettempdir(), "plano-de-voo-navegador").replace("\\", "/")
os.makedirs(AQUI, exist_ok=True)
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
base = (RAIZ / "dist" / "previa.html").read_text(encoding="utf-8")
LONGO = "Um nome bem comprido, com palavras grandes e umapalavragiganteseminterrupcaonenhumaquenaocabe"
ASSIST = ('abrirAssistente({ planoId: "ex-rascunho" }); botoesMudaramEm = 0; var W = folhaAtual.W; W.p.rasc.textos.escala = ""; '
          'W.p.escalas = [{ id: "w1", nome: "Busca do nome feita", feita: false, data: "2030-01-15" }, { id: "w2", nome: "%s", feita: false }]; '
          'W.p.tempestades = [{ id: "t1", nome: "Nome já registrado", planoB: "Ter outras duas opções", resolvida: false }]; gravarAssistente(W, true); ' % LONGO
          + 'Banco.item(novoItem({ titulo: "Consultar o site do registro", lista: "passo", plano: W.p.id, escala: "w1" })); '
          + 'Banco.plano(comoRascunho(novoPlano({ id: "dentro", exemplo: true, estado: "rascunho", destino: "Contador escolhido", escalas: [{ id: "d1", nome: "Três propostas", feita: false }], chega: [{ plano: W.p.id, escala: "w1" }] }))); '
          + 'Banco.plano(comoRascunho(novoPlano({ id: "dentro2", exemplo: true, estado: "rascunho", destino: "Taxa paga", chega: [{ plano: W.p.id, escala: null }] }))); ')
CENAS = {
    "hoje": 'navegar("hoje");',
    "hoje-horas": 'var h = m => { var d = new Date(Date.now() + m * 60000); return diaISO(d) + "T" + dois(d.getHours()) + ":" + dois(d.getMinutes()); }; '
                  '[[-20, "Ligar para o banco"], [10, "Reunião com o fornecedor"], [40, "Buscar as amostras"], [180, "Academia"]].forEach(([m, t]) => '
                  'Banco.item(novoItem({ titulo: t, lista: "proximas", quando: h(m), exemplo: true }))); navegar("hoje");',
    "plano-ordem": 'T.planoAberto = "ex-plano"; T.ordenar = "ex-plano"; navegarParaPlano();',
    "visor": "var it = PV.itens.get('ex-2'); it.fotos = ['a.png', 'b.png']; abrirEdicao('ex-2'); abrirVisor(['a.png', 'b.png'], 1); "
             "document.querySelector('#visor .visor-img').src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"900\" height=\"1600\">"
             "<rect width=\"900\" height=\"1600\" fill=\"#cfe3f4\"/><text x=\"80\" y=\"800\" font-size=\"90\" fill=\"#13233a\">print de teste</text></svg>');",
    "comdata": 'navegar("acoes", "agendadas");',
    "hoje-quem-ia": 'var a = PV.itens.get("ex-3"); a.ia = { estado: "com", agente: "Claude", pedido: "Ligar e confirmar" }; Banco.item(a); T.quem = "ia"; navegar("hoje");',
    "torre-quem": 'var a = PV.itens.get("ex-3"); a.ia = { estado: "com", agente: "Claude", pedido: "Ligar e confirmar" }; Banco.item(a); T.quem = "ia"; abrirTorre();',
    "filtrar": 'T.fData = "com"; T.fRota = "saude"; navegar("acoes", "proximas"); abrirFiltros();',
    "acoes-todas": 'for (const [t, l] of [["Ligar para o dentista", "aguardando"], ["Ler o livro", "umdia"]]) Banco.item(novoItem({ titulo: t, lista: l, exemplo: true })); navegar("acoes", "todas");',
    "filtrar-todas": 'T.fData = "com"; T.fLista = "aguardando"; navegar("acoes", "todas"); abrirFiltros();',
    "acoes-todas-carro": 'for (const [t, l, c] of [["Abastecer o carro", "proximas", "carro"], ["Buscar a encomenda", "aguardando", "carro"], ["Ouvir o curso no carro", "umdia", "carro"], ["Ler o livro", "umdia", ""]]) Banco.item(novoItem(Object.assign({ titulo: t, lista: l, exemplo: true }, c ? { contexto: c, contextos: [c] } : {}))); T.ctx = "carro"; navegar("acoes", "todas");',
    "proximas-filtradas": 'T.fData = "com"; T.fRota = "saude"; T.quem = "eu"; navegar("acoes", "proximas");',
    "ficha-lugares": 'var it = PV.itens.get("ex-8"); porLugares(it, ["pc", "celular", "rua"]); abrirEdicao("ex-8");',
    "ficha-passo": 'abrirEdicao("ex-9");',
    "ficha-tarefa": 'abrirEdicao("ex-8");',
    "ficha-bloco-amanha": 'abrirEdicao("ex-8"); escolherDiaDoBloco("amanha"); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" });',
    "ficha-repetir": 'var it = PV.itens.get("ex-12"); Banco.cfg({ "serie.exrep": { regra: { tipo: "mes", diaDoMes: 10 }, modelo: { titulo: it.titulo, lista: "proximas" }, datas: { lembrete: null, prazo: { dias: 0, hora: "" }, dia: null }, inicio: diaISO(), ate: null, geradaAte: diaISO() } }); it.serie = { id: "exrep", data: diaISO() }; Banco.item(it); abrirEdicao("ex-12"); document.querySelector("#folha #e-titulo").value = "Exemplo: pagar o boleto da luz"; salvarItem("ex-12"); document.getElementById("e-repetir").scrollIntoView();',
    "ficha-repetir-semana": 'abrirEdicao("ex-8"); ACOES_RECORRENCIA["ficha-repetir"]({ v: "semana" }); ACOES_RECORRENCIA["ficha-repetir-dia"]({ v: "1" }); ACOES_RECORRENCIA["ficha-repetir-dia"]({ v: "3" }); document.getElementById("e-repetir").scrollIntoView();',
    "excluir-serie": 'var it = PV.itens.get("ex-12"); Banco.cfg({ "serie.exrep": { regra: { tipo: "semana", dias: [1, 3, 5] }, modelo: { titulo: it.titulo, lista: "proximas" }, datas: { lembrete: null, prazo: { dias: 0, hora: "" }, dia: null }, inicio: diaISO(), ate: null, geradaAte: diaISO() } }); it.serie = { id: "exrep", data: diaISO() }; Banco.item(it); abrirEdicao("ex-12"); tocouNoLixoDaFicha("ex-12");',
    "virar": 'abrirVirarTarefa("ex-9"); document.querySelector("#vt-hora").value = "09:00"; acertarCampoTipo();',
    "a1": 'abrirAssistente({ destino: "Abrir uma loja física", deItem: "ex-1" });',
    "a2": ASSIST + 'W.p.rasc.passo = 2; W.aberta = "w1"; redesenharFolha("#nenhum");',
    "a2-dentro": ASSIST + 'W.p.rasc.passo = 2; gravarAssistente(W); abrirPlano("dentro"); folhaAtual.W.p.rasc.passo = 2; redesenharFolha("#nenhum");',
    "a3": ASSIST + 'W.p.rasc.passo = 3; redesenharFolha("#nenhum");',
    "a4": ASSIST + 'W.p.rasc.passo = 4; redesenharFolha("#nenhum");',
    "outro": 'abrirOutroPlano("ex-plano", "ex-e2");',
    "plano": 'var p = copia(PV.planos.get("ex-plano")); p.origem = "ex-2"; p.escalas[1].nome = "%s"; Banco.plano(p); var o = PV.itens.get("ex-2"); o.nota = "Ver https://exemplo.com/um-endereco-bem-comprido-para-testar e guardar"; levarParaOPlano(o, "ex-plano"); Banco.item(o); '
             'Banco.plano(novoPlano({ id: "pousado", exemplo: true, estado: "pousou", destino: "Exemplo: modelos desenhados", chega: [{ plano: "ex-plano", escala: "ex-e1" }] })); '
             'Banco.item(novoItem({ titulo: "Solto, sem escala", lista: "passo", plano: "ex-plano", exemplo: true })); T.planoAberto = "ex-plano"; navegarParaPlano();' % LONGO,
    "vez": 'abrirVez("ex-voo");',
    "voos": ASSIST + 'fecharFolha(); navegar("planos");',
    "hangar": 'T.planosSub = "hangar"; navegar("planos");',
    "matriz": 'navegar("acoes", "matriz");',
    "grade": 'abrirGrade();',
    "congest": 'for (var k = 1; k <= 5; k++) Banco.item(novoItem({ titulo: "Tarefa pesada " + k, lista: "proximas", minutos: 90, prazo: diaISO(new Date(agora() + 864e5)), exemplo: true })); navegar("hoje");',
    "congest-folha": 'abrirCongestionamento();',
    "destino": 'abrirAssistente({ final: true, destino: "Exemplo" });',
    "editar-plano": 'T.planoAberto = "ex-voo"; navegarParaPlano(); abrirEdicaoDoPlano(PV.planos.get("ex-voo"));',
    "ficha-destino": 'abrirEdicao("ex-12");',
    "revisao": 'PV.itens.get("ex-9").depois = true; abrirRevisao();',
    "parados": 'PV.itens.get("ex-9").depois = true; abrirPassosParados();',
    "hoje-blocos": 'navegar("hoje");',
    "agora": 'abrirAgora("ex-4");',
    "tempo": 'abrirTempo({ item: "ex-4", sub: null, titulo: "Exemplo" });',
    "quando": 'abrirQuando("ex-13");',
    "fim-bloco": 'abrirFimDeBloco(diaISO(), "h0900");',
    "ficha-passos": 'abrirEdicao("ex-4");',
    "arquivo": 'PV.leuEm = 5; Banco.item(novoItem({ titulo: "Perdido", lista: "passo", plano: "sumiu", exemplo: true })); navegar("arquivo");',
    "anotacoes": 'T.arquivoSub = "referencia"; navegar("arquivo");',
    "despejo": 'abrirCaptura("despejo");',
    "ficha-anotacao": 'abrirEdicao("ex-anot");',
    "registro": 'T.arquivoSub = "registro"; navegar("arquivo"); Promise.resolve(carregarRegistro()).then(() => { R.estado = "ok"; R.fim = true; var ago = m => new Date(Date.now() - m * 60000).toISOString(); '
                'R.linhas = [{ id: 3, tabela: "itens", alvo: "ex-8", acao: "mudou", em: ago(5), feito_em: null, aparelho: "abc12345", titulo: "Ligar para o banco", campos: { prazo: [null, "2026-12-20"] }, origem: "app", agente: null, via: null, lugar: { lat: -23.55052, lon: -46.63331, precisao: 35 } }, '
                '{ id: 2, tabela: "config", alvo: "rota.saude", acao: "criou", em: ago(90), feito_em: null, aparelho: "abc12345", titulo: null, campos: { "rota.saude": [null, { nome: "Saúde" }] }, origem: "site", agente: null, via: null, lugar: null }, '
                '{ id: 1, tabela: "itens", alvo: "ex-x", acao: "apagou", em: ago(1500), feito_em: null, aparelho: "zzz99999", titulo: "Renovar o contrato de aluguel do escritório da avenida paulista com a imobiliária e conferir todas as cláusulas", campos: { titulo: ["Renovar o contrato", null] }, origem: "site", agente: null, via: null, lugar: null }]; desenhar(); });',
    "fim-aviso": 'for (const t of ["Ligar para o banco antes das 16h, sem falta, e confirmar o boleto", "Pagar o boleto"]) Banco.item(novoItem({ titulo: t, lista: "proximas", bloco: { dia: diaISO(), id: "h0900" }, exemplo: true })); '
                 'var p = fimDeBlocoPendente(agora()); if (p) linhaFimAberta = p.itens[0].id; navegar("hoje");',
    "locais": 'abrirLocais();',
    "grade-rotina": 'var b = [{ inicio: "08:00", fim: "10:00", nome: "Café com as crianças", tipo: "rotina", contextos: [] }, { inicio: "10:00", fim: "12:00", nome: "Tarefas", tipo: "tarefas", contextos: [] }, { inicio: "14:00", fim: "18:00", nome: "Passeio", tipo: "rotina", contextos: [] }]; var dd = {}; for (var k = 0; k < 7; k++) dd[k] = b; PV.cfg = Object.assign({}, PV.cfg, { "rotina.ferias": { nome: "Férias das crianças", de: diaISO(), ate: diaISO(new Date(agora() + 30 * 864e5)), dias: dd } }); abrirGrade();',
    "hoje-rotina": 'var b = [{ inicio: "08:00", fim: "10:00", nome: "Café com as crianças", tipo: "rotina", contextos: [] }, { inicio: "10:00", fim: "12:00", nome: "Tarefas", tipo: "tarefas", contextos: [] }, { inicio: "14:00", fim: "18:00", nome: "Passeio", tipo: "rotina", contextos: [] }]; var dd = {}; for (var k = 0; k < 7; k++) dd[k] = b; PV.cfg = Object.assign({}, PV.cfg, { "rotina.ferias": { nome: "Férias das crianças", de: diaISO(), ate: diaISO(new Date(agora() + 30 * 864e5)), dias: dd } }); navegar("hoje");',
    "tri-raiz": 'abrirTriagem();',
    "tri-hoje": 'abrirTriagem(); botoesMudaramEm = 0; triar("hoje");',
    "tri-agendar": 'abrirTriagem(); botoesMudaramEm = 0; triar("agendar");',
    "tri-anotacao": 'abrirTriagem(); botoesMudaramEm = 0; triar("referencia");',
    "com-ia": 'for (const [t, e, ag] of [["Montar a planilha do IPVA", "mandar", ""], ["Resumo das reuniões da semana", "com", "Claude"], ["Texto do anúncio de verão", "revisar", "ChatGPT"]]) { var it = novoItem({ titulo: t, lista: "proximas", exemplo: true }); iaMarcar(it, { agente: ag, pedido: t, link: ag ? "https://claude.ai/chat/exemplo" : "", mandado: e !== "mandar" }); if (e === "revisar") iaPronto(it); Banco.item(it); } navegar("acoes", "comia");',
    "tri-ia": 'abrirTriagem(); botoesMudaramEm = 0; triar("ia");',
    "tri-lugares": 'abrirTriagem(); botoesMudaramEm = 0; triar("hoje"); folhaAtual.Tr.ctxs = ["pc", "celular", "rua", "casa"]; redesenharFolha();',
    "tri-importante": 'abrirTriagem(); botoesMudaramEm = 0; triar("importante");',
    "ficha-passos-det": 'var it = PV.itens.get("ex-4"); it.subtarefas[1].nota = "Ver https://exemplo.com/precos-do-concorrente-com-um-endereco-bem-comprido e anotar"; it.subtarefas[1].fotos = []; abrirEdicao("ex-4");',
    "passo": 'var it = PV.itens.get("ex-4"); it.subtarefas[1].nota = "Ver https://exemplo.com/precos-do-concorrente-com-um-endereco-bem-comprido e anotar"; it.subtarefas[1].fotos = []; abrirPasso("ex-4", "ex-s2");',
    "torre": 'abrirTorre();',
    "torre-carro": 'abrirTorre(); folhaAtual.S.ctx = "carro"; folhaAtual.S.min = 15; redesenharFolha();',
    "torre-cheia": 'for (var k = 1; k <= 9; k++) Banco.item(novoItem({ titulo: "Tarefa com um nome comprido o bastante para quebrar em duas ou tres linhas no celular " + k, lista: "proximas", prazo: diaISO(), nota: "x", exemplo: true })); abrirTorre();',
    "historico": 'abrirEdicao("ex-12"); folhaAtual.H = { aberto: true, estado: "ok", linhas: ['
                 '{ id: 5, tabela: "itens", alvo: "ex-12", acao: "mudou", em: new Date(Date.now() - 600000).toISOString(), feito_em: null, aparelho: "abc12345", titulo: "Destino", campos: { prazo: [null, "2026-12-20"] }, origem: "site", agente: null, via: null, lugar: null }, '
                 '{ id: 4, tabela: "itens", alvo: "ex-12", acao: "criou", em: new Date(Date.now() - 7200000).toISOString(), feito_em: null, aparelho: "abc12345", titulo: "Destino", campos: { titulo: [null, "Destino"] }, origem: "app", agente: null, via: null, lugar: null }] }; redesenharFolha();',
}
INICIO = """<script>
try { localStorage.clear(); } catch (e) {}
var __erros = [];
addEventListener("error", e => __erros.push(e.message + " (linha " + e.lineno + ")"));
addEventListener("unhandledrejection", e => __erros.push("promessa: " + (e.reason && e.reason.message || e.reason)));
const __consoleError = console.error; console.error = (...a) => { __erros.push("console: " + a.join(" ")); __consoleError(...a); };
</script>"""
CONFERE = """
function __conferir(nome) {
  const ruins = [], L = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > L + 1) ruins.push("pagina rola de lado: " + document.documentElement.scrollWidth + " > " + L);
  const folha = document.querySelector("#folha");
  if (folha && folha.scrollWidth > folha.clientWidth + 1) ruins.push("folha rola de lado: " + folha.scrollWidth + " > " + folha.clientWidth);
  const raiz = folha || document.querySelector("#app") || document.body;
  for (const el of raiz.querySelectorAll("button, input, select, textarea, h1, h2, .titulo, .nome, .linha-voo, .voo, .ficha, .elo")) {
    const r = el.getBoundingClientRect();
    if (!r.width || el.closest(".trilho") || el.closest(".arvore") || getComputedStyle(el).visibility === "hidden" || r.right < 0) continue;
    const quem = el.tagName.toLowerCase() + "." + String(el.className).split(" ").join(".") + " '" + (el.textContent || el.placeholder || "").trim().slice(0, 30) + "'";
    if (r.right > L + 1 || r.left < -1) ruins.push("sai da tela: " + quem);
    if (/BUTTON/.test(el.tagName) && el.scrollWidth > el.clientWidth + 2) ruins.push("texto cortado: " + quem);
    if (el.tagName === "BUTTON" && r.height < 32 && !el.classList.contains("ajuda")) ruins.push("baixo demais (" + Math.round(r.height) + "px): " + quem);
  }
  if (folha) for (const el of folha.children) if (el.scrollHeight > el.clientHeight + 2) ruins.push("espremido na folha (" + el.clientHeight + " de " + el.scrollHeight + "px): " + el.tagName.toLowerCase() + "." + String(el.className).split(" ").join("."));
  for (const el of raiz.querySelectorAll('.arvore .etq, .linha-voo .etq, .elo .etq')) if (el.scrollWidth > el.clientWidth + 1) ruins.push('etiqueta cortada: ' + el.textContent);
  return ruins;
}
"""


def edge(*args, tempo=9000):
    return subprocess.run([EDGE, "--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + AQUI + "/perfil",
                           f"--virtual-time-budget={tempo}", *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)


def pagina(nome, codigo, tema):
    html = base.replace("<body>", "<body>" + INICIO, 1)
    tema_js = f'document.documentElement.dataset.theme = "{tema}";'
    html = html[: html.rindex("</body>")] + f"<script>{tema_js}{CONFERE}setTimeout(() => {{ {codigo} }}, 700);</script></body></html>"
    io.open(f"{AQUI}/{nome}", "w", encoding="utf-8").write(html)


if sys.argv[1] == "conferir":
    total = 0
    for largura in (360, 390, 880):
        for nome, cena in CENAS.items():
            if len(sys.argv) > 2 and nome not in sys.argv[2].split(","):
                continue
            alvo = f"c-{nome}.html"
            pagina(alvo, f"let ruins = []; try {{ {cena} }} catch (e) {{ __erros.push('cena: ' + e.message); }} setTimeout(() => parent.postMessage({{ ruins: __conferir('{nome}'), erros: __erros }}, '*'), 300);", "light")
            io.open(f"{AQUI}/m.html", "w", encoding="utf-8").write(
                f"<!doctype html><meta charset=utf-8><body style='margin:0'><iframe src='{alvo}' style='border:0;width:{largura}px;height:800px'></iframe><pre id=r>NADA</pre>"
                "<script>addEventListener('message', e => { document.getElementById('r').textContent = 'JSON' + JSON.stringify(e.data) + 'FIM'; });</script>")
            r = edge("--window-size=1000,900", "--dump-dom", f"file:///{AQUI}/m.html", tempo=4000)
            m = re.search(r"JSON(\{.*?\})FIM", r.stdout, re.S)
            if not m:
                print(largura, nome, "SEM RESPOSTA")
                total += 1
                continue
            d = json.loads(m.group(1).replace("&gt;", ">").replace("&lt;", "<").replace("&amp;", "&"))
            for x in d["erros"] + d["ruins"]:
                print(largura, nome, "->", x)
                total += 1
    print("problemas:", total, "em", len(CENAS) * 3, "telas")
else:
    from PIL import Image

    W = int(sys.argv[2])
    tema = "dark" if "dark" in sys.argv else "light"
    nomes = sys.argv[-1].split(",")
    H = next((int(a[1:]) for a in sys.argv if re.fullmatch(r"h\d+", a)), 1500)
    imgs = []
    for nome in nomes:
        pagina(f"f-{nome}.html", CENAS[nome], tema)
        io.open(f"{AQUI}/mf.html", "w", encoding="utf-8").write(f"<!doctype html><meta charset=utf-8><body style='margin:0'><iframe src='f-{nome}.html' style='border:0;width:{W}px;height:{H}px'></iframe>")
        edge(f"--window-size={max(W, 600)},{H}", f"--screenshot={AQUI}/{nome}.png", f"file:///{AQUI}/mf.html")
        imgs.append(Image.open(f"{AQUI}/{nome}.png").crop((0, 0, W, H)))
    folha = Image.new("RGB", (len(imgs) * (W + 12), H), (120, 120, 120))
    for k, i in enumerate(imgs):
        folha.paste(i, (k * (W + 12), 0))
    folha.save(AQUI + "/todas.png")
    print("ok", folha.size, AQUI + "/todas.png")
