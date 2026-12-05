"use strict";
/* A grade de slots: o dia tipico em blocos, so como referencia (avisa, nao manda no dia), e o
   congestionamento: os prazos dos proximos 14 dias cabem no tempo livre? So contas, sem tela e sem banco.
   Bloco: { inicio:"HH:MM", fim:"HH:MM", nome, tipo:"rotina"|"agenda"|"tarefas", contextos:[ids] }.
   cfg["grade.<getDay>"]: ausente = a de fabrica de segunda a sexta; [] ou null = sem grade nesse dia. */

const GRADE_DE_FABRICA = [
  { inicio: "07:00", fim: "09:00", nome: "Rotina pessoal", tipo: "rotina", contextos: [] },
  { inicio: "09:00", fim: "12:00", nome: "Rotina e agenda do trabalho", tipo: "agenda", contextos: [] },
  { inicio: "12:00", fim: "14:30", nome: "Escola e almoço", tipo: "tarefas", contextos: ["carro"] },
  { inicio: "14:30", fim: "16:30", nome: "Agenda e tarefas", tipo: "tarefas", contextos: [] },
  { inicio: "16:30", fim: "17:00", nome: "Rotina", tipo: "rotina", contextos: [] },
];
const DIAS_DA_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/* Data "AAAA-MM-DD" -> Date local do meio-dia-zero (sem desvio de fuso). */
function dataLocal(dataISO) {
  const [a, m, d] = String(dataISO).slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d);
}
const minDeHora = hhmm => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + (m || 0); };

function gradeDoDia(dataISO) {
  const dow = dataLocal(dataISO).getDay(), cfg = PV.cfg || {}, chave = "grade." + dow;
  if (chave in cfg && (cfg[chave] === null || Array.isArray(cfg[chave]))) {
    return cfg[chave] && cfg[chave].length ? cfg[chave] : null;
  }
  return dow >= 1 && dow <= 5 ? GRADE_DE_FABRICA : null;
}

function blocoNaHora(quandoISO) {
  const grade = gradeDoDia(String(quandoISO).slice(0, 10)), hora = String(quandoISO).slice(11, 16);
  if (!grade || hora.length < 5) return null;
  const t = minDeHora(hora);
  return grade.find(b => minDeHora(b.inicio) <= t && t < minDeHora(b.fim)) || null;
}

function avisoDaGrade(quandoISO, contexto) {
  const b = blocoNaHora(quandoISO);
  if (!b) return "";
  const hora = String(quandoISO).slice(11, 16), ctxs = b.contextos || [];
  if (ctxs.length) {
    if (ctxs.includes(contexto)) return "";
    const nomes = ctxs.map(c => (CONTEXTOS.find(x => x[0] === c) || [c, c])[1]);
    return `${hora} cai em ${b.nome}: ali só cabe tarefa ${nomes.join(" ou ")}`;
  }
  return b.tipo === "rotina" || b.tipo === "agenda" ? `${hora} cai em ${b.nome}` : "";
}

/* Minutos livres do dia: os blocos "tarefas". `porContexto` e indexado pelo CONJUNTO de contextos do bloco
   ("carro" ou "carro|casa"), para um bloco compartilhado nao contar uma vez por contexto. Hoje conta so o que vem depois de agoraMs. */
function livreNoDia(dataISO, agoraMs) {
  const hoje = dataISO === diaDeAgora(agoraMs), a = new Date(agoraMs);
  const desde = hoje ? a.getHours() * 60 + a.getMinutes() : 0;
  const grade = gradeDoDia(dataISO), out = { geral: 0, porContexto: {} };
  if (!grade) {
    const cru = (PV.cfg || {}).livreSemGrade, h = cru == null ? 2 : Number(cru);
    out.geral = Math.max(0, Math.min((Number.isFinite(h) && h >= 0 ? h : 2) * 60, 1440 - desde));
    return out;
  }
  for (const b of grade) {
    if (b.tipo !== "tarefas") continue;
    const min = Math.max(0, minDeHora(b.fim) - Math.max(minDeHora(b.inicio), desde));
    if (!min) continue;
    const ctxs = b.contextos || [];
    if (!ctxs.length) out.geral += min;
    else { const k = ctxs.slice().sort().join("|"); out.porContexto[k] = (out.porContexto[k] || 0) + min; }
  }
  return out;
}

/* O primeiro dia (de hoje a hoje+13) em que o esforco das tarefas com prazo passa do tempo livre. */
function congestionamento(agoraMs) {
  const hoje = new Date(agoraMs);
  const tarefas = [...PV.itens.values()].filter(i => !i.feitoEm && (i.lista === "entrada" || i.lista === "proximas") && diaDoPrazo(i));
  const esf = i => i.minutos || 30;
  let geral = 0;
  const livrePorCtx = {};
  for (let k = 0; k < 14; k++) {
    const dia = diaISO(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + k));
    const l = livreNoDia(dia, agoraMs);
    geral += l.geral;
    for (const c in l.porContexto) livrePorCtx[c] = (livrePorCtx[c] || 0) + l.porContexto[c];
    const due = tarefas.filter(i => diaDoPrazo(i) <= dia);
    const E = due.reduce((s, i) => s + esf(i), 0);
    let soma = 0;
    const emAlgum = new Set();
    for (const k in livrePorCtx) {
      const cs = k.split("|");
      cs.forEach(c => emAlgum.add(c));
      soma += Math.min(livrePorCtx[k], due.filter(i => cs.includes(i.contexto)).reduce((s, i) => s + esf(i), 0));
    }
    /* conjuntos que se cruzam nunca contam os minutos de uma tarefa duas vezes */
    const C = geral + Math.min(soma, due.filter(i => emAlgum.has(i.contexto)).reduce((s, i) => s + esf(i), 0));
    if (E > C) {
      const itens = due.slice().sort((a, b) => (esf(b) - esf(a)) || (milhasDe(a) - milhasDe(b)) || (a.criado - b.criado));
      return { ate: dia, esforco: E, livre: C, itens, semEstimativa: due.filter(i => !i.minutos).length };
    }
  }
  return null;
}

function fmtHoras(min) {
  min = Math.round(min);
  if (min < 60) return min + " min";
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : h + "h";
}

function nomeDoDia(dataISO) {
  const hoje = new Date(), f = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const dif = Math.round((f(dataLocal(dataISO)) - f(hoje)) / 864e5);
  if (dif === 0) return "hoje";
  if (dif === 1) return "amanhã";
  if (dif >= 2 && dif <= 6) return DIAS_DA_SEMANA[dataLocal(dataISO).getDay()];
  const [, m, d] = String(dataISO).slice(0, 10).split("-");
  return `${d}/${m}`;
}

const textoDoCongestionamento = c =>
  "Congestionamento: " + fmtHoras(c.esforco) + " de tarefas com prazo até " + nomeDoDia(c.ate) + ", e você tem " + fmtHoras(c.livre) + " livres até lá";
