// Ficha e triagem: rota, subcategoria, milhas e prazo; a dica da grade sob o lembrete (src/folhas.js).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function carregar({ relogio = false } = {}) {
  const campos = {};
  const elemento = () => ({ innerHTML: "", textContent: "", hidden: false, dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {} });
  const els = {};
  const documento = { body: elemento(), activeElement: null, createElement: elemento,
    getElementById: id => els[id] || (els[id] = elemento()),
    querySelector: s => campos[s.replace("#folha ", "")] || null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ console, Date, setTimeout, clearTimeout, document: documento });
  if (relogio) vm.runInContext(`var __agora = new Date(2026, 11, 10, 12, 0).getTime(); const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "recorrencia.js", "anotacoes.js", "registro.js", "ajuda.js", "agente-ia.js", "telas.js", "telas-planos.js", "folhas.js", "assistente.js", "telas-avisos.js", "telas-registro.js"])
    vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var __ch = []; var desenhar = () => {}; var preencherFotos = () => {}; var brinde = (t, f) => { __ch.push(["brinde", t]); };
    var Nativo = { P: null };
    var Banco = { item: it => { __ch.push(["item", copia(it)]); PV.itens.set(it.id, it); }, cfg: p => { __ch.push(["cfg", copia(p)]); PV.cfg = Object.assign({}, PV.cfg, p); } };
    PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  return { r, campos, html: () => els.folha ? els.folha.innerHTML : "", el: id => els[id] };
}
const tarefa = (mais = {}) => JSON.stringify(Object.assign({ id: "a", titulo: "Pagar boleto", nota: "", lista: "proximas", quando: null, feitoEm: null, fotos: [], criado: 1 }, mais));
function ficha(campos, valores = {}) {
  for (const k of Object.keys(campos)) delete campos[k];
  for (const [k, v] of Object.entries(Object.assign({ "e-titulo": "Pagar boleto", "e-nota": "", "e-lista": "proximas", "e-ctx": "", "e-min": "", "e-quem": "",
    "e-quando": "", "e-plano": "", "e-escala": "", "e-prazo": "", "e-prazo-hora": "" }, valores))) campos["#" + k] = { value: v, checked: false };
}
const gravado = r => r("__ch.filter(c => c[0] === 'item').map(c => c[1])").pop();

test("ficha mostra rota, milhas e prazo e nao mostra urgente/importante", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a");`);
  const h = html();
  for (const t of ["Sem rota", "Trabalho", "Família", "Saúde", "Pessoal"]) assert.ok(h.includes(`>${t}</button>`), t);
  for (const m of ["100", "250", "500"]) assert.ok(h.includes(`data-acao="dest-milhas" data-p="e" data-v="${m}"`), m);
  assert.match(h, /type="date" id="e-prazo"/);
  assert.match(h, /type="time" id="e-prazo-hora"/);
  assert.doesNotMatch(h, /id="e-urg"|id="e-imp"|> Urgente|> Importante/);
  assert.doesNotMatch(h, /id="e-sub"/);  // sem rota escolhida, sem subcategoria
  assert.match(h, /data-ajuda="rota"[\s\S]*data-ajuda="milhas"[\s\S]*data-ajuda="prazo"/);
});

test("a ficha de um passo nao mostra prazo", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa({ lista: "passo", plano: "p" })}); abrirEdicao("a");`);
  assert.doesNotMatch(html(), /id="e-prazo"/);
  assert.match(html(), /dest-milhas/);
});

test("subcategoria: aparece com a rota, lista as subs e oferece + nova", () => {
  const { r, html } = carregar();
  r(`PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "s1", nome: "Exames <b>" }] } };
     PV.itens.set("a", ${tarefa({ rota: "saude", sub: "s1" })}); abrirEdicao("a");`);
  assert.match(html(), /<select id="e-sub"><option value="">—<\/option><option value="s1" selected>Exames &lt;b&gt;<\/option><option value="__nova">\+ nova<\/option>/);
});

test("salvar grava so o que mudou: milhas muda, o prazo mudado em outro aparelho fica", async () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa({ prazo: "2026-12-20" })}); abrirEdicao("a"); folhaAtual.E.milhas = 500;`);
  r(`PV.itens.get("a").prazo = "2026-12-30"`);  // chegou ao vivo
  ficha(campos, { "e-prazo": "2026-12-20" });     // o campo ainda mostra o que estava ao abrir
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.equal(it.milhas, 500);
  assert.equal(it.prazo, "2026-12-30");
  assert.equal("rota" in it && it.rota !== undefined, false);
});

test("salvar grava prazo com hora, e apagar a data apaga o prazo; hora sem data nao guarda nada", async () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a");`);
  ficha(campos, { "e-prazo": "2026-12-20", "e-prazo-hora": "09:30" });
  await r("salvarItem('a')");
  assert.equal(gravado(r).prazo, "2026-12-20T09:30");
  r(`abrirEdicao("a");`);
  ficha(campos, { "e-prazo": "2026-12-20", "e-prazo-hora": "" });
  await r("salvarItem('a')");
  assert.equal(gravado(r).prazo, "2026-12-20");
  r(`abrirEdicao("a");`);
  ficha(campos, { "e-prazo": "", "e-prazo-hora": "10:00" });
  await r("salvarItem('a')");
  assert.equal(gravado(r).prazo, null);
});

test("escolher rota e milhas pelos botoes grava numero e id; trocar a rota limpa a sub", async () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa({ rota: "saude", sub: "s1" })}); abrirEdicao("a");`);
  r(`ACOES_DESTINO["dest-rota"]({ p: "e", v: "trabalho" }); ACOES_DESTINO["dest-milhas"]({ p: "e", v: "100" });`);
  ficha(campos);
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.deepEqual([it.rota, it.sub, it.milhas], ["trabalho", null, 100]);
  r(`abrirEdicao("a"); ACOES_DESTINO["dest-milhas"]({ p: "e", v: "100" });`);  // de novo: desmarca
  ficha(campos);
  await r("salvarItem('a')");
  assert.equal(gravado(r).milhas, null);
});

test("salvar nao apaga os booleanos antigos", async () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa({ urgente: true, importante: true })}); abrirEdicao("a");`);
  ficha(campos, { "e-titulo": "Outro nome" });
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.equal(it.titulo, "Outro nome");
  assert.equal(it.urgente, true);
  assert.equal(it.importante, true);
});

