// As ferramentas das listas (Um dia, Filmes, Ideias...). Ler: ver_listas e ver_lista. Mexer: guardar_na_lista,
// mudar_item_da_lista, item_vira_tarefa, criar_lista e editar_lista, com as mesmas regras das de ferramentas-mexer.mjs
// (quantas, preparar, operar). Cada uma chama as acoes sem tela de src/listas-acoes.js, as mesmas da tela das listas.
// Apagar uma lista fica so no app. O item vai para o lixo por mandar_para_o_lixo e vira plano por criar_plano (a_partir_de).
// A IA guarda pelo id ou pelo nome da lista; o titulo que comeca com o nome de uma lista nao e levado para ela aqui.
import { z } from "zod";
import { quandoDe } from "./datas.mjs";
import { acharTarefa, carregarArquivo, chamar, data, DATAS } from "./ferramentas-ler.mjs";
import { custo, doArquivo, erro, junto } from "./ferramentas-mexer.mjs";
import { entreAspas, juntar, MAX_NOTA, plural, semQuebras, umaLinha } from "./texto.mjs";

const MAX_ITENS = 20;
const id = (de) => z.string().min(1).describe(`id ${de}`);
const LISTA = z.string().min(1).describe("a lista, pelo nome ou pelo id (ver_listas mostra); acento e maiúscula não importam");
const FORMATO = z.enum(["lista", "tick", "quadro", "arvore"]).describe("o jeito de ver: lista, tick (com a caixa de ticar), quadro (kanban) ou arvore (organograma); os itens não mudam");
const RELEMBRAR = z.boolean().describe("true: os itens dela voltam no Hoje como lembrança, 2 de cada vez no total, trocando a cada abertura do app; false desliga");
const NOME_DA_LISTA = z.string().describe("o nome da lista, até 60 letras, diferente das outras");
const VIROU = { tarefa: "tarefa", plano: "plano de voo", processo: "processo", anotacao: "anotação" };

/* ---------- a lista ---------- */
// A lista pelo id ou pelo nome, comparado como o app compara (laChaveDoNome: sem acento, maiuscula nem espaco a mais).
export function acharLista(app, pedido) {
  const { achada, nomes } = chamar(app, `p => { const l = listasCompletas(), k = laChaveDoNome(p);
    return { achada: l.find(x => x.id === p) || l.find(x => laChaveDoNome(x.nome) === k) || null, nomes: l.map(x => x.nome) }; }`, pedido);
  if (!achada) erro(`não achei a lista ${entreAspas(pedido, 60)}; as que existem: ${nomes.map((n) => entreAspas(n, 60)).join(", ")}`);
  return achada;
}
const colunasFaladas = (cols) => cols.map((c, k) => `${entreAspas(c.nome, 60)} (id ${c.id}${k === cols.length - 1 ? ", a dos feitos" : ""})`).join(", ");
// '"Filmes" · id f · formato quadro · relembrar desligado'
const sobreALista = (L) => [entreAspas(L.nome, 80), `id ${L.id}`, `formato ${L.ver}`, `relembrar ${L.relembrar ? "ligado" : "desligado"}`].join(" · ");
const quantos = (total, ticados) => plural(total, "item", "itens") + (ticados ? `, ${plural(ticados, "ticado", "ticados")}` : "");
// A lista como o app le o valor que o banco guardou na configuracao (listasCompletas), numa linha com as colunas.
function linhasDaLista(app, cfg, listaId) {
  const L = chamar(app, `(id, v) => { const salvo = PV.cfg; PV.cfg = { ["lista." + id]: v };
    try { return listaPorId(id); } finally { PV.cfg = salvo; } }`, listaId, cfg["lista." + listaId] ?? null);
  if (!L) return [`A lista (id ${listaId}) não aparece no banco depois de gravar; outro aparelho pode ter apagado.`];
  return [`- ${sobreALista(L)} · colunas: ${colunasFaladas(L.colunas)}`];
}

