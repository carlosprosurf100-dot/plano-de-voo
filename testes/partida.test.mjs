// A partida da pagina (src/acoes.js), a ponte do Ditado e o aviso de lembrete com a pagina aberta (src/voz.js) e a
// tela de entrar (src/entrar.js). O aviso de lembrete vem do programa.test.mjs do 3.0.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const SRC = new URL("../src/", import.meta.url);
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026, meio-dia
const palco = m => m.el("palco").innerHTML;
const voz = m => m.r('document.getElementById("voz-texto").value');
const ditar = (m, dado) => m.r(`document.getElementById("voz-texto").value = ${J(typeof dado === "string" ? dado : J(dado))}`);
/* o banco de mentira do apoio, com o que o Ditado usa */
const comDitado = m => m.r(`Banco.existeItem = async id => PV.itens.has(id); Banco.gravarItem = async it => Banco.item(it);`);

/* A pagina inteira dando a partida: os dados ainda nao chegaram (PV.pronto falso), o banco guarda quem avisar
   (__ligou), os relogios ficam anotados (__intervalos) e o botao escondido do Ditado guarda o seu ouvinte. */
function partida({ hash = "", itens = [], estado } = {}) {
  const m = carregar({ agoraEm: AGORA, itens });
  m.campos["#mais"] = { addEventListener() {} };
  m.r(`var __ligou = null, __intervalos = [], __ouvintesVoz = {};
    this.setInterval = (fn, ms) => { __intervalos.push({ fn, ms }); return __intervalos.length; };
    PV.pronto = false;
    Banco.ligar = fn => { __ligou = fn; };
    document.getElementById("voz-anotar").addEventListener = (tipo, fn) => { __ouvintesVoz[tipo] = fn; };
    location.hash = ${J(hash)};`);
  if (estado !== undefined) m.r(`history.replaceState(${J(estado)}, "", ${J(hash)})`);  // a entrada que o F5 deixou
  comDitado(m);
  m.r(readFileSync(new URL("acoes.js", SRC), "utf8"));
  return m;
}
const chegaram = m => m.r("PV.pronto = true; __ligou()");

