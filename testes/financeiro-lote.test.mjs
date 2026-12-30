// Muitas gravacoes numa acao so (importar, financeiro para o Lixo...): uma escrita da fila, uma do cache e um envio
// no fim (Banco.emLote). A pagina inteira, com o nuvem.js de verdade.
import assert from "node:assert/strict";
import test from "node:test";
import { assentar, carregar, guardaFalsa } from "./apoio-integracao.mjs";

/* guarda que conta as escritas da fila e do cache */
function guardaContada() {
  const g = guardaFalsa(), conta = { fila: 0, cache: 0 }, original = g.setItem;
  g.setItem = (k, v) => { if (k === "pv:fila:u1") conta.fila++; if (k === "pv:cache") conta.cache++; original(k, v); };
  return Object.assign(g, { conta });
}
/* ligada, e com o banco parado na primeira gravacao: o que se conta e so o que a acao escreveu */
async function pagina(pagamentos = []) {
  const guarda = guardaContada(), m = carregar({ guarda });
  for (const d of pagamentos) m.sb.tabelas.pagamentos.set(d.id, { id: d.id, dono: "u1", dados: d, mudado: new Date(1000).toISOString() });
  await m.r("Banco.ligar(aoMudarDados)");
  await assentar();
  m.sb.estado.gravacoes.fechar();
  const zerar = () => { guarda.conta.fila = 0; guarda.conta.cache = 0; m.sb.estado.chamadas.length = 0; };
  zerar();
  const fila = () => JSON.parse(guarda.getItem("pv:fila:u1") || "[]");
  const envios = () => m.sb.estado.chamadas.filter(c => c[0] === "upsert" || c[0] === "delete").length;
  const soltar = async () => { m.sb.estado.gravacoes.abrir(); await assentar(); zerar(); m.sb.estado.gravacoes.fechar(); };
  return { m, guarda, fila, envios, soltar };
}
const poucas = (guarda, oque) => {
  assert.ok(guarda.conta.fila <= 2, `${oque}: ${guarda.conta.fila} escritas da fila`);
  assert.ok(guarda.conta.cache <= 2, `${oque}: ${guarda.conta.cache} escritas do cache`);
};

test("importar 1.000 linhas escreve a fila e o cache uma vez, e tudo chega à fila na ordem", async () => {
  const { m, guarda, fila, envios } = await pagina();
  const linhas = [["Para", "Vencimento"], ...Array.from({ length: 1000 }, (_, k) => ["Conta " + k, "10/01/2027"])];
  m.r(`folhaAtual = { IMP: { finId: "pessoal", linhas: ${JSON.stringify(linhas)}, mapa: { para: 0, vencimento: 1, valor: -1, grupo: -1, categoria: -1, obs: -1 },
    temCab: true, repetidos: false, pedido: 0 } }; impImportar();`);
  await assentar();
  poucas(guarda, "importar");
  assert.equal(envios(), 1, "um envio so, no fim");
  const paras = fila().filter(o => o.tabela === "pagamentos").map(o => o.dados.para);
  assert.deepEqual(paras, Array.from({ length: 1000 }, (_, k) => "Conta " + k));
  assert.equal(m.r("PV.pendentes"), fila().length);
  assert.equal(JSON.parse(guarda.getItem("pv:cache")).pagamentos.length, 1000);
});

test("financeiro grande para o Lixo, de volta e apagado de vez: uma escrita por ação", async () => {
  const contas = Array.from({ length: 600 }, (_, k) => ({ id: "p" + k, financeiro: "pessoal", para: "Conta " + k, valor: 100,
    vencimento: "2027-01-10", ref: "2027-01-10", pagoEm: null, lixoEm: null, mudado: 1000 }));
  const { m, guarda, fila, envios, soltar } = await pagina(contas);
  const conferir = async (oque, teste) => {
    await assentar();
    poucas(guarda, oque);
    assert.equal(envios(), 1, oque + ": um envio so");
    const q = fila();
    assert.equal(q[0].tabela, "config", oque + ": o financeiro vai na frente");
    assert.equal(q.length, 601, oque);
    assert.ok(q.slice(1).every((o, k) => o.id === "p" + k && teste(o)), oque + ": os pagamentos, na ordem");
  };
  assert.equal(m.r('financeiroParaOLixo("pessoal")'), 600);
  await conferir("para o Lixo", o => o.dados.lixoEm > 0);
  await soltar();
  m.r('tirarFinanceiroDoLixo("pessoal")');
  await conferir("de volta", o => o.dados.lixoEm === null);
  await soltar();
  assert.equal(m.r('apagarFinanceiroDeVez("pessoal")'), 600);
  await conferir("apagar de vez", o => o.apagar === true);
});

