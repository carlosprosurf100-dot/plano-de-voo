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
  fonde: ["Onde e quanto", "Onde dá para fazer (vários lugares), quantos minutos leva, quantas milhas vale (100, 250 ou 500), a rota e a subcategoria, se é o sapo do dia e se é rotina."],
  rotinamarca: ["Rotina", "Marca esta tarefa como rotina: no Hoje, ela vai para o bloco Rotina, no fim, em vez de Planos de voo ou Tarefas avulsas. O que se repete já vem marcado; desmarque se não quiser. Numa repetição, você escolhe se a mudança vale só para esta ou também para as próximas."],
  fligacoes: ["Ligações", "A que plano de voo e escala a tarefa pertence, o processo que ela acompanha, o agente de IA que a faz e de quem você está esperando algo. No alto fica a lista do que está ligado a ela (o plano, a escala, a tarefa-mãe, os passos e o processo): toque num deles para abrir."],
  avisarantes: ["Avisar antes", "Avisos alguns dias antes da data (lembrete, dia ou prazo). Tocam como o lembrete e aparecem no Hoje. Nunca concluem, movem nem mudam a data da tarefa."],
  maisficha: ["Mais opções", "Virar tarefa, no passo de um plano ou no item de uma lista, leva para Próximas ações. Virar plano abre o assistente com esta tarefa como destino; se um plano em voo já nasceu dela, Abrir o plano de voo leva até ele. Virar anotação guarda como material de consulta, sem data. Virar processo junta a um caso que você acompanha. Lixo manda para o lixo, com Desfazer; na lixeira, apaga de vez."],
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
    hoje: !!(it.hoje && it.hoje <= hoje), hojeDe: it.hoje && it.hoje < hoje ? it.hoje : "", sapo: !!it.sapo, rotina: ehRotina(it), dia: it.dia || "", quando: fxQuandoNoCampo(it.quando), alarme: fxAlarmeInicial(it),
    prazo: prazo.slice(0, 10), prazoHora: prazo.slice(11, 16), minutos: it.minutos ? String(it.minutos) : "", quem: String(it.quem || ""),
    plano: it.plano || null, escala: p ? escalaValida(p, it.escala) : null,
    rota: it.rota || "", sub: it.sub || "", milhas: fxMilhas(it.milhas),
    ctxs: it.lista === "referencia" || !locais().length ? null : lugaresVivos(it),  // null = a ficha nao tem o campo
    bloco: bloco ? bloco.id : "", blocoEm: bloco ? bloco.dia : "",
    rep: ["proximas", "aguardando"].includes(it.lista) ? fxRepDaRegra(serie && serie.regra) : null,  // null = sem o campo Repetir
    fotos: (it.fotos || []).filter(Boolean), anexos: copia((it.anexos || []).filter(a => a && a.caminho)),
    ia: ia ? { agente: ia.agente || "", link: ia.link || "", pedido: ia.pedido || "" } : null,
    avisar: normalizarAvisarAntes(it.avisarAntes),
  };
}
/* A ficha aberta deste item na pilha (a de cima, se houver mais de uma), ou null. */
const fxFichaDe = id => [...pilhaDeFolhas].reverse().find(f => f.E && f.id === id) || null;
const fxAberta = () => (folhaAtual && folhaAtual.E ? folhaAtual : null);

/* O estado de uma ficha que abre. comoFica: a tarefa como ela vai aparecer (a triagem ja escolheu lista, datas...); E.ab
   continua sendo a tarefa como ela e, e o salvar grava a diferenca. comoLista: a lista que manda no desenho. */
function fxNovoEstado(it, comoFica = it) {
  const E0 = copia(it), ab = fxTela(copia(it)), hoje = diaISO();
  const E = Object.assign(fxTela(comoFica), { E0, ab, comoLista: comoFica.lista, abertaEm: hoje, diaDoBloco: "", novaSub: false, subNome: "", ordenando: false, passoNovo: "",
    avisarOutro: false, avisarDias: "", perguntaSerie: false, forcar: null, enviando: 0, hist: { estado: "nada", linhas: [] } });
  E.blocoDia = E.blocoEm || (E.dia > hoje ? E.dia : hoje);  // o dia que o campo Bloco mostra (o do bloco, ou o Fazer no dia que nao chegou)
  E.blocoOutro = E.blocoDia !== hoje && E.blocoDia !== diaMais(agora(), 1);
  return E;
}
function abrirEdicao(id) {
  const it = acharItem(id);
  if (!it) return;
  if (folhaAtual && folhaAtual.E && folhaAtual.id === id) return redesenharFolha("#nenhum");
  const E = fxNovoEstado(it);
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
  ler("#e-sub-novo", "passoNovo"); ler("#e-sub-nome", "subNome"); ler("#e-avisar-dias", "avisarDias");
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
  if (!ATIVAS.includes(E.comoLista) || E.comoLista === "referencia") return "";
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
/* Avisar antes (antecipados.js): os atalhos e os valores ja escolhidos viram chips; abaixo, quando cada um toca, contado
   da data que esta na tela. Sem data, a linha fica desligada. */
const fxEmDias = n => `${n} ${n === 1 ? "dia" : "dias"}`;
const fxDataNaTela = E => ({ quando: E.quando, dia: E.dia, prazo: fxPrazo(E) });
function fxTrechoAvisar(E) {
  const naTela = fxDataNaTela(E), tem = !!ancoraDoAviso(naTela), desligado = tem ? "" : " disabled";
  const chips = [...new Set(AVISAR_RAPIDOS.concat(E.avisar))].sort((a, b) => a - b)
    .map(n => `<button type="button" class="pilula" data-acao="ficha-avisar" data-v="${n}" aria-pressed="${E.avisar.includes(n)}"${desligado}>${fxEmDias(n)}</button>`).join("");
  let h = `<div class="trilho" role="group" aria-label="Avisar antes">${chips}<button type="button" class="pilula" data-acao="ficha-avisar-outro" aria-expanded="${tem && !!E.avisarOutro}"${desligado}>+ outro</button></div>`;
  if (!tem) return campo("Avisar antes", h + '<p class="sub">Ponha um dia, um lembrete ou um prazo para avisar antes.</p>', "avisarantes");
  if (E.avisarOutro) h += `<form class="rapido" data-form="ficha-avisar-dias" autocomplete="off" novalidate><input type="number" id="e-avisar-dias" min="${AVISAR_ANTES.min}" max="${AVISAR_ANTES.max}" inputmode="numeric" aria-label="Quantos dias antes" enterkeyhint="done" value="${esc(E.avisarDias)}"><button type="button" class="bt" data-acao="ficha-avisar-dias">OK</button></form>`;
  /* o aviso que passou so aparece no Hoje enquanto o dia da tarefa nao chegou (avisosDoItem) */
  const passou = diaISO() < ancoraDoAviso(naTela).slice(0, 10) ? " (já passou: aparece no Hoje)" : " (já passou)";
  h += E.avisar.map(n => {
    const m = momentoDoAviso(naTela, n);
    return `<p class="sub">${fxEmDias(n)} antes: ${esc(dataDoAviso(m))}${msDoQuando(m) <= agora() ? passou : ""}</p>`;
  }).join("");
  const dica = E.rep && E.rep.tipo ? dicaDaSerie(E.avisar, fxRegraDoRep(E.rep)) : "";
  return campo("Avisar antes", h + (dica ? `<p class="sub">${esc(dica)}</p>` : ""), "avisarantes");
}
/* Poe o valor (ou, se ja esta, deixa). false = recusado, e nada muda. */
function fxPorAviso(E, n) {
  const novo = E.avisar.includes(n) ? E.avisar : E.avisar.concat(n), erro = erroDoAvisarAntes(novo);
  if (erro) { brinde(erro); return false; }
  E.avisar = normalizarAvisarAntes(novo);
  return true;
}
/* Os trechos do Quando que dependem do dia e do lembrete: cada um num envoltorio (.trecho) que fxRefazerQuando refaz. */
/* A estrela de outro dia continua valendo (marcadaParaHojeEm); a ficha diz de quando ela e (4.8.2, 18/12/2026). */
const fxEstrelaDe = d => (dataCurta(d) === "ontem" ? "marcada ontem" : `marcada em ${dataCurta(d)}`);
const fxTrechoHoje = E => `<div class="trilho" role="group" aria-label="Hoje"><button type="button" class="pilula" data-acao="ficha-hoje" aria-pressed="${E.hoje}">${ICO.estrela}Fazer hoje</button>${ajuda("hoje")}</div>` +
  (E.hoje && E.hojeDe ? `<p class="sub" id="e-hoje-de">${esc(fxEstrelaDe(E.hojeDe))}</p>` : "");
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
    `<div class="trecho" id="e-avisar-trecho">${fxTrechoAvisar(E)}</div>` +
    `<div class="trecho" id="e-bloco-trecho">${fxCampoBloco(E)}</div>` + (E.rep ? fxCampoRepetir(E) : "");
}
/* Mexeu no dia, no lembrete, no prazo ou no Outro dia do bloco: o estado acompanha e so os trechos que dependem deles sao refeitos
   (a estrela, a dica da grade, o tipo de aviso, o Avisar antes, o Bloco). O campo em que ele digita nunca e refeito nem perde o foco:
   no PC o Chromium manda um change a cada tecla num campo de data, e refazer a folha inteira jogava fora o resto do que
   ele digitava (o "5" de "15" ia para lugar nenhum). O seletor do celular manda um change so, pelo mesmo caminho. */
