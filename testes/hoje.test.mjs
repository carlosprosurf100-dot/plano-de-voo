// A aba Hoje (src/telas-hoje.js): os segmentos Hoje · Amanha · Semana, o ceu do dia, o cartao Agora, as faixas,
// a linha do tempo dos blocos e as folhas da torre, do Montar o dia e do congestionamento. As regras do 3.0
// (paraHoje, secoesDoHoje, faixaDoHorario, marcaDosHorarios) vem com os mesmos nomes e as mesmas assercoes.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM, PLANO } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia
const HOJE = "2026-12-10", AMANHA = "2026-12-11";
/* uma tarefa de hoje (estrela de hoje), solta de plano */
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null, hoje: HOJE }, mais);
const com = (its, agoraEm = AGORA) => carregar({ agoraEm, itens: its });
const tela = m => m.r("telaHoje()");
const ids = m => m.r("paraHoje().map(i => i.id)");
const as = (m, hh, mm, ss = 0) => m.r(`__agora = new Date(2026, 11, 10, ${hh}, ${mm}, ${ss}).getTime()`);
const faixa = (m, q) => m.r(`faixaDoHorario(${J(q)}, Date.now())`);
const acao = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
const gravados = (m, id) => m.r(`__gravou.filter(g => g[0] === "item" && g[1].id === ${J(id)}).map(g => g[1])`);
const timer = m => m.r("__cfg.filter(c => 'timer' in c).map(c => c.timer)").pop();
/* o pedaco da tela entre duas marcas (o cartao Agora, uma secao) */
const trecho = (h, de, ate) => { const a = h.indexOf(de); return a < 0 ? "" : h.slice(a, ate ? h.indexOf(ate, a + 1) : undefined); };
/* o cartao Agora mora no segmento Agora: a tela dele, e de volta ao Hoje (o app abre no Hoje) */
const telaAgora = m => { m.r('T.subs.hoje = "agora"'); const h = tela(m); m.r('T.subs.hoje = "hoje"'); return h; };
const cartao = h => trecho(h, 'class="cartao agora-cartao"', "</section>");

/* ---------- a regra do Hoje (paraHoje), do 3.0 ---------- */
test("Hoje: Vence hoje no topo, depois sapo, soltas pelos pontos e com hora pelo relogio; feitas no fim", () => {
  const m = com([
    tarefa("prazoOntem", { hoje: null, prazo: "2026-12-09" }),
    tarefa("solta"),
    tarefa("soltaG", { milhas: 500 }),
    tarefa("sapo", { sapo: true }),
    tarefa("as15", { quando: "2026-12-10T15:00" }),
    tarefa("feita", { feitoEm: new Date(2026, 11, 10, 9, 0).getTime() }),
  ]);
  assert.deepEqual(ids(m), ["prazoOntem", "sapo", "soltaG", "solta", "as15", "feita"]);
});

/* 09/12/2026: o lembrete adiado para amanha nao saia do Hoje. A estrela de hoje manda (regra fixa, Agenda.paraHoje no Java). */
test("Hoje: lembrete de amanha com estrela velha ou de amanha fica de fora; com a estrela de hoje, aparece", () => {
  const m = com([
    tarefa("estrelaVelha", { hoje: "2026-12-08", quando: "2026-12-11T21:00" }),
    tarefa("estrelaAmanha", { hoje: AMANHA, quando: "2026-12-11T21:00" }),
    tarefa("adiada", { hoje: AMANHA, dia: HOJE, quando: "2026-12-11T21:00" }),
    tarefa("estrelaDeHoje", { hoje: HOJE, quando: "2026-12-11T21:00" }),
  ]);
  assert.deepEqual(ids(m), ["estrelaDeHoje"]);
  const listas = trecho(tela(m), 'data-secao="');
  for (const id of ["estrelaVelha", "estrelaAmanha", "adiada"]) assert.ok(!listas.includes(`data-id="${id}"`), id);
  assert.ok(listas.includes('data-id="estrelaDeHoje"'));
});

/* 4.3: cada passo e uma tarefa (passos.js). A tarefa com passo aberto sai do Hoje e o passo da vez (o primeiro aberto)
   entra no lugar dela; o passo com dia proprio aparece no dia dele, como qualquer tarefa. */
test("Hoje: tarefa com passos mostra o passo da vez no lugar dela; o passo com dia próprio também aparece", () => {
  const p = (id, ordem, mais = {}) => tarefa(id, Object.assign({ hoje: null, pai: "mae", ordem }, mais));
  const m = com([tarefa("mae"), p("p2", 1), p("p1", 0), p("p3", 2, { dia: HOJE }), tarefa("solta")]);
  const abertas = () => m.r("paraHoje().filter(i => !i.feitoEm).map(i => i.id)").sort();
  assert.deepEqual(abertas(), ["p1", "p3", "solta"]);
  const listas = trecho(tela(m), 'data-secao="');
  for (const id of ["p1", "p3", "solta"]) assert.ok(listas.includes(`data-id="${id}"`), id);
  for (const id of ["mae", "p2"]) assert.ok(!listas.includes(`data-id="${id}"`), id);
  // concluido o da vez, o seguinte entra no lugar dele
  m.r(`{ const x = PV.itens.get("p1"); x.feitoEm = Date.now(); Banco.item(x); }`);
  assert.deepEqual(abertas(), ["p2", "p3", "solta"]);
  // concluido o ultimo, o acerto conclui a mae, que aparece nas feitas
  m.r(`for (const id of ["p2", "p3"]) { const x = PV.itens.get(id); x.feitoEm = Date.now(); Banco.item(x); } acertarMaes();`);
  assert.deepEqual(abertas(), ["solta"]);
  assert.ok(m.r("paraHoje().filter(i => i.feitoEm).map(i => i.id)").includes("mae"));
});

/* ---------- os passos nas telas do Hoje (4.3, Task 2) ---------- */
/* um passo da "mae": sem data propria, pela ordem */
const passo = (id, ordem, mais = {}) => tarefa(id, Object.assign({ hoje: null, pai: "mae", ordem }, mais));
const espiarFesta = m => m.r("var __cel = []; celebrar = (n, o) => { __cel.push([n, (o && o.texto) || '']); }; var __pousou = 0; pousarAviao = () => { __pousou++; };");

test("Hoje: concluir o último passo pela caixa conclui a mãe na hora; cada passo ganha o seu brinde e celebração, o dia pousa; Desfazer reabre os dois", async () => {
  const m = com([tarefa("mae", { titulo: "Pagar boleto" }), passo("p1", 0), passo("p2", 1)]);
  espiarFesta(m);
  tela(m);
  m.semTrava(); await m.r('ACOES.concluir({ id: "p1" })');
  assert.deepEqual([m.it("p1").feitoEm, m.it("mae").feitoEm], [AGORA, null]);
  assert.deepEqual(m.r("paraHoje().filter(i => !i.feitoEm).map(i => i.id)"), ["p2"], "o seguinte entra logo depois");
  m.semTrava(); await m.r('ACOES.concluir({ id: "p2" })');
  assert.deepEqual([m.it("p2").feitoEm, m.it("mae").feitoEm], [AGORA, AGORA], "o ultimo passo conclui a mae na mesma acao");
  assert.deepEqual(m.r("__brindes"), ["Feito · +50 milhas", "Feito · +50 milhas"], "nada a mais pela mae");
  assert.deepEqual(m.r("__cel"), [[2, "+50 milhas"], [3, "Dia pousado"]], "o ultimo de hoje pousa o dia pelo caminho de sempre");
  assert.equal(m.r("__pousou"), 1);
  assert.match(tela(m), /Dia pousado/);
  m.r("__desfazer()");
  assert.deepEqual([m.it("p2").feitoEm, m.it("mae").feitoEm, m.it("p1").feitoEm], [null, null, AGORA], "Desfazer reabre o passo, e a mae com ele");
  assert.deepEqual(m.r("paraHoje().filter(i => !i.feitoEm).map(i => i.id)"), ["p2"]);
});

test("Hoje: o passo concluído hoje aparece no fim do bloco dele (riscado, com ↳) quando a mãe é de hoje; com a mãe sem data, só o que tem data própria", () => {
  const m = com([tarefa("mae", { titulo: "Pagar boleto" }), passo("p1", 0, { feitoEm: AGORA - 60000 }), passo("p2", 1), passo("ontem", 2, { feitoEm: AGORA - 864e5 })]);
  assert.deepEqual(m.r("paraHoje().map(i => [i.id, !!i.feitoEm])"), [["p2", false], ["p1", true]], "o concluido ontem nao volta");
  const h = tela(m), bloco = trecho(h, 'data-secao="avulsas"');
  assert.match(bloco, /data-id="p2"[\s\S]*<div class="ficha feita" data-id="p1"[\s\S]*<span class="de-mae">↳ Pagar boleto<\/span>/);
  assert.match(bloco, /<span class="conta hj-conta mono">1 de 2<\/span>/);
  assert.match(h, /<b class="ceu-milhas-n">50<\/b> milhas hoje/, "as milhas do dia ficam no céu");
  m.r('PV.itens.get("mae").hoje = null; PV.itens.get("p2").dia = "2026-12-10"; PV.itens.get("p2").feitoEm = Date.now() - 1000');
  assert.deepEqual(m.r("paraHoje().map(i => i.id)"), ["p2"], "mae sem data: o passo feito sem data propria nao e de hoje");
});

