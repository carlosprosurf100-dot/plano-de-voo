"use strict";
/* telas-hoje.js: a aba Hoje, com os cinco segmentos Agora · Hoje · Amanha · Semana · Agenda (Agora e Hoje sao daqui; Amanha e Semana sao do telas-semana.js:
   semTelaAmanha e semTelaSemana; a Agenda, do telas-agenda.js: telaAgenda; antes de existirem, um vazio). O segmento mora
   em T.subs.hoje.

   O segmento Agora: o timer em andamento, o Quem faz e o cartao Agora (a proxima missao pela regra da torre, so as de hoje,
   com o contador, Fazer agora · Proximo · Trocar · Adiar e, no fim da fila, a saida para os proximos dias).

   O segmento Hoje, de cima para baixo: o ceu do dia (a cor muda com a hora; a data, o aviao que anda conforme ele conclui e os
   contadores Entrada · Para hoje · Aguardando; antes dele, o cartao Financeiro do telas-financeiro.js, quando ha o que
   pagar), o timer em andamento, as faixas que so aparecem quando existem (fim de bloco, nao confirmadas, a
   vez da escala, congestionamento, ajustes do celular, revisao atrasada, percepcoes, entrada envelhecendo), a rotina do dia, Quem
   faz, Montar o dia e os tres blocos da 5.3 (hojeEmTres): Planos de voo, Tarefas avulsas (com a linha rapida), a lembranca das
   listas e Rotina, recolhivel. Em cada bloco, a ordem de sempre (Vence hoje, os blocos da grade pelo relogio como etiqueta,
   Qualquer hora) e as feitas de hoje no fim.

   As regras do 3.0 vem com os mesmos nomes (paraHoje, secoesDoHoje, faixaDoHorario, marcaDosHorarios): o nativo.js
   chama paraHoje, e a mesma regra mora em Agenda.paraHoje (Java). O resto usa o prefixo hj. As acoes que outras telas
   registram depois (aviso-*, quem, congest-*) aqui levam hj- para nenhum registro apagar o outro. */

const HJ_MINUTO = 60000;
const HJ_SEGMENTOS = [["agora", "Agora", "torre"], ["hoje", "Hoje", "hoje"], ["amanha", "Amanhã", "amanha"], ["semana", "Semana", "semana"], ["agenda", "Agenda", "agenda"]];
/* "Quanto tempo tenho" (o cartao e a torre): 0 = sem limite */
const HJ_TEMPOS = [[0, "Sem limite"], [5, "5 min"], [15, "15 min"], [30, "30 min"], [60, "1 hora"]];
const HJ_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

registrarAjuda({
  segmentos: ["Agora, Hoje, Amanhã, Semana e Agenda", "Cinco jeitos de olhar o tempo. Agora mostra uma tarefa de cada vez, só das de hoje, e depois oferece os próximos dias. Hoje é o que fazer até o fim do dia. Amanhã mostra o que já está marcado para amanhã. Semana põe os próximos sete dias lado a lado, com o tempo livre de cada um. Agenda é um calendário da semana ou do mês, só para olhar."],
  "agora-filtros": ["Onde estou e quanto tempo tenho", "Diga onde você está e quanto tempo tem, e a missão passa a ser algo que cabe aí. Com um lugar escolhido, ficam de fora as tarefas de outro lugar; as sem lugar continuam. A escolha vale até fechar o app, no cartão e na torre."],
  avisosantecipados: ["Avisos antecipados", "Tarefas com data chegando, nos dias que você pediu em Avisar antes. Já vi tira daqui; Adiar aviso traz de volta em outro dia, antes da data. Nada disso conclui, move ou muda a data da tarefa."],
  entradavelha: ["Entrada envelhecendo", "Itens que estão na caixa de entrada há 2 dias ou mais, ainda sem decisão. Uma triagem rápida garante que nada fica esquecido ali. A faixa some sozinha quando a caixa fica em dia."],
  hjplanos: ["Planos de voo", "As tarefas de hoje que fazem parte de um plano de voo, com o nome do plano em cada uma. Ficam no topo porque são as que levam você a um destino. O contador diz quantas já foram feitas de quantas são hoje; as feitas ficam no fim, esmaecidas."],
  hjavulsas: ["Tarefas avulsas", "As tarefas de hoje que não são de nenhum plano nem de rotina. A ordem é a de sempre: o que vence hoje primeiro, depois na sequência dos horários da sua grade (o nome do horário aparece na tarefa), depois as de qualquer hora. Aqui também fica o campo para anotar algo novo para hoje."],
  hjrotina: ["Rotina", "O que se repete (todo dia, toda semana, todo mês) e o que você marcou como rotina na ficha da tarefa. Se for de um plano, o nome do plano aparece nela. Fica no fim, discreto, e dá para recolher: este aparelho lembra se você deixou fechado."],
});

/* ---------- a regra do Hoje (3.0) ---------- */
/* Primeiro o que vence hoje (ou ja venceu), depois o que nao tem hora (sapo no topo, o resto pelos pontos),
   depois o que tem hora, na ordem do relogio; feitas no fim. O que e de hoje e o deHoje (dados.js): a tarefa com passo
   aberto sai, o passo da vez entra no lugar dela (passos.js), com o "Vence hoje" dela, e o passo concluido hoje fica em
   Feitas. */
function paraHoje() {
  const hoje = diaISO(), agoraMs = agora(), itens = [...PV.itens.values()];
  const todas = itens.filter(i => ATIVAS.includes(i.lista) && i.lista !== "referencia" && deHoje(i, hoje, agoraMs, itens) &&
    (!i.feitoEm || i.feitoEm >= inicioDoDia()));
  const abertas = todas.filter(i => !i.feitoEm), vence = abertas.filter(i => venceHojeComPassos(i, agoraMs, itens));
  const resto = abertas.filter(i => !vence.includes(i)), soltas = resto.filter(i => !i.quando), comHora = resto.filter(i => i.quando);
  const peloRelogio = (a, b) => String(a.quando || "").localeCompare(String(b.quando || "")) || (a.criado - b.criado);
  const feitas = todas.filter(i => i.feitoEm)
    .sort((a, b) => (!!a.quando - !!b.quando) || (!a.quando && !b.quando ? b.sapo - a.sapo : 0) || peloRelogio(a, b));
  return [...ordenarPorPontos(vence, agoraMs), ...ordenarPorPontos(soltas, agoraMs), ...comHora.sort(peloRelogio), ...feitas];
}
/* O grupo do topo do Hoje: o que ja venceu ou vence hoje, ainda aberto (o passo da vez, pelo prazo da mae). */
const hjVenceHoje = lista => { const ms = agora(), itens = [...PV.itens.values()]; return lista.filter(i => venceHojeComPassos(i, ms, itens)); };
/* O Hoje em blocos: Vence hoje, Qualquer hora, um grupo por bloco da grade (na ordem do relogio) e as feitas. Cada
   aberta cai em exatamente um grupo. Dia sem grade: null. A ordem dentro de cada grupo e a de paraHoje. */
function secoesDoHoje(agoraMs) {
  const dia = diaDeAgora(agoraMs), bs = blocosDoDia(dia);
  if (!bs) return null;
  const lista = paraHoje(), abertas = lista.filter(i => !i.feitoEm), m = minDeAgora(agoraMs);
  const vence = hjVenceHoje(abertas), resto = abertas.filter(i => !vence.includes(i));
  const blocos = bs.map(b => ({ bloco: b, itens: [], estado: minDeHora(b.fim) <= m ? "passou" : minDeHora(b.inicio) <= m ? "agora" : "depois" }));
  const qualquer = [];
  for (const i of resto) {
    const g = blocos.find(x => noBloco(i, dia, x.bloco));
    (g ? g.itens : qualquer).push(i);
  }
  return { vence, qualquer, blocos, feitas: lista.filter(i => i.feitoEm) };
}
/* ---------- os tres blocos do Hoje (5.3): Planos de voo, Tarefas avulsas e Rotina ---------- */
/* O tipo de cada tarefa (um bloco so) e o plano dela sao os da Performance (desempenho.js). */
const hjPlanoDe = planoVivoDe;
const tipoNoHoje = tipoDaTarefa;
/* A ordem de sempre, numa fila so: com grade, o Vence hoje, os blocos pelo relogio e o Qualquer hora (secoesDoHoje); sem
   grade, a do paraHoje. As feitas de hoje vem a parte, na ordem do paraHoje. */
