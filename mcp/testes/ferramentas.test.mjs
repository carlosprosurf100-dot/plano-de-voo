process.env.TZ = "America/Sao_Paulo";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { abrirApp } from "../app-sem-tela.mjs";
import { resolverData } from "../datas.mjs";
import { FERRAMENTAS } from "../ferramentas.mjs";
import { DE_MEXER } from "../ferramentas-mexer.mjs";
import { bancoFalsoDoMcp } from "./apoio-mcp.mjs";

const LER = ["ver_hoje", "ver_agenda", "ver_tarefa", "listar", "buscar", "ver_planos", "ver_plano", "ver_com_ia", "o_que_a_ia_mudou"];
const MEXER = ["criar_tarefa", "editar_tarefa", "concluir", "reabrir", "adiar", "mandar_para_o_lixo", "tirar_do_lixo", "criar_passo", "ordenar_passos",
  "criar_plano", "editar_plano", "concluir_escala", "por_tarefa_no_plano", "mudar_estado_ia"];

const temporarias = [];
after(() => { for (const p of temporarias) rmSync(p, { recursive: true, force: true }); });
const pastaTemp = () => { const p = mkdtempSync(join(tmpdir(), "pv-ferr-")); temporarias.push(p); return p; };

const p2 = (n) => String(n).padStart(2, "0");
const daqui = (dias) => { const d = new Date(); d.setDate(d.getDate() + dias); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const extenso = (texto) => resolverData(texto, Date.now()).porExtenso;

const semear = (sb, id, mais = {}) => {
  const dados = { id, titulo: "Ligar para Ana", nota: "", lista: "proximas", hoje: null, sapo: false, contexto: "", contextos: [], urgente: false, importante: false,
    minutos: null, dia: null, quando: null, quem: "", plano: null, escala: null, fotos: [], criado: 1, mudado: 1, feitoEm: null, agenda: "", ...mais };
  sb.tabelas.itens.set(id, { id, dono: "u1", lista: dados.lista, dados, mudado: new Date(dados.mudado).toISOString() });
};
const semearPlano = (sb, id, mais = {}) => {
  const dados = { id, destino: "Viagem", porque: "", data: null, rumo: "", rota: "pessoal", escalas: [], chega: [], tempestades: [], diario: [], estado: "em_voo", final: true, criado: 1, mudado: 1, ...mais };
  sb.tabelas.planos.set(id, { id, dono: "u1", dados, mudado: new Date(dados.mudado).toISOString() });
};
const semearHistorico = (sb, id, mais = {}) => sb.tabelas.historico.set(id, { id, dono: "u1", tabela: "itens", alvo: "t1", titulo: "Ligar para Ana", acao: "mudou",
  campos: { nota: ["antes", "depois"] }, origem: "ia-mcp", agente: null, aparelho: "mcp", lugar: null, via: null, em: new Date().toISOString(), ...mais });

// Abre o app no banco falso, roda o teste e fecha. `usar(nome, args)` chama a ferramenta como o servidor chamaria.
async function comApp(sb, fn) {
  const app = await abrirApp({ pasta: pastaTemp(), criarCliente: () => sb });
  const usar = (nome, args = {}) => FERRAMENTAS.find((f) => f.nome === nome).executar(app, args);
  try { return await fn(usar, app); } finally { app.fechar(); }
}
const item = (sb, id) => sb.tabelas.itens.get(id)?.dados;
const porTitulo = (sb, t) => [...sb.tabelas.itens.values()].map((l) => l.dados).filter((d) => d.titulo === t);
const gravacoes = (sb) => sb.estado.chamadas.filter((c) => c[0] === "upsert" || c[0] === "delete").length;
async function semGravar(sb, fn) { const antes = gravacoes(sb), r = await fn(); assert.equal(gravacoes(sb), antes, "nada foi gravado"); return r; }
const consultaQueFalha = () => new Proxy({}, { get: (_, p) => (p === "then"
  ? (ok, erro) => Promise.resolve({ data: null, error: { message: "sem rede" } }).then(ok, erro) : () => consultaQueFalha()) });
// So a leitura de volta procura por id com `in`.
const falharLeituraPorId = (sb) => {
  const de = sb.from;
  sb.from = (nome) => { const q = de.call(sb, nome), em = q.in; if (em) q.in = (c, v) => (c === "id" ? consultaQueFalha() : em(c, v)); return q; };
};

/* ---------- a lista ---------- */
test("cada ferramenta tem esquema estrito e nome da lista", () => {
  assert.deepEqual(FERRAMENTAS.map((f) => f.nome).sort(), [...LER, ...MEXER].sort());
  for (const f of FERRAMENTAS) {
    assert.equal(f.grava, MEXER.includes(f.nome), f.nome);
    const r = f.entrada.safeParse({ campoQueNaoExiste: 1 });
    assert.equal(r.success, false, f.nome);
    assert.ok(r.error.issues.some((i) => i.code === "unrecognized_keys"), `${f.nome} recusa campo desconhecido`);
    assert.equal(z.toJSONSchema(f.entrada, { io: "input" }).additionalProperties, false, `${f.nome}: o cliente ve o esquema estrito`);
    assert.ok(f.descricao.length > 20 && f.descricao.length <= 400, `${f.nome}: descricao com ${f.descricao.length} letras`);
  }
});

/* ---------- criar e editar ---------- */
test("criar_tarefa com lembrete amanha 15h grava quando certo e responde por extenso", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar) => {
    const r = await usar("criar_tarefa", { titulo: "Ligar para Ana", lembrete: "amanhã 15h" });
    const [t] = porTitulo(sb, "Ligar para Ana");
    assert.equal(t.quando, `${daqui(1)}T15:00`);
    assert.equal(t.lista, "proximas");
    assert.ok(r.startsWith("Tarefa criada."), r);
    assert.ok(r.includes(extenso("amanhã 15h")) && r.includes(t.id), r);
    assert.match(r, /(segunda|terça|quarta|quinta|sexta|sábado|domingo), \d\d\/\d\d\/\d{4} às 15:00/);
  });
});

test("criar_tarefa com todos os campos grava cada um", async () => {
  const sb = bancoFalsoDoMcp();
  semearPlano(sb, "p1", { escalas: [{ id: "e1", nome: "Comprar passagem", feita: false }] });
  await comApp(sb, async (usar) => {
    const r = await usar("criar_tarefa", { titulo: "Ver voo", nota: "com mala", lista: "aguardando", dia: "26/12/2027", prazo: "27/12/2027 18h", urgente: true, importante: true,
      minutos: 45, lugares: ["No PC", "rua"], quem: "Ana", plano: "p1", escala: "e1" });
    const { nota, lista, dia, prazo, urgente, importante, minutos, contextos, quem, plano, escala } = porTitulo(sb, "Ver voo")[0];
    assert.deepEqual({ nota, lista, dia, prazo, urgente, importante, minutos, contextos, quem, plano, escala },
      { nota: "com mala", lista: "aguardando", dia: "2027-12-26", prazo: "2027-12-27T18:00", urgente: true, importante: true, minutos: 45, contextos: ["pc", "rua"], quem: "Ana", plano: "p1", escala: "e1" });
    for (const trecho of ["Aguardando", "domingo, 26/12/2027", "segunda, 27/12/2027 às 18:00", "urgente", "importante", "45 min", "Ana", "Viagem", "p1", "Comprar passagem", "e1"])
      assert.ok(r.includes(trecho), `falta ${trecho} em: ${r}`);
    assert.match(await usar("criar_tarefa", { titulo: "X", lugares: ["na lua"] }), /^Não deu: .*"na lua".*No PC/);
  });
});

