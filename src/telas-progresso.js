"use strict";
/* telas-progresso.js: Memoria › Progresso. As milhas voadas (milhasVoadas, rotas.js) por dia, por rota e por plano, numa
   semana (domingo a sabado) ou num mes do calendario, com o total e a sequencia de dias. So leitura: o estado da sessao
   (T.progresso = { modo, desloc }) nunca vai para o banco. Conta o que foi concluido (feitoEm) dentro do periodo, em
   PV.itens e no arquivo (PV.arquivo, pedido por memAoEntrar como em Concluidos), sem o lixo. A mae com passos voa 0:
   os passos dela carregam o voo, no plano e na rota da mae. Todo texto do usuario passa por esc(). */

const PG_MODOS = [["semana", "Semana"], ["mes", "Mês"]];
const PG_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const PG_DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

registrarAjuda({
  progresso: ["Progresso", "Quantas milhas você voou: o total do período, o que cada dia rendeu e de onde vieram, por rota e por plano. A conta é a de sempre: tarefa solta voa 50 milhas, tarefa de plano 250, e a tarefa com passos vale o que os passos voaram."],
  progressomodo: ["Semana ou mês", "Escolha ver uma semana (de domingo a sábado) ou um mês inteiro. As setas andam um período para trás ou para a frente; não dá para ir além do período de hoje. Isto só muda a tela: nada é gravado."],
  progressodias: ["Milhas por dia", "Cada barra é um dia, e o número em cima dela é o que você voou naquele dia. A altura é proporcional ao seu melhor dia do período. No mês, role de lado para ver todos os dias."],
  progressorotas: ["Por rota", "As milhas do período divididas pelas suas rotas (Saúde, Pessoal e as outras). Tarefa sem rota aparece no fim, como Sem rota. Serve para ver se você está voando só para um lado."],
  progressoplanos: ["Por plano", "As milhas do período divididas pelos seus planos. Tarefa que não é de nenhum plano soma em Voo livre; se o plano foi apagado, aparece como Plano apagado."],
});

/* ---------- a conta (pura) ---------- */
/* Os dias de inicioISO a fimISO, inclusive (meio-dia: a virada do horario de verao nao pula nem repete dia). */
function pgDiasEntre(inicioISO, fimISO) {
  const [a, m, d] = inicioISO.split("-").map(Number), fim = [];
  for (let k = 0; k < 400; k++) {
    const iso = diaISO(new Date(a, m - 1, d + k, 12));
    if (iso > fimISO) break;
    fim.push(iso);
  }
  return fim;
}
/* itens: os concluidos de PV.itens e do arquivo (a tela junta; aqui o id repetido vale uma vez, a primeira copia). Fora:
   o lixo e o que foi feito fora do periodo. A mae com passos soma 0 (milhasVoadas) e por isso nao vira linha. */
function progressoDoPeriodo(itens, inicioISO, fimISO) {
  const lista = [...itens], maes = idsDeMaes(lista), vistos = new Set();
  const porDia = pgDiasEntre(inicioISO, fimISO).map(dia => ({ dia, milhas: 0 })), indice = new Map(porDia.map((d, k) => [d.dia, k]));
  const rotas_ = new Map(), planos_ = new Map();
  let total = 0;
  for (const i of lista) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (!contaComoFeita(i) || i.lista === "lixo") continue;
    const k = indice.get(diaISO(new Date(Number(i.feitoEm))));
    if (k === undefined) continue;
    const milhas = milhasVoadas(i, maes);
    if (!milhas) continue;
    porDia[k].milhas += milhas;
    total += milhas;
    const rota = rotaDoItem(i) || null, plano = planoDe(i) || null;
    rotas_.set(rota, (rotas_.get(rota) || 0) + milhas);
    planos_.set(plano, (planos_.get(plano) || 0) + milhas);
  }
  const maisMilhas = (a, b) => b.milhas - a.milhas;
  const porRota = [...rotas_].filter(([id]) => id !== null).map(([id, milhas]) => ({ id, nome: (rotaPorId(id) || {}).nome || id, milhas })).sort(maisMilhas);
  if (rotas_.has(null)) porRota.push({ id: null, nome: "Sem rota", milhas: rotas_.get(null) });
  const porPlano = [...planos_].filter(([id]) => id !== null).map(([id, milhas]) => ({ id, nome: PV.planos.has(id) ? PV.planos.get(id).destino || "(sem nome)" : "Plano apagado", milhas })).sort(maisMilhas);
  if (planos_.has(null)) porPlano.push({ id: null, nome: "Voo livre", milhas: planos_.get(null) });
  return { total, porDia, porRota, porPlano };
}
/* O periodo mostrado: { inicio, fim, rotulo }. desloc anda semanas ou meses inteiros (0 = o de hoje, negativo = passado). */
function pgPeriodo(modo, desloc, ms) {
  const h = new Date(ms), n = Math.min(0, Math.trunc(Number(desloc)) || 0);
  if (modo === "mes") {
    const a = new Date(h.getFullYear(), h.getMonth() + n, 1, 12), z = new Date(a.getFullYear(), a.getMonth() + 1, 0, 12);
    const nome = PG_MESES[a.getMonth()];
    return { inicio: diaISO(a), fim: diaISO(z), rotulo: n === 0 ? "Este mês" : `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${a.getFullYear()}` };
  }
  const a = new Date(h.getFullYear(), h.getMonth(), h.getDate() - h.getDay() + 7 * n, 12), z = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6, 12);
  const curto = d => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  return { inicio: diaISO(a), fim: diaISO(z), rotulo: n === 0 ? "Esta semana" : `Semana de ${curto(a)} a ${curto(z)}` };
}
/* Os concluidos de PV.itens (que valem mais) e do arquivo, sem repetir; os passos que esperam a mae aberta ja estao em PV.itens. */
function pgFeitas() {
  const vistos = new Set(), out = [];
  for (const i of [...PV.itens.values(), ...PV.arquivo]) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (contaComoFeita(i) && i.lista !== "lixo") out.push(i);
  }
  return out;
}

