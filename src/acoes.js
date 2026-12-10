"use strict";
/* O motor da pagina: desenha a tela, ouve os toques e conversa com a Google
   Agenda, o ditado e as fotos. */

const $ = (s, r) => (r || document).querySelector(s);
const progAnterior = new Map(); // ate onde o aviao de cada plano ja foi desenhado
let mapa = null, varreuEm = "", agendaPedida = false, lugarAquecido = false;
const SERVIDOR_AGENDA = "Google Calendar";

/* ---------- desenhar ---------- */
function desenhar() {
  if (adiarDesenho()) return;  // arrastando: a tela e refeita quando ele soltar (arrastar.js)
  const palco = $("#palco"), ativo = document.activeElement;
  const foco = ativo && palco.contains(ativo) && ativo.id ? { id: ativo.id, valor: ativo.value, ini: ativo.selectionStart, fim: ativo.selectionEnd } : null;
  palco.innerHTML = telaAtual();
  preencherFotos(palco);
  const fora = !!PV.precisaEntrar;  // antes de entrar: sem abas e sem "+"
  $("#abas").hidden = fora;
  $("#mais").hidden = fora;
  $("#abas").innerHTML = abas();
  if (foco) {
    const el = document.getElementById(foco.id);
    if (el) { el.value = foco.valor; el.focus({ preventScroll: true }); try { el.setSelectionRange(foco.ini, foco.fim); } catch (e) { /* campo sem selecao */ } }
  }
  if (mapa) { mapa.parar(); mapa = null; }
  const tela = $("#mapa"), p = T.rota === "planos" && T.planoAberto && PV.planos.get(T.planoAberto);
  if (tela && p) {
    mapa = ligarMapa(tela, id => { const el = document.getElementById("escala-" + id); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); }, abrirPlano);
    mapa.atualizar(p, progAnterior.has(p.id) ? progAnterior.get(p.id) : 0);
    progAnterior.set(p.id, progressoDoPlano(p));
  }
  atualizarCronometro();
  avisarAndroid();
  ligarArrastar();
}
function navegar(rota, sub) {
  T.rota = rota; if (sub) T.sub = sub;
  if (rota !== "planos") T.planoAberto = null;
  if (location.hash !== "#" + rota) { try { history.replaceState(null, "", "#" + rota); } catch (e) { location.hash = rota; } }
  if (rota === "arquivo") { Banco.buscarArquivo().then(desenhar); if (T.arquivoSub === "registro") carregarRegistro(); }
  if (rota === "hoje" && Agenda.estado === "ok" && agora() - (Agenda.quando || 0) > 10 * 60000) ligarAgenda();
  desenhar(); window.scrollTo(0, 0);
}

/* ---------- avisos ---------- */
let relogioBrinde = 0, desfazerAtual = null;
function brinde(texto, desfazer) {
  let b = $("#brinde"); if (!b) { b = document.createElement("div"); b.id = "brinde"; b.setAttribute("role", "status"); document.body.appendChild(b); }
  b.textContent = texto; desfazerAtual = desfazer || null;
  if (desfazer) { const bt = document.createElement("button"); bt.textContent = "Desfazer"; bt.dataset.acao = "desfazer"; b.appendChild(bt); }
  clearTimeout(relogioBrinde); relogioBrinde = setTimeout(() => { b.remove(); desfazerAtual = null; }, desfazer ? 6000 : 3800);
}
function fecharBalao() { const b = $("#balao"); if (b) b.remove(); }
function mostrarBalao(bt) {
  const ja = $("#balao"), mesma = ja && ja.dataset.de === bt.dataset.ajuda; fecharBalao(); if (mesma) return;
  const dado = AJUDA[bt.dataset.ajuda]; if (!dado) return;
  const b = document.createElement("div"); b.id = "balao"; b.dataset.de = bt.dataset.ajuda; b.setAttribute("role", "tooltip");
  const t = document.createElement("b"); t.textContent = dado[0]; b.appendChild(t); b.appendChild(document.createTextNode(dado[1]));
  document.body.appendChild(b);
  const r = bt.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight;
  b.style.left = Math.max(16, Math.min(window.innerWidth - w - 16, r.left - 24)) + "px";
  b.style.top = (r.bottom + 8 + h > window.innerHeight ? Math.max(8, r.top - h - 8) : r.bottom + 8) + "px";
}

