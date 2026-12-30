"use strict";
/* telas-financeiro.js: a aba Financeiro, com o que ha a pagar. As regras sao do pagamentos.js, os financeiros do
   financeiros.js, as gravacoes do financeiro-acoes.js e a ficha do ficha-pagamento.js. Todo texto do usuario passa
   por esc(). Cada financeiro tem o seu total: os totais nunca se somam. */

/* sel: o financeiro escolhido (null = o de sempre); grupo e categoria: "" = todos, um id, ou "sem". parte e mes sao
   do Resumo do mes */
const FIN = { sel: null, grupo: "", categoria: "", parte: "vencimentos", mes: "" };
const FIN_LEITURA_FALHOU = "Não consegui ler os pagamentos agora. O que aparece pode estar velho.";

registrarAjuda({
  financeiro: ["Financeiro", "As contas a pagar. Cada financeiro (Pessoal, Empresa...) tem o seu total, e eles nunca se somam. Atrasados, Vencem hoje e Próximos 7 dias aparecem sempre; o que vence depois fica em Mais adiante. Paguei marca a conta como paga (dá para desfazer). O app nunca paga nada: é só o seu controle."],
});

/* com um so financeiro, e ele; com varios, o escolhido ou "todos" */
function finEscolhido(lista = financeiros()) {
  if (lista.length === 1) return lista[0].id;
  return lista.some(f => f.id === FIN.sel) ? FIN.sel : "todos";
}
/* o filtro que vale: um grupo que saiu (ou o ultimo que sobrava) deixa de filtrar */
function finFiltro(valor, lista) {
  return lista.length && (valor === "sem" || lista.some(x => x.id === valor)) ? valor : "";
}
const finNadaAberto = fin => ![...PV.pagamentos.values()].some(p => p.financeiro === fin.id && pagamentoAberto(p));
const finBotaoNovo = (finId, forte = true) => `<button type="button" class="bt${forte ? " forte" : ""}" data-acao="fin-novo"${finId ? ` data-fin="${esc(finId)}"` : ""}>Novo pagamento</button>`;