test("triagem aplica rota, milhas e prazo em Sem pressa; pular e lixo nao aplicam", async () => {
  const { r, campos } = carregar();
  const toca = async o => { r("botoesMudaramEm = 0"); await r(`triar(${JSON.stringify(o)})`); };
  const abre = id => { r(`PV.itens.set("${id}", ${tarefa({ id, lista: "entrada" })}); abrirTriagem("${id}");`); campos["#t-titulo"] = { value: "x" }; };
  abre("p"); r(`PV.itens.set("q", ${tarefa({ id: "q", lista: "entrada", criado: 0 })}); Object.assign(folhaAtual.Tr, { rota: "saude", milhas: 500, prazo: "2026-12-20", sub: "s", novaSub: true, ctxs: ["rua"] })`);
  await toca("pular");
  assert.equal(r(`PV.itens.get("p").milhas`), undefined);
  assert.deepEqual(r("(({ rota, sub, milhas, prazo, novaSub, ctxs }) => [rota, sub, milhas, prazo, novaSub, ctxs])(folhaAtual.Tr)"), ["", "", null, "", false, []]);
  abre("l"); r(`Object.assign(folhaAtual.Tr, { rota: "saude", milhas: 500 })`); await toca("lixo");
  assert.deepEqual([r(`PV.itens.get("l").lista`), r(`PV.itens.get("l").milhas`)], ["lixo", undefined]);
  abre("b"); await toca("proximas");
  r(`Object.assign(folhaAtual.Tr, { rota: "saude", milhas: 500, prazo: "2026-12-20" })`);
  await toca("proximas-ok");
  const it = gravado(r);
  assert.deepEqual([it.id, it.lista, it.rota, it.milhas, it.prazo], ["b", "proximas", "saude", 500, "2026-12-20"]);
  assert.deepEqual(r("(({ rota, sub, milhas, prazo }) => [rota, sub, milhas, prazo])(folhaAtual.Tr)"), ["", "", null, ""]);
});

test("triagem le o prazo dos campos da tela", async () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa({ lista: "entrada" })}); abrirTriagem("a");`);
  r("botoesMudaramEm = 0"); await r(`triar("proximas")`);
  campos["#t-titulo"] = { value: "x" }; campos["#t-prazo"] = { value: "2026-12-22" }; campos["#t-prazo-hora"] = { value: "08:00" };
  r("botoesMudaramEm = 0"); await r(`triar("proximas-ok")`);
  assert.equal(gravado(r).prazo, "2026-12-22T08:00");
});

test("subcategoria nova vai para o cfg da rota", () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa({ rota: "saude" })}); abrirEdicao("a");`);
  r(`ACOES_DESTINO["dest-sub-nova"]({ p: "e" }); __ch.length = 0;`);
  campos["#e-sub-nome"] = { value: "Exames" };
  r(`ACOES_DESTINO["dest-sub-nova"]({ p: "e" })`);
  const [, p] = r(`__ch.find(c => c[0] === "cfg")`);
  assert.deepEqual(Object.keys(p), ["rota.saude"]);
  const v = p["rota.saude"];
  assert.deepEqual([v.nome, v.peso, v.ordem, v.subs.length, v.subs[0].nome], ["Saúde", 2, 3, 1, "Exames"]);
  assert.ok(v.subs[0].id);
  assert.equal(r("folhaAtual.E.sub"), v.subs[0].id);
});

test("subcategoria nova sem nome nao grava e mantem as que ja existem", () => {
  const { r, campos } = carregar();
  r(`PV.cfg = { "rota.saude": { nome: "Saúde", peso: 3, ordem: 3, subs: [{ id: "s1", nome: "Dentista" }] } };
     PV.itens.set("a", ${tarefa({ rota: "saude" })}); abrirEdicao("a"); __ch.length = 0;`);
  campos["#e-sub-nome"] = { value: "  " };
  r(`ACOES_DESTINO["dest-sub-nova"]({ p: "e" })`);
  assert.equal(r(`__ch.some(c => c[0] === "cfg")`), false);
  campos["#e-sub-nome"] = { value: "Exames" };
  r(`ACOES_DESTINO["dest-sub-nova"]({ p: "e" })`);
  const v = r(`__ch.find(c => c[0] === "cfg")`)[1]["rota.saude"];
  assert.deepEqual([v.peso, v.subs.map(s => s.nome)], [3, ["Dentista", "Exames"]]);
});

