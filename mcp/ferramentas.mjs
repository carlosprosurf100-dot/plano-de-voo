// A lista de ferramentas do MCP e a ordem em que cada chamada acontece.
// Ler:   atualizar -> recusas tardias -> ler.
// Mexer: atualizar -> recusas tardias -> limites e conferencias -> operacao -> esperarGravar -> ler de volta -> responder.
// `executar` nunca estoura: todo erro vira um texto que comeca com "Não deu: ".
import { z } from "zod";
import { conferirLimiteDaChamada, conferirLimiteDaHora, contarUltimaHora } from "./limites.mjs";
import { chamar, COM_NOMES, DE_LER } from "./ferramentas-ler.mjs";
import { DE_MEXER } from "./ferramentas-mexer.mjs";
import { cortar, entreAspas, juntar, linhaDaTarefa, linhaDoPlano, nomeDoCampo, vazio } from "./texto.mjs";

z.config(z.locales.pt());

/* ---------- os erros, em portugues e sem nada de dentro ---------- */
// O erro do vm chega como Error comum (app-sem-tela.mjs, trazerErro): a mensagem do motor se reconhece pelo comeco, sem aspas antes.
const DO_MOTOR = /^(?:Cannot |undefined|Unexpected |Invalid (?:array|time|date|string|regular)|fetch failed|Maximum call|E[A-Z]{3,}\b|[\w.$()[\] ]{1,80} is not (?:a function|a constructor|defined|iterable|an object))/;
const semCodigo = (t) => String(t).replace(/\beyJ[\w-]*\.[\w.-]+/g, "(código)");
const limpar = (t) => cortar(semCodigo(t).split("\n")[0].replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "(endereço)").replace(/\b[A-Za-z]:[\\/][^"'\n]*/g, "(arquivo)"), 1500);
function explicar(e) {
  const m = limpar((e && e.message) || e);
  if (!(e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError || e instanceof SyntaxError || DO_MOTOR.test(m))) return m
    .replace(/^nao entendi a data: (.*)$/, 'não entendi a data "$1"; use hoje, amanhã, sexta, 26/12, 26/12/2026 ou 2026-12-26, com a hora no fim se precisar: "sexta 15h"')
    .replace(/^nao achei/, "não achei");
  process.stderr.write(`Plano de Voo MCP: erro interno: ${semCodigo((e && e.stack) || m)}\n`);
  return "um erro interno do MCP; confira com ver_tarefa ou ver_plano antes de tentar de novo";
}
// O primeiro problema do pedido, dizendo o campo.
function explicarPedido({ issues }) {
  const i = issues[0], campo = i.path.length ? `"${i.path.join(".")}"` : "";
  if (i.code === "unrecognized_keys") return `não conheço o campo ${i.keys.map((k) => `"${k}"`).join(", ")}${campo ? ` em ${campo}` : ""}`;
  if (i.code === "invalid_value") return `o campo ${campo} só aceita: ${i.values.join(", ")}`;
  if (i.code === "invalid_type" && /undefined/.test(i.message)) return `falta o campo ${campo}`;
  return `no campo ${campo || "do pedido"}: ${i.message}`;
}

const tardias = (app) => app.recusasTardias().map((r) => `Atenção: uma mudança de um pedido anterior não foi salva: ${limpar(r)}`);

/* ---------- mexer ---------- */
async function contagemDaHora(app) {
  let r;
  try {
    r = await app.cliente.from("historico").select("id,campos").eq("origem", "ia-mcp").gte("em", new Date(Date.now() - 3600e3).toISOString()).order("id", { ascending: false }).limit(1000);
  } catch { r = null; }
  if (!r || r.error || !Array.isArray(r.data)) throw new Error("não consegui conferir o limite por hora; nada foi feito, tente de novo em instantes");
  return contarUltimaHora(r.data);
}

const daFila = (app) => app.r('JSON.parse(localStorage.getItem("pv:fila") || "[]")');
function retrato(app) {
  const f = app.r("({ itens: [...PV.arquivo, ...PV.itens.values()], planos: [...PV.planos.values()] })"), porId = (l) => new Map(l.map((x) => [x.id, x]));
  return { itens: porId(f.itens), planos: porId(f.planos) };
}

// Uma leitura por tabela. Devolve null quando nao deu para ler.
async function lerDeVolta(app, tocadas) {
  const linhas = { itens: new Map(), planos: new Map() };
  for (const tabela of ["itens", "planos"]) {
    const ids = tocadas.filter((o) => o.tabela === tabela).map((o) => o.id);
    if (!ids.length) continue;
    try {
      const { data, error } = await app.cliente.from(tabela).select("id,dados").in("id", ids);
      if (error || !Array.isArray(data)) return null;
      for (const l of data) linhas[tabela].set(l.id, l.dados);
    } catch { return null; }
  }
  return linhas;
}

// O banco devolve as chaves em outra ordem, e null, "", false e [] valem o mesmo "nada".
const emOrdem = (v) => (Array.isArray(v) ? v.map(emOrdem) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, emOrdem(v[k])])) : v);
const igual = (a, b) => (vazio(a) && vazio(b)) || JSON.stringify(emOrdem(a)) === JSON.stringify(emOrdem(b));
const CARIMBOS = ["mudado", "marcas", "formato"];
// Os campos que este pedido mudou e que o banco guardou com outro valor.
const diferencas = (antes, enviado, ficou) => Object.keys(enviado).filter((k) => !CARIMBOS.includes(k) && !igual((antes || {})[k], enviado[k]) && !igual(ficou[k], enviado[k]));

