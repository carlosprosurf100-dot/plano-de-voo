"use strict";
/* O Hangar: tudo o que esta aberto, por rota e subcategoria. Cada rota mostra os destinos finais (com a
   arvore dos voos que chegam neles), os voos sem destino final e as tarefas soltas, por subcategoria.
   A folha da rota edita nome, peso e subcategorias; so escreve o cfg, nunca um item. */

const PESOS_DA_ROTA = [[1, "Baixo"], [2, "Normal"], [3, "Alto"]];
const LISTAS_DO_HANGAR = ["entrada", "proximas", "aguardando", "umdia"];
const recolhido = k => T.hangarFechado.has(k);

/* Os planos que chegam em p, em todos os niveis (a arvore que o mapa de rumos desenhava). */
function ramoDoVoo(p, caminho) {
  const filhos = escalaId => planosQueChegam(p.id, escalaId).filter(q => q.estado !== "rascunho" && !caminho.includes(q.id)).map(q => ramoDoVoo(q, [...caminho, q.id])).join("");
  const escalas = p.escalas.map(e => {
    const acoes = acoesDoPlano(p.id, e.id), ab = acoes.filter(a => !a.feitoEm).length, dentro = filhos(e.id);
    return `<li><span class="no">${e.feita ? "✓ " : ""}${esc(e.nome)} <span class="etq">${ab ? plural(ab, "aberto", "abertos") : acoes.length ? "tudo feito" : "sem passos"}</span></span>${dentro ? `<ul>${dentro}</ul>` : ""}</li>`;
  }).join("");
  return `<li><button class="no plano" data-acao="abrir-plano" data-id="${esc(p.id)}">${ICO.planos.replace("<svg", '<svg width="16" height="16"')}${esc(p.destino)}${p.estado === "pousou" ? ' <span class="etq ver">pousou</span>' : ""}</button>
    <ul>${escalas + filhos(null) || '<li><span class="no apagado">sem escalas</span></li>'}</ul></li>`;
}
/* Passos e tarefas abertos do plano e de tudo o que chega nele. */
function abertosDoVoo(p, caminho = [p.id]) {
  return acoesDoPlano(p.id).filter(a => !a.feitoEm).length
    + planosQueChegam(p.id).filter(q => q.estado !== "rascunho" && !caminho.includes(q.id)).reduce((s, q) => s + abertosDoVoo(q, [...caminho, q.id]), 0);
}
const arvoreDe = planos => `<div class="arvore"><ul>${planos.map(p => ramoDoVoo(p, [p.id])).join("")}</ul></div>`;

/* Um no que recolhe: titulo, contagem e o corpo. `extra` fica ao lado (o botao de editar a rota). */
function noDoHangar(k, titulo, n, corpo, classe, extra) {
  const aberto = !recolhido(k);
  return `<section class="no-hangar ${classe}"><header><button class="recolher" data-acao="hangar-recolher" data-k="${esc(k)}" aria-expanded="${aberto}"><span class="seta">${aberto ? "▾" : "▸"}</span><span class="nome">${titulo}</span><span class="etq">${plural(n, "aberto", "abertos")}</span></button>${extra || ""}</header>${aberto ? `<div class="corpo-hangar">${corpo}</div>` : ""}</section>`;
}
function blocoDaRota(r) {
  const id = r ? r.id : "", chave = "r:" + (id || "sem");
  const dela = p => (rotaDoPlano(p) || "") === id;
  const principais = planosPrincipais().filter(dela);
  const finais = principais.filter(p => p.final), semFinal = principais.filter(p => !p.final);
  const soltos = LISTAS_DO_HANGAR.flatMap(abertos).filter(i => !i.plano && (rotaDoItem(i) || "") === id);
  const grupos = [...(r ? r.subs : []).map(s => [s, soltos.filter(i => { const x = subDoItem(i); return x && x.id === s.id; })]), [null, soltos.filter(i => !subDoItem(i))]];
  const secoes = [
    finais.length ? noDoHangar(chave + ":finais", "Destinos finais", finais.reduce((s, p) => s + abertosDoVoo(p), 0), arvoreDe(finais), "nivel2") : "",
    semFinal.length ? noDoHangar(chave + ":voos", "Voos sem destino final", semFinal.reduce((s, p) => s + abertosDoVoo(p), 0), arvoreDe(semFinal), "nivel2") : "",
    ...grupos.filter(([s, l]) => s || l.length).map(([s, l]) => noDoHangar(chave + ":" + (s ? "s:" + s.id : "nsub"), s ? esc(s.nome) : "Sem subcategoria", l.length, l.length ? fichas(l) : '<p class="sub">Nenhuma tarefa solta aqui.</p>', "nivel2")),
  ].join("");
  const n = [...finais, ...semFinal].reduce((s, p) => s + abertosDoVoo(p), 0) + soltos.length;
  const editar = r ? `<button class="bt" data-acao="hangar-rota" data-id="${esc(r.id)}" aria-label="Editar a rota ${esc(r.nome)}">Editar</button>` : "";
  return noDoHangar(chave, r ? esc(r.nome) : "Sem rota", n, secoes || '<p class="sub">Nada aqui ainda.</p>', "nivel1", editar);
}
function telaHangar() {
  return `<div class="rodape"><button class="bt" data-acao="grade-abrir">Grade de slots</button>
    <button class="bt" data-acao="locais-abrir">Locais</button></div>
    <form class="linha2 nova-rota" data-form="hangar-nova-rota"><input type="text" name="n" id="hg-nova" placeholder="Nome da nova rota" aria-label="Nome da nova rota"><button class="bt forte" type="submit">+ Nova rota</button></form>
    <div class="hangar">${rotas().map(blocoDaRota).join("")}${blocoDaRota(null)}</div>`;
}

