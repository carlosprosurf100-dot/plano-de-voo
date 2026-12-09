// Testes das telas dos avisos (src/telas-avisos.js e as fichas em src/folhas.js), sem navegador:
// o "documento" e de mentira e os campos da folha sao um mapa { "#e-titulo": { value } }.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function carregar() {
  const campos = {};
  const elemento = () => ({ innerHTML: "", outerHTML: "", hidden: false, dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {} });
  const els = {};
  const documento = { campos, body: elemento(), activeElement: null, createElement: elemento,
    getElementById: id => els[id] || (els[id] = elemento()),
    querySelector: s => campos[s.replace("#folha ", "")] || null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ console, Date, setTimeout, clearTimeout, document: documento });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "recorrencia.js", "registro.js", "ajuda.js", "agente-ia.js", "telas.js", "telas-planos.js", "folhas.js", "assistente.js", "telas-avisos.js", "telas-registro.js", "agora.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var __ch = []; var desenhar = () => {}; var preencherFotos = () => {}; var brinde = (t, f) => { __ch.push(["brinde", t]); __desfazer = f; }; var __desfazer = null;
    var Nativo = { P: null };
    var Banco = { item: (it, o) => __ch.push(["item", copia(it), o || null]), resposta: x => __ch.push(["resposta", x]), tipo: (id, p) => { __ch.push(["tipo", id, copia(p)]); PV.tipos.set(id, p); } };
    PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  return { r, campos, html: () => els.folha ? els.folha.innerHTML : "" };
}
const PASSOU = "2020-01-01T10:00";
const tarefa = (mais = {}) => JSON.stringify(Object.assign({ id: "a", titulo: "Pagar boleto", nota: "", lista: "proximas", quando: PASSOU, feitoEm: null,
  fotos: [], criado: 1, alarme: "urgente", sapo: false }, mais));
function ficha(campos, valores) {
  for (const k of Object.keys(campos)) delete campos[k];
  for (const [k, v] of Object.entries(Object.assign({ "e-titulo": "Pagar boleto", "e-nota": "", "e-lista": "proximas", "e-ctx": "", "e-min": "", "e-quem": "",
    "e-quando": PASSOU, "e-plano": "", "e-escala": "" }, valores))) campos["#" + k] = { value: v, checked: false };
}

/* ---------- campo Tipo de aviso ---------- */
test("nome de tipo com HTML aparece como texto, no campo e na lista de tipos", () => {
  const { r, html } = carregar();
  r(`PV.tipos.set("x", { ...copia(TIPOS_PADRAO.lembrete), nome: '<img src=x onerror="1">' })`);
  const campo = r(`campoTipo("e", "x")`);
  assert.ok(!campo.includes("<img") && campo.includes("&lt;img") && /value="x" selected/.test(campo));
  r("abrirTipos()");
  assert.ok(!html().includes("<img") && html().includes("&lt;img"));
});

test("id de tipo estranho nao quebra o HTML", () => {
  const { r } = carregar();
  r(`PV.tipos.set('"><b>', { ...copia(TIPOS_PADRAO.lembrete), nome: "n" })`);
  assert.ok(!r(`campoTipo("e", "um")`).includes('"><b>'));
});

test("campo: sem alarme mostra 'Um aviso so'; sequencia propria mostra 'So nesta tarefa' e o resumo; tipo apagado mostra Lembrete", () => {
  const { r } = carregar();
  assert.match(r(`campoTipo("e", undefined)`), /value="um" selected/);
  const so = r(`campoTipo("e", copia(TIPOS_PADRAO.urgente))`);
  assert.match(so, /value="__so" selected/);
  assert.match(so, /14 avisos em 13 min/);
  assert.match(so, /data-acao="av-mudar-so"/);
  assert.match(r(`campoTipo("e", "nao-existe")`), /value="lembrete" selected/);
});

/* ---------- tela Hoje ---------- */
test("bloco de nao confirmadas: vazio sem pendencia; com uma, os tres botoes e o titulo como texto", () => {
  const { r } = carregar();
  assert.equal(r("blocoNaoConfirmados()"), "");
  r(`PV.itens.set("a", ${tarefa({ titulo: "<b>oi</b>" })})`);
  const h = r("blocoNaoConfirmados()");
  for (const x of ["feito", "visto"]) assert.ok(h.includes(`data-acao="aviso-resp" data-id="a" data-r="${x}"`), x);
  assert.ok(h.includes('data-acao="aviso-adiar"') && h.includes("&lt;b&gt;oi") && !h.includes("<b>oi</b>"));
  assert.match(h, /Não confirmada/);
});

