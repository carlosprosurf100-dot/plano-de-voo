"use strict";
/* ficha.js: a Ficha da tarefa. Folha cheia no celular: o titulo grande, a nota (os links viram botoes), a lista e seis
   secoes recolhiveis, abertas so as que tem conteudo: Quando, Onde e quanto, Passos, Ligacoes, Fotos e anexos e
   Historico. Rodape parado: ⋯ (Virar plano, Virar anotacao, Virar processo, Lixo) · Concluir · Salvar.

   A ficha aberta e velha: outro aparelho pode mudar a tarefa enquanto ela esta na tela. Por isso a folha guarda E.ab,
   a tela como estava ao abrir (feita de E.E0, a copia do item de entao), e salvarItem grava no item VIVO so o que a
   tela mudou em relacao a ela. O que esta escrito nos campos vai para o estado E a cada redesenho (guardar), entao a
   folha pode ser refeita inteira sem perder nada. Os passos, as fotos novas e os anexos novos valem na hora (gravam
   no item vivo); tirar foto ou anexo so vale no Salvar.

   Concluir e dono do retorno: grava primeiro, depois um brinde so ("Feito · +N milhas", com Desfazer), a celebracao
   do nivel (tarefa 2; a ultima de hoje 3, com o aviao pousando) e a sequencia de dias. O gesto de deslizar chama a
   mesma acao. As folhas pequenas da tarefa (Agora, Quando, Tempo!, Fim de bloco, menu rapido) moram em folhas-tarefa.js.

   O campo do tipo de aviso e o campoTipoDeAviso (telas-avisos.js). De outras partes, chamadas so quando existem: procVirar
   (Virar processo) e abrirProcesso (o processo da tarefa, em Ligacoes), virarPlano ou abrirAssistente (Virar plano),
   abrirVirarTarefa (folhas-tarefa.js). */

const FX_SO_NESTA = "__so";  // a sequencia de avisos feita so para esta tarefa (um objeto em it.alarme)
const FX_TIPOS_REP = [["", "Não"], ["dia", "Todo dia"], ["semana", "Toda semana"], ["mes", "Todo mês"]];

registrarAjuda({
  ficha: ["Ficha da tarefa", "Tudo sobre a tarefa numa folha só. As seções abrem sozinhas quando têm algo. Salvar grava só o que você mudou aqui: o que outro aparelho mudou enquanto a ficha estava aberta continua valendo. Concluir marca como feita. Os três pontos guardam Virar plano, Virar anotação, Virar processo e Lixo."],
  lista: ["Lista", "Onde a tarefa mora: Caixa de entrada (ainda sem decidir), Próximas ações, Aguardando (depende de alguém), Um dia, talvez, ou Anotações (material de consulta, sem data). Mudar aqui leva a tarefa ao salvar."],
  fquando: ["Quando", "A estrela de hoje, o dia marcado (não toca), o lembrete com dia e hora (toca, com o tipo de aviso), o prazo, o bloco da grade e a repetição. A seção abre sozinha quando a tarefa tem alguma data."],
  fonde: ["Onde e quanto", "Onde dá para fazer (vários lugares), quantos minutos leva, quantas milhas vale (100, 250 ou 500), a rota e a subcategoria, e se é o sapo do dia."],
  fligacoes: ["Ligações", "A que plano de voo e escala a tarefa pertence, o processo que ela acompanha, o agente de IA que a faz e de quem você está esperando algo."],
  maisficha: ["Mais opções", "Virar plano abre o assistente com esta tarefa como destino; se um plano em voo já nasceu dela, Abrir o plano de voo leva até ele. Virar anotação guarda como material de consulta, sem data. Virar processo junta a um caso que você acompanha. Lixo manda para o lixo, com Desfazer; na lixeira, apaga de vez."],
});

/* ---------- o estado da tela ---------- */
const fxAlarmeInicial = it => (it.alarme !== undefined && it.alarme !== null ? it.alarme : it.quando ? "um" : "lembrete");
const fxQuandoNoCampo = q => (q && String(q).length < 16 ? String(q).slice(0, 10) + "T09:00" : String(q || "").slice(0, 16));
const fxMilhas = m => (MILHAS.includes(Number(m)) ? Number(m) : null);
const fxTitulo = E => String(E.titulo || "").replace(/\s*\n\s*/g, " ").trim();
const fxPrazo = E => (E.prazo ? E.prazo + (E.prazoHora ? "T" + E.prazoHora : "") : "");
const fxMesmoAlarme = (a, b) => assinaturaDoAlarme(a) === assinaturaDoAlarme(b);
function fxRepDaRegra(regra) {
  const r = regraValida(regra);
  return { tipo: r ? r.tipo : "", dias: r && r.dias ? r.dias.slice() : [], diaDoMes: (r && r.diaDoMes) || null };
}
const fxRegraDoRep = R => (R && R.tipo ? regraValida({ tipo: R.tipo, dias: R.dias, diaDoMes: R.diaDoMes }) : null);
/* A tela de um item: o que cada campo mostra. A ficha guarda duas: a de abrir (E.ab) e a que ele mexe (E). */
function fxTela(it) {
  const hoje = diaISO(), p = PV.planos.get(it.plano), prazo = String(it.prazo || ""), ia = iaDe(it), serie = serieDoItem(it);
  const bloco = it.bloco && it.bloco.dia >= hoje && it.bloco.id ? it.bloco : null;  // de hoje em diante; nenhum = Qualquer hora
  return {
    titulo: String(it.titulo || ""), nota: String(it.nota || ""), lista: it.lista,
    hoje: !!(it.hoje && it.hoje <= hoje), sapo: !!it.sapo, dia: it.dia || "", quando: fxQuandoNoCampo(it.quando), alarme: fxAlarmeInicial(it),
    prazo: prazo.slice(0, 10), prazoHora: prazo.slice(11, 16), minutos: it.minutos ? String(it.minutos) : "", quem: String(it.quem || ""),
    plano: it.plano || null, escala: p ? escalaValida(p, it.escala) : null,
    rota: it.rota || "", sub: it.sub || "", milhas: fxMilhas(it.milhas),
    ctxs: it.lista === "referencia" || !locais().length ? null : lugaresVivos(it),  // null = a ficha nao tem o campo
    bloco: bloco ? bloco.id : "", blocoEm: bloco ? bloco.dia : "",
    rep: ["proximas", "aguardando"].includes(it.lista) ? fxRepDaRegra(serie && serie.regra) : null,  // null = sem o campo Repetir
    fotos: (it.fotos || []).filter(Boolean), anexos: copia((it.anexos || []).filter(a => a && a.caminho)),
    ia: ia ? { agente: ia.agente || "", link: ia.link || "", pedido: ia.pedido || "" } : null,
  };
}
/* A ficha aberta deste item na pilha (a de cima, se houver mais de uma), ou null. */
const fxFichaDe = id => [...pilhaDeFolhas].reverse().find(f => f.E && f.id === id) || null;
const fxAberta = () => (folhaAtual && folhaAtual.E ? folhaAtual : null);

function abrirEdicao(id) {
  const it = acharItem(id);
  if (!it) return;
  if (folhaAtual && folhaAtual.E && folhaAtual.id === id) return redesenharFolha("#nenhum");
  const E0 = copia(it), ab = fxTela(E0), hoje = diaISO();
  const E = Object.assign(fxTela(it), { E0, ab, abertaEm: hoje, diaDoBloco: "", novaSub: false, subNome: "", ordenando: false, passoNovo: "",
    perguntaSerie: false, forcar: null, enviando: 0, hist: { estado: "nada", linhas: [] } });
  E.blocoDia = E.blocoEm || (E.dia > hoje ? E.dia : hoje);  // o dia que o campo Bloco mostra (o do bloco, ou o Fazer no dia que nao chegou)
  E.blocoOutro = E.blocoDia !== hoje && E.blocoDia !== diaMais(agora(), 1);
  const f = { E, id, cheia: true, classe: "ficha-tarefa", guardar() { fxGuardar(E); }, opcoesDosPassos: () => ({ ordenando: E.ordenando }) };
  f.desenhar = () => fxDesenhar(f);
  botoesMudaram();
  abrirFolha(f);
}
/* O que esta escrito nos campos vai para o estado. Um campo que nao esta na tela deixa o estado como esta.
   Fazer no dia e o Outro dia do bloco mudam outras coisas (a estrela, o bloco): mexer neles a mao conta aqui. */
function fxGuardar(E) {
  const ler = (sel, k) => { if (temCampo(sel)) E[k] = valor(sel); };
  ler("#e-titulo", "titulo"); ler("#e-nota", "nota"); ler("#e-lista", "lista"); ler("#e-quando", "quando");
  ler("#e-prazo", "prazo"); ler("#e-prazo-hora", "prazoHora"); ler("#e-min", "minutos"); ler("#e-quem", "quem");
  ler("#e-sub-novo", "passoNovo"); ler("#e-sub-nome", "subNome");
  if (temCampo("#e-alarme")) { const v = valor("#e-alarme"); if (v !== FX_SO_NESTA) E.alarme = v; }
  if (temCampo("#e-plano")) { const [p, e] = String(valor("#e-plano")).split("|"); E.plano = p || null; E.escala = (p && e) || null; }
  if (E.rep && E.rep.tipo === "mes" && temCampo("#e-rep-dia")) E.rep.diaDoMes = Number(valor("#e-rep-dia")) || null;
  if (E.ia && temCampo("#e-ia-agente")) E.ia = { agente: valor("#e-ia-agente"), link: valor("#e-ia-link"), pedido: valor("#e-ia-pedido") };
  if (E.blocoOutro && temCampo("#e-bloco-dia")) { const v = valor("#e-bloco-dia"); if (v !== E.blocoDia) fxEscolherDiaDoBloco(E, v); }
  if (temCampo("#e-dia")) { const v = valor("#e-dia"); if (v !== E.dia) fxDiaDigitado(E, v); }
}
/* Mexeu numa pilula: o que esta escrito vai para o estado e a folha e refeita a partir dele. */
function fxMexer(fn, foco) {
  const f = fxAberta();
  if (!f) return;
  fxGuardar(f.E);
  if (fn(f.E, f) === false) return;
  redesenharFolha(foco || "#nenhum");
}

