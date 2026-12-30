// Listas: as acoes sem tela (src/listas-acoes.js), que a tela e o servidor MCP chamam. Cada uma confere antes de gravar,
// recusa com a mensagem em portugues e devolve o rastro do Desfazer. Tambem as portas de outras telas que mexem num item
// de lista: a revisao, o congestionamento, a ficha, editarTarefa, virar plano e virar processo.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 21, 12, 0).getTime();  // segunda, 21/12/2026, meio-dia
const ONTEM = AGORA - 864e5, VELHO = AGORA - 40 * 864e5;
const HOJE = "2026-12-21", AMANHA = "2026-12-22";
const COLS = [{ id: "a", nome: "Ideia" }, { id: "b", nome: "Vendo" }, { id: "c", nome: "Visto" }];
const CFG = { "lista.f": { nome: "Filmes", ordem: 1, ver: "tick", relembrar: false, colunas: COLS },
  "lista.g": { nome: "Ideias", ordem: 2, ver: "lista", relembrar: false, colunas: COLS } };
/* uma serie diaria que comeca hoje, ja gerada ate hoje */
const SERIE = { "serie.s": { regra: { tipo: "dia" }, modelo: { titulo: "rep", lista: "proximas" }, datas: { dia: { dias: 0 } }, inicio: HOJE, ate: null, geradaAte: HOJE } };

/* so item de Filmes, tarefa que veio de Filmes e tarefa solta (passo, ocorrencia...) */
const item = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "colecao", colecao: "f" }, mais);
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", colecao: "f" }, mais);
const solto = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas" }, mais);
const umdia = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "umdia" }, mais);
function mundo(itens = [], { cfg = CFG, planos = [], processos = [], agoraEm = AGORA } = {}) {
  const m = carregar({ agoraEm, planos, processos, itens: itens.map(i => Object.assign({ plano: null, escala: null }, i)) });
  m.r(`PV.cfg = ${J(cfg)}`);
  return m;
}
/* a ultima gravacao do item (o que vai para o lixo sai da memoria) */
const gravado = (m, id) => { const g = m.r("__gravou").filter(x => x[0] === "item" && x[1].id === id).pop(); return g && g[1]; };
const escritas = m => m.r("__gravou.length + __cfg.length");
const naLista = (m, l) => m.r(`itensDaLista(${J(l)}).map(i => i.id)`);
const dentro = (m, id) => m.r(`dentroNaLista(${J(id)}).map(i => i.id)`);
const marca = (m, id) => m.r(`marcaNaLista(PV.itens.get(${J(id)}))`);
const daLista = (m, id) => m.r(`listaDoItem(PV.itens.get(${J(id)}))`);
const situacao = (m, id) => m.r(`situacaoNaLista(PV.itens.get(${J(id)}))`);
const coluna = (m, id, l = "f") => m.r(`colunaMostrada(PV.itens.get(${J(id)}), listaPorId(${J(l)}))`);
/* a revisao semanal (revisao.js) e as acoes das telas */
const toque = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
const abrirRevisao = m => { m.semTrava(); m.r("revAbrir()"); };
const irAoPasso = (m, n) => { while (m.r("revSessao.passo") < n - 1) toque(m, "rev-proximo"); };

test("criar e editar lista", () => {
  const m = mundo([item("x", { coluna: "b" })]);
  const { lista } = m.r(`criarLista({ nome: "  Séries   de TV " })`);
  assert.deepEqual([lista.nome, lista.ver, lista.relembrar, lista.colunas],
    ["Séries de TV", "tick", false, [{ id: "ideia", nome: "Ideia" }, { id: "andamento", nome: "Em andamento" }, { id: "feito", nome: "Feito" }]]);
  assert.ok(lista.ordem > 2, "entra depois das que existem");
  assert.equal(m.r(`PV.cfg[${J("lista." + lista.id)}].nome`), "Séries de TV", "grava a chave lista.<id>");
  const links = m.r(`criarLista({ nome: "Links", ver: "quadro", relembrar: true, colunas: [{ nome: "Ler" }, { nome: "Lido" }] }).lista`);
  assert.deepEqual([links.ver, links.relembrar, links.colunas.map(c => c.nome)], ["quadro", true, ["Ler", "Lido"]]);
  assert.ok(links.colunas.every(c => c.id) && links.colunas[0].id !== links.colunas[1].id, "cada coluna ganha um id");
  /* o nome: sem repetir (sem contar acento e maiuscula), ate 60 letras */
  for (const nome of ["Filmés", "FILMES", " filmes ", "um dia"]) assert.throws(() => m.r(`criarLista({ nome: ${J(nome)} })`), /Já existe a lista/, nome);
  assert.throws(() => m.r(`criarLista({ nome: ${J("a".repeat(61))} })`), /60 letras/);
  assert.equal(m.r(`criarLista({ nome: ${J("a".repeat(60))} }).lista.nome.length`), 60);
  assert.throws(() => m.r(`criarLista({ nome: "   " })`), /nome/);
  assert.throws(() => m.r(`criarLista({ nome: "Novos", ver: "grade" })`), /formato/);
  /* Um dia: nao muda de nome nem se apaga; o formato, as colunas e o relembrar mudam */
  assert.throws(() => m.r(`editarLista("umdia", { nome: "Algum dia" })`), /Um dia não muda de nome/);
  assert.throws(() => m.r(`apagarLista("umdia", { para: "lixo" })`), /Um dia não se apaga/);
  m.r(`editarLista("umdia", { ver: "quadro", relembrar: false })`);
  assert.deepEqual(m.r(`(l => [l.nome, l.ver, l.relembrar])(listaPorId("umdia"))`), ["Um dia", "quadro", false]);
  /* de 2 a 6 colunas */
  for (const n of [1, 7]) {
    const cols = Array.from({ length: n }, (_, k) => ({ nome: "C" + k }));
    assert.throws(() => m.r(`editarLista("f", { colunas: ${J(cols)} })`), /de 2 a 6 colunas/, String(n));
    assert.throws(() => m.r(`criarLista({ nome: "Cols ${n}", colunas: ${J(cols)} })`), /de 2 a 6 colunas/, String(n));
  }
  assert.throws(() => m.r(`editarLista("f", { colunas: [{ nome: "A" }, { nome: " " }] })`), /coluna precisa de um nome/);
  /* renomear: sem pegar o nome de outra; a propria, com outro acento, pode */
  assert.throws(() => m.r(`editarLista("f", { nome: "ideias" })`), /Já existe a lista “Ideias”/);
  m.r(`editarLista("f", { nome: "Filmês" })`);
  assert.equal(m.r(`listaPorId("f").nome`), "Filmês");
  /* tirar uma coluna nao mexe nos itens: o que estava nela aparece na primeira */
  const itensAntes = m.r("__gravou.length");
  m.r(`editarLista("f", { colunas: [{ id: "a", nome: "Ideia" }, { id: "c", nome: "Visto" }] })`);
  assert.equal(m.r("__gravou.length"), itensAntes, "nenhum item gravado");
  assert.equal(m.it("x").coluna, "b");
  assert.equal(coluna(m, "x"), "a");
  assert.throws(() => m.r(`editarLista("sumiu", { ver: "lista" })`), /não existe/);
});

