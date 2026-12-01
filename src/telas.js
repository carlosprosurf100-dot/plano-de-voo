"use strict";
/* As telas. Cada funcao devolve o HTML de uma tela a partir dos dados; quem
   reage aos toques e o arquivo acoes.js. Todo texto do usuario passa por esc(). */

const T = { rota: "hoje", sub: "proximas", ctx: "", planosSub: "voos", planoAberto: null, arquivoSub: "referencia", busca: "" };
const Agenda = { estado: "desligada", eventos: [], erro: "" };

const nomeCtx = c => (CONTEXTOS.find(x => x[0] === c) || ["", ""])[1];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function etiquetas(i) {
  const e = [];
  if (i.lista === "passo") e.push('<span class="etq">passo</span>');
  if (rascunhoDoItem(i.id)) e.push('<span class="etq mag">plano em rascunho</span>');
  if (i.sapo && !i.feitoEm) e.push('<span class="etq ver">SAPO</span>');
  const deAntes = [i.hoje, i.dia].filter(d => d && d < diaISO()).sort()[0];
  if (deAntes && !i.feitoEm) e.push(`<span class="etq amb">de ${esc(dataCurta(deAntes))}</span>`);
  if (i.dia && i.dia > diaISO() && !i.feitoEm) { const d = dataCurta(i.dia); e.push(`<span class="etq">${/\d/.test(d) ? "dia " : ""}${esc(d)}</span>`); }
  if (i.quando) e.push(`<span class="etq ceu">${esc(quandoCurto(i.quando))}${i.agenda ? " · agenda" : ""}</span>`);
  if (i.quando && !i.feitoEm && (PV.respostas.get(i.id + "@" + i.quando) || {}).resposta === "visto") e.push('<span class="etq ver">visto</span>');
  if (i.quem) e.push(`<span class="etq amb">de ${esc(i.quem)}</span>`);
  if (i.contexto) e.push(`<span class="etq">${esc(nomeCtx(i.contexto))}</span>`);
  if (i.minutos) e.push(`<span class="etq">${Number(i.minutos)} min</span>`);
  const p = i.plano && PV.planos.get(i.plano);
  if (p) e.push(`<span class="etq mag">${esc(p.destino.replace(/^Exemplo: /, "").slice(0, 22))}</span>`);
  if (i.urgente && i.importante) e.push('<span class="etq mag">urgente + importante</span>');
  for (const f of (i.fotos || []).slice(0, 2)) e.push(imgFoto(f, "mini-foto"));
  if (i.nota) e.push('<span class="etq">nota</span>');
  return e.join("");
}
function ficha(i, modo) {
  const feita = !!i.feitoEm, meta = etiquetas(i);
  const esquerda = modo === "triar"
    ? `<button class="caixa" data-acao="triar" data-id="${i.id}" title="Decidir o que fazer com isto" aria-label="Fazer a triagem deste item">${ICO.seta}</button>`
    : `<button class="caixa" data-acao="concluir" data-id="${i.id}" aria-label="${feita ? "Reabrir" : "Concluir"}"><i></i></button>`;
  const passo = i.lista === "passo";  // escondido das listas: no lugar da estrela, o botao de virar tarefa
  const direita = modo === "triar" || modo === "simples" || (passo && feita) ? "" : passo
    ? `<span class="lado"><button class="virar" data-acao="virar-tarefa" data-id="${esc(i.id)}">Virar tarefa</button></span>` :
    `<span class="lado"><button data-acao="hoje" data-id="${i.id}" aria-pressed="${ehDeHoje(i) && !feita}" title="Fazer hoje" aria-label="Pôr ou tirar da lista de hoje">${ICO.estrela}</button></span>`;
  return `<div class="ficha${feita ? " feita" : ""}${passo ? " passo" : ""}${i.sapo && !feita ? " sapo" : ""}">${esquerda}
    <button class="corpo" data-acao="editar" data-id="${i.id}"><span class="titulo">${esc(i.titulo) || "<span class='apagado'>(sem título)</span>"}</span>${meta ? `<span class="meta">${meta}</span>` : ""}</button>${direita}</div>`;
}
const fichas = (lista, modo) => `<div class="fichas">${lista.map(i => ficha(i, modo)).join("")}</div>`;
const vazio = (titulo, texto) => `<div class="vazio"><b>${titulo}</b>${texto}</div>`;
const secao = (titulo, chave, corpo, extra) => `<section class="secao"><header><div class="esq"><h2>${titulo}</h2>${chave ? ajuda(chave) : ""}</div>${extra || ""}</header>${corpo}</section>`;
const rapido = (form, dica, botao) => `<form class="rapido" data-form="${form}" autocomplete="off"><input type="text" id="rapido-${form}" name="t" placeholder="${dica}" aria-label="${dica}" enterkeyhint="done"><button class="bt" type="submit">${botao || "Adicionar"}</button></form>`;