test("concluir a mãe na ficha com 2 passos abertos conclui os 2 com a mesma hora e um brinde só; Desfazer reabre todos; reabrir a mãe reabre o último passo", async () => {
  const antes = AGORA - 3600000;
  const m = com([tarefa("mae"), passo("p1", 0, { feitoEm: antes }), passo("p2", 1), passo("p3", 2), tarefa("outra")]);
  espiarFesta(m);
  const horas = () => ["mae", "p1", "p2", "p3"].map(id => m.it(id).feitoEm);
  m.r('abrirEdicao("mae")');
  m.semTrava(); await m.r('ACOES.concluir({ id: "mae", para: "feita", fecha: "1" })');
  assert.deepEqual(horas(), [AGORA, antes, AGORA, AGORA]);
  assert.deepEqual(m.r("__brindes"), ["Feito · +100 milhas"], "um brinde so");
  assert.deepEqual(m.r("__cel").map(c => c[0]), [2], "o passo da vez era de hoje, mas a outra continua aberta");
  assert.equal(m.r("acertarMaes()"), 0, "o acerto nao tem o que mudar: mae feita e todos os passos feitos");
  m.r("__desfazer()");
  assert.deepEqual(horas(), [null, antes, null, null], "Desfazer reabre a mae e os passos que ela fechou");
  m.semTrava(); await m.r('ACOES.concluir({ id: "mae" })');
  m.semTrava(); await m.r('ACOES.concluir({ id: "mae" })');  // a caixa de novo: reabre
  assert.deepEqual(horas(), [null, antes, null, null], "reabrir a mae reabre o ultimo concluido (os dois da mesma hora, juntos)");
  assert.equal(m.r("acertarMaes()"), 0);
});

test("Hoje: mãe no lixo: o passo com data própria aparece como tarefa solta, sem ↳; o sem data não herda nada", () => {
  const m = com([tarefa("mae", { titulo: "Pagar boleto", lista: "lixo" }), passo("p1", 0), passo("p2", 1, { hoje: HOJE })]);
  assert.deepEqual(ids(m), ["p2"]);
  const h = tela(m), listas = trecho(h, 'data-secao="');
  assert.ok(listas.includes('data-id="p2"'));
  assert.ok(!h.includes("de-mae") && !h.includes("Pagar boleto"), "sem a linha ↳ quebrada");
  assert.deepEqual(m.r('missaoAgora("", 0, "").missao.id'), "p2");
});

test("torre e cartão Agora: a missão pode ser o passo da vez (com o ↳), nunca a mãe com passo aberto; os outros passos esperam a vez", () => {
  const m = com([tarefa("mae", { titulo: "Pagar boleto", milhas: 500 }), passo("p1", 0, { milhas: 500 }), passo("p2", 1, { milhas: 500 }), passo("p3", 2, { dia: HOJE }), tarefa("solta", { hoje: null })]);
  const todas = () => m.r('(() => { const x = missaoAgora("", 0, ""); return x.missao ? [x.missao, ...x.fila].map(i => i.id) : []; })()');
  assert.equal(todas()[0], "p1", "o passo da vez, que herda o de hoje da mae");
  assert.deepEqual([...todas()].sort(), ["p1", "p3"], "a mae e o passo que nao e da vez ficam de fora; o de data propria entra; a solta sem data so nos proximos dias");
  assert.deepEqual(m.r('missaoAgora("", 0, "", "dias").fila.concat(missaoAgora("", 0, "", "dias").missao).map(i => i.id)').sort(), ["solta"]);
  const c = cartao(telaAgora(m));
  assert.match(c, /data-id="p1"[\s\S]*<span class="de-mae">↳ Pagar boleto<\/span>/);
  assert.match(c, /data-acao="agora-fazer" data-id="p1"/);
  m.r("abrirTorre()");
  assert.ok(!m.html().includes('data-id="mae"') && !m.html().includes('data-id="p2"'));
  // Fazer agora no passo: o timer leva Mae › passo
  m.r("fecharTodasAsFolhas()");
  acao(m, "agora-fazer", { id: "p1" });
  assert.equal(timer(m).titulo, "Pagar boleto › p1");
});

