"use strict";
/* telas-agenda.js: Hoje › Agenda, um calendario so para olhar, como o do Google: a semana (domingo a sabado, as horas das 6
   as 23, com a faixa "dia inteiro" em cima) ou o mes. Os registros sao os de sempre (lembrete, dia, estrela, bloco e
   prazo): nada aqui grava e nada se arrasta; tocar num item abre a ficha dele (data-acao="editar", ficha.js). O estado da
   sessao (T.agenda = { modo, inicio, filtros }) nunca vai para o banco nem para o historico, como os segmentos do Hoje.
   - eventosDaAgenda: os eventos de um periodo (conta pura), lidos so dos itens recebidos (a tela passa PV.itens: o arquivo
     nao e buscado). A mae com passo aberto da o lugar ao passo da vez (maesComPassoAberto e passoDaVez, a regra de
     trocarMaesPelaVez, passos.js), com o nome dela em cima; o prazo e o lembrete dela ficam com ela.
   - agFaixas: os eventos com hora de um dia, presos entre 06:00 e 24:00 e com a altura minima do toque (44 px); os que se
     cruzam dividem a largura da coluna em faixas. No celular estreito a coluna do dia com faixas alarga (46 px por faixa)
     e a grade rola de lado: todo item continua com 44 px de toque.
   O telas-hoje.js chama telaAgenda quando o segmento e "agenda". Todo texto do usuario passa por esc(). */

const AG_MODOS = [["semana", "Semana"], ["mes", "Mês"]];
const AG_FILTROS = [["lembretes", "Lembretes"], ["dia", "Tarefas do dia"], ["prazos", "Prazos"], ["blocos", "Blocos da grade"]];
/* as listas que entram: as de tarefa e o feito que ficou na memoria (o lixo, a referencia, o passo de plano e a origem nao) */
const AG_LISTAS = ["entrada", "proximas", "aguardando", "umdia", "feito"];
const AG_DE = 6 * 60, AG_ATE = 24 * 60;  // a grade da semana: de 06:00 a 24:00 (as horas 6 a 23)
const AG_HORA_PX = 48;                   // px por hora: o mesmo --ag-hora do estilo.css
const AG_MIN_VISTO = 55;                 // 55 min = 44 px: a altura minima de um item da grade (o toque)
const AG_LARGURA = 46;                   // px por faixa na coluna do dia (44 de toque + a borda)
const AG_LEMBRETE_MIN = 30;              // o lembrete sem minutos ocupa meia hora
const AG_MES_MAX = 3;                    // itens por dia no mes; o resto vira "+N"
const AG_DATA = /^\d{4}-\d{2}-\d{2}$/;
const AG_TIPOS = ["prazo", "dia", "bloco", "lembrete"];  // a ordem na faixa de cima e no mes

registrarAjuda({
  agenda: ["Agenda", "Um calendário só para olhar, como o do Google: nada aqui muda as suas tarefas, e tocar num item abre a ficha dele. Os filtros escolhem o que aparece: Lembretes (o que tem hora), Tarefas do dia (dia marcado ou estrela: na faixa de cima, ou no horário do bloco em que a tarefa foi posta), Prazos (a marca \"vence\" no dia do prazo) e Blocos da grade (só na Semana: o fundo com os blocos do dia; as tarefas postas neles continuam, com Tarefas do dia). No Mês, toque num dia para abrir a semana dele. Os itens sem horário ficam recolhidos em até 2 linhas por dia: toque em +N para ver todos e em ▴ para recolher."],
  agendamodo: ["Semana ou mês", "Veja a semana de domingo a sábado, hora a hora, ou o mês inteiro. As setas andam uma semana ou um mês e Hoje volta para o período de hoje. Na semana, dois itens no mesmo horário ficam lado a lado. Isto só muda a tela: nada é gravado."],
});

