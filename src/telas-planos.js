"use strict";
/* As telas e folhas dos planos de voo. As regras moram em planos.js; aqui so se desenha, se grava e
   se responde aos toques. Todo texto do usuario passa por esc().

   Uma folha pode ficar aberta enquanto outro aparelho muda os dados: antes de gravar, busca-se o item
   ou o plano de novo. E, logo depois de os botoes mudarem de lugar, os toques nao contam
   (toqueRepetido, em telas-avisos.js): o segundo toque de um toque duplo valeria para outra coisa. */

const botoesMudaram = () => { botoesMudaramEm = agora(); };

/* ---------- passo -> tarefa ---------- */
/* voltar: o que abrir quando esta folha fechar (por exemplo, a folha da vez da escala). */
function abrirVirarTarefa(id, { voltar } = {}) {
  const it = PV.itens.get(id);
  if (!it || it.lista !== "passo" || it.feitoEm) { brinde(PASSO_MUDOU); return voltar ? voltar() : desenhar(); }
  botoesMudaram();
  const escolha = (modo, ico, titulo, sub) => `<button class="escolha" data-acao="vt" data-modo="${modo}">${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  abrirFolha({
    VT: { id, alarme: "lembrete" },
    aoFechar: voltar,
    desenhar() {
      return cabecalho("Virar tarefa", "virartarefa") + `<p style="overflow-wrap:anywhere"><b>${esc((PV.itens.get(id) || it).titulo)}</b></p>
        <div class="escolhas">${escolha("sem", ICO.acoes, "Sem data", "Vai para Próximas ações")}${escolha("hoje", ICO.hoje, "Para hoje", "Entra em Hoje, sem tocar")}</div>
        <form data-form="vt-data" autocomplete="off" style="display:flex;flex-direction:column;gap:10px">
          <div class="linha2"><label class="campo"><span class="rotulo">Dia</span><input type="date" id="vt-dia" min="${diaISO()}"></label>
            <label class="campo"><span class="rotulo">Hora (opcional)</span><input type="time" id="vt-hora"></label></div>
          <p class="sub">Só o dia: entra em Hoje nessa data, sem tocar. Com hora, toca.</p>
          ${caixaTipo("vt", this.VT.alarme, true)}
          <div class="rodape"><button class="bt forte" type="submit">Virar tarefa com data</button></div></form>`;
    },
  });
}
function fazerVirarTarefa(id, escolha) {
  const it = PV.itens.get(id), erro = virarTarefa(it, escolha);
  if (erro) { brinde(erro); return false; }
  Banco.item(it);
  brinde(it.quando ? `Virou lembrete: toca ${quandoCurto(it.quando)}.` : it.dia ? `Virou tarefa para ${dataCurta(it.dia)}. Não toca.`
    : it.hoje ? "Virou tarefa e entrou em Hoje." : "Virou tarefa, sem data.", () => {
    const x = acharItem(id);
    if (!x || x.lista !== "proximas" || x.feitoEm) return brinde("Esta tarefa já mudou. Nada foi desfeito.");
    voltarAPasso(x);
    Banco.item(x);
  });
  return true;
}
/* Um erro de data mantem a folha aberta; se o passo mudou em outro lugar, ela fecha. */
function escolherVirarTarefa(escolha) {
  const VT = folhaAtual && folhaAtual.VT;
  if (!VT || toqueRepetido()) return;
  const it = PV.itens.get(VT.id), mudou = !it || it.lista !== "passo" || it.feitoEm;
  if (!fazerVirarTarefa(VT.id, escolha) && !mudou) return;
  botoesMudaram();
  fecharFolha();
}

/* ---------- planos que chegam em outro ---------- */
/* Muda um plano a partir da versao mais nova: a copia do assistente, se for ele que esta aberto. */
function mudarPlano(id, fn) {
  const W = assistenteAberto();
  if (W && !W.saiu && W.p.id === id) {
    lerCamposDoAssistente(W);
    fn(W.p);
    gravarAssistente(W);
    redesenharFolha("#nenhum");
    return true;
  }
  const atual = PV.planos.get(id);
  if (!atual) { brinde("Este plano não existe mais."); return false; }
  const p = copia(atual);
  fn(p);
  Banco.plano(p);
  desenhar();
  if (W && !W.saiu) { lerCamposDoAssistente(W); redesenharFolha("#nenhum"); }  // o assistente mostra os planos que chegam
  return true;
}
const diaMes = iso => { const [a, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}${Number(a) !== new Date().getFullYear() ? "/" + a.slice(2) : ""}`; };
const textoDaEstimativa = data => `estimativa ${diaMes(data)}${data < diaISO() ? ", já passou" : ""}`;
const situacaoDoPlano = p => (p.estado === "pousou" ? "pousou" : p.estado === "rascunho" ? `rascunho, ${plural(p.escalas.length, "escala", "escalas")}` : `em voo, ${Math.round(progressoDoPlano(p) * 100)}% do caminho`);
/* A linha de um plano que chega. Com paiId, mostra tambem o botao de desligar. */
function linhaDoVoo(q, paiId, escalaId) {
  return `<div class="voo ${q.estado === "pousou" ? "pousou" : q.estado === "rascunho" ? "rascunho" : ""}">${ICO.planos}<button type="button" class="abrir" data-acao="voo-abrir" data-id="${esc(q.id)}"><b>${esc(q.destino)}</b><small>${situacaoDoPlano(q)}</small></button>${
    paiId ? `<button type="button" class="bt leve" data-acao="voo-desligar" data-id="${esc(q.id)}" data-de="${esc(paiId)}" data-escala="${esc(escalaId || "")}">Desligar</button>` : ""}</div>`;
}
function criarVoo(planoId, escalaId, nome) {
  const pai = PV.planos.get(planoId);
  const q = comoRascunho(novoPlano({ estado: "rascunho", destino: nome, rumo: (pai && pai.rumo) || "", chega: [{ plano: planoId, escala: escalaId || null }] }));
  Banco.plano(q);
  return q;
}
const ligadoEm = (q, planoId, escalaId) => ondeChega(q).some(o => o.plano.id === planoId && (o.escala ? o.escala.id : null) === (escalaId || null));
const planosParaLigar = (planoId, escalaId) => [...PV.planos.values()]
  .filter(q => q.estado !== "pousou" && !formariaCirculo(q.id, planoId) && !ligadoEm(q, planoId, escalaId))
  .sort((a, b) => a.destino.localeCompare(b.destino, "pt-BR"));
