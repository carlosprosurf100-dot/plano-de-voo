"use strict";
/* triagem.js: a triagem da caixa de entrada em cartoes. Folha cheia, um item por vez (o mais antigo primeiro):
   o cartao com a foto grande, "N de M" e a pergunta unica "E uma acao?", com as escolhas em duas colunas (Nao | Sim).
   Escolha que nao pede mais nada grava na hora; as outras abrem o passo 2 (Tr.passo), so com o essencial dela.
   Mais detalhes guarda o que ja foi escolhido e abre a ficha (abrirEdicao); quando a ficha fecha, a triagem que
   ficou embaixo ja esta no proximo item. Numa lista abre as listas (Um dia primeiro): tocar numa guarda o item no fim
   dela e segue, com Desfazer. A decisao que esvazia a caixa celebra, sempre depois de Banco.item.

   De outras partes, chamadas so quando existem: iniciarTimer (Faco ja), abrirEdicao (Mais detalhes), procTriar
   (Processo: a opcao so aparece com ela) e virarPlano / abrirAssistente (Virar plano; sem elas, vira proxima acao). */

/* [opcao, nome, dica, icone] */
const TRI_NAO = [["anotacao", "Anotação", "Guardar numa pasta", ICO.arquivo], ["lista", "Numa lista", "Um dia ou outra lista", ICO.lista],
  ["processo", "Processo", "Juntar a um caso", ICO.processo], ["lixo", "Jogar fora", "Vai para o lixo", ICO.lixo]];
const TRI_SIM = [["ja", "Faço já", "Leva 2 min: liga o timer", ICO.raio], ["proxima", "Próxima ação", "Vai para a lista", ICO.acoes],
  ["esperar", "Esperar alguém", "Fica em Aguardando", ICO.pessoa], ["agendar", "Agendar", "Num dia, ou dia e hora", ICO.agenda],
  ["importante", "Importante", "500 milhas, prazo em 3 dias", ICO.estrela], ["plano", "Virar plano", "Tem vários passos", ICO.planos],
  ["ia", "Para a IA", "O Claude faz, você acompanha", ICO.nuvem]];
/* as escolhas que abrem o passo 2, com o titulo dele */
const TRI_PASSO2 = { esperar: "Esperar alguém", agendar: "Agendar", anotacao: "Anotação", proxima: "Próxima ação", ia: "Para um agente de IA", lista: "Numa lista" };
const TRI_DIAS_DO_IMPORTANTE = 3;

registrarAjuda({
  eacao: ["É uma ação?", "Se não pede ação: Anotação guarda numa pasta, Numa lista guarda em Um dia ou numa das suas listas, Processo junta a um caso que você acompanha e Jogar fora manda para o lixo. Se pede: Faço já liga um timer de 2 minutos; Próxima ação vai para a lista; Esperar alguém fica em Aguardando; Agendar marca o dia (ou dia e hora); Importante ganha 500 milhas e prazo de 3 dias; Virar plano abre o assistente; Para a IA deixa com o Claude. Pular deixa o item para o fim da fila."],
});

const triEstado = () => (folhaAtual && folhaAtual.Tr) || null;
/* o que espera decisao, do mais antigo para o mais novo */
const triFila = () => abertos("entrada").reverse();
const naEntrada = it => !!it && it.lista === "entrada" && !it.feitoEm;
function triZerar(Tr) { Object.assign(Tr, { passo: "raiz", titulo: null, rota: "", sub: "", ctxs: [], pedido: "" }); }
/* O item da vez: o escolhido, se ainda espera; senao o primeiro que ele nao pulou (pulou todos: a fila recomeca). */
function triItem(Tr) {
  const fila = triFila();
  let it = Tr.atual ? fila.find(i => i.id === Tr.atual) : null;
  if (it) return it;
  it = fila.find(i => !Tr.pulados.has(i.id)) || null;
  if (!it && fila.length) { Tr.pulados.clear(); it = fila[0]; }
  triZerar(Tr);
  Tr.atual = it ? it.id : null;
  return it;
}
/* o texto do titulo que esta no cartao vai para o estado (a folha e refeita a cada passo) */
function triGuardar(Tr) { if (Tr.atual && temCampo("#t-titulo")) Tr.titulo = valor("#t-titulo"); }
/* o titulo e uma linha so: a quebra que ele deixar no campo vira espaco */
const triTitulo = (Tr, it) => String(Tr.titulo == null ? "" : Tr.titulo).replace(/\s*\n\s*/g, " ").trim() || it.titulo;
function triAplicarTitulo(Tr, it) {
  const t = triTitulo(Tr, it);
  if (t === it.titulo) return false;
  it.titulo = t;
  return true;
}

