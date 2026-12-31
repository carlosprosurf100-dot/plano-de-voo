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
   pode ficar "fora do ar" e deixa o teste simular um evento ao vivo de outro aparelho. Cada leitura fica em
   estado.consultas ({ tabela, limite, faixa, gte, ordens }); estado.aoConsultar(consulta) = true faz so ela falhar. */
function supabaseFalso({ sessao = { user: { id: "u1", email: "c@x.com" } } } = {}) {
  const tabelas = { itens: new Map(), planos: new Map(), config: new Map(), tipos_aviso: new Map(), respostas: new Map(), historico: new Map(), processos: new Map(), pagamentos: new Map(),
    compartilhamentos: new Map(), pessoas: new Map() };
  /* rpcs: as funcoes do banco chamadas ([nome, args]); aoRpc(nome, args): a resposta delas; recusar(nome, linha): o erro do upsert */
  const estado = { foraDoAr: false, chamadas: [], ouvintes: [], opcoes: [], juntar: null, juntarCfg: false, aoSubir: null, semRetorno: false, cabecalhos: [],
    rpcs: [], aoRpc: null, recusar: null, canais: [], consultas: [], aoConsultar: null };
  const congela = o => { if (o === null || typeof o !== "object") return o; Object.freeze(o); for (const v of Object.values(o)) if (v && typeof v === "object") congela(v); return o; };
  const resposta = data => (estado.foraDoAr ? { data: null, error: { message: "sem rede" } } : { data: congela(JSON.parse(JSON.stringify(data))), error: null });
  function consulta(nome) {
    const filtros = [];
    let lim = 1000, unico = false, faixa = null, gte = null;
    const ordens = [];
    const q = {
      select() { return q; },
      in(campo, valores) { filtros.push(l => valores.includes(l[campo])); return q; },
      eq(campo, valor) { filtros.push(l => l[campo] === valor); return q; },
      lt(campo, valor) { filtros.push(l => l[campo] < valor); return q; },
      gte(campo, valor) { filtros.push(l => l[campo] >= valor); gte = [campo, valor]; return q; },
      range(de, ate) { faixa = [de, ate]; return q; },
      like(campo, padrao) { const re = new RegExp("^" + padrao.split("%").map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$"); filtros.push(l => re.test(l[campo])); return q; },
      not(campo) { const [a, b] = campo.split("->>"); filtros.push(l => (b ? (l[a] || {})[b] : l[a]) != null); return q; },  // so "is null"
      is(campo, valor) { const [a, b] = campo.split("->>"); filtros.push(l => { const v = b ? (l[a] || {})[b] : l[a]; return valor === null ? v == null : v === valor; }); return q; },  // como o not
      limit(n) { lim = n; return q; },
      order(campo, { ascending = true } = {}) { ordens.push([campo, ascending]); return q; },  // a segunda desempata a primeira
      maybeSingle() { unico = true; return q; },
      then(ok, erro) {
        const consulta = { tabela: nome, limite: lim, faixa, gte, ordens: ordens.slice() };
        estado.consultas.push(consulta);
        if (estado.aoConsultar && estado.aoConsultar(consulta)) return Promise.resolve({ data: null, error: { message: "sem rede" } }).then(ok, erro);
        const todas = [...tabelas[nome].values()].filter(l => filtros.every(f => f(l)));
        todas.sort((a, b) => { for (const [c, sobe] of ordens) { const d = a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0; if (d) return sobe ? d : -d; } return 0; });
        const linhas = (faixa ? todas.slice(faixa[0], faixa[1] + 1) : todas).slice(0, lim);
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
      q.upsert = (linha, opcoes = {}) => {
        const id = linha.id || linha.dono;
        const fazer = async querLinha => {
          estado.chamadas.push(["upsert", nome, id]);
          estado.opcoes.push([nome, opcoes]);
          if (estado.aoSubir) estado.aoSubir(nome, linha);
          if (estado.foraDoAr) return { data: null, error: { message: "sem rede" } };
          const recusa = estado.recusar && estado.recusar(nome, linha);
          if (recusa) return { data: null, error: recusa, status: recusa.status };
          if (opcoes.ignoreDuplicates && tabelas[nome].has(id)) return { data: querLinha ? [] : null, error: null };
          const nova = JSON.parse(JSON.stringify(linha));
          if (nome === "itens" && estado.juntar) nova.dados = estado.juntar(nova.dados);
          if (nome === "config" && estado.juntarCfg && tabelas.config.has(id)) nova.dados = Object.assign({}, tabelas.config.get(id).dados, nova.dados);  // como o gatilho juntar_cfg
          tabelas[nome].set(id, nova);
          return { data: querLinha ? (estado.semRetorno ? [] : congela([{ dados: JSON.parse(JSON.stringify(nova.dados)) }])) : null, error: null };
        };
        return { select: () => fazer(true), then: (ok, erro) => fazer(false).then(ok, erro),
          setHeader(k, v) { estado.cabecalhos.push([nome, id, k, v]); return this; } };
      };
      /* os cabecalhos do apagar so sabem o id no eq: ficam guardados ate la */
      q.delete = () => ({
        cab: [],
        setHeader(k, v) { this.cab.push([k, v]); return this; },
        async eq(campo, valor) {
          for (const [k, v] of this.cab) estado.cabecalhos.push([nome, valor, k, v]);
          estado.chamadas.push(["delete", nome, valor]);
          if (estado.foraDoAr) return { error: { message: "sem rede" } };
          tabelas[nome].delete(valor);
          return { error: null };
        },
      });
      return q;
    },
    channel(nome) {
      const c = { on(_, filtro, fn) { estado.ouvintes.push({ tabela: filtro.table, filtro: filtro.filter, fn, canal: c }); return c; }, subscribe() { return c; } };
      estado.canais.push(nome);
      return c;
    },
    removeChannel(c) { for (let i = estado.ouvintes.length - 1; i >= 0; i--) if (estado.ouvintes[i].canal === c) estado.ouvintes.splice(i, 1); },
    /* a chamada a uma funcao do banco; sem rede, a resposta que a biblioteca da (status 0) */
    rpc(nome, args) {
      estado.rpcs.push([nome, JSON.parse(JSON.stringify(args))]);
      if (estado.foraDoAr) return Promise.resolve({ data: null, error: { message: "FetchError: sem rede", details: "", hint: "", code: "" }, status: 0 });
      return Promise.resolve(estado.aoRpc ? estado.aoRpc(nome, args) : { data: null, error: null });
    },
    /* outro aparelho mudou uma linha: chega a quem escuta a tabela com o filtro "campo=eq.valor" que ela cumpre
       (a linha sem o campo, como a do DELETE, chega a todos) */
    aoVivo(tabela, linha, tipo = "UPDATE") {
      const cumpre = f => { const m = /^(\w+)=eq\.(.+)$/.exec(f || ""); return !m || linha[m[1]] === undefined || String(linha[m[1]]) === m[2]; };
      for (const o of [...estado.ouvintes]) if (o.tabela === tabela && cumpre(o.filtro)) o.fn({ eventType: tipo, new: congela(JSON.parse(JSON.stringify(linha))), old: { id: linha.id } });
    },
  };
  return cliente;
}

function carregar(cliente, guarda = guardaFalsa()) {
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, setInterval, clearInterval });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "recorrencia.js", "antecipados.js", "pagamentos.js", "financeiros.js", "anotacoes.js", "listas.js", "compartilhar.js", "nativo.js", "lugar.js", "nuvem.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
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

test("foto HEIC vem convertida pelo Supabase; PNG e JPG vem como estao", async () => {
  const sb = supabaseFalso();
  const pedidos = [];
  sb.storage = { from: () => ({ createSignedUrl: async (caminho, segundos, opcoes) => {
    pedidos.push([caminho, segundos, opcoes]);
    return { data: { signedUrl: "https://x/" + caminho }, error: null };
  } }) };
  const { B } = carregar(sb);
  await B.fotos.url("u1/a.heic");
  await B.fotos.url("u1/b.HEIF");
  await B.fotos.url("u1/c.png");
  await B.fotos.url("u1/d.jpg");
  assert.deepEqual(JSON.parse(JSON.stringify(pedidos.map(p => [p[0], p[2] || null]))), [
    ["u1/a.heic", { transform: { width: 2000, resize: "contain" } }],
    ["u1/b.HEIF", { transform: { width: 2000, resize: "contain" } }],
    ["u1/c.png", null],
    ["u1/d.jpg", null],
  ]);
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

test("cfg envia so as chaves que mudaram", async () => {
  const sb = supabaseFalso();
  sb.tabelas.config.set("u1", { dono: "u1", dados: { revisao: { ultima: 1 }, x: 2 } });
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.deepEqual(JSON.parse(JSON.stringify(PV.cfg)), { revisao: { ultima: 1 }, x: 2 });
  B.cfg({ timer: null });
  await esperar();
  await esperar();
  assert.deepEqual(sb.tabelas.config.get("u1").dados, { timer: null });
  assert.deepEqual(JSON.parse(JSON.stringify(PV.cfg)), { revisao: { ultima: 1 }, x: 2, timer: null });
});

test("cfg sem internet junta os parciais da fila", async () => {
  const sb = supabaseFalso();
  sb.estado.juntarCfg = true;
  sb.tabelas.config.set("u1", { dono: "u1", dados: { antiga: 7 } });
  const guarda = guardaFalsa();
  const { B } = carregar(sb, guarda);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  B.cfg({ a: 1 });
  B.cfg({ b: 2 });
  await esperar();
  const fila = JSON.parse(guarda.getItem("pv:fila:u1")).filter(o => o.tabela === "config");
  assert.equal(fila.length, 1);
  assert.deepEqual(fila[0].dados, { a: 1, b: 2 });
  sb.estado.foraDoAr = false;
  await B.ligar(() => {});
  await esperar();
  await esperar();
  assert.deepEqual(sb.tabelas.config.get("u1").dados, { antiga: 7, a: 1, b: 2 });
});

test("cfg ao vivo mantem o parcial pendente", async () => {
  const sb = supabaseFalso();
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  B.cfg({ a: 1 });
  await esperar();
  sb.aoVivo("config", { dono: "u1", dados: { a: 0, z: 9 } });
  assert.deepEqual({ ...PV.cfg }, { a: 1, z: 9 });
});

test("recarregar aplica o parcial pendente por cima do banco", async () => {
  const sb = supabaseFalso();
  sb.tabelas.config.set("u1", { dono: "u1", dados: { a: 0, z: 9 } });
  const guarda = guardaFalsa({ "pv:fila:u1": JSON.stringify([{ tabela: "config", id: "u1", dados: { a: 1 }, uid: "q1" }]) });
  sb.estado.aoSubir = () => { sb.estado.foraDoAr = true; };  // o envio falha: o parcial continua na fila
  const { B, PV } = carregar(sb, guarda);
  await B.ligar(() => {});
  assert.deepEqual({ ...PV.cfg }, { a: 1, z: 9 });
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

test("o arquivo traz os 500 mais recentes (ordem por mudado, do mais novo ao mais velho)", async () => {
  const sb = supabaseFalso();
  for (let k = 0; k < 502; k++) sb.tabelas.itens.set("f" + k, linhaItem("f" + k, { lista: "feito", mudado: 1000 + k }));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  await B.buscarArquivo();
  const ids = new Set(PV.arquivo.map(i => i.id));
  assert.deepEqual([PV.arquivo.length, ids.has("f501"), ids.has("f2"), ids.has("f1"), ids.has("f0")], [500, true, true, false, false]);
});

/* ---------- o arquivo da Performance (5.4): com `desde`, tudo o que mudou desde entao, de pagina em pagina ---------- */
const consultasDoArquivo = sb => sb.estado.consultas.filter(c => c.tabela === "itens").map(c => JSON.parse(JSON.stringify(c)));
const janela = r => JSON.parse(JSON.stringify(r("PV.arquivoJanela")));
const DESDE = Date.UTC(2026, 10, 1, 3);  // 01/11/2026 00h em Sao Paulo: o comeco do mes passado em dezembro
const HORA = 3600000;

test("o arquivo sem desde continua um pedido so, os 500 mais recentes, e a janela fica vazia", async () => {
  const sb = supabaseFalso();
  for (let k = 0; k < 502; k++) sb.tabelas.itens.set("f" + k, linhaItem("f" + k, { lista: "feito", mudado: 1000 + k }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  r("PV.arquivoJanela = { desde: 0, completo: true }");  // de uma leitura com janela de antes: a de 500 nao cobre nada
  sb.estado.consultas.length = 0;
  await B.buscarArquivo();
  assert.deepEqual(consultasDoArquivo(sb).map(c => [c.limite, c.faixa, c.gte, c.ordens]), [[500, null, null, [["mudado", false]]]]);
  assert.equal(PV.arquivo.length, 500);
  assert.equal(janela(r), null);
});

test("o arquivo com desde traz tudo desde entao, mesmo passando de 500: os do mes passado, os mais velhos, vem", async () => {
  const sb = supabaseFalso();
  // 1100 feitos e no lixo deste mes (os mais novos), 40 concluidos do mes passado (os mais velhos da janela), 5 de antes dela
  for (let k = 0; k < 1100; k++) sb.tabelas.itens.set("n" + k, linhaItem("n" + k, { lista: k % 2 ? "lixo" : "feito", mudado: Date.UTC(2026, 11, 2) + k * 60000 }));
  for (let k = 0; k < 40; k++) sb.tabelas.itens.set("m" + k, linhaItem("m" + k, { lista: "feito", feitoEm: DESDE + k * HORA, mudado: DESDE + k * HORA }));
  for (let k = 0; k < 5; k++) sb.tabelas.itens.set("v" + k, linhaItem("v" + k, { lista: "feito", feitoEm: DESDE - (k + 1) * HORA, mudado: DESDE - (k + 1) * HORA }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.consultas.length = 0;
  await B.buscarArquivo({ desde: DESDE });
  const ids = new Set(PV.arquivo.map(i => i.id));
  assert.equal(PV.arquivo.length, 1140);
  assert.equal([...Array(40).keys()].filter(k => ids.has("m" + k)).length, 40, "os 40 do mes passado vieram");
  assert.equal([...Array(5).keys()].filter(k => ids.has("v" + k)).length, 0, "os de antes da janela, nao");
  const cs = consultasDoArquivo(sb);
  assert.deepEqual(cs.map(c => c.faixa), [[0, 499], [500, 999], [1000, 1499]], "de 500 em 500, ate a pagina que veio curta");
  assert.ok(cs.every(c => c.gte && c.gte[0] === "mudado" && c.gte[1] === new Date(DESDE).toISOString()), "so o que mudou desde entao");
  assert.deepEqual(cs[0].ordens, [["mudado", false], ["id", true]], "o id desempata: as paginas nao pulam nem repetem linha");
  assert.deepEqual(janela(r), { desde: DESDE, completo: true });
});

test("o arquivo com desde para no limite de paginas e diz que veio incompleto", async () => {
  const sb = supabaseFalso();
  for (let k = 0; k < 5001; k++) sb.tabelas.itens.set("n" + k, linhaItem("n" + k, { lista: "lixo", mudado: DESDE + k * 1000 }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.consultas.length = 0;
  await B.buscarArquivo({ desde: DESDE });
  assert.equal(consultasDoArquivo(sb).length, 10, "dez paginas e para");
  assert.equal(PV.arquivo.length, 5000);
  assert.deepEqual(janela(r), { desde: DESDE, completo: false });
});

test("o arquivo com desde: a falha no meio das paginas e a falha de sempre (PV.erro, nada trocado)", async () => {
  const sb = supabaseFalso();
  for (let k = 0; k < 1200; k++) sb.tabelas.itens.set("n" + k, linhaItem("n" + k, { lista: "feito", mudado: DESDE + k * 1000 }));
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  r("PV.arquivo = [novoItem({ id: 'antes', lista: 'feito' })]; PV.arquivoJanela = null; PV.erro = ''");
  const antes = r("PV.arquivo");
  sb.estado.aoConsultar = c => c.tabela === "itens" && !!c.faixa && c.faixa[0] === 500;
  await B.buscarArquivo({ desde: DESDE });
  assert.equal(r("PV.erro"), "Não consegui abrir o arquivo agora (sem conexão?).");
  assert.equal(r("PV.arquivo"), antes, "a metade lida nao entra");
  assert.equal(janela(r), null, "nem conta como completa");
});

test("o banco local aceita o desde e o ignora: o arquivo e tudo o que esta no aparelho", async () => {
  const { r } = carregar(supabaseFalso());
  r("var L = criarBancoLocal(); var localStorage = { getItem: () => null, setItem() {} };");
  await r("L.ligar(() => {})");
  r("L.item(novoItem({ id: 'velho', lista: 'feito', feitoEm: 5 })); L.item(novoItem({ id: 'fora', lista: 'lixo' })); L.item(novoItem({ id: 'aberta' }))");
  await r(`L.buscarArquivo({ desde: ${DESDE} })`);
  assert.equal(r("PV.arquivo.map(i => i.id).sort().join()"), "fora,velho");
  assert.deepEqual(janela(r), { desde: 0, completo: true });
});

test("erro permanente (ex.: foto grande demais) nao trava a fila: sai dela e avisa", async () => {
  const sb = supabaseFalso();
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  const upsertOriginal = sb.from;
  sb.from = nome => { const q = upsertOriginal.call(sb, nome); const up = q.upsert; q.upsert = (l, o) => (l.id === "ruim" ? { select: async () => ({ error: { message: "Payload too large", status: 413, code: "413" } }) } : up(l, o)); return q; };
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
  const fila = JSON.parse(guarda.getItem("pv:fila:u1")).map(o => o.id).sort();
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

/* ---- avisos insistentes (30/11/2026): tipos, respostas e marcas ---- */
const passou = "2020-01-01T10:00", futuro = "2099-01-01T10:00";
const varias = async (n = 6) => { for (let k = 0; k < n; k++) await esperar(); };
const doBanco = sb => [...sb.tabelas.respostas.values()];
const linhaResposta = (item, quando, mais = {}) => Object.assign({ id: "r-" + item, dono: "u1", item, quando, resposta: "visto", ate: null, aplicar: false, em: 5000 }, mais);

test("concluir depois da hora manda a tarefa e o registro do lembrete antigo; antes da hora, so a tarefa", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou }));
  sb.tabelas.itens.set("b", linhaItem("b", { quando: futuro }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  r("for (const id of ['a', 'b']) { const it = PV.itens.get(id); it.feitoEm = agora(); B.item(it); }");
  await varias();
  assert.deepEqual(doBanco(sb).map(x => [x.item, x.quando, x.resposta, x.aplicar, x.dono]), [["a", passou, "encerrado", false, "u1"]]);
  assert.equal(PV.respostas.has("a@" + passou), true);
  assert.ok(sb.tabelas.itens.get("a").dados.marcas.feito > 0);
  assert.deepEqual(sb.estado.opcoes.filter(o => o[0] === "respostas").map(o => [o[1].onConflict, o[1].ignoreDuplicates]), [["id", true]]);
});

test("a tarefa sobe avisando que manda as marcas (formato 2)", async () => {
  const sb = supabaseFalso();
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  r("B.item(novoItem({ id: 'n', quando: '2099-01-01T10:00' }));");
  await varias();
  const linha = sb.tabelas.itens.get("n");
  assert.equal(linha.formato, 2);
  assert.equal(linha.dados.alarme, "lembrete");
  assert.ok(linha.dados.marcas.quando > 0 && linha.dados.marcas.quandoMao > 0);
});

test("adiar pela pagina nao conta como data trocada a mao; trocar a data conta", async () => {
  const sb = supabaseFalso();
  for (const id of ["a", "b"]) sb.tabelas.itens.set(id, linhaItem(id, { quando: passou }));
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  r("var a = PV.itens.get('a'); a.quando = '2099-01-01T10:10'; B.item(a, { porAdiar: true }); var b = PV.itens.get('b'); b.quando = '2099-01-01T10:10'; B.item(b);");
  await varias();
  const m = id => sb.tabelas.itens.get(id).dados.marcas;
  assert.ok(m("a").quando > 0); assert.equal(m("a").quandoMao, 0);
  assert.ok(m("b").quandoMao > 0);
  assert.deepEqual(doBanco(sb).map(x => x.item).sort(), ["a", "b"]);  // os dois encerram o lembrete antigo
});

test("apagar de vez depois da hora tambem registra o fim do lembrete", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou }));
  const { B } = carregar(sb);
  await B.ligar(() => {});
  B.apagarItem("a");
  await varias();
  assert.equal(sb.tabelas.itens.has("a"), false);
  assert.deepEqual(doBanco(sb).map(x => [x.item, x.resposta]), [["a", "encerrado"]]);
});

test("lembrete ja respondido nao ganha outro registro", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou }));
  sb.tabelas.respostas.set("r-a", linhaResposta("a", passou));
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  r("var a = PV.itens.get('a'); a.feitoEm = agora(); B.item(a);");
  await varias();
  assert.equal(doBanco(sb).length, 1);
});

test("reabrir uma tarefa do arquivo marca a conclusao", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("f", linhaItem("f", { lista: "feito", feitoEm: 900 }));
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  await B.buscarArquivo();
  r("var f = PV.arquivo[0]; f.lista = 'proximas'; f.feitoEm = null; B.item(f);");
  await varias();
  assert.ok(sb.tabelas.itens.get("f").dados.marcas.feito > 0);
});

test("depois de subir, a pagina mostra o que o banco juntou", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.juntar = d => ({ ...d, quando: futuro, marcas: { quando: 9e12, feito: 0, quandoMao: 0 } });
  r("var a = PV.itens.get('a'); a.titulo = 'texto novo'; B.item(a);");
  await varias();
  assert.equal(PV.itens.get("a").titulo, "texto novo");
  assert.equal(PV.itens.get("a").quando, futuro);
  // e o que veio do banco nao conta como mudanca feita aqui
  sb.estado.juntar = null;
  r("var a2 = PV.itens.get('a'); a2.titulo = 'outro'; B.item(a2);");
  await varias();
  assert.equal(sb.tabelas.itens.get("a").dados.marcas.quandoMao, 0);
});

test("se a tarefa mudou de novo durante o envio, a versao nova fica e sobe na vez dela", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a"));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  let vez = 0;
  sb.estado.aoSubir = nome => { if (nome === "itens" && !vez++) r("var m = PV.itens.get('a'); m.titulo = 'segunda'; B.item(m);"); };
  r("var a = PV.itens.get('a'); a.titulo = 'primeira'; B.item(a);");
  await varias(10);
  assert.equal(PV.itens.get("a").titulo, "segunda");
  assert.equal(sb.tabelas.itens.get("a").dados.titulo, "segunda");
  assert.equal(PV.pendentes, 0);
});

test("banco que nao devolve a linha (nada mudou nele): busca e junta, sem erro", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a"));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.semRetorno = true;
  sb.estado.juntar = d => ({ ...d, feitoEm: 77, marcas: { quando: 0, feito: 9e12, quandoMao: 0 } });
  r("var a = PV.itens.get('a'); a.titulo = 'x'; B.item(a);");
  await varias(8);
  assert.equal(PV.itens.get("a").feitoEm, 77);
  assert.equal(PV.pendentes, 0);
  assert.equal(PV.erro, "");
});

