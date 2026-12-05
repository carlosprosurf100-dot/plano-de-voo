// Regras do registro (src/registro.js): quem fez, de onde e o que mudou, em portugues. Sem tela e sem banco.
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
  assert.deepEqual([f({ escala: [1, 2] }), f({ subtarefas: [[], []] }), f({ alarme: [1, 2] }), f({ urgente: [false, true] }), f({ importante: [false, true] })].flat(),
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
  assert.deepEqual([p({ escalas: [[], []] }), p({ tempestades: [[], []] }), p({ diario: ["", "x"] }), p({ chega: [1, 2] }), p({ porque: ["a", "b"] })].flat(),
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
