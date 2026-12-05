"use strict";
/* As telas e folhas dos planos de voo. As regras moram em planos.js; aqui so se desenha, se grava e
   se responde aos toques. Todo texto do usuario passa por esc().

   Uma folha pode ficar aberta enquanto outro aparelho muda os dados: antes de gravar, busca-se o item
   ou o plano de novo. E, logo depois de os botoes mudarem de lugar, os toques nao contam
   (toqueRepetido, em telas-avisos.js): o segundo toque de um toque duplo valeria para outra coisa. */

const botoesMudaram = () => { botoesMudaramEm = agora(); };

/* ---------- passo -> tarefa ---------- */
/* voltar: o que abrir quando esta folha fechar (por exemplo, a folha da vez da escala). */
function abrirVirarTarefa(id, { voltar } = {}) {
  const it = PV.itens.get(id);
  if (!it || it.lista !== "passo" || it.feitoEm) { brinde(PASSO_MUDOU); return voltar ? voltar() : desenhar(); }
  botoesMudaram();
  const escolha = (modo, ico, titulo, sub) => `<button class="escolha" data-acao="vt" data-modo="${modo}">${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  abrirFolha({
    VT: { id, alarme: "lembrete" },
    aoFechar: voltar,
    desenhar() {
      return cabecalho("Virar tarefa", "virartarefa") + `<p style="overflow-wrap:anywhere"><b>${esc((PV.itens.get(id) || it).titulo)}</b></p>
        <div class="escolhas">${escolha("sem", ICO.acoes, "Sem data", "Vai para Próximas ações")}${escolha("hoje", ICO.hoje, "Para hoje", "Entra em Hoje, sem tocar")}</div>
        <form data-form="vt-data" autocomplete="off" style="display:flex;flex-direction:column;gap:10px">
          <div class="linha2"><label class="campo"><span class="rotulo">Dia</span><input type="date" id="vt-dia" min="${diaISO()}"></label>
            <label class="campo"><span class="rotulo">Hora (opcional)</span><input type="time" id="vt-hora"></label></div>
          <p class="sub">Só o dia: entra em Hoje nessa data, sem tocar. Com hora, toca.</p>
          ${caixaTipo("vt", this.VT.alarme, true)}
          <div class="rodape"><button class="bt forte" type="submit">Virar tarefa com data</button></div></form>`;
    },
  });
}
function fazerVirarTarefa(id, escolha) {
  const it = PV.itens.get(id), erro = virarTarefa(it, escolha);
  if (erro) { brinde(erro); return false; }
  Banco.item(it);
  brinde(it.quando ? `Virou lembrete: toca ${quandoCurto(it.quando)}.` : it.dia ? `Virou tarefa para ${dataCurta(it.dia)}. Não toca.`
    : it.hoje ? "Virou tarefa e entrou em Hoje." : "Virou tarefa, sem data.", () => {
    const x = acharItem(id);
    if (!x || x.lista !== "proximas" || x.feitoEm) return brinde("Esta tarefa já mudou. Nada foi desfeito.");
    voltarAPasso(x);
    Banco.item(x);
  });
  return true;
}
/* Um erro de data mantem a folha aberta; se o passo mudou em outro lugar, ela fecha. */
function escolherVirarTarefa(escolha) {
  const VT = folhaAtual && folhaAtual.VT;
  if (!VT || toqueRepetido()) return;
  const it = PV.itens.get(VT.id), mudou = !it || it.lista !== "passo" || it.feitoEm;
  if (!fazerVirarTarefa(VT.id, escolha) && !mudou) return;
  botoesMudaram();
  fecharFolha();
}

/* ---------- planos que chegam em outro ---------- */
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
  const p = copia(atual);
  fn(p);
  Banco.plano(p);
  desenhar();
  if (W && !W.saiu) { lerCamposDoAssistente(W); redesenharFolha("#nenhum"); }  // o assistente mostra os planos que chegam
  return true;
}
const diaMes = iso => { const [a, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}${Number(a) !== new Date().getFullYear() ? "/" + a.slice(2) : ""}`; };
const textoDaEstimativa = data => `estimativa ${diaMes(data)}${data < diaISO() ? ", já passou" : ""}`;
const situacaoDoPlano = p => (p.estado === "pousou" ? "pousou" : p.estado === "rascunho" ? `rascunho, ${plural(p.escalas.length, "escala", "escalas")}` : `em voo, ${Math.round(progressoDoPlano(p) * 100)}% do caminho`);
/* A linha de um plano que chega. Com paiId, mostra tambem o botao de desligar. */
function linhaDoVoo(q, paiId, escalaId) {
  return `<div class="voo ${q.estado === "pousou" ? "pousou" : q.estado === "rascunho" ? "rascunho" : ""}">${ICO.planos}<button type="button" class="abrir" data-acao="voo-abrir" data-id="${esc(q.id)}"><b>${esc(q.destino)}</b><small>${situacaoDoPlano(q)}</small></button>${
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
/* Rascunho continua no assistente (dentro do que estiver aberto); os outros abrem na tela deles. */
function abrirPlano(id) {
  const p = PV.planos.get(id), W = assistenteAberto();
  if (!p) { brinde("Este plano não existe mais."); return desenhar(); }
  if (p.estado === "rascunho") {
    if (!W) return abrirAssistente({ planoId: id, tela: T.rota === "planos" ? T.planoAberto : null });
    guardarAssistente({ criar: true });
    const volta = [...W.volta, W.p.id], k = volta.indexOf(id);
    W.saiu = true;
    return abrirAssistente({ planoId: id, volta: k < 0 ? volta : volta.slice(0, k), tela: W.tela });
  }
  if (folhaAtual) fecharFolha();
  T.planoAberto = id;
  T.ordenar = null;
  navegarParaPlano();
}
/* ---------- mudar a ordem: setas no lugar da estrela, so enquanto o modo esta ligado ---------- */
/* Tambem se arrasta (arrastar.js), mas so dentro da propria lista: a zona de soltar e a da escala. */
const ordenando = p => T.ordenar === p.id;
const zonaDaOrdem = (planoId, escalaId) => `ordem:${planoId}:${escalaId || ""}`;
function fichasComSetas(lista, zona) {
  const seta = (i, dir, rotulo, ico, ponta) => `<button class="bt leve" data-acao="ordem-mover" data-id="${esc(i.id)}" data-dir="${dir}" aria-label="${rotulo} “${esc(i.titulo)}”" title="${rotulo}"${ponta ? " disabled" : ""}>${ico}</button>`;
  return `<div class="fichas" data-solta="${esc(zona)}">${lista.map((i, k) => `<div class="ordenar" data-arrasta="${esc(i.id)}">${ficha(i, "simples")}<span class="setas">${seta(i, -1, "Subir", "↑", k === 0)}${seta(i, 1, "Descer", "↓", k === lista.length - 1)}</span></div>`).join("")}</div>`;
}
const listaDoPlano = (p, lista, escalaId) => (ordenando(p) ? fichasComSetas(lista, zonaDaOrdem(p.id, escalaId)) : fichas(lista));
function botaoMudarOrdem(p) {
  const listas = [...p.escalas.map(e => acoesDoPlano(p.id, e.id)), acoesDoPlano(p.id, null)];
  if (!listas.some(l => l.length >= 2)) return "";
  return `<span style="display:flex;align-items:center;gap:6px"><button class="bt leve" data-acao="mudar-ordem" aria-pressed="${ordenando(p)}">${ordenando(p) ? "Pronto" : "Mudar ordem"}</button>${ajuda("mudarordem")}</span>`;
}
function moverNaOrdem(id, dir) {
  if (toqueRepetido()) return;
  const it = PV.itens.get(id), p = it && PV.planos.get(it.plano);
  if (!p) return;
  const nova = ordemAoMover(acoesDoPlano(p.id, escalaValida(p, it.escala)), id, dir);
  if (nova === null) return;
  it.ordem = nova;
  Banco.item(it);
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
/* Folha "Outro plano antes": cria um plano que chega naquele ponto ou liga um que ja existe.
   volta e tela: para o assistente do plano novo. voltar: o que abrir depois de ligar ou desistir. */
function abrirOutroPlano(planoId, escalaId, { volta = [], tela = null, voltar } = {}) {
  botoesMudaram();
  abrirFolha({
    OP: { planoId, escalaId: escalaId || null, volta, tela },
    aoFechar: voltar,
    desenhar() {
      const pai = PV.planos.get(planoId), escala = pai && pai.escalas.find(e => e.id === escalaId);
      if (!pai) return cabecalho("Outro plano antes") + vazio("Este plano não existe mais", "Ele foi apagado em outro aparelho.");
      const outros = planosParaLigar(planoId, escalaId);
      return cabecalho("Outro plano antes", "convergencia") + `<p class="sub">Ele vai chegar em “${esc(escala ? escala.nome : pai.destino)}”.</p>
        <form data-form="op-criar" autocomplete="off" class="col"><label class="campo"><span class="rotulo">O que precisa de um plano próprio?</span><input type="text" id="op-nome" data-foco placeholder="Ex.: fornecedor escolhido"></label>
          <div class="rodape"><button class="bt forte" type="submit">Criar o plano</button></div></form>
        <div class="rotulo">Ou ligar um que já existe</div>
        ${outros.length ? `<div class="escolhas">${outros.map(q => `<button class="escolha" data-acao="op-ligar" data-id="${esc(q.id)}">${ICO.planos}<span><b>${esc(q.destino)}</b><small>${situacaoDoPlano(q)}</small></span></button>`).join("")}</div>`
          : '<p class="sub">Nenhum outro plano pode chegar aqui sem formar um círculo.</p>'}`;
    },
  });
}
/* Os passos vao para o lixo, e o item de origem volta para onde estava (no rascunho, quase sempre ele
   nem saiu de la; mas pode ter saido numa decolagem que o banco recusou).
   As tarefas ficam nas listas. A ligacao fica no plano que chega: os outros planos nao mudam. */
function apagarPlanoInteiro(id) {
  const p = PV.planos.get(id);
  if (!p) return;
  for (const i of acoesDoPlano(id)) if (i.lista === "passo") { i.lista = "lixo"; Banco.item(i); }
  const origem = p.origem && acharItem(p.origem);
  if (origem && devolverDoPlano(origem, id)) Banco.item(origem);
  Banco.apagarPlano(id);
  if (T.planoAberto === id) T.planoAberto = null;
}

function pedirParaApagarPlano(id) {
  const p = PV.planos.get(id);
  if (!p) return;
  const passos = acoesDoPlano(id).filter(i => i.lista === "passo").length, chegam = planosQueChegam(id).length;
  const origem = p.origem && acharItem(p.origem);
  confirmar(["Apagar este plano de voo?",
    passos ? `${plural(passos, "passo vai", "passos vão")} para o Lixo.` : "",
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
  return onde.map(o => `<button class="bt leve voltar" data-acao="voo-abrir" data-id="${esc(o.plano.id)}">${ICO.voltar}Chega em “${esc(o.escala ? o.escala.nome : o.plano.destino)}”${o.escala ? `, de “${esc(o.plano.destino)}”` : ""}</button>`).join("")
    + (circulo.length ? `<div class="aviso"><span><b>Ligação em círculo.</b> Este plano espera por um que espera por ele. Desligue uma das ligações. ${ajuda("convergencia")}</span>${
      circulo.map(o => `<button class="bt" data-acao="voo-desligar" data-id="${esc(p.id)}" data-de="${esc(o.plano.id)}" data-escala="${esc(o.escala ? o.escala.id : "")}">Desligar de “${esc(o.plano.destino)}”</button>`).join("")}</div>` : "");
}
const NOME_DA_LISTA = { entrada: "na Caixa de entrada", proximas: "em Próximas ações", aguardando: "em Aguardando", umdia: "em Um dia", referencia: "em Referência", passo: "passo de um plano", origem: "guardado aqui", feito: "concluído" };
function blocoDeOndeVeio(p) {
  if (!p.origem) return "";
  const it = acharItem(p.origem);
  if (!it || it.lista === "lixo") return secao("De onde veio", "deondeveio", '<p class="sub">O item original foi apagado ou está no Lixo.</p>');
  return secao("De onde veio", "deondeveio", `<div class="origem"><button class="corpo" data-acao="editar" data-id="${esc(it.id)}"><span class="titulo">${esc(it.titulo)}</span>
    <span class="meta"><span class="etq">${NOME_DA_LISTA[it.lista] || esc(it.lista)}</span>${etiquetas(Object.assign({}, it, { plano: null, nota: "", fotos: [] }))}</span></button>
    ${it.nota ? `<p class="nota">${esc(it.nota)}</p>` : ""}${blocoLinks(it)}${(it.fotos || []).length ? `<div class="fotos">${it.fotos.map((f, k) => `<div class="foto">${fotoQueAbre(f, k)}</div>`).join("")}</div>` : ""}</div>`);
}
const textoEsperando = l => (l.length ? `<p class="sub">Esperando ${esc(nomesDosPlanos(l))}.</p>` : "");
const botaoOutroPlano = (escalaId, rotulo) => `<div><button class="bt leve" data-acao="outro-plano" data-escala="${esc(escalaId || "")}">${ICO.planos}${rotulo}</button></div>`;
function cartaoDaEscala(p, e, numero) {
  const acoes = acoesDoPlano(p.id, e.id), daVez = p.estado === "em_voo" && trechoDaVez(p) === e;
  return `<div class="escala${e.feita ? " feita" : ""}" id="escala-${esc(e.id)}"><header><button class="num" data-acao="escala-feita" data-plano="${esc(p.id)}" data-id="${esc(e.id)}" title="${e.feita ? "Reabrir esta escala" : "Marcar escala como concluída"}" aria-label="Concluir ou reabrir a escala ${numero}">${e.feita ? "✓" : numero}</button>
      <div><div class="nome">${esc(e.nome)}</div><button class="est" data-acao="escala-editar" data-id="${esc(e.id)}" data-plano="${esc(p.id)}">${e.data ? esc(textoDaEstimativa(e.data)) : "pôr estimativa (opcional)"}</button></div>
      <span class="lado" style="display:flex"><button class="bt leve" data-acao="escala-editar" data-id="${esc(e.id)}" data-plano="${esc(p.id)}" aria-label="Editar a escala" title="Editar a escala">${ICO.lapis}</button><button class="bt leve" data-acao="escala-apagar" data-plano="${esc(p.id)}" data-id="${esc(e.id)}" aria-label="Apagar escala" title="Apagar escala">${ICO.lixo}</button></span></header>
    <div class="dentro">${planosQueChegam(p.id, e.id).map(q => linhaDoVoo(q, p.id, e.id)).join("")}${daVez ? textoEsperando(planosEsperados(p)) : ""}
      ${acoes.length ? listaDoPlano(p, acoes, e.id) : '<span class="apagado" style="font-size:.9rem">Nenhum passo nesta escala ainda.</span>'}
      <form class="rapido" data-form="passo-escala" data-escala="${esc(e.id)}" autocomplete="off"><input type="text" name="t" id="passo-${esc(e.id)}" placeholder="Novo passo desta escala…" aria-label="Novo passo desta escala"><button class="bt" type="submit">Adicionar</button></form>
      ${botaoOutroPlano(e.id, "Outro plano antes")}</div></div>`;
}
function telaPlano(p) {
  const n = p.escalas.length, feitas = p.escalas.filter(e => e.feita).length, prox = trechoDaVez(p), voando = p.estado === "em_voo";
  const pct = Math.round(progressoDoPlano(p) * 100), milhas = milhasVoadas(p), passou = voando && p.data && p.data < diaISO();
  const soltos = acoesDoPlano(p.id, null), noDestino = planosQueChegam(p.id, null);
  /* o destino final so convida a pousar quando algum voo chega nele e todos ja pousaram */
  const podePousar = voando && !prox && (!p.final || (planosQueChegam(p.id).length > 0 && planosEsperados(p).length === 0));
  const temp = p.tempestades.map(s => {
    const e = p.escalas.find(x => x.id === s.escala);
    return `<div class="tempestade${s.resolvida ? " passou" : ""}"><div class="ico">${s.resolvida ? ICO.sol : ICO.nuvem}</div>
      <div class="txt"><b>${esc(s.nome)}</b>${e ? `<small>antes de: ${esc(e.nome)}</small>` : ""}${s.planoB ? `<small>Desvio: ${esc(s.planoB)}</small>` : ""}</div>
      <span class="lado" style="display:flex"><button class="bt leve" data-acao="tempestade-passou" data-id="${esc(s.id)}">${s.resolvida ? "Voltou" : "Passou"}</button><button class="bt leve" data-acao="tempestade-apagar" data-id="${esc(s.id)}" aria-label="Apagar">${ICO.lixo}</button></span></div>`;
  }).join("");
  const diario = (p.diario || []).slice().reverse().map(d => `<li><span class="mono apagado" style="font-size:.78rem">${new Date(d.t).toLocaleDateString("pt-BR")}</span><br>${esc(d.texto).replace(/\n/g, "<br>")}</li>`).join("");
  return `<header class="topo"><div style="min-width:0"><button class="bt leve" data-acao="fechar-plano">${ICO.voltar}Planos</button>
      <h1 style="overflow-wrap:anywhere">${esc(p.destino)}</h1>${p.porque ? `<p class="sub">Porque: ${esc(p.porque)}</p>` : ""}${blocoOndeChega(p)}</div>
      <div class="acoes-topo"><button class="bt" data-acao="editar-plano">${ICO.lapis}Editar</button>${Cap.amostra ? `<button class="bt ceu" data-acao="copiloto">Copiloto</button>${ajuda("copiloto")}` : ""}</div></header>
    ${blocoDeOndeVeio(p)}
    <div class="mapa"><div class="ceu"><canvas id="mapa" aria-label="Mapa do plano de voo: ${pct}% do caminho, ${feitas} de ${n} escalas"></canvas></div>
      <div class="placa">${p.estado === "pousou" ? "POUSO CONFIRMADO" : `${pct}% DO CAMINHO${milhas > 0 ? ` · ${milhas} MILHAS VOADAS` : ""}${passou ? " · ESTIMATIVA PASSOU" : ""}`}<br>${prox ? "PRÓXIMA ESCALA: " + esc(prox.nome.toUpperCase().slice(0, 34)) : n ? "TODAS AS ESCALAS FEITAS" : "SEM ESCALAS"}${p.data ? "<br>POUSO ESTIMADO: " + esc(diaMes(p.data)) : ""}${milhas > 0 && p.estado !== "pousou" ? " " + ajuda("milhasvoadas") : ""}</div></div>
    ${podePousar ? `<div class="aviso"><span>${n ? "Todas as escalas concluídas. Pista liberada." : "Nenhuma escala por concluir. Dá para pousar quando quiser."}</span><button class="bt forte" data-acao="pousar" data-id="${esc(p.id)}">Pousar</button></div>` : ""}
    ${secao("Escalas", "escalas", `<div class="fichas">${p.escalas.map((e, k) => cartaoDaEscala(p, e, k + 1)).join("") || vazio("Sem escalas", "Adicione a primeira etapa abaixo. Um plano também pode ser feito só de outros planos.")}</div>` + rapido("escala", "Nova escala (etapa)…"), botaoMudarOrdem(p))}
    ${secao("Antes do destino", "convergencia", `${noDestino.map(q => linhaDoVoo(q, p.id, null)).join("")}${voando && !prox ? textoEsperando(planosEsperados(p)) : ""}${botaoOutroPlano(null, "Outro plano antes do destino")}`)}
    ${soltos.length ? secao("Sem escala", "semescala", listaDoPlano(p, soltos, null)) : ""}
    ${secao("Tempestades", "tempestades", `<div class="fichas">${temp || vazio("Céu limpo", "Nenhum risco anotado. O que pode dar errado no caminho?")}</div><button class="bt" data-acao="nova-tempestade">${ICO.nuvem}Anotar um risco</button>`)}
    ${secao("Diário de bordo", "diario", `<form data-form="diario" style="display:flex;flex-direction:column;gap:6px"><textarea name="t" id="diario-t" placeholder="Decisão, link, anotação…" aria-label="Nova anotação"></textarea><div><button class="bt" type="submit">Anotar</button></div></form><ul class="diario">${diario}</ul>`)}
    <div style="display:flex;gap:8px;flex-wrap:wrap">${p.estado === "pousou" ? '<button class="bt" data-acao="decolar-de-novo">Voltar para o ar</button>' : ""}<button class="bt perigo" data-acao="apagar-plano">${ICO.lixo}Apagar plano</button></div>`;
}

/* ---------- escalas e pouso ---------- */
function abrirEscala(planoId, escalaId) {
  const p = PV.planos.get(planoId), e = p && p.escalas.find(x => x.id === escalaId);
  if (!e) { brinde("Esta escala não existe mais."); return desenhar(); }
  const ES = { planoId, escalaId, nome: e.nome, data: e.data || "" };  // como estava ao abrir: salva so o que ele mudar
  abrirFolha({ ES, desenhar: () => cabecalho("Editar a escala", "escalas") + `<form data-form="escala-salvar" autocomplete="off" class="col">
    <label class="campo"><span class="rotulo">Nome</span><input type="text" id="es-nome" value="${esc(ES.nome)}"></label>
    <label class="campo"><span class="rotulo">Estimativa (opcional, não toca) ${ajuda("estimativa")}</span><input type="date" id="es-data" value="${esc(ES.data)}"></label>
    <div class="rodape"><button type="button" class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">Salvar</button></div></form>` });
}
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
function concluirEscala(planoId, escalaId) {
  const p = PV.planos.get(planoId), e = p && p.escalas.find(x => x.id === escalaId);
  if (!e) { brinde("Esta escala não existe mais."); return desenhar(); }
  const marcar = feita => mudarPlano(planoId, x => { const y = x.escalas.find(z => z.id === escalaId); if (y) y.feita = feita; });
  if (e.feita) {  // reabrir: os passos dela voltam a chamar
    marcar(false);
    for (const i of passosAbertos(planoId, escalaId)) if (i.depois) { delete i.depois; Banco.item(i); }
    return desenhar();
  }
  return seNadaFaltar(faltaNaEscala(p, escalaId), "Concluir a escala mesmo assim?", "Concluir", () => {
    if (!marcar(true)) return;
    brinde(trechoDaVez(PV.planos.get(planoId)) ? "Escala concluída. O avião avançou." : "Última escala feita. Pista de pouso à vista.");
    abrirVezSePendente([planoId]);
  });
}
function pousarPlano(id) {
  const p = PV.planos.get(id);
  if (!p || p.estado !== "em_voo" || trechoDaVez(p)) return desenhar();
  return seNadaFaltar(faltaNoPlano(p), "Pousar mesmo assim?", "Pousar", () => {
    if (!mudarPlano(id, x => { x.estado = "pousou"; x.diario = (x.diario || []).concat({ t: agora(), texto: "Pouso confirmado." }); })) return;
    const onde = ondeChega(p).filter(o => o.plano.estado === "em_voo"), o = onde[0];
    const faltam = o ? planosQueChegam(o.plano.id, o.escala ? o.escala.id : null).filter(q => q.estado !== "pousou") : [];
    const nome = o && (o.escala ? o.escala.nome : o.plano.destino);
    brinde(!o ? "Pouso confirmado. Parabéns pelo voo." : faltam.length ? `Pousou. “${nome}” ainda espera ${nomesDosPlanos(faltam)}.` : `Pousou. “${nome}” não espera mais nenhum plano.`);
    abrirVezSePendente(onde.map(x => x.plano.id));
  });
}