test("texto na fila e data nova no banco: ao recarregar, ficam os dois", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("var a = PV.itens.get('a'); a.titulo = 'meu texto'; B.item(a);");
  await varias();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: futuro, marcas: { quando: 2000 } }));
  sb.estado.foraDoAr = false;
  sb.estado.aoSubir = nome => { if (nome === "itens") sb.estado.foraDoAr = true; };  // le, mas ainda nao consegue gravar
  assert.equal(await B.atualizar(), true);
  assert.equal(PV.itens.get("a").titulo, "meu texto");
  assert.equal(PV.itens.get("a").quando, futuro);
});

test("ao vivo: marca mais nova muda a data mesmo com o mesmo 'mudado', e com texto meu na fila", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou, mudado: 5000 }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.aoVivo("itens", linhaItem("a", { quando: futuro, mudado: 5000, marcas: { quando: 6000 } }));
  assert.equal(PV.itens.get("a").quando, futuro);
  sb.aoVivo("itens", linhaItem("a", { quando: passou, mudado: 5000 }));  // eco atrasado
  assert.equal(PV.itens.get("a").quando, futuro);
  sb.estado.foraDoAr = true;
  r("var a = PV.itens.get('a'); a.titulo = 'meu, offline'; B.item(a);");
  await varias();
  sb.aoVivo("itens", linhaItem("a", { quando: futuro, feitoEm: 7000, mudado: 5000, marcas: { quando: 6000, feito: 7000 } }));
  assert.equal(PV.itens.get("a").titulo, "meu, offline");
  assert.equal(PV.itens.get("a").feitoEm, 7000);
});

test("ao vivo nao traz de volta o que eu apaguei e ainda nao subiu", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a"));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  B.apagarItem("a");
  await varias();
  sb.aoVivo("itens", linhaItem("a", { mudado: 9e12 }));
  assert.equal(PV.itens.has("a"), false);
});

test("visto sem internet vale na hora, sobrevive a fechar o app e sobe uma vez so", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou }));
  const um = carregar(sb, guarda);
  await um.B.ligar(() => {});
  sb.estado.foraDoAr = true;
  um.B.resposta({ item: "a", quando: passou, resposta: "visto" });
  await varias();
  assert.equal(um.PV.respostas.get("a@" + passou).resposta, "visto");
  assert.deepEqual([...um.B.idsPendentes()], []);  // resposta nao e tarefa pendente
  const dois = carregar(sb, guarda);
  await dois.B.ligar(() => {});
  assert.equal(dois.PV.respostas.has("a@" + passou), true);
  sb.estado.foraDoAr = false;
  await dois.B.voltouRede();
  await dois.B.voltouRede();
  assert.equal(doBanco(sb).length, 1);
  assert.equal(dois.PV.pendentes, 0);
  assert.equal(dois.PV.respostas.has("a@" + passou), true);
});

test("respostas de outro aparelho chegam ao abrir e ao vivo", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou }));
  sb.tabelas.respostas.set("r-a", linhaResposta("a", passou));
  const { B, PV } = carregar(sb);
  let avisos = 0;
  await B.ligar(() => { avisos++; });
  assert.equal(PV.respostas.has("a@" + passou), true);
  avisos = 0;
  sb.aoVivo("respostas", linhaResposta("b", passou), "INSERT");
  assert.equal(PV.respostas.has("b@" + passou), true);
  assert.ok(avisos > 0);
});

test("tipos: criar, ver ao vivo, o mais velho nao apaga o novo, e apagado continua apagado", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  const { B, PV } = carregar(sb, guarda);
  await B.ligar(() => {});
  B.tipo("meu", { nome: "Meu", passos: [] });
  await varias();
  assert.equal(sb.tabelas.tipos_aviso.get("meu").dados.nome, "Meu");
  assert.equal(sb.tabelas.tipos_aviso.get("meu").dono, "u1");
  assert.deepEqual(sb.estado.opcoes.filter(o => o[0] === "tipos_aviso").map(o => o[1].onConflict), ["dono,id"]);
  const linha = (nome, mudado, mais = {}) => ({ id: "outro", dono: "u1", dados: { nome, mudado, ...mais } });
  sb.aoVivo("tipos_aviso", linha("novo", 200), "INSERT");
  sb.aoVivo("tipos_aviso", linha("velho", 100));
  assert.equal(PV.tipos.get("outro").nome, "novo");
  sb.estado.foraDoAr = true;
  B.tipo("meu", { nome: "Meu", passos: [], apagado: true });
  await varias();
  const dois = carregar(sb, guarda);
  await dois.B.ligar(() => {});
  assert.equal(dois.PV.tipos.get("meu").apagado, true);  // veio do aparelho, sem internet
  sb.estado.foraDoAr = false;
  await dois.B.voltouRede();
  assert.equal(sb.tabelas.tipos_aviso.get("meu").dados.apagado, true);
});

test("resposta dada na notificacao aparece ja, nao entra na fila e continua depois de recarregar", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  const feito = linhaResposta("a", passou, { resposta: "feito", aplicar: true, em: 8000 });
  sb.estado.chamadas.length = 0;
  B.respostasDoAparelho([feito]);
  await varias();
  assert.equal(PV.itens.get("a").feitoEm, 8000);
  assert.equal(PV.respostas.has("a@" + passou), true);
  assert.equal(PV.pendentes, 0);
  assert.equal(sb.estado.chamadas.length, 0);
  await B.atualizar();
  assert.equal(PV.itens.get("a").feitoEm, 8000);
  // editar o texto agora nao pode parecer que a conclusao foi feita por esta pagina
  r("var a = PV.itens.get('a'); a.titulo = 'x'; B.item(a);");
  await varias();
  assert.equal(doBanco(sb).length, 0);
  assert.equal(sb.tabelas.itens.get("a").dados.marcas.feito, 8000);
});

test("quando o aparelho ja mandou tudo, vale o que esta no banco", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou }));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  B.respostasDoAparelho([linhaResposta("a", passou, { aplicar: false })]);
  assert.equal(PV.respostas.has("a@" + passou), true);
  B.respostasDoAparelho([]);
  await B.atualizar();
  assert.equal(PV.respostas.has("a@" + passou), false);  // ex.: recusada pelo banco
});

test("dados frescos: so ate 30 s depois de ler o banco; cache e erro nao contam", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  const um = carregar(sb, guarda);
  assert.equal(um.B.dadosFrescos(), false);
  await um.B.ligar(() => {});
  assert.equal(um.B.dadosFrescos(), true);
  um.r("PV.frescoEm -= 31000");
  assert.equal(um.B.dadosFrescos(), false);
  assert.equal(await um.B.atualizar(), true);
  assert.equal(um.B.dadosFrescos(), true);
  sb.estado.foraDoAr = true;
  assert.equal(await um.B.atualizar(), false);
  assert.equal(um.B.dadosFrescos(), false);
  const dois = carregar(sb, guarda);
  await dois.B.ligar(() => {});
  assert.equal(dois.PV.pronto, true);
  assert.equal(dois.B.dadosFrescos(), false);
});

test("sair da conta limpa tipos, respostas e o que veio do aparelho", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou }));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  B.tipo("meu", { nome: "Meu" });
  B.respostasDoAparelho([linhaResposta("a", passou, { resposta: "feito", aplicar: true })]);
  await varias();
  await B.sair();
  assert.deepEqual([PV.tipos.size, PV.respostas.size, B.dadosFrescos()], [0, 0, false]);
  await B.ligar(() => {});
  assert.equal(PV.itens.get("a").feitoEm, null);
});

test("sem banco (modo local), a pagina tem as mesmas funcoes", async () => {
  const { r } = carregar(supabaseFalso());
  r("var L = criarBancoLocal(); var localStorage = { getItem: () => null, setItem() {} };");
  await r("L.ligar(() => {})");
  r("var li = novoItem({ id: 'l1', quando: '2020-01-01T10:00' }); L.item(li); li.feitoEm = 5; L.item(li); L.tipo('t', { nome: 'T' }); L.respostasDoAparelho([]);");
  assert.equal(r("PV.respostas.get('l1@2020-01-01T10:00').resposta"), "encerrado");
  assert.equal(r("PV.itens.get('l1').alarme"), "lembrete");
  assert.equal(r("PV.tipos.get('t').nome"), "T");
  assert.equal(r("L.dadosFrescos()"), true);
  assert.equal(await r("L.atualizar()"), true);
});

test("mudanca recusada pelo banco nao fica na tela como se tivesse sido salva", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { titulo: "do banco", quando: futuro }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  const original = sb.from;
  sb.from = nome => { const q = original.call(sb, nome); if (nome === "itens") q.upsert = () => ({ select: async () => ({ error: { message: "recusada", status: 400 } }) }); return q; };
  r("var a = PV.itens.get('a'); a.titulo = 'recusado'; a.quando = '2098-01-01T10:00'; B.item(a);");
  await varias();
  assert.equal(PV.pendentes, 0);
  await B.atualizar();
  assert.equal(PV.itens.get("a").titulo, "do banco");
  assert.equal(PV.itens.get("a").quando, futuro);
  r("a = PV.itens.get('a'); a.nota = 'x'; B.item(a);");
  assert.equal(PV.itens.get("a").marcas, undefined);  // a data recusada nao volta escondida
});

test("o que subiu enquanto o banco era lido continua na tela (leitura antiga nao apaga)", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { titulo: "antigo" }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  let soltar;
  const trava = new Promise(ok => { soltar = ok; });
  const original = sb.from;
  let lendo = true;
  sb.from = nome => {
    const q = original.call(sb, nome);
    if (nome !== "itens" || !lendo) return q;
    lendo = false;
    const foto = [...sb.tabelas.itens.values()].map(l => JSON.parse(JSON.stringify(l)));  // o banco ja respondeu isto...
    return { select() { return this; }, in() { return this; }, limit: () => trava.then(() => ({ data: foto, error: null })) };  // ...mas so chega depois
  };
  const leitura = B.atualizar();
  r("var a = PV.itens.get('a'); a.titulo = 'novo'; B.item(a); B.item(novoItem({ id: 'n', titulo: 'criado agora' }));");
  B.resposta({ item: "a", quando: passou, resposta: "visto" });
  B.tipo("meu", { nome: "Meu" });
  sb.tabelas.respostas.clear();  // a leitura antiga ainda nao tinha a resposta nem o tipo
  await varias(10);
  sb.tabelas.respostas.clear();
  sb.tabelas.tipos_aviso.clear();
  assert.equal(PV.pendentes, 0);
  soltar();
  await leitura;
  assert.equal(PV.itens.get("a").titulo, "novo");
  assert.equal(PV.itens.has("n"), true);
  assert.equal(PV.respostas.has("a@" + passou), true);
  assert.equal(PV.tipos.has("meu"), true);
});

test("tarefa jogada no lixo enquanto o banco era lido nao volta", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a"));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  let soltar;
  const trava = new Promise(ok => { soltar = ok; });
  const original = sb.from;
  let lendo = true;
  sb.from = nome => {
    const q = original.call(sb, nome);
    if (nome !== "itens" || !lendo) return q;
    lendo = false;
    const foto = [...sb.tabelas.itens.values()].map(l => JSON.parse(JSON.stringify(l)));
    return { select() { return this; }, in() { return this; }, limit: () => trava.then(() => ({ data: foto, error: null })) };
  };
  const leitura = B.atualizar();
  r("var a = PV.itens.get('a'); a.lista = 'lixo'; B.item(a);");
  await varias(10);
  soltar();
  await leitura;
  assert.equal(PV.itens.has("a"), false);
});

test("resposta do aparelho lida antes de abrir a conta nao apaga o que estava guardado, e vale depois", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  sb.tabelas.itens.set("a", linhaItem("a", { quando: passou }));
  const um = carregar(sb, guarda);
  await um.B.ligar(() => {});
  sb.estado.foraDoAr = true;
  const dois = carregar(sb, guarda);
  dois.B.respostasDoAparelho([linhaResposta("a", passou, { resposta: "feito", aplicar: true, em: 8000 })]);
  assert.equal(JSON.parse(guarda.getItem("pv:cache")).itens.length, 1);
  await dois.B.ligar(() => {});
  assert.equal(dois.PV.itens.get("a").feitoEm, 8000);
});

test("qualquer resposta registrada pela pagina cala o aviso neste celular na hora", async () => {
  const sb = supabaseFalso();
  for (const id of ["a", "b"]) sb.tabelas.itens.set(id, linhaItem(id, { quando: passou }));
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  r("var __calou = []; pararNoAparelho = k => __calou.push(k);");
  r("var a = PV.itens.get('a'); a.feitoEm = agora(); B.item(a);");  // Concluir comum, pela ficha
  B.resposta({ item: "b", quando: passou, resposta: "visto" });
  assert.deepEqual(JSON.parse(JSON.stringify(r("__calou"))), ["a@" + passou, "b@" + passou]);
});

test("guarda quando leu o banco pela ultima vez; erro nao apaga nem renova", async () => {
  const sb = supabaseFalso();
  const { B, PV } = carregar(sb);
  assert.equal(PV.leuEm, 0);
  await B.ligar(() => {});
  const lido = PV.leuEm;
  assert.ok(lido > 0);
  sb.estado.foraDoAr = true;
  await B.atualizar();
  assert.equal(PV.leuEm, lido);
  await B.sair();
  assert.equal(PV.leuEm, 0);
});

