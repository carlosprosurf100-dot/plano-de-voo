"use strict";
/* listas-nome.js: o nome da lista na frente guarda direto ("lista filmes, Interestelar"), falado ou escrito.

   - listaPeloNome(texto, listas): a regra, so contas. As palavras se comparam sem acento, maiuscula, pontuacao e um "s"
     do fim. O texto comeca com "lista" (com "na" antes e "de", "da", "do", "das" ou "dos" depois, se quiser); das listas
     cujo nome inteiro vem logo depois, vale a mais comprida (m palavras). Na duvida, nada: quando o nome de outra lista
     contem, em qualquer lugar, as primeiras k palavras ditas depois de "lista", com k > m (igual nao e duvida: com "Um
     dia" e "Fazer um dia empresa", "lista um dia, viajar" vai para Um dia). Sem nada depois do nome, nada. O resto
     guarda os acentos e as maiusculas dele.
   - levarPeloNome(agoraMs): a arrumacao que a pagina faz ao abrir e ao receber dados (aoMudarDados, acoes.js), antes do
     desenho. Leva os itens novos da Caixa de entrada para a lista que ele disse. So o app com tela: o MCP nao carrega o
     acoes.js, e a IA guarda pelo guardar_na_lista, nunca pelo nome.
   - voltarParaEntrada(id): o Voltar para a Entrada da faixa (e o Desfazer do aviso). Devolve o texto original, e a regra
     nao o leva mais.
   - levadosPeloNome(agoraMs): o que a faixa da aba Entrada mostra.

   O item levado guarda `porNome: { texto, em, voltou? }`: o titulo de antes, a hora em que foi levado e se voltou. Na
   duvida, nao move: o item fica na Caixa de entrada, intacto, e a triagem decide. */

const LN_DEPOIS_DE_LISTA = new Set(["de", "da", "do"]);  // "das" e "dos" perdem o "s" e viram estes
const LN_FAIXA_MS = 2 * 864e5;  // a faixa da Entrada mostra o que foi levado nos ultimos 2 dias
const LN_ESPERA_DA_LEITURA = 30000;  // o mesmo prazo de dados frescos do banco (VALIDADE_DOS_DADOS)
let lnPediuLeituraEm = 0;

/* ---- a regra ---- */
/* As palavras do texto: a chave (sem acento, minuscula, sem um "s" do fim) e onde cada uma acaba no original. */
function lnPalavras(texto) {
  const lidas = [];
  for (const m of String(texto == null ? "" : texto).matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    let chave = m[0].normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (chave.length > 1 && chave.endsWith("s")) chave = chave.slice(0, -1);
    if (chave) lidas.push({ chave, fim: m.index + m[0].length });
  }
  return lidas;
}
/* `parte` aparece inteira e seguida dentro de `todo` */
function lnContem(todo, parte) {
  for (let k = 0; k + parte.length <= todo.length; k++) if (parte.every((p, j) => todo[k + j] === p)) return true;
  return false;
}
/* { id, resto } da lista que o texto nomeia, ou null. listas: [{ id, nome }] (listasCompletas). */
function listaPeloNome(texto, listas) {
  const ditas = lnPalavras(texto);
  let p = ditas[0] && ditas[0].chave === "na" ? 1 : 0;
  if (!ditas[p] || ditas[p].chave !== "lista") return null;
  p++;
  if (ditas[p] && LN_DEPOIS_DE_LISTA.has(ditas[p].chave)) p++;
  const depois = ditas.slice(p), chaves = depois.map(d => d.chave);
  const nomes = (Array.isArray(listas) ? listas : []).filter(l => l && l.id).map(l => ({ id: l.id, chaves: lnPalavras(l.nome).map(x => x.chave) })).filter(l => l.chaves.length);
  const servem = nomes.filter(l => l.chaves.length <= chaves.length && l.chaves.every((c, k) => chaves[k] === c));
  if (!servem.length) return null;
  const m = Math.max(...servem.map(l => l.chaves.length)), maiores = servem.filter(l => l.chaves.length === m);
  if (maiores.length > 1) return null;  // dois nomes que so diferem no acento ou no "s": na duvida, nada
  /* quem contem as primeiras k > m palavras contem tambem as primeiras m + 1: basta olhar essas */
  if (chaves.length > m && nomes.some(l => l !== maiores[0] && lnContem(l.chaves, chaves.slice(0, m + 1)))) return null;
  const resto = String(texto).slice(depois[m - 1].fim).replace(/^[\s,.:;!?…\-–—]+/u, "").trim();
  return /[\p{L}\p{N}]/u.test(resto) ? { id: maiores[0].id, resto } : null;
}

/* ---- levar ---- */
/* Os itens que estao numa folha aberta agora: a ficha (e o menu dela), o cartao da vez da triagem, as folhas de uma
   tarefa, o processo e o plano que vao receber o item. Ele esta mexendo neles: a regra nao os tira de baixo da mao. */
