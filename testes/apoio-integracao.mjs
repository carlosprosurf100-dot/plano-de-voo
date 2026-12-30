// Apoio dos testes de integracao: a pagina inteira (a ORDEM do montar.py, com o nuvem.js de verdade) num vm,
// com um Supabase de mentira cujas respostas podem ser SEGURADAS (para simular pedidos em transito).
// So ficam de fora o endereco do banco (config.js, aqui um falso) e a partida da pagina (acoes.js).
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { ORDEM } from "./apoio-telas.mjs";

const RAIZ = new URL("../src/", import.meta.url);
const ARQUIVOS = ORDEM.filter(a => a !== "config.js" && a !== "acoes.js");

export function guardaFalsa(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m };
}

/* Portao: enquanto fechado, as respostas esperam. A execucao no "servidor" (ler ou gravar a tabela)
   acontece na hora em que o pedido e feito; so a ENTREGA da resposta e segurada. */
export function portao() {
  let abrir, fechado = false, p = Promise.resolve();
  return {
    fechar() { if (!fechado) { fechado = true; p = new Promise(r => { abrir = r; }); } },
    abrir() { if (fechado) { fechado = false; abrir(); } },
    esperar: () => p,
  };
}

export function supabaseFalso() {
  const tabelas = { itens: new Map(), planos: new Map(), config: new Map(), tipos_aviso: new Map(), respostas: new Map(), processos: new Map(), pagamentos: new Map(),
    compartilhamentos: new Map(), pessoas: new Map() };
  const estado = { chamadas: [], ouvintes: [], leituras: portao(), gravacoes: portao(), foraDoAr: false,
    // gatilhos do banco de verdade: manter_mais_novo + proteger_plano (so para planos)
    gatilhosDePlano: true };
  const congela = o => { if (o === null || typeof o !== "object") return o; Object.freeze(o); for (const v of Object.values(o)) if (v && typeof v === "object") congela(v); return o; };
  const resposta = data => ({ data: congela(JSON.parse(JSON.stringify(data))), error: null });
  /* a ordem nao e aplicada: as linhas vem na ordem em que entraram. range (a pagina) entra em estado.chamadas */
  function consulta(nome) {
    const filtros = [];
    let lim = 1000, unico = false, faixa = null;
    const q = {
      select() { return q; },
      in(campo, valores) { filtros.push(l => valores.includes(l[campo])); return q; },
      gte(campo, valor) { filtros.push(l => l[campo] >= valor); return q; },
      like(campo, padrao) { filtros.push(l => String(l[campo]).includes(padrao.replace(/%/g, ""))); return q; },
      range(de, ate) { faixa = [de, ate]; return q; },
      eq(campo, valor) { filtros.push(l => l[campo] === valor); return q; },
      not(campo) { const [a, b] = campo.split("->>"); filtros.push(l => (b ? (l[a] || {})[b] : l[a]) != null); return q; },
      is(campo, valor) { const [a, b] = campo.split("->>"); filtros.push(l => { const v = b ? (l[a] || {})[b] : l[a]; return valor === null ? v == null : v === valor; }); return q; },  // como o not
      limit(n) { lim = n; return q; },
      order() { return q; },
      maybeSingle() { unico = true; return q; },
      then(ok, erro) {
        estado.chamadas.push(faixa ? ["select", nome, faixa] : ["select", nome]);
        if (estado.foraDoAr) return Promise.resolve({ data: null, error: { message: "sem rede" } }).then(ok, erro);
        const todas = [...tabelas[nome].values()].filter(l => filtros.every(f => f(l)));
        const linhas = (faixa ? todas.slice(faixa[0], faixa[1] + 1) : todas).slice(0, lim);
        const r = resposta(unico ? linhas[0] || null : linhas);     // retrato tirado AGORA
        return estado.leituras.esperar().then(() => r).then(ok, erro);  // entregue quando o portao abrir
      },
    };
    return q;
  }
  const cliente = {
    estado, tabelas,
    auth: { getSession: async () => ({ data: { session: { user: { id: "u1", email: "c@x.com" } } } }), signOut: async () => ({ error: null }) },
    from(nome) {
      const q = consulta(nome);
      q.upsert = (linha, opcoes = {}) => {
        const id = linha.id || linha.dono;
        const fazer = async querLinha => {
          estado.chamadas.push(["upsert", nome, id, linha.dados && linha.dados.estado]);
          if (estado.foraDoAr) return { data: null, error: { message: "sem rede" } };
          const antes = tabelas[nome].get(id);
          let gravou = true;
          if (opcoes.ignoreDuplicates && antes) gravou = false;
          if (gravou && nome === "planos" && antes && estado.gatilhosDePlano) {
            if (new Date(linha.mudado) < new Date(antes.mudado)) gravou = false;
            else if (linha.dados.estado === "rascunho" && antes.dados.estado !== "rascunho") gravou = false;
          }
          if (gravou) {
            tabelas[nome].set(id, JSON.parse(JSON.stringify(linha)));
            if (estado.eco) estado.eco(nome, tabelas[nome].get(id));
          }
          await estado.gravacoes.esperar();
          return { data: querLinha ? (gravou ? congela([{ dados: JSON.parse(JSON.stringify(linha.dados)) }]) : []) : null, error: null };
        };
        return { select: () => fazer(true), then: (ok, erro) => fazer(false).then(ok, erro) };
      };
      q.delete = () => ({ eq: async (campo, valor) => { estado.chamadas.push(["delete", nome, valor]); tabelas[nome].delete(valor); await estado.gravacoes.esperar(); return { error: null }; } });
      return q;
    },
    channel() { const c = { on(_, filtro, fn) { estado.ouvintes.push({ tabela: filtro.table, fn }); return c; }, subscribe() { return c; } }; return c; },
    removeChannel() {},
    aoVivo(tabela, linha, tipo = "UPDATE") {
      for (const o of estado.ouvintes) if (o.tabela === tabela) o.fn({ eventType: tipo, new: congela(JSON.parse(JSON.stringify(linha))), old: { id: linha.id } });
    },
  };
  return cliente;
}

