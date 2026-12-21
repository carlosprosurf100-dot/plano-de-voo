process.env.TZ = "America/Sao_Paulo";
import { createInterface } from "node:readline/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { pastaDoMcp, armazemDaSessao } from "./sessao.mjs";
import { criarClienteDoMcp } from "./cliente.mjs";

// Retorna o codigo de saida. Nunca imprime token.
export async function entrar({ perguntar, escrever, cliente, pasta }) {
  const email = String((await perguntar("Seu e-mail:")) ?? "").trim();
  if (!email) { escrever("Faltou o e-mail."); return 1; }
  const { error: erroPedido } = await cliente.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (erroPedido) { escrever("Não consegui pedir o código. Confira o e-mail e tente de novo."); return 1; }
  const token = String((await perguntar("Código de 6 números:")) ?? "").replace(/\s+/g, "");
  if (!/^\d{6,10}$/.test(token)) { escrever("O código tem de 6 a 10 números."); return 1; }
  const { error: erroCodigo } = await cliente.auth.verifyOtp({ email, token, type: "email" });
  if (erroCodigo) { escrever("Código recusado. Peça outro e tente de novo."); return 1; }
  if (!existsSync(join(pasta, "sessao.json")) || !armazemDaSessao(pasta).getItem("pv-sessao")) {
    escrever("O código foi aceito, mas a sessão não ficou salva. Tente de novo.");
    return 1;
  }
  escrever(`Pronto: o MCP do Plano de Voo entrou como ${email}.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pasta = pastaDoMcp();
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  let codigo = 1;
  try {
    codigo = await entrar({
      perguntar: (p) => rl.question(p + " "),
      escrever: (t) => console.log(t),
      cliente: criarClienteDoMcp(pasta),
      pasta,
    });
  } catch (e) {
    console.log("Não deu certo: " + (e?.message ?? "erro desconhecido"));
  } finally {
    rl.close();
  }
  process.exit(codigo);
}