/* ---------- a partida ---------- */
test("partida: a pagina desenha o esqueleto antes de PV.pronto e a tela Hoje quando os dados chegam", () => {
  const m = partida();
  assert.match(palco(m), /class="esqueleto"/);
  assert.equal(m.r("typeof __ligou"), "function", "o banco foi ligado e avisa a pagina");
  chegaram(m);
  assert.doesNotMatch(palco(m), /esqueleto/);
  assert.equal(m.r("T.rota"), "hoje");
  assert.match(palco(m), /class="ceu-do-dia/);
});

/* F5 com uma folha aberta: o navegador guarda a entrada com o { pv } da folha. Sem zerar, a proxima folha marcaria
   { pv: 1 } por cima, e o primeiro voltar (que cai na entrada { pv: 2 }) nao fecharia nada. */
test("partida depois do F5 com uma folha aberta: o { pv } velho sai da entrada, e o primeiro voltar fecha a proxima folha", async () => {
  const m = partida({ hash: "#hoje", estado: { pv: 2 } });
  const { lista, atual } = m.entradas();
  assert.deepEqual(lista[atual], { estado: null, hash: "#hoje" }, "o endereco fica, o estado sai");
  chegaram(m);
  m.r('abrirFolha({ desenhar: () => "<p>folha</p>" })');
  await m.assentar();
  m.voltar();
  await m.assentar();
  assert.equal(m.r("folhaAtual"), null, "o voltar do Android fechou a folha");
  const sem = partida({ hash: "#hoje" });
  assert.deepEqual(sem.historia(), [], "sem estado velho, o historico nem e tocado");
});

/* As gravacoes guardadas no aparelho (telas-processos.js): conferidas quando os dados chegam (com a conta aberta) e
   tentadas de novo a cada minuto (a internet fraca do 4G pode nunca disparar o online). */
test("partida: as gravacoes guardadas sao conferidas quando os dados chegam e tentadas de novo a cada minuto", () => {
  const m = partida();
  m.r("var __conferiu = 0, __tentou = []; procConferirGuardadas = () => { __conferiu++; }; procEnviarGuardadas = o => { __tentou.push(o); };");
  chegaram(m);
  assert.ok(m.r("__conferiu") >= 1);
  m.r("for (const i of __intervalos) if (i.ms === 60000) i.fn()");
  assert.deepEqual(m.r("__tentou"), [{ calado: true, porTempo: true }]);
});

test("partida: liga o botao do Ditado e confere os lembretes a cada 20 s", () => {
  const m = partida();
  assert.equal(m.r("__ouvintesVoz.click === receberFraseDitada"), true);
  assert.equal(m.r("__intervalos.some(i => i.fn === conferirLembretes && i.ms === 20000)"), true);
});

test("partida no endereco de uma aba (#memoria): o gancho da aba roda uma vez, quando os dados chegam", () => {
  const m = partida({ hash: "#memoria" });
  m.r("var __entrou = 0; registrarEntrada('memoria', () => { __entrou++; })");
  assert.equal(m.r("T.rota"), "memoria");
  assert.equal(m.r("__entrou"), 0, "sem os dados (e sem a conta), nao busca nada");
  chegaram(m);
  assert.equal(m.r("__entrou"), 1);
  m.r("__ligou(); __ligou()");
  assert.equal(m.r("__entrou"), 1, "os dados que chegam depois nao entram de novo na aba");
});

/* O nome da lista na frente (listas-nome.js): a arrumacao do aoMudarDados leva o item, antes do desenho; quem esta com o
   app aberto ve o aviso de sempre. Na nuvem, so com o banco recem-lido (o cache do aparelho pode estar velho). */
test("aoMudarDados leva pelo nome antes de desenhar: Foi para Filmes., e a faixa da Entrada já mostra; com o cache, espera o banco", () => {
  const m = partida({ hash: "#entrada", itens: [{ id: "v", titulo: "lista filmes Interestelar", lista: "entrada", plano: null, escala: null, criado: AGORA }] });
  m.r('PV.cfg = { "lista.f": { nome: "Filmes", ordem: 1, criada: 1 } }');
  m.r("Banco.nuvem = true; PV.leuEm = PV.frescoEm = 0");  // abriu com o que estava no aparelho
  chegaram(m);
  assert.equal(m.it("v").lista, "entrada", "com o cache, nada muda");
  m.r("PV.leuEm = PV.frescoEm = agora(); __ligou()");  // a leitura do banco chegou
  assert.deepEqual([m.it("v").lista, m.it("v").colecao, m.it("v").titulo], ["colecao", "f", "Interestelar"]);
  assert.equal(m.r("__brindes.at(-1)"), "Foi para Filmes.");
  assert.match(palco(m), /Foram direto para as listas[^]*Interestelar/, "o desenho ja vem com o item levado");
  const n = m.r("__brindes.length");
  m.r("__ligou()");
  assert.equal(m.r("__brindes.length"), n, "nada novo, nada dito");
});

test("o atalho TIPOS saiu: o link de captura do app le TIPOS_DE_CAPTURA; nada do programa do PC do 3.0 (window.claude)", () => {
  const m = carregar();
  assert.equal(m.r("typeof TIPOS"), "undefined");
  for (const arq of readdirSync(SRC).filter(a => a.endsWith(".js"))) {
    assert.doesNotMatch(readFileSync(new URL(arq, SRC), "utf8"), /window\.claude/, arq);
  }
});

/* ---------- a ponte do Ditado (#voz-texto e #voz-anotar) ---------- */
test("#voz-anotar grava o item voz-<id> na caixa de entrada e responde OK:<id>; a mesma frase de novo nao duplica", async () => {
  const m = partida();
  chegaram(m);
  ditar(m, { id: "ab12", texto: "  comprar pão  ", quando: "2026-12-10T09:30:00.000Z" });
  const espera = m.r("__ouvintesVoz.click()");
  assert.equal(voz(m), "AGUARDE:ab12", "enquanto grava, o Ditado espera");
  await espera;
  assert.equal(voz(m), "OK:ab12");
  const it = m.it("voz-ab12");
  assert.deepEqual([it.titulo, it.nota, it.lista, it.origem, it.criado], ["comprar pão", "", "entrada", "voz", Date.parse("2026-12-10T09:30:00.000Z")]);
  ditar(m, { id: "ab12", texto: "comprar pão", quando: "2026-12-10T09:30:00.000Z" });
  await m.r("__ouvintesVoz.click()");
  assert.equal(voz(m), "OK:ab12", "chegou de novo (o Ditado nao leu o OK): responde OK sem gravar outra vez");
  assert.equal(m.r('__gravou.filter(g => g[0] === "item" && g[1].id === "voz-ab12").length'), 1);
});

test("Ditado: o id so com letras, numeros e hifen; frase longa vira titulo de 280 e nota inteira; sem quando, agora", async () => {
  const m = carregar({ agoraEm: AGORA });
  comDitado(m);
  const longa = "a".repeat(300);
  ditar(m, { id: "x y<z>-1", texto: longa });
  await m.r("receberFraseDitada()");
  assert.equal(voz(m), "OK:xyz-1");
  const it = m.it("voz-xyz-1");
  assert.deepEqual([it.titulo.length, it.nota, it.criado], [280, longa, AGORA]);
});

test("Ditado: os erros que ele le (formato, vazio, carregando, banco)", async () => {
  const m = carregar({ agoraEm: AGORA });
  comDitado(m);
  ditar(m, "isto nao e json");
  await m.r("receberFraseDitada()");
  assert.equal(voz(m), "ERRO:formato");
  for (const dado of [{ id: "a1", texto: "  " }, { texto: "sem id" }, { id: "<>", texto: "id sem nada valido" }, null]) {
    ditar(m, dado);
    await m.r("receberFraseDitada()");
    assert.equal(voz(m), "ERRO:vazio", J(dado));
  }
  m.r("PV.pronto = false");
  ditar(m, { id: "c1", texto: "cedo demais" });
  await m.r("receberFraseDitada()");
  assert.equal(voz(m), "ERRO:carregando");
  m.r('PV.pronto = true; Banco.gravarItem = async () => { throw new Error("sem rede"); }');
  ditar(m, { id: "d1", texto: "sem banco" });
  await m.r("receberFraseDitada()");
  assert.equal(voz(m), "ERRO:banco", "sem OK o Ditado guarda a frase e tenta de novo");
  assert.equal(m.it("voz-d1"), undefined);
});

/* ---------- o aviso de lembrete com a pagina aberta (programa.test.mjs do 3.0) ---------- */
test("com a pagina aberta, so avisa tarefa de lista ativa: passo, item guardado e concluida nao", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`(() => { const d = new Date(agora() - 60000), quando = diaISO(d) + "T" + dois(d.getHours()) + ":" + dois(d.getMinutes());
    for (const lista of ["proximas", "passo", "origem", "feito"]) PV.itens.set(lista, novoItem({ id: lista, titulo: lista, lista, plano: "p", quando }));
    __brindes.length = 0; conferirLembretes(); conferirLembretes(); })()`);
  assert.deepEqual(m.r("__brindes"), ["Lembrete: proximas"]);
});