test("criar_tarefa com repetir cria a serie e a proxima ocorrencia", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar) => {
    const r = await usar("criar_tarefa", { titulo: "Regar", dia: "hoje", repetir: { tipo: "dia" } });
    const cfg = sb.tabelas.config.get("u1").dados, serie = Object.keys(cfg).find((k) => k.startsWith("serie."));
    assert.ok(serie && cfg[serie].regra.tipo === "dia");
    assert.ok(item(sb, `r-${serie.slice(6)}-${daqui(1).replaceAll("-", "")}`), "a de amanha ja existe");
    assert.match(r, /^Tarefa criada\.[\s\S]*todo dia/);
  });
});

test("repetir so aceita as regras do app, e so em Proximas ou Aguardando", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1");
  await comApp(sb, (usar) => semGravar(sb, async () => {
    for (const repetir of [{ tipo: "semana", dias: [] }, { tipo: "semana", dias: [7] }, { tipo: "mes", diaDoMes: 32 }, { tipo: "ano" }, { tipo: "dia", extra: 1 }, null])
      assert.match(await usar("editar_tarefa", { id: "t1", repetir }), /^Não deu: /, JSON.stringify(repetir));
    assert.match(await usar("criar_tarefa", { titulo: "X", lista: "umdia", repetir: { tipo: "dia" } }), /^Não deu: .*repeti/i);
  }));
});

test("texto com aspas, crases, cifrao e quebras de linha chega inteiro e nunca vira codigo", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1");
  const titulo = "Ver \"casa\" `crase` ${1+1} 'x' \\ </script>fim", nota = "linha 1\n\"linha 2\"\n`${PV.itens.clear()}`\\n\u2028fim";
  const veneno = '"); PV.itens.clear(); criarTarefa({titulo:"invadiu"}); ("';
  await comApp(sb, async (usar, app) => {
    await usar("criar_tarefa", { titulo, nota });
    const t = [...sb.tabelas.itens.values()].map((l) => l.dados).find((d) => d.id !== "t1");
    assert.equal(t.titulo, titulo);
    assert.equal(t.nota, nota);
    await usar("editar_tarefa", { id: "t1", titulo: "duas\nlinhas" });
    assert.equal(item(sb, "t1").titulo, "duas linhas", "no titulo o app troca a quebra por espaco (fxTitulo)");
    for (const [nome, args] of [["buscar", { termo: veneno }], ["ver_tarefa", { id: veneno }], ["concluir", { id: veneno }], ["criar_passo", { mae: veneno, titulo: veneno }],
      ["por_tarefa_no_plano", { id: "t1", plano: veneno }], ["editar_plano", { id: veneno, renomear: { [veneno]: veneno } }]]) await usar(nome, args);
    assert.equal(porTitulo(sb, "invadiu").length, 0);
    assert.equal(app.r("PV.itens.size"), 2);
  });
});

test("lembrete no passado recusa", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, (usar) => semGravar(sb, async () => {
    assert.match(await usar("criar_tarefa", { titulo: "X", lembrete: "hoje 0h" }), /^Não deu: Esse horário já passou/);
    assert.match(await usar("criar_tarefa", { titulo: "X", lembrete: "2020-01-01T10:00" }), /^Não deu: Esse horário já passou/);
  }));
});

test("datas: dia com hora, dia passado, lembrete sem hora e estrela com dia futuro recusam; prazo passado vale", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar) => {
    await semGravar(sb, async () => {
      const recusa = async (args, re) => assert.match(await usar("criar_tarefa", { titulo: "X", ...args }), re, JSON.stringify(args));
      await recusa({ dia: "amanhã 15h" }, /^Não deu: .*para um horário, use lembrete/);
      await recusa({ dia: "2020-01-01" }, /^Não deu: Esse dia já passou/);
      await recusa({ lembrete: "amanhã" }, /^Não deu: .*hora/);
      await recusa({ hoje: true, dia: "amanhã" }, /^Não deu: .*hoje/);
      await recusa({ sapo: true, dia: "amanhã" }, /^Não deu: .*sapo/);
      await recusa({ sapo: true, hoje: false }, /^Não deu: .*sapo/);
      await recusa({ dia: "hoje", hoje: false }, /^Não deu: .*hoje/);
      await recusa({ dia: "31/02" }, /^Não deu: não entendi a data "31\/02"/);
      await recusa({ titulo: "  " }, /^Não deu: .*título/);
    });
    const r = await usar("criar_tarefa", { titulo: "Conta velha", prazo: "2020-01-02" });
    assert.equal(porTitulo(sb, "Conta velha")[0].prazo, "2020-01-02");
    assert.ok(r.includes("quinta, 02/01/2020"), r);
  });
});

test("lista: as que nao sao do dono nunca entram por criar ou editar", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1");
  await comApp(sb, (usar) => semGravar(sb, async () => {
    for (const lista of ["lixo", "feito", "passo", "origem", "qualquer"]) {
      assert.match(await usar("criar_tarefa", { titulo: "X", lista }), /^Não deu: .*lista/, lista);
      assert.match(await usar("editar_tarefa", { id: "t1", lista }), /^Não deu: .*lista/, lista);
    }
    assert.match(await usar("criar_tarefa", { titulo: "X", lista: "referencia", dia: "amanhã" }), /^Não deu: .*Anotações/);
  }));
});

test("editar_tarefa recusa campo desconhecido", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1");
  await comApp(sb, (usar) => semGravar(sb, async () => {
    assert.match(await usar("editar_tarefa", { id: "t1", voar: 1 }), /^Não deu: .*"voar"/);
    assert.match(await usar("editar_tarefa", { id: "t1", fotos: [] }), /^Não deu: .*"fotos"/);
    assert.match(await usar("editar_tarefa", { id: "t1" }), /^Não deu: .*campo/);
  }));
});

test("editar_tarefa: null limpa o campo e o que nao foi pedido fica", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1", { nota: "fica", quando: `${daqui(2)}T10:00`, prazo: daqui(3), minutos: 30, fotos: ["u1/a.jpg"] });
  await comApp(sb, async (usar) => {
    const r = await usar("editar_tarefa", { id: "t1", lembrete: null, minutos: null });
    const { nota, quando, prazo, minutos, fotos } = item(sb, "t1");
    assert.deepEqual({ nota, quando, prazo, minutos, fotos }, { nota: "fica", quando: null, prazo: daqui(3), minutos: null, fotos: ["u1/a.jpg"] });
    assert.ok(r.includes(extenso(daqui(3))) && !r.includes("lembrete"), r);
  });
});

test("editar_tarefa: no lixo ou concluida, diz o que fazer antes", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1", { lista: "lixo" });
  semear(sb, "t2", { feitoEm: Date.now() });
  await comApp(sb, async (usar) => {
    await semGravar(sb, async () => {
      assert.match(await usar("editar_tarefa", { id: "t1", titulo: "X" }), /^Não deu: .*tirar_do_lixo/);
      assert.match(await usar("editar_tarefa", { id: "t2", dia: "amanhã" }), /^Não deu: .*reabrir/);
    });
    assert.match(await usar("editar_tarefa", { id: "t2", nota: "deu certo" }), /^Tarefa mudada\./);
    assert.equal(item(sb, "t2").nota, "deu certo");
  });
});

test("editar depois de mudanca do celular mantem as duas mudancas", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1");
  await comApp(sb, async (usar) => {
    const agora = Date.now();
    semear(sb, "t1", { nota: "do celular", mudado: agora, marcas: { quando: agora, feito: 0, quandoMao: agora } });
    await usar("editar_tarefa", { id: "t1", titulo: "Ligar para Ana hoje" });
    assert.equal(item(sb, "t1").nota, "do celular");
    assert.equal(item(sb, "t1").titulo, "Ligar para Ana hoje");
  });
});

