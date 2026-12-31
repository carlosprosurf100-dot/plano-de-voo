// Regras do registro (src/registro.js): quem fez, de onde e o que mudou, em portugues. Sem tela e sem banco.
// As telas (o Registro e o Historico da ficha) sao do telas-registro.js e sao testadas la.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const SUBS = [{ id: "exames", nome: "Exames" }];
const CFG = { "rota.saude": { id: "saude", nome: "Saúde", peso: 2, subs: SUBS }, "rota.pessoal": { id: "pessoal", nome: "Pessoal", peso: 2, subs: [] } };
const novo = (extra = {}) => { const t = carregar({ planos: [{ id: "p", destino: "Paris", escalas: [] }] }); t.r(`PV.cfg = ${JSON.stringify(Object.assign({}, CFG, extra))}`); return t; };
const MOBILE = "Mozilla/5.0 (Linux; Android 14) Mobile";
const DESK = "Mozilla/5.0 (Windows NT 10.0)";
const AGORA = new Date(2026, 11, 5, 12, 0).getTime(); // relogio fixo: as frases de data nao dependem do ano de hoje
const um = (t, linha, op) => t.r(`frasesDaLinha(${JSON.stringify(linha)}, ${JSON.stringify(Object.assign({ agoraMs: AGORA }, op || {}))})`);
const item = (campos, acao = "mudou", extra = {}) => Object.assign({ id: 1, tabela: "itens", alvo: "x", acao, campos }, extra);

test("rotulos de origem", () => {
  const t = novo(); const r = o => t.r(`rotuloDaOrigem(${JSON.stringify(o)})`);
  assert.equal(r({ origem: "app", agente: DESK }), "Celular · app");
  assert.equal(r({ origem: "site", agente: MOBILE }), "Celular · site");
  assert.equal(r({ origem: "site", agente: DESK }), "PC · site");
  assert.equal(r({ origem: "celular-captura" }), "Celular · Caixa de entrada (ícone ou Compartilhar)");
  assert.equal(r({ origem: "celular-aviso" }), "Celular · botão do aviso");
  assert.equal(r({ origem: null, agente: "Python-urllib/3.12" }), "PC · Ditado");
  assert.equal(r({ origem: null, agente: "Dalvik/2.1.0" }), "Celular · app 1.6 (fora da tela)");
  assert.equal(r({ origem: null, agente: MOBILE }), "Celular · versão antiga (app 1.6 ou site sem recarregar)");
  assert.equal(r({ origem: null, agente: DESK }), "PC · site (versão antiga, sem recarregar)");
  assert.equal(r({ origem: null, agente: null }), "Manutenção (direto no banco)");
  assert.equal(r({ origem: "zzz", agente: null }), "Outro programa");
  assert.equal(r({ origem: "ia-mcp", agente: "node" }), "IA · Claude");
  assert.equal(r({ origem: "ia-mcp-arrumacao", agente: "node" }), "IA · arrumação do dia");
  assert.equal(r({ origem: "app", via: "aviso:feito" }), "Celular · app · pelo aviso (Feito)");
  assert.equal(r({ origem: "site", agente: DESK, via: "aviso:adiado" }), "PC · site · pelo aviso (Adiar)");
});

test("o que o atalho do iPhone guardou nao aparece como Manutencao", () => {
  const t = novo(); const L = o => t.r(`rotuloDaLinha(${JSON.stringify(o)})`);
  /* como anotar_historico grava a criacao: campos = { chave: [null, valor] }, sem origem nem agente do pedido */
  const criou = item({ lista: [null, "entrada"], origem: [null, "atalho"] }, "criou", { origem: null, agente: null });
  assert.equal(L(criou), "iPhone · atalho");
  assert.equal(t.r(`tipoDoRotulo("iPhone · atalho")`), "", "nao entra na numeracao de PC e Celular");
  assert.equal(L(item({ lista: [null, "entrada"] }, "criou", { origem: null, agente: null })), "Manutenção (direto no banco)");
  /* apagar no banco um item que veio do atalho continua sendo manutencao */
  assert.equal(L(item({ origem: ["atalho", null] }, "apagou", { origem: null, agente: null })), "Manutenção (direto no banco)");
  /* quem gravou disse a origem: ela vale */
  assert.equal(L(Object.assign({}, criou, { origem: "app" })), "Celular · app");
});

test("tipo do rotulo e numeracao dos aparelhos", () => {
  const t = novo();
  assert.equal(t.r(`tipoDoRotulo("PC · site")`), "PC");
  assert.equal(t.r(`tipoDoRotulo("Celular · app")`), "Celular");
  assert.equal(t.r(`tipoDoRotulo("Manutenção (direto no banco)")`), "");
  const linhas = [{ id: 9, origem: "site", agente: DESK, aparelho: "bbbb" }, { id: 3, origem: "site", agente: DESK, aparelho: "aaaa" }, { id: 5, origem: "app", aparelho: "cel1" }];
  const n = t.r(`Object.fromEntries(numerarAparelhos(${JSON.stringify(linhas)}, new Map()))`);
  assert.deepEqual(n, { aaaa: "PC 1", bbbb: "PC 2" });
  const n2 = t.r(`Object.fromEntries(numerarAparelhos(${JSON.stringify(linhas)}, new Map([["bbbb", 1], ["aaaa", 2]])))`);
  assert.deepEqual(n2, { bbbb: "PC 1", aaaa: "PC 2" });
  assert.equal(t.r(`rotuloDaLinha(${JSON.stringify(linhas[0])}, new Map([["bbbb", "PC 2"]]))`), "PC 2 · site");
  assert.equal(t.r(`rotuloDaLinha(${JSON.stringify(linhas[2])}, new Map())`), "Celular · app");
});

test("a IA nao conta como PC nem como Celular, nem com o agente de um deles", () => {
  const t = novo();
  assert.equal(t.r(`tipoDoRotulo("IA · Claude")`), "");
  const linhas = [{ id: 1, origem: "ia-mcp", agente: DESK, aparelho: "ia1" }, { id: 2, origem: "ia-mcp-arrumacao", agente: MOBILE, aparelho: "ia2" }, { id: 3, origem: "site", agente: DESK, aparelho: "aaaa" }];
  assert.deepEqual(t.r(`Object.fromEntries(numerarAparelhos(${JSON.stringify(linhas)}, new Map()))`), {}, "um PC so: ninguem ganha numero");
  assert.equal(t.r(`rotuloDaLinha(${JSON.stringify(linhas[0])}, new Map())`), "IA · Claude");
});

