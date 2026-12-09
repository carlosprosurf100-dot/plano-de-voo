"use strict";
/* A grade de slots: o dia tipico em blocos, so como referencia (avisa, nao manda no dia), e o
   congestionamento: os prazos dos proximos 14 dias cabem no tempo livre? So contas, sem tela e sem banco.
   Bloco: { inicio:"HH:MM", fim:"HH:MM", nome, tipo:"rotina"|"agenda"|"tarefas", contextos:[ids] }.
   cfg["grade.<getDay>"] (a Normal): ausente = a de fabrica de segunda a sexta; [] ou null = sem grade nesse dia.
   cfg["rotina.<id>"]: uma rotina com periodo, que vale no lugar da Normal dentro dele (veja gradeDoDia). */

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

/* A Normal: a grade de sempre (cfg["grade.<dia>"] ou a de fabrica). E a unica que os aparelhos antigos conhecem. */
function gradeNormalDoDia(dataISO) {
  const dow = dataLocal(dataISO).getDay(), cfg = PV.cfg || {}, chave = "grade." + dow;
  if (chave in cfg && (cfg[chave] === null || Array.isArray(cfg[chave]))) {
    return cfg[chave] && cfg[chave].length ? cfg[chave] : null;
  }
  return dow >= 1 && dow <= 5 ? GRADE_DE_FABRICA : null;
}

/* ---------- Rotinas com periodo ----------
   cfg["rotina.<id>"] = { nome, de:"AAAA-MM-DD", ate:"AAAA-MM-DD", dias:{ "0":[blocos], …, "6":[blocos] } }; null = apagada.
   Dentro do periodo vale a rotina, e um dia sem blocos nela e um dia sem grade (nao cai na Normal). Fora de todos, a Normal.
   Periodos que se cruzam: vale o que comecou por ultimo (maior `de`); no empate, o menor id. */
const DATA_DA_ROTINA = /^\d{4}-\d{2}-\d{2}$/;
const periodoValido = r => !!r && DATA_DA_ROTINA.test(String(r.de)) && DATA_DA_ROTINA.test(String(r.ate)) && r.de <= r.ate;
/* `a` vence `b` no trecho em comum? */
const rotinaVence = (a, b) => a.de > b.de || (a.de === b.de && String(a.id) < String(b.id));
const ehObjeto = v => !!v && typeof v === "object" && !Array.isArray(v);

/* As rotinas vivas, em ordem de inicio. Valor estragado (nao objeto, datas fora de AAAA-MM-DD, de > ate, dias que nao
   e objeto) e ignorado, como se nao existisse. */
