// As ferramentas do Financeiro e o "Desligar a IA". Banco de mentira (apoio-mcp.mjs) com o fixture da raiz.
process.env.TZ = "America/Sao_Paulo";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirApp } from "../app-sem-tela.mjs";
import { FERRAMENTAS } from "../ferramentas.mjs";
import { contarUltimaHora } from "../limites.mjs";
import * as F from "../../testes/apoio-financeiro.mjs";
import { bancoFalsoDoMcp } from "./apoio-mcp.mjs";

const temporarias = [];
after(() => { for (const p of temporarias) rmSync(p, { recursive: true, force: true }); });
const pastaTemp = () => { const p = mkdtempSync(join(tmpdir(), "pv-fin-")); temporarias.push(p); return p; };

const copia = (v) => JSON.parse(JSON.stringify(v));
const config = (sb, mais) => sb.tabelas.config.set("u1", { dono: "u1", dados: { ...copia(F.CFG), ...mais } });
// o relogio parado em 08/01/2027 08:00 (so o Date: os temporizadores seguem de verdade)
function banco(t, mais = {}, apis = ["Date"]) {
  t.mock.timers.enable({ apis, now: F.AGORA });
  const sb = bancoFalsoDoMcp();
  config(sb, mais);
  for (const p of copia(F.PAGAMENTOS)) sb.tabelas.pagamentos.set(p.id, { id: p.id, dono: "u1", dados: p, mudado: new Date(p.mudado).toISOString() });
  return sb;
}
async function comApp(sb, fn) {
  const app = await abrirApp({ pasta: pastaTemp(), criarCliente: () => sb });
  const usar = (nome, args = {}) => FERRAMENTAS.find((f) => f.nome === nome).executar(app, args);
  try { return await fn(usar, app); } finally { app.fechar(); }
}
const pag = (sb, id) => sb.tabelas.pagamentos.get(id)?.dados;
const porPara = (sb, para) => [...sb.tabelas.pagamentos.values()].map((l) => l.dados).filter((d) => d.para === para);
const gravacoes = (sb) => sb.estado.chamadas.filter((c) => c[0] === "upsert" || c[0] === "delete").length;
async function semGravar(sb, fn) { const antes = gravacoes(sb), r = await fn(); assert.equal(gravacoes(sb), antes, "nada foi gravado"); return r; }
const bloco = (r, nome) => r.slice(r.indexOf(`Financeiro "${nome}"`)).split("\nFinanceiro ")[0];
const DESLIGADA = "Não deu: o dono desligou a IA nos Ajustes do app. Nada foi lido nem mudado.";
const NAO_LI = "Não deu: não consegui ler os pagamentos agora; tente de novo daqui a pouco.";

test("ver_financeiro sem nada", async (t) => {
  const sb = banco(t);
  await comApp(sb, (usar) => semGravar(sb, async () => {
    const r = await usar("ver_financeiro");
    const pessoal = bloco(r, "Pessoal"), empresa = bloco(r, "Empresa");
    assert.match(pessoal, /\nAtrasados: 2 · R\$ 170,00\n- Pagamento "Gás" · id p8 · R\$ 50,00 · vence domingo, 20\/12\/2026/);
    assert.match(pessoal, /\nVencem hoje: 2 · R\$ 1\.599,90\n/);
    assert.match(pessoal, /- Pagamento "Aluguel" · id p2 · R\$ 1\.500,00 · vence sexta, 08\/01\/2027/);
    assert.match(pessoal, /- Pagamento "Seguro" · id p5 · sem valor/);
    assert.match(empresa, /\nVencem hoje: 1 · R\$ 300,00\n- Pagamento "Contador" · id e1/);
    assert.ok(!empresa.includes("Atrasados"), empresa);
    assert.ok(!r.includes("Condomínio") && !r.includes("Escola"), "nem o lixo nem o pago");
    const so = await usar("ver_financeiro", { financeiro: "empresa" });
    assert.ok(so.includes("Contador") && !so.includes("Aluguel"), so);
    assert.match(await usar("ver_financeiro", { financeiro: "Casa" }), /^Não deu: não achei o financeiro "Casa"; os que existem: Pessoal, Empresa/);
  }));
});

