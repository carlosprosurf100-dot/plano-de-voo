"use strict";
/* listas.js: as regras das listas (filmes, ideias, links...). So contas sobre os dados, sem tela e sem banco.

   Uma lista e a chave cfg["lista.<id>"] = { nome, ordem, ver, relembrar, colunas: [{ id, nome }], criada }. O item da
   lista e um item comum do app, com quatro campos soltos: `colecao` (o id da lista), `coluna` (o id da coluna do
   quadro), `dentroDe` (o id do item que o contem) e `ordemLista` (a posicao entre os irmaos; sem ela vale `criado`).
   Nada aqui grava: quem muda os dados e listas-acoes.js, e as telas so mostram o que estas funcoes respondem. */

const LISTA_UMDIA = "umdia";
const LISTA_NOME_MAX = 60;
const LISTA_COLUNAS = [2, 6];  // o minimo e o maximo de colunas; a ultima e a dos feitos
const LISTA_NIVEIS_MAX = 5;    // item dentro de item: no maximo 5 niveis
const LISTA_FORMATOS = ["lista", "tick", "quadro", "arvore"];
const LISTA_DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const listaColunasPadrao = () => [{ id: "ideia", nome: "Ideia" }, { id: "andamento", nome: "Em andamento" }, { id: "feito", nome: "Feito" }];

const ehObjetoSolto = v => !!v && typeof v === "object" && !Array.isArray(v);
const listaTextoOuVazio = v => (typeof v === "string" ? v.trim() : "");
/* As colunas guardadas se valem inteiras (2 a 6, cada uma com id e nome, sem id repetido); senao, as tres de fabrica. */
function listaColunasValidas(cols) {
  if (!Array.isArray(cols) || cols.length < LISTA_COLUNAS[0] || cols.length > LISTA_COLUNAS[1]) return listaColunasPadrao();
  const lidas = cols.map(c => (ehObjetoSolto(c) ? { id: listaTextoOuVazio(c.id), nome: listaTextoOuVazio(c.nome) } : { id: "", nome: "" }));
  return lidas.every(c => c.id && c.nome) && new Set(lidas.map(c => c.id)).size === lidas.length ? lidas : listaColunasPadrao();
}

/* As listas vivas, em ordem, como { id, nome, ordem, ver, relembrar, colunas, criada }. Campo que falta ou e invalido
   toma o padrao. Valor null (ou que nao e objeto) apaga a lista, menos "umdia": ela existe sempre e o nome nao muda. */
function listasCompletas() {
  const cfg = PV.cfg || {}, mapa = new Map();
  const ler = (id, v, base) => {
    const nome = listaTextoOuVazio(v.nome).slice(0, LISTA_NOME_MAX);
    return { id, nome: id === LISTA_UMDIA ? "Um dia" : nome || "Sem nome", ordem: Number.isFinite(v.ordem) ? v.ordem : base.ordem,
      ver: LISTA_FORMATOS.includes(v.ver) ? v.ver : "tick", relembrar: typeof v.relembrar === "boolean" ? v.relembrar : base.relembrar,
      colunas: listaColunasValidas(v.colunas), criada: Number.isFinite(v.criada) ? v.criada : 0 };
  };
  mapa.set(LISTA_UMDIA, ler(LISTA_UMDIA, {}, { ordem: 0, relembrar: true }));
  for (const chave of Object.keys(cfg)) {
    if (!chave.startsWith("lista.")) continue;
    const id = chave.slice(6), v = cfg[chave];
    if (!id) continue;
    if (!ehObjetoSolto(v)) { if (id !== LISTA_UMDIA) mapa.delete(id); continue; }
    mapa.set(id, ler(id, v, { ordem: id === LISTA_UMDIA ? 0 : 99, relembrar: id === LISTA_UMDIA }));
  }
  return [...mapa.values()].sort((a, b) => (a.ordem - b.ordem) || String(a.nome).localeCompare(String(b.nome)));
}
const listaPorId = id => (id ? listasVisiveis().find(l => l.id === id) || null : null);

