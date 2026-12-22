// O assistente de planos (src/assistente.js): monta o plano de tras para frente num rascunho que nunca se perde, um
// plano dentro do outro e a decolagem. As assercoes do 3.0 (assistente.test.mjs) vem para ca; o que mudou e so a
// moldura: as folhas agora ficam em pilha (Cancelar volta para a de baixo), a confirmacao e o "confirmar-ok" do
// nucleo, e o "+" guarda o lembrete em C.lembrete.
import assert from "node:assert/strict";
import test from "node:test";
import { PLANO, RUIM, carregar, esc } from "./apoio-telas.mjs";

const J = JSON.stringify;
const planosGravados = m => m.r("__gravou").filter(g => g[0] === "plano").map(g => g[1]);
const W = (m, campo) => m.r(`folhaAtual.W.${campo}`);
const acao = (m, nome, dados = {}) => { m.semTrava(); return m.r(`ACOES_ASSISTENTE[${J(nome)}](${J(dados)})`); };
const form = (m, nome, dados = {}) => { m.semTrava(); return m.r(`FORMS_ASSISTENTE[${J(nome)}]({ dataset: ${J(dados)} })`); };
const sim = m => { m.semTrava(); m.r('ACOES["confirmar-ok"]({})'); };
const P1 = (mais = {}) => Object.assign({ "w-destino": "Abrir uma loja", "w-porque": "", "w-data": "" }, mais);
/* abre um plano novo e ja vai para o passo 2 */
function noPasso2(m, destino = "Abrir uma loja") {
  m.r("abrirAssistente({})");
  m.preencher(P1({ "w-destino": destino }));
  acao(m, "w-seguir");
  m.preencher({ "w-escala": "" });
  return W(m, "p.id");
}
function escalaNova(m, nome) { m.preencher({ "w-escala": nome }); form(m, "w-escala"); m.preencher({ "w-escala": "" }); }
/* depois de ir para a tela de um plano: qual plano e se nenhuma folha ficou aberta */
const foiPara = m => [m.r("T.rota"), m.r("T.planoAberto"), m.r("folhaAtual")];

/* ---------- a folha ---------- */
test("o assistente e uma folha cheia, uma so na pilha mesmo andando de um plano para o outro, com os nomes do 3.0 no registro", () => {
  const m = carregar();
  noPasso2(m);
  assert.deepEqual([m.r("folhaAtual.cheia"), m.r("pilhaDeFolhas.length")], [true, 1]);
  m.preencher({ "w-escala": "Licença" });
  acao(m, "w-outro");
  assert.deepEqual([W(m, "p.destino"), m.r("pilhaDeFolhas.length")], ["Licença", 1]);
  m.preencher(P1({ "w-destino": "Licença" }));
  acao(m, "w-subir");
  assert.deepEqual([W(m, "p.destino"), m.r("pilhaDeFolhas.length")], ["Abrir uma loja", 1]);
  for (const [obj, reg] of [["ACOES_ASSISTENTE", "ACOES"], ["FORMS_ASSISTENTE", "FORMS"]])
    assert.equal(m.r(`Object.keys(${obj}).every(k => ${reg}[k] === ${obj}[k])`), true, obj);
  for (const passo of [1, 2, 3, 4]) {
    m.r(`folhaAtual.W.p.rasc.passo = ${passo}; redesenharFolha()`);
    for (const [, chave] of m.html().matchAll(/data-ajuda="([^"]+)"/g)) assert.ok(m.r(`!!AJUDA[${J(chave)}]`), chave);
    assert.ok(!/[↑↓×]/.test(m.html()), "setas e x em SVG");
  }
});

/* ---------- quando o rascunho nasce ---------- */
test("abrir com titulo e fechar sem mexer nao grava nada; sem destino, nunca grava", () => {
  const m = carregar({ itens: [{ id: "i", lista: "entrada", plano: null, escala: null }] });
  m.r('abrirAssistente({ destino: "Abrir uma loja", deItem: "i" })');
  m.preencher(P1());
  m.r("fecharFolha()");
  m.r("abrirAssistente({})");
  m.preencher(P1({ "w-destino": "   ", "w-porque": "porque sim" }));
  acao(m, "w-seguir");
  assert.equal(W(m, "p.rasc.passo"), 1);
  m.r("fecharFolha()");
  assert.deepEqual([m.r("__gravou"), m.r("PV.planos.size"), m.r("__brindes")], [[], 0, ["Diga qual é o destino."]]);
});

test("mudar um campo, ou tocar em Tracar a rota, cria o rascunho uma vez so", () => {
  const m = carregar();
  m.r('abrirAssistente({ destino: "Abrir uma loja" })');
  m.preencher(P1({ "w-porque": "quero" }));
  assert.deepEqual([m.r("guardarAssistente()"), m.r("guardarAssistente()")], [true, false]);
  const n = carregar();
  n.r('abrirAssistente({ destino: "Abrir uma loja" })');
  n.preencher(P1());
  acao(n, "w-seguir");
  n.preencher({ "w-escala": "" });
  n.r("fecharFolha()");
  for (const x of [m, n]) {
    assert.equal(planosGravados(x).length, 1);
    assert.deepEqual([planosGravados(x)[0].estado, planosGravados(x)[0].destino], ["rascunho", "Abrir uma loja"]);
  }
  assert.equal(n.r("__brindes[__brindes.length - 1]"), "Rascunho guardado.");
});

/* ---------- nada digitado se perde ---------- */
test("defeito 2: fechar guarda tudo, ate o texto nao adicionado, e reabrir volta ao mesmo ponto", () => {
  const m = carregar();
  const id = noPasso2(m);
  escalaNova(m, "Ponto escolhido");
  const e = W(m, "p.escalas[0].id");
  acao(m, "w-abrir", { id: e });
  m.preencher({ "w-escala": "Contrato as", "w-nome": "Ponto bem escolhido", "w-est": "2099-01-15", "w-passo": "Ligar para" });
  m.r("fecharFolha()");
  assert.equal(m.r("folhaAtual"), null);
  m.r(`abrirAssistente({ planoId: "${id}" })`);
  assert.equal(W(m, "p.rasc.passo"), 2);
  assert.match(m.html(), /id="w-escala"[^>]*value="Contrato as"/);
  acao(m, "w-abrir", { id: e });
  assert.match(m.html(), /id="w-nome"[^>]*value="Ponto bem escolhido"/);
  assert.match(m.html(), /id="w-est"[^>]*value="2099-01-15"/);
  assert.match(m.html(), /id="w-passo"[^>]*value="Ligar para"/);
  m.r("folhaAtual.W.p.rasc.passo = 3; redesenharFolha()");
  m.preencher({ "w-temp-n": "Chuva", "w-temp-b": "Guarda-chuva" });
  m.r(`fecharFolha(); abrirAssistente({ planoId: "${id}" })`);
  assert.match(m.html(), /id="w-temp-n"[^>]*value="Chuva"/);
  assert.match(m.html(), /id="w-temp-b"[^>]*value="Guarda-chuva"/);
  m.r("folhaAtual.W.p.rasc.passo = 4; redesenharFolha()");
  m.preencher({ "w-primeira": "Pesquisar", "w-hoje": false });
  m.r(`fecharFolha(); abrirAssistente({ planoId: "${id}" })`);
  assert.deepEqual([W(m, "p.rasc.primeira"), W(m, "p.rasc.hoje")], ["Pesquisar", false]);
});

test("abrir outra folha por cima tambem guarda o que estava escrito, e fechar a de cima volta para ele", () => {
  const m = carregar();
  const id = noPasso2(m);
  m.preencher({ "w-escala": "Escrevendo" });
  m.r('abrirFolha({ desenhar: () => "outra" })');
  assert.equal(m.pl(id).rasc.textos.escala, "Escrevendo");
  m.r("fecharFolha()");
  assert.match(m.html(), /id="w-escala"[^>]*value="Escrevendo"/);
});

test("sem mudanca nao grava de novo; a pausa depois da ultima tecla grava uma vez", async () => {
  const m = carregar();
  noPasso2(m);
  const antes = planosGravados(m).length;
  m.r("guardarAssistente(); guardarAssistente(); fecharFolha()");
  assert.equal(planosGravados(m).length, antes);
  const n = carregar();
  noPasso2(n);
  const base = planosGravados(n).length;
  n.r("PAUSA_PARA_GUARDAR = 5");
  for (const t of ["C", "Co", "Con"]) { n.preencher({ "w-escala": t }); n.r("digitouNoAssistente()"); }
  await new Promise(ok => setTimeout(ok, 40));
  assert.equal(planosGravados(n).length, base + 1);
  assert.equal(planosGravados(n).pop().rasc.textos.escala, "Con");
});