function abrirTriagem(id) {
  const aberta = triEstado();
  if (aberta) {
    if (id && id !== aberta.atual && naEntrada(PV.itens.get(id))) { triZerar(aberta); aberta.atual = id; }
    botoesMudaram();
    redesenharFolha("#nenhum");
    return aberta;
  }
  const Tr = { atual: null, passo: "raiz", vistos: new Set(), pulados: new Set(), titulo: null, rota: "", sub: "", ctxs: [], pedido: "" };
  if (id && naEntrada(PV.itens.get(id))) Tr.atual = id;
  abrirFolha({ Tr, cheia: true, classe: "triagem", desenhar: () => triDesenhar(Tr), guardar: () => triGuardar(Tr) });
  botoesMudaram();  // a folha acabou de aparecer: um segundo toque do mesmo dedo cai aqui
  return Tr;
}

/* ---------- desenho ---------- */
function triDesenhar(Tr) {
  const fila = triFila();
  for (const i of fila) Tr.vistos.add(i.id);
  const feitos = [...Tr.vistos].filter(id => !naEntrada(PV.itens.get(id))).length, it = triItem(Tr);
  if (!it) return cabecalhoFolha("Triagem", "triagem") +
    vazio("Caixa vazia, mente limpa", feitos ? `Você decidiu ${plural(feitos, "item", "itens")}. Nada mais esperando decisão.` : "Nada esperando decisão.") +
    rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Fechar</button>');
  const conta = `<span class="tri-conta mono">${feitos + 1} de ${feitos + fila.length}</span>`;
  return cabecalhoFolha("Triagem", "triagem", conta) + triCartao(Tr, it) + (Tr.passo === "raiz" ? triRaiz() : triPasso2(Tr, it));
}
function triCartao(Tr, it) {
  const fotos = (it.fotos || []).filter(Boolean);
  const galeria = fotos.length ? `<div class="fotos tri-fotos">${fotos.map((f, k) =>
    `<button type="button" class="ver-foto${k ? "" : " grande"}" data-acao="ver-foto" data-k="${k}" aria-label="Ver a foto grande">${imgFoto(f, k ? "mini-foto" : "tri-foto")}</button>`).join("")}</div>` : "";
  return `<article class="cartao tri-cartao">${galeria}
    <textarea id="t-titulo" class="tri-titulo" rows="2" aria-label="Texto do item">${esc(Tr.titulo == null ? it.titulo : Tr.titulo)}</textarea>
    ${it.nota ? `<p class="tri-nota">${esc(it.nota)}</p>` : ""}${blocoLinks(it)}${blocoAnexos(it.anexos)}
    <div class="meta">${etqDeOrigem(it)}</div></article>`;
}
const triEscolha = ([o, nome, dica, ico]) => `<button type="button" class="escolha${o === "lixo" ? " perigo" : ""}" data-acao="tri" data-o="${o}">${ico}<span><b>${nome}</b><small>${dica}</small></span></button>`;
const triBotaoMais = () => `${ajuda("maisdetalhes")}<button type="button" class="bt" data-acao="tri-mais">Mais detalhes</button>`;
function triRaiz() {
  const nao = TRI_NAO.filter(([o]) => o !== "processo" || typeof procTriar === "function");
  return `<div class="tri-pergunta"><p class="pergunta">É uma ação?</p>${ajuda("eacao")}</div>
    <div class="tri-colunas"><div class="tri-col"><div class="rotulo">Não</div>${nao.map(triEscolha).join("")}</div>
    <div class="tri-col"><div class="rotulo">Sim</div>${TRI_SIM.map(triEscolha).join("")}</div></div>
    <div class="rodape entre"><button type="button" class="bt leve" data-acao="tri-pular">Pular</button><span class="lado">${triBotaoMais()}</span></div>`;
}
function triPasso2(Tr, it) {
  const p = Tr.passo;
  let corpo = "";
  if (p === "esperar") corpo = campo("Esperando de quem?", '<input type="text" id="t-quem" data-foco placeholder="Nome da pessoa ou empresa" autocomplete="off" enterkeyhint="done">', "aguardando");
  else if (p === "agendar") corpo = `<div class="linha2">${campo("Dia", `<input type="date" id="t-dia" data-foco min="${diaISO()}">`, "dia")}${campo("Hora (opcional)", '<input type="time" id="t-hora">', "lembrete")}</div>
    <p class="sub">Só o dia: a tarefa entra no Hoje quando o dia chegar. Com a hora: vira lembrete e toca.</p>`;
  else if (p === "anotacao") corpo = campo("Pasta", pilulasDePasta({ rota: Tr.rota, sub: Tr.sub }, "tri-pasta"), "ondeguardar") + '<p class="sub">Sem escolha, a anotação fica em Sem pasta.</p>';
  else if (p === "proxima") corpo = campo("Onde dá para fazer (opcional)", `<div class="trilho" role="group" aria-label="Onde dá para fazer">${locais().map(([id, nome]) =>
    `<button type="button" class="pilula" data-acao="tri-ctx" data-v="${esc(id)}" aria-pressed="${Tr.ctxs.includes(id)}">${esc(nome)}</button>`).join("")}</div>`, "contexto");
  else if (p === "ia") corpo = campo("O pedido para o Claude", `<textarea id="t-pedido" rows="4" data-foco>${esc(Tr.pedido)}</textarea>`, "ia");
  else if (p === "lista") return `<section class="tri-passo"><h3>${TRI_PASSO2[p]}</h3>${triListas(it)}</section>
    <div class="rodape entre"><button type="button" class="bt leve" data-acao="tri-voltar">${ICO.voltar}Voltar</button></div>`;
  return `<section class="tri-passo"><h3>${TRI_PASSO2[p]}</h3>${corpo}</section>
    <div class="rodape entre"><button type="button" class="bt leve" data-acao="tri-voltar">${ICO.voltar}Voltar</button>
    <span class="lado">${triBotaoMais()}<button type="button" class="bt forte" data-acao="tri-ok">Confirmar</button></span></div>`;
}

