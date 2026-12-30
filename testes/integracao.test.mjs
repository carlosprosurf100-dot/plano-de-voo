// A pagina inteira (nuvem.js de verdade) contra um Supabase de mentira com a rede lenta: recargas que cruzam com
// envios, e relogios diferentes entre aparelhos. Veio da revisao de 01/12/2026. O rascunho e as escalas sao gravados
// direto (o que o assistente gravava); o que o assistente mostra durante a recarga e testado com o assistente.js.
import assert from "node:assert/strict";
import test from "node:test";
import { assentar, carregar, guardaFalsa, portao } from "./apoio-integracao.mjs";

const nomes = p => p.escalas.map(e => e.nome);
const linha = (id, dados) => ({ id, dono: "u1", lista: dados.lista, dados: Object.assign({ id }, dados), mudado: new Date(dados.mudado).toISOString() });

/* Comeca uma recarga, deixa a fila inteira subir e so entao entrega a resposta (velha) da recarga. */
async function recargaCruzada(m) {
  await assentar();
  const leituras = m.sb.estado.leituras;
  leituras.fechar();
  const recarga = m.r("Banco.atualizar()");
  await assentar();
  m.sb.estado.leituras = portao();  // as leituras feitas depois nao esperam
  m.sb.estado.gravacoes.abrir();
  await assentar(20);
  assert.deepEqual(JSON.parse(m.guarda.getItem("pv:fila:u1")), [], "a fila subiu inteira");
  leituras.abrir();
  await recarga;
  await assentar();
}

/* o que o assistente gravava: o rascunho e cada escala nova na frente */
const rascunho = (m, id, destino) => m.r(`Banco.plano(novoPlano({ id: ${JSON.stringify(id)}, destino: ${JSON.stringify(destino)}, estado: "rascunho", rasc: { passo: 2, textos: { escala: "" } } }))`);
const escala = (m, id, nome) => m.r(`{ const p = copia(PV.planos.get(${JSON.stringify(id)})); p.escalas.unshift({ id: novoId(), nome: ${JSON.stringify(nome)}, feita: false }); Banco.plano(p); }`);

test("recarga cruzada com o envio: a escala ja guardada continua na tela e no banco", async () => {
  const m = carregar();
  await m.r("Banco.ligar(aoMudarDados)");
  rascunho(m, "R", "Abrir uma loja");
  escala(m, "R", "Escala A");
  await assentar();
  m.sb.estado.gravacoes.fechar();
  m.r('Banco.item(novoItem({ id: "tarefa", titulo: "t", lista: "proximas" }))');  // em transito
  escala(m, "R", "Escala B");                                                     // na fila, atras dela
  await recargaCruzada(m);
  assert.deepEqual(nomes(m.pl("R")), ["Escala B", "Escala A"]);
  escala(m, "R", "Escala C");
  await assentar(12);
  assert.deepEqual(nomes(m.sb.tabelas.planos.get("R").dados), ["Escala C", "Escala B", "Escala A"]);
});

test("recarga cruzada com o envio: o rascunho novo nao some, e o que ele escreve depois vale", async () => {
  const m = carregar();
  await m.r("Banco.ligar(aoMudarDados)");
  m.sb.estado.gravacoes.fechar();
  m.r('Banco.item(novoItem({ id: "tarefa", titulo: "t", lista: "proximas" }))');  // em transito
  rascunho(m, "N", "Plano novo");                                                 // criado com a tarefa ainda subindo
  await recargaCruzada(m);
  assert.deepEqual([!!m.pl("N"), m.pl("N") && m.pl("N").estado, m.r("__brindes")], [true, "rascunho", []]);
  m.r('{ const p = copia(PV.planos.get("N")); p.rasc.textos.escala = "ainda escrevendo"; Banco.plano(p); }');
  await assentar(12);
  assert.deepEqual([m.pl("N").rasc.textos.escala, m.sb.tabelas.planos.get("N").dados.rasc.textos.escala], ["ainda escrevendo", "ainda escrevendo"]);
});

