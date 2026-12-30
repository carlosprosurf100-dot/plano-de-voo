// Os Ajustes (src/ajustes.js): a folha da engrenagem (tema, celebracoes, lugar no registro, tipos de aviso, ajustes do
// celular, revisao semanal, exemplos, conta, versao) e o tema no <html> (ajAplicarTema, chamado a cada desenho).
// A chave do lugar veio do Registro do 3.0, com o teste dela (registro.test.mjs do 3.0).
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 11, 12, 0).getTime();  // 11/12/2026, meio-dia
const DIA = 864e5;
const item = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
const toque = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
const abrir = m => { toque(m, "ajustes"); return m.html(); };
const refeita = m => { m.r('redesenharFolha("#nenhum")'); return m.html(); };
const emOrdem = (h, textos) => { let i = -1; for (const t of textos) { const k = h.indexOf(t, i + 1); assert.ok(k > i, "fora de ordem ou faltando: " + t); i = k; } };
/* o <html> de mentira guarda os atributos que o tema poe e tira */
const espiarTema = m => m.r('var __attr = {}; document.documentElement.setAttribute = (k, v) => { __attr[k] = v; }; document.documentElement.removeAttribute = k => { delete __attr[k]; }');

test("a engrenagem abre os Ajustes, na ordem do desenho, cada parte com o seu ?, e a versao no fim", () => {
  const m = carregar({ agoraEm: AGORA });
  const h = abrir(m);
  assert.equal(m.r("folhaAtual.ajustes"), true);
  assert.match(h, /<h2>Ajustes<\/h2><button type="button" class="ajuda" data-ajuda="ajustes"/);
  emOrdem(h, [">Tema<", ">Tipos de aviso<", ">Gatilhos do Ditado<", ">Ajustes do celular<", ">Lugar no registro<", ">Celebrações<", ">Revisão semanal<", ">Financeiro<", ">IA<", ">Conta<", "Plano de Voo <span class=\"mono\">5.7</span>"]);
  for (const k of ["tema", "tipoaviso", "gatilhos", "celular", "lugar", "celebracoes", "revisao", "ajfinanceiro", "ajia", "conta"]) assert.match(h, new RegExp(`data-ajuda="${k}"`), k);
  assert.equal(m.r("VERSAO"), "5.7");
  assert.ok(m.r("AJUDA.conta[1].length") > 40);
  toque(m, "ajustes");
  assert.equal(m.r("pilhaDeFolhas.length"), 1, "de novo com ela aberta: a mesma folha");
});

test("tema: escuro poe data-theme=\"dark\", claro \"light\", Automatico tira; grava cfg.tema; o desenho aplica o que chegar", () => {
  const m = carregar({ agoraEm: AGORA });
  espiarTema(m);
  let h = abrir(m);
  assert.match(h, /<div class="trilho" role="group" aria-label="Tema">/);
  assert.match(h, /data-acao="aj-tema" data-v="auto" aria-pressed="true">Automático<\/button>/);
  assert.match(h, /data-acao="aj-tema" data-v="claro" aria-pressed="false">Claro<\/button>/);
  toque(m, "aj-tema", { v: "escuro" });
  assert.deepEqual(m.r("__cfg").pop(), { tema: "escuro" });
  assert.equal(m.r('__attr["data-theme"]'), "dark");
  assert.equal(m.r("__brindes").pop(), "Tema escuro.", "o retorno, depois de gravar");
  assert.match(m.html(), /data-v="escuro" aria-pressed="true"/);
  toque(m, "aj-tema", { v: "claro" });
  assert.equal(m.r('__attr["data-theme"]'), "light");
  toque(m, "aj-tema", { v: "auto" });
  assert.deepEqual(m.r("__cfg").pop(), { tema: "auto" });
  assert.equal(m.r('"data-theme" in __attr'), false, "Automatico: segue o aparelho");
  const n = m.r("__cfg.length");
  toque(m, "aj-tema", { v: "roxo" });
  toque(m, "aj-tema", { v: "auto" });
  assert.equal(m.r("__cfg.length"), n, "tema desconhecido ou o mesmo: nada grava");
  m.r('PV.cfg = Object.assign({}, PV.cfg, { tema: "escuro" }); desenhar()');
  assert.equal(m.r('__attr["data-theme"]'), "dark", "o tema que chega de outro aparelho vale no proximo desenho");
  m.r('PV.cfg = Object.assign({}, PV.cfg, { tema: null }); desenhar()');
  assert.equal(m.r('"data-theme" in __attr'), false);
  m.semTrava();
  m.r('ACOES["aj-tema"]({ v: "claro" }); ACOES["aj-tema"]({ v: "escuro" })');
  assert.equal(m.r('__attr["data-theme"]'), "light", "o segundo toque do mesmo dedo nao vale");
});