/* ---------- planos dentro de planos: passos, itens guardados e planos ---------- */
const linhaPlano = (id, campos = {}) => {
  const dados = Object.assign({ id, destino: "d " + id, estado: "em_voo", escalas: [], mudado: 1000 }, campos);
  return { id, dono: "u1", dados, mudado: new Date(dados.mudado).toISOString() };
};
/* segura a proxima leitura da tabela (ja com a foto de agora) ate `soltar` */
function segurarLeitura(sb, tabela) {
  let soltar, vale = true;
  const trava = new Promise(ok => { soltar = ok; }), original = sb.from;
  sb.from = nome => {
    const q = original.call(sb, nome);
    if (nome !== tabela || !vale) return q;
    vale = false;
    const foto = [...sb.tabelas[tabela].values()].map(l => JSON.parse(JSON.stringify(l)));
    return { select() { return this; }, in() { return this; }, is() { return this; }, order() { return this; }, limit: () => trava.then(() => ({ data: foto, error: null })) };
  };
  return soltar;
}

test("a leitura traz passos, itens guardados e concluidas do plano; nao traz outras concluidas nem o lixo", async () => {
  const sb = supabaseFalso();
  for (const [id, campos] of [["ativo", {}], ["passo", { lista: "passo", plano: "p" }], ["orig", { lista: "origem", plano: "p" }], ["feitaDoPlano", { lista: "feito", feitoEm: 1, plano: "p" }],
    ["feita", { lista: "feito", feitoEm: 1, plano: null }], ["lixo", { lista: "lixo", plano: "p" }]]) sb.tabelas.itens.set(id, linhaItem(id, campos));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.deepEqual([...PV.itens.keys()].sort(), ["ativo", "feitaDoPlano", "orig", "passo"]);
  assert.equal(B.dadosFrescos(), true);
});

test("mil passos nao tiram a prova de frescor; mil ativos tiram; se a leitura extra falhar, nada muda", async () => {
  const sb = supabaseFalso();
  for (let k = 0; k < 1000; k++) sb.tabelas.itens.set("s" + k, linhaItem("s" + k, { lista: "passo", plano: "p" }));
  sb.tabelas.itens.set("a", linhaItem("a"));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.equal(B.dadosFrescos(), true);
  const original = sb.from;
  let vez = 0;
  sb.from = nome => (nome === "itens" && ++vez === 2
    ? { select() { return this; }, in() { return this; }, order() { return this; }, limit: async () => ({ data: null, error: { message: "sem rede" } }) }
    : original.call(sb, nome));
  assert.equal(await B.atualizar(), false);
  assert.equal(PV.itens.size, 1001);
  assert.equal(PV.frescoEm, 0);
  sb.from = original;
  for (let k = 0; k < 1000; k++) sb.tabelas.itens.set("n" + k, linhaItem("n" + k));
  await B.atualizar();
  assert.equal(B.dadosFrescos(), false);
});

test("com muitos planos e passos, a leitura traz todos os planos (ate 1000) e os passos mais novos", async () => {
  const sb = supabaseFalso();
  for (let k = 0; k < 400; k++) sb.tabelas.planos.set("p" + k, linhaPlano("p" + k));
  for (let k = 0; k < 1005; k++) sb.tabelas.itens.set("s" + k, linhaItem("s" + k, { lista: "passo", plano: "p1", mudado: 1000 + k * 1000 }));
  for (let k = 0; k < 1005; k++) sb.tabelas.itens.set("f" + k, linhaItem("f" + k, { lista: "feito", feitoEm: 1, plano: "p1", mudado: 1000 + k * 1000 }));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.equal(PV.planos.size, 400);
  assert.deepEqual(["s1004", "f1004", "s5", "f5", "s4", "f4"].map(id => PV.itens.has(id)), [true, true, true, true, false, false]);
});

test("passo, item guardado e concluida do plano ficam na tela, no cache e sem internet", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  for (const id of ["a", "b", "c", "d"]) sb.tabelas.itens.set(id, linhaItem(id, { lista: "proximas", plano: "p" }));
  const um = carregar(sb, guarda);
  await um.B.ligar(() => {});
  um.r(`for (const [id, lista] of [["a", "passo"], ["b", "origem"], ["c", "feito"]]) { const x = PV.itens.get(id); x.lista = lista; if (lista === "feito") x.feitoEm = 5; B.item(x); }
    var d = PV.itens.get("d"); d.lista = "feito"; d.feitoEm = 5; d.plano = null; B.item(d);`);
  await varias(10);
  assert.deepEqual([...um.PV.itens.keys()].sort(), ["a", "b", "c"]);
  assert.equal(sb.tabelas.itens.get("a").lista, "passo");
  sb.estado.foraDoAr = true;
  const dois = carregar(sb, guarda);
  await dois.B.ligar(() => {});
  assert.deepEqual([...dois.PV.itens.keys()].sort(), ["a", "b", "c"]);
});

test("ao vivo: tarefa de outro aparelho que vira passo continua na memoria; a que vai para o lixo sai", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a"));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  sb.aoVivo("itens", linhaItem("a", { lista: "passo", plano: "p", mudado: 2000 }));
  assert.equal(PV.itens.get("a").lista, "passo");
  sb.aoVivo("itens", linhaItem("a", { lista: "lixo", plano: "p", mudado: 3000 }));
  assert.equal(PV.itens.has("a"), false);
});

test("passo apagado enquanto subia nao volta para a tela", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a", { lista: "passo", plano: "p" }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  let vez = 0;
  sb.estado.aoSubir = nome => { if (nome === "itens" && !vez++) r("PV.itens.delete('a')"); };
  r("var a = PV.itens.get('a'); a.titulo = 'novo'; B.item(a);");
  await varias(10);
  assert.equal(PV.itens.has("a"), false);
});

test("dois aparelhos: mudar passos diferentes, um deles sem internet, nao apaga nada", async () => {
  const sb = supabaseFalso();
  for (const id of ["s1", "s2"]) sb.tabelas.itens.set(id, linhaItem(id, { lista: "passo", plano: "p" }));
  const a = carregar(sb), b = carregar(sb);
  await a.B.ligar(() => {});
  await b.B.ligar(() => {});
  sb.estado.foraDoAr = true;
  a.r("var x = PV.itens.get('s1'); x.titulo = 'mudei no celular'; B.item(x);");
  await varias(5);
  sb.estado.foraDoAr = false;
  b.r("var x = PV.itens.get('s2'); x.titulo = 'mudei no PC'; B.item(x);");
  await varias(5);
  await a.B.voltouRede();
  await b.B.voltouRede();
  for (const { PV } of [a, b]) assert.deepEqual(["s1", "s2"].map(id => PV.itens.get(id).titulo), ["mudei no celular", "mudei no PC"]);
});

test("recarga: plano editado, apagado ou recebido durante a leitura nao e desfeito pela foto antiga", async () => {
  const sb = supabaseFalso();
  for (const id of ["editado", "apagado", "outro", "ganhou"]) sb.tabelas.planos.set(id, linhaPlano(id));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  const soltar = segurarLeitura(sb, "planos");
  const leitura = B.atualizar();
  r("var p = PV.planos.get('editado'); p.destino = 'novo'; B.plano(p); B.apagarPlano('apagado'); B.plano(novoPlano({ id: 'criado', destino: 'c' }));");
  sb.aoVivo("planos", linhaPlano("outro", { destino: "de outro aparelho", mudado: 5000 }));
  sb.aoVivo("planos", { id: "ganhou" }, "DELETE");
  await varias(20);
  soltar();
  await leitura;
  assert.deepEqual([...PV.planos.keys()].sort(), ["criado", "editado", "outro"]);
  assert.deepEqual([PV.planos.get("editado").destino, PV.planos.get("outro").destino], ["novo", "de outro aparelho"]);
});

test("recarga: se o banco tem uma versao mais nova do plano que mudei, vale a mais nova", async () => {
  const sb = supabaseFalso();
  sb.tabelas.planos.set("p", linhaPlano("p"));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  sb.tabelas.planos.set("p", linhaPlano("p", { destino: "mais novo", mudado: 9000 }));
  const soltar = segurarLeitura(sb, "planos");
  const leitura = B.atualizar();
  sb.aoVivo("planos", linhaPlano("p", { destino: "do meio", mudado: 5000 }));
  soltar();
  await leitura;
  assert.equal(PV.planos.get("p").destino, "mais novo");
});

test("rascunho recusado em silencio: a pagina mostra o plano que esta no banco", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  sb.tabelas.planos.set("p", linhaPlano("p", { estado: "rascunho" }));
  const { B, PV, r } = carregar(sb, guarda);
  await B.ligar(() => {});
  // outro aparelho decolou; o banco recusa o rascunho sem dar erro
  const noBanco = linhaPlano("p", { estado: "em_voo", destino: "decolou", mudado: 2000 });
  const original = sb.from;
  sb.from = nome => {
    const q = original.call(sb, nome);
    if (nome === "planos") q.upsert = () => { sb.tabelas.planos.set("p", JSON.parse(JSON.stringify(noBanco))); return Promise.resolve({ data: null, error: null }); };
    return q;
  };
  r("var p = PV.planos.get('p'); p.destino = 'meu rascunho'; B.plano(p);");
  await varias(10);
  assert.deepEqual([PV.planos.get("p").estado, PV.planos.get("p").destino], ["em_voo", "decolou"]);
  assert.equal(JSON.parse(guarda.getItem("pv:cache")).planos[0].estado, "em_voo");
  assert.doesNotThrow(() => r("PV.planos.get('p').destino = 'da para mexer'"));
});

test("rascunho que mudou de novo durante o envio espera a vez dele", async () => {
  const sb = supabaseFalso();
  sb.tabelas.planos.set("p", linhaPlano("p", { estado: "rascunho" }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  let vez = 0;
  sb.estado.aoSubir = nome => { if (nome === "planos" && !vez++) r("var m = copia(PV.planos.get('p')); m.destino = 'segundo'; B.plano(m);"); };
  r("var p = PV.planos.get('p'); p.destino = 'primeiro'; B.plano(p);");
  await varias(15);
  assert.equal(PV.planos.get("p").destino, "segundo");
  assert.equal(sb.tabelas.planos.get("p").dados.destino, "segundo");
});

test("criarItem so cria: se ja existe no banco, nada muda la e a pagina mostra o que esta la", async () => {
  const sb = supabaseFalso();
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  r("B.criarItem(novoItem({ id: 'acao-1', titulo: 'nova', lista: 'proximas' }))");
  await varias(10);
  assert.equal(sb.tabelas.itens.get("acao-1").dados.titulo, "nova");
  sb.tabelas.itens.set("acao-2", linhaItem("acao-2", { titulo: "editada", lista: "proximas", feitoEm: 7, mudado: 2000 }));
  r("B.criarItem(novoItem({ id: 'acao-2', titulo: 'outra vez', lista: 'proximas' }))");
  await varias(10);
  assert.deepEqual([sb.tabelas.itens.get("acao-2").dados.titulo, sb.tabelas.itens.get("acao-2").dados.feitoEm], ["editada", 7]);
  assert.deepEqual([PV.itens.get("acao-2").titulo, PV.itens.get("acao-2").feitoEm], ["editada", 7]);
  const antes = sb.estado.chamadas.length;
  r("B.criarItem(novoItem({ id: 'acao-1', titulo: 'de novo', lista: 'proximas' }))");
  await varias(5);
  assert.equal(sb.estado.chamadas.length, antes, "se ja esta aqui, nem tenta");
  assert.equal(PV.itens.get("acao-1").titulo, "nova");
});

test("modo local: guarda passo e item de origem, e criarItem nao troca o que existe", () => {
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, localStorage: guardaFalsa() });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "recorrencia.js", "antecipados.js", "anotacoes.js", "nativo.js", "lugar.js", "nuvem.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const r = codigo => vm.runInContext(codigo, ctx);
  r(`var L = criarBancoLocal(); L.item(novoItem({ id: "s", lista: "passo", plano: "p" })); L.item(novoItem({ id: "o", lista: "origem", plano: "p" }));
    L.criarItem(novoItem({ id: "s", titulo: "outro" })); L.criarItem(novoItem({ id: "n", titulo: "novo" }));`);
  assert.deepEqual([r("PV.itens.get('s').lista"), r("PV.itens.get('o').lista"), r("PV.itens.get('n').titulo")], ["passo", "origem", "novo"]);
});

test("virar passo ou item guardado com o aviso tocando registra o fim do lembrete", async () => {
  for (const lista of ["passo", "origem"]) {
    const sb = supabaseFalso();
    sb.tabelas.itens.set("a", linhaItem("a", { lista: "proximas", quando: passou }));
    const { B, PV, r } = carregar(sb);
    await B.ligar(() => {});
    r(`var a = PV.itens.get('a'); a.lista = '${lista}'; a.plano = 'p'; B.item(a);`);
    await varias(10);
    assert.equal(PV.respostas.get("a@" + passou).resposta, "encerrado");
  }
});

/* ---------- o recado de cada gravacao (lugar.js): origem, aparelho e lugar vao como cabecalhos ---------- */
const cabecalhosDe = (sb, tabela, id) => sb.estado.cabecalhos.filter(c => c[0] === tabela && c[1] === id).map(c => [c[2], c[3]]);

test("o recado vai guardado na fila: a gravacao feita sem rede sobe com o lugar e o aparelho daquela hora", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  const { B, r } = carregar(sb, guarda);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("Lugar.pos = { lat: -23.550521, lon: -46.633308, precisao: 25.4, em: agora() };");  // lugar A
  r("B.item(novoItem({ id: 'x', titulo: 'sem rede' }));");
  await varias();
  const naFila = JSON.parse(guarda.getItem("pv:fila:u1")).find(o => o.id === "x");
  assert.deepEqual(naFila.rec, { origem: "site", aparelho: r("idDoAparelho()"), lugar: "-23.55052,-46.63331,25" });
  r("Lugar.pos = { lat: -22.906847, lon: -43.172897, precisao: 8, em: agora() };");    // lugar B: a pessoa andou
  sb.estado.cabecalhos.length = 0;
  sb.estado.foraDoAr = false;
  await B.voltouRede();
  assert.equal(sb.tabelas.itens.get("x").dados.titulo, "sem rede");
  assert.deepEqual(cabecalhosDe(sb, "itens", "x"), [["x-pv-origem", "site"], ["x-pv-aparelho", r("idDoAparelho()")], ["x-pv-lugar", "-23.55052,-46.63331,25"]]);
});

test("mudanca antiga da fila sobe sem lugar", async () => {
  const velha = { tabela: "itens", id: "velho", dados: { id: "velho", titulo: "de antes", lista: "entrada", mudado: 1000, feitoEm: null, fotos: [] }, uid: "q1" };
  const sb = supabaseFalso(), guarda = guardaFalsa({ "pv:fila:u1": JSON.stringify([velha]) });
  const { B, r, PV } = carregar(sb, guarda);
  r("Lugar.pos = { lat: 1, lon: 2, precisao: 3, em: agora() };");  // o lugar de agora nao e o daquela mudanca
  await B.ligar(() => {});
  await varias();
  assert.equal(sb.tabelas.itens.get("velho").dados.titulo, "de antes");
  assert.equal(PV.pendentes, 0);
  assert.deepEqual(cabecalhosDe(sb, "itens", "velho"), [["x-pv-origem", "site"], ["x-pv-aparelho", r("idDoAparelho()")]]);
});

test("apagar, cfg, resposta, plano e tipo tambem levam o recado", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a"));
  sb.tabelas.planos.set("p0", linhaPlano("p0"));
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  B.apagarItem("a");
  B.cfg({ x: 1 });
  B.resposta({ item: "a", quando: passou, resposta: "visto" });
  r("B.plano(novoPlano({ id: 'p1', destino: 'd' })); B.criarItem(novoItem({ id: 'novo', titulo: 'n' }));");
  B.apagarPlano("p0");
  B.tipo("meu", { nome: "Meu" });
  await varias(15);
  const resposta = [...sb.tabelas.respostas.keys()][0];
  for (const [tabela, id] of [["itens", "a"], ["config", "u1"], ["respostas", resposta], ["planos", "p1"], ["itens", "novo"], ["planos", "p0"], ["tipos_aviso", "meu"]]) {
    assert.deepEqual(cabecalhosDe(sb, tabela, id).filter(c => c[0] === "x-pv-origem"), [["x-pv-origem", "site"]], tabela + ":" + id);
  }
  assert.equal(sb.tabelas.itens.has("a"), false);
  assert.equal(sb.tabelas.planos.has("p0"), false);
});

test("virar anotacao tira o lembrete de vez, mesmo contra a versao do banco", async () => {
  const sb = supabaseFalso();
  const quando = "2030-01-01T10:00";
  const noBanco = { id: "x", titulo: "lembrar", lista: "proximas", quando, mudado: 1000, feitoEm: null, fotos: [], marcas: { quando: 1000 } };
  sb.tabelas.itens.set("x", linhaItem("x", noBanco));
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  r(`paraAnotacao(PV.itens.get("x")); B.item(PV.itens.get("x"));`);
  await varias(10);
  const fila = JSON.parse(JSON.stringify(sb.tabelas.itens.get("x").dados));
  assert.equal(fila.quando, null);
  assert.equal(fila.lista, "referencia");
  assert.ok(fila.marcas.quando > 1000, "marcas.quando avancou");
  const junto = r(`juntarItem(${JSON.stringify(noBanco)}, ${JSON.stringify(fila)})`);
  assert.equal(junto.quando, null);
});

/* ---------- o registro (historico): so leitura, da mais nova para a mais velha, pelo id ---------- */
const linhaLog = (id, alvo, mais = {}) => Object.assign({ id, dono: "u1", tabela: "itens", alvo, acao: "mudou", em: new Date(1.7e12 + id * 1000).toISOString(),
  feito_em: null, aparelho: "aaaa", titulo: "t " + alvo, campos: { titulo: ["a", "b"] }, origem: "site", agente: "Mozilla/5.0", via: null, lugar: null }, mais);
const ids = linhas => Array.from(linhas, l => l.id);

