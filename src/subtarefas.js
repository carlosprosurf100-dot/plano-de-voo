/* Passos dentro de uma tarefa: item.subtarefas = [{id, texto, feito: ms|null}].
   ("passo" de plano de voo e outra coisa: lista "passo".) Regras puras: devolvem copias, nunca mexem no item recebido. */

const novaSubtarefa = texto => ({ id: novoId(), texto: String(texto).trim(), feito: null });

const subtarefasDe = it => (it && Array.isArray(it.subtarefas) ? it.subtarefas : []);

/* Marca ou desmarca um passo. Marcar o ultimo aberto conclui a tarefa; desmarcar um passo de tarefa concluida reabre. */
function marcarSubtarefa(it, subId, feito, agoraMs) {
  const antes = subtarefasDe(it);
  const feitoEm = it && it.feitoEm ? it.feitoEm : null;
  const alvo = antes.find(s => s.id === subId);
  if (!alvo) return { subtarefas: antes.map(s => Object.assign({}, s)), feitoEm, concluiu: false, reabriu: false };
  const subtarefas = antes.map(s => s.id === subId ? Object.assign({}, s, { feito: feito ? agoraMs : null }) : Object.assign({}, s));
  if (feito) {
    const concluiu = alvo.feito == null && !feitoEm && subtarefas.every(s => s.feito != null);
    return { subtarefas, feitoEm: concluiu ? agoraMs : feitoEm, concluiu, reabriu: false };
  }
  const reabriu = !!feitoEm;
  return { subtarefas, feitoEm: null, concluiu: false, reabriu };
}

/* Tirar um passo nunca conclui a tarefa, nem se era o unico aberto. */
const tirarSubtarefa = (it, subId) => subtarefasDe(it).filter(s => s.id !== subId).map(s => Object.assign({}, s));

/* "2/5": passos feitos / total. Vazio quando nao ha passos. */
function contagemDeSubtarefas(it) {
  const l = subtarefasDe(it);
  return l.length ? l.filter(s => s.feito != null).length + "/" + l.length : "";
}

/* ---- detalhes, ordem e fotos de cada passo: nota (texto livre) e fotos (ids) sao opcionais ---- */
const fotosDoPasso = s => (s && Array.isArray(s.fotos) ? s.fotos : []);
const detalhesDoPasso = s => (s && typeof s.nota === "string" ? s.nota : "");
/* O que a lista mostra em etiquetas pequenas: "nota" e "N foto(s)". */
function rotulosDoPasso(s) {
  const n = fotosDoPasso(s).length, r = [];
  if (detalhesDoPasso(s).trim()) r.push("nota");
  if (n) r.push(n === 1 ? "1 foto" : n + " fotos");
  return r;
}
const passoTemDetalhes = s => rotulosDoPasso(s).length > 0;

/* Muda o texto e/ou os detalhes de um passo. Texto vazio e ignorado (o passo nunca fica sem texto); detalhes
   vazios tiram o campo. Devolve a lista nova de passos, como tirarSubtarefa. */
function editarSubtarefa(it, subId, campos) {
  const c = campos || {};
  return subtarefasDe(it).map(s => {
    const novo = copia(s);
    if (s.id !== subId) return novo;
    if ("texto" in c) { const t = String(c.texto == null ? "" : c.texto).trim(); if (t) novo.texto = t; }
    if ("nota" in c) { const n = String(c.nota == null ? "" : c.nota).trim(); if (n) novo.nota = n; else delete novo.nota; }
    return novo;
  });
}
/* Poe o passo da posicao k na posicao j (fora do intervalo, vai para a ponta). Nunca perde nem repete passo. */
function colocarPasso(lista, k, j) {
  if (k < 0 || !isFinite(j)) return lista;
  const alvo = Math.max(0, Math.min(lista.length - 1, Math.trunc(j)));
  if (alvo === k) return lista;
  const [s] = lista.splice(k, 1);
  lista.splice(alvo, 0, s);
  return lista;
}
/* Setas: delta -1 sobe, 1 desce. */
function moverSubtarefa(it, subId, delta) {
  const l = subtarefasDe(it).map(copia), k = l.findIndex(s => s.id === subId);
  return colocarPasso(l, k, k + (Number(delta) || 0));
}
/* Arrastar: `indice` e a posicao do passo na lista nova (0 = primeiro). */
function moverSubtarefaPara(it, subId, indice) {
  const l = subtarefasDe(it).map(copia);
  return colocarPasso(l, l.findIndex(s => s.id === subId), Number(indice));
}
/* Troca as fotos de um passo (lista de ids, sem repetir); lista vazia tira o campo. */
function fotosDaSubtarefa(it, subId, fotos) {
  const ids = [...new Set((Array.isArray(fotos) ? fotos : []).filter(f => typeof f === "string" && f))];
  return subtarefasDe(it).map(s => {
    const novo = copia(s);
    if (s.id !== subId) return novo;
    if (ids.length) novo.fotos = ids; else delete novo.fotos;
    return novo;
  });
}
/* Links http e https de um texto, sem repetir e sem a pontuacao do fim (so estes viram link clicavel). */
function linksDoTexto(texto) {
  const achados = String(texto == null ? "" : texto).match(/https?:\/\/[^\s<>"]+/gi) || [];
  return [...new Set(achados.map(u => u.replace(u.includes("(") ? /[.,;:!?'…]+$/ : /[.,;:!?'…)\]]+$/, "")))].filter(u => /^https?:\/\/[^/?#]/i.test(u)).slice(0, 8);
}