/* ---------- Hoje ---------- */
function paraHoje() {
  const hoje = diaISO();
  return [...PV.itens.values()].filter(i => ATIVAS.includes(i.lista) && i.lista !== "referencia" &&
    (marcadaParaHoje(i) || (i.quando && String(i.quando).slice(0, 10) <= hoje)) &&
    (!i.feitoEm || i.feitoEm >= inicioDoDia()))
    .sort((a, b) => (!!a.feitoEm - !!b.feitoEm) || (b.sapo - a.sapo) || String(a.quando || "9").localeCompare(String(b.quando || "9")) || (a.criado - b.criado));
}
function blocoAgenda() {
  if (Agenda.estado === "indisponivel") return "";
  let corpo;
  if (Agenda.estado === "desligada") corpo = `<div class="vazio"><b>Agenda desligada</b>Veja aqui os compromissos de hoje da sua Google Agenda.<br><br><button class="bt ceu" data-acao="ligar-agenda">${ICO.agenda}Ligar a Google Agenda</button></div>`;
  else if (Agenda.estado === "carregando") corpo = '<div class="vazio">Buscando seus compromissos…</div>';
  else if (Agenda.estado === "erro") corpo = `<div class="aviso"><span>${esc(Agenda.erro)}</span><button class="bt" data-acao="ligar-agenda">Tentar de novo</button></div>`;
  else if (!Agenda.eventos.length) corpo = vazio("Céu limpo", "Nenhum compromisso na agenda para hoje.");
  else corpo = Agenda.eventos.map(ev => {
    const link = linkSeguro(ev.link);
    return `<div class="evento"><div class="hora">${esc(ev.hora)}</div><div class="oque">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(ev.titulo)}</a>` : esc(ev.titulo)}</div></div>`;
  }).join("");
  return secao("Agenda de hoje", "agenda", `<div class="fichas">${corpo}</div>`);
}
function blocoTimer() {
  const t = PV.cfg.timer;
  if (!t || !t.fim) return "";
  return `<div class="cronometro" id="cronometro"><div><div class="rotulo">Foco${t.titulo ? " · " + esc(String(t.titulo).slice(0, 40)) : ""}</div><div class="t" id="cronometro-t">--:--</div></div>
    <div style="display:flex;gap:6px"><button class="bt" data-acao="timer-parar">Parar</button></div></div>`;
}
function telaHoje() {
  const lista = paraHoje(), feitas = lista.filter(i => i.feitoEm).length, total = lista.length;
  const frac = total ? feitas / total : 0, d = new Date();
  const semana = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"][d.getDay()];
  const nEntrada = abertos("entrada").length, ultima = (PV.cfg.revisao && PV.cfg.revisao.ultima) || 0;
  const pedeRevisao = PV.pronto && (PV.itens.size > 0) && (agora() - ultima > 7 * 864e5);
  return `<header class="topo"><div><div class="rotulo mono">${semana} · ${dois(d.getDate())}/${dois(d.getMonth() + 1)}</div><h1>Hoje</h1></div>
      <div class="acoes-topo"><button class="bt" data-acao="dia135">Montar o dia</button><button class="bt ceu" data-acao="torre">${ICO.torre}O que faço agora?</button></div></header>
    <div class="torre" role="group" aria-label="Painel">
      <button data-ir="entrada"><span class="n${nEntrada ? " alerta" : ""}">${nEntrada}</span><span class="rotulo">Entrada</span></button>
      <button data-ir="hoje"><span class="n">${total - feitas}</span><span class="rotulo">Para hoje</span></button>
      <button data-ir="acoes" data-sub="aguardando"><span class="n">${abertos("aguardando").length}</span><span class="rotulo">Aguardando</span></button>
      <button data-ir="planos"><span class="n">${planosVivos().length}</span><span class="rotulo">Em voo</span></button>
    </div>
    <div class="voo-do-dia" title="O avião anda conforme você conclui as ações de hoje"><div class="pista"></div>
      <div class="aviao" style="left:${(5 + frac * 78).toFixed(1)}%">${ICO.aviao}</div><div class="txt">${total ? `${feitas} de ${total}` : "dia livre"}</div></div>
    ${blocoNaoConfirmados()}
    ${blocoAjustesDoCelular()}
    ${blocoTimer()}
    ${pedeRevisao ? `<div class="aviso"><span>Faz mais de uma semana desde a última revisão semanal.</span><span style="display:flex;gap:6px;align-items:center">${ajuda("revisao")}<button class="bt" data-acao="revisao">Fazer agora</button></span></div>` : ""}
    ${secao("Para hoje", "hoje", (lista.length ? fichas(lista) : vazio("Nada marcado para hoje", "Toque na estrela de uma ação, use “Montar o dia” ou escreva aqui embaixo.")) + rapido("hoje", "Algo para fazer hoje…"))}
    ${blocoAgenda()}`;
}

/* ---------- Caixa de entrada ---------- */
function telaEntrada() {
  const lista = abertos("entrada");
  return `<header class="topo"><div><div class="rotulo">${plural(lista.length, "item esperando decisão", "itens esperando decisão")}</div><h1>Caixa de entrada ${ajuda("entrada")}</h1></div>
      <div class="acoes-topo">${lista.length ? `<button class="bt forte" data-acao="triar">Fazer a triagem ${ICO.seta}</button>` : ""}${ajuda("triagem")}</div></header>
    ${rapido("entrada", "Tirar da cabeça: escreva e Enter…", "Guardar")}
    ${dicaDeVoz()}
    ${lista.length ? fichas(lista, "triar") : vazio("Pista livre", "Nada esperando decisão. Use o + para capturar o que aparecer.")}`;
}

/* ---------- Acoes ---------- */
function telaAcoes() {
  const subs = [["proximas", "Próximas"], ["aguardando", "Aguardando"], ["agendadas", "Com data"], ["umdia", "Um dia"], ["matriz", "Matriz"]];
  let corpo = "";
  if (T.sub === "proximas") {
    const todas = abertos("proximas"), lista = T.ctx ? todas.filter(i => i.contexto === T.ctx) : todas;
    const chips = `<div class="trilho" role="group" aria-label="Filtrar por lugar"><button class="pilula" data-ctx="" aria-pressed="${!T.ctx}">Tudo</button>${CONTEXTOS.map(([c, n]) => `<button class="pilula" data-ctx="${c}" aria-pressed="${T.ctx === c}">${n}</button>`).join("")}${ajuda("contexto")}</div>`;
    const feitasHoje = itensDe("proximas").filter(i => i.feitoEm);
    corpo = secao("Próximas ações", "proximas", chips + (lista.length ? fichas(lista) : vazio("Nada por aqui", T.ctx ? "Nenhuma ação para este lugar." : "Faça a triagem da caixa de entrada ou crie uma ação pelo +.")) +
      rapido("proximas", "Nova próxima ação…") + (feitasHoje.length ? `<div class="rotulo" style="margin-top:8px">Concluídas hoje</div>${fichas(feitasHoje)}` : ""));
  } else if (T.sub === "aguardando") {
    const lista = abertos("aguardando");
    corpo = secao("Aguardando", "aguardando", (lista.length ? fichas(lista) : vazio("Ninguém te deve nada", "O que você delegar ou pedir aparece aqui.")) + rapido("aguardando", "Estou esperando… (de quem?)"));
  } else if (T.sub === "agendadas") {
    const lista = agendados();
    corpo = secao("Com data", "agendadas", lista.length ? fichas(lista) : vazio("Sem compromissos", "Crie um lembrete pelo + para ele aparecer aqui."));
  } else if (T.sub === "umdia") {
    const lista = abertos("umdia");
    corpo = secao("Um dia, talvez", "umdia", (lista.length ? fichas(lista, "simples") : vazio("Lista vazia", "Guarde aqui as vontades que ainda não têm hora.")) + rapido("umdia", "Um dia eu quero…"));
  } else {
    const prox = abertos("proximas"), q = (u, im) => prox.filter(i => !!i.urgente === u && !!i.importante === im);
    const quad = (cls, titulo, dica, lista) => `<div class="quad ${cls}"><h3>${titulo}</h3><span class="apagado" style="font-size:.82rem">${dica}</span>${lista.map(i => `<button class="linha" data-acao="editar" data-id="${i.id}">${esc(i.titulo)}</button>`).join("") || '<span class="apagado" style="font-size:.85rem">—</span>'}</div>`;
    corpo = secao("Urgente × importante", "matriz", `<div class="matriz">${quad("q1", "Faça já", "urgente e importante", q(true, true))}${quad("q2", "Agende", "importante, sem pressa", q(false, true))}${quad("q3", "Delegue", "urgente, pouco importante", q(true, false))}${quad("q4", "Corte", "nem um nem outro", q(false, false))}</div><p class="sub">Toque numa ação para marcar se é urgente e se é importante.</p>`);
  }
  return `<header class="topo"><h1>Ações</h1></header>
    <div class="trilho" role="tablist">${subs.map(([s, n]) => `<button class="pilula" role="tab" data-sub="${s}" aria-selected="${T.sub === s}">${n}</button>`).join("")}</div>${corpo}`;
}

/* ---------- Planos de voo ---------- */
function cartaoPlano(p) {
  const n = p.escalas.length, feitas = p.escalas.filter(e => e.feita).length;
  return `<button class="plano-cartao" data-acao="abrir-plano" data-id="${p.id}"><div class="ceu-mini">${miniRota(p)}</div>
    <div class="dados"><div class="destino">${esc(p.destino)}</div>
    <div class="meta" style="display:flex;gap:6px;flex-wrap:wrap">${p.rumo ? `<span class="etq">${esc(p.rumo)}</span>` : ""}<span class="etq">${feitas}/${n} escalas</span>${p.data ? `<span class="etq ceu">pouso ${esc(dataCurta(p.data))}</span>` : ""}${p.estado === "pousou" ? '<span class="etq ver">pousou</span>' : ""}</div></div></button>`;
}
function mapaDeRumos() {
  const grupos = new Map();
  for (const p of [...PV.planos.values()].filter(p => p.estado !== "hangar")) {
    const r = p.rumo || "Sem rumo definido"; if (!grupos.has(r)) grupos.set(r, []); grupos.get(r).push(p);
  }
  if (!grupos.size) return vazio("Nenhum plano ainda", "Crie um plano de voo e ele aparece aqui, ligado ao rumo dele.");
  const soltas = abertos("proximas").filter(i => !i.plano).length;
  return `<div class="arvore"><ul>${[...grupos].map(([r, ps]) => `<li><span class="no rumo">${esc(r)}</span><ul>${ps.map(p => `<li><button class="no plano" data-acao="abrir-plano" data-id="${p.id}">${ICO.planos.replace("<svg", '<svg width="16" height="16"')}${esc(p.destino)}</button><ul>${p.escalas.map(e => {
    const ac = acoesDoPlano(p.id, e.id), ab = ac.filter(a => !a.feitoEm).length;
    return `<li><span class="no">${e.feita ? "✓ " : ""}${esc(e.nome)} <span class="etq">${ab ? plural(ab, "ação", "ações") : ac.length ? "tudo feito" : "sem ações"}</span></span></li>`;
  }).join("") || '<li><span class="no apagado">sem escalas</span></li>'}</ul></li>`).join("")}</ul></li>`).join("")}</ul></div>
  ${soltas ? `<p class="sub">${plural(soltas, "próxima ação não está ligada", "próximas ações não estão ligadas")} a nenhum plano.</p>` : ""}`;
}
function telaPlanos() {
  if (T.planoAberto && PV.planos.get(T.planoAberto)) return telaPlano(PV.planos.get(T.planoAberto));
  const subs = [["voos", "Em voo"], ["rumos", "Mapa de rumos"], ["hangar", "Pousados"]];
  let corpo;
  if (T.planosSub === "rumos") corpo = secao("Mapa de rumos", "organograma", mapaDeRumos());
  else {
    const lista = T.planosSub === "voos" ? planosVivos() : [...PV.planos.values()].filter(p => p.estado !== "em_voo").sort((a, b) => b.mudado - a.mudado);
    corpo = lista.length ? `<div class="cartoes">${lista.map(cartaoPlano).join("")}</div>` :
      vazio(T.planosSub === "voos" ? "Nenhum voo no ar" : "Nenhum pouso ainda", T.planosSub === "voos" ? "Tem um desejo que pede mais de um passo? Monte o plano de trás para frente." : "Os planos concluídos ficam guardados aqui.");
  }
  return `<header class="topo"><div><div class="rotulo">Do desejo ao primeiro passo</div><h1>Planos de voo ${ajuda("planos")}</h1></div>
      <div class="acoes-topo"><button class="bt forte" data-acao="novo-plano">${ICO.planos}Novo plano</button>${ajuda("tras")}</div></header>
    <div class="trilho" role="tablist">${subs.map(([s, n]) => `<button class="pilula" role="tab" data-psub="${s}" aria-selected="${T.planosSub === s}">${n}</button>`).join("")}</div>${corpo}`;
}
function telaPlano(p) {
  const n = p.escalas.length, feitas = p.escalas.filter(e => e.feita).length, prox = p.escalas.find(e => !e.feita);
  const pct = Math.round(progressoDoPlano(p) * 100), atrasado = p.estado === "em_voo" && p.data && p.data < diaISO();
  const escalas = p.escalas.map((e, i) => {
    const ac = acoesDoPlano(p.id, e.id);
    return `<div class="escala${e.feita ? " feita" : ""}" id="escala-${e.id}"><header><button class="num" data-acao="escala-feita" data-id="${e.id}" title="${e.feita ? "Reabrir esta escala" : "Marcar escala como concluída"}" aria-label="Concluir ou reabrir a escala ${i + 1}">${e.feita ? "✓" : i + 1}</button>
      <div class="nome">${esc(e.nome)}</div><span class="lado" style="display:flex"><button class="bt leve" data-acao="escala-apagar" data-id="${e.id}" aria-label="Apagar escala" title="Apagar escala">${ICO.lixo}</button></span></header>
      <div class="dentro">${ac.length ? fichas(ac) : '<span class="apagado" style="font-size:.9rem">Nenhuma ação nesta escala ainda.</span>'}
      <form class="rapido" data-form="acao-escala" data-escala="${e.id}" autocomplete="off"><input type="text" name="t" id="acao-${e.id}" placeholder="Próxima ação desta escala…" aria-label="Nova ação desta escala"><button class="bt" type="submit">Adicionar</button></form></div></div>`;
  }).join("");
  const temp = p.tempestades.map(s => {
    const e = p.escalas.find(x => x.id === s.escala);
    return `<div class="tempestade${s.resolvida ? " passou" : ""}"><div class="ico">${s.resolvida ? ICO.sol : ICO.nuvem}</div>
      <div class="txt"><b>${esc(s.nome)}</b>${e ? `<small>antes de: ${esc(e.nome)}</small>` : ""}${s.planoB ? `<small>Desvio: ${esc(s.planoB)}</small>` : ""}</div>
      <span class="lado" style="display:flex"><button class="bt leve" data-acao="tempestade-passou" data-id="${s.id}">${s.resolvida ? "Voltou" : "Passou"}</button><button class="bt leve" data-acao="tempestade-apagar" data-id="${s.id}" aria-label="Apagar">${ICO.lixo}</button></span></div>`;
  }).join("");
  const diario = (p.diario || []).slice().reverse().map(d => `<li><span class="mono apagado" style="font-size:.78rem">${new Date(d.t).toLocaleDateString("pt-BR")}</span><br>${esc(d.texto).replace(/\n/g, "<br>")}</li>`).join("");
  const podePousar = p.estado === "em_voo" && n > 0 && feitas === n;
  return `<header class="topo"><div style="min-width:0"><button class="bt leve" data-acao="fechar-plano">${ICO.voltar}Planos</button>
      <h1 style="overflow-wrap:anywhere">${esc(p.destino)}</h1>${p.porque ? `<p class="sub">Porque: ${esc(p.porque)}</p>` : ""}</div>
      <div class="acoes-topo"><button class="bt" data-acao="editar-plano">${ICO.lapis}Editar</button>${Cap.amostra ? `<button class="bt ceu" data-acao="copiloto">Copiloto</button>${ajuda("copiloto")}` : ""}</div></header>
    <div class="mapa"><div class="ceu"><canvas id="mapa" aria-label="Mapa do plano de voo: ${pct}% do caminho, ${feitas} de ${n} escalas"></canvas></div>
      <div class="placa">${p.estado === "pousou" ? "POUSO CONFIRMADO" : `${pct}% DO CAMINHO${atrasado ? " · TURBULÊNCIA: PRAZO PASSOU" : ""}`}<br>${prox ? "PRÓXIMA ESCALA: " + esc(prox.nome.toUpperCase().slice(0, 34)) : n ? "TODAS AS ESCALAS FEITAS" : "SEM ESCALAS"}${p.data ? "<br>POUSO PREVISTO: " + esc(dataCurta(p.data).toUpperCase()) : ""}</div></div>
    ${podePousar ? `<div class="aviso"><span>Todas as escalas concluídas. Pista liberada.</span><button class="bt forte" data-acao="pousar">Pousar</button></div>` : ""}
    ${secao("Escalas", "escalas", `<div class="fichas">${escalas || vazio("Sem escalas", "Adicione a primeira etapa abaixo, ou peça ao copiloto.")}</div>` + rapido("escala", "Nova escala (etapa)…"))}
    ${secao("Tempestades", "tempestades", `<div class="fichas">${temp || vazio("Céu limpo", "Nenhum risco anotado. O que pode dar errado no caminho?")}</div><button class="bt" data-acao="nova-tempestade">${ICO.nuvem}Anotar um risco</button>`)}
    ${secao("Diário de bordo", "diario", `<form data-form="diario" style="display:flex;flex-direction:column;gap:6px"><textarea name="t" id="diario-t" placeholder="Decisão, link, anotação…" aria-label="Nova anotação"></textarea><div><button class="bt" type="submit">Anotar</button></div></form><ul class="diario">${diario}</ul>`)}
    <div style="display:flex;gap:8px;flex-wrap:wrap">${p.estado === "pousou" ? '<button class="bt" data-acao="decolar-de-novo">Voltar para o ar</button>' : ""}<button class="bt perigo" data-acao="apagar-plano">${ICO.lixo}Apagar plano</button></div>`;
}

/* ---------- Arquivo ---------- */
function telaArquivo() {
  const subs = [["referencia", "Referência"], ["feito", "Concluídos"], ["lixo", "Lixo"]];
  const fonte = T.arquivoSub === "referencia" ? itensDe("referencia") : PV.arquivo.filter(i => i.lista === T.arquivoSub).sort((a, b) => (b.feitoEm || b.mudado) - (a.feitoEm || a.mudado));
  const termo = T.busca.trim().toLowerCase();
  const lista = termo ? fonte.filter(i => (i.titulo + " " + (i.nota || "")).toLowerCase().includes(termo)) : fonte;
  const linha = i => `<div class="ficha"><span class="caixa" style="color:var(--tinta-2)">${T.arquivoSub === "feito" ? ICO.check : T.arquivoSub === "lixo" ? ICO.lixo : ICO.caixa}</span>
    <button class="corpo" data-acao="editar" data-id="${i.id}"><span class="titulo">${esc(i.titulo)}</span><span class="meta">${etiquetas(i)}${i.feitoEm ? `<span class="etq ver">feito ${new Date(i.feitoEm).toLocaleDateString("pt-BR")}</span>` : ""}</span></button>
    <span class="lado">${T.arquivoSub !== "referencia" ? `<button data-acao="restaurar" data-id="${i.id}" title="Devolver para as próximas ações" aria-label="Restaurar">${ICO.voltar}</button>` : ""}</span></div>`;
  const temExemplo = [...PV.itens.values()].some(i => i.exemplo) || [...PV.planos.values()].some(p => p.exemplo);
  return `<header class="topo"><div><h1>Arquivo</h1><p class="sub">O que você guardou e o que já fez.</p></div></header>
    <input type="search" id="busca" placeholder="Procurar no arquivo…" aria-label="Procurar no arquivo" value="${esc(T.busca)}">
    <div class="trilho" role="tablist">${subs.map(([s, n]) => `<button class="pilula" role="tab" data-asub="${s}" aria-selected="${T.arquivoSub === s}">${n}</button>`).join("")}${ajuda(T.arquivoSub === "referencia" ? "referencia" : "concluidos")}</div>
    <div class="fichas" id="arquivo-lista">${lista.length ? lista.map(linha).join("") : vazio("Nada aqui", termo ? "Nenhum item com esse texto." : "Ainda não há itens nesta parte do arquivo.")}</div>
    ${T.arquivoSub === "lixo" && fonte.length ? '<div><button class="bt perigo" data-acao="esvaziar-lixo">Esvaziar o lixo</button></div>' : ""}
    ${temExemplo ? '<div class="aviso"><span>Os itens marcados “Exemplo” são só para você ver como funciona.</span><button class="bt" data-acao="limpar-exemplos">Apagar os exemplos</button></div>' : ""}
    ${secao("Rotina", "revisao", `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="bt" data-acao="revisao">Fazer a revisão semanal</button></div>${PV.cfg.revisao && PV.cfg.revisao.ultima ? `<p class="sub">Última revisão: ${new Date(PV.cfg.revisao.ultima).toLocaleDateString("pt-BR")} · sequência de ${plural(PV.cfg.revisao.sequencia || 1, "semana", "semanas")}.</p>` : ""}`)}
    ${secao("Avisos", "tipoaviso", '<p class="sub">Como os lembretes insistem até você responder.</p><div><button class="bt" data-acao="av-tipos">Tipos de aviso</button></div>')}
    ${blocoPrograma()}
    ${PV.email ? secao("Conta", "", `<p class="sub">Você entrou como <b>${esc(PV.email)}</b>.</p><div><button class="bt" data-acao="sair">Sair deste aparelho</button></div>`) : ""}
    ${PV.local ? '<p class="sub">Modo local: os dados estão só neste navegador. Aberto pelo Claude, eles ficam na sua conta e aparecem no PC e no celular.</p>' : ""}`;
}

function abas() {
  const n = abertos("entrada").length;
  const aba = (r, nome, ico, conta) => `<button data-ir="${r}" aria-current="${T.rota === r ? "page" : "false"}">${ico}<span>${nome}</span>${conta ? `<span class="conta">${conta}</span>` : ""}</button>`;
  return `<div class="marca">PLANO<br>DE VOO</div>${aba("hoje", "Hoje", ICO.hoje)}${aba("entrada", "Entrada", ICO.entrada, n)}${aba("acoes", "Ações", ICO.acoes)}${aba("planos", "Planos", ICO.planos)}${aba("arquivo", "Arquivo", ICO.arquivo)}`;
}
function telaAtual() {
  if (PV.precisaEntrar) return telaEntrar();
  if (!PV.pronto) return `<header class="topo"><h1>Plano de Voo</h1></header>${PV.erro ? `<div class="aviso">${esc(PV.erro)}</div>` : vazio("Preparando a cabine", "Buscando seus dados…")}`;
  const tela = { hoje: telaHoje, entrada: telaEntrada, acoes: telaAcoes, planos: telaPlanos, arquivo: telaArquivo }[T.rota] || telaHoje;
  const fila = PV.pendentes ? `<div class="aviso"><span>${plural(PV.pendentes, "mudança esperando", "mudanças esperando")} a internet voltar. Nada se perde.</span>${ajuda("fila")}</div>` : "";
  return (PV.erro ? `<div class="aviso">${esc(PV.erro)}</div>` : "") + fila + tela();
}
