// A aba Acoes (src/telas-acoes.js): Todas · Proximas · Aguardando · Um dia · Com IA · Matriz, a folha Filtrar e as pilulas
// dos filtros ligados. As assercoes de tela de filtros, todas, quem e lugares do 3.0 vem para ca, com os nomes de sempre
// (passaNosFiltros, filtrosLigados, filtroQuem, fileiraQuem...); a aba Com IA e a matriz desenhada tambem.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia
/* uma tarefa solta de plano (o apoio poe as de teste num plano, como passos) */
const tarefa = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
const com = (its = [], planos = []) => {
  const m = carregar({ agoraEm: AGORA, itens: its.map(i => tarefa(i.id, i)), planos });
  m.r('T.rota = "acoes"');
  return m;
};
const tela = m => m.r("telaAcoes()");
const acao = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
const linha = (m, form, t) => m.r(`FORMS[${J(form)}]({ querySelector: () => ({ value: ${J(t)} }) })`);
const tem = (h, id) => h.includes(`data-id="${id}"`) || h.includes(`>${id}<`);
const sub = (m, s) => m.r(`T.subs.acoes = ${J(s)}`);
/* a pilula de um filtro ligado: o texto, e o ✕ que o tira */
const ligada = t => `aria-label="Tirar o filtro ${t}"`;
const IA = { ia: { estado: "com", agente: "Claude" } };
const IAE = (estado, mais = {}) => ({ estado, agente: "Claude", link: "", pedido: "Faça isto", ajustes: [], desde: 1000, ...mais });

/* ---------- filtros (filtros.test.mjs do 3.0) ---------- */
const F0 = { hora: "", data: "", rota: "", ctx: "", quem: "", lista: "" };
const passa = (m, id, f) => m.r(`passaNosFiltros(PV.itens.get(${J(id)}), ${J(Object.assign({}, F0, f))})`);
const mundo = () => com([
  { id: "hora", quando: "2026-12-11T09:00", rota: "trabalho" },
  { id: "dia", dia: "2026-12-12", rota: "financeiro" },
  { id: "prazo", prazo: "2026-12-20T18:00" },
  { id: "nada" },
  { id: "doplano", plano: "p1" },
  { id: "comia", ...IA, contexto: "pc", contextos: ["pc"] },
], [{ id: "p1", rota: "saude", destino: "Plano" }]);
const FIN = 'PV.cfg = { "rota.financeiro": { nome: "Financeiro", peso: 2, ordem: 5, subs: [] } }';
const proximas = m => { sub(m, "proximas"); return m; };

test("passaNosFiltros: sem filtro passa tudo", () => {
  const m = mundo();
  for (const id of ["hora", "dia", "prazo", "nada", "doplano", "comia"]) assert.equal(passa(m, id, {}), true, id);
});

test("passaNosFiltros: filtros combinados - Com data e Financeiro mostra so as financeiras com data", () => {
  const m = mundo(); m.r(FIN);
  const f = { data: "com", rota: "financeiro" };
  assert.equal(passa(m, "dia", f), true);
  assert.equal(passa(m, "prazo", f), false, "tem data mas nao e financeira");
  assert.equal(passa(m, "nada", f), false);
  m.r('PV.itens.set("fin2", novoItem({ id: "fin2", titulo: "x", lista: "proximas", rota: "financeiro" }))');
  assert.equal(passa(m, "fin2", f), false, "financeira sem data");
  assert.equal(passa(m, "fin2", { rota: "financeiro" }), true);
});

test("passaNosFiltros: Sem categoria nao confunde com a rota herdada do plano", () => {
  const m = mundo(); m.r(FIN);
  assert.equal(passa(m, "doplano", { rota: "sem" }), false, "a rota vem do plano");
  assert.equal(passa(m, "doplano", { rota: "saude" }), true);
  assert.equal(passa(m, "nada", { rota: "sem" }), true);
  assert.equal(passa(m, "hora", { rota: "sem" }), false);
  assert.equal(passa(m, "hora", { rota: "trabalho" }), true);
});

test("passaNosFiltros: Com horario so conta o quando; Com data conta quando, dia e prazo", () => {
  const m = mundo();
  assert.equal(passa(m, "hora", { hora: "com" }), true);
  assert.equal(passa(m, "prazo", { hora: "com" }), false, "prazo com hora nao e horario");
  assert.equal(passa(m, "dia", { hora: "com" }), false);
  assert.equal(passa(m, "nada", { hora: "sem" }), true);
  assert.equal(passa(m, "prazo", { hora: "sem" }), true);
  assert.equal(passa(m, "hora", { hora: "sem" }), false);
  for (const id of ["hora", "dia", "prazo"]) assert.equal(passa(m, id, { data: "com" }), true, id);
  assert.equal(passa(m, "nada", { data: "com" }), false);
  assert.equal(passa(m, "nada", { data: "sem" }), true);
  assert.equal(passa(m, "prazo", { data: "sem" }), false);
});

test("passaNosFiltros: lugar e quem faz", () => {
  const m = mundo();
  assert.equal(passa(m, "comia", { ctx: "pc" }), true);
  assert.equal(passa(m, "comia", { ctx: "casa" }), false);
  assert.equal(passa(m, "nada", { ctx: "pc" }), false, "sem lugar nao entra quando ha lugar escolhido");
  assert.equal(passa(m, "comia", { quem: "ia" }), true);
  assert.equal(passa(m, "nada", { quem: "ia" }), false);
  assert.equal(passa(m, "nada", { quem: "eu" }), true);
  assert.equal(passa(m, "comia", { quem: "eu" }), false);
});

test("passaNosFiltros: rota ou local apagado vale como Todas ou Qualquer, e a tela nao conta nem mostra o filtro", () => {
  const m = proximas(mundo());
  m.r('PV.cfg = { "rota.trabalho": null, "local.pc": null }');
  assert.equal(passa(m, "nada", { rota: "trabalho" }), true);
  assert.equal(passa(m, "hora", { rota: "trabalho" }), true);
  assert.equal(passa(m, "nada", { ctx: "pc" }), true);
  assert.equal(passa(m, "comia", { ctx: "pc" }), true);
  m.r('T.fRota = "trabalho"; T.ctx = "pc"');
  const h = tela(m);
  assert.ok(h.includes(">Filtrar<") && !h.includes("Filtrar ·") && !h.includes('data-acao="filtro-tirar"') && !/\d+ de \d+/.test(h));
  for (const id of ["hora", "nada", "comia"]) assert.ok(tem(h, id), id);
});

test("tela: o botao Filtrar, sem filtro, sem contagem nem fileiras soltas", () => {
  const h = tela(proximas(mundo()));
  assert.ok(h.includes('data-acao="filtrar"') && h.includes(">Filtrar<"));
  assert.ok(!h.includes('data-acao="filtro-tirar"') && !h.includes("Quem faz?") && !h.includes("data-ctx="), "sem pilulas ligadas nem fileiras soltas");
  assert.ok(!/\d+ de \d+/.test(h), "sem filtro nao ha N de M");
  assert.ok(!h.includes("Nenhuma ação com esses filtros."));
  assert.ok(h.includes('data-ajuda="filtros"'));
});