/* ---------- a grade de slots ---------- */
const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const TIPOS_DE_BLOCO = [["rotina", "Rotina"], ["agenda", "Agenda"], ["tarefas", "Tarefas"]];
/* Uma data qualquer (dos proximos 7 dias) que cai no dia da semana `dow`: e por ela que gradeNormalDoDia acha o dia. */
function dataDoDiaDaSemana(dow) {
  const h = new Date(agora());
  for (let k = 0; k < 7; k++) { const d = new Date(h.getFullYear(), h.getMonth(), h.getDate() + k); if (d.getDay() === dow) return diaISO(d); }
  return diaISO(h);
}
/* Bloco na forma de gravar, e a lista por hora de inicio: e o que se compara para saber se o dia mudou. */
const blocoLimpo = b => ({ inicio: b.inicio, fim: b.fim, nome: b.nome, tipo: b.tipo, contextos: (b.contextos || []).slice() });
const gradeLimpa = lista => lista.map(blocoLimpo).sort((a, b) => minDeHora(a.inicio) - minDeHora(b.inicio));
/* O que vai para o cfg: a lista limpa, e o bloco sem nome ganha o nome do tipo. */
const gradeParaGravar = lista => gradeLimpa(lista).map(b => ({ ...b, nome: b.nome || (TIPOS_DE_BLOCO.find(([v]) => v === b.tipo) || [0, "Bloco"])[1] }));
const copiaPadrao = (G, dia) => new Set([1, 2, 3, 4, 5].filter(d => d !== dia));
const gradeEmEdicao = () => (folhaAtual && folhaAtual.G) || null;

/* A folha edita copias: G.rotina e "normal" ou o id de uma rotina com periodo; G.dias/G.antes sao a Normal, carregada
   dia a dia (a de fabrica e compartilhada); G.rotinas[id] = { nome, de, ate, dias: {0..6}, nova, antes }, com os 7 dias,
   porque a rotina grava inteira; G.ordem e a ordem das pilulas; G.apagar, as marcadas para apagar ao salvar. */
function normalEditada(G, dow) {
  /* a Normal, nunca a rotina que vale na data: gradeDoDia daria a das ferias para a quinta da semana que vem */
  if (!G.dias[dow]) { G.dias[dow] = copia(gradeNormalDoDia(dataDoDiaDaSemana(dow)) || []); G.antes[dow] = JSON.stringify(gradeLimpa(G.dias[dow])); }
  return G.dias[dow];
}
const rotinaEditada = G => (G.rotina !== "normal" && G.rotinas[G.rotina]) || null;
/* Os blocos do dia `dow` na rotina escolhida. */
function blocosDaGradeEditada(G, dow) {
  const R = rotinaEditada(G);
  return R ? R.dias[dow] : normalEditada(G, dow);
}
/* Os dias da rotina escolhida, onde o Copiar escreve. */
const diasEditados = G => (rotinaEditada(G) || G).dias;
/* A rotina com periodo como vai para o cfg["rotina.<id>"]: inteira, os 7 dias. */
const rotinaParaGravar = R => ({ nome: String(R.nome || "").trim(), de: R.de, ate: R.ate,
  dias: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [String(d), gradeParaGravar(R.dias[d] || [])])) });
function rotinaEmEdicao(r) {
  const dias = {};
  for (let d = 0; d < 7; d++) { const l = r.dias[String(d)]; dias[d] = Array.isArray(l) ? copia(l.filter(b => b && typeof b === "object")) : []; }
  const R = { nome: r.nome, de: r.de, ate: r.ate, dias, nova: false, antes: "" };
  R.antes = JSON.stringify(rotinaParaGravar(R));
  return R;
}
const nomeDaRotinaEditada = R => String(R.nome || "").trim() || "Sem nome";
const diaEMes = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7);
function rotuloDaRotina(G, id) {
  const R = G.rotinas[id];
  return esc(nomeDaRotinaEditada(R)) + (periodoValido(R) ? " · " + diaEMes(R.de) + "–" + diaEMes(R.ate) : "") + (G.apagar.has(id) ? " (apagar ao salvar)" : "");
}
/* A fileira Rotina: Normal, cada rotina com o periodo curto e + Nova rotina. */
const fileiraDasRotinas = G => `<div class="campo"><span class="rotulo">Rotina ${ajuda("rotinas")}</span><div class="trilho" role="tablist">
    <button type="button" class="pilula" role="tab" data-acao="grade-rotina" data-r="normal" aria-selected="${G.rotina === "normal"}">Normal</button>${G.ordem.map(id => `<button type="button" class="pilula" role="tab" data-acao="grade-rotina" data-r="${esc(id)}" aria-selected="${G.rotina === id}">${rotuloDaRotina(G, id)}</button>`).join("")}
    <button type="button" class="pilula" data-acao="grade-rotina-nova">+ Nova rotina</button></div></div>`;
