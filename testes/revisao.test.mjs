// A revisao semanal guiada (src/revisao.js): o resgate (puro), a folha em 9 passos com os botoes de cada um, e o fim
// (rev-ok) que grava cfg.revisao como no 3.0 e so depois celebra.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 11, 12, 0).getTime();  // sexta, 11/12/2026, meio-dia
const DIA = 864e5;
const item = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
const toque = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
/* a celebracao: o nivel e quantos ajustes (cfg) ja tinham sido gravados quando ela veio */
const espiar = m => m.r('var __celebrou = []; celebrar = (n, o) => { __celebrou.push([n, (o && o.texto) || "", __cfg.length]); }');
const abrir = m => { m.semTrava(); m.r("revAbrir()"); return m.html(); };
/* vai ate o passo n (1 a 9) pelo Proximo */
const ir = (m, n) => { while (m.r("revSessao.passo") < n - 1) toque(m, "rev-proximo"); return m.html(); };
const titulo = h => (/<h3>([^<]+)<\/h3>/.exec(h) || [])[1];
const ultimo = m => m.r("__gravou[__gravou.length - 1]");
const ruim = m => m.r(`esc(${J(RUIM)})`);

/* ---------- o resgate (puro) ---------- */
test("revResgate: abertas em Proximas e Um dia sem toque ha mais de 30 dias; ignora Aguardando, concluidas e as outras listas", () => {
  const m = carregar({ agoraEm: AGORA });
  const velho = AGORA - 31 * DIA;
  const lista = [item("novo", { mudado: AGORA - 29 * DIA }), item("u", { lista: "umdia", mudado: velho }), item("p", { mudado: velho - 5 * DIA }),
    item("ag", { lista: "aguardando", mudado: velho }), item("feita", { mudado: velho, feitoEm: velho }),
    item("ent", { lista: "entrada", mudado: velho }), item("ps", { lista: "passo", mudado: velho }), item("ref", { lista: "referencia", mudado: velho }),
    item("lim", { mudado: AGORA - 30 * DIA })];
  assert.deepEqual(m.r(`revResgate(${J(lista)}, ${AGORA}).map(i => i.id)`), ["p", "u"], "a mais esquecida primeiro");
  assert.deepEqual(m.r(`revResgate(new Map(${J(lista)}.map(i => [i.id, i])), ${AGORA}).map(i => i.id)`), ["p", "u"], "tambem com o PV.itens (Map)");
  assert.deepEqual(m.r(`revResgate([], ${AGORA})`), []);
});

/* ---------- a folha ---------- */
test("a revisao tem 9 passos: Proximo e Voltar andam entre eles; o passo mora na sessao (revSessao); o ultimo tem Revisao feita", () => {
  const m = carregar({ agoraEm: AGORA });
  assert.equal(m.r("REV_PASSOS.length"), 9);
  assert.equal(m.r("revSessao"), null, "sem revisao em andamento");
  let h = abrir(m);
  assert.equal(m.r("revSessao.passo"), 0);
  assert.match(h, /<h2>Revisão semanal<\/h2><button type="button" class="ajuda" data-ajuda="revisao"/);
  const titulos = [];
  for (let k = 0; k < 9; k++) {
    h = m.html();
    titulos.push(titulo(h));
    assert.match(h, new RegExp(`Passo ${k + 1} de 9`));
    assert.match(h, /<h3>[^<]+<\/h3><button type="button" class="ajuda" data-ajuda="[^"]+"/, "cada passo com o seu ?");
    assert.equal(h.includes('data-acao="rev-voltar"'), k > 0);
    if (k < 8) {
      assert.ok(!h.includes('data-acao="rev-ok"'));
      toque(m, "rev-proximo");
    }
  }
  assert.deepEqual(titulos, ["Esvaziar a Entrada", "O que você fez", "Resgate", "Aguardando", "Planos", "Processos", "Um dia", "A semana que vem", "Equilíbrio das rotas"]);
  h = m.html();
  assert.match(h, /data-acao="rev-ok">Revisão feita<\/button>/);
  assert.ok(!h.includes('data-acao="rev-proximo"'));
  toque(m, "rev-proximo");
  assert.equal(m.r("revSessao.passo"), 8, "nao passa do ultimo");
  toque(m, "rev-voltar");
  assert.equal(m.r("revSessao.passo"), 7);
  m.semTrava();
  m.r('ACOES["rev-proximo"]({}); ACOES["rev-proximo"]({})');
  assert.equal(m.r("revSessao.passo"), 8, "o segundo toque do mesmo dedo nao pula um passo");
  assert.deepEqual(m.r("Object.keys(T).filter(k => /rev/i.test(k))"), [], "nada no T");
  m.r("fecharFolha()");
  assert.match(abrir(m), /Passo 9 de 9/, "fechar e abrir de novo continua de onde parou");
  abrir(m);
  assert.equal(m.r("pilhaDeFolhas.length"), 1, "com ela aberta, nao abre outra");
});