test("nao confirmada tem Escolher horario e abre a folha", () => {
  const { r, html } = carregar();
  r(`var __parou = []; var pararNoAparelho = k => __parou.push(k); PV.itens.set("a", ${tarefa()}); ACOES_AVISOS["aviso-adiar"]({ id: "a" });`);
  const h = r("blocoNaoConfirmados()");
  for (const t of ["10 min", "1 hora", "Amanhã", "Escolher horário"]) assert.ok(h.includes(t), t);
  assert.ok(h.includes('data-acao="aviso-horario" data-id="a"'));
  r(`botoesMudaramEm = 0; ACOES_AVISOS["aviso-horario"]({ id: "a" })`);
  assert.equal(r("folhaAtual !== null && folhaAtual.Q === true"), true);
  assert.match(html(), /Escolher dia e hora/);
  assert.ok(!r("blocoNaoConfirmados()").includes('data-r="adiado"'), "a linha de adiar fechou");
  // escolher grava o horario como adiado e cala a hora antiga
  r(`document.campos["#q-quando"] = { value: "2099-01-02T08:00" }; botoesMudaramEm = 0; FORMS_AGORA["quando-escolher"]()`);
  const [, it, op] = r("__ch.find(c => c[0] === 'item')");
  assert.equal(it.quando, "2099-01-02T08:00");
  assert.deepEqual(op, { porAdiar: true });
  assert.deepEqual(r("__parou"), ["a@" + PASSOU]);
});

test("adiar no bloco abre as quatro opcoes so daquela tarefa", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); PV.itens.set("b", ${tarefa({ id: "b" })}); ACOES_AVISOS["aviso-adiar"]({ id: "a" });`);
  const h = r("blocoNaoConfirmados()");
  for (const o of ["10", "60", "amanha"]) assert.ok(h.includes(`data-id="a" data-r="adiado" data-o="${o}"`), o);
  assert.ok(h.includes('data-acao="aviso-horario" data-id="a"'));
  assert.ok(!h.includes('data-acao="aviso-horario" data-id="b"'));
  assert.ok(!h.includes('data-id="b" data-r="adiado"'));
});

test("as tres respostas chegam ao banco do jeito certo", () => {
  const { r } = carregar();
  r(`var __parou = []; var pararNoAparelho = k => __parou.push(k); PV.itens.set("a", ${tarefa()}); responderAviso("a", "visto");`);
  assert.deepEqual(r("__ch.filter(c => c[0] !== 'brinde')"), [["resposta", { item: "a", quando: PASSOU, resposta: "visto" }]]);
  r(`__ch.length = 0; responderAviso("a", "feito");`);
  const [, feito, opFeito] = r("__ch.find(c => c[0] === 'item')");
  assert.ok(feito.feitoEm > 0); assert.equal(opFeito, null);
  for (const opcao of ["10", "60", "amanha"]) {
    r(`__ch.length = 0; PV.itens.set("a", ${tarefa()}); var __antes = agora(); responderAviso("a", "adiado", "${opcao}");`);
    const [, it, op] = r("__ch.find(c => c[0] === 'item')");
    assert.deepEqual(op, { porAdiar: true });
    assert.equal(it.feitoEm, null);
    assert.ok(new Date(it.quando).getTime() > Date.now(), opcao + " " + it.quando);
    if (opcao === "amanha") assert.ok(it.quando.endsWith("T10:00"));
  }
  assert.deepEqual(r("__parou"), Array(5).fill("a@" + PASSOU));  // sempre a hora antiga, a que estava tocando
});

test("responder a uma tarefa que sumiu ou sem data nao faz nada", () => {
  const { r } = carregar();
  r(`responderAviso("nao-existe", "feito"); PV.itens.set("a", ${tarefa({ quando: null })}); responderAviso("a", "visto");`);
  assert.deepEqual(r("__ch"), []);
});

test("etiqueta 'visto' so no lembrete atual e com a tarefa aberta", () => {
  const { r } = carregar();
  r(`PV.respostas.set("a@${PASSOU}", { resposta: "visto" }); PV.respostas.set("b@${PASSOU}", { resposta: "encerrado" });`);
  assert.match(r(`etiquetas(${tarefa()})`), />visto</);
  assert.doesNotMatch(r(`etiquetas(${tarefa({ quando: "2099-01-01T10:00" })})`), />visto</);
  assert.doesNotMatch(r(`etiquetas(${tarefa({ feitoEm: 5 })})`), />visto</);
  assert.doesNotMatch(r(`etiquetas(${tarefa({ id: "b" })})`), />visto</);
});

/* ---------- ficha velha ---------- */
test("ficha aberta as 10:00, adiada em outro aparelho para 10:14, e so o titulo salvo: a data nova fica", async () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a");`);
  r(`PV.itens.set("a", ${tarefa({ quando: "2020-01-01T10:14", alarme: "lembrete" })});`);  // chegou ao vivo
  ficha(campos, { "e-titulo": "Titulo novo" });
  await r("salvarItem('a')");
  const [, it] = r("__ch.find(c => c[0] === 'item')");
  assert.equal(it.titulo, "Titulo novo");
  assert.equal(it.quando, "2020-01-01T10:14");
  assert.equal(it.alarme, "lembrete");
});

