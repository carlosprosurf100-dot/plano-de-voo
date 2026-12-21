// O app sem tela: o codigo de verdade da pagina (src/, na ordem do montar.py), com o Banco de verdade e a fila de
// gravacao, rodando num vm. A origem de tudo o que uma ferramenta pede e "ia-mcp".
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { criarClienteDoMcp, lerNuvem } from "./cliente.mjs";
import { aparelhoDoMcp } from "./sessao.mjs";

const RAIZ = new URL("../src/", import.meta.url);
const ERRO_ENTRAR = "o MCP precisa entrar de novo: rode mcp/entrar.cmd";
const ERRO_BANCO = "o banco não respondeu agora; tente de novo em instantes";
const ERRO_DEMORA = "a mudança ainda não foi confirmada pelo banco; não repita: confira com ver_tarefa daqui a pouco";
const RECUSA = "Uma mudança não foi salva";
const ORIGEM = "ia-mcp", ORIGEM_ARRUMACAO = "ia-mcp-arrumacao";

// A mesma lista que a pagina monta; a config (o endereco do banco) e a partida (acoes.js) ficam de fora.
export function ordemDoMontar(texto = readFileSync(new URL("../montar.py", import.meta.url), "utf8")) {
  const m = /ORDEM = \[(.*?)\]/s.exec(texto);
  if (!m) throw new Error("não achei a ORDEM em montar.py");
  return [...m[1].matchAll(/"([^"]+\.js)"/g)].map((x) => x[1]);
}

