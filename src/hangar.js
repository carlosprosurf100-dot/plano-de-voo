"use strict";
/* hangar.js: o Hangar, a quarta parte da aba Planos (telaHangar, que o telas-planos.js chama), e as folhas dele.
   - A tela, de cima para baixo: as ferramentas (Grade de slots, cada rotina com periodo, Locais e Passos parados), os
     passos sem plano (so quando existem), tudo o que esta aberto, rota por rota (os destinos finais com os voos que
     chegam neles, os voos sem destino final e as tarefas soltas por subcategoria; cada rota recolhe) e o equilibrio das
     rotas nos ultimos 7 dias.
   - A folha da rota muda nome, peso e subcategorias e apaga a rota; a dos locais muda nome, cria e remove; a grade edita a
     Normal dia a dia, as rotinas com periodo e as horas livres num dia sem grade. Tudo isso so escreve o cfg, nunca um item.
   - Folha aberta e velha: a da rota e a dos locais gravam so o que mudou em relacao ao que mostraram ao abrir, por cima do
     que o banco tem agora; a grade grava so os dias e as rotinas que mudaram. O digitado vai para o estado da folha a cada
     folha que abre por cima (guardar), entao confirmar ou criar uma subcategoria nao apaga nada.
   As regras moram em grade.js, rotas.js e planos.js e nao mudam. Os nomes do 3.0 ficam (ACOES_HANGAR, FORMS_HANGAR,
   abrirGrade, abrirLocais, salvarGrade...); a folha da rota agora e abrirRota, e o que e novo leva hg. */

const PESOS_DA_ROTA = [[1, "Baixo"], [2, "Normal"], [3, "Alto"]];
/* Nas Acoes (rotas.js, modoNasAcoes): quando as acoes da rota aparecem na aba Acoes */
const NAS_ACOES = [["sempre", "Sempre"], ["nodia", "Só a partir do dia"], ["nunca", "Nunca"]];
const LISTAS_DO_HANGAR = ["entrada", "proximas", "aguardando", "umdia"];
const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const TIPOS_DE_BLOCO = [["rotina", "Rotina"], ["agenda", "Agenda"], ["tarefas", "Tarefas"]];
/* o arquivo (concluidos e lixo), que o equilibrio precisa: "nao" (ainda nao chegou, ou falhou), "pedindo" ou "ok" */
let hgArquivo = "nao";

registrarAjuda({
  equilibrio: ["Equilíbrio das rotas", "Soma as milhas das tarefas que você concluiu nos últimos 7 dias, rota por rota. Mostra onde você andou e qual rota ficou parada. Também conta os destinos finais sem nenhum voo andando. Sem internet, a conta fica só com o que está neste aparelho; Buscar os concluídos tenta de novo."],
  hangar: ["Hangar", "Mostra tudo o que está aberto, rota por rota: os destinos finais com os voos que chegam neles, os voos sem destino final e as tarefas soltas por subcategoria. Toque no nome da rota para recolher e em Editar para mudar nome, peso e subcategorias."],
  ferramentas: ["Ferramentas", "O que molda o seu dia: a grade de slots (o dia típico em blocos), as rotinas com período (as férias, por exemplo), os locais onde dá para fazer cada tarefa e os passos parados, que nada mais vai lembrar."],
  novarota: ["Nova rota", "Uma área nova da vida, como Estudos ou Casa. Ela nasce com peso Normal, depois das outras, e passa a aparecer aqui, na ficha da tarefa e nos destinos finais."],
  blocosdodia: ["Blocos do dia", "O dia da semana escolhido em blocos, na ordem do relógio: início, fim, nome, tipo (rotina, agenda ou tarefas) e onde dá para fazer. Um dia sem blocos é um dia sem grade, que usa as horas livres lá embaixo."],
  copiargrade: ["Copiar para os outros dias", "Leva os blocos deste dia para os dias marcados, de uma vez. Só vale depois do Salvar; até lá, nada muda na grade."],
  nasacoes: ["Nas Ações", "Quando as ações desta rota aparecem na aba Ações. Sempre: como hoje. Só a partir do dia: a de data futura (lembrete, fazer no dia ou prazo) fica escondida até a data chegar; serve para aniversários e avisos. Nunca: não aparecem lá. No Hoje e nos lembretes elas aparecem normalmente, e filtrar pela rota nas Ações mostra todas."],
  trazer: ["Trazer ações", "Põe nesta rota, de uma vez, as ações abertas que têm a palavra no título (acento e maiúscula não importam), como “aniversário”. Concluídas, anotações e o lixo ficam como estão. Antes, ele diz quantas são e pede confirmação."],
  novasub: ["Nova subcategoria", "Um jeito de agrupar as tarefas dentro desta rota, como Exames dentro de Saúde. Ela vale na hora, e aparece na ficha da tarefa e aqui no Hangar."],
});

