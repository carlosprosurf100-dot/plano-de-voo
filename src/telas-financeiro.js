"use strict";
/* telas-financeiro.js: a aba Financeiro, com o que ha a pagar e o resumo do mes, e o cartao Financeiro do Hoje. As regras sao do pagamentos.js, os financeiros do
   financeiros.js, as gravacoes do financeiro-acoes.js e a ficha do ficha-pagamento.js. Todo texto do usuario passa
   por esc(). Cada financeiro tem o seu total: os totais nunca se somam. */

/* sel: o financeiro escolhido (null = o de sempre); grupo e categoria: "" = todos, um id, ou "sem". parte:
   "vencimentos" ou "resumo"; mes: o "AAAA-MM" do resumo ("" = o mes de hoje) */
const FIN = { sel: null, grupo: "", categoria: "", parte: "vencimentos", mes: "" };
const FIN_LEITURA_FALHOU = "Não consegui ler os pagamentos agora. O que aparece pode estar velho.";
const FIN_LEITURA_CORTADA = "A lista de pagamentos veio cortada: pode faltar conta aqui.";
/* "nada a pagar" e "zero" so se afirmam com a leitura inteira; o aviso diz qual das duas faltou */
const finLeituraInteira = () => PV.pagamentosLidos && PV.pagamentosInteiros;
const finAvisoDaLeitura = () => (!PV.pagamentosLidos ? FIN_LEITURA_FALHOU : PV.pagamentosInteiros ? "" : FIN_LEITURA_CORTADA);

