"use strict";
/* telas-performance.js: Memoria › Performance. Quantas tarefas foram concluidas hoje, na semana e no mes, cada numero
   com uma seta contra o mesmo pedaco do periodo anterior, nos Planos de voo e no Geral, e a quebra por area e por
   lista. As contas sao as do desempenho.js. So leitura: o recorte das quebras (T.performance = { recorte }) nunca vai
   para o banco. Conta PV.itens e o arquivo (PV.arquivo, pedido por memAoEntrar como no Progresso, mas desde o comeco
   do mes passado e nao so os 500 mais recentes: memPedirDaParte). Sem meta e sem verde ou vermelho: a seta tem a cor
   apagada. Todo texto do usuario passa por esc(). */

const PF_RECORTES = [["planos", "Planos de voo"], ["geral", "Geral"]];
/* [campo da conta, rotulo, o que e o numero anterior] */
const PF_PERIODOS = [["hoje", "Hoje", "ontem até esta hora"], ["semana", "Semana", "semana passada até este ponto"], ["mes", "Mês", "mês passado até este ponto"]];

registrarAjuda({
  performance: ["Performance", "Quantas tarefas você concluiu hoje, nesta semana (de segunda a domingo) e neste mês, cada número comparado com o mesmo pedaço do período anterior. É só um retrato, sem meta. Os dias e as horas são os de São Paulo."],
  performancedestaque: ["Planos de voo e Geral", "Planos de voo conta só as tarefas e os passos dos seus planos; rotina não entra. Geral conta tudo o que você concluiu, e mostra quantas tarefas abertas estão com o prazo ou o dia vencido agora."],
  performanceseta: ["A seta", "↑ fez mais, ↓ fez menos, = igual, sempre comparado com o mesmo pedaço do período anterior: ontem até a mesma hora, a semana ou o mês passado até o mesmo ponto. No computador, parar o mouse na seta mostra o número de antes. É sem meta: nenhuma seta é boa ou ruim."],
  performancerecorte: ["O que as listas quebram", "Escolha o que aparece em Por área e em Por lista: só as tarefas dos Planos de voo ou tudo (Geral). Isto só muda a tela: nada é gravado."],
  performancearea: ["Por área", "As tarefas concluídas divididas pelas suas áreas (Saúde, Pessoal e as outras); Sem área fica no fim. Cada número é comparado com o mesmo pedaço do período anterior, sem meta."],
  performancelista: ["Por lista", "As tarefas concluídas que estão em uma lista sua, uma linha por lista (Um dia não entra). Cada número é comparado com o mesmo pedaço do período anterior, sem meta."],
});

const pfEstado = () => (T.performance && (T.performance.recorte === "planos" || T.performance.recorte === "geral") ? T.performance : (T.performance = { recorte: "planos" }));
/* o numero e a seta de um periodo */
function pfNumero(conta, anterior) {
  const dica = `${anterior}: ${conta.antes}`;
  return `<b class="mono">${conta.n}</b><span class="pf-seta" role="img" aria-label="${dica}" title="${dica}">${setaDe(conta)}</span>`;
}
function pfCartao(classe, titulo, chave, conta, extra = "") {
  const cel = ([k, nome, anterior]) => `<div class="pf-cel"><span class="rotulo">${nome}</span><span class="pf-num">${pfNumero(conta[k], anterior)}</span></div>`;
  return `<div class="cartao ${classe}"><div class="pf-cab"><h2>${titulo}</h2>${ajuda(chave)}</div><div class="pf-tres">${PF_PERIODOS.map(cel).join("")}</div>${extra}</div>`;
}
function pfTabela(linhas) {
  const linha = l => `<tr><th scope="row">${esc(l.nome)}</th>${PF_PERIODOS.map(([k, , anterior]) => `<td>${pfNumero(l[k], anterior)}</td>`).join("")}</tr>`;
  return `<div class="cartao"><table class="pf-tabela"><thead><tr><td></td>${PF_PERIODOS.map(([, nome]) => `<th scope="col">${nome}</th>`).join("")}</tr></thead><tbody>${linhas.map(linha).join("")}</tbody></table></div>`;
}
/* A linha de cima, a das outras partes (memParcial), mas pela janela que a conta precisa (PV.arquivoJanela, dados.js): o
   arquivo de 500 que outro pedido trouxe nao conta como chegado, e a janela que parou no limite de paginas avisa. */
function pfParcial(ms) {
  const j = PV.arquivoJanela, cobre = memArquivo === "ok" && !!j && j.desde <= desdeDoDesempenho(ms);
  if (!cobre) return memParcial(memArquivo === "pedindo" ? "pedindo" : "nao");
  return j.completo ? "" : `<p class="sub mem-parcial pf-incompleto" role="status">${DESEMPENHO_INCOMPLETO}</p>`;
}
function performanceCorpo() {
  const ms = agora(), { recorte } = pfEstado(), r = desempenhoDe([...PV.itens.values(), ...PV.arquivo], ms);
  const cab = `<div class="mem-cab"><p class="sub">O que você concluiu, sem meta.</p>${ajuda("performance")}</div>` + pfParcial(ms);
  const algum = r.atrasadas > 0 || PF_PERIODOS.some(([k]) => r.geral[k].n || r.geral[k].antes);
  if (!algum) return cab + vazio("Nada concluído ainda", "O que você concluir aparece aqui, comparado com o mesmo pedaço do período anterior.");
  const quebra = (titulo, chave, linhas) => (linhas.length ? secao(titulo, chave, pfTabela(linhas)) : "");
  return cab + pfCartao("pf-destaque", "Planos de voo", "performancedestaque", r.planos) +
    pfCartao("pf-geral", "Geral", "performanceseta", r.geral, `<p class="sub pf-atrasadas">Atrasadas agora: <b class="mono">${r.atrasadas}</b></p>`) +
    pilulas(PF_RECORTES, recorte, "performance-recorte", "performancerecorte") +
    quebra("Por área", "performancearea", r.porArea[recorte]) + quebra("Por lista", "performancelista", r.porLista[recorte]);
}

registrarAcoes({
  "performance-recorte"(d) {
    pfEstado().recorte = d && d.v === "geral" ? "geral" : "planos";
    desenhar();
  },
});
