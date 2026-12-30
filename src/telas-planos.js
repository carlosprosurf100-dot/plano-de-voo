"use strict";
/* telas-planos.js: a aba Planos, com Voos · Destinos · Processos · Hangar (a escolha mora em T.subs.planos), a tela do
   plano e as folhas dela. As regras moram em planos.js e nao mudam; aqui so se desenha, se grava e se responde aos toques.
   Todo texto do usuario passa por esc().

   - Voos: os rascunhos, os voos no ar em cartoes (ceu mini, progresso, a proxima acao aberta) com os que chegam neles
     recuados embaixo (a arvore de convergencia) e os pousados, recolhidos. Destinos: os destinos finais por rota.
     Processos e Hangar sao das Tasks 11 e 10 (telaProcessos, telaHangar): antes de existirem, um vazio. Entrar no Hangar
     (a pilula, ou a aba com ele escolhido: registrarEntrada) pede o arquivo do equilibrio (hgPedirArquivo).
   - A tela do plano: o mapa animado (voo.js), as escalas numa linha do tempo vertical com os passos e as tarefas de cada
     uma e o destino no fim, Mudar ordem, tempestades com o plano B, o diario, de onde veio, onde chega, a vez, pousar
     (com a celebracao grande) e apagar (devolve os itens). Marcar a ultima escala pergunta se ja e para pousar.
   - Uma folha pode ficar aberta enquanto outro aparelho muda os dados: antes de gravar, busca-se o item ou o plano de
     novo (mudarPlano grava numa copia do plano vivo). Botao que grava tem a trava do toque duplo (toqueRepetido).
   Os nomes do 3.0 ficam (ACOES_PLANOS, ACOES_DESTINO, FORMS_PLANOS, abrirPlano, mudarPlano, pousarPlano...); o resto leva pl. */

const PL_SUBS = [["voos", "Voos"], ["destinos", "Destinos"], ["processos", "Processos"], ["hangar", "Hangar"], ["mapa", "Mapa"]];
const plProgAnterior = new Map();  // ate onde o aviao de cada plano ja foi desenhado: ele voa dali ate o progresso novo
let plMapa = null;                 // o mapa ligado ao canvas da tela do plano (voo.js)

registrarAjuda({
  planossubs: ["Planos", "Voos são os planos no ar, com os rascunhos e os que já pousaram. Destinos são as metas grandes de cada rota, com os voos que chegam nelas. Processos acompanham o que depende dos outros. O Hangar mostra tudo o que está aberto, rota por rota. O Mapa mostra tudo pendurado em quem manda em quê, da rota até o passo de cada tarefa."],
  voos: ["Voos no ar", "Cada cartão é um plano em voo: o céu mostra o caminho e o avião no progresso, e embaixo vem a próxima ação aberta. Os planos que chegam nele aparecem logo abaixo, recuados. Toque no cartão para abrir o plano."],
  pousados: ["Pousados", "Os planos que chegaram ao destino. Ficam guardados aqui; dá para abrir e, se precisar, voltar para o ar."],
  pousar: ["Pousar", "Confirma que o plano chegou ao destino. Os passos e as tarefas que sobraram continuam onde estão, e o plano vai para Pousados. Se ele chega em outro plano, aquela escala para de esperar por ele."],
  apagarplano: ["Apagar plano", "Os passos vão para o Lixo, as tarefas continuam nas suas listas e o item de onde o plano nasceu volta para onde estava. Os planos que chegam aqui continuam, separados."],
  voltaraoar: ["Voltar para o ar", "O plano pousou, mas ainda falta alguma coisa? Ele volta a ficar em voo, com as escalas como estavam."],
});