/* ---------- ler ---------- */
const verListas = {
  nome: "ver_listas",
  descricao: "Mostra as listas do dono (Um dia, Filmes, Ideias...) na ordem do app: o id, o formato, se o relembrar está ligado e quantos itens têm. Use para achar a lista antes de ver_lista, guardar_na_lista ou editar_lista.",
  entrada: z.strictObject({}),
  ler(app) {
    const l = chamar(app, "() => listasCompletas().map(L => { const its = itensDaLista(L.id); return { L, total: its.length, ticados: its.filter(ticadoNaLista).length }; })");
    return juntar([`${plural(l.length, "lista", "listas")}.`, ...l.map((x) => `- ${sobreALista(x.L)} · ${x.total ? quantos(x.total, x.ticados) : "vazia"}`)]);
  },
};

const verLista = {
  nome: "ver_lista",
  descricao: "Mostra os itens de uma lista na ordem do app, cada um com o id, a coluna do quadro, se está ticado e a marca do que virou (tarefa, plano de voo...). Os de dentro vêm recuados, abaixo do de cima. Os ticados ficam escondidos e contados; ticados: true os mostra. Use antes de mudar um item.",
  entrada: z.strictObject({ lista: LISTA, ticados: z.boolean().optional().describe("true mostra também os ticados; sem ele, ficam escondidos e contados") }),
  ler(app, { lista, ticados: todos = false }) {
    const L = acharLista(app, lista);
    // o ticado so se esconde com tudo o que esta dentro dele: um aberto la dentro o mantem, para a arvore continuar certa
    const r = chamar(app, `(id, todos) => { const L = listaPorId(id), arv = listaArvore(id), linhas = [], todosOs = [...arv.nos.values()].map(n => n.it);
      let escondidos = 0;
      const coluna = it => (L.colunas.find(c => c.id === colunaMostrada(it, L)) || {}).nome || "";
      const aberto = n => !ticadoNaLista(n.it) || n.filhos.some(aberto), contar = n => 1 + n.filhos.reduce((s, f) => s + contar(f), 0);
      const descer = nos => { for (const n of nos) {
        if (!todos && !aberto(n)) { escondidos += contar(n); continue; }
        linhas.push({ id: n.it.id, titulo: n.it.titulo, nivel: n.nivel, coluna: coluna(n.it), ticado: ticadoNaLista(n.it), marca: marcaNaLista(n.it) });
        descer(n.filhos);
      } };
      descer(arv.raizes);
      return { linhas, escondidos, total: todosOs.length, ticados: todosOs.filter(ticadoNaLista).length }; }`, L.id, todos);
    const cabeca = [`Lista ${sobreALista(L)}${r.total ? ` · ${quantos(r.total, r.ticados)}.` : ": nada guardado ainda."}`, `Colunas: ${colunasFaladas(L.colunas)}.`];
    if (r.escondidos) cabeca.push(`${plural(r.escondidos, "ticado escondido", "ticados escondidos")}; para ver, ticados: true.`);
    if (r.linhas.some((x) => x.nivel)) cabeca.push("Os de dentro vêm recuados, logo abaixo do item de cima.");
    const linha = (x) => `${"  ".repeat(x.nivel)}- ${[entreAspas(x.titulo), `id ${x.id}`, `coluna ${entreAspas(x.coluna, 60)}`, x.ticado ? "ticado" : "", x.marca].filter(Boolean).join(" · ")}`;
    return juntar([...cabeca, ...r.linhas.map(linha)]);
  },
};

