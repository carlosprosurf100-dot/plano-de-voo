"use strict";
/* Tarefas para um agente de IA, acompanhadas na mao. O item ganha o campo
   ia = { estado: "mandar" | "com" | "revisar", agente, link, pedido, ajustes: [{ em, texto }], desde: ms, aprovadoEm?: ms }.
   Nao ha lista nova: "mandar" e "revisar" ficam em `proximas`; "com" fica em `aguardando`, com `quem` = o agente.
   Concluir (o check comum) tira a tarefa da aba Com IA: a aba so lista o que nao tem `feitoEm`.
   As regras abaixo mexem no item recebido (como o resto do app) e quem chama le o item de novo (acharItem) antes. */

const IA_ESTADOS = ["mandar", "com", "revisar"];
const IA_LISTA = { mandar: "proximas", com: "aguardando", revisar: "proximas" };
const IA_ROTULO = { mandar: "Para mandar", com: "Com o agente", revisar: "Para revisar" };

const iaDe = it => (it && it.ia && typeof it.ia === "object" && IA_ESTADOS.includes(it.ia.estado) ? it.ia : null);
/* So as tarefas abertas e de lista comum: concluida, no lixo ou guardada num plano sai da aba. */
const iaAberta = it => !!iaDe(it) && !it.feitoEm && (it.lista === "proximas" || it.lista === "aguardando");
const iaLinkSeguro = u => (typeof u === "string" && /^https?:\/\/\S+$/i.test(u.trim()) ? u.trim() : "");

/* O pedido que ja vem escrito: o titulo e, abaixo, a nota. */
const iaPedidoPadrao = it => String((it && it.titulo) || "").trim() + (it && it.nota && String(it.nota).trim() ? "\n\n" + String(it.nota).trim() : "");

function iaIrPara(it, estado, agoraMs) {
  const ia = Object.assign({}, it.ia, { estado, desde: agoraMs });
  delete ia.aprovadoEm;
  it.ia = ia;
  it.lista = IA_LISTA[estado];
  if (estado === "com") it.quem = ia.agente || it.quem || "";
  else if (it.quem && it.quem === ia.agente) it.quem = "";  // o agente nao e mais quem a gente espera
  return it;
}
/* Marca a tarefa para um agente. `mandado`: ja foi mandada (vai direto para Com o agente). */
function iaMarcar(it, { agente = "", pedido = "", link = "", mandado = false } = {}, agoraMs = agora()) {
  it.ia = { estado: "mandar", agente: String(agente).trim(), link: String(link).trim(), pedido: String(pedido).trim() || iaPedidoPadrao(it), ajustes: [], desde: agoraMs };
  return iaIrPara(it, mandado && it.ia.agente ? "com" : "mandar", agoraMs);
}
function iaMandei(it, agente, link, agoraMs = agora()) {
  const ia = iaDe(it); if (!ia || ia.estado !== "mandar") return false;
  const nome = String(agente == null ? ia.agente : agente).trim(); if (!nome) return false;
  it.ia = Object.assign({}, ia, { agente: nome, link: String(link == null ? ia.link || "" : link).trim() });
  iaIrPara(it, "com", agoraMs);
  return true;
}
function iaPronto(it, agoraMs = agora()) {
  const ia = iaDe(it); if (!ia || ia.estado !== "com") return false;
  iaIrPara(it, "revisar", agoraMs);
  return true;
}
function iaAprovar(it, agoraMs = agora()) {
  const ia = iaDe(it); if (!ia || ia.estado !== "revisar") return false;
  it.ia = Object.assign({}, ia, { aprovadoEm: agoraMs });
  it.feitoEm = agoraMs;
  return true;
}
/* Texto vazio nao grava. Os ajustes se acumulam, do mais velho ao mais novo, sobre o que o item tem agora.
   Se outro aparelho ja pediu um ajuste (a tarefa ja voltou para Com o agente), o novo entra depois dele: nenhum se perde. */