/* ---------- concluir, reabrir, adiar ---------- */
test("concluir tarefa de serie: depois do atualizar existe a proxima ocorrencia com o id que o app daria", async () => {
  const sb = bancoFalsoDoMcp(), hoje = daqui(0), id = `r-s1-${hoje.replaceAll("-", "")}`, amanha = `r-s1-${daqui(1).replaceAll("-", "")}`;
  sb.tabelas.config.set("u1", { dono: "u1", dados: { "serie.s1": { regra: { tipo: "dia" }, modelo: { titulo: "Regar", lista: "proximas" },
    datas: { lembrete: null, prazo: null, dia: { dias: 0 } }, inicio: hoje, ate: null, geradaAte: hoje } } });
  semear(sb, id, { titulo: "Regar", dia: hoje, serie: { id: "s1", data: hoje } });
  await comApp(sb, async (usar) => {
    assert.match(await usar("concluir", { id }), /^Tarefa concluída\./);
    assert.ok(item(sb, id).feitoEm);
    await usar("ver_hoje");
    assert.equal(item(sb, amanha)?.titulo, "Regar");
    assert.equal(item(sb, amanha).dia, daqui(1));
    assert.equal(item(sb, amanha).feitoEm, null);
  });
});

test("concluir a mae leva os passos abertos, e a resposta diz", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "m1", { titulo: "Arrumar a casa" });
  semear(sb, "f1", { titulo: "Varrer", pai: "m1", ordem: 0 });
  semear(sb, "f2", { titulo: "Lavar", pai: "m1", ordem: 1 });
  await comApp(sb, async (usar) => {
    const r = await usar("concluir", { id: "m1" });
    for (const id of ["m1", "f1", "f2"]) { assert.ok(item(sb, id).feitoEm, id); assert.ok(r.includes(`id ${id}`), r); }
    assert.match(await usar("concluir", { id: "m1" }), /^Nada mudou: .*já estava concluída/);
  });
});

test("reabrir so aceita a concluida, e acha a que ja foi para Concluidos", async () => {
  const sb = bancoFalsoDoMcp(), ontem = Date.now() - 2 * 864e5;
  semear(sb, "t1", { feitoEm: Date.now() });
  semear(sb, "t2");
  semear(sb, "t3", { lista: "feito", feitoEm: ontem });
  semear(sb, "t4", { lista: "lixo", feitoEm: ontem });
  await comApp(sb, async (usar) => {
    assert.match(await usar("reabrir", { id: "t1" }), /^Tarefa reaberta\./);
    assert.equal(item(sb, "t1").feitoEm, null);
    assert.match(await usar("reabrir", { id: "t2" }), /^Não deu: .*não está concluída/);
    assert.match(await usar("reabrir", { id: "t3" }), /^Tarefa reaberta\./);
    assert.equal(item(sb, "t3").feitoEm, null);
    assert.equal(sb.tabelas.itens.get("t3").lista, "proximas");
    assert.match(await usar("reabrir", { id: "t4" }), /^Não deu: .*tirar_do_lixo/);
  });
});

test("adiar: amanha, 10min e 1h; so tarefa aberta de lista comum", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1", { hoje: daqui(0) });
  semear(sb, "t2", { feitoEm: Date.now() });
  await comApp(sb, async (usar) => {
    const r = await usar("adiar", { id: "t1", para: "amanha" });
    assert.equal(item(sb, "t1").dia, daqui(1));
    assert.equal(item(sb, "t1").hoje, null);
    assert.ok(r.includes(extenso("amanhã")), r);
    const antes = Date.now();
    await usar("adiar", { id: "t1", para: "1h" });
    const falta = new Date(item(sb, "t1").quando).getTime() - antes;
    assert.ok(falta > 58 * 60000 && falta <= 61 * 60000, String(falta));
    assert.match(await usar("adiar", { id: "t2", para: "10min" }), /^Não deu: .*concluída/);
    assert.match(await usar("adiar", { id: "t1", para: "semana que vem" }), /^Não deu: .*"para"/);
  });
});

/* ---------- lixo ---------- */
test("mandar_para_o_lixo 11 ids recusa sem gravar", async () => {
  const sb = bancoFalsoDoMcp();
  const ids = Array.from({ length: 11 }, (_, k) => `t${k}`);
  for (const id of ids) semear(sb, id);
  await comApp(sb, async (usar) => {
    await semGravar(sb, async () => assert.match(await usar("mandar_para_o_lixo", { ids }), /^Não deu: acima do limite por pedido/));
    assert.match(await usar("mandar_para_o_lixo", { ids: [...ids.slice(0, 10), "t0", "t1"] }), /^10 tarefas foram para o lixo\./, "id repetido conta uma vez");
    assert.equal([...sb.tabelas.itens.values()].filter((l) => l.lista === "lixo").length, 10);
  });
});

test("mandar_para_o_lixo com a mae e os passos dela no mesmo pedido", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "m1", { titulo: "Arrumar a casa" });
  semear(sb, "f1", { titulo: "Varrer", pai: "m1", ordem: 0 });
  semear(sb, "f2", { titulo: "Lavar", pai: "m1", ordem: 1 });
  semear(sb, "f3", { titulo: "Já feito", pai: "m1", ordem: 2, feitoEm: Date.now() });  // com ele, o ultimo passo aberto a sair concluiria a mae
  await comApp(sb, async (usar) => {
    const r = await usar("mandar_para_o_lixo", { ids: ["f1", "f2", "m1"] });
    assert.ok(!r.startsWith("Não deu"), r);
    for (const id of ["m1", "f1", "f2"]) assert.equal(sb.tabelas.itens.get(id).lista, "lixo", id);
    assert.equal(item(sb, "m1").feitoEm, null, "a mae foi para o lixo, nao foi concluida");
    assert.match(await usar("mandar_para_o_lixo", { ids: ["m1"] }), /^Nada mudou: .*lixo/);
  });
});

test("limite do lixo por hora conta os passos que vao junto", async () => {
  const sb = bancoFalsoDoMcp();
  for (let k = 0; k < 18; k++) semearHistorico(sb, 1000 + k, { campos: { lista: ["proximas", "lixo"] } });
  semear(sb, "m1");
  semear(sb, "f1", { pai: "m1", ordem: 0 });
  semear(sb, "f2", { pai: "m1", ordem: 1 });
  await comApp(sb, (usar) => semGravar(sb, async () => assert.match(await usar("mandar_para_o_lixo", { ids: ["m1"] }), /^Não deu: acima do limite por hora/)));
});

test("tirar_do_lixo acha no arquivo", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1", { lista: "lixo" });
  semear(sb, "t2");
  await comApp(sb, async (usar) => {
    const r = await usar("tirar_do_lixo", { id: "t1" });
    assert.match(r, /^Tarefa de volta em Próximas ações\./);
    assert.equal(sb.tabelas.itens.get("t1").lista, "proximas");
    assert.match(await usar("tirar_do_lixo", { id: "t2" }), /^Não deu: .*não está no lixo/);
  });
});