/* ---------- guardar ---------- */
const guardarNaLista = {
  nome: "guardar_na_lista",
  descricao: `Guarda itens novos numa lista (Filmes, Ideias, Um dia...), no fim dela, como só item: sem data, fora do Hoje. Até ${MAX_ITENS} por pedido. dentro_de põe o item dentro de outro da mesma lista (ver_lista mostra os ids). Para dar data depois, use item_vira_tarefa.`,
  entrada: z.strictObject({ lista: LISTA,
    itens: z.array(z.strictObject({ titulo: z.string().describe("o texto do item, numa linha"), nota: z.string().optional().describe("os detalhes, texto livre"),
      dentro_de: z.string().min(1).optional().describe("id de um item da mesma lista, para ficar dentro dele") }))
      .min(1, "diga pelo menos um item").max(MAX_ITENS, `no máximo ${MAX_ITENS} itens por pedido; divida em pedidos menores`).describe("os itens, na ordem em que entram") }),
  quantas: ({ itens }) => ({ criadas: itens.length }),
  preparar(app, { lista, itens }) {
    const L = acharLista(app, lista);
    itens.forEach((x, k) => { if (!umaLinha(x.titulo)) erro(`o item ${k + 1} está sem título`); });
    const dentros = [...new Set(itens.map((x) => x.dentro_de).filter(Boolean))];
    const onde = chamar(app, `(l, ids) => { const arv = listaArvore(l); return ids.map(id => { const no = arv.nos.get(id); return !no ? "fora" : no.nivel + 1 >= LISTA_NIVEIS_MAX ? "fundo" : ""; }); }`, L.id, dentros);
    dentros.forEach((d, k) => {
      if (onde[k] === "fora") erro(`${entreAspas(d, 60)} não é um item da lista ${entreAspas(L.nome, 80)}; ver_lista mostra os ids`);
      if (onde[k] === "fundo") erro(`dentro de ${entreAspas(d, 60)} não cabe mais um nível: são no máximo 5 níveis de item dentro de item`);
    });
    // so o titulo, a nota e o de cima: fotos e anexos nao vem pelo MCP
    const novos = itens.map((x) => ({ titulo: x.titulo, nota: x.nota ?? "", dentroDe: x.dentro_de ?? null }));
    return {
      feito: `Guardei ${plural(itens.length, "item", "itens")} em ${entreAspas(L.nome, 80)}.`,
      custo: custo(itens.length),
      operar: () => chamar(app, "(l, novos) => guardarNaLista(l, novos).itens.map(i => i.id)", L.id, novos),
    };
  },
};

/* ---------- mudar um item ---------- */
// O que ticar ou destica custa: o so item e uma linha; a tarefa conclui pela funcao do app (os passos abertos e a mae) ou,
// ja guardada em Concluidos, volta pelo Restaurar (o arquivo e lido antes, como no reabrir).
async function custoDoTique(app, alvo, tica, listaId) {
  const comoItem = chamar(app, "(id, l) => { const it = acharItem(id); return it.lista === 'colecao' || (it.lista === LISTA_UMDIA && l !== LISTA_UMDIA); }", alvo, listaId);
  if (comoItem) return 1;
  const guardada = !tica && chamar(app, "id => acharItem(id).lista === 'feito'", alvo);
  if (guardada) { await carregarArquivo(app); return 1 + doArquivo(app, alvo); }
  const n = junto(app, alvo);
  return 1 + n.todos + n.mae;
}