/* ---- de que lista e o item ---- */
function listaDoItemEm(it, vivas) {
  if (!it || it.lista === "lixo") return "";
  const c = typeof it.colecao === "string" ? it.colecao : "";
  if (c && vivas.has(c)) return c;
  if (it.lista === "colecao" && !PV.donoDe.has(it.id)) return LISTA_UMDIA;  // a lista dele sumiu (a de outra pessoa nao cai aqui): aparece em "Um dia", nunca some
  if (it.lista === LISTA_UMDIA && !it.pai) return LISTA_UMDIA;  // com `pai` e passo de outra tarefa
  return "";
}
const listaDoItem = it => listaDoItemEm(it, new Set(listasVisiveis().map(l => l.id)));
/* Chamada logo antes de o item sair de "umdia" (concluir, varrer, virar tarefa, mudar de lista, lixo): sem de cima e sem
   lista viva, grava `colecao = "umdia"` para ele continuar na lista dele depois. Passo de tarefa (`pai`) nao e item de lista. */
function lembrarDaLista(it) {
  if (it && it.lista === LISTA_UMDIA && !it.pai && listaDoItem(it) === LISTA_UMDIA) it.colecao = LISTA_UMDIA;
}
/* A lista viva para onde o item volta do lixo como "so item" ("" = nao volta para lista: vai para Proximas acoes). */
const listaDeVoltaDoLixo = it => (it && it.eraItem && typeof it.colecao === "string" && listaPorId(it.colecao) ? it.colecao : "");
/* Do lixo: se o item era so item e a lista dele vive, volta para ela, aberto ("umdia" volta para Um dia). Tira a marca
   `eraItem` de qualquer jeito. Muda o item no lugar (quem chama grava) e devolve o id da lista, ou "" quando nao
   voltou para lista nenhuma: ai quem chama o manda para Proximas acoes, como sempre. */
function devolverAoLugarDoLixo(it) {
  const para = listaDeVoltaDoLixo(it);
  delete it.eraItem;
  if (para) Object.assign(it, { lista: para === LISTA_UMDIA ? LISTA_UMDIA : "colecao", feitoEm: null });
  return para;
}

/* ---- em que situacao o item esta (a primeira regra que servir vale) ---- */
/* O plano que nasceu do item, se o elo esta vivo dos dois lados: plano que nao e rascunho, origem, o `plano` e o `antes`
   do item. O item que o dono ja tirou do plano deixou de ser plano. */
function listaPlanoDoItem(it) {
  const p = it && it.plano ? PV.planos.get(it.plano) : null;
  return p && p.estado !== "rascunho" && p.origem === it.id && it.antes ? p : null;
}
const listaProcessoDoItem = it => (it && it.lista === "origem" && it.processo ? PV.processos.get(it.processo) || null : null);
/* O item de Um dia concluido e guardado pela arrumacao (lista "feito" com a marca eraItem) continua so item, ticado. */
function situacaoNaLista(it) {
  if (listaPlanoDoItem(it)) return "plano";
  if (listaProcessoDoItem(it)) return "processo";
  if (it.lista === "colecao" || it.lista === LISTA_UMDIA || (it.lista === "feito" && it.eraItem)) return "item";
  if (it.lista === "referencia") return "anotacao";
  return "tarefa";
}
/* A tarefa e uma ocorrencia de uma serie que ainda vai ter a proxima (a mesma conta da etiqueta, em recorrencia.js). */
function listaSeRepete(it) {
  const s = serieDoItem(it);
  return !!s && (!ehDataISO(s.ate) || proximasDatas(s.regra, it.serie.data, s.ate, 1).length > 0);
}
/* Ticado, sem gravar: feito (menos a ocorrencia de uma repeticao que segue), o plano que pousou ou o processo resolvido. */
function ticadoNaLista(it) {
  const plano = listaPlanoDoItem(it), proc = listaProcessoDoItem(it);
  return (!!it.feitoEm && !listaSeRepete(it)) || (!!plano && plano.estado === "pousou") || (!!proc && proc.estado === "resolvido");
}
/* A coluna do quadro: a ultima se esta ticado; senao a guardada; se ela nao existe mais, a primeira. O aberto nunca
   aparece na ultima, a dos feitos: guardado nela (as colunas mudaram de ordem), vale como coluna apagada. */