/* As listas da Numa lista, Um dia primeiro: tocar numa ja guarda (nao ha Confirmar). O item com data so vai para Um dia. */
function triListas(it) {
  const umdia = listaPorId(LISTA_UMDIA), todas = [umdia, ...listasCompletas().filter(l => l.id !== LISTA_UMDIA)].filter(Boolean);
  const comData = !!it && LA_SO_DE_TAREFA.some(k => !!it[k]);
  return campo("Em qual lista", `<div class="tri-listas" role="group" aria-label="Em qual lista">${todas.map(l =>
    `<button type="button" class="escolha" data-acao="tri-lista" data-lista="${esc(l.id)}">${l.id === LISTA_UMDIA ? ICO.caixa : ICO.lista}<span><b>${esc(l.nome)}</b>${
      l.id === LISTA_UMDIA ? "<small>Talvez, mais tarde</small>" : ""}</span></button>`).join("")}</div>`, "numalista") +
    (comData ? '<p class="sub">Este item tem data: vai para Um dia como está. Para outra lista, tire a data na ficha antes.</p>' : "");
}

/* ---------- decidir ---------- */
/* O item da decisao, se ainda espera na caixa; senao avisa e segue para o proximo. */
function triAlvo(Tr, id) {
  const alvo = id || Tr.atual, it = alvo ? PV.itens.get(alvo) : null;
  if (naEntrada(it)) {
    if (alvo !== Tr.atual) { triZerar(Tr); Tr.atual = alvo; }
    return it;
  }
  brinde("Este item já foi decidido em outro aparelho.");
  if (alvo === Tr.atual) { triZerar(Tr); Tr.atual = null; }
  botoesMudaram();
  redesenharFolha("#nenhum");
  return null;
}
/* Grava, passa para o proximo e, se a caixa esvaziou, celebra. Nada antes do Banco.item. */
function triGravar(Tr, it, texto, desfazer) {
  Banco.item(it);
  triSeguir(Tr, it.id, texto, desfazer);
}
/* Depois de gravar o item `id`: o proximo, a celebracao da caixa vazia e o aviso. */
function triSeguir(Tr, id, texto, desfazer) {
  Tr.pulados.delete(id);
  triZerar(Tr);
  Tr.atual = null;
  botoesMudaram();
  const vazia = !triFila().length;
  redesenharFolha("#nenhum");
  if (vazia) celebrar(NIVEIS.entrada, { texto: "Caixa vazia, mente limpa", aviao: true });
  if (texto) brinde(texto, desfazer);
}
/* Numa lista: o item vai para o fim da lista, com o texto do cartao. O Desfazer o devolve para a caixa com o texto de
   antes. Recusou (a lista sumiu, o item tem data): avisa, e o item fica no cartao. */