test("escolher '+ nova' mostra o campo de nome dentro da folha, sem janela do navegador", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa({ rota: "saude" })}); abrirEdicao("a");`);
  r(`mudouSubDoDestino({ id: "e-sub", value: "__nova" })`);
  assert.equal(r("folhaAtual.E.novaSub"), true);
  assert.match(r(`camposDeDestinoMiolo("e", folhaAtual.E, false)`), /id="e-sub-nome"[\s\S]*data-acao="dest-sub-nova"/);
  assert.doesNotMatch(readFileSync(new URL("folhas.js", RAIZ), "utf8"), /window\.prompt|\bprompt\(/);
});

test("aviso da grade aparece sob o lembrete", () => {
  const { r, html, campos, el } = carregar();
  r(`PV.itens.set("a", ${tarefa({ quando: "2026-12-10T13:00" })}); abrirEdicao("a");`);
  assert.match(html(), /id="e-grade">13:00 cai em Escola e almoço: ali só cabe tarefa No carro<\/p>/);
  ficha(campos, { "e-quando": "2026-12-10T15:00" });
  r("atualizarAvisoDaGrade()");
  assert.deepEqual([el("e-grade").textContent, el("e-grade").hidden], ["", true]);
  ficha(campos, { "e-quando": "2026-12-10T13:00" });
  r("atualizarAvisoDaGrade()");
  assert.deepEqual([el("e-grade").textContent, el("e-grade").hidden], ["13:00 cai em Escola e almoço: ali só cabe tarefa No carro", false]);
});

test("aviso da grade na triagem usa o dia, a hora e o contexto escolhido", async () => {
  const { r, campos, el } = carregar();
  r(`PV.itens.set("a", ${tarefa({ lista: "entrada" })}); abrirTriagem("a");`);
  r("botoesMudaramEm = 0"); await r(`triar("agendar")`);
  r(`folhaAtual.Tr.ctxs = ["carro"]`);
  campos["#t-dia"] = { value: "2026-12-10" }; campos["#t-hora"] = { value: "13:00" };
  r("atualizarAvisoDaGrade()");
  assert.equal(el("t-grade").textContent, "");
  r(`folhaAtual.Tr.ctxs = []`);
  r("atualizarAvisoDaGrade()");
  assert.match(el("t-grade").textContent, /^13:00 cai em Escola e almoço/);
});

/* ---------- a tarefa num bloco do dia (pacote 3) ---------- */
test("ficha: escolher bloco poe a estrela e grava so se mudou", async () => {
  const { r, campos, html } = carregar({ relogio: true });
  r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a");`);
  const h = html();
  assert.match(h, /data-acao="ficha-bloco" data-v=""[^>]*aria-pressed="true">Qualquer hora</);
  for (const [id, nome] of [["h0700", "Rotina pessoal"], ["h1200", "Escola e almoço"], ["h1630", "Rotina"]]) assert.ok(h.includes(`data-acao="ficha-bloco" data-v="${id}"`) && h.includes(nome), id);
  assert.match(h, /data-ajuda="bloco"/);
  ficha(campos, { "e-hoje": "" });
  r(`ACOES_DESTINO["ficha-bloco"]({ v: "h1200" })`);
  assert.equal(r("folhaAtual.E.bloco"), "h1200");
  assert.equal(campos["#e-hoje"].checked, true, "escolher o bloco poe a estrela");
  await r("salvarItem('a')");
  let it = gravado(r);
  assert.deepEqual(it.bloco, { dia: "2026-12-10", id: "h1200" });
  assert.equal(it.hoje, "2026-12-10");
  // abriu ja no bloco; outro aparelho mudou o bloco: salvar sem mexer nele nao desfaz
  r(`PV.itens.set("a", ${tarefa({ hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h1200" } })}); abrirEdicao("a");`);
  assert.equal(r("folhaAtual.E.bloco"), "h1200");
  r(`PV.itens.get("a").bloco = { dia: "2026-12-10", id: "h1430" }`);
  ficha(campos, { "e-hoje": "" });
  campos["#e-hoje"].checked = true;
  await r("salvarItem('a')");
  assert.deepEqual(gravado(r).bloco, { dia: "2026-12-10", id: "h1430" });
  // Qualquer hora tira do bloco
  r(`PV.itens.set("a", ${tarefa({ hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h1200" } })}); abrirEdicao("a");`);
  ficha(campos, { "e-hoje": "" });
  campos["#e-hoje"].checked = true;
  r(`ACOES_DESTINO["ficha-bloco"]({ v: "" })`);
  await r("salvarItem('a')");
  assert.equal(gravado(r).bloco, null);
  // sem mexer em nada, nenhum bloco e gravado
  r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a");`);
  ficha(campos, { "e-hoje": "" });
  await r("salvarItem('a')");
  assert.equal("bloco" in gravado(r), false);
});

