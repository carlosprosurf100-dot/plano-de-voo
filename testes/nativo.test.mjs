// Testes da ponte com o app Android (src/nativo.js) e do login entregue ao Android (src/nuvem.js).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function carregar() {
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, setInterval, clearInterval, Date, URLSearchParams, localStorage: guardaDeTeste() });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "recorrencia.js", "antecipados.js", "pagamentos.js", "financeiros.js", "listas.js", "compartilhar.js", "nativo.js", "lugar.js", "nuvem.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  return codigo => { const v = vm.runInContext(codigo, ctx); return Array.isArray(v) ? JSON.parse(JSON.stringify(v)) : v; };
}
function guardaDeTeste() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
const AGORA = new Date("2026-11-28T10:00").getTime();
function planejar(r, itens, respostas = []) {
  return JSON.parse(r(`JSON.stringify(planejarLembretes(${JSON.stringify(itens)}, ${AGORA}, new Map(), new Map(${JSON.stringify(respostas)})))`));
}

test("so entram lembretes futuros, abertos e de lista ativa", () => {
  const r = carregar();
  const itens = [
    { id: "a", titulo: "boleto", quando: "2026-11-28T15:30", lista: "proximas", feitoEm: null },
    { id: "b", titulo: "passou", quando: "2026-11-28T09:00", lista: "proximas", feitoEm: null },
    { id: "c", titulo: "feito", quando: "2026-11-29T09:00", lista: "proximas", feitoEm: 123 },
    { id: "d", titulo: "lixo", quando: "2026-11-29T09:00", lista: "lixo", feitoEm: null },
    { id: "e", titulo: "sem hora", quando: null, lista: "entrada", feitoEm: null },
  ];
  const plano = planejar(r, itens).lembretes;
  assert.deepEqual(plano.map(l => l.id), ["a"]);
  assert.equal(plano[0].quando, new Date("2026-11-28T15:30").getTime());
});

test("data sem hora vale as 9h do dia", () => {
  const r = carregar();
  const plano = planejar(r, [{ id: "x", titulo: "t", quando: "2026-11-29", lista: "entrada" }]).lembretes;
  assert.equal(plano[0].quando, new Date("2026-11-29T09:00").getTime());
});

test("em ordem de hora e no maximo 200 (o Android limita os alarmes)", () => {
  const r = carregar();
  const itens = Array.from({ length: 250 }, (_, k) => ({ id: "i" + k, titulo: "t", lista: "proximas",
    quando: new Date(AGORA + (250 - k) * 60000).toISOString().slice(0, 16) }));
  const plano = planejar(r, itens).lembretes;
  assert.equal(plano.length, 200);
  assert.ok(plano.every((l, k) => k === 0 || plano[k - 1].quando <= l.quando));
});

test("no app, o login e do Android: o banco usa a sessao que ele entrega", async () => {
  const r = carregar();
  const chamadas = [];
  r("var PlanoFalso = { sessao: async () => ({ entrou: true, usuario: 'u9', email: 'c@x.com' }), " +
    "enviarCodigo: async o => __ch.push(['codigo', o.email]), entrar: async o => __ch.push(['entrar', o.codigo]), sair: async () => __ch.push(['sair']) };");
  r("var __ch = []");
  const cliente = { from: () => ({ select() { return this; }, in() { return this; }, like() { return this; }, is() { return this; }, eq() { return this; }, not() { return this; }, limit() { return this; }, order() { return this; }, maybeSingle() { this.um = true; return this; }, then(ok) { return ok({ data: this.um ? null : [], error: null }); } }) };
  r("var __cl = null");
  const ctx = r("this");
  ctx.__cl = cliente;
  r("var B = criarBanco(__cl, { getItem: () => null, setItem() {} }, { sessao: sessaoNativa(PlanoFalso) });");
  await r("B.ligar(() => {})");
  assert.equal(r("PV.email"), "c@x.com");
  assert.equal(r("PV.precisaEntrar"), false);
  await r("B.enviarCodigo('c@x.com')");
  await r("B.sair()");
  assert.deepEqual(r("__ch").map(c => c[0]), ["codigo", "sair"]);
});

test("sem token no celular o pedido falha (nao vai sem login e volta vazio)", async () => {
  const r = carregar();
  r("var S = sessaoNativa({ configurar: async () => {}, token: async () => ({ token: null }) }, { url: 'u', chave: 'k' })");
  await assert.rejects(() => r("S.token()"));
  r("var S2 = sessaoNativa({ token: async () => ({ token: 'abc' }) })");
  assert.equal(await r("S2.token()"), "abc");
});

test("links do widget e dos atalhos viram a tela certa", () => {
  const r = carregar();
  r("var __ab = []; var folhaAtual = null; var TIPOS_DE_CAPTURA = [['entrada'],['hoje'],['lembrete'],['timer']];" +
    "abrirCaptura = t => __ab.push('captura:' + t); navegar = x => __ab.push('ir:' + x);");
  r("abrirLinkDoApp('planodevoo://captura?tipo=lembrete'); abrirLinkDoApp('planodevoo://captura?tipo=xyz'); abrirLinkDoApp('planodevoo://hoje'); abrirLinkDoApp('https://malicia.com/hoje')");
  assert.deepEqual(r("__ab"), ["captura:lembrete", "captura:entrada", "ir:hoje"]);
});

