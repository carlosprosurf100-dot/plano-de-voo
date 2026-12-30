// O banco de mentira do MCP: o de testes/apoio-integracao.mjs, mais o historico (uma linha por gravacao, como o gatilho
// do banco: supabase/esquema.sql, anotar_historico), a sessao que pode falhar e o 400 que o banco da quando recusa.
import { supabaseFalso } from "../../testes/apoio-integracao.mjs";

const SEM_MARCAS = new Set(["mudado", "marcas"]);
const NOME = { itens: "titulo", planos: "destino", processos: "titulo", pagamentos: "para", tipos_aviso: "nome" };
const mesmo = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function bancoFalsoDoMcp() {
  const sb = supabaseFalso();
  const { estado, tabelas } = sb;
  Object.assign(estado, { sessao: "ok", recusar: null, canais: 0 });  // sessao: "ok" | "nula" | "rede"
  tabelas.historico = new Map();
  let proximoId = 1;

  const anotar = (tabela, alvo, acao, titulo, campos, cab) => {
    if (acao === "mudou" && !Object.keys(campos).length) return;
    const id = proximoId++;
    tabelas.historico.set(id, { id, dono: "u1", tabela, alvo, titulo: titulo ?? null, acao, campos, origem: cab["x-pv-origem"] ?? null,
      agente: cab["user-agent"] ?? null, aparelho: cab["x-pv-aparelho"] ?? null, lugar: cab["x-pv-lugar"] ?? null, via: null, em: new Date().toISOString() });
  };
  function registrar(tabela, id, antes, depois, cab) {
    if (tabela === "config") {  // uma linha por chave; chave ausente e null valem o mesmo (esquema.sql)
      const a = antes ? antes.dados : {}, d = depois ? depois.dados : {};
      for (const k of new Set([...Object.keys(a), ...Object.keys(d)])) {
        const x = a[k] ?? null, y = d[k] ?? null;
        if (k === "timer" || mesmo(x, y)) continue;
        const nome = k.startsWith("rota.") ? (y && y.nome) ?? (x && x.nome) ?? null : null;
        anotar(tabela, k, x === null ? "criou" : y === null ? "apagou" : "mudou", nome, { [k]: [x, y] }, cab);
      }
      return;
    }
    if (!NOME[tabela]) return;
    const a = antes ? antes.dados : {}, d = depois ? depois.dados : {};
    const acao = !antes ? "criou" : !depois ? "apagou" : "mudou";
    const campos = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(d)])) {
      if (acao === "mudou" && (SEM_MARCAS.has(k) || mesmo(a[k], d[k]))) continue;
      campos[k] = [a[k] ?? null, d[k] ?? null];
    }
    anotar(tabela, id, acao, (d[NOME[tabela]] ?? a[NOME[tabela]]), campos, cab);
  }

  // estado.recusar: { status, message } ou uma funcao (tabela, linha) -> esse objeto ou null
  const motivoDe = (tabela, linha) => (typeof estado.recusar === "function" ? estado.recusar(tabela, linha) : estado.recusar);
  const recusa = (m) => ({ data: null, error: { message: m.message || "recusado", status: m.status || 400 } });
  function gravacao(tabela, id, linha, executar) {  // executar(comSelect): a gravacao do banco de mentira
    const cab = {};
    const rodar = (comSelect) => {
      const m = motivoDe(tabela, linha);
      if (m) { estado.chamadas.push(["recusada", tabela, id]); return Promise.resolve(recusa(m)); }
      const antes = tabelas[tabela].get(id);
      const p = executar(comSelect);
      const depois = tabelas[tabela].get(id);  // a escrita do falso e na hora; so a resposta espera
      if (depois !== antes) registrar(tabela, id, antes, depois, cab);
      return p;
    };
    return {
      setHeader(nome, valor) { cab[nome.toLowerCase()] = valor; return this; },
      select: () => rodar(true),
      then: (ok, erro) => rodar(false).then(ok, erro),
    };
  }

  // o banco junta a configuracao chave por chave (juntar_cfg): quem manda so as chaves que mudou nao apaga as outras
  const linhaFinal = (nome, linha) => {
    const antes = nome === "config" ? tabelas.config.get(linha.dono) : null;
    return antes ? { ...linha, dados: { ...antes.dados, ...linha.dados } } : linha;
  };

  // a consulta do historico: select / eq / gte / lt / order / limit
  function consultaHistorico() {
    const filtros = []; let ordem = null, lim = Infinity;
    const q = {
      select() { return q; },
      eq(c, v) { filtros.push((l) => l[c] === v); return q; },
      gte(c, v) { filtros.push((l) => l[c] >= v); return q; },
      lt(c, v) { filtros.push((l) => l[c] < v); return q; },
      order(c, { ascending = true } = {}) { ordem = { c, ascending }; return q; },
      limit(n) { lim = n; return q; },
      then(ok, erro) {
        estado.chamadas.push(["select", "historico"]);
        if (estado.foraDoAr) return Promise.resolve({ data: null, error: { message: "sem rede" } }).then(ok, erro);
        let linhas = [...tabelas.historico.values()].filter((l) => filtros.every((f) => f(l)));
        if (ordem) linhas.sort((x, y) => (x[ordem.c] < y[ordem.c] ? -1 : x[ordem.c] > y[ordem.c] ? 1 : 0) * (ordem.ascending ? 1 : -1));
        return Promise.resolve({ data: JSON.parse(JSON.stringify(linhas.slice(0, lim))), error: null }).then(ok, erro);
      },
    };
    return q;
  }

  return {
    ...sb,
    get historico() { return [...tabelas.historico.values()]; },
    auth: {
      async getSession() {
        if (estado.sessao === "rede") throw new Error("o banco não respondeu agora; tente de novo em instantes");
        return { data: { session: estado.sessao === "nula" ? null : { user: { id: "u1", email: "ana@exemplo.com" } } } };
      },
      signOut: async () => ({ error: null }),
    },
    from(nome) {
      if (nome === "historico") return consultaHistorico();
      const q = sb.from(nome);
      const upsert = q.upsert, apagar = q.delete;
      q.upsert = (linha, opcoes) => gravacao(nome, linha.id || linha.dono, linha, (comSelect) => { const b = upsert(linhaFinal(nome, linha), opcoes); return comSelect ? b.select() : new Promise((ok, erro) => b.then(ok, erro)); });
      q.delete = () => {
        const cab = {};
        return {
          setHeader(n, v) { cab[n.toLowerCase()] = v; return this; },
          async eq(campo, valor) {
            const m = motivoDe(nome, { id: valor });
            if (m) return recusa(m);
            if (estado.foraDoAr) return { error: { message: "sem rede" } };
            const antes = tabelas[nome].get(valor);
            const p = apagar().eq(campo, valor);
            if (antes) registrar(nome, valor, antes, undefined, cab);
            return p;
          },
        };
      };
      return q;
    },
    channel(...a) { estado.canais++; return sb.channel(...a); },
  };
}