/* ---------- o bloco de outro dia (09/12/2026) ---------- */
const ABRE_COM_DIA = (r, extra = {}) => r(`PV.itens.set("a", ${tarefa(extra)}); abrirEdicao("a");`);
test("ficha: a fileira de dia e os textos exatos", () => {
  const { r, html } = carregar({ relogio: true });
  ABRE_COM_DIA(r);
  const h = html();
  assert.match(h, /<span class="rotulo">Bloco </);
  assert.doesNotMatch(h, /rotulo">Bloco de hoje|aria-label="Bloco de hoje"/);
  for (const t of ["Hoje", "Amanhã", "Outro dia"]) assert.ok(h.includes(`data-acao="ficha-bloco-dia"`) && h.includes(`>${t}</button>`), t);
  assert.match(h, /data-acao="ficha-bloco-dia" data-v="hoje"[^>]*aria-pressed="true"/);
  assert.match(h, /data-acao="ficha-bloco-dia" data-v="amanha"[^>]*aria-pressed="false"/);
  assert.match(h, /Qualquer hora/);
  assert.match(r("AJUDA.bloco[1]"), /dia/i);
});

test("ficha: o caso de 09/12: prazo amanha com o bloco 09:00 de amanha grava o bloco em amanha", async () => {
  const { r, campos, html } = carregar({ relogio: true });
  ABRE_COM_DIA(r, { prazo: "2026-12-11" });
  ficha(campos, { "e-hoje": "", "e-dia": "", "e-prazo": "2026-12-11" });
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" })`);
  assert.equal(r("folhaAtual.E.blocoDia"), "2026-12-11");
  assert.equal(r("__ch.filter(c => c[0] === 'item').length"), 0, "trocar o dia nao grava nada");
  assert.match(r(`campoDoBloco(PV.itens.get("a"), folhaAtual.E)`), /data-acao="ficha-bloco" data-v="h0900"/);
  campos["#e-hoje"].checked = true;
  r(`ACOES_DESTINO["ficha-bloco"]({ v: "h0900" })`);
  assert.equal(campos["#e-hoje"].checked, false, "bloco de amanha desmarca Fazer hoje");
  assert.equal(campos["#e-dia"].value, "2026-12-11", "e poe o dia no Fazer no dia");
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.deepEqual(it.bloco, { dia: "2026-12-11", id: "h0900" });
  assert.equal(it.hoje, "2026-12-11");
  assert.equal(it.dia, "2026-12-11");
  // fora do Hoje de hoje; amanha entra no Hoje, no bloco 09:00 (com prazo do dia, o grupo "Vence hoje" a mostra, com o nome do bloco)
  assert.equal(r(`paraHoje().some(i => i.id === "a")`), false);
  r(`__agora = new __Data(2026, 11, 11, 8, 0).getTime();`);
  assert.equal(r(`paraHoje().some(i => i.id === "a")`), true);
  assert.equal(r(`blocoDoItem(PV.itens.get("a"), "2026-12-11")`), "h0900");
  assert.ok(r(`secoesDoHoje(agora()).vence.some(i => i.id === "a")`));
  // sem prazo, a mesma gravacao cai dentro do grupo do bloco 09:00
  r(`const b = copia(PV.itens.get("a")); b.id = "b"; b.prazo = null; PV.itens.set("b", b)`);
  assert.deepEqual(r(`secoesDoHoje(agora()).blocos.find(g => g.bloco.id === "h0900").itens.map(i => i.id)`), ["b"]);
});

test("ficha: tarefa com hoje no futuro abre sem a estrela e salvar sem mexer nao muda nada", async () => {
  const { r, campos, html } = carregar({ relogio: true });
  ABRE_COM_DIA(r, { hoje: "2026-12-11", dia: "2026-12-11", bloco: { dia: "2026-12-11", id: "h0900" } });
  assert.doesNotMatch(html(), /id="e-hoje" checked/);
  assert.equal(r("folhaAtual.E.blocoDia"), "2026-12-11");
  assert.match(html(), /data-acao="ficha-bloco-dia" data-v="amanha"[^>]*aria-pressed="true"/);
  assert.match(html(), /data-acao="ficha-bloco" data-v="h0900"[^>]*aria-pressed="true"/);
  ficha(campos, { "e-hoje": "", "e-dia": "2026-12-11", "e-titulo": "Pagar boleto" });
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.deepEqual([it.hoje, it.dia, it.bloco], ["2026-12-11", "2026-12-11", { dia: "2026-12-11", id: "h0900" }]);
});

test("ficha: abrir em bloco de hoje continua marcando Hoje; sem bloco abre em hoje", () => {
  const { r, html } = carregar({ relogio: true });
  ABRE_COM_DIA(r, { hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h1200" } });
  assert.equal(r("folhaAtual.E.blocoDia"), "2026-12-10");
  assert.match(html(), /id="e-hoje" checked/);
  assert.match(html(), /data-acao="ficha-bloco-dia" data-v="hoje"[^>]*aria-pressed="true"/);
  ABRE_COM_DIA(r, { bloco: { dia: "2026-12-09", id: "h1200" } });
  assert.equal(r("folhaAtual.E.blocoDia"), "2026-12-10");
});

test("ficha: dia sem grade mostra o aviso e nao grava bloco", async () => {
  const { r, campos, html } = carregar({ relogio: true });
  ABRE_COM_DIA(r);
  ficha(campos, { "e-hoje": "" });
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "2026-12-12" })`);  // sabado
  const h = r(`campoDoBloco(PV.itens.get("a"), folhaAtual.E)`);
  assert.match(h, /Nesse dia não há blocos na grade\./);
  assert.doesNotMatch(h, /data-acao="ficha-bloco" data-v="h/);
  assert.match(h, /id="e-bloco-dia"[^>]*value="2026-12-12"/);
  await r("salvarItem('a')");
  assert.equal("bloco" in gravado(r), false);
});

test("ficha: Outro dia com uma data mostra os blocos daquele dia e grava nele", async () => {
  const { r, campos } = carregar({ relogio: true });
  ABRE_COM_DIA(r);
  ficha(campos, { "e-hoje": "", "e-dia": "" });
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "outro" })`);
  assert.equal(r("folhaAtual.E.blocoOutro"), true);
  assert.match(r(`campoDoBloco(PV.itens.get("a"), folhaAtual.E)`), /data-acao="ficha-bloco-dia" data-v="outro"[^>]*aria-pressed="true"/);
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "2026-12-15" })`);
  assert.equal(r("folhaAtual.E.blocoDia"), "2026-12-15");
  assert.match(r(`campoDoBloco(PV.itens.get("a"), folhaAtual.E)`), /id="e-bloco-dia"[^>]*value="2026-12-15"/);
  r(`ACOES_DESTINO["ficha-bloco"]({ v: "h1430" })`);
  assert.equal(campos["#e-dia"].value, "2026-12-15");
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.deepEqual([it.bloco, it.hoje, it.dia], [{ dia: "2026-12-15", id: "h1430" }, "2026-12-15", "2026-12-15"]);
});

test("ficha: Qualquer hora num dia futuro tira o bloco e mantem o dia", async () => {
  const { r, campos } = carregar({ relogio: true });
  ABRE_COM_DIA(r, { hoje: "2026-12-11", dia: "2026-12-11", bloco: { dia: "2026-12-11", id: "h0900" } });
  ficha(campos, { "e-hoje": "", "e-dia": "2026-12-11" });
  r(`ACOES_DESTINO["ficha-bloco"]({ v: "" })`);
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.equal(it.bloco, null);
  assert.equal(it.dia, "2026-12-11");
  assert.equal(it.hoje, "2026-12-11");
});

test("ficha: o dia escolhido sobrevive a redesenhar o campo e trocar o dia nao perde a escolha", () => {
  const { r } = carregar({ relogio: true });
  ABRE_COM_DIA(r);
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" }); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" });`);
  const h = r(`campoDoBloco(PV.itens.get("a"), folhaAtual.E)`);
  assert.match(h, /data-acao="ficha-bloco" data-v="h0900"[^>]*aria-pressed="true"/);
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "hoje" })`);
  assert.doesNotMatch(r(`campoDoBloco(PV.itens.get("a"), folhaAtual.E)`), /data-v="h0900"[^>]*aria-pressed="true"/);
  assert.equal(r("folhaAtual.E.bloco"), "h0900");  // trocar o dia nao tira a escolha
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" })`);
  assert.match(r(`campoDoBloco(PV.itens.get("a"), folhaAtual.E)`), /data-v="h0900"[^>]*aria-pressed="true"/);
});