test("historico le do mais novo para o mais velho, filtra por item e pagina pelo id", async () => {
  const sb = supabaseFalso();
  for (const l of [linhaLog(3, "a"), linhaLog(1, "a", { acao: "criou" }), linhaLog(5, "a", { tabela: "planos" }), linhaLog(4, "a"), linhaLog(2, "b")]) sb.tabelas.historico.set(l.id, l);
  const { B } = carregar(sb);
  await B.ligar(() => {});
  assert.deepEqual(ids(await B.historico({})), [5, 4, 3, 2, 1]);
  const doA = await B.historico({ tabela: "itens", alvo: "a" });
  assert.deepEqual(ids(doA), [4, 3, 1]);
  assert.doesNotThrow(() => { doA[0].campos.titulo[0] = "mexido"; }, "passa por copia(): nada chega congelado");
  assert.deepEqual(ids(await B.historico({ tabela: "itens", alvo: "a", antesDe: 4 })), [3, 1]);
  assert.deepEqual(ids(await B.historico({ tabela: "itens", alvo: "a", antesDe: 4, limite: 1 })), [3]);
  assert.deepEqual(ids(await B.historico({ antesDe: 3, limite: 100 })), [2, 1]);
  const cem = await B.historico({ antesDe: 1 });
  assert.equal(cem.length, 0);
});

test("sem rede, historico devolve null", async () => {
  const sb = supabaseFalso();
  sb.tabelas.historico.set(1, linhaLog(1, "a"));
  const { B } = carregar(sb);
  assert.equal(await B.historico({}), null, "antes de entrar (sem dono)");
  assert.equal(await B.primeiraVezDoAparelho("aaaa"), null, "antes de entrar (sem dono)");
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  assert.equal(await B.historico({ tabela: "itens", alvo: "a" }), null);
  assert.equal(await B.primeiraVezDoAparelho("aaaa"), null);
  sb.estado.foraDoAr = false;
  assert.equal(await B.primeiraVezDoAparelho("aaaa"), 1, "o erro nao fica guardado: tenta de novo");
  const de = sb.from;
  sb.from = () => { throw new Error("quebrou"); };
  assert.equal(await B.historico({}), null, "erro jogado tambem vira null");
  sb.from = de;
});

test("a primeira vez de cada aparelho e lida uma vez so", async () => {
  const sb = supabaseFalso();
  for (const l of [linhaLog(7, "a"), linhaLog(3, "a"), linhaLog(5, "b", { aparelho: "bbbb" }), linhaLog(9, "b", { aparelho: "bbbb" })]) sb.tabelas.historico.set(l.id, l);
  const { B } = carregar(sb);
  await B.ligar(() => {});
  const de = sb.from;
  let leituras = 0;
  sb.from = nome => { if (nome === "historico") leituras++; return de(nome); };
  const [a1, a2] = await Promise.all([B.primeiraVezDoAparelho("aaaa"), B.primeiraVezDoAparelho("aaaa")]);
  assert.deepEqual([a1, a2, await B.primeiraVezDoAparelho("aaaa")], [3, 3, 3]);
  assert.equal(await B.primeiraVezDoAparelho("bbbb"), 5);
  assert.equal(await B.primeiraVezDoAparelho("bbbb"), 5);
  assert.equal(leituras, 2, "uma leitura por aparelho");
});

test("banco local: historico devolve null", async () => {
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, localStorage: guardaFalsa() });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "recorrencia.js", "antecipados.js", "anotacoes.js", "nativo.js", "lugar.js", "nuvem.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const L = vm.runInContext("criarBancoLocal()", ctx);
  await L.ligar(() => {});
  assert.equal(await L.historico({ tabela: "itens", alvo: "x", limite: 50 }), null);
  assert.equal(await L.primeiraVezDoAparelho("aaaa"), null);
});

/* ---------- processos (11/12/2026): uma tabela como a dos planos; vale a gravacao mais nova ---------- */
const linhaProcesso = (id, campos = {}) => {
  const dados = Object.assign({ id, titulo: "t " + id, mudado: 1000 }, campos);
  return { id, dono: "u1", dados, mudado: new Date(dados.mudado).toISOString() };
};

test("processo: grava na tabela processos com dados e mudado, aparece na tela e fica no cache", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  const { B, PV, r } = carregar(sb, guarda);
  await B.ligar(() => {});
  r("B.processo({ id: 'pr1', titulo: 'Renovar o passaporte', mudado: 1000 });");
  await varias();
  const linha = sb.tabelas.processos.get("pr1");
  assert.deepEqual([linha.id, linha.dono, linha.dados.titulo], ["pr1", "u1", "Renovar o passaporte"]);
  assert.ok(linha.dados.mudado > 1000, "mudado sempre aumenta");
  assert.equal(linha.mudado, new Date(linha.dados.mudado).toISOString());
  assert.deepEqual(cabecalhosDe(sb, "processos", "pr1").filter(c => c[0] === "x-pv-origem"), [["x-pv-origem", "site"]]);
  assert.equal(PV.processos.get("pr1").titulo, "Renovar o passaporte");
  assert.equal(JSON.parse(guarda.getItem("pv:cache")).processos[0].titulo, "Renovar o passaporte");
  // relogio adiantado em outro aparelho: a mudanca daqui ainda passa a frente (o banco recusaria a mais velha)
  sb.aoVivo("processos", linhaProcesso("pr2", { mudado: 9e12 }), "INSERT");
  r("var m = copia(PV.processos.get('pr2')); m.mudado = 1; B.processo(m);");
  assert.ok(PV.processos.get("pr2").mudado > 9e12);
  await varias();
  sb.estado.foraDoAr = true;
  const dois = carregar(sb, guarda);  // app reaberto sem internet
  await dois.B.ligar(() => {});
  assert.deepEqual([dois.PV.pronto, dois.PV.processos.get("pr1").titulo], [true, "Renovar o passaporte"]);
});

test("processo: a leitura do banco traz os processos, mais novos primeiro, ate 1000", async () => {
  const sb = supabaseFalso();
  sb.tabelas.processos.set("a", linhaProcesso("a", { titulo: "A" }));
  sb.tabelas.processos.set("b", linhaProcesso("b", { titulo: "B", mudado: 2000 }));
  const pedidos = [], original = sb.from;
  sb.from = nome => {
    const q = original.call(sb, nome);
    if (nome === "processos") for (const m of ["select", "order", "limit"]) { const f = q[m]; q[m] = (...a) => { pedidos.push([m, ...a]); return f.apply(q, a); }; }
    return q;
  };
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  assert.deepEqual(JSON.parse(JSON.stringify(pedidos)), [["select", "id,dados"], ["order", "mudado", { ascending: false }], ["limit", 1000]]);
  assert.deepEqual([...PV.processos.keys()], ["b", "a"]);
  assert.doesNotThrow(() => r("PV.processos.get('a').titulo = 'da para mexer'"));
  sb.tabelas.processos.delete("a");
  await B.atualizar();
  assert.deepEqual([...PV.processos.keys()], ["b"]);
});

test("processo: editado, apagado ou recebido durante a leitura nao e desfeito pela foto antiga", async () => {
  const sb = supabaseFalso();
  for (const id of ["editado", "apagado", "outro", "ganhou"]) sb.tabelas.processos.set(id, linhaProcesso(id));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  const soltar = segurarLeitura(sb, "processos");
  const leitura = B.atualizar();
  r("var p = PV.processos.get('editado'); p.titulo = 'novo'; B.processo(p); B.apagarProcesso('apagado'); B.processo({ id: 'criado', titulo: 'c' });");
  sb.aoVivo("processos", linhaProcesso("outro", { titulo: "de outro aparelho", mudado: 5000 }));
  sb.aoVivo("processos", { id: "ganhou" }, "DELETE");
  await varias(20);
  soltar();
  await leitura;
  assert.deepEqual([...PV.processos.keys()].sort(), ["criado", "editado", "outro"]);
  assert.deepEqual([PV.processos.get("editado").titulo, PV.processos.get("outro").titulo], ["novo", "de outro aparelho"]);
});

test("processo ao vivo: entra, o mais novo vence, a exclusao chega e o que esta na fila daqui vale", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  sb.tabelas.processos.set("a", linhaProcesso("a", { titulo: "original", mudado: 5000 }));
  const { B, PV, r } = carregar(sb, guarda);
  await B.ligar(() => {});
  assert.ok(sb.estado.ouvintes.some(o => o.tabela === "processos"), "escuta a tabela processos");
  sb.aoVivo("processos", linhaProcesso("n", { titulo: "novo do celular", mudado: 6000 }), "INSERT");
  assert.equal(PV.processos.get("n").titulo, "novo do celular");
  assert.equal(JSON.parse(guarda.getItem("pv:cache")).processos.find(p => p.id === "n").titulo, "novo do celular");
  sb.aoVivo("processos", linhaProcesso("a", { titulo: "do PC", mudado: 7000 }));
  assert.equal(PV.processos.get("a").titulo, "do PC");
  sb.aoVivo("processos", linhaProcesso("a", { titulo: "atrasada", mudado: 4000 }));
  assert.equal(PV.processos.get("a").titulo, "do PC");
  sb.aoVivo("processos", { id: "n" }, "DELETE");
  assert.equal(PV.processos.has("n"), false);
  // sem internet: o eco do banco e a exclusao de outro aparelho nao desfazem a mudanca que esta na fila
  sb.estado.foraDoAr = true;
  r("var a = PV.processos.get('a'); a.titulo = 'meu, offline'; B.processo(a);");
  await varias();
  sb.aoVivo("processos", linhaProcesso("a", { titulo: "eco do servidor", mudado: 9e12 }));
  sb.aoVivo("processos", { id: "a" }, "DELETE");
  assert.equal(PV.processos.get("a").titulo, "meu, offline");
});

test("processo na fila (editado ou apagado sem internet) vale por cima da leitura e sobe quando a rede volta", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  sb.tabelas.processos.set("a", linhaProcesso("a"));
  sb.tabelas.processos.set("b", linhaProcesso("b", { titulo: "do banco" }));
  const { B, PV, r } = carregar(sb, guarda);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  B.apagarProcesso("a");
  r("var b = PV.processos.get('b'); b.titulo = 'meu, offline'; B.processo(b);");
  await varias();
  assert.deepEqual(JSON.parse(guarda.getItem("pv:fila:u1")).map(o => [o.tabela, o.id, !!o.apagar]), [["processos", "a", true], ["processos", "b", false]]);
  sb.estado.foraDoAr = false;
  await B.atualizar();  // le o banco (que ainda tem os dois) sem mandar a fila
  assert.deepEqual([PV.processos.has("a"), PV.processos.get("b").titulo], [false, "meu, offline"]);
  await B.voltouRede();
  assert.deepEqual([sb.tabelas.processos.has("a"), sb.tabelas.processos.get("b").dados.titulo, PV.pendentes], [false, "meu, offline", 0]);
});

test("processo: sair da conta limpa; cache de antes dos processos abre do mesmo jeito", async () => {
  const sb = supabaseFalso();
  sb.tabelas.processos.set("a", linhaProcesso("a"));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.equal(PV.processos.size, 1);
  await B.sair();
  assert.equal(PV.processos.size, 0);
  const guarda = guardaFalsa({ "pv:cache": JSON.stringify({ dono: "u1", itens: [], planos: [], cfg: {}, tipos: [], respostas: [] }) });
  sb.estado.foraDoAr = true;
  const velho = carregar(sb, guarda);
  await velho.B.ligar(() => {});
  assert.deepEqual([velho.PV.pronto, velho.PV.processos.size], [true, 0]);
});

test("modo local: processo grava, volta ao abrir e se apaga", async () => {
  const guarda = guardaFalsa();
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, localStorage: guarda });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "recorrencia.js", "antecipados.js", "anotacoes.js", "nativo.js", "lugar.js", "nuvem.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const r = codigo => vm.runInContext(codigo, ctx);
  r(`var L = criarBancoLocal(); L.processo({ id: "pr1", titulo: "Passaporte" });`);
  assert.equal(JSON.parse(guarda.getItem("plano-de-voo:v1")).processos[0].titulo, "Passaporte");
  r("PV.processos = new Map();");
  await r("criarBancoLocal().ligar(() => {})");
  // so um processo guardado ja e dado da pessoa: nao volta aos exemplos
  assert.deepEqual([r("PV.processos.get('pr1').titulo"), r("PV.itens.size")], ["Passaporte", 0]);
  r(`L.apagarProcesso("pr1")`);
  assert.deepEqual([r("PV.processos.size"), JSON.parse(guarda.getItem("plano-de-voo:v1")).processos.length], [0, 0]);
});

/* Arquivo sem tipo (o navegador nao reconheceu): sobe como application/octet-stream com a extensao dele, limpa; antes ele
   virava image/png e o caminho terminava em .png (um PDF que abria como imagem quebrada). A imagem com tipo, como sempre. */
test("upload: sem tipo, application/octet-stream e a extensao do proprio arquivo (limpa, senao bin); com tipo, como sempre", async () => {
  const sb = supabaseFalso(), subiu = [];
  sb.storage = { from: () => ({ upload: async (caminho, blob, opcoes) => { subiu.push([caminho, opcoes.contentType]); return { data: {}, error: null }; } }) };
  const { B } = carregar(sb);
  await B.ligar(() => {});
  for (const arq of [{ type: "", name: "Contrato Final.PDF" }, { type: "", name: "backup.tar.gz" }, { type: "", name: "sem-extensao" }, { type: "", name: "x.<i>m+g" },
    { type: "", name: "x.$$$" }, { type: "" }, { type: "image/jpeg", name: "foto.heic" }, { type: "image/png" }, { type: "application/pdf", name: "a.pdf" }]) await B.fotos.upload(arq);
  assert.deepEqual(subiu.map(([c, t]) => [/^u1\/[a-z0-9]+(\..*)$/.exec(c)[1], t]), [
    [".pdf", "application/octet-stream"], [".gz", "application/octet-stream"], [".bin", "application/octet-stream"], [".img", "application/octet-stream"],
    [".bin", "application/octet-stream"], [".bin", "application/octet-stream"], [".jpg", "image/jpeg"], [".png", "image/png"], [".pdf", "application/pdf"]]);
});

/* A tabela processos ainda nao existe no banco (ou a leitura dela falhou): o resto da leitura vale, os processos ficam
   como estavam, e o app nao diz "Sem conexao". */
test("processos: erro ao ler a tabela nao derruba a leitura; o resto chega e os processos de antes ficam", async t => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a"));
  sb.tabelas.processos.set("p1", linhaProcesso("p1", { titulo: "Antes" }));
  const avisos = t.mock.method(console, "warn", () => {});
  const original = sb.from;
  let falhar = false;
  sb.from = nome => {
    const q = original.call(sb, nome);
    if (nome === "processos" && falhar) q.then = (ok, erro) => Promise.resolve({ data: null, error: { message: 'relation "processos" does not exist' } }).then(ok, erro);
    return q;
  };
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.equal(PV.processos.get("p1").titulo, "Antes");
  falhar = true;
  sb.tabelas.itens.set("b", linhaItem("b"));
  assert.equal(await B.atualizar(), true, "a leitura deu certo");
  assert.deepEqual([[...PV.itens.keys()].sort(), PV.processos.get("p1").titulo, PV.erro, B.dadosFrescos()], [["a", "b"], "Antes", "", true]);
  assert.equal(avisos.mock.callCount(), 1, "o erro fica anotado no console");
  const novo = carregar(sb);  // aberto do zero, sem nada guardado: abre sem processos
  await novo.B.ligar(() => {});
  assert.deepEqual([novo.PV.pronto, novo.PV.processos.size, novo.PV.erro, [...novo.PV.itens.keys()].sort()], [true, 0, "", ["a", "b"]]);
});

/* Sair da conta: nada do dono anterior fica na memoria da pagina (o arquivo de concluidos e lixo, o e-mail, o erro, a
   conta da fila e os enderecos assinados das fotos). */
test("sair da conta limpa tambem o arquivo, o e-mail, o erro, a conta da fila e os enderecos das fotos", async () => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("v", linhaItem("v", { lista: "feito" }));
  let assinou = 0;
  sb.storage = { from: () => ({ createSignedUrl: async c => { assinou++; return { data: { signedUrl: "https://x/" + c }, error: null }; } }) };
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  await B.buscarArquivo();
  await B.fotos.url("u1/a.png");
  Object.assign(PV, { erro: "algum erro", pendentes: 3 });
  assert.deepEqual([PV.arquivo.length, PV.email, assinou], [1, "c@x.com", 1]);
  await B.sair();
  assert.deepEqual([PV.arquivo.length, PV.email, PV.erro, PV.pendentes], [0, "", "", 0]);
  await B.fotos.url("u1/a.png");
  assert.equal(assinou, 2, "o endereco assinado do dono anterior nao e reaproveitado");
});

/* As gravacoes guardadas no aparelho sao do dono (Banco.quem). Sair da conta nao as apaga (seria perder a prova): o sair
   nem toca no IndexedDB. */
test("quem: o dono que esta na conta, null depois de sair; sair nao toca no IndexedDB das gravacoes", async () => {
  const sb = supabaseFalso();
  const { B, ctx } = carregar(sb);
  await B.ligar(() => {});
  assert.equal(B.quem(), "u1");
  let tocou = 0;
  ctx.indexedDB = new Proxy({}, { get() { tocou++; return () => { tocou++; }; } });
  await B.sair();
  assert.deepEqual([B.quem(), tocou], [null, 0]);
});

/* ---------- listas: duas leituras a mais (lista = colecao; feito com colecao), cada uma com limite de 1000 ---------- */
const linhasDeLista = sb => {
  sb.tabelas.itens.set("c1", linhaItem("c1", { lista: "colecao", colecao: "f" }));
  sb.tabelas.itens.set("f1", linhaItem("f1", { lista: "feito", feitoEm: 5, colecao: "umdia", eraItem: true }));
  sb.tabelas.itens.set("f2", linhaItem("f2", { lista: "feito", feitoEm: 5 }));
};
test("as duas leituras novas", async () => {
  const sb = supabaseFalso();
  linhasDeLista(sb);
  const pedidos = [], original = sb.from;
  sb.from = nome => {
    const q = original.call(sb, nome);
    if (nome === "itens") for (const m of ["eq", "limit"]) { const f = q[m]; q[m] = (...a) => { pedidos.push([m, ...a]); return f.apply(q, a); }; }
    return q;
  };
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.deepEqual([...PV.itens.keys()].sort(), ["c1", "f1"]);
  assert.ok(pedidos.some(p => p[0] === "eq" && p[2] === "colecao"));
  assert.equal(pedidos.filter(p => p[0] === "limit" && p[1] === 1000).length, 5, "cinco leituras de itens, todas com limite de 1000");
  assert.equal(PV.erro, "");
  assert.doesNotThrow(() => { PV.itens.get("c1").titulo = "da para mexer"; });
});