/* ---------- passos ---------- */
test("criar_passo e ordenar_passos", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "m1", { titulo: "Arrumar a casa" });
  semear(sb, "f1", { titulo: "Varrer", pai: "m1", ordem: 0 });
  await comApp(sb, async (usar) => {
    const r = await usar("criar_passo", { mae: "m1", titulo: "Lavar" });
    const [f2] = porTitulo(sb, "Lavar");
    assert.equal(f2.pai, "m1");
    assert.ok(r.includes(f2.id) && r.includes("Arrumar a casa"), r);
    await usar("ordenar_passos", { mae: "m1", ids: [f2.id, "f1"] });
    assert.deepEqual([item(sb, f2.id).ordem, item(sb, "f1").ordem], [0, 1]);
    await semGravar(sb, async () => {
      assert.match(await usar("ordenar_passos", { mae: "m1", ids: ["f1"] }), /^Não deu: .*Lavar/);
      assert.match(await usar("ordenar_passos", { mae: "m1", ids: [f2.id, "f1"] }), /^Nada mudou/);
      assert.match(await usar("criar_passo", { mae: "f1", titulo: "X" }), /^Não deu: .*passo/);
    });
  });
});

/* ---------- planos ---------- */
test("criar_plano com 2 escalas e 3 tarefas responde com cada id e cada data", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar) => {
    const r = await usar("criar_plano", { destino: "Viajar com Ana", porque: "descansar", data: "20/01/2028", escalas: [
      { nome: "Comprar", data: "10/01/2028", tarefas: [{ titulo: "Passagem", prazo: "05/01/2028" }, { titulo: "Hotel", lembrete: "06/01/2028 9h" }] },
      { nome: "Viajar", tarefas: [{ titulo: "Mala", dia: "19/01/2028" }] }] });
    const [plano] = [...sb.tabelas.planos.values()].map((l) => l.dados);
    assert.equal(plano.estado, "em_voo");
    assert.equal(plano.data, "2028-01-20");
    assert.equal(plano.escalas[0].data, "2028-01-10");
    const tarefas = ["Passagem", "Hotel", "Mala"].map((t) => porTitulo(sb, t)[0]);
    assert.deepEqual(tarefas.map((t) => t.escala), [plano.escalas[0].id, plano.escalas[0].id, plano.escalas[1].id]);
    for (const id of [plano.id, ...plano.escalas.map((e) => e.id), ...tarefas.map((t) => t.id)]) assert.ok(r.includes(id), `falta o id ${id}`);
    for (const d of ["quinta, 20/01/2028", "segunda, 10/01/2028", "quarta, 05/01/2028", "quinta, 06/01/2028 às 09:00", "quarta, 19/01/2028"]) assert.ok(r.includes(d), `falta ${d} em ${r}`);
  });
});

test("criar_plano acima do limite nao grava nada", async () => {
  const sb = bancoFalsoDoMcp();
  const tarefas = Array.from({ length: 31 }, (_, k) => ({ titulo: `Tarefa ${k}` }));
  await comApp(sb, (usar) => semGravar(sb, async () => {
    assert.match(await usar("criar_plano", { destino: "Grande", escalas: [{ nome: "A", tarefas: tarefas.slice(0, 16) }, { nome: "B", tarefas: tarefas.slice(16) }] }), /^Não deu: acima do limite por pedido/);
    assert.equal(sb.tabelas.planos.size, 0);
  }));
});

test("criar_plano com uma tarefa invalida nao grava nada e diz qual", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, (usar) => semGravar(sb, async () => {
    const r = await usar("criar_plano", { destino: "X", escalas: [{ nome: "A", tarefas: [{ titulo: "Boa" }, { titulo: "Velha", lembrete: "2020-01-01T10:00" }] }] });
    assert.match(r, /^Não deu: .*"Velha".*Esse horário já passou/);
    assert.match(await usar("criar_plano", { destino: "X", data: "20/01/2028 9h" }), /^Não deu: .*hora/);
  }));
});

test("editar_plano muda os dados, renomeia e poe escala com tarefa; as tarefas contam no limite", async () => {
  const sb = bancoFalsoDoMcp();
  semearPlano(sb, "p1", { escalas: [{ id: "e1", nome: "Comprar", feita: false }] });
  await comApp(sb, async (usar) => {
    const r = await usar("editar_plano", { id: "p1", destino: "Praia", porque: "sol", data: "20/01/2028", renomear: { e1: "Passagens" },
      novas_escalas: [{ nome: "Mala", data: "19/01/2028", tarefas: [{ titulo: "Protetor" }] }] });
    const p = sb.tabelas.planos.get("p1").dados;
    assert.deepEqual([p.destino, p.porque, p.data, p.escalas.map((e) => [e.nome, e.data])], ["Praia", "sol", "2028-01-20", [["Passagens", undefined], ["Mala", "2028-01-19"]]]);
    assert.deepEqual([porTitulo(sb, "Protetor")[0].plano, porTitulo(sb, "Protetor")[0].escala], ["p1", p.escalas[1].id]);
    assert.ok(r.startsWith("Plano mudado.") && r.includes("Praia") && r.includes(p.escalas[1].id) && r.includes("Protetor"), r);
    await semGravar(sb, async () => {
      assert.match(await usar("editar_plano", { id: "p1", novas_escalas: [{ nome: "Z", tarefas: Array.from({ length: 31 }, () => ({ titulo: "t" })) }] }), /^Não deu: acima do limite por pedido/);
      assert.match(await usar("editar_plano", { id: "p1", renomear: { e9: "Z" } }), /^Não deu: não achei a escala "e9"/);
      assert.match(await usar("editar_plano", { id: "p1" }), /^Não deu: .*campo/);
    });
  });
});

test("o banco ficar com uma versao mais nova do plano aparece na resposta", async () => {
  const sb = bancoFalsoDoMcp();
  semearPlano(sb, "p1");
  await comApp(sb, async (usar) => {
    // o celular grava, com hora mais nova, entre a leitura e a gravacao do MCP: o banco fica com a dele
    sb.estado.recusar = (tabela) => { if (tabela === "planos") semearPlano(sb, "p1", { destino: "Do celular", mudado: Date.now() + 60000 }); return null; };
    const r = await usar("editar_plano", { id: "p1", destino: "Do MCP" });
    assert.ok(!r.startsWith("Plano mudado."), r);
    assert.match(r, /outro aparelho/);
    assert.ok(r.includes("Do celular"), r);
  });
});

test("o banco ficar com outra versao da tarefa aparece na resposta", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1");
  await comApp(sb, async (usar) => {
    sb.estado.eco = (tabela, linha) => { sb.estado.eco = null; sb.tabelas.itens.set(linha.id, { ...linha, dados: { ...linha.dados, quando: "2028-01-05T08:00" } }); };
    const r = await usar("editar_tarefa", { id: "t1", lembrete: "06/01/2028 9h" });
    assert.match(r, /outro aparelho/);
    assert.ok(r.includes("quarta, 05/01/2028 às 08:00"), r);
  });
});

test("concluir_escala marca, reabre e avisa o que ficou aberto", async () => {
  const sb = bancoFalsoDoMcp();
  semearPlano(sb, "p1", { escalas: [{ id: "e1", nome: "Comprar", feita: false }, { id: "e2", nome: "Viajar", feita: false }] });
  semear(sb, "t1", { plano: "p1", escala: "e1" });
  await comApp(sb, async (usar) => {
    const r = await usar("concluir_escala", { plano: "p1", escala: "e1" });
    assert.equal(sb.tabelas.planos.get("p1").dados.escalas[0].feita, true);
    assert.match(r, /^Escala concluída\.[\s\S]*1 passo ou tarefa continua aberto/);
    assert.match(await usar("concluir_escala", { plano: "p1", escala: "e1" }), /^Nada mudou/);
    assert.match(await usar("concluir_escala", { plano: "p1", escala: "e1", feita: false }), /^Escala reaberta\./);
    assert.equal(sb.tabelas.planos.get("p1").dados.escalas[0].feita, false);
  });
});