test("mudar a data ou o tipo na ficha vale; apagar a data tambem", async () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a"); folhaAtual.E.alarme = "lembrete";`);
  ficha(campos, { "e-quando": "2099-05-05T08:00" });
  await r("salvarItem('a')");
  let it = r("__ch.find(c => c[0] === 'item')")[1];
  assert.equal(it.quando, "2099-05-05T08:00");
  assert.equal(it.alarme, "lembrete");
  r(`__ch.length = 0; PV.itens.set("a", ${tarefa()}); abrirEdicao("a");`);
  ficha(campos, { "e-quando": "" });
  await r("salvarItem('a')");
  it = r("__ch.find(c => c[0] === 'item')")[1];
  assert.equal(it.quando, null);
});

test("tarefa antiga so com a data (sem hora) nao perde a data ao salvar o titulo", async () => {
  const { r, campos, html } = carregar();
  r(`PV.itens.set("a", ${tarefa({ quando: "2099-05-05", alarme: undefined })}); abrirEdicao("a");`);
  assert.match(html(), /value="2099-05-05T09:00"/);
  ficha(campos, { "e-titulo": "x", "e-quando": "2099-05-05T09:00" });
  await r("salvarItem('a')");
  const it = r("__ch.find(c => c[0] === 'item')")[1];
  assert.equal(it.quando, "2099-05-05");
  assert.equal("alarme" in it, false);  // lembrete que ja existia continua com um aviso so
});

test("ficha: tarefa sem data comeca em Lembrete e esconde o campo; com data e sem alarme, um aviso so", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa({ quando: null, alarme: undefined })}); abrirEdicao("a");`);
  assert.equal(r("folhaAtual.E.alarme"), "lembrete");
  assert.match(html(), /id="e-campo-alarme"[^>]* hidden/);
  r(`PV.itens.set("b", ${tarefa({ id: "b", alarme: undefined })}); abrirEdicao("b");`);
  assert.equal(r("folhaAtual.E.alarme"), "um");
  assert.doesNotMatch(html(), /id="e-campo-alarme"[^>]* hidden/);
});

test("desfazer age sobre a tarefa atual, nao sobre a copia antiga", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); alternarConclusao("a"); PV.itens.set("a", ${tarefa({ titulo: "mudou em outro aparelho", feitoEm: 9 })}); __ch.length = 0; __desfazer();`);
  let it = r("__ch.find(c => c[0] === 'item')")[1];
  assert.equal(it.titulo, "mudou em outro aparelho"); assert.equal(it.feitoEm, null);
  r(`PV.itens.set("a", ${tarefa()}); mandarParaOLixo("a"); PV.itens.delete("a"); PV.arquivo = [${tarefa({ titulo: "do arquivo", lista: "lixo" })}]; __ch.length = 0; __desfazer();`);
  it = r("__ch.find(c => c[0] === 'item')")[1];
  assert.equal(it.titulo, "do arquivo"); assert.equal(it.lista, "proximas");
  // sem copia nova em lugar nenhum, usa a que tinha
  r(`PV.arquivo = []; PV.itens.set("a", ${tarefa()}); mandarParaOLixo("a"); PV.itens.delete("a"); __ch.length = 0; __desfazer();`);
  assert.equal(r("__ch.find(c => c[0] === 'item')")[1].lista, "proximas");
});