test("o icone Caixa de entrada abre a lista e fecha a folha que estiver aberta", () => {
  const r = carregar();
  r("var __ab = []; var folhaAtual = {}; fecharFolha = () => { __ab.push('fechou'); folhaAtual = null; }; navegar = x => __ab.push('ir:' + x);");
  r("abrirLinkDoApp('planodevoo://entrada')");
  assert.deepEqual(r("__ab"), ["fechou", "ir:entrada"]);
});

test("item que chegou pelo Compartilhar aparece na tela aberta (so com a conta pronta)", () => {
  const r = carregar();
  r("var __n = 0; Banco.voltouRede = () => { __n++; }; PV.pronto = false; aoChegarCompartilhado();");
  assert.equal(r("__n"), 0);
  r("PV.pronto = true; aoChegarCompartilhado();");
  assert.equal(r("__n"), 1);
});

test("links do titulo e da nota viram botoes: so https, sem repetir e sem a pontuacao do fim", () => {
  const r = carregar();
  assert.deepEqual(r("linksDoItem({ titulo: 'Olha https://a.com/x?y=1.', nota: '(https://b.com/z), https://a.com/x?y=1 http://c.com javascript:alert(1)' })"),
    ["https://a.com/x?y=1", "https://b.com/z"]);
  assert.deepEqual(r("linksDoItem({ titulo: 'nada' })"), []);
  const html = r("blocoLinks({ titulo: 'https://a.com/?q=\\'&x=1', nota: '' })");
  assert.ok(html.includes('rel="noopener"') && html.includes("&amp;x=1") && !html.includes("'&x"));
  assert.equal(r("blocoLinks({ titulo: 'nada' })"), "");
});

function comPluginFalso(r) {
  r("var __ag = []; paraHoje = () => []; desenhar = () => {}; var Cap = { fotos: null }; Banco.idsPendentes = () => ['x1'];" +
    "Nativo.P = { agendar: async o => __ag.push(o), timer: async () => {}, estado: async () => ({}), tocando: async () => ({ avisos: [] })," +
    " respostasPendentes: async () => ({ respostas: [] }) }; Nativo.respostasLidas = true; PV.pronto = true; PV.cfg = {};" +
    `PV.itens = new Map([['x1', { id: 'x1', titulo: 'boleto', lista: 'proximas', quando: '2099-01-01T10:00' }]]);`);
}

test("ao sair do app, avisa o Android na hora (sem esperar os 2 s) e diz o que esta na fila", () => {
  const r = carregar();
  comPluginFalso(r);
  aoMudarVisibilidadeNoApp(r, "hidden");
  const ag = r("__ag");
  assert.equal(ag.length, 1);
  assert.deepEqual(ag[0].pendentes, ["x1"]);
  assert.deepEqual(ag[0].lembretes.map(l => l.id), ["x1"]);
});

const varias = async (n = 8) => { for (let k = 0; k < n; k++) await new Promise(ok => setTimeout(ok, 0)); };
test("ao voltar ao app, reafirma o plano mesmo sem mudanca", async () => {
  const r = carregar();
  comPluginFalso(r);
  aoMudarVisibilidadeNoApp(r, "hidden");
  aoMudarVisibilidadeNoApp(r, "visible");
  await varias();
  aoMudarVisibilidadeNoApp(r, "hidden");
  assert.equal(r("__ag").length, 2);
});
function aoMudarVisibilidadeNoApp(r, estado) { r(`aoMudarVisibilidade(${JSON.stringify(estado)})`); }

function comFotoPendente(r, upload) {
  r("localStorage.setItem('pv:fotos-pendentes', JSON.stringify([{ item: 'x1', caminho: '/cache/compartilhados/a.png' }]));" +
    "var __salvos = []; Banco.item = it => __salvos.push(it); lerArquivoDoCelular = async c => ({ caminho: c });" +
    "PV.itens = new Map([['x1', { id: 'x1', titulo: 'print', lista: 'entrada', fotos: [] }]]); PV.pronto = true;");
  r("var Cap = { fotos: { upload: " + upload + " } }");
}

test("print compartilhado sem internet sobe quando a rede volta e entra no item", async () => {
  const r = carregar();
  comFotoPendente(r, "async b => ({ id: 'u1/f.png' })");
  await r("subirFotosPendentes()");
  assert.deepEqual(r("PV.itens.get('x1').fotos"), ["u1/f.png"]);
  assert.equal(r("__salvos.length"), 1);
  assert.equal(r("localStorage.getItem('pv:fotos-pendentes')"), "[]");
});

test("ainda sem internet, o print continua esperando", async () => {
  const r = carregar();
  comFotoPendente(r, "async () => { throw new Error('sem rede'); }");
  await r("subirFotosPendentes()");
  assert.equal(JSON.parse(r("localStorage.getItem('pv:fotos-pendentes')")).length, 1);
  assert.equal(r("__salvos.length"), 0);
});

test("item apagado antes de a foto subir: a pendencia some", async () => {
  const r = carregar();
  comFotoPendente(r, "async b => ({ id: 'u1/f.png' })");
  r("PV.itens = new Map()");
  await r("subirFotosPendentes()");
  assert.equal(r("localStorage.getItem('pv:fotos-pendentes')"), "[]");
});

/* ---- avisos insistentes ---- */
const PASSOU = "2026-11-28T09:50";
const base = (id, mais = {}) => Object.assign({ id, titulo: "t " + id, quando: PASSOU, lista: "proximas", feitoEm: null, criado: 1, alarme: "urgente" }, mais);

