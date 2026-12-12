"use strict";
/* revisao.js: a revisao semanal guiada (o "Reflect"). Uma folha em 9 passos, cada um com a lista e os botoes para
   resolver ali mesmo; o que abre por cima (a triagem, a ficha, a vez, os passos parados) volta para ela ao fechar.
     1 Esvaziar a Entrada · 2 O que voce fez (feitas da semana, milhas, uma celebracao ao chegar) · 3 Resgate (abertas
     sem toque ha 30+ dias: fica, Um dia ou lixo) · 4 Aguardando (Cobrar cria a proxima acao) · 5 Planos (sem proxima
     acao, a vez, passos parados) · 6 Processos (prazo de resposta vencido ou nada acontecendo ha 7+ dias) · 7 Um dia
     (Promover) · 8 A semana que vem (ate 3 importantes, 500 milhas, cada uma num dia dos proximos 7) · 9 Equilibrio das
     rotas.
   - O passo mora na folha (folha.passo), nunca no T: fechar e abrir de novo recomeca do 1. A folha e viva (so botoes).
   - Fim: Revisao feita (rev-ok, revConcluir) grava cfg.revisao como no 3.0 ({ ultima, sequencia }: a sequencia soma 1
     se a anterior foi ha menos de 10 dias, senao volta a 1), fecha a folha e so depois celebra (nivel 3) com um brinde.
   - Tudo o que grava passa pelo Banco, e o retorno vem depois; os botoes que gravam tem a trava do toque duplo (a linha
     resolvida sai da lista e a de baixo sobe para o lugar dela).
   - O que voce fez e o equilibrio precisam do arquivo (concluidos): com o banco na nuvem, abrir a folha o pede uma vez
     (memPedirArquivo, telas-memoria.js) e a folha se refaz quando ele chega; nunca ao desenhar.
   revResgate e pura. Abrir um plano ou um processo leva para a tela deles e fecha a revisao. */

const REV_DIAS_RESGATE = 30;  // sem toque ha mais que isso: o resgate pergunta se ainda vale
const REV_DIAS_PARADO = 7;    // processo sem acontecimento ha isso ou mais: parado (o ritmo da revisao)
const REV_DIAS_EM_DIA = 10;   // a sequencia de semanas continua se a anterior foi ha menos que isso (do 3.0)
const REV_IMPORTANTES = 3;    // a semana que vem: ate 3 importantes
const REV_POR_LISTA = 10;     // linhas por lista; as de baixo aparecem quando estas saem
const REV_PASSOS = [
  { titulo: "Esvaziar a Entrada", ajuda: "rev-entrada", corpo: revPassoEntrada },
  { titulo: "O que você fez", ajuda: "rev-fez", corpo: revPassoFez },
  { titulo: "Resgate", ajuda: "resgate", corpo: revPassoResgate },
  { titulo: "Aguardando", ajuda: "rev-aguardando", corpo: revPassoAguardando },
  { titulo: "Planos", ajuda: "rev-planos", corpo: revPassoPlanos },
  { titulo: "Processos", ajuda: "rev-processos", corpo: revPassoProcessos },
  { titulo: "Um dia", ajuda: "rev-umdia", corpo: revPassoUmDia },
  { titulo: "A semana que vem", ajuda: "rev-semana", corpo: revPassoSemana },
  { titulo: "Equilíbrio das rotas", ajuda: "equilibrio", corpo: revPassoEquilibrio },
];
const REV_JA_SAO_3 = "Já são 3 importantes. Mude o dia de uma delas ou siga em frente.";