/* ---------- Quando: a estrela, o dia e o bloco andam juntos (as regras de 09/12/2026) ---------- */
/* O dia que um bloco de outro dia pos em Fazer no dia (E.diaDoBloco) so sai se o campo ainda o mostra. */
function fxPoeDia(E, dia, doBloco) {
  E.dia = dia; E.diaDoBloco = doBloco || "";
  const c = document.querySelector("#folha #e-dia"); if (c) c.value = dia;
}
function fxDesfazerDiaDoBloco(E) {
  if (E.diaDoBloco && E.dia === E.diaDoBloco) fxPoeDia(E, E.ab.dia, "");
  E.diaDoBloco = "";
}
/* Fazer hoje: marcar com o Bloco num dia que nao chegou volta o Bloco (e o Fazer no dia, que anda com ele) para hoje,
   sem bloco de outro dia. */
function fxMudouHoje(E, marcou) {
  const hoje = diaISO();
  if (marcou && (E.blocoDia > hoje || (E.bloco && E.blocoEm > hoje))) {
    fxDesfazerDiaDoBloco(E);
    if (E.dia > hoje) fxMudouDia(E, hoje);
    E.bloco = E.blocoEm = ""; E.blocoDia = hoje; E.blocoOutro = false;
  }
  E.hoje = !!marcou;
}
/* Fazer no dia, a mao: um dia que ainda nao chegou tira a estrela de hoje (a tarefa e daquele dia); com bloco de outro
   dia (ou de hoje, com o dia futuro), o Bloco vai para essa data, com o mesmo bloco se existir la, ou para Qualquer hora. */
function fxMudouDia(E, v) {
  const hoje = diaISO(), futuro = !!v && v > hoje;
  E.dia = v; E.diaDoBloco = "";
  if (futuro) E.hoje = false;
  if (!E.bloco || !(E.blocoEm > hoje || futuro)) return;
  const bs = futuro ? blocosDoDia(v) : null;
  if (bs && bs.some(b => b.id === E.bloco)) E.blocoEm = v;
  else E.bloco = E.blocoEm = "";
  if (v >= hoje) { E.blocoDia = v; E.blocoOutro = v !== hoje && v !== diaMais(agora(), 1); }
}
/* O dia digitado tecla a tecla (no PC, um change por tecla: "01" e depois "15"): a estrela e o bloco saem do estado de
   quando ele comecou a mexer no campo (E.antesDoDia), nunca de um valor do meio, que tiraria o bloco de outro dia. O
   resultado e o do seletor do celular, que manda um change so. A foto e tirada no primeiro change e esquecida quando a
   folha e refeita (uma pilula, fxDesenhar) ou quando o campo perde o foco. */
const FX_DO_DIA = ["dia", "hoje", "bloco", "blocoEm", "blocoDia", "blocoOutro", "diaDoBloco"];
function fxDiaDigitado(E, v) {
  if (!E.antesDoDia) E.antesDoDia = Object.fromEntries(FX_DO_DIA.map(k => [k, E[k]]));
  Object.assign(E, E.antesDoDia);
  if (v !== E.dia) fxMudouDia(E, v);
}
/* A fileira de dia do Bloco e o "quando" da tarefa (pedido do Carlos em 15/12/2026): Hoje, Amanha ou a data do Outro dia
   vao tambem para o Fazer no dia, como se ele tivesse digitado la (fxMudouDia: um dia que nao chegou tira a estrela de
   hoje; o bloco vai junto se existir no dia novo, senao sai). O prazo nunca muda, mesmo vencido. Outro dia sozinho so abre
   o campo da data. No PC a data do Outro dia chega tecla a tecla: o estado sai de quando ele comecou a digitar
   (fxDiaDigitado), e um dia do meio que ja passou nao vale. */
function fxEscolherDiaDoBloco(E, v) {
  const hoje = diaISO(), amanha = diaMais(agora(), 1);
  if (v === "outro") { E.blocoOutro = true; if (E.blocoDia === hoje || E.blocoDia === amanha) E.blocoDia = ""; return; }
  if (v === "hoje" || v === "amanha") {
    const dia = v === "hoje" ? hoje : amanha;
    if (E.dia !== dia) fxMudouDia(E, dia);
    if (E.bloco && E.blocoEm > hoje && E.blocoEm !== dia) E.bloco = E.blocoEm = "";
    E.blocoDia = dia; E.blocoOutro = false;
    return;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) && v >= hoje) { fxDiaDigitado(E, v); E.blocoDia = v; }
  else { if (E.antesDoDia) Object.assign(E, E.antesDoDia); E.blocoDia = ""; }
  E.blocoOutro = true;
  fxPoeDia(E, E.dia, E.diaDoBloco);  // o campo Fazer no dia mostra o dia (o fxGuardar le os dois campos)
}
function fxCampoBloco(E) {
  if (!ATIVAS.includes(E.ab.lista) || E.ab.lista === "referencia") return "";
  if (E.quando) {  // com horario, o horario manda: so diz em que bloco ele cai
    const b = E.quando.slice(0, 10) === diaISO() ? blocoNaHora(E.quando) : null;
    return b ? `<p class="sub">No bloco do horário: ${esc(b.nome)} ${ajuda("bloco")}</p>` : "";
  }
  const hoje = diaISO(), amanha = diaMais(agora(), 1), dia = E.blocoDia || "";
  const diaPil = (v, rot, on) => `<button type="button" class="pilula" data-acao="ficha-bloco-dia" data-v="${v}" aria-pressed="${on}">${rot}</button>`;
  return `<div class="campo" id="e-bloco"><div class="rotulo-linha"><span class="rotulo">Bloco</span>${ajuda("bloco")}</div>
    <div class="trilho" role="group" aria-label="Dia do bloco">${diaPil("hoje", "Hoje", !E.blocoOutro && dia === hoje)}${diaPil("amanha", "Amanhã", !E.blocoOutro && dia === amanha)}${diaPil("outro", "Outro dia", !!E.blocoOutro)}</div>
    ${E.blocoOutro ? campo("Outro dia", `<input type="date" id="e-bloco-dia" min="${hoje}" value="${esc(dia)}">`) : ""}
    <div class="trecho" id="e-bloco-lista">${fxListaDeBlocos(E)}</div></div>`;
}
/* Os blocos do dia escolhido no campo Bloco (refeitos sozinhos quando ele digita o Outro dia). */
function fxListaDeBlocos(E) {
  const dia = E.blocoDia || "", bs = dia ? blocosDoDia(dia) : null;
  const pil = (v, rot) => `<button type="button" class="pilula" data-acao="ficha-bloco" data-v="${esc(v)}" aria-pressed="${v ? E.bloco === v && E.blocoEm === dia : !E.bloco}">${esc(rot)}</button>`;
  return `<div class="trilho" role="group" aria-label="Bloco">${pil("", "Qualquer hora")}${(bs || []).map(b => pil(b.id, `${b.inicio} ${b.nome}`)).join("")}</div>
    ${dia && !bs ? '<p class="sub">Nesse dia não há blocos na grade.</p>' : ""}`;
}
/* O tipo de aviso: o campo do telas-avisos.js (o <select id="e-alarme"> que o fxGuardar le, com "So nesta tarefa…"). */
function fxCampoAlarme(it, E) { return campoTipoDeAviso(Object.assign({}, it, { alarme: E.alarme }), "e"); }
function fxCampoRepetir(E) {
  const R = E.rep, pil = (acao, v, rot, on) => `<button type="button" class="pilula" data-acao="${acao}" data-v="${v}" aria-pressed="${on}">${rot}</button>`;
  return `<div class="campo" id="e-repetir"><div class="rotulo-linha"><span class="rotulo">Repetir</span>${ajuda("repetir")}</div>
    <div class="trilho" role="group" aria-label="Repetir">${FX_TIPOS_REP.map(([v, n]) => pil("ficha-repetir", v, n, R.tipo === v)).join("")}</div>
    ${R.tipo === "semana" ? `<div class="trilho" role="group" aria-label="Dias da semana">${DIAS_DA_REPETICAO.map((n, d) => pil("ficha-repetir-dia", d, n, R.dias.includes(d))).join("")}</div>` : ""}
    ${R.tipo === "mes" ? campo("No dia do mês", `<input type="number" id="e-rep-dia" min="1" max="31" inputmode="numeric" value="${esc(R.diaDoMes || "")}">`) : ""}</div>`;
}
/* Os trechos do Quando que dependem do dia e do lembrete: cada um num envoltorio (.trecho) que fxRefazerQuando refaz. */
const fxTrechoHoje = E => `<div class="trilho" role="group" aria-label="Hoje"><button type="button" class="pilula" data-acao="ficha-hoje" aria-pressed="${E.hoje}">${ICO.estrela}Fazer hoje</button>${ajuda("hoje")}</div>`;
function fxTrechoLembrete(it, E) {
  const grade = E.quando ? avisoDaGrade(E.quando, E.ctxs || []) : "";
  return (grade ? `<p class="sub" id="e-grade">${esc(grade)}</p>` : "") + (E.quando ? fxCampoAlarme(it, E) : "");
}
function fxCorpoQuando(it, E) {
  return `<div class="trecho" id="e-hoje-linha">${fxTrechoHoje(E)}</div>` +
    campo("Fazer no dia (não toca)", `<input type="date" id="e-dia" value="${esc(E.dia)}">`, "dia") +
    campo("Lembrete: dia e hora (toca)", `<input type="datetime-local" id="e-quando" value="${esc(E.quando)}">`, "lembrete") +
    `<div class="trecho" id="e-lembrete-extra">${fxTrechoLembrete(it, E)}</div>` +
    `<div class="linha2">${campo("Prazo", `<input type="date" id="e-prazo" value="${esc(E.prazo)}">`, "prazo")}${campo("Hora do prazo", `<input type="time" id="e-prazo-hora" value="${esc(E.prazoHora)}">`)}</div>` +
    `<div class="trecho" id="e-bloco-trecho">${fxCampoBloco(E)}</div>` + (E.rep ? fxCampoRepetir(E) : "");
}
/* Mexeu no dia, no lembrete ou no Outro dia do bloco: o estado acompanha e so os trechos que dependem deles sao refeitos
   (a estrela, a dica da grade, o tipo de aviso, o Bloco). O campo em que ele digita nunca e refeito nem perde o foco:
   no PC o Chromium manda um change a cada tecla num campo de data, e refazer a folha inteira jogava fora o resto do que
   ele digitava (o "5" de "15" ia para lugar nenhum). O seletor do celular manda um change so, pelo mesmo caminho. */