test("tela: com filtros o botao conta, as pilulas tem o ✕, e N de M", () => {
  const m = proximas(mundo()); m.r(FIN);
  m.r('T.fData = "com"; T.fRota = "financeiro"');
  const h = tela(m);
  assert.ok(h.includes(">Filtrar · 2<"), "contagem no botao");
  assert.ok(h.includes(ligada("Com data")) && h.includes(ligada("Financeiro")));
  assert.ok(h.includes(">Com data<svg") && h.includes(">Financeiro<svg"), "o texto e o ✕ desenhado (SVG)");
  assert.ok(h.includes("1 de 6"), "N de M, M = todas as proximas abertas");
  assert.ok(h.includes('data-acao="filtro-tirar" data-g="data"') && h.includes('data-acao="filtro-tirar" data-g="rota"'));
  assert.ok(tem(h, "dia") && !tem(h, "prazo") && !tem(h, "nada"));
});

test("tela: pilulas dos cinco grupos tem o texto da escolha", () => {
  const m = proximas(mundo());
  m.r('T.fHora = "sem"; T.fData = "sem"; T.fRota = "sem"; T.ctx = "casa"; T.quem = "eu"');
  const h = tela(m);
  for (const t of ["Sem horário", "Sem data", "Sem categoria", "Em casa", "Só eu"]) assert.ok(h.includes(ligada(t)), t);
  assert.ok(h.includes(">Filtrar · 5<"));
});

test("tela: ✕ tira um filtro so (e o toque repetido nao tira o de baixo)", () => {
  const m = proximas(mundo());
  m.r('T.fHora = "sem"; T.fData = "sem"; T.quem = "eu"');
  acao(m, "filtro-tirar", { g: "data" });
  assert.deepEqual(m.r("[T.fHora, T.fData, T.quem]"), ["sem", "", "eu"]);
  m.r('ACOES["filtro-tirar"]({ g: "quem" })');  // o eco do mesmo toque: a pilula de baixo subiu para o lugar
  assert.equal(m.r("T.quem"), "eu", "o segundo toque de um toque duplo nao tira outro filtro");
  acao(m, "filtro-tirar", { g: "quem" });
  assert.deepEqual(m.r("[T.fHora, T.fData, T.quem]"), ["sem", "", ""]);
  m.r('T.ctx = "pc"; T.fRota = "saude"');
  acao(m, "filtro-tirar", { g: "ctx" }); acao(m, "filtro-tirar", { g: "rota" });
  assert.deepEqual(m.r("[T.ctx, T.fRota]"), ["", ""]);
});

test("tela: lista vazia por causa dos filtros diz como voltar", () => {
  const m = proximas(mundo());
  m.r('T.fHora = "com"; T.fData = "sem"');
  const h = tela(m);
  assert.ok(h.includes("Nenhuma ação com esses filtros.") && h.includes("Limpar filtros") && h.includes('data-acao="filtro-limpar"'));
  assert.ok(h.includes("0 de 6"));
  assert.ok(!tela(proximas(mundo())).includes("Nenhuma ação com esses filtros."));
  const sem = proximas(com([]));
  sem.r('T.fHora = "com"');
  assert.ok(!tela(sem).includes("Nenhuma ação com esses filtros."), "sem tarefa nenhuma nao ha o que esconder");
});

test("folha: Filtrar abre com os cinco grupos e a Ordem, cada um com o seu ?, as pilulas e os botoes", () => {
  const m = proximas(mundo());
  acao(m, "filtrar");
  const h = m.html();
  for (const t of ["Filtrar", "Horário", "Data", "Categoria", "Lugar", "Quem faz", ">Tudo<", ">Com horário<", ">Sem horário<", ">Com data<", ">Sem data<", ">Todas<", ">Sem categoria<", ">Qualquer<", ">Só eu<", ">Com IA<", ">Limpar<", ">Pronto<", ">Trabalho<", ">No PC<"])
    assert.ok(h.includes(t), t);
  assert.ok(h.includes('data-ajuda="filtros"'));
  for (const k of ["filtro-hora", "filtro-data", "filtro-rota", "filtro-lugar", "quemfaz", "filtro-ordem"]) assert.ok(h.includes(`data-ajuda="${k}"`), k);
  assert.equal((h.match(/class="trilho" role="group"/g) || []).length, 6, "cinco fileiras de filtro e a da Ordem");
  assert.ok(h.includes('data-acao="filtro-limpar"') && h.includes('data-acao="fechar-folha"'));
});

test("folha: tocar numa pilula filtra a lista atras e marca a escolha", () => {
  const m = proximas(mundo());
  acao(m, "filtrar");
  const antes = m.r("__desenhou"), botoes = m.r("botoesMudaramEm");
  m.r('ACOES.filtro({ g: "hora", v: "com" })');
  assert.equal(m.r("T.fHora"), "com");
  assert.ok(m.r("__desenhou") > antes, "a tela de tras foi refeita");
  assert.ok(m.html().includes('data-g="hora" data-v="com" aria-pressed="true"'));
  assert.ok(m.html().includes('data-g="hora" data-v="" aria-pressed="false"'));
  m.r('ACOES.filtro({ g: "data", v: "sem" }); ACOES.filtro({ g: "rota", v: "trabalho" }); ACOES.filtro({ g: "ctx", v: "pc" }); ACOES.filtro({ g: "quem", v: "ia" })');
  assert.deepEqual(m.r("[T.fHora, T.fData, T.fRota, T.ctx, T.quem]"), ["com", "sem", "trabalho", "pc", "ia"]);
  assert.ok(m.r("botoesMudaramEm") >= botoes);
  m.r('ACOES.filtro({ g: "hora", v: "lixo" })');
  assert.equal(m.r("T.fHora"), "", "valor desconhecido volta a Tudo");
  m.r('ACOES.filtro({ g: "rota", v: "nao-existe" }); ACOES.filtro({ g: "ctx", v: "nao-existe" }); ACOES.filtro({ g: "constructor", v: "x" })');
  assert.deepEqual(m.r("[T.fRota, T.ctx]"), ["", ""], "rota e lugar que nao existem voltam a Tudo");
});

test("folha: Quem faz mudado aqui aparece na torre e no Hoje", () => {
  const m = com([{ id: "sozinha", hoje: "2026-12-10" }, { id: "comia", hoje: "2026-12-10", ...IA }]);
  acao(m, "filtrar");
  m.r('ACOES.quem({ q: "ia" })');
  assert.equal(m.r("T.quem"), "ia");
  assert.ok(m.html().includes('data-acao="quem" data-q="ia" aria-pressed="true"'), "a folha marca a escolha");
  const hoje = m.r("telaHoje()");
  assert.ok(hoje.includes("comia") && !hoje.includes(">sozinha<"));
  m.r("abrirTorre()");
  assert.ok(m.html().includes('data-q="ia" aria-pressed="true"') && !m.html().includes("sozinha"));
});