/* ---------- consertos da revisao (09/12) ---------- */
const FUT = { hoje: "2026-12-11", dia: "2026-12-11", bloco: { dia: "2026-12-11", id: "h0900" } };
test("I1: hoje futuro acompanha o Fazer no dia: muda para o novo dia, ou some", async () => {
  const { r, campos } = carregar({ relogio: true });
  ABRE_COM_DIA(r, FUT);
  ficha(campos, { "e-hoje": "", "e-dia": "2026-12-15" });
  await r("salvarItem('a')");
  let it = gravado(r);
  assert.deepEqual([it.hoje, it.dia, it.bloco], ["2026-12-15", "2026-12-15", null]);
  ABRE_COM_DIA(r, FUT);
  ficha(campos, { "e-hoje": "", "e-dia": "" });
  r(`ACOES_DESTINO["ficha-bloco"]({ v: "" })`);
  campos["#e-dia"].value = "";
  await r("salvarItem('a')");
  it = gravado(r);
  assert.deepEqual([it.hoje, it.dia, it.bloco], [null, null, null]);
  assert.equal(r(`paraHoje().some(i => i.id === "a")`), false);
});

test("I2: marcar Fazer hoje com bloco de outro dia volta o Bloco para Hoje, sem bloco", async () => {
  const { r, campos } = carregar({ relogio: true });
  ABRE_COM_DIA(r);
  ficha(campos, { "e-hoje": "", "e-dia": "" });
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" }); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" });`);
  campos["#e-hoje"].checked = true;
  r(`mudouFazerHoje(true)`);
  assert.deepEqual([r("folhaAtual.E.bloco"), r("folhaAtual.E.blocoDia")], ["", "2026-12-10"]);
  assert.equal(campos["#e-dia"].value, "", "o dia que o bloco pos sai do campo");
  assert.match(r(`campoDoBloco(PV.itens.get("a"), folhaAtual.E)`), /data-v="hoje"[^>]*aria-pressed="true"/);
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.equal(it.hoje, "2026-12-10");
  assert.ok(!it.bloco && !it.dia);
  // tarefa que ja tinha bloco amanha
  ABRE_COM_DIA(r, FUT);
  ficha(campos, { "e-hoje": "", "e-dia": "2026-12-11" });
  campos["#e-hoje"].checked = true;
  r(`mudouFazerHoje(true)`);
  await r("salvarItem('a')");
  assert.deepEqual([gravado(r).hoje, gravado(r).bloco], ["2026-12-10", null]);
});

test("M1: salvar depois da meia-noite grava o bloco escolhido no dia em que a ficha abriu", async () => {
  const { r, campos } = carregar({ relogio: true });
  r(`__agora = new __Data(2026, 11, 10, 23, 58).getTime();`);
  ABRE_COM_DIA(r);
  ficha(campos, { "e-hoje": "", "e-dia": "" });
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" }); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" });`);
  r(`__agora = new __Data(2026, 11, 11, 0, 1).getTime();`);
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.deepEqual([it.bloco, it.hoje, it.dia], [{ dia: "2026-12-11", id: "h0900" }, "2026-12-11", "2026-12-11"]);
});

test("M2: mudar de ideia desfaz o dia que o bloco pos no campo", async () => {
  const { r, campos } = carregar({ relogio: true });
  for (const volta of [`ACOES_DESTINO["ficha-bloco-dia"]({ v: "hoje" }); ACOES_DESTINO["ficha-bloco"]({ v: "h1200" });`, `ACOES_DESTINO["ficha-bloco"]({ v: "" });`]) {
    ABRE_COM_DIA(r);
    ficha(campos, { "e-hoje": "", "e-dia": "" });
    r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" }); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" });`);
    assert.equal(campos["#e-dia"].value, "2026-12-11");
    r(volta);
    assert.equal(campos["#e-dia"].value, "");
    await r("salvarItem('a')");
    assert.ok(!gravado(r).dia, volta);
  }
});

test("M3: mexer em Fazer no dia a mao leva o Bloco para essa data (mesmo id) ou para Qualquer hora", async () => {
  const { r, campos } = carregar({ relogio: true });
  ABRE_COM_DIA(r);
  ficha(campos, { "e-hoje": "", "e-dia": "" });
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" }); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" });`);
  campos["#e-dia"].value = "2026-12-15"; r(`mudouFazerNoDia("2026-12-15")`);
  assert.deepEqual([r("folhaAtual.E.bloco"), r("folhaAtual.E.blocoEm"), r("folhaAtual.E.blocoDia")], ["h0900", "2026-12-15", "2026-12-15"]);
  await r("salvarItem('a')");
  assert.deepEqual([gravado(r).bloco, gravado(r).hoje, gravado(r).dia], [{ dia: "2026-12-15", id: "h0900" }, "2026-12-15", "2026-12-15"]);
  ABRE_COM_DIA(r);
  ficha(campos, { "e-hoje": "", "e-dia": "" });
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" }); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" });`);
  campos["#e-dia"].value = "2026-12-12"; r(`mudouFazerNoDia("2026-12-12")`);  // sabado: sem grade
  assert.equal(r("folhaAtual.E.bloco"), "");
  await r("salvarItem('a')");
  assert.ok(!gravado(r).bloco);
  assert.equal(gravado(r).dia, "2026-12-12");
});

test("M4: com horario preenchido, o bloco de outro dia nao grava hoje nem dia", async () => {
  const { r, campos } = carregar({ relogio: true });
  ABRE_COM_DIA(r);
  ficha(campos, { "e-hoje": "", "e-dia": "", "e-quando": "2026-12-15T15:00" });
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" }); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" });`);
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.equal(it.quando, "2026-12-15T15:00");
  assert.ok(!it.bloco && !it.hoje && !it.dia, JSON.stringify([it.bloco, it.hoje, it.dia]));
});

test("M5: voltar a passo limpa o bloco", () => {
  const { r } = carregar();
  assert.equal(r(`(() => { const x = { bloco: { dia: "2026-12-11", id: "h0900" }, hoje: "2026-12-11" }; voltarAPasso(x); return x.bloco; })()`), null);
});