function hjOrdemDoDia(agoraMs) {
  const em = secoesDoHoje(agoraMs);
  if (em) return { abertas: [...em.vence, ...em.blocos.flatMap(g => g.itens), ...em.qualquer], feitas: em.feitas };
  const lista = paraHoje();
  return { abertas: lista.filter(i => !i.feitoEm), feitas: lista.filter(i => i.feitoEm) };
}
/* As tarefas de hoje nos tres blocos, cada um com as abertas na ordem de sempre e as feitas no fim. */
function hojeEmTres(agoraMs) {
  const { abertas, feitas } = hjOrdemDoDia(agoraMs), t = { planos: [], avulsas: [], rotina: [] };
  const lugar = { plano: t.planos, avulsa: t.avulsas, rotina: t.rotina };
  for (const i of [...abertas, ...feitas]) lugar[tipoNoHoje(i)].push(i);
  return t;
}
/* O quanto falta para a hora: neutro com mais de 60 min, ambar ate 60, laranja ate 15, vermelho depois. */
function faixaDoHorario(quando, agoraMs) {
  const nada = { classe: "", texto: "" }, hora = msDoQuando(quando);
  if (hora < 0 || String(quando).length < 16) return nada;
  const falta = hora - agoraMs;
  if (falta <= 0) {
    const passou = Math.floor(-falta / HJ_MINUTO);
    return { classe: "hora-atrasada", texto: passou < 1 ? "agora" : passou < 60 ? `há ${passou} min` : passou < 1440 ? `há ${Math.floor(passou / 60)} h` : "" };
  }
  const min = Math.ceil(falta / HJ_MINUTO);
  if (min > 60) return nada;
  return { classe: min <= 15 ? "hora-perto" : "hora-breve", texto: `em ${min} min` };
}
/* Muda so quando algo que depende do relogio muda: o sinal de cada hora, o estado de cada bloco, o fim de bloco
   pendente, a cor do ceu, a missao do cartao Agora (um lembrete que passa da hora vira "vence agora") e os avisos
   antecipados (o que esta na tela e o momento do proximo que vem) e o cartao Financeiro. */
function marcaDosHorarios() {
  const ms = agora();
  const itens = paraHoje().filter(i => i.quando && !i.feitoEm)
    .map(i => { const f = faixaDoHorario(i.quando, ms); return `${i.id}:${f.classe}:${f.texto}`; }).join("|");
  const em = secoesDoHoje(ms), fim = fimDeBlocoPendente(ms), missao = hjMissao().missao;
  const blocos = em ? em.blocos.map(g => g.bloco.id + g.estado[0]).join(",") : "";
  const todos = [...PV.itens.values()];
  const avisos = avisosDoHoje(todos, PV.respostas, ms).map(a => a.aviso.id + "@" + a.aviso.momento).join(",");
  const proximo = todos.flatMap(i => avisosDoItem(i, PV.respostas, ms)).filter(a => !a.visto && msDoQuando(a.momento) > ms)
    .map(a => a.momento).sort()[0] || "";
  return [itens, blocos, fim ? fim.bloco.id + ":" + fim.itens.length : "", ceuDoDia(ms), missao ? missao.id : "", avisos, proximo, marcaDoFinanceiro()].join("#");
}
/* A cor do ceu do dia: madrugada (0-6h), manha (6-12h), tarde (12-18h) e noite (18-24h). O gradiente e do estilo.css. */
function ceuDoDia(agoraMs) {
  const h = new Date(agoraMs).getHours();
  return h < 6 ? "madrugada" : h < 12 ? "manha" : h < 18 ? "tarde" : "noite";
}

/* ---------- a missao: a regra da torre ---------- */
/* O dia de uma tarefa que nao e de hoje, para o chip do cartao (so no modo dias): o primeiro dos proximos 7 em que ela e do
   dia (estrela, dia marcado, lembrete) ou, so com prazo, o dia do prazo; "" = sem data (ou alem dos 7). itens: a lista ja
   montada (padrao: PV.itens), para nao refaze-la a cada chamada. */
function diaDaMissao(i, agoraMs, itens = [...PV.itens.values()]) {
  for (let n = 1; n <= 7; n++) { const d = diaMais(agoraMs, n); if (deHoje(i, d, agoraMs, itens)) return d; }
  const p = String(i.prazo || "").slice(0, 10);
  for (let n = 1; n <= 7; n++) if (p && p === diaMais(agoraMs, n)) return p;
  return "";
}
/* A fila do cartao Agora (18/12/2026: "so com o de hoje"). Modo "hoje": o que e de hoje e esta aberto (paraHoje), que cabe
   no lugar (ctx) e no tempo (min, 0 = sem limite), pela ordem da torre (vence agora, sapo, pontos). Modo "dias": as proximas
   acoes abertas que NAO sao de hoje, dia a dia pelos proximos 7 (amanha primeiro, a regra da torre dentro de cada dia) e,
   por ultimo, as sem data. quem: "" | "eu" | "ia". A tarefa com passo aberto nunca e a missao: o passo da vez e (e o passo
   com data propria de hoje); os outros passos esperam a vez deles (passoLiberado, passos.js). */
function missaoAgora(ctx, min, quem, modo = "hoje") {
  const agoraMs = agora(), local = ctxVivo(ctx), lim = Number(min) || 0, itens = [...PV.itens.values()], maes = maesComPassoAberto(itens);
  const cabe = i => !maes.has(i.id) && passoLiberado(i, itens) && (!lim || !i.minutos || i.minutos <= lim) && cabeNoLocal(i, local);
  const deHojeAbertas = paraHoje().filter(i => !i.feitoEm);
  let fila;
  if (modo === "dias") {
    const hojeIds = new Set(deHojeAbertas.map(i => i.id)), dia = diaISO(new Date(agoraMs)), porDia = new Map(), semData = [];
    for (const i of abertos("proximas")) {
      if (hojeIds.has(i.id) || !cabe(i)) continue;
      const d = diaDaMissao(i, agoraMs, itens);
      if (d) porDia.set(d, [...(porDia.get(d) || []), i]);
      else if (!planejadaParaDepois(i, dia)) semData.push(i);
    }
    fila = [...[...porDia.keys()].sort().flatMap(d => ordenarParaATorre(porDia.get(d), agoraMs)), ...ordenarParaATorre(semData, agoraMs)];
  } else fila = ordenarParaATorre(deHojeAbertas.filter(cabe), agoraMs);
  fila = hjFiltroQuem(fila, quem);
  return { missao: fila[0] || null, fila: fila.slice(1) };
}
/* A missao da sessao: a da regra, ou a que ele escolheu na fila da torre (T.torre.id), enquanto ela couber.
   Proximo (15/12/2026): as que ele pulou nesta sessao (T.torre.pulados) vao para o fim da fila, na ordem em que pulou. Pulou
   todas: acabou (sem missao, nada se grava). Ao abrir o app de novo, a fila e a da regra. */
function hjMissao() {
  const modo = T.torre.modo || "hoje", { missao, fila } = missaoAgora(T.torre.ctx, T.torre.min, T.quem, modo), todas = missao ? [missao, ...fila] : [];
  const pulados = T.torre.pulados || [], total = todas.length, vistos = todas.filter(i => pulados.includes(i.id)).length;
  if (total > 0 && vistos === total) return { missao: null, fila: [], total, vistos, acabou: true };
  const escolhida = T.torre.id && todas.find(i => i.id === T.torre.id);
  if (escolhida) return { missao: escolhida, fila: todas.filter(i => i !== escolhida), total, vistos, acabou: false };
  const frente = todas.filter(i => !pulados.includes(i.id)), fim = pulados.map(id => todas.find(i => i.id === id)).filter(Boolean), ordem = [...frente, ...fim];
  return { missao: ordem[0] || null, fila: ordem.slice(1), total, vistos, acabou: false };
}
/* A fila inteira do modo atual (hoje ou proximos dias), sem o filtro Quem faz: e dela que a fileira Quem faz decide se aparece. */
function hjFilaDoModo(ctx, min) {
  const x = missaoAgora(ctx, min, "", T.torre.modo || "hoje");
  return x.missao ? [x.missao, ...x.fila] : [];
}
/* Proximo: a missao de agora vai para o fim da fila (T.torre.pulados) e a seguinte aparece, no cartao e na torre. */
function hjProximaMissao() {
  if (toqueRepetido()) return;
  const { missao } = hjMissao();
  if (!missao) return;
  T.torre.pulados = (T.torre.pulados || []).filter(id => id !== missao.id).concat(missao.id);
  hjMudouAMissao();
}
/* So se chama com um filtro ligado (lugar, tempo ou Quem faz): sem filtro o fim da fila diz "Nada para hoje.". */
function hjSemMissao() {
  return `Nada cabe nesse lugar e nesse tempo. Tente ${T.quem ? "Tudo em Quem faz, " : ""}Qualquer lugar ou mais tempo.`;
}

/* ---------- Quem faz (o filtro e T.quem) ---------- */
const hjFiltroQuem = (lista, quem = T.quem) => (quem === "ia" ? lista.filter(i => !!iaDe(i)) : quem === "eu" ? lista.filter(i => !iaDe(i)) : lista);
/* So aparece se ha tarefa de IA aberta entre as da tela, ou se o filtro ja nao e Tudo (para poder voltar). */
function hjFileiraQuem(semFiltro, quem = T.quem) {
  if (!quem && !semFiltro.some(i => !i.feitoEm && iaDe(i))) return "";
  const p = (q, n) => `<button type="button" class="pilula" data-acao="hj-quem" data-q="${q}" aria-pressed="${quem === q}">${n}</button>`;
  return `<div class="hj-quem"><div class="rotulo-linha"><span class="rotulo">Quem faz?</span>${ajuda("quemfaz")}</div>` +
    `<div class="trilho" role="group" aria-label="Quem faz">${p("", "Tudo")}${p("eu", "Só eu")}${p("ia", "Com IA")}</div></div>`;
}
function hjVazioDoQuem(todas, quem = T.quem) {
  if (!quem || !todas.length || hjFiltroQuem(todas, quem).length) return "";
  return vazio("Nada por aqui", quem === "ia" ? "Nenhuma tarefa com IA hoje. Toque em Tudo para ver as outras." : "Nenhuma tarefa só sua hoje. Toque em Tudo para ver as outras.");
}

