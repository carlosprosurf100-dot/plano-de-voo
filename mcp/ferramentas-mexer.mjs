// As ferramentas que mudam algo. Cada uma tem:
//   quantas(args): o que conta no limite por pedido, sem olhar o banco;
//   preparar(app, args): confere tudo sem gravar nada e devolve { feito, custo, avisos?, pedidos?, notaVelha?, operar }, ou
//     { nada, ids?, planos? } quando ja esta como foi pedido. `pedidos`: os campos do app que o pedido quis mudar; o que
//     mudar alem deles vira "Também mudou". `notaVelha`: o texto que a troca da nota apaga, para a resposta devolver.
// `operar` roda de uma vez so (sem await) e devolve os ids principais. Quem conta, grava, espera e responde e o mexer(), em ferramentas.mjs.
// O so item de uma lista (lista "colecao") nunca ganha data, estrela, sapo, plano nem repeticao: quem tentaria recusa antes de
// gravar, com a frase do app. As ferramentas proprias das listas moram em ferramentas-listas.mjs.
import { z } from "zod";
import { quandoDe } from "./datas.mjs";
import { acharEscala, acharPlano, acharTarefa, acharTarefas, carregarArquivo, chamar, data, DATAS, diaSemHora } from "./ferramentas-ler.mjs";
import { LIMITES } from "./limites.mjs";
import { diaDeHoje, entreAspas, LISTAS, MAX_NOTA, plural, porExtenso, semQuebras, umaLinha } from "./texto.mjs";

const COMUNS = ["entrada", "proximas", "aguardando", "umdia"];
export const erro = (m) => { throw new Error(m); };
const id = (de) => z.string().min(1).describe(`id ${de}`);
export const custo = (mudancas, lixo = 0) => ({ mudancas, lixo });
// O nome da lista (Filmes, Um dia...) em que o item esta; "" quando nao esta em nenhuma.
export const nomeDaListaDe = (app, alvo) => chamar(app, "id => { const l = listaDoItem(acharItem(id)); return l ? listaPorId(l).nome : ''; }", alvo);
// A recusa do app para quem quer pôr data (ou, com `plano`, levar para um plano) num so item de lista, e o caminho no MCP.
const recusaDeItem = (app, alvo, plano) => `${chamar(app, "(id, plano) => recusaDoItemDeLista(acharItem(id), plano)", alvo, plano)} Use item_vira_tarefa${plano ? " ou criar_plano com a_partir_de" : ""}.`;

/* ---------- os campos de uma tarefa ---------- */
const repetir = z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("dia") }),
  z.strictObject({ tipo: z.literal("semana"), dias: z.array(z.number().int().min(0).max(6)).min(1).describe("0 = domingo, 1 = segunda ... 6 = sábado") }),
  z.strictObject({ tipo: z.literal("mes"), diaDoMes: z.number().int().min(1).max(31).describe("dia do mês, 1 a 31") }),
]).describe("faz a tarefa se repetir: todo dia, em dias da semana ou todo mês num dia. Só em Próximas ações ou Aguardando");
const CAMPOS = {
  nota: z.string().describe("os detalhes, texto livre"),
  hoje: z.boolean().describe("true põe a estrela de hoje; false tira"),
  dia: z.string().describe("o dia de fazer, sem hora e sem alarme"),
  lembrete: z.string().describe('dia e hora em que o celular avisa, ex.: "sexta 15h"'),
  prazo: z.string().describe("até quando precisa estar pronta; com ou sem hora"),
  urgente: z.boolean().describe("true marca como urgente; false tira"),
  importante: z.boolean().describe("true marca como importante; false tira"),
  sapo: z.boolean().describe("true = o sapo do dia (a tarefa mais difícil de hoje); só existe um"),
  minutos: z.number().int().min(1).max(600).describe("tempo estimado, em minutos"),
  lugares: z.array(z.string()).describe('onde dá para fazer, pelo nome ou id: "No PC", "Na rua"...'),
  quem: z.string().describe("de quem se espera, ou com quem"),
  rotina: z.boolean().describe("true marca como rotina; false tira (volta a ser de plano ou avulsa)"),
  avisar_antes: z.array(z.number().int("use de 1 a 365 dias").min(1, "use de 1 a 365 dias").max(365, "use de 1 a 365 dias")).max(5, "no máximo 5 avisos por tarefa")
    .describe("avisos antes da data da tarefa (lembrete, dia ou prazo), em dias: [10, 5, 1]. A lista substitui a que havia; [] tira"),
};
const NO_PLANO = { plano: z.string().describe("id do plano (ver_planos mostra)"), escala: z.string().describe("id da escala do plano") };
const lista = z.enum([...COMUNS, "referencia"]).describe("entrada (Caixa de entrada), proximas (Próximas ações), aguardando, umdia (Um dia, talvez) ou referencia (Anotações)");
const titulo = z.string().describe("o que fazer, numa linha");
const mapear = (campos, fn) => Object.fromEntries(Object.entries(campos).map(([k, s]) => [k, fn(s, k).optional()]));
const opcionais = (campos) => mapear(campos, (s) => s);
const NAO_LIMPA = ["hoje", "urgente", "importante", "sapo", "rotina"];  // nestes, false ja diz "tirar"
const limpaveis = (campos) => mapear(campos, (s, k) => (NAO_LIMPA.includes(k) ? s : s.nullable().describe(s.description)));

