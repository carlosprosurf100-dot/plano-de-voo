// As telas da escolha do banco: o "Usar outro banco" da tela de entrar, o "Trocar de banco" dos Ajustes e a pergunta
// do link aberto. Ref e chaves de mentira, montadas aqui.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const REF = "abcdefghijklmnopqrst", OUTRO = "tsrqponmlkjihgfedcba";
const jwt = p => `${b64({ alg: "HS256", typ: "JWT" })}.${b64(p)}.assinatura`;
const ANON = jwt({ iss: "supabase", ref: REF, role: "anon" });
const SITE = "https://carlosprosurf100-dot.github.io/plano-de-voo/";
const LINK = SITE + "#conectar=" + b64({ u: REF, k: ANON, n: "Ana" });
const ATUAL = { ref: OUTRO, url: "https://" + OUTRO + ".supabase.co", chave: jwt({ ref: OUTRO, role: "anon" }), nome: "", padrao: true };
const J = JSON.stringify;

function guardaDe(inicial = {}) {
  const mapa = new Map(Object.entries(inicial));
  return { getItem: k => (mapa.has(k) ? mapa.get(k) : null), setItem: (k, v) => mapa.set(k, String(v)), removeItem: k => mapa.delete(k),
    get length() { return mapa.size; }, key: i => [...mapa.keys()][i] ?? null, chaves: () => [...mapa.keys()].sort() };
}
/* a pagina com um aparelho de mentira: a guarda, o reload contado e o Banco.sair contado */
function pagina(inicial = {}, atual = ATUAL) {
  const guarda = guardaDe(inicial);
  const m = carregar({ globais: { localStorage: guarda } });
  m.r(`var __recarregou = 0, __saiu = 0; location.reload = () => { __recarregou++; };
    Banco.sair = () => { __saiu++; return Promise.resolve(); }; Banco.nuvem = true; Conexao.atual = ${J(atual)};`);
  return { m, guarda };
}
const toque = (m, nome, d = {}) => { m.semTrava(); return m.r(`(ACOES[${J(nome)}] || ACOES_ENTRAR[${J(nome)}])(${J(d)})`); };
const entrar = (m, etapa = "email", mais = {}) => { m.r(`Object.assign(Entrar, ${J(Object.assign({ etapa, email: "", erro: "", enviando: false }, mais))})`); return m.r("telaEntrar()"); };

test("tela de entrar do banco padrao: sem linha de banco e com Usar outro banco", () => {
  const { m } = pagina();
  const h = entrar(m);
  assert.ok(!h.includes("Banco de"));
  assert.match(h, /<button class="bt leve" type="button" data-acao="entrar-outro-banco">Usar outro banco<\/button>/);
});

test("tela de entrar de banco conectado: diz de quem e o banco", () => {
  const { m } = pagina({}, { ...ATUAL, nome: "Ana", padrao: false });
  assert.match(entrar(m), /<p class="sub">Banco de <b>Ana<\/b><\/p>/);
});

test("Usar outro banco abre o passo de colar; Voltar volta", () => {
  const { m } = pagina();
  entrar(m);
  toque(m, "entrar-outro-banco");
  const h = m.r("telaEntrar()");
  assert.match(h, /<form data-form="entrar-banco"/);
  assert.match(h, /Link de conexão/);
  assert.match(h, /placeholder="Cole aqui o link que você recebeu"/);
  assert.match(h, />Conectar<\/button>/);
  assert.match(h, /data-acao="entrar-voltar"[^>]*>Voltar</);
  assert.ok(!h.includes('data-acao="entrar-outro-banco"'));
  toque(m, "entrar-voltar");
  assert.equal(m.r("Entrar.etapa"), "email");
});

test("os controles novos tem o seu ?: Usar outro banco, o campo do link e o Trocar de banco dos Ajustes", () => {
  const { m } = pagina();
  assert.match(entrar(m), /data-acao="entrar-outro-banco">Usar outro banco<\/button><button type="button" class="ajuda" data-ajuda="conectar"/);
  assert.match(entrar(m, "banco"), /Link de conexão<\/label><button type="button" class="ajuda" data-ajuda="conectar"/);
  assert.ok(m.r('Array.isArray(AJUDA.conectar) && AJUDA.conectar[0] === "Usar outro banco"'));
  m.r("ajAbrir()");
  assert.match(m.html(), /data-acao="aj-trocar-banco">Trocar de banco<\/button><button type="button" class="ajuda" data-ajuda="banco"/);
});

