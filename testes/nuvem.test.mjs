// Testes da camada de banco na nuvem (src/nuvem.js), com um Supabase de mentira.
// Rodar: node --test testes/
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const RAIZ = new URL("../src/", import.meta.url);

function guardaFalsa(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m };
}

/* Supabase de mentira: guarda tabelas em memoria, devolve dados CONGELADOS (como o real),
   pode ficar "fora do ar" e deixa o teste simular um evento ao vivo de outro aparelho. */
function supabaseFalso({ sessao = { user: { id: "u1", email: "c@x.com" } } } = {}) {
  const tabelas = { itens: new Map(), planos: new Map(), config: new Map() };
  const estado = { foraDoAr: false, chamadas: [], ouvintes: [] };
  const congela = o => { if (o === null || typeof o !== "object") return o; Object.freeze(o); for (const v of Object.values(o)) if (v && typeof v === "object") congela(v); return o; };
  const resposta = data => (estado.foraDoAr ? { data: null, error: { message: "sem rede" } } : { data: congela(JSON.parse(JSON.stringify(data))), error: null });
  function consulta(nome) {
    const filtros = [];
    let lim = 1000, unico = false;
    const q = {
      select() { return q; },
      in(campo, valores) { filtros.push(l => valores.includes(l[campo])); return q; },
      eq(campo, valor) { filtros.push(l => l[campo] === valor); return q; },
      limit(n) { lim = n; return q; },
      maybeSingle() { unico = true; return q; },
      then(ok, erro) {
        const linhas = [...tabelas[nome].values()].filter(l => filtros.every(f => f(l))).slice(0, lim);
        return Promise.resolve(resposta(unico ? linhas[0] || null : linhas)).then(ok, erro);
      },
    };
    return q;
  }
  const cliente = {
    estado, tabelas,
    auth: {
      getSession: async () => ({ data: { session: sessao } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => ({ error: null }),
    },
    from(nome) {
      const q = consulta(nome);
      q.upsert = async linha => {
        estado.chamadas.push(["upsert", nome, linha.id || linha.dono]);
        if (estado.foraDoAr) return { error: { message: "sem rede" } };
        tabelas[nome].set(linha.id || linha.dono, JSON.parse(JSON.stringify(linha)));
        return { error: null };
      };
      q.delete = () => ({
        eq: async (campo, valor) => {
          estado.chamadas.push(["delete", nome, valor]);
          if (estado.foraDoAr) return { error: { message: "sem rede" } };
          tabelas[nome].delete(valor);
          return { error: null };
        },
      });
      return q;
    },
    channel() {
      const c = { on(_, filtro, fn) { estado.ouvintes.push({ tabela: filtro.table, fn }); return c; }, subscribe() { return c; } };
      return c;
    },
    removeChannel() {},
    /* outro aparelho mudou uma linha */
    aoVivo(tabela, linha, tipo = "UPDATE") {
      for (const o of estado.ouvintes) if (o.tabela === tabela) o.fn({ eventType: tipo, new: congela(JSON.parse(JSON.stringify(linha))), old: { id: linha.id } });
    },
  };
  return cliente;
}

function carregar(cliente, guarda = guardaFalsa()) {
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, setInterval, clearInterval });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "nativo.js", "nuvem.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  vm.runInContext("var B = criarBanco(__cliente, __guarda, { espera: 3600000 });", Object.assign(ctx, { __cliente: cliente, __guarda: guarda }));
  const r = codigo => vm.runInContext(codigo, ctx);
  return { ctx, r, B: r("B"), PV: r("PV"), guarda };
}
const linhaItem = (id, campos = {}) => {
  const dados = Object.assign({ id, titulo: "t " + id, lista: "entrada", mudado: 1000, feitoEm: null, fotos: [] }, campos);
  return { id, dono: "u1", lista: dados.lista, dados, mudado: new Date(dados.mudado).toISOString() };
};
const esperar = () => new Promise(r => setTimeout(r, 0));

test("liga, le os itens ativos e deixa alterar o que veio congelado", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a"));
  sb.tabelas.itens.set("velho", linhaItem("velho", { lista: "feito" }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  assert.equal(PV.pronto, true);
  assert.deepEqual([...PV.itens.keys()], ["a"]);
  assert.doesNotThrow(() => r("PV.itens.get('a').lista = 'lixo'"));
});

test("sem sessao, pede para entrar e nao le nada", async () => {
  const sb = supabaseFalso({ sessao: null });
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.equal(PV.precisaEntrar, true);
  assert.equal(PV.pronto, false);
});

test("jogar no lixo grava no banco e tira da leitura ao vivo", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a"));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  r("var it = PV.itens.get('a'); it.lista = 'lixo'; B.item(it);");
  await esperar();
  assert.equal(PV.itens.has("a"), false);
  assert.equal(sb.tabelas.itens.get("a").lista, "lixo");
  assert.equal(sb.tabelas.itens.get("a").dados.lista, "lixo");
  assert.equal(sb.tabelas.itens.get("a").dono, "u1");
});

