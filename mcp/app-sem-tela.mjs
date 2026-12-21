// O app sem tela: o codigo de verdade da pagina (src/, na ordem do montar.py), com o Banco de verdade e a fila de
// gravacao, rodando num vm. A origem de tudo o que uma ferramenta pede e "ia-mcp".
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { format } from "node:util";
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
const aErr = (...a) => process.stderr.write(format(...a) + "\n");

async function exigirSessao(cliente) {
  const { data } = await cliente.auth.getSession();  // sem rede, isto estoura com a mensagem do banco
  if (!data || !data.session) throw new Error(ERRO_ENTRAR);
}

// Sem canal ao vivo: o processo e curto e nao ouve ninguem (nuvem.js, escutar(), nao faz nada sem `channel`).
function semCanal(cliente) {
  return new Proxy(cliente, {
    get(alvo, p) {
      if (p === "channel") return undefined;
      const v = Reflect.get(alvo, p);
      return typeof v === "function" ? v.bind(alvo) : v;
    },
  });
}

const descricao = (e) => (e.titulo ? `"${e.titulo}"` : "uma mudança") + (e.motivo ? ` (${e.motivo})` : "");

export async function abrirApp({ pasta, criarCliente = criarClienteDoMcp }) {
  const cliente = criarCliente(pasta);
  await exigirSessao(cliente);  // antes do Banco: ele transforma qualquer erro em "entrar de novo"

  const nuvem = lerNuvem();
  const guarda = guardaNaMemoria({ "pv:aparelho": aparelhoDoMcp(pasta) });
  const timers = new Set();
  const comUnref = (criar, ehIntervalo) => (fn, ms, ...a) => {
    const t = criar(ehIntervalo ? fn : () => { timers.delete(t); fn(...a); }, ms, ...(ehIntervalo ? a : []));
    if (t && t.unref) t.unref();
    timers.add(t);
    return t;
  };
  let origem = ORIGEM, fechado = false, varreuEm = "";
  const recusas = [], tardias = [];  // { origem, titulo, motivo }: o que o banco recusou, e o que ja foi dito

  const elemento = () => ({ innerHTML: "", outerHTML: "", hidden: false, dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {}, focus() {} });
  const documento = { body: elemento(), activeElement: null, createElement: elemento, getElementById: () => elemento(), querySelector: () => null, querySelectorAll: () => [] };
  const janela = { supabase: { createClient: () => semCanal(cliente) }, localStorage: guarda };
  const consola = Object.fromEntries(["log", "info", "warn", "error", "debug"].map((n) => [n, aErr]));
  const ctx = vm.createContext({
    console: consola, Date, document: documento, window: janela, localStorage: guarda, performance: { now: () => 0 },
    setTimeout: comUnref(setTimeout, false), setInterval: comUnref(setInterval, true),
    clearTimeout: (t) => { timers.delete(t); clearTimeout(t); }, clearInterval: (t) => { timers.delete(t); clearInterval(t); },
    origemDoMcp: () => origem,
  });
  const dentro = (codigo, nome) => vm.runInContext(codigo, ctx, { filename: nome });
  dentro(`const TIPOS_PADRAO = ${readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8")}; var NUVEM = ${JSON.stringify(nuvem)};`, "nuvem-do-mcp");
  for (const arq of ordemDoMontar().filter((a) => a !== "config.js" && a !== "acoes.js")) dentro(readFileSync(new URL(arq, RAIZ), "utf8"), arq);
  dentro(`origemDaPagina = () => origemDoMcp();
    var desenhar = () => {}; var brinde = () => {}; var aoMudarDados = () => {};`, "sem-tela");

  const fila = () => { try { return JSON.parse(guarda.getItem("pv:fila") || "[]"); } catch { return []; } };
  // O Banco poe o aviso em PV.erro ANTES de tirar a mudanca recusada da fila (nuvem.js, enviar): ali ela ainda e a primeira.
  const pv = dentro("PV");
  let erroDaPagina = pv.erro;
  Object.defineProperty(pv, "erro", {
    configurable: true, enumerable: true, get: () => erroDaPagina,
    set(v) {
      erroDaPagina = v;
      if (typeof v !== "string" || !v.startsWith(RECUSA)) return;
      const op = fila()[0], d = (op && op.dados) || {};
      recusas.push({
        origem: (op && op.rec && op.rec.origem) || origem,
        titulo: d.titulo || d.destino || d.nome || (op && op.tabela === "config" ? "configuração" : ""),
        motivo: (/\((.*)\)\. As outras/s.exec(v) || [])[1] || "",
      });
    },
  });

  const r = (codigo) => {
    let v;
    try { v = dentro(codigo, "ferramenta"); } catch (e) { throw trazerErro(e); }
    if (v && typeof v.then === "function") return Promise.resolve(v).then(clonar, (e) => { throw trazerErro(e); });
    return clonar(v);
  };
  const comOrigem = (nova, fn) => { const velha = origem; origem = nova; try { return fn(); } finally { origem = velha; } };
  const quieto = () => !fila().length && r("PV.pendentes") === 0;
  // true = tudo foi para o banco; false = acabou o tempo
  async function esperarFila(ms) {
    const limite = Date.now() + ms;
    for (;;) {
      if (quieto()) return true;
      if (Date.now() >= limite) return false;
      await new Promise((ok) => setTimeout(ok, 10));
    }
  }
  const tirar = (quais) => { const pegas = recusas.filter(quais); for (const e of pegas) recusas.splice(recusas.indexOf(e), 1); return pegas; };

  await r("Banco.ligar(() => {})");
  if (!r("PV.pronto")) throw new Error(ERRO_BANCO);  // a sessao acabou de ser conferida: so o banco pode ter falhado

  return {
    r,
    cliente,
    async atualizar() {
      await exigirSessao(cliente);
      if (fila().length) await r("Banco.voltouRede()");  // o que ficou da vez passada tenta subir agora
      if (!(await r("Banco.atualizar()"))) throw new Error(ERRO_BANCO);
      for (const e of tirar(() => true)) {
        if (e.origem === ORIGEM) tardias.push(e); else aErr("Plano de Voo MCP: a arrumação teve uma mudança recusada:", descricao(e));
      }
      if (fila().length) return;  // sem arrumar enquanto o pedido de antes nao subiu: as origens nao se misturam
      comOrigem(ORIGEM_ARRUMACAO, () => {  // a arrumacao da pagina (acoes.js, aoMudarDados), sem a tela
        const dia = r("diaISO()");
        if (varreuEm !== dia) { varreuEm = dia; r("guardarConcluidas()"); }
        r("gerarSePuder(agora())");
        r("acertarPassos()");
      });
      const subiu = await esperarFila(10000);
      for (const e of tirar((x) => x.origem === ORIGEM_ARRUMACAO)) aErr("Plano de Voo MCP: a arrumação teve uma mudança recusada:", descricao(e));
      if (!subiu) aErr("Plano de Voo MCP: a arrumação ainda não subiu para o banco; segue na fila.");
    },
    // O que o banco recusou depois que o pedido ja tinha respondido; cada uma sai uma vez.
    recusasTardias() { return tardias.splice(0).map(descricao); },
    async esperarGravar(ms = 15000) {
      const subiu = await esperarFila(ms);
      const dele = tirar((e) => e.origem === ORIGEM);
      const lista = dele.map(descricao).join("; ");
      if (!subiu) throw new Error(ERRO_DEMORA + (lista ? ` Já recusado: ${lista}.` : ""));
      if (dele.length) throw new Error((dele.length === 1 ? "Uma mudança não foi salva: " : `${dele.length} mudanças não foram salvas: `) + lista + ".");
    },
    fechar() {
      if (fechado) return;
      fechado = true;
      for (const t of timers) { clearTimeout(t); clearInterval(t); }
      timers.clear();
      if (typeof cliente.encerrar === "function") cliente.encerrar();
    },
  };
}