test("M7: digitar a data redesenha so as pilulas, nao o campo de data", () => {
  const { r, el } = carregar({ relogio: true });
  ABRE_COM_DIA(r);
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "outro" })`);
  el("e-bloco").innerHTML = "SENTINELA";
  r(`escolherDiaDoBloco("2026-12-15", true)`);
  assert.equal(el("e-bloco").innerHTML, "SENTINELA");
  assert.match(el("e-bloco-blocos").innerHTML, /data-v="h0900"/);
  r(`escolherDiaDoBloco("0002-12-15", true)`);  // meio da digitacao: sem blocos, campo intacto
  assert.equal(el("e-bloco").innerHTML, "SENTINELA");
  assert.doesNotMatch(el("e-bloco-blocos").innerHTML, /data-v="h0900"/);
});

test("M8: buracos de teste: mesmo id em outro dia, bloco longe, dia gravado sem o campo, folha inteira redesenhada", async () => {
  const { r, campos, html } = carregar({ relogio: true });
  // dia gravado pelo salvar mesmo sem o campo #e-dia na tela
  ABRE_COM_DIA(r);
  ficha(campos, { "e-hoje": "" });
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" }); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" });`);
  await r("salvarItem('a')");
  assert.deepEqual([gravado(r).dia, gravado(r).hoje], ["2026-12-11", "2026-12-11"]);
  // o mesmo 09:00 muda de hoje para amanha, e de amanha para hoje
  ABRE_COM_DIA(r, { hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h0900" } });
  ficha(campos, { "e-hoje": "" }); campos["#e-hoje"].checked = true;
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" }); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" });`);
  await r("salvarItem('a')");
  assert.deepEqual(gravado(r).bloco, { dia: "2026-12-11", id: "h0900" });
  ABRE_COM_DIA(r, FUT);
  ficha(campos, { "e-hoje": "", "e-dia": "2026-12-11" });
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "hoje" }); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" });`);
  await r("salvarItem('a')");
  assert.deepEqual([gravado(r).bloco, gravado(r).hoje], [{ dia: "2026-12-10", id: "h0900" }, "2026-12-10"]);
  // bloco a varios dias: abre em Outro dia
  ABRE_COM_DIA(r, { hoje: "2026-12-15", bloco: { dia: "2026-12-15", id: "h1430" } });
  assert.match(html(), /data-v="outro"[^>]*aria-pressed="true"/);
  assert.match(html(), /id="e-bloco-dia"[^>]*value="2026-12-15"/);
  assert.match(html(), /data-v="h1430"[^>]*aria-pressed="true"/);
  // a folha inteira redesenhada guarda o estado
  ABRE_COM_DIA(r);
  r(`ACOES_DESTINO["ficha-bloco-dia"]({ v: "amanha" }); ACOES_DESTINO["ficha-bloco"]({ v: "h0900" }); redesenharFolha();`);
  const h = html();
  assert.doesNotMatch(h, /id="e-hoje" checked/);
  assert.match(h, /id="e-dia" value="2026-12-11"/);
  assert.match(h, /data-v="amanha"[^>]*aria-pressed="true"/);
  assert.match(h, /data-v="h0900"[^>]*aria-pressed="true"/);
});

test("ficha: horario marcado tira o bloco (o horario manda; um bloco velho nao volta quando ele sai)", async () => {
  const { r, campos } = carregar({ relogio: true });
  r(`PV.itens.set("a", ${tarefa({ hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h0900" } })}); abrirEdicao("a");`);
  ficha(campos, { "e-hoje": "", "e-quando": "2026-12-10T15:00" });
  campos["#e-hoje"].checked = true;
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.deepEqual([it.quando, it.bloco, it.hoje], ["2026-12-10T15:00", null, "2026-12-10"]);
  // o caso do revisor: 16:40, "Qualquer hora" apaga o horario e ela nao cai de novo no h0900
  r(`__agora = new __Data(2026, 11, 10, 16, 40).getTime(); Object.assign(PV.itens.get("a"), mudarDeBloco(PV.itens.get("a"), "qualquer", agora()))`);
  assert.equal(r(`blocoDoItem(PV.itens.get("a"), "2026-12-10")`), null);
  assert.equal(r("fimDeBlocoPendente(agora())"), null);
  // ja tinha os dois campos: salvar qualquer coisa solta o bloco velho
  r(`__agora = new __Data(2026, 11, 10, 12, 0).getTime(); PV.itens.set("b", ${tarefa({ id: "b", hoje: "2026-12-10", quando: "2026-12-10T15:00", bloco: { dia: "2026-12-10", id: "h0900" } })}); abrirEdicao("b");`);
  ficha(campos, { "e-hoje": "", "e-titulo": "Pagar boleto hoje", "e-quando": "2026-12-10T15:00" });
  campos["#e-hoje"].checked = true;
  await r("salvarItem('b')");
  assert.deepEqual([gravado(r).titulo, gravado(r).bloco], ["Pagar boleto hoje", null]);
  // sem horario o bloco fica
  r(`PV.itens.set("c", ${tarefa({ id: "c", hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h0900" } })}); abrirEdicao("c");`);
  ficha(campos, { "e-hoje": "", "e-titulo": "outro" });
  campos["#e-hoje"].checked = true;
  await r("salvarItem('c')");
  assert.deepEqual(gravado(r).bloco, { dia: "2026-12-10", id: "h0900" });
});

test("ficha com horario mostra o bloco do horario", () => {
  const { r, html } = carregar({ relogio: true });
  r(`PV.itens.set("a", ${tarefa({ quando: "2026-12-10T13:00" })}); abrirEdicao("a");`);
  assert.match(html(), /No bloco do horário: Escola e almoço/);
  assert.doesNotMatch(html(), /data-acao="ficha-bloco"/);
  r(`PV.itens.set("b", ${tarefa({ id: "b", quando: "2026-12-11T13:00" })}); abrirEdicao("b");`);
  assert.doesNotMatch(html(), /No bloco do horário|ficha-bloco/, "outro dia: nao pertence a bloco de hoje");
  r(`PV.itens.set("p", ${tarefa({ id: "p", lista: "passo", plano: "x" })}); abrirEdicao("p");`);
  assert.doesNotMatch(html(), /ficha-bloco/, "passo nao tem bloco");
});