test("Revisao feita (rev-ok): grava revisao.ultima e a sequencia como no 3.0, fecha, e so depois celebra (3) com um brinde", () => {
  const m = carregar({ agoraEm: AGORA });
  espiar(m);
  m.r(`PV.cfg = { revisao: { ultima: ${AGORA - 7 * DIA}, sequencia: 2 } }`);
  abrir(m);
  ir(m, 9);
  const brindes = m.r("__brindes.length");
  toque(m, "rev-ok");
  assert.deepEqual(m.r("__cfg"), [{ revisao: { ultima: AGORA, sequencia: 3 } }], "menos de 10 dias depois da anterior: a sequencia soma");
  assert.deepEqual(m.r("__celebrou"), [[3, "", 1]], "nivel 3, depois de gravar");
  assert.equal(m.r("__brindes.length"), brindes + 1, "um brinde so");
  assert.equal(m.r("__brindes").pop(), "Revisão feita: 3 semanas seguidas.");
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r("revSessao"), null, "Revisao feita encerra a sessao");
  m.r(`PV.cfg = { revisao: { ultima: ${AGORA - 11 * DIA}, sequencia: 5 } }`);
  abrir(m);
  ir(m, 9);
  toque(m, "rev-ok");
  assert.deepEqual(m.r("__cfg").pop(), { revisao: { ultima: AGORA, sequencia: 1 } }, "10 dias ou mais: recomeca");
  assert.equal(m.r("__brindes").pop(), "Revisão feita. Sistema em dia.");
  m.r("PV.cfg = {}");
  abrir(m);
  ir(m, 9);
  toque(m, "rev-ok");
  assert.deepEqual(m.r("__cfg").pop(), { revisao: { ultima: AGORA, sequencia: 1 } }, "a primeira");
  m.semTrava();
  m.r('PV.cfg = {}; revAbrir(); botoesMudaram(); ACOES["rev-ok"]({})');
  assert.equal(m.r("__cfg.length"), 3, "o toque duplo nao grava");
});

test("o botao Fazer agora (Hoje e Ajustes) abre a revisao guiada", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("a")] });
  toque(m, "revisao");
  assert.equal(m.r("folhaAtual.revisao"), true);
  assert.equal(m.r("revSessao.passo"), 0);
});

test("passo 1: a Entrada, quantos esperam e Esvaziar agora (a triagem abre por cima e volta para a revisao)", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("e1", { lista: "entrada", titulo: RUIM }), item("e2", { lista: "entrada" })] });
  const h = abrir(m);
  assert.match(h, /2 itens esperam decisão/);
  assert.match(h, /<button type="button" class="bt forte" data-acao="triar">[\s\S]*?Esvaziar agora<\/button>/);
  assert.ok(h.includes(ruim(m)) && !h.includes("<img"));
  toque(m, "triar");
  assert.ok(m.r("!!folhaAtual.Tr"), "a triagem por cima");
  m.r("fecharFolha()");
  assert.equal(m.r("folhaAtual.revisao && revSessao.passo"), 0);
  assert.match(abrir(carregar({ agoraEm: AGORA })), /Caixa vazia, mente limpa/);
});

