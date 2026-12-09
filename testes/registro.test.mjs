// Regras do registro (src/registro.js): quem fez, de onde e o que mudou, em portugues. Sem tela e sem banco.
// No fim, as telas (src/telas-registro.js): o Registro no Arquivo e o Historico na ficha.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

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
  assert.equal(r({ origem: "app", via: "aviso:feito" }), "Celular · app · pelo aviso (Feito)");
  assert.equal(r({ origem: "site", agente: DESK, via: "aviso:adiado" }), "PC · site · pelo aviso (Adiar)");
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

/* ---------- na tela: o Registro (Arquivo) e o Historico (ficha) ---------- */
const MSG_SEM = "O histórico aparece com internet.";
const NEGOU = "O aparelho não deixou. Libere a localização do Plano de Voo nas configurações.";
const iso = ms => new Date(ms).toISOString();
const log = (id, mais = {}) => Object.assign({ id, tabela: "itens", alvo: "x", acao: "mudou", em: iso(Date.now()), feito_em: null, aparelho: "aaaa",
  titulo: "Tarefa x", campos: { prazo: [null, "2026-12-06"] }, origem: "site", agente: DESK, via: null, lugar: null }, mais);
/* a pagina com rotas, um plano e itens (fora de plano, a nao ser que digam) */
function tela(itens = []) {
  const t = carregar({ planos: [{ id: "p", destino: "Paris", escalas: [] }], itens: itens.map(i => Object.assign({ lista: "proximas", plano: null, escala: null }, i)) });
  t.r(`PV.cfg = ${JSON.stringify(CFG)}; T.rota = "arquivo"; T.arquivoSub = "registro"; T.busca = ""`);
  return t;
}
const comLinhas = (t, linhas) => t.r(`R.estado = "ok"; R.fim = true; R.linhas = ${JSON.stringify(linhas)}`);
const emOrdem = (h, ...ts) => { let p = -1; for (const x of ts) { const k = h.indexOf(x, p + 1); assert.ok(k > p, `"${x}" fora de ordem ou ausente`); p = k; } };
const blocoHist = t => t.r(`document.getElementById("e-hist").innerHTML`);
const gravados = t => t.r(`__gravou`).filter(x => x[0] === "item").map(x => x[1]);

test("Registro agrupa por dia e mostra hora, rotulo, ver no mapa e frases, com esc", () => {
  const t = tela();
  const agoraMs = Date.now(), ontem = new Date(new Date().setHours(0, 0, 0, 0) - 12 * 3600000).getTime();
  comLinhas(t, [
    log(3, { titulo: RUIM, campos: { titulo: [RUIM, "novo"], prazo: [null, "2026-12-06"] }, em: iso(agoraMs), feito_em: agoraMs - 10 * 60000,
      lugar: { lat: -23.5, lon: -46.6, precisao: 30 } }),
    log(2, { tabela: "config", alvo: "rota.saude", acao: "criou", titulo: null, em: iso(ontem), origem: "app", agente: null, aparelho: "cel1",
      campos: { "rota.saude": [null, { id: "saude", nome: RUIM, peso: 2, subs: [] }] } }),
  ]);
  const h = t.r(`telaRegistro()`), e = t.r(`esc(${JSON.stringify(RUIM)})`);
  const hora = t.r(`horaCurta(${JSON.stringify(iso(agoraMs))})`), horaFora = t.r(`horaCurta(${agoraMs - 10 * 60000})`);
  emOrdem(h, "Guardar o lugar de cada mudança", "Hoje", hora + " · PC · site · ", "ver no mapa", e, "Mudou o título: " + e + " → novo", "Pôs prazo",
    "feita sem internet às " + horaFora, "Ontem", "Celular · app", "Criou a rota " + e);
  assert.ok(!h.includes("<img src=x"), "nada do banco entra sem esc");
  assert.ok(h.includes('<a href="https://www.google.com/maps?q=-23.5,-46.6" target="_blank" rel="noopener">ver no mapa</a>'));
  assert.ok(h.indexOf("Hoje") < h.indexOf("Ontem"));
  assert.ok(h.includes('data-acao="reg-abrir" data-k="0"'), "linha de item abre");
  assert.ok(!h.includes('data-k="1"'), "linha de configuracao nao abre nada");
  assert.ok(!h.includes("Ver mais"), "fim: sem Ver mais");
  comLinhas(t, [log(1, { lugar: { lat: -23.5, lon: -46.6, precisao: 1500 } })]);
  assert.ok(t.r(`telaRegistro()`).includes(">lugar aproximado</a>"));
});

