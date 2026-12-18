"""O caminho inteiro, com cliques e digitacao de verdade, em dist/previa.html (Edge escondido).

    python caminho.py

Dois caminhos, cada um numa pagina limpa:
  4.0 - comeca sem os exemplos (o botao dos Ajustes): "+" -> despejo de 3 linhas -> triagem (1 anotacao, 1 processo novo,
        com o protocolo anotado na tela dele, 1 proxima acao) -> o Hoje mostra a acao -> Fazer agora -> concluir -> o
        confete sobe -> o processo tem o acontecimento.
  3.0 - os passos do 3.0 que continuam valendo, sobre os exemplos: o plano pelo "+", o assistente, decolar, pousar,
        virar tarefa, o filtro Com data, a Ficha, apagar o plano, Esc e Desfazer, arrastar na matriz e nos blocos e o
        link #item=...&acao=agora.

O Edge escondido roda com movimento (--force-prefers-no-reduced-motion): sem isso ele pede movimento reduzido e o confete
nem comeca. A transicao de tela (startViewTransition) fica desligada nestas paginas: no Edge escondido ela nunca termina
e a tela nao trocaria; sem ela, o app desenha como no navegador que nao a tem.
"""
import io
import json
import re
import sys
from pathlib import Path

# as funcoes de ver.py, sem rodar a conferencia dele
__file__ = str(Path(__file__).resolve().with_name("ver.py"))
exec(compile(Path(__file__).read_text(encoding="utf-8").split('if sys.argv[1] == "conferir":')[0], "ver.py", "exec"))

