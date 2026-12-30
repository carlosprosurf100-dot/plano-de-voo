// A lista de ferramentas do MCP e a ordem em que cada chamada acontece.
// Ler:   atualizar -> recusas tardias -> aviso do que o banco ainda nao confirmou -> ler.
// Mexer: atualizar -> fila vazia, ou nada feito -> recusas tardias -> limites e conferencias -> operacao -> esperarGravar -> ler de volta -> responder.
// Quem grava uma lista (a configuracao) le de volta tambem a configuracao e responde dela por `config` (ferramentas-listas.mjs).
// A fila mora so na memoria: enquanto uma mudanca esta nela, o app ja a mostra, mas o banco nao a tem.
// `executar` nunca estoura: todo erro vira um texto que comeca com "Não deu: ".
import { z } from "zod";
import { conferirLimiteDaChamada, conferirLimiteDaHora, contarUltimaHora } from "./limites.mjs";
import { chamar, COM_NOMES, DE_LER } from "./ferramentas-ler.mjs";
import { DE_MEXER } from "./ferramentas-mexer.mjs";
import { LER_LISTAS, MEXER_LISTAS } from "./ferramentas-listas.mjs";
import { DO_PAGAMENTO, LER_FINANCEIRO, MEXER_FINANCEIRO } from "./ferramentas-financeiro.mjs";
import { comCorte, cortar, entreAspas, juntar, linhaDaTarefa, linhaDoPagamento, linhaDoPlano, MAX_TEXTO, mudancasFaladas, nomeDoCampo, vazio } from "./texto.mjs";

z.config(z.locales.pt());