test("passo 2: o que voce fez na semana, com as milhas (memoria e arquivo, sem o lixo) e uma celebracao ao chegar", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("a", { titulo: RUIM, lista: "feito", feitoEm: AGORA - DIA, milhas: 500 }), item("b", { feitoEm: AGORA - 2 * DIA }),
    item("velha", { lista: "feito", feitoEm: AGORA - 8 * DIA }), item("lx", { lista: "lixo", feitoEm: AGORA - DIA })] });
  m.r(`PV.arquivo = [novoItem({ id: "c", titulo: "Do arquivo", lista: "feito", feitoEm: ${AGORA - 3 * DIA}, milhas: 100 }),
    novoItem({ id: "a", titulo: "copia velha", lista: "feito", feitoEm: ${AGORA - DIA}, milhas: 100 })]`);
  espiar(m);
  abrir(m);
  const h = ir(m, 2);
  assert.match(h, /<b class="mono">3<\/b> tarefas feitas/);
  assert.match(h, /<b class="mono">850<\/b> milhas/);
  assert.ok(h.includes(ruim(m)) && !h.includes("<img") && h.includes("Do arquivo") && !h.includes(">velha<") && !h.includes(">lx<"));
  assert.deepEqual(m.r("__celebrou").map(c => c[0]), [2], "celebra ao chegar");
  toque(m, "rev-voltar");
  toque(m, "rev-proximo");
  assert.equal(m.r("__celebrou").length, 1, "uma vez por revisao");
  const v = carregar({ agoraEm: AGORA });
  espiar(v);
  abrir(v);
  assert.match(ir(v, 2), /Nada concluído nesta semana/);
  assert.deepEqual(v.r("__celebrou"), [], "nada feito, nada a celebrar");
});

test("passo 3: Resgate com fica (toca o item), Um dia e lixo em cada linha", () => {
  const velho = AGORA - 40 * DIA;
  const m = carregar({ agoraEm: AGORA, itens: [item("p", { titulo: RUIM, mudado: velho }), item("u", { lista: "umdia", mudado: velho }), item("q", { mudado: velho }),
    item("novo"), item("ag", { lista: "aguardando", mudado: velho })] });
  abrir(m);
  let h = ir(m, 3);
  assert.match(h, /3 tarefas sem toque há mais de 30 dias/);
  for (const id of ["p", "u", "q"]) {
    assert.match(h, new RegExp(`data-acao="rev-fica" data-id="${id}"`));
    assert.match(h, new RegExp(`data-acao="rev-lixo" data-id="${id}"`));
  }
  assert.match(h, /data-acao="rev-umdia" data-id="p"/);
  assert.ok(!h.includes('data-acao="rev-umdia" data-id="u"'), "ja esta em Um dia");
  assert.ok(!h.includes('data-id="novo"') && !h.includes('data-id="ag"'));
  assert.match(h, /sem toque há 40 dias/);
  assert.ok(h.includes(ruim(m)) && !h.includes("<img"));
  toque(m, "rev-fica", { id: "p" });
  assert.deepEqual([m.it("p").lista, m.it("p").mudado], ["proximas", AGORA], "fica: so o toque");
  assert.equal(m.r("__brindes").pop(), "Continua valendo.");
  toque(m, "rev-umdia", { id: "q" });
  assert.equal(m.it("q").lista, "umdia");
  assert.equal(m.r("__brindes").pop(), "Foi para Um dia.");
  toque(m, "rev-lixo", { id: "u" });
  assert.equal(ultimo(m)[1].lista, "lixo");
  assert.equal(m.r("__brindes").pop(), "Foi para o lixo.");
  h = m.html();
  assert.match(h, /Nada esquecido/);
  assert.equal(m.r("revSessao.passo"), 2, "continua no Resgate");
});