/* ---------- Google Agenda ---------- */
function mensagemDaAgenda(e) {
  const c = e && e.code;
  if (c === "consent_required" || c === "not_granted") return "A Google Agenda não foi autorizada para esta página.";
  if (c === "needs_reauth" || c === "server_not_connected" || c === "server_not_found") return "A Google Agenda precisa ser reconectada no Claude (Configurações, Conectores).";
  if (c === "approval_required") return "A criação do compromisso não foi aprovada.";
  if (c === "rate_limited") return "Muitas consultas à agenda. Tente daqui a pouco.";
  return "Não consegui falar com a Google Agenda agora.";
}
function lerResposta(r) {
  if (r && r.payload && typeof r.payload === "object") return r.payload;
  if (r && r.structuredContent && typeof r.structuredContent === "object") return r.structuredContent;
  try { const t = ((r && r.content) || []).find(b => b.type === "text"); return t ? JSON.parse(t.text) : {}; } catch (e) { return {}; }
}
async function ligarAgenda() {
  if (!Cap.mcp) { Agenda.estado = "indisponivel"; return desenhar(); }
  if (Agenda.estado !== "ok") { Agenda.estado = "carregando"; desenhar(); }
  const dia = diaISO();
  try {
    const r = await Cap.mcp.callTool(SERVIDOR_AGENDA, "list_events", { startTime: dia + "T00:00:00", endTime: dia + "T23:59:59", orderBy: "startTime", pageSize: 30 });
    const eventos = lerResposta(r).events;
    Agenda.eventos = (Array.isArray(eventos) ? eventos : []).filter(e => e && e.status !== "cancelled").map(e => {
      const ini = e.start && e.start.dateTime, fim = e.end && e.end.dateTime;
      return { hora: ini ? String(ini).slice(11, 16) + (fim ? "–" + String(fim).slice(11, 16) : "") : "dia todo", titulo: String(e.summary || "(sem título)"), link: e.htmlLink || "" };
    });
    Agenda.estado = "ok"; Agenda.quando = agora();
    if (!PV.cfg.agendaLigada) Banco.cfg({ agendaLigada: true });
  } catch (e) {
    Agenda.erro = mensagemDaAgenda(e);
    Agenda.estado = e && (e.code === "consent_required" || e.code === "not_granted") ? "desligada" : "erro";
  }
  desenhar();
}
async function criarNaAgenda(it) {
  const ini = new Date(it.quando), fim = new Date(ini.getTime() + 30 * 60000);
  const local = d => `${diaISO(d)}T${dois(d.getHours())}:${dois(d.getMinutes())}:00`;
  const r = await Cap.mcp.callTool(SERVIDOR_AGENDA, "create_event", { summary: it.titulo, startTime: local(ini), endTime: local(fim),
    description: (it.nota ? it.nota + "\n\n" : "") + "Criado no Plano de Voo.", overrideReminders: [{ method: "popup", minutes: 0 }] });
  return linkSeguro(lerResposta(r).htmlLink) || "";
}

/* ---------- fotos e ditado ---------- */
/* Para onde vai uma foto nova: a folha do Passo manda no passo (e nao na tarefa), a Captura e a Ficha na propria lista. */
function listaDeFotosDaFolha() { return folhaAtual === folhaCaptura ? C.fotos : folhaAtual && folhaAtual.PS ? folhaAtual.PS.fotos : folhaAtual && folhaAtual.E ? folhaAtual.E.fotos : null; }
function redesenharFotos() {
  const el = $("#f-fotos"), ids = listaDeFotosDaFolha(); if (!el || !ids) return;
  el.outerHTML = blocoFotos(ids, el.dataset.rem);
  preencherFotos(document.getElementById("folha"));
}
async function anexar(arquivo) {
  const ids = listaDeFotosDaFolha();
  if (!ids || !Cap.fotos) return brinde("Entre na sua conta para anexar fotos.");
  brinde("Enviando a foto…");
  try { const texto = await enviarFoto(ids, arquivo); if (listaDeFotosDaFolha() === ids) redesenharFotos(); brinde(texto); desenhar(); }
  catch (e) { brinde(e && e.code === "too_large" ? "A imagem é grande demais (máximo de 20 MB)." : e && e.code === "unsupported_type" ? "Esse tipo de arquivo não é aceito." : "Não consegui enviar a foto."); }
}
function ligarDitado() {
  const d = Cap.ditado; if (!d) return;
  d.onPartial(({ text }) => { const el = $("#c-parcial"); if (el) el.textContent = text; });
  d.onFinal(({ text }) => {
    const el = $("#folha #c-texto"), parcial = $("#c-parcial"); if (parcial) parcial.textContent = "";
    if (!el || !text) return;
    const junta = C.tipo === "despejo" ? "\n" : " ";
    el.value = (el.value.trim() ? el.value.replace(/\s+$/, "") + junta : "") + text.trim(); C.texto = el.value;
  });
  d.onState(({ state }) => { const m = $("#mic"); if (m) m.classList.toggle("ouvindo", state === "listening" || state === "starting"); });
}