/* ---------- mudar um plano ---------- */
/* Muda um plano a partir da versao mais nova: a copia do assistente, se for ele que esta aberto. */
function mudarPlano(id, fn) {
  const W = assistenteAberto();
  if (W && !W.saiu && W.p.id === id) {
    lerCamposDoAssistente(W);
    fn(W.p);
    gravarAssistente(W);
    redesenharFolha("#nenhum");
    return true;
  }
  const atual = PV.planos.get(id);
  if (!atual) { brinde("Este plano não existe mais."); return false; }
  mudarPlanoDados(id, fn);
  desenhar();
  if (W && !W.saiu) { lerCamposDoAssistente(W); redesenharFolha("#nenhum"); }  // o assistente mostra os planos que chegam
  return true;
}
const planoAberto = () => PV.planos.get(T.planoAberto);
const diaMes = iso => { const [a, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}${Number(a) !== new Date().getFullYear() ? "/" + a.slice(2) : ""}`; };
const textoDaEstimativa = data => `estimativa ${diaMes(data)}${data < diaISO() ? ", já passou" : ""}`;
const situacaoDoPlano = p => (p.estado === "pousou" ? "pousou" : p.estado === "rascunho" ? `rascunho, ${plural(p.escalas.length, "escala", "escalas")}` : `em voo, ${Math.round(progressoDoPlano(p) * 100)}% do caminho`);

/* ---------- planos que chegam em outro ---------- */
/* A linha de um plano que chega. Com paiId, mostra tambem o botao de desligar. */
function linhaDoVoo(q, paiId, escalaId) {
  return `<div class="voo${q.estado === "pousou" ? " pousou" : q.estado === "rascunho" ? " rascunho" : ""}">${ICO.planos}<button type="button" class="abrir" data-acao="voo-abrir" data-id="${esc(q.id)}"><b>${esc(q.destino)}</b><small>${situacaoDoPlano(q)}</small></button>${
    paiId ? `<button type="button" class="bt leve" data-acao="voo-desligar" data-id="${esc(q.id)}" data-de="${esc(paiId)}" data-escala="${esc(escalaId || "")}">Desligar</button>` : ""}</div>`;
}
function criarVoo(planoId, escalaId, nome) {
  const pai = PV.planos.get(planoId);
  /* a rota do pai vai junto, ate o "" de Sem rota: sem ela, o rumo copiado poria o filho em outra rota */
  const q = comoRascunho(novoPlano(Object.assign({ estado: "rascunho", destino: nome }, pai && pai.rota != null ? { rota: pai.rota } : {}, pai && pai.rumo ? { rumo: pai.rumo } : {}, { chega: [{ plano: planoId, escala: escalaId || null }] })));
  Banco.plano(q);
  return q;
}
const ligadoEm = (q, planoId, escalaId) => ondeChega(q).some(o => o.plano.id === planoId && (o.escala ? o.escala.id : null) === (escalaId || null));
const planosParaLigar = (planoId, escalaId) => [...PV.planos.values()]
  .filter(q => q.estado !== "pousou" && !q.final && !formariaCirculo(q.id, planoId) && !ligadoEm(q, planoId, escalaId))
  .sort((a, b) => a.destino.localeCompare(b.destino, "pt-BR"));
/* Confere tudo de novo na hora: os dados podem ter mudado com a folha aberta. */
function ligarPlano(id, planoId, escalaId) {
  const q = PV.planos.get(id), pai = PV.planos.get(planoId);
  const erro = !q || !pai || q.estado === "pousou" ? "Este plano já pousou ou não existe mais."
    : q.final ? "Um destino final não chega em outro plano."
    : escalaId && !escalaValida(pai, escalaId) ? "Esta escala não existe mais."
    : formariaCirculo(id, planoId) ? "Esta ligação formaria um círculo." : "";
  if (erro) { brinde(erro); return false; }
  if (ligadoEm(q, planoId, escalaId)) return true;
  return mudarPlano(id, p => { p.chega = chegadas(p).concat({ plano: planoId, escala: escalaId || null }); });
}
function desligarPlano(id, planoId, escalaId) {
  const pai = PV.planos.get(planoId), q = PV.planos.get(id);
  if (!pai || !q || !ligadoEm(q, planoId, escalaId)) return desenhar();
  mudarPlano(id, p => { p.chega = chegadas(p).filter(c => c.plano !== planoId || escalaValida(pai, c.escala) !== (escalaId || null)); });
  brinde("Ligação desfeita. O plano continua existindo.", () => ligarPlano(id, planoId, escalaId));
}

/* ---------- abrir um plano ---------- */
/* Rascunho continua no assistente (dentro do que estiver aberto); os outros abrem na tela deles, sem folha por cima. */
function abrirPlano(id) {
  const p = PV.planos.get(id), W = assistenteAberto();
  if (!p) { brinde("Este plano não existe mais."); return desenhar(); }
  if (p.estado === "rascunho") {
    if (!W) return abrirAssistente({ planoId: id, tela: T.rota === "planos" ? T.planoAberto : null });
    const volta = [...W.volta, W.p.id], k = volta.indexOf(id);
    return abrirAssistente({ planoId: id, volta: k < 0 ? volta : volta.slice(0, k), tela: W.tela });
  }
  fecharTodasAsFolhas();
  if (typeof procPararGravacao === "function") procPararGravacao();  // o plano cobre a tela do processo que gravava
  T.planoAberto = id;
  T.ordenar = null;
  botoesMudaram();  // a tela inteira troca: o segundo toque cairia num botao do plano
  navegarParaPlano();
}
function navegarParaPlano() { navegar("planos"); }
function plFecharPlano() {
  T.planoAberto = null;
  T.ordenar = null;
  botoesMudaram();
  desenhar();
  if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);
}

/* ---------- mudar a ordem: setas no lugar da estrela, so enquanto o modo esta ligado ---------- */
/* Tambem se arrasta (arrastar.js, zona "ordem:"), mas so dentro da propria lista: a escala nao muda por aqui. */
const ordenando = p => T.ordenar === p.id;
const zonaDaOrdem = (planoId, escalaId) => `ordem:${planoId}:${escalaId || ""}`;
function fichasComSetas(lista, zona) {
  const seta = (i, dir, rotulo, ico, ponta) => `<button type="button" class="bt-icone" data-acao="ordem-mover" data-id="${esc(i.id)}" data-dir="${dir}" aria-label="${rotulo} “${esc(i.titulo)}”"${ponta ? " disabled" : ""}>${ico}</button>`;
  return `<div class="fichas" data-solta="${esc(zona)}">${lista.map((i, k) => `<div class="ordenar" data-arrasta="${esc(i.id)}">${fichaItem(i, { modo: "simples", deslizar: false })}<span class="setas">${
    seta(i, -1, "Subir", ICO.subir, k === 0)}${seta(i, 1, "Descer", ICO.descer, k === lista.length - 1)}</span></div>`).join("")}</div>`;
}
/* So a tarefa aberta desliza: o menu rapido poria data num passo (que nunca tem data), e deslizar uma feita a reabriria. */
const plFichas = lista => `<div class="fichas">${lista.map(i => fichaItem(i, { deslizar: i.lista !== "passo" && !i.feitoEm })).join("")}</div>`;
const listaDoPlano = (p, lista, escalaId) => (ordenando(p) ? fichasComSetas(lista, zonaDaOrdem(p.id, escalaId)) : plFichas(lista));
function botaoMudarOrdem(p) {
  const listas = [...p.escalas.map(e => acoesDoPlano(p.id, e.id)), acoesDoPlano(p.id, null)];
  if (!listas.some(l => l.length >= 2)) return "";
  return `<span class="pl-ordem"><button type="button" class="bt leve" data-acao="mudar-ordem" aria-pressed="${ordenando(p)}">${ordenando(p) ? "Pronto" : "Mudar ordem"}</button>${ajuda("mudarordem")}</span>`;
}
function moverNaOrdem(id, dir) {
  if (toqueRepetido()) return;
  const it = PV.itens.get(id), p = it && PV.planos.get(it.plano);
  if (!p) return;
  const nova = ordemAoMover(acoesDoPlano(p.id, escalaValida(p, it.escala)), id, dir);
  if (nova === null) return;
  const x = copia(it);
  x.ordem = nova;
  Banco.item(x);
  botoesMudaram();
  desenhar();
}
/* Soltou um item arrastado: so na propria lista (a escala nao muda por aqui) e so o item movido e gravado. */
function soltarNaOrdem(zona, id, antesDeId) {
  const it = PV.itens.get(id), p = it && PV.planos.get(it.plano), escala = p ? escalaValida(p, it.escala) : null;
  if (!p || zona !== zonaDaOrdem(p.id, escala)) return desenhar();
  const nova = ordemAoSoltar(acoesDoPlano(p.id, escala), id, antesDeId);
  if (nova === null) return;
  const x = copia(it);
  x.ordem = nova;
  Banco.item(x);
  botoesMudaram();
  desenhar();
}

/* ---------- outro plano antes ---------- */
/* Folha por cima: cria um plano que chega naquele ponto ou liga um que ja existe. volta e tela: para o assistente do
   plano novo. Aberta do assistente, fechar volta para ele (a pilha), conferindo antes se outro aparelho mexeu. */
function abrirOutroPlano(planoId, escalaId, { volta = [], tela = null } = {}) {
  const OP = { planoId, escalaId: escalaId || null, volta, tela, nome: "" };
  botoesMudaram();
  abrirFolha({
    OP,
    guardar() { if (temCampo("#op-nome")) OP.nome = valor("#op-nome"); },
    aoFechar() { conferirAssistente(); },
    desenhar() {
      const pai = PV.planos.get(planoId), escala = pai && pai.escalas.find(e => e.id === escalaId);
      if (!pai) return cabecalhoFolha("Outro plano antes") + vazio("Este plano não existe mais", "Ele foi apagado em outro aparelho.");
      const outros = planosParaLigar(planoId, escalaId);
      return cabecalhoFolha("Outro plano antes", "convergencia") + `<p class="sub">Ele vai chegar em “${esc(escala ? escala.nome : pai.destino)}”.</p>
        <form data-form="op-criar" autocomplete="off" class="col">${campo("O que precisa de um plano próprio?", `<input type="text" id="op-nome" data-foco value="${esc(OP.nome)}" placeholder="Ex.: fornecedor escolhido">`)}
          <div class="rodape"><button class="bt forte" type="submit">Criar o plano</button></div></form>
        <h3 class="rotulo">Ou ligar um que já existe</h3>
        ${outros.length ? `<div class="escolhas">${outros.map(q => `<button type="button" class="escolha" data-acao="op-ligar" data-id="${esc(q.id)}">${ICO.planos}<span><b>${esc(q.destino)}</b><small>${situacaoDoPlano(q)}</small></span></button>`).join("")}</div>`
          : '<p class="sub">Nenhum outro plano pode chegar aqui sem formar um círculo.</p>'}`;
    },
  });
}

/* ---------- apagar ---------- */
/* Os passos vao para o lixo, e o item de origem volta para onde estava (no rascunho, quase sempre ele nem saiu de la;
   mas pode ter saido numa decolagem que o banco recusou). As tarefas ficam nas listas. A ligacao fica no plano que
   chega: os outros planos nao mudam. */
function apagarPlanoInteiro(id) {
  const p = PV.planos.get(id);
  if (!p) return;
  /* o passo que veio de uma lista volta para ela; o resto vai para o lixo */
  for (const i of acoesDoPlano(id)) if (i.lista === "passo") { if (!passoVoltaParaALista(i)) i.lista = "lixo"; Banco.item(i); }
  const origem = p.origem && acharItem(p.origem);
  if (origem && devolverDoPlano(origem, id)) Banco.item(origem);
  Banco.apagarPlano(id);
  if (T.planoAberto === id) { T.planoAberto = null; T.ordenar = null; }
}
function pedirParaApagarPlano(id) {
  const p = PV.planos.get(id);
  if (!p) return;
  const todos = acoesDoPlano(id).filter(i => i.lista === "passo"), daLista = todos.filter(passoDeLista), chegam = planosQueChegam(id).length;
  const passos = todos.length - daLista.length, origem = p.origem && acharItem(p.origem);
  /* o passo que veio de uma lista volta para ela (apagarPlanoInteiro): a pergunta diz para qual */
  const listasDeVolta = [...new Set(daLista.map(i => i.colecao))].map(listaPorId);
  const ondeVoltam = listasDeVolta.length === 1 ? `a lista ${listasDeVolta[0].nome}` : "as listas de onde vieram";
  confirmar(["Apagar este plano de voo?",
    passos ? `${plural(passos, "passo vai", "passos vão")} para o Lixo.` : "",
    daLista.length ? `${plural(daLista.length, "passo volta", "passos voltam")} para ${ondeVoltam}.` : "",
    "As tarefas continuam nas suas listas.",
    origem && origem.plano === id && origem.antes ? `“${origem.titulo}” volta para onde estava.` : "",
    chegam ? `${plural(chegam, "plano que chega aqui continua, separado", "planos que chegam aqui continuam, separados")}.` : "",
  ].filter(Boolean).join(" "), "Apagar plano", () => { apagarPlanoInteiro(id); desenhar(); brinde("Plano apagado."); });
}

/* ---------- a tela do plano ---------- */
/* Nomes de planos numa frase, SEM esc(): quem mostra na tela escapa. */
function nomesDosPlanos(lista) {
  const nomes = lista.slice(0, 3).map(q => `“${q.destino}”`);
  if (lista.length > 3) nomes.push(`mais ${lista.length - 3}`);
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}` : nomes[0] || "";
}
function textoDoQueFalta({ planos, abertos: n, vazio: semNada }) {
  return [semNada ? "Este plano está vazio." : "", planos.length ? `${nomesDosPlanos(planos)} ainda não ${planos.length > 1 ? "pousaram" : "pousou"}.` : "",
    n ? `${plural(n, "passo ou tarefa continua aberto", "passos ou tarefas continuam abertos")}.` : ""].filter(Boolean).join(" ");
}
function blocoOndeChega(p) {
  const onde = ondeChega(p), circulo = onde.filter(o => alcanca(o.plano.id, p.id));
  return onde.map(o => `<button type="button" class="bt leve pl-chega" data-acao="voo-abrir" data-id="${esc(o.plano.id)}">${ICO.voltar}<span>Chega em “${esc(o.escala ? o.escala.nome : o.plano.destino)}”${o.escala ? `, de “${esc(o.plano.destino)}”` : ""}</span></button>`).join("")
    + (circulo.length ? `<div class="aviso"><span><b>Ligação em círculo.</b> Este plano espera por um que espera por ele. Desligue uma das ligações.</span>${ajuda("convergencia")}${
      circulo.map(o => `<button type="button" class="bt" data-acao="voo-desligar" data-id="${esc(p.id)}" data-de="${esc(o.plano.id)}" data-escala="${esc(o.escala ? o.escala.id : "")}">Desligar de “${esc(o.plano.destino)}”</button>`).join("")}</div>` : "");
}
const NOME_DA_LISTA = { entrada: "na Caixa de entrada", proximas: "em Próximas ações", aguardando: "em Aguardando", umdia: "em Um dia", referencia: "em Anotações", passo: "passo de um plano", origem: "guardado aqui", feito: "concluído" };
function blocoDeOndeVeio(p) {
  if (!p.origem) return "";
  const it = acharItem(p.origem);
  if (!it || it.lista === "lixo") return secao("De onde veio", "deondeveio", '<p class="sub">O item original foi apagado ou está no Lixo.</p>');
  const anexos = (it.fotos || []).map(f => ({ caminho: f, tipo: "image/*", nome: "foto" })).concat(it.anexos || []);
  return secao("De onde veio", "deondeveio", `<div class="cartao origem"><button type="button" class="corpo" data-acao="editar" data-id="${esc(it.id)}"><span class="titulo">${esc(it.titulo)}</span>
    <span class="meta"><span class="etq">${NOME_DA_LISTA[it.lista] || esc(it.lista)}</span>${etiquetas(Object.assign({}, it, { plano: null, nota: "", fotos: [], anexos: [] }))}</span></button>
    ${it.nota ? `<p class="nota">${esc(it.nota)}</p>` : ""}${blocoLinks(it)}${blocoAnexos(anexos)}</div>`);
}
const textoEsperando = l => (l.length ? `<p class="sub">Esperando ${esc(nomesDosPlanos(l))}.</p>` : "");
const botaoOutroPlano = (escalaId, rotulo) => `<div class="lt-outro"><button type="button" class="bt leve" data-acao="outro-plano" data-escala="${esc(escalaId || "")}">${ICO.planos}${rotulo}</button>${ajuda("convergencia")}</div>`;
/* Uma escala na linha do tempo: o numero (ou o check) e o botao de concluir; o nome, a estimativa, os planos que chegam,
   os passos e as tarefas dela, a linha do passo novo e Outro plano antes. */