test("folha: Limpar zera os seis grupos, inclusive lugar e Quem faz; Pronto fecha", () => {
  const m = mundo();
  acao(m, "filtrar");
  m.r('T.fLista = "umdia"; T.fHora = "com"; T.fData = "com"; T.fRota = "trabalho"; T.ctx = "pc"; T.quem = "ia"');
  m.r('ACOES["filtro-limpar"]()');
  assert.deepEqual(m.r("[T.fLista, T.fHora, T.fData, T.fRota, T.ctx, T.quem]"), ["", "", "", "", "", ""]);
  assert.ok(m.html().includes('data-g="hora" data-v="" aria-pressed="true"'), "a folha continua aberta e redesenhada");
  assert.ok(m.r("folhaAtual") !== null);
  m.r("fecharFolha()");
  assert.equal(m.r("folhaAtual"), null);
});

test("folha: o Limpar filtros do vazio tambem limpa, sem folha aberta", () => {
  const m = mundo();
  m.r('T.fHora = "com"; T.quem = "eu"; ACOES["filtro-limpar"]()');
  assert.deepEqual(m.r("[T.fHora, T.quem]"), ["", ""]);
});

test("criacao rapida das Proximas: avisa quando a tarefa nova fica escondida pelos filtros", () => {
  const m = proximas(mundo());
  linha(m, "proximas", "nova");
  assert.deepEqual(m.r("__brindes"), [], "sem filtro, sem brinde");
  m.r('T.fData = "com"'); linha(m, "proximas", "outra");
  assert.deepEqual(m.r("__brindes"), ["Criada. Está escondida pelos filtros."]);
  m.r('T.fData = "sem"'); linha(m, "proximas", "terceira");
  assert.equal(m.r("__brindes").length, 1, "esta passa nos filtros");
  m.r('T.fData = ""; T.quem = "ia"'); linha(m, "proximas", "quarta");
  assert.equal(m.r("__brindes").length, 2, "tambem vale para Com IA");
  for (const t of ["nova", "outra", "terceira", "quarta"]) assert.ok(m.r(`[...PV.itens.values()].some(i => i.titulo === ${J(t)} && i.lista === "proximas")`), t);
  const ctx = proximas(com([]));
  ctx.r('T.ctx = "carro"'); linha(ctx, "proximas", "x");
  assert.deepEqual(ctx.r("__brindes"), [], "grava o lugar filtrado, entao passa");
  linha(ctx, "proximas", "   ");
  assert.equal(ctx.r("PV.itens.size"), 1, "linha vazia nao cria nada");
});

test("Hoje continua com o brinde de antes", () => {
  const m = com([]);
  m.r('T.quem = "ia"; FORMS.hoje({ querySelector: () => ({ value: "x" }) })');
  assert.deepEqual(m.r("__brindes"), ["Criada. Está escondida pelo filtro Com IA."]);
});

test("o ? filtros existe e o texto do usuario passa por esc() na folha e nas pilulas", () => {
  const m = proximas(com([{ id: "a" }]));
  assert.ok(m.r("AJUDA.filtros[0]") === "Filtrar" && m.r("AJUDA.filtros[1]").length > 20);
  m.r('PV.cfg = { "rota.x": { nome: "<img src=x>", peso: 2, ordem: 9, subs: [] }, "local.y": { nome: "<b>L</b>", ordem: 9 } }');
  acao(m, "filtrar"); m.r('T.fRota = "x"; T.ctx = "y"');
  const folha = m.r("folhaAtual.desenhar()"), h = tela(m);
  for (const x of [folha, h]) assert.ok(!x.includes("<img src=x>") && !x.includes("<b>L</b>"));
  assert.ok(h.includes(ligada("&lt;img src=x&gt;")) && h.includes(ligada("&lt;b&gt;L&lt;/b&gt;")));
});

/* ---------- Todas (todas.test.mjs do 3.0) ---------- */
const CARRO = { contexto: "carro", contextos: ["carro"] };
const tres = () => com([
  { id: "p-carro", lista: "proximas", ...CARRO },
  { id: "p-solta", lista: "proximas" },
  { id: "a-carro", lista: "aguardando", ...CARRO },
  { id: "a-solta", lista: "aguardando" },
  { id: "u-carro", lista: "umdia", ...CARRO },
  { id: "u-solta", lista: "umdia" },
  { id: "feita", lista: "proximas", feitoEm: 5 },
  { id: "lixo", lista: "lixo" },
  { id: "anot", lista: "referencia" },
  { id: "passo", lista: "passo" },
  { id: "entra", lista: "entrada" },
]);
const ABERTAS = ["p-carro", "p-solta", "a-carro", "a-solta", "u-carro", "u-solta"];
/* o trilho das listas, no topo da aba */
const trilho = h => h.slice(0, h.indexOf("</nav>"));

test("a aba abre em Todas, primeira no trilho; as seis listas na ordem; Com data nao existe mais (virou a Semana)", () => {
  const m = com([]);
  assert.equal(m.r("T.subs.acoes"), "todas");
  const t = trilho(tela(m));
  assert.ok(t.includes('data-acao="acoes-sub" data-v="todas" aria-pressed="true"'));
  const ordem = ["todas", "proximas", "aguardando", "umdia", "comia", "matriz"].map(s => t.indexOf(`data-v="${s}"`));
  assert.ok(ordem.every(i => i >= 0), "as seis estao no trilho");
  assert.deepEqual(ordem, ordem.slice().sort((a, b) => a - b));
  for (const n of [">Todas<", ">Próximas<", ">Aguardando<", ">Um dia<", ">Com IA<", ">Matriz<"]) assert.ok(t.includes(n), n);
  assert.ok(!t.includes("agendadas") && !t.includes("Com data"));
  assert.ok(t.includes('data-ajuda="acoes"') && t.includes('aria-label="Listas de ações"'));
});

test("trocar de lista: o toque grava a escolha em T.subs.acoes; uma lista que nao existe (Com data do 3.0) vale como Todas", () => {
  const m = tres();
  acao(m, "acoes-sub", { v: "matriz" });
  assert.equal(m.r("T.subs.acoes"), "matriz");
  assert.ok(tela(m).includes('class="matriz"'));
  acao(m, "acoes-sub", { v: "agendadas" });
  assert.equal(m.r("T.subs.acoes"), "todas");
  sub(m, "agendadas");
  const h = tela(m);
  assert.ok(trilho(h).includes('data-v="todas" aria-pressed="true"') && h.includes("Todas as ações"));
  m.r('T.fLista = "aguardando"');
  assert.ok(!tem(tela(m), "p-solta"), "o filtro Lista vale, porque a tela e a de Todas");
});

test("a aba Acoes e registrada na barra, terceira, com o icone dela", () => {
  const m = com([]);
  assert.deepEqual(m.r('(a => [a.nome, a.ordem, a.icone === ICO.acoes])(ABAS.find(a => a.rota === "acoes"))'), ["Ações", 3, true]);
  assert.equal(m.r("TELAS.acoes === telaAcoes"), true);
});

test("o atalho Aguardando do Hoje continua levando para Aguardando", () => {
  const m = tres();
  assert.ok(m.r("telaHoje()").includes('data-ir="acoes" data-sub="aguardando"'));
  m.r('navegar("acoes", "aguardando")');
  assert.equal(m.r("T.subs.acoes"), "aguardando");
  const h = tela(m);
  assert.ok(tem(h, "a-solta") && !tem(h, "p-solta") && !tem(h, "u-solta"));
});