test("seguir: adiciona uma vez o passo e o risco digitados; texto na pergunta segura e continua no campo", () => {
  const m = carregar();
  const id = noPasso2(m);
  acao(m, "w-seguir");
  assert.deepEqual([W(m, "p.rasc.passo"), m.r("__brindes").pop()], [2, "Adicione pelo menos uma escala ou outro plano antes do destino."]);
  escalaNova(m, "Ponto escolhido");
  const e = W(m, "p.escalas[0].id");
  m.preencher({ "w-escala": "Contrato assinado" });
  acao(m, "w-seguir");
  assert.equal(W(m, "p.rasc.passo"), 2);
  assert.equal(m.r("__brindes").pop(), "Você escreveu “Contrato assinado”. Escolha “É uma escala” ou “É outro plano”, ou apague o texto.");
  assert.equal(W(m, "p.rasc.textos.escala"), "Contrato assinado");
  acao(m, "w-abrir", { id: e });
  m.preencher({ "w-escala": "", "w-nome": "Ponto escolhido", "w-est": "", "w-passo": "Visitar três" });
  acao(m, "w-seguir");
  assert.deepEqual(m.r(`acoesDoPlano("${id}", "${e}")`).map(i => [i.titulo, i.lista]), [["Visitar três", "passo"]]);
  m.preencher({ "w-temp-n": "Chuva", "w-temp-b": "Guarda-chuva" });
  acao(m, "w-seguir");
  assert.deepEqual([W(m, "p.rasc.passo"), W(m, "p.tempestades").map(t => [t.nome, t.planoB])], [4, [["Chuva", "Guarda-chuva"]]]);
  m.preencher({ "w-primeira": "", "w-hoje": true });
  acao(m, "w-voltar");
  m.preencher({ "w-temp-n": "", "w-temp-b": "" });
  acao(m, "w-seguir");
  assert.deepEqual([W(m, "p.tempestades").length, m.r(`acoesDoPlano("${id}")`).length], [1, 1]);
});

/* ---------- escalas ---------- */
test("detalhes da escala: renomear, estimativa, passo e Tirar com Desfazer, sem apagar nada", () => {
  const m = carregar();
  const id = noPasso2(m);
  escalaNova(m, "Segunda");
  escalaNova(m, "Primeira");
  const [a, b] = W(m, "p.escalas").map(x => x.id);
  acao(m, "w-abrir", { id: b });
  m.preencher({ "w-escala": "", "w-nome": "  ", "w-est": "2099-01-15", "w-passo": "Fazer isso" });
  form(m, "w-passo");
  assert.deepEqual([W(m, "p.escalas[1].nome"), W(m, "p.escalas[1].data"), W(m, "p.rasc.textos.passos")], ["Segunda", "2099-01-15", {}]);
  const passo = m.r(`acoesDoPlano("${id}", "${b}")`)[0].id;
  m.preencher({ "w-escala": "", "w-nome": "Nova", "w-est": "", "w-passo": "Digitado" });
  m.r(`Banco.plano(novoPlano({ id: "voo", destino: "Voo", estado: "rascunho", chega: [{ plano: "${id}", escala: "${b}" }] }))`);
  acao(m, "w-tirar", { id: b });
  assert.deepEqual([W(m, "p.escalas").map(x => x.id), m.pl(id).escalas.length], [[a], 1]);
  assert.deepEqual(m.r(`acoesDoPlano("${id}", null)`).map(i => i.titulo), ["Fazer isso", "Digitado"]);
  assert.deepEqual(m.r(`planosQueChegam("${id}", null)`).map(q => q.id), ["voo"]);
  m.r("__desfazer()");
  assert.deepEqual(W(m, "p.escalas").map(x => [x.id, x.nome, x.data]), [[a, "Primeira", undefined], [b, "Nova", undefined]]);
  assert.equal(m.r(`acoesDoPlano("${id}", "${b}")`).length, 2);
  acao(m, "w-passo-tirar", { id: passo });
  assert.equal(m.it(passo), undefined);
  assert.deepEqual(m.r("__gravou").pop()[1].lista, "lixo");
});

/* ---------- um plano dentro do outro ---------- */
test("E outro plano: nasce chegando na escala mais perto de hoje (ou no destino), com o rumo, e volta ao mesmo ponto em dois niveis", () => {
  const m = carregar();
  m.r("abrirAssistente({})");
  m.preencher(P1());
  m.r('folhaAtual.W.p.rumo = "Crescer"');  // o rumo antigo nao tem mais campo na tela, mas continua guardado e herdado
  acao(m, "w-seguir");
  const avo = W(m, "p.id");
  m.preencher({ "w-escala": "Licença tirada" });
  acao(m, "w-outro");
  const noDestino = W(m, "p.id");
  assert.deepEqual([W(m, "p.destino"), W(m, "p.chega"), W(m, "p.rumo"), W(m, "p.rasc.passo")], ["Licença tirada", [{ plano: avo, escala: null }], "Crescer", 1]);
  assert.match(m.html(), /Voltar para “Abrir uma loja”/);
  m.preencher(P1({ "w-destino": "Licença tirada" }));
  acao(m, "w-subir");
  assert.deepEqual([W(m, "p.id"), W(m, "p.rasc.passo"), W(m, "p.rasc.textos.escala")], [avo, 2, ""]);
  assert.match(m.html(), /Licença tirada/);
  escalaNova(m, "Contrato assinado");
  const e = W(m, "p.escalas[0].id");
  m.preencher({ "w-escala": "Ponto escolhido" });
  acao(m, "w-outro");
  const pai = W(m, "p.id");
  assert.deepEqual(W(m, "p.chega"), [{ plano: avo, escala: e }]);
  m.preencher(P1({ "w-destino": "Ponto escolhido" }));
  acao(m, "w-seguir");
  m.preencher({ "w-escala": "Bairro definido" });
  acao(m, "w-outro");
  assert.deepEqual([W(m, "volta"), W(m, "p.chega")], [[avo, pai], [{ plano: pai, escala: null }]]);
  m.preencher(P1({ "w-destino": "Bairro definido" }));
  acao(m, "w-subir");
  assert.deepEqual([W(m, "p.id"), W(m, "p.rasc.passo"), W(m, "volta")], [pai, 2, [avo]]);
  m.preencher({ "w-escala": "" });
  acao(m, "w-subir");
  assert.equal(W(m, "p.id"), avo);
  assert.notEqual(noDestino, pai);
});

test("E outro plano: sem texto, avisa; toque duplo cria um so", () => {
  const m = carregar();
  noPasso2(m);
  acao(m, "w-outro");
  assert.equal(m.r("__brindes").pop(), "Escreva o que precisa estar pronto antes.");
  m.preencher({ "w-escala": "Licença" });
  m.semTrava();
  m.r('ACOES_ASSISTENTE["w-outro"]({}); ACOES_ASSISTENTE["w-outro"]({}); ACOES_ASSISTENTE["w-seguir"]({})');
  assert.deepEqual([m.r("PV.planos.size"), W(m, "p.destino"), W(m, "p.rasc.passo")], [2, "Licença", 1]);
});

test("a folha Outro plano antes cria ou liga, guarda o assistente e volta para ele", () => {
  const m = carregar({ planos: [{ id: "existe", destino: "Já existe" }] });
  const id = noPasso2(m);
  escalaNova(m, "Contrato");
  const e = W(m, "p.escalas[0].id");
  m.preencher({ "w-escala": "pela metade" });
  acao(m, "w-outro-plano", { escala: e });
  assert.match(m.html(), /chegar em “Contrato”/);
  assert.deepEqual([m.pl(id).rasc.textos.escala, m.r("pilhaDeFolhas.length")], ["pela metade", 2]);
  m.semTrava();
  m.r('ACOES_PLANOS["op-ligar"]({ id: "existe" }); ACOES_PLANOS["op-ligar"]({ id: "existe" })');
  assert.deepEqual([m.pl("existe").chega, W(m, "p.id"), m.r("pilhaDeFolhas.length")], [[{ plano: id, escala: e }], id, 1]);
  assert.match(m.html(), /Já existe/);
  assert.match(m.html(), /value="pela metade"/);
  m.preencher({ "w-escala": "pela metade" });
  acao(m, "w-outro-plano", { escala: "" });
  m.preencher({ "op-nome": "Novo plano" });
  m.semTrava();
  m.r('FORMS_PLANOS["op-criar"]({}); FORMS_PLANOS["op-criar"]({})');
  assert.deepEqual([W(m, "p.destino"), W(m, "p.chega"), W(m, "volta"), m.r("PV.planos.size"), m.r("pilhaDeFolhas.length")], ["Novo plano", [{ plano: id, escala: null }], [id], 3, 1]);
  m.preencher(P1({ "w-destino": "Novo plano" }));
  acao(m, "w-subir");
  m.preencher({ "w-escala": "pela metade" });
  acao(m, "w-outro-plano", { escala: "" });
  m.r("fecharFolha()");  // desistiu: volta para o assistente
  assert.equal(W(m, "p.id"), id);
});

