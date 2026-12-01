"use strict";
/* As folhas: paineis que sobem na tela para capturar, editar, triar e planejar.
   Cada folha tem um estado proprio e se redesenha sozinha. */

let folhaAtual = null; // { desenhar(): html, aoFechar?() }
const Cap = { mcp: null, ditado: null, fotos: null, amostra: null };

function abrirFolha(f) {
  folhaAtual = f;
  let veu = document.getElementById("veu");
  if (!veu) { veu = document.createElement("div"); veu.id = "veu"; veu.innerHTML = '<div id="folha" role="dialog" aria-modal="true"></div>'; document.body.appendChild(veu); }
  redesenharFolha();
  document.getElementById("mais").setAttribute("aria-expanded", "true");
}
function redesenharFolha(focarEm) {
  const el = document.getElementById("folha");
  if (!el || !folhaAtual) return;
  el.innerHTML = folhaAtual.desenhar();
  preencherFotos(el);
  const alvo = focarEm ? el.querySelector(focarEm) : el.querySelector("[data-foco]");
  if (alvo) { alvo.focus({ preventScroll: true }); if (alvo.value && alvo.setSelectionRange) { try { alvo.setSelectionRange(alvo.value.length, alvo.value.length); } catch (e) { /* tipo sem selecao */ } } }
}
function fecharFolha() {
  const f = folhaAtual; folhaAtual = null;
  const veu = document.getElementById("veu"); if (veu) veu.remove();
  document.getElementById("mais").setAttribute("aria-expanded", "false");
  if (Cap.ditado && Cap.ditado.active()) Cap.ditado.stop().catch(() => {});
  if (f && f.aoFechar) f.aoFechar();
  desenhar();
}
const cabecalho = (titulo, chave) => `<header><div style="display:flex;gap:8px;align-items:center;min-width:0"><h2>${titulo}</h2>${chave ? ajuda(chave) : ""}</div><button class="fechar" data-acao="fechar-folha" aria-label="Fechar">×</button></header>`;
const valor = sel => { const el = document.querySelector("#folha " + sel); return el ? el.value : ""; };
const marcado = sel => { const el = document.querySelector("#folha " + sel); return !!(el && el.checked); };
const blocoFotos = (ids, acaoRemover) => `<div class="fotos" id="f-fotos" data-rem="${acaoRemover}">${ids.map((id, k) => `<div class="foto">${imgFoto(id, "")}${acaoRemover === "nada" ? "" : `<button type="button" data-acao="${acaoRemover}" data-k="${k}" aria-label="Tirar esta foto">×</button>`}</div>`).join("")}</div>`;
const botoesDeMidia = () => `${Cap.ditado ? `<button type="button" class="mic" id="mic" data-acao="ditar" title="Ditar" aria-label="Ditar">${ICO.mic}</button>` : ""}${Cap.fotos ? `<button type="button" class="mic" data-acao="escolher-foto" title="Anexar foto ou print" aria-label="Anexar foto ou print">${ICO.foto}</button>` : ""}`;

/* ---------- o "+": capturar ---------- */
const C = { tipo: "entrada", texto: "", fotos: [], quando: "", alarme: "lembrete", naAgenda: true, enviando: false };
const TIPOS = [["entrada", "Entrada", ICO.entrada], ["tarefa", "Tarefa", ICO.acoes], ["hoje", "Para hoje", ICO.hoje], ["lembrete", "Lembrete", ICO.sino],
  ["timer", "Timer", ICO.relogio], ["plano", "Plano de voo", ICO.planos], ["despejo", "Despejo mental", ICO.despejo], ["torre", "O que faço?", ICO.torre]];