test("frases de itens: criar, apagar e mudar de lista", () => {
  const t = novo();
  const c = lista => um(t, item({ lista: [null, lista] }, "criou"));
  assert.deepEqual(c("entrada"), ["Criou na Caixa de entrada"]);
  assert.deepEqual([c("proximas"), c("aguardando"), c("umdia"), c("passo"), c("origem"), c("feito"), c("lixo")].flat(),
    ["Criou em Próximas ações", "Criou em Aguardando", "Criou em Um dia, talvez", "Criou como passo de um plano", "Criou guardado num plano", "Criou já concluída", "Criou no Lixo"]);
  assert.deepEqual(um(t, item({ lista: [null, "referencia"], rota: [null, "saude"], sub: [null, "exames"] }, "criou")), ["Criou como anotação em Saúde › Exames"]);
  assert.deepEqual(um(t, item({ lista: ["proximas", null] }, "apagou")), ["Apagou de vez"]);
  const l = (a, b, o) => um(t, item({ lista: [a, b] }), o);
  assert.deepEqual(l("proximas", "referencia", {}), ["Virou anotação"]);
  assert.deepEqual(um(t, item({ lista: ["proximas", "referencia"], rota: [null, "saude"] })), ["Virou anotação em Saúde"]);
  assert.deepEqual(um(t, item({ lista: ["proximas", "referencia"] }), { atual: { rota: "saude", sub: "exames" } }), ["Virou anotação em Saúde › Exames"]);
  assert.deepEqual(l("referencia", "proximas"), ["Virou tarefa em Próximas ações"]);
  assert.deepEqual(l("passo", "proximas"), ["Virou tarefa"]);
  assert.deepEqual(l("proximas", "lixo"), ["Foi para o lixo"]);
  assert.deepEqual(l("lixo", "aguardando"), ["Saiu do lixo para Aguardando"]);
  assert.deepEqual(l("proximas", "feito"), ["Foi para Concluídos"]);
  assert.deepEqual(l("proximas", "umdia"), ["Foi para Um dia, talvez"]);
  assert.deepEqual(l("entrada", "proximas"), ["Foi para Próximas ações"]);
  // apagar um plano manda cada passo para o lixo: e lixo, nao "Virou tarefa"
  assert.deepEqual(l("passo", "lixo"), ["Foi para o lixo"]);
  assert.deepEqual(l("passo", "feito"), ["Foi para Concluídos"]);
  assert.deepEqual(l("lixo", "feito"), ["Saiu do lixo para Concluídos"]);
});

test("rota e subcategoria: a velha se le na rota velha; apagada nao mostra o id", () => {
  const t = novo({ "rota.pessoal": { id: "pessoal", nome: "Pessoal", peso: 2, subs: [{ id: "cartas", nome: "Cartas" }] } });
  const f = (campos, op) => um(t, item(campos), op);
  // mudou de rota e ficou sem subcategoria: "Mudou a rota" ja diz tudo
  assert.deepEqual(f({ rota: ["saude", "trabalho"], sub: ["exames", null] }), ["Mudou a rota: Saúde → Trabalho"]);
  assert.deepEqual(f({ rota: ["saude", "trabalho"], sub: ["lq3k9xz2", null] }), ["Mudou a rota: Saúde → Trabalho"]);
  assert.deepEqual(f({ rota: ["saude", "pessoal"], sub: ["exames", "cartas"] }), ["Mudou a rota: Saúde → Pessoal", "Mudou a subcategoria: Exames → Cartas"]);
  assert.deepEqual(f({ rota: ["pessoal", "saude"], sub: [null, "exames"] }), ["Mudou a rota: Pessoal → Saúde", "Mudou a subcategoria: — → Exames"]);
  // a rota foi para "sem rota": a subcategoria nova nao se le na rota de hoje do item
  assert.deepEqual(f({ rota: ["saude", null], sub: ["exames", null] }, { atual: { rota: "pessoal" } }), ["Mudou a rota: Saúde → Sem rota"]);
  // apagadas: nunca o id
  assert.deepEqual(f({ sub: ["sumiu", "exames"] }, { atual: { rota: "saude" } }), ["Mudou a subcategoria: uma subcategoria apagada → Exames"]);
  assert.deepEqual(f({ rota: ["zz9", "saude"] }), ["Mudou a rota: uma rota apagada → Saúde"]);
  assert.deepEqual(f({ rota: ["zz9", "pessoal"], sub: ["s1", "cartas"] }), ["Mudou a rota: uma rota apagada → Pessoal", "Mudou a subcategoria: uma subcategoria apagada → Cartas"]);
  t.r(`PV.cfg["rota.trabalho"] = null`);
  assert.deepEqual(f({ rota: ["trabalho", "saude"] }), ["Mudou a rota: uma rota apagada → Saúde"]);
  assert.deepEqual(um(t, { tabela: "planos", alvo: "p", acao: "mudou", campos: { rota: ["trabalho", "saude"] } }), ["Mudou a rota: uma rota apagada → Saúde"]);
});