test("guardar", () => {
  const m = mundo([item("velho"), item("n1"), item("n2", { dentroDe: "n1" }), item("n3", { dentroDe: "n2" }),
    item("n4", { dentroDe: "n3" }), item("n5", { dentroDe: "n4" })]);
  const { itens } = m.r(`guardarNaLista("f", [{ titulo: "Interestelar" }, { titulo: " Duna ", nota: " parte 2 " }, { titulo: "Matrix" }])`);
  assert.deepEqual(itens.map(i => i.titulo), ["Interestelar", "Duna", "Matrix"]);
  assert.deepEqual(m.r(`arvoreDaLista("f").map(n => n.it.titulo)`), ["velho", "n1", "Interestelar", "Duna", "Matrix"], "no fim, na ordem");
  for (const i of itens) {
    const x = m.it(i.id);
    assert.deepEqual([x.lista, x.colecao, x.feitoEm, !!(x.hoje || x.dia || x.quando || x.prazo || x.sapo || x.plano)], ["colecao", "f", null, false]);
  }
  assert.equal(m.it(itens[1].id).nota, "parte 2");
  let n = escritas(m);
  assert.throws(() => m.r(`guardarNaLista("f", [{ titulo: "ok" }, { titulo: "   " }])`), /título/);
  assert.equal(escritas(m), n, "a recusa nao grava nada");
  assert.throws(() => m.r(`guardarNaLista("sumiu", [{ titulo: "x" }])`), /não existe/);
  /* dentro de outro: so da mesma lista e ate 5 niveis */
  const cena = m.r(`guardarNaLista("f", [{ titulo: "Cena", dentroDe: ${J(itens[0].id)} }]).itens[0]`);
  assert.deepEqual(dentro(m, itens[0].id), [cena.id]);
  assert.throws(() => m.r(`guardarNaLista("g", [{ titulo: "x", dentroDe: ${J(itens[0].id)} }])`), /mesma lista/);
  n = escritas(m);
  assert.throws(() => m.r(`guardarNaLista("f", [{ titulo: "fundo", dentroDe: "n5" }])`), /5 níveis/);
  assert.equal(escritas(m), n);
  m.r(`guardarNaLista("f", [{ titulo: "quinto", dentroDe: "n4" }])`);
  /* em Um dia: a linha de sempre, sem colecao */
  const viajar = m.r(`guardarNaLista("umdia", [{ titulo: "Viajar" }]).itens[0]`);
  assert.deepEqual([viajar.lista, "colecao" in viajar], ["umdia", false]);
  assert.ok(naLista(m, "umdia").includes(viajar.id));
});

test("ticar", () => {
  const VARRIDA = ONTEM - 864e5;
  const m = mundo([item("filme", { coluna: "b" }), item("dentro", { dentroDe: "filme" }),
    umdia("sonho"), solto("s1", { pai: "sonho", ordem: 0 }),
    tarefa("tarefa"), solto("t1", { pai: "tarefa", ordem: 0 }), solto("t2", { pai: "tarefa", ordem: 1 }),
    tarefa("rep", { dia: HOJE, serie: { id: "s", data: HOJE } }),
    item("voo", { lista: "origem", plano: "pv", antes: { lista: "colecao", plano: null, escala: null } }),
    item("caso", { lista: "origem", processo: "pr", antes: { lista: "colecao", plano: null, escala: null } }),
    item("anot", { lista: "referencia" }),
    tarefa("varrida", { lista: "feito", feitoEm: VARRIDA }),
    { id: "livro", titulo: "livro", lista: "feito", colecao: "umdia", eraItem: true, feitoEm: VARRIDA },
    solto("solta")],
  { cfg: Object.assign({}, CFG, SERIE), planos: [{ id: "pv", origem: "voo", escalas: [] }], processos: [{ id: "pr", estado: "andamento" }] });
  /* so item de uma lista: so o feitoEm, sem milhas; o de dentro nao muda */
  let n = m.r("__gravou.length");
  const filme = m.r(`ticarItemDaLista("filme", true, ${AGORA}).item`);
  assert.deepEqual([filme.lista, filme.feitoEm, filme.coluna], ["colecao", AGORA, "b"]);
  assert.deepEqual(m.r("__gravou").slice(n).map(g => g[1].id), ["filme"], "so ele e gravado");
  assert.equal(m.it("dentro").feitoEm, null);
  assert.equal(m.r(`ticadoNaLista(PV.itens.get("filme"))`), true);
  assert.equal(m.r(`contaComoFeita(PV.itens.get("filme"))`), false, "nao e conquista");
  m.r(`ticarItemDaLista("filme", false)`);
  assert.equal(m.it("filme").feitoEm, null);
  /* so item de Um dia: concluir de sempre, e os passos abertos fecham junto */
  m.r(`ticarItemDaLista("sonho", true, ${AGORA})`);
  assert.deepEqual([m.it("sonho").lista, m.it("sonho").feitoEm, m.it("s1").feitoEm], ["umdia", AGORA, AGORA]);
  /* tarefa: conclui com os passos */
  m.r(`ticarItemDaLista("tarefa", true, ${AGORA})`);
  assert.deepEqual(["tarefa", "t1", "t2"].map(id => m.it(id).feitoEm), [AGORA, AGORA, AGORA]);
  /* a que se repete conclui esta, e a repeticao segue */
  m.r(`ticarItemDaLista("rep", true, ${AGORA})`);
  assert.equal(m.it("rep").feitoEm, AGORA);
  assert.equal(m.r(`ticadoNaLista(PV.itens.get("rep"))`), false);
  assert.equal(marca(m, "rep"), "tarefa · se repete");
  assert.equal(m.r(`PV.cfg["serie.s"].ate`), null);
  m.r(`gerarOcorrencias(${AGORA})`);
  const prox = m.it("r-s-20261222");
  assert.deepEqual([prox.lista, prox.feitoEm, "colecao" in prox], ["proximas", null, false], "a proxima nasce, fora da lista");
  /* plano, processo e anotacao nao se ticam */
  n = escritas(m);
  assert.throws(() => m.r(`ticarItemDaLista("voo", true)`), /^Error: Ele fica ticado quando o plano pousar\.$/);
  assert.throws(() => m.r(`ticarItemDaLista("caso", true)`), /^Error: Ele fica ticado quando o processo se resolver\.$/);
  assert.throws(() => m.r(`ticarItemDaLista("anot", true)`), /anotação/i);
  assert.throws(() => m.r(`ticarItemDaLista("solta", true)`), /nenhuma lista/);
  assert.equal(escritas(m), n);
  /* destica: a tarefa ja guardada volta pelo Restaurar; o item de Um dia guardado volta para Um dia */
  m.r(`ticarItemDaLista("varrida", false)`);
  assert.deepEqual([m.it("varrida").lista, m.it("varrida").feitoEm, daLista(m, "varrida")], ["proximas", null, "f"]);
  m.r(`ticarItemDaLista("livro", false)`);
  assert.deepEqual([m.it("livro").lista, m.it("livro").feitoEm, daLista(m, "livro")], ["umdia", null, "umdia"]);
});

test("última coluna é ticar", () => {
  const m = mundo([item("x", { coluna: "b" }), tarefa("t", { coluna: "a" }),
    item("voo", { lista: "origem", plano: "pv", antes: { lista: "colecao", plano: null, escala: null } })],
  { planos: [{ id: "pv", origem: "voo", escalas: [] }] });
  m.r(`moverNaLista("x", { coluna: "c" }, ${AGORA})`);
  assert.deepEqual([m.it("x").feitoEm, m.it("x").coluna, coluna(m, "x")], [AGORA, "b", "c"]);
  m.r(`moverNaLista("x", { coluna: "a" })`);
  assert.deepEqual([m.it("x").feitoEm, m.it("x").coluna, coluna(m, "x")], [null, "a", "a"], "sair da ultima destica");
  m.r(`moverNaLista("x", { coluna: "c" })`);
  m.r(`ticarItemDaLista("x", false)`);
  assert.equal(coluna(m, "x"), "a", "destica e volta para a coluna de antes");
  /* a tarefa: a ultima coluna conclui pela funcao do app, e sair dela reabre */
  m.r(`moverNaLista("t", { coluna: "c" }, ${AGORA})`);
  assert.deepEqual([m.it("t").feitoEm, m.it("t").lista], [AGORA, "proximas"]);
  m.r(`moverNaLista("t", { coluna: "b" })`);
  assert.deepEqual([m.it("t").feitoEm, m.it("t").coluna], [null, "b"]);
  /* o plano nao se tica, mas anda entre as outras colunas */
  assert.throws(() => m.r(`moverNaLista("voo", { coluna: "c" })`), /plano pousar/);
  m.r(`moverNaLista("voo", { coluna: "b" })`);
  assert.equal(m.it("voo").coluna, "b");
  assert.throws(() => m.r(`moverNaLista("x", { coluna: "zz" })`), /coluna/);
});

