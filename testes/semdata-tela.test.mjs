// O bloco "Sem data" no Hoje (hjSemData em src/telas-hoje.js): uma tarefa por vez, o total, e as quatro acoes, que usam
// o que o app ja tem. Mostrar e "Ver outra" nao gravam nada no banco.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 29, 12, 0).getTime();  // terca, 29/12/2026, meio-dia
const MIN = 60000;
const solta = (id, mais = {}) => Object.assign({ id, titulo: "Tarefa " + id, lista: "proximas", plano: null, escala: null }, mais);
const mundo = (itens = [], mais = {}) => carregar(Object.assign({ agoraEm: AGORA, itens }, mais));
const telaHoje = m => m.r("telaHoje()");
const bloco = h => { const k = h.indexOf('data-secao="semdata"'); return k < 0 ? "" : h.slice(k, h.indexOf("</section>", k)); };
const daVez = h => (/data-acao="editar" data-id="([^"]+)"/.exec(bloco(h)) || [])[1];
const toque = (m, acao, d) => { m.semTrava(); return m.r(`ACOES[${J(acao)}](${J(d || {})})`); };
const gravacoes = m => m.r("__gravou.length + __cfg.length");

test("o bloco aparece depois de Para relembrar e antes de Rotina", () => {
  const m = mundo([solta("a"), { id: "l1", titulo: "Um filme", lista: "umdia", plano: null, escala: null },
    solta("r", { rotina: true, hoje: "2026-12-29" })]);
  m.r(`LB.pedida = false; LB.ids = ["l1"]`);
  const h = telaHoje(m), pos = ["lembranca", "semdata", "rotina"].map(k => h.indexOf(`data-secao="${k}"`));
  assert.ok(pos.every(p => p >= 0), J(pos));
  assert.deepEqual([...pos].sort((a, b) => a - b), pos);
});

test("o cartão: o nome da lista, o título que abre a ficha e os botões na ordem", () => {
  const m = mundo([solta("a", { lista: "aguardando" })]);
  const c = bloco(telaHoje(m));
  assert.match(c, /<h2>Sem data<\/h2>[^]*data-ajuda="semdata"/);
  assert.match(c, /class="lb-texto" data-acao="editar" data-id="a">[^]*<small class="lb-lista">Aguardando<\/small>[^]*Tarefa a/);
  const botoes = [...c.matchAll(/<button type="button" class="bt( forte)?" data-acao="([^"]+)" data-id="a"[^>]*>([^<]+)</g)].map(x => [x[2], x[3], !!x[1]]);
  assert.deepEqual(botoes, [["hj-sd-data", "Dar data", true], ["concluir", "Concluir", false], ["hj-sd-lixo", "Lixeira", false], ["hj-sd-outra", "Ver outra", false]]);
  assert.match(c, /data-acao="concluir" data-id="a" data-para="feita"/, "o toque repetido nunca reabre");
});

test("o passo de um plano mostra o nome do plano", () => {
  const m = mundo([{ id: "s1", titulo: "Primeiro passo" }], { planos: [{ id: "p", destino: "Abrir a loja", escalas: [{ id: "e1", nome: "Um" }]}] });
  assert.match(bloco(telaHoje(m)), /<small class="lb-lista">Abrir a loja<\/small>/);
});

test("mostra o total no singular e no plural", () => {
  assert.match(bloco(telaHoje(mundo([solta("a")]))), />1 tarefa sem data</);
  assert.match(bloco(telaHoje(mundo([solta("a"), solta("b"), solta("c")]))), />3 tarefas sem data</);
});

test("sem tarefa sem data o bloco some", () => {
  assert.doesNotMatch(telaHoje(mundo([solta("a", { dia: "2026-12-30" })])), /data-secao="semdata"/);
});

test("antes de os dados chegarem (ou antes de entrar) o bloco não sorteia nada", () => {
  for (const estado of ["PV.pronto = false", "PV.precisaEntrar = true"]) {
    const m = mundo([solta("a")]);
    m.r(estado);
    assert.equal(m.r("hjSemData()"), "");
    assert.equal(m.r("SD.pedida"), true, "a vez continua pedida: " + estado);
  }
});

test("texto do usuário passa por esc", () => {
  const m = mundo([solta("s1", { titulo: "x", lista: "passo", plano: "p", escala: "e1" })],
    { planos: [{ id: "p", destino: RUIM, escalas: [{ id: "e1", nome: "Um" }]}] });
  m.r(`PV.itens.get("s1").titulo = ${J(RUIM)}`);
  const c = bloco(telaHoje(m));
  assert.ok(c.includes("&quot;&gt;&lt;img src=x"), c);
  assert.ok(!c.includes("<img"), c);
});