test("lembrete criado pelo '+' leva o tipo escolhido", async () => {
  const { r, campos } = carregar();
  r(`abrirCaptura("lembrete")`);
  assert.equal(r("C.alarme"), "lembrete");
  campos["#folha #c-texto"] = campos["#c-texto"] = { value: "Ligar" };
  campos["#c-quando"] = { value: "2099-01-01T10:00" };
  r(`C.alarme = "urgente"`);
  await r("capturar()");
  const it = r("__ch.find(c => c[0] === 'item')")[1];
  assert.equal(it.alarme, "urgente"); assert.equal(it.quando, "2099-01-01T10:00");
});

/* ---------- editor ---------- */
test("editor: nao salva com erro, mostra o motivo, e nao perde o que foi digitado", () => {
  const { r, campos, html } = carregar();
  r(`abrirEditorDeTipo({ id: "x", plano: { ...copia(TIPOS_PADRAO.lembrete), nome: "" }, aoSalvar: p => __ch.push(["salvou", p]) })`);
  campos["#av-nome"] = { value: "   " };
  r(`ACOES_AVISOS["av-salvar"]({})`);
  assert.deepEqual(r("__ch.filter(c => c[0] === 'salvou')"), []);
  assert.match(html(), /Dê um nome/);
  campos["#av-nome"] = { value: ' Meu "tipo" ' };
  r(`ACOES_AVISOS["av-salvar"]({})`);
  assert.equal(r("__ch.find(c => c[0] === 'salvou')[1].nome"), 'Meu "tipo"');
});

test("editor: ajuste que apaga algo pergunta antes; 'nao' mantem e 'sim' muda", () => {
  const { r, html } = carregar();
  r(`abrirEditorDeTipo({ id: "lembrete", plano: copia(TIPOS_PADRAO.lembrete), aoSalvar() {} })`);
  r(`mudouNoAviso({ dataset: { avRapido: "suaves" }, value: "1" }, "change")`);
  assert.equal(r("folhaAtual.Av.plano.passos.length"), 3);
  assert.match(html(), /data-acao="av-sim"/);
  r(`ACOES_AVISOS["av-nao"]({})`);
  assert.equal(r("folhaAtual.Av.plano.passos.length"), 3);
  assert.doesNotMatch(html(), /data-acao="av-sim"/);
  r(`mudouNoAviso({ dataset: { avRapido: "suaves" }, value: "1" }, "change"); ACOES_AVISOS["av-sim"]({});`);
  assert.equal(r("folhaAtual.Av.plano.passos.length"), 1);
  r(`mudouNoAviso({ dataset: { avRapido: "bipes" }, value: "3" }, "change")`);
  assert.equal(r("folhaAtual.Av.plano.passos.length"), 4);  // nada a perder: muda direto
});

test("editor: aviso por aviso muda, adiciona (ate 20) e tira (deixa pelo menos 1)", () => {
  const { r } = carregar();
  r(`abrirEditorDeTipo({ id: "lembrete", plano: copia(TIPOS_PADRAO.lembrete), aoSalvar() {} })`);
  const muda = (k, c, v) => r(`mudouNoAviso({ dataset: { avK: "${k}", avC: "${c}" }, value: "${v}" }, "change")`);
  muda(1, "espera", 7); muda(1, "bipes", 9); muda(2, "jeito", "vibrar");
  assert.deepEqual(r("folhaAtual.Av.plano.passos.slice(1)"), [{ espera: 7, jeito: "bipar", bipes: 9 }, { espera: 5, jeito: "vibrar", bipes: 0 }]);
  muda(2, "jeito", "furar");
  assert.equal(r("folhaAtual.Av.plano.passos[2].bipes"), 1);
  muda(1, "bipes", ""); muda(1, "espera", "abc");
  assert.deepEqual(r("folhaAtual.Av.plano.passos[1]"), { espera: 7, jeito: "bipar", bipes: 9 });  // valor vazio nao estraga
  r(`for (let k = 0; k < 30; k++) ACOES_AVISOS["av-mais"]({})`);
  assert.equal(r("folhaAtual.Av.plano.passos.length"), 20);
  r(`for (let k = 0; k < 30; k++) ACOES_AVISOS["av-tirar"]({ k: "0" })`);
  assert.deepEqual(r("folhaAtual.Av.plano.passos.map(p => p.espera)"), [0]);
  r(`mudouNoAviso({ dataset: { avRepetir: "vezes" }, value: "4" }, "change"); ACOES_AVISOS["av-simbolo"]({ s: "sirene" });`);
  assert.deepEqual(r("[folhaAtual.Av.plano.repetir.vezes, folhaAtual.Av.plano.simbolo]"), [4, "sirene"]);
});