/* ---------- o relogio do Hoje: redesenha quando o sinal de alguma hora muda ---------- */
let marcaDoHoje = "";
function conferirHorarios() {
  if (T.rota !== "hoje" || folhaAtual || $("#visor") || document.visibilityState !== "visible" || !PV.pronto) return;
  const ativo = document.activeElement;
  if (ativo && /^(INPUT|TEXTAREA|SELECT)$/.test(ativo.tagName)) return;  // nunca no meio do que ele escreve
  const marca = marcaDosHorarios();
  if (marca === marcaDoHoje) return;
  marcaDoHoje = marca;
  desenhar();
}

/* ---------- arrumacao diaria ---------- */
function varrer() {
  const dia = diaISO(); if (varreuEm === dia || !PV.pronto) return; varreuEm = dia;
  guardarConcluidas();
}
function aoMudarDados() {
  varrer();
  gerarSePuder(agora());  // as acoes que se repetem (recorrencia.js): ao abrir e quando chegam dados (na nuvem, so logo depois de ler o banco)
  if (PV.pronto && Banco.nuvem && !lugarAquecido) { lugarAquecido = true; aquecerLugar(); }  // ao abrir: a 1a mudanca ja sai com lugar
  if (PV.pronto && PV.cfg.agendaLigada && Cap.mcp && !agendaPedida) { agendaPedida = true; ligarAgenda(); }
  desenhar();
  conferirAssistente();
  atualizarFolhaViva();
  abrirItemDoEndereco();
}