/* ---------- a tela ---------- */
function telaHoje() {
  hjLigarRelogio();
  const seg = HJ_SEGMENTOS.some(([v]) => v === T.subs.hoje) ? T.subs.hoje : "hoje", topo = hjSegmentos(seg);
  if (seg === "agora") { hjMarcaVista = marcaDosHorarios(); return [topo, blocoTimer(), hjFileiraQuem(hjFilaDoModo(T.torre.ctx, T.torre.min)), hjCartaoAgora()].filter(Boolean).join("\n"); }
  if (seg === "amanha") return topo + (typeof semTelaAmanha === "function" ? semTelaAmanha() : vazio("Amanhã", "A visão de amanhã ainda está sendo montada."));
  if (seg === "semana") return topo + (typeof semTelaSemana === "function" ? semTelaSemana() : vazio("Semana", "A visão da semana ainda está sendo montada."));
  if (seg === "agenda") return topo + (typeof telaAgenda === "function" ? telaAgenda() : vazio("Agenda", "A agenda ainda está sendo montada."));
  hjMarcaVista = marcaDosHorarios();
  const ms = agora(), lista = paraHoje(), rotina = rotinaDoDia(diaDeAgora(ms));
  return [
    topo,
    blocoFinanceiroHoje(),
    blocoConvites(),
    hjCeu(lista, ms),
    blocoTimer(),
    blocoAvisosAntecipados(),
    faixaFimDeBloco(ms),
    blocoNaoConfirmados(),
    blocoDaVez(),
    hjFaixaCongestionamento(ms),
    typeof blocoAjustesDoCelular === "function" ? blocoAjustesDoCelular() : "",
    hjRevisaoAtrasada(ms),
    hjPercepcoes(ms),
    hjEntradaVelha(ms),
    hjVencidasFora(ms),
    rotina ? `<p class="rotina-hoje">Rotina: ${esc(rotina.nome)}</p>` : "",
    hjFileiraQuem(lista),
    `<div class="hj-ferramentas"><button type="button" class="bt" data-acao="dia135">${ICO.agenda}Montar o dia 1-3-5</button>${ajuda("dia135")}</div>`,
    hjVazioDoQuem(lista),
    hjCorpoEmTres(ms),
  ].filter(Boolean).join("\n");
}
function hjSegmentos(seg) {
  return `<div class="segmentos-linha"><div class="segmentos" role="group" aria-label="O que ver">${HJ_SEGMENTOS.map(([v, nome, ico]) =>
    `<button type="button" class="segmento" data-acao="seg" data-seg="${v}" aria-pressed="${seg === v}">${ICO[ico]}<span>${nome}</span></button>`).join("")}</div>${ajuda("segmentos")}</div>`;
}

/* ---------- o ceu do dia ---------- */
/* O aviao: desenhado onde estava e levado ao lugar novo no quadro seguinte, para o left deslizar (.9s no estilo). As
   milhas do dia, do mesmo jeito: o numero de antes no desenho, e os digitos rolam ate o novo (contadorRolando). */
let hjAviaoEm = null, hjMilhasEm = null;
/* As fichas do ceu: as milhas de hoje (so com alguma) e a sequencia de dias (cfg.sequencia), que so aparece com 2 dias ou
   mais e se o ultimo dia com algo feito foi hoje ou ontem (ontem: hoje ainda pode continuar). */
/* Os dias seguidos da sequencia (cfg.sequencia) que valem agora: 0 abaixo de 2 dias ou se o ultimo dia feito nao foi hoje nem ontem. */
function sequenciaVigente(ms) {
  const hoje = diaDeAgora(ms), s = (PV.cfg || {}).sequencia;
  return s && Number(s.dias) >= 2 && (s.dia === hoje || s.dia === diaMais(ms, -1)) ? Number(s.dias) : 0;
}
function hjFichasDoCeu(ms) {
  const hoje = diaDeAgora(ms), milhas = milhasDoDia(PV.itens.values(), hoje), de = hjMilhasEm === null || reduzMovimento() ? milhas : hjMilhasEm;
  hjMilhasEm = milhas;
  if (milhas && de !== milhas) hjRolarMilhas(de, milhas);
  const dias = sequenciaVigente(ms);
  const fichas = (milhas ? `<span class="ceu-chip mono"><b class="ceu-milhas-n">${de}</b> milhas hoje</span>` : "") +
    (dias ? `<span class="ceu-chip mono">${plural(dias, "dia seguido", "dias seguidos")}</span>${ajuda("sequencia")}` : "");
  return fichas ? `<div class="ceu-fichas">${fichas}</div>` : "";
}
function hjRolarMilhas(de, para) {
  const rolar = () => { const el = document.querySelector(".ceu-do-dia .ceu-milhas-n"); if (el) contadorRolando(el, de, para, 700); };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => requestAnimationFrame(rolar));
  else setTimeout(rolar, 0);
}
function hjCeu(lista, ms) {
  const feitas = lista.filter(i => i.feitoEm).length, total = lista.length, abertas = total - feitas, pousou = total > 0 && !abertas;
  const d = new Date(ms), data = `${DIAS_DA_SEMANA[d.getDay()]}, ${d.getDate()} de ${HJ_MESES[d.getMonth()]}`;
  const ate = 4 + (total ? feitas / total : 0) * 88, de = hjAviaoEm === null ? ate : hjAviaoEm;
  hjAviaoEm = ate;
  if (de !== ate) hjAvancarAviao();
  const nEntrada = abertos("entrada").length, nAguardando = abertos("aguardando").length;
  return `<header class="ceu-do-dia ${ceuDoDia(ms)}${pousou ? " pousou" : ""}"><div class="ceu-cab"><p class="ceu-data">${esc(data)}</p>
      <span class="ceu-placar mono">${pousou ? "Dia pousado" : total ? `${feitas} de ${total}` : "Dia livre"}</span>${ajuda("hoje")}</div>${hjFichasDoCeu(ms)}
    <div class="ceu-voo" title="O avião anda conforme você conclui as ações de hoje"><div class="pista"></div><div class="aviao" style="left:${de.toFixed(1)}%" data-ate="${ate.toFixed(1)}">${ICO.aviao}</div></div>
    <div class="ceu-contadores" role="group" aria-label="Painel do dia"><button type="button" class="ceu-n" data-ir="entrada"><b class="mono${nEntrada ? " alerta" : ""}">${nEntrada}</b><span>Entrada</span></button><div class="ceu-n"><b class="mono">${abertas}</b><span>Para hoje</span></div><button type="button" class="ceu-n" data-ir="acoes" data-sub="aguardando"><b class="mono">${nAguardando}</b><span>Aguardando</span></button></div></header>`;
}
function hjAvancarAviao() {
  const ir = () => { const a = document.querySelector(".ceu-do-dia .aviao"); if (a && a.dataset && a.dataset.ate) a.style.left = a.dataset.ate + "%"; };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => requestAnimationFrame(ir));
  else setTimeout(ir, 0);
}

/* ---------- o cartao Agora ---------- */
function hjCartaoAgora() {
  const local = ctxVivo(T.torre.ctx), min = Number(T.torre.min) || 0;
  const lugares = [["", "Qualquer lugar"], ...locais()].map(([c, n]) => `<option value="${esc(c)}"${c === local ? " selected" : ""}>${esc(n)}</option>`).join("");
  const tempos = HJ_TEMPOS.map(([m, n]) => `<option value="${m}"${m === min ? " selected" : ""}>${n}</option>`).join("");
  const topo = `<div class="agora-cab"><h2>O que faço agora?</h2>${ajuda("agora-cartao")}</div>
    <div class="agora-filtros">${campo("Onde estou", `<select id="agora-ctx">${lugares}</select>`, "agora-filtros")}${campo("Quanto tempo", `<select id="agora-min">${tempos}</select>`)}</div>`;
  const x = hjMissao(), { missao, fila } = x;
  if (!missao) return `<section class="cartao agora-cartao" aria-label="Agora">${topo}${hjFimDaFila(x, "Pista livre")}</section>`;
  const id = esc(missao.id), dias = (T.torre.modo || "hoje") === "dias", ms = agora();
  const contador = `${x.vistos + 1} de ${x.total} ${dias ? "dos próximos dias" : "de hoje"}`;
  const dia = dias ? hjChipDoDia(missao, ms) : "";
  const volta = dias ? '<button type="button" class="bt leve" data-acao="agora-recomecar">Voltar para hoje</button>' : "";
  return `<section class="cartao agora-cartao" aria-label="Agora">${topo}<p class="agora-contador mono">${contador}${dia ? ` <span class="etq">${esc(dia)}</span>` : ""}</p>${fichaItem(missao, { modo: "simples", deslizar: false })}
    <div class="agora-botoes"><button type="button" class="bt forte" data-acao="agora-fazer" data-id="${id}">${ICO.relogio}Fazer agora</button><button type="button" class="bt" data-acao="agora-proximo">Próximo</button>${
      fila.length ? '<button type="button" class="bt" data-acao="agora-trocar">Trocar</button>' : ""}<button type="button" class="bt" data-acao="agora-adiar" data-id="${id}">Adiar</button>${volta}</div></section>`;
}
/* O chip do dia da missao nos proximos dias: "amanha", "sex, 20", "prazo 28/12" (so o prazo, alem dos 7 dias) ou "sem data". */
function hjChipDoDia(i, ms) {
  const d = diaDaMissao(i, ms);
  if (!d) { const p = diaDoPrazo(i); return p ? `prazo ${p.slice(8, 10)}/${p.slice(5, 7)}` : "sem data"; }
  if (d === diaMais(ms, 1)) return "amanhã";
  return `${DIAS_DA_SEMANA[new Date(d + "T12:00").getDay()].slice(0, 3)}, ${Number(d.slice(8, 10))}`;
}
/* O fim da fila (cartao e torre): passou por todas, ou nada para ver. Sempre com a saida: os proximos dias, recomecar ou
   voltar para hoje. */