test("lembrete: so na janela de 5 min; o que ja passou dela nao avisa nunca; a hora mudada avisa de novo", () => {
  const m = carregar({ agoraEm: AGORA });
  m.r(`PV.itens.set("velho", novoItem({ id: "velho", titulo: "velho", lista: "proximas", quando: "2026-12-10T11:50" }));
    PV.itens.set("futuro", novoItem({ id: "futuro", titulo: "futuro", lista: "proximas", quando: "2026-12-10T12:10" }));
    PV.itens.set("feito", novoItem({ id: "feito", titulo: "feito", lista: "proximas", quando: "2026-12-10T11:58", feitoEm: 1 }));
    __brindes.length = 0; conferirLembretes()`);
  assert.deepEqual(m.r("__brindes"), []);
  m.r('PV.itens.get("futuro").quando = "2026-12-10T11:59"; conferirLembretes(); conferirLembretes()');
  assert.deepEqual(m.r("__brindes"), ["Lembrete: futuro"]);
  m.r('PV.itens.get("velho").quando = "2026-12-10T11:58"; PV.pronto = false; conferirLembretes()');
  assert.equal(m.r("__brindes.length"), 1, "antes dos dados, nada");
  m.r("PV.pronto = true; conferirLembretes()");
  assert.deepEqual(m.r("__brindes"), ["Lembrete: futuro", "Lembrete: velho"]);
});