/* ---------- datas ---------- */
/* o dia + n dias, do meio-dia (a virada do horario de verao nao pula nem repete dia) */
const agDia = (dia, n) => diaMais(dataLocal(dia).getTime() + 12 * 36e5, n);
const agDomingo = dia => agDia(dia, -dataLocal(dia).getDay());
const agPrimeiro = dia => String(dia).slice(0, 8) + "01";
const agSomarMes = (dia, n) => { const d = dataLocal(dia); return diaISO(new Date(d.getFullYear(), d.getMonth() + n, 1, 12)); };
const agHoraMin = min => dois(Math.floor(min / 60)) + ":" + dois(min % 60);
/* minutos -> px da grade, e a fracao -> porcentagem, sem o ruido da conta em ponto flutuante */
const agPx = min => Math.round(min * AG_HORA_PX / 6) / 10;
const agPct = frac => Number((frac * 100).toFixed(3));

/* ---------- os eventos (conta pura) ---------- */
/* itens: qualquer iteravel de itens. diaIni e diaFim: "AAAA-MM-DD", inclusive. filtros: { lembretes, dia, prazos, blocos }
   (o que faltar vale true; o filtro blocos e so o fundo da semana: nao tira evento). Devolve [{ id, tipo, dia, ini?, fim?,
   titulo, feito, mae?, bloco? }], na ordem do dia:
   - lembrete: o `quando`, no horario, com a duracao de `minutos` (ou 30), ate 24:00 no maximo;
   - prazo: a marca "vence" no dia do prazo, sempre do proprio item;
   - bloco: a tarefa sem horario posta num bloco ({ id, dia }) entra no horario do bloco (blocosDoDia); bloco que saiu da
     grade fica sem hora, na faixa de cima. E uma Tarefa do dia (o filtro dia): o bloco poe a estrela ou o dia no mesmo dia;
   - dia: o dia marcado ou a estrela de hoje ou do futuro (a estrela velha nao), sem hora; num dia em que quem aparece tem
     hora (o lembrete dele, ou o bloco em que ele entra), ele aparece so no horario. A hora so da mae (o lembrete dela) nao
     tira o passo da vez do dia dela.
   O bloco, o dia e a estrela da mae com passo aberto vao para o passo da vez dela (com mae: o nome dela); o passo com data
   propria aparece como qualquer tarefa. A feita vem com feito: true; a repeticao so com as ocorrencias que ja sao itens. */