test("celebracoes: vibra e nao toca som de fabrica; cada chave grava cfg.celebracao inteiro e o efeito obedece", () => {
  const m = carregar({ agoraEm: AGORA });
  let h = abrir(m);
  assert.match(h, /<label class="aj-chave"><input type="checkbox" id="aj-vibrar" data-acao="aj-vibrar" checked><span>Vibrar ao concluir<\/span><\/label>/);
  assert.match(h, /<label class="aj-chave"><input type="checkbox" id="aj-som" data-acao="aj-som"><span>Tocar um som<\/span><\/label>/);
  toque(m, "aj-vibrar");
  assert.deepEqual(m.r("__cfg").pop(), { celebracao: { vibrar: false, som: false } });
  assert.equal(m.r("__brindes").pop(), "Vibração desligada.");
  toque(m, "aj-som");
  assert.deepEqual(m.r("__cfg").pop(), { celebracao: { vibrar: false, som: true } });
  assert.equal(m.r("__brindes").pop(), "Som ligado nas celebrações.");
  h = m.html();
  assert.match(h, /id="aj-vibrar" data-acao="aj-vibrar">/);
  assert.match(h, /id="aj-som" data-acao="aj-som" checked>/);
  m.r("var __vib = []; globalThis.navigator = { vibrate: p => { __vib.push(p); return true; } }; celebrar(3, {})");
  assert.deepEqual(m.r("__vib"), [], "vibracao desligada nos ajustes: celebrar nao vibra");
  toque(m, "aj-vibrar");
  m.r("celebrar(3, {})");
  assert.equal(m.r("__vib.length"), 1);
  const n = m.r("__cfg.length");
  m.semTrava();
  m.r('ACOES["aj-som"](); ACOES["aj-som"]()');
  assert.equal(m.r("__cfg.length"), n + 1, "o segundo toque do mesmo dedo nao desfaz o primeiro");
});

/* do 3.0 (registro.test.mjs): a chave saiu do Registro e mora nos Ajustes; o resto e igual */
test("a chave do lugar grava registro.lugar e avisa quando o aparelho negou", async () => {
  const NEGOU = "O aparelho não deixou. Libere a localização do Plano de Voo nas configurações.";
  const t = carregar({ agoraEm: AGORA });
  abrir(t);
  const marcada = () => /id="reg-lugar"[^>]*\bchecked\b/.test(refeita(t));
  assert.ok(refeita(t).includes("Guardar o lugar de cada mudança"));
  assert.equal(marcada(), true, "ligada de fabrica");
  t.semTrava();
  await t.r(`ACOES["reg-lugar"]()`);
  assert.deepEqual(t.r(`__cfg`).pop(), { "registro.lugar": false });
  assert.equal(marcada(), false);
  t.semTrava();
  await t.r(`ACOES["reg-lugar"]()`);
  assert.deepEqual(t.r(`__cfg`).pop(), { "registro.lugar": true });
  assert.equal(marcada(), true);
  assert.ok(!refeita(t).includes(NEGOU));
  t.r(`Lugar.negado = true`);
  assert.ok(refeita(t).includes(NEGOU));
  t.r(`PV.cfg = Object.assign({}, PV.cfg, { "registro.lugar": false })`);
  assert.ok(!refeita(t).includes(NEGOU), "desligado: nada a avisar");
  assert.ok(refeita(t).includes('data-ajuda="lugar"'));
  assert.deepEqual(t.r(`[AJUDA.lugar[0], AJUDA.registro[0], AJUDA.historico[0]]`), ["Lugar no registro", "Registro", "Histórico"]);
  // tudo o que grava por fora da pagina (Java e Ditado) nunca leva lugar, e a ajuda diz quais sao
  for (const sem of ["Ditado", "botões do aviso", "ícone Caixa de entrada", "Compartilhar"]) assert.ok(t.r(`AJUDA.lugar[1]`).includes(sem), sem);
});

