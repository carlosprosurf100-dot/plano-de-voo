// As telas dos avisos insistentes (src/telas-avisos.js): o campo "Tipo de aviso" da ficha e do Virar tarefa, a linha da
// nao confirmada que a faixa do Hoje desenha, a lista de tipos e o editor. As assercoes do 3.0 (telas-avisos.test.mjs) vem
// para ca com os nomes de sempre; as da ficha velha, do "+" e da etiqueta "visto" ja moram no ficha.test, no
// captura.test e no componentes.test.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia
const PASSOU = "2026-12-10T11:00";
/* o banco de mentira ganha os tipos e as respostas; o aparelho que cala o aviso, anotado */
function com(opts = {}) {
  const m = carregar(Object.assign({ agoraEm: AGORA }, opts));
  m.r(`var __tipos = [], __resp = [], __parou = [], __opcoes = [];
    Banco.tipo = (id, p) => { __tipos.push([id, copia(p)]); PV.tipos.set(id, copia(p)); };
    Banco.resposta = r => { __resp.push(r); PV.respostas.set(r.item + "@" + r.quando, r); };
    { const real = Banco.item; Banco.item = (it, o) => { __opcoes.push(o || null); return real(it, o); }; }
    pararNoAparelho = k => { __parou.push(k); };`);
  return m;
}
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: "Pagar boleto", lista: "proximas", plano: null, escala: null, quando: PASSOU, alarme: "urgente" }, mais);
const acao = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES_AVISOS[${J(nome)}](${J(d)})`); };
const muda = (m, dados, v, evento = "change") => m.r(`mudouNoAviso({ dataset: ${J(dados)}, value: ${J(String(v))} }, ${J(evento)})`);
const gravados = (m, id) => m.r(`__gravou.filter(g => g[0] === "item" && g[1].id === ${J(id)}).map(g => g[1])`);

/* ---------- o campo Tipo de aviso ---------- */
test("nome de tipo com HTML aparece como texto, no campo e na lista de tipos", () => {
  const m = com();
  m.r(`PV.tipos.set("x", { ...copia(TIPOS_PADRAO.lembrete), nome: '<img src=x onerror="1">' })`);
  const campo = m.r(`campoTipo("e", "x")`);
  assert.ok(!campo.includes("<img") && campo.includes("&lt;img") && /value="x" selected/.test(campo));
  m.r("abrirTiposDeAviso()");
  assert.ok(!m.html().includes("<img") && m.html().includes("&lt;img"));
});

test("id de tipo estranho nao quebra o HTML", () => {
  const m = com();
  m.r(`PV.tipos.set('"><b>', { ...copia(TIPOS_PADRAO.lembrete), nome: "n" })`);
  assert.ok(!m.r(`campoTipo("e", "um")`).includes('"><b>'));
});

test("campo: sem alarme mostra 'Um aviso so'; sequencia propria mostra 'So nesta tarefa' e o resumo; tipo apagado mostra Lembrete", () => {
  const m = com();
  assert.match(m.r(`campoTipo("e", undefined)`), /value="um" selected/);
  const so = m.r(`campoTipo("e", copia(TIPOS_PADRAO.urgente))`);
  assert.match(so, /value="__so" selected/);
  assert.match(so, /14 avisos em 13 min/);
  assert.match(so, /data-acao="av-mudar-so"/);
  assert.match(m.r(`campoTipo("e", "nao-existe")`), /value="lembrete" selected/);
});

test("campoTipoDeAviso: o rotulo visivel, o '?' e os ids que a ficha e o Virar tarefa leem", () => {
  const m = com();
  const e = m.r(`campoTipoDeAviso({ alarme: "urgente" }, "e")`);
  assert.match(e, /^<div id="e-campo-alarme" class="campo-alarme">/);
  assert.match(e, /<label class="rotulo" for="e-alarme">Tipo de aviso<\/label><button type="button" class="ajuda" data-ajuda="tipoaviso"/);
  assert.match(e, /<select id="e-alarme" data-av-campo="e">/);
  assert.match(e, /value="urgente" selected/);
  assert.match(e, /Só nesta tarefa…/);
  const vt = m.r(`campoTipoDeAviso({ alarme: "lembrete" }, "vt")`);
  assert.match(vt, /id="vt-campo-alarme"/);
  assert.match(vt, /<select id="vt-alarme" data-av-campo="vt">/);
  /* sem dizer onde, vale a folha aberta */
  m.r(`PV.itens.set("a", novoItem(${J(tarefa("a"))})); abrirEdicao("a")`);
  assert.match(m.r("campoTipoDeAviso({ alarme: 'lembrete' })"), /<select id="e-alarme"/);
});

/* ---------- a ficha e o Virar tarefa ---------- */
test("ficha: sem hora, sem o campo; com hora e sem alarme, 'Um aviso so' no campo desta tela", () => {
  const m = com({ itens: [tarefa("a", { quando: null, alarme: undefined }), tarefa("b", { alarme: undefined })] });
  m.r('abrirEdicao("a")');
  assert.equal(m.r("folhaAtual.E.alarme"), "lembrete");
  assert.ok(!m.html().includes('id="e-alarme"'), "o tipo so faz sentido com hora");
  m.r('abrirEdicao("b")');
  assert.equal(m.r("folhaAtual.E.alarme"), "um");
  assert.match(m.html(), /<div id="e-campo-alarme" class="campo-alarme">/);
  assert.match(m.html(), /<select id="e-alarme" data-av-campo="e">[\s\S]*value="um" selected/);
});

test("ficha: trocar o tipo no campo muda a folha e vale ao salvar", async () => {
  const m = com({ itens: [tarefa("a")] });
  m.r('abrirEdicao("a")');
  muda(m, { avCampo: "e" }, "lembrete");
  assert.equal(m.r("folhaAtual.E.alarme"), "lembrete");
  assert.match(m.r('document.getElementById("e-campo-alarme").innerHTML'), /value="lembrete" selected/, "o campo se refaz com o resumo do tipo novo");
  m.preencher({});
  await m.r('salvarItem("a")');
  assert.equal(gravados(m, "a").pop().alarme, "lembrete");
});

test("'So nesta tarefa': abre o editor por cima da ficha com a copia do tipo; salvar volta para a ficha com o digitado e a sequencia", async () => {
  const m = com({ itens: [tarefa("a")] });
  m.r('abrirEdicao("a"); var __ficha = folhaAtual');
  m.preencher({ "e-titulo": "digitado e nao salvo", "e-alarme": "__so" });
  muda(m, { avCampo: "e" }, "__so");
  assert.equal(m.r("folhaAtual.Av.so"), true);
  assert.equal(m.r("folhaAtual.Av.plano.passos.length"), 14);
  assert.match(m.html(), /<h2>Só nesta tarefa<\/h2>/);
  assert.ok(!m.html().includes('id="av-nome"'), "a sequencia so desta tarefa nao tem nome");
  assert.equal(m.r("__ficha.E.titulo"), "digitado e nao salvo", "a ficha guardou o digitado ao sair da tela");
  assert.equal(m.r("__ficha.E.alarme"), "urgente", "escolher 'So nesta' nao troca o tipo antes de salvar");
  muda(m, { avRapido: "bipes" }, 2);
  acao(m, "av-salvar");
  assert.equal(m.r("folhaAtual === __ficha"), true);
  assert.equal(m.r("folhaAtual.E.alarme.passos.length"), 6);
  assert.match(m.html(), /value="__so" selected/);
  assert.match(m.html(), /data-acao="av-mudar-so"/);
  assert.match(m.html(), /digitado e nao salvo/);
  assert.deepEqual(m.r("__tipos"), [], "a sequencia de uma tarefa nao vira tipo");
  // fechar o editor sem salvar volta para a ficha e mantem o que valia
  acao(m, "av-mudar-so");
  muda(m, { avRapido: "bipes" }, 9);
  m.r("fecharFolha()");
  assert.equal(m.r("folhaAtual === __ficha"), true);
  assert.equal(m.r("folhaAtual.E.alarme.passos.length"), 6);
  // salvar a tarefa grava a sequencia dela
  m.preencher({ "e-alarme": "__so" });
  await m.r('salvarItem("a")');
  const it = gravados(m, "a").pop();
  assert.equal(it.alarme.passos.length, 6);
  assert.equal(it.titulo, "digitado e nao salvo");
  m.r('abrirEdicao("a")');
  assert.match(m.html(), /value="__so" selected/, "a ficha aberta de novo mostra a sequencia propria");
  muda(m, { avCampo: "e" }, "lembrete");
  assert.equal(m.r("folhaAtual.E.alarme"), "lembrete", "voltar a um tipo deixa a sequencia propria");
});

test("Virar tarefa: o campo e o do tipo de aviso, e 'So nesta tarefa' vale para a tarefa que nasce", () => {
  const m = com({ planos: [{ id: "p", escalas: [{ id: "e1", nome: "E1", feita: false }] }], itens: [{ id: "s", titulo: "Pedir amostras" }] });
  m.semTrava(); m.r('ACOES["virar-tarefa"]({ id: "s" })');
  assert.match(m.html(), /<div id="vt-campo-alarme" class="campo-alarme" hidden>/, "sem hora, o tipo fica escondido");
  assert.match(m.html(), /<select id="vt-alarme" data-av-campo="vt">[\s\S]*value="lembrete" selected/);
  m.preencher({ "vt-dia": "2026-12-12", "vt-hora": "09:00", "vt-alarme": "__so" });
  muda(m, { avCampo: "vt" }, "__so");
  assert.equal(m.r("folhaAtual.Av.so"), true);
  assert.equal(m.r("pilhaDeFolhas[pilhaDeFolhas.length - 2].VT.alarme"), "lembrete", "o '__so' do campo nunca vira o tipo");
  muda(m, { avRapido: "suaves" }, 1);
  acao(m, "av-sim");  // o lembrete tem bipes subindo: reduzir pergunta antes
  acao(m, "av-salvar");
  assert.equal(m.r("typeof folhaAtual.VT.alarme"), "object");
  assert.match(m.html(), /id="vt-hora" value="09:00"/, "a hora digitada continua");
  assert.match(m.html(), /<div id="vt-campo-alarme" class="campo-alarme">/, "com a hora, o tipo aparece");
  m.preencher({ "vt-dia": "2026-12-12", "vt-hora": "09:00", "vt-alarme": "__so" });
  m.semTrava(); m.r('FORMS["vt-data"]()');
  const t = gravados(m, "s").pop();
  assert.deepEqual([t.lista, t.quando, typeof t.alarme, t.alarme.passos.length], ["proximas", "2026-12-12T09:00", "object", 1]);
});

test("Virar tarefa: sem hora, o tipo de aviso fica escondido; escrever a hora mostra, apagar esconde", () => {
  const m = com({ planos: [{ id: "p", escalas: [{ id: "e1", nome: "E1", feita: false }] }], itens: [{ id: "s", titulo: "Ler o contrato" }] });
  m.semTrava(); m.r('ACOES["virar-tarefa"]({ id: "s" })');
  assert.match(m.html(), /<div id="vt-campo-alarme" class="campo-alarme" hidden>/);
  const caixa = 'document.getElementById("vt-campo-alarme").hidden';
  m.preencher({ "vt-dia": "2030-02-01", "vt-hora": "09:00" });
  m.r('mudouNoAviso({ id: "vt-hora", dataset: {}, value: "09:00" }, "input")');
  assert.equal(m.r(caixa), false, "com hora, ele aparece");
  m.preencher({ "vt-dia": "2030-02-01", "vt-hora": "" });
  m.r('mudouNoAviso({ id: "vt-hora", dataset: {}, value: "" }, "change")');
  assert.equal(m.r(caixa), true, "sem hora de novo, some");
  assert.equal(m.r("avDoAviso({ id: 'vt-hora', dataset: {}, closest: () => ({}) })"), true, "o ouvinte da pagina escuta a hora do Virar tarefa");
  m.r('folhaAtual.VT.hora = "09:00"; redesenharFolha()');
  assert.match(m.html(), /<div id="vt-campo-alarme" class="campo-alarme">/, "redesenhada com hora, aparece");
  /* a hora digitada vale: virou lembrete com o tipo escolhido */
  m.preencher({ "vt-dia": "2030-02-01", "vt-hora": "09:00", "vt-alarme": "lembrete" });
  m.semTrava(); m.r('FORMS["vt-data"]()');
  const t = gravados(m, "s").pop();
  assert.deepEqual([t.quando, t.alarme], ["2030-02-01T09:00", "lembrete"]);
});

/* ---------- a ficha: datas e tipo ao salvar (do 3.0) ---------- */
test("mudar a data ou o tipo na ficha vale; apagar a data tambem", async () => {
  const m = com({ itens: [tarefa("a")] });
  m.r('abrirEdicao("a")');
  muda(m, { avCampo: "e" }, "lembrete");
  m.preencher({ "e-quando": "2099-05-05T08:00", "e-alarme": "lembrete" });
  await m.r('salvarItem("a")');
  let it = gravados(m, "a").pop();
  assert.equal(it.quando, "2099-05-05T08:00");
  assert.equal(it.alarme, "lembrete");
  const n = com({ itens: [tarefa("a")] });
  n.r('abrirEdicao("a")');
  n.preencher({ "e-quando": "" });
  await n.r('salvarItem("a")');
  it = gravados(n, "a").pop();
  assert.equal(it.quando, null, "apagar a data apaga o lembrete");
});

test("tarefa antiga so com a data (sem hora) nao perde a data ao salvar o titulo, e nao ganha tipo de aviso", async () => {
  const m = com({ itens: [tarefa("a", { quando: "2099-05-05", alarme: undefined })] });
  m.r('abrirEdicao("a")');
  assert.match(m.html(), /value="2099-05-05T09:00"/);
  assert.match(m.html(), /value="um" selected/, "o campo mostra Um aviso so");
  m.preencher({ "e-titulo": "x", "e-quando": "2099-05-05T09:00", "e-alarme": "um" });
  await m.r('salvarItem("a")');
  const it = gravados(m, "a").pop();
  assert.equal(it.titulo, "x");
  assert.equal(it.quando, "2099-05-05");
  assert.equal("alarme" in it, false, "lembrete que ja existia continua com um aviso so");
});

/* ---------- a linha da nao confirmada (a faixa e do Hoje) ---------- */
test("linha da nao confirmada: Feito, Adiar e Visto, com o titulo como texto; a faixa do Hoje usa esta linha", () => {
  const m = com({ itens: [tarefa("a", { titulo: "<b>oi</b>" })] });
  const h = m.r('blocoNaoConfirmada(PV.itens.get("a"))');
  for (const x of ["feito", "visto"]) assert.ok(h.includes(`data-acao="aviso-resp" data-id="a" data-r="${x}"`), x);
  assert.ok(h.includes('data-acao="aviso-adiar"') && h.includes("&lt;b&gt;oi") && !h.includes("<b>oi</b>"));
  assert.match(h, /data-acao="editar" data-id="a"/);
  const faixa = m.r("blocoNaoConfirmados()");
  assert.match(faixa, /Não confirmada/);
  assert.match(faixa, /data-acao="aviso-resp" data-id="a" data-r="feito"/);
  assert.ok(!faixa.includes("hj-aviso-"), "com esta linha, a faixa nao usa a de reserva");
  assert.match(m.r("telaHoje()"), /data-acao="aviso-resp" data-id="a"/);
});

test("nao confirmada tem Escolher horario e abre a folha Quando", () => {
  const m = com({ itens: [tarefa("a")] });
  acao(m, "aviso-adiar", { id: "a" });
  const h = m.r('blocoNaoConfirmada(PV.itens.get("a"))');
  for (const t of ["10 min", "1 hora", "Amanhã", "Escolher horário"]) assert.ok(h.includes(t), t);
  assert.ok(h.includes('data-acao="aviso-horario" data-id="a"'));
  acao(m, "aviso-horario", { id: "a" });
  assert.match(m.html(), /<h2>Quando<\/h2>/);
  assert.ok(!m.r('blocoNaoConfirmada(PV.itens.get("a"))').includes('data-r="adiado"'), "a linha de adiar fechou");
});

test("adiar na linha abre as quatro opcoes so daquela tarefa", () => {
  const m = com({ itens: [tarefa("a"), tarefa("b")] });
  acao(m, "aviso-adiar", { id: "a" });
  const h = m.r("blocoNaoConfirmados()");
  for (const o of ["10", "60", "amanha"]) assert.ok(h.includes(`data-id="a" data-r="adiado" data-o="${o}"`), o);
  assert.ok(h.includes('data-acao="aviso-horario" data-id="a"'));
  assert.ok(!h.includes('data-acao="aviso-horario" data-id="b"'));
  assert.ok(!h.includes('data-id="b" data-r="adiado"'));
});

test("as tres respostas chegam ao banco do jeito certo", () => {
  const m = com({ itens: [tarefa("a")] });
  acao(m, "aviso-resp", { id: "a", r: "visto" });
  assert.deepEqual(m.r("__resp"), [{ item: "a", quando: PASSOU, resposta: "visto" }]);
  assert.equal(m.r("__gravou.length"), 0);
  assert.equal(m.r("__brindes").pop(), "Visto. A tarefa continua aberta.");
  acao(m, "aviso-resp", { id: "a", r: "feito" });
  assert.ok(gravados(m, "a").pop().feitoEm > 0);
  assert.match(m.r("__brindes").pop(), /\+250 milhas/, "Feito conclui pela ficha (milhas e celebracao)");
  for (const opcao of ["10", "60", "amanha"]) {
    const a = com({ itens: [tarefa("a")] });
    acao(a, "aviso-resp", { id: "a", r: "adiado", o: opcao });
    const it = gravados(a, "a").pop();
    assert.deepEqual(a.r("__opcoes").pop(), { porAdiar: true });
    assert.equal(it.feitoEm, null);
    assert.ok(it.quando > PASSOU, opcao + " " + it.quando);
    if (opcao === "amanha") assert.equal(it.quando, "2026-12-11T11:00");
    if (opcao === "10") assert.equal(it.quando, "2026-12-10T12:10");
    assert.deepEqual(a.r("__parou"), ["a@" + PASSOU], "cala a hora antiga, a que estava tocando");
    assert.match(a.r("__brindes").pop(), /^Adiada para /);
  }
  assert.deepEqual(m.r("__parou"), ["a@" + PASSOU, "a@" + PASSOU]);
});

test("responder a uma tarefa que sumiu ou sem data nao faz nada; resposta ou opcao desconhecida tambem nao", () => {
  const m = com({ itens: [tarefa("a", { quando: null }), tarefa("b")] });
  m.r('responderAviso("nao-existe", "feito"); responderAviso("a", "visto")');
  acao(m, "aviso-resp", { id: "b", r: "adiado", o: "999" });
  acao(m, "aviso-resp", { id: "b", r: "qualquer" });
  assert.deepEqual([m.r("__gravou"), m.r("__resp")], [[], []]);
});

test("toque duplo: o segundo nao vale para a tarefa que subiu para o mesmo lugar", () => {
  for (const resposta of ["feito", "visto"]) {
    const m = com({ itens: [tarefa("a"), tarefa("b")] });
    acao(m, "aviso-resp", { id: "a", r: resposta });
    m.r(`ACOES_AVISOS["aviso-resp"]({ id: "b", r: "${resposta}" })`);
    assert.equal(m.r("__gravou.length + __resp.length"), 1, resposta);
    acao(m, "aviso-resp", { id: "b", r: resposta });
    assert.equal(m.r("__gravou.length + __resp.length"), 2, resposta);
  }
});

test("toque duplo em Adiar nao escolhe '1 hora' sem querer", () => {
  const m = com({ itens: [tarefa("a")] });
  acao(m, "aviso-adiar", { id: "a" });
  m.r('ACOES_AVISOS["aviso-resp"]({ id: "a", r: "adiado", o: "60" })');
  assert.equal(m.r("__gravou.length"), 0);
  acao(m, "aviso-resp", { id: "a", r: "adiado", o: "60" });
  assert.equal(m.r("__gravou.length"), 1);
});

test("a lista que muda sozinha (resposta em outro aparelho) tambem protege o toque; redesenhar igual, nao", () => {
  const m = com({ itens: [tarefa("a"), tarefa("b")] });
  m.r("blocoNaoConfirmados(); botoesMudaramEm = 0; blocoNaoConfirmados()");
  assert.equal(m.r("botoesMudaramEm"), 0);
  m.r(`PV.respostas.set("a@${PASSOU}", {}); blocoNaoConfirmados()`);
  assert.ok(m.r("botoesMudaramEm") > 0);
});

/* ---------- a lista de tipos e o editor ---------- */
test("lista de tipos: Lembrete e Urgente primeiro, 'Um aviso so' sem abrir; abrir pelo Ajustes (av-tipos)", () => {
  const m = com();
  m.r(`PV.tipos.set("r", { ...copia(TIPOS_PADRAO.lembrete), nome: "Remédio" })`);
  acao(m, "av-tipos");
  const h = m.html();
  assert.match(h, /<h2>Tipos de aviso<\/h2>/);
  assert.match(h, /data-ajuda="tipoaviso"/);
  const ordem = [...h.matchAll(/<b>([^<]+)<\/b>/g)].map(x => x[1]);
  assert.deepEqual(ordem, ["Lembrete", "Urgente", "Remédio", "Um aviso só"]);
  assert.match(h, /<div class="escolha parada">/);
  assert.ok(!h.includes('data-acao="av-editar" data-id="um"'));
  assert.match(h, /<svg/);
  assert.match(h, /data-acao="av-novo">Criar um tipo</);
  assert.equal(m.r("folhaAtual.viva"), true);
  assert.equal(m.r("ACOES['av-tipos'] === ACOES_AVISOS['av-tipos'] && typeof abrirTiposDeAviso"), "function");
});

test("editor: nao salva com erro, mostra o motivo, e nao perde o que foi digitado", () => {
  const m = com();
  m.r(`abrirEditorDeTipo({ id: "x", plano: { ...copia(TIPOS_PADRAO.lembrete), nome: "" }, aoSalvar: p => __tipos.push(["salvou", p]) })`);
  m.campos["#av-nome"] = { value: "   " };
  acao(m, "av-salvar");
  assert.deepEqual(m.r("__tipos"), []);
  assert.match(m.html(), /Dê um nome/);
  m.campos["#av-nome"] = { value: ' Meu "tipo" ' };
  acao(m, "av-salvar");
  assert.equal(m.r("__tipos[0][1].nome"), 'Meu "tipo"');
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("__brindes").pop(), "Tipo de aviso salvo.");
});

test("editor: ajuste que apaga algo pergunta antes; 'nao' mantem e 'sim' muda", () => {
  const m = com();
  m.r(`abrirEditorDeTipo({ id: "lembrete", plano: copia(TIPOS_PADRAO.lembrete), aoSalvar() {} })`);
  muda(m, { avRapido: "suaves" }, 1);
  assert.equal(m.r("folhaAtual.Av.plano.passos.length"), 3);
  assert.match(m.html(), /data-acao="av-sim"/);
  acao(m, "av-nao");
  assert.equal(m.r("folhaAtual.Av.plano.passos.length"), 3);
  assert.doesNotMatch(m.html(), /data-acao="av-sim"/);
  muda(m, { avRapido: "suaves" }, 1); acao(m, "av-sim");
  assert.equal(m.r("folhaAtual.Av.plano.passos.length"), 1);
  muda(m, { avRapido: "bipes" }, 3);
  assert.equal(m.r("folhaAtual.Av.plano.passos.length"), 4);  // nada a perder: muda direto
});

test("editor: aviso por aviso muda, adiciona (ate 20) e tira (deixa pelo menos 1)", () => {
  const m = com();
  m.r(`abrirEditorDeTipo({ id: "lembrete", plano: copia(TIPOS_PADRAO.lembrete), aoSalvar() {} })`);
  acao(m, "av-detalhes");
  assert.match(m.html(), /aria-expanded="true"/);
  assert.match(m.html(), /id="av-e1"/);
  const passo = (k, c, v) => muda(m, { avK: String(k), avC: c }, v);
  passo(1, "espera", 7); passo(1, "bipes", 9); passo(2, "jeito", "vibrar");
  assert.deepEqual(m.r("folhaAtual.Av.plano.passos.slice(1)"), [{ espera: 7, jeito: "bipar", bipes: 9 }, { espera: 5, jeito: "vibrar", bipes: 0 }]);
  passo(2, "jeito", "furar");
  assert.equal(m.r("folhaAtual.Av.plano.passos[2].bipes"), 1);
  passo(1, "bipes", ""); passo(1, "espera", "abc");
  assert.deepEqual(m.r("folhaAtual.Av.plano.passos[1]"), { espera: 7, jeito: "bipar", bipes: 9 });  // valor vazio nao estraga
  for (let k = 0; k < 30; k++) acao(m, "av-mais");
  assert.equal(m.r("folhaAtual.Av.plano.passos.length"), 20);
  for (let k = 0; k < 30; k++) acao(m, "av-tirar", { k: "0" });
  assert.deepEqual(m.r("folhaAtual.Av.plano.passos.map(p => p.espera)"), [0]);
  muda(m, { avRepetir: "vezes" }, 4); acao(m, "av-simbolo", { s: "sirene" });
  assert.deepEqual(m.r("[folhaAtual.Av.plano.repetir.vezes, folhaAtual.Av.plano.simbolo]"), [4, "sirene"]);
});

test("editor: arrastar a faixa so mostra o numero; soltar ajusta", () => {
  const m = com();
  m.r(`abrirEditorDeTipo({ id: "lembrete", plano: copia(TIPOS_PADRAO.lembrete), aoSalvar() {} })`);
  m.r('var __mostra = document.getElementById("av-v-intervalo"); __mostra.dataset = { unidade: " min" }');
  m.r('mudouNoAviso({ dataset: { avRapido: "intervalo", avMostra: "av-v-intervalo" }, value: "9" }, "input")');
  assert.equal(m.r("__mostra.textContent"), "9 min");
  assert.equal(m.r("folhaAtual.Av.plano.passos[1].espera"), 5, "arrastando nao muda o plano");
  m.r('mudouNoAviso({ dataset: { avRapido: "intervalo", avMostra: "av-v-intervalo" }, value: "9" }, "change")');
  assert.deepEqual(m.r("folhaAtual.Av.plano.passos.map(p => p.espera)"), [0, 9, 9]);
});

test("editor: fabrica tem 'Voltar ao padrao' e nao tem 'Apagar'; tipo criado e o contrario; 'um' nao abre", () => {
  const m = com();
  m.r("abrirTiposDeAviso()");
  acao(m, "av-editar", { id: "urgente" });
  assert.ok(m.html().includes('data-acao="av-padrao"') && !m.html().includes('data-acao="av-apagar"'));
  muda(m, { avRapido: "bipes" }, 2); acao(m, "av-padrao");
  assert.equal(m.r("folhaAtual.Av.plano.passos.length"), 14);
  m.r("fecharFolha()");
  assert.match(m.html(), /<h2>Tipos de aviso<\/h2>/, "fechar o editor volta para a lista");
  m.r(`PV.tipos.set("x", { ...copia(TIPOS_PADRAO.lembrete), nome: "Meu" })`);
  acao(m, "av-editar", { id: "x" });
  assert.ok(!m.html().includes('data-acao="av-padrao"') && m.html().includes('data-acao="av-apagar"'));
  acao(m, "av-apagar");  // o primeiro toque so pergunta
  assert.deepEqual(m.r("__tipos"), []);
  assert.match(m.html(), /Quem usa este tipo passa a usar o Lembrete\./);
  acao(m, "av-sim");
  assert.equal(m.r("__tipos[0][1].apagado"), true);
  assert.match(m.html(), /<h2>Tipos de aviso<\/h2>/);
  assert.ok(!m.html().includes(">Meu<"), "a lista se refaz sem o tipo apagado");
  assert.match(m.r("__brindes").pop(), /^Tipo apagado/);
  acao(m, "av-editar", { id: "um" });
  assert.equal(m.r("folhaAtual.Av === undefined"), true);
});

test("criar um tipo novo grava com id proprio e volta para a lista com ele", () => {
  const m = com();
  m.r("abrirTiposDeAviso()");
  acao(m, "av-novo");
  assert.match(m.html(), /id="av-nome"/);
  m.campos["#av-nome"] = { value: "Remédio" };
  acao(m, "av-salvar");
  const [id, p] = m.r("__tipos[0]");
  assert.ok(id && !["lembrete", "urgente", "um"].includes(id));
  assert.equal(p.nome, "Remédio");
  assert.ok(m.html().includes("Remédio") && m.html().includes('data-acao="av-novo"'));
});

test("toque duplo: Salvar fecha o editor e o segundo toque nao abre o tipo que estava embaixo", () => {
  const m = com();
  m.r("abrirTiposDeAviso()");
  acao(m, "av-editar", { id: "lembrete" });
  acao(m, "av-salvar");
  m.r('ACOES_AVISOS["av-editar"]({ id: "urgente" })');
  assert.equal(m.r("folhaAtual.Av === undefined"), true);
  assert.equal(m.r("__tipos.length"), 1);
});

test("o desenho da sequencia e SVG, com o minuto de cada aviso e a legenda", () => {
  const m = com();
  const g = m.r("graficoDoPlano(copia(TIPOS_PADRAO.urgente))");
  assert.match(g, /<svg class="av-seq"[^>]* role="img" aria-label="14 avisos em 13 min · fura o silencioso no 5º · repete 3 vezes"/);
  assert.equal((g.match(/<g class="av-col /g) || []).length, 14);
  assert.match(g, /<g class="av-col vibrar">/);
  assert.match(g, /<g class="av-col furar">/);
  assert.match(g, /<text[^>]*>13<\/text>/, "o minuto do ultimo aviso");
  assert.ok(!/<i>|<span class="av-col/.test(g), "sem blocos de HTML: so o SVG");
  assert.match(g, /só vibra/);
  assert.match(g, /fura o silencioso/);
});

test("numeros fora do limite sao ajustados (um numero enorme travava o app)", () => {
  const m = com();
  m.r(`abrirEditorDeTipo({ id: "lembrete", plano: copia(TIPOS_PADRAO.lembrete), aoSalvar() {} })`);
  muda(m, { avK: "1", avC: "bipes" }, 99999999); muda(m, { avK: "1", avC: "espera" }, 99999999);
  assert.deepEqual(m.r("folhaAtual.Av.plano.passos[1]"), { espera: 120, jeito: "bipar", bipes: 20 });
  muda(m, { avK: "1", avC: "bipes" }, -5); muda(m, { avK: "1", avC: "espera" }, 0); muda(m, { avK: "0", avC: "espera" }, 9);
  assert.deepEqual(m.r("folhaAtual.Av.plano.passos.slice(0, 2)"), [{ espera: 0, jeito: "bipar", bipes: 1 }, { espera: 1, jeito: "bipar", bipes: 1 }]);
  muda(m, { avK: "1", avC: "jeito" }, "vibrar"); muda(m, { avK: "1", avC: "bipes" }, 7);
  assert.equal(m.r("folhaAtual.Av.plano.passos[1].bipes"), 0);
  muda(m, { avRepetir: "vezes" }, 500); muda(m, { avRepetir: "espera" }, 0);
  assert.deepEqual(m.r("folhaAtual.Av.plano.repetir"), { espera: 1, vezes: 10 });
  assert.equal(m.r("entre(1e12, 0, 20)"), 20);
  assert.match(m.html(), /<svg class="av-seq" width="72"/, "o desenho continua com o tamanho certo");
});

test("Testar e Parar so aparecem no app do celular; fechar o editor corta o teste", () => {
  const m = com();
  m.r(`abrirEditorDeTipo({ id: "urgente", plano: copia(TIPOS_PADRAO.urgente), aoSalvar() {} })`);
  assert.ok(!m.html().includes("av-testar"));
  m.r(`var __t = []; Nativo.P = { testar: async o => __t.push(o.plano.passos.length), pararTeste: async () => __t.push("parou") }; redesenharFolha()`);
  acao(m, "av-testar"); acao(m, "av-parar");
  assert.ok(m.html().includes('data-acao="av-testar"') && m.html().includes('data-acao="av-parar"'));
  assert.deepEqual(m.r("__t"), [14, "parou"]);
  acao(m, "av-testar"); m.r("fecharFolha()");
  assert.deepEqual(m.r("__t"), [14, "parou", 14, "parou"]);
});

test("o ouvinte da pagina so escuta os campos dos avisos (o campo do tipo e os do editor)", () => {
  const m = com();
  m.r(`abrirEditorDeTipo({ id: "lembrete", plano: copia(TIPOS_PADRAO.lembrete), aoSalvar() {} })`);
  assert.equal(m.r("avDoAviso({ id: 'e-titulo', dataset: {}, closest: () => ({}) })"), false);
  assert.equal(m.r("avDoAviso({ id: 'av-intervalo', dataset: { avRapido: 'intervalo' }, closest: () => ({}) })"), true);
  assert.equal(m.r("avDoAviso({ id: 'e-alarme', dataset: { avCampo: 'e' }, closest: () => ({}) })"), true);
  assert.equal(m.r("avDoAviso({ id: 'av-intervalo', dataset: { avRapido: 'intervalo' }, closest: () => null })"), false, "fora da folha, nada");
});

test("todos os '?' dos avisos tem explicacao, e ela fala dos Ajustes", () => {
  const m = com({ itens: [tarefa("a")] });
  for (const k of ["tipoaviso", "naoconfirmada", "jeitos", "repetiraviso", "repetir"]) assert.equal(m.r(`Array.isArray(AJUDA["${k}"]) && AJUDA["${k}"][1].length > 20`), true, k);
  assert.match(m.r("AJUDA.naoconfirmada[1]"), /Escolher horário abre a folha Quando/, "o botao da linha de adiar tambem tem explicacao");
  assert.match(m.r("AJUDA.tipoaviso[1]"), /Ajustes/);
  m.r(`var __Np = Nativo.P; Nativo.P = { testar: async () => {}, pararTeste: async () => {} }`);
  const telas = [];
  for (const abrir of ["abrirTiposDeAviso()", `abrirEditorDeTipo({ id: "urgente", plano: copia(TIPOS_PADRAO.urgente), aoSalvar() {} })`]) {
    m.r("fecharTodasAsFolhas(); " + abrir + "; if (folhaAtual.Av) { folhaAtual.Av.aberto = true; redesenharFolha(); }"); telas.push(m.html());
  }
  telas.push(m.r('campoTipoDeAviso({ alarme: copia(TIPOS_PADRAO.urgente) }, "e") + blocoNaoConfirmada(PV.itens.get("a"))'));
  for (const h of telas) for (const [, k] of h.matchAll(/data-ajuda="([^"]+)"/g)) assert.ok(m.r(`Array.isArray(AJUDA[${J(k)}]) && AJUDA[${J(k)}][1].length > 40`), k);
  for (const h of telas) assert.ok(!/\p{Extended_Pictographic}/u.test(h), "sem emoji");
});
