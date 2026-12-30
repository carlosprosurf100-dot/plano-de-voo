"use strict";
/* folhas-financeiro.js: a folha "Financeiros" (criar, renomear, mandar para o lixo; grupos e categorias de cada um) e a
   do Lixo do financeiro. As regras sao do financeiros.js e as gravacoes do financeiro-acoes.js. Todo texto do usuario
   passa por esc(); a pergunta do confirmar() ja escapa sozinha. */

registrarAjuda({
  financeiros: ["Financeiros", "Cada financeiro (Pessoal, Empresa...) tem as suas contas, o seu total e os seus grupos e categorias. Para mudar um nome, escreva por cima e toque em Salvar. Mandar para o lixo leva junto os pagamentos dele, e dá para restaurar."],
  financeirolixo: ["Lixo do financeiro", "O que você mandou para o lixo. Restaurar traz de volta: um financeiro volta com os pagamentos que foram junto. Apagar de vez não tem como desfazer."],
});

/* os pagamentos de um financeiro na frase: "o 1 pagamento dele", "os 3 pagamentos dele" */
const finDele = n => `${n === 1 ? "o" : "os"} ${plural(n, "pagamento", "pagamentos")} dele`;
const FG_TIPOS = {
  grupos: { titulo: "Grupos", nome: "Nome do grupo", novo: "Novo grupo", nenhum: "Nenhum ainda.", tirar: n => `Tirar o grupo “${n}”? Os pagamentos dele ficam sem grupo.` },
  categorias: { titulo: "Categorias", nome: "Nome da categoria", novo: "Nova categoria", nenhum: "Nenhuma ainda.", tirar: n => `Tirar a categoria “${n}”? Os pagamentos dela ficam sem categoria.` },
};

/* ---------- a folha "Financeiros" ---------- */
/* F guarda o que a folha mostrou (antes: chave -> nome), o que esta digitado nos nomes (digitado) e nos campos novos.
   A chave e "fin|<id>" ou "<tipo>|<financeiro>|<id>". */