test("editor: fabrica tem 'Voltar ao padrao' e nao tem 'Apagar'; tipo criado e o contrario; 'um' nao abre", () => {
  const { r, html } = carregar();
  r(`abrirTipos(); ACOES_AVISOS["av-editar"]({ id: "urgente" });`);
  assert.ok(html().includes('data-acao="av-padrao"') && !html().includes('data-acao="av-apagar"'));
  r(`mudouNoAviso({ dataset: { avRapido: "bipes" }, value: "2" }, "change"); ACOES_AVISOS["av-padrao"]({});`);
  assert.equal(r("folhaAtual.Av.plano.passos.length"), 14);
  r(`PV.tipos.set("x", { ...copia(TIPOS_PADRAO.lembrete), nome: "Meu" }); ACOES_AVISOS["av-editar"]({ id: "x" });`);
  assert.ok(!html().includes('data-acao="av-padrao"') && html().includes('data-acao="av-apagar"'));
  r(`ACOES_AVISOS["av-apagar"]({})`);  // o primeiro toque so pergunta
  assert.deepEqual(r("__ch.filter(c => c[0] === 'tipo')"), []);
  r(`ACOES_AVISOS["av-sim"]({})`);
  assert.equal(r("__ch.find(c => c[0] === 'tipo')[2].apagado"), true);
  r(`abrirTipos(); ACOES_AVISOS["av-editar"]({ id: "um" })`);
  assert.equal(r("folhaAtual.Av === undefined"), true);
});

test("criar um tipo novo grava com id proprio e volta para a lista", () => {
  const { r, campos, html } = carregar();
  r(`abrirTipos(); ACOES_AVISOS["av-novo"]({});`);
  campos["#av-nome"] = { value: "Remédio" };
  r(`ACOES_AVISOS["av-salvar"]({})`);
  const [, id, p] = r("__ch.find(c => c[0] === 'tipo')");
  assert.ok(id && !["lembrete", "urgente", "um"].includes(id));
  assert.equal(p.nome, "Remédio");
  assert.ok(html().includes("Remédio") && html().includes('data-acao="av-novo"'));
});

test("'So nesta tarefa': abre o editor com a copia do tipo, e volta para a ficha com o que estava digitado", () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a");`);
  ficha(campos, { "e-titulo": "digitado e nao salvo" });
  r(`document.querySelectorAll = () => Object.entries(document.campos).map(([k, v]) => Object.assign(v, { id: k.slice(1), type: "text" }))`);
  r(`var __ficha = folhaAtual; mudouNoAviso({ dataset: { avCampo: "e" }, value: "__so" }, "change");`);
  assert.equal(r("folhaAtual.Av.plano.passos.length"), 14);
  campos["#e-titulo"].value = "apagado ao trocar de folha";
  r(`mudouNoAviso({ dataset: { avRapido: "bipes" }, value: "2" }, "change"); ACOES_AVISOS["av-salvar"]({});`);
  assert.equal(r("folhaAtual === __ficha"), true);
  assert.equal(r("folhaAtual.E.alarme.passos.length"), 6);
  assert.equal(campos["#e-titulo"].value, "digitado e nao salvo");
  // fechar o editor sem salvar volta para a ficha e mantem o que valia
  r(`ACOES_AVISOS["av-mudar-so"]({}); mudouNoAviso({ dataset: { avRapido: "bipes" }, value: "9" }, "change"); fecharFolha();`);
  assert.equal(r("folhaAtual === __ficha"), true);
  assert.equal(r("folhaAtual.E.alarme.passos.length"), 6);
  r(`mudouNoAviso({ dataset: { avCampo: "e" }, value: "lembrete" }, "change")`);
  assert.equal(r("folhaAtual.E.alarme"), "lembrete");
});

