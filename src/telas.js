"use strict";
/* As telas. Cada funcao devolve o HTML de uma tela a partir dos dados; quem
   reage aos toques e o arquivo acoes.js. Todo texto do usuario passa por esc(). */

const T = { rota: "hoje", sub: "todas", ctx: "", quem: "", fHora: "", fData: "", fRota: "", fLista: "", planosSub: "voos", hangarFechado: new Set(), planoAberto: null, ordenar: null, arquivoSub: "referencia", busca: "", anotFechado: new Set() };
const Agenda = { estado: "desligada", eventos: [], erro: "" };

const nomeCtx = c => (locais().find(x => x[0] === c) || ["", ""])[1];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function etiquetas(i) {
  const e = [];
  if (i.lista === "passo") e.push('<span class="etq">passo</span>');
  if (rascunhoDoItem(i.id)) e.push('<span class="etq mag">plano em rascunho</span>');
  if (i.sapo && !i.feitoEm) e.push('<span class="etq ver">SAPO</span>');
  const deAntes = [i.hoje, i.dia].filter(d => d && d < diaISO()).sort()[0];
  if (deAntes && !i.feitoEm) e.push(`<span class="etq amb">de ${esc(dataCurta(deAntes))}</span>`);
  if (i.dia && i.dia > diaISO() && !i.feitoEm) { const d = dataCurta(i.dia); e.push(`<span class="etq">${/\d/.test(d) ? "dia " : ""}${esc(d)}</span>`); }
  if (i.quando) {
    const f = i.feitoEm ? { classe: "", texto: "" } : faixaDoHorario(i.quando, agora());
    e.push(`<span class="etq ceu${f.classe ? " " + f.classe : ""}">${esc(quandoCurto(i.quando))}${f.texto ? " · " + esc(f.texto) : ""}${i.agenda ? " · agenda" : ""}</span>`);
  }
  if (diaDoPrazo(i) && !i.feitoEm) {
    const agoraMs = agora(), dia = diaDoPrazo(i);
    if (prazoVencido(i, agoraMs)) {
      e.push(`<span class="etq mag">venceu ${esc(dataCurta(dia))}</span>`);
    } else if (dia === diaISO()) e.push('<span class="etq mag">vence hoje</span>');
    else e.push(`<span class="etq">prazo ${esc(dataCurta(dia))}</span>`);
  }
  const rep = etiquetaDaSerie(i); if (rep) e.push(rep);  // a acao que se repete: "↻ todo dia 10"
  if (i.milhas === 500 && !i.feitoEm) e.push('<span class="etq">500 milhas</span>');
  if (i.quando && !i.feitoEm && (PV.respostas.get(i.id + "@" + i.quando) || {}).resposta === "visto") e.push('<span class="etq ver">visto</span>');
  if (i.quem && !(iaDe(i) && i.ia.estado === "com" && !i.feitoEm)) e.push(`<span class="etq amb">de ${esc(i.quem)}</span>`);
  const ia = iaEtiqueta(i); if (ia) e.push(ia);
  const onde = nomesDosLugares(i); if (onde) e.push(`<span class="etq">${esc(onde)}</span>`);
  if (i.minutos) e.push(`<span class="etq">${Number(i.minutos)} min</span>`);
  const passos = contagemDeSubtarefas(i); if (passos) e.push(`<span class="etq">${esc(passos)}</span>`);
  const p = i.plano && PV.planos.get(i.plano);
  if (p && i.lista !== "passo") e.push(`<span class="etq mag">${esc(p.destino.replace(/^Exemplo: /, "").slice(0, 22))}</span>`);
  if (i.urgente && i.importante) e.push('<span class="etq mag">urgente + importante</span>');
  for (const f of (i.fotos || []).slice(0, 2)) e.push(imgFoto(f, "mini-foto"));
  if (i.nota) e.push('<span class="etq">nota</span>');
  return e.join("");
}
function ficha(i, modo, etqExtra, arrastavel) {
  const feita = !!i.feitoEm, meta = etiquetas(i) + (etqExtra || "");
  const esquerda = modo === "triar"
    ? `<button class="caixa" data-acao="triar" data-id="${i.id}" title="Decidir o que fazer com isto" aria-label="Fazer a triagem deste item">${ICO.seta}</button>`
    : `<button class="caixa" data-acao="concluir" data-id="${i.id}" aria-label="${feita ? "Reabrir" : "Concluir"}"><i></i></button>`;
  const passo = i.lista === "passo";  // escondido das listas: no lugar da estrela, o botao de virar tarefa
  const direita = modo === "triar" || modo === "simples" || (passo && feita) ? "" : passo
    ? `<span class="lado"><button class="virar" data-acao="virar-tarefa" data-id="${esc(i.id)}">Virar tarefa</button></span>` :
    `<span class="lado"><button data-acao="hoje" data-id="${i.id}" aria-pressed="${marcadaParaHoje(i) && !feita}" title="Fazer hoje" aria-label="Pôr ou tirar da lista de hoje">${ICO.estrela}</button></span>`;
  return `<div class="ficha${feita ? " feita" : ""}${passo ? " passo" : ""}${i.sapo && !feita ? " sapo" : ""}"${arrastavel ? ` data-arrasta="${esc(i.id)}"` : ""}>${esquerda}
    <button class="corpo" data-acao="editar" data-id="${i.id}"><span class="titulo">${esc(i.titulo) || "<span class='apagado'>(sem título)</span>"}</span>${meta ? `<span class="meta">${meta}</span>` : ""}</button>${direita}</div>`;
}
const fichas = (lista, modo, arrastavel) => `<div class="fichas">${lista.map(i => ficha(i, modo, "", arrastavel)).join("")}</div>`;
const vazio = (titulo, texto) => `<div class="vazio"><b>${titulo}</b>${texto}</div>`;
const secao = (titulo, chave, corpo, extra) => `<section class="secao"><header><div class="esq"><h2>${titulo}</h2>${chave ? ajuda(chave) : ""}</div>${extra || ""}</header>${corpo}</section>`;
const rapido = (form, dica, botao) => `<form class="rapido" data-form="${form}" autocomplete="off"><input type="text" id="rapido-${form}" name="t" placeholder="${dica}" aria-label="${dica}" enterkeyhint="done"><button class="bt" type="submit">${botao || "Adicionar"}</button></form>`;