const finGerAberta = () => (folhaAtual && folhaAtual.FG ? folhaAtual.FG : null);
const finGerSel = F => (financeiro(F.sel) ? F.sel : (financeiros()[0] || {}).id || "");
/* todo nome que a folha edita: chave, o id do campo e o nome de agora */
function finGerNomes() {
  const saida = [];
  for (const f of financeiros()) {
    saida.push({ chave: "fin|" + f.id, campo: "#fg-fin-" + f.id, nome: f.nome, fin: f.id });
    for (const tipo of Object.keys(FG_TIPOS)) for (const r of f[tipo]) saida.push({ chave: `${tipo}|${f.id}|${r.id}`, campo: `#fg-${tipo}-${r.id}`, nome: r.nome, fin: f.id, tipo, id: r.id });
  }
  return saida;
}
function finGerLer(F) {
  const sel = finGerSel(F);
  for (const n of finGerNomes()) if ((!n.tipo || n.fin === sel) && temCampo(n.campo)) F.digitado[n.chave] = valor(n.campo);
  for (const k of ["novo", "grupos", "categorias"]) { const id = k === "novo" ? "#fg-novo" : "#fg-novo-" + k; if (temCampo(id)) F.novos[k] = valor(id); }
}
function finGerDesenhar(F) {
  const lista = financeiros(), sel = finGerSel(F), fin = financeiro(sel);
  for (const n of finGerNomes()) {
    /* o que ele nao mexeu acompanha o nome de agora (outro aparelho pode ter mudado) */
    if (F.digitado[n.chave] === F.antes[n.chave]) delete F.digitado[n.chave];
    if (!(n.chave in F.digitado)) F.antes[n.chave] = n.nome;
  }
  const escrito = (chave, nome) => esc(chave in F.digitado ? F.digitado[chave] : nome);
  const linha = (id, chave, nome, rotulo, botao) => `<form class="rapido fin-ger-linha" data-form="fin-ger-salvar" autocomplete="off">` +
    `<input type="text" id="${esc(id)}" maxlength="40" value="${escrito(chave, nome)}" aria-label="${rotulo}">${botao}</form>`;
  const novo = (form, tipo, id, texto, dica, botao) => `<form class="rapido" data-form="${form}"${tipo ? ` data-tipo="${tipo}"` : ""} autocomplete="off">` +
    `<input type="text" id="${id}" maxlength="40" value="${esc(texto)}" placeholder="${dica}" aria-label="${dica}"${lista.length || tipo ? "" : " data-foco"}><button type="submit" class="bt">${botao}</button></form>`;
  const rotulos = tipo => {
    const t = FG_TIPOS[tipo];
    const linhas = fin[tipo].map(r => linha(`fg-${tipo}-${r.id}`, `${tipo}|${sel}|${r.id}`, r.nome, t.nome,
      `<button type="button" class="bt perigo" data-acao="fin-ger-tirar" data-tipo="${tipo}" data-id="${esc(r.id)}">Tirar</button>`)).join("");
    return `<div class="campo"><span class="rotulo">${t.titulo}</span>${linhas || `<p class="sub">${t.nenhum}</p>`}` +
      novo("fin-ger-rotulo", tipo, "fg-novo-" + tipo, F.novos[tipo], t.novo, "Adicionar") + "</div>";
  };
  const nomes = lista.map(f => linha("fg-fin-" + f.id, "fin|" + f.id, f.nome, "Nome do financeiro",
    `<button type="button" class="bt perigo" data-acao="fin-ger-lixo" data-id="${esc(f.id)}">Mandar para o lixo</button>`)).join("");
  const escolher = lista.length > 1 ? `<div class="trilho" role="group" aria-label="Grupos e categorias de qual financeiro">${lista.map(f =>
    `<button type="button" class="pilula" data-acao="fin-ger-sel" data-fin="${esc(f.id)}" aria-pressed="${f.id === sel}">${esc(f.nome)}</button>`).join("")}</div>` : "";
  return cabecalhoFolha("Financeiros", "financeiros") + `<div class="ficha-corpo">` +
    (F.erro ? `<p class="aviso" id="fg-erro" role="alert">${esc(F.erro)}</p>` : "") +
    (lista.length ? `<div class="campo"><span class="rotulo">Seus financeiros</span>${nomes}</div>` : "") +
    campo("Novo financeiro", novo("fin-ger-novo", "", "fg-novo", F.novos.novo, "Ex.: Empresa", "Criar")) +
    (fin ? escolher + rotulos("grupos") + rotulos("categorias") : "") + "</div>" +
    rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt forte" data-acao="fin-ger-salvar">Salvar</button>');
}
function abrirFinanceiros() {
  const F = { sel: finEscolhido(), antes: {}, digitado: {}, novos: { novo: "", grupos: "", categorias: "" }, erro: "" };
  botoesMudaram();
  abrirFolha({ FG: F, cheia: true, guardar() { finGerLer(F); }, desenhar: () => finGerDesenhar(F) });
}
/* depois de gravar ou de recusar: a folha se refaz com o que ha agora, e a tela de baixo tambem */
function finGerRefazer(F, erro = "") {
  F.erro = erro;
  botoesMudaram();  // as linhas mudam de lugar
  if (finGerAberta() === F) redesenharFolha("#nenhum");
  desenhar();
  const el = erro && document.getElementById("fg-erro");
  if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
}
/* os nomes que ele mudou; para no primeiro recusado. Salvo tudo, a folha fecha. */
function finGerSalvar() {
  const F = finGerAberta();
  if (!F || toqueRepetido()) return "folha";
  finGerLer(F);
  for (const n of finGerNomes()) {
    if (!(n.chave in F.digitado) || F.digitado[n.chave].trim() === F.antes[n.chave]) continue;
    const erro = n.tipo ? renomearRotulo(n.fin, n.tipo, n.id, F.digitado[n.chave]) : renomearFinanceiro(n.fin, F.digitado[n.chave]);
    if (erro) { finGerRefazer(F, erro); return "folha"; }
    F.antes[n.chave] = F.digitado[n.chave] = F.digitado[n.chave].trim();
  }
  botoesMudaram();
  fecharFolha();
  brinde("Salvo.");
  return "folha";
}

/* ---------- a folha do Lixo ---------- */
function finLixoDesenhar() {
  const fins = financeirosNoLixo(), soltos = pagamentosSoltosNoLixo();
  const linha = (nome, detalhe, sufixo, id) => `<div class="cartao fin-lixo-linha"><span class="fin-para">${esc(nome)}</span><span class="sub">${esc(detalhe)}</span>` +
    `<span class="lado"><button type="button" class="bt" data-acao="fin-lixo-voltar${sufixo}" data-id="${esc(id)}">Restaurar</button>` +
    `<button type="button" class="bt perigo" data-acao="fin-lixo-apagar${sufixo}" data-id="${esc(id)}">Apagar de vez</button></span></div>`;
  const parte = (titulo, linhas) => (linhas.length ? `<div class="campo"><span class="rotulo">${titulo}</span><div class="fichas">${linhas.join("")}</div></div>` : "");
  const corpo = parte("Financeiros", fins.map(f => {
    const n = pagamentosDoFinanceiro(f.id).length;
    return linha(f.nome, n ? `e ${finDele(n)}` : "Sem pagamentos", "-fin", f.id);
  })) + parte("Pagamentos", soltos.map(p => linha(p.para,
    `${financeiro(p.financeiro).nome} · ${p.valor == null ? "sem valor" : reais(p.valor)} · vence ${dataCurta(p.vencimento)}`, "", p.id)));
  return cabecalhoFolha("Lixo do financeiro", "financeirolixo") + `<div class="ficha-corpo">${corpo || '<p class="sub">O lixo está vazio.</p>'}</div>`;
}
function abrirLixoFinanceiro() {
  botoesMudaram();
  abrirFolha({ finLixo: true, viva: true, cheia: true, desenhar: finLixoDesenhar });
}
function finLixoRefazer(texto) {
  botoesMudaram();  // a linha de baixo sobe para debaixo do dedo
  if (folhaAtual && folhaAtual.finLixo) redesenharFolha("#nenhum");
  desenhar();
  brinde(texto);
}
const finNoLixo = id => financeirosNoLixo().find(f => f.id === id);
const pagamentoNoLixo = id => pagamentosSoltosNoLixo().find(p => p.id === id);

