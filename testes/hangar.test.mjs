// O Hangar (src/hangar.js): a quarta parte da aba Planos, com as ferramentas (grade, rotinas, locais, passos parados),
// os passos sem plano, tudo o que esta aberto rota por rota e o equilibrio das rotas; e as folhas da rota, dos locais,
// da grade (com as rotinas com periodo) e dos passos parados. As assercoes do 3.0 (hangar.test.mjs) vem para ca com os
// nomes de sempre; as do congestionamento foram com ele para o hoje.test, e as das Acoes, da ficha e do registro ja
// moram nos testes delas.
import assert from "node:assert/strict";
import test from "node:test";
import { RUIM, carregar, esc } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 10, 12, 0).getTime();  // quinta (dia 4 da semana), 10/12/2026, meio-dia
const emOrdemNaTela = (h, textos) => { let i = -1; for (const t of textos) { const k = h.indexOf(t, i + 1); assert.ok(k > i, "fora de ordem ou faltando: " + t); i = k; } };
const acao = (m, nome, dados = {}) => { m.semTrava(); return m.r(`ACOES_HANGAR[${J(nome)}](${J(dados)})`); };
const sim = m => { m.semTrava(); m.r('ACOES["confirmar-ok"]({})'); };
const solto = (id, mais = {}) => Object.assign({ id, titulo: "Item " + id, lista: "proximas", plano: null, escala: null }, mais);
/* o pedaco da tela que comeca numa marca */
const trecho = (h, de, ate) => { const a = h.indexOf(de); return a < 0 ? "" : h.slice(a, ate ? h.indexOf(ate, a + 1) : undefined); };
const rotasDa = h => trecho(h, 'class="hg-rotas"');
const SAUDE = { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }] };

/* ---------- a tela ---------- */
test("hangar: rota por rota, os destinos finais com os voos que chegam, os voos sem destino final, as subcategorias e Sem rota", () => {
  const m = carregar({
    planos: [
      { id: "f", destino: "Final Saude", final: true, rota: "saude", escalas: [esc("e1")] },
      { id: "v", destino: "Voo de saude", rota: "saude", chega: [{ plano: "f", escala: "e1" }], escalas: [esc("v1")] },
      { id: "sf", destino: "Voo sem final", rota: "saude" },
      { id: "orf", destino: "Final orfao", final: true },
    ],
    itens: [solto("a", { rota: "saude", sub: "exames" }), solto("b", { rota: "saude" }), solto("c"), solto("d", { rota: "trabalho", lista: "umdia" }),
      { id: "p1", titulo: "Passo do voo", plano: "v", escala: "v1" }],
  });
  m.r(`PV.cfg = { "rota.saude": ${J(SAUDE)} }`);
  const h = m.r('T.planoAberto = null; T.subs.planos = "hangar"; telaPlanos()');
  assert.match(h, /data-acao="planos-sub" data-v="hangar" aria-pressed="true">Hangar</);
  const r = rotasDa(h);
  emOrdemNaTela(r, ["Trabalho", "Item d", "Família", "Saúde", "Destinos finais", "Final Saude", "Voo de saude", "Voos sem destino final", "Voo sem final",
    "Exames", "Item a", "Sem subcategoria", "Item b", "Pessoal", "Sem rota", "Destinos finais", "Final orfao", "Item c"]);
  assert.equal(h.split("Final Saude").length, 2, "o destino final aparece uma vez so");
  assert.ok(!h.includes("Passo do voo"), "passo de plano nao e item solto");
  assert.match(r, /data-acao="hangar-rota" data-id="saude"/);
  assert.match(r, /<details class="dobra" id="hg-r-saude" open>/);
  assert.match(r, /<details class="dobra" id="hg-r-familia">/, "rota vazia nasce recolhida");
  assert.match(r, /data-acao="editar" data-id="a"/);
  assert.match(r, /data-acao="voo-abrir" data-id="f"/);
  assert.match(r, /data-acao="voo-abrir" data-id="v"/, "o voo que chega no destino final aparece embaixo dele");
  assert.match(r, /class="recuo"/);
});

test("hangar: recolher a rota fica so na tela (nada grava), e ela volta como estava", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude" })] });
  assert.match(m.r("telaHangar()"), /<details class="dobra" id="hg-r-saude" open>/);
  m.r('lembrarDobra("hg-r-saude", false)');
  assert.match(m.r("telaHangar()"), /<details class="dobra" id="hg-r-saude">/);
  m.r('lembrarDobra("hg-r-saude", true)');
  assert.match(m.r("telaHangar()"), /<details class="dobra" id="hg-r-saude" open>/);
  assert.deepEqual([m.r("__cfg"), m.r("__gravou")], [[], []]);
});

test("item com sub apagada aparece em Sem subcategoria; rota apagada, em Sem rota", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude", sub: "velha" }), solto("b", { rota: "familia", sub: "exames" })] });
  m.r(`PV.cfg = { "rota.saude": ${J(SAUDE)} }`);
  const h = rotasDa(m.r("telaHangar()"));
  emOrdemNaTela(h, ["Saúde", "Sem subcategoria", "Item a"]);
  assert.deepEqual(m.r('[PV.itens.get("a").sub, PV.itens.get("b").sub, __gravou.length]'), ["velha", "exames", 0]);
  m.r('PV.cfg = { "rota.saude": null }');
  const h2 = rotasDa(m.r("telaHangar()"));
  emOrdemNaTela(h2, ["Sem rota", "Item a"]);
  assert.ok(!h2.includes('id="hg-r-saude"'));
});

test("hangar: nomes com HTML aparecem como texto, na tela e na folha da rota", () => {
  const m = carregar({ planos: [{ id: "f", destino: RUIM, final: true, rota: "saude" }], itens: [solto("a", { titulo: RUIM, rota: "saude", sub: "x" })] });
  m.r(`PV.cfg = { "rota.saude": { nome: ${J(RUIM)}, peso: 2, ordem: 3, subs: [{ id: "x", nome: ${J(RUIM)} }] } }; Banco.item(novoItem({ titulo: "feita", lista: "proximas", rota: "saude", feitoEm: Date.now() }))`);
  for (const h of [m.r('T.subs.planos = "hangar"; telaPlanos()'), (m.r('abrirRota("saude")'), m.html())]) assert.ok(!h.includes("<img src=x") && h.includes("&lt;img"));
});

test("hangar: as ferramentas abrem a grade, cada rotina com periodo, os locais e os passos parados", () => {
  const m = carregar({ agoraEm: AGORA, planos: [{ id: "p", destino: "Plano P", escalas: [esc("e1"), esc("e2")] }], itens: [{ id: "s", titulo: "Passo adiado", depois: true }] });
  m.r(`PV.cfg = { "rotina.f": ${J({ nome: "Férias", de: "2026-12-08", ate: "2027-01-31", dias: {} })}, livreSemGrade: 3 }`);
  const h = m.r("telaHangar()");
  emOrdemNaTela(h, ['data-acao="grade-abrir"', "Grade de slots", 'data-acao="hg-rotina" data-id="f"', "Férias", "08/12–31/01", "vale hoje",
    'data-acao="locais-abrir"', "Locais", 'data-acao="passos-parados"', "Passos parados", "1 passo parado", 'class="hg-rotas"']);
  assert.match(h, /Dia sem grade: 3h livres/);
  acao(m, "hg-rotina", { id: "f" });
  assert.equal(m.r("folhaAtual.G.rotina"), "f", "a rotina abre direto no editor da grade");
  assert.match(m.html(), /data-r="f" aria-selected="true"/);
  m.r("fecharTodasAsFolhas()");
  m.semTrava(); m.r('ACOES["passos-parados"]({})');
  assert.match(m.html(), /<h2>Passos parados<\/h2>/);
  emOrdemNaTela(m.html(), ["Plano P", "Passo adiado", 'data-acao="virar-tarefa" data-id="s"']);
  assert.equal(m.r("folhaAtual.viva"), true, "a folha se refaz quando os dados mudam");
  m.r('PV.itens.get("s").depois = false; redesenharFolha()');
  assert.match(m.html(), /Nenhum passo parado/);
  assert.match(m.r("telaHangar()"), /Nenhum passo parado/);
});