/* Nome, De e Ate da rotina escolhida, o aviso de cruzamento e Apagar; marcada, so o aviso e Manter. */
function camposDaRotina(G, R) {
  if (G.apagar.has(G.rotina)) return `<p class="sub">“${esc(nomeDaRotinaEditada(R))}” será apagada quando você tocar em Salvar.</p>
    <div class="rodape"><button type="button" class="bt" data-acao="grade-rotina-manter">Manter</button></div>`;
  const vivas = G.ordem.filter(id => !G.apagar.has(id)).map(id => Object.assign({ id }, G.rotinas[id]));
  const avisos = cruzamentos(Object.assign({ id: G.rotina }, R), vivas)
    .map(c => `<p class="sub aviso-rotina">Cruza com “${esc(nomeDaRotinaEditada(c.outra))}”: no trecho em comum vale “${esc(nomeDaRotinaEditada(c.vence))}”.</p>`).join("");
  return `<label class="campo"><span class="rotulo">Nome</span><input type="text" id="gr-rot-nome" value="${esc(R.nome)}"></label>
    <div class="linha2"><label class="campo"><span class="rotulo">De</span><input type="date" id="gr-rot-de" value="${esc(R.de)}"></label><label class="campo"><span class="rotulo">Até</span><input type="date" id="gr-rot-ate" value="${esc(R.ate)}"></label></div>
    ${avisos}<div class="rodape"><button type="button" class="bt perigo" data-acao="grade-rotina-apagar">Apagar rotina</button></div>`;
}
/* Passa o que esta escrito nos campos para o estado, antes de qualquer redesenho (que apagaria o digitado). */
function lerGrade() {
  const G = gradeEmEdicao(); if (!G) return null;
  const campo = sel => document.querySelector("#folha " + sel);
  blocosDaGradeEditada(G, G.dia).forEach((b, k) => {
    const i = campo("#gr-i-" + k), f = campo("#gr-f-" + k), n = campo("#gr-n-" + k), t = campo("#gr-t-" + k);
    if (i) b.inicio = i.value;
    if (f) b.fim = f.value;
    if (n) b.nome = n.value.trim();
    if (t && TIPOS_DE_BLOCO.some(([v]) => v === t.value)) b.tipo = t.value;
  });
  const R = rotinaEditada(G);
  if (R) {
    const n = campo("#gr-rot-nome"), de = campo("#gr-rot-de"), ate = campo("#gr-rot-ate");
    if (n) R.nome = n.value.trim();
    if (de) R.de = de.value;
    if (ate) R.ate = ate.value;
  }
  const l = campo("#gr-livre"); if (l) G.livre = l.value;
  return G;
}
/* De ou Ate mudou: le a folha e redesenha, para o aviso de cruzamento acompanhar sem esperar outro toque. */
function mudouPeriodoDaRotina() { if (lerGrade()) redesenharFolha(); }
function abrirGrade() {
  const cru = (PV.cfg || {}).livreSemGrade, atual = cru == null || !Number.isFinite(Number(cru)) ? 2 : Number(cru);
  const dia = new Date(agora()).getDay(), salvas = rotinas(), vale = rotinaDoDia(diaDeAgora(agora()));
  const G = { rotina: vale ? vale.id : "normal", rotinas: {}, ordem: salvas.map(r => r.id), apagar: new Set(),
    dia, dias: {}, antes: {}, copiar: copiaPadrao(null, dia), livre: String(atual), livreAntes: atual };
  for (const r of salvas) G.rotinas[r.id] = rotinaEmEdicao(r);
  abrirFolha({
    G,
    desenhar() {
      const R = rotinaEditada(G);
      const livre = `<label class="campo"><span class="rotulo">Horas livres num dia sem grade ${ajuda("livregrade")}</span><input type="number" id="gr-livre" min="0" max="24" step="0.5" inputmode="decimal" value="${esc(G.livre)}"></label>
        <div class="rodape"><button type="button" class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">Salvar</button></div></form>`;
      const topo = cabecalho("Grade de slots", "grade") + `<form data-form="grade-salvar">
        ${fileiraDasRotinas(G)}
        ${R ? camposDaRotina(G, R) : ""}`;
      if (R && G.apagar.has(G.rotina)) return topo + livre;
      const blocos = blocosDaGradeEditada(G, G.dia);
      const linhas = blocos.map((b, k) => `<div class="bloco-grade">
          <div class="linha2"><label class="campo"><span class="rotulo">Início</span><input type="time" id="gr-i-${k}" value="${esc(b.inicio)}"></label><label class="campo"><span class="rotulo">Fim</span><input type="time" id="gr-f-${k}" value="${esc(b.fim)}"></label></div>
          <div class="linha2"><label class="campo"><span class="rotulo">Nome</span><input type="text" id="gr-n-${k}" value="${esc(b.nome)}"></label><label class="campo"><span class="rotulo">Tipo</span><select id="gr-t-${k}">${TIPOS_DE_BLOCO.map(([v, n]) => `<option value="${v}"${v === b.tipo ? " selected" : ""}>${n}</option>`).join("")}</select></label></div>
          ${locais().length ? `<div class="trilho">${locais().map(([c, n]) => `<button type="button" class="pilula" data-acao="grade-ctx" data-k="${k}" data-c="${esc(c)}" aria-pressed="${(b.contextos || []).includes(c)}">${esc(n)}</button>`).join("")}</div>` : ""}
          <div class="rodape"><button type="button" class="bt perigo" data-acao="grade-remover" data-k="${k}">Remover</button></div></div>`).join("");
      return topo + `
        <div class="trilho" role="tablist">${DIAS_CURTOS.map((n, d) => `<button type="button" class="pilula" role="tab" data-acao="grade-dia" data-d="${d}" aria-selected="${d === G.dia}">${n}</button>`).join("")}</div>
        <div class="campo">${linhas || '<p class="sub">Sem grade neste dia. Os dias sem grade usam as horas livres abaixo.</p>'}
          <button type="button" class="bt" data-acao="grade-bloco">+ Bloco</button></div>
        <div class="campo"><span class="rotulo">Copiar para os outros dias</span><div class="trilho">${DIAS_CURTOS.map((n, d) => d === G.dia ? "" : `<button type="button" class="pilula" data-acao="grade-copia-dia" data-d="${d}" aria-pressed="${G.copiar.has(d)}">${n}</button>`).join("")}</div>
          <div class="rodape"><button type="button" class="bt" data-acao="grade-copiar">Copiar</button></div></div>
        ${livre}`;
    },
  });
}
/* Dia por dia da Normal, o que muda de fato: so os dias cuja grade ficou diferente da que estava. */
const diasMudados = G => Object.keys(G.dias).map(Number).filter(d => JSON.stringify(gradeLimpa(G.dias[d])) !== G.antes[d]);
/* As rotinas com periodo que o Salvar grava: as novas e as que mudaram, fora as marcadas para apagar. */
const rotinasMudadas = G => G.ordem.filter(id => !G.apagar.has(id) && (G.rotinas[id].nova || JSON.stringify(rotinaParaGravar(G.rotinas[id])) !== G.rotinas[id].antes));
/* As regras dos blocos de um dia (lista ja limpa): o texto do erro, ou "". */
function erroDosBlocos(lista) {
  if (lista.some(b => !/^\d{2}:\d{2}$/.test(b.inicio) || !/^\d{2}:\d{2}$/.test(b.fim))) return "Preencha o início e o fim de cada bloco.";
  if (lista.some(b => !(minDeHora(b.inicio) < minDeHora(b.fim)))) return "O bloco precisa terminar depois de começar.";
  const k = lista.findIndex((b, j) => j && minDeHora(b.inicio) < minDeHora(lista[j - 1].fim));
  return k > 0 ? `Dois blocos se sobrepõem às ${lista[k].inicio}.` : "";
}
const erroDoPeriodo = R => !String(R.nome || "").trim() ? "Escreva o nome da rotina."
  : !DATA_DA_ROTINA.test(String(R.de)) || !DATA_DA_ROTINA.test(String(R.ate)) ? "Escolha o início e o fim do período."
  : R.de > R.ate ? "O período precisa terminar depois de começar." : "";