test("tirar a estrela tira o bloco de hoje", () => {
  const { r } = carregar({ relogio: true });
  r(`PV.itens.set("a", ${tarefa({ hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h1200" } })}); alternarHoje("a");`);
  let it = gravado(r);
  assert.deepEqual([it.hoje, it.bloco], [null, null]);
  // um bloco de outro dia nao e tocado
  r(`PV.itens.set("b", ${tarefa({ id: "b", hoje: "2026-12-10", bloco: { dia: "2026-12-11", id: "h1200" } })}); alternarHoje("b");`);
  it = gravado(r);
  assert.deepEqual(it.bloco, { dia: "2026-12-11", id: "h1200" });
  // pondo a estrela nao mexe no bloco
  r(`PV.itens.set("c", ${tarefa({ id: "c" })}); alternarHoje("c");`);
  assert.equal("bloco" in gravado(r), false);
});

/* ---------- passos dentro da tarefa (pacote 3) ---------- */
test("passo novo grava na hora e nao volta ao salvar a ficha", async () => {
  const { r, campos, html } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a");`);
  assert.match(html(), /id="e-sub-novo"/);
  assert.match(html(), /data-acao="sub-add"[^>]*>\+ passo</);
  assert.match(html(), /data-ajuda="subtarefas"/);
  ficha(campos);
  campos["#e-sub-novo"] = { value: "  ligar pro banco " };
  r(`ACOES_SUBTAREFAS["sub-add"]({ id: "a" })`);
  let it = gravado(r);
  assert.deepEqual(it.subtarefas.map(s => [s.texto, s.feito]), [["ligar pro banco", null]]);
  // vazio nao grava
  r("__ch.length = 0; botoesMudaramEm = 0");
  campos["#e-sub-novo"] = { value: "   " };
  r(`ACOES_SUBTAREFAS["sub-add"]({ id: "a" })`);
  assert.equal(r(`__ch.filter(c => c[0] === "item").length`), 0);
  // outro aparelho acrescentou um passo; salvar a ficha nao desfaz nem reescreve os passos
  r(`PV.itens.get("a").subtarefas = PV.itens.get("a").subtarefas.concat([{ id: "z", texto: "de fora", feito: null }])`);
  ficha(campos, { "e-titulo": "Novo nome" });
  await r("salvarItem('a')");
  it = gravado(r);
  assert.equal(it.titulo, "Novo nome");
  assert.deepEqual(it.subtarefas.map(s => s.texto), ["ligar pro banco", "de fora"]);
});

test("marcar o ultimo conclui e mostra o brinde com desfazer", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa({ subtarefas: [{ id: "s1", texto: "um", feito: 5 }, { id: "s2", texto: "dois", feito: null }] })}); abrirEdicao("a");
     var __br = []; brinde = (t, f) => __br.push([t, f]);`);
  r(`ACOES_SUBTAREFAS["sub-marcar"]({ id: "a", sub: "s2", feito: "1" })`);
  const it = gravado(r);
  assert.ok(it.feitoEm > 0);
  assert.deepEqual(it.subtarefas.map(s => s.feito != null), [true, true]);
  assert.deepEqual(r(`__br.map(b => [b[0], typeof b[1]])`), [["Todos os passos feitos — tarefa concluída", "function"]]);
  // marcar um que nao e o ultimo nao conclui nem avisa
  r(`__br.length = 0; botoesMudaramEm = 0; PV.itens.set("b", ${tarefa({ id: "b", subtarefas: [{ id: "s1", texto: "um", feito: null }, { id: "s2", texto: "dois", feito: null }] })});
     ACOES_SUBTAREFAS["sub-marcar"]({ id: "b", sub: "s1", feito: "1" })`);
  assert.equal(gravado(r).feitoEm, null);
  assert.equal(r("__br.length"), 0);
});

test("desfazer reabre e desmarca so aquele passo", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa({ subtarefas: [{ id: "s1", texto: "um", feito: 5 }, { id: "s2", texto: "dois", feito: null }] })}); abrirEdicao("a");
     var __br = []; brinde = (t, f) => __br.push([t, f]);
     ACOES_SUBTAREFAS["sub-marcar"]({ id: "a", sub: "s2", feito: "1" });`);
  r(`PV.itens.get("a").titulo = "mudou em outro aparelho"; __br[0][1]()`);
  const it = gravado(r);
  assert.equal(it.feitoEm, null);
  assert.equal(it.titulo, "mudou em outro aparelho");
  assert.deepEqual(it.subtarefas.map(s => s.feito != null), [true, false]);
});

test("tirar um passo grava sem os outros mudarem", () => {
  const { r } = carregar();
  r(`PV.itens.set("a", ${tarefa({ subtarefas: [{ id: "s1", texto: "um", feito: null }, { id: "s2", texto: "dois", feito: null }] })}); abrirEdicao("a");`);
  r(`ACOES_SUBTAREFAS["sub-tirar"]({ id: "a", sub: "s1" })`);
  assert.deepEqual(gravado(r).subtarefas.map(s => s.id), ["s2"]);
});

test("etiqueta 2/5", () => {
  const { r } = carregar();
  const subs = [1, 2, 3, 4, 5].map(n => ({ id: "s" + n, texto: "p" + n, feito: n <= 2 ? 9 : null }));
  assert.match(r(`etiquetas(${tarefa({ subtarefas: subs })})`), /<span class="etq">2\/5<\/span>/);
  assert.doesNotMatch(r(`etiquetas(${tarefa()})`), /\d\/\d/);
});