test("falha das leituras novas não é falta de internet", async () => {
  const sb = supabaseFalso();
  linhasDeLista(sb);
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.deepEqual([...PV.itens.keys()].sort(), ["c1", "f1"]);
  /* so as duas leituras novas falham (a de lista = colecao e a de feito com colecao); as outras seguem */
  const falha = { select: () => falha, like: () => falha, in: () => falha, eq: () => falha, not: () => falha, order: () => falha, limit: () => falha,
    then: (ok, erro) => Promise.resolve({ data: null, error: { message: "tabela sem rede" } }).then(ok, erro) };
  const original = sb.from;
  sb.from = nome => {
    const q = original.call(sb, nome);
    if (nome !== "itens") return q;
    const eq = q.eq;
    q.eq = (campo, valor) => {
      if (valor === "colecao") return falha;
      const x = eq.call(q, campo, valor), nao = x.not;
      x.not = (c, ...resto) => (String(c).includes("colecao") ? falha : nao.call(x, c, ...resto));
      return x;
    };
    return q;
  };
  const avisos = [], avisoOriginal = console.warn;
  console.warn = (...a) => avisos.push(a);
  let ok;
  try { ok = await B.atualizar(); } finally { console.warn = avisoOriginal; }
  assert.equal(ok, true);
  assert.equal(PV.erro, "");
  assert.ok(PV.frescoEm > 0);
  assert.deepEqual([...PV.itens.keys()].sort(), ["c1", "f1"], "o que estava na tela continua");
  assert.equal(avisos.length, 2, "so avisa no console, uma vez por leitura");
});

test("guardado no aparelho: o cache traz o item de lista e o ticado de volta, sem internet", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  linhasDeLista(sb);
  const um = carregar(sb, guarda);
  await um.B.ligar(() => {});
  sb.estado.foraDoAr = true;
  const dois = carregar(sb, guarda);
  await dois.B.ligar(() => {});
  assert.deepEqual([...dois.PV.itens.keys()].sort(), ["c1", "f1"]);
});

/* ---------- listas compartilhadas: eu = u1; Bia = u2, dona da lista l9 ("Compras"), que ela compartilhou comigo ---------- */
const linhaDe = (dono, id, campos = {}) => Object.assign(linhaItem(id, campos), { dono });
const COLUNAS_DE_FABRICA = [{ id: "ideia", nome: "Ideia" }, { id: "andamento", nome: "Em andamento" }, { id: "feito", nome: "Feito" }];
function compartilhar(sb, campos = {}) {
  const c = Object.assign({ dono: "u2", lista: "l9", convidado: "u1", estado: "aceito", nome_lista: "Compras", ver: "tick", colunas: null,
    mudado: "2026-12-23T10:00:00.000Z" }, campos);
  sb.tabelas.compartilhamentos.set([c.dono, c.lista, c.convidado].join(" "), c);
  return c;
}
/* a Bia, o item x9 da lista dela e o compartilhamento (aceito, se nao disser outro estado) */
function comBia(sb, campos) {
  sb.tabelas.pessoas.set("u2", { id: "u2", nome: "Bia", email: "bia@exemplo.com" });
  sb.tabelas.itens.set("x9", linhaDe("u2", "x9", { lista: "colecao", colecao: "l9", titulo: "Leite" }));
  return compartilhar(sb, campos);
}
/* a minha lista l1, tambem "Compras" */
const minhaLista = (sb, l1 = { nome: "Compras", ordem: 1, ver: "tick", relembrar: false, criada: 1 }) => sb.tabelas.config.set("u1", { dono: "u1", dados: { "lista.l1": l1 } });
/* anota cada select pedido: [tabela, colunas] */
function selecoes(sb) {
  const pedidos = [], original = sb.from;
  sb.from = nome => { const q = original.call(sb, nome), s = q.select; q.select = (...a) => { pedidos.push([nome, ...a]); return s.apply(q, a); }; return q; };
  return pedidos;
}
const ouvintes = (sb, tabela, filtro) => sb.estado.ouvintes.filter(o => o.tabela === tabela && o.filtro === filtro).length;

test("le a lista alheia aceita e guarda o dono do item", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  sb.tabelas.itens.set("x8", linhaDe("u3", "x8", { lista: "colecao", colecao: "l9" }));  // outra pessoa, que nao e a dona da l9
  const pedidos = selecoes(sb);
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  assert.equal(PV.eu, "u1");
  assert.deepEqual([PV.itens.has("x9"), PV.donoDe.get("x9"), PV.itens.has("x8"), PV.donoDe.has("x8")], [true, "u2", false, false]);
  assert.equal(r("listaDoItem(PV.itens.get('x9'))"), "l9");
  assert.equal(PV.pessoas.get("u2").nome, "Bia");
  assert.ok(pedidos.some(p => p[0] === "itens" && p[1] === "id,dono,dados"), "a leitura das listas pede o dono");
  assert.ok(pedidos.some(p => p[0] === "compartilhamentos" && p[1] === "dono,lista,convidado,estado,nome_lista,ver,colunas,mudado"));
  assert.ok(pedidos.some(p => p[0] === "pessoas" && p[1] === "id,nome,email"));
});

test("sem o compartilhamento, item alheio nao aparece", async t => {
  t.mock.method(console, "warn", () => {});
  for (const caso of ["leitura dos compartilhamentos fora do ar", "sem a linha do compartilhamento"]) {
    const sb = supabaseFalso();
    comBia(sb);
    if (caso.startsWith("sem")) sb.tabelas.compartilhamentos.clear();
    else {
      const original = sb.from;
      sb.from = nome => {
        const q = original.call(sb, nome);
        if (nome === "compartilhamentos") q.then = (ok, erro) => Promise.resolve({ data: null, error: { message: "sem rede" } }).then(ok, erro);
        return q;
      };
    }
    const { B, PV, r } = carregar(sb);
    await B.ligar(() => {});
    assert.deepEqual([PV.pronto, PV.erro, PV.itens.has("x9"), PV.donoDe.has("x9")], [true, "", false, false], caso);
    assert.equal(r("listasVisiveis().some(l => l.id === 'l9')"), false, caso);
  }
});

test("item novo na lista alheia sobe com o dono da lista", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  r("B.item(novoItem({ id: 'n1', lista: 'colecao', colecao: 'l9', titulo: 'Pão' }))");
  await esperar();
  const n1 = sb.tabelas.itens.get("n1");
  assert.deepEqual([n1.dono, n1.lista, n1.dados.colecao, PV.donoDe.get("n1"), PV.pendentes], ["u2", "colecao", "l9", "u2", 0]);
});

test("item meu sobe comigo", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  minhaLista(sb);
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  r("B.item(novoItem({ id: 'm1', lista: 'colecao', colecao: 'l1', titulo: 'Arroz' }))");
  await esperar();
  assert.deepEqual([sb.tabelas.itens.get("m1").dono, PV.donoDe.has("m1")], ["u1", false]);
});

test("desfazer item novo na lista alheia vai para o lixo do dono", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  r("B.item(novoItem({ id: 'n1', lista: 'colecao', colecao: 'l9', titulo: 'Pão' }))");
  await esperar();
  sb.estado.chamadas.length = 0;
  r("B.apagarItem('n1')");
  await esperar();
  const n1 = sb.tabelas.itens.get("n1");
  assert.deepEqual([n1.dono, n1.lista, n1.dados.lista, n1.dados.eraItem, n1.dados.colecao], ["u2", "lixo", "lixo", true, "l9"]);
  assert.deepEqual(sb.estado.chamadas.filter(c => c[0] === "delete"), [], "nada de apagar de vez: o banco apagaria zero linhas");
  assert.deepEqual([PV.itens.has("n1"), PV.pendentes], [false, 0]);
});

test("nao tira da lista um item alheio", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  minhaLista(sb);
  const { B, r, guarda } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("B.item(novoItem({ id: 'm1', titulo: 'na fila' }))");  // a fila nao esta vazia
  const foto = () => [guarda.getItem("pv:fila:u1"), guarda.getItem("pv:cache"), JSON.stringify(r("[...PV.itens.entries()]")), JSON.stringify(r("[...PV.donoDe]"))];
  const antes = foto();
  for (const mudar of ["x.lista = 'proximas'", "x.colecao = 'l1'", "x.lista = 'feito'", "x.lista = 'lixo'"]) {
    assert.throws(() => r(`var x = copia(PV.itens.get('x9')); ${mudar}; B.item(x)`), { message: "Esse item é da lista de outra pessoa: ele não muda de lista." }, mudar);
  }
  assert.deepEqual(foto(), antes, "nada mudou: nem a fila, nem o cache, nem a memoria");
});

test("recusa da lista alheia sai da fila", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("B.item(novoItem({ id: 'n1', lista: 'colecao', colecao: 'l9', titulo: 'Pão' }))");  // sem internet: fica na fila
  await esperar();
  compartilhar(sb, { estado: "saiu" });  // a Bia me tirou da lista
  sb.estado.recusar = (nome, linha) => (linha.id === "n1" ? { code: "42501", message: 'new row violates row-level security policy for table "itens"', status: 403 } : null);
  sb.estado.foraDoAr = false;
  r("B.item(novoItem({ id: 'm1', titulo: 'minha, depois dela' }))");
  await esperar(); await esperar();
  assert.deepEqual([sb.tabelas.itens.has("n1"), sb.tabelas.itens.has("m1"), PV.pendentes], [false, true, 0]);
  assert.equal(PV.erro, "A lista Compras não está mais compartilhada com você; essa mudança não foi salva.");
});

/* A mudanca sem internet encontra o banco no voltouRede (envia, depois le): o recado da recusa passa pela leitura desse
   mesmo voltouRede e sai na leitura seguinte, como qualquer aviso. Vale para o recado antigo, que vem pelo mesmo caminho. */
test("o recado da recusa passa pelo voltouRede e sai na leitura seguinte", async () => {
  for (const [caso, recusa, campos, recado] of [
    ["lista alheia", { code: "42501", message: "row-level security", status: 403 }, { lista: "colecao", colecao: "l9" },
      "A lista Compras não está mais compartilhada com você; essa mudança não foi salva."],
    ["erro permanente", { code: "413", message: "Payload too large", status: 413 }, {},
      "Uma mudança não foi salva e foi descartada (Payload too large). As outras seguiram."],
  ]) {
    const sb = supabaseFalso();
    comBia(sb);
    const { B, PV, r } = carregar(sb);
    await B.ligar(() => {});
    sb.estado.foraDoAr = true;
    r(`B.item(novoItem(Object.assign({ id: "n1", titulo: "Pão" }, ${JSON.stringify(campos)})))`);
    await esperar();
    compartilhar(sb, { estado: "saiu" });
    sb.estado.recusar = (nome, linha) => (linha.id === "n1" ? recusa : null);
    sb.estado.foraDoAr = false;
    await B.voltouRede();
    assert.deepEqual([PV.erro, PV.pendentes, PV.pronto], [recado, 0, true], caso + ": a leitura do mesmo voltouRede nao apaga o recado");
    assert.equal(await B.atualizar(), true);
    assert.equal(PV.erro, "", caso + ": a leitura seguinte apaga, como sempre");
  }
});

/* Duas janelas: a de cima guardou um item na lista da Bia sem internet; a Bia me tirou da lista. A outra janela le a fila
   comum: o item e da Bia (a mudanca na fila diz), nao meu, e nao pode cair em "Um dia". */
test("item alheio na fila de outra janela continua da dona e sai com a lista", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  comBia(sb);
  const a = carregar(sb, guarda), b = carregar(sb, guarda);
  await a.B.ligar(() => {}); await b.B.ligar(() => {});
  sb.estado.foraDoAr = true;
  a.r("B.item(novoItem({ id: 'n1', lista: 'colecao', colecao: 'l9', titulo: 'Pão' }))");
  await esperar();
  sb.estado.foraDoAr = false;
  compartilhar(sb, { estado: "saiu" });
  assert.equal(await b.B.atualizar(), true);
  assert.deepEqual([b.PV.itens.has("n1"), b.PV.itens.has("x9"), b.r("listasVisiveis().some(l => l.id === 'l9')")], [false, false, false]);
});

test("403 de outro tipo continua na fila", async () => {
  for (const [caso, recusa, id, campos] of [
    ["sessao vencida na lista alheia", { code: "PGRST301", message: "JWT expired", status: 403 }, "n1", { lista: "colecao", colecao: "l9" }],
    // sem o token do usuario a biblioteca manda a chave anonima: o banco diz 42501 com 401, e a lista continua compartilhada
    ["42501 sem login na lista alheia", { code: "42501", message: "permission denied for table itens", status: 401 }, "n1", { lista: "colecao", colecao: "l9" }],
    ["42501 sem login numa mudanca minha", { code: "42501", message: "permission denied for table itens", status: 401 }, "m1", {}],
  ]) {
    const sb = supabaseFalso();
    comBia(sb);
    const { B, PV, r } = carregar(sb);
    await B.ligar(() => {});
    sb.estado.recusar = (nome, linha) => (linha.id === id ? recusa : null);
    r(`B.item(novoItem(Object.assign({ id: ${JSON.stringify(id)} }, ${JSON.stringify(campos)})))`);
    await esperar(); await esperar();
    assert.deepEqual([[...B.idsPendentes()], PV.erro, sb.tabelas.itens.has(id)], [[id], "", false], caso);
  }
});

/* A RLS recusou (42501 com 403) com o login certo: tentar de novo nao adianta, em item meu ou de outra pessoa. Na fila presa,
   as mudancas seguintes nunca subiriam. */
test("42501 com 403 numa mudanca minha sai da fila, com o recado de sempre, e as outras sobem", async () => {
  const sb = supabaseFalso();
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("B.item(novoItem({ id: 'm1', titulo: 'recusada' }))");
  await esperar();
  sb.estado.recusar = (nome, linha) => (linha.id === "m1" ? { code: "42501", message: "row-level security", status: 403 } : null);
  sb.estado.foraDoAr = false;
  r("B.item(novoItem({ id: 'm2', titulo: 'depois dela' }))");
  await esperar(); await esperar();
  assert.deepEqual([sb.tabelas.itens.has("m1"), sb.tabelas.itens.has("m2"), PV.pendentes], [false, true, 0]);
  assert.equal(PV.erro, "Uma mudança não foi salva e foi descartada (row-level security). As outras seguiram.");
});

/* O app 4.9.1 nao sabia de dono: o item da lista da Bia, que ele via em "Um dia", foi para Proximas ("Fazer hoje"). A mudanca
   ficou na fila sem `dono` e o banco a recusa; depois do 5.0 ela nao pode prender a fila para sempre. */
test("mudanca sem dono (fila do app 4.9.1) num item alheio sai da fila e as outras sobem", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  comBia(sb);
  const x9 = sb.tabelas.itens.get("x9").dados;
  guarda.setItem("pv:fila:u1", JSON.stringify([
    { tabela: "itens", id: "x9", dados: Object.assign({}, x9, { lista: "proximas", hoje: "2026-12-23", mudado: 2000 }), uid: "do-4.9.1" },
    { tabela: "itens", id: "m1", dados: Object.assign({}, linhaItem("m1").dados, { titulo: "minha, depois dela" }), uid: "minha" },
  ]));
  sb.estado.recusar = (nome, linha) => (linha.id === "x9" ? { code: "42501", message: 'new row violates row-level security policy for table "itens"', status: 403 } : null);
  const { B, PV } = carregar(sb, guarda);
  await B.ligar(() => {});
  await esperar(); await esperar();
  assert.deepEqual([sb.tabelas.itens.get("x9").dados.lista, sb.tabelas.itens.has("m1"), PV.pendentes], ["colecao", true, 0]);
  assert.equal(PV.erro, "Essa mudança não foi salva: o item saiu da lista.", "a lista continua compartilhada: o recado nao diz que nao esta");
  assert.equal(await B.atualizar(), true);
  assert.deepEqual([PV.itens.get("x9").lista, PV.donoDe.get("x9")], ["colecao", "u2"], "a leitura seguinte poe o item de volta na lista da Bia");
});

/* A Bia virou o item x9 tarefa dela (ele saiu da lista); a minha mudanca nele, guardada sem internet, e recusada. A lista
   continua compartilhada comigo: o recado diz que o item saiu da lista, nao que a lista deixou de ser minha. */
test("mudanca num item que a dona tirou da lista compartilhada diz que o item saiu da lista", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("var x = copia(PV.itens.get('x9')); x.titulo = 'Leite integral'; B.item(x)");
  await esperar();
  sb.tabelas.itens.set("x9", linhaDe("u2", "x9", { lista: "proximas", titulo: "Leite" }));  // a Bia o virou tarefa dela
  sb.estado.recusar = (nome, linha) => (linha.id === "x9" ? { code: "42501", message: "row-level security", status: 403 } : null);
  sb.estado.foraDoAr = false;
  r("B.item(novoItem({ id: 'm1', titulo: 'minha, depois dela' }))");
  await esperar(); await esperar();
  assert.deepEqual([sb.tabelas.itens.has("m1"), PV.pendentes], [true, 0]);
  assert.equal(PV.erro, "Essa mudança não foi salva: o item saiu da lista.");
});

/* Sem conseguir perguntar ao banco se a lista continua comigo, fica o recado de antes (o nome da lista). */
test("recusa num item alheio sem resposta sobre o compartilhamento fica com o recado da lista", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("var x = copia(PV.itens.get('x9')); x.titulo = 'Leite integral'; B.item(x)");
  await esperar();
  const original = sb.from;
  sb.from = nome => {
    const q = original.call(sb, nome);
    if (nome === "compartilhamentos") q.then = (ok, erro) => Promise.resolve({ data: null, error: { message: "sem rede" } }).then(ok, erro);
    return q;
  };
  sb.estado.recusar = (nome, linha) => (linha.id === "x9" ? { code: "42501", message: "row-level security", status: 403 } : null);
  sb.estado.foraDoAr = false;
  r("B.item(novoItem({ id: 'm1', titulo: 'minha, depois dela' }))");
  await esperar(); await esperar();
  assert.deepEqual([sb.tabelas.itens.has("m1"), PV.pendentes], [true, 0]);
  assert.equal(PV.erro, "A lista Compras não está mais compartilhada com você; essa mudança não foi salva.");
});