test("colar link valido troca", async () => {
  const { m, guarda } = pagina({ "pv:fila": "[]", "pv-sessao-x": "1", "pv:aparelho": "a1", "pv:cache": "{}" });
  entrar(m, "banco");
  await m.r(`FORMS_ENTRAR["entrar-banco"]({ link: { value: ${J("  " + LINK + "\nVeja o app no celular.")} } })`);
  assert.equal(m.r("__recarregou"), 1);
  assert.deepEqual(JSON.parse(guarda.getItem("pv:banco")), { ref: REF, url: "https://" + REF + ".supabase.co", chave: ANON, nome: "Ana" });
  assert.deepEqual(guarda.chaves(), ["pv:aparelho", "pv:banco"]);
});

test("colar o link do mesmo banco nao mexe em nada: fila, cache e sessao ficam, e segue para o e-mail", async () => {
  const inicial = { "pv:fila": '[{"x":1},{"y":2}]', "pv-sessao-x": "1", "pv:aparelho": "a1", "pv:cache": "{}", "pv:banco": "{}" };
  const { m, guarda } = pagina(inicial, { ...ATUAL, ref: REF, url: "https://" + REF + ".supabase.co", nome: "Ana", padrao: false });
  entrar(m, "banco");
  await m.r(`FORMS_ENTRAR["entrar-banco"]({ link: { value: ${J(LINK)} } })`);
  assert.equal(m.r("__recarregou"), 0);
  assert.deepEqual(guarda.chaves(), Object.keys(inicial).sort());
  assert.equal(guarda.getItem("pv:fila"), inicial["pv:fila"]);
  assert.equal(m.r("Entrar.etapa"), "email");
  assert.deepEqual(m.r("__brindes"), ["Este já é o banco deste aparelho."]);
  assert.equal(m.r("Conexao.pedido"), null);
});

test("colar link de outro banco com mudancas esperando pergunta antes e Manter nao muda nada", async () => {
  const inicial = { "pv:fila": '[{"x":1},{"y":2},{"z":3}]', "pv-sessao-x": "1", "pv:aparelho": "a1", "pv:cache": "{}" };
  const { m, guarda } = pagina(inicial);
  entrar(m, "banco");
  await m.r(`FORMS_ENTRAR["entrar-banco"]({ link: { value: ${J(LINK)} } })`);
  assert.match(m.html(), /Este link liga este aparelho ao banco de <b>Ana<\/b>\. Trocar agora tira este aparelho do banco atual, e 3 mudanças que ainda não subiram se perdem\./);
  assert.equal(m.r("__recarregou"), 0);
  assert.deepEqual(guarda.chaves(), Object.keys(inicial).sort(), "nada mudou ate responder");
  toque(m, "fechar-folha");  // Manter
  assert.equal(m.r("Conexao.pedido"), null);
  assert.equal(m.r("__recarregou"), 0);
  assert.deepEqual(guarda.chaves(), Object.keys(inicial).sort());
  assert.equal(guarda.getItem("pv:fila"), inicial["pv:fila"]);
  assert.equal(m.r("Entrar.etapa"), "banco");
});

test("colar link de outro banco com mudancas esperando e responder Trocar troca", async () => {
  const { m, guarda } = pagina({ "pv:fila": '[{"x":1}]', "pv-sessao-x": "1", "pv:aparelho": "a1", "pv:cache": "{}" });
  entrar(m, "banco");
  await m.r(`FORMS_ENTRAR["entrar-banco"]({ link: { value: ${J(LINK)} } })`);
  assert.match(m.html(), /, e 1 mudança que ainda não subiu se perde\./);
  toque(m, "confirmar-ok");
  await m.esperar();
  assert.equal(m.r("__recarregou"), 1);
  assert.equal(JSON.parse(guarda.getItem("pv:banco")).ref, REF);
  assert.deepEqual(guarda.chaves(), ["pv:aparelho", "pv:banco"]);
});

test("colar link invalido avisa e nao troca", async () => {
  const { m, guarda } = pagina({ "pv:fila": "[]", "pv:aparelho": "a1" });
  entrar(m, "banco");
  await m.r('FORMS_ENTRAR["entrar-banco"]({ link: { value: "oi, tudo bem?" } })');
  assert.match(m.r("telaEntrar()"), /Este link não é um link de conexão do Plano de Voo\. Copie de novo a mensagem inteira e cole aqui\./);
  assert.equal(m.r("__recarregou"), 0);
  assert.equal(guarda.getItem("pv:banco"), null);
  assert.deepEqual(guarda.chaves(), ["pv:aparelho", "pv:fila"]);
  assert.equal(m.r("Entrar.etapa"), "banco");
});

