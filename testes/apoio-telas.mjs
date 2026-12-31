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
/* globais: objetos do teste que a pagina ve pelo nome (um "disco" que sobrevive a abrir a pagina de novo) */
export function carregar({ planos = [], itens = [], processos = [], pagamentos = [], cfg = {}, agoraEm = null, globais = {} } = {}) {
  const campos = {}, els = {}, ouvintes = {}, ouvintesDoDocumento = {}, historia = [];
  const elemento = () => ({ innerHTML: "", outerHTML: "", textContent: "", hidden: false, dataset: {}, style: {}, querySelector: () => null, querySelectorAll: () => [],
    setAttribute() {}, removeAttribute() {}, remove() {}, appendChild() {}, focus() {}, addEventListener() {} });
  const documento = { body: elemento(), documentElement: elemento(), activeElement: null, createElement: elemento, getElementById: id => els[id] || (els[id] = elemento()),
    querySelector: s => campos[s.replace("#folha ", "")] || null, querySelectorAll: () => [],
    addEventListener: (tipo, fn) => { (ouvintesDoDocumento[tipo] = ouvintesDoDocumento[tipo] || []).push(fn); } };
  const janela = { innerWidth: 390, innerHeight: 800, scrollTo() {}, addEventListener: (tipo, fn) => { (ouvintes[tipo] = ouvintes[tipo] || []).push(fn); } };
  const avisar = (tipo, evento) => { for (const fn of ouvintes[tipo] || []) fn(evento); };
  /* um relogio de folha ou de brinde nao segura o processo do teste */
  const espera = (fn, ms) => { const t = setTimeout(fn, ms); if (t && t.unref) t.unref(); return t; };
  /* O historico do navegador, como o Edge faz (conferido no Edge escondido): uma lista de entradas { estado, hash } e
     a atual. back e go sao assincronos: entram numa fila e a volta acontece num tique depois, a partir da entrada
     atual de entao (duas voltas seguidas voltam duas entradas), avisando com popstate. O pushState feito enquanto
     uma volta espera so entra depois dela; o replaceState reescreve a entrada atual na hora. Se o endereco mudou,
     o hashchange vem num tique depois do popstate. historia() anota cada chamada. */
  const local = { hash: "", href: "" }, entradas = [{ estado: null, hash: "" }], fila = [];
  let atual = 0;
  /* Cada tique do navegador (a volta da fila, o hashchange) e contado ate rodar: assentar() espera o contador zerar.
     O tique que agenda outro (o hashchange que abre a tarefa e manda o go(-2)) conta o novo antes de descontar o seu. */
  let tiquesNoAr = 0;
  const tique = fn => { tiquesNoAr++; espera(() => { try { fn(); } finally { tiquesNoAr--; } }, 0); };
  const hashDe = url => (url == null ? local.hash : String(url).includes("#") ? String(url).slice(String(url).indexOf("#")) : "");
  function irPara(n) {
    const alvo = atual + n;
    if (alvo < 0 || alvo >= entradas.length) return;
    const antes = local.hash;
    atual = alvo;
    local.hash = entradas[atual].hash;
    avisar("popstate", { state: entradas[atual].estado });
    if (local.hash !== antes) tique(() => avisar("hashchange", { newURL: "pagina" + entradas[alvo].hash }));
  }
  function andarNaFila() { const op = fila.shift(); if (op) op(); if (fila.length) tique(andarNaFila); }
  const naFila = (op, volta) => { if (fila.length || volta) { fila.push(op); if (fila.length === 1) tique(andarNaFila); } else op(); };
  const historico = {
    get state() { return entradas[atual].estado; },
    pushState(estado, _, url) {
      historia.push(["push", estado]);
      naFila(() => { entradas.splice(atual + 1); entradas.push({ estado, hash: hashDe(url) }); atual++; local.hash = entradas[atual].hash; });
    },
    replaceState(estado, _, url) { historia.push(["replace", estado]); entradas[atual] = { estado, hash: hashDe(url) }; local.hash = entradas[atual].hash; },
    back() { historia.push(["back"]); naFila(() => irPara(-1), true); },
    go(n) { historia.push(["go", n]); naFila(() => irPara(n), true); },
  };
  const ctx = vm.createContext(Object.assign({ console, Date, setTimeout: espera, clearTimeout, URLSearchParams, atob, btoa, TextDecoder, TextEncoder, document: documento, window: janela, history: historico, location: local, performance: { now: () => 0 } }, globais));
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
      pagamento: p => { p.mudado = agora(); __gravou.push(["pagamento", copia(p)]); PV.pagamentos.set(p.id, p); },
      criarPagamento: p => { if (PV.pagamentos.has(p.id)) return; p.mudado = agora(); __gravou.push(["criarPagamento", copia(p)]); PV.pagamentos.set(p.id, p); },
      apagarPagamento: id => { __gravou.push(["apagarPagamento", id]); PV.pagamentos.delete(id); },
      emLote: fn => fn(),
      buscarArquivo: () => Promise.resolve(),
      historico: q => (__hist.push(q), Promise.resolve(__resposta)),
      primeiraVezDoAparelho: () => Promise.resolve(null),
      idsPendentes: () => __pendentes.slice(),
      /* como o de verdade: no modo local sempre; na nuvem, a ultima leitura veio inteira (frescoEm) ha 30 s ou menos */
      dadosFrescos: () => !Banco.nuvem || (PV.frescoEm > 0 && agora() - PV.frescoEm <= 30000),
      quem: () => "u1",
      cfg: parcial => { __cfg.push(copia(parcial)); PV.cfg = Object.assign({}, PV.cfg, parcial); },
      apagarPlano: id => { __gravou.push(["apagarPlano", id]); PV.planos.delete(id); },
      /* as listas compartilhadas (Task 4): anotam a chamada e respondem como globais.compartilhar.<metodo> manda: texto = rejeita
         com esse erro, funcao = ela decide, nada = resolve */
      ...Object.fromEntries(["convidar", "responderConvite", "sairDoCompartilhamento", "retratarLista", "mudarMeuNome", "conferirCompartilhadas",
        "gerarChaveEntrada", "estadoChaveEntrada", "apagarChaveEntrada"].map(nome =>
        [nome, (...args) => { __gravou.push([nome, ...args]); const r = typeof compartilhar === "object" && compartilhar ? compartilhar[nome] : undefined;
          return typeof r === "string" ? Promise.reject(new Error(r)) : typeof r === "function" ? Promise.resolve().then(() => r(...args)) : Promise.resolve(); }])) };
    PV.pronto = true; PV.eu = "u1";`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" && typeof v.then !== "function" ? JSON.parse(JSON.stringify(v)) : v; };
  planos.forEach((p, k) => r(`PV.planos.set(${JSON.stringify(p.id)}, novoPlano(${JSON.stringify(Object.assign({ destino: p.id, criado: k + 1 }, p))}))`));
  itens.forEach((i, k) => r(`PV.itens.set(${JSON.stringify(i.id)}, novoItem(${JSON.stringify(Object.assign({ titulo: i.id, lista: "passo", plano: "p", escala: "e1", criado: k + 1 }, i))}))`));
  processos.forEach((p, k) => r(`PV.processos.set(${JSON.stringify(p.id)}, ${JSON.stringify(Object.assign({ titulo: p.id, criado: k + 1, mudado: k + 1 }, p))})`));
  pagamentos.forEach(p => r(`PV.pagamentos.set(${JSON.stringify(p.id)}, ${JSON.stringify(p)})`));
  r(`PV.cfg = ${JSON.stringify(cfg)}`);
  return {
    r, campos,
    html: () => (els.folha ? els.folha.innerHTML : ""),
    el: id => els[id],
    it: id => r(`PV.itens.get(${JSON.stringify(id)})`),
    pl: id => r(`PV.planos.get(${JSON.stringify(id)})`),
    pr: id => r(`PV.processos.get(${JSON.stringify(id)})`),
    /* o que o historico do navegador recebeu: ["push", estado], ["replace", estado], ["back"], ["go", n] */
    historia: () => JSON.parse(JSON.stringify(historia)),
    /* as entradas do historico agora ({ estado, hash }) e qual e a atual */
    entradas: () => ({ lista: JSON.parse(JSON.stringify(entradas)), atual }),
    /* o voltar do Android (ou do navegador): uma entrada para tras, com o popstate na hora */
    voltar: () => irPara(-1),
    /* um link para outro endereco da mesma pagina (location.hash = ..., ou um <a href="#...">), como o Edge faz
       (conferido no Edge escondido): empilha uma entrada sem estado com o endereco novo, avisa o popstate na hora
       (state null) e o hashchange num tique depois */
    seguirLink(hash) {
      entradas.splice(atual + 1); entradas.push({ estado: null, hash }); atual++; local.hash = hash;
      avisar("popstate", { state: null });
      tique(() => avisar("hashchange", { newURL: "pagina" + hash }));
    },
    /* deixa correr os tiques em que o navegador entrega popstate e hashchange */
    esperar: (ms = 5) => new Promise(ok => setTimeout(ok, ms)),
    /* deixa correr os tiques do navegador ate nao sobrar nenhum, por mais que eles se encadeiem (um tique que agenda
       outro). Nao conta tempo: com o processo ocupado, esperar(ms) podia acabar entre dois tiques da cadeia. Os
       relogios da pagina (o resgate de 1,5 s, o brinde) nao sao tiques: ficam para quem os esperar. */
    async assentar() {
      for (let k = 0; tiquesNoAr && k < 1000; k++) await new Promise(ok => setTimeout(ok, 0));
      if (tiquesNoAr) throw new Error("o historico nao assentou: " + tiquesNoAr + " tiques ainda no ar");
    },
    /* um evento solto da janela, como o navegador mandaria */
    disparar(tipo, evento = {}) { avisar(tipo, evento); },
    /* um evento que sobe ate o documento (change, input), com o alvo dele: { target: { id, value } } */
    noDocumento(tipo, evento = {}) { for (const fn of ouvintesDoDocumento[tipo] || []) fn(evento); },
    /* o que esta escrito na folha aberta agora */
    preencher(valores) {
      for (const k of Object.keys(campos)) delete campos[k];
      for (const [k, v] of Object.entries(valores)) campos["#" + k] = typeof v === "boolean" ? { value: "", checked: v } : { value: v, checked: false };
    },
    /* como se ja tivesse passado tempo desde que os botoes mudaram (veja toqueRepetido) */
    semTrava: () => r("botoesMudaramEm = 0"),
  };
}