/* ---------- Hoje ---------- */
/* Primeiro o que vence hoje (ou ja venceu), depois o que nao tem hora (sapo no topo, o resto pelos pontos),
   depois o que tem hora, na ordem do relogio; feitas no fim. */
function paraHoje() {
  const hoje = diaISO(), agoraMs = agora();
  const todas = [...PV.itens.values()].filter(i => ATIVAS.includes(i.lista) && i.lista !== "referencia" &&
    (marcadaParaHoje(i) || prazoPuxaParaHoje(i, agoraMs) || (i.quando && String(i.quando).slice(0, 10) <= hoje)) &&
    (!i.feitoEm || i.feitoEm >= inicioDoDia()));
  const abertas = todas.filter(i => !i.feitoEm), vence = abertas.filter(i => venceHoje(i, agoraMs));
  const resto = abertas.filter(i => !vence.includes(i)), soltas = resto.filter(i => !i.quando), comHora = resto.filter(i => i.quando);
  const peloRelogio = (a, b) => String(a.quando || "").localeCompare(String(b.quando || "")) || (a.criado - b.criado);
  const feitas = todas.filter(i => i.feitoEm)
    .sort((a, b) => (!!a.quando - !!b.quando) || (!a.quando && !b.quando ? b.sapo - a.sapo : 0) || peloRelogio(a, b));
  return [...ordenarPorPontos(vence, agoraMs), ...ordenarPorPontos(soltas, agoraMs), ...comHora.sort(peloRelogio), ...feitas];
}
/* O grupo do topo do Hoje: o que ja venceu ou vence hoje, ainda aberto. */
const grupoVenceHoje = lista => lista.filter(i => venceHoje(i, agora()));
/* O Hoje em blocos: Vence hoje, Qualquer hora, um grupo por bloco da grade (na ordem do relogio), feitas no fim.
   Cada aberta cai em exatamente um grupo. Dia sem grade: null, e a tela fica como era. A ordem dentro de cada grupo
   e a de paraHoje (sem hora pelos pontos, depois pelo relogio), que so e filtrada aqui. */
function secoesDoHoje(agoraMs) {
  const dia = diaDeAgora(agoraMs), bs = blocosDoDia(dia);
  if (!bs) return null;
  const lista = paraHoje(), abertas = lista.filter(i => !i.feitoEm), m = minDeAgora(agoraMs);
  const vence = grupoVenceHoje(abertas), resto = abertas.filter(i => !vence.includes(i));
  const blocos = bs.map(b => ({ bloco: b, itens: [], estado: minDeHora(b.fim) <= m ? "passou" : minDeHora(b.inicio) <= m ? "agora" : "depois" }));
  const qualquer = [];
  for (const i of resto) {
    const g = blocos.find(x => noBloco(i, dia, x.bloco));
    (g ? g.itens : qualquer).push(i);
  }
  return { vence, qualquer, blocos, feitas: lista.filter(i => i.feitoEm) };
}
const tituloDoBloco = b => `${esc(b.inicio)}–${esc(b.fim)} · ${esc(b.nome)}`;
/* `zona`: onde soltar uma tarefa arrastada ("bloco:<id>"; "bloco:" = Qualquer hora). */
const secaoDoHoje = (id, titulo, chave, corpo, classe, zona) =>
  `<section class="secao ${classe || ""}" data-secao="${id}"${zona != null ? ` data-solta="${zona}"` : ""}><header><div class="esq"><h2>${titulo}</h2>${chave ? ajuda(chave) : ""}</div></header>${corpo}</section>`;