const mudarItemDaLista = {
  nome: "mudar_item_da_lista",
  descricao: "Muda um item de lista: o texto, a coluna do quadro (a última tica), o tique, quem o contém (dentro_de), a ordem (antes_de) ou a lista (leva os de dentro junto). Só muda o que for pedido. Num item que virou tarefa, ticar conclui a tarefa; o que virou plano fica ticado quando o plano pousar. Os ids estão em ver_lista.",
  entrada: z.strictObject({ id: id("do item"), titulo: z.string().optional().describe("o novo texto do item"), nota: z.string().optional().describe("os detalhes; substitui tudo o que está lá"),
    coluna: z.string().min(1).optional().describe("a coluna do quadro, pelo nome ou id; a última tica o item, sair dela tira o tique"),
    ticado: z.boolean().optional().describe("true tica, false tira o tique"),
    dentro_de: z.string().min(1).nullable().optional().describe("id do item da mesma lista que vai contê-lo; null o tira de dentro e o põe no primeiro nível"),
    antes_de: z.string().min(1).nullable().optional().describe("id do item do mesmo nível que fica logo depois dele; null o põe no fim"),
    lista: z.string().min(1).optional().describe("outra lista, pelo nome ou id: ele vai para o fim dela, com os de dentro") }),
  quantas: () => ({}),
  async preparar(app, { id: alvo, titulo, nota, coluna, ticado, dentro_de: dentroDe, antes_de: antesDe, lista }) {
    if ([titulo, nota, coluna, ticado, dentroDe, antesDe, lista].every((v) => v === undefined)) erro("diga pelo menos um campo para mudar");
    if (coluna !== undefined && ticado !== undefined) erro("use coluna ou ticado, não os dois: a última coluna já tica o item");
    if (lista !== undefined && [coluna, dentroDe, antesDe].some((v) => v !== undefined)) erro("mudar de lista vai sem coluna, dentro_de e antes_de: ele entra no fim da outra lista; ajuste depois, num pedido só para isso");
    if (titulo !== undefined && !umaLinha(titulo)) erro("o título não pode ficar vazio");
    const t = await acharTarefa(app, alvo), nome = entreAspas(t.i.titulo);
    if (t.i.lista === "lixo") erro(`${nome} está no lixo; use tirar_do_lixo antes`);
    const x = chamar(app, `(id, c) => { const it = acharItem(id), l = listaDoItem(it);
      if (!l) return null;
      const L = listaPorId(l), arv = listaArvore(l), sit = situacaoNaLista(it), k = laChaveDoNome;
      return { L, sit, naoTica: LA_NAO_TICA[sit] || "", ticado: ticadoNaLista(it), coluna: colunaMostrada(it, L), pai: arv.pai.get(id) || null, dentro: dentroNaLista(id).length,
        col: c === null ? null : L.colunas.find(x => x.id === c) || L.colunas.find(x => k(x.nome) === k(c)) || null }; }`, alvo, coluna ?? null);
    if (!x) erro(`${nome} não está em nenhuma lista; use editar_tarefa`);
    const naLista = entreAspas(x.L.nome, 80), naoTica = () => erro(`${nome} virou ${VIROU[x.sit]}. ${x.naoTica}`);

    // o texto, pela edicao de sempre (editarTarefa): so o que muda
    const texto = {}, notaAntes = String(t.i.nota || "");
    if (titulo !== undefined && semQuebras(titulo) !== t.i.titulo) texto.titulo = titulo;
    if (nota !== undefined && nota.trim() !== notaAntes.trim()) {
      if (notaAntes.length > MAX_NOTA) erro(`os detalhes de ${nome} têm ${notaAntes.length} letras, mais do que ver_tarefa mostra, e trocar apagaria o que não se vê; mude no app`);
      texto.nota = nota;
    }
    // a coluna e o tique: a ultima coluna tica, sair dela destica (moverNaLista); o ticado sozinho e ticarItemDaLista
    const mover = {};
    let tica = null, ticaPelaColuna = null;
    if (coluna !== undefined) {
      const cols = x.L.colunas;
      if (!x.col) erro(`não achei a coluna ${entreAspas(coluna, 60)} em ${naLista}; as que existem: ${colunasFaladas(cols)}`);
      const ultima = x.col.id === cols[cols.length - 1].id;
      if (ultima ? !x.ticado : x.ticado) { if (x.naoTica) naoTica(); ticaPelaColuna = ultima; }
      if (ticaPelaColuna !== null || (!ultima && x.col.id !== x.coluna)) mover.coluna = x.col.id;
    }
    if (ticado !== undefined && ticado !== x.ticado) { if (x.naoTica) naoTica(); tica = ticado; }
    // quem o contem e a ordem: as mesmas contas da tela (podeFicarDentro, ordemListaAoSoltar)
    if (dentroDe !== undefined && (dentroDe || null) !== x.pai) {
      const motivo = chamar(app, "(id, de) => podeFicarDentro(id, de)", alvo, dentroDe);
      if (motivo) erro(motivo);
      mover.dentroDe = dentroDe;
    }
    if (antesDe !== undefined) {
      const { irmaos, mexe } = chamar(app, `(l, id, pai, antes, trocaDePai) => { const arv = listaArvore(l), irmaos = (pai ? arv.nos.get(pai).filhos : arv.raizes).map(n => n.it);
        return { irmaos: irmaos.filter(i => i.id !== id).map(i => ({ id: i.id, titulo: i.titulo })), mexe: trocaDePai || (antes !== id && ordemListaAoSoltar(irmaos, id, antes) !== null) }; }`,
      x.L.id, alvo, "dentroDe" in mover ? mover.dentroDe || null : x.pai, antesDe, "dentroDe" in mover);
      if (antesDe && antesDe !== alvo && !irmaos.some((i) => i.id === antesDe))
        erro(`Só dá para pôr antes de um item do mesmo nível: ${irmaos.length ? irmaos.slice(0, 10).map((i) => `${entreAspas(i.titulo, 60)} (id ${i.id})`).join(", ") : "não há outro nesse nível"}`);
      if (mexe) mover.antesDe = antesDe;
    }
    const para = lista === undefined ? null : acharLista(app, lista);
    const outraLista = para && para.id !== x.L.id ? para : null;
    // a recusa do app, antes de gravar: data, estrela ou lembrete (dele ou de um de dentro) nao entram numa lista de itens
    if (outraLista) chamar(app, "(id, l) => { laComoFicamEm(id, l); return 0; }", alvo, outraLista.id);
    if (!Object.keys(texto).length && tica === null && !Object.keys(mover).length && !outraLista) return { nada: `${nome} já estava assim.`, ids: [alvo] };

    const tique = tica ?? ticaPelaColuna;
    return {
      feito: outraLista ? `${nome} foi de ${naLista} para ${entreAspas(outraLista.nome, 80)}${x.dentro ? `, com ${plural(x.dentro, "item de dentro", "itens de dentro")}` : ""}.` : `Item mudado na lista ${naLista}.`,
      pedidos: [...Object.keys(texto), ...(tique !== null ? ["feitoEm", "lista"] : []), ...(outraLista ? ["lista"] : [])],
      notaVelha: "nota" in texto && notaAntes.trim() && !String(texto.nota).includes(notaAntes.trim()) ? notaAntes : "",
      custo: custo((Object.keys(texto).length ? 1 : 0) + (tique !== null ? await custoDoTique(app, alvo, tique, x.L.id) : 0) + (Object.keys(mover).length ? 1 : 0) + (outraLista ? 1 + x.dentro : 0)),
      operar: () => chamar(app, `(id, m) => {
        if (m.texto) editarTarefa(id, m.texto);
        if (m.tica !== null) ticarItemDaLista(id, m.tica);
        if (m.mover) moverNaLista(id, m.mover);
        if (m.para) mudarDeLista(id, m.para);
        return [id]; }`, alvo, { texto: Object.keys(texto).length ? texto : null, tica, mover: Object.keys(mover).length ? mover : null, para: outraLista ? outraLista.id : null }),
    };
  },
};