test("trocarDeBanco: so sai da conta se tem e-mail, aguenta Banco.sair falhar e sempre recarrega", async () => {
  const { m, guarda } = pagina({ "pv:fila": '[1]', "pv:banco": "{}" });
  m.r('Banco.sair = () => { __saiu++; return Promise.reject(new Error("sem rede")); }');
  await m.r("trocarDeBanco(null)");
  assert.equal(m.r("__saiu"), 0, "sem e-mail nao chama sair");
  m.r('PV.email = "a@b.c"');
  await m.r("trocarDeBanco(null)");
  assert.deepEqual([m.r("__saiu"), m.r("__recarregou"), guarda.getItem("pv:banco"), guarda.getItem("pv:fila")], [1, 2, null, null]);
});

test("ajustes trocar de banco pergunta e volta ao padrao", async () => {
  const { m, guarda } = pagina({ "pv:banco": "{}", "pv:fila": "[]", "pv:aparelho": "a1" }, { ...ATUAL, nome: "Ana", padrao: false });
  m.r('PV.email = "ana@x.com"');
  m.r('ajAbrir()');
  const h = m.html();
  assert.match(h, /Banco de <b>Ana<\/b>\./);
  assert.match(h, /data-ajuda="banco"/);
  assert.match(h, /<button type="button" class="bt" data-acao="aj-trocar-banco">Trocar de banco<\/button>/);
  assert.ok(m.r('Array.isArray(AJUDA.banco) && AJUDA.banco[0] === "Banco"'));
  toque(m, "aj-trocar-banco");
  assert.match(m.html(), /Trocar de banco\? Este aparelho sai deste banco e volta para a tela de entrar\. Seus dados continuam guardados no banco; o que ainda não subiu por falta de internet se perde\./);
  assert.match(m.html(), />Trocar<\/button>/);
  assert.equal(m.r("__saiu"), 0);
  toque(m, "fechar-folha");  // cancelar: nada muda
  assert.deepEqual([m.r("__saiu"), m.r("__recarregou"), guarda.getItem("pv:banco")], [0, 0, "{}"]);
  m.r("ajAbrir()");
  toque(m, "aj-trocar-banco");
  toque(m, "confirmar-ok");
  await m.esperar();
  assert.deepEqual([m.r("__saiu"), m.r("__recarregou"), guarda.getItem("pv:banco")], [1, 1, null]);
});

test("ajustes: o banco padrao nao mostra a linha, mas oferece Trocar de banco", () => {
  const { m } = pagina();
  m.r("ajAbrir()");
  assert.ok(!m.html().includes("Banco de <b>"));
  assert.match(m.html(), /data-acao="aj-trocar-banco"/);
});

test("pedido de banco num aparelho com fila pergunta antes", async () => {
  const { m, guarda } = pagina({ "pv:fila": '[{"a":1},{"b":2}]', "pv:aparelho": "a1" });
  m.r(`Conexao.pedido = conexaoDoLink(${J(LINK)})`);
  m.r("conexaoAvisarNaPartida()");
  assert.match(m.html(), /Este link liga este aparelho ao banco de <b>Ana<\/b>\. Trocar agora tira este aparelho do banco atual, e 2 mudanças que ainda não subiram se perdem\./);
  assert.match(m.html(), />Manter<\/button>/);
  assert.match(m.html(), />Trocar<\/button>/);
  const antes = guarda.chaves();
  toque(m, "fechar-folha");  // Manter
  assert.equal(m.r("Conexao.pedido"), null);
  assert.deepEqual([guarda.chaves(), m.r("__recarregou")], [antes, 0]);
  m.r("conexaoAvisarNaPartida()");
  assert.equal(m.r("folhaAtual"), null, "pergunta so uma vez");

  m.r(`Conexao.pedido = conexaoDoLink(${J(LINK)}); conexaoPerguntou = false; PV.pendentes = 0`);
  guarda.setItem("pv:fila", '[{"a":1}]');
  m.r("conexaoAvisarNaPartida()");
  assert.match(m.html(), /, e 1 mudança que ainda não subiu se perde\./);
  toque(m, "confirmar-ok");
  await m.esperar();
  assert.equal(JSON.parse(guarda.getItem("pv:banco")).ref, REF);
  assert.equal(m.r("__recarregou"), 1);
});