APOIO = r"""
const R = [], q = s => document.querySelector(s), todos = s => [...document.querySelectorAll(s)];
const diz = (nome, ok, extra) => R.push((ok ? "ok     " : "FALHOU ") + nome + (ok || extra === undefined ? "" : " -> " + extra));
const pausa = ms => new Promise(f => setTimeout(f, ms));
/* um toque normal, depois de ver a tela: passa da trava do toque duplo (ESPERA_DO_TOQUE, 600 ms depois de os botoes mudarem) */
const TOQUE = ESPERA_DO_TOQUE + 60;
async function clica(alvo, texto) {
  const e = typeof alvo === "string" ? todos(alvo).find(x => !texto || x.textContent.includes(texto)) : alvo;
  if (!e) { R.push("FALHOU nao achei " + alvo + " " + (texto || "")); throw new Error("nao achei " + alvo); }
  await pausa(TOQUE);  // um toque normal, depois de ver a tela
  e.click();
  await pausa(30);
}
function escreve(sel, valor) {
  const e = q(sel);
  if (!e) { R.push("FALHOU nao achei o campo " + sel); throw new Error("campo " + sel); }
  e.focus(); e.value = valor;
  e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true }));
}
async function envia(sel) { await pausa(TOQUE); q(sel).closest("form").requestSubmit(); await pausa(30); }
const texto = () => document.body.innerText.toLowerCase(), tem = t => texto().includes(t.toLowerCase());
const plano = d => [...PV.planos.values()].find(p => p.destino === d), item = t => [...PV.itens.values()].find(i => i.titulo === t);
"""
FIM = r"""
tudo().catch(e => R.push("PAROU: " + e.message + " " + (e.stack || "").split("\n")[1])).then(() => {
  diz("sem erros de programa", !__erros.length, __erros.join(" | "));
  parent.postMessage({ r: R }, "*");
});
"""
FLUXO_40 = r"""
async function tudo() {
  // comeca do zero, como quem acabou de chegar: os exemplos saem pelo botao dos Ajustes
  await clica('#topo [data-acao="ajustes"]');
  await clica('#folha [data-acao="limpar-exemplos"]');
  await clica('#folha [data-acao="confirmar-ok"]');
  diz("os Ajustes apagaram os exemplos", ![...PV.itens.values()].some(i => i.exemplo) && ![...PV.planos.values()].some(p => p.exemplo) && tem("exemplos apagados"));
  await clica('#folha .fechar');
  diz("e fecharam", !q("#veu"));
  // "+" -> despejo mental de 3 linhas
  await clica("#mais");
  await clica('#folha [data-acao="cap-tipo"][data-v="despejo"]');
  escreve("#c-texto", "Resultado do exame de sangue\nReclamação da entrega atrasada\nComprar pilhas para o controle");
  await clica('#folha [data-acao="capturar"]', "Guardar tudo");
  diz("o despejo guardou 3 itens na caixa de entrada", abertos("entrada").length === 3 && !q("#veu") && tem("3 itens na caixa de entrada"));
  // triagem: 1 anotacao, 1 processo novo, 1 proxima acao
  await clica('#abas [data-ir="entrada"]');
  await clica(".ent-triar");
  diz("a triagem abre no mais antigo", !!q("#folha.triagem") && q("#t-titulo").value === "Resultado do exame de sangue" && tem("1 de 3"));
  await clica('#folha [data-acao="tri"][data-o="anotacao"]');
  await clica('#folha [data-acao="tri-pasta"]', "Saúde");
  await clica('#folha [data-acao="tri-ok"]');
  const exame = item("Resultado do exame de sangue");
  diz("a primeira virou anotação na pasta Saúde", exame.lista === "referencia" && exame.rota === "saude");
  diz("e a triagem foi para a segunda", q("#t-titulo").value === "Reclamação da entrega atrasada");
  await clica('#folha [data-acao="tri"][data-o="processo"]');
  diz("Processo abre a folha com o nome do item", q("#proc-n-titulo").value === "Reclamação da entrega atrasada");
  escreve("#proc-n-com", "Transportadora Rápida");
  await clica('#folha [data-acao="proc-criar"]');
  const proc = () => [...PV.processos.values()].find(p => p.titulo === "Reclamação da entrega atrasada");
  diz("o processo novo nasceu com o item como acontecimento", !!proc() && proc().com === "Transportadora Rápida" && proc().eventos.length === 1 &&
    proc().eventos[0].texto === "Reclamação da entrega atrasada" && item("Reclamação da entrega atrasada").lista === "origem");
  diz("e a triagem foi para a terceira", !!q("#t-titulo") && q("#t-titulo").value === "Comprar pilhas para o controle");
  await clica('#folha [data-acao="tri"][data-o="proxima"]');
  await clica('#folha [data-acao="tri-ok"]');
  const pilhas = () => item("Comprar pilhas para o controle");
  diz("a terceira virou próxima ação", pilhas().lista === "proximas" && !pilhas().hoje);
  diz("caixa vazia, mente limpa", !abertos("entrada").length && tem("caixa vazia, mente limpa"));
  await clica('#folha .bt.forte', "Fechar");
  // o protocolo, na tela do processo
  await clica('#abas [data-ir="planos"]');
  await clica('[data-acao="planos-sub"][data-v="processos"]');
  await clica('.proc-cartao', "Reclamação da entrega atrasada");
  diz("o processo abre na aba Planos", T.processoAberto === proc().id && tem("linha do tempo"));
  escreve("#proc-pr-codigo", "2026-123456789"); escreve("#proc-pr-desc", "Primeira ligação");
  await envia("#proc-pr-codigo");
  diz("o processo novo ganhou o protocolo", proc().protocolos.length === 1 && proc().protocolos[0].codigo === "2026-123456789" && q(".proc-protocolos").innerText.includes("2026-123456789"));
  // o Bloco da ficha e o "quando" (pedido de 15/12/2026): Amanha muda o Fazer no dia; Hoje traz de volta para hoje
  await clica('#abas [data-ir="acoes"]'); await clica('[data-acao="acoes-sub"][data-v="todas"]');
  await clica('.ficha .corpo', "Comprar pilhas para o controle");
  await clica('#folha [data-acao="ficha-bloco-dia"][data-v="amanha"]');
  diz("Amanhã no Bloco põe amanhã em Fazer no dia", q("#e-dia").value === diaMais(agora(), 1) &&
    q('#folha [data-acao="ficha-bloco-dia"][data-v="amanha"]').getAttribute("aria-pressed") === "true", q("#e-dia").value);
  await clica('#folha [data-acao="ficha-bloco-dia"][data-v="hoje"]');
  diz("e Hoje traz o Fazer no dia para hoje", q("#e-dia").value === diaISO(), q("#e-dia").value);
  await clica('[data-acao="salvar-item"]');
  diz("salvo com o dia de hoje", pilhas().dia === diaISO() && !q("#veu"));
  // Hoje mostra a acao
  await clica('#abas [data-ir="hoje"]');
  await clica('[data-acao="seg"][data-seg="agora"]');  // 4.8: o cartao Agora mora no segmento Agora
  diz("Hoje mostra a ação no cartão Agora", !!q(".agora-cartao") && q(".agora-cartao").innerText.includes("Comprar pilhas para o controle"));
  // Fazer agora
  await clica('.agora-cartao [data-acao="agora-fazer"]');
  diz("Fazer agora põe em hoje, liga o timer e abre a folha Agora", marcadaParaHoje(pilhas()) && !!PV.cfg.timer && PV.cfg.timer.item === pilhas().id && !!folhaAtual && !!folhaAtual.A && !!q("#cronometro"));
  await clica('#folha .fechar');
  await clica('[data-acao="seg"][data-seg="hoje"]');
  // concluir na lista do Hoje: o confete sobe
  const caixa = q(`[data-secao] .ficha[data-id="${pilhas().id}"] [data-acao="concluir"]`);
  diz("a ação está na lista do Hoje", !!caixa && !q("#veu"));
  /* efConfete (efeitos.js) marca o comeco da passada do confete: a do concluir e uma nova (a caixa vazia ja soltou a dela).
     O fim da passada e do requestAnimationFrame, que o Edge escondido quase nao roda: aqui so se confere a subida. */
  const passadaAntes = efConfete;
  await clica(caixa);
  diz("concluir grava a ação como feita", !!pilhas().feitoEm);
  diz("o confete sobe (#confete tem a classe ativo)", efConfete !== passadaAntes && q("#confete").classList.contains("ativo"));
  // o processo tem o acontecimento (e o protocolo)
  await clica('#abas [data-ir="planos"]');
  await clica('[data-acao="planos-sub"][data-v="processos"]');
  await clica('.proc-cartao', "Reclamação da entrega atrasada");
  const tela = q("#palco").innerText;
  diz("o processo tem o acontecimento na linha do tempo", proc().eventos.length === 1 && !!q(".proc-eventos") && q(".proc-eventos").innerText.includes("Reclamação da entrega atrasada"), tela.slice(0, 400));
  diz("e o protocolo", tela.includes("2026-123456789") && tela.includes("Primeira ligação"));
}
"""
FLUXO_30 = r"""
async function tudo() {
  // "+" com varias linhas -> Plano de voo
  await clica("#mais");
  escreve("#c-texto", "Abrir uma loja\nver pontos perto do metrô");
  await clica('[data-acao="cap-tipo"][data-v="plano"]');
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
  await pausa(TOQUE); bt.click(); bt.click(); await pausa(60);
  const pai = plano("Abrir uma loja"), origem = [...PV.itens.values()].find(i => i.nota === "ver pontos perto do metrô");
  diz("os dois decolaram uma vez so", pai.estado === "em_voo" && plano("Ponto escolhido").estado === "em_voo" && pai.diario.length === 1 && !pai.rasc);
  diz("o item ficou guardado, com as notas", origem.lista === "origem" && origem.plano === pai.id && tem("de onde veio") && tem("ver pontos perto do metrô"));
  diz("a primeira acao do plano de dentro virou tarefa", item("Ligar para a imobiliária").id === "acao-" + plano("Ponto escolhido").id);
  diz("a escala espera o outro plano, e nada foi perguntado", tem("esperando “ponto escolhido”") && !q("#veu"));
  diz("o mapa tem a rota do outro plano", rotasQueChegam(pai, 360, 220).rotas.length === 1 && q("#mapa").width > 0);
  // toque no mapa, em cima da rota que chega
  const c = q("#mapa").getBoundingClientRect(), rota = rotasQueChegam(pai, c.width, c.height).rotas[0], [mx, my] = pontoDaChegada(rota, 0.4);
  await pausa(TOQUE);
  q("#mapa").dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: c.left + mx, clientY: c.top + my }));
  await pausa(60);
  diz("tocar na rota do mapa abre o outro plano", T.planoAberto === plano("Ponto escolhido").id && tem("chega em “contrato assinado”"));
  await clica('[data-acao="escala-feita"]');
  diz("concluir com tarefa aberta pergunta", tem("1 passo ou tarefa continua aberto") && !plano("Ponto escolhido").escalas[0].feita);
  await clica('[data-acao="confirmar-ok"]');
  diz("a ultima escala feita ja pergunta se e para pousar", tem("última escala feita") && tem("pousar?"));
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
  // Com data (na 4.0, o filtro Data da aba Acoes), Ficha e dia sem hora
  await clica('#abas [data-ir="acoes"]'); await clica('[data-acao="acoes-sub"][data-v="todas"]');
  await clica('[data-acao="filtrar"]'); await clica('#folha [data-acao="filtro"][data-g="data"][data-v="com"]'); await clica('#folha .bt.forte', "Pronto");
  diz("o lembrete aparece em Todas, filtrada Com data", tem("ler o contrato") && T.fData === "com" && !q("#veu"));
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
  await clica(todos(".vez-linha").find(l => l.textContent.includes("Abrir uma loja")).querySelector('[data-acao="vez-depois"]'));
  diz("Agora nao tira de Hoje", item("Ler o contrato").depois === true && !todos(".vez-linha").some(l => l.textContent.includes("Abrir uma loja")));
  // virar plano pela Ficha, com a edicao junto
  await clica('#abas [data-ir="entrada"]');
  await clica('.ficha .corpo', "ideia de vitrine");
  escreve("#e-nota", "nota escrita agora");
  await clica('#folha [data-acao="ficha-mais"]'); await clica('#folha [data-acao="virar-plano"]');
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
  await clica('#abas [data-ir="acoes"]'); await clica('[data-acao="acoes-sub"][data-v="matriz"]');
  const ex13 = PV.itens.get("ex-13"), amanha = diaISO(new Date(agora() + 864e5));
  diz("o exemplo sem milhas nem prazo comeca em Corte", !!ex13 && !ex13.milhas && !ex13.prazo && !!q('.quad.q4 [data-arrasta="ex-13"]'));
  const ev = (tipo, x, y) => new PointerEvent(tipo, { pointerId: 7, isPrimary: true, pointerType: "mouse", button: 0, buttons: 1, clientX: x, clientY: y, bubbles: true, cancelable: true });
  /* o movimento e o soltar chegam ao que esta debaixo do ponteiro, como no mouse de verdade (e sobem ate o document) */
  const noPonto = e => (document.elementFromPoint(e.clientX, e.clientY) || document).dispatchEvent(e);
  const linhaEx = q('.quad.q4 [data-arrasta="ex-13"]'); linhaEx.scrollIntoView({ block: "center" });
  const r0 = linhaEx.getBoundingClientRect(), x0 = r0.left + r0.width / 2, y0 = r0.top + r0.height / 2;
  linhaEx.dispatchEvent(ev("pointerdown", x0, y0)); await pausa(30);
  q(".quad.q1").scrollIntoView({ block: "center" });
  const r1 = q(".quad.q1").getBoundingClientRect(), x1 = r1.left + r1.width / 2, y1 = r1.top + r1.height / 2;
  noPonto(ev("pointermove", x1, y1 - 30)); await pausa(30);
  noPonto(ev("pointermove", x1, y1)); await pausa(30);
  noPonto(ev("pointerup", x1, y1)); await pausa(200);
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
    noPonto(ev("pointermove", bx, by - 30)); await pausa(30);
    noPonto(ev("pointermove", bx, by)); await pausa(30);
    noPonto(ev("pointerup", bx, by)); await pausa(200);
    diz("arrastar para Qualquer hora limpa o bloco", PV.itens.get("ex-13").bloco === null, JSON.stringify(PV.itens.get("ex-13")));
  }
  // 15/12/2026: Proximo no cartao Agora passa para a seguinte da fila; a aba Vencidos das Acoes abre
  await clica('#abas [data-ir="hoje"]');
  await clica('[data-acao="seg"][data-seg="agora"]');  // 4.8: o cartao Agora mora no segmento Agora
  const missaoDoCartao = () => (q('.agora-cartao [data-acao="agora-fazer"]') || { dataset: {} }).dataset.id;
  const antes = missaoDoCartao();
  await clica('.agora-cartao [data-acao="agora-proximo"]');
  diz("Próximo troca a missão do cartão Agora", !!antes && !!missaoDoCartao() && missaoDoCartao() !== antes, antes + " -> " + missaoDoCartao());
  await clica('[data-acao="seg"][data-seg="hoje"]');
  await clica('#abas [data-ir="acoes"]'); await clica('[data-acao="acoes-sub"][data-v="vencidos"]');
  diz("a aba Vencidos abre", T.subs.acoes === "vencidos" && tem("vencidos"));
  // 4.3: Hoje › Agenda, so para olhar: abre na Semana; troca para Mes; desligar Prazos tira as marcas "vence" (o prazo do ex-4 e hoje)
  await clica('#abas [data-ir="hoje"]');
  await clica('[data-acao="seg"][data-seg="agenda"]');
  diz("Hoje › Agenda abre a Semana, de domingo a sábado", T.subs.hoje === "agenda" && T.agenda.modo === "semana" && todos(".ag-semana .ag-col").length === 7 && !!q(".ag-col.hoje"));
  diz("a Semana tem a marca 'vence' do prazo de hoje", todos(".ag-diainteiro .ag-ev.prazo").some(b => b.innerText.toLowerCase().includes("vence")));
  await clica('[data-acao="agenda-modo"][data-v="mes"]');
  diz("trocar para Mês mostra o mês com as marcas 'vence'", T.agenda.modo === "mes" && !!q(".ag-mes .ag-mdia.hoje") && todos(".ag-mes .ag-mi.prazo").length > 0);
  await clica('[data-acao="agenda-filtro"][data-v="prazos"]');
  diz("desligar Prazos tira as marcas 'vence'", T.agenda.filtros.prazos === false && !todos(".ag-mi.prazo").length && !q(".ag-mes").innerText.toLowerCase().includes("vence") &&
    q('[data-acao="agenda-filtro"][data-v="prazos"]').getAttribute("aria-pressed") === "false");
  await clica('[data-acao="agenda-filtro"][data-v="prazos"]');
  await clica('[data-acao="seg"][data-seg="hoje"]');
  // link com acao abre a folha Agora
  location.hash = "#item=ex-4&acao=agora"; await pausa(400);
  diz("o link com acao=agora abre a folha Agora", !!folhaAtual && !!folhaAtual.A && tem("em 2 min"), (document.querySelector("#folha") || {}).innerText);
  // 16/12/2026 4.5: da ficha ao galho no Mapa
  fecharTodasAsFolhas();
  Banco.plano(novoPlano({ id: "mp-c", destino: "Mapa: plano do caminho", rota: "trabalho", escalas: [{ id: "mp-c1", nome: "Primeira", feita: false }] }));
  Banco.item(novoItem({ id: "mp-t", titulo: "Mapa: tarefa do caminho", lista: "proximas", plano: "mp-c", escala: "mp-c1" }));
  abrirEdicao("mp-t"); await pausa(200);
  diz("a ficha mostra o caminho da tarefa", !!q(".mp-caminho") && q(".mp-caminho").innerText.includes("Mapa: plano do caminho"));
  await clica('#folha [data-acao="ficha-ver-no-mapa"]'); await pausa(400);
  const linha = todos(".mp-linha").find(l => l.dataset.chave.endsWith("/i:mp-t"));
  diz("Ver no mapa abre Planos › Mapa e acende a linha da tarefa", T.subs.planos === "mapa" && !!linha && linha.classList.contains("mp-acesa"));
}
"""