test("passo 4: Aguardando com Cobrar, que cria a proxima acao 'Cobrar <quem>: <titulo>' uma vez", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("w", { lista: "aguardando", quem: "Ana", titulo: "Orçamento do pintor", rota: "trabalho", mudado: AGORA - 5 * DIA }),
    item("s", { lista: "aguardando", titulo: RUIM })] });
  abrir(m);
  const h = ir(m, 4);
  assert.match(h, /de Ana · esperando há 5 dias/);
  assert.match(h, /data-acao="rev-cobrar" data-id="w"/);
  assert.ok(h.includes(ruim(m)) && !h.includes("<img"));
  const antes = m.r("PV.itens.size");
  toque(m, "rev-cobrar", { id: "w" });
  const nova = m.r('[...PV.itens.values()].find(i => i.titulo.startsWith("Cobrar Ana"))');
  assert.deepEqual([nova.titulo, nova.lista, nova.rota], ["Cobrar Ana: Orçamento do pintor", "proximas", "trabalho"]);
  assert.equal(m.r("__brindes").pop(), "Cobrança criada em Próximas ações.");
  assert.match(m.html(), /<span class="etq ver">cobrança criada<\/span>/);
  assert.ok(!m.html().includes('data-acao="rev-cobrar" data-id="w"'));
  toque(m, "rev-cobrar", { id: "w" });
  assert.equal(m.r("PV.itens.size"), antes + 1, "uma cobranca so");
  toque(m, "rev-cobrar", { id: "s" });
  assert.ok(m.r(`[...PV.itens.values()].some(i => i.titulo === "Cobrar: " + ${J(RUIM)})`), "sem nome de quem");
});

test("passo 5: planos sem proxima acao, a vez da escala e os passos parados, com os botoes de cada um", () => {
  const m = carregar({ agoraEm: AGORA,
    planos: [{ id: "parado", destino: RUIM, escalas: [{ id: "e1", nome: "Escala 1", feita: false }] }, { id: "vez", destino: "Plano da vez", escalas: [{ id: "v1", nome: "Primeira", feita: false }] },
      { id: "ok", destino: "Plano ok", escalas: [] }],
    itens: [item("pv", { lista: "passo", plano: "vez", escala: "v1" }), item("tok", { plano: "ok" }), item("pp", { lista: "passo", plano: "parado", escala: "e1", depois: true })] });
  abrir(m);
  const h = ir(m, 5);
  assert.match(h, /data-acao="abrir-plano" data-id="parado"/);
  assert.match(h, /data-acao="vez-abrir" data-id="vez"/);
  assert.ok(!h.includes('data-acao="abrir-plano" data-id="vez"'), "o da vez aparece so na vez");
  assert.ok(!h.includes('data-id="ok"'));
  assert.match(h, /data-acao="passos-parados"[^>]*>[\s\S]*?Ver 1 passo parado/);
  assert.match(h, /1 plano tem próxima ação/);
  assert.ok(h.includes(ruim(m)) && !h.includes("<img"));
  toque(m, "vez-abrir", { id: "vez" });
  assert.ok(m.r("!!folhaAtual.V"));
  m.r("fecharFolha()");
  toque(m, "passos-parados");
  assert.ok(m.r("!!folhaAtual.parados"));
  m.r("fecharFolha()");
  assert.equal(m.r("revSessao.passo"), 4);
  const v = carregar({ agoraEm: AGORA });
  abrir(v);
  assert.match(ir(v, 5), /Nenhum plano em voo/);
});

test("passo 6: processos com o prazo de resposta vencido ou parados ha 7 dias ou mais, com Abrir", () => {
  const m = carregar({ agoraEm: AGORA, processos: [
    { id: "venc", titulo: "Reembolso", com: RUIM, prazoResposta: "2026-12-09", eventos: [{ id: "x", t: AGORA - DIA, texto: "ok" }] },
    { id: "parado", titulo: "Conta", com: "Banco", eventos: [{ id: "y", t: AGORA - 9 * DIA, texto: "liguei" }] },
    { id: "andando", titulo: "Guia", eventos: [{ id: "z", t: AGORA - 2 * DIA, texto: "x" }] },
    { id: "novo", titulo: "Novo", criado: AGORA - DIA, eventos: [] },
    { id: "fechado", titulo: "Velho", estado: "resolvido", eventos: [] }] });
  abrir(m);
  const h = ir(m, 6);
  assert.match(h, /data-acao="proc-abrir" data-id="venc"/);
  assert.match(h, /prazo de resposta venceu 09\/12/);
  assert.match(h, /data-acao="proc-abrir" data-id="parado"/);
  assert.match(h, /nada acontece há 9 dias/);
  for (const id of ["andando", "novo", "fechado"]) assert.ok(!h.includes(`data-id="${id}"`), id);
  assert.ok(h.includes(ruim(m)) && !h.includes("<img"));
  const v = carregar({ agoraEm: AGORA });
  abrir(v);
  assert.match(ir(v, 6), /Nenhum processo parado/);
});