test("cada lembrete leva o plano, a hora como esta escrita e quando ela foi escolhida", () => {
  const { lembretes, vencidos } = planejar(carregar(), [base("a", { quando: "2026-11-28T15:30", marcas: { quando: 77 } }), base("b", { quando: "2026-11-29", alarme: undefined })]);
  assert.deepEqual(vencidos, []);
  assert.equal(lembretes[0].plano.passos.length, 14);
  assert.deepEqual([lembretes[0].quandoTexto, lembretes[0].alarme, lembretes[0].escolhido], ["2026-11-28T15:30", "urgente", 77]);
  assert.deepEqual([lembretes[1].quandoTexto, lembretes[1].alarme, lembretes[1].escolhido, lembretes[1].plano], ["2026-11-29", "um", 1, null]);
});

test("vencidos: ate 12 h, com sequencia, escolhidos antes da hora, abertos e sem resposta", () => {
  const { lembretes, vencidos } = planejar(carregar(), [base("ok"), base("um", { alarme: "um" }), base("sem", { alarme: undefined }), base("feita", { feitoEm: 5 }),
    base("lixo", { lista: "lixo" }), base("tarde", { criado: AGORA }), base("velha", { quando: "2026-11-27T21:59" }), base("quase", { quando: "2026-11-27T22:01" }), base("resp")],
  [["resp@" + PASSOU, {}]]);
  assert.deepEqual(lembretes, []);
  assert.deepEqual(vencidos.map(v => v.id), ["quase", "ok"]);
});

/* Um Android de mentira com uma sequencia tocando em a@PASSOU. */
function comAviso(r, item, { fresco = false, pendentes = [], leu = true } = {}) {
  r(`var __ch = []; var desenhar = () => {}; var paraHoje = () => []; var Cap = { fotos: null }; PV.pronto = true; PV.cfg = {}; PV.tipos = new Map(); PV.respostas = new Map();
    PV.itens = new Map(${JSON.stringify(item ? [["a", item]] : [])});
    var __fresco = ${fresco};
    Banco.idsPendentes = () => ${JSON.stringify(pendentes)}; Banco.dadosFrescos = () => __fresco;
    Banco.atualizar = async () => { __ch.push(["leu"]); __fresco = ${leu}; return ${leu}; };
    Nativo.respostasLidas = true;
    Nativo.P = { agendar: async o => __ch.push(["agendar", o.vencidos.map(v => v.id)]), timer: async () => {}, estado: async () => ({}),
      tocando: async () => ({ avisos: [{ item: "a", quando: "${PASSOU}", alarme: "urgente" }] }), respostasPendentes: async () => ({ respostas: [] }),
      parar: async o => __ch.push(["parar", o.chaves]), trocar: async o => __ch.push(["trocar", o.chave, o.lembrete && o.lembrete.alarme, !!(o.lembrete && o.lembrete.plano)]) };`);
}
const chamadas = r => r("__ch").filter(c => c[0] !== "agendar");

test("guardado velho e sem internet: nunca para a sequencia", async () => {
  for (const item of [null, base("a", { feitoEm: 5 }), base("a", { quando: "2026-11-28T11:00" })]) {
    const r = carregar();
    comAviso(r, item, { leu: false });
    await r("conciliarNoAparelho()");
    assert.deepEqual(chamadas(r), [["leu"]]);
  }
});

test("com o banco recem-lido, para; sem mudanca, segue e nem le de novo se ja estava fresco", async () => {
  let r = carregar();
  comAviso(r, base("a", { feitoEm: 5 }));
  await r("conciliarNoAparelho()");
  assert.deepEqual(chamadas(r), [["leu"], ["parar", ["a@" + PASSOU]]]);
  r = carregar();
  comAviso(r, base("a"), { fresco: true });
  await r("conciliarNoAparelho()");
  assert.deepEqual(chamadas(r), []);
});

test("mudanca feita aqui sem internet para na hora", async () => {
  const r = carregar();
  comAviso(r, base("a", { feitoEm: 5 }), { leu: false, pendentes: ["a"] });
  await r("conciliarNoAparelho()");
  assert.deepEqual(chamadas(r).filter(c => c[0] === "parar"), [["parar", ["a@" + PASSOU]]]);
});

test("trocar o aviso da tarefa troca a sequencia; para 'um aviso so', o plano vai vazio", async () => {
  let r = carregar();
  comAviso(r, base("a", { alarme: "lembrete" }), { fresco: true });
  await r("conciliarNoAparelho()");
  assert.deepEqual(chamadas(r), [["trocar", "a@" + PASSOU, "lembrete", true]]);
  r = carregar();
  comAviso(r, base("a", { alarme: "um" }), { fresco: true });
  await r("conciliarNoAparelho()");
  assert.deepEqual(chamadas(r), [["trocar", "a@" + PASSOU, "um", false]]);
});

test("erro ou falta de resposta do Android nao derruba a pagina", async () => {
  const r = carregar();
  comAviso(r, base("a"), { fresco: true });
  r("Nativo.P.tocando = async () => { throw new Error('x'); }");
  await r("conciliarNoAparelho()");
  assert.equal(r("pararNoAparelho('k')"), undefined);
  r("Nativo.P = null");
  await r("conciliarNoAparelho()");
  assert.equal(r("pararNoAparelho('k')"), undefined);
});

