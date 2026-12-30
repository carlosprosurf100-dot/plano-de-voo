"use strict";
/* Toda gravacao de pagamento: criar, editar, Paguei/Desfazer/Nao foi pago e o Lixo (do pagamento e do financeiro).
   Cada funcao devolve o resultado e nao mexe na tela. Pagamento nunca vai para os itens.
   marcas.pago = quando o "pago" foi mudado por ultimo: a resposta do celular dada antes disso nao vale mais. */

const ERRO_SEM_PAGAMENTO = "Esse pagamento não existe.";
const pagamentoGuardado = id => copia(PV.pagamentos.get(id) || null);

/* Os campos da ficha (data = a data digitada) viram os dados do pagamento. `antes` = o que se edita. */
function dadosDoPagamento(campos, antes) {
  const fin = financeiro(campos.financeiro), data = String(campos.data || "");
  let rep = null, vencimento = data;
  if (campos.rep) {
    const tipo = campos.rep.tipo;
    /* sem trocar a data, o dia da serie fica: 28/02 de uma conta do dia 31 nao vira dia 28 */
    const mesma = antes && antes.rep && antes.rep.tipo === tipo && antes.ref === data ? antes.rep : null;
    const [, mes, dia] = data.split("-").map(Number);
    rep = tipo === "mes" ? { tipo, dia: mesma ? mesma.dia : dia, antecipa: !!campos.rep.antecipa }
      : tipo === "ano" ? { tipo, mes: mesma ? mesma.mes : mes, dia: mesma ? mesma.dia : dia }
      : { tipo };
    if (tipo === "mes" && rep.antecipa && diaQueExiste(data)) vencimento = vencimentoDe(data, true);
  }
  return Object.assign({ financeiro: campos.financeiro, para: String(campos.para || "").trim(), valor: campos.valor ?? null,
    vencimento, ref: data }, semRotuloQueSaiu(campos, fin), { obs: String(campos.obs || ""), rep });
}
/* Grupo ou categoria que saiu do financeiro vira nenhum (antes de conferir: editar um antigo nao pode falhar por isso). */
function semRotuloQueSaiu(p, fin) {
  const vale = (id, lista) => (id && (!fin || lista.some(x => x.id === id)) ? id : null);
  return { grupo: vale(p.grupo, fin && fin.grupos), categoria: vale(p.categoria, fin && fin.categorias) };
}

function novoPagamento(campos) {
  const p = dadosDoPagamento(campos), erro = erroDoPagamento(p, financeiro(p.financeiro));
  if (erro) return { erro };
  garantirFinanceiro(p.financeiro);
  const id = novoId();
  Banco.pagamento(Object.assign({ id }, p, { pagoEm: null, lixoEm: null, criado: agora(), mudado: agora() }));
  return { id };
}
/* campos: so o que mudou basta; o resto fica como esta */
function mudarPagamento(id, campos) {
  const antes = pagamentoGuardado(id);
  if (!antes) return ERRO_SEM_PAGAMENTO;
  const p = dadosDoPagamento(Object.assign({}, antes, { data: antes.ref }, campos), antes);
  const erro = erroDoPagamento(p, financeiro(p.financeiro));
  if (erro) return erro;
  garantirFinanceiro(p.financeiro);
  Banco.pagamento(Object.assign(antes, p));
  return "";
}

