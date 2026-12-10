"use strict";
/* As folhas: paineis que sobem na tela para capturar, editar, triar e planejar.
   Cada folha tem um estado proprio e se redesenha sozinha. */

let folhaAtual = null; // { desenhar(): html, antesDeFechar?() (os campos ainda estao na tela), aoFechar?() }
const Cap = { mcp: null, ditado: null, fotos: null, amostra: null };

function abrirFolha(f) {
  if (folhaAtual && folhaAtual !== f && folhaAtual.antesDeFechar) folhaAtual.antesDeFechar();  // outra folha por cima
  folhaAtual = f;
  let veu = document.getElementById("veu");
  if (!veu) { veu = document.createElement("div"); veu.id = "veu"; veu.innerHTML = '<div id="folha" role="dialog" aria-modal="true"></div>'; document.body.appendChild(veu); }
  redesenharFolha();
  document.getElementById("mais").setAttribute("aria-expanded", "true");
}
function redesenharFolha(focarEm) {
  const el = document.getElementById("folha");
  if (!el || !folhaAtual) return;
  el.innerHTML = folhaAtual.desenhar();
  preencherFotos(el);
  if (folhaAtual.E && folhaAtual.E.ordenandoPassos && typeof ligarArrastar === "function") ligarArrastar();
  const alvo = focarEm ? el.querySelector(focarEm) : el.querySelector("[data-foco]");
  if (alvo) { alvo.focus({ preventScroll: true }); if (alvo.value && alvo.setSelectionRange) { try { alvo.setSelectionRange(alvo.value.length, alvo.value.length); } catch (e) { /* tipo sem selecao */ } } }
}
function fecharFolha() {
  if (folhaAtual && folhaAtual.antesDeFechar) folhaAtual.antesDeFechar();
  const f = folhaAtual; folhaAtual = null;
  const veu = document.getElementById("veu"); if (veu) veu.remove();
  document.getElementById("mais").setAttribute("aria-expanded", "false");
  if (Cap.ditado && Cap.ditado.active()) Cap.ditado.stop().catch(() => {});
  if (f && f.aoFechar) f.aoFechar();
  desenhar();
  abrirTempoPendente();
}
const cabecalho = (titulo, chave) => `<header><div style="display:flex;gap:8px;align-items:center;min-width:0"><h2>${titulo}</h2>${chave ? ajuda(chave) : ""}</div><button class="fechar" data-acao="fechar-folha" aria-label="Fechar">×</button></header>`;
const valor = sel => { const el = document.querySelector("#folha " + sel); return el ? el.value : ""; };
const marcado = sel => { const el = document.querySelector("#folha " + sel); return !!(el && el.checked); };
/* tocar na foto abre o visor (visor.js) com todas as fotos do mesmo bloco */
const fotoQueAbre = (id, k) => `<button type="button" class="ver-foto" data-acao="ver-foto" data-k="${k}" aria-label="Ver a foto grande">${imgFoto(id, "")}</button>`;
const blocoFotos = (ids, acaoRemover) => `<div class="fotos" id="f-fotos" data-rem="${acaoRemover}">${ids.map((id, k) => `<div class="foto">${fotoQueAbre(id, k)}${acaoRemover === "nada" ? "" : `<button type="button" data-acao="${acaoRemover}" data-k="${k}" aria-label="Tirar esta foto">×</button>`}</div>`).join("")}</div>`;
const botoesDeMidia = () => `${Cap.ditado ? `<button type="button" class="mic" id="mic" data-acao="ditar" title="Ditar" aria-label="Ditar">${ICO.mic}</button>` : ""}${Cap.fotos ? `<button type="button" class="mic" data-acao="escolher-foto" title="Anexar foto ou print" aria-label="Anexar foto ou print">${ICO.foto}</button>` : ""}`;

/* ---------- fotos ---------- */
/* O envio pode demorar minutos, entao nada espera por ele. Cada folha tem a propria lista de fotos
   (C.fotos ou E.fotos). Se ela foi salva antes de o envio acabar, a foto entra direto no item salvo. */
const fotosEmEnvio = new WeakMap(), itemDasFotos = new WeakMap();
/* A lista de fotos da folha do Passo aponta para o passo dela: a foto entra la mesmo se a folha fechou antes de o envio acabar. */
const passoDasFotos = new WeakMap();
const temFoto = ids => ids.length > 0 || (fotosEmEnvio.get(ids) || 0) > 0;
/* Devolve o que dizer a ele. Se o envio falhar, o erro vai para quem chamou. */
async function enviarFoto(ids, arquivo) {
  fotosEmEnvio.set(ids, (fotosEmEnvio.get(ids) || 0) + 1);
  try {
    const { id } = await Cap.fotos.upload(arquivo);
    const alvoPasso = passoDasFotos.get(ids);
    if (alvoPasso) return fotoQueChegouNoPasso(ids, alvoPasso, id);
    if (!itemDasFotos.has(ids)) { ids.push(id); return "Foto anexada."; }
    const it = acharItem(itemDasFotos.get(ids));
    if (!it) return "A foto subiu, mas o item dela não está mais aqui.";
    it.fotos = (it.fotos || []).concat(id);
    Banco.item(it);
    return `Foto anexada a “${it.titulo}”.`;
  } finally { fotosEmEnvio.set(ids, fotosEmEnvio.get(ids) - 1); }
}

/* ---------- o "+": capturar ---------- */
const C = { tipo: "entrada", texto: "", fotos: [], quando: "", alarme: "lembrete", naAgenda: true, enviando: false, rota: "", sub: "", novaSub: false, vira: "anotacao" };
const TIPOS = [["entrada", "Entrada", ICO.entrada], ["tarefa", "Tarefa", ICO.acoes], ["hoje", "Para hoje", ICO.hoje], ["lembrete", "Lembrete", ICO.sino],
  ["timer", "Timer", ICO.relogio], ["plano", "Plano de voo", ICO.planos], ["despejo", "Despejo mental", ICO.despejo], ["torre", "O que faço?", ICO.torre]];
function guardarDigitado() { const t = document.querySelector("#folha #c-texto"); if (t) C.texto = t.value; const q = document.querySelector("#folha #c-quando"); if (q) C.quando = q.value; }
const folhaCaptura = {
  desenhar() {
    const t = C.tipo;
    const tipos = `<div class="tipos" role="group" aria-label="O que você quer criar">${TIPOS.map(([k, n, ico]) => `<button type="button" data-tipo="${k}" aria-pressed="${t === k}">${ico}<span>${n}</span></button>`).join("")}</div>`;
    let corpo;
    if (t === "timer") corpo = `<div class="rotulo">Quanto tempo de foco? ${ajuda("timer")}</div><div class="tipos">${[2, 10, 25, 50].map(m => `<button type="button" data-acao="timer-iniciar" data-min="${m}"><span class="mono" style="font-size:1.3rem">${m}</span><span>min</span></button>`).join("")}</div>
      <label class="campo"><span class="rotulo">Em quê? (opcional)</span><input type="text" id="c-texto" value="${esc(C.texto)}" placeholder="Nome da tarefa"></label>`;
    else if (t === "lembrete") corpo = `<label class="campo"><span class="rotulo">Lembrar de… ${ajuda("lembrete")}</span><input type="text" id="c-texto" data-foco value="${esc(C.texto)}" placeholder="O que não pode esquecer"></label>
      <label class="campo"><span class="rotulo">Quando</span><input type="datetime-local" id="c-quando" value="${esc(C.quando)}"></label>
      ${caixaTipo("c", C.alarme)}
      ${Cap.mcp ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="c-agenda" ${C.naAgenda ? "checked" : ""} style="width:20px;height:20px"> Pôr na Google Agenda, para o celular tocar na hora</label>` : ""}
      ${blocoFotos(C.fotos, "tirar-foto-captura")}
      <div class="rodape" style="justify-content:space-between"><span style="display:flex;gap:6px">${botoesDeMidia()}</span><button class="bt forte" data-acao="capturar"${C.enviando ? " disabled" : ""}>${C.enviando ? "Guardando…" : "Criar lembrete"}</button></div>
      ${Cap.fotos ? '<p class="sub">No PC, Ctrl+V cola um print.</p>' : ""}`;
    else {
      const dica = { entrada: "O que está na sua cabeça? Escreva ou dite, sem organizar.", tarefa: "Qual é a ação? Um passo concreto.", hoje: "O que você vai fazer hoje?", despejo: "Uma coisa por linha." }[t];
      corpo = `<div class="rotulo">${{ entrada: "Caixa de entrada", tarefa: "Próxima ação", hoje: "Entra na lista de hoje", despejo: "Despejo mental" }[t]} ${ajuda(t === "despejo" ? "despejo" : t === "entrada" ? "entrada" : t === "hoje" ? "hoje" : "proximas")}</div>
        <textarea id="c-texto" data-foco placeholder="${dica}" ${t === "despejo" ? 'style="min-height:190px"' : ""}>${esc(C.texto)}</textarea><div id="c-parcial" class="apagado" style="min-height:1.2em;font-size:.9rem"></div>
        ${t === "despejo" ? `<div class="campo"><span class="rotulo">Cada linha vira ${ajuda("cadalinha")}</span><div class="trilho" role="group" aria-label="Cada linha vira">${
          [["anotacao", "Anotação"], ["entrada", "Item da Caixa de entrada"]].map(([v, n]) => `<button type="button" class="pilula" data-acao="despejo-vira" data-v="${v}" aria-pressed="${C.vira === v}">${n}</button>`).join("")}</div></div>
        ${C.vira === "anotacao" ? `<div class="campo"><span class="rotulo">Onde guardar ${ajuda("ondeguardar")}</span>${camposDeDestino("c", C, { soPasta: true })}</div>` : ""}` : ""}
        ${blocoFotos(C.fotos, "tirar-foto-captura")}
        <div class="rodape" style="justify-content:space-between"><span style="display:flex;gap:6px">${botoesDeMidia()}</span><button class="bt forte" data-acao="capturar">${t === "despejo" ? "Guardar tudo" : "Guardar"}</button></div>
        <p class="sub">No PC, Ctrl+Enter guarda${Cap.fotos ? " e Ctrl+V cola um print" : ""}.</p>`;
    }
    return cabecalho("Novo") + tipos + corpo;
  },
};
function abrirCaptura(tipo) {
  C.tipo = tipo || "entrada"; C.texto = ""; C.fotos = []; C.quando = ""; C.alarme = "lembrete"; C.enviando = false;
  C.rota = ""; C.sub = ""; C.novaSub = false; C.vira = "anotacao";
  abrirFolha(folhaCaptura);
}
async function capturar() {
  guardarDigitado();
  const texto = C.texto.trim(), t = C.tipo;
  if (t === "despejo") {
    const linhas = texto.split(/\n+/).map(s => s.trim()).filter(Boolean);
    if (!linhas.length && !temFoto(C.fotos)) return brinde("Escreva ou dite alguma coisa primeiro.");
    if (!linhas.length) linhas.push("Foto");  // so o print: um item, como nos outros tipos
    /* as fotos vao para o PRIMEIRO item; a que ainda esta subindo cai nele tambem (itemDasFotos) */
    const anotacao = C.vira !== "entrada";
    const rota = anotacao && rotaPorId(C.rota) ? C.rota : "", sub = rota && subDaRota(rota, C.sub) ? C.sub : "";
    const itens = linhas.map((l, k) => {
      const it = novoItem(anotacao ? { titulo: l, criado: agora() + k, rota: rota || null, sub: sub || null } : { titulo: l, criado: agora() + k });
      if (k === 0) it.fotos = C.fotos.slice();
      return anotacao ? paraAnotacao(it) : it;
    });
    itens.forEach(it => Banco.item(it));
    itemDasFotos.set(C.fotos, itens[0].id);
    fecharFolha();
    return brinde(anotacao ? `${itens.length} ${itens.length === 1 ? "anotação guardada" : "anotações guardadas"} em ${nomeDaPasta(rota, sub)}.`
      : `${itens.length} ${itens.length === 1 ? "item guardado" : "itens guardados"} na caixa de entrada.`);
  }
  if (!texto && !temFoto(C.fotos)) return brinde("Escreva alguma coisa primeiro.");
  const [titulo, ...resto] = texto.split("\n");
  const it = novoItem({ titulo: titulo.trim() || "Foto", nota: resto.join("\n").trim(), fotos: C.fotos.slice() });
  if (t === "tarefa" || t === "hoje") { it.lista = "proximas"; if (t === "hoje") it.hoje = diaISO(); }
  if (t === "lembrete") {
    if (!C.quando) return brinde("Escolha o dia e a hora do lembrete.");
    it.lista = "proximas"; it.quando = C.quando; it.alarme = C.alarme;
    if (Cap.mcp && marcado("#c-agenda")) {
      C.enviando = true; redesenharFolha();
      try { it.agenda = await criarNaAgenda(it); } catch (e) { brinde(mensagemDaAgenda(e)); }
      C.enviando = false;
    }
  }
  Banco.item(it);
  itemDasFotos.set(C.fotos, it.id);
  fecharFolha();
  brinde({ entrada: "Guardado na caixa de entrada.", tarefa: "Próxima ação criada.", hoje: "Entrou na lista de hoje.", lembrete: it.agenda ? "Lembrete criado e posto na Google Agenda." : "Lembrete criado." }[t], () => Banco.apagarItem(it.id));
}

/* ---------- rota, subcategoria, milhas e prazo (Ficha e triagem) ---------- */
const milhasValidas = m => (MILHAS.includes(Number(m)) ? Number(m) : null);
const estadoDoDestino = p => (p === "c" ? C : folhaAtual ? (p === "e" ? folhaAtual.E : folhaAtual.Tr) : null);
/* Prazo como esta nos campos: "" sem data, "AAAA-MM-DD" ou "AAAA-MM-DDTHH:MM". undefined = a folha nao tem o campo.
   Hora sem data nao guarda nada. */
function lerPrazo(p) {
  const el = document.querySelector(`#folha #${p}-prazo`);
  if (!el) return undefined;
  if (!el.value) return "";
  const h = valor(`#${p}-prazo-hora`);
  return h ? el.value + "T" + h : el.value;
}
function avisoDoCampo(quando, lugares) { return quando ? avisoDaGrade(quando, lugares || []) : ""; }
/* As pilulas de lugar da ficha e da triagem: acendem e apagam, quantas quiser. */
function pilulasDeLugar(marcados, acao, id) {
  return `<div class="trilho lugares"${id ? ` id="${id}"` : ""} role="group" aria-label="Onde dá para fazer">${locais().map(([c, n]) => `<button type="button" class="pilula" data-acao="${acao}" data-c="${esc(c)}" aria-pressed="${marcados.includes(c)}">${esc(n)}</button>`).join("")}</div>`;
}
/* Os quatro campos de destino. `est` guarda o que esta escolhido (E na Ficha, Tr na triagem). */
function camposDeDestino(p, est, { semPrazo, soPasta } = {}) {
  return `<div class="destino" id="${p}-destino">${camposDeDestinoMiolo(p, est, semPrazo, soPasta)}</div>`;
}
function camposDeDestinoMiolo(p, est, semPrazo, soPasta) {
  const pil = (acao, v, rot, on) => `<button type="button" class="pilula" data-acao="${acao}" data-p="${p}" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
  const rota = rotaPorId(est.rota);
  const subs = rota ? rota.subs : [], subAtual = subs.find(s => s.id === est.sub);
  const prazo = String(est.prazo || "");
  return `<div class="campo"><span class="rotulo">Rota ${ajuda("rota")}</span><div class="trilho" role="group" aria-label="Rota">${
      pil("dest-rota", "", "Sem rota", !rota) + rotas().map(r => pil("dest-rota", r.id, r.nome, !!rota && rota.id === r.id)).join("")}</div></div>
    ${rota ? `<label class="campo"><span class="rotulo">Subcategoria ${ajuda("sub")}</span><select id="${p}-sub"><option value="">—</option>${
      subs.map(s => `<option value="${esc(s.id)}"${subAtual && subAtual.id === s.id ? " selected" : ""}>${esc(s.nome)}</option>`).join("")}<option value="__nova">+ nova</option></select></label>
      ${est.novaSub ? `<div class="linha2"><input type="text" id="${p}-sub-nome" placeholder="Nome da subcategoria" aria-label="Nome da nova subcategoria" data-foco><button type="button" class="bt" data-acao="dest-sub-nova" data-p="${p}">Criar</button></div>` : ""}` : ""}
    ${soPasta ? "" : `<div class="campo"><span class="rotulo">Milhas ${ajuda("milhas")}</span><div class="trilho" role="group" aria-label="Milhas">${
      MILHAS.map(m => pil("dest-milhas", m, String(m), est.milhas === m)).join("")}</div></div>`}
    ${semPrazo || soPasta ? "" : `<div class="linha2"><label class="campo"><span class="rotulo">Prazo ${ajuda("prazo")}</span><input type="date" id="${p}-prazo" value="${esc(prazo.slice(0, 10))}"></label>
      <label class="campo"><span class="rotulo">Hora (opcional)</span><input type="time" id="${p}-prazo-hora" value="${esc(prazo.slice(11, 16))}"></label></div>`}`;
}
/* Redesenha so o bloco: refazer a folha toda apagaria o que ele ja digitou nos outros campos. */
function redesenharDestino(p) {
  const est = estadoDoDestino(p), el = document.getElementById(p + "-destino");
  if (!est || !folhaAtual) return;
  if (!el || !el.querySelector) return redesenharFolha();
  const semPrazo = p === "e" && est.lista === "passo";
  el.innerHTML = camposDeDestinoMiolo(p, est, semPrazo, p === "c" || (p === "e" && est.lista === "referencia") || (p === "t" && est.passo === "referencia"));
  if (p === "t" && est.passo === "importante") { el.innerHTML = camposDoImportante(est); return; }
  const foco = el.querySelector("[data-foco]"); if (foco) foco.focus({ preventScroll: true });
}
/* O que estava nos campos de prazo passa para o estado antes de redesenhar o bloco. */
function guardarPrazoDaTela(p, est) { const v = lerPrazo(p); if (v !== undefined) est.prazo = v; }
function mudouSubDoDestino(el) {
  const p = el.id[0], est = estadoDoDestino(p); if (!est) return;
  if (el.value === "__nova") { est.novaSub = true; guardarPrazoDaTela(p, est); botoesMudaram(); return redesenharDestino(p); }
  est.sub = el.value; est.novaSub = false;
}
const ACOES_DESTINO = {
  "dest-rota"(d) {
    const est = estadoDoDestino(d.p); if (!est) return;
    guardarPrazoDaTela(d.p, est);
    if (est.rota !== d.v) { est.rota = d.v; est.sub = ""; }
    est.novaSub = false; botoesMudaram(); redesenharDestino(d.p);
  },
  "dest-milhas"(d) {
    const est = estadoDoDestino(d.p); if (!est) return;
    guardarPrazoDaTela(d.p, est);
    const fixa = d.p === "t" && est.passo === "importante";  // la a milha e sempre uma: tocar de novo a mantem
    est.milhas = est.milhas === Number(d.v) && !fixa ? null : milhasValidas(d.v);
    redesenharDestino(d.p);
  },
  /* Escolher um bloco de hoje poe a estrela (a caixa "Fazer hoje"); E.hoje continua sendo o que havia ao abrir.
     Um bloco de outro dia desmarca a estrela e poe o dia em "Fazer no dia": os dois mostram a mesma coisa.
     Se a escolha volta para hoje ou para Qualquer hora, o dia que o bloco pos no campo sai de la. */
  "ficha-bloco"(d) {
    const E = folhaAtual && folhaAtual.E; if (!E) return;
    E.bloco = d.v || ""; E.blocoEm = E.bloco ? E.blocoDia : "";
    const futuro = !!E.bloco && E.blocoEm > diaISO(), c = document.querySelector("#folha #e-hoje");
    if (!futuro) desfazerDiaDoBloco(E);
    if (E.bloco) {
      E.hojeNaTela = !futuro;
      if (c) c.checked = !futuro;
      if (futuro) poeDiaNaTela(E, E.blocoEm, E.blocoEm);
    }
    redesenharCampoDoBloco();
  },
  /* A fileira de dia do campo Bloco: so muda quais blocos aparecem, nunca grava. `v`: hoje, amanha, outro ou uma data. */
  "ficha-bloco-dia"(d) { escolherDiaDoBloco(d.v); },
  "dest-sub-nova"(d) {
    const est = estadoDoDestino(d.p), rota = est && rotaPorId(est.rota); if (!rota || toqueRepetido()) return;
    const nome = valor(`#${d.p}-sub-nome`).trim();
    if (!nome) return brinde("Escreva o nome da subcategoria.");
    const subs = rota.subs.slice(), ja = subs.find(s => semAcento(s.nome) === semAcento(nome)), id = ja ? ja.id : novoId();
    if (!ja) { subs.push({ id, nome }); Banco.cfg({ ["rota." + rota.id]: { nome: rota.nome, peso: rota.peso, ordem: rota.ordem, subs } }); }
    guardarPrazoDaTela(d.p, est);
    est.sub = id; est.novaSub = false; botoesMudaram(); redesenharDestino(d.p);
  },
  /* a rota na folha "Editar plano" */
  "plano-rota"(d) {
    const PE = folhaAtual && folhaAtual.PE; if (!PE) return;
    lerEdicaoDoPlano(PE).rota = d.v || "";
    redesenharFolha("#nenhum");
  },
};
/* Na triagem: so o que ele escolheu entra no item; nada escolhido deixa o item como estava. */
function destinoDaTriagem(it, Tr) {
  if (Tr.rota && rotaPorId(Tr.rota)) { it.rota = Tr.rota; if (Tr.sub && subDaRota(Tr.rota, Tr.sub)) it.sub = Tr.sub; }
  if (Tr.milhas) it.milhas = Tr.milhas;
  if (Tr.prazo) it.prazo = Tr.prazo;
}
/* A dica do lembrete: onde a hora cai na grade do dia. */
function marcarLugar(estado, chave, c, bt) {
  estado[chave] = alternarLugar(estado[chave], c);
  if (bt && bt.parentElement) for (const b of bt.parentElement.querySelectorAll("[data-c]")) b.setAttribute("aria-pressed", String(estado[chave].includes(b.dataset.c)));
  atualizarAvisoDaGrade();
}
function atualizarAvisoDaGrade() {
  const E = folhaAtual && folhaAtual.E, Tr = folhaAtual && folhaAtual.Tr, p = E ? "e" : Tr ? "t" : "";
  const el = p && document.getElementById(p + "-grade"); if (!el) return;
  const dia = p === "t" ? valor("#t-dia") : "", hora = p === "t" ? valor("#t-hora") : "";  // a triagem tem Dia e Hora separados
  const quando = p === "e" ? valor("#e-quando") : dia && hora ? dia + "T" + hora : "";
  const txt = avisoDoCampo(quando, p === "e" ? E.ctxs : Tr.ctxs);
  el.textContent = txt; el.hidden = !txt;
}

