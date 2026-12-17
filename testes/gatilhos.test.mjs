// A lista de gatilhos do Ditado (src/gatilhos.js): leitura tolerante da config, as regras de validacao (as mesmas do PC),
// o link de teste e a gravacao pela Banco.cfg. Links de exemplo apenas (https://exemplo.com).
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const J = JSON.stringify;
const com = cfg => { const m = carregar({}); m.r(`PV.cfg = ${J(cfg)}`); return m; };
const lista = cfg => com(cfg).r("gatLista()");
const validar = l => carregar({}).r(`gatValidar(${J(l)})`);
const g = (frase, atalho = "", link = "https://exemplo.com/{busca}") => ({ frase, atalho, link });

test("a chave da config", () => {
  assert.equal(carregar({}).r("GAT_CHAVE"), "ditado.gatilhos");
});

test("gatLista: tolera lixo como o Ditado", () => {
  assert.deepEqual(lista({}), []);
  for (const lixo of [null, "x", 3, {}, { frase: "a", link: "b" }]) assert.deepEqual(lista({ "ditado.gatilhos": lixo }), []);
  const boa = { frase: "Pesquisar produto", atalho: "  PP ", link: "https://exemplo.com/{busca}" };
  const r = lista({ "ditado.gatilhos": [
    null, 7, "texto", [], { frase: "sem link" }, { link: "https://exemplo.com" }, { frase: "  ", link: "https://exemplo.com" },
    { frase: "x", link: "  " }, { frase: 5, link: "https://exemplo.com" }, { frase: "x", link: 5 },
    boa, { frase: "Sem atalho", link: "https://exemplo.com/a", atalho: 9 }] });
  assert.deepEqual(r, [{ frase: "Pesquisar produto", atalho: "pp", link: "https://exemplo.com/{busca}" },
    { frase: "Sem atalho", atalho: "", link: "https://exemplo.com/a" }]);
});

test("gatDobrar: minusculo, sem acento, pontuacao vira espaco", () => {
  const m = carregar({});
  assert.equal(m.r(`gatDobrar("Métricas Ação")`), "metricas acao");
  assert.equal(m.r(`gatDobrar("  Pesquisar,   Produto! ")`), "pesquisar produto");
});

test("gatValidar: lista boa nao tem erro", () => {
  assert.deepEqual(validar([g("Pesquisar produto", "pp"), g("Lembrar o time", "lt", "http://exemplo.com")]), []);
  assert.deepEqual(validar([]), []);
});

test("gatValidar: frase vazia", () => {
  assert.deepEqual(validar([g("  ")]), [{ linha: 0, campo: "frase", texto: "Escreva a frase" }]);
});

test("gatValidar: frase repetida, sem ligar para maiuscula, acento ou espacos", () => {
  assert.deepEqual(validar([g("Pesquisar Produto"), g("pesquisar produto")]),
    [{ linha: 1, campo: "frase", texto: "Essa frase já está na lista" }]);
  assert.deepEqual(validar([g("Métricas"), g("x"), g("  metricas ")]),
    [{ linha: 2, campo: "frase", texto: "Essa frase já está na lista" }]);
});

test("gatValidar: frase de lembrete e recusada, o resto passa", () => {
  const JA = "Essa frase já é usada para lembretes";
  for (const f of ["me lembra", "Me lembra de comprar", "me lembra o time", "me lembre disso", "me lembrar amanhã", "lembra de x", "lembrar de x", "Lembrete", "lembrete:"])
    assert.deepEqual(validar([g(f)]), [{ linha: 0, campo: "frase", texto: JA }], f);
  for (const f of ["me", "e", "lembra", "lembrar", "lembretes do dia", "lembrar o time"]) assert.deepEqual(validar([g(f)]), [], f);
});

test("gatValidar: pontuacao conta como espaco", () => {
  assert.deepEqual(validar([g("pesquisar produto"), g("Pesquisar, produto")]),
    [{ linha: 1, campo: "frase", texto: "Essa frase já está na lista" }]);
  assert.deepEqual(validar([g("Resumo!", "resumo")]),
    [{ linha: 0, campo: "atalho", texto: "Esse atalho já está na lista ou é igual a uma frase" }]);
});

test("gatValidar: link precisa de http:// ou https://", () => {
  const T = "O link precisa começar com http:// ou https://";
  assert.deepEqual(validar([g("a", "", "exemplo.com")]), [{ linha: 0, campo: "link", texto: T }]);
  assert.deepEqual(validar([g("a", "", "")]), [{ linha: 0, campo: "link", texto: T }]);
  assert.deepEqual(validar([g("a", "", "ftp://exemplo.com")]), [{ linha: 0, campo: "link", texto: T }]);
  assert.deepEqual(validar([g("a", "", "HTTPS://exemplo.com")]), []);
});

test("gatValidar: atalho so com letras e numeros, ate 12", () => {
  const T = "Só letras e números, até 12";
  assert.deepEqual(validar([g("a", "p p")]), [{ linha: 0, campo: "atalho", texto: T }]);
  assert.deepEqual(validar([g("a", "pç")]), [{ linha: 0, campo: "atalho", texto: T }]);
  assert.deepEqual(validar([g("a", "abcdefghijklm")]), [{ linha: 0, campo: "atalho", texto: T }]);
  assert.deepEqual(validar([g("a", "abcdefghijkl")]), []);
  assert.deepEqual(validar([g("a", "  PP1 ")]), []);
});

test("gatValidar: atalho repetido ou igual a uma frase", () => {
  const T = "Esse atalho já está na lista ou é igual a uma frase";
  assert.deepEqual(validar([g("a", "pp"), g("b", "PP")]), [{ linha: 1, campo: "atalho", texto: T }]);
  assert.deepEqual(validar([g("Resumo", ""), g("b", "resumo")]), [{ linha: 1, campo: "atalho", texto: T }]);
  assert.deepEqual(validar([g("a", "resumo"), g("Resumo", "")]), [{ linha: 0, campo: "atalho", texto: T }]);
});

test("gatValidar: varios erros saem na ordem das linhas e dos campos", () => {
  const r = validar([g("", "", "x"), g("b", "!")]);
  assert.deepEqual(r.map(e => [e.linha, e.campo]), [[0, "frase"], [0, "link"], [1, "atalho"]]);
});

test("gatLinkDeTeste: troca {busca} por teste, ou deixa o link como esta", () => {
  const m = carregar({});
  assert.equal(m.r(`gatLinkDeTeste(${J(g("a", "", "https://exemplo.com/?q={busca}"))})`), "https://exemplo.com/?q=teste");
  assert.equal(m.r(`gatLinkDeTeste(${J(g("a", "", "https://exemplo.com/a"))})`), "https://exemplo.com/a");
});

test("gatGravar: so o gatilho muda na config, com o atalho em minusculo e aparado", () => {
  const m = carregar({});
  m.r(`gatGravar(${J([g("  Pesquisar produto ", " PP ", " https://exemplo.com/{busca} "), g("Outra", "")])})`);
  const gravou = m.r("__cfg");
  assert.deepEqual(gravou[gravou.length - 1], { "ditado.gatilhos": [
    { frase: "Pesquisar produto", atalho: "pp", link: "https://exemplo.com/{busca}" },
    { frase: "Outra", atalho: "", link: "https://exemplo.com/{busca}" }] });
  assert.deepEqual(m.r("gatLista()").map(x => x.atalho), ["pp", ""]);
});