function iaPedirAjustes(it, texto, agoraMs = agora()) {
  const ia = iaDe(it), t = String(texto == null ? "" : texto).trim();
  if (!ia || it.feitoEm || (ia.estado !== "revisar" && ia.estado !== "com") || !t) return false;
  it.ia = Object.assign({}, ia, { ajustes: (Array.isArray(ia.ajustes) ? ia.ajustes : []).concat([{ em: agoraMs, texto: t }]) });
  iaIrPara(it, "com", agoraMs);
  return true;
}
/* "Nao e mais com IA": tira o campo e a tarefa volta a ser proxima acao, mesmo vinda de Aguardando. */
function iaTirar(it) {
  const ia = iaDe(it);
  if (it.quem && ia && it.quem === ia.agente) it.quem = "";
  it.ia = null;
  if (it.lista === "aguardando") it.lista = "proximas";
  return it;
}
const iaUltimoAjuste = it => { const a = (iaDe(it) || {}).ajustes; return Array.isArray(a) && a.length ? a[a.length - 1].texto : ""; };
function iaDiasCom(it, agoraMs = agora()) {
  const n = Math.max(0, Math.floor((agoraMs - ((iaDe(it) || {}).desde || agoraMs)) / 864e5));
  return n === 0 ? "desde hoje" : n === 1 ? "há 1 dia" : `há ${n} dias`;
}
/* As tres filas da aba Com IA. */
function iaGrupos(agoraMs = agora()) {
  const todas = [...PV.itens.values()].filter(iaAberta);
  const por = e => todas.filter(i => i.ia.estado === e);
  return { mandar: ordenarPorPontos(por("mandar"), agoraMs), com: por("com").sort((a, b) => (a.ia.desde || 0) - (b.ia.desde || 0)), revisar: ordenarPorPontos(por("revisar"), agoraMs) };
}
/* Os agentes ja usados, do mais recente ao mais antigo, para os atalhos. */
function iaAgentesUsados(limite = 6) {
  const vistos = new Map();
  for (const i of [...PV.itens.values(), ...PV.arquivo]) { const a = i.ia && typeof i.ia.agente === "string" ? i.ia.agente.trim() : ""; if (a) vistos.set(a, Math.max(vistos.get(a) || 0, i.mudado || 0)); }
  return [...vistos].sort((x, y) => y[1] - x[1]).slice(0, limite).map(x => x[0]);
}
/* Etiqueta da ficha, em qualquer lista, enquanto a tarefa esta aberta. */
function iaEtiqueta(i) {
  const ia = iaDe(i); if (!ia || i.feitoEm) return "";
  const txt = ia.estado === "mandar" ? "IA · mandar" : ia.estado === "revisar" ? "IA · revisar" : "IA · com " + (ia.agente || "o agente");
  return `<span class="etq ceu">${esc(txt)}</span>`;
}

/* A aba Com IA (iaBotoes, iaCartao, telaComIA) mora no telas-acoes.js. */

/* ---------- a seção da Ficha ---------- */
function iaSecaoDaFicha(it, aberta = false) {
  if (it.lista !== "proximas" && it.lista !== "aguardando") return "";
  const ia = iaDe(it);
  if (!ia) return `<details class="ia-ficha"><summary>Agente de IA ${ajuda("ia")}</summary><p class="sub">Uma tarefa que um agente de IA pode fazer: você manda o pedido e acompanha aqui.</p>
    <button type="button" class="bt ceu" data-acao="ia-marcar" data-id="${esc(it.id)}">Marcar para um agente de IA</button></details>`;
  const link = iaLinkSeguro(ia.link), ajustes = (Array.isArray(ia.ajustes) ? ia.ajustes : []);
  return `<details class="ia-ficha"${aberta ? " open" : ""}><summary>Agente de IA ${ajuda("ia")}</summary>
    <p class="sub">Estado: <b>${IA_ROTULO[ia.estado]}</b>${ia.estado === "com" ? " · " + esc(iaDiasCom(it)) : ""}</p>
    <label class="campo"><span class="rotulo">Agente</span><input type="text" id="e-ia-agente" value="${esc(ia.agente || "")}"></label>
    <label class="campo"><span class="rotulo">Link da conversa</span><input type="text" id="e-ia-link" inputmode="url" value="${esc(ia.link || "")}"></label>
    ${link ? `<p class="sub"><a href="${esc(link)}" target="_blank" rel="noopener">Abrir conversa</a></p>` : ia.link ? '<p class="sub">Este link não é http nem https; fica só como texto.</p>' : ""}
    <label class="campo"><span class="rotulo">O pedido</span><textarea id="e-ia-pedido" rows="4">${esc(ia.pedido || "")}</textarea></label>
    ${ajustes.length ? `<div class="campo"><span class="rotulo">Ajustes já pedidos</span><ol>${ajustes.map(a => `<li>${esc(a.texto)}</li>`).join("")}</ol></div>` : ""}
    <button type="button" class="bt" data-acao="ia-tirar" data-id="${esc(it.id)}">Não é mais com IA</button></details>`;
}
/* O que ele editou na seção, so o que mudou desde que a Ficha abriu, sobre o `ia` que o item tem agora. */
function iaGravarDaFicha(it, aoAbrir) {
  if (!aoAbrir || !iaDe(it) || !document.querySelector("#folha #e-ia-agente")) return;
  const novo = { agente: valor("#e-ia-agente").trim(), link: valor("#e-ia-link").trim(), pedido: valor("#e-ia-pedido").trim() };
  const mudou = Object.keys(novo).filter(k => novo[k] !== aoAbrir[k]);
  if (!mudou.length) return;
  const ia = Object.assign({}, it.ia);
  for (const k of mudou) ia[k] = novo[k];
  if (!ia.pedido) ia.pedido = iaPedidoPadrao(it);
  it.ia = ia;
  if (mudou.includes("agente") && ia.estado === "com") it.quem = ia.agente;
}