test("mover: dentro de outro e a ordem entre os irmãos", () => {
  const m = mundo([item("a", { criado: 1 }), item("b", { criado: 2 }), item("c", { criado: 3 }), item("d", { criado: 4 }), item("g1", { colecao: "g" })]);
  m.r(`moverNaLista("c", { antesDe: "a" })`);
  assert.deepEqual(naLista(m, "f"), ["c", "a", "b", "d"]);
  m.r(`moverNaLista("c", { antesDe: null })`);
  assert.deepEqual(naLista(m, "f"), ["a", "b", "d", "c"], "antesDe null: no fim");
  m.r(`moverNaLista("b", { dentroDe: "a" })`);
  assert.deepEqual([dentro(m, "a"), naLista(m, "f")], [["b"], ["a", "b", "d", "c"]]);
  m.r(`moverNaLista("d", { dentroDe: "a", antesDe: "b" })`);
  assert.deepEqual(dentro(m, "a"), ["d", "b"]);
  m.r(`moverNaLista("b", { dentroDe: null })`);
  assert.deepEqual(naLista(m, "f"), ["a", "d", "c", "b"], "sai de dentro e vai para o fim da raiz");
  const n = escritas(m);
  assert.throws(() => m.r(`moverNaLista("a", { dentroDe: "d" })`), /inverter/);
  assert.throws(() => m.r(`moverNaLista("a", { dentroDe: "g1" })`), /mesma lista/);
  assert.throws(() => m.r(`moverNaLista("a", { antesDe: "d" })`), /mesmo nível/);
  assert.equal(escritas(m), n);
});

test("virar tarefa e voltar", () => {
  const m = mundo([item("x", { coluna: "b" }), item("y"), item("z"), item("w"), item("e"),
    tarefa("t", { hoje: HOJE, dia: HOJE, quando: "2026-12-22T09:00", alarme: "lembrete", prazo: "2026-12-24", sapo: true, bloco: { dia: HOJE, id: "h9" },
      plano: "pv", escala: "e1", ia: { estado: "mandar", agente: "Claude", pedido: "t" }, quem: "Claude", criado: 1 }),
    solto("p1", { pai: "t", ordem: 0 }), solto("p2", { pai: "t", ordem: 1 }), solto("p3", { pai: "t", ordem: 2, feitoEm: ONTEM }),
    tarefa("rep", { dia: HOJE, serie: { id: "s", data: HOJE } }), solto("r-s-20261222", { dia: AMANHA, serie: { id: "s", data: AMANHA } })],
  { cfg: Object.assign({}, CFG, SERIE), planos: [{ id: "pv", escalas: [{ id: "e1", nome: "Escala", feita: false }] }] });
  const t = m.r(`itemViraTarefa("x", { modo: "data", dia: "2026-12-23", hora: "15:00", prazo: "2026-12-24" }, ${AGORA}).item`);
  assert.deepEqual([t.lista, t.colecao, t.quando, t.alarme, t.prazo, t.coluna], ["proximas", "f", "2026-12-23T15:00", "lembrete", "2026-12-24", "b"]);
  assert.deepEqual([daLista(m, "x"), situacao(m, "x"), marca(m, "x")], ["f", "tarefa", "tarefa · qua, 23/12, 15:00"], "continua na lista, com a marca");
  m.r(`itemViraTarefa("y", { modo: "hoje" }, ${AGORA})`);
  assert.deepEqual([m.it("y").lista, m.it("y").hoje], ["proximas", HOJE]);
  m.r(`itemViraTarefa("z", { modo: "sem" }, ${AGORA})`);
  assert.deepEqual([m.it("z").lista, m.it("z").hoje, m.it("z").dia, m.it("z").quando, "alarme" in m.it("z")], ["proximas", null, null, null, false]);
  m.r(`itemViraTarefa("w", { modo: "data", dia: "2026-12-23", prazo: "2026-12-24T18:00" }, ${AGORA})`);
  assert.deepEqual([m.it("w").dia, m.it("w").quando, m.it("w").prazo], ["2026-12-23", null, "2026-12-24T18:00"]);
  /* as mensagens da folha dos passos, e nada gravado */
  const n = escritas(m);
  for (const [escolha, msg] of [[{ modo: "data" }, /^Error: Escolha o dia\.$/], [{ modo: "data", dia: "2026-12-20" }, /^Error: Escolha um dia que ainda não passou\.$/],
    [{ modo: "data", dia: HOJE, hora: "08:00" }, /^Error: Escolha um horário que ainda não passou\.$/], [{ modo: "sem", prazo: "amanhã" }, /prazo/i],
    [{ modo: "talvez" }, /sem data, hoje ou um dia/]]) assert.throws(() => m.r(`itemViraTarefa("e", ${J(escolha)}, ${AGORA})`), msg, J(escolha));
  assert.throws(() => m.r(`itemViraTarefa("x", { modo: "sem" })`), /já virou/);
  assert.equal(escritas(m), n);
  /* a folha dos passos usa a mesma conta */
  assert.deepEqual(m.r(`datasDaEscolha({ modo: "data", dia: "2026-12-23", hora: "15:00" }, ${AGORA})`), { erro: "", datas: { hoje: null, dia: null, quando: "2026-12-23T15:00" } });
  assert.equal(m.r(`virarTarefa({ lista: "passo" }, { modo: "data", dia: "2026-12-20" }, ${AGORA})`), "Escolha um dia que ainda não passou.");

  /* voltar a ser so item: o aviso antes, com as contas */
  assert.deepEqual(m.r(`oQueVoltaDesfaz("t")`), { passos: 2, repete: false, plano: { id: "pv", destino: "pv" }, processo: null });
  const v = m.r(`voltarASoItem("t").item`);
  assert.deepEqual([v.lista, v.colecao, v.hoje, v.dia, v.quando, v.prazo, v.sapo, v.bloco, v.plano, v.escala, !!v.ia, "alarme" in v, v.quem],
    ["colecao", "f", null, null, null, null, false, null, null, null, false, false, ""]);
  assert.deepEqual([situacao(m, "t"), marca(m, "t")], ["item", ""]);
  /* os passos abertos viram itens dentro dele; o concluido perde a mae e fica como tarefa concluida */
  assert.deepEqual(dentro(m, "t"), ["p1", "p2"]);
  for (const id of ["p1", "p2"]) assert.deepEqual((x => [x.lista, x.colecao, x.dentroDe, x.pai])(m.it(id)), ["colecao", "f", "t", undefined], id);
  assert.deepEqual((x => [x.lista, x.pai, x.feitoEm])(m.it("p3")), ["proximas", undefined, ONTEM]);
  assert.throws(() => m.r(`voltarASoItem("t")`), /já é só um item/);
  /* a repeticao acaba, pela funcao do app */
  assert.deepEqual(m.r(`oQueVoltaDesfaz("rep")`), { passos: 0, repete: true, plano: null, processo: null });
  m.r(`voltarASoItem("rep")`);
  assert.equal(m.r(`PV.cfg["serie.s"].ate`), HOJE);
  assert.equal(gravado(m, "r-s-20261222").lista, "lixo");
  assert.deepEqual([m.it("rep").lista, "serie" in m.it("rep"), m.it("rep").dia], ["colecao", false, null]);
});