test("ver_financeiro avisa quando a lista veio cortada", async (t) => {
  const sb = banco(t);
  const nota = /a lista pode estar incompleta/;
  await comApp(sb, async (usar, app) => {
    assert.doesNotMatch(await usar("ver_financeiro"), nota);
    for (let k = 0; k < 1000; k++) sb.tabelas.pagamentos.set("z" + k, { id: "z" + k, dono: "u1", mudado: new Date(1).toISOString(),
      dados: { ...copia(F.PAGAMENTOS[0]), id: "z" + k } });
    assert.match(await usar("ver_financeiro"), nota);
    assert.match(await usar("ver_financeiro", { mes: "2027-01" }), nota);
  });
});

test("ver_financeiro com mes", async (t) => {
  const sb = banco(t);
  await comApp(sb, (usar) => semGravar(sb, async () => {
    const r = bloco(await usar("ver_financeiro", { mes: "2027-01" }), "Pessoal");
    assert.match(r, /\nPago: 1 · R\$ 700,00\n- Pagamento "Escola" · id p7 .* · pago domingo, 03\/01\/2027/);
    assert.match(r, /\nA pagar: 6 · R\$ 2\.250,40 \+ 1 sem valor\n/);
    assert.match(r, /\nAtrasados de meses anteriores: 1 · R\$ 50,00\n/);
    assert.match(await usar("ver_financeiro", { mes: "01/2027" }), /^Não deu: .*mes/);
  }));
});

test("criar_pagamento repetido avisa e não grava", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar) => {
    const r = await semGravar(sb, () => usar("criar_pagamento", { financeiro: "Pessoal", para: "luz", valor: 120, vencimento: "2027-01-05" }));
    assert.equal(r, 'Nada mudou: parece repetido — já existe "Luz" de R$ 120,00 vencendo em terça, 05/01/2027 (id p1). Para criar mesmo assim, chame de novo com mesmo_se_repetido: true.');
  });
});

test("mesmo_se_repetido grava", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar) => {
    const r = await usar("criar_pagamento", { financeiro: "pessoal", para: "Luz", valor: 120, vencimento: "2027-01-05", mesmo_se_repetido: true });
    assert.ok(r.startsWith("Pagamento criado."), r);
    assert.equal(porPara(sb, "Luz").length, 2);
  });
});

test("criar_pagamento grava grupo, categoria e repeticao (antecipa de fabrica)", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar) => {
    const r = await usar("criar_pagamento", { financeiro: "Pessoal", para: "Clube", vencimento: "09/01/2027", grupo: "ana", categoria: "Energia", obs: "boleto", repetir: { tipo: "mes" } });
    const [p] = porPara(sb, "Clube");
    assert.deepEqual([p.valor, p.vencimento, p.ref, p.grupo, p.categoria, p.obs, p.rep], [null, "2027-01-08", "2027-01-09", "g-ana", "c-luz", "boleto", { tipo: "mes", dia: 9, antecipa: true }]);
    assert.match(r, new RegExp(`- Pagamento "Clube" · id ${p.id} · sem valor · vence sexta, 08/01/2027`));
    assert.match(await usar("criar_pagamento", { financeiro: "Pessoal", para: "X", vencimento: "hoje", grupo: "Nada" }), /^Não deu: Esse grupo não existe neste financeiro\./);
    assert.match(await usar("criar_pagamento", { financeiro: "Empresa", para: "X", vencimento: "hoje", categoria: "Energia" }), /^Não deu: Essa categoria não existe neste financeiro\./);
  });
});