test("arquivo sem o lixo dos outros", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  sb.tabelas.itens.set("lx2", linhaDe("u2", "lx2", { lista: "lixo", eraItem: true, colecao: "l9" }));
  sb.tabelas.itens.set("lx1", linhaItem("lx1", { lista: "lixo" }));
  const pedidos = selecoes(sb);
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  pedidos.length = 0;
  await B.buscarArquivo();
  assert.deepEqual([...PV.arquivo.map(i => i.id)], ["lx1"]);
  assert.deepEqual(pedidos, [["itens", "id,dono,dados"]]);
});

test("convidar chama a funcao com o retrato", async () => {
  const sb = supabaseFalso();
  minhaLista(sb);
  sb.estado.aoRpc = (nome, a) => {
    if (nome === "convidar") {
      compartilhar(sb, { dono: "u1", lista: a.p_lista, convidado: "u2", estado: "convite", nome_lista: a.p_nome });
      sb.tabelas.pessoas.set("u2", { id: "u2", nome: "Bia", email: "bia@exemplo.com" });
    }
    return { data: null, error: null };
  };
  const { B, PV, guarda } = carregar(sb);
  await B.ligar(() => {});
  await B.convidar("l1", "bia@exemplo.com");
  assert.deepEqual(sb.estado.rpcs, [["convidar", { p_lista: "l1", p_email: "bia@exemplo.com", p_nome: "Compras", p_ver: "tick", p_colunas: COLUNAS_DE_FABRICA }]]);
  assert.deepEqual([PV.compartilhamentos.length, PV.compartilhamentos[0].estado, PV.pessoas.get("u2").nome], [1, "convite", "Bia"], "releu");
  assert.equal(JSON.parse(guarda.getItem("pv:cache")).compartilhamentos.length, 1);
});

test("erro do banco vira a mensagem", async () => {
  const sb = supabaseFalso();
  minhaLista(sb);
  const { B } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.aoRpc = () => ({ data: null, error: { message: "Não achei ninguém com esse e-mail no Plano de Voo." } });
  await assert.rejects(B.convidar("l1", "ninguem@exemplo.com"), { message: "Não achei ninguém com esse e-mail no Plano de Voo." });
  sb.estado.aoRpc = () => ({ data: null, error: { message: "Esse e-mail é o seu.", code: "P0001", details: null, hint: null }, status: 400 });
  await assert.rejects(B.convidar("l1", "ana@exemplo.com"), { message: "Esse e-mail é o seu." });
  sb.estado.foraDoAr = true;
  for (const chamar of [() => B.convidar("l1", "bia@exemplo.com"), () => B.responderConvite("u2", "l9", true), () => B.sairDoCompartilhamento("u2", "l9", "u1"),
    () => B.retratarLista("l1"), () => B.mudarMeuNome("Ana")]) {
    await assert.rejects(chamar(), { message: "Sem internet: tente de novo com conexão." });
  }
});

test("atalho do iPhone: os tres pedidos chamam a funcao do banco e devolvem a resposta", async () => {
  const sb = supabaseFalso();
  const respostas = { gerar_chave_entrada: "a".repeat(64), estado_chave_entrada: { criada: 1, usada: null }, apagar_chave_entrada: null };
  sb.estado.aoRpc = nome => ({ data: respostas[nome], error: null });
  const { B } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.rpcs.length = 0;
  assert.equal(await B.gerarChaveEntrada(), "a".repeat(64));
  assert.deepEqual(await B.estadoChaveEntrada(), { criada: 1, usada: null });
  assert.equal(await B.apagarChaveEntrada(), undefined);
  assert.deepEqual(sb.estado.rpcs, [["gerar_chave_entrada", {}], ["estado_chave_entrada", {}], ["apagar_chave_entrada", {}]]);
  const tres = () => [() => B.gerarChaveEntrada(), () => B.estadoChaveEntrada(), () => B.apagarChaveEntrada()];
  sb.estado.aoRpc = () => ({ data: null, error: { message: "Entre na sua conta." }, status: 400 });
  for (const chamar of tres()) await assert.rejects(chamar(), { message: "Entre na sua conta." });
  sb.estado.aoRpc = () => ({ data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 });
  for (const chamar of tres()) await assert.rejects(chamar(), { message: "Sem internet: tente de novo com conexão." });
});

test("atalho do iPhone no modo local: sem chave, e gerar ou apagar pedem a conta", async () => {
  const { r } = carregar(supabaseFalso());
  r("var L = criarBancoLocal();");
  assert.equal(await r("L.estadoChaveEntrada()"), null);
  for (const chamada of ["gerarChaveEntrada()", "apagarChaveEntrada()"]) {
    await assert.rejects(r("L." + chamada), { message: "O atalho do iPhone precisa do banco: entre na sua conta." }, chamada);
  }
});

test("aceitar le de novo e escuta o dono", async () => {
  const sb = supabaseFalso();
  comBia(sb, { estado: "convite" });
  sb.estado.aoRpc = (nome, a) => {
    if (nome === "responder_convite") compartilhar(sb, { dono: a.p_dono, lista: a.p_lista, estado: a.p_aceitar ? "aceito" : "recusado" });
    return { data: null, error: null };
  };
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.deepEqual([PV.itens.has("x9"), ouvintes(sb, "itens", "dono=eq.u2")], [false, 0], "convite ainda nao aceito");
  await B.responderConvite("u2", "l9", true);
  assert.deepEqual(sb.estado.rpcs, [["responder_convite", { p_dono: "u2", p_lista: "l9", p_aceitar: true }]]);
  assert.deepEqual([PV.itens.has("x9"), PV.donoDe.get("x9")], [true, "u2"]);
  assert.deepEqual([ouvintes(sb, "itens", "dono=eq.u2"), ouvintes(sb, "itens", "dono=eq.u1"), ouvintes(sb, "compartilhamentos", "dono=eq.u1"),
    ouvintes(sb, "compartilhamentos", "convidado=eq.u1")], [1, 1, 1, 1], "um canal so, agora com a dona da lista");
});

test("ao vivo: item da lista alheia entra com o dono; de lista dela que nao e minha, nao", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  sb.aoVivo("itens", linhaDe("u2", "x7", { lista: "colecao", colecao: "l9", titulo: "Café" }), "INSERT");
  sb.aoVivo("itens", linhaDe("u2", "x6", { lista: "colecao", colecao: "l5", titulo: "de outra lista dela" }), "INSERT");
  assert.deepEqual([PV.itens.get("x7").titulo, PV.donoDe.get("x7"), PV.itens.has("x6"), PV.donoDe.has("x6")], ["Café", "u2", false, false]);
});

test("conferirCompartilhadas manda o retrato que mudou", async () => {
  const sb = supabaseFalso();
  minhaLista(sb);
  const retrato = { nome_lista: "Compras", ver: "tick", colunas: COLUNAS_DE_FABRICA };
  compartilhar(sb, Object.assign({ dono: "u1", lista: "l1", convidado: "u2", estado: "aceito" }, retrato));
  compartilhar(sb, Object.assign({ dono: "u1", lista: "l1", convidado: "u3", estado: "convite" }, retrato));
  compartilhar(sb, { dono: "u1", lista: "l1", convidado: "u4", estado: "saiu", nome_lista: "Velho" });
  sb.estado.aoRpc = (nome, a) => {
    for (const c of sb.tabelas.compartilhamentos.values()) {
      if (c.lista !== a.p_lista || !["convite", "aceito"].includes(c.estado)) continue;
      if (nome === "retratar_lista") Object.assign(c, { nome_lista: a.p_nome, ver: a.p_ver, colunas: JSON.parse(JSON.stringify(a.p_colunas)) });
      if (nome === "sair_do_compartilhamento" && c.convidado === a.p_convidado) c.estado = "saiu";
    }
    return { data: null, error: null };
  };
  const { B } = carregar(sb);
  await B.ligar(() => {});
  assert.deepEqual(sb.estado.rpcs, [], "retrato igual: nenhuma chamada");
  // renomeada sem internet: o retrato fica velho ate a proxima leitura completa, que o conserta
  sb.estado.foraDoAr = true;
  B.cfg({ "lista.l1": { nome: "Mercado", ordem: 1, ver: "tick", relembrar: false, criada: 1 } });
  await B.retratarLista("l1").catch(() => {});
  sb.estado.foraDoAr = false;
  sb.estado.rpcs.length = 0;
  await B.voltouRede();
  assert.deepEqual(sb.estado.rpcs, [["retratar_lista", { p_lista: "l1", p_nome: "Mercado", p_ver: "tick", p_colunas: COLUNAS_DE_FABRICA }]], "uma chamada pela lista");
  sb.estado.rpcs.length = 0;
  assert.equal(await B.atualizar(), true);
  assert.deepEqual(sb.estado.rpcs, [], "consertado: nada a mandar");
  // a lista apagada: cada convidado ainda na lista (convite ou aceito) sai dela; erro da funcao nao derruba a leitura
  B.cfg({ "lista.l1": null });
  await esperar();
  const responder = sb.estado.aoRpc;
  sb.estado.aoRpc = () => ({ data: null, error: { message: "falhou" } });
  assert.equal(await B.atualizar(), true, "erro engolido");
  sb.estado.aoRpc = responder;
  sb.estado.rpcs.length = 0;
  await B.atualizar();
  assert.deepEqual(sb.estado.rpcs.sort((a, b) => a[1].p_convidado.localeCompare(b[1].p_convidado)), [
    ["sair_do_compartilhamento", { p_dono: "u1", p_lista: "l1", p_convidado: "u2" }],
    ["sair_do_compartilhamento", { p_dono: "u1", p_lista: "l1", p_convidado: "u3" }]]);
  sb.estado.rpcs.length = 0;
  await B.atualizar();
  assert.deepEqual(sb.estado.rpcs, [], "ja sairam");
});

test("evento ao vivo de saida esquece a lista", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  let avisos = 0;
  const { B, PV } = carregar(sb);
  await B.ligar(() => { avisos++; });
  assert.deepEqual([PV.itens.has("x9"), ouvintes(sb, "itens", "dono=eq.u2")], [true, 1]);
  const canais = sb.estado.canais.length, antes = avisos;
  // convite de outra lista da Bia: as donas aceitas nao mudam, o canal fica
  sb.aoVivo("compartilhamentos", compartilhar(sb, { lista: "l8", estado: "convite", nome_lista: "Filmes" }), "INSERT");
  assert.deepEqual([PV.compartilhamentos.length, sb.estado.canais.length, avisos > antes], [2, canais, true]);
  // a Bia me tirou da Compras
  sb.aoVivo("compartilhamentos", compartilhar(sb, { estado: "saiu" }));
  assert.deepEqual([PV.itens.has("x9"), PV.donoDe.has("x9"), PV.compartilhamentos.length], [false, false, 2]);
  await esperar(); await esperar();
  assert.deepEqual([PV.itens.has("x9"), sb.estado.canais.length, ouvintes(sb, "itens", "dono=eq.u2"), ouvintes(sb, "itens", "dono=eq.u1")], [false, canais + 1, 0, 1],
    "escutou de novo, sem a Bia");
});

/* O aparelho dormiu enquanto eu aceitava em outro (nenhum evento chegou): a leitura completa traz os itens da Bia e tem de
   passar a escutar a Bia, senao as mudancas dela so aparecem ao recarregar. */
test("leitura completa que acha outra dona aceita escuta de novo", async () => {
  const sb = supabaseFalso();
  comBia(sb, { estado: "convite" });
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.equal(ouvintes(sb, "itens", "dono=eq.u2"), 0);
  compartilhar(sb, { estado: "aceito" });
  assert.equal(await B.atualizar(), true);
  assert.deepEqual([PV.itens.has("x9"), ouvintes(sb, "itens", "dono=eq.u2"), ouvintes(sb, "itens", "dono=eq.u1")], [true, 1, 1]);
  const canais = sb.estado.canais.length;
  assert.equal(await B.atualizar(), true);
  assert.equal(sb.estado.canais.length, canais, "as mesmas donas: o canal fica");
  compartilhar(sb, { estado: "saiu" });
  assert.equal(await B.atualizar(), true);
  assert.deepEqual([PV.itens.has("x9"), ouvintes(sb, "itens", "dono=eq.u2"), ouvintes(sb, "itens", "dono=eq.u1")], [false, 0, 1], "e deixa de escutar quem saiu");
});

/* O convite chega ao vivo antes de o nome da Bia estar aqui: o cartao diria "alguém quer compartilhar…". */
test("convite ao vivo de quem ainda nao conheco le os nomes; de quem conheco, nao", async () => {
  const sb = supabaseFalso();
  const pedidos = selecoes(sb);
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  pedidos.length = 0;
  sb.tabelas.pessoas.set("u2", { id: "u2", nome: "Bia", email: "bia@exemplo.com" });  // a funcao convidar criou o nome dela
  sb.aoVivo("compartilhamentos", compartilhar(sb, { estado: "convite" }), "INSERT");
  await esperar(); await esperar();
  assert.equal(r("convitesParaMim()[0].deNome"), "Bia");
  assert.equal(PV.pessoas.get("u2").nome, "Bia");
  pedidos.length = 0;
  sb.aoVivo("compartilhamentos", compartilhar(sb, { lista: "l8", estado: "convite", nome_lista: "Filmes" }), "INSERT");
  await esperar(); await esperar();
  assert.deepEqual(pedidos.filter(p => p[0] === "pessoas"), [], "o nome ja estava aqui: nada a ler");
});

test("sair do compartilhamento e mudar o nome chamam a funcao e releem", async () => {
  const sb = supabaseFalso();
  comBia(sb);
  sb.tabelas.pessoas.set("u1", { id: "u1", nome: "c", email: "c@x.com" });
  sb.estado.aoRpc = (nome, a) => {
    if (nome === "sair_do_compartilhamento") compartilhar(sb, { dono: a.p_dono, lista: a.p_lista, convidado: a.p_convidado, estado: "saiu" });
    if (nome === "mudar_meu_nome") sb.tabelas.pessoas.set("u1", { id: "u1", nome: a.p_nome, email: "c@x.com" });
    return { data: null, error: null };
  };
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  await B.sairDoCompartilhamento("u2", "l9", "u1");
  assert.deepEqual([PV.compartilhamentos[0].estado, PV.itens.has("x9"), PV.donoDe.has("x9")], ["saiu", false, false]);
  await B.mudarMeuNome("Ana");
  assert.deepEqual(sb.estado.rpcs, [["sair_do_compartilhamento", { p_dono: "u2", p_lista: "l9", p_convidado: "u1" }], ["mudar_meu_nome", { p_nome: "Ana" }]]);
  assert.equal(PV.pessoas.get("u1").nome, "Ana");
});

test("cache traz a lista alheia ao abrir", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  comBia(sb);
  const um = carregar(sb, guarda);
  await um.B.ligar(() => {});
  sb.estado.foraDoAr = true;
  const dois = carregar(sb, guarda);
  await dois.B.ligar(() => {});
  assert.deepEqual([dois.PV.eu, dois.PV.itens.has("x9"), dois.PV.donoDe.get("x9"), dois.PV.compartilhamentos.length, dois.PV.pessoas.get("u2").nome],
    ["u1", true, "u2", 1, "Bia"]);
  assert.equal(dois.r("listaDoItem(PV.itens.get('x9'))"), "l9");
});

test("sair limpa tudo", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  comBia(sb);
  const { B, PV } = carregar(sb, guarda);
  await B.ligar(() => {});
  assert.deepEqual([PV.eu, PV.compartilhamentos.length, PV.pessoas.size, PV.donoDe.size], ["u1", 1, 1, 1]);
  await B.sair();
  assert.deepEqual([PV.eu, PV.compartilhamentos.length, PV.pessoas.size, PV.donoDe.size, guarda.getItem("pv:cache")], [null, 0, 0, 0, "null"]);
  assert.equal(sb.estado.ouvintes.length, 0, "o canal saiu junto");
});

test("historico pede tambem quem gravou", async () => {
  const sb = supabaseFalso();
  const pedidos = selecoes(sb);
  const { B } = carregar(sb);
  await B.ligar(() => {});
  await B.historico({});
  assert.ok(pedidos.some(p => p[0] === "historico" && p[1].split(",").includes("quem")));
});

test("banco local nao compartilha", async () => {
  const { r } = carregar(supabaseFalso());
  r("var L = criarBancoLocal();");
  for (const chamada of ["convidar('l1', 'bia@exemplo.com')", "responderConvite('u2', 'l9', true)", "sairDoCompartilhamento('u2', 'l9', 'u1')", "retratarLista('l1')",
    "mudarMeuNome('Ana')"]) {
    await assert.rejects(r("L." + chamada), { message: "No modo local não dá para compartilhar." }, chamada);
  }
  assert.equal(await r("L.conferirCompartilhadas()"), undefined);
});

test("o cache guarda a resposta de um aviso", async () => {
  const aviso = "t1:av10:2027-01-18T09:00";
  for (const temTarefa of [true, false]) {
    const sb = supabaseFalso();
    if (temTarefa) sb.tabelas.itens.set("t1", linhaItem("t1", { quando: "2027-01-28T09:00", avisarAntes: [10] }));
    sb.tabelas.respostas.set("r-aviso", linhaResposta(aviso, "2027-01-18T09:00"));
    const { B, PV, guarda } = carregar(sb);
    await B.ligar(() => {});
    await varias();
    assert.equal(PV.respostas.has(aviso + "@2027-01-18T09:00"), true);
    const salvas = JSON.parse(guarda.getItem("pv:cache")).respostas.map(x => x.item);
    assert.deepEqual(salvas, temTarefa ? [aviso] : []);
  }
});

