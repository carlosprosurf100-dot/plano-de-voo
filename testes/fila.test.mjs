// Testes da fila de decolagem (src/fila.js): prazo, urgencia, pontos e ordem. So contas, sem tela e sem banco.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
/* relogio de mentira: 10/12/2026, 12:00 */
function mundo({ cfg = {} } = {}) {
  const ctx = vm.createContext({ console });
  vm.runInContext(`var __agora = new Date(2026, 11, 10, 12, 0).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "listas.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  r(`PV.cfg = ${JSON.stringify(cfg)}`);
  const item = (id, c = {}) => `novoItem(${JSON.stringify(Object.assign({ id, titulo: id, lista: "proximas", criado: 1 }, c))})`;
  const ordem = lista => r(`ordenarPorPontos([${lista.map(([id, c]) => item(id, c)).join(",")}], Date.now()).map(i => i.id)`);
  const pts = (c = {}) => r(`pontosDeDecolagem(${item("x", c)}, Date.now())`);
  return { r, item, ordem, pts };
}
const urg = (r, prazo) => r(`urgenciaDoPrazo({ prazo: ${JSON.stringify(prazo)} }, Date.now())`);

test("urgenciaDoPrazo segue a tabela", () => {
  const { r } = mundo();
  const dias = [null, "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-24", "2026-12-25"];
  assert.deepEqual(dias.map(d => urg(r, d)), [0, 200, 150, 100, 60, 40, 35, 30, 25, 20, 10, 10, 0]);
});

test("urgenciaDoPrazo com hora: hoje as 9h ja venceu, hoje as 15h ainda nao", () => {
  const { r } = mundo();
  assert.equal(urg(r, "2026-12-10T09:00"), 200);
  assert.equal(urg(r, "2026-12-10T15:00"), 150);
  assert.equal(r('prazoVencido({ prazo: "2026-12-10T09:00" }, Date.now())'), true);
  assert.equal(r('prazoVencido({ prazo: "2026-12-10T15:00" }, Date.now())'), false);
  assert.equal(r('prazoVencido({ prazo: "2026-12-10" }, Date.now())'), false);
  assert.equal(r('prazoVencido({ prazo: "2026-12-09" }, Date.now())'), true);
  assert.equal(r('prazoVencido({}, Date.now())'), false);
});

test("diasAtePrazo, diaDoPrazo e venceHoje", () => {
  const { r } = mundo();
  assert.equal(r('diasAtePrazo({ prazo: "2026-12-09" }, Date.now())'), -1);
  assert.equal(r('diasAtePrazo({ prazo: "2026-12-13T08:00" }, Date.now())'), 3);
  assert.equal(r("diasAtePrazo({}, Date.now())"), null);
  assert.equal(r('diaDoPrazo({ prazo: "2026-12-13T08:00" })'), "2026-12-13");
  assert.equal(r("diaDoPrazo({})"), "");
  assert.equal(r('venceHoje({ prazo: "2026-12-09" }, Date.now())'), true);
  assert.equal(r('venceHoje({ prazo: "2026-12-10T23:00" }, Date.now())'), true);
  assert.equal(r('venceHoje({ prazo: "2026-12-11" }, Date.now())'), false);
  assert.equal(r('venceHoje({ prazo: "2026-12-09", feitoEm: 5 }, Date.now())'), false);
  assert.equal(r("venceHoje({}, Date.now())"), false);
});

test("o prazo vencido nao puxa para Hoje a tarefa planejada para depois (15/12/2026): ela espera na aba Vencidos", () => {
  const { r } = mundo();
  const puxa = c => r(`prazoPuxaParaHoje(${JSON.stringify(Object.assign({ lista: "proximas", prazo: "2026-12-08" }, c))}, Date.now())`);
  assert.equal(puxa({}), true, "sem plano, o prazo vencido puxa");
  assert.equal(puxa({ dia: "2026-12-11" }), false, "Fazer no dia amanha");
  assert.equal(puxa({ hoje: "2026-12-11" }), false, "estrela de um dia que nao chegou (bloco de amanha)");
  assert.equal(puxa({ quando: "2026-12-11T09:00" }), false, "lembrete amanha");
  assert.equal(puxa({ dia: "2026-12-10" }), true, "Fazer no dia hoje");
  assert.equal(r('ehDeHoje(novoItem({ id: "x", titulo: "x", lista: "proximas", prazo: "2026-12-08", dia: "2026-12-11", hoje: "2026-12-10" }))'), true,
    "a estrela de hoje manda (pela estrela, nao pelo prazo)");
  assert.equal(r('venceHoje({ lista: "proximas", prazo: "2026-12-10", dia: "2026-12-12" }, Date.now())'), false, "o prazo de hoje tambem");
  assert.equal(r('prazoVencido({ prazo: "2026-12-08", dia: "2026-12-11" }, Date.now())'), true, "continua vencido (a aba Vencidos e a urgencia)");
});

test("caso 1, exame: G de saude com prazo amanha vem antes de M de trabalho sem prazo", () => {
  const { ordem } = mundo({ cfg: { "rota.trabalho": { nome: "Trabalho", peso: 3, ordem: 1, subs: [] } } });
  const exame = { rota: "saude", milhas: 500, prazo: "2026-12-11" }, reuniao = { rota: "trabalho", milhas: 250 };
  assert.deepEqual(ordem([["reuniao", reuniao], ["exame", exame]]), ["exame", "reuniao"]);
  const estrelas = { hoje: "2026-12-10" };
  assert.deepEqual(ordem([["reuniao", Object.assign({}, reuniao, estrelas)], ["exame", Object.assign({}, exame, estrelas)]]), ["exame", "reuniao"]);
});

test("caso 2: M de trabalho (peso 3) vem antes de M pessoal (peso 1), sem prazo", () => {
  const { ordem } = mundo({ cfg: { "rota.trabalho": { nome: "Trabalho", peso: 3, ordem: 1, subs: [] }, "rota.pessoal": { nome: "Pessoal", peso: 1, ordem: 4, subs: [] } } });
  assert.deepEqual(ordem([["p", { rota: "pessoal", milhas: 250 }], ["t", { rota: "trabalho", milhas: 250 }]]), ["t", "p"]);
});

test("caso 3: o que venceu passa de tudo, em qualquer tamanho", () => {
  const { ordem, pts } = mundo({ cfg: { "rota.trabalho": { nome: "Trabalho", peso: 3, ordem: 1, subs: [] }, "rota.pessoal": { nome: "Pessoal", peso: 1, ordem: 4, subs: [] } } });
  /* o mais forte sem prazo: sem milhas, rota de peso 3, estrela, lembrete de hoje, plano e urgente+importante (250 pontos) */
  const forte = { rota: "trabalho", hoje: "2026-12-10", quando: "2026-12-10T18:00", plano: "p", urgente: true, importante: true };
  assert.equal(pts(forte), 250);
  for (const [milhas, esperado] of [[100, 260], [250, 270], [500, 290]]) {
    const vencida = { rota: "pessoal", milhas, prazo: "2026-12-09" };   // lista ativa: vencida entra em Hoje (+50)
    assert.equal(pts(vencida), esperado, `pontos, milhas ${milhas}`);
    assert.deepEqual(ordem([["forte", forte], ["vencida", vencida]]), ["vencida", "forte"], `milhas ${milhas}`);
  }
});

test("caso 4: o sapo sem mais nada fica na frente do mais forte", () => {
  const { ordem } = mundo();
  const forte = { rota: "trabalho", milhas: 500, hoje: "2026-12-10", quando: "2026-12-10T18:00", prazo: "2026-12-09", urgente: true, importante: true };
  assert.deepEqual(ordem([["forte", forte], ["sapo", { sapo: true }]]), ["sapo", "forte"]);
});

test("caso 5: sem milhas, prazo e rota, a ordem e a da formula antiga da torre sem o termo do sapo", () => {
  const { r, ordem } = mundo();
  const antiga = i => (r("diaISO()") && 0) + (i.hoje ? 50 : 0) + (i.urgente && i.importante ? 40 : 0) + (i.importante ? 20 : 0) + (i.urgente ? 15 : 0) + (i.plano ? 5 : 0) + (i.quando && String(i.quando).slice(0, 10) <= "2026-12-10" ? 60 : 0);
  const itens = [
    ["a", { criado: 1 }],
    ["b", { criado: 2, hoje: "2026-12-10" }],
    ["c", { criado: 3, quando: "2026-12-10T18:00", plano: "p" }],
    ["d", { criado: 4, urgente: true, importante: true, hoje: "2026-12-10" }],
    ["e", { criado: 5, importante: true, plano: "p" }],
    ["f", { criado: 6, urgente: true, quando: "2026-12-09T08:00" }],
  ];
  const esperado = itens.map(([id, c]) => ({ id, c })).sort((x, y) => antiga(y.c) - antiga(x.c) || x.c.criado - y.c.criado).map(x => x.id);
  assert.deepEqual(ordem(itens), esperado);
});

test("os pontos: milhas x peso x 10, estrela, plano e bonus do legado so sem milhas e sem prazo", () => {
  const { pts } = mundo();
  assert.equal(pts({}), 40);                                  // M (2) x peso 2 x 10
  assert.equal(pts({ milhas: 100 }), 20);
  assert.equal(pts({ milhas: 500 }), 80);
  assert.equal(pts({ plano: "p" }), 45);
  assert.equal(pts({ urgente: true }), 55);
  assert.equal(pts({ milhas: 250, urgente: true, importante: true }), 55);   // com milhas o legado so conta o urgente
  assert.equal(pts({ prazo: "2026-12-11", urgente: true }), 40 + 100);       // com prazo o urgente nao conta
  assert.equal(pts({ prazo: "2026-12-11", importante: true }), 40 + 100 + 20);
  assert.equal(pts({ sapo: true }), 40);                      // o sapo nao entra nos pontos
});

const quad = (r, c) => r(`quadranteDe(${JSON.stringify(c)}, Date.now())`);
const solta = (r, c, para) => r(`mudancaAoSoltar(${JSON.stringify(c)}, ${JSON.stringify(para)}, Date.now())`);

test("quadrante: milhas e prazo mandam, booleanos antigos so na falta", () => {
  const { r } = mundo();
  assert.equal(quad(r, { milhas: 500, prazo: "2026-12-11" }), "q1");
  assert.equal(quad(r, { milhas: 500, prazo: "2026-12-20" }), "q2");
  assert.equal(quad(r, { milhas: 250, prazo: "2026-12-12" }), "q3");
  assert.equal(quad(r, { milhas: 100 }), "q4");
  assert.equal(quad(r, { milhas: 250, importante: true, urgente: true }), "q3", "milhas manda sobre importante; urgente antigo vale sem prazo");
  assert.equal(quad(r, { milhas: 250, urgente: true, prazo: "2026-12-30" }), "q4", "com prazo, urgente antigo nao conta");
  assert.equal(quad(r, { importante: true, urgente: true }), "q1");
  assert.equal(quad(r, { importante: true }), "q2");
  assert.equal(quad(r, { urgente: true }), "q3");
  assert.equal(quad(r, {}), "q4");
  assert.equal(quad(r, { prazo: "2026-12-01" }), "q3", "vencido e urgente");
  assert.equal(r("ehImportante({ milhas: '500', importante: true })"), true, "milhas invalida (texto) nao conta: vale o booleano");
  assert.equal(r("ehImportante({ milhas: 300, importante: true })"), true, "milhas invalida (300) nao conta: vale o booleano");
  assert.equal(r("ehImportante({ milhas: 300 })"), false);
  assert.equal(r("ehImportante({ milhas: 250, importante: true })"), false);
});

test("urgente pelo lembrete de hoje", () => {
  const { r } = mundo();
  assert.equal(quad(r, { quando: "2026-12-10T15:00" }), "q3");
  assert.equal(quad(r, { quando: "2026-12-09T08:00", milhas: 500 }), "q1");
  assert.equal(quad(r, { quando: "2026-12-11T08:00" }), "q4");
  assert.equal(quad(r, { quando: "2026-12-10T15:00", feitoEm: 5 }), "q4", "feita nao e urgente");
  assert.equal(r('urgentePeloLembrete({ quando: "2026-12-10T15:00" }, Date.now())'), true);
});

test("soltar em importante grava 500 e apaga so importante", () => {
  const { r } = mundo();
  assert.deepEqual(solta(r, { milhas: 100, prazo: "2026-12-30" }, "q2"), { milhas: 500, importante: false });
  assert.deepEqual(solta(r, { milhas: 500, prazo: "2026-12-30" }, "q4"), { milhas: 250, importante: false });
  assert.deepEqual(solta(r, { milhas: 500, prazo: "2026-12-30" }, "q2"), {}, "mesmo quadrante nao grava nada");
});

test("soltar em urgente sem prazo grava amanha", () => {
  const { r } = mundo();
  assert.deepEqual(solta(r, { milhas: 250 }, "q3"), { prazo: "2026-12-11", urgente: false });
  assert.deepEqual(solta(r, { milhas: 250, prazo: "2026-12-30" }, "q3"), { prazo: "2026-12-11", urgente: false });
  assert.deepEqual(solta(r, { milhas: 250 }, "q1"), { milhas: 500, importante: false, prazo: "2026-12-11", urgente: false });
  assert.deepEqual(solta(r, { milhas: 500, prazo: "2026-12-11" }, "q1"), {}, "ja urgente: sem campo de urgencia");
});

test("sair de urgente pergunta o prazo com +7 dias", () => {
  const { r } = mundo();
  assert.deepEqual(solta(r, { milhas: 250, prazo: "2026-12-11" }, "q4"), { perguntarPrazo: "2026-12-17" });
  assert.deepEqual(solta(r, { milhas: 500, prazo: "2026-12-11" }, "q2"), { perguntarPrazo: "2026-12-17" });
  assert.deepEqual(solta(r, { milhas: 500, prazo: "2026-12-11" }, "q4"), { perguntarPrazo: "2026-12-17", milhas: 250, importante: false }, "os dois eixos mudaram");
});

test("sair de urgente pelo lembrete e recusado com o texto da ficha", () => {
  const { r } = mundo();
  assert.deepEqual(solta(r, { milhas: 250, quando: "2026-12-10T15:00" }, "q4"), { recusa: "Urgente pelo lembrete de hoje às 15:00. Mude o lembrete na ficha" });
  assert.deepEqual(solta(r, { milhas: 500, quando: "2026-12-10T15:00" }, "q2"), { recusa: "Urgente pelo lembrete de hoje às 15:00. Mude o lembrete na ficha" });
});

test("mudancaAoSoltar preserva o outro eixo", () => {
  const { r } = mundo();
  const a = { importante: true }, ca = solta(r, a, "q1");
  assert.deepEqual(ca, { prazo: "2026-12-11", urgente: false });
  assert.equal("importante" in ca, false);
  assert.equal(quad(r, Object.assign({}, a, ca)), "q1");
  const b = { urgente: true }, cb = solta(r, b, "q1");
  assert.deepEqual(cb, { milhas: 500, importante: false });
  assert.equal("urgente" in cb, false);
  assert.equal(quad(r, Object.assign({}, b, cb)), "q1");
});

/* ---------- arrastar: soltar na lista do plano e na matriz ---------- */
test("ordemAoSoltar: no topo, no fim e entre dois, a chave fica entre os vizinhos novos; no mesmo lugar, nada", () => {
  const { r } = mundo();
  const lista = JSON.stringify([{ id: "a", criado: 10 }, { id: "b", criado: 20 }, { id: "c", ordem: 25 }, { id: "d", criado: 30 }]);
  const solta = (id, antes) => r(`ordemAoSoltar(${lista}, ${JSON.stringify(id)}, ${JSON.stringify(antes)})`);
  const topo = solta("c", "a");
  assert.ok(topo < 10, "no topo: antes do primeiro " + topo);
  const fim = solta("a", null);
  assert.ok(fim > 30, "no fim: depois do ultimo " + fim);
  const meio = solta("d", "b");
  assert.ok(meio > 10 && meio < 20, "entre a e b: " + meio);
  const meio2 = solta("a", "d");
  assert.ok(meio2 > 25 && meio2 < 30, "entre c (ordem 25) e d: " + meio2);
  assert.equal(solta("b", "c"), null, "logo antes do vizinho de baixo: o mesmo lugar");
  assert.equal(solta("d", null), null, "o ultimo solto no fim: o mesmo lugar");
  assert.equal(solta("b", "b"), null);
  assert.equal(solta("zz", "a"), null, "item que nao esta na lista");
  assert.equal(solta("a", "zz"), null, "vizinho que sumiu");
  assert.equal(r(`ordemAoSoltar([{ id: "a", criado: 1 }], "a", null)`), null, "lista de um so");
});

/* o arrastar (arrastar.js) sobre o nucleo da pagina (folhas, campos, trava do toque), com o mesmo relogio de mentira;
   o banco anota o que grava. A matriz desenhada e o Hoje em blocos sao das telas (telas-acoes.js e telas-hoje.js). */
function pagina(itens = []) {
  const els = {}, campos = {}, inseridos = [];
  const elemento = () => ({ innerHTML: "", dataset: {}, style: {}, rolou: [], querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {}, focus() {},
    scrollIntoView(o) { this.rolou.push(o); } });
  const matriz = { parentNode: { insertBefore: n => inseridos.push(n) } };
  const documento = { body: elemento(), createElement: elemento, getElementById: id => els[id] || (els[id] = elemento()),
    querySelector: s => (s.includes(".matriz") ? matriz : campos[s.replace("#folha ", "")] || null), querySelectorAll: () => [] };
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, document: documento });
  vm.runInContext(`var __agora = new Date(2026, 11, 10, 12, 0).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "recorrencia.js", "registro.js", "ajuda.js", "agente-ia.js", "nucleo.js", "componentes.js", "arrastar.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var __gravou = [], __brindes = [], __desenhou = 0; var desenhar = () => { __desenhou++; }; var preencherFotos = () => {};
    var Nativo = { P: null }; var imgFoto = () => ""; var brinde = t => { __brindes.push(t); };
    var Banco = { item: it => { __gravou.push(copia(it)); PV.itens.set(it.id, it); } }; PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  itens.forEach(([id, c], k) => r(`PV.itens.set(${JSON.stringify(id)}, novoItem(${JSON.stringify(Object.assign({ id, titulo: id, lista: "proximas", criado: k + 1 }, c))}))`));
  return { r, campos, inseridos, it: id => r(`PV.itens.get(${JSON.stringify(id)})`), semTrava: () => r("botoesMudaramEm = 0") };
}

test("soltar na matriz grava so o eixo que mudou, numa copia nova, e nunca o lembrete", () => {
  const { r, it } = pagina([["a", { milhas: 100, quando: "2026-12-20T09:00", urgente: true, importante: true }]]);
  assert.equal(r("quadranteDe(PV.itens.get('a'), Date.now())"), "q3", "urgente antigo sem prazo; milhas 100 manda sobre o importante antigo");
  r('var __antes = PV.itens.get("a"); soltarNaMatriz("a", "q1")');
  assert.equal(r("__gravou.length"), 1);
  assert.deepEqual([it("a").milhas, it("a").importante, it("a").quando, it("a").urgente], [500, false, "2026-12-20T09:00", true], "so o eixo importante mudou");
  assert.equal(r('PV.itens.get("a") === __antes'), false, "grava numa copia, nao no objeto da tela");
  assert.equal(r("__antes.milhas"), 100);
  assert.equal(r("quadranteDe(PV.itens.get('a'), Date.now())"), "q1", "urgente antigo, sem prazo: continua urgente");
  r('soltarNaMatriz("a", "q1")');
  assert.equal(r("__gravou.length"), 1, "mesmo quadrante: nada a gravar");
  r('soltarNaMatriz("zz", "q1")');
  assert.equal(r("__gravou.length"), 1);
});

test("sair de urgente pela matriz pergunta o prazo: Salvar, Sem prazo e cancelar", () => {
  const caso = () => pagina([["a", { milhas: 500, prazo: "2026-12-11", quando: "2026-12-20T09:00" }]]);
  // Salvar: o prazo escolhido e as milhas, juntos
  let m = caso();
  m.r('soltarNaMatriz("a", "q4")');
  assert.equal(m.r("__gravou.length"), 0, "nada gravado antes da resposta");
  const h = m.r("folhaAtual.desenhar()");
  assert.match(h, /Novo prazo\?/);
  assert.match(h, /id="np-prazo" value="2026-12-17"/, "+7 dias ja preenchido");
  assert.match(h, /data-acao="np-sem-prazo"[^>]*>Sem prazo</);
  assert.match(h, />Salvar</);
  m.campos["#np-prazo"] = { value: "2026-12-24" };
  m.semTrava();
  m.r('FORMS_ARRASTAR["novo-prazo"]()');
  assert.deepEqual([m.it("a").prazo, m.it("a").urgente, m.it("a").milhas, m.it("a").importante, m.it("a").quando], ["2026-12-24", false, 250, false, "2026-12-20T09:00"]);
  assert.equal(m.r("__gravou.length"), 1);
  assert.equal(m.r("folhaAtual"), null);
  // Sem prazo
  m = caso();
  m.r('soltarNaMatriz("a", "q2")');
  m.semTrava();
  m.r('ACOES_ARRASTAR["np-sem-prazo"]()');
  assert.deepEqual([m.it("a").prazo, m.it("a").urgente, m.it("a").milhas], [null, false, 500]);
  assert.equal(m.r("__gravou.length"), 1);
  // cancelar: nada muda
  m = caso();
  m.r('soltarNaMatriz("a", "q4")');
  m.r("fecharFolha()");
  assert.equal(m.r("__gravou.length"), 0);
  assert.deepEqual([m.it("a").prazo, m.it("a").milhas], ["2026-12-11", 500]);
});

test("soltar fora de urgente pelo lembrete: nada gravado, a linha diz por que e abre a ficha", () => {
  const { r, it, inseridos } = pagina([["a", { milhas: 500, quando: "2026-12-10T15:00" }]]);
  r('soltarNaMatriz("a", "q4")');
  assert.equal(r("__gravou.length"), 0, "a recusa vale para a soltura inteira, milhas inclusive");
  assert.equal(r("folhaAtual"), null);
  assert.equal(it("a").milhas, 500);
  assert.deepEqual(r("__brindes"), ["Urgente pelo lembrete de hoje às 15:00. Mude o lembrete na ficha"], "o brinde se ve mesmo com o topo da matriz fora da tela");
  assert.equal(inseridos.length, 1);
  assert.equal(JSON.stringify(inseridos[0].rolou), '[{"block":"nearest"}]', "a pagina rola ate a linha");
  assert.match(inseridos[0].className, /aviso/);
  assert.match(inseridos[0].innerHTML, /Urgente pelo lembrete de hoje às 15:00\. Mude o lembrete na ficha/);
  assert.match(inseridos[0].innerHTML, /data-acao="editar" data-id="a">Abrir ficha</);
});

test("zonaAceita: um quadrante aceita outro; a lista do plano so aceita a propria", () => {
  const { r } = pagina();
  assert.equal(r('zonaAceita("q1", "q4")'), true);
  assert.equal(r('zonaAceita("q1", "ordem:p:e1")'), false);
  assert.equal(r('zonaAceita("ordem:p:e1", "ordem:p:e1")'), true);
  assert.equal(r('zonaAceita("ordem:p:e1", "ordem:p:e2")'), false);
  assert.equal(r('zonaAceita("ordem:p:e1", "q1")'), false);
});

test("matriz nunca escreve quando", () => {
  const { r } = mundo();
  const itens = [{}, { milhas: 500 }, { importante: true, urgente: true }, { prazo: "2026-12-11" }, { quando: "2026-12-10T15:00" }, { quando: "2026-12-20T09:00", milhas: 500 }];
  for (const i of itens) for (const para of ["q1", "q2", "q3", "q4"]) {
    assert.equal("quando" in solta(r, i, para), false, JSON.stringify(i) + " -> " + para);
  }
});

test("soltar sem horario muda de bloco; com horario recusa e nao grava", () => {
  const { r, it } = pagina([["a", { hoje: "2026-12-10" }], ["t", { hoje: "2026-12-10", quando: "2026-12-10T15:00" }]]);
  assert.equal(r('zonaAceita("bloco:h1200", "bloco:h1430")'), true);
  assert.equal(r('zonaAceita("bloco:h1200", "bloco:")'), true);
  assert.equal(r('zonaAceita("bloco:", "bloco:h1200")'), true);
  assert.equal(r('zonaAceita("bloco:h1200", "q1")'), false);
  assert.equal(r('zonaAceita("q1", "bloco:h1200")'), false);
  r('aoSoltar("bloco:h1430", "a", null)');
  assert.equal(r("__gravou.length"), 1);
  assert.deepEqual([it("a").bloco, it("a").hoje], [{ dia: "2026-12-10", id: "h1430" }, "2026-12-10"]);
  r('aoSoltar("bloco:h1430", "a", null)');
  assert.equal(r("__gravou.length"), 1, "o mesmo bloco: nada a gravar");
  r('soltarNoBloco("a", "")');
  assert.equal(it("a").bloco, null);
  assert.equal(r("__gravou.length"), 2);
  r('soltarNoBloco("t", "h1430")');
  assert.equal(r("__gravou.length"), 2, "com horario nada e gravado");
  assert.deepEqual(r("__brindes"), ["Tem horário marcado. Mude o horário na ficha"]);
  assert.equal(it("t").quando, "2026-12-10T15:00");
});

test("arrastar perto da borda rola a folha onde o item esta, e a janela quando nao ha folha", () => {
  const { r } = pagina();
  r(`var __rafs = [], __jan = []; var requestAnimationFrame = f => { __rafs.push(f); return 1; };
     var window = { innerHeight: 800, scrollBy: (x, y) => __jan.push(y) };
     document.elementFromPoint = () => null;
     var painel = { scrollTop: 0, scrollHeight: 2000, clientHeight: 500, parentElement: null, getBoundingClientRect: () => ({ top: 100, bottom: 600 }) };
     var getComputedStyle = e => ({ overflowY: e === painel ? "auto" : "visible" });
     var mexer = (el, y) => { __rafs.length = 0; gesto = { ativo: true, x: 5, x0: 5, y0: 5, y, rolagem: 0, el, copia: { style: {} }, origem: "passos:a" }; rolarNaBorda(); __rafs.shift()(); };`);
  r(`mexer({ parentElement: painel }, 590)`);  // perto do fim da folha, bem longe do fim da janela
  assert.equal(r("painel.scrollTop"), 8);
  assert.deepEqual(r("__jan"), []);
  r(`mexer({ parentElement: painel }, 110)`);
  assert.equal(r("painel.scrollTop"), 0);
  r(`mexer({ parentElement: null }, 790)`);  // sem folha: a pagina
  assert.deepEqual(r("__jan"), [8]);
});

/* ---------- A torre ---------- */
const nomes = (r, lista, agora = "Date.now()") => r(`ordenarParaATorre([${lista.map(([id, c]) => `novoItem(${JSON.stringify(Object.assign({ id, titulo: id, lista: "proximas", criado: 1 }, c))})`).join(",")}], ${agora}).map(i => i.id)`);

test("venceAgora: prazo de hoje ou atrasado, lembrete de hoje que ja tocou; nunca a feita", () => {
  const { r } = mundo();
  const v = c => r(`venceAgora(novoItem(${JSON.stringify(Object.assign({ id: "x", titulo: "x", lista: "proximas" }, c))}), Date.now())`);
  assert.deepEqual([v({ prazo: "2026-12-10" }), v({ prazo: "2026-12-01" }), v({ prazo: "2026-12-11" }), v({})], [true, true, false, false]);
  assert.deepEqual([v({ quando: "2026-12-10T09:00" }), v({ quando: "2026-12-10T15:00" }), v({ quando: "2026-12-11T09:00" })], [true, false, false]);
  assert.equal(v({ prazo: "2026-12-10", feitoEm: 5 }), false);
  // lembrete de um dia anterior (reuniao que ja passou) nao fura a fila: so o de hoje (revisao de 08/12/2026)
  assert.equal(v({ quando: "2026-12-08T09:00" }), false);
});

test("ordenarParaATorre: atrasado antes de hoje, os dois antes do importante sem prazo, e o sapo nao fura", () => {
  const { r } = mundo();
  const lista = [
    ["sapo", { sapo: true, milhas: 500 }],
    ["importante", { milhas: 500, importante: true }],
    ["hoje", { prazo: "2026-12-10" }],
    ["atrasada", { prazo: "2026-12-05" }],
    ["lembrete", { quando: "2026-12-10T08:00" }],
  ];
  assert.deepEqual(nomes(r, lista).slice(0, 3), ["atrasada", "lembrete", "hoje"]);
  assert.deepEqual(nomes(r, lista).slice(3), ["sapo", "importante"]);
});

test("ordenarParaATorre: sem nada vencendo, a ordem e a do ordenarPorPontos", () => {
  const { r, ordem } = mundo();
  const lista = [["a", { milhas: 100 }], ["b", { milhas: 500 }], ["c", { sapo: true }]];
  assert.deepEqual(nomes(r, lista), ordem(lista));
});

test("cabeNoLocal: vazio deixa passar tudo; com local, o dele e o sem local; local apagado vale como sem local", () => {
  const { r } = mundo({ cfg: { "local.sumiu": null } });
  const c = (contexto, local) => r(`cabeNoLocal({ contexto: ${JSON.stringify(contexto)} }, ${JSON.stringify(local)})`);
  assert.deepEqual([c("carro", ""), c("pc", "")], [true, true]);
  assert.deepEqual([c("carro", "carro"), c("pc", "carro"), c("", "carro"), c(undefined, "carro"), c("sumiu", "carro")], [true, false, true, true, true]);
});

test("cabeNoLocal com varios lugares: um dos lugares basta; sem lugar vivo passa (vindo de lugares.test.mjs)", () => {
  const { r } = mundo();
  const c = { contexto: "casa", contextos: ["casa", "carro"] };
  assert.equal(r(`cabeNoLocal(${JSON.stringify(c)}, "carro")`), true);
  assert.equal(r(`cabeNoLocal(${JSON.stringify(c)}, "pc")`), false);
  assert.equal(r('cabeNoLocal({ contexto: "" }, "pc")'), true);
});

/* ---------- o que e de hoje e o que tem data (dados.js): vindos de dia.test.mjs e hoje.test.mjs, que sairam na 4.0 ---------- */
const comItens = (r, itens) => itens.forEach((c, k) => r(`PV.itens.set(${JSON.stringify(c.id)}, novoItem(${JSON.stringify(Object.assign({ titulo: c.id, lista: "proximas", criado: k + 1 }, c))}))`));
test("ehDeHoje: o dia marcado entra em Hoje quando chega, sem mudar nada na tarefa; fora das listas de acao, nunca", () => {
  const { r } = mundo();
  comItens(r, [{ id: "a", dia: "2026-12-11" }, ...["referencia", "passo", "origem", "lixo"].map(lista => ({ id: lista, lista, dia: "2026-12-10" }))]);
  const antes = JSON.stringify(r('PV.itens.get("a")'));
  assert.equal(r('ehDeHoje(PV.itens.get("a"))'), false);
  assert.equal(r('["referencia", "passo", "origem", "lixo"].some(id => ehDeHoje(PV.itens.get(id)))'), false);
  r("__agora += 864e5");
  assert.equal(r('ehDeHoje(PV.itens.get("a"))'), true);
  assert.equal(JSON.stringify(r('PV.itens.get("a")')), antes);
});

test("ehDeHoje: o prazo de hoje puxa para hoje sem acender a estrela", () => {
  const { r } = mundo();
  comItens(r, [{ id: "a", hoje: null, prazo: "2026-12-10" }]);
  assert.deepEqual([r('ehDeHoje(PV.itens.get("a"))'), r('marcadaParaHoje(PV.itens.get("a"))')], [true, false]);
});

/* 09/12/2026: o lembrete adiado para amanha nao tirava a tarefa do Hoje, porque o dia marcado (de hoje) ficava. */
/* 15/12/2026: o prazo que chegou tambem nao puxa a tarefa planejada para depois (ela vai para a aba Vencidos). */
test("ehDeHoje: tarefa planejada para amanha (lembrete, dia ou estrela) nao e de hoje, nem com prazo de hoje; a estrela de hoje manda", () => {
  const { r } = mundo();
  comItens(r, [
    { id: "adiada", hoje: "2026-12-11", dia: "2026-12-10", quando: "2026-12-11T21:00" },
    { id: "lembreteAmanha", hoje: "2026-12-09", quando: "2026-12-11T09:00" },
    { id: "diaAmanha", hoje: "2026-12-08", dia: "2026-12-11" },
    { id: "estrelaAmanha", hoje: "2026-12-11" },
    { id: "estrelaDeHoje", hoje: "2026-12-10", quando: "2026-12-11T09:00" },
    { id: "venceHoje", hoje: "2026-12-11", quando: "2026-12-11T09:00", prazo: "2026-12-10" },
    { id: "comum", hoje: "2026-12-10" },
  ]);
  assert.deepEqual(r("[...PV.itens.values()].filter(ehDeHoje).map(i => i.id).sort()"), ["comum", "estrelaDeHoje"]);
  assert.equal(r('marcadaParaHoje(PV.itens.get("adiada"))'), false);
  assert.equal(r('marcadaParaHoje(PV.itens.get("estrelaDeHoje"))'), true);
});

test("Com data: o dia e o lembrete aparecem uma vez, pelo primeiro; o que passou, concluiu ou e passo nao", () => {
  const { r } = mundo();
  comItens(r, [
    { id: "so-dia", dia: "2026-12-20" }, { id: "dia-antes", dia: "2026-12-12", quando: "2026-12-30T10:00" }, { id: "hora-antes", dia: "2026-12-29", quando: "2026-12-15T10:00" },
    { id: "dia-passou", dia: "2026-12-10" }, { id: "feita", dia: "2026-12-20", feitoEm: 5 }, { id: "passo", dia: "2026-12-20", lista: "passo" }, { id: "vencida", quando: "2026-12-01T10:00" }]);
  assert.deepEqual(r("agendados()").map(i => i.id), ["vencida", "dia-antes", "hora-antes", "so-dia"]);
});

/* ---------- arrumacao diaria (guardarConcluidas, em dados.js): vindos de dia.test.mjs e telas-planos.test.mjs ---------- */
const comBanco = r => r("var __gravou = []; var Banco = { item: it => __gravou.push(copia(it)) }");
test("arrumacao diaria: a concluida de ontem vai para o arquivo sem hoje, dia e sapo; passo concluido fica no plano", () => {
  const { r } = mundo();
  const ontem = new Date(2026, 11, 9, 10, 0).getTime();
  comItens(r, [{ id: "a", feitoEm: ontem, hoje: "2026-12-09", dia: "2026-12-09", sapo: true, plano: "p" }, { id: "s", lista: "passo", feitoEm: ontem, plano: "p" },
    { id: "agora", feitoEm: new Date(2026, 11, 10, 9, 0).getTime() }, { id: "nota", lista: "referencia", feitoEm: ontem }]);
  comBanco(r);
  r("guardarConcluidas()");
  assert.deepEqual(r('(({ lista, hoje, dia, sapo }) => [lista, hoje, dia, sapo])(PV.itens.get("a"))'), ["feito", null, null, false]);
  assert.deepEqual([r('PV.itens.get("s").lista'), r('PV.itens.get("agora").lista'), r('PV.itens.get("nota").lista')], ["passo", "proximas", "referencia"]);
  assert.deepEqual(r("__gravou.map(i => i.id)"), ["a"], "so a que saiu e gravada");
});

test("defeito 6: a tarefa do plano concluida anteontem vai para o arquivo e o progresso do plano nao volta", () => {
  const { r } = mundo();
  r('PV.planos.set("p", novoPlano({ id: "p", destino: "Plano P", escalas: [{ id: "e1", nome: "Escala e1", feita: false }, { id: "e2", nome: "Escala e2", feita: false }] }))');
  comItens(r, [{ id: "t", plano: "p", escala: "e1", feitoEm: new Date(2026, 11, 8, 12, 0).getTime() }, { id: "s", lista: "passo", plano: "p", escala: "e1" }]);
  comBanco(r);
  const antes = r('progressoDoPlano(PV.planos.get("p"))');
  r("guardarConcluidas()");
  assert.deepEqual([r('PV.itens.get("t").lista'), r('progressoDoPlano(PV.planos.get("p"))')], ["feito", antes]);
});