test("sem financeiro com dois pede qual", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar) => {
    const r = await semGravar(sb, () => usar("criar_pagamento", { para: "Gelo", vencimento: "hoje" }));
    assert.equal(r, "Não deu: Diga em qual financeiro: Pessoal, Empresa.");
  });
});

test("valor com 3 casas é recusado", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar) => {
    for (const valor of [1.234, 0, -5]) {
      const r = await semGravar(sb, () => usar("criar_pagamento", { financeiro: "Pessoal", para: "Gelo", vencimento: "hoje", valor }));
      assert.match(r, /^Não deu: no campo "valor"/, String(valor));
    }
    await usar("criar_pagamento", { financeiro: "Pessoal", para: "Gelo", vencimento: "hoje", valor: 0.29 });
    assert.equal(porPara(sb, "Gelo")[0].valor, 29);
  });
});

test("marcar_pago cria o próximo e responde", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar) => {
    const r = await usar("marcar_pago", { id: "p2" });
    assert.equal(r.split("\n")[0], 'Marcou como pago "Aluguel" em sexta, 08/01/2027. O próximo vence em segunda, 08/02/2027.');
    assert.equal(pag(sb, "p2").pagoEm, F.HOJE);
    assert.equal(pag(sb, "p2-20270208").vencimento, "2027-02-08");
    assert.match(r, /- Pagamento "Aluguel" · id p2-20270208 · R\$ 1\.500,00 · vence segunda, 08\/02\/2027/);
  });
});

test("marcar_pago duas vezes recusa", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar) => {
    await usar("marcar_pago", { id: "p1", dia: "2027-01-06" });
    assert.equal(pag(sb, "p1").pagoEm, "2027-01-06");
    assert.equal(await semGravar(sb, () => usar("marcar_pago", { id: "p1" })), "Não deu: Esse pagamento já está pago.");
    assert.match(await semGravar(sb, () => usar("marcar_pago", { id: "p3", dia: "2027-01-09" })), /^Não deu: O dia do pagamento não pode ser depois de hoje\./);
    assert.match(await semGravar(sb, () => usar("marcar_pago", { id: "nada" })), /^Não deu: não achei o pagamento "nada"/);
    assert.match(await semGravar(sb, () => usar("marcar_pago", { id: "p9" })), /^Não deu: "Condomínio" está no Lixo/);
  });
});

test("editar_pagamento valor 460.5 grava 46050", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar) => {
    const r = await usar("editar_pagamento", { id: "p4", valor: 460.5 });
    assert.equal(pag(sb, "p4").valor, 46050);
    assert.equal(pag(sb, "p4").para, "Cartão");
    assert.ok(r.startsWith("Pagamento mudado."), r);
    await usar("editar_pagamento", { id: "p1", valor: null, grupo: null, categoria: "aluguel" });
    assert.deepEqual([pag(sb, "p1").valor, pag(sb, "p1").grupo, pag(sb, "p1").categoria], [null, null, "c-alug"]);
    await usar("editar_pagamento", { id: "p2", repetir: null });
    assert.equal(pag(sb, "p2").rep, null);
    assert.match(await semGravar(sb, () => usar("editar_pagamento", { id: "p4" })), /^Não deu: diga pelo menos um campo/);
    assert.match(await semGravar(sb, () => usar("editar_pagamento", { id: "p9", para: "X" })), /^Não deu: .*Lixo/);
  });
});

test("lixo pede confirmar", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar) => {
    assert.equal(await semGravar(sb, () => usar("pagamento_para_o_lixo", { id: "p3" })), 'Nada mudou: para mandar "Internet" para o lixo, chame de novo com confirmar: true.');
    assert.equal(pag(sb, "p3").lixoEm, null);
  });
});

