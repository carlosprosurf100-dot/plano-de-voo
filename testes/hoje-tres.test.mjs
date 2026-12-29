// O Hoje em tres blocos (5.3): Planos de voo, Tarefas avulsas e Rotina (telas-hoje.js), a regra ehRotina
// (recorrencia.js) e a marca Rotina na ficha (ficha.js).
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, PLANO } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia (grade de fabrica)
const SABADO = new Date(2026, 11, 12, 12, 0).getTime();  // sem grade
const HOJE = "2026-12-10";
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null, hoje: HOJE }, mais);
const SERIE = { regra: { tipo: "dia" }, modelo: { titulo: "Regar", lista: "proximas" }, datas: { lembrete: null, prazo: null, dia: null }, inicio: "2026-12-01", ate: null, geradaAte: "2026-12-20" };
const ocorrencia = (id, mais = {}) => tarefa(id, Object.assign({ hoje: null, dia: HOJE, serie: { id: "s1", data: HOJE } }, mais));
const com = (its, agoraEm = AGORA, cfg = { "serie.s1": SERIE }) => {
  const m = carregar({ agoraEm, planos: [PLANO], itens: its });
  m.r(`PV.cfg = Object.assign({}, PV.cfg, ${J(cfg)})`);
  return m;
};
const tres = m => m.r("(() => { const t = hojeEmTres(Date.now()); return { planos: t.planos.map(i => i.id), avulsas: t.avulsas.map(i => i.id), rotina: t.rotina.map(i => i.id) }; })()");

/* ---------- a regra: o que e rotina ---------- */
test("ehRotina: marcada à mão, ou repetição de uma série viva que ele não desmarcou", () => {
  const m = com([tarefa("marcada", { rotina: true }), ocorrencia("rep"), ocorrencia("desmarcada", { rotina: false }), tarefa("comum"),
    tarefa("orfa", { serie: { id: "s9", data: HOJE } })]);
  const e = id => m.r(`ehRotina(PV.itens.get(${J(id)}))`);
  assert.deepEqual(["marcada", "rep", "desmarcada", "comum", "orfa"].map(e), [true, true, false, false, false], "série apagada (sem serie.s9) não é rotina");
  m.r('PV.cfg["serie.s1"] = null');
  assert.equal(e("rep"), false, "a série apagada deixa a repetição de ser rotina");
});

test("tipoNoHoje: rotina vence plano, plano vence avulsa; passo de tarefa vale pelo plano da mãe", () => {
  const m = com([
    tarefa("rotPlano", { rotina: true, plano: "p", escala: "e1" }),
    tarefa("doPlano", { plano: "p", escala: "e1" }),
    tarefa("planoApagado", { plano: "nao-existe" }),
    tarefa("mae", { plano: "p", escala: "e1", hoje: null }),
    tarefa("passoDaMae", { hoje: null, pai: "mae", ordem: 0 }),
    tarefa("maeLixo", { plano: "p", lista: "lixo" }),
    tarefa("passoOrfao", { pai: "maeLixo", ordem: 0 }),
    tarefa("solta"),
  ]);
  const t = id => m.r(`tipoNoHoje(PV.itens.get(${J(id)}))`);
  assert.deepEqual(["rotPlano", "doPlano", "planoApagado", "passoDaMae", "passoOrfao", "solta"].map(t), ["rotina", "plano", "avulsa", "plano", "avulsa", "avulsa"]);
  assert.equal(m.r('hjPlanoDe(PV.itens.get("passoDaMae")).id'), "p");
  assert.equal(m.r('hjPlanoDe(PV.itens.get("solta"))'), null);
});

/* ---------- a ordem dentro de cada bloco ---------- */
test("hojeEmTres com grade: vence hoje, depois os horários pelo relógio, depois qualquer hora; feitas no fim do bloco delas", () => {
  const m = com([
    tarefa("solta"),
    tarefa("tarde", { bloco: { dia: HOJE, id: "h1430" } }),
    tarefa("manha", { bloco: { dia: HOJE, id: "h0900" } }),
    tarefa("vence", { hoje: null, prazo: HOJE }),
    tarefa("feita", { feitoEm: AGORA - 60000 }),
    tarefa("pTarde", { plano: "p", escala: "e1", quando: "2026-12-10T15:00" }),
    tarefa("pVence", { plano: "p", escala: "e1", hoje: null, prazo: "2026-12-09" }),
    tarefa("pFeita", { plano: "p", escala: "e1", feitoEm: AGORA - 120000 }),
    ocorrencia("rep"),
    tarefa("rotFeita", { rotina: true, feitoEm: AGORA - 30000 }),
  ]);
  assert.deepEqual(tres(m), { planos: ["pVence", "pTarde", "pFeita"], avulsas: ["vence", "manha", "tarde", "solta", "feita"], rotina: ["rep", "rotFeita"] });
  const todas = Object.values(tres(m)).flat();
  assert.equal(new Set(todas).size, todas.length, "cada tarefa num bloco só");
  assert.deepEqual([...todas].sort(), m.r("paraHoje().map(i => i.id)").sort(), "nenhuma de hoje fica de fora");
});

