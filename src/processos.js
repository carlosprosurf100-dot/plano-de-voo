"use strict";
/* processos.js: as regras dos processos. So contas sobre os dados (PV.processos e PV.itens), sem tela e sem banco.

   Um processo e o que eu acompanho e nao dirijo: uma reclamacao na transportadora, uma abertura de conta, uma guia do
   convenio. dados = { id, titulo, com, estado: "andamento"|"esperando"|"resolvido"|"arquivado", rota, sub,
   prazoResposta (dia ISO), nota, protocolos: [{ id, codigo, descricao, em }], eventos: [{ id, t, texto, anexos:
   [{ caminho, tipo, nome }] }], criado, mudado, resolvidoEm }.

   - A tarefa ligada guarda o id no campo solto `processo` (o 3.0 ignora e preserva). Nenhuma lista nova: o item que
     vira acontecimento vai para "origem", como o item que vira plano, com `antes` para poder voltar.
   - As funcoes que mudam (procAdicionarEvento, procResolver, procDoItem...) mexem nos objetos recebidos: quem chama
     passa copias e grava. */

const PROC_ESTADOS = ["andamento", "esperando", "resolvido", "arquivado"];
const PROC_LISTAS_DE_ACAO = ["entrada", "proximas", "aguardando"];  // onde mora uma acao aberta (como nos planos)
const PROC_DIAS_PERTO = 2;  // o prazo de resposta fica ambar com 2 dias ou menos

function procNovo(campos) {
  const t = agora();
  return Object.assign({ id: novoId(), titulo: "", com: "", estado: "andamento", rota: null, sub: null, prazoResposta: null, nota: "",
    protocolos: [], eventos: [], criado: t, mudado: t, resolvidoEm: null }, campos);
}
/* Aberto: em andamento ou esperando resposta. Um estado que esta versao nao conhece vale como em andamento. */
const procAberto = p => !!p && p.estado !== "resolvido" && p.estado !== "arquivado";

/* Os quatro grupos da lista, cada um do mudado mais novo para o mais velho. */
function procPorEstado() {
  const saida = { andamento: [], esperando: [], resolvido: [], arquivado: [] };
  for (const p of PV.processos.values()) (saida[p.estado] || saida.andamento).push(p);
  for (const lista of Object.values(saida)) lista.sort((a, b) => (b.mudado || 0) - (a.mudado || 0));
  return saida;
}
/* As acoes abertas ligadas ao processo, na ordem dos pontos (a da torre). A primeira e a proxima acao. */
const procAcoesAbertas = (p, agoraMs = agora()) => ordenarPorPontos([...PV.itens.values()]
  .filter(i => i.processo === p.id && !i.feitoEm && PROC_LISTAS_DE_ACAO.includes(i.lista)), agoraMs);
const procProximaAcao = (p, agoraMs) => procAcoesAbertas(p, agoraMs)[0] || null;
/* O acontecimento de data mais nova; no empate, o anotado depois. */
function procUltimoEvento(p) {
  let ultimo = null;
  for (const e of (p && p.eventos) || []) if (e && (!ultimo || (Number(e.t) || 0) >= (Number(ultimo.t) || 0))) ultimo = e;
  return ultimo;
}

/* "" | "perto" (faltam 2 dias ou menos, ou e hoje) | "vencido" (o dia ja passou). Processo fechado nao cobra. */
function procDiasAte(dia, agoraMs) {
  const [a, m, d] = String(dia).slice(0, 10).split("-").map(Number), h = new Date(agoraMs);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(h.getFullYear(), h.getMonth(), h.getDate())) / 864e5);
}
function procPrazo(p, agoraMs = agora()) {
  if (!procAberto(p) || !/^\d{4}-\d{2}-\d{2}/.test(String(p.prazoResposta || ""))) return "";
  const dias = procDiasAte(p.prazoResposta, agoraMs);
  return dias < 0 ? "vencido" : dias <= PROC_DIAS_PERTO ? "perto" : "";
}

/* ---- mudar (no objeto recebido) ---- */
const procAnexo = a => ({ caminho: String(a.caminho), tipo: String(a.tipo || "application/octet-stream"), nome: String(a.nome || String(a.caminho).split("/").pop()) });
/* Sem texto e sem anexo nao ha acontecimento: devolve null e nada muda. */
function procAdicionarEvento(p, { texto = "", anexos = [], t } = {}) {
  const ev = { id: novoId(), t: Number(t) || agora(), texto: String(texto || "").trim(), anexos: (anexos || []).filter(a => a && a.caminho).map(procAnexo) };
  if (!ev.texto && !ev.anexos.length) return null;
  p.eventos = (Array.isArray(p.eventos) ? p.eventos : []).concat(ev);
  return ev;
}
function procAdicionarProtocolo(p, { codigo = "", descricao = "" } = {}, agoraMs = agora()) {
  const pr = { id: novoId(), codigo: String(codigo || "").trim(), descricao: String(descricao || "").trim(), em: agoraMs };
  if (!pr.codigo) return null;
  p.protocolos = (Array.isArray(p.protocolos) ? p.protocolos : []).concat(pr);
  return pr;
}
function procResolver(p, agoraMs = agora()) { p.estado = "resolvido"; p.resolvidoEm = agoraMs; return p; }
function procArquivar(p) { p.estado = "arquivado"; return p; }
function procReabrir(p) { p.estado = "andamento"; p.resolvidoEm = null; return p; }

/* O item entra no processo: o texto (titulo e nota) vira um acontecimento com a data em que foi anotado, as fotos e os
   anexos vao junto (o item continua com os dele), e o item vai para "origem", ligado ao processo. Devolve o
   acontecimento (null se o item nao tinha nada para contar). */
function procDoItem(it, p, agoraMs = agora()) {
  const texto = [it.titulo, it.nota].map(s => String(s || "").trim()).filter(Boolean).join("\n\n");
  const anexos = (it.fotos || []).filter(Boolean).map(caminho => ({ caminho, tipo: "image/*", nome: "foto" })).concat((it.anexos || []).filter(a => a && a.caminho));
  const ev = procAdicionarEvento(p, { texto, anexos, t: it.criado || agoraMs });
  if (typeof lembrarDaLista === "function") lembrarDaLista(it);  // o item de Um dia continua nela, como processo
  if (it.lista !== "origem") it.antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null };
  it.lista = "origem";
  it.processo = p.id;
  delete it.depois;
  return ev;
}
/* A acao nova do processo: Proximas ou, esperando alguem, Aguardando (de quem e o processo). Esperar tira o processo
   de "em andamento". Devolve o item, que quem chama grava (e o processo, se o estado mudou). */
function procNovaAcao(p, { titulo = "", esperar = false } = {}) {
  const it = novoItem({ titulo: String(titulo || "").trim(), lista: esperar ? "aguardando" : "proximas", quem: esperar ? String(p.com || "") : "", processo: p.id, rota: p.rota || null });
  if (p.sub) it.sub = p.sub;
  if (esperar && p.estado === "andamento") p.estado = "esperando";
  return it;
}