test("frases de itens: campos", () => {
  const t = novo(); const f = campos => um(t, item(campos));
  assert.deepEqual(f({ titulo: ["a", "b"] }), ["Mudou o título: a → b"]);
  assert.deepEqual(f({ titulo: ["a".repeat(80), "b"] }), ["Mudou o título: " + "a".repeat(60) + " → b"]);
  assert.deepEqual(f({ nota: ["a", "b"] }), ["Mudou os detalhes"]);
  assert.deepEqual(f({ feitoEm: [null, 5] }), ["Concluiu"]);
  assert.deepEqual(f({ feitoEm: [5, null] }), ["Reabriu"]);
  assert.deepEqual(f({ hoje: [null, "2026-12-05"] }), ["Pôs em Hoje"]);
  assert.deepEqual(f({ hoje: ["2026-12-05", null] }), ["Tirou de Hoje"]);
  assert.deepEqual(f({ hoje: ["", "2026-12-05"] }), ["Pôs em Hoje"]);
  assert.deepEqual(f({ dia: [null, "2026-12-06"] }), ["Marcou o dia 06/12"]);
  assert.deepEqual(f({ dia: ["2026-12-06", null] }), ["Tirou o dia marcado"]);
  assert.deepEqual(f({ dia: ["2026-12-06", "2026-12-07"] }), ["Mudou o dia marcado: 06/12 → 07/12"]);
  assert.deepEqual(f({ quando: [null, "2026-12-06T09:30"] }), ["Pôs lembrete: 06/12 09:30"]);
  assert.deepEqual(f({ quando: ["2026-12-06T09:30", null] }), ["Tirou o lembrete"]);
  assert.deepEqual(f({ quando: ["2026-12-06T09:30", "2026-12-06T10:00"] }), ["Mudou o lembrete: 06/12 09:30 → 06/12 10:00"]);
  assert.deepEqual(f({ prazo: [null, "2026-12-06"] }), ["Pôs prazo: 06/12"]);
  assert.deepEqual(f({ prazo: ["2026-12-06", null] }), ["Tirou o prazo"]);
  assert.deepEqual(f({ prazo: ["2026-12-06", "2026-12-08"] }), ["Mudou o prazo: 06/12 → 08/12"]);
  assert.deepEqual(f({ prazo: [null, "2020-12-06"] }), ["Pôs prazo: 06/12/20"]);
  assert.deepEqual(f({ rota: ["saude", null] }), ["Mudou a rota: Saúde → Sem rota"]);
  assert.deepEqual(um(t, item({ sub: [null, "exames"] }), { atual: { rota: "saude" } }), ["Mudou a subcategoria: — → Exames"]);
  assert.deepEqual(f({ milhas: [null, 500] }), ["Mudou as milhas: — → 500"]);
  assert.deepEqual(f({ fotos: [[], ["a"]] }), ["Pôs 1 foto"]);
  assert.deepEqual(f({ fotos: [[], ["a", "b"]] }), ["Pôs 2 fotos"]);
  assert.deepEqual(f({ fotos: [["a"], []] }), ["Tirou 1 foto"]);
  assert.deepEqual(f({ fotos: [["a", "b", "c"], []] }), ["Tirou 3 fotos"]);
  assert.deepEqual(f({ fotos: [["a"], ["b"]] }), ["Trocou as fotos"]);
  assert.deepEqual(f({ plano: [null, "p"] }), ["Ligou ao plano Paris"]);
  assert.deepEqual(f({ plano: [null, "zz"] }), ["Ligou ao plano um plano"]);
  assert.deepEqual(f({ plano: ["p", null] }), ["Desligou do plano"]);
  assert.deepEqual(f({ plano: ["q", "p"] }), ["Mudou de plano: Paris"]);
  assert.deepEqual([f({ escala: [1, 2] }), f({ subtarefas: [[], [{ t: "a" }]] }), f({ alarme: [1, 2] }), f({ urgente: [false, true] }), f({ importante: [false, true] })].flat(),
    ["Mudou a escala", "Mudou os passos", "Mudou o tipo de aviso", "Mudou a urgência", "Mudou a importância"]);
  assert.deepEqual([f({ bloco: [null, "b"] }), f({ bloco: ["b", null] }), f({ bloco: ["a", "b"] })].flat(), ["Pôs num bloco de hoje", "Tirou do bloco", "Mudou de bloco"]);
  assert.deepEqual([f({ sapo: [false, true] }), f({ sapo: [true, false] })].flat(), ["Virou o sapo do dia", "Deixou de ser o sapo"]);
  assert.deepEqual(f({ contexto: [null, "pc"] }), ["Mudou onde: Qualquer lugar → No PC"]);
  assert.deepEqual(f({ minutos: [null, 30] }), ["Mudou o tempo estimado: — → 30 min"]);
  assert.deepEqual(f({ quem: ["Ana", null] }), ["Mudou de quem espera: Ana → —"]);
  assert.deepEqual(f({ agenda: [null, "x"] }), ["Pôs na Google Agenda"]);
  assert.deepEqual(f({ ordem: [1, 2] }), ["Mudou de posição"]);
  assert.deepEqual(f({ mudado: [1, 2], marcas: [{}, {}], id: [1, 2], criado: [1, 2] }), []);
  assert.deepEqual(f({ zzz: [1, 2], yyy: [1, 2], mudado: [1, 2] }), ["Mudou outros detalhes"]);
  assert.deepEqual(f({ titulo: ["a", "b"], prazo: [null, "2026-12-06"] }), ["Mudou o título: a → b", "Pôs prazo: 06/12"]);
});

test("de vazio para vazio nao e mudanca: null, undefined, '', [] e false sao o mesmo nada", () => {
  const t = novo(); const f = campos => um(t, item(campos));
  assert.deepEqual(f({ fotos: [null, []] }), []);
  assert.deepEqual(f({ sapo: [null, false] }), []);
  assert.deepEqual(f({ nota: [null, ""] }), []);
  assert.deepEqual(f({ quem: ["", null], subtarefas: [[], null], urgente: [false, null] }), []);
  assert.deepEqual(f({ fotos: [null, []], titulo: ["a", "b"] }), ["Mudou o título: a → b"]);
  assert.deepEqual(f({ fotos: [null, ["a"]] }), ["Pôs 1 foto"]);
  assert.deepEqual(f({ sapo: [null, true] }), ["Virou o sapo do dia"]);
  assert.deepEqual(f({ minutos: [null, 0] }), ["Mudou o tempo estimado: — → 0 min"]);  // zero e valor, nao vazio
  const p = campos => um(t, { tabela: "planos", alvo: "p", acao: "mudou", campos, titulo: "Paris" });
  assert.deepEqual(p({ final: [null, false], diario: ["", null] }), []);
  assert.deepEqual(p({ final: [null, true] }), ["Virou destino final"]);
  // uma linha so de ordem continua sendo so de ordem, mesmo com um campo vazio-para-vazio junto
  assert.equal(t.r(`regSoOrdem({ tabela: "itens", acao: "mudou", campos: { ordem: [1, 2], fotos: [null, []] } })`), true);
  // criar e apagar continuam iguais
  assert.deepEqual(um(t, item({ lista: [null, "entrada"], fotos: [null, []] }, "criou")), ["Criou na Caixa de entrada"]);
});