test("Todas mostra as tres listas em secoes com contagem, na ordem, sem criacao rapida", () => {
  const h = tela(tres());
  const a = h.indexOf("Próximas (2)"), b = h.indexOf("Aguardando (2)"), c = h.indexOf("Um dia (2)");
  assert.ok(a > 0 && b > a && c > b, "tres secoes em ordem");
  for (const id of ABERTAS) assert.ok(tem(h, id), id);
  assert.ok(h.includes('data-ajuda="todas"'));
  assert.ok(!/\d+ de \d+/.test(h) && !h.includes("Nenhuma ação com esses filtros."));
  assert.ok(h.includes('data-acao="filtrar"'));
  assert.ok(!h.includes('data-form="proximas"') && !h.includes('data-form="aguardando"') && !h.includes('data-form="umdia"'), "sem criacao rapida");
});

test("Todas nao mostra concluida, lixo, anotacao, passo nem a entrada", () => {
  const h = tela(tres());
  for (const id of ["feita", "lixo", "anot", "passo", "entra"]) assert.ok(!tem(h, id), id);
  assert.ok(!h.includes("Concluídas hoje"));
});

test("secao vazia some", () => {
  const h = tela(com([{ id: "so-aguardo", lista: "aguardando" }]));
  assert.ok(h.includes("Aguardando (1)") && !h.includes("Próximas (") && !h.includes("Um dia ("));
});

test("Todas + No carro: as tarefas de carro das tres listas, nenhuma sem lugar", () => {
  const m = tres();
  m.r('T.ctx = "carro"');
  const h = tela(m);
  for (const id of ["p-carro", "a-carro", "u-carro"]) assert.ok(tem(h, id), id);
  for (const id of ["p-solta", "a-solta", "u-solta"]) assert.ok(!tem(h, id), id);
  assert.ok(h.includes("Próximas (1)") && h.includes("Aguardando (1)") && h.includes("Um dia (1)"));
  assert.ok(h.includes("3 de 6"), "N de M conta as tres listas");
  assert.ok(h.includes(">Filtrar · 1<"));
});

test("passaNosFiltros: f.lista filtra pela lista do item; vazio nao filtra", () => {
  const m = tres();
  for (const id of ABERTAS) assert.equal(passa(m, id, {}), true, id);
  assert.equal(passa(m, "a-solta", { lista: "aguardando" }), true);
  assert.equal(passa(m, "p-solta", { lista: "aguardando" }), false);
  assert.equal(passa(m, "u-solta", { lista: "umdia" }), true);
  assert.equal(passa(m, "u-solta", { lista: "proximas" }), false);
  assert.equal(passa(m, "a-carro", { lista: "aguardando", ctx: "carro" }), true);
  assert.equal(passa(m, "a-solta", { lista: "aguardando", ctx: "carro" }), false);
});

test("Lista: so aparece e so filtra em Todas", () => {
  const m = tres();
  m.r('ACOES.filtro({ g: "lista", v: "aguardando" })');
  assert.equal(m.r("T.fLista"), "aguardando");
  const h = tela(m);
  assert.ok(tem(h, "a-solta") && tem(h, "a-carro") && !tem(h, "p-solta") && !tem(h, "u-solta"));
  assert.ok(h.includes(ligada("Aguardando")) && h.includes(">Filtrar · 1<") && h.includes("2 de 6"));
  assert.ok(h.includes('data-acao="filtro-tirar" data-g="lista"'));
  assert.ok(!h.includes("Próximas (") && !h.includes("Um dia ("), "secao vazia some");
  // indo para Proximas, o filtro de Lista nao esconde nada e nao conta
  sub(m, "proximas");
  const p = tela(m);
  assert.ok(tem(p, "p-solta") && tem(p, "p-carro"));
  assert.ok(!p.includes('data-acao="filtro-tirar"') && !/\d+ de \d+/.test(p) && p.includes(">Filtrar<"));
  acao(m, "filtrar");
  assert.ok(!m.html().includes('data-g="lista"'), "a folha das Proximas nao tem o grupo Lista");
  // e na volta a Todas, continua ligado
  sub(m, "todas");
  assert.ok(!tem(tela(m), "p-solta"));
});

test("a folha em Todas ganha o grupo Lista, no topo, com o seu ?", () => {
  const m = tres();
  acao(m, "filtrar");
  const h = m.html();
  assert.ok(h.includes('data-g="lista"') && h.includes('data-ajuda="filtro-lista"'));
  for (const t of ["Lista", ">Todas<", ">Próximas<", ">Aguardando<", ">Um dia<"]) assert.ok(h.includes(t), t);
  assert.ok(h.indexOf('data-g="lista"') < h.indexOf('data-g="hora"'), "Lista vem antes de Horario");
  assert.ok(h.includes('data-g="lista" data-v="" aria-pressed="true"'));
  m.r('ACOES.filtro({ g: "lista", v: "umdia" })');
  assert.ok(m.html().includes('data-g="lista" data-v="umdia" aria-pressed="true"'));
  m.r('ACOES.filtro({ g: "lista", v: "lixo" })');
  assert.equal(m.r("T.fLista"), "", "valor desconhecido volta a Todas");
});

test("Limpar e o ✕ tratam a Lista", () => {
  const m = tres();
  m.r('T.fLista = "umdia"; T.ctx = "carro"');
  acao(m, "filtro-tirar", { g: "lista" });
  assert.deepEqual(m.r("[T.fLista, T.ctx]"), ["", "carro"]);
  m.r('T.fLista = "umdia"; ACOES["filtro-limpar"]()');
  assert.deepEqual(m.r("[T.fLista, T.ctx, T.quem]"), ["", "", ""]);
});

test("N de M conta as tres listas e o vazio dos filtros aparece no caso certo", () => {
  const m = tres();
  m.r('T.fHora = "com"');
  const h = tela(m);
  assert.ok(h.includes("0 de 6") && h.includes("Nenhuma ação com esses filtros.") && h.includes("Limpar filtros") && h.includes('data-acao="filtro-limpar"'));
  assert.ok(!h.includes("Faça a triagem"));
  assert.ok(!h.includes("Próximas (") && !h.includes("Aguardando ("));
});

test("sem nenhuma acao: o vazio geral, mesmo com filtro", () => {
  const m = com([{ id: "entra", lista: "entrada" }, { id: "feita", lista: "proximas", feitoEm: 5 }]);
  let h = tela(m);
  assert.ok(h.includes("Nada por aqui") && h.includes("Faça a triagem da caixa de entrada ou crie uma ação pelo +."));
  m.r('T.fHora = "com"');
  h = tela(m);
  assert.ok(h.includes("Faça a triagem da caixa de entrada ou crie uma ação pelo +.") && !h.includes("Nenhuma ação com esses filtros."));
});

test("Quem faz tambem vale em Todas", () => {
  const m = com([{ id: "x-ia", lista: "aguardando", ...IA }, { id: "x-eu", lista: "umdia" }]);
  m.r('T.quem = "ia"');
  const h = tela(m);
  assert.ok(tem(h, "x-ia") && !tem(h, "x-eu") && h.includes("1 de 2"));
});