test("Hoje: o passo da vez herda o Vence hoje da mãe; o prazo próprio vale como em qualquer tarefa; com e sem grade", () => {
  const m = com([tarefa("mae", { hoje: null, prazo: "2026-12-09" }), passo("p1", 0), passo("p2", 1), passo("p3", 2, { prazo: HOJE, hoje: HOJE }), tarefa("solta")]);
  const s = m.r("(() => { const e = secoesDoHoje(Date.now()); return { vence: e.vence.map(i => i.id), qualquer: e.qualquer.map(i => i.id) }; })()");
  assert.deepEqual([...s.vence].sort(), ["p1", "p3"]);
  assert.deepEqual(s.qualquer, ["solta"]);
  assert.deepEqual(ids(m).slice(2), ["solta"], "o Vence hoje vem no topo do paraHoje");
  assert.match(trecho(tela(m), 'data-secao="avulsas"'), /class="ficha" data-id="p\d"[\s\S]*class="ficha" data-id="p\d"[\s\S]*class="ficha" data-id="solta"/, "o Vence hoje no topo do bloco");
  m.r("__agora = new Date(2026, 11, 12, 12, 0).getTime()");  // sabado, sem grade
  assert.equal(m.r("secoesDoHoje(Date.now())"), null);
  const av = trecho(tela(m), 'data-secao="avulsas"');
  assert.equal((av.match(/class="ficha[^"]*" data-id="p1"/g) || []).length, 1, "uma vez só");
  assert.match(av, /data-id="p1"[\s\S]*data-id="solta"/);
});

/* ---------- fix round 1: o passo concluido que espera a mae, e Montar o dia com o passo da vez ---------- */
test("o passo concluído ontem, esperando a mãe: nem aberto nem em Feitas no Hoje, nem na torre; deHoje e ehDeHoje dizem não", () => {
  const m = com([tarefa("mae"), passo("ontem", 0, { feitoEm: AGORA - 864e5 }), passo("p2", 1)]);
  assert.deepEqual(m.r("paraHoje().map(i => i.id)"), ["p2"]);
  assert.ok(!trecho(tela(m), 'data-secao="').includes('data-id="ontem"'));
  assert.deepEqual(m.r('[deHoje(PV.itens.get("ontem")), ehDeHoje(PV.itens.get("ontem"))]'), [false, false]);
  assert.ok(!m.r('(() => { const x = missaoAgora("", 0, ""); return [x.missao, ...x.fila].filter(Boolean).map(i => i.id); })()').includes("ontem"));
});

test("Montar o dia: a mãe com passo aberto dá o lugar ao passo da vez (com ↳); o passo que não é o da vez espera, o de data própria entra", () => {
  const m = com([tarefa("mae", { titulo: "Pagar boleto", hoje: null, minutos: 90 }), passo("p1", 0, { minutos: 10 }), passo("p2", 1), passo("p3", 2, { dia: HOJE }),
    tarefa("solta", { hoje: null })]);
  acao(m, "dia135");
  const h = m.html();
  assert.ok(!h.includes('data-id="mae"') && !h.includes('data-id="p2"'), "a mae e o passo que nao e o da vez ficam de fora");
  for (const id of ["p1", "p3", "solta"]) assert.ok(h.includes(`data-id="${id}"`), id);
  assert.match(h, /data-acao="dia-alternar" data-id="p1" aria-label="[^"]*"><span class="de-mae">↳ Pagar boleto<\/span><span class="titulo">p1<\/span>/);
  assert.match(trecho(h, "5 pequenas"), /data-id="p1"/, "o tamanho e o do passo (10 min)");
  acao(m, "dia-alternar", { id: "p1" });
  assert.equal(m.it("p1").hoje, HOJE, "a estrela vai para o passo, como no Hoje");
});

/* ---------- o sinal do horario e a marca do relogio, do 3.0 ---------- */
test("sinal do horário: neutro, âmbar, laranja e vermelho, com as fronteiras de 60 e 15 min", () => {
  const m = com([]);
  assert.deepEqual(faixa(m, "2026-12-10T13:01"), { classe: "", texto: "" });
  assert.deepEqual(faixa(m, "2026-12-10T13:00"), { classe: "hora-breve", texto: "em 60 min" });
  assert.deepEqual(faixa(m, "2026-12-10T12:16"), { classe: "hora-breve", texto: "em 16 min" });
  assert.deepEqual(faixa(m, "2026-12-10T12:15"), { classe: "hora-perto", texto: "em 15 min" });
  assert.deepEqual(faixa(m, "2026-12-10T12:00"), { classe: "hora-atrasada", texto: "agora" });
  assert.deepEqual(faixa(m, "2026-12-10T11:40"), { classe: "hora-atrasada", texto: "há 20 min" });
  assert.deepEqual(faixa(m, "2026-12-10T09:00"), { classe: "hora-atrasada", texto: "há 3 h" });
  assert.deepEqual(faixa(m, "2026-12-08T09:00"), { classe: "hora-atrasada", texto: "" });
  assert.deepEqual(faixa(m, "2026-12-10"), { classe: "", texto: "" });
  as(m, 12, 0, 30);
  assert.deepEqual(faixa(m, "2026-12-10T12:01"), { classe: "hora-perto", texto: "em 1 min" });
  /* a etiqueta da ficha leva o sinal (componentes.js le faixaDoHorario) */
  m.r(`PV.itens.set("a", novoItem(${J(tarefa("a", { quando: "2026-12-10T12:30" }))}))`);
  assert.match(m.r('etiquetas(PV.itens.get("a"))'), /class="etq ceu hora-breve">hoje 12:30 · em 30 min</);
});

test("a marca dos horários muda só quando algum sinal muda, e quando o relógio cruza o limite de um bloco", () => {
  const m = com([tarefa("a", { quando: "2026-12-10T13:00" }), tarefa("solta")]);
  as(m, 12, 20);
  const m1 = m.r("marcaDosHorarios()");
  as(m, 12, 20, 30);
  assert.equal(m.r("marcaDosHorarios()"), m1);
  as(m, 12, 46);
  assert.match(m.r("marcaDosHorarios()"), /hora-perto/);
  const b = com([tarefa("t", { bloco: { dia: HOJE, id: "h0900" } })]);
  as(b, 11, 59);
  const antes = b.r("marcaDosHorarios()");
  as(b, 11, 59, 30);
  assert.equal(b.r("marcaDosHorarios()"), antes, "dentro do mesmo minuto nada muda");
  as(b, 12, 0);
  assert.notEqual(b.r("marcaDosHorarios()"), antes, "as 12:00 o bloco acaba (estado e faixa mudam)");
});

/* ---------- o relogio de 30 s ---------- */
test("o relógio de 30 s redesenha o Hoje só quando a marca muda, e para fora do Hoje", () => {
  const m = com([tarefa("a", { quando: "2026-12-10T13:00" })]);
  m.r('document.visibilityState = "visible"');
  tela(m);
  assert.equal(m.r("!!hjRelogio"), true, "o Hoje desenhado liga o relogio");
  const desenhos = () => m.r("__desenhou");
  const d0 = desenhos();
  as(m, 12, 0, 20);
  m.r("hjConferirHorarios()");
  assert.equal(desenhos(), d0, "nada mudou: nao redesenha");
  as(m, 12, 46);
  m.r("hjConferirHorarios()");
  assert.equal(desenhos(), d0 + 1, "a faixa da hora mudou: redesenha uma vez");
  as(m, 12, 50);
  m.r('abrirQuando("a")');
  const d1 = desenhos();
  m.r("hjConferirHorarios()");
  assert.equal(desenhos(), d1, "com uma folha aberta, espera");
  m.r('fecharFolha(); T.rota = "entrada"; hjRelogio = 0');
  const d2 = desenhos();
  m.r("hjConferirHorarios()");
  assert.equal(desenhos(), d2);
  assert.equal(m.r("!!hjRelogio"), false, "fora do Hoje o relogio nao se reagenda");
});

/* ---------- Hoje em blocos ---------- */
const itensBlocos = () => [
  tarefa("vence", { hoje: null, prazo: HOJE }),
  tarefa("solta"),
  tarefa("as13", { quando: "2026-12-10T13:00" }),
  tarefa("noBloco", { bloco: { dia: HOJE, id: "h1430" } }),
  tarefa("as18", { quando: "2026-12-10T18:00" }),
  tarefa("ontem", { hoje: null, quando: "2026-12-09T18:00" }),
  tarefa("feita", { feitoEm: new Date(2026, 11, 10, 9, 0).getTime() }),
];
const secoes = m => m.r("(() => { const s = secoesDoHoje(Date.now()); return s && { vence: s.vence.map(i => i.id), qualquer: s.qualquer.map(i => i.id), feitas: s.feitas.map(i => i.id), blocos: s.blocos.map(b => ({ id: b.bloco.id, estado: b.estado, itens: b.itens.map(i => i.id) })) }; })()");

test("hoje em blocos: a ordem de sempre (Vence hoje, os blocos pelo relógio, Qualquer hora, Feitas) é a ordem das Tarefas avulsas, com o nome do bloco", () => {
  const m = com(itensBlocos());
  const s = secoes(m);
  assert.deepEqual(s.vence, ["vence"]);
  assert.deepEqual(s.qualquer, ["solta", "ontem", "as18"], "sem hora primeiro; depois por hora: o atrasado de ontem antes das 18:00");
  assert.deepEqual(s.blocos.map(b => b.id), ["h0700", "h0900", "h1200", "h1430", "h1630"]);
  assert.deepEqual(s.blocos.map(b => b.itens), [[], [], ["as13"], ["noBloco"], []]);
  assert.deepEqual(s.blocos.map(b => b.estado), ["passou", "passou", "agora", "depois", "depois"]);
  assert.deepEqual(s.feitas, ["feita"]);
  assert.deepEqual(m.r("hojeEmTres(Date.now()).avulsas.map(i => i.id)"), ["vence", "as13", "noBloco", "solta", "ontem", "as18", "feita"]);
  const h = tela(m), av = trecho(h, 'data-secao="avulsas"');
  const pos = ["vence", "as13", "noBloco", "solta", "ontem", "as18", "feita"].map(id => av.search(new RegExp(`class="ficha[^"]*" data-id="${id}"`)));
  assert.ok(pos.every((p, k) => p > 0 && (!k || p > pos[k - 1])), "na ordem: " + pos);
  assert.match(av, /Escola e almoço/, "o nome do bloco na tarefa");
  assert.match(av, /data-form="hoje"/, "a linha rápida mora em Tarefas avulsas");
  assert.doesNotMatch(h, /data-solta=|data-arrasta=|Blocos do dia/, "a linha do tempo e o arrastar saíram do Hoje (5.3)");
});

test("cada aberta aparece uma vez só; o Vence hoje que tem bloco leva o nome do bloco", () => {
  const m = com([...itensBlocos(), tarefa("vence2", { hoje: null, prazo: HOJE, quando: "2026-12-10T10:00" }), tarefa("noBloco2", { bloco: { dia: HOJE, id: "h0900" } })]);
  const s = secoes(m), todos = [...s.vence, ...s.qualquer, ...s.blocos.flatMap(b => b.itens)];
  assert.equal(new Set(todos).size, todos.length);
  assert.deepEqual([...todos].sort(), m.r("paraHoje().filter(i => !i.feitoEm).map(i => i.id)").sort());
  assert.ok(tela(m).includes('<span class="etq">Rotina e agenda do trabalho</span>'));
});

test("o bloco em andamento: a etiqueta dele leva · agora; o que passou e o que vem depois, só o nome", () => {
  const m = com([...itensBlocos(), tarefa("manha", { bloco: { dia: HOJE, id: "h0900" } })]);
  const h = tela(m), nome = id => m.r(`blocosDoDia(${J(HOJE)}).find(b => b.id === ${J(id)}).nome`);
  assert.equal((h.match(/ · agora<\/span>/g) || []).length, 1);
  assert.ok(h.includes(`<span class="etq">${nome("h1200")} · agora</span>`), "as13, no bloco do meio-dia");
  assert.ok(h.includes(`<span class="etq">${nome("h0900")}</span>`), "a de manhã, que passou, continua com o nome");
  assert.ok(h.includes(`<span class="etq">${nome("h1430")}</span>`), "a da tarde");
});

test("dia sem grade: Tarefas avulsas na ordem do paraHoje, com a linha rápida, sem nome de bloco", () => {
  const m = com([tarefa("a", { hoje: "2026-12-12" }), tarefa("b", { hoje: "2026-12-12", quando: "2026-12-12T15:00" })]);
  m.r("__agora = new Date(2026, 11, 12, 12, 0).getTime()");
  assert.equal(m.r("secoesDoHoje(Date.now())"), null);
  const h = tela(m);
  assert.match(h, /<h2>Tarefas avulsas<\/h2>/);
  assert.match(trecho(h, 'data-secao="avulsas"'), /data-id="a"[\s\S]*data-id="b"[\s\S]*data-form="hoje"/);
  assert.doesNotMatch(h, /Blocos do dia|tl-bloco|Qualquer hora| · agora/);
});

/* A lembranca das listas (lembranca.js): depois de Tarefas avulsas e antes da Rotina (5.3), com e sem a grade de horarios. */
test("a lembrança das listas fica logo depois de Tarefas avulsas e antes da Rotina, com e sem grade", () => {
  const umdia = { id: "u1", titulo: "Aprender a velejar", lista: "umdia", plano: null, escala: null };
  const m = com([tarefa("vence", { hoje: null, prazo: HOJE }), tarefa("solta"), tarefa("rot", { rotina: true }), umdia]);
  m.r("lembrarSePuder(agora())");
  const ordem = (h, ...marcas) => { const p = marcas.map(k => h.indexOf(k)); assert.ok(p.every((x, k) => x >= 0 && (!k || x > p[k - 1])), marcas.join(" < ") + ": " + p); };
  let h = tela(m);
  ordem(h, "Montar o dia", 'data-secao="avulsas"', 'data-secao="lembranca"', 'data-secao="rotina"');
  assert.match(trecho(h, 'data-secao="lembranca"', "</section>"), /Aprender a velejar/);
  m.r(`PV.itens.delete("vence"); PV.itens.delete("solta")`);
  ordem(tela(m), "Montar o dia", 'data-secao="avulsas"', 'data-secao="lembranca"', 'data-secao="rotina"');
  m.r("__agora = new Date(2026, 11, 12, 12, 0).getTime(); lembrarSePuder(agora())");  // sabado, sem grade
  m.r(`PV.itens.set("vence2", novoItem(${J(tarefa("vence2", { hoje: null, prazo: "2026-12-12" }))}))`);
  h = tela(m);
  assert.equal(m.r("secoesDoHoje(Date.now())"), null);
  ordem(h, 'data-secao="avulsas"', 'data-secao="lembranca"', 'data-secao="rotina"');
  assert.match(trecho(h, 'data-secao="lembranca"', "</section>"), /Aprender a velejar/);
});

test("as feitas ficam no fim do bloco delas, no contador, e as milhas do dia vão para o céu", () => {
  const m = com([tarefa("a"), tarefa("f1", { feitoEm: AGORA - 60000, milhas: 500 }), tarefa("f2", { feitoEm: AGORA - 120000 })]);
  const h = tela(m), av = trecho(h, 'data-secao="avulsas"');
  assert.match(av, /class="ficha" data-id="a"[\s\S]*class="ficha feita" data-id="f1"[\s\S]*class="ficha feita" data-id="f2"/);
  assert.match(av, /<span class="conta hj-conta mono">2 de 3<\/span>/);
  assert.match(h, /<b class="ceu-milhas-n">550<\/b> milhas hoje/);
  assert.doesNotMatch(h, /hj-feitas|data-secao="feitas"/);
});

test("a linha rápida cria uma tarefa para hoje", () => {
  const m = com([]);
  m.r('var __campo = { value: "  Comprar pão  " }; FORMS.hoje({ querySelector: () => __campo })');
  const nova = m.r("__gravou.map(g => g[1]).pop()");
  assert.equal(nova.titulo, "Comprar pão");
  assert.equal(nova.lista, "proximas");
  assert.equal(nova.hoje, HOJE);
  assert.equal(m.r("__campo.value"), "");
  m.r('__campo.value = "   "; FORMS.hoje({ querySelector: () => __campo })');
  assert.equal(m.r("__gravou.length"), 1, "vazio nao cria");
});

/* ---------- o ceu do dia ---------- */
test("céu do dia: madrugada, manhã, tarde e noite pela hora; às 22h é noite", () => {
  const m = com([tarefa("a"), tarefa("b", { feitoEm: AGORA - 60000 })]);
  const em = (hh, mm = 0) => m.r(`ceuDoDia(new Date(2026, 11, 10, ${hh}, ${mm}).getTime())`);
  assert.equal(em(22), "noite");
  assert.deepEqual([em(0), em(5, 59), em(6), em(11, 59), em(12), em(17, 59), em(18), em(23, 59)],
    ["madrugada", "madrugada", "manha", "manha", "tarde", "tarde", "noite", "noite"]);
  as(m, 22, 0);
  const h = tela(m);
  assert.match(h, /<header class="ceu-do-dia noite"/);
  assert.match(h, /quinta, 10 de dezembro/);
  assert.match(h, /1 de 2/);
  assert.match(h, /class="aviao"/);
});

test("céu do dia: os três contadores Entrada · Para hoje · Aguardando", () => {
  const m = com([tarefa("a"), tarefa("b"), tarefa("e", { lista: "entrada", hoje: null }), tarefa("w", { lista: "aguardando", hoje: null })]);
  const h = trecho(tela(m), "ceu-contadores", "</header>");
  assert.match(h, /data-ir="entrada"><b class="mono alerta">1<\/b><span>Entrada<\/span>/);
  assert.match(h, /<b class="mono">2<\/b><span>Para hoje<\/span>/);
  assert.match(h, /data-ir="acoes" data-sub="aguardando"><b class="mono">1<\/b><span>Aguardando<\/span>/);
});

test("concluir a última de hoje pousa o avião, e o céu fica pousado", () => {
  const m = com([tarefa("a"), tarefa("b"), tarefa("f", { feitoEm: AGORA - 60000 })]);
  m.r("var __pousou = 0; pousarAviao = () => { __pousou++; }");
  assert.doesNotMatch(tela(m), /pousou/);
  acao(m, "concluir", { id: "a" });
  assert.equal(m.r("__pousou"), 0, "ainda resta uma");
  acao(m, "concluir", { id: "b" });
  assert.equal(m.r("__pousou"), 1);
  const h = tela(m);
  assert.match(h, /<header class="ceu-do-dia tarde pousou"/);
  assert.match(h, /Dia pousado/);
});

/* A sequencia (cfg.sequencia = { dia, dias }, gravada ao concluir) aparece no ceu: so se o ultimo dia com algo feito foi
   hoje ou ontem (ontem: hoje ainda pode continuar) e com 2 dias ou mais. */
test("céu do dia: N dias seguidos com o '?', só com 2 dias ou mais e o último hoje ou ontem", () => {
  const m = com([tarefa("a")]);
  const ceu = () => trecho(tela(m), 'class="ceu-do-dia', "</header>");
  m.r('PV.cfg = { sequencia: { dia: "2026-12-10", dias: 3 } }');
  assert.match(ceu(), /<span class="ceu-chip mono">3 dias seguidos<\/span><button type="button" class="ajuda" data-ajuda="sequencia"/);
  m.r('PV.cfg = { sequencia: { dia: "2026-12-09", dias: 5 } }');
  assert.match(ceu(), /5 dias seguidos/, "ontem ainda vale: hoje pode continuar");
  for (const [s, porque] of [['{ dia: "2026-12-08", dias: 5 }', "um dia sem nada quebrou a sequencia"], ['{ dia: "2026-12-10", dias: 1 }', "1 dia nao e sequencia"], ["null", "sem sequencia"]]) {
    m.r(`PV.cfg = { sequencia: ${s} }`);
    assert.doesNotMatch(ceu(), /seguidos|data-ajuda="sequencia"/, porque);
  }
});

/* As milhas do dia no ceu: o numero desenhado e o de antes, e os digitos rolam ate o novo (contadorRolando) no quadro
   seguinte. A primeira vez e com movimento reduzido, so o valor final. Sem milhas, nada. */
test("céu do dia: as milhas de hoje rolam do número de antes até o novo; com movimento reduzido, só o final", async () => {
  const m = com([tarefa("a", { milhas: 500 }), tarefa("b"), tarefa("f", { feitoEm: AGORA - 60000 })]);
  m.r(`var __rolou = []; contadorRolando = (el, de, para) => { __rolou.push([de, para, el.id]); };
    var __quadros = []; requestAnimationFrame = fn => { __quadros.push(fn); };
    var __quadro = () => { const q = __quadros.splice(0); q.forEach(f => f(0)); }`);
  m.campos[".ceu-do-dia .ceu-milhas-n"] = { id: "o numero do ceu", textContent: "" };
  const ceu = () => trecho(m.el("palco").innerHTML, 'class="ceu-do-dia', "</header>");
  const chip = n => new RegExp(`<span class="ceu-chip mono"><b class="ceu-milhas-n">${n}</b> milhas hoje</span>`);
  m.r("desenhar(); __quadro(); __quadro()");
  assert.match(ceu(), chip(50));
  assert.deepEqual(m.r("__rolou"), [], "a primeira vez, sem rolar");
  m.semTrava();
  await m.r('ACOES.concluir({ id: "a" })');
  assert.match(ceu(), chip(50), "desenha o de antes...");
  m.r("__quadro(); __quadro()");
  assert.deepEqual(m.r("__rolou"), [[50, 550, "o numero do ceu"]], "...e rola ate o novo");
  m.r("desenhar(); __quadro(); __quadro()");
  assert.equal(m.r("__rolou.length"), 1, "sem mudanca, sem rolar");
  m.r('window.matchMedia = () => ({ matches: true })');
  m.semTrava();
  await m.r('ACOES.concluir({ id: "b" })');
  m.r("__quadro(); __quadro()");
  assert.match(ceu(), chip(600), "movimento reduzido: so o valor final");
  assert.equal(m.r("__rolou.length"), 1);
  const nada = com([tarefa("a")]);
  assert.doesNotMatch(nada.r("telaHoje()"), /milhas hoje/);
});

test("Feitas: a linha não desliza, e o gesto para a direita numa feita nunca a reabre calado", async () => {
  const m = com([tarefa("a"), tarefa("f", { feitoEm: AGORA - 60000 })]);
  const h = trecho(tela(m), 'data-secao="avulsas"');
  assert.match(h, /<div class="ficha feita" data-id="f">/);
  assert.doesNotMatch(h, /data-id="f" data-deslizar/);
  m.semTrava();
  await m.r('executarGesto("direita", "f")');
  assert.equal(m.it("f").feitoEm, AGORA - 60000, "continua feita");
  assert.equal(m.r("__brindes.at(-1)"), "Já estava concluída.");
});

test("dia sem grade todo feito: só o dia pousado, sem 'Nada marcado para hoje' embaixo", () => {
  const sabado = new Date(2026, 11, 12, 12, 0).getTime();
  const m = com([tarefa("a", { hoje: "2026-12-12", feitoEm: sabado - 60000 })], sabado);
  assert.equal(m.r("secoesDoHoje(Date.now())"), null);
  const h = tela(m);
  assert.match(h, /Dia pousado/);
  assert.doesNotMatch(h, /Nada marcado para hoje/);
  assert.match(trecho(h, 'data-secao="avulsas"'), /data-form="hoje"/, "a linha rapida continua");
  assert.match(com([], sabado).r("telaHoje()"), /Nada marcado para hoje/, "dia vazio de verdade: o convite continua");
});

/* ---------- o concluir da lista: o da ficha, mais a saida animada ---------- */
test("concluir pela lista do Hoje (toque ou gesto) e o da ficha: uma gravação, um brinde, uma celebração", async () => {
  for (const via of ['ACOES.concluir({ id: "a" })', 'ACOES.concluir({ id: "a", origem: "gesto" })', 'executarGesto("direita", "a")']) {
    const m = com([tarefa("a"), tarefa("b")]);
    m.r("var __cel = 0; celebrar = () => { __cel++; }");
    tela(m);
    m.semTrava();
    await m.r(via);
    assert.equal(gravados(m, "a").length, 1, via);
    assert.ok(gravados(m, "a")[0].feitoEm, via);
    assert.equal(m.r("__brindes.length"), 1, via);
    assert.match(m.r("__brindes[0]"), /\+50 milhas/);
    assert.equal(m.r("__cel"), 1, via);
  }
});

/* ---------- o cartao Agora e a torre ---------- */
test("missaoAgora: o que vence agora vem antes do sapo; depois o sapo e os pontos", () => {
  const m = com([tarefa("sapo", { sapo: true }), tarefa("solta", { hoje: null }), tarefa("venceu", { hoje: null, prazo: "2026-12-09" }),
    tarefa("lembrete", { hoje: null, quando: "2026-12-10T11:00" })]);
  const r = m.r('(() => { const x = missaoAgora("", 0, ""); return [x.missao.id, x.fila.map(i => i.id)]; })()');
  assert.equal(r[0], "venceu");
  assert.deepEqual(r[1], ["lembrete", "sapo"], "a sem data nao e de hoje: fica para os proximos dias");
});

test("missaoAgora: com um lugar, fica de fora a tarefa de outro lugar; o tempo e o Quem faz também filtram", () => {
  const m = com([tarefa("pc", { contexto: "pc" }), tarefa("carro", { contexto: "carro" }), tarefa("livre"), tarefa("longa", { minutos: 45 }),
    tarefa("ia", { ia: { estado: "com", agente: "Claude", pedido: "x" } })]);
  const todas = (ctx, min, quem) => m.r(`(() => { const x = missaoAgora(${J(ctx)}, ${min}, ${J(quem)}); return x.missao ? [x.missao, ...x.fila].map(i => i.id).sort() : []; })()`);
  assert.deepEqual(todas("carro", 0, ""), ["carro", "ia", "livre", "longa"]);
  assert.deepEqual(todas("", 15, ""), ["carro", "ia", "livre", "pc"]);
  assert.deepEqual(todas("", 0, "ia"), ["ia"]);
  assert.deepEqual(todas("", 0, "eu"), ["carro", "livre", "longa", "pc"]);
  assert.deepEqual(todas("lugar-apagado", 0, ""), ["carro", "ia", "livre", "longa", "pc"], "lugar apagado vale como qualquer lugar");
});

test("cartão Agora: a missão, os dois seletores com rótulo, Fazer agora · Trocar · Adiar; sem tarefa, Pista livre", () => {
  const m = com([tarefa("a", { prazo: "2026-12-09" }), tarefa("b")]);
  const c = cartao(telaAgora(m));
  assert.match(c, /data-ajuda="agora-cartao"/);
  assert.match(c, /<label class="rotulo" for="agora-ctx">Onde estou<\/label>/);
  assert.match(c, /<label class="rotulo" for="agora-min">Quanto tempo<\/label>/);
  assert.match(c, /class="ficha[^"]*" data-id="a"/);
  assert.match(c, /data-acao="agora-fazer" data-id="a"/);
  assert.match(c, /data-acao="agora-trocar"/);
  assert.match(c, /data-acao="agora-adiar" data-id="a"/);
  /* escolher o lugar e o tempo no cartao vale para a sessao */
  m.r('hjEscolheuNoCartao({ id: "agora-min", value: "15" }); hjEscolheuNoCartao({ id: "agora-ctx", value: "carro" })');
  assert.deepEqual(m.r("[T.torre.ctx, T.torre.min]"), ["carro", 15]);
  assert.match(cartao(telaAgora(m)), /<option value="carro" selected>/);
  m.r('hjEscolheuNoCartao({ id: "agora-min", value: "999" })');
  assert.equal(m.r("T.torre.min"), 0, "tempo fora da lista volta a Sem limite");
  const vazio = com([]);
  assert.match(cartao(telaAgora(vazio)), /Pista livre/);
  assert.doesNotMatch(cartao(telaAgora(vazio)), /agora-fazer/);
});

test("Fazer agora: põe em hoje, liga o timer (minutos ou 25, até o tempo escolhido) e abre a folha Agora", () => {
  const m = com([tarefa("a", { hoje: null, minutos: 40 })]);
  acao(m, "agora-fazer", { id: "a" });
  assert.equal(m.it("a").hoje, HOJE);
  assert.deepEqual(timer(m), { fim: AGORA + 40 * 60000, minutos: 40, titulo: "a", item: "a", sub: null });
  assert.equal(m.r("!!(folhaAtual && folhaAtual.A && folhaAtual.id === 'a')"), true, "a folha Agora aberta");
  const limite = com([tarefa("b", { minutos: 40 })]);
  limite.r("T.torre.min = 15");
  acao(limite, "agora-fazer", { id: "b" });
  assert.equal(timer(limite).minutos, 15);
  assert.equal(gravados(limite, "b").length, 0, "ja era de hoje: nada a gravar");
  const sem = com([tarefa("c")]);
  acao(sem, "agora-fazer", { id: "c" });
  assert.equal(timer(sem).minutos, 25);
  /* toque duplo: o segundo toque nao liga outro timer */
  sem.r("__cfg.length = 0");
  sem.r('ACOES["agora-fazer"]({ id: "c" })');
  assert.equal(timer(sem), undefined);
});

test("Trocar abre a torre com as 5 seguintes; escolher uma da fila a faz missão, no cartão também", () => {
  const m = com(["a", "b", "c", "d", "e", "f", "g"].map(id => tarefa(id)));
  assert.match(cartao(telaAgora(m)), /data-acao="agora-fazer" data-id="a"/);
  acao(m, "agora-trocar");
  let h = m.html();
  assert.match(h, /<h2>Torre de controle<\/h2>/);
  assert.equal((h.match(/data-acao="torre-fila"/g) || []).length, 5);
  assert.match(h, /data-acao="torre-mais"/);
  acao(m, "torre-mais");
  assert.equal((m.html().match(/data-acao="torre-fila"/g) || []).length, 6);
  acao(m, "torre-fila", { id: "d" });
  h = m.html();
  assert.match(trecho(h, "Sua missão agora"), /data-id="d"/);
  assert.match(cartao(telaAgora(m)), /data-acao="agora-fazer" data-id="d"/);
  /* mudar o lugar ou o tempo volta para a regra da torre */
  acao(m, "torre-local", { c: "carro" });
  assert.equal(m.r("T.torre.ctx"), "carro");
  assert.match(cartao(telaAgora(m)), /data-acao="agora-fazer" data-id="a"/);
  acao(m, "torre-min", { min: "30" });
  assert.equal(m.r("T.torre.min"), 30);
  assert.match(m.html(), /data-acao="torre-min" data-min="30" aria-pressed="true"/);
  /* Fazer agora pela torre: fecha a torre e abre a Agora */
  acao(m, "torre-ir", { id: "a" });
  assert.equal(m.r("pilhaDeFolhas.length"), 1);
  assert.equal(m.r("folhaAtual.id"), "a");
});

test("Adiar no cartão abre a folha Quando", () => {
  const m = com([tarefa("a")]);
  acao(m, "agora-adiar", { id: "a" });
  assert.match(m.html(), /<h2>Quando<\/h2>/);
});

test("Quem faz aparece só quando há tarefa de IA, e filtra o Hoje e o cartão", () => {
  const m = com([tarefa("eu1"), tarefa("ia1", { ia: { estado: "com", agente: "Claude", pedido: "x" } })]);
  m.r('PV.itens.get("ia1").ia = null');
  assert.doesNotMatch(tela(m), /data-acao="hj-quem"/);
  m.r('PV.itens.get("ia1").ia = { estado: "com", agente: "Claude", pedido: "x" }');
  const h = tela(m);
  assert.match(h, /data-acao="hj-quem" data-q="" aria-pressed="true">Tudo/);
  assert.match(h, /data-ajuda="quemfaz"/);
  acao(m, "hj-quem", { q: "ia" });
  assert.equal(m.r("T.quem"), "ia");
  const so = tela(m), listas = trecho(so, 'data-secao="');
  assert.ok(listas.includes('data-id="ia1"') && !listas.includes('data-id="eu1"'));
  assert.match(cartao(telaAgora(m)), /data-id="ia1"/);
  acao(m, "hj-quem", { q: "qualquer coisa" });
  assert.equal(m.r("T.quem"), "");
});

/* ---------- as faixas ---------- */
test("faixa da entrada envelhecendo: itens esperando decisão há 2 dias ou mais", () => {
  const anteontem = new Date(2026, 11, 8, 15, 0).getTime();
  const m = com([tarefa("a", { lista: "entrada", hoje: null, criado: anteontem }), tarefa("b", { lista: "entrada", hoje: null, criado: anteontem }),
    tarefa("c", { lista: "entrada", hoje: null, criado: AGORA - 3600000 })]);
  const h = tela(m);
  assert.match(h, /2 itens esperam decisão há 2 dias/);
  assert.match(trecho(h, "esperam decisão", "</div>"), /data-ajuda="entradavelha"[\s\S]*data-acao="triar"/);
  m.r('PV.itens.get("a").lista = "proximas"');
  assert.match(tela(m), /1 item espera decisão há 2 dias/);
  m.r('PV.itens.get("b").lista = "proximas"');
  assert.doesNotMatch(tela(m), /espera(m)? decisão há/);
});

test("faixa de fim de bloco: até 3 tarefas resolvidas ali, com Passar e Ver todas", () => {
  const m = com([tarefa("t", { bloco: { dia: HOJE, id: "h0900" } })]);
  let h = tela(m);
  assert.match(h, /Rotina e agenda do trabalho terminou com 1 tarefa aberta/);
  assert.ok(h.includes('data-acao="fim-mover" data-id="t" data-para="proximo"') && h.includes(">Próximo bloco<"));
  assert.ok(h.includes('data-acao="fim-dh" data-id="t"') && h.includes('data-acao="fim-mover" data-id="t" data-para="qualquer"'));
  assert.ok(!h.includes("bloco-passar") && !h.includes("bloco-ver") && !h.includes('data-form="fim-marcar"'));
  assert.match(h, /data-ajuda="fimdebloco"/);
  const mais = l => l.map((id, k) => `PV.itens.set("${id}", novoItem({ id: "${id}", titulo: "${id}", lista: "proximas", hoje: "${HOJE}", criado: ${k + 2}, bloco: { dia: "${HOJE}", id: "h0900" } }));`).join(" ");
  m.r(mais(["u", "v"]));
  h = tela(m);
  assert.ok(h.includes('data-acao="bloco-passar" data-dia="2026-12-10" data-id="h0900"') && h.includes("Passar as 3 para Escola e almoço"));
  assert.ok(!h.includes("bloco-ver"));
  m.r(mais(["w"]));
  h = tela(m);
  assert.equal((h.match(/data-acao="fim-dh"/g) || []).length, 3);
  assert.ok(h.includes('data-acao="bloco-ver" data-dia="2026-12-10" data-id="h0900"') && h.includes("Ver todas as 4"));
  m.r('linhaFimAberta = "u"');
  assert.equal((tela(m).match(/data-form="fim-marcar"/g) || []).length, 1);
  m.r('for (const id of ["t", "u", "v", "w"]) PV.itens.get(id).feitoEm = Date.now()');
  assert.doesNotMatch(tela(m), /terminou com/);
});

const naoConfirmada = (id, mais = {}) => tarefa(id, Object.assign({ quando: "2026-12-10T11:00", alarme: "lembrete" }, mais));
test("faixa das não confirmadas: Feito · Adiar · Horário · Visto", () => {
  /* a linha de reserva da faixa: sem a do telas-avisos.js (que tem os testes dela no telas-avisos.test) */
  const m = com([naoConfirmada("a")]);
  m.r("blocoNaoConfirmada = undefined");
  m.r("var __resp = []; Banco.resposta = r => { __resp.push(r); }; var __parou = []; pararNoAparelho = k => { __parou.push(k); }");
  let h = trecho(tela(m), "nao-confirmadas", "</section>");
  assert.match(h, /<h2>Não confirmada<\/h2>/);
  assert.match(h, /data-ajuda="naoconfirmada"/);
  for (const [acaoNome, rotulo] of [["hj-aviso-resp", "Feito"], ["hj-aviso-adiar", "Adiar"], ["hj-aviso-horario", "Horário"], ["hj-aviso-resp", "Visto"]])
    assert.match(h, new RegExp(`data-acao="${acaoNome}" data-id="a"[^>]*>${rotulo}<`), rotulo);
  /* Adiar mostra as opcoes no lugar; 10 min grava a hora nova como adiada e cala o aparelho */
  acao(m, "hj-aviso-adiar", { id: "a" });
  h = trecho(tela(m), "nao-confirmadas", "</section>");
  for (const t of ["10 min", "1 hora", "Amanhã", "Horário"]) assert.match(h, new RegExp(`>${t}<`), t);
  acao(m, "hj-aviso-resp", { id: "a", r: "adiado", o: "10" });
  assert.equal(m.it("a").quando, "2026-12-10T12:10");
  assert.deepEqual(m.r("__parou"), ["a@2026-12-10T11:00"]);
  assert.equal(m.r("__brindes").pop(), "Adiada para hoje 12:10.");
  /* Visto: grava a resposta e a tarefa continua aberta */
  const v = com([naoConfirmada("b")]);
  v.r("var __resp = []; Banco.resposta = r => { __resp.push(r); }");
  acao(v, "hj-aviso-resp", { id: "b", r: "visto" });
  assert.deepEqual(v.r("__resp"), [{ item: "b", quando: "2026-12-10T11:00", resposta: "visto" }]);
  assert.equal(v.it("b").feitoEm, null);
  /* Feito conclui pela ficha (um brinde com as milhas); Horario abre a folha Quando */
  const f = com([naoConfirmada("c"), naoConfirmada("d")]);
  acao(f, "hj-aviso-resp", { id: "c", r: "feito" });
  assert.ok(f.it("c").feitoEm);
  assert.match(f.r("__brindes").pop(), /\+50 milhas/);
  acao(f, "hj-aviso-horario", { id: "d" });
  assert.match(f.html(), /<h2>Quando<\/h2>/);
  /* resposta ou opcao desconhecida nao faz nada */
  acao(f, "hj-aviso-resp", { id: "d", r: "adiado", o: "999" });
  assert.equal(f.it("d").quando, "2026-12-10T11:00");
  /* a linha da Task 10, quando existir, desenha cada uma */
  f.r('var blocoNaoConfirmada = i => "<p>LINHA-T10 " + i.id + "</p>"');
  assert.match(tela(f), /LINHA-T10 d/);
});

test("faixas da vez da escala, do congestionamento e da revisão atrasada", () => {
  const m = carregar({ agoraEm: AGORA, planos: [PLANO], itens: [{ id: "x", titulo: "Passo x" }] });
  let h = tela(m);
  assert.match(h, /<h2>Próxima escala dos voos<\/h2>/);
  assert.match(h, /data-acao="vez-abrir" data-id="p"/);
  assert.match(h, /Faz mais de uma semana desde a última revisão semanal[\s\S]*data-acao="revisao"/);
  m.r(`Banco.cfg({ revisao: { ultima: ${AGORA - 864e5} } })`);
  assert.doesNotMatch(tela(m), /última revisão semanal/);
  const quatro = ["a", "b", "c", "d"].map((id, k) => tarefa(id, { hoje: null, minutos: 90, prazo: AMANHA, criado: k + 1 }));
  const c = com(quatro);
  h = tela(c);
  assert.ok(h.includes('<div class="aviso congest"><button type="button" class="abre" data-acao="congestionamento">Congestionamento: 6h de tarefas com prazo até amanhã, e você tem 4h livres até lá</button><button type="button" class="ajuda" data-ajuda="congestionamento"'));
  c.r('PV.itens.get("a").feitoEm = Date.now(); PV.itens.get("b").feitoEm = Date.now()');
  assert.doesNotMatch(tela(c), /aviso congest/);
});

test("folha do congestionamento: adiar o prazo, delegar e desistir, refeita a cada saída", () => {
  const quatro = ["a", "b", "c", "d"].map((id, k) => tarefa(id, { hoje: null, minutos: 90, prazo: AMANHA, criado: k + 1 }));
  const m = com(quatro);
  acao(m, "congestionamento");
  let h = m.html();
  assert.match(h, /<h2>Congestionamento<\/h2>/);
  assert.equal((h.match(/data-acao="hj-cg-painel" data-id="[a-d]" data-modo="adiar"/g) || []).length, 4);
  acao(m, "hj-cg-painel", { id: "a", modo: "adiar" });
  assert.match(m.html(), /<label class="rotulo" for="cg-data">Novo prazo<\/label>/);
  m.preencher({ "cg-data": "2026-12-30" });
  acao(m, "hj-cg-adiar", { id: "a" });
  assert.equal(m.it("a").prazo, "2026-12-30");
  acao(m, "hj-cg-painel", { id: "b", modo: "delegar" });
  m.preencher({ "cg-quem": "" });
  acao(m, "hj-cg-delegar", { id: "b" });
  assert.equal(m.r("__brindes").pop(), "Escreva de quem você espera.");
  m.preencher({ "cg-quem": "Ana" });
  acao(m, "hj-cg-delegar", { id: "b" });
  assert.deepEqual([m.it("b").lista, m.it("b").quem], ["aguardando", "Ana"]);
  /* a conta fechou: a folha some com Pista livre */
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("__brindes").pop(), "Pista livre.");
});

test("ajustes do celular aparecem quando o app pede (guardado: sem o celular, nada)", () => {
  const m = com([tarefa("a")]);
  assert.doesNotMatch(tela(m), /Para os lembretes tocarem/);
  m.r("Nativo.P = {}; Nativo.estado = { notificacoes: false, alarmesExatos: true, bateriaLivre: true }");
  assert.match(tela(m), /Para os lembretes tocarem com o app fechado/);
});

test("Rotina: ‹nome› aparece só quando vale uma rotina com período, e os blocos são os dela", () => {
  const m = com([tarefa("a", { quando: "2026-12-10T13:30" })]);
  assert.doesNotMatch(tela(m), /Rotina:/);
  const praia = [{ inicio: "13:00", fim: "15:00", nome: "Praia", tipo: "tarefas", contextos: [] }];
  m.r(`PV.cfg = { "rotina.f": { nome: "Férias <b>", de: "2026-12-08", ate: "2026-12-31", dias: { "4": ${J(praia)} } } }`);
  const h = tela(m);
  assert.ok(h.includes('<p class="rotina-hoje">Rotina: Férias &lt;b&gt;</p>'));
  assert.ok(h.includes('<span class="etq">Praia</span>'), "o bloco da rotina com período vira a etiqueta da tarefa");
});

/* ---------- Montar o dia, revisao e os segmentos ---------- */
test("Montar o dia 1-3-5: a estrela põe e tira de hoje, SAPO marca o sapo (e põe em hoje)", () => {
  const m = com([tarefa("g", { hoje: null, minutos: 90 }), tarefa("p", { hoje: null, minutos: 10 }), tarefa("md", { hoje: null })]);
  acao(m, "dia135");
  const h = m.html();
  assert.match(h, /<h2>Montar o dia<\/h2>/);
  assert.match(h, /1 grande[\s\S]*data-id="g"[\s\S]*3 médias[\s\S]*data-id="md"[\s\S]*5 pequenas[\s\S]*data-id="p"/);
  acao(m, "dia-alternar", { id: "g" });
  assert.equal(m.it("g").hoje, HOJE);
  assert.match(m.html(), /data-acao="dia-alternar" data-id="g" aria-pressed="true"/);
  acao(m, "dia-alternar", { id: "g" });
  assert.equal(m.it("g").hoje, null);
  acao(m, "dia-sapo", { id: "p" });
  assert.deepEqual([m.it("p").sapo, m.it("p").hoje], [true, HOJE]);
  assert.match(m.html(), /data-acao="dia-sapo" data-id="p" aria-pressed="true"/);
  /* toque duplo: o segundo toque nao desfaz o primeiro */
  m.r('ACOES["dia-alternar"]({ id: "md" }); ACOES["dia-alternar"]({ id: "md" })');
  assert.equal(m.it("md").hoje, null, "o primeiro toque esta travado logo depois de outro");
  m.semTrava();
  m.r('ACOES["dia-alternar"]({ id: "md" }); ACOES["dia-alternar"]({ id: "md" })');
  assert.equal(m.it("md").hoje, HOJE);
});

test("revisão: Fazer agora abre a revisão guiada (revisao.js)", () => {
  const m = com([tarefa("a")]);
  acao(m, "revisao");
  assert.equal(m.r("folhaAtual && folhaAtual.revisao"), true);
  m.r("fecharFolha(); var __rev = 0; var revAbrir = () => { __rev++; }");
  acao(m, "revisao");
  assert.equal(m.r("__rev"), 1);
});

test("segmentos Hoje · Amanhã · Semana: data-seg troca T.subs.hoje; sem a Task 7, um vazio", () => {
  const m = com([tarefa("a")]);
  const h = tela(m);
  for (const s of ["hoje", "amanha", "semana"]) assert.match(h, new RegExp(`data-acao="seg" data-seg="${s}" aria-pressed="${s === "hoje"}"`));
  assert.match(h, /data-ajuda="segmentos"/);
  acao(m, "seg", { seg: "amanha" });
  assert.equal(m.r("T.subs.hoje"), "amanha");
  let a = tela(m);
  assert.match(a, /class="vazio"/);
  assert.doesNotMatch(a, /ceu-do-dia/);
  assert.match(a, /data-seg="amanha" aria-pressed="true"/);
  m.r('var semTelaAmanha = () => "<p>AMANHA-T7</p>"; var semTelaSemana = () => "<p>SEMANA-T7</p>"');
  assert.match(tela(m), /AMANHA-T7/);
  acao(m, "seg", { seg: "semana" });
  assert.match(tela(m), /SEMANA-T7/);
  acao(m, "seg", { seg: "nada" });
  assert.equal(m.r("T.subs.hoje"), "hoje");
  assert.equal(m.r('ABAS.find(a => a.rota === "hoje").ordem'), 1);
  assert.equal(m.r('typeof TELAS.hoje'), "function");
});

/* ---------- todo texto do usuario escapado ---------- */
test("conteúdo do usuário escapado: listas, cartão, faixas, torre, Montar o dia e congestionamento", () => {
  const m = carregar({ agoraEm: AGORA, planos: [Object.assign({}, PLANO, { destino: RUIM })], itens: [
    { id: "x", titulo: RUIM },
    tarefa("a", { titulo: RUIM, prazo: "2026-12-09" }),
    tarefa("b", { titulo: RUIM, bloco: { dia: HOJE, id: "h0900" } }),
    tarefa("c", { titulo: RUIM, quando: "2026-12-10T11:00", alarme: "lembrete" }),
    tarefa("d", { titulo: RUIM, feitoEm: AGORA - 60000 }),
    tarefa("e", { titulo: RUIM, lista: "entrada", hoje: null, criado: AGORA - 5 * 864e5 }),
    ...["f", "g", "h", "i"].map(id => tarefa(id, { titulo: RUIM, hoje: null, minutos: 90, prazo: AMANHA })),
  ] });
  m.r(`PV.cfg = { "rotina.r": { nome: ${J(RUIM)}, de: "2026-12-01", ate: "2026-12-31", dias: { "4": [{ inicio: "07:00", fim: "12:00", nome: ${J(RUIM)}, tipo: "tarefas", contextos: [] }] } } }`);
  const h = tela(m);
  assert.ok(h.includes("&quot;&gt;&lt;img"), "o titulo aparece, escapado");
  assert.ok(!h.includes("<img src=x"), "Hoje");
  for (const abrir of ["abrirTorre()", "abrirDia135()", "abrirCongestionamento()"]) {
    m.r("fecharTodasAsFolhas()");
    m.r(abrir);
    assert.ok(!m.html().includes("<img src=x"), abrir);
  }
});

/* ---------- 15/12/2026: vencida planejada para outro dia sai do Hoje; Proximo no cartao Agora ---------- */
test("Hoje: a vencida marcada para outro dia sai do Hoje e um aviso leva para a aba Vencidos", () => {
  const m = com([tarefa("adiada", { hoje: null, prazo: "2026-12-08", dia: AMANHA }), tarefa("atrasada", { hoje: null, prazo: "2026-12-08" })]);
  assert.deepEqual(ids(m), ["atrasada"]);
  const h = tela(m);
  assert.match(h, /1 tarefa vencida marcada para outro dia/);
  assert.match(h, /data-ir="acoes" data-sub="vencidos"/);
  const sem = com([tarefa("atrasada", { hoje: null, prazo: "2026-12-08" })]);
  assert.doesNotMatch(tela(sem), /marcada para outro dia/, "sem vencida fora do Hoje, sem aviso");
});

test("cartão Agora: Próximo passa para a seguinte da fila; depois da última acabou, sem missão e sem gravar", () => {
  const m = com(["a", "b", "c"].map(id => tarefa(id)));
  const missao = () => (/data-acao="agora-fazer" data-id="([^"]+)"/.exec(cartao(telaAgora(m))) || [])[1];
  assert.equal(missao(), "a");
  assert.match(cartao(telaAgora(m)), /data-acao="agora-proximo"[^>]*>Próximo</);
  acao(m, "agora-proximo");
  assert.equal(missao(), "b");
  acao(m, "agora-proximo");
  assert.equal(missao(), "c");
  acao(m, "agora-proximo");
  assert.equal(m.r("hjMissao().acabou"), true, "passou por todas: acabou");
  assert.equal(missao(), undefined, "sem missao no cartao");
  assert.equal(gravados(m, "a").length + gravados(m, "b").length + gravados(m, "c").length, 0, "pular nao grava nada");
  /* a torre tambem tem o Proximo, e a fila mostra a que ele pulou no fim */
  const dois = com([tarefa("a"), tarefa("b")]);
  acao(dois, "agora-trocar");
  assert.match(dois.html(), /data-acao="agora-proximo"/);
  const so = com([tarefa("x")]);
  assert.match(cartao(telaAgora(so)), /agora-proximo/, "com uma tarefa so, o Proximo aparece (leva ao fim da fila)");
});

