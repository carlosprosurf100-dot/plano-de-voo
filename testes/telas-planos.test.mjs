// A aba Planos (src/telas-planos.js): Voos · Destinos · Processos · Hangar, a tela do plano (mapa, escalas numa linha do
// tempo, tempestades, diario, de onde veio, a vez, pousar, apagar) e as folhas dela. As assercoes de tela do 3.0
// (telas-planos.test.mjs) vem para ca com os nomes de sempre; as da Ficha e do Virar tarefa ja moram em ficha.test e
// folhas-tarefa.test, e as do Hangar e da revisao sao das Tasks 10 e 13.
import assert from "node:assert/strict";
import test from "node:test";
import { PLANO, RUIM, carregar, esc } from "./apoio-telas.mjs";

const J = JSON.stringify;
const toque = (m, nome, dados = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(dados)})`); };
const sim = m => { m.semTrava(); m.r('ACOES["confirmar-ok"]({})'); };
const tela = (m, id) => m.r(`telaPlano(PV.planos.get(${J(id)}))`);
const lista = (m, sub) => m.r(`T.planoAberto = null; T.subs.planos = ${J(sub)}; telaPlanos()`);
const emOrdemNaTela = (h, textos) => { let i = -1; for (const t of textos) { const k = h.indexOf(t, i + 1); assert.ok(k > i, "fora de ordem ou faltando: " + t); i = k; } };
/* a celebracao: o nivel, o texto e quantas gravacoes ja tinham sido feitas quando ela veio */
const espiar = m => m.r('var __celebrou = []; celebrar = (n, o) => { __celebrou.push([n, (o && o.texto) || "", __gravou.length]); }');
const linhaDoTempo = h => /<ol class="linha-tempo">([\s\S]*?)<\/ol>/.exec(h)[1];

/* ---------- a aba ---------- */
test("aba Planos: na posicao 4, com Voos, Destinos, Processos e Hangar em pilulas; Processos e Hangar so quando existem", () => {
  const m = carregar({ planos: [PLANO] });
  assert.ok(m.r('ABAS.some(a => a.rota === "planos" && a.nome === "Planos" && a.ordem === 4)'));
  assert.equal(m.r("TELAS.planos === telaPlanos"), true);
  const h = lista(m, "voos");
  for (const [v, nome] of [["voos", "Voos"], ["destinos", "Destinos"], ["processos", "Processos"], ["hangar", "Hangar"]])
    assert.match(h, new RegExp(`data-acao="planos-sub" data-v="${v}" aria-pressed="${v === "voos"}">${nome}<`));
  assert.match(h, /data-ajuda="planossubs"/);
  toque(m, "planos-sub", { v: "processos" });
  assert.equal(m.r("T.subs.planos"), "processos");
  if (m.r("typeof telaProcessos") !== "function") assert.match(m.r("telaPlanos()"), /class="vazio"/);
  m.r('var telaProcessos = () => "<p>PROC-T11</p>"');
  assert.match(m.r("telaPlanos()"), /PROC-T11/);
  toque(m, "planos-sub", { v: "hangar" });
  if (m.r("typeof telaHangar") !== "function") assert.match(m.r("telaPlanos()"), /class="vazio"/);
  m.r('var telaHangar = () => "<p>HANGAR-T10</p>"');
  assert.match(m.r("telaPlanos()"), /HANGAR-T10/);
  toque(m, "planos-sub", { v: "pousados" });  // o "Pousados" do 3.0, de um link velho
  assert.equal(m.r("T.subs.planos"), "voos");
});

test("cartao do voo: ceu mini, progresso, proxima acao aberta (a tarefa antes do passo); as cores do mapa sao os tokens", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { tempestades: [{ id: "t", nome: "Chuva", escala: "e1", resolvida: false }] }), { id: "ok", destino: "Pousado", estado: "pousou" }],
    itens: [{ id: "s", titulo: "Passo um" }, { id: "t", titulo: "Ligar para o fornecedor", lista: "proximas" }, { id: "f", titulo: "Feita antes", lista: "proximas", feitoEm: 5 }] });
  const h = m.r('cartaoPlano(PV.planos.get("p"))');
  assert.match(h, /^<button type="button" class="plano-cartao" data-acao="abrir-plano" data-id="p">/);
  assert.match(h, /<span class="ceu-mini"><svg/);
  assert.match(h, /class="anel"/);
  assert.match(h, /Próxima ação<\/span>Ligar para o fornecedor/);
  assert.match(h, /0\/2 escalas/);
  const mini = m.r('miniRota(PV.planos.get("p"))');
  assert.ok(!/style=|#[0-9a-f]{3,6}\b/i.test(mini), "so tokens, nenhum estilo solto");
  assert.match(mini, /stroke="var\(--rota\)" stroke-width="2" stroke-dasharray="4 5" opacity="\.8"/, "a rota que falta, a 0,8: acima de 3:1 contra o ceu");
  assert.match(mini, /class="etq amb pl-risco">1 tempestade</);
  const p = m.r('cartaoPlano(PV.planos.get("ok"))');
  assert.ok(!p.includes("Próxima ação") && p.includes('<span class="etq ver">pousou</span>'));
  assert.ok(!m.r('cartaoPlano(PV.planos.get("p"))').includes("Crescer"), "o rumo antigo nao aparece");
});

test("Voos: rascunhos, depois os voos no ar com quem chega recuado (arvore de convergencia), pousados recolhidos; destino final fica em Destinos", () => {
  const m = carregar({ planos: [
    { id: "pai", destino: "Plano Pai", escalas: [esc("e1")] }, { id: "filho", destino: "Plano Filho", chega: [{ plano: "pai", escala: "e1" }] }, { id: "neto", destino: "Plano Neto", chega: [{ plano: "filho", escala: null }] },
    { id: "r", destino: "Meu rascunho", estado: "rascunho", chega: [{ plano: "pai", escala: "e1" }, { plano: "filho", escala: null }] }, { id: "ok", destino: "Ja pousou", estado: "pousou", chega: [{ plano: "pai", escala: "e1" }] },
    { id: "x", destino: "Circulo X", chega: [{ plano: "y", escala: null }] }, { id: "y", destino: "Circulo Y", chega: [{ plano: "x", escala: null }] },
    { id: "f", destino: "Meta final", final: true, rota: "saude" }, { id: "vf", destino: "Voo da meta", chega: [{ plano: "f", escala: null }] }] });
  const h = lista(m, "voos");
  emOrdemNaTela(h, ['data-acao="novo-plano"', "Rascunhos", "Meu rascunho", "Plano Pai", "Plano Filho", "Plano Neto", "Pousados", "Ja pousou"]);
  assert.equal(h.split("Meu rascunho").length, 2);
  assert.match(h, /data-acao="voo-abrir" data-id="r"[^>]*>Continuar/);
  assert.match(h, /data-acao="rascunho-apagar" data-id="r"/);
  assert.match(h, /class="recuo" style="--nivel:1">[\s\S]*Plano Filho[\s\S]*class="recuo" style="--nivel:2">[\s\S]*Plano Neto/);
  assert.ok(h.includes("Circulo X") && h.includes("Circulo Y"), "todo plano em voo aparece, ate em circulo");
  assert.match(h, /<details class="dobra" id="pl-pousados">/, "os pousados ficam recolhidos");
  assert.ok(!h.includes('data-acao="abrir-plano" data-id="f"'), "o destino final mora em Destinos");
  assert.match(h, /Voo da meta[\s\S]*chega em “Meta final”/, "o voo que chega num destino final aparece em Voos, dizendo onde chega");
  assert.match(lista(carregar(), "voos"), /Nenhum voo no ar/);
});

test("Destinos: os destinos finais agrupados por rota, sem rota no fim, com os voos recuados; Novo destino final", () => {
  const { r } = carregar({ planos: [
    { id: "n", destino: "Plano comum", criado: 1 },
    { id: "f1", destino: "Meta saude", final: true, rota: "saude", criado: 2 },
    { id: "f2", destino: "Meta trabalho", final: true, rota: "trabalho", criado: 3 },
    { id: "f3", destino: "Meta solta", final: true, criado: 4 },
    { id: "f4", destino: "Meta rota apagada", final: true, rota: "rota-sumiu", criado: 5 },
    { id: "v", destino: "Voo da saude", chega: [{ plano: "f1", escala: null }], criado: 6 },
  ] });
  const h = r('T.planoAberto = null; T.subs.planos = "destinos"; telaPlanos()'), pos = t => h.indexOf(t);
  assert.ok([pos("Meta trabalho"), pos("Meta saude"), pos("Meta solta")].every(x => x >= 0) && pos("Plano comum") < 0);
  assert.ok(pos("Meta trabalho") < pos("Meta saude") && pos("Meta saude") < pos("Meta solta"), "rotas na ordem, sem rota no fim");
  assert.ok(pos(">Trabalho<") < pos("Meta trabalho") && pos(">Saúde<") < pos("Meta saude") && pos(">Sem rota<") < pos("Meta solta"));
  assert.ok(pos("Meta rota apagada") > pos(">Sem rota<"), "rota apagada vale como sem rota");
  assert.ok(pos("Voo da saude") > pos("Meta saude") && pos("Voo da saude") < pos("Meta solta"), "o voo que chega aparece recuado, logo abaixo");
  assert.match(h, /data-acao="novo-destino-final"/);
  assert.match(carregar().r('T.subs.planos = "destinos"; telaPlanos()'), /data-acao="novo-destino-final"[\s\S]*Nenhum destino final/);
});

test("apagar rascunho pela lista pede confirmacao; um rascunho aberto na tela mostra a lista", () => {
  const m = carregar({ planos: [{ id: "r", destino: "Meu rascunho", estado: "rascunho" }], itens: [{ id: "s", plano: "r", escala: null }] });
  m.r('T.planoAberto = "r"; T.subs.planos = "voos"');
  assert.match(m.r("telaPlanos()"), /Rascunhos/);
  toque(m, "rascunho-apagar", { id: "r" });
  assert.ok(m.pl("r"));
  sim(m);
  assert.deepEqual([m.pl("r"), m.it("s"), m.r("__brindes").pop()], [undefined, undefined, "Rascunho apagado."]);
});

test("listas: nomes com HTML aparecem como texto em Voos e em Destinos", () => {
  const m = carregar({ planos: [{ id: "a", destino: RUIM, rumo: RUIM, escalas: [esc("e1", { nome: RUIM })] }, { id: "b", destino: RUIM, chega: [{ plano: "a", escala: "e1" }] },
    { id: "r", destino: RUIM, estado: "rascunho", chega: [{ plano: "a", escala: "e1" }] }, { id: "f", destino: RUIM, final: true }], itens: [{ id: "t", titulo: RUIM, lista: "proximas", plano: "a" }] });
  for (const sub of ["voos", "destinos"]) {
    const h = lista(m, sub);
    assert.ok(!h.includes("<img src=x") && h.includes("&lt;img"), sub);
  }
});

/* ---------- abrir e fechar o plano ---------- */
test("abrir um plano em voo mostra a tela dele; Planos volta a lista; rascunho abre o assistente", () => {
  const m = carregar({ planos: [PLANO, { id: "r", destino: "Rasc", estado: "rascunho" }] });
  toque(m, "abrir-plano", { id: "p" });
  assert.deepEqual([m.r("T.rota"), m.r("T.planoAberto"), m.r("folhaAtual")], ["planos", "p", null]);
  assert.match(m.r("telaPlanos()"), /<h2 class="pl-destino">Plano P<\/h2>/);
  assert.match(m.r("telaPlanos()"), /data-acao="fechar-plano"/);
  toque(m, "fechar-plano");
  assert.equal(m.r("T.planoAberto"), null);
  assert.match(m.r("telaPlanos()"), /data-acao="planos-sub"/);
  toque(m, "abrir-plano", { id: "r" });
  assert.deepEqual([m.r("folhaAtual.W.p.id"), m.r("T.planoAberto")], ["r", null]);
  m.r("fecharFolha()");
  toque(m, "abrir-plano", { id: "sumiu" });
  assert.equal(m.r("__brindes").pop(), "Este plano não existe mais.");
});

/* ---------- a tela do plano ---------- */
test("a tela mostra tudo na ordem; defeito 7: item sem escala ou de escala apagada aparece", () => {
  const m = carregar({
    planos: [{ id: "pai", destino: "Plano Pai", escalas: [esc("x1", { nome: "Escala do pai" })] }, Object.assign({ chega: [{ plano: "pai", escala: "x1" }], origem: "o" }, PLANO, { tempestades: [], diario: [] }),
      { id: "v1", destino: "Voo na escala", chega: [{ plano: "p", escala: "e2" }] }, { id: "v2", destino: "Voo no destino", estado: "rascunho", chega: [{ plano: "p", escala: null }] }],
    itens: [{ id: "s1", titulo: "Passo da um" }, { id: "solto", titulo: "Sem nenhuma", escala: null }, { id: "apagada", titulo: "De escala apagada", escala: "sumiu" },
      { id: "o", titulo: "Item original", lista: "origem", escala: null, antes: {} }],
  });
  const h = tela(m, "p");
  emOrdemNaTela(h, ["Chega em “Escala do pai”", "De onde veio", "Item original", 'id="mapa"', '<ol class="linha-tempo">', "Escala e1", "Passo da um", "Escala e2", "Voo na escala",
    'class="lt-destino', "Voo no destino", "Sem escala", "Sem nenhuma", "De escala apagada", "Tempestades", "Diário de bordo"]);
  assert.equal(h.split("Item original").length, 2, "o item de origem aparece uma vez so");
  assert.match(h, /data-form="passo-escala" data-escala="e1"/);
  assert.match(h, /data-acao="outro-plano" data-escala="e2"/);
  assert.match(h, /data-acao="outro-plano" data-escala=""/);
  assert.match(h, /data-acao="voo-desligar" data-id="v1" data-de="p" data-escala="e2"/);
  const limpo = carregar({ planos: [PLANO] });
  for (const t of ["De onde veio", "Sem escala", "Chega em"]) assert.ok(!tela(limpo, "p").includes(t), t);
});

test("linha do tempo: cada escala com o numero (ou o check), os passos e tarefas dela, a da vez marcada, e o destino no fim", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { escalas: [esc("e1", { feita: true }), esc("e2"), esc("e3")] })],
    itens: [{ id: "a", titulo: "Passo do e2", escala: "e2" }, { id: "b", titulo: "Tarefa do e3", lista: "proximas", escala: "e3" }] });
  const lt = linhaDoTempo(tela(m, "p"));
  emOrdemNaTela(lt, ['class="lt-escala feita" id="escala-e1"', "Escala e1", 'class="lt-escala vez" id="escala-e2"', "Escala e2", "Passo do e2", 'id="escala-e3"', "Tarefa do e3", 'class="lt-destino"', "Plano P"]);
  assert.equal(lt.split('class="lt-escala').length - 1, 3);
  assert.match(lt, /data-acao="escala-feita" data-plano="p" data-id="e1" aria-label="Reabrir a escala 1"/);
  assert.match(lt, /data-acao="escala-feita" data-plano="p" data-id="e2" aria-label="Concluir a escala 2">2</);
  assert.match(lt, /data-acao="virar-tarefa" data-id="a"/, "o passo vira tarefa dali mesmo");
  assert.match(lt, /data-acao="concluir" data-id="b"/, "a tarefa conclui pela ficha de lista");
  assert.match(lt, /<div class="ficha" data-id="b" data-deslizar>/, "a tarefa aberta desliza");
  assert.match(lt, /<div class="ficha passo" data-id="a">/, "o passo nao desliza: o menu rapido lhe poria data");
  assert.match(lt, /<input type="text" name="t" id="passo-e2"[^>]*aria-label="Novo passo desta escala"/);
  assert.ok(lt.indexOf('data-ajuda="convergencia"') > 0);
  assert.match(tela(m, "p"), /<form class="rapido" data-form="escala"/, "nova escala logo abaixo da linha do tempo");
});

test("De onde veio: notas, links, fotos, datas e de quem espera; abre a Ficha; item apagado avisa", () => {
  const m = carregar({ planos: [Object.assign({ origem: "o" }, PLANO)],
    itens: [{ id: "o", titulo: "Original", lista: "aguardando", escala: null, nota: "linha um\nver https://exemplo.com/a", fotos: ["foto9"], quem: "Ana", quando: "2099-01-01T10:00", dia: "2099-01-05" }] });
  const h = m.r('blocoDeOndeVeio(PV.planos.get("p"))');
  for (const t of ['data-acao="editar" data-id="o"', "linha um", 'href="https://exemplo.com/a"', 'data-foto="foto9"', "de Ana", "01/01/99 10:00", "dia 05/01/99", "em Aguardando"]) assert.ok(h.includes(t), t);
  assert.equal(h.split("foto9").length, 2, "a foto aparece uma vez, no bloco de anexos");
  m.r('PV.itens.delete("o")');
  assert.match(m.r('blocoDeOndeVeio(PV.planos.get("p"))'), /foi apagado ou está no Lixo/);
});

test("estimativa: vazia, futura e passada, sem cor de alerta; placa fala em estimativa", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { data: "2020-03-01", escalas: [esc("e1"), esc("e2", { data: "2099-01-15" }), esc("e3", { data: "2020-01-15" })] })] });
  const h = tela(m, "p");
  assert.match(h, /data-acao="escala-editar" data-id="e1"[^>]*>pôr estimativa/);
  assert.match(h, /estimativa 15\/01\/99</);
  assert.match(h, /<button type="button" class="est"[^>]*>estimativa 15\/01\/20, já passou</);
  assert.match(h, /ESTIMATIVA PASSOU/);
  assert.ok(!/TURBUL|PRAZO/.test(h));
});

test("editar a escala: muda so o que ele mudou, e pode tirar a estimativa", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { escalas: [esc("e1", { data: "2099-01-15" }), esc("e2")] })] });
  toque(m, "escala-editar", { plano: "p", id: "e1" });
  assert.match(m.html(), /<label class="rotulo" for="es-nome">Nome<\/label>/);
  m.r('PV.planos.get("p").escalas[0].nome = "Mudou no celular"');
  m.preencher({ "es-nome": "Escala e1", "es-data": "" });
  m.r('FORMS_PLANOS["escala-salvar"]({})');
  assert.deepEqual(m.pl("p").escalas[0], { id: "e1", nome: "Mudou no celular", feita: false });
  m.r('abrirEscala("p", "e1")');
  m.preencher({ "es-nome": " Novo nome ", "es-data": "2099-02-01" });
  m.r('FORMS_PLANOS["escala-salvar"]({})');
  assert.deepEqual(m.pl("p").escalas[0], { id: "e1", nome: "Novo nome", feita: false, data: "2099-02-01" });
  m.r('abrirEscala("p", "e2"); PV.planos.get("p").escalas.pop()');
  m.preencher({ "es-nome": "X", "es-data": "" });
  m.r('FORMS_PLANOS["escala-salvar"]({})');
  assert.deepEqual([m.pl("p").escalas.length, m.r("__brindes").pop(), m.r("folhaAtual")], [1, "Esta escala não existe mais.", null]);
});

test("Esperando so no trecho da vez; novo passo cria passo, e nao tarefa; nova escala entra no fim", () => {
  const voos = [{ id: "v1", destino: "Voo um", chega: [{ plano: "p", escala: "e1" }] }, { id: "v2", destino: "Voo dois", chega: [{ plano: "p", escala: "e2" }] }];
  const m = carregar({ planos: [PLANO, ...voos] });
  assert.match(tela(m, "p"), /Esperando “Voo um”/);
  assert.ok(!tela(m, "p").includes("Esperando “Voo dois”"));
  m.r('PV.planos.get("p").escalas.forEach(e => { e.feita = true; }); PV.planos.get("v2").chega = [{ plano: "p", escala: null }]');
  assert.match(tela(m, "p"), /Esperando “Voo dois”/);
  const form = (t, mais = {}) => `({ querySelector: () => __campo, dataset: ${J(mais)} })`;
  m.r('T.planoAberto = "p"; var __campo = { value: " Ligar " }');
  m.r(`FORMS_PLANOS["passo-escala"](${form(" Ligar ", { escala: "e2" })})`);
  assert.deepEqual(m.r('acoesDoPlano("p", "e2")').map(i => [i.titulo, i.lista]), [["Ligar", "passo"]]);
  assert.equal(m.r("__campo.value"), "", "o campo fica pronto para o proximo");
  m.r('__campo = { value: "Ultima etapa" }');
  m.r(`FORMS_PLANOS.escala(${form("")})`);
  assert.deepEqual(m.pl("p").escalas.map(e => e.nome), ["Escala e1", "Escala e2", "Ultima etapa"]);
});

test("defeito 6: tarefa do plano concluida ontem continua na escala, e o aviao nao volta", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "t", lista: "proximas", feitoEm: Date.now() - 2 * 864e5 }, { id: "s" }] });
  const antes = m.r('progressoDoPlano(PV.planos.get("p"))');
  m.r("guardarConcluidas()");
  assert.deepEqual([m.it("t").lista, m.r('progressoDoPlano(PV.planos.get("p"))')], ["feito", antes]);
  assert.ok(tela(m, "p").includes('data-id="t"'));
});

test("placa mostra milhas voadas", () => {
  const { r } = carregar({ planos: [{ id: "p", destino: "P", escalas: [esc("e1")] }],
    itens: [{ id: "a", lista: "proximas", escala: "e1", milhas: 500, feitoEm: 5 }, { id: "b", lista: "proximas", escala: "e1", feitoEm: 6 }, { id: "c", lista: "proximas", escala: "e1" }] });
  assert.match(r('telaPlano(PV.planos.get("p"))'), /% DO CAMINHO · 750 MILHAS VOADAS/);
  const v = carregar({ planos: [{ id: "p", destino: "P", escalas: [esc("e1")] }], itens: [{ id: "c", lista: "proximas", escala: "e1" }] });
  assert.ok(!v.r('telaPlano(PV.planos.get("p"))').includes("MILHAS VOADAS"));
});

test("o mapa: o canvas tem nome, e ligar o mapa sem canvas de verdade nao quebra", () => {
  const m = carregar({ planos: [PLANO] });
  m.r('T.rota = "planos"; T.planoAberto = "p"');
  assert.match(tela(m, "p"), /<canvas id="mapa" role="img" aria-label="Mapa do plano: 0% do caminho, 0 de 2 escalas"><\/canvas>/);
  assert.doesNotThrow(() => m.r("plLigarMapa()"));
});

/* O mapa e ligado de novo a cada desenho (o canvas e trocado). Antes, cada religada partia do progresso ja gravado, e um
   segundo desenho logo depois do concluir (o banco confirmando) cortava o voo da "Escala concluida". Agora o aviao parte
   de onde o mapa anterior o deixou: o voo aparece inteiro, uma vez por avanco de verdade. */
test("o mapa: o voo da escala concluida sobrevive a desenhos seguidos e aparece uma vez por avanco", () => {
  const m = carregar({ planos: [PLANO] });
  m.r(`var __voos = []; document.getElementById("mapa").getContext = () => ({});
    ligarMapa = () => { const M = { pos: 0, alvo: 0, plano: null, atualizar(p, de) { M.plano = p.id; M.alvo = progressoDoPlano(p); M.pos = de; __voos.push([de, M.alvo]); },
      parar() {}, posicao: () => ({ plano: M.plano, pos: M.pos }), pousar() { M.pos = M.alvo; } }; __mapa = M; return M; };
    var __mapa = null; T.rota = "planos"; T.planoAberto = "p";`);
  const ligar = () => m.r("plLigarMapa()");
  ligar();
  assert.deepEqual(m.r("__voos"), [[0, 0]]);
  m.r('PV.planos.get("p").escalas[0].feita = true');
  const meio = m.r('progressoDoPlano(PV.planos.get("p"))');
  assert.ok(meio > 0);
  ligar(); ligar(); ligar();  // concluir desenha, o banco confirma e desenha de novo, um dado ao vivo chega
  assert.deepEqual(m.r("__voos").slice(1), [[0, meio], [0, meio], [0, meio]], "o voo continua de onde estava, ate o alvo");
  m.r("__mapa.pousar()");  // o aviao chegou
  ligar();
  assert.deepEqual(m.r("__voos").at(-1), [meio, meio], "chegou: o desenho seguinte nao voa de novo");
  m.r('navegar("hoje"); T.rota = "planos"; T.planoAberto = "p"; __mapa = null; plMapa = null');  // saiu e voltou
  ligar();
  assert.deepEqual(m.r("__voos").at(-1), [meio, meio], "voltar ao plano nao repete o voo");
  m.r('PV.planos.get("p").escalas[1].feita = true; plMapa = null');  // concluida fora da tela do plano
  ligar();
  assert.deepEqual(m.r("__voos").at(-1), [meio, m.r('progressoDoPlano(PV.planos.get("p"))')], "o avanco feito fora voa quando ele abre o plano");
});

/* ---------- concluir escala e pousar ---------- */
test("concluir escala: direto quando nada falta; senao, confirma com nomes e numeros e muda so o plano; celebra 3 depois de gravar", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { escalas: [esc("e1"), esc("e2"), esc("e3")] }), { id: "v", destino: "Fornecedor", chega: [{ plano: "p", escala: "e1" }] }], itens: [{ id: "s" }, { id: "t", lista: "proximas" }] });
  espiar(m);
  toque(m, "escala-feita", { plano: "p", id: "e1" });
  assert.match(m.html(), /“Fornecedor” ainda não pousou\. 2 passos ou tarefas continuam abertos\./);
  m.r("fecharFolha()");
  assert.deepEqual([m.pl("p").escalas[0].feita, m.r("__gravou"), m.r("__celebrou")], [false, [], []]);
  toque(m, "escala-feita", { plano: "p", id: "e1" });
  sim(m);
  assert.deepEqual([m.pl("p").escalas[0].feita, m.r("__gravou").map(g => g[0] + g[1].id)], [true, ["planop"]]);
  assert.deepEqual(m.r("__celebrou"), [[3, "", 1]]);
  assert.equal(m.r("__brindes").pop(), "Escala concluída. O avião avançou.");
  toque(m, "escala-feita", { plano: "p", id: "e2" });
  assert.deepEqual([m.pl("p").escalas[1].feita, m.r("__celebrou").length], [true, 2]);
});

test("marcar a ultima escala pede Pousar?; pousar grava, celebra 5 com POUSOU e da um brinde so", () => {
  const m = carregar({ planos: [PLANO] });
  espiar(m);
  toque(m, "escala-feita", { plano: "p", id: "e1" });
  toque(m, "escala-feita", { plano: "p", id: "e2" });
  assert.deepEqual(m.r("__celebrou").map(c => c[0]), [3, 3]);
  assert.match(m.html(), /Última escala feita\. Pousar\?[\s\S]*data-acao="confirmar-ok"[^>]*>Pousar</);
  assert.equal(m.pl("p").estado, "em_voo");
  const brindes = m.r("__brindes.length"), gravacoes = m.r("__gravou.length");
  sim(m);
  assert.deepEqual([m.pl("p").estado, m.pl("p").diario.pop().texto], ["pousou", "Pouso confirmado."]);
  assert.deepEqual(m.r("__celebrou").pop(), [5, "POUSOU", gravacoes + 1], "celebra depois de gravar o pouso");
  assert.deepEqual(m.r(`__brindes.slice(${brindes})`), ["Pouso confirmado. Parabéns pelo voo."]);
  // Cancelar a pergunta: o plano fica no ar e a tela convida a pousar
  const n = carregar({ planos: [Object.assign({}, PLANO, { escalas: [esc("e1")] })], itens: [{ id: "solta", lista: "proximas", escala: null }] });
  toque(n, "escala-feita", { plano: "p", id: "e1" });
  assert.match(n.html(), /Última escala feita\. 1 passo ou tarefa continua aberto\. Pousar\?/);
  n.r("fecharFolha()");
  assert.equal(n.pl("p").estado, "em_voo");
  assert.match(tela(n, "p"), /Todas as escalas concluídas\. Pista liberada\.[\s\S]*data-acao="pousar" data-id="p"/);
});

test("reabrir a escala nao pergunta e tira o 'depois' dos passos dela", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { escalas: [esc("e1", { feita: true }), esc("e2")] })], itens: [{ id: "a", depois: true }, { id: "b", escala: "e2", depois: true }] });
  toque(m, "escala-feita", { plano: "p", id: "e1" });
  assert.deepEqual([m.r("folhaAtual"), m.pl("p").escalas[0].feita, m.it("a").depois, m.it("b").depois], [null, false, undefined, true]);
});

test("pousar: confirma tudo o que falta no plano inteiro; vale sem escalas, e o vazio avisa", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { escalas: [esc("e1", { feita: true })] }), { id: "v", destino: "Fornecedor", estado: "rascunho", chega: [{ plano: "p", escala: "e1" }] }, { id: "vazio" },
    { id: "com-escala", escalas: [esc("k")] }], itens: [{ id: "s" }, { id: "t", lista: "proximas", escala: null }] });
  espiar(m);
  assert.ok(tela(m, "p").includes('data-acao="pousar"') && tela(m, "vazio").includes('data-acao="pousar"') && !tela(m, "com-escala").includes('data-acao="pousar"'));
  toque(m, "pousar", { id: "p" });
  assert.match(m.html(), /“Fornecedor” ainda não pousou\. 2 passos ou tarefas continuam abertos\./);
  sim(m);
  assert.deepEqual([m.pl("p").estado, m.it("s").lista, m.it("t").lista, m.r("__brindes").pop()], ["pousou", "passo", "proximas", "Pouso confirmado. Parabéns pelo voo."]);
  assert.deepEqual(m.r("__celebrou").map(c => [c[0], c[1]]), [[5, "POUSOU"]]);
  toque(m, "pousar", { id: "vazio" });
  assert.match(m.html(), /Este plano está vazio\./);
  sim(m);
  assert.equal(m.pl("vazio").estado, "pousou");
  toque(m, "pousar", { id: "com-escala" });
  assert.deepEqual([m.pl("com-escala").estado, m.r("folhaAtual"), m.r("__celebrou").length], ["em_voo", null, 2]);
});

test("pousar nao conclui a escala do plano principal: diz qual ficou livre ou o que ela ainda espera", () => {
  const m = carregar({ planos: [PLANO, { id: "a", destino: "A", escalas: [esc("a1", { feita: true })], chega: [{ plano: "p", escala: "e1" }] }, { id: "b", destino: "B", escalas: [esc("b1", { feita: true })], chega: [{ plano: "p", escala: "e1" }] }] });
  toque(m, "pousar", { id: "a" });
  assert.deepEqual([m.r("__brindes").pop(), m.pl("p").escalas[0].feita], ["Pousou. “Escala e1” ainda espera “B”.", false]);
  toque(m, "pousar", { id: "b" });
  assert.deepEqual([m.r("__brindes").pop(), m.pl("p").escalas[0].feita], ["Pousou. “Escala e1” não espera mais nenhum plano.", false]);
});

test("destino final: o convite para pousar so aparece quando algum voo chega nele e todos ja pousaram", () => {
  const m = carregar({ planos: [{ id: "f", destino: "Meta", final: true }] });
  const convida = () => { const h = tela(m, "f"); return h.includes('data-acao="pousar"') || h.includes("Dá para pousar"); };
  assert.equal(convida(), false, "recem-criado, sem nenhum voo");
  m.r('PV.planos.set("v", novoPlano({ id: "v", destino: "Voo", chega: [{ plano: "f", escala: null }], criado: 2 }))');
  assert.equal(convida(), false, "o voo ainda esta no ar");
  m.r('PV.planos.set("r", novoPlano({ id: "r", destino: "Rasc", estado: "rascunho", chega: [{ plano: "f", escala: null }], criado: 3 })); PV.planos.get("v").estado = "pousou"');
  assert.equal(convida(), false, "um rascunho chegando ainda segura o pouso");
  m.r('PV.planos.delete("r")');
  assert.match(tela(m, "f"), /Nenhuma escala por concluir\. Dá para pousar quando quiser\.[\s\S]*data-acao="pousar" data-id="f"/);
  const comum = carregar({ planos: [{ id: "c", destino: "Comum" }] });
  assert.match(tela(comum, "c"), /data-acao="pousar" data-id="c"/, "plano comum sem escalas continua como antes");
});

test("apagar a escala: os itens vao para Sem escala, e os planos passam a chegar no destino, sem regravar nenhum", () => {
  const m = carregar({ planos: [PLANO, { id: "v", chega: [{ plano: "p", escala: "e1" }] }], itens: [{ id: "s" }] });
  toque(m, "escala-apagar", { plano: "p", id: "e1" });
  assert.match(m.html(), /Sem escala/);
  sim(m);
  assert.deepEqual([m.r("__gravou").map(g => g[0] + g[1].id), m.r('acoesDoPlano("p", null)').map(i => i.id), m.r('planosQueChegam("p", null)').map(q => q.id)], [["planop"], ["s"], ["v"]]);
});

test("voltar para o ar e apagar o plano: Voltar para o ar so no pousado; apagar devolve os itens e fecha a tela", () => {
  for (const ficou of [false, true]) {
    const antes = { lista: ficou ? "aguardando" : "umdia", plano: null, escala: null };
    const m = carregar({ planos: [Object.assign({ origem: "o" }, PLANO), { id: "v", chega: [{ plano: "p", escala: "e1" }] }],
      itens: [{ id: "s1" }, { id: "s2", feitoEm: 5, escala: null }, { id: "t", lista: "proximas" }, { id: "f", lista: "feito", feitoEm: 5 }, { id: "o", lista: ficou ? "aguardando" : "origem", escala: null, antes }] });
    const iguais = () => JSON.stringify([m.it("t"), m.it("f"), m.pl("v")]), eram = iguais();
    m.r('T.planoAberto = "p"');
    assert.ok(!tela(m, "p").includes("decolar-de-novo"));
    toque(m, "apagar-plano");
    assert.match(m.html(), /2 passos vão para o Lixo/);
    assert.match(m.html(), /1 plano que chega aqui continua/);
    assert.ok(m.pl("p"));
    sim(m);
    assert.equal(iguais(), eram);
    assert.deepEqual([m.pl("p"), m.it("s1"), m.it("s2"), m.r("T.planoAberto"), m.r("__brindes").pop()], [undefined, undefined, undefined, null, "Plano apagado."]);
    assert.deepEqual(m.r('__gravou.filter(g => g[0] === "item" && g[1].lista === "lixo").map(g => g[1].id)').sort(), ["s1", "s2"]);
    assert.deepEqual([m.it("o").lista, m.it("o").plano, "antes" in m.it("o")], [antes.lista, null, false]);
  }
  const n = carregar({ planos: [Object.assign({}, PLANO, { estado: "pousou" })] });
  n.r('T.planoAberto = "p"');
  assert.match(tela(n, "p"), /data-acao="decolar-de-novo"[\s\S]*data-ajuda="voltaraoar"/);
  toque(n, "decolar-de-novo");
  assert.equal(n.pl("p").estado, "em_voo");
});

/* ---------- tempestades, diario e editar o plano ---------- */
test("tempestades: anotar com escala e desvio, passou e voltou, apagar com Desfazer", () => {
  const m = carregar({ planos: [PLANO] });
  m.r('T.planoAberto = "p"');
  assert.match(tela(m, "p"), /Céu limpo/);
  toque(m, "nova-tempestade");
  for (const id of ["s-nome", "s-escala", "s-b"]) assert.match(m.html(), new RegExp(`<label class="rotulo" for="${id}">`), id);
  m.preencher({ "s-nome": " ", "s-escala": "e2", "s-b": "" });
  toque(m, "tempestade-salvar");
  assert.equal(m.r("__brindes").pop(), "Dê um nome ao risco.");
  m.preencher({ "s-nome": "Chuva", "s-escala": "e2", "s-b": "Guarda-chuva" });
  toque(m, "tempestade-salvar");
  const s = m.pl("p").tempestades[0];
  assert.deepEqual([s.nome, s.escala, s.planoB, s.resolvida, m.r("folhaAtual")], ["Chuva", "e2", "Guarda-chuva", false, null]);
  assert.match(tela(m, "p"), /Chuva[\s\S]*antes de: Escala e2[\s\S]*Desvio: Guarda-chuva/);
  toque(m, "tempestade-passou", { id: s.id });
  assert.deepEqual([m.pl("p").tempestades[0].resolvida, m.r("__brindes").pop()], [true, "Tempestade ficou para trás."]);
  toque(m, "tempestade-passou", { id: s.id });
  assert.equal(m.pl("p").tempestades[0].resolvida, false);
  toque(m, "tempestade-apagar", { id: s.id });
  assert.deepEqual(m.pl("p").tempestades, []);
  m.r("__desfazer()");
  assert.deepEqual(m.pl("p").tempestades.map(t => t.nome), ["Chuva"]);
});

test("diario de bordo: anota com data, o mais novo em cima; vazio nao grava", () => {
  const m = carregar({ planos: [Object.assign({}, PLANO, { diario: [{ t: 1000, texto: "Antigo" }] })] });
  m.r('T.planoAberto = "p"; var __campo = { value: "  " }');
  const form = '({ querySelector: () => __campo, dataset: {} })';
  m.r(`FORMS_PLANOS.diario(${form})`);
  assert.equal(m.r("__gravou.length"), 0);
  m.r(`__campo.value = "Decidi o fornecedor\\nlink: x"; FORMS_PLANOS.diario(${form})`);
  assert.deepEqual([m.pl("p").diario.map(d => d.texto), m.r("__campo.value")], [["Antigo", "Decidi o fornecedor\nlink: x"], ""]);
  const h = tela(m, "p");
  assert.ok(h.indexOf("Decidi o fornecedor<br>link: x") < h.indexOf("Antigo"), "o mais novo em cima");
  assert.match(h, /<label class="rotulo" for="diario-t">/);
});

const campoDoPlano = (destino, mais = {}) => Object.assign({ "p-destino": destino, "p-porque": "", "p-data": "" }, mais);
const tocarRota = (m, v) => { m.semTrava(); m.r(`ACOES_DESTINO["plano-rota"]({ v: ${J(v)} })`); };

test("editar plano: rota em pilulas no lugar do rumo; trocar a rota de um destino final muda o grupo em Destinos", () => {
  const m = carregar({ planos: [{ id: "f", destino: "Meta grande", final: true, rota: "saude" }] });
  m.r('T.planoAberto = "f"');
  toque(m, "editar-plano");
  const h = m.html();
  assert.ok(!h.includes('id="p-rumo"') && !h.includes('data-ajuda="rumo"'), "o campo de rumo saiu da tela");
  assert.match(h, /data-acao="plano-rota" data-v="" aria-pressed="false">Sem rota/);
  assert.match(h, /data-acao="plano-rota" data-v="saude" aria-pressed="true">Saúde/);
  assert.match(h, /data-ajuda="rota"/);
  m.preencher(campoDoPlano("Meta grande editada"));
  tocarRota(m, "trabalho");
  assert.match(m.html(), /value="Meta grande editada"/, "o que ele digitou continua na folha");
  assert.match(m.html(), /data-v="trabalho" aria-pressed="true"/);
  m.preencher(campoDoPlano("Meta grande editada"));
  toque(m, "plano-salvar");
  assert.deepEqual([m.pl("f").rota, m.pl("f").destino, m.r("folhaAtual")], ["trabalho", "Meta grande editada", null]);
  const d = lista(m, "destinos");
  assert.ok(d.indexOf(">Trabalho<") >= 0 && d.indexOf(">Trabalho<") < d.indexOf("Meta grande editada") && !d.includes(">Saúde<"));
});

test("editar plano: Sem rota grava vazio, sobrevive ao completarRota, e o rumo fica guardado sem ser gravado", () => {
  const m = carregar({ planos: [{ id: "f", destino: "Meta", final: true, rumo: "Saúde" }] });
  m.r("Banco.plano = p => { completarRota(p); p.mudado = agora(); PV.planos.set(p.id, p); __gravou.push(['plano', copia(p)]); }");
  m.r('T.planoAberto = "f"; abrirEdicaoDoPlano(PV.planos.get("f"))');
  assert.match(m.html(), /data-v="saude" aria-pressed="true"/, "o rumo que casa com uma rota ja aparece escolhido");
  assert.ok(!m.html().includes("Rumo antigo"));
  m.preencher(campoDoPlano("Meta"));
  m.r("salvarEdicaoDoPlano()");
  assert.equal(m.r("__gravou.length"), 0, "nada mudou, nada grava");
  m.r('abrirEdicaoDoPlano(PV.planos.get("f"))');
  tocarRota(m, "");
  m.preencher(campoDoPlano("Meta"));
  m.r("salvarEdicaoDoPlano()");
  const g = m.r("__gravou").pop()[1];
  assert.deepEqual([g.rota, g.rumo, m.pl("f").rota, m.r('rotaDoPlano(PV.planos.get("f"))')], ["", "Saúde", "", null]);
  m.r('abrirEdicaoDoPlano(PV.planos.get("f"))');
  assert.match(m.html(), /data-v="" aria-pressed="true">Sem rota/);
  const d = lista(m, "destinos");
  assert.ok(d.indexOf(">Sem rota<") < d.indexOf("Meta"));
});

test("editar plano: a dica do rumo antigo so sem rota; salvar grava so o que mudou na folha e nunca o rumo", () => {
  const m = carregar({ planos: [{ id: "p", destino: "Plano", rumo: "Crescer", porque: "antes" }] });
  m.r('T.planoAberto = "p"; abrirEdicaoDoPlano(PV.planos.get("p"))');
  assert.match(m.html(), /Rumo antigo: “Crescer”/);
  assert.match(m.html(), /data-v="" aria-pressed="true">Sem rota/);
  m.preencher(campoDoPlano("Plano", { "p-porque": "antes" }));
  tocarRota(m, "familia");
  assert.ok(!m.html().includes("Rumo antigo"), "com rota escolhida a dica some");
  m.r('PV.planos.get("p").porque = "mudou em outro aparelho"');
  m.preencher(campoDoPlano("Plano", { "p-porque": "antes" }));
  m.r("salvarEdicaoDoPlano()");
  assert.deepEqual([m.pl("p").rota, m.pl("p").porque, m.pl("p").rumo], ["familia", "mudou em outro aparelho", "Crescer"]);
  const comRota = carregar({ planos: [{ id: "q", destino: "Q", rota: "saude", rumo: "Crescer" }] });
  comRota.r('abrirEdicaoDoPlano(PV.planos.get("q"))');
  assert.ok(!comRota.html().includes("Rumo antigo"), "plano que ja tem rota nao mostra a dica");
});

/* ---------- chegou a vez ---------- */
test("a folha da vez abre ao concluir a escala anterior, e nunca por mudanca ao vivo", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a", titulo: "Passo dois", escala: "e2" }] });
  toque(m, "escala-feita", { plano: "p", id: "e1" });
  assert.match(m.html(), /Chegou a vez de “Escala e2”[\s\S]*Passo dois[\s\S]*Agora não[\s\S]*Virar todas, sem data/);
  m.r("__gravou = []; fecharFolha()");  // o x nao grava nada
  assert.deepEqual([m.r("__gravou"), m.r('!!vezPendente(PV.planos.get("p"))')], [[], true]);
});

test("a tela do plano mostra a vez da escala, com Escolher e Agora nao", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a", titulo: "Passo A" }] });
  const h = tela(m, "p");
  assert.match(h, /Chegou a vez de “Escala e1”: 1 passo pode virar tarefa\.[\s\S]*data-acao="vez-abrir" data-id="p"[\s\S]*data-acao="vez-depois" data-id="p"/);
  toque(m, "vez-depois", { id: "p" });
  assert.ok(!tela(m, "p").includes('data-acao="vez-abrir"'));
});

test("ao pousar, abre a vez do plano principal", () => {
  const m = carregar({ planos: [PLANO, { id: "v", escalas: [esc("v1", { feita: true })], chega: [{ plano: "p", escala: "e1" }] }], itens: [{ id: "a" }] });
  toque(m, "pousar", { id: "v" });
  assert.match(m.html(), /Chegou a vez de “Escala e1”/);
});

test("virar tarefa dentro da vez volta para ela com um passo a menos; todas, so as que ainda sao passo, com Desfazer", () => {
  const m = carregar({ planos: [PLANO], itens: ["a", "b", "c", "d"].map(id => ({ id })) });
  m.r('abrirVez("p")');
  assert.equal(m.html().split('data-acao="virar-tarefa"').length - 1, 4);
  toque(m, "virar-tarefa", { id: "a" });
  toque(m, "vt", { modo: "sem" });
  assert.equal(m.r("pilhaDeFolhas.length"), 1, "a folha Virar tarefa fecha e a da vez continua");
  assert.equal(m.html().split('data-acao="virar-tarefa"').length - 1, 3);
  m.r('ACOES["vez-todas"]({})');  // segundo toque de um toque duplo
  assert.equal(m.it("b").lista, "passo");
  m.r('Object.assign(PV.itens.get("b"), { lista: "aguardando", quem: "Ana" }); __gravou = []');
  toque(m, "vez-todas");
  assert.deepEqual([m.r("__gravou").map(g => g[1].id), m.it("b").lista, m.it("c").lista, m.r("folhaAtual")], [["c", "d"], "aguardando", "proximas", null]);
  m.r('PV.itens.get("d").feitoEm = 5; __desfazer()');
  assert.deepEqual([m.it("c").lista, m.it("d").lista, m.it("a").lista], ["passo", "proximas", "proximas"]);
});

test("Agora nao adia so os passos abertos daquele trecho; um passo novo volta a chamar, e Escolher mostra todos", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a", titulo: "Passo A" }, { id: "feito", feitoEm: 5 }, { id: "outra", escala: "e2" }] });
  assert.match(m.r("blocoDaVez()"), /data-acao="vez-abrir" data-id="p"[\s\S]*data-acao="vez-depois" data-id="p"/);
  toque(m, "vez-depois", { id: "p" });
  assert.deepEqual([m.it("a").depois, m.it("feito").depois, m.it("outra").depois, m.r("blocoDaVez()")], [true, undefined, undefined, ""]);
  m.r('Banco.item(novoItem({ id: "n", titulo: "Novo", lista: "passo", plano: "p", escala: "e1" }))');
  assert.match(m.r("blocoDaVez()"), /1 passo pode virar tarefa/);
  toque(m, "vez-abrir", { id: "p" });
  assert.ok(m.html().includes("Passo A") && m.html().includes("Novo"));
  toque(m, "vez-depois", { id: "p" });
  assert.deepEqual([m.r("folhaAtual"), m.it("n").depois], [null, true]);
});

test("a folha da vez acompanha outro aparelho: escala concluida ou plano pousado la mostra o que vale agora", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a", titulo: "Da um" }, { id: "b", titulo: "Da dois", escala: "e2" }] });
  m.r('abrirVez("p")');
  assert.equal(m.r("folhaAtual.viva"), true);
  m.r('PV.planos.get("p").escalas[0].feita = true; redesenharFolha("#nenhum")');
  assert.ok(m.html().includes("Da dois") && !m.html().includes("Da um"));
  m.r('PV.planos.get("p").estado = "pousou"; redesenharFolha("#nenhum")');
  assert.match(m.html(), /Nenhum passo para decidir/);
  m.r("__gravou = []");
  toque(m, "vez-todas");
  assert.deepEqual(m.r("__gravou"), []);
});

test("Hoje: Falta montar abre o rascunho no assistente", () => {
  const m = carregar({ planos: [PLANO, { id: "r1", destino: "Rascunho um", estado: "rascunho", chega: [{ plano: "p", escala: "e1" }] }] });
  assert.match(m.r("blocoDaVez()"), /data-acao="voo-abrir" data-id="r1"/);
  toque(m, "voo-abrir", { id: "r1" });
  assert.equal(m.r("folhaAtual.W.p.id"), "r1");
});

/* As tres assercoes do 3.0 ("Falta montar para cada rascunho esperado, uma vez; so voos em voo nao mostra nada"). */
test("Hoje: Falta montar para cada rascunho esperado, uma vez; so voos em voo nao mostra nada", () => {
  const m = carregar({ planos: [PLANO, { id: "q", escalas: [esc("q1")] }, { id: "r1", destino: "Rascunho um", estado: "rascunho", chega: [{ plano: "p", escala: "e1" }, { plano: "q", escala: "q1" }] },
    { id: "r2", destino: "Rascunho dois", estado: "rascunho", chega: [{ plano: "p", escala: "e1" }] }, { id: "longe", destino: "De outra escala", estado: "rascunho", chega: [{ plano: "p", escala: "e2" }] }], itens: [{ id: "s" }] });
  const h = m.r("blocoDaVez()");
  assert.equal(h.split("Falta montar").length - 1, 2, "r1 espera em dois planos e aparece uma vez so");
  assert.ok(h.includes("Rascunho um") && h.includes("Rascunho dois") && !h.includes("De outra escala") && !h.includes("virar tarefa"));
  m.r('PV.planos.get("r1").estado = "em_voo"; PV.planos.get("r2").estado = "em_voo"');
  assert.equal(m.r("blocoDaVez()"), "");
});

/* ---------- ligacoes e circulo ---------- */
test("circulo gravado: a tela abre, avisa e deixa desligar", () => {
  const m = carregar({ planos: [{ id: "a", destino: "A", chega: [{ plano: "b", escala: null }] }, { id: "b", destino: "B", chega: [{ plano: "a", escala: null }] }] });
  const h = tela(m, "a");
  assert.match(h, /Ligação em círculo/);
  assert.match(h, /data-acao="voo-desligar" data-id="a" data-de="b" data-escala=""[^>]*>Desligar de “B”/);
  toque(m, "voo-desligar", { id: "a", de: "b", escala: "" });
  assert.ok(!tela(m, "a").includes("Ligação em círculo") && !tela(m, "b").includes("Ligação em círculo"));
});

test("destino final nunca chega em outro plano", () => {
  const { r } = carregar({ planos: [PLANO, { id: "f", destino: "Meta", final: true }, { id: "n", destino: "Normal" }] });
  assert.ok(!r('planosParaLigar("p", null)').some(q => q.id === "f"));
  assert.ok(r('planosParaLigar("p", null)').some(q => q.id === "n"));
  assert.equal(r('ligarPlano("f", "p", null)'), false);
  assert.equal(r("__brindes").pop(), "Um destino final não chega em outro plano.");
  assert.deepEqual(r("__gravou"), []);
});

test("voo criado dentro de um plano herda a rota, e o rumo so se o pai tem; ate o Sem rota escolhido", () => {
  const { r } = carregar({ planos: [{ id: "a", destino: "A", rota: "saude", rumo: "Crescer" }, { id: "b", destino: "B", rota: "familia" }, { id: "c", destino: "C", rota: "", rumo: "Saúde" }] });
  assert.deepEqual([r('criarVoo("a", null, "X").rota'), r('criarVoo("a", null, "X").rumo')], ["saude", "Crescer"]);
  assert.deepEqual([r('criarVoo("b", null, "Y").rota'), r('criarVoo("b", null, "Y").rumo')], ["familia", ""]);
  assert.deepEqual([r('criarVoo("c", null, "Z").rota'), r('rotaDoPlano(criarVoo("c", null, "Z"))')], ["", null]);
});

test("Outro plano antes, da tela do plano: cria o voo chegando naquela escala e abre o assistente dele", () => {
  const m = carregar({ planos: [PLANO] });
  m.r('T.planoAberto = "p"');
  toque(m, "outro-plano", { escala: "e2" });
  assert.match(m.html(), /Ele vai chegar em “Escala e2”/);
  assert.match(m.html(), /<label class="rotulo" for="op-nome">/);
  m.preencher({ "op-nome": "" });
  m.semTrava();
  m.r('FORMS_PLANOS["op-criar"]({})');
  assert.equal(m.r("__brindes").pop(), "Diga o que precisa de um plano próprio.");
  m.preencher({ "op-nome": "Fornecedor" });
  m.semTrava();
  m.r('FORMS_PLANOS["op-criar"]({})');
  assert.deepEqual([m.r("folhaAtual.W.p.destino"), m.r("folhaAtual.W.p.chega"), m.r("folhaAtual.W.tela"), m.r("pilhaDeFolhas.length")], ["Fornecedor", [{ plano: "p", escala: "e2" }], "p", 1]);
});

/* ---------- mudar a ordem no plano ---------- */
test("mudar ordem: o botao liga setas no lugar da estrela; a primeira nao sobe e a ultima nao desce", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a", lista: "proximas" }, { id: "b" }, { id: "c" }, { id: "solta1", escala: null }] });
  let h = tela(m, "p");
  assert.match(h, /data-acao="mudar-ordem" aria-pressed="false">Mudar ordem/);
  assert.ok(!h.includes('data-acao="ordem-mover"'));
  m.r('T.ordenar = "p"');
  h = tela(m, "p");
  assert.match(h, /data-acao="mudar-ordem" aria-pressed="true">Pronto/);
  assert.match(h, /data-acao="ordem-mover" data-id="a" data-dir="-1"[^>]*disabled/);
  assert.ok(!/data-acao="ordem-mover" data-id="a" data-dir="1"[^>]*disabled/.test(h));
  assert.match(h, /data-acao="ordem-mover" data-id="c" data-dir="1"[^>]*disabled/);
  assert.match(h, /data-acao="ordem-mover" data-id="solta1" data-dir="-1"[^>]*disabled/);
  assert.match(h, /data-acao="ordem-mover" data-id="b" data-dir="-1" aria-label="Subir “b”"><svg/, "seta em SVG, com nome");
  assert.ok(!h.includes('data-acao="hoje" data-id="a"'), "no modo de ordem, a estrela sai para caber as setas");
  assert.ok(!h.includes('data-acao="virar-tarefa"'));
  assert.equal(m.r("AJUDA.mudarordem[1].length > 20"), true);
});

test("mudar ordem: o botao so aparece quando alguma lista tem duas ou mais coisas", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a" }, { id: "b", escala: "e2" }] });
  assert.ok(!tela(m, "p").includes('data-acao="mudar-ordem"'));
});

test("mover: grava so o item que mudou, entre os vizinhos novos; na ponta, nao grava nada", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a" }, { id: "b" }, { id: "c" }] });
  toque(m, "ordem-mover", { id: "c", dir: "-1" });
  assert.equal(m.r("__gravou.length"), 1);
  assert.deepEqual([m.r("__gravou[0][1].id"), m.r("__gravou[0][1].ordem")], ["c", 1.5]);
  assert.deepEqual(m.r('acoesDoPlano("p", "e1").map(i => i.id)'), ["a", "c", "b"]);
  toque(m, "ordem-mover", { id: "a", dir: "-1" });
  assert.equal(m.r("__gravou.length"), 1);
  m.r("botoesMudaramEm = Date.now()");
  m.r('ACOES["ordem-mover"]({ id: "c", dir: "-1" })');  // segundo toque de um toque duplo
  assert.equal(m.r("__gravou.length"), 1);
});

test("mudar ordem: cada linha se arrasta e cada lista e uma zona de soltar so dela; fora do modo, nada se arrasta", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a" }, { id: "b" }, { id: "solta1", escala: null }, { id: "solta2", escala: null }] });
  assert.ok(!tela(m, "p").includes("data-arrasta"));
  m.r('T.ordenar = "p"');
  const h = tela(m, "p");
  assert.match(h, /<div class="fichas" data-solta="ordem:p:e1"><div class="ordenar" data-arrasta="a">/);
  assert.match(h, /<div class="fichas" data-solta="ordem:p:"><div class="ordenar" data-arrasta="solta1">/);
  assert.match(h, /data-acao="ordem-mover" data-id="b" data-dir="-1"/, "as setas continuam");
  assert.ok(!/data-solta="ordem[^"]*">[\s\S]*data-deslizar/.test(h), "no modo de ordem a linha nao desliza");
});

test("soltar na ordem: grava so o item movido, entre os vizinhos novos; outra lista ou o mesmo lugar nao grava", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "solta1", escala: null }] });
  m.r('var __antes = PV.itens.get("c"); soltarNaOrdem("ordem:p:e1", "c", "a")');
  assert.equal(m.r("__gravou.length"), 1);
  assert.deepEqual([m.r("__gravou[0][1].id"), m.r("__gravou[0][1].ordem")], ["c", 0]);
  assert.equal(m.r('PV.itens.get("c") === __antes'), false, "grava numa copia");
  assert.deepEqual(m.r('acoesDoPlano("p", "e1").map(i => i.id)'), ["c", "a", "b"]);
  m.r('soltarNaOrdem("ordem:p:e1", "a", null)');
  assert.deepEqual(m.r('acoesDoPlano("p", "e1").map(i => i.id)'), ["c", "b", "a"]);
  m.r('soltarNaOrdem("ordem:p:e1", "c", "b")');  // c ja esta logo antes de b
  m.r('soltarNaOrdem("ordem:p:", "a", "solta1")');  // outra lista: a escala nao muda por aqui
  m.r('soltarNaOrdem("ordem:p:e1", "zz", null)');
  assert.equal(m.r("__gravou.length"), 2);
  assert.equal(m.it("a").escala, "e1");
});

test("mudar ordem: liga e desliga, e abrir ou fechar o plano desliga", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a" }, { id: "b" }] });
  m.r('T.planoAberto = "p"');
  toque(m, "mudar-ordem");
  assert.equal(m.r("T.ordenar"), "p");
  toque(m, "mudar-ordem");
  assert.equal(m.r("T.ordenar"), null);
  toque(m, "mudar-ordem");
  m.r("abrirPlano('p')");
  assert.equal(m.r("T.ordenar"), null);
  toque(m, "mudar-ordem");
  toque(m, "fechar-plano");
  assert.equal(m.r("T.ordenar"), null);
});

/* ---------- texto do usuario, ? e registros ---------- */
test("nomes com HTML aparecem como texto na tela, nas folhas, em Hoje e nas confirmacoes", () => {
  const m = carregar({ planos: [{ id: "pai", destino: RUIM, escalas: [esc("x", { nome: RUIM })] }, { id: "p", destino: RUIM, porque: RUIM, rumo: RUIM, origem: "o", escalas: [esc("e1", { nome: RUIM }), esc("e2", { nome: RUIM })], chega: [{ plano: "pai", escala: "x" }],
    tempestades: [{ id: "t", nome: RUIM, planoB: RUIM, escala: "e1", resolvida: false }], diario: [{ t: 1, texto: RUIM }] },
    { id: "v", destino: RUIM, estado: "rascunho", chega: [{ plano: "p", escala: "e2" }, { plano: "pai", escala: "x" }] }],
  itens: [{ id: "s", titulo: RUIM }, { id: "solto", titulo: RUIM, escala: null }, { id: "o", titulo: RUIM, nota: RUIM, quem: RUIM, lista: "origem", antes: {} }] });
  const ver = (nome, h) => { assert.ok(!h.includes("<img src=x"), nome); assert.ok(h.includes("&lt;img"), nome); };
  ver("tela", tela(m, "p"));
  ver("cartao", m.r('cartaoPlano(PV.planos.get("p"))'));
  ver("hoje", m.r("blocoDaVez()"));
  for (const [nome, codigo] of [["vez", 'abrirVez("p")'], ["escala", 'abrirEscala("p", "e1")'], ["outro", 'abrirOutroPlano("p", "e1")'], ["tempestade", 'abrirTempestade(PV.planos.get("p"))'],
    ["apagar", 'pedirParaApagarPlano("p")'], ["concluir", 'concluirEscala("p", "e2")'], ["editar", 'abrirEdicaoDoPlano(PV.planos.get("p"))'],
    ["pousar", 'PV.planos.get("p").escalas.forEach(e => { e.feita = true; }); pousarPlano("p")']]) { m.r("fecharTodasAsFolhas()"); m.r(codigo); ver(nome, m.html()); }
});

test("os nomes do 3.0 ficam: ACOES_PLANOS, ACOES_DESTINO e FORMS_PLANOS estao no registro; todo ? tem texto", () => {
  const m = carregar({ planos: [PLANO] });
  for (const [obj, reg] of [["ACOES_PLANOS", "ACOES"], ["ACOES_DESTINO", "ACOES"], ["FORMS_PLANOS", "FORMS"]])
    assert.equal(m.r(`Object.keys(${obj}).every(k => ${reg}[k] === ${obj}[k])`), true, obj);
  for (const nome of ["escala-feita", "pousar", "vez-abrir", "vez-depois", "voo-abrir", "voo-desligar", "op-ligar", "mudar-ordem", "ordem-mover", "rascunho-apagar", "df-criar", "nova-tempestade", "apagar-plano"])
    assert.equal(m.r(`typeof ACOES_PLANOS[${J(nome)}]`), "function", nome);
  m.r('T.planoAberto = null; T.subs.planos = "voos"');
  const telas = [tela(m, "p"), m.r("telaPlanos()"), m.r('T.subs.planos = "destinos"; telaPlanos()')];
  for (const h of telas) for (const [, chave] of h.matchAll(/data-ajuda="([^"]+)"/g)) assert.ok(m.r(`!!AJUDA[${J(chave)}]`), chave);
});