function lnItensNasFolhas() {
  const ids = new Set(), pegar = v => { if (typeof v === "string" && v) ids.add(v); };
  if (typeof pilhaDeFolhas === "undefined") return ids;
  for (const f of pilhaDeFolhas) {
    if (!f) continue;
    pegar(f.id); pegar(f.menuDe); pegar(f.lsItem);
    if (f.Tr) pegar(f.Tr.atual);
    if (f.XS) pegar(f.XS.id);
    if (f.T0) pegar(f.T0.item);
    if (f.PN) pegar(f.PN.itemId);
    if (f.W && f.W.p) pegar(f.W.p.origem);
  }
  return ids;
}
/* O item da Caixa de entrada que a regra pode levar: aberto, que ainda nao passou por ela e sem nada de tarefa. Com
   data, lembrete, estrela ou prazo ele fica: o Android e o Ditado so leem as cinco listas de sempre, e o alarme calaria.
   O passo de outra tarefa, o processo e o que esta com a IA tambem ficam. */
const lnPodeLevar = it => it.lista === "entrada" && !it.feitoEm && !it.porNome && !it.pai && !it.processo && !it.ia && !LA_SO_DE_TAREFA.some(k => !!it[k]);
/* Os dados nao acabaram de vir do banco e ha o que levar: le de novo (no maximo uma vez a cada 30 s; a resposta cai no
   aoMudarDados, que leva). Abrindo do aparelho (o banco ainda nao foi lido nesta pagina), espera a leitura do ligar. A
   leitura pedida que ja voltou, mas cortada (mais de 1.000 tarefas ativas: leuEm anda e frescoEm fica 0), nao se pede de
   novo: ler outra vez traria o mesmo corte, e cada vez sao 10 consultas. A que falhou nao mexe em leuEm: tenta de novo. */
function lnPedirLeitura(agoraMs) {
  if (!(PV.leuEm > 0) || typeof Banco.atualizar !== "function" || agoraMs - lnPediuLeituraEm < LN_ESPERA_DA_LEITURA) return;
  if (lnPediuLeituraEm > 0 && PV.leuEm >= lnPediuLeituraEm && PV.frescoEm === 0) return;  // a pedida voltou cortada
  lnPediuLeituraEm = agoraMs;
  try { Promise.resolve(Banco.atualizar()).catch(() => {}); } catch (e) { /* a proxima mudanca tenta de novo */ }
}
/* Leva para a lista nomeada os itens da Caixa de entrada que comecam com "lista <nome>". Devolve os ids levados. Na
   nuvem, so com o banco recem-lido: o celular abre com o que estava no aparelho, e outro aparelho ja pode ter decidido o
   item (gravar por cima desfaria). Pula o item criado antes da lista (ele nao falava dela) e o que esta aberto. */
function levarPeloNome(agoraMs = agora()) {
  if (!PV.pronto || PV.precisaEntrar) return [];
  const listas = listasCompletas(), abertos = lnItensNasFolhas(), achados = [];
  for (const it of PV.itens.values()) {
    if (!lnPodeLevar(it) || abertos.has(it.id)) continue;
    const achou = listaPeloNome(it.titulo, listas), L = achou ? listas.find(l => l.id === achou.id) : null;
    if (L && (Number(it.criado) || 0) >= L.criada) achados.push({ it, L, resto: achou.resto });
  }
  if (!achados.length) return [];
  if (Banco.nuvem && !Banco.dadosFrescos()) { lnPedirLeitura(agoraMs); return []; }
  const levados = [];
  for (const { it, L, resto } of achados.sort((a, b) => (Number(a.it.criado) || 0) - (Number(b.it.criado) || 0))) {
    try {
      levarDaEntrada(it.id, L.id, { titulo: resto, porNome: { texto: it.titulo, em: agoraMs } });
      levados.push(it.id);
    } catch (e) { /* o item mudou no meio: fica onde esta */ }
  }
  return levados;
}

/* ---- voltar e a faixa ---- */
/* Volta para a Caixa de entrada com o texto de antes, aberto, fora da lista; a marca `voltou` impede a regra de leva-lo
   de novo. Recusa com a mensagem para a pessoa; da certo, devolve { item, rastro } (desfazerLista(rastro) o leva de volta). */
function voltarParaEntrada(id) {
  const it = acharItem(id), pn = it && it.porNome;
  if (!it) laErro("Esse item não existe mais.");
  if (!pn || typeof pn.texto !== "string") laErro("Esse item não foi para a lista pelo nome.");
  if (pn.voltou) laErro("Ele já voltou para a Entrada.");
  if (!listaDoItem(it)) laErro("Esse item não está em nenhuma lista.");
  const sit = situacaoNaLista(it);
  if (sit !== "item") laErro(`Ele já virou ${LA_VIROU[sit]}: abra pela lista para mexer nele.`);
  const { rastro } = laComRastro(() => {
    const x = laSoltarDaLista(copia(it));
    Object.assign(x, { lista: "entrada", titulo: pn.texto, feitoEm: null, porNome: Object.assign({}, pn, { voltou: true }) });
    Banco.item(x);
  });
  return { item: acharItem(id) || it, rastro };
}
/* O que foi levado pelo nome ha menos de 2 dias, nao voltou e ainda e so item de uma lista viva: o mais novo primeiro. */
function levadosPeloNome(agoraMs = agora()) {
  const vivas = new Set(listasCompletas().map(l => l.id));
  return [...PV.itens.values()].filter(i => {
    const pn = i.porNome;
    return !!pn && !pn.voltou && Number.isFinite(pn.em) && agoraMs - pn.em < LN_FAIXA_MS && !!listaDoItemEm(i, vivas) && situacaoNaLista(i) === "item";
  }).sort((a, b) => b.porNome.em - a.porNome.em || String(a.id).localeCompare(String(b.id)));
}