test("texto do passo passa por esc", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa({ subtarefas: [{ id: "s1", texto: "<img src=x onerror=1>", feito: null }] })}); abrirEdicao("a");`);
  assert.doesNotMatch(html(), /<img src=x/);
  assert.match(html(), /&lt;img src=x onerror=1&gt;/);
});

const nota = (mais = {}) => tarefa(Object.assign({ lista: "referencia", contexto: "pc", minutos: 10, quem: "Ana", rota: "saude", sub: "s1" }, mais));

test("ficha da anotacao mostra so titulo, detalhes, fotos, lista e pasta", () => {
  const { r, html } = carregar();
  r(`PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "s1", nome: "Exames" }] } };
     PV.itens.set("a", ${nota()}); abrirEdicao("a");`);
  const h = html();
  for (const t of ["Detalhes", "Rota", "Subcategoria", "Virar tarefa", "Anotação: não toca", 'data-ajuda="anotacao"', 'value="referencia" selected>Anotações<'])
    assert.ok(h.includes(t), t);
  for (const t of ["e-ctx", "e-hoje", "e-sapo", "e-bloco", "e-subs", "Milhas", "e-prazo", "e-min", "e-quem", "e-dia", "e-quando", "e-plano", "Concluir", "Virar plano de voo"])
    assert.ok(!h.includes(t), t);
});

test("o campo de notas se chama Detalhes em toda ficha", () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${tarefa()}); abrirEdicao("a");`);
  assert.ok(html().includes("Detalhes"));
  assert.doesNotMatch(html(), /rotulo">Anotações<\/span><textarea id="e-nota"/);
});

test("salvar a anotacao nao grava contexto, minutos nem quem que nao estavam na tela", async () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${nota()}); abrirEdicao("a");`);
  for (const k of Object.keys(campos)) delete campos[k];
  Object.assign(campos, { "#e-titulo": { value: "Novo", checked: false }, "#e-nota": { value: "texto", checked: false }, "#e-lista": { value: "referencia", checked: false } });
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.deepEqual([it.titulo, it.nota, it.contexto, it.minutos, it.quem], ["Novo", "texto", "pc", 10, "Ana"]);
});

test("mudar a lista para Anotacoes limpa as datas e o plano ao salvar", async () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${tarefa({ hoje: "2026-12-10", quando: "2026-12-10T09:00", plano: "px" })}); abrirEdicao("a");`);
  ficha(campos, { "e-lista": "referencia", "e-quando": "2026-12-10T09:00", "e-plano": "px" });
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.equal(it.lista, "referencia");
  assert.ok(!it.hoje && !it.quando && !it.dia && !it.prazo && !it.plano && !it.escala && !it.sapo && !it.bloco);
});

test("Virar tarefa leva para Proximas acoes, mantem rota e subcategoria e abre a ficha de tarefa", async () => {
  const { r, html } = carregar();
  r(`PV.itens.set("a", ${nota()}); abrirEdicao("a");`);
  r(`document.querySelector = s => ({ "#e-titulo": { value: "Titulo digitado" }, "#e-nota": { value: "" }, "#e-lista": { value: "referencia" } })[s.replace("#folha ", "")] || null;`);
  r("botoesMudaramEm = 0");
  await r(`ACOES_ANOTACOES["anot-virar-tarefa"]({ id: "a" })`);
  const it = r(`PV.itens.get("a")`);
  assert.deepEqual([it.lista, it.rota, it.sub, it.titulo], ["proximas", "saude", "s1", "Titulo digitado"]);
  assert.ok(html().includes('id="e-quando"'));
  assert.equal(r(`__ch.filter(c => c[0] === "brinde").pop()[1]`), "Virou tarefa em Próximas ações.");
  const n = r(`__ch.length`);
  await r(`ACOES_ANOTACOES["anot-virar-tarefa"]({ id: "a" })`);  // toque repetido
  assert.equal(r(`__ch.length`), n);
});

test("na ficha da anotacao, escolher a rota redesenha so a pasta: sem milhas nem prazo", () => {
  const { r, el } = carregar();
  r(`PV.itens.set("a", ${nota({ rota: "", sub: "" })}); abrirEdicao("a");`);
  r(`ACOES_DESTINO["dest-rota"]({ p: "e", v: "saude" })`);
  const h = el("e-destino").innerHTML;
  assert.ok(h.includes("Rota") && h.includes("Subcategoria"));
  assert.ok(!h.includes("Milhas") && !h.includes("e-prazo"));
});

test("trocar a lista de Anotacoes para Proximas acoes na ficha salva a lista e mantem a pasta", async () => {
  const { r, campos } = carregar();
  r(`PV.itens.set("a", ${nota()}); abrirEdicao("a");`);
  for (const k of Object.keys(campos)) delete campos[k];
  Object.assign(campos, { "#e-titulo": { value: "Pagar boleto" }, "#e-nota": { value: "" }, "#e-lista": { value: "proximas" } });
  await r("salvarItem('a')");
  const it = gravado(r);
  assert.deepEqual([it.lista, it.rota, it.sub], ["proximas", "saude", "s1"]);
});

/* 09/12/2026: "Fazer hoje" marcado e "Fazer no dia" amanha ao mesmo tempo deixavam a tarefa no Hoje de hoje. */
test("digitar um dia futuro em Fazer no dia desmarca Fazer hoje e leva o bloco de hoje para esse dia", async () => {
  const { r, campos } = carregar({ relogio: true });
  ABRE_COM_DIA(r, { hoje: "2026-12-10", bloco: { dia: "2026-12-10", id: "h0900" } });
  ficha(campos, { "e-hoje": "", "e-dia": "" });
  campos["#e-hoje"].checked = true;
  campos["#e-dia"].value = "2026-12-11"; r(`mudouFazerNoDia("2026-12-11")`);
  assert.equal(campos["#e-hoje"].checked, false);
  await r("salvarItem('a')");
  assert.deepEqual([gravado(r).hoje, gravado(r).dia, gravado(r).bloco], ["2026-12-11", "2026-12-11", { dia: "2026-12-11", id: "h0900" }]);
  /* sem bloco: so o dia; a estrela de hoje sai */
  ABRE_COM_DIA(r, { hoje: "2026-12-10" });
  ficha(campos, { "e-hoje": "", "e-dia": "" });
  campos["#e-hoje"].checked = true;
  campos["#e-dia"].value = "2026-12-11"; r(`mudouFazerNoDia("2026-12-11")`);
  await r("salvarItem('a')");
  assert.deepEqual([gravado(r).hoje, gravado(r).dia], [null, "2026-12-11"]);
});