test("hangar: os passos sem plano aparecem so depois de ler o banco inteiro", () => {
  const m = carregar({ itens: [{ id: "x", titulo: "Perdido", plano: "sumiu" }] });
  assert.equal(m.r("blocoItensSemPlano()"), "");
  m.r("PV.leuEm = 5");
  const b = m.r("blocoItensSemPlano()");
  assert.match(b, /<h2>Passos sem plano<\/h2>/);
  assert.match(b, /data-ajuda="semplano"/);
  assert.match(b, /data-acao="editar" data-id="x"/);
  assert.ok(m.r("telaHangar()").includes("Passos sem plano"));
});

/* ---------- o equilibrio das rotas ---------- */
test("equilibrio das rotas: as milhas feitas nos ultimos 7 dias, rota por rota (listas e arquivo, sem o lixo); Sem rota por ultimo", () => {
  const dia = 864e5, feita = (id, ha, mais = {}) => solto(id, Object.assign({ feitoEm: AGORA - ha }, mais));
  const m = carregar({ agoraEm: AGORA, itens: [feita("a", dia, { rota: "saude", milhas: 500 }), feita("b", 2 * dia, { rota: "saude" }), feita("velha", 8 * dia, { rota: "saude", milhas: 500 }),
    solto("aberta", { rota: "saude" })] });
  m.r(`PV.arquivo = [${J(feita("t", 3 * dia, { rota: "trabalho", milhas: 100, lista: "feito" }))}, ${J(feita("lx", dia, { rota: "trabalho", lista: "lixo" }))},
    ${J(feita("a", dia, { rota: "saude", milhas: 500 }))}]`);
  assert.deepEqual(m.r("equilibrioDasRotas()").map(x => [x.nome, x.milhas]), [["Trabalho", 100], ["Família", 0], ["Saúde", 550], ["Pessoal", 0]], "sem milhas e sem plano, a tarefa voa 50");
  m.r(`PV.arquivo.push(${J(feita("sr", dia, { lista: "feito" }))})`);
  assert.deepEqual(m.r("equilibrioDasRotas()").pop(), { id: null, nome: "Sem rota", milhas: 50 });
  const h = trecho(m.r("telaHangar()"), "Equilíbrio das rotas");
  assert.match(h, /data-ajuda="equilibrio"/);
  emOrdemNaTela(h, ["Trabalho", ">100<", "Saúde", ">550<", "Sem rota", ">50<", "Destinos finais sem voo andando: 0"]);
});