/* ---------- o que cada botao faz ---------- */
const planoAberto = () => PV.planos.get(T.planoAberto);
const item = acharItem;
const ACOES = {
  ...ACOES_NATIVAS,
  ...ACOES_AVISOS,
  ...ACOES_PLANOS,
  ...ACOES_ASSISTENTE,
  ...ACOES_DESTINO,
  ...ACOES_TRIAGEM,
  ...ACOES_IA,
  ...ACOES_SUBTAREFAS,
  ...ACOES_AGORA,
  ...ACOES_ARRASTAR,
  ...ACOES_HANGAR,
  ...ACOES_ANOTACOES,
  ...ACOES_REGISTRO,
  ...ACOES_RECORRENCIA,
  "fechar-folha": fecharFolha,
  desfazer() { const f = desfazerAtual; desfazerAtual = null; const b = $("#brinde"); if (b) b.remove(); if (f) { f(); desenhar(); if (assistenteAberto()) { guardarAssistente(); redesenharFolha("#nenhum"); } atualizarFolhaViva(); } },
  capturar,
  ditar() {
    const d = Cap.ditado; if (!d) return;
    if (d.active()) { d.stop().catch(() => {}); return; }
    d.start({ language: "pt-BR" }).catch(e => { if (e && e.code === "not_granted") { Cap.ditado = null; guardarDigitado(); redesenharFolha("#c-texto"); } else if (!e || e.code !== "dismissed") brinde("Não consegui ligar o microfone agora."); });
  },
  "escolher-foto"() { $("#arquivo-foto").click(); },
  "tirar-foto-captura"(d) { C.fotos.splice(Number(d.k), 1); redesenharFotos(); },
  "tirar-foto-edicao"(d) { folhaAtual.E.fotos.splice(Number(d.k), 1); redesenharFotos(); },
  "ver-foto"(d, bt) { abrirVisor(fotosDoBloco(bt), Number(d.k)); },
  "visor-fundo"(d, bt, ev) { tocouNoVisor(ev); },
  "visor-fechar"() { fecharVisor(); },
  "visor-passar"(d) { passarFoto(Number(d.dir)); },
  nada() {},
  "timer-iniciar"(d) { guardarDigitado(); iniciarTimer(Number(d.min), C.texto.trim()); fecharFolha(); navegar("hoje"); brinde(`Timer de ${d.min} min ligado.`); },
  "timer-parar"() { pararTimer(); desenhar(); },
  concluir: tocouEmConcluir,
  hoje(d) { alternarHoje(d.id); desenhar(); },
  editar(d) { abrirEdicaoDaqui(d.id); },
  "salvar-item"(d) { salvarItem(d.id); },
  triar(d) { abrirTriagem(d.id); },
  tri(d) { triar(d.o); },
  dia135: abrirDia135,
  "dia-alternar"(d) { alternarHoje(d.id); redesenharFolha(); },
  "dia-sapo"(d) { alternarSapo(d.id); redesenharFolha(); },
  torre: abrirTorre,
  "torre-min"(d) { const S = folhaAtual.S; S.min = Number(d.min); S.id = ""; S.n = 5; botoesMudaram(); redesenharFolha(); folhaNoTopo(); },
  "torre-local"(d) { const S = folhaAtual.S; S.ctx = d.c || ""; S.id = ""; S.n = 5; botoesMudaram(); redesenharFolha(); folhaNoTopo(); },
  /* o filtro "Quem faz?" e um so: o que se muda aqui vale na torre, no Hoje e nas Proximas */
  quem(d) {
    T.quem = d.q === "ia" || d.q === "eu" ? d.q : "";
    botoesMudaram();
    const S = folhaAtual && folhaAtual.S;
    if (S && "quem" in S) { S.quem = T.quem; S.id = ""; S.n = 5; redesenharFolha(); folhaNoTopo(); } else desenhar();
  },
  /* os filtros das Proximas (folha "Filtrar"): o que se muda aqui vale na hora, na lista de tras */
  filtrar: abrirFiltros,
  filtro(d) { mudarFiltro(d.g, d.v); },
  "filtro-tirar"(d) { mudarFiltro(d.g, ""); },
  "filtro-limpar"() { limparFiltros(); },
  "torre-fila"(d) { folhaAtual.S.id = d.id; botoesMudaram(); redesenharFolha(); folhaNoTopo(); },  // a missao nova fica no topo: sem isso, ela some acima da tela
  "torre-mais"() { folhaAtual.S.n += 5; redesenharFolha(); },
  "torre-ir"(d) {
    const it = item(d.id);
    if (!it || it.feitoEm || !ATIVAS.includes(it.lista) || !folhaAtual || !folhaAtual.S) return;  // concluida em outro lugar com a torre aberta
    const lim = folhaAtual.S.min;
    const min = Math.max(1, Math.min(it.minutos || 25, lim || 600));
    porEmHoje(it); Banco.item(it); botoesMudaram(); iniciarTimer(min, it.titulo, it.id); fecharFolha(); navegar("hoje"); brinde(`Missão aceita: ${min} min de foco.`);
  },
  revisao: abrirRevisao,
  "revisao-ok"() {
    const r = PV.cfg.revisao || {}, emDia = r.ultima && agora() - r.ultima < 10 * 864e5;
    Banco.cfg({ revisao: { ultima: agora(), sequencia: emDia ? (r.sequencia || 1) + 1 : 1 } }); fecharFolha(); brinde("Revisão feita. Sistema em dia.");
  },
  "abrir-plano"(d) { abrirPlano(d.id); },
  "fechar-plano"() { T.planoAberto = null; T.ordenar = null; desenhar(); window.scrollTo(0, 0); },
  "editar-plano"() { const p = planoAberto(); if (p) abrirEdicaoDoPlano(p); },
  "plano-salvar": salvarEdicaoDoPlano,
  copiloto() { const p = planoAberto(); if (!p) return; if (!Cap.amostra) return brinde("O copiloto só funciona com a página aberta dentro do Claude."); abrirCopiloto(p); },
  "copiloto-aceitar"() {
    const p = planoAberto(), S = folhaAtual && folhaAtual.S; if (!p || !S || !S.sug) return;
    S.sug.escalas.forEach((n, k) => { if (S.marca["e" + k]) p.escalas.push({ id: novoId(), nome: n, feita: false }); });
    S.sug.tempestades.forEach((s, k) => { if (S.marca["t" + k]) p.tempestades.push({ id: novoId(), nome: s.nome, planoB: s.planoB, escala: (p.escalas[p.escalas.length - 1] || {}).id || null, resolvida: false }); });
    Banco.plano(p); fecharFolha(); brinde("Sugestões adicionadas ao plano.");
  },
  "nova-tempestade"() { const p = planoAberto(); if (p) abrirTempestade(p); },
  "tempestade-salvar"() {
    const p = planoAberto(), nome = valor("#s-nome").trim(); if (!p) return; if (!nome) return brinde("Dê um nome ao risco.");
    p.tempestades.push({ id: novoId(), nome, escala: valor("#s-escala") || null, planoB: valor("#s-b").trim(), resolvida: false }); Banco.plano(p); fecharFolha();
  },
  "tempestade-passou"(d) { const p = planoAberto(), s = p && p.tempestades.find(x => x.id === d.id); if (!s) return; s.resolvida = !s.resolvida; Banco.plano(p); desenhar(); if (s.resolvida) brinde("Tempestade ficou para trás."); },
  "tempestade-apagar"(d) { const p = planoAberto(); if (!p) return; p.tempestades = p.tempestades.filter(x => x.id !== d.id); Banco.plano(p); desenhar(); },
  "decolar-de-novo"() { const p = planoAberto(); if (!p) return; p.estado = "em_voo"; Banco.plano(p); desenhar(); },
  "apagar-plano"() { if (T.planoAberto) pedirParaApagarPlano(T.planoAberto); },
  "confirmar-ok": tocouEmConfirmar,
  restaurar(d) { const it = item(d.id); if (!it) return; it.lista = "proximas"; it.feitoEm = null; Banco.item(it); PV.arquivo = PV.arquivo.filter(i => i.id !== it.id); desenhar(); brinde("Voltou para as próximas ações."); },
  "esvaziar-lixo"() { confirmar("Apagar de vez tudo o que está no lixo?", "Esvaziar", () => { for (const i of PV.arquivo.filter(x => x.lista === "lixo")) Banco.apagarItem(i.id); desenhar(); }); },
  "limpar-exemplos"() {
    for (const i of [...PV.itens.values(), ...PV.arquivo]) if (i.exemplo) Banco.apagarItem(i.id);
    for (const p of [...PV.planos.values()]) if (p.exemplo) Banco.apagarPlano(p.id);
    desenhar(); brinde("Exemplos apagados. Agora é tudo seu.");
  },
  "ligar-agenda": ligarAgenda,
  "entrar-voltar"() { Entrar.etapa = "email"; Entrar.erro = ""; desenhar(); },
  sair() { confirmar(PV.pendentes ? `Há ${PV.pendentes} mudança(s) deste aparelho que ainda não subiram e serão perdidas se você sair agora. Sair mesmo assim?` : "Sair deste aparelho? Seus dados continuam guardados; para voltar, você entra de novo com o código.", "Sair", () => Banco.sair()); },
  "ligar-voz": pedirPermissoes,
  "segundo-plano": irParaSegundoPlano,
  "permissoes-programa"() { if (Prog.instalado) Prog.d.permissions.manage().catch(() => {}).then(async () => { try { permissoes = await Prog.d.permissions.state(); } catch (e) { /* segue como estava */ } aplicarPermissoes(); desenhar(); }); },
  "instalar-programa"(d, bt) {
    if (!Prog.d || !Prog.d.install) return;
    Prog.d.install.request().then(r => brinde(r === "installed" ? "Instalando. O Plano de Voo vai abrir como programa." : r === "cancelled" ? "Instalação cancelada." : "Não deu para instalar daqui. Use o menu da página no aplicativo do Claude.")).catch(() => brinde("Não deu para instalar daqui."));
  },
};
function navegarParaPlano() { T.rota = "planos"; try { history.replaceState(null, "", "#planos"); } catch (e) { /* sem historico */ } desenhar(); window.scrollTo(0, 0); }