test("recarga cruzada com o envio: plano e tarefa apagados nao voltam; resposta e tipo novos continuam", async () => {
  const m = carregar(), t = Date.now() - 60000, passou = "2020-01-01T10:00";
  m.sb.tabelas.planos.set("P", { id: "P", dono: "u1", dados: { id: "P", destino: "P", escalas: [], chega: [], tempestades: [], diario: [], estado: "em_voo", criado: 1, mudado: t }, mudado: new Date(t).toISOString() });
  m.sb.tabelas.itens.set("s1", linha("s1", { titulo: "passo", lista: "passo", plano: "P", escala: null, mudado: t }));
  m.sb.tabelas.itens.set("apagar", linha("apagar", { titulo: "x", lista: "proximas", mudado: t }));
  m.sb.tabelas.itens.set("toca", linha("toca", { titulo: "y", lista: "proximas", quando: passou, mudado: t }));
  await m.r("Banco.ligar(aoMudarDados)");
  m.sb.estado.gravacoes.fechar();
  // apagar o plano inteiro: os passos dele vao para o lixo e o plano sai (o que o 3.0 fazia em apagarPlanoInteiro)
  m.r(`for (const i of acoesDoPlano("P")) if (i.lista === "passo") { i.lista = "lixo"; Banco.item(i); }
    Banco.apagarPlano("P"); Banco.apagarItem("apagar"); Banco.resposta({ item: "toca", quando: "${passou}", resposta: "visto" });
    Banco.tipo("t1", Object.assign(copia(TIPOS_PADRAO.lembrete), { nome: "Novo tipo" }))`);
  await recargaCruzada(m);
  assert.deepEqual([m.r('PV.planos.has("P")'), m.r('PV.itens.has("s1")'), m.r('PV.itens.has("apagar")')], [false, false, false]);
  assert.deepEqual([m.r(`(PV.respostas.get("toca@${passou}") || {}).resposta`), m.r('(PV.tipos.get("t1") || {}).nome')], ["visto", "Novo tipo"]);
});

test("relogio adiantado em outro aparelho: a mudanca feita aqui depois vale, no plano e no passo", async () => {
  const m = carregar(), adiante = Date.now() + 2 * 60000;
  m.sb.tabelas.planos.set("R", { id: "R", dono: "u1", mudado: new Date(adiante).toISOString(),
    dados: { id: "R", destino: "Rascunho", escalas: [{ id: "a", nome: "Do outro", feita: false }], chega: [], tempestades: [], diario: [], estado: "rascunho", criado: 1, mudado: adiante, rasc: { passo: 2 } } });
  m.sb.tabelas.itens.set("s", linha("s", { titulo: "passo", lista: "passo", plano: "R", escala: "a", feitoEm: null, fotos: [], mudado: adiante }));
  await m.r("Banco.ligar(aoMudarDados)");
  // o que o assistente e o Virar tarefa gravavam: a escala nova na frente e o passo virando tarefa
  m.r('var p = copia(PV.planos.get("R")); p.escalas.unshift({ id: "m", nome: "Minha escala", feita: false }); Banco.plano(p)');
  m.r('var s = PV.itens.get("s"); virarTarefa(s, { modo: "sem" }); Banco.item(s)');
  await assentar(12);
  assert.deepEqual([nomes(m.sb.tabelas.planos.get("R").dados), nomes(m.pl("R"))], [["Minha escala", "Do outro"], ["Minha escala", "Do outro"]]);
  assert.deepEqual([m.sb.tabelas.itens.get("s").dados.lista, m.it("s").lista], ["proximas", "proximas"]);
});

test("plano recusado por ter decolado em outro aparelho e adotado mesmo sendo mais velho; um rascunho velho nao volta por cima", async () => {
  const m = carregar(), t = Date.now() - 60000;
  const plano = (estado, destino, mudado) => ({ id: "R", dono: "u1", mudado: new Date(mudado).toISOString(),
    dados: { id: "R", destino, escalas: [], chega: [], tempestades: [], diario: [], estado, criado: 1, mudado } });
  m.sb.tabelas.planos.set("R", plano("rascunho", "antes", t));
  await m.r("Banco.ligar(aoMudarDados)");
  m.sb.tabelas.planos.set("R", plano("em_voo", "decolou", t + 1000));
  m.r('var p = copia(PV.planos.get("R")); p.destino = "meu"; Banco.plano(p)');
  await assentar(12);
  assert.deepEqual([m.pl("R").estado, m.pl("R").destino], ["em_voo", "decolou"]);
  // a leitura feita depois do envio chega velha: enquanto isso, veio ao vivo uma versao mais nova
  const n = carregar();
  n.sb.tabelas.planos.set("R", plano("rascunho", "antes", t));
  await n.r("Banco.ligar(aoMudarDados)");
  const leituras = n.sb.estado.leituras;
  leituras.fechar();
  n.r('var p = copia(PV.planos.get("R")); p.destino = "meu"; Banco.plano(p)');
  await assentar(12);
  n.sb.aoVivo("planos", plano("rascunho", "mais novo, ao vivo", Date.now() + 60000));
  leituras.abrir();
  await assentar(12);
  assert.equal(n.pl("R").destino, "mais novo, ao vivo");
});

