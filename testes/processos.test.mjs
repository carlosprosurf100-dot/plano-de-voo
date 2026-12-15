// Testes das regras dos processos (src/processos.js): so dados, sem tela e sem banco.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
const AGORA = new Date(2026, 11, 11, 12, 0).getTime();  // 11/12/2026, meio-dia
const DIA = 864e5;

/* os arquivos que o processos.js usa (dados, fila e o que a fila pede), na ordem do montar.py */
function mundo({ itens = [], processos = [] } = {}) {
  const ctx = vm.createContext({ console, Date });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "processos.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
  itens.forEach((i, k) => r(`PV.itens.set(${JSON.stringify(i.id)}, novoItem(${JSON.stringify(Object.assign({ titulo: i.id, lista: "proximas", criado: k + 1 }, i))}))`));
  processos.forEach((p, k) => r(`PV.processos.set(${JSON.stringify(p.id)}, procNovo(${JSON.stringify(Object.assign({ titulo: p.id, criado: k + 1, mudado: k + 1 }, p))}))`));
  return r;
}
const J = JSON.stringify;
const dia = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

test("procNovo: o processo vazio, em andamento, com os campos de quem chama por cima", () => {
  const r = mundo();
  const p = r('procNovo({ titulo: "Reclamação da entrega", com: "Transportadora" })');
  assert.deepEqual(Object.keys(p).sort(), ["com", "criado", "estado", "eventos", "id", "mudado", "nota", "prazoResposta", "protocolos", "resolvidoEm", "rota", "sub", "titulo"]);
  assert.deepEqual([p.titulo, p.com, p.estado, p.rota, p.sub, p.prazoResposta, p.nota, p.protocolos, p.eventos, p.resolvidoEm],
    ["Reclamação da entrega", "Transportadora", "andamento", null, null, null, "", [], [], null]);
  assert.ok(typeof p.id === "string" && p.id.length > 4);
  assert.ok(p.criado > 0 && p.mudado === p.criado);
  assert.deepEqual(r('[procNovo({}).titulo, procNovo({}).com]'), ["", ""]);
  assert.notEqual(r("procNovo({}).id"), r("procNovo({}).id"));
});

test("procDoItem: item com 2 fotos e 1 anexo PDF vira 1 evento com 3 anexos; o item vai para a origem, ligado ao processo", () => {
  const r = mundo({ itens: [{ id: "a", titulo: "Print da conversa com o SAC", nota: "Disseram 5 dias úteis", lista: "entrada", criado: AGORA - DIA,
    fotos: ["dono/f1.png", "dono/f2.jpg"], anexos: [{ caminho: "dono/c.pdf", tipo: "application/pdf", nome: "contrato.pdf" }] }], processos: [{ id: "pr" }] });
  const ev = r('var it = copia(PV.itens.get("a")), p = copia(PV.processos.get("pr")); procDoItem(it, p, ' + AGORA + ")");
  const p = r("p"), it = r("it");
  assert.equal(p.eventos.length, 1);
  assert.deepEqual(p.eventos[0], ev);
  assert.equal(ev.texto, "Print da conversa com o SAC\n\nDisseram 5 dias úteis");
  assert.equal(ev.t, AGORA - DIA, "o acontecimento fica com a data em que o item foi anotado");
  assert.deepEqual(ev.anexos, [{ caminho: "dono/f1.png", tipo: "image/*", nome: "foto" }, { caminho: "dono/f2.jpg", tipo: "image/*", nome: "foto" },
    { caminho: "dono/c.pdf", tipo: "application/pdf", nome: "contrato.pdf" }]);
  assert.deepEqual([it.lista, it.processo, it.antes], ["origem", "pr", { lista: "entrada", plano: null, escala: null }]);
  assert.deepEqual(it.fotos, ["dono/f1.png", "dono/f2.jpg"], "o item guarda as fotos dele (volta com elas)");
});

test("procDoItem: item sem texto e sem anexo nao cria acontecimento vazio, mas vai para o processo", () => {
  const r = mundo({ itens: [{ id: "a", titulo: "  ", lista: "proximas", plano: "pl", escala: "e1" }], processos: [{ id: "pr" }] });
  assert.equal(r('var it = copia(PV.itens.get("a")), p = copia(PV.processos.get("pr")); procDoItem(it, p)'), null);
  assert.deepEqual([r("p.eventos.length"), r("it.lista"), r("it.processo"), r("it.antes")], [0, "origem", "pr", { lista: "proximas", plano: "pl", escala: "e1" }]);
});