// As linhas do que ficou no banco: primeiro o que foi pedido, depois o que mudou junto.
function linhasDe(app, ops, dadosDe, principais) {
  const com = ops.filter(dadosDe), itens = com.filter((o) => o.tabela === "itens").map(dadosDe);
  const tarefas = new Map(chamar(app, `l => l.map(${COM_NOMES})`, itens).map((t) => [t.i.id, linhaDaTarefa(t)]));
  const linha = (o) => (o.tabela === "planos" ? linhaDoPlano(dadosDe(o)) : tarefas.get(o.id));
  const pedidas = principais.map((id) => com.find((o) => o.id === id)).filter(Boolean), outras = com.filter((o) => !pedidas.includes(o));
  return [...pedidas.map(linha), ...(outras.length && pedidas.length ? ["Mudou junto:"] : []), ...outras.map(linha)];
}
const nomeDe = (o) => entreAspas(o.dados.titulo || o.dados.destino, 80);

async function mexer(app, f, args) {
  conferirLimiteDaChamada(f.quantas(args));
  const p = await f.preparar(app, args);
  const avisos = (p.avisos || []).map((a) => `Atenção: ${a}`);
  if (p.nada) {
    const ops = [...(p.planos || []).map((id) => ({ tabela: "planos", id })), ...(p.ids || []).map((id) => ({ tabela: "itens", id }))];
    const de = (o) => chamar(app, "(t, id) => (t === 'planos' ? PV.planos.get(id) : acharItem(id)) || null", o.tabela, o.id);
    return juntar([`Nada mudou: ${p.nada}`, ...linhasDe(app, ops, de, ops.map((o) => o.id))]);
  }
  conferirLimiteDaHora(await contagemDaHora(app), p.custo);

  const antes = retrato(app), jaNaFila = new Set(daFila(app).map((o) => o.uid));
  let principais = [], falha = null;
  try { principais = p.operar(); } catch (e) { falha = e; }
  // a fila so anda depois de um await: agora ela tem cada linha que este pedido mexeu, na versao final
  const novas = daFila(app).filter((o) => !jaNaFila.has(o.uid)), tocadas = novas.filter((o) => o.tabela === "itens" || o.tabela === "planos");
  if (falha && !novas.length) throw falha;
  const ids = `ids: ${tocadas.map((o) => o.id).join(", ")}`;
  try { await app.esperarGravar(15000 + 500 * novas.length); } catch (e) {
    if (/^a mudança ainda não foi confirmada/.test(e.message)) return [`Não deu: ${explicar(e)}`, ...(falha ? [`E o pedido parou no meio: ${explicar(falha)}`] : []), ids].join("\n");
    falha = falha || e;
  }

  const banco = await lerDeVolta(app, tocadas), ficou = (o) => banco[o.tabela].get(o.id);
  if (!banco) {
    if (falha) return `Não deu: ${explicar(falha)}\nNão consegui ler de novo para dizer o que foi salvo; confira antes de repetir.\n${ids}`;
    return juntar(["Salvei, mas não consegui ler de novo para conferir. O que foi pedido:", ...avisos, ...linhasDe(app, tocadas, (o) => o.dados, principais)]);
  }
  const mudou = (o) => (ficou(o) ? diferencas(antes[o.tabela].get(o.id), o.dados, ficou(o)) : ["tudo"]);
  if (falha) {
    const salvas = tocadas.filter((o) => ficou(o) && !mudou(o).length);
    return juntar([`Não deu: ${explicar(falha)}`, ...(salvas.length ? ["O que foi salvo:", ...linhasDe(app, salvas, ficou, principais)] : ["Nada deste pedido foi salvo."])]);
  }
  const outraVersao = tocadas.filter((o) => mudou(o).length);
  for (const o of outraVersao) avisos.unshift(ficou(o)
    ? `Atenção: o banco ficou com outra versão de ${nomeDe(o)}, porque outro aparelho mudou ao mesmo tempo. Não valeu o que pedi em: ${mudou(o).map(nomeDoCampo).join(", ")}. Abaixo está o que ficou.`
    : `Atenção: ${nomeDe(o)} (id ${o.id}) não aparece no banco depois de gravar; outro aparelho pode ter apagado.`);
  return juntar([outraVersao.some((o) => principais.includes(o.id)) ? "Gravei, mas nem tudo ficou como pedido." : p.feito, ...avisos, ...linhasDe(app, tocadas, ficou, principais)]);
}