test("virar plano e voltar", () => {
  const m = mundo([item("viagem", { titulo: "Viagem" }),
    /* os de dentro que a decolagem levou como passos do plano (levarItemParaOPlano, da Task 5), como os planos do app gravam */
    item("passagem", { lista: "passo", dentroDe: "viagem", plano: "pv", escala: "e1" }),
    item("hotel", { lista: "passo", dentroDe: "viagem", plano: "pv", escala: null }),
    solto("comum", { lista: "passo", plano: "pv", escala: "e1" })],
  { planos: [{ id: "pv", estado: "rascunho", origem: "viagem", escalas: [{ id: "e1", nome: "Escala", feita: false }] }] });
  assert.equal(m.r(`podeVirarPlano(PV.itens.get("viagem"))`), true);
  assert.equal(m.r(`fxPodeVirarPlano(PV.itens.get("viagem"))`), true);
  m.r(`PV.planos.get("pv").estado = "em_voo"; levarOrigem(PV.planos.get("pv"))`);
  const v = m.it("viagem");
  assert.deepEqual([v.lista, v.colecao, v.plano, v.antes.lista], ["origem", "f", "pv", "colecao"]);
  assert.deepEqual([situacao(m, "viagem"), daLista(m, "viagem")], ["plano", "f"]);
  assert.match(marca(m, "viagem"), /^plano de voo · \d+%$/);
  assert.deepEqual(naLista(m, "f"), ["viagem", "passagem", "hotel"]);
  m.r(`apagarPlanoInteiro("pv")`);
  const volta = m.it("viagem");
  assert.deepEqual([volta.lista, volta.colecao, volta.plano, "antes" in volta, situacao(m, "viagem")], ["colecao", "f", null, false, "item"]);
  for (const id of ["passagem", "hotel"]) assert.deepEqual((x => [x.lista, x.colecao, x.plano, x.escala, x.dentroDe])(m.it(id)), ["colecao", "f", null, null, "viagem"], id);
  assert.deepEqual(dentro(m, "viagem"), ["passagem", "hotel"], "voltam para a lista, e nao para o lixo");
  assert.equal(gravado(m, "comum").lista, "lixo", "o passo comum do plano vai para o lixo, como sempre");
});

test("Um dia de sempre", async () => {
  const m = mundo(["rev", "ficha", "editar", "anot", "anot2", "voo", "caso"].map(id => umdia(id, { mudado: VELHO })),
    { planos: [{ id: "pv", estado: "rascunho", origem: "voo", escalas: [] }] });
  const naUmDia = (id, esperada) => {
    assert.deepEqual([m.it(id).colecao, daLista(m, id)], ["umdia", "umdia"], id);
    if (typeof esperada === "string") assert.equal(marca(m, id), esperada, id); else assert.match(marca(m, id), esperada, id);
    assert.ok(naLista(m, "umdia").includes(id), id);
  };
  /* promover pela revisao, pela ficha e por editarTarefa: continua em Um dia, com a marca "tarefa" */
  abrirRevisao(m);
  irAoPasso(m, 7);
  toque(m, "rev-promover", { id: "rev" });
  m.r(`abrirEdicao("ficha")`);
  assert.equal(await m.r(`salvarItem("ficha", { lista: "proximas" })`), true);
  m.r(`editarTarefa("editar", { lista: "proximas" })`);
  for (const id of ["rev", "ficha", "editar"]) { assert.equal(m.it(id).lista, "proximas", id); naUmDia(id, "tarefa"); }
  /* virar anotacao, plano e processo: o mesmo */
  m.r(`editarTarefa("anot", { lista: "referencia" })`);
  m.r(`abrirEdicao("anot2")`);
  await m.r(`salvarItem("anot2", { lista: "referencia" })`);
  for (const id of ["anot", "anot2"]) naUmDia(id, "anotação");
  m.r(`PV.planos.get("pv").estado = "em_voo"; levarOrigem(PV.planos.get("pv"))`);
  naUmDia("voo", /^plano de voo · \d+%$/);
  m.r(`{ const p = procNovo({ id: "pr", titulo: "Caso" }); const x = copia(PV.itens.get("caso")); procDoItem(x, p); Banco.processo(p); Banco.item(x); }`);
  naUmDia("caso", "processo");
});

test("mandar para Um dia uma tarefa de Filmes", async () => {
  const m = mundo([tarefa("rev", { mudado: VELHO }), tarefa("editar", { hoje: HOJE, prazo: "2026-12-24" }), tarefa("ficha"),
    { id: "velha", titulo: "velha", lista: "umdia", colecao: "f" }, tarefa("deumdia", { colecao: "umdia" })]);
  const voltou = id => {
    assert.deepEqual([m.it(id).lista, m.it(id).colecao, daLista(m, id), situacao(m, id)], ["colecao", "f", "f", "item"], id);
    assert.ok(!naLista(m, "umdia").includes(id), id);
  };
  abrirRevisao(m);
  irAoPasso(m, 3);
  toque(m, "rev-umdia", { id: "rev" });
  voltou("rev");
  assert.equal(m.r("__brindes").pop(), "Voltou para Filmes.");
  m.r(`editarTarefa("editar", { lista: "umdia" })`);
  voltou("editar");
  assert.deepEqual([m.it("editar").hoje, m.it("editar").prazo], [null, null]);
  m.r(`abrirEdicao("ficha")`);
  assert.equal(await m.r(`salvarItem("ficha", { lista: "umdia" })`), true);
  voltou("ficha");
  assert.equal(m.r("__brindes").pop(), "Voltou para Filmes.");
  m.r("__desfazer()");
  assert.deepEqual([m.it("ficha").lista, m.it("ficha").colecao], ["proximas", "f"], "o Desfazer do aviso");
  /* a linha gravada por uma versao antiga (lista umdia, colecao f) le igual */
  assert.deepEqual([daLista(m, "velha"), situacao(m, "velha"), marca(m, "velha")], ["f", "item", ""]);
  assert.ok(naLista(m, "f").includes("velha") && !naLista(m, "umdia").includes("velha"));
  /* a tarefa que veio de Um dia volta para Um dia como sempre */
  m.r(`editarTarefa("deumdia", { lista: "umdia" })`);
  assert.deepEqual([m.it("deumdia").lista, daLista(m, "deumdia")], ["umdia", "umdia"]);
  /* o congestionamento (o dia dele tem a conta de horas livres dos testes do Hoje) */
  const c = mundo(["a", "b", "c", "d"].map((id, k) => solto(id, Object.assign({ minutos: 90, prazo: "2026-12-11", criado: k + 1 }, id === "a" ? { colecao: "f" } : {}))),
    { agoraEm: new Date(2026, 11, 10, 12, 0).getTime() });
  toque(c, "congestionamento");
  assert.match(c.html(), /<h2>Congestionamento<\/h2>/);
  toque(c, "hj-cg-painel", { id: "a", modo: "desistir" });
  assert.match(c.html(), /data-acao="hj-cg-umdia" data-id="a"/);
  toque(c, "hj-cg-umdia", { id: "a" });
  assert.deepEqual([c.it("a").lista, c.it("a").colecao, c.it("a").prazo], ["colecao", "f", null]);
  assert.ok(c.r("__brindes").includes("Voltou para Filmes."));
  toque(c, "hj-cg-umdia", { id: "b" });
  assert.equal(c.it("b").lista, "umdia", "a tarefa solta vai para Um dia como sempre");
});

