// O Financeiro no celular, do lado da pagina: os alarmes dos pagamentos, o "Paguei" da notificacao, o link e a hora.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";
import * as F from "./apoio-financeiro.mjs";

const J = JSON.stringify;
const novo = (mais = {}) => carregar(Object.assign({ cfg: F.CFG, pagamentos: F.PAGAMENTOS, agoraEm: F.AGORA }, mais));
const pg = (t, id) => t.r(`PV.pagamentos.get(${J(id)})`);
const gravou = (t, tipo) => t.r("__gravou").filter(g => g[0] === tipo);
const ALARME = { item: "pag:p2:2027-01-08", quando: "2027-01-08T09:00", pagamento: "p2", vencimento: "2027-01-08", alarme: "lembrete" };
const resposta = (mais = {}) => Object.assign({ item: "pag:p2:2027-01-08", quando: "2027-01-08T09:00", resposta: "feito", aplicar: false, em: F.AGORA }, mais);
const responder = (t, r) => t.r(`PV.respostas.set(chaveDoLembrete(${J(r)}), ${J(r)})`);
const aplicar = t => t.r("aplicarPagosDoCelular(agora())");
const planejar = (t, itens = []) => t.r(`planejarLembretes(${J(itens)}, agora(), PV.tipos, PV.respostas, PV.pagamentos.values(), horaDosPagamentos()).lembretes`);
const comAndroid = t => t.r(`var __ag = [], __parou = []; Nativo.respostasLidas = true; Nativo.ultimo = "";
  Nativo.P = { agendar: o => (__ag.push(o), Promise.resolve()), timer: () => Promise.resolve(), parar: o => (__parou.push(o.chaves), Promise.resolve()),
    tocando: async () => ({ avisos: [${J(ALARME)}] }) };`);

test("planejarLembretes junta os pagamentos e corta em 200", () => {
  const t = novo();
  const itens = Array.from({ length: 199 }, (_, k) => ({ id: "i" + k, titulo: "t", lista: "proximas",
    quando: `2027-01-10T${String(10 + Math.floor(k / 60)).padStart(2, "0")}:${String(k % 60).padStart(2, "0")}` }));
  const ids = planejar(t, itens).map(l => l.id);
  assert.equal(ids.length, 200);
  assert.deepEqual(ids.slice(0, 4), ["pag:p2:2027-01-08", "pag:p3:2027-01-08", "pag:e1:2027-01-08", "i0"]);
  assert.equal(ids.at(-1), "i196");
});

test("pagamento de financeiro que foi para o Lixo, ou que não existe, não toca", () => {
  const t = novo({ cfg: Object.assign({}, F.CFG, { "fin.empresa": Object.assign({ lixoEm: 1 }, F.CFG["fin.empresa"]) }),
    pagamentos: F.PAGAMENTOS.concat(Object.assign({}, F.PAGAMENTOS[3], { id: "orfao", financeiro: "sumiu" })) });
  const ids = planejar(t).map(l => l.pagamento);
  assert.deepEqual(ids, ["p2", "p3", "p5", "p4", "p6"]);
});

test("enviarAoAndroid manda os pagamentos com a hora do cfg", () => {
  const t = novo({ cfg: Object.assign({ financeiroHora: "07:30" }, F.CFG) });
  comAndroid(t);
  t.r("Nativo.P.tocando = null; enviarAoAndroid()");
  const l = t.r("__ag")[0].lembretes;
  assert.equal(l.find(x => x.pagamento === "p5").quandoTexto, "2027-01-12T07:30");
  assert.deepEqual(l.map(x => x.pagamento), ["p5", "p4", "p6"], "as 07:30 de hoje ja passaram");
});

test("provaDeFim de pagamento", () => {
  const t = novo();
  const prova = ({ fresco = true, pendentes = [], alarme = ALARME, pags = "PV.pagamentos", respostas = "new Map()", lidos = true } = {}) =>
    t.r(`provaDeFim([${J(alarme)}], PV.itens, ${respostas}, ${fresco}, ${J(pendentes)}, ${pags}, ${lidos})[0]`);
  const com = mudanca => `new Map([["p2", Object.assign(copia(PV.pagamentos.get("p2")), ${J(mudanca)})]])`;
  assert.equal(prova(), "segue");
  assert.equal(prova({ respostas: `new Map([[${J(ALARME.item + "@" + ALARME.quando)}, {}]])`, fresco: false }), "para", "respondido");
  assert.equal(prova({ fresco: false, pags: "new Map()" }), "segue", "dados velhos nao calam");
  assert.equal(prova({ fresco: false, pendentes: ["p2"], pags: com({ pagoEm: "2027-01-08" }) }), "para", "pago aqui, ainda na fila");
  assert.equal(prova({ pags: "new Map()" }), "para", "apagado");
  assert.equal(prova({ pags: com({ pagoEm: "2027-01-08" }) }), "para", "pago");
  assert.equal(prova({ pags: com({ lixoEm: 1 }) }), "para", "no Lixo");
  assert.equal(prova({ pags: com({ vencimento: "2027-01-09" }) }), "para", "mudou o dia");
  assert.equal(prova({ pags: com({ valor: 1 }) }), "segue", "nunca troca");
  assert.equal(prova({ pags: "new Map()", lidos: false }), "segue", "pagamentos que nao foram lidos nao calam");
  assert.equal(prova({ pags: com({ pagoEm: "2027-01-08" }), lidos: false, pendentes: ["p2"] }), "para", "o mudado aqui cala mesmo sem leitura");
});