test("procNovaAcao: esperar cria em Aguardando com quem = com quem e o processo passa a esperar; sem esperar vai para Proximas", () => {
  const r = mundo({ processos: [{ id: "pr", com: "Banco X", rota: "saude", sub: "ex-sub" }] });
  const it = r('var p = copia(PV.processos.get("pr")); procNovaAcao(p, { titulo: "Cobrar a resposta", esperar: true })');
  assert.deepEqual([it.titulo, it.lista, it.quem, it.processo, it.rota, it.sub], ["Cobrar a resposta", "aguardando", "Banco X", "pr", "saude", "ex-sub"]);
  assert.equal(r("p.estado"), "esperando");
  const outra = r('procNovaAcao(p, { titulo: "Levar o RG" })');
  assert.deepEqual([outra.lista, outra.quem, outra.processo], ["proximas", "", "pr"]);
  assert.equal(r("p.estado"), "esperando", "sem esperar, o estado nao volta sozinho");
  r('var q = copia(PV.processos.get("pr")); q.estado = "resolvido"; procNovaAcao(q, { titulo: "x", esperar: true })');
  assert.equal(r("q.estado"), "resolvido", "so o processo em andamento passa a esperar");
});

test("procPrazo: ontem vencido; hoje e ate 2 dias perto; depois disso nada; resolvido ou arquivado nao cobra", () => {
  const r = mundo({ processos: [{ id: "pr" }] });
  const prazo = (dias, estado = "andamento") => r(`procPrazo(Object.assign(copia(PV.processos.get("pr")), { prazoResposta: ${J(dia(AGORA + dias * DIA))}, estado: ${J(estado)} }), ${AGORA})`);
  assert.equal(prazo(-1), "vencido");
  assert.equal(prazo(-10), "vencido");
  assert.equal(prazo(0), "perto");
  assert.equal(prazo(2), "perto");
  assert.equal(prazo(3), "");
  assert.equal(prazo(-1, "esperando"), "vencido");
  assert.equal(prazo(-1, "resolvido"), "");
  assert.equal(prazo(-1, "arquivado"), "");
  assert.equal(r(`procPrazo(PV.processos.get("pr"), ${AGORA})`), "", "sem prazo de resposta");
});

test("procResolver grava resolvidoEm e estado resolvido; procArquivar e procReabrir", () => {
  const r = mundo({ processos: [{ id: "pr" }] });
  r(`var p = copia(PV.processos.get("pr")); procResolver(p, ${AGORA})`);
  assert.deepEqual([r("p.estado"), r("p.resolvidoEm")], ["resolvido", AGORA]);
  r("procArquivar(p)");
  assert.deepEqual([r("p.estado"), r("p.resolvidoEm")], ["arquivado", AGORA]);
  r("procReabrir(p)");
  assert.deepEqual([r("p.estado"), r("p.resolvidoEm")], ["andamento", null]);
  assert.deepEqual([r("procAberto(p)"), r('procAberto({ estado: "esperando" })'), r('procAberto({ estado: "resolvido" })'), r('procAberto({ estado: "arquivado" })')], [true, true, false, false]);
});

test("procPorEstado: os quatro grupos, cada um do mudado mais novo para o mais velho; estado estranho vale como andamento", () => {
  const r = mundo({ processos: [{ id: "a", mudado: 10 }, { id: "b", mudado: 30, estado: "esperando" }, { id: "c", mudado: 20 }, { id: "d", estado: "resolvido", mudado: 5 },
    { id: "e", estado: "arquivado", mudado: 7 }, { id: "f", estado: "???", mudado: 15 }] });
  const g = r("procPorEstado()");
  const ids = l => l.map(p => p.id);
  assert.deepEqual([ids(g.andamento), ids(g.esperando), ids(g.resolvido), ids(g.arquivado)], [["c", "f", "a"], ["b"], ["d"], ["e"]]);
});