function eventosDaAgenda(itens, diaIni, diaFim, filtros, agoraMs = agora()) {
  const f = Object.assign({ lembretes: true, dia: true, prazos: true, blocos: true }, filtros || {});
  const todos = [...itens].filter(Boolean), porId = new Map(todos.map(i => [i.id, i])), maes = maesComPassoAberto(todos), vez = new Map();
  const hoje = diaDeAgora(agoraMs), dentro = d => !!d && d >= diaIni && d <= diaFim, vistos = new Set(), out = [];
  const daVez = id => { if (!vez.has(id)) vez.set(id, passoDaVez(id, todos)); return vez.get(id); };
  /* o dia em que o item tem hora: o do lembrete; sem lembrete, o do bloco */
  const diaComHora = x => (x.quando ? String(x.quando).slice(0, 10) : x.bloco && x.bloco.dia ? String(x.bloco.dia) : "");
  /* o dia do bloco de i, que entra no horario (sem lembrete): o lugar de quem aparece por i (ele ou o passo da vez) */
  const diaDoBloco = i => (!i.quando && i.bloco && i.bloco.dia ? String(i.bloco.dia) : "");
  const por = (x, tipo, dia, mais = {}) => {
    const chave = [tipo, x.id, dia, mais.ini || ""].join("|");
    if (vistos.has(chave)) return;
    vistos.add(chave);
    const mae = x.pai ? porId.get(x.pai) : null;
    out.push(Object.assign({ id: x.id, tipo, dia }, mais, { titulo: String(x.titulo || ""), feito: !!x.feitoEm },
      mae && mae.lista !== "lixo" ? { mae: String(mae.titulo || "") } : {}));
  };
  for (const i of todos) {
    if (!AG_LISTAS.includes(i.lista)) continue;
    if (f.lembretes && i.quando && dentro(String(i.quando).slice(0, 10))) {
      const ini = horaDoQuando(i.quando), dur = Number(i.minutos) > 0 ? Number(i.minutos) : AG_LEMBRETE_MIN;
      por(i, "lembrete", String(i.quando).slice(0, 10), { ini: agHoraMin(minDeHora(ini)), fim: agHoraMin(Math.min(AG_ATE, minDeHora(ini) + dur)) });
    }
    if (f.prazos && dentro(diaDoPrazo(i))) por(i, "prazo", diaDoPrazo(i));
    /* o lugar no tempo sem hora (bloco, dia, estrela): o da mae com passo aberto e do passo da vez */
    const x = maes.has(i.id) ? daVez(i.id) : i;
    if (!x || !f.dia) continue;  // o bloco e o dia sao Tarefas do dia; o filtro blocos so tira o fundo (agTelaSemana)
    if (dentro(diaDoBloco(i))) {
      const b = (blocosDoDia(i.bloco.dia) || []).find(y => y.id === i.bloco.id);
      por(x, "bloco", diaDoBloco(i), b ? { ini: agHoraMin(minDeHora(b.inicio)), fim: agHoraMin(minDeHora(b.fim)), bloco: String(b.nome || "") } : {});
    }
    /* os dias em que quem aparece ja tem hora: os dele, e o bloco de i que ele herdou; nunca o lembrete so da mae */
    const comHora = new Set([diaComHora(x), diaDoBloco(i)]);
    for (const dia of new Set([i.dia, i.hoje && i.hoje >= hoje ? i.hoje : null])) if (dentro(dia) && !comHora.has(dia)) por(x, "dia", dia);
  }
  return out.sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0) || (!!a.ini - !!b.ini) || String(a.ini || "").localeCompare(String(b.ini || "")) ||
    (AG_TIPOS.indexOf(a.tipo) - AG_TIPOS.indexOf(b.tipo)) || (a.feito - b.feito) || String(a.fim || "").localeCompare(String(b.fim || "")) ||
    a.titulo.localeCompare(b.titulo) || String(a.id).localeCompare(String(b.id)));
}

/* As faixas de um dia (conta pura): os eventos com ini/fim "HH:MM" voltam como copias com `de` e `ate` (minutos na grade,
   presos entre 06:00 e 24:00, com pelo menos AG_MIN_VISTO de altura: o horario de verdade continua em ini) e `faixa`/
   `faixas`: os que se cruzam (direta ou indiretamente) dividem a coluna em `faixas` partes, e cada um fica na primeira
   faixa livre. Ninguem cobre ninguem e nada some. */
function agFaixas(eventos) {
  const l = eventos.map(e => {
    const ini = minDeHora(e.ini), fim = Math.max(ini, e.fim ? minDeHora(e.fim) : ini);
    const de = Math.max(AG_DE, Math.min(ini, AG_ATE - AG_MIN_VISTO));
    return Object.assign({}, e, { de, ate: Math.min(AG_ATE, Math.max(fim, de + AG_MIN_VISTO)) });
  }).sort((a, b) => a.de - b.de || b.ate - a.ate);
  let grupo = [], fimDoGrupo = -1;
  const fechar = () => { const n = 1 + Math.max(...grupo.map(e => e.faixa)); for (const e of grupo) e.faixas = n; grupo = []; };
  for (const e of l) {
    if (grupo.length && e.de >= fimDoGrupo) fechar();
    const ocupadas = new Set(grupo.filter(x => x.ate > e.de).map(x => x.faixa));
    let k = 0;
    while (ocupadas.has(k)) k++;
    e.faixa = k;
    grupo.push(e);
    fimDoGrupo = Math.max(fimDoGrupo, e.ate);
  }
  if (grupo.length) fechar();
  return l;
}

