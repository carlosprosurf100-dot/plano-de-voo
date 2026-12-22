"use strict";
/* lembranca.js: a lembranca do dia no Hoje. Ate 2 itens por dia, no total, das listas com o Relembrar ligado: cada lista
   na ordem dela, um a um, e as listas se revezam na ordem da fileira. No dia seguinte vem os proximos, com ou sem toque;
   no fim da lista, recomeca. So a escolha e o que ainda aparece: o cartao mora no telas-hoje.js.

   - A escolha fica em cfg.lembranca = { dia, ids, dispensados, ultimaLista, ultimos: { <lista>: { id, caminho } } }: o dia
     escolhido, os itens dele, os que levaram Agora nao, a ultima lista que teve a vez e, por lista, o ultimo item
     mostrado com o lugar dele (caminhoNaLista). Fica no banco: os mesmos itens em todos os aparelhos.
   - escolherLembrancas(estado, hojeISO): a escolha, so contas. Sem sorteio e sem relogio: dois aparelhos com os mesmos
     dados chegam ao mesmo estado. null (nada a gravar) sem nada para lembrar, ou se o dia guardado e hoje ou depois.
   - lembrarSePuder(agoraMs): o primeiro aparelho que abre no dia escolhe e grava; na nuvem, so com o banco recem-lido.
     So o app com tela (aoMudarDados e a virada do dia, acoes.js): o MCP nao carrega o acoes.js.
   - lembrancasDeHoje(): o que o cartao mostra. dispensarLembranca(id): o Agora nao. */

const LB_POR_DIA = 2;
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
const lbIds = v => (Array.isArray(v) ? v.filter(x => typeof x === "string" && x) : []);
/* cfg.lembranca lida com cuidado: o que falta ou e estranho vale como vazio. */
function lbLer(v) {
  const e = ehObjetoSolto(v) ? v : {}, ultimos = {};
  if (ehObjetoSolto(e.ultimos)) for (const [lista, u] of Object.entries(e.ultimos))
    if (ehObjetoSolto(u) && typeof u.id === "string" && Array.isArray(u.caminho) && u.caminho.every(Number.isFinite)) ultimos[lista] = { id: u.id, caminho: u.caminho.slice() };
  return { dia: ehDataISO(e.dia) ? e.dia : "", ids: lbIds(e.ids), dispensados: lbIds(e.dispensados), ultimaLista: typeof e.ultimaLista === "string" ? e.ultimaLista : "", ultimos };
}
/* O primeiro candidato depois do ultimo mostrado da lista, dando a volta no fim, que ainda nao saiu hoje. O lugar do
   ultimo: o de agora, se ele ainda esta na lista; senao o guardado (ele foi para o lixo ou para outra lista). */
function lbProximo(listaId, cands, ultimo, ja) {
  let depois = [];
  if (ultimo) {
    const it = acharItem(ultimo.id), ref = { id: ultimo.id, caminho: it && listaDoItem(it) === listaId ? caminhoNaLista(it) : ultimo.caminho };
    depois = cands.filter(c => lbComparar(c, ref) > 0);
  }
  return depois.concat(cands).find(c => !ja.includes(c.id)) || null;
}
/* O estado novo do dia hojeISO, ou null. A vez comeca na lista depois de ultimaLista, na ordem da fileira; a lista sem
   nada para lembrar (ou com o Relembrar desligado) perde a vez. Com uma lista so, os 2 saem dela; nunca o mesmo duas vezes. */
function escolherLembrancas(estado, hojeISO) {
  const e = lbLer(estado);
  if (e.dia && e.dia >= hojeISO) return null;  // hoje ja foi escolhido (ou o dia guardado nem chegou neste relogio)
  const fileira = listasCompletas(), vez = [];
  for (const L of fileira) if (L.relembrar) { const cands = lbCandidatos(L.id); if (cands.length) vez.push({ L, cands }); }
  if (!vez.length) return null;  // sem nada para lembrar nao grava: o item guardado mais tarde no mesmo dia ainda entra
  const depoisDe = fileira.findIndex(l => l.id === e.ultimaLista);
  const k = Math.max(0, vez.findIndex(v => fileira.indexOf(v.L) > depoisDe));  // depois da ultima da fileira, a primeira
  const ids = [], ultimos = Object.assign({}, e.ultimos);
  let ultimaLista = e.ultimaLista;
  for (let t = 0; t < LB_POR_DIA * vez.length && ids.length < LB_POR_DIA; t++) {
    const { L, cands } = vez[(k + t) % vez.length], prox = lbProximo(L.id, cands, ultimos[L.id], ids);
    if (!prox) continue;
    ids.push(prox.id);
    ultimos[L.id] = { id: prox.id, caminho: prox.caminho };
    ultimaLista = L.id;
  }
  return { dia: hojeISO, ids, dispensados: [], ultimaLista, ultimos };
}

/* ---- na pagina ---- */
/* Escolhe e grava a lembranca de hoje, se ninguem escolheu ainda. Na nuvem, so com o banco lido ha pouco
   (bancoLidoHaPouco, recorrencia.js): o celular abre com o que estava no aparelho, e outro aparelho ja pode ter escolhido
   (gravar por cima trocaria os itens do dia). A escolha olha cfg.lembranca, que toda leitura traz inteira, mesmo a
   cortada em 1.000 tarefas: por isso a hora da leitura, e nao dadosFrescos. Com a leitura velha, le de novo
   (lnPedirLeitura, listas-nome.js), e a resposta cai no aoMudarDados, que chama de novo. true se gravou. */
function lembrarSePuder(agoraMs = agora()) {
  if (!PV.pronto || PV.precisaEntrar) return false;
  const novo = escolherLembrancas(PV.cfg && PV.cfg.lembranca, diaISO(new Date(agoraMs)));
  if (!novo) return false;
  if (!bancoLidoHaPouco(agoraMs)) { lnPedirLeitura(agoraMs); return false; }
  Banco.cfg({ lembranca: novo });
  return true;
}
/* Os itens do cartao, na ordem da escolha: so os de hoje que ainda existem e ainda entram, menos os do Agora nao. Sem
   escolha de hoje (a virada do dia, antes de escolher), nada. */
function lembrancasDeHoje(hojeISO = diaISO()) {
  const e = lbLer(PV.cfg && PV.cfg.lembranca);
  if (e.dia !== hojeISO) return [];
  return e.ids.filter(id => !e.dispensados.includes(id)).map(id => acharItem(id)).filter(it => it && lbAindaEntra(it));
}
/* O Agora nao: o item sai do cartao ate a proxima volta da lista dele (a vez ja passou por ele), e outro nao entra no
   lugar. Vale em todos os aparelhos. Recusa com a mensagem para a pessoa; da certo, devolve { rastro }
   (desfazerLista(rastro) o traz de volta). */
function dispensarLembranca(id, hojeISO = diaISO()) {
  const guardado = PV.cfg && PV.cfg.lembranca, e = lbLer(guardado);
  if (e.dia !== hojeISO || !e.ids.includes(id) || e.dispensados.includes(id)) laErro("Essa lembrança já mudou.");
  const novo = Object.assign(copia(guardado), { dispensados: e.dispensados.concat(id) });
  const { rastro } = laComRastro(() => Banco.cfg({ lembranca: novo }));
  return { rastro };
}