test("nada e agendado antes de ler as respostas dadas na notificacao", async () => {
  const r = carregar();
  comAviso(r, base("a"), { fresco: true });
  r("Nativo.respostasLidas = false; Nativo.ultimo = ''; enviarAoAndroid();");
  await varias();
  assert.deepEqual(r("__ch"), []);
  r("var __dadas = null; Banco.respostasDoAparelho = l => { __dadas = l.map(x => x.item); }; Nativo.P.respostasPendentes = async () => ({ respostas: [{ item: 'a' }] });");
  await r("lerRespostasDoAparelho()");
  assert.deepEqual(r("__dadas"), ["a"]);
  r("enviarAoAndroid()");
  await varias();
  assert.equal(r("__ch").filter(c => c[0] === "agendar").length, 1);
});

test("se a leitura das respostas falhar, os alarmes continuam sendo agendados", async () => {
  const r = carregar();
  comAviso(r, base("a"), { fresco: true });
  r("Nativo.respostasLidas = false; Nativo.P.respostasPendentes = async () => { throw new Error('x'); };");
  await r("lerRespostasDoAparelho()");
  assert.equal(r("Nativo.respostasLidas"), true);
});

test("ao voltar ao app, le as respostas de novo antes de agendar", async () => {
  const r = carregar();
  comAviso(r, base("a"), { fresco: true });
  r("subirFotosPendentes = () => {}; var __leu = 0; Banco.respostasDoAparelho = () => { __leu++; }; aoMudarVisibilidade('visible');");
  assert.equal(r("Nativo.respostasLidas"), false);
  await varias();
  assert.equal(r("__leu"), 1);
  assert.equal(r("Nativo.respostasLidas"), true);
});

test("resposta na notificacao com o app aberto: muda a tela e le o banco", async () => {
  const r = carregar();
  comAviso(r, base("a"), { fresco: true });
  r("var __dadas = null, __rede = 0; Banco.respostasDoAparelho = l => { __dadas = l.length; }; Banco.voltouRede = () => { __rede++; }; aoResponderNaNotificacao({ respostas: [{}, {}] });");
  assert.deepEqual(r("[__dadas, __rede]"), [2, 1]);
  r("PV.pronto = false; aoResponderNaNotificacao({}); ");
  assert.deepEqual(r("[__dadas, __rede]"), [0, 1]);
});

test("tocar na notificacao abre a ficha da tarefa; se ela nao existe mais, abre Hoje", () => {
  const r = carregar();
  r("var __ab = []; var folhaAtual = null; abrirEdicao = id => __ab.push('ficha:' + id); navegar = x => __ab.push('ir:' + x); brinde = () => {}; acharItem = id => PV.itens.get(id); PV.pronto = true; PV.itens = new Map([['a-b', { id: 'a-b' }]]);");
  r("abrirLinkDoApp('planodevoo://item?id=a-b'); abrirLinkDoApp('planodevoo://item?id=sumiu'); abrirLinkDoApp('planodevoo://item');");
  assert.deepEqual(r("__ab"), ["ficha:a-b", "ir:hoje", "ir:hoje"]);
});

/* ---- links de acao: abrir a folha certa e calar o aviso ---- */
const Q = "2026-12-10T15:00";
function comPedido(r, item = { id: "x1", titulo: "boleto", quando: Q }) {
  r(`var __ab = [], __resp = [], __para = [], __brindes = []; var folhaAtual = null; var fecharFolha = () => { folhaAtual = null; };
     var navegar = x => __ab.push('ir:' + x); var brinde = t => __brindes.push(t); var acharItem = id => PV.itens.get(id);
     var abrirEdicao = id => __ab.push('ficha:' + id); var abrirAgora = id => __ab.push('agora:' + id); var abrirQuando = id => __ab.push('quando:' + id);
     var abrirTempo = t => __ab.push('tempo:' + t.item + ':' + t.sub + ':' + t.titulo); var abrirFimDeBloco = (d, b) => __ab.push('bloco:' + d + ':' + b);
     Banco.resposta = o => __resp.push(o.item + '@' + o.quando + '=' + o.resposta); Nativo.P = { parar: async o => __para.push(o.chaves[0]) };
     var tempoPendente = 'velho'; var __parouT = 0; var pararTimer = () => { __parouT++; PV.cfg = Object.assign({}, PV.cfg, { timer: null }); };
     PV.cfg = {}; PV.respostas = new Map(); PV.itens = new Map([[${JSON.stringify(item.id)}, ${JSON.stringify(item)}]]); PV.pronto = false;`);
}
test("pedido espera os dados e abre a folha certa", () => {
  const r = carregar();
  comPedido(r);
  r(`Nativo.link = "planodevoo://item?id=x1&acao=agora&q=${Q}"; tentarPendentes();`);
  assert.deepEqual(r("__ab"), []);
  r("PV.pronto = true; tentarPendentes();");
  assert.deepEqual(r("__ab"), ["agora:x1"]);
  r(`abrirLinkDoApp("planodevoo://item?id=x1&acao=quando&q=${Q}"); abrirLinkDoApp("planodevoo://item?id=x1&acao=fim-timer")`);
  assert.deepEqual(r("__ab").slice(1), ["quando:x1", "tempo:x1:null:boleto"]);
});