test("tipos de aviso, ajustes do celular e revisao semanal (fazer agora, a ultima e a sequencia)", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("a")] });
  let h = abrir(m);
  assert.match(h, /data-acao="av-tipos"[^>]*>[\s\S]*?Tipos de aviso<\/button>/);
  assert.match(h, /Só no app do celular/);
  assert.match(h, /Você ainda não fez a revisão semanal\./);
  assert.match(h, /<button type="button" class="bt forte" data-acao="revisao">Fazer agora<\/button>/);
  m.r(`PV.cfg = { revisao: { ultima: ${AGORA - 3 * DIA}, sequencia: 4 } }`);
  assert.match(refeita(m), /Última revisão: 08\/12 · sequência de 4 semanas\./);
  m.r(`PV.cfg = { revisao: { ultima: ${AGORA - 12 * DIA}, sequencia: 4 } }`);
  assert.match(refeita(m), /Última revisão: 29\/11 · a sequência recomeça na próxima\./);
  m.r('Nativo.P = {}; Nativo.estado = { notificacoes: false, alarmesExatos: true, bateriaLivre: true }');
  assert.match(refeita(m), /Para os lembretes tocarem com o app fechado[\s\S]*Permitir avisos/, "o bloco do nativo.js");
  m.r('Nativo.estado = { notificacoes: true, alarmesExatos: true, bateriaLivre: true }');
  assert.match(refeita(m), /Nada a ajustar agora\./);
  toque(m, "av-tipos");
  assert.equal(m.r("folhaAtual.tiposDeAviso"), true, "a lista de tipos por cima");
  m.r("fecharFolha()");
  toque(m, "revisao");
  assert.equal(m.r("folhaAtual.revisao"), true, "a revisao guiada por cima");
});

test("exemplos: so aparecem quando existem; Apagar confirma e tira os itens (aqui e no arquivo) e os planos de exemplo", () => {
  const m = carregar({ agoraEm: AGORA, planos: [{ id: "px", exemplo: true, escalas: [] }, { id: "meu", escalas: [] }], itens: [item("ex1", { exemplo: true }), item("meu1")] });
  m.r(`PV.arquivo = [novoItem({ id: "ex2", exemplo: true, lista: "feito" }), novoItem({ id: "ex1", exemplo: true, lista: "lixo" }), novoItem({ id: "meu2", lista: "lixo" })]`);
  let h = abrir(m);
  assert.match(h, />Exemplos</);
  assert.match(h, /data-ajuda="exemplos"/);
  assert.match(h, /<button type="button" class="bt perigo" data-acao="limpar-exemplos">Apagar os exemplos<\/button>/);
  toque(m, "limpar-exemplos");
  assert.match(m.html(), /Apagar todos os exemplos\?/);
  assert.equal(m.r('__gravou.filter(g => g[0] === "apagarItem").length'), 0, "nada antes de confirmar");
  toque(m, "confirmar-ok");
  assert.deepEqual(m.r('__gravou.filter(g => g[0] === "apagarItem").map(g => g[1]).sort()'), ["ex1", "ex2"]);
  assert.deepEqual(m.r('__gravou.filter(g => g[0] === "apagarPlano").map(g => g[1])'), ["px"]);
  assert.deepEqual(m.r("PV.arquivo.map(i => i.id)"), ["meu2"]);
  assert.equal(m.r("__brindes").pop(), "Exemplos apagados. Agora é tudo seu.");
  assert.equal(m.r("folhaAtual.ajustes"), true, "volta para os Ajustes");
  h = m.html();
  assert.ok(!h.includes(">Exemplos<") && !h.includes("limpar-exemplos"), "sem exemplos, a parte some");
});

test("conta: o e-mail e Sair deste aparelho (confirma e avisa o que se perde); no modo local, sem Sair", async () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`PV.email = ${J("ana" + RUIM + "@x.com")}; Banco.nuvem = true; var __saiu = 0; Banco.sair = () => { __saiu++; return Promise.resolve(); }`);
  let h = abrir(m);
  assert.ok(h.includes(`Você entrou como <b>${m.r("esc(PV.email)")}</b>.`) && !h.includes("<img"));
  assert.match(h, /<button type="button" class="bt" data-acao="sair">Sair deste aparelho<\/button>/);
  toque(m, "sair");
  assert.match(m.html(), /Sair deste aparelho\? Seus dados continuam guardados; para voltar, você entra de novo com o código\./);
  assert.equal(m.r("__saiu"), 0);
  toque(m, "confirmar-ok");
  await m.esperar();
  assert.equal(m.r("__saiu"), 1);
  assert.equal(m.r("folhaAtual"), null, "as folhas fecham");
  m.r("PV.pendentes = 2");
  abrir(m);
  toque(m, "sair");
  assert.match(m.html(), /Há 2 mudanças deste aparelho que ainda não subiram e serão perdidas se você sair agora\. Sair mesmo assim\?/);
  m.r("PV.pendentes = 1; fecharFolha(); fecharFolha()");
  abrir(m);
  toque(m, "sair");
  assert.match(m.html(), /Há 1 mudança deste aparelho que ainda não subiu e será perdida se você sair agora\./);
  m.r("fecharTodasAsFolhas(); Banco.nuvem = false; PV.email = ''");
  h = abrir(m);
  assert.ok(!h.includes('data-acao="sair"'));
  assert.match(h, /Modo local: os dados estão só neste navegador\./);
});

