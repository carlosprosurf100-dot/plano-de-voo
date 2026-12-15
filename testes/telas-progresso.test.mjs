// A tela Progresso (src/telas-progresso.js): Memoria › Progresso, as milhas voadas por dia, rota e plano, na semana ou no mes.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 11, 12, 0).getTime();  // sexta, 11/12/2026: a semana vai de 06/12 (domingo) a 12/12
const em = (dia, h = 10) => new Date(2026, 11, dia, h, 0).getTime();
const CFG = { "rota.saude": { subs: [] }, "rota.pessoal": { subs: [] } };
const PLANOS = [{ id: "p1", destino: "Plano Um", escalas: [{ id: "e1", nome: "E1", feita: false }] }];
const feito = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "feito", plano: null, escala: null }, mais);
const prog = (itens = [], { planos = PLANOS, modo = "semana", desloc = 0 } = {}) => {
  const m = carregar({ agoraEm: AGORA, itens, planos });
  m.r(`PV.cfg = ${J(CFG)}; T.rota = "memoria"; T.subs.memoria = "progresso"; T.busca = ""; T.progresso = ${J({ modo, desloc })}`);
  return m;
};
const tela = m => m.r("telaMemoria()");
const toque = (m, nome, dados = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(dados)})`); };
const BASE = () => [
  feito("a", { rota: "saude", plano: "p1", feitoEm: em(7) }),   // no plano: 250
  feito("b", { rota: "saude", feitoEm: em(9) }),                 // solta: 50
  feito("c", { rota: "pessoal", feitoEm: em(9, 15) }),           // solta: 50
  feito("d", { feitoEm: em(2) }),                                // semana passada
];

test("progressoDoPeriodo: totais, dias, rotas e planos (Voo livre para a solta)", () => {
  const m = prog(BASE());
  const r = m.r('progressoDoPeriodo([...PV.itens.values()], "2026-12-06", "2026-12-12")');
  assert.equal(r.total, 350);
  assert.equal(r.porDia.length, 7);
  assert.deepEqual(r.porDia.map(d => d.milhas), [0, 250, 0, 100, 0, 0, 0]);
  assert.equal(r.porDia[0].dia, "2026-12-06");
  assert.deepEqual(r.porPlano.map(x => [x.nome, x.milhas]), [["Plano Um", 250], ["Voo livre", 100]]);
  assert.equal(r.porRota.reduce((s, x) => s + x.milhas, 0), 350);
  assert.ok(r.porRota.every(x => x.milhas > 0));
  const mes = m.r('progressoDoPeriodo([...PV.itens.values()], "2026-12-01", "2026-12-31")');
  assert.equal(mes.porDia.length, 31);
  assert.equal(mes.total, 350 + 50);
  assert.equal(m.r('progressoDoPeriodo([], "2026-02-01", "2026-02-28")').porDia.length, 28);
  assert.equal(m.r('progressoDoPeriodo([], "2026-11-01", "2026-11-30")').porDia.length, 30);
});

test("progressoDoPeriodo: o lixo fica fora, o id repetido vale uma vez, a mae com passos vale 0 e os passos voam por ela", () => {
  const m = prog([
    feito("mae", { plano: "p1", feitoEm: em(8) }),
    feito("s1", { pai: "mae", lista: "feito", feitoEm: em(7) }),   // passo concluido antes: espera a mae
    feito("s2", { pai: "mae", feitoEm: em(8) }),
    feito("lix", { lista: "lixo", feitoEm: em(8) }),
    feito("dup", { feitoEm: em(8) }),
  ]);
  const r = m.r('progressoDoPeriodo([...PV.itens.values(), ...PV.itens.values()], "2026-12-06", "2026-12-12")');
  assert.equal(r.total, 250 + 250 + 50, "dois passos do plano (250) + a solta; a mae e o lixo, 0");
  assert.equal(r.porDia[1].milhas, 250, "o passo da mae aberta conta no dia dele");
  assert.deepEqual(r.porPlano.map(x => [x.nome, x.milhas]), [["Plano Um", 500], ["Voo livre", 50]]);
});

test("progressoDoPeriodo: o plano apagado vira 'Plano apagado' e 'Sem rota' vem por ultimo", () => {
  const m = prog([feito("x", { plano: "sumiu", rota: "saude", feitoEm: em(8) }), feito("y", { feitoEm: em(8) })]);
  const r = m.r('progressoDoPeriodo([...PV.itens.values()], "2026-12-06", "2026-12-12")');
  assert.deepEqual(r.porPlano.map(x => x.nome), ["Plano apagado", "Voo livre"]);
  assert.equal(r.porRota[r.porRota.length - 1].nome, "Sem rota");
});

test("a tela: pilulas Semana/Mes com ?, navegacao com aria-label, total, barras com numero, rotas, planos e a sequencia", () => {
  const m = prog(BASE());
  m.r(`PV.cfg.sequencia = { dia: "2026-12-11", dias: 4 }`);
  const h = tela(m);
  assert.match(h, /data-acao="memoria-sub" data-v="progresso" aria-pressed="true">Progresso/);
  assert.match(h, /data-acao="progresso-modo" data-v="semana" aria-pressed="true">Semana/);
  assert.match(h, /data-acao="progresso-modo" data-v="mes" aria-pressed="false">Mês/);
  assert.match(h, /data-ajuda="progressomodo"/);
  assert.match(h, /aria-label="Período anterior"/);
  assert.match(h, /aria-label="Próximo período"/);
  assert.match(h, /Esta semana/);
  assert.match(h, /<b class="mono pg-total">350<\/b>/);
  assert.equal((h.match(/class="pg-barra"/g) || []).length, 7);
  assert.match(h, /<span class="pg-n mono">250<\/span>/);
  assert.match(h, /Plano Um/); assert.match(h, /Voo livre/);
  assert.match(h, /4 dias seguidos/);
  for (const k of ["progresso", "progressomodo", "progressodias", "progressorotas", "progressoplanos"]) assert.ok(m.r(`AJUDA[${J(k)}][1].length > 40`), k);
  assert.doesNotMatch(h, /Nenhum voo neste período/);
});

test("o texto do usuario passa por esc() (nome de plano)", () => {
  const m = prog([feito("a", { plano: "p1", feitoEm: em(7) })], { planos: [{ id: "p1", destino: RUIM, escalas: [] }] });
  assert.ok(!tela(m).includes(RUIM));
});

test("sem feitas no periodo: o aviso; trocar de modo e andar de periodo mexem so no estado da sessao", () => {
  const m = prog(BASE());
  toque(m, "progresso-modo", { v: "mes" });
  assert.deepEqual(m.r("T.progresso"), { modo: "mes", desloc: 0 });
  toque(m, "progresso-passo", { v: "-1" });
  assert.equal(m.r("T.progresso.desloc"), -1);
  const h = tela(m);
  assert.match(h, /Nenhum voo neste período/);
  assert.match(h, /Novembro de 2026|novembro de 2026/);
  toque(m, "progresso-passo", { v: "1" });
  toque(m, "progresso-passo", { v: "1" });
  assert.equal(m.r("T.progresso.desloc"), 0, "nao anda para o futuro");
  toque(m, "progresso-modo", { v: "semana" });
  assert.equal(m.r("T.progresso.desloc"), 0);
  toque(m, "progresso-passo", { v: "-1" });
  assert.match(tela(m), /Semana de 29\/11 a 05\/12/);
});

test("o arquivo: a primeira abertura em Progresso o pede e redesenha; os feitos do arquivo contam, e a mae arquivada vale 0", async () => {
  const m = prog([]);
  m.r(`var __arq = 0; Banco.buscarArquivo = () => { __arq++; PV.arquivo = ${J([
    feito("am", { plano: "p1", feitoEm: em(8) }), feito("as", { pai: "am", feitoEm: em(8) }), feito("av", { feitoEm: em(9) })])}.map(i => novoItem(i)); return Promise.resolve(); }`);
  assert.match(tela(m), /Mostrando só o que está neste aparelho|Buscar mais antigos/, "o aviso de parcial, como em Concluidos");
  m.r("memAoEntrar()");
  await m.assentar();
  assert.equal(m.r("__arq"), 1);
  const h = tela(m);
  assert.match(h, /<b class="mono pg-total">300<\/b>/, "250 do passo + 50 solta; a mae arquivada, 0");
  assert.doesNotMatch(h, /Mostrando só o que está/);
});

test("a sequencia: a mesma leitura do ceu de Hoje (2+ dias, ontem ou hoje)", () => {
  const m = prog(BASE());
  m.r(`PV.cfg.sequencia = { dia: "2026-12-08", dias: 9 }`);
  assert.doesNotMatch(tela(m), /dias seguidos/);
  m.r(`PV.cfg.sequencia = { dia: "2026-12-10", dias: 3 }`);
  assert.match(tela(m), /3 dias seguidos/);
});

test("Progresso nao tem a caixa Procurar (nada a filtrar); as outras partes continuam com ela", () => {
  const m = prog(BASE());
  const h = tela(m);
  assert.doesNotMatch(h, /id="mem-busca"/);
  assert.doesNotMatch(h, /data-ajuda="membusca"/);
  assert.equal(m.r("MEM_DICA.progresso"), undefined);
  for (const sub of ["anotacoes", "concluidos", "lixo", "registro"]) {
    m.r(`T.subs.memoria = ${J(sub)}`);
    assert.match(tela(m), /id="mem-busca"/, sub);
  }
});
