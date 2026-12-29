"use strict";
/* desempenho.js: as contas da Performance (5.4), so contas, sem tela. Quantas tarefas foram concluidas hoje, na semana
   (segunda a domingo) e no mes, cada uma ao lado do periodo anterior ate o mesmo ponto, e quantas estao atrasadas
   agora. Os dias e as horas sao os de Sao Paulo, qualquer que seja o fuso do aparelho. A tela e o MCP usam as mesmas. */

/* ---------- o relogio de Sao Paulo ---------- */
let spFormato = null;  // um so Intl.DateTimeFormat, criado na primeira conta
/* O relogio de parede de Sao Paulo no instante ms: mes de 1 a 12, semana 0 = domingo. */
function spPartes(ms) {
  spFormato = spFormato || new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const p = {};
  for (const x of spFormato.formatToParts(ms)) p[x.type] = Number(x.value);
  return { ano: p.year, mes: p.month, dia: p.day, hora: p.hour, minuto: p.minute, segundo: p.second,
    semana: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() };
}
/* O inverso: o instante em que Sao Paulo marca essa data e hora. Dia e mes fora da faixa andam no calendario (dia 0 =
   o ultimo do mes anterior). Chuta -03:00 e acerta uma vez pelo que o spPartes mostrar. */
function msDeSP(ano, mes, dia, hora = 0, minuto = 0, segundo = 0) {
  const parede = Date.UTC(ano, mes - 1, dia, hora, minuto, segundo), chute = parede + 3 * 3600000, p = spPartes(chute);
  return chute + parede - Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo);
}
/* { hoje, semana, mes }, cada um { de, ate, antesDe, antesAte } em ms, pontas inclusive. O anterior vai ate o mesmo dia
   e hora; no mes, para no ultimo instante do mes anterior (31/03 contra fevereiro). */
function periodosSP(ms) {
  const p = spPartes(ms), resto = ((ms % 1000) + 1000) % 1000;
  const mesmaHora = (mes, dia) => msDeSP(p.ano, mes, dia, p.hora, p.minuto, p.segundo) + resto;
  const periodo = (mes, dia, mesAntes, diaAntes) => ({ de: msDeSP(p.ano, mes, dia), ate: ms, antesDe: msDeSP(p.ano, mesAntes, diaAntes) });
  const segunda = p.dia - (p.semana + 6) % 7;
  const hoje = periodo(p.mes, p.dia, p.mes, p.dia - 1), semana = periodo(p.mes, segunda, p.mes, segunda - 7), mes = periodo(p.mes, 1, p.mes - 1, 1);
  hoje.antesAte = mesmaHora(p.mes, p.dia - 1);
  semana.antesAte = mesmaHora(p.mes, p.dia - 7);
  mes.antesAte = Math.min(mesmaHora(p.mes - 1, p.dia), mes.de - 1);
  return { hoje, semana, mes };
}

/* ---------- de que tipo e a tarefa ---------- */
/* O plano da tarefa: o dela (se ainda existe) ou, no passo de uma tarefa (passos.js), o da mae. */
function planoVivoDe(i) {
  const p = i && i.plano ? PV.planos.get(i.plano) : null;
  if (p) return p;
  const mae = i && !i.plano ? maeDe(i) : null;
  return (mae && mae.plano && PV.planos.get(mae.plano)) || null;
}
/* Um tipo so por tarefa: a rotina (ehRotina, recorrencia.js) e rotina mesmo sendo de um plano. */
const tipoDaTarefa = i => (ehRotina(i) ? "rotina" : planoVivoDe(i) ? "plano" : "avulsa");