test("as escolhas de frase ficam fixadas", () => {
  const t = novo();
  assert.deepEqual(um(t, item({ lista: ["proximas", "referencia"], rota: [null, "saude"], hoje: ["2026-12-05", null], quando: ["2026-12-06T09:30", null], prazo: ["2026-12-07", null], plano: ["p", null], sapo: [true, false] })),
    ["Virou anotação em Saúde"]);
  assert.deepEqual(um(t, item({ lista: ["proximas", "feito"], feitoEm: [null, 5] })), ["Foi para Concluídos"]);
  assert.deepEqual(um(t, item({ lista: ["feito", "proximas"], feitoEm: [5, null] })), ["Foi para Próximas ações"]);
  assert.deepEqual(um(t, item({ feitoEm: [5, 9], zzz: [1, 2], yyy: [1, 2] })), ["Mudou outros detalhes"]);
});

test("frases de planos, tipos de aviso e configuracoes", () => {
  const t = novo(); const p = (campos, acao = "mudou", extra) => um(t, { tabela: "planos", alvo: "p", acao, campos, titulo: "Paris" }, extra);
  assert.deepEqual(p({ estado: [null, "rascunho"], destino: [null, "Paris"] }, "criou"), ["Começou o rascunho Paris"]);
  assert.deepEqual(p({ estado: [null, "em_voo"], destino: [null, "Paris"] }, "criou"), ["Criou o plano Paris"]);
  assert.deepEqual([p({ estado: ["rascunho", "em_voo"] }), p({ estado: ["em_voo", "pousou"] }), p({ estado: ["pousou", "em_voo"] })].flat(), ["Decolou", "Pousou", "Voltou para o ar"]);
  assert.deepEqual(p({ destino: ["a", "b"] }), ["Mudou o destino: a → b"]);
  assert.deepEqual(p({ data: ["2026-12-06", "2026-12-08"] }), ["Mudou a estimativa: 06/12 → 08/12"]);
  assert.deepEqual(p({ rota: ["saude", "pessoal"] }), ["Mudou a rota: Saúde → Pessoal"]);
  assert.deepEqual([p({ escalas: [[], [{ id: "e1" }]] }), p({ tempestades: [[], [{ id: "t1" }]] }), p({ diario: ["", "x"] }), p({ chega: [1, 2] }), p({ porque: ["a", "b"] })].flat(),
    ["Mudou as escalas", "Mudou as tempestades", "Escreveu no diário", "Mudou onde o plano chega", "Mudou o porquê"]);
  assert.deepEqual([p({ final: [false, true] }), p({ final: [true, false] })].flat(), ["Virou destino final", "Deixou de ser destino final"]);
  assert.deepEqual(p({ destino: ["Paris", null] }, "apagou"), ["Apagou o plano"]);
  const ta = (campos, acao) => um(t, { tabela: "tipos_aviso", alvo: "k", acao, campos, titulo: "Fixo" });
  assert.deepEqual(ta({ nome: [null, "Fixo"] }, "criou"), ["Criou o tipo de aviso Fixo"]);
  assert.deepEqual(ta({ nome: ["a", "b"] }, "mudou"), ["Mudou o tipo de aviso"]);
  assert.deepEqual(ta({ nome: ["a", null] }, "apagou"), ["Apagou o tipo de aviso"]);
  const cf = (alvo, antes, depois) => um(t, { tabela: "config", alvo, acao: antes == null ? "criou" : depois == null ? "apagou" : "mudou", campos: { [alvo]: [antes, depois] } });
  const R = (nome, subs = [], peso = 2) => ({ id: "x", nome, peso, subs });
  assert.deepEqual(cf("rota.x", null, R("Casa")), ["Criou a rota Casa"]);
  assert.deepEqual(cf("rota.x", R("Casa"), null), ["Apagou a rota Casa"]);
  assert.deepEqual(cf("rota.x", R("Casa"), R("Casa", [{ id: "a", nome: "Sala" }])), ["Mudou a rota Casa: nova subcategoria Sala"]);
  assert.deepEqual(cf("rota.x", R("Casa", [{ id: "a", nome: "Sala" }]), R("Casa")), ["Mudou a rota Casa: tirou a subcategoria Sala"]);
  assert.deepEqual(cf("rota.x", R("Casa", [{ id: "a", nome: "Sala" }]), R("Casa", [{ id: "a", nome: "Quarto" }])), ["Mudou a rota Casa: subcategoria Sala → Quarto"]);
  assert.deepEqual(cf("rota.x", R("Casa"), R("Lar")), ["Mudou a rota: Casa → Lar"]);
  assert.deepEqual(cf("rota.x", R("Casa", [], 1), R("Casa", [], 3)), ["Mudou o peso da rota Casa"]);
  assert.deepEqual(cf("rota.x", R("Casa"), Object.assign(R("Casa"), { cor: 1 })), ["Mudou a rota Casa"]);
  const dias = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  dias.forEach((d, k) => assert.deepEqual(cf("grade." + k, [], [1]), ["Mudou a grade de " + d]));
  assert.deepEqual(cf("grade.9", [], [1]), ["Mudou a grade"]);
  assert.deepEqual(cf("revisao", "a", "b"), ["Fez a revisão semanal"]);
  assert.deepEqual([cf("agendaLigada", false, true), cf("agendaLigada", true, false)].flat(), ["Ligou a Agenda", "Desligou a Agenda"]);
  assert.deepEqual([cf("registro.lugar", true, false), cf("registro.lugar", false, true)].flat(), ["Desligou o lugar no registro", "Ligou o lugar no registro"]);
  assert.deepEqual(cf("outra", 1, 2), ["Mudou uma configuração"]);
});