function finLinha(p, fin, atrasado) {
  const id = esc(p.id), v = p.vencimento;
  const etq = [`<span class="etq${atrasado ? " vermelho" : ""}">${atrasado ? `venceu ${v.slice(8)}/${v.slice(5, 7)}` : esc(dataCurta(v))}</span>`,
    p.grupo ? `<span class="etq">${esc(nomeDoRotulo(fin, "grupos", p.grupo))}</span>` : "",
    p.categoria ? `<span class="etq">${esc(nomeDoRotulo(fin, "categorias", p.categoria))}</span>` : ""].join("");
  return `<div class="cartao fin-linha"><button type="button" class="fin-corpo" data-acao="fin-abrir" data-id="${id}">` +
    `<span class="fin-para">${esc(p.para)}</span><span class="fin-valor mono">${p.valor == null ? "sem valor" : reais(p.valor)}</span><span class="meta">${etq}</span></button>` +
    `<button type="button" class="bt" data-acao="fin-paguei" data-id="${id}">Paguei</button></div>`;
}
const finContaETotal = f => `${f.n} · ${totalFalado(f)}`;
/* As faixas de um financeiro. O filtro so vale para o financeiro escolhido sozinho. */
function secaoDoFinanceiro(fin, hoje) {
  const sozinho = finEscolhido() === fin.id;
  const faixas = faixasDoFinanceiro([...PV.pagamentos.values()], fin, hoje,
    sozinho ? { grupo: finFiltro(FIN.grupo, fin.grupos), categoria: finFiltro(FIN.categoria, fin.categorias) } : {});
  const linhas = (f, atrasado) => (f.n ? `<div class="fichas">${f.lista.map(p => finLinha(p, fin, atrasado)).join("")}</div>` : '<p class="sub">Nenhum.</p>');
  const faixa = (nome, titulo, f, atrasado) => `<section class="secao fin-faixa" data-secao="${nome}" data-fin="${esc(fin.id)}"><header><div class="esq"><h2>${titulo}</h2></div>` +
    `<span class="fin-total mono">${finContaETotal(f)}</span></header>${linhas(f, atrasado)}</section>`;
  const adiante = faixas.adiante.n ? `<div data-secao="fin-adiante" data-fin="${esc(fin.id)}">${secaoRecolhivel("fin-adiante-" + fin.id,
    `Mais adiante <span class="conta">${finContaETotal(faixas.adiante)}</span>`, linhas(faixas.adiante), false)}</div>` : "";
  return faixa("fin-atrasados", "Atrasados", faixas.atrasados, true) + faixa("fin-hoje", "Vencem hoje", faixas.hoje) +
    faixa("fin-semana", "Próximos 7 dias", faixas.semana) + adiante;
}
/* o que vai embaixo do nome: as faixas, ou o vazio. Com a leitura falhando, "nada" nao se sabe: so o aviso de cima */
function finCorpo(fin, hoje) {
  if (!finNadaAberto(fin)) return secaoDoFinanceiro(fin, hoje);
  return PV.pagamentosLidos ? `<div class="vazio" data-secao="fin-vazio" data-fin="${esc(fin.id)}"><p>Nada a pagar por aqui.</p>${finBotaoNovo(fin.id)}</div>` : "";
}
function finSeletor(lista, sel) {
  const pil = (id, nome) => `<button type="button" class="pilula" data-acao="fin-sel" data-fin="${esc(id)}" aria-pressed="${id === sel}">${esc(nome)}</button>`;
  return `<div class="trilho" role="group" aria-label="Financeiro">${pil("todos", "Todos")}${lista.map(f => pil(f.id, f.nome)).join("")}</div>`;
}
function finFiltros(fin) {
  const um = (itens, atual, acao, todos, sem) => (itens.length
    ? pilulas([["", todos], ...itens.map(x => [x.id, x.nome]), ["sem", sem]], finFiltro(atual, itens), acao) : "");
  return um(fin.grupos, FIN.grupo, "fin-grupo", "Todos os grupos", "Sem grupo") +
    um(fin.categorias, FIN.categoria, "fin-cat", "Todas as categorias", "Sem categoria");
}
function telaFinanceiro() {
  const lista = financeiros(), sel = finEscolhido(lista), hoje = diaISO(new Date(agora()));
  const um = sel === "todos" ? null : lista.find(f => f.id === sel);
  const aviso = PV.pagamentosLidos ? "" : `<div class="aviso">${FIN_LEITURA_FALHOU}</div>`;
  /* o botao de cima some quando o vazio ja tem o dele */
  const vazioTem = !lista.length || (um && finNadaAberto(um) && PV.pagamentosLidos);
  const cab = `<div class="fin-cab">${vazioTem ? "" : finBotaoNovo(um ? um.id : "")}<span class="fin-cab-lado"><button type="button" class="bt leve" data-acao="fin-gerir">Financeiros</button>` +
    `<button type="button" class="bt leve" data-acao="fin-lixo">${ICO.lixo}Lixo</button>${ajuda("financeiro")}</span></div>`;
  if (!lista.length) return aviso + cab + `<div class="vazio"><p>Nenhum financeiro. Crie um para começar.</p><button type="button" class="bt forte" data-acao="fin-gerir">Criar financeiro</button></div>`;
  const seletor = lista.length > 1 ? finSeletor(lista, sel) : "";
  if (um) return aviso + cab + seletor + finFiltros(um) + finCorpo(um, hoje);
  return aviso + cab + seletor + lista.map(f => `<section class="fin-bloco"><h2 class="fin-nome">${esc(f.nome)}</h2>${finCorpo(f, hoje)}</section>`).join("");
}

/* Paguei (da linha e da ficha): o brinde com Desfazer. Devolve "" ou o motivo da recusa: quem chamou mostra. */
function finPaguei(id, dia) {
  const r = marcarPago(id, dia);
  if (r.erro) return r.erro;
  botoesMudaram();  // a linha de baixo sobe para debaixo do dedo
  brinde(`Pago: “${PV.pagamentos.get(id).para}”.`, () => desfazerPago(id, r));
  return "";
}

registrarTela("financeiro", telaFinanceiro);
registrarAba("financeiro", "Financeiro", ICO.dinheiro, 6);
registrarAcoes({
  "fin-sel"(d) { FIN.sel = d.fin; FIN.grupo = ""; FIN.categoria = ""; desenhar(); },
  "fin-grupo"(d) { FIN.grupo = d.v || ""; desenhar(); },
  "fin-cat"(d) { FIN.categoria = d.v || ""; desenhar(); },
  "fin-novo"(d) { if (!toqueRepetido()) abrirPagamento(null, { financeiro: d.fin }); },
  "fin-abrir"(d) { if (!toqueRepetido() && d.id) abrirPagamento(d.id); },
  "fin-paguei"(d) {
    if (toqueRepetido() || !d.id) return;
    const erro = finPaguei(d.id);
    if (erro) brinde(erro);
    else desenhar();
  },
});