test("Testar e Parar so aparecem no app do celular", () => {
  const { r, html } = carregar();
  r(`abrirEditorDeTipo({ id: "urgente", plano: copia(TIPOS_PADRAO.urgente), aoSalvar() {} })`);
  assert.ok(!html().includes("av-testar"));
  r(`var __t = []; Nativo.P = { testar: async o => __t.push(o.plano.passos.length), pararTeste: async () => __t.push("parou") };
     redesenharFolha(); ACOES_AVISOS["av-testar"]({}); ACOES_AVISOS["av-parar"]({});`);
  assert.ok(html().includes('data-acao="av-testar"') && html().includes('data-acao="av-parar"'));
  assert.deepEqual(r("__t"), [14, "parou"]);
  r(`ACOES_AVISOS["av-testar"]({}); fecharFolha();`);
  assert.deepEqual(r("__t"), [14, "parou", 14, "parou"]);  // fechar o editor corta o teste
});

test("todos os '?' dos avisos tem explicacao", () => {
  const { r } = carregar();
  for (const k of ["tipoaviso", "naoconfirmada", "jeitos", "repetiraviso", "repetir"]) assert.equal(r(`Array.isArray(AJUDA["${k}"]) && AJUDA["${k}"][1].length > 20`), true, k);
  assert.match(r("AJUDA.naoconfirmada[1]"), /Escolher horário abre a folha Quando/, "o botao novo da linha de adiar tambem tem explicacao");
});

/* ---- achados da revisao de 30/11 ---- */
test("toque duplo: o segundo nao vale para a tarefa que subiu para o mesmo lugar", () => {
  for (const resposta of ["feito", "visto"]) {
    const { r } = carregar();
    r(`PV.itens.set("a", ${tarefa()}); PV.itens.set("b", ${tarefa({ id: "b" })}); desenhar = () => { __html = blocoNaoConfirmados(); }; var __html = ""; desenhar(); botoesMudaramEm = 0;`);
    r(`Banco.resposta = x => { __ch.push(["resposta", x]); PV.respostas.set(x.item + "@" + x.quando, x); };`);
    r(`ACOES_AVISOS["aviso-resp"]({ id: "a", r: "${resposta}" }); ACOES_AVISOS["aviso-resp"]({ id: "b", r: "${resposta}" });`);
    assert.equal(r("__ch.filter(c => c[0] === 'item' || c[0] === 'resposta').length"), 1, resposta);
    r(`botoesMudaramEm -= 600; ACOES_AVISOS["aviso-resp"]({ id: "b", r: "${resposta}" });`);
    assert.equal(r("__ch.filter(c => c[0] === 'item' || c[0] === 'resposta').length"), 2, resposta);
  }
});

test("toque duplo em Adiar nao escolhe '1 hora' sem querer", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); desenhar = () => blocoNaoConfirmados(); desenhar(); botoesMudaramEm = 0;`);
  r(`ACOES_AVISOS["aviso-adiar"]({ id: "a" }); ACOES_AVISOS["aviso-resp"]({ id: "a", r: "adiado", o: "60" });`);
  assert.equal(r("__ch.filter(c => c[0] === 'item').length"), 0);
  r(`botoesMudaramEm -= 600; ACOES_AVISOS["aviso-resp"]({ id: "a", r: "adiado", o: "60" });`);
  assert.equal(r("__ch.filter(c => c[0] === 'item').length"), 1);
});

test("a lista que muda sozinha (resposta em outro aparelho) tambem protege o toque; redesenhar igual, nao", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); PV.itens.set("b", ${tarefa({ id: "b" })}); blocoNaoConfirmados(); botoesMudaramEm = 0; blocoNaoConfirmados();`);
  assert.equal(r("botoesMudaramEm"), 0);
  r(`PV.respostas.set("a@${PASSOU}", {}); blocoNaoConfirmados();`);
  assert.ok(r("botoesMudaramEm") > 0);
});