test("ligar: nao oferece o proprio plano, um que forma circulo, um ja ligado ali nem um pousado; e confere de novo", () => {
  const m = carregar({ planos: [PLANO, { id: "pai" }, { id: "avo" }, { id: "ligado", chega: [{ plano: "p", escala: "e1" }] }, { id: "ok", estado: "pousou" }, { id: "livre" }, { id: "rasc", estado: "rascunho" }] });
  m.r('PV.planos.get("p").chega = [{ plano: "pai", escala: null }]; PV.planos.get("pai").chega = [{ plano: "avo", escala: null }]');
  assert.deepEqual(m.r('planosParaLigar("p", "e1")').map(q => q.id).sort(), ["livre", "rasc"]);
  assert.deepEqual(m.r('planosParaLigar("p", null)').map(q => q.id).sort(), ["ligado", "livre", "rasc"]);
  m.r('abrirOutroPlano("p", "e1"); PV.planos.get("p").chega.push({ plano: "livre", escala: null })');
  m.semTrava();
  m.r('ACOES_PLANOS["op-ligar"]({ id: "livre" })');
  assert.deepEqual([m.pl("livre").chega, m.r("__brindes").pop(), m.r("__gravou")], [[], "Esta ligação formaria um círculo.", []]);
  for (const [id, pai, escala, texto] of [["ok", "p", "e1", "Este plano já pousou ou não existe mais."], ["sumiu", "p", null, "Este plano já pousou ou não existe mais."],
    ["rasc", "p", "apagada", "Esta escala não existe mais."], ["rasc", "sumiu", null, "Este plano já pousou ou não existe mais."]]) {
    assert.equal(m.r(`ligarPlano("${id}", "${pai}", ${J(escala)})`), false);
    assert.equal(m.r("__brindes").pop(), texto);
  }
  assert.deepEqual(m.r("__gravou"), []);
});

test("abrir um plano que chega: rascunho continua no assistente; em voo fecha (guardando) e vai para a tela dele", () => {
  const m = carregar({ planos: [{ id: "voando" }] });
  const id = noPasso2(m);
  m.r(`Banco.plano(novoPlano({ id: "r", destino: "R", estado: "rascunho", chega: [{ plano: "${id}", escala: null }] })); PV.planos.get("voando").chega = [{ plano: "${id}", escala: null }]`);
  m.semTrava();
  m.r('ACOES_PLANOS["voo-abrir"]({ id: "r" })');
  assert.deepEqual([W(m, "p.id"), W(m, "volta")], ["r", [id]]);
  m.preencher(P1({ "w-destino": "R" }));
  acao(m, "w-subir");
  m.preencher({ "w-escala": "guardar isto" });
  m.semTrava();
  m.r('ACOES_PLANOS["voo-abrir"]({ id: "voando" })');
  assert.deepEqual([...foiPara(m), m.pl(id).rasc.textos.escala], ["planos", "voando", null, "guardar isto"]);
});

test("desligar dentro do assistente tira a linha na hora e mantem o que esta escrito", () => {
  const m = carregar({ planos: [{ id: "v", destino: "Voo ligado" }] });
  const id = noPasso2(m);
  m.r(`PV.planos.get("v").chega = [{ plano: "${id}", escala: null }]; redesenharFolha()`);
  assert.match(m.html(), /Voo ligado/);
  m.preencher({ "w-escala": "meu texto" });
  m.semTrava();
  m.r(`ACOES_PLANOS["voo-desligar"]({ id: "v", de: "${id}", escala: "" })`);
  assert.ok(!m.html().includes("Voo ligado"));
  assert.match(m.html(), /id="w-escala"[^>]*value="meu texto"/);
});

test("desligar tem Desfazer, que nao refaz uma ligacao que hoje formaria um circulo", () => {
  const m = carregar({ planos: [PLANO, { id: "v", chega: [{ plano: "p", escala: "e1" }, { plano: "p", escala: null }] }] });
  m.semTrava();
  m.r('ACOES_PLANOS["voo-desligar"]({ id: "v", de: "p", escala: "e1" })');
  assert.deepEqual(m.pl("v").chega, [{ plano: "p", escala: null }]);
  m.r("__desfazer()");
  assert.deepEqual(m.pl("v").chega.length, 2);
  m.semTrava();
  m.r('ACOES_PLANOS["voo-desligar"]({ id: "v", de: "p", escala: "" }); PV.planos.get("v").chega = []; PV.planos.get("p").chega = [{ plano: "v", escala: null }]; __desfazer()');
  assert.deepEqual([m.pl("v").chega, m.r("__brindes").pop()], [[], "Esta ligação formaria um círculo."]);
});

/* ---------- outro aparelho mexeu ---------- */
test("ao vivo: sem mudanca minha, mostra a versao nova; o eco da minha gravacao nao redesenha nada", () => {
  const m = carregar();
  const id = noPasso2(m);
  const ordemTrocada = `Object.fromEntries(Object.entries(PV.planos.get("${id}")).reverse())`;
  m.r(`var __vezes = 0, __original = redesenharFolha; redesenharFolha = f => { __vezes++; __original(f); }; PV.planos.set("${id}", ${ordemTrocada}); conferirAssistente()`);
  assert.equal(m.r("__vezes"), 0);
  m.r(`PV.planos.set("${id}", Object.assign(copia(PV.planos.get("${id}")), { destino: "Do celular" })); conferirAssistente()`);
  assert.deepEqual([W(m, "p.destino"), m.r("__vezes"), m.r("guardarAssistente()")], ["Do celular", 1, false]);
});

test("ao vivo enquanto ele digita: a folha nao e redesenhada, e vale o texto dele", () => {
  const m = carregar();
  const id = noPasso2(m);
  m.preencher({ "w-escala": "estou escrevendo" });
  m.r(`var __vezes = 0; redesenharFolha = () => { __vezes++; }; PV.planos.set("${id}", Object.assign(copia(PV.planos.get("${id}")), { porque: "outro" })); conferirAssistente()`);
  assert.deepEqual([m.r("__vezes"), W(m, "p.rasc.textos.escala")], [0, "estou escrevendo"]);
  m.r("guardarAssistente()");
  assert.equal(m.pl(id).rasc.textos.escala, "estou escrevendo");
});

test("se o plano decolou ou foi apagado em outro aparelho, o assistente fecha sem gravar e avisa", () => {
  for (const [mudanca, texto] of [["PV.planos.get(id).estado = 'em_voo'", "Este plano decolou em outro aparelho."], ["PV.planos.delete(id)", "Este rascunho foi apagado em outro aparelho."]]) {
    const m = carregar();
    const id = noPasso2(m);
    m.preencher({ "w-escala": "texto novo" });
    m.r(`var id = "${id}"; __gravou = []; ${mudanca}; conferirAssistente()`);
    assert.deepEqual([m.r("folhaAtual"), m.r("__gravou"), m.r("__brindes").pop()], [null, [], texto]);
  }
  const m = carregar({ planos: [{ id: "voando" }] });
  m.r('abrirAssistente({ planoId: "voando" })');
  assert.deepEqual(foiPara(m), ["planos", "voando", null]);
  m.r('abrirAssistente({ planoId: "sumiu" })');
  assert.deepEqual([m.r("folhaAtual"), m.r("__brindes").pop()], [null, "Este rascunho não existe mais."]);
});

/* ---------- decolagem ---------- */
function prontoParaDecolar(m) {
  const id = noPasso2(m);
  escalaNova(m, "Ponto escolhido");
  acao(m, "w-seguir");
  m.preencher({ "w-temp-n": "", "w-temp-b": "" });
  acao(m, "w-seguir");
  m.preencher({ "w-primeira": "", "w-hoje": true });
  return id;
}