function hjFimDaFila(x, titulo) {
  const dias = (T.torre.modo || "hoje") === "dias", bt = (acao, nome, forte) => `<div class="agora-botoes"><button type="button" class="bt${forte ? " forte" : ""}" data-acao="${acao}">${nome}</button></div>`;
  const dois = (a, b) => `<div class="agora-botoes"><button type="button" class="bt forte" data-acao="${a[0]}">${a[1]}</button><button type="button" class="bt" data-acao="${b[0]}">${b[1]}</button></div>`;
  if (x.acabou) return dias ? vazio(titulo, "Você passou por tudo dos próximos dias.") + bt("agora-recomecar", "Recomeçar pelo de hoje", true)
    : vazio(titulo, x.total === 1 ? "Você passou pela única de hoje." : `Você passou pelas ${x.total} de hoje.`) + dois(["agora-dias", "Ver os próximos dias"], ["agora-recomecar", "Recomeçar"]);
  if (dias) return vazio(titulo, "Nada marcado para os próximos dias.") + bt("agora-recomecar", "Voltar para hoje", true);
  const filtro = ctxVivo(T.torre.ctx) || Number(T.torre.min) || T.quem;
  return vazio(titulo, filtro ? esc(hjSemMissao()) : "Nada para hoje.") + bt("agora-dias", "Ver os próximos dias", true);
}
/* Os seletores do cartao (o evento change, pelo id): o lugar e o tempo valem para a sessao, no cartao e na torre. */
function hjEscolheuNoCartao(el) {
  if (!el || (el.id !== "agora-ctx" && el.id !== "agora-min")) return;
  if (el.id === "agora-ctx") T.torre.ctx = ctxVivo(String(el.value || ""));
  else T.torre.min = hjTempoValido(el.value);
  hjMudouAMissao();
}
const hjTempoValido = v => { const m = Number(v); return HJ_TEMPOS.some(([x]) => x === m) ? m : 0; };
/* Lugar, tempo ou Quem faz mudaram: a missao volta a ser a da regra; a torre aberta volta ao topo, com 5 na fila. */
function hjMudouAMissao(manterEscolha) {
  if (!manterEscolha) T.torre.id = "";
  botoesMudaram();
  desenhar();
  const f = folhaAtual && folhaAtual.torre;
  if (f) { if (!manterEscolha) f.n = 5; redesenharFolha("#nenhum"); folhaNoTopo(); }
}
/* Os proximos dias, ou de volta ao de hoje: a fila recomeca do zero (nada pulado, a escolha da torre some). */
function hjTrocarDeFila(modo) {
  T.torre.modo = modo;
  T.torre.pulados = [];
  T.torre.id = "";
  hjMudouAMissao();
}
/* Fazer agora: poe em hoje, liga o timer (os minutos da tarefa, ou 25, ate o tempo que ele tem) e abre a folha Agora. */
function hjFazerAgora(id) {
  if (toqueRepetido()) return;
  const it = acharItem(id);
  if (!it || it.feitoEm || !ATIVAS.includes(it.lista)) { brinde("Esta tarefa já mudou."); return desenhar(); }
  const lim = Number(T.torre.min) || 0, min = Math.max(1, Math.min(Number(it.minutos) || 25, lim || 600));
  if (!marcadaParaHoje(it)) { porEmHoje(it); Banco.item(it); }
  iniciarTimer(min, tituloComMae(it), it.id);
  botoesMudaram();
  if (folhaAtual && folhaAtual.torre) fecharFolha();
  if (T.rota !== "hoje") navegar("hoje"); else desenhar();
  abrirAgora(it.id);
  brinde(`Timer de ${min} min ligado.`);
}

/* ---------- a torre: a missao e a fila, com o lugar, o tempo e Quem faz ---------- */
function abrirTorre() {
  const S = { n: 5 };
  botoesMudaram();
  abrirFolha({ torre: S, viva: true, desenhar: () => hjDesenharTorre(S) });
}
function hjDesenharTorre(S) {
  const local = ctxVivo(T.torre.ctx), min = Number(T.torre.min) || 0;
  const onde = `<div class="rotulo">Onde você está?</div><div class="trilho" role="group" aria-label="Onde você está">${[["", "Qualquer lugar"], ...locais()].map(([c, n]) =>
    `<button type="button" class="pilula" data-acao="torre-local" data-c="${esc(c)}" aria-pressed="${local === c}">${esc(n)}</button>`).join("")}</div>`;
  const tempos = `<div class="rotulo">Quanto tempo você tem?</div><div class="trilho" role="group" aria-label="Quanto tempo você tem">${HJ_TEMPOS.map(([m, n]) =>
    `<button type="button" class="pilula" data-acao="torre-min" data-min="${m}" aria-pressed="${min === m}">${n}</button>`).join("")}</div>`;
  const topo = cabecalhoFolha("Torre de controle", "torre") + onde + tempos + hjFileiraQuem(hjFilaDoModo(T.torre.ctx, T.torre.min));
  const x = hjMissao(), { missao, fila } = x, dias = (T.torre.modo || "hoje") === "dias";
  if (!missao) return topo + hjFimDaFila(x, "Nenhuma missão");
  const vistas = fila.slice(0, S.n), id = esc(missao.id);
  const milhas = i => (MILHAS.includes(i.milhas) && i.milhas !== 500 ? `<span class="etq">${i.milhas} milhas</span>` : "");
  const linha = i => `<button type="button" class="fila-torre" data-acao="torre-fila" data-id="${esc(i.id)}"><span class="titulo">${esc(i.titulo) || "(sem título)"}</span><span class="meta">${etiquetas(i)}${milhas(i)}</span></button>`;
  const naFila = vistas.length ? `<div class="rotulo">Na fila</div><div class="fichas">${vistas.map(linha).join("")}</div>` +
    (fila.length > vistas.length ? '<button type="button" class="bt leve" data-acao="torre-mais">Ver mais</button>' : "") : "";
  const chip = dias ? ` <span class="etq">${esc(hjChipDoDia(missao, agora()))}</span>` : "", volta = dias ? '<button type="button" class="bt leve" data-acao="agora-recomecar">Voltar para hoje</button>' : "";
  return topo + `<div class="rotulo">Sua missão agora${chip}</div>${fichaItem(missao, { modo: "simples", deslizar: false })}` + volta +
    rodape(`<button type="button" class="bt" data-acao="agora-adiar" data-id="${id}">Adiar</button><button type="button" class="bt" data-acao="agora-proximo">Próximo</button><button type="button" class="bt forte" data-acao="torre-ir" data-id="${id}">${ICO.relogio}Fazer agora</button>`) + naFila;
}

/* ---------- as faixas ---------- */
/* O bloco que acabou com tarefa aberta: ate 3 resolvidas ali mesmo (a linha e a do folhas-tarefa.js); mais, a folha. */
function faixaFimDeBloco(agoraMs) {
  const f = fimDeBlocoPendente(agoraMs);
  if (!f) return "";
  const prox = proximoBloco(agoraMs), n = f.itens.length, dia = diaDeAgora(agoraMs), mostrar = f.itens.slice(0, 3), bloco = esc(f.bloco.id);
  const passar = n > 1 ? `<button type="button" class="bt" data-acao="bloco-passar" data-dia="${dia}" data-id="${bloco}">Passar as ${n} para ${prox ? esc(prox.nome) : "amanhã cedo"}</button>` : "";
  const ver = n > mostrar.length ? `<button type="button" class="bt" data-acao="bloco-ver" data-dia="${dia}" data-id="${bloco}">Ver todas as ${n}</button>` : "";
  return `<section class="aviso faixa fim-bloco"><div class="faixa-cab"><span>${esc(f.bloco.nome)} terminou com ${plural(n, "tarefa aberta", "tarefas abertas")}</span>${ajuda("fimdebloco")}</div>
    <div class="fichas">${mostrar.map(i => linhaFimDeBloco(i, prox, agoraMs)).join("")}</div>${passar || ver ? `<div class="av-botoes">${passar}${ver}</div>` : ""}</section>`;
}
/* O lembrete cuja hora passou sem resposta: Feito · Adiar · Horario · Visto. A linha da Task 10 (blocoNaoConfirmada),
   quando existir, desenha cada uma. O data-secao e a chave do bloco (blocos.js): o titulo muda com o plural. */