/* ---------- virar tarefa ---------- */
const itemViraTarefa = {
  nome: "item_vira_tarefa",
  descricao: `Transforma um item de lista em tarefa de Próximas ações: sem data, para hoje, num dia (dia) ou num dia e hora que avisa (quando), com prazo se quiser. Ele continua na lista, com a marca "tarefa". ${DATAS}; com hora: "sexta 15h".`,
  entrada: z.strictObject({ id: id("do item"), hoje: z.boolean().optional().describe("true: para hoje, com a estrela"), dia: z.string().optional().describe("o dia de fazer, sem hora e sem aviso"),
    quando: z.string().optional().describe('dia e hora em que o celular avisa, ex.: "sexta 15h"'), prazo: z.string().optional().describe("até quando precisa estar pronta; com ou sem hora") }),
  quantas: () => ({}),
  async preparar(app, { id: alvo, hoje, dia, quando, prazo }) {
    if ([hoje || undefined, dia, quando].filter((v) => v !== undefined).length > 1) erro("escolha um só: hoje, dia ou quando");
    // a escolha da folha "Virar tarefa" dos passos (datasDaEscolha): sem, hoje ou data, com ou sem hora
    const escolha = { modo: hoje ? "hoje" : "sem" };
    if (dia !== undefined) {
      const d = data(dia);
      if (d.hora) erro(`${entreAspas(dia, 40)} tem hora, e "dia" não avisa: para um horário, use quando`);
      Object.assign(escolha, { modo: "data", dia: d.dia });
    }
    if (quando !== undefined) {
      const d = data(quando);
      if (!d.hora) erro(`o quando precisa da hora: ${d.porExtenso}, a que horas?`);
      Object.assign(escolha, { modo: "data", dia: d.dia, hora: d.hora });
    }
    if (prazo !== undefined) { const d = data(prazo); escolha.prazo = d.hora ? quandoDe(d) : d.dia; }
    const t = await acharTarefa(app, alvo), nome = entreAspas(t.i.titulo);
    const x = chamar(app, "id => { const it = acharItem(id), l = listaDoItem(it); return l ? { lista: listaPorId(l).nome, sit: situacaoNaLista(it) } : null; }", alvo);
    if (!x) erro(`${nome} não está em nenhuma lista; para dar data a uma tarefa, use editar_tarefa`);
    if (x.sit !== "item") erro(`${nome} já virou ${VIROU[x.sit]}`);
    const ms = Date.now(), recusa = chamar(app, "(e, ms) => datasDaEscolha(e, ms).erro", escolha, ms);
    if (recusa) erro(recusa);
    return {
      feito: `${nome} virou tarefa em Próximas ações e continua na lista ${entreAspas(x.lista, 80)}, com a marca.`,
      pedidos: ["lista", "hoje", "dia", "quando", "prazo", "feitoEm"],
      custo: custo(1),
      operar: () => chamar(app, "(id, e, ms) => { itemViraTarefa(id, e, ms); return [id]; }", alvo, escolha, ms),
    };
  },
};

