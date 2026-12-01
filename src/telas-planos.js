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

/* ---------- toques ---------- */
const ACOES_PLANOS = {
  "virar-tarefa"(d) { if (!toqueRepetido()) abrirVirarTarefa(d.id); },
  vt(d) { escolherVirarTarefa({ modo: d.modo }); },
  async "ficha-virar-tarefa"(d) {
    await salvarItem(d.id);
    const it = PV.itens.get(d.id);
    if (it && it.lista === "passo") abrirVirarTarefa(d.id);
  },
};
const FORMS_PLANOS = {
  "vt-data"() {
    const VT = folhaAtual && folhaAtual.VT;
    if (VT) escolherVirarTarefa({ modo: "data", dia: valor("#vt-dia"), hora: valor("#vt-hora"), alarme: VT.alarme });
    return "folha";
  },
};