function blocoDeHoje(g, comAjuda) {
  const b = g.bloco, classe = "bloco-hoje " + g.estado;
  if (!g.itens.length) return `<div class="bloco-vazio ${g.estado}" data-secao="${b.id}" data-solta="bloco:${b.id}">${tituloDoBloco(b)}${g.estado === "agora" ? ' <span class="marca-agora">agora</span>' : ""}</div>`;
  const titulo = tituloDoBloco(b) + (g.estado === "agora" ? ' <span class="marca-agora">agora</span>' : "");
  return `<section class="secao ${classe}" data-secao="${b.id}" data-solta="bloco:${b.id}"><header><div class="esq"><h2>${titulo}</h2>${comAjuda ? ajuda("blocohoje") : ""}</div></header>${fichas(g.itens, undefined, true)}</section>`;
}
/* Qual tarefa do fim de bloco esta com "Dia e hora" aberto (uma so, no aviso da Hoje ou na folha) e o que ja foi
   digitado nela: a tela se redesenha a cada mudanca de dados, ate as que chegam de outro aparelho. */
let linhaFimAberta = null, linhaFimValores = {};
function abrirLinhaFim(id) { linhaFimAberta = id; linhaFimValores = {}; }
/* chamado pelos eventos input/change da pagina */
function guardarLinhaFim(el) {
  const form = el && el.closest ? el.closest('form[data-form="fim-marcar"]') : null;
  if (form && el.name && form.dataset.id === linhaFimAberta) linhaFimValores[el.name] = String(el.value || "");
}
/* Uma tarefa que ficou aberta no fim do bloco (aviso da Hoje e folha Fim de bloco): o nome abre a ficha;
   Proximo bloco, Dia e hora (marcado ali mesmo) e Qualquer hora. Quem atende os botoes e agora.js. */