test("visto so com o mesmo quando e sem resposta", () => {
  const r = carregar();
  comPedido(r);
  r(`PV.pronto = true; abrirLinkDoApp("planodevoo://item?id=x1&acao=agora&q=${Q}")`);
  assert.deepEqual([r("__resp"), r("__para")], [[`x1@${Q}=visto`], [`x1@${Q}`]]);
  r(`PV.itens.get("x1").quando = "2026-12-10T18:00"; abrirLinkDoApp("planodevoo://item?id=x1&acao=agora&q=${Q}")`);  // adiada em outro lugar
  assert.equal(r("__resp").length, 1);
  assert.equal(r("__ab").length, 2);  // a folha abriu mesmo assim
  r(`PV.itens.get("x1").quando = "${Q}"; PV.respostas.set("x1@${Q}", {}); abrirLinkDoApp("planodevoo://item?id=x1&acao=agora&q=${Q}")`);  // ja respondido
  assert.equal(r("__resp").length, 1);
  r(`PV.respostas = new Map(); abrirLinkDoApp("planodevoo://item?id=x1&acao=agora")`);  // sem q
  assert.equal(r("__resp").length, 1);
  r(`abrirLinkDoApp("planodevoo://item?id=x1&q=${Q}")`);  // sem acao: so abre a ficha
  assert.equal(r("__resp").length, 1);
});

test("fim-timer com o timer vencido ainda na pagina: gasta o timer, sem segundo Tempo!", () => {
  const r = carregar();
  comPedido(r);
  r(`PV.pronto = true; PV.cfg = { timer: { fim: 1, titulo: "boleto", item: "x1", sub: null } }; abrirLinkDoApp("planodevoo://item?id=x1&acao=fim-timer")`);
  assert.deepEqual([r("__ab"), r("__parouT"), r("tempoPendente"), r("PV.cfg.timer")], [["tempo:x1:null:boleto"], 1, null, null]);
});

test("link de um passo antigo (sub, do 4.2): abre a ficha do passo convertido, ou a da tarefa; sem sub, o Tempo! de sempre", () => {
  const r = carregar();
  comPedido(r, { id: "x1", titulo: "boleto", quando: Q });
  r(`PV.pronto = true; abrirLinkDoApp("planodevoo://item?id=x1&acao=fim-timer&sub=s1"); abrirLinkDoApp("planodevoo://item?id=x1&sub=s1")`);
  assert.deepEqual(r("__ab"), ["ficha:x1", "ficha:x1"], "o passo antigo nao foi convertido: a ficha da tarefa");
  r(`PV.itens.set("p-x1-s1", { id: "p-x1-s1", titulo: "pagar", pai: "x1", ordem: 0, lista: "proximas" }); abrirLinkDoApp("planodevoo://item?id=x1&acao=fim-timer&sub=s1")`);
  r(`location = { hash: "#item=x1&acao=fim-timer&sub=s1" }; T = { rota: "hoje" }; history = { replaceState() {} }; var escreverNoHistorico = f => f(), acertarEndereco = () => {}; lerItemDoEndereco()`);
  r(`abrirLinkDoApp("planodevoo://item?id=x1&acao=fim-timer")`);
  assert.deepEqual(r("__ab").slice(2), ["ficha:p-x1-s1", "ficha:p-x1-s1", "tempo:x1:null:boleto"], "convertido: a ficha do passo, pelo app e pelo #item= do PC");
  assert.equal(r("__parouT"), 0);
});

test("fim-timer de tarefa ja feita: abre a ficha, sem Tempo!", () => {
  const r = carregar();
  comPedido(r, { id: "x1", titulo: "boleto", quando: Q, feitoEm: 5 });
  r(`PV.pronto = true; abrirLinkDoApp("planodevoo://item?id=x1&acao=fim-timer")`);
  assert.deepEqual(r("__ab"), ["ficha:x1"]);
});

test("link velho de fim-timer nao para um timer mais novo", () => {
  const r = carregar();
  comPedido(r, { id: "x1", titulo: "boleto", quando: Q, subtarefas: [{ id: "s1", texto: "pagar", feito: null }] });
  // o mesmo passo, religado depois (Mais 5 min): o timer novo ainda corre
  r(`PV.pronto = true; PV.cfg = { timer: { fim: Date.now() + 600000, titulo: "boleto › pagar", item: "x1", sub: "s1" } }; abrirLinkDoApp("planodevoo://item?id=x1&acao=fim-timer&sub=s1")`);
  assert.deepEqual([r("__parouT"), r("tempoPendente"), r("PV.cfg.timer.fim > Date.now()")], [0, "velho", true]);
  // a tarefa inteira, com um timer vencido de um passo: nao e o mesmo timer
  r(`PV.cfg = { timer: { fim: 1, titulo: "boleto › pagar", item: "x1", sub: "s1" } }; abrirLinkDoApp("planodevoo://item?id=x1&acao=fim-timer")`);
  assert.equal(r("__parouT"), 0);
  // o mesmo item, o mesmo passo e vencido: esse sim e gasto
  r(`abrirLinkDoApp("planodevoo://item?id=x1&acao=fim-timer&sub=s1")`);
  assert.deepEqual([r("__parouT"), r("tempoPendente"), r("PV.cfg.timer")], [1, null, null]);
  assert.deepEqual(r("__ab"), ["ficha:x1", "tempo:x1:null:boleto", "ficha:x1"]);
});