function guardarDigitado() { const t = document.querySelector("#folha #c-texto"); if (t) C.texto = t.value; const q = document.querySelector("#folha #c-quando"); if (q) C.quando = q.value; }
const folhaCaptura = {
  desenhar() {
    const t = C.tipo;
    const tipos = `<div class="tipos" role="group" aria-label="O que você quer criar">${TIPOS.map(([k, n, ico]) => `<button type="button" data-tipo="${k}" aria-pressed="${t === k}">${ico}<span>${n}</span></button>`).join("")}</div>`;
    let corpo;
    if (t === "timer") corpo = `<div class="rotulo">Quanto tempo de foco? ${ajuda("timer")}</div><div class="tipos">${[2, 10, 25, 50].map(m => `<button type="button" data-acao="timer-iniciar" data-min="${m}"><span class="mono" style="font-size:1.3rem">${m}</span><span>min</span></button>`).join("")}</div>
      <label class="campo"><span class="rotulo">Em quê? (opcional)</span><input type="text" id="c-texto" value="${esc(C.texto)}" placeholder="Nome da tarefa"></label>`;
    else if (t === "lembrete") corpo = `<label class="campo"><span class="rotulo">Lembrar de… ${ajuda("lembrete")}</span><input type="text" id="c-texto" data-foco value="${esc(C.texto)}" placeholder="O que não pode esquecer"></label>
      <label class="campo"><span class="rotulo">Quando</span><input type="datetime-local" id="c-quando" value="${esc(C.quando)}"></label>
      ${caixaTipo("c", C.alarme)}
      ${Cap.mcp ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="c-agenda" ${C.naAgenda ? "checked" : ""} style="width:20px;height:20px"> Pôr na Google Agenda, para o celular tocar na hora</label>` : ""}
      ${blocoFotos(C.fotos, "tirar-foto-captura")}
      <div class="rodape" style="justify-content:space-between"><span style="display:flex;gap:6px">${botoesDeMidia()}</span><button class="bt forte" data-acao="capturar"${C.enviando ? " disabled" : ""}>${C.enviando ? "Guardando…" : "Criar lembrete"}</button></div>
      ${Cap.fotos ? '<p class="sub">No PC, Ctrl+V cola um print.</p>' : ""}`;
    else {
      const dica = { entrada: "O que está na sua cabeça? Escreva ou dite, sem organizar.", tarefa: "Qual é a ação? Um passo concreto.", hoje: "O que você vai fazer hoje?", despejo: "Uma coisa por linha. Cada linha vira um item da caixa de entrada." }[t];
      corpo = `<div class="rotulo">${{ entrada: "Caixa de entrada", tarefa: "Próxima ação", hoje: "Entra na lista de hoje", despejo: "Despejo mental" }[t]} ${ajuda(t === "despejo" ? "despejo" : t === "entrada" ? "entrada" : t === "hoje" ? "hoje" : "proximas")}</div>
        <textarea id="c-texto" data-foco placeholder="${dica}" ${t === "despejo" ? 'style="min-height:190px"' : ""}>${esc(C.texto)}</textarea><div id="c-parcial" class="apagado" style="min-height:1.2em;font-size:.9rem"></div>
        ${blocoFotos(C.fotos, "tirar-foto-captura")}
        <div class="rodape" style="justify-content:space-between"><span style="display:flex;gap:6px">${botoesDeMidia()}</span><button class="bt forte" data-acao="capturar">${t === "despejo" ? "Guardar tudo" : "Guardar"}</button></div>
        <p class="sub">No PC, Ctrl+Enter guarda${Cap.fotos ? " e Ctrl+V cola um print" : ""}.</p>`;
    }
    return cabecalho("Novo") + tipos + corpo;
  },
};
function abrirCaptura(tipo) {
  C.tipo = tipo || "entrada"; C.texto = ""; C.fotos = []; C.quando = ""; C.alarme = "lembrete"; C.enviando = false;
  abrirFolha(folhaCaptura);
}
async function capturar() {
  guardarDigitado();
  const texto = C.texto.trim(), t = C.tipo;
  if (t === "despejo") {
    const linhas = texto.split(/\n+/).map(s => s.trim()).filter(Boolean);
    if (!linhas.length) return brinde("Escreva ou dite alguma coisa primeiro.");
    linhas.forEach((l, k) => Banco.item(novoItem({ titulo: l, criado: agora() + k })));
    fecharFolha(); return brinde(`${linhas.length} ${linhas.length === 1 ? "item guardado" : "itens guardados"} na caixa de entrada.`);
  }
  if (!texto && !C.fotos.length) return brinde("Escreva alguma coisa primeiro.");
  const [titulo, ...resto] = texto.split("\n");
  const it = novoItem({ titulo: titulo.trim() || "Foto", nota: resto.join("\n").trim(), fotos: C.fotos.slice() });
  if (t === "tarefa" || t === "hoje") { it.lista = "proximas"; if (t === "hoje") it.hoje = diaISO(); }
  if (t === "lembrete") {
    if (!C.quando) return brinde("Escolha o dia e a hora do lembrete.");
    it.lista = "proximas"; it.quando = C.quando; it.alarme = C.alarme;
    if (Cap.mcp && marcado("#c-agenda")) {
      C.enviando = true; redesenharFolha();
      try { it.agenda = await criarNaAgenda(it); } catch (e) { brinde(mensagemDaAgenda(e)); }
      C.enviando = false;
    }
  }
  Banco.item(it);
  fecharFolha();
  brinde({ entrada: "Guardado na caixa de entrada.", tarefa: "Próxima ação criada.", hoje: "Entrou na lista de hoje.", lembrete: it.agenda ? "Lembrete criado e posto na Google Agenda." : "Lembrete criado." }[t], () => Banco.apagarItem(it.id));
}

/* ---------- editar um item ---------- */
function abrirEdicao(id) {
  const it = PV.itens.get(id) || PV.arquivo.find(i => i.id === id);
  if (!it) return;
  /* lista, datas, plano e tipo como estavam ao abrir: salvar so muda o que ele mudou (outro aparelho
     pode ter adiado, feito o passo virar tarefa, mudado de escala...) */
  const doPlano = PV.planos.get(it.plano);
  const E = { fotos: (it.fotos || []).slice(), lista: it.lista, plano: it.plano || null, escala: doPlano ? escalaValida(doPlano, it.escala) : null,
    quando: quandoNoCampo(it.quando), dia: it.dia || "", hoje: !!it.hoje, sapo: !!it.sapo, alarme: alarmeInicial(it) };
  E.alarmeAoAbrir = E.alarme;
  const passo = it.lista === "passo", guardado = it.lista === "origem";  // escondidos das listas: nada aqui tem data nem toca
  abrirFolha({
    E, id,
    desenhar() {
      const chk = (idc, rot, on, chave) => `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="${idc}" ${on ? "checked" : ""} style="width:20px;height:20px"> ${rot} ${chave ? ajuda(chave) : ""}</label>`;
      return cabecalho("Ficha") + `
        <label class="campo"><span class="rotulo">O quê</span><input type="text" id="e-titulo" value="${esc(it.titulo)}"></label>
        <label class="campo"><span class="rotulo">Anotações</span><textarea id="e-nota" placeholder="Detalhes, links, telefone…">${esc(it.nota || "")}</textarea></label>
        ${blocoLinks(it)}${blocoFotos(E.fotos, "tirar-foto-edicao")}
        <div class="linha2"><label class="campo"><span class="rotulo">Lista</span><select id="e-lista">${listasDaFicha(it).map(([k, n]) => `<option value="${esc(k)}"${it.lista === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>
          <label class="campo"><span class="rotulo">Onde ${ajuda("contexto")}</span><select id="e-ctx"><option value="">Qualquer lugar</option>${CONTEXTOS.map(([k, n]) => `<option value="${k}"${it.contexto === k ? " selected" : ""}>${n}</option>`).join("")}</select></label></div>
        ${passo ? `<p class="sub">Passo do plano: fica fora das listas até virar tarefa. ${ajuda("passos")}</p>` : guardado ? `<p class="sub">Guardado no plano: as datas não tocam enquanto ele estiver aqui. Escolha outra lista para devolver. ${ajuda("deondeveio")}</p>` : ""}
        <div class="linha2">${passo ? "" : chk("e-hoje", "Fazer hoje", !!it.hoje, "hoje") + chk("e-sapo", "Sapo do dia", !!it.sapo, "sapo")}${chk("e-urg", "Urgente", !!it.urgente)}${chk("e-imp", "Importante", !!it.importante, "matriz")}</div>
        <div class="linha2"><label class="campo"><span class="rotulo">Minutos ${ajuda("minutos")}</span><input type="number" id="e-min" min="1" max="600" inputmode="numeric" value="${it.minutos || ""}"></label>
          <label class="campo"><span class="rotulo">Esperando de quem</span><input type="text" id="e-quem" value="${esc(it.quem || "")}"></label></div>
        ${passo ? "" : `<label class="campo"><span class="rotulo">Fazer no dia (não toca) ${ajuda("dia")}</span><input type="date" id="e-dia" value="${esc(E.dia)}"></label>
        <label class="campo"><span class="rotulo">Lembrete: dia e hora (toca) ${ajuda("lembrete")}</span><input type="datetime-local" id="e-quando" value="${esc(E.quando)}"></label>
        ${caixaTipo("e", E.alarme, !E.quando)}`}
        ${linkSeguro(it.agenda) ? `<p class="sub">Já está na <a href="${esc(it.agenda)}" target="_blank" rel="noopener">Google Agenda</a>.</p>` : Cap.mcp ? chk("e-agenda", "Pôr na Google Agenda ao salvar", false, "agenda") : ""}
        ${guardado ? "" : `<div class="linha2"><label class="campo"><span class="rotulo">Plano de voo</span><select id="e-plano">${opcoesDePlano(it)}</select></label>
          <label class="campo"><span class="rotulo">Escala</span><select id="e-escala">${opcoesDeEscala(PV.planos.get(it.plano), it.escala)}</select></label></div>`}
        ${passo && !it.feitoEm ? `<div><button class="bt ceu" data-acao="ficha-virar-tarefa" data-id="${esc(it.id)}">${ICO.acoes}Virar tarefa</button></div>` : ""}
        <div class="rodape" style="justify-content:space-between"><span style="display:flex;gap:6px">${Cap.fotos ? `<button type="button" class="mic" data-acao="escolher-foto" aria-label="Anexar foto">${ICO.foto}</button>` : ""}<button class="bt perigo" data-acao="item-lixo" data-id="${it.id}">${ICO.lixo}${it.lista === "lixo" ? "Apagar de vez" : "Lixo"}</button></span>
          <span style="display:flex;gap:6px">${guardado ? "" : `<button class="bt" data-acao="concluir" data-id="${it.id}" data-para="${it.feitoEm ? "aberta" : "feita"}" data-fecha="1">${it.feitoEm ? "Reabrir" : "Concluir"}</button>`}<button class="bt forte" data-acao="salvar-item" data-id="${it.id}">Salvar</button></span></div>`;
    },
  });
}
/* As listas que a Ficha oferece: as ativas, mais a lista escondida em que o item esta. Uma tarefa do
   plano pode voltar a ser passo, menos o item que deu origem a ele (sumiria da tela do plano). */