let hjAdiandoAviso = null;  // a tarefa que mostra as opcoes de Adiar
function blocoNaoConfirmados() {
  const lista = naoConfirmados(PV.itens.values(), PV.respostas, PV.tipos, agora());
  if (!lista.length) return "";
  const linha = typeof blocoNaoConfirmada === "function" ? blocoNaoConfirmada : hjLinhaNaoConfirmada;
  return `<section class="aviso faixa nao-confirmadas" data-secao="nao-confirmadas"><div class="faixa-cab"><h2>${lista.length === 1 ? "Não confirmada" : "Não confirmadas"}</h2>${ajuda("naoconfirmada")}</div>
    <div class="fichas">${lista.map(i => linha(i)).join("")}</div></section>`;
}
function hjLinhaNaoConfirmada(it) {
  const id = esc(it.id), bt = (acao, rotulo, extra = "", forte = false) => `<button type="button" class="bt${forte ? " forte" : ""}" data-acao="${acao}" data-id="${id}"${extra}>${rotulo}</button>`;
  const botoes = hjAdiandoAviso === it.id
    ? bt("hj-aviso-resp", "10 min", ' data-r="adiado" data-o="10"') + bt("hj-aviso-resp", "1 hora", ' data-r="adiado" data-o="60"') +
      bt("hj-aviso-resp", "Amanhã", ' data-r="adiado" data-o="amanha"') + bt("hj-aviso-horario", "Horário")
    : bt("hj-aviso-resp", "Feito", ' data-r="feito"', true) + bt("hj-aviso-adiar", "Adiar", ' aria-expanded="false"') + bt("hj-aviso-horario", "Horário") + bt("hj-aviso-resp", "Visto", ' data-r="visto"');
  return `<div class="cartao nc-linha"><button type="button" class="fim-titulo" data-acao="editar" data-id="${id}">${esc(it.titulo) || '<span class="apagado">(sem título)</span>'}</button>
    <span class="meta"><span class="etq amb">${esc(quandoCurto(it.quando))}</span></span><div class="av-botoes">${botoes}</div></div>`;
}
/* Feito conclui pela ficha (brinde, milhas, celebracao); Adiar leva a hora (a estrela segue o dia); Visto cala e deixa aberta. */
function hjResponderAviso(id, resposta, opcao) {
  const it = acharItem(id);
  hjAdiandoAviso = null;
  if (!it || !it.quando || it.feitoEm) return desenhar();
  if (resposta === "adiado") {
    const quando = adiarPara(it.quando, opcao, agora());
    ftGravarMudanca(id, estrelaNoDia(it, { quando }));  // cala o aparelho e grava como adiada
    botoesMudaram();
    desenhar();
    return brinde(`Adiada para ${quandoCurto(quando)}.`);
  }
  if (typeof pararNoAparelho === "function") pararNoAparelho(chaveDoLembrete({ id: it.id, quando: it.quando }));  // cala ja
  if (resposta === "feito") return ACOES.concluir({ id, para: "feita" });
  Banco.resposta({ item: it.id, quando: it.quando, resposta: "visto" });
  botoesMudaram();
  desenhar();
  brinde("Visto. A tarefa continua aberta.");
}
/* A vez da escala: passos esperando uma decisao e rascunhos que seguram o voo. As acoes (vez-abrir, vez-depois,
   voo-abrir) sao da tela dos planos. */
function blocoDaVez() {
  const linhas = [], rascunhos = new Set();
  for (const p of planosVivos()) {
    const v = vezPendente(p);
    if (v) linhas.push(`<div class="cartao vez-linha"><div class="vez-txt"><b>${esc(p.destino)}${v.escala ? ` › ${esc(v.nome)}` : ""}</b><small>${plural(v.passos.length, "passo pode virar tarefa", "passos podem virar tarefa")}</small></div>
      <div class="av-botoes"><button type="button" class="bt forte" data-acao="vez-abrir" data-id="${esc(p.id)}">Escolher</button><button type="button" class="bt" data-acao="vez-depois" data-id="${esc(p.id)}">Agora não</button></div></div>`);
    const e = trechoDaVez(p);
    for (const q of planosEsperados(p)) if (q.estado === "rascunho" && !rascunhos.has(q.id)) {
      rascunhos.add(q.id);
      linhas.push(`<div class="cartao vez-linha"><div class="vez-txt"><b>Falta montar “${esc(q.destino)}”</b><small>Ele chega em “${esc(e ? e.nome : p.destino)}”${e ? `, de “${esc(p.destino)}”` : ""}</small></div>
        <div class="av-botoes"><button type="button" class="bt forte" data-acao="voo-abrir" data-id="${esc(q.id)}">Continuar</button></div></div>`);
    }
  }
  return linhas.length ? `<section class="aviso faixa vez"><div class="faixa-cab"><h2>Próxima escala dos voos</h2>${ajuda("vez")}</div><div class="fichas">${linhas.join("")}</div></section>` : "";
}
function hjFaixaCongestionamento(ms) {
  const c = congestionamento(ms);
  return c ? `<div class="aviso congest"><button type="button" class="abre" data-acao="congestionamento">${esc(textoDoCongestionamento(c))}</button>${ajuda("congestionamento")}</div>` : "";
}
function hjRevisaoAtrasada(ms) {
  const ultima = (PV.cfg.revisao && PV.cfg.revisao.ultima) || 0;
  if (!PV.itens.size || ms - ultima <= 7 * 864e5) return "";
  return `<div class="aviso"><span>Faz mais de uma semana desde a última revisão semanal.</span><span class="av-botoes">${ajuda("revisao")}<button type="button" class="bt" data-acao="revisao">${typeof revTextoDoBotao === "function" ? revTextoDoBotao() : "Fazer agora"}</button></span></div>`;
}
/* Nada fica invisivel: o que espera decisao na caixa de entrada ha 2 dias ou mais (dias do calendario). */
/* A vencida que ele marcou para outro dia saiu do Hoje (prazoPuxaParaHoje, 15/12/2026): um aviso leva para a aba Vencidos,
   para ela nao sumir de vista. */
function hjVencidasFora(ms) {
  const n = acVencidas(ms).filter(i => !acPuxaParaHoje(i, ms) && !ehDeHoje(i)).length;  // o passo da vez, pelo prazo da mae
  if (!n) return "";
  return `<div class="aviso vencidas-fora"><span>${plural(n, "tarefa vencida marcada", "tarefas vencidas marcadas")} para outro dia.</span>` +
    `<span class="av-botoes">${ajuda("vencidos")}<button type="button" class="bt" data-ir="acoes" data-sub="vencidos">Ver</button></span></div>`;
}
function hjEntradaVelha(ms) {
  const hoje = diaDeAgora(ms), dias = i => (Number(i.criado) > 0 ? celDiasEntre(celDiaDe(i.criado), hoje) : 0);
  const velhos = abertos("entrada").filter(i => dias(i) >= 2);
  if (!velhos.length) return "";
  const d = Math.min(...velhos.map(dias));  // todos esperam pelo menos isso
  return `<div class="aviso entrada-velha"><span>${plural(velhos.length, "item espera", "itens esperam")} decisão há ${plural(d, "dia", "dias")}.</span>` +
    `<span class="av-botoes">${ajuda("entradavelha")}<button type="button" class="bt" data-acao="triar">Triar</button></span></div>`;
}

/* ---------- as listas ---------- */
/* zona: onde soltar uma tarefa arrastada ("bloco:<id>"; "bloco:" = Qualquer hora) */
const hjSecao = (id, titulo, chave, corpo, zona) => `<section class="secao" data-secao="${id}"${zona != null ? ` data-solta="${zona}"` : ""}>` +
  `<header><div class="esq"><h2>${titulo}</h2>${ajuda(chave)}</div></header>${corpo}</section>`;
const HJ_NADA = ["Nada marcado para hoje", "Toque na estrela de uma ação, use Montar o dia ou escreva aqui embaixo."];
/* O Hoje em tres blocos (5.3): Planos de voo no topo, com a cor de destaque; Tarefas avulsas, com a linha rapida e o
   convite do dia vazio; a lembranca das listas; e Rotina no fim, discreta e recolhivel. Cada bloco: as abertas na ordem de
   sempre (hojeEmTres) e as feitas de hoje no fim, esmaecidas, sem deslizar (o gesto as reabriria sem aviso). O contador e
   "feitas de total" do que o filtro Quem faz mostra. Planos e Rotina vazios somem. */