test("o bloco tem data-secao estável semdata", () => {
  assert.match(telaHoje(mundo([solta("a")])), /<section class="secao" data-secao="semdata">/);
});

test("mostrar e Ver outra não gravam nada; Ver outra troca a tarefa", () => {
  const m = mundo([solta("a"), solta("b")]);
  const primeira = daVez(telaHoje(m));
  assert.equal(daVez(telaHoje(m)), primeira, "redesenhar não troca");
  toque(m, "hj-sd-outra", { id: primeira });
  assert.notEqual(daVez(telaHoje(m)), primeira);
  assert.equal(gravacoes(m), 0);
});

test("Lixeira manda para o lixo com Desfazer, e o eco do toque não leva a próxima", () => {
  const m = mundo([solta("a"), solta("b"), solta("c")]);
  const id = daVez(telaHoje(m));
  toque(m, "hj-sd-lixo", { id });
  assert.equal(m.r(`(PV.itens.get(${J(id)}) || PV.arquivo.find(i => i.id === ${J(id)}) || __gravou.at(-1)[1]).lista`), "lixo");
  const h = telaHoje(m), prox = daVez(h);
  assert.ok(prox && prox !== id);
  assert.match(bloco(h), />2 tarefas sem data</);
  m.r(`ACOES["hj-sd-lixo"]({ id: ${J(prox)} })`);  // sem esperar: e o segundo toque do mesmo dedo
  assert.match(bloco(telaHoje(m)), />2 tarefas sem data</);
  m.r("__desfazer()");
  assert.match(bloco(telaHoje(m)), />3 tarefas sem data</);
});

test("Dar data abre o Agendar do menu rápido; escolhido o dia, a tarefa sai do cartão", () => {
  const m = mundo([solta("a")]);
  toque(m, "hj-sd-data", { id: "a" });
  assert.match(m.html(), /data-form="rapido-data"/);
  m.preencher({ "r-dia": "2026-12-31", "r-hora": "" });
  m.r(`folhaAtual.guardar = () => { folhaAtual.R.dia = "2026-12-31"; folhaAtual.R.hora = ""; }`);
  m.semTrava();
  m.r(`FORMS["rapido-data"]()`);
  assert.equal(m.it("a").dia, "2026-12-31");
  assert.doesNotMatch(telaHoje(m), /data-secao="semdata"/);
});

test("Dar data num passo de plano abre o Virar tarefa (o passo não tem data)", () => {
  const m = mundo([{ id: "s1", titulo: "Primeiro passo" }], { planos: [{ id: "p", destino: "P", escalas: [{ id: "e1", nome: "Um" }]}] });
  toque(m, "hj-sd-data", { id: "s1" });
  assert.match(m.html(), /data-form="vt-data"/);
});

test("a ajuda diz o que entra, que troca e que mostrar não muda nada", () => {
  const [titulo, texto] = mundo().r("AJUDA.semdata");
  assert.equal(titulo, "Sem data");
  for (const re of [/Próximas/, /Aguardando/, /só o próximo passo/, /cada (vez|abertura)/, /Ver outra/, /não muda nada/]) assert.match(texto, re);
});

/* A volta para a tela (acoes.js, que o apoio nao carrega): a linha do ouvinte, copiada do arquivo como esta. Na nuvem
   tambem redesenha na hora: a releitura pode demorar (4G fraco) ou nao vir. */
const OUVINTE = readFileSync(new URL("../src/acoes.js", import.meta.url), "utf8").split(/\r?\n/).find(l => l.includes("sdAoMudarVisibilidade(")).trim();
for (const nuvem of [false, true]) {
  test(`voltar depois de 15 minutos redesenha com outra tarefa (${nuvem ? "na nuvem, mesmo sem a releitura" : "sem nuvem"})`, () => {
    const m = mundo([solta("a"), solta("b")]);
    m.r(`Banco.nuvem = ${nuvem}; ${OUVINTE}`);
    const vai = estado => { m.r(`document.visibilityState = ${J(estado)}`); m.noDocumento("visibilitychange"); };
    const primeira = daVez(telaHoje(m));
    vai("hidden"); m.r(`__agora += ${5 * MIN}`); let antes = m.r("__desenhou"); vai("visible");
    assert.equal(m.r("__desenhou"), antes, "5 minutos: nada a fazer");
    assert.equal(daVez(telaHoje(m)), primeira);
    vai("hidden"); m.r(`__agora += ${15 * MIN}`); antes = m.r("__desenhou"); vai("visible");
    assert.equal(m.r("__desenhou"), antes + 1, "redesenha na volta");
    assert.notEqual(daVez(telaHoje(m)), primeira);
  });
}