test("procProximaAcao: a primeira acao aberta ligada ao processo, pelos pontos (o sapo antes); feita, lixo, origem e Um dia nao contam", () => {
  const r = mundo({ processos: [{ id: "pr" }, { id: "outro" }], itens: [
    { id: "comum", processo: "pr", criado: 1 }, { id: "grande", processo: "pr", milhas: 500, criado: 2 }, { id: "feita", processo: "pr", milhas: 500, feitoEm: 9 },
    { id: "lixo", processo: "pr", lista: "lixo", milhas: 500 }, { id: "origem", processo: "pr", lista: "origem", milhas: 500 }, { id: "umdia", processo: "pr", lista: "umdia", milhas: 500 },
    { id: "alheia", processo: "outro", sapo: true }] });
  assert.equal(r(`procProximaAcao(PV.processos.get("pr"), ${AGORA}).id`), "grande");
  assert.deepEqual(r(`procAcoesAbertas(PV.processos.get("pr"), ${AGORA}).map(i => i.id)`), ["grande", "comum"]);
  r('PV.itens.get("comum").sapo = true');
  assert.equal(r(`procProximaAcao(PV.processos.get("pr"), ${AGORA}).id`), "comum");
  assert.equal(r(`procProximaAcao(PV.processos.get("outro"), ${AGORA}).id`), "alheia");
  r('PV.itens.get("alheia").feitoEm = 5');
  assert.equal(r(`procProximaAcao(PV.processos.get("outro"), ${AGORA})`), null);
});

test("procUltimoEvento: o de data mais nova (empate: o anotado depois); sem eventos, null", () => {
  const r = mundo({ processos: [{ id: "pr" }] });
  assert.equal(r('procUltimoEvento(PV.processos.get("pr"))'), null);
  r('var p = PV.processos.get("pr"); p.eventos = [{ id: "a", t: 300, texto: "a", anexos: [] }, { id: "b", t: 100, texto: "b", anexos: [] }, { id: "c", t: 300, texto: "c", anexos: [] }]');
  assert.equal(r("procUltimoEvento(p).id"), "c");
});

test("procAdicionarEvento e procAdicionarProtocolo: texto aparado, anexos limpos; vazio nao entra", () => {
  const r = mundo({ processos: [{ id: "pr" }] });
  r('var p = copia(PV.processos.get("pr"))');
  const ev = r(`procAdicionarEvento(p, { texto: "  Liguei, protocolo novo  ", anexos: [{ caminho: "d/a.webm", tipo: "audio/webm", nome: "Gravação" }, null, { tipo: "x" }], t: ${AGORA} })`);
  assert.deepEqual([ev.texto, ev.t, ev.anexos], ["Liguei, protocolo novo", AGORA, [{ caminho: "d/a.webm", tipo: "audio/webm", nome: "Gravação" }]]);
  assert.ok(ev.id);
  assert.equal(r('procAdicionarEvento(p, { texto: "  ", anexos: [] })'), null);
  const so = r('procAdicionarEvento(p, { anexos: [{ caminho: "d/b.pdf" }] })');
  assert.deepEqual([so.texto, so.anexos], ["", [{ caminho: "d/b.pdf", tipo: "application/octet-stream", nome: "b.pdf" }]]);
  assert.ok(so.t > 0, "sem t, agora");
  assert.equal(r("p.eventos.length"), 2);
  const pr = r(`procAdicionarProtocolo(p, { codigo: " 2026-123 ", descricao: " SAC " }, ${AGORA})`);
  assert.deepEqual([pr.codigo, pr.descricao, pr.em], ["2026-123", "SAC", AGORA]);
  assert.equal(r('procAdicionarProtocolo(p, { codigo: "  " })'), null);
  assert.equal(r("p.protocolos.length"), 1);
});

test("o item guardado num processo vivo nao aparece como passo sem plano; com o processo apagado, aparece", () => {
  const r = mundo({ processos: [{ id: "pr" }], itens: [{ id: "a", lista: "origem", processo: "pr" }, { id: "b", lista: "origem", plano: "sumiu" }] });
  assert.deepEqual(r("itensSemPlano().map(i => i.id)"), ["b"]);
  r('PV.processos.delete("pr")');
  assert.deepEqual(r("itensSemPlano().map(i => i.id).sort()"), ["a", "b"]);
});