/* ---------- pago ---------- */
function gravarPago(p, pagoEm) {
  p.pagoEm = pagoEm;
  p.marcas = Object.assign({}, p.marcas, { pago: agora() });
  Banco.pagamento(p);
}
function marcarPago(id, dia = diaISO(new Date(agora()))) {
  const p = pagamentoGuardado(id);
  if (!p || p.lixoEm) return { erro: ERRO_SEM_PAGAMENTO };
  if (p.pagoEm) return { erro: "Esse pagamento já está pago." };
  if (!diaQueExiste(dia)) return { erro: "Data de pagamento inválida." };
  if (dia > diaISO(new Date(agora()))) return { erro: "O dia do pagamento não pode ser depois de hoje." };
  gravarPago(p, dia);
  const prox = proximoPagamento(p);
  if (!prox) return { proximo: null, criou: false };
  const criou = !PV.pagamentos.has(prox.id);
  Banco.criarPagamento(Object.assign(prox, semRotuloQueSaiu(prox, financeiro(prox.financeiro)), { criado: agora(), mudado: agora() }));
  return { proximo: prox.id, criou };
}
/* o Desfazer do brinde: apaga o seguinte so se foi este Paguei que o criou */
function desfazerPago(id, { proximo, criou } = {}) {
  const p = pagamentoGuardado(id);
  if (!p) return;
  gravarPago(p, null);
  if (criou && proximo) Banco.apagarPagamento(proximo);
}
function naoFoiPago(id) {
  const p = pagamentoGuardado(id);
  if (p) gravarPago(p, null);
}

/* "Paguei" respondido na notificacao vira pago, no dia em que foi respondido. So com o banco recem-lido: gravar por
   cima de uma copia velha desfaria o que mudou em outro aparelho. Resposta dada antes da ultima mudanca do "pago"
   (marcas.pago) nao vale mais: e assim que o Desfazer e o "Nao foi pago" ficam de pe. */
function aplicarPagosDoCelular(agoraMs) {
  if (!Banco.dadosFrescos() || !PV.pagamentosLidos) return 0;
  let n = 0;
  for (const r of [...PV.respostas.values()]) {
    if (r.resposta !== "feito") continue;
    const lido = lerIdDoPagamento(r.item), p = lido && PV.pagamentos.get(lido.pagamento);
    if (!p || !pagamentoAberto(p) || p.vencimento !== lido.vencimento || r.em <= ((p.marcas && p.marcas.pago) || 0)) continue;
    if (!marcarPago(p.id, diaISO(new Date(r.em))).erro) n++;
  }
  return n;
}

/* ---------- Lixo ---------- */
function gravarLixoDoPagamento(id, lixoEm) {
  const p = pagamentoGuardado(id);
  if (p) Banco.pagamento(Object.assign(p, { lixoEm }));
}
const pagamentoParaOLixo = id => gravarLixoDoPagamento(id, agora());
const tirarPagamentoDoLixo = id => gravarLixoDoPagamento(id, null);
const apagarPagamentoDeVez = id => Banco.apagarPagamento(id);
const pagamentosDoFinanceiro = finId => [...PV.pagamentos.values()].filter(p => p.financeiro === finId);
const pagamentosNoLixo = () => copia([...PV.pagamentos.values()].filter(p => p.lixoEm).sort((a, b) => b.lixoEm - a.lixoEm));

/* os que a folha do Lixo lista um a um: so os de financeiro vivo; os outros voltam (ou somem) com o financeiro */
const pagamentosSoltosNoLixo = () => pagamentosNoLixo().filter(p => financeiro(p.financeiro));

/* O financeiro e os pagamentos dele vao com o mesmo lixoEm: e por ele que voltam juntos. */
function financeiroParaOLixo(finId) {
  const f = financeiro(finId);
  if (!f) return 0;
  const lixoEm = agora(), dele = pagamentosDoFinanceiro(finId).filter(p => !p.lixoEm);
  Banco.emLote(() => {
    gravarFinanceiro(Object.assign(f, { lixoEm }));
    dele.forEach(p => gravarLixoDoPagamento(p.id, lixoEm));
  });
  return dele.length;
}
function tirarFinanceiroDoLixo(finId) {
  const f = financeirosNoLixo().find(x => x.id === finId);
  if (!f) return;
  const dele = pagamentosDoFinanceiro(finId).filter(p => p.lixoEm === f.lixoEm);
  delete f.lixoEm;
  Banco.emLote(() => {
    gravarFinanceiro(f);
    dele.forEach(p => gravarLixoDoPagamento(p.id, null));
  });
}
function apagarFinanceiroDeVez(finId) {
  const dele = pagamentosDoFinanceiro(finId);
  Banco.emLote(() => {
    Banco.cfg({ ["fin." + finId]: null });
    dele.forEach(p => Banco.apagarPagamento(p.id));
  });
  return dele.length;
}
