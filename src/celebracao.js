// celebracao.js: regras puras das celebracoes: nivel, sequencia de dias, milhas do dia. Sem DOM e sem PV: tudo vem por argumento.
const NIVEIS = { passo: 1, tarefa: 2, dia: 3, escala: 3, plano: 5, processo: 4, entrada: 3 };

const celDiaDe = ms => { const d = new Date(ms), z = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
const celDiasEntre = (a, b) => { const f = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 864e5); };
const celMilhas = i => (typeof milhasDe === "function" ? milhasDe(i) : 250);
const celFeitaHoje = (i, hojeISO) => !!i.feitoEm && celDiaDe(i.feitoEm) === hojeISO;
/* Aberta e dela hoje: a estrela de hoje, o dia marcado ou o lembrete de hoje. */
const celDeHoje = (i, hojeISO) => !i.feitoEm && (!!i.hoje && (i.hoje === true || String(i.hoje) <= hojeISO) || i.dia === hojeISO || String(i.quando || "").startsWith(hojeISO));

/* A sequencia de dias seguidos com algo feito: dia seguinte soma, o mesmo dia fica, buraco volta a 1. */
function atualizarSequencia(cfg, hojeISO) {
  const s = cfg && cfg.sequencia;
  if (!s || !s.dia) return { dia: hojeISO, dias: 1 };
  const d = celDiasEntre(s.dia, hojeISO);
  if (d === 0) return { dia: s.dia, dias: s.dias };
  return { dia: hojeISO, dias: d === 1 ? (s.dias || 0) + 1 : 1 };
}
const milhasDoDia = (itens, hojeISO) => [...itens].filter(i => celFeitaHoje(i, hojeISO)).reduce((t, i) => t + celMilhas(i), 0);
const ultimaDoDia = (itens, hojeISO) => {
  const todos = [...itens];
  return todos.some(i => celFeitaHoje(i, hojeISO)) && !todos.some(i => celDeHoje(i, hojeISO));
};