test("passo 7: Um dia com Promover para Proximas", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("u1", { lista: "umdia", titulo: RUIM }), item("p")] });
  abrir(m);
  const h = ir(m, 7);
  assert.match(h, /data-acao="rev-promover" data-id="u1"/);
  assert.ok(!h.includes('data-id="p"'));
  assert.ok(h.includes(ruim(m)) && !h.includes("<img"));
  toque(m, "rev-promover", { id: "u1" });
  assert.equal(m.it("u1").lista, "proximas");
  assert.equal(m.r("__brindes").pop(), "Promovida para Próximas ações.");
});

test("passo 8: a semana que vem, ate 3 importantes (500 milhas) cada uma num dia dos proximos 7, com Desfazer", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("a", { titulo: RUIM }), item("b"), item("c"), item("d"), item("q", { lista: "umdia" })] });
  abrir(m);
  let h = ir(m, 8);
  for (const id of ["a", "b", "c", "d"]) assert.match(h, new RegExp(`data-acao="rev-escolher" data-id="${id}"`));
  assert.ok(!h.includes('data-id="q"'));
  assert.match(h, /0 de 3 escolhidas/);
  assert.ok(h.includes(ruim(m)) && !h.includes("<img"));
  toque(m, "rev-escolher", { id: "a" });
  h = m.html();
  const dias = [...h.matchAll(/data-acao="rev-dia" data-id="a" data-dia="([\d-]+)"[^>]*>([^<]+)</g)].map(x => [x[1], x[2]]);
  assert.deepEqual(dias, [["2026-12-11", "Hoje"], ["2026-12-12", "Amanhã"], ["2026-12-13", "Dom 13"], ["2026-12-14", "Seg 14"], ["2026-12-15", "Ter 15"],
    ["2026-12-16", "Qua 16"], ["2026-12-17", "Qui 17"]]);
  toque(m, "rev-dia", { id: "a", dia: "2026-12-14" });
  assert.deepEqual([m.it("a").milhas, m.it("a").dia, m.it("a").hoje], [500, "2026-12-14", null]);
  assert.match(m.r("__brindes").pop(), /^Importante para Seg 14\.$/);
  h = m.html();
  assert.match(h, /1 de 3 escolhidas/);
  assert.match(h, /500 milhas · Seg 14/);
  toque(m, "rev-dia", { id: "b", dia: "2026-12-11" });
  assert.deepEqual([m.it("b").milhas, m.it("b").dia, m.it("b").hoje], [500, "2026-12-11", "2026-12-11"], "hoje: com a estrela");
  toque(m, "rev-dia", { id: "c", dia: "2026-12-15" });
  toque(m, "rev-escolher", { id: "d" });
  assert.equal(m.r("__brindes").pop(), "Já são 3 importantes. Mude o dia de uma delas ou siga em frente.");
  assert.equal(m.r("folhaAtual.semAberta"), null);
  toque(m, "rev-dia", { id: "d", dia: "2026-12-15" });
  assert.equal(m.it("d").milhas, undefined, "a quarta nao entra");
  toque(m, "rev-dia", { id: "a", dia: "2026-12-16" });
  assert.equal(m.it("a").dia, "2026-12-16", "mudar o dia de uma escolhida vale");
  m.r("__desfazer()");
  assert.equal(m.it("a").dia, "2026-12-14", "Desfazer volta o dia de antes");
  toque(m, "rev-dia", { id: "c", dia: "2026-12-16" });
  m.r("__desfazer()");
  m.r("__desfazer = null");
  assert.equal(m.it("c").dia, "2026-12-15");
  const d2 = carregar({ agoraEm: AGORA, itens: [item("x")] });
  abrir(d2);
  ir(d2, 8);
  toque(d2, "rev-dia", { id: "x", dia: "2026-12-13" });
  d2.r("__desfazer()");
  assert.deepEqual([d2.it("x").milhas, d2.it("x").dia, d2.it("x").hoje], [undefined, null, null], "Desfazer devolve tudo como era");
  assert.equal(d2.r("revSessao.semana.size"), 0);
  toque(d2, "rev-dia", { id: "x", dia: "2027-01-30" });
  assert.equal(d2.it("x").dia, null, "so os proximos 7 dias");
});

