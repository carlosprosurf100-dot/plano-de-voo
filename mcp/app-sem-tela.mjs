// O app sem tela: o codigo de verdade da pagina (src/, na ordem do montar.py), com o Banco de verdade e a fila de
// gravacao, rodando num vm. A origem de tudo o que uma ferramenta pede e "ia-mcp".
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { format } from "node:util";
import { criarClienteDoMcp, lerNuvem } from "./cliente.mjs";
import { aparelhoDoMcp } from "./sessao.mjs";

const RAIZ = new URL("../src/", import.meta.url);
const ERRO_ENTRAR = "o MCP precisa entrar de novo: rode mcp\\entrar.cmd";
const ERRO_BANCO = "o banco não respondeu agora; tente de novo em instantes";
const ERRO_DEMORA = "a mudança ainda não foi confirmada pelo banco; não repita: confira com ver_tarefa daqui a pouco. " +
  "Enquanto ela não estiver confirmada, a resposta começa com um aviso; sem o aviso, vale o que ela mostrar.";
const RECUSA = "Uma mudança não foi salva";
const ERRO_DESLIGADA = "o dono desligou a IA nos Ajustes do app. Nada foi lido nem mudado.";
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
// `aoEnviar` roda quando o Banco chama upsert ou delete: ele envia uma mudanca por vez, a primeira da fila, e nenhuma
// espera separa o "pegar a primeira" do pedido (executar, em nuvem.js). E ali que se sabe qual mudanca esta indo.
function semCanal(cliente, aoEnviar) {
  const daConsulta = (q) => new Proxy(q, {
    get(alvo, p) {
      const v = Reflect.get(alvo, p);
      if (typeof v !== "function") return v;
      if (p === "upsert" || p === "delete") return (...a) => { aoEnviar(); return v.apply(alvo, a); };
      return v.bind(alvo);
    },
  });
  return new Proxy(cliente, {
    get(alvo, p) {
      if (p === "channel") return undefined;
      if (p === "from") return (...a) => daConsulta(alvo.from(...a));
      const v = Reflect.get(alvo, p);
      return typeof v === "function" ? v.bind(alvo) : v;
    },
  });
}