/* ---------- 18/12/2026: Agora so com o de hoje; proximos dias; o fim da fila ---------- */
const fila = (m, modo = "hoje") => m.r(`(() => { const x = missaoAgora("", 0, "", ${J(modo)}); return (x.missao ? [x.missao, ...x.fila] : []).map(i => i.id); })()`);
const tresItens = () => com([tarefa("h"), tarefa("amanha", { hoje: AMANHA }), tarefa("solta", { hoje: null })]);

test("missaoAgora hoje: só as de hoje", () => {
  assert.deepEqual(fila(tresItens()), ["h"]);
});

test("missaoAgora dias: amanhã antes de sem data, nada de hoje; diaDaMissao diz o dia", () => {
  const m = tresItens();
  assert.deepEqual(fila(m, "dias"), ["amanha", "solta"]);
  assert.equal(m.r('diaDaMissao(PV.itens.get("amanha"), Date.now())'), AMANHA);
  assert.equal(m.r('diaDaMissao(PV.itens.get("solta"), Date.now())'), "");
});

test("diaDaMissao: so com prazo, o dia do prazo vale ate +7; +8 e sem data; recebe a lista pronta", () => {
  const m = com([tarefa("sex", { hoje: null, prazo: "2026-12-11" }), tarefa("mais7", { hoje: null, prazo: "2026-12-17" }), tarefa("mais8", { hoje: null, prazo: "2026-12-18" }),
    tarefa("hora", { hoje: null, prazo: "2026-12-13T09:00" })]);
  const d = id => m.r(`diaDaMissao(PV.itens.get(${J(id)}), Date.now())`);
  assert.equal(d("sex"), "2026-12-11");
  assert.equal(d("mais7"), "2026-12-17");
  assert.equal(d("mais8"), "");
  assert.equal(d("hora"), "2026-12-13");
  assert.deepEqual(fila(m, "dias"), ["sex", "hora", "mais7", "mais8"], "o prazo poe a tarefa no dia dele; alem dos 7, no fim");
  assert.equal(m.r('(() => { const o = PV.itens, it = [...o.values()]; return diaDaMissao(o.get("sex"), Date.now(), it); })()'), "2026-12-11");
});

