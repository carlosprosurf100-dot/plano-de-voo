"use strict";
/* semdata.js (5.5): o bloco "Sem data" do Hoje mostra uma tarefa sem data por vez, para ela nao ficar esquecida. So a
   escolha e o que ainda aparece; o cartao mora no telas-hoje.js.

   - Entram: Proximas e Aguardando sem dia, lembrete, prazo nem estrela (a mae com passo aberto da o lugar ao passo da
     vez, se ela e o passo estao sem data) e, de cada plano em voo, so a proxima acao (passo ou tarefa).
   - Rodizio: nenhuma se repete antes de passarem todas; a importante e a parada ha 30 dias tem mais chance.
   - A vez troca a cada abertura do app (do zero, ou na volta depois de LB_FORA, como as lembrancas) e no "Ver outra".
   - Nada vai para o banco: a da vez e as ja vistas ficam so no aparelho (SD e uma copia no localStorage). */

const SD_DIA_MS = 86400000;
const SD_PARADA_MS = 30 * SD_DIA_MS;
const SD_CHAVE = "pv:semdata";
const SD_LISTAS = ["proximas", "aguardando"];
const SD_APOIO = ["referencia", "colecao"];  // no plano, material de apoio, nao um passo por fazer
const SD_FORA = ["entrada", "umdia", "referencia", "colecao", "lixo", "feito"];  // a mae numa delas segura o passo fora

/* Sem armazenamento (o MCP, o navegador bloqueado) ou estragado: vazio. */
function sdDoAparelho() {
  try { const v = JSON.parse(localStorage.getItem(SD_CHAVE) || "null") || {}; return { id: typeof v.id === "string" ? v.id : null, vistos: lbIds(v.vistos) }; }
  catch (e) { return { id: null, vistos: [] }; }
}
function sdGuardarNoAparelho() {
  try { localStorage.setItem(SD_CHAVE, JSON.stringify({ id: SD.id, vistos: SD.vistos })); } catch (e) { /* vale so nesta pagina */ }
}
/* A da vez, as ja mostradas na rodada (na ordem), a vez pedida (abrir do zero ja pede) e quando saiu da tela. */
const SD = Object.assign({ pedida: true, saiuEm: 0 }, sdDoAparelho());

/* ---- quem entra ---- */
const semDataLivre = i => !i.dia && !i.quando && !i.prazo && !i.hoje && !i.feitoEm;
/* A proxima acao do plano, passo ou tarefa (o passo que virou tarefa continua no lugar dele): a primeira aberta, nas
   escalas por fazer em ordem e depois sem escala. A nota de referencia e o item de lista sao apoio do plano: nao contam. */