function hjCorpoEmTres(ms) {
  const f = hjFiltroQuem, t0 = hojeEmTres(ms), t = { planos: f(t0.planos), avulsas: f(t0.avulsas), rotina: f(t0.rotina) };
  const dia = diaDeAgora(ms), blocos = blocosDoDia(dia), min = minDeAgora(ms);
  const linhas = l => `<div class="fichas">${l.map(i => fichaItem(i, { etqExtra: hjEtqDoHoje(i, dia, blocos, min), deslizar: !i.feitoEm })).join("")}</div>`;
  const conta = l => (l.length ? `<span class="conta hj-conta mono">${l.filter(i => i.feitoEm).length} de ${l.length}</span>` : "");
  const cab = (titulo, chave, l) => `<header><div class="esq"><h2>${titulo}</h2>${conta(l)}${ajuda(chave)}</div></header>`;
  const diaVazio = !t0.planos.length && !t0.avulsas.length && !t0.rotina.length;  // o convite so no dia vazio de verdade
  hjLerRotinaFechada();
  return [
    t.planos.length ? `<section class="secao hj-planos" data-secao="planos">${cab("Planos de voo", "hjplanos", t.planos)}${linhas(t.planos)}</section>` : "",
    `<section class="secao hj-avulsas" data-secao="avulsas">${cab("Tarefas avulsas", "hjavulsas", t.avulsas)}` +
      `${t.avulsas.length ? linhas(t.avulsas) : diaVazio ? vazio(...HJ_NADA) : ""}${linhaRapida("hoje", "Algo para fazer hoje…")}</section>`,
    hjLembranca(),
    hjSemData(),
    t.rotina.length ? `<div class="secao hj-rotina" data-secao="rotina">${secaoRecolhivel("hj-rotina", `Rotina ${conta(t.rotina)}`, linhas(t.rotina), true, "hjrotina")}</div>` : "",
  ].filter(Boolean).join("\n");
}
/* As etiquetas que so o Hoje poe: o bloco da grade em que a aberta cai (com "agora" no bloco em andamento; a linha do tempo
   saiu na 5.3) e, no passo de uma tarefa, o plano da mae (o plano do proprio item ja vem nas etiquetas). */
function hjEtqDoHoje(i, dia, blocos, min) {
  const b = blocos && !i.feitoEm ? blocos.find(x => noBloco(i, dia, x)) : null;
  const agoraAqui = b && minDeHora(b.inicio) <= min && min < minDeHora(b.fim);
  const p = !i.plano ? hjPlanoDe(i) : null;
  return (b ? `<span class="etq">${esc(b.nome)}${agoraAqui ? " · agora" : ""}</span>` : "") +
    (p ? `<span class="etq mag">${esc(String(p.destino || "").replace(/^Exemplo: /, "").slice(0, 22))}</span>` : "");
}
/* A Rotina recolhida fica guardada neste aparelho (as outras dobras valem ate fechar o app). */
const HJ_ROTINA_FECHADA = "pv:hoje-rotina-fechada";
function hjLerRotinaFechada() {
  if (dobrasLembradas.has("hj-rotina")) return;
  try { if (typeof localStorage !== "undefined" && localStorage.getItem(HJ_ROTINA_FECHADA) === "1") lembrarDobra("hj-rotina", false); } catch (e) { /* sem disco, vale aberta */ }
}
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("toggle", ev => {
  const d = ev.target;
  if (!d || d.id !== "hj-rotina") return;
  try { if (typeof localStorage !== "undefined") localStorage.setItem(HJ_ROTINA_FECHADA, d.open ? "0" : "1"); } catch (e) { /* sem disco: so nesta abertura */ }
}, true);
/* A lembranca das listas (lembranca.js), logo depois de Vence hoje: um cartao por item, com o nome da lista, o de cima (se
   houver) e o texto, que abre a folha do item, a mesma da lista. Fazer hoje vira tarefa com a estrela de hoje; Marcar
   data abre a folha Virar tarefa; Agora nao tira do cartao desta vez. Os cartoes trocam a cada abertura do app. Sem nada
   para lembrar, nada. */
function hjLembranca() {
  const its = lembrancasDaVez();
  return its.length ? hjSecao("lembranca", "Para relembrar", "lembranca", `<div class="fichas">${its.map(hjCartaoDaLembranca).join("")}</div>`) : "";
}
function hjCartaoDaLembranca(it) {
  const id = esc(it.id), listaId = listaDoItem(it), L = listaPorId(listaId), p = listaArvore(listaId).pai.get(it.id), de = p ? acharItem(p) : null;
  const botao = (acao, nome, forte) => `<button type="button" class="bt${forte ? " forte" : ""}" data-acao="${acao}" data-id="${id}">${nome}</button>`;
  return `<div class="cartao lb-cartao"><button type="button" class="lb-texto" data-acao="hj-lemb-abrir" data-id="${id}">` +
    `<small class="lb-lista">${esc(L ? L.nome : "")}</small>${de ? `<span class="de-mae">↳ ${esc(de.titulo) || "(sem título)"}</span>` : ""}` +
    `<span class="titulo">${esc(it.titulo) || '<span class="apagado">(sem título)</span>'}</span></button>` +
    `<div class="lb-botoes">${botao("hj-lemb-hoje", "Fazer hoje", true)}${botao("hj-lemb-data", "Marcar data")}${botao("hj-lemb-nao", "Agora não")}</div></div>`;
}
/* Fazer hoje: vira tarefa de hoje e continua na lista (itemViraTarefa, listas-acoes.js). O cartao nao o mostra mais, e
   outro nao entra no lugar. */
function hjFazerHojeDaLembranca(id) {
  const r = lsTentar(() => itemViraTarefa(id, { modo: "hoje" }));
  botoesMudaram();
  desenhar();
  if (!r) return;
  const l = listaPorId(listaDoItem(r.item));
  lsAvisar(`Virou tarefa e entrou em Hoje. Continua em ${l ? l.nome : "Um dia"}.`, r.rastro);
}
/* Agora nao: so nesta tela (lembranca.js). O Desfazer devolve o cartao, se a vez ainda e a mesma. */
function hjDispensarLembranca(id) {
  const r = lsTentar(() => dispensarLembranca(id));
  botoesMudaram();
  desenhar();
  if (r) brinde("Fica para a próxima volta da lista.", () => {
    if (!voltarLembranca(id)) brinde("Isso já mudou. Nada foi desfeito.");
    botoesMudaram();
    desenhar();
  });
}

/* ---------- Montar o dia 1-3-5 ---------- */
const hjTamanho = i => (i.minutos >= 60 || (!i.minutos && i.importante && i.urgente) ? "g" : i.minutos && i.minutos <= 15 ? "p" : "m");
function abrirDia135() {
  botoesMudaram();
  abrirFolha({ dia135: true, viva: true, desenhar: hjDesenharDia135 });
}
/* A tarefa com passo aberto da o lugar ao passo da vez, com o nome dela em cima, como no Hoje; os outros passos esperam a
   vez deles (trocarMaesPelaVez, passos.js). */
function hjDesenharDia135() {
  const ms = agora(), itens = [...PV.itens.values()];
  const prox = trocarMaesPelaVez([...abertos("proximas"), ...abertos("entrada").filter(i => venceHoje(i, ms))], itens, { soLiberados: true }), hoje = prox.filter(ehDeHoje);
  const n = t => hoje.filter(i => hjTamanho(i) === t).length, dia = diaISO(), blocos = blocosDoDia(dia) || [], livre = livreNoDia(dia, ms);
  const livreTotal = livre.geral + Object.values(livre.porContexto).reduce((s, v) => s + v, 0), tarefasMin = hoje.reduce((s, i) => s + (Number(i.minutos) || 30), 0);
  const grade = `<div class="dia-bloco">${blocos.length ? `<div class="rotulo-linha"><span class="rotulo">Seu dia</span>${ajuda("grade")}</div><ul class="dia-grade mono">${blocos.map(b =>
      `<li>${esc(b.inicio)}–${esc(b.fim)} · ${esc(b.nome)} · ${fmtHoras(minDeHora(b.fim) - minDeHora(b.inicio))}</li>`).join("")}</ul>` : ""}` +
    `<p class="sub">Tarefas de hoje: ${fmtHoras(tarefasMin)} · Livre nos blocos de tarefas: ${fmtHoras(livreTotal)}</p>` +
    (typeof abrirGrade === "function" ? '<button type="button" class="bt leve" data-acao="grade-abrir">Editar a grade</button>' : "") +
    (tarefasMin > livreTotal ? '<div class="aviso">Passa do tempo livre: o que sobrar não cabe nos blocos de hoje.</div>' : "") + "</div>";
  const grupo = (t, nome, teto) => {
    const l = prox.filter(i => hjTamanho(i) === t);
    return `<div class="dia-bloco"><div class="rotulo-linha"><span class="rotulo">${nome}</span><span class="dia-conta mono">${n(t)}/${teto}</span></div>` +
      `<div class="fichas">${l.map(hjLinhaDoDia135).join("") || '<p class="sub">Nenhuma deste tamanho.</p>'}</div></div>`;
  };
  return cabecalhoFolha("Montar o dia", "dia135") + '<p class="sub">Toque na estrela para escolher. O tamanho vem dos minutos estimados de cada ação.</p>' + grade +
    grupo("g", "1 grande (1 hora ou mais)", 1) + grupo("m", "3 médias", 3) + grupo("p", "5 pequenas (até 15 min)", 5) +
    rodape(`${ajuda("sapo")}<button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>`);
}
function hjLinhaDoDia135(i) {
  const id = esc(i.id), marcada = marcadaParaHoje(i);
  return `<div class="ficha dia-linha${i.sapo ? " sapo" : ""}"><button type="button" class="caixa" data-acao="dia-alternar" data-id="${id}" aria-pressed="${marcada}" aria-label="Pôr ou tirar de hoje">${ICO.estrela}</button>` +
    `<button type="button" class="corpo" data-acao="dia-alternar" data-id="${id}" aria-label="Pôr ou tirar de hoje: ${esc(i.titulo)}">${linhaDaMae(i)}<span class="titulo">${esc(i.titulo) || '<span class="apagado">(sem título)</span>'}</span><span class="meta">${etiquetas(i)}</span></button>` +
    `<button type="button" class="dia-sapo" data-acao="dia-sapo" data-id="${id}" aria-pressed="${!!i.sapo}" title="Sapo do dia">SAPO</button></div>`;
}
/* Estrela ou sapo pela folha: grava, refaz a tela e a folha, e trava o toque duplo (o segundo desfaria o primeiro). */
function hjNoDia135(fn, id) {
  if (toqueRepetido()) return;
  fn(id);
  botoesMudaram();
  desenhar();
  if (folhaAtual && folhaAtual.dia135) redesenharFolha("#nenhum");
}