/* ---------- a tela ---------- */
/* Passos e tarefas abertos do plano e de tudo o que chega nele (a conta de cada rota). */
function abertosDoVoo(p, caminho = [p.id]) {
  return acoesDoPlano(p.id).filter(a => !a.feitoEm).length
    + planosQueChegam(p.id).filter(q => q.estado !== "rascunho" && !caminho.includes(q.id)).reduce((s, q) => s + abertosDoVoo(q, [...caminho, q.id]), 0);
}
/* Os voos de uma rota, cada um com os que chegam nele recuados embaixo (as mesmas linhas da aba Voos). */
const hgArvore = planos => `<div class="hg-voos">${planos.map(p => linhaDoVoo(p) + linhasRecuadas(p)).join("")}</div>`;
const hgGrupo = (titulo, n, corpo) => `<div class="hg-grupo"><h3 class="rotulo">${titulo}<span class="conta">${n}</span></h3>${corpo}</div>`;
/* Uma rota (ou Sem rota, com r null) numa dobra: aberta quando tem algo aberto, e ele pode recolher. */
function blocoDaRota(r) {
  const id = r ? r.id : "", dela = p => (rotaDoPlano(p) || "") === id;
  const principais = planosPrincipais().filter(dela), finais = principais.filter(p => p.final), semFinal = principais.filter(p => !p.final);
  const soltos = LISTAS_DO_HANGAR.flatMap(abertos).filter(i => !i.plano && (rotaDoItem(i) || "") === id);
  const grupos = [...(r ? r.subs : []).map(s => [s, soltos.filter(i => { const x = subDoItem(i); return x && x.id === s.id; })]), [null, soltos.filter(i => !subDoItem(i))]];
  const somaDosVoos = l => l.reduce((s, p) => s + abertosDoVoo(p), 0);
  const corpo = [
    finais.length ? hgGrupo("Destinos finais", somaDosVoos(finais), hgArvore(finais)) : "",
    semFinal.length ? hgGrupo("Voos sem destino final", somaDosVoos(semFinal), hgArvore(semFinal)) : "",
    ...grupos.filter(([s, l]) => s || l.length).map(([s, l]) => hgGrupo(s ? esc(s.nome) : "Sem subcategoria", l.length, l.length ? fichas(l) : '<p class="sub">Nenhuma tarefa solta aqui.</p>')),
  ].join("");
  const n = somaDosVoos(principais) + soltos.length;
  const peso = r ? (PESOS_DA_ROTA.find(([v]) => v === r.peso) || PESOS_DA_ROTA[1])[1] : "";
  const editar = r ? `<div class="hg-rota-cab"><span class="sub">Peso ${peso}${r.subs.length ? " · " + plural(r.subs.length, "subcategoria", "subcategorias") : ""}</span>` +
    `<button type="button" class="bt" data-acao="hangar-rota" data-id="${esc(r.id)}" aria-label="Editar a rota ${esc(r.nome)}">${ICO.lapis}Editar</button></div>` : "";
  return secaoRecolhivel("hg-r-" + (id || "sem"), `${r ? esc(r.nome) : "Sem rota"}<span class="conta">${plural(n, "aberto", "abertos")}</span>`,
    editar + (corpo || '<p class="sub">Nada aqui ainda.</p>'), n > 0);
}
const diaEMes = iso => String(iso).slice(8, 10) + "/" + String(iso).slice(5, 7);
const hgHorasLivres = () => { const cru = (PV.cfg || {}).livreSemGrade; return cru == null || !Number.isFinite(Number(cru)) ? 2 : Number(cru); };
/* A grade, cada rotina com periodo, os locais e os passos parados: uma linha de cada, com o que importa dela. */
function hgFerramentas() {
  const hoje = diaDeAgora(agora()), vale = rotinaDoDia(hoje), blocos = gradeDoDia(hoje) || [];
  const parados = passosParados().reduce((n, g) => n + g.itens.length, 0), nLocais = locais().length;
  const linha = (acao, ico, titulo, sub, extra = "") => `<button type="button" class="escolha" data-acao="${acao}"${extra}>${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  return secao("Ferramentas", "ferramentas", `<div class="escolhas">
    ${linha("grade-abrir", ICO.semana, "Grade de slots", `Hoje: ${vale ? esc(vale.nome || "Sem nome") : "Normal"}, ${blocos.length ? plural(blocos.length, "bloco", "blocos") : "sem grade"}. Dia sem grade: ${fmtHoras(hgHorasLivres() * 60)} livres`)}
    ${rotinas().map(r => linha("hg-rotina", ICO.agenda, esc(r.nome || "Sem nome"), `Rotina de ${diaEMes(r.de)}–${diaEMes(r.ate)}${vale && vale.id === r.id ? " · vale hoje" : ""}`, ` data-id="${esc(r.id)}"`)).join("")}
    ${linha("locais-abrir", ICO.local, "Locais", nLocais ? plural(nLocais, "lugar onde dá para fazer", "lugares onde dá para fazer") : "Nenhum: toda tarefa vale em qualquer lugar")}
    ${linha("passos-parados", ICO.relogio, "Passos parados", parados ? plural(parados, "passo parado", "passos parados") : "Nenhum passo parado")}</div>`);
}
/* O arquivo (concluidos e lixo) nao fica na memoria, e o equilibrio precisa dele. E pedido ao entrar no Hangar (a pilula,
   no telas-planos.js) e pelo botao do aviso do equilibrio, nunca ao desenhar a tela. Sem esperar: o Hangar se refaz quando
   ele chega (ou falha), se ainda estiver na tela. Chegou = o banco trocou PV.arquivo. Na falha, o banco poe o motivo em
   PV.erro, que apareceria no topo de toda aba por um arquivo que ele nem abriu: aqui a falha so vira o aviso do
   equilibrio, e o proximo pedido tenta de novo. */
function hgPedirArquivo() {
  if (hgArquivo !== "nao" || !Banco.buscarArquivo) return;
  hgArquivo = "pedindo";
  const arquivoAntes = PV.arquivo, erroAntes = PV.erro;
  const fim = () => {
    const chegou = PV.arquivo !== arquivoAntes;
    if (!chegou && PV.erro !== erroAntes) PV.erro = erroAntes;
    hgArquivo = chegou ? "ok" : "nao";
    if (T.rota === "planos" && T.subs.planos === "hangar" && !T.planoAberto) desenhar();
  };
  let pedido;
  try { pedido = Promise.resolve(Banco.buscarArquivo()); } catch (e) { pedido = Promise.reject(e); }
  pedido.then(fim, fim);
}
/* Milhas das tarefas concluidas nos ultimos 7 dias, rota por rota (as listas e o arquivo, sem o lixo). Sem rota vem por
   ultimo, so quando tem milhas. A revisao semanal usa a mesma conta. */
function equilibrioDasRotas(agoraMs = agora()) {
  const corte = agoraMs - 7 * 864e5, vistos = new Set(), soma = new Map(), todos = [...PV.itens.values(), ...PV.arquivo], maes = idsDeMaes(todos);
  for (const i of todos) {
    if (vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (!contaComoFeita(i) || i.feitoEm < corte || i.lista === "lixo") continue;
    const rota = rotaDoItem(i);
    soma.set(rota, (soma.get(rota) || 0) + milhasVoadas(i, maes));
  }
  return [...rotas().map(r => ({ id: r.id, nome: r.nome, milhas: soma.get(r.id) || 0 })), ...(soma.get(null) ? [{ id: null, nome: "Sem rota", milhas: soma.get(null) }] : [])];
}
function hgEquilibrio() {
  const linhas = equilibrioDasRotas(), maior = Math.max(1, ...linhas.map(x => x.milhas));
  const parados = planosVivos().filter(p => p.final && semAndamento(p)).length;
  /* sem o arquivo, a conta e so do que esta na memoria: diz isso, e o botao pede de novo */
  const parcial = hgArquivo === "ok" ? "" : hgArquivo === "pedindo" ? '<p class="sub hg-parcial">Buscando os concluídos dos últimos dias…</p>'
    : '<div class="hg-parcial"><p class="sub">Sem o arquivo dos concluídos: a conta mostra só o que está neste aparelho.</p><button type="button" class="bt" data-acao="hg-arquivo">Buscar os concluídos</button></div>';
  return secao("Equilíbrio das rotas", "equilibrio", `<div class="cartao hg-eq"><p class="sub">Milhas feitas nos últimos 7 dias</p>${parcial}${linhas.map(x =>
    `<div class="eq-linha"><span class="eq-nome">${esc(x.nome)}</span><span class="eq-trilho" aria-hidden="true"><i style="--eq:${(x.milhas / maior).toFixed(3)}"></i></span><b class="mono">${x.milhas}</b></div>`).join("")}
    <p class="sub">Destinos finais sem voo andando: ${parados}</p></div>`);
}
function telaHangar() {
  const nova = campo("Nova rota", `<form class="rapido" data-form="hangar-nova-rota" autocomplete="off"><input type="text" id="hg-nova" name="n" placeholder="Ex.: Estudos" enterkeyhint="done"><button class="bt" type="submit">Criar</button></form>`, "novarota");
  return `<div class="hg">${hgFerramentas()}${blocoItensSemPlano()}
    ${secao("Rotas", "hangar", `${nova}<div class="hg-rotas">${rotas().map(blocoDaRota).join("")}${blocoDaRota(null)}</div>`)}
    ${hgEquilibrio()}</div>`;
}
/* Da revisao semanal e das ferramentas: passos que nada mais lembraria. */
function abrirPassosParados() {
  botoesMudaram();
  abrirFolha({
    parados: true, viva: true,
    desenhar() {
      const grupos = passosParados();
      return cabecalhoFolha("Passos parados", "parados") + (grupos.map(g => `<h3 class="rotulo hg-titulo">${esc(g.plano.destino)}</h3>${fichas(g.itens)}`).join("")
        || vazio("Nenhum passo parado", "Todos os passos têm a sua vez.")) + '<p class="sub">Toque no passo para mudar de escala, jogar no lixo ou virar plano.</p>' +
        rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>');
    },
  });
}
function blocoItensSemPlano() {
  const lista = PV.leuEm ? itensSemPlano() : [];  // sem ler o banco inteiro, o plano pode so nao ter chegado
  return lista.length ? secao("Passos sem plano", "semplano", `<p class="sub">O plano destes itens foi apagado em outro aparelho. Abra um item para escolher outro plano ou outra lista.</p>${fichas(lista)}`) : "";
}

/* ---------- a grade de slots ---------- */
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
/* Copiar para: de segunda a sexta, menos o dia na tela. */
const copiaPadrao = dia => new Set([1, 2, 3, 4, 5].filter(d => d !== dia));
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
function rotuloDaRotina(G, id) {
  const R = G.rotinas[id];
  return esc(nomeDaRotinaEditada(R)) + (periodoValido(R) ? " · " + diaEMes(R.de) + "–" + diaEMes(R.ate) : "") + (G.apagar.has(id) ? " (apagar ao salvar)" : "");
}
/* A fileira Rotina: Normal, cada rotina com o periodo curto e + Nova rotina. */
const fileiraDasRotinas = G => campo("Rotina", `<div class="trilho" role="tablist" aria-label="Rotina"><button type="button" class="pilula" role="tab" data-acao="grade-rotina" data-r="normal" aria-selected="${G.rotina === "normal"}">Normal</button>${
  G.ordem.map(id => `<button type="button" class="pilula" role="tab" data-acao="grade-rotina" data-r="${esc(id)}" aria-selected="${G.rotina === id}">${rotuloDaRotina(G, id)}</button>`).join("")}<button type="button" class="pilula" data-acao="grade-rotina-nova">+ Nova rotina</button></div>`, "rotinas");
/* Nome, De e Ate da rotina escolhida, o aviso de cruzamento e Apagar; marcada, so o aviso e Manter. */
function camposDaRotina(G, R) {
  if (G.apagar.has(G.rotina)) return `<p class="sub">“${esc(nomeDaRotinaEditada(R))}” será apagada quando você tocar em Salvar.</p>` +
    rodape('<button type="button" class="bt" data-acao="grade-rotina-manter">Manter</button>');
  return campo("Nome", `<input type="text" id="gr-rot-nome" value="${esc(R.nome)}">`) +
    `<div class="linha2">${campo("De", `<input type="date" id="gr-rot-de" value="${esc(R.de)}">`)}${campo("Até", `<input type="date" id="gr-rot-ate" value="${esc(R.ate)}">`)}</div>` +
    `<div class="trecho" id="gr-rot-avisos">${avisosDaRotina(G, R)}</div>` + rodape('<button type="button" class="bt perigo" data-acao="grade-rotina-apagar">Apagar rotina</button>');
}
/* O aviso de cruzamento da rotina escolhida com as outras (refeito sozinho quando ele digita De ou Ate). */
function avisosDaRotina(G, R) {
  const vivas = G.ordem.filter(id => !G.apagar.has(id)).map(id => Object.assign({ id }, G.rotinas[id]));
  return cruzamentos(Object.assign({ id: G.rotina }, R), vivas)
    .map(c => `<p class="aviso-rotina">Cruza com “${esc(nomeDaRotinaEditada(c.outra))}”: no trecho em comum vale “${esc(nomeDaRotinaEditada(c.vence))}”.</p>`).join("");
}
/* Passa o que esta escrito nos campos para o estado, antes de qualquer redesenho (que apagaria o digitado). */
function lerGrade(G = gradeEmEdicao()) {
  if (!G) return null;
  const campoDa = sel => document.querySelector("#folha " + sel);
  if (!(rotinaEditada(G) && G.apagar.has(G.rotina))) blocosDaGradeEditada(G, G.dia).forEach((b, k) => {
    const i = campoDa("#gr-i-" + k), f = campoDa("#gr-f-" + k), n = campoDa("#gr-n-" + k), t = campoDa("#gr-t-" + k);
    if (i) b.inicio = i.value;
    if (f) b.fim = f.value;
    if (n) b.nome = n.value.trim();
    if (t && TIPOS_DE_BLOCO.some(([v]) => v === t.value)) b.tipo = t.value;
  });
  const R = rotinaEditada(G);
  if (R) {
    const n = campoDa("#gr-rot-nome"), de = campoDa("#gr-rot-de"), ate = campoDa("#gr-rot-ate");
    if (n) R.nome = n.value.trim();
    if (de) R.de = de.value;
    if (ate) R.ate = ate.value;
  }
  const l = campoDa("#gr-livre"); if (l) G.livre = l.value;
  return G;
}
/* De ou Ate mudou: o aviso de cruzamento e o periodo na pilula da rotina acompanham sem esperar outro toque. So eles sao
   refeitos: no PC o Chromium manda um change a cada tecla num campo de data, e refazer a folha trocaria o campo em que ele
   digita (a tecla seguinte se perderia). */
function mudouPeriodoDaRotina() {
  const G = lerGrade(), R = G && rotinaEditada(G);
  if (!R || G.apagar.has(G.rotina)) return;
  const avisos = document.getElementById("gr-rot-avisos");
  if (avisos) avisos.innerHTML = avisosDaRotina(G, R);
  for (const pilula of document.querySelectorAll('#folha [data-acao="grade-rotina"]')) if (pilula.dataset.r === G.rotina) pilula.innerHTML = rotuloDaRotina(G, G.rotina);
}
function hgDesenharGrade(G) {
  const R = rotinaEditada(G);
  const livre = campo("Horas livres num dia sem grade", `<input type="number" id="gr-livre" min="0" max="24" step="0.5" inputmode="decimal" value="${esc(G.livre)}">`, "livregrade") +
    rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">Salvar</button>') + "</form>";
  const topo = cabecalhoFolha("Grade de slots", "grade") + `<form class="col" data-form="grade-salvar" autocomplete="off">${fileiraDasRotinas(G)}${R ? camposDaRotina(G, R) : ""}`;
  if (R && G.apagar.has(G.rotina)) return topo + livre;
  const ls = locais(), blocos = blocosDaGradeEditada(G, G.dia);
  const linhas = blocos.map((b, k) => `<div class="bloco-grade">
      <div class="linha2">${campo("Início", `<input type="time" id="gr-i-${k}" value="${esc(b.inicio)}">`)}${campo("Fim", `<input type="time" id="gr-f-${k}" value="${esc(b.fim)}">`)}</div>
      <div class="linha2">${campo("Nome", `<input type="text" id="gr-n-${k}" value="${esc(b.nome)}">`)}${campo("Tipo", `<select id="gr-t-${k}">${TIPOS_DE_BLOCO.map(([v, n]) => `<option value="${v}"${v === b.tipo ? " selected" : ""}>${n}</option>`).join("")}</select>`)}</div>
      ${ls.length ? campo("Onde", `<div class="trilho" role="group" aria-label="Onde, no bloco ${k + 1}">${ls.map(([c, n]) => `<button type="button" class="pilula" data-acao="grade-ctx" data-k="${k}" data-c="${esc(c)}" aria-pressed="${(b.contextos || []).includes(c)}">${esc(n)}</button>`).join("")}</div>`, "contexto") : ""}
      ${rodape(`<button type="button" class="bt perigo" data-acao="grade-remover" data-k="${k}">Remover</button>`)}</div>`).join("");
  return topo + `
    ${campo("Dia da semana", `<div class="trilho" role="tablist" aria-label="Dia da semana">${DIAS_CURTOS.map((n, d) => `<button type="button" class="pilula" role="tab" data-acao="grade-dia" data-d="${d}" aria-selected="${d === G.dia}">${n}</button>`).join("")}</div>`, "blocosdodia")}
    ${linhas || '<p class="sub">Sem grade neste dia. Os dias sem grade usam as horas livres abaixo.</p>'}
    <div class="av-botoes"><button type="button" class="bt" data-acao="grade-bloco">${ICO.mais}Bloco</button></div>
    ${campo("Copiar para os outros dias", `<div class="trilho" role="group" aria-label="Copiar para">${DIAS_CURTOS.map((n, d) => d === G.dia ? "" : `<button type="button" class="pilula" data-acao="grade-copia-dia" data-d="${d}" aria-pressed="${G.copiar.has(d)}">${n}</button>`).join("")}</div>`, "copiargrade")}
    <div class="av-botoes"><button type="button" class="bt" data-acao="grade-copiar">Copiar</button></div>
    ${livre}`;
}
/* rotinaId: abrir direto nessa rotina (abrirRotina); sem ele, na rotina que vale hoje, ou na Normal. */
function abrirGrade(rotinaId) {
  const atual = hgHorasLivres(), dia = new Date(agora()).getDay(), salvas = rotinas(), vale = rotinaDoDia(diaDeAgora(agora()));
  const G = { rotina: vale ? vale.id : "normal", rotinas: {}, ordem: salvas.map(r => r.id), apagar: new Set(),
    dia, dias: {}, antes: {}, copiar: copiaPadrao(dia), livre: String(atual), livreAntes: atual };
  for (const r of salvas) G.rotinas[r.id] = rotinaEmEdicao(r);
  if (rotinaId && G.rotinas[rotinaId]) G.rotina = rotinaId;
  botoesMudaram();
  abrirFolha({ G, guardar() { lerGrade(G); }, desenhar: () => hgDesenharGrade(G) });
}
const abrirRotina = id => abrirGrade(id);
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
  if (rotina !== G.rotina || dia !== G.dia) { G.rotina = rotina; G.dia = dia; G.copiar = copiaPadrao(dia); redesenharFolha("#nenhum"); }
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
  const horas = Number(String(G.livre).replace(",", "."));
  if (String(G.livre).trim() === "" || !Number.isFinite(horas) || horas < 0 || horas > 24) { brinde("Use um número de horas entre 0 e 24."); return "folha"; }
  const parcial = {};
  for (const d of mudados) parcial["grade." + d] = gradeParaGravar(G.dias[d]);
  for (const id of rots) parcial["rotina." + id] = rotinaParaGravar(G.rotinas[id]);
  for (const id of G.apagar) if (!G.rotinas[id].nova) parcial["rotina." + id] = null;
  if (horas !== G.livreAntes) parcial.livreSemGrade = horas;
  const grava = Object.keys(parcial).length > 0;
  if (grava) Banco.cfg(parcial);
  botoesMudaram();
  fecharFolha();
  if (grava) brinde("Grade salva.");
  return "folha";
}
const ACOES_GRADE = {
  "grade-abrir"() { if (!toqueRepetido()) abrirGrade(); },
  "hg-rotina"(d) { if (!toqueRepetido()) abrirRotina(d.id); },
  "grade-dia"(d) { const G = lerGrade(); if (!G) return; G.dia = Number(d.d); G.copiar = copiaPadrao(G.dia); redesenharFolha("#nenhum"); },
  /* trocar de rotina fica no mesmo dia da semana */
  "grade-rotina"(d) {
    const G = lerGrade(); if (!G || (d.r !== "normal" && !G.rotinas[d.r])) return;
    G.rotina = d.r; G.copiar = copiaPadrao(G.dia); redesenharFolha("#nenhum");
  },
  /* + Nova rotina, Apagar rotina e Manter mudam as linhas de lugar: o segundo toque de um toque duplo nao conta */
  "grade-rotina-nova"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    const id = novoId(), dias = {};
    for (let d = 0; d < 7; d++) dias[d] = gradeLimpa(normalEditada(G, d));  // copia do que a Normal tem na folha agora
    G.rotinas[id] = { nome: "", de: "", ate: "", dias, nova: true, antes: "" };
    G.ordem.push(id); G.rotina = id; G.copiar = copiaPadrao(G.dia);
    redesenharFolha("#gr-rot-nome");
    botoesMudaram();
  },
  "grade-rotina-apagar"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G || !rotinaEditada(G)) return;
    G.apagar.add(G.rotina);
    redesenharFolha("#nenhum");
    botoesMudaram();
  },
  "grade-rotina-manter"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G || !rotinaEditada(G)) return;
    G.apagar.delete(G.rotina);
    redesenharFolha("#nenhum");
    botoesMudaram();
  },
  /* + Bloco e Remover mudam as linhas de lugar: o segundo toque de um toque duplo nao conta */
  "grade-bloco"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    const b = blocosDaGradeEditada(G, G.dia), fimDoUltimo = b.length ? b.map(x => minDeHora(x.fim)).reduce((a, c) => Math.max(a, Number.isFinite(c) ? c : 0), 0) : 9 * 60;
    const hh = m => dois(Math.floor(m / 60)) + ":" + dois(m % 60), ini = Math.min(fimDoUltimo, 23 * 60);
    b.push({ inicio: hh(ini), fim: hh(Math.min(ini + 60, 24 * 60 - 1)), nome: "Tarefas", tipo: "tarefas", contextos: [] });
    redesenharFolha("#gr-n-" + (b.length - 1));
    botoesMudaram();
  },
  "grade-remover"(d) {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    blocosDaGradeEditada(G, G.dia).splice(Number(d.k), 1);
    redesenharFolha("#nenhum");
    botoesMudaram();
  },
  "grade-ctx"(d) {
    const G = lerGrade(), b = G && blocosDaGradeEditada(G, G.dia)[Number(d.k)]; if (!b) return;
    b.contextos = alternarLugar(b.contextos || [], d.c);
    redesenharFolha("#nenhum");
  },
  "grade-copia-dia"(d) { const G = lerGrade(); if (!G) return; const n = Number(d.d); if (G.copiar.has(n)) G.copiar.delete(n); else G.copiar.add(n); redesenharFolha("#nenhum"); },
  "grade-copiar"() {
    const G = lerGrade(); if (!G) return;
    const para = [...G.copiar].filter(d => d !== G.dia).sort();
    if (!para.length) return brinde("Escolha os dias que vão receber esta grade.");
    const origem = gradeLimpa(blocosDaGradeEditada(G, G.dia));
    for (const d of para) { blocosDaGradeEditada(G, d); diasEditados(G)[d] = copia(origem); }
    redesenharFolha("#nenhum");
    brinde("Copiado para " + para.map(d => DIAS_CURTOS[d]).join(", ") + ". Toque em Salvar para guardar.");
  },
};

/* ---------- a folha da rota ---------- */
/* R guarda o que a folha mostrou ao abrir (antes) e o que esta digitado (nome, peso, subs, novaSub). */
const hgTelaDaRota = r => ({ nome: r.nome, peso: String(r.peso), acoes: modoNasAcoes(r.id), subs: Object.fromEntries(r.subs.map(s => [s.id, s.nome])) });
function abrirRota(id) {
  const r0 = rotaPorId(id);
  if (!r0) return;
  const R = Object.assign({ id, antes: hgTelaDaRota(r0), novaSub: "", trazer: "" }, hgTelaDaRota(r0));
  botoesMudaram();
  abrirFolha({ R, guardar() { lerRota(R); }, desenhar: () => hgDesenharRota(R, r0) });
}
function lerRota(R) {
  if (temCampo("#hr-nome")) R.nome = valor("#hr-nome");
  if (temCampo("#hr-peso")) R.peso = valor("#hr-peso");
  if (temCampo("#hr-nova-sub")) R.novaSub = valor("#hr-nova-sub");
  if (temCampo("#hr-acoes")) R.acoes = valor("#hr-acoes");
  if (temCampo("#hr-trazer")) R.trazer = valor("#hr-trazer");
  const r = rotaPorId(R.id);
  for (const s of r ? r.subs : []) if (temCampo("#hr-sub-" + s.id)) R.subs[s.id] = valor("#hr-sub-" + s.id);
  return R;
}
function hgDesenharRota(R, r0) {
  const r = rotaPorId(R.id) || r0, nomeDaSub = s => (s.id in R.subs ? R.subs[s.id] : s.nome);
  const subs = r.subs.map(s => `<div class="rapido"><input type="text" id="hr-sub-${esc(s.id)}" value="${esc(nomeDaSub(s))}" aria-label="Nome da subcategoria">` +
    `<button type="button" class="bt perigo" data-acao="hangar-sub-apagar" data-id="${esc(r.id)}" data-sub="${esc(s.id)}">Apagar</button></div>`).join("");
  return cabecalhoFolha("Rota", "rotahangar") + `<form class="col" data-form="hangar-rota-salvar" autocomplete="off">
    ${campo("Nome", `<input type="text" id="hr-nome" value="${esc(R.nome)}">`)}
    ${campo("Peso", `<select id="hr-peso">${PESOS_DA_ROTA.map(([v, n]) => `<option value="${v}"${String(v) === String(R.peso) ? " selected" : ""}>${n}</option>`).join("")}</select>`, "peso")}
    ${campo("Nas Ações", `<select id="hr-acoes">${NAS_ACOES.map(([v, n]) => `<option value="${v}"${v === R.acoes ? " selected" : ""}>${n}</option>`).join("")}</select>`, "nasacoes")}
    ${campo("Trazer ações com a palavra", `<div class="rapido"><input type="text" id="hr-trazer" value="${esc(R.trazer)}" placeholder="Ex.: aniversário"><button type="button" class="bt" data-acao="hangar-trazer" data-id="${esc(r.id)}">Trazer</button></div>`, "trazer")}
    <div class="campo"><div class="rotulo-linha"><span class="rotulo">Subcategorias</span>${ajuda("sub")}</div>${subs || '<p class="sub">Nenhuma ainda.</p>'}</div>
    ${campo("Nova subcategoria", `<div class="rapido"><input type="text" id="hr-nova-sub" value="${esc(R.novaSub)}" placeholder="Ex.: Exames"><button type="button" class="bt" data-acao="hangar-sub-nova" data-id="${esc(r.id)}">Criar</button></div>`, "novasub")}
    ${rodape(`<button type="button" class="bt perigo" data-acao="hangar-rota-apagar" data-id="${esc(r.id)}">${ICO.lixo}Apagar rota</button><button class="bt forte" type="submit">Salvar</button>`)}</form>`;
}
/* A rota inteira, com a fabrica por baixo: o cfg guarda o objeto todo de uma chave so. */
const rotaParaGravar = (r, mudou) => Object.assign({ nome: r.nome, peso: r.peso, ordem: r.ordem, subs: r.subs }, r.acoes ? { acoes: r.acoes } : {}, mudou);
/* As acoes abertas (fora das Anotacoes) com a palavra no titulo e que ainda nao sao da rota. Item da lista de outra
   pessoa nao entra: so a dona muda. */
const hgParaTrazer = (rotaId, palavra) => { const q = semAcento(palavra); return !q ? [] : [...PV.itens.values()].filter(i => !i.feitoEm && LISTAS_DO_HANGAR.includes(i.lista) &&
  i.rota !== rotaId && !(PV.donoDe && PV.donoDe.has(i.id)) && semAcento(i.titulo).includes(q)); };
const rotaAberta = id => (folhaAtual && folhaAtual.R && folhaAtual.R.id === id ? folhaAtual.R : null);
function salvarRotaDoHangar() {
  const f = folhaAtual, R = f && f.R, r = R && rotaPorId(R.id);
  if (!r || toqueRepetido()) return "folha";
  lerRota(R);
  const nome = String(R.nome).trim(), peso = Number(R.peso), mudou = {};
  if (!nome) { brinde("Dê um nome à rota."); return "folha"; }
  if (nome !== R.antes.nome.trim()) mudou.nome = nome;
  if (peso >= 1 && peso <= 3 && String(peso) !== R.antes.peso) mudou.peso = peso;
  if (NAS_ACOES.some(([v]) => v === R.acoes) && R.acoes !== R.antes.acoes) mudou.acoes = R.acoes;
  let subsMudou = false;
  const subs = r.subs.map(s => {
    const n = s.id in R.subs ? String(R.subs[s.id]).trim() : "";
    if (n && n !== R.antes.subs[s.id]) { subsMudou = true; return { id: s.id, nome: n }; }
    return s;
  });
  if (subsMudou) mudou.subs = subs;
  const grava = Object.keys(mudou).length > 0;
  if (grava) Banco.cfg({ ["rota." + r.id]: rotaParaGravar(r, mudou) });
  botoesMudaram();
  fecharFolha();
  if (grava) brinde("Rota salva.");
  return "folha";
}

/* ---------- a folha dos locais ---------- */
const localParaGravar = (l, nome) => ({ nome, ordem: l.ordem });
/* L guarda o que a folha mostrou ao abrir (antes: id -> nome) e o que foi digitado e ainda nao salvo (digitado, novo):
   Salvar compara com o que estava na tela, nao com o que o banco tem agora (outro aparelho pode ter mexido). */
const hgLocaisDeAgora = () => ({ antes: Object.fromEntries(locaisCompletos().map(l => [l.id, l.nome])), digitado: {}, novo: "" });
function abrirLocais() {
  const L = hgLocaisDeAgora();
  botoesMudaram();
  abrirFolha({ L, guardar() { lerLocais(L); }, desenhar: () => hgDesenharLocais(L) });
}
function hgDesenharLocais(L) {
  const ls = locaisCompletos();
  for (const l of ls) if (!(l.id in L.antes)) L.antes[l.id] = l.nome;  // um local criado em outro aparelho entra quando aparece na folha
  const linhas = ls.map(l => `<div class="rapido"><input type="text" id="hl-${esc(l.id)}" value="${esc(l.id in L.digitado ? L.digitado[l.id] : l.nome)}" aria-label="Nome do local">` +
    `<button type="button" class="bt perigo" data-acao="locais-remover" data-id="${esc(l.id)}">Remover</button></div>`).join("");
  return cabecalhoFolha("Locais", "locais") + `<form class="col" data-form="locais-salvar" autocomplete="off">
    <div class="campo"><div class="rotulo-linha"><span class="rotulo">Onde dá para fazer</span>${ajuda("contexto")}</div>${linhas || '<p class="sub">Nenhum local. Toda tarefa vale como “Qualquer lugar”.</p>'}</div>
    ${campo("Novo local", `<div class="rapido"><input type="text" id="hl-novo" placeholder="Ex.: Na academia" value="${esc(L.novo)}"><button type="button" class="bt" data-acao="locais-novo">${ICO.mais}Adicionar</button></div>`)}
    ${rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">Salvar</button>')}</form>`;
}
/* Passa o digitado para o estado da folha, antes de qualquer redesenho. */
function lerLocais(L = folhaAtual && folhaAtual.L) {
  if (!L) return null;
  for (const l of locaisCompletos()) { const el = document.querySelector("#folha #hl-" + l.id); if (el) L.digitado[l.id] = el.value; }
  const n = document.querySelector("#folha #hl-novo"); if (n) L.novo = n.value;
  return L;
}
/* Os nomes que mudaram na folha em relacao ao que ela mostrou ao abrir, como { "local.<id>": { nome, ordem } }.
   Linha que a folha nunca mostrou nao conta. Sai null se algum nome ficou vazio (ja avisou). */
function nomesDosLocaisMudados(L) {
  const out = {};
  for (const l of locaisCompletos()) {
    if (!(l.id in L.antes) || !(l.id in L.digitado)) continue;
    const n = String(L.digitado[l.id]).trim();
    if (!n) { brinde("Escreva o nome do local."); return null; }
    if (n !== L.antes[l.id]) out["local." + l.id] = localParaGravar(l, n);
  }
  return out;
}
/* O local novo, depois do ultimo; chave e valor para o mesmo Banco.cfg dos nomes mudados. */
const localNovoParaGravar = nome => ({ ["local." + novoId()]: { nome, ordem: Math.max(0, ...locaisCompletos().map(l => l.ordem)) + 1 } });
const tarefasAbertasNoLocal = id => [...PV.itens.values()].filter(i => lugaresDe(i).includes(id) && !i.feitoEm && ATIVAS.includes(i.lista)).length;
/* A folha dos locais de cima, se for ela que esta aberta: depois de gravar, ela se refaz com o que o banco tem. */
const locaisAbertos = () => (folhaAtual && folhaAtual.L ? folhaAtual : null);

const ACOES_HANGAR = {
  ...ACOES_GRADE,
  "locais-abrir"() { if (!toqueRepetido()) abrirLocais(); },
  "locais-remover"(d) {
    const l = locaisCompletos().find(x => x.id === d.id); if (!l || toqueRepetido()) return;
    const f = locaisAbertos(), L = f && lerLocais(f.L), n = tarefasAbertasNoLocal(l.id);
    const quantas = n === 0 ? "Nenhuma tarefa aberta estava nele." : `${n} ${n === 1 ? "tarefa aberta estava nele e passa" : "tarefas abertas estavam nele e passam"} a valer como “Qualquer lugar”.`;
    confirmar(`Remover o local “${l.nome}”? ${quantas}`, "Remover", () => {
      Banco.cfg({ ["local." + l.id]: null });
      if (L) { delete L.antes[l.id]; delete L.digitado[l.id]; }
      botoesMudaram();
      if (locaisAbertos()) redesenharFolha("#nenhum");
      desenhar();
      brinde("Local removido.");
    });
  },
  "locais-novo"() {
    const f = locaisAbertos(); if (!f || toqueRepetido()) return;
    const L = lerLocais(f.L), nome = String(L.novo).trim();
    if (!nome) return brinde("Escreva o nome do local.");
    const mudados = nomesDosLocaisMudados(L); if (!mudados) return;
    Banco.cfg(Object.assign(mudados, localNovoParaGravar(nome)));
    Object.assign(L, hgLocaisDeAgora());  // tudo o que estava digitado acabou de ser gravado
    botoesMudaram();
    redesenharFolha("#hl-novo");
    desenhar();
    brinde("Local criado.");
  },
  "hangar-rota"(d) { if (!toqueRepetido()) abrirRota(d.id); },
  "hangar-trazer"(d) {
    const r = rotaPorId(d.id), R = rotaAberta(d.id); if (!r || !R || toqueRepetido()) return;
    lerRota(R);
    const palavra = String(R.trazer).trim();
    if (!palavra) return brinde("Escreva uma palavra do título, como “aniversário”.");
    const lista = hgParaTrazer(r.id, palavra);
    if (!lista.length) return brinde(`Nenhuma ação aberta com “${palavra}” fora desta rota.`);
    const deOutra = lista.filter(i => rotaPorId(i.rota)).length;
    const outra = deOutra ? ` ${deOutra} ${deOutra === 1 ? "estava em outra rota" : "estavam em outra rota"}.` : "";
    confirmar(`Pôr ${plural(lista.length, "ação aberta", "ações abertas")} com “${palavra}” na rota “${r.nome}”?${outra}`, "Trazer", () => {
      for (const i of hgParaTrazer(r.id, palavra)) Banco.item(Object.assign(copia(i), { rota: r.id, sub: "" }));
      R.trazer = "";
      botoesMudaram();
      desenhar();
      brinde(`${plural(lista.length, "ação", "ações")} na rota “${r.nome}”.`);
    });
  },
  "hangar-rota-apagar"(d) {
    const r = rotaPorId(d.id); if (!r || toqueRepetido()) return;
    const R = rotaAberta(r.id); if (R) lerRota(R);
    confirmar(`Apagar a rota “${r.nome}”? As tarefas dela vão para “Sem rota”.`, "Apagar rota", () => {
      Banco.cfg({ ["rota." + r.id]: null });
      botoesMudaram();
      if (rotaAberta(r.id)) fecharFolha();
      desenhar();
      brinde("Rota apagada. As tarefas dela estão em “Sem rota”.");
    });
  },
  "hangar-sub-nova"(d) {
    const r = rotaPorId(d.id), R = rotaAberta(d.id); if (!r || !R || toqueRepetido()) return;
    lerRota(R);
    const nome = String(R.novaSub).trim();
    if (!nome) return brinde("Escreva o nome da subcategoria.");
    if (r.subs.some(s => semAcento(s.nome) === semAcento(nome))) return brinde("Já existe uma subcategoria com esse nome.");
    const sub = { id: novoId(), nome };
    Banco.cfg({ ["rota." + r.id]: rotaParaGravar(r, { subs: [...r.subs, sub] }) });
    R.antes.subs[sub.id] = nome; R.novaSub = "";
    botoesMudaram();
    redesenharFolha("#hr-nova-sub");
    desenhar();
    brinde("Subcategoria criada.");
  },
  "hangar-sub-apagar"(d) {
    const r = rotaPorId(d.id), s = r && r.subs.find(x => x.id === d.sub); if (!s || toqueRepetido()) return;
    const R = rotaAberta(r.id); if (R) lerRota(R);
    confirmar(`Apagar a subcategoria “${s.nome}”? Os itens dela vão para “Sem subcategoria”.`, "Apagar", () => {
      const viva = rotaPorId(r.id); if (!viva) return;
      Banco.cfg({ ["rota." + viva.id]: rotaParaGravar(viva, { subs: viva.subs.filter(x => x.id !== s.id) }) });
      if (R) { delete R.antes.subs[s.id]; delete R.subs[s.id]; }
      botoesMudaram();
      if (rotaAberta(r.id)) redesenharFolha("#nenhum");
      desenhar();
      brinde("Subcategoria apagada.");
    });
  },
  "passos-parados"() { if (!toqueRepetido()) abrirPassosParados(); },
  "hg-arquivo"() { if (toqueRepetido()) return; hgPedirArquivo(); botoesMudaram(); desenhar(); },
};
const FORMS_HANGAR = {
  "grade-salvar": salvarGrade,
  "locais-salvar"() {
    const f = locaisAbertos(); if (!f || toqueRepetido()) return "folha";
    const L = lerLocais(f.L), mudados = nomesDosLocaisMudados(L); if (!mudados) return "folha";
    const novo = String(L.novo).trim();  // Enter ou "Ir" no teclado salva o formulario inteiro: o que esta no campo nao se perde
    if (novo) Object.assign(mudados, localNovoParaGravar(novo));
    const grava = Object.keys(mudados).length > 0;
    if (grava) Banco.cfg(mudados);
    botoesMudaram();
    fecharFolha();
    if (grava) brinde("Locais salvos.");
    return "folha";
  },
  "hangar-rota-salvar": salvarRotaDoHangar,
  "hangar-nova-rota"(f) {
    const el = f && (f.n || (f.querySelector && f.querySelector('[name="n"]'))), nome = el ? String(el.value || "").trim() : "";
    if (toqueRepetido()) return;
    if (!nome) return brinde("Escreva o nome da rota.");
    el.value = "";
    Banco.cfg({ ["rota." + novoId()]: { nome, peso: 2, ordem: Math.max(0, ...rotas().map(r => r.ordem)) + 1, subs: [] } });
    botoesMudaram();
    brinde(`Rota “${nome}” criada.`);
  },
};

registrarAcoes(ACOES_HANGAR);
registrarForms(FORMS_HANGAR);
/* De ou Ate da rotina mudou: o aviso de cruzamento acompanha (so esses dois campos, pelo id) */
if (typeof document !== "undefined" && document.addEventListener)
  document.addEventListener("change", ev => { const el = ev.target; if (el && (el.id === "gr-rot-de" || el.id === "gr-rot-ate") && gradeEmEdicao()) mudouPeriodoDaRotina(); });
