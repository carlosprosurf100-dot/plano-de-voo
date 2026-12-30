"""O caminho inteiro, com cliques e digitacao de verdade, em dist/previa.html (Edge escondido).

    python caminho.py

Os caminhos, cada um numa pagina limpa:
  4.0 - comeca sem os exemplos (o botao dos Ajustes): "+" -> despejo de 3 linhas -> triagem (1 anotacao, 1 processo novo,
        com o protocolo anotado na tela dele, 1 proxima acao) -> o Hoje mostra a acao -> Fazer agora -> concluir -> o
        confete sobe -> o processo tem o acontecimento.
  3.0 - os passos do 3.0 que continuam valendo, sobre os exemplos: o plano pelo "+", o assistente, decolar, pousar,
        virar tarefa, o filtro Com data, a Ficha, apagar o plano, Esc e Desfazer, arrastar na matriz e nos blocos e o
        link #item=...&acao=agora.
  5.4 - esconder blocos, sobre os exemplos: puxar o titulo de Tarefas avulsas 200 px de lado (dedo e mouse) esconde e
        mostra a linha "Ver todos os blocos"; Desfazer; a linha de tarefa ainda conclui; puxar na vertical nao esconde; as
        barras do mes do Progresso seguem rolando de lado; o x do PC; trocar de aba nao traz de volta; a busca da Memoria
        mantem escondido; os 30 minutos.
  5.5 - o bloco Sem data: uma tarefa e o total; o texto abre a ficha; Ver outra; Concluir; Lixeira e Desfazer; Dar data;
        esconder o bloco e trazer de volta; a volta depois de 15 minutos fora.
  5.6 - a triagem com a ficha inteira (Agendar, o dia, Salvar e proximo; Voltar sem gravar nada); o Avisar antes da
        ficha (10 dias e + outro 3); e o bloco Avisos antecipados do Hoje (Ja vi; Adiar aviso para Amanha).
  5.7 - o Financeiro: a aba vazia; um pagamento para hoje e o cartao do Hoje; Paguei e Desfazer; o de todo mes cria o
        proximo; criar um financeiro; importar um CSV (previa e gravacao); a hora dos pagamentos e desligar a IA.
  5.8 - o menu de abas (Memoria, Acoes e Planos): o "Mais" abre todas as abas sem arrastar, escolher fecha, o redesenho nao
        rola a pagina e o botao some quando tudo cabe.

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
  await clica('#folha [data-acao="salvar-item"]', "Salvar e próximo");  // 5.6: Proxima acao abre a ficha na triagem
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
  // 5.3: o Hoje em tres blocos; a tarefa do bloco das 14:30 aparece em Tarefas avulsas com o nome do bloco (o arrastar saiu do Hoje)
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await clica('#abas [data-ir="hoje"]');
  const lin = q('[data-secao="avulsas"] .ficha[data-id="ex-13"]');
  diz("ex-13 aparece em Tarefas avulsas do Hoje, com o bloco", !!lin && !!PV.itens.get("ex-13").bloco && /etq/.test(lin.innerHTML));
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

FLUXO_54 = r"""
/* um puxar com ponteiro de verdade (PointerEvent), entregue no elemento onde o dedo encostou: dx, dy em px, em 6 passos */
async function puxa(el, dx, dy, tipo = "touch", espera = 700) {
  const r = el.getBoundingClientRect(), x0 = r.left + Math.min(40, r.width / 2), y0 = r.top + r.height / 2;
  const ev = (t, x, y) => new PointerEvent(t, { pointerId: 11, isPrimary: true, pointerType: tipo, button: 0, buttons: t === "pointerup" ? 0 : 1, clientX: x, clientY: y, bubbles: true, cancelable: true });
  el.dispatchEvent(ev("pointerdown", x0, y0)); await pausa(20);
  for (let k = 1; k <= 6; k++) { el.dispatchEvent(ev("pointermove", x0 + dx * k / 6, y0 + dy * k / 6)); await pausa(16); }
  el.dispatchEvent(ev("pointerup", x0 + dx, y0 + dy));
  await pausa(espera);  // a saida pelo lado (180 ms) e os de baixo subindo (260 ms)
}
const avulsas = () => q('[data-secao="avulsas"]'), sumiu = el => !!el && el.hidden && getComputedStyle(el).display === "none" && el.offsetHeight === 0;
const linha = () => (q("#palco > .blocos-escondidos") || { innerText: "" }).innerText.replace(/\s+/g, " ").trim();
const escondidosNaTela = () => todos("#palco [data-bloco]").filter(b => b.hidden);
async function tudo() {
  await clica('#abas [data-ir="hoje"]');
  await clica('[data-acao="seg"][data-seg="hoje"]');
  diz("cada bloco do Hoje tem chave e o x do canto, com aria-label", todos("#palco [data-bloco]").length >= 3 && todos("#palco [data-bloco]").every(b => b.querySelector(".bloco-x")) &&
    q('[data-secao="avulsas"] .bloco-x').getAttribute("aria-label") === "Esconder este bloco");
  diz("a navegacao e o campo nao sao blocos", !q(".segmentos-linha[data-bloco]") && !q("nav[data-bloco]"));
  const cab = avulsas().querySelector(":scope > header");
  diz("o titulo de Tarefas avulsas e o puxador, com touch-action pan-y", cab.classList.contains("bloco-puxa") && getComputedStyle(cab).touchAction === "pan-y");
  diz("a linha de tarefa nao fica pan-y por causa do bloco (o puxador e so o titulo)", !avulsas().classList.contains("bloco-puxa"));
  // o dedo puxa o titulo 200 px para a esquerda
  await puxa(cab, -200, 4);
  diz("puxar o titulo de Tarefas avulsas 200 px esconde a secao", sumiu(avulsas()));
  diz("e a linha do fim diz 1 bloco escondido · Ver todos os blocos", linha() === "1 bloco escondido · Ver todos os blocos", linha());
  diz("o brinde e Bloco escondido, com Desfazer", !!q("#brinde") && q("#brinde").innerText.includes("Bloco escondido") && !!q('#brinde [data-acao="desfazer"]'));
  await clica('#brinde [data-acao="desfazer"]');
  diz("Desfazer traz a secao de volta e tira a linha", !!avulsas() && !avulsas().hidden && avulsas().offsetHeight > 0 && !q(".blocos-escondidos"));
  // a linha de tarefa: deslizar para a direita continua concluindo (gestos.js)
  const fi = q('[data-secao="avulsas"] .ficha[data-deslizar]'), id = fi && fi.dataset.id;
  await puxa(fi, 140, 2);
  diz("deslizar uma tarefa para a direita ainda conclui", !!id && !!PV.itens.get(id).feitoEm, id);
  diz("e nao esconde bloco nenhum", !escondidosNaTela().length && !q(".blocos-escondidos"));
  // na vertical e rolar: nada some
  await puxa(avulsas().querySelector(":scope > header"), 3, 160);
  diz("puxar o titulo na vertical nao esconde nada", !escondidosNaTela().length && !avulsas().hidden && !q(".blocos-escondidos"));
  // pouco de lado: volta ao lugar
  await puxa(avulsas().querySelector(":scope > header"), -60, 0);
  diz("puxar so 60 px de lado: o bloco volta ao lugar", !avulsas().hidden && !avulsas().style.transform && !q(".blocos-escondidos"));
  // o clique que sobra do arrasto nao abre nada: puxar comecando no "?" do titulo e soltar nao abre o balao
  const aj = avulsas().querySelector(":scope > header .ajuda");
  await puxa(aj, -60, 0, "touch", 30); aj.click(); await pausa(30);
  diz("o clique que sobra do puxar nao abre o ? do titulo", !q("#balao"));
  await pausa(450); aj.click(); await pausa(30);
  diz("um toque depois abre normalmente", !!q("#balao")); fecharBalao();
  // com o mouse, o mesmo puxador
  await puxa(avulsas().querySelector(":scope > header"), 220, 0, "mouse");
  diz("arrastar com o mouse pelo titulo tambem esconde", sumiu(avulsas()) && linha().startsWith("1 bloco escondido"));
  // o x do PC: a regra que o mostra so com mouse, e o clique
  const regras = [...document.styleSheets].flatMap(f => { try { return [...f.cssRules]; } catch (e) { return []; } });
  const doPC = regras.filter(r => r.media && /hover:\s*hover/.test(r.media.mediaText) && /pointer:\s*fine/.test(r.media.mediaText))
    .flatMap(r => [...r.cssRules]).some(r => /\.bloco-x/.test(r.selectorText) && /:hover/.test(r.selectorText) && /:focus-within/.test(r.selectorText) && r.style.display === "grid");
  diz("o x so aparece com mouse: (hover: hover) and (pointer: fine), no hover e no foco do bloco", doPC);
  const vis = todos("#palco [data-bloco]").find(b => !b.hidden && b.querySelector(".ajuda") && !b.matches(".ceu-do-dia")), xVis = vis.querySelector(".bloco-x");
  diz("sem o mouse em cima nem o foco no bloco, o x fica escondido", getComputedStyle(xVis).display === "none");
  /* o Edge escondido e um aparelho com mouse ((hover: hover) and (pointer: fine)): o foco dentro do bloco mostra o x */
  const comMouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
  vis.querySelector(".ajuda").focus();
  diz("com o foco dentro do bloco, no aparelho com mouse, o x aparece no canto", !comMouse || (getComputedStyle(xVis).display === "grid" &&
    Math.abs(xVis.getBoundingClientRect().right - vis.getBoundingClientRect().right - 15) <= 1), "comMouse=" + comMouse + " " + vis.dataset.bloco);
  document.activeElement.blur();
  const outro = todos("#palco [data-bloco]").find(b => !b.hidden && b !== avulsas());
  outro.querySelector(".bloco-x").click(); await pausa(60);
  diz("clicar no x esconde o bloco dele", sumiu(todos("#palco [data-bloco]").find(b => b.dataset.bloco === outro.dataset.bloco)));
  diz("a linha conta os 2 da tela, no plural", linha() === "2 blocos escondidos · Ver todos os blocos", linha());
  // trocar de aba nao traz de volta; a linha conta so a tela de agora
  await clica('#abas [data-ir="planos"]');
  diz("em Planos nada escondido e sem a linha", !escondidosNaTela().length && !q(".blocos-escondidos"));
  const plVoo = todos("#palco [data-bloco]").find(b => b.matches("section.secao"));
  plVoo.querySelector(".bloco-x").click(); await pausa(60);
  diz("em Planos o bloco escondido some de verdade", sumiu(todos("#palco [data-bloco]").find(b => b.dataset.bloco === plVoo.dataset.bloco)) && linha().startsWith("1 bloco escondido"));
  await clica('#abas [data-ir="hoje"]');
  diz("de volta ao Hoje, os 2 continuam escondidos", sumiu(avulsas()) && escondidosNaTela().length === 2 && linha().startsWith("2 blocos escondidos"));
  // a Memoria: o bloco some, e a busca (que refaz so o #mem-corpo) nao o traz de volta
  await clica('#abas [data-ir="memoria"]');
  await clica('[data-acao="memoria-sub"][data-v="anotacoes"]');
  const cabMem = () => q("#mem-corpo > .mem-pastas");
  cabMem().querySelector(":scope > .bloco-x").click(); await pausa(60);
  diz("na Memoria o bloco escondido some de verdade", sumiu(cabMem()) && linha().startsWith("1 bloco escondido"));
  escreve("#mem-busca", "coles"); await pausa(60);
  diz("digitar na busca da Memoria nao traz o bloco de volta", sumiu(cabMem()) && linha().startsWith("1 bloco escondido"), linha());
  escreve("#mem-busca", ""); await pausa(60);
  // "Ver todos os blocos" traz todos, de todas as abas
  await clica("#palco > .blocos-escondidos button", "Ver todos os blocos");
  diz("Ver todos os blocos traz o da Memoria", !escondidosNaTela().length && !q(".blocos-escondidos") && cabMem().offsetHeight > 0);
  await clica('#abas [data-ir="hoje"]');
  diz("e os do Hoje tambem", !escondidosNaTela().length && !q(".blocos-escondidos") && avulsas().offsetHeight > 0);
  // Memoria > Progresso, Mes: as barras do mes rolam de lado e o puxar nelas nao esconde nada
  for (let k = 0; k < 8; k++) Banco.item(novoItem({ titulo: "Feita " + k, lista: "feito", feitoEm: agora() - k * 864e5 * 1.5, exemplo: true }));
  await clica('#abas [data-ir="memoria"]');
  await clica('[data-acao="memoria-sub"][data-v="progresso"]');
  await clica('[data-acao="progresso-modo"][data-v="mes"]');
  const barras = q(".pg-dias.mes");
  diz("o Progresso do mes mostra as barras que rolam de lado", !!barras && barras.scrollWidth > barras.clientWidth, barras && barras.scrollWidth + " x " + barras.clientWidth);
  barras.scrollLeft = 80;
  diz("as barras rolam de lado", barras.scrollLeft > 0 && getComputedStyle(barras).touchAction === "auto" && !barras.closest(".bloco-puxa"));
  await puxa(barras.firstElementChild || barras, -220, 0);
  diz("puxar de lado nas barras nao esconde o bloco", !escondidosNaTela().length && !q(".blocos-escondidos"));
  // os 30 minutos: venceu, volta no proximo desenho; e na volta do segundo plano
  await clica('#abas [data-ir="hoje"]');
  await puxa(avulsas().querySelector(":scope > header"), -200, 0);
  const k = [...blocosEscondidos.keys()][0];
  blocosEscondidos.set(k, agora() - 31 * 60000); desenhar(); await pausa(40);
  diz("30 minutos depois o bloco volta no proximo desenho", !avulsas().hidden && !blocosEscondidos.size && !q(".blocos-escondidos"));
  await puxa(avulsas().querySelector(":scope > header"), -200, 0);
  blocosEscondidos.set([...blocosEscondidos.keys()][0], agora() - 31 * 60000);
  document.dispatchEvent(new Event("visibilitychange")); await pausa(40);
  diz("e na volta do segundo plano a tela se refaz sozinha", document.visibilityState === "visible" && !avulsas().hidden && !q(".blocos-escondidos"));
  // navegacao e controles nunca sao blocos: sem chave, sem x e sem puxador; e o x nunca dentro de botao, link, lista ou tabela
  const xEmLugarRuim = () => !!q("#palco :is(button, a, table) .bloco-x, #palco :is(ul, ol) > .bloco-x, #palco > :is(button, a, ul, ol, table)[data-bloco]");
  const controle = (sel, nome) => { const el = q(sel);
    diz(nome + " nao e bloco: sem chave, sem x", !!el && !el.closest("[data-bloco]") && !el.querySelector(".bloco-x, .bloco-puxa") && !xEmLugarRuim(), el ? el.outerHTML.slice(0, 90) : "nao achei " + sel); };
  Banco.item(novoItem({ titulo: "Pesquisar fornecedores", lista: "proximas", hoje: diaISO(), ia: { estado: "mandar" }, exemplo: true }));
  await clica('#abas [data-ir="hoje"]'); await clica('[data-acao="seg"][data-seg="hoje"]');
  controle("#palco > .hj-quem", "o Quem faz? do Hoje");
  controle("#palco > .hj-ferramentas", "Montar o dia 1-3-5");
  await clica('[data-acao="hj-quem"][data-q="ia"]');
  diz("com Com IA ligado, o Tudo do Quem faz? continua na tela", !!q('#palco > .hj-quem [data-acao="hj-quem"][data-q=""]') && q("#palco > .hj-quem").offsetHeight > 0);
  await clica('[data-acao="hj-quem"][data-q=""]');
  await clica('[data-acao="seg"][data-seg="agora"]');
  controle("#palco > .hj-quem", "o Quem faz? do Agora");
  await clica('[data-acao="seg"][data-seg="agenda"]');
  controle("#palco > .ag-topo", "a barra de cima da Agenda (Semana/Mes, setas, Hoje, filtros)");
  await clica('[data-acao="seg"][data-seg="hoje"]');
  await clica('#abas [data-ir="entrada"]');
  controle("#palco > .ent-captura", "a captura da Entrada");
  await clica('#abas [data-ir="planos"]'); await clica('[data-acao="planos-sub"][data-v="voos"]');
  controle("#palco > .pl-novo", "Novo plano");
  T.planoAberto = [...PV.planos.values()][0].id; desenhar(); await pausa(40);
  controle("#palco > .pl-fim", "o fim do plano (Apagar plano)");
  /* o cabecalho do plano e do processo abertos tem o unico voltar da tela: nunca some, nem puxado de lado */
  const nadaSumiu = () => !escondidosNaTela().length && !q(".blocos-escondidos");
  controle("#palco > .pl-cab", "o cabecalho do plano aberto (‹ Planos, Editar, Ver no mapa)");
  await puxa(q("#palco > .pl-cab"), -200, 0);
  diz("puxar o cabecalho do plano de lado nao esconde nada: o ‹ Planos continua na tela", nadaSumiu() && q('#palco [data-acao="fechar-plano"]').offsetHeight > 0);
  T.planoAberto = null; desenhar(); await pausa(40);
  __processos(); await clica('[data-acao="planos-sub"][data-v="processos"]');
  T.processoAberto = "pr-1"; desenhar(); await pausa(40);
  controle("#palco > .pl-cab.proc-cab", "o cabecalho do processo aberto (‹ Processos, Editar, a situacao)");
  await puxa(q("#palco > .pl-cab"), -200, 0);
  diz("puxar o cabecalho do processo de lado nao esconde nada: o ‹ Processos continua na tela", nadaSumiu() && q('#palco [data-acao="proc-fechar"]').offsetHeight > 0);
  T.processoAberto = null; desenhar(); await pausa(40);
  await clica('[data-acao="planos-sub"][data-v="mapa"]');
  controle("#palco > .mp-ctrl", "os filtros do Mapa");
  await clica('[data-acao="planos-sub"][data-v="voos"]');
  await clica('#abas [data-ir="memoria"]'); await clica('[data-acao="memoria-sub"][data-v="anotacoes"]');
  controle("#mem-corpo > .mem-cab", "o cabecalho da Memoria (+ Anotacao)");
  await clica('[data-acao="memoria-sub"][data-v="performance"]');
  controle("#mem-corpo > .trilho", "o recorte da Performance (Planos / Geral)");
  // a tela de entrar nao e aba: sem chave, sem x e sem a linha do fim, mesmo com bloco escondido
  await clica('#abas [data-ir="hoje"]');
  avulsas().querySelector(":scope > .bloco-x").click(); await pausa(60);
  PV.precisaEntrar = true; desenhar(); await pausa(60);
  diz("a tela de entrar nao tem x, nem chave de bloco, nem a linha do fim", !!q("#palco > .entrar") && !q("#palco [data-bloco]") && !q("#palco .bloco-x") && !q("#palco .bloco-puxa") && !q(".blocos-escondidos"));
  PV.precisaEntrar = false; desenhar(); await pausa(60);
  diz("depois de entrar, o bloco escondido continua escondido", sumiu(avulsas()) && linha().startsWith("1 bloco escondido"), linha());
  mostrarTodosOsBlocos(); desenhar(); await pausa(40);
  // o ceu do dia: escondido, continua escondido quando a hora vira (tarde -> noite) e quando a ultima tarefa e concluida
  const ceu = () => q("#palco > .ceu-do-dia"), relogio = Date.now;
  const as = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); const ms = d.getTime(); Date.now = () => ms; };
  as(17, 50); desenhar(); await pausa(40);
  ceu().querySelector(":scope > .bloco-x").click(); await pausa(60);
  diz("o x esconde o ceu do dia (a tarde)", sumiu(ceu()) && ceu().classList.contains("tarde"), ceu().className);
  as(18, 5); desenhar(); await pausa(40);
  diz("a hora vira (18h05, o ceu da noite): o ceu continua escondido", ceu().classList.contains("noite") && sumiu(ceu()), ceu().className);
  const abertas = () => paraHoje().filter(i => !i.feitoEm);
  for (const i of abertas().slice(1)) { i.feitoEm = agora(); Banco.item(i); }
  desenhar(); await pausa(40);
  const ultima = abertas()[0], caixa = ultima && q(`#palco .caixa[data-acao="concluir"][data-id="${ultima.id}"]`);
  diz("sobra uma tarefa aberta no Hoje, com a caixa de concluir", abertas().length === 1 && !!caixa, abertas().length);
  await clica(caixa); await pausa(500);
  diz("concluir a ultima tarefa pousa o dia, e o ceu continua escondido", !abertas().length && ceu().classList.contains("pousou") && sumiu(ceu()) && linha().startsWith("1 bloco escondido"), ceu().className + " / " + linha());
  Date.now = relogio; mostrarTodosOsBlocos(); desenhar(); await pausa(40);
  diz("nada disso foi para o aparelho nem para as configuracoes", !Object.keys(localStorage).some(c => /bloco/i.test(c)) && !Object.keys(PV.cfg || {}).some(c => /bloco/i.test(c)));
}
"""
FLUXO_55 = FLUXO_54.split("async function tudo()")[0] + r"""
async function tudo() {
  await clica('#abas [data-ir="hoje"]');
  await clica('[data-acao="seg"][data-seg="hoje"]');
  // os exemplos sem data ganham um dia: sobram so as quatro daqui
  for (let k = 0; k < 20 && candidatosSemData().length; k++) for (const i of candidatosSemData()) { i.dia = diaMais(agora(), 30); Banco.item(i); }
  for (const n of ["Sem data um", "Sem data dois", "Sem data três", "Sem data quatro"]) Banco.item(novoItem({ titulo: n, lista: "proximas", exemplo: true }));
  desenhar(); await pausa(40);
  const bloco = () => q('#palco [data-secao="semdata"]'), titulo = () => bloco() && bloco().querySelector(".titulo").textContent;
  const daVez = () => bloco() && bloco().querySelector('[data-acao="editar"]').dataset.id, botao = a => bloco().querySelector(`[data-acao="${a}"]`);
  const total = n => !!bloco() && bloco().innerText.includes(n === 1 ? "1 tarefa sem data" : n + " tarefas sem data");
  diz("o bloco Sem data mostra uma tarefa e o total", !!bloco() && bloco().querySelectorAll(".lb-cartao").length === 1 && total(4), bloco() && bloco().innerText);
  diz("os quatro botoes cabem no cartao, sem rolar de lado", [...bloco().querySelectorAll(".lb-botoes .bt")].every(b => b.scrollWidth <= b.clientWidth && b.offsetHeight >= 44) &&
    document.documentElement.scrollWidth <= innerWidth);
  await clica(botao("editar"));
  diz("tocar no texto abre a ficha da tarefa", !!q("#folha.ficha-tarefa") && q("#e-titulo").value === titulo());
  await clica("#folha .fechar");
  let antes = titulo();
  await clica(botao("hj-sd-outra"));
  diz("Ver outra troca a tarefa", titulo() !== antes && total(4), antes + " / " + titulo());
  let id = daVez();
  await clica(botao("concluir")); await pausa(300);
  diz("Concluir tira a tarefa do cartao e o total cai 1", !!PV.itens.get(id).feitoEm && daVez() !== id && total(3), bloco() && bloco().innerText);
  id = daVez();
  await clica(botao("hj-sd-lixo"));
  diz("Lixeira tira a tarefa e o total cai 1", daVez() !== id && total(2) && q("#brinde").innerText.includes("Foi para o lixo"), bloco() && bloco().innerText);
  await clica('#brinde [data-acao="desfazer"]');
  diz("Desfazer traz a tarefa de volta", PV.itens.get(id).lista === "proximas" && total(3), bloco() && bloco().innerText);
  id = daVez();
  await clica(botao("hj-sd-data"));
  diz("Dar data abre a escolha de dia", !!q('#folha [data-form="rapido-data"] #r-dia'));
  escreve("#r-dia", diaMais(agora(), 2));
  await envia("#r-dia");
  diz("escolhido o dia, a tarefa sai do cartao", !q("#veu") && PV.itens.get(id).dia === diaMais(agora(), 2) && daVez() !== id && total(2), bloco() && bloco().innerText);
  await puxa(bloco().querySelector(":scope > header"), -200, 0);
  diz("puxar o titulo de lado esconde o bloco", sumiu(bloco()) && linha().startsWith("1 bloco escondido"), linha());
  await clica("#palco > .blocos-escondidos button", "Ver todos os blocos");
  diz("Ver todos os blocos traz o bloco de volta", !!bloco() && bloco().offsetHeight > 0 && !q(".blocos-escondidos"));
  // a volta depois de 16 minutos fora (o ouvinte de verdade, do acoes.js)
  antes = titulo();
  let estado = "hidden";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => estado });
  document.dispatchEvent(new Event("visibilitychange"));
  const relogio = Date.now, depois = relogio() + 16 * 60000;
  Date.now = () => depois;
  estado = "visible"; document.dispatchEvent(new Event("visibilitychange")); await pausa(60);
  diz("a volta depois de 16 minutos mostra outra tarefa, sem tocar em nada", titulo() !== antes, antes + " / " + titulo());
  Date.now = relogio; delete document.visibilityState;
}
"""

FLUXO_56 = r"""
async function tudo() {
  const dia = n => diaMais(agora(), n), visivel = sel => !!q(sel) && q(sel).offsetHeight > 0;
  const nova = (id, titulo, mais) => Banco.item(novoItem(Object.assign({ id, titulo, exemplo: true }, mais)));
  const foto = id => JSON.stringify(PV.itens.get(id));
  // a caixa de entrada so com as duas daqui: a mais antiga e a primeira da triagem
  for (const i of abertos("entrada")) { i.lista = "lixo"; Banco.item(i); }
  nova("t56-a", "Marcar a consulta da Ana", { lista: "entrada", criado: agora() - 2 * 864e5 });
  nova("t56-b", "Devolver o livro da Bia", { lista: "entrada", criado: agora() - 864e5 });
  await clica('#abas [data-ir="entrada"]');
  await clica(".ent-triar", "");
  diz("a triagem abre no mais antigo", !!q("#folha.triagem") && q("#t-titulo").value === "Marcar a consulta da Ana", q("#t-titulo") && q("#t-titulo").value);
  await clica('#folha [data-acao="tri"][data-o="agendar"]');
  diz("Agendar abre a ficha inteira dentro da triagem, com o Quando aberto", !!q("#folha.triagem .ficha-corpo") && q("#e-titulo").value === "Marcar a consulta da Ana" &&
    visivel("#e-dia") && visivel("#e-quando") && visivel("#e-avisar-trecho .trilho") && document.activeElement.id === "e-dia", document.activeElement.id);
  const pe = todos("#folha .rodape button"), folha = q("#folha");
  diz("o rodape tem Voltar, ⋯, Concluir e Salvar e próximo, sem cortar nem rolar de lado", pe.length === 4 && pe.every(b => b.scrollWidth <= b.clientWidth && b.offsetHeight >= 44 && b.getBoundingClientRect().right <= innerWidth) &&
    folha.scrollWidth <= folha.clientWidth, pe.map(b => b.textContent.trim()).join(" | "));
  escreve("#e-dia", dia(3));
  diz("antes de salvar nada foi gravado", PV.itens.get("t56-a").lista === "entrada" && !PV.itens.get("t56-a").dia);
  await clica('#folha [data-acao="salvar-item"]', "Salvar e próximo");
  diz("Salvar e próximo grava o dia e a tarefa vai para Próximas", PV.itens.get("t56-a").lista === "proximas" && PV.itens.get("t56-a").dia === dia(3), foto("t56-a"));
  diz("e a triagem mostra o item seguinte", !!q("#t-titulo") && q("#t-titulo").value === "Devolver o livro da Bia" && !!q(".tri-colunas"));
  // Voltar: a pergunta de novo, e o item como estava
  const antes = foto("t56-b");
  await clica('#folha [data-acao="tri"][data-o="agendar"]');
  escreve("#e-dia", dia(4));
  await clica('#folha [data-acao="tri-ficha-voltar"]');
  diz("Voltar traz a pergunta de novo", !!q(".tri-colunas") && !q("#folha .ficha-corpo") && q("#t-titulo").value === "Devolver o livro da Bia");
  diz("e o item continua intocado", foto("t56-b") === antes, foto("t56-b"));
  await clica("#folha .fechar");
  await clica('#abas [data-ir="acoes"]'); await clica('[data-acao="acoes-sub"][data-v="proximas"]');
  diz("a primeira está em Próximas, com o dia", todos("#palco .ficha").some(f => f.textContent.includes("Marcar a consulta da Ana")) && PV.itens.get("t56-a").dia === dia(3));
  // Avisar antes na ficha
  nova("t56-c", "Renovar o seguro da Ana", { lista: "proximas", dia: dia(30) });
  desenhar(); await pausa(40);
  await clica(".ficha .corpo", "Renovar o seguro da Ana");
  const linhas = () => todos("#e-avisar-trecho p.sub").map(p => p.textContent);
  const aceso = n => q(`#e-avisar-trecho [data-acao="ficha-avisar"][data-v="${n}"]`).getAttribute("aria-pressed") === "true";
  await clica('#folha [data-acao="ficha-avisar"][data-v="10"]');
  await clica('#folha [data-acao="ficha-avisar-outro"]');
  diz("+ outro abre o campo dos dias", visivel("#e-avisar-dias") && document.activeElement.id === "e-avisar-dias");
  escreve("#e-avisar-dias", "3");
  await clica('#folha [data-acao="ficha-avisar-dias"]');
  const l10 = `10 dias antes: ${dataDoAviso(dia(20) + "T09:00")}`, l3 = `3 dias antes: ${dataDoAviso(dia(27) + "T09:00")}`;
  diz("as linhas mostram quando cada aviso toca", linhas().length === 2 && linhas()[0] === l10 && linhas()[1] === l3, linhas().join(" | "));
  await clica('#folha [data-acao="salvar-item"]');
  diz("Salvar grava os dois avisos, sem mexer no dia", !q("#veu") && String(PV.itens.get("t56-c").avisarAntes) === "10,3" && PV.itens.get("t56-c").dia === dia(30), foto("t56-c"));
  await clica(".ficha .corpo", "Renovar o seguro da Ana");
  diz("reabrindo, os avisos continuam lá", aceso(10) && aceso(3) && !aceso(5) && linhas().join("|") === l10 + "|" + l3, linhas().join(" | "));
  await clica("#folha .fechar");
  // o Hoje com um aviso que ja chegou
  const bloco = () => q('#palco [data-secao="avisos-antecipados"]');
  nova("t56-d", "Entregar o relatório da Bia", { lista: "proximas", dia: dia(5), avisarAntes: [10] });
  await clica('#abas [data-ir="hoje"]');
  await clica('[data-acao="seg"][data-seg="hoje"]');
  diz("o Hoje mostra o bloco Avisos antecipados", !!bloco() && bloco().offsetHeight > 0 && bloco().querySelector("h2").textContent === "Avisos antecipados" &&
    bloco().innerText.includes("Entregar o relatório da Bia") && !!bloco().querySelector('[data-acao="aa-adiar"]') && !!bloco().querySelector('[data-acao="aa-abrir"]'), bloco() && bloco().innerText);
  let como = foto("t56-d");
  await clica(bloco().querySelector('[data-acao="aa-visto"]'));
  diz("Já vi esconde o aviso", !bloco() && !q("#veu"), bloco() && bloco().innerText);
  diz("e a tarefa fica como estava", foto("t56-d") === como, foto("t56-d"));
  nova("t56-e", "Pagar a anuidade da Ana", { lista: "proximas", dia: dia(5), avisarAntes: [10] });
  desenhar(); await pausa(40);
  como = foto("t56-e");
  diz("outra tarefa com aviso chegado traz o bloco de volta", !!bloco() && bloco().innerText.includes("Pagar a anuidade da Ana"));
  await clica(bloco().querySelector('[data-acao="aa-adiar"]'));
  diz("Adiar aviso abre a folha com Amanhã", !!q('#folha [data-acao="aa-adiar-ok"][data-o="amanha"]'));
  await clica('#folha [data-acao="aa-adiar-ok"][data-o="amanha"]');
  diz("Amanhã esconde o aviso", !q("#veu") && !bloco(), bloco() && bloco().innerText);
  diz("guardado como adiado para amanhã às 09:00", [...PV.respostas.values()].some(r => r.resposta === "adiado" && r.ate === dia(1) + "T09:00"));
  diz("e a tarefa continua como estava", foto("t56-e") === como, foto("t56-e"));
}
"""

FLUXO_57 = r"""
async function tudo() {
  const hoje = diaISO(), br = n => diaMais(agora(), n).split("-").reverse().join("/");
  const secao = nome => q(`#palco [data-secao="${nome}"]`), totalDe = nome => secao(nome) && secao(nome).querySelector(".fin-total").textContent;
  const pags = para => [...PV.pagamentos.values()].filter(p => p.para === para);
  const linhaDe = (nome, para) => secao(nome) && [...secao(nome).querySelectorAll(".fin-linha")].find(l => l.querySelector(".fin-para").textContent === para);
  const brinde = () => (q("#brinde") ? q("#brinde").textContent : "");
  async function novo(para, valor, repete) {
    await clica('#palco [data-acao="fin-novo"]');
    escreve("#pag-para", para); escreve("#pag-valor", valor); escreve("#pag-data", hoje);
    if (repete) await clica(`#folha [data-acao="pag-rep"][data-v="${repete}"]`);
    await clica('#folha [data-acao="pag-salvar"]');
  }
  // 1. a aba, vazia
  await clica('#abas [data-ir="financeiro"]');
  diz("a aba Financeiro abre vazia", tem("nada a pagar por aqui.") && !!q('#palco [data-acao="fin-novo"]'));
  diz("as seis abas em 390 px, sem cortar o nome", todos("#abas button > span:not(.conta)").length === 6 && todos("#abas button > span:not(.conta)").every(s => s.scrollWidth <= s.clientWidth));
  // 2. um pagamento para hoje
  await novo("Luz", "120,00");
  diz("Luz aparece em Vencem hoje, com o total", !q("#veu") && !!linhaDe("fin-hoje", "Luz") && totalDe("fin-hoje") === "1 · R$ 120,00", totalDe("fin-hoje"));
  await clica('#abas [data-ir="hoje"]');
  await clica('[data-acao="seg"][data-seg="hoje"]');
  diz("o Hoje mostra o cartão do Financeiro", !!secao("financeiro-hoje") && secao("financeiro-hoje").textContent.includes("1 vence hoje · R$ 120,00"), secao("financeiro-hoje") && secao("financeiro-hoje").textContent);
  // 3. Paguei e Desfazer
  await clica('#abas [data-ir="financeiro"]');
  await clica(linhaDe("fin-hoje", "Luz").querySelector('[data-acao="fin-paguei"]'));
  diz("Paguei marca pago e mostra o brinde", pags("Luz")[0].pagoEm === hoje && !linhaDe("fin-hoje", "Luz") && brinde().includes("Pago: “Luz”."), brinde());
  await clica('#brinde [data-acao="desfazer"]');
  diz("Desfazer devolve para Vencem hoje", !pags("Luz")[0].pagoEm && !!linhaDe("fin-hoje", "Luz"));
  // 4. o de todo mes
  await novo("Aluguel", "1.500,00", "mes");
  const aluguel = () => pags("Aluguel").sort((a, b) => a.ref.localeCompare(b.ref));
  diz("o Aluguel nasceu repetindo todo mês", aluguel().length === 1 && aluguel()[0].rep.tipo === "mes", JSON.stringify(aluguel()));
  /* no fim de semana o vencimento e antecipado e a linha cai em Atrasados: vale a linha, esteja onde estiver */
  await clica(todos("#palco .fin-linha").find(l => l.querySelector(".fin-para").textContent === "Aluguel").querySelector('[data-acao="fin-paguei"]'));
  const proximo = aluguel()[1];
  diz("Paguei cria o do mês que vem, em aberto", aluguel().length === 2 && !!aluguel()[0].pagoEm && !proximo.pagoEm && proximo.ref.slice(0, 7) !== hoje.slice(0, 7), JSON.stringify(aluguel()));
  diz("e ele está em Mais adiante", !!linhaDe("fin-adiante", "Aluguel"), secao("fin-adiante") && secao("fin-adiante").textContent);
  // 5. mais um financeiro
  await clica('#palco [data-acao="fin-gerir"]');
  escreve("#fg-novo", "Empresa");
  await envia("#fg-novo");
  await clica("#folha .fechar");
  const pilulasDoSeletor = todos('#palco .trilho[aria-label="Financeiro"] .pilula').map(b => b.textContent);
  diz("o seletor mostra Todos, Pessoal, Empresa", pilulasDoSeletor.join() === "Todos,Pessoal,Empresa", pilulasDoSeletor.join());
  // 6. importar um CSV (o arquivo nasce na pagina: o campo de arquivo nao le um caminho do disco)
  await clica('#palco [data-acao="fin-importar"]');
  const csv = `Para;Valor;Vencimento\nTelefone;89,90;${br(2)}\nMercado;250,00;${br(3)}\n`, dt = new DataTransfer();
  dt.items.add(new File([csv], "x.csv", { type: "text/csv" }));
  q("#imp-arquivo").files = dt.files;
  q("#imp-arquivo").dispatchEvent(new Event("change", { bubbles: true }));
  /* a leitura do arquivo nao segue o relogio virtual do Edge escondido: espera ela acabar */
  for (let k = 0; k < 400 && folhaAtual.IMP.lendo; k++) await pausa(50);
  diz("a prévia conta as linhas", !!q('#folha [role="status"]') && q('#folha [role="status"]').textContent === "2 para importar · 0 com erro · 0 parecem repetidos",
    q("#folha") && q("#folha").innerText);
  diz("antes de importar nada foi gravado", !pags("Telefone").length && !pags("Mercado").length);
  await clica('#folha [data-acao="fin-imp-importar"]', "Importar 2");
  diz("Importar 2 grava e as linhas aparecem", !q("#veu") && pags("Telefone").length === 1 && pags("Mercado").length === 1 && brinde().includes("2 pagamentos importados.") &&
    !!linhaDe("fin-semana", "Telefone") && !!linhaDe("fin-semana", "Mercado"), brinde());
  // 7 e 8. os Ajustes
  await clica('#topo [data-acao="ajustes"]');
  escreve("#aj-fin-hora", "08:30");
  await clica('#folha [data-acao="aj-fin-hora"]');
  diz("a hora dos pagamentos fica 08:30, com o brinde", PV.cfg.financeiroHora === "08:30" && brinde() === "Os pagamentos tocam às 08:30.", brinde());
  await clica('#folha [data-acao="aj-ia"]');
  diz("desligar a IA grava e avisa", PV.cfg["ia.desligada"] === true && brinde() === "IA desligada: ela não lê nem muda mais nada.", brinde());
}
"""

FLUXO_58 = r"""
async function tudo() {
  const botao = c => q(`#palco .${c} .menu-mais`), visivel = e => !!e && e.offsetWidth > 0;
  const pils = acao => todos(`#palco [data-acao="${acao}"]`), dentro = e => e.getBoundingClientRect().left >= 0 && e.getBoundingClientRect().right <= innerWidth;
  /* a escolhida dentro do pedaco da fileira que aparece */
  const aVista = acao => { const p = q(`#palco [data-acao="${acao}"][aria-pressed="true"]`); if (!p) return false;
    const a = p.closest(".trilho").getBoundingClientRect(), b = p.getBoundingClientRect(); return b.left >= a.left - 1 && b.right <= a.right + 1; };
  for (const [rota, classe, ultima] of [["memoria", "mem-subs", "performance"], ["acoes", "ac-subs", "matriz"], ["planos", "pl-subs", "mapa"]]) {
    const acao = rota + "-sub";
    await clica(`#abas [data-ir="${rota}"]`);
    const antes = pils(acao).length, linha = q(`#palco .${classe} > .trilho`).offsetHeight;
    diz(rota + ": com aba fora da tela aparece o ▾ Mais", visivel(botao(classe)) && q(`#palco .${classe}`).hasAttribute("data-transborda") && botao(classe).textContent === "▾ Mais");
    await clica(botao(classe));
    diz(rota + ": aberto, todas as abas cabem na largura da tela, sem arrastar", pils(acao).length === antes && pils(acao).every(dentro) && q(`#palco .${classe} > .trilho`).offsetHeight > linha,
      pils(acao).filter(p => !dentro(p)).map(p => p.textContent).join());
    diz(rota + ": e o botão vira ▴ Menos", visivel(botao(classe)) && botao(classe).textContent === "▴ Menos" && botao(classe).getAttribute("aria-expanded") === "true");
    if (rota === "memoria") {
      const caixas = pils(acao).map(p => p.getBoundingClientRect()), menos = botao(classe).getBoundingClientRect(), duvida = q(`#palco .${classe} > .ajuda`).getBoundingClientRect();
      const largura = Math.max(...caixas.map(r => r.right)) - Math.min(...caixas.map(r => r.left)), linhas = new Set(caixas.map(r => Math.round(r.top))).size;
      diz("memoria: aberto, as abas usam a largura toda", largura > 300 && linhas <= 3, Math.round(largura) + " px em " + linhas + " linhas");
      diz("memoria: o ▴ Menos e o ? ficam juntos embaixo das abas, à direita", menos.top >= Math.max(...caixas.map(r => r.bottom)) &&
        duvida.top < menos.bottom && duvida.bottom > menos.top && Math.abs(q(`#palco .${classe}`).getBoundingClientRect().right - duvida.right) <= 1,
        [menos.top, Math.max(...caixas.map(r => r.bottom)), duvida.right].map(Math.round).join());
    }
    await clica(`#palco [data-acao="${acao}"][data-v="${ultima}"]`);
    diz(rota + ": escolher fecha o menu numa linha só, com a escolhida à vista", !q(`#palco .${classe}`).hasAttribute("data-aberto") && botao(classe).textContent === "▾ Mais" &&
      q(`#palco .${classe} > .trilho`).offsetHeight === linha && aVista(acao));
  }
  // um redesenho com a pagina rolada para baixo (um dado que chega) nao a puxa de volta para as abas
  await clica('#abas [data-ir="memoria"]'); await clica('#palco .mem-subs .menu-mais'); await clica('#palco [data-acao="memoria-sub"][data-v="registro"]');
  q("#palco").style.paddingBottom = "1500px"; scrollTo(0, 600);
  const rolada = scrollY;
  desenhar(); await pausa(40);
  diz("redesenhar não rola a página na vertical", rolada > 300 && scrollY === rolada && aVista("memoria-sub"), rolada + " -> " + scrollY);
  // tudo cabendo, o botao some (a janela e de 390 px: aqui saem abas, e o resize mede de novo)
  scrollTo(0, 0);
  pils("memoria-sub").slice(2).forEach(p => p.remove());
  dispatchEvent(new Event("resize")); await pausa(40);
  diz("com tudo cabendo, o botão some", !visivel(botao("mem-subs")) && !q("#palco .mem-subs").hasAttribute("data-transborda"));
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
for nome, fluxo in (("4.0", FLUXO_40), ("3.0", FLUXO_30), ("5.4", FLUXO_54), ("5.5", FLUXO_55), ("5.6", FLUXO_56), ("5.7", FLUXO_57), ("5.8", FLUXO_58)):
    linhas = caminhar(nome, fluxo)
    print(f"--- caminho {nome}")
    print("\n".join(linhas))
    total += len(linhas)
    ruins += sum(1 for x in linhas if not x.startswith("ok "))
print(total - ruins, "verificacoes ok de", total)
sys.exit(1 if ruins else 0)