/* ---------- os erros, em portugues e sem nada de dentro ---------- */
// O erro do vm chega como Error comum (app-sem-tela.mjs, trazerErro): a mensagem do motor se reconhece pelo comeco, sem aspas antes.
const DO_MOTOR = /^(?:Cannot |undefined|Unexpected |Invalid (?:array|time|date|string|regular)|fetch failed|Maximum call|E[A-Z]{3,}\b|[\w.$()[\] ]{1,80} is not (?:a function|a constructor|defined|iterable|an object))/;
const semCodigo = (t) => String(t).replace(/\beyJ[\w-]*\.[\w.-]+/g, "(código)");
const limpar = (t) => cortar(semCodigo(t).split("\n")[0].replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "(endereço)").replace(/\b[A-Za-z]:[\\/][^"'\n]*/g, "(arquivo)"), 1500);
function explicar(e) {
  const m = limpar((e && e.message) || e);
  if (!(e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError || e instanceof SyntaxError || DO_MOTOR.test(m))) return m.replace(/^nao achei/, "não achei");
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

/* ---------- a fila: o que o banco ainda nao confirmou ---------- */
const daFila = (app) => app.r('JSON.parse(localStorage.getItem("pv:fila") || "[]")');
const TABELAS = ["itens", "planos", "pagamentos"];
const daTabela = (o) => TABELAS.includes(o.tabela);
const nomeDe = (o) => entreAspas(o.dados?.titulo || o.dados?.destino || o.dados?.para, 80);
const esperaNormal = (n) => 15000 + 500 * n;
const MAX_NOMES = 5;
// { nomes: '"Pagar" (id t1), "Praia" (id p1) e mais 3', varias: true }
function naFila(fila) {
  const l = [...new Set(fila.map((o) => (daTabela(o) ? `${nomeDe(o)} (id ${o.id})` : o.tabela === "config" ? "uma repetição" : "a resposta de um lembrete")))];
  return { nomes: l.slice(0, MAX_NOMES).join(", ") + (l.length > MAX_NOMES ? ` e mais ${l.length - MAX_NOMES}` : ""), varias: l.length > 1 };
}
const recusarPorFila = (fila) => { throw new Error(`o banco ainda não confirmou o que um pedido anterior mudou: ${naFila(fila).nomes}. Nada novo foi feito; tente de novo em instantes`); };
// O que quem le precisa saber antes da resposta; `como`: o que a resposta mostra dessas mudancas.
function avisoDaFila(fila, como) {
  const { nomes, varias } = naFila(fila);
  return `Atenção: ${varias ? "mudanças ainda não confirmadas" : "mudança ainda não confirmada"} pelo banco: ${nomes}. ${como}`;
}
const JA_APARECE = "A resposta abaixo já mostra isso como se estivesse salvo; não conte como feito.", NAO_APARECE = "A lista abaixo ainda não mostra isso; não conte como feito.";

/* ---------- mexer ---------- */
async function contagemDaHora(app) {
  let r;
  try {
    r = await app.cliente.from("historico").select("id,campos").eq("origem", "ia-mcp").gte("em", new Date(Date.now() - 3600e3).toISOString()).order("id", { ascending: false }).limit(1000);
  } catch { r = null; }
  if (!r || r.error || !Array.isArray(r.data)) throw new Error("não consegui conferir o limite por hora; nada foi feito, tente de novo em instantes");
  return contarUltimaHora(r.data);
}

function retrato(app) {
  const f = app.r("({ itens: [...PV.arquivo, ...PV.itens.values()], planos: [...PV.planos.values()], pagamentos: [...PV.pagamentos.values()] })"), porId = (l) => new Map(l.map((x) => [x.id, x]));
  return { itens: porId(f.itens), planos: porId(f.planos), pagamentos: porId(f.pagamentos) };
}

// Uma leitura por tabela. Devolve null quando nao deu para ler. `config`: le tambem a configuracao (as listas moram nela).
async function lerDeVolta(app, tocadas, config = false) {
  const linhas = { itens: new Map(), planos: new Map(), pagamentos: new Map(), config: null };
  for (const tabela of TABELAS) {
    const ids = tocadas.filter((o) => o.tabela === tabela).map((o) => o.id);
    if (!ids.length) continue;
    try {
      const { data, error } = await app.cliente.from(tabela).select("id,dados").in("id", ids);
      if (error || !Array.isArray(data)) return null;
      for (const l of data) linhas[tabela].set(l.id, l.dados);
    } catch { return null; }
  }
  if (config) {
    try {
      const { data, error } = await app.cliente.from("config").select("dados").maybeSingle();
      if (error) return null;
      linhas.config = (data && data.dados) || {};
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
  const pags = com.filter((o) => o.tabela === "pagamentos").map(dadosDe);
  const pagos = new Map(chamar(app, `l => l.map(${DO_PAGAMENTO})`, pags).map((p) => [p.id, linhaDoPagamento(p)]));
  const linha = (o) => (o.tabela === "planos" ? linhaDoPlano(dadosDe(o)) : (o.tabela === "pagamentos" ? pagos : tarefas).get(o.id));
  const pedidas = principais.map((id) => com.find((o) => o.id === id)).filter(Boolean), outras = com.filter((o) => !pedidas.includes(o));
  return [...pedidas.map(linha), ...(outras.length && pedidas.length ? ["Mudou junto:"] : []), ...outras.map(linha)];
}
// "Também mudou": o que este pedido mudou nas tarefas principais sem que `pedidos` (os campos do app) o dissesse.
// `ficou`: a linha como o banco a guardou; o campo que outro aparelho ganhou nao entra (o outro aviso ja o diz).
const NOMES = `i => { const p = i.plano && PV.planos.get(i.plano), e = p && p.escalas.find(x => x.id === i.escala), b = i.bloco && (blocosDoDia(i.bloco.dia) || []).find(x => x.id === i.bloco.id);
  return { plano: p ? p.destino : "", escala: e ? e.nome : "", bloco: b ? b.nome : "", rota: i.rota ? nomeDaPasta(i.rota, i.sub) : "", lugares: nomesDosLugares(i) }; }`;
function tambemMudou(app, antes, ops, { principais, pedidos = [], ficou = (o) => o.dados, titulo = "Também mudou" }) {
  const frases = [], daqui = ops.filter((o) => o.tabela === "itens" && principais.includes(o.id) && antes.itens.has(o.id));
  for (const o of daqui) {
    const velho = antes.itens.get(o.id), mudaram = [...new Set([...Object.keys(velho), ...Object.keys(o.dados)])].filter((k) => !pedidos.includes(k) && !igual(velho[k], o.dados[k]) && igual(ficou(o)?.[k], o.dados[k]));
    const [nomesAntes, nomesDepois] = chamar(app, `l => l.map(${NOMES})`, [velho, o.dados]), frase = mudancasFaladas(mudaram, velho, o.dados, nomesAntes, nomesDepois);
    if (frase) frases.push(`${titulo}${daqui.length > 1 ? ` em ${nomeDe(o)}` : ""}: ${frase}.`);
  }
  return frases;
}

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

  const antes = retrato(app);
  let principais = [], falha = null;
  try { principais = p.operar(); } catch (e) { falha = e; }
  // a fila estava vazia (rodar) e so anda depois de um await: agora ela tem cada linha que este pedido mexeu, na versao final
  const novas = daFila(app), tocadas = novas.filter(daTabela);
  if (falha && !novas.length) throw falha;
  const ids = `ids: ${tocadas.map((o) => o.id).join(", ")}`, tambem = (ops, mais) => tambemMudou(app, antes, ops, { principais, pedidos: p.pedidos, ...mais });
  // o texto que a troca da nota apagou vai no fim, fora do corte das linhas
  const comNota = (texto) => (p.notaVelha ? `${texto}\nO texto que estava nos detalhes:\n${comCorte(p.notaVelha, MAX_TEXTO)}` : texto);
  try { await app.esperarGravar(esperaNormal(novas.length)); } catch (e) {
    if (e.demora) return comNota([`Não deu: ${explicar(e)}`, ...(falha ? [`E o pedido parou no meio: ${explicar(falha)}`] : []),
      ...tambem(tocadas, { titulo: "Se for confirmada, muda também" }), ids].join("\n"));
    falha = falha || e;
  }

  // as chaves da configuracao que o pedido gravou (as listas): a ferramenta que as tem responde por `p.config`
  const cfgEnviada = Object.assign({}, ...novas.filter((o) => o.tabela === "config").map((o) => o.dados));
  const daConfig = (cfg) => (p.config ? p.config(cfg, principais) : []);
  // depois de uma recusa a memoria do app ainda tem o que o banco nao quis (um plano, uma repeticao): le tudo de novo antes de contar
  const releu = !falha || (await app.r("Banco.atualizar()")), banco = releu ? await lerDeVolta(app, tocadas, !!p.config) : null, ficou = (o) => banco[o.tabela].get(o.id);
  if (!banco) {
    if (falha) return comNota(`Não deu: ${explicar(falha)}\nNão consegui ler de novo para dizer o que foi salvo; confira antes de repetir.\n${ids}`);
    return comNota(juntar(["Salvei, mas não consegui ler de novo para conferir. O que foi pedido:", ...tambem(tocadas), ...avisos, ...daConfig(cfgEnviada), ...linhasDe(app, tocadas, (o) => o.dados, principais)]));
  }
  const mudou = (o) => (ficou(o) ? diferencas(antes[o.tabela].get(o.id), o.dados, ficou(o)) : ["tudo"]);
  if (falha) {
    const salvas = tocadas.filter((o) => ficou(o) && !mudou(o).length);
    if (!salvas.length) return `Não deu: ${explicar(falha)}\nNada deste pedido foi salvo.`;
    return comNota(juntar([`Não deu: ${explicar(falha)}`, "O que foi salvo:", ...tambem(salvas, { ficou }), ...linhasDe(app, salvas, ficou, principais)]));
  }
  const outraVersao = tocadas.filter((o) => mudou(o).length);
  for (const o of outraVersao) avisos.unshift(ficou(o)
    ? `Atenção: o banco ficou com outra versão de ${nomeDe(o)}, porque outro aparelho mudou ao mesmo tempo. Não valeu o que pedi em: ${mudou(o).map(nomeDoCampo).join(", ")}. Abaixo está o que ficou.`
    : `Atenção: ${nomeDe(o)} (id ${o.id}) não aparece no banco depois de gravar; outro aparelho pode ter apagado.`);
  const outraCfg = p.config ? Object.keys(cfgEnviada).filter((k) => !igual(cfgEnviada[k], banco.config[k])) : [];
  if (outraCfg.length) avisos.unshift(`Atenção: o banco ficou com outra versão ${outraCfg.some((k) => k.startsWith("lista.")) ? "da lista" : "da configuração"}, porque outro aparelho mudou ao mesmo tempo. Abaixo está o que ficou.`);
  const nemTudo = outraVersao.some((o) => principais.includes(o.id)) || outraCfg.length > 0;
  return comNota(juntar([nemTudo ? "Gravei, mas nem tudo ficou como pedido." : p.feito, ...tambem(tocadas, { ficou }), ...avisos, ...daConfig(banco.config || {}), ...linhasDe(app, tocadas, ficou, principais)]));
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
    let atrasadas = [], fila = [];
    try {
      const args = f.entrada.safeParse(pedido ?? {});
      if (!args.success) return `Não deu: ${explicarPedido(args.error)}.`;
      await app.atualizar();
      const presas = daFila(app).length;
      if (grava && presas) { await app.esperarFila(esperaNormal(presas)); await app.atualizar(); }  // uma espera so; o atualizar le o que subiu e recolhe as recusas
      atrasadas = tardias(app);
      const presa = daFila(app);
      if (grava && presa.length) recusarPorFila(presa);  // antes do preparar: "já estava" e a conta da hora so valem com tudo confirmado
      fila = presa;
      app.r("PV.arquivo = []; 0");  // o arquivo da chamada passada ja pode estar velho: quem precisa le de novo
      const texto = grava ? await mexer(app, f, args.data) : await f.ler(app, args.data);
      if (!grava) return [...(fila.length ? [avisoDaFila(fila, f.doBanco ? NAO_APARECE : JA_APARECE)] : []), texto, ...atrasadas].join("\n");
      if (!atrasadas.length) return texto;
      const [primeira, ...resto] = texto.split("\n");
      return [primeira, ...atrasadas, ...resto].join("\n");  // a resposta de quem mexe termina nos ids e nas datas
    } catch (e) {
      return [`Não deu: ${explicar(e)}`, ...(fila.length ? [avisoDaFila(fila, "Não conte como feito.")] : []), ...atrasadas].join("\n");
    }
  }
  return { nome: f.nome, descricao: f.descricao, entrada: f.entrada, grava, executar: (app, args) => umaPorVez(app, () => rodar(app, args)) };
}

export const FERRAMENTAS = [...[...DE_LER, ...LER_LISTAS, ...LER_FINANCEIRO].map((f) => ferramenta(f, false)), ...[...DE_MEXER, ...MEXER_LISTAS, ...MEXER_FINANCEIRO].map((f) => ferramenta(f, true))];