function fxRefazerQuando(f, campoId) {
  const E = f.E, it = acharItem(f.id);
  if (!it) return;
  const trocar = (id, html) => { const el = document.getElementById(id); if (el) { el.innerHTML = html; mostrarEscolhidas(el); } };
  trocar("e-hoje-linha", fxTrechoHoje(E));
  trocar("e-lembrete-extra", fxTrechoLembrete(it, E));
  trocar("e-avisar-trecho", fxTrechoAvisar(E));
  if (campoId === "e-bloco-dia") trocar("e-bloco-lista", fxListaDeBlocos(E));  // o campo do Outro dia mora no Bloco
  else trocar("e-bloco-trecho", fxCampoBloco(E));
}

/* ---------- Onde e quanto ---------- */
/* A mae (passos.js) voa a soma dos passos: no lugar das milhas, uma linha que diz isso. O valor guardado nela fica (o
   Salvar nao o toca) e o controle volta se ela perder os passos. */
function fxCorpoOnde(E, it) {
  const L = E.comoLista, anot = L === "referencia", rota = rotaPorId(E.rota), sub = rota ? subDaRota(rota.id, E.sub) : null;
  const pil = (acao, v, rot, on) => `<button type="button" class="pilula" data-acao="${acao}" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
  const trilho = (rotulo, html) => `<div class="trilho" role="group" aria-label="${rotulo}">${html}</div>`;
  let h = "";
  if (!anot) {
    if (E.ctxs) h += campo("Onde dá para fazer", trilho("Onde dá para fazer", locais().map(([c, n]) => pil("ficha-ctx", c, n, E.ctxs.includes(c))).join("")), "contexto");
    h += campo("Minutos", `<input type="number" id="e-min" min="1" max="600" inputmode="numeric" value="${esc(E.minutos)}">`, "minutos");
    h += campo("Milhas", it && ehMae(it) ? '<p class="sub">Esta tarefa voa a soma das milhas dos passos.</p>'
      : trilho("Milhas", MILHAS.map(n => pil("ficha-milhas", n, String(n), E.milhas === n)).join("")), "milhas");
  }
  h += campo("Rota", trilho("Rota", pil("ficha-rota", "", "Sem rota", !rota) + rotas().map(r => pil("ficha-rota", r.id, r.nome, !!rota && rota.id === r.id)).join("")), "rota");
  if (rota) {
    h += campo("Subcategoria", trilho("Subcategoria", pil("ficha-sub", "", "Sem subcategoria", !sub) + rota.subs.map(s => pil("ficha-sub", s.id, s.nome, !!sub && sub.id === s.id)).join("") +
      pil("ficha-sub", "__nova", "+ nova", !!E.novaSub)), "sub");
    if (E.novaSub) h += campo("Nome da subcategoria nova", `<form class="rapido" data-form="ficha-sub-nova" autocomplete="off"><input type="text" id="e-sub-nome" data-foco value="${esc(E.subNome)}" enterkeyhint="done"><button type="submit" class="bt">Criar</button></form>`);
  }
  if (!anot && L !== "passo") h += `<div class="trilho" role="group" aria-label="Sapo do dia">${pil("ficha-sapo", "1", "Sapo do dia", E.sapo)}${ajuda("sapo")}</div>` +
    `<div class="trilho" role="group" aria-label="Rotina">${pil("ficha-rotina", "1", "Rotina", E.rotina)}${ajuda("rotinamarca")}</div>`;
  return h;
}

/* ---------- Passos ("Dividir"): cada passo e uma tarefa (passos.js) e vale na hora, nunca pelo Salvar ---------- */
/* Os passos da mae, como as linhas das listas (fichaItem simples: a caixa conclui, o titulo abre a ficha do passo), sem o
   "↳" (a mae e esta). ordenando: as setas e o arrastar do Mudar ordem, que gravam a ordem. fazer: a lista do Dividir da
   Agora, com Fazer este (a Agora do passo). */
function fxListaDePassos(it, { fazer = false, ordenando = false } = {}) {
  const filhos = filhosDe(it.id), id = esc(it.id), ordem = ordenando && !fazer && filhos.length >= 2;
  const seta = (f, dir, rotulo, ico, ponta) => `<button type="button" class="bt-icone" data-acao="passo-mover" data-id="${esc(f.id)}" data-dir="${dir}" aria-label="${rotulo} “${esc(f.titulo)}”"${ponta ? " disabled" : ""}>${ico}</button>`;
  const linhas = filhos.map((f, k) => {
    const lado = fazer ? (f.feitoEm ? "" : `<button type="button" class="bt" data-acao="agora-passo" data-id="${esc(f.id)}">Fazer este</button>`)
      : ordem ? `<span class="setas">${seta(f, -1, "Subir", ICO.subir, k === 0)}${seta(f, 1, "Descer", ICO.descer, k === filhos.length - 1)}</span>` : "";
    return `<div class="passo-linha"${ordem ? ` data-arrasta="${esc(f.id)}"` : ""}>${fichaItem(f, { modo: "simples", deslizar: false, comMae: false })}${lado}</div>`;
  }).join("");
  const botaoOrdem = !fazer && filhos.length >= 2 ? `<div class="passos-ordem"><button type="button" class="bt leve" data-acao="passos-ordem" data-id="${id}" aria-pressed="${!!ordenando}">${ordenando ? "Pronto" : "Mudar ordem"}</button>${ajuda("ordempassos")}</div>` : "";
  return botaoOrdem + `<div class="passos-lista"${ordem ? ` data-solta="passos:${id}"` : ""}>${linhas}</div>`;
}
/* A lista e o campo do proximo passo: digitar + Enter cria o passo e o campo continua pronto para o seguinte. */
function blocoPassos(it, opcoes = {}) {
  return `<div class="passos"><div id="e-passos">${fxListaDePassos(it, opcoes)}</div>
    <div class="rotulo-linha"><label class="rotulo" for="e-sub-novo">Dividir: o próximo passo</label>${ajuda("subtarefas")}</div>
    <form class="rapido passo-novo" data-form="passo-novo" autocomplete="off"><input type="text" id="e-sub-novo" name="t" value="${esc(opcoes.rascunho || "")}" placeholder="Um passo desta tarefa" enterkeyhint="enter">
    <button class="bt" type="submit">+ passo</button></form></div>`;
}
/* Os passos antigos (item.subtarefas, de antes do 4.3) que nao viraram tarefa: a tarefa arquivada, a do plano, a que tinha
   todos feitos. So para ler. */
function fxPassosAntigos(it) {
  const l = subtarefasDe(it).filter(s => s && typeof s === "object");
  return l.length ? `<p class="sub">Passos de antes do 4.3, só para ler:</p><ul class="passos-antigos">${
    l.map(s => `<li${s.feito != null ? ' class="feito"' : ""}>${esc(s.texto)}</li>`).join("")}</ul>` : "";
}
/* Refaz so a lista (e a conta) da folha de cima: o campo do proximo passo continua com o foco e o teclado. */
function fxRedesenharPassos(id) {
  const f = folhaAtual, it = acharItem(id);
  if (!f || f.id !== id || !it || typeof f.opcoesDosPassos !== "function") return;
  const el = document.getElementById("e-passos");
  if (el) el.innerHTML = fxListaDePassos(it, f.opcoesDosPassos());
  const conta = document.getElementById("e-passos-conta");
  if (conta) conta.textContent = contagemDePassos(it);
  if (typeof ligarArrastar === "function") ligarArrastar();
}
/* + passo: um passo novo no fim da fila (novoPasso). Um passo aberto reabre a mae concluida, na hora (acertarMae). */
function fxAdicionarPasso(id) {
  const texto = String(valor("#e-sub-novo") || "").trim(), mae = id ? acharItem(id) : null;
  if (!texto || !mae) return;
  criarPasso(mae.id, texto);
  const c = document.querySelector("#folha #e-sub-novo");
  if (c) { c.value = ""; if (typeof c.focus === "function") c.focus({ preventScroll: true }); }
  if (folhaAtual && folhaAtual.E) folhaAtual.E.passoNovo = "";
  if (folhaAtual && folhaAtual.D) folhaAtual.D.rascunho = "";
  fxRedesenharPassos(id);
  botoesMudaram();
}
/* Grava a ordem nova dos passos (so os que mudaram) e refaz a lista. */
function fxGravarOrdem(maeId, mudados) {
  if (mudados.length) {  // o arrastar e as setas entregam so os que mudaram; a ordem inteira e a de todos, pelo numero novo
    const novo = new Map(mudados.map(f => [f.id, f]));
    ordenarPassos(maeId, filhosDe(maeId).map(f => novo.get(f.id) || f).sort((a, b) => a.ordem - b.ordem).map(f => f.id));
    botoesMudaram();  // as setas mudam de lugar: o eco do toque nao vale
  }
  fxRedesenharPassos(maeId);
}
/* Soltou um passo arrastado (arrastar.js): antesDeId = o passo logo abaixo de onde caiu, ou null para o fim. */
function soltarPasso(zona, id, antesDeId) {
  const maeId = zona.slice("passos:".length);
  if (toqueRepetido()) return;
  const resto = filhosDe(maeId).filter(f => f.id !== id), j = antesDeId == null ? resto.length : resto.findIndex(f => f.id === antesDeId);
  fxGravarOrdem(maeId, j < 0 ? [] : ordemNovaDosPassos(maeId, id, j));
}
/* A ficha de um passo: "Passo de", com o botao que abre a mae. */
function fxCampoPassoDe(it, mae) {
  return `<div class="campo passo-de"><div class="rotulo-linha"><span class="rotulo">Passo de</span>${ajuda("passo")}</div>
    <button type="button" class="bt leve proc-link" data-acao="ficha-abrir-mae" data-id="${esc(it.id)}" aria-label="Abrir a tarefa-mãe: ${esc(mae.titulo)}"><span>↳ ${esc(mae.titulo) || "(sem título)"}</span>${ICO.seta}</button></div>`;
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
  const L = E.comoLista;
  /* a lista do que esta ligado vem primeiro (4.5): plano, escala, mae, passos e processo */
  let h = mpLigacoesDaFicha(it) + (L !== "origem" ? campo("Plano de voo e escala", `<select id="e-plano">${fxOpcoesDePlano(it, E)}</select>`, "planos") : "");
  /* o agente escolhido e ainda nao salvo (a triagem) tambem mostra a secao */
  const nova = E.iaNova ? { estado: "mandar", ajustes: [] } : {};
  const agente = E.ia ? { ia: Object.assign({}, it.ia || { estado: "mandar", ajustes: [] }, E.ia, nova) } : E.ab.ia ? { ia: null } : {};
  h += iaSecaoDaFicha(Object.assign({}, it, { lista: L }, agente), !!E.ia && (!E.ab.ia || !!E.iaNova));
  h += campo("Esperando de quem", `<input type="text" id="e-quem" value="${esc(E.quem)}" autocomplete="off" placeholder="Nome da pessoa ou empresa">`, "aguardando");
  return h;
}

/* ---------- Fotos e anexos ---------- */
/* No item da lista de outra pessoa, as fotos e os anexos sao dela: aparecem sem o tirar. */
function fxBlocoAnexos(E, id) {
  const lista = E.fotos.map(f => ({ caminho: f, tipo: "image/*", nome: "foto" })).concat(E.anexos);
  const enviando = E.enviando ? `<p class="sub" role="status">Enviando ${plural(E.enviando, "arquivo", "arquivos")}…</p>` : "";
  return (blocoAnexos(lista, PV.donoDe.has(id) ? "" : "ficha-tirar") || '<p class="sub">Nenhuma foto ou anexo.</p>') + enviando;
}
/* Refaz so o bloco dos anexos: o que ele estiver escrevendo na ficha fica como esta. */
function fxMostrarAnexos(f) {
  if (!f || !f.E || folhaAtual !== f) return;
  const el = document.getElementById("e-anexos");
  if (!el) return;
  el.innerHTML = fxBlocoAnexos(f.E, f.id);
  if (typeof preencherFotos === "function") preencherFotos(el);
  preencherAnexos(el);
}
/* O arquivo novo sobe e entra no item vivo na hora (mesmo que a ficha feche antes de ele terminar de subir). */
async function fxAnexar(id, arquivo) {
  if (!arquivo) return;
  if (!Cap.fotos) return brinde("Entre na sua conta para anexar arquivos.");
  const nome = String(arquivo.name || "arquivo");
  if (Number(arquivo.size) > LIMITE_DO_ANEXO) return brinde(`“${nome}” passa de 50 MB, o limite de cada arquivo.`);
  const f = fxFichaDe(id), E = f && f.E;  // na triagem a folha pode deixar de ser a ficha enquanto o arquivo sobe
  if (E) { E.enviando++; fxMostrarAnexos(f); }
  let caminho = null;
  try { caminho = (await Cap.fotos.upload(arquivo)).id; } catch (e) { /* avisa abaixo */ }
  if (E) E.enviando = Math.max(0, E.enviando - 1);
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
  if (!f || !f.E || folhaAtual !== f) return;
  const el = document.getElementById("e-hist"), it = acharItem(f.id);
  if (el && it) el.innerHTML = fxCorpoHistorico(it, f.E.hist);
}

/* ---------- o desenho ---------- */
function fxListas(it) {
  const listas = [["entrada", "Caixa de entrada"], ["proximas", "Próximas ações"], ["aguardando", "Aguardando"], ["umdia", "Um dia, talvez"], ["referencia", "Anotações"]];
  const p = PV.planos.get(it.plano);
  if (it.lista === "passo" || (p && p.origem !== it.id && ATIVAS.includes(it.lista))) listas.push(["passo", "Passo do plano"]);
  else if (it.lista === "origem") listas.push(["origem", "Guardado no plano"]);
  else if (it.lista === "colecao") { const l = listaPorId(listaDoItem(it)); listas.push(["colecao", l ? l.nome : "Um dia"]); }  // o so item: a lista dele, pelo nome
  else if (!ATIVAS.includes(it.lista)) listas.push([it.lista, it.lista === "feito" ? "Concluídos" : "Lixo"]);
  return listas;
}
/* o nome da lista em que o item esta, como o seletor mostraria (o item da lista de outra pessoa ve so o nome) */
const fxNomeDaLista = it => (fxListas(it).find(([k]) => k === it.lista) || ["", ""])[1];
const FX_NOMES = { passo: "Passo do plano", referencia: "Anotação", origem: "Guardado no plano", feito: "Concluída", lixo: "No lixo", colecao: "Item da lista" };
const FX_AVISOS = {
  referencia: ["Anotação: não toca, não entra em Hoje e não conta em nada.", "anotacao"],
  passo: ["Passo do plano: fica fora das listas até virar tarefa.", "passos"],
  origem: ["Guardado no plano: as datas não tocam enquanto ele estiver aqui. Escolha outra lista para devolver.", "deondeveio"],
  colecao: ["Item de uma lista: não toca, não entra em Hoje e não conta em nada. Para pôr data, use Virar tarefa, nos três pontos.", "listas"],
};
const fxTemQuando = (E, it) => !!(E.hoje || E.dia || E.quando || E.prazo || E.bloco || (E.rep && E.rep.tipo) || it.hoje);
const fxTemOnde = E => !!((E.ctxs && E.ctxs.length) || E.minutos || E.milhas || E.rota || E.sapo || E.rotina);
const fxTemLigacoes = (E, it) => !!(E.plano || it.processo || iaDe(it) || E.quem || maeDe(it) || temPassoAberto(it));
function fxDesenhar(f) {
  const E = f.E, it = acharItem(f.id);
  E.antesDoDia = null;  // a folha refeita comeca outra edicao do dia (fxDiaDigitado)
  if (!it) return cabecalhoFolha("Tarefa", "ficha") + vazio("Não está mais aqui", "Este item foi apagado em outro aparelho.") +
    rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Fechar</button>');
  const L = E.comoLista, id = esc(it.id), passo = L === "passo", origem = L === "origem", anot = L === "referencia", feita = !!it.feitoEm;
  const soItem = L === "colecao";  // o so item de uma lista: titulo, detalhes, a lista, fotos e anexos; nada de data, milhas, plano ou concluir
  const alheio = PV.donoDe.has(it.id);  // item da lista de outra pessoa: nao muda de lista (a lista vira texto)
  const aviso = FX_AVISOS[L] ? `<p class="sub">${FX_AVISOS[L][0]} ${ajuda(FX_AVISOS[L][1])}</p>` : "";
  /* o passo de uma tarefa (passos.js) mostra a mae; so a tarefa aberta das listas ativas se divide (o passo nao: a vez dele
     e a da mae); o que ficou dos passos antigos aparece so para ler */
  const mae = maeDe(it), filhos = filhosDe(it.id), antigos = subtarefasDe(it).length > 0;
  const dividir = !passo && !origem && !anot && !mae && ATIVAS.includes(L);
  const corpoPassos = (dividir ? blocoPassos(it, { ordenando: E.ordenando, rascunho: E.passoNovo })
    : filhos.length ? `<div id="e-passos">${fxListaDePassos(it, { ordenando: E.ordenando })}</div>` : "") + fxPassosAntigos(it);
  const topo = mpCaminhoDaFicha(it) + campo("O quê", `<textarea id="e-titulo" class="ficha-titulo" rows="1">${esc(E.titulo)}</textarea>`) + (mae ? fxCampoPassoDe(it, mae) : "") +
    campo("Detalhes", `<textarea id="e-nota" rows="3" placeholder="Detalhes, links, telefone…">${esc(E.nota)}</textarea>`) + blocoLinks(it) +
    (alheio ? campo("Lista", `<p>${esc(fxNomeDaLista(it))} · de ${esc(nomeDaPessoa(PV.donoDe.get(it.id)))}</p>`, "lista")
      : campo("Lista", `<select id="e-lista">${fxListas(it).map(([k, n]) => `<option value="${esc(k)}"${E.lista === k ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>`, "lista")) + aviso +
    mpVerNoMapaDaFicha(it);  // 4.5: no alto, sempre a vista, nunca numa secao fechada
  const n = E.fotos.length + E.anexos.length, sid = s => `fx-${s}-${it.id}`;
  const anexar = Cap.fotos && !PV.donoDe.has(it.id) ? `<div class="av-botoes"><button type="button" class="bt" data-acao="ficha-anexar" data-id="${id}">${ICO.anexo}Anexar foto ou arquivo</button>${ajuda("anexar")}</div>` : "";
  const secoes = [
    passo || anot || soItem ? "" : secaoRecolhivel(sid("quando"), "Quando", fxCorpoQuando(it, E), fxTemQuando(E, it), "fquando"),
    soItem ? "" : secaoRecolhivel(sid("onde"), anot ? "Pasta" : "Onde e quanto", fxCorpoOnde(E, it), fxTemOnde(E), anot ? "ondeguardar" : "fonde"),
    dividir || filhos.length || antigos ? secaoRecolhivel(sid("passos"), `Passos <span class="conta" id="e-passos-conta">${esc(contagemDePassos(it))}</span>`,
      corpoPassos, filhos.length > 0 || antigos, "subtarefas") : "",
    anot || soItem ? "" : secaoRecolhivel(sid("ligacoes"), "Ligações", fxCorpoLigacoes(it, E), fxTemLigacoes(E, it), "fligacoes"),
    secaoRecolhivel(sid("anexos"), `Fotos e anexos${n ? ` <span class="conta">${n}</span>` : ""}`, `<div id="e-anexos">${fxBlocoAnexos(E, it.id)}</div>${anexar}`, n > 0, "anexos"),
    secaoRecolhivel(sid("hist"), "Histórico", `<div id="e-hist">${fxCorpoHistorico(it, E.hist)}</div>`, false, "historico"),
  ].join("");
  const concluir = origem || anot || soItem ? "" : `<button type="button" class="bt" data-acao="concluir" data-id="${id}" data-para="${feita ? "aberta" : "feita"}" data-fecha="1">${feita ? "Reabrir" : "Concluir"}</button>`;
  /* dentro da triagem (f.Tr): o cabecalho e o dela, e o rodape volta para a pergunta ou grava e passa ao proximo */
  const cab = f.Tr ? cabecalhoFolha("Triagem", "triagem", triConta(f.Tr)) : cabecalhoFolha(FX_NOMES[L] || "Tarefa", "ficha");
  const mais = `<button type="button" class="bt-icone" data-acao="ficha-mais" data-id="${id}" aria-label="Mais opções">${ICO.opcoes}</button>`;
  const salvar = `<button type="button" class="bt forte" data-acao="salvar-item" data-id="${id}">${f.Tr ? "Salvar e próximo" : "Salvar"}</button>`;
  const pe = f.Tr ? `<button type="button" class="bt leve" data-acao="tri-ficha-voltar">${ICO.voltar}Voltar</button><span class="lado">${mais}${concluir}${salvar}</span>`
    : `${mais}<span class="lado">${concluir}${salvar}</span>`;
  return cab + `<div class="ficha-corpo">${topo}${secoes}${E.perguntaSerie ? fxPerguntaSerie(it.id) : ""}</div>` + `<div class="rodape entre">${pe}</div>`;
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
/* Os campos do modelo que ele mudou na tela (os que perguntam). Datas, lista e alarme nunca perguntam; o Avisar antes sim. */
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
  if (E.rotina !== A.rotina) m.push("rotina");
  if (String(E.avisar) !== String(A.avisar)) m.push("avisarAntes");
  return m;
}
function fxPerguntaSerie(id) {
  const op = (v, titulo, sub) => `<button type="button" class="escolha" data-acao="serie-salvar" data-id="${esc(id)}" data-v="${v}">${ICO.check}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  return `<div id="e-serie-pergunta" class="cartao serie-pergunta"><div class="rotulo-linha"><p class="pergunta">Mudar só esta ou esta e as próximas?</p>${ajuda("repetir")}</div>
    <div class="escolhas">${op("esta", "Só esta", "As outras repetições ficam como estão.")}${op("proximas", "Esta e as próximas", "Vale também para as que vêm depois desta e para as que ainda vão nascer.")}</div></div>`;
}
/* O que a ficha muda na repeticao antes de gravar o item. Devolve o que fazer depois de grava-lo (ou null). */
function fxRepeticaoAoSalvar(it, { rep, repMudou, serie, conteudo, resposta, avisar }) {
  if (serie && repMudou) return mudarRegraDaOcorrencia(it, serie, rep.regra, conteudo);
  if (!serie && repMudou && rep.regra && ["proximas", "aguardando"].includes(it.lista)) return criarSerieDoItem(it, rep.regra);
  if (serie && resposta === "proximas" && conteudo.length) {
    /* esta pode ter perdido a data, e com ela os avisos; as proximas tem as datas delas: levam o que ele escolheu */
    const escolhido = Object.assign({}, it, { avisarAntes: avisar.length ? avisar : null });
    return () => aplicarNasProximas(escolhido, conteudo);
  }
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
  /* "Um dia" para a tarefa de outra lista: salva o resto e ela volta a ser so item da lista dela (voltarASoItem). O so
     item de uma lista ja esta "guardado para um dia": fica onde esta (como no aplicarCampos), sem a linha umdia + colecao */
  const pedida = extra.lista || E.lista, voltaPara = pedida === "umdia" && pedida !== A.lista ? listaParaQuemVaiAUmDia(it) : "";
  const ficaNaDele = pedida === "umdia" && (A.lista === "colecao" || it.lista === "colecao");
  const antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null }, lista = voltaPara || ficaNaDele ? A.lista : pedida;
  /* o so item de uma lista nao recebe data, sapo nem plano: recusa antes de mexer em qualquer coisa (aplicarCampos). A
     linha antiga "umdia" de Filmes (colecao f, de uma versao antiga do app) que fica onde esta e item de Filmes: igual */
  const naDele = lista === A.lista ? listaDoItem(it) : "";
  if ((lista !== A.lista ? lista : it.lista) === "colecao" || (it.lista === "umdia" && naDele && naDele !== LISTA_UMDIA)) {
    const prazo = fxPrazo(E), comPlano = !!E.plano && E.plano !== A.plano;
    const comData = (E.sapo && !A.sapo) || (E.hoje && !A.hoje) || (!!E.dia && E.dia !== A.dia) || (!!E.quando && E.quando.slice(0, 16) !== A.quando) ||
      (!!prazo && prazo !== fxPrazo(A)) || (!!E.bloco && (E.bloco !== A.bloco || E.blocoEm !== A.blocoEm));
    if (comData || comPlano) { brinde(recusaDoItemDeLista(it, !comData)); return false; }
  }
  const comoEra = copia(it);  // se o banco recusar (o item da lista de outra pessoa), o item vivo volta a ser este
  let aviso = "";
  const titulo = fxTitulo(E);
  if (titulo && titulo !== A.titulo) it.titulo = titulo;
  if (E.nota.trim() !== A.nota.trim()) it.nota = E.nota.trim();
  if (E.ctxs && !mesmosLugares(E.ctxs, A.ctxs)) porLugares(it, E.ctxs);  // o id de um local apagado fica, se ele nao mexeu
  if ((Number(E.minutos) || null) !== (Number(A.minutos) || null)) it.minutos = Math.min(600, Math.max(1, Math.round(Number(E.minutos)))) || null;
  /* o agente escolhido antes de a tarefa ter um, ou marcado de novo na triagem (E.iaNova). So vale se a lista da tela for
     Proximas acoes ou Aguardando, e nunca troca a lista nem o quem: o que a tela mostra e o que fica */
  if (E.ia && (E.iaNova || (!A.ia && !iaDe(it))) && (lista === "proximas" || lista === "aguardando")) {
    const daVez = { lista: it.lista, quem: it.quem };
    iaMarcar(it, E.ia);
    Object.assign(it, daVez);
  }
  if (A.ia && !E.ia && iaDe(it)) it.ia = null;  // desmarcado na ficha da triagem
  if (E.quem.trim() !== A.quem.trim()) it.quem = E.quem.trim();
  if (f === folhaAtual && !E.iaNova) iaGravarDaFicha(it, A.ia);  // a marca nova ja levou os campos, ou nao vale
  /* fotos e anexos: so os que ele tirou saem; os que chegaram por outro aparelho ficam */
  const fotosTiradas = A.fotos.filter(x => !E.fotos.includes(x)), anexosTirados = A.anexos.filter(a => !E.anexos.some(b => b.caminho === a.caminho)).map(a => a.caminho);
  if (fotosTiradas.length) it.fotos = (it.fotos || []).filter(x => !fotosTiradas.includes(x));
  if (anexosTirados.length) it.anexos = (it.anexos || []).filter(a => !a || !anexosTirados.includes(a.caminho));
  if (lista !== A.lista) { itemAoTrocarDeLista(it, lista); it.lista = lista; }
  if (A.lista !== "passo" && A.lista !== "referencia" && it.lista !== "colecao") {  // o passo, a anotacao e o item de lista nao tem datas
    if (E.sapo !== A.sapo) it.sapo = E.sapo;
    if (E.rotina !== A.rotina) it.rotina = E.rotina;  // explicita: tambem o "nao" vale (a repeticao desmarcada sai da Rotina)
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
    const temData = !!ancoraDoAviso(it), av = temData ? E.avisar : [];  // sem data nao ha aviso
    if (String(av) !== String(A.avisar) || (!temData && it.avisarAntes)) it.avisarAntes = av.length ? av : null;
  }
  if (E.rota !== A.rota) it.rota = E.rota || null;
  if (E.sub !== A.sub) it.sub = E.sub || null;
  if (E.milhas !== A.milhas) it.milhas = E.milhas;
  if (A.lista !== "origem" && A.lista !== "referencia" && it.lista !== "colecao" && (E.plano !== A.plano || E.escala !== A.escala)) {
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
  const depois = fxRepeticaoAoSalvar(it, { rep, repMudou, serie, conteudo, resposta: extra.serie, avisar: E.avisar });
  try { Banco.item(it); } catch (e) {
    for (const k of Object.keys(it)) if (!(k in comoEra)) delete it[k];
    Object.assign(it, comoEra);
    brinde(e && e.message ? e.message : "Não deu certo.");
    return false;
  }
  PV.arquivo = PV.arquivo.map(i => (i.id === it.id ? it : i)).filter(i => i.id !== it.id || !ATIVAS.includes(it.lista));
  if (depois) depois();
  fxFecharFicha(id);
  if (aviso) brinde(aviso);
  if (voltaPara) {
    try { fxVoltouParaALista(voltaPara, voltarASoItem(id).rastro); } catch (e) { brinde(e.message); }
  }
  return true;
}
/* O aviso de quem voltou a ser so item da lista, com o Desfazer (que nao desfaz o que mudou depois). */
function fxVoltouParaALista(listaId, rastro) {
  const l = listaPorId(listaId);
  brinde(`Voltou para ${l ? l.nome : "a lista"}.`, () => {
    if (!desfazerLista(rastro)) brinde("Este item já mudou. Nada foi desfeito.");
    desenhar();
  });
}
/* Fecha a ficha deste item e o que estiver em cima dela. */
/* Na triagem a folha nao fecha: fecham as de cima, e ela volta a ser o cartao (triFichaFechou). */
function fxFecharFicha(id) {
  const f = fxFichaDe(id);
  if (f && f.Tr) {
    while (folhaAtual && folhaAtual !== f) fecharFolha();
    return triFichaFechou(f);
  }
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
function fxDepoisDeConcluir(it, { eraDeHoje, desfazer, x, y, texto, milhas = milhasVoadas(it) }) {
  const hoje = diaISO(), ultima = !!eraDeHoje && ultimaDoDia(PV.itens.values(), hoje);
  const seqAntes = (PV.cfg || {}).sequencia || null, seq = atualizarSequencia(PV.cfg, hoje), mudouSeq = JSON.stringify(seq) !== JSON.stringify(seqAntes);
  const ganho = milhas > 0 ? `+${milhas} milhas` : "";  // a mae que fecha sem passo concluido na hora voa 0: sem linha de milhas
  brinde(ganho ? `${texto || "Feito"} · ${ganho}` : texto || "Feito", () => {
    desfazer();
    if (mudouSeq && !milhasDoDia(PV.itens.values(), hoje)) Banco.cfg({ sequencia: seqAntes });
  });
  celebrar(ultima ? NIVEIS.dia : NIVEIS.tarefa, { x, y, texto: ultima ? "Dia pousado" : ganho });
  if (ultima && typeof pousarAviao === "function") pousarAviao();
  if (mudouSeq) Banco.cfg({ sequencia: seq });
}
/* Concluir ou reabrir. para ("feita" ou "aberta"): o que o botao dizia; se a tarefa ja ficou assim em outro aparelho,
   nada muda. fecha: o Concluir da ficha, que grava antes o que ele escreveu e fecha a ficha.
   Toque duplo: toda conclusao arma a trava (botoesMudaram) e toda entrada a respeita. Sem ela, o segundo toque reabria
   a tarefa (a caixa da lista nao manda data-para) ou, com a lista ja reordenada, concluia a de baixo.
   Os passos (passos.js): mae feita <=> todos os passos feitos, na hora, sem esperar o banco (acertarMae direto, so a mae
   deste passo: o dado e daqui e acabou de ser gravado). Concluir a mae conclui antes os passos abertos, com a mesma hora e um brinde so;
   concluir o ultimo passo conclui a mae antes da celebracao (o dia pode pousar), sem brinde a mais. Reabrir um passo
   reabre a mae; reabrir a mae reabre o ultimo passo concluido. O Desfazer devolve tudo junto. */
async function tocouEmConcluir(d, bt) {
  const id = d && d.id;
  if (!id || toqueRepetido()) return;
  if (d.fecha && fxFichaDe(id) && !(await salvarItem(id))) return;
  const it = acharItem(id);
  if (!it) return;
  if (d.para && (d.para === "feita") === !!it.feitoEm) { brinde(it.feitoEm ? "Já estava concluída." : "Já estava aberta."); return; }
  const mae = maeDe(it);
  const maeId = mae ? mae.id : null;
  if (it.feitoEm) {
    concluirTarefa(id, false);  // a parte dos dados mora em operacoes.js
  } else {
    const eraDeHoje = [it, ...passosAbertosDe(it.id)].some(ehDeHoje), ms = agora();
    const { passos } = concluirTarefa(id, true, ms);
    const milhas = passos.length ? passos.reduce((s, p) => s + milhasVoadas(acharItem(p)), 0) : milhasVoadas(it);  // a mae voa a soma dos passos que este toque concluiu
    fxDepoisDeConcluir(it, Object.assign({ milhas, eraDeHoje, desfazer: () => {
      /* os passos antes dela, como no reabrirComPassos: no meio do caminho, outro aparelho ve um passo reaberto (mais novo
         que ela) e a reabre, e nunca a mae aberta sem passo aberto, que ele concluiria de novo */
      for (const x of [...passos.map(p => acharItem(p)), acharItem(id) || it]) if (x) { x.feitoEm = null; Banco.item(x); }
      acertarMae(maeId);
    } }, fxOnde(bt)));
  }
  botoesMudaram();  // a linha muda de lugar (as feitas vao para o fim): o eco do toque nao vale
  desenhar();
  fxDepoisDeMexer();
  if (typeof triAcompanhar === "function") triAcompanhar(id);
}
/* A folha de cima acompanha o que mudou nas tarefas: a viva se refaz; a ficha (a da mae, com a lista dos passos e o
   Concluir dela) se refaz com o que ele escreveu; o Dividir refaz a lista. */
function fxDepoisDeMexer() {
  const f = folhaAtual;
  if (!f) return;
  if (f.viva) redesenharFolha("#nenhum");
  else if (f.E) { fxGuardar(f.E); redesenharFolha("#nenhum"); }
  else if (f.D) fxRedesenharPassos(f.id);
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
/* Para o lixo, com Desfazer. Os passos (passos.js):
   - a mae leva os passos abertos dela (lixoCom: <mae>); o Desfazer devolve todos, e Restaurar a mae os traz de volta;
   - o ultimo passo aberto, com os outros feitos: a mae se conclui agora, a vista (o brinde e a celebracao do concluir
     dela), aqui mesmo, antes que o acerto da pagina a conclua calado com a hora do passo de antes. O Desfazer tira o
     passo do lixo e reabre a mae;
   - sem passo nenhum depois dele, a mae volta a ser uma tarefa comum (sem filhos, nada a acertar). */
function fxMandarParaOLixo(id, bt) {
  const it = acharItem(id);
  if (!it) return;
  /* a parte dos dados mora em operacoes.js: a mae concluida agora e gravada antes de o passo ir para o lixo (outro
     aparelho nunca a ve aberta sem passo aberto); aqui ficam o brinde, a celebracao e o Desfazer */
  const { antes, levados, maeConcluida: m, eraDeHoje } = mandarParaOLixoComRastro(id);
  const mae = m;
  const voltar = () => {
    const x = acharItem(id) || it; x.lista = antes; Banco.item(x); devolverPassos(levados);
    // na triagem o cartao se refaz: o item voltou para a caixa (guarda antes o que ele escreveu no cartao de agora)
    if (typeof triEstado === "function" && triEstado()) { folhaAtual.guardar(); redesenharFolha("#nenhum"); }
  };
  if (m) {
    return fxDepoisDeConcluir(m, Object.assign({ eraDeHoje, desfazer: () => {
      voltar();
      const y = acharItem(mae.id);
      if (y && y.feitoEm) { y.feitoEm = null; Banco.item(y); }
      acertarMae(mae.id);
    } }, fxOnde(bt)));
  }
  brinde(levados.length ? `Foi para o lixo, com ${plural(levados.length, "passo aberto", "passos abertos")}.` : "Foi para o lixo.", voltar);
}
/* O Lixo da ficha: na lixeira, apaga de vez; numa ocorrencia, pergunta o que excluir; o resto vai direto para o lixo.
   O so item de uma lista com itens dentro vai como na folha do item (lsLixo): com os de dentro, depois da pergunta com
   a contagem; Cancelar volta para a ficha. A tarefa que veio de uma lista vai sozinha, como sempre. */
function fxLixo(id) {
  const it = acharItem(id);
  if (!it) return;
  if (it.lista === "lixo") { Banco.apagarItem(it.id); fxFecharFicha(id); desenhar(); return brinde("Apagado de vez."); }
  if (serieDoItem(it)) return fxAbrirExcluirSerie(id);
  if (typeof lsLixo === "function" && situacaoNaLista(it) === "item" && dentroNaLista(id).length) return lsLixo(id, () => fxFecharFicha(id));
  fxFecharFicha(id);
  fxMandarParaOLixo(id);
  desenhar();
  if (typeof triAcompanhar === "function") triAcompanhar(id);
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
  /* a ocorrencia que e mae leva os passos abertos dela (passosParaOLixo), e o Desfazer os devolve junto */
  const sair = o => { sairam.push([o, o.lista]); o.lista = "lixo"; Banco.item(o); sairam.push(...passosParaOLixo(o)); };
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
    for (const [o, lista] of sairam) { const x = acharItem(o.id) || o; x.lista = lista; if (x.lixoCom) x.lixoCom = null; Banco.item(x); }
    if (s && modo === "proximas") Banco.cfg({ [chave]: antes });
    if (s && modo === "todas") Banco.cfg({ [chave]: antes, [avanco]: avancoAntes });
  });
}

/* ---------- o ⋯ da ficha ---------- */
const fxPodeVirarPlano = it => !!it && !it.feitoEm && (ATIVAS.includes(it.lista) || it.lista === "passo" || it.lista === "colecao") && it.lista !== "referencia" &&
  (typeof virarPlano === "function" || typeof abrirAssistente === "function");
/* O plano em voo que nasceu deste item (do 3.0): no lugar de Virar plano, o ⋯ o abre. O item pode estar guardado no
   plano (origem) ou ter ficado na lista dele (espera alguem, data no futuro, anotacao). Rascunho continua em Virar plano.
   O elo vale dos dois lados: o item que voltou a ser so item (o `plano` dele saiu) pode virar plano de novo. */
function fxPlanoQueNasceuDe(id) {
  const it = acharItem(id);
  return (it && it.plano && [...PV.planos.values()].find(p => p.estado === "em_voo" && p.origem === id && p.id === it.plano)) || null;
}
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
  const doItem = typeof ftItemQueViraTarefa === "function" && ftItemQueViraTarefa(it);  // o so item de uma lista (Um dia tambem)
  /* item da lista de outra pessoa: so vira tarefa minha (ele continua na lista) e vai para o lixo da lista; nada de plano,
     processo ou anotacao, e apagar de vez so quem criou a lista */
  const alheio = PV.donoDe.has(id);
  if ((L === "passo" && !it.feitoEm) || L === "referencia" || doItem) ops.push(op("ficha-virar-tarefa", ICO.acoes, "Virar tarefa",
    L === "passo" ? "Entra nas suas listas, ligada ao plano" : alheio ? "Cria uma tarefa sua; o item continua na lista"
      : doItem ? "Entra em Próximas ações e continua na lista" : "Vai para Próximas ações, na mesma pasta"));
  if (!alheio) {
    if (voo) ops.push(op("ficha-abrir-plano", ICO.planos, "Abrir o plano de voo", `Nasceu daqui: ${esc(String(voo.destino || "").slice(0, 40))}`));
    else if (fxPodeVirarPlano(it)) ops.push(op("virar-plano", ICO.planos, "Virar plano", "Tem vários passos: abre o assistente"));
    if (ATIVAS.includes(L) && L !== "referencia") ops.push(op("virar-anotacao", ICO.arquivo, "Virar anotação", "Material de consulta, sem data"));
    if (typeof procVirar === "function" && L !== "referencia" && L !== "lixo") ops.push(op("virar-processo", ICO.processo, "Virar processo", "Juntar a um caso que você acompanha"));
  }
  if (L === "lixo" || L === "feito") ops.push(op("restaurar", ICO.voltar, "Restaurar", "Volta para Próximas ações"));
  if (!(alheio && L === "lixo")) ops.push(op("lixo-ficha", ICO.lixo, L === "lixo" ? "Apagar de vez" : "Lixo", L === "lixo" ? "Não dá para desfazer" : "Dá para desfazer no aviso", true));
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
      if (!ja) { subs.push({ id, nome }); Banco.cfg({ ["rota." + rota.id]: rotaGravavel(rota, { subs }) }); }
      Object.assign(E, { sub: id, novaSub: false, subNome: "" });
      botoesMudaram();
    });
  },
  "ficha-avisar"(d) {
    const n = Number(d.v);
    fxMexer(E => {
      if (!E.avisar.includes(n)) return fxPorAviso(E, n);
      E.avisar = E.avisar.filter(x => x !== n);
    });
  },
  "ficha-avisar-outro"() { fxMexer(E => { E.avisarOutro = true; }, "#e-avisar-dias"); },
  "ficha-avisar-dias"() {
    fxMexer(E => {
      if (!fxPorAviso(E, Number(E.avisarDias))) return false;
      E.avisarOutro = false; E.avisarDias = "";
    });
  },
  "ficha-sapo"() { fxMexer(E => { E.sapo = !E.sapo; }); },
  "ficha-rotina"() { fxMexer(E => { E.rotina = !E.rotina; }); },
  /* Passos: cada passo e uma tarefa (a caixa conclui pelo concluir, o titulo abre a ficha dele) */
  "passos-ordem"(d) {
    const f = fxAberta();
    if (!f || f.id !== d.id) return;
    f.E.ordenando = !f.E.ordenando;
    botoesMudaram();
    fxRedesenharPassos(d.id);
  },
  /* as setas do Mudar ordem: o passo troca de lugar com o vizinho e a ordem dos passos da mae e gravada */
  "passo-mover"(d) {
    if (toqueRepetido()) return;
    const p = acharItem(d.id), maeId = p && p.pai;
    if (!maeId) return;
    const k = filhosDe(maeId).findIndex(f => f.id === d.id);
    fxGravarOrdem(maeId, ordemNovaDosPassos(maeId, d.id, k + (Number(d.dir) || 0)));
  },
  /* Passo de: salva o que ele mudou na ficha do passo e abre a da mae (a de baixo, se ela ja estava aberta) */
  async "ficha-abrir-mae"(d) {
    const p = acharItem(d.id), mae = p && maeDe(p);
    if (!mae || toqueRepetido()) return;
    if (await salvarItem(d.id)) abrirEdicao(mae.id);
  },
  /* Fotos e anexos */
  "ficha-anexar"(d) { const id = d.id; if (Cap.fotos && !PV.donoDe.has(id)) escolherArquivos(a => fxAnexar(id, a)); },
  "ficha-tirar"(d) {
    if (toqueRepetido()) return;  // o segundo toque tiraria o anexo que andou para o lugar
    const f = fxAberta();
    if (f && PV.donoDe.has(f.id)) return brinde(CP_SO_DONO);  // as fotos do item da lista de outra pessoa sao dela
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
    if (!f.E || f.E.hist !== H) return;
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
  /* o passo e o so item de uma lista abrem a folha Virar tarefa; a anotacao vai para Proximas acoes (anotacoes.js) */
  async "ficha-virar-tarefa"(d) {
    fxSairDoMenu(d.id);
    const it = acharItem(d.id);
    if (!it) return;
    if (it.lista === "referencia") return ACOES_ANOTACOES["anot-virar-tarefa"](d);
    if (!(await salvarItem(d.id))) return;
    const x = acharItem(d.id);
    if (typeof abrirVirarTarefa === "function" && x && (x.lista === "passo" || ftItemQueViraTarefa(x))) abrirVirarTarefa(d.id);
  },
  "lixo-ficha"(d) { if (toqueRepetido()) return; fxSairDoMenu(d.id); fxLixo(d.id); },
  /* do ⋯ da ficha e da linha de Concluidos e Lixo (telas-memoria.js): a linha some, e o eco do toque cairia na de baixo.
     Mae concluida <=> todos os passos concluidos (passos.js): a mae que volta traz os passos que foram com ela para o lixo
     e os do arquivo, e reabre o ultimo concluido se nenhum ficou aberto (restaurarPassosDaMae); o passo que volta traz a
     mae concluida ou arquivada de volta, aberta (restaurarMaeDoPasso). */
  restaurar(d) {
    const it = acharItem(d.id);
    if (!it || toqueRepetido()) return;
    botoesMudaram();
    fxSairDoMenu(d.id);
    fxFecharFicha(d.id);
    const { doLixo, paraLista } = tirarDoLixoComPassos(d.id);  // a parte dos dados mora em operacoes.js
    desenhar();
    const onde = paraLista ? `para a lista ${listaPorId(paraLista).nome}` : "para as próximas ações";  // o brinde escreve texto puro: sem esc
    brinde(doLixo ? `Voltou ${onde}, com ${(paraLista ? plural(doLixo, "item", "itens") : plural(doLixo, "passo", "passos"))}.` : `Voltou ${onde}.`);
  },
});
registrarForms({
  /* Enter no campo do proximo passo (ficha e Dividir): cria o passo e o campo continua pronto */
  "passo-novo"() { fxAdicionarPasso(folhaAtual && folhaAtual.id); return "folha"; },
  "ficha-sub-nova"() { ACOES["ficha-sub-nova"]({}); return "folha"; },
  "ficha-avisar-dias"() { ACOES["ficha-avisar-dias"]({}); return "folha"; },
});

/* Mexeu no dia, no lembrete, no prazo ou no Outro dia do bloco: a folha acompanha (a estrela, o bloco, os avisos), sem
   refazer o campo em que ele digita (fxRefazerQuando). */
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("change", ev => {
    const el = ev.target, f = fxAberta();
    if (!f || !el || !/^e-(dia|quando|bloco-dia|prazo|prazo-hora)$/.test(el.id || "")) return;
    fxGuardar(f.E);
    fxRefazerQuando(f, el.id);
  });
  /* o campo do dia perdeu o foco: a proxima mudanca nele comeca de onde as coisas estao agora */
  document.addEventListener("focusout", ev => { const el = ev.target, f = fxAberta(); if (f && el && /^e-(bloco-)?dia$/.test(el.id || "")) f.E.antesDoDia = null; });
}