test("emLote aninhado escreve uma vez só; se a função quebra, o que entrou na fila sobe e o erro segue", async () => {
  const { m, guarda, fila, envios, soltar } = await pagina();
  m.r(`Banco.emLote(() => { Banco.pagamento({ id: "a" }); Banco.emLote(() => Banco.pagamento({ id: "b" })); Banco.pagamento({ id: "c" }); })`);
  await assentar();
  assert.deepEqual([guarda.conta.fila, guarda.conta.cache, envios(), fila().map(o => o.id).join()], [1, 1, 1, "a,b,c"]);
  await soltar();
  assert.throws(() => m.r(`Banco.emLote(() => { Banco.pagamento({ id: "d" }); throw new Error("quebrou"); })`), /quebrou/);
  await assentar();
  assert.deepEqual([guarda.conta.fila, guarda.conta.cache, envios(), fila().map(o => o.id).join()], [1, 1, 1, "d"]);
  await soltar();
  /* depois da quebra, a gravacao solta volta a escrever na hora */
  m.r('Banco.pagamento({ id: "e" })');
  assert.deepEqual([guarda.conta.fila, fila().map(o => o.id).join()], [1, "e"]);
  /* um lote que nao grava nada nao escreve nem envia */
  await soltar();
  m.r("Banco.emLote(() => {})");
  await assentar();
  assert.deepEqual([guarda.conta.fila, guarda.conta.cache, envios()], [0, 0, 0]);
});

test("modo local: o lote grava o aparelho uma vez só", async () => {
  const { m, guarda } = await pagina();
  let n = 0;
  const original = guarda.setItem;
  guarda.setItem = (k, v) => { if (k === "plano-de-voo:v1") n++; original(k, v); };
  m.ctx.localStorage = guarda;
  m.r('var L = criarBancoLocal(); L.emLote(() => { for (let k = 0; k < 50; k++) L.pagamento({ id: "l" + k }); });');
  assert.equal(n, 1);
  assert.equal(JSON.parse(guarda.getItem("plano-de-voo:v1")).pagamentos.filter(p => /^l\d/.test(p.id)).length, 50);
});

/* depois de subir, cada linha volta do banco como eco ao vivo (o jsonb devolve as chaves em outra ordem) */
const embaralhar = v => Array.isArray(v) ? v.map(embaralhar) : v && typeof v === "object"
  ? Object.fromEntries(Object.keys(v).reverse().map(k => [k, embaralhar(v[k])])) : v;

test("os 1.000 ecos de uma importação não regravam o cache nem redesenham; o que é diferente continua valendo", async () => {
  const { m, guarda } = await pagina();
  const linhas = [["Para", "Vencimento"], ...Array.from({ length: 1000 }, (_, k) => ["Conta " + k, "10/01/2027"])];
  m.r(`folhaAtual = { IMP: { finId: "pessoal", linhas: ${JSON.stringify(linhas)}, mapa: { para: 0, vencimento: 1, valor: -1, grupo: -1, categoria: -1, obs: -1 },
    temCab: true, repetidos: false, pedido: 0 } }; impImportar();`);
  m.sb.estado.gravacoes.abrir();
  for (let k = 0; k < 500 && m.r("PV.pendentes"); k++) await assentar();
  assert.equal(m.r("PV.pendentes"), 0, "tudo subiu");
  const gravadas = [...m.sb.tabelas.pagamentos.values()], config = [...m.sb.tabelas.config.values()];
  assert.equal(gravadas.length, 1000);
  guarda.conta.cache = 0;
  const antes = m.r("__desenhou");
  for (const l of gravadas) m.sb.aoVivo("pagamentos", embaralhar(l), "INSERT");
  for (const l of config) m.sb.aoVivo("config", embaralhar(l));
  assert.equal(guarda.conta.cache, 0, "escritas do cache");
  assert.equal(m.r("__desenhou") - antes, 0, "desenhos");

  const um = gravadas[0];
  m.sb.aoVivo("pagamentos", { ...um, dados: { ...um.dados, para: "Editada no celular" } });  // mesma hora, dados diferentes
  assert.equal(m.r(`PV.pagamentos.get(${JSON.stringify(um.id)}).para`), "Editada no celular");
  assert.equal(JSON.parse(guarda.getItem("pv:cache")).pagamentos.find(p => p.id === um.id).para, "Editada no celular");
  assert.equal(m.r("__desenhou") - antes, 1);
  m.sb.aoVivo("pagamentos", { id: um.id }, "DELETE");
  assert.equal(m.r(`PV.pagamentos.has(${JSON.stringify(um.id)})`), false);
});