test("decolagem: mostra quem vai junto e quem fica, e todos os prontos sobem; a tela vai para o plano", () => {
  const m = carregar();
  const id = prontoParaDecolar(m);
  m.r(`Banco.plano(novoPlano({ id: "pronto", destino: "Vai junto", estado: "rascunho", escalas: [{ id: "x", nome: "X", feita: false }], chega: [{ plano: "${id}", escala: null }], rasc: { passo: 2 } }));
    Banco.plano(novoPlano({ id: "vazio", destino: "Fica aqui", estado: "rascunho", chega: [{ plano: "${id}", escala: null }] })); redesenharFolha()`);
  assert.match(m.html(), /Decolam junto[\s\S]*Vai junto[\s\S]*Continuam em rascunho[\s\S]*Fica aqui/);
  m.semTrava();
  assert.deepEqual(m.r("decolar()").map(p => p.id), [id, "pronto"]);
  assert.deepEqual([id, "pronto", "vazio"].map(x => [m.pl(x).estado, "rasc" in m.pl(x)]), [["em_voo", false], ["em_voo", false], ["rascunho", false]]);
  assert.deepEqual(foiPara(m), ["planos", id, null]);
  assert.equal(m.r("__brindes").pop(), "Decolagem autorizada. Boa viagem.");
});

test("o plano em que ele toca em Decolar sempre sobe, mesmo so com um rascunho vazio chegando", () => {
  const m = carregar();
  const id = noPasso2(m);
  m.r(`Banco.plano(novoPlano({ id: "vazio", destino: "Vazio", estado: "rascunho", chega: [{ plano: "${id}", escala: null }] }))`);
  acao(m, "w-seguir");
  assert.equal(W(m, "p.rasc.passo"), 3);
  m.preencher({ "w-temp-n": "", "w-temp-b": "" });
  acao(m, "w-seguir");
  m.preencher({ "w-primeira": "", "w-hoje": true });
  m.semTrava();
  m.r("decolar()");
  assert.deepEqual([m.pl(id).estado, m.pl("vazio").estado], ["em_voo", "rascunho"]);
});

test("dentro de outro assistente: Guardar e voltar adiciona o que foi digitado e nao decola; se o de cima sumiu, pode decolar", () => {
  const m = carregar();
  const pai = noPasso2(m);
  m.preencher({ "w-escala": "Filho" });
  acao(m, "w-outro");
  const filho = W(m, "p.id");
  m.preencher(P1({ "w-destino": "Filho" }));
  acao(m, "w-seguir");
  escalaNova(m, "Etapa do filho");
  acao(m, "w-seguir");
  m.preencher({ "w-temp-n": "", "w-temp-b": "" });
  acao(m, "w-seguir");
  assert.match(m.html(), /Guardar e voltar/);
  assert.ok(!m.html().includes('data-acao="w-decolar"'));
  m.preencher({ "w-primeira": "Primeiro passo", "w-hoje": true });
  acao(m, "w-subir");
  assert.deepEqual([W(m, "p.id"), m.pl(filho).estado, m.pl(filho).rasc.primeira], [pai, "rascunho", "Primeiro passo"]);
  m.semTrava();
  m.r(`ACOES_PLANOS["voo-abrir"]({ id: "${filho}" }); PV.planos.delete("${pai}"); redesenharFolha()`);
  assert.match(m.html(), /data-acao="w-decolar"/);
  assert.ok(!m.html().includes("Voltar para “"));
});

test("aberto na tela de um plano, decolar volta para ela", () => {
  const m = carregar({ planos: [PLANO] });
  m.r('abrirOutroPlano("p", "e1", { tela: "p" })');
  m.preencher({ "op-nome": "Fornecedor" });
  m.semTrava();
  m.r('FORMS_PLANOS["op-criar"]({})');
  const id = W(m, "p.id");
  assert.deepEqual([W(m, "volta"), W(m, "tela"), m.pl(id).chega], [[], "p", [{ plano: "p", escala: "e1" }]]);
  m.preencher(P1({ "w-destino": "Fornecedor" }));
  acao(m, "w-seguir");
  escalaNova(m, "Lista pronta");
  acao(m, "w-seguir");
  m.preencher({ "w-temp-n": "", "w-temp-b": "" });
  acao(m, "w-seguir");
  m.preencher({ "w-primeira": "", "w-hoje": true });
  m.semTrava();
  m.r("decolar()");
  assert.deepEqual([...foiPara(m), m.pl(id).estado], ["planos", "p", null, "em_voo"]);
});

test("ao decolar, abre a vez do plano que esta na tela", () => {
  const n = carregar({ planos: [{ id: "pai", estado: "rascunho", escalas: [esc("e1")], rasc: { passo: 4 } }, { id: "filho", destino: "Filho", estado: "rascunho", escalas: [esc("f1")], chega: [{ plano: "pai", escala: null }] }],
    itens: [{ id: "a", plano: "filho", escala: "f1" }, { id: "b", plano: "pai", escala: "e1" }] });
  n.r('abrirAssistente({ planoId: "pai" })');
  n.preencher({ "w-primeira": "", "w-hoje": true });
  n.semTrava();
  n.r("decolar()");
  assert.match(n.html(), /Plano: pai/);
  assert.match(n.r("blocoDaVez()"), /Filho/);
});

/* ---------- apagar rascunho ---------- */
test("apagar rascunho: pede confirmacao; passos vao para o lixo, o item de origem fica, e os planos que chegam continuam", () => {
  const m = carregar({ itens: [{ id: "o", lista: "umdia", plano: null, escala: null }] });
  m.r('abrirAssistente({ destino: "Do item", deItem: "o" })');
  m.preencher(P1({ "w-destino": "Do item" }));
  assert.ok(!m.html().includes('data-acao="w-apagar"'));
  acao(m, "w-seguir");
  m.preencher({ "w-escala": "" });
  const id = W(m, "p.id");
  escalaNova(m, "Escala");
  m.r(`Banco.item(novoItem({ id: "s", lista: "passo", plano: "${id}", escala: folhaAtual.W.p.escalas[0].id }));
    Banco.plano(novoPlano({ id: "filho", estado: "rascunho", destino: "Filho", chega: [{ plano: "${id}", escala: null }] }))`);
  acao(m, "w-apagar");
  assert.ok(m.pl(id));
  m.r("fecharFolha()");  // desistiu: volta para o assistente
  assert.equal(W(m, "p.id"), id);
  acao(m, "w-apagar");
  const antes = J([m.it("o"), m.pl("filho")]);
  sim(m);
  assert.deepEqual([m.pl(id), m.it("s"), m.r("folhaAtual"), m.r("__brindes").pop()], [undefined, undefined, null, "Rascunho apagado."]);
  assert.equal(J([m.it("o"), m.pl("filho")]), antes);
  assert.equal(m.r('__gravou.find(g => g[0] === "item" && g[1].id === "s" && g[1].lista === "lixo") !== undefined'), true);
});

test("apagar um rascunho cujo item ja tinha sido guardado (decolagem recusada) devolve o item", () => {
  const m = carregar({ planos: [{ id: "r", estado: "rascunho", origem: "i" }], itens: [{ id: "i", lista: "origem", plano: "r", escala: null, antes: { lista: "umdia", plano: null, escala: null } }] });
  m.r('apagarPlanoInteiro("r")');
  assert.deepEqual([m.it("i").lista, m.it("i").plano, "antes" in m.it("i")], ["umdia", null, false]);
});

/* ---------- item, copiloto e textos ---------- */
test("rascunho do item: abrir de novo continua o mesmo, e so vale rascunho", () => {
  const m = carregar({ planos: [{ id: "voando", origem: "i" }, { id: "rasc", estado: "rascunho", origem: "i", destino: "Já comecei" }], itens: [{ id: "i", lista: "entrada", plano: null, escala: null }] });
  assert.equal(m.r('rascunhoDoItem("i")').id, "rasc");
  assert.equal(m.r('rascunhoDoItem("outro")'), null);
  m.r('abrirAssistente({ destino: "Titulo", deItem: "i" })');
  assert.deepEqual([W(m, "p.id"), W(m, "p.destino")], ["rasc", "Já comecei"]);
});

test("copiloto: as escalas sugeridas entram com id, antes das outras; sem ele, nada quebra", async () => {
  const m = carregar();
  noPasso2(m);
  escalaNova(m, "Minha escala");
  assert.ok(!m.html().includes("w-copiloto"));
  await m.r("copilotoNoAssistente()");
  m.r('Cap.amostra = { json: async () => ({ escalas: ["Um", "Dois"], tempestades: [{ nome: "Chuva", planoB: "Esperar" }], primeira_acao: "Ligar" }) }; redesenharFolha()');
  assert.match(m.html(), /w-copiloto/);
  await m.r("copilotoNoAssistente()");
  assert.deepEqual(W(m, "p.escalas").map(e => [e.nome, !!e.id, e.feita]), [["Um", true, false], ["Dois", true, false], ["Minha escala", true, false]]);
  assert.deepEqual([W(m, "p.tempestades").map(t => [t.nome, !!t.id]), W(m, "p.rasc.primeira")], [[["Chuva", true]], "Ligar"]);
});