function colunaMostrada(it, lista) {
  const cols = lista.colunas, ultima = cols[cols.length - 1].id;
  if (ticadoNaLista(it)) return ultima;
  return it.coluna !== ultima && cols.some(c => c.id === it.coluna) ? it.coluna : cols[0].id;
}

/* "sex, 25/12", com ", 15:00" se ha hora; "hoje" e "amanhã"; o ano (2 letras) so quando nao e o de hoje. Sem fuso: so contas de calendario. */
function listaDataDaMarca(texto, agoraMs) {
  const [a, m, d] = String(texto).slice(0, 10).split("-").map(Number), h = new Date(agoraMs);
  const hoje = Date.UTC(h.getFullYear(), h.getMonth(), h.getDate()), alvo = Date.UTC(a, m - 1, d);
  const dif = Math.round((alvo - hoje) / 864e5), hora = String(texto).length >= 16 ? ", " + String(texto).slice(11, 16) : "";
  if (dif === 0) return "hoje" + hora;
  if (dif === 1) return "amanhã" + hora;
  return `${LISTA_DIAS[new Date(alvo).getUTCDay()]}, ${dois(d)}/${dois(m)}${a !== h.getFullYear() ? "/" + String(a).slice(2) : ""}${hora}`;
}
/* A marca do item: o que ele virou. "" para o item que nao virou nada (so ele entra no relembrar). */
function marcaNaLista(it, agoraMs = agora()) {
  const sit = situacaoNaLista(it), plano = listaPlanoDoItem(it);
  if (sit === "plano") return `plano de voo · ${Math.round(progressoDoPlano(plano) * 100)}%`;
  if (sit === "processo") return "processo";
  if (sit === "anotacao") return "anotação";
  if (sit !== "tarefa") return "";
  if (it.lista === "passo") return "passo do plano";
  if (it.lista === "aguardando") return "aguardando";
  if (listaSeRepete(it)) return "tarefa · se repete";
  const quando = it.quando && /^\d{4}-\d{2}-\d{2}/.test(String(it.quando)) ? it.quando : "", dia = it.dia && /^\d{4}-\d{2}-\d{2}/.test(String(it.dia)) ? it.dia : "";
  if (quando || dia) return "tarefa · " + listaDataDaMarca(quando || dia, agoraMs);
  const prazo = typeof diaDoPrazo === "function" && diaDoPrazo(it) ? String(it.prazo) : "";
  return prazo ? "tarefa · até " + listaDataDaMarca(prazo, agoraMs) : "tarefa";
}

/* ---- a ordem e a arvore ---- */
/* A posicao entre os irmaos: `ordemLista`; sem ela, o `criado`. */
const chaveDaLista = i => (typeof i.ordemLista === "number" && isFinite(i.ordemLista) ? i.ordemLista : i.criado || 0);
const compararNaLista = (a, b) => (chaveDaLista(a) - chaveDaLista(b)) || ((a.criado || 0) - (b.criado || 0)) || String(a.id).localeCompare(String(b.id));

/* A arvore da lista: { raizes, nos: id -> { it, nivel, filhos }, pai: id -> id do de cima }. O de cima que saiu da lista
   (outra lista, lixo, nao existe) ou que forma um circulo nao vale: o item aparece na raiz. No circulo, o primeiro na
   ordem vira raiz. Todo item da lista aparece uma vez so. */
