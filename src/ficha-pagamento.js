"use strict";
/* ficha-pagamento.js: a folha de um pagamento (novo ou ja gravado). O que esta na tela mora em folha.P; as gravacoes
   sao do financeiro-acoes.js. O campo Vencimento mostra a data digitada (ref), nunca a antecipada; ao salvar um
   pagamento que ja existe, so vai o que ele mudou. */

const PAG_REPETIR = [["", "Não"], ["mes", "Todo mês"], ["semana", "Toda semana"], ["ano", "Todo ano"]];

registrarAjuda({
  pagamento: ["Pagamento", "Para quem, quanto e quando. O valor pode ficar em branco se você ainda não sabe: ele conta na quantidade e fica fora da soma. Pagamento não vira tarefa: não aparece na Agenda, nas listas nem na busca."],
  pagrepetir: ["Repetir", "Para contas que voltam. Ao marcar Paguei, a próxima é criada sozinha. Em Todo mês, dá para pagar na sexta antes quando o vencimento cair no sábado ou no domingo. Se o mês não tiver o dia, vale o último dia dele."],
});

/* o que a ficha mostra quando abre */
function pagCampos(p, finId) {
  if (!p) return { financeiro: finId, para: "", valor: "", data: "", rep: "", antecipa: true, grupo: "", categoria: "", obs: "" };
  return { financeiro: p.financeiro, para: p.para, valor: p.valor == null ? "" : reais(p.valor).replace("R$ ", ""), data: p.ref,
    rep: p.rep ? p.rep.tipo : "", antecipa: p.rep && p.rep.tipo === "mes" ? !!p.rep.antecipa : true,
    grupo: p.grupo || "", categoria: p.categoria || "", obs: p.obs || "" };
}
/* guarda o que esta digitado, para a folha se refazer sem perder nada */
function pagGuardar(P) {
  const E = P.E;
  for (const [campoE, sel] of [["financeiro", "#pag-fin"], ["para", "#pag-para"], ["valor", "#pag-valor"], ["data", "#pag-data"],
    ["grupo", "#pag-grupo"], ["categoria", "#pag-categoria"], ["obs", "#pag-obs"]]) if (temCampo(sel)) E[campoE] = valor(sel);
  if (temCampo("#pag-antecipa")) E.antecipa = marcado("#pag-antecipa");
  if (temCampo("#pag-dia")) P.dia = valor("#pag-dia");
}
/* "Cai num sábado: vence sex, 08/01." */
function pagDica(E) {
  if (E.rep !== "mes" || !E.antecipa || !diaQueExiste(E.data)) return "";
  const venc = vencimentoDe(E.data, true);
  return venc === E.data ? "" : `Cai num ${diaDaSemana(E.data) === 6 ? "sábado" : "domingo"}: vence ${dataDoAviso(venc)}.`;
}
function pagDesenhar(P) {
  const atual = P.id ? PV.pagamentos.get(P.id) : null;
  const cab = cabecalhoFolha(P.id ? "Pagamento" : "Novo pagamento", "pagamento");
  if (P.id && !atual) return cab + vazio("Não está mais aqui", "Este pagamento foi apagado em outro aparelho.") + rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Fechar</button>');
  const E = P.E, lista = financeiros(), fin = financeiro(E.financeiro), hoje = diaISO(new Date(agora()));
  const opcoes = (itens, sel) => itens.map(([v, t]) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(t)}</option>`).join("");
  const rotulos = (itens, sel, id, rotulo, sem) => (itens && itens.length
    ? campo(rotulo, `<select id="${id}">${opcoes([["", sem], ...itens.map(x => [x.id, x.nome])], sel)}</select>`) : "");
  const pago = atual && atual.pagoEm, id = esc(P.id || "");
  const corpo = [
    lista.length > 1 ? campo("Financeiro", `<select id="pag-fin">${opcoes(lista.map(f => [f.id, f.nome]), E.financeiro)}</select>`) : "",
    campo("Para", `<input type="text" id="pag-para" maxlength="120" autocomplete="off" value="${esc(E.para)}"${P.id ? "" : " data-foco"}>`),
    campo("Valor", `<input type="text" id="pag-valor" inputmode="decimal" autocomplete="off" placeholder="Em branco: sem valor" value="${esc(E.valor)}">`),
    campo("Vencimento", `<input type="date" id="pag-data" value="${esc(E.data)}">`),
    campo("Repetir", pilulas(PAG_REPETIR, E.rep, "pag-rep"), "pagrepetir"),
    E.rep === "mes" ? `<label class="fin-marcar"><input type="checkbox" id="pag-antecipa"${E.antecipa ? " checked" : ""}> Se cair no fim de semana, pagar na sexta antes</label>` : "",
    `<p class="sub" id="pag-dica" role="status">${esc(pagDica(E))}</p>`,
    rotulos(fin && fin.grupos, E.grupo, "pag-grupo", "Grupo", "Sem grupo"),
    rotulos(fin && fin.categorias, E.categoria, "pag-categoria", "Categoria", "Sem categoria"),
    campo("Observação", `<textarea id="pag-obs" maxlength="2000">${esc(E.obs)}</textarea>`),
    pago ? `<p class="sub">Pago em ${esc(dataCurta(pago))}.</p>` : P.id ? campo("Dia do pagamento", `<input type="date" id="pag-dia" max="${hoje}" value="${esc(P.dia || hoje)}">`) : "",
    P.erro ? `<p class="aviso" id="pag-erro" role="alert">${esc(P.erro)}</p>` : "",
  ].join("");
  const lixo = P.id ? `<button type="button" class="bt perigo" data-acao="pag-lixo" data-id="${id}">${ICO.lixo}Lixo</button>` : "<span></span>";
  const marcar = !P.id ? "" : pago ? `<button type="button" class="bt" data-acao="pag-nao-pago">Não foi pago</button>` : `<button type="button" class="bt" data-acao="pag-paguei">Paguei</button>`;
  return cab + `<div class="ficha-corpo">${corpo}</div><div class="rodape entre">${lixo}<span class="lado">${marcar}<button type="button" class="bt forte" data-acao="pag-salvar">Salvar</button></span></div>`;
}

/* id null = um novo, no financeiro pedido (ou no primeiro) */
function abrirPagamento(id, { financeiro: finId } = {}) {
  const p = id ? PV.pagamentos.get(id) : null;
  if (id && !p) { brinde("Esse pagamento não existe."); return false; }
  const lista = financeiros(), novoEm = lista.some(f => f.id === finId) ? finId : lista.length ? lista[0].id : "";
  const E = pagCampos(p, novoEm);
  const P = { id: id || null, E, abriu: pagCampos(p, novoEm), dia: "", erro: "" };
  botoesMudaram();
  abrirFolha({ P, cheia: true, classe: "pagamento", guardar() { pagGuardar(P); }, desenhar: () => pagDesenhar(P) });
  return true;
}
const pagAberta = () => (folhaAtual && folhaAtual.P ? folhaAtual.P : null);
function pagErro(P, texto) {
  botoesMudaram();  // a folha refeita pode trocar Paguei por Nao foi pago debaixo do dedo
  P.erro = texto;
  redesenharFolha("#nenhum");
  const el = document.getElementById("pag-erro");
  if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
}
/* Grava o que esta na ficha. false = recusado (o motivo fica na ficha). */
function pagGravar(P) {
  pagGuardar(P);
  const E = P.E, lido = valorDoCampo(E.valor);
  if (lido.erro) { pagErro(P, lido.erro); return false; }
  const campos = { financeiro: E.financeiro, para: E.para, valor: lido.valor, data: E.data,
    rep: E.rep ? { tipo: E.rep, antecipa: E.antecipa } : null, grupo: E.grupo || null, categoria: E.categoria || null, obs: E.obs };
  let erro;
  if (!P.id) erro = novoPagamento(campos).erro;
  else {
    /* so o que ele mudou: o que veio de outro aparelho com a ficha aberta continua */
    const mudou = (...nomes) => nomes.some(n => E[n] !== P.abriu[n]);
    for (const [nome, ...de] of [["financeiro", "financeiro"], ["para", "para"], ["valor", "valor"], ["data", "data"], ["rep", "rep", "antecipa"],
      ["grupo", "grupo"], ["categoria", "categoria"], ["obs", "obs"]]) if (!mudou(...de)) delete campos[nome];
    erro = mudarPagamento(P.id, campos);
  }
  if (erro) pagErro(P, erro);
  else P.abriu = Object.assign({}, E);  // ja gravado: o proximo Salvar so manda o que mudar daqui em diante
  return !erro;
}
/* Os botoes que fecham a ficha: sem a trava, o segundo toque cairia no Paguei da linha de baixo */
function pagFechar() {
  botoesMudaram();
  fecharFolha();
}

registrarAcoes({
  "pag-rep"(d) {
    const P = pagAberta();
    if (!P) return;
    pagGuardar(P);
    P.E.rep = d.v || "";
    redesenharFolha("#nenhum");
  },
  "pag-salvar"() {
    const P = pagAberta();
    if (P && !toqueRepetido() && pagGravar(P)) pagFechar();
  },
  "pag-paguei"() {
    const P = pagAberta();
    if (!P || toqueRepetido() || !pagGravar(P)) return;
    const erro = finPaguei(P.id, P.dia || undefined);
    if (erro) pagErro(P, erro);
    else pagFechar();
  },
  "pag-nao-pago"() {
    const P = pagAberta();
    if (!P || toqueRepetido() || !pagGravar(P)) return;
    naoFoiPago(P.id);
    pagFechar();
    brinde("Voltou para a pagar.");
  },
  "pag-lixo"() {
    const P = pagAberta(), p = P && PV.pagamentos.get(P.id);
    if (!p || toqueRepetido()) return;
    const id = P.id;
    pagamentoParaOLixo(id);
    pagFechar();
    brinde(`“${p.para}” foi para o lixo.`, () => tirarPagamentoDoLixo(id));
  },
});

/* Trocar o financeiro refaz a folha (os grupos sao dele); a data e a caixa so refazem a dica, sem tirar o foco do
   campo em que ele digita */
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("change", ev => {
  const el = ev.target, P = pagAberta();
  if (!P || !el || !/^pag-(fin|data|antecipa)$/.test(el.id || "")) return;
  pagGuardar(P);
  if (el.id === "pag-fin") { P.E.grupo = ""; P.E.categoria = ""; return redesenharFolha("#pag-fin"); }
  const dica = document.getElementById("pag-dica");
  if (dica) dica.textContent = pagDica(P.E);
});