const unicas = (lista) => [...new Set(lista)];
const descricao = (e) => (e.titulo ? `"${String(e.titulo).replaceAll('"', "”")}"` : "uma mudança") + (e.motivo ? ` (${e.motivo})` : "");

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
  let enviada = null;  // a mudanca que o Banco esta enviando: a copia de pv:fila[0] no instante do pedido
  const nomes = new Map();  // tabela:id -> nome de quem vai ser excluido (a exclusao nao leva o titulo)
  const recusas = [], tardias = [];  // { origem, titulo, motivo }: o que o banco recusou, e o que ja foi dito

  const elemento = () => ({ innerHTML: "", outerHTML: "", hidden: false, dataset: {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {}, appendChild() {}, focus() {} });
  const documento = { body: elemento(), activeElement: null, createElement: elemento, getElementById: () => elemento(), querySelector: () => null, querySelectorAll: () => [] };
  const janela = { supabase: { createClient: () => semCanal(cliente, () => { enviada = fila()[0] || null; }) }, localStorage: guarda };
  const consola = Object.fromEntries(["log", "info", "warn", "error", "debug"].map((n) => [n, aErr]));
  const ctx = vm.createContext({
    console: consola, Date, document: documento, window: janela, localStorage: guarda, performance: { now: () => 0 },
    setTimeout: comUnref(setTimeout, false), setInterval: comUnref(setInterval, true),
    clearTimeout: (t) => { timers.delete(t); clearTimeout(t); }, clearInterval: (t) => { timers.delete(t); clearInterval(t); },
    origemDoMcp: () => origem, reenvioDoMcp: () => antesDeReenviarAFila(), lembrarNome: (t, id, nome) => { if (nome) nomes.set(t + ":" + id, nome); },
  });
  const dentro = (codigo, nome) => vm.runInContext(codigo, ctx, { filename: nome });
  dentro(`const TIPOS_PADRAO = ${readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8")}; var NUVEM = ${JSON.stringify(nuvem)};`, "nuvem-do-mcp");
  for (const arq of ordemDoMontar().filter((a) => a !== "config.js" && a !== "acoes.js")) dentro(readFileSync(new URL(arq, RAIZ), "utf8"), arq);
  dentro(`origemDaPagina = () => origemDoMcp();
    antesDeReenviar = () => reenvioDoMcp();
    var desenhar = () => {}; var brinde = () => {}; var aoMudarDados = () => {};
    for (const [metodo, tabela, mapa, campo] of [["apagarItem", "itens", "itens", "titulo"], ["apagarPlano", "planos", "planos", "destino"], ["apagarProcesso", "processos", "processos", "titulo"], ["apagarPagamento", "pagamentos", "pagamentos", "para"]]) {
      const original = Banco[metodo].bind(Banco);
      Banco[metodo] = id => { const x = PV[mapa].get(id) || (mapa === "itens" ? PV.arquivo.find(i => i.id === id) : null); lembrarNome(tabela, id, x && x[campo]); return original(id); };
    }`, "sem-tela");

  const fila = () => { try { return JSON.parse(guarda.getItem("pv:fila") || "[]"); } catch { return []; } };
  // O Banco poe o aviso em PV.erro durante o envio, e `enviada` e a mudanca que estava indo (nao a primeira da fila de agora).
  const pv = dentro("PV");
  let erroDaPagina = pv.erro;
  Object.defineProperty(pv, "erro", {
    configurable: true, enumerable: true, get: () => erroDaPagina,
    set(v) {
      erroDaPagina = v;
      if (typeof v !== "string" || !v.startsWith(RECUSA)) return;
      const op = enviada;
      // A mesma coisa mudou de novo enquanto esta versao ia: a nova leva a linha inteira e sera julgada por si.
      // A configuracao fica de fora (cfg junta as chaves na fila, mas aqui se prefere dizer a mais).
      if (op && op.tabela !== "config" && !fila().some((o) => o.uid === op.uid)) return;
      recusas.push(recusaDe(op, (/\((.*)\)\. As outras/s.exec(v) || [])[1] || ""));
    },
  });
  function recusaDe(op, motivo) {
    const d = (op && op.dados) || {};
    return {
      origem: (op && op.rec && op.rec.origem) || origem,
      titulo: d.titulo || d.destino || d.nome || d.para || (op && op.tabela === "config" ? "configuração"
        : op && op.apagar ? nomes.get(op.tabela + ":" + op.id) || `${op.tabela} ${op.id}` : ""),
      motivo,
    };
  }
  // So o banco diz se a IA segue ligada (a memoria tem a fila por cima, e pode ser de antes).
  async function iaDesligadaNoBanco() {
    const { data, error } = await cliente.from("config").select("dados").maybeSingle();
    if (error) throw new Error(ERRO_BANCO);
    return data?.dados?.["ia.desligada"] === true;
  }
  // Antes de o Banco reenviar o que ficou preso (nuvem.js): sem conseguir ler a chave, espera; com a IA desligada, a
  // fila e descartada (sobe nada), e cada mudanca fica nas recusas, para ser contada quando a IA voltar.
  async function antesDeReenviarAFila() {
    let desligada;
    try { desligada = await iaDesligadaNoBanco(); } catch { return false; }
    if (desligada) {
      for (const op of fila()) recusas.push(recusaDe(op, "o dono desligou a IA"));
      guarda.setItem("pv:fila", "[]");
      pv.pendentes = 0;
    }
    return true;
  }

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

  // A ordem e sempre atualizar -> operacao -> esperarGravar, uma chamada por vez: a lista de recusas e do app inteiro.
  return {
    r,
    cliente,
    async atualizar() {
      await exigirSessao(cliente);
      const lidas = pv.itens;  // cada leitura boa poe um Map novo; a hora dela (leuEm) pode repetir no mesmo milissegundo
      if (fila().length) {  // o que ficou da vez passada sobe agora; o voltouRede ja le o banco depois (e nao se le de novo)
        await r("Banco.voltouRede()");
        if (pv.itens === lidas) throw new Error(ERRO_BANCO);  // a leitura nao funcionou
      } else if (!(await r("Banco.atualizar()"))) throw new Error(ERRO_BANCO);
      if (r("iaDesligada()")) throw new Error(ERRO_DESLIGADA);  // logo depois da leitura: nada de arrumacao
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
    recusasTardias() { return unicas(tardias.splice(0).map(descricao)); },
    // So espera: true se a fila esvaziou. Uma recusa vista aqui e do pedido de antes: o proximo atualizar a poe nas tardias.
    esperarFila,
    async esperarGravar(ms = 15000) {
      const subiu = await esperarFila(ms);
      const dele = tirar((e) => e.origem === ORIGEM);
      const ditas = unicas(dele.map(descricao)), lista = ditas.join("; ");
      if (!subiu) throw Object.assign(new Error(ERRO_DEMORA + (lista ? ` Já recusado: ${lista}.` : "")), { demora: true });
      if (dele.length) throw new Error((ditas.length === 1 ? "Uma mudança não foi salva: " : `${ditas.length} mudanças não foram salvas: `) + lista + ".");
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