/* ---------- a tela ---------- */
const pgEstado = () => (T.progresso && (T.progresso.modo === "mes" || T.progresso.modo === "semana") ? T.progresso : (T.progresso = { modo: "semana", desloc: 0 }));
function pgBarras(dias, modo) {
  const maior = Math.max(1, ...dias.map(d => d.milhas));
  const col = d => {
    const dt = new Date(Number(d.dia.slice(0, 4)), Number(d.dia.slice(5, 7)) - 1, Number(d.dia.slice(8, 10)), 12);
    const rotulo = modo === "mes" ? String(dt.getDate()) : `${PG_DIAS[dt.getDay()]} ${dt.getDate()}`;
    return `<div class="pg-col${d.milhas ? "" : " zero"}"><span class="pg-n mono">${d.milhas}</span><span class="pg-trilho" aria-hidden="true"><i class="pg-barra" style="--h:${(d.milhas / maior).toFixed(3)}"></i></span><span class="pg-dia">${rotulo}</span></div>`;
  };
  return `<div class="pg-dias${modo === "mes" ? " mes" : ""}" role="group" aria-label="Milhas por dia">${dias.map(col).join("")}</div>`;
}
function pgLinhas(lista) {
  const maior = Math.max(1, ...lista.map(x => x.milhas));
  return lista.map(x => `<div class="eq-linha"><span class="eq-nome">${esc(x.nome)}</span><span class="eq-trilho" aria-hidden="true"><i style="--eq:${(x.milhas / maior).toFixed(3)}"></i></span><b class="mono">${x.milhas}</b></div>`).join("");
}
function progressoCorpo() {
  const est = pgEstado(), ms = agora(), per = pgPeriodo(est.modo, est.desloc, ms);
  const r = progressoDoPeriodo(pgFeitas(), per.inicio, per.fim), dias = sequenciaVigente(ms);
  const passo = (v, nome, sinal, off) => `<button type="button" class="bt leve pg-seta" data-acao="progresso-passo" data-v="${v}" aria-label="${nome}"${off ? " disabled" : ""}>${sinal}</button>`;
  const cab = `<div class="pg-nav">${pilulas(PG_MODOS, est.modo, "progresso-modo", "progressomodo")}</div>` +
    `<div class="pg-per">${passo("-1", "Período anterior", "‹")}<b class="pg-rotulo">${esc(per.rotulo)}</b>${passo("1", "Próximo período", "›", est.desloc >= 0)}</div>`;
  const seq = `<p class="sub pg-seq">${dias ? `<b class="mono">${plural(dias, "dia seguido", "dias seguidos")}</b> com algo feito.${ajuda("sequencia")}` : "Sem sequência de dias no momento."}</p>`;
  const total = `<div class="cartao pg-resumo"><p class="sub">Milhas voadas</p><b class="mono pg-total">${r.total}</b>${ajuda("progresso")}</div>`;
  if (!r.total) return cab + memParcial() + total + vazio("Nenhum voo neste período", "O que você concluir aparece aqui, com as milhas de cada dia.") + seq;
  return cab + memParcial() + total + secao("Por dia", "progressodias", pgBarras(r.porDia, est.modo)) +
    secao("Por rota", "progressorotas", `<div class="cartao hg-eq">${pgLinhas(r.porRota)}</div>`) +
    secao("Por plano", "progressoplanos", `<div class="cartao hg-eq">${pgLinhas(r.porPlano)}</div>`) + seq;
}

registrarAcoes({
  "progresso-modo"(d) {
    const est = pgEstado();
    est.modo = d && d.v === "mes" ? "mes" : "semana";
    est.desloc = 0;
    desenhar();
  },
  /* v: -1 anda um periodo para tras; 1, para a frente (nunca alem do de hoje) */
  "progresso-passo"(d) {
    const est = pgEstado();
    est.desloc = Math.min(0, est.desloc + (d && Number(d.v) < 0 ? -1 : 1));
    desenhar();
  },
});