test("missaoAgora dias: os dias em ordem, a regra da torre dentro do dia; além de 7 dias fica de fora", () => {
  const m = com([tarefa("d3", { hoje: "2026-12-13" }), tarefa("d1b", { hoje: AMANHA }), tarefa("d1a", { hoje: AMANHA, sapo: true }), tarefa("longe", { hoje: "2026-12-30" }), tarefa("solta", { hoje: null })]);
  assert.deepEqual(fila(m, "dias"), ["d1a", "d1b", "d3", "solta"]);
});

test("sem data só nos próximos dias, no fim", () => {
  const m = com([tarefa("h"), tarefa("solta", { hoje: null }), tarefa("amanha", { hoje: AMANHA })]);
  assert.ok(!fila(m).includes("solta"));
  assert.equal(fila(m, "dias").pop(), "solta");
});

test("lembrete mais tarde hoje é de hoje", () => {
  const m = com([tarefa("x", { hoje: null, quando: HOJE + "T18:00" })]);
  assert.deepEqual(fila(m), ["x"]);
  assert.deepEqual(fila(m, "dias"), []);
});

test("Próximo até o fim: acabou, sem missão, nada gravado", () => {
  const m = com(["a", "b", "c"].map(id => tarefa(id)));
  for (let k = 0; k < 3; k++) acao(m, "agora-proximo");
  assert.deepEqual(m.r("(() => { const x = hjMissao(); return [x.acabou, x.missao, x.total, x.vistos]; })()"), [true, null, 3, 3]);
  assert.equal(["a", "b", "c"].reduce((n, id) => n + gravados(m, id).length, 0), 0);
});