def caminhar(nome, fluxo):
    """Roda um caminho numa pagina limpa e devolve as linhas (ok / FALHOU)."""
    pagina(f"caminho-{nome}.html", APOIO + fluxo + FIM, "light", SEM_TRANSICAO)
    io.open(f"{AQUI}/mc.html", "w", encoding="utf-8").write(
        f"<!doctype html><meta charset=utf-8><body style='margin:0'><iframe src='caminho-{nome}.html' style='border:0;width:390px;height:800px'></iframe><pre id=r>NADA</pre>"
        "<script>addEventListener('message', e => { document.getElementById('r').textContent = 'JSON' + JSON.stringify(e.data) + 'FIM'; });</script>")
    r = edge("--window-size=1000,900", "--force-prefers-no-reduced-motion", "--dump-dom", f"file:///{AQUI}/mc.html", tempo=180000)
    m = re.search(r"JSON(\{.*?\})FIM", r.stdout, re.S)
    if not m:
        return ["FALHOU sem resposta da pagina: " + r.stdout[-300:]]
    return json.loads(m.group(1).replace("&gt;", ">").replace("&lt;", "<").replace("&amp;", "&"))["r"]


ruins = total = 0
for nome, fluxo in (("4.0", FLUXO_40), ("3.0", FLUXO_30)):
    linhas = caminhar(nome, fluxo)
    print(f"--- caminho {nome}")
    print("\n".join(linhas))
    total += len(linhas)
    ruins += sum(1 for x in linhas if not x.startswith("ok "))
print(total - ruins, "verificacoes ok de", total)
sys.exit(1 if ruins else 0)
