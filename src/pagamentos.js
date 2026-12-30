"use strict";
/* Regras dos pagamentos (Financeiro), sem tela e sem rede (testadas em testes/pagamentos.test.mjs).

   - Dinheiro = centavos inteiros. valor null = "sem valor": conta na quantidade e fica fora da soma.
   - `ref` e a data nominal da conta; `vencimento` e a data que vale (antecipada no fim de semana).
   - Dados: { id, financeiro, para, valor, vencimento, ref, grupo, categoria, obs, rep, pagoEm, lixoEm, serie?,
     marcas?: { pago: ms }, criado, mudado }.
   - `fin` e o financeiro { id, nome, grupos, categorias }. Grupo ou categoria que saiu da lista conta
     como "sem".
   - Id do alarme = "pag:" + pagamento + ":" + vencimento. Atrasado nunca toca sozinho: so no dia do
     vencimento ou no dia para onde foi adiado. */

const FIN_HORA_PADRAO = "09:00";
const ERRO_DO_VALOR = "Escreva o valor em reais, como 1.234,56.";
const ID_DE_PAGAMENTO = /^pag:(.+):(\d{4}-\d{2}-\d{2})$/;

/* ---------- valor ---------- */
/* Centavos, ou null quando nao da para ler (ou nao e maior que zero). Com "," e "." o ultimo e o
   decimal; so com ".", grupos de 3 digitos sao milhar. */
function centavosDoTexto(t) {
  let c = NaN;
  if (typeof t === "number") c = Math.round(t * 100);
  else {
    const s = String(t ?? "").replace(/R\$/i, "").replace(/\s/g, "");
    let m = null;
    if (/^\d+$/.test(s)) m = [s, ""];
    else if (/^\d+,\d{1,2}$/.test(s)) m = s.split(",");
    else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) m = [s.replace(/\./g, ""), ""];
    else if (/^\d+\.\d{1,2}$/.test(s)) m = s.split(".");
    else if (/^[1-9]\d{0,2}(\.\d{3})+,\d{1,2}$/.test(s) || /^[1-9]\d{0,2}(,\d{3})+\.\d{1,2}$/.test(s)) {
      const corte = s.length - 1 - /\d*$/.exec(s)[0].length;
      m = [s.slice(0, corte).replace(/[.,]/g, ""), s.slice(corte + 1)];
    }
    if (m) c = Number(m[0]) * 100 + Number(m[1].padEnd(2, "0"));
  }
  return Number.isSafeInteger(c) && c > 0 ? c : null;
}
/* O campo Valor da ficha e da importacao: vazio e "sem valor"; texto ilegivel e erro. */
function valorDoCampo(t) {
  if (String(t ?? "").trim() === "") return { valor: null };
  const valor = centavosDoTexto(t);
  return valor === null ? { erro: ERRO_DO_VALOR } : { valor };
}
function reais(c) {
  const n = Math.abs(c), inteiros = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
  return `${c < 0 ? "-" : ""}R$ ${inteiros},${dois(n % 100)}`;
}
function totalFalado({ n, total, semValor }) {
  if (n && semValor >= n) return "sem valor";
  return reais(total) + (semValor ? ` + ${semValor} sem valor` : "");
}

/* ---------- datas e repeticao ---------- */
/* antecipa: sabado volta 1 dia, domingo volta 2 */
function vencimentoDe(ref, antecipa) {
  const volta = antecipa ? { 6: 1, 0: 2 }[diaDaSemana(ref)] : 0;
  return volta ? somarDias(ref, -volta) : ref;
}
/* A proxima data nominal. Dia que o mes nao tem vira o ultimo do mes. */
function proximaRef(rep, ref) {
  if (rep.tipo === "semana") return somarDias(ref, 7);
  let [a, m] = ref.split("-").map(Number);
  if (rep.tipo === "ano") { a++; m = rep.mes; }
  else if (++m > 12) { m = 1; a++; }
  return `${a}-${dois(m)}-${dois(Math.min(rep.dia, diasNoMes(a, m)))}`;
}
/* O pagamento seguinte da serie (null = nao repete). O id sai da serie e da data: dois aparelhos
   criam o mesmo. */
function proximoPagamento(p) {
  if (!p.rep) return null;
  const serie = p.serie || p.id, ref = proximaRef(p.rep, p.ref);
  return { id: `${serie}-${ref.replace(/-/g, "")}`, serie, financeiro: p.financeiro, para: p.para, valor: p.valor,
    vencimento: vencimentoDe(ref, p.rep.antecipa), ref, grupo: p.grupo, categoria: p.categoria, obs: p.obs,
    rep: copia(p.rep), pagoEm: null, lixoEm: null };
}

/* ---------- conferir ---------- */
const diaQueExiste = d => ehDataISO(d) && somarDias(d, 0) === d;  // 30/02 nao existe
function repeticaoDePagamentoValida(r) {
  if (!r) return true;
  if (r.tipo === "semana") return true;
  if (r.tipo === "mes") return inteiro(r.dia, 1, 31);
  return r.tipo === "ano" && inteiro(r.mes, 1, 12) && inteiro(r.dia, 1, 31);
}
/* "" quando pode gravar */
function erroDoPagamento(p, fin) {
  const para = String(p.para || "").trim();
  if (!para) return "Diga para quem é o pagamento.";
  if (para.length > 120) return "Use até 120 letras em Para.";
  if (!diaQueExiste(p.vencimento)) return "Escolha o dia do vencimento.";
  if (p.valor != null && !(Number.isSafeInteger(p.valor) && p.valor > 0)) return ERRO_DO_VALOR;
  if (!fin) return "Esse financeiro não existe.";
  if (p.grupo && !fin.grupos.some(g => g.id === p.grupo)) return "Esse grupo não existe neste financeiro.";
  if (p.categoria && !fin.categorias.some(c => c.id === p.categoria)) return "Essa categoria não existe neste financeiro.";
  if (!repeticaoDePagamentoValida(p.rep)) return "Repetição inválida.";
  if (String(p.obs || "").length > 2000) return "Use até 2000 letras na observação.";
  if (p.pagoEm && !diaQueExiste(p.pagoEm)) return "Data de pagamento inválida.";
  return "";
}
function parecemIguais(a, b) {
  const nome = p => semAcento(p.para).replace(/\s+/g, " ");
  return a.financeiro === b.financeiro && nome(a) === nome(b) && (a.valor ?? null) === (b.valor ?? null) && a.vencimento === b.vencimento;
}

