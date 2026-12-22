// Apaga de vez, do banco, o que o roteiro ao vivo (teste-ao-vivo.mjs) cria: as tarefas cujo titulo e os planos cujo
// destino comecam exatamente com "[teste MCP]", abertos, concluidos ou no lixo. E o unico lugar do MCP que apaga de vez.
// As listas cujo nome comeca com a marca saem como o app apaga uma lista (a chave lista.<id> da configuracao vira null);
// os itens delas tem a marca no titulo e saem como as tarefas.
// Apaga pelo Banco do app (a origem ia-mcp vai junto) e espera o banco confirmar. O registro (historico) fica.
// Roda-se depois de mcp\entrar.cmd: node mcp/limpar-teste.mjs. Cada linha diz "OK <passo>" ou "FALHOU <passo>: <motivo>";
// a saida e 0 so se todas forem OK.
// Os imports estaticos seriam rodados antes da primeira linha: o fuso vem antes de qualquer Date (como em servidor.mjs).
process.env.TZ = "America/Sao_Paulo";

const { abrirApp } = await import("./app-sem-tela.mjs");
const { carregarArquivo, chamar } = await import("./ferramentas-ler.mjs");
const { pastaDoMcp } = await import("./sessao.mjs");
const { cortar, plural } = await import("./texto.mjs");

export const MARCA = "[teste MCP]";

// O que a saida pode mostrar: so o titulo que e de teste, so o id que e de teste (`meus`); nada de e-mail, codigo,
// endereco ou pasta. O que o app ou o banco disserem pode citar uma tarefa do dono.
export function semSegredos(texto, meus = new Set()) {
  const ids = (l) => l.split(", ").map((id) => (meus.has(id) ? id : "…")).join(", ");
  return String(texto)
    .replace(/\beyJ[\w-]*\.[\w.-]+/g, "(código)")
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "(endereço)")
    .replace(/\b[A-Za-z]:[\\/][^"'\n]*/g, "(arquivo)")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "(e-mail)")
    .replace(/"([^"\n]*)"/g, (x, dentro) => (dentro.startsWith(MARCA) ? x : '"…"'))
    .replace(/“([^”\n]*)”/g, (x, dentro) => (dentro.startsWith(MARCA) ? x : "“…”"))
    .replace(/\bids: ([\w-]+(?:, [\w-]+)*)/g, (x, l) => `ids: ${ids(l)}`)
    .replace(/\bid ([\w-]+)/g, (x, id) => (meus.has(id) ? x : "id …"));
}

// "OK <passo>[: detalhe]" ou "FALHOU <passo>: <motivo>", o motivo numa linha so.
export function relator(escrever, meus = new Set()) {
  const r = {
    ok: true,
    falhou(nome, motivo) {
      r.ok = false;
      escrever(`FALHOU ${nome}: ${cortar(semSegredos(String((motivo && motivo.message) ?? motivo).split("\n")[0], meus), 300)}`);
    },
    // true se deu certo; o que `fn` devolve vira o detalhe da linha
    async tentar(nome, fn) {
      try {
        const detalhe = await fn();
        escrever(`OK ${nome}${detalhe ? `: ${detalhe}` : ""}`);
        return true;
      } catch (e) { r.falhou(nome, e); return false; }
    },
  };
  return r;
}

// Uma lista de teste: a chave lista.<id> da configuracao com um objeto cujo nome comeca exatamente com a marca, e nada
// alem disso. "Um dia" (lista.umdia) existe sempre e nunca se apaga, nem com a marca no nome guardado.
const ehListaDeTeste = (chave, v) => chave.startsWith("lista.") && chave !== "lista.umdia" && !!v && typeof v === "object" && !Array.isArray(v)
  && typeof v.nome === "string" && v.nome.startsWith(MARCA);
const listasDeTeste = (cfg) => Object.keys(cfg || {}).filter((k) => ehListaDeTeste(k, cfg[k]));

// Le o banco de novo e acha as linhas de teste: as tarefas da memoria do app (com os itens das listas e a tarefa que
// um item virou), as do arquivo (concluidas e lixo, que o app so carrega quando precisa, pelo Banco.buscarArquivo), os
// planos e as chaves das listas de teste.
export async function acharDeTeste(app) {
  await app.atualizar();
  await carregarArquivo(app);
  const achadas = chamar(app, `marca => {
    const deTeste = t => typeof t === "string" && t.startsWith(marca);
    return { itens: [...new Set([...PV.itens.values(), ...PV.arquivo].filter(i => deTeste(i.titulo)).map(i => i.id))],
      planos: [...PV.planos.values()].filter(p => deTeste(p.destino)).map(p => p.id), cfg: PV.cfg || {} }; }`, MARCA);
  return { itens: achadas.itens, planos: achadas.planos, listas: listasDeTeste(achadas.cfg) };
}

// Quanto esperar o banco confirmar, em ms (os testes encurtam).
const ESPERA = 15000;