test("por_tarefa_no_plano poe, troca de escala e tira", async () => {
  const sb = bancoFalsoDoMcp();
  semearPlano(sb, "p1", { escalas: [{ id: "e1", nome: "Comprar", feita: false }] });
  semearPlano(sb, "p2", { destino: "Antigo", estado: "pousou" });
  semear(sb, "t1");
  semear(sb, "a1", { lista: "referencia" });
  await comApp(sb, async (usar) => {
    const r = await usar("por_tarefa_no_plano", { id: "t1", plano: "p1", escala: "e1" });
    assert.deepEqual([item(sb, "t1").plano, item(sb, "t1").escala], ["p1", "e1"]);
    assert.ok(r.includes("Viagem") && r.includes("Comprar"), r);
    await usar("por_tarefa_no_plano", { id: "t1", plano: null });
    assert.equal(item(sb, "t1").plano, null);
    await semGravar(sb, async () => {
      assert.match(await usar("por_tarefa_no_plano", { id: "t1", plano: "p1", escala: "nao" }), /^Não deu: não achei a escala "nao"/);
      assert.match(await usar("por_tarefa_no_plano", { id: "t1", plano: "p2" }), /^Não deu: .*já pousou/);
      assert.match(await usar("por_tarefa_no_plano", { id: "a1", plano: "p1" }), /^Não deu: .*Anotações/);
    });
  });
});

/* ---------- com IA ---------- */
test("mudar_estado_ia segue a ordem do app e explica quando nao da", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1");
  const estado = () => item(sb, "t1").ia?.estado;
  await comApp(sb, async (usar) => {
    const mudar = (args) => usar("mudar_estado_ia", { id: "t1", ...args });
    assert.match(await mudar({ acao: "pronto" }), /^Não deu: .*não está com IA/);
    await mudar({ acao: "marcar", pedido: "Faça um resumo" });
    assert.equal(estado(), "mandar");
    assert.match(await mudar({ acao: "mandei" }), /^Não deu: .*agente/);
    const r = await mudar({ acao: "mandei", agente: "Claude" });
    assert.equal(estado(), "com");
    assert.ok(r.includes("Com o agente") && r.includes("Claude"), r);
    await mudar({ acao: "pronto" });
    assert.match(await mudar({ acao: "ajustes" }), /^Não deu: .*texto/);
    await mudar({ acao: "ajustes", texto: "mais curto" });
    assert.equal(item(sb, "t1").ia.ajustes[0].texto, "mais curto");
    assert.match(await mudar({ acao: "aprovar" }), /^Não deu: .*Para revisar/);
    await mudar({ acao: "pronto" });
    assert.match(await mudar({ acao: "aprovar", texto: "x" }), /^Não deu: .*"texto"/);
    await mudar({ acao: "aprovar" });
    assert.ok(item(sb, "t1").feitoEm && item(sb, "t1").ia.aprovadoEm);
  });
});

/* ---------- ids, limites e falhas ---------- */
test("id desconhecido responde sem quebrar", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1");
  semearPlano(sb, "p1");
  await comApp(sb, (usar) => semGravar(sb, async () => {
    const casos = [["ver_tarefa", { id: "nada" }], ["editar_tarefa", { id: "nada", titulo: "X" }], ["concluir", { id: "nada" }], ["reabrir", { id: "nada" }], ["adiar", { id: "nada", para: "1h" }],
      ["mandar_para_o_lixo", { ids: ["t1", "nada"] }], ["tirar_do_lixo", { id: "nada" }], ["criar_passo", { mae: "nada", titulo: "X" }], ["ordenar_passos", { mae: "nada", ids: ["t1"] }],
      ["ver_plano", { id: "nada" }], ["editar_plano", { id: "nada", destino: "X" }], ["concluir_escala", { plano: "nada", escala: "e1" }], ["concluir_escala", { plano: "p1", escala: "nada" }],
      ["por_tarefa_no_plano", { id: "nada", plano: "p1" }], ["por_tarefa_no_plano", { id: "t1", plano: "nada" }], ["criar_tarefa", { titulo: "X", plano: "nada" }],
      ["criar_tarefa", { titulo: "X", plano: "p1", escala: "nada" }], ["editar_tarefa", { id: "t1", plano: "nada" }], ["mudar_estado_ia", { id: "nada", acao: "marcar" }]];
    for (const [nome, args] of casos) assert.match(await usar(nome, args), /^Não deu: não achei .*"nada"/, `${nome} ${JSON.stringify(args)}`);
  }));
});

test("limite por hora conta o historico", async () => {
  const sb = bancoFalsoDoMcp();
  for (let k = 0; k < 95; k++) semearHistorico(sb, 1000 + k);
  semearHistorico(sb, 3000, { em: new Date(Date.now() - 2 * 3600e3).toISOString() });
  semearHistorico(sb, 3001, { origem: "site" });
  semearHistorico(sb, 3002, { origem: "ia-mcp-arrumacao" });
  await comApp(sb, async (usar) => {
    const plano = { destino: "X", escalas: [{ nome: "A", tarefas: Array.from({ length: 5 }, (_, k) => ({ titulo: `T${k}` })) }] };
    await semGravar(sb, async () => assert.match(await usar("criar_plano", plano), /^Não deu: acima do limite por hora/));
    for (let k = 0; k < 5; k++) assert.match(await usar("criar_tarefa", { titulo: `Nova ${k}` }), /^Tarefa criada\./);
    await semGravar(sb, async () => assert.match(await usar("criar_tarefa", { titulo: "Nova 5" }), /^Não deu: acima do limite por hora/));
    assert.equal(sb.tabelas.itens.size, 5);
  });
});

test("sem conseguir contar a ultima hora, recusa sem gravar", async () => {
  const sb = bancoFalsoDoMcp();
  const de = sb.from;
  sb.from = (nome) => (nome === "historico" ? consultaQueFalha() : de.call(sb, nome));
  await comApp(sb, (usar) => semGravar(sb, async () => assert.match(await usar("criar_tarefa", { titulo: "X" }), /^Não deu: não consegui conferir o limite por hora/)));
});

test("recusa do banco em criar_tarefa responde Nao deu e diz a tarefa", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar) => {
    sb.estado.recusar = { status: 400, message: "valor invalido em https://abcdefghijklmnopqrst.supabase.co/rest" };
    const r = await usar("criar_tarefa", { titulo: "Ligar para Ana" });
    assert.match(r, /^Não deu: .*"Ligar para Ana".*valor invalido/);
    assert.ok(!/https?:|supabase/.test(r), r);
    assert.ok(!r.includes("Tarefa criada"), r);
    assert.equal(sb.tabelas.itens.size, 0);
  });
});

test("recusa de uma parte diz o que foi salvo e o que nao foi", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar) => {
    sb.estado.recusar = (tabela, linha) => (linha.dados?.titulo === "Ruim" ? { status: 400, message: "valor invalido" } : null);
    const r = await usar("criar_plano", { destino: "Praia", escalas: [{ nome: "A", tarefas: [{ titulo: "Boa" }, { titulo: "Ruim" }] }] });
    assert.match(r, /^Não deu: .*"Ruim"/);
    assert.ok(r.includes("O que foi salvo"), r);
    const salvo = r.slice(r.indexOf("O que foi salvo"));
    assert.ok(salvo.includes("Praia") && salvo.includes(porTitulo(sb, "Boa")[0].id) && !salvo.includes('"Ruim"'), r);
  });
});

test("se a leitura de volta falhar, diz que salvou mas nao conseguiu ler", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1");
  await comApp(sb, async (usar) => {
    falharLeituraPorId(sb);
    const r = await usar("editar_tarefa", { id: "t1", titulo: "Novo" });
    assert.match(r, /salv.*não consegui ler de novo/i);
    assert.ok(r.includes("t1") && !r.startsWith("Não deu"), r);
    assert.equal(item(sb, "t1").titulo, "Novo");
  });
});