test("provaDeFim: com a leitura cortada, o que não veio segue tocando", () => {
  const t = novo();
  const prova = (pags, pendentes = []) => t.r(`provaDeFim([${J(ALARME)}], PV.itens, new Map(), true, ${J(pendentes)}, ${pags}, true, false)[0]`);
  assert.equal(prova("new Map()"), "segue");
  assert.equal(prova("new Map()", ["p2"]), "para", "apagado aqui, ainda na fila");
  assert.equal(prova(`new Map([["p2", Object.assign(copia(PV.pagamentos.get("p2")), { pagoEm: "2027-01-08" })]])`), "para", "o que veio, pago, cala");
});

test("o aviso tocando não é calado quando o pagamento ficou fora da leitura cortada", async () => {
  const t = novo({ pagamentos: [] });
  comAndroid(t);
  t.r("PV.pronto = true; PV.pagamentosInteiros = false");
  await t.r("conciliarNoAparelho()");
  assert.deepEqual(t.r("__parou"), []);
  t.r("PV.pagamentosInteiros = true");
  await t.r("conciliarNoAparelho()");
  assert.equal(t.r("__parou.length"), 1);
});

test("provaDeFim: financeiro que sumiu ou foi para o Lixo para o aviso", () => {
  for (const cfg of [{ "fin.empresa": F.CFG["fin.empresa"] }, { "fin.pessoal": Object.assign({ lixoEm: 1 }, F.CFG["fin.pessoal"]) }]) {
    const t = novo({ cfg });
    assert.equal(t.r(`provaDeFim([${J(ALARME)}], PV.itens, new Map(), true, [], PV.pagamentos)[0]`), "para");
  }
});

test("conciliar não cala pagamento vigente", async () => {
  const t = novo();
  comAndroid(t);
  await t.r("conciliarNoAparelho()");
  assert.deepEqual(t.r("__parou"), []);
  t.r('PV.pagamentos.get("p2").pagoEm = "2027-01-08"');
  await t.r("conciliarNoAparelho()");
  assert.deepEqual(t.r("__parou"), [["pag:p2:2027-01-08@2027-01-08T09:00"]]);
});

/* sem internet, como a leitura de verdade (nuvem.js, recarregar): nada vem e pagamentosLidos fica false */
const semLeitura = t => t.r("var VALIDADE_DOS_DADOS = 30000; Banco.nuvem = true; PV.frescoEm = 0; Banco.atualizar = async () => { PV.pagamentosLidos = false; return false; }");

test("sem leitura, pago aqui no app: o alarme para", async () => {
  const t = novo();
  comAndroid(t);
  semLeitura(t);
  t.r('marcarPago("p2"); __pendentes = ["p2"]');
  await t.r("conciliarNoAparelho()");
  assert.equal(t.r("PV.pagamentosLidos"), false);
  assert.deepEqual(t.r("__parou"), [["pag:p2:2027-01-08@2027-01-08T09:00"]]);
});

test("sem leitura, pagamento que não mudou aqui continua tocando", async () => {
  const t = novo();
  comAndroid(t);
  semLeitura(t);
  await t.r("conciliarNoAparelho()");
  assert.deepEqual(t.r("__parou"), []);
  /* dados ainda frescos, mas a leitura dos pagamentos falhou: o que falta na copia daqui nao prova nada */
  t.r('PV.frescoEm = agora(); PV.pagamentos.delete("p2"); PV.pagamentosLidos = false');
  await t.r("conciliarNoAparelho()");
  assert.deepEqual(t.r("__parou"), []);
});

