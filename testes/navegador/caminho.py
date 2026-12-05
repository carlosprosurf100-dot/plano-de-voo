"""O caminho inteiro, com cliques e digitacao de verdade, em dist/previa.html (Edge escondido)."""
import io
import json
import re
import sys
from pathlib import Path

# as funcoes de ver.py, sem rodar a conferencia dele
__file__ = str(Path(__file__).resolve().with_name("ver.py"))
exec(compile(Path(__file__).read_text(encoding="utf-8").split('if sys.argv[1] == "conferir":')[0], "ver.py", "exec"))

FLUXO = r"""
const R = [], q = s => document.querySelector(s), todos = s => [...document.querySelectorAll(s)];
const diz = (nome, ok, extra) => R.push((ok ? "ok     " : "FALHOU ") + nome + (ok || extra === undefined ? "" : " -> " + extra));
const pausa = ms => new Promise(f => setTimeout(f, ms));
async function clica(alvo, texto) {
  const e = typeof alvo === "string" ? todos(alvo).find(x => !texto || x.textContent.includes(texto)) : alvo;
  if (!e) { R.push("FALHOU nao achei " + alvo + " " + (texto || "")); throw new Error("nao achei " + alvo); }
  await pausa(560);  // um toque normal, depois de ver a tela
  e.click();
  await pausa(30);
}
function escreve(sel, valor) {
  const e = q(sel);
  if (!e) { R.push("FALHOU nao achei o campo " + sel); throw new Error("campo " + sel); }
  e.focus(); e.value = valor;
  e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true }));
}
async function envia(sel) { await pausa(560); q(sel).closest("form").requestSubmit(); await pausa(30); }
const texto = () => document.body.innerText.toLowerCase(), tem = t => texto().includes(t.toLowerCase());
const plano = d => [...PV.planos.values()].find(p => p.destino === d), item = t => [...PV.itens.values()].find(i => i.titulo === t);

async function tudo() {
  // "+" com varias linhas -> Plano de voo
  await clica("#mais");
  escreve("#c-texto", "Abrir uma loja\nver pontos perto do metrô");
  await clica('[data-tipo="plano"]');
  diz("o '+' guardou o item antes de abrir o assistente", item("Abrir uma loja") && item("Abrir uma loja").nota === "ver pontos perto do metrô" && q("#w-destino").value === "Abrir uma loja");
  diz("e ainda nao criou plano", !plano("Abrir uma loja"));
  await clica('[data-acao="w-seguir"]');
  diz("tracar a rota criou o rascunho", plano("Abrir uma loja").estado === "rascunho" && !!q("#w-escala"));
  diz("o cursor ficou na pergunta", document.activeElement && document.activeElement.id === "w-escala");
  escreve("#w-escala", "Contrato assinado");
  await envia("#w-escala");
  diz("a escala entrou, a pergunta andou e o campo ficou limpo", tem("para chegar em “contrato assinado”") && q("#w-escala").value === "" && document.activeElement.id === "w-escala");
  // detalhes da escala com texto pendente na pergunta
  escreve("#w-escala", "Ponto escolhido");
  await clica('[data-acao="w-abrir"]');
  diz("abrir detalhes mantem o texto da pergunta", q("#w-escala").value === "Ponto escolhido");
  escreve("#w-est", "2030-01-15"); escreve("#w-passo", "Ler o contrato");
  await envia("#w-passo");
  diz("passo criado e estimativa guardada", item("Ler o contrato").lista === "passo" && plano("Abrir uma loja").escalas[0].data === "2030-01-15" && q("#w-passo").value === "");
  await clica('[data-acao="w-seguir"]');
  diz("texto pendente nao deixa seguir", !!q("#w-escala") && tem("escolha “é uma escala” ou “é outro plano”"));
  // outro plano dentro
  await clica('[data-acao="w-outro"]');
  const filho = plano("Ponto escolhido");
  diz("outro plano nasceu chegando na escala", filho && filho.chega[0].escala === plano("Abrir uma loja").escalas[0].id && q("#w-destino").value === "Ponto escolhido");
  await clica('[data-acao="w-seguir"]');
  escreve("#w-escala", "Três pontos visitados");
  await envia("#w-escala");
  escreve("#w-escala", "deixei escrito");
  // fechar no x (toque no fundo) e continuar depois
  await clica(q("#veu"));
  diz("tocar fora fecha e guarda", !q("#veu") && plano("Ponto escolhido").rasc.textos.escala === "deixei escrito" && tem("rascunho guardado"));
  await clica('#abas [data-ir="planos"]');
  diz("rascunhos aparecem em Planos", tem("rascunhos") && todos('.linha-voo.rascunho').length >= 2);
  await clica(todos(".linha-voo.rascunho").find(l => l.textContent.includes("Abrir uma loja")).querySelector('[data-acao="voo-abrir"]'));
  diz("continuar volta ao passo 2", !!q("#w-escala") && tem("contrato assinado"));
  await clica('#folha .voo .abrir', "Ponto escolhido");
  diz("o de dentro volta com o texto que ficou", q("#w-escala").value === "deixei escrito" && tem("voltar para “abrir uma loja”"));
  escreve("#w-escala", "");
  await clica('[data-acao="w-seguir"]');
  escreve("#w-temp-n", "Aluguel caro"); escreve("#w-temp-b", "Dividir o espaço");
  await clica('[data-acao="w-seguir"]');
  diz("o risco digitado foi adicionado ao seguir", plano("Ponto escolhido").tempestades[0].planoB === "Dividir o espaço");
  escreve("#w-primeira", "Ligar para a imobiliária");
  await clica('#folha .bt.forte', "Guardar e voltar");
  diz("voltou para o plano de cima", tem("para chegar em “contrato assinado”") && plano("Ponto escolhido").estado === "rascunho");
  await clica('[data-acao="w-seguir"]'); await clica('[data-acao="w-seguir"]');
  diz("mostra quem decola junto", tem("decolam junto") && tem("ponto escolhido"));
  // toque duplo em Decolar
  const bt = q('[data-acao="w-decolar"]');
  await pausa(560); bt.click(); bt.click(); await pausa(60);
  const pai = plano("Abrir uma loja"), origem = [...PV.itens.values()].find(i => i.nota === "ver pontos perto do metrô");
  diz("os dois decolaram uma vez so", pai.estado === "em_voo" && plano("Ponto escolhido").estado === "em_voo" && pai.diario.length === 1 && !pai.rasc);
  diz("o item ficou guardado, com as notas", origem.lista === "origem" && origem.plano === pai.id && tem("de onde veio") && tem("ver pontos perto do metrô"));
  diz("a primeira acao do plano de dentro virou tarefa", item("Ligar para a imobiliária").id === "acao-" + plano("Ponto escolhido").id);
  diz("a escala espera o outro plano, e nada foi perguntado", tem("esperando “ponto escolhido”") && !q("#veu"));
  diz("o mapa tem a rota do outro plano", rotasQueChegam(pai, 360, 220).rotas.length === 1 && q("#mapa").width > 0);
  // toque no mapa, em cima da rota que chega
  const c = q("#mapa").getBoundingClientRect(), rota = rotasQueChegam(pai, c.width, c.height).rotas[0], [mx, my] = pontoDaChegada(rota, 0.4);
  await pausa(560);
  q("#mapa").dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: c.left + mx, clientY: c.top + my }));
  await pausa(60);
  diz("tocar na rota do mapa abre o outro plano", T.planoAberto === plano("Ponto escolhido").id && tem("chega em “contrato assinado”"));
  await clica('[data-acao="escala-feita"]');
  diz("concluir com tarefa aberta pergunta", tem("1 passo ou tarefa continua aberto") && !plano("Ponto escolhido").escalas[0].feita);
  await clica('[data-acao="confirmar-ok"]');
  await clica('[data-acao="pousar"]');
  await clica('[data-acao="confirmar-ok"]');
  diz("pousou, avisou e abriu a vez do plano principal", plano("Ponto escolhido").estado === "pousou" && tem("não espera mais nenhum plano") && tem("chegou a vez de “contrato assinado”") && tem("ler o contrato"));
  // virar tarefa com dia e hora, dentro da vez
  await clica('#folha [data-acao="virar-tarefa"]');
  diz("sem hora, o tipo de aviso fica escondido", q("#vt-campo-alarme").hidden === true);
  escreve("#vt-dia", "2030-02-01"); escreve("#vt-hora", "09:00");
  diz("com hora, ele aparece", q("#vt-campo-alarme").hidden === false);
  await envia("#vt-dia");
  diz("virou lembrete e voltou para a vez", item("Ler o contrato").quando === "2030-02-01T09:00" && item("Ler o contrato").alarme === "lembrete" && tem("nenhum passo para decidir"));
  await clica('#folha [data-acao="fechar-folha"]');
  // Com data, Ficha e dia sem hora
  await clica('#abas [data-ir="acoes"]'); await clica('[data-sub="agendadas"]');
  diz("o lembrete aparece em Com data", tem("ler o contrato"));
  await clica('.ficha .corpo', "Ler o contrato");
  escreve("#e-dia", "2030-01-20");
  await clica('[data-acao="salvar-item"]');
  diz("o dia foi salvo sem mexer no lembrete", item("Ler o contrato").dia === "2030-01-20" && item("Ler o contrato").quando === "2030-02-01T09:00" && tem("dia 20/01/30"));
  await clica('.ficha .corpo', "Ler o contrato");
  q("#e-lista").value = "passo"; q("#e-lista").dispatchEvent(new Event("change", { bubbles: true }));
  await clica('[data-acao="salvar-item"]');
  diz("voltou a ser passo, sem datas, e saiu da lista", item("Ler o contrato").lista === "passo" && !item("Ler o contrato").quando && !item("Ler o contrato").dia && !q("#palco").innerText.includes("Ler o contrato"));
  await clica('#abas [data-ir="hoje"]');
  diz("Hoje mostra a vez da escala", tem("próxima escala dos voos") && tem("contrato assinado"));
  await clica(todos(".linha-voo").find(l => l.textContent.includes("Abrir uma loja")).querySelector('[data-acao="vez-depois"]'));
  diz("Agora nao tira de Hoje", item("Ler o contrato").depois === true && !todos(".linha-voo").some(l => l.textContent.includes("Abrir uma loja")));
  // virar plano pela Ficha, com a edicao junto
  await clica('#abas [data-ir="entrada"]');
  await clica('.ficha .corpo', "ideia de vitrine");
  escreve("#e-nota", "nota escrita agora");
  await clica('[data-acao="ficha-virar-plano"]');
  const ideia = [...PV.itens.values()].find(i => i.nota === "nota escrita agora");
  diz("a Ficha salvou antes de abrir o assistente", !!ideia && !!q("#w-destino") && ideia.lista === "entrada");
  await clica('#folha .fechar');
  diz("fechar sem mexer nao criou rascunho", !rascunhoDoItem(ideia.id));
  // apagar o plano devolve o item
  await clica('#abas [data-ir="planos"]');
  await clica('.plano-cartao', "Abrir uma loja");
  await clica('[data-acao="apagar-plano"]');
  diz("apagar explica o que acontece", tem("1 passo vai para o lixo") && tem("volta para onde estava") && tem("continua, separado"));
  await clica('[data-acao="confirmar-ok"]');
  diz("o item voltou para a caixa de entrada", !plano("Abrir uma loja") && PV.itens.get(origem.id).lista === "entrada" && !!plano("Ponto escolhido"));
  // Esc e Desfazer
  await clica('[data-acao="novo-plano"]');
  escreve("#w-destino", "Plano do Esc");
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await pausa(60);
  diz("Esc fecha e guarda", !q("#veu") && plano("Plano do Esc").estado === "rascunho");
  await clica(todos(".linha-voo.rascunho").find(l => l.textContent.includes("Plano do Esc")).querySelector('[data-acao="voo-abrir"]'));
  await clica('[data-acao="w-seguir"]');
  escreve("#w-escala", "Uma"); await envia("#w-escala");
  await clica('[data-acao="w-abrir"]'); await clica('[data-acao="w-tirar"]');
  diz("tirou a escala", plano("Plano do Esc").escalas.length === 0);
  escreve("#w-escala", "texto no meio");
  await clica('#brinde [data-acao="desfazer"]');
  diz("Desfazer devolve a escala na tela e mantem o texto", plano("Plano do Esc").escalas.length === 1 && q("#folha").innerText.includes("Uma") && q("#w-escala").value === "texto no meio");
  // digitar e esperar a pausa
  escreve("#w-escala", "guardado sozinho");
  await pausa(1000);
  diz("a pausa da digitacao guarda sozinha, sem tirar o cursor", plano("Plano do Esc").rasc.textos.escala === "guardado sozinho" && document.activeElement.id === "w-escala");
  escreve("#w-escala", "saiu da frente");
  dispatchEvent(new Event("pagehide"));
  diz("sair da pagina guarda na hora", plano("Plano do Esc").rasc.textos.escala === "saiu da frente");
  const salvo = JSON.parse(localStorage.getItem("plano-de-voo:v1"));
  diz("tudo esta gravado no aparelho", salvo.planos.some(p => p.destino === "Plano do Esc" && p.rasc.textos.escala === "saiu da frente"));
  // arrastar na matriz, com ponteiro de verdade: de "Corte" para "Faça já" muda milhas e prazo, e nada mais
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await clica('#abas [data-ir="acoes"]'); await clica('[data-sub="matriz"]');
  const ex13 = PV.itens.get("ex-13"), amanha = diaISO(new Date(agora() + 864e5));
  diz("o exemplo sem milhas nem prazo comeca em Corte", !!ex13 && !ex13.milhas && !ex13.prazo && !!q('.quad.q4 [data-arrasta="ex-13"]'));
  const ev = (tipo, x, y) => new PointerEvent(tipo, { pointerId: 7, isPrimary: true, pointerType: "mouse", button: 0, buttons: 1, clientX: x, clientY: y, bubbles: true, cancelable: true });
  const linhaEx = q('.quad.q4 [data-arrasta="ex-13"]'); linhaEx.scrollIntoView({ block: "center" });
  const r0 = linhaEx.getBoundingClientRect(), x0 = r0.left + r0.width / 2, y0 = r0.top + r0.height / 2;
  linhaEx.dispatchEvent(ev("pointerdown", x0, y0)); await pausa(30);
  q(".quad.q1").scrollIntoView({ block: "center" });
  const r1 = q(".quad.q1").getBoundingClientRect(), x1 = r1.left + r1.width / 2, y1 = r1.top + r1.height / 2;
  document.dispatchEvent(ev("pointermove", x1, y1 - 30)); await pausa(30);
  document.dispatchEvent(ev("pointermove", x1, y1)); await pausa(30);
  document.dispatchEvent(ev("pointerup", x1, y1)); await pausa(200);
  diz("arrastar para Faça já grava milhas 500 e o prazo de amanha", PV.itens.get("ex-13").milhas === 500 && PV.itens.get("ex-13").prazo === amanha, JSON.stringify(PV.itens.get("ex-13")));
  diz("e o item aparece em Faça já", !!q('.quad.q1 [data-arrasta="ex-13"]'));
  // Hoje em blocos: arrastar de um bloco para "Qualquer hora" com ponteiro de verdade limpa o bloco
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await clica('#abas [data-ir="hoje"]');
  const lin = q('[data-solta="bloco:h1430"] [data-arrasta="ex-13"]');
  diz("ex-13 aparece no bloco das 14:30 do Hoje", !!lin && !!PV.itens.get("ex-13").bloco);
  if (lin) {
    lin.scrollIntoView({ block: "center" });
    const a = lin.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    lin.dispatchEvent(ev("pointerdown", ax, ay)); await pausa(30);
    const alvoQ = q('[data-solta="bloco:"]'); alvoQ.scrollIntoView({ block: "center" });
    const b = alvoQ.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    document.dispatchEvent(ev("pointermove", bx, by - 30)); await pausa(30);
    document.dispatchEvent(ev("pointermove", bx, by)); await pausa(30);
    document.dispatchEvent(ev("pointerup", bx, by)); await pausa(200);
    diz("arrastar para Qualquer hora limpa o bloco", PV.itens.get("ex-13").bloco === null, JSON.stringify(PV.itens.get("ex-13")));
  }
  // link com acao abre a folha Agora
  location.hash = "#item=ex-4&acao=agora"; await pausa(400);
  diz("o link com acao=agora abre a folha Agora", !!folhaAtual && !!folhaAtual.A && tem("em 2 min"), (document.querySelector("#folha") || {}).innerText);
}
tudo().catch(e => R.push("PAROU: " + e.message + " " + (e.stack || "").split("\n")[1])).then(() => {
  diz("sem erros de programa", !__erros.length, __erros.join(" | "));
  parent.postMessage({ r: R }, "*");
});
"""
pagina("caminho.html", FLUXO, "light")
io.open(f"{AQUI}/mc.html", "w", encoding="utf-8").write(
    "<!doctype html><meta charset=utf-8><body style='margin:0'><iframe src='caminho.html' style='border:0;width:390px;height:800px'></iframe><pre id=r>NADA</pre>"
    "<script>addEventListener('message', e => { document.getElementById('r').textContent = 'JSON' + JSON.stringify(e.data) + 'FIM'; });</script>")
r = edge("--window-size=1000,900", "--dump-dom", f"file:///{AQUI}/mc.html", tempo=90000)
m = re.search(r"JSON(\{.*?\})FIM", r.stdout, re.S)
if not m:
    print("SEM RESPOSTA", r.stdout[-300:])
    sys.exit(1)
linhas = json.loads(m.group(1).replace("&gt;", ">").replace("&lt;", "<").replace("&amp;", "&"))["r"]
ruins = [x for x in linhas if not x.startswith("ok ")]
print("\n".join(ruins) or "nenhuma falha")
print(len(linhas) - len(ruins), "verificacoes ok de", len(linhas))
sys.exit(1 if ruins else 0)