function listaArvore(listaId) {
  const vivas = new Set(listasVisiveis().map(l => l.id));
  const membros = [...PV.itens.values()].filter(i => listaDoItemEm(i, vivas) === listaId).sort(compararNaLista);
  const por = new Map(membros.map(i => [i.id, i])), pai = new Map();
  for (const i of membros) if (typeof i.dentroDe === "string" && i.dentroDe !== i.id && por.has(i.dentroDe)) pai.set(i.id, i.dentroDe);
  for (const i of membros) {  // o primeiro de um circulo (na ordem) perde o de cima
    const visto = new Set([i.id]);
    for (let p = pai.get(i.id); p; p = pai.get(p)) {
      if (p === i.id) { pai.delete(i.id); break; }
      if (visto.has(p)) break;
      visto.add(p);
    }
  }
  const nos = new Map(membros.map(i => [i.id, { it: i, nivel: 0, filhos: [] }])), raizes = [];
  for (const i of membros) (pai.has(i.id) ? nos.get(pai.get(i.id)).filhos : raizes).push(nos.get(i.id));
  const descer = (lista, nivel) => { for (const n of lista) { n.nivel = nivel; descer(n.filhos, nivel + 1); } };
  descer(raizes, 0);
  return { raizes, nos, pai };
}
const listaAchatada = nos => nos.flatMap(n => [n.it, ...listaAchatada(n.filhos)]);
const arvoreDaLista = id => listaArvore(id).raizes;
/* Os itens da lista na ordem em que aparecem: o de cima, os de dentro dele, depois o proximo. */
const itensDaLista = id => listaAchatada(listaArvore(id).raizes);
/* Tudo o que esta dentro do item, em qualquer nivel. */
function dentroNaLista(itemId) {
  const it = PV.itens.get(itemId), lista = it ? listaDoItem(it) : "";
  if (!lista) return [];  // o item nao esta em lista nenhuma
  const no = listaArvore(lista).nos.get(itemId);
  return no ? listaAchatada(no.filhos) : [];
}
/* Do de cima de todos ate o item: a `chaveDaLista` de cada um. Compare com compararCaminhos. arv: a arvore da lista dele,
   quando quem chama ja a montou (montar de novo para cada item de uma lista de centenas leva segundos). */
function caminhoNaLista(it, arv = null) {
  const lista = listaDoItem(it);
  if (!lista) return [];  // o item nao esta em lista nenhuma
  const a = arv || listaArvore(lista), cam = [];
  for (let p = it.id, voltas = 0; p && voltas < 100; p = a.pai.get(p), voltas++) cam.unshift(chaveDaLista(PV.itens.get(p) || it));
  return cam.length ? cam : [chaveDaLista(it)];
}
function compararCaminhos(a, b) {
  for (let k = 0; k < Math.min(a.length, b.length); k++) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}
/* A `ordemLista` nova para soltar o item logo antes de `antesDeId` (null = no fim): a regra de ordemAoSoltar (planos.js).
   null se ficaria no mesmo lugar. */
const ordemListaAoSoltar = (irmaos, id, antesDeId) => ordemAoSoltar(irmaos.map(i => ({ id: i.id, ordem: chaveDaLista(i) })), id, antesDeId);

/* "" se o item pode ficar dentro de `deId` (vazio ou null = sair de dentro de quem estiver); senao o motivo. */
function podeFicarDentro(id, deId) {
  const it = PV.itens.get(id), de = deId ? PV.itens.get(deId) : null;
  if (!it) return "Esse item não existe mais.";
  if (!deId) return "";
  if (deId === id) return "Um item não cabe dentro dele mesmo.";
  if (!de) return "Esse item não existe mais.";
  const lista = listaDoItem(it);
  if (!lista || listaDoItem(de) !== lista) return "Só dá para guardar dentro de um item da mesma lista.";
  const a = listaArvore(lista), meu = a.nos.get(id), dele = a.nos.get(deId);
  if (listaAchatada(meu.filhos).some(f => f.id === deId)) return "Esse item está dentro dele: não dá para inverter.";
  const altura = n => 1 + Math.max(0, ...n.filhos.map(altura));
  if (dele.nivel + 1 + altura(meu) > LISTA_NIVEIS_MAX) return `Cabem no máximo ${LISTA_NIVEIS_MAX} níveis de item dentro de item.`;
  return "";
}

/* O primeiro endereco http ou https do titulo ou da nota, sem a pontuacao do fim; "" se nao ha. Nunca javascript: ou data:. */
function enderecoDoItem(it) {
  for (const texto of [it && it.titulo, it && it.nota]) {
    const achado = String(texto || "").match(/https?:\/\/[^\s<>"]+/i);
    if (!achado) continue;
    const url = achado[0].replace(achado[0].includes("(") ? /[.,;:!?'…]+$/ : /[.,;:!?'…)\]]+$/, "");
    if (/^https?:\/\/[^/?#\s]+/i.test(url)) return url;
  }
  return "";
}