test("nomes com HTML aparecem como texto em todos os passos e na folha de ligar", () => {
  const m = carregar({ planos: [{ id: "pai", estado: "rascunho", destino: RUIM, escalas: [esc("e1", { nome: RUIM })], rumo: RUIM }, { id: "outro", destino: RUIM }],
    itens: [{ id: "i", titulo: RUIM, lista: "entrada", plano: null, escala: null }, { id: "s", titulo: RUIM, plano: "filho", escala: "f1" }] });
  m.r(`Banco.plano(novoPlano({ id: "filho", estado: "rascunho", destino: ${J(RUIM)}, origem: "i", escalas: [{ id: "f1", nome: ${J(RUIM)}, feita: false }], chega: [{ plano: "pai", escala: "e1" }],
    tempestades: [{ id: "t", nome: ${J(RUIM)}, planoB: ${J(RUIM)} }], rasc: { textos: { escala: ${J(RUIM)}, risco: ${J(RUIM)}, passos: { f1: ${J(RUIM)} } }, primeira: ${J(RUIM)} } }));
    Banco.plano(novoPlano({ id: "neto", estado: "rascunho", destino: ${J(RUIM)}, chega: [{ plano: "filho", escala: "f1" }] }));
    abrirAssistente({ planoId: "filho", volta: ["pai"] }); folhaAtual.W.aberta = "f1"`);
  for (const passo of [1, 2, 3, 4]) {
    m.r(`folhaAtual.W.p.rasc.passo = ${passo}; redesenharFolha()`);
    assert.ok(!m.html().includes("<img src=x"), "passo " + passo);
    assert.ok(m.html().includes("&lt;img"), "passo " + passo);
  }
  m.r('abrirOutroPlano("filho", "f1")');
  assert.ok(!m.html().includes("<img src=x") && m.html().includes("&lt;img"));
});

/* ---------- virar plano de voo ---------- */
const NAO_LIGADO = { plano: null, escala: null };
/* abre o assistente do item, poe uma escala e decola */
function virarEDecolar(m, id) {
  m.semTrava();
  m.r(`virarPlano("${id}")`);
  m.preencher(P1({ "w-destino": "Plano do item" }));
  acao(m, "w-seguir");
  escalaNova(m, "Primeira escala");
  acao(m, "w-seguir");
  m.preencher({ "w-temp-n": "", "w-temp-b": "" });
  acao(m, "w-seguir");
  m.preencher({ "w-primeira": "", "w-hoje": true });
  const plano = W(m, "p.id");
  m.semTrava();
  m.r("decolar()");
  return plano;
}

test("defeito 1: em cada lista, o item que vira plano guarda titulo, notas, fotos e datas, e nunca e apagado", () => {
  for (const [campos, lista] of [
    [{ lista: "entrada" }, "origem"], [{ lista: "proximas", hoje: "2020-01-01", sapo: true }, "origem"], [{ lista: "umdia" }, "origem"],
    [{ lista: "proximas", quando: "2020-01-01T10:00", alarme: "urgente" }, "origem"],
    [{ lista: "proximas", quando: "2099-01-01T10:00", alarme: "urgente", marcas: { quando: 5, feito: 0, quandoMao: 5 } }, "proximas"],
    [{ lista: "proximas", dia: "2099-01-01" }, "proximas"], [{ lista: "aguardando", quem: "Ana" }, "aguardando"], [{ lista: "referencia" }, "referencia"],
  ]) {
    const m = carregar({ itens: [Object.assign({ id: "i", titulo: "Original", nota: "minha nota", fotos: ["f1"] }, NAO_LIGADO, campos)] });
    const antes = m.it("i"), plano = virarEDecolar(m, "i"), it = m.it("i");
    assert.deepEqual([it.lista, it.plano, it.escala, it.antes], [lista, plano, null, { lista: campos.lista, plano: null, escala: null }], J(campos));
    for (const k of ["titulo", "nota", "fotos", "quando", "dia", "hoje", "alarme", "marcas", "quem", "criado"]) assert.deepEqual(it[k], antes[k], k);
    assert.deepEqual([m.pl(plano).origem, m.pl(plano).estado], ["i", "em_voo"]);
    assert.equal(m.r('__gravou.some(g => g[0] === "apagarItem")'), false);
  }
});

test("o item so muda ao decolar; se mudou antes disso, o plano decola e nao mexe nele", () => {
  for (const mudanca of ['PV.itens.get("i").feitoEm = 5', 'PV.itens.get("i").lista = "lixo"', 'PV.itens.delete("i")',
    'Object.assign(PV.itens.get("i"), { lista: "origem", plano: "outro", antes: { lista: "entrada", plano: null, escala: null } })',
    'Object.assign(PV.itens.get("i"), { lista: "aguardando", plano: "outro", antes: { lista: "aguardando", plano: null, escala: null } })']) {
    const m = carregar({ planos: [{ id: "outro", origem: "i" }], itens: [Object.assign({ id: "i", lista: "entrada" }, NAO_LIGADO)] });
    const original = J(m.it("i"));
    m.r('abrirAssistente({ destino: "Do item", deItem: "i" })');
    m.preencher(P1({ "w-destino": "Do item" }));
    acao(m, "w-seguir");
    escalaNova(m, "Escala");
    assert.equal(J(m.it("i")), original);
    m.r(`folhaAtual.W.p.rasc.passo = 4; redesenharFolha(); ${mudanca}`);
    m.preencher({ "w-primeira": "", "w-hoje": true });
    const antes = J(m.it("i")), id = W(m, "p.id");
    m.semTrava();
    m.r("decolar()");
    assert.deepEqual([m.pl(id).estado, J(m.it("i"))], ["em_voo", antes], mudanca);
  }
});

test("decolar de novo (outro aparelho) nao troca o 'antes' do item ja guardado", () => {
  const antes = { lista: "umdia", plano: null, escala: null };
  const m = carregar({ planos: [{ id: "p", estado: "rascunho", origem: "i", escalas: [esc("e1")], rasc: { passo: 4 } }], itens: [{ id: "i", lista: "origem", plano: "p", escala: null, antes }] });
  m.r('abrirAssistente({ planoId: "p" })');
  m.preencher({ "w-primeira": "", "w-hoje": true });
  m.semTrava();
  m.r("decolar()");
  assert.deepEqual([m.it("i").lista, m.it("i").antes, m.pl("p").estado], ["origem", antes, "em_voo"]);
});

test("item de um plano vira plano que chega na escala dele; sem escala ou com escala apagada, no destino", () => {
  for (const [lista, escala, esperada] of [["passo", "e1", "e1"], ["proximas", "e2", "e2"], ["passo", null, null], ["passo", "apagada", null]]) {
    const m = carregar({ planos: [PLANO], itens: [{ id: "i", lista, escala }] });
    m.semTrava();
    m.r('virarPlano("i")');
    assert.equal(m.r("PV.planos.size"), 1, "ainda nao criou nada");
    m.preencher(P1({ "w-destino": "Filho" }));
    acao(m, "w-seguir");
    const id = W(m, "p.id");
    assert.deepEqual([m.pl(id).chega, m.it("i").plano], [[{ plano: "p", escala: esperada }], "p"]);
  }
});

test("voo filho leva a rota do pai, ate o Sem rota escolhido, e o rumo antigo nao o leva para outra rota", () => {
  for (const [pai, esperada] of [["a", "familia"], ["b", ""]]) {
    const m = carregar({ planos: [{ id: pai, destino: "Pai", rota: esperada, rumo: "Saúde", escalas: [esc("e1")] }], itens: [{ id: "i", lista: "proximas", plano: pai, escala: "e1" }] });
    m.r('botoesMudaramEm = 0; virarPlano("i")');
    assert.deepEqual([W(m, "p.chega"), W(m, "p.rota"), W(m, "p.rumo")], [[{ plano: pai, escala: "e1" }], esperada, "Saúde"], pai);
  }
});