test("uma linha estranha do banco some sozinha e o resto aparece", () => {
  const t = tela([{ id: "x", titulo: "Tarefa x" }]);
  const ruins = [null, log(8, { campos: { titulo: 5 } }), log(7, { tabela: "planos", alvo: "p", campos: { estado: null } }), log(6, { em: "nao e data", campos: null })];
  comLinhas(t, [log(9, { campos: { prazo: [null, "2026-12-06"] } }), ...ruins, log(5, { campos: { nota: ["a", "b"] } })]);
  const h = t.r(`telaRegistro()`);
  assert.ok(h.includes("Pôs prazo") && h.includes("Mudou os detalhes"));
  t.r(`abrirEdicao("x"); folhaAtual.H = { aberto: true, estado: "ok", linhas: R.linhas }; redesenharFolha()`);
  const f = t.html();
  assert.ok(f.includes("Pôs prazo") && f.includes("Mudou os detalhes") && f.includes('id="e-titulo"'));
});

test("sem banco o historico avisa e a ficha salva", async () => {
  const t = tela([{ id: "x", titulo: "Tarefa x" }]);
  assert.equal(t.r(`R.estado`), "nada");
  assert.ok(t.r(`telaRegistro()`).includes("Buscando o histórico…"));
  const carregando = t.r(`carregarRegistro()`);
  assert.equal(t.r(`R.estado`), "carregando");
  assert.ok(t.r(`telaRegistro()`).includes("Buscando o histórico…"));
  await carregando;
  assert.deepEqual(t.r(`__hist[0]`), { limite: 100 });
  assert.equal(t.r(`R.estado`), "sem");
  assert.ok(t.r(`telaArquivo()`).includes(MSG_SEM));
  assert.ok(!t.r(`telaRegistro()`).includes("Ver mais"));
  t.r(`abrirEdicao("x")`);
  await t.r(`ACOES_REGISTRO["hist-abrir"]({ id: "x" })`);
  assert.ok(blocoHist(t).includes(MSG_SEM));
  t.preencher({ "e-titulo": "Tarefa salva", "e-lista": "proximas" });
  assert.equal(await t.r(`salvarItem("x")`), true);
  assert.equal(gravados(t).pop().titulo, "Tarefa salva");
});

test("Ver mais pede as proximas 100 a partir da ultima", async () => {
  const t = tela();
  t.r(`__resposta = ${JSON.stringify(Array.from({ length: 100 }, (_, k) => log(300 - k)))}`);
  await t.r(`carregarRegistro()`);
  assert.deepEqual([t.r(`R.linhas.length`), t.r(`R.fim`), t.r(`R.estado`)], [100, false, "ok"]);
  assert.ok(t.r(`telaRegistro()`).includes('data-acao="reg-mais"'));
  assert.ok(t.r(`telaRegistro()`).includes("Ver mais"));
  t.r(`__resposta = ${JSON.stringify(Array.from({ length: 30 }, (_, k) => log(200 - k)))}`);
  await t.r(`ACOES_REGISTRO["reg-mais"]()`);
  const pedidos = t.r(`__hist`);
  assert.deepEqual(pedidos[0], { limite: 100 });
  assert.deepEqual(pedidos[1], { antesDe: 201, limite: 100 });
  assert.deepEqual([t.r(`R.linhas.length`), t.r(`R.fim`), t.r(`R.linhas[100].id`)], [130, true, 200]);
  assert.ok(!t.r(`telaRegistro()`).includes("Ver mais"));
  await t.r(`ACOES_REGISTRO["reg-mais"]()`);
  assert.equal(t.r(`__hist.length`), 2, "no fim, Ver mais nao pede nada");
  t.r(`__resposta = ${JSON.stringify([log(400)])}`);
  await t.r(`carregarRegistro()`);
  assert.deepEqual(t.r(`__hist[2]`), { limite: 100 }, "entrar de novo recarrega a primeira pagina");
  assert.deepEqual(t.r(`R.linhas.map(l => l.id)`), [400]);
  t.r(`__resposta = ${JSON.stringify(Array.from({ length: 100 }, (_, k) => log(300 - k)))}`);
  await t.r(`carregarRegistro()`);
  t.r(`__resposta = null`);
  await t.r(`ACOES_REGISTRO["reg-mais"]()`);
  assert.deepEqual([t.r(`R.linhas.length`), t.r(`R.estado`), t.r(`R.fim`)], [100, "ok", false], "sem internet no Ver mais: as linhas ficam");
  assert.equal(t.r(`__brindes`).pop(), MSG_SEM);
});