function sdProximaAcao(plano) {
  for (const id of [...plano.escalas.filter(e => !e.feita).map(e => e.id), null]) {
    const acao = acoesDoPlano(plano.id, id).find(i => !i.feitoEm && !SD_APOIO.includes(i.lista));
    if (acao) return acao;
  }
  return null;
}
/* A tarefa (ou o passo dela: vale a escala da mae) de um plano em voo, fora de escala concluida. */
function sdPresaAoPlano(i) {
  const plano = planoVivoDe(i);
  if (!plano || plano.estado !== "em_voo") return false;
  const escala = escalaValida(plano, (i.plano ? i : maeDe(i)).escala);
  return !plano.escalas.some(e => e.id === escala && e.feita);
}
function candidatosSemData(itens = [...PV.itens.values()]) {
  const todos = [...itens], naLista = i => SD_LISTAS.includes(i.lista);
  const maeDoPasso = i => (i.pai ? acharItem(i.pai) : null);  // acha tambem a do lixo, que o maeDe esconde
  /* a data ou a estrela da mae ja agenda o passo da vez dela (o Hoje o mostra): passo so entra se os dois estao livres */
  const livre = i => { const mae = maeDoPasso(i); return semDataLivre(i) && (!mae || semDataLivre(mae)); };
  /* a lista e conferida de novo depois da troca: o passo da vez pode estar na Entrada ou no Um dia. O passo de um passo
     do plano so entra pelo plano, e o de uma mae de lista que fica de fora nao entra. A tarefa de um plano em voo (ou o
     passo dela) tambem so entra pelo plano, quando e a proxima acao dele; a que sobrou de uma escala ja concluida, que a
     caminhada do plano pula, segue a lista */
  const tarefas = trocarMaesPelaVez(todos.filter(i => naLista(i) && !i.feitoEm), todos, { soLiberados: true }).filter(i => {
    const mae = maeDoPasso(i);
    return naLista(i) && !sdPresaAoPlano(i) && !(mae && (mae.lista === "passo" || SD_FORA.includes(mae.lista)));
  });
  /* a proxima acao com passos dentro dela da o lugar ao passo da vez; ela e o passo tem de estar numa lista que entra */
  const serve = i => i.lista === "passo" || naLista(i);
  const doPlano = planosVivos().map(sdProximaAcao).filter(a => a && serve(a))
    .map(a => passoDaVez(a.id, todos) || a).filter(serve);
  return [...new Map([...tarefas, ...doPlano].filter(livre).map(i => [i.id, i])).values()];
}

/* ---- o sorteio ---- */
const pesoSemData = (i, agoraMs) => 1 + (i.importante ? 1 : 0) + (agoraMs - Math.max(i.mudado || 0, i.criado || 0) >= SD_PARADA_MS ? 1 : 0);
/* { id, vistos }: sorteia, pelo peso, uma que ainda nao saiu nesta rodada. Passadas todas, a rodada recomeca, sem
   repetir na virada a ultima mostrada. So contas: nao mexe no aparelho. */
function escolherSemData(cands, vistos, sorteio = Math.random, agoraMs = agora()) {
  if (!cands.length) return { id: null, vistos };
  let resto = cands.filter(c => !vistos.includes(c.id)), antes = vistos;
  if (!resto.length) {
    antes = [];
    resto = cands.length > 1 ? cands.filter(c => c.id !== vistos[vistos.length - 1]) : cands;
  }
  let ponto = sorteio() * resto.reduce((s, c) => s + pesoSemData(c, agoraMs), 0);
  const saiu = resto.find(c => (ponto -= pesoSemData(c, agoraMs)) < 0) || resto[resto.length - 1];
  return { id: saiu.id, vistos: antes.concat(saiu.id) };
}

/* ---- na pagina ---- */
/* { item, total } ou null. A da vez fica enquanto ainda entra e ninguem pediu outra. */
function semDataDaVez(agoraMs = agora()) {
  const cands = candidatosSemData();
  if (!cands.length) return null;  // nada muda: a leitura do banco pode nao ter chegado
  let item = SD.pedida ? null : cands.find(c => c.id === SD.id);
  if (!item) {
    const novo = escolherSemData(cands, SD.vistos, Math.random, agoraMs);
    SD.id = novo.id; SD.vistos = novo.vistos; SD.pedida = false;
    sdGuardarNoAparelho();
    item = cands.find(c => c.id === novo.id);
  }
  return { item, total: cands.length };
}
/* O "Ver outra": sorteia de novo agora (com uma so, ela mesma). */
function verOutraSemData() {
  SD.pedida = true;
  return semDataDaVez();
}
/* A tela saiu ou voltou, como no lbAoMudarVisibilidade: a volta depois de LB_FORA pede outra e devolve true. */
function sdAoMudarVisibilidade(estado, agoraMs) {
  if (estado === "hidden") { SD.saiuEm = agoraMs; return false; }
  if (estado !== "visible") return false;
  const voltou = SD.saiuEm > 0 && agoraMs - SD.saiuEm >= LB_FORA;
  SD.saiuEm = 0;
  if (voltou) SD.pedida = true;
  return voltou;
}
