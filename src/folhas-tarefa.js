"use strict";
/* folhas-tarefa.js: as folhas pequenas de agir sobre uma tarefa, a mesma logica do agora.js do 3.0 na cabine nova.
   - Agora: Em 2 min (timer curto), Definir tempo (de 1 a 600 min) e Dividir (os passos, com Fazer este). O passo de uma
     tarefa (passos.js) e uma tarefa: tem a Agora dele, sem Dividir (a vez dele e a da mae).
   - Dividir: a lista de passos; digitar + Enter cria o proximo e o campo continua pronto (blocoPassos, ficha.js). Fazer
     este abre a Agora do passo.
   - O timer de foco carrega a tarefa em cfg.timer; quando acaba, Tempo! pergunta se terminou. Com outra folha aberta,
     ele espera ela fechar (tempoPendente, que o nucleo abre em fecharFolha). Um timer do 4.2 ainda pode levar `sub` (um
     passo antigo): vale o passo convertido, ou a tarefa (idDoPassoAntigo).
   - Quando: Amanha, Proximo bloco (so com um bloco depois do da tarefa; no ultimo, Amanha cedo), Escolher dia e hora.
   - Fim de bloco: as tarefas que ficaram abertas no bloco, uma a uma (a linha tambem serve a faixa da aba Hoje).
   - Menu rapido (deslizar para a esquerda, ou segurar no PC): Hoje · Amanha · Agendar · Adiar · Lixo.
   - Virar tarefa: o passo do plano entra nas listas, sem data, para hoje, ou com dia (e hora).
   Toda gravacao parte do item vivo (acharItem): a folha pode estar aberta ha um tempo. */

const FT_PILULAS = [5, 15, 25, 45, 60];

registrarAjuda({
  menurapido: ["Menu rápido", "Para resolver a tarefa sem abrir a ficha. Hoje põe a estrela. Amanhã marca o dia de amanhã (ou leva a hora do lembrete para amanhã). Agendar escolhe o dia, e a hora se quiser que toque. Adiar abre Quando. Lixo manda para o lixo, com Desfazer."],
  dividir: ["Dividir", "Quebre a tarefa em passos pequenos: escreva um, aperte Enter e já escreva o próximo. Cada passo vira uma tarefa e vale na hora. Fazer este abre o Agora daquele passo; concluir o último conclui a tarefa."],
});

