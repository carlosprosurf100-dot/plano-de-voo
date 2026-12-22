// celebracao.js: regras puras das celebracoes: nivel, sequencia de dias, milhas do dia. Sem DOM e sem PV: tudo vem por argumento.
const NIVEIS = { passo: 1, tarefa: 2, dia: 3, escala: 3, plano: 5, processo: 4, entrada: 3 };

const celDiaDe = ms => { const d = new Date(ms), z = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
const celDiasEntre = (a, b) => { const f = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 864e5); };
const celMilhas = (i, maes) => (typeof milhasVoadas === "function" ? milhasVoadas(i, maes) : 50);
const celFeitaHoje = (i, hojeISO) => !!i.feitoEm && i.lista !== "colecao" && celDiaDe(i.feitoEm) === hojeISO;
/* Aberta e de hoje pela regra do app (ehDeHojeEm, dados.js): estrela, dia, prazo que chegou, lembrete adiado. */
const celDeHoje = (i, hojeISO) => !i.feitoEm && ehDeHojeEm(i, hojeISO);

/* A sequencia de dias seguidos com algo feito: dia seguinte soma, o mesmo dia fica, buraco volta a 1. */
function atualizarSequencia(cfg, hojeISO) {
  const s = cfg && cfg.sequencia;
  if (!s || !s.dia) return { dia: hojeISO, dias: 1 };
  const d = celDiasEntre(s.dia, hojeISO);
  if (d === 0) return { dia: s.dia, dias: s.dias };
  return { dia: hojeISO, dias: d === 1 ? (s.dias || 0) + 1 : 1 };
}
/* As maes saem de `itens` mesmo: os passos concluidos ficam la ate a mae ser arquivada com eles. */
const milhasDoDia = (itens, hojeISO) => {
  const todos = [...itens], maes = typeof idsDeMaes === "function" ? idsDeMaes(todos) : undefined;
  return todos.filter(i => celFeitaHoje(i, hojeISO)).reduce((t, i) => t + celMilhas(i, maes), 0);
};
const ultimaDoDia = (itens, hojeISO) => {
  const todos = [...itens];
  return todos.some(i => celFeitaHoje(i, hojeISO)) && !todos.some(i => celDeHoje(i, hojeISO));
};
