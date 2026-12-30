// As ferramentas do Financeiro (os pagamentos). As regras sao as do app (financeiro-acoes.js, pagamentos.js); o
// dinheiro se formata dentro dele. Mesmo formato das outras: a de ler tem `ler`, as de mexer tem `quantas` e `preparar`.
// Pagamentos que nao deram para ler: nada se responde nem se grava. O MCP nao cria financeiro, grupo nem categoria.
import { z } from "zod";
import { chamar, data, DATAS, diaSemHora } from "./ferramentas-ler.mjs";
import { custo, erro } from "./ferramentas-mexer.mjs";
import { diaDeHoje, entreAspas, juntar, linhaDoPagamento, porExtenso, semQuebras } from "./texto.mjs";

// O pagamento com o que o id sozinho nao diz: o dinheiro por escrito e os nomes do grupo e da categoria.
export const DO_PAGAMENTO = `p => { const f = financeiro(p.financeiro), nome = (tipo, id) => { const r = f && f[tipo].find(x => x.id === id); return r ? r.nome : ""; };
  return Object.assign({}, p, { dinheiro: p.valor == null ? "sem valor" : reais(p.valor), categoriaNome: nome("categorias", p.categoria), grupoNome: nome("grupos", p.grupo) }); }`;

function exigirPagamentos(app) {
  if (!app.r("PV.pagamentosLidos")) erro("não consegui ler os pagamentos agora; tente de novo daqui a pouco.");
}
// Todos os financeiros vivos, ou so o pedido (pelo nome, sem contar acento nem caixa, ou pelo id).
function acharFinanceiros(app, pedido) {
  const { todos, achado } = chamar(app, `q => { const todos = financeiros();
    return { todos, achado: q === null ? null : todos.find(f => f.id === q) || todos.find(f => semAcento(f.nome) === semAcento(q)) || null }; }`, pedido ?? null);
  if (!todos.length) erro("não há nenhum financeiro; crie um no app");
  if (pedido === undefined) return todos;
  return achado ? [achado] : erro(`não achei o financeiro ${entreAspas(pedido, 60)}; os que existem: ${todos.map((f) => f.nome).join(", ")}`);
}
// O id do grupo ou da categoria pelo nome. undefined = nao mexer; null = nenhum.
function idDoRotulo(app, fin, tipo, pedido) {
  if (pedido === undefined || pedido === null) return pedido;
  const id = chamar(app, `(l, q) => { const x = l.find(r => r.id === q) || l.find(r => semAcento(r.nome) === semAcento(q)); return x ? x.id : null; }`, fin[tipo], pedido.trim());
  return id || erro(tipo === "grupos" ? "Esse grupo não existe neste financeiro." : "Essa categoria não existe neste financeiro.");
}
function acharPagamento(app, id) {
  const p = chamar(app, "id => PV.pagamentos.get(id) || null", id);
  return p || erro(`não achei o pagamento ${entreAspas(id, 60)}; veja o id com ver_financeiro`);
}
// O financeiro do pagamento, que precisa estar vivo: editar, pagar e mandar para o lixo param aqui.
function financeiroDoPagamento(app, p) {
  const { f, noLixo } = chamar(app, "id => ({ f: financeiro(id), noLixo: financeirosNoLixo().some(x => x.id === id) })", p.financeiro);
  return f || erro(noLixo ? "o financeiro desse pagamento está no Lixo do app." : "o financeiro desse pagamento não existe mais.");
}
const centavos = (v) => (v === null || v === undefined ? null : Math.round(v * 100));
// `atual`: a regra que o pagamento ja tem. Sem antecipa no pedido, a mensal mantem a dela; a nova nasce com true.
function regraDe(r, atual) {
  if (!r) return null;
  if (r.tipo !== "mes" && r.antecipa !== undefined) erro("antecipa só vale para repetir todo mês");
  return r.tipo === "mes" ? { tipo: r.tipo, antecipa: r.antecipa ?? (atual?.tipo === "mes" ? !!atual.antecipa : true) } : { tipo: r.tipo };
}