test("resposta de aviso fora das 1000 mais novas continua chegando", async () => {
  const aviso = "t1:av60:2027-03-18T09:00", sb = supabaseFalso();
  sb.tabelas.itens.set("t1", linhaItem("t1", { quando: "2027-03-18T09:00", avisarAntes: [60] }));
  sb.tabelas.respostas.set("r-aviso", linhaResposta(aviso, "2027-01-17T09:00", { em: 1 }));
  for (let k = 0; k < 1000; k++) sb.tabelas.respostas.set("r" + k, linhaResposta("x" + k, "2027-01-20T09:00", { id: "r" + k, em: 1000 + k }));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  await varias();
  assert.equal(PV.respostas.has(aviso + "@2027-01-17T09:00"), true);
  assert.equal(PV.respostas.size, 1001);
});

/* ---------- pagamentos (Financeiro): uma tabela como a dos processos, lida em duas partes (abertas e pagas) ---------- */
const linhaPagamento = (id, campos = {}) => {
  const dados = Object.assign({ id, financeiro: "pessoal", para: "p " + id, valor: 1000, vencimento: "2027-01-08", ref: "2027-01-08", pagoEm: null, lixoEm: null, mudado: 1000 }, campos);
  return { id, dono: "u1", dados, mudado: new Date(dados.mudado).toISOString() };
};

test("pagamentos: le as abertas e as pagas", async () => {
  const sb = supabaseFalso();
  sb.tabelas.pagamentos.set("a", linhaPagamento("a"));
  sb.tabelas.pagamentos.set("b", linhaPagamento("b", { pagoEm: "2027-01-02" }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  assert.deepEqual([...PV.pagamentos.keys()].sort(), ["a", "b"]);
  assert.equal(PV.pagamentosLidos, true);
  const lidas = sb.estado.consultas.filter(c => c.tabela === "pagamentos");
  assert.equal(lidas.length, 3);  // abertas, pagas e as do Lixo
  assert.deepEqual(JSON.parse(JSON.stringify(lidas.map(c => [c.limite, c.ordens]))), Array(3).fill([1000, [["mudado", false]]]));
  assert.doesNotThrow(() => r("PV.pagamentos.get('a').para = 'da para mexer'"));
});

test("pagamentos: erro ao ler a tabela nao derruba a leitura", async t => {
  const sb = supabaseFalso();
  sb.tabelas.itens.set("a", linhaItem("a"));
  sb.tabelas.pagamentos.set("x", linhaPagamento("x", { para: "Antes" }));
  const avisos = t.mock.method(console, "warn", () => {});
  let falhar = false;
  sb.estado.aoConsultar = c => falhar && c.tabela === "pagamentos";
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.equal(PV.pagamentos.get("x").para, "Antes");
  falhar = true;
  sb.tabelas.itens.set("b", linhaItem("b"));
  assert.equal(await B.atualizar(), true, "a leitura deu certo");
  assert.deepEqual([[...PV.itens.keys()].sort(), PV.pagamentos.get("x").para, PV.erro, B.dadosFrescos(), PV.pagamentosLidos], [["a", "b"], "Antes", "", true, false]);
  assert.equal(avisos.mock.callCount(), 1, "o erro fica anotado no console");
  const novo = carregar(sb);
  await novo.B.ligar(() => {});
  assert.deepEqual([novo.PV.pronto, novo.PV.pagamentos.size, novo.PV.erro, novo.PV.pagamentosLidos], [true, 0, "", false]);
  falhar = false;
  await novo.B.atualizar();
  assert.equal(novo.PV.pagamentosLidos, true);
});

/* a tabela que falta nao pode entrar no canal ao vivo (o Supabase recusaria o canal inteiro) */
test("pagamentos: so escuta a tabela depois de ela ter sido lida", async t => {
  const sb = supabaseFalso();
  t.mock.method(console, "warn", () => {});
  let falta = true;
  sb.estado.aoConsultar = c => falta && c.tabela === "pagamentos";
  const { B } = carregar(sb);
  await B.ligar(() => {});
  const ouvidas = () => sb.estado.ouvintes.map(o => o.tabela);
  assert.ok(ouvidas().includes("processos"));
  assert.ok(!ouvidas().includes("pagamentos"));
  falta = false;
  await B.atualizar();
  assert.equal(ouvidas().filter(x => x === "pagamentos").length, 1);
});

test("pagamentos: gravar, criar so se novo, apagar", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  const { B, PV, r } = carregar(sb, guarda);
  await B.ligar(() => {});
  r("B.criarPagamento({ id: 'p1', para: 'Luz', pagoEm: null }); B.criarPagamento({ id: 'p1', para: 'Outra', pagoEm: null });");
  await varias();
  assert.equal(sb.tabelas.pagamentos.size, 1);
  const linha = sb.tabelas.pagamentos.get("p1");
  assert.deepEqual([linha.dono, linha.dados.para, linha.mudado], ["u1", "Luz", new Date(linha.dados.mudado).toISOString()]);
  assert.equal(sb.estado.opcoes.find(o => o[0] === "pagamentos")[1].ignoreDuplicates, true);
  r("var p = PV.pagamentos.get('p1'); p.para = 'Agua'; B.pagamento(p);");
  await varias();
  assert.equal(sb.tabelas.pagamentos.get("p1").dados.para, "Agua");
  /* ja existe no banco (outro aparelho) e nao esta aqui: criar nao passa por cima */
  sb.tabelas.pagamentos.set("p2", linhaPagamento("p2", { para: "Do banco" }));
  r("B.criarPagamento({ id: 'p2', para: 'Daqui', pagoEm: null });");
  await varias();
  assert.equal(sb.tabelas.pagamentos.get("p2").dados.para, "Do banco");
  B.apagarPagamento("p1");
  await varias();
  assert.deepEqual([sb.tabelas.pagamentos.has("p1"), PV.pagamentos.has("p1")], [false, false]);
});

test("pagamentos: ao vivo", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  const { B, PV } = carregar(sb, guarda);
  await B.ligar(() => {});
  sb.aoVivo("pagamentos", linhaPagamento("n", { para: "Do celular" }), "INSERT");
  assert.equal(PV.pagamentos.get("n").para, "Do celular");
  assert.equal(JSON.parse(guarda.getItem("pv:cache")).pagamentos[0].para, "Do celular");
  sb.aoVivo("pagamentos", { id: "n" }, "DELETE");
  assert.equal(PV.pagamentos.has("n"), false);
});

test("pagamentos: editado ou apagado durante a leitura nao e desfeito pela foto antiga", async () => {
  const sb = supabaseFalso();
  for (const id of ["editado", "apagado"]) sb.tabelas.pagamentos.set(id, linhaPagamento(id));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  const soltar = segurarLeitura(sb, "pagamentos");  // a primeira das duas (as abertas) volta com a foto de agora
  const leitura = B.atualizar();
  r("var p = PV.pagamentos.get('editado'); p.para = 'novo'; B.pagamento(p); B.apagarPagamento('apagado');");
  await varias(20);
  soltar();
  await leitura;
  assert.deepEqual([[...PV.pagamentos.keys()], PV.pagamentos.get("editado").para], [["editado"], "novo"]);
});

test("pagamentos: guardados no aparelho voltam sem rede", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  sb.tabelas.pagamentos.set("a", linhaPagamento("a", { para: "Luz" }));
  sb.tabelas.respostas.set("r1", linhaResposta("pag:a:2027-01-08", "2027-01-08T09:00", { resposta: "adiado", ate: "2027-01-09T09:00" }));
  const { B, r } = carregar(sb, guarda);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("B.pagamento({ id: 'fila', para: 'Na fila', pagoEm: null });");
  await varias();
  const dois = carregar(sb, guarda);
  await dois.B.ligar(() => {});
  assert.deepEqual([dois.PV.pronto, dois.PV.pagamentos.get("a").para, dois.PV.pagamentos.get("fila").para], [true, "Luz", "Na fila"]);
  assert.ok(dois.PV.respostas.has("pag:a:2027-01-08@2027-01-08T09:00"), "a resposta do aviso do pagamento tambem fica guardada");
});

test("pagamentos: o guardado so leva a resposta de aviso de pagamento que ainda existe", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  sb.tabelas.pagamentos.set("a", linhaPagamento("a"));
  sb.tabelas.respostas.set("r1", linhaResposta("pag:a:2027-01-08", "2027-01-08T09:00", { id: "r1" }));
  sb.tabelas.respostas.set("r2", linhaResposta("pag:sumiu:2027-01-08", "2027-01-08T09:00", { id: "r2" }));
  const { B } = carregar(sb, guarda);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  const dois = carregar(sb, guarda);
  await dois.B.ligar(() => {});
  assert.deepEqual([...dois.PV.respostas.keys()], ["pag:a:2027-01-08@2027-01-08T09:00"]);
});

test("pagamentos: a resposta antiga do aviso nao sai pela janela das 1000", async () => {
  const sb = supabaseFalso();
  for (let k = 0; k < 1000; k++) sb.tabelas.respostas.set("n" + k, linhaResposta("i" + k, "2027-01-01T09:00", { id: "n" + k, em: 9000 + k }));
  sb.tabelas.respostas.set("velha", linhaResposta("pag:a:2027-01-08", "2027-01-08T09:00", { id: "velha", em: 1 }));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.ok(PV.respostas.has("pag:a:2027-01-08@2027-01-08T09:00"));
});

test("pagamentos: sair limpa", async t => {
  const sb = supabaseFalso();
  t.mock.method(console, "warn", () => {});
  sb.tabelas.pagamentos.set("a", linhaPagamento("a"));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.aoConsultar = c => c.tabela === "pagamentos";
  await B.atualizar();
  assert.deepEqual([PV.pagamentos.size, PV.pagamentosLidos], [1, false]);
  await B.sair();
  assert.deepEqual([PV.pagamentos.size, PV.pagamentosLidos], [0, true]);
});

test("pagamentos: o Lixo nao conta no teto das abertas e continua vindo", async () => {
  const sb = supabaseFalso();
  for (let k = 0; k < 1000; k++) sb.tabelas.pagamentos.set("x" + k, linhaPagamento("x" + k, { lixoEm: 5, mudado: 5000 + k }));
  sb.tabelas.pagamentos.set("pago", linhaPagamento("pago", { pagoEm: "2027-01-02", lixoEm: 5 }));
  sb.tabelas.pagamentos.set("luz", linhaPagamento("luz", { mudado: 1 }));
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.ok(PV.pagamentos.has("luz"), "a conta de verdade nao sai por causa do Lixo");
  assert.ok(PV.pagamentos.has("x999") && PV.pagamentos.has("pago"), "o Lixo continua na memoria, para a folha e para restaurar");
  assert.equal(PV.pagamentosInteiros, true);
});

test("pagamentos: a leitura cortada nao prova que um pagamento saiu", async () => {
  const sb = supabaseFalso();
  sb.tabelas.config.set("u1", { dono: "u1", dados: { "fin.pessoal": { nome: "Pessoal", ordem: 1 } } });
  for (let k = 0; k < 1000; k++) sb.tabelas.pagamentos.set("a" + k, linhaPagamento("a" + k, { mudado: 2000 + k }));
  sb.tabelas.pagamentos.set("fora", linhaPagamento("fora", { mudado: 1 }));
  const { B, PV, r } = carregar(sb);
  await B.ligar(() => {});
  assert.deepEqual([PV.pagamentosLidos, PV.pagamentosInteiros, PV.pagamentos.has("fora")], [true, false, false]);
  r("var Banco2 = B");
  const prova = id => r(`provaDeFim([{ item: "pag:${id}:2027-01-08", quando: "2027-01-08T09:00", pagamento: "${id}", vencimento: "2027-01-08" }],
    PV.itens, PV.respostas, Banco2.dadosFrescos(), Banco2.idsPendentes(), PV.pagamentos, PV.pagamentosLidos, PV.pagamentosInteiros)[0]`);
  assert.equal(prova("fora"), "segue", "o que ficou fora do corte continua tocando");
  assert.equal(prova("a0"), "segue");
  B.apagarPagamento("a1");
  assert.equal(prova("a1"), "para", "apagado aqui, ainda na fila: cala");
  await varias();
  /* voltou a caber: a ausencia volta a provar */
  sb.tabelas.pagamentos.delete("fora");
  sb.tabelas.pagamentos.delete("a0");
  await B.atualizar();
  assert.equal(PV.pagamentosInteiros, true);
  assert.equal(prova("fora"), "para");
});

test("pagamentos: a leitura que falha nao e inteira", async t => {
  const sb = supabaseFalso();
  t.mock.method(console, "warn", () => {});
  sb.estado.aoConsultar = c => c.tabela === "pagamentos";
  const { B, PV } = carregar(sb);
  await B.ligar(() => {});
  assert.equal(PV.pagamentosInteiros, false);
});

test("outra conta no mesmo aparelho: os pagamentos e processos da anterior nao ficam", async t => {
  t.mock.method(console, "warn", () => {});
  const sessao = { user: { id: "u1", email: "ana@exemplo.com" } };
  const sb = supabaseFalso({ sessao }), guarda = guardaFalsa();
  sb.tabelas.pagamentos.set("a", linhaPagamento("a", { para: "Da Ana" }));
  sb.tabelas.processos.set("pr", { id: "pr", dono: "u1", dados: { id: "pr", titulo: "Da Ana", mudado: 1 }, mudado: new Date(1).toISOString() });
  const { B, PV } = carregar(sb, guarda);
  await B.ligar(() => {});
  assert.deepEqual([PV.pagamentos.size, PV.processos.size], [1, 1]);
  /* a sessao caiu e a Bia entra; a leitura dos pagamentos e a dos processos falham */
  sessao.user = { id: "u2", email: "bia@exemplo.com" };
  sb.tabelas.pagamentos.clear(); sb.tabelas.processos.clear();
  sb.estado.aoConsultar = c => c.tabela === "pagamentos" || c.tabela === "processos";
  await B.ligar(() => {});
  assert.deepEqual([PV.pagamentos.size, PV.processos.size, PV.pagamentosLidos, PV.pagamentosInteiros], [0, 0, false, false]);
  const cache = JSON.parse(guarda.getItem("pv:cache"));
  assert.deepEqual([cache.dono, cache.pagamentos, cache.processos], ["u2", [], []]);
});

test("idsPendentes inclui pagamento na fila", async () => {
  const sb = supabaseFalso();
  const { B, r } = carregar(sb);
  await B.ligar(() => {});
  sb.estado.foraDoAr = true;
  r("B.pagamento({ id: 'pg1', para: 'Luz', pagoEm: null });");
  await varias();
  assert.deepEqual([...B.idsPendentes()], ["pg1"]);
});

test("modo local: pagamento grava, volta ao abrir e se apaga", async () => {
  const guarda = guardaFalsa();
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, localStorage: guarda });
  vm.runInContext("const TIPOS_PADRAO = " + readFileSync(new URL("tipos-padrao.json", RAIZ), "utf8"), ctx);
  for (const arq of ["dados.js", "avisos.js", "planos.js", "rotas.js", "fila.js", "grade.js", "subtarefas.js", "passos.js", "recorrencia.js", "antecipados.js", "anotacoes.js", "nativo.js", "lugar.js", "nuvem.js"]) vm.runInContext(readFileSync(new URL(arq, RAIZ), "utf8"), ctx, { filename: arq });
  const r = codigo => vm.runInContext(codigo, ctx);
  r(`var L = criarBancoLocal(); L.criarPagamento({ id: "p1", para: "Luz" }); L.criarPagamento({ id: "p1", para: "Outra" });`);
  assert.equal(JSON.parse(guarda.getItem("plano-de-voo:v1")).pagamentos[0].para, "Luz");
  r("PV.pagamentos = new Map();");
  await r("criarBancoLocal().ligar(() => {})");
  assert.deepEqual([r("PV.pagamentos.get('p1').para"), r("PV.itens.size")], ["Luz", 0]);
  r(`L.apagarPagamento("p1")`);
  assert.deepEqual([r("PV.pagamentos.size"), JSON.parse(guarda.getItem("plano-de-voo:v1")).pagamentos.length], [0, 0]);
});

/* ---- o eco do que ja esta aqui (o banco devolve ao vivo cada linha que este aparelho gravou) ---- */
test("eco igual ao que está na memória não regrava o cache nem redesenha, em nenhuma tabela", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  let desenhos = 0, escritas = 0;
  const original = guarda.setItem;
  guarda.setItem = (k, v) => { if (k === "pv:cache") escritas++; original(k, v); };
  sb.tabelas.itens.set("a", linhaItem("a"));
  sb.tabelas.planos.set("p", { id: "p", dono: "u1", dados: { id: "p", destino: "d", estado: "rascunho", mudado: 1000 }, mudado: new Date(1000).toISOString() });
  sb.tabelas.processos.set("pr", { id: "pr", dono: "u1", dados: { id: "pr", titulo: "t", passos: [{ a: 1, b: null }], mudado: 1000 } });
  sb.tabelas.tipos_aviso.set("t1", { id: "t1", dono: "u1", dados: { nome: "n", mudado: 1000 } });
  sb.tabelas.config.set("u1", { dono: "u1", dados: { a: 1, b: { c: [2] } } });
  sb.tabelas.respostas.set("r1", { id: "r1", dono: "u1", item: "a", quando: "2027-01-10T09:00", resposta: "feito", ate: null, aplicar: false, em: 1000 });
  const { B } = carregar(sb, guarda);
  await B.ligar(() => { desenhos++; });
  await esperar();
  const ecos = () => { for (const t of ["itens", "planos", "processos", "tipos_aviso", "config", "respostas"]) for (const l of sb.tabelas[t].values()) sb.aoVivo(t, l); };
  desenhos = 0; escritas = 0;
  ecos();
  assert.deepEqual([desenhos, escritas], [0, 0]);
  sb.aoVivo("processos", { id: "pr", dono: "u1", dados: { id: "pr", titulo: "t", passos: [{ a: 1, b: 2 }], mudado: 1000 } });
  sb.aoVivo("config", { dono: "u1", dados: { a: 1, b: { c: [2, 3] } } });
  assert.equal(desenhos, 2);
});
/* ---- uma fila por conta ---- */
const ANA = { user: { id: "u1", email: "ana@exemplo.com" } }, BIA = { user: { id: "u2", email: "bia@exemplo.com" } };
/* um banco em que a sessao muda e a regra por dono vale: linha de outra conta e recusada (42501 com 403) */
function bancoDeDuas() {
  const sb = supabaseFalso();
  let sessao = ANA, semRede = false;
  sb.auth.getSession = async () => ({ data: { session: sessao } });
  sb.estado.recusar = (nome, linha) => (!sessao ? { code: "42501", message: "permission denied", status: 401 }
    : linha.dono !== sessao.user.id ? { code: "42501", message: "row-level security", status: 403 } : null);
  const de = sb.from;
  sb.from = nome => {
    const q = de.call(sb, nome);
    if (nome !== "compartilhamentos" && nome !== "pessoas") {
      const select = q.select;
      q.select = (...a) => { select(...a); return sessao ? q.eq("dono", sessao.user.id) : q; };
    }
    return q;
  };
  return { sb, entrar: s => { sessao = s; }, semRede: v => { semRede = v; sb.estado.foraDoAr = v; } };
}
const mudancasDaAna = `B.item(novoItem({ id: 'da-ana', titulo: 'segredo da Ana' })); B.cfg({ deAna: 1 });
  B.pagamento({ id: 'pg-ana', financeiro: 'pessoal', para: 'Conta da Ana', valor: 100, vencimento: '2027-01-10', ref: '2027-01-10', pagoEm: null, lixoEm: null });`;