function linhaFimDeBloco(i, prox, agoraMs) {
  const id = esc(i.id), aberta = linhaFimAberta === i.id;
  const form = aberta ? `<form class="fim-dh" data-form="fim-marcar" data-id="${id}"><div class="fim-dh-campos">
      <label class="campo"><span class="rotulo">Dia</span><input type="date" name="dia" value="${esc(linhaFimValores.dia || diaDeAgora(agoraMs))}"></label>
      <label class="campo"><span class="rotulo">Hora</span><input type="time" name="hora" value="${esc(linhaFimValores.hora || "")}"></label>
      <button type="submit" class="bt forte">Marcar</button></div></form>` : "";
  return `<div class="av-pendente"><button type="button" class="corpo abre" data-acao="editar" data-id="${id}"><span class="titulo">${esc(i.titulo)}</span></button>
    <div class="av-botoes"><button type="button" class="bt${aberta ? "" : " forte"}" data-acao="fim-mover" data-id="${id}" data-para="proximo">${prox ? "Próximo bloco" : "Amanhã cedo"}</button>
    <button type="button" class="bt${aberta ? " forte" : ""}" data-acao="fim-dh" data-id="${id}" aria-expanded="${aberta}">Dia e hora</button>
    <button type="button" class="bt" data-acao="fim-mover" data-id="${id}" data-para="qualquer">Qualquer hora</button></div>${form}</div>`;
}
/* O aviso do bloco que acabou com tarefa aberta: ate 3 tarefas resolvidas ali mesmo; mais que isso, a folha. */
function faixaFimDeBloco(agoraMs) {
  const f = fimDeBlocoPendente(agoraMs);
  if (!f) return "";
  const prox = proximoBloco(agoraMs), n = f.itens.length, dia = diaDeAgora(agoraMs);
  const mostrar = ordenarPorPontos(f.itens, agoraMs).slice(0, 3);
  const passar = n > 1 ? `<button class="bt" data-acao="bloco-passar" data-dia="${dia}" data-id="${f.bloco.id}">Passar as ${n} para ${prox ? esc(prox.nome) : "amanhã cedo"}</button>` : "";
  const ver = n > mostrar.length ? `<button class="bt" data-acao="bloco-ver" data-dia="${dia}" data-id="${f.bloco.id}">Ver todas as ${n}</button>` : "";
  return `<div class="aviso fim-bloco"><div class="fim-cab"><span>${esc(f.bloco.nome)} terminou com ${plural(n, "tarefa aberta", "tarefas abertas")}</span>${ajuda("fimdebloco")}</div>
    <div class="fim-linhas">${mostrar.map(i => linhaFimDeBloco(i, prox, agoraMs)).join("")}</div>${passar || ver ? `<span class="botoes-aviso">${passar}${ver}</span>` : ""}</div>`;
}
/* O quanto falta para a hora: neutro com mais de 60 min, ambar ate 60, laranja ate 15, vermelho depois. */
const UM_MINUTO = 60000;
function faixaDoHorario(quando, agoraMs) {
  const nada = { classe: "", texto: "" }, hora = msDoQuando(quando);
  if (hora < 0 || String(quando).length < 16) return nada;
  const falta = hora - agoraMs;
  if (falta <= 0) {
    const passou = Math.floor(-falta / UM_MINUTO);
    return { classe: "hora-atrasada", texto: passou < 1 ? "agora" : passou < 60 ? `há ${passou} min` : passou < 1440 ? `há ${Math.floor(passou / 60)} h` : "" };
  }
  const min = Math.ceil(falta / UM_MINUTO);
  if (min > 60) return nada;
  return { classe: min <= 15 ? "hora-perto" : "hora-breve", texto: `em ${min} min` };
}
/* Muda so quando algum sinal do Hoje muda: o relogio redesenha a tela so nessa hora. */
const marcaDosHorarios = () => {
  const itens = paraHoje().filter(i => i.quando && !i.feitoEm)
    .map(i => { const f = faixaDoHorario(i.quando, agora()); return `${i.id}:${f.classe}:${f.texto}`; }).join("|");
  /* o estado de cada bloco e o fim de bloco pendente tambem dependem do relogio */
  const em = secoesDoHoje(agora()), fim = fimDeBlocoPendente(agora());
  const blocos = em ? em.blocos.map(g => g.bloco.id + g.estado[0]).join(",") : "";
  return itens + "#" + blocos + "#" + (fim ? fim.bloco.id + ":" + fim.itens.length : "");
};
function blocoAgenda() {
  if (Agenda.estado === "indisponivel") return "";
  let corpo;
  if (Agenda.estado === "desligada") corpo = `<div class="vazio"><b>Agenda desligada</b>Veja aqui os compromissos de hoje da sua Google Agenda.<br><br><button class="bt ceu" data-acao="ligar-agenda">${ICO.agenda}Ligar a Google Agenda</button></div>`;
  else if (Agenda.estado === "carregando") corpo = '<div class="vazio">Buscando seus compromissos…</div>';
  else if (Agenda.estado === "erro") corpo = `<div class="aviso"><span>${esc(Agenda.erro)}</span><button class="bt" data-acao="ligar-agenda">Tentar de novo</button></div>`;
  else if (!Agenda.eventos.length) corpo = vazio("Céu limpo", "Nenhum compromisso na agenda para hoje.");
  else corpo = Agenda.eventos.map(ev => {
    const link = linkSeguro(ev.link);
    return `<div class="evento"><div class="hora">${esc(ev.hora)}</div><div class="oque">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(ev.titulo)}</a>` : esc(ev.titulo)}</div></div>`;
  }).join("");
  return secao("Agenda de hoje", "agenda", `<div class="fichas">${corpo}</div>`);
}
function blocoTimer() {
  const t = PV.cfg.timer;
  if (!t || !t.fim) return "";
  const it = t.item && t.sub ? acharItem(t.item) : null, p = it && passoDe(it, t.sub), temPasso = !!p && passoTemDetalhes(p);  // so quando ha o que ver
  return `<div class="cronometro" id="cronometro"><div><div class="rotulo">Foco${t.titulo ? " · " + esc(String(t.titulo).slice(0, 40)) : ""}</div><div class="t" id="cronometro-t">--:--</div></div>
    <div style="display:flex;gap:6px">${temPasso ? '<button class="bt" data-acao="timer-passo">Ver passo</button>' : ""}<button class="bt" data-acao="timer-parar">Parar</button></div></div>`;
}
/* "Quem faz?": so muda o que se desenha. Quem conta (N de M, painel, fim de bloco) usa a lista inteira. */
const filtroQuem = (lista, quem = T.quem) => (quem === "ia" ? lista.filter(i => !!iaDe(i)) : quem === "eu" ? lista.filter(i => !iaDe(i)) : lista);
/* A fileira so aparece se ha tarefa de IA aberta entre as da tela, ou se o filtro ja nao e Tudo (para poder voltar). */
function fileiraQuem(semFiltro, quem = T.quem) {
  if (!quem && !semFiltro.some(i => !i.feitoEm && iaDe(i))) return "";
  const p = (q, n) => `<button class="pilula" data-acao="quem" data-q="${q}" aria-pressed="${quem === q}">${n}</button>`;
  return `<div class="rotulo">Quem faz? ${ajuda("quemfaz")}</div><div class="trilho" role="group" aria-label="Quem faz">${p("", "Tudo")}${p("eu", "Só eu")}${p("ia", "Com IA")}</div>`;
}
/* O filtro esconde tudo o que a tela teria: diz como voltar. */
function vazioDoQuem(todas, quem = T.quem) {
  if (!quem || !todas.length || filtroQuem(todas, quem).length) return "";
  return vazio("Nada por aqui", quem === "ia" ? "Nenhuma tarefa com IA aqui. Toque em Tudo para ver as outras." : "Nenhuma tarefa só sua aqui. Toque em Tudo para ver as outras.");
}
/* ---------- Filtros das Proximas (folha "Filtrar") ----------
   O estado mora em T (nao e guardado): fHora e fData "" | "com" | "sem"; fRota "" | id | "sem"; ctx e quem sao os de sempre. */
/* "lista" (de qual lista a tarefa e) so existe na aba Todas: nas Proximas o filtro fica guardado, mas nao conta nem esconde. */
const filtrosDeT = () => ({ hora: T.fHora, data: T.fData, rota: T.fRota, ctx: T.ctx, quem: T.quem, lista: T.sub === "todas" ? T.fLista : "" });
const LISTAS_DE_TODAS = [["proximas", "Próximas"], ["aguardando", "Aguardando"], ["umdia", "Um dia"]];
/* Rota apagada vale como Todas; local apagado, como Qualquer. */
const rotaDoFiltro = r => (r === "sem" || rotaPorId(r) ? r : "");
/* "Com horario" e so o lembrete (quando); "Com data" e quando, dia ou prazo. */
function passaNosFiltros(i, f) {
  if (f.lista && i.lista !== f.lista) return false;
  if (f.hora === "com" && !i.quando) return false;
  if (f.hora === "sem" && i.quando) return false;
  const temData = !!(i.quando || i.dia || i.prazo);
  if (f.data === "com" && !temData) return false;
  if (f.data === "sem" && temData) return false;
  const rota = rotaDoFiltro(f.rota);
  if (rota === "sem" && rotaDoItem(i)) return false;
  if (rota && rota !== "sem" && rotaDoItem(i) !== rota) return false;
  const lugar = ctxVivo(f.ctx);
  if (lugar && !lugaresVivos(i).includes(lugar)) return false;
  return filtroQuem([i], f.quem).length > 0;
}
/* Os filtros ligados, na ordem da folha: [grupo, texto da pilula]. Filtro apagado nao conta. */
function filtrosLigados(f = filtrosDeT()) {
  const l = [], rot = rotaDoFiltro(f.rota), lugar = ctxVivo(f.ctx), lis = LISTAS_DE_TODAS.find(([v]) => v === f.lista);
  if (lis) l.push(["lista", lis[1]]);
  if (f.hora) l.push(["hora", f.hora === "com" ? "Com horário" : "Sem horário"]);
  if (f.data) l.push(["data", f.data === "com" ? "Com data" : "Sem data"]);
  if (rot) l.push(["rota", rot === "sem" ? "Sem categoria" : rotaPorId(rot).nome]);
  if (lugar) l.push(["ctx", nomeCtx(lugar)]);
  if (f.quem) l.push(["quem", f.quem === "ia" ? "Com IA" : "Só eu"]);
  return l;
}
/* A tarefa criada pela linha rapida das Proximas some da tela se nao passa nos filtros: diz onde ela foi parar. */
const escondidaPelosFiltros = it => { if (it && !passaNosFiltros(it, filtrosDeT())) brinde("Criada. Está escondida pelos filtros."); return it; };
function corpoEmBlocos(em0) {
  const em = Object.assign({}, em0, { vence: filtroQuem(em0.vence), qualquer: filtroQuem(em0.qualquer), feitas: filtroQuem(em0.feitas), blocos: em0.blocos.map(g => Object.assign({}, g, { itens: filtroQuem(g.itens) })) });
  const cheio = em0;
  const dia = diaISO(), nomeDe = i => { const g = em.blocos.find(x => noBloco(i, dia, x.bloco)); return g ? `<span class="etq">${esc(g.bloco.nome)}</span>` : ""; };
  const primeiro = em.blocos.findIndex(g => g.itens.length);  // so para o "?": o primeiro bloco que ainda aparece
  const tudoVazio = !cheio.vence.length && !cheio.qualquer.length && cheio.blocos.every(g => !g.itens.length) && !cheio.feitas.length;
  return [
    em.vence.length ? secaoDoHoje("vence", "Vence hoje", "vencehoje", `<div class="fichas">${em.vence.map(i => ficha(i, undefined, nomeDe(i))).join("")}</div>`) : "",
    secaoDoHoje("qualquer", "Qualquer hora", "qualquerhora", (em.qualquer.length ? fichas(em.qualquer, undefined, true) : tudoVazio ? vazio("Nada marcado para hoje", "Toque na estrela de uma ação, use “Montar o dia” ou escreva aqui embaixo.") : "") + rapido("hoje", "Algo para fazer hoje…"), "", "bloco:"),
    ...em.blocos.map((g, k) => blocoDeHoje(g, k === primeiro)),
    em.feitas.length ? secaoDoHoje("feitas", "Feitas", "", fichas(em.feitas)) : "",
  ].join("\n    ");
}
function telaHoje() {
  const lista = paraHoje(), feitas = lista.filter(i => i.feitoEm).length, total = lista.length;
  const vence = grupoVenceHoje(lista), restante = lista.filter(i => !vence.includes(i));
  const frac = total ? feitas / total : 0, d = new Date();
  const semana = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"][d.getDay()];
  const nEntrada = abertos("entrada").length, ultima = (PV.cfg.revisao && PV.cfg.revisao.ultima) || 0;
  const congest = congestionamento(agora());
  const em = secoesDoHoje(agora()), rotina = rotinaDoDia(diaDeAgora(agora()));
  const pedeRevisao = PV.pronto && (PV.itens.size > 0) && (agora() - ultima > 7 * 864e5);
  return `<header class="topo"><div><div class="rotulo mono">${semana} · ${dois(d.getDate())}/${dois(d.getMonth() + 1)}</div><h1>Hoje</h1></div>
      <div class="acoes-topo"><button class="bt" data-acao="dia135">Montar o dia</button><button class="bt ceu" data-acao="torre">${ICO.torre}O que faço agora?</button></div></header>
    ${congest ? `<div class="aviso congest"><button type="button" class="abre" data-acao="congestionamento">${esc(textoDoCongestionamento(congest))}</button>${ajuda("congestionamento")}</div>` : ""}
    ${em ? faixaFimDeBloco(agora()) : ""}
    <div class="torre" role="group" aria-label="Painel">
      <button data-ir="entrada"><span class="n${nEntrada ? " alerta" : ""}">${nEntrada}</span><span class="rotulo">Entrada</span></button>
      <button data-ir="hoje"><span class="n">${total - feitas}</span><span class="rotulo">Para hoje</span></button>
      <button data-ir="acoes" data-sub="aguardando"><span class="n">${abertos("aguardando").length}</span><span class="rotulo">Aguardando</span></button>
      <button data-ir="planos"><span class="n">${planosVivos().length}</span><span class="rotulo">Em voo</span></button>
    </div>
    <div class="voo-do-dia" title="O avião anda conforme você conclui as ações de hoje"><div class="pista"></div>
      <div class="aviao" style="left:${(5 + frac * 78).toFixed(1)}%">${ICO.aviao}</div><div class="txt">${total ? `${feitas} de ${total}` : "dia livre"}</div></div>
    ${blocoNaoConfirmados()}
    ${blocoDaVez()}
    ${blocoAjustesDoCelular()}
    ${blocoTimer()}
    ${pedeRevisao ? `<div class="aviso"><span>Faz mais de uma semana desde a última revisão semanal.</span><span style="display:flex;gap:6px;align-items:center">${ajuda("revisao")}<button class="bt" data-acao="revisao">Fazer agora</button></span></div>` : ""}
    ${rotina ? `<p class="rotina-hoje">Rotina: ${esc(rotina.nome)}</p>` : ""}
    ${fileiraQuem(lista)}${vazioDoQuem(lista)}
    ${em ? corpoEmBlocos(em) : `${filtroQuem(vence).length ? secao("Vence hoje", "vencehoje", fichas(filtroQuem(vence))) : ""}
    ${secao("Para hoje", "hoje", (filtroQuem(restante).length ? fichas(filtroQuem(restante)) : (vence.length || restante.length) ? "" : vazio("Nada marcado para hoje", "Toque na estrela de uma ação, use “Montar o dia” ou escreva aqui embaixo.")) + rapido("hoje", "Algo para fazer hoje…"))}`}
    ${blocoAgenda()}`;
}

/* ---------- Caixa de entrada ---------- */
function telaEntrada() {
  const lista = abertos("entrada");
  return `<header class="topo"><div><div class="rotulo">${plural(lista.length, "item esperando decisão", "itens esperando decisão")}</div><h1>Caixa de entrada ${ajuda("entrada")}</h1></div>
      <div class="acoes-topo">${lista.length ? `<button class="bt forte" data-acao="triar">Fazer a triagem ${ICO.seta}</button>` : ""}${ajuda("triagem")}</div></header>
    ${rapido("entrada", "Tirar da cabeça: escreva e Enter…", "Guardar")}
    ${dicaDeVoz()}
    ${lista.length ? fichas(lista, "triar") : vazio("Pista livre", "Nada esperando decisão. Use o + para capturar o que aparecer.")}`;
}

/* ---------- Acoes ---------- */
function telaAcoes() {
  const subs = [["todas", "Todas"], ["proximas", "Próximas"], ["aguardando", "Aguardando"], ["comia", "Com IA"], ["agendadas", "Com data"], ["umdia", "Um dia"], ["matriz", "Matriz"]];
  let corpo = "";
  if (T.sub === "proximas" || T.sub === "todas") {
    const emTodas = T.sub === "todas", MODOS = { umdia: "simples" };
    const todas = emTodas ? LISTAS_DE_TODAS.flatMap(([l]) => abertos(l)) : abertos("proximas"), f = filtrosDeT(), ligados = filtrosLigados(f), lista = todas.filter(i => passaNosFiltros(i, f));
    const barra = `<div class="trilho lugares"><button class="bt${ligados.length ? " forte" : ""}" data-acao="filtrar">${ligados.length ? "Filtrar · " + ligados.length : "Filtrar"}</button>${ajuda("filtros")}</div>`;
    const ligadas = !ligados.length ? "" : `<div class="trilho lugares">${ligados.map(([g, t]) => `<button class="pilula" data-acao="filtro-tirar" data-g="${g}" aria-pressed="true">${esc(t)} ✕</button>`).join("")}<span class="mono">${lista.length} de ${todas.length}</span></div>`;
    const feitasHoje = emTodas ? [] : itensDe("proximas").filter(i => i.feitoEm && passaNosFiltros(i, f));
    const vaziaPorFiltro = ligados.length && todas.length && !lista.length;
    const aviso = vaziaPorFiltro ? vazio("Nada por aqui", `Nenhuma ação com esses filtros.<br><br><button class="bt" data-acao="filtro-limpar">Limpar filtros</button>`) : vazio("Nada por aqui", "Faça a triagem da caixa de entrada ou crie uma ação pelo +.");
    if (emTodas) {
      const secoes = LISTAS_DE_TODAS.map(([l, nome]) => { const d = lista.filter(i => i.lista === l); return d.length ? `<div class="rotulo" style="margin-top:8px">${nome} (${d.length})</div>${fichas(d, MODOS[l])}` : ""; }).join("");
      corpo = secao("Todas as ações", "todas", barra + ligadas + (lista.length ? secoes : aviso));
    } else corpo = secao("Próximas ações", "proximas", barra + ligadas + (lista.length ? fichas(lista) : aviso) +
      rapido("proximas", "Nova próxima ação…") + (feitasHoje.length ? `<div class="rotulo" style="margin-top:8px">Concluídas hoje</div>${fichas(feitasHoje)}` : ""));
  } else if (T.sub === "aguardando") {
    const lista = abertos("aguardando");
    corpo = secao("Aguardando", "aguardando", (lista.length ? fichas(lista) : vazio("Ninguém te deve nada", "O que você delegar ou pedir aparece aqui.")) + rapido("aguardando", "Estou esperando… (de quem?)"));
  } else if (T.sub === "comia") {
    corpo = telaComIA();
  } else if (T.sub === "agendadas") {
    const lista = agendados();
    corpo = secao("Com data", "agendadas", lista.length ? fichas(lista) : vazio("Sem compromissos", "Crie um lembrete pelo + para ele aparecer aqui."));
  } else if (T.sub === "umdia") {
    const lista = abertos("umdia");
    corpo = secao("Um dia, talvez", "umdia", (lista.length ? fichas(lista, "simples") : vazio("Lista vazia", "Guarde aqui as vontades que ainda não têm hora.")) + rapido("umdia", "Um dia eu quero…"));
  } else {
    /* O quadrante vem das milhas e do prazo (fila.js); dentro dele, a ordem dos pontos. Arrastar e o arrastar.js. */
    const agoraMs = agora(), por = { q1: [], q2: [], q3: [], q4: [] };
    for (const i of ordenarPorPontos(abertos("proximas"), agoraMs)) por[quadranteDe(i, agoraMs)].push(i);
    const quad = (q, titulo, dica) => `<div class="quad ${q}" data-solta="${q}"><h3>${titulo}</h3><span class="apagado" style="font-size:.82rem">${dica}</span>${por[q].map(i => `<button class="linha" data-acao="editar" data-id="${esc(i.id)}" data-arrasta="${esc(i.id)}">${esc(i.titulo)}</button>`).join("") || '<span class="apagado" style="font-size:.85rem">—</span>'}</div>`;
    corpo = secao("Urgente × importante", "matriz", `<div class="matriz">${quad("q1", "Faça já", "urgente e importante")}${quad("q2", "Agende", "importante, sem pressa")}${quad("q3", "Delegue", "urgente, pouco importante")}${quad("q4", "Corte", "nem um nem outro")}</div><p class="sub">Arraste uma ação para outro quadrante para mudar as milhas ou o prazo. Toque para abrir a ficha.</p>`);
  }
  return `<header class="topo"><h1>Ações</h1></header>
    <div class="trilho" role="tablist">${subs.map(([s, n]) => `<button class="pilula" role="tab" data-sub="${s}" aria-selected="${T.sub === s}">${n}</button>`).join("")}</div>${corpo}`;
}

/* ---------- Arquivo ---------- */
function telaArquivo() {
  const subs = [["referencia", "Anotações"], ["feito", "Concluídos"], ["lixo", "Lixo"], ["registro", "Registro"]];
  const sub = T.arquivoSub, ehAnot = sub === "referencia", ehRegistro = sub === "registro";
  const fonte = ehAnot ? itensDe("referencia") : ehRegistro ? [] : PV.arquivo.filter(i => i.lista === sub).sort((a, b) => (b.feitoEm || b.mudado) - (a.feitoEm || a.mudado));
  const termo = T.busca.trim().toLowerCase();
  const lista = termo ? fonte.filter(i => (i.titulo + " " + (i.nota || "")).toLowerCase().includes(termo)) : fonte;
  const linha = i => `<div class="ficha"><span class="caixa" style="color:var(--tinta-2)">${sub === "feito" ? ICO.check : ICO.lixo}</span>
    <button class="corpo" data-acao="editar" data-id="${i.id}"><span class="titulo">${esc(i.titulo)}</span><span class="meta">${etiquetas(i)}${i.feitoEm ? `<span class="etq ver">feito ${new Date(i.feitoEm).toLocaleDateString("pt-BR")}</span>` : ""}</span></button>
    <span class="lado"><button data-acao="restaurar" data-id="${i.id}" title="Devolver para as próximas ações" aria-label="Restaurar">${ICO.voltar}</button></span></div>`;
  const chaveAjuda = { referencia: "referencia", feito: "concluidos", lixo: "concluidos", registro: "registro" }[sub] || "concluidos";
  const corpo = ehRegistro ? telaRegistro()
    : ehAnot ? `<div><button class="bt forte" data-acao="anot-nova">+ Anotação</button></div>${telaAnotacoes(lista, !!termo)}`
    : `<div class="fichas" id="arquivo-lista">${lista.length ? lista.map(linha).join("") : vazio("Nada aqui", termo ? "Nenhum item com esse texto." : "Ainda não há itens nesta parte do arquivo.")}</div>`;
  const temExemplo = [...PV.itens.values()].some(i => i.exemplo) || [...PV.planos.values()].some(p => p.exemplo);
  return `<header class="topo"><div><h1>Arquivo</h1><p class="sub">O que você guardou e o que já fez.</p></div></header>
    <input type="search" id="busca" placeholder="Procurar no arquivo…" aria-label="Procurar no arquivo" value="${esc(T.busca)}">
    <div class="trilho" role="tablist">${subs.map(([s, n]) => `<button class="pilula" role="tab" data-asub="${s}" aria-selected="${sub === s}">${n}</button>`).join("")}${ajuda(chaveAjuda)}</div>
    ${corpo}
    ${sub === "lixo" && fonte.length ? '<div><button class="bt perigo" data-acao="esvaziar-lixo">Esvaziar o lixo</button></div>' : ""}
    ${temExemplo ? '<div class="aviso"><span>Os itens marcados “Exemplo” são só para você ver como funciona.</span><button class="bt" data-acao="limpar-exemplos">Apagar os exemplos</button></div>' : ""}
    ${blocoItensSemPlano()}
    ${secao("Rotina", "revisao", `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="bt" data-acao="revisao">Fazer a revisão semanal</button></div>${PV.cfg.revisao && PV.cfg.revisao.ultima ? `<p class="sub">Última revisão: ${new Date(PV.cfg.revisao.ultima).toLocaleDateString("pt-BR")} · sequência de ${plural(PV.cfg.revisao.sequencia || 1, "semana", "semanas")}.</p>` : ""}`)}
    ${secao("Avisos", "tipoaviso", '<p class="sub">Como os lembretes insistem até você responder.</p><div><button class="bt" data-acao="av-tipos">Tipos de aviso</button></div>')}
    ${blocoPrograma()}
    ${PV.email ? secao("Conta", "", `<p class="sub">Você entrou como <b>${esc(PV.email)}</b>.</p><div><button class="bt" data-acao="sair">Sair deste aparelho</button></div>`) : ""}
    ${PV.local ? '<p class="sub">Modo local: os dados estão só neste navegador. Aberto pelo Claude, eles ficam na sua conta e aparecem no PC e no celular.</p>' : ""}`;
}

function abas() {
  const n = abertos("entrada").length;
  const aba = (r, nome, ico, conta) => `<button data-ir="${r}" aria-current="${T.rota === r ? "page" : "false"}">${ico}<span>${nome}</span>${conta ? `<span class="conta">${conta}</span>` : ""}</button>`;
  return `<div class="marca">PLANO<br>DE VOO</div>${aba("hoje", "Hoje", ICO.hoje)}${aba("entrada", "Entrada", ICO.entrada, n)}${aba("acoes", "Ações", ICO.acoes)}${aba("planos", "Planos", ICO.planos)}${aba("arquivo", "Arquivo", ICO.arquivo)}`;
}
function telaAtual() {
  if (PV.precisaEntrar) return telaEntrar();
  if (!PV.pronto) return `<header class="topo"><h1>Plano de Voo</h1></header>${PV.erro ? `<div class="aviso">${esc(PV.erro)}</div>` : vazio("Preparando a cabine", "Buscando seus dados…")}`;
  const tela = { hoje: telaHoje, entrada: telaEntrada, acoes: telaAcoes, planos: telaPlanos, arquivo: telaArquivo }[T.rota] || telaHoje;
  const fila = PV.pendentes ? `<div class="aviso"><span>${plural(PV.pendentes, "mudança esperando", "mudanças esperando")} a internet voltar. Nada se perde.</span>${ajuda("fila")}</div>` : "";
  return (PV.erro ? `<div class="aviso">${esc(PV.erro)}</div>` : "") + fila + tela();
}