/* ---------- faixas e resumo do mes ---------- */
const pagamentoAberto = p => !p.pagoEm && !p.lixoEm;
const rotuloValido = (id, lista) => lista.some(x => x.id === id) ? id : "sem";
const ordemDePagamento = (a, b) => a.vencimento.localeCompare(b.vencimento) || String(a.para).localeCompare(String(b.para), "pt-BR");
function somaDePagamentos(lista) {
  return { n: lista.length, total: lista.reduce((soma, p) => soma + (p.valor || 0), 0),
    semValor: lista.filter(p => p.valor == null).length, lista: [...lista].sort(ordemDePagamento) };
}
/* So os abertos deste financeiro. filtro.grupo e filtro.categoria: "" = todos, um id, ou "sem". */
function faixasDoFinanceiro(pags, fin, hoje, filtro = {}) {
  const abertos = pags.filter(p => p.financeiro === fin.id && pagamentoAberto(p)
    && (!filtro.grupo || rotuloValido(p.grupo, fin.grupos) === filtro.grupo)
    && (!filtro.categoria || rotuloValido(p.categoria, fin.categorias) === filtro.categoria));
  const seteDias = somarDias(hoje, 7);
  return {
    atrasados: somaDePagamentos(abertos.filter(p => p.vencimento < hoje)),
    hoje: somaDePagamentos(abertos.filter(p => p.vencimento === hoje)),
    semana: somaDePagamentos(abertos.filter(p => p.vencimento > hoje && p.vencimento <= seteDias)),
    adiante: somaDePagamentos(abertos.filter(p => p.vencimento > seteDias)),
  };
}
/* mes de 1 a 12. Pago e a pagar pelo vencimento no mes. */
function resumoDoMes(pags, fin, ano, mes, hoje) {
  const prefixo = `${ano}-${dois(mes)}`, dia1 = prefixo + "-01";
  const meus = pags.filter(p => p.financeiro === fin.id && !p.lixoEm);
  const doMes = meus.filter(p => p.vencimento.slice(0, 7) === prefixo);
  const pagos = doMes.filter(p => p.pagoEm), abertos = doMes.filter(p => !p.pagoEm);
  const porRotulo = (campo, rotulos, semNome) => [...rotulos, { id: "sem", nome: semNome }].map(({ id, nome }) => {
    const dele = p => rotuloValido(p[campo], rotulos) === id;
    return { id, nome, pago: somaDePagamentos(pagos.filter(dele)), aPagar: somaDePagamentos(abertos.filter(dele)) };
  }).filter(linha => linha.pago.n || linha.aPagar.n);
  const pago = somaDePagamentos(pagos);
  return { pago, aPagar: somaDePagamentos(abertos),
    porCategoria: porRotulo("categoria", fin.categorias, "Sem categoria"),
    porGrupo: porRotulo("grupo", fin.grupos, "Sem grupo"),
    atrasadosAntes: somaDePagamentos(meus.filter(p => !p.pagoEm && p.vencimento < dia1 && p.vencimento < hoje)),
    pagos: pago.lista };
}

/* ---------- alarme ---------- */
const idDoPagamento = (pid, venc) => `pag:${pid}:${venc}`;
function lerIdDoPagamento(s) {
  const m = ID_DE_PAGAMENTO.exec(String(s));
  return m ? { pagamento: m[1], vencimento: m[2] } : null;
}
/* momento = quando toca; depois do dia do vencimento o titulo diz que venceu */
function tituloDoPagamento(p, momento) {
  const v = p.vencimento;
  const quando = momento.slice(0, 10) > v ? `Venceu ${v.slice(8)}/${v.slice(5, 7)}` : "Vence hoje";
  return `${quando}: ${p.para}${p.valor == null ? "" : " · " + reais(p.valor)}`.slice(0, 120);
}
/* O que o aparelho deve armar: os abertos cujo momento (na hora escolhida, ou adiado) ainda vai chegar. */
function lembretesDePagamentos(pags, respostas, tipos, agoraMs, hora) {
  const out = [];
  for (const p of pags) {
    if (!pagamentoAberto(p)) continue;
    const id = idDoPagamento(p.id, p.vencimento);
    const { momento, visto } = momentoEfetivo(id, p.vencimento + "T" + (hora || FIN_HORA_PADRAO), respostas);
    const quando = msDoQuando(momento);
    if (visto || quando <= agoraMs) continue;
    out.push({ id, pagamento: p.id, vencimento: p.vencimento, titulo: tituloDoPagamento(p, momento),
      quando, quandoTexto: momento, alarme: assinaturaDoAlarme("lembrete"),
      plano: planoDoItem({ alarme: "lembrete" }, tipos), escolhido: 0 });
  }
  return out;
}