/* ---------- os campos ---------- */
const idDele = z.string().min(1).describe("id do pagamento (ver_financeiro mostra)");
const financeiro = z.string().min(1).describe("nome ou id do financeiro");
const para = z.string().describe("para quem é o pagamento, ex.: Aluguel");
const valor = z.number().positive().refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "use no máximo duas casas decimais")
  .describe("em reais, com ponto: 1500 ou 460.5");
const vencimento = z.string().describe("o dia do vencimento, sem hora");
const grupo = z.string().min(1).describe("nome de um grupo que já existe no financeiro");
const categoria = z.string().min(1).describe("nome de uma categoria que já existe no financeiro");
const obs = z.string().describe("observação, texto livre");
const repetir = z.strictObject({
  tipo: z.enum(["mes", "semana", "ano"]).describe("de quanto em quanto tempo: mes, semana ou ano"),
  antecipa: z.boolean().optional().describe("só em mes: vencimento no fim de semana vai para a sexta; sem dizer, true"),
}).describe("faz o pagamento se repetir; o próximo nasce quando este for pago");

/* ---------- ler ---------- */
const BLOCOS = `(fins, ano, mes, de) => {
  const pags = [...PV.pagamentos.values()], hoje = diaISO(new Date(agora())), linhas = s => s.lista.map(de);
  const parte = (titulo, s) => ({ titulo: titulo + ": " + s.n + " · " + totalFalado(s), lista: linhas(s) });
  const por = (titulo, l) => l.length ? titulo + ": " + l.map(x => x.nome + " (pago " + totalFalado(x.pago) + ", a pagar " + totalFalado(x.aPagar) + ")").join("; ") : "";
  return fins.map(f => {
    if (!ano) {
      const x = faixasDoFinanceiro(pags, f, hoje);
      const partes = [["Atrasados", x.atrasados], ["Vencem hoje", x.hoje], ["Próximos 7 dias", x.semana], ["Mais adiante", x.adiante]].filter(([, s]) => s.n).map(([t, s]) => parte(t, s));
      return { partes, fim: partes.length ? [] : ["Nada em aberto."] };
    }
    const r = resumoDoMes(pags, f, ano, mes, hoje);
    return { partes: [parte("Pago", r.pago), parte("A pagar", r.aPagar), ...(r.atrasadosAntes.n ? [parte("Atrasados de meses anteriores", r.atrasadosAntes)] : [])],
      fim: [por("Por categoria", r.porCategoria), por("Por grupo", r.porGrupo)].filter(Boolean) };
  });
}`;
const nomesDe = (titulo, l) => (l.length ? ` · ${titulo}: ${l.map((x) => entreAspas(x.nome, 40)).join(", ")}` : "");

const verFinanceiro = {
  nome: "ver_financeiro",
  descricao: "Mostra os pagamentos em aberto de cada financeiro (atrasados, hoje, próximos), com o id de cada um. Com mes (AAAA-MM), mostra o resumo do mês: pagos e a pagar, por categoria e grupo. Os totais nunca se somam entre financeiros.",
  entrada: z.strictObject({ financeiro: financeiro.optional(), mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "use AAAA-MM").optional().describe("o mês do resumo, AAAA-MM") }),
  async ler(app, args) {
    exigirPagamentos(app);
    const fins = acharFinanceiros(app, args.financeiro), [ano, mes] = args.mes ? args.mes.split("-").map(Number) : [0, 0];
    const blocos = app.r(`(${BLOCOS})(...JSON.parse(${JSON.stringify(JSON.stringify([fins, ano, mes]))}), ${DO_PAGAMENTO})`);
    const linhas = [args.mes ? `Resumo do mês ${args.mes.slice(5)}/${args.mes.slice(0, 4)}, pelo vencimento.` : `Em aberto. Hoje é ${porExtenso(diaDeHoje())}.`];
    fins.forEach((f, k) => {
      linhas.push(`Financeiro ${entreAspas(f.nome, 40)} (id ${f.id})${nomesDe("grupos", f.grupos)}${nomesDe("categorias", f.categorias)}`);
      for (const p of blocos[k].partes) linhas.push(p.titulo, ...p.lista.map(linhaDoPagamento));
      linhas.push(...blocos[k].fim);
    });
    if (!app.r("PV.pagamentosInteiros")) linhas.splice(1, 0, "Atenção: há pagamentos demais em aberto e a lista pode estar incompleta.");
    return juntar(linhas);
  },
};

