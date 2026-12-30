"use strict";
/* Regras dos planos de voo: so contas sobre PV.planos e PV.itens, sem tela e sem banco.

   - Passo: item da lista "passo", escondido das listas ate virar tarefa (so muda de lista).
   - Item de origem: o que virou plano. Vai para a lista "origem" (com `antes`, para poder voltar)
     ou continua na lista dele, se ainda fizer falta ali (veja ficaNaLista).
   - Rota de convergencia: o plano QUE CHEGA guarda onde chega, em `chega: [{ plano, escala }]`;
     escala null = direto no destino.
   - Trecho da vez: a primeira escala por concluir ou, se nao houver, o destino (null).

   Dois aparelhos sem internet podem gravar um circulo (A chega em B, que chega em A): toda conta
   que anda pelos planos guarda por onde ja passou. */

const PASSO_MUDOU = "Este passo já mudou em outro lugar.";
const chegadas = p => (Array.isArray(p.chega) ? p.chega : []);
/* escala apagada vale como "sem escala" (ou destino), sem regravar o dado */
const escalaValida = (p, id) => (id && p.escalas.some(e => e.id === id) ? id : null);

/* Passos e tarefas do plano. escalaId null = sem escala ou de escala apagada; sem ele = todas. */
function acoesDoPlano(planoId, escalaId) {
  const p = PV.planos.get(planoId);
  return [...PV.itens.values()].filter(i => i.plano === planoId && i.lista !== "lixo" && i.lista !== "origem" && !(p && p.origem === i.id)
    && (escalaId === undefined || (p ? escalaValida(p, i.escala) : i.escala || null) === escalaId))
    .sort((a, b) => chaveDeOrdem(a) - chaveDeOrdem(b) || a.criado - b.criado);
}
/* A ordem que ele escolheu (`ordem`); sem ela, a da criacao. So o item movido ganha `ordem`. */
const chaveDeOrdem = i => (typeof i.ordem === "number" && isFinite(i.ordem) ? i.ordem : i.criado || 0);
/* A `ordem` nova para trocar o item de lugar com o vizinho (dir -1 sobe, 1 desce), ou null na ponta. */
function ordemAoMover(lista, id, dir) {
  const k = lista.findIndex(i => i.id === id), alvo = k + dir;
  if (k < 0 || (dir !== 1 && dir !== -1) || alvo < 0 || alvo >= lista.length) return null;
  const vizinho = chaveDeOrdem(lista[alvo]), alem = lista[alvo + dir];
  return alem ? (vizinho + chaveDeOrdem(alem)) / 2 : vizinho + dir;
}
/* A `ordem` nova para soltar o item logo antes de `antesDeId` (null = no fim), com a mesma regra:
   o meio entre os vizinhos novos, ou um a mais/menos na ponta. null quando ele fica no mesmo lugar. */
function ordemAoSoltar(lista, id, antesDeId) {
  const k = lista.findIndex(i => i.id === id), resto = lista.filter(i => i.id !== id);
  const j = antesDeId == null ? resto.length : resto.findIndex(i => i.id === antesDeId);
  if (k < 0 || j < 0 || j === k || !resto.length) return null;
  const antes = resto[j - 1], depois = resto[j];
  return antes && depois ? (chaveDeOrdem(antes) + chaveDeOrdem(depois)) / 2 : depois ? chaveDeOrdem(depois) - 1 : chaveDeOrdem(antes) + 1;
}
const passosAbertos = (planoId, escalaId) => acoesDoPlano(planoId, escalaId).filter(i => i.lista === "passo" && !i.feitoEm);

/* O que a pagina guarda na memoria e no cache: as listas ativas, os passos, os itens guardados nos
   planos, as tarefas concluidas de um plano (sem elas, o aviao andaria para tras no dia seguinte) e o que e de uma
   lista de itens (filmes, ideias...): o item dela e o que foi concluido e continua nela. */