test("Concluir numa ficha velha nao reabre a tarefa concluida em outro aparelho (e o contrario)", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a");`);
  assert.match(html(), /data-acao="concluir"[^>]*data-para="feita"/);
  r(`PV.itens.set("a", ${tarefa({ feitoEm: 9 })}); alternarConclusao("a", "feita");`);
  assert.equal(r("PV.itens.get('a').feitoEm"), 9);
  assert.deepEqual(r("__ch.filter(c => c[0] === 'item')"), []);
  r(`abrirEdicao("a")`);
  assert.match(html(), /data-acao="concluir"[^>]*data-para="aberta"/);
  r(`alternarConclusao("a", "aberta")`);
  assert.equal(r("PV.itens.get('a').feitoEm"), null);
  r(`alternarConclusao("a", "feita")`);
  assert.ok(r("PV.itens.get('a').feitoEm") > 0);
});

test("numeros fora do limite sao ajustados (um numero enorme travava o app)", () => {
  const { r } = carregar();
  r(`abrirEditorDeTipo({ id: "lembrete", plano: copia(TIPOS_PADRAO.lembrete), aoSalvar() {} })`);
  const muda = (dados, v) => r(`mudouNoAviso({ dataset: ${JSON.stringify(dados)}, value: "${v}" }, "change")`);
  muda({ avK: "1", avC: "bipes" }, 99999999); muda({ avK: "1", avC: "espera" }, 99999999);
  assert.deepEqual(r("folhaAtual.Av.plano.passos[1]"), { espera: 120, jeito: "bipar", bipes: 20 });
  muda({ avK: "1", avC: "bipes" }, -5); muda({ avK: "1", avC: "espera" }, 0); muda({ avK: "0", avC: "espera" }, 9);
  assert.deepEqual(r("folhaAtual.Av.plano.passos.slice(0, 2)"), [{ espera: 0, jeito: "bipar", bipes: 1 }, { espera: 1, jeito: "bipar", bipes: 1 }]);
  muda({ avK: "1", avC: "jeito" }, "vibrar"); muda({ avK: "1", avC: "bipes" }, 7);
  assert.equal(r("folhaAtual.Av.plano.passos[1].bipes"), 0);
  muda({ avRepetir: "vezes" }, 500); muda({ avRepetir: "espera" }, 0);
  assert.deepEqual(r("folhaAtual.Av.plano.repetir"), { espera: 1, vezes: 10 });
});

/* ---------- o dia sem hora, na Ficha ---------- */
test("Ficha: salvar so o titulo nao mexe no dia, mesmo mudado em outro aparelho", () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa({ dia: "2099-01-10" })}); abrirEdicao("a")`);
  r(`PV.itens.get("a").dia = "2099-02-20"`);
  ficha(campos, { "e-titulo": "Novo titulo", "e-dia": "2099-01-10" });
  r(`salvarItem("a")`);
  assert.deepEqual([r(`PV.itens.get("a").titulo`), r(`PV.itens.get("a").dia`)], ["Novo titulo", "2099-02-20"]);
});

test("Ficha: preencher ou limpar o dia muda so o dia; lembrete e estrela continuam como estavam", () => {
  const { r, campos, html } = carregar();
  r(`PV.itens.set("a", ${tarefa({ dia: null, hoje: "2020-01-01" })}); abrirEdicao("a")`);
  assert.match(html(), /Fazer no dia \(não toca\)/);
  assert.match(html(), /Lembrete: dia e hora \(toca\)/);
  ficha(campos, { "e-dia": "2099-01-10" });
  campos["#e-hoje"] = { value: "", checked: true };
  r(`salvarItem("a")`);
  assert.deepEqual(r(`(({ dia, quando, hoje }) => [dia, quando, hoje])(PV.itens.get("a"))`), ["2099-01-10", PASSOU, "2020-01-01"]);
  r(`abrirEdicao("a")`);
  ficha(campos, { "e-dia": "" });
  r(`salvarItem("a")`);
  assert.deepEqual(r(`(({ dia, quando, hoje }) => [dia, quando, hoje])(PV.itens.get("a"))`), [null, PASSOU, null]);
});