test("agruparOrdem junta so linhas de ordem do mesmo aparelho no mesmo minuto", () => {
  const t = novo();
  const base = new Date(2026, 11, 5, 10, 0, 5).getTime();
  const lin = (id, extra = {}) => Object.assign({ id, tabela: "itens", acao: "mudou", campos: { ordem: [1, 2] }, origem: "site", aparelho: "aaaa", agente: "x", em: new Date(base).toISOString() }, extra);
  const doze = Array.from({ length: 12 }, (_, k) => lin(20 - k));
  const r = t.r(`agruparOrdem(${JSON.stringify(doze)})`);
  assert.equal(r.length, 1); assert.equal(r[0].grupo, true); assert.equal(r[0].n, 12); assert.equal(r[0].linhas.length, 12);
  assert.equal(t.r(`fraseDoGrupo({ grupo: true, n: 12 })`), "Mudou a ordem de 12 tarefas");
  const quebrada = doze.slice(); quebrada[5] = lin(15, { em: new Date(base + 120000).toISOString() });
  const q = t.r(`agruparOrdem(${JSON.stringify(quebrada)})`);
  assert.deepEqual(q.map(x => x.grupo ? x.n : 1), [5, 1, 6]);
  const outro = doze.slice(0, 3); outro[1] = lin(18, { aparelho: "bbbb" });
  assert.deepEqual(t.r(`agruparOrdem(${JSON.stringify(outro)})`).map(x => x.grupo ? x.n : 1), [1, 1, 1]);
  const so = t.r(`agruparOrdem(${JSON.stringify([lin(1)])})`);
  assert.equal(so[0].grupo, undefined); assert.equal(so[0].id, 1);
  const outras = t.r(`agruparOrdem(${JSON.stringify([lin(2, { campos: { ordem: [1, 2], titulo: ["a", "b"] } }), lin(1, { campos: { ordem: [1, 2], titulo: ["a", "b"] } })])})`);
  assert.equal(outras.length, 2);
});

test("hora, dia, lugar e sem internet", () => {
  const t = novo();
  const agora = new Date(2026, 11, 5, 15, 0, 0).getTime();
  const iso = (a, m, d, h = 9, mi = 7) => new Date(a, m, d, h, mi).toISOString();
  assert.equal(t.r(`diaDoRegistro(${JSON.stringify(iso(2026, 11, 5))}, ${agora})`), "Hoje");
  assert.equal(t.r(`diaDoRegistro(${JSON.stringify(iso(2026, 11, 4, 23, 59))}, ${agora})`), "Ontem");
  assert.equal(t.r(`diaDoRegistro(${JSON.stringify(iso(2026, 10, 3))}, ${agora})`), "03/11");
  assert.equal(t.r(`horaCurta(${JSON.stringify(iso(2026, 11, 5))})`), "09:07");
  assert.deepEqual(t.r(`textoDoLugar({ lat: -23.5, lon: -46.6, precisao: 30 })`), { url: "https://www.google.com/maps?q=-23.5,-46.6", texto: "ver no mapa" });
  assert.equal(t.r(`textoDoLugar({ lat: -23.5, lon: -46.6, precisao: 1500 })`).texto, "lugar aproximado");
  assert.equal(t.r(`textoDoLugar(null)`), null);
  assert.equal(t.r(`textoDoLugar({ lat: "a", lon: 1, precisao: 1 })`), null);
  const fe = new Date(2026, 11, 5, 8, 30, 0).getTime();
  assert.equal(t.r(`semInternet({ em: ${JSON.stringify(new Date(fe + 300000).toISOString())}, feito_em: ${fe} })`), "");
  assert.equal(t.r(`semInternet({ em: ${JSON.stringify(new Date(fe + 301000).toISOString())}, feito_em: ${fe} })`), "feita sem internet às 08:30");
  assert.equal(t.r(`semInternet({ em: ${JSON.stringify(new Date(fe).toISOString())}, feito_em: null })`), "");
  assert.equal(t.r(`dataDaFrase("2026-12-06", ${AGORA})`), "06/12");
  assert.equal(t.r(`dataDaFrase("2025-12-06", ${AGORA})`), "06/12/25");
  assert.equal(t.r(`dataDaFrase("2026-12-06")`), t.r(`dataDaFrase("2026-12-06", Date.now())`));
  assert.equal(t.r(`dataDaFrase("2026-12-06T09:30", ${AGORA})`), "06/12 09:30");
});

test("frases dos locais: criou, mudou o nome e apagou", () => {
  const t = novo();
  const cf = (alvo, antes, depois) => um(t, { tabela: "config", alvo, acao: antes == null ? "criou" : depois == null ? "apagou" : "mudou", campos: { [alvo]: [antes, depois] } });
  assert.deepEqual(cf("local.x", null, { nome: "No sítio", ordem: 7 }), ["Criou o local No sítio"]);
  assert.deepEqual(cf("local.rua", { nome: "Na rua", ordem: 4 }, { nome: "Na estrada", ordem: 4 }), ["Mudou o local: Na rua → Na estrada"]);
  assert.deepEqual(cf("local.rua", { nome: "Na rua", ordem: 4 }, null), ["Apagou o local Na rua"]);
  assert.deepEqual(cf("local.rua", { nome: "Na rua", ordem: 4 }, { nome: "Na rua", ordem: 5 }), ["Mudou o local Na rua"]);
});

test("frases das rotinas: criou, mudou e apagou", () => {
  const t = novo();
  const cf = (alvo, antes, depois) => um(t, { tabela: "config", alvo, acao: antes == null ? "criou" : depois == null ? "apagou" : "mudou", campos: { [alvo]: [antes, depois] } });
  const R = (nome, mais = {}) => Object.assign({ nome, de: "2026-12-08", ate: "2027-01-31", dias: { "4": [] } }, mais);
  assert.deepEqual(cf("rotina.x", null, R("Férias")), ["Criou a rotina Férias"]);
  assert.deepEqual(cf("rotina.x", R("Férias"), R("Férias", { ate: "2027-02-10" })), ["Mudou a rotina Férias"]);
  assert.deepEqual(cf("rotina.x", R("Férias"), R("Férias das crianças")), ["Mudou a rotina Férias das crianças"]);
  assert.deepEqual(cf("rotina.x", R("Férias"), null), ["Apagou a rotina Férias"]);
  assert.deepEqual(cf("rotina.x", "lixo", null), ["Apagou a rotina "], "valor estranho nao quebra");
  assert.deepEqual(cf("rota.x", null, { id: "x", nome: "Casa", peso: 2, subs: [] }), ["Criou a rota Casa"], "rota continua rota");
});