function fxRefazerQuando(f, campoId) {
  const E = f.E, it = acharItem(f.id);
  if (!it) return;
  const trocar = (id, html) => { const el = document.getElementById(id); if (el) { el.innerHTML = html; mostrarEscolhidas(el); } };
  trocar("e-hoje-linha", fxTrechoHoje(E));
  trocar("e-lembrete-extra", fxTrechoLembrete(it, E));
  if (campoId === "e-bloco-dia") trocar("e-bloco-lista", fxListaDeBlocos(E));  // o campo do Outro dia mora no Bloco
  else trocar("e-bloco-trecho", fxCampoBloco(E));
}

/* ---------- Onde e quanto ---------- */
function fxCorpoOnde(E) {
  const L = E.ab.lista, anot = L === "referencia", rota = rotaPorId(E.rota), sub = rota ? subDaRota(rota.id, E.sub) : null;
  const pil = (acao, v, rot, on) => `<button type="button" class="pilula" data-acao="${acao}" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
  const trilho = (rotulo, html) => `<div class="trilho" role="group" aria-label="${rotulo}">${html}</div>`;
  let h = "";
  if (!anot) {
    if (E.ctxs) h += campo("Onde dá para fazer", trilho("Onde dá para fazer", locais().map(([c, n]) => pil("ficha-ctx", c, n, E.ctxs.includes(c))).join("")), "contexto");
    h += campo("Minutos", `<input type="number" id="e-min" min="1" max="600" inputmode="numeric" value="${esc(E.minutos)}">`, "minutos");
    h += campo("Milhas", trilho("Milhas", MILHAS.map(n => pil("ficha-milhas", n, String(n), E.milhas === n)).join("")), "milhas");
  }
  h += campo("Rota", trilho("Rota", pil("ficha-rota", "", "Sem rota", !rota) + rotas().map(r => pil("ficha-rota", r.id, r.nome, !!rota && rota.id === r.id)).join("")), "rota");
  if (rota) {
    h += campo("Subcategoria", trilho("Subcategoria", pil("ficha-sub", "", "Sem subcategoria", !sub) + rota.subs.map(s => pil("ficha-sub", s.id, s.nome, !!sub && sub.id === s.id)).join("") +
      pil("ficha-sub", "__nova", "+ nova", !!E.novaSub)), "sub");
    if (E.novaSub) h += campo("Nome da subcategoria nova", `<form class="rapido" data-form="ficha-sub-nova" autocomplete="off"><input type="text" id="e-sub-nome" data-foco value="${esc(E.subNome)}" enterkeyhint="done"><button type="submit" class="bt">Criar</button></form>`);
  }
  if (!anot && L !== "passo") h += `<div class="trilho" role="group" aria-label="Sapo do dia">${pil("ficha-sapo", "1", "Sapo do dia", E.sapo)}${ajuda("sapo")}</div>`;
  return h;
}

/* ---------- Passos ("Dividir"): valem na hora, nunca pelo Salvar ---------- */
const fxPassoDe = (it, subId) => subtarefasDe(it).find(p => p.id === subId) || null;
/* A lista dos passos e o Mudar ordem. fazer: a lista do Dividir da Agora, com Fazer este e sem editar. */
function fxListaDePassos(it, { fazer = false, ordenando = false } = {}) {
  const subs = subtarefasDe(it), id = esc(it.id), ordem = ordenando && !fazer && subs.length >= 2;
  const seta = (p, dir, rotulo, ico, ponta) => `<button type="button" class="bt-icone" data-acao="sub-mover" data-id="${id}" data-sub="${esc(p.id)}" data-dir="${dir}" aria-label="${rotulo} “${esc(p.texto)}”"${ponta ? " disabled" : ""}>${ico}</button>`;
  const linhas = subs.map((p, k) => {
    const feito = p.feito != null, sub = esc(p.id), texto = esc(p.texto), etq = rotulosDoPasso(p).map(r => `<span class="etq">${esc(r)}</span>`).join("");
    const marca = `<button type="button" class="caixa" data-acao="sub-marcar" data-id="${id}" data-sub="${sub}" data-feito="${feito ? "" : "1"}" aria-pressed="${feito}" aria-label="${feito ? "Desmarcar" : "Marcar como feito"} “${texto}”"><svg class="check" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg></button>`;
    const corpo = fazer ? `<span class="passo-texto"><span class="t">${texto}</span>${etq}</span>`
      : `<button type="button" class="passo-texto" data-acao="sub-editar" data-id="${id}" data-sub="${sub}"><span class="t">${texto}</span>${etq}</button>`;
    const lado = fazer ? (feito ? "" : `<button type="button" class="bt" data-acao="agora-passo" data-id="${id}" data-sub="${sub}">Fazer este</button>`)
      : ordem ? `<span class="setas">${seta(p, -1, "Subir", ICO.subir, k === 0)}${seta(p, 1, "Descer", ICO.descer, k === subs.length - 1)}</span>`
      : `<button type="button" class="bt-icone tirar-passo" data-acao="sub-tirar" data-id="${id}" data-sub="${sub}" aria-label="Tirar o passo “${texto}”">${ICO.mais}</button>`;
    return `<div class="passo-linha${feito ? " feito" : ""}"${ordem ? ` data-arrasta="${sub}"` : ""}>${marca}${corpo}${lado}</div>`;
  }).join("");
  const botaoOrdem = !fazer && subs.length >= 2 ? `<div class="passos-ordem"><button type="button" class="bt leve" data-acao="passos-ordem" data-id="${id}" aria-pressed="${!!ordenando}">${ordenando ? "Pronto" : "Mudar ordem"}</button>${ajuda("ordempassos")}</div>` : "";
  return botaoOrdem + `<div class="passos-lista"${ordem ? ` data-solta="passos:${id}"` : ""}>${linhas}</div>`;
}
/* A lista e o campo do proximo passo: digitar + Enter cria o passo e o campo continua pronto para o seguinte. */
function blocoPassos(it, opcoes = {}) {
  return `<div class="passos"><div id="e-passos">${fxListaDePassos(it, opcoes)}</div>
    <div class="rotulo-linha"><label class="rotulo" for="e-sub-novo">Dividir: o próximo passo</label>${ajuda("subtarefas")}</div>
    <form class="rapido passo-novo" data-form="passo-novo" autocomplete="off"><input type="text" id="e-sub-novo" name="t" value="${esc(opcoes.rascunho || "")}" placeholder="Um passo desta tarefa" enterkeyhint="enter">
    <button class="bt" type="submit">+ passo</button></form></div>`;
}
/* Refaz so a lista (e a conta) da folha de cima: o campo do proximo passo continua com o foco e o teclado. */
function fxRedesenharPassos(id) {
  const f = folhaAtual, it = acharItem(id);
  if (!f || f.id !== id || !it || typeof f.opcoesDosPassos !== "function") return;
  const el = document.getElementById("e-passos");
  if (el) el.innerHTML = fxListaDePassos(it, f.opcoesDosPassos());
  const conta = document.getElementById("e-passos-conta");
  if (conta) conta.textContent = contagemDeSubtarefas(it);
  if (typeof ligarArrastar === "function") ligarArrastar();
}
/* Le o item vivo, aplica a regra pura e grava uma copia. fn(it) devolve { subtarefas, feitoEm? } (subtarefas.js) ou
   null quando nada muda. */
function fxMexerNosPassos(id, fn) {
  const vivo = acharItem(id);
  if (!vivo) return null;
  const r = fn(vivo);
  if (!r) { fxRedesenharPassos(id); return null; }
  const novo = copia(vivo);
  novo.subtarefas = r.subtarefas;
  if ("feitoEm" in r) novo.feitoEm = r.feitoEm;
  Banco.item(novo);
  fxRedesenharPassos(id);
  botoesMudaram();
  return r;
}
function fxAdicionarPasso(id) {
  const texto = String(valor("#e-sub-novo") || "").trim();
  if (!texto || !id) return;
  fxMexerNosPassos(id, it => ({ subtarefas: subtarefasDe(it).concat([novaSubtarefa(texto)]) }));
  const c = document.querySelector("#folha #e-sub-novo");
  if (c) { c.value = ""; if (typeof c.focus === "function") c.focus({ preventScroll: true }); }
  if (folhaAtual && folhaAtual.E) folhaAtual.E.passoNovo = "";
  if (folhaAtual && folhaAtual.D) folhaAtual.D.rascunho = "";
}
/* Marcar ou desmarcar um passo: o passo celebra pequeno; o ultimo conclui a tarefa (um brinde so, com Desfazer). */
function fxMarcarPasso(id, subId, feito, bt) {
  const it = acharItem(id), p = it && fxPassoDe(it, subId);
  if (!p) return null;
  const eraDeHoje = ehDeHoje(it), mudou = feito !== (p.feito != null);
  const r = fxMexerNosPassos(id, x => (fxPassoDe(x, subId) ? marcarSubtarefa(x, subId, feito, agora()) : null));
  if (!r || !feito || !mudou) return r;
  if (r.concluiu) fxDepoisDeConcluir(acharItem(id), Object.assign({ eraDeHoje, texto: "Todos os passos feitos", desfazer: () => fxMexerNosPassos(id, x => marcarSubtarefa(x, subId, false, agora())) }, fxOnde(bt)));
  else celebrar(NIVEIS.passo, fxOnde(bt));
  return r;
}
/* Soltou um passo arrastado (arrastar.js): antesDeId = o passo logo abaixo de onde caiu, ou null para o fim. */
function soltarPasso(zona, subId, antesDeId) {
  const itemId = zona.slice("passos:".length);
  if (toqueRepetido()) return;
  fxMexerNosPassos(itemId, it => {
    const resto = subtarefasDe(it).filter(p => p.id !== subId), j = antesDeId == null ? resto.length : resto.findIndex(p => p.id === antesDeId);
    if (!fxPassoDe(it, subId) || j < 0) return null;
    const nova = moverSubtarefaPara(it, subId, j);
    return nova.map(p => p.id).join() === subtarefasDe(it).map(p => p.id).join() ? null : { subtarefas: nova };
  });
}

/* ---------- a folha do Passo: texto, detalhes (com links) e fotos ---------- */
const fxPassoAberto = () => (folhaAtual && folhaAtual.PS ? folhaAtual : null);
function fxLinksDoPasso(texto) {
  const links = linksDoTexto(texto);
  return links.length ? `<div class="links">${links.map(u => `<a class="bt" href="${esc(u)}" target="_blank" rel="noopener">Abrir ${esc(u.replace(/^https?:\/\//i, "").split(/[/?#]/)[0].replace(/^www\./, "").slice(0, 40))}</a>`).join("")}</div>` : "";
}
function abrirPasso(itemId, subId) {
  const it = acharItem(itemId), p = it && fxPassoDe(it, subId);
  if (!p) return brinde("Este passo não existe mais.");
  const PS = { item: itemId, sub: subId, texto: p.texto, nota: detalhesDoPasso(p), confirmar: false };
  botoesMudaram();
  abrirFolha({ PS, desenhar: () => fxDesenharPasso(PS), guardar() { if (temCampo("#p-texto")) { PS.texto = valor("#p-texto"); PS.nota = valor("#p-nota"); } } });
}
function fxDesenharPasso(PS) {
  const vivo = acharItem(PS.item), q = vivo && fxPassoDe(vivo, PS.sub), cab = cabecalhoFolha("Passo", "passo");
  if (!q) return cab + vazio("Não está mais aqui", "Este passo foi apagado em outro aparelho.") + rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Fechar</button>');
  if (PS.confirmar) return cab + `<p class="pergunta">${esc(PS.texto)}</p><p class="sub">Apagar este passo? Os detalhes e as fotos dele vão junto.</p>` +
    rodape('<button type="button" class="bt" data-acao="passo-apagar-nao">Cancelar</button><button type="button" class="bt perigo" data-acao="passo-apagar">Apagar passo</button>');
  const fotos = fotosDoPasso(q).map(f => ({ caminho: f, tipo: "image/*", nome: "foto" })), feito = q.feito != null;
  const anexar = Cap.fotos ? `<div class="av-botoes"><button type="button" class="bt" data-acao="passo-anexar">${ICO.foto}Anexar foto</button>${ajuda("foto")}</div>` : "";
  return cab + `<form class="col" data-form="passo-form" autocomplete="off">${campo("Texto do passo", `<input type="text" id="p-texto" value="${esc(PS.texto)}" enterkeyhint="done">`)}
    ${campo("Detalhes", `<textarea id="p-nota" rows="4" placeholder="Detalhes, links, o que precisar na hora de fazer…">${esc(PS.nota)}</textarea>`)}</form>
    ${fxLinksDoPasso(PS.nota)}${blocoAnexos(fotos, "tirar-foto-passo")}${anexar}` +
    `<div class="rodape entre"><button type="button" class="bt perigo" data-acao="passo-apagar">${ICO.lixo}Apagar</button><span class="lado">
      <button type="button" class="bt" data-acao="passo-feito" data-feito="${feito ? "" : "1"}">${feito ? "Desfazer" : "Feito"}</button>
      <button type="button" class="bt forte" data-acao="passo-salvar">Salvar</button></span></div>`;
}
function fxLerPasso(f) {
  if (f.guardar) f.guardar();
  return { texto: String(f.PS.texto || "").trim(), nota: String(f.PS.nota || "").trim() };
}
const fxPassoMudou = (p, lido) => p.texto !== lido.texto || detalhesDoPasso(p).trim() !== lido.nota;
async function fxAnexarNoPasso(item, sub, arquivo) {
  if (!arquivo || !Cap.fotos) return;
  let caminho = null;
  try { caminho = (await Cap.fotos.upload(arquivo)).id; } catch (e) { /* avisa abaixo */ }
  if (!caminho) return brinde("Não consegui enviar a foto. Confira a internet e tente de novo.");
  const it = acharItem(item), p = it && fxPassoDe(it, sub);
  if (!p) return brinde("A foto subiu, mas o passo dela não está mais aqui.");
  fxMexerNosPassos(item, x => ({ subtarefas: fotosDaSubtarefa(x, sub, fotosDoPasso(fxPassoDe(x, sub)).concat(caminho)) }));
  const f = fxPassoAberto();
  if (f && f.PS.item === item && f.PS.sub === sub) { f.guardar(); redesenharFolha("#nenhum"); }
  brinde(`Foto anexada ao passo “${p.texto}”.`);
}

/* ---------- Ligacoes ---------- */
/* Plano e escala num campo so ("plano|escala"): o plano atual entra mesmo fora dos em voo (sem ele, salvar o soltaria). */
function fxOpcoesDePlano(it, E) {
  const atual = it.plano && PV.planos.get(it.plano), planos = planosVivos();
  if (atual && !planos.includes(atual)) planos.unshift(atual);
  const sel = (p, e) => (E.plano === p && (E.escala || null) === (e || null) ? " selected" : "");
  let h = `<option value=""${E.plano ? "" : " selected"}>Nenhum</option>`;
  if (E.plano && !PV.planos.get(E.plano)) h += `<option value="${esc(E.plano)}|${esc(E.escala || "")}" selected>Plano não encontrado</option>`;
  for (const p of planos) {
    const nome = esc(String(p.destino || "").slice(0, 40));
    h += `<optgroup label="${nome}"><option value="${esc(p.id)}|"${sel(p.id, null)}>${nome}: sem escala</option>${
      (p.escalas || []).map(e => `<option value="${esc(p.id)}|${esc(e.id)}"${sel(p.id, e.id)}>${esc(String(e.nome || "").slice(0, 40))}</option>`).join("")}</optgroup>`;
  }
  return h;
}
function fxCorpoLigacoes(it, E) {
  const L = E.ab.lista, pr = it.processo && PV.processos.get(it.processo);
  let h = L !== "origem" ? campo("Plano de voo e escala", `<select id="e-plano">${fxOpcoesDePlano(it, E)}</select>`, "planos") : "";
  if (it.processo) h += `<div class="campo"><div class="rotulo-linha"><span class="rotulo">Processo</span>${ajuda("processo")}</div>${pr
    ? `<button type="button" class="bt leve proc-link" data-acao="ficha-abrir-processo" data-id="${esc(it.id)}" aria-label="Abrir o processo ${esc(pr.titulo || "Processo")}">${ICO.processo}<span>${esc(pr.titulo || "Processo")}</span>${ICO.seta}</button>`
    : '<p class="sub">Processo não encontrado</p>'}</div>`;
  h += iaSecaoDaFicha(E.ia && it.ia ? Object.assign({}, it, { ia: Object.assign({}, it.ia, E.ia) }) : it);
  h += campo("Esperando de quem", `<input type="text" id="e-quem" value="${esc(E.quem)}" autocomplete="off" placeholder="Nome da pessoa ou empresa">`, "aguardando");
  return h;
}

/* ---------- Fotos e anexos ---------- */
function fxBlocoAnexos(E) {
  const lista = E.fotos.map(f => ({ caminho: f, tipo: "image/*", nome: "foto" })).concat(E.anexos);
  const enviando = E.enviando ? `<p class="sub" role="status">Enviando ${plural(E.enviando, "arquivo", "arquivos")}…</p>` : "";
  return (blocoAnexos(lista, "ficha-tirar") || '<p class="sub">Nenhuma foto ou anexo.</p>') + enviando;
}
/* Refaz so o bloco dos anexos: o que ele estiver escrevendo na ficha fica como esta. */
function fxMostrarAnexos(f) {
  if (!f || folhaAtual !== f) return;
  const el = document.getElementById("e-anexos");
  if (!el) return;
  el.innerHTML = fxBlocoAnexos(f.E);
  if (typeof preencherFotos === "function") preencherFotos(el);
  preencherAnexos(el);
}
/* O arquivo novo sobe e entra no item vivo na hora (mesmo que a ficha feche antes de ele terminar de subir). */
async function fxAnexar(id, arquivo) {
  if (!arquivo) return;
  if (!Cap.fotos) return brinde("Entre na sua conta para anexar arquivos.");
  const nome = String(arquivo.name || "arquivo");
  if (Number(arquivo.size) > LIMITE_DO_ANEXO) return brinde(`“${nome}” passa de 50 MB, o limite de cada arquivo.`);
  const f = fxFichaDe(id);
  if (f) { f.E.enviando++; fxMostrarAnexos(f); }
  let caminho = null;
  try { caminho = (await Cap.fotos.upload(arquivo)).id; } catch (e) { /* avisa abaixo */ }
  if (f) f.E.enviando = Math.max(0, f.E.enviando - 1);
  if (!caminho) { fxMostrarAnexos(f); return brinde(`Não consegui enviar “${nome}”. Confira a internet e tente de novo.`); }
  const imagem = String(arquivo.type || "").startsWith("image/"), anexo = { caminho, tipo: String(arquivo.type || "application/octet-stream"), nome };
  const it = acharItem(id);
  if (!it) return brinde(`“${nome}” subiu, mas o item dele não está mais aqui.`);
  if (imagem) it.fotos = (it.fotos || []).concat(caminho); else it.anexos = (it.anexos || []).concat(anexo);
  Banco.item(it);
  const g = fxFichaDe(id);
  if (g) for (const T of [g.E, g.E.ab]) { if (imagem) T.fotos.push(caminho); else T.anexos.push(copia(anexo)); }
  fxMostrarAnexos(g);
  brinde(`Anexado a “${it.titulo}”.`);
}

/* ---------- Historico: o registro do item, buscado so quando ele pede ---------- */
function fxCorpoHistorico(it, H) {
  if (H.estado === "nada") return `<button type="button" class="bt" data-acao="ficha-hist" data-id="${esc(it.id)}">Ver o histórico</button>`;
  if (H.estado === "carregando") return '<p class="sub" role="status">Buscando o histórico…</p>';
  if (H.estado === "sem") return '<p class="sub">O histórico aparece com internet, na sua conta.</p>';
  const agoraMs = agora(), numeros = numerarAparelhos(H.linhas);
  const linhas = H.linhas.map(l => {
    try {
      if (!l || typeof l !== "object") return "";
      const em = new Date(l.em).getTime();
      if (!Number.isFinite(em)) return "";  // sem data de verdade: fica de fora, como no Registro
      const frases = frasesDaLinha(l, { atual: it, agoraMs }).filter(Boolean);
      return `<li><span class="sub">${esc(diaDoRegistro(em, agoraMs))} ${esc(horaCurta(em))} · ${esc(rotuloDaLinha(l, numeros))}</span>${frases.map(t => `<span>${esc(t)}</span>`).join("")}</li>`;
    } catch (e) { return ""; }  // linha estranha: fica de fora
  }).join("");
  /* o item de antes do registro comecar: quando foi criado (telas-registro.js) */
  const criado = typeof regCriadoAntes === "function" ? regCriadoAntes(it, H.linhas) : "";
  if (!linhas) return `<p class="sub">${criado ? esc(criado) : "Nada registrado ainda."}</p>`;
  return `<ul class="hist-lista">${linhas}${criado ? `<li><span class="sub">${esc(criado)}</span></li>` : ""}</ul>`;
}
function fxMostrarHistorico(f) {
  if (!f || folhaAtual !== f) return;
  const el = document.getElementById("e-hist"), it = acharItem(f.id);
  if (el && it) el.innerHTML = fxCorpoHistorico(it, f.E.hist);
}

/* ---------- o desenho ---------- */
function fxListas(it) {
  const listas = [["entrada", "Caixa de entrada"], ["proximas", "Próximas ações"], ["aguardando", "Aguardando"], ["umdia", "Um dia, talvez"], ["referencia", "Anotações"]];
  const p = PV.planos.get(it.plano);
  if (it.lista === "passo" || (p && p.origem !== it.id && ATIVAS.includes(it.lista))) listas.push(["passo", "Passo do plano"]);
  else if (it.lista === "origem") listas.push(["origem", "Guardado no plano"]);
  else if (!ATIVAS.includes(it.lista)) listas.push([it.lista, it.lista === "feito" ? "Concluídos" : "Lixo"]);
  return listas;
}
const FX_NOMES = { passo: "Passo do plano", referencia: "Anotação", origem: "Guardado no plano", feito: "Concluída", lixo: "No lixo" };
const FX_AVISOS = {
  referencia: ["Anotação: não toca, não entra em Hoje e não conta em nada.", "anotacao"],
  passo: ["Passo do plano: fica fora das listas até virar tarefa.", "passos"],
  origem: ["Guardado no plano: as datas não tocam enquanto ele estiver aqui. Escolha outra lista para devolver.", "deondeveio"],
};
const fxTemQuando = (E, it) => !!(E.hoje || E.dia || E.quando || E.prazo || E.bloco || (E.rep && E.rep.tipo) || it.hoje);
const fxTemOnde = E => !!((E.ctxs && E.ctxs.length) || E.minutos || E.milhas || E.rota || E.sapo);
const fxTemLigacoes = (E, it) => !!(E.plano || it.processo || iaDe(it) || E.quem);
function fxDesenhar(f) {
  const E = f.E, it = acharItem(f.id);
  E.antesDoDia = null;  // a folha refeita comeca outra edicao do dia (fxDiaDigitado)
  if (!it) return cabecalhoFolha("Tarefa", "ficha") + vazio("Não está mais aqui", "Este item foi apagado em outro aparelho.") +
    rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Fechar</button>');
  const L = E.ab.lista, id = esc(it.id), passo = L === "passo", origem = L === "origem", anot = L === "referencia", feita = !!it.feitoEm;
  const aviso = FX_AVISOS[L] ? `<p class="sub">${FX_AVISOS[L][0]} ${ajuda(FX_AVISOS[L][1])}</p>` : "";
  const topo = campo("O quê", `<textarea id="e-titulo" class="ficha-titulo" rows="1">${esc(E.titulo)}</textarea>`) +
    campo("Detalhes", `<textarea id="e-nota" rows="3" placeholder="Detalhes, links, telefone…">${esc(E.nota)}</textarea>`) + blocoLinks(it) +
    campo("Lista", `<select id="e-lista">${fxListas(it).map(([k, n]) => `<option value="${esc(k)}"${E.lista === k ? " selected" : ""}>${n}</option>`).join("")}</select>`, "lista") + aviso;
  const n = E.fotos.length + E.anexos.length, sid = s => `fx-${s}-${it.id}`;
  const anexar = Cap.fotos ? `<div class="av-botoes"><button type="button" class="bt" data-acao="ficha-anexar" data-id="${id}">${ICO.anexo}Anexar foto ou arquivo</button>${ajuda("anexar")}</div>` : "";
  const secoes = [
    passo || anot ? "" : secaoRecolhivel(sid("quando"), "Quando", fxCorpoQuando(it, E), fxTemQuando(E, it), "fquando"),
    secaoRecolhivel(sid("onde"), anot ? "Pasta" : "Onde e quanto", fxCorpoOnde(E), fxTemOnde(E), anot ? "ondeguardar" : "fonde"),
    passo || origem || anot ? "" : secaoRecolhivel(sid("passos"), `Passos <span class="conta" id="e-passos-conta">${esc(contagemDeSubtarefas(it))}</span>`,
      blocoPassos(it, { ordenando: E.ordenando, rascunho: E.passoNovo }), subtarefasDe(it).length > 0, "subtarefas"),
    anot ? "" : secaoRecolhivel(sid("ligacoes"), "Ligações", fxCorpoLigacoes(it, E), fxTemLigacoes(E, it), "fligacoes"),
    secaoRecolhivel(sid("anexos"), `Fotos e anexos${n ? ` <span class="conta">${n}</span>` : ""}`, `<div id="e-anexos">${fxBlocoAnexos(E)}</div>${anexar}`, n > 0, "anexos"),
    secaoRecolhivel(sid("hist"), "Histórico", `<div id="e-hist">${fxCorpoHistorico(it, E.hist)}</div>`, false, "historico"),
  ].join("");
  const concluir = origem || anot ? "" : `<button type="button" class="bt" data-acao="concluir" data-id="${id}" data-para="${feita ? "aberta" : "feita"}" data-fecha="1">${feita ? "Reabrir" : "Concluir"}</button>`;
  return cabecalhoFolha(FX_NOMES[L] || "Tarefa", "ficha") + `<div class="ficha-corpo">${topo}${secoes}${E.perguntaSerie ? fxPerguntaSerie(it.id) : ""}</div>` +
    `<div class="rodape entre"><button type="button" class="bt-icone" data-acao="ficha-mais" data-id="${id}" aria-label="Mais opções">${ICO.opcoes}</button>` +
    `<span class="lado">${concluir}<button type="button" class="bt forte" data-acao="salvar-item" data-id="${id}">Salvar</button></span></div>`;
}

/* ---------- Repetir: a pergunta ao mudar uma ocorrencia (as regras moram em recorrencia.js) ---------- */
/* De onde o campo comeca (o dia da semana e o dia do mes): numa ocorrencia, o dia planejado dela; senao, a
   data-ancora do que esta na tela (lembrete, dia, prazo, hoje). */
function fxAncora(E, it) {
  if (serieDoItem(it) && ehDataISO(it.serie.data)) return it.serie.data;
  return ancoraDe({ quando: E.quando, dia: E.dia, prazo: fxPrazo(E) });
}
/* A regra escolhida: { regra } (null = Nao) ou { erro }. undefined = a ficha nao tem o campo. */
function fxLerRepetir(E) {
  if (!E.rep) return undefined;
  if (!E.rep.tipo) return { regra: null };
  const regra = fxRegraDoRep(E.rep);
  return regra ? { regra } : { regra: null, erro: E.rep.tipo === "semana" ? "Escolha pelo menos um dia da semana." : "Escolha o dia do mês, de 1 a 31." };
}
/* Os campos do modelo que ele mudou na tela (os que perguntam). Datas, lista e alarme nunca perguntam. */
function fxConteudoMudado(E) {
  const A = E.ab, m = [];
  if ((fxTitulo(E) || A.titulo) !== A.titulo) m.push("titulo");
  if (E.nota.trim() !== A.nota.trim()) m.push("nota");
  if (E.rota !== A.rota) m.push("rota");
  if (E.sub !== A.sub) m.push("sub");
  if (E.milhas !== A.milhas) m.push("milhas");
  if ((Number(E.minutos) || null) !== (Number(A.minutos) || null)) m.push("minutos");
  if (E.ctxs && !mesmosLugares(E.ctxs, A.ctxs)) m.push("lugares");
  if (E.quem.trim() !== A.quem.trim()) m.push("quem");
  return m;
}
function fxPerguntaSerie(id) {
  const op = (v, titulo, sub) => `<button type="button" class="escolha" data-acao="serie-salvar" data-id="${esc(id)}" data-v="${v}">${ICO.check}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  return `<div id="e-serie-pergunta" class="cartao serie-pergunta"><div class="rotulo-linha"><p class="pergunta">Mudar só esta ou esta e as próximas?</p>${ajuda("repetir")}</div>
    <div class="escolhas">${op("esta", "Só esta", "As outras repetições ficam como estão.")}${op("proximas", "Esta e as próximas", "Vale também para as que vêm depois desta e para as que ainda vão nascer.")}</div></div>`;
}
/* O que a ficha muda na repeticao antes de gravar o item. Devolve o que fazer depois de grava-lo (ou null). */
function fxRepeticaoAoSalvar(it, { rep, repMudou, serie, conteudo, resposta }) {
  if (serie && repMudou) return mudarRegraDaOcorrencia(it, serie, rep.regra, conteudo);
  if (!serie && repMudou && rep.regra && ["proximas", "aguardando"].includes(it.lista)) return criarSerieDoItem(it, rep.regra);
  if (serie && resposta === "proximas" && conteudo.length) return () => aplicarNasProximas(it, conteudo);
  return null;
}