const doQueSubiu = sb => ["itens", "pagamentos"].flatMap(t => [...sb.tabelas[t].values()].map(l => [l.id, l.dono])).sort();

for (const [caso, mesmaPagina] of [["a mesma página", true], ["a página recarregada", false]]) {
  test("a Ana perde a sessão com mudanças na fila e a Bia entra (" + caso + "): nada da Ana é aplicado nem sobe", async () => {
    const { sb, entrar, semRede } = bancoDeDuas(), guarda = guardaFalsa();
    let pagina = carregar(sb, guarda);
    await pagina.B.ligar(() => {});
    semRede(true);
    pagina.r(mudancasDaAna);
    await varias();
    semRede(false);
    entrar(BIA);
    if (!mesmaPagina) pagina = carregar(sb, guarda);
    await pagina.B.ligar(() => {});
    await varias();
    const { B, PV, r } = pagina;
    assert.deepEqual(doQueSubiu(sb), [], "nada subiu na conta da Bia");
    assert.equal(sb.tabelas.config.size, 0);
    assert.deepEqual([PV.itens.has("da-ana"), PV.pagamentos.has("pg-ana"), PV.cfg.deAna, PV.pendentes, [...B.idsPendentes()]], [false, false, undefined, 0, []]);
    assert.ok(!guarda.getItem("pv:cache").includes("Ana"), "o cache da Bia nao leva nada da Ana");
    r("B.item(novoItem({ id: 'da-bia', titulo: 'da Bia' }))");
    await varias();
    assert.deepEqual(doQueSubiu(sb), [["da-bia", "u2"]]);
    assert.equal(JSON.parse(guarda.getItem("pv:fila:u1")).length, 3, "a fila da Ana fica guardada");
    entrar(ANA);
    if (!mesmaPagina) pagina = carregar(sb, guarda);
    await pagina.B.ligar(() => {});
    await varias();
    assert.deepEqual(doQueSubiu(sb), [["da-ana", "u1"], ["da-bia", "u2"], ["pg-ana", "u1"]]);
    assert.deepEqual(sb.tabelas.config.get("u1").dados, { deAna: 1 });
    assert.equal(pagina.PV.pendentes, 0);
  });
}

/* outra janela saiu da conta da Ana e entrou na da Bia: a pagina aberta percebe antes de ler ou de enviar */
async function paginaDaAnaComSessaoDaBia() {
  const banco = bancoDeDuas(), guarda = guardaFalsa(), enviados = [];
  banco.sb.tabelas.itens.set("da-bia", Object.assign(linhaItem("da-bia", { titulo: "segredo da Bia" }), { dono: "u2" }));
  const pagina = carregar(banco.sb, guarda);
  await pagina.B.ligar(() => {});
  banco.semRede(true);
  pagina.r("B.item(novoItem({ id: 'da-ana', titulo: 'da Ana' }))");
  await varias();
  banco.semRede(false);
  banco.entrar(BIA);
  banco.sb.estado.aoSubir = (nome, linha) => enviados.push(linha.id);
  const caches = [], original = guarda.setItem;
  guarda.setItem = (k, v) => { if (k === "pv:cache") caches.push(JSON.parse(v)); original(k, v); };
  return { ...banco, ...pagina, guarda, enviados, caches };
}
for (const [caso, ler] of [["voltouRede", B => B.voltouRede()], ["atualizar", B => B.atualizar()], ["uma gravação", (B, r) => r("B.item(novoItem({ id: 'outra-da-ana', titulo: 'outra' }))")]]) {
  test("a sessão vira da Bia com a página na conta da Ana (" + caso + "): nada da Bia entra na Ana, nada da Ana sobe", async () => {
    const { B, PV, r, guarda, enviados, caches } = await paginaDaAnaComSessaoDaBia();
    await ler(B, r);
    await varias(20);
    assert.deepEqual(enviados, [], "nenhum pedido de envio com a mudanca da Ana");
    for (const c of caches) assert.ok(c.dono === "u2" || !JSON.stringify(c).includes("Bia"), "linha da Bia no cache da Ana");
    assert.deepEqual([B.quem(), PV.itens.has("da-bia"), PV.itens.has("da-ana"), PV.pendentes], ["u2", true, false, 0]);
    assert.ok(JSON.parse(guarda.getItem("pv:fila:u1")).some(o => o.id === "da-ana"), "a mudanca fica na fila da Ana");
  });
}
test("a sessão vira da Bia no meio da leitura: o que veio não entra na conta da Ana", async () => {
  const { sb, entrar } = bancoDeDuas(), guarda = guardaFalsa();
  sb.tabelas.itens.set("da-bia", Object.assign(linhaItem("da-bia", { titulo: "segredo da Bia" }), { dono: "u2" }));
  const { B, PV } = carregar(sb, guarda);
  await B.ligar(() => {});
  const caches = [], original = guarda.setItem;
  guarda.setItem = (k, v) => { if (k === "pv:cache") caches.push(JSON.parse(v)); original(k, v); };
  sb.estado.aoConsultar = () => { entrar(BIA); return false; };
  const de = sb.from;
  sb.from = nome => { entrar(BIA); return de.call(sb, nome); };  // a troca acontece quando os pedidos saem
  await B.atualizar();
  await varias(20);
  for (const c of caches) assert.ok(c.dono === "u2" || !JSON.stringify(c).includes("Bia"), "linha da Bia no cache da Ana");
  assert.deepEqual([B.quem(), PV.itens.has("da-bia")], ["u2", true]);
});
test("a sessão vira da Bia com o pedido da Ana no ar: a recusa não descarta a mudança dela", async () => {
  const { sb, entrar } = bancoDeDuas(), guarda = guardaFalsa();
  const { B, PV, r } = carregar(sb, guarda);
  await B.ligar(() => {});
  sb.estado.aoSubir = () => entrar(BIA);
  r("B.item(novoItem({ id: 'da-ana', titulo: 'da Ana' }))");
  await varias(20);
  assert.deepEqual([JSON.parse(guarda.getItem("pv:fila:u1")).map(o => o.id), PV.erro, sb.tabelas.itens.size], [["da-ana"], "", 0]);
});

/* depois de sair nao ha conta: o que um pedido atrasado ainda gravar (foto que subiu, gravacao de voz) nao vai para
   ninguem */
test("o que é gravado depois de sair não sobe na conta de quem entrar depois", async () => {
  const { sb, entrar } = bancoDeDuas(), guarda = guardaFalsa();
  const { B, PV, r } = carregar(sb, guarda);
  await B.ligar(() => {});
  await B.sair();
  r("B.item(novoItem({ id: 'da-ana', titulo: 'da Ana' })); B.cfg({ deAna: 1 }); B.emLote(() => B.cfg({ deAna: 2 }));");
  await varias();
  assert.deepEqual([guarda.getItem("pv:fila"), guarda.getItem("pv:cache")], [null, "null"]);
  entrar(BIA);
  await B.ligar(() => {});
  await varias();
  assert.deepEqual([sb.tabelas.itens.size, sb.tabelas.config.size, PV.itens.has("da-ana"), PV.cfg.deAna, PV.pendentes], [0, 0, false, undefined, 0]);
  assert.ok(!guarda.getItem("pv:cache").includes("Ana"));
});

/* apagar de vez um financeiro grande: cada linha volta como eco de DELETE, e ja nao esta aqui */
test("eco de exclusão de linha que já não está aqui não redesenha nem regrava o cache", async () => {
  const sb = supabaseFalso(), guarda = guardaFalsa();
  let desenhos = 0, escritas = 0;
  sb.tabelas.pagamentos.set("fica", { id: "fica", dono: "u1", dados: { id: "fica", pagoEm: null, lixoEm: null, mudado: 1 }, mudado: new Date(1).toISOString() });
  const original = guarda.setItem;
  guarda.setItem = (k, v) => { if (k === "pv:cache") escritas++; original(k, v); };
  const { B, PV } = carregar(sb, guarda);
  await B.ligar(() => { desenhos++; });
  await esperar();
  desenhos = 0; escritas = 0;
  for (const t of ["pagamentos", "itens", "planos", "processos"]) for (let k = 0; k < 250; k++) sb.aoVivo(t, { id: "foi" + k }, "DELETE");
  assert.deepEqual([desenhos, escritas], [0, 0]);
  sb.aoVivo("pagamentos", { id: "fica" }, "DELETE");
  assert.deepEqual([PV.pagamentos.has("fica"), desenhos], [false, 1]);
});

/* a fila antiga (uma so para o aparelho) passa para a conta do cache */
const antiga = titulo => JSON.stringify([{ tabela: "itens", id: "velho", dados: { id: "velho", titulo, lista: "entrada", mudado: 1000, feitoEm: null, fotos: [] }, uid: "q1" }]);
const cacheDe = dono => JSON.stringify({ dono, itens: [], planos: [], cfg: {}, tipos: [], respostas: [] });

test("a fila antiga vai para a conta do cache, mesmo que outra entre primeiro", async () => {
  const { sb, entrar } = bancoDeDuas(), guarda = guardaFalsa({ "pv:fila": antiga("da Ana"), "pv:cache": cacheDe("u1") });
  entrar(BIA);
  const bia = carregar(sb, guarda);
  await bia.B.ligar(() => {});
  await varias();
  assert.deepEqual([sb.tabelas.itens.size, bia.PV.itens.has("velho"), guarda.getItem("pv:fila")], [0, false, null]);
  assert.equal(JSON.parse(guarda.getItem("pv:fila:u1")).length, 1);
  entrar(ANA);
  await carregar(sb, guarda).B.ligar(() => {});
  await varias();
  assert.equal(sb.tabelas.itens.get("velho").dono, "u1");
});

test("sem dono no cache, a fila antiga não vai para ninguém", async () => {
  for (const inicial of [{ "pv:cache": "null" }, {}, { "pv:cache": cacheDe(null) }]) {
    const { sb, entrar } = bancoDeDuas(), guarda = guardaFalsa({ "pv:fila": antiga("sem dono"), ...inicial });
    entrar(BIA);
    const { B, PV } = carregar(sb, guarda);
    await B.ligar(() => {});
    await varias();
    assert.deepEqual([sb.tabelas.itens.size, PV.itens.has("velho"), PV.pendentes, guarda.getItem("pv:fila")], [0, false, 0, null]);
  }
});

test("a fila antiga se junta à da conta sem perder nada (a da conta, mais nova, vale)", async () => {
  const sb = supabaseFalso();
  sb.estado.recusar = () => ({ message: "sem rede" });  // o envio falha: a fila fica
  const nova = JSON.stringify([{ tabela: "itens", id: "velho", dados: { id: "velho", titulo: "mais nova", lista: "entrada", mudado: 2000 }, uid: "q2" }]);
  const antigas = JSON.stringify([...JSON.parse(antiga("mais velha")), { tabela: "itens", id: "outro", dados: { id: "outro", titulo: "o", lista: "entrada", mudado: 1 }, uid: "q0" }]);
  const guarda = guardaFalsa({ "pv:fila": antigas, "pv:fila:u1": nova, "pv:cache": cacheDe("u1") });
  await carregar(sb, guarda).B.ligar(() => {});
  assert.deepEqual(JSON.parse(guarda.getItem("pv:fila:u1")).map(o => [o.id, o.dados.titulo]), [["outro", "o"], ["velho", "mais nova"]]);
});

test("aparelho sem espaço na hora de mudar a fila de chave: nada se perde", async () => {
  const sb = supabaseFalso();
  sb.estado.recusar = () => ({ message: "sem rede" });  // o envio falha: a fila fica
  const guarda = guardaFalsa({ "pv:fila": antiga("cabe"), "pv:cache": cacheDe("u1") });
  const original = guarda.setItem;
  guarda.setItem = (k, v) => { if (k === "pv:fila:u1") throw new Error("QuotaExceededError"); original(k, v); };
  await carregar(sb, guarda).B.ligar(() => {});
  assert.equal(JSON.parse(guarda.getItem("pv:fila")).length, 1);
});

test("42501 num pagamento, plano ou configuração tira só aquela mudança, e a próxima sobe", async () => {
  for (const tabela of ["pagamentos", "planos", "processos", "config", "tipos_aviso", "respostas"]) {
    const sb = supabaseFalso();
    const { B, PV, r } = carregar(sb);
    await B.ligar(() => {});
    sb.estado.recusar = nome => (nome === tabela ? { code: "42501", message: "row-level security", status: 403 } : null);
    r({ pagamentos: "B.pagamento({ id: 'x' })", planos: "B.plano({ id: 'x', destino: 'd', estado: 'rascunho', passos: [] })", processos: "B.processo({ id: 'x' })",
      config: "B.cfg({ a: 1 })", tipos_aviso: "B.tipo('x', {})", respostas: "B.resposta({ item: 'x', quando: '2027-01-10T09:00', resposta: 'feito' })" }[tabela]);
    r("B.item(novoItem({ id: 'm2', titulo: 'depois' }))");
    await varias();
    assert.deepEqual([sb.tabelas.itens.has("m2"), PV.pendentes], [true, 0], tabela);
    assert.equal(PV.erro, "Uma mudança não foi salva e foi descartada (row-level security). As outras seguiram.", tabela);
  }
});

/* ---- anotar antes de o login responder (o "+" ja aparece na tela de carregar) ---- */
const sessaoGuardada = JSON.stringify({ access_token: "x", user: { id: "u1", email: "ana@exemplo.com" } });
/* a pagina abrindo com o login preso: responder(sessao) o solta */
function abrindo(guarda) {
  const sb = supabaseFalso();
  let responder;
  const resposta = new Promise(ok => { responder = s => ok({ data: { session: s } }); });
  sb.auth.getSession = () => resposta;
  const pagina = carregar(sb, guarda);
  return { sb, ...pagina, responder, ligando: pagina.B.ligar(() => {}) };
}
const ANOTAR = "B.item(novoItem({ id: 'anotado', titulo: 'anotado abrindo' })); B.cfg({ anotou: 1 });";
const noCache = guarda => JSON.parse(guarda.getItem("pv:cache"));
const doBoot = { "sem cache": {}, "com cache": { "pv:cache": JSON.stringify({ dono: "u1", itens: [linhaItem("velho").dados], planos: [], cfg: {}, tipos: [], respostas: [] }) } };

for (const [caso, inicial] of Object.entries(doBoot)) {
  test("o que se anota antes de o login responder não se perde (" + caso + "): fica na memória, no cache, na fila e sobe", async () => {
    const guarda = guardaFalsa({ "pv-sessao": sessaoGuardada, ...inicial });
    const { sb, r, PV, B, responder, ligando } = abrindo(guarda);
    r(ANOTAR);
    assert.deepEqual(JSON.parse(guarda.getItem("pv:fila:u1")).map(o => [o.tabela, o.id]), [["itens", "anotado"], ["config", "u1"]]);
    assert.equal(guarda.getItem("pv:cache"), inicial["pv:cache"] || null, "o cache guardado nao e passado por cima antes de ser lido");
    assert.equal(sb.tabelas.itens.size, 0, "nada sobe antes de saber quem entrou");
    sb.estado.recusar = () => ({ message: "sem rede" });  // primeiro sem conseguir subir
    responder({ user: { id: "u1", email: "ana@exemplo.com" } });
    await ligando;
    assert.deepEqual([PV.itens.has("anotado"), PV.cfg.anotou, B.quem()], [true, 1, "u1"]);
    assert.ok(noCache(guarda).itens.some(i => i.id === "anotado"));
    sb.estado.recusar = null;
    await B.voltouRede();
    await varias();
    assert.deepEqual([sb.tabelas.itens.get("anotado").dono, sb.tabelas.config.get("u1").dados.anotou, PV.pendentes], ["u1", 1, 0]);
  });
}

test("anotado abrindo sem rede, com o login sem responder: sobe quando a Ana abre de novo", async () => {
  const guarda = guardaFalsa({ "pv-sessao": sessaoGuardada });
  const primeira = abrindo(guarda);
  primeira.r(ANOTAR);
  primeira.responder(null);
  await primeira.ligando;
  const sb = supabaseFalso();
  await carregar(sb, guarda).B.ligar(() => {});
  await varias();
  assert.equal(sb.tabelas.itens.get("anotado").dono, "u1");
});

test("sem sessão guardada no aparelho, o que se grava antes de entrar não vai para ninguém", async () => {
  const guarda = guardaFalsa();
  const { sb, r, PV, responder, ligando } = abrindo(guarda);
  r(ANOTAR);
  responder({ user: { id: "u2", email: "bia@exemplo.com" } });
  await ligando;
  await varias();
  assert.deepEqual([sb.tabelas.itens.size, PV.itens.has("anotado"), guarda.getItem("pv:fila:u2")], [0, false, null]);
});

test("depois de sair, nem uma sessão que outra janela guardou recebe o que chega atrasado", async () => {
  const { sb, entrar } = bancoDeDuas(), guarda = guardaFalsa({ "pv-sessao": sessaoGuardada });
  const { B, r } = carregar(sb, guarda);
  await B.ligar(() => {});
  await B.sair();
  guarda.setItem("pv-sessao", JSON.stringify({ user: { id: "u2" } }));  // outra janela entrou na conta da Bia
  r(ANOTAR);
  entrar(BIA);
  await B.ligar(() => {});
  await varias();
  assert.deepEqual([sb.tabelas.itens.size, guarda.getItem("pv:fila:u2")], [0, null]);
});