test("frases das repeticoes: criou, encerrou, mudou e apagou; o avanco da geracao (gerada.*) nao aparece", () => {
  const t = novo();
  const cf = (alvo, antes, depois) => um(t, { tabela: "config", alvo, acao: antes == null ? "criou" : depois == null ? "apagou" : "mudou", campos: { [alvo]: [antes, depois] } });
  const S = (mais = {}) => Object.assign({ regra: { tipo: "mes", diaDoMes: 10 }, modelo: { titulo: "Pagar boleto", lista: "proximas" }, datas: {}, inicio: "2026-12-10", ate: null, geradaAte: "2026-12-10" }, mais);
  assert.deepEqual(cf("serie.x", null, S()), ["Criou a repetição “Pagar boleto”"]);
  assert.deepEqual(cf("serie.x", S(), S({ ate: "2026-12-09" })), ["Encerrou a repetição “Pagar boleto”"]);
  assert.deepEqual(cf("serie.x", S(), S({ modelo: { titulo: "Pagar a luz" } })), ["Mudou a repetição “Pagar a luz”"]);
  assert.deepEqual(cf("serie.x", S({ ate: "2026-12-09" }), S()), ["Mudou a repetição “Pagar boleto”"], "o Desfazer tira o ate");
  assert.deepEqual(cf("serie.x", S(), null), ["Apagou a repetição “Pagar boleto”"]);
  assert.deepEqual(cf("serie.x", "lixo", null), ["Apagou a repetição"], "valor estranho nao quebra");
  assert.equal(t.r('linhaDoRegistroEscondida({ tabela: "config", alvo: "gerada.x" })'), true);
  assert.equal(t.r('linhaDoRegistroEscondida({ tabela: "config", alvo: "serie.x" })'), false);
  assert.equal(t.r('linhaDoRegistroEscondida({ tabela: "itens", alvo: "gerada.x" })'), false);
});

/* ---------- varios lugares e locais (vindos de lugares.test.mjs e hangar.test.mjs, que sairam na 4.0) ---------- */
test("registro: mudar os lugares gera uma frase so", () => {
  const m = carregar();
  const f = campos => m.r(`regFrasesItem({ acao: "editou", campos: ${JSON.stringify(campos)} }, null, Date.now())`);
  assert.deepEqual(f({ contextos: [["carro"], ["carro", "rua"]] }), ["Mudou onde: No carro → No carro · Na rua"]);
  assert.deepEqual(f({ contexto: ["carro", "rua"], contextos: [["carro"], ["rua"]] }), ["Mudou onde: No carro → Na rua"]);
  assert.deepEqual(f({ contexto: [null, "pc"], contextos: [null, ["pc"]] }), ["Mudou onde: Qualquer lugar → No PC"]);
  assert.deepEqual(f({ contexto: ["carro", null] }), ["Mudou onde: No carro → Qualquer lugar"]);
});

test("registro: local apagado nao mostra id cru e sem local vivo vale Qualquer lugar", () => {
  const m = carregar();
  m.r('PV.cfg = { "local.rua": null }');
  const f = (campos, atual = null) => m.r(`regFrasesItem({ acao: "editou", campos: ${JSON.stringify(campos)} }, ${JSON.stringify(atual)}, Date.now())`);
  assert.deepEqual(f({ contexto: ["rua", "casa"], contextos: [["rua"], ["casa"]] }), ["Mudou onde: Qualquer lugar → Em casa"]);
  assert.deepEqual(f({ contexto: ["rua", "casa"], contextos: [["rua", "carro"], ["casa"]] }), ["Mudou onde: No carro → Em casa"]);
  assert.deepEqual(f({ contexto: ["rua", "casa"] }), ["Mudou onde: Qualquer lugar → Em casa"], "linha antiga so com contexto");
  assert.deepEqual(f({ contexto: ["casa", "rua"] }), ["Mudou onde: Em casa → Qualquer lugar"]);
});

test("registro: cada lado da frase segue a regra do lugaresDe, sem olhar a tarefa de hoje", () => {
  const m = carregar();
  const f = (campos, atual) => m.r(`regFrasesItem({ acao: "editou", campos: ${JSON.stringify(campos)} }, ${JSON.stringify(atual)}, Date.now())`);
  // um app velho trocou o contexto para pc e deixou a lista velha; depois a ficha nova marcou rua
  assert.deepEqual(f({ contextos: [["carro", "rua"], ["pc", "rua"]] }, { contexto: "celular" }), ["Mudou onde: No PC → No PC · Na rua"]);
  assert.deepEqual(f({ contextos: [["carro"], ["carro", "rua"]] }, { contexto: "celular" }), ["Mudou onde: No carro → No carro · Na rua"]);
});

test("frase do registro: primeiro nome novo de um local de fabrica e mudanca, nao criacao", () => {
  const m = carregar();
  const f = (alvo, a, b, acao) => m.r(`regFrasesLocal(${JSON.stringify({ alvo, acao, campos: { [alvo]: [a, b] } })})`);
  assert.deepEqual(f("local.pc", null, { nome: "No computador", ordem: 1 }, "criou"), ["Mudou o local: No PC → No computador"]);
  assert.deepEqual(f("local.zzz", null, { nome: "No sítio", ordem: 7 }, "criou"), ["Criou o local No sítio"]);
});

/* ---------- as listas (Plano de Voo: Listas) ---------- */
const LISTAS_CFG = { "lista.filmes": { nome: "Filmes", ordem: 1, ver: "tick", relembrar: false }, "lista.ideias": { nome: "Ideias", ordem: 2, ver: "tick", relembrar: false } };
const comListas = () => novo(LISTAS_CFG);

