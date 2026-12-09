// Apoio dos testes de telas e folhas: a pagina sem navegador e com um banco de mentira.
// Os campos da folha sao um mapa { "#e-titulo": { value, checked } }.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);
const ARQUIVOS = ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "recorrencia.js", "anotacoes.js", "registro.js", "ajuda.js", "agente-ia.js", "programa.js", "voo.js", "telas.js", "telas-planos.js", "hangar.js", "folhas.js", "assistente.js", "telas-avisos.js", "lugar.js", "telas-registro.js"];

export const RUIM = '"><img src=x onerror=1>';
export const esc = (id, mais = {}) => Object.assign({ id, nome: "Escala " + id, feita: false }, mais);
export const PLANO = { id: "p", destino: "Plano P", escalas: [esc("e1"), esc("e2")] };

/* agoraEm: o relogio parado nesse instante (ms), para as contas que dependem de hoje */
export function carregar({ planos = [], itens = [], agoraEm = null } = {}) {
  const campos = {}, els = {};
  const elemento = () => ({ innerHTML: "", outerHTML: "", hidden: false, dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {}, focus() {} });
  const documento = { body: elemento(), activeElement: null, createElement: elemento, getElementById: id => els[id] || (els[id] = elemento()),
    querySelector: s => campos[s.replace("#folha ", "")] || null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ console, Date, setTimeout, clearTimeout, document: documento, performance: { now: () => 0 } });
  if (agoraEm != null) vm.runInContext(`var __agora = ${Number(agoraEm)}; const __Data = Date;
    Date = class extends __Data { constructor(...a) { if (a.length) super(...a); else super(__agora); } static now() { return __agora; } };`, ctx);
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ARQUIVOS) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext(`var __gravou = [], __cfg = [], __brindes = [], __desfazer = null, __desenhou = 0, __foi = [], __hist = [], __resposta = null, __pendentes = [];
    var desenhar = () => { __desenhou++; }; var preencherFotos = () => {}; var Nativo = { P: null }; var imgFoto = id => '<img data-foto="' + esc(id) + '">';
    var brinde = (t, f) => { __brindes.push(t); __desfazer = f || null; };
    var navegarParaPlano = () => { T.rota = "planos"; __foi.push(T.planoAberto); };
    var Banco = { item: it => { it.mudado = agora(); __gravou.push(["item", copia(it)]); if (ficaNaMemoria(it)) PV.itens.set(it.id, it); else PV.itens.delete(it.id); },
      criarItem: it => { if (!PV.itens.has(it.id)) Banco.item(it); }, apagarItem: id => { __gravou.push(["apagarItem", id]); PV.itens.delete(id); },
      plano: p => { p.mudado = agora(); __gravou.push(["plano", copia(p)]); PV.planos.set(p.id, p); },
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
  return {
    r, campos,
    html: () => (els.folha ? els.folha.innerHTML : ""),
    el: id => els[id],
    it: id => r(`PV.itens.get(${JSON.stringify(id)})`),
    pl: id => r(`PV.planos.get(${JSON.stringify(id)})`),
    /* o que esta escrito na folha aberta agora */
    preencher(valores) {
      for (const k of Object.keys(campos)) delete campos[k];
      for (const [k, v] of Object.entries(valores)) campos["#" + k] = typeof v === "boolean" ? { value: "", checked: v } : { value: v, checked: false };
    },
    /* como se ja tivesse passado tempo desde que os botoes mudaram (veja toqueRepetido) */
    semTrava: () => r("botoesMudaramEm = 0"),
  };
}