/* ---------- salvar: so o que a tela mudou, no item vivo ---------- */
/* Devolve true se gravou (e a ficha fechou). extra.lista vale no lugar do campo Lista; extra.serie e a resposta a
   "Mudar só esta ou esta e as próximas?" ("esta" ou "proximas"): sem ela, a ocorrencia que mudou de conteudo pergunta
   e nada se grava. */
async function salvarItem(id, extra = {}) {
  const f = fxFichaDe(id), it = acharItem(id);
  if (!f) return false;
  if (!it) { fxFecharFicha(id); brinde("Este item não existe mais."); return false; }
  const E = f.E, A = E.ab;
  if (f === folhaAtual) fxGuardar(E);
  /* a repeticao e lida antes de mexer no item: uma recusa ou a pergunta nao deixam nada pela metade */
  const rep = fxLerRepetir(E);
  if (rep && rep.erro) { brinde(rep.erro); return false; }
  const serie = serieDoItem(it), repMudou = !!rep && !mesmaRegra(rep.regra, fxRegraDoRep(A.rep));
  const conteudo = serie ? fxConteudoMudado(E) : [];
  if (serie && !repMudou && conteudo.length && !extra.serie) {
    E.forcar = { lista: extra.lista };
    E.perguntaSerie = true;
    botoesMudaram();
    if (f === folhaAtual) {
      redesenharFolha("#nenhum");
      const el = document.getElementById("e-serie-pergunta");
      if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    }
    return false;
  }
  const antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null }, lista = extra.lista || E.lista;
  let aviso = "";
  const titulo = fxTitulo(E);
  if (titulo && titulo !== A.titulo) it.titulo = titulo;
  if (E.nota.trim() !== A.nota.trim()) it.nota = E.nota.trim();
  if (E.ctxs && !mesmosLugares(E.ctxs, A.ctxs)) porLugares(it, E.ctxs);  // o id de um local apagado fica, se ele nao mexeu
  if ((Number(E.minutos) || null) !== (Number(A.minutos) || null)) it.minutos = Math.min(600, Math.max(1, Math.round(Number(E.minutos)))) || null;
  if (E.quem.trim() !== A.quem.trim()) it.quem = E.quem.trim();
  if (f === folhaAtual) iaGravarDaFicha(it, A.ia);
  /* fotos e anexos: so os que ele tirou saem; os que chegaram por outro aparelho ficam */
  const fotosTiradas = A.fotos.filter(x => !E.fotos.includes(x)), anexosTirados = A.anexos.filter(a => !E.anexos.some(b => b.caminho === a.caminho)).map(a => a.caminho);
  if (fotosTiradas.length) it.fotos = (it.fotos || []).filter(x => !fotosTiradas.includes(x));
  if (anexosTirados.length) it.anexos = (it.anexos || []).filter(a => !a || !anexosTirados.includes(a.caminho));
  if (lista !== A.lista) it.lista = lista;
  if (A.lista !== "passo" && A.lista !== "referencia") {  // o passo e a anotacao nao tem datas
    if (E.sapo !== A.sapo) it.sapo = E.sapo;
    const base = E.abertaEm, quando = E.quando;  // o dia em que a ficha abriu: salvar depois da meia-noite nao troca o bloco
    const bFut = !!E.bloco && E.blocoEm > base, bFutura = bFut && !quando;  // com horario, o horario manda
    let dia = E.dia;
    if (quando && E.diaDoBloco && dia === E.diaDoBloco) dia = A.dia;  // o dia que o bloco pos no campo nao vale sem o bloco
    if (E.hoje !== A.hoje) it.hoje = E.hoje ? diaISO() : null;
    if (dia !== A.dia) it.dia = dia || null;
    /* um hoje futuro (posto por um bloco de outro dia) e a face escondida do Fazer no dia: acompanha o campo, ou some */
    const blocoMudou = E.bloco !== A.bloco || E.blocoEm !== A.blocoEm;
    if (!(bFutura && blocoMudou) && it.hoje && it.hoje > base && (dia !== A.dia || (!E.bloco && A.bloco))) {
      it.hoje = dia && dia > base ? dia : null;
      if (it.bloco && it.bloco.dia !== (it.hoje || it.dia)) it.bloco = null;
    }
    if (it.sapo && !it.hoje) it.hoje = diaISO();
    if (bFut) {  // bloco de outro dia: manda sobre a estrela e o dia
      if (bFutura && blocoMudou) Object.assign(it, { bloco: { dia: E.blocoEm, id: E.bloco }, hoje: E.blocoEm, dia: E.blocoEm });
    } else {
      const bloco = E.hoje ? E.bloco : "";  // sem a estrela nao ha bloco de hoje
      if (bloco !== A.bloco || (bloco && E.blocoEm !== A.blocoEm)) it.bloco = bloco ? { dia: base, id: bloco } : null;
    }
    if (quando.slice(0, 16) !== A.quando) it.quando = quando || null;
    if (it.quando && it.bloco) it.bloco = null;  // o horario manda; guardado junto, o bloco velho voltaria quando o horario saisse
    if (!fxMesmoAlarme(E.alarme, A.alarme)) it.alarme = E.alarme;
    const prazo = fxPrazo(E);  // hora sem data nao guarda nada
    if (prazo !== fxPrazo(A)) it.prazo = prazo || null;
  }
  if (E.rota !== A.rota) it.rota = E.rota || null;
  if (E.sub !== A.sub) it.sub = E.sub || null;
  if (E.milhas !== A.milhas) it.milhas = E.milhas;
  if (A.lista !== "origem" && A.lista !== "referencia" && (E.plano !== A.plano || E.escala !== A.escala)) {
    const p = PV.planos.get(E.plano);
    Object.assign(it, { plano: E.plano, escala: p ? escalaValida(p, E.escala) : null });
  }
  if (antes.lista === "origem" && it.lista !== "origem") delete it.antes;  // ele devolveu para uma lista
  if (it.lista === "passo" && !it.plano) { it.lista = "proximas"; aviso = "Sem plano, o passo virou próxima ação."; }
  if (it.lista === "passo") {  // passo nunca tem data, nem a que estava numa ficha velha
    if (antes.lista !== "passo") aviso = "Voltou a ser passo do plano, sem datas.";
    voltarAPasso(it);
  }
  if (it.lista !== antes.lista || it.plano !== antes.plano || it.escala !== antes.escala) delete it.depois;
  if (it.sapo) for (const o of PV.itens.values()) if (o.id !== it.id && o.sapo && !o.feitoEm) { o.sapo = false; Banco.item(o); }
  if (it.lista === "referencia") paraAnotacao(it);  // virou anotacao (ou ja era): nada de data, plano ou lembrete
  const depois = fxRepeticaoAoSalvar(it, { rep, repMudou, serie, conteudo, resposta: extra.serie });
  Banco.item(it);
  PV.arquivo = PV.arquivo.map(i => (i.id === it.id ? it : i)).filter(i => i.id !== it.id || !ATIVAS.includes(it.lista));
  if (depois) depois();
  fxFecharFicha(id);
  if (aviso) brinde(aviso);
  return true;
}
/* Fecha a ficha deste item e o que estiver em cima dela. */
function fxFecharFicha(id) {
  const f = fxFichaDe(id);
  while (f && folhaAtual && pilhaDeFolhas.includes(f)) fecharFolha();
}