/* ---------- editar um item ---------- */
function abrirEdicao(id) {
  const it = PV.itens.get(id) || PV.arquivo.find(i => i.id === id);
  if (!it) return;
  /* lista, datas, plano e tipo como estavam ao abrir: salvar so muda o que ele mudou (outro aparelho
     pode ter adiado, feito o passo virar tarefa, mudado de escala...) */
  const doPlano = PV.planos.get(it.plano);
  const E = { fotos: (it.fotos || []).slice(), fotosAoAbrir: (it.fotos || []).slice(), lista: it.lista, plano: it.plano || null, escala: doPlano ? escalaValida(doPlano, it.escala) : null,
    quando: quandoNoCampo(it.quando), dia: it.dia || "", hoje: !!(it.hoje && it.hoje <= diaISO()), sapo: !!it.sapo, alarme: alarmeInicial(it),
    rota: it.rota || "", sub: it.sub || "", milhas: milhasValidas(it.milhas), prazo: String(it.prazo || "").slice(0, 16) };
  /* a estrela (E.hoje) so aparece em quem e de hoje; um hoje no futuro fica como esta */
  E.alarmeAoAbrir = E.alarme;
  E.ctxs = it.lista === "referencia" || !locais().length ? null : lugaresVivos(it);  // os lugares marcados; null = a ficha nao tem o campo
  E.ctxsAoAbrir = E.ctxs && E.ctxs.slice();
  const blocoValido = it.bloco && it.bloco.dia >= diaISO() && it.bloco.id;  // de hoje em diante; "" = Qualquer hora
  E.bloco = E.blocoAoAbrir = blocoValido ? it.bloco.id : "";
  E.blocoEm = E.blocoEmAoAbrir = blocoValido ? it.bloco.dia : "";
  E.blocoDia = E.blocoEm || diaISO();  // o dia que o campo mostra; trocar nao grava nada
  E.blocoOutro = E.blocoDia !== diaISO() && E.blocoDia !== diaMais(agora(), 1);
  E.abertaEm = diaISO(); E.diaDoBloco = "";  // o dia em que a ficha abriu manda no salvar, mesmo depois da meia-noite
  E.hojeNaTela = E.hoje; E.diaNaTela = E.dia;  // o que a tela mostra; sobrevive a redesenhar a folha
  E.iaAoAbrir = iaDe(it) ? { agente: it.ia.agente || "", link: it.ia.link || "", pedido: it.ia.pedido || "" } : null;
  Object.assign(E, { rotaAoAbrir: E.rota, subAoAbrir: E.sub, milhasAoAbrir: E.milhas, prazoAoAbrir: E.prazo });
  /* Repetir (recorrencia.js): so em tarefa de Proximas ou Aguardando; numa ocorrencia, mostra a regra da serie.
     O conteudo como estava ao abrir: mudar algum destes numa ocorrencia pergunta "Só esta" ou "Esta e as próximas". */
  const serieAberta = serieDoItem(it);
  E.rep = ["proximas", "aguardando"].includes(it.lista) ? repDaRegra(serieAberta && serieAberta.regra) : null;  // null = a ficha nao tem o campo
  E.repAoAbrir = E.rep && copia(E.rep);
  Object.assign(E, { tituloAoAbrir: it.titulo, notaAoAbrir: String(it.nota || "").trim(), minutosAoAbrir: it.minutos || null, quemAoAbrir: String(it.quem || "").trim() });
  const passo = it.lista === "passo", guardado = it.lista === "origem", anot = it.lista === "referencia";  // escondidos das listas: nada aqui tem data nem toca
  abrirFolha({
    E, id,
    H: { aberto: false, estado: "nada", linhas: [] },  // o Historico, recolhido (telas-registro.js)
    desenhar() {
      const chk = (idc, rot, on, chave) => `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="${idc}" ${on ? "checked" : ""} style="width:20px;height:20px"> ${rot} ${chave ? ajuda(chave) : ""}</label>`;
      return cabecalho("Ficha") + `
        <label class="campo"><span class="rotulo">O quê</span><input type="text" id="e-titulo" value="${esc(it.titulo)}"></label>
        <label class="campo"><span class="rotulo">Detalhes</span><textarea id="e-nota" placeholder="Detalhes, links, telefone…">${esc(it.nota || "")}</textarea></label>
        ${blocoLinks(it)}${blocoFotos(E.fotos, "tirar-foto-edicao")}
        <label class="campo"><span class="rotulo">Lista</span><select id="e-lista">${listasDaFicha(it).map(([k, n]) => `<option value="${esc(k)}"${it.lista === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        ${E.ctxs ? `<div class="campo"><span class="rotulo">Onde ${ajuda("contexto")}</span>${pilulasDeLugar(E.ctxs, "ficha-ctx", "e-ctx")}</div>` : ""}
        ${anot ? `<p class="sub">Anotação: não toca, não entra em Hoje e não conta em nada. ${ajuda("anotacao")}</p>` : passo ? `<p class="sub">Passo do plano: fica fora das listas até virar tarefa. ${ajuda("passos")}</p>` : guardado ? `<p class="sub">Guardado no plano: as datas não tocam enquanto ele estiver aqui. Escolha outra lista para devolver. ${ajuda("deondeveio")}</p>` : ""}
        <div class="linha2">${passo || anot ? "" : chk("e-hoje", "Fazer hoje", E.hojeNaTela, "hoje") + chk("e-sapo", "Sapo do dia", !!it.sapo, "sapo")}</div>
        ${passo || guardado || anot ? "" : `<div id="e-bloco">${campoDoBloco(it, E)}</div>`}
        ${passo || guardado || anot ? "" : `<div id="e-subs">${campoDeSubtarefas(it, "", false, !!E.ordenandoPassos)}</div>`}
        ${camposDeDestino("e", E, { semPrazo: passo, soPasta: anot })}
        ${anot ? "" : `<div class="linha2"><label class="campo"><span class="rotulo">Minutos ${ajuda("minutos")}</span><input type="number" id="e-min" min="1" max="600" inputmode="numeric" value="${it.minutos || ""}"></label>
          <label class="campo"><span class="rotulo">Esperando de quem</span><input type="text" id="e-quem" value="${esc(it.quem || "")}"></label></div>`}
        ${passo || anot ? "" : `<label class="campo"><span class="rotulo">Fazer no dia (não toca) ${ajuda("dia")}</span><input type="date" id="e-dia" value="${esc(E.diaNaTela)}"></label>
        <label class="campo"><span class="rotulo">Lembrete: dia e hora (toca) ${ajuda("lembrete")}</span><input type="datetime-local" id="e-quando" value="${esc(E.quando)}"></label>
        <p class="sub" id="e-grade"${avisoDoCampo(E.quando, E.ctxs) ? "" : " hidden"}>${esc(avisoDoCampo(E.quando, E.ctxs))}</p>
        ${caixaTipo("e", E.alarme, !E.quando)}`}
        ${E.rep ? `<div id="e-repetir">${campoRepetir(E)}</div>` : ""}
        ${anot ? "" : linkSeguro(it.agenda) ? `<p class="sub">Já está na <a href="${esc(it.agenda)}" target="_blank" rel="noopener">Google Agenda</a>.</p>` : Cap.mcp ? chk("e-agenda", "Pôr na Google Agenda ao salvar", false, "agenda") : ""}
        ${guardado || anot ? "" : `<div class="linha2"><label class="campo"><span class="rotulo">Plano de voo</span><select id="e-plano">${opcoesDePlano(it)}</select></label>
          <label class="campo"><span class="rotulo">Escala</span><select id="e-escala">${opcoesDeEscala(PV.planos.get(it.plano), it.escala)}</select></label></div>`}
        ${passo || guardado || anot ? "" : iaSecaoDaFicha(it)}
        <div class="av-botoes">${passo && !it.feitoEm ? `<button class="bt ceu" data-acao="ficha-virar-tarefa" data-id="${esc(it.id)}">${ICO.acoes}Virar tarefa</button>` : ""}${anot ? `<button class="bt ceu" data-acao="anot-virar-tarefa" data-id="${esc(it.id)}">${ICO.acoes}Virar tarefa</button>` : ""}${
          planoQueNasceuDe(it.id) ? `<button class="bt" data-acao="ficha-abrir-plano" data-id="${esc(it.id)}" data-plano="${esc(planoQueNasceuDe(it.id).id)}">${ICO.planos}Abrir o plano de voo</button>`
          : anot ? "" : podeVirarPlano(it) ? `<button class="bt" data-acao="ficha-virar-plano" data-id="${esc(it.id)}">${ICO.planos}${rascunhoDoItem(it.id) ? "Continuar o plano de voo" : "Virar plano de voo"}</button>` : ""}</div>
        <div id="e-serie-pergunta" class="serie-pergunta" hidden></div>
        <div class="rodape" style="justify-content:space-between"><span style="display:flex;gap:6px">${Cap.fotos ? `<button type="button" class="mic" data-acao="escolher-foto" aria-label="Anexar foto">${ICO.foto}</button>` : ""}<button class="bt perigo" data-acao="item-lixo" data-id="${it.id}">${ICO.lixo}${it.lista === "lixo" ? "Apagar de vez" : "Lixo"}</button></span>
          <span style="display:flex;gap:6px">${guardado || anot ? "" : `<button class="bt" data-acao="concluir" data-id="${it.id}" data-para="${it.feitoEm ? "aberta" : "feita"}" data-fecha="1">${it.feitoEm ? "Reabrir" : "Concluir"}</button>`}<button class="bt forte" data-acao="salvar-item" data-id="${it.id}">Salvar</button></span></div>
        <div id="e-hist">${blocoHistorico(it, this && this.H)}</div>`;
    },
  });
}
/* Os passos da tarefa na Ficha. Valem na hora (nao esperam o Salvar): salvarItem nunca escreve `subtarefas`.
   comFazer: a lista do Dividir (Agora), com "Fazer este" e sem editar. ordenando: setas e arrastar no lugar do "x". */
function campoDeSubtarefas(it, rascunho = "", comFazer = false, ordenando = false) {
  const subs = subtarefasDe(it), id = esc(it.id), ordem = ordenando && !comFazer && subs.length >= 2;
  const etq = p => rotulosDoPasso(p).map(r => `<span class="etq">${esc(r)}</span>`).join("");
  const seta = (p, dir, rotulo, ico, ponta) => `<button type="button" class="bt leve" data-acao="sub-mover" data-id="${id}" data-sub="${esc(p.id)}" data-dir="${dir}" aria-label="${rotulo} “${esc(p.texto)}”" title="${rotulo}"${ponta ? " disabled" : ""}>${ico}</button>`;
  const linhas = subs.map((p, k) => {
    const feito = p.feito != null, riscado = feito ? ' style="text-decoration:line-through;opacity:.6"' : "";
    const corpo = comFazer ? `<span class="passo-corpo"><span${riscado}>${esc(p.texto)}</span>${etq(p)}</span>`
      : `<button type="button" class="passo-texto" data-acao="passo-abrir" data-id="${id}" data-sub="${esc(p.id)}" aria-label="Abrir o passo “${esc(p.texto)}”"><span${riscado}>${esc(p.texto)}</span>${etq(p)}</button>`;
    return `<div class="passo-linha"${ordem ? ` data-arrasta="${esc(p.id)}"` : ""}><button type="button" class="pilula" data-acao="sub-marcar" data-id="${id}" data-sub="${esc(p.id)}" data-feito="${feito ? "" : "1"}" aria-pressed="${feito}" aria-label="${feito ? "Desmarcar" : "Marcar como feito"}">${feito ? "✓" : "○"}</button>
    ${corpo}
 ${comFazer && !feito ? `<button type="button" class="bt" data-acao="agora-passo" data-id="${id}" data-sub="${esc(p.id)}">Fazer este</button>` : ""}
    ${ordem ? `<span class="setas">${seta(p, -1, "Subir", "↑", k === 0)}${seta(p, 1, "Descer", "↓", k === subs.length - 1)}</span>`
      : `<button type="button" class="mic" data-acao="sub-tirar" data-id="${id}" data-sub="${esc(p.id)}" aria-label="Tirar este passo">×</button>`}</div>`;
  }).join("");
  const conta = contagemDeSubtarefas(it);
  const botaoOrdem = !comFazer && subs.length >= 2 ? `<span class="passos-ordem"><button type="button" class="bt leve" data-acao="passos-ordem" data-id="${id}" aria-pressed="${!!ordenando}">${ordenando ? "Pronto" : "Mudar ordem"}</button>${ajuda("ordempassos")}</span>` : "";
  return `<div class="campo"><span class="rotulo">Passos${conta ? " " + conta : ""} ${ajuda("subtarefas")}</span>${botaoOrdem}${ordem ? `<div class="passos-lista" data-solta="passos:${id}">${linhas}</div>` : linhas}
    <div class="linha2"><input type="text" id="e-sub-novo" placeholder="Um passo desta tarefa" aria-label="Novo passo" value="${esc(rascunho)}"><button type="button" class="bt" data-acao="sub-add" data-id="${id}">+ passo</button></div></div>`;
}
/* Redesenha so o bloco dos passos: o titulo e a nota que ele esta digitando ficam como estao. */
function redesenharSubtarefas(id) {
  if (!folhaAtual || folhaAtual.id !== id) return;
  const el = document.getElementById("e-subs"), it = acharItem(id);
  if (!el || !it) return;
  el.innerHTML = campoDeSubtarefas(it, valor("#e-sub-novo"), !!folhaAtual.fazerPasso, !!(folhaAtual.E && folhaAtual.E.ordenandoPassos));
  if (typeof ligarArrastar === "function") ligarArrastar();  // as linhas novas, no "Mudar ordem"
}
/* Le o item vivo, aplica a regra pura, grava uma copia nova e redesenha os passos. `fn(it)` devolve
   { subtarefas, feitoEm? } como as funcoes de subtarefas.js, ou null quando nada muda (nao grava). */
function mexerNasSubtarefas(id, fn) {
  const vivo = acharItem(id); if (!vivo) return null;
  const r = fn(vivo);
  if (!r) { redesenharSubtarefas(id); return null; }
  const novo = copia(vivo);
  novo.subtarefas = r.subtarefas;
  if ("feitoEm" in r) novo.feitoEm = r.feitoEm;
  Banco.item(novo);
  redesenharSubtarefas(id);
  botoesMudaram();
  return r;
}
/* ---------- a folha do Passo: texto, detalhes (com links), fotos ---------- */
const passoAberto = () => (folhaAtual && folhaAtual.PS ? folhaAtual : null);
const passoDe = (it, subId) => subtarefasDe(it).find(p => p.id === subId) || null;
function blocoLinksDoPasso(p) {
  const links = linksDoTexto(detalhesDoPasso(p));
  if (!links.length) return "";
  return `<div class="links">${links.map(u => `<a class="bt" href="${esc(u)}" target="_blank" rel="noopener">Abrir ${esc(u.replace(/^https?:\/\//i, "").split(/[/?#]/)[0].replace(/^www\./, "").slice(0, 40))}</a>`).join("")}</div>`;
}
/* O que o passo guarda, para ler enquanto faz (cronometro). Vazio quando nao guarda nada. */
function blocoDetalhesDoPasso(p) {
  if (!p || !passoTemDetalhes(p)) return "";
  const nota = detalhesDoPasso(p).trim(), fotos = fotosDoPasso(p);
  return `<div class="passo-detalhes">${nota ? `<p class="passo-nota">${esc(nota)}</p>` : ""}${blocoLinksDoPasso(p)}${fotos.length ? blocoFotos(fotos, "nada") : ""}</div>`;
}
/* So para ler (o timer correndo): o texto do passo, os detalhes com links e as fotos. Nada se grava aqui. */
function abrirVerPasso(itemId, subId) {
  const it = acharItem(itemId), p = it && passoDe(it, subId);
  if (!p) return brinde("Este passo não existe mais.");
  botoesMudaram();
  abrirFolha({
    VP: { item: itemId, sub: subId },
    desenhar() {
      const vivo = acharItem(itemId), q = vivo && passoDe(vivo, subId);
      return cabecalho("Passo", "verpasso") + (q ? `<p><b>${esc(q.texto)}</b></p>${blocoDetalhesDoPasso(q)}` : `<p class="sub">Este passo não está mais aqui.</p>`)
        + `<div class="rodape"><button type="button" class="bt forte" data-acao="fechar-folha">Fechar</button></div>`;
    },
  });
}
/* `voltar` roda quando a folha fecha (a Ficha volta). */
function abrirPasso(itemId, subId, voltar) {
  const it = acharItem(itemId), p = it && passoDe(it, subId);
  if (!p) { if (voltar) voltar(); return brinde("Este passo não existe mais."); }
  const PS = { item: itemId, sub: subId, fotos: fotosDoPasso(p).slice(), texto: p.texto, nota: detalhesDoPasso(p), confirmar: false };
  passoDasFotos.set(PS.fotos, { item: itemId, sub: subId });
  botoesMudaram();
  abrirFolha({
    PS, aoFechar: voltar || null,
    desenhar() {
      const vivo = acharItem(itemId), q = vivo && passoDe(vivo, subId);
      if (!q) return cabecalho("Passo", "passo") + `<p class="sub">Este passo não está mais aqui.</p><div class="rodape"><button class="bt forte" data-acao="fechar-folha">Fechar</button></div>`;
      const feito = q.feito != null;
      if (PS.confirmar) return cabecalho("Passo", "passo") + `<p><b>${esc(PS.texto)}</b></p><p class="sub">Apagar este passo? Os detalhes e as fotos dele vão junto.</p>
        <div class="rodape"><button type="button" class="bt" data-acao="passo-apagar-nao">Cancelar</button><button type="button" class="bt perigo" data-acao="passo-apagar">Apagar passo</button></div>`;
      return cabecalho("Passo", "passo") + `
        <label class="campo"><span class="rotulo">Texto do passo</span><input type="text" id="p-texto" value="${esc(PS.texto)}"></label>
        <label class="campo"><span class="rotulo">Detalhes</span><textarea id="p-nota" placeholder="Detalhes, links, o que precisar na hora de fazer…">${esc(PS.nota)}</textarea></label>
        ${blocoLinksDoPasso(q)}
        <div class="campo"><span class="rotulo">Fotos</span>${blocoFotos(PS.fotos, "tirar-foto-passo")}</div>
        <div class="rodape" style="justify-content:space-between"><span style="display:flex;gap:6px">${Cap.fotos ? `<button type="button" class="mic" data-acao="escolher-foto" aria-label="Anexar foto" title="Anexar foto ou print">${ICO.foto}</button>` : ""}<button type="button" class="bt perigo" data-acao="passo-apagar">${ICO.lixo}Apagar passo</button></span>
          <span style="display:flex;gap:6px"><button type="button" class="bt" data-acao="passo-feito" data-feito="${feito ? "" : "1"}">${feito ? "Desfazer" : "Feito"}</button><button type="button" class="bt forte" data-acao="passo-salvar">Salvar</button></span></div>`;
    },
  });
}
/* O que ele escreveu na folha do Passo (ou null se os campos nao estao na tela). */
function lerPasso() {
  if (!temCampo("#p-texto")) return null;
  return { texto: valor("#p-texto").trim(), nota: valor("#p-nota").trim() };
}
/* A foto terminou de subir: entra no passo vivo (a folha pode ja ter fechado) e a lista da folha acompanha. */
function fotoQueChegouNoPasso(ids, alvo, fotoId) {
  const it = acharItem(alvo.item), p = it && passoDe(it, alvo.sub);
  if (!p) return "A foto subiu, mas o passo dela não está mais aqui.";
  const novo = copia(it);
  novo.subtarefas = fotosDaSubtarefa(it, alvo.sub, fotosDoPasso(p).concat(fotoId));
  Banco.item(novo);
  ids.splice(0, ids.length, ...fotosDoPasso(passoDe(novo, alvo.sub)));
  redesenharSubtarefas(alvo.item);  // a etiqueta "1 foto" da Ficha, se ela estiver aberta
  return `Foto anexada ao passo “${p.texto}”.`;
}
/* Volta para a Ficha depois do Passo, com o que ele digitava no "+ passo" e a folha que abriu a Ficha. */
function voltarParaFicha(id, abriu, rascunho) {
  botoesMudaram();  // o segundo toque de um duplo toque cairia na Ficha que acabou de reabrir
  abrirEdicao(id);
  if (!folhaAtual || !folhaAtual.E) return;
  if (abriu) folhaAtual.aoFechar = abriu;
  const c = rascunho && document.querySelector("#folha #e-sub-novo"); if (c) c.value = rascunho;
}
/* Mudou algo na folha em relacao ao passo vivo? */
const passoMudou = (p, lido) => p.texto !== lido.texto || detalhesDoPasso(p).trim() !== lido.nota;
/* Soltou um passo arrastado (arrastar.js): antesDeId = o passo logo abaixo de onde caiu, ou null para o fim. */
function soltarPasso(zona, subId, antesDeId) {
  const itemId = zona.slice("passos:".length);
  if (toqueRepetido()) return;
  mexerNasSubtarefas(itemId, it => {
    const resto = subtarefasDe(it).filter(p => p.id !== subId), j = antesDeId == null ? resto.length : resto.findIndex(p => p.id === antesDeId);
    if (!passoDe(it, subId) || j < 0) return null;
    const nova = moverSubtarefaPara(it, subId, j);
    return nova.map(p => p.id).join() === subtarefasDe(it).map(p => p.id).join() ? null : { subtarefas: nova };
  });
}
const ACOES_SUBTAREFAS = {
  "sub-add"(d) {
    if (toqueRepetido()) return;
    const texto = valor("#e-sub-novo").trim(); if (!texto) return;
    mexerNasSubtarefas(d.id, it => ({ subtarefas: subtarefasDe(it).concat([novaSubtarefa(texto)]) }));
    const c = document.querySelector("#folha #e-sub-novo"); if (c) { c.value = ""; if (c.focus) c.focus({ preventScroll: true }); }
  },
  "sub-marcar"(d) {
    if (toqueRepetido()) return;
    const feito = !!d.feito, r = mexerNasSubtarefas(d.id, it => marcarSubtarefa(it, d.sub, feito, agora()));
    if (!r || !r.concluiu) return;
    brinde("Todos os passos feitos — tarefa concluída", () => {  // le o item de novo: outro aparelho pode ter mexido
      mexerNasSubtarefas(d.id, it => marcarSubtarefa(it, d.sub, false, agora()));
    });
  },
  "sub-tirar"(d) {
    if (toqueRepetido()) return;
    const vivo = acharItem(d.id), p = vivo && passoDe(vivo, d.sub), k = vivo ? subtarefasDe(vivo).findIndex(x => x.id === d.sub) : -1;
    mexerNasSubtarefas(d.id, it => ({ subtarefas: tirarSubtarefa(it, d.sub) }));
    if (p && passoTemDetalhes(p)) brinde("Passo tirado, com os detalhes dele.", () => {  // devolve no mesmo lugar, se ainda nao voltou
      mexerNasSubtarefas(d.id, it => {
        if (passoDe(it, p.id)) return null;
        const l = subtarefasDe(it).map(copia); l.splice(Math.min(k, l.length), 0, copia(p));
        return { subtarefas: l };
      });
    });
  },
  "sub-mover"(d) {
    if (toqueRepetido()) return;
    mexerNasSubtarefas(d.id, it => {
      const nova = moverSubtarefa(it, d.sub, Number(d.dir));
      return nova.map(p => p.id).join() === subtarefasDe(it).map(p => p.id).join() ? null : { subtarefas: nova };
    });
  },
  "passos-ordem"(d) {
    const f = folhaAtual; if (!f || !f.E || f.id !== d.id) return;
    f.E.ordenandoPassos = !f.E.ordenandoPassos;
    botoesMudaram();
    redesenharSubtarefas(d.id);
  },
  /* Tocar no passo: primeiro salva o que ele escreveu na Ficha (como o "Virar plano"), depois abre o Passo. Ao fechar o Passo, a Ficha volta. */
  async "passo-abrir"(d) {
    const f = folhaAtual; if (!f || !f.E || f.id !== d.id || toqueRepetido()) return;
    const rascunho = valor("#e-sub-novo"), abriu = f.aoFechar || null;
    botoesMudaram();
    f.aoFechar = null;  // salvar fecha a Ficha; quem a abriu so volta quando o Passo fechar
    const pendente = tempoPendente; tempoPendente = null;  // o Tempo! que salvar abriria ficaria por baixo do Passo
    if (!(await salvarItem(d.id))) { f.aoFechar = abriu; tempoPendente = tempoPendente || pendente; return; }
    tempoPendente = pendente || tempoPendente;  // espera de novo: abre quando as folhas fecharem
    const it = acharItem(d.id);
    if (!it || !passoDe(it, d.sub)) { voltarParaFicha(d.id, abriu, rascunho); brinde("Este passo não existe mais."); return; }
    abrirPasso(d.id, d.sub, () => voltarParaFicha(d.id, abriu, rascunho));
  },
  "passo-salvar"() {
    const f = passoAberto(), lido = f && lerPasso(); if (!f || !lido || toqueRepetido()) return;
    if (!lido.texto) return brinde("O passo precisa de um texto.");
    const sumiu = !passoDe(acharItem(f.PS.item) || {}, f.PS.sub);  // outro aparelho apagou o passo
    botoesMudaram();
    mexerNasSubtarefas(f.PS.item, it => { const p = passoDe(it, f.PS.sub); return p && passoMudou(p, lido) ? { subtarefas: editarSubtarefa(it, f.PS.sub, lido) } : null; });
    fecharFolha();
    if (sumiu) brinde("Este passo não existe mais.");
  },
  /* Feito/Desfazer: grava o que ele escreveu junto, e a regra de hoje (o ultimo passo conclui a tarefa, com Desfazer) */
  "passo-feito"(d) {
    const f = passoAberto(), lido = f && lerPasso(); if (!f || !lido || toqueRepetido()) return;
    if (!lido.texto) return brinde("O passo precisa de um texto.");
    const { item, sub } = f.PS, feito = !!d.feito;
    const sumiu = !passoDe(acharItem(item) || {}, sub);
    botoesMudaram();
    const r = mexerNasSubtarefas(item, it => {
      const p = passoDe(it, sub); if (!p) return null;
      const base = Object.assign({}, it, { subtarefas: editarSubtarefa(it, sub, lido) });
      if ((p.feito != null) === feito) return passoMudou(p, lido) ? { subtarefas: base.subtarefas } : null;
      return marcarSubtarefa(base, sub, feito, agora());
    });
    fecharFolha();
    if (sumiu) return brinde("Este passo não existe mais.");
    if (r && r.concluiu) brinde("Todos os passos feitos — tarefa concluída", () => {
      mexerNasSubtarefas(item, it => marcarSubtarefa(it, sub, false, agora()));
    });
  },
  /* Apagar: com detalhes ou fotos, pede confirmacao na propria folha (o que ele digitou fica guardado) */
  "passo-apagar"() {
    const f = passoAberto(); if (!f || toqueRepetido()) return;
    const { item, sub } = f.PS, it = acharItem(item), p = it && passoDe(it, sub);
    const lido = lerPasso();
    if (p && !f.PS.confirmar && (passoTemDetalhes(p) || temFoto(f.PS.fotos) || (lido && lido.nota))) {  // conta tambem o que ele digitou e nao salvou
      if (lido) { f.PS.texto = lido.texto || f.PS.texto; f.PS.nota = lido.nota; }
      f.PS.confirmar = true; botoesMudaram(); return redesenharFolha();
    }
    mexerNasSubtarefas(item, i => (passoDe(i, sub) ? { subtarefas: tirarSubtarefa(i, sub) } : null));
    fecharFolha();
  },
  "passo-apagar-nao"() {
    const f = passoAberto(); if (!f) return;
    f.PS.confirmar = false; botoesMudaram(); redesenharFolha();
  },
  /* tirar uma foto do passo: grava na hora, no passo vivo */
  "tirar-foto-passo"(d) {
    const f = passoAberto(); if (!f || toqueRepetido()) return;  // o duplo toque tiraria a foto que andou para o lugar
    const id = f.PS.fotos[Number(d.k)]; if (!id) return;
    botoesMudaram();
    mexerNasSubtarefas(f.PS.item, it => { const p = passoDe(it, f.PS.sub); return p ? { subtarefas: fotosDaSubtarefa(it, f.PS.sub, fotosDoPasso(p).filter(x => x !== id)) } : null; });
    const vivo = acharItem(f.PS.item), p = vivo && passoDe(vivo, f.PS.sub);
    f.PS.fotos.splice(0, f.PS.fotos.length, ...(p ? fotosDoPasso(p) : f.PS.fotos.filter(x => x !== id)));
    if (typeof redesenharFotos === "function") redesenharFotos();
  },
};
/* O bloco na Ficha: com horario hoje, so diz em que bloco o horario cai; sem horario, uma fileira de dia (Hoje,
   Amanha, Outro dia) e as pilulas dos blocos daquele dia escolhem. O dia mostrado e E.blocoDia; o bloco escolhido, E.bloco
   (do dia E.blocoEm). Trocar o dia mostrado nao tira a escolha. */
function campoDoBloco(it, E, soPilulas) {
  if (!ATIVAS.includes(it.lista) || it.lista === "referencia") return "";
  if (it.quando) {
    const dia = diaISO(), bs = blocosDoDia(dia), id = bs && blocoDoItem(it, dia), b = id && bs.find(x => x.id === id);
    return b ? `<p class="sub">No bloco do horário: ${esc(b.nome)} ${ajuda("bloco")}</p>` : "";
  }
  const hoje = diaISO(), amanha = diaMais(agora(), 1), dia = E.blocoDia || "", bs = dia ? blocosDoDia(dia) : null;
  const diaPil = (v, rot, on) => `<button type="button" class="pilula" data-acao="ficha-bloco-dia" data-v="${v}" aria-pressed="${on}">${rot}</button>`;
  const pil = (v, rot) => `<button type="button" class="pilula" data-acao="ficha-bloco" data-v="${esc(v)}" aria-pressed="${v ? E.bloco === v && E.blocoEm === dia : !E.bloco}">${esc(rot)}</button>`;
  const outro = E.blocoOutro ? `<input type="date" id="e-bloco-dia" min="${hoje}" value="${esc(dia)}" aria-label="Outro dia">` : "";
  const corpo = !dia ? "" : bs ? bs.map(b => pil(b.id, `${b.inicio} ${b.nome}`)).join("") : "";
  const dias = `<div class="trilho" role="group" aria-label="Dia do bloco">${diaPil("hoje", "Hoje", !E.blocoOutro && dia === hoje) + diaPil("amanha", "Amanhã", !E.blocoOutro && dia === amanha) + diaPil("outro", "Outro dia", !!E.blocoOutro)}</div>`;
  const blocos = `<div class="trilho" role="group" aria-label="Bloco">${pil("", "Qualquer hora") + corpo}</div>${dia && !bs ? `<p class="sub">Nesse dia não há blocos na grade.</p>` : ""}`;
  return soPilulas ? { dias, blocos } : `<div class="campo"><span class="rotulo">Bloco ${ajuda("bloco")}</span>
    <div id="e-bloco-dias">${dias}</div>${outro}<div id="e-bloco-blocos">${blocos}</div></div>`;
}
/* `soPilulas`: refaz so a fileira de dia e os blocos; o campo de data que disparou o evento fica como esta. */
const redesenharCampoDoBloco = soPilulas => {
  const E = folhaAtual && folhaAtual.E; if (!E) return;
  const it = acharItem(folhaAtual.id) || {}, el = document.getElementById("e-bloco");
  if (soPilulas && E.blocoOutro) {
    const p = campoDoBloco(it, E, true), a = document.getElementById("e-bloco-dias"), b = document.getElementById("e-bloco-blocos");
    if (p && a && b) { a.innerHTML = p.dias; b.innerHTML = p.blocos; }
    return;
  }
  if (el && el.querySelector) el.innerHTML = campoDoBloco(it, E);
};
/* O dia que um bloco de outro dia pos no campo "Fazer no dia" (E.diaDoBloco) so sai se o campo ainda o mostra. */
const diaDaTela = E => { const c = document.querySelector("#folha #e-dia"); return c ? c.value : E.diaNaTela; };
function poeDiaNaTela(E, dia, doBloco) {
  const c = document.querySelector("#folha #e-dia");
  E.diaNaTela = dia; if (c) c.value = dia; E.diaDoBloco = doBloco || "";
}
function desfazerDiaDoBloco(E) {
  if (E.diaDoBloco && diaDaTela(E) === E.diaDoBloco) poeDiaNaTela(E, E.dia, "");
  E.diaDoBloco = "";
}
/* Marcou ou desmarcou "Fazer hoje" (change da caixa). Marcar com bloco de outro dia: o Bloco volta para Hoje, sem bloco. */
function mudouFazerHoje(marcou) {
  const E = folhaAtual && folhaAtual.E; if (!E) return;
  E.hojeNaTela = !!marcou;
  if (marcou && E.bloco && E.blocoEm > diaISO()) {
    E.bloco = E.blocoEm = ""; E.blocoDia = diaISO(); E.blocoOutro = false;
    desfazerDiaDoBloco(E);
    redesenharCampoDoBloco();
  }
}
/* Mexeu em "Fazer no dia" a mao: com bloco de outro dia escolhido, o Bloco vai para essa data (mesmo id, se existir la) ou para Qualquer hora. */
function mudouFazerNoDia(valorDoCampo) {
  const E = folhaAtual && folhaAtual.E; if (!E) return;
  E.diaNaTela = valorDoCampo; E.diaDoBloco = "";
  const futuro = !!valorDoCampo && valorDoCampo > diaISO();
  if (futuro) {  // um dia que ainda nao chegou nao convive com "Fazer hoje": a tarefa e daquele dia (09/12/2026)
    const c = document.querySelector("#folha #e-hoje"); if (c) c.checked = false;
    E.hojeNaTela = false;
  }
  if (!E.bloco || !(E.blocoEm > diaISO() || futuro)) return;
  const bs = valorDoCampo > diaISO() ? blocosDoDia(valorDoCampo) : null;
  if (bs && bs.some(b => b.id === E.bloco)) E.blocoEm = valorDoCampo;
  else E.bloco = E.blocoEm = "";
  if (valorDoCampo >= diaISO()) { E.blocoDia = valorDoCampo; E.blocoOutro = valorDoCampo !== diaISO() && valorDoCampo !== diaMais(agora(), 1); }
  redesenharCampoDoBloco();
}
/* `v`: hoje, amanha, outro (abre o campo de data, sem blocos ate ter uma data) ou a data escolhida. Nunca grava. */
function escolherDiaDoBloco(v, deCampo) {
  const E = folhaAtual && folhaAtual.E; if (!E) return;
  const hoje = diaISO(), amanha = diaMais(agora(), 1);
  if (v === "outro") { E.blocoOutro = true; if (E.blocoDia === hoje || E.blocoDia === amanha) E.blocoDia = ""; }
  else {
    const dia = v === "hoje" ? hoje : v === "amanha" ? amanha : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) && v >= hoje ? v : "";
    E.blocoDia = dia; E.blocoOutro = v === "outro" || (v !== "hoje" && v !== "amanha" && dia !== hoje && dia !== amanha);
    if (v !== "hoje" && v !== "amanha" && !dia) E.blocoOutro = true;
  }
  redesenharCampoDoBloco(deCampo);
}
/* As listas que a Ficha oferece: as ativas, mais a lista escondida em que o item esta. Uma tarefa do
   plano pode voltar a ser passo, menos o item que deu origem a ele (sumiria da tela do plano). */
function listasDaFicha(it) {
  const listas = [["entrada", "Caixa de entrada"], ["proximas", "Próximas ações"], ["aguardando", "Aguardando"], ["umdia", "Um dia, talvez"], ["referencia", "Anotações"]];
  const p = PV.planos.get(it.plano);
  if (it.lista === "passo" || (p && p.origem !== it.id && ATIVAS.includes(it.lista))) listas.push(["passo", "Passo do plano"]);
  else if (it.lista === "origem") listas.push(["origem", "Guardado no plano"]);
  else if (!ATIVAS.includes(it.lista)) listas.push([it.lista, it.lista === "feito" ? "Concluídos" : "Lixo"]);
  return listas;
}
/* Os planos em voo e o plano atual do item, em qualquer situacao (ate um que ainda nao chegou aqui):
   sem ele na lista, salvar desligaria o item do plano. */
function opcoesDePlano(it) {
  const atual = it.plano && PV.planos.get(it.plano), planos = planosVivos();
  if (atual && !planos.includes(atual)) planos.unshift(atual);
  return `<option value="">Nenhum</option>${it.plano && !atual ? `<option value="${esc(it.plano)}" selected>Plano não encontrado</option>` : ""}${
    planos.map(x => `<option value="${esc(x.id)}"${it.plano === x.id ? " selected" : ""}>${esc(x.destino.slice(0, 40))}</option>`).join("")}`;
}
const opcoesDeEscala = (p, atual) => '<option value="">—</option>' + (p ? p.escalas.map(x => `<option value="${esc(x.id)}"${atual === x.id ? " selected" : ""}>${esc(x.nome.slice(0, 40))}</option>`).join("") : "");
function mostrarEscalas(planoId) {
  const s = document.querySelector("#e-escala");
  if (s) s.innerHTML = opcoesDeEscala(PV.planos.get(planoId));
}
/* Concluir e jogar no lixo, com Desfazer. O Desfazer busca a tarefa de novo: entre um toque e outro
   ela pode ter mudado em outro aparelho, e a copia antiga desfaria essa mudanca. */
const acharItem = id => PV.itens.get(id) || PV.arquivo.find(i => i.id === id);
/* `para` = "feita" ou "aberta": o que o botao dizia quando a ficha abriu. Se a tarefa ja ficou assim
   em outro aparelho, nao muda nada (senao, "Concluir" numa ficha velha reabriria a tarefa). */
function alternarConclusao(id, para) {
  const it = acharItem(id); if (!it) return null;
  if (para && (para === "feita") === !!it.feitoEm) { brinde(it.feitoEm ? "Já estava concluída." : "Já estava aberta."); return it; }
  it.feitoEm = it.feitoEm ? null : agora();
  Banco.item(it);
  if (it.feitoEm) brinde("Concluída.", () => { const x = acharItem(id) || it; x.feitoEm = null; Banco.item(x); });
  return it;
}
/* Numa folha que se redesenha (a vez da escala), o passo de baixo sobe para o lugar do concluido. */
function tocouEmConcluir({ id, para, fecha }) {
  const viva = folhaAtual && folhaAtual.viva;
  if ((viva && toqueRepetido()) || !alternarConclusao(id, para)) return;
  if (fecha) return fecharFolha();
  if (viva) botoesMudaram();
  desenhar();
  atualizarFolhaViva();
}
function mandarParaOLixo(id) {
  const it = acharItem(id); if (!it) return;
  const antes = it.lista;
  it.lista = "lixo"; Banco.item(it);
  brinde("Foi para o lixo.", () => { const x = acharItem(id) || it; x.lista = antes; Banco.item(x); });
}
/* Estrela: tira de hoje ou poe em hoje. Um dia marcado que ainda nao chegou nunca se perde. */
function alternarHoje(id) {
  const it = acharItem(id); if (!it) return;
  if (!marcadaParaHoje(it)) { it.hoje = diaISO(); Banco.item(it); return; }
  const antes = { hoje: it.hoje, dia: it.dia, sapo: it.sapo, bloco: it.bloco }, perdeODia = it.dia && it.dia <= diaISO();
  Object.assign(it, { hoje: null, sapo: false }, perdeODia ? { dia: null } : {});
  if (it.bloco && it.bloco.dia === diaISO()) it.bloco = null;  // sem estrela, sem bloco de hoje
  Banco.item(it);
  if (perdeODia) brinde("Saiu de hoje, e o dia marcado foi tirado.", () => {
    const x = acharItem(id);
    if (x && !x.hoje && !x.dia) { Object.assign(x, antes); Banco.item(x); }
  });
}
function porEmHoje(it) { if (!marcadaParaHoje(it)) it.hoje = diaISO(); }
function alternarSapo(id) {
  const it = acharItem(id); if (!it) return;
  for (const o of PV.itens.values()) if (o.sapo && o.id !== it.id) { o.sapo = false; Banco.item(o); }
  it.sapo = !it.sapo;
  if (it.sapo) porEmHoje(it);
  Banco.item(it);
}
/* Uma vez por dia: o que foi concluido ate ontem vai para o arquivo. O passo concluido fica no plano. */
function guardarConcluidas() {
  const corte = inicioDoDia();
  for (const i of [...PV.itens.values()]) if (i.feitoEm && i.feitoEm < corte && ATIVAS.includes(i.lista) && i.lista !== "referencia") {
    Object.assign(i, { lista: "feito", hoje: null, dia: null, sapo: false });
    Banco.item(i);
  }
}
/* Ha este campo na folha aberta? */
const temCampo = sel => !!document.querySelector("#folha " + sel);
/* Devolve true se salvou (e fechou a Ficha). `forcar.lista` vale no lugar do campo Lista. `forcar.serie`: a resposta
   a "Mudar só esta ou esta e as próximas?" ("esta" ou "proximas"); sem ela, a ocorrencia que mudou de conteudo pergunta
   e nada se grava (devolve false). */
async function salvarItem(id, forcar = {}) {
  const it = acharItem(id);
  if (!it || !folhaAtual || !folhaAtual.E) return false;
  const E = folhaAtual.E, antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null };
  /* a repeticao e lida antes de mexer no item: uma recusa ou a pergunta nao deixam nada pela metade */
  const rep = lerRepetir(E);
  if (rep && rep.erro) { brinde(rep.erro); return false; }
  const serie = serieDoItem(it), repMudou = !!rep && !mesmaRegra(rep.regra, regraDoRep(E.repAoAbrir));
  const conteudo = serie ? conteudoMudadoNaFicha(it, E) : [];
  if (serie && !repMudou && conteudo.length && !forcar.serie) { E.forcarNaPergunta = { lista: forcar.lista }; perguntarSerie(id); return false; }
  const lista = forcar.lista || valor("#e-lista"), hoje = marcado("#e-hoje"), sapo = marcado("#e-sapo"), quando = valor("#e-quando"), dia0 = valor("#e-dia");
  let aviso = "";
  Object.assign(it, { titulo: valor("#e-titulo").trim() || it.titulo, nota: valor("#e-nota").trim() });
  /* so o que estava na tela: a Ficha da anotacao nao tem estes. Se os lugares nao mudaram, nao toca: o id de um local apagado fica */
  if (E.ctxs && !mesmosLugares(E.ctxs, E.ctxsAoAbrir)) porLugares(it, E.ctxs);
  if (temCampo("#e-min")) it.minutos = Number(valor("#e-min")) || null;
  if (temCampo("#e-quem")) it.quem = valor("#e-quem").trim();
  iaGravarDaFicha(it, E.iaAoAbrir);
  const atuais = it.fotos || [], pos = E.fotos.filter(f => !E.fotosAoAbrir.includes(f) && !atuais.includes(f));
  it.fotos = atuais.filter(f => E.fotos.includes(f) || !E.fotosAoAbrir.includes(f)).concat(pos);  // so o que ele pos ou tirou
  if (lista !== E.lista) it.lista = lista;
  if (E.lista !== "passo" && E.lista !== "referencia") {  // a Ficha do passo e a da anotacao nao tem datas
    if (sapo !== E.sapo) it.sapo = sapo;
    const base = E.abertaEm || diaISO();  // o dia em que a ficha abriu: salvar depois da meia-noite nao troca o bloco
    const bFut = !!E.bloco && E.blocoEm > base, bFutura = bFut && !quando;  // com horario, o horario manda: nada de dia nem estrela do bloco
    let dia = dia0;
    if (quando && E.diaDoBloco && dia === E.diaDoBloco) dia = E.dia;  // o dia que o bloco pos no campo nao vale sem o bloco
    if (hoje !== E.hoje) it.hoje = hoje ? diaISO() : null;  // "Fazer hoje" vale o dia de salvar; so o bloco escolhido guarda o dia em que a ficha abriu
    if (dia !== E.dia) it.dia = dia || null;
    /* um hoje futuro (posto por um bloco de outro dia) e a face escondida do "Fazer no dia": acompanha o campo, ou some */
    const blocoMudou = E.bloco !== E.blocoAoAbrir || E.blocoEm !== E.blocoEmAoAbrir;
    if (!(bFutura && blocoMudou) && it.hoje && it.hoje > base && (dia !== E.dia || (!E.bloco && E.blocoAoAbrir))) {
      it.hoje = dia && dia > base ? dia : null;
      if (it.bloco && it.bloco.dia !== (it.hoje || it.dia)) it.bloco = null;
    }
    if (it.sapo && !it.hoje) it.hoje = diaISO();
    if (bFut) {  // bloco de outro dia: manda sobre a estrela e o dia (como o "Amanhã cedo")
      if (bFutura && blocoMudou) Object.assign(it, { bloco: { dia: E.blocoEm, id: E.bloco }, hoje: E.blocoEm, dia: E.blocoEm });
    } else {
      const bloco = hoje ? E.bloco : "";  // sem a estrela nao ha bloco; so grava se mudou em relacao ao que havia ao abrir
      if (bloco !== E.blocoAoAbrir || (bloco && E.blocoEm !== E.blocoEmAoAbrir)) it.bloco = bloco ? { dia: base, id: bloco } : null;
    }
    if (quando.slice(0, 16) !== E.quando) it.quando = quando || null;
    if (it.quando && it.bloco) it.bloco = null;  // o horario manda (5.5); guardado junto, o bloco velho voltaria quando o horario saisse
    if (E.alarme !== E.alarmeAoAbrir) it.alarme = E.alarme;
    const prazo = lerPrazo("e");  // so o que ele mexeu; urgente/importante antigos ficam como estao
    if (prazo !== undefined && prazo !== E.prazoAoAbrir) it.prazo = prazo || null;
  }
  if (E.rota !== E.rotaAoAbrir) it.rota = E.rota || null;
  if (E.sub !== E.subAoAbrir) it.sub = E.sub || null;
  if (E.milhas !== E.milhasAoAbrir) it.milhas = E.milhas;
  if (E.lista !== "origem" && E.lista !== "referencia") {  // o item guardado nao troca de plano: quem manda nele e o plano que nasceu dele
    const plano = valor("#e-plano") || null, escala = valor("#e-escala") || null, p = PV.planos.get(plano);
    if (plano !== E.plano || escala !== E.escala) Object.assign(it, { plano, escala: p ? escalaValida(p, escala) : null });
  }
  if (antes.lista === "origem" && it.lista !== "origem") delete it.antes;  // ele devolveu para uma lista
  if (it.lista === "passo" && !it.plano) { it.lista = "proximas"; aviso = "Sem plano, o passo virou próxima ação."; }
  if (it.lista === "passo") {  // passo nunca tem data, nem a que estava numa Ficha velha
    if (antes.lista !== "passo") aviso = "Voltou a ser passo do plano, sem datas.";
    voltarAPasso(it);
  }
  if (it.lista !== antes.lista || it.plano !== antes.plano || it.escala !== antes.escala) delete it.depois;
  if (it.sapo) for (const o of PV.itens.values()) if (o.id !== it.id && o.sapo && !o.feitoEm) { o.sapo = false; Banco.item(o); }
  if (it.quando && !it.agenda && Cap.mcp && marcado("#e-agenda")) { try { it.agenda = await criarNaAgenda(it); } catch (e) { aviso = mensagemDaAgenda(e); } }
  if (it.lista === "referencia") paraAnotacao(it);  // virou anotacao (ou ja era): nada de data, plano ou lembrete
  const vivo = acharItem(id);  // durante a espera da rede, um passo pode ter ganho foto: os passos nunca saem desta copia velha
  if (vivo && vivo !== it) { if (vivo.subtarefas) it.subtarefas = vivo.subtarefas; else delete it.subtarefas; }
  const depois = repeticaoAoSalvar(it, { rep, repMudou, serie, conteudo, resposta: forcar.serie });
  Banco.item(it); PV.arquivo = PV.arquivo.filter(i => i.id !== it.id || !ATIVAS.includes(it.lista));
  if (depois) depois();
  itemDasFotos.set(E.fotos, it.id);
  fecharFolha();
  if (aviso) brinde(aviso);
  return true;
}

/* ---------- Repetir: o campo da Ficha e a pergunta ao mudar uma ocorrencia (as regras moram em recorrencia.js) ---------- */
/* O que o campo mostra: { tipo: "" | "dia" | "semana" | "mes", dias, diaDoMes }. */
function repDaRegra(regra) {
  const r = regraValida(regra);
  return { tipo: r ? r.tipo : "", dias: r && r.dias ? r.dias.slice() : [], diaDoMes: (r && r.diaDoMes) || null };
}
const regraDoRep = R => (R && R.tipo ? regraValida({ tipo: R.tipo, dias: R.dias, diaDoMes: R.diaDoMes }) : null);
function campoRepetir(E) {
  const R = E.rep, pil = (acao, v, rot, on) => `<button type="button" class="pilula" data-acao="${acao}" data-v="${v}" aria-pressed="${on}">${rot}</button>`;
  return `<div class="campo"><span class="rotulo">Repetir ${ajuda("repetir")}</span>
    <div class="trilho" role="group" aria-label="Repetir">${[["", "Não"], ["dia", "Todo dia"], ["semana", "Toda semana"], ["mes", "Todo mês"]].map(([v, n]) => pil("ficha-repetir", v, n, R.tipo === v)).join("")}</div>
    ${R.tipo === "semana" ? `<div class="trilho" role="group" aria-label="Dias da semana">${DIAS_DA_REPETICAO.map((n, d) => pil("ficha-repetir-dia", d, n, R.dias.includes(d))).join("")}</div>` : ""}
    ${R.tipo === "mes" ? `<label class="no-dia"><span>No dia</span><input type="number" id="e-rep-dia" min="1" max="31" inputmode="numeric" value="${esc(R.diaDoMes || "")}" aria-label="Dia do mês"></label>` : ""}</div>`;
}
/* Redesenha so o campo: refazer a folha toda apagaria o que ele ja digitou nos outros. */
function redesenharRepetir() {
  const E = folhaAtual && folhaAtual.E, el = document.getElementById("e-repetir");
  if (!E || !E.rep) return;
  if (!el || !el.querySelector) return redesenharFolha();
  el.innerHTML = campoRepetir(E);
}
/* O dia do mes digitado passa para o estado antes de redesenhar ou salvar. */
function guardarDiaDoMes(E) { if (temCampo("#e-rep-dia")) E.rep.diaDoMes = Number(valor("#e-rep-dia")) || null; }
/* De onde o campo comeca (o dia da semana e o dia do mes): numa ocorrencia, o dia planejado dela; senao, a
   data-ancora do que esta na tela (lembrete, dia, prazo, hoje). */
function ancoraDaFicha() {
  const it = (folhaAtual && acharItem(folhaAtual.id)) || {};
  if (serieDoItem(it) && ehDataISO(it.serie.data)) return it.serie.data;
  const prazo = lerPrazo("e");
  return ancoraDe({ quando: temCampo("#e-quando") ? valor("#e-quando") : it.quando, dia: temCampo("#e-dia") ? valor("#e-dia") : it.dia, prazo: prazo === undefined ? it.prazo : prazo });
}
/* A regra escolhida na tela: { regra } (null = Não) ou { erro }. undefined = a ficha nao tem o campo. */
function lerRepetir(E) {
  if (!E.rep) return undefined;
  if (E.rep.tipo === "mes") guardarDiaDoMes(E);
  if (!E.rep.tipo) return { regra: null };
  const regra = regraDoRep(E.rep);
  return regra ? { regra } : { regra: null, erro: E.rep.tipo === "semana" ? "Escolha pelo menos um dia da semana." : "Escolha o dia do mês, de 1 a 31." };
}
/* Os campos do modelo que ele mudou na tela (os que perguntam). Datas, lista e alarme nunca perguntam. */
function conteudoMudadoNaFicha(it, E) {
  const m = [];
  if ((valor("#e-titulo").trim() || it.titulo) !== E.tituloAoAbrir) m.push("titulo");
  if (valor("#e-nota").trim() !== E.notaAoAbrir) m.push("nota");
  if (E.rota !== E.rotaAoAbrir) m.push("rota");
  if (E.sub !== E.subAoAbrir) m.push("sub");
  if (E.milhas !== E.milhasAoAbrir) m.push("milhas");
  if (temCampo("#e-min") && (Number(valor("#e-min")) || null) !== E.minutosAoAbrir) m.push("minutos");
  if (E.ctxs && !mesmosLugares(E.ctxs, E.ctxsAoAbrir)) m.push("lugares");
  if (temCampo("#e-quem") && valor("#e-quem").trim() !== E.quemAoAbrir) m.push("quem");
  return m;
}
/* A pergunta aparece dentro da propria Ficha, logo acima do Salvar: o que ele digitou continua nos campos. */
function perguntarSerie(id) {
  const el = document.getElementById("e-serie-pergunta");
  botoesMudaram();
  if (!el) return;
  const op = (v, titulo, sub) => `<button type="button" class="escolha" data-acao="serie-salvar" data-id="${esc(id)}" data-v="${v}">${ICO.check}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  el.innerHTML = `<p><b>Mudar só esta ou esta e as próximas?</b> ${ajuda("repetir")}</p><div class="escolhas">${
    op("esta", "Só esta", "As outras repetições ficam como estão.")}${op("proximas", "Esta e as próximas", "Vale também para as que vêm depois desta e para as que ainda vão nascer.")}</div>`;
  el.hidden = false;
  if (el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
}
/* O que a Ficha muda na repeticao, antes de gravar o item. Devolve o que fazer depois de grava-lo (ou null). */
function repeticaoAoSalvar(it, { rep, repMudou, serie, conteudo, resposta }) {
  if (serie && repMudou) return mudarRegraDaOcorrencia(it, serie, rep.regra, conteudo);
  if (!serie && repMudou && rep.regra && ["proximas", "aguardando"].includes(it.lista)) return criarSerieDoItem(it, rep.regra);
  if (serie && resposta === "proximas" && conteudo.length) return () => aplicarNasProximas(it, conteudo);
  return null;
}
const ACOES_RECORRENCIA = {
  /* Não, Todo dia, Toda semana ou Todo mês: a semana comeca no dia da semana da ancora, o mes no dia dela */
  "ficha-repetir"(d) {
    const E = folhaAtual && folhaAtual.E; if (!E || !E.rep) return;
    guardarDiaDoMes(E);
    E.rep.tipo = ["dia", "semana", "mes"].includes(d.v) ? d.v : "";
    if (E.rep.tipo === "semana" && !E.rep.dias.length) E.rep.dias = [diaDaSemana(ancoraDaFicha())];
    if (E.rep.tipo === "mes" && !E.rep.diaDoMes) E.rep.diaDoMes = Number(ancoraDaFicha().slice(8, 10));
    botoesMudaram();
    redesenharRepetir();
  },
  /* acende ou apaga um dia da semana; ficar sem nenhum so e recusado ao salvar */
  "ficha-repetir-dia"(d) {
    const E = folhaAtual && folhaAtual.E, n = Number(d.v); if (!E || !E.rep || !(n >= 0 && n <= 6)) return;
    E.rep.dias = E.rep.dias.includes(n) ? E.rep.dias.filter(x => x !== n) : E.rep.dias.concat(n).sort((a, b) => a - b);
    redesenharRepetir();
  },
  /* a resposta a "Mudar só esta ou esta e as próximas?"; a lista que quem salvou pediu (o Virar tarefa) continua valendo */
  "serie-salvar"(d) {
    if (toqueRepetido()) return;
    const antes = (folhaAtual && folhaAtual.E && folhaAtual.E.forcarNaPergunta) || {};
    salvarItem(d.id, Object.assign({}, antes.lista ? { lista: antes.lista } : {}, { serie: d.v === "proximas" ? "proximas" : "esta" }));
  },
  /* o Lixo da Ficha e as saidas de "Excluir uma ação que se repete" */
  "item-lixo"(d) { tocouNoLixoDaFicha(d.id); },
  "serie-excluir"(d) { excluirDaSerie(d.id, d.v); },
};

/* ---------- Excluir uma acao que se repete ---------- */
/* O Lixo da Ficha: na lixeira, apaga de vez; numa ocorrencia (aberta ou concluida), pergunta o que excluir;
   o resto vai direto para o lixo, como sempre. */
function tocouNoLixoDaFicha(id) {
  const it = acharItem(id); if (!it) return;
  if (it.lista === "lixo") { Banco.apagarItem(it.id); fecharFolha(); return brinde("Apagado de vez."); }
  if (serieDoItem(it)) return abrirExcluirSerie(id, folhaAtual && folhaAtual.id === id ? folhaAtual.aoFechar : null);
  mandarParaOLixo(it.id); fecharFolha();
}
/* Cancelar (ou fechar) volta para a Ficha da tarefa. `voltar`: o que a Ficha abriria ao fechar (a folha de onde ela
   veio); continua valendo para ela, e vale direto quando uma das saidas e escolhida. */
function abrirExcluirSerie(id, voltar) {
  botoesMudaram();  // a folha aparece onde estava o Lixo: o segundo toque do mesmo dedo nao escolhe nada
  const op = (v, titulo, sub) => `<button type="button" class="escolha" data-acao="serie-excluir" data-id="${esc(id)}" data-v="${v}">${ICO.lixo}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  abrirFolha({
    XS: { id, voltar: voltar || null },
    aoFechar() { botoesMudaram(); abrirEdicao(id); if (voltar && folhaAtual && folhaAtual.E && folhaAtual.id === id) folhaAtual.aoFechar = voltar; },
    desenhar() {
      const it = acharItem(id), s = it && serieDoItem(it);
      return cabecalho("Excluir uma ação que se repete", "repetir") + `<p style="overflow-wrap:anywhere"><b>${esc(it ? it.titulo : "")}</b>${s ? ` <span class="etq">${esc(textoDaRegra(s.regra))}</span>` : ""}</p>
        <div class="escolhas">${op("esta", "Só esta", "As outras continuam.")}${op("proximas", "Esta e as próximas", "A repetição para antes desta; as anteriores continuam.")}${
          op("todas", "Todas", "A repetição acaba. As já concluídas ficam em Concluídos.")}</div>
        <div class="rodape"><button type="button" class="bt" data-acao="fechar-folha">Cancelar</button></div>`;
    },
  });
}
/* Só esta: so ela vai para o lixo. Esta e as próximas: ela e as abertas depois dela (pelo dia planejado, nunca o
   adiado), e a serie acaba no dia anterior. Todas: as abertas vao para o lixo e a serie e apagada; as concluidas
   ficam. O Desfazer devolve todas as que sairam e a serie como estava. */
function excluirDaSerie(id, modo) {
  if (toqueRepetido() || !["esta", "proximas", "todas"].includes(modo)) return;
  const it = acharItem(id);
  if (!it) return fecharFolha();
  const s = serieDoItem(it), sid = s && it.serie.id, chave = "serie." + sid, antes = s && copia(s), sairam = [];
  const avanco = "gerada." + sid, avancoAntes = sid && PV.cfg[avanco] !== undefined ? PV.cfg[avanco] : null;
  const sair = o => { sairam.push([o, o.lista]); o.lista = "lixo"; Banco.item(o); };
  if (!s || modo === "esta") sair(it);
  else if (modo === "proximas") {
    const ate = somarDias(it.serie.data, -1);
    sair(it);
    sairam.push(...lixoDepoisDe(sid, it.serie.data, it.id));
    Banco.cfg({ [chave]: Object.assign(copia(s), { ate: s.ate && s.ate < ate ? s.ate : ate }) });
  } else {
    for (const o of ocorrenciasAbertas(sid)) sair(o);
    Banco.cfg({ [chave]: null, [avanco]: null });  // a serie e o avanco da geracao dela
  }
  botoesMudaram();
  const f = folhaAtual; if (f && f.XS) f.aoFechar = f.XS.voltar;  // escolheu: volta para onde a Ficha veio, nao para a Ficha
  fecharFolha();
  brinde("Foi para o lixo.", () => {
    for (const [o, lista] of sairam) { const x = acharItem(o.id) || o; x.lista = lista; Banco.item(x); }
    if (s && modo === "proximas") Banco.cfg({ [chave]: antes });
    if (s && modo === "todas") Banco.cfg({ [chave]: antes, [avanco]: avancoAntes });
  });
}

/* ---------- triagem da caixa de entrada ---------- */
/* Dois passos. Passo 1 ("raiz"): so a escolha. Passo 2 (`Tr.passo` = hoje, proximas, aguardando, agendar, referencia):
   o essencial daquela escolha, com Voltar, Mais detalhes (abre a Ficha) e Confirmar. */
const PASSOS_DA_TRIAGEM = ["hoje", "importante", "proximas", "aguardando", "ia", "agendar", "referencia"];
const DIAS_DO_IMPORTANTE = 3;  // "importante, sem data certa": o prazo sugerido e hoje + 3 dias, editavel
/* Os campos do passo "importante": Fazer ate, Milhas (ja em 500) e, fora daqui, o Onde. So o miolo muda ao tocar numa milha. */
function camposDoImportante(Tr) {
  const prazo = String(Tr.prazo || "").slice(0, 10);
  return `<label class="campo"><span class="rotulo">Fazer até ${ajuda("importante")}</span><input type="date" id="t-prazo" value="${esc(prazo)}"></label>
    <div class="campo"><span class="rotulo">Milhas ${ajuda("milhas")}</span><div class="trilho" role="group" aria-label="Milhas">${
      MILHAS.map(m => `<button type="button" class="pilula" data-acao="dest-milhas" data-p="t" data-v="${m}" aria-pressed="${Tr.milhas === m}">${m}</button>`).join("")}</div></div>`;
}
/* Os blocos de hoje que ainda nao acabaram; vazio quando hoje nao tem grade. */
function blocosQueFaltam() {
  const bs = blocosDoDia(diaISO()), m = minDeAgora(agora());
  return bs ? bs.filter(b => minDeHora(b.fim) > m) : [];
}
const ACOES_TRIAGEM = {
  /* acende ou apaga um lugar sem redesenhar */
  "tri-ctx"(d, bt) { const Tr = folhaAtual && folhaAtual.Tr; if (Tr) marcarLugar(Tr, "ctxs", d.c, bt); },
  "ficha-ctx"(d, bt) { const E = folhaAtual && folhaAtual.E; if (E && E.ctxs) marcarLugar(E, "ctxs", d.c, bt); },
  /* marca na tela sem redesenhar: o titulo que ele esta digitando fica como esta */
  "tri-bloco"(d, bt) {
    const Tr = folhaAtual && folhaAtual.Tr; if (!Tr) return;
    Tr.bloco = d.v || "";
    if (bt && bt.parentElement) for (const b of bt.parentElement.querySelectorAll("[data-v]")) b.setAttribute("aria-pressed", String(b.dataset.v === Tr.bloco));
  },
  /* um atalho de agente ja usado: poe o nome no campo sem redesenhar (o pedido que ele escreveu fica) */
  "tri-agente"(d) {
    const el = document.querySelector("#folha #t-agente"); if (el) el.value = d.v || "";
  },
  "tri-sapo"(d, bt) {
    const Tr = folhaAtual && folhaAtual.Tr; if (!Tr) return;
    Tr.sapo = !Tr.sapo;
    if (bt) bt.setAttribute("aria-pressed", String(Tr.sapo));
  },
};
/* `feitos`: quantos ja foram decididos (a triagem que volta depois da Ficha continua a conta). */
function abrirTriagem(idInicial, feitos = 0) {
  const Tr = { feitos, passo: "raiz", ctxs: [], rota: "", sub: "", novaSub: false, milhas: null, prazo: "", bloco: "", sapo: false, atual: idInicial || null };
  const proximo = () => { const fila = abertos("entrada").reverse(); return (Tr.atual && fila.find(i => i.id === Tr.atual)) || fila[0] || null; };
  const esc2 = (ico, titulo, sub, acao, extra) => `<button class="escolha" data-acao="tri" data-o="${acao}"${extra || ""}>${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  const rodape = ok => `<div class="rodape" style="justify-content:space-between"><button class="bt" data-acao="tri" data-o="voltar">Voltar</button>
    <span style="display:flex;gap:6px;align-items:center">${ajuda("maisdetalhes")}<button class="bt" data-acao="tri" data-o="mais">Mais detalhes</button><button class="bt forte" data-acao="tri" data-o="${ok}">Confirmar</button></span></div>`;
  const pil = (acao, v, rot, on) => `<button type="button" class="pilula" data-acao="${acao}" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
  const onde = () => (locais().length ? `<div class="campo"><span class="rotulo">Onde ${ajuda("contexto")}</span>${pilulasDeLugar(Tr.ctxs, "tri-ctx")}</div>` : "");
  abrirFolha({
    Tr,
    desenhar() {
      const it = proximo(), resta = abertos("entrada").length;
      if (!it) return cabecalho("Triagem") + `<div class="vazio"><b>Pista livre</b>${Tr.feitos ? `Você decidiu ${plural(Tr.feitos, "item", "itens")}. ` : ""}A caixa de entrada está vazia.</div><div class="rodape"><button class="bt forte" data-acao="fechar-folha">Fechar</button></div>`;
      Tr.atual = it.id;
      const topo = cabecalho("Triagem", "triagem") + `<div class="rotulo mono">falta${resta === 1 ? "" : "m"} ${resta}</div>
        <input type="text" id="t-titulo" value="${esc(it.titulo)}" aria-label="Texto do item">${it.nota ? `<p class="sub">${esc(it.nota)}</p>` : ""}${blocoLinks(it)}${blocoFotos(it.fotos || [], "nada")}`;
      if (Tr.passo === "dois") return topo + `<div class="rotulo">Faça agora. O relógio está contando.</div><div class="relogio" id="t-relogio">2:00</div>
        <div class="rodape"><button class="bt" data-acao="tri" data-o="nao-deu">Não deu: vira próxima ação</button><button class="bt forte" data-acao="tri" data-o="feito-ja">Feito</button></div>`;
      if (Tr.passo === "hoje") {
        const bs = blocosQueFaltam();
        return topo + `<div class="rotulo">Para hoje</div>
          ${bs.length ? `<div class="campo"><span class="rotulo">Bloco de hoje ${ajuda("bloco")}</span><div class="trilho" role="group" aria-label="Bloco de hoje">${
            pil("tri-bloco", "", "Qualquer hora", !Tr.bloco) + bs.map(b => pil("tri-bloco", b.id, `${b.inicio} ${b.nome}`, Tr.bloco === b.id)).join("")}</div></div>` : ""}
          <div class="trilho" role="group" aria-label="Sapo do dia"><button type="button" class="pilula" data-acao="tri-sapo" aria-pressed="${Tr.sapo}">Sapo do dia</button>${ajuda("sapo")}</div>
          ${onde()}${rodape("hoje-ok")}`;
      }
      if (Tr.passo === "importante") return topo + `<div class="rotulo">Importante, sem data certa</div><div class="destino" id="t-destino">${camposDoImportante(Tr)}</div>${onde()}${rodape("importante-ok")}`;
      if (Tr.passo === "proximas") return topo + `<div class="rotulo">Sem pressa</div>${onde()}${camposDeDestino("t", Tr)}${rodape("proximas-ok")}`;
      if (Tr.passo === "ia") {
        const usados = iaAgentesUsados();
        return topo + `<div class="rotulo">Agente de IA ${ajuda("ia")}</div>
          <label class="campo"><span class="rotulo">Agente</span><input type="text" id="t-agente" data-foco placeholder="Claude, ChatGPT…"></label>
          ${usados.length ? `<div class="trilho" role="group" aria-label="Agentes já usados">${usados.map(a => `<button type="button" class="pilula" data-acao="tri-agente" data-v="${esc(a)}">${esc(a)}</button>`).join("")}</div>` : ""}
          <label class="campo"><span class="rotulo">O pedido</span><textarea id="t-pedido" rows="5">${esc(iaPedidoPadrao(it))}</textarea></label>
          <label class="campo"><span class="rotulo">Prazo (opcional) ${ajuda("prazo")}</span><input type="date" id="t-prazo" value="${esc(String(Tr.prazo || "").slice(0, 10))}"></label>
          <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="t-mandei" style="width:20px;height:20px"> Já mandei ${ajuda("iajamandei")}</label>
          ${rodape("ia-ok")}`;
      }
      if (Tr.passo === "aguardando") return topo + `<label class="campo"><span class="rotulo">Esperando de quem?</span><input type="text" id="t-quem" data-foco placeholder="Nome da pessoa ou empresa"></label>${rodape("aguardando-ok")}`;
      if (Tr.passo === "agendar") return topo + `<div class="linha2"><label class="campo"><span class="rotulo">Dia ${ajuda("lembrete")}</span><input type="date" id="t-dia" min="${diaISO()}" data-foco></label>
        <label class="campo"><span class="rotulo">Hora</span><input type="time" id="t-hora"></label></div>
        <p class="sub" id="t-grade" hidden></p>
        ${caixaTipo("t", Tr.alarme)}
        ${Cap.mcp ? '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="t-agenda" checked style="width:20px;height:20px"> Pôr na Google Agenda</label>' : ""}
        ${rodape("agendar-ok")}`;
      if (Tr.passo === "referencia") return topo + `<div class="campo"><span class="rotulo">Pasta ${ajuda("ondeguardar")}</span>${camposDeDestino("t", Tr, { soPasta: true })}</div>
        <p class="sub">Sem escolha, a anotação fica em Sem pasta.</p>${rodape("referencia-ok")}`;
      return topo + `<div class="rotulo">Isto pede uma ação?</div><div class="escolhas">
        ${esc2(ICO.raio, "Faço em 2 minutos", "Então faça já, sem anotar", "dois")}
        ${esc2(ICO.hoje, "É comigo, e é para hoje", "Vai para a lista de hoje", "hoje")}
        ${esc2(ICO.estrela, "É comigo, importante, sem data certa", "Fazer o quanto antes", "importante")}
        ${esc2(ICO.acoes, "É comigo, sem pressa", "Vira próxima ação", "proximas")}
        ${esc2(ICO.pessoa, "Depende de outra pessoa", "Fica em Aguardando", "aguardando")}
        ${esc2(ICO.nuvem, "Um agente de IA pode fazer", "Você manda e acompanha", "ia")}
        ${esc2(ICO.agenda, "Tem dia e hora", "Vira compromisso", "agendar")}
        ${esc2(ICO.planos, "É um desejo com vários passos", "Vira plano de voo", "plano")}</div>
        <div class="rotulo">Não pede ação</div><div class="linha2"><button class="bt" data-acao="tri" data-o="umdia">Um dia, talvez</button><button class="bt" data-acao="tri" data-o="referencia">Anotação</button></div>
        <div class="rodape" style="justify-content:space-between"><button class="bt perigo" data-acao="tri" data-o="lixo">${ICO.lixo}Jogar fora</button><button class="bt leve" data-acao="tri" data-o="pular">Pular</button></div>`;
    },
  });
  botoesMudaram();  // a folha acabou de aparecer: um segundo toque do mesmo dedo cai aqui
}
/* Grava no item o que a escolha do passo 2 pede. `parcial` (Mais detalhes) aceita o que estiver pela metade.
   Devolve false, sem gravar, quando falta o que a escolha exige. */
async function gravarEscolhaDaTriagem(it, Tr, passo, parcial) {
  if (passo === "hoje") {
    const dia = diaISO(), bs = blocosDoDia(dia);
    it.lista = "proximas"; it.hoje = dia;
    if (Tr.bloco && !it.quando && bs && bs.some(b => b.id === Tr.bloco)) it.bloco = { dia, id: Tr.bloco };  // o horario, se houver, manda no bloco
    if (Tr.sapo) { it.sapo = true; for (const o of PV.itens.values()) if (o.id !== it.id && o.sapo && !o.feitoEm) { o.sapo = false; Banco.item(o); } }
    if (contextosVivos(Tr.ctxs).length) porLugares(it, contextosVivos(Tr.ctxs));
  } else if (passo === "importante") {
    if (!parcial && !Tr.prazo) { brinde("Escolha a data do Fazer até."); return false; }
    it.lista = "proximas"; it.milhas = Tr.milhas || 500;
    if (Tr.prazo) it.prazo = Tr.prazo;
    if (contextosVivos(Tr.ctxs).length) porLugares(it, contextosVivos(Tr.ctxs));
  } else if (passo === "proximas") {
    it.lista = "proximas";
    if (contextosVivos(Tr.ctxs).length) porLugares(it, contextosVivos(Tr.ctxs));
    destinoDaTriagem(it, Tr);
  } else if (passo === "ia") {
    const agente = valor("#t-agente").trim(), mandado = marcado("#t-mandei");
    if (!parcial && mandado && !agente) { brinde("Diga qual agente recebeu o pedido."); return false; }
    const pedido = valor("#t-pedido");
    iaMarcar(it, { agente, pedido: pedido.trim() === String(Tr.pedidoPadrao || "").trim() ? "" : pedido, mandado }, agora());  // intacto, acompanha o titulo editado
    if (Tr.prazo) it.prazo = Tr.prazo;
  } else if (passo === "aguardando") {
    it.lista = "aguardando"; it.quem = valor("#t-quem").trim();
  } else if (passo === "agendar") {
    const dia = valor("#t-dia"), hora = valor("#t-hora");
    if (!parcial && (!dia || !hora)) { brinde("Escolha o dia e a hora."); return false; }
    it.lista = "proximas";
    if (dia && hora) it.quando = dia + "T" + hora;
    else if (dia) it.dia = dia;  // nunca um `quando` so com o dia: sem hora, e um dia marcado
    if (it.quando && Tr.alarme !== Tr.alarmeAoAbrir) it.alarme = Tr.alarme;
    /* "Mais detalhes" nao cria o evento: a hora e o titulo ainda podem mudar na Ficha; e evento ja criado nao se cria de novo */
    if (!parcial && it.quando && !it.agenda && Cap.mcp && marcado("#t-agenda")) { try { it.agenda = await criarNaAgenda(it); } catch (e) { brinde(mensagemDaAgenda(e)); } }
  } else if (passo === "referencia") {
    destinoDaTriagem(it, Tr);
    paraAnotacao(it);
  } else return false;
  return true;
}
/* Enquanto grava (a Google Agenda pode demorar), a triagem ignora novos toques. */
function gravarComTrava(it, Tr, passo, parcial) {
  Tr.gravando = true;
  const soltar = () => { Tr.gravando = false; };
  const p = gravarEscolhaDaTriagem(it, Tr, passo, parcial);
  p.then(soltar, soltar);  // a mesma promessa: quem espera por ela continua no mesmo passo de antes
  return p;
}
const GRAVAM_NA_TRIAGEM = ["umdia", "lixo", "feito-ja", "nao-deu", "hoje-ok", "importante-ok", "proximas-ok", "aguardando-ok", "ia-ok", "agendar-ok", "referencia-ok", "mais"];
async function triar(o) {
  const Tr = folhaAtual && folhaAtual.Tr; if (!Tr) return;
  if (Tr.gravando) return;  // esperando a Google Agenda: um segundo Confirmar criaria outro evento
  if (GRAVAM_NA_TRIAGEM.includes(o) && toqueRepetido()) return;  // o segundo toque do mesmo dedo cai no botao que acabou de chegar
  const zerar = () => { Tr.passo = "raiz"; Tr.ctxs = []; Tr.rota = Tr.sub = Tr.prazo = ""; Tr.milhas = null; Tr.novaSub = false; Tr.bloco = ""; Tr.sapo = false; };  // nada do item de antes vai para o proximo
  const it = PV.itens.get(Tr.atual);
  /* sumiu ou ja foi decidido em outro aparelho com a folha aberta: nada do que esta escolhido aqui vale para ele nem para o proximo */
  if (!it || it.lista !== "entrada") {
    zerar(); Tr.atual = null; botoesMudaram();
    if (o !== "voltar" && o !== "pular") brinde("Este item já foi decidido em outro aparelho.");
    return redesenharFolha();
  }
  Tr.pedidoPadrao = iaPedidoPadrao(it);  // o que o pedido da tela trazia, do titulo de antes da edicao
  const titulo = valor("#t-titulo").trim(); if (titulo) it.titulo = titulo;
  const avancar = () => { Tr.feitos++; zerar(); Tr.atual = null; botoesMudaram(); redesenharFolha(); };
  const prazoNaTela = lerPrazo("t"); if (prazoNaTela !== undefined) Tr.prazo = prazoNaTela;
  if (o === "voltar") { zerar(); botoesMudaram(); return redesenharFolha(); }
  if (o === "pular") { const fila = abertos("entrada").reverse(), k = fila.findIndex(i => i.id === it.id); Tr.atual = (fila[k + 1] || fila[0] || {}).id || null; zerar(); botoesMudaram(); return redesenharFolha(); }
  if (o === "dois") { zerar(); Tr.passo = "dois"; botoesMudaram(); iniciarTimer(2, it.titulo, it.id); return redesenharFolha(); }
  if (o === "feito-ja") { pararTimer(); it.lista = "proximas"; it.feitoEm = agora(); destinoDaTriagem(it, Tr); Banco.item(it); return avancar(); }
  if (o === "nao-deu") { pararTimer(); it.lista = "proximas"; destinoDaTriagem(it, Tr); Banco.item(it); return avancar(); }
  if (PASSOS_DA_TRIAGEM.includes(o)) {  // passo 2: so o essencial desta escolha
    zerar(); Tr.passo = o;
    if (o === "agendar") Tr.alarme = Tr.alarmeAoAbrir = alarmeInicial(it);
    if (o === "importante") { Tr.milhas = 500; Tr.prazo = diaMais(agora(), DIAS_DO_IMPORTANTE); }
    botoesMudaram();
    return redesenharFolha();
  }
  if (o.endsWith("-ok") && PASSOS_DA_TRIAGEM.includes(o.slice(0, -3))) {
    if (!(await gravarComTrava(it, Tr, o.slice(0, -3), false))) return;
    Banco.item(it); return avancar();
  }
  if (o === "mais") {  // grava o que ja foi escolhido, abre a Ficha e, ao fechar, a triagem volta no proximo item
    const feitos = Tr.feitos + 1;
    if (!(await gravarComTrava(it, Tr, Tr.passo, true))) return;
    Banco.item(it);
    botoesMudaram();
    abrirEdicao(it.id);
    if (folhaAtual && folhaAtual.E) folhaAtual.aoFechar = () => abrirTriagem(null, feitos);
    return;
  }
  if (o === "plano") { destinoDaTriagem(it, Tr); Banco.item(it); return virarPlano(it.id); }  // ele so sai da entrada quando o plano decolar
  if (o !== "umdia" && o !== "lixo") return;
  it.lista = o;
  Banco.item(it); avancar();
}

/* ---------- timer ---------- */
let somCtx = null;
function iniciarTimer(min, titulo, item, sub) {
  tempoPendente = null;  // um "Terminou?" antigo que esperava uma folha nao pode aparecer por cima do timer novo
  try { somCtx = somCtx || new (window.AudioContext || window.webkitAudioContext)(); if (somCtx.state === "suspended") somCtx.resume(); } catch (e) { somCtx = null; }
  Banco.cfg({ timer: { fim: agora() + min * 60000, minutos: min, titulo: titulo || "", item: item || null, sub: sub || null } });
}
function pararTimer() { if (PV.cfg.timer) Banco.cfg({ timer: null }); }
function apitar() {
  if (!somCtx) return;
  try { [0, 0.35, 0.7].forEach(t => { const o = somCtx.createOscillator(), g = somCtx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(somCtx.destination);
    g.gain.setValueAtTime(0.0001, somCtx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.25, somCtx.currentTime + t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, somCtx.currentTime + t + 0.28);
    o.start(somCtx.currentTime + t); o.stop(somCtx.currentTime + t + 0.3); }); } catch (e) { /* sem som */ }
}
function atualizarCronometro() {
  const t = PV.cfg.timer; if (!t || !t.fim) return;
  const resta = Math.max(0, t.fim - agora()), txt = `${Math.floor(resta / 60000)}:${dois(Math.floor(resta / 1000) % 60)}`;
  for (const id of ["cronometro-t", "t-relogio"]) { const el = document.getElementById(id); if (el) el.textContent = txt; }
  if (resta <= 0) {
    apitar(); const titulo = t.titulo; pararTimer();
    avisarNoSistema(titulo ? "Tempo! " + titulo : "Tempo do timer acabou.");
    const it = t.item && acharItem(t.item), aberta = !!it && !it.feitoEm && ATIVAS.includes(it.lista);
    if (aberta && !folhaAtual) return abrirTempo(t);  // o timer carregava uma tarefa: pergunta se terminou
    if (aberta) tempoPendente = t;  // ele esta numa folha: nao a derrubo, o Tempo! abre quando ela fechar
    brinde(titulo ? `Tempo! “${String(titulo).slice(0, 40)}”` : "Tempo!");
  }
}
/* O Tempo! que esperou por uma folha aberta. So abre se a tarefa ainda estiver aberta e nada mais estiver na frente. */
let tempoPendente = null;
function abrirTempoPendente() {
  const t = tempoPendente; if (!t || folhaAtual) return;
  tempoPendente = null;
  const it = acharItem(t.item);
  if (it && !it.feitoEm && ATIVAS.includes(it.lista)) abrirTempo(t);
}

/* ---------- filtros das Proximas ---------- */
const GRUPOS_DE_FILTRO = { lista: ["fLista", ["proximas", "aguardando", "umdia"]], hora: ["fHora", ["com", "sem"]], data: ["fData", ["com", "sem"]], rota: ["fRota", null], ctx: ["ctx", null], quem: ["quem", ["eu", "ia"]] };
/* Valor desconhecido (ou de rota/local que nao existe mais) volta a Tudo. */
function mudarFiltro(grupo, v) {
  const g = GRUPOS_DE_FILTRO[grupo]; if (!g) return;
  v = String(v == null ? "" : v);
  const ok = !v || (g[1] ? g[1].includes(v) : grupo === "rota" ? v === "sem" || !!rotaPorId(v) : localVivo(v));
  T[g[0]] = ok ? v : "";
  filtrosMudaram();
}
function limparFiltros() { T.fLista = T.fHora = T.fData = T.fRota = T.ctx = T.quem = ""; filtrosMudaram(); }
function filtrosMudaram() {
  botoesMudaram();
  if (folhaAtual && folhaAtual.filtros) redesenharFolha();
  desenhar();
}
function abrirFiltros() {
  const grupo = (nome, g, atual, opcoes) => `<div class="rotulo">${nome}</div><div class="trilho lugares" role="group" aria-label="${nome}">${opcoes.map(([v, t]) => `<button class="pilula" data-acao="filtro" data-g="${g}" data-v="${esc(v)}" aria-pressed="${atual === v}">${esc(t)}</button>`).join("")}</div>`;
  abrirFolha({
    filtros: true,
    desenhar() {
      const lugares = locais().length ? grupo("Lugar", "ctx", ctxVivo(T.ctx), [["", "Qualquer"], ...locais()]) : "";
      const lista = T.sub === "todas" ? grupo("Lista", "lista", T.fLista, [["", "Todas"], ...LISTAS_DE_TODAS]) : "";
      return cabecalho("Filtrar", "filtros") + lista +
        grupo("Horário", "hora", T.fHora, [["", "Tudo"], ["com", "Com horário"], ["sem", "Sem horário"]]) +
        grupo("Data", "data", T.fData, [["", "Tudo"], ["com", "Com data"], ["sem", "Sem data"]]) +
        grupo("Categoria", "rota", rotaDoFiltro(T.fRota), [["", "Todas"], ...rotas().map(r => [r.id, r.nome]), ["sem", "Sem categoria"]]) +
        lugares +
        grupo("Quem faz", "quem", T.quem, [["", "Tudo"], ["eu", "Só eu"], ["ia", "Com IA"]]) +
        `<div class="rodape"><button class="bt" data-acao="filtro-limpar">Limpar</button><button class="bt forte" data-acao="fechar-folha">Pronto</button></div>`;
    },
  });
}

/* ---------- torre: o que faco agora ---------- */
/* A folha rola sozinha: depois de trocar o conteudo do topo, volta para cima. */
const folhaNoTopo = () => { const f = document.getElementById("folha"); if (f) f.scrollTop = 0; };
function abrirTorre() {
  const S = { min: 0, ctx: "", quem: T.quem, id: "", n: 5 };
  const TEMPOS = [[5, "5 min"], [15, "15 min"], [30, "30 min"], [60, "1 hora"], [0, "Sem limite"]];
  const semQuem = () => {
    const venceNaEntrada = abertos("entrada").filter(i => venceHoje(i, agora())), local = ctxVivo(S.ctx);
    return ordenarParaATorre([...abertos("proximas"), ...venceNaEntrada].filter(i => (!S.min || !i.minutos || i.minutos <= S.min) && cabeNoLocal(i, local)), agora());
  };
  const candidatos = () => filtroQuem(semQuem(), S.quem);
  const milhasDaFila = i => (MILHAS.includes(i.milhas) && i.milhas !== 500 ? `<span class="etq">${i.milhas} milhas</span>` : "");
  abrirFolha({
    S,
    desenhar() {
      const local = ctxVivo(S.ctx);
      const onde = `<div class="rotulo">Onde você está?</div><div class="trilho"><button class="pilula" data-acao="torre-local" data-c="" aria-pressed="${!local}">Qualquer lugar</button>${locais().map(([c, n]) => `<button class="pilula" data-acao="torre-local" data-c="${esc(c)}" aria-pressed="${local === c}">${esc(n)}</button>`).join("")}</div>`;
      const tempos = `<div class="rotulo">Quanto tempo você tem?</div><div class="trilho">${TEMPOS.map(([m, n]) => `<button class="pilula" data-acao="torre-min" data-min="${m}" aria-pressed="${S.min === m}">${n}</button>`).join("")}</div>`;
      const topo = cabecalho("Torre de controle", "torre") + onde + tempos + fileiraQuem(semQuem(), S.quem);
      const lista = candidatos(), it = lista.find(i => i.id === S.id) || lista[0];
      if (!it) {
        const nomeTempo = (TEMPOS.find(([m]) => m === S.min) || [0, ""])[1], nomeLocal = local ? nomeCtx(local) : "";
        const filtrado = !!(local || S.min || S.quem), semProximas = !abertos("proximas").length;
        const msg = `Nada para fazer${S.quem === "ia" ? " com IA" : S.quem === "eu" ? " sozinho" : ""}${nomeLocal ? " " + esc(nomeLocal.charAt(0).toLowerCase() + nomeLocal.slice(1)) : ""}${S.min ? " em " + esc(nomeTempo) : ""}.` + (filtrado ? (S.quem ? " Tente Tudo, Qualquer lugar ou mais tempo." : " Tente Qualquer lugar ou mais tempo.") : "") + (semProximas ? " Faça a triagem da caixa de entrada." : "");
        return topo + vazio("Nenhuma missão", msg);
      }
      const fila = lista.filter(i => i !== it), vistas = fila.slice(0, S.n);
      const linha = i => `<button type="button" class="fila-torre" data-acao="torre-fila" data-id="${esc(i.id)}"><span class="titulo">${esc(i.titulo) || "(sem título)"}</span><span class="meta">${etiquetas(i)}${milhasDaFila(i)}</span></button>`;
      const naFila = vistas.length ? `<div class="rotulo">Na fila</div><div class="fichas">${vistas.map(linha).join("")}</div>` +
        (fila.length > vistas.length ? `<button class="bt leve" data-acao="torre-mais">Ver mais</button>` : "") : "";
      return topo + `<div class="rotulo">Sua missão agora</div>${ficha(it, "simples")}
        <div class="rodape" style="justify-content:flex-end"><button class="bt forte" data-acao="torre-ir" data-id="${esc(it.id)}">${ICO.relogio}Começar com timer</button></div>` + naFila;
    },
  });
}

/* ---------- montar o dia 1-3-5 ---------- */
function abrirDia135() {
  const tam = i => (i.minutos >= 60 || (!i.minutos && i.importante && i.urgente) ? "g" : i.minutos && i.minutos <= 15 ? "p" : "m");
  abrirFolha({
    desenhar() {
      /* o mesmo conjunto da torre: as proximas e o que vence hoje na caixa de entrada */
      const prox = [...abertos("proximas"), ...abertos("entrada").filter(i => venceHoje(i, agora()))], hoje = prox.filter(ehDeHoje), n = t => hoje.filter(i => tam(i) === t).length;
      const dia = diaISO(), blocos = gradeDoDia(dia) || [], livre = livreNoDia(dia, agora());
      const minDe = hhmm => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + (m || 0); };
      const livreTotal = livre.geral + Object.values(livre.porContexto).reduce((s, v) => s + v, 0);
      const tarefasMin = hoje.reduce((s, i) => s + (i.minutos || 30), 0);
      const gradeHtml = (blocos.length ? `<div class="rotulo">Seu dia ${ajuda("grade")}</div><div class="fichas">${blocos.map(b => `<div class="mono" style="font-size:.85rem">${esc(b.inicio)}–${esc(b.fim)} · ${esc(b.nome)} · ${fmtHoras(minDe(b.fim) - minDe(b.inicio))}</div>`).join("")}</div>` : "") +
        `<p class="sub">Tarefas de hoje: ${fmtHoras(tarefasMin)} · Livre nos blocos de tarefas: ${fmtHoras(livreTotal)} <button class="bt leve" data-acao="grade-abrir">Editar a grade</button></p>` +
        (tarefasMin > livreTotal ? `<div class="aviso">Passa do tempo livre: o que sobrar não cabe nos blocos de hoje.</div>` : "");
      const grupo = (t, nome, teto) => { const l = prox.filter(i => tam(i) === t); return `<div class="rotulo">${nome} · <span class="mono">${n(t)}/${teto}</span></div><div class="fichas">${l.map(i => `<div class="ficha${i.sapo ? " sapo" : ""}"><button class="caixa" data-acao="dia-alternar" data-id="${i.id}" aria-label="Pôr ou tirar de hoje" aria-pressed="${marcadaParaHoje(i)}" style="color:${marcadaParaHoje(i) ? "var(--magenta)" : "var(--tinta-2)"}">${ICO.estrela}</button><button class="corpo" data-acao="dia-alternar" data-id="${i.id}"><span class="titulo">${esc(i.titulo)}</span><span class="meta">${etiquetas(i)}</span></button><span class="lado"><button data-acao="dia-sapo" data-id="${i.id}" aria-pressed="${!!i.sapo}" title="Sapo do dia" style="width:58px;font:600 .7rem var(--mono)">SAPO</button></span></div>`).join("") || '<span class="apagado" style="font-size:.9rem">Nenhuma deste tamanho.</span>'}</div>`; };
      return cabecalho("Montar o dia", "dia135") + `<p class="sub">Toque na estrela para escolher. O tamanho vem dos minutos estimados de cada ação.</p>
        ${gradeHtml}
        ${grupo("g", "1 grande (1 hora ou mais)", 1)}${grupo("m", "3 médias", 3)}${grupo("p", "5 pequenas (até 15 min)", 5)}
        <div class="rodape">${ajuda("sapo")}<button class="bt forte" data-acao="fechar-folha">Pronto</button></div>`;
    },
  });
}

/* ---------- revisao semanal ---------- */
/* Milhas feitas na ultima semana, por rota, de tudo o que foi concluido (as listas e o arquivo). Sem rota vem por ultimo. */
function milhasDaSemanaPorRota(agoraMs) {
  const corte = agoraMs - 7 * 864e5, vistos = new Set(), soma = new Map();
  for (const i of [...PV.itens.values(), ...PV.arquivo]) {
    if (vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (!i.feitoEm || i.feitoEm < corte || i.lista === "lixo") continue;
    const rota = rotaDoItem(i);
    soma.set(rota, (soma.get(rota) || 0) + milhasDe(i));
  }
  return [...rotas().map(r => ({ nome: r.nome, milhas: soma.get(r.id) || 0 })), ...(soma.get(null) ? [{ nome: "Sem rota", milhas: soma.get(null) }] : [])];
}
function abrirRevisao() {
  const S = {};
  abrirFolha({
    S,
    desenhar() {
      const semAcao = planosVivos().filter(semAndamento).length, parados = passosParados().reduce((n, g) => n + g.itens.length, 0);
      const passo = (n, titulo, sub, botao) => `<div class="escolha" style="grid-template-columns:34px minmax(0,1fr) auto"><span class="mono" style="font-size:1.2rem;color:var(--ceu)">${n}</span><span><b>${titulo}</b><small>${sub}</small></span>${botao}</div>`;
      const ir = (rota, sub, rot, acao) => `<button class="bt" ${acao ? `data-acao="${acao}"` : `data-ir="${rota}" data-sub="${sub || ""}" data-fecha="1"`}>${rot}</button>`;
      const semana = milhasDaSemanaPorRota(agora()), maior = Math.max(1, ...semana.map(x => x.milhas));
      const finaisParados = planosVivos().filter(p => p.final && semAndamento(p)).length, cong = congestionamento(agora());
      const equilibrio = `<div class="escolha" style="grid-template-columns:34px minmax(0,1fr)"><span class="mono" style="font-size:1.2rem;color:var(--ceu)">7</span><span><b>Equilíbrio das rotas ${ajuda("equilibrio")}</b><small>Milhas feitas nos últimos 7 dias</small>
        <div class="equilibrio">${semana.map(x => `<div class="eq-linha"><span>${esc(x.nome)}</span><div class="barra" style="width:${Math.round(x.milhas / maior * 100)}%"></div><b class="mono">${x.milhas}</b></div>`).join("")}</div>
        <small>Destinos finais sem voo andando: ${finaisParados}</small></span></div>`;
      return cabecalho("Revisão semanal", "revisao") + `<div class="escolhas">
        ${passo(1, "Esvaziar a caixa de entrada", plural(abertos("entrada").length, "item esperando", "itens esperando"), ir("", "", "Triar", "triar"))}
        ${passo(2, "Repassar as próximas ações", `${plural(abertos("proximas").length, "ação", "ações")}: alguma já foi feita ou perdeu o sentido?`, ir("acoes", "proximas", "Ver"))}
        ${passo(3, "Cobrar o que está aguardando", plural(abertos("aguardando").length, "pendência com outra pessoa", "pendências com outras pessoas") + (iaGrupos(agora()).revisar.length ? ` · ${plural(iaGrupos(agora()).revisar.length, "trabalho de agente para revisar", "trabalhos de agente para revisar")}` : ""), ir("acoes", "aguardando", "Ver"))}
        ${passo(4, "Olhar cada plano em voo", semAcao ? `${plural(semAcao, "plano está", "planos estão")} sem andamento: avião parado no ar` : "Todos os planos têm uma tarefa ou outro plano a caminho", ir("planos", "", "Ver"))}
        ${passo(5, "Decidir os passos parados", parados ? `${plural(parados, "passo parado: ficou", "passos parados: ficaram")} para depois, numa escala já concluída ou sem escala` : "Nenhum passo parado", ir("", "", "Ver", "passos-parados"))}
        ${passo(6, "Passear pelo Um dia", `${plural(abertos("umdia").length, "ideia guardada", "ideias guardadas")}: alguma amadureceu?`, ir("acoes", "umdia", "Ver"))}
        ${equilibrio}
        ${passo(8, "Congestionamento à frente", esc(cong ? textoDoCongestionamento(cong) : "Nada acumulando nos próximos 14 dias"), ir("", "", "Ver", "congestionamento"))}</div>
        <div class="rodape"><button class="bt forte" data-acao="revisao-ok">Revisão concluída</button></div>`;
    },
  });
  /* o arquivo (feitas e lixo) nao fica na memoria: busca e refaz a folha, se ela ainda for esta */
  Promise.resolve(Banco.buscarArquivo()).then(() => { if (folhaAtual && folhaAtual.S === S) redesenharFolha(); }).catch(() => {});
}

/* ---------- pequenas folhas ---------- */
/* voltar: o que abrir se ele desistir */
function confirmar(texto, rotulo, fn, voltar) {
  botoesMudaram();
  abrirFolha({ fn, aoFechar: voltar, desenhar: () => cabecalho("Confirmar") + `<p>${esc(texto)}</p><div class="rodape"><button class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" data-acao="confirmar-ok">${esc(rotulo)}</button></div>` });
}
function tocouEmConfirmar() { if (!toqueRepetido()) confirmarSim(); }
function confirmarSim() {
  const f = folhaAtual;
  if (!f || !f.fn) return;
  f.aoFechar = null;
  fecharFolha();
  f.fn();
}
function abrirTempestade(p) {
  abrirFolha({ desenhar: () => cabecalho("Anotar um risco", "tempestades") + `
    <label class="campo"><span class="rotulo">O que pode atrapalhar?</span><input type="text" id="s-nome" data-foco></label>
    <label class="campo"><span class="rotulo">Antes de qual escala?</span><select id="s-escala">${p.escalas.map(e => `<option value="${e.id}">${esc(e.nome.slice(0, 50))}</option>`).join("") || '<option value="">(plano sem escalas)</option>'}</select></label>
    <label class="campo"><span class="rotulo">O desvio: se acontecer, eu…</span><input type="text" id="s-b"></label>
    <div class="rodape"><button class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" data-acao="tempestade-salvar">Anotar</button></div>` });
}
/* A rota do plano em pilulas, como no assistente. O rumo antigo fica guardado e so aparece como dica,
   quando o plano nao tem rota e o rumo nao casa com nenhuma. Salvar grava so o que mudou na folha. */
function abrirEdicaoDoPlano(p) {
  const rota = rotaPorId(p.rota) ? p.rota : (p.rota !== "" && rotaDoRumo(p.rumo)) || "";
  const semRota = p.rota == null || (p.rota !== "" && !rotaPorId(p.rota));
  const ao = { destino: p.destino, porque: p.porque || "", data: p.data || "" };
  const PE = { id: p.id, rota, rotaAoAbrir: rota, dica: semRota && p.rumo && !rotaDoRumo(p.rumo) ? p.rumo : "", ao, campos: Object.assign({}, ao) };
  abrirFolha({
    PE,
    desenhar() {
      const pil = (v, rot, on) => `<button type="button" class="pilula" data-acao="plano-rota" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
      return cabecalho("Editar plano") + `
    <label class="campo"><span class="rotulo">Destino</span><input type="text" id="p-destino" value="${esc(PE.campos.destino)}"></label>
    <label class="campo"><span class="rotulo">Por que importa</span><input type="text" id="p-porque" value="${esc(PE.campos.porque)}"></label>
    <label class="campo"><span class="rotulo">Estimativa de pouso (opcional) ${ajuda("estimativa")}</span><input type="date" id="p-data" value="${esc(PE.campos.data)}"></label>
    <div class="campo"><span class="rotulo">Rota ${ajuda("rota")}</span><div class="trilho" role="group" aria-label="Rota">${pil("", "Sem rota", !rotaPorId(PE.rota)) + rotas().map(r => pil(r.id, r.nome, PE.rota === r.id)).join("")}</div>
      ${PE.dica && !rotaPorId(PE.rota) ? `<p class="sub">Rumo antigo: “${esc(PE.dica)}”</p>` : ""}</div>
    <div class="rodape"><button class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" data-acao="plano-salvar">Salvar</button></div>`;
    },
  });
}
/* O que ele escreveu passa para PE antes de qualquer redesenho. */
function lerEdicaoDoPlano(PE) {
  PE.campos = { destino: valor("#p-destino"), porque: valor("#p-porque"), data: valor("#p-data") };
  return PE;
}
function salvarEdicaoDoPlano() {
  const PE = folhaAtual && folhaAtual.PE; if (!PE) return;
  const { destino, porque, data } = lerEdicaoDoPlano(PE).campos, mudou = {};
  if (destino.trim() && destino.trim() !== PE.ao.destino) mudou.destino = destino.trim();
  if (porque.trim() !== PE.ao.porque) mudou.porque = porque.trim();
  if (data !== PE.ao.data) mudou.data = data || null;
  if (PE.rota !== PE.rotaAoAbrir) mudou.rota = PE.rota;  // "" = ele escolheu Sem rota; o rumo nunca e gravado aqui
  fecharFolha();
  if (Object.keys(mudou).length) mudarPlano(PE.id, x => Object.assign(x, mudou));
}