/* ---------- Agora ---------- */
const ftAgoraAberta = () => (folhaAtual && folhaAtual.A ? folhaAtual : null);
function abrirAgora(id) {
  const it = acharItem(id);
  if (!it) return;
  const A = { vista: "menu", min: it.minutos ? String(it.minutos) : "" };
  botoesMudaram();
  abrirFolha({ id, A, desenhar: () => ftDesenharAgora(id, A), guardar() { if (temCampo("#a-min")) A.min = valor("#a-min"); } });
}
function ftDesenharAgora(id, A) {
  const it = acharItem(id), cab = cabecalhoFolha("Agora", "agora");
  if (!it) return cab + vazio("Não está mais aqui", "Esta tarefa foi apagada em outro aparelho.");
  const i = esc(id), op = (acao, ico, titulo, sub) => `<button type="button" class="escolha" data-acao="${acao}" data-id="${i}">${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  const mae = maeDe(it), topo = (mae ? `<p class="sub de-mae">↳ ${esc(mae.titulo)}</p>` : "") + `<p class="pergunta">${esc(it.titulo)}</p>`;
  if (A.vista === "menu") return cab + topo + `<div class="escolhas">${op("agora-2", ICO.raio, "Em 2 min", "O que leva isso, faça na hora")}${
    op("agora-definir", ICO.relogio, "Definir tempo", "Escolha os minutos de foco")}${mae ? "" : op("agora-dividir", ICO.acoes, "Dividir", "Quebre em passos e escolha um")}</div>`;
  const pil = m => `<button type="button" class="pilula" data-acao="agora-min" data-v="${m}" aria-pressed="${Number(A.min) === m}">${m}</button>`;
  return cab + topo + `
    <div class="trilho" role="group" aria-label="Minutos">${FT_PILULAS.map(pil).join("")}${ajuda("timer")}</div>
    <form class="col" data-form="agora-tempo" autocomplete="off">${campo("Minutos (1 a 600)", `<input type="number" id="a-min" min="1" max="600" inputmode="numeric" value="${esc(A.min)}">`)}
    <div class="rodape entre"><button type="button" class="bt leve" data-acao="agora-voltar">${ICO.voltar}Voltar</button><button type="submit" class="bt forte">Começar</button></div></form>`;
}
/* Liga o timer com o tempo do campo; o titulo e "mae › passo" quando e o passo de uma tarefa. Fecha a Agora. */
function ftComecar() {
  const f = ftAgoraAberta();
  if (!f || toqueRepetido()) return;
  f.guardar();
  const texto = String(f.A.min || "").trim(), min = Number(texto);
  if (!/^\d+$/.test(texto) || min < 1 || min > 600) return brinde("Digite entre 1 e 600 minutos.");
  const it = acharItem(f.id);
  if (!it) return fecharFolha();
  iniciarTimer(min, tituloComMae(it), it.id);
  fecharFolha();
  brinde(`Timer de ${min} min ligado.`);
}

/* ---------- Dividir ---------- */
function abrirDividir(id, { fazer = false } = {}) {
  if (!acharItem(id)) return;
  const D = { fazer: !!fazer, rascunho: "" };
  botoesMudaram();
  abrirFolha({ id, D, opcoesDosPassos: () => ({ fazer: D.fazer }), guardar() { if (temCampo("#e-sub-novo")) D.rascunho = valor("#e-sub-novo"); },
    desenhar() {
      const it = acharItem(id), cab = cabecalhoFolha("Dividir", "dividir");
      if (!it) return cab + vazio("Não está mais aqui", "Esta tarefa foi apagada em outro aparelho.");
      return cab + `<p class="pergunta">${esc(it.titulo)}</p>` + blocoPassos(it, { fazer: D.fazer, rascunho: D.rascunho }) +
        rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>');
    } });
}

/* ---------- o timer de foco ---------- */
let tempoPendente = null;  // o Tempo! que espera a folha de cima fechar
let ftSomCtx = null, ftRelogio = 0;
function iniciarTimer(min, titulo, item, sub) {
  tempoPendente = null;  // um Terminou? antigo que esperava uma folha nao aparece por cima do timer novo
  try {
    const Ctx = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (Ctx) { ftSomCtx = ftSomCtx || new Ctx(); if (ftSomCtx.state === "suspended") ftSomCtx.resume(); }  // ligado no toque: o apito do fim pode tocar
  } catch (e) { ftSomCtx = null; }
  Banco.cfg({ timer: { fim: agora() + min * 60000, minutos: min, titulo: titulo || "", item: item || null, sub: sub || null } });
  atualizarCronometro();
}
function pararTimer() { if (PV.cfg.timer) Banco.cfg({ timer: null }); }
function ftApitar() {
  if (!ftSomCtx) return;
  try {
    [0, 0.35, 0.7].forEach(t => {
      const o = ftSomCtx.createOscillator(), g = ftSomCtx.createGain(), ini = ftSomCtx.currentTime + t;
      o.frequency.value = 880; o.connect(g); g.connect(ftSomCtx.destination);
      g.gain.setValueAtTime(0.0001, ini); g.gain.exponentialRampToValueAtTime(0.25, ini + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, ini + 0.28);
      o.start(ini); o.stop(ini + 0.3);
    });
  } catch (e) { /* sem som */ }
}
/* O relogio: escreve o tempo que falta e, no zero, pergunta se terminou. Enquanto houver timer, se chama de novo
   a cada meio segundo (o desenho da pagina tambem o chama). */
function atualizarCronometro() {
  const t = PV.cfg && PV.cfg.timer;
  if (!t || !t.fim) return;
  const resta = Math.max(0, t.fim - agora()), txt = `${Math.floor(resta / 60000)}:${dois(Math.floor(resta / 1000) % 60)}`;
  const el = document.getElementById("cronometro-t");
  if (el) el.textContent = txt;
  if (resta > 0) {
    if (!ftRelogio) ftRelogio = setTimeout(() => { ftRelogio = 0; atualizarCronometro(); }, 500);
    return;
  }
  ftApitar();
  vibrar([200, 100, 200]);
  const titulo = t.titulo;
  pararTimer();
  if (typeof avisarNoSistema === "function") avisarNoSistema(titulo ? "Tempo! " + titulo : "Tempo do timer acabou.");
  const it = t.item && acharItem(t.item), aberta = !!it && !it.feitoEm && ATIVAS.includes(it.lista);
  if (aberta && !folhaAtual) return abrirTempo(t);  // o timer carregava uma tarefa: pergunta se terminou
  if (aberta) tempoPendente = t;  // ele esta numa folha: nao a derrubo, o Tempo! abre quando ela fechar
  brinde(titulo ? `Tempo! “${String(titulo).slice(0, 40)}”` : "Tempo!");
  desenhar();
}
/* O Tempo! que esperou: so abre se a tarefa ainda estiver aberta e nada mais estiver na frente. */
function abrirTempoPendente() {
  const t = tempoPendente;
  if (!t || folhaAtual) return;
  tempoPendente = null;
  const it = acharItem(t.item);
  if (it && !it.feitoEm && ATIVAS.includes(it.lista)) abrirTempo(t);
}
/* A faixa do timer (a aba Hoje a mostra): o titulo, o tempo que falta e Parar. O passo tem a ficha dele (detalhes, links
   e fotos), aberta pela lista como qualquer tarefa. */
function blocoTimer() {
  const t = PV.cfg && PV.cfg.timer;
  if (!t || !t.fim) return "";
  return `<div class="cartao cronometro" id="cronometro"><div class="cron-txt"><span class="rotulo">Foco${t.titulo ? " · " + esc(String(t.titulo).slice(0, 40)) : ""}</span>
    <span class="t mono" id="cronometro-t">--:--</span></div><div class="av-botoes">
    <button type="button" class="bt" data-acao="timer-parar">Parar</button>${ajuda("timer")}</div></div>`;
}

/* ---------- Tempo! ---------- */
const ftTempoAberto = () => (folhaAtual && folhaAtual.T0 ? folhaAtual : null);
/* t: o cfg.timer que acabou ({ item, sub, titulo }). O sub de um timer do 4.2 aponta um passo antigo: vale o passo
   convertido, ou a tarefa. */
function abrirTempo(t) {
  const item = t.sub ? idDoPassoAntigo(t.item, t.sub) : t.item, it = acharItem(item), titulo = String(t.titulo || (it && it.titulo) || "a tarefa");
  botoesMudaram();
  abrirFolha({ T0: { item, titulo }, classe: "pequena", desenhar() {
    return cabecalhoFolha("Tempo!", "tempo") + `<p class="pergunta">Terminou ${esc(titulo)}?</p>` +
      rodape('<button type="button" class="bt leve" data-acao="tempo-ainda-nao">Ainda não</button><button type="button" class="bt" data-acao="tempo-mais">Mais 5 min</button><button type="button" class="bt forte" data-acao="tempo-feito">Feito</button>');
  } });
}

/* ---------- Quando: adiar para um dia e hora de verdade ---------- */
const ftQuandoAberto = () => (folhaAtual && folhaAtual.Q ? folhaAtual : null);
function abrirQuando(id) {
  if (!acharItem(id)) return;
  botoesMudaram();
  abrirFolha({ id, Q: true, classe: "pequena", desenhar() {
    const it = acharItem(id), cab = cabecalhoFolha("Quando", "quando");
    if (!it) return cab + vazio("Não está mais aqui", "Esta tarefa foi apagada em outro aparelho.");
    const noBloco = !!blocoDoItem(it, diaDeAgora(agora())), rotulo = blocoDepoisDoItem(it, agora()) ? "Próximo bloco" : "Amanhã cedo";
    return cab + `<p class="pergunta">${esc(it.titulo)}</p><div class="av-botoes"><button type="button" class="bt forte" data-acao="quando-amanha">${ICO.amanha}Amanhã</button>${
      noBloco ? `<button type="button" class="bt" data-acao="quando-proximo">${rotulo}</button>` : ""}</div>
      <form class="col" data-form="quando-escolher" autocomplete="off">${campo("Escolher dia e hora", '<input type="datetime-local" id="q-quando" value="">')}
      <div class="rodape"><button type="submit" class="bt">Adiar</button></div></form>`;
  } });
}
/* Grava `campos` numa copia fresca do item vivo. Com lembrete antes, cala o aparelho (a hora antiga) e conta como adiada. */
function ftGravarMudanca(id, campos) {
  const vivo = acharItem(id);
  if (!vivo) return false;
  const antes = vivo.quando;
  if (antes && typeof pararNoAparelho === "function") pararNoAparelho(chaveDoLembrete({ id: vivo.id, quando: antes }));
  Banco.item(Object.assign(copia(vivo), campos), { porAdiar: !!antes });
  return true;
}
/* para onde foi, no "Adiada para …" */
function ftNomeDoDestino(c) {
  if (c.quando) return quandoCurto(c.quando);
  if (c.bloco) {
    const b = (blocosDoDia(c.bloco.dia) || []).find(x => x.id === c.bloco.id);
    return (b ? b.nome : "outro bloco") + (c.bloco.dia === diaDeAgora(agora()) ? "" : " " + nomeDoDia(c.bloco.dia));
  }
  return c.dia ? nomeDoDia(c.dia) : "qualquer hora";
}
function ftAdiarDaFolha(campos) {
  const f = ftQuandoAberto();
  if (!f || toqueRepetido()) return;
  if (!ftGravarMudanca(f.id, campos)) return fecharFolha();
  fecharFolha();
  desenhar();
  brinde(`Adiada para ${ftNomeDoDestino(campos)}.`);
}
/* Dia e hora marcados a mao (fim de bloco, Quando): solta o bloco, a estrela vai para o dia novo e toca insistente
   (tarefa sem tipo de aviso ganha "lembrete"; sem isso, avisaria uma vez so). */
function ftComHora(it, quando) {
  const c = estrelaNoDia(it, it.quando ? { quando } : { quando, bloco: null });
  if (it.alarme === undefined || it.alarme === null) c.alarme = "lembrete";
  return c;
}

/* ---------- Fim de bloco ---------- */
/* Qual tarefa do fim de bloco esta com Dia e hora aberto (uma so, na faixa da Hoje ou na folha) e o que ja foi digitado
   nela: a tela se redesenha a cada mudanca de dados, ate as que chegam de outro aparelho. */
let linhaFimAberta = null, ftLinhaFimValores = {};
function abrirLinhaFim(id) { linhaFimAberta = id; ftLinhaFimValores = {}; }
function guardarLinhaFim(el) {
  const form = el && el.closest ? el.closest('form[data-form="fim-marcar"]') : null;
  if (form && el.name && form.dataset.id === linhaFimAberta) ftLinhaFimValores[el.name] = String(el.value || "");
}
/* Uma tarefa que ficou aberta no fim do bloco: o nome abre a ficha; Proximo bloco (ou Amanha cedo), Dia e hora
   (marcado ali mesmo) e Qualquer hora. */
function linhaFimDeBloco(i, prox, agoraMs) {
  const id = esc(i.id), aberta = linhaFimAberta === i.id;
  /* a mesma linha pode estar na faixa da Hoje e na folha: o rotulo envolve o campo, sem id repetido */
  const form = aberta ? `<form class="fim-dh" data-form="fim-marcar" data-id="${id}" autocomplete="off"><div class="linha2">
      <label class="campo"><span class="rotulo">Dia</span><input type="date" name="dia" value="${esc(ftLinhaFimValores.dia || diaDeAgora(agoraMs))}"></label>
      <label class="campo"><span class="rotulo">Hora</span><input type="time" name="hora" value="${esc(ftLinhaFimValores.hora || "")}"></label></div>
      <div class="rodape"><button type="submit" class="bt forte">Marcar</button></div></form>` : "";
  return `<div class="cartao fim-linha"><button type="button" class="fim-titulo" data-acao="editar" data-id="${id}">${esc(i.titulo) || '<span class="apagado">(sem título)</span>'}</button>
    <div class="av-botoes"><button type="button" class="bt${aberta ? "" : " forte"}" data-acao="fim-mover" data-id="${id}" data-para="proximo">${prox ? "Próximo bloco" : "Amanhã cedo"}</button>
    <button type="button" class="bt${aberta ? " forte" : ""}" data-acao="fim-dh" data-id="${id}" aria-expanded="${aberta}">Dia e hora</button>
    <button type="button" class="bt" data-acao="fim-mover" data-id="${id}" data-para="qualquer">Qualquer hora</button></div>${form}</div>`;
}
const ftFimAberto = () => (folhaAtual && folhaAtual.F ? folhaAtual : null);
function ftAbertasDoBloco(dia, blocoId) {
  const b = (blocosDoDia(dia) || []).find(x => x.id === blocoId);
  return b ? { bloco: b, itens: ordenarPorPontos(abertosNoBloco(dia, b), agora()) } : { bloco: null, itens: [] };
}
function abrirFimDeBloco(dia, blocoId) {
  if (!ftAbertasDoBloco(dia, blocoId).itens.length) return brinde("Pista livre.");
  botoesMudaram();
  abrirLinhaFim(null);
  abrirFolha({ F: { dia, blocoId }, viva: true, aoFechar: () => abrirLinhaFim(null), desenhar() {
    const { bloco, itens } = ftAbertasDoBloco(dia, blocoId), cab = cabecalhoFolha("Fim de bloco", "fimdebloco");
    if (!bloco) return cab + vazio("Pista livre", "Esse bloco não existe mais na grade.");
    const prox = proximoBloco(agora());
    return cab + `<p class="sub">${esc(bloco.nome)} · ${esc(bloco.inicio)}–${esc(bloco.fim)}</p>` +
      (itens.length ? `<div class="fichas">${itens.map(i => linhaFimDeBloco(i, prox, agora())).join("")}</div>` : vazio("Pista livre", "Nenhuma tarefa ficou aberta neste bloco."));
  } });
}
/* Uma tarefa do fim de bloco foi tratada: na folha, segue para a proxima (ou fecha com "Pista livre."); na faixa da
   Hoje, redesenha a tela. */
function ftDepoisDoFim(texto) {
  abrirLinhaFim(null);
  const f = ftFimAberto();
  botoesMudaram();
  desenhar();
  if (f && ftAbertasDoBloco(f.F.dia, f.F.blocoId).itens.length) { redesenharFolha("#nenhum"); return brinde(texto); }
  if (f) { fecharFolha(); return brinde("Pista livre."); }
  brinde(texto);
}
const ftRedesenharFim = () => { botoesMudaram(); if (ftFimAberto()) redesenharFolha("#nenhum"); else desenhar(); };
/* O bloco do botao (faixa da Hoje); sem dia e id, o que esta pendente agora. */
function ftBlocoDoBotao(d) {
  if (d && d.dia && d.id) return { dia: d.dia, id: d.id };
  const p = fimDeBlocoPendente(agora());
  return p ? { dia: diaDeAgora(agora()), id: p.bloco.id } : null;
}

/* ---------- Menu rapido ---------- */
const ftMenuAberto = id => (folhaAtual && folhaAtual.R && folhaAtual.id === id ? folhaAtual : null);
function abrirMenuRapido(id) {
  if (!acharItem(id)) return;
  botoesMudaram();
  const R = { vista: "menu", dia: "", hora: "" };
  abrirFolha({ id, R, classe: "pequena", guardar() { if (temCampo("#r-dia")) { R.dia = valor("#r-dia"); R.hora = valor("#r-hora"); } }, desenhar() {
    const it = acharItem(id), cab = cabecalhoFolha("Menu rápido", "menurapido");
    if (!it) return cab + vazio("Não está mais aqui", "Esta tarefa foi apagada em outro aparelho.");
    const i = esc(id), titulo = `<p class="pergunta">${esc(it.titulo)}</p>`;
    if (R.vista === "agendar") return cab + titulo + `<form class="col" data-form="rapido-data" autocomplete="off"><div class="linha2">
      ${campo("Dia", `<input type="date" id="r-dia" data-foco min="${diaISO()}" value="${esc(R.dia)}">`, "dia")}${campo("Hora (opcional)", `<input type="time" id="r-hora" value="${esc(R.hora)}">`, "lembrete")}</div>
      <p class="sub">Só o dia: a tarefa entra no Hoje quando o dia chegar. Com a hora: vira lembrete e toca.</p>
      <div class="rodape entre"><button type="button" class="bt leve" data-acao="rapido-voltar">${ICO.voltar}Voltar</button><button type="submit" class="bt forte">Agendar</button></div></form>`;
    const op = (v, ico, nome, sub, perigo) => `<button type="button" class="escolha${perigo ? " perigo" : ""}" data-acao="rapido-${v}" data-id="${i}">${ico}<span><b>${nome}</b><small>${sub}</small></span></button>`;
    return cab + titulo + `<div class="escolhas">${op("hoje", ICO.estrela, "Hoje", "Põe a estrela")}${op("amanha", ICO.amanha, "Amanhã", "Marca o dia de amanhã")}${
      op("agendar", ICO.agenda, "Agendar", "Escolher o dia, e a hora se quiser")}${op("adiar", ICO.relogio, "Adiar", "Abre Quando")}${op("lixo", ICO.lixo, "Lixo", "Dá para desfazer", true)}</div>`;
  } });
}
/* Grava os campos no item vivo, fecha o menu e avisa, com um Desfazer que devolve so esses campos. */
function ftDoMenu(id, campos, texto) {
  const vivo = acharItem(id);
  if (!vivo) { fecharFolha(); return; }
  const antes = {};
  for (const k of Object.keys(campos)) antes[k] = vivo[k] === undefined ? null : copia(vivo[k]);
  ftGravarMudanca(id, campos);
  if (ftMenuAberto(id)) fecharFolha();
  desenhar();
  brinde(texto, () => { const x = acharItem(id); if (x) { Banco.item(Object.assign(x, antes)); } });
}

/* ---------- Virar tarefa ---------- */
/* Vira tarefa o passo do plano e o so item de uma lista (Um dia tambem), que ainda nao foi ticado. O item de lista ganha o
   prazo opcional e continua na lista, com a marca de tarefa (itemViraTarefa, listas-acoes.js). */
const ftItemQueViraTarefa = it => !!it && !it.feitoEm && situacaoNaLista(it) === "item" && !!listaDoItem(it);
function abrirVirarTarefa(id) {
  const it = acharItem(id), daLista = ftItemQueViraTarefa(it);
  if (!daLista && (!it || it.lista !== "passo" || it.feitoEm)) { brinde(it && listaDoItem(it) ? "Este item já mudou em outro lugar." : PASSO_MUDOU); return desenhar(); }
  botoesMudaram();
  const VT = { id, dia: "", hora: "", alarme: "lembrete", daLista, prazo: "", prazoHora: "" };
  const escolha = (modo, ico, titulo, sub) => `<button type="button" class="escolha" data-acao="vt" data-modo="${modo}">${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  /* o "So nesta tarefa…" do campo nao e um tipo: a sequencia (um objeto) vem do editor, por cima desta folha */
  const lerAlarme = () => { const a = valor("#vt-alarme"); if (a !== FX_SO_NESTA) VT.alarme = a; };
  /* o prazo fica fora do formulario do dia: vale tambem para Sem data e Para hoje */
  const prazo = () => (VT.daLista ? `<div class="linha2">${campo("Prazo (opcional)", `<input type="date" id="vt-prazo" value="${esc(VT.prazo)}">`, "prazo")}
      ${campo("Hora do prazo", `<input type="time" id="vt-prazo-hora" value="${esc(VT.prazoHora)}">`)}</div>
    <p class="sub">O prazo vale para qualquer escolha abaixo e não toca.</p>` : "");
  abrirFolha({ VT,
    guardar() {
      if (temCampo("#vt-dia")) { VT.dia = valor("#vt-dia"); VT.hora = valor("#vt-hora"); if (temCampo("#vt-alarme")) lerAlarme(); }
      if (temCampo("#vt-prazo")) { VT.prazo = valor("#vt-prazo"); VT.prazoHora = valor("#vt-prazo-hora"); }
    },
    desenhar() {
      return cabecalhoFolha("Virar tarefa", VT.daLista ? "virartarefalista" : "virartarefa") + `<p class="pergunta">${esc((acharItem(id) || it).titulo)}</p>${prazo()}
        <div class="escolhas">${escolha("sem", ICO.acoes, "Sem data", "Vai para Próximas ações")}${escolha("hoje", ICO.hoje, "Para hoje", "Entra em Hoje, sem tocar")}</div>
        <form class="col" data-form="vt-data" autocomplete="off"><div class="linha2">${campo("Dia", `<input type="date" id="vt-dia" min="${diaISO()}" value="${esc(VT.dia)}">`)}
          ${campo("Hora (opcional)", `<input type="time" id="vt-hora" value="${esc(VT.hora)}">`)}</div>
          ${campoTipoDeAviso({ alarme: VT.alarme }, "vt", !VT.hora)}
          <p class="sub">Só o dia: entra em Hoje nessa data, sem tocar. Com hora, toca com o tipo de aviso escolhido.</p>
          <div class="rodape"><button class="bt forte" type="submit">Virar tarefa com data</button></div></form>`;
    } });
}
function ftFazerVirarTarefa(id, escolha) {
  const it = acharItem(id), erro = virarTarefa(it, escolha);
  if (erro) { brinde(erro); return false; }
  Banco.item(it);
  brinde(it.quando ? `Virou lembrete: toca ${quandoCurto(it.quando)}.` : it.dia ? `Virou tarefa para ${dataCurta(it.dia)}. Não toca.`
    : it.hoje ? "Virou tarefa e entrou em Hoje." : "Virou tarefa, sem data.", () => {
    const x = acharItem(id);
    if (!x || x.lista !== "proximas" || x.feitoEm) return brinde("Esta tarefa já mudou. Nada foi desfeito.");
    voltarAPasso(x);
    Banco.item(x);
  });
  return true;
}
/* O so item de lista vira tarefa com o prazo da folha e continua na lista. O Desfazer o devolve a so item. */
function ftItemViraTarefa(VT, escolha) {
  const prazo = VT.prazo ? VT.prazo + (VT.prazoHora ? "T" + VT.prazoHora : "") : null;
  const r = lsTentar(() => itemViraTarefa(VT.id, Object.assign({}, escolha, { prazo })));
  if (!r) return false;
  const it = r.item, l = listaPorId(listaDoItem(it));
  const base = it.quando ? `Virou lembrete: toca ${quandoCurto(it.quando)}.` : it.dia ? `Virou tarefa para ${dataCurta(it.dia)}. Não toca.`
    : it.hoje ? "Virou tarefa e entrou em Hoje." : it.prazo ? `Virou tarefa, com prazo para ${dataCurta(String(it.prazo).slice(0, 10))}.` : "Virou tarefa, sem data.";
  lsAvisar(`${base} Continua em ${l ? l.nome : "Um dia"}.`, r.rastro);
  return true;
}
/* Um erro de data mantem a folha aberta; se o passo (ou o item) mudou em outro lugar, ela fecha. */
function ftEscolherVirarTarefa(escolha) {
  const VT = folhaAtual && folhaAtual.VT;
  if (!VT || toqueRepetido()) return;
  folhaAtual.guardar();
  const it = acharItem(VT.id), mudou = VT.daLista ? !ftItemQueViraTarefa(it) : !it || it.lista !== "passo" || it.feitoEm;
  const virou = VT.daLista ? !mudou && ftItemViraTarefa(VT, escolha) : ftFazerVirarTarefa(VT.id, escolha);
  if (mudou && VT.daLista) brinde("Este item já mudou em outro lugar.");
  if (!virou && !mudou) return;
  botoesMudaram();
  fecharFolha();
  desenhar();
}

registrarAcoes({
  /* Agora */
  "agora-2"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id);
    if (!it) return;
    iniciarTimer(2, tituloComMae(it), it.id);
    fecharFolha();
    brinde("Timer de 2 min ligado.");
  },
  "agora-definir"() { const f = ftAgoraAberta(); if (!f) return; f.A.vista = "tempo"; botoesMudaram(); redesenharFolha("#a-min"); },
  "agora-dividir"(d) { const f = ftAgoraAberta(); if (f || d.id) abrirDividir(d.id || f.id, { fazer: true }); },
  /* Fazer este (no Dividir): o Dividir e a Agora da mae saem, e a Agora do passo (uma tarefa) ja pede o tempo dele */
  "agora-passo"(d) {
    const p = acharItem(d.id);
    if (!p || toqueRepetido()) return;
    if (folhaAtual && folhaAtual.D && folhaAtual.id === p.pai) fecharFolha();
    if (folhaAtual && folhaAtual.A && folhaAtual.id === p.pai) fecharFolha();
    abrirAgora(p.id);
    const f = ftAgoraAberta();
    if (!f) return;
    f.A.vista = "tempo";
    botoesMudaram();
    redesenharFolha("#a-min");
  },
  "agora-voltar"() { const f = ftAgoraAberta(); if (!f) return; f.A.vista = "menu"; botoesMudaram(); redesenharFolha("#nenhum"); },
  "agora-min"(d) { const f = ftAgoraAberta(); if (!f) return; f.A.min = String(d.v); redesenharFolha("#nenhum"); },  // o que ele digitou ali sai, de proposito
  /* o timer */
  "timer-parar"() { pararTimer(); desenhar(); },
  /* Feito conclui pelo concluir da ficha: o passo leva junto a mae, se era o ultimo (passos.js) */
  "tempo-feito"(d, bt) {
    const f = ftTempoAberto();
    if (!f || toqueRepetido()) return;
    const { item } = f.T0;
    fecharFolha();
    return tocouEmConcluir({ id: item, para: "feita" }, bt);
  },
  "tempo-mais"() {
    const f = ftTempoAberto();
    if (!f || toqueRepetido()) return;
    const it = acharItem(f.T0.item);  // so religa se a tarefa ainda esta aberta
    if (!it || it.feitoEm || !ATIVAS.includes(it.lista)) return fecharFolha();
    iniciarTimer(5, f.T0.titulo, f.T0.item);
    fecharFolha();
    brinde("Timer de 5 min ligado.");
  },
  "tempo-ainda-nao"() { if (ftTempoAberto()) fecharFolha(); },
  /* Quando */
  "quando-amanha"() {
    const f = ftQuandoAberto();
    if (!f) return;
    const it = acharItem(f.id);
    if (!it) return fecharFolha();
    if (it.quando) return ftAdiarDaFolha(estrelaNoDia(it, { quando: adiarPara(it.quando, "amanha", agora()) }));
    const dia = diaMais(agora(), 1);
    ftAdiarDaFolha({ hoje: dia, dia, bloco: null });  // outro dia: solta o bloco, senao ainda contaria no fim do bloco de hoje
  },
  /* depois do bloco da propria tarefa e ainda por acabar; sem nenhum, amanha cedo (o que o botao diz) */
  "quando-proximo"() {
    const f = ftQuandoAberto();
    if (!f) return;
    const it = acharItem(f.id);
    if (!it) return fecharFolha();
    const alvo = blocoDepoisDoItem(it, agora());
    ftAdiarDaFolha(mudarDeBloco(it, alvo ? { id: alvo.id } : "amanha", agora()));
  },
  /* Fim de bloco */
  "bloco-passar"(d) {
    if (toqueRepetido()) return;
    const alvo = ftBlocoDoBotao(d);
    if (!alvo) return;
    const { itens } = ftAbertasDoBloco(alvo.dia, alvo.id);
    let destino = "";
    for (const i of itens) { const c = mudarDeBloco(i, "proximo", agora()); if (ftGravarMudanca(i.id, c)) destino = ftNomeDoDestino(c); }
    desenhar();
    if (destino) brinde(`${plural(itens.length, "tarefa passada", "tarefas passadas")} para ${destino}.`);
  },
  "bloco-ver"(d) { if (toqueRepetido()) return; const alvo = ftBlocoDoBotao(d); if (alvo) abrirFimDeBloco(alvo.dia, alvo.id); },
  "fim-mover"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id), c = it && !it.feitoEm ? mudarDeBloco(it, d.para, agora()) : null;  // concluida em outro aparelho: nao mexe
    if (c && ftGravarMudanca(it.id, c)) return ftDepoisDoFim(`Adiada para ${ftNomeDoDestino(c)}.`);
    ftRedesenharFim();
  },
  "fim-dh"(d) { abrirLinhaFim(linhaFimAberta === d.id ? null : d.id); ftRedesenharFim(); },
  /* Menu rapido */
  "menu-rapido"(d) { if (d && d.id) abrirMenuRapido(d.id); },
  "rapido-hoje"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id);
    if (!it) return fecharFolha();
    if (marcadaParaHoje(it)) { if (ftMenuAberto(d.id)) fecharFolha(); return brinde("Já está em Hoje."); }
    ftDoMenu(d.id, { hoje: diaISO() }, "Entrou em Hoje.");
  },
  /* Amanha: o dia de amanha, sem a estrela de hoje e sem bloco; com lembrete, a mesma hora amanha */
  "rapido-amanha"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id);
    if (!it) return fecharFolha();
    /* a parte dos dados mora em operacoes.js (adiarTarefa); aqui ficam o aparelho, a folha e o Desfazer */
    const antes = {};
    for (const k of ["quando", "hoje", "dia", "bloco"]) antes[k] = it[k] === undefined ? null : copia(it[k]);
    if (it.quando && typeof pararNoAparelho === "function") pararNoAparelho(chaveDoLembrete({ id: it.id, quando: it.quando }));
    const novo = adiarTarefa(d.id, "amanha");
    if (ftMenuAberto(d.id)) fecharFolha();
    desenhar();
    brinde(`Adiada para ${ftNomeDoDestino(novo)}.`, () => { const x = acharItem(d.id); if (x) { Banco.item(Object.assign(x, antes)); } });
  },
  "rapido-agendar"(d) { const f = ftMenuAberto(d.id); if (!f) return; f.R.vista = "agendar"; botoesMudaram(); redesenharFolha(); },
  "rapido-voltar"() { const f = folhaAtual && folhaAtual.R ? folhaAtual : null; if (!f) return; f.guardar(); f.R.vista = "menu"; botoesMudaram(); redesenharFolha("#nenhum"); },
  "rapido-adiar"(d) { if (toqueRepetido()) return; if (ftMenuAberto(d.id)) fecharFolha(); abrirQuando(d.id); },
  "rapido-lixo"(d) { if (toqueRepetido()) return; if (ftMenuAberto(d.id)) fecharFolha(); fxMandarParaOLixo(d.id); desenhar(); },
  /* Virar tarefa: a linha do passo (data-acao="virar-tarefa") e as escolhas da folha */
  "virar-tarefa"(d) { if (!toqueRepetido() && d && d.id) abrirVirarTarefa(d.id); },
  vt(d) { ftEscolherVirarTarefa({ modo: d.modo === "hoje" ? "hoje" : "sem" }); },
});
registrarForms({
  "agora-tempo"() { ftComecar(); return "folha"; },
  "quando-escolher"() {
    const f = ftQuandoAberto();
    if (!f) return "folha";
    const v = String(valor("#q-quando") || "").trim();
    if (!v) { brinde("Escolha o dia e a hora."); return "folha"; }
    const it = acharItem(f.id);
    if (!it) { fecharFolha(); return "folha"; }
    ftAdiarDaFolha(ftComHora(it, v));
    return "folha";
  },
  /* Marcar na linha do fim de bloco: le o proprio formulario (a faixa da Hoje e a folha podem ter a mesma linha aberta) */
  "fim-marcar"(form) {
    const it = form && form.dataset ? acharItem(form.dataset.id) : null;
    if (!it || it.feitoEm) { abrirLinhaFim(null); ftRedesenharFim(); return "folha"; }  // sumiu ou foi concluida em outro aparelho
    const ler = n => { const el = form.querySelector(`[name="${n}"]`); return el ? String(el.value || "").trim() : ""; };
    const dia = ler("dia"), hora = ler("hora");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) { brinde("Escolha o dia e a hora."); return "folha"; }
    const quando = dia + "T" + hora;
    if (msDoQuando(quando) <= agora()) { brinde("Esse horário já passou."); return "folha"; }
    if (toqueRepetido()) return "folha";
    if (ftGravarMudanca(it.id, ftComHora(it, quando))) ftDepoisDoFim(`Adiada para ${quandoCurto(quando)}.`);
    return "folha";
  },
  /* Agendar do menu rapido: so o dia marca o dia (sem tocar); com a hora, vira lembrete */
  "rapido-data"() {
    const f = folhaAtual && folhaAtual.R ? folhaAtual : null;
    if (!f || toqueRepetido()) return "folha";
    f.guardar();
    const { dia, hora } = f.R, it = acharItem(f.id);
    if (!it) { fecharFolha(); return "folha"; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) { brinde("Escolha o dia."); return "folha"; }
    if (hora) {
      const quando = dia + "T" + hora;
      if (msDoQuando(quando) <= agora()) { brinde("Esse horário já passou."); return "folha"; }
      ftDoMenu(f.id, Object.assign({ dia: null }, ftComHora(it, quando)), `Agendada para ${quandoCurto(quando)}.`);
    } else ftDoMenu(f.id, Object.assign({ dia, quando: null, bloco: null }, dia > diaISO() ? { hoje: null } : {}), `Agendada para ${nomeDoDia(dia)}.`);
    return "folha";
  },
  "vt-data"() {
    const VT = folhaAtual && folhaAtual.VT;
    if (!VT) return "folha";
    folhaAtual.guardar();  // antes de ler o dia: ftEscolherVirarTarefa guarda de novo, sem mudar nada
    ftEscolherVirarTarefa({ modo: "data", dia: VT.dia, hora: VT.hora, alarme: VT.alarme });
    return "folha";
  },
});

/* O que ele digita no Dia e hora do fim de bloco sobrevive aos redesenhos (a tela se refaz quando chegam dados). */
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("input", ev => guardarLinhaFim(ev.target));
  document.addEventListener("change", ev => guardarLinhaFim(ev.target));
}