/* ---------- o estado da sessao ---------- */
const agFiltrosPadrao = () => ({ lembretes: true, dia: true, prazos: true, blocos: true });
/* T.agenda valido: o modo, o inicio no domingo (semana) ou no dia 1 (mes) e os quatro filtros. Estragado, o de hoje. */
function agEstado() {
  const e = T.agenda;
  if (!e || (e.modo !== "semana" && e.modo !== "mes") || !AG_DATA.test(String(e.inicio))) {
    const hoje = diaDeAgora(agora());
    return (T.agenda = { modo: "semana", inicio: agDomingo(hoje), filtros: agFiltrosPadrao(), cimaAberta: false });
  }
  e.inicio = e.modo === "mes" ? agPrimeiro(e.inicio) : agDomingo(e.inicio);
  const f = e.filtros && typeof e.filtros === "object" ? e.filtros : {};
  e.filtros = Object.fromEntries(AG_FILTROS.map(([k]) => [k, f[k] !== false]));
  e.cimaAberta = e.cimaAberta === true;
  return e;
}
/* Os dias mostrados: a semana, ou as semanas inteiras do mes (5 ou 6: o mes que caberia em 4 ganha a seguinte). */
function agPeriodo(est) {
  const dias = [];
  if (est.modo === "mes") {
    const um = dataLocal(est.inicio), ultimo = diaISO(new Date(um.getFullYear(), um.getMonth() + 1, 0, 12));
    let fim = agDia(agDomingo(ultimo), 6);
    for (let d = agDomingo(est.inicio); d <= fim; d = agDia(d, 1)) dias.push(d);
    if (dias.length < 35) for (let k = 0; k < 7; k++) dias.push(fim = agDia(fim, 1));
  } else for (let k = 0; k < 7; k++) dias.push(agDia(est.inicio, k));
  return { ini: dias[0], fim: dias[dias.length - 1], dias };
}
/* "13 a 19 de dezembro", "29 de novembro a 5 de dezembro", "Dezembro de 2026"; o ano so quando nao e o de hoje */
function agRotulo(est, p, ms) {
  const anoDeHoje = new Date(ms).getFullYear();
  if (est.modo === "mes") { const d = dataLocal(est.inicio), n = HJ_MESES[d.getMonth()]; return `${n.charAt(0).toUpperCase()}${n.slice(1)} de ${d.getFullYear()}`; }
  const a = dataLocal(p.ini), z = dataLocal(p.fim), ano = d => (d.getFullYear() !== anoDeHoje ? ` de ${d.getFullYear()}` : "");
  if (a.getMonth() === z.getMonth()) return `${a.getDate()} a ${z.getDate()} de ${HJ_MESES[z.getMonth()]}${ano(z)}`;
  return `${a.getDate()} de ${HJ_MESES[a.getMonth()]}${a.getFullYear() !== z.getFullYear() ? ano(a) : ""} a ${z.getDate()} de ${HJ_MESES[z.getMonth()]}${ano(z)}`;
}