/* ---------- concluir, estrela, sapo ---------- */
/* De onde o toque veio, para o confete sair dali. */
function fxOnde(bt) {
  const r = bt && typeof bt.getBoundingClientRect === "function" ? bt.getBoundingClientRect() : null;
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : {};
}
/* Depois de gravar a conclusao: um brinde so (com Desfazer), a celebracao do nivel e a sequencia de dias.
   A ultima de hoje (so se ela era de hoje) pousa o dia. */
function fxDepoisDeConcluir(it, { eraDeHoje, desfazer, x, y, texto }) {
  const hoje = diaISO(), milhas = milhasDe(it), ultima = !!eraDeHoje && ultimaDoDia(PV.itens.values(), hoje);
  const seqAntes = (PV.cfg || {}).sequencia || null, seq = atualizarSequencia(PV.cfg, hoje), mudouSeq = JSON.stringify(seq) !== JSON.stringify(seqAntes);
  brinde(`${texto || "Feito"} · +${milhas} milhas`, () => {
    desfazer();
    if (mudouSeq && !milhasDoDia(PV.itens.values(), hoje)) Banco.cfg({ sequencia: seqAntes });
  });
  celebrar(ultima ? NIVEIS.dia : NIVEIS.tarefa, { x, y, texto: ultima ? "Dia pousado" : `+${milhas} milhas` });
  if (ultima && typeof pousarAviao === "function") pousarAviao();
  if (mudouSeq) Banco.cfg({ sequencia: seq });
}
/* Concluir ou reabrir. para ("feita" ou "aberta"): o que o botao dizia; se a tarefa ja ficou assim em outro aparelho,
   nada muda. fecha: o Concluir da ficha, que grava antes o que ele escreveu e fecha a ficha.
   Toque duplo: toda conclusao arma a trava (botoesMudaram) e toda entrada a respeita. Sem ela, o segundo toque reabria
   a tarefa (a caixa da lista nao manda data-para) ou, com a lista ja reordenada, concluia a de baixo. */