test("passo 9: o equilibrio das rotas da semana (a conta do Hangar)", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("x", { lista: "feito", feitoEm: AGORA - DIA, rota: "saude", milhas: 500 })] });
  abrir(m);
  const h = ir(m, 9);
  assert.match(h, /<span class="eq-nome">Saúde<\/span><span class="eq-trilho" aria-hidden="true"><i style="--eq:1\.000"><\/i><\/span><b class="mono">500<\/b>/);
  assert.match(h, /Destinos finais sem voo andando: 0/);
});

test("com o banco na nuvem, abrir pede o arquivo uma vez (para o que voce fez e o equilibrio) e a folha se refaz quando chega", async () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`var __arq = 0, __solta = null; Banco.nuvem = true; Banco.buscarArquivo = () => { __arq++; return new Promise(ok => { __solta = () => {
    PV.arquivo = [novoItem({ id: "f", titulo: "Recibo pago", lista: "feito", feitoEm: ${AGORA - DIA} })]; ok(); }; }); }`);
  abrir(m);
  assert.equal(m.r("__arq"), 1);
  let h = ir(m, 2);
  assert.match(h, /Buscando os concluídos…/);
  m.r("redesenharFolha()");
  assert.equal(m.r("__arq"), 1, "desenhar nao pede");
  m.r("__solta()");
  await m.esperar();
  h = m.html();
  assert.ok(!h.includes("Buscando") && h.includes("Recibo pago"));
});

/* ---------- resolver ali mesmo e a sessao que sobrevive a sair (fix round 1) ---------- */
const PROC_VENCIDO = { id: "venc", titulo: "Reembolso", com: "Convênio", estado: "andamento", prazoResposta: "2026-12-09", eventos: [{ id: "x", t: AGORA - DIA, texto: "ok" }] };
const gravados = (m, tipo) => m.r(`__gravou.filter(g => g[0] === ${J(tipo)}).map(g => g[1])`);

test("passo 6: Cobrar cria em Aguardando a cobranca do processo (quem e processo), uma so, mesmo saindo e voltando", () => {
  const m = carregar({ agoraEm: AGORA, processos: [PROC_VENCIDO, { id: "parado", titulo: "Conta", com: "", eventos: [{ id: "y", t: AGORA - 9 * DIA, texto: "liguei" }] }] });
  abrir(m);
  let h = ir(m, 6);
  for (const a of ["rev-proc-cobrar", "rev-proc-resolver", "rev-proc-arquivar", "proc-abrir"]) assert.match(h, new RegExp(`data-acao="${a}" data-id="venc"`), a);
  toque(m, "rev-proc-cobrar", { id: "venc" });
  const novas = () => m.r('[...PV.itens.values()].filter(i => i.processo === "venc")');
  assert.equal(novas().length, 1);
  const [it] = novas();
  assert.deepEqual([it.titulo, it.lista, it.quem, it.processo], ["Cobrar Convênio: Reembolso", "aguardando", "Convênio", "venc"]);
  assert.equal(m.pr("venc").estado, "esperando", "o processo passa a esperar a resposta");
  assert.equal(m.r("__brindes").pop(), "Cobrança em Aguardando, de Convênio.");
  h = m.html();
  assert.match(h, /<span class="etq ver">cobrança criada<\/span>/);
  assert.ok(!h.includes('data-acao="rev-proc-cobrar" data-id="venc"'));
  toque(m, "rev-proc-cobrar", { id: "venc" });
  m.r("fecharFolha()");
  abrir(m);
  toque(m, "rev-proc-cobrar", { id: "venc" });
  assert.equal(novas().length, 1, "o segundo toque e a volta nao repetem a cobranca");
  toque(m, "rev-proc-cobrar", { id: "parado" });
  assert.equal(m.r('[...PV.itens.values()].find(i => i.processo === "parado").titulo'), "Cobrar: Conta", "sem com quem");
});