test("fim da fila: tarefa nova de hoje volta a ser missão", () => {
  const m = com(["a", "b"].map(id => tarefa(id)));
  for (let k = 0; k < 2; k++) acao(m, "agora-proximo");
  assert.equal(m.r("hjMissao().acabou"), true);
  m.r(`Banco.item(${J(tarefa("nova"))})`);
  assert.deepEqual(m.r("(() => { const x = hjMissao(); return [x.missao.id, x.acabou]; })()"), ["nova", false]);
});

test("modo dias: total e vistos contam a fila dos dias", () => {
  const m = com([tarefa("h"), tarefa("d1", { hoje: AMANHA }), tarefa("d2", { hoje: "2026-12-12" }), tarefa("solta", { hoje: null })]);
  m.r('T.torre.modo = "dias"');
  const tv = () => m.r("(() => { const x = hjMissao(); return [x.total, x.vistos, x.acabou]; })()");
  assert.deepEqual(tv(), [3, 0, false]);
  acao(m, "agora-proximo");
  assert.deepEqual(tv(), [3, 1, false]);
  acao(m, "agora-proximo"); acao(m, "agora-proximo");
  assert.deepEqual(tv(), [3, 3, true]);
});

/* ---------- 18/12/2026: o segmento Agora, o contador e o fim da fila ---------- */
const segs = h => [...h.matchAll(/data-acao="seg" data-seg="([a-z]+)" aria-pressed="(true|false)"/g)].map(x => x[1] + (x[2] === "true" ? "*" : ""));