/* Leva a folha para a rotina e o dia do erro, e avisa. */
function erroNaGrade(G, rotina, dia, erro) {
  if (rotina !== G.rotina || dia !== G.dia) { G.rotina = rotina; G.dia = dia; G.copiar = copiaPadrao(G, dia); redesenharFolha(); }
  brinde(erro);
  return "folha";
}
/* Grava tudo o que mudou, em todas as rotinas, num Banco.cfg so: grade.<dia> so dos dias mudados da Normal, cada
   rotina nova ou mudada inteira, as marcadas como null, e as horas livres. */
function salvarGrade() {
  const G = lerGrade(); if (!G || toqueRepetido()) return "folha";
  const mudados = diasMudados(G), rots = rotinasMudadas(G);
  for (const d of mudados) { const erro = erroDosBlocos(gradeLimpa(G.dias[d])); if (erro) return erroNaGrade(G, "normal", d, erro); }
  for (const id of rots) {
    const R = G.rotinas[id], erro = erroDoPeriodo(R);
    if (erro) return erroNaGrade(G, id, G.dia, erro);
    for (let d = 0; d < 7; d++) { const e = erroDosBlocos(gradeLimpa(R.dias[d])); if (e) return erroNaGrade(G, id, d, e); }
  }
  const parcial = {};
  for (const d of mudados) parcial["grade." + d] = gradeParaGravar(G.dias[d]);
  for (const id of rots) parcial["rotina." + id] = rotinaParaGravar(G.rotinas[id]);
  for (const id of G.apagar) if (!G.rotinas[id].nova) parcial["rotina." + id] = null;
  const horas = Number(String(G.livre).replace(",", "."));
  if (String(G.livre).trim() === "" || !Number.isFinite(horas) || horas < 0 || horas > 24) { brinde("Use um número de horas entre 0 e 24."); return "folha"; }
  if (horas !== G.livreAntes) parcial.livreSemGrade = horas;
  fecharFolha();
  if (Object.keys(parcial).length) { Banco.cfg(parcial); botoesMudaram(); }
  return "folha";
}
const ACOES_GRADE = {
  "grade-abrir"() { if (!toqueRepetido()) abrirGrade(); },
  "locais-abrir"() { if (!toqueRepetido()) abrirLocais(); },
  "locais-remover"(d) {
    const l = locaisCompletos().find(x => x.id === d.id); if (!l || toqueRepetido()) return;
    const L = lerLocais(), n = tarefasAbertasNoLocal(l.id);
    const quantas = n === 0 ? "Nenhuma tarefa aberta estava nele." : `${n} ${n === 1 ? "tarefa aberta estava nele e passa" : "tarefas abertas estavam nele e passam"} a valer como “Qualquer lugar”.`;
    confirmar(`Remover o local “${l.nome}”? ${quantas}`, "Remover",
      () => { Banco.cfg({ ["local." + l.id]: null }); botoesMudaram(); abrirLocais(L); }, () => abrirLocais(L));
  },
  "locais-novo"() {
    if (toqueRepetido()) return;
    const nome = valor("#hl-novo").trim();
    if (!nome) return brinde("Escreva o nome do local.");
    const mudados = nomesDosLocaisMudados(); if (!mudados) return;
    Banco.cfg(Object.assign(mudados, localNovoParaGravar(nome)));
    botoesMudaram(); abrirLocais();
  },
  "grade-dia"(d) { const G = lerGrade(); if (!G) return; G.dia = Number(d.d); G.copiar = copiaPadrao(G, G.dia); redesenharFolha(); },
  /* trocar de rotina fica no mesmo dia da semana */
  "grade-rotina"(d) {
    const G = lerGrade(); if (!G || (d.r !== "normal" && !G.rotinas[d.r])) return;
    G.rotina = d.r; G.copiar = copiaPadrao(G, G.dia); redesenharFolha();
  },
  /* + Nova rotina, Apagar rotina e Manter mudam as linhas de lugar: o segundo toque de um toque duplo nao conta */
  "grade-rotina-nova"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    const id = novoId(), dias = {};
    for (let d = 0; d < 7; d++) dias[d] = gradeLimpa(normalEditada(G, d));  // copia do que a Normal tem na folha agora
    G.rotinas[id] = { nome: "", de: "", ate: "", dias, nova: true, antes: "" };
    G.ordem.push(id); G.rotina = id; G.copiar = copiaPadrao(G, G.dia);
    redesenharFolha("#gr-rot-nome");
    botoesMudaram();
  },
  "grade-rotina-apagar"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G || !rotinaEditada(G)) return;
    G.apagar.add(G.rotina);
    redesenharFolha();
    botoesMudaram();
  },
  "grade-rotina-manter"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G || !rotinaEditada(G)) return;
    G.apagar.delete(G.rotina);
    redesenharFolha();
    botoesMudaram();
  },
  /* + Bloco e Remover mudam as linhas de lugar: o segundo toque de um toque duplo nao conta */
  "grade-bloco"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    const b = blocosDaGradeEditada(G, G.dia), fimDoUltimo = b.length ? b.map(x => minDeHora(x.fim)).reduce((a, c) => Math.max(a, Number.isFinite(c) ? c : 0), 0) : 9 * 60;
    const hh = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"), ini = Math.min(fimDoUltimo, 23 * 60);
    b.push({ inicio: hh(ini), fim: hh(Math.min(ini + 60, 24 * 60 - 1)), nome: "Tarefas", tipo: "tarefas", contextos: [] });
    redesenharFolha();
    botoesMudaram();
  },
  "grade-remover"(d) {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    blocosDaGradeEditada(G, G.dia).splice(Number(d.k), 1);
    redesenharFolha();
    botoesMudaram();
  },
  "grade-ctx"(d) {
    const G = lerGrade(), b = G && blocosDaGradeEditada(G, G.dia)[Number(d.k)]; if (!b) return;
    b.contextos = b.contextos.includes(d.c) ? b.contextos.filter(c => c !== d.c) : [...b.contextos, d.c];
    redesenharFolha();
  },
  "grade-copia-dia"(d) { const G = lerGrade(); if (!G) return; const n = Number(d.d); if (G.copiar.has(n)) G.copiar.delete(n); else G.copiar.add(n); redesenharFolha(); },
  "grade-copiar"() {
    const G = lerGrade(); if (!G) return;
    const para = [...G.copiar].filter(d => d !== G.dia).sort();
    if (!para.length) return brinde("Escolha os dias que vão receber esta grade.");
    const origem = gradeLimpa(blocosDaGradeEditada(G, G.dia));
    for (const d of para) { blocosDaGradeEditada(G, d); diasEditados(G)[d] = copia(origem); }
    brinde("Copiado para " + para.map(d => DIAS_CURTOS[d]).join(", ") + ". Toque em Salvar para guardar.");
    redesenharFolha();
  },
};