registrarAjuda({
  "rev-entrada": ["Esvaziar a Entrada", "Tudo o que caiu na Caixa de entrada durante a semana espera uma decisão. Esvaziar agora abre a triagem, um item por vez; ao terminar, você volta para este passo da revisão."],
  "rev-fez": ["O que você fez", "As tarefas que você concluiu nos últimos 7 dias e as milhas que elas renderam, contando os concluídos guardados no arquivo. Olhar para trás mostra que o sistema está funcionando."],
  "rev-aguardando": ["Cobrar o que está aguardando", "O que você pediu a alguém e ainda não voltou. Cobrar cria em Próximas ações a tarefa “Cobrar fulano: …”; o item continua em Aguardando até a resposta chegar."],
  "rev-planos": ["Planos", "Cada plano em voo precisa de uma próxima ação ou de outro plano a caminho. Os que não têm nenhuma aparecem com Abrir (que leva ao plano e fecha a revisão); os que chegaram na vez de uma escala, com Escolher; e os passos parados, que nada mais vai lembrar."],
  "rev-processos": ["Processos", "Os processos em aberto com o prazo de resposta vencido ou em que nada acontece há 7 dias ou mais. Abrir leva para a tela do processo (e fecha a revisão), para você cobrar ou anotar o que aconteceu."],
  "rev-umdia": ["Um dia, talvez", "Passeie pelas ideias guardadas. Promover leva a que amadureceu para Próximas ações; as outras continuam guardadas, sem cobrar nada."],
  "rev-semana": ["A semana que vem", "Escolha até 3 tarefas que importam de verdade. Cada escolhida vira importante (500 milhas) e vai para o dia que você tocar, dentro dos próximos 7 dias. O aviso de baixo tem Desfazer."],
});

/* ---------- regras ---------- */
const revToque = i => Number(i.mudado) || Number(i.criado) || 0;
/* Abertas em Proximas ou Um dia sem toque ha mais de 30 dias, a mais esquecida primeiro. Aguardando (quem deve e outra
   pessoa), as concluidas e as outras listas ficam de fora. */
function revResgate(itens, agoraMs) {
  const corte = agoraMs - REV_DIAS_RESGATE * 864e5;
  return [...(itens && typeof itens.values === "function" ? itens.values() : [])]
    .filter(i => i && !i.feitoEm && (i.lista === "proximas" || i.lista === "umdia") && revToque(i) < corte)
    .sort((a, b) => revToque(a) - revToque(b));
}
/* As concluidas nos ultimos 7 dias, daqui e do arquivo (o daqui vale), sem o lixo; a mais nova primeiro. */
function revFeitasDaSemana(agoraMs) {
  const corte = agoraMs - 7 * 864e5, vistos = new Set(), saida = [];
  for (const i of [...PV.itens.values(), ...PV.arquivo]) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (i.feitoEm && i.feitoEm >= corte && i.lista !== "lixo") saida.push(i);
  }
  return saida.sort((a, b) => b.feitoEm - a.feitoEm);
}
const revDias = (desde, agoraMs) => Math.max(0, Math.floor((agoraMs - desde) / 864e5));
const revHaDias = n => (n === 0 ? "desde hoje" : "há " + plural(n, "dia", "dias"));
function revProcessoParado(p, agoraMs) {
  const e = procUltimoEvento(p);
  return revDias(e ? Number(e.t) || 0 : Number(p.criado) || 0, agoraMs) >= REV_DIAS_PARADO;
}
/* "Hoje", "Amanhã" ou "Seg 14" */
function revRotuloDoDia(dia, agoraMs) {
  if (dia === diaDeAgora(agoraMs)) return "Hoje";
  if (dia === diaMais(agoraMs, 1)) return "Amanhã";
  const [a, m, d] = String(dia).split("-").map(Number);
  return `${DIAS_CURTOS[new Date(a, m - 1, d).getDay()]} ${dois(d)}`;
}