function listasDaFicha(it) {
  const listas = [["entrada", "Caixa de entrada"], ["proximas", "Próximas ações"], ["aguardando", "Aguardando"], ["umdia", "Um dia, talvez"], ["referencia", "Referência"]];
  const p = PV.planos.get(it.plano);
  if (it.lista === "passo" || (p && p.origem !== it.id && ATIVAS.includes(it.lista))) listas.push(["passo", "Passo do plano"]);
  else if (it.lista === "origem") listas.push(["origem", "Guardado no plano"]);
  else if (!ATIVAS.includes(it.lista)) listas.push([it.lista, it.lista === "feito" ? "Concluídos" : "Lixo"]);
  return listas;
}
/* Os planos em voo e o plano atual do item, em qualquer situacao (ate um que ainda nao chegou aqui):
   sem ele na lista, salvar desligaria o item do plano. */
function opcoesDePlano(it) {
  const atual = it.plano && PV.planos.get(it.plano), planos = planosVivos();
  if (atual && !planos.includes(atual)) planos.unshift(atual);
  return `<option value="">Nenhum</option>${it.plano && !atual ? `<option value="${esc(it.plano)}" selected>Plano não encontrado</option>` : ""}${
    planos.map(x => `<option value="${esc(x.id)}"${it.plano === x.id ? " selected" : ""}>${esc(x.destino.slice(0, 40))}</option>`).join("")}`;
}
const opcoesDeEscala = (p, atual) => '<option value="">—</option>' + (p ? p.escalas.map(x => `<option value="${esc(x.id)}"${atual === x.id ? " selected" : ""}>${esc(x.nome.slice(0, 40))}</option>`).join("") : "");
function mostrarEscalas(planoId) {
  const s = document.querySelector("#e-escala");
  if (s) s.innerHTML = opcoesDeEscala(PV.planos.get(planoId));
}
/* Concluir e jogar no lixo, com Desfazer. O Desfazer busca a tarefa de novo: entre um toque e outro
   ela pode ter mudado em outro aparelho, e a copia antiga desfaria essa mudanca. */
const acharItem = id => PV.itens.get(id) || PV.arquivo.find(i => i.id === id);
/* `para` = "feita" ou "aberta": o que o botao dizia quando a ficha abriu. Se a tarefa ja ficou assim
   em outro aparelho, nao muda nada (senao, "Concluir" numa ficha velha reabriria a tarefa). */