test("registro do item: guardar numa lista, virar tarefa, voltar a ser so item, mudar de lista, ticar e o nome falado", () => {
  const t = comListas();
  const f = (campos, op, acao = "mudou") => um(t, item(campos, acao), op);
  assert.deepEqual(f({ lista: [null, "colecao"], colecao: [null, "filmes"] }, {}, "criou"), ["Guardou em Filmes"]);
  assert.deepEqual(f({ lista: [null, "umdia"] }, {}, "criou"), ["Criou em Um dia, talvez"], "Um dia segue como sempre");
  assert.deepEqual(f({ lista: ["colecao", "proximas"] }, { atual: { colecao: "filmes" } }), ["Virou tarefa"]);
  assert.deepEqual(f({ lista: ["colecao", "proximas"], hoje: [null, "2026-12-05"] }, { atual: { colecao: "filmes" } }), ["Virou tarefa", "Pôs em Hoje"]);
  assert.deepEqual(f({ lista: ["umdia", "proximas"], colecao: [null, "umdia"] }), ["Virou tarefa"], "o colecao que se grava junto nao vira frase");
  assert.deepEqual(f({ lista: ["proximas", "colecao"], colecao: [null, "filmes"] }), ["Voltou a ser só item de Filmes"]);
  assert.deepEqual(f({ lista: ["proximas", "colecao"] }, { atual: { colecao: "filmes" } }), ["Voltou a ser só item de Filmes"]);
  assert.deepEqual(f({ colecao: ["filmes", "ideias"] }), ["Mudou de lista: Filmes → Ideias"]);
  assert.deepEqual(f({ lista: ["umdia", "colecao"], colecao: [null, "ideias"] }), ["Mudou de lista: Um dia → Ideias"]);
  assert.deepEqual(f({ feitoEm: [null, 1] }, { atual: { lista: "colecao", colecao: "filmes" } }), ["Ticou em Filmes"]);
  assert.deepEqual(f({ feitoEm: [null, 1], lista: ["umdia", "colecao"], colecao: [null, "umdia"] }), ["Ticou em Um dia"]);
  assert.deepEqual(f({ feitoEm: [null, 1] }, { atual: { lista: "proximas" } }), ["Concluiu"], "tarefa segue concluindo");
  assert.deepEqual(f({ feitoEm: [1, null] }, { atual: { lista: "colecao", colecao: "filmes" } }), ["Tirou o tique em Filmes"]);
  assert.deepEqual(f({ lista: ["lixo", "colecao"], eraItem: [true, null] }, { atual: { colecao: "filmes" } }), ["Saiu do lixo para Filmes"]);
  assert.deepEqual(f({ lista: ["colecao", "lixo"], eraItem: [null, true] }), ["Foi para o lixo"]);
  assert.deepEqual(f({ lista: ["entrada", "colecao"], colecao: [null, "filmes"], porNome: [null, { texto: "lista filmes Interestelar", em: 1 }] }),
    ["Foi direto para Filmes, pelo nome"]);
  assert.deepEqual(f({ lista: ["entrada", "umdia"], porNome: [null, { texto: "lista um dia viajar", em: 1 }] }), ["Foi direto para Um dia, pelo nome"]);
  assert.deepEqual(f({ lista: ["entrada", "colecao"], colecao: [null, "filmes"] }), ["Guardou em Filmes"], "pela triagem");
  assert.deepEqual(f({ lista: ["colecao", "entrada"], titulo: ["Interestelar", "lista filmes Interestelar"], porNome: [{ texto: "x", em: 1 }, { texto: "x", em: 1, voltou: true }], colecao: ["filmes", null] }),
    ["Foi para Caixa de entrada", "Mudou o título: Interestelar → lista filmes Interestelar"], "o porNome nao tem frase");
});

test("registro do item: lista apagada nao mostra id cru; coluna, posicao e lugar na lista tem frase; eraItem e porNome calam", () => {
  const t = comListas();
  const f = campos => um(t, item(campos));
  assert.deepEqual(f({ colecao: ["filmes", "sumiu"] }), ["Mudou de lista: Filmes → uma lista apagada"]);
  assert.deepEqual(f({ coluna: [null, "andamento"] }), ["Mudou a coluna"]);
  assert.deepEqual(f({ ordemLista: [1, 2] }), ["Mudou de posição"]);
  assert.deepEqual(f({ dentroDe: [null, "x"] }), ["Mudou de lugar na lista"]);
  assert.deepEqual(f({ coluna: ["a", "b"], ordemLista: [1, 2], dentroDe: ["x", null] }), ["Mudou a coluna", "Mudou de posição", "Mudou de lugar na lista"]);
  assert.deepEqual(f({ eraItem: [null, true] }), []);
  assert.deepEqual(f({ porNome: [null, { texto: "a", em: 1 }] }), []);
  assert.deepEqual(f({ coluna: [null, "b"], eraItem: [null, true] }), ["Mudou a coluna"], "nada de outros detalhes");
  assert.deepEqual(f({ colecao: [null, "umdia"] }), [], "so a marca de Um dia, sem mudar nada");
  assert.ok(!f({ coluna: ["a", "b"], ordemLista: [1, 2], dentroDe: [null, "x"] }).includes("Mudou outros detalhes"));
});

test("registro da lista: criou, mudou o nome, o relembrar, as colunas, o formato e apagou; a lista que sumiu mantem o nome da propria linha", () => {
  const t = comListas();
  const L = (mais = {}) => Object.assign({ nome: "Filmes", ordem: 1, ver: "tick", relembrar: false, colunas: [{ id: "a", nome: "Ideia" }, { id: "b", nome: "Feito" }], criada: 1 }, mais);
  const cf = (alvo, antes, depois) => um(t, { tabela: "config", alvo, acao: antes == null ? "criou" : depois == null ? "apagou" : "mudou", campos: { [alvo]: [antes, depois] } });
  assert.deepEqual(cf("lista.x", null, L()), ["Criou a lista Filmes"]);
  assert.deepEqual(cf("lista.x", L(), L({ nome: "Cinema" })), ["Mudou a lista: Filmes → Cinema"]);
  assert.deepEqual(cf("lista.x", L(), L({ relembrar: true })), ["Ligou o relembrar de Filmes"]);
  assert.deepEqual(cf("lista.x", L({ relembrar: true }), L()), ["Desligou o relembrar de Filmes"]);
  assert.deepEqual(cf("lista.x", L(), L({ colunas: [{ id: "a", nome: "Quero ver" }, { id: "b", nome: "Feito" }] })), ["Mudou as colunas de Filmes"]);
  assert.deepEqual(cf("lista.x", L(), L({ ver: "quadro" })), ["Mudou o formato de Filmes"]);
  assert.deepEqual(cf("lista.x", L(), L({ nome: "Cinema", ver: "arvore" })), ["Mudou a lista: Filmes → Cinema", "Mudou o formato de Cinema"]);
  assert.deepEqual(cf("lista.x", L(), L({ ordem: 3 })), ["Mudou a posição de Filmes na fileira"]);
  assert.deepEqual(cf("lista.x", L({ nome: "Cinema" }), null), ["Apagou a lista Cinema"], "o nome vem da linha, a lista nao existe mais");
  assert.deepEqual(cf("lista.x", "lixo", null), ["Apagou a lista"], "valor estranho nao quebra");
  assert.deepEqual(cf("lista.umdia", null, { ordem: 0, ver: "quadro", relembrar: true }), ["Mudou o formato de Um dia"], "Um dia existe de fabrica: gravar a primeira vez nao e criar");
  assert.deepEqual(cf("lista.umdia", { ordem: 0, relembrar: true }, { ordem: 0, relembrar: false }), ["Desligou o relembrar de Um dia"]);
  assert.ok(!t.r('linhaDoRegistroEscondida({ tabela: "config", alvo: "lista.x" })'));
});

