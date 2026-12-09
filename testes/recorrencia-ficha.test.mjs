// Acoes que se repetem na ficha (src/folhas.js): o campo Repetir, a pergunta ao mudar uma ocorrencia e a etiqueta.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const J = v => JSON.stringify(v);
const MES = d => ({ tipo: "mes", diaDoMes: d });
const SEG_QUA = { tipo: "semana", dias: [1, 3] };
const serie = (mais = {}) => Object.assign({ regra: { tipo: "dia" }, modelo: { titulo: "Pagar boleto", lista: "proximas" }, datas: { lembrete: null, prazo: null, dia: null },
  inicio: "2026-12-01", ate: null, geradaAte: "2026-12-01" }, mais);

/* ---------- a ficha: Repetir ---------- */
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: "Pagar boleto", lista: "proximas", plano: null, escala: null }, mais);
/* o que a ficha mostra: os campos como estavam ao abrir, mais o que o teste mudou */
function naFicha(m, it, mudou = {}) {
  const p = String(it.prazo || "");
  m.preencher(Object.assign({ "e-titulo": it.titulo, "e-nota": it.nota || "", "e-lista": it.lista, "e-min": it.minutos ? String(it.minutos) : "", "e-quem": it.quem || "",
    "e-dia": it.dia || "", "e-quando": it.quando || "", "e-prazo": p.slice(0, 10), "e-prazo-hora": p.slice(11, 16), "e-plano": "", "e-escala": "", "e-hoje": false, "e-sapo": false }, mudou));
}
const repetir = (m, v) => { m.semTrava(); m.r(`ACOES_RECORRENCIA["ficha-repetir"](${J({ v })})`); };
const diaDaSemanaNaFicha = (m, v) => m.r(`ACOES_RECORRENCIA["ficha-repetir-dia"](${J({ v: String(v) })})`);
const gravados = m => m.r('__gravou.filter(g => g[0] === "item").map(g => g[1])');
/* uma serie todo dia 10 com tres ocorrencias abertas: 10/11, 10/12 e 10/01 */
const S1 = () => serie({ regra: MES(10), modelo: { titulo: "Pagar boleto", nota: "", lista: "proximas", milhas: 250 }, datas: { lembrete: null, prazo: { dias: 0, hora: "" }, dia: null },
  inicio: "2026-11-10", geradaAte: "2027-01-10" });
const OCORRENCIAS = () => ["2026-11-10", "2026-12-10", "2027-01-10"].map(d => tarefa(`r-s1-${d.replace(/-/g, "")}`, { prazo: d, milhas: 250, serie: { id: "s1", data: d } }));
function comSerie() {
  const m = carregar({ agoraEm: AGORA, itens: OCORRENCIAS() });
  m.r(`PV.cfg = { "serie.s1": ${J(S1())} }`);
  return m;
}

test("ficha: Repetir aparece em Proximas e Aguardando, com o ?, e nunca em passo, anotacao ou entrada", () => {
  const m = carregar({ agoraEm: AGORA, itens: [tarefa("a"), tarefa("b", { lista: "aguardando" }), tarefa("c", { lista: "entrada" }), tarefa("d", { lista: "referencia" }),
    { id: "e", lista: "passo" }, tarefa("f", { lista: "umdia" })] });
  for (const id of ["a", "b"]) {
    m.r(`abrirEdicao("${id}")`);
    const h = m.html();
    assert.match(h, /id="e-repetir"/, id);
    assert.match(h, /Repetir <button type="button" class="ajuda" data-ajuda="repetir"/);
    for (const t of ["Não", "Todo dia", "Toda semana", "Todo mês"]) assert.ok(h.includes(`>${t}</button>`), t);
    assert.match(h, /data-acao="ficha-repetir" data-v="" aria-pressed="true">Não</);
  }
  for (const id of ["c", "d", "e", "f"]) { m.r(`abrirEdicao("${id}")`); assert.doesNotMatch(m.html(), /id="e-repetir"/, id); }
  assert.ok(m.r("AJUDA.repetir[1].length > 60") && m.r("AJUDA.repetiraviso[1].length > 20"), "o ? do Repetir e o da sequencia de avisos");
});