/* ---------- o congestionamento ---------- */
function abrirCongestionamento() {
  const K = { id: null, modo: null };
  botoesMudaram();
  abrirFolha({ K, desenhar: () => hjDesenharCongestionamento(K) });
}
function hjDesenharCongestionamento(K) {
  const c = congestionamento(agora()), cab = cabecalhoFolha("Congestionamento", "congestionamento");
  if (!c) return cab + vazio("Pista livre", "Os prazos voltaram a caber no tempo livre.");
  const painel = i => {
    if (K.id !== i.id) return "";
    const id = esc(i.id);
    if (K.modo === "adiar") return `<div class="cg-painel">${campo("Novo prazo", `<input type="date" id="cg-data" value="${esc(diaDoPrazo(i))}">`)}<button type="button" class="bt forte" data-acao="hj-cg-adiar" data-id="${id}">Salvar</button></div>`;
    if (K.modo === "delegar") return `<div class="cg-painel">${campo("De quem você espera", '<input type="text" id="cg-quem" data-foco autocomplete="off">')}<button type="button" class="bt forte" data-acao="hj-cg-delegar" data-id="${id}">Delegar</button></div>`;
    if (K.modo === "desistir") return `<div class="av-botoes"><button type="button" class="bt" data-acao="hj-cg-umdia" data-id="${id}">Um dia</button><button type="button" class="bt perigo" data-acao="hj-cg-lixo" data-id="${id}">Lixo</button></div>`;
    return "";
  };
  const botao = (i, modo, nome) => `<button type="button" class="pilula" data-acao="hj-cg-painel" data-id="${esc(i.id)}" data-modo="${modo}" aria-pressed="${K.id === i.id && K.modo === modo}">${nome}</button>`;
  return cab + `<p class="sub">${esc(textoDoCongestionamento(c))}</p><div class="fichas">${c.itens.map(i => `<div class="cartao cg-item"><span class="titulo">${esc(i.titulo) || "(sem título)"}</span>
    <span class="meta"><span class="etq">${i.minutos ? fmtHoras(i.minutos) : "sem estimativa"}</span><span class="etq mag">prazo ${esc(nomeDoDia(diaDoPrazo(i)))}</span></span>
    <div class="trilho" role="group" aria-label="O que fazer">${botao(i, "adiar", "Adiar o prazo")}${botao(i, "delegar", "Delegar")}${botao(i, "desistir", "Desistir")}</div>${painel(i)}</div>`).join("")}</div>`;
}
/* A folha se refaz depois de cada saida: a tarefa sai da lista, a conta muda e, se fechou, a pista esta livre. */
function hjRefazerCongestionamento() {
  botoesMudaram();
  if (folhaAtual && folhaAtual.K) folhaAtual.K.id = folhaAtual.K.modo = null;
  if (!congestionamento(agora())) { if (folhaAtual && folhaAtual.K) fecharFolha(); else desenhar(); brinde("Pista livre."); return; }
  desenhar();
  redesenharFolha("#nenhum");
}
/* A folha e velha: a tarefa pode ter sido concluida ou apagada em outro aparelho. */
function hjAbertaNoCongestionamento(id) {
  const it = acharItem(id);
  if (it && !it.feitoEm && ATIVAS.includes(it.lista)) return it;
  hjRefazerCongestionamento();
  brinde(it && it.feitoEm ? "Essa tarefa já foi concluída." : "Essa tarefa não existe mais.");
  return null;
}
function hjMexerNoCongestionamento(id, mudou) {
  if (toqueRepetido()) return false;
  const it = hjAbertaNoCongestionamento(id);
  if (!it) return false;
  const x = copia(it);
  if ("lista" in mudou) itemAoTrocarDeLista(x, mudou.lista);  // sai de Um dia lembrando dela (listas-acoes.js)
  Banco.item(Object.assign(x, mudou));
  return true;
}

/* ---------- revisao (a guiada e da Task 13) ---------- */
function abrirRevisao() {
  if (typeof revAbrir === "function") return revAbrir();
  brinde("Revisão guiada chega em breve.");
}

/* ---------- concluir na lista: a linha sai deslizando ---------- */
/* O concluir e o da ficha.js (grava, brinda, celebra, pousa o dia): ele e chamado uma vez, com o mesmo argumento. Aqui so
   entra a saida: a linha que estava na lista volta por um instante como um fantasma no mesmo lugar, desliza para a
   direita e o envoltorio encolhe (max-height, nunca na ficha). Com movimento reduzido, nada: a lista ja esta certa. */
const hjConcluirDaFicha = ACOES.concluir;
async function hjConcluir(d, bt) {
  const id = d && d.id, antes = id ? acharItem(id) : null;
  const foto = antes && !antes.feitoEm && T.rota === "hoje" && !reduzMovimento() ? hjFotoDaLinha(id) : null;
  const r = await hjConcluirDaFicha(d, bt);
  const depois = foto ? acharItem(id) : null;
  if (depois && depois.feitoEm) hjFantasma(foto);
  return r;
}
/* A linha nas listas do Hoje (nao a do cartao Agora): o html, a secao, a linha de cima e a altura. */
function hjFotoDaLinha(id) {
  const palco = document.getElementById("palco");
  if (!palco || !palco.querySelectorAll) return null;
  const el = [...palco.querySelectorAll("[data-secao] .ficha[data-id]")].find(f => f.dataset.id === id);
  if (!el) return null;
  const irmaos = [...el.parentNode.children], k = irmaos.indexOf(el), antes = k > 0 ? irmaos[k - 1] : null;
  return { html: el.outerHTML, secao: el.closest("[data-secao]").dataset.secao, antes: antes && antes.dataset ? antes.dataset.id || null : null, altura: el.offsetHeight };
}
function hjFantasma(foto) {
  const palco = document.getElementById("palco"), secao = palco && [...palco.querySelectorAll("[data-secao]")].find(s => s.dataset.secao === foto.secao);
  if (!secao) return;
  const lista = secao.querySelector(".fichas"), g = document.createElement("div");
  g.className = "hj-saindo";
  g.setAttribute("aria-hidden", "true");
  g.inert = true;
  g.innerHTML = foto.html;
  const f = g.firstElementChild;
  if (f) for (const a of ["style", "data-id", "data-deslizar", "data-arrasta"]) f.removeAttribute(a);  // sem nome de transicao, sem gesto
  for (const el of g.querySelectorAll("[data-id], [data-acao]")) { el.removeAttribute("data-id"); el.removeAttribute("data-acao"); }  // e ninguem o acha
  g.style.maxHeight = foto.altura + "px";
  if (lista) {
    const ref = foto.antes ? [...lista.children].find(c => c.dataset && c.dataset.id === foto.antes) : null;
    lista.insertBefore(g, ref ? ref.nextSibling : lista.firstChild);
  } else (secao.querySelector(".tl-corpo") || secao).appendChild(g);
  void g.offsetHeight;  // o tamanho de partida vale antes de encolher
  g.classList.add("saindo");
  if (f) f.classList.add("feita");
  setTimeout(() => g.remove(), 300);
}

