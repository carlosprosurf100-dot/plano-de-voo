// Listas compartilhadas, as telas (src/telas-compartilhar.js e as mudancas de src/telas-listas.js): o cartao do convite, o selo,
// a folha Compartilhar, Sair desta lista e o que o convidado ve no menu e nas acoes do item.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 21, 12, 0).getTime();
const COLS = [{ id: "a", nome: "Quero" }, { id: "b", nome: "Vendo" }, { id: "c", nome: "Feito" }];
const CFG = { "lista.l1": { nome: "Minhas", ordem: 1, ver: "tick", relembrar: false, colunas: COLS, criada: 1 } };
const linha = (mais = {}) => Object.assign({ dono: "u2", lista: "l9", convidado: "u1", estado: "aceito", nome_lista: "Compras", ver: "tick", colunas: null, mudado: 1 }, mais);
const GENTE = [["u2", { nome: "Bia", email: "bia@exemplo.com" }], ["u3", { nome: "Ana", email: "ana@exemplo.com" }]];
const item = (id, mais = {}) => Object.assign({ id, titulo: "T " + id, lista: "colecao", colecao: "l1", plano: null, escala: null }, mais);
function mundo({ comp = [], pessoas = GENTE, itens = [item("m1"), item("a1", { colecao: "l9", titulo: "Pao" })], globais = {} } = {}) {
  const m = carregar({ agoraEm: AGORA, itens, globais });
  m.r(`PV.cfg = ${J(CFG)}; T.busca = ""; PV.compartilhamentos = ${J(comp)}; PV.pessoas = new Map(${J(pessoas)}); PV.donoDe = new Map([["a1", "u2"]])`);
  return m;
}
const toque = (m, nome, d = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(d)})`); };
const gravou = m => m.r("__gravou").filter(g => typeof g[0] === "string" && !["item", "apagarItem", "plano", "processo", "apagarProcesso", "apagarPlano"].includes(g[0]));
const brindes = m => m.r("__brindes");

test("convite aparece em Listas e aceitar chama o banco", async () => {
  const m = mundo({ comp: [linha({ estado: "convite" })] });
  const h = m.r("telaListas()");
  assert.match(h, /<b>Bia<\/b> quer compartilhar a lista <b>Compras<\/b> com você\./);
  assert.match(h, /data-acao="cp-aceitar"[^>]*data-dono="u2"[^>]*data-lista="l9"|data-acao="cp-aceitar"[^>]*data-lista="l9"[^>]*data-dono="u2"/);
  assert.ok(h.includes('data-acao="cp-recusar"'));
  assert.equal(m.r("blocoConvites()") !== "", true);
  toque(m, "cp-aceitar", { dono: "u2", lista: "l9" });
  await m.esperar();
  assert.deepEqual(gravou(m), [["responderConvite", "u2", "l9", true]]);
  toque(m, "cp-recusar", { dono: "u2", lista: "l9" });
  await m.esperar();
  assert.deepEqual(gravou(m)[1], ["responderConvite", "u2", "l9", false]);
  assert.equal(mundo().r("blocoConvites()"), "", "sem convite, nada");
});

test("aceitar abre a lista nova; erro vira brinde", async () => {
  const m = mundo({ comp: [linha({ estado: "convite" })], globais: { compartilhar: {} } });
  m.r(`{ const real = Banco.responderConvite; Banco.responderConvite = async (d, l, a) => { await real(d, l, a); PV.compartilhamentos[0].estado = a ? "aceito" : "recusado"; }; }`);
  toque(m, "cp-aceitar", { dono: "u2", lista: "l9" });
  await m.esperar();
  assert.equal(m.r("lsAberta()"), "l9");
  const r = mundo({ comp: [linha({ estado: "convite" })], globais: { compartilhar: { responderConvite: "Esse convite não vale mais." } } });
  toque(r, "cp-aceitar", { dono: "u2", lista: "l9" });
  await r.esperar();
  assert.ok(brindes(r).includes("Esse convite não vale mais."));
});

test("selo do dono, do convite e do convidado", () => {
  const um = mundo({ comp: [linha({ dono: "u1", lista: "l1", convidado: "u2" })] });
  assert.equal(um.r('seloDaLista(listaPorId("l1"))'), "com Bia");
  const dois = mundo({ comp: [linha({ dono: "u1", lista: "l1", convidado: "u2" }), linha({ dono: "u1", lista: "l1", convidado: "u3" })] });
  assert.equal(dois.r('seloDaLista(listaPorId("l1"))'), "com Bia e Ana");
  const conv = mundo({ comp: [linha({ dono: "u1", lista: "l1", convidado: "u2", estado: "convite" })] });
  assert.equal(conv.r('seloDaLista(listaPorId("l1"))'), "convite para Bia");
  const alheia = mundo({ comp: [linha()] });
  assert.equal(alheia.r('seloDaLista(listaPorId("l9"))'), "de Bia");
  assert.equal(alheia.r('seloDaLista(listaPorId("l1"))'), "");
  assert.match(alheia.r('telaDaLista("l9")'), /de Bia/);
});

test("lista alheia sem formatos, sem renomear e com Sair", () => {
  const m = mundo({ comp: [linha()] });
  const h = m.r('telaDaLista("l9")');
  assert.ok(!h.includes('data-acao="ls-formato"'));
  assert.ok(h.includes('data-acao="ls-relembrar"'), "o Relembrar continua");
  assert.ok(m.r('telaDaLista("l1")').includes('data-acao="ls-formato"'), "a minha tem os formatos");
  const menu = m.r('lsDesenharMenu("l9")');
  for (const a of ["ls-renomear", "ls-colunas", "ls-apagar", "cp-compartilhar"]) assert.ok(!menu.includes(`data-acao="${a}"`), a);
  assert.ok(menu.includes('data-acao="cp-sair"') && menu.includes('data-acao="ls-fileira"'));
  assert.ok(m.r("telaListas()").includes('data-v="l9"'), "a fileira mostra a alheia");
});

test("Um dia nao tem Compartilhar e lista minha tem", () => {
  const m = mundo();
  assert.ok(!m.r('lsDesenharMenu("umdia")').includes("cp-compartilhar"));
  assert.ok(m.r('lsDesenharMenu("l1")').includes('data-acao="cp-compartilhar"'));
});

test("convidar mostra o brinde e o membro", async () => {
  const comp = { convidar: undefined };
  const m = mundo({ globais: { compartilhar: comp }, pessoas: [["u2", { nome: null, email: "bia@exemplo.com" }]] });  // ainda sem nome: vale o e-mail
  toque(m, "cp-compartilhar", { lista: "l1" });
  assert.match(m.html(), /id="cp-email"[^>]*type="email"|type="email"[^>]*id="cp-email"/);
  m.preencher({ "cp-email": "bia@exemplo.com" });
  m.semTrava();
  m.r('FORMS["cp-convidar"]()');
  assert.ok(m.html().includes("disabled"), "botoes desabilitados enquanto corre");
  await m.esperar();
  assert.deepEqual(gravou(m), [["convidar", "l1", "bia@exemplo.com"]]);
  assert.ok(brindes(m).includes("Convite enviado. A lista aparece para bia@exemplo.com quando aceitar."));
  assert.ok(!m.html().includes(" disabled"), "soltou os botoes");
  m.r(`PV.compartilhamentos = ${J([linha({ dono: "u1", lista: "l1", convidado: "u2", estado: "convite" })])}; redesenharFolha()`);
  assert.match(m.html(), /bia@exemplo\.com<\/span><span class="etq">convite enviado/, "sem nome, mostra o e-mail");
  m.r(`PV.pessoas.get("u2").nome = "Bia"; redesenharFolha()`);
  assert.match(m.html(), /Bia<\/span><span class="etq">convite enviado/);
  assert.match(m.html(), /convite enviado/);
  assert.ok(m.html().includes('data-acao="cp-tirar"'));
  const r = mundo({ globais: { compartilhar: { convidar: "Esse e-mail é o seu." } } });
  toque(r, "cp-compartilhar", { lista: "l1" });
  r.preencher({ "cp-email": "ana@exemplo.com" });
  r.semTrava();
  r.r('FORMS["cp-convidar"]()');
  await r.esperar();
  assert.ok(brindes(r).includes("Esse e-mail é o seu."));
});

test("convidar com o campo vazio nao chama o banco", async () => {
  const m = mundo();
  toque(m, "cp-compartilhar", { lista: "l1" });
  m.preencher({ "cp-email": "   " });
  m.semTrava();
  m.r('FORMS["cp-convidar"]()');
  await m.esperar();
  assert.deepEqual(gravou(m), []);
});

test("tirar pede confirmacao: sem confirmar nada muda; confirmando, chama sair com o convidado", async () => {
  const m = mundo({ comp: [linha({ dono: "u1", lista: "l1", convidado: "u2", estado: "aceito" })] });
  toque(m, "cp-compartilhar", { lista: "l1" });
  assert.match(m.html(), /aceitou/);
  toque(m, "cp-tirar", { convidado: "u2" });
  assert.ok(m.html().includes("Bia deixa de ver a lista Minhas."));
  assert.match(m.html(), /data-acao="confirmar-ok">Tirar</);
  toque(m, "fechar-folha");
  await m.esperar();
  assert.deepEqual(gravou(m), [], "cancelou: ninguem saiu");
  assert.match(m.html(), /aceitou/, "volta para a folha Compartilhar");
  toque(m, "cp-tirar", { convidado: "u2" });
  toque(m, "confirmar-ok");
  await m.esperar();
  assert.deepEqual(gravou(m), [["sairDoCompartilhamento", "u1", "l1", "u2"]]);
  assert.ok(brindes(m).includes("Tirou da lista."));
});

test("sair da lista pede confirmacao e volta para Um dia", async () => {
  const m = mundo({ comp: [linha()] });
  m.r('lsAbrir("l9")');
  toque(m, "cp-sair", { lista: "l9" });
  assert.ok(m.html().includes("Você deixa de ver a lista Compras de Bia. Os itens continuam com Bia."));
  toque(m, "confirmar-ok");
  await m.esperar();
  assert.deepEqual(gravou(m), [["sairDoCompartilhamento", "u2", "l9", "u1"]]);
  assert.equal(m.r("lsAbertaAqui"), "umdia");
});

test("item alheio so vira tarefa", () => {
  const m = mundo({ comp: [linha()] });
  const a = m.r('lsAcoesDoItem(acharItem("a1")).join("")');
  assert.ok(a.includes('data-acao="ls-virar-tarefa"') && a.includes("Cria uma tarefa sua; o item continua na lista"));
  assert.ok(!a.includes("ls-virar-plano") && !a.includes('data-acao="ls-mudar"'));
  const meu = m.r('lsAcoesDoItem(acharItem("m1")).join("")');
  assert.ok(meu.includes("ls-virar-plano") && meu.includes('data-acao="ls-mudar"'));
});

test("apagar lista compartilhada avisa e confere depois", async () => {
  const m = mundo({ comp: [linha({ dono: "u1", lista: "l1", convidado: "u2", estado: "aceito" })] });
  toque(m, "ls-apagar", { lista: "l1" });
  assert.ok(m.html().includes("Ela está compartilhada com Bia; ninguém mais vai vê-la."));
  toque(m, "ls-apagar-para", { para: "lixo" });
  await m.esperar();
  assert.deepEqual(gravou(m), [["conferirCompartilhadas"]]);
});

test("renomear e colunas de lista compartilhada retratam a lista", async () => {
  const m = mundo({ comp: [linha({ dono: "u1", lista: "l1", convidado: "u2", estado: "aceito" })] });
  toque(m, "ls-renomear", { lista: "l1" });
  m.preencher({ "ls-nome": "Outro nome" });
  m.r('FORMS["ls-nome"]()');
  await m.esperar();
  assert.deepEqual(gravou(m), [["retratarLista", "l1"]]);
  toque(m, "ls-formato", { lista: "l1", v: "quadro" });
  await m.esperar();
  assert.equal(gravou(m).length, 2);
  const s = mundo();
  toque(s, "ls-formato", { lista: "l1", v: "quadro" });
  await s.esperar();
  assert.deepEqual(gravou(s), [], "sem convidado nao retrata");
});

test("nada escapa sem esc", () => {
  const m = mundo({ comp: [linha({ nome_lista: RUIM, estado: "convite" }), linha({ dono: "u1", lista: "l1", convidado: "u3", estado: "aceito" }), linha({ lista: "l8", nome_lista: RUIM })],
    pessoas: [["u2", { nome: RUIM, email: RUIM }], ["u3", { nome: RUIM, email: RUIM }]] });
  m.r('lsAbrir("l8")');
  const tudo = [m.r("telaListas()"), m.r('telaDaLista("l8")'), m.r('telaDaLista("l1")'), m.r('lsDesenharMenu("l8")')];
  toque(m, "cp-compartilhar", { lista: "l1" });
  tudo.push(m.html());
  toque(m, "cp-sair", { lista: "l8" });
  tudo.push(m.html());
  for (const h of tudo) assert.ok(!h.includes("<img src=x"), h.slice(0, 120));
});