test("item de lista não aceita data: vire tarefa antes", () => {
  const m = mundo([item("x"), item("y")]);
  const n = escritas(m);
  for (const c of [{ dia: HOJE }, { hoje: true }, { prazo: "2026-12-24" }, { sapo: true }, { quando: "2026-12-22T10:00" }])
    assert.throws(() => m.r(`editarTarefa("x", ${J(c)})`), /^Error: Isso é um item da lista Filmes\. Vire tarefa antes de pôr data\.$/, J(c));
  assert.throws(() => m.r(`editarTarefa("x", { plano: "pv" })`), /Vire tarefa antes/);
  assert.equal(escritas(m), n);
  m.r(`editarTarefa("x", { titulo: "Outro nome", nota: "ok" })`);
  assert.deepEqual([m.it("x").titulo, m.it("x").lista], ["Outro nome", "colecao"]);
  m.r(`editarTarefa("x", { lista: "proximas", dia: "2026-12-23" })`);
  assert.deepEqual([m.it("x").lista, m.it("x").dia, daLista(m, "x")], ["proximas", "2026-12-23", "f"], "saindo da lista na mesma gravacao, pode");
  /* para a Caixa de entrada, sai da lista */
  m.r(`editarTarefa("y", { lista: "entrada" })`);
  assert.deepEqual([m.it("y").lista, "colecao" in m.it("y"), daLista(m, "y")], ["entrada", false, ""]);
});

test("lixo e apagar lista", () => {
  let m = mundo([item("pai", { criado: 1 }), item("filho", { dentroDe: "pai", criado: 2 }), item("neto", { dentroDe: "filho", criado: 3 }),
    tarefa("tarefa", { dentroDe: "pai", criado: 4 }), solto("tp", { pai: "tarefa", ordem: 0, criado: 5 }), item("outro", { criado: 6 })]);
  const r = m.r(`jogarForaDaLista("pai")`);
  assert.deepEqual(r.levados.map(i => i.id), ["filho", "neto", "tarefa", "tp"]);
  assert.deepEqual(r.ficaram, []);
  for (const id of ["pai", "filho", "neto"]) assert.deepEqual((g => [g.lista, g.eraItem])(gravado(m, id)), ["lixo", true], id);
  for (const id of ["filho", "neto", "tarefa", "tp"]) assert.deepEqual((g => [g.lista, g.lixoCom])(gravado(m, id)), ["lixo", "pai"], id);
  assert.equal(gravado(m, "tarefa").eraItem, undefined, "a tarefa volta como tarefa");
  assert.deepEqual(naLista(m, "f"), ["outro"], "a tarefa de dentro vai junto, com os passos dela");
  /* voltam juntos: a Memoria poe o lixo no arquivo, de onde o Restaurar o acha */
  for (const id of ["pai", "filho", "neto", "tarefa", "tp"]) m.r(`PV.arquivo.push(${J(gravado(m, id))})`);
  m.r(`tirarDoLixoComPassos("pai")`);
  assert.deepEqual(naLista(m, "f"), ["pai", "filho", "neto", "tarefa", "outro"]);
  assert.deepEqual(dentro(m, "pai"), ["filho", "neto", "tarefa"]);
  for (const id of ["pai", "filho", "neto"]) assert.deepEqual((x => [x.lista, x.lixoCom || null])(m.it(id)), ["colecao", null], id);
  assert.deepEqual((x => [x.lista, x.colecao, x.lixoCom || null])(m.it("tarefa")), ["proximas", "f", null]);
  assert.deepEqual((x => [x.lista, x.pai, x.lixoCom || null])(m.it("tp")), ["proximas", "tarefa", null], "e o passo dela volta");
  /* do lixo de outra tela vai so ele: o que estava dentro sobe para a raiz */
  m.r(`mandarParaOLixoComRastro("pai")`);
  assert.deepEqual(naLista(m, "f"), ["filho", "neto", "tarefa", "outro"]);

  /* apagar a lista mandando os itens para o lixo: o que e so item vai; tarefa e plano so perdem a ligacao */
  m = mundo([item("p1"), item("p2", { feitoEm: ONTEM }), tarefa("t"), item("voo", { lista: "origem", plano: "pv", antes: { lista: "colecao", plano: null, escala: null } }),
    tarefa("fe", { lista: "feito", feitoEm: ONTEM - 864e5 }), item("g1", { colecao: "g" })], { planos: [{ id: "pv", origem: "voo", escalas: [] }] });
  m.r(`var __ordem = []; { const i = Banco.item, c = Banco.cfg; Banco.item = it => { __ordem.push("item"); i(it); }; Banco.cfg = p => { __ordem.push("cfg"); c(p); }; }`);
  assert.throws(() => m.r(`apagarLista("f", {})`), /lixo ou outra lista/);
  assert.throws(() => m.r(`apagarLista("f", { para: "f" })`), /lixo ou outra lista/);
  const { itens } = m.r(`apagarLista("f", { para: "lixo" })`);
  assert.equal(itens.length, 5);
  for (const id of ["p1", "p2"]) assert.deepEqual((g => [g.lista, g.eraItem])(gravado(m, id)), ["lixo", true], id);
  for (const [id, lista] of [["t", "proximas"], ["voo", "origem"], ["fe", "feito"]]) assert.deepEqual((x => [x.lista, "colecao" in x])(gravado(m, id)), [lista, false], id);
  assert.equal(gravado(m, "voo").plano, "pv");
  assert.equal(m.r(`listaPorId("f")`), null);
  assert.deepEqual(m.r("__ordem"), ["item", "item", "item", "item", "item", "cfg"], "os itens antes da chave da lista");
  /* apagar a lista passando tudo para outra */
  m = mundo([item("p1", { coluna: "b", criado: 1 }), item("p2", { dentroDe: "p1", criado: 2 }), tarefa("t", { criado: 3 }), item("g1", { colecao: "g", criado: 0 })]);
  m.r(`apagarLista("f", { para: "g" })`);
  assert.deepEqual(naLista(m, "g"), ["g1", "p1", "p2", "t"]);
  assert.deepEqual([m.it("p1").coluna, m.it("p2").dentroDe, m.it("t").lista], [undefined, "p1", "proximas"]);
  /* mudar de lista leva os de dentro; o de cima perde a coluna e o de cima dele */
  m = mundo([item("a", { coluna: "b", criado: 1 }), item("b", { dentroDe: "a", coluna: "b", criado: 2 }), item("c", { dentroDe: "b", criado: 3 }), item("g1", { colecao: "g" })]);
  m.r(`moverNaLista("a", { dentroDe: null })`);
  const mud = m.r(`mudarDeLista("b", "g")`);
  assert.deepEqual(mud.levados.map(i => i.id), ["c"]);
  assert.deepEqual(naLista(m, "g"), ["g1", "b", "c"]);
  assert.deepEqual([m.it("b").dentroDe, m.it("b").coluna, m.it("c").dentroDe, m.it("a").coluna], [undefined, undefined, "b", "b"]);
  /* para Um dia: o so item aberto fica como os de Um dia sempre ficaram */
  m.r(`mudarDeLista("b", "umdia")`);
  assert.deepEqual([m.it("b").lista, "colecao" in m.it("b"), naLista(m, "umdia")], ["umdia", false, ["b", "c"]]);
  assert.throws(() => m.r(`mudarDeLista("b", "umdia")`), /já está/);
});

test("lixo da lista: o plano e o processo de dentro ficam e sobem para a raiz; os de dentro deles vão", () => {
  const m = mundo([item("pai", { criado: 1 }), item("filho", { dentroDe: "pai", criado: 2 }),
    item("voo", { lista: "origem", plano: "pv", antes: { lista: "colecao", plano: null, escala: null }, dentroDe: "filho", criado: 3 }),
    item("mala", { dentroDe: "voo", criado: 4 }),
    item("caso", { lista: "origem", processo: "pr", antes: { lista: "colecao", plano: null, escala: null }, dentroDe: "pai", criado: 5 }),
    item("outro", { criado: 6 })],
  { planos: [{ id: "pv", origem: "voo", escalas: [] }], processos: [{ id: "pr", estado: "andamento" }] });
  const n = m.r("__gravou.length");
  const r = m.r(`jogarForaDaLista("pai")`);
  assert.deepEqual(r.levados.map(i => i.id), ["filho", "mala"]);
  assert.deepEqual(r.ficaram.map(i => i.id), ["voo", "caso"], "a confirmacao sabe o que fica");
  assert.ok(!m.r("__gravou").slice(n).some(g => g[1] === "voo" || g[1].id === "voo" || g[1].id === "caso"), "o plano e o processo nem sao gravados");
  assert.deepEqual((g => [g.lista, g.lixoCom, g.eraItem])(gravado(m, "mala")), ["lixo", "pai", true]);
  assert.deepEqual(naLista(m, "f"), ["voo", "caso", "outro"]);
  assert.deepEqual([situacao(m, "voo"), situacao(m, "caso")], ["plano", "processo"]);
  for (const id of ["pai", "filho", "mala"]) m.r(`PV.arquivo.push(${J(gravado(m, id))})`);
  m.r(`tirarDoLixoComPassos("pai")`);
  assert.deepEqual(naLista(m, "f"), ["pai", "filho", "voo", "mala", "caso", "outro"], "o Restaurar volta a arvore inteira");
});