/* ---------- criar e editar a lista ---------- */
const criarLista = {
  nome: "criar_lista",
  descricao: "Cria uma lista nova (Filmes, Ideias, Links...). Sem mais nada, ela nasce com tick, relembrar desligado e as colunas Ideia, Em andamento e Feito. Apagar uma lista é só no app.",
  entrada: z.strictObject({ nome: NOME_DA_LISTA, formato: FORMATO.optional(), relembrar: RELEMBRAR.optional(),
    colunas: z.array(z.strictObject({ nome: z.string().describe("o nome da coluna") })).optional().describe("as colunas do quadro, de 2 a 6, na ordem; a última é a dos feitos") }),
  quantas: () => ({}),
  preparar(app, { nome, formato, relembrar, colunas }) {
    // as conferencias do app, que nao gravam nada: o nome (sem repetir, ate 60 letras) e as colunas (de 2 a 6, com nome)
    const campos = { nome: chamar(app, "n => laNomeDaLista(n, null)", nome) };
    if (formato !== undefined) campos.ver = formato;
    if (relembrar !== undefined) campos.relembrar = relembrar;
    if (colunas !== undefined) { chamar(app, "c => { laColunas(c); return 0; }", colunas); campos.colunas = colunas.map((c) => ({ nome: c.nome })); }
    return {
      feito: "Lista criada.",
      custo: custo(1),
      config: (cfg, [listaId]) => linhasDaLista(app, cfg, listaId),
      operar: () => chamar(app, "c => [criarLista(c).lista.id]", campos),
    };
  },
};