test("Todo mes, dia 10, numa tarefa com prazo em 10/12: cria a serie, a tarefa vira a de 10/12 e nasce a de 10/01", async () => {
  const m = carregar({ agoraEm: AGORA, itens: [tarefa("a", { prazo: "2026-12-10", nota: "codigo de barras", minutos: 10, rota: "saude" })] });
  m.r('abrirEdicao("a")');
  repetir(m, "mes");
  const campo = m.el("e-repetir").innerHTML;
  assert.match(campo, /data-v="mes" aria-pressed="true">Todo mês</);
  assert.match(campo, /No dia/);
  assert.match(campo, /id="e-rep-dia"[^>]*value="10"/, "comeca no dia da ancora");
  naFicha(m, m.it("a"), { "e-rep-dia": "10" });
  assert.equal(await m.r('salvarItem("a")'), true);
  const a = m.it("a"), sid = a.serie.id;
  assert.deepEqual(a.serie, { id: sid, data: "2026-12-10" });
  const s = m.r(`PV.cfg["serie.${sid}"]`);
  assert.deepEqual([s.regra, s.inicio, s.ate, s.geradaAte], [MES(10), "2026-12-10", null, "2026-12-10"]);
  assert.equal(m.r(`PV.cfg["gerada.${sid}"]`), "2027-01-10");
  assert.deepEqual(s.datas, { lembrete: null, prazo: { dias: 0, hora: "" }, dia: null });
  assert.deepEqual([s.modelo.titulo, s.modelo.nota, s.modelo.lista, s.modelo.minutos, s.modelo.rota], ["Pagar boleto", "codigo de barras", "proximas", 10, "saude"]);
  const jan = m.it(`r-${sid}-20270110`);
  assert.deepEqual([jan.titulo, jan.lista, jan.prazo, jan.nota, jan.minutos, jan.serie], ["Pagar boleto", "proximas", "2027-01-10", "codigo de barras", 10, { id: sid, data: "2027-01-10" }]);
  assert.equal(m.r("[...PV.itens.keys()].length"), 2);
});

test("a data que cai na regra vira a da ocorrencia: lembrete 2 dias antes e prazo no dia 10", async () => {
  const m = carregar({ agoraEm: AGORA, itens: [tarefa("a", { quando: "2026-12-08T09:00", prazo: "2026-12-10" })] });
  m.r('abrirEdicao("a")');
  repetir(m, "mes");
  assert.match(m.el("e-repetir").innerHTML, /value="8"/, "a ancora e o lembrete");
  naFicha(m, m.it("a"), { "e-rep-dia": "10" });
  await m.r('salvarItem("a")');
  const sid = m.it("a").serie.id;
  assert.equal(m.it("a").serie.data, "2026-12-10");
  assert.deepEqual(m.r(`PV.cfg["serie.${sid}"].datas`), { lembrete: { dias: -2, hora: "09:00" }, prazo: { dias: 0, hora: "" }, dia: null });
  assert.deepEqual([m.it(`r-${sid}-20270110`).quando, m.it(`r-${sid}-20270110`).prazo], ["2027-01-08T09:00", "2027-01-10"]);
});

test("Toda semana pede pelo menos um dia; comeca no dia da semana da ancora", async () => {
  const m = carregar({ agoraEm: AGORA, itens: [tarefa("a", { dia: "2026-12-08" })] });
  m.r('abrirEdicao("a")');
  repetir(m, "semana");
  const campo = m.el("e-repetir").innerHTML;
  for (const d of ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]) assert.ok(campo.includes(`>${d}</button>`), d);
  assert.match(campo, /data-acao="ficha-repetir-dia" data-v="2" aria-pressed="true">Ter</);
  diaDaSemanaNaFicha(m, 2);  // tira a terca: nenhum dia
  naFicha(m, m.it("a"));
  m.r("__gravou.length = 0; __brindes.length = 0");
  assert.equal(await m.r('salvarItem("a")'), false);
  assert.deepEqual([m.r("__brindes"), gravados(m)], [["Escolha pelo menos um dia da semana."], []]);
  diaDaSemanaNaFicha(m, 1); diaDaSemanaNaFicha(m, 3);
  assert.equal(await m.r('salvarItem("a")'), true);
  const a = m.it("a"), s = m.r(`PV.cfg["serie.${a.serie.id}"]`);
  assert.deepEqual(s.regra, SEG_QUA);
  // a terca 08/12 nao e seg nem qua: a tarefa fica como a de quarta 09/12, e a proxima e a segunda 14/12
  assert.equal(a.serie.data, "2026-12-09");
  assert.equal(m.it(`r-${a.serie.id}-20261214`).dia, "2026-12-14");
  assert.equal(m.r("[...PV.itens.keys()].length"), 2);
});

