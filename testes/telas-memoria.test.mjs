// A aba Memoria (src/telas-memoria.js): Anotacoes em arvore de pastas, Concluidos por dia com as milhas, Lixo
// (restaurar, esvaziar) e a busca local. O Registro tem o proprio arquivo de testes (telas-registro.test.mjs).
// As telas de Anotacoes vieram do 3.0 (testes/anotacoes.test.mjs, parte de tela).
import assert from "node:assert/strict";
import test from "node:test";
import { carregar, RUIM } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 11, 12, 0).getTime();  // 11/12/2026, meio-dia
const DIA = 864e5;
const SUBS = [{ id: "exames", nome: "Exames" }, { id: "consultas", nome: "Consultas" }];
const CFG = { "rota.saude": { subs: SUBS }, "rota.pessoal": { subs: [] } };
const nota = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "referencia", plano: null, escala: null }, mais);
const feito = (id, mais = {}) => Object.assign({ id, titulo: id, lista: "feito", plano: null, escala: null }, mais);
const memoria = (itens = [], sub = "anotacoes") => {
  const m = carregar({ agoraEm: AGORA, itens });
  m.r(`PV.cfg = ${J(CFG)}; T.rota = "memoria"; T.subs.memoria = ${J(sub)}; T.busca = ""; T.anotFechado.clear()`);
  return m;
};
const tela = m => m.r("telaMemoria()");
const toque = (m, nome, dados = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(dados)})`); };
const emOrdem = (h, ...ts) => { let p = -1; for (const x of ts) { const k = h.indexOf(x, p + 1); assert.ok(k > p, `"${x}" fora de ordem ou ausente`); p = k; } };
const conta = n => `<span class="conta">${n}</span>`;
/* o arquivo (concluidos e lixo) que o banco devolveria, e quantas vezes ele foi pedido */
const comArquivo = (m, lista) => m.r(`var __arq = 0; Banco.buscarArquivo = () => { __arq++; PV.arquivo = ${J(lista)}.map(i => novoItem(i)); return Promise.resolve(); }`);

/* ---------- a aba ---------- */
test("a aba Memoria: quinta na barra, com Anotacoes · Concluidos · Lixo · Registro e a busca local", () => {
  const m = memoria();
  assert.deepEqual(m.r('ABAS.map(a => [a.rota, a.nome, a.ordem]).find(a => a[0] === "memoria")'), ["memoria", "Memória", 5]);
  assert.match(m.r('ABAS.find(a => a.rota === "memoria").icone'), /^<svg/, "icone SVG, nunca emoji");
  const h = tela(m);
  emOrdem(h, 'data-acao="memoria-sub" data-v="anotacoes" aria-pressed="true">Anotações', 'data-v="concluidos" aria-pressed="false">Concluídos',
    'data-v="lixo" aria-pressed="false">Lixo', 'data-v="registro" aria-pressed="false">Registro', 'data-ajuda="memoria"');
  assert.match(h, /<label class="rotulo" for="mem-busca">Procurar<\/label><button type="button" class="ajuda" data-ajuda="membusca"/);
  assert.match(h, /<input type="search" id="mem-busca"[^>]*value=""/);
  assert.match(h, /<div id="mem-corpo" class="mem-corpo">/);
  assert.equal(m.r("TELAS.memoria === telaMemoria"), true);
  m.r('T.subs.memoria = "nada disso"');
  assert.match(tela(m), /data-v="listas" aria-pressed="true"/, "sub desconhecida vale como Listas, a primeira");
  for (const k of ["membusca", "lixo", "memoria", "referencia", "concluidos", "registro"]) assert.ok(m.r(`AJUDA[${J(k)}][1].length > 20`), k);
});

test("trocar de parte guarda a escolha; a busca continua a mesma", () => {
  const m = memoria();
  m.r('T.busca = "abc"');
  toque(m, "memoria-sub", { v: "lixo" });
  assert.equal(m.r("T.subs.memoria"), "lixo");
  assert.equal(m.r("T.busca"), "abc");
  toque(m, "memoria-sub", { v: "zzz" });
  assert.equal(m.r("T.subs.memoria"), "listas");
});

/* ---------- Anotacoes (do 3.0) ---------- */
test("Anotacoes em arvore de pastas, com + Anotacao e a busca pelo titulo e detalhes", () => {
  const m = memoria([nota("n1", { titulo: "Colesterol", rota: "saude", sub: "exames", criado: 2 }), nota("n2", { titulo: RUIM, rota: "saude", criado: 1, nota: "palavraunica" }),
    nota("n3", { titulo: "Solta", criado: 3 }), nota("n4", { titulo: "Outra", rota: "saude", sub: "consultas", criado: 4 })]);
  const h = tela(m);
  emOrdem(h, "Anotações", "Concluídos", "Lixo", "Registro", 'data-acao="anot-nova"', "+ Anotação", 'data-ajuda="referencia"',
    "Saúde" + conta("3 anotações"), "Exames" + conta("1 anotação"), "Colesterol", "Consultas" + conta("1 anotação"), "Outra",
    "Sem subcategoria" + conta("1 anotação"), "Sem pasta" + conta("1 anotação"), "Solta");
  assert.match(h, /<details class="dobra mem-pasta" open><summary id="anot-r_saude" data-acao="anot-recolher" data-k="r:saude">/);
  assert.ok(!h.includes(RUIM) && h.includes(m.r(`esc(${J(RUIM)})`)));
  assert.ok(!h.includes("style="), "sem estilo solto");
  assert.ok(!/data-deslizar/.test(h), "as anotacoes nao deslizam");
  assert.ok(!/data-acao="concluir"/.test(h), "anotacao nao se conclui pela lista");
  /* Sem pasta so tem Sem subcategoria: as linhas vao direto na pasta */
  assert.equal(h.split("Sem subcategoria").length, 2, "so a da Saude");
  m.r('T.busca = "palavraunica"');
  const b = tela(m);
  assert.ok(b.includes("Saúde" + conta("1 anotação")) && !b.includes("Colesterol") && !b.includes("Sem pasta"));
  m.r('T.busca = "PALAVRAÚNICA"');
  assert.ok(tela(m).includes("Saúde" + conta("1 anotação")), "acento e maiuscula nao fazem diferenca");
  m.r('T.busca = "zzz"');
  assert.ok(tela(m).includes("Nenhuma anotação com esse texto."));
  m.r('T.busca = ""; T.subs.memoria = "concluidos"');
  assert.ok(!tela(m).includes("+ Anotação"));
});

test("recolher uma pasta esconde as anotacoes dela; com busca tudo abre", () => {
  const m = memoria([nota("n1", { titulo: "Colesterol", rota: "saude", sub: "exames" })]);
  assert.ok(tela(m).includes("Colesterol"));
  m.r('var __parou = 0; ACOES_ANOTACOES["anot-recolher"]({ k: "r:saude" }, null, { preventDefault() { __parou++; } })');
  assert.equal(m.r("__parou"), 1, "o details nao abre nem fecha sozinho: quem manda e T.anotFechado");
  assert.ok(!tela(m).includes("Colesterol"));
  assert.match(tela(m), /<details class="dobra mem-pasta"><summary id="anot-r_saude"/);
  m.r('ACOES_ANOTACOES["anot-recolher"]({ k: "r:saude" })');
  m.r('ACOES_ANOTACOES["anot-recolher"]({ k: "r:saude:s:exames" })');
  assert.ok(!tela(m).includes("Colesterol"));
  m.r('T.busca = "colest"');
  assert.ok(tela(m).includes("Colesterol"));
});

test("Anotacoes vazia explica", () => {
  const h = tela(memoria([]));
  assert.ok(h.includes("Nenhuma anotação") && h.includes("Use + Anotação para tirar algo da cabeça sem virar tarefa."));
});

test("nenhum Referencia sobra na tela", () => {
  const m = memoria([nota("n1")]);
  assert.ok(!tela(m).includes("Referência"));
  assert.ok(!m.r('JSON.stringify(fxListas(PV.itens.get("n1")))').includes("Referência"));
  assert.ok(!m.r("JSON.stringify(AJUDA)").includes("Referência"));
  assert.ok(!m.r("JSON.stringify(NOME_DA_LISTA)").includes("Referência"));
});

test("+ Anotacao abre o despejo; a anotacao abre a ficha e vira tarefa pelo ⋯", async () => {
  const m = memoria([nota("n1", { titulo: "Senha do wifi", rota: "saude" })]);
  toque(m, "anot-nova");
  assert.equal(m.r("!!(folhaAtual && folhaAtual.captura) && C.tipo"), "despejo");
  m.r("fecharFolha()");
  assert.match(tela(m), /<button type="button" class="corpo" data-acao="anot-abrir" data-id="n1">/);
  toque(m, "anot-abrir", { id: "n1" });
  assert.equal(m.r("folhaAtual.id"), "n1");
  toque(m, "ficha-mais", { id: "n1" });
  assert.match(m.html(), /data-acao="ficha-virar-tarefa" data-id="n1"/);
  m.semTrava();
  await m.r('ACOES["ficha-virar-tarefa"]({ id: "n1" })');
  assert.equal(m.it("n1").lista, "proximas");
  assert.equal(m.it("n1").rota, "saude", "na mesma pasta");
  assert.equal(m.r("__brindes").pop(), "Virou tarefa em Próximas ações.");
});

test("vista pela ultima vez: so na tela, sem gravar", () => {
  const m = memoria([nota("n1", { titulo: "Senha do wifi", criado: 2 }), nota("n2", { titulo: "Placa do carro", criado: 1 })]);
  assert.ok(!tela(m).includes("vista às"));
  toque(m, "anot-abrir", { id: "n1" });
  m.r("fecharFolha()");
  const h = tela(m), linha = h.slice(h.indexOf("Senha do wifi"), h.indexOf("Placa do carro"));
  assert.ok(h.indexOf("Placa do carro") > h.indexOf("Senha do wifi"));
  assert.match(linha, /<span class="etq">vista às 12:00<\/span>/);
  assert.ok(!h.slice(h.indexOf("Placa do carro")).includes("vista às"));
  assert.equal(m.r("__gravou.length"), 0, "ver nao grava nada");
});

/* ---------- a busca local ---------- */
test("a busca local refaz so a lista, sem refazer a pagina (o teclado do celular nao perde a palavra)", () => {
  const m = memoria([nota("n1", { titulo: "Colesterol", rota: "saude" }), nota("n2", { titulo: "Placa do carro" })]);
  const antes = m.r("__desenhou");
  m.r('memDigitou({ target: { id: "mem-busca", value: "placa" } })');
  assert.equal(m.r("T.busca"), "placa");
  const corpo = m.el("mem-corpo").innerHTML;
  assert.ok(corpo.includes("Placa do carro") && !corpo.includes("Colesterol"));
  assert.equal(m.r("__desenhou"), antes, "a pagina nao foi refeita");
  m.r('memDigitou({ target: { id: "outro", value: "x" } })');
  assert.equal(m.r("T.busca"), "placa", "outro campo nao mexe na busca");
});

/* ---------- Concluidos ---------- */
test("Concluidos por dia, o mais novo primeiro, com a soma das milhas de cada dia", () => {
  const ontem = AGORA - DIA, anteontem = AGORA - 2 * DIA;
  const m = memoria([feito("a", { titulo: "Ligar para o banco", milhas: 500, feitoEm: ontem + 3600e3 }), feito("b", { titulo: RUIM, milhas: 250, feitoEm: ontem }),
    feito("c", { titulo: "Pagar o boleto", milhas: 100, feitoEm: anteontem }), feito("p", { titulo: "Passo do plano", plano: "x", feitoEm: anteontem + 60e3 })], "concluidos");
  m.r('PV.itens.delete("a"); PV.itens.delete("b"); PV.itens.delete("c")');  // no banco de verdade, o concluido fora de plano fica so no arquivo
  m.r(`PV.arquivo = ${J([feito("a", { titulo: "Ligar para o banco", milhas: 500, feitoEm: ontem + 3600e3 }), feito("b", { titulo: RUIM, milhas: 250, feitoEm: ontem }),
    feito("c", { titulo: "Pagar o boleto", milhas: 100, feitoEm: anteontem }), feito("p", { titulo: "Passo do plano (copia velha)", plano: "x", feitoEm: anteontem + 60e3 }),
    { id: "l", titulo: "No lixo", lista: "lixo" }])}.map(i => novoItem(i))`);
  const h = tela(m);
  emOrdem(h, "Ontem", "2 tarefas · 750 milhas", "Ligar para o banco", "500 milhas", m.r(`esc(${J(RUIM)})`), "250 milhas",
    "09/12", "2 tarefas · 350 milhas", "Passo do plano", "Pagar o boleto");
  assert.ok(!h.includes("Passo do plano (copia velha)"), "o que esta na memoria vale mais que a copia do arquivo");
  assert.ok(!h.includes("No lixo") && !h.includes(RUIM));
  assert.match(h, /<button type="button" class="bt leve mem-restaurar" data-acao="restaurar" data-id="a">/);
  assert.ok(!/data-deslizar/.test(h) && !/data-acao="concluir"/.test(h), "concluido nao desliza nem reabre pela caixa");
  assert.ok(!h.includes("style="));
  m.r('T.busca = "boleto"');
  const b = tela(m);
  assert.ok(b.includes("Pagar o boleto") && !b.includes("Ligar para o banco") && b.includes("1 tarefa · 100 milhas"));
  m.r('T.busca = "zzz"');
  assert.ok(tela(m).includes("Nenhum item com esse texto."));
  m.r('T.busca = ""; PV.arquivo = []; PV.itens.delete("p")');
  assert.ok(tela(m).includes("Nada concluído por aqui"));
});

test("Restaurar devolve para Proximas acoes, uma vez so (o toque repetido nao restaura a linha de baixo)", () => {
  const m = memoria([], "concluidos");
  m.r(`PV.arquivo = ${J([feito("a", { feitoEm: AGORA - DIA }), feito("b", { feitoEm: AGORA - DIA })])}.map(i => novoItem(i))`);
  toque(m, "restaurar", { id: "a" });
  const a = m.it("a");
  assert.deepEqual([a.lista, a.feitoEm], ["proximas", null]);
  assert.equal(m.r('PV.arquivo.some(i => i.id === "a")'), false);
  assert.equal(m.r("__brindes").pop(), "Voltou para as próximas ações.");
  m.r('ACOES.restaurar({ id: "b" })');  // o segundo toque do mesmo dedo cai na linha que subiu
  assert.equal(m.r('PV.arquivo.find(i => i.id === "b").lista'), "feito");
  assert.equal(m.r("__gravou.length"), 1);
});

test("Concluidos e Lixo vem do arquivo: pedido ao entrar na parte, nunca ao desenhar; enquanto nao chega, a dica e Buscar mais antigos", async () => {
  const m = memoria([]);
  comArquivo(m, [feito("a", { titulo: "Do arquivo", feitoEm: AGORA - DIA })]);
  for (const s of ["anotacoes", "concluidos", "lixo", "registro"]) { m.r(`T.subs.memoria = ${J(s)}`); tela(m); }
  assert.equal(m.r("__arq"), 0, "desenhar nao pede nada");
  m.r('T.subs.memoria = "anotacoes"');
  toque(m, "memoria-sub", { v: "concluidos" });
  assert.equal(m.r("__arq"), 1);
  assert.match(tela(m), /Buscando os mais antigos…/);
  await m.esperar();
  let h = tela(m);
  assert.ok(h.includes("Do arquivo") && !h.includes("Buscando os mais antigos") && !h.includes("Buscar mais antigos"));
  toque(m, "memoria-sub", { v: "lixo" });
  assert.equal(m.r("__arq"), 2, "cada entrada busca de novo: o que foi para o lixo agora aparece");
  await m.esperar();
  /* sem internet: o erro do banco nao fica no topo de todas as abas; a dica e o botao tentam de novo */
  m.r('PV.erro = ""; Banco.buscarArquivo = () => { __arq++; PV.erro = "Não consegui abrir o arquivo agora (sem conexão?)."; return Promise.resolve(); }');
  toque(m, "memoria-sub", { v: "concluidos" });
  await m.esperar();
  assert.equal(m.r("PV.erro"), "");
  h = tela(m);
  assert.match(h, /Mostrando só o que está neste aparelho\./);
  assert.match(h, /<button type="button" class="bt" data-acao="mem-arquivo">Buscar mais antigos<\/button>/);
  toque(m, "mem-arquivo");
  assert.equal(m.r("__arq"), 4);
  toque(m, "memoria-sub", { v: "anotacoes" });
  assert.equal(m.r("__arq"), 4, "Anotacoes nao precisa do arquivo");
});

/* ---------- Lixo ---------- */
test("Lixo: restaurar, e esvaziar com confirmacao; um brinde so, depois de apagar", () => {
  const m = memoria([], "lixo");
  m.r(`PV.arquivo = ${J([{ id: "x", titulo: "Velho", lista: "lixo", mudado: 1 }, { id: "y", titulo: RUIM, lista: "lixo", mudado: 2 }, feito("f", { feitoEm: AGORA - DIA })])}.map(i => Object.assign(novoItem(i), { mudado: i.mudado || 0 }))`);
  const h = tela(m);
  emOrdem(h, 'data-acao="esvaziar-lixo"', "Esvaziar lixo", 'data-ajuda="lixo"', m.r(`esc(${J(RUIM)})`), "Velho");
  assert.ok(!h.includes(RUIM) && !h.includes(">f<"));
  assert.match(h, /data-acao="restaurar" data-id="x"/);
  assert.ok(!/data-deslizar/.test(h) && !/data-acao="concluir"/.test(h));
  toque(m, "esvaziar-lixo");
  assert.match(m.html(), /Apagar de vez 2 itens do lixo\? Não dá para desfazer\./);
  assert.deepEqual(m.r('__gravou.filter(g => g[0] === "apagarItem")'), [], "so depois de confirmar");
  m.semTrava();
  m.r('ACOES["confirmar-ok"]()');
  assert.deepEqual(m.r('__gravou.filter(g => g[0] === "apagarItem").map(g => g[1]).sort()'), ["x", "y"]);
  assert.deepEqual(m.r("__brindes"), ["Lixo esvaziado: 2 itens apagados de vez."]);
  assert.deepEqual(m.r("PV.arquivo.map(i => i.id)"), ["f"]);
  const vazio = tela(m);
  assert.ok(vazio.includes("Lixo vazio") && !vazio.includes('data-acao="esvaziar-lixo"'));
});

/* ---------- fix round 1: o passo concluido que espera a mae aberta ---------- */
test("Concluidos: o passo concluido antes de hoje que espera a mae aberta aparece no dia dele, com Restaurar; o de hoje, so amanha, como as outras", () => {
  const t = (id, mais) => Object.assign({ id, titulo: id, lista: "proximas", plano: null, escala: null }, mais);
  const m = memoria([t("mae", { titulo: "Pagar boleto" }), t("ontem", { titulo: "Achar o código", pai: "mae", ordem: 0, feitoEm: AGORA - DIA }),
    t("hoje", { titulo: "Pagar no app", pai: "mae", ordem: 1, feitoEm: AGORA - 60000 }), t("aberto", { pai: "mae", ordem: 2 }),
    t("soltaOntem", { titulo: "Solta de ontem", feitoEm: AGORA - DIA })], "concluidos");
  const h = tela(m);
  emOrdem(h, "Ontem", "1 tarefa", "Achar o código");
  assert.ok(!h.includes("Pagar no app") && !h.includes("Solta de ontem"), "o de hoje e a solta (que a arrumacao do dia guarda) ainda nao");
  assert.match(h, /data-acao="restaurar" data-id="ontem"/);
  m.r(`PV.arquivo = [novoItem(${J(t("ontem", { titulo: "Achar o código", lista: "feito", pai: "mae", feitoEm: AGORA - DIA }))})]`);
  assert.equal((tela(m).match(/Achar o código/g) || []).length, 1, "sem repetir o que tambem esta no arquivo");
});
