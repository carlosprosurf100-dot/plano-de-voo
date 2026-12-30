"use strict";
/* Avisos antes da tarefa ("10, 5 e 1 dia antes"), sem tela e sem rede (testados em testes/antecipados.test.mjs).

   - A tarefa guarda so os dias, em `avisarAntes`. A data de onde se conta (a ancora) e o quando, o dia
     ou o prazo, nesta ordem; a hora e a do quando, senao a do prazo, senao 9h.
   - Id do aviso = tarefa + ":av" + dias + ":" + ancora. Mudou a data, sao outros avisos.
   - Respostas = Map "id@momento" -> { resposta, ate }. "adiado" com `ate` leva o aviso para outro momento;
     qualquer outra resposta e "ja vi". Um Set das chaves tambem serve: achou, esta visto.
   - No dia da tarefa (e depois) os avisos antes nao aparecem nem tocam. */

const AVISAR_ANTES = { min: 1, max: 365, quantos: 5 };
const AVISAR_RAPIDOS = [1, 5, 10];
const SEMANA_DO_AVISO = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MAX_ADIAMENTOS = 50;  // trava de seguranca: um adiamento que aponta para si mesmo nao prende a tela
const ID_DE_AVISO = /^(.+):av(\d{1,3}):(\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?)$/;

/* ---------- os dias ---------- */
const diaDeAvisoValido = v => inteiro(v, AVISAR_ANTES.min, AVISAR_ANTES.max);
function normalizarAvisarAntes(v) {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter(diaDeAvisoValido))].sort((a, b) => b - a).slice(0, AVISAR_ANTES.quantos);
}
function erroDoAvisarAntes(v) {
  if (v === undefined || v === null) return "";
  if (!Array.isArray(v) || !v.every(diaDeAvisoValido)) return `Use de ${AVISAR_ANTES.min} a ${AVISAR_ANTES.max} dias.`;
  return new Set(v).size > AVISAR_ANTES.quantos ? `No máximo ${AVISAR_ANTES.quantos} avisos por tarefa.` : "";
}

/* ---------- data, hora e id ---------- */
const ancoraDoAviso = it => it.quando || it.dia || it.prazo || "";
const horaNoTexto = s => (/T(\d{2}:\d{2})/.exec(String(s || "")) || [])[1] || "";
const horaDoAviso = it => horaNoTexto(it.quando) || horaNoTexto(it.prazo) || "09:00";
function momentoDoAviso(it, dias) {
  const dia = String(ancoraDoAviso(it)).slice(0, 10);
  return ehDataISO(dia) ? somarDias(dia, -dias) + "T" + horaDoAviso(it) : "";
}
const idDoAviso = (itemId, dias, ancora) => `${itemId}:av${dias}:${ancora}`;
function lerIdDoAviso(aid) {
  const m = ID_DE_AVISO.exec(String(aid));
  return m ? { item: m[1], dias: Number(m[2]), ancora: m[3] } : null;
}
const ehIdDeAviso = s => lerIdDoAviso(s) !== null;
const itemDaResposta = item => { const a = lerIdDoAviso(item); return a ? a.item : item; };

/* ---------- respostas ---------- */
function momentoEfetivo(aid, base, respostas) {
  let momento = base;
  for (let k = 0; k < MAX_ADIAMENTOS; k++) {
    const chave = aid + "@" + momento;
    if (!respostas.has(chave)) break;
    const linha = typeof respostas.get === "function" ? respostas.get(chave) : null;
    if (!linha || linha.resposta !== "adiado" || msDoQuando(linha.ate) < 0) return { momento, visto: true };
    momento = linha.ate;
  }
  return { momento, visto: false };
}

/* ---------- os avisos de uma tarefa ---------- */
const tarefaQueAvisa = it => !!it && !it.feitoEm && it.lista !== "referencia" && ATIVAS.includes(it.lista);
/* Em ordem de tempo (mais dias primeiro). `atual` = o ultimo que ja chegou; os chegados antes dele ficam `superado`. */
function avisosDoItem(it, respostas, agoraMs) {
  if (!tarefaQueAvisa(it)) return [];
  const ancora = ancoraDoAviso(it), dia = String(ancora).slice(0, 10);
  if (!ehDataISO(dia) || diaDeAgora(agoraMs) >= dia) return [];
  const avisos = normalizarAvisarAntes(it.avisarAntes).map(dias => {
    const id = idDoAviso(it.id, dias, ancora), base = momentoDoAviso(it, dias);
    return { id, item: it.id, dias, ancora, base, ...momentoEfetivo(id, base, respostas), alcancado: msDoQuando(base) <= agoraMs };
  });
  const atual = avisos.filter(a => a.alcancado).pop();
  return avisos.map((a, k) => Object.assign(a, { atual: a === atual, superado: a.alcancado && a !== atual,
    proximo: avisos[k + 1] ? avisos[k + 1].base : "" }));
}
const tituloDoAviso = (it, dias) => `Em ${dias} ${dias === 1 ? "dia" : "dias"}: ${it.titulo}`.slice(0, 120);
/* O que o aparelho deve armar: os que ainda vao chegar e o atual que foi adiado (se ainda cabe antes do
   proximo e do dia da tarefa). Aviso que ja passou nao toca atrasado: aparece no Hoje. */