/* ---------- pecas ---------- */
const revFolha = () => (folhaAtual && folhaAtual.revisao ? folhaAtual : null);
const revBotao = (acao, id, texto, classe = "") => `<button type="button" class="bt${classe ? " " + classe : ""}" data-acao="${acao}" data-id="${esc(id)}">${texto}</button>`;
/* Uma linha: o titulo (o toque abre a ficha, se houver acao), a linha pequena (ja escapada) e os botoes. */
function revLinha(id, titulo, meta, botoes, { acao = "editar", extra = "", classe = "" } = {}) {
  const dentro = `<b>${esc(titulo) || '<span class="apagado">(sem título)</span>'}</b>${meta ? `<small>${meta}</small>` : ""}`;
  return `<div class="cartao rev-linha${classe}">${acao ? `<button type="button" class="rev-abre" data-acao="${acao}" data-id="${esc(id)}">${dentro}</button>` : `<div class="rev-abre">${dentro}</div>`}` +
    `${botoes ? `<div class="rev-botoes">${botoes}</div>` : ""}${extra}</div>`;
}
const revLinhas = html => `<div class="rev-linhas">${html}</div>`;
const revMais = n => (n > REV_POR_LISTA ? `<p class="sub">E mais ${n - REV_POR_LISTA}: aparecem quando estas saírem da lista.</p>` : "");
const revAvisoDoArquivo = f => (f.arquivo === "pedindo" ? '<p class="sub rev-aviso">Buscando os concluídos…</p>'
  : f.arquivo === "nao" ? '<p class="sub rev-aviso">Sem conexão: a conta mostra só o que está neste aparelho.</p>' : "");