/* ---------- copiar ---------- */
/* Sem permissao de copiar (ou sem o recurso), o texto aparece selecionado numa folha. Nunca quebra. */
function iaMostrarParaCopiar(texto) {
  abrirFolha({ desenhar: () => cabecalho("Copiar", "iacopiar") + `<p class="sub">Não consegui copiar sozinho. O texto está selecionado: copie daqui.</p><textarea id="ia-copia" rows="8" readonly>${esc(texto)}</textarea>
    <div class="rodape"><button class="bt forte" data-acao="fechar-folha">Fechar</button></div>` });
  botoesMudaram();
  try { const t = document.getElementById("ia-copia"); if (t) { t.focus({ preventScroll: true }); t.select(); } } catch (e) { /* sem selecao: o texto continua na folha */ }
}
function iaCopiar(texto) {
  const falhou = () => iaMostrarParaCopiar(texto), deu = () => brinde("Copiado.");
  try {
    const p = typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText(texto);
    if (!p) { falhou(); return Promise.resolve(false); }
    return Promise.resolve(p).then(() => { deu(); return true; }, () => { falhou(); return false; });
  } catch (e) { falhou(); return Promise.resolve(false); }
}

/* ---------- as ações ---------- */
function iaVivo(d, estado, tambem) {  // o item de agora, e so se ainda estiver onde o botao dizia
  const it = acharItem(d.id), ia = iaDe(it);
  if (!it || !ia || !iaAberta(it) || (ia.estado !== estado && ia.estado !== tambem)) { brinde("Esta tarefa mudou em outro aparelho."); desenhar(); return null; }
  return it;
}
function iaFolhaDePergunta(d, tipo) {
  const it = iaVivo(d, tipo === "mandei" ? "mandar" : "revisar"); if (!it) return;
  botoesMudaram();
  abrirFolha({
    IA: { id: it.id, tipo },
    desenhar() {
      const v = acharItem(it.id), ia = iaDe(v) || {};
      return tipo === "mandei"
        ? cabecalho("Mandei", "iamandei") + `<p class="sub">${esc(it.titulo)}</p>${ia.agente ? "" : '<label class="campo"><span class="rotulo">Agente</span><input type="text" id="ia-agente" data-foco placeholder="Claude, ChatGPT…"></label>'}
          <label class="campo"><span class="rotulo">Link da conversa (opcional)</span><input type="text" id="ia-link" inputmode="url" value="${esc(ia.link || "")}"></label>
          <div class="rodape"><button class="bt forte" data-acao="ia-mandei-ok">Confirmar</button></div>`
        : cabecalho("Pedir ajustes", "iaajustes") + `<p class="sub">${esc(it.titulo)}</p><label class="campo"><span class="rotulo">O que mudar?</span><textarea id="ia-texto" rows="5" data-foco></textarea></label>
          <div class="rodape"><button class="bt forte" data-acao="ia-ajustes-ok">Confirmar</button></div>`;
    },
  });
}
const ACOES_IA = {
  "ia-copiar"(d) {
    const it = acharItem(d.id), ia = iaDe(it); if (!ia) return;
    const texto = d.o === "ajustes" ? iaUltimoAjuste(it) : ia.pedido || iaPedidoPadrao(it);
    return iaCopiar(texto);
  },
  "ia-mandei"(d) { if (toqueRepetido()) return; iaFolhaDePergunta(d, "mandei"); },
  "ia-mandei-ok"() {
    const f = folhaAtual && folhaAtual.IA; if (!f || toqueRepetido()) return;
    const it = iaVivo({ id: f.id }, "mandar"); if (!it) return fecharFolha();
    const agente = temCampo("#ia-agente") ? valor("#ia-agente") : it.ia.agente;
    if (!String(agente).trim()) return brinde("Diga qual agente recebeu o pedido.");
    mudarIa(it.id, "mandei", { agente, link: valor("#ia-link") }); botoesMudaram(); fecharFolha(); brinde("Agora ele está com o agente.");
  },
  "ia-pronto"(d) {
    if (toqueRepetido()) return;
    const it = iaVivo(d, "com"); if (!it) return;
    mudarIa(it.id, "pronto"); botoesMudaram(); desenhar(); brinde("Para revisar.");
  },
  /* Aprovar conclui como o Concluir (passos.js): a mae conclui antes os passos abertos, com a mesma hora, e o ultimo passo
     aberto conclui a mae (mae feita <=> todos os passos feitos). O Desfazer reabre os passos antes dela, e a mae do passo
     volta com ele. */
  "ia-aprovar"(d) {
    if (toqueRepetido()) return;
    const it = iaVivo(d, "revisar"); if (!it) return;
    const mae = maeDe(it), maeId = mae ? mae.id : null;
    /* aprovar e concluir (os passos abertos e a mae) sao do operacoes.js (mudarIa), que grava a tarefa uma vez so, ja com a
       marca da aprovacao; os passos que foram junto saem do que a tarefa concluiu (o Desfazer precisa deles) */
    const passos = passosAbertosDe(it.id).map(p => p.id);
    mudarIa(it.id, "aprovar");
    botoesMudaram(); desenhar();
    brinde("Aprovado. Tarefa concluída.", () => {
      for (const p of passos) { const y = acharItem(p); if (y && y.feitoEm) { y.feitoEm = null; Banco.item(y); } }
      const x = acharItem(d.id); if (x && x.ia) { x.feitoEm = null; x.ia = Object.assign({}, x.ia); delete x.ia.aprovadoEm; Banco.item(x); }
      acertarMae(maeId);
    });
  },
  "ia-ajustes"(d) { if (toqueRepetido()) return; iaFolhaDePergunta(d, "ajustes"); },
  "ia-ajustes-ok"() {
    const f = folhaAtual && folhaAtual.IA; if (!f || toqueRepetido()) return;
    const texto = valor("#ia-texto").trim();
    if (!texto) return brinde("Escreva o que mudar.");
    const it = iaVivo({ id: f.id }, "revisar", "com"); if (!it) return fecharFolha();
    mudarIa(it.id, "ajustes", { texto }); botoesMudaram(); fecharFolha(); brinde("Ajuste pedido. Use Copiar ajustes para mandar ao agente.");
  },
  /* na Ficha: primeiro salva o que ele escreveu, como as outras acoes da Ficha. salvarItem ja fecha a ficha: fechar de
     novo fecharia a folha de baixo (o dia da Semana, a torre). Aqui so a tela e a folha de baixo sao refeitas. */
  async "ia-marcar"(d) {
    if (toqueRepetido()) return;
    botoesMudaram();
    if (iaNaTriagem(d.id, true)) return;
    if (!(await salvarItem(d.id))) return;
    const it = acharItem(d.id); if (!it || iaDe(it)) { brinde("Esta tarefa mudou em outro aparelho."); return; }
    mudarIa(it.id, "marcar"); botoesMudaram(); iaRefazerDepoisDaFicha(); brinde("Marcada para um agente de IA.");
  },
  async "ia-tirar"(d) {
    if (toqueRepetido()) return;
    botoesMudaram();
    if (iaNaTriagem(d.id, false)) return;
    if (!(await salvarItem(d.id))) return;
    const it = acharItem(d.id); if (!it || !iaDe(it)) { brinde("Esta tarefa mudou em outro aparelho."); return; }
    mudarIa(it.id, "tirar"); botoesMudaram(); iaRefazerDepoisDaFicha(); brinde("Voltou a ser uma próxima ação.");
  },
};
/* Na ficha da triagem nada se grava antes do Salvar e proximo: marcar e desmarcar so mudam a tela (como o iaTirar). */
function iaNaTriagem(id, marcar) {
  const f = fxFichaDe(id);
  if (!f || !f.Tr) return false;
  fxMexer(E => {
    E.iaNova = marcar;
    if (marcar) { E.ia = { agente: "", link: "", pedido: (E.ab.ia && E.ab.ia.pedido) || iaPedidoPadrao(E) }; return; }
    if (E.quem === E.ia.agente) E.quem = "";
    if (E.lista === "aguardando") E.lista = E.comoLista = "proximas";
    E.ia = null;
  });
  return true;
}
function iaRefazerDepoisDaFicha() {
  desenhar();
  if (folhaAtual && folhaAtual.viva) redesenharFolha("#nenhum");
}