/* ---------- o congestionamento ---------- */
/* A folha se refaz depois de cada saida: o item sai da lista, a conta muda e, se fechou, a pista esta livre. */
function refazerCongestionamento() {
  botoesMudaram();
  if (!congestionamento(agora())) { fecharFolha(); brinde("Pista livre."); return; }
  desenhar(); redesenharFolha();
}
function abrirCongestionamento() {
  const K = { id: null, modo: null };
  abrirFolha({
    K,
    desenhar() {
      const c = congestionamento(agora());
      if (!c) return cabecalho("Congestionamento", "congestionamento") + vazio("Pista livre", "Os prazos voltaram a caber no tempo livre.");
      const painel = i => {
        if (K.id !== i.id) return "";
        if (K.modo === "adiar") return `<div class="linha2"><input type="date" id="cg-data" value="${esc(diaDoPrazo(i))}" aria-label="Novo prazo"><button type="button" class="bt forte" data-acao="congest-adiar" data-id="${esc(i.id)}">Salvar</button></div>`;
        if (K.modo === "delegar") return `<div class="linha2"><input type="text" id="cg-quem" placeholder="De quem?" aria-label="De quem?" data-foco><button type="button" class="bt forte" data-acao="congest-delegar" data-id="${esc(i.id)}">Delegar</button></div>`;
        if (K.modo === "desistir") return `<div class="linha2"><button type="button" class="bt" data-acao="congest-um-dia" data-id="${esc(i.id)}">Um dia</button><button type="button" class="bt perigo" data-acao="congest-lixo" data-id="${esc(i.id)}">Lixo</button></div>`;
        return "";
      };
      const botao = (i, modo, nome) => `<button type="button" class="bt${K.id === i.id && K.modo === modo ? " forte" : ""}" data-acao="congest-painel" data-id="${esc(i.id)}" data-modo="${modo}" aria-pressed="${K.id === i.id && K.modo === modo}">${nome}</button>`;
      return cabecalho("Congestionamento", "congestionamento") + `<p class="sub">${esc(textoDoCongestionamento(c))}</p>
        <div class="fichas">${c.itens.map(i => `<div class="cong-item"><span class="titulo">${esc(i.titulo)}</span><span class="meta">${i.minutos ? fmtHoras(i.minutos) : "sem estimativa"} · prazo ${esc(nomeDoDia(diaDoPrazo(i)))}</span>
          <span class="trilho">${botao(i, "adiar", "Adiar o prazo")}${botao(i, "delegar", "Delegar")}${botao(i, "desistir", "Desistir")}</span>${painel(i)}</div>`).join("")}</div>`;
    },
  });
}
/* A folha e velha: a tarefa pode ter sido concluida ou apagada em outro aparelho. Devolve a tarefa, se
   ainda estiver aberta; senao avisa, refaz a folha e devolve null. */
