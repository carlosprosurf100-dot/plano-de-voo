process.env.TZ = "America/Sao_Paulo";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { pastaDoMcp, comTrava, chamarAuth, gravarSessao, lerSessao } from "./sessao.mjs";
import { lerNuvem } from "./cliente.mjs";

const SEM_BANCO = "O banco não respondeu agora; tente de novo em instantes.";

const SEM_CONTA = "Esse e-mail não tem conta no Plano de Voo. Use o e-mail com que você entra no app.";

function frasePorStatus(status, aoPedir, corpo) {
  if (aoPedir && corpo?.error_code === "otp_disabled") return SEM_CONTA;  // o MCP nunca cria conta
  if (status === 429) return "Muitos pedidos. Espere um minuto e tente de novo.";
  if (status >= 500) return SEM_BANCO;
  return aoPedir ? "Não consegui pedir o código. Confira o e-mail e tente de novo." : "Código recusado. Peça outro e tente de novo.";
}

// Retorna o codigo de saida. Nunca imprime token nem texto cru de erro.
export async function entrar({ perguntar, escrever, pasta, nuvem }) {
  try {
    const email = String((await perguntar("Seu e-mail:")) ?? "").trim();
    if (!email) { escrever("Faltou o e-mail."); return 1; }
    const pedido = await chamarAuth(nuvem, "otp", {
      email, data: {}, create_user: false, gotrue_meta_security: {}, code_challenge: null, code_challenge_method: null,
    });
    if (pedido.status !== 200) { escrever(frasePorStatus(pedido.status, true, pedido.corpo)); return 1; }
    const token = String((await perguntar("Código de 6 números:")) ?? "").replace(/\s+/g, "");
    if (!/^\d{6,10}$/.test(token)) { escrever("O código tem de 6 a 10 números."); return 1; }
    const recebido = await comTrava(pasta, async () => {
      const r = await chamarAuth(nuvem, "verify", { email, token, type: "email", gotrue_meta_security: {} });
      if (r.status === 200 && r.corpo?.access_token && r.corpo?.refresh_token) gravarSessao(pasta, r.corpo);
      return r;
    });
    if (recebido.status !== 200) { escrever(frasePorStatus(recebido.status, false)); return 1; }
    const gravada = lerSessao(pasta);
    if (!recebido.corpo?.access_token || gravada?.access_token !== recebido.corpo.access_token) {
      escrever("O código foi aceito, mas a sessão não ficou salva. Tente de novo.");
      return 1;
    }
    escrever(`Pronto: o MCP do Plano de Voo entrou como ${email}.`);
    return 0;
  } catch (e) {
    escrever(/banco não respondeu|outra janela/.test(e?.message ?? "") ? SEM_BANCO : "Algo inesperado aconteceu. Tente de novo.");
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  let codigo = 1;
  try {
    codigo = await entrar({
      perguntar: (p) => rl.question(p + " "),
      escrever: (t) => console.log(t),
      pasta: pastaDoMcp(),
      nuvem: lerNuvem(),
    });
  } finally { rl.close(); }
  // process.exit aqui derruba o Node no console do Windows (UV_HANDLE_CLOSING); o processo termina sozinho
  process.exitCode = codigo;
}