test("na ficha de uma ocorrencia: mudar a regra encerra a velha, manda as abertas depois desta para o lixo e cria a nova", async () => {
  const m = comSerie();
  m.r('abrirEdicao("r-s1-20261210")');
  assert.match(m.html(), /data-v="mes" aria-pressed="true">Todo mês</);
  assert.match(m.html(), /id="e-rep-dia"[^>]*value="10"/);
  repetir(m, "semana");  // 10/12/2026 e uma quinta: comeca na quinta
  assert.match(m.el("e-repetir").innerHTML, /data-v="4" aria-pressed="true">Qui</);
  naFicha(m, m.it("r-s1-20261210"));
  assert.equal(await m.r('salvarItem("r-s1-20261210")'), true);
  const velha = m.r('PV.cfg["serie.s1"]');
  assert.equal(velha.ate, "2026-12-10");
  assert.equal(gravados(m).find(i => i.id === "r-s1-20270110").lista, "lixo");
  assert.ok(!m.r('PV.itens.has("r-s1-20270110")'));
  assert.equal(m.it("r-s1-20261110").lista, "proximas", "a de antes fica");
  const it = m.it("r-s1-20261210"), nova = m.r(`PV.cfg["serie.${it.serie.id}"]`);
  assert.notEqual(it.serie.id, "s1");
  assert.deepEqual([it.serie.data, nova.inicio, nova.ate, nova.regra], ["2026-12-10", "2026-12-10", null, { tipo: "semana", dias: [4] }]);
  assert.deepEqual([nova.modelo, nova.datas], [S1().modelo, S1().datas], "herda o modelo e as datas da velha");
  assert.equal(m.it(`r-${it.serie.id}-20261217`).prazo, "2026-12-17");
});

test("a ocorrencia adiada: mudar a regra usa o dia planejado (serie.data), nunca a data do adiamento", async () => {
  const its = OCORRENCIAS(); its[1].prazo = "2026-12-15";  // a de 10/12 foi adiada para 15/12
  const m = carregar({ agoraEm: AGORA, itens: its });
  m.r(`PV.cfg = { "serie.s1": ${J(S1())} }`);
  m.r('abrirEdicao("r-s1-20261210")');
  repetir(m, "dia");
  naFicha(m, m.it("r-s1-20261210"));
  await m.r('salvarItem("r-s1-20261210")');
  const it = m.it("r-s1-20261210");
  assert.deepEqual([m.r('PV.cfg["serie.s1"].ate'), it.serie.data, it.prazo], ["2026-12-10", "2026-12-10", "2026-12-15"]);
  assert.deepEqual(m.r(`PV.cfg["serie.${it.serie.id}"].datas`), S1().datas);
  assert.equal(m.it(`r-${it.serie.id}-20261211`).prazo, "2026-12-11");
});

test("Nao numa ocorrencia: a serie acaba nesta, as abertas depois dela vao para o lixo e esta vira tarefa comum", async () => {
  const m = comSerie();
  m.r('abrirEdicao("r-s1-20261210")');
  repetir(m, "");
  naFicha(m, m.it("r-s1-20261210"));
  assert.equal(await m.r('salvarItem("r-s1-20261210")'), true);
  assert.equal(m.r('PV.cfg["serie.s1"].ate'), "2026-12-10");
  assert.ok(!m.r('PV.itens.has("r-s1-20270110")'));
  assert.equal(gravados(m).find(i => i.id === "r-s1-20270110").lista, "lixo");
  assert.equal(m.it("r-s1-20261210").serie, undefined);
  assert.equal(m.it("r-s1-20261110").lista, "proximas");
  assert.equal(m.r(`gerarOcorrencias(${new Date(2027, 2, 1, 12).getTime()})`), 0, "nada mais nasce");
});

