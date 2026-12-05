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
  return `<form class="linha2 nova-rota" data-form="hangar-nova-rota"><input type="text" name="n" id="hg-nova" placeholder="Nome da nova rota" aria-label="Nome da nova rota"><button class="bt forte" type="submit">+ Nova rota</button></form>
    <div class="hangar">${rotas().map(blocoDaRota).join("")}${blocoDaRota(null)}</div>`;
}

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

const ACOES_HANGAR = {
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