/* ---- banco pausado: a leitura que falha ---- */
const SEM_CONEXAO = "Sem conexão. Mostrando o que estava guardado neste aparelho.";
async function leituraFalha(atual, pausado) {
  const m = carregar();
  m.sb.estado.foraDoAr = true;
  m.r(`Conexao.atual = ${JSON.stringify(atual)};
    globalThis.fetch = async u => { if (${pausado}) return { status: 540, ok: false, text: async () => "Project paused. Please unpause the project before proceeding." }; throw new TypeError("Failed to fetch"); };`);
  await m.r("Banco.ligar(aoMudarDados)");
  await assentar(10);
  return m.r("PV.erro");
}
const DE_PESSOA = { ref: "abcdefghijklmnopqrst", url: "https://abcdefghijklmnopqrst.supabase.co", chave: "k", nome: "Ana", padrao: false };

test("leitura falha no banco de uma pessoa e o banco responde pausado: o aviso diz que esta pausado", async () => {
  assert.match(await leituraFalha(DE_PESSOA, true), /^O banco deste Plano de Voo não está respondendo, e o mais provável é que esteja pausado/);
});
test("leitura falha no banco de uma pessoa sem internet: continua Sem conexao", async () => {
  assert.equal(await leituraFalha(DE_PESSOA, false), SEM_CONEXAO);
});
test("leitura falha no banco padrao: continua Sem conexao, mesmo com o banco respondendo pausado", async () => {
  assert.equal(await leituraFalha({ ...DE_PESSOA, nome: "", padrao: true }, true), SEM_CONEXAO);
});

/* ---- banco pausado com o app ja aberto (quem volta ao app depois de uma semana: o cache abre na hora) ---- */
const CACHE = JSON.stringify({ dono: "u1", itens: [], planos: [], processos: [], cfg: {}, tipos: [], respostas: [] });
const PAUSADO = /^O banco deste Plano de Voo não está respondendo, e o mais provável é que esteja pausado/;
const guardaComCache = () => guardaFalsa({ "pv:cache": CACHE });
const SONDAS = "var __sondas = [];";

test("com cache e leitura falhando, banco de pessoa pausado: o aviso de pausa aparece e a proxima leitura boa o apaga", async () => {
  const m = carregar({ guarda: guardaComCache() });
  m.r(SONDAS);
  m.sb.estado.foraDoAr = true;
  m.r(`Conexao.atual = ${JSON.stringify(DE_PESSOA)};
    globalThis.fetch = async u => { __sondas.push(String(u)); return { status: 540, ok: false, text: async () => "Project paused." }; };`);
  await m.r("Banco.ligar(aoMudarDados)");
  await assentar(10);
  assert.equal(m.r("PV.pronto"), true, "abriu com o cache");
  assert.match(m.r("PV.erro"), PAUSADO);
  m.sb.estado.foraDoAr = false;
  assert.equal(await m.r("Banco.atualizar()"), true);
  assert.equal(m.r("PV.erro"), "");
});

test("com cache, a sonda roda uma vez por sequencia de falhas e a leitura boa rearma", async () => {
  const m = carregar({ guarda: guardaComCache() });
  m.r(SONDAS);
  m.sb.estado.foraDoAr = true;
  m.r(`Conexao.atual = ${JSON.stringify(DE_PESSOA)};
    globalThis.fetch = async u => { __sondas.push(String(u)); return { status: 540, ok: false, text: async () => "Project paused." }; };`);
  await m.r("Banco.ligar(aoMudarDados)");
  await assentar(10);
  await m.r("Banco.atualizar()"); await m.r("Banco.atualizar()");
  await assentar(10);
  assert.equal(m.r("__sondas.length"), 1);
  m.sb.estado.foraDoAr = false;
  await m.r("Banco.atualizar()");
  m.sb.estado.foraDoAr = true;
  await m.r("Banco.atualizar()");
  await assentar(10);
  assert.equal(m.r("__sondas.length"), 2);
});

test("a sonda nao segura o ligar(): banco que nem responde a sonda nao atrasa a partida", async () => {
  const m = carregar({ guarda: guardaComCache() });
  m.sb.estado.foraDoAr = true;
  m.r(`Conexao.atual = ${JSON.stringify(DE_PESSOA)}; globalThis.fetch = () => new Promise(() => {});`);
  const r = await Promise.race([m.r("Banco.ligar(aoMudarDados)").then(() => "ligou"), new Promise(res => setTimeout(() => res("preso"), 200))]);
  assert.equal(r, "ligou");
});