const novoDaLinha = (form, campos) => { const t = form.t.value.trim(); if (!t) return null; form.t.value = ""; const it = novoItem(Object.assign({ titulo: t }, campos)); Banco.item(it); return it; };
/* Com "Com IA" ligado, a tarefa nova (sem IA) some da tela na hora: diz onde ela foi parar. */
const escondida = it => { if (it && T.quem === "ia") brinde("Criada. Está escondida pelo filtro Com IA."); return it; };
const FORMS = {
  hoje: f => escondida(novoDaLinha(f, { lista: "proximas", hoje: diaISO() })),
  entrada: f => novoDaLinha(f, { lista: "entrada" }),
  proximas: f => escondidaPelosFiltros(novoDaLinha(f, porLugares({ lista: "proximas" }, [ctxVivo(T.ctx)]))),
  aguardando: f => novoDaLinha(f, { lista: "aguardando" }),
  umdia: f => novoDaLinha(f, { lista: "umdia" }),
  escala(f) { const p = planoAberto(), t = f.t.value.trim(); if (!p || !t) return; f.t.value = ""; p.escalas.push({ id: novoId(), nome: t, feita: false }); Banco.plano(p); },
  diario(f) { const p = planoAberto(), t = f.t.value.trim(); if (!p || !t) return; f.t.value = ""; p.diario.push({ t: agora(), texto: t }); Banco.plano(p); },
  ...FORMS_ENTRAR,
  ...FORMS_PLANOS,
  ...FORMS_ASSISTENTE,
  ...FORMS_ARRASTAR,
  ...FORMS_HANGAR,
  ...FORMS_AGORA,
};

