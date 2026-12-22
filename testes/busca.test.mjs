// Buscar em tudo (src/busca.js): o ranking puro (busBuscar) e a folha da busca (busAbrir): o campo, os resultados
// agrupados por tipo com o achado realcado (e escapado), o arquivo pedido uma vez por abertura com o banco na nuvem e o
// toque que abre cada tipo. busca.js carrega antes do nucleo: as acoes moram em BUS_ACOES e o acoes.js as registra.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 11, 12, 0).getTime();  // 11/12/2026, meio-dia
const item = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
const buscar = (m, termo) => m.r(`busBuscar(${J(termo)}, { itens: PV.itens, planos: PV.planos, processos: PV.processos, arquivo: PV.arquivo })`);
const bus = (m, nome, d = {}) => { m.semTrava(); return m.r(`BUS_ACOES[${J(nome)}](${J(d)})`); };
const digitar = (m, texto) => m.r(`busDigitou({ target: { id: "bus-termo", value: ${J(texto)} } })`);
const lista = m => m.el("bus-resultados").innerHTML;
const emOrdem = (h, textos) => { let i = -1; for (const t of textos) { const k = h.indexOf(t, i + 1); assert.ok(k > i, "fora de ordem ou faltando: " + t); i = k; } };

/* um mundo com um pouco de cada tipo, todos com "Lisboa" em algum lugar */
const mundo = () => {
  const m = carregar({ agoraEm: AGORA,
    planos: [{ id: "p", destino: "Viagem a Lisboa", escalas: [{ id: "e1", nome: "Passagem comprada", feita: false }] },
      { id: "q", destino: "Casa nova", porque: "perto de Lisboa", escalas: [] }],
    itens: [
      item("t", { titulo: "Lisboa: reservar o hotel", lista: "entrada" }),
      item("ag", { titulo: "Resposta da agência de Lisboa", lista: "aguardando", quem: "Ana" }),
      item("ps", { titulo: "Ver os voos para Lisboa", lista: "passo", plano: "p", escala: "e1" }),
      item("an", { titulo: "Endereço em Lisboa", lista: "referencia" }),
      item("hoje", { titulo: "Câmbio para Lisboa", feitoEm: AGORA - 1000 }),  // concluida hoje, ainda na lista dela
      item("org", { titulo: "Lisboa guardado num plano", lista: "origem" }),
    ],
    processos: [{ id: "pr", titulo: "Visto", com: "Consulado de Lisboa", protocolos: [], eventos: [] },
      { id: "pr2", titulo: "Reembolso", com: "", protocolos: [{ id: "x", codigo: "LIS-2026-77", descricao: "" }], eventos: [{ id: "ev", t: 1, texto: "Ligaram de Lisboa" }] }] });
  m.r(`PV.arquivo = [novoItem({ id: "f", titulo: "Seguro para Lisboa", lista: "feito", feitoEm: 1 }), novoItem({ id: "l", titulo: "Lisboa antiga", lista: "lixo" }),
    novoItem({ id: "t", titulo: "Lisboa: copia velha do arquivo", lista: "lixo" })]`);
  return m;
};

/* ---------- o ranking (puro) ---------- */
test("ranking: o titulo que comeca com o termo, depois o que contem, depois a nota; sem acento e sem caixa", () => {
  const m = carregar({ agoraEm: AGORA, itens: [
    item("contem", { titulo: "Ligar para o Banco do Brasil" }),
    item("nota", { titulo: "Pagar o boleto", nota: "Pelo app do bânco, antes das 16h e com o código de barras", mudado: 20 }),
    item("comeca", { titulo: "Banco: renegociar a fatura" }),
    item("fora", { titulo: "Comprar pão" }),
    item("sub", { titulo: "Organizar a semana", mudado: 10, subtarefas: [{ id: "s1", texto: "ir ao BANCO pegar o cartão", feito: null }] }),
  ] });
  const r = buscar(m, "  BÂNCO ");
  assert.deepEqual(r.map(x => x.id), ["comeca", "contem", "nota", "sub"], "o que mudou por ultimo vem antes no empate");
  assert.deepEqual(r.map(x => x.pontos), [3, 2, 1, 1]);
  assert.deepEqual(r[0], { tipo: "tarefa", id: "comeca", titulo: "Banco: renegociar a fatura", trecho: "", pontos: 3 });
  assert.equal(r[2].trecho, "Pelo app do bânco, antes das 16h e com o código de barras", "o trecho onde achou");
  assert.equal(r[3].trecho, "ir ao BANCO pegar o cartão", "os passos da tarefa tambem contam");
  assert.deepEqual(buscar(m, ""), []);
  assert.deepEqual(buscar(m, "   "), []);
  assert.deepEqual(buscar(m, "zzz"), []);
});