test("voltar a ser só item: o limite de níveis e a posição dos passos", () => {
  const m = mundo([item("n1", { criado: 1 }), item("n2", { dentroDe: "n1", criado: 2 }), item("n3", { dentroDe: "n2", criado: 3 }),
    item("n4", { dentroDe: "n3", criado: 4 }), tarefa("t5", { dentroDe: "n4", criado: 5 }), item("irmao", { dentroDe: "n4", criado: 10 }),
    solto("s1", { pai: "t5", ordem: 0, criado: 20 }), solto("s2", { pai: "t5", ordem: 1, criado: 21 }),
    tarefa("t", { criado: 30 }), item("filho", { dentroDe: "t", ordemLista: 5, criado: 31 }),
    solto("q1", { pai: "t", ordem: 0, criado: 32 }), solto("q2", { pai: "t", ordem: 1, criado: 33 })]);
  /* t5 esta no 5o nivel: os passos nao cabem dentro dele e ficam logo depois dele, no mesmo nivel */
  m.r(`voltarASoItem("t5")`);
  const filhos = id => m.r(`listaArvore("f").nos.get(${J(id)}).filhos.map(n => n.it.id)`);
  assert.deepEqual(filhos("n4"), ["t5", "s1", "s2", "irmao"]);
  assert.deepEqual([m.it("s1").dentroDe, m.it("s2").dentroDe, dentro(m, "t5")], ["n4", "n4", []]);
  assert.ok(m.r(`Math.max(...[...listaArvore("f").nos.values()].map(n => n.nivel))`) < 5, "ninguem no 6o nivel");
  /* com lugar, entram dentro dele, depois dos que ja estavam la */
  m.r(`voltarASoItem("t")`);
  assert.deepEqual(filhos("t"), ["filho", "q1", "q2"]);
});

test("a linha antiga (lista umdia, colecao f) é só item de Filmes: ticar não conclui, e a ficha não a cria", async () => {
  const m = mundo([{ id: "velha", titulo: "velha", lista: "umdia", colecao: "f" }, item("x"), umdia("sonho")]);
  m.r(`ticarItemDaLista("velha", true, ${AGORA})`);
  const v = m.it("velha");
  assert.deepEqual([v.lista, v.colecao, v.feitoEm, daLista(m, "velha")], ["colecao", "f", AGORA, "f"]);
  assert.equal(m.r(`contaComoFeita(PV.itens.get("velha"))`), false, "nao e conquista nem vai para Concluidos");
  m.r(`ticarItemDaLista("velha", false)`);
  assert.deepEqual([m.it("velha").lista, m.it("velha").feitoEm, daLista(m, "velha")], ["colecao", null, "f"]);
  /* o de Um dia de verdade continua concluindo como sempre */
  m.r(`ticarItemDaLista("sonho", true, ${AGORA})`);
  assert.deepEqual([m.it("sonho").lista, m.it("sonho").feitoEm], ["umdia", AGORA]);
  /* a ficha: "Um dia" para um item de Filmes o deixa onde esta, como o editarTarefa */
  m.r(`abrirEdicao("x")`);
  assert.equal(await m.r(`salvarItem("x", { lista: "umdia" })`), true);
  assert.deepEqual([m.it("x").lista, m.it("x").colecao, daLista(m, "x")], ["colecao", "f", "f"]);
});

test("ficha: o item de lista recusa data, sapo e plano antes de mudar qualquer coisa", async () => {
  const DATA = "Isso é um item da lista Filmes. Vire tarefa antes de pôr data.", PLANO = "Isso é um item da lista Filmes. Vire tarefa antes de levar para um plano.";
  for (const [mexer, msg] of [
    [m => m.preencher({ "e-titulo": "Outro nome", "e-dia": "2026-12-23" }), DATA],
    [m => { m.preencher({ "e-titulo": "Outro nome" }); m.r("folhaAtual.E.sapo = true"); }, DATA],
    [m => { m.preencher({ "e-titulo": "Outro nome" }); m.r("folhaAtual.E.hoje = true"); }, DATA],
    [m => m.preencher({ "e-titulo": "Outro nome", "e-prazo": "2026-12-24" }), DATA],
    [m => m.preencher({ "e-titulo": "Outro nome", "e-plano": "pv|" }), PLANO],
  ]) {
    const m = mundo([item("x")], { planos: [{ id: "pv", escalas: [] }] });
    m.r(`abrirEdicao("x")`);
    mexer(m);
    const n = escritas(m);
    assert.equal(await m.r(`salvarItem("x")`), false, msg);
    assert.equal(m.r("__brindes").pop(), msg);
    assert.equal(escritas(m), n, "nada gravado");
    const x = m.it("x");
    assert.deepEqual([x.titulo, x.dia, x.hoje, x.sapo, x.plano, x.prazo || null], ["x", null, null, false, null, null], "nada mudou, nem o titulo");
  }
  /* saindo da lista na mesma gravacao, pode */
  const m = mundo([item("y")]);
  m.r(`abrirEdicao("y")`);
  m.preencher({ "e-dia": "2026-12-23" });
  assert.equal(await m.r(`salvarItem("y", { lista: "proximas" })`), true);
  assert.deepEqual([m.it("y").lista, m.it("y").dia, daLista(m, "y")], ["proximas", "2026-12-23", "f"]);
});