test("passo 6: Resolvido grava primeiro e so depois celebra (4, RESOLVIDO) com um brinde; Arquivar tem Desfazer; os dois saem da lista", () => {
  const m = carregar({ agoraEm: AGORA, processos: [PROC_VENCIDO, { id: "parado", titulo: "Conta", eventos: [{ id: "y", t: AGORA - 9 * DIA, texto: "liguei" }] }] });
  m.r('var __celebrou = []; celebrar = (n, o) => { __celebrou.push([n, (o && o.texto) || "", __gravou.length]); }');
  abrir(m);
  ir(m, 6);
  const brindes = m.r("__brindes.length");
  toque(m, "rev-proc-resolver", { id: "venc" });
  assert.equal(m.pr("venc").estado, "resolvido");
  assert.deepEqual(m.r("__celebrou"), [[4, "RESOLVIDO", 1]], "a celebracao vem depois de gravar");
  assert.equal(m.r("__brindes.length"), brindes + 1);
  assert.equal(m.r("__brindes").pop(), "Processo resolvido. Fica guardado em Resolvidos.");
  assert.ok(!m.html().includes('data-id="venc"'), "saiu da lista");
  toque(m, "rev-proc-arquivar", { id: "parado" });
  assert.equal(m.pr("parado").estado, "arquivado");
  assert.equal(m.r("__brindes").pop(), "Processo arquivado.");
  assert.match(m.html(), /Nenhum processo parado/);
  m.r("__desfazer()");
  assert.equal(m.pr("parado").estado, undefined, "Desfazer volta o estado de antes");
  assert.equal(m.r("folhaAtual.revisao && revSessao.passo"), 5, "continua no passo");
  assert.deepEqual(gravados(m, "processo").length, 3);
});

test("passo 5: a linha rapida poe o proximo passo na escala da vez (a regra da tela do plano) e o plano sai de 'sem proxima acao'", () => {
  const m = carregar({ agoraEm: AGORA, planos: [{ id: "parado", destino: "Mudar de casa", escalas: [{ id: "e1", nome: "Feita", feita: true }, { id: "e2", nome: "Caixas compradas", feita: false }] }] });
  abrir(m);
  let h = ir(m, 5);
  assert.match(h, /data-acao="abrir-plano" data-id="parado"/);
  assert.match(h, /<form class="rapido" data-form="rev-passo" data-plano="parado"/);
  assert.match(h, /<label class="rotulo" for="rev-passo-parado">Próximo passo<\/label>/);
  const campo = 'var __campo = { value: "  Comprar fita adesiva  " }; var __form = { dataset: { plano: "parado" }, querySelector: () => __campo };';
  m.r(campo);
  assert.equal(m.r('FORMS["rev-passo"](__form)'), "folha", "a pagina nao e refeita pelo formulario");
  const novo = m.r('[...PV.itens.values()].find(i => i.titulo === "Comprar fita adesiva")');
  assert.deepEqual([novo.lista, novo.plano, novo.escala], ["passo", "parado", "e2"], "na escala da vez, como na tela do plano");
  assert.equal(m.r("__campo.value"), "", "o campo esvazia: um segundo envio nao grava de novo");
  m.r('FORMS["rev-passo"](__form)');
  assert.equal(m.r('[...PV.itens.values()].filter(i => i.plano === "parado").length'), 1);
  h = m.html();
  assert.ok(!h.includes('data-acao="abrir-plano" data-id="parado"'), "saiu de Sem proxima acao");
  assert.match(h, /data-acao="vez-abrir" data-id="parado"/, "e chegou a vez dele");
  assert.match(m.r("__brindes").pop(), /^Passo novo em “Mudar de casa”\.$/);
  assert.equal(m.r("revSessao.passo"), 4);
});