test("mudar o titulo pergunta; Esta e as proximas atualiza o modelo e as abertas depois desta, Só esta nao", async () => {
  const m = comSerie();
  const novo = m.r('PV.itens.get("r-s1-20270110")'); novo.feitoEm = null;
  m.r('abrirEdicao("r-s1-20261210")');
  naFicha(m, m.it("r-s1-20261210"), { "e-titulo": "Pagar boleto da luz" });
  m.r("__gravou.length = 0");
  assert.equal(await m.r('salvarItem("r-s1-20261210")'), false);
  assert.deepEqual(gravados(m), [], "nada gravado antes da resposta");
  const p = m.el("e-serie-pergunta");
  assert.equal(p.hidden, false);
  assert.match(p.innerHTML, /Mudar só esta ou esta e as próximas\?/);
  assert.match(p.innerHTML, /data-acao="serie-salvar" data-id="r-s1-20261210" data-v="esta">[\s\S]*Só esta/);
  assert.match(p.innerHTML, /data-v="proximas">[\s\S]*Esta e as próximas/);
  // Só esta
  m.semTrava(); m.r('ACOES_RECORRENCIA["serie-salvar"]({ id: "r-s1-20261210", v: "esta" })');
  await new Promise(r => setTimeout(r, 0));
  assert.equal(m.it("r-s1-20261210").titulo, "Pagar boleto da luz");
  assert.deepEqual([m.it("r-s1-20270110").titulo, m.r('PV.cfg["serie.s1"].modelo.titulo')], ["Pagar boleto", "Pagar boleto"]);
  // Esta e as proximas: o titulo e a rota
  m.r('abrirEdicao("r-s1-20261210"); ACOES_DESTINO["dest-rota"]({ p: "e", v: "saude" })');
  naFicha(m, m.it("r-s1-20261210"), { "e-titulo": "Pagar a conta de luz" });
  assert.equal(await m.r('salvarItem("r-s1-20261210")'), false);
  m.semTrava(); m.r('ACOES_RECORRENCIA["serie-salvar"]({ id: "r-s1-20261210", v: "proximas" })');
  await new Promise(r => setTimeout(r, 0));
  const modelo = m.r('PV.cfg["serie.s1"].modelo');
  assert.deepEqual([modelo.titulo, modelo.rota, modelo.milhas], ["Pagar a conta de luz", "saude", 250]);
  assert.deepEqual([m.it("r-s1-20261210").titulo, m.it("r-s1-20270110").titulo, m.it("r-s1-20270110").rota], ["Pagar a conta de luz", "Pagar a conta de luz", "saude"]);
  assert.deepEqual([m.it("r-s1-20261110").titulo, m.it("r-s1-20261110").rota], ["Pagar boleto", undefined], "a de antes fica");
  assert.equal(m.it("r-s1-20270110").prazo, "2027-01-10", "as datas das outras nao mudam");
});

test("mudar so a data, a lista ou o alarme de uma ocorrencia nao pergunta e vale so para ela", async () => {
  const m = comSerie();
  m.r('abrirEdicao("r-s1-20261210")');
  naFicha(m, m.it("r-s1-20261210"), { "e-prazo": "2026-12-12", "e-dia": "2026-12-11", "e-lista": "aguardando" });
  assert.equal(await m.r('salvarItem("r-s1-20261210")'), true);
  const it = m.it("r-s1-20261210");
  assert.deepEqual([it.prazo, it.dia, it.lista, it.serie], ["2026-12-12", "2026-12-11", "aguardando", { id: "s1", data: "2026-12-10" }]);
  assert.deepEqual(m.r('PV.cfg["serie.s1"]'), S1());
  assert.equal(m.it("r-s1-20270110").prazo, "2027-01-10");
});