test("busca filtra o Registro pelo titulo", () => {
  const t = tela();
  comLinhas(t, [log(3, { titulo: "Comprar pão", campos: { nota: ["a", "b"] } }), log(2, { titulo: "Ligar para Ana", campos: { prazo: [null, "2026-12-06"] } }),
    log(1, { tabela: "config", alvo: "revisao", titulo: null, campos: { revisao: [1, 2] } })]);
  assert.ok(t.r(`telaArquivo()`).includes('id="busca"'), "a busca do Arquivo tambem vale no Registro");
  t.r(`T.busca = "PÃO"`);
  let h = t.r(`telaRegistro()`);
  assert.ok(h.includes("Comprar pão") && !h.includes("Ligar para Ana") && !h.includes("Fez a revisão semanal"));
  t.r(`T.busca = "ana"`);
  h = t.r(`telaRegistro()`);
  assert.ok(!h.includes("Comprar pão") && h.includes("Ligar para Ana"));
  t.r(`T.busca = "zzz"`);
  assert.ok(t.r(`telaRegistro()`).includes("Nenhum item com esse texto."));
});

test("a chave do lugar grava registro.lugar e avisa quando o aparelho negou", async () => {
  const t = tela();
  comLinhas(t, []);
  const marcada = () => /id="reg-lugar"[^>]*\bchecked\b/.test(t.r(`telaRegistro()`));
  assert.ok(t.r(`telaRegistro()`).includes("Guardar o lugar de cada mudança"));
  assert.ok(t.r(`telaRegistro()`).includes("Nada registrado ainda."));
  assert.equal(marcada(), true, "ligada de fabrica");
  await t.r(`ACOES_REGISTRO["reg-lugar"]()`);
  assert.deepEqual(t.r(`__cfg`).pop(), { "registro.lugar": false });
  assert.equal(marcada(), false);
  await t.r(`ACOES_REGISTRO["reg-lugar"]()`);
  assert.deepEqual(t.r(`__cfg`).pop(), { "registro.lugar": true });
  assert.equal(marcada(), true);
  assert.ok(!t.r(`telaRegistro()`).includes(NEGOU));
  t.r(`Lugar.negado = true`);
  assert.ok(t.r(`telaRegistro()`).includes(NEGOU));
  t.r(`PV.cfg = Object.assign({}, PV.cfg, { "registro.lugar": false })`);
  assert.ok(!t.r(`telaRegistro()`).includes(NEGOU), "desligado: nada a avisar");
  const a = t.r(`telaArquivo()`);
  assert.ok(a.includes('data-ajuda="lugar"') && a.includes('data-ajuda="registro"'));
  assert.deepEqual(t.r(`[AJUDA.lugar[0], AJUDA.registro[0], AJUDA.historico[0]]`), ["Lugar no registro", "Registro", "Histórico"]);
  // tudo o que grava por fora da pagina (Java e Ditado) nunca leva lugar, e a ajuda diz quais sao
  for (const sem of ["Ditado", "botões do aviso", "ícone Caixa de entrada", "Compartilhar"]) assert.ok(t.r(`AJUDA.lugar[1]`).includes(sem), sem);
});