test("sem internet a mudanca aparece na hora, espera na fila e sobe quando a rede volta", async () => {
  const sb = supabaseFalso();
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("B.item(novoItem({ id: 'n1', titulo: 'feito offline' }));");
  await esperar();
  assert.equal(PV.itens.has("n1"), true);
  assert.equal(sb.tabelas.itens.has("n1"), false);
  assert.equal(PV.pendentes, 1);
  sb.estado.foraDoAr = false;
  await B.voltouRede();
  assert.equal(sb.tabelas.itens.get("n1").dados.titulo, "feito offline");
  assert.equal(PV.pendentes, 0);
});

test("a fila sobrevive a fechar e abrir de novo", async () => {
  const sb = supabaseFalso();
  const guarda = guardaFalsa();
  const um = carregar(sb, guarda);
  await um.B.ligar(() => {});
  sb.estado.foraDoAr = true;
  um.r("B.item(novoItem({ id: 'n2', titulo: 'antes de fechar' }));");
  await esperar();
  sb.estado.foraDoAr = false;
  const dois = carregar(sb, guarda);  // app reaberto
  await dois.B.ligar(() => {});
  await esperar();
  assert.equal(sb.tabelas.itens.get("n2").dados.titulo, "antes de fechar");
  assert.equal(dois.PV.itens.has("n2"), true);
});

test("duas mudancas do mesmo item na fila viram uma so", async () => {
  const sb = supabaseFalso();
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("var x = novoItem({ id: 'n3', titulo: 'v1' }); B.item(x); x.titulo = 'v2'; B.item(x);");
  await esperar();
  sb.estado.chamadas.length = 0;
  sb.estado.foraDoAr = false;
  await B.voltouRede();
  assert.deepEqual(sb.estado.chamadas.filter(c => c[2] === "n3"), [["upsert", "itens", "n3"]]);
  assert.equal(sb.tabelas.itens.get("n3").dados.titulo, "v2");
});

test("mudanca ao vivo de outro aparelho entra; uma mais antiga que a minha nao", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { titulo: "original", mudado: 5000 }));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  sb.aoVivo("itens", linhaItem("a", { titulo: "do celular", mudado: 6000 }));
  assert.equal(PV.itens.get("a").titulo, "do celular");
  sb.aoVivo("itens", linhaItem("a", { titulo: "atrasada", mudado: 4000 }));
  assert.equal(PV.itens.get("a").titulo, "do celular");
  sb.aoVivo("itens", linhaItem("a", { lista: "lixo", mudado: 7000 }));
  assert.equal(PV.itens.has("a"), false);
});

test("mudanca ao vivo nao apaga o que eu mudei e ainda nao subiu", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { titulo: "original", mudado: 5000 }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("var it = PV.itens.get('a'); it.titulo = 'meu, offline'; B.item(it);");
  await esperar();
  sb.aoVivo("itens", linhaItem("a", { titulo: "eco do servidor", mudado: 5000 }));
  assert.equal(PV.itens.get("a").titulo, "meu, offline");
});

test("sem internet ao abrir, mostra o que estava guardado no aparelho", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { titulo: "guardado" }));
  const guarda = guardaFalsa();
  const um = carregar(sb, guarda);
  await um.B.ligar(() => {});
  sb.estado.foraDoAr = true;
  const dois = carregar(sb, guarda);
  await dois.B.ligar(() => {});
  assert.equal(dois.PV.pronto, true);
  assert.equal(dois.PV.itens.get("a").titulo, "guardado");
});

test("planos e configuracao tambem vao para o banco", async () => {
  const sb = supabaseFalso();
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  r("B.plano(novoPlano({ id: 'p1', destino: 'Lancar a linha' })); B.cfg({ revisao: { ultima: 1 } });");
  await esperar();
  await esperar();
  assert.equal(sb.tabelas.planos.get("p1").dados.destino, "Lancar a linha");
  assert.deepEqual(sb.tabelas.config.get("u1").dados, { revisao: { ultima: 1 } });
});

test("apagar de vez remove do banco", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { lista: "lixo" }));
  const { B } = carregar(sb);
  await B.ligar(() => {});
  B.apagarItem("a");
  await esperar();
  assert.equal(sb.tabelas.itens.has("a"), false);
});

test("o arquivo (feitos e lixo) vem do banco quando pedido", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("f", linhaItem("f", { lista: "feito" }));
  sb.tabelas.itens.set("l", linhaItem("l", { lista: "lixo" }));
  sb.tabelas.itens.set("a", linhaItem("a"));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  await B.buscarArquivo();
  assert.deepEqual(PV.arquivo.map(i => i.id).sort(), ["f", "l"]);
  assert.doesNotThrow(() => r("PV.arquivo[0].lista = 'proximas'"));
});