test("segmentos: Agora primeiro, app abre no Hoje; o cartão só mora no Agora", () => {
  const m = com([tarefa("a")]);
  const h = tela(m);
  assert.deepEqual(segs(h), ["agora", "hoje*", "amanha", "semana", "agenda"]);
  assert.doesNotMatch(h, /agora-cartao/);
  acao(m, "seg", { seg: "agora" });
  assert.match(m.r("telaHoje()"), /agora-cartao/);
  assert.deepEqual(segs(m.r("telaHoje()")), ["agora*", "hoje", "amanha", "semana", "agenda"]);
});

test("cartão: contador e Próximo até o fim, depois a oferta", () => {
  const m = com(["a", "b", "c"].map(id => tarefa(id)));
  assert.match(cartao(telaAgora(m)), /1 de 3 de hoje/);
  acao(m, "agora-proximo");
  assert.match(cartao(telaAgora(m)), /2 de 3 de hoje/);
  acao(m, "agora-proximo"); acao(m, "agora-proximo");
  const c = cartao(telaAgora(m));
  assert.match(c, /Você passou pelas 3 de hoje\./);
  assert.match(c, /data-acao="agora-dias">Ver os próximos dias</);
  assert.match(c, /data-acao="agora-recomecar">Recomeçar</);
  acao(m, "agora-recomecar");
  assert.match(cartao(telaAgora(m)), /1 de 3 de hoje/);
  const so = com([tarefa("x")]);
  acao(so, "agora-proximo");
  assert.match(cartao(telaAgora(so)), /Você passou pela única de hoje\./);
});