test("tocar numa linha abre a ficha; item apagado abre Como era so para leitura", async () => {
  const t = tela([{ id: "x", titulo: "Viva" }]);
  comLinhas(t, [
    log(4, { titulo: "Viva", campos: { titulo: ["Antes", "Viva"] } }),
    log(3, { alvo: "morto", acao: "apagou", titulo: RUIM, campos: { titulo: [RUIM, null], nota: ["Nota " + RUIM, null], lista: ["referencia", null], rota: ["saude", null], sub: ["exames", null] } }),
    log(2, { alvo: "sumiu", titulo: "Sumiu" }),
    log(1, { tabela: "planos", alvo: "p", titulo: "Paris", campos: { destino: ["Roma", "Paris"] } }),
  ]);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "0" })`);
  assert.ok(t.html().includes('id="e-titulo"') && t.html().includes("Viva"));
  t.r(`fecharFolha()`);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "1" })`);
  const c = t.html(), e = t.r(`esc(${JSON.stringify(RUIM)})`);
  assert.ok(c.includes("Como era") && c.includes(e) && c.includes("Detalhes") && c.includes("Nota " + e) && c.includes("Anotações") && c.includes("Saúde › Exames"));
  assert.ok(!c.includes("<img src=x"), "o que era tambem passa por esc");
  assert.ok(!c.includes("Salvar") && !c.includes("<input") && !c.includes("<textarea") && !c.includes("<select"), "so para leitura");
  t.r(`fecharFolha()`);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "2" })`);
  assert.equal(t.r(`__brindes`).pop(), "Este item não está neste aparelho agora.");
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "3" })`);
  assert.deepEqual(t.r(`__foi`), ["p"]);
  /* o item que esta no arquivo (concluido ou lixo) e buscado antes */
  t.r(`T.rota = "arquivo"; Banco.buscarArquivo = () => { PV.arquivo = [novoItem({ id: "sumiu", titulo: "Sumiu", lista: "lixo" })]; return Promise.resolve(); }`);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "2" })`);
  assert.ok(t.html().includes('id="e-titulo"') && t.html().includes("Sumiu"));
});

test("ficha: Historico recolhido; ao abrir busca 50 linhas daquele item e redesenha so o bloco", async () => {
  const t = tela([{ id: "x", titulo: "Velho" }]);
  t.r(`abrirEdicao("x")`);
  const h = t.html();
  assert.ok(h.includes('<div id="e-hist">') && h.includes("Histórico") && h.includes('data-acao="hist-abrir"') && h.includes('data-ajuda="historico"'));
  assert.ok(h.includes('aria-expanded="false"') && !h.includes("Buscando o histórico…"), "recolhido");
  assert.equal(t.r(`__hist.length`), 0, "recolhido nao busca nada");
  assert.ok(h.indexOf('<div id="e-hist">') > h.indexOf('data-acao="salvar-item"'), "no fim da ficha");
  t.r(`document.getElementById("folha").innerHTML += "<!--marca-->"`);
  t.preencher({ "e-titulo": "Digitado agora", "e-lista": "proximas" });
  t.r(`__resposta = ${JSON.stringify([log(2, { campos: { prazo: [null, "2026-12-06"] } }), log(1, { acao: "criou", campos: { lista: [null, "entrada"] } })])}`);
  const abrindo = t.r(`ACOES_REGISTRO["hist-abrir"]({ id: "x" })`);
  assert.ok(blocoHist(t).includes("Buscando o histórico…"));
  await abrindo;
  assert.deepEqual(t.r(`__hist[0]`), { tabela: "itens", alvo: "x", limite: 50 });
  const b = blocoHist(t);
  emOrdem(b, "Histórico", "PC · site", "Pôs prazo", "PC · site", "Criou na Caixa de entrada");
  assert.ok(b.includes('aria-expanded="true"'));
  assert.ok(t.html().includes("<!--marca-->"), "so o bloco foi refeito, nao a folha");
  t.r(`__hist.length = 0; __resposta = []`);
  await t.r(`ACOES_REGISTRO["hist-abrir"]({ id: "x" })`);
  assert.ok(!blocoHist(t).includes("Pôs prazo") && blocoHist(t).includes('aria-expanded="false"'), "tocar de novo recolhe");
  assert.equal(t.r(`__hist.length`), 0);
  t.r(`__pendentes = ["x"]`);
  await t.r(`ACOES_REGISTRO["hist-abrir"]({ id: "x" })`);
  assert.ok(blocoHist(t).includes("Nada registrado ainda."));
  t.r(`__pendentes = []`);
  /* a resposta que chega com outra folha aberta nao desenha nada nela */
  t.r(`__resposta = ${JSON.stringify([log(5)])}; folhaAtual.H.aberto = false`);
  const tarde = t.r(`ACOES_REGISTRO["hist-abrir"]({ id: "x" })`);
  t.r(`var outra = folhaAtual; folhaAtual = { desenhar: () => "", H: { aberto: false, estado: "nada", linhas: [] } }; document.getElementById("e-hist").innerHTML = "OUTRA"`);
  await tarde;
  assert.equal(blocoHist(t), "OUTRA");
  t.r(`folhaAtual = outra`);
  assert.equal(await t.r(`salvarItem("x")`), true);
  assert.equal(gravados(t).pop().titulo, "Digitado agora", "o que ele digitou antes de abrir o Historico foi salvo");
});

test("item de antes do registro ganha a linha Criado em … (antes do registro comecar)", async () => {
  const criado = new Date(2026, 10, 1, 9, 10).getTime();
  const t = tela([{ id: "x", titulo: "Velho", criado }]);
  const ULTIMA = "Criado em 01/11 às 09:10 (antes do registro começar)";
  const ver = async linhas => {
    t.r(`folhaAtual.H.aberto = false; __resposta = ${JSON.stringify(linhas)}`);
    await t.r(`ACOES_REGISTRO["hist-abrir"]({ id: "x" })`);
    return blocoHist(t);
  };
  t.r(`abrirEdicao("x")`);
  let b = await ver([log(3, { campos: { nota: ["a", "b"] } }), log(2, { campos: { prazo: [null, "2026-12-06"] } })]);
  assert.ok(b.includes(ULTIMA), "sem criou: a ultima linha vem do criado");
  assert.ok(b.indexOf(ULTIMA) > b.indexOf("Pôs prazo") && b.indexOf(ULTIMA) > b.indexOf("Mudou os detalhes"));
  b = await ver([log(3, { campos: { nota: ["a", "b"] } }), log(2, { acao: "criou", campos: { lista: [null, "proximas"] } })]);
  assert.ok(!b.includes("Criado em"), "com criou: nada a acrescentar");
  b = await ver(Array.from({ length: 50 }, (_, k) => log(100 - k, { campos: { nota: ["a", "b"] } })));
  assert.ok(!b.includes("Criado em"), "50 linhas: o criou pode estar mais para tras");
  /* nenhuma linha: item de antes do registro que ninguem mexeu desde entao */
  b = await ver([]);
  assert.ok(b.includes(ULTIMA) && !b.includes("Nada registrado ainda."), "0 linhas e nada na fila: quando foi criado");
  /* nenhuma linha, mas ainda na fila deste aparelho: o banco nem soube dele */
  t.r(`__pendentes = ["x"]`);
  b = await ver([]);
  assert.ok(b.includes("Nada registrado ainda.") && !b.includes("Criado em"), "na fila: nada registrado ainda");
  t.r(`__pendentes = []; PV.itens.get("x").criado = null`);
  b = await ver([]);
  assert.ok(b.includes("Nada registrado ainda.") && !b.includes("Criado em"), "sem criado valido: nada registrado ainda");
});

test("dois PCs viram PC 1 e PC 2", async () => {
  const t = tela();
  const linhas = [log(5, { aparelho: "bbbb", titulo: "B" }), log(4, { origem: "app", agente: null, aparelho: "cel1", titulo: "C" }), log(3, { aparelho: "aaaa", titulo: "A" })];
  comLinhas(t, linhas);
  let h = t.r(`telaRegistro()`);
  emOrdem(h, "PC 2 · site", ">B<", "Celular · app", ">C<", "PC 1 · site", ">A<");
  assert.ok(!h.includes("Celular 1"), "um celular so nao ganha numero");
  /* depois de ler, pergunta ao banco a primeira vez dos aparelhos que precisam de numero, e redesenha */
  t.r(`var __pv = []; Banco.primeiraVezDoAparelho = a => (__pv.push(a), Promise.resolve({ aaaa: 9, bbbb: 2 }[a])); __resposta = ${JSON.stringify(linhas)}`);
  const antes = t.r(`__desenhou`);
  await t.r(`carregarRegistro()`);
  assert.deepEqual(t.r(`__pv.sort()`), ["aaaa", "bbbb"], "o celular sozinho nao precisa de numero");
  assert.deepEqual(t.r(`Object.fromEntries(R.primeiras)`), { aaaa: 9, bbbb: 2 });
  assert.ok(t.r(`__desenhou`) >= antes + 2, "desenha as linhas e de novo com os numeros");
  h = t.r(`telaRegistro()`);
  emOrdem(h, "PC 1 · site", ">B<", "PC 2 · site", ">A<");
  await t.r(`carregarRegistro()`);
  assert.equal(t.r(`__pv.length`), 2, "o que ja se sabe nao e perguntado de novo");
});

test("ordem em rajada vira uma linha no Registro e Mudou de posicao na ficha", async () => {
  const t = tela([{ id: "x", titulo: "Tarefa x" }]);
  const minuto = new Date().setSeconds(0, 0);
  const ordem = (id, alvo, s) => log(id, { alvo, titulo: "T" + id, em: iso(minuto + s * 1000), campos: { ordem: [1, 2], mudado: [1, 2] } });
  comLinhas(t, [ordem(4, "x", 3), ordem(3, "y", 2), ordem(2, "z", 1)]);
  const h = t.r(`telaRegistro()`);
  assert.equal(h.split("Mudou a ordem de 3 tarefas").length, 2);
  assert.ok(!h.includes("Mudou de posição") && !h.includes(">T4<"));
  t.r(`abrirEdicao("x"); folhaAtual.H.aberto = false; __resposta = ${JSON.stringify([ordem(4, "x", 3)])}`);
  await t.r(`ACOES_REGISTRO["hist-abrir"]({ id: "x" })`);
  assert.ok(blocoHist(t).includes("Mudou de posição"));
});

test("o Registro carrega ao entrar na aba e ao voltar ao Arquivo com ela escolhida", async () => {
  const { readFileSync } = await import("node:fs");
  const fonte = readFileSync(new URL("../src/acoes.js", import.meta.url), "utf8");
  assert.match(fonte, /\.\.\.ACOES_REGISTRO,/);
  assert.match(fonte, /closest\("\[data-asub\]"\); if \(as\) \{ T\.arquivoSub = as\.dataset\.asub; if \(T\.arquivoSub === "registro"\) carregarRegistro\(\);/);
  assert.match(fonte, /if \(rota === "arquivo"\) \{ Banco\.buscarArquivo\(\)\.then\(desenhar\); if \(T\.arquivoSub === "registro"\) carregarRegistro\(\); \}/);
});

test("qualquer linha de um item apagado abre Como era, com o que ele era ao ser apagado", async () => {
  const t = tela();
  comLinhas(t, [
    log(5, { alvo: "morto", acao: "apagou", titulo: "Era assim", campos: { titulo: ["Era assim", null], nota: ["Nota de quando foi apagado", null], lista: ["proximas", null] } }),
    log(4, { alvo: "morto", titulo: "Era assim", campos: { prazo: [null, "2026-12-06"] } }),
    log(3, { tabela: "planos", alvo: "fantasma", acao: "apagou", titulo: "Plano", campos: { destino: ["Plano", null] } }),
    log(2, { alvo: "fantasma", titulo: "Mesmo id, outra tabela" }),
    log(1, { alvo: "sumiu", titulo: "Sumiu" }),
  ]);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "1" })`);
  const c = t.html();
  assert.ok(c.includes("Como era") && c.includes("Era assim") && c.includes("Nota de quando foi apagado") && c.includes("Próximas ações"));
  assert.ok(!c.includes("Salvar") && !c.includes("<input"));
  t.r(`fecharFolha()`);
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "3" })`);
  assert.equal(t.r(`__brindes`).pop(), "Este item não está neste aparelho agora.", "o apagou de outra tabela nao vale");
  await t.r(`ACOES_REGISTRO["reg-abrir"]({ k: "4" })`);
  assert.equal(t.r(`__brindes`).pop(), "Este item não está neste aparelho agora.");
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

test("o Registro nao mostra o avanco da geracao das repeticoes", () => {
  const t = tela();
  comLinhas(t, [log(2, { tabela: "config", alvo: "gerada.s1", titulo: null, acao: "mudou", campos: { "gerada.s1": ["2026-12-10", "2026-12-11"] } }),
    log(1, { tabela: "config", alvo: "serie.s1", titulo: null, acao: "criou", campos: { "serie.s1": [null, { regra: { tipo: "dia" }, modelo: { titulo: "Remédio" } }] } })]);
  const h = t.r("telaRegistro()");
  assert.ok(h.includes("Criou a repetição “Remédio”"));
  assert.ok(!h.includes("Mudou uma configuração"));
});
