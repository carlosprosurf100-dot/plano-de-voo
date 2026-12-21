// O servidor MCP do Plano de Voo sem o stdio: a lista de ferramentas, cada chamada e o fim. Quem o liga ao stdin e ao
// stdout e o servidor.mjs.
// Usa o Server de baixo nivel do SDK, e nao o McpServer: o McpServer confere o pedido antes da ferramenta e responde
// em ingles. Aqui quem confere e o `executar` de cada ferramenta (ferramentas.mjs), em portugues e dizendo o campo.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { FERRAMENTAS } from "./ferramentas.mjs";

export const INSTRUCOES = [
  "Plano de Voo é o organizador pessoal (GTD) do dono: tarefas nas listas, o Hoje, planos com passos e tarefas para uma IA.",
  "As datas são do Brasil, no fuso de São Paulo: escreva 26/12/2026, \"amanhã 15h\" ou \"sexta\"; cada resposta diz a data por extenso para você conferir.",
  "Leia antes de mudar (buscar, ver_tarefa, ver_plano) e use o id que a leitura mostra.",
  "Nada é apagado de vez: mandar_para_o_lixo leva para o Lixo e tirar_do_lixo traz de volta.",
].join(" ");

const FALHA = "Não deu:";
// Com o banco de mentira (PV_MCP_FALSO=1), a primeira linha de toda resposta: ligado por engano, ninguem acha que gravou.
export const DE_TESTE = "[banco de teste — nada disto vai para o app]";
const LISTA = FERRAMENTAS.map((f) => ({
  name: f.nome,
  description: f.descricao,
  inputSchema: z.toJSONSchema(f.entrada, { io: "input" }),
  annotations: { readOnlyHint: !f.grava },
}));
const PELO_NOME = new Map(FERRAMENTAS.map((f) => [f.nome, f]));
const resposta = (texto, deTeste) => ({ content: [{ type: "text", text: deTeste ? `${DE_TESTE}\n${texto}` : texto }], ...(texto.startsWith(FALHA) ? { isError: true } : {}) });

// O que a abertura diz em portugues serve a quem le (sessao.mjs, app-sem-tela.mjs); o resto e erro de dentro.
const DITO = /precisa entrar de novo|banco não respondeu|outra janela/;
const NAO_ABRIU = "não consegui abrir o Plano de Voo agora; tente de novo em instantes";
const fila = (app) => app.r('JSON.parse(localStorage.getItem("pv:fila") || "[]").length');

// abrir(): Promise do app (app-sem-tela.mjs). avisar(texto): o que vai para o stderr. deTeste: o banco e o de mentira.
export function montarServidor({ abrir, avisar = (t) => process.stderr.write(t + "\n"), deTeste = false }) {
  let abrindo = null, aberto = null;
  // Abre na primeira chamada; as que chegam juntas esperam a mesma abertura. Se ela falha, a proxima chamada tenta de novo.
  const oApp = () => (abrindo ??= abrir().then((app) => (aberto = app), (e) => { abrindo = null; throw e; }));
  function porQueNaoAbriu(e) {
    const m = String((e && e.message) || e);
    if (DITO.test(m)) return m;
    avisar(`Plano de Voo MCP: o app não abriu: ${(e && e.stack) || m}`);
    return NAO_ABRIU;
  }

  const servidor = new Server({ name: "plano-de-voo", version: "1.0.0" }, { capabilities: { tools: {} }, instructions: INSTRUCOES });
  servidor.onerror = (e) => avisar(`Plano de Voo MCP: ${(e && e.message) || e}`);
  servidor.setRequestHandler(ListToolsRequestSchema, () => ({ tools: LISTA }));
  servidor.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const f = PELO_NOME.get(params.name);
    if (!f) return resposta(`${FALHA} não existe a ferramenta "${String(params.name).slice(0, 80)}"; as do Plano de Voo estão na lista de ferramentas.`, deTeste);
    let app;
    try { app = await oApp(); } catch (e) { return resposta(`${FALHA} ${porQueNaoAbriu(e)}`, deTeste); }
    return resposta(await f.executar(app, params.arguments), deTeste);  // executar confere o pedido e nunca estoura
  });

  // O fim: a fila tem ate `ms` para subir; depois o app fecha. Devolve quantas mudancas ficaram sem confirmacao.
  // A fila mora so na memoria: o que nao subiu pode nao ter sido salvo. O aviso nao diz titulos.
  async function encerrar(ms) {
    const app = aberto;
    if (!app) return 0;
    await app.esperarFila(ms);
    app.fechar();
    const n = fila(app);
    if (n) {
      avisar(`Plano de Voo MCP: fechei com ${n === 1 ? "1 mudança ainda sem confirmação do banco; ela pode não ter sido salva"
        : `${n} mudanças ainda sem confirmação do banco; elas podem não ter sido salvas`}. Confira no app.`);
    }
    return n;
  }
  return { servidor, encerrar };
}