test("o trecho de uma nota comprida e um recorte em volta do achado, com reticencias", () => {
  const nota = "x".repeat(50) + " o banco " + "y".repeat(80);
  const m = carregar({ agoraEm: AGORA, itens: [item("a", { titulo: "Tarefa", nota })] });
  const [r] = buscar(m, "banco");
  assert.ok(r.trecho.startsWith("…") && r.trecho.endsWith("…"), r.trecho);
  assert.ok(r.trecho.includes("o banco"));
  assert.ok(r.trecho.length < 100, "so um pedaco: " + r.trecho.length);
});

test("procura em tarefas abertas, passos, anotacoes, planos, processos e no arquivo; o que esta na memoria vale mais", () => {
  const m = mundo();
  const r = buscar(m, "lisboa");
  assert.deepEqual(Object.fromEntries(r.map(x => [x.id, x.tipo])), {
    t: "tarefa", ag: "tarefa", ps: "passo", an: "anotacao", hoje: "concluido", p: "plano", q: "plano", pr: "processo", pr2: "processo", f: "concluido", l: "lixo" });
  assert.equal(r.filter(x => x.id === "t").length, 1, "o item que esta aqui e no arquivo aparece uma vez");
  assert.equal(r.find(x => x.id === "t").titulo, "Lisboa: reservar o hotel", "vale o da memoria");
  assert.ok(!r.some(x => x.id === "org"), "o que foi guardado num plano ou processo (origem) nao aparece");
  assert.equal(r.find(x => x.id === "q").trecho, "perto de Lisboa", "o porque do plano");
  assert.equal(r.find(x => x.id === "pr").trecho, "Consulado de Lisboa", "com quem e o processo");
  assert.equal(r.find(x => x.id === "pr2").trecho, "Ligaram de Lisboa", "os acontecimentos");
  assert.deepEqual(buscar(m, "lis-2026").map(x => [x.id, x.trecho]), [["pr2", "LIS-2026-77"]], "o numero do protocolo");
  assert.deepEqual(buscar(m, "passagem").map(x => [x.id, x.tipo, x.trecho]), [["p", "plano", "Passagem comprada"]], "as escalas do plano");
});