test("a etiqueta de toda ocorrencia aberta tem o texto da regra", () => {
  const m = comSerie();
  assert.ok(m.r('etiquetas(PV.itens.get("r-s1-20261210"))').includes('<span class="etq">↻ todo dia 10</span>'));
  m.r('PV.cfg["serie.s1"] = Object.assign({}, PV.cfg["serie.s1"], { regra: { tipo: "semana", dias: [1, 3] } })');
  assert.ok(m.r('etiquetas(PV.itens.get("r-s1-20261210"))').includes(">↻ seg · qua<"));
  m.r('PV.cfg["serie.s1"].regra = { tipo: "dia" }');
  assert.ok(m.r('etiquetas(PV.itens.get("r-s1-20261210"))').includes(">↻ todo dia<"));
  m.r('PV.itens.get("r-s1-20261210").feitoEm = 5');
  assert.ok(!m.r('etiquetas(PV.itens.get("r-s1-20261210"))').includes("↻"), "concluida: sem etiqueta");
  m.r('PV.cfg["serie.s1"] = null');
  assert.ok(!m.r('etiquetas(PV.itens.get("r-s1-20261110"))').includes("↻"), "serie apagada: sem etiqueta");
});

/* ---------- consertos da revisao ---------- */
test("ligar a repetição numa tarefa antiga comeca de hoje: nada de copias atrasadas", async () => {
  const m = carregar({ agoraEm: AGORA, itens: [tarefa("a", { dia: "2026-09-01" })] });
  m.r('abrirEdicao("a")');
  repetir(m, "dia");
  naFicha(m, m.it("a"));
  await m.r('salvarItem("a")');
  const sid = m.it("a").serie.id, s = m.r(`PV.cfg["serie.${sid}"]`);
  assert.deepEqual([m.it("a").serie.data, s.inicio, s.geradaAte], ["2026-09-01", "2026-09-01", "2026-12-09"]);
  assert.deepEqual(m.r("[...PV.itens.keys()].sort()"), ["a", `r-${sid}-20261210`, `r-${sid}-20261211`], "so a de hoje e a de amanha");
});

test("mudar a regra numa ocorrencia atrasada para Todo dia: so a de hoje e a de amanha nascem", async () => {
  const m = comSerie();
  m.r('abrirEdicao("r-s1-20261110")');
  repetir(m, "dia");
  naFicha(m, m.it("r-s1-20261110"));
  await m.r('salvarItem("r-s1-20261110")');
  const sid = m.it("r-s1-20261110").serie.id;
  assert.deepEqual(m.r("[...PV.itens.keys()].sort()"), ["r-s1-20261110", `r-${sid}-20261210`, `r-${sid}-20261211`].sort());
  assert.equal(m.r(`PV.cfg["serie.${sid}"].geradaAte`), "2026-12-09");
});

test("tarefa sem nenhuma data que passa a se repetir ganha o dia da primeira ocorrencia", async () => {
  const m = carregar({ agoraEm: new Date(2026, 11, 9, 12, 0).getTime(), itens: [tarefa("a")] });
  m.r('abrirEdicao("a")');
  repetir(m, "mes");
  naFicha(m, m.it("a"), { "e-rep-dia": "10" });
  await m.r('salvarItem("a")');
  const a = m.it("a");
  assert.deepEqual([a.serie.data, a.dia], ["2026-12-10", "2026-12-10"]);
  assert.deepEqual(m.r(`PV.cfg["serie.${a.serie.id}"].datas`), { lembrete: null, prazo: null, dia: null });
  assert.equal(m.r("PV.itens.size"), 1, "a proxima e ela mesma");
  m.r(`gerarOcorrencias(${AGORA})`);  // no dia 10 nasce a de janeiro, tambem com o dia
  assert.equal(m.it(`r-${a.serie.id}-20270110`).dia, "2027-01-10");
});