function alternarConclusao(id, para) {
  const it = acharItem(id); if (!it) return null;
  if (para && (para === "feita") === !!it.feitoEm) { brinde(it.feitoEm ? "Já estava concluída." : "Já estava aberta."); return it; }
  it.feitoEm = it.feitoEm ? null : agora();
  Banco.item(it);
  if (it.feitoEm) brinde("Concluída.", () => { const x = acharItem(id) || it; x.feitoEm = null; Banco.item(x); });
  return it;
}
function mandarParaOLixo(id) {
  const it = acharItem(id); if (!it) return;
  const antes = it.lista;
  it.lista = "lixo"; Banco.item(it);
  brinde("Foi para o lixo.", () => { const x = acharItem(id) || it; x.lista = antes; Banco.item(x); });
}
/* Estrela: tira de hoje ou poe em hoje. Um dia marcado que ainda nao chegou nunca se perde. */
function alternarHoje(id) {
  const it = acharItem(id); if (!it) return;
  if (!ehDeHoje(it)) { it.hoje = diaISO(); Banco.item(it); return; }
  const antes = { hoje: it.hoje, dia: it.dia, sapo: it.sapo }, perdeODia = it.dia && it.dia <= diaISO();
  Object.assign(it, { hoje: null, sapo: false }, perdeODia ? { dia: null } : {});
  Banco.item(it);
  if (perdeODia) brinde("Saiu de hoje, e o dia marcado foi tirado.", () => {
    const x = acharItem(id);
    if (x && !x.hoje && !x.dia) { Object.assign(x, antes); Banco.item(x); }
  });
}
function porEmHoje(it) { if (!ehDeHoje(it)) it.hoje = diaISO(); }
function alternarSapo(id) {
  const it = acharItem(id); if (!it) return;
  for (const o of PV.itens.values()) if (o.sapo && o.id !== it.id) { o.sapo = false; Banco.item(o); }
  it.sapo = !it.sapo;
  if (it.sapo) porEmHoje(it);
  Banco.item(it);
}
/* Uma vez por dia: o que foi concluido ate ontem vai para o arquivo. O passo concluido fica no plano. */
function guardarConcluidas() {
  const corte = inicioDoDia();
  for (const i of [...PV.itens.values()]) if (i.feitoEm && i.feitoEm < corte && ATIVAS.includes(i.lista) && i.lista !== "referencia") {
    Object.assign(i, { lista: "feito", hoje: null, dia: null, sapo: false });
    Banco.item(i);
  }
}
async function salvarItem(id) {
  const it = acharItem(id);
  if (!it || !folhaAtual || !folhaAtual.E) return;
  const E = folhaAtual.E, antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null };
  const lista = valor("#e-lista"), hoje = marcado("#e-hoje"), sapo = marcado("#e-sapo"), quando = valor("#e-quando"), dia = valor("#e-dia");
  let aviso = "";
  Object.assign(it, { titulo: valor("#e-titulo").trim() || it.titulo, nota: valor("#e-nota").trim(), contexto: valor("#e-ctx"),
    urgente: marcado("#e-urg"), importante: marcado("#e-imp"),
    minutos: Number(valor("#e-min")) || null, quem: valor("#e-quem").trim(), fotos: E.fotos.slice() });
  if (lista !== E.lista) it.lista = lista;
  if (E.lista !== "passo") {  // a Ficha do passo nao tem datas
    if (sapo !== E.sapo) it.sapo = sapo;
    if (hoje !== E.hoje) it.hoje = hoje ? diaISO() : null;
    if (it.sapo && !it.hoje) it.hoje = diaISO();
    if (dia !== E.dia) it.dia = dia || null;
    if (quando.slice(0, 16) !== E.quando) it.quando = quando || null;
    if (E.alarme !== E.alarmeAoAbrir) it.alarme = E.alarme;
  }
  if (E.lista !== "origem") {  // o item guardado nao troca de plano: quem manda nele e o plano que nasceu dele
    const plano = valor("#e-plano") || null, escala = valor("#e-escala") || null, p = PV.planos.get(plano);
    if (plano !== E.plano || escala !== E.escala) Object.assign(it, { plano, escala: p ? escalaValida(p, escala) : null });
  }
  if (antes.lista === "origem" && it.lista !== "origem") delete it.antes;  // ele devolveu para uma lista
  if (it.lista === "passo" && !it.plano) { it.lista = "proximas"; aviso = "Sem plano, o passo virou próxima ação."; }
  if (it.lista === "passo") {  // passo nunca tem data, nem a que estava numa Ficha velha
    if (antes.lista !== "passo") aviso = "Voltou a ser passo do plano, sem datas.";
    voltarAPasso(it);
  }
  if (it.lista !== antes.lista || it.plano !== antes.plano || it.escala !== antes.escala) delete it.depois;
  if (it.sapo) for (const o of PV.itens.values()) if (o.id !== it.id && o.sapo && !o.feitoEm) { o.sapo = false; Banco.item(o); }
  if (it.quando && !it.agenda && Cap.mcp && marcado("#e-agenda")) { try { it.agenda = await criarNaAgenda(it); } catch (e) { aviso = mensagemDaAgenda(e); } }
  Banco.item(it); PV.arquivo = PV.arquivo.filter(i => i.id !== it.id || !ATIVAS.includes(it.lista));
  fecharFolha();
  if (aviso) brinde(aviso);
}