test("link de acao de tarefa ja feita abre a ficha", () => {
  const r = carregar();
  comPedido(r, { id: "x1", titulo: "boleto", quando: Q, feitoEm: 5 });
  r(`PV.pronto = true; abrirLinkDoApp("planodevoo://item?id=x1&acao=agora&q=${Q}"); abrirLinkDoApp("planodevoo://item?id=x1&acao=quando&q=${Q}")`);
  r(`location = { hash: "#item=x1&acao=agora" }; T = { rota: "hoje" }; history = { replaceState() {} }; var escreverNoHistorico = f => f(), acertarEndereco = () => {}; lerItemDoEndereco()`);
  assert.deepEqual(r("__ab"), ["ficha:x1", "ficha:x1", "ficha:x1"]);
});

test("link do bloco abre o Hoje e a folha do fim de bloco", () => {
  const r = carregar();
  comPedido(r);
  r(`PV.pronto = true; abrirLinkDoApp("planodevoo://bloco?dia=2026-12-10&id=h0700"); abrirLinkDoApp("planodevoo://bloco?dia=amanha&id=h0700")`);
  assert.deepEqual(r("__ab"), ["ir:hoje", "bloco:2026-12-10:h0700", "ir:hoje"]);
});

test("link antigo sem acao abre a ficha como antes", () => {
  const r = carregar();
  comPedido(r);
  r(`PV.pronto = true; abrirLinkDoApp("planodevoo://item?id=x1")`);
  assert.deepEqual([r("__ab"), r("__resp")], [["ficha:x1"], []]);
  r(`location = { hash: "#item=x1&acao=quando&q=${Q}" }; T = { rota: "hoje" }; history = { replaceState() {} }; var escreverNoHistorico = f => f(), acertarEndereco = () => {}; lerItemDoEndereco()`);
  assert.deepEqual(r("__ab").slice(1), ["quando:x1"]);
});

test("envia timer com item e sub, e os fins de bloco; sem o metodo blocos nao quebra", async () => {
  const r = carregar();
  comPluginFalso(r);
  r("var __t = [], __b = []; PV.cfg = { timer: { fim: Date.now() + 600000, titulo: 'tt', item: 'x1', sub: 's2' } };" +
    "Nativo.P.timer = async o => __t.push(o); Nativo.P.blocos = async o => __b.push(o); Nativo.ultimo = ''; enviarAoAndroid();");
  assert.deepEqual([r("__t")[0].item, r("__t")[0].sub], ["x1", "s2"]);
  assert.ok(Array.isArray(r("__b")[0].fins));
  r("enviarAoAndroid()");  // igual: marca evita repetir
  assert.equal(r("__b").length, 1);
  r("PV.cfg = {}; enviarAoAndroid()");  // o timer mudou: reenvia
  assert.equal(r("__b").length, 2);
  r("delete Nativo.P.blocos; Nativo.ultimo = ''; enviarAoAndroid()");  // app 1.5
  assert.equal(r("__ag").length, 3);
  r("Nativo.P.blocos = () => { throw new Error('x'); }; Nativo.ultimo = ''; enviarAoAndroid()");
  assert.equal(r("__ag").length, 4);
});

test("cartao de ajustes explica o que impede o aviso de tocar", () => {
  const r = carregar();
  r("var ajuda = () => ''; Nativo.P = {}; var __ok = { notificacoes: true, alarmesExatos: true, bateriaLivre: true, canalAvisos: true, alarmesNoNaoPerturbe: true, silencioTotal: false };");
  const com = mudanca => r(`(() => { Nativo.estado = Object.assign({}, __ok, ${JSON.stringify(mudanca)}); return blocoAjustesDoCelular(); })()`);
  assert.equal(com({}), "");
  assert.match(com({ canalAvisos: false }), /data-qual="canal"/);
  assert.match(com({ alarmesNoNaoPerturbe: false }), /data-qual="naoperturbe"/);
  assert.match(com({ silencioTotal: true }), /Silêncio total/);
  const h = com({ bateriaLivre: false });
  assert.match(h, /data-qual="telabloqueada"/);
  assert.match(h, /Forçar parada/);
  assert.match(h, /data-acao="nativo-dispensar"/);
});

/* ---- achados da revisao de 30/11 ---- */
test("sem internet e com aviso tocando: tenta ler o banco no maximo uma vez a cada 30 s", async () => {
  const r = carregar();
  comAviso(r, base("a"), { leu: false });
  for (let k = 0; k < 6; k++) await r("conciliarNoAparelho()");
  assert.equal(r("__ch").filter(c => c[0] === "leu").length, 1);
  r("Nativo.tentouLerEm -= 31000");
  await r("conciliarNoAparelho()");
  assert.equal(r("__ch").filter(c => c[0] === "leu").length, 2);
  r("subirFotosPendentes = () => {}; aoMudarVisibilidade('visible');");  // voltou ao app: vale tentar ja
  await r("conciliarNoAparelho()");
  assert.equal(r("__ch").filter(c => c[0] === "leu").length, 3);
});

test("o ciclo completo sem internet (le, redesenha, agenda, confere) nao vira repeticao sem fim", async () => {
  const r = carregar();
  comAviso(r, base("a"), { leu: false });
  // leitura que falha redesenha a tela, e cada desenho agenda outra conferencia (aqui, sem os 2 s de espera)
  r("var setTimeoutReal = setTimeout; setTimeout = (f) => setTimeoutReal(f, 0); var __n = 0;" +
    "Banco.atualizar = async () => { __n++; if (__n < 50) avisarAndroid(); return false; }; avisarAndroid();");
  await varias(60);
  assert.equal(r("__n"), 1);
});

