// Apaga de vez, do banco, o que o roteiro ao vivo (teste-ao-vivo.mjs) cria: as tarefas cujo titulo e os planos cujo
// destino comecam exatamente com "[teste MCP]", abertos, concluidos ou no lixo. E o unico lugar do MCP que apaga de vez.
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

// Le o banco de novo e acha as linhas de teste: as tarefas da memoria do app, as do arquivo (concluidas e lixo, que o
// app so carrega quando precisa, pelo Banco.buscarArquivo) e os planos.
export async function acharDeTeste(app) {
  await app.atualizar();
  await carregarArquivo(app);
  return chamar(app, `marca => {
    const deTeste = t => typeof t === "string" && t.startsWith(marca);
    return { itens: [...new Set([...PV.itens.values(), ...PV.arquivo].filter(i => deTeste(i.titulo)).map(i => i.id))],
      planos: [...PV.planos.values()].filter(p => deTeste(p.destino)).map(p => p.id) }; }`, MARCA);
}

// Apaga as linhas de teste pelo Banco e so volta quando o banco confirmou (ou estoura dizendo o que ele recusou).
export async function limpar(app) {
  const { itens, planos } = await acharDeTeste(app);
  if (itens.length + planos.length) {
    chamar(app, "(itens, planos) => { for (const id of itens) Banco.apagarItem(id); for (const id of planos) Banco.apagarPlano(id); }", itens, planos);
    await app.esperarGravar(15000 + 500 * (itens.length + planos.length));
  }
  return { tarefas: itens.length, planos: planos.length };
}
export const falarLimpeza = (n) => `apagou ${plural(n.tarefas, "tarefa", "tarefas")} e ${plural(n.planos, "plano", "planos")} de teste`;

// Le o banco de novo: sobrar qualquer linha de teste e falha.
export async function conferir(app) {
  const { itens, planos } = await acharDeTeste(app), n = itens.length + planos.length;
  if (n) throw new Error(`sobraram ${plural(n, "linha de teste", "linhas de teste")} no banco`);
  return "0 linhas de teste no banco";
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
  let app = null;
  await rel.tentar("abrir o app", async () => { app = await abrirApp({ pasta: pastaDoMcp() }); });
  if (app) {
    try {
      await rel.tentar("limpar", async () => falarLimpeza(await limpar(app)));
      await rel.tentar("conferir", () => conferir(app));
    } finally { app.fechar(); }
  }
  sair(rel.ok ? 0 : 1);
}
