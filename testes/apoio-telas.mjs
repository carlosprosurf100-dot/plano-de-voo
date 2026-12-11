// Apoio dos testes de telas e folhas: a pagina sem navegador e com um banco de mentira.
// Carrega os arquivos de src/ na ORDEM do montar.py (a mesma do site), menos os de FORA.
// Os campos da folha sao um mapa { "#e-titulo": { value, checked } }.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
const MONTAR = readFileSync(new URL("../montar.py", import.meta.url), "utf8");
export const ORDEM = [.../ORDEM = \[(.*?)\]/s.exec(MONTAR)[1].matchAll(/"([^"]+\.js)"/g)].map(m => m[1]);
/* config: o endereco do banco; nuvem: o banco de verdade (o de mentira vem abaixo); acoes: a partida da
   pagina, que liga os ouvintes e o banco */
const FORA = ["config.js", "nuvem.js", "acoes.js"];

export const RUIM = '"><img src=x onerror=1>';
export const esc = (id, mais = {}) => Object.assign({ id, nome: "Escala " + id, feita: false }, mais);
export const PLANO = { id: "p", destino: "Plano P", escalas: [esc("e1"), esc("e2")] };

/* agoraEm: o relogio parado nesse instante (ms), para as contas que dependem de hoje */
export function carregar({ planos = [], itens = [], processos = [], agoraEm = null } = {}) {
  const campos = {}, els = {}, ouvintes = {}, historia = [];
  const elemento = () => ({ innerHTML: "", outerHTML: "", textContent: "", hidden: false, dataset: {}, style: {}, querySelector: () => null, querySelectorAll: () => [],
    setAttribute() {}, removeAttribute() {}, remove() {}, appendChild() {}, focus() {}, addEventListener() {} });
  const documento = { body: elemento(), documentElement: elemento(), activeElement: null, createElement: elemento, getElementById: id => els[id] || (els[id] = elemento()),
    querySelector: s => campos[s.replace("#folha ", "")] || null, querySelectorAll: () => [], addEventListener() {} };
  const janela = { innerWidth: 390, innerHeight: 800, scrollTo() {}, addEventListener: (tipo, fn) => { (ouvintes[tipo] = ouvintes[tipo] || []).push(fn); } };
  /* o historico do navegador: so anota (pushState, replaceState, back, go); o voltar de verdade e o disparar("popstate") */
  const historico = { state: null,
    pushState(estado) { historico.state = estado; historia.push(["push", estado]); },
    replaceState(estado) { historico.state = estado; historia.push(["replace", estado]); },
    back() { historia.push(["back"]); }, go(n) { historia.push(["go", n]); } };
  /* um relogio de folha ou de brinde nao segura o processo do teste */
  const espera = (fn, ms) => { const t = setTimeout(fn, ms); if (t && t.unref) t.unref(); return t; };
  const ctx = vm.createContext({ console, Date, setTimeout: espera, clearTimeout, document: documento, window: janela, history: historico, location: { hash: "", href: "" }, performance: { now: () => 0 } });
  if (agoraEm != null) vm.runInContext(`var __agora = ${Number(agoraEm)}; const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ORDEM.filter(a => !FORA.includes(a))) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var __gravou = [], __cfg = [], __brindes = [], __desfazer = null, __desenhou = 0, __hist = [], __resposta = null, __pendentes = [];
    { const real = desenhar; desenhar = function () { __desenhou++; return real.apply(this, arguments); }; }
    { const real = brinde; brinde = (t, f) => { __brindes.push(t); __desfazer = f || null; return real(t, f); }; }
    var Banco = { item: it => { it.mudado = agora(); __gravou.push(["item", copia(it)]); if (ficaNaMemoria(it)) PV.itens.set(it.id, it); else PV.itens.delete(it.id); },
      criarItem: it => { if (!PV.itens.has(it.id)) Banco.item(it); }, apagarItem: id => { __gravou.push(["apagarItem", id]); PV.itens.delete(id); },
      plano: p => { p.mudado = agora(); __gravou.push(["plano", copia(p)]); PV.planos.set(p.id, p); },
      processo: p => { p.mudado = agora(); __gravou.push(["processo", copia(p)]); PV.processos.set(p.id, p); },
      apagarProcesso: id => { __gravou.push(["apagarProcesso", id]); PV.processos.delete(id); },
      buscarArquivo: () => Promise.resolve(),
      historico: q => (__hist.push(q), Promise.resolve(__resposta)),
      primeiraVezDoAparelho: () => Promise.resolve(null),
      idsPendentes: () => __pendentes.slice(),
      cfg: parcial => { __cfg.push(copia(parcial)); PV.cfg = Object.assign({}, PV.cfg, parcial); },
      apagarPlano: id => { __gravou.push(["apagarPlano", id]); PV.planos.delete(id); } };
    PV.pronto = true;`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" && typeof v.then !== "function" ? JSON.parse(JSON.stringify(v)) : v; };
  planos.forEach((p, k) => r(`PV.planos.set(${JSON.stringify(p.id)}, novoPlano(${JSON.stringify(Object.assign({ destino: p.id, criado: k + 1 }, p))}))`));
  itens.forEach((i, k) => r(`PV.itens.set(${JSON.stringify(i.id)}, novoItem(${JSON.stringify(Object.assign({ titulo: i.id, lista: "passo", plano: "p", escala: "e1", criado: k + 1 }, i))}))`));
  processos.forEach((p, k) => r(`PV.processos.set(${JSON.stringify(p.id)}, ${JSON.stringify(Object.assign({ titulo: p.id, criado: k + 1, mudado: k + 1 }, p))})`));
  return {
    r, campos,
    html: () => (els.folha ? els.folha.innerHTML : ""),
    el: id => els[id],
    it: id => r(`PV.itens.get(${JSON.stringify(id)})`),
    pl: id => r(`PV.planos.get(${JSON.stringify(id)})`),
    pr: id => r(`PV.processos.get(${JSON.stringify(id)})`),
    /* o que o historico do navegador recebeu: ["push", estado], ["replace", estado], ["back"], ["go", n] */
    historia: () => JSON.parse(JSON.stringify(historia)),
    /* um evento da janela, como o navegador mandaria (o popstate do voltar do Android, por exemplo) */
    disparar(tipo, evento = {}) { if (tipo === "popstate") historico.state = evento.state === undefined ? null : evento.state; for (const fn of ouvintes[tipo] || []) fn(evento); },
    /* o que esta escrito na folha aberta agora */
    preencher(valores) {
      for (const k of Object.keys(campos)) delete campos[k];
      for (const [k, v] of Object.entries(valores)) campos["#" + k] = typeof v === "boolean" ? { value: "", checked: v } : { value: v, checked: false };
    },
    /* como se ja tivesse passado tempo desde que os botoes mudaram (veja toqueRepetido) */
    semTrava: () => r("botoesMudaramEm = 0"),
  };
}