test("a pagina diz ao Android se ja leu o banco desde que o app abriu ou voltou", async () => {
  const r = carregar();
  comAviso(r, base("a"), { fresco: true });
  r("var __leu = []; Nativo.P.agendar = async o => __leu.push(o.leuBanco); Nativo.voltouEm = 5000; PV.leuEm = 4000; enviarAoAndroid();");
  r("PV.leuEm = 6000; enviarAoAndroid();");
  assert.deepEqual(r("__leu"), [false, true]);
  r("subirFotosPendentes = () => {}; aoMudarVisibilidade('visible');");
  await varias();
  r("enviarAoAndroid()");
  assert.equal(r("__leu").at(-1), false);
});

test("canal dos avisos desligado: o cartao nao pode ser dispensado", () => {
  const r = carregar();
  r("var ajuda = () => ''; Nativo.P = {}; ACOES_NATIVAS['nativo-dispensar'] && localStorage.setItem('pv:ajustes-dispensado', String(Date.now()));");
  const com = mudanca => r(`(() => { Nativo.estado = Object.assign({ notificacoes: true, alarmesExatos: true, bateriaLivre: true, canalAvisos: true }, ${JSON.stringify(mudanca)}); return blocoAjustesDoCelular(); })()`);
  assert.equal(com({ bateriaLivre: false }), "");  // dispensado ha pouco
  assert.match(com({ canalAvisos: false }), /data-qual="canal"/);
  assert.doesNotMatch(com({ canalAvisos: false }), /nativo-dispensar/);
});

/* ---------- #item=<id>: o aviso do PC abre a tarefa no site ---------- */
test("#item=<id>: lê só um id limpo; o resto é ignorado sem erro", () => {
  const r = carregar();
  const id = h => r(`pedidoDoEndereco(${JSON.stringify(h)})?.id ?? null`);
  assert.equal(id("#item=voz-1a2b"), "voz-1a2b");
  assert.equal(id("#item=a%2Db"), "a-b");
  for (const ruim of ["#hoje", "#item=", "#item=%E0%A4%A", "#item=%3Cscript%3E", "item=x", "#item=a&b=c", "", null]) assert.equal(id(ruim), null, String(ruim));
});

test("pedido do endereco com e sem acao", () => {
  const r = carregar();
  const ped = h => JSON.parse(r(`JSON.stringify(pedidoDoEndereco(${JSON.stringify(h)}))`));
  assert.deepEqual(ped("#item=a"), { id: "a", acao: null, q: null, sub: null, dias: null });
  assert.deepEqual(ped("#item=a%20b&acao=agora&q=2026-12-10T15:00"), null);  // id com espaco e recusado
  assert.deepEqual(ped("#item=a-b&acao=agora&q=2026-12-10T15:00"), { id: "a-b", acao: "agora", q: "2026-12-10T15:00", sub: null, dias: null });
  assert.deepEqual(ped("#item=a&q=2026-12-10&sub=s1&acao=quando"), { id: "a", acao: "quando", q: "2026-12-10", sub: "s1", dias: null });
  assert.equal(ped("#item=a&acao=apagar").acao, null);
  assert.equal(ped("#item=a&q=amanha").q, null);
  assert.equal(ped("#item=a&sub=%3Cb%3E").sub, null);
  assert.equal(ped("#item=<script>"), null);
  assert.equal(ped("#hoje"), null);
  assert.deepEqual(ped("#item=a&acao=fim-timer"), { id: "a", acao: "fim-timer", q: null, sub: null, dias: null });
});

test("lerPedido valida id, acao, q e sub", () => {
  const r = carregar();
  const ped = s => JSON.parse(r(`JSON.stringify(lerPedido(new URLSearchParams(${JSON.stringify(s)})))`));
  assert.deepEqual(ped("id=a%20b&acao=agora&q=2026-12-10T15:00"), null);
  assert.deepEqual(ped("id=x1&acao=quando&q=2026-12-10T15:00&sub=p.2"), { id: "x1", acao: "quando", q: "2026-12-10T15:00", sub: "p.2", dias: null });
  assert.equal(ped(""), null);
  assert.equal(ped("id=x&q=2026-12-10T15:00:00").q, null);
  assert.deepEqual(r("ACOES_DO_LINK"), ["agora", "quando", "fim-timer", "adiar-aviso"]);
});

test("link do bloco valida dia e id", () => {
  const r = carregar();
  const b = s => JSON.parse(r(`JSON.stringify(blocoDoLink(new URLSearchParams(${JSON.stringify(s)})))`));
  assert.deepEqual(b("dia=2026-12-10&id=h0700"), { dia: "2026-12-10", id: "h0700" });
  for (const ruim of ["dia=2026-12-10", "id=h0700", "dia=amanha&id=h0700", "dia=2026-12-10&id=h700", "dia=2026-12-10&id=bloco", "dia=2026-12-10T10:00&id=h0700", ""]) assert.equal(b(ruim), null, ruim);
});