function itemAbertoDaFolha(id) {
  const it = acharItem(id);
  if (it && !it.feitoEm && ATIVAS.includes(it.lista)) return it;
  refazerCongestionamento();
  brinde(it && it.feitoEm ? "Essa tarefa já foi concluída." : "Essa tarefa não existe mais.");
  return null;
}
/* Escreve uma copia nova do item, so com o que mudou. */
function mexerNoItemDaFolha(id, mudou) {
  if (toqueRepetido()) return false;
  const it = itemAbertoDaFolha(id); if (!it) return false;
  Banco.item(Object.assign(copia(it), mudou));
  return true;
}
const ACOES_CONGESTIONAMENTO = {
  congestionamento() { if (!toqueRepetido()) abrirCongestionamento(); },
  "congest-painel"(d) {
    const K = folhaAtual && folhaAtual.K; if (!K) return;
    if (K.id === d.id && K.modo === d.modo) K.id = K.modo = null; else { K.id = d.id; K.modo = d.modo; }
    redesenharFolha();
  },
  "congest-adiar"(d) {
    const dia = valor("#cg-data");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return brinde("Escolha a nova data do prazo.");
    const it = acharItem(d.id), hora = it && String(it.prazo || "").length > 10 ? String(it.prazo).slice(10) : "";
    if (mexerNoItemDaFolha(d.id, { prazo: dia + hora })) refazerCongestionamento();
  },
  "congest-delegar"(d) {
    const quem = valor("#cg-quem").trim();
    if (!quem) return brinde("Escreva de quem você espera.");
    if (mexerNoItemDaFolha(d.id, { lista: "aguardando", quem })) refazerCongestionamento();
  },
  "congest-um-dia"(d) { if (mexerNoItemDaFolha(d.id, { lista: "umdia" })) refazerCongestionamento(); },
  "congest-lixo"(d) { if (!toqueRepetido() && itemAbertoDaFolha(d.id)) { mandarParaOLixo(d.id); refazerCongestionamento(); } },
};