/* ---------- mexer ---------- */
const criarPagamento = {
  nome: "criar_pagamento",
  descricao: `Cria um pagamento a fazer (o app nunca paga nada). Com mais de um financeiro, diga qual. Grupo e categoria precisam já existir. Sem valor, fica "sem valor". ${DATAS}.`,
  entrada: z.strictObject({ financeiro: financeiro.optional(), para, valor: valor.optional(), vencimento, grupo: grupo.optional(), categoria: categoria.optional(),
    obs: obs.optional(), repetir: repetir.optional(), mesmo_se_repetido: z.boolean().optional().describe("true cria mesmo que já exista um igual") }),
  quantas: () => ({ criadas: 1 }),
  preparar(app, args) {
    exigirPagamentos(app);
    const fins = acharFinanceiros(app, args.financeiro);
    if (fins.length > 1) erro(`Diga em qual financeiro: ${fins.map((f) => f.nome).join(", ")}.`);
    const f = fins[0];
    const campos = { financeiro: f.id, para: semQuebras(args.para), valor: centavos(args.valor), data: diaSemHora(args.vencimento, "vencimento"),
      grupo: idDoRotulo(app, f, "grupos", args.grupo) ?? null, categoria: idDoRotulo(app, f, "categorias", args.categoria) ?? null, obs: args.obs || "", rep: regraDe(args.repetir) };
    const r = app.r(`((c, de) => { const p = dadosDoPagamento(c), e = erroDoPagamento(p, financeiro(p.financeiro));
      const x = !e && [...PV.pagamentos.values()].find(o => !o.lixoEm && parecemIguais(o, p));
      return { erro: e, igual: x ? de(x) : null }; })(JSON.parse(${JSON.stringify(JSON.stringify(campos))}), ${DO_PAGAMENTO})`);
    if (r.erro) erro(r.erro);
    const x = r.igual;
    if (x && !args.mesmo_se_repetido) {
      return { nada: `parece repetido — já existe ${entreAspas(x.para)} ${x.valor == null ? "sem valor" : `de ${x.dinheiro}`} vencendo em ${porExtenso(x.vencimento)} (id ${x.id}). Para criar mesmo assim, chame de novo com mesmo_se_repetido: true.` };
    }
    return { feito: "Pagamento criado.", custo: custo(1),
      operar: () => chamar(app, "c => { const r = novoPagamento(c); if (r.erro) throw new Error(r.erro); return [r.id]; }", campos) };
  },
};

const editarPagamento = {
  nome: "editar_pagamento",
  descricao: `Muda só os campos pedidos de um pagamento; null tira o valor, o grupo, a categoria ou a repetição. Mudar este não muda os que já nasceram da repetição. Para pago ou lixo há ferramentas próprias. ${DATAS}.`,
  entrada: z.strictObject({ id: idDele, para: para.optional(), valor: valor.nullable().describe(`${valor.description}; null fica sem valor`).optional(), vencimento: vencimento.optional(),
    grupo: grupo.nullable().describe(`${grupo.description}; null tira`).optional(), categoria: categoria.nullable().describe(`${categoria.description}; null tira`).optional(),
    obs: obs.optional(), repetir: repetir.nullable().describe(`${repetir.description}; null para de repetir`).optional() }),
  quantas: () => ({}),
  preparar(app, { id, ...args }) {
    exigirPagamentos(app);
    if (Object.values(args).every((v) => v === undefined)) erro("diga pelo menos um campo para mudar");
    const p = acharPagamento(app, id), f = financeiroDoPagamento(app, p);
    if (p.lixoEm) erro(`${entreAspas(p.para)} está no Lixo do Financeiro; traga de volta pelo app antes`);
    const campos = {
      para: args.para === undefined ? undefined : semQuebras(args.para),
      valor: args.valor === undefined ? undefined : centavos(args.valor),
      data: args.vencimento === undefined ? undefined : diaSemHora(args.vencimento, "vencimento"),
      grupo: idDoRotulo(app, f, "grupos", args.grupo),
      categoria: idDoRotulo(app, f, "categorias", args.categoria),
      obs: args.obs,
      rep: args.repetir === undefined ? undefined : regraDe(args.repetir, p.rep),
    };  // o undefined some no caminho (JSON): so vai o que foi pedido
    const problema = chamar(app, `(id, c) => { const antes = pagamentoGuardado(id), p = dadosDoPagamento(Object.assign({}, antes, { data: antes.ref }, c), antes);
      return erroDoPagamento(p, financeiro(p.financeiro)); }`, id, campos);
    if (problema) erro(problema);
    return { feito: "Pagamento mudado.", custo: custo(1),
      operar: () => chamar(app, "(id, c) => { const e = mudarPagamento(id, c); if (e) throw new Error(e); return [id]; }", id, campos) };
  },
};