/* Confere tudo de novo na hora: os dados podem ter mudado com a folha aberta. */
function ligarPlano(id, planoId, escalaId) {
  const q = PV.planos.get(id), pai = PV.planos.get(planoId);
  const erro = !q || !pai || q.estado === "pousou" ? "Este plano já pousou ou não existe mais."
    : escalaId && !escalaValida(pai, escalaId) ? "Esta escala não existe mais."
    : formariaCirculo(id, planoId) ? "Esta ligação formaria um círculo." : "";
  if (erro) { brinde(erro); return false; }
  if (ligadoEm(q, planoId, escalaId)) return true;
  return mudarPlano(id, p => { p.chega = chegadas(p).concat({ plano: planoId, escala: escalaId || null }); });
}
function desligarPlano(id, planoId, escalaId) {
  const pai = PV.planos.get(planoId), q = PV.planos.get(id);
  if (!pai || !q || !ligadoEm(q, planoId, escalaId)) return desenhar();
  mudarPlano(id, p => { p.chega = chegadas(p).filter(c => c.plano !== planoId || escalaValida(pai, c.escala) !== (escalaId || null)); });
  brinde("Ligação desfeita. O plano continua existindo.", () => ligarPlano(id, planoId, escalaId));
}
/* Rascunho continua no assistente (dentro do que estiver aberto); os outros abrem na tela deles. */
function abrirPlano(id) {
  const p = PV.planos.get(id), W = assistenteAberto();
  if (!p) { brinde("Este plano não existe mais."); return desenhar(); }
  if (p.estado === "rascunho") {
    if (!W) return abrirAssistente({ planoId: id, tela: T.rota === "planos" ? T.planoAberto : null });
    guardarAssistente({ criar: true });
    const volta = [...W.volta, W.p.id], k = volta.indexOf(id);
    W.saiu = true;
    return abrirAssistente({ planoId: id, volta: k < 0 ? volta : volta.slice(0, k), tela: W.tela });
  }
  if (folhaAtual) fecharFolha();
  T.planoAberto = id;
  navegarParaPlano();
}
/* Folha "Outro plano antes": cria um plano que chega naquele ponto ou liga um que ja existe.
   volta e tela: para o assistente do plano novo. voltar: o que abrir depois de ligar ou desistir. */