function triNaLista(Tr, it, listaId) {
  let r;
  try { r = levarDaEntrada(it.id, listaId, { titulo: triTitulo(Tr, it) }); }
  catch (e) { brinde(e.message); botoesMudaram(); return redesenharFolha("#nenhum"); }
  triSeguir(Tr, it.id, `Guardado em ${listaPorId(listaId).nome}.`, () => {
    if (!desfazerLista(r.rastro)) return brinde("Isso já mudou. Nada foi desfeito.");
    if (triEstado()) redesenharFolha("#nenhum");
  });
}
/* A triagem segue sem decidir este item (ele ficou com outra parte: a ficha, o processo, o assistente). */
function triDeixarCom(Tr, it, mudou) {
  if (mudou) Banco.item(it);
  Tr.pulados.add(it.id);
  triZerar(Tr);
  Tr.atual = null;
  botoesMudaram();
  redesenharFolha("#nenhum");
}
/* O que o passo 2 pede vai para o item. parcial (Mais detalhes): aceita o que estiver pela metade.
   Devolve false, sem mudar nada, quando falta o essencial. */
function triAplicar(it, Tr, passo, parcial) {
  if (passo === "esperar") { it.lista = "aguardando"; it.quem = String(valor("#t-quem") || "").trim(); }
  else if (passo === "agendar") {
    const dia = valor("#t-dia"), hora = valor("#t-hora");
    if (!dia) { if (!parcial) brinde("Escolha o dia."); return !!parcial; }
    it.lista = "proximas";
    if (hora) { it.quando = dia + "T" + hora; it.dia = null; } else { it.dia = dia; it.quando = null; }  // sem hora e um dia marcado, nunca um lembrete
  } else if (passo === "anotacao") {
    it.rota = rotaPorId(Tr.rota) ? Tr.rota : null;
    it.sub = it.rota && subDaRota(it.rota, Tr.sub) ? Tr.sub : null;
    paraAnotacao(it);
  } else if (passo === "proxima") {
    it.lista = "proximas";
    const onde = contextosVivos(Tr.ctxs);
    if (onde.length) porLugares(it, onde);
  } else if (passo === "ia") {
    /* "para mandar": a linha da aba Com IA oferece Copiar pedido e Mandei (nada fora do app le o quem). Fica em
       Aguardando, de Claude, ate ele marcar Mandei. */
    iaMarcar(it, { agente: "Claude", pedido: temCampo("#t-pedido") ? valor("#t-pedido") : Tr.pedido });
    it.lista = "aguardando";
    it.quem = "Claude";
  } else return false;
  return true;
}
/* opcao: anotacao, lista, processo, lixo, ja, proxima, esperar, agendar, importante, plano, ia (e umdia, o atalho de Numa
   lista › Um dia). id: o item (o da vez, sem id). Abre a triagem se ela nao estiver aberta. */