test("hojeEmTres sem grade: a ordem do paraHoje, partida nos três", () => {
  const sab = "2026-12-12";
  const m = com([tarefa("b", { hoje: sab, quando: "2026-12-12T15:00" }), tarefa("a", { hoje: sab }), tarefa("v", { hoje: null, prazo: sab }), tarefa("p", { hoje: sab, plano: "p", escala: "e1" })], SABADO);
  assert.equal(m.r("secoesDoHoje(Date.now())"), null);
  const ordem = m.r("paraHoje().map(i => i.id)");
  assert.deepEqual(tres(m), { planos: ["p"], avulsas: ordem.filter(id => id !== "p"), rotina: [] });
});

/* ---------- o historico e o modelo da serie ---------- */
test("registro: marcar e desmarcar como rotina", () => {
  const m = com([]);
  const f = campos => m.r(`regFrasesItem({ acao: "editou", campos: ${J(campos)} }, null, Date.now())`);
  assert.deepEqual(f({ rotina: [null, true] }), ["Marcou como rotina"]);
  assert.deepEqual(f({ rotina: [true, false] }), ["Deixou de ser rotina"]);
});

test("a repetição que nasce copia a marca do modelo da série", () => {
  const m = com([]);
  assert.equal(m.r(`novaOcorrencia(${J(Object.assign({}, SERIE, { modelo: { titulo: "Regar", lista: "proximas", rotina: false } }))}, "s1", "2026-12-11").rotina`), false);
  assert.equal(m.r(`"rotina" in novaOcorrencia(${J(SERIE)}, "s1", "2026-12-11")`), false, "sem marca no modelo, nada nasce");
  assert.equal(m.r(`modeloDe(${J(tarefa("x", { rotina: true }))}).rotina`), true);
});

/* ---------- a tela (Task 2) ---------- */
const tela = m => m.r("telaHoje()");
const trecho = (h, de, ate) => { const a = h.indexOf(de); return a < 0 ? "" : h.slice(a, ate ? h.indexOf(ate, a + 1) : undefined); };
const disco = () => { const d = {}; return { getItem: k => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, removeItem: k => { delete d[k]; }, d }; };

test("tela: Planos de voo no topo, Tarefas avulsas, Para relembrar e Rotina no fim; sem linha do tempo nem Feitas à parte", () => {
  const umdia = { id: "u1", titulo: "Aprender a velejar", lista: "umdia", plano: null, escala: null };
  const m = com([tarefa("doPlano", { plano: "p", escala: "e1" }), tarefa("solta"), ocorrencia("rep"), tarefa("feita", { feitoEm: AGORA - 60000 }), umdia]);
  m.r("lembrarSePuder(agora())");
  const h = tela(m), pos = ["planos", "avulsas", "lembranca", "rotina"].map(k => h.indexOf(`data-secao="${k}"`));
  assert.ok(pos.every((p, k) => p > 0 && (!k || p > pos[k - 1])), "ordem: " + pos);
  assert.match(h, /<section class="secao hj-planos" data-secao="planos"><header><div class="esq"><h2>Planos de voo<\/h2>/);
  assert.match(h, /<h2>Tarefas avulsas<\/h2>/);
  assert.match(h, /<details class="dobra" id="hj-rotina" open><summary><span class="dobra-titulo">Rotina <span class="conta hj-conta mono">0 de 1<\/span><\/span>/);
  for (const fora of ["Blocos do dia", "tl-bloco", 'data-secao="feitas"', 'data-secao="vence"', 'data-secao="qualquer"', "data-solta=", "data-arrasta="]) assert.ok(!h.includes(fora), fora);
  assert.match(trecho(h, 'data-secao="avulsas"', 'data-secao="lembranca"'), /data-id="solta"[\s\S]*data-id="feita"[\s\S]*data-form="hoje"/, "a feita no fim do bloco dela, antes da linha rápida");
  assert.match(trecho(h, 'data-secao="planos"', 'data-secao="avulsas"'), /<span class="etq mag">Plano P<\/span>/, "o nome do plano");
});