test("AJUDA.todas existe e o texto do usuario passa por esc()", () => {
  const m = com([{ id: "a" }]);
  assert.ok(m.r("AJUDA.todas[0]").length > 2 && m.r("AJUDA.todas[1]").length > 20);
  m.r('PV.itens.set("xss", novoItem({ id: "xss", titulo: "<img src=x>", lista: "umdia", criado: 99 }))');
  const h = tela(m);
  assert.ok(!h.includes("<img src=x>") && h.includes("&lt;img src=x&gt;"));
});

/* ---------- Quem faz (quem.test.mjs do 3.0, a parte das Acoes) ---------- */
const mistura = () => com([{ id: "sozinha", hoje: "2026-12-10" }, { id: "comia", hoje: "2026-12-10", ...IA }, { id: "outra", hoje: "2026-12-10" }]);

test("filtroQuem: Com IA deixa so as de IA e Só eu so as sem IA", () => {
  const m = mistura();
  const ids = q => m.r(`filtroQuem([...PV.itens.values()], ${J(q)}).map(i => i.id)`);
  assert.deepEqual(ids("ia"), ["comia"]);
  assert.deepEqual(ids("eu"), ["sozinha", "outra"]);
  assert.deepEqual(ids(""), ["sozinha", "comia", "outra"]);
  m.r('T.quem = "ia"');
  assert.deepEqual(m.r("filtroQuem([...PV.itens.values()]).map(i => i.id)"), ["comia"], "sem o segundo argumento vale T.quem");
});

test("a fileira Quem faz so aparece com tarefa de IA ou com o filtro ligado", () => {
  const sem = com([{ id: "a", hoje: "2026-12-10" }]);
  assert.equal(sem.r("fileiraQuem([...PV.itens.values()])"), "");
  assert.equal(sem.r('T.quem = "ia"; fileiraQuem([])').includes('data-q="ia" aria-pressed="true"'), true, "ligado, aparece mesmo sem tarefas");
  const h = mistura().r("fileiraQuem([...PV.itens.values()])");
  assert.ok(h.includes("Quem faz?") && h.includes('data-ajuda="quemfaz"') && h.includes(">Tudo<") && h.includes(">Só eu<") && h.includes(">Com IA<"));
  assert.ok(h.includes('data-q="" aria-pressed="true"') && h.includes('role="group" aria-label="Quem faz"'));
  assert.ok(!mistura().r("fileiraQuem([PV.itens.get('comia')].map(i => Object.assign({}, i, { feitoEm: 5 })))"), "so a de IA concluida nao conta");
  // na folha Filtrar, a fileira so vem quando ha tarefa de IA na lista
  const s = com([{ id: "a" }]);
  acao(s, "filtrar");
  assert.ok(!s.html().includes('aria-label="Quem faz"') && !s.html().includes('data-acao="quem"') && !s.html().includes('data-ajuda="quemfaz"'));
});

test("Proximas: o filtro vale e o aviso de lista vazia vem do filtro", () => {
  const m = proximas(com([{ id: "sozinha" }, { id: "comia", ...IA }]));
  m.r('T.quem = "ia"');
  const h = tela(m);
  assert.ok(tem(h, "comia") && !tem(h, "sozinha") && h.includes(ligada("Com IA")) && h.includes("Filtrar · 1"), "o Quem faz vira pilula ligada, nao fileira solta");
  const so = proximas(com([{ id: "x", ...IA }]));
  so.r('T.quem = "eu"');
  assert.ok(tela(so).includes("Nenhuma ação com esses filtros."));
});

test("criacao rapida com Com IA avisa que a tarefa ficou escondida; com Só eu nao avisa", () => {
  const m = proximas(com([]));
  m.r('T.quem = "ia"'); linha(m, "proximas", "outra");
  assert.deepEqual(m.r("__brindes"), ["Criada. Está escondida pelos filtros."]);
  const eu = proximas(com([]));
  eu.r('T.quem = "eu"'); linha(eu, "proximas", "outra");
  assert.deepEqual(eu.r("__brindes"), []);
});

test("ajuda do Quem faz? existe e o Onde fala de varios lugares", () => {
  const m = com([]);
  assert.ok(m.r("AJUDA.quemfaz[0]") === "Quem faz?");
  assert.ok(m.r("AJUDA.contexto[1]").includes("vários lugares"));
});

/* ---------- varios lugares (lugares.test.mjs do 3.0, a parte das Acoes) ---------- */
test("a etiqueta junta os lugares e o filtro das Proximas pega qualquer um", () => {
  const m = proximas(com([
    { id: "a", titulo: "Item a", contexto: "casa", contextos: ["casa", "carro"] },
    { id: "b", titulo: "Item b", contexto: "pc", contextos: ["pc"] },
    { id: "c", titulo: "Item c" }]));
  m.r('T.ctx = "carro"');
  const h = tela(m);
  assert.ok(h.includes("Item a") && !h.includes("Item b") && !h.includes("Item c"));
  assert.ok(h.includes('<span class="etq">Em casa · No carro</span>'));
});

test("criacao rapida das Proximas grava contexto e contextos pelo formulario", () => {
  const m = proximas(com([]));
  m.r('T.ctx = "carro"'); linha(m, "proximas", "x");
  let it = m.r('[...PV.itens.values()].find(i => i.titulo === "x")');
  assert.deepEqual([it.contexto, it.contextos], ["carro", ["carro"]]);
  m.r('PV.cfg = { "local.rua": null }; T.ctx = "rua"'); linha(m, "proximas", "y");
  it = m.r('[...PV.itens.values()].find(i => i.titulo === "y")');
  assert.deepEqual([it.contexto, it.contextos], ["", []]);
});

/* ---------- as listas simples: Proximas, Aguardando, Um dia ---------- */
test("as fichas das listas deslizam (concluir e menu rapido); as Concluidas hoje nao", () => {
  const m = com([
    { id: "p" }, { id: "a", lista: "aguardando" }, { id: "u", lista: "umdia" },
    { id: "pf", feitoEm: AGORA - 3600e3 }, { id: "ia", ...IA, ia: IAE("mandar") }]);
  const desliza = (h, id) => h.includes(`data-id="${id}" data-deslizar`);
  const todas = tela(m);
  for (const id of ["p", "a", "u"]) assert.ok(desliza(todas, id), "Todas: " + id);
  sub(m, "proximas");
  const p = tela(m);
  assert.ok(desliza(p, "p") && p.includes("Concluídas hoje") && tem(p, "pf") && !desliza(p, "pf"), "a feita nao desliza (deslizar reabriria sem aviso)");
  sub(m, "aguardando"); assert.ok(desliza(tela(m), "a"));
  sub(m, "umdia"); assert.ok(tem(tela(m), "u") && !desliza(tela(m), "u"), "Um dia e a tela de lista (telas-listas.js): o toque abre o item, sem deslizar");
  sub(m, "comia"); assert.ok(desliza(tela(m), "ia"));
});