test("desfazer", () => {
  /* PV.itens sem o mudado e PV.cfg sem as chaves apagadas (gravar null apaga a chave) */
  const retrato = m => m.r(`({ itens: Object.fromEntries([...PV.itens].map(([id, i]) => { const x = copia(i); delete x.mudado; return [id, x]; })),
    cfg: Object.fromEntries(Object.entries(PV.cfg).filter(([, v]) => v !== null)) })`);
  const base = () => mundo([item("x", { coluna: "b", criado: 1 }), item("dentro", { dentroDe: "x", criado: 2 }), item("y", { criado: 3 }),
    tarefa("tx", { dentroDe: "x", criado: 4 }), solto("txp", { pai: "tx", ordem: 0 }),
    umdia("sonho"), solto("s1", { pai: "sonho", ordem: 0 }),
    tarefa("t", { hoje: HOJE, prazo: "2026-12-24" }), solto("p1", { pai: "t", ordem: 0 }), solto("p2", { pai: "t", ordem: 1, feitoEm: ONTEM }),
    tarefa("rep", { dia: HOJE, serie: { id: "s", data: HOJE } }), solto("r-s-20261222", { dia: AMANHA, serie: { id: "s", data: AMANHA } }),
    item("g1", { colecao: "g" })], { cfg: Object.assign({}, CFG, SERIE) });
  /* [nome, a acao, o que outro aparelho muda no meio] */
  const mexerItem = id => `{ const g = __gravou.filter(x => x[0] === "item" && x[1].id === ${J(id)}).pop()[1]; PV.itens.set(${J(id)}, Object.assign(copia(g), { titulo: "mudou em outro aparelho" })); }`;
  const mexerLista = chave => `Banco.cfg({ ${J(chave)}: Object.assign(copia(PV.cfg[${J(chave)}]), { nome: "Mudou em outro aparelho" }) })`;
  const acoes = [
    ["criarLista", `criarLista({ nome: "Séries" })`, `{ const k = Object.keys(PV.cfg).find(k => k.startsWith("lista.") && PV.cfg[k] && PV.cfg[k].nome === "Séries"); Banco.cfg({ [k]: Object.assign(copia(PV.cfg[k]), { nome: "Outra" }) }); }`],
    ["editarLista", `editarLista("f", { nome: "Cinema", colunas: [{ id: "a", nome: "A" }, { id: "c", nome: "C" }] })`, mexerLista("lista.f")],
    ["apagarLista para o lixo", `apagarLista("f", { para: "lixo" })`, mexerItem("t")],
    ["apagarLista para outra", `apagarLista("f", { para: "g" })`, mexerItem("x")],
    ["guardarNaLista", `guardarNaLista("f", [{ titulo: "Novo" }, { titulo: "Outro", dentroDe: "x" }])`, `{ const id = __r.itens[0].id; PV.itens.set(id, Object.assign(copia(PV.itens.get(id)), { titulo: "mudou" })); }`],
    ["ticar so item", `ticarItemDaLista("x", true)`, mexerItem("x")],
    ["ticar Um dia", `ticarItemDaLista("sonho", true)`, mexerItem("s1")],
    ["ticar tarefa", `ticarItemDaLista("t", true)`, mexerItem("p1")],
    ["mover", `moverNaLista("y", { dentroDe: "x", antesDe: "dentro" })`, mexerItem("y")],
    ["mover para a ultima coluna", `moverNaLista("x", { coluna: "c" })`, mexerItem("x")],
    ["mudarDeLista", `mudarDeLista("x", "g")`, mexerItem("dentro")],
    ["itemViraTarefa", `itemViraTarefa("y", { modo: "data", dia: "2026-12-23", hora: "15:00", prazo: "2026-12-24" })`, mexerItem("y")],
    ["voltarASoItem", `voltarASoItem("t")`, mexerItem("p2")],
    ["voltarASoItem que se repete", `voltarASoItem("rep")`, `Banco.cfg({ "serie.s": Object.assign(copia(PV.cfg["serie.s"]), { ate: "2027-01-01" }) })`],
    ["jogarForaDaLista", `jogarForaDaLista("x")`, mexerItem("dentro")],
    ["jogarForaDaLista (o passo da tarefa de dentro)", `jogarForaDaLista("x")`, mexerItem("txp")],
  ];
  for (const [nome, codigo, mexer] of acoes) {
    const m = base(), antes = retrato(m);
    m.r(`var __r = ${codigo}`);
    assert.notDeepEqual(retrato(m), antes, nome + ": a acao muda alguma coisa");
    assert.equal(m.r("desfazerLista(__r.rastro)"), true, nome);
    assert.deepEqual(retrato(m), antes, nome);
    /* outro aparelho mudou uma das linhas no meio: nao desfaz nada */
    const n = base();
    n.r(`var __r = ${codigo}`);
    n.r(mexer);
    const k = escritas(n);
    assert.equal(n.r("desfazerLista(__r.rastro)"), false, nome + " (mudou no meio)");
    assert.equal(escritas(n), k, nome + ": nada gravado");
  }
});

/* ---------- a onda final de correcoes ---------- */
test("mudar de lista e apagar a lista recusam o que levaria data para uma lista de itens, antes de gravar", () => {
  const DATA = "Um item de lista não tem data. Tire a data na ficha antes de guardar em Filmes.";
  const m = mundo([umdia("lembrete", { quando: "2026-12-28T09:00", alarme: "lembrete" }), umdia("estrela", { hoje: HOJE }),
    umdia("pai", { criado: 1 }), umdia("filho", { dentroDe: "pai", dia: "2026-12-30", criado: 2 }), umdia("livre"),
    tarefa("t", { colecao: "umdia", quando: "2026-12-28T10:00", alarme: "lembrete" })]);
  const n = escritas(m);
  for (const id of ["lembrete", "estrela"]) assert.throws(() => m.r(`mudarDeLista(${J(id)}, "f")`), new RegExp("^Error: " + DATA.replace(/\./g, "\\.") + "$"), id);
  assert.throws(() => m.r(`mudarDeLista("pai", "f")`), /^Error: Um item de lista não tem data\. Tire a data de “filho” na ficha antes de guardar em Filmes\.$/, "o de dentro com data");
  assert.equal(escritas(m), n, "nada gravado");
  assert.deepEqual([m.it("lembrete").lista, m.it("lembrete").quando, m.it("lembrete").alarme, m.it("estrela").hoje], ["umdia", "2026-12-28T09:00", "lembrete", HOJE]);
  assert.deepEqual(naLista(m, "f"), [], "nem o de cima foi");
  assert.equal(m.r(`listaDeHoje().some(i => i.id === "estrela")`), true, "a estrela continua no Hoje");
  /* a tarefa leva as datas (nao vira linha "colecao"); o item sem data vai */
  m.r(`mudarDeLista("t", "f")`);
  assert.deepEqual([m.it("t").lista, m.it("t").colecao, m.it("t").quando], ["proximas", "f", "2026-12-28T10:00"]);
  m.r(`mudarDeLista("livre", "f")`);
  assert.deepEqual([m.it("livre").lista, m.it("livre").colecao], ["colecao", "f"]);
  /* apagar a lista passando para outra: a linha antiga (umdia de Filmes) com data recusa; para o lixo, vai */
  const a = mundo([item("x"), { id: "velha", titulo: "Velha", lista: "umdia", colecao: "f", dia: "2026-12-30" }]);
  const k = escritas(a);
  assert.throws(() => a.r(`apagarLista("f", { para: "g" })`), /^Error: Um item de lista não tem data\. Tire a data de “Velha” na ficha antes de guardar em Ideias\.$/);
  assert.equal(escritas(a), k, "nada gravado");
  assert.ok(a.r(`listaPorId("f")`), "a lista continua");
  a.r(`apagarLista("f", { para: "umdia" })`);
  assert.deepEqual([a.it("velha").lista, a.it("velha").dia, "colecao" in a.it("velha")], ["umdia", "2026-12-30", false], "Um dia aceita data, como sempre");
});

test("o item de Um dia concluído e guardado no dia seguinte continua só item: ticado, sem a marca, e virar tarefa o reabre", () => {
  const m = mundo([umdia("viajar", { feitoEm: ONTEM, quando: "2026-12-20T09:00" }), umdia("aberto"),
    tarefa("velha", { colecao: "umdia", eraItem: true, feitoEm: ONTEM })]);
  m.r("guardarConcluidas()");
  const v = m.it("viajar");
  assert.deepEqual([v.lista, v.colecao, v.eraItem], ["feito", "umdia", true]);
  assert.deepEqual([situacao(m, "viajar"), marca(m, "viajar"), m.r(`ticadoNaLista(PV.itens.get("viajar"))`), daLista(m, "viajar")], ["item", "", true, "umdia"]);
  assert.equal(m.r(`contaComoFeita(PV.itens.get("viajar"))`), true, "continua em Concluídos, com as milhas");
  assert.throws(() => m.r(`voltarASoItem("viajar")`), /Ele já é só um item da lista/);
  /* a tarefa (que ficou com a marca velha de outra vez) e guardada como tarefa */
  assert.deepEqual([m.it("velha").lista, "eraItem" in m.it("velha"), situacao(m, "velha")], ["feito", false, "tarefa"]);
  /* mudar de lista: continua concluído (em Concluídos), ticado na outra lista */
  let n = mundo([umdia("viajar", { feitoEm: ONTEM })]);
  n.r("guardarConcluidas()");
  n.r(`mudarDeLista("viajar", "f")`);
  assert.deepEqual([n.it("viajar").lista, n.it("viajar").colecao, n.r(`contaComoFeita(PV.itens.get("viajar"))`), naLista(n, "f")], ["feito", "f", true, ["viajar"]]);
  assert.deepEqual([situacao(n, "viajar"), n.r(`ticadoNaLista(PV.itens.get("viajar"))`)], ["item", true]);
  /* virar tarefa: reabre em Próximas ações, sem a marca de só item, e sai do arquivo */
  n = mundo([umdia("viajar", { feitoEm: ONTEM })]);
  n.r("guardarConcluidas()");
  n.r(`PV.arquivo.push(copia(PV.itens.get("viajar")))`);
  n.r(`itemViraTarefa("viajar", { modo: "sem" })`);
  const t = n.it("viajar");
  assert.deepEqual([t.lista, t.feitoEm, t.colecao, "eraItem" in t, situacao(n, "viajar")], ["proximas", null, "umdia", false, "tarefa"]);
  assert.deepEqual(n.r(`PV.arquivo.map(i => i.id)`), [], "a cópia de Concluídos sai");
});