async function tocouEmConcluir(d, bt) {
  const id = d && d.id;
  if (!id || toqueRepetido()) return;
  if (d.fecha && fxFichaDe(id) && !(await salvarItem(id))) return;
  const it = acharItem(id);
  if (!it) return;
  if (d.para && (d.para === "feita") === !!it.feitoEm) { brinde(it.feitoEm ? "Já estava concluída." : "Já estava aberta."); return; }
  if (it.feitoEm) {
    it.feitoEm = null;
    Banco.item(it);
  } else {
    const eraDeHoje = ehDeHoje(it);
    it.feitoEm = agora();
    Banco.item(it);
    fxDepoisDeConcluir(it, Object.assign({ eraDeHoje, desfazer: () => { const x = acharItem(id) || it; x.feitoEm = null; Banco.item(x); } }, fxOnde(bt)));
  }
  botoesMudaram();  // a linha muda de lugar (as feitas vao para o fim): o eco do toque nao vale
  desenhar();
  if (folhaAtual && folhaAtual.viva) redesenharFolha("#nenhum");
}
/* Estrela: poe em hoje ou tira. Um dia marcado que ainda nao chegou nunca se perde. */
function alternarHoje(id) {
  const it = acharItem(id);
  if (!it) return;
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
  const it = acharItem(id);
  if (!it) return;
  for (const o of PV.itens.values()) if (o.sapo && o.id !== it.id) { o.sapo = false; Banco.item(o); }
  it.sapo = !it.sapo;
  if (it.sapo) porEmHoje(it);
  Banco.item(it);
}