test("criar a repetição na ficha gera so a serie nova, nunca as outras (o cache pode trazer uma serie velha)", async () => {
  const m = carregar({ agoraEm: AGORA, itens: [tarefa("a", { prazo: "2026-12-10" })] });
  m.r(`PV.cfg = { "serie.s1": ${J(serie({ modelo: { titulo: "Velha", lista: "proximas" }, geradaAte: "2026-12-05" }))} }`);
  m.r("Banco.nuvem = true; PV.leuEm = 0");  // abriu sem rede, so com o que estava guardado
  m.r('abrirEdicao("a")');
  repetir(m, "mes");
  naFicha(m, m.it("a"), { "e-rep-dia": "10" });
  m.r("__cfg.length = 0");
  await m.r('salvarItem("a")');
  const sid = m.it("a").serie.id;
  assert.deepEqual(m.r("[...PV.itens.keys()].sort()"), ["a", `r-${sid}-20270110`]);
  assert.ok(!m.r('__cfg.some(c => "serie.s1" in c || "gerada.s1" in c)'), "a serie velha nao e tocada");
});

test("anotacao ou passo que veio de uma ocorrencia age como item comum: sem etiqueta e sem pergunta", async () => {
  const m = comSerie();
  m.r('var a = PV.itens.get("r-s1-20261210"); paraAnotacao(a); var p = PV.itens.get("r-s1-20261110"); p.lista = "passo"; p.plano = "p"');
  for (const id of ["r-s1-20261210", "r-s1-20261110"]) assert.ok(!m.r(`etiquetas(PV.itens.get("${id}"))`).includes("↻"), id);
  m.r('abrirEdicao("r-s1-20261210")');
  m.preencher({ "e-titulo": "Pagar a luz", "e-nota": "", "e-lista": "referencia" });
  assert.equal(await m.r('salvarItem("r-s1-20261210")'), true, "salva sem perguntar");
  assert.equal(m.r('PV.cfg["serie.s1"].modelo.titulo'), "Pagar boleto");
  // Virar tarefa: vai para Proximas
  m.r('abrirEdicao("r-s1-20261210")');
  m.preencher({ "e-titulo": "Pagar a conta de luz", "e-nota": "", "e-lista": "referencia" });
  m.semTrava();
  await m.r('ACOES_ANOTACOES["anot-virar-tarefa"]({ id: "r-s1-20261210" })');
  assert.deepEqual([m.it("r-s1-20261210").lista, m.it("r-s1-20261210").titulo], ["proximas", "Pagar a conta de luz"]);
  assert.equal(m.r('PV.cfg["serie.s1"].modelo.titulo'), "Pagar boleto");
});

test("a resposta a pergunta nao perde a lista que quem salvou pediu", async () => {
  const m = comSerie();
  m.r('abrirEdicao("r-s1-20261210")');
  naFicha(m, m.it("r-s1-20261210"), { "e-titulo": "Pagar a luz" });
  assert.equal(await m.r('salvarItem("r-s1-20261210", { lista: "aguardando" })'), false);
  m.semTrava(); m.r('ACOES_RECORRENCIA["serie-salvar"]({ id: "r-s1-20261210", v: "esta" })');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual([m.it("r-s1-20261210").lista, m.it("r-s1-20261210").titulo], ["aguardando", "Pagar a luz"]);
});

test("sem etiqueta na ocorrencia em que a serie acabou", () => {
  const m = comSerie();
  m.r('PV.cfg["serie.s1"] = Object.assign({}, PV.cfg["serie.s1"], { ate: "2026-12-10" })');
  assert.ok(!m.r('etiquetas(PV.itens.get("r-s1-20261210"))').includes("↻"), "acabou nesta");
  assert.ok(m.r('etiquetas(PV.itens.get("r-s1-20261110"))').includes("↻ todo dia 10"), "a de antes continua mostrando");
});

test("sem etiqueta na ocorrencia anterior quando nenhuma outra vem depois dela", () => {
  const m = comSerie();
  /* "Esta e as proximas" na de 10/12: ate = 09/12, a de 10/11 fica sendo a ultima da serie */
  m.r('PV.cfg["serie.s1"] = Object.assign({}, PV.cfg["serie.s1"], { ate: "2026-12-09" })');
  assert.ok(!m.r('etiquetas(PV.itens.get("r-s1-20261110"))').includes("↻"), "a serie acabou depois dela");
});
