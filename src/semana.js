"use strict";
/* semana.js: as regras puras de Amanha e Semana. Sem tela e sem gravar: quais tarefas caem em cada dia, quanto custam
   contra o tempo livre da grade e os campos que levam uma tarefa para outro dia. A tela e o telas-semana.js.
   Nenhum campo novo: Amanha e Semana sao so leituras do mesmo modelo (dia, quando, bloco, hoje, prazo). */

const SEM_DIAS = 7;
/* uma tarefa sem horario e sem a estrela vale 30 min na conta do dia (a mesma conta do congestionamento) */
const SEM_MINUTOS_PADRAO = 30;

/* Os sete dias da semana, de hoje a hoje+6, como "AAAA-MM-DD". */
const semDiasDaSemana = agoraMs => Array.from({ length: SEM_DIAS }, (_, k) => diaMais(agoraMs, k));

const semAberta = i => !!i && !i.feitoEm && ATIVAS.includes(i.lista) && i.lista !== "referencia";

/* A tarefa cai no dia D? Hoje vale a regra do Hoje (a estrela de hoje manda; o prazo que chegou puxa). Um dia que ainda
   nao chegou olha so o que foi marcado nele: o dia, o lembrete, o bloco, a estrela e o prazo. A estrela velha nao conta. */
function semCaiNoDia(i, D, agoraMs) {
  if (String(i.quando || "").slice(0, 10) === D || (i.bloco && i.bloco.dia === D) || diaDoPrazo(i) === D) return true;
  if (D === diaDeAgora(agoraMs)) return marcadaParaHojeEm(i, D) || prazoPuxaParaHoje(i, agoraMs) || (!!i.quando && String(i.quando).slice(0, 10) < D);
  return i.dia === D || i.hoje === D;
}

/* As abertas do dia: primeiro as sem horario (sapo e pontos, a regra da fila), depois as com horario, na ordem do relogio.
   comPassos (Amanha): a regra do Hoje para os passos (deHojeComPassos, dados.js), no dia pedido: a tarefa com passo aberto
   sai e o passo da vez entra quando ela cai no dia. A Semana fica sem: la se move a mae, e o dia dela e o que os passos
   herdam. */
function semTarefasDoDia(itens, diaISO, agoraMs, comPassos = false) {
  const dia = String(diaISO).slice(0, 10), todos = [...itens], cai = i => semCaiNoDia(i, dia, agoraMs);
  const caem = todos.filter(i => semAberta(i) && (comPassos ? deHojeComPassos(i, cai, todos, dia) : cai(i)));
  const soltas = ordenarPorPontos(caem.filter(i => !i.quando), agoraMs);
  const comHora = caem.filter(i => i.quando).sort((a, b) => String(a.quando).localeCompare(String(b.quando)) || (a.criado - b.criado));
  return [...soltas, ...comHora];
}

/* O que o dia pede e o que cabe: minutos das tarefas (30 quando nao tem) contra o tempo livre dos blocos de tarefas.
   Dia sem grade (fim de semana) vale o livreSemGrade (2 h). Hoje conta so o que ainda resta do dia. */
function semCargaDoDia(diaISO, agoraMs, comPassos = false) {
  const dia = String(diaISO).slice(0, 10), l = livreNoDia(dia, agoraMs);
  const minutos = semTarefasDoDia(PV.itens.values(), dia, agoraMs, comPassos).reduce((s, i) => s + (Number(i.minutos) || SEM_MINUTOS_PADRAO), 0);
  const livre = l.geral + Object.values(l.porContexto).reduce((s, v) => s + v, 0);
  return { minutos, livre, lotado: minutos > livre };
}

/* Os campos a gravar para levar `i` ao dia D. Nunca muda `i`. Com lembrete: a mesma hora no dia novo, e a estrela segue
   (estrelaNoDia); o dia e o bloco velhos saem para a tarefa nao ficar nas duas colunas. Sem lembrete: o dia, a estrela
   so se D for hoje (a de antes cai) e o bloco solto. */
function semMoverParaDia(i, diaISO, agoraMs) {
  const D = String(diaISO).slice(0, 10), hoje = diaDeAgora(agoraMs);
  if (!i.quando) return { dia: D, hoje: D === hoje ? D : null, bloco: null };
  const campos = { quando: D + (String(i.quando).length >= 16 ? String(i.quando).slice(10, 16) : "") };
  estrelaNoDia(i, campos);
  if (i.dia) campos.dia = D;
  if (i.bloco && i.bloco.dia !== D) campos.bloco = null;
  return campos;
}

/* "Sem dia": as proximas abertas sem nenhuma data (nem dia, lembrete, bloco, estrela ou prazo), pelos pontos. */
function semSemDia(itens, agoraMs) {
  const semData = i => !i.dia && !i.quando && !i.bloco && !i.hoje && !diaDoPrazo(i);
  return ordenarPorPontos([...itens].filter(i => semAberta(i) && i.lista === "proximas" && semData(i)), agoraMs);
}