function guardaNaMemoria(inicial) {
  const m = new Map(Object.entries(inicial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

const clonar = (v) => (v !== null && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v);
// O erro nasce em outro "mundo" (o vm): refaz no daqui, com a mesma mensagem.
const trazerErro = (e) => (e instanceof Error ? e : new Error(String(e && e.message !== undefined ? e.message : e)));
const aErr = (...a) => process.stderr.write(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ") + "\n");

async function exigirSessao(cliente) {
  const { data } = await cliente.auth.getSession();  // sem rede, isto estoura com a mensagem do banco
  if (!data || !data.session) throw new Error(ERRO_ENTRAR);
}

/* Sem canal ao vivo (o processo e curto e nao ouve ninguem) e com a conta dos pedidos em andamento:
   e como se sabe que o Banco nao esta no meio de um envio. */
function cercarCliente(cliente, contagem) {
  const rastrear = (q) => {
    const proxy = new Proxy(q, {
      get(alvo, p) {
        const v = Reflect.get(alvo, p);
        if (typeof v !== "function") return v;
        if (p === "then") {
          return (ok, erro) => {
            contagem.n++;
            return v.call(alvo, (x) => { contagem.n--; return ok ? ok(x) : x; }, (e) => { contagem.n--; if (erro) return erro(e); throw e; });
          };
        }
        return (...a) => {
          const r = v.apply(alvo, a);
          if (r === alvo) return proxy;
          return r && typeof r === "object" && typeof r.then === "function" ? rastrear(r) : r;
        };
      },
    });
    return proxy;
  };
  return new Proxy(cliente, {
    get(alvo, p) {
      if (p === "channel") return undefined;
      if (p === "from") return (...a) => rastrear(alvo.from(...a));
      const v = Reflect.get(alvo, p);
      return typeof v === "function" ? v.bind(alvo) : v;
    },
  });
}

export async function abrirApp({ pasta, criarCliente = criarClienteDoMcp }) {
  const cliente = criarCliente(pasta);
  await exigirSessao(cliente);  // antes do Banco: ele transforma qualquer erro em "entrar de novo"

  const nuvem = lerNuvem();
  const guarda = guardaDoAparelho(pasta);
  const contagem = { n: 0 };
  const cercado = cercarCliente(cliente, contagem);
  const timers = new Set();
  const comUnref = (criar) => (...a) => { const t = criar(...a); if (t && t.unref) t.unref(); timers.add(t); return t; };
  let origem = ORIGEM, fechado = false, varreuEm = "";

  const elemento = () => ({ innerHTML: "", outerHTML: "", hidden: false, dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {}, focus() {} });
  const documento = { body: elemento(), activeElement: null, createElement: elemento, getElementById: () => elemento(), querySelector: () => null, querySelectorAll: () => [] };
  const janela = { supabase: { createClient: () => cercado }, localStorage: guarda };
  const consola = Object.fromEntries(["log", "info", "warn", "error", "debug"].map((n) => [n, aErr]));
  const ctx = vm.createContext({
    console: consola, Date, document: documento, window: janela, localStorage: guarda, performance: { now: () => 0 },
    setTimeout: comUnref(setTimeout), setInterval: comUnref(setInterval),
    clearTimeout: (t) => { timers.delete(t); clearTimeout(t); }, clearInterval: (t) => { timers.delete(t); clearInterval(t); },
    origemDoMcp: () => origem,
  });
  const dentro = (codigo, nome) => vm.runInContext(codigo, ctx, { filename: nome });
  dentro(`const TIPOS_PADRAO = ${readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8")}; var NUVEM = ${JSON.stringify(nuvem)};`, "nuvem-do-mcp");
  for (const arq of ordemDoMontar().filter((a) => a !== "config.js" && a !== "acoes.js")) dentro(readFileSync(new URL(arq, RAIZ), "utf8"), arq);
  dentro(`origemDaPagina = () => origemDoMcp();
    var desenhar = () => {}; var brinde = () => {}; var aoMudarDados = () => {};`, "sem-tela");

  const r = (codigo) => {
    let v;
    try { v = dentro(codigo, "ferramenta"); } catch (e) { throw trazerErro(e); }
    if (v && typeof v.then === "function") return Promise.resolve(v).then(clonar, (e) => { throw trazerErro(e); });
    return clonar(v);
  };
  const comOrigem = (nova, fn) => { const velha = origem; origem = nova; try { return fn(); } finally { origem = velha; } };
  const fila = () => { try { return JSON.parse(guarda.getItem("pv:fila") || "[]"); } catch { return []; } };
  const recusaAtual = () => { const e = r("PV.erro"); return typeof e === "string" && e.startsWith(RECUSA) ? e : ""; };

  await r("Banco.ligar(() => {})");
  if (!r("PV.pronto")) throw new Error(ERRO_BANCO);  // a sessao acabou de ser conferida: so o banco pode ter falhado

  return {
    r,
    cliente,
    async atualizar() {
      await exigirSessao(cliente);
      if (!(await r("Banco.atualizar()"))) throw new Error(ERRO_BANCO);
      comOrigem(ORIGEM_ARRUMACAO, () => {  // a arrumacao da pagina (acoes.js, aoMudarDados), sem a tela
        const dia = r("diaISO()");
        if (varreuEm !== dia) { varreuEm = dia; r("guardarConcluidas()"); }
        r("gerarSePuder(agora())");
        r("acertarPassos()");
      });
    },
    async esperarGravar(ms = 15000) {
      const limite = Date.now() + ms;
      // uma recusa de antes, sem nada em andamento, nao e desta gravacao
      if (recusaAtual() && !fila().length && !contagem.n) r('PV.erro = ""');
      for (;;) {
        const recusa = recusaAtual();
        if (recusa) { r('PV.erro = ""'); throw new Error(recusa); }  // dita uma vez so
        if (!fila().length && r("PV.pendentes") === 0 && !contagem.n) return;
        if (Date.now() >= limite) throw new Error(ERRO_DEMORA);
        await new Promise((ok) => setTimeout(ok, 10));
      }
    },
    fechar() {
      if (fechado) return;
      fechado = true;
      for (const t of timers) { clearTimeout(t); clearInterval(t); }
      timers.clear();
    },
  };
}

function guardaDoAparelho(pasta) { return guardaNaMemoria({ "pv:aparelho": aparelhoDoMcp(pasta) }); }