/* ---------- a folha ---------- */
test("a folha: um campo com rotulo e ?, a dica antes de digitar; digitar refaz so a lista, agrupada por tipo", () => {
  const m = mundo();
  bus(m, "busca");
  const h = m.html();
  assert.match(h, /<h2>Buscar em tudo<\/h2>/);
  assert.match(h, /<label class="rotulo" for="bus-termo">Procurar em tudo<\/label><button type="button" class="ajuda" data-ajuda="busca"/);
  assert.match(h, /<input type="search" id="bus-termo"[^>]*data-foco/);
  assert.match(h, /<div id="bus-resultados" class="bus-resultados">/);
  assert.match(h, /Procure em tarefas, passos, anotações, listas, planos e processos/);
  const desenhos = m.r("__desenhou");
  digitar(m, "lisboa");
  assert.equal(m.html(), h, "a folha nao e refeita: o campo (e o teclado) continuam");
  assert.equal(m.r("__desenhou"), desenhos, "nem a pagina");
  const l = lista(m);
  emOrdem(l, [">Tarefas<", ">Passos<", ">Anotações<", ">Planos<", ">Processos<", ">Concluídos<", ">Lixo<"]);
  assert.match(l, /<button type="button" class="escolha bus-linha" data-acao="bus-abrir" data-tipo="tarefa" data-id="t">/);
  assert.match(l, /<b><mark>Lisboa<\/mark>: reservar o hotel<\/b>/);
  assert.match(l, /<small>perto de <mark>Lisboa<\/mark><\/small>/, "o trecho com o achado marcado");
  assert.match(l, /<small>Aguardando · de Ana<\/small>/, "sem trecho, a lista do item");
  assert.match(l, /<svg/, "icones SVG");
  assert.equal(m.el("bus-conta").textContent, "11 resultados");
  assert.equal(m.r("folhaAtual.B.termo"), "lisboa");
  m.r("redesenharFolha()");
  assert.match(m.html(), /id="bus-termo"[^>]*value="lisboa"/, "refeita (ao voltar de uma ficha), a folha mostra o que estava escrito");
  digitar(m, "nada disso");
  assert.match(lista(m), /Nada encontrado/);
  assert.equal(m.el("bus-conta").textContent, "Nenhum resultado");
  m.r("busDigitou({ target: { id: 'outro-campo', value: 'x' } })");
  assert.equal(m.r("folhaAtual.B.termo"), "nada disso", "so o campo da busca");
});

test("todo texto passa por esc: titulo, trecho e o termo; o realce e so o <mark>", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("r", { titulo: RUIM }), item("n", { titulo: "Nota", nota: "antes " + RUIM + " depois" })] });
  bus(m, "busca");
  digitar(m, "img");
  const l = lista(m);
  assert.ok(!l.includes("<img"), "nada vira HTML");
  assert.ok(l.includes("&quot;&gt;&lt;<mark>img</mark> src=x onerror=1&gt;"), l);
  digitar(m, RUIM);
  m.r("redesenharFolha()");
  assert.ok(!m.html().includes("<img") && m.html().includes(`value="${m.r(`esc(${J(RUIM)})`)}"`));
});

test("cada grupo mostra ate 20; o resto vira um aviso para afinar a busca", () => {
  const m = carregar({ agoraEm: AGORA, itens: Array.from({ length: 25 }, (_, k) => item("x" + k, { titulo: "Conta " + k })) });
  bus(m, "busca");
  digitar(m, "conta");
  const l = lista(m);
  assert.equal((l.match(/data-acao="bus-abrir"/g) || []).length, 20);
  assert.match(l, /E mais 5\. Escreva mais para afinar\./);
  assert.match(l, />Tarefas<span class="conta">25<\/span>/);
});

test("com o banco na nuvem, abrir pede o arquivo uma vez e diz 'buscando' ate ele chegar; sem nuvem, nao pede", async () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`var __arq = 0, __solta = null, __falha = false; Banco.buscarArquivo = () => { __arq++; return new Promise((ok, nao) => { __solta = () => {
    if (__falha) { PV.erro = "Não consegui abrir o arquivo agora (sem conexão?)."; return ok(); }
    PV.arquivo = [novoItem({ id: "f", titulo: "Recibo do aluguel", lista: "feito", feitoEm: 1 })]; ok(); }; }); }`);
  bus(m, "busca");
  assert.equal(m.r("__arq"), 0, "modo local: tudo ja esta no aparelho");
  assert.ok(!m.html().includes("Buscando"));
  m.r("fecharFolha(); Banco.nuvem = true");
  bus(m, "busca");
  assert.equal(m.r("__arq"), 1);
  assert.match(m.html(), /Buscando os concluídos e o lixo…/);
  m.r("redesenharFolha()");
  digitar(m, "recibo");
  assert.equal(m.r("__arq"), 1, "desenhar e digitar nao pedem de novo");
  assert.match(lista(m), /Buscando os concluídos e o lixo…/);
  m.r("__solta()");
  await m.esperar();
  assert.ok(!lista(m).includes("Buscando"), "chegou: o aviso sai");
  assert.match(lista(m), /data-tipo="concluido" data-id="f"/, "e os concluidos entram, sem refazer a folha");
  m.r("fecharFolha()");
  bus(m, "busca");
  assert.equal(m.r("__arq"), 2, "uma vez por abertura");
  m.r("__falha = true; __solta()");
  await m.esperar();
  assert.match(lista(m), /Sem conexão: concluídos e lixo mostram só o que está neste aparelho\./);
  assert.equal(m.r("PV.erro"), "", "a falha nao vai para o topo de todas as abas");
});