test("recusa tardia aparece na proxima resposta, de ler ou de mexer, uma vez", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar, app) => {
    // o pedido de antes ja respondeu (nao esperou) e o banco recusou depois
    const recusarSemEsperar = async (titulo) => {
      sb.estado.recusar = { status: 400, message: "valor invalido" };
      app.r(`criarTarefa({ titulo: ${JSON.stringify(titulo)} })`);
      while (app.r("PV.pendentes")) await new Promise((ok) => setImmediate(ok));
      sb.estado.recusar = null;
    };
    await recusarSemEsperar("Pedido velho");
    assert.match(await usar("ver_hoje"), /Atenção: uma mudança de um pedido anterior não foi salva: "Pedido velho" \(valor invalido\)/);
    assert.doesNotMatch(await usar("ver_hoje"), /Atenção/);
    await recusarSemEsperar("Outro velho");
    const r = await usar("criar_tarefa", { titulo: "Nova" });
    assert.match(r, /^Tarefa criada\./);
    assert.match(r, /Atenção: uma mudança de um pedido anterior não foi salva: "Outro velho"/);
    await recusarSemEsperar("Mais um");
    assert.match(await usar("concluir", { id: "nada" }), /^Não deu: [\s\S]*Atenção: .*"Mais um"/);
  });
});

test("banco fora do ar e sessao vencida viram Nao deu, sem quebrar", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar) => {
    sb.estado.foraDoAr = true;
    assert.match(await usar("ver_hoje"), /^Não deu: o banco não respondeu agora/);
    sb.estado.foraDoAr = false;
    sb.estado.sessao = "nula";
    assert.match(await usar("criar_tarefa", { titulo: "X" }), /^Não deu: o MCP precisa entrar de novo/);
  });
});

test("erro interno nunca mostra pilha, caminho nem mensagem do motor", async () => {
  const f = FERRAMENTAS.find((x) => x.nome === "ver_hoje"), escrever = process.stderr.write;
  process.stderr.write = () => true;
  try {
    for (const m of ["Cannot read properties of undefined (reading 'x')", "falhou em C:\\Users\\Ana Maria\\coisa.mjs", "eyJhbGciOi.eyJzdWIiOi.abc recusado"]) {
      const r = await f.executar({ atualizar: async () => { throw new Error(m); }, recusasTardias: () => [] }, {});
      assert.match(r, /^Não deu: /);
      assert.ok(!/Cannot|undefined|C:\\|Users|Maria|eyJ|\n\s+at /.test(r), r);
    }
  } finally { process.stderr.write = escrever; }
});

test("duas chamadas ao mesmo tempo andam uma de cada vez", async () => {
  const sb = bancoFalsoDoMcp();
  for (let k = 0; k < 99; k++) semearHistorico(sb, 1000 + k);
  await comApp(sb, async (usar) => {
    const r = await Promise.all([usar("criar_tarefa", { titulo: "Uma" }), usar("criar_tarefa", { titulo: "Duas" }), usar("ver_hoje")]);
    assert.match(r[0], /^Tarefa criada\./);
    assert.match(r[1], /^Não deu: acima do limite por hora/);
    assert.equal(sb.tabelas.itens.size, 1);
  });
});

test("a conta feita antes de gravar nunca e menor que o que o banco anotou", async () => {
  const sb = bancoFalsoDoMcp(), hoje = daqui(0), velho = Date.now() - 3 * 864e5;
  semearPlano(sb, "p1", { escalas: [{ id: "e1", nome: "A", feita: true }] });
  semear(sb, "k1", { titulo: "Sapo velho", hoje, sapo: true });
  semear(sb, "d1", { titulo: "Depois", lista: "passo", plano: "p1", escala: "e1", depois: true });
  for (const m of ["m1", "m2", "m3"]) { semear(sb, m); for (const f of ["a", "b"]) semear(sb, m + f, { pai: m, ordem: f === "a" ? 0 : 1 }); }
  semear(sb, "g1", { lista: "feito", feitoEm: velho });
  for (const f of ["a", "b"]) semear(sb, "g1" + f, { pai: "g1", lista: "feito", feitoEm: velho, ordem: 0 });
  semear(sb, "i1", { ia: { estado: "revisar", agente: "Claude", link: "", pedido: "x", ajustes: [], desde: 1 } });
  semear(sb, "i1a", { pai: "i1", ordem: 0 });
  await comApp(sb, async (usar, app) => {
    const passos = [["criar_tarefa", { titulo: "A" }], ["criar_tarefa", { titulo: "B", sapo: true }], ["criar_tarefa", { titulo: "C", dia: "hoje", repetir: { tipo: "dia" } }],
      ["editar_tarefa", { id: "k1", sapo: true, repetir: { tipo: "semana", dias: [0, 1, 2, 3, 4, 5, 6] } }], ["editar_tarefa", { id: "k1", nota: "x" }],
      ["concluir", { id: "m1a" }], ["concluir", { id: "m1b" }], ["reabrir", { id: "m1" }], ["concluir", { id: "m2" }], ["reabrir", { id: "m2b" }], ["reabrir", { id: "g1" }],
      ["mandar_para_o_lixo", { ids: ["m3a"] }], ["mandar_para_o_lixo", { ids: ["m3b"] }], ["mandar_para_o_lixo", { ids: ["m1", "m2a"] }], ["tirar_do_lixo", { id: "m1" }], ["tirar_do_lixo", { id: "m3b" }],
      ["adiar", { id: "m1", para: "1h" }], ["criar_passo", { mae: "m1", titulo: "novo" }], ["concluir_escala", { plano: "p1", escala: "e1", feita: false }],
      ["criar_plano", { destino: "X", escalas: [{ nome: "A", tarefas: [{ titulo: "t1", sapo: true }, { titulo: "t2", repetir: { tipo: "mes", diaDoMes: 31 } }] }] }],
      ["editar_plano", { id: "p1", destino: "Y", novas_escalas: [{ nome: "N", tarefas: [{ titulo: "t3" }] }] }], ["por_tarefa_no_plano", { id: "m1", plano: "p1" }], ["mudar_estado_ia", { id: "i1", acao: "aprovar" }]];
    for (const [nome, args] of passos) {
      await app.atualizar();
      const { custo } = await DE_MEXER.find((f) => f.nome === nome).preparar(app, args);
      const da = () => sb.historico.filter((h) => h.origem === "ia-mcp"), antes = da().length;
      const r = await usar(nome, args), novas = da().slice(antes);
      assert.ok(!/^(Não deu|Nada mudou)/.test(r), `${nome} ${JSON.stringify(args)}: ${r}`);
      assert.ok(novas.length > 0 && custo.mudancas >= novas.length, `${nome} ${JSON.stringify(args)}: contou ${custo.mudancas}, o banco anotou ${novas.length}`);
      assert.ok(custo.lixo >= novas.filter((h) => h.campos.lista?.[1] === "lixo").length, `${nome}: lixo`);
    }
  });
});

test("sem confirmacao do banco a tempo, manda conferir e nao repetir, com os ids", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar, app) => {
    const esperar = app.esperarGravar;
    app.esperarGravar = () => esperar(20);
    sb.estado.gravacoes.fechar();
    const r = await usar("criar_tarefa", { titulo: "Demorada" });
    sb.estado.gravacoes.abrir();
    assert.match(r, /^Não deu: a mudança ainda não foi confirmada pelo banco; não repita/);
    assert.ok(r.includes(porTitulo(sb, "Demorada")[0].id), r);
    assert.ok(!r.includes("Tarefa criada"), r);
  });
});