export function carregar({ sb = supabaseFalso(), guarda = guardaFalsa(), remendo = (arq, txt) => txt } = {}) {
  const campos = {}, els = {};
  const elemento = () => ({ innerHTML: "", outerHTML: "", hidden: false, dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {}, focus() {} });
  const documento = { body: elemento(), activeElement: null, createElement: elemento, getElementById: id => els[id] || (els[id] = elemento()),
    querySelector: s => campos[s.replace("#folha ", "")] || null, querySelectorAll: () => [] };
  const janela = { supabase: { createClient: () => sb }, localStorage: guarda };
  const ctx = vm.createContext({ console, Date, setTimeout, clearTimeout, setInterval, clearInterval, document: documento, window: janela, performance: { now: () => 0 } });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8") + "; var NUVEM = { url: 'x', chave: 'y' };", ctx);
  for (const arq of ARQUIVOS) vm.runInContext(remendo(arq, readFileSync(new URL(arq, RAIZ), "utf8")), ctx, { filename: arq });
  vm.runInContext(`var __brindes = [], __desfazer = null, __desenhou = 0;
    var desenhar = () => { __desenhou++; };
    var brinde = (t, f) => { __brindes.push(t); __desfazer = f || null; };
    // o que o aoMudarDados (acoes.js) faz com a tela, sem a arrumacao diaria e sem gerar as repeticoes sozinho
    var aoMudarDados = () => { desenhar(); };`, ctx);
  const r = codigo => { const v = vm.runInContext(codigo, ctx); return v && typeof v === "object" && typeof v.then !== "function" ? JSON.parse(JSON.stringify(v)) : v; };
  return {
    r, sb, ctx, campos, guarda,
    html: () => (els.folha ? els.folha.innerHTML : ""),
    pl: id => r(`PV.planos.get(${JSON.stringify(id)})`),
    it: id => r(`PV.itens.get(${JSON.stringify(id)})`),
    preencher(valores) {
      for (const k of Object.keys(campos)) delete campos[k];
      for (const [k, v] of Object.entries(valores)) campos["#" + k] = typeof v === "boolean" ? { value: "", checked: v } : { value: v, checked: false };
    },
    semTrava: () => r("botoesMudaramEm = 0"),
  };
}
export const esperar = (ms = 0) => new Promise(r => setTimeout(r, ms));
export async function assentar(n = 6) { for (let k = 0; k < n; k++) await esperar(); }