function triar(opcao, id) {
  const Tr = triEstado() || abrirTriagem(id);
  triGuardar(Tr);  // o titulo da tela e do cartao da vez: lido ANTES de trocar de item (triAlvo zera o titulo ao trocar)
  const it = triAlvo(Tr, id);
  if (!it) return;
  if (TRI_PASSO2[opcao]) {
    Tr.passo = opcao;
    if (opcao === "ia") Tr.pedido = iaPedidoPadrao({ titulo: triTitulo(Tr, it), nota: it.nota });
    botoesMudaram();
    return redesenharFolha();
  }
  if (opcao === "umdia") return triNaLista(Tr, it, LISTA_UMDIA);  // antes de mexer no titulo: o Desfazer volta o de antes
  const mudou = triAplicarTitulo(Tr, it);
  if (opcao === "processo") {
    if (typeof procTriar !== "function") return;
    triDeixarCom(Tr, it, mudou);
    return procTriar(it.id);
  }
  if (opcao === "plano") {
    const assistente = typeof virarPlano === "function" ? virarPlano
      : typeof abrirAssistente === "function" ? x => abrirAssistente({ destino: it.titulo, deItem: x }) : null;
    if (assistente) { triDeixarCom(Tr, it, mudou); return assistente(it.id); }  // o item so sai da entrada quando o plano decolar
    it.lista = "proximas";
    return triGravar(Tr, it, "A tela de planos chega em breve: guardei como próxima ação.");
  }
  if (opcao === "lixo") {
    it.lista = "lixo";
    return triGravar(Tr, it, "Foi para o lixo.", () => { const x = acharItem(it.id) || it; x.lista = "entrada"; Banco.item(x); if (triEstado()) redesenharFolha("#nenhum"); });
  }
  if (opcao === "importante") {
    Object.assign(it, { lista: "proximas", milhas: 500, prazo: diaMais(agora(), TRI_DIAS_DO_IMPORTANTE) });
    return triGravar(Tr, it);
  }
  if (opcao === "ja") {
    Object.assign(it, { lista: "proximas", hoje: diaISO() });
    const temTimer = typeof iniciarTimer === "function";
    triGravar(Tr, it, temTimer ? "" : "Faça já: está na lista de hoje.");
    if (temTimer) { iniciarTimer(2, it.titulo, it.id); brinde("Faça já: o timer de 2 minutos está correndo."); }
  }
}
function triConfirmar() {
  const Tr = triEstado();
  if (!Tr || Tr.passo === "raiz") return;
  triGuardar(Tr);
  const it = triAlvo(Tr);
  if (!it) return;
  if (!triAplicar(it, Tr, Tr.passo, false)) return;
  triAplicarTitulo(Tr, it);
  triGravar(Tr, it);
}
/* Mais detalhes: grava a escolha do passo 2 (se houver), abre a ficha; a triagem fica embaixo, ja no proximo. */
function triMais() {
  const Tr = triEstado();
  if (!Tr) return;
  triGuardar(Tr);
  const it = triAlvo(Tr);
  if (!it) return;
  let mudou = triAplicarTitulo(Tr, it);
  if (Tr.passo !== "raiz") { if (!triAplicar(it, Tr, Tr.passo, true)) return; mudou = true; }
  triDeixarCom(Tr, it, mudou);
  if (mudou && !triFila().length) celebrar(NIVEIS.entrada, { texto: "Caixa vazia, mente limpa", aviao: true });
  if (typeof abrirEdicao === "function") abrirEdicao(it.id);
  else brinde("A ficha completa chega em breve; a triagem seguiu para o próximo item.");
}

registrarAcoes({
  /* a ficha da Entrada (data-id) e o botao Fazer a triagem (sem id) */
  triar(d) { abrirTriagem(d && d.id); },
  tri(d) {
    const o = d && d.o;
    if (!o || (!TRI_PASSO2[o] && toqueRepetido())) return;  // o que grava na hora nao aceita o eco de um toque duplo
    triar(o);
  },
  "tri-ok"() { if (!toqueRepetido()) triConfirmar(); },
  /* Numa lista: tocar na lista guarda o item da vez */
  "tri-lista"(d) {
    const Tr = triEstado();
    if (!Tr || !d || !d.lista || toqueRepetido()) return;
    triGuardar(Tr);
    const it = triAlvo(Tr);
    if (it) triNaLista(Tr, it, d.lista);
  },
  "tri-mais"() { if (!toqueRepetido()) triMais(); },
  "tri-voltar"() {
    const Tr = triEstado();
    if (!Tr) return;
    triGuardar(Tr);
    Tr.passo = "raiz";
    botoesMudaram();
    redesenharFolha("#nenhum");
  },
  "tri-pular"() {
    const Tr = triEstado();
    if (!Tr || toqueRepetido()) return;
    if (Tr.atual) Tr.pulados.add(Tr.atual);
    triZerar(Tr);
    Tr.atual = null;
    botoesMudaram();
    redesenharFolha("#nenhum");
  },
  "tri-pasta"(d) {
    const Tr = triEstado();
    if (!Tr) return;
    triGuardar(Tr);
    Tr.rota = rotaPorId(d.rota) ? d.rota : "";
    Tr.sub = Tr.rota && d.sub ? d.sub : "";
    redesenharFolha("#nenhum");
  },
  /* acende ou apaga um lugar sem refazer a folha */
  "tri-ctx"(d, bt) {
    const Tr = triEstado();
    if (!Tr || !d.v) return;
    Tr.ctxs = alternarLugar(Tr.ctxs, d.v);
    if (bt && bt.setAttribute) bt.setAttribute("aria-pressed", String(Tr.ctxs.includes(d.v)));
  },
});