/* ---------- os 9 passos ---------- */
function revPassoEntrada() {
  const l = abertos("entrada");
  if (!l.length) return vazio("Caixa vazia, mente limpa", "Nada esperando decisão na Entrada.");
  return `<p class="sub">${plural(l.length, "item espera", "itens esperam")} decisão.</p>${fichas(l.slice(0, REV_POR_LISTA), { modo: "triar", deslizar: false })}${revMais(l.length)}` +
    `<div class="rev-botoes"><button type="button" class="bt forte" data-acao="triar">${ICO.seta}Esvaziar agora</button></div>`;
}
function revPassoFez(f, agoraMs) {
  const l = revFeitasDaSemana(agoraMs), milhas = l.reduce((s, i) => s + milhasDe(i), 0);
  if (!l.length) return revAvisoDoArquivo(f) + vazio("Nada concluído nesta semana", "Tudo bem: a semana que vem começa nesta revisão.");
  return revAvisoDoArquivo(f) + `<p class="rev-numeros"><span><b class="mono">${l.length}</b> ${l.length === 1 ? "tarefa feita" : "tarefas feitas"}</span>` +
    `<span><b class="mono">${milhas}</b> milhas</span></p><p class="sub">Bom voo! Isto é o que você tirou do caminho nos últimos 7 dias.</p>` +
    `<ul class="rev-feitas">${l.slice(0, REV_POR_LISTA).map(i => `<li><span>${esc(i.titulo) || "(sem título)"}</span><span class="etq">${milhasDe(i)} milhas</span></li>`).join("")}</ul>` +
    (l.length > REV_POR_LISTA ? `<p class="sub">E mais ${l.length - REV_POR_LISTA}.</p>` : "");
}
function revPassoResgate(f, agoraMs) {
  const l = revResgate(PV.itens, agoraMs);
  if (!l.length) return vazio("Nada esquecido", "Toda tarefa aberta foi tocada nos últimos 30 dias.");
  return `<p class="sub">${plural(l.length, "tarefa sem toque", "tarefas sem toque")} há mais de 30 dias. Ainda vale?</p>` + revLinhas(l.slice(0, REV_POR_LISTA).map(i => revLinha(i.id, i.titulo,
    esc(`${REG_LISTAS[i.lista]} · sem toque ${revHaDias(revDias(revToque(i), agoraMs))}`),
    revBotao("rev-fica", i.id, "Fica") + (i.lista === "proximas" ? revBotao("rev-umdia", i.id, "Um dia") : "") + revBotao("rev-lixo", i.id, ICO.lixo + "Lixo", "perigo"))).join("")) +
    revMais(l.length);
}
function revPassoAguardando(f, agoraMs) {
  const l = abertos("aguardando");
  if (!l.length) return vazio("Ninguém devendo nada", "Nada esperando a resposta de outra pessoa.");
  return `<p class="sub">${plural(l.length, "coisa espera", "coisas esperam")} por alguém. Alguma precisa de cobrança?</p>` + revLinhas(l.slice(0, REV_POR_LISTA).map(i => revLinha(i.id, i.titulo,
    esc([i.quem ? "de " + i.quem : "", "esperando " + revHaDias(revDias(revToque(i), agoraMs))].filter(Boolean).join(" · ")),
    f.cobrados.has(i.id) ? '<span class="etq ver">cobrança criada</span>' : revBotao("rev-cobrar", i.id, "Cobrar"))).join("")) + revMais(l.length);
}
function revPassoPlanos() {
  const vivos = planosVivos();
  if (!vivos.length) return vazio("Nenhum plano em voo", "Quando um plano decolar, ele aparece aqui na revisão.");
  const daVez = vivos.map(p => [p, vezPendente(p)]).filter(([, v]) => v), semAcao = vivos.filter(p => semAndamento(p) && !vezPendente(p));
  const comAcao = vivos.filter(p => !semAndamento(p)).length, parados = passosParados().reduce((n, g) => n + g.itens.length, 0);
  const partes = [];
  if (semAcao.length) partes.push(`<h4 class="rotulo">Sem próxima ação</h4>` + revLinhas(semAcao.map(p => revLinha(p.id, p.destino, "Nenhuma tarefa nem voo a caminho",
    revBotao("abrir-plano", p.id, "Abrir"), { acao: "" })).join("")));
  if (daVez.length) partes.push(`<h4 class="rotulo">Chegou a vez</h4>` + revLinhas(daVez.map(([p, v]) => revLinha(p.id, p.destino,
    esc(`${v.escala ? `Escala “${v.nome}” · ` : ""}${plural(v.passos.length, "passo pode virar tarefa", "passos podem virar tarefa")}`),
    revBotao("vez-abrir", p.id, "Escolher", "forte"), { acao: "" })).join("")));
  if (parados) partes.push(`<div class="rev-botoes"><button type="button" class="bt" data-acao="passos-parados">${ICO.relogio}Ver ${plural(parados, "passo parado", "passos parados")}</button></div>`);
  const resumo = comAcao ? `<p class="sub">${plural(comAcao, "plano tem", "planos têm")} próxima ação.</p>` : "";
  return partes.length ? resumo + partes.join("") : vazio("Todos em voo", "Cada plano tem uma próxima ação ou um voo a caminho.") + resumo;
}
function revPassoProcessos(f, agoraMs) {
  const venceu = p => procPrazo(p, agoraMs) === "vencido";
  const l = [...PV.processos.values()].filter(p => procAberto(p) && (venceu(p) || revProcessoParado(p, agoraMs)))
    .sort((a, b) => (venceu(b) - venceu(a)) || ((Number(a.mudado) || 0) - (Number(b.mudado) || 0)));
  if (!l.length) return vazio("Nenhum processo parado", "Os processos em aberto andaram nesta semana e nenhum prazo de resposta venceu.");
  return revLinhas(l.map(p => {
    const e = procUltimoEvento(p), dias = revDias(e ? Number(e.t) || 0 : Number(p.criado) || 0, agoraMs), prox = procProximaAcao(p, agoraMs);
    const meta = [p.com ? "com " + p.com : "", venceu(p) ? "prazo de resposta venceu " + dataCurta(p.prazoResposta) : "",
      dias >= REV_DIAS_PARADO ? "nada acontece " + revHaDias(dias) : "", prox ? "próxima ação: " + prox.titulo : "sem próxima ação"].filter(Boolean).join(" · ");
    return revLinha(p.id, p.titulo || "Processo", esc(meta), revBotao("proc-abrir", p.id, "Abrir"), { acao: "" });
  }).join(""));
}
function revPassoUmDia(f, agoraMs) {
  const l = abertos("umdia");
  if (!l.length) return vazio("Nada guardado", "Nenhuma ideia em Um dia, talvez.");
  return `<p class="sub">Alguma destas amadureceu?</p>` + revLinhas(l.slice(0, REV_POR_LISTA).map(i => revLinha(i.id, i.titulo,
    esc("sem toque " + revHaDias(revDias(revToque(i), agoraMs))), revBotao("rev-promover", i.id, "Promover"))).join("")) + revMais(l.length);
}
function revPassoSemana(f, agoraMs) {
  const dias = semDiasDaSemana(agoraMs);
  const escolhidas = [...f.semana.keys()].map(id => acharItem(id)).filter(i => i && !i.feitoEm);
  const lista = [...escolhidas, ...ordenarPorPontos(abertos("proximas").filter(i => !f.semana.has(i.id)), agoraMs).slice(0, REV_POR_LISTA)];
  if (!lista.length) return vazio("Nenhuma próxima ação", "Quando houver tarefas em Próximas ações, escolha aqui as importantes da semana.");
  const linha = i => {
    const dia = f.semana.get(i.id), aberta = f.semAberta === i.id;
    const seletor = aberta ? `<div class="trilho rev-dias" role="group" aria-label="${esc("Dia para " + i.titulo)}">${dias.map(d =>
      `<button type="button" class="pilula" data-acao="rev-dia" data-id="${esc(i.id)}" data-dia="${d}" aria-pressed="${d === dia}">${revRotuloDoDia(d, agoraMs)}</button>`).join("")}</div>` : "";
    return revLinha(i.id, i.titulo, esc(dia ? `500 milhas · ${revRotuloDoDia(dia, agoraMs)}` : `${milhasDe(i)} milhas`),
      `<button type="button" class="bt" data-acao="rev-escolher" data-id="${esc(i.id)}" aria-expanded="${aberta}">${dia ? "Mudar dia" : "Escolher"}</button>`,
      { extra: seletor, classe: dia ? " escolhida" : "" });
  };
  return `<p class="sub">Escolha até 3 tarefas importantes (500 milhas) e o dia de cada uma. <b>${f.semana.size} de ${REV_IMPORTANTES} escolhidas</b>.</p>` + revLinhas(lista.map(linha).join(""));
}
function revPassoEquilibrio(f, agoraMs) {
  if (typeof equilibrioDasRotas !== "function") return "";
  const linhas = equilibrioDasRotas(agoraMs), maior = Math.max(1, ...linhas.map(x => x.milhas));
  const finais = planosVivos().filter(p => p.final && semAndamento(p)).length;
  return revAvisoDoArquivo(f) + `<div class="cartao hg-eq"><p class="sub">Milhas feitas nos últimos 7 dias</p>${linhas.map(x =>
    `<div class="eq-linha"><span class="eq-nome">${esc(x.nome)}</span><span class="eq-trilho" aria-hidden="true"><i style="--eq:${(x.milhas / maior).toFixed(3)}"></i></span><b class="mono">${x.milhas}</b></div>`).join("")}
    <p class="sub">Destinos finais sem voo andando: ${finais}</p></div><p class="sub">Alguma rota ficou parada? Leve isso para a semana que vem. Depois, toque em Revisão feita.</p>`;
}