test("o toque abre: tarefa, passo, anotacao e concluido na ficha (a busca fica embaixo); plano na tela dele; processo na dele", () => {
  const m = mundo();
  bus(m, "busca");
  digitar(m, "lisboa");
  bus(m, "bus-abrir", { tipo: "tarefa", id: "t" });
  assert.equal(m.r("folhaAtual.E && folhaAtual.id"), "t");
  assert.equal(m.r("pilhaDeFolhas.length"), 2, "a busca continua embaixo");
  m.r("fecharFolha()");
  assert.equal(m.r("folhaAtual.B.termo"), "lisboa", "fechar a ficha volta para a busca como estava");
  for (const [tipo, id] of [["passo", "ps"], ["anotacao", "an"], ["concluido", "f"], ["lixo", "l"]]) {
    bus(m, "bus-abrir", { tipo, id });
    assert.equal(m.r("folhaAtual.id"), id, tipo);
    m.r("fecharFolha()");
  }
  m.r('T.subs.planos = "hangar"; T.processoAberto = "pr"');
  bus(m, "bus-abrir", { tipo: "plano", id: "p" });
  assert.deepEqual(m.r("[T.rota, T.subs.planos, T.planoAberto, T.processoAberto, folhaAtual]"), ["planos", "voos", "p", null, null]);
  bus(m, "busca");
  bus(m, "bus-abrir", { tipo: "processo", id: "pr" });
  assert.deepEqual(m.r("[T.rota, T.processoAberto, folhaAtual]"), ["planos", "pr", null]);
  bus(m, "busca");
  bus(m, "bus-abrir", { tipo: "tarefa", id: "sumiu" });
  assert.equal(m.r("__brindes").pop(), "Este item não está mais aqui.");
  bus(m, "bus-abrir", { tipo: "plano", id: "sumiu" });
  assert.equal(m.r("__brindes").pop(), "Este plano não existe mais.");
});

test("a lupa e a tecla /: BUS_ACOES entra no registro pelo acoes.js (a busca carrega antes do nucleo)", () => {
  assert.match(readFileSync(new URL("../src/acoes.js", import.meta.url), "utf8"), /\.\.\.BUS_ACOES/);
  const m = carregar();
  assert.equal(m.r("typeof ACOES.busca"), "undefined", "sem o acoes.js, o registro nao tem a busca");
  bus(m, "busca");
  assert.ok(m.r("!!folhaAtual.B"));
  bus(m, "busca");
  assert.equal(m.r("pilhaDeFolhas.length"), 1, "de novo com ela aberta: a mesma folha");
  assert.ok(m.r("AJUDA.busca[1].length") > 40);
});

/* ---------- as listas (Plano de Voo: Listas) ---------- */
const mundoDeListas = () => {
  const m = carregar({ agoraEm: AGORA, itens: [
    item("f1", { titulo: "Dune no cinema", lista: "colecao", colecao: "filmes" }),
    item("f2", { titulo: "Dune em casa", lista: "colecao", colecao: "filmes", feitoEm: AGORA - 5000 }),
    item("u1", { titulo: "Dune: ler o livro", lista: "umdia" }),
    item("f3", { titulo: "Dune: marcar a sessao", lista: "proximas", colecao: "filmes" }),
    item("f4", { titulo: "Dune antiga", lista: "lixo", colecao: "filmes", eraItem: true }),
    item("p1", { titulo: "Dune: passo de tarefa", lista: "umdia", pai: "f3" }),
  ] });
  m.r(`PV.cfg = ${J({ "lista.filmes": { nome: "Filmes", ordem: 1, ver: "tick", relembrar: false } })}`);
  return m;
};