test("link pagamento abre a ficha; id ruim não faz nada", () => {
  const t = novo();
  t.r('abrirLinkDoApp("planodevoo://pagamento?id=%3Cb%3E"); abrirLinkDoApp("planodevoo://pagamento")');
  assert.equal(t.r("pilhaDeFolhas.length"), 0);
  assert.deepEqual(t.r("__brindes"), []);
  t.r('abrirLinkDoApp("planodevoo://pagamento?id=p2")');
  assert.equal(t.r("folhaAtual.P.id"), "p2");
  t.r('abrirLinkDoApp("planodevoo://pagamento?id=p3")');
  assert.deepEqual([t.r("folhaAtual.P.id"), t.r("pilhaDeFolhas.length")], ["p3", 1], "a ficha nova toma o lugar da aberta");
});

test("Paguei no celular vira pagoEm e cria o próximo", () => {
  const t = novo();
  responder(t, resposta());
  assert.equal(aplicar(t), 1);
  assert.equal(pg(t, "p2").pagoEm, "2027-01-08");
  assert.equal(pg(t, "p2-20270208").pagoEm, null);
});

test("o dia do pagamento é o da resposta, não o de hoje", () => {
  const t = novo();
  responder(t, resposta({ em: F.AGORA - 864e5 }));
  aplicar(t);
  assert.equal(pg(t, "p2").pagoEm, "2027-01-07");
});

test("Paguei no celular e no app: um pago, um próximo", () => {
  const t = novo();
  t.r('marcarPago("p2")');
  responder(t, resposta());
  assert.deepEqual([aplicar(t), aplicar(t)], [0, 0]);
  assert.equal(gravou(t, "criarPagamento").length, 1);
  assert.equal(gravou(t, "pagamento").filter(g => g[1].pagoEm).length, 1);
});

test("Paguei no celular, Não foi pago no app: continua aberto", () => {
  const t = novo();
  responder(t, resposta());
  aplicar(t);
  t.r('__agora += 60000; naoFoiPago("p2")');
  assert.equal(aplicar(t), 0);
  assert.equal(pg(t, "p2").pagoEm, null);
});

test("resposta de outro vencimento ou de pagamento que não existe não paga nada", () => {
  const t = novo();
  responder(t, resposta({ item: "pag:p2:2026-12-08" }));
  responder(t, resposta({ item: "pag:sumiu:2027-01-08" }));
  responder(t, resposta({ item: "p3" }));
  assert.equal(aplicar(t), 0);
  assert.deepEqual(t.r("__gravou"), []);
});

test("sem dados frescos não aplica", () => {
  const t = novo();
  responder(t, resposta());
  t.r("Banco.nuvem = true; PV.frescoEm = 0");
  assert.equal(aplicar(t), 0);
  t.r("PV.frescoEm = agora(); PV.pagamentosLidos = false");
  assert.equal(aplicar(t), 0, "a leitura dos pagamentos falhou: a copia daqui pode ser velha");
  assert.equal(pg(t, "p2").pagoEm, null);
  t.r("PV.pagamentosLidos = true");
  assert.equal(aplicar(t), 1);
});

test("Amanhã no celular não marca pago", () => {
  const t = novo();
  responder(t, resposta({ resposta: "adiado", ate: "2027-01-09T09:00" }));
  assert.equal(aplicar(t), 0);
  assert.equal(pg(t, "p2").pagoEm, null);
});

test("a chegada dos dados (aoMudarDados) aplica o Paguei do celular", () => {
  const t = novo();
  const aoMudarDados = /^function aoMudarDados\(\) \{[\s\S]*?^\}/m.exec(readFileSync(new URL("../src/acoes.js", import.meta.url), "utf8"))[0];
  t.r(`var entrouNaAbaDaPartida = true, lugarAquecido = true, varrer = () => {};\n${aoMudarDados}`);
  responder(t, resposta());
  t.r("aoMudarDados()");
  assert.equal(pg(t, "p2").pagoEm, "2027-01-08");
});

test("Ajustes: bloco Financeiro grava a hora", () => {
  const t = novo();
  const toque = () => { t.semTrava(); t.r('ACOES["aj-fin-hora"]({})'); };
  t.r("ACOES.ajustes()");
  assert.match(t.html(), /<input type="time" id="aj-fin-hora" value="09:00"/);
  assert.match(t.html(), /data-acao="aj-fin-hora">Salvar<\/button>/);
  t.preencher({ "aj-fin-hora": "08:30" });
  toque();
  assert.deepEqual(t.r("__cfg").pop(), { financeiroHora: "08:30" });
  assert.equal(t.r("__brindes").pop(), "Os pagamentos tocam às 08:30.");
  assert.match(t.html(), /id="aj-fin-hora" value="08:30"/);
  const n = t.r("__cfg.length");
  t.preencher({ "aj-fin-hora": "" });
  toque();
  assert.equal(t.r("__brindes").pop(), "Escolha uma hora.");
  assert.equal(t.r("__cfg.length"), n);
});
