"use strict";
/* telas-antecipados.js: o bloco "Avisos antecipados" do Hoje, a folha de Adiar aviso e o Ja vi. As regras sao do
   antecipados.js. A resposta vai pelo Banco.resposta (aplicar falso): a tarefa nunca conclui, anda nem muda de data. */

/* o aviso que esta na tela para esta tarefa (chegou e nao foi visto), ou null */
function aaAvisoDaTarefa(id) {
  const it = acharItem(id), x = it && avisosDoHoje([it], PV.respostas, agora())[0];
  return x ? x.aviso : null;
}
function aaLinha({ item, aviso, faltam }) {
  const id = esc(item.id), bt = (acao, rotulo, forte = false) => `<button type="button" class="bt${forte ? " forte" : ""}" data-acao="${acao}" data-id="${id}">${rotulo}</button>`;
  return `<div class="cartao nc-linha"><button type="button" class="fim-titulo" data-acao="editar" data-id="${id}">${esc(item.titulo) || '<span class="apagado">(sem título)</span>'}</button>
    <span class="meta"><span class="etq amb">${faltam === 1 ? "amanhã" : `em ${faltam} dias`} · ${esc(dataDoAviso(aviso.ancora.slice(0, 10)))}</span></span>
    <div class="av-botoes">${podeAdiarAviso(aviso, agora()) ? bt("aa-adiar", "Adiar aviso") : ""}${bt("aa-abrir", "Abrir tarefa")}${bt("aa-visto", "Já vi", true)}</div></div>`;
}
function blocoAvisosAntecipados() {
  const lista = avisosDoHoje([...PV.itens.values()], PV.respostas, agora());
  if (!lista.length) return "";
  return `<section class="aviso faixa avisos-antecipados" data-secao="avisos-antecipados"><div class="faixa-cab"><h2>Avisos antecipados</h2>${ajuda("avisosantecipados")}</div>
    <div class="fichas">${lista.map(aaLinha).join("")}</div></section>`;
}

/* ---------- Adiar aviso ---------- */
/* Falso quando nao ha aviso na tela ou nao sobra dia antes do proximo aviso e da tarefa. O botao "Adiar aviso" da notificacao tambem chama. */
function abrirAdiarAviso(tarefaId) {
  const atual = aaAvisoDaTarefa(tarefaId);
  if (!atual || !podeAdiarAviso(atual, agora())) return false;
  botoesMudaram();
  const AA = { dia: "" };
  abrirFolha({ id: tarefaId, AA, classe: "pequena", guardar() { if (temCampo("#aa-dia")) AA.dia = valor("#aa-dia"); }, desenhar() {
    const cab = cabecalhoFolha("Adiar aviso", "avisosantecipados"), aviso = aaAvisoDaTarefa(tarefaId);
    if (!aviso || !podeAdiarAviso(aviso, agora())) return cab + vazio("Este aviso já mudou", "Não há mais o que adiar aqui.");
    const amanha = somarDias(diaDeAgora(agora()), 1);
    return cab + `<p class="pergunta">${esc(acharItem(tarefaId).titulo)}</p><div class="av-botoes"><button type="button" class="bt forte" data-acao="aa-adiar-ok" data-o="amanha">Amanhã</button></div>
      <div class="col">${campo("Escolher o dia", `<input type="date" id="aa-dia" min="${amanha}" max="${ultimoDiaDoAdiar(aviso)}" value="${esc(AA.dia)}">`)}
      <div class="rodape"><button type="button" class="bt" data-acao="aa-adiar-ok">Adiar</button></div></div>`;
  } });
  return true;
}
/* opcao = "amanha"; sem ela, vale o dia do campo */
function aaAdiar(opcao) {
  const f = folhaAtual && folhaAtual.AA ? folhaAtual : null;
  if (!f || toqueRepetido()) return;
  const aviso = aaAvisoDaTarefa(f.id);
  if (!aviso) { fecharFolha(); return brinde("Este aviso já mudou."); }
  const dia = opcao || String(valor("#aa-dia") || "").trim();
  if (!dia) return brinde("Escolha o dia.");
  const ate = adiarAvisoPara(aviso, dia, agora());
  if (!ate) return brinde(dia > ultimoDiaDoAdiar(aviso) && dia < aviso.ancora.slice(0, 10)
    ? "Escolha um dia antes do próximo aviso." : "Escolha um dia antes da tarefa.");
  Banco.resposta({ item: aviso.id, quando: aviso.momento, resposta: "adiado", ate });
  botoesMudaram();
  fecharFolha();
  brinde(`Aviso adiado para ${dataDoAviso(ate)}.`);
}

/* ---------- Ja vi ---------- */
function aaJaVi(id) {
  const it = acharItem(id);
  if (!it || toqueRepetido()) return;
  for (const r of respostasDoJaVi(it, PV.respostas, agora())) Banco.resposta(r);
  botoesMudaram();  // a linha de baixo sobe para debaixo do dedo
  desenhar();
  brinde("Aviso visto.");
}

registrarAcoes({
  "aa-adiar"(d) { if (!toqueRepetido() && d && d.id) abrirAdiarAviso(d.id); },
  "aa-adiar-ok"(d) { aaAdiar(d && d.o); },
  "aa-abrir"(d) { if (!toqueRepetido() && d && d.id) abrirEdicao(d.id); },
  "aa-visto"(d) { if (d && d.id) aaJaVi(d.id); },
});