/* ---------- atrasada ---------- */
const SEM_ATRASO = ["lixo", "feito", "colecao", "referencia"];
const diaDeSP = ms => { const p = spPartes(ms); return `${p.ano}-${dois(p.mes)}-${dois(p.dia)}`; };
const passouDoDia = (i, hojeISO) => !i.feitoEm && !SEM_ATRASO.includes(i.lista) &&
  [i.prazo, i.dia].some(v => { const d = String(v || "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < hojeISO; });
/* Aberta, com o prazo ou o dia antes de hoje em Sao Paulo. */
const atrasadaAgora = (i, ms) => !!i && passouDoDia(i, diaDeSP(ms));

/* ---------- a conta ---------- */
const PERIODOS_DA_CONTA = ["hoje", "semana", "mes"];
const contaZerada = () => ({ hoje: { n: 0, antes: 0 }, semana: { n: 0, antes: 0 }, mes: { n: 0, antes: 0 } });
function somarNaConta(conta, marcas) {
  for (const [periodo, campo] of marcas) conta[periodo][campo]++;
}
/* A linha de uma area ou lista (criada na primeira tarefa dela). */
function somarNaLinha(linhas, id, nome, marcas) {
  if (!linhas.has(id)) linhas.set(id, Object.assign({ id, nome: nome() }, contaZerada()));
  somarNaConta(linhas.get(id), marcas);
}
/* Mais feitas no mes primeiro, no empate pelo nome; "Sem area" (id null) sempre no fim. */
const linhasEmOrdem = linhas => [...linhas.values()].sort((a, b) =>
  ((a.id === null) - (b.id === null)) || (b.mes.n - a.mes.n) || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
/* itens: qualquer iteravel (a tela junta PV.itens e PV.arquivo). O id repetido vale uma vez, a primeira copia. Conta a
   concluida (contaComoFeita) fora do lixo, a mae com passos tambem. Devolve { planos, geral, atrasadas, porArea,
   porLista }: cada conta e { hoje, semana, mes } de { n, antes }; porArea e porLista tem { planos, geral }, so com as
   linhas que tem algum numero. */
function desempenhoDe(itens, ms) {
  const periodos = periodosSP(ms), hojeISO = diaDeSP(ms), vistos = new Set();
  const listas = new Map(listasVisiveis().map(l => [l.id, l]));
  const planos = contaZerada(), geral = contaZerada();
  const area = { planos: new Map(), geral: new Map() }, lista = { planos: new Map(), geral: new Map() };
  let atrasadas = 0;
  for (const i of itens) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (passouDoDia(i, hojeISO)) atrasadas++;
    if (!contaComoFeita(i) || i.lista === "lixo") continue;
    const feito = Number(i.feitoEm), marcas = [];
    for (const k of PERIODOS_DA_CONTA) {
      const p = periodos[k];
      if (feito >= p.de && feito <= p.ate) marcas.push([k, "n"]);
      else if (feito >= p.antesDe && feito <= p.antesAte) marcas.push([k, "antes"]);
    }
    if (!marcas.length) continue;
    /* o passo sem area propria fica na da mae (que pode vir do plano dela) */
    const rota = rotaDoItem(i) || rotaDoItem(maeDe(i)) || null, nomeDaRota = () => (rota ? rotaPorId(rota).nome : "Sem área");
    const daLista = listaDoItemEm(i, listas), temLista = daLista !== "" && daLista !== LISTA_UMDIA;
    for (const [chave, conta] of tipoDaTarefa(i) === "plano" ? [["planos", planos], ["geral", geral]] : [["geral", geral]]) {
      somarNaConta(conta, marcas);
      somarNaLinha(area[chave], rota, nomeDaRota, marcas);
      if (temLista) somarNaLinha(lista[chave], daLista, () => listas.get(daLista).nome, marcas);
    }
  }
  const emOrdem = q => ({ planos: linhasEmOrdem(q.planos), geral: linhasEmOrdem(q.geral) });
  return { planos, geral, atrasadas, porArea: emOrdem(area), porLista: emOrdem(lista) };
}
/* A seta ao lado do numero: fez mais, fez menos ou igual ao periodo anterior. */
const setaDe = ({ n, antes }) => (n > antes ? "↑" : n < antes ? "↓" : "=");

/* ---------- o arquivo que a conta precisa ---------- */
/* Desde quando: o comeco do periodo anterior mais velho (o mes passado). A tela e o MCP pedem ao banco tudo o que mudou
   desde entao (buscarArquivo com desde, nuvem.js), e nao os 500 mais recentes: a concluida sempre tem mudado >= feitoEm. */
const desdeDoDesempenho = ms => { const p = periodosSP(ms); return Math.min(...PERIODOS_DA_CONTA.map(k => p[k].antesDe)); };
/* A leitura parou no limite de paginas (PV.arquivoJanela.completo = false): a tela e o MCP dizem isto. */
const DESEMPENHO_INCOMPLETO = "Números podem estar incompletos: não consegui ler todas as concluídas do mês passado.";