test("#item=<id>: espera os dados e a conta, abre a ficha uma vez só; tarefa sumida avisa e fica no Hoje", () => {
  const r = carregar();
  r(`var folhaAtual = null, __abriu = [], __foi = [], __brindes = [];
     var abrirEdicao = id => { __abriu.push(id); }; var fecharFolha = () => { folhaAtual = null; };
     var navegar = rota => { __foi.push(rota); }; var brinde = t => { __brindes.push(t); };
     var acharItem = id => PV.itens.get(id);
     PV.itens.set("a", { id: "a" });`);
  r('Nativo.itemDoEndereco = { id: "a", acao: null, q: null, sub: null }; PV.pronto = false; abrirItemDoEndereco()');
  r("PV.pronto = true; PV.precisaEntrar = true; abrirItemDoEndereco()");
  assert.deepEqual(r("__abriu"), []);
  r("PV.precisaEntrar = false; abrirItemDoEndereco(); abrirItemDoEndereco()");
  assert.deepEqual(r("__abriu"), ["a"]);
  r('Nativo.itemDoEndereco = { id: "sumiu", acao: null, q: null, sub: null }; abrirItemDoEndereco()');
  assert.deepEqual([r("__abriu").length, r("__foi"), r("__brindes").length], [1, ["hoje"], 1]);
});

/* ---------- avisos antes da tarefa ---------- */
test("planejar inclui os avisos antes", () => {
  const r = carregar();
  const itens = [base("a", { quando: "2026-12-20T15:00", avisarAntes: [10] })];
  const { lembretes, vencidos } = planejar(r, itens);
  assert.deepEqual(vencidos, []);
  assert.deepEqual(lembretes.map(l => [l.id, l.tarefa, l.quandoTexto]),
    [["a:av10:2026-12-20T15:00", "a", "2026-12-10T15:00"], ["a", undefined, "2026-12-20T15:00"]]);
  // as respostas chegam ate os avisos: o atual adiado volta a tocar no novo dia
  const adiado = planejar(r, [base("b", { quando: "2026-12-05T15:00", avisarAntes: [10] })],
    [["b:av10:2026-12-05T15:00@2026-11-25T15:00", { resposta: "adiado", ate: "2026-11-29T15:00" }]]);
  assert.deepEqual(adiado.lembretes.map(l => l.quandoTexto), ["2026-11-29T15:00", "2026-12-05T15:00"]);
});

test("duzentos alarmes no total", () => {
  const itens = Array.from({ length: 150 }, (_, k) => base("i" + k, { quando: new Date(Date.UTC(2026, 11, 10, 12, k)).toISOString().slice(0, 16), avisarAntes: [1] }));
  const { lembretes } = planejar(carregar(), itens);
  assert.equal(lembretes.length, 200);
  assert.equal(lembretes.filter(l => l.tarefa).length, 150, "os avisos sao os mais proximos");
  assert.ok(lembretes.every((l, k) => k === 0 || lembretes[k - 1].quando <= l.quando));
});

test("o app agenda o aviso antes e cala, sem trocar, o que perdeu o objeto", async () => {
  const r = carregar();
  comAviso(r, base("a", { quando: "2099-03-20T10:00", avisarAntes: [5], alarme: "lembrete" }), { fresco: true });
  r(`var __ag = []; Nativo.P.agendar = async o => __ag.push(o); Nativo.P.tocando = async () => ({ avisos: [
    { item: "a:av5:2099-03-20T10:00", quando: "2099-03-15T10:00", alarme: "urgente", tarefa: "a", dias: 5, ancora: "2099-03-20T10:00" },
    { item: "a:av10:2099-03-20T10:00", quando: "2099-03-10T10:00", alarme: "urgente", tarefa: "a", dias: 10, ancora: "2099-03-20T10:00" }] });
    Nativo.ultimo = ""; enviarAoAndroid();`);
  await varias();
  assert.deepEqual(r("__ag")[0].lembretes.map(l => l.id), ["a:av5:2099-03-20T10:00", "a"]);
  assert.deepEqual(chamadas(r), [["parar", ["a:av10:2099-03-20T10:00@2099-03-10T10:00"]]]);
});

test("link adiar-aviso le dias", () => {
  const r = carregar();
  const ped = s => JSON.parse(r(`JSON.stringify(lerPedido(new URLSearchParams(${JSON.stringify(s)})))`));
  assert.deepEqual(ped("id=x1&acao=adiar-aviso&q=2026-12-10T15:00&dias=10"),
    { id: "x1", acao: "adiar-aviso", q: "2026-12-10T15:00", sub: null, dias: 10 });
  for (const ruim of ["", "abc", "1.5", "-1", "1000"]) assert.equal(ped("id=x1&acao=adiar-aviso&dias=" + ruim).dias, null, ruim);
});

test("link adiar-aviso abre o adiar sem marcar visto", () => {
  const r = carregar();
  comPedido(r);
  r("var __tem = true; var abrirAdiarAviso = id => { if (__tem) __ab.push('adiar:' + id); return __tem; };");
  const link = `planodevoo://item?id=x1&acao=adiar-aviso&q=${Q}&dias=10`;  // q igual ao quando: mesmo assim nao e visto
  r(`Nativo.link = "${link}"; tentarPendentes();`);
  assert.deepEqual(r("__ab"), [], "espera os dados");
  r("PV.pronto = true; tentarPendentes();");
  assert.deepEqual([r("__ab"), r("__resp"), r("__para")], [["adiar:x1"], [], []]);
  r(`__tem = false; abrirLinkDoApp("${link}")`);  // nao ha mais aviso: a ficha
  assert.deepEqual([r("__ab"), r("__resp")], [["adiar:x1", "ficha:x1"], []]);
  r(`__tem = true; PV.itens.get("x1").feitoEm = 5; abrirLinkDoApp("${link}")`);  // ja concluida: a ficha
  assert.deepEqual(r("__ab").slice(2), ["ficha:x1"]);
});