registrarAjuda({
  financeiro: ["Financeiro", "As contas a pagar. Cada financeiro (Pessoal, Empresa...) tem o seu total, e eles nunca se somam. Atrasados, Vencem hoje e Próximos 7 dias aparecem sempre; o que vence depois fica em Mais adiante. Paguei marca a conta como paga (dá para desfazer). O app nunca paga nada: é só o seu controle."],
  financeiroresumo: ["Resumo do mês", "Quanto foi pago e quanto falta pagar das contas que vencem no mês, por categoria e por grupo. Cada financeiro tem o seu total, e eles nunca se somam. O que não tem valor é contado à parte. Atrasados de meses anteriores são as contas de antes deste mês que seguem em aberto."],
  financeirohoje: ["Financeiro no Hoje", "O que vence hoje e o que está atrasado, um financeiro por linha, cada um com o seu total. Toque para abrir. Sem nada para hoje, o cartão não aparece."],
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
/* o que vai embaixo do nome: as faixas, ou o vazio. Sem a leitura inteira, "nada" nao se sabe: so o aviso de cima */
function finCorpo(fin, hoje) {
  if (!finNadaAberto(fin)) return secaoDoFinanceiro(fin, hoje);
  return finLeituraInteira() ? `<div class="vazio" data-secao="fin-vazio" data-fin="${esc(fin.id)}"><p>Nada a pagar por aqui.</p>${finBotaoNovo(fin.id)}</div>` : "";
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
/* ---------- o resumo do mes ---------- */
const finMes = () => FIN.mes || diaISO(new Date(agora())).slice(0, 7);
/* o "AAAA-MM" n meses adiante (ou atras) */
function finMesMais(mes, n) {
  const [a, m] = mes.split("-").map(Number), d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}`;
}
function finNavMes(mes) {
  const [a, m] = mes.split("-").map(Number);
  const seta = (n, nome, sinal) => `<button type="button" class="bt" data-acao="fin-mes" data-mes="${finMesMais(mes, n)}" aria-label="${nome}">${sinal}</button>`;
  return `<div class="fin-mesnav">${seta(-1, "Mês anterior", "‹")}<b>${pcRotulo(a, m)}</b>${seta(1, "Próximo mês", "›")}${ajuda("financeiroresumo")}</div>`;
}
const finResSecao = (nome, fin, titulo, corpo) => `<section class="secao fin-res" data-secao="${nome}" data-fin="${esc(fin.id)}">` +
  `${titulo ? `<header><div class="esq"><h2>${titulo}</h2></div></header>` : ""}${corpo}</section>`;
const finResLinha = (nome, f) => `<div class="fin-res-linha"><span>${nome}</span> <span class="fin-total mono">${finContaETotal(f)}</span></div>`;
const finResRotulos = linhas => `<div class="cartao fin-res-lista">${linhas.map(l => `<div class="fin-res-rotulo"><span class="fin-para">${esc(l.nome)}</span> ` +
  `<span class="fin-res-valores mono"><span>Pago ${totalFalado(l.pago)}</span> <span>A pagar ${totalFalado(l.aPagar)}</span></span></div>`).join("")}</div>`;
function finLinhaPaga(p) {
  return `<div class="cartao fin-paga"><button type="button" class="fin-corpo" data-acao="fin-abrir" data-id="${esc(p.id)}"><span class="fin-para">${esc(p.para)}</span>` +
    `<span class="fin-valor mono">${p.valor == null ? "sem valor" : reais(p.valor)}</span><span class="meta"><span class="etq">pago ${p.pagoEm.slice(8)}/${p.pagoEm.slice(5, 7)}</span></span></button></div>`;
}
function finResumo(fin, mes, hoje) {
  const [a, m] = mes.split("-").map(Number), r = resumoDoMes([...PV.pagamentos.values()], fin, a, m, hoje);
  /* sem a leitura inteira, um mes sem nada nao se sabe se e zero */
  if (!finLeituraInteira() && !r.pago.n && !r.aPagar.n && !r.atrasadosAntes.n) return "";
  const pagos = r.pagos.length ? `<div data-secao="fin-res-pagos" data-fin="${esc(fin.id)}">${secaoRecolhivel("fin-pagos-" + fin.id,
    `Pagos em ${PC_MESES[m - 1].toLowerCase()} <span class="conta">${finContaETotal(r.pago)}</span>`, `<div class="fichas">${r.pagos.map(finLinhaPaga).join("")}</div>`, false)}</div>` : "";
  return finResSecao("fin-res-totais", fin, "", `<div class="cartao fin-res-lista">${finResLinha("Pago", r.pago)}${finResLinha("A pagar", r.aPagar)}</div>`) +
    (r.porCategoria.length ? finResSecao("fin-res-categorias", fin, "Por categoria", finResRotulos(r.porCategoria)) : "") +
    (fin.grupos.length && r.porGrupo.length ? finResSecao("fin-res-grupos", fin, "Por grupo", finResRotulos(r.porGrupo)) : "") +
    (r.atrasadosAntes.n ? finResSecao("fin-res-antes", fin, "", `<div class="cartao fin-res-lista">${finResLinha("Atrasados de meses anteriores", r.atrasadosAntes)}</div>`) : "") + pagos;
}

/* ---------- o cartao do Hoje ---------- */
/* os financeiros com algo para hoje ou atrasado, pelo que esta na memoria (com a leitura falhando, o ultimo lido) */
function finDoHoje() {
  const hoje = diaISO(new Date(agora())), pags = [...PV.pagamentos.values()];
  return financeiros().map(fin => ({ fin, faixas: faixasDoFinanceiro(pags, fin, hoje) })).filter(x => x.faixas.hoje.n || x.faixas.atrasados.n);
}
function blocoFinanceiroHoje() {
  const lista = finDoHoje();
  /* lista cortada: o cartao avisa mesmo sem nada no que veio (a conta de hoje pode ter ficado de fora) */
  if (!lista.length && !(PV.pagamentosLidos && !PV.pagamentosInteiros)) return "";
  const linha = (f, um, varios, classe = "") => (f.n ? `<span class="fin-hoje-conta mono${classe}">${plural(f.n, um, varios)} · ${totalFalado(f)}</span>` : "");
  const aviso = finAvisoDaLeitura() ? `<p class="sub">${finAvisoDaLeitura()}</p>` : "";
  return `<section class="aviso faixa fin-hoje" data-secao="financeiro-hoje"><div class="faixa-cab"><h2>Financeiro</h2>${ajuda("financeirohoje")}</div>${aviso}
    <div class="fichas">${lista.map(({ fin, faixas }) => `<button type="button" class="cartao fin-hoje-linha" data-acao="fin-ir" data-fin="${esc(fin.id)}"><b>${esc(fin.nome)}</b> ` +
      `${linha(faixas.hoje, "vence hoje", "vencem hoje")} ${linha(faixas.atrasados, "atrasado", "atrasados", " atrasado")}</button>`).join("")}</div></section>`;
}
/* muda quando muda o que o cartao diz: o dia, as contagens e os totais (entra na marcaDosHorarios do Hoje) */
function marcaDoFinanceiro() {
  const soma = f => `${f.n}:${f.total}:${f.semValor}`;
  return [diaISO(new Date(agora())), finAvisoDaLeitura(),
    ...finDoHoje().map(({ fin, faixas }) => `${fin.id}:${soma(faixas.hoje)}:${soma(faixas.atrasados)}`)].join("|");
}

function telaFinanceiro() {
  const lista = financeiros(), sel = finEscolhido(lista), hoje = diaISO(new Date(agora()));
  const um = sel === "todos" ? null : lista.find(f => f.id === sel);
  const aviso = finAvisoDaLeitura() ? `<div class="aviso">${finAvisoDaLeitura()}</div>` : "";
  /* o botao de cima some quando o vazio ja tem o dele */
  const noResumo = FIN.parte === "resumo" && lista.length > 0;
  const vazioTem = !lista.length || (!noResumo && um && finNadaAberto(um) && finLeituraInteira());
  const partes = lista.length ? pilulas([["vencimentos", "Vencimentos"], ["resumo", "Resumo do mês"]], FIN.parte, "fin-parte") : "";
  const importar = lista.length ? '<button type="button" class="bt leve" data-acao="fin-importar">Importar</button>' : "";
  const cab = `<div class="fin-cab">${vazioTem ? "" : finBotaoNovo(um ? um.id : "")}<span class="fin-cab-lado">${importar}<button type="button" class="bt leve" data-acao="fin-gerir">Financeiros</button>` +
    `<button type="button" class="bt leve" data-acao="fin-lixo">${ICO.lixo}Lixo</button>${ajuda("financeiro")}</span></div>`;
  if (!lista.length) return aviso + cab + `<div class="vazio"><p>Nenhum financeiro. Crie um para começar.</p><button type="button" class="bt forte" data-acao="fin-gerir">Criar financeiro</button></div>`;
  const seletor = lista.length > 1 ? finSeletor(lista, sel) : "";
  const comNome = corpo => lista.map(f => `<section class="fin-bloco"><h2 class="fin-nome">${esc(f.nome)}</h2>${corpo(f)}</section>`).join("");
  const topo = aviso + partes + cab + seletor;
  if (noResumo) {
    const mes = finMes();
    return topo + finNavMes(mes) + (um ? finResumo(um, mes, hoje) : comNome(f => finResumo(f, mes, hoje)));
  }
  if (um) return topo + finFiltros(um) + finCorpo(um, hoje);
  return topo + comNome(f => finCorpo(f, hoje));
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
  "fin-parte"(d) { FIN.parte = d.v === "resumo" ? "resumo" : "vencimentos"; desenhar(); },
  /* o mes de hoje volta a ser "": a tela segue o relogio na virada */
  "fin-mes"(d) { FIN.mes = d.mes === diaISO(new Date(agora())).slice(0, 7) ? "" : d.mes || ""; desenhar(); },
  "fin-ir"(d) {
    if (toqueRepetido() || !d.fin) return;
    Object.assign(FIN, { sel: d.fin, grupo: "", categoria: "", parte: "vencimentos" });
    botoesMudaram();  // o Paguei pode nascer debaixo do dedo
    navegar("financeiro");
  },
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