test("busca nas listas: o so item (ticado ou nao, de Um dia ou de outra) vai para Listas com o nome da lista; virou tarefa, Tarefas; no lixo, Lixo", () => {
  const m = mundoDeListas();
  const r = Object.fromEntries(buscar(m, "dune").map(x => [x.id, x.tipo]));
  assert.deepEqual(r, { f1: "lista", f2: "lista", u1: "lista", f3: "tarefa", f4: "lixo", p1: "tarefa" });
  bus(m, "busca");
  digitar(m, "dune");
  const l = lista(m);
  emOrdem(l, [">Tarefas<", ">Listas<", ">Lixo<"]);
  assert.match(l, /data-tipo="lista" data-id="f1">/);
  assert.match(l, /data-tipo="lista" data-id="f2">/);
  assert.match(l, /data-tipo="lista" data-id="u1">/);
  assert.match(l, /<small>Filmes<\/small>/, "a lista do item");
  assert.match(l, /<small>Um dia<\/small>/);
  assert.ok(!/data-tipo="concluido" data-id="f2"/.test(l), "ticado na lista nao e concluido");
});

test("busca nas listas: o nome da lista passa por esc", () => {
  const m = mundoDeListas();
  m.r(`PV.cfg["lista.filmes"].nome = ${J(RUIM)}`);
  bus(m, "busca");
  digitar(m, "cinema");
  assert.ok(!lista(m).includes("<img"));
  assert.ok(lista(m).includes("&lt;img"), lista(m));
});

test("busca nas listas: o toque abre a folha do item da lista, e o item que sumiu avisa", () => {
  const m = mundoDeListas();
  bus(m, "busca");
  digitar(m, "dune");
  bus(m, "bus-abrir", { tipo: "lista", id: "f1" });
  assert.equal(m.r("folhaAtual.lsItem"), "f1");
  assert.equal(m.r("pilhaDeFolhas.length"), 2, "a busca continua embaixo");
  m.r("fecharFolha()");
  assert.equal(m.r("folhaAtual.B.termo"), "dune");
  bus(m, "bus-abrir", { tipo: "lista", id: "sumiu" });
  assert.equal(m.r("__brindes").pop(), "Este item não está mais aqui.");
});

test("busca nas listas: as listas são lidas uma vez por busca, não uma vez por item (cada letra refaz a busca)", () => {
  const m = carregar({ agoraEm: AGORA, itens: Array.from({ length: 60 }, (_, k) =>
    item("f" + k, { titulo: "Dune " + k, lista: k % 3 ? "colecao" : k % 2 ? "umdia" : "proximas", colecao: k % 3 ? "filmes" : undefined })) });
  m.r(`PV.cfg = ${J({ "lista.filmes": { nome: "Filmes", ordem: 1, ver: "tick", relembrar: false } })}`);
  m.r(`var __listas = 0; { const real = listasCompletas; listasCompletas = function () { __listas++; return real.apply(this, arguments); }; }`);
  assert.equal(buscar(m, "dune").length, 60);
  assert.ok(m.r("__listas") <= 1, `busBuscar leu as listas ${m.r("__listas")} vezes`);
  bus(m, "busca");
  m.r("__listas = 0");
  digitar(m, "dune");
  assert.match(lista(m), /<small>Filmes<\/small>/);
  assert.ok(m.r("__listas") <= 2, `uma letra leu as listas ${m.r("__listas")} vezes`);
});

test("busca nas listas: o item de Um dia concluído e guardado no dia seguinte continua em Listas, não em Concluídos", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("u1", { titulo: "Dune: reler", lista: "umdia", feitoEm: AGORA - 864e5 })] });
  m.r("PV.cfg = {}");
  m.r("guardarConcluidas()");
  assert.equal(m.it("u1").lista, "feito");
  assert.deepEqual(buscar(m, "dune").map(x => [x.id, x.tipo]), [["u1", "lista"]]);
});