test("ficha: a linha antiga (lista umdia, colecao f) recusa data como o item de Filmes", async () => {
  const DATA = "Isso é um item da lista Filmes. Vire tarefa antes de pôr data.";
  const velha = () => mundo([{ id: "velha", titulo: "velha", lista: "umdia", colecao: "f" }, umdia("sonho")]);
  let m = velha();
  m.r(`abrirEdicao("velha")`);
  m.preencher({ "e-titulo": "Outro nome", "e-dia": "2026-12-23" });
  const n = escritas(m);
  assert.equal(await m.r(`salvarItem("velha")`), false);
  assert.equal(m.r("__brindes").pop(), DATA);
  assert.equal(escritas(m), n, "nada gravado");
  assert.deepEqual([m.it("velha").titulo, m.it("velha").dia], ["velha", null]);
  /* saindo para Próximas ações na mesma gravação, pode; o de Um dia de verdade aceita data, como sempre */
  m = velha();
  m.r(`abrirEdicao("velha")`);
  m.preencher({ "e-dia": "2026-12-23" });
  assert.equal(await m.r(`salvarItem("velha", { lista: "proximas" })`), true);
  assert.deepEqual([m.it("velha").lista, m.it("velha").dia, daLista(m, "velha")], ["proximas", "2026-12-23", "f"]);
  m.r(`abrirEdicao("sonho")`);
  m.preencher({ "e-dia": "2026-12-23" });
  assert.equal(await m.r(`salvarItem("sonho")`), true);
  assert.equal(m.it("sonho").dia, "2026-12-23");
});

/* ---- a lista de outra pessoa (listas compartilhadas) ---- */
const RETRATO_L9 = { dono: "u2", lista: "l9", convidado: "u1", estado: "aceito", nome_lista: "Compras", ver: "tick", colunas: null, mudado: 1 };
function mundoAlheio(itens = []) {
  const m = mundo([item("a1", { colecao: "l9", titulo: "Pão" }), item("meu", { colecao: "f" }), { id: "ent", titulo: "ent", lista: "entrada" }, ...itens]);
  m.r(`PV.compartilhamentos = ${J([RETRATO_L9])}; PV.pessoas = new Map(${J([["u2", { nome: "Bia", email: "bia@exemplo.com" }]])});
    PV.donoDe = new Map([["a1", "u2"]])`);
  return m;
}
const falha = (m, codigo, msg) => { const n = escritas(m); assert.throws(() => m.r(codigo), e => e.message === msg, codigo); assert.equal(escritas(m), n, "nada gravado: " + codigo); };
const SO_DONO = "Só quem criou a lista muda isso.";
const SO_NOVOS = "Essa lista é de outra pessoa: nela só dá para guardar itens novos.";

test("lista alheia: so relembrar e ordem", () => {
  const m = mundoAlheio();
  const { lista, rastro } = m.r(`editarLista("l9", { relembrar: true })`);
  assert.deepEqual(m.r(`PV.cfg["listaDeOutro.l9"]`), { relembrar: true, ordem: 100 });
  assert.equal(lista.dono, "u2");
  assert.ok(rastro);
  const n = escritas(m);
  falha(m, `editarLista("l9", { nome: "X" })`, SO_DONO);
  falha(m, `editarLista("l9", { ver: "quadro" })`, SO_DONO);
  falha(m, `editarLista("l9", { colunas: [{ nome: "A" }, { nome: "B" }] })`, SO_DONO);
  falha(m, `apagarLista("l9", { para: "lixo" })`, SO_DONO);
  falha(m, `apagarLista("l9", { para: "f" })`, SO_DONO);
  assert.equal(escritas(m), n);
});

test("nada meu entra na lista alheia", () => {
  const m = mundoAlheio();
  falha(m, `levarDaEntrada("ent", "l9")`, SO_NOVOS);
  falha(m, `mudarDeLista("meu", "l9")`, SO_NOVOS);
  falha(m, `apagarLista("f", { para: "l9" })`, SO_NOVOS);
});

test("item alheio nao muda de lista", () => {
  const m = mundoAlheio();
  falha(m, `mudarDeLista("a1", "f")`, "Esse item é da lista de outra pessoa: ele não muda de lista.");
});

test("item alheio vira tarefa minha e fica na lista", () => {
  const m = mundoAlheio();
  const antes = J(m.it("a1"));
  const nova = m.r(`var __r = itemViraTarefa("a1", { modo: "sem" }); __r.item`);
  const gravados = m.r("__gravou").filter(x => x[0] === "item");
  assert.equal(gravados.length, 1);
  assert.notEqual(nova.id, "a1");
  assert.deepEqual([nova.lista, nova.titulo, "colecao" in nova, "coluna" in nova, "dentroDe" in nova], ["proximas", "Pão", false, false, false]);
  assert.equal(m.r(`PV.donoDe.has(${J(nova.id)})`), false, "a tarefa e minha");
  assert.equal(J(m.it("a1")), antes, "o item da lista fica como esta");
  assert.equal(m.r("desfazerLista(__r.rastro)"), true);
  assert.equal(m.r(`PV.itens.has(${J(nova.id)})`), false, "desfazer apaga a tarefa nova");
  assert.equal(J(m.it("a1")), antes);
});

test("item alheio nao vira plano", () => {
  const m = mundoAlheio();
  m.r(`PV.planos.set("p9", novoPlano({ id: "p9", destino: "P" }))`);
  const n = escritas(m);
  assert.throws(() => m.r(`levarItemParaOPlano(PV.planos.get("p9"), "a1")`), e => e.message === "Na lista de outra pessoa, o item só vira tarefa sua.");
  assert.equal(escritas(m), n, "nada gravado");
});

test("guardar na lista alheia", () => {
  const m = mundoAlheio();
  const { itens } = m.r(`guardarNaLista("l9", [{ titulo: "Leite" }])`);
  assert.equal(itens.length, 1);
  assert.deepEqual([itens[0].colecao, itens[0].lista, itens[0].titulo], ["l9", "colecao", "Leite"]);
  assert.equal(m.r("__gravou").filter(x => x[0] === "item").length, 1);
});

test("voltar a ser so item tira os avisos antes da tarefa", () => {
  const m = mundo([tarefa("t", { dia: AMANHA, avisarAntes: [5] })]);
  assert.equal(m.r(`voltarASoItem("t").item.avisarAntes`), null);
  assert.equal(gravado(m, "t").avisarAntes, null);
  /* pela edicao para Um dia, com os avisos na mesma chamada */
  const m2 = mundo([tarefa("t", { dia: AMANHA })]);
  const it = m2.r(`editarTarefa("t", { lista: "umdia", avisarAntes: [5] })`);
  assert.deepEqual([it.lista, it.avisarAntes], ["colecao", null]);
});