function rotinas() {
  const cfg = PV.cfg || {}, out = [];
  for (const chave of Object.keys(cfg)) {
    if (!chave.startsWith("rotina.")) continue;
    const v = cfg[chave], id = chave.slice(7);
    if (!id || !ehObjeto(v) || !periodoValido(v) || !ehObjeto(v.dias)) continue;
    out.push({ id, nome: typeof v.nome === "string" ? v.nome : "", de: v.de, ate: v.ate, dias: v.dias });
  }
  return out.sort((a, b) => (a.de < b.de ? -1 : a.de > b.de ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/* A rotina que vale na data, ou null (vale a Normal). */
function rotinaDoDia(dataISO) {
  const dia = String(dataISO).slice(0, 10);
  let melhor = null;
  for (const r of rotinas()) if (r.de <= dia && dia <= r.ate && (!melhor || rotinaVence(r, melhor))) melhor = r;
  return melhor;
}

/* Os blocos que valem na data: a regra mora so aqui. Tudo o que precisa dos blocos de um dia passa por ela. */
function gradeDoDia(dataISO) {
  const r = rotinaDoDia(dataISO);
  if (!r) return gradeNormalDoDia(dataISO);
  const lista = r.dias[String(dataLocal(dataISO).getDay())];
  return Array.isArray(lista) && lista.length ? lista : null;
}

/* Para o aviso do editor: com quais rotinas de `todas` a `rotina` se cruza e qual delas vale no trecho em comum.
   Rotina sem periodo valido nao cruza com ninguem. */
function cruzamentos(rotina, todas) {
  if (!periodoValido(rotina)) return [];
  return (todas || []).filter(o => o && o.id !== rotina.id && periodoValido(o) && o.de <= rotina.ate && rotina.de <= o.ate)
    .map(outra => ({ outra, vence: rotinaVence(outra, rotina) ? outra : rotina }));
}

function blocoNaHora(quandoISO) {
  const grade = gradeDoDia(String(quandoISO).slice(0, 10)), hora = String(quandoISO).slice(11, 16);
  if (!grade || hora.length < 5) return null;
  const t = minDeHora(hora);
  return grade.find(b => minDeHora(b.inicio) <= t && t < minDeHora(b.fim)) || null;
}

function avisoDaGrade(quandoISO, lugares) {
  const b = blocoNaHora(quandoISO);
  if (!b) return "";
  const hora = String(quandoISO).slice(11, 16), ctxs = contextosVivos(b.contextos);
  if (ctxs.length) {
    if (contextosVivos(Array.isArray(lugares) ? lugares : [lugares]).some(c => ctxs.includes(c))) return "";
    const nomes = ctxs.map(c => (locais().find(x => x[0] === c) || [c, c])[1]);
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
    const ctxs = contextosVivos(b.contextos);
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
      soma += Math.min(livrePorCtx[k], due.filter(i => lugaresDe(i).some(c => cs.includes(c))).reduce((s, i) => s + esf(i), 0));
    }
    /* conjuntos que se cruzam nunca contam os minutos de uma tarefa duas vezes */
    const C = geral + Math.min(soma, due.filter(i => lugaresDe(i).some(c => emAlgum.has(c))).reduce((s, i) => s + esf(i), 0));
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

/* ---------- Blocos do dia: id, quem pertence a qual, e mudar de bloco ----------
   O id sai do inicio ("12:00" -> "h1200"), nunca e gravado: a grade salva sem id (o editor 1.5 descarta campos
   desconhecidos) continua valendo. A mesma regra de pertencer existe em Java (Agenda.noBloco): mude nas duas. */
const idDoBloco = b => { const m = minDeHora(b.inicio); return "h" + dois(Math.floor(m / 60)) + dois(m % 60); };

/* Os blocos do dia como objetos NOVOS, ja com `id`; null sem grade. Nunca mexe na cfg nem na grade de fabrica. */
function blocosDoDia(dataISO) {
  const g = gradeDoDia(dataISO);
  /* No relogio: pelo inicio em minutos ("9:00" vem antes de "10:00"); a grade gravada pode estar fora de ordem. */
  return g ? g.map(b => Object.assign({}, b, { contextos: (b.contextos || []).slice(), id: idDoBloco(b) })).sort((a, b) => minDeHora(a.inicio) - minDeHora(b.inicio)) : null;
}

/* "HH:MM" do lembrete; so a data vale 09:00 (como msDoQuando). */
const horaDoQuando = quando => String(quando).length >= 16 ? String(quando).slice(11, 16) : "09:00";

/* O item `i` pertence ao bloco `b` ({id, inicio, fim}) do dia `dia`? Com `quando`, pela data e hora; sem, pelo campo `bloco`. */
function noBloco(i, dia, b) {
  if (!i || i.feitoEm || !ATIVAS.includes(i.lista) || i.lista === "referencia") return false;
  if (i.quando) {
    if (String(i.quando).slice(0, 10) !== dia) return false;
    const t = minDeHora(horaDoQuando(i.quando));
    return minDeHora(b.inicio) <= t && t < minDeHora(b.fim);
  }
  return !!i.bloco && i.bloco.dia === dia && i.bloco.id === b.id;
}

function blocoDoItem(i, dia) {
  const bs = blocosDoDia(dia);
  const b = bs && bs.find(x => noBloco(i, dia, x));
  return b ? b.id : null;
}

const minDeAgora = agoraMs => { const a = new Date(agoraMs); return a.getHours() * 60 + a.getMinutes(); };

/* O primeiro bloco de hoje que ainda nao acabou. */
function proximoBloco(agoraMs) {
  const bs = blocosDoDia(diaDeAgora(agoraMs)), m = minDeAgora(agoraMs);
  return (bs && bs.find(b => minDeHora(b.fim) > m)) || null;
}
function blocoEmAndamento(agoraMs) {
  const bs = blocosDoDia(diaDeAgora(agoraMs)), m = minDeAgora(agoraMs);
  return (bs && bs.find(b => minDeHora(b.inicio) <= m && m < minDeHora(b.fim))) || null;
}

/* O "Próximo bloco" da folha Quando: o primeiro bloco DEPOIS do da propria tarefa (o do relogio faria ela andar para tras)
   que ainda nao acabou. null = nao ha nenhum hoje (vira amanha cedo) ou a tarefa nao esta num bloco de hoje. */
function blocoDepoisDoItem(i, agoraMs) {
  const dia = diaDeAgora(agoraMs), bs = blocosDoDia(dia), meu = blocoDoItem(i, dia), m = minDeAgora(agoraMs);
  if (!bs || !meu) return null;
  return bs.slice(bs.findIndex(b => b.id === meu) + 1).find(b => minDeHora(b.fim) > m) || null;
}

const abertosNoBloco = (dia, b) => [...PV.itens.values()].filter(i => noBloco(i, dia, b));

/* O bloco de hoje que acabou mais recentemente e ainda tem tarefa aberta. Os itens vem por pontos; no empate, pelo relogio. */
function fimDeBlocoPendente(agoraMs) {
  const dia = diaDeAgora(agoraMs), bs = blocosDoDia(dia), m = minDeAgora(agoraMs);
  if (!bs) return null;
  const achados = bs.filter(b => minDeHora(b.fim) <= m).map(b => ({ b, lista: abertosNoBloco(dia, b) })).filter(x => x.lista.length);
  if (!achados.length) return null;
  const ult = achados.reduce((a, x) => (minDeHora(x.b.fim) >= minDeHora(a.b.fim) ? x : a));
  const hora = i => i.quando ? msDoQuando(i.quando) : Infinity;
  return { bloco: ult.b, itens: ordenarPorPontos(ult.lista.slice().sort((a, b) => hora(a) - hora(b)), agoraMs) };
}

/* A estrela segue a tarefa: se `i` tinha estrela e `campos` leva o horario para outro dia, a estrela vai para esse dia
   (senao ficaria em "Qualquer hora" de hoje com o horario de amanha). Devolve `campos`, com `hoje` quando muda. */
function estrelaNoDia(i, campos) {
  const dia = campos.quando ? String(campos.quando).slice(0, 10) : "";
  if (i.hoje && dia && dia !== i.hoje) campos.hoje = dia;
  return campos;
}

/* Agora, arredondado para cima de 5 em 5 minutos, "HH:MM" local. */
function horaArredondada(agoraMs) {
  const d = new Date(Math.ceil(agoraMs / 300000) * 300000);
  return dois(d.getHours()) + ":" + dois(d.getMinutes());
}

/* Os campos a gravar para levar `i` a `para` ("proximo" | "amanha" | "qualquer" | {id}). Nunca muda `i`; `quando` nunca fica no passado
   nem fora do bloco de destino: se "agora arredondado" ja passou do fim dele, vale o bloco seguinte do dia e, sem outro, amanha cedo.
   Tudo em minutos (minDeHora), nunca texto: "7:00" sem zero e a virada da meia-noite contam certo. */
function mudarDeBloco(i, para, agoraMs) {
  const hoje = diaDeAgora(agoraMs), comHora = !!i.quando;
  const hhmm = min => dois(Math.floor(min / 60)) + ":" + dois(min % 60);
  const amanha = () => {
    const dia = diaMais(agoraMs, 1), bs = blocosDoDia(dia);
    if (comHora) return estrelaNoDia(i, { quando: bs ? dia + "T" + hhmm(minDeHora(bs[0].inicio)) : adiarPara(i.quando, "amanha", agoraMs) });
    return { bloco: bs ? { dia, id: bs[0].id } : null, hoje: dia, dia };
  };
  /* sempre solta o bloco: com o horario apagado, um bloco velho guardado junto voltaria a mandar */
  if (para === "qualquer") return comHora ? { quando: null, hoje, bloco: null } : { bloco: null, hoje };
  if (para === "amanha") return amanha();
  const bs = blocosDoDia(hoje);
  let b;
  if (para === "proximo") { b = proximoBloco(agoraMs); if (!b) return amanha(); }
  else {
    b = para && bs && bs.find(x => x.id === para.id);
    if (!b) return {};
  }
  if (comHora) {
    const arred = new Date(Math.ceil(agoraMs / 300000) * 300000);
    if (diaISO(arred) !== hoje) return amanha();  // passou da meia-noite
    const m = arred.getHours() * 60 + arred.getMinutes();
    const alvo = bs.slice(bs.findIndex(x => x.id === b.id)).find(x => m < minDeHora(x.fim));
    if (!alvo) return amanha();
    return { quando: hoje + "T" + hhmm(Math.max(m, minDeHora(alvo.inicio))) };
  }
  return { bloco: { dia: hoje, id: b.id }, hoje };
}

/* Os fins de bloco dos proximos `dias` dias, para o aparelho avisar. `ids` e a foto de quem estava no bloco agora. */
function finsDeBlocoParaOAparelho(agoraMs, dias = 7) {
  const hoje = new Date(agoraMs), saida = [];
  for (let k = 0; k < dias; k++) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + k), dia = diaISO(d), bs = blocosDoDia(dia);
    if (!bs) continue;
    for (const b of bs) {
      const f = minDeHora(b.fim), fim = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(f / 60), f % 60).getTime();
      if (fim <= agoraMs) continue;
      saida.push({ fim, dia, id: b.id, nome: b.nome, horaInicio: b.inicio, horaFim: b.fim, ids: abertosNoBloco(dia, b).map(i => i.id) });
    }
  }
  return saida;
}
