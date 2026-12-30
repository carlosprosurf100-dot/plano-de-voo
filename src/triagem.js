"use strict";
/* triagem.js: a triagem da caixa de entrada em cartoes. Folha cheia, um item por vez (o mais antigo primeiro):
   o cartao com a foto grande, "N de M" e a pergunta unica "E uma acao?", com as escolhas em duas colunas (Nao | Sim).
   Faco ja, Jogar fora e Um dia gravam na hora. Proxima acao, Esperar alguem, Agendar, Importante e Para a IA abrem a
   ficha inteira DENTRO da triagem (Tr.ficha), ja preenchida para a escolha; Mais detalhes tambem. Nada e gravado antes
   de Salvar e proximo, Concluir ou Lixo. Anotacao abre o passo 2 (Tr.passo), so com a pasta. Numa lista abre as listas
   (Um dia primeiro): tocar numa guarda o item no fim dela e segue, com Desfazer. A decisao que esvazia a caixa celebra,
   sempre depois de Banco.item.

   De outras partes, chamadas so quando existem: iniciarTimer (Faco ja), procTriar
   (Processo: a opcao so aparece com ela) e virarPlano / abrirAssistente (Virar plano; sem elas, vira proxima acao). */

/* [opcao, nome, dica, icone] */
const TRI_NAO = [["anotacao", "Anotação", "Guardar numa pasta", ICO.arquivo], ["lista", "Numa lista", "Um dia ou outra lista", ICO.lista],
  ["processo", "Processo", "Juntar a um caso", ICO.processo], ["lixo", "Jogar fora", "Vai para o lixo", ICO.lixo]];
const TRI_SIM = [["ja", "Faço já", "Leva 2 min: liga o timer", ICO.raio], ["proxima", "Próxima ação", "Vai para a lista", ICO.acoes],
  ["esperar", "Esperar alguém", "Fica em Aguardando", ICO.pessoa], ["agendar", "Agendar", "Num dia, ou dia e hora", ICO.agenda],
  ["importante", "Importante", "500 milhas, prazo em 3 dias", ICO.estrela], ["plano", "Virar plano", "Tem vários passos", ICO.planos],
  ["ia", "Para a IA", "O Claude faz, você acompanha", ICO.nuvem]];
/* as escolhas que abrem o passo 2, com o titulo dele, e as que abrem a ficha dentro da triagem */
const TRI_PASSO2 = { anotacao: "Anotação", lista: "Numa lista" };
const TRI_FICHA = ["proxima", "agendar", "esperar", "importante", "ia"];
const TRI_DIAS_DO_IMPORTANTE = 3;

registrarAjuda({
  eacao: ["É uma ação?", "Se não pede ação: Anotação guarda numa pasta, Numa lista guarda em Um dia ou numa das suas listas, Processo junta a um caso que você acompanha e Jogar fora manda para o lixo. Se pede: Faço já liga um timer de 2 minutos; Virar plano abre o assistente. Próxima ação, Esperar alguém (Aguardando), Agendar, Importante (500 milhas, prazo em 3 dias) e Para a IA (deixa com o Claude) abrem a ficha da tarefa já preenchida, com data, lembrete, Avisar antes e o resto; nada é gravado até Salvar e próximo. Pular deixa o item para o fim da fila."],
});

const triEstado = () => (folhaAtual && folhaAtual.Tr) || null;
/* o que espera decisao, do mais antigo para o mais novo */
const triFila = () => abertos("entrada").reverse();
const naEntrada = it => !!it && it.lista === "entrada" && !it.feitoEm;
function triZerar(Tr) { Object.assign(Tr, { passo: "raiz", titulo: null, rota: "", sub: "" }); }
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
    if (id && id !== aberta.atual && !aberta.ficha && naEntrada(PV.itens.get(id))) { triZerar(aberta); aberta.atual = id; }
    botoesMudaram();
    redesenharFolha("#nenhum");
    return aberta;
  }
  const Tr = { atual: null, passo: "raiz", ficha: null, vistos: new Set(), pulados: new Set(), titulo: null, rota: "", sub: "" };
  if (id && naEntrada(PV.itens.get(id))) Tr.atual = id;
  /* com a ficha aberta (Tr.ficha), a folha e a ficha do item: f.E, f.id e f.opcoesDosPassos (triAbrirFicha) */
  const f = { Tr, cheia: true, classe: "triagem" };
  f.desenhar = () => (Tr.ficha ? fxDesenhar(f) : triDesenhar(Tr));
  f.guardar = () => (Tr.ficha ? fxGuardar(f.E) : triGuardar(Tr));
  abrirFolha(f);
  botoesMudaram();  // a folha acabou de aparecer: um segundo toque do mesmo dedo cai aqui
  return Tr;
}