const ficaNaMemoria = it => ATIVAS.includes(it.lista) || it.lista === "passo" || it.lista === "origem" || it.lista === "colecao" ||
  (it.lista === "feito" && (!!it.plano || !!it.colecao));

/* ---- ligacoes entre planos ---- */
function ondeChega(p) {
  const vistos = new Set(), saida = [];
  for (const c of chegadas(p)) {
    const plano = PV.planos.get(c.plano);
    if (!plano || plano.id === p.id) continue;
    const id = escalaValida(plano, c.escala), chave = plano.id + "|" + id;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push({ plano, escala: plano.escalas.find(e => e.id === id) || null });
  }
  return saida;
}
/* Os planos que chegam em `planoId`: numa escala, no destino (null) ou, sem escalaId, em qualquer ponto. */
function planosQueChegam(planoId, escalaId) {
  if (!PV.planos.has(planoId)) return [];
  return [...PV.planos.values()].filter(q => ondeChega(q).some(o => o.plano.id === planoId
    && (escalaId === undefined || (o.escala ? o.escala.id : null) === escalaId))).sort((a, b) => a.criado - b.criado);
}
/* `de` chega em `ate`, direto ou passando por outros planos? */
function alcanca(deId, ateId, vistos = new Set()) {
  if (deId === ateId) return true;
  if (vistos.has(deId) || !PV.planos.has(deId)) return false;
  vistos.add(deId);
  return ondeChega(PV.planos.get(deId)).some(o => alcanca(o.plano.id, ateId, vistos));
}
const formariaCirculo = (deId, emId) => alcanca(emId, deId);
const emCirculo = p => ondeChega(p).some(o => alcanca(o.plano.id, p.id));

/* ---- a vez ---- */
const trechoDaVez = p => p.escalas.find(e => !e.feita) || null;
const idDoTrecho = p => { const e = trechoDaVez(p); return e ? e.id : null; };
const planosEsperados = p => planosQueChegam(p.id, idDoTrecho(p)).filter(q => q.estado !== "pousou");
/* Chegou a vez de decidir passos? So os que ele ainda nao deixou para depois. */
function vezPendente(p) {
  if (p.estado !== "em_voo" || planosEsperados(p).length) return null;
  const e = trechoDaVez(p), passos = passosAbertos(p.id, e ? e.id : null).filter(i => !i.depois);
  return passos.length ? { escala: e ? e.id : null, nome: e ? e.nome : p.destino, passos } : null;
}

/* ---- decolar ---- */
/* Um rascunho pode decolar se tem escala ou se algum plano que chega nele ja voou (ou tambem pode). */
function prontoParaDecolar(p, vistos = new Set()) {
  if (p.final || p.escalas.length) return true;
  if (vistos.has(p.id)) return false;
  vistos.add(p.id);
  return planosQueChegam(p.id).some(q => q.estado !== "rascunho" || prontoParaDecolar(q, vistos));
}
/* Os rascunhos que chegam em p, em todos os niveis: os que sobem com ele e os que ainda nao podem. */
function decolamJunto(p) {
  const vao = [], ficam = [], vistos = new Set([p.id]);
  (function descer(id) {
    for (const q of planosQueChegam(id)) {
      if (q.estado !== "rascunho" || vistos.has(q.id)) continue;
      vistos.add(q.id);
      if (!prontoParaDecolar(q)) { ficam.push(q); continue; }
      vao.push(q);
      descer(q.id);
    }
  })(p.id);
  return { vao, ficam };
}

/* ---- quanto do voo ja foi percorrido, de 0 a 1 ---- */
/* Cada escala e um trecho (mais o ultimo, ate o destino). No trecho da vez, contam os passos e
   tarefas feitos e o progresso dos planos que chegam nele (rascunho nao conta). */