test("com confirmar vai para o lixo", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar) => {
    const r = await usar("pagamento_para_o_lixo", { id: "p3", confirmar: true });
    assert.ok(r.includes("Para trazer de volta, use o Lixo do Financeiro no app."), r);
    assert.equal(pag(sb, "p3").lixoEm, F.AGORA);
    assert.equal(contarUltimaHora(sb.historico).lixo, 1);
    assert.match(await semGravar(sb, () => usar("pagamento_para_o_lixo", { id: "p3", confirmar: true })), /^Nada mudou: "Internet" já está no Lixo/);
  });
});

test("sem ler os pagamentos, a IA diz e não grava", async (t) => {
  const sb = banco(t);
  const de = sb.from;
  const falha = () => new Proxy({}, { get: (_, p) => (p === "then"
    ? (ok, erro) => Promise.resolve({ data: null, error: { message: "sem a tabela" } }).then(ok, erro) : () => falha()) });
  sb.from = (nome) => { const q = de.call(sb, nome); if (nome === "pagamentos") q.select = () => falha(); return q; };
  await comApp(sb, (usar) => semGravar(sb, async () => {
    assert.equal(await usar("ver_financeiro"), NAO_LI);
    for (const [nome, args] of [["criar_pagamento", { financeiro: "Pessoal", para: "Gelo", vencimento: "hoje" }], ["editar_pagamento", { id: "p4", valor: 1 }],
      ["marcar_pago", { id: "p2" }], ["pagamento_para_o_lixo", { id: "p3", confirmar: true }]]) assert.equal(await usar(nome, args), NAO_LI, nome);
  }));
});

// uma serie diaria atrasada: com a IA ligada, a arrumacao gera a ocorrencia
const SERIE = { "serie.s1": { regra: { tipo: "dia" }, modelo: { titulo: "Pagar boleto", lista: "proximas" }, inicio: "2027-01-05", geradaAte: "2027-01-05", pausada: false, criada: 1 } };

test("IA desligada: ver_hoje e criar_tarefa recusam e nada vai para a fila", async (t) => {
  const sb = banco(t, { ...SERIE, "ia.desligada": true });
  await comApp(sb, (usar, app) => semGravar(sb, async () => {
    for (const [nome, args] of [["ver_hoje", {}], ["criar_tarefa", { titulo: "Regar" }], ["ver_financeiro", {}], ["marcar_pago", { id: "p2" }], ["o_que_a_ia_mudou", {}]]) {
      assert.equal(await usar(nome, args), DESLIGADA, nome);
    }
    assert.equal(app.r('localStorage.getItem("pv:fila") || "[]"'), "[]");
    assert.equal(sb.tabelas.itens.size, 0, "nem a repeticao foi gerada");
  }));
});

test("com a IA ligada a mesma serie e gerada (o teste de cima tem o que arrumar)", async (t) => {
  const sb = banco(t, SERIE);
  await comApp(sb, async (usar) => {
    await usar("ver_hoje");
    assert.ok(sb.tabelas.itens.size > 0);
  });
});

test("IA desligada depois de um pedido preso: a sobra da fila nao sobe", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar, app) => {
    sb.estado.foraDoAr = true;
    app.r('Banco.cfg({ tema: "escuro" }); 0');
    await new Promise((ok) => setTimeout(ok, 30));
    sb.estado.foraDoAr = false;
    config(sb, { "ia.desligada": true });
    await semGravar(sb, async () => assert.equal(await usar("ver_hoje"), DESLIGADA));
    assert.equal(app.r('localStorage.getItem("pv:fila")'), "[]", "a sobra e descartada");
    assert.equal(sb.tabelas.config.get("u1").dados.tema, undefined);
  });
});

// deixa as promessas andarem sem depender do setTimeout (parado pelo mock)
const assentar = async () => { for (let k = 0; k < 20; k++) await new Promise((ok) => setImmediate(ok)); };
async function presa(sb, app) {
  sb.estado.foraDoAr = true;
  app.r('Banco.cfg({ tema: "escuro" }); 0');
  await assentar();
  sb.estado.foraDoAr = false;
  assert.ok(app.r('localStorage.getItem("pv:fila")').includes("escuro"), "ficou na fila");
}