test("tocar de novo abre o mesmo rascunho, e o item mostra que tem um", () => {
  const m = carregar({ itens: [Object.assign({ id: "i", lista: "entrada" }, NAO_LIGADO)] });
  assert.ok(!m.r('etiquetas(PV.itens.get("i"))').includes("plano em rascunho"));
  m.r('virarPlano("i")');
  m.preencher(P1({ "w-destino": "Meu plano" }));
  acao(m, "w-seguir");
  m.preencher({ "w-escala": "" });
  const id = W(m, "p.id");
  m.r("fecharFolha()");
  assert.match(m.r('etiquetas(PV.itens.get("i"))'), /plano em rascunho/);
  m.r('virarPlano("i")');
  assert.deepEqual([W(m, "p.id"), m.r("PV.planos.size")], [id, 1]);
});

test("item concluido, no lixo, guardado ou que sumiu nao vira plano", () => {
  const m = carregar({ itens: [{ id: "a", lista: "proximas", feitoEm: 5 }, { id: "b", lista: "lixo" }, { id: "c", lista: "origem" }, { id: "d", lista: "feito", feitoEm: 5 }] });
  for (const id of ["a", "b", "c", "d", "sumiu"]) {
    m.r(`virarPlano("${id}")`);
    assert.deepEqual([m.r("folhaAtual"), m.r("__brindes").pop()], [null, "Este item já mudou em outro lugar."], id);
  }
});

test("Virar plano na ficha abre o assistente por cima dela, com o que ele escreveu", async () => {
  const m = carregar({ itens: [Object.assign({ id: "i", lista: "umdia", titulo: "Antes" }, NAO_LIGADO)] });
  m.r('abrirEdicao("i")');
  m.r('folhaAtual.E.titulo = "Escrito agora"');
  m.semTrava();
  await m.r('ACOES["virar-plano"]({ id: "i" })');
  assert.deepEqual([m.it("i").titulo, W(m, "p.destino"), W(m, "p.origem")], ["Escrito agora", "Escrito agora", "i"]);
});

/* ---------- a primeira acao e os textos dos planos que decolam junto ---------- */
test("primeira acao: id fixo, na primeira escala (ou sem escala); se ja existe, editada ou concluida, nao muda", () => {
  for (const [escalas, existente] of [[[esc("e1")], false], [[], false], [[esc("e1")], true]]) {
    const m = carregar({ planos: [{ id: "p", estado: "rascunho", escalas, rasc: { passo: 4 } }], itens: existente ? [{ id: "acao-p", titulo: "editada", lista: "feito", feitoEm: 7 }] : [] });
    m.r('abrirAssistente({ planoId: "p" })');
    m.preencher({ "w-primeira": " Ligar ", "w-hoje": true });
    m.semTrava();
    m.r("decolar(); decolar()");
    const it = m.it("acao-p");
    if (existente) assert.deepEqual([it.titulo, it.feitoEm, it.lista], ["editada", 7, "feito"]);
    else assert.deepEqual([it.titulo, it.lista, it.plano, it.escala, !!it.hoje, it.importante], ["Ligar", "proximas", "p", escalas.length ? "e1" : null, true, true]);
    assert.equal(m.r('[...PV.itens.values()].filter(i => i.plano === "p").length'), 1);
  }
});

test("quem decola junto leva o seu item, a sua primeira acao e o que ficou digitado; a fila vai em ordem", () => {
  const textos = { escala: "Pergunta no ar", risco: "Chuva", desvio: "Esperar", passos: { f1: "Passo digitado" } };
  const m = carregar({
    planos: [{ id: "pai", estado: "rascunho", escalas: [esc("e1")], rasc: { passo: 4, hoje: false } },
      { id: "filho", estado: "rascunho", origem: "i", escalas: [esc("f1")], chega: [{ plano: "pai", escala: "e1" }], rasc: { passo: 4, primeira: "Ligar", hoje: false, textos } }],
    itens: [Object.assign({ id: "i", lista: "entrada" }, NAO_LIGADO)],
  });
  m.r('abrirAssistente({ planoId: "pai" })');
  m.preencher({ "w-primeira": "Pesquisar", "w-hoje": false });
  m.semTrava();
  m.r("__gravou = []; decolar()");
  assert.deepEqual([m.it("i").lista, m.it("i").plano], ["origem", "filho"]);
  assert.deepEqual([m.it("acao-pai").titulo, m.it("acao-filho").titulo, m.it("acao-filho").escala, m.it("acao-filho").hoje], ["Pesquisar", "Ligar", "f1", null]);
  assert.deepEqual(m.pl("filho").tempestades.map(t => [t.nome, t.planoB, t.escala]), [["Chuva", "Esperar", "f1"]]);
  assert.deepEqual(m.r('acoesDoPlano("filho").filter(i => i.lista === "passo")').map(i => [i.titulo, i.escala]).sort(), [["Passo digitado", "f1"], ["Pergunta no ar", null]]);
  const fila = m.r("__gravou").map(g => (g[0] === "plano" ? "plano" : g[1].id === "i" ? "origem" : g[1].id.startsWith("acao-") ? "acao" : "passo"));
  assert.ok(fila.lastIndexOf("plano") < fila.indexOf("origem") && fila.indexOf("origem") < fila.indexOf("acao"), fila.join());
});

/* ---------- o "+" ---------- */
test("defeito 3: no '+', varias linhas, foto ou lembrete viram item antes, e o item fica se ele desistir", () => {
  for (const [c, esperado] of [
    [{ tipo: "entrada", texto: "Loja\nver o metrô\nligar" }, ["entrada", "Loja", "ver o metrô\nligar", [], null]],
    [{ tipo: "tarefa", texto: "", fotos: ["f1"] }, ["entrada", "Foto", "", ["f1"], null]],
    [{ tipo: "lembrete", texto: "Loja", lembrete: "2099-01-01T10:00", alarme: "urgente" }, ["proximas", "Loja", "", [], "2099-01-01T10:00"]],
  ]) {
    const m = carregar();
    m.r(`abrirCaptura("${c.tipo}"); Object.assign(C, ${J(c)})`);
    m.preencher({});
    m.semTrava();
    m.r("capturarPlano()");
    const it = m.r("[...PV.itens.values()]")[0];
    assert.deepEqual([it.lista, it.titulo, it.nota, it.fotos, it.quando], esperado);
    assert.equal(it.alarme, c.alarme);
    assert.deepEqual([W(m, "p.origem"), W(m, "p.destino"), m.r("pilhaDeFolhas.length")], [it.id, it.titulo, 1], "a captura fecha e o assistente abre no lugar");
    m.preencher(P1({ "w-destino": it.titulo }));
    m.r("fecharFolha()");
    assert.deepEqual([m.r("PV.itens.size"), m.r("PV.planos.size")], [1, 0]);
    m.semTrava();
    m.r("capturarPlano()");
    assert.equal(m.r("PV.itens.size"), 1, "a captura ja foi usada");
  }
});

test("no '+', uma linha so nao cria item, mas o texto fica guardado no rascunho; sem texto, nada e criado", () => {
  const m = carregar();
  m.r('abrirCaptura("entrada"); C.texto = "  Abrir uma loja "');
  m.semTrava();
  m.r("capturarPlano()");
  m.preencher(P1());
  m.r("fecharFolha()");
  assert.deepEqual([m.r("PV.itens.size"), m.r("[...PV.planos.values()].map(p => [p.destino, p.estado])")], [0, [["Abrir uma loja", "rascunho"]]]);
  const n = carregar();
  n.r('abrirCaptura("entrada")');
  n.semTrava();
  n.r("capturarPlano()");
  n.preencher(P1({ "w-destino": "" }));
  n.r("fecharFolha()");
  assert.deepEqual([n.r("PV.itens.size"), n.r("PV.planos.size")], [0, 0]);
});

test("no '+', lembrete com data e sem texto nao cria um lembrete chamado Foto", () => {
  const m = carregar();
  m.r('abrirCaptura("lembrete"); Object.assign(C, { texto: " ", lembrete: "2099-01-01T10:00" })');
  m.semTrava();
  m.r("capturarPlano()");
  assert.deepEqual([m.r("PV.itens.size"), m.r("!!folhaAtual.captura"), m.r("C.lembrete"), m.r("__brindes").pop()], [0, true, "2099-01-01T10:00", "Escreva alguma coisa primeiro."]);
});

test("foto lenta: no '+' com uma linha so, Plano de voo cria o item, e a foto vai para ele quando termina de subir", async () => {
  const m = carregar();
  m.r('var __fim = []; Cap.fotos = { upload: () => new Promise(ok => { __fim.push(id => ok({ id })); }) }');
  m.r('abrirCaptura("entrada"); C.texto = "Abrir loja"; capAnexar({ name: "f.png", type: "image/png", size: 10 })');
  m.semTrava();
  m.r("capturarPlano()");
  const id = W(m, "p.origem");
  assert.equal(m.it(id).titulo, "Abrir loja");
  m.r('__fim[0]("f1")');
  await new Promise(ok => setTimeout(ok, 5));
  assert.deepEqual(m.it(id).fotos, ["f1"]);
});