/* ---------- entrar na conta ---------- */
const entrar = (m, etapa = "email", mais = {}) => { m.r(`Object.assign(Entrar, ${J(Object.assign({ etapa, email: "", erro: "", enviando: false }, mais))})`); return m.r("telaEntrar()"); };

test("entrar: a marca PLANO DE VOO, o e-mail num campo com rotulo e ?, o botao forte num cartao, sem style solto", () => {
  const m = carregar();
  const h = entrar(m, "email", { email: RUIM });
  assert.match(h, /PLANO DE VOO|Plano de Voo/);
  assert.match(h, /<h1[^>]*>/);
  assert.match(h, /<form data-form="entrar-email" class="cartao[^"]*"/);
  assert.match(h, /<div class="campo"><div class="rotulo-linha"><label class="rotulo" for="entrar-email">[^<]+<\/label><button type="button" class="ajuda" data-ajuda="entrar"/);
  assert.match(h, /<input type="email" id="entrar-email" name="email"/);
  assert.match(h, /<button class="bt forte" type="submit">Enviar o código<\/button>/);
  assert.doesNotMatch(h, /style="/);
  assert.ok(!h.includes(RUIM), "o e-mail digitado passa por esc()");
  assert.ok(m.r("Array.isArray(AJUDA.entrar)"));
});

test("entrar: a etapa do codigo diz para onde foi, tem o campo com rotulo e ?, Entrar e Trocar o e-mail; o erro diz o que fazer", () => {
  const m = carregar();
  const h = entrar(m, "codigo", { email: RUIM, erro: "Código errado ou vencido. <b>x</b>" });
  assert.match(h, /<form data-form="entrar-codigo" class="cartao[^"]*"/);
  assert.match(h, /<label class="rotulo" for="entrar-codigo">[^<]+<\/label><button type="button" class="ajuda" data-ajuda="entrar"/);
  assert.match(h, /<input type="text" id="entrar-codigo" name="codigo" inputmode="numeric"/);
  assert.match(h, /<button class="bt forte" type="submit">Entrar<\/button>/);
  assert.match(h, /data-acao="entrar-voltar"[^>]*>Trocar o e-mail</);
  assert.match(h, /role="alert"[^>]*>Código errado ou vencido\. &lt;b&gt;x&lt;\/b&gt;</);
  assert.doesNotMatch(h, /style="/);
  assert.ok(!h.includes(RUIM));
  assert.match(entrar(m, "codigo", { enviando: true }), /<button class="bt forte" type="submit" disabled>Conferindo…<\/button>/);
  for (const e of ["token has expired", "rate limit", "Signups not allowed for otp", "Failed to fetch", "outra coisa"]) {
    assert.match(m.r(`mensagemDeLogin({ message: ${J(e)} })`), /(Confira|tente|Espere|Tente|Use|use)/, e);
  }
});

test("entrar: e-mail -> codigo -> dentro, com o banco; o erro do banco aparece e a etapa fica", async () => {
  const m = carregar();
  m.r(`var __pediu = []; Banco.enviarCodigo = async e => { __pediu.push(["codigo", e]); };
    Banco.confirmarCodigo = async (e, c) => { __pediu.push(["entrar", e, c]); }; Banco.fotos = { url: async () => "" };`);
  assert.equal(await m.r('FORMS_ENTRAR["entrar-email"]({ email: { value: "  Carlos@Exemplo.com " } })'), "folha");
  assert.deepEqual([m.r("Entrar.email"), m.r("Entrar.etapa"), m.r("Entrar.erro")], ["carlos@exemplo.com", "codigo", ""]);
  await m.r('FORMS_ENTRAR["entrar-codigo"]({ codigo: { value: " 123456 " } })');
  assert.deepEqual(m.r("__pediu"), [["codigo", "carlos@exemplo.com"], ["entrar", "carlos@exemplo.com", "123456"]]);
  assert.deepEqual([m.r("Entrar.etapa"), m.r("Cap.fotos === Banco.fotos")], ["email", true]);
  m.r('Banco.enviarCodigo = async () => { throw new Error("email rate limit exceeded"); }');
  await m.r('FORMS_ENTRAR["entrar-email"]({ email: { value: "c@x.com" } })');
  assert.deepEqual([m.r("Entrar.etapa"), m.r("Entrar.enviando")], ["email", false]);
  assert.match(m.r("telaEntrar()"), /Espere um minuto/);
});