const toque = (m, nome, dados = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(dados)})`); };
const equilibrioDaTela = m => trecho(m.r("telaHangar()"), "Equilíbrio das rotas");
test("equilibrio: o arquivo (concluidos e lixo) e pedido ao entrar no Hangar, nunca ao desenhar, e uma vez so", async () => {
  const m = carregar({ agoraEm: AGORA });
  const feitaNoArquivo = solto("t", { rota: "trabalho", milhas: 100, lista: "feito", feitoEm: AGORA - 864e5 });
  m.r(`var __pediu = 0; Banco.buscarArquivo = () => { __pediu++; PV.arquivo = [${J(feitaNoArquivo)}]; return Promise.resolve(); }`);
  m.r("telaHangar(); telaHangar()");
  assert.equal(m.r("__pediu"), 0, "desenhar a tela nao vai a rede");
  assert.match(equilibrioDaTela(m), /Sem o arquivo dos concluídos[\s\S]*data-acao="hg-arquivo"/, "sem o arquivo, a conta diz que e parcial");
  toque(m, "planos-sub", { v: "hangar" });
  assert.equal(m.r("__pediu"), 1);
  assert.match(equilibrioDaTela(m), /Buscando os concluídos/);
  await m.esperar();
  const h = equilibrioDaTela(m);
  assert.ok(!h.includes("Sem o arquivo") && !h.includes("Buscando"), "chegou: a conta e inteira");
  emOrdemNaTela(h, ["Trabalho", ">100<"]);
  toque(m, "planos-sub", { v: "voos" }); toque(m, "planos-sub", { v: "hangar" }); toque(m, "hg-arquivo");
  assert.equal(m.r("__pediu"), 1, "ja chegou: nao pede de novo");
});

test("equilibrio sem internet: o arquivo nao chega, a conta avisa, o erro nao sobe para o topo e o proximo pedido tenta de novo", async () => {
  const m = carregar({ agoraEm: AGORA });
  m.r('var __pediu = 0; Banco.buscarArquivo = () => { __pediu++; PV.erro = "Não consegui abrir o arquivo agora (sem conexão?)."; return Promise.resolve(); }');
  toque(m, "planos-sub", { v: "hangar" });
  await m.esperar();
  assert.equal(m.r("PV.erro"), "", "o Hangar nao poe o erro do arquivo no topo de toda aba");
  assert.ok(!m.r('T.rota = "planos"; telaAtual()').includes("Não consegui abrir o arquivo"));
  assert.match(equilibrioDaTela(m), /Sem o arquivo dos concluídos: a conta mostra só o que está neste aparelho\.[\s\S]*data-acao="hg-arquivo">Buscar os concluídos/);
  toque(m, "hg-arquivo");
  assert.equal(m.r("__pediu"), 2, "o botao tenta de novo");
  await m.esperar();
  m.r('PV.erro = "Outro erro, de antes"; Banco.buscarArquivo = () => { __pediu++; return Promise.reject(new Error("sem rede")); }');
  toque(m, "hg-arquivo");
  await m.esperar();
  assert.equal(m.r("__pediu"), 3);
  assert.equal(m.r("PV.erro"), "Outro erro, de antes", "um erro que ja estava la continua");
  assert.match(equilibrioDaTela(m), /data-acao="hg-arquivo"/, "falhou de novo: o botao continua");
  m.r("Banco.buscarArquivo = () => { throw new Error('quebrou'); }");
  assert.doesNotThrow(() => toque(m, "hg-arquivo"));
  await m.esperar();
  assert.match(equilibrioDaTela(m), /data-acao="hg-arquivo"/);
});

test("voltar para Planos com o Hangar escolhido pede o arquivo que nao chegou; o que ja chegou nao e pedido de novo", async () => {
  const m = carregar({ agoraEm: AGORA });
  m.r('var __pediu = 0, __chega = false; Banco.buscarArquivo = () => { __pediu++; if (__chega) PV.arquivo = []; return Promise.resolve(); }');
  m.r('T.subs.planos = "hangar"; navegar("planos")');
  assert.equal(m.r("__pediu"), 1, "entrar na aba com o Hangar escolhido pede");
  await m.esperar();
  m.r('navegar("planos")');
  assert.equal(m.r("__pediu"), 1, "ja na aba: nada");
  m.r('__chega = true; navegar("hoje"); navegar("planos")');
  assert.equal(m.r("__pediu"), 2, "nao tinha chegado: tenta de novo ao voltar");
  await m.esperar();
  assert.ok(!equilibrioDaTela(m).includes('data-acao="hg-arquivo"'));
  m.r('navegar("hoje"); navegar("planos")');
  assert.equal(m.r("__pediu"), 2, "ja chegou: nao pede de novo");
  m.r('navegar("hoje"); T.subs.planos = "voos"; navegar("planos")');
  assert.equal(m.r("__pediu"), 2, "Voos nao precisa do arquivo");
});

/* ---------- a folha da rota ---------- */
test("folha da rota: so grava o que mudou; apagar rota pede confirmacao e grava null", () => {
  const m = carregar();
  m.r(`PV.cfg = { "rota.saude": ${J(SAUDE)} }`);
  acao(m, "hangar-rota", { id: "saude" });
  assert.match(m.html(), /<h2>Rota<\/h2>/);
  assert.match(m.html(), /data-ajuda="rotahangar"/);
  m.preencher({ "hr-nome": "Saúde", "hr-peso": "2", "hr-sub-exames": "Exames" });
  m.semTrava(); m.r('FORMS_HANGAR["hangar-rota-salvar"]()');
  assert.deepEqual(m.r("__cfg"), [], "nada mudou, nada grava");
  assert.equal(m.r("folhaAtual"), null);
  m.r('abrirRota("saude")');
  m.preencher({ "hr-nome": "Saúde e corpo", "hr-peso": "3", "hr-sub-exames": "Exames de rotina" });
  m.semTrava(); m.r('FORMS_HANGAR["hangar-rota-salvar"]()');
  assert.deepEqual(m.r("__cfg"), [{ "rota.saude": { nome: "Saúde e corpo", peso: 3, ordem: 3, subs: [{ id: "exames", nome: "Exames de rotina" }] } }]);
  assert.equal(m.r("__brindes").pop(), "Rota salva.");
  m.r("__cfg.length = 0");
  m.r('abrirRota("trabalho")');
  acao(m, "hangar-rota-apagar", { id: "trabalho" });
  assert.match(m.html(), /Apagar a rota “Trabalho”\? As tarefas dela vão para “Sem rota”\./);
  assert.deepEqual(m.r("__cfg"), []);
  sim(m);
  assert.deepEqual(m.r("__cfg"), [{ "rota.trabalho": null }]);
  assert.ok(!m.r("rotas().map(r => r.id)").includes("trabalho"));
  assert.equal(m.r("folhaAtual"), null, "a folha da rota apagada fecha");
  assert.match(m.r("__brindes").pop(), /^Rota apagada/);
});

test("folha da rota e velha: grava so o que ela mudou, por cima do que outro aparelho mudou", () => {
  const m = carregar();
  m.r(`PV.cfg = { "rota.saude": ${J(SAUDE)} }; abrirRota("saude")`);
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde (outro aparelho)", peso: 1, ordem: 3, subs: [{ id: "exames", nome: "Exames" }, { id: "dente", nome: "Dentista" }] } }');
  m.preencher({ "hr-nome": "Saúde", "hr-peso": "2", "hr-sub-exames": "Exames do ano" });
  m.semTrava(); m.r('FORMS_HANGAR["hangar-rota-salvar"]()');
  assert.deepEqual(m.r("__cfg"), [{ "rota.saude": { nome: "Saúde (outro aparelho)", peso: 1, ordem: 3, subs: [{ id: "exames", nome: "Exames do ano" }, { id: "dente", nome: "Dentista" }] } }]);
});

test("folha da rota: o que esta digitado sobrevive a confirmar e a criar uma subcategoria", () => {
  const m = carregar();
  m.r(`PV.cfg = { "rota.saude": ${J(SAUDE)} }; abrirRota("saude")`);
  m.preencher({ "hr-nome": "Corpo", "hr-peso": "3", "hr-sub-exames": "Exames", "hr-nova-sub": "Dentista" });
  acao(m, "hangar-sub-nova", { id: "saude" });
  assert.match(m.html(), /id="hr-nome" value="Corpo"/);
  assert.match(m.html(), /<option value="3" selected>Alto/);
  assert.match(m.html(), /value="Dentista"/, "a subcategoria nova aparece na lista");
  assert.match(m.html(), /id="hr-nova-sub" value=""/, "o campo novo fica vazio");
  assert.deepEqual(m.r('__cfg[0]["rota.saude"]').nome, "Saúde", "criar a subcategoria nao grava o nome digitado");
});

test("apagar subcategoria so mexe no cfg", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude", sub: "exames" })] });
  m.r('PV.cfg = { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "exames", nome: "Exames" }, { id: "dentista", nome: "Dentista" }] } }');
  m.r('abrirRota("saude")');
  assert.match(m.html(), /data-acao="hangar-sub-apagar" data-id="saude" data-sub="exames"/);
  acao(m, "hangar-sub-apagar", { id: "saude", sub: "exames" });
  assert.match(m.html(), /Apagar a subcategoria “Exames”\? Os itens dela vão para “Sem subcategoria”\./);
  sim(m);
  assert.deepEqual(m.r("__cfg"), [{ "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "dentista", nome: "Dentista" }] } }]);
  assert.equal(m.r("__gravou.length"), 0, "Banco.item nunca e chamado");
  assert.equal(m.it("a").sub, "exames");
  assert.equal(m.r("folhaAtual.R.id"), "saude", "volta para a folha da rota");
  assert.ok(!m.html().includes('id="hr-sub-exames"'));
});

test("nova subcategoria na folha da rota: um cfg so, sem tocar em item; vazio e repetido nao gravam", () => {
  const m = carregar({ itens: [solto("a", { rota: "saude" })] });
  m.r(`PV.cfg = { "rota.saude": ${J(SAUDE)} }`);
  m.r('abrirRota("saude")');
  assert.match(m.html(), /data-acao="hangar-sub-nova" data-id="saude"/);
  m.preencher({ "hr-nova-sub": "  " }); acao(m, "hangar-sub-nova", { id: "saude" });
  assert.equal(m.r("__brindes").pop(), "Escreva o nome da subcategoria.");
  m.preencher({ "hr-nova-sub": "éxames" }); acao(m, "hangar-sub-nova", { id: "saude" });
  assert.deepEqual(m.r("__cfg"), []);
  m.preencher({ "hr-nova-sub": "Dentista" }); acao(m, "hangar-sub-nova", { id: "saude" });
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  assert.deepEqual(g[0]["rota.saude"].subs.map(s => s.nome), ["Exames", "Dentista"]);
  assert.deepEqual([g[0]["rota.saude"].nome, g[0]["rota.saude"].peso, g[0]["rota.saude"].ordem], ["Saúde", 2, 3]);
  assert.equal(m.r("__gravou.length"), 0);
  assert.equal(m.r("__brindes").pop(), "Subcategoria criada.");
});

test("nova rota: peso 2 e ordem depois da ultima; nome vazio nao cria", () => {
  const m = carregar();
  assert.match(m.r("telaHangar()"), /<form class="rapido" data-form="hangar-nova-rota"[^>]*><input type="text" id="hg-nova" name="n"/);
  assert.match(m.r("telaHangar()"), /<label class="rotulo" for="hg-nova">Nova rota<\/label>/);
  m.semTrava(); m.r('FORMS_HANGAR["hangar-nova-rota"]({ n: { value: "  " } })');
  assert.deepEqual(m.r("__cfg"), []);
  m.semTrava(); m.r('var __f = { n: { value: "Estudos" } }; FORMS_HANGAR["hangar-nova-rota"](__f)');
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  const [chave, obj] = Object.entries(g[0])[0];
  assert.match(chave, /^rota\./);
  assert.deepEqual([obj.nome, obj.peso, obj.ordem, obj.subs], ["Estudos", 2, 5, []]);
  assert.equal(m.r("__f.n.value"), "", "o campo limpa");
  assert.equal(m.r("__brindes").pop(), "Rota “Estudos” criada.");
  assert.equal(m.r("FORMS['hangar-nova-rota'] === FORMS_HANGAR['hangar-nova-rota']"), true);
});

/* ---------- grade de slots ---------- */
const FABRICA = [["07:00", "09:00", "Rotina pessoal", "rotina"], ["09:00", "12:00", "Rotina e agenda do trabalho", "agenda"], ["12:00", "14:30", "Escola e almoço", "tarefas"], ["14:30", "16:30", "Agenda e tarefas", "tarefas"], ["16:30", "17:00", "Rotina", "rotina"]];
/* o que a folha mostra para a grade de fabrica, com alteracoes por bloco: { k: { campo: valor } } */
function camposDaGrade(mudancas = {}, livre = "2") {
  const c = { "gr-livre": livre };
  FABRICA.forEach(([i, f, n, t], k) => Object.assign(c, { ["gr-i-" + k]: i, ["gr-f-" + k]: f, ["gr-n-" + k]: n, ["gr-t-" + k]: t }, Object.fromEntries(Object.entries(mudancas[k] || {}).map(([a, v]) => ["gr-" + a + "-" + k, v]))));
  return c;
}
const salvarGrade = m => { m.semTrava(); m.r('FORMS_HANGAR["grade-salvar"]({})'); };
const comRelogio = (opts = {}) => carregar(Object.assign({ agoraEm: AGORA }, opts));
const abrirAGrade = () => { const m = comRelogio(); m.r("abrirGrade()"); return m; };

test("grade salva so o dia que mudou", () => {
  const m = abrirAGrade();
  assert.match(m.html(), /<h2>Grade de slots<\/h2>/);
  assert.match(m.html(), /data-d="4" aria-selected="true"/, "abre no dia de hoje (quinta)");
  m.preencher(camposDaGrade());
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), [], "nada mudou, nada grava");
  m.r("abrirGrade()");
  m.preencher(camposDaGrade({ 0: { n: "Rotina da manhã" } }, "3"));
  salvarGrade(m);
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  assert.deepEqual(Object.keys(g[0]).sort(), ["grade.4", "livreSemGrade"]);
  assert.equal(g[0]["grade.4"].length, 5);
  assert.deepEqual(g[0]["grade.4"][0], { inicio: "07:00", fim: "09:00", nome: "Rotina da manhã", tipo: "rotina", contextos: [] });
  assert.deepEqual(g[0]["grade.4"][2].contextos, ["carro"]);
  assert.equal(g[0].livreSemGrade, 3);
  assert.equal(m.r("folhaAtual"), null, "salvar fecha a folha");
  assert.equal(m.r("__brindes").pop(), "Grade salva.");
  assert.ok(m.r("gradeDoDia('2026-12-10')").some(b => b.nome === "Rotina da manhã"));
  assert.equal(m.r("GRADE_DE_FABRICA[0].nome"), "Rotina pessoal", "a fabrica nunca e mexida");
});

test("copiar para os outros dias grava os dias escolhidos", () => {
  const m = abrirAGrade();
  m.preencher(camposDaGrade({ 1: { n: "Trabalho de quinta" } }));
  acao(m, "grade-copia-dia", { d: "5" });   // tira a sexta
  acao(m, "grade-copia-dia", { d: "6" });   // poe o sabado
  acao(m, "grade-copiar");
  assert.deepEqual(m.r("__cfg"), [], "copiar nao grava: so o Salvar grava");
  assert.match(m.r("__brindes[__brindes.length - 1]"), /Copiado para Seg, Ter, Qua, Sáb/);
  salvarGrade(m);
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  assert.deepEqual(Object.keys(g[0]).sort(), ["grade.1", "grade.2", "grade.3", "grade.4", "grade.6"]);
  for (const k of Object.keys(g[0])) assert.equal(g[0][k][1].nome, "Trabalho de quinta");
  assert.equal(g[0]["grade.6"].length, 5);
});

test("bloco invalido nao salva", () => {
  let m = abrirAGrade();
  m.preencher(camposDaGrade({ 3: { i: "15:00", f: "14:00" } }));
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), []);
  assert.equal(m.r("__brindes[__brindes.length - 1]"), "O bloco precisa terminar depois de começar.");
  assert.ok(m.r("folhaAtual"), "a folha continua aberta");
  m = abrirAGrade();
  m.preencher(camposDaGrade({ 1: { i: "08:00" } }));
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), []);
  assert.equal(m.r("__brindes[__brindes.length - 1]"), "Dois blocos se sobrepõem às 08:00.");
  m.preencher(camposDaGrade({}, "abc"));
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), []);
  assert.equal(m.r("__brindes[__brindes.length - 1]"), "Use um número de horas entre 0 e 24.");
});

test("bloco sem inicio ou sem fim nao salva", () => {
  for (const mud of [{ i: "" }, { f: "" }]) {
    const m = abrirAGrade();
    m.preencher(camposDaGrade({ 1: mud }));
    salvarGrade(m);
    assert.deepEqual(m.r("__cfg"), []);
    assert.equal(m.r("__brindes[__brindes.length - 1]"), "Preencha o início e o fim de cada bloco.");
    assert.ok(m.r("folhaAtual"));
  }
});

test("grade: dia vazio grava [], bloco novo e remover, contexto liga e desliga", () => {
  const m = abrirAGrade();
  m.preencher(camposDaGrade());
  acao(m, "grade-ctx", { k: "0", c: "casa" });
  assert.match(m.html(), /data-k="0" data-c="casa" aria-pressed="true"/);
  acao(m, "grade-ctx", { k: "2", c: "carro" });
  assert.match(m.html(), /data-k="2" data-c="carro" aria-pressed="false"/);
  acao(m, "grade-bloco");
  assert.match(m.html(), /id="gr-i-5" value="17:00"/);
  acao(m, "grade-remover", { k: "5" });
  acao(m, "grade-dia", { d: "6" });
  assert.match(m.html(), /data-d="6" aria-selected="true"/);
  assert.match(m.html(), /Sem grade neste dia/);
  acao(m, "grade-dia", { d: "4" });
  assert.match(m.html(), /id="gr-n-4" value="Rotina"/, "voltar ao dia mostra o que ja estava la");
  assert.equal(m.r("GRADE_DE_FABRICA[0].contextos.length"), 0, "a fabrica nunca e mexida");
  m.preencher(camposDaGrade());
  salvarGrade(m);
  const g = m.r("__cfg")[0];
  assert.deepEqual(g["grade.4"][0].contextos, ["casa"]);
  assert.deepEqual(g["grade.4"][2].contextos, [], "o bloco do carro perdeu o contexto");
  assert.equal(g["grade.4"].length, 5);
  assert.deepEqual(Object.keys(g), ["grade.4"]);
});

test("grade: o que esta digitado sobrevive a outra folha por cima (guardar)", () => {
  const m = abrirAGrade();
  m.preencher(camposDaGrade({ 0: { n: "Café" } }, "4"));
  m.r('confirmar("Teste", "Ok", () => {})');
  m.r("fecharFolha()");
  assert.match(m.html(), /id="gr-n-0" value="Café"/);
  assert.match(m.html(), /id="gr-livre"[^>]*value="4"/);
});

test("grade: nomes com HTML aparecem como texto", () => {
  const m = comRelogio();
  m.r(`PV.cfg = { "grade.4": [{ inicio: "09:00", fim: "10:00", nome: ${J(RUIM)}, tipo: "tarefas", contextos: [] }] }; abrirGrade()`);
  assert.ok(!m.html().includes("<img src=x") && m.html().includes("&lt;img"));
});

/* os campos como a folha redesenhada os mostra agora (o que esta no estado G) */
const camposDoEstado = m => {
  const c = { "gr-livre": "2" };
  m.r("folhaAtual.G.dias[folhaAtual.G.dia]").forEach((b, k) => Object.assign(c, { ["gr-i-" + k]: b.inicio, ["gr-f-" + k]: b.fim, ["gr-n-" + k]: b.nome, ["gr-t-" + k]: b.tipo }));
  return c;
};
test("grade: dois toques rapidos em Remover tiram um bloco so; em + Bloco, criam um so", () => {
  const m = abrirAGrade();
  m.preencher(camposDaGrade());
  acao(m, "grade-remover", { k: "1" });
  m.preencher(camposDoEstado(m));
  m.r('ACOES_HANGAR["grade-remover"]({ k: "1" })');  // o segundo toque de um toque duplo cai no bloco que subiu para a linha
  assert.deepEqual(m.r("folhaAtual.G.dias[4].map(b => b.nome)"), ["Rotina pessoal", "Escola e almoço", "Agenda e tarefas", "Rotina"]);
  acao(m, "grade-bloco");
  m.preencher(camposDoEstado(m));
  m.r('ACOES_HANGAR["grade-bloco"]({})');
  assert.equal(m.r("folhaAtual.G.dias[4].length"), 5);
  acao(m, "grade-remover", { k: "4" });
  assert.equal(m.r("folhaAtual.G.dias[4].length"), 4, "depois da espera, o toque vale de novo");
});

test("o Hangar e o Montar o dia abrem a grade", () => {
  const m = comRelogio();
  assert.match(m.r("telaHangar()"), /data-acao="grade-abrir">/);
  m.r("abrirDia135()");
  assert.match(m.html(), /data-acao="grade-abrir">Editar a grade/);
  m.semTrava(); m.r('ACOES["grade-abrir"]({})');
  assert.match(m.html(), /<h2>Grade de slots<\/h2>/);
  assert.ok(m.r('AJUDA.grade[1].includes("Só avisa, nunca trava")') && m.r("!!AJUDA.livregrade"));
});

test("sem nenhum local, os blocos da grade ficam sem o Onde", () => {
  const m = comRelogio();
  m.r('PV.cfg = Object.fromEntries(LOCAIS_DE_FABRICA.map(l => ["local." + l.id, null])); abrirGrade()');
  assert.ok(!m.html().includes('data-acao="grade-ctx"'));
  const c = comRelogio();
  c.r("abrirGrade()");
  assert.ok(c.html().includes('data-acao="grade-ctx"'), "com locais, continua");
});

/* ---------- locais ---------- */
const NOMES_FABRICA = { "hl-pc": "No PC", "hl-celular": "No celular", "hl-empresa": "Na empresa", "hl-rua": "Na rua", "hl-casa": "Em casa", "hl-carro": "No carro" };
const salvarLocais = m => { m.semTrava(); m.r('FORMS_HANGAR["locais-salvar"]()'); };

test("folha Locais: lista os vivos com o nome editavel, Remover, Novo local e Salvar", () => {
  const m = carregar();
  m.r('PV.cfg = { "local.carro": null, "local.rua": { nome: "Na estrada", ordem: 4 } }');
  acao(m, "locais-abrir");
  const h = m.html();
  assert.match(h, /<h2>Locais<\/h2>/);
  assert.match(h, /data-ajuda="locais"/);
  assert.match(h, /id="hl-pc" value="No PC"/);
  assert.match(h, /id="hl-rua" value="Na estrada"/);
  assert.ok(!h.includes('id="hl-carro"'));
  assert.equal((h.match(/data-acao="locais-remover"/g) || []).length, 5);
  assert.match(h, /<label class="rotulo" for="hl-novo">Novo local<\/label>/);
  assert.match(h, /data-acao="locais-novo"><svg[^]*?<\/svg>Adicionar</, "o + e um icone SVG");
  assert.match(h, />Remover</);
  assert.match(h, />Salvar</);
});

test("folha Locais: Salvar grava so os nomes que mudaram, com a ordem", () => {
  const m = carregar();
  acao(m, "locais-abrir");
  m.preencher(NOMES_FABRICA);
  salvarLocais(m);
  assert.deepEqual(m.r("__cfg"), [], "nada mudou, nada grava");
  acao(m, "locais-abrir");
  m.preencher(Object.assign({}, NOMES_FABRICA, { "hl-pc": "No computador" }));
  salvarLocais(m);
  assert.deepEqual(m.r("__cfg"), [{ "local.pc": { nome: "No computador", ordem: 1 } }]);
  assert.equal(m.r("locais()[0][1]"), "No computador");
  assert.equal(m.r("__gravou.length"), 0, "nenhum item e tocado");
  assert.equal(m.r("__brindes").pop(), "Locais salvos.");
});

test("folha Locais: nome vazio nao grava nada", () => {
  const m = carregar();
  acao(m, "locais-abrir");
  m.preencher(Object.assign({}, NOMES_FABRICA, { "hl-pc": "   ", "hl-celular": "Outro" }));
  salvarLocais(m);
  assert.deepEqual(m.r("__cfg"), []);
  assert.ok(m.r("__brindes").includes("Escreva o nome do local."));
  assert.ok(m.r("folhaAtual.L"), "a folha continua aberta");
});

test("+ Adicionar: local.<id novo> com a ordem depois do ultimo; vazio nao cria", () => {
  const m = carregar();
  acao(m, "locais-abrir");
  m.preencher({ "hl-novo": "  " });
  acao(m, "locais-novo");
  assert.deepEqual(m.r("__cfg"), []);
  assert.ok(m.r("__brindes").includes("Escreva o nome do local."));
  m.preencher(Object.assign({}, NOMES_FABRICA, { "hl-novo": "No sítio" }));
  acao(m, "locais-novo");
  const g = m.r("__cfg");
  assert.equal(g.length, 1);
  const [chave, obj] = Object.entries(g[0])[0];
  assert.match(chave, /^local\./);
  assert.deepEqual(obj, { nome: "No sítio", ordem: 7 });
  assert.equal(m.r("locais().length"), 7);
  assert.equal(m.r("locais()[6][1]"), "No sítio");
  assert.match(m.html(), /value="No sítio"/, "a folha continua aberta, com o local novo");
  assert.match(m.html(), /id="hl-novo"[^>]*value=""/);
  assert.equal(m.r("__brindes").pop(), "Local criado.");
});

test("Remover: confirma com o numero de tarefas abertas e grava null; nao mexe em tarefa", () => {
  const m = carregar({ itens: [solto("a", { contexto: "rua" }), solto("b", { contexto: "rua" }), solto("c", { contexto: "rua", feitoEm: 5 }), solto("d", { contexto: "casa" })] });
  acao(m, "locais-abrir");
  acao(m, "locais-remover", { id: "rua" });
  assert.match(m.html(), /Remover o local “Na rua”\? 2 tarefas abertas estavam nele e passam a valer como “Qualquer lugar”\./);
  assert.deepEqual(m.r("__cfg"), []);
  sim(m);
  assert.deepEqual(m.r("__cfg"), [{ "local.rua": null }]);
  assert.equal(m.r('localVivo("rua")'), false);
  assert.equal(m.r("__gravou.length"), 0);
  assert.equal(m.it("a").contexto, "rua", "a tarefa continua com o id velho");
  assert.ok(m.r("folhaAtual.L") && !m.html().includes('id="hl-rua"'), "volta para a folha dos locais, sem ele");
  // uma tarefa so, e nenhuma
  acao(m, "locais-remover", { id: "casa" });
  assert.match(m.html(), /1 tarefa aberta estava nele e passa a valer como “Qualquer lugar”\./);
  m.r("fecharFolha()");
  acao(m, "locais-remover", { id: "pc" });
  assert.match(m.html(), /Nenhuma tarefa aberta estava nele\./);
});

test("sem nenhum local, a folha mostra so o campo novo", () => {
  const m = carregar();
  m.r('PV.cfg = Object.fromEntries(LOCAIS_DE_FABRICA.map(l => ["local." + l.id, null]))');
  acao(m, "locais-abrir");
  assert.ok(!m.html().includes("locais-remover"));
  assert.match(m.html(), /Nenhum local/);
  assert.match(m.html(), /id="hl-novo"/);
});

test("Salvar com texto em Novo local cria o local no mesmo Banco.cfg, junto com os nomes mudados", () => {
  const m = carregar();
  acao(m, "locais-abrir");
  m.preencher(Object.assign({}, NOMES_FABRICA, { "hl-pc": "No computador", "hl-novo": "  No sítio " }));
  salvarLocais(m);
  const g = m.r("__cfg");
  assert.equal(g.length, 1, "uma chamada so");
  assert.deepEqual(g[0]["local.pc"], { nome: "No computador", ordem: 1 });
  const novos = Object.entries(g[0]).filter(([k]) => k !== "local.pc");
  assert.equal(novos.length, 1);
  assert.match(novos[0][0], /^local\./);
  assert.deepEqual(novos[0][1], { nome: "No sítio", ordem: 7 });
});

test("Salvar com Novo local vazio nao cria nada", () => {
  const m = carregar();
  acao(m, "locais-abrir");
  m.preencher(Object.assign({}, NOMES_FABRICA, { "hl-novo": "   " }));
  salvarLocais(m);
  assert.deepEqual(m.r("__cfg"), []);
});

test("Locais com dois aparelhos: Salvar compara com o que a folha mostrou ao abrir", () => {
  const m = carregar();
  acao(m, "locais-abrir");
  // outro aparelho renomeia o PC e cria um local
  m.r('PV.cfg = Object.assign({}, PV.cfg, { "local.pc": { nome: "Outro nome", ordem: 1 }, "local.novo": { nome: "Criado fora", ordem: 9 } })');
  m.preencher(Object.assign({}, NOMES_FABRICA, { "hl-casa": "Na casa" }));  // sem campo para "novo": a folha nunca o mostrou
  salvarLocais(m);
  assert.deepEqual(m.r("__cfg"), [{ "local.casa": { nome: "Na casa", ordem: 5 } }], "so a linha que ele mexeu; o PC do outro aparelho fica");
  assert.ok(!m.r("__brindes").includes("Escreva o nome do local."));
});

test("Remover guarda os nomes digitados e a folha volta com eles, confirmando ou nao", () => {
  const m = carregar();
  acao(m, "locais-abrir");
  m.preencher(Object.assign({}, NOMES_FABRICA, { "hl-pc": "Meu computador", "hl-novo": "Rascunho" }));
  acao(m, "locais-remover", { id: "rua" });
  assert.match(m.html(), /Remover o local/);
  sim(m);
  assert.match(m.html(), /id="hl-pc" value="Meu computador"/);
  assert.match(m.html(), /id="hl-novo"[^>]*value="Rascunho"/);
  assert.ok(!m.html().includes('id="hl-rua"'));
  acao(m, "locais-remover", { id: "casa" });
  m.r("fecharFolha()");  // Cancelar
  assert.match(m.html(), /id="hl-pc" value="Meu computador"/);
  assert.ok(m.html().includes('id="hl-casa"'));
});

/* ---------- rotinas com periodo no editor da grade ---------- */
const blocoR = (inicio, fim, nome, tipo = "tarefas") => ({ inicio, fim, nome, tipo, contextos: [] });
const semanaR = porDia => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [String(d), porDia[d] || []]));
const FERIAS = { nome: "Férias", de: "2026-12-08", ate: "2027-01-31", dias: semanaR({ 4: [blocoR("08:00", "10:00", "Praia")] }) };
const PASCOA = { nome: "Páscoa", de: "2027-03-28", ate: "2027-04-04", dias: semanaR({}) };
const abrirComRotinas = cfg => { const m = comRelogio(); m.r(`PV.cfg = ${J(cfg)}; abrirGrade()`); return m; };
/* os campos como a folha os mostra agora, na rotina escolhida (o que esta no estado G) */
const camposAtuais = (m, mud = {}) => {
  const G = m.r("folhaAtual.G"), R = G.rotina === "normal" ? null : G.rotinas[G.rotina];
  const c = { "gr-livre": String(G.livre) };
  (R ? R.dias[G.dia] : G.dias[G.dia] || []).forEach((b, k) => Object.assign(c, { ["gr-i-" + k]: b.inicio, ["gr-f-" + k]: b.fim, ["gr-n-" + k]: b.nome, ["gr-t-" + k]: b.tipo }));
  if (R) Object.assign(c, { "gr-rot-nome": R.nome, "gr-rot-de": R.de, "gr-rot-ate": R.ate });
  return Object.assign(c, mud);
};
const rotinaEscolhida = m => m.r("folhaAtual.G.rotina");

test("rotinas: abre na rotina que vale hoje; a fileira Rotina tem Normal, cada rotina com o periodo curto e + Nova rotina", () => {
  const m = abrirComRotinas({ "rotina.f": FERIAS, "rotina.p": PASCOA });
  const h = m.html();
  assert.match(h, /<span class="rotulo">Rotina<\/span><button type="button" class="ajuda" data-ajuda="rotinas"/);
  assert.match(h, /data-acao="grade-rotina" data-r="normal" aria-selected="false">Normal</);
  assert.match(h, /data-acao="grade-rotina" data-r="f" aria-selected="true">Férias · 08\/12–31\/01</);
  assert.match(h, /data-acao="grade-rotina" data-r="p" aria-selected="false">Páscoa · 28\/03–04\/04</);
  assert.match(h, /data-acao="grade-rotina-nova">\+ Nova rotina</);
  emOrdemNaTela(h, [">Normal<", ">Férias · ", ">Páscoa · ", "+ Nova rotina", 'id="gr-rot-nome"', 'data-d="4" aria-selected="true"']);
  assert.match(h, /for="gr-rot-nome">Nome<\/label><\/div><input type="text" id="gr-rot-nome" value="Férias">/);
  assert.match(h, /for="gr-rot-de">De<\/label><\/div><input type="date" id="gr-rot-de" value="2026-12-08">/);
  assert.match(h, /for="gr-rot-ate">Até<\/label><\/div><input type="date" id="gr-rot-ate" value="2027-01-31">/);
  assert.match(h, /data-acao="grade-rotina-apagar">Apagar rotina</);
  assert.match(h, /id="gr-n-0" value="Praia"/, "os blocos de quinta da rotina");
  assert.ok(!h.includes('id="gr-n-1"'));
  const n = abrirComRotinas({ "rotina.p": PASCOA });
  assert.equal(rotinaEscolhida(n), "normal", "nenhuma rotina vale hoje: abre na Normal");
  assert.match(n.html(), /data-r="normal" aria-selected="true">Normal</);
  assert.ok(!n.html().includes('id="gr-rot-nome"') && !n.html().includes("Apagar rotina"), "a Normal nao tem nome, periodo nem Apagar");
  assert.match(n.html(), /id="gr-n-0" value="Rotina pessoal"/);
  acao(n, "grade-rotina", { r: "p" });
  assert.equal(rotinaEscolhida(n), "p");
  assert.match(n.html(), /Sem grade neste dia/, "dia sem blocos na rotina");
  assert.ok(n.r("!!AJUDA.rotinas && AJUDA.rotinas[1].length > 40"));
});

test("rotinas: abrirRotina abre a grade direto na rotina; rotina que nao existe abre na de hoje", () => {
  const m = comRelogio();
  m.r(`PV.cfg = ${J({ "rotina.f": FERIAS, "rotina.p": PASCOA })}; abrirRotina("p")`);
  assert.equal(rotinaEscolhida(m), "p");
  m.r('fecharFolha(); abrirRotina("nao-existe")');
  assert.equal(rotinaEscolhida(m), "f");
});

test("rotinas: a Normal do editor nao e a rotina que vale nos proximos dias", () => {
  const m = abrirComRotinas({ "rotina.f": FERIAS });
  acao(m, "grade-rotina", { r: "normal" });
  assert.match(m.html(), /id="gr-n-0" value="Rotina pessoal"/, "a quinta da Normal e a de fabrica, nao a das Ferias");
  m.preencher(camposAtuais(m));
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), [], "abrir e salvar sem mexer nao grava nada");
});

test("rotinas: + Nova rotina nasce como copia da Normal nos 7 dias, com nome e periodo vazios", () => {
  const m = comRelogio();
  m.r(`PV.cfg = { "grade.6": [${J(blocoR("10:00", "12:00", "Feira"))}] }; abrirGrade()`);
  m.preencher(camposDaGrade({ 0: { n: "Manhã" } }));
  acao(m, "grade-rotina-nova");
  const G = m.r("folhaAtual.G"), id = G.rotina;
  assert.notEqual(id, "normal");
  const R = G.rotinas[id];
  assert.deepEqual([R.nome, R.de, R.ate], ["", "", ""]);
  assert.deepEqual(R.dias[4].map(b => b.nome), ["Manhã", "Rotina e agenda do trabalho", "Escola e almoço", "Agenda e tarefas", "Rotina"], "copia do que esta na tela da Normal");
  assert.deepEqual(R.dias[6].map(b => b.nome), ["Feira"]);
  assert.deepEqual([R.dias[0], R.dias[1].length, R.dias[5].length], [[], 5, 5]);
  const h = m.html();
  assert.match(h, new RegExp(`data-r="${id}" aria-selected="true">Sem nome<`));
  assert.match(h, /id="gr-rot-nome" value=""/);
  assert.match(h, /id="gr-rot-de" value=""/);
  assert.match(h, /id="gr-rot-ate" value=""/);
  m.r(`folhaAtual.G.rotinas["${id}"].dias[4][0].nome = "mexi na copia"`);
  assert.equal(m.r("folhaAtual.G.dias[4][0].nome"), "Manhã", "a copia nao divide blocos com a Normal");
  assert.deepEqual(m.r("__cfg"), [], "criar nao grava: so o Salvar grava");
});

test("rotinas: Salvar sem nome ou sem periodo mostra os textos exatos e nao grava", () => {
  const m = abrirAGrade();
  acao(m, "grade-rotina-nova");
  const id = rotinaEscolhida(m);
  const tenta = (nome, de, ate) => { m.preencher(camposDaGrade({}, "2")); Object.assign(m.campos, { "#gr-rot-nome": { value: nome }, "#gr-rot-de": { value: de }, "#gr-rot-ate": { value: ate } }); salvarGrade(m); return m.r("__brindes[__brindes.length - 1]"); };
  assert.equal(tenta("  ", "2026-12-20", "2027-01-31"), "Escreva o nome da rotina.");
  assert.equal(tenta("Férias", "", "2027-01-31"), "Escolha o início e o fim do período.");
  assert.equal(tenta("Férias", "2026-12-20", ""), "Escolha o início e o fim do período.");
  assert.equal(tenta("Férias", "2026-12-20", "2026-12-19"), "O período precisa terminar depois de começar.");
  assert.deepEqual(m.r("__cfg"), []);
  assert.ok(m.r("folhaAtual"), "a folha continua aberta");
  tenta("Férias", "2026-12-20", "2026-12-20");
  const g = m.r("__cfg");
  assert.equal(g.length, 1, "um dia so de periodo vale");
  assert.deepEqual(Object.keys(g[0]), ["rotina." + id]);
  assert.deepEqual([g[0]["rotina." + id].nome, g[0]["rotina." + id].de, g[0]["rotina." + id].ate], ["Férias", "2026-12-20", "2026-12-20"]);
});

test("rotinas: o erro leva o editor para a rotina e o dia com problema", () => {
  const m = abrirAGrade();
  acao(m, "grade-rotina-nova");
  const id = rotinaEscolhida(m);
  m.preencher(camposDaGrade());
  acao(m, "grade-rotina", { r: "normal" });
  m.preencher(camposDaGrade());
  salvarGrade(m);
  assert.equal(m.r("__brindes[__brindes.length - 1]"), "Escreva o nome da rotina.");
  assert.equal(rotinaEscolhida(m), id, "foi para a rotina sem nome");
  assert.match(m.html(), new RegExp(`data-r="${id}" aria-selected="true"`));
  // bloco ruim num dia que nao esta na tela, numa rotina gravada que mudou
  const f = abrirComRotinas({ "rotina.f": Object.assign({}, FERIAS, { dias: semanaR({ 4: [blocoR("08:00", "10:00", "Praia")], 1: [blocoR("15:00", "14:00", "Ruim")] }) }) });
  f.preencher(camposAtuais(f, { "gr-rot-nome": "Férias das crianças" }));
  acao(f, "grade-rotina", { r: "normal" });
  f.preencher(camposAtuais(f));
  salvarGrade(f);
  assert.equal(f.r("__brindes[__brindes.length - 1]"), "O bloco precisa terminar depois de começar.");
  assert.deepEqual([rotinaEscolhida(f), f.r("folhaAtual.G.dia")], ["f", 1]);
  assert.match(f.html(), /data-d="1" aria-selected="true"/);
  assert.deepEqual(f.r("__cfg"), []);
  // a rotina que nao mudou nao e conferida nem gravada
  const s = abrirComRotinas({ "rotina.f": Object.assign({}, FERIAS, { dias: semanaR({ 1: [blocoR("15:00", "14:00", "Ruim")] }) }) });
  acao(s, "grade-rotina", { r: "normal" });
  s.preencher(camposAtuais(s, { "gr-livre": "3" }));
  salvarGrade(s);
  assert.deepEqual(s.r("__cfg"), [{ livreSemGrade: 3 }]);
});

test("rotinas: Normal e rotina mudadas gravam grade.<dia> so dos dias mudados e a rotina inteira, num Banco.cfg so", () => {
  const m = abrirComRotinas({ "rotina.f": FERIAS, "rotina.p": PASCOA });
  assert.equal(rotinaEscolhida(m), "f");
  m.preencher(camposAtuais(m, { "gr-rot-nome": " Férias das crianças ", "gr-n-0": "Praia e sol" }));
  acao(m, "grade-dia", { d: "6" });
  acao(m, "grade-bloco");
  m.preencher(camposAtuais(m, { "gr-n-0": "" }));
  acao(m, "grade-rotina", { r: "normal" });
  assert.ok(!m.html().includes('id="gr-rot-nome"'));
  acao(m, "grade-dia", { d: "4" });
  m.preencher(camposDaGrade({ 0: { n: "Manhã" } }));
  salvarGrade(m);
  const g = m.r("__cfg");
  assert.equal(g.length, 1, "um Banco.cfg so");
  assert.deepEqual(Object.keys(g[0]).sort(), ["grade.4", "rotina.f"], "a Pascoa, sem mudanca, nao e gravada");
  assert.equal(g[0]["grade.4"][0].nome, "Manhã");
  assert.deepEqual(g[0]["rotina.f"], {
    nome: "Férias das crianças", de: "2026-12-08", ate: "2027-01-31",
    dias: semanaR({ 4: [blocoR("08:00", "10:00", "Praia e sol")], 6: [blocoR("09:00", "10:00", "Tarefas")] }),
  }, "os 7 dias, com o nome padrao no bloco sem nome");
  assert.equal(m.r("folhaAtual"), null);
  assert.equal(m.r('gradeDoDia("2026-12-12")[0].nome'), "Tarefas", "o sabado das ferias ja vale");
  // abrir de novo e salvar sem mexer nao grava nada
  m.r("abrirGrade()");
  assert.equal(rotinaEscolhida(m), "f");
  m.preencher(camposAtuais(m));
  salvarGrade(m);
  assert.equal(m.r("__cfg").length, 1);
});

test("rotinas: Apagar rotina marca, a pilula diz (apagar ao salvar) com Manter; Salvar grava null; Cancelar nao grava", () => {
  const m = abrirComRotinas({ "rotina.f": FERIAS, "rotina.p": PASCOA });
  acao(m, "grade-rotina-apagar");
  let h = m.html();
  assert.match(h, /data-r="f" aria-selected="true">Férias · 08\/12–31\/01 \(apagar ao salvar\)</);
  assert.match(h, /data-acao="grade-rotina-manter">Manter</);
  assert.ok(!h.includes("grade-rotina-apagar") && !h.includes('id="gr-n-0"'), "a rotina marcada nao mostra os blocos");
  assert.deepEqual(m.r("__cfg"), [], "marcar nao grava");
  acao(m, "grade-rotina-manter");
  h = m.html();
  assert.ok(!h.includes("(apagar ao salvar)") && h.includes(">Apagar rotina<") && h.includes('id="gr-n-0" value="Praia"'), "Manter desfaz");
  acao(m, "grade-rotina-apagar");
  m.preencher({ "gr-livre": "2" });
  salvarGrade(m);
  assert.deepEqual(m.r("__cfg"), [{ "rotina.f": null }]);
  assert.deepEqual(m.r("rotinas().map(r => r.id)"), ["p"]);
  // Cancelar: nada
  const c = abrirComRotinas({ "rotina.f": FERIAS });
  c.preencher(camposAtuais(c, { "gr-rot-nome": "Outro nome" }));
  acao(c, "grade-rotina-apagar");
  c.r("fecharFolha()");
  assert.deepEqual(c.r("__cfg"), []);
  // rotina nova marcada: some sem gravar nada e nao pede nome
  const n = abrirAGrade();
  acao(n, "grade-rotina-nova");
  acao(n, "grade-rotina-apagar");
  n.preencher({ "gr-livre": "2" });
  salvarGrade(n);
  assert.deepEqual(n.r("__cfg"), []);
  assert.equal(n.r("folhaAtual"), null);
});

test("rotinas: dois toques rapidos em + Nova rotina criam uma so; em Apagar rotina, nao caem no Manter", () => {
  const m = abrirAGrade();
  acao(m, "grade-rotina-nova");
  m.r('ACOES_HANGAR["grade-rotina-nova"]({})');
  assert.equal(m.r("Object.keys(folhaAtual.G.rotinas).length"), 1);
  const f = abrirComRotinas({ "rotina.f": FERIAS });
  acao(f, "grade-rotina-apagar");
  f.r('ACOES_HANGAR["grade-rotina-manter"]({})');
  assert.match(f.html(), /\(apagar ao salvar\)/, "o segundo toque nao desfaz");
  acao(f, "grade-rotina-manter");
  f.r('ACOES_HANGAR["grade-rotina-apagar"]({})');
  assert.ok(!f.html().includes("(apagar ao salvar)"));
});

/* No PC o Chromium manda um change a cada tecla num campo de data: o aviso de cruzamento e o periodo na pilula acompanham,
   mas a folha nao e refeita (o campo em que ele digita seria trocado e a tecla seguinte se perderia). */
test("rotinas: digitar De (um change por tecla) refaz so o aviso e o periodo da pilula; a segunda tecla cai no campo", () => {
  const NATAL = { nome: "Natal", de: "2026-12-20", ate: "2026-12-26", dias: semanaR({}) };
  const m = abrirComRotinas({ "rotina.f": FERIAS, "rotina.n": NATAL });
  m.r("var __refez = 0; { const real = redesenharFolha; redesenharFolha = function () { __refez++; return real.apply(this, arguments); }; }");
  assert.match(m.html(), /<div class="trecho" id="gr-rot-avisos"><p class="aviso-rotina">Cruza com “Natal”/);
  m.preencher(camposAtuais(m, { "gr-rot-de": "2026-12-27", "gr-rot-ate": "2027-01-31" }));
  m.r(`var __pilulas = [{ dataset: { r: "normal" }, innerHTML: "Normal" }, { dataset: { r: "f" }, innerHTML: "" }, { dataset: { r: "n" }, innerHTML: "Natal" }];
    document.querySelectorAll = s => (s === '#folha [data-acao="grade-rotina"]' ? __pilulas : []);`);
  const tecla = valor => {
    if (m.r("__refez") === 0) m.campos["#gr-rot-ate"] = { value: valor };
    m.noDocumento("change", { target: { id: "gr-rot-ate", value: valor } });
  };
  tecla("2027-01-03");
  tecla("2027-01-30");
  assert.deepEqual([m.r('folhaAtual.G.rotinas.f.ate'), m.r("__refez")], ["2027-01-30", 0]);
  assert.equal(m.el("gr-rot-avisos").innerHTML, "", "de 27/12 em diante nao cruza mais com o Natal");
  assert.deepEqual(m.r("__pilulas.map(p => p.innerHTML)"), ["Normal", "Férias · 27/12–30/01", "Natal"], "so a pilula da rotina escolhida muda");
});

test("rotinas: o aviso de cruzamento aparece, com quem vale no trecho em comum, e o salvar nao e recusado", () => {
  const NATAL = { nome: "Natal", de: "2026-12-20", ate: "2026-12-26", dias: semanaR({}) };
  const m = abrirComRotinas({ "rotina.f": FERIAS, "rotina.n": NATAL, "rotina.p": PASCOA });
  assert.equal(rotinaEscolhida(m), "f");
  assert.match(m.html(), /Cruza com “Natal”: no trecho em comum vale “Natal”\./);
  m.preencher(camposAtuais(m));
  acao(m, "grade-rotina", { r: "n" });
  assert.match(m.html(), /Cruza com “Férias”: no trecho em comum vale “Natal”\./);
  m.preencher(camposAtuais(m, { "gr-rot-de": "2026-12-01" }));
  acao(m, "grade-rotina", { r: "f" });
  assert.match(m.html(), /Cruza com “Natal”: no trecho em comum vale “Férias”\./, "o aviso usa o que esta digitado");
  m.preencher(camposAtuais(m));
  acao(m, "grade-rotina", { r: "p" });
  assert.ok(!m.html().includes("Cruza com"));
  m.preencher(camposAtuais(m));
  acao(m, "grade-rotina", { r: "normal" });
  assert.ok(!m.html().includes("Cruza com"));
  m.preencher(camposAtuais(m));
  salvarGrade(m);
  assert.deepEqual(Object.keys(m.r("__cfg")[0]), ["rotina.n"]);
  assert.equal(m.r('__cfg[0]["rotina.n"].de'), "2026-12-01");
});

test("rotinas: as abas, + Bloco, Remover e Copiar agem dentro da rotina escolhida", () => {
  const m = abrirComRotinas({ "rotina.f": FERIAS });
  m.preencher(camposAtuais(m));
  acao(m, "grade-bloco");
  assert.match(m.html(), /id="gr-i-1" value="10:00"/);
  m.preencher(camposAtuais(m));
  acao(m, "grade-copiar");
  assert.match(m.r("__brindes[__brindes.length - 1]"), /Copiado para Seg, Ter, Qua, Sex/);
  const G = m.r("folhaAtual.G");
  for (const d of [1, 2, 3, 4, 5]) assert.deepEqual(G.rotinas.f.dias[d].map(b => b.nome), ["Praia", "Tarefas"], "dia " + d);
  assert.deepEqual(G.dias, {}, "a Normal nem foi carregada");
  acao(m, "grade-dia", { d: "1" });
  m.preencher(camposAtuais(m));
  acao(m, "grade-remover", { k: "0" });
  assert.deepEqual(m.r("folhaAtual.G.rotinas.f.dias[1].map(b => b.nome)"), ["Tarefas"]);
  m.preencher(camposAtuais(m));
  acao(m, "grade-ctx", { k: "0", c: "casa" });
  m.preencher(camposAtuais(m));
  salvarGrade(m);
  const g = m.r("__cfg");
  assert.deepEqual(Object.keys(g[0]), ["rotina.f"], "nenhuma grade.<dia> da Normal");
  assert.deepEqual(g[0]["rotina.f"].dias["1"], [Object.assign(blocoR("10:00", "11:00", "Tarefas"), { contextos: ["casa"] })]);
  assert.equal(g[0]["rotina.f"].dias["5"].length, 2);
  assert.deepEqual(g[0]["rotina.f"].dias["6"], []);
});

test("rotinas: nomes com HTML aparecem como texto no editor e no Hangar", () => {
  const cfg = { "rotina.f": Object.assign({}, FERIAS, { nome: RUIM }), "rotina.n": { nome: RUIM, de: "2026-12-20", ate: "2026-12-26", dias: semanaR({}) } };
  const m = abrirComRotinas(cfg);
  for (const h of [m.html(), m.r("telaHangar()")]) assert.ok(!h.includes("<img src=x") && h.includes("&lt;img"));
});

test("mudar De ou Ate refaz o aviso de cruzamento sem perder o digitado", () => {
  const NATAL = { nome: "Natal", de: "2026-12-20", ate: "2026-12-26", dias: semanaR({}) };
  const m = abrirComRotinas({ "rotina.f": FERIAS, "rotina.n": NATAL, "rotina.p": PASCOA });
  acao(m, "grade-rotina", { r: "p" });
  assert.ok(!m.html().includes("Cruza com"));
  const antes = m.html();
  m.preencher(camposAtuais(m, { "gr-rot-nome": "Páscoa nova", "gr-rot-de": "2026-12-21", "gr-rot-ate": "2026-12-24" }));
  m.r('mudouPeriodoDaRotina({ id: "gr-rot-de" })');
  assert.match(m.el("gr-rot-avisos").innerHTML, /Cruza com “Natal”/);
  assert.equal(m.html(), antes, "a folha nao e refeita: os campos ficam como ele os deixou");
  assert.equal(m.r("folhaAtual.G.rotinas.p.nome"), "Páscoa nova", "o digitado foi para o estado");
});

/* ---------- registro e ajuda ---------- */
test("Hangar: as acoes e os formularios estao registrados com os nomes do 3.0, e todo '?' tem explicacao", () => {
  const m = comRelogio({ planos: [{ id: "p", destino: "P", escalas: [esc("e1")] }], itens: [{ id: "s", titulo: "S", depois: true }, solto("a", { rota: "saude" })] });
  for (const k of m.r("Object.keys(ACOES_HANGAR)")) assert.equal(m.r(`ACOES[${J(k)}] === ACOES_HANGAR[${J(k)}]`), true, k);
  for (const k of m.r("Object.keys(FORMS_HANGAR)")) assert.equal(m.r(`FORMS[${J(k)}] === FORMS_HANGAR[${J(k)}]`), true, k);
  for (const k of ["grade-abrir", "locais-abrir", "locais-remover", "locais-novo", "grade-dia", "grade-rotina", "grade-rotina-nova", "grade-rotina-apagar", "grade-rotina-manter",
    "grade-bloco", "grade-remover", "grade-ctx", "grade-copia-dia", "grade-copiar", "hangar-rota", "hangar-rota-apagar", "hangar-sub-nova", "hangar-sub-apagar", "passos-parados", "hg-rotina", "hg-arquivo"])
    assert.equal(m.r(`typeof ACOES_HANGAR[${J(k)}]`), "function", k);
  for (const k of ["grade-salvar", "locais-salvar", "hangar-rota-salvar", "hangar-nova-rota"]) assert.equal(m.r(`typeof FORMS_HANGAR[${J(k)}]`), "function", k);
  m.r(`PV.cfg = { "rotina.f": ${J({ nome: "Férias", de: "2026-12-08", ate: "2027-01-31", dias: {} })} }`);
  const telas = [m.r("telaHangar()")];
  for (const abrir of ["abrirGrade()", 'abrirRota("saude")', "abrirLocais()", "abrirPassosParados()"]) { m.r("fecharTodasAsFolhas(); " + abrir); telas.push(m.html()); }
  for (const h of telas) for (const [, k] of h.matchAll(/data-ajuda="([^"]+)"/g)) assert.ok(m.r(`Array.isArray(AJUDA[${J(k)}]) && AJUDA[${J(k)}][1].length > 40`), k);
  for (const h of telas) assert.ok(!/\p{Extended_Pictographic}/u.test(h), "sem emoji");
});

test("equilibrio das rotas: a mae no arquivo com os passos no arquivo voa 0 e os passos, os proprios", () => {
  const dia = 864e5, feita = (id, mais = {}) => solto(id, Object.assign({ feitoEm: AGORA - dia, rota: "saude", lista: "feito" }, mais));
  const m = carregar({ agoraEm: AGORA, itens: [] });
  m.r(`PV.arquivo = [${J(feita("m"))}, ${J(feita("a", { pai: "m", ordem: 0, milhas: 500 }))}, ${J(feita("b", { pai: "m", ordem: 1 }))}]`);
  assert.equal(m.r("equilibrioDasRotas()").find(x => x.id === "saude").milhas, 550);
});