/* ---------- ouvir a pagina ---------- */
document.addEventListener("click", ev => {
  const alvo = ev.target.closest ? ev.target : ev.target.parentElement; if (!alvo) return;
  const aj = alvo.closest("[data-ajuda]"); if (aj) { ev.preventDefault(); return mostrarBalao(aj); }
  fecharBalao();
  if (alvo.id === "veu") { if (!toqueRepetido()) fecharFolha(); return; }  // o segundo toque de um toque duplo pode cair no fundo, quando a folha encolhe
  const tipo = alvo.closest("[data-tipo]");
  if (tipo) {
    guardarDigitado(); const t = tipo.dataset.tipo;
    if (t === "plano") return capturarPlano();
    if (t === "torre") return abrirTorre();
    C.tipo = t; return redesenharFolha("#c-texto");
  }
  const ir = alvo.closest("[data-ir]");
  if (ir && ir.dataset.ir) { if (ir.dataset.fecha) { folhaAtual = null; const v = $("#veu"); if (v) v.remove(); $("#mais").setAttribute("aria-expanded", "false"); } return navegar(ir.dataset.ir, ir.dataset.sub); }
  const b = alvo.closest("[data-acao]");
  if (b) { const f = ACOES[b.dataset.acao]; if (f) f(b.dataset, b, ev); return; }
  const ctx = alvo.closest("[data-ctx]"); if (ctx) { T.ctx = ctx.dataset.ctx; return desenhar(); }
  const sub = alvo.closest("[data-sub]"); if (sub) { T.sub = sub.dataset.sub; return desenhar(); }
  const ps = alvo.closest("[data-psub]"); if (ps) { T.planosSub = ps.dataset.psub; return desenhar(); }
  const as = alvo.closest("[data-asub]"); if (as) { T.arquivoSub = as.dataset.asub; if (T.arquivoSub === "registro") carregarRegistro(); return desenhar(); }
});
document.addEventListener("submit", ev => {
  const f = ev.target.closest("form[data-form]"); if (!f) return;
  ev.preventDefault(); const fn = FORMS[f.dataset.form]; if (!fn) return;
  if (fn(f) !== "folha") desenhar();
});
document.addEventListener("input", ev => { if (ev.target.id === "busca") { T.busca = ev.target.value; desenhar(); } mudouNoAviso(ev.target, "input"); guardarLinhaFim(ev.target); if (/^(e-quando|t-dia|t-hora)$/.test(ev.target.id)) atualizarAvisoDaGrade(); digitouNoAssistente(); });
document.addEventListener("change", ev => {
  const el = ev.target;
  guardarLinhaFim(el);
  if (el.dataset && el.dataset.marca && folhaAtual && folhaAtual.S) folhaAtual.S.marca[el.dataset.marca] = el.checked;
  if (el.id === "e-plano") mostrarEscalas(el.value);
  if (el.id === "e-bloco-dia") escolherDiaDoBloco(el.value, true);
  if (el.id === "e-hoje") mudouFazerHoje(el.checked);
  if (el.id === "e-dia") mudouFazerNoDia(el.value);
  if (/^[etc]-sub$/.test(el.id)) mudouSubDoDestino(el);
  if (el.id === "gr-rot-de" || el.id === "gr-rot-ate") mudouPeriodoDaRotina();
  mudouNoAviso(el, "change");
  digitouNoAssistente();
  if (el.id === "arquivo-foto") { for (const a of el.files) anexar(a); el.value = ""; }
});
document.addEventListener("keydown", ev => {
  if ($("#visor")) {  // o visor por cima de tudo: so ele ouve o teclado
    if (ev.key === "Escape") { ev.preventDefault(); fecharVisor(); }
    else if (ev.key === "ArrowLeft") passarFoto(-1);
    else if (ev.key === "ArrowRight") passarFoto(1);
    return;
  }
  if (ev.key === "Escape") { if ($("#balao")) return fecharBalao(); if (folhaAtual) return fecharFolha(); }
  if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey) && ev.target.id === "c-texto") { ev.preventDefault(); capturar(); }
  if (ev.key === "Enter" && ev.target.id === "p-texto") { ev.preventDefault(); ACOES_SUBTAREFAS["passo-salvar"](); }
  if (ev.key === "Enter" && ev.target.id === "e-sub-novo") { ev.preventDefault(); ACOES_SUBTAREFAS["sub-add"]({ id: folhaAtual && folhaAtual.id }); }
  if (ev.key === "Enter" && !ev.shiftKey && ev.target.id === "c-texto" && ev.target.tagName === "INPUT" && C.tipo === "lembrete") { ev.preventDefault(); capturar(); }
  if (!folhaAtual && !ev.ctrlKey && !ev.metaKey && !ev.altKey && (ev.key === "+" || ev.key === "n") && !/^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) { ev.preventDefault(); abrirCaptura(); }
});
document.addEventListener("paste", ev => {
  if (!listaDeFotosDaFolha() || !ev.clipboardData) return;
  const imagens = [...ev.clipboardData.files].filter(a => a.type.startsWith("image/"));
  if (imagens.length) { ev.preventDefault(); imagens.forEach(anexar); }
});
/* a pagina saiu da frente (trocou de app, fechou a aba): guarda o que estava escrito no assistente */
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") guardarAssistente(); });
window.addEventListener("pagehide", () => guardarAssistente());
window.addEventListener("popstate", () => { if ($("#visor")) fecharVisor(true); });  // voltar do Android ou do navegador
window.addEventListener("hashchange", () => { if (lerItemDoEndereco()) return; const r = location.hash.slice(1); if (["hoje", "entrada", "acoes", "planos", "arquivo"].includes(r) && r !== T.rota) navegar(r); });