/* ---------- a tela ---------- */
function telaAgenda() {
  const est = agEstado(), ms = agora(), p = agPeriodo(est);
  return agControles(est, p, ms) + (est.modo === "mes" ? agTelaMes(est, p, ms) : agTelaSemana(est, p, ms));
}
function agControles(est, p, ms) {
  const semana = est.modo === "semana";
  const seta = (v, nome, sinal) => `<button type="button" class="bt leve ag-seta" data-acao="agenda-passo" data-v="${v}" aria-label="${nome}">${sinal}</button>`;
  /* Blocos da grade e so o fundo da Semana: no Mes nao mudaria nada, entao nao aparece (o valor fica em T.agenda.filtros) */
  const filtros = AG_FILTROS.filter(([k]) => semana || k !== "blocos").map(([k, nome]) => `<button type="button" class="pilula" data-acao="agenda-filtro" data-v="${k}" aria-pressed="${!!est.filtros[k]}">${nome}</button>`).join("");
  return `<div class="ag-topo">${pilulas(AG_MODOS, est.modo, "agenda-modo", "agendamodo")}` +
    `<div class="ag-per"><b class="ag-rotulo">${esc(agRotulo(est, p, ms))}</b>${seta("-1", semana ? "Semana anterior" : "Mês anterior", "‹")}` +
    `<button type="button" class="bt ag-hoje" data-acao="agenda-hoje" aria-label="Ir para hoje">Hoje</button>${seta("1", semana ? "Próxima semana" : "Próximo mês", "›")}</div>` +
    `<div class="trilho ag-filtros" role="group" aria-label="O que mostrar">${filtros}${ajuda("agenda")}</div></div>`;
}
/* o que o leitor de tela diz do item (a cor e o lugar nao dizem sozinhos) */
function agNome(e) {
  const tipo = e.tipo === "lembrete" ? `Lembrete, ${e.ini} a ${e.fim}` : e.tipo === "prazo" ? "Vence"
    : e.tipo === "bloco" ? `No bloco${e.bloco ? " " + e.bloco : ""}${e.ini ? `, ${e.ini} a ${e.fim}` : ""}` : "Tarefa do dia";
  return `${tipo}: ${e.titulo || "(sem título)"}${e.mae != null ? ` (passo de ${e.mae || "(sem título)"})` : ""}${e.feito ? ", concluída" : ""}`;
}
/* Um item da semana: na grade (com de/ate/faixa, posicionado) ou na faixa de cima. Em cima do titulo, a hora ou "vence"
   e o nome da mae (o passo da vez). */
function agBotao(e) {
  const pos = e.de != null ? ` style="top:${agPx(e.de - AG_DE)}px;height:${agPx(e.ate - e.de)}px;left:${agPct(e.faixa / e.faixas)}%;width:${agPct(1 / e.faixas)}%"` : "";
  const hora = e.tipo === "prazo" ? "vence" : e.ini || "";
  return `<button type="button" class="ag-ev ${e.tipo}${e.feito ? " feito" : ""}" data-acao="editar" data-id="${esc(e.id)}"${pos} aria-label="${esc(agNome(e))}">` +
    (hora ? `<span class="ag-ev-h">${hora}</span>` : "") + (e.mae != null ? `<span class="ag-ev-m">↳ ${esc(e.mae) || "(sem título)"}</span>` : "") +
    `<span class="ag-ev-t">${esc(e.titulo) || "(sem título)"}</span></button>`;
}
/* o bloco da grade ao fundo da coluna, preso entre 06:00 e 24:00 */
function agFundo(b) {
  const ini = Math.max(AG_DE, minDeHora(b.inicio)), fim = Math.min(AG_ATE, minDeHora(b.fim));
  return fim > ini ? `<div class="ag-bloco" style="top:${agPx(ini - AG_DE)}px;height:${agPx(fim - ini)}px"><span>${esc(b.nome)}</span></div>` : "";
}
/* O rotulo do '+N' da faixa recolhida, para o leitor de tela: quantos itens ficam escondidos e de que dia (ex.: "quarta, 16") */
const agRotuloMais = (n, dia) => `Mostrar mais ${n} ${n === 1 ? "item" : "itens"} de ${DIAS_DA_SEMANA[dataLocal(dia).getDay()]}, ${dataLocal(dia).getDate()}`;
/* A faixa sem horario de um dia: ate 2 itens aparecem sempre; com 3 ou mais, recolhida mostra o primeiro e '+N', aberta
   mostra todos e o '▴' que recolhe. */