const marcarPago = {
  nome: "marcar_pago",
  descricao: 'Marca um pagamento como pago (só anota: o app não paga nada). Sem dia, vale hoje. Se ele se repete, o próximo é criado. Para um dia passado, escreva a data inteira: "06/01/2027" ou "2027-01-06".',
  entrada: z.strictObject({ id: idDele, dia: z.string().optional().describe("o dia em que foi pago; sem dizer, hoje") }),
  quantas: () => ({}),
  preparar(app, args) {
    exigirPagamentos(app);
    const p = acharPagamento(app, args.id), dia = args.dia === undefined ? data("hoje").dia : diaSemHora(args.dia, "dia");
    financeiroDoPagamento(app, p);
    if (p.lixoEm) erro(`${entreAspas(p.para)} está no Lixo do Financeiro; traga de volta pelo app antes`);
    // o vencimento do proximo: o que ja existe vale mais que o calculado
    const prox = chamar(app, `id => { const x = proximoPagamento(pagamentoGuardado(id)), ja = x && PV.pagamentos.get(x.id);
      return !x || (ja && (ja.pagoEm || ja.lixoEm)) ? null : (ja || x).vencimento; }`, args.id);
    return {
      feito: `Marcou como pago ${entreAspas(p.para)} em ${porExtenso(dia)}.${prox ? ` O próximo vence em ${porExtenso(prox)}.` : ""}`,
      custo: custo(p.rep ? 2 : 1),
      operar: () => chamar(app, "(id, dia) => { const r = marcarPago(id, dia); if (r.erro) throw new Error(r.erro); return [id]; }", args.id, dia),
    };
  },
};

const pagamentoParaOLixo = {
  nome: "pagamento_para_o_lixo",
  descricao: "Manda um pagamento para o Lixo do Financeiro. Só com confirmar: true, e só quando o dono pedir. Para trazer de volta, é no app.",
  entrada: z.strictObject({ id: idDele, confirmar: z.boolean().optional().describe("true confirma que é para mandar para o lixo") }),
  quantas: () => ({ lixo: 1 }),
  preparar(app, args) {
    exigirPagamentos(app);
    const p = acharPagamento(app, args.id), nome = entreAspas(p.para);
    financeiroDoPagamento(app, p);
    if (p.lixoEm) return { nada: `${nome} já está no Lixo do Financeiro.` };
    if (!args.confirmar) return { nada: `para mandar ${nome} para o lixo, chame de novo com confirmar: true.` };
    return { feito: `Mandou ${nome} para o lixo. Para trazer de volta, use o Lixo do Financeiro no app.`, custo: custo(1, 1),
      operar: () => chamar(app, "id => { pagamentoParaOLixo(id); return [id]; }", args.id) };
  },
};

export const LER_FINANCEIRO = [verFinanceiro];
export const MEXER_FINANCEIRO = [criarPagamento, editarPagamento, marcarPago, pagamentoParaOLixo];