/* ---------- triagem da caixa de entrada ---------- */
function abrirTriagem(idInicial) {
  const Tr = { feitos: 0, passo: "raiz", ctx: "", atual: idInicial || null };
  const proximo = () => { const fila = abertos("entrada").reverse(); return (Tr.atual && fila.find(i => i.id === Tr.atual)) || fila[0] || null; };
  const esc2 = (ico, titulo, sub, acao, extra) => `<button class="escolha" data-acao="tri" data-o="${acao}"${extra || ""}>${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  abrirFolha({
    Tr,
    desenhar() {
      const it = proximo(), resta = abertos("entrada").length;
      if (!it) return cabecalho("Triagem") + `<div class="vazio"><b>Pista livre</b>${Tr.feitos ? `Você decidiu ${plural(Tr.feitos, "item", "itens")}. ` : ""}A caixa de entrada está vazia.</div><div class="rodape"><button class="bt forte" data-acao="fechar-folha">Fechar</button></div>`;
      Tr.atual = it.id;
      const topo = cabecalho("Triagem", "triagem") + `<div class="rotulo mono">falta${resta === 1 ? "" : "m"} ${resta}</div>
        <input type="text" id="t-titulo" value="${esc(it.titulo)}" aria-label="Texto do item">${it.nota ? `<p class="sub">${esc(it.nota)}</p>` : ""}${blocoLinks(it)}${blocoFotos(it.fotos || [], "nada")}`;
      if (Tr.passo === "dois") return topo + `<div class="rotulo">Faça agora. O relógio está contando.</div><div class="relogio" id="t-relogio">2:00</div>
        <div class="rodape"><button class="bt" data-acao="tri" data-o="nao-deu">Não deu: vira próxima ação</button><button class="bt forte" data-acao="tri" data-o="feito-ja">Feito</button></div>`;
      if (Tr.passo === "aguardando") return topo + `<label class="campo"><span class="rotulo">Esperando de quem?</span><input type="text" id="t-quem" data-foco placeholder="Nome da pessoa ou empresa"></label>
        <div class="rodape"><button class="bt" data-acao="tri" data-o="voltar">Voltar</button><button class="bt forte" data-acao="tri" data-o="aguardando-ok">Confirmar</button></div>`;
      if (Tr.passo === "agendar") return topo + `<label class="campo"><span class="rotulo">Dia e hora</span><input type="datetime-local" id="t-quando" data-foco></label>
        ${caixaTipo("t", Tr.alarme)}
        ${Cap.mcp ? '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="t-agenda" checked style="width:20px;height:20px"> Pôr na Google Agenda</label>' : ""}
        <div class="rodape"><button class="bt" data-acao="tri" data-o="voltar">Voltar</button><button class="bt forte" data-acao="tri" data-o="agendar-ok">Confirmar</button></div>`;
      return topo + `<div class="rotulo">Isto pede uma ação?</div><div class="escolhas">
        ${esc2(ICO.raio, "Faço em 2 minutos", "Então faça já, sem anotar", "dois")}
        ${esc2(ICO.hoje, "É comigo, e é para hoje", "Vai para a lista de hoje", "hoje")}
        ${esc2(ICO.acoes, "É comigo, sem pressa", "Vira próxima ação", "proximas")}
        ${esc2(ICO.pessoa, "Depende de outra pessoa", "Fica em Aguardando", "aguardando")}
        ${esc2(ICO.agenda, "Tem dia e hora", "Vira compromisso", "agendar")}
        ${esc2(ICO.planos, "É um desejo com vários passos", "Vira plano de voo", "plano")}</div>
        <div class="trilho" role="group" aria-label="Onde dá para fazer"><span class="rotulo" style="align-self:center">Onde:</span>${CONTEXTOS.map(([c, n]) => `<button class="pilula" data-acao="tri-ctx" data-c="${c}" aria-pressed="${Tr.ctx === c}">${n}</button>`).join("")}</div>
        <div class="rotulo">Não pede ação</div><div class="linha2"><button class="bt" data-acao="tri" data-o="umdia">Um dia, talvez</button><button class="bt" data-acao="tri" data-o="referencia">Guardar</button></div>
        <div class="rodape" style="justify-content:space-between"><button class="bt perigo" data-acao="tri" data-o="lixo">${ICO.lixo}Jogar fora</button><button class="bt leve" data-acao="tri" data-o="pular">Pular</button></div>`;
    },
  });
}
async function triar(o) {
  const Tr = folhaAtual && folhaAtual.Tr; if (!Tr) return;
  const it = PV.itens.get(Tr.atual); if (!it) return redesenharFolha();
  const titulo = valor("#t-titulo").trim(); if (titulo) it.titulo = titulo;
  const avancar = () => { Tr.feitos++; Tr.passo = "raiz"; Tr.ctx = ""; Tr.atual = null; redesenharFolha(); };
  if (Tr.ctx) it.contexto = Tr.ctx;
  if (o === "voltar") { Tr.passo = "raiz"; return redesenharFolha(); }
  if (o === "pular") { const fila = abertos("entrada").reverse(), k = fila.findIndex(i => i.id === it.id); Tr.atual = (fila[k + 1] || fila[0] || {}).id || null; return redesenharFolha(); }
  if (o === "dois") { Tr.passo = "dois"; iniciarTimer(2, it.titulo, it.id); return redesenharFolha(); }
  if (o === "feito-ja") { pararTimer(); it.lista = "proximas"; it.feitoEm = agora(); Banco.item(it); return avancar(); }
  if (o === "nao-deu") { pararTimer(); it.lista = "proximas"; Banco.item(it); return avancar(); }
  if (o === "agendar") Tr.alarme = Tr.alarmeAoAbrir = alarmeInicial(it);
  if (o === "aguardando" || o === "agendar") { Tr.passo = o; return redesenharFolha(); }
  if (o === "aguardando-ok") { it.lista = "aguardando"; it.quem = valor("#t-quem").trim(); Banco.item(it); return avancar(); }
  if (o === "agendar-ok") {
    const q = valor("#t-quando"); if (!q) return brinde("Escolha o dia e a hora.");
    it.lista = "proximas"; it.quando = q;
    if (Tr.alarme !== Tr.alarmeAoAbrir) it.alarme = Tr.alarme;
    if (Cap.mcp && marcado("#t-agenda")) { try { it.agenda = await criarNaAgenda(it); } catch (e) { brinde(mensagemDaAgenda(e)); } }
    Banco.item(it); return avancar();
  }
  if (o === "plano") { Banco.item(it); return abrirAssistente({ destino: it.titulo, deItem: it.id }); }
  if (o === "hoje") { it.lista = "proximas"; it.hoje = diaISO(); }
  else it.lista = o; // proximas, umdia, referencia, lixo
  Banco.item(it); avancar();
}

/* ---------- assistente: plano de tras para frente ---------- */
function abrirAssistente(inicio) {
  const W = Object.assign({ passo: 1, destino: "", porque: "", data: "", rumo: "", escalas: [], tempestades: [], primeira: "", hoje: true, deItem: null, pensando: false }, inicio);
  const rumos = [...new Set([...PV.planos.values()].map(p => p.rumo).filter(Boolean))];
  const guardar = () => { for (const k of ["destino", "porque", "data", "rumo", "primeira"]) { const el = document.querySelector("#folha #w-" + k); if (el) W[k] = el.value; } };
  abrirFolha({
    W, guardar,
    desenhar() {
      const barra = `<div class="passos" aria-label="Passo ${W.passo} de 4">${[1, 2, 3, 4].map(n => `<i class="${n <= W.passo ? "ok" : ""}"></i>`).join("")}</div>`;
      const nav = (voltar, seguir, rot) => `<div class="rodape" style="justify-content:space-between"><button class="bt" data-acao="${voltar ? "w-voltar" : "fechar-folha"}">${voltar ? "Voltar" : "Cancelar"}</button><button class="bt forte" data-acao="${seguir}">${rot}</button></div>`;
      if (W.passo === 1) return cabecalho("Novo plano de voo", "planos") + barra + `
        <label class="campo"><span class="rotulo">Destino: o que você deseja?</span><input type="text" id="w-destino" data-foco value="${esc(W.destino)}" placeholder="Ex.: loja própria vendendo sozinha"></label>
        <label class="campo"><span class="rotulo">Por que isso importa?</span><input type="text" id="w-porque" value="${esc(W.porque)}" placeholder="O motivo é o combustível"></label>
        <div class="linha2"><label class="campo"><span class="rotulo">Pouso previsto (opcional)</span><input type="date" id="w-data" value="${esc(W.data)}"></label>
          <label class="campo"><span class="rotulo">Rumo ${ajuda("rumo")}</span><input type="text" id="w-rumo" list="w-rumos" value="${esc(W.rumo)}" placeholder="Ex.: Crescer a empresa"><datalist id="w-rumos">${rumos.map(r => `<option value="${esc(r)}">`).join("")}</datalist></label></div>
        ${nav(false, "w-seguir", "Traçar a rota")}`;
      if (W.passo === 2) {
        const alvo = W.escalas[0] || W.destino;
        const cadeia = `<div class="cadeia"><div class="elo destino"><span class="rotulo">Destino</span><span style="overflow-wrap:anywhere">${esc(W.destino)}</span></div>${W.escalas.slice().reverse().map((e, k) => `<div class="seta">↑ logo antes</div><div class="elo"><span style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(e)}</span><button class="bt leve" data-acao="w-tirar" data-k="${W.escalas.length - 1 - k}" aria-label="Tirar esta escala">×</button></div>`).join("")}</div>`;
        return cabecalho("De trás para frente", "tras") + barra + cadeia + `
          <form data-form="w-escala" autocomplete="off" style="display:flex;flex-direction:column;gap:8px"><label class="campo"><span class="rotulo">Para chegar em “${esc(alvo.slice(0, 50))}”, o que precisa estar pronto logo antes?</span><input type="text" name="t" id="w-escala" data-foco placeholder="Um resultado concreto"></label>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="bt" type="submit">Adicionar e voltar mais um passo</button>${Cap.amostra ? `<button type="button" class="bt ceu" data-acao="w-copiloto"${W.pensando ? " disabled" : ""}>${W.pensando ? "Copiloto pensando…" : "Copiloto: sugerir a rota"}</button>` : ""}</div></form>
          <p class="sub">Pare quando chegar em algo que dá para começar hoje.</p>${nav(true, "w-seguir", "Daqui eu já começo")}`;
      }
      if (W.passo === 3) return cabecalho("Tempestades", "tempestades") + barra + `
        <div class="fichas">${W.tempestades.map((s, k) => `<div class="tempestade"><div class="ico">${ICO.nuvem}</div><div class="txt"><b>${esc(s.nome)}</b>${s.planoB ? `<small>Desvio: ${esc(s.planoB)}</small>` : ""}</div><span class="lado" style="display:flex"><button class="bt leve" data-acao="w-tirar-temp" data-k="${k}" aria-label="Tirar">×</button></span></div>`).join("") || vazio("Céu limpo por enquanto", "O que pode dar errado no caminho?")}</div>
        <form data-form="w-temp" autocomplete="off" style="display:flex;flex-direction:column;gap:8px"><input type="text" name="n" id="w-temp-n" placeholder="O que pode atrapalhar?" aria-label="Risco"><input type="text" name="b" id="w-temp-b" placeholder="Se acontecer, eu… (o desvio)" aria-label="Plano B"><div><button class="bt" type="submit">Anotar risco</button></div></form>
        ${nav(true, "w-seguir", W.tempestades.length ? "Seguir" : "Sem riscos, seguir")}`;
      return cabecalho("Decolagem") + barra + `<div class="cadeia"><div class="elo"><span class="rotulo">Hoje</span></div>${W.escalas.map(e => `<div class="seta">↓</div><div class="elo"><span style="overflow-wrap:anywhere">${esc(e)}</span></div>`).join("")}<div class="seta">↓</div><div class="elo destino"><span class="rotulo">Destino</span><span style="overflow-wrap:anywhere">${esc(W.destino)}</span></div></div>
        <label class="campo"><span class="rotulo">Qual é a primeira ação, que dá para fazer já?</span><input type="text" id="w-primeira" data-foco value="${esc(W.primeira)}" placeholder="Um passo físico: ligar, escrever, pesquisar…"></label>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="w-hoje" ${W.hoje ? "checked" : ""} style="width:20px;height:20px"> Pôr essa ação na lista de hoje</label>
        ${nav(true, "w-decolar", "Decolar")}`;
    },
  });
}
function assistente(acao, d, form) {
  const f = folhaAtual, W = f && f.W; if (!W) return;
  f.guardar();
  if (acao === "seguir") {
    if (W.passo === 1 && !W.destino.trim()) return brinde("Diga qual é o destino.");
    if (W.passo === 2 && !W.escalas.length) return brinde("Adicione pelo menos uma escala antes do destino.");
    W.passo++;
  } else if (acao === "voltar") W.passo = Math.max(1, W.passo - 1);
  else if (acao === "escala") { const t = form.t.value.trim(); if (t) W.escalas.unshift(t); }
  else if (acao === "tirar") W.escalas.splice(Number(d.k), 1);
  else if (acao === "temp") { const n = form.n.value.trim(); if (n) W.tempestades.push({ nome: n, planoB: form.b.value.trim() }); }
  else if (acao === "tirar-temp") W.tempestades.splice(Number(d.k), 1);
  else if (acao === "decolar") {
    W.hoje = marcado("#w-hoje");
    const escalas = W.escalas.map(n => ({ id: novoId(), nome: n, feita: false }));
    const p = novoPlano({ destino: W.destino.trim(), porque: W.porque.trim(), data: W.data || null, rumo: W.rumo.trim(), escalas,
      tempestades: W.tempestades.map((s, k) => ({ id: novoId(), nome: s.nome, planoB: s.planoB, escala: (escalas[Math.min(escalas.length - 1, k + 1)] || escalas[0] || {}).id || null, resolvida: false })),
      diario: [{ t: agora(), texto: "Plano traçado de trás para frente." }] });
    Banco.plano(p);
    if (W.primeira.trim()) Banco.item(novoItem({ titulo: W.primeira.trim(), lista: "proximas", plano: p.id, escala: escalas[0] ? escalas[0].id : null, hoje: W.hoje ? diaISO() : null, importante: true }));
    if (W.deItem) Banco.apagarItem(W.deItem);
    T.rota = "planos"; T.planoAberto = p.id; progAnterior.delete(p.id);
    fecharFolha(); return brinde("Decolagem autorizada. Boa viagem.");
  }
  redesenharFolha(acao === "escala" ? "#w-escala" : acao === "temp" ? "#w-temp-n" : undefined);
}
async function pedirCopiloto(destino, porque, existentes) {
  const pedido = `Você é o copiloto de um aplicativo pessoal de planejamento. O usuário quer chegar a este destino (objetivo): "${destino}".` +
    (porque ? ` Motivo: "${porque}".` : "") + (existentes.length ? ` Etapas que ele já definiu, em ordem: ${JSON.stringify(existentes)}.` : "") +
    ` Planeje DE TRÁS PARA FRENTE: parta do destino e pergunte o que precisa estar pronto logo antes, até chegar em algo que dá para começar hoje.` +
    ` Responda SOMENTE com JSON neste formato: {"escalas": ["..."], "tempestades": [{"nome": "...", "planoB": "..."}], "primeira_acao": "..."}.` +
    ` "escalas": de 3 a 6 etapas na ordem em que acontecem (da primeira até a última antes do destino), cada uma um resultado concreto com até 7 palavras, sem repetir as que ele já definiu.` +
    ` "tempestades": 2 ou 3 riscos reais do caminho, cada um com um desvio prático em "planoB". "primeira_acao": uma ação física que cabe em 15 minutos. Português do Brasil.`;
  const r = await Cap.amostra.json(pedido, { modelTier: "default" });
  const txt = v => (typeof v === "string" ? v.trim().slice(0, 120) : "");
  return {
    escalas: (Array.isArray(r && r.escalas) ? r.escalas : []).map(txt).filter(Boolean).slice(0, 6),
    tempestades: (Array.isArray(r && r.tempestades) ? r.tempestades : []).map(s => ({ nome: txt(s && s.nome), planoB: txt(s && s.planoB) })).filter(s => s.nome).slice(0, 3),
    primeira: txt(r && r.primeira_acao),
  };
}
async function copilotoNoAssistente() {
  const W = folhaAtual && folhaAtual.W; if (!W || !Cap.amostra) return;
  folhaAtual.guardar(); W.pensando = true; redesenharFolha();
  try {
    const s = await pedirCopiloto(W.destino, W.porque, W.escalas);
    if (!folhaAtual || folhaAtual.W !== W) return;
    W.escalas = s.escalas.concat(W.escalas); if (!W.tempestades.length) W.tempestades = s.tempestades; if (!W.primeira) W.primeira = s.primeira;
    brinde("O copiloto sugeriu a rota. Tire o que não fizer sentido.");
  } catch (e) { brinde(e && e.code === "rate_limited" ? "O copiloto está ocupado. Tente daqui a pouco." : "O copiloto não respondeu. Siga na mão."); }
  W.pensando = false; if (folhaAtual && folhaAtual.W === W) redesenharFolha();
}
function abrirCopiloto(p) {
  const S = { estado: "pensando", sug: null, marca: {} };
  abrirFolha({
    S,
    desenhar() {
      if (S.estado === "pensando") return cabecalho("Copiloto", "copiloto") + '<div class="vazio"><b>Calculando a rota</b>O copiloto está pensando no seu destino…</div>';
      if (S.estado === "erro") return cabecalho("Copiloto", "copiloto") + '<div class="aviso">O copiloto não respondeu agora. Tente de novo em instantes.</div><div class="rodape"><button class="bt" data-acao="fechar-folha">Fechar</button></div>';
      const linha = (k, texto, sub) => `<label class="escolha" style="grid-template-columns:28px minmax(0,1fr)"><input type="checkbox" data-marca="${k}" ${S.marca[k] ? "checked" : ""} style="width:22px;height:22px"><span><b style="text-transform:none;letter-spacing:0;font-family:var(--texto)">${esc(texto)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></label>`;
      return cabecalho("Copiloto", "copiloto") + `<div class="rotulo">Escalas sugeridas</div><div class="escolhas">${S.sug.escalas.map((e, k) => linha("e" + k, e)).join("") || '<span class="apagado">Nenhuma sugestão nova.</span>'}</div>
        <div class="rotulo">Tempestades possíveis</div><div class="escolhas">${S.sug.tempestades.map((s, k) => linha("t" + k, s.nome, s.planoB ? "Desvio: " + s.planoB : "")).join("") || '<span class="apagado">Nenhuma.</span>'}</div>
        <div class="rodape"><button class="bt" data-acao="fechar-folha">Descartar</button><button class="bt forte" data-acao="copiloto-aceitar">Adicionar as marcadas</button></div>`;
    },
  });
  pedirCopiloto(p.destino, p.porque, p.escalas.map(e => e.nome)).then(s => {
    S.sug = s; S.estado = "pronto"; s.escalas.forEach((_, k) => { S.marca["e" + k] = true; }); s.tempestades.forEach((_, k) => { S.marca["t" + k] = true; });
  }).catch(() => { S.estado = "erro"; }).then(() => { if (folhaAtual && folhaAtual.S === S) redesenharFolha(); });
}

/* ---------- timer ---------- */
let somCtx = null;
function iniciarTimer(min, titulo, item) {
  try { somCtx = somCtx || new (window.AudioContext || window.webkitAudioContext)(); if (somCtx.state === "suspended") somCtx.resume(); } catch (e) { somCtx = null; }
  Banco.cfg({ timer: { fim: agora() + min * 60000, minutos: min, titulo: titulo || "", item: item || null } });
}
function pararTimer() { if (PV.cfg.timer) Banco.cfg({ timer: null }); }
function apitar() {
  if (!somCtx) return;
  try { [0, 0.35, 0.7].forEach(t => { const o = somCtx.createOscillator(), g = somCtx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(somCtx.destination);
    g.gain.setValueAtTime(0.0001, somCtx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.25, somCtx.currentTime + t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, somCtx.currentTime + t + 0.28);
    o.start(somCtx.currentTime + t); o.stop(somCtx.currentTime + t + 0.3); }); } catch (e) { /* sem som */ }
}
function atualizarCronometro() {
  const t = PV.cfg.timer; if (!t || !t.fim) return;
  const resta = Math.max(0, t.fim - agora()), txt = `${Math.floor(resta / 60000)}:${dois(Math.floor(resta / 1000) % 60)}`;
  for (const id of ["cronometro-t", "t-relogio"]) { const el = document.getElementById(id); if (el) el.textContent = txt; }
  if (resta <= 0) { apitar(); const titulo = t.titulo; pararTimer(); brinde(titulo ? `Tempo! “${String(titulo).slice(0, 40)}”` : "Tempo!"); avisarNoSistema(titulo ? "Tempo! " + titulo : "Tempo do timer acabou."); }
}

/* ---------- torre: o que faco agora ---------- */
function abrirTorre() {
  const S = { min: 0, k: 0 };
  const candidatos = () => {
    const pts = i => (i.sapo ? 100 : 0) + (ehDeHoje(i) ? 50 : 0) + (i.urgente && i.importante ? 40 : 0) + (i.importante ? 20 : 0) + (i.urgente ? 15 : 0) + (i.plano ? 5 : 0) + (i.quando && String(i.quando).slice(0, 10) <= diaISO() ? 60 : 0);
    return abertos("proximas").filter(i => !S.min || !i.minutos || i.minutos <= S.min).sort((a, b) => pts(b) - pts(a) || a.criado - b.criado);
  };
  abrirFolha({
    S,
    desenhar() {
      const tempos = `<div class="rotulo">Quanto tempo você tem?</div><div class="trilho">${[[5, "5 min"], [15, "15 min"], [30, "30 min"], [60, "1 hora"], [0, "Sem limite"]].map(([m, n]) => `<button class="pilula" data-acao="torre-min" data-min="${m}" aria-pressed="${S.min === m}">${n}</button>`).join("")}</div>`;
      const lista = candidatos(), it = lista[S.k % Math.max(1, lista.length)];
      if (!it) return cabecalho("Torre de controle", "torre") + tempos + vazio("Nenhuma missão", "Não há próxima ação que caiba nesse tempo. Faça a triagem da caixa de entrada ou aumente o tempo.");
      return cabecalho("Torre de controle", "torre") + tempos + `<div class="rotulo">Sua missão agora</div>${ficha(it, "simples")}
        <div class="rodape" style="justify-content:space-between"><button class="bt" data-acao="torre-outra"${lista.length < 2 ? " disabled" : ""}>Outra</button><button class="bt forte" data-acao="torre-ir" data-id="${it.id}">${ICO.relogio}Começar com timer</button></div>`;
    },
  });
}

/* ---------- montar o dia 1-3-5 ---------- */
function abrirDia135() {
  const tam = i => (i.minutos >= 60 || (!i.minutos && i.importante && i.urgente) ? "g" : i.minutos && i.minutos <= 15 ? "p" : "m");
  abrirFolha({
    desenhar() {
      const prox = abertos("proximas"), hoje = prox.filter(ehDeHoje), n = t => hoje.filter(i => tam(i) === t).length;
      const grupo = (t, nome, teto) => { const l = prox.filter(i => tam(i) === t); return `<div class="rotulo">${nome} · <span class="mono">${n(t)}/${teto}</span></div><div class="fichas">${l.map(i => `<div class="ficha${i.sapo ? " sapo" : ""}"><button class="caixa" data-acao="dia-alternar" data-id="${i.id}" aria-label="Pôr ou tirar de hoje" aria-pressed="${ehDeHoje(i)}" style="color:${ehDeHoje(i) ? "var(--magenta)" : "var(--tinta-2)"}">${ICO.estrela}</button><button class="corpo" data-acao="dia-alternar" data-id="${i.id}"><span class="titulo">${esc(i.titulo)}</span><span class="meta">${etiquetas(i)}</span></button><span class="lado"><button data-acao="dia-sapo" data-id="${i.id}" aria-pressed="${!!i.sapo}" title="Sapo do dia" style="width:58px;font:600 .7rem var(--mono)">SAPO</button></span></div>`).join("") || '<span class="apagado" style="font-size:.9rem">Nenhuma deste tamanho.</span>'}</div>`; };
      return cabecalho("Montar o dia", "dia135") + `<p class="sub">Toque na estrela para escolher. O tamanho vem dos minutos estimados de cada ação.</p>
        ${grupo("g", "1 grande (1 hora ou mais)", 1)}${grupo("m", "3 médias", 3)}${grupo("p", "5 pequenas (até 15 min)", 5)}
        <div class="rodape">${ajuda("sapo")}<button class="bt forte" data-acao="fechar-folha">Pronto</button></div>`;
    },
  });
}

/* ---------- revisao semanal ---------- */
function abrirRevisao() {
  abrirFolha({
    desenhar() {
      const semAcao = planosVivos().filter(p => !acoesDoPlano(p.id).some(a => !a.feitoEm)).length;
      const passo = (n, titulo, sub, botao) => `<div class="escolha" style="grid-template-columns:34px minmax(0,1fr) auto"><span class="mono" style="font-size:1.2rem;color:var(--ceu)">${n}</span><span><b>${titulo}</b><small>${sub}</small></span>${botao}</div>`;
      const ir = (rota, sub, rot, acao) => `<button class="bt" ${acao ? `data-acao="${acao}"` : `data-ir="${rota}" data-sub="${sub || ""}" data-fecha="1"`}>${rot}</button>`;
      return cabecalho("Revisão semanal", "revisao") + `<div class="escolhas">
        ${passo(1, "Esvaziar a caixa de entrada", plural(abertos("entrada").length, "item esperando", "itens esperando"), ir("", "", "Triar", "triar"))}
        ${passo(2, "Repassar as próximas ações", `${plural(abertos("proximas").length, "ação", "ações")}: alguma já foi feita ou perdeu o sentido?`, ir("acoes", "proximas", "Ver"))}
        ${passo(3, "Cobrar o que está aguardando", plural(abertos("aguardando").length, "pendência com outra pessoa", "pendências com outras pessoas"), ir("acoes", "aguardando", "Ver"))}
        ${passo(4, "Olhar cada plano em voo", semAcao ? `${plural(semAcao, "plano está", "planos estão")} sem próxima ação: avião parado no ar` : "Todos os planos têm próxima ação", ir("planos", "", "Ver"))}
        ${passo(5, "Passear pelo Um dia", `${plural(abertos("umdia").length, "ideia guardada", "ideias guardadas")}: alguma amadureceu?`, ir("acoes", "umdia", "Ver"))}</div>
        <div class="rodape"><button class="bt forte" data-acao="revisao-ok">Revisão concluída</button></div>`;
    },
  });
}

/* ---------- pequenas folhas ---------- */
function confirmar(texto, rotulo, fn) {
  abrirFolha({ fn, desenhar: () => cabecalho("Confirmar") + `<p>${esc(texto)}</p><div class="rodape"><button class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" data-acao="confirmar-ok">${esc(rotulo)}</button></div>` });
}
function abrirTempestade(p) {
  abrirFolha({ desenhar: () => cabecalho("Anotar um risco", "tempestades") + `
    <label class="campo"><span class="rotulo">O que pode atrapalhar?</span><input type="text" id="s-nome" data-foco></label>
    <label class="campo"><span class="rotulo">Antes de qual escala?</span><select id="s-escala">${p.escalas.map(e => `<option value="${e.id}">${esc(e.nome.slice(0, 50))}</option>`).join("") || '<option value="">(plano sem escalas)</option>'}</select></label>
    <label class="campo"><span class="rotulo">O desvio: se acontecer, eu…</span><input type="text" id="s-b"></label>
    <div class="rodape"><button class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" data-acao="tempestade-salvar">Anotar</button></div>` });
}
function abrirEdicaoDoPlano(p) {
  abrirFolha({ desenhar: () => cabecalho("Editar plano") + `
    <label class="campo"><span class="rotulo">Destino</span><input type="text" id="p-destino" value="${esc(p.destino)}"></label>
    <label class="campo"><span class="rotulo">Por que importa</span><input type="text" id="p-porque" value="${esc(p.porque || "")}"></label>
    <div class="linha2"><label class="campo"><span class="rotulo">Pouso previsto</span><input type="date" id="p-data" value="${esc(p.data || "")}"></label>
      <label class="campo"><span class="rotulo">Rumo ${ajuda("rumo")}</span><input type="text" id="p-rumo" value="${esc(p.rumo || "")}"></label></div>
    <div class="rodape"><button class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" data-acao="plano-salvar">Salvar</button></div>` });
}