test("exemplos: a lista de exemplo (dados de fabrica do modo local) sai junto com os itens dela; a lista do usuario fica", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`{ const X = EXEMPLOS(); for (const i of X.itens) PV.itens.set(i.id, i); PV.cfg = Object.assign({}, X.cfg, { "lista.minha": { nome: "Filmes", ordem: 2, ver: "tick", relembrar: false } }); }`);
  const L = m.r(`listasCompletas().map(l => l.nome)`);
  assert.deepEqual(L, ["Um dia", "Exemplo: filmes", "Filmes"], "a lista de exemplo existe e e valida");
  assert.ok(m.r(`[...PV.itens.values()].some(i => i.lista === "colecao" && i.colecao === "ex-filmes" && i.exemplo)`), "com itens de exemplo");
  abrir(m);
  toque(m, "limpar-exemplos");
  toque(m, "confirmar-ok");
  assert.deepEqual(m.r("__cfg"), [{ "lista.ex-filmes": null }]);
  assert.deepEqual(m.r(`listasCompletas().map(l => l.nome)`), ["Um dia", "Filmes"]);
});

/* ---------- Seu nome (listas compartilhadas) ---------- */
test("ajustes: seu nome", async () => {
  const m = carregar({ agoraEm: AGORA, globais: { compartilhar: {} } });
  m.r(`Banco.nuvem = true; PV.pessoas = new Map(); PV.email = "bia@exemplo.com"`);
  let h = abrir(m);
  assert.match(h, /Seu nome/);
  assert.match(h, /Seu nome para quem compartilha com você\./);
  assert.match(h, /id="aj-nome"[^>]*maxlength="40"[^>]*value="bia"|id="aj-nome"[^>]*value="bia"[^>]*maxlength="40"/, "sem nome ainda: a parte do e-mail antes do @");
  assert.match(h, /data-acao="aj-nome"/);
  m.r(`PV.pessoas.set(PV.eu, { nome: "Bia <b>", email: "bia@exemplo.com" })`);
  h = refeita(m);
  assert.ok(h.includes('value="Bia &lt;b&gt;"'), "o nome e escapado");
  m.preencher({ "aj-nome": "Bia" });
  toque(m, "aj-nome");
  await m.esperar();
  assert.deepEqual(m.r('__gravou.filter(g => g[0] === "mudarMeuNome")'), [["mudarMeuNome", "Bia"]]);
  assert.ok(m.r("__brindes").includes("Nome salvo."));
  const r = carregar({ agoraEm: AGORA, globais: { compartilhar: { mudarMeuNome: "O nome tem de 1 a 40 letras." } } });
  r.r("Banco.nuvem = true");
  abrir(r); r.preencher({ "aj-nome": "" }); toque(r, "aj-nome");
  await r.esperar();
  assert.ok(r.r("__brindes").includes("O nome tem de 1 a 40 letras."));
});
test("ajustes: sem a nuvem, sem Seu nome", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r("Banco.nuvem = false");
  assert.ok(!abrir(m).includes("aj-nome"));
});

test("IA: o botao desliga e liga, e grava ia.desligada true e depois null", () => {
  const m = carregar({ agoraEm: AGORA });
  let h = abrir(m);
  assert.match(h, /data-acao="aj-ia">Desligar a IA<\/button>/);
  assert.ok(m.r("AJUDA.ajia[1]").includes("sessão"), "a ajuda diz por que o botao existe");
  toque(m, "aj-ia");
  assert.deepEqual(m.r("__cfg").pop(), { "ia.desligada": true });
  assert.equal(m.r("__brindes").pop(), "IA desligada: ela não lê nem muda mais nada.");
  assert.match(m.html(), /data-acao="aj-ia">Ligar a IA de novo<\/button>/);
  toque(m, "aj-ia");
  assert.deepEqual(m.r("__cfg").pop(), { "ia.desligada": null });
  assert.equal(m.r("__brindes").pop(), "IA ligada de novo.");
  assert.match(m.html(), />Desligar a IA<\/button>/);
});