function agFaixaCima(d, aberta) {
  if (d.cima.length < 3) return d.cima.map(agBotao).join("");
  const mais = (v, aria, exp, txt) => `<button type="button" class="ag-mais-cima" data-acao="agenda-cima" data-v="${v}" aria-expanded="${exp}" aria-label="${aria}">${txt}</button>`;
  return aberta ? d.cima.map(agBotao).join("") + mais("fechar", "Recolher os itens sem horário", "true", "▴")
    : agBotao(d.cima[0]) + mais("abrir", agRotuloMais(d.cima.length - 1, d.dia), "false", `+${d.cima.length - 1}`);
}
/* A semana: o cabecalho dos dias e a faixa "dia inteiro" ficam presos no alto; a coluna das horas, na esquerda. */
function agTelaSemana(est, p, ms) {
  const hoje = diaDeAgora(ms), ev = eventosDaAgenda(PV.itens.values(), p.ini, p.fim, est.filtros, ms), agoraMin = minDeAgora(ms);
  const dias = p.dias.map(dia => {
    const l = ev.filter(e => e.dia === dia), grade = agFaixas(l.filter(e => e.ini));
    return { dia, cima: l.filter(e => !e.ini), grade, faixas: Math.max(1, ...grade.map(e => e.faixas)), hoje: dia === hoje };
  });
  const cab = dias.map(d => { const dt = dataLocal(d.dia); return `<div class="ag-cab${d.hoje ? " hoje" : ""}"><small>${SEM_ABREV[dt.getDay()]}</small><b>${dt.getDate()}</b></div>`; }).join("");
  const cima = dias.map(d => `<div class="ag-diainteiro${d.hoje ? " hoje" : ""}">${agFaixaCima(d, est.cimaAberta)}</div>`).join("");
  const horas = Array.from({ length: (AG_ATE - AG_DE) / 60 }, (_, k) => `<span class="ag-h" style="top:${k * AG_HORA_PX}px">${k + AG_DE / 60}h</span>`).join("");
  const colunas = dias.map(d => {
    const fundo = est.filtros.blocos ? (blocosDoDia(d.dia) || []).map(agFundo).join("") : "";
    const linha = d.hoje && agoraMin >= AG_DE ? `<i class="ag-agora" style="top:${agPx(agoraMin - AG_DE)}px" aria-hidden="true"></i>` : "";
    return `<div class="ag-col${d.hoje ? " hoje" : ""}" data-col="${d.dia}">${fundo}${d.grade.map(agBotao).join("")}${linha}</div>`;
  }).join("");
  const vista = "semana:" + p.ini;
  agAcertarRolagem(vista, ms);
  return `<div class="ag-semana"><div class="ag-rolo" data-vista="${vista}">` +
    `<div class="ag-tabela" style="grid-template-columns:var(--ag-calha) ${dias.map(d => `minmax(${d.faixas * AG_LARGURA}px, 1fr)`).join(" ")}">` +
    `<div class="ag-canto" aria-hidden="true"></div>${cab}<div class="ag-calha-dia"><span class="ag-oculto">Dia inteiro</span></div>${cima}` +
    `<div class="ag-horas" aria-hidden="true">${horas}</div>${colunas}</div></div></div>`;
}
/* A grade da semana rola por dentro. Ao abrir (ou ao trocar de semana) ela vai para uma hora antes da hora atual e mostra
   a coluna de hoje; o desenho que refaz a mesma semana (um dado que mudou) a deixa onde ele estava. A grade velha e lida
   antes de o desenho a trocar; a nova e acertada logo depois dele, antes de o navegador pintar. */