/* ---------- o relogio de 30 s: redesenha so quando um sinal do relogio mudou ---------- */
let hjRelogio = 0, hjMarcaVista = "";
function hjLigarRelogio() { if (!hjRelogio) hjRelogio = setTimeout(hjConferirHorarios, 30000); }
function hjConferirHorarios() {
  clearTimeout(hjRelogio);
  hjRelogio = 0;
  if (T.rota !== "hoje" || !PV.pronto) return;  // fora do Hoje para; o proximo desenho do Hoje religa
  hjLigarRelogio();
  if ((T.subs.hoje !== "hoje" && T.subs.hoje !== "agora") || folhaAtual || $("#visor") || document.visibilityState !== "visible") return;
  const ativo = document.activeElement;
  if (ativo && /^(INPUT|TEXTAREA|SELECT)$/.test(ativo.tagName)) return;  // nunca no meio do que ele escreve
  if (marcaDosHorarios() !== hjMarcaVista) desenhar();
}

/* Sem data (semdata.js), logo depois de Para relembrar: uma tarefa sem data por vez e o total. O texto abre a ficha;
   Concluir e o da linha de tarefa, a Lixeira e a da ficha. Sem os dados (ou antes de entrar) nao sorteia: uma leitura
   pela metade recomecaria o rodizio. Sem nenhuma, nada. */
function hjSemData() {
  const vez = PV.pronto && !PV.precisaEntrar ? semDataDaVez() : null;
  return vez ? hjSecao("semdata", "Sem data", "semdata", hjCartaoSemData(vez)) : "";
}
function hjCartaoSemData({ item: it, total }) {
  const id = esc(it.id), p = hjPlanoDe(it);
  const onde = p ? String(p.destino || "").replace(/^Exemplo: /, "") : it.lista === "aguardando" ? "Aguardando" : "Próximas";
  const botao = (acao, nome, mais = "", forte) => `<button type="button" class="bt${forte ? " forte" : ""}" data-acao="${acao}" data-id="${id}"${mais}>${nome}</button>`;
  return `<div class="cartao lb-cartao"><button type="button" class="lb-texto" data-acao="editar" data-id="${id}">` +
    `<small class="lb-lista">${esc(onde)}</small>${linhaDaMae(it)}<span class="titulo">${esc(it.titulo) || '<span class="apagado">(sem título)</span>'}</span></button>` +
    `<small class="lb-lista">${plural(total, "tarefa sem data", "tarefas sem data")}</small>` +
    `<div class="lb-botoes sd-botoes">${botao("hj-sd-data", "Dar data", "", true)}${botao("concluir", "Concluir", ' data-para="feita"')}` +
    `${botao("hj-sd-lixo", "Lixeira")}${botao("hj-sd-outra", "Ver outra")}</div></div>`;
}
/* Dar data: o Agendar do menu rapido; o passo do plano nao tem data, entao abre o Virar tarefa. */
function hjDarData(id) {
  const it = acharItem(id);
  if (!it) return desenhar();
  if (it.lista === "passo") return abrirVirarTarefa(id);
  abrirMenuRapido(id);
  ACOES["rapido-agendar"]({ id });
}

registrarTela("hoje", telaHoje);
registrarAba("hoje", "Hoje", ICO.hoje, 1);
registrarAcoes({
  concluir: hjConcluir,
  seg(d) { T.subs.hoje = HJ_SEGMENTOS.some(([v]) => v === d.seg) ? d.seg : "hoje"; desenhar(); },
  /* o cartao Agora */
  "agora-fazer"(d) { hjFazerAgora(d.id); },
  "agora-trocar"() { if (!toqueRepetido()) abrirTorre(); },
  "agora-proximo"() { hjProximaMissao(); },
  "agora-dias"() { if (!toqueRepetido()) hjTrocarDeFila("dias"); },
  "agora-recomecar"() { if (!toqueRepetido()) hjTrocarDeFila("hoje"); },
  "agora-adiar"(d) { if (!toqueRepetido() && d.id) abrirQuando(d.id); },
  /* a torre */
  torre() { if (!toqueRepetido()) abrirTorre(); },
  "torre-local"(d) { T.torre.ctx = ctxVivo(String(d.c || "")); hjMudouAMissao(); },
  "torre-min"(d) { T.torre.min = hjTempoValido(d.min); hjMudouAMissao(); },
  "torre-fila"(d) { T.torre.id = String(d.id || ""); hjMudouAMissao(true); },
  "torre-mais"() { const f = folhaAtual && folhaAtual.torre; if (f) { f.n += 5; redesenharFolha("#nenhum"); } },
  "torre-ir"(d) { hjFazerAgora(d.id); },
  /* Quem faz: um filtro so, no Hoje, no cartao e na torre */
  "hj-quem"(d) { T.quem = d.q === "ia" || d.q === "eu" ? d.q : ""; hjMudouAMissao(); },
  /* Montar o dia */
  dia135() { if (!toqueRepetido()) abrirDia135(); },
  "dia-alternar"(d) { hjNoDia135(alternarHoje, d.id); },
  "dia-sapo"(d) { hjNoDia135(alternarSapo, d.id); },
  /* a lembranca das listas */
  "hj-lemb-abrir"(d) { if (!toqueRepetido()) abrirItemDaLista(d.id); },
  "hj-lemb-hoje"(d) { if (!toqueRepetido()) hjFazerHojeDaLembranca(d.id); },
  "hj-lemb-data"(d) { if (!toqueRepetido()) abrirVirarTarefa(d.id); },
  "hj-lemb-nao"(d) { if (!toqueRepetido()) hjDispensarLembranca(d.id); },
  /* o bloco Sem data: a proxima tarefa entra no mesmo lugar, entao a Lixeira e o Ver outra travam o toque repetido */
  "hj-sd-data"(d) { if (!toqueRepetido()) hjDarData(d.id); },
  "hj-sd-lixo"(d) { if (toqueRepetido()) return; botoesMudaram(); fxLixo(d.id); },
  "hj-sd-outra"() { if (toqueRepetido()) return; botoesMudaram(); verOutraSemData(); desenhar(); },
  /* nao confirmadas */
  "hj-aviso-resp"(d) {
    if (toqueRepetido() || !["feito", "adiado", "visto"].includes(d.r) || (d.r === "adiado" && !["10", "60", "amanha"].includes(d.o))) return;
    hjResponderAviso(d.id, d.r, d.o);
  },
  "hj-aviso-adiar"(d) { if (toqueRepetido()) return; hjAdiandoAviso = hjAdiandoAviso === d.id ? null : d.id; botoesMudaram(); desenhar(); },
  "hj-aviso-horario"(d) { if (toqueRepetido()) return; hjAdiandoAviso = null; abrirQuando(d.id); },
  /* congestionamento */
  congestionamento() { if (!toqueRepetido()) abrirCongestionamento(); },
  "hj-cg-painel"(d) {
    const K = folhaAtual && folhaAtual.K;
    if (!K) return;
    if (K.id === d.id && K.modo === d.modo) K.id = K.modo = null; else { K.id = d.id; K.modo = d.modo; }
    redesenharFolha(K.modo === "delegar" ? "#cg-quem" : "#nenhum");
  },
  "hj-cg-adiar"(d) {
    const dia = valor("#cg-data");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return brinde("Escolha a nova data do prazo.");
    const it = acharItem(d.id), hora = it && String(it.prazo || "").length > 10 ? String(it.prazo).slice(10) : "";
    if (hjMexerNoCongestionamento(d.id, { prazo: dia + hora })) hjRefazerCongestionamento();
  },
  "hj-cg-delegar"(d) {
    const quem = String(valor("#cg-quem") || "").trim();
    if (!quem) return brinde("Escreva de quem você espera.");
    if (hjMexerNoCongestionamento(d.id, { lista: "aguardando", quem })) hjRefazerCongestionamento();
  },
  "hj-cg-umdia"(d) {
    const volta = listaParaQuemVaiAUmDia(acharItem(d.id));
    if (!volta) { if (hjMexerNoCongestionamento(d.id, { lista: "umdia" })) hjRefazerCongestionamento(); return; }
    if (toqueRepetido() || !hjAbertaNoCongestionamento(d.id)) return;
    const { rastro } = voltarASoItem(d.id);  // a tarefa de outra lista volta a ser so item dela, e nao vai para Um dia
    hjRefazerCongestionamento();
    fxVoltouParaALista(volta, rastro);
  },
  "hj-cg-lixo"(d) { if (toqueRepetido() || !hjAbertaNoCongestionamento(d.id)) return; fxMandarParaOLixo(d.id); hjRefazerCongestionamento(); },
  /* revisao */
  revisao() { if (!toqueRepetido()) abrirRevisao(); },
});
registrarForms({
  /* a linha rapida: uma tarefa para hoje */
  hoje(form) {
    const el = form && form.querySelector ? form.querySelector('[name="t"]') : null, t = el ? String(el.value || "").trim() : "";
    if (!t) return;
    el.value = "";
    Banco.item(novoItem({ titulo: t, lista: "proximas", hoje: diaISO() }));
    if (T.quem === "ia") brinde("Criada. Está escondida pelo filtro Com IA.");
  },
});

/* os seletores do cartao Agora (so eles: pelo id) */
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("change", ev => hjEscolheuNoCartao(ev.target));