const semAcento = (t) => umaLinha(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function idsDosLugares(app, pedidos) {
  const ha = chamar(app, "() => locais()");
  return pedidos.map((p) => {
    const l = ha.find(([i, nome]) => i === p || semAcento(nome) === semAcento(p));
    return l ? l[0] : erro(`não conheço o lugar ${entreAspas(p, 60)}; os que existem: ${ha.map((x) => x[1]).join(", ")}`);
  });
}
// Do pedido para os campos do app (criarTarefa, editarTarefa). So entra o que foi pedido; null limpa.
function camposDoApp(app, args) {
  const c = {}, hoje = diaDeHoje(), limpaOu = (v, fn) => (v === null ? null : fn(data(v)));
  for (const k of ["titulo", "nota", "lista", "hoje", "urgente", "importante", "sapo", "minutos", "quem", "plano", "escala", "rotina"]) if (args[k] !== undefined) c[k] = args[k];
  if (args.titulo !== undefined && !umaLinha(args.titulo)) erro("o título não pode ficar vazio");
  if (args.dia !== undefined) c.dia = limpaOu(args.dia, (d) => {
    if (d.hora) erro(`${entreAspas(args.dia, 40)} tem hora, e "dia" não toca: para um horário, use lembrete`);
    if (d.dia < hoje) erro(`Esse dia já passou: ${d.porExtenso}`);
    return d.dia;
  });
  if (args.lembrete !== undefined) c.quando = limpaOu(args.lembrete, (d) => {
    if (!d.hora) erro(`o lembrete precisa da hora: ${d.porExtenso}, a que horas?`);
    if (new Date(`${quandoDe(d)}:00`).getTime() <= Date.now()) erro(`Esse horário já passou: ${d.porExtenso}`);
    return quandoDe(d);
  });
  if (args.prazo !== undefined) c.prazo = limpaOu(args.prazo, (d) => (d.hora ? quandoDe(d) : d.dia));
  if (args.avisar_antes !== undefined) c.avisarAntes = args.avisar_antes && args.avisar_antes.length ? args.avisar_antes : null;
  if (args.lugares !== undefined) c.lugares = idsDosLugares(app, args.lugares || []);
  if (c.sapo && c.hoje === false) erro("o sapo do dia é sempre de hoje; não combina com hoje: false");
  if (c.dia > hoje && c.hoje) erro("hoje: true não combina com um dia que ainda não chegou; escolha um dos dois");
  if (c.dia > hoje && c.sapo) erro("o sapo do dia é de hoje; não combina com um dia que ainda não chegou");
  if (c.dia === hoje && c.hoje === false) erro("o dia é hoje, mas hoje: false tira a tarefa de hoje; escolha um dos dois");
  return c;
}
const temData = (c) => !!(c.hoje || c.dia || c.quando || c.prazo || c.sapo);
const planoParado = (p) => `o plano ${entreAspas(p.destino, 80)} ${p.estado === "pousou" ? "já pousou" : "ainda é um rascunho"}`;
// `t`: a tarefa como esta agora; null quando esta sendo criada. Recusa o que o app aceitaria calado e jogaria fora.
function conferirCombinacao(app, c, regra, t) {
  const antes = t ? t.i : null, final = c.lista || (antes ? antes.lista : "proximas");
  if (final === "referencia" && antes && antes.lista !== final && t.mae) erro(`${entreAspas(antes.titulo)} é um passo de ${entreAspas(t.mae.titulo)} (id ${t.mae.id}), e um passo não vai para Anotações: ele sairia da tarefa-mãe`);
  if (final === "referencia" && (temData(c) || c.plano || c.escala || regra)) erro("Anotações não guarda data, estrela, plano nem repetição; escolha outra lista ou tire esses campos");
  if (["passo", "origem"].includes(final) && temData(c)) erro(`a tarefa está ${final === "passo" ? "como passo de um plano" : "guardada num plano"}, que não tem data; mande também lista: "proximas"`);
  if (c.rotina !== undefined && ["referencia", "colecao", "passo"].includes(final)) erro("rotina é só de tarefa: anotação, item de lista e passo de plano não têm essa marca");
  if (antes && ["referencia", "origem"].includes(antes.lista) && (c.plano || c.escala)) erro(`a tarefa está em ${LISTAS[antes.lista]}, que não aceita plano; mude a lista antes, num pedido só para isso`);
  if (c.plano !== undefined || c.escala !== undefined) {
    const planoId = c.plano !== undefined ? c.plano : antes && antes.plano;
    if (!planoId && c.escala) erro("para escolher a escala, diga também o plano");
    if (planoId) {
      const p = acharPlano(app, planoId);
      if (p.estado !== "em_voo" && !(antes && antes.plano === planoId)) erro(`${planoParado(p)}; só dá para pôr tarefa num plano em voo`);
      if (c.escala) acharEscala(p, c.escala);
    }
  }
  if (c.avisarAntes) {  // o aviso conta a partir de uma data (ancoraDoAviso); a estrela e o sapo nao sao data
    if (["referencia", "passo", "colecao"].includes(final)) erro("avisar_antes é só de tarefa com data: anotação, item de lista e passo de plano não avisam antes");
    const fica = (k) => (k in c ? c[k] : antes && antes[k]);
    const dia = c.hoje === false && fica("dia") <= diaDeHoje() ? null : fica("dia");  // tirar a estrela leva o dia que ja chegou
    if (!(dia || fica("quando") || fica("prazo"))) erro("avisar_antes precisa de uma data na tarefa (dia, lembrete ou prazo)");
  }
  if (regra && !["proximas", "aguardando"].includes(final)) erro("só uma tarefa em Próximas ações ou Aguardando pode ter repetição");
}
const outrosSapos = (app, exceto = "") => chamar(app, "exceto => [...PV.itens.values()].filter(o => o.id !== exceto && o.sapo && !o.feitoEm).length", exceto);
const DA_REPETICAO = 5;  // a serie, o avanco dela, a tarefa de novo e ate duas ocorrencias

// Parar (regra null) ou trocar a repeticao vale desta em diante: as abertas depois dela vao para o lixo, e contam nos limites.
// { igual }: por que ja esta como pedido. Senao, o que a mudanca custa e o aviso para a resposta.
function prepararRepeticao(app, t, regra) {
  const { tem, mesma, seguintes } = chamar(app, `(id, regra) => { const i = acharItem(id), s = serieDoItem(i);
    return { tem: !!s, mesma: !!s && mesmaRegra(s.regra, regra), seguintes: s ? ocorrenciasAbertas(i.serie.id).filter(o => o.id !== id && o.serie.data > i.serie.data).length : 0 }; }`, t.i.id, regra);
  if (!regra && !t.repete) return { igual: "não se repete" };
  if (regra && t.repete && mesma) return { igual: `já se repete assim (${t.repete.replace("↻ ", "")})` };
  if (!tem) return { mudancas: DA_REPETICAO, lixo: 0, avisos: [] };
  if (seguintes > LIMITES.lixoPorPedido) erro(`acima do limite por pedido: isso mandaria para o lixo as ${seguintes} repetições abertas depois desta, e o máximo por pedido é ${LIMITES.lixoPorPedido}. Nada foi feito; mande antes algumas com mandar_para_o_lixo`);
  const foram = seguintes ? `; ${seguintes} ${seguintes === 1 ? "seguinte foi" : "seguintes foram"} para o lixo` : "";
  return { existe: true, mudancas: seguintes + 1 + (regra ? DA_REPETICAO : 1), lixo: seguintes, avisos: [`a repetição ${regra ? "mudou" : "parou"} desta em diante${foram}.`] };
}

/* ---------- tarefas ---------- */
const criarTarefa = {
  nome: "criar_tarefa",
  descricao: `Cria uma tarefa. Sem lista, vai para Próximas ações; use entrada quando o dono só quer anotar para decidir depois. Para um horário que avisa, use lembrete; para o dia sem hora, dia. ${DATAS}; com hora: "sexta 15h". Para passo de uma tarefa, use criar_passo.`,
  entrada: z.strictObject({ titulo, ...opcionais({ lista, ...CAMPOS, ...NO_PLANO, repetir }), avisar_antes: CAMPOS.avisar_antes.nullable().describe(CAMPOS.avisar_antes.description).optional() }),
  quantas: () => ({ criadas: 1 }),
  preparar(app, args) {
    const c = camposDoApp(app, args);
    conferirCombinacao(app, c, args.repetir, null);
    return {
      feito: "Tarefa criada.",
      custo: custo(1 + (c.sapo ? outrosSapos(app) : 0) + (args.repetir ? DA_REPETICAO : 0)),
      operar: () => chamar(app, "(c, regra) => { const it = criarTarefa(c); if (regra) repetirTarefa(it.id, regra); return [it.id]; }", c, args.repetir),
    };
  },
};

// Os campos do app que mudam com cada campo do pedido.
const DO_APP = { lugares: ["contextos", "contexto"], repetir: ["serie"] };
const EDITAVEIS = { ...CAMPOS, nota: z.string().describe("os detalhes; substitui TUDO o que está lá. Para só pôr mais texto, use acrescentar_na_nota") };
const editarTarefa = {
  nome: "editar_tarefa",
  descricao: `Muda só os campos pedidos de uma tarefa ou anotação; null limpa o campo. A resposta diz o que saiu junto (ir para Anotações tira datas e plano). Concluir, adiar e lixo têm ferramentas próprias. ${DATAS}; com hora: "sexta 15h".`,
  entrada: z.strictObject({ id: id("da tarefa"), ...opcionais({ titulo, lista }), ...limpaveis({ ...EDITAVEIS, ...NO_PLANO }),
    acrescentar_na_nota: z.string().optional().describe("texto a pôr no fim dos detalhes, numa linha nova; o que já está lá fica"),
    repetir: repetir.nullable().optional().describe(`${repetir.description}. Vale desta em diante: null para a repetição, outra regra troca; as abertas depois desta vão para o lixo`) }),
  quantas: () => ({}),
  async preparar(app, { id: alvo, repetir: regra, acrescentar_na_nota: mais, ...args }) {
    const mudaCampos = mais !== undefined || Object.values(args).some((v) => v !== undefined);
    if (regra === undefined && !mudaCampos) erro("diga pelo menos um campo para mudar");
    if (mais !== undefined && args.nota !== undefined) erro("use nota (troca tudo) ou acrescentar_na_nota (põe no fim), não os dois");
    if (mais !== undefined && !mais.trim()) erro("diga o texto a acrescentar (acrescentar_na_nota)");
    const t = await acharTarefa(app, alvo), c = camposDoApp(app, args), nome = entreAspas(t.i.titulo), nota = String(t.i.nota || "");
    if (t.i.lista === "lixo") erro(`${nome} está no lixo; use tirar_do_lixo antes`);
    // o so item de uma lista ja esta "guardado para um dia": lista umdia nao o tira da lista dele (aplicarCampos)
    if (t.i.lista === "colecao" && c.lista === "umdia") {
      delete c.lista;
      if (!Object.keys(c).length && mais === undefined && regra === undefined) return { nada: `${nome} já é um item da lista ${nomeDaListaDe(app, alvo)}.`, ids: [alvo] };
    }
    if (t.i.lista === "colecao" && c.lista === undefined && (temData(c) || c.plano || c.escala || c.avisarAntes || regra)) erro(recusaDeItem(app, alvo, !temData(c) && !c.avisarAntes && !regra));
    if (t.i.feitoEm && (c.lista || c.hoje || c.dia || c.quando || c.sapo || regra)) erro(`${nome} está concluída; use reabrir antes de mudar a lista ou as datas`);
    if ("nota" in c && nota.length > MAX_NOTA) erro(`os detalhes de ${nome} têm ${nota.length} letras, mais do que ver_tarefa mostra, e trocar apagaria o que não se vê; use acrescentar_na_nota, ou mude no app`);
    conferirCombinacao(app, c, regra, t);
    const rep = regra === undefined ? null : prepararRepeticao(app, t, regra), mudaRepeticao = !!rep && !rep.igual;
    if (rep && rep.igual && !mudaCampos) return { nada: `${nome} ${rep.igual}.`, ids: [alvo] };
    // a anotacao que ja foi passo volta a contar para a mae: o acerto dela sai agora, nesta resposta, e nao calado na arrumacao
    const voltaAMae = !!t.mae && t.i.lista === "referencia" && !!c.lista && c.lista !== "referencia";
    // "para Um dia" a tarefa que veio de outra lista: ela volta a ser so item da lista dela (voltarASoItem), e nao vai para Um dia
    const volta = c.lista === "umdia" ? voltaParaALista(app, alvo) : null;
    if (volta && (temData(c) || c.plano || c.escala || c.avisarAntes)) erro(`${nome} volta a ser só item da lista ${volta.lista}, que não tem data nem plano; mande a lista sem eles`);
    return {
      feito: volta ? `Voltou para ${volta.lista}.` : "Tarefa mudada.",
      avisos: [...(mudaRepeticao ? rep.avisos : rep ? [`a tarefa ${rep.igual}: nisso nada mudou.`] : []),
        ...(t.repete && mudaCampos && regra !== null && !volta ? ["Nos outros campos, só esta mudou: as próximas da repetição vêm como eram (mudar todas é no app)."] : []),
        ...(volta ? volta.avisos : [])],
      custo: custo((mudaCampos ? 1 : 0) + (c.sapo ? outrosSapos(app, alvo) : 0) + (mudaRepeticao ? rep.mudancas : 0) + (voltaAMae ? 1 : 0) + (volta ? volta.mudancas : 0),
        (mudaRepeticao ? rep.lixo : 0) + (volta ? volta.lixo : 0)),
      pedidos: [...Object.keys(c).flatMap((k) => DO_APP[k] || [k]), ...(mais !== undefined ? ["nota"] : []), ...(mudaRepeticao ? DO_APP.repetir : [])],
      notaVelha: "nota" in c && nota.trim() && !String(c.nota || "").includes(nota.trim()) ? nota : "",
      // parar vem antes dos campos: em Anotações a tarefa ja nao conta como repeticao
      operar: () => chamar(app, `(id, c, x) => {
        if (x.parar) mudarRepeticao(id, null);
        if (x.mais !== null) { const nota = String(acharItem(id).nota || ""); c.nota = nota ? nota + "\\n" + x.mais : x.mais; }
        if (Object.keys(c).length) editarTarefa(id, c);
        if (x.voltaAMae) acertarMae(acharItem(id).pai);
        if (x.regra) (x.troca ? mudarRepeticao : repetirTarefa)(id, x.regra);
        return [id]; }`, alvo, c, { mais: mais ?? null, voltaAMae, parar: mudaRepeticao && regra === null, regra: mudaRepeticao ? regra : null, troca: mudaRepeticao && !!rep.existe }),
    };
  },
};

// Voltar a ser so item da lista (voltarASoItem): os passos abertos viram itens dentro dela, os concluidos perdem a mae e a
// repeticao acaba (as abertas depois desta vao para o lixo). null quando a tarefa nao veio de outra lista.
function voltaParaALista(app, alvo) {
  const v = chamar(app, `id => { const it = acharItem(id), l = listaParaQuemVaiAUmDia(it), s = serieDoItem(it);
    return l ? { lista: listaPorId(l).nome, abertos: passosAbertosDe(id).length, feitos: passosGuardadosDe(id).filter(p => p.feitoEm && contaComoPasso(p)).length,
      serie: !!s, seguintes: s ? ocorrenciasAbertas(it.serie.id).filter(o => o.id !== id && o.serie.data > it.serie.data).length : 0 } : null; }`, alvo);
  if (!v) return null;
  if (v.seguintes > LIMITES.lixoPorPedido) erro(`acima do limite por pedido: voltar para ${v.lista} mandaria para o lixo as ${v.seguintes} repetições abertas depois desta, e o máximo por pedido é ${LIMITES.lixoPorPedido}. Nada foi feito; mande antes algumas com mandar_para_o_lixo`);
  return { lista: v.lista, mudancas: 1 + v.abertos + v.feitos + (v.serie ? v.seguintes + 2 : 0), lixo: v.seguintes,
    avisos: [v.abertos ? `${plural(v.abertos, "passo aberto virou item", "passos abertos viraram itens")} dentro dela.` : "", v.serie ? "A repetição acabou." : ""].filter(Boolean) };
}

// O que uma mudanca leva junto: os passos abertos, todos os passos e a mae.
export const junto = (app, alvo) => chamar(app, "id => ({ abertos: passosAbertosDe(id).length, todos: filhosDe(id).length, mae: maeDe(acharItem(id)) ? 1 : 0 })", alvo);

const concluir = {
  nome: "concluir",
  descricao: "Marca uma tarefa ou um passo como feito. Concluir uma tarefa com passos conclui também os passos abertos; concluir o último passo conclui a tarefa. Se ela se repete, a próxima continua existindo. Para escala de plano, use concluir_escala.",
  entrada: z.strictObject({ id: id("da tarefa ou do passo") }),
  quantas: () => ({}),
  async preparar(app, { id: alvo }) {
    const { i } = await acharTarefa(app, alvo);
    if (i.lista === "lixo") erro(`${entreAspas(i.titulo)} está no lixo; use tirar_do_lixo antes`);
    if (i.lista === "colecao") erro(`${entreAspas(i.titulo)} é um item da lista ${nomeDaListaDe(app, alvo)}: para ticar, use mudar_item_da_lista com ticado: true`);
    if (i.feitoEm) return { nada: `${entreAspas(i.titulo)} já estava concluída.`, ids: [alvo] };
    if (![...COMUNS, "passo"].includes(i.lista)) erro(`${entreAspas(i.titulo)} está em ${LISTAS[i.lista]}, que não se conclui`);
    const n = junto(app, alvo);
    return { feito: "Tarefa concluída.", pedidos: ["feitoEm"], custo: custo(1 + n.abertos + n.mae), operar: () => chamar(app, "id => { concluirTarefa(id, true); return [id]; }", alvo) };
  },
};

// O que volta com uma tarefa guardada: os passos dela, a mae e os outros passos da mae.
export const doArquivo = (app, alvo) => chamar(app, `id => { const i = acharItem(id), dela = m => new Set([...PV.arquivo, ...PV.itens.values()].filter(x => x.id !== id && (x.pai === m || x.lixoCom === m)).map(x => x.id)).size;
  return dela(id) + (maeDe(i) ? 1 + dela(i.pai) : 0); }`, alvo);

const reabrir = {
  nome: "reabrir",
  descricao: "Desfaz o concluir: a tarefa volta a ficar aberta. Se ela já tinha ido para Concluídos, volta para Próximas ações. Reabrir uma tarefa com passos reabre os últimos passos concluídos. Para o que está no lixo, use tirar_do_lixo.",
  entrada: z.strictObject({ id: id("da tarefa ou do passo") }),
  quantas: () => ({}),
  async preparar(app, { id: alvo }) {
    const { i } = await acharTarefa(app, alvo);
    if (i.lista === "lixo") erro(`${entreAspas(i.titulo)} está no lixo; use tirar_do_lixo`);
    if (i.lista === "colecao") erro(`${entreAspas(i.titulo)} é um item da lista ${nomeDaListaDe(app, alvo)}: para tirar o tique, use mudar_item_da_lista com ticado: false`);
    if (!i.feitoEm) erro(`${entreAspas(i.titulo)} não está concluída`);
    // a guardada em Concluidos volta pelo caminho do Restaurar do app: so reaberta, ela ficaria escondida la
    const guardada = i.lista === "feito";
    if (guardada) await carregarArquivo(app);  // os passos dela podem estar so la
    const n = junto(app, alvo);
    return { feito: "Tarefa reaberta.", pedidos: ["feitoEm", "lista"], custo: custo(1 + (guardada ? doArquivo(app, alvo) : n.todos + n.mae)),
      operar: () => chamar(app, "(id, guardada) => { if (guardada) tirarDoLixo(id); else concluirTarefa(id, false); return [id]; }", alvo, guardada) };
  },
};

const adiar = {
  nome: "adiar",
  descricao: "Adia uma tarefa aberta: amanha (o lembrete vai para a mesma hora de amanhã; sem lembrete, o dia vira amanhã), 10min ou 1h (cria ou move o lembrete, a contar de agora). Recusa se a tarefa já está marcada para essa data ou depois. Para qualquer outra data, use editar_tarefa.",
  entrada: z.strictObject({ id: id("da tarefa"), para: z.enum(["amanha", "10min", "1h"]).describe("para quando, a contar de agora") }),
  quantas: () => ({}),
  async preparar(app, { id: alvo, para }) {
    const { i } = await acharTarefa(app, alvo);
    if (i.lista === "lixo") erro(`${entreAspas(i.titulo)} está no lixo; use tirar_do_lixo antes`);
    if (i.lista === "colecao") erro(recusaDeItem(app, alvo, false));  // o app nao chega aqui com ele (adiarTarefa nao confere)
    if (i.feitoEm) erro(`${entreAspas(i.titulo)} já está concluída`);
    if (!COMUNS.includes(i.lista)) erro(`${entreAspas(i.titulo)} está em ${LISTAS[i.lista]}, que não tem data para adiar`);
    const opcao = { amanha: "amanha", "10min": 10, "1h": 60 }[para], ms = Date.now();
    // adiar conta a partir de agora: a data que ja esta mais para a frente voltaria para tras. O dia de hoje nao trava os minutos.
    const quando = chamar(app, "(q, opcao, ms) => adiarPara(q, opcao, ms)", i.quando, opcao, ms), nova = !i.quando && opcao === "amanha" ? quando.slice(0, 10) : quando;
    const atual = i.quando || i.dia, cedo = i.quando ? i.quando >= nova : i.dia > diaDeHoje(ms) && i.dia >= nova.slice(0, 10);
    if (cedo) erro(`${entreAspas(i.titulo)} já está marcada para ${porExtenso(atual)}, e adiar (${para}) a poria em ${porExtenso(nova)}, que não é depois; para escolher a data, use editar_tarefa`);
    return { feito: "Tarefa adiada.", pedidos: ["quando", "dia"], custo: custo(1), operar: () => chamar(app, "(id, opcao, ms) => { adiarTarefa(id, opcao, ms); return [id]; }", alvo, opcao, ms) };
  },
};

// Ate 10 nomes: '"A" (id a), "B" (id b) e "C" (id c)', e o resto contado.
function nomesComIds(l) {
  const n = l.slice(0, 10).map((x) => `${entreAspas(x.titulo, 80)} (id ${x.id})`), resto = l.length - n.length;
  if (resto) return `${n.join(", ")} e mais ${resto}`;
  return n.length > 1 ? `${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}` : n[0] || "";
}
const mandarParaOLixo = {
  nome: "mandar_para_o_lixo",
  descricao: "É o \"apagar\" do app: manda tarefas, anotações ou itens de lista para o lixo, de onde voltam com tirar_do_lixo. Nada é apagado de vez. Uma tarefa leva os passos abertos; um item de lista leva os de dentro. No máximo 10 por pedido. De uma que se repete, vai só esta; para parar a repetição, use editar_tarefa com repetir: null.",
  entrada: z.strictObject({ ids: z.array(z.string().min(1)).min(1).describe("ids das tarefas ou dos itens de lista") }),
  quantas: ({ ids }) => ({ lixo: new Set(ids).size }),
  async preparar(app, args) {
    const ids = [...new Set(args.ids)], tarefas = await acharTarefas(app, ids);
    const vao = tarefas.filter((t) => t.i.lista !== "lixo"), alvos = vao.map((t) => t.i.id);
    if (!vao.length) return { nada: `${ids.length > 1 ? "todas já estavam" : `${entreAspas(tarefas[0].i.titulo)} já estava`} no lixo.`, ids };
    // O so item de uma lista vai como na tela das listas (jogarForaDaLista): com os de dentro, menos o que virou plano ou
    // processo, que fica. A tarefa vai sozinha, como sempre, e o que estava dentro dela fica na lista.
    // A ordem: a mae antes dos passos dela (ao contrario, o ultimo passo a sair concluiria a mae) e o de cima antes dos de dentro.
    const { ordem, linhas, lixo, soItens, ficaram } = chamar(app, `ids => {
      const levados = new Set(), maes = new Set(), soItens = [], ficaram = [], curto = i => ({ id: i.id, titulo: i.titulo });
      const levar = i => { levados.add(i.id); for (const p of passosAbertosDe(i.id)) levados.add(p.id); const m = maeDe(i); if (m) maes.add(m.id); };
      for (const id of ids) {
        const it = acharItem(id), l = listaDoItem(it), dentro = l ? dentroNaLista(id) : [], nome = l ? listaPorId(l).nome : "";
        levar(it);
        if (l && situacaoNaLista(it) === "item") {
          const vai = dentro.filter(f => !["plano", "processo"].includes(situacaoNaLista(f)));
          vai.forEach(levar);
          soItens.push({ id, titulo: it.titulo, lista: nome, levados: vai.map(curto), ficam: dentro.filter(f => !vai.includes(f)).map(curto) });
        } else if (dentro.length) ficaram.push({ id, titulo: it.titulo, lista: nome, ficam: dentro.map(curto) });
      }
      const temMaeAqui = id => ids.includes(acharItem(id).pai), dentroDeOutro = id => ids.some(o => o !== id && dentroNaLista(o).some(f => f.id === id));
      const peso = id => (temMaeAqui(id) ? 1 : 0) + (dentroDeOutro(id) ? 1 : 0), ficam = x => Object.assign(x, { ficam: x.ficam.filter(f => !levados.has(f.id)) });
      return { ordem: [...ids].sort((a, b) => peso(a) - peso(b)), lixo: levados.size, linhas: levados.size + [...maes].filter(m => !levados.has(m)).length,
        soItens: soItens.map(ficam), ficaram: ficaram.map(ficam).filter(x => x.ficam.length) }; }`, alvos);
    const jaEstavam = ids.length - vao.length, todosItens = soItens.length === alvos.length;
    return {
      feito: alvos.length === 1 ? (todosItens ? `Item da lista ${entreAspas(soItens[0].lista, 80)} foi para o lixo.` : "Tarefa foi para o lixo.")
        : `${alvos.length} ${todosItens ? "itens" : soItens.length ? "itens e tarefas" : "tarefas"} foram para o lixo.`,
      avisos: [jaEstavam ? `${plural(jaEstavam, "já estava", "já estavam")} no lixo.` : "", vao.some((t) => t.repete) ? "A repetição continua: só esta vez foi para o lixo." : "",
        ...soItens.flatMap((x) => [x.levados.length ? `${entreAspas(x.titulo, 80)} levou junto ${plural(x.levados.length, "item de dentro", "itens de dentro")}: ${nomesComIds(x.levados)}.` : "",
          x.ficam.length ? `Ficaram na lista ${entreAspas(x.lista, 80)}, porque viraram plano ou processo: ${nomesComIds(x.ficam)}.` : ""]),
        ...ficaram.map((x) => `Ficaram na lista ${entreAspas(x.lista, 80)} os que estavam dentro de ${entreAspas(x.titulo, 80)}: ${nomesComIds(x.ficam)}.`)].filter(Boolean),
      pedidos: ["lista"],
      custo: custo(linhas, lixo),
      // o passo (ou o item de dentro) que ja foi com o de cima saiu da memoria do app (acharItem nao o acha) e nao vai de novo
      operar: () => chamar(app, `(ordem, alvos) => { for (const id of ordem) { const i = acharItem(id); if (!i || i.lista === "lixo") continue;
        if (listaDoItem(i) && situacaoNaLista(i) === "item") jogarForaDaLista(id); else mandarParaOLixo(id); } return alvos; }`, ordem, alvos),
    };
  },
};

const tirarDoLixo = {
  nome: "tirar_do_lixo",
  descricao: "Traz de volta o que está no lixo, aberto e com os passos e os itens de dentro que foram junto. O item de uma lista volta para ela, se ela ainda existe; o resto volta como tarefa em Próximas ações, mesmo o que era Anotação; para pôr na lista de antes, use editar_tarefa depois. Use listar com lista \"lixo\", ou buscar, para achar o id.",
  entrada: z.strictObject({ id: id("da tarefa no lixo") }),
  quantas: () => ({}),
  async preparar(app, { id: alvo }) {
    const { i } = await acharTarefa(app, alvo);
    if (i.lista !== "lixo") erro(`${entreAspas(i.titulo)} não está no lixo; está em ${LISTAS[i.lista]}`);
    const lista = chamar(app, "id => { const l = listaDeVoltaDoLixo(acharItem(id)); return l ? listaPorId(l).nome : ''; }", alvo);
    return { feito: lista ? `De volta na lista ${entreAspas(lista, 80)}.` : "Tarefa de volta em Próximas ações.", pedidos: ["lista", "feitoEm"], custo: custo(1 + doArquivo(app, alvo)),
      operar: () => chamar(app, "id => { tirarDoLixo(id); return [id]; }", alvo) };
  },
};

/* ---------- passos ---------- */
async function conferirMae(app, alvo) {
  const t = await acharTarefa(app, alvo), { i } = t;
  if (i.lista === "lixo") erro(`${entreAspas(i.titulo)} está no lixo; use tirar_do_lixo antes`);
  if (i.feitoEm) erro(`${entreAspas(i.titulo)} está concluída; use reabrir antes`);
  if (t.mae) erro(`${entreAspas(i.titulo)} já é um passo de ${entreAspas(t.mae.titulo)}, e um passo não tem passos; use a tarefa-mãe (id ${t.mae.id})`);
  if (!COMUNS.includes(i.lista)) erro(`${entreAspas(i.titulo)} está em ${LISTAS[i.lista]}, que não tem passos`);
}
const criarPasso = {
  nome: "criar_passo",
  descricao: "Cria um passo no fim da lista de passos de uma tarefa aberta (a mãe). No Hoje, o passo da vez aparece no lugar da mãe. Para dar data ou detalhes ao passo, use editar_tarefa com o id dele; para mudar a ordem, ordenar_passos.",
  entrada: z.strictObject({ mae: id("da tarefa que vai ganhar o passo"), titulo }),
  quantas: () => ({ criadas: 1 }),
  async preparar(app, args) {
    if (!umaLinha(args.titulo)) erro("o título do passo não pode ficar vazio");
    await conferirMae(app, args.mae);
    return { feito: "Passo criado.", custo: custo(1), operar: () => chamar(app, "(mae, titulo) => [criarPasso(mae, titulo).id]", args.mae, semQuebras(args.titulo)) };
  },
};

const ordenarPassos = {
  nome: "ordenar_passos",
  descricao: "Põe os passos de uma tarefa na ordem dada. Mande os ids de TODOS os passos dela, feitos e abertos, do primeiro ao último (ver_tarefa mostra). O primeiro aberto vira o passo da vez.",
  entrada: z.strictObject({ mae: id("da tarefa que tem os passos"), ids: z.array(z.string().min(1)).min(1).describe("ids de todos os passos, na nova ordem") }),
  quantas: () => ({}),
  async preparar(app, { mae, ids }) {
    await conferirMae(app, mae);
    const passos = chamar(app, "mae => filhosDe(mae).map(f => ({ id: f.id, titulo: f.titulo, ordem: f.ordem }))", mae);
    if (ids.length !== passos.length || new Set(ids).size !== ids.length || !passos.every((p) => ids.includes(p.id)))
      erro(passos.length ? `a lista precisa ter cada passo da tarefa uma vez; são eles: ${passos.map((p) => `${entreAspas(p.titulo, 60)} (id ${p.id})`).join(", ")}` : "essa tarefa não tem passos");
    const mudam = ids.filter((x, n) => passos.find((p) => p.id === x).ordem !== n).length;
    if (!mudam) return { nada: "os passos já estavam nessa ordem.", ids };
    return { feito: "Passos na nova ordem.", custo: custo(mudam), operar: () => chamar(app, "(mae, ids) => { ordenarPassos(mae, ids); return ids; }", mae, ids) };
  },
};

/* ---------- planos ---------- */
const escalas = z.array(z.strictObject({
  nome: z.string().describe("nome da escala"),
  data: z.string().optional().describe("até quando, só o dia"),
  tarefas: z.array(z.strictObject({ titulo, ...opcionais({ ...CAMPOS, repetir }) })).optional().describe("tarefas da escala; vão para Próximas ações"),
}));
const tarefasDe = (l) => (l || []).flatMap((e) => e.tarefas || []);
// As escalas prontas para o app, com cada tarefa conferida: uma data ou um campo errado recusa o pedido inteiro.
function prepararEscalas(app, pedidas) {
  if (tarefasDe(pedidas).filter((t) => t.sapo).length > 1) erro("só uma tarefa pode ser o sapo do dia");
  return (pedidas || []).map((e) => ({
    nome: semQuebras(e.nome) || erro("a escala precisa de um nome"),
    data: e.data === undefined ? null : diaSemHora(e.data, "data"),
    tarefas: (e.tarefas || []).map(({ repetir: regra, ...t }) => {
      try {
        const campos = camposDoApp(app, t);
        conferirCombinacao(app, campos, regra, null);  // antes de gravar: a recusa no meio deixaria o plano pela metade
        return { campos, regra: regra || null };
      } catch (x) { throw new Error(`na tarefa ${entreAspas(t.titulo, 80)}: ${x.message}`); }
    }),
  }));
}
function custoDasTarefas(app, pedidas) {
  const l = tarefasDe(pedidas);
  return l.length + l.filter((t) => t.repetir).length * DA_REPETICAO + (l.some((t) => t.sapo) ? outrosSapos(app) : 0);
}

// O item de lista de onde o plano nasce (a_partir_de): so o que ainda e so item ou tarefa, aberto e fora de outro plano.
// `dentro`: os itens logo dentro dele que viram passos (itensQueViramPassos), na ordem da lista.
const VIROU = { plano: "plano de voo", processo: "processo", anotacao: "anotação" };
async function itemDeOrigem(app, alvo) {
  const t = await acharTarefa(app, alvo), nome = entreAspas(t.i.titulo);
  const o = chamar(app, `id => { const it = acharItem(id), l = listaDoItem(it);
    return l ? { lista: listaPorId(l).nome, sit: situacaoNaLista(it), dentro: itensQueViramPassos(id).length } : null; }`, alvo);
  if (!o) erro(`${nome} não está em nenhuma lista; a_partir_de vale para um item de lista (ver_lista mostra os ids)`);
  if (VIROU[o.sit]) erro(`${nome} já virou ${VIROU[o.sit]}`);
  if (t.i.feitoEm) erro(`${nome} está ${o.sit === "item" ? "ticado" : "concluída"}; tire o tique antes (mudar_item_da_lista com ticado: false)`);
  if (t.plano) erro(`${nome} está no plano ${entreAspas(t.plano.destino, 80)} (id ${t.plano.id}); tire do plano antes (por_tarefa_no_plano com plano: null)`);
  return { id: alvo, titulo: t.i.titulo, lista: o.lista, dentro: o.dentro };
}
const criarPlano = {
  nome: "criar_plano",
  descricao: `Cria um plano de voo já em voo: o destino (aonde chegar), as escalas (etapas, na ordem) e as tarefas de cada escala; com a_partir_de, nasce de um item de lista. No máximo 30 tarefas por pedido. Mostre o plano ao dono antes. ${DATAS}; lembrete com hora: "sexta 15h".`,
  entrada: z.strictObject({ destino: z.string().describe("aonde chegar"), porque: z.string().optional().describe("por que vale a pena"),
    data: z.string().optional().describe("estimativa de chegada, só o dia"), escalas: escalas.optional().describe("as etapas, na ordem"),
    a_partir_de: z.string().min(1).optional().describe("id de um item de lista (ver_lista mostra): ele vira este plano e continua na lista, com a marca"),
    levar_dentro: z.boolean().optional().describe("com a_partir_de: true (o padrão) leva os itens logo dentro dele como passos da primeira escala; false os deixa onde estão") }),
  quantas: (args) => ({ criadas: tarefasDe(args.escalas).length }),
  async preparar(app, args) {
    const plano = { destino: semQuebras(args.destino) || erro("o plano precisa de um destino"), porque: args.porque, data: args.data === undefined ? null : diaSemHora(args.data, "data") };
    if (args.levar_dentro !== undefined && args.a_partir_de === undefined) erro("levar_dentro só vale com a_partir_de");
    const prontas = prepararEscalas(app, args.escalas);
    const origem = args.a_partir_de === undefined ? null : await itemDeOrigem(app, args.a_partir_de), levar = !!origem && args.levar_dentro !== false;
    const passos = levar ? origem.dentro : 0;
    return {
      feito: origem ? `Plano criado, em voo, a partir de ${entreAspas(origem.titulo)} (lista ${origem.lista})${passos ? `; ${plural(passos, "item de dentro virou passo", "itens de dentro viraram passos")}` : ""}.`
        : "Plano criado, em voo.",
      custo: custo(1 + custoDasTarefas(app, args.escalas) + (origem ? 1 + passos : 0)),
      // o plano nasce com a origem (uma gravacao so); depois o item vai para ele e os de dentro viram passos (levarItemParaOPlano)
      operar: () => chamar(app, `(plano, escalas, origem, levar) => {
        const r = criarPlanoCompleto(Object.assign(plano, { origem, escalas: escalas.map(e => ({ nome: e.nome, data: e.data, tarefas: e.tarefas.map(t => t.campos) })) }));
        escalas.flatMap(e => e.tarefas).forEach((t, k) => { if (t.regra) repetirTarefa(r.tarefas[k].id, t.regra); });
        const ids = [r.plano.id, ...r.tarefas.map(t => t.id)];
        if (origem) { const v = levarItemParaOPlano(r.plano, origem, levar); if (v.item) ids.push(v.item.id); ids.push(...v.passos.map(p => p.id)); }
        return ids; }`, plano, prontas, origem ? origem.id : null, levar),
    };
  },
};

const editarPlano = {
  nome: "editar_plano",
  descricao: `Muda o destino, o porquê ou a estimativa de um plano, renomeia escalas (renomear: id da escala → nome novo) e acrescenta escalas no fim, já com tarefas se quiser. Só muda o que for pedido; null limpa o porquê ou a data. ${DATAS}.`,
  entrada: z.strictObject({ id: id("do plano"), destino: z.string().optional().describe("o novo destino (aonde chegar)"), porque: z.string().nullable().optional().describe("por que vale a pena; troca o texto todo"),
    data: z.string().nullable().optional().describe("estimativa de chegada, só o dia"), novas_escalas: escalas.optional().describe("escalas a acrescentar no fim"),
    renomear: z.record(z.string(), z.string()).optional().describe("id da escala → nome novo") }),
  quantas: (args) => ({ criadas: tarefasDe(args.novas_escalas).length }),
  preparar(app, args) {
    const p = acharPlano(app, args.id), nomes = Object.entries(args.renomear || {}), muda = {};
    if (args.destino !== undefined) muda.destino = semQuebras(args.destino) || erro("o destino não pode ficar vazio");
    if (args.porque !== undefined) muda.porque = args.porque;
    if (args.data !== undefined) muda.data = args.data === null ? null : diaSemHora(args.data, "data");
    for (const [escala, nome] of nomes) { acharEscala(p, escala); if (!umaLinha(nome)) erro("o nome da escala não pode ficar vazio"); }
    if (nomes.length) muda.renomear = Object.fromEntries(nomes.map(([escala, nome]) => [escala, semQuebras(nome)]));
    const novas = prepararEscalas(app, args.novas_escalas), mudaDados = Object.keys(muda).length > 0;
    if (!mudaDados && !novas.length) erro("diga pelo menos um campo para mudar");
    if (tarefasDe(novas).length && p.estado !== "em_voo") erro(`${planoParado(p)}; só dá para pôr tarefa num plano em voo`);
    return {
      feito: "Plano mudado.",
      custo: custo((mudaDados ? 1 : 0) + (novas.length ? 1 : 0) + custoDasTarefas(app, args.novas_escalas)),
      operar: () => chamar(app, `(id, muda, novas) => {
        const ids = [id];
        if (Object.keys(muda).length) editarPlano(id, muda);
        if (novas.length) mudarPlanoDados(id, p => { for (const e of novas) { e.id = novoId(); p.escalas.push(Object.assign({ id: e.id, nome: e.nome, feita: false }, e.data ? { data: e.data } : {})); } });
        for (const e of novas) for (const t of e.tarefas) {
          const it = criarTarefa(Object.assign({}, t.campos, { lista: "proximas", plano: id, escala: e.id }));
          if (t.regra) repetirTarefa(it.id, t.regra);
          ids.push(it.id);
        }
        return ids; }`, args.id, muda, novas),
    };
  },
};

const concluirEscala = {
  nome: "concluir_escala",
  descricao: "Marca uma escala (etapa) de um plano como feita, ou a reabre com feita: false. As tarefas da escala não são concluídas junto: a resposta avisa se alguma ficou aberta. Pousar o plano (terminar) é só no app. Os ids estão em ver_plano.",
  entrada: z.strictObject({ plano: id("do plano"), escala: id("da escala"), feita: z.boolean().default(true).describe("true conclui; false reabre") }),
  quantas: () => ({}),
  preparar(app, { plano, escala, feita }) {
    const p = acharPlano(app, plano), e = acharEscala(p, escala);
    if (p.estado !== "em_voo") erro(`${planoParado(p)}; só dá para mudar a escala de um plano em voo`);
    if (!!e.feita === feita) return { nada: `a escala ${entreAspas(e.nome, 80)} já estava ${feita ? "concluída" : "aberta"}.`, planos: [plano] };
    const x = chamar(app, `(p, e) => { const plano = PV.planos.get(p);
      return { falta: textoDoQueFalta(faltaNaEscala(plano, e)), ultima: plano.escalas.every(y => y.feita || y.id === e), depois: passosAbertos(p, e).filter(i => i.depois).length }; }`, plano, escala);
    return {
      feito: feita ? "Escala concluída." : "Escala reaberta.",
      avisos: feita ? [x.falta, x.ultima ? "Era a última escala; pousar o plano é no app." : ""].filter(Boolean) : [],
      custo: custo(1 + (feita ? 0 : x.depois)),
      operar: () => chamar(app, "(p, e, feita) => { marcarEscala(p, e, feita); return [p]; }", plano, escala, feita),
    };
  },
};

const porTarefaNoPlano = {
  nome: "por_tarefa_no_plano",
  descricao: "Põe uma tarefa que já existe num plano, na escala dada; sem escala, ela fica solta no plano. Também troca de plano ou de escala; plano: null tira a tarefa do plano. Os ids estão em ver_planos e ver_plano. Não vale para Anotações.",
  entrada: z.strictObject({ id: id("da tarefa"), plano: z.string().min(1).nullable().describe("id do plano; null tira do plano"), escala: z.string().min(1).optional().describe("id da escala") }),
  quantas: () => ({}),
  async preparar(app, { id: alvo, plano, escala }) {
    const t = await acharTarefa(app, alvo);
    if (t.i.lista === "lixo") erro(`${entreAspas(t.i.titulo)} está no lixo; use tirar_do_lixo antes`);
    if (t.i.lista === "colecao" && plano) erro(recusaDeItem(app, alvo, true));
    if (!plano && escala) erro("para escolher a escala, diga também o plano");
    if (!plano && !t.i.plano) return { nada: `${entreAspas(t.i.titulo)} não estava em nenhum plano.`, ids: [alvo] };
    conferirCombinacao(app, { plano, escala }, null, t);
    return { feito: plano ? "Tarefa posta no plano." : "Tarefa fora do plano.", pedidos: ["plano", "escala"], custo: custo(1), operar: () => chamar(app, "(id, p, e) => { porNoPlano(id, p, e); return [id]; }", alvo, plano, escala) };
  },
};

/* ---------- com IA ---------- */
const ACOES_IA = { marcar: ["agente", "link", "pedido"], mandei: ["agente", "link"], pronto: [], aprovar: [], ajustes: ["texto"], tirar: [] };
const FILA_IA = { mandar: "Para mandar", com: "Com o agente", revisar: "Para revisar" };
const DE_ONDE = { mandei: ["mandar"], pronto: ["com"], aprovar: ["revisar"], ajustes: ["revisar", "com"] };
const FEITO_IA = { marcar: "Tarefa marcada para IA.", mandei: "Tarefa com o agente.", pronto: "Tarefa para revisar.", aprovar: "Trabalho aprovado e tarefa concluída.",
  ajustes: "Ajustes pedidos; a tarefa voltou para o agente.", tirar: "A tarefa não está mais com IA." };
const mudarEstadoIa = {
  nome: "mudar_estado_ia",
  descricao: "Move uma tarefa na aba Com IA. Ordem: marcar (Para mandar), mandei (Com o agente; precisa do agente), pronto (Para revisar) e aprovar (conclui a tarefa) ou ajustes (volta ao agente; precisa do texto). tirar: deixa de ser tarefa de IA. Aprovar é decisão do dono: só quando ele pedir.",
  entrada: z.strictObject({ id: id("da tarefa"), acao: z.enum(Object.keys(ACOES_IA)).describe("o próximo estado: marcar, mandei, pronto, aprovar, ajustes ou tirar"), agente: z.string().optional().describe("nome do agente (marcar, mandei)"),
    link: z.string().optional().describe("link da conversa (marcar, mandei)"), pedido: z.string().optional().describe("o pedido ao agente (marcar); sem ele, vale o título e os detalhes"),
    texto: z.string().optional().describe("o que ajustar (ajustes)") }),
  quantas: () => ({}),
  async preparar(app, { id: alvo, acao, ...dados }) {
    const sobra = Object.keys(dados).find((k) => dados[k] !== undefined && !ACOES_IA[acao].includes(k));
    if (sobra) erro(`o campo "${sobra}" não vale para a ação ${acao}; vale para ${Object.keys(ACOES_IA).filter((a) => ACOES_IA[a].includes(sobra)).join(" e ")}`);
    const { i } = await acharTarefa(app, alvo), nome = entreAspas(i.titulo), ia = i.ia || null;
    if (i.lista === "lixo") erro(`${nome} está no lixo; use tirar_do_lixo antes`);
    if (acao === "marcar" ? ia : !ia) erro(ia ? `${nome} já está com IA, em ${FILA_IA[ia.estado]}` : `${nome} não está com IA; use a ação marcar antes`);
    if (acao !== "tirar") {
      if (i.feitoEm) erro(`${nome} está concluída; use reabrir antes`);
      if (!["proximas", "aguardando"].includes(i.lista)) erro(`${nome} está em ${LISTAS[i.lista]}; com IA, só o que está em Próximas ações ou Aguardando`);
    }
    if (DE_ONDE[acao] && !DE_ONDE[acao].includes(ia.estado)) erro(`${nome} está em ${FILA_IA[ia.estado]}; a ação ${acao} só vale em ${DE_ONDE[acao].map((e) => FILA_IA[e]).join(" ou ")}`);
    if (acao === "mandei" && !umaLinha(dados.agente ?? ia.agente)) erro("diga para qual agente foi (campo agente)");
    if (acao === "ajustes" && !umaLinha(dados.texto)) erro("diga o que ajustar (campo texto)");
    const n = junto(app, alvo);
    return { feito: FEITO_IA[acao], pedidos: acao === "aprovar" ? ["ia", "feitoEm"] : ["ia"], custo: custo(acao === "aprovar" ? 1 + n.abertos + n.mae : 1),
      operar: () => chamar(app, "(id, acao, dados) => { mudarIa(id, acao, dados); return [id]; }", alvo, acao, dados) };
  },
};

export const DE_MEXER = [criarTarefa, editarTarefa, concluir, reabrir, adiar, mandarParaOLixo, tirarDoLixo, criarPasso, ordenarPassos, criarPlano, editarPlano, concluirEscala, porTarefaNoPlano, mudarEstadoIa];