test("IA desligada: a nova tentativa do Banco nao sobe a fila, e a descarta", async (t) => {
  const sb = banco(t, {}, ["Date", "setTimeout"]);
  await comApp(sb, async (_, app) => {
    await presa(sb, app);
    config(sb, { "ia.desligada": true });
    await semGravar(sb, async () => { t.mock.timers.tick(20000); await assentar(); });
    assert.equal(app.r('localStorage.getItem("pv:fila")'), "[]");
    assert.equal(app.r("PV.pendentes"), 0);
    await semGravar(sb, async () => { t.mock.timers.tick(60000); await assentar(); });
  });
});

test("com a IA ligada a nova tentativa sobe a fila", async (t) => {
  const sb = banco(t, {}, ["Date", "setTimeout"]);
  await comApp(sb, async (_, app) => {
    await presa(sb, app);
    t.mock.timers.tick(20000);
    await assentar();
    assert.equal(sb.tabelas.config.get("u1").dados.tema, "escuro");
    assert.equal(app.r('localStorage.getItem("pv:fila")'), "[]");
  });
});

test("pagamento de financeiro no lixo ou que nao existe: editar, pagar e lixo recusam", async (t) => {
  const sb = banco(t, { "fin.empresa": { ...F.CFG["fin.empresa"], lixoEm: 1 } });
  sb.tabelas.pagamentos.set("z1", { id: "z1", dono: "u1", dados: { ...copia(F.PAGAMENTOS[0]), id: "z1", financeiro: "sumiu" }, mudado: new Date(1).toISOString() });
  await comApp(sb, (usar) => semGravar(sb, async () => {
    for (const [nome, args] of [["editar_pagamento", { valor: 1 }], ["marcar_pago", {}], ["pagamento_para_o_lixo", { confirmar: true }], ["pagamento_para_o_lixo", {}]]) {
      assert.equal(await usar(nome, { id: "e1", ...args }), "Não deu: o financeiro desse pagamento está no Lixo do app.", nome);
      assert.equal(await usar(nome, { id: "z1", ...args }), "Não deu: o financeiro desse pagamento não existe mais.", nome);
    }
  }));
});

test("editar sem antecipa mantem o que o pagamento tinha; ao virar mensal, vale true", async (t) => {
  const sb = banco(t);
  sb.tabelas.pagamentos.get("p4").dados.rep = { tipo: "mes", dia: 16, antecipa: false };
  Object.assign(sb.tabelas.pagamentos.get("p4").dados, { vencimento: "2027-01-16", ref: "2027-01-16" });  // um sabado
  await comApp(sb, async (usar) => {
    await usar("editar_pagamento", { id: "p4", repetir: { tipo: "mes" } });
    assert.deepEqual([pag(sb, "p4").rep.antecipa, pag(sb, "p4").vencimento], [false, "2027-01-16"]);
    await usar("editar_pagamento", { id: "p6", repetir: { tipo: "mes" } });
    assert.deepEqual([pag(sb, "p6").rep.antecipa, pag(sb, "p6").vencimento], [true, "2027-01-15"]);
    await usar("editar_pagamento", { id: "p4", repetir: { tipo: "mes", antecipa: true } });
    assert.equal(pag(sb, "p4").vencimento, "2027-01-15");
  });
});

test("o_que_a_ia_mudou mostra o pagamento pelo Para", async (t) => {
  const sb = banco(t);
  await comApp(sb, async (usar) => {
    await usar("editar_pagamento", { id: "p4", valor: 460.5 });
    assert.match(await usar("o_que_a_ia_mudou"), /- sexta, 08\/01\/2027 às 08:00 · "Cartão" · id p4 · Mudou o pagamento “Cartão”/);
  });
});
