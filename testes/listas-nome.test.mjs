// O nome da lista na frente guarda direto (src/listas-nome.js): a regra pura (listaPeloNome), a arrumacao que leva os
// itens novos da Caixa de entrada (levarPeloNome), o Voltar para a Entrada e a faixa da aba Entrada (telas-entrada.js).
// Os pontos que a revisao olha: so com a leitura fresca do banco, o item com data fica, o item aberto nao e movido.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const SRC = new URL("../src/", import.meta.url), MCP = new URL("../mcp/", import.meta.url);
const AGORA = new Date(2026, 11, 21, 12, 0).getTime();  // segunda, 21/12/2026, meio-dia
const HORA = 36e5;
const CFG = { "lista.f": { nome: "Filmes", ordem: 1, ver: "tick", relembrar: false, criada: AGORA - 30 * 864e5 },
  "lista.e": { nome: "Fazer um dia empresa", ordem: 2, ver: "tick", relembrar: true, criada: AGORA - 30 * 864e5 },
  "lista.a": { nome: "Filmes antigos", ordem: 3, ver: "lista", relembrar: false, criada: AGORA - 30 * 864e5 } };
/* um item da Caixa de entrada, chegado ha uma hora (o apoio poe os de teste num plano: aqui, soltos) */
const entrada = (id, titulo, mais = {}) => Object.assign({ id, titulo, lista: "entrada", plano: null, escala: null, criado: AGORA - HORA }, mais);
function mundo(itens = [], { cfg = CFG, globais = {} } = {}) {
  const m = carregar({ agoraEm: AGORA, itens, globais });
  m.r(`PV.cfg = ${J(cfg)}`);
  return m;
}
const nome = (m, t) => m.r(`listaPeloNome(${J(t)}, listasCompletas())`);
const levar = m => m.r("levarPeloNome(agora())");
const toque = (m, acao, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(acao)}](${J(d)})`); };
const palco = m => m.el("palco").innerHTML;
/* o trecho da faixa "Foram direto para as listas" na aba Entrada ("" sem ela) */
const faixa = m => { const h = palco(m), k = h.indexOf('class="secao ent-pelo-nome"'); return k < 0 ? "" : h.slice(k, h.indexOf("</section>", k)); };

/* ---------- a regra ---------- */
test("listaPeloNome: os exemplos da regra (sem acento, maiúscula, pontuação e o s do fim; o nome mais comprido; na dúvida, nada)", () => {
  const m = mundo();
  for (const t of ["lista filmes Interestelar", "Lista Filmes. Interestelar", "na lista de filmes: Interestelar", "lista filme Interestelar"])
    assert.deepEqual(nome(m, t), { id: "f", resto: "Interestelar" }, t);
  assert.deepEqual(nome(m, "lista um dia, viajar"), { id: "umdia", resto: "viajar" }, "igualdade nao e duvida: Fazer um dia empresa tambem tem 'um dia'");
  assert.deepEqual(nome(m, "lista filmes antigos, Metrópolis"), { id: "a", resto: "Metrópolis" }, "entre dois nomes que servem, o mais comprido");
  for (const t of ["lista um dia empresa, contratar", "lista de compras: leite", "lista filmes", "listar filmes novos", "comprar lista filmes"])
    assert.equal(nome(m, t), null, t);
});

test("listaPeloNome: o resto guarda acentos e maiúsculas; 'das' e 'dos' também ligam; dois nomes iguais sem o s ficam em dúvida", () => {
  const m = mundo();
  assert.deepEqual(nome(m, "LISTA FÍLMES — O Auto da Compadecida"), { id: "f", resto: "O Auto da Compadecida" });
  assert.deepEqual(nome(m, "Na lista dos filmes: Duna"), { id: "f", resto: "Duna" });
  assert.deepEqual(nome(m, "lista filmes \"Ainda Estou Aqui\""), { id: "f", resto: "\"Ainda Estou Aqui\"" }, "as aspas do resto ficam");
  assert.equal(nome(m, "lista filmes ..."), null, "so pontuacao depois do nome e nada");
  m.r('PV.cfg = Object.assign({}, PV.cfg, { "lista.g": { nome: "Filme", ordem: 4 } })');
  assert.equal(nome(m, "lista filmes Interestelar"), null, "Filme e Filmes sao o mesmo nome sem o s: na duvida, nada");
  assert.equal(m.r(`listaPeloNome("lista filmes x", [{ id: "r", nome: ${J(RUIM)} }, null, { id: "", nome: "Filmes" }])`), null, "lista estranha nao quebra");
});

/* ---------- levarPeloNome ---------- */
test("levarPeloNome move e guarda a origem: o resto vira o título, no fim da lista; a foto e os detalhes ficam", () => {
  const anexo = { caminho: "dono/a.pdf", tipo: "application/pdf", nome: "a.pdf" };
  const m = mundo([
    { id: "x0", titulo: "Duna", lista: "colecao", colecao: "f", ordemLista: 7, plano: null, escala: null },
    entrada("v", "lista filmes Interestelar", { nota: "do diretor", fotos: ["dono/f.png"], anexos: [anexo], origem: "voz" }),
    entrada("u", "Lista um dia: aprender a velejar"),
    entrada("n", "comprar pão")]);
  assert.deepEqual(levar(m).sort(), ["u", "v"]);
  const v = m.it("v");
  assert.deepEqual([v.lista, v.colecao, v.titulo, v.ordemLista, v.nota, v.fotos, v.anexos, v.origem], ["colecao", "f", "Interestelar", 8, "do diretor", ["dono/f.png"], [anexo], "voz"]);
  assert.deepEqual(v.porNome, { texto: "lista filmes Interestelar", em: AGORA });
  const u = m.it("u");
  assert.deepEqual([u.lista, "colecao" in u, u.titulo, u.porNome.texto], ["umdia", false, "aprender a velejar", "Lista um dia: aprender a velejar"]);
  assert.equal(m.it("n").lista, "entrada");
  assert.deepEqual(m.r('itensDaLista("f").map(i => i.id)'), ["x0", "v"]);
  const gravou = m.r("__gravou.length");
  assert.deepEqual(levar(m), [], "uma vez so");
  assert.equal(m.r("__gravou.length"), gravou);
});

/* Review Focus 1: o celular abre com os dados do aparelho (cache); outro aparelho ja pode ter decidido o item. */
test("só com leitura fresca: na nuvem, com os dados velhos nada é gravado e o banco é lido de novo; depois da leitura, leva", () => {
  const m = mundo([entrada("v", "lista filmes Interestelar")]);
  m.r(`var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; return Promise.resolve(true); };
    PV.leuEm = PV.frescoEm = agora() - 60000`);
  assert.deepEqual(levar(m), []);
  assert.deepEqual([m.r("__gravou.length"), m.it("v").lista], [0, "entrada"], "nada gravado com os dados velhos");
  assert.equal(m.r("__leituras"), 1, "pede o banco de novo: a resposta cai no aoMudarDados");
  levar(m);
  assert.equal(m.r("__leituras"), 1, "uma leitura por vez");
  m.r("__agora += 31000");
  levar(m);
  assert.equal(m.r("__leituras"), 2, "passados 30 s, pede de novo");
  m.r("PV.leuEm = PV.frescoEm = agora()");  // a leitura chegou inteira
  assert.deepEqual(levar(m), ["v"]);
  assert.equal(m.it("v").colecao, "f");
  // abrindo do cache (o banco ainda nao foi lido nesta pagina): espera a leitura do ligar, sem pedir outra
  const n = mundo([entrada("v", "lista filmes Interestelar")]);
  n.r("var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; }; PV.leuEm = PV.frescoEm = 0");
  assert.deepEqual([levar(n), n.r("__leituras"), n.r("__gravou.length")], [[], 0, 0]);
  // sem nada para levar, nao le o banco a toa
  const o = mundo([entrada("n", "comprar pão")]);
  o.r("var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; }; PV.leuEm = PV.frescoEm = agora() - 60000");
  assert.deepEqual([levar(o), o.r("__leituras")], [[], 0]);
  // sem nuvem (o modo local), roda
  const p = mundo([entrada("v", "lista filmes Interestelar")]);
  assert.deepEqual(levar(p), ["v"]);
});

/* Mais de 1.000 tarefas ativas: a leitura vem cortada (frescoEm = 0) e nunca fica fresca. Ler de novo traria o mesmo
   corte, e cada leitura sao 10 consultas: a pedida que voltou cortada nao se pede de novo. A que falhou (leuEm parado),
   sim. */
test("leitura cortada: a leitura pedida voltou cortada, não pede outra; a que falhou tenta de novo depois de 30 s", () => {
  const m = mundo([entrada("v", "lista filmes Interestelar")]);
  m.r(`var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; return Promise.resolve(true); };
    PV.leuEm = agora() - 60000; PV.frescoEm = 0`);
  assert.deepEqual(levar(m), []);
  assert.equal(m.r("__leituras"), 1, "nunca pediu: pede uma");
  m.r("__agora += 2000; PV.leuEm = agora(); PV.frescoEm = 0");  // a pedida voltou, cortada
  for (const passo of [31000, 10 * 60000]) { m.r(`__agora += ${passo}`); assert.deepEqual(levar(m), []); }
  assert.equal(m.r("__leituras"), 1, "nenhuma leitura à toa");
  assert.equal(m.it("v").lista, "entrada", "com a lista cortada, nada é levado");
  m.r("PV.leuEm = PV.frescoEm = agora(); __agora += 60000");  // depois veio uma leitura inteira, e os dados envelheceram
  levar(m);
  assert.equal(m.r("__leituras"), 2, "a cortada era a de antes: pede de novo");

  const f = mundo([entrada("v", "lista filmes Interestelar")]);
  f.r(`var __leituras = 0; Banco.nuvem = true; Banco.atualizar = () => { __leituras++; return Promise.resolve(true); };
    PV.leuEm = PV.frescoEm = agora() - 60000`);
  levar(f);
  f.r("PV.frescoEm = 0; __agora += 10000");  // a pedida falhou: frescoEm zera e leuEm nao anda
  levar(f);
  assert.equal(f.r("__leituras"), 1, "dentro dos 30 s, espera");
  f.r("__agora += 21000");
  levar(f);
  assert.equal(f.r("__leituras"), 2, "passados 30 s, tenta de novo");
});

/* Review Focus 2: o Android e o Ditado so leem as cinco listas de sempre; levado, o lembrete calaria. */
test("item com data não sai da Entrada: hoje, dia, quando e prazo (e o resto do que é de tarefa)", () => {
  const casos = [["hoje", "2026-12-21"], ["dia", "2026-12-22"], ["quando", "2026-12-22T09:00"], ["prazo", "2026-12-23"],
    ["sapo", true], ["bloco", { dia: "2026-12-21", id: "h1430" }], ["serie", { id: "s1", data: "2026-12-21" }], ["pai", "mae"]];
  for (const [campo, valor] of casos) {
    const m = mundo([entrada("d", "lista filmes Duna", { [campo]: valor })]);
    assert.deepEqual(levar(m), [], campo);
    const d = m.it("d");
    assert.deepEqual([d.lista, d.titulo, d[campo]], ["entrada", "lista filmes Duna", valor], campo);
    assert.equal(m.r("__gravou.length"), 0, campo);
  }
});

/* Review Focus 3: ele esta mexendo no item; a regra nao o tira de baixo da mao dele. */
test("item aberto não é movido: na ficha e na triagem; fechou, vai", () => {
  const m = mundo([entrada("a", "lista filmes Duna"), entrada("b", "lista filmes Tenet")]);
  m.r('abrirEdicao("a")');
  assert.deepEqual(levar(m), ["b"], "a ficha de a esta aberta");
  assert.equal(m.it("a").lista, "entrada");
  m.r('abrirFolha({ menuDe: "a", desenhar: () => "" })');  // o menu (⋯) da ficha por cima dela
  assert.deepEqual(levar(m), []);
  m.r("fecharTodasAsFolhas()");
  assert.deepEqual(levar(m), ["a"]);

  const t = mundo([entrada("velho", "lista filmes Duna", { criado: AGORA - 2 * HORA }), entrada("novo", "lista filmes Tenet")]);
  t.r("abrirTriagem()");  // o cartao da vez e o mais antigo
  assert.match(t.html(), /id="t-titulo"[^>]*>lista filmes Duna<\/textarea>/);
  assert.deepEqual(levar(t), ["novo"], "o cartao da triagem fica; o resto da caixa vai");
  assert.equal(t.it("velho").lista, "entrada");
  t.r("fecharFolha()");
  assert.deepEqual(levar(t), ["velho"]);
});

test("lista criada depois não puxa o que já estava lá", () => {
  const cfg = { "lista.f": Object.assign({}, CFG["lista.f"], { criada: AGORA - HORA }) };
  const m = mundo([entrada("antes", "lista filmes Duna", { criado: AGORA - 2 * HORA }), entrada("junto", "lista filmes Tenet", { criado: AGORA - HORA }),
    entrada("depois", "lista filmes Interestelar", { criado: AGORA }), entrada("dia", "lista um dia, velejar", { criado: 5 })], { cfg });
  assert.deepEqual(levar(m).sort(), ["depois", "dia", "junto"], "Um dia existe desde sempre");
  assert.deepEqual([m.it("antes").lista, m.it("antes").titulo], ["entrada", "lista filmes Duna"]);
});

/* ---------- a faixa da Entrada e o Voltar ---------- */
test("faixa na Entrada: os levados há menos de 48 h que ainda são só item, com a lista e Voltar para a Entrada", () => {
  const m = mundo([entrada("v", "lista filmes Interestelar"), entrada("t", "lista filmes Tenet"), entrada("r", "lista filmes " + RUIM), entrada("n", "comprar pão")]);
  levar(m);
  m.r('itemViraTarefa("t", { modo: "sem" })');  // virou tarefa: nao e mais so item
  m.r('navegar("entrada")');
  const f = faixa(m);
  assert.match(f, /Foram direto para as listas/);
  assert.match(f, /data-ajuda="pelonome"/);
  assert.match(f, /Interestelar[^]*Filmes[^]*data-acao="ent-voltar" data-id="v"[^>]*>Voltar para a Entrada/);
  assert.ok(!f.includes('data-id="t"'), "a tarefa nao aparece");
  assert.ok(!f.includes("<img src=x") && f.includes("&quot;&gt;&lt;img src=x"), "o titulo passa por esc");
  assert.ok(palco(m).indexOf("ent-pelo-nome") < palco(m).indexOf("esperando decisão"), "a faixa vem antes da caixa");

  toque(m, "ent-voltar", { id: "v" });
  const v = m.it("v");
  assert.deepEqual([v.lista, v.titulo, "colecao" in v, "ordemLista" in v, v.porNome], ["entrada", "lista filmes Interestelar", false, false, { texto: "lista filmes Interestelar", em: AGORA, voltou: true }]);
  assert.equal(m.r("__brindes.at(-1)"), "Voltou para a Entrada.");
  assert.ok(!faixa(m).includes('data-id="v"'));
  assert.deepEqual(levar(m), [], "a regra nao o leva de novo");
  m.r("__desfazer()");
  assert.deepEqual([m.it("v").lista, m.it("v").colecao, m.it("v").titulo], ["colecao", "f", "Interestelar"], "o Desfazer devolve para a lista");
  m.r("desenhar()");
  assert.match(faixa(m), /data-id="v"/);

  m.r("__agora += 48 * 36e5 - 1; desenhar()");
  assert.match(faixa(m), /data-id="v"/, "ainda dentro das 48 h");
  m.r("__agora += 1; desenhar()");
  assert.equal(faixa(m), "", "com 48 h a faixa some");
});

test("o aviso de quem está com o app aberto: Foi para Filmes., com Desfazer que devolve para a Entrada", () => {
  const m = mundo([entrada("v", "lista filmes Interestelar"), entrada("d", "lista filmes Duna"), entrada("u", "lista um dia, velejar")]);
  const ids = levar(m);
  m.r('entAvisarLevados(["v"])');
  assert.equal(m.r("__brindes.at(-1)"), "Foi para Filmes.");
  m.r('entAvisarLevados(["v", "d"])');
  assert.equal(m.r("__brindes.at(-1)"), "2 itens foram para Filmes.");
  m.r(`entAvisarLevados(${J(ids)})`);
  assert.equal(m.r("__brindes.at(-1)"), "3 itens foram para as listas.");
  m.r("__desfazer()");
  for (const id of ["v", "d", "u"]) assert.deepEqual([m.it(id).lista, m.it(id).porNome.voltou], ["entrada", true], id);
  assert.equal(m.it("u").titulo, "lista um dia, velejar");
});

test("voltarParaEntrada recusa o que não veio pelo nome, o que já voltou e o que já virou tarefa", () => {
  const m = mundo([entrada("v", "lista filmes Interestelar"), { id: "x", titulo: "Duna", lista: "colecao", colecao: "f", plano: null, escala: null }]);
  levar(m);
  const erro = id => { try { m.r(`voltarParaEntrada(${J(id)})`); return ""; } catch (e) { return e.message; } };
  assert.match(erro("x"), /não foi para a lista pelo nome/);
  assert.match(erro("nada"), /não existe mais/);
  m.r('itemViraTarefa("v", { modo: "sem" })');
  assert.match(erro("v"), /já virou tarefa/);
  m.r('voltarASoItem("v")');
  assert.equal(erro("v"), "");
  assert.match(erro("v"), /já voltou/);
});

/* So o app com tela move pelo nome: a IA guarda pelo guardar_na_lista. O MCP carrega tudo menos o acoes.js. */
test("a regra roda só no app com tela: só o aoMudarDados (acoes.js) a chama; o MCP não", () => {
  const chamam = readdirSync(SRC).filter(a => a.endsWith(".js") && a !== "listas-nome.js" && /levarPeloNome\(/.test(readFileSync(new URL(a, SRC), "utf8")));
  assert.deepEqual(chamam, ["acoes.js"]);
  const fonte = readFileSync(new URL("acoes.js", SRC), "utf8"), ini = fonte.indexOf("function aoMudarDados()"), corpo = fonte.slice(ini, fonte.indexOf("\n}\n", ini));
  const k = corpo.indexOf("levarPeloNome(agora())");
  assert.ok(k > corpo.indexOf("gerarSePuder(") && k < corpo.indexOf("desenhar();"), "ao lado do gerarSePuder e antes do desenho");
  for (const a of readdirSync(MCP).filter(a => a.endsWith(".mjs"))) assert.doesNotMatch(readFileSync(new URL(a, MCP), "utf8"), /levarPeloNome/, a);
  assert.match(readFileSync(new URL("app-sem-tela.mjs", MCP), "utf8"), /filter\(\(a\) => a !== "config\.js" && a !== "acoes\.js"\)/, "o MCP nao carrega o acoes.js");
});

test("toda ajuda da faixa existe em AJUDA", () => {
  const m = mundo([entrada("v", "lista filmes Interestelar")]);
  levar(m);
  m.r('navegar("entrada")');
  for (const k of new Set([...palco(m).matchAll(/data-ajuda="([^"]+)"/g)].map(x => x[1]))) assert.ok(m.r(`Array.isArray(AJUDA[${J(k)}])`), k);
});
