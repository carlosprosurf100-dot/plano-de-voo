"use strict";
/* lembranca.js: a lembranca no Hoje. 2 itens de cada vez, no total, das listas com o Relembrar ligado: cada lista na
   ordem dela, um a um, e as listas se revezam na ordem da fileira; no fim da lista, recomeca. Os cartoes trocam a cada
   abertura do app: ao abrir do zero, ou na volta depois de LB_FORA (15 min) ou mais fora. So a escolha e o que ainda
   aparece: o cartao mora no telas-hoje.js.

   - A fila fica em cfg.lembranca = { ultimaLista, ultimos: { <lista>: { id, caminho } } }: a ultima lista que teve a vez
     e, por lista, o ultimo item mostrado com o lugar dele (caminhoNaLista). Fica no banco: o PC e o celular seguem a
     mesma fila, um continua de onde o outro parou. A 4.9 gravava tambem dia, ids e dispensados: a leitura os ignora, e a proxima gravacao os tira.
   - Os cartoes da vez e os Agora nao ficam no aparelho (LB, e uma copia dos ids no localStorage): cada aparelho mostra
     os seus, e a fila que chega de outro aparelho nao troca o que esta na tela. Abrir do zero mostra os da ultima vez
     ate a vez nova chegar, no mesmo lugar; sem internet, eles ficam.
   - escolherLembrancas(estado): a escolha, so contas. Sem sorteio e sem relogio: dois aparelhos com os mesmos dados
     chegam ao mesmo estado. null (nada a gravar) sem nada para lembrar.
   - lembrarSePuder(agoraMs): com a vez pedida, escolhe e grava; na nuvem, so com o banco recem-lido. So o app com tela
     (aoMudarDados e a volta para a tela, acoes.js): o MCP nao carrega o acoes.js.
   - lbAoMudarVisibilidade(estado, agoraMs): a saida e a volta da tela; a volta depois de LB_FORA pede a vez.
   - lembrancasDaVez(): o que o cartao mostra. dispensarLembranca(id): o Agora nao; voltarLembranca(id): o Desfazer. */

const LB_POR_VEZ = 2;
const LB_FORA = 15 * 60000;  // fora da tela por 15 min ou mais: a volta conta como abertura
const LB_CHAVE = "pv:lembranca";  // os cartoes da vez neste aparelho, so os ids
const lbIds = v => (Array.isArray(v) ? v.filter(x => typeof x === "string" && x) : []);
/* Os cartoes guardados no aparelho. Sem armazenamento (o MCP, o navegador bloqueado) ou estragado: nenhum. O lugar.js,
   que tem o lerDoAparelho, carrega depois deste arquivo. */
function lbDoAparelho() {
  try { const v = JSON.parse(localStorage.getItem(LB_CHAVE) || "null") || {}; return { ids: lbIds(v.ids), dispensados: lbIds(v.dispensados) }; }
  catch (e) { return { ids: [], dispensados: [] }; }
}
function lbGuardarNoAparelho() {
  try { localStorage.setItem(LB_CHAVE, JSON.stringify({ ids: LB.ids, dispensados: LB.dispensados })); } catch (e) { /* vale so nesta pagina */ }
}
/* O estado do aparelho: a vez pedida (abrir do zero ja pede), os cartoes da vez, os do Agora nao e quando saiu da tela. */
const LB = Object.assign({ pedida: true, saiuEm: 0 }, lbDoAparelho());
const LB_DATAS = ["hoje", "dia", "quando", "prazo"];  // o item de Um dia com data ja aparece no Hoje e na Agenda

/* ---- quem entra ---- */
/* O so item aberto e sem data: nao ticado e nao virou nada. */
const lbSoItemAberto = it => situacaoNaLista(it) === "item" && !ticadoNaLista(it) && !LB_DATAS.some(k => !!it[k]);
/* Ha, em qualquer nivel de dentro, um item nao ticado: o de cima e so um grupo, e quem aparece sao os de dentro. */
const lbTemAberto = dentro => dentro.some(i => !ticadoNaLista(i));
/* A ordem da lista: o caminho de cada um (caminhoNaLista) e, no empate, o id. */
const lbComparar = (a, b) => compararCaminhos(a.caminho, b.caminho) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/* Os que podem ser lembrados na lista, em ordem: [{ id, it, caminho }]. Uma arvore so para a lista inteira. */
function lbCandidatos(listaId) {
  const arv = listaArvore(listaId), lista = [];
  for (const no of arv.nos.values())
    if (lbSoItemAberto(no.it) && !lbTemAberto(listaAchatada(no.filhos))) lista.push({ id: no.it.id, it: no.it, caminho: caminhoNaLista(no.it, arv) });
  return lista.sort(lbComparar);
}
/* O item escolhido ainda entra: a lista dele vive com o Relembrar ligado, e ele continua so item aberto, sem data e sem
   ninguem aberto dentro. O que virou tarefa (Fazer hoje, Marcar data) sai do cartao. */
function lbAindaEntra(it) {
  const L = listaPorId(listaDoItem(it));
  return !!L && L.relembrar && lbSoItemAberto(it) && !lbTemAberto(dentroNaLista(it.id));
}

/* ---- a escolha ---- */
/* cfg.lembranca lida com cuidado: o que falta ou e estranho vale como vazio. */
function lbLer(v) {
  const e = ehObjetoSolto(v) ? v : {}, ultimos = {};
  if (ehObjetoSolto(e.ultimos)) for (const [lista, u] of Object.entries(e.ultimos))
    if (ehObjetoSolto(u) && typeof u.id === "string" && Array.isArray(u.caminho) && u.caminho.every(Number.isFinite)) ultimos[lista] = { id: u.id, caminho: u.caminho.slice() };
  return { ultimaLista: typeof e.ultimaLista === "string" ? e.ultimaLista : "", ultimos };
}
/* O primeiro candidato depois do ultimo mostrado da lista, dando a volta no fim, que ainda nao saiu nesta vez. O lugar do
   ultimo: o de agora, se ele ainda esta na lista; senao o guardado (ele foi para o lixo ou para outra lista). */