/* ---------- a folha ---------- */
function revDesenhar(f) {
  const n = REV_PASSOS.length, k = Math.max(0, Math.min(n - 1, f.passo)), p = REV_PASSOS[k], agoraMs = agora();
  const voltar = k ? '<button type="button" class="bt" data-acao="rev-voltar">Voltar</button>' : "";
  const seguir = k < n - 1 ? '<button type="button" class="bt forte" data-acao="rev-proximo">Próximo</button>' : '<button type="button" class="bt forte" data-acao="rev-ok">Revisão feita</button>';
  return cabecalhoFolha("Revisão semanal", "revisao") +
    `<div class="rev-cab"><span class="rotulo">Passo ${k + 1} de ${n}</span><span class="rev-progresso" aria-hidden="true"><i style="--rev:${((k + 1) / n).toFixed(3)}"></i></span>` +
    `<div class="rotulo-linha"><h3>${p.titulo}</h3>${ajuda(p.ajuda)}</div></div><div class="rev-corpo">${p.corpo(f, agoraMs)}</div>` +
    `<div class="rodape${voltar ? " entre" : ""}">${voltar}${seguir}</div>`;
}
/* O arquivo (concluidos), uma vez por abertura: o pedido e o da Memoria (um no ar vale para os dois). */
function revPedirArquivo(f) {
  f.arquivo = "pedindo";
  let pedido;
  try { pedido = Promise.resolve(memPedirArquivo()); } catch (e) { pedido = Promise.resolve(false); }
  return pedido.then(chegou => { f.arquivo = chegou ? "ok" : "nao"; if (folhaAtual === f) redesenharFolha("#nenhum"); });
}
function revAbrir() {
  const aberta = revFolha();
  if (aberta) { redesenharFolha("#nenhum"); return aberta; }
  const nuvem = Banco.nuvem === true;
  const f = { revisao: true, passo: 0, viva: true, cheia: true, classe: "revisao", arquivo: nuvem ? "pedindo" : "ok",
    cobrados: new Set(), semana: new Map(), semAberta: null, celebrou: false };
  f.desenhar = () => revDesenhar(f);
  botoesMudaram();  // a folha abre onde estava o botao
  abrirFolha(f);
  if (nuvem) revPedirArquivo(f);
  return f;
}
/* Grava a revisao como no 3.0, fecha a folha e so entao celebra, com um brinde so. */
function revConcluir() {
  const r = (PV.cfg || {}).revisao || {}, agoraMs = agora(), ultima = Number(r.ultima) || 0;
  const sequencia = ultima && agoraMs - ultima < REV_DIAS_EM_DIA * 864e5 ? (Number(r.sequencia) || 1) + 1 : 1;
  Banco.cfg({ revisao: { ultima: agoraMs, sequencia } });
  if (revFolha()) fecharFolha(); else desenhar();
  celebrar(NIVEIS.dia);
  brinde(sequencia > 1 ? `Revisão feita: ${sequencia} semanas seguidas.` : "Revisão feita. Sistema em dia.");
}
/* A pagina e a revisao (se estiver por cima) mostram o que acabou de ser gravado. */
function revRefazer() {
  desenhar();
  if (revFolha()) redesenharFolha("#nenhum");
}
function revAndar(passos) {
  const f = revFolha();
  if (!f || toqueRepetido()) return;
  const k = Math.max(0, Math.min(REV_PASSOS.length - 1, f.passo + passos));
  if (k === f.passo) return;
  f.passo = k;
  f.semAberta = null;
  botoesMudaram();  // o Proximo fica no mesmo lugar: o segundo toque do mesmo dedo nao pula um passo
  redesenharFolha("#nenhum");
  folhaNoTopo();
  if (k === 1 && !f.celebrou) {
    const feitas = revFeitasDaSemana(agora());
    if (feitas.length) { f.celebrou = true; celebrar(NIVEIS.tarefa, { texto: `+${feitas.reduce((s, i) => s + milhasDe(i), 0)} milhas` }); }
  }
}
/* Muda uma tarefa aberta da lista do passo; campos(it) diz o que muda ({} so toca; null nao faz nada). */
function revMexer(d, campos, texto) {
  if (!revFolha() || toqueRepetido()) return;
  const it = d && d.id ? acharItem(d.id) : null;
  if (!it || it.feitoEm) return;
  const mudou = campos(it);
  if (!mudou) return;
  Banco.item(Object.assign(copia(it), mudou));
  botoesMudaram();  // a linha sai da lista: o segundo toque cairia na de baixo
  revRefazer();
  brinde(texto);
}