test("um erro no meio da operacao diz o que chegou a ser salvo", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar, app) => {
    app.r('(() => { const f = criarTarefa; let n = 0; criarTarefa = c => { if (++n === 2) throw new Error("a segunda falhou"); return f(c); }; })()');
    const r = await usar("criar_plano", { destino: "Praia", escalas: [{ nome: "A", tarefas: [{ titulo: "Uma" }, { titulo: "Duas" }] }] });
    assert.match(r, /^Não deu: a segunda falhou\nO que foi salvo:\n- Plano "Praia"[\s\S]*"Uma"/);
    assert.ok(!r.includes('"Duas"'), r);
  });
});

test("titulo que parece erro do motor nao vira erro interno", async () => {
  const sb = bancoFalsoDoMcp();
  await comApp(sb, async (usar) => {
    assert.match(await usar("ver_tarefa", { id: "undefined" }), /^Não deu: não achei a tarefa "undefined"/);
    sb.estado.recusar = { status: 400, message: "valor invalido" };
    assert.match(await usar("criar_tarefa", { titulo: "This is not a function" }), /^Não deu: .*"This is not a function" \(valor invalido\)/);
  });
});

test("reabrir a guardada em Concluidos traz os passos dela, e a que esta num plano continua nele", async () => {
  const sb = bancoFalsoDoMcp(), velho = Date.now() - 3 * 864e5;
  semearPlano(sb, "p1");
  semear(sb, "g1", { lista: "feito", feitoEm: velho, plano: "p1" });
  semear(sb, "g1a", { titulo: "Passo", pai: "g1", ordem: 0, lista: "feito", feitoEm: velho });
  await comApp(sb, async (usar) => {
    const r = await usar("reabrir", { id: "g1" });
    assert.match(r, /^Tarefa reaberta\./);
    assert.deepEqual([item(sb, "g1").feitoEm, item(sb, "g1").lista, item(sb, "g1").plano, item(sb, "g1a").feitoEm, item(sb, "g1a").lista], [null, "proximas", "p1", null, "proximas"]);
    assert.ok(r.includes("id g1a"), r);
  });
});

/* ---------- ler ---------- */
test("ver_hoje lista o passo da vez no lugar da mae", async () => {
  const sb = bancoFalsoDoMcp(), hoje = daqui(0);
  semear(sb, "m1", { titulo: "Arrumar a casa", hoje });
  semear(sb, "f1", { titulo: "Varrer", pai: "m1", ordem: 0 });
  semear(sb, "f2", { titulo: "Lavar", pai: "m1", ordem: 1 });
  semear(sb, "v1", { titulo: "Pagar conta", prazo: "2020-01-02" });
  semear(sb, "s1", { titulo: "Sapo", hoje, sapo: true });
  semear(sb, "d1", { titulo: "Feita", hoje, feitoEm: Date.now() });
  semear(sb, "x1", { titulo: "Fora de hoje" });
  await comApp(sb, async (usar, app) => {
    const r = await usar("ver_hoje");
    const linhas = r.split("\n").filter((l) => l.startsWith("- "));
    assert.deepEqual(linhas.map((l) => / id (\w+)/.exec(l)[1]), app.r("paraHoje().map(i => i.id)"));
    assert.ok(linhas.some((l) => l.startsWith('- "Varrer"') && l.includes('passo de "Arrumar a casa"') && l.includes("id m1")), r);
    assert.ok(!linhas.some((l) => l.startsWith('- "Arrumar a casa"') || l.includes("Lavar") || l.includes("Fora de hoje")), r);
    assert.ok(r.indexOf("Vence hoje ou já venceu") < r.indexOf("Pagar conta") && r.indexOf("Pagar conta") < r.indexOf("Para hoje:"), r);
    assert.ok(r.indexOf("Já feitas hoje") < r.indexOf('"Feita"') && r.includes("quinta, 02/01/2020") && r.includes("sapo"), r);
    assert.ok(r.includes(extenso("hoje")), r);
  });
});

test("ver_hoje vazio diz que nao ha nada", async () => {
  await comApp(bancoFalsoDoMcp(), async (usar) => assert.match(await usar("ver_hoje"), /nada/i));
});

test("ver_agenda mostra lembretes, dias e prazos do periodo, por dia", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1", { titulo: "Dentista", quando: "2028-01-05T15:00", minutos: 60 });
  semear(sb, "t2", { titulo: "Relatório", prazo: "2028-01-06" });
  semear(sb, "t3", { titulo: "Longe", dia: "2028-02-20" });
  await comApp(sb, async (usar) => {
    const r = await usar("ver_agenda", { de: "04/01/2028", ate: "07/01/2028" });
    assert.ok(r.includes("quarta, 05/01/2028") && /15:00.*16:00.*Dentista.*id t1/.test(r) && /prazo.*Relatório.*id t2/.test(r) && !r.includes("Longe"), r);
    assert.match(await usar("ver_agenda", { de: "07/01/2028", ate: "04/01/2028" }), /^Não deu: /);
    assert.match(await usar("ver_agenda", { de: "07/01/2028" }), /^Não deu: .*"ate"/);
  });
});

test("ver_tarefa mostra tudo, conta as fotos sem mostrar e corta a nota longa", async () => {
  const sb = bancoFalsoDoMcp();
  semearPlano(sb, "p1", { escalas: [{ id: "e1", nome: "Comprar", feita: false }] });
  semear(sb, "m1", { titulo: "Arrumar", nota: "linha 1\nlinha 2", plano: "p1", escala: "e1", fotos: ["u1/segredo.jpg", "u1/b.jpg"], quando: "2028-01-05T15:00",
    contexto: "pc", contextos: ["pc"], minutos: 30, quem: "Ana", importante: true });
  semear(sb, "f1", { titulo: "Varrer", pai: "m1", ordem: 0, feitoEm: Date.now() });
  semear(sb, "f2", { titulo: "Lavar", pai: "m1", ordem: 1 });
  semear(sb, "g1", { titulo: "Longa", nota: "a".repeat(2500) });
  semear(sb, "l1", { titulo: "Jogada fora", lista: "lixo" });
  await comApp(sb, async (usar) => {
    const r = await usar("ver_tarefa", { id: "m1" });
    for (const t of ["Arrumar", "id m1", "linha 1\nlinha 2", "Viagem", "id p1", "Comprar", "id e1", "quarta, 05/01/2028 às 15:00", "No PC", "30 min", "Ana", "importante",
      "Varrer", "id f1", "Lavar", "id f2", "Fotos: 2"]) assert.ok(r.includes(t), `falta ${t} em ${r}`);
    assert.ok(!r.includes("segredo"), r);
    const longa = await usar("ver_tarefa", { id: "g1" });
    assert.ok(longa.includes("a".repeat(2000)) && !longa.includes("a".repeat(2001)) && /cortad/.test(longa), longa.slice(-200));
    assert.match(await usar("ver_tarefa", { id: "l1" }), /Lixo/);
  });
});