function cartaoDaEscala(p, e, numero) {
  const acoes = acoesDoPlano(p.id, e.id), daVez = p.estado === "em_voo" && trechoDaVez(p) === e, id = esc(e.id), pid = esc(p.id);
  return `<li class="lt-escala${e.feita ? " feita" : daVez ? " vez" : ""}" id="escala-${id}">
    <button type="button" class="lt-num" data-acao="escala-feita" data-plano="${pid}" data-id="${id}" aria-label="${e.feita ? "Reabrir" : "Concluir"} a escala ${numero}">${e.feita ? ICO.check : numero}</button>
    <div class="lt-corpo"><div class="lt-cab"><div class="lt-txt"><span class="lt-nome">${esc(e.nome)}</span><button type="button" class="est" data-acao="escala-editar" data-id="${id}" data-plano="${pid}">${e.data ? esc(textoDaEstimativa(e.data)) : "pôr estimativa (opcional)"}</button></div>
      <span class="lt-lado"><button type="button" class="bt-icone" data-acao="escala-editar" data-id="${id}" data-plano="${pid}" aria-label="Editar a escala">${ICO.lapis}</button><button type="button" class="bt-icone" data-acao="escala-apagar" data-plano="${pid}" data-id="${id}" aria-label="Apagar a escala">${ICO.lixo}</button></span></div>
      ${planosQueChegam(p.id, e.id).map(q => linhaDoVoo(q, p.id, e.id)).join("")}${daVez ? textoEsperando(planosEsperados(p)) : ""}
      ${acoes.length ? listaDoPlano(p, acoes, e.id) : '<p class="sub">Nenhum passo nesta escala ainda.</p>'}
      <form class="rapido" data-form="passo-escala" data-escala="${id}" autocomplete="off"><input type="text" name="t" id="passo-${id}" placeholder="Novo passo desta escala…" aria-label="Novo passo desta escala" enterkeyhint="done"><button class="bt" type="submit">Adicionar</button></form>
      ${botaoOutroPlano(e.id, "Outro plano antes")}</div></li>`;
}
/* O fim da linha do tempo: o destino, os planos que chegam direto nele e Outro plano antes do destino. */
function plNoDoDestino(p) {
  const voando = p.estado === "em_voo";
  return `<li class="lt-destino${p.estado === "pousou" ? " feita" : ""}"><span class="lt-num lt-bandeira" aria-hidden="true">${ICO.bandeira}</span>
    <div class="lt-corpo"><div class="lt-txt"><span class="rotulo">Destino</span><span class="lt-nome">${esc(p.destino)}</span></div>
      ${planosQueChegam(p.id, null).map(q => linhaDoVoo(q, p.id, null)).join("")}${voando && !trechoDaVez(p) ? textoEsperando(planosEsperados(p)) : ""}
      ${botaoOutroPlano(null, "Outro plano antes do destino")}</div></li>`;
}
function plLinhaDoTempo(p) {
  return (p.escalas.length ? "" : '<p class="sub">Sem escalas ainda. Adicione a primeira etapa abaixo; um plano também pode ser feito só de outros planos.</p>')
    + `<ol class="linha-tempo">${p.escalas.map((e, k) => cartaoDaEscala(p, e, k + 1)).join("")}${plNoDoDestino(p)}</ol>`;
}
/* o destino final so convida a pousar quando algum voo chega nele e todos ja pousaram */
const plPodePousar = p => p.estado === "em_voo" && !trechoDaVez(p) && (!p.final || (planosQueChegam(p.id).length > 0 && planosEsperados(p).length === 0));
function plFaixaDaVez(p) {
  const v = vezPendente(p);
  if (!v) return "";
  return `<div class="aviso pl-vez"><span>Chegou a vez de “${esc(v.nome)}”: ${plural(v.passos.length, "passo pode virar tarefa", "passos podem virar tarefa")}.</span>
    <span class="av-botoes">${ajuda("vez")}<button type="button" class="bt forte" data-acao="vez-abrir" data-id="${esc(p.id)}">Escolher</button><button type="button" class="bt" data-acao="vez-depois" data-id="${esc(p.id)}">Agora não</button></span></div>`;
}
function plTempestades(p) {
  const linhas = p.tempestades.map(s => {
    const e = p.escalas.find(x => x.id === s.escala), id = esc(s.id);
    return `<div class="tempestade${s.resolvida ? " passou" : ""}"><span class="ico">${s.resolvida ? ICO.sol : ICO.nuvem}</span>
      <span class="txt"><b>${esc(s.nome)}</b>${e ? `<small>antes de: ${esc(e.nome)}</small>` : ""}${s.planoB ? `<small>Desvio: ${esc(s.planoB)}</small>` : ""}</span>
      <span class="lado"><button type="button" class="bt leve" data-acao="tempestade-passou" data-id="${id}">${s.resolvida ? "Voltou" : "Passou"}</button><button type="button" class="bt-icone" data-acao="tempestade-apagar" data-id="${id}" aria-label="Apagar o risco “${esc(s.nome)}”">${ICO.lixo}</button></span></div>`;
  }).join("");
  return `<div class="fichas">${linhas || vazio("Céu limpo", "Nenhum risco anotado. O que pode dar errado no caminho?")}</div><div><button type="button" class="bt" data-acao="nova-tempestade">${ICO.nuvem}Anotar um risco</button></div>`;
}
function plDiario(p) {
  const linhas = (p.diario || []).slice().reverse().map(d => `<li><span class="quando">${esc(new Date(d.t).toLocaleDateString("pt-BR"))}</span><span>${esc(d.texto).replace(/\n/g, "<br>")}</span></li>`).join("");
  return `<form data-form="diario" class="col pl-diario" autocomplete="off">${campo("Nova anotação", '<textarea id="diario-t" name="t" rows="2" placeholder="Decisão, link, anotação…"></textarea>')}
    <div><button class="bt" type="submit">Anotar</button></div></form>${linhas ? `<ul class="diario">${linhas}</ul>` : ""}`;
}
function telaPlano(p) {
  const n = p.escalas.length, feitas = p.escalas.filter(e => e.feita).length, prox = trechoDaVez(p), voando = p.estado === "em_voo";
  const pct = Math.round(progressoDoPlano(p) * 100), milhas = milhasVoadasDoPlano(p), passou = voando && p.data && p.data < diaISO(), soltos = acoesDoPlano(p.id, null);
  plLigarMapaDepois();
  const placa = p.estado === "pousou" ? "POUSO CONFIRMADO" : `${pct}% DO CAMINHO${milhas > 0 ? ` · ${milhas} MILHAS VOADAS` : ""}${passou ? " · ESTIMATIVA PASSOU" : ""}`;
  const proxima = prox ? "PRÓXIMA ESCALA: " + esc(prox.nome.toUpperCase().slice(0, 34)) : n ? "TODAS AS ESCALAS FEITAS" : "SEM ESCALAS";
  return [
    `<header class="pl-cab"><div class="pl-cab-linha"><button type="button" class="bt leve" data-acao="fechar-plano">${ICO.voltar}Planos</button>
      <span class="av-botoes"><button type="button" class="bt" data-acao="plano-ver-no-mapa">${ICO.planos}Ver no mapa</button><button type="button" class="bt" data-acao="editar-plano">${ICO.lapis}Editar</button>${Cap.amostra ? `<button type="button" class="bt ceu" data-acao="copiloto">Copiloto</button>${ajuda("copiloto")}` : ""}</span></div>
      <div class="pl-titulo"><h2 class="pl-destino">${esc(p.destino)}</h2>${ajuda("planos")}</div>${p.final || p.estado === "pousou" ? `<span class="meta">${p.final ? '<span class="etq mag">destino final</span>' : ""}${p.estado === "pousou" ? '<span class="etq ver">pousou</span>' : ""}</span>` : ""}
      ${p.porque ? `<p class="sub">Porque: ${esc(p.porque)}</p>` : ""}${blocoOndeChega(p)}</header>`,
    blocoDeOndeVeio(p),
    `<div class="mapa"><div class="ceu"><canvas id="mapa" role="img" aria-label="Mapa do plano: ${pct}% do caminho, ${feitas} de ${n} escalas"></canvas></div>
      <p class="placa">${placa}<br>${proxima}${p.data ? "<br>POUSO ESTIMADO: " + esc(diaMes(p.data)) : ""}${milhas > 0 && p.estado !== "pousou" ? " " + ajuda("milhasvoadas") : ""}</p></div>`,
    plPodePousar(p) ? `<div class="aviso pl-pousar"><span>${n ? "Todas as escalas concluídas. Pista liberada." : "Nenhuma escala por concluir. Dá para pousar quando quiser."}</span>
      <span class="av-botoes">${ajuda("pousar")}<button type="button" class="bt forte" data-acao="pousar" data-id="${esc(p.id)}">Pousar</button></span></div>` : "",
    plFaixaDaVez(p),
    secao("Escalas", "escalas", plLinhaDoTempo(p) + linhaRapida("escala", "Nova escala (etapa)…"), botaoMudarOrdem(p)),
    soltos.length ? secao("Sem escala", "semescala", listaDoPlano(p, soltos, null)) : "",
    secao("Tempestades", "tempestades", plTempestades(p)),
    secao("Diário de bordo", "diario", plDiario(p)),
    `<div class="pl-fim">${p.estado === "pousou" ? `<button type="button" class="bt" data-acao="decolar-de-novo">Voltar para o ar</button>${ajuda("voltaraoar")}` : ""}
      <button type="button" class="bt perigo" data-acao="apagar-plano">${ICO.lixo}Apagar plano</button>${ajuda("apagarplano")}</div>`,
  ].filter(Boolean).join("\n");
}