test("triagem: virar plano guarda o titulo editado e mantem o item", async () => {
  const m = carregar({ itens: [Object.assign({ id: "i", lista: "entrada", titulo: "Antes" }, NAO_LIGADO)] });
  m.r('abrirTriagem("i")');
  m.preencher({ "t-titulo": "Editado" });
  m.semTrava();
  await m.r('triar("plano")');
  assert.deepEqual([m.it("i").titulo, m.it("i").lista, W(m, "p.destino"), W(m, "p.origem")], ["Editado", "entrada", "Editado", "i"]);
});

test("rascunho com o destino apagado guarda o resto e mantem o ultimo destino", () => {
  const m = carregar();
  const id = noPasso2(m);
  acao(m, "w-voltar");
  m.preencher(P1({ "w-destino": " ", "w-porque": "motivo novo" }));
  assert.deepEqual([m.r("guardarAssistente()"), m.r("guardarAssistente()")], [true, false]);
  m.r("fecharFolha()");
  assert.deepEqual([m.pl(id).destino, m.pl(id).porque, m.r("__brindes").pop()], ["Abrir uma loja", "motivo novo", "Rascunho guardado."]);
});

test("toque duplo na folha da vez: nao conclui o passo que subiu para o lugar", () => {
  const m = carregar({ planos: [PLANO], itens: [{ id: "a" }, { id: "b" }] });
  m.r('abrirVez("p")');
  m.semTrava();
  m.r('ACOES.concluir({ id: "a" }); ACOES.concluir({ id: "b" })');
  assert.deepEqual([!!m.it("a").feitoEm, !!m.it("b").feitoEm], [true, false]);
});

/* ---------- rota e destino final ---------- */
test("assistente mostra rota em pilulas e dica do rumo antigo", () => {
  const m = carregar({ planos: [{ id: "r", estado: "rascunho", destino: "Abrir uma loja", rumo: "Crescer a empresa", rasc: { passo: 1 } }] });
  m.r('abrirAssistente({ planoId: "r" })');
  const h = m.html();
  assert.ok(!h.includes('id="w-rumo"'), "o campo de rumo saiu da tela");
  assert.match(h, /data-acao="w-rota" data-v="" aria-pressed="true">Sem rota/);
  for (const [id, nome] of [["trabalho", "Trabalho"], ["familia", "Família"], ["saude", "Saúde"], ["pessoal", "Pessoal"]]) assert.match(h, new RegExp(`data-acao="w-rota" data-v="${id}" aria-pressed="false">${nome}`));
  assert.match(h, /Rumo antigo: “Crescer a empresa”/);
  for (const id of ["w-destino", "w-porque", "w-data"]) assert.match(h, new RegExp(`<label class="rotulo" for="${id}">`), "rotulo visivel: " + id);
  acao(m, "w-rota", { v: "saude" });
  assert.match(m.html(), /data-v="saude" aria-pressed="true"/);
  assert.ok(!m.html().includes("Rumo antigo"), "com rota escolhida a dica some");
  assert.deepEqual([W(m, "p.rota"), W(m, "p.rumo"), planosGravados(m).pop().rota], ["saude", "Crescer a empresa", "saude"]);
  acao(m, "w-rota", { v: "" });
  assert.equal(W(m, "p.rota"), "", "Sem rota fica gravado como vazio");
});

test("destino final do zero nasce em voo e final; a folha lembra o que foi digitado ao trocar a rota", () => {
  const m = carregar();
  m.r('ACOES["novo-destino-final"]({})');
  assert.match(m.html(), /Novo destino final/);
  m.preencher({ "df-destino": "Loja vendendo sozinha", "df-porque": "liberdade", "df-data": "2027-06-01" });
  m.semTrava(); m.r('ACOES_PLANOS["df-rota"]({ v: "trabalho" })');
  assert.match(m.html(), /value="Loja vendendo sozinha"/);
  m.preencher({ "df-destino": "Loja vendendo sozinha", "df-porque": "liberdade", "df-data": "2027-06-01" });
  m.semTrava(); m.r('ACOES_PLANOS["df-criar"]()');
  const p = planosGravados(m)[0];
  assert.deepEqual([p.final, p.estado, p.destino, p.porque, p.data, p.rota, p.escalas], [true, "em_voo", "Loja vendendo sozinha", "liberdade", "2027-06-01", "trabalho", []]);
  assert.deepEqual(foiPara(m), ["planos", p.id, null]);
  const n = carregar();
  n.r("abrirDestinoFinal()"); n.preencher({ "df-destino": "  " }); n.semTrava(); n.r('ACOES_PLANOS["df-criar"]()');
  assert.deepEqual([planosGravados(n).length, n.r("__brindes")], [0, ["Diga qual é o destino."]]);
});

test("assistente em modo final pula as tempestades e mostra os voos", () => {
  const m = carregar({ planos: [{ id: "v", destino: "Voo que chega", chega: [{ plano: "f", escala: null }] }, { id: "f", estado: "rascunho", destino: "Meta", final: true, rasc: { passo: 1 } }] });
  m.r('abrirAssistente({ planoId: "f" })');
  assert.match(m.html(), /Novo destino final/);
  assert.match(m.html(), /O que é chegar lá\?/);
  assert.match(m.html(), /aria-label="Passo 1 de 3"/);
  acao(m, "w-seguir");
  const h = m.html();
  assert.match(h, /Que voo leva até lá\?/);
  assert.match(h, /data-acao="w-outro-plano" data-escala=""/);
  assert.match(h, /Voo que chega/);
  assert.ok(!h.includes("É uma escala") && !h.includes('id="w-escala"'), "sem formulario de escalas");
  acao(m, "w-seguir");   // sem escalas e sem nenhum voo novo: um final segue mesmo assim
  assert.equal(W(m, "p.rasc.passo"), 4, "pulou as tempestades");
  assert.match(m.html(), /Decolagem/);
  acao(m, "w-voltar");
  assert.equal(W(m, "p.rasc.passo"), 2);
  acao(m, "w-voltar");
  assert.equal(W(m, "p.rasc.passo"), 1);
});

test("abrirAssistente com final cria o rascunho com final, rota, porque e estimativa; decolar mantem o final", () => {
  const m = carregar();
  m.r('abrirAssistente({ final: true, destino: "Meta", porque: "x", rota: "saude", data: "2027-01-01", guardar: true })');
  const g = planosGravados(m)[0];
  assert.deepEqual([g.estado, g.final, g.porque, g.rota, g.data], ["rascunho", true, "x", "saude", "2027-01-01"]);
  acao(m, "w-seguir"); acao(m, "w-seguir");
  m.semTrava();
  const subiram = m.r("decolar().length");
  assert.equal(subiram, 1);
  const p = planosGravados(m).pop();
  assert.deepEqual([p.estado, p.final, p.rota], ["em_voo", true, "saude"]);
});

test("Responder perguntas leva destino, porque, rota e estimativa para o assistente em modo final", () => {
  const m = carregar();
  m.r("abrirDestinoFinal()");
  m.preencher({ "df-destino": "Meta", "df-porque": "x", "df-data": "2027-01-01" });
  m.semTrava(); m.r('ACOES_PLANOS["df-rota"]({ v: "familia" })');
  m.preencher({ "df-destino": "Meta", "df-porque": "x", "df-data": "2027-01-01" });
  m.semTrava(); m.r('ACOES_PLANOS["df-perguntas"]()');
  assert.deepEqual([W(m, "p.final"), W(m, "p.destino"), W(m, "p.porque"), W(m, "p.rota"), W(m, "p.data"), W(m, "p.rasc.passo"), m.r("pilhaDeFolhas.length")], [true, "Meta", "x", "familia", "2027-01-01", 1, 1]);
});

test("'Sem rota' escolhido num plano com rumo Saude fica gravado e sobrevive ao conferirAssistente", () => {
  const m = carregar({ planos: [{ id: "r", estado: "rascunho", destino: "Meta", rumo: "Saúde", rasc: { passo: 1 } }] });
  m.r("Banco.plano = p => { completarRota(p); p.mudado = agora(); PV.planos.set(p.id, p); __gravou.push(['plano', copia(p)]); }");
  m.r('abrirAssistente({ planoId: "r" })');
  assert.match(m.html(), /data-v="saude" aria-pressed="true"/, "o rumo que casa com uma rota ja aparece escolhido");
  assert.ok(!m.html().includes("Rumo antigo"));
  acao(m, "w-rota", { v: "" });
  assert.equal(m.r('PV.planos.get("r").rota'), "");
  acao(m, "w-rota", { v: "" });  // outro toque: conferirAssistente nao pode trazer a Saude de volta
  assert.deepEqual([W(m, "p.rota"), m.r('PV.planos.get("r").rota')], ["", ""]);
  assert.match(m.html(), /data-v="" aria-pressed="true"/);
  assert.ok(!m.html().includes("Rumo antigo"));
});