test("pedido sem nada na fila nao fala de mudancas perdidas", () => {
  const { m } = pagina({ "pv-sessao-x": "1" });
  m.r(`Conexao.pedido = conexaoDoLink(${J(LINK)}); conexaoAvisarNaPartida()`);
  assert.match(m.html(), /do banco atual\.<\/p>/);
  assert.ok(!m.html().includes("se perde"));
});

const LINK_RUIM = "O link de conexão aberto não é válido. Peça o link de novo.";
test("link invalido, com a conta aberta: aviso passageiro (brinde), uma vez, e que nao some com a primeira leitura", () => {
  const { m } = pagina();
  m.r("Conexao.linkInvalido = true; conexaoAvisarNaPartida()");
  assert.deepEqual(m.r("__brindes"), [LINK_RUIM]);
  assert.equal(m.r("PV.erro"), "", "nao fica em PV.erro: a leitura do banco o apagaria na hora");
  m.r("conexaoAvisarNaPartida()");
  assert.equal(m.r("__brindes.length"), 1);
  assert.equal(m.r("Conexao.linkInvalido"), false);
});

test("link invalido antes de entrar: o aviso aparece na tela de entrar", () => {
  const { m } = pagina();
  m.r("PV.precisaEntrar = true; PV.pronto = false; Conexao.linkInvalido = true; conexaoAvisarNaPartida()");
  assert.equal(m.r("Entrar.erro"), LINK_RUIM);
  assert.match(m.r("telaAtual()"), /O link de conexão aberto não é válido\. Peça o link de novo\./);
  assert.equal(m.r("Conexao.linkInvalido"), false);
});

test("colar um link de conexao na barra com a pagina aberta recarrega, para a partida le-lo", async () => {
  const { m } = pagina();
  m.seguirLink("#conectar=xyz");
  await m.assentar();
  assert.equal(m.r("__recarregou"), 1);
  m.seguirLink("#planos");
  await m.assentar();
  assert.equal(m.r("__recarregou"), 1, "outro endereco nao recarrega");
});

/* ---- banco pausado: a tela de entrar ---- */
const PESSOA = { ...ATUAL, ref: REF, url: "https://" + REF + ".supabase.co", nome: "Ana", padrao: false };
function paginaComRede(atual, roteiro) {
  const fetch = async url => {
    const x = roteiro(url);
    if (x === "cai") throw new TypeError("Failed to fetch");
    return { status: x.status, ok: x.status < 300, text: async () => x.corpo || "" };
  };
  const guarda = guardaDe();
  const m = carregar({ globais: { localStorage: guarda, fetch } });
  m.r(`Banco.enviarCodigo = () => Promise.reject(new Error("Failed to fetch")); Banco.nuvem = true; Conexao.atual = ${J(atual)};`);
  return m;
}
const PAUSADO = u => (u.endsWith("/auth/v1/health") ? { status: 540, corpo: "Project paused. Please unpause the project before proceeding." } : { status: 200 });

test("entrar mostra pausado no banco de uma pessoa", async () => {
  const m = paginaComRede(PESSOA, PAUSADO);
  entrar(m, "email", { email: "a@b.c" });
  m.r(`Entrar.email = "a@b.c"`);
  await m.r(`FORMS_ENTRAR["entrar-email"]({ email: { value: "a@b.c" } })`);
  assert.match(m.r("Entrar.erro"), /^O banco deste Plano de Voo não está respondendo, e o mais provável é que esteja pausado/);
  assert.match(m.r("Entrar.erro"), /Resume project/);
  assert.equal(m.r("Entrar.enviando"), false);
});

test("sem internet continua dizendo sem conexao", async () => {
  const m = paginaComRede(PESSOA, () => "cai");
  await m.r(`FORMS_ENTRAR["entrar-email"]({ email: { value: "a@b.c" } })`).catch(() => {});
  assert.equal(m.r("Entrar.erro"), "Sem conexão. Confira a internet e tente de novo.");
});

test("no banco padrao o login continua dizendo sem conexao mesmo com banco mudo", async () => {
  const m = paginaComRede(ATUAL, PAUSADO);
  await m.r(`FORMS_ENTRAR["entrar-email"]({ email: { value: "a@b.c" } })`).catch(() => {});
  assert.equal(m.r("Entrar.erro"), "Sem conexão. Confira a internet e tente de novo.");
});