// Apaga as linhas de teste pelo Banco e so volta quando o banco confirmou (ou estoura dizendo o que ele recusou).
// `apagadas`: um Set que recebe o id de cada linha mandada apagar, para o conferir procurar por ela depois.
// A lista sai depois dos itens dela, pela chave com null (Banco.cfg), como o app apaga uma lista.
export async function limpar(app, { apagadas = null, espera = ESPERA } = {}) {
  const { itens, planos, listas } = await acharDeTeste(app), n = itens.length + planos.length + listas.length;
  if (apagadas) for (const id of [...itens, ...planos]) apagadas.add(id);
  if (n) {
    chamar(app, `(itens, planos, listas) => { for (const id of itens) Banco.apagarItem(id); for (const id of planos) Banco.apagarPlano(id);
      for (const chave of listas) Banco.cfg({ [chave]: null }); }`, itens, planos, listas);
    await app.esperarGravar(espera + 500 * n);
  }
  return { tarefas: itens.length, planos: planos.length, listas: listas.length };
}
export const falarLimpeza = (n) => `apagou ${plural(n.tarefas, "tarefa", "tarefas")}, ${plural(n.planos, "plano", "planos")} e ${plural(n.listas, "lista", "listas")} de teste`;

// As linhas de `ids` que ainda estao no banco, em itens ou em planos, lidas direto pelo id: a leitura do app para nas
// 1000 abertas e nas 500 concluidas e no lixo mais recentes, e uma linha alem disso nao apareceria.
async function aindaNoBanco(app, ids) {
  const achadas = [];
  for (const tabela of ["itens", "planos"]) {
    for (let k = 0; k < ids.length; k += 100) {
      let r;
      try { r = await app.cliente.from(tabela).select("id").in("id", ids.slice(k, k + 100)); } catch { r = null; }
      if (!r || r.error || !Array.isArray(r.data)) throw new Error("não consegui ler o banco pelo id; não dá para dizer que não sobrou nada");
      achadas.push(...r.data.map((l) => l.id));
    }
  }
  return achadas;
}
// As listas de teste que a configuracao do banco ainda guarda, lidas direto dela (a linha e uma so, inteira).
async function listasNoBanco(app) {
  let r;
  try { r = await app.cliente.from("config").select("dados").maybeSingle(); } catch { r = null; }
  if (!r || r.error) throw new Error("não consegui ler a configuração do banco; não dá para dizer que não sobrou lista de teste");
  return listasDeTeste(r.data && r.data.dados);
}

// Espera a fila do app subir e le o banco de novo: sobrar qualquer linha de teste e falha. Com a fila cheia, a leitura
// viria com a fila por cima (uma exclusao que ainda nao subiu some da leitura) e diria 0 com as linhas ainda la.
// `ids`: as linhas desta rodada (as criadas e as mandadas apagar), conferidas tambem pelo id. As listas de teste sao
// procuradas pelo nome na configuracao que o banco guarda.
export async function conferir(app, { ids = [], espera = ESPERA } = {}) {
  const subiu = await app.esperarFila(espera), naFila = app.r("JSON.parse(localStorage.getItem('pv:fila') || '[]').length"), pendentes = app.r("PV.pendentes");
  if (!subiu || naFila || pendentes > 0)
    throw new Error(`a fila do app ainda não subiu (${plural(Math.max(naFila, pendentes), "mudança", "mudanças")} sem a confirmação do banco); as linhas de teste podem continuar lá`);
  const { itens, planos } = await acharDeTeste(app);
  const sobras = new Set([...itens, ...planos, ...(await aindaNoBanco(app, [...new Set(ids)]))]), n = sobras.size, m = (await listasNoBanco(app)).length;
  if (n || m) throw new Error(`${n + m === 1 ? "sobrou" : "sobraram"} ${[n ? plural(n, "linha de teste", "linhas de teste") : "", m ? plural(m, "lista de teste", "listas de teste") : ""].filter(Boolean).join(" e ")} no banco`);
  return "0 linhas de teste e 0 listas de teste no banco";
}

// O que o limpar-teste.mjs roda: limpar e conferir, uma linha cada. Devolve o codigo de saida: 0 so se as duas deram OK.
export async function limparEConferir(app, { escrever = escreverLinha, espera = ESPERA } = {}) {
  const rel = relator(escrever), apagadas = new Set();
  await rel.tentar("limpar", async () => falarLimpeza(await limpar(app, { apagadas, espera })));
  await rel.tentar("conferir", () => conferir(app, { ids: [...apagadas], espera }));
  return rel.ok ? 0 : 1;
}

// O stdout e so das linhas OK/FALHOU. O resto (o app, a biblioteca do banco) vai para o stderr, que tambem passa pelo
// semSegredos.
export function protegerSaidas() {
  globalThis.console = new console.Console({ stdout: process.stderr, stderr: process.stderr });
  const escrever = process.stderr.write.bind(process.stderr);
  process.stderr.write = (pedaco, ...resto) => escrever(semSegredos(String(pedaco)), ...resto);
}
export const escreverLinha = (linha) => process.stdout.write(linha + "\n");
// Sai depois de a saida escoar: uma conexao com o banco que ficou aberta nao segura o processo.
export const sair = (codigo) => process.stdout.write("", () => process.stderr.write("", () => process.exit(codigo)));

if (import.meta.main) {
  protegerSaidas();
  const rel = relator(escreverLinha);
  let app = null, codigo = 1;
  await rel.tentar("abrir o app", async () => { app = await abrirApp({ pasta: pastaDoMcp() }); });
  if (app) {
    try { codigo = await limparEConferir(app); } finally { app.fechar(); }
  }
  sair(rel.ok ? codigo : 1);
}