/* ---------- desenho ---------- */
const triFeitos = Tr => [...Tr.vistos].filter(id => !naEntrada(PV.itens.get(id))).length;
/* "N de M", no cabecalho do cartao e da ficha */
function triConta(Tr) {
  const feitos = triFeitos(Tr);
  return `<span class="tri-conta mono">${feitos + 1} de ${feitos + triFila().length}</span>`;
}
function triDesenhar(Tr) {
  const fila = triFila();
  for (const i of fila) Tr.vistos.add(i.id);
  const feitos = triFeitos(Tr), it = triItem(Tr);
  if (!it) return cabecalhoFolha("Triagem", "triagem") +
    vazio("Caixa vazia, mente limpa", feitos ? `Você decidiu ${plural(feitos, "item", "itens")}. Nada mais esperando decisão.` : "Nada esperando decisão.") +
    rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Fechar</button>');
  return cabecalhoFolha("Triagem", "triagem", triConta(Tr)) + triCartao(Tr, it) + (Tr.passo === "raiz" ? triRaiz() : triPasso2(Tr, it));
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
  if (Tr.passo === "lista") return `<section class="tri-passo"><h3>${TRI_PASSO2.lista}</h3>${triListas(it)}</section>
    <div class="rodape entre"><button type="button" class="bt leve" data-acao="tri-voltar">${ICO.voltar}Voltar</button></div>`;
  return `<section class="tri-passo"><h3>${TRI_PASSO2.anotacao}</h3>${
    campo("Pasta", pilulasDePasta({ rota: Tr.rota, sub: Tr.sub }, "tri-pasta"), "ondeguardar") + '<p class="sub">Sem escolha, a anotação fica em Sem pasta.</p>'}</section>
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
/* A pasta escolhida no passo 2 vai para o item, que vira anotacao. */
function triNaPasta(it, Tr) {
  it.rota = rotaPorId(Tr.rota) ? Tr.rota : null;
  it.sub = it.rota && subDaRota(it.rota, Tr.sub) ? Tr.sub : null;
  return paraAnotacao(it);
}

/* ---------- a ficha dentro da triagem ---------- */
/* Como a tarefa vai aparecer na ficha, pela escolha: uma copia, nunca o item. "raiz" (Mais detalhes) so leva o titulo. */
function triPreenchido(it, Tr, opcao) {
  const c = copia(it);
  c.titulo = triTitulo(Tr, it);
  if (opcao === "proxima" || opcao === "agendar") c.lista = "proximas";
  else if (opcao === "esperar") c.lista = "aguardando";
  else if (opcao === "importante") Object.assign(c, { lista: "proximas", milhas: 500, prazo: diaMais(agora(), TRI_DIAS_DO_IMPORTANTE) });
  else if (opcao === "ia") {
    /* "para mandar": a linha da aba Com IA oferece Copiar pedido e Mandei (nada fora do app le o quem). Fica em
       Aguardando, de Claude, ate ele marcar Mandei. */
    iaMarcar(c, { agente: "Claude", pedido: (iaDe(c) || {}).pedido });  // o pedido que o item ja tem fica
    c.lista = "aguardando";
    c.quem = "Claude";
  } else if (opcao === "anotacao") triNaPasta(c, Tr);
  return c;
}
/* A folha da triagem passa a ser a ficha do item. Nada se grava aqui. */
function triAbrirFicha(Tr, it, opcao) {
  const f = folhaAtual;
  f.E = fxNovoEstado(it, triPreenchido(it, Tr, opcao));
  f.id = it.id;
  f.E.iaNova = opcao === "ia";  // o salvar marca de novo, mesmo no item que ja tem agente (salvarItem)
  f.opcoesDosPassos = () => ({ ordenando: f.E.ordenando });
  Tr.ficha = opcao;
  const [secao, foco] = { agendar: ["quando", "#e-dia"], esperar: ["ligacoes", "#e-quem"], ia: ["ligacoes", "#e-ia-pedido"] }[opcao] || [];
  if (secao) lembrarDobra(`fx-${secao}-${it.id}`, true);
  botoesMudaram();
  folhaNoTopo();
  redesenharFolha(foco || "#nenhum");
}
function triSairDaFicha(f) {
  delete f.E; delete f.id; delete f.opcoesDosPassos;
  f.Tr.ficha = null;
}
/* A ficha fechou (salvou, ou o item foi para o lixo ou sumiu; fxFecharFicha): o que continua na Entrada fica para
   depois, nesta rodada; senao, o proximo. */
function triFichaFechou(f) {
  const Tr = f.Tr, id = f.id;
  triSairDaFicha(f);
  const it = PV.itens.get(id);
  if (naEntrada(it)) triDeixarCom(Tr, it, false);
  else triSeguir(Tr, id);
}
/* Concluir e Lixo pela ficha da triagem mexem no item depois de a ficha fechar: o cartao acompanha. */
function triAcompanhar(id) {
  const Tr = triEstado();
  if (!Tr || Tr.ficha || naEntrada(PV.itens.get(id))) return;
  if (Tr.atual === id || Tr.pulados.has(id)) triSeguir(Tr, id);
}

/* opcao: anotacao, lista, processo, lixo, ja, proxima, esperar, agendar, importante, plano, ia (e umdia, o atalho de Numa
   lista › Um dia). id: o item (o da vez, sem id). Abre a triagem se ela nao estiver aberta. */
function triar(opcao, id) {
  const Tr = triEstado() || abrirTriagem(id);
  if (Tr.ficha) return;  // a ficha esta na tela: as escolhas do cartao nao estao
  triGuardar(Tr);  // o titulo da tela e do cartao da vez: lido ANTES de trocar de item (triAlvo zera o titulo ao trocar)
  const it = triAlvo(Tr, id);
  if (!it) return;
  if (TRI_FICHA.includes(opcao)) return triAbrirFicha(Tr, it, opcao);
  if (TRI_PASSO2[opcao]) {
    Tr.passo = opcao;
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
  if (opcao === "ja") {
    Object.assign(it, { lista: "proximas", hoje: diaISO() });
    const temTimer = typeof iniciarTimer === "function";
    triGravar(Tr, it, temTimer ? "" : "Faça já: está na lista de hoje.");
    if (temTimer) { iniciarTimer(2, it.titulo, it.id); brinde("Faça já: o timer de 2 minutos está correndo."); }
  }
}
function triConfirmar() {
  const Tr = triEstado();
  if (!Tr || Tr.passo !== "anotacao") return;
  triGuardar(Tr);
  const it = triAlvo(Tr);
  if (!it) return;
  triNaPasta(it, Tr);
  triAplicarTitulo(Tr, it);
  triGravar(Tr, it);
}
/* Mais detalhes: a ficha dentro da triagem, com a pasta ja escolhida no passo 2 (se for a anotacao). Nao grava. */
function triMais() {
  const Tr = triEstado();
  if (!Tr || Tr.ficha) return;
  triGuardar(Tr);
  const it = triAlvo(Tr);
  if (it) triAbrirFicha(Tr, it, Tr.passo === "anotacao" ? "anotacao" : "raiz");
}

registrarAcoes({
  /* a ficha da Entrada (data-id) e o botao Fazer a triagem (sem id) */
  triar(d) { abrirTriagem(d && d.id); },
  tri(d) {
    const o = d && d.o;
    if (!o || (!TRI_PASSO2[o] && !TRI_FICHA.includes(o) && toqueRepetido())) return;  // o que grava na hora nao aceita o eco de um toque duplo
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
  /* Voltar da ficha: a pergunta de novo, com o titulo que ficou escrito; nada se grava */
  "tri-ficha-voltar"() {
    const f = folhaAtual, Tr = triEstado();
    if (!Tr || !Tr.ficha) return;
    fxGuardar(f.E);
    Tr.titulo = f.E.titulo;
    triSairDaFicha(f);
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

});