const editarLista = {
  nome: "editar_lista",
  descricao: "Muda o nome, o formato, o relembrar ou as colunas de uma lista. Só muda o que for pedido. Nas colunas, mande todas, na ordem; a de mesmo nome (ou com o id) guarda os itens dela, e o item de uma coluna que saiu aparece na primeira. A lista Um dia não muda de nome. Apagar é só no app.",
  entrada: z.strictObject({ lista: LISTA, nome: NOME_DA_LISTA.optional(), formato: FORMATO.optional(), relembrar: RELEMBRAR.optional(),
    colunas: z.array(z.strictObject({ nome: z.string().describe("o nome da coluna"), id: z.string().min(1).optional().describe("o id de uma coluna que já existe (ver_lista mostra): os itens dela continuam nela, mesmo com outro nome") }))
      .optional().describe("todas as colunas do quadro, de 2 a 6, na ordem; a última é a dos feitos") }),
  quantas: () => ({}),
  preparar(app, { lista, nome, formato, relembrar, colunas }) {
    if ([nome, formato, relembrar, colunas].every((v) => v === undefined)) erro("diga pelo menos um campo para mudar");
    const L = acharLista(app, lista), campos = {}, avisos = [];
    if (nome !== undefined) {
      const novo = chamar(app, `(id, n) => { if (id !== LISTA_UMDIA) return laNomeDaLista(n, id);
        if (laChaveDoNome(n) !== laChaveDoNome("Um dia")) laErro("A lista Um dia não muda de nome."); return "Um dia"; }`, L.id, nome);
      if (novo !== L.nome) campos.nome = novo;
    }
    if (formato !== undefined && formato !== L.ver) campos.ver = formato;
    if (relembrar !== undefined && relembrar !== L.relembrar) campos.relembrar = relembrar;
    if (colunas !== undefined) {
      // sem id, a coluna de mesmo nome (como o app compara nomes) guarda o id, e os itens ficam nela
      const r = chamar(app, `(id, pedidas) => { const L = listaPorId(id), usadas = new Set(pedidas.filter(c => c.id).map(c => c.id)), k = laChaveDoNome;
        const ruim = pedidas.find(c => c.id && !L.colunas.some(x => x.id === c.id));
        if (ruim) return { ruim: ruim.id };
        const cols = pedidas.map(c => { if (c.id) return { id: c.id, nome: c.nome };
          const x = L.colunas.find(x => !usadas.has(x.id) && k(x.nome) === k(c.nome));
          if (x) { usadas.add(x.id); return { id: x.id, nome: c.nome }; }
          return { nome: c.nome }; });
        const prontas = laColunas(cols.map(c => Object.assign({}, c))), sairam = L.colunas.filter(x => !prontas.some(c => c.id === x.id)).map(x => x.id);
        return { cols, prontas, longe: itensDaLista(id).filter(i => !ticadoNaLista(i) && sairam.includes(i.coluna)).length }; }`, L.id, colunas);
      if (r.ruim) erro(`não há coluna com id ${entreAspas(r.ruim, 60)} em ${entreAspas(L.nome, 80)}; as que existem: ${colunasFaladas(L.colunas)}`);
      const iguais = r.cols.length === L.colunas.length && r.cols.every((c, k) => c.id === L.colunas[k].id && umaLinha(c.nome) === L.colunas[k].nome);
      if (!iguais) {
        campos.colunas = r.cols;
        if (r.longe) avisos.push(`${plural(r.longe, "item estava numa coluna que saiu e agora aparece", "itens estavam em colunas que saíram e agora aparecem")} em ${entreAspas(r.prontas[0].nome, 60)}.`);
      }
    }
    if (!Object.keys(campos).length) return { nada: `a lista ${entreAspas(L.nome, 80)} já estava assim.` };
    return {
      feito: "Lista mudada.",
      avisos,
      custo: custo(1),
      config: (cfg) => linhasDaLista(app, cfg, L.id),
      operar: () => chamar(app, "(id, c) => { editarLista(id, c); return [id]; }", L.id, campos),
    };
  },
};

export const LER_LISTAS = [verListas, verLista];
export const MEXER_LISTAS = [guardarNaLista, mudarItemDaLista, itemViraTarefa, criarLista, editarLista];