function agAcertarRolagem(vista, ms) {
  const achar = () => (typeof document !== "undefined" && typeof document.querySelector === "function" ? document.querySelector(".ag-rolo") : null);
  const velha = achar(), antes = velha && velha.dataset && velha.dataset.vista === vista ? { top: velha.scrollTop, left: velha.scrollLeft } : null;
  Promise.resolve().then(() => {
    const r = achar();
    if (!r || !r.dataset || r.dataset.vista !== vista) return;
    if (antes) { r.scrollTop = antes.top; r.scrollLeft = antes.left; return; }
    r.scrollTop = Math.max(0, agPx(minDeAgora(ms) - AG_DE) - AG_HORA_PX);
    const col = typeof r.querySelector === "function" ? r.querySelector(".ag-col.hoje") : null;
    if (col && col.offsetLeft + col.offsetWidth > r.clientWidth) r.scrollLeft = col.offsetLeft + col.offsetWidth - r.clientWidth;
  });
}
/* um item do mes numa linha: a hora ou "vence" na frente */
function agCurto(e) {
  const t = esc(e.titulo) || "(sem título)";
  return e.tipo === "prazo" ? `vence ${t}` : e.ini ? `${e.ini} ${t}` : e.mae != null ? `↳ ${t}` : t;
}
/* O mes: cada dia e um botao que abre a semana dele, com ate 3 itens e "+N". */
function agTelaMes(est, p, ms) {
  const hoje = diaDeAgora(ms), mes = est.inicio.slice(0, 7), ev = eventosDaAgenda(PV.itens.values(), p.ini, p.fim, est.filtros, ms);
  const dias = p.dias.map(dia => {
    const l = ev.filter(e => e.dia === dia), d = dataLocal(dia);
    const itens = l.slice(0, AG_MES_MAX).map(e => `<span class="ag-mi ${e.tipo}${e.feito ? " feito" : ""}">${agCurto(e)}</span>`).join("");
    const mais = l.length > AG_MES_MAX ? `<span class="ag-mais">+${l.length - AG_MES_MAX}</span>` : "";
    return `<button type="button" class="ag-mdia${dia.slice(0, 7) !== mes ? " fora" : ""}${dia === hoje ? " hoje" : ""}" data-acao="agenda-dia" data-dia="${dia}">` +
      `<b class="ag-mn"><span class="ag-oculto">${SEM_ABREV[d.getDay()]} </span>${d.getDate()}</b>${itens}${mais}</button>`;
  }).join("");
  return `<div class="ag-mes"><div class="ag-mgrade">${SEM_ABREV.map(n => `<span class="ag-mcab" aria-hidden="true">${n}</span>`).join("")}${dias}</div></div>`;
}

registrarAcoes({
  /* Semana -> Mes: o mes de hoje, se hoje esta na semana; senao, o mes do meio da semana. Mes -> Semana: a semana de hoje,
     se hoje esta no mes; senao, a semana do dia 1. */
  "agenda-modo"(d) {
    const est = agEstado(), para = d && d.v === "mes" ? "mes" : "semana", hoje = diaDeAgora(agora());
    if (para !== est.modo) {
      if (para === "mes") est.inicio = agPrimeiro(hoje >= est.inicio && hoje <= agDia(est.inicio, 6) ? hoje : agDia(est.inicio, 3));
      else est.inicio = agDomingo(hoje.slice(0, 7) === est.inicio.slice(0, 7) ? hoje : est.inicio);
      est.modo = para;
    }
    desenhar();
  },
  /* v: -1 anda uma semana (ou um mes) para tras; 1, para a frente */
  "agenda-passo"(d) {
    const est = agEstado(), n = d && Number(d.v) < 0 ? -1 : 1;
    est.inicio = est.modo === "mes" ? agSomarMes(est.inicio, n) : agDia(est.inicio, 7 * n);
    desenhar();
  },
  "agenda-hoje"() {
    const est = agEstado(), hoje = diaDeAgora(agora());
    est.inicio = est.modo === "mes" ? agPrimeiro(hoje) : agDomingo(hoje);
    desenhar();
  },
  "agenda-filtro"(d) {
    const est = agEstado(), k = d && d.v;
    if (!AG_FILTROS.some(([v]) => v === k)) return;
    est.filtros[k] = !est.filtros[k];
    desenhar();
  },
  /* a faixa sem horario da semana: v "abrir" mostra todos os itens de todos os dias, "fechar" recolhe */
  "agenda-cima"(d) {
    const v = d && d.v;
    if (v !== "abrir" && v !== "fechar") return;
    agEstado().cimaAberta = v === "abrir";
    desenhar();
  },
  /* o dia tocado no mes abre a semana dele */
  "agenda-dia"(d) {
    const dia = String((d && d.dia) || "").slice(0, 10);
    if (!AG_DATA.test(dia)) return;
    const est = agEstado();
    est.modo = "semana";
    est.inicio = agDomingo(dia);
    desenhar();
  },
});