/* ---------- partida ---------- */
(function iniciar() {
  const r = location.hash.slice(1); if (["hoje", "entrada", "acoes", "planos", "arquivo"].includes(r)) T.rota = r;
  $("#mais").addEventListener("click", () => (folhaAtual ? fecharFolha() : abrirCaptura()));
  desenhar();
  Banco.ligar(aoMudarDados);
  lerItemDoEndereco();
  (async () => {
    const c = window.claude;
    if (!c || typeof c.use !== "function") { Agenda.estado = "indisponivel"; return; }
    const pegar = n => c.use(n).catch(() => null);
    [Cap.mcp, Cap.ditado, Cap.fotos, Cap.amostra] = await Promise.all([pegar("mcp"), pegar("dictation"), pegar("assets"), pegar("sample")]);
    if (!Cap.mcp) Agenda.estado = "indisponivel";
    ligarDitado(); aoMudarDados();
  })();
  ligarPrograma();
  ligarNativo();
  if (Banco.nuvem) {
    Cap.fotos = Banco.fotos;
    window.addEventListener("online", () => Banco.voltouRede());
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && PV.pronto) { Banco.voltouRede(); aquecerLugar(); } });
  }
  document.getElementById("voz-anotar").addEventListener("click", receberFraseDitada);
  setInterval(atualizarCronometro, 500);
  setInterval(conferirLembretes, 20000);
  setInterval(conferirHorarios, 30000);
  setInterval(() => { if (varreuEm && varreuEm !== diaISO()) { varrer(); gerarNaViradaDoDia(agora()); desenhar(); } }, 60000);
})();
