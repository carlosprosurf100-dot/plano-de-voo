// A pagina inteira (telas + nuvem.js de verdade) contra um Supabase de mentira com a rede lenta:
// recargas que cruzam com envios, e relogios diferentes entre aparelhos. Veio da revisao de 01/12/2026.
import assert from "node:assert/strict";
import test from "node:test";
import { assentar, carregar, portao } from "./apoio-integracao.mjs";

const acao = (m, nome, d = {}) => { m.semTrava(); m.r(`ACOES_ASSISTENTE[${JSON.stringify(nome)}](${JSON.stringify(d)})`); };
const escala = (m, nome) => { m.preencher({ "w-escala": nome }); m.semTrava(); m.r('FORMS_ASSISTENTE["w-escala"]({})'); m.preencher({ "w-escala": "" }); };
const P1 = destino => ({ "w-destino": destino, "w-porque": "", "w-data": "", "w-rumo": "" });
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
  assert.deepEqual(JSON.parse(m.guarda.getItem("pv:fila")), [], "a fila subiu inteira");
  leituras.abrir();
  await recarga;
  await assentar();
}

test("recarga cruzada com o envio: a escala ja guardada continua na tela, no assistente e no banco", async () => {
  const m = carregar();
  await m.r("Banco.ligar(aoMudarDados)");
  m.r("abrirAssistente({})");
  m.preencher(P1("Abrir uma loja"));
  acao(m, "w-seguir");
  const id = m.r("folhaAtual.W.p.id");
  escala(m, "Escala A");
  await assentar();
  m.sb.estado.gravacoes.fechar();
  m.r('Banco.item(novoItem({ id: "tarefa", titulo: "t", lista: "proximas" }))');  // em transito
  escala(m, "Escala B");                                                         // na fila, atras dela
  await recargaCruzada(m);
  assert.deepEqual([nomes(m.pl(id)), nomes(m.r("folhaAtual.W.p"))], [["Escala B", "Escala A"], ["Escala B", "Escala A"]]);
  escala(m, "Escala C");
  await assentar(12);
  assert.deepEqual(nomes(m.sb.tabelas.planos.get(id).dados), ["Escala C", "Escala B", "Escala A"]);
});

test("recarga cruzada com o envio: o rascunho novo nao some, e o assistente continua aberto com o texto", async () => {
  const m = carregar();
  await m.r("Banco.ligar(aoMudarDados)");
  m.sb.estado.gravacoes.fechar();
  m.r('Banco.item(novoItem({ id: "tarefa", titulo: "t", lista: "proximas" })); abrirAssistente({})');
  m.preencher(P1("Plano novo"));
  acao(m, "w-seguir");
  const id = m.r("folhaAtual.W.p.id");
  m.preencher({ "w-escala": "ainda escrevendo" });
  await recargaCruzada(m);
  assert.deepEqual([m.r("!!(folhaAtual && folhaAtual.W)"), !!m.pl(id), m.r("__brindes")], [true, true, []]);
  m.r("guardarAssistente()");
  assert.equal(m.pl(id).rasc.textos.escala, "ainda escrevendo");
});

test("recarga cruzada com o envio: plano e tarefa apagados nao voltam; resposta e tipo novos continuam", async () => {
  const m = carregar(), t = Date.now() - 60000, passou = "2020-01-01T10:00";
  m.sb.tabelas.planos.set("P", { id: "P", dono: "u1", dados: { id: "P", destino: "P", escalas: [], chega: [], tempestades: [], diario: [], estado: "em_voo", criado: 1, mudado: t }, mudado: new Date(t).toISOString() });
  m.sb.tabelas.itens.set("s1", linha("s1", { titulo: "passo", lista: "passo", plano: "P", escala: null, mudado: t }));
  m.sb.tabelas.itens.set("apagar", linha("apagar", { titulo: "x", lista: "proximas", mudado: t }));
  m.sb.tabelas.itens.set("toca", linha("toca", { titulo: "y", lista: "proximas", quando: passou, mudado: t }));
  await m.r("Banco.ligar(aoMudarDados)");
  m.sb.estado.gravacoes.fechar();
  m.r(`apagarPlanoInteiro("P"); Banco.apagarItem("apagar"); Banco.resposta({ item: "toca", quando: "${passou}", resposta: "visto" });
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
  m.r('abrirAssistente({ planoId: "R" })');
  escala(m, "Minha escala");
  m.r('fazerVirarTarefa("s", { modo: "sem" })');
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