test("oferta: próximos dias mostra o chip, o contador e Voltar para hoje; o fim deles", () => {
  const m = com([tarefa("h"), tarefa("am", { hoje: AMANHA }), tarefa("sab", { hoje: "2026-12-12" })]);
  acao(m, "agora-proximo");
  acao(m, "agora-dias");
  let c = cartao(telaAgora(m));
  assert.match(c, /amanhã/);
  assert.match(c, /1 de 2 dos próximos dias/);
  assert.match(c, /data-acao="agora-recomecar">Voltar para hoje</);
  acao(m, "agora-proximo");
  c = cartao(telaAgora(m));
  assert.match(c, /sáb, 12/);
  assert.match(c, /2 de 2 dos próximos dias/);
  acao(m, "agora-proximo");
  c = cartao(telaAgora(m));
  assert.match(c, /Você passou por tudo dos próximos dias\./);
  assert.match(c, /data-acao="agora-recomecar">Recomeçar pelo de hoje</);
  acao(m, "agora-recomecar");
  assert.deepEqual(m.r("[T.torre.modo, T.torre.pulados.length]"), ["hoje", 0]);
  assert.match(cartao(telaAgora(m)), /1 de 1 de hoje/);
});

test("chip: sem data e o dia da semana com o número", () => {
  const m = com([tarefa("solta", { hoje: null })]);
  acao(m, "agora-dias");
  assert.match(cartao(telaAgora(m)), /sem data/);
});

test("nada para hoje: só uma sem data oferece os próximos dias; vazio nos dias volta para hoje", () => {
  const m = com([tarefa("solta", { hoje: null })]);
  const c = cartao(telaAgora(m));
  assert.match(c, /Nada para hoje\./);
  assert.match(c, /data-acao="agora-dias"/);
  const v = com([]);
  acao(v, "agora-dias");
  const cv = cartao(telaAgora(v));
  assert.match(cv, /Nada marcado para os próximos dias\./);
  assert.match(cv, /data-acao="agora-recomecar">Voltar para hoje</);
});

test("filtro que esvazia o hoje ainda oferece os próximos dias", () => {
  const m = com([tarefa("pc", { contexto: "pc" })]);
  m.r('T.torre.ctx = "carro"');
  const c = cartao(telaAgora(m));
  assert.match(c, /Nada cabe nesse lugar e nesse tempo/);
  assert.match(c, /data-acao="agora-dias"/);
});

test("a torre mostra o mesmo fim da fila", () => {
  const m = com([tarefa("a")]);
  acao(m, "agora-proximo");
  acao(m, "agora-trocar");
  assert.match(m.html(), /Você passou pela única de hoje\./);
  assert.match(m.html(), /data-acao="agora-dias"/);
});

/* ---------- 18/12/2026: ajustes da revisao final ---------- */
test("chip: prazo além de 7 dias fica no fim, mas diz o prazo, não 'sem data'", () => {
  const m = com([tarefa("longe", { hoje: null, prazo: "2026-12-28" })]);
  acao(m, "agora-dias");
  const c = cartao(telaAgora(m));
  const contador = trecho(c, 'class="agora-contador', "</p>");
  assert.match(contador, /prazo 28\/12/);
  assert.doesNotMatch(contador, /sem data/);
  assert.deepEqual(fila(m, "dias"), ["longe"]);
});

test("o relógio de 30 s também redesenha o segmento Agora", () => {
  const m = com([tarefa("a", { quando: "2026-12-10T13:00" })]);
  m.r('document.visibilityState = "visible"; T.subs.hoje = "agora"');
  tela(m);
  const d0 = m.r("__desenhou");
  as(m, 12, 0, 20);
  m.r("hjConferirHorarios()");
  assert.equal(m.r("__desenhou"), d0, "nada mudou: nao redesenha");
  as(m, 12, 46);
  m.r("hjConferirHorarios()");
  assert.equal(m.r("__desenhou"), d0 + 1, "o lembrete virou 'vence agora': redesenha no Agora");
});

test("Quem faz do segmento Agora segue a fila do modo: nos próximos dias, as de IA de amanhã", () => {
  const m = com([tarefa("h"), tarefa("am", { hoje: AMANHA, ia: { estado: "com", agente: "Claude", pedido: "x" } })]);
  m.r('T.subs.hoje = "agora"');
  assert.doesNotMatch(tela(m), /class="hj-quem"/, "hoje nao tem tarefa de IA");
  acao(m, "agora-dias");
  assert.match(tela(m), /class="hj-quem"/, "os proximos dias tem");
  m.r('T.subs.hoje = "hoje"');
});

test("torre nos próximos dias: chip do dia e Voltar para hoje, e o Quem faz olha a fila dos dias", () => {
  const m = com([tarefa("am", { hoje: AMANHA, ia: { estado: "com", agente: "Claude", pedido: "x" } })]);
  acao(m, "agora-dias");
  acao(m, "agora-trocar");
  const h = m.html();
  assert.match(h, /amanhã/);
  assert.match(h, /data-acao="agora-recomecar">Voltar para hoje</);
  assert.match(h, /class="hj-quem"/);
  const hoje = com([tarefa("a"), tarefa("b")]);
  acao(hoje, "agora-trocar");
  assert.doesNotMatch(hoje.html(), /Voltar para hoje/, "no modo de hoje a torre fica como era");
});

/* ---------- o convite de lista compartilhada (Task 6) ---------- */
test("hoje mostra o convite", async () => {
  const m = com([]);
  m.r(`PV.compartilhamentos = [{ dono: "u2", lista: "l9", convidado: "u1", estado: "convite", nome_lista: "Compras", ver: "tick", colunas: null, mudado: 1 }]; PV.pessoas = new Map([["u2", { nome: "Bia", email: "bia@exemplo.com" }]])`);
  assert.match(tela(m), /<b>Bia<\/b> quer compartilhar a lista <b>Compras<\/b> com você\./);
  assert.ok(tela(m).includes('data-acao="cp-aceitar"'));
  assert.ok(!telaAgora(m).includes("cp-aceitar"), "o segmento Agora fica limpo");
  /* aceitar de la leva para Listas, com a lista nova aberta */
  m.r(`{ const real = Banco.responderConvite; Banco.responderConvite = async (d, l, a) => { await real(d, l, a); PV.compartilhamentos[0].estado = "aceito"; }; }`);
  assert.equal(m.r("T.rota"), "hoje");
  acao(m, "cp-aceitar", { dono: "u2", lista: "l9" });
  await m.esperar();
  assert.equal(m.r("T.rota"), "memoria");
  assert.equal(m.r("memSubAtual()"), "listas");
  assert.equal(m.r("lsAberta()"), "l9");
});
