// Testes das regras dos avisos insistentes (src/avisos.js): tipos, juncao, respostas e fim da sequencia.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
function carregar() {
  const ctx = vm.createContext({ console, Date });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "recorrencia.js", "antecipados.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  return codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
}
const r = carregar();
const ms = texto => new Date(texto).getTime();
const j = v => JSON.stringify(v);
const HORA = "2026-12-01T10:00", T = ms(HORA);
const plano = (mudar = {}) => Object.assign({ nome: "Teste", simbolo: "sino",
  passos: [{ espera: 0, jeito: "bipar", bipes: 1 }, { espera: 5, jeito: "bipar", bipes: 2 }], repetir: { espera: 15, vezes: 0 } }, mudar);

/* ---------- tipos de fabrica ---------- */
test("urgente de fabrica: 14 avisos, 13 min, 56 no total em 97 min", () => {
  const u = r("TIPOS_PADRAO.urgente");
  assert.deepEqual(u.passos.map(p => p.jeito), ["vibrar", "vibrar", "bipar", "bipar"].concat(Array(10).fill("furar")));
  assert.deepEqual(u.passos.map(p => p.bipes), [0, 0, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(u.passos.map(p => p.espera), [0].concat(Array(13).fill(1)));
  assert.equal(u.simbolo, "sirene");
  assert.equal(r("duracaoDaRodada(TIPOS_PADRAO.urgente)"), 13);
  assert.equal(r("totalDeAvisos(TIPOS_PADRAO.urgente)"), 56);
  assert.equal(r("duracaoTotal(TIPOS_PADRAO.urgente)"), 97);
  assert.equal(r("resumoDoPlano(TIPOS_PADRAO.urgente)"), "14 avisos em 13 min · fura o silencioso no 5º · repete 3 vezes");
});

test("lembrete de fabrica: 3 avisos em 10 min, respeita o silencioso e nao repete", () => {
  assert.equal(r("totalDeAvisos(TIPOS_PADRAO.lembrete)"), 3);
  assert.equal(r("duracaoTotal(TIPOS_PADRAO.lembrete)"), 10);
  assert.equal(r("resumoDoPlano(TIPOS_PADRAO.lembrete)"), "3 avisos em 10 min · respeita o silencioso · não repete");
  assert.equal(r("resumoDoPlano(TIPOS_PADRAO.um)"), "1 aviso · respeita o silencioso · não repete");
});

test("os tres tipos de fabrica passam na validacao", () => {
  for (const id of ["lembrete", "urgente", "um"]) assert.equal(r(`validarPlano(TIPOS_PADRAO.${id})`), "", id);
});

/* ---------- validacao ---------- */
test("limites: aceita as pontas e recusa o que passa delas", () => {
  const passo = (espera, jeito, bipes) => ({ espera, jeito, bipes });
  const com = passos => plano({ passos });
  const ok = [com([passo(0, "bipar", 20)]), com([passo(0, "vibrar", 0), passo(120, "furar", 20)]),
    plano({ repetir: { espera: 240, vezes: 2 } }), plano({ repetir: { espera: 1, vezes: 10 } }),
    com(Array.from({ length: 20 }, (_, k) => passo(k ? 1 : 0, "bipar", 1)))];
  for (const p of ok) assert.equal(r(`validarPlano(${j(p)})`), "", j(p));
  const ruins = [com([]), com([passo(1, "bipar", 1)]), com([passo(0, "bipar", 1), passo(0, "bipar", 1)]), com([passo(0, "bipar", 1), passo(121, "bipar", 1)]),
    com([passo(0, "bipar", 0)]), com([passo(0, "bipar", 21)]), com([passo(0, "bipar", 1.5)]), com([passo(0, "vibrar", 1)]), com([passo(0, "gritar", 1)]),
    com([passo(0, "bipar", "1")]), com([null]), com(Array.from({ length: 21 }, (_, k) => passo(k ? 1 : 0, "bipar", 1))),
    plano({ repetir: { espera: 0, vezes: 1 } }), plano({ repetir: { espera: 241, vezes: 1 } }), plano({ repetir: { espera: 5, vezes: 11 } }),
    plano({ repetir: { espera: 5, vezes: -1 } }), plano({ repetir: null }), plano({ simbolo: "buzina" }), null, "urgente"];
  for (const p of ruins) assert.notEqual(r(`validarPlano(${j(p)})`), "", j(p));
});

test("12 horas no total: 720 min passa, 721 nao", () => {
  const base = espera => plano({ passos: [0, 120, 120, 120].map(e => ({ espera: e, jeito: "bipar", bipes: 1 })).concat({ espera, jeito: "bipar", bipes: 1 }), repetir: { espera: 1, vezes: 0 } });
  const p720 = base(120); p720.passos.push({ espera: 120, jeito: "bipar", bipes: 1 }, { espera: 120, jeito: "bipar", bipes: 1 });
  assert.equal(r(`duracaoTotal(${j(p720)})`), 720);
  assert.equal(r(`validarPlano(${j(p720)})`), "");
  p720.passos.push({ espera: 1, jeito: "bipar", bipes: 1 });
  assert.match(r(`validarPlano(${j(p720)})`), /12 horas/);
});

test("nome vazio ou so com espacos e recusado", () => {
  for (const nome of ["", "   ", undefined, 3]) assert.match(r(`validarPlano(${j(plano({ nome }))})`), /nome/i, String(nome));
  assert.match(r(`validarPlano(${j(plano({ nome: "x".repeat(41) }))})`), /nome/i);
});

/* ---------- qual plano vale ---------- */
test("sem alarme ou com 'um', e um aviso so", () => {
  assert.equal(r("planoDoItem({}, new Map())"), null);
  assert.equal(r("planoDoItem({ alarme: 'um' }, new Map([['um', TIPOS_PADRAO.urgente]]))"), null);
});

test("tipo mudado no banco vale; tipo apagado ou desconhecido vira o Lembrete atual", () => {
  const mudado = plano({ nome: "Lembrete", passos: [{ espera: 0, jeito: "furar", bipes: 7 }] });
  assert.equal(r(`planoDoItem({ alarme: "lembrete" }, new Map([["lembrete", ${j(mudado)}]])).passos[0].bipes`), 7);
  assert.equal(r(`planoDoItem({ alarme: "x" }, new Map([["lembrete", ${j(mudado)}]])).passos[0].bipes`), 7);
  assert.equal(r(`planoDoItem({ alarme: "x" }, new Map([["x", ${j(plano({ apagado: true }))}]])).passos.length`), 3);
});

test("urgente e lembrete nunca somem, 'um' nunca muda, e tipo apagado sai da lista", () => {
  const t = r(`todosOsTipos(new Map([["urgente", ${j(plano({ apagado: true }))}], ["lembrete", { apagado: true }],
    ["um", ${j(plano({ nome: "Outro" }))}], ["a", ${j(plano({ nome: "Meu" }))}], ["b", ${j(plano({ apagado: true }))}]]))`);
  assert.deepEqual(Object.keys(t).sort(), ["a", "lembrete", "um", "urgente"]);
  assert.equal(t.urgente.passos.length, 14);
  assert.equal(t.um.nome, "Um aviso só");
});

test("plano estragado usa o Lembrete de fabrica, nunca fica mudo", () => {
  for (const ruim of ["{}", "{ passos: [] }", "{ passos: [{ espera: 0, jeito: 'x', bipes: 99 }] }", "[]", "7"]) {
    assert.equal(r(`planoDoItem({ alarme: ${ruim} }, new Map()).passos.length`), 3, ruim);
    assert.equal(r(`planoDoItem({ alarme: "x" }, new Map([["x", ${ruim}], ["lembrete", ${j(plano())}]])).passos.length`), 3, ruim);
  }
});

test("assinatura do aviso nao depende da ordem dos campos (o banco troca a ordem)", () => {
  const a = { nome: "A", simbolo: "sino", passos: [{ espera: 0, jeito: "bipar", bipes: 1 }, { espera: 2, jeito: "furar", bipes: 3 }], repetir: { espera: 15, vezes: 1 } };
  const b = { repetir: { vezes: 1, espera: 15 }, passos: [{ bipes: 1, jeito: "bipar", espera: 0 }, { jeito: "furar", bipes: 3, espera: 2 }], simbolo: "sino", nome: "B" };
  assert.equal(r(`assinaturaDoAlarme(${j(a)})`), "sino|0,bipar,1;2,furar,3|15,1");
  assert.equal(r(`assinaturaDoAlarme(${j(a)}) === assinaturaDoAlarme(${j(b)})`), true);
  assert.deepEqual(r("[assinaturaDoAlarme(null), assinaturaDoAlarme(undefined), assinaturaDoAlarme('um'), assinaturaDoAlarme('urgente'), assinaturaDoAlarme({})]"),
    ["um", "um", "um", "urgente", "invalido"]);
});

/* ---------- ajuste rapido ---------- */
const ajuste = (passos, campo, valor) => r(`ajusteRapido(${typeof passos === "string" ? passos : j(passos)}, "${campo}", ${valor})`);
test("ajuste do intervalo no Lembrete so troca as esperas", () => {
  const a = ajuste("TIPOS_PADRAO.lembrete.passos", "intervalo", 10);
  assert.deepEqual(a.passos.map(p => [p.espera, p.bipes]), [[0, 1], [10, 2], [10, 3]]);
  assert.equal(a.apaga, false);
  assert.equal(r("TIPOS_PADRAO.lembrete.passos[1].espera"), 5);  // nao mexe no original
});

test("ajuste do intervalo avisa quando havia esperas diferentes", () => {
  const passos = [0, 1, 7].map(espera => ({ espera, jeito: "bipar", bipes: 1 }));
  assert.equal(ajuste(passos, "intervalo", 3).apaga, true);
});

test("quantos respeitam o silencioso: tira do fim do grupo e poe bipar/1", () => {
  const menos = ajuste("TIPOS_PADRAO.urgente.passos", "suaves", 2);
  assert.deepEqual(menos.passos.slice(0, 3).map(p => p.jeito), ["vibrar", "vibrar", "furar"]);
  assert.equal(menos.passos.length, 12);
  assert.equal(menos.apaga, false);
  const mais = ajuste("TIPOS_PADRAO.urgente.passos", "suaves", 6);
  assert.deepEqual(mais.passos[5], { espera: 1, jeito: "bipar", bipes: 1 });
  assert.equal(mais.passos[6].jeito, "furar");
  assert.equal(ajuste("TIPOS_PADRAO.lembrete.passos", "suaves", 2).apaga, true);  // o 3o tinha 3 bipes
});

test("sem nenhum suave, o primeiro que fura toca na hora; ao voltar, ganha o intervalo", () => {
  const sem = ajuste("TIPOS_PADRAO.urgente.passos", "suaves", 0);
  assert.equal(sem.passos[0].espera, 0);
  assert.equal(sem.passos[0].jeito, "furar");
  const volta = ajuste(sem.passos, "suaves", 1);
  assert.deepEqual(volta.passos.slice(0, 2).map(p => [p.espera, p.jeito]), [[0, "bipar"], [1, "furar"]]);
});

test("maximo de bipes refaz so o grupo que fura; zero tira o grupo", () => {
  const a = ajuste("TIPOS_PADRAO.urgente.passos", "bipes", 3);
  assert.deepEqual(a.passos.map(p => p.bipes), [0, 0, 1, 1, 1, 2, 3]);
  assert.equal(a.apaga, false);
  assert.deepEqual(ajuste("TIPOS_PADRAO.urgente.passos", "bipes", 0).passos.map(p => p.jeito), ["vibrar", "vibrar", "bipar", "bipar"]);
  const l = ajuste("TIPOS_PADRAO.lembrete.passos", "bipes", 2);
  assert.deepEqual(l.passos.map(p => [p.espera, p.jeito, p.bipes]), [[0, "bipar", 1], [5, "bipar", 2], [5, "bipar", 3], [5, "furar", 1], [5, "furar", 2]]);
  const mexido = [{ espera: 0, jeito: "bipar", bipes: 1 }, { espera: 1, jeito: "furar", bipes: 4 }];
  assert.equal(ajuste(mexido, "bipes", 5).apaga, true);
});

test("nunca fica vazio nem passa de 20 avisos", () => {
  assert.equal(ajuste("TIPOS_PADRAO.lembrete.passos", "suaves", 0).passos.length, 1);
  assert.equal(ajuste([{ espera: 0, jeito: "furar", bipes: 1 }], "bipes", 0).passos.length, 1);
  assert.equal(ajuste("TIPOS_PADRAO.urgente.passos", "suaves", 50).passos.length, 20);
  assert.equal(ajuste("TIPOS_PADRAO.urgente.passos", "bipes", 50).passos.length, 20);
  for (const [c, v] of [["suaves", 50], ["bipes", 50], ["intervalo", 999], ["intervalo", 0]])
    assert.equal(r(`erroDoPlano({ simbolo: "sino", repetir: { espera: 1, vezes: 0 }, passos: ajusteRapido(TIPOS_PADRAO.lembrete.passos, "${c}", ${v}).passos })`), "", c + v);
});

/* ---------- juntar ---------- */
test("ficha velha nao desfaz o Adiar e o texto novo entra", () => {
  const x = r(`juntarItem({ titulo: "a", quando: "2026-12-01T10:14", feitoEm: null, mudado: 1000, marcas: { quando: 2000 } },
                          { titulo: "b", quando: "2026-12-01T10:00", feitoEm: null, mudado: 3000 })`);
  assert.equal(x.titulo, "b"); assert.equal(x.quando, "2026-12-01T10:14"); assert.equal(x.marcas.quando, 2000); assert.equal(x.mudado, 3000);
});

test("marca nova com texto velho: entra a data, fica o texto, e os originais nao mudam", () => {
  const x = r(`(() => { const a = Object.freeze({ titulo: "a", lista: "proximas", quando: "x", mudado: 1000 });
    const b = Object.freeze({ titulo: "b", lista: "lixo", quando: "y", mudado: 500, marcas: Object.freeze({ quando: 2500, quandoMao: 2400 }) });
    return juntarItem(a, b); })()`);
  assert.deepEqual(x, { titulo: "a", lista: "proximas", quando: "y", mudado: 1000, marcas: { quando: 2500, feito: 0, quandoMao: 2400 } });
});

test("data e conclusao sao decididas cada uma por si; empate fica com a gravacao mais nova", () => {
  const x = r(`juntarItem({ quando: "q1", feitoEm: 5, mudado: 10, marcas: { quando: 1, feito: 9 } }, { quando: "q2", feitoEm: null, mudado: 20, marcas: { quando: 8, feito: 2 } })`);
  assert.equal(x.quando, "q2"); assert.equal(x.feitoEm, 5);
  assert.equal(r(`juntarItem({ quando: "velha", mudado: 10 }, { quando: "nova", mudado: 5 }).quando`), "velha");
  assert.equal(r(`juntarItem({ quando: "a", mudado: 10 }, { quando: "b", mudado: 10 }).quando`), "b");
  assert.equal(r(`"marcas" in juntarItem({ mudado: 1 }, { mudado: 2 })`), false);
});

/* ---------- marcas ---------- */
const marcar = (antes, it, agora = 5000, porAdiar = false) =>
  r(`(() => { const it = ${j(it)}; marcarMudancas(${j(antes)}, it, ${agora}, ${porAdiar}); return it; })()`);
test("item novo com data ganha marca e o tipo Lembrete; sem data, nada", () => {
  const x = marcar(null, { quando: HORA, feitoEm: null });
  assert.equal(x.alarme, "lembrete");
  assert.deepEqual(x.marcas, { quando: 5000, feito: 0, quandoMao: 5000 });
  const y = marcar(null, { quando: null, feitoEm: null });
  assert.equal("alarme" in y || "marcas" in y, false);
  assert.equal(marcar(null, { quando: HORA, alarme: "um" }).alarme, "um");
});

test("tarefa antiga com hora continua com um aviso so; primeira hora ganha o Lembrete", () => {
  assert.equal("alarme" in marcar({ quando: HORA }, { quando: "2026-12-01T11:00" }), false);
  assert.equal(marcar({ quando: null }, { quando: HORA }).alarme, "lembrete");
  assert.equal(marcar({}, { quando: HORA, alarme: "urgente" }).alarme, "urgente");
});

test("so marca o que mudou; adiar nao conta como troca a mao; reabrir marca a conclusao", () => {
  assert.equal("marcas" in marcar({ quando: HORA, feitoEm: null, titulo: "a" }, { quando: HORA, feitoEm: null, titulo: "b" }), false);
  assert.equal("marcas" in marcar({ quando: null }, { quando: "", feitoEm: null }), false);
  assert.deepEqual(marcar({ quando: HORA }, { quando: "2026-12-01T10:14", marcas: { quandoMao: 7 } }, 5000, true).marcas, { quando: 5000, feito: 0, quandoMao: 7 });
  assert.deepEqual(marcar({ quando: HORA, feitoEm: 10 }, { quando: HORA, feitoEm: null, marcas: { feito: 10 } }).marcas, { quando: 0, feito: 5000, quandoMao: 0 });
});

test("marca nova e sempre maior que a anterior, mesmo com o relogio atrasado", () => {
  const x = marcar({ quando: HORA }, { quando: "2026-12-01T12:00", marcas: { quando: 9000, quandoMao: 8000 } });
  assert.deepEqual(x.marcas, { quando: 9001, feito: 0, quandoMao: 9001 });
});

/* ---------- fim do lembrete pelo app ---------- */
const encerra = (antes, it, agora) => r(`encerraLembrete(${j(antes)}, ${j(it)}, ${agora})`);

test("sair das listas ativas (passo, item guardado ou lixo) depois da hora encerra o lembrete; antes da hora, nao", () => {
  const antes = { id: "a", quando: "2020-01-01T10:00", feitoEm: null, lista: "proximas" };
  for (const lista of ["passo", "origem", "lixo"]) {
    assert.deepEqual(encerra(antes, { ...antes, lista }, Date.now()), { item: "a", quando: antes.quando }, lista);
    assert.equal(encerra({ ...antes, quando: "2099-01-01T10:00" }, { ...antes, quando: "2099-01-01T10:00", lista }, Date.now()), null, lista);
    assert.equal(encerra({ ...antes, lista }, { ...antes, lista }, Date.now()), null, "ja estava fora: " + lista);
  }
  assert.equal(encerra(antes, { ...antes, lista: "aguardando" }, Date.now()), null);
});
test("depois da hora, as quatro formas de terminar registram a chave antiga", () => {
  const antes = { id: "a", quando: HORA, feitoEm: null, lista: "proximas" }, depois = T + 60000;
  const esperado = { item: "a", quando: HORA };
  assert.deepEqual(encerra(antes, { ...antes, feitoEm: depois }, depois), esperado);
  assert.deepEqual(encerra(antes, { ...antes, quando: "2026-12-02T10:00" }, depois), esperado);
  assert.deepEqual(encerra(antes, { ...antes, quando: null }, depois), esperado);
  assert.deepEqual(encerra(antes, { ...antes, lista: "lixo" }, depois), esperado);
  assert.deepEqual(encerra(antes, null, depois), esperado);
});

test("antes da hora, so texto, item novo, sem data ou ja concluido: nao registra", () => {
  const antes = { id: "a", quando: HORA, feitoEm: null, lista: "proximas" };
  assert.equal(encerra(antes, { ...antes, feitoEm: 1 }, T - 1), null);
  assert.equal(encerra(antes, { ...antes, titulo: "outro" }, T + 1), null);
  assert.equal(encerra(null, antes, T + 1), null);
  assert.equal(encerra({ ...antes, quando: null }, null, T + 1), null);
  assert.equal(encerra({ ...antes, feitoEm: 5 }, { ...antes, feitoEm: null }, T + 1), null);
});

/* ---------- adiar e hora escolhida ---------- */
test("adiar: 10 min e 1 hora a partir de agora (minuto cheio para cima) e amanha no mesmo horario", () => {
  const a = (quando, opcao, agora) => r(`adiarPara("${quando}", "${opcao}", ${ms(agora)})`);
  assert.equal(a(HORA, "10", "2026-12-01T10:05:30"), "2026-12-01T10:16");
  assert.equal(a(HORA, "60", "2026-12-01T10:05:30"), "2026-12-01T11:06");
  assert.equal(a(HORA, "amanha", "2026-12-01T10:05:30"), "2026-12-02T10:00");
  assert.equal(a(HORA, "amanha", "2026-12-02T00:10:00"), "2026-12-03T10:00");
  assert.equal(a("2026-12-01", "amanha", "2026-12-01T12:00:00"), "2026-12-02T09:00");
  assert.equal(a(HORA, "10", "2026-12-31T23:55:00"), "2027-01-01T00:05");
});

test("hora escolhida depois de ja ter passado nao conta", () => {
  assert.equal(r(`escolhidoAntes({ quando: "${HORA}", criado: ${T - 1} })`), true);
  assert.equal(r(`escolhidoAntes({ quando: "${HORA}", criado: ${T + 1} })`), false);
  assert.equal(r(`escolhidoAntes({ quando: "${HORA}", criado: ${T - 9}, marcas: { quando: ${T + 1} } })`), false);
  assert.equal(r(`escolhidoAntes({ quando: "${HORA}", criado: ${T + 9}, marcas: { quando: ${T} } })`), true);
  assert.equal(r(`escolhidoAntes({ quando: null, criado: 1 })`), false);
});

/* ---------- nao confirmadas ---------- */
test("nao confirmadas: so com sequencia, hora passada, escolhida antes, aberta e sem resposta", () => {
  const it = (id, mudar = {}) => Object.assign({ id, titulo: id, quando: HORA, feitoEm: null, lista: "proximas", criado: 1, alarme: "lembrete" }, mudar);
  const itens = [it("ok"), it("velha", { quando: "2026-11-28T10:00" }), it("futura", { quando: "2026-12-01T10:30" }), it("um", { alarme: "um" }),
    it("sem", { alarme: undefined }), it("feita", { feitoEm: 5 }), it("lixo", { lista: "lixo" }), it("tarde", { criado: T + 60000 }), it("vista"), it("outra")];
  const lista = r(`naoConfirmados(${j(itens)}, new Map([["vista@${HORA}", {}], ["outra@2026-11-30T10:00", {}]]), new Map(), ${T + 120000}).map(i => i.id)`);
  assert.deepEqual(lista, ["velha", "ok", "outra"]);
});

/* ---------- resposta dada no aparelho ---------- */
const local = (it, resp) => r(`aplicarRespostaLocal(${j(it)}, ${j(resp)})`);
test("resposta do aparelho: adiar, depois feito vence; reaberta ou com data trocada depois nao muda", () => {
  const it = { id: "a", titulo: "x", quando: HORA, feitoEm: null, mudado: 1000 };
  const adiado = local(it, { item: "a", quando: HORA, resposta: "adiado", ate: "2026-12-01T10:14", aplicar: true, em: 3000 });
  assert.equal(adiado.quando, "2026-12-01T10:14"); assert.equal(adiado.marcas.quando, 3000); assert.equal(adiado.mudado, 1000);
  const feito = local(adiado, { item: "a", quando: HORA, resposta: "feito", aplicar: true, em: 2000 });
  assert.equal(feito.feitoEm, 2000); assert.equal(feito.marcas.feito, 2000);
  const f = { item: "a", quando: HORA, resposta: "feito", aplicar: true, em: 2000 };
  assert.equal(local({ ...it, marcas: { feito: 5000 } }, f).feitoEm, null);
  assert.equal(local({ ...it, marcas: { quandoMao: 5000 } }, f).feitoEm, null);
  assert.equal(local({ ...it, quando: "2026-12-01T11:00" }, { ...f, resposta: "adiado", ate: "z" }).quando, "2026-12-01T11:00");
  assert.deepEqual(local(it, { ...f, resposta: "visto", aplicar: false }), it);
});

/* ---------- quando uma sequencia do aparelho pode parar ---------- */
const itemTocando = (mudar = {}) => Object.assign({ id: "a", quando: HORA, feitoEm: null, lista: "proximas", alarme: "urgente" }, mudar);
const prova = (item, { respostas = [], fresco = false, pendentes = [] } = {}) =>
  r(`provaDeFim([{ item: "a", quando: "${HORA}", alarme: "urgente" }], new Map(${j(item ? [["a", item]] : [])}), new Map(${j(respostas)}), ${fresco}, ${j(pendentes)})[0]`);
const MUDANCAS = [["concluida", { feitoEm: 5 }], ["outra data", { quando: "2026-12-01T11:00" }], ["sem data", { quando: null }], ["lixo", { lista: "lixo" }]];

test("com dados frescos do banco, qualquer fim para; resposta para sempre", () => {
  assert.equal(prova(itemTocando(), { fresco: true }), "segue");
  assert.equal(prova(null, { fresco: true }), "para");
  for (const [nome, m] of MUDANCAS) assert.equal(prova(itemTocando(m), { fresco: true }), "para", nome);
  assert.equal(prova(itemTocando(), { respostas: [["a@" + HORA, {}]] }), "para");
  assert.equal(prova(itemTocando(), { respostas: [["a@2026-11-30T10:00", {}]], fresco: true }), "segue");
});

test("copia velha do aparelho nunca cala nem troca", () => {
  // ex.: o conferidor de fundo ja soube da hora nova, e o cache da pagina ainda tem a antiga
  assert.equal(prova(null), "segue");
  for (const [nome, m] of MUDANCAS) assert.equal(prova(itemTocando(m)), "segue", nome);
  assert.equal(prova(itemTocando({ alarme: "lembrete" })), "segue");
});

test("mudanca feita neste aparelho e ainda na fila vale, mesmo sem internet", () => {
  for (const [nome, m] of MUDANCAS) assert.equal(prova(itemTocando(m), { pendentes: ["a"] }), "para", nome);
  assert.equal(prova(null, { pendentes: ["a"] }), "para");
  assert.equal(prova(itemTocando({ alarme: "lembrete" }), { pendentes: ["a"] }), "troca");
  assert.equal(prova(itemTocando({ feitoEm: 5 }), { pendentes: ["outro"] }), "segue");
});

test("troca so quando muda o aviso da tarefa; concluir ganha de trocar", () => {
  assert.equal(prova(itemTocando({ alarme: "lembrete" }), { fresco: true }), "troca");
  assert.equal(prova(itemTocando({ alarme: undefined }), { fresco: true }), "troca");
  assert.equal(prova(itemTocando({ alarme: "lembrete", feitoEm: 5 }), { fresco: true }), "para");
});

/* ---------- aviso antes tocando no aparelho ---------- */
const LONGE = "2099-03-20T10:00", TOCOU = "2099-03-10T10:00", AID = "a:av10:" + LONGE;
const tarefaDoAviso = (mudar = {}) => Object.assign({ id: "a", quando: LONGE, avisarAntes: [10], feitoEm: null, lista: "proximas", alarme: "urgente" }, mudar);
const provaDoAviso = (tarefa, { respostas = [], fresco = true, pendentes = [], ancora = LONGE } = {}) =>
  r(`provaDeFim([{ item: "a:av10:${ancora}", quando: "${TOCOU}", alarme: "urgente", tarefa: "a", dias: 10, ancora: "${ancora}" }], new Map(${j(tarefa ? [["a", tarefa]] : [])}), new Map(${j(respostas)}), ${fresco}, ${j(pendentes)})[0]`);

test("aviso tocando com a tarefa como estava segue", () => {
  assert.equal(provaDoAviso(tarefaDoAviso()), "segue");
});

test("aviso tocando com tarefa concluida para", () => {
  assert.equal(provaDoAviso(tarefaDoAviso({ feitoEm: 5 })), "para");
  assert.equal(provaDoAviso(tarefaDoAviso({ lista: "lixo" })), "para");
  assert.equal(provaDoAviso(null), "para");
});

test("aviso tocando com data nova para", () => {
  assert.equal(provaDoAviso(tarefaDoAviso({ quando: "2099-03-21T10:00" })), "para");
  assert.equal(provaDoAviso(tarefaDoAviso({ avisarAntes: [5] })), "para", "o aviso foi tirado da tarefa");
  const passado = "2020-03-20T10:00";
  assert.equal(provaDoAviso(tarefaDoAviso({ quando: passado }), { ancora: passado }), "para", "o dia da tarefa chegou");
});

test("aviso respondido para", () => {
  assert.equal(provaDoAviso(tarefaDoAviso(), { respostas: [[AID + "@" + TOCOU, { resposta: "visto" }]], fresco: false }), "para");
});

test("aviso sem prova segue", () => {
  assert.equal(provaDoAviso(tarefaDoAviso({ feitoEm: 5 }), { fresco: false }), "segue");
  assert.equal(provaDoAviso(null, { fresco: false }), "segue");
  assert.equal(provaDoAviso(tarefaDoAviso({ feitoEm: 5 }), { fresco: false, pendentes: ["outra"] }), "segue");
  assert.equal(provaDoAviso(tarefaDoAviso({ feitoEm: 5 }), { fresco: false, pendentes: ["a"] }), "para", "a mudanca e deste aparelho");
});

test("aviso nunca troca", () => {
  for (const alarme of ["lembrete", "um", undefined]) assert.equal(provaDoAviso(tarefaDoAviso({ alarme })), "segue", String(alarme));
});