/* ---------- a chamada ---------- */
// O app inteiro tem uma fila e uma lista de recusas so: duas chamadas ao mesmo tempo se misturariam.
const vez = new WeakMap();
function umaPorVez(app, fn) {
  const minha = (vez.get(app) || Promise.resolve()).then(fn);
  vez.set(app, minha.catch(() => {}));
  return minha;
}

function ferramenta(f, grava) {
  async function rodar(app, pedido) {
    let atrasadas = [];
    try {
      const args = f.entrada.safeParse(pedido ?? {});
      if (!args.success) return `Não deu: ${explicarPedido(args.error)}.`;
      await app.atualizar();
      atrasadas = tardias(app);
      app.r("PV.arquivo = []; 0");  // o arquivo da chamada passada ja pode estar velho: quem precisa le de novo
      const texto = grava ? await mexer(app, f, args.data) : await f.ler(app, args.data);
      if (!grava || !atrasadas.length) return [texto, ...atrasadas].join("\n");
      const [primeira, ...resto] = texto.split("\n");
      return [primeira, ...atrasadas, ...resto].join("\n");  // a resposta de quem mexe termina nos ids e nas datas
    } catch (e) {
      return [`Não deu: ${explicar(e)}`, ...atrasadas].join("\n");
    }
  }
  return { nome: f.nome, descricao: f.descricao, entrada: f.entrada, grava, executar: (app, args) => umaPorVez(app, () => rodar(app, args)) };
}

export const FERRAMENTAS = [...DE_LER.map((f) => ferramenta(f, false)), ...DE_MEXER.map((f) => ferramenta(f, true))];