test("erro permanente (ex.: foto grande demais) nao trava a fila: sai dela e avisa", async () => {
  const sb = supabaseFalso();
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  const upsertOriginal = sb.from;
  sb.from = nome => { const q = upsertOriginal.call(sb, nome); const up = q.upsert; q.upsert = async l => (l.id === "ruim" ? { error: { message: "Payload too large", status: 413, code: "413" } } : up(l)); return q; };
  r("B.item(novoItem({ id: 'ruim', titulo: 'x' })); B.item(novoItem({ id: 'bom', titulo: 'y' }));");
  await esperar(); await esperar(); await esperar();
  assert.equal(sb.tabelas.itens.has("bom"), true);
  assert.equal(PV.pendentes, 0);
  assert.match(PV.erro, /não foi salva/);
});

test("duas janelas abertas nao apagam a fila uma da outra", async () => {
  const sb = supabaseFalso();
  const guarda = guardaFalsa();
  const a = carregar(sb, guarda), b = carregar(sb, guarda);
  await a.B.ligar(() => {}); await b.B.ligar(() => {});
  sb.estado.foraDoAr = true;
  a.r("B.item(novoItem({ id: 'da-janela-a', titulo: 'A' }));");
  b.r("B.item(novoItem({ id: 'da-janela-b', titulo: 'B' }));");
  await esperar();
  const fila = JSON.parse(guarda.getItem("pv:fila")).map(o => o.id).sort();
  assert.deepEqual(fila, ["da-janela-a", "da-janela-b"]);
  sb.estado.foraDoAr = false;
  await b.B.voltouRede();
  assert.equal(sb.tabelas.itens.has("da-janela-a"), true);
  assert.equal(sb.tabelas.itens.has("da-janela-b"), true);
});

/* ---- achados da revisao da fase 2 (28/11/2026) ---- */
function carregarNoApp(cliente, sessaoApp) {
  const b = carregar(cliente);
  b.ctx.__op = { espera: 3600000, sessao: sessaoApp };
  b.r("var B2 = criarBanco(__cliente, __guarda, __op);");
  return Object.assign(b, { B: b.r("B2") });
}
function sessaoDoApp(tokens) {
  return { obter: async () => ({ usuario: "u1", email: "c@x.com" }), enviarCodigo: async () => {}, confirmarCodigo: async () => {}, sair: async () => {},
    token: async () => { const t = tokens.shift(); if (t instanceof Error) throw t; return t; } };
}

test("no app, o ao vivo entra com o login do celular (nao com a chave anonima)", async () => {
  const sb = supabaseFalso(), auth = [];
  sb.realtime = { setAuth: t => auth.push(t) };
  const { B } = carregarNoApp(sb, sessaoDoApp(["tok1", "tok2"]));
  await B.ligar(() => {});
  assert.deepEqual(auth, ["tok1"]);
  await B.voltouRede();  // ao voltar ao app, renova o login do ao vivo
  assert.deepEqual(auth, ["tok1", "tok2"]);
});

test("no app, se o celular perdeu o login, pede para entrar de novo sem perder a fila", async () => {
  const sb = supabaseFalso();
  sb.realtime = { setAuth() {} };
  const semSessao = Object.assign(new Error("sem sessão no celular"), { semSessao: true });
  const { B, PV, r } = carregarNoApp(sb, sessaoDoApp(["tok1", semSessao]));
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  B.item(r("novoItem({ titulo: 'na fila' })"));
  await B.voltouRede();
  assert.equal(PV.precisaEntrar, true);
  assert.equal(B.idsPendentes().length, 1);
});

test("no app, falta de rede ao pedir o token NAO desloga", async () => {
  const sb = supabaseFalso();
  sb.realtime = { setAuth() {} };
  const { B, PV } = carregarNoApp(sb, sessaoDoApp(["tok1", new Error("Unable to resolve host")]));
  await B.ligar(() => {});
  await B.voltouRede();
  assert.equal(PV.precisaEntrar, false);
});

test("sair no PC desliga so este aparelho (o celular continua logado)", async () => {
  const sb = supabaseFalso(), escopos = [];
  sb.auth.signOut = async o => { escopos.push(o && o.scope); return { error: null }; };
  const { B } = carregar(sb);
  await B.ligar(() => {});
  await B.sair();
  assert.deepEqual(escopos, ["local"]);
});

test("lista os itens com mudanca ainda na fila (o celular protege os alarmes deles)", async () => {
  const sb = supabaseFalso();
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  B.item(r("novoItem({ id: 'x1', titulo: 'a' })"));
  B.plano({ id: "p1", destino: "d", escalas: [] });
  await esperar();
  assert.deepEqual([...B.idsPendentes()], ["x1"]);
});