/* ---------- chegou a vez da escala ---------- */
/* Folha "viva": so tem botoes (nenhum campo), entao se redesenha quando os dados mudam. `reabrir` e
   para onde se volta depois de Virar tarefa ou da Ficha. */
function atualizarFolhaViva() { if (folhaAtual && folhaAtual.viva) redesenharFolha("#nenhum"); }
const reabrirDepois = () => (folhaAtual && folhaAtual.viva ? folhaAtual.reabrir : undefined);
function abrirEdicaoDaqui(id) {
  const reabrir = reabrirDepois();
  abrirEdicao(id);
  if (reabrir && folhaAtual && folhaAtual.E) folhaAtual.aoFechar = reabrir;
}
const passosDaVez = p => (p && p.estado === "em_voo" ? passosAbertos(p.id, idDoTrecho(p)) : []);
function abrirVez(id) {
  botoesMudaram();
  abrirFolha({
    V: { id }, viva: true, reabrir: () => abrirVez(id),
    desenhar() {
      const p = PV.planos.get(id), passos = passosDaVez(p), e = p && trechoDaVez(p);
      if (!passos.length) return cabecalho("Chegou a vez", "vez") + vazio("Nenhum passo para decidir", "Os passos desta parte já foram decididos.") + '<div class="rodape"><button class="bt forte" data-acao="fechar-folha">Pronto</button></div>';
      return cabecalho(`Chegou a vez de “${esc(e ? e.nome : p.destino)}”`, "vez") + `<p class="sub">Plano: ${esc(p.destino)}. Quais passos viram tarefa agora?</p>${fichas(passos)}
        <div class="rodape" style="justify-content:space-between"><button class="bt" data-acao="vez-depois" data-id="${esc(id)}">Agora não</button><button class="bt forte" data-acao="vez-todas">Virar todas, sem data</button></div>`;
    },
  });
}
/* Abre no maximo uma, de preferencia a do plano que esta na tela. As outras ficam em Hoje. */
function abrirVezSePendente(planoIds) {
  const pendentes = planoIds.filter(id => PV.planos.has(id) && vezPendente(PV.planos.get(id)));
  if (pendentes.length) abrirVez(pendentes.includes(T.planoAberto) ? T.planoAberto : pendentes[0]);
}
function adiarPassos(planoId) {
  for (const i of passosDaVez(PV.planos.get(planoId))) if (!i.depois) { i.depois = true; Banco.item(i); }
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
/* Em Hoje: passos esperando uma decisao e rascunhos que seguram o voo. Se so espera voos no ar, nada aparece. */
function blocoDaVez() {
  const linhas = [], rascunhos = new Set();
  for (const p of planosVivos()) {
    const v = vezPendente(p);
    if (v) {
      linhas.push(`<div class="linha-voo"><span><b>${esc(p.destino)}</b>${v.escala ? ` › ${esc(v.nome)}` : ""}<small>${plural(v.passos.length, "passo pode virar tarefa", "passos podem virar tarefa")}</small></span>
        <span class="av-botoes"><button class="bt forte" data-acao="vez-abrir" data-id="${esc(p.id)}">Escolher</button><button class="bt" data-acao="vez-depois" data-id="${esc(p.id)}">Agora não</button></span></div>`);
    }
    const e = trechoDaVez(p);
    for (const q of planosEsperados(p)) if (q.estado === "rascunho" && !rascunhos.has(q.id)) {
      rascunhos.add(q.id);
      linhas.push(`<div class="linha-voo"><span><b>Falta montar “${esc(q.destino)}”</b><small>Ele chega em “${esc(e ? e.nome : p.destino)}”${e ? `, de “${esc(p.destino)}”` : ""}</small></span>
        <span class="av-botoes"><button class="bt forte" data-acao="voo-abrir" data-id="${esc(q.id)}">Continuar</button></span></div>`);
    }
  }
  return linhas.length ? secao("Próxima escala dos voos", "vez", `<div class="fichas">${linhas.join("")}</div>`) : "";
}
/* Da revisao semanal: passos que nada mais lembraria. */
function abrirPassosParados() {
  botoesMudaram();
  abrirFolha({
    viva: true, reabrir: abrirPassosParados,
    desenhar() {
      const grupos = passosParados();
      return cabecalho("Passos parados", "parados") + (grupos.map(g => `<div class="rotulo">${esc(g.plano.destino)}</div>${fichas(g.itens)}`).join("")
        || vazio("Nenhum passo parado", "Todos os passos têm a sua vez.")) + `<p class="sub">Toque no passo para mudar de escala, jogar no lixo ou virar plano.</p>
        <div class="rodape"><button class="bt forte" data-acao="fechar-folha">Pronto</button></div>`;
    },
  });
}
function blocoItensSemPlano() {
  const lista = PV.leuEm ? itensSemPlano() : [];  // sem ler o banco inteiro, o plano pode so nao ter chegado
  return lista.length ? secao("Passos sem plano", "semplano", `<p class="sub">O plano destes itens foi apagado em outro aparelho. Abra um item para escolher outro plano ou outra lista.</p>${fichas(lista)}`) : "";
}

/* ---------- listas de planos ---------- */
function cartaoPlano(p) {
  const n = p.escalas.length, feitas = p.escalas.filter(e => e.feita).length;
  return `<button class="plano-cartao" data-acao="abrir-plano" data-id="${esc(p.id)}"><div class="ceu-mini">${miniRota(p)}</div>
    <div class="dados"><div class="destino">${esc(p.destino)}</div>
    <div class="meta" style="display:flex;gap:6px;flex-wrap:wrap"><span class="etq">${feitas}/${plural(n, "escala", "escalas")}</span>${p.data ? `<span class="etq">pouso estimado ${esc(diaMes(p.data))}</span>` : ""}${p.estado === "pousou" ? '<span class="etq ver">pousou</span>' : ""}</div></div></button>`;
}
/* Os planos em voo que chegam em p, em todos os niveis, recuados. `caminho` segura os circulos. */
function linhasRecuadas(p, caminho = [p.id]) {
  return planosQueChegam(p.id).filter(q => q.estado === "em_voo" && !caminho.includes(q.id))
    .map(q => `<div class="recuo" style="--nivel:${Math.min(caminho.length, 4)}">${linhaDoVoo(q)}</div>${linhasRecuadas(q, [...caminho, q.id])}`).join("");
}
function linhaDoRascunho(p) {
  const onde = ondeChega(p).map(o => `“${o.escala ? o.escala.nome : o.plano.destino}”`).join(" e ");
  return `<div class="linha-voo rascunho"><span><b>${esc(p.destino || "Sem destino")}</b><small>${plural(p.escalas.length, "escala", "escalas")}${onde ? `. Chega em ${esc(onde)}` : ""}</small></span>
    <span class="av-botoes"><button class="bt forte" data-acao="voo-abrir" data-id="${esc(p.id)}">Continuar</button><button class="bt perigo" data-acao="rascunho-apagar" data-id="${esc(p.id)}">Apagar</button></span></div>`;
}
const TEXTO_APAGAR_RASCUNHO = "Apagar este rascunho? Os passos dele vão para o Lixo. O item de origem e os planos que chegam nele continuam.";
function listaEmVoo() {
  const porData = (a, b) => b.mudado - a.mudado, todos = planosPrincipais(), finais = todos.filter(p => p.final), principais = todos.filter(p => !p.final);
  const rascunhos = [...PV.planos.values()].filter(p => p.estado === "rascunho").sort(porData);
  const grupo = p => `<div class="grupo-plano">${cartaoPlano(p)}${linhasRecuadas(p)}</div>`;
  /* os destinos finais no topo, uma rota de cada vez (a que foi apagada vale como "Sem rota") */
  const rotaDe = p => rotaDoPlano(p), nomes = [...rotas().map(r => [r.id, r.nome]), [null, "Sem rota"]];
  const dosFinais = nomes.map(([id, nome]) => [nome, finais.filter(p => rotaDe(p) === id)]).filter(([, l]) => l.length)
    .map(([nome, l]) => `<div class="rotulo">${esc(nome)}</div><div class="cartoes">${l.map(grupo).join("")}</div>`).join("");
  return (finais.length ? secao("Destinos finais", "destinofinal", dosFinais) : "")
    + (rascunhos.length ? secao("Rascunhos", "rascunho", `<div class="fichas">${rascunhos.map(linhaDoRascunho).join("")}</div>`) : "")
    + (principais.length ? `<div class="cartoes">${principais.map(grupo).join("")}</div>`
      : finais.length ? "" : vazio("Nenhum voo no ar", "Tem um desejo que pede mais de um passo? Monte o plano de trás para frente."));
}
function telaPlanos() {
  const aberto = PV.planos.get(T.planoAberto);
  if (aberto && aberto.estado !== "rascunho") return telaPlano(aberto);
  const subs = [["voos", "Em voo"], ["hangar", "Hangar"], ["pousados", "Pousados"]];
  const pousados = [...PV.planos.values()].filter(p => p.estado === "pousou").sort((a, b) => b.mudado - a.mudado);
  const corpo = T.planosSub === "hangar" ? secao("Hangar", "hangar", telaHangar()) : T.planosSub === "voos" ? listaEmVoo()
    : pousados.length ? `<div class="cartoes">${pousados.map(cartaoPlano).join("")}</div>` : vazio("Nenhum pouso ainda", "Os planos concluídos ficam guardados aqui.");
  return `<header class="topo"><div><div class="rotulo">Do desejo ao primeiro passo</div><h1>Planos de voo ${ajuda("planos")}</h1></div>
      <div class="acoes-topo"><button class="bt" data-acao="novo-destino-final">${ICO.planos}Novo destino final</button><button class="bt forte" data-acao="novo-plano">${ICO.planos}Novo plano</button>${ajuda("tras")}</div></header>
    <div class="trilho" role="tablist">${subs.map(([s, n]) => `<button class="pilula" role="tab" data-psub="${s}" aria-selected="${T.planosSub === s}">${n}</button>`).join("")}</div>${corpo}`;
}

/* ---------- toques ---------- */
/* ---------- novo destino final ---------- */
function abrirDestinoFinal() {
  const DF = { rota: "" };
  botoesMudaram();
  abrirFolha({
    DF,
    desenhar() {
      const pil = (v, rot, on) => `<button type="button" class="pilula" data-acao="df-rota" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
      return cabecalho("Novo destino final", "destinofinal")
        + `<label class="campo"><span class="rotulo">O que é chegar lá?</span><input type="text" id="df-destino" data-foco value="${esc(DF.destino || "")}" placeholder="Ex.: loja própria vendendo sozinha"></label>
        <label class="campo"><span class="rotulo">Por que isso importa?</span><input type="text" id="df-porque" value="${esc(DF.porque || "")}" placeholder="O motivo é o combustível"></label>
        <div class="campo"><span class="rotulo">Rota ${ajuda("rota")}</span><div class="trilho" role="group" aria-label="Rota">${pil("", "Sem rota", !rotaPorId(DF.rota)) + rotas().map(r => pil(r.id, r.nome, DF.rota === r.id)).join("")}</div></div>
        <label class="campo"><span class="rotulo">Estimativa de pouso (opcional) ${ajuda("estimativa")}</span><input type="date" id="df-data" value="${esc(DF.data || "")}"></label>
        <div class="rodape"><button class="bt" data-acao="df-perguntas">Responder perguntas</button><button class="bt forte" data-acao="df-criar">Criar</button></div>`;
    },
  });
}
/* O que ele escreveu na folha passa para DF antes de qualquer redesenho. */
function lerDestinoFinal(DF) {
  DF.destino = valor("#df-destino"); DF.porque = valor("#df-porque"); DF.data = valor("#df-data");
  return DF;
}
const ACOES_PLANOS = {
  "novo-destino-final"() { if (!toqueRepetido()) abrirDestinoFinal(); },
  "df-rota"(d) { const DF = folhaAtual && folhaAtual.DF; if (!DF) return; lerDestinoFinal(DF).rota = d.v; redesenharFolha("#nenhum"); },
  "df-criar"() {
    const DF = folhaAtual && folhaAtual.DF; if (!DF || toqueRepetido()) return;
    lerDestinoFinal(DF);
    const destino = DF.destino.trim();
    if (!destino) return brinde("Diga qual é o destino.");
    const p = novoPlano(Object.assign({ final: true, estado: "em_voo", destino, porque: DF.porque.trim(), data: DF.data || null }, rotaPorId(DF.rota) ? { rota: DF.rota } : {}));
    Banco.plano(p);
    fecharFolha();
    abrirPlano(p.id);
  },
  "df-perguntas"() {
    const DF = folhaAtual && folhaAtual.DF; if (!DF || toqueRepetido()) return;
    lerDestinoFinal(DF);
    const destino = DF.destino.trim();
    fecharFolha();
    abrirAssistente({ final: true, destino, porque: DF.porque.trim(), rota: rotaPorId(DF.rota) ? DF.rota : "", data: DF.data || null, guardar: !!destino });
  },
  "virar-tarefa"(d) { if (!toqueRepetido()) abrirVirarTarefa(d.id, { voltar: reabrirDepois() }); },
  vt(d) { escolherVirarTarefa({ modo: d.modo }); },
  "escala-feita"(d) { if (!toqueRepetido()) concluirEscala(d.plano, d.id); },
  "escala-editar"(d) { abrirEscala(d.plano, d.id); },
  "escala-apagar"(d) {
    confirmar("Apagar esta escala? Os passos e tarefas dela vão para “Sem escala”, e os planos que chegam nela passam a chegar no destino.", "Apagar",
      () => mudarPlano(d.plano, p => { p.escalas = p.escalas.filter(e => e.id !== d.id); }));
  },
  pousar(d) { if (!toqueRepetido()) pousarPlano(d.id); },
  "outro-plano"(d) { if (!toqueRepetido() && T.planoAberto) abrirOutroPlano(T.planoAberto, d.escala || null, { tela: T.planoAberto }); },
  "vez-abrir"(d) { if (!toqueRepetido()) abrirVez(d.id); },
  "mudar-ordem"() { if (!T.planoAberto) return; T.ordenar = T.ordenar === T.planoAberto ? null : T.planoAberto; botoesMudaram(); desenhar(); },
  "ordem-mover"(d) { moverNaOrdem(d.id, Number(d.dir)); },
  "vez-depois"(d) { if (!toqueRepetido()) { botoesMudaram(); adiarPassos(d.id); } },
  "vez-todas"() { if (!toqueRepetido()) virarTodas(); },
  "passos-parados"() { abrirPassosParados(); },
  "rascunho-apagar"(d) { confirmar(TEXTO_APAGAR_RASCUNHO, "Apagar rascunho", () => { apagarPlanoInteiro(d.id); desenhar(); brinde("Rascunho apagado."); }); },
  "voo-abrir"(d) { if (!toqueRepetido()) abrirPlano(d.id); },
  "voo-desligar"(d) { if (!toqueRepetido()) { desligarPlano(d.id, d.de, d.escala || null); botoesMudaram(); } },
  "op-ligar"(d) {
    const OP = folhaAtual && folhaAtual.OP;
    if (!OP || toqueRepetido() || !ligarPlano(d.id, OP.planoId, OP.escalaId)) return;
    botoesMudaram();
    fecharFolha();
    brinde("Plano ligado. Ele agora chega aqui.");
  },
  /* na Ficha: primeiro salva o que ele escreveu */
  async "ficha-virar-tarefa"(d) {
    if (!(await salvarItem(d.id))) return;
    const it = PV.itens.get(d.id);
    if (it && it.lista === "passo") abrirVirarTarefa(d.id);
  },
  async "ficha-virar-plano"(d) { if (await salvarItem(d.id)) virarPlano(d.id); },
  async "ficha-abrir-plano"(d) { if (await salvarItem(d.id)) abrirPlano(d.plano); },
};
const FORMS_PLANOS = {
  "escala-salvar"() { salvarEscala(); return "folha"; },
  "passo-escala"(f) {
    const titulo = f.t.value.trim(), p = PV.planos.get(T.planoAberto);
    if (!titulo || !p) return;
    f.t.value = "";
    Banco.item(novoItem({ titulo, lista: "passo", plano: p.id, escala: f.dataset.escala }));
  },
  "op-criar"() {
    const OP = folhaAtual && folhaAtual.OP, nome = valor("#op-nome").trim();
    if (!OP || toqueRepetido()) return "folha";
    if (!nome) { brinde("Diga o que precisa de um plano próprio."); return "folha"; }
    if (!PV.planos.has(OP.planoId)) { brinde("Este plano não existe mais."); return "folha"; }
    const q = criarVoo(OP.planoId, OP.escalaId, nome);
    abrirAssistente({ planoId: q.id, volta: OP.volta, tela: OP.tela });
    return "folha";
  },
  "vt-data"() {
    const VT = folhaAtual && folhaAtual.VT;
    if (VT) escolherVirarTarefa({ modo: "data", dia: valor("#vt-dia"), hora: valor("#vt-hora"), alarme: VT.alarme });
    return "folha";
  },
};