test("sair pelo Abrir e voltar: revAbrir continua no mesmo passo, com as 3 importantes e as cobrancas guardadas", () => {
  const m = carregar({ agoraEm: AGORA, planos: [{ id: "parado", destino: "Plano parado", escalas: [] }],
    itens: [item("a"), item("b"), item("c"), item("d"), item("w", { lista: "aguardando", quem: "Ana" })] });
  abrir(m);
  ir(m, 4);
  toque(m, "rev-cobrar", { id: "w" });
  ir(m, 8);
  for (const id of ["a", "b", "c"]) toque(m, "rev-dia", { id, dia: "2026-12-14" });
  toque(m, "rev-voltar"); toque(m, "rev-voltar"); toque(m, "rev-voltar");
  assert.equal(m.r("revSessao.passo"), 4);
  toque(m, "abrir-plano", { id: "parado" });
  assert.deepEqual(m.r("[folhaAtual, T.planoAberto]"), [null, "parado"], "o plano abriu e a revisao saiu da tela");
  let h = abrir(m);
  assert.match(h, /Passo 5 de 9/, "volta no mesmo passo");
  h = ir(m, 8);
  assert.match(h, /3 de 3 escolhidas/);
  toque(m, "rev-dia", { id: "d", dia: "2026-12-14" });
  assert.equal(m.it("d").milhas, undefined, "o limite de 3 continua valendo");
  toque(m, "rev-voltar"); toque(m, "rev-voltar"); toque(m, "rev-voltar"); toque(m, "rev-voltar");
  assert.match(m.html(), /<span class="etq ver">cobrança criada<\/span>/);
  toque(m, "rev-cobrar", { id: "w" });
  assert.equal(m.r('[...PV.itens.values()].filter(i => i.titulo.startsWith("Cobrar")).length'), 1, "a cobranca nao se repete");
});

test("Recomecar (com confirmacao) volta ao passo 1 e esquece a sessao; a celebracao do passo 2 so uma vez por sessao", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("a"), item("f", { lista: "feito", feitoEm: AGORA - DIA })] });
  espiar(m);
  let h = abrir(m);
  assert.ok(!h.includes('data-acao="rev-recomecar"'), "no comeco, nada a recomecar");
  ir(m, 3);
  toque(m, "rev-voltar");
  m.r("fecharFolha()");
  h = abrir(m);
  assert.match(h, /data-acao="rev-recomecar"[^>]*>Recomeçar<\/button>/);
  ir(m, 8);
  toque(m, "rev-dia", { id: "a", dia: "2026-12-14" });
  assert.equal(m.r("__celebrou").length, 1, "voltar e passar de novo pelo passo 2 nao celebra de novo");
  toque(m, "rev-recomecar");
  assert.match(m.html(), /Recomeçar a revisão do passo 1\?/);
  assert.equal(m.r("revSessao.passo"), 7, "nada muda antes de confirmar");
  toque(m, "confirmar-ok");
  assert.deepEqual(m.r("[revSessao.passo, revSessao.semana.size, folhaAtual.revisao]"), [0, 0, true]);
  assert.match(m.html(), /Passo 1 de 9/);
  assert.equal(m.it("a").milhas, 500, "o que ja foi gravado continua");
  toque(m, "rev-proximo");
  assert.equal(m.r("__celebrou").length, 2, "uma sessao nova celebra de novo");
});

test("com a revisao em andamento, o Hoje e os Ajustes oferecem 'Continuar a revisão (passo N)'", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("a")] });
  const faixa = () => m.r(`hjRevisaoAtrasada(${AGORA})`);
  const ajustes = () => { m.semTrava(); m.r("ajAbrir()"); return m.html(); };
  assert.match(faixa(), /data-acao="revisao">Fazer agora<\/button>/);
  abrir(m);
  ir(m, 5);
  m.r("fecharFolha()");
  assert.match(faixa(), /<button type="button" class="bt" data-acao="revisao">Continuar a revisão \(passo 5\)<\/button>/);
  assert.match(ajustes(), /<button type="button" class="bt forte" data-acao="revisao">Continuar a revisão \(passo 5\)<\/button>/);
  m.r("fecharFolha()");
  abrir(m);
  ir(m, 9);
  toque(m, "rev-ok");
  assert.match(ajustes(), /data-acao="revisao">Fazer agora<\/button>/);
  assert.equal(m.r("revSessao"), null);
  assert.ok(m.r("AJUDA.revisao[1]").includes("Recomeçar"), "o ? da revisao explica continuar e recomecar");
});