function avisosParaTocar(itens, respostas, tipos, agoraMs) {
  const out = [];
  for (const it of itens) {
    const avisos = avisosDoItem(it, respostas, agoraMs);
    avisos.forEach((a, k) => {
      let momento = a.base;
      if (a.alcancado) {
        const quando = msDoQuando(a.momento), proximo = avisos[k + 1];
        if (!a.atual || a.visto || quando <= agoraMs || a.momento.slice(0, 10) >= a.ancora.slice(0, 10)
          || (proximo && quando >= msDoQuando(proximo.base))) return;
        momento = a.momento;
      }
      const alarme = it.alarme ?? "lembrete";
      out.push({ id: a.id, tarefa: it.id, dias: a.dias, ancora: a.ancora, // o titulo diz quantos dias faltam quando ele toca (adiado, sao menos que os do aviso)
        titulo: tituloDoAviso(it, diasEntre(momento.slice(0, 10), a.ancora.slice(0, 10))),
        quando: msDoQuando(momento), quandoTexto: momento, alarme: assinaturaDoAlarme(alarme),
        plano: planoDoItem({ alarme }, tipos), escolhido: 0 });
    });
  }
  return out;
}
/* Uma linha por tarefa: o aviso atual que ja chegou e ainda nao foi visto. */
function avisosDoHoje(itens, respostas, agoraMs) {
  const out = [];
  for (const item of itens) {
    const aviso = avisosDoItem(item, respostas, agoraMs).find(a => a.atual && !a.visto && msDoQuando(a.momento) <= agoraMs);
    if (aviso) out.push({ item, aviso, faltam: diasEntre(diaDeAgora(agoraMs), aviso.ancora.slice(0, 10)) });
  }
  return out.sort((a, b) => msDoQuando(a.aviso.ancora) - msDoQuando(b.aviso.ancora));
}

/* ---------- adiar e "ja vi" ---------- */
/* o ultimo dia para onde da para adiar: a vespera do proximo aviso (dali em diante vale ele) ou a da tarefa */
const ultimoDiaDoAdiar = aviso => somarDias((aviso.proximo || aviso.ancora).slice(0, 10), -1);
/* opcao = "amanha" ou "AAAA-MM-DD"; a hora continua a mesma. null = passaria do ultimo dia ou cairia no passado. */
function adiarAvisoPara(aviso, opcao, agoraMs) {
  const dia = opcao === "amanha" ? somarDias(diaDeAgora(agoraMs), 1) : opcao;
  if (!ehDataISO(dia) || dia > ultimoDiaDoAdiar(aviso)) return null;
  const novo = dia + "T" + (horaNoTexto(aviso.momento) || "09:00");
  return msDoQuando(novo) > agoraMs ? novo : null;
}
const podeAdiarAviso = (aviso, agoraMs) => adiarAvisoPara(aviso, "amanha", agoraMs) !== null;
const respostasDoJaVi = (it, respostas, agoraMs) => avisosDoItem(it, respostas, agoraMs)
  .filter(a => a.alcancado && !a.visto).map(a => ({ item: a.id, quando: a.momento, resposta: "visto" }));
/* O aviso que esta armado ou na tela ainda vale para a tarefa como ela esta agora? */
function avisoVigente(it, dias, ancora, hojeISO) {
  return tarefaQueAvisa(it) && ancoraDoAviso(it) === ancora && normalizarAvisarAntes(it.avisarAntes).includes(dias)
    && hojeISO < ancora.slice(0, 10);
}

/* ---------- textos ---------- */
/* O menor numero de dias entre duas repeticoes; null quando a regra nao vale. */
function intervaloMinimoDaSerie(regra) {
  const r = regraValida(regra);
  if (!r) return null;
  if (r.tipo === "dia") return 1;
  if (r.tipo === "mes") return 28;
  return Math.min(...r.dias.map((d, k) => (r.dias[(k + 1) % r.dias.length] - d + 7) % 7 || 7));
}
function dicaDaSerie(avisar, regra) {
  const n = intervaloMinimoDaSerie(regra);
  if (!n || !normalizarAvisarAntes(avisar).some(d => d >= n)) return "";
  return `Com esta repetição, avisos de ${n} ${n === 1 ? "dia" : "dias"} ou mais só aparecem no Hoje, sem tocar.`;
}
function dataDoAviso(iso) {
  const dia = String(iso || "").slice(0, 10), hora = horaNoTexto(iso);
  if (!ehDataISO(dia)) return "";
  return `${SEMANA_DO_AVISO[diaDaSemana(dia)]}, ${dia.slice(8)}/${dia.slice(5, 7)}${hora ? " às " + hora : ""}`;
}