registrarForms({
  "fin-ger-salvar": () => finGerSalvar(),
  "fin-ger-novo"() {
    const F = finGerAberta();
    if (!F || toqueRepetido()) return "folha";
    finGerLer(F);
    const r = criarFinanceiro(F.novos.novo);
    if (!r.erro) { F.novos = { novo: "", grupos: "", categorias: "" }; F.sel = r.id; }
    /* o campo ja esvaziado nao pode voltar da folha antiga no redesenho */
    finGerRefazer(F, r.erro);
    return "folha";
  },
  "fin-ger-rotulo"(form) {
    const F = finGerAberta(), tipo = form.dataset.tipo;
    if (!F || !FG_TIPOS[tipo] || toqueRepetido()) return "folha";
    finGerLer(F);
    const r = criarRotulo(finGerSel(F), tipo, F.novos[tipo]);
    if (!r.erro) F.novos[tipo] = "";
    finGerRefazer(F, r.erro);
    return "folha";
  },
});
registrarAcoes({
  "fin-gerir"() { if (!toqueRepetido()) abrirFinanceiros(); },
  "fin-ger-salvar"() { finGerSalvar(); },
  "fin-ger-sel"(d) {
    const F = finGerAberta();
    if (!F || toqueRepetido()) return;
    finGerLer(F);
    F.novos.grupos = F.novos.categorias = "";
    F.sel = d.fin;
    F.erro = "";
    redesenharFolha("#nenhum");
  },
  "fin-ger-lixo"(d) {
    const F = finGerAberta(), f = financeiro(d.id);
    if (!F || !f || toqueRepetido()) return;
    const n = pagamentosDoFinanceiro(f.id).filter(p => !p.lixoEm).length;
    confirmar(`Mandar “${f.nome}”${n ? ` e ${finDele(n)}` : ""} para o lixo?`, "Mandar para o lixo", () => {
      financeiroParaOLixo(f.id);
      delete F.digitado["fin|" + f.id];
      finGerRefazer(F);
      brinde(`“${f.nome}” foi para o lixo.`);
    });
  },
  "fin-ger-tirar"(d) {
    const F = finGerAberta(), t = FG_TIPOS[d.tipo];
    if (!F || !t || toqueRepetido()) return;
    const finId = finGerSel(F), f = financeiro(finId), r = f && f[d.tipo].find(x => x.id === d.id);
    if (!r) return;
    confirmar(t.tirar(r.nome), "Tirar", () => {
      tirarRotulo(finId, d.tipo, r.id);
      delete F.digitado[`${d.tipo}|${finId}|${r.id}`];
      finGerRefazer(F);
    });
  },

  "fin-lixo"() { if (!toqueRepetido()) abrirLixoFinanceiro(); },
  "fin-lixo-voltar-fin"(d) {
    const f = finNoLixo(d.id);
    if (!f || toqueRepetido()) return;
    tirarFinanceiroDoLixo(f.id);
    finLixoRefazer(`“${f.nome}” voltou.`);
  },
  "fin-lixo-voltar"(d) {
    const p = pagamentoNoLixo(d.id);
    if (!p || toqueRepetido()) return;
    tirarPagamentoDoLixo(p.id);
    finLixoRefazer(`“${p.para}” voltou.`);
  },
  "fin-lixo-apagar-fin"(d) {
    const f = finNoLixo(d.id);
    if (!f || toqueRepetido()) return;
    const n = pagamentosDoFinanceiro(f.id).length;
    confirmar(`Apagar de vez o financeiro “${f.nome}”${n ? ` e ${finDele(n)}` : ""}? Não dá para desfazer.`, "Apagar de vez", () => {
      if (!finNoLixo(f.id)) return finLixoRefazer("Ele já tinha saído do lixo.");  // outro aparelho restaurou
      apagarFinanceiroDeVez(f.id);
      finLixoRefazer("Apagado de vez.");
    });
  },
  "fin-lixo-apagar"(d) {
    const p = pagamentoNoLixo(d.id);
    if (!p || toqueRepetido()) return;
    confirmar(`Apagar de vez “${p.para}”? Não dá para desfazer.`, "Apagar de vez", () => {
      if (!pagamentoNoLixo(p.id)) return finLixoRefazer("Ele já tinha saído do lixo.");
      apagarPagamentoDeVez(p.id);
      finLixoRefazer("Apagado de vez.");
    });
  },
});