test("rumo que nao casa com nenhuma rota continua com a dica", () => {
  const m = carregar({ planos: [{ id: "r", estado: "rascunho", destino: "Meta", rumo: "Crescer", rasc: { passo: 1 } }] });
  m.r('abrirAssistente({ planoId: "r" })');
  assert.match(m.html(), /Rumo antigo: “Crescer”/);
});

test("o assistente escuta so os campos dele: digitar num w- agenda a gravacao, num campo de outra folha nao", () => {
  const m = carregar();
  const id = noPasso2(m);
  m.r("PAUSA_PARA_GUARDAR = 5");
  m.preencher({ "w-escala": "Digitando" });
  m.r('asDigitou({ target: { id: "c-texto" } })');
  assert.equal(m.pl(id).rasc.textos.escala, "");
  m.r('asDigitou({ target: { id: "w-escala" } })');
  return new Promise(ok => setTimeout(ok, 30)).then(() => assert.equal(m.pl(id).rasc.textos.escala, "Digitando"));
});

/* ---------- virar plano de um item de lista: os itens de dentro viram passos ---------- */
const VIAGENS = { "lista.v": { nome: "Viagens", ordem: 1, ver: "lista", relembrar: false, colunas: [{ id: "a", nome: "A fazer" }], criada: 1 } };
const daViagem = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "colecao", colecao: "v", coluna: "a", plano: null, escala: null }, mais);
/* a viagem com três itens abertos dentro (fora da ordem de criação), um ticado, uma tarefa e um neto */
const VIAGEM = () => [
  daViagem("viagem", { titulo: "Viagem ao Japão", ordemLista: 1, criado: 1 }),
  daViagem("mala", { dentroDe: "viagem", ordemLista: 3, criado: 2 }),
  daViagem("passagem", { dentroDe: "viagem", ordemLista: 2, criado: 3 }),
  daViagem("hotel", { dentroDe: "viagem", ordemLista: 1, criado: 4 }),
  daViagem("visto", { dentroDe: "viagem", ordemLista: 4, criado: 5, feitoEm: 99 }),
  daViagem("cambio", { dentroDe: "viagem", ordemLista: 5, criado: 6, lista: "proximas" }),
  daViagem("adaptador", { dentroDe: "mala", ordemLista: 1, criado: 7 }),
  daViagem("museu", { ordemLista: 2, criado: 8 }),
];
function comViagem() {
  const m = carregar({ itens: VIAGEM() });
  m.r(`PV.cfg = ${J(VIAGENS)}`);
  return m;
}
/* do passo 1 do assistente aberto até a decolagem, com uma escala */
function decolarDaqui(m, levar) {
  m.preencher(P1(Object.assign({ "w-destino": "Viagem ao Japão" }, levar === undefined ? {} : { "w-levar": levar })));
  acao(m, "w-seguir");
  escalaNova(m, "Reservas");
  acao(m, "w-seguir");
  m.preencher({ "w-temp-n": "", "w-temp-b": "" });
  acao(m, "w-seguir");
  m.preencher({ "w-primeira": "", "w-hoje": true });
  assert.match(m.html(), new RegExp(`<input type="checkbox" id="w-levar"${levar === false ? "" : " checked"}>`), "a caixa também na decolagem");
  const id = W(m, "p.id");
  m.semTrava();
  m.r("decolar()");
  return id;
}

test("virar plano de um item de lista: o assistente abre com o título e a caixa marcada para levar os 3 itens de dentro", () => {
  const m = comViagem();
  m.r('virarPlano("viagem")');
  assert.deepEqual([W(m, "p.destino"), W(m, "p.origem"), W(m, "p.rasc.levarDentro")], ["Viagem ao Japão", "viagem", true]);
  const h = m.html();
  assert.match(h, /<input type="checkbox" id="w-levar" checked>/);
  assert.match(h, /Levar os 3 itens de dentro como passos/);
  assert.match(h, /data-ajuda="levardentro"/);
  m.r("fecharFolha()");
  assert.equal(m.r("__gravou.length"), 0, "fechar o assistente não muda nada");
  for (const i of VIAGEM()) assert.equal(m.it(i.id).lista, i.lista, i.id);
  /* um item só, no singular; sem itens de dentro, sem a caixa */
  const um = carregar({ itens: [daViagem("x", { titulo: "Praia" }), daViagem("y", { dentroDe: "x" }), daViagem("z", { titulo: "Serra" })] });
  um.r(`PV.cfg = ${J(VIAGENS)}; virarPlano("x")`);
  assert.match(um.html(), /Levar o item de dentro como passo/);
  um.r('fecharFolha(); virarPlano("z")');
  assert.doesNotMatch(um.html(), /w-levar/);
});

test("decolar com a caixa marcada: os 3 itens de dentro viram passos na ordem da lista e continuam nela; apagar o plano devolve todos", () => {
  const m = comViagem();
  m.r('virarPlano("viagem")');
  const id = decolarDaqui(m);
  const e1 = m.pl(id).escalas[0].id;
  const passos = m.r(`acoesDoPlano(${J(id)}).filter(i => i.lista === "passo")`);
  assert.deepEqual(passos.map(i => i.id), ["hotel", "passagem", "mala"], "na ordem da lista");
  for (const p of passos) assert.deepEqual([p.lista, p.colecao, p.dentroDe, p.plano, p.escala], ["passo", "v", "viagem", id, e1], p.id);
  assert.deepEqual(m.r('itensDaLista("v").map(i => i.id)'), ["viagem", "hotel", "passagem", "mala", "adaptador", "visto", "cambio", "museu"], "continuam na lista");
  assert.deepEqual(["hotel", "passagem", "mala"].map(x => m.r(`marcaNaLista(PV.itens.get(${J(x)}))`)), ["passo do plano", "passo do plano", "passo do plano"]);
  assert.equal(m.r('situacaoNaLista(PV.itens.get("viagem"))'), "plano");
  const antes = Object.fromEntries(VIAGEM().map(i => [i.id, i]));
  for (const x of ["adaptador", "visto", "cambio", "museu"]) assert.deepEqual([m.it(x).lista, m.it(x).plano, m.it(x).dentroDe], [antes[x].lista, null, antes[x].dentroDe], x + " não muda");
  /* apagar o plano: a pergunta diz que eles voltam para a lista, e eles voltam */
  m.r(`fecharTodasAsFolhas(); pedirParaApagarPlano(${J(id)})`);
  assert.match(m.html(), /3 passos voltam para a lista Viagens\./);
  assert.doesNotMatch(m.html(), /para o Lixo/);
  sim(m);
  for (const x of ["hotel", "passagem", "mala"]) {
    const it = m.it(x);
    assert.deepEqual([it.lista, it.colecao, it.dentroDe, it.plano, it.escala, "ordem" in it], ["colecao", "v", "viagem", null, null, false], x);
  }
  assert.deepEqual([m.it("viagem").lista, m.it("viagem").plano], ["colecao", null]);
});

test("decolar com a caixa desmarcada: só o item vira plano; os de dentro ficam como estavam", () => {
  const m = comViagem();
  m.r('virarPlano("viagem")');
  const id = decolarDaqui(m, false);
  assert.equal(m.pl(id).origem, "viagem");
  assert.deepEqual(m.r(`acoesDoPlano(${J(id)}).filter(i => i.lista === "passo").map(i => i.id)`), []);
  const antes = Object.fromEntries(VIAGEM().map(i => [i.id, i]));
  for (const x of ["mala", "passagem", "hotel", "adaptador"]) assert.deepEqual([m.it(x).lista, m.it(x).plano, m.it(x).dentroDe], [antes[x].lista, null, antes[x].dentroDe], x);
  /* a escolha fica no rascunho: reabrir mostra a caixa como ele deixou */
  const n = comViagem();
  n.r('virarPlano("viagem")');
  n.preencher(P1({ "w-destino": "Viagem ao Japão", "w-levar": false }));
  acao(n, "w-seguir");
  n.r('fecharFolha(); virarPlano("viagem")');
  acao(n, "w-voltar");
  assert.match(n.html(), /<input type="checkbox" id="w-levar">/);
});