function lbProximo(listaId, cands, ultimo, ja) {
  let depois = [];
  if (ultimo) {
    const it = acharItem(ultimo.id), ref = { id: ultimo.id, caminho: it && listaDoItem(it) === listaId ? caminhoNaLista(it) : ultimo.caminho };
    depois = cands.filter(c => lbComparar(c, ref) > 0);
  }
  return depois.concat(cands).find(c => !ja.includes(c.id)) || null;
}
/* A vez nova, ou null: { ids, ultimaLista, ultimos }. A vez comeca na lista depois de ultimaLista, na ordem da fileira; a
   lista sem nada para lembrar (ou com o Relembrar desligado) perde a vez. Com uma lista so, os 2 saem dela; nunca o
   mesmo duas vezes. */
function escolherLembrancas(estado) {
  const e = lbLer(estado);
  const fileira = listasCompletas(), vez = [];
  for (const L of fileira) if (L.relembrar) { const cands = lbCandidatos(L.id); if (cands.length) vez.push({ L, cands }); }
  if (!vez.length) return null;  // sem nada para lembrar nao grava: o item guardado mais tarde ainda entra
  const depoisDe = fileira.findIndex(l => l.id === e.ultimaLista);
  const k = Math.max(0, vez.findIndex(v => fileira.indexOf(v.L) > depoisDe));  // depois da ultima da fileira, a primeira
  const ids = [], ultimos = Object.assign({}, e.ultimos);
  let ultimaLista = e.ultimaLista;
  for (let t = 0; t < LB_POR_VEZ * vez.length && ids.length < LB_POR_VEZ; t++) {
    const { L, cands } = vez[(k + t) % vez.length], prox = lbProximo(L.id, cands, ultimos[L.id], ids);
    if (!prox) continue;
    ids.push(prox.id);
    ultimos[L.id] = { id: prox.id, caminho: prox.caminho };
    ultimaLista = L.id;
  }
  return { ids, ultimaLista, ultimos };
}

/* ---- na pagina ---- */
/* Com a vez pedida, escolhe os proximos da fila, grava a fila e guarda os cartoes na pagina. Na nuvem, so com o banco
   lido ha pouco (bancoLidoHaPouco, recorrencia.js): o celular abre com o que estava no aparelho, e outro aparelho ja
   pode ter andado a fila. A escolha olha cfg.lembranca, que toda leitura traz inteira, mesmo a cortada em 1.000
   tarefas: por isso a hora da leitura, e nao dadosFrescos. Com a leitura velha, le de novo (lnPedirLeitura,
   listas-nome.js), e a resposta cai no aoMudarDados, que chama de novo; sem internet a leitura nao vem, os cartoes
   ficam e a vez continua pedida. A vez sai de pedida antes de gravar: a gravacao volta pelo aoMudarDados e nao escolhe
   de novo. true se escolheu. */
function lembrarSePuder(agoraMs = agora()) {
  if (!LB.pedida || !PV.pronto || PV.precisaEntrar) return false;
  const novo = escolherLembrancas(PV.cfg && PV.cfg.lembranca);
  if (!novo) return false;
  if (!bancoLidoHaPouco(agoraMs)) { lnPedirLeitura(agoraMs); return false; }
  LB.pedida = false; LB.ids = novo.ids; LB.dispensados = [];
  lbGuardarNoAparelho();
  Banco.cfg({ lembranca: { ultimaLista: novo.ultimaLista, ultimos: novo.ultimos } });
  return true;
}
/* A tela saiu ou voltou (document.visibilityState). A volta depois de LB_FORA ou mais fora pede a vez e devolve true;
   quem chama escolhe (sem nuvem) ou rele o banco (na nuvem, o voltouRede, e o aoMudarDados escolhe). */
function lbAoMudarVisibilidade(estado, agoraMs) {
  if (estado === "hidden") { LB.saiuEm = agoraMs; return false; }
  if (estado !== "visible") return false;
  const voltou = LB.saiuEm > 0 && agoraMs - LB.saiuEm >= LB_FORA;
  LB.saiuEm = 0;
  if (voltou) LB.pedida = true;
  return voltou;
}
/* Os itens do cartao, na ordem da escolha: os da vez que ainda existem e ainda entram, menos os do Agora nao. */
function lembrancasDaVez() {
  return LB.ids.filter(id => !LB.dispensados.includes(id)).map(id => acharItem(id)).filter(it => it && lbAindaEntra(it));
}
/* O Agora nao: o item sai desta tela, e outro nao entra no lugar. So neste aparelho e so nesta vez: a fila ja passou
   por ele, e ele volta na proxima volta da lista. Recusa com a mensagem para a pessoa. */
function dispensarLembranca(id) {
  if (!LB.ids.includes(id) || LB.dispensados.includes(id)) laErro("Essa lembrança já mudou.");
  LB.dispensados = LB.dispensados.concat(id);
  lbGuardarNoAparelho();
  return true;
}
/* O Desfazer do Agora nao: o item volta para o cartao, se ainda e a mesma vez. false se a vez ja mudou. */
function voltarLembranca(id) {
  if (!LB.ids.includes(id) || !LB.dispensados.includes(id)) return false;
  LB.dispensados = LB.dispensados.filter(x => x !== id);
  lbGuardarNoAparelho();
  return true;
}