/* ---------- os toques ---------- */
registrarAcoes({
  "rev-proximo"() { revAndar(1); },
  "rev-voltar"() { revAndar(-1); },
  "rev-ok"() { if (!toqueRepetido()) revConcluir(); },
  /* Resgate: fica (so o toque: sai do resgate por mais 30 dias), Um dia, lixo (com Desfazer, o da ficha) */
  "rev-fica"(d) { revMexer(d, () => ({}), "Continua valendo."); },
  "rev-umdia"(d) { revMexer(d, it => (it.lista === "proximas" ? { lista: "umdia" } : null), "Foi para Um dia."); },
  "rev-lixo"(d) {
    if (!revFolha() || toqueRepetido() || !d || !acharItem(d.id)) return;
    fxMandarParaOLixo(d.id);
    botoesMudaram();
    revRefazer();
  },
  /* Aguardando: a cobranca e uma proxima acao nova, na mesma rota (e no mesmo processo), uma por revisao */
  "rev-cobrar"(d) {
    const f = revFolha();
    if (!f || toqueRepetido()) return;
    const it = d && d.id ? acharItem(d.id) : null;
    if (!it || it.lista !== "aguardando" || it.feitoEm || f.cobrados.has(it.id)) return;
    const quem = String(it.quem || "").trim(), nova = novoItem({ titulo: `Cobrar${quem ? " " + quem : ""}: ${it.titulo}`, lista: "proximas" });
    for (const k of ["rota", "sub", "processo"]) if (it[k]) nova[k] = it[k];
    Banco.item(nova);
    f.cobrados.add(it.id);
    botoesMudaram();
    revRefazer();
    brinde("Cobrança criada em Próximas ações.");
  },
  "rev-promover"(d) { revMexer(d, it => (it.lista === "umdia" ? { lista: "proximas" } : null), "Promovida para Próximas ações."); },
  /* A semana que vem: abre (ou fecha) os dias de uma tarefa; com 3 escolhidas, so as escolhidas mudam de dia */
  "rev-escolher"(d) {
    const f = revFolha();
    if (!f || !d || !d.id || toqueRepetido()) return;
    if (f.semAberta === d.id) f.semAberta = null;
    else if (!f.semana.has(d.id) && f.semana.size >= REV_IMPORTANTES) return brinde(REV_JA_SAO_3);
    else f.semAberta = d.id;
    botoesMudaram();  // os dias aparecem embaixo do botao
    redesenharFolha("#nenhum");
  },
  /* A tarefa vira importante (500 milhas) e vai para o dia (semMoverParaDia, a regra da Semana). Desfazer volta so o que mudou. */
  "rev-dia"(d) {
    const f = revFolha();
    if (!f || !d || !d.id || toqueRepetido()) return;
    const it = acharItem(d.id), agoraMs = agora();
    if (!it || it.feitoEm || it.lista !== "proximas" || !semDiasDaSemana(agoraMs).includes(d.dia)) return;
    const tinha = f.semana.get(it.id);
    if (!tinha && f.semana.size >= REV_IMPORTANTES) return brinde(REV_JA_SAO_3);
    const antes = copia(it), mudou = Object.assign({ milhas: 500 }, semMoverParaDia(it, d.dia, agoraMs));
    Banco.item(Object.assign(copia(it), mudou));
    f.semana.set(it.id, d.dia);
    f.semAberta = null;
    botoesMudaram();
    revRefazer();
    brinde(`Importante para ${revRotuloDoDia(d.dia, agoraMs)}.`, () => {
      const x = acharItem(it.id);
      if (x) {
        const volta = copia(x);
        for (const k of Object.keys(mudou)) { if (k in antes) volta[k] = antes[k]; else delete volta[k]; }
        Banco.item(volta);
      }
      if (tinha) f.semana.set(it.id, tinha); else f.semana.delete(it.id);
    });
  },
});