test("tela: o contador é feitas de total; bloco vazio some, menos Tarefas avulsas, que guarda a linha rápida e o convite", () => {
  const m = com([tarefa("a", { plano: "p", escala: "e1" }), tarefa("b", { plano: "p", escala: "e1", feitoEm: AGORA - 1000 })]);
  const h = tela(m);
  assert.match(trecho(h, 'data-secao="planos"', 'data-secao="avulsas"'), /<span class="conta hj-conta mono">1 de 2<\/span>/);
  const av = trecho(h, 'data-secao="avulsas"', "</section>");
  assert.doesNotMatch(av, /hj-conta/, "sem tarefa, sem contador");
  assert.doesNotMatch(av, /Nada marcado para hoje/, "o dia tem tarefa: sem o convite");
  assert.match(av, /data-form="hoje"/);
  assert.doesNotMatch(h, /data-secao="rotina"/);
  const vazio = tela(com([]));
  assert.doesNotMatch(vazio, /data-secao="planos"/);
  assert.match(trecho(vazio, 'data-secao="avulsas"', "</section>"), /Nada marcado para hoje[\s\S]*data-form="hoje"/);
});

test("tela: a feita fica esmaecida e não desliza; a aberta desliza", () => {
  const h = tela(com([tarefa("a"), tarefa("f", { feitoEm: AGORA - 60000 })]));
  assert.match(h, /<div class="ficha feita" data-id="f">/);
  assert.match(h, /<div class="ficha" data-id="a" data-deslizar>/);
});

test("tela: o horário da grade vira etiqueta (com · agora no bloco em andamento); o passo de tarefa leva o plano da mãe", () => {
  const m = com([tarefa("tarde", { bloco: { dia: HOJE, id: "h1430" } }), tarefa("almoco", { quando: "2026-12-10T12:30" }),
    tarefa("mae", { plano: "p", escala: "e1", titulo: "Reformar" }), tarefa("passo1", { hoje: null, pai: "mae", ordem: 0 })]);
  const nome = id => m.r(`blocosDoDia(${J(HOJE)}).find(b => b.id === ${J(id)}).nome`);
  const h = tela(m);
  assert.ok(h.includes(`<span class="etq">${nome("h1430")}</span>`), "o nome do bloco");
  assert.ok(h.includes(`<span class="etq">${nome("h1200")} · agora</span>`), "o bloco em andamento");
  const pl = trecho(h, 'data-secao="planos"', 'data-secao="avulsas"');
  assert.match(pl, /data-id="passo1"[\s\S]*<span class="de-mae">↳ Reformar<\/span>[\s\S]*<span class="etq mag">Plano P<\/span>/);
});

test("tela: Quem faz vale nos três blocos e o contador conta só o que aparece", () => {
  const ia = { estado: "com", agente: "Claude", pedido: "x" };
  const m = com([tarefa("p1", { plano: "p", escala: "e1" }), tarefa("a1", { ia }), tarefa("a2")]);
  m.r('T.quem = "ia"');
  const h = tela(m);
  assert.doesNotMatch(h, /data-secao="planos"/, "nenhuma de IA no plano: o bloco some");
  assert.match(trecho(h, 'data-secao="avulsas"', "</section>"), /0 de 1/);
});

test("Rotina recolhida fica guardada neste aparelho", () => {
  const d = disco();
  const abre = () => { const m = carregar({ agoraEm: AGORA, itens: [tarefa("r", { rotina: true })], globais: { localStorage: d } }); return m; };
  let m = abre();
  assert.match(tela(m), /<details class="dobra" id="hj-rotina" open>/, "aberta de início");
  m.noDocumento("toggle", { target: { id: "hj-rotina", open: false, classList: { contains: c => c === "dobra" } } });
  assert.equal(d.d["pv:hoje-rotina-fechada"], "1");
  m = abre();
  assert.match(tela(m), /<details class="dobra" id="hj-rotina">/, "abrindo o app de novo, continua fechada");
  m.noDocumento("toggle", { target: { id: "hj-rotina", open: true, classList: { contains: c => c === "dobra" } } });
  assert.equal(d.d["pv:hoje-rotina-fechada"], "0");
});