function progressoDoPlano(p, vistos = []) {
  if (p.estado === "pousou") return 1;
  if (vistos.includes(p.id)) return 0;
  const trecho = idDoTrecho(p), caminho = [...vistos, p.id];
  const partes = [...acoesDoPlano(p.id, trecho).map(a => ({ peso: milhasDe(a), feito: a.feitoEm ? 1 : 0 })),
    ...planosQueChegam(p.id, trecho).filter(q => q.estado !== "rascunho").map(q => ({ peso: pesoDoVoo(q), feito: progressoDoPlano(q, caminho) }))];
  const total = partes.reduce((a, x) => a + x.peso, 0);
  const parcial = total ? partes.reduce((a, x) => a + x.peso * x.feito, 0) / total * 0.85 : 0;
  return Math.min(1, (p.escalas.filter(e => e.feita).length + parcial) / (p.escalas.length + 1));
}
/* Um plano que chega pesa a soma das milhas das tarefas dele, e nunca menos que uma tarefa media. */
const pesoDoVoo = q => Math.max(250, acoesDoPlano(q.id).reduce((a, x) => a + milhasDe(x), 0));
/* Milhas ja voadas pelo plano (milhasVoadas, rotas.js, e a da tarefa): tarefas feitas do plano e de todo plano (fora rascunho) que chega nele, em qualquer nivel.
   `vistos` e um so para a conta inteira: o plano que chega por dois caminhos (losango) conta uma vez. */
function milhasVoadasDoPlano(p, vistos = new Set()) {
  if (!p || vistos.has(p.id)) return 0;
  vistos.add(p.id);
  return acoesDoPlano(p.id).filter(a => a.feitoEm).reduce((s, a) => s + milhasDe(a), 0)
    + planosQueChegam(p.id).filter(q => q.estado !== "rascunho").reduce((s, q) => s + milhasVoadasDoPlano(q, vistos), 0);
}

/* ---- listas e revisao ---- */
/* Em voo e sem chegar em outro plano em voo. Num circulo, um dos planos entra, para nenhum sumir. */
function planosPrincipais() {
  const voando = planosVivos(), vistos = new Set();
  const marcar = p => { if (vistos.has(p.id)) return; vistos.add(p.id); planosQueChegam(p.id).filter(q => q.estado === "em_voo").forEach(marcar); };
  const saida = voando.filter(p => !ondeChega(p).some(o => o.plano.estado === "em_voo"));
  saida.forEach(marcar);
  for (const p of voando) if (!vistos.has(p.id)) { saida.push(p); marcar(p); }
  return saida;
}
/* Nenhuma tarefa para fazer e nenhum plano em voo a caminho. Passo, rascunho e um plano que espera
   por este (circulo) nao contam. */
function semAndamento(p) {
  return p.estado === "em_voo" && !acoesDoPlano(p.id).some(a => !a.feitoEm && ["entrada", "proximas", "aguardando"].includes(a.lista))
    && !planosEsperados(p).some(q => q.estado === "em_voo" && !alcanca(p.id, q.id));
}
/* Passos que nada mais vai lembrar: adiados, de escala ja concluida ou sem escala antes da hora. */
function passosParados() {
  return planosVivos().map(plano => {
    const feitas = new Set(plano.escalas.filter(e => e.feita).map(e => e.id)), vez = trechoDaVez(plano);
    return { plano, itens: passosAbertos(plano.id).filter(i => i.depois || feitas.has(i.escala) || (vez && !escalaValida(plano, i.escala))) };
  }).filter(x => x.itens.length);
}
/* O item guardado num processo vivo (processos.js) tambem mora em "origem", sem plano: esse nao esta perdido. */
const itensSemPlano = () => [...PV.itens.values()].filter(i => (i.lista === "passo" || i.lista === "origem") && !PV.planos.has(i.plano)
  && !(i.lista === "origem" && PV.processos.has(i.processo)));