/* ---------- lixo e excluir da serie ---------- */
function fxMandarParaOLixo(id) {
  const it = acharItem(id);
  if (!it) return;
  const antes = it.lista;
  it.lista = "lixo";
  Banco.item(it);
  brinde("Foi para o lixo.", () => { const x = acharItem(id) || it; x.lista = antes; Banco.item(x); });
}
/* O Lixo da ficha: na lixeira, apaga de vez; numa ocorrencia, pergunta o que excluir; o resto vai direto para o lixo. */
function fxLixo(id) {
  const it = acharItem(id);
  if (!it) return;
  if (it.lista === "lixo") { Banco.apagarItem(it.id); fxFecharFicha(id); desenhar(); return brinde("Apagado de vez."); }
  if (serieDoItem(it)) return fxAbrirExcluirSerie(id);
  fxFecharFicha(id);
  fxMandarParaOLixo(id);
  desenhar();
}
/* Por cima da ficha: Cancelar (ou fechar) volta para ela; uma escolha fecha as duas. */
function fxAbrirExcluirSerie(id) {
  botoesMudaram();  // a folha aparece onde estava o Lixo: o segundo toque do mesmo dedo nao escolhe nada
  const op = (v, titulo, sub) => `<button type="button" class="escolha" data-acao="serie-excluir" data-id="${esc(id)}" data-v="${v}">${ICO.lixo}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  abrirFolha({ XS: { id }, classe: "pequena", desenhar() {
    const it = acharItem(id), s = it && serieDoItem(it);
    return cabecalhoFolha("Excluir uma ação que se repete", "repetir") + `<p class="pergunta">${esc(it ? it.titulo : "")}${s ? ` <span class="etq">${esc(textoDaRegra(s.regra))}</span>` : ""}</p>
      <div class="escolhas">${op("esta", "Só esta", "As outras continuam.")}${op("proximas", "Esta e as próximas", "A repetição para antes desta; as anteriores continuam.")}${
        op("todas", "Todas", "A repetição acaba. As já concluídas ficam em Concluídos.")}</div>` +
      rodape('<button type="button" class="bt" data-acao="fechar-folha">Cancelar</button>');
  } });
}
/* Só esta: so ela vai para o lixo. Esta e as próximas: ela e as abertas depois dela (pelo dia planejado), e a serie
   acaba no dia anterior. Todas: as abertas vao para o lixo e a serie e apagada; as concluidas ficam. O Desfazer
   devolve todas as que sairam e a serie como estava. */
function fxExcluirDaSerie(id, modo) {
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
  if (folhaAtual && folhaAtual.XS) fecharFolha();
  fxFecharFicha(id);
  desenhar();
  brinde("Foi para o lixo.", () => {
    for (const [o, lista] of sairam) { const x = acharItem(o.id) || o; x.lista = lista; Banco.item(x); }
    if (s && modo === "proximas") Banco.cfg({ [chave]: antes });
    if (s && modo === "todas") Banco.cfg({ [chave]: antes, [avanco]: avancoAntes });
  });
}

/* ---------- o ⋯ da ficha ---------- */
const fxPodeVirarPlano = it => !!it && !it.feitoEm && (ATIVAS.includes(it.lista) || it.lista === "passo") && it.lista !== "referencia" &&
  (typeof virarPlano === "function" || typeof abrirAssistente === "function");
/* O plano em voo que nasceu deste item (do 3.0): no lugar de Virar plano, o ⋯ o abre. O item pode estar guardado no
   plano (origem) ou ter ficado na lista dele (espera alguem, data no futuro, anotacao). Rascunho continua em Virar plano. */
const fxPlanoQueNasceuDe = id => [...PV.planos.values()].find(p => p.estado === "em_voo" && p.origem === id) || null;
function fxAbrirMais(id) {
  if (!acharItem(id)) return;
  botoesMudaram();
  abrirFolha({ menuDe: id, classe: "pequena", desenhar: () => fxDesenharMais(id) });
}
function fxDesenharMais(id) {
  const it = acharItem(id), cab = cabecalhoFolha("Mais opções", "maisficha");
  if (!it) return cab + vazio("Não está mais aqui", "Este item foi apagado em outro aparelho.");
  const L = it.lista, i = esc(id), op = (acao, ico, titulo, sub, perigo) =>
    `<button type="button" class="escolha${perigo ? " perigo" : ""}" data-acao="${acao}" data-id="${i}">${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  const ops = [], voo = fxPlanoQueNasceuDe(id);
  if ((L === "passo" && !it.feitoEm) || L === "referencia") ops.push(op("ficha-virar-tarefa", ICO.acoes, "Virar tarefa", L === "passo" ? "Entra nas suas listas, ligada ao plano" : "Vai para Próximas ações, na mesma pasta"));
  if (voo) ops.push(op("ficha-abrir-plano", ICO.planos, "Abrir o plano de voo", `Nasceu daqui: ${esc(String(voo.destino || "").slice(0, 40))}`));
  else if (fxPodeVirarPlano(it)) ops.push(op("virar-plano", ICO.planos, "Virar plano", "Tem vários passos: abre o assistente"));
  if (ATIVAS.includes(L) && L !== "referencia") ops.push(op("virar-anotacao", ICO.arquivo, "Virar anotação", "Material de consulta, sem data"));
  if (typeof procVirar === "function" && L !== "referencia" && L !== "lixo") ops.push(op("virar-processo", ICO.processo, "Virar processo", "Juntar a um caso que você acompanha"));
  if (L === "lixo" || L === "feito") ops.push(op("restaurar", ICO.voltar, "Restaurar", "Volta para Próximas ações"));
  ops.push(op("lixo-ficha", ICO.lixo, L === "lixo" ? "Apagar de vez" : "Lixo", L === "lixo" ? "Não dá para desfazer" : "Dá para desfazer no aviso", true));
  return cab + `<p class="pergunta">${esc(it.titulo)}</p><div class="escolhas">${ops.join("")}</div>`;
}
/* As escolhas do ⋯ fecham o menu antes: a ficha volta para cima, com o que ele escreveu. */
function fxSairDoMenu(id) { if (folhaAtual && folhaAtual.menuDe === id) fecharFolha(); }

registrarAcoes({
  concluir: tocouEmConcluir,
  hoje(d) {
    alternarHoje(d.id);
    desenhar();
    if (folhaAtual && folhaAtual.viva) redesenharFolha("#nenhum");
  },
  editar(d) { if (d && d.id) abrirEdicao(d.id); },
  "salvar-item"(d) { if (!toqueRepetido()) salvarItem(d.id); },
  "ficha-mais"(d) { if (!toqueRepetido()) fxAbrirMais(d.id); },  // abrir a folha por cima guarda o que esta escrito
  /* Quando */
  "ficha-hoje"() { fxMexer(E => fxMudouHoje(E, !E.hoje)); },
  "ficha-bloco-dia"(d) { fxMexer(E => fxEscolherDiaDoBloco(E, d.v)); },
  /* Escolher um bloco de hoje poe a estrela; um bloco de outro dia tira a estrela e o dia dele ja esta em Fazer no dia (a
     fileira de dia o pos, fxEscolherDiaDoBloco). Qualquer hora so tira o bloco: o dia que a fileira mostra continua. */
  "ficha-bloco"(d) {
    fxMexer(E => {
      E.bloco = d.v || ""; E.blocoEm = E.bloco ? E.blocoDia : "";
      const futuro = !!E.bloco && E.blocoEm > diaISO();
      if (!futuro) fxDesfazerDiaDoBloco(E);
      if (E.bloco) { E.hoje = !futuro; if (futuro && E.dia !== E.blocoEm) fxPoeDia(E, E.blocoEm, E.blocoEm); }
    });
  },
  /* Nao, Todo dia, Toda semana ou Todo mes: a semana comeca no dia da semana da ancora, o mes no dia dela */
  "ficha-repetir"(d) {
    fxMexer((E, f) => {
      if (!E.rep) return false;
      const ancora = () => fxAncora(E, acharItem(f.id) || {});
      E.rep.tipo = ["dia", "semana", "mes"].includes(d.v) ? d.v : "";
      if (E.rep.tipo === "semana" && !E.rep.dias.length) E.rep.dias = [diaDaSemana(ancora())];
      if (E.rep.tipo === "mes" && !E.rep.diaDoMes) E.rep.diaDoMes = Number(ancora().slice(8, 10));
      botoesMudaram();
    });
  },
  "ficha-repetir-dia"(d) {
    const n = Number(d.v);
    if (!(n >= 0 && n <= 6)) return;
    fxMexer(E => {
      if (!E.rep) return false;
      E.rep.dias = E.rep.dias.includes(n) ? E.rep.dias.filter(x => x !== n) : E.rep.dias.concat(n).sort((a, b) => a - b);
    });
  },
  /* a resposta a pergunta da serie; a lista que quem salvou pediu (Virar anotacao, por exemplo) continua valendo */
  "serie-salvar"(d) {
    if (toqueRepetido()) return;
    const f = fxFichaDe(d.id), antes = (f && f.E.forcar) || {};
    if (f) f.E.perguntaSerie = false;
    salvarItem(d.id, Object.assign({}, antes.lista ? { lista: antes.lista } : {}, { serie: d.v === "proximas" ? "proximas" : "esta" }));
  },
  "serie-excluir"(d) { fxExcluirDaSerie(d.id, d.v); },
  /* Onde e quanto */
  "ficha-ctx"(d) { if (d.v) fxMexer(E => { if (!E.ctxs) return false; E.ctxs = alternarLugar(E.ctxs, d.v); }); },
  "ficha-milhas"(d) { fxMexer(E => { E.milhas = E.milhas === Number(d.v) ? null : fxMilhas(d.v); }); },
  "ficha-rota"(d) { fxMexer(E => { const v = rotaPorId(d.v) ? d.v : ""; if (E.rota !== v) { E.rota = v; E.sub = ""; } E.novaSub = false; }); },
  "ficha-sub"(d) {
    if (d.v === "__nova") return fxMexer(E => { E.novaSub = true; }, "#e-sub-nome");
    fxMexer(E => { E.sub = d.v || ""; E.novaSub = false; });
  },
  "ficha-sub-nova"() {
    if (toqueRepetido()) return;
    fxMexer(E => {
      const rota = rotaPorId(E.rota), nome = String(E.subNome || "").trim();
      if (!rota) return false;
      if (!nome) { brinde("Escreva o nome da subcategoria."); return false; }
      const subs = rota.subs.slice(), ja = subs.find(s => semAcento(s.nome) === semAcento(nome)), id = ja ? ja.id : novoId();
      if (!ja) { subs.push({ id, nome }); Banco.cfg({ ["rota." + rota.id]: { nome: rota.nome, peso: rota.peso, ordem: rota.ordem, subs } }); }
      Object.assign(E, { sub: id, novaSub: false, subNome: "" });
      botoesMudaram();
    });
  },
  "ficha-sapo"() { fxMexer(E => { E.sapo = !E.sapo; }); },
  /* Passos */
  "sub-add"(d) { if (!toqueRepetido()) fxAdicionarPasso(d.id || (folhaAtual && folhaAtual.id)); },
  "sub-marcar"(d, bt) { if (!toqueRepetido()) fxMarcarPasso(d.id, d.sub, !!d.feito, bt); },
  "sub-editar"(d) { if (!toqueRepetido()) abrirPasso(d.id, d.sub); },
  "sub-tirar"(d) {
    if (toqueRepetido()) return;
    const vivo = acharItem(d.id), p = vivo && fxPassoDe(vivo, d.sub), k = vivo ? subtarefasDe(vivo).findIndex(x => x.id === d.sub) : -1;
    fxMexerNosPassos(d.id, it => (fxPassoDe(it, d.sub) ? { subtarefas: tirarSubtarefa(it, d.sub) } : null));
    if (p && passoTemDetalhes(p)) brinde("Passo tirado, com os detalhes dele.", () => {  // devolve no mesmo lugar, se ainda nao voltou
      fxMexerNosPassos(d.id, it => {
        if (fxPassoDe(it, p.id)) return null;
        const l = subtarefasDe(it).map(copia);
        l.splice(Math.min(k, l.length), 0, copia(p));
        return { subtarefas: l };
      });
    });
  },
  "sub-mover"(d) {
    if (toqueRepetido()) return;
    fxMexerNosPassos(d.id, it => {
      const nova = moverSubtarefa(it, d.sub, Number(d.dir));
      return nova.map(p => p.id).join() === subtarefasDe(it).map(p => p.id).join() ? null : { subtarefas: nova };
    });
  },
  "passos-ordem"(d) {
    const f = fxAberta();
    if (!f || f.id !== d.id) return;
    f.E.ordenando = !f.E.ordenando;
    botoesMudaram();
    fxRedesenharPassos(d.id);
  },
  "passo-salvar"() {
    const f = fxPassoAberto();
    if (!f || toqueRepetido()) return;
    const lido = fxLerPasso(f);
    if (!lido.texto) return brinde("O passo precisa de um texto.");
    const sumiu = !fxPassoDe(acharItem(f.PS.item) || {}, f.PS.sub);
    botoesMudaram();
    fxMexerNosPassos(f.PS.item, it => { const p = fxPassoDe(it, f.PS.sub); return p && fxPassoMudou(p, lido) ? { subtarefas: editarSubtarefa(it, f.PS.sub, lido) } : null; });
    fecharFolha();
    if (sumiu) brinde("Este passo não existe mais.");
  },
  /* Feito/Desfazer: grava o que ele escreveu junto; o ultimo conclui a tarefa, com Desfazer */
  "passo-feito"(d, bt) {
    const f = fxPassoAberto();
    if (!f || toqueRepetido()) return;
    const lido = fxLerPasso(f), { item, sub } = f.PS, feito = !!d.feito;
    if (!lido.texto) return brinde("O passo precisa de um texto.");
    if (!fxPassoDe(acharItem(item) || {}, sub)) { fecharFolha(); return brinde("Este passo não existe mais."); }
    botoesMudaram();
    fxMexerNosPassos(item, it => { const p = fxPassoDe(it, sub); return p && fxPassoMudou(p, lido) ? { subtarefas: editarSubtarefa(it, sub, lido) } : null; });
    fecharFolha();
    fxMarcarPasso(item, sub, feito, bt);
  },
  /* Apagar: com detalhes ou fotos (ou o que ele digitou e nao salvou), pede confirmacao na propria folha */
  "passo-apagar"() {
    const f = fxPassoAberto();
    if (!f || toqueRepetido()) return;
    const { item, sub } = f.PS, it = acharItem(item), p = it && fxPassoDe(it, sub), lido = fxLerPasso(f);
    if (p && !f.PS.confirmar && (passoTemDetalhes(p) || lido.nota)) { f.PS.confirmar = true; botoesMudaram(); return redesenharFolha(); }
    fxMexerNosPassos(item, i => (fxPassoDe(i, sub) ? { subtarefas: tirarSubtarefa(i, sub) } : null));
    fecharFolha();
  },
  "passo-apagar-nao"() { const f = fxPassoAberto(); if (!f) return; f.PS.confirmar = false; botoesMudaram(); redesenharFolha(); },
  "passo-anexar"() { const f = fxPassoAberto(); if (f) { const { item, sub } = f.PS; escolherArquivos(a => fxAnexarNoPasso(item, sub, a)); } },
  "tirar-foto-passo"(d) {
    const f = fxPassoAberto();
    if (!f || toqueRepetido()) return;  // o segundo toque tiraria a foto que andou para o lugar
    const vivo = acharItem(f.PS.item), p = vivo && fxPassoDe(vivo, f.PS.sub), foto = p && fotosDoPasso(p)[Number(d.k)];
    if (!foto) return;
    fxMexerNosPassos(f.PS.item, it => { const q = fxPassoDe(it, f.PS.sub); return q ? { subtarefas: fotosDaSubtarefa(it, f.PS.sub, fotosDoPasso(q).filter(x => x !== foto)) } : null; });
    f.guardar();
    redesenharFolha("#nenhum");
  },
  /* Fotos e anexos */
  "ficha-anexar"(d) { const id = d.id; if (Cap.fotos) escolherArquivos(a => fxAnexar(id, a)); },
  "ficha-tirar"(d) {
    if (toqueRepetido()) return;  // o segundo toque tiraria o anexo que andou para o lugar
    fxMexer(E => {
      const k = Number(d.k);
      if (k < E.fotos.length) E.fotos.splice(k, 1); else E.anexos.splice(k - E.fotos.length, 1);
    });
    botoesMudaram();
  },
  /* Historico: busca as linhas do item; a resposta so desenha se a ficha ainda e a mesma */
  async "ficha-hist"(d) {
    const f = fxFichaDe(d.id), H = f && f.E.hist;
    if (!H || H.estado === "carregando") return;
    Object.assign(H, { estado: "carregando", linhas: [] });
    fxMostrarHistorico(f);
    let linhas = null;
    try { linhas = typeof Banco.historico === "function" ? await Banco.historico({ tabela: "itens", alvo: d.id, limite: 50 }) : null; } catch (e) { linhas = null; }
    if (f.E.hist !== H) return;
    H.linhas = Array.isArray(linhas) ? linhas : [];
    H.estado = Array.isArray(linhas) ? "ok" : "sem";
    fxMostrarHistorico(f);
  },
  /* o ⋯ */
  async "virar-anotacao"(d) {
    fxSairDoMenu(d.id);
    if (await salvarItem(d.id, { lista: "referencia" })) { desenhar(); brinde("Virou anotação."); }
  },
  async "virar-plano"(d) {
    fxSairDoMenu(d.id);
    const it = acharItem(d.id);
    if (!fxPodeVirarPlano(it) || !(await salvarItem(d.id))) return;
    if (typeof virarPlano === "function") virarPlano(d.id);
    else abrirAssistente({ destino: it.titulo, deItem: d.id });
  },
  async "virar-processo"(d) {
    fxSairDoMenu(d.id);
    if (typeof procVirar === "function" && (await salvarItem(d.id))) procVirar(d.id);
  },
  /* o ⋯ do item de onde um plano em voo nasceu: salva o que ele mudou na ficha e abre a tela do plano */
  async "ficha-abrir-plano"(d) {
    fxSairDoMenu(d.id);
    const p = fxPlanoQueNasceuDe(d.id);
    if (!p || typeof abrirPlano !== "function") return;
    if (await salvarItem(d.id)) abrirPlano(p.id);
  },
  /* Ligacoes: salva o que ele mudou na ficha e abre a tela do processo (telas-processos.js) */
  async "ficha-abrir-processo"(d) {
    const it = acharItem(d.id), processo = it && it.processo;
    if (!processo || toqueRepetido() || typeof abrirProcesso !== "function") return;
    if (await salvarItem(d.id)) abrirProcesso(processo);
  },
  /* o passo abre a folha Virar tarefa; a anotacao vai para Proximas acoes (anotacoes.js) */
  async "ficha-virar-tarefa"(d) {
    fxSairDoMenu(d.id);
    const it = acharItem(d.id);
    if (!it) return;
    if (it.lista === "referencia") return ACOES_ANOTACOES["anot-virar-tarefa"](d);
    if (!(await salvarItem(d.id))) return;
    const x = acharItem(d.id);
    if (x && x.lista === "passo" && typeof abrirVirarTarefa === "function") abrirVirarTarefa(d.id);
  },
  "lixo-ficha"(d) { if (toqueRepetido()) return; fxSairDoMenu(d.id); fxLixo(d.id); },
  /* do ⋯ da ficha e da linha de Concluidos e Lixo (telas-memoria.js): a linha some, e o eco do toque cairia na de baixo */
  restaurar(d) {
    const it = acharItem(d.id);
    if (!it || toqueRepetido()) return;
    botoesMudaram();
    fxSairDoMenu(d.id);
    fxFecharFicha(d.id);
    Object.assign(it, { lista: "proximas", feitoEm: null });
    Banco.item(it);
    PV.arquivo = PV.arquivo.filter(i => i.id !== it.id);
    desenhar();
    brinde("Voltou para as próximas ações.");
  },
});
registrarForms({
  /* Enter no campo do proximo passo (ficha e Dividir): cria o passo e o campo continua pronto */
  "passo-novo"() { fxAdicionarPasso(folhaAtual && folhaAtual.id); return "folha"; },
  "ficha-sub-nova"() { ACOES["ficha-sub-nova"]({}); return "folha"; },
  /* Enter no texto do passo salva */
  "passo-form"() { ACOES["passo-salvar"]({}); return "folha"; },
});

/* Mexeu no dia, no lembrete ou no Outro dia do bloco: a folha acompanha (a estrela, o bloco, o tipo de aviso), sem
   refazer o campo em que ele digita (fxRefazerQuando). */
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("change", ev => {
    const el = ev.target, f = fxAberta();
    if (!f || !el || !/^e-(dia|quando|bloco-dia)$/.test(el.id || "")) return;
    fxGuardar(f.E);
    fxRefazerQuando(f, el.id);
  });
  /* o campo do dia perdeu o foco: a proxima mudanca nele comeca de onde as coisas estao agora */
  document.addEventListener("focusout", ev => { const el = ev.target, f = fxAberta(); if (f && el && /^e-(bloco-)?dia$/.test(el.id || "")) f.E.antesDoDia = null; });
}