test("enquanto o aviso de pausa esta na tela, outra falha nao o troca por Sem conexao", async () => {
  const m = carregar();  // sem cache: a tela so tem o aviso
  m.sb.estado.foraDoAr = true;
  m.r(`Conexao.atual = ${JSON.stringify(DE_PESSOA)};
    globalThis.fetch = async u => ({ status: 540, ok: false, text: async () => "Project paused." });`);
  await m.r("Banco.ligar(aoMudarDados)");
  await assentar(10);
  assert.match(m.r("PV.erro"), PAUSADO);
  await m.r("Banco.atualizar()");
  await assentar(10);
  assert.match(m.r("PV.erro"), PAUSADO);
});

test("banco padrao: a sonda nunca roda, nem com cache e leitura falhando", async () => {
  const m = carregar({ guarda: guardaComCache() });
  m.r(SONDAS);
  m.sb.estado.foraDoAr = true;
  m.r(`Conexao.atual = ${JSON.stringify({ ...DE_PESSOA, nome: "", padrao: true })};
    globalThis.fetch = async u => { __sondas.push(String(u)); return { status: 540, ok: false, text: async () => "Project paused." }; };`);
  await m.r("Banco.ligar(aoMudarDados)");
  await m.r("Banco.atualizar()");
  await assentar(10);
  assert.equal(m.r("__sondas.length"), 0);
  assert.equal(m.r("PV.erro"), "");
});

test("no Android o token pode falhar sem a marca de sem sessao (540): a sonda tambem roda e o aviso aparece", async () => {
  const m = carregar({ guarda: guardaComCache() });
  m.r(SONDAS);
  m.r(`Conexao.atual = ${JSON.stringify(DE_PESSOA)};
    globalThis.fetch = async u => { __sondas.push(String(u)); return { status: 540, ok: false, text: async () => "Project paused." }; };
    var __sb = window.supabase.createClient(); __sb.realtime = { setAuth() {} };
    var B2 = criarBanco(__sb, window.localStorage, { sessao: { obter: async () => ({ usuario: "u1", email: "e@x.com" }), token: async () => { throw new Error("540"); } } });`);
  await m.r("B2.ligar(aoMudarDados)");
  await assentar(10);
  assert.match(m.r("PV.erro"), PAUSADO);
});

/* ---- listas sem internet ---- */
test("sem internet: guardar, ticar e virar tarefa esperam na fila, e o banco recebe as mesmas linhas quando a rede volta", async () => {
  const J = JSON.stringify;
  const m = carregar();
  await m.r("Banco.ligar(aoMudarDados)");
  await assentar();
  m.sb.estado.foraDoAr = true;
  const lista = m.r(`criarLista({ nome: "Filmes" }).lista`);
  const ids = m.r(`guardarNaLista(${J(lista.id)}, [{ titulo: "Duna" }, { titulo: "Matrix" }, { titulo: "Alien" }]).itens`).map(i => i.id);
  m.r(`ticarItemDaLista(${J(ids[0])}, true)`);
  m.r(`itemViraTarefa(${J(ids[1])}, { modo: "hoje" })`);
  await assentar(10);
  assert.ok(JSON.parse(m.guarda.getItem("pv:fila:u1")).length > 0, "esperando na fila");
  assert.equal(m.sb.tabelas.itens.size, 0, "nada chegou ao banco");
  const local = ids.map(id => m.it(id));
  assert.deepEqual(local.map(i => [i.lista, !!i.feitoEm, i.colecao]), [["colecao", true, lista.id], ["proximas", false, lista.id], ["colecao", false, lista.id]]);
  const cfgLocal = m.r(`PV.cfg[${J("lista." + lista.id)}]`);
  m.sb.estado.foraDoAr = false;
  await m.r("Banco.voltouRede()");
  await assentar(12);
  assert.deepEqual(JSON.parse(m.guarda.getItem("pv:fila:u1")), [], "a fila subiu inteira");
  for (const x of local) assert.deepEqual(m.sb.tabelas.itens.get(x.id).dados, x, x.titulo);
  assert.deepEqual(m.sb.tabelas.config.get("u1").dados["lista." + lista.id], cfgLocal);
  assert.deepEqual(ids.map(id => m.it(id)), local, "e a tela continua igual");
});