test("estilo: o .pc-linha das Percepções não vaza para o cartão do Processo", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../src/estilo.css", import.meta.url), "utf8");
  assert.equal((css.match(/^\.pc-linha\s*[{>]/gm) || []).length, 1, "só a regra do Processo fica solta");
  assert.match(css, /^\.pc-parte \.pc-linha \{/m);
});

/* ---------- a marca Rotina na ficha (Task 3) ---------- */
const gravouItem = (m, id) => m.r(`__gravou.filter(g => g[0] === "item" && g[1].id === ${J(id)}).map(g => g[1])`).pop();
const pilulaRotina = h => (/data-acao="ficha-rotina"[^>]*aria-pressed="(true|false)"/.exec(h) || [])[1];

test("ficha: a pílula Rotina marca e desmarca a tarefa, e ela muda de bloco no Hoje", async () => {
  const m = com([tarefa("a")]);
  m.r('abrirEdicao("a")');
  assert.equal(pilulaRotina(m.html()), "false");
  assert.match(m.html(), /data-ajuda="rotinamarca"/);
  m.r('ACOES["ficha-rotina"]({})');
  assert.equal(pilulaRotina(m.html()), "true");
  assert.equal(await m.r('salvarItem("a")'), true);
  assert.equal(gravouItem(m, "a").rotina, true);
  assert.deepEqual(tres(m).rotina, ["a"]);
  m.r('abrirEdicao("a"); ACOES["ficha-rotina"]({})');
  await m.r('salvarItem("a")');
  assert.equal(gravouItem(m, "a").rotina, false);
  assert.deepEqual(tres(m).avulsas, ["a"]);
});

test("ficha: salvar sem tocar na pílula não grava rotina nenhuma", async () => {
  const m = com([tarefa("a")]);
  m.r('abrirEdicao("a")');
  m.preencher({ "e-titulo": "Pagar a luz" });
  await m.r('salvarItem("a")');
  assert.equal("rotina" in gravouItem(m, "a"), false);
});

test("ficha: numa repetição a pílula já vem ligada; desligar pergunta e Esta e as próximas leva a marca para o modelo", async () => {
  const its = ["2026-12-10", "2026-12-11"].map(d => tarefa(`r-s1-${d.replace(/-/g, "")}`, { hoje: null, dia: d, serie: { id: "s1", data: d } }));
  const m = com(its);
  m.r('abrirEdicao("r-s1-20261210")');
  assert.equal(pilulaRotina(m.html()), "true");
  m.r('ACOES["ficha-rotina"]({})');
  assert.equal(await m.r('salvarItem("r-s1-20261210")'), false, "pergunta antes de gravar");
  assert.match(m.html(), /Mudar só esta ou esta e as próximas\?/);
  m.semTrava(); m.r('ACOES["serie-salvar"]({ id: "r-s1-20261210", v: "proximas" })');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual([m.it("r-s1-20261210").rotina, m.it("r-s1-20261211").rotina, m.r('PV.cfg["serie.s1"].modelo.rotina')], [false, false, false]);
});

test("ficha: passo de plano e anotação não têm a pílula Rotina", () => {
  const m = com([{ id: "pp", titulo: "Passo", lista: "passo", plano: "p", escala: "e1" }, tarefa("nota", { lista: "referencia", hoje: null })]);
  m.r('abrirEdicao("pp")');
  assert.equal(pilulaRotina(m.html()), undefined);
  m.r('fecharTodasAsFolhas(); abrirEdicao("nota")');
  assert.equal(pilulaRotina(m.html()), undefined);
});

/* ---------- revisao final ---------- */
test("o passo de uma tarefa de rotina fica em Rotina, mesmo com a mãe num plano", () => {
  const m = com([
    ocorrencia("regar", { titulo: "Regar" }), tarefa("pr1", { hoje: null, pai: "regar", ordem: 0 }),
    tarefa("mae", { rotina: true, plano: "p", escala: "e1" }), tarefa("pr2", { hoje: null, pai: "mae", ordem: 0 }),
  ]);
  assert.deepEqual(["pr1", "pr2"].map(id => m.r(`tipoNoHoje(PV.itens.get(${J(id)}))`)), ["rotina", "rotina"]);
  const rot = trecho(tela(m), 'data-secao="rotina"');
  assert.match(rot, /data-id="pr2"[\s\S]*<span class="etq mag">Plano P<\/span>/, "com o nome do plano da mãe");
});

test("estilo: a linha das Percepções fica lado a lado com o Virar tarefa (a regra do Processo não a empilha)", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../src/estilo.css", import.meta.url), "utf8");
  const regra = (/^\.pc-parte \.pc-linha \{([^}]*)\}/m.exec(css) || [])[1] || "";
  assert.match(regra, /flex-direction: row/);
  assert.match(regra, /font-size: inherit/);
});