test("registro: mudanca de outra pessoa leva o nome", () => {
  const t = novo();
  t.r(`PV.eu = "u1"; PV.pessoas = new Map([["u2", { nome: "Bia", email: "bia@exemplo.com" }]])`);
  const L = (o) => t.r(`rotuloDaLinha(${JSON.stringify(o)})`);
  assert.equal(L({ quem: "u2", origem: "site", agente: "Mozilla/5.0 (iPhone)" }), "Bia · Celular · site");
  assert.equal(L({ quem: "u1", origem: "site", agente: "Mozilla/5.0 (iPhone)" }), "Celular · site", "o que e meu fica como era");
  assert.equal(L({ quem: null, origem: "site", agente: "Mozilla/5.0 (iPhone)" }), "Celular · site", "linha antiga sem quem");
  const linhas = [{ id: 1, aparelho: "a", quem: "u1", origem: "site", agente: MOBILE }, { id: 2, aparelho: "b", quem: "u2", origem: "site", agente: MOBILE }];
  assert.equal(t.r(`numerarAparelhos(${JSON.stringify(linhas)}).size`), 0, "o celular de outra pessoa nao e o meu segundo");
  const tres = linhas.concat([{ id: 3, aparelho: "c", quem: "u1", origem: "site", agente: MOBILE }]);
  assert.deepEqual(t.r(`[...numerarAparelhos(${JSON.stringify(tres)})]`), [["a", "Celular 1"], ["c", "Celular 2"]]);
  /* o rotulo com numero: so para o meu; o de Bia nao leva numero */
  assert.equal(t.r(`rotuloDaLinha(${JSON.stringify(tres[1])}, numerarAparelhos(${JSON.stringify(tres)}))`), "Bia · Celular · site");
});

test("frases dos avisos antecipados", () => {
  const t = novo(); const f = (a, b) => um(t, item({ avisarAntes: [a, b] }));
  assert.deepEqual(f(null, [10, 5]), ["Pôs aviso antecipado: 10 e 5 dias antes"]);
  assert.deepEqual(f([], [10, 5, 1]), ["Pôs aviso antecipado: 10, 5 e 1 dias antes"]);
  assert.deepEqual(f([10, 5], null), ["Tirou os avisos antecipados"]);
  assert.deepEqual(f([10, 5], [1]), ["Mudou os avisos antecipados"]);
  assert.deepEqual(f(null, [1]), ["Pôs aviso antecipado: 1 dia antes"]);
  assert.deepEqual(f(null, []), []);
  /* virar anotacao limpa o campo: a frase da lista ja diz */
  assert.deepEqual(um(t, item({ lista: ["proximas", "referencia"], avisarAntes: [[5], null] })), ["Virou anotação"]);
});

test("frases dos pagamentos", () => {
  const t = novo();
  const f = (campos, acao = "mudou") => um(t, { id: 1, tabela: "pagamentos", alvo: "x", titulo: "Luz", acao, campos });
  assert.deepEqual(f({ para: [null, "Luz"] }, "criou"), ["Criou o pagamento “Luz”"]);
  assert.deepEqual(f({ pagoEm: [null, "2027-01-08"] }), ["Marcou como pago “Luz”"]);
  assert.deepEqual(f({ pagoEm: ["2027-01-08", null] }), ["Desfez o pago de “Luz”"]);
  assert.deepEqual(f({ lixoEm: [null, 1] }), ["Mandou para o lixo o pagamento “Luz”"]);
  assert.deepEqual(f({ lixoEm: [1, null] }), ["Tirou do lixo o pagamento “Luz”"]);
  assert.deepEqual(f({ para: ["Luz", null] }, "apagou"), ["Apagou de vez o pagamento “Luz”"]);
  assert.deepEqual(f({ valor: [1, 2] }), ["Mudou o pagamento “Luz”"]);
  assert.deepEqual(f({ pagoEm: ["2027-01-08", "2027-01-09"] }), ["Mudou o pagamento “Luz”"]);
});

test("registro do Financeiro: os financeiros, a hora dos pagamentos e a chave da IA", () => {
  const t = novo();
  const cf = (alvo, antes, depois) => um(t, { tabela: "config", alvo, acao: antes == null ? "criou" : depois == null ? "apagou" : "mudou", campos: { [alvo]: [antes, depois] } });
  const Fin = (nome, mais = {}) => Object.assign({ nome, ordem: 2, grupos: [], categorias: [] }, mais);
  assert.deepEqual(cf("fin.f1", null, Fin("Empresa")), ["Criou o financeiro Empresa"]);
  assert.deepEqual(cf("fin.pessoal", Fin("Pessoal"), Fin("Casa")), ["Mudou o financeiro: Pessoal → Casa"]);
  assert.deepEqual(cf("fin.pessoal", Fin("Pessoal"), Fin("Pessoal", { grupos: [{ id: "g", nome: "Eu" }] })), ["Mudou o financeiro Pessoal"]);
  assert.deepEqual(cf("fin.pessoal", null, Fin("Pessoal", { categorias: [{ id: "c", nome: "Luz" }] })), ["Mudou o financeiro Pessoal"], "o Pessoal existe de fabrica: gravar a primeira vez nao e criar");
  assert.deepEqual(cf("fin.pessoal", null, Fin("Casa")), ["Mudou o financeiro: Pessoal → Casa"]);
  assert.deepEqual(cf("fin.f1", Fin("Empresa"), Fin("Empresa", { lixoEm: 5 })), ["Mandou para o lixo o financeiro Empresa"]);
  assert.deepEqual(cf("fin.f1", Fin("Empresa", { lixoEm: 5 }), Fin("Empresa")), ["Tirou do lixo o financeiro Empresa"]);
  assert.deepEqual(cf("fin.f1", Fin("Empresa", { lixoEm: 5 }), null), ["Apagou o financeiro Empresa"]);
  assert.deepEqual(cf("financeiroHora", null, "08:30"), ["Mudou a hora dos pagamentos para 08:30"]);
  assert.deepEqual([cf("ia.desligada", null, true), cf("ia.desligada", true, null)].flat(), ["Desligou a IA", "Ligou a IA"]);
});