/* ---------- o mapa ---------- */
/* Depois do desenho da pagina (o canvas ja esta no lugar) o mapa liga; o de antes para. Sem canvas de verdade, nada. */
function plLigarMapaDepois() {
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(plLigarMapa);
  else setTimeout(plLigarMapa, 0);
}
/* Cada desenho da tela troca o canvas, e o mapa e ligado de novo. O aviao parte de onde o mapa anterior o deixou (no meio
   do voo, se ainda voava): assim o voo da "Escala concluida" segue inteiro mesmo com dois desenhos seguidos (concluir
   desenha, o banco confirma e desenha de novo). Sem mapa anterior deste plano, parte do progresso ja mostrado
   (plProgAnterior): o avanco feito fora da tela do plano voa uma vez, quando ele abre o plano. */
function plLigarMapa() {
  const antes = plMapa && typeof plMapa.posicao === "function" ? plMapa.posicao() : null;
  if (plMapa) { plMapa.parar(); plMapa = null; }
  const tela = document.getElementById("mapa"), p = T.rota === "planos" && T.planoAberto ? PV.planos.get(T.planoAberto) : null;
  if (!tela || typeof tela.getContext !== "function" || !p || p.estado === "rascunho") return;
  const irParaEscala = id => { const el = document.getElementById("escala-" + id); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const de = antes && antes.plano === p.id && typeof antes.pos === "number" ? antes.pos : plProgAnterior.has(p.id) ? plProgAnterior.get(p.id) : 0;
  plMapa = ligarMapa(tela, irParaEscala, abrirPlano);
  plMapa.atualizar(p, de);
  plProgAnterior.set(p.id, progressoDoPlano(p));
}

/* ---------- escalas e pouso ---------- */
function abrirEscala(planoId, escalaId) {
  const p = PV.planos.get(planoId), e = p && p.escalas.find(x => x.id === escalaId);
  if (!e) { brinde("Esta escala não existe mais."); return desenhar(); }
  const ES = { planoId, escalaId, nome: e.nome, data: e.data || "" }, campos = { nome: ES.nome, data: ES.data };  // ES: como estava ao abrir
  botoesMudaram();
  abrirFolha({ ES, classe: "pequena",
    guardar() { if (temCampo("#es-nome")) { campos.nome = valor("#es-nome"); campos.data = valor("#es-data"); } },
    desenhar: () => cabecalhoFolha("Editar a escala", "escalas") + `<form data-form="escala-salvar" autocomplete="off" class="col">
      ${campo("Nome", `<input type="text" id="es-nome" value="${esc(campos.nome)}">`)}
      ${campo("Estimativa (opcional, não toca)", `<input type="date" id="es-data" value="${esc(campos.data)}">`, "estimativa")}
      ${rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">Salvar</button>')}</form>` });
}
/* Grava so o que ele mudou na folha, no plano vivo. */
function salvarEscala() {
  const ES = folhaAtual && folhaAtual.ES;
  if (!ES) return;
  const nome = valor("#es-nome").trim(), data = valor("#es-data"), p = PV.planos.get(ES.planoId);
  fecharFolha();
  if (!p || !p.escalas.some(e => e.id === ES.escalaId)) return brinde("Esta escala não existe mais.");
  if ((!nome || nome === ES.nome) && data === ES.data) return;
  mudarPlano(ES.planoId, x => {
    const e = x.escalas.find(y => y.id === ES.escalaId);
    if (nome && nome !== ES.nome) e.nome = nome;
    if (data !== ES.data) { if (data) e.data = data; else delete e.data; }
  });
}
/* Se falta algo, pergunta. Confirmar muda so o plano: passos e tarefas ficam como estao. */
function seNadaFaltar(falta, pergunta, rotulo, fazer) {
  const texto = textoDoQueFalta(falta);
  if (texto) confirmar(`${texto} ${pergunta}`, rotulo, fazer); else fazer();
}
/* Concluir celebra (nivel 3) depois de gravar. A ultima escala pergunta se ja e para pousar, dizendo o que falta. */
function concluirEscala(planoId, escalaId) {
  const p = PV.planos.get(planoId), e = p && p.escalas.find(x => x.id === escalaId);
  if (!e) { brinde("Esta escala não existe mais."); return desenhar(); }
  const marcar = feita => mudarPlano(planoId, x => { const y = x.escalas.find(z => z.id === escalaId); if (y) y.feita = feita; });
  botoesMudaram();
  if (e.feita) {  // reabrir: os passos dela voltam a chamar
    marcar(false);
    soltarDepoisDaEscala(planoId, escalaId);
    return desenhar();
  }
  return seNadaFaltar(faltaNaEscala(p, escalaId), "Concluir a escala mesmo assim?", "Concluir", () => {
    if (!marcar(true)) return;
    celebrar(NIVEIS.escala);
    const agora = PV.planos.get(planoId);
    if (agora && trechoDaVez(agora)) { brinde("Escala concluída. O avião avançou."); return abrirVezSePendente([planoId]); }
    if (agora && plPodePousar(agora)) return confirmar(["Última escala feita.", textoDoQueFalta(faltaNoPlano(agora)), "Pousar?"].filter(Boolean).join(" "), "Pousar", () => pousarAgora(planoId));
    brinde("Última escala feita. Pista de pouso à vista.");
  });
}
function pousarPlano(id) {
  const p = PV.planos.get(id);
  if (!p || p.estado !== "em_voo" || trechoDaVez(p)) return desenhar();
  return seNadaFaltar(faltaNoPlano(p), "Pousar mesmo assim?", "Pousar", () => pousarAgora(id));
}
/* Grava o pouso; so depois celebra (nivel 5, POUSOU) e da um brinde so. O plano onde ele chega pode ter a vez agora. */
function pousarAgora(id) {
  const p = PV.planos.get(id);
  if (!p || p.estado !== "em_voo") return desenhar();
  if (!mudarPlano(id, x => { x.estado = "pousou"; x.diario = (x.diario || []).concat({ t: agora(), texto: "Pouso confirmado." }); })) return;
  celebrar(NIVEIS.plano, { texto: "POUSOU", carimbo: true });
  const onde = ondeChega(p).filter(o => o.plano.estado === "em_voo"), o = onde[0];
  const faltam = o ? planosQueChegam(o.plano.id, o.escala ? o.escala.id : null).filter(q => q.estado !== "pousou") : [];
  const nome = o && (o.escala ? o.escala.nome : o.plano.destino);
  brinde(!o ? "Pouso confirmado. Parabéns pelo voo." : faltam.length ? `Pousou. “${nome}” ainda espera ${nomesDosPlanos(faltam)}.` : `Pousou. “${nome}” não espera mais nenhum plano.`);
  abrirVezSePendente(onde.map(x => x.plano.id));
}

/* ---------- chegou a vez da escala ---------- */
/* Folha "viva": so tem botoes (nenhum campo), entao se redesenha quando os dados mudam. Virar tarefa e a ficha abrem
   por cima dela (a pilha) e, ao fechar, ela volta com um passo a menos. */
const passosDaVez = p => (p && p.estado === "em_voo" ? passosAbertos(p.id, idDoTrecho(p)) : []);
function abrirVez(id) {
  botoesMudaram();
  abrirFolha({
    V: { id }, viva: true,
    desenhar() {
      const p = PV.planos.get(id), passos = passosDaVez(p), e = p && trechoDaVez(p);
      if (!passos.length) return cabecalhoFolha("Chegou a vez", "vez") + vazio("Nenhum passo para decidir", "Os passos desta parte já foram decididos.") +
        rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>');
      return cabecalhoFolha(`Chegou a vez de “${esc(e ? e.nome : p.destino)}”`, "vez") + `<p class="sub">Plano: ${esc(p.destino)}. Quais passos viram tarefa agora?</p>${fichas(passos)}` +
        `<div class="rodape entre"><button type="button" class="bt" data-acao="vez-depois" data-id="${esc(id)}">Agora não</button><button type="button" class="bt forte" data-acao="vez-todas">Virar todas, sem data</button></div>`;
    },
  });
}
/* Abre no maximo uma, de preferencia a do plano que esta na tela. As outras ficam em Hoje. */
function abrirVezSePendente(planoIds) {
  const pendentes = planoIds.filter(id => PV.planos.has(id) && vezPendente(PV.planos.get(id)));
  if (pendentes.length) abrirVez(pendentes.includes(T.planoAberto) ? T.planoAberto : pendentes[0]);
}
function adiarPassos(planoId) {
  for (const i of passosDaVez(PV.planos.get(planoId))) if (!i.depois) { const x = copia(i); x.depois = true; Banco.item(x); }
  botoesMudaram();
  if (folhaAtual && folhaAtual.V) fecharFolha(); else desenhar();
  brinde("Os passos continuam no plano e aparecem na revisão semanal. Um passo novo volta a chamar.");
}
function virarTodas() {
  const V = folhaAtual && folhaAtual.V;
  if (!V) return;
  const ids = [];
  for (const i of passosDaVez(PV.planos.get(V.id))) if (!virarTarefa(i, { modo: "sem" })) { Banco.item(i); ids.push(i.id); }
  botoesMudaram();
  fecharFolha();
  if (ids.length) brinde(`${plural(ids.length, "passo virou tarefa", "passos viraram tarefas")}, sem data.`, () => {
    for (const x of ids.map(acharItem)) if (x && x.lista === "proximas" && !x.feitoEm) { voltarAPasso(x); Banco.item(x); }
  });
}

/* ---------- as listas: Voos e Destinos ---------- */
/* A proxima acao aberta do plano: no trecho da vez, a tarefa antes do passo; sem nada ali, a primeira aberta do plano. */
function plProximaAcao(p) {
  const abertas = l => l.filter(i => !i.feitoEm), vez = abertas(acoesDoPlano(p.id, idDoTrecho(p))), todas = abertas(acoesDoPlano(p.id));
  return vez.find(i => i.lista !== "passo") || vez[0] || todas.find(i => i.lista !== "passo") || todas[0] || null;
}
function cartaoPlano(p) {
  const n = p.escalas.length, feitas = p.escalas.filter(e => e.feita).length, prog = progressoDoPlano(p), prox = p.estado === "em_voo" ? plProximaAcao(p) : null;
  const finais = ondeChega(p).filter(o => o.plano.final && o.plano.estado === "em_voo").map(o => `<span class="etq mag">chega em “${esc(o.plano.destino)}”</span>`).join("");
  return `<button type="button" class="plano-cartao" data-acao="abrir-plano" data-id="${esc(p.id)}"><span class="ceu-mini">${miniRota(p)}</span>
    <span class="pl-dados"><span class="pl-nome">${esc(p.destino)}</span>
      <span class="meta"><span class="etq">${feitas}/${plural(n, "escala", "escalas")}</span>${p.data ? `<span class="etq">pouso estimado ${esc(diaMes(p.data))}</span>` : ""}${p.estado === "pousou" ? '<span class="etq ver">pousou</span>' : ""}${finais}</span>
      ${prox ? `<span class="pl-prox"><span class="rotulo">Próxima ação</span>${esc(prox.titulo)}</span>` : ""}</span>
    <span class="pl-pct">${anel(prog, 40)}<span class="mono">${Math.round(prog * 100)}%</span></span></button>`;
}
/* Os planos em voo que chegam em p, em todos os niveis, recuados. `caminho` segura os circulos. */
function linhasRecuadas(p, caminho = [p.id]) {
  return planosQueChegam(p.id).filter(q => q.estado === "em_voo" && !caminho.includes(q.id))
    .map(q => `<div class="recuo" style="--nivel:${Math.min(caminho.length, 4)}">${linhaDoVoo(q)}</div>${linhasRecuadas(q, [...caminho, q.id])}`).join("");
}
function linhaDoRascunho(p) {
  const onde = ondeChega(p).map(o => `“${o.escala ? o.escala.nome : o.plano.destino}”`).join(" e ");
  return `<div class="linha-voo rascunho"><span class="lv-txt"><b>${esc(p.destino || "Sem destino")}</b><small>${plural(p.escalas.length, "escala", "escalas")}${onde ? `. Chega em ${esc(onde)}` : ""}</small></span>
    <span class="av-botoes"><button type="button" class="bt forte" data-acao="voo-abrir" data-id="${esc(p.id)}">Continuar</button><button type="button" class="bt perigo" data-acao="rascunho-apagar" data-id="${esc(p.id)}">Apagar</button></span></div>`;
}
const TEXTO_APAGAR_RASCUNHO = "Apagar este rascunho? Os passos dele vão para o Lixo. O item de origem e os planos que chegam nele continuam.";
/* Os voos de cima: em voo, fora os destinos finais, e sem chegar em outro voo (o que chega num destino final fica
   aqui, ja que o destino mora em Destinos). Num circulo, um deles entra, para nenhum sumir. */
function plVoosDeCima() {
  const voando = planosVivos().filter(p => !p.final), vistos = new Set();
  const marcar = p => { if (vistos.has(p.id)) return; vistos.add(p.id); planosQueChegam(p.id).filter(q => q.estado === "em_voo" && !q.final).forEach(marcar); };
  const saida = voando.filter(p => !ondeChega(p).some(o => o.plano.estado === "em_voo" && !o.plano.final));
  saida.forEach(marcar);
  for (const p of voando) if (!vistos.has(p.id)) { saida.push(p); marcar(p); }
  return saida;
}
const plGrupo = p => `<div class="grupo-plano">${cartaoPlano(p)}${linhasRecuadas(p)}</div>`;
function listaEmVoo() {
  const porData = (a, b) => b.mudado - a.mudado, todos = [...PV.planos.values()];
  const rascunhos = todos.filter(p => p.estado === "rascunho").sort(porData), pousados = todos.filter(p => p.estado === "pousou").sort(porData), deCima = plVoosDeCima();
  return `<div class="pl-novo"><button type="button" class="bt forte" data-acao="novo-plano">${ICO.planos}Novo plano</button>${ajuda("tras")}</div>`
    + (rascunhos.length ? secao("Rascunhos", "rascunho", `<div class="fichas">${rascunhos.map(linhaDoRascunho).join("")}</div>`) : "")
    + (deCima.length ? secao("No ar", "voos", `<div class="cartoes">${deCima.map(plGrupo).join("")}</div>`)
      : vazio("Nenhum voo no ar", "Tem um desejo que pede mais de um passo? Monte o plano de trás para frente."))
    + (pousados.length ? secaoRecolhivel("pl-pousados", `Pousados <span class="conta">${pousados.length}</span>`, `<div class="cartoes">${pousados.map(cartaoPlano).join("")}</div>`, false, "pousados") : "");
}
/* Os destinos finais em voo, uma rota de cada vez (a que foi apagada vale como "Sem rota"), com os voos recuados. */
function listaDeDestinos() {
  const finais = planosVivos().filter(p => p.final), nomes = [...rotas().map(r => [r.id, r.nome]), [null, "Sem rota"]];
  const grupos = nomes.map(([id, nome]) => [nome, finais.filter(p => rotaDoPlano(p) === id)]).filter(([, l]) => l.length)
    .map(([nome, l]) => `<h3 class="rotulo">${esc(nome)}</h3><div class="cartoes">${l.map(plGrupo).join("")}</div>`).join("");
  const novo = `<button type="button" class="bt forte" data-acao="novo-destino-final">${ICO.planos}Novo destino final</button>`;
  return `<div class="pl-novo">${novo}${ajuda("destinofinal")}</div>`
    + (grupos ? secao("Destinos finais", "destinofinal", grupos) : vazio("Nenhum destino final", "Uma meta grande de uma rota da vida, como “loja própria vendendo sozinha”. Os voos chegam nela."));
}
const plSubAtual = () => (PL_SUBS.some(([v]) => v === T.subs.planos) ? T.subs.planos : "voos");
function telaPlanos() {
  const aberto = PV.planos.get(T.planoAberto);
  if (aberto && aberto.estado !== "rascunho") return telaPlano(aberto);
  const processo = T.processoAberto && typeof procTela === "function" ? PV.processos.get(T.processoAberto) : null;
  if (processo) return procTela(processo);  // a tela do processo (telas-processos.js), no lugar da lista, como a do plano
  const sub = plSubAtual(), emObras = nome => vazio(nome, "Esta parte da cabine ainda está sendo montada.");
  const corpo = sub === "destinos" ? listaDeDestinos()
    : sub === "processos" ? (typeof telaProcessos === "function" ? telaProcessos() : emObras("Processos"))
    : sub === "hangar" ? (typeof telaHangar === "function" ? telaHangar() : emObras("Hangar"))
    : sub === "mapa" ? telaMapa()
    : listaEmVoo();
  return `${menuDeAbas("planos", PL_SUBS, sub, "planos-sub", "planossubs", "Partes dos planos")}\n${corpo}`;
}

/* ---------- novo destino final ---------- */
function abrirDestinoFinal() {
  const DF = { rota: "", destino: "", porque: "", data: "" };
  botoesMudaram();
  abrirFolha({
    DF,
    guardar() { if (temCampo("#df-destino")) lerDestinoFinal(DF); },
    desenhar() {
      const pil = (v, rot, on) => `<button type="button" class="pilula" data-acao="df-rota" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
      return cabecalhoFolha("Novo destino final", "destinofinal")
        + campo("O que é chegar lá?", `<input type="text" id="df-destino" data-foco value="${esc(DF.destino)}" placeholder="Ex.: loja própria vendendo sozinha">`)
        + campo("Por que isso importa?", `<input type="text" id="df-porque" value="${esc(DF.porque)}" placeholder="O motivo é o combustível">`)
        + campo("Rota", `<div class="trilho" role="group" aria-label="Rota">${pil("", "Sem rota", !rotaPorId(DF.rota)) + rotas().map(r => pil(r.id, r.nome, DF.rota === r.id)).join("")}</div>`, "rota")
        + campo("Pouso estimado (opcional)", `<input type="date" id="df-data" value="${esc(DF.data)}">`, "estimativa")
        + rodape('<button type="button" class="bt" data-acao="df-perguntas">Responder perguntas</button><button type="button" class="bt forte" data-acao="df-criar">Criar</button>');
    },
  });
}
/* O que ele escreveu na folha passa para DF antes de qualquer redesenho. */
function lerDestinoFinal(DF) {
  DF.destino = valor("#df-destino"); DF.porque = valor("#df-porque"); DF.data = valor("#df-data");
  return DF;
}

/* ---------- tempestade e editar o plano ---------- */
function abrirTempestade(p) {
  const TS = { planoId: p.id, nome: "", escala: (p.escalas.find(e => !e.feita) || p.escalas[0] || {}).id || "", planoB: "" };
  botoesMudaram();
  abrirFolha({
    TS,
    guardar() { if (temCampo("#s-nome")) { TS.nome = valor("#s-nome"); TS.escala = valor("#s-escala"); TS.planoB = valor("#s-b"); } },
    desenhar() {
      const x = PV.planos.get(TS.planoId) || p;
      const opcoes = x.escalas.map(e => `<option value="${esc(e.id)}"${e.id === TS.escala ? " selected" : ""}>${esc(e.nome.slice(0, 50))}</option>`).join("") || '<option value="">(plano sem escalas)</option>';
      return cabecalhoFolha("Anotar um risco", "tempestades")
        + campo("O que pode atrapalhar?", `<input type="text" id="s-nome" data-foco value="${esc(TS.nome)}">`)
        + campo("Antes de qual escala?", `<select id="s-escala">${opcoes}</select>`)
        + campo("O desvio: se acontecer, eu…", `<input type="text" id="s-b" value="${esc(TS.planoB)}">`)
        + rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt forte" data-acao="tempestade-salvar">Anotar</button>');
    },
  });
}
/* A rota do plano em pilulas, como no assistente. O rumo antigo fica guardado e so aparece como dica, quando o plano
   nao tem rota e o rumo nao casa com nenhuma. Salvar grava so o que mudou na folha. */
function abrirEdicaoDoPlano(p) {
  const rota = rotaPorId(p.rota) ? p.rota : (p.rota !== "" && rotaDoRumo(p.rumo)) || "";
  const semRota = p.rota == null || (p.rota !== "" && !rotaPorId(p.rota));
  const ao = { destino: p.destino, porque: p.porque || "", data: p.data || "" };
  const PE = { id: p.id, rota, rotaAoAbrir: rota, dica: semRota && p.rumo && !rotaDoRumo(p.rumo) ? p.rumo : "", ao, campos: Object.assign({}, ao) };
  botoesMudaram();
  abrirFolha({
    PE,
    guardar() { if (temCampo("#p-destino")) lerEdicaoDoPlano(PE); },
    desenhar() {
      const pil = (v, rot, on) => `<button type="button" class="pilula" data-acao="plano-rota" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
      return cabecalhoFolha("Editar plano", "planos")
        + campo("Destino", `<input type="text" id="p-destino" value="${esc(PE.campos.destino)}">`)
        + campo("Por que importa", `<input type="text" id="p-porque" value="${esc(PE.campos.porque)}">`)
        + campo("Pouso estimado (opcional)", `<input type="date" id="p-data" value="${esc(PE.campos.data)}">`, "estimativa")
        + campo("Rota", `<div class="trilho" role="group" aria-label="Rota">${pil("", "Sem rota", !rotaPorId(PE.rota)) + rotas().map(r => pil(r.id, r.nome, PE.rota === r.id)).join("")}</div>` +
          (PE.dica && !rotaPorId(PE.rota) ? `<p class="sub">Rumo antigo: “${esc(PE.dica)}”</p>` : ""), "rota")
        + rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt forte" data-acao="plano-salvar">Salvar</button>');
    },
  });
}
/* O que ele escreveu passa para PE antes de qualquer redesenho. */
function lerEdicaoDoPlano(PE) {
  PE.campos = { destino: valor("#p-destino"), porque: valor("#p-porque"), data: valor("#p-data") };
  return PE;
}
function salvarEdicaoDoPlano() {
  const PE = folhaAtual && folhaAtual.PE;
  if (!PE) return;
  const { destino, porque, data } = lerEdicaoDoPlano(PE).campos, mudou = {};
  if (destino.trim() && destino.trim() !== PE.ao.destino) mudou.destino = destino.trim();
  if (porque.trim() !== PE.ao.porque) mudou.porque = porque.trim();
  if (data !== PE.ao.data) mudou.data = data || null;
  if (PE.rota !== PE.rotaAoAbrir) mudou.rota = PE.rota;  // "" = ele escolheu Sem rota; o rumo nunca e gravado aqui
  fecharFolha();
  if (Object.keys(mudou).length) mudarPlano(PE.id, x => Object.assign(x, mudou));
}

/* ---------- os toques ---------- */
/* o texto da linha rapida: le e limpa o campo do proprio formulario */
function plLerLinha(form) {
  const el = form && form.querySelector ? form.querySelector('[name="t"]') : null, t = el ? String(el.value || "").trim() : "";
  if (el && t) el.value = "";
  return t;
}
const ACOES_PLANOS = {
  "planos-sub"(d) {
    if (toqueRepetido()) return;
    fecharMenuDeAbas("planos");
    T.subs.planos = PL_SUBS.some(([v]) => v === d.v) ? d.v : "voos"; T.planoAberto = null; T.processoAberto = null; T.ordenar = null;
    if (typeof procPararGravacao === "function") procPararGravacao();  // telas-processos.js: a gravacao nao segue sem a tela do processo
    if (T.subs.planos === "hangar" && typeof hgPedirArquivo === "function") hgPedirArquivo();  // o arquivo do equilibrio: ao entrar, nunca ao desenhar
    desenhar();
  },
  "abrir-plano"(d) { if (!toqueRepetido()) abrirPlano(d.id); },
  "fechar-plano"() { plFecharPlano(); },
  "editar-plano"() { const p = planoAberto(); if (p && !toqueRepetido()) abrirEdicaoDoPlano(p); },
  "plano-salvar"() { if (!toqueRepetido()) salvarEdicaoDoPlano(); },
  copiloto() { const p = planoAberto(); if (!p || toqueRepetido()) return; if (!Cap.amostra) return brinde("O copiloto só funciona com a página aberta dentro do Claude."); abrirCopiloto(p); },
  "copiloto-aceitar"() {
    const S = folhaAtual && folhaAtual.S, id = S && S.planoId;
    if (!S || !S.sug || toqueRepetido()) return;
    fecharFolha();
    if (mudarPlano(id, p => {
      S.sug.escalas.forEach((n, k) => { if (S.marca["e" + k]) p.escalas.push({ id: novoId(), nome: n, feita: false }); });
      S.sug.tempestades.forEach((s, k) => { if (S.marca["t" + k]) p.tempestades.push({ id: novoId(), nome: s.nome, planoB: s.planoB, escala: (p.escalas[p.escalas.length - 1] || {}).id || null, resolvida: false }); });
    })) brinde("Sugestões adicionadas ao plano.");
  },
  "nova-tempestade"() { const p = planoAberto(); if (p && !toqueRepetido()) abrirTempestade(p); },
  "tempestade-salvar"() {
    const TS = folhaAtual && folhaAtual.TS;
    if (!TS || toqueRepetido()) return;
    folhaAtual.guardar();
    const nome = TS.nome.trim();
    if (!nome) return brinde("Dê um nome ao risco.");
    fecharFolha();
    mudarPlano(TS.planoId, p => { p.tempestades.push({ id: novoId(), nome, escala: escalaValida(p, TS.escala), planoB: TS.planoB.trim(), resolvida: false }); });
  },
  "tempestade-passou"(d) {
    const p = planoAberto(), s = p && p.tempestades.find(x => x.id === d.id);
    if (!s || toqueRepetido()) return;
    const passou = !s.resolvida;
    botoesMudaram();
    if (mudarPlano(p.id, x => { const y = x.tempestades.find(z => z.id === d.id); if (y) y.resolvida = passou; }) && passou) brinde("Tempestade ficou para trás.");
  },
  "tempestade-apagar"(d) {
    const p = planoAberto(), k = p ? p.tempestades.findIndex(x => x.id === d.id) : -1;
    if (k < 0 || toqueRepetido()) return;
    const s = p.tempestades[k];
    botoesMudaram();
    if (mudarPlano(p.id, x => { x.tempestades = x.tempestades.filter(y => y.id !== d.id); }))
      brinde("Risco apagado.", () => mudarPlano(p.id, x => { if (!x.tempestades.some(y => y.id === s.id)) x.tempestades.splice(Math.min(k, x.tempestades.length), 0, s); }));
  },
  "decolar-de-novo"() {
    const p = planoAberto();
    if (!p || p.estado !== "pousou" || toqueRepetido()) return;
    botoesMudaram();
    if (mudarPlano(p.id, x => { x.estado = "em_voo"; x.diario = (x.diario || []).concat({ t: agora(), texto: "Voltou para o ar." }); })) brinde("O plano voltou para o ar.");
  },
  "apagar-plano"() { if (T.planoAberto && !toqueRepetido()) pedirParaApagarPlano(T.planoAberto); },
  "novo-destino-final"() { if (!toqueRepetido()) abrirDestinoFinal(); },
  "df-rota"(d) { const DF = folhaAtual && folhaAtual.DF; if (!DF) return; lerDestinoFinal(DF).rota = d.v; redesenharFolha("#nenhum"); },
  "df-criar"() {
    const DF = folhaAtual && folhaAtual.DF;
    if (!DF || toqueRepetido()) return;
    lerDestinoFinal(DF);
    const destino = DF.destino.trim();
    if (!destino) return brinde("Diga qual é o destino.");
    const p = novoPlano(Object.assign({ final: true, estado: "em_voo", destino, porque: DF.porque.trim(), data: DF.data || null }, rotaPorId(DF.rota) ? { rota: DF.rota } : {}));
    Banco.plano(p);
    abrirPlano(p.id);
  },
  "df-perguntas"() {
    const DF = folhaAtual && folhaAtual.DF;
    if (!DF || toqueRepetido()) return;
    lerDestinoFinal(DF);
    const destino = DF.destino.trim();
    fecharFolha();
    abrirAssistente({ final: true, destino, porque: DF.porque.trim(), rota: rotaPorId(DF.rota) ? DF.rota : "", data: DF.data || null, guardar: !!destino });
  },
  "escala-feita"(d) { if (!toqueRepetido()) concluirEscala(d.plano, d.id); },
  "escala-editar"(d) { if (!toqueRepetido()) abrirEscala(d.plano, d.id); },
  "escala-apagar"(d) {
    if (toqueRepetido()) return;
    confirmar("Apagar esta escala? Os passos e tarefas dela vão para “Sem escala”, e os planos que chegam nela passam a chegar no destino.", "Apagar",
      () => mudarPlano(d.plano, p => { p.escalas = p.escalas.filter(e => e.id !== d.id); }));
  },
  pousar(d) { if (!toqueRepetido()) pousarPlano(d.id); },
  "outro-plano"(d) { if (!toqueRepetido() && T.planoAberto) abrirOutroPlano(T.planoAberto, d.escala || null, { tela: T.planoAberto }); },
  "vez-abrir"(d) { if (!toqueRepetido() && d.id) abrirVez(d.id); },
  "vez-depois"(d) { if (!toqueRepetido() && d.id) adiarPassos(d.id); },
  "vez-todas"() { if (!toqueRepetido()) virarTodas(); },
  "mudar-ordem"() { if (!T.planoAberto) return; T.ordenar = T.ordenar === T.planoAberto ? null : T.planoAberto; botoesMudaram(); desenhar(); },
  "ordem-mover"(d) { moverNaOrdem(d.id, Number(d.dir)); },
  "rascunho-apagar"(d) {
    if (toqueRepetido()) return;
    confirmar(TEXTO_APAGAR_RASCUNHO, "Apagar rascunho", () => { apagarPlanoInteiro(d.id); desenhar(); brinde("Rascunho apagado."); });
  },
  "voo-abrir"(d) { if (!toqueRepetido()) abrirPlano(d.id); },
  "voo-desligar"(d) { if (!toqueRepetido()) { desligarPlano(d.id, d.de, d.escala || null); botoesMudaram(); } },
  "op-ligar"(d) {
    const OP = folhaAtual && folhaAtual.OP;
    if (!OP || toqueRepetido() || !ligarPlano(d.id, OP.planoId, OP.escalaId)) return;
    botoesMudaram();
    fecharFolha();
    brinde("Plano ligado. Ele agora chega aqui.");
  },
};
const ACOES_DESTINO = {
  /* a rota na folha "Editar plano" */
  "plano-rota"(d) {
    const PE = folhaAtual && folhaAtual.PE;
    if (!PE) return;
    lerEdicaoDoPlano(PE).rota = d.v || "";
    botoesMudaram();
    redesenharFolha("#nenhum");
  },
};
/* O passo novo numa escala do plano (escala que nao existe mais vale como sem escala). A linha "Novo passo desta escala…"
   e a revisao semanal (o plano sem proxima acao, na escala da vez) usam esta. */
function plNovoPasso(p, escalaId, titulo) {
  const it = novoItem({ titulo, lista: "passo", plano: p.id, escala: escalaValida(p, escalaId) });
  Banco.item(it);
  return it;
}
const FORMS_PLANOS = {
  "escala-salvar"() { salvarEscala(); return "folha"; },
  "passo-escala"(f) {
    const p = PV.planos.get(T.planoAberto), titulo = p ? plLerLinha(f) : "";
    if (!titulo) return;
    plNovoPasso(p, f && f.dataset ? f.dataset.escala : null, titulo);
  },
  /* a nova escala entra no fim da linha do tempo, logo antes do destino */
  escala(f) {
    const p = planoAberto(), nome = p ? plLerLinha(f) : "";
    if (nome) mudarPlano(p.id, x => { x.escalas.push({ id: novoId(), nome, feita: false }); });
  },
  diario(f) {
    const p = planoAberto(), texto = p ? plLerLinha(f) : "";
    if (texto) mudarPlano(p.id, x => { x.diario = (x.diario || []).concat({ t: agora(), texto }); });
  },
  /* cria o voo chegando naquele ponto e abre o assistente dele no lugar da folha (e do assistente de baixo, se houver) */
  "op-criar"() {
    const OP = folhaAtual && folhaAtual.OP;
    if (!OP || toqueRepetido()) return "folha";
    folhaAtual.guardar();
    const nome = OP.nome.trim();
    if (!nome) { brinde("Diga o que precisa de um plano próprio."); return "folha"; }
    if (!PV.planos.has(OP.planoId)) { brinde("Este plano não existe mais."); return "folha"; }
    const q = criarVoo(OP.planoId, OP.escalaId, nome);
    fecharFolha();
    abrirAssistente({ planoId: q.id, volta: OP.volta, tela: OP.tela });
    return "folha";
  },
};

registrarTela("planos", telaPlanos);
registrarAba("planos", "Planos", ICO.planos, 4);
/* voltar para Planos com o Hangar escolhido: o arquivo do equilibrio que ainda nao chegou e pedido de novo */
registrarEntrada("planos", () => { if (T.subs.planos === "hangar" && !T.planoAberto && typeof hgPedirArquivo === "function") hgPedirArquivo(); });
registrarAcoes({ ...ACOES_PLANOS, ...ACOES_DESTINO });
registrarForms(FORMS_PLANOS);