test("listar: cada lista, o lixo pelo arquivo, e corta em 60 linhas", async () => {
  const sb = bancoFalsoDoMcp();
  for (let k = 0; k < 65; k++) semear(sb, `e${k}`, { titulo: `Entrada ${k}`, lista: "entrada", criado: k + 1 });
  semear(sb, "u1", { titulo: "Um dia", lista: "umdia", nota: "nao aparece aqui" });
  semear(sb, "l1", { titulo: "No lixo", lista: "lixo" });
  semear(sb, "c1", { titulo: "Feita antiga", lista: "feito", feitoEm: 5 });
  await comApp(sb, async (usar) => {
    const r = await usar("listar", { lista: "entrada" });
    assert.equal(r.split("\n").filter((l) => l.startsWith("- ")).length, 60);
    assert.match(r, /65/);
    assert.match(r, /… e mais 5$/);
    const um = await usar("listar", { lista: "umdia" });
    assert.ok(um.includes("id u1") && !um.includes("nao aparece"), um);
    const lixo = await usar("listar", { lista: "lixo" });
    assert.ok(lixo.includes("id l1") && !lixo.includes("c1"), lixo);
    semear(sb, "l1", { titulo: "No lixo" });  // outro aparelho tirou do lixo
    assert.ok(!(await usar("listar", { lista: "lixo" })).includes("id l1"));
    assert.match(await usar("listar", { lista: "feito" }), /^Não deu: .*lista/);
    assert.match(await usar("ver_tarefa", { id: "c1" }), /Feita antiga/);
    sb.tabelas.itens.delete("c1");  // o dono apagou de vez, no app
    assert.match(await usar("ver_tarefa", { id: "c1" }), /^Não deu: não achei/);
  });
});

test("buscar acha sem acento, em planos e no lixo", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1", { titulo: "Reunião com Ana" });
  semear(sb, "t2", { titulo: "Outra", nota: "levar para a reuniao de sexta" });
  semear(sb, "l1", { titulo: "Reuniao velha", lista: "lixo" });
  semearPlano(sb, "p1", { destino: "Reuniões do ano" });
  await comApp(sb, async (usar) => {
    const r = await usar("buscar", { termo: "REUNIAO" });
    for (const id of ["t1", "t2", "l1"]) assert.ok(r.includes(`id ${id}`), r);
    assert.match(await usar("buscar", { termo: "reuniões" }), /Planos[\s\S]*Reuniões do ano.*id p1/);
    assert.match(await usar("buscar", { termo: "nadinha" }), /Nada encontrado/);
    assert.match(await usar("buscar", { termo: " " }), /^Não deu: /);
  });
});

test("ver_planos e ver_plano mostram progresso, escalas e tarefas", async () => {
  const sb = bancoFalsoDoMcp();
  semearPlano(sb, "p1", { destino: "Viagem", porque: "descansar", data: "2028-01-20", escalas: [{ id: "e1", nome: "Comprar", feita: true }, { id: "e2", nome: "Viajar", feita: false }] });
  semearPlano(sb, "p2", { destino: "Antigo", estado: "pousou" });
  semear(sb, "t1", { titulo: "Passagem", plano: "p1", escala: "e1", feitoEm: Date.now() });
  semear(sb, "t2", { titulo: "Mala", plano: "p1", escala: "e2" });
  semear(sb, "t3", { titulo: "Solta", plano: "p1" });
  await comApp(sb, async (usar) => {
    const todos = await usar("ver_planos");
    assert.ok(/"Viagem".*id p1.*em voo, 33% do caminho/.test(todos) && /"Antigo".*id p2.*pousou/.test(todos), todos);
    const r = await usar("ver_plano", { id: "p1" });
    for (const t of ["descansar", "quinta, 20/01/2028", "33%", "id e1", "id e2", "id t1", "id t2", "id t3"]) assert.ok(r.includes(t), `falta ${t} em ${r}`);
    assert.ok(r.lastIndexOf("Viajar") < r.indexOf("Mala") && r.indexOf("Mala") < r.indexOf("Sem escala") && r.indexOf("Sem escala") < r.indexOf("Solta"), r);
  });
});

test("ver_com_ia mostra as tres filas", async () => {
  const sb = bancoFalsoDoMcp();
  const ia = (estado, mais) => ({ estado, agente: "", link: "", pedido: "Resumir", ajustes: [], desde: Date.now(), ...mais });
  semear(sb, "t1", { titulo: "Mandar esta", ia: ia("mandar") });
  semear(sb, "t2", { titulo: "Esta com ela", lista: "aguardando", ia: ia("com", { agente: "Claude", ajustes: [{ em: 1, texto: "mais curto" }] }) });
  semear(sb, "t3", { titulo: "Revisar esta", ia: ia("revisar", { agente: "Claude" }) });
  await comApp(sb, async (usar) => {
    const r = await usar("ver_com_ia");
    assert.ok(r.indexOf("Para mandar") < r.indexOf("id t1") && r.indexOf("Com o agente") < r.indexOf("id t2") && r.indexOf("Para revisar") < r.indexOf("id t3"), r);
    assert.ok(r.includes("Claude") && r.includes("mais curto") && r.includes("desde hoje"), r);
  });
});

/* ---------- o que a IA mudou ---------- */
test("o_que_a_ia_mudou mostra antes e depois", async () => {
  const sb = bancoFalsoDoMcp();
  semear(sb, "t1", { nota: "velha" });
  await comApp(sb, async (usar) => {
    await usar("editar_tarefa", { id: "t1", titulo: "Ligar para Ana já", nota: "nova", lembrete: "05/01/2028 15h", urgente: true });
    await usar("criar_tarefa", { titulo: "Outra" });
    const r = await usar("o_que_a_ia_mudou");
    const linha = r.split("\n").find((l) => l.includes("id t1")) || "";
    for (const t of ["Ligar para Ana → Ligar para Ana já", '"velha" → "nova"', "→ quarta, 05/01/2028 às 15:00", "urgente: não → sim", extenso("hoje")]) assert.ok(linha.includes(t), `falta ${t} em ${r}`);
    assert.ok(/"Outra".*Criou em Próximas ações/.test(r) && r.indexOf('"Outra"') < r.indexOf("id t1"), "a mais nova vem primeiro");
  });
});

test("o_que_a_ia_mudou nao mostra a arrumacao do dia nem outros aparelhos", async () => {
  const sb = bancoFalsoDoMcp();
  semearHistorico(sb, 1001, { titulo: "Da IA" });
  semearHistorico(sb, 1002, { titulo: "Da arrumacao", origem: "ia-mcp-arrumacao" });
  semearHistorico(sb, 1003, { titulo: "Do site", origem: "site" });
  semearHistorico(sb, 1004, { titulo: "Avanço", tabela: "config", alvo: "gerada.s1", campos: { "gerada.s1": [null, "2028-01-01"] } });
  await comApp(sb, async (usar) => {
    const r = await usar("o_que_a_ia_mudou");
    assert.ok(r.includes("Da IA") && !/arrumacao|Do site|Avanço|gerada/.test(r), r);
  });
});

test("o_que_a_ia_mudou respeita de e ate, e avisa quando passa de 200", async () => {
  const sb = bancoFalsoDoMcp();
  semearHistorico(sb, 1, { titulo: "Antiga", em: new Date(2027, 0, 10, 12).toISOString() });
  semearHistorico(sb, 2, { titulo: "Do dia seguinte", em: new Date(2027, 0, 11, 0, 30).toISOString() });
  semearHistorico(sb, 3, { titulo: "De anteontem", em: new Date(Date.now() - 48 * 3600e3).toISOString() });
  await comApp(sb, async (usar) => {
    const r = await usar("o_que_a_ia_mudou", { de: "10/01/2027", ate: "10/01/2027" });
    assert.ok(r.includes("Antiga") && !r.includes("Do dia seguinte"), r);
    assert.match(await usar("o_que_a_ia_mudou"), /nada/i);
    assert.match(await usar("o_que_a_ia_mudou", { de: "11/01/2027", ate: "10/01/2027" }), /^Não deu: /);
    for (let k = 0; k < 205; k++) semearHistorico(sb, 1000 + k);
    const muitas = await usar("o_que_a_ia_mudou");
    assert.match(muitas, /mais de 200/);
    assert.equal(muitas.split("\n").filter((l) => l.startsWith("- ")).length, 60);
  });
});