test("Um dia nao leva a estrela de hoje; Proximas e Aguardando levam", () => {
  const m = com([{ id: "p" }, { id: "a", lista: "aguardando" }, { id: "u", lista: "umdia" }]);
  const estrela = (h, id) => h.includes(`data-acao="hoje" data-id="${id}"`);
  const h = tela(m);
  assert.ok(estrela(h, "p") && estrela(h, "a") && !estrela(h, "u"));
  sub(m, "umdia"); assert.ok(!estrela(tela(m), "u"));
});

test("linha rapida: Proximas, Aguardando e Um dia criam na lista certa; Todas, Com IA e Matriz nao tem", () => {
  const m = com([]);
  for (const [s, form] of [["proximas", "proximas"], ["aguardando", "aguardando"]]) {
    sub(m, s);
    const h = tela(m);
    assert.ok(h.includes(`data-form="${form}"`), s);
    assert.ok(h.includes(`id="rapido-${form}"`) && h.includes(`aria-label="`), s + ": o campo tem nome");
  }
  sub(m, "umdia");
  const u = tela(m);
  assert.ok(u.includes('data-form="ls-guardar" data-lista="umdia"') && /id="ls-novo"[^>]*aria-label="Novo item em Um dia"/.test(u), "Um dia: a linha da tela de lista");
  assert.ok(m.r('(T.subs.acoes = "aguardando", telaAcoes())').includes("de quem?"), "Aguardando pede de quem se espera");
  for (const s of ["todas", "comia", "matriz"]) { sub(m, s); assert.ok(!/data-form="/.test(tela(m)), s); }
  linha(m, "aguardando", "  Resposta do contador  ");
  linha(m, "umdia", "Aprender a velejar");
  linha(m, "umdia", "   ");
  const novos = m.r("[...PV.itens.values()].map(i => [i.titulo, i.lista])");
  assert.deepEqual(novos, [["Resposta do contador", "aguardando"], ["Aprender a velejar", "umdia"]]);
  assert.deepEqual(m.r("__brindes"), ["Guardado em Um dia."], "Aguardando e Um dia nao tem filtro: nada fica escondido (o aviso de Um dia e o da lista, com Desfazer)");
});

test("Aguardando e Um dia: o vazio de cada uma; o titulo passa por esc", () => {
  const m = com([]);
  sub(m, "aguardando"); assert.ok(tela(m).includes("Ninguém te deve nada") && tela(m).includes('data-ajuda="aguardando"'));
  sub(m, "umdia"); assert.ok(tela(m).includes("Guarde aqui as vontades") && tela(m).includes('data-ajuda="umdia"'));
  const x = com([{ id: "a", lista: "aguardando", titulo: RUIM }, { id: "u", lista: "umdia", titulo: RUIM }]);
  for (const s of ["aguardando", "umdia"]) { sub(x, s); const h = tela(x); assert.ok(!h.includes("<img src=x") && h.includes("&lt;img src=x"), s); }
});

/* ---------- Com IA (ia.test.mjs do 3.0, a parte da aba) ---------- */
test("Com IA: os tres grupos na ordem, com seus botoes", () => {
  const m = com([
    { id: "a", ia: IAE("mandar") },
    { id: "b", lista: "aguardando", quem: "Claude", ia: IAE("com", { link: "https://chat.test/1", desde: AGORA - 3 * 864e5, ajustes: [{ em: 1, texto: "mais curto" }] }) },
    { id: "c", ia: IAE("revisar") },
  ]);
  sub(m, "comia");
  const h = tela(m);
  assert.ok(h.indexOf("Para mandar · 1") < h.indexOf("Com o agente · 1") && h.indexOf("Com o agente · 1") < h.indexOf("Para revisar · 1") && h.indexOf("Para mandar · 1") > 0);
  for (const t of ["Copiar pedido", ">Mandei<", "há 3 dias", "Abrir conversa", "Copiar ajustes", "Ficou pronto", ">Aprovar<", "Pedir ajustes"]) assert.ok(h.includes(t), t);
  assert.ok(h.includes('data-ajuda="comia"') && h.includes('href="https://chat.test/1"'));
  for (const [a, id] of [["ia-mandei", "a"], ["ia-pronto", "b"], ["ia-aprovar", "c"]]) assert.ok(h.includes(`data-acao="${a}" data-id="${id}"`), a);
  assert.ok(m.r('iaBotoes(PV.itens.get("a"))').includes('type="button"'), "botao que nao envia formulario");
});

test("Com IA: so os grupos com tarefa aparecem; sem nenhuma, a aba explica", () => {
  const m = com([{ id: "a", ia: IAE("mandar") }]);
  sub(m, "comia");
  const h = tela(m);
  assert.ok(h.includes("Para mandar · 1") && !h.includes("Com o agente · ") && !h.includes("Para revisar · "));
  const v = com([]); sub(v, "comia");
  assert.ok(tela(v).includes("Nenhuma tarefa com agente"));
});

test("Com IA: o link so abre se for http ou https; todo texto passa por esc", () => {
  const m = com([{ id: "a", lista: "aguardando", ia: IAE("com", { agente: RUIM, link: "javascript:alert(1)" }), titulo: RUIM }, { id: "b", lista: "aguardando", ia: IAE("com", { link: "HTTP://ok.test/x" }) }]);
  sub(m, "comia");
  const h = tela(m);
  assert.ok(!h.includes("javascript:") && !h.includes("<img src=x"));
  assert.ok(h.includes('href="HTTP://ok.test/x"'));
});

test("a etiqueta IA aparece na lista Aguardando", () => {
  const m = com([{ id: "b", lista: "aguardando", ia: IAE("com", { agente: RUIM }) }]);
  sub(m, "aguardando");
  const h = tela(m);
  assert.ok(h.includes("IA · com ") && !h.includes("<img src=x"));
});

/* Marcar para um agente e Nao e mais com IA salvam a ficha (salvarItem ja a fecha): a folha de baixo continua aberta */
test("ficha: Marcar para um agente e Nao e mais com IA fecham so a ficha; a folha de baixo fica", async () => {
  const m = com([{ id: "a", titulo: "Resumir a ata" }, { id: "b", lista: "aguardando", quem: "Claude", ia: IAE("com") }]);
  m.r('abrirFolha({ debaixo: true, desenhar: () => "<p>debaixo</p>" }); abrirEdicao("a")');
  assert.equal(m.r("pilhaDeFolhas.length"), 2);
  m.semTrava(); await m.r('ACOES_IA["ia-marcar"]({ id: "a" })');
  assert.deepEqual([m.it("a").ia.estado, m.it("a").ia.pedido], ["mandar", "Resumir a ata"]);
  assert.deepEqual([m.r("pilhaDeFolhas.length"), m.r("!!folhaAtual.debaixo")], [1, true], "a de baixo nao fechou");
  assert.deepEqual(m.r("__brindes").slice(-1), ["Marcada para um agente de IA."]);
  m.r('abrirEdicao("b")');
  m.semTrava(); await m.r('ACOES_IA["ia-tirar"]({ id: "b" })');
  assert.deepEqual([m.it("b").ia == null, m.it("b").lista, m.it("b").quem], [true, "proximas", ""]);
  assert.deepEqual([m.r("pilhaDeFolhas.length"), m.r("!!folhaAtual.debaixo")], [1, true], "a de baixo nao fechou");
  assert.deepEqual(m.r("__brindes").slice(-1), ["Voltou a ser uma próxima ação."]);
});

/* Na ficha, Marcar para um agente marca como sempre marcou: com a Lista trocada para Um dia antes do toque, e numa tarefa
   concluida hoje que ainda aparece em Proximas. Quem recusa esses casos e a ferramenta do MCP, nao a tela. */
test("ficha: Marcar para um agente marca mesmo com a lista trocada ou a tarefa concluida", async () => {
  const m = com([{ id: "a", titulo: "Resumir a ata" }, { id: "b", titulo: "Ligar para a Ana", feitoEm: AGORA - 3600e3 }]);
  m.r('abrirEdicao("a")');
  m.preencher({ "e-lista": "umdia" });
  m.semTrava(); await m.r('ACOES_IA["ia-marcar"]({ id: "a" })');
  assert.deepEqual([m.it("a").lista, m.it("a").ia && m.it("a").ia.estado], ["proximas", "mandar"], "marcar a traz para Proximas, como antes");
  assert.deepEqual(m.r("__brindes").slice(-1), ["Marcada para um agente de IA."]);
  m.r('abrirEdicao("b")');
  m.preencher({});
  m.semTrava(); await m.r('ACOES_IA["ia-marcar"]({ id: "b" })');
  assert.deepEqual([!!m.it("b").feitoEm, m.it("b").ia && m.it("b").ia.estado], [true, "mandar"]);
  assert.deepEqual(m.r("__brindes").slice(-1), ["Marcada para um agente de IA."]);
});

/* ---------- Matriz (fila.test.mjs do 3.0, a parte da tela) ---------- */
test("matriz agrupa pelos quadrantes derivados e ordena pelos pontos; cada quadrante recebe o arrastar e tem o seu ?", () => {
  const m = com([
    { id: "q4-velho" },                                         // sem milhas: 250, 40 pontos
    { id: "q1-fraco", milhas: 500, prazo: "2026-12-12" },        // 80 + 60
    { id: "q1-forte", milhas: 500, prazo: "2026-12-09" },        // 80 + 200 + 50 (vencida entra em Hoje)
    { id: "q2-legado", importante: true },                       // 40 + 20
    { id: "q2", milhas: 500, prazo: "2026-12-30" },              // 80
    { id: "q3-lembrete", quando: "2026-12-10T15:00" },           // 40 + 60
    { id: "q3-prazo", milhas: 100, prazo: "2026-12-11" },        // 20 + 100
    { id: "q4-pequena", milhas: 100 },                           // 20
    { id: "q4-media", milhas: 250 },                             // 40, mais nova que q4-velho
    { id: "feita", milhas: 500, prazo: "2026-12-11", feitoEm: 5 },
    { id: "na-entrada", lista: "entrada", milhas: 500, prazo: "2026-12-11" },
  ]);
  sub(m, "matriz");
  const h = tela(m);
  const quad = q => [...h.split(`data-solta="${q}"`)[1].split("data-solta=")[0].matchAll(/data-arrasta="([^"]+)"/g)].map(x => x[1]);
  assert.deepEqual(quad("q1"), ["q1-forte", "q1-fraco"]);
  assert.deepEqual(quad("q2"), ["q2", "q2-legado"]);
  assert.deepEqual(quad("q3"), ["q3-prazo", "q3-lembrete"]);
  assert.deepEqual(quad("q4"), ["q4-velho", "q4-media", "q4-pequena"]);
  assert.match(h, /<button type="button" class="linha" data-acao="editar" data-id="q1-forte" data-arrasta="q1-forte">/, "um toque ainda abre a ficha");
  assert.ok(!tem(h, "feita") && !tem(h, "na-entrada"));
  assert.ok(h.includes('class="matriz"') && h.includes('data-ajuda="matriz"'), "o arrastar.js poe a recusa em cima de .matriz");
  for (const q of ["q1", "q2", "q3", "q4"]) assert.ok(h.includes(`data-ajuda="matriz-${q}"`), q);
  for (const t of ["Faça já", "Agende", "Delegue", "Corte"]) assert.ok(h.includes(t), t);
  assert.ok(!h.includes("data-deslizar"), "na matriz o dedo arrasta, nao desliza");
});

test("matriz: quadrante vazio diz que esta vazio; o titulo passa por esc", () => {
  const m = com([{ id: "a", titulo: RUIM }]);
  sub(m, "matriz");
  const h = tela(m);
  assert.ok(!h.includes("<img src=x") && h.includes("&lt;img src=x"));
  assert.equal((h.match(/Nenhuma ação/g) || []).length, 3, "tres quadrantes sem nada");
});

/* ---------- o ? de cada controle novo ---------- */
test("todo controle novo tem o seu ?, com texto", () => {
  const m = com([]);
  for (const k of ["acoes", "filtro-lista", "filtro-hora", "filtro-data", "filtro-rota", "filtro-lugar", "matriz-q1", "matriz-q2", "matriz-q3", "matriz-q4", "todas", "proximas", "aguardando", "umdia", "comia", "matriz", "filtros", "quemfaz"])
    assert.ok(m.r(`AJUDA[${J(k)}] && AJUDA[${J(k)}][0].length > 2 && AJUDA[${J(k)}][1].length > 40`), k);
});

/* ---------- Vencidos (pedido de 15/12/2026) ---------- */
test("Vencidos: segunda no trilho, com a contagem; lista as abertas com prazo vencido, da mais atrasada; Um dia e feitas ficam de fora", () => {
  const m = com([
    { id: "ontem", prazo: "2026-12-09" },
    { id: "semana", prazo: "2026-12-03", dia: "2026-12-11" },  // planejada para amanha: saiu do Hoje e espera aqui
    { id: "espera", lista: "aguardando", quem: "Ana", prazo: "2026-12-08" },
    { id: "talvez", lista: "umdia", prazo: "2026-12-01" },
    { id: "feita", prazo: "2026-12-01", feitoEm: 5 },
    { id: "futuro", prazo: "2026-12-20" },
    { id: "semPrazo" },
  ]);
  const t = trilho(tela(m));
  assert.ok(t.indexOf('data-v="todas"') < t.indexOf('data-v="vencidos"') && t.indexOf('data-v="vencidos"') < t.indexOf('data-v="proximas"'));
  assert.ok(t.includes(">Vencidos · 3<"), "a contagem no trilho");
  acao(m, "acoes-sub", { v: "vencidos" });
  assert.equal(m.r("T.subs.acoes"), "vencidos");
  const h = tela(m);
  assert.ok(h.includes('data-ajuda="vencidos"'));
  const pos = id => h.indexOf(`data-id="${id}"`);
  for (const id of ["ontem", "semana", "espera"]) assert.ok(pos(id) > 0, id);
  for (const id of ["talvez", "feita", "futuro", "semPrazo"]) assert.equal(pos(id), -1, id);
  assert.ok(h.includes("Marcadas para outro dia (1)") && h.includes("No Hoje (2)"), "dois grupos");
  assert.ok(pos("semana") < pos("espera") && pos("espera") < pos("ontem"), "fora do Hoje primeiro; dentro, da mais atrasada");
  assert.ok(m.r("AJUDA.vencidos[1].length > 40"));
});

test("Vencidos vazia: sem contagem no trilho e um aviso de nada vencido", () => {
  const m = com([{ id: "a", prazo: "2026-12-20" }]);
  assert.ok(trilho(tela(m)).includes(">Vencidos<"));
  sub(m, "vencidos");
  assert.ok(tela(m).includes("Nada vencido"));
});

/* ---------- os passos de uma tarefa (passos.js, 4.3) ---------- */
test("Todas e Próximas: a mãe com passo aberto some, e os passos aparecem com ↳ <mãe>; sem passo aberto, a mãe volta", () => {
  const m = com([{ id: "mae", titulo: "Pagar boleto" }, { id: "f1", titulo: "Achar o código", pai: "mae", ordem: 0 },
    { id: "f2", titulo: "Pagar no app", pai: "mae", ordem: 1 }, { id: "feito", pai: "mae", ordem: 2, feitoEm: 5 }, { id: "solta" }]);
  for (const s of ["todas", "proximas"]) {
    sub(m, s);
    const h = tela(m);
    assert.ok(!h.includes('data-id="mae"'), s + ": a mae sai");
    for (const id of ["f1", "f2", "solta"]) assert.ok(h.includes(`data-id="${id}"`), s + ": " + id);
    assert.match(h, /<button type="button" class="corpo" data-acao="editar" data-id="f1"><span class="de-mae">↳ Pagar boleto<\/span><span class="titulo">Achar o código<\/span>/, s);
    assert.equal((h.match(/class="de-mae"/g) || []).length, 2, s + ": so os passos abertos levam o ↳ (o concluido ha dias nao e de hoje)");
  }
  sub(m, "todas");
  assert.match(tela(m), /Próximas \(3\)/, "a conta das secoes nao conta a mae");
  m.r('for (const id of ["f1", "f2"]) PV.itens.get(id).feitoEm = 5');
  sub(m, "proximas");
  const h = tela(m);
  assert.ok(h.includes('data-id="mae"'), "sem passo aberto, a mae volta (ate o acerto conclui-la)");
  assert.match(h, /<span class="etq">3\/3<\/span>/, "a mae mostra passos feitos / total");
});

test("Aguardando, Um dia e a Matriz também tiram a mãe com passo aberto; o passo entra na Matriz como as outras", () => {
  const m = com([{ id: "esperando", lista: "aguardando", quem: "Ana" }, { id: "fe", pai: "esperando", ordem: 0 },
    { id: "talvez", lista: "umdia" }, { id: "ft", pai: "talvez", ordem: 0 }, { id: "mae", milhas: 500 }, { id: "fm", pai: "mae", ordem: 0, milhas: 500 }]);
  sub(m, "aguardando");
  assert.ok(!tela(m).includes('data-id="esperando"'));
  sub(m, "umdia");
  const u = tela(m);
  assert.ok(u.includes('data-id="talvez"') && !u.includes('data-id="ft"') && u.includes('<span class="etq">1 passo</span>'), "em Um dia (a tela de lista) a mae fica, com a conta dos passos");
  sub(m, "matriz");
  const h = tela(m);
  assert.ok(!h.includes('data-id="mae"') && h.includes('data-id="fm"'));
  assert.match(h, /data-id="fm" data-arrasta="fm"><span class="de-mae">↳ mae<\/span>fm<\/button>/, "na Matriz o passo tambem leva o nome da mae");
});

test("mãe no lixo: o passo vira tarefa solta nas listas, sem o ↳", () => {
  const m = com([{ id: "mae", titulo: "Pagar boleto", lista: "lixo" }, { id: "f1", pai: "mae", ordem: 0 }]);
  sub(m, "proximas");
  const h = tela(m);
  assert.ok(h.includes('data-id="f1"'));
  assert.ok(!h.includes("de-mae") && !h.includes("Pagar boleto"));
});

/* ---------- fix round 1: o passo concluido que espera a mae, e Vencidos com o passo da vez ---------- */
test("o passo concluído antes de hoje, esperando a mãe nas Próximas, fica fora de Concluídas hoje (só as de hoje), das listas e de Vencidos", () => {
  const m = com([{ id: "mae", prazo: "2026-12-09" }, { id: "velho", pai: "mae", ordem: 0, feitoEm: AGORA - 864e5 },
    { id: "hojeFeito", pai: "mae", ordem: 1, feitoEm: AGORA - 60000 }, { id: "f3", pai: "mae", ordem: 2 }, { id: "solta", feitoEm: AGORA - 1000 }]);
  sub(m, "proximas");
  const h = tela(m), feitas = h.slice(h.indexOf("Concluídas hoje"));
  assert.ok(h.includes("Concluídas hoje") && feitas.includes('data-id="hojeFeito"') && feitas.includes('data-id="solta"'));
  assert.ok(!h.includes('data-id="velho"'), "o concluido ontem nao e de hoje");
  for (const s of ["todas", "vencidos", "matriz"]) { sub(m, s); assert.ok(!tela(m).includes('data-id="velho"'), s); }
});

test("Vencidos: a mãe com passo aberto dá o lugar ao passo da vez, com ↳ e o prazo dela (ordem e grupo); o passo com prazo próprio entra uma vez", () => {
  const m = com([{ id: "mae", titulo: "Pagar boleto", prazo: "2026-12-08" }, { id: "p1", pai: "mae", ordem: 0 }, { id: "p2", pai: "mae", ordem: 1, prazo: "2026-12-09" },
    { id: "mae2", titulo: "Viagem", prazo: "2026-12-07", dia: "2026-12-20" }, { id: "q1", pai: "mae2", ordem: 0 }, { id: "q2", pai: "mae2", ordem: 1 },
    { id: "outra", prazo: "2026-12-09" }]);
  assert.deepEqual(m.r("acVencidas().map(i => i.id)"), ["q1", "p1", "p2", "outra"], "pelo prazo do dono: q1 leva o da mae2 (07/12), p1 o da mae (08/12)");
  sub(m, "vencidos");
  const h = tela(m), fora = h.slice(h.indexOf("Marcadas para outro dia"), h.indexOf("No Hoje")), noHoje = h.slice(h.indexOf("No Hoje"));
  assert.match(trilho(h), />Vencidos · 4</);
  assert.ok(!h.includes('data-id="mae"') && !h.includes('data-id="mae2"') && !h.includes('data-id="q2"'), "as maes e o passo que nao e o da vez ficam de fora");
  assert.match(fora, /Marcadas para outro dia \(1\)[\s\S]*data-id="q1"[\s\S]*<span class="de-mae">↳ Viagem<\/span>/, "a mae2 foi planejada para depois: o passo dela espera com ela");
  assert.match(noHoje, /No Hoje \(3\)[\s\S]*data-id="p1"[\s\S]*<span class="de-mae">↳ Pagar boleto<\/span>/);
  assert.equal((h.match(/<div class="ficha[^"]*" data-id="p2"/g) || []).length, 1, "o passo com prazo proprio entra uma vez");
  m.r('T.rota = "hoje"');
  assert.match(m.r("telaHoje()"), /1 tarefa vencida marcada para outro dia/, "o aviso do Hoje conta o passo pelo prazo da mae");
});