/* ---------- a folha da rota ---------- */
function abrirRotaDoHangar(id) {
  const r0 = rotaPorId(id);
  if (!r0) return;
  abrirFolha({
    R: { id },
    desenhar() {
      const r = rotaPorId(id) || r0;
      return cabecalho("Rota", "rotahangar") + `<form data-form="hangar-rota-salvar">
        <label class="campo"><span class="rotulo">Nome</span><input type="text" id="hr-nome" value="${esc(r.nome)}"></label>
        <label class="campo"><span class="rotulo">Peso ${ajuda("peso")}</span><select id="hr-peso">${PESOS_DA_ROTA.map(([v, n]) => `<option value="${v}"${v === r.peso ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <div class="campo"><span class="rotulo">Subcategorias ${ajuda("sub")}</span>${r.subs.length ? r.subs.map(s => `<div class="linha2"><input type="text" id="hr-sub-${esc(s.id)}" value="${esc(s.nome)}" aria-label="Nome da subcategoria"><button type="button" class="bt perigo" data-acao="hangar-sub-apagar" data-id="${esc(r.id)}" data-sub="${esc(s.id)}">Apagar</button></div>`).join("") : '<p class="sub">Nenhuma ainda.</p>'}
          <div class="linha2"><input type="text" id="hr-nova-sub" placeholder="Nova subcategoria" aria-label="Nome da nova subcategoria"><button type="button" class="bt" data-acao="hangar-sub-nova" data-id="${esc(r.id)}">Criar</button></div></div>
        <div class="rodape"><button type="button" class="bt perigo" data-acao="hangar-rota-apagar" data-id="${esc(r.id)}">Apagar rota</button><button class="bt forte" type="submit">Salvar</button></div></form>`;
    },
  });
}
/* A rota inteira, com a fabrica por baixo: o cfg guarda o objeto todo de uma chave so. */
const rotaParaGravar = (r, mudou) => Object.assign({ nome: r.nome, peso: r.peso, ordem: r.ordem, subs: r.subs }, mudou);
function salvarRotaDoHangar() {
  const f = folhaAtual, r = f && f.R && rotaPorId(f.R.id);
  if (!r || toqueRepetido()) return "folha";
  const nome = valor("#hr-nome").trim(), peso = Number(valor("#hr-peso")), mudou = {};
  if (!nome) { brinde("Dê um nome à rota."); return "folha"; }
  if (nome !== r.nome) mudou.nome = nome;
  if (peso >= 1 && peso <= 3 && peso !== r.peso) mudou.peso = peso;
  let subsMudou = false;
  const subs = r.subs.map(s => { const n = valor("#hr-sub-" + s.id).trim(); if (n && n !== s.nome) { subsMudou = true; return { id: s.id, nome: n }; } return s; });
  if (subsMudou) mudou.subs = subs;
  fecharFolha();
  if (Object.keys(mudou).length) { Banco.cfg({ ["rota." + r.id]: rotaParaGravar(r, mudou) }); botoesMudaram(); }
  return "folha";
}

/* ---------- a folha dos locais ---------- */
const localParaGravar = (l, nome) => ({ nome, ordem: l.ordem });
/* L guarda o que a folha mostrou ao abrir (antes: id -> nome) e o que foi digitado e ainda nao salvo (digitado, novo):
   Salvar compara com o que estava na tela, nao com o que o banco tem agora (outro aparelho pode ter mexido). */
function abrirLocais(L) {
  L = L || { antes: {}, digitado: {}, novo: "" };
  for (const l of locaisCompletos()) if (!(l.id in L.antes)) L.antes[l.id] = l.nome;
  abrirFolha({
    L,
    desenhar() {
      const ls = locaisCompletos();
      return cabecalho("Locais", "locais") + `<form data-form="locais-salvar">
        <div class="campo"><span class="rotulo">Onde dá para fazer</span>${ls.length ? ls.map(l => `<div class="linha2"><input type="text" id="hl-${esc(l.id)}" value="${esc(l.id in L.digitado ? L.digitado[l.id] : l.nome)}" aria-label="Nome do local"><button type="button" class="bt perigo" data-acao="locais-remover" data-id="${esc(l.id)}">Remover</button></div>`).join("") : '<p class="sub">Nenhum local. Toda tarefa vale como “Qualquer lugar”.</p>'}
          <div class="linha2"><input type="text" id="hl-novo" placeholder="Novo local" aria-label="Novo local" value="${esc(L.novo)}"><button type="button" class="bt" data-acao="locais-novo">+ Adicionar</button></div></div>
        <div class="rodape"><button class="bt forte" type="submit">Salvar</button></div></form>`;
    },
  });
}
/* Passa o digitado para o estado da folha, antes de qualquer redesenho. */
function lerLocais() {
  const L = folhaAtual && folhaAtual.L; if (!L) return null;
  for (const l of locaisCompletos()) { const el = document.querySelector("#folha #hl-" + l.id); if (el) L.digitado[l.id] = el.value; }
  const n = document.querySelector("#folha #hl-novo"); if (n) L.novo = n.value;
  return L;
}
/* Os nomes que mudaram na folha em relacao ao que ela mostrou ao abrir, como { "local.<id>": { nome, ordem } }.
   Linha que a folha nunca mostrou nao conta. Sai null se algum nome ficou vazio (ja avisou). */
function nomesDosLocaisMudados() {
  const L = (folhaAtual && folhaAtual.L) || { antes: {} }, out = {};
  for (const l of locaisCompletos()) {
    if (!(l.id in L.antes)) continue;
    const el = document.querySelector("#folha #hl-" + l.id); if (!el) continue;
    const n = el.value.trim();
    if (!n) { brinde("Escreva o nome do local."); return null; }
    if (n !== L.antes[l.id]) out["local." + l.id] = localParaGravar(l, n);
  }
  return out;
}
/* O local novo, depois do ultimo; chave e valor para o mesmo Banco.cfg dos nomes mudados. */
const localNovoParaGravar = nome => ({ ["local." + novoId()]: { nome, ordem: Math.max(0, ...locaisCompletos().map(l => l.ordem)) + 1 } });
const tarefasAbertasNoLocal = id => [...PV.itens.values()].filter(i => lugaresDe(i).includes(id) && !i.feitoEm && ATIVAS.includes(i.lista)).length;

const ACOES_HANGAR = {
  ...ACOES_GRADE,
  ...ACOES_CONGESTIONAMENTO,
  "hangar-recolher"(d) { if (T.hangarFechado.has(d.k)) T.hangarFechado.delete(d.k); else T.hangarFechado.add(d.k); desenhar(); },
  "hangar-rota"(d) { if (!toqueRepetido()) abrirRotaDoHangar(d.id); },
  "hangar-rota-apagar"(d) {
    const r = rotaPorId(d.id); if (!r || toqueRepetido()) return;
    confirmar(`Apagar a rota “${r.nome}”? As tarefas dela vão para “Sem rota”.`, "Apagar rota",
      () => { Banco.cfg({ ["rota." + r.id]: null }); botoesMudaram(); desenhar(); }, () => abrirRotaDoHangar(r.id));
  },
  "hangar-sub-nova"(d) {
    const r = rotaPorId(d.id); if (!r || toqueRepetido()) return;
    const nome = valor("#hr-nova-sub").trim();
    if (!nome) return brinde("Escreva o nome da subcategoria.");
    if (!r.subs.some(s => semAcento(s.nome) === semAcento(nome))) Banco.cfg({ ["rota." + r.id]: rotaParaGravar(r, { subs: [...r.subs, { id: novoId(), nome }] }) });
    botoesMudaram(); abrirRotaDoHangar(r.id);
  },
  "hangar-sub-apagar"(d) {
    const r = rotaPorId(d.id), s = r && r.subs.find(x => x.id === d.sub); if (!s || toqueRepetido()) return;
    confirmar(`Apagar a subcategoria “${s.nome}”? Os itens dela vão para “Sem subcategoria”.`, "Apagar",
      () => { Banco.cfg({ ["rota." + r.id]: rotaParaGravar(r, { subs: r.subs.filter(x => x.id !== s.id) }) }); botoesMudaram(); abrirRotaDoHangar(r.id); }, () => abrirRotaDoHangar(r.id));
  },
};
const FORMS_HANGAR = {
  "grade-salvar": salvarGrade,
  "locais-salvar"() {
    if (toqueRepetido()) return "folha";
    const mudados = nomesDosLocaisMudados(); if (!mudados) return "folha";
    const novo = valor("#hl-novo").trim();  // Enter ou "Ir" no teclado salva o formulario inteiro: o que esta no campo nao se perde
    if (novo) Object.assign(mudados, localNovoParaGravar(novo));
    fecharFolha();
    if (Object.keys(mudados).length) { Banco.cfg(mudados); botoesMudaram(); }
    return "folha";
  },
  "hangar-rota-salvar": salvarRotaDoHangar,
  "hangar-nova-rota"(f) {
    const nome = f.n.value.trim();
    if (toqueRepetido()) return;
    if (!nome) return brinde("Escreva o nome da rota.");
    f.n.value = "";
    Banco.cfg({ ["rota." + novoId()]: { nome, peso: 2, ordem: Math.max(0, ...rotas().map(r => r.ordem)) + 1, subs: [] } });
    botoesMudaram();
  },
};