function abrirOutroPlano(planoId, escalaId, { volta = [], tela = null, voltar } = {}) {
  botoesMudaram();
  abrirFolha({
    OP: { planoId, escalaId: escalaId || null, volta, tela },
    aoFechar: voltar,
    desenhar() {
      const pai = PV.planos.get(planoId), escala = pai && pai.escalas.find(e => e.id === escalaId);
      if (!pai) return cabecalho("Outro plano antes") + vazio("Este plano não existe mais", "Ele foi apagado em outro aparelho.");
      const outros = planosParaLigar(planoId, escalaId);
      return cabecalho("Outro plano antes", "convergencia") + `<p class="sub">Ele vai chegar em “${esc(escala ? escala.nome : pai.destino)}”.</p>
        <form data-form="op-criar" autocomplete="off" class="col"><label class="campo"><span class="rotulo">O que precisa de um plano próprio?</span><input type="text" id="op-nome" data-foco placeholder="Ex.: fornecedor escolhido"></label>
          <div class="rodape"><button class="bt forte" type="submit">Criar o plano</button></div></form>
        <div class="rotulo">Ou ligar um que já existe</div>
        ${outros.length ? `<div class="escolhas">${outros.map(q => `<button class="escolha" data-acao="op-ligar" data-id="${esc(q.id)}">${ICO.planos}<span><b>${esc(q.destino)}</b><small>${situacaoDoPlano(q)}</small></span></button>`).join("")}</div>`
          : '<p class="sub">Nenhum outro plano pode chegar aqui sem formar um círculo.</p>'}`;
    },
  });
}
/* Os passos vao para o lixo, e o item de origem volta para onde estava (no rascunho, ele nem saiu de la).
   As tarefas ficam nas listas. A ligacao fica no plano que chega: os outros planos nao mudam. */
function apagarPlanoInteiro(id) {
  const p = PV.planos.get(id);
  if (!p) return;
  for (const i of acoesDoPlano(id)) if (i.lista === "passo") { i.lista = "lixo"; Banco.item(i); }
  const origem = p.estado !== "rascunho" && p.origem && acharItem(p.origem);
  if (origem && devolverDoPlano(origem, id)) Banco.item(origem);
  Banco.apagarPlano(id);
  if (T.planoAberto === id) T.planoAberto = null;
}

function pedirParaApagarPlano(id) {
  const p = PV.planos.get(id);
  if (!p) return;
  const passos = acoesDoPlano(id).filter(i => i.lista === "passo").length, chegam = planosQueChegam(id).length;
  const origem = p.origem && acharItem(p.origem);
  confirmar(["Apagar este plano de voo?",
    passos ? `${plural(passos, "passo vai", "passos vão")} para o Lixo.` : "",
    "As tarefas continuam nas suas listas.",
    origem && origem.plano === id && origem.antes ? `“${origem.titulo}” volta para onde estava.` : "",
    chegam ? `${plural(chegam, "plano que chega aqui continua, separado", "planos que chegam aqui continuam, separados")}.` : "",
  ].filter(Boolean).join(" "), "Apagar plano", () => { apagarPlanoInteiro(id); desenhar(); brinde("Plano apagado."); });
}

/* ---------- toques ---------- */
const ACOES_PLANOS = {
  "virar-tarefa"(d) { if (!toqueRepetido()) abrirVirarTarefa(d.id); },
  vt(d) { escolherVirarTarefa({ modo: d.modo }); },
  "voo-abrir"(d) { if (!toqueRepetido()) abrirPlano(d.id); },
  "voo-desligar"(d) { if (!toqueRepetido()) { desligarPlano(d.id, d.de, d.escala || null); botoesMudaram(); } },
  "op-ligar"(d) {
    const OP = folhaAtual && folhaAtual.OP;
    if (!OP || toqueRepetido() || !ligarPlano(d.id, OP.planoId, OP.escalaId)) return;
    botoesMudaram();
    fecharFolha();
    brinde("Plano ligado. Ele agora chega aqui.");
  },
  /* na Ficha: primeiro salva o que ele escreveu */
  async "ficha-virar-tarefa"(d) {
    if (!(await salvarItem(d.id))) return;
    const it = PV.itens.get(d.id);
    if (it && it.lista === "passo") abrirVirarTarefa(d.id);
  },
  async "ficha-virar-plano"(d) { if (await salvarItem(d.id)) virarPlano(d.id); },
  async "ficha-abrir-plano"(d) { if (await salvarItem(d.id)) abrirPlano(d.plano); },
};
const FORMS_PLANOS = {
  "op-criar"() {
    const OP = folhaAtual && folhaAtual.OP, nome = valor("#op-nome").trim();
    if (!OP || toqueRepetido()) return "folha";
    if (!nome) { brinde("Diga o que precisa de um plano próprio."); return "folha"; }
    if (!PV.planos.has(OP.planoId)) { brinde("Este plano não existe mais."); return "folha"; }
    const q = criarVoo(OP.planoId, OP.escalaId, nome);
    abrirAssistente({ planoId: q.id, volta: OP.volta, tela: OP.tela });
    return "folha";
  },
  "vt-data"() {
    const VT = folhaAtual && folhaAtual.VT;
    if (VT) escolherVirarTarefa({ modo: "data", dia: valor("#vt-dia"), hora: valor("#vt-hora"), alarme: VT.alarme });
    return "folha";
  },
};