const naoPousaram = l => l.filter(q => q.estado !== "pousou");
function faltaNaEscala(p, escalaId) {
  return { planos: naoPousaram(planosQueChegam(p.id, escalaId)), abertos: acoesDoPlano(p.id, escalaId).filter(i => !i.feitoEm).length, vazio: false };
}
function faltaNoPlano(p) {
  const acoes = acoesDoPlano(p.id), planos = planosQueChegam(p.id);
  return { planos: naoPousaram(planos), abertos: acoes.filter(i => !i.feitoEm).length, vazio: !p.escalas.length && !acoes.length && !planos.length };
}

/* ---- passo <-> tarefa ---- */
/* As datas de "virar tarefa" (do passo, aqui; do item de lista, em listas-acoes.js). escolha: { modo: "sem" | "hoje" |
   "data", dia, hora }. Devolve { erro: "" ou a mensagem, datas: { hoje, dia, quando } }. So com hora a tarefa toca. */
function datasDaEscolha(escolha, agoraMs = agora()) {
  const e = escolha || {}, hoje = diaISO(new Date(agoraMs)), datas = { hoje: null, dia: null, quando: null };
  if (e.modo === "hoje") datas.hoje = hoje;
  if (e.modo === "data") {
    if (!e.dia) return { erro: "Escolha o dia.", datas };
    if (e.dia < hoje) return { erro: "Escolha um dia que ainda não passou.", datas };
    if (e.hora) {
      datas.quando = `${e.dia}T${e.hora}`;
      if (msDoQuando(datas.quando) <= agoraMs) return { erro: "Escolha um horário que ainda não passou.", datas };
    } else datas.dia = e.dia;
  }
  return { erro: "", datas };
}
/* escolha: { modo, dia, hora, alarme }. Devolve "" ou a mensagem de erro; com erro, nada muda. */
function virarTarefa(it, escolha, agoraMs = agora()) {
  if (!it || it.lista !== "passo" || it.feitoEm) return PASSO_MUDOU;
  const { erro, datas } = datasDaEscolha(escolha, agoraMs);
  if (erro) return erro;
  Object.assign(it, datas, { lista: "proximas" });
  if (datas.quando) it.alarme = escolha.alarme || "lembrete"; else delete it.alarme;
  delete it.depois;
  return "";
}
function voltarAPasso(it) {
  Object.assign(it, { lista: "passo", hoje: null, dia: null, quando: null, sapo: false, bloco: null, avisarAntes: null });
  delete it.alarme; delete it.prazo;  // o passo nunca tem prazo
}

/* ---- item <-> plano ---- */
/* Ao virar plano, o item so continua na lista se ainda fizer falta ali: tem data marcada no futuro,
   espera alguem ou e material de consulta. A estrela (`hoje`) nao e data marcada. */
function ficaNaLista(it, agoraMs = agora()) {
  if (it.lista === "aguardando" || it.lista === "referencia") return true;
  if (!ATIVAS.includes(it.lista)) return false;
  return msDoQuando(it.quando) > agoraMs || !!(it.dia && it.dia > diaISO(new Date(agoraMs)));
}
function levarParaOPlano(it, planoId, agoraMs = agora()) {
  if (typeof lembrarDaLista === "function") lembrarDaLista(it);  // o item de Um dia continua nela, com a marca do plano
  const fica = ficaNaLista(it, agoraMs);
  it.antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null };
  if (!fica) it.lista = "origem";
  it.plano = planoId;
  it.escala = null;
  delete it.depois;
}
/* O plano vai ser apagado: o item volta para onde estava. Nao mexe se ele ja foi desligado do plano. */
function devolverDoPlano(it, planoId) {
  if (!it || it.plano !== planoId || !it.antes) return false;
  const { lista, plano, escala } = it.antes, existe = !!plano && plano !== planoId && PV.planos.has(plano);
  it.plano = existe ? plano : null;
  it.escala = existe ? escala : null;
  if (it.lista === "origem") it.lista = lista === "passo" && !existe ? "entrada" : lista;
  delete it.antes;
  return true;
}
