// As ferramentas que so leem. Quem as chama (ferramentas.mjs) ja releu o banco e transforma o erro em resposta.
import { z } from "zod";
import { resolverData } from "./datas.mjs";
import { antesEDepois, comCorte, cortar, diaDeHoje, entreAspas, juntar, linhaDaTarefa, linhaDoPlano, LISTAS, MAX_LINHAS, MAX_NOTA, MAX_TEXTO, ORDEM_DAS_QUEBRAS, plural, porExtenso, textoDaPerformance, TIPOS_DE_TAREFA, umaLinha } from "./texto.mjs";

/* ---------- falar com o app ---------- */
// `codigo` e sempre um texto fixo destes arquivos. O que vem de fora entra so como dado: JSON dentro de JSON.
export const chamar = (app, codigo, ...valores) => app.r(`(${codigo})(...JSON.parse(${JSON.stringify(JSON.stringify(valores))}))`);

// O item com os nomes que o id sozinho nao diz (plano, escala, mae, lugares, repeticao, a lista). Roda dentro do app.
// `repete` como a etiqueta do app (etiquetaDaSerie): a serie que acabou nesta ocorrencia, ou antes, nao se repete mais.
// `naLista`: a lista (Filmes, Um dia...) em que o item esta, e o de cima quando ele esta dentro de outro da mesma lista.
export const COM_NOMES = `(i => {
  const mae = maeDe(i), dono = i.plano ? i : mae, p = (dono && PV.planos.get(dono.plano)) || null, e = p ? p.escalas.find(x => x.id === dono.escala) : null;
  const passos = filhosDe(i.id), serie = serieDoItem(i), segue = serie && (!ehDataISO(serie.ate) || proximasDatas(serie.regra, i.serie.data, serie.ate, 1).length > 0);
  const L = listaPorId(listaDoItem(i)), de = L && i.dentroDe ? PV.itens.get(i.dentroDe) : null;
  return { i, tipo: tipoDaTarefa(i), lugares: nomesDosLugares(i), repete: segue ? textoDaRegra(serie.regra) : "",
    plano: p ? { id: p.id, destino: p.destino } : null, escala: e ? { id: e.id, nome: e.nome } : null,
    mae: mae ? { id: mae.id, titulo: mae.titulo, prazo: mae.prazo || null } : null,
    passos: { feitos: passos.filter(f => f.feitoEm).length, total: passos.length },
    naLista: L ? { id: L.id, nome: L.nome, dentro: de && de.id !== i.id && listaDoItem(de) === L.id ? { id: de.id, titulo: de.titulo } : null } : null };
})`;

// Le as concluidas e o lixo. O que ainda esta na fila vale por cima, como no resto do app (aplicarFila, em nuvem.js):
// sem isso, a tarefa que esta indo para o lixo nao estaria em lugar nenhum. Sem `desde`, as 500 mais recentes; com ele
// (ms), tudo o que mudou desde entao (a Performance). Devolve a janela lida (PV.arquivoJanela: { desde, completo }; null
// sem desde).
export async function carregarArquivo(app, { desde = null } = {}) {
  const pedido = desde === null ? "" : `{ desde: ${Number(desde)} }`;
  const leu = await app.r(`(async () => { PV.arquivo = []; PV.arquivoJanela = null; PV.erro = ""; await Banco.buscarArquivo(${pedido}); if (PV.erro) return false;
    for (const op of JSON.parse(localStorage.getItem("pv:fila") || "[]")) if (op.tabela === "itens") {
      PV.arquivo = PV.arquivo.filter(i => i.id !== op.id);
      if (!op.apagar && !ficaNaMemoria(op.dados)) PV.arquivo.unshift(copia(op.dados));
    }
    return { janela: PV.arquivoJanela }; })()`);
  if (!leu) throw new Error("não consegui abrir as concluídas e o lixo agora; tente de novo em instantes");
  return leu.janela;
}
const comNomes = (app, ids) => chamar(app, `ids => ids.map(id => { const i = acharItem(id); return i ? ${COM_NOMES}(i) : null; })`, ids);
// As tarefas na ordem pedida; a que nao esta na memoria do app e procurada nas concluidas e no lixo.
export async function acharTarefas(app, ids) {
  let achadas = comNomes(app, ids);
  if (achadas.includes(null)) { await carregarArquivo(app); achadas = comNomes(app, ids); }
  const faltam = ids.filter((_, k) => !achadas[k]);
  if (faltam.length) throw new Error(`não achei ${faltam.length > 1 ? "as tarefas" : "a tarefa"} ${faltam.map((id) => entreAspas(id, 60)).join(", ")}; veja o id com buscar ou listar`);
  return achadas;
}
export const acharTarefa = async (app, id) => (await acharTarefas(app, [id]))[0];
export function acharPlano(app, id) {
  const p = chamar(app, "id => PV.planos.get(id) || null", id);
  if (!p) throw new Error(`não achei o plano ${entreAspas(id, 60)}; veja o id com ver_planos`);
  return p;
}
export function acharEscala(plano, id) {
  const e = plano.escalas.find((x) => x.id === id);
  if (!e) throw new Error(`não achei a escala ${entreAspas(id, 60)} no plano ${entreAspas(plano.destino, 80)}; ${plano.escalas.length
    ? `as que existem: ${plano.escalas.map((x) => `${entreAspas(x.nome, 60)} (id ${x.id})`).join(", ")}` : "ele não tem escalas"}`);
  return e;
}

/* ---------- datas ---------- */
export const DATAS = 'Datas: "hoje", "amanhã", "sexta" (a próxima, nunca hoje), "26/12" (o próximo; se já passou, ponha o ano), "26/12/2026" ou "2026-12-26"';
export function data(texto) {
  try { return resolverData(texto, Date.now()); } catch {
    throw new Error(`não entendi a data ${entreAspas(texto, 40)}; use hoje, amanhã, sexta, 26/12, 26/12/2026 ou 2026-12-26, com a hora no fim se precisar: "sexta 15h"`);
  }
}
export function diaSemHora(texto, nome) {
  const d = data(texto);
  if (d.hora) throw new Error(`"${nome}" é só o dia, sem hora: ${entreAspas(texto, 40)}`);
  return d.dia;
}

// Onde o item esta na lista dele, como a tela das listas mostra: a coluna, o tique, a marca, o de cima e quantos tem dentro.
const NA_LISTA = `(i => { const L = listaPorId(listaDoItem(i)), arv = L ? listaArvore(L.id) : null, no = arv && arv.nos.get(i.id);
  if (!no) return null;
  const de = arv.pai.has(i.id) ? PV.itens.get(arv.pai.get(i.id)) : null;
  return { id: L.id, nome: L.nome, coluna: (L.colunas.find(c => c.id === colunaMostrada(i, L)) || {}).nome || "", ticado: ticadoNaLista(i), marca: marcaNaLista(i),
    dentro: de ? { id: de.id, titulo: de.titulo } : null, filhos: no.filhos.length }; })`;

/* ---------- as ferramentas ---------- */
const id = (de) => z.string().min(1).describe(`id ${de}`);
const comTitulo = (titulo, linhas) => (linhas.length ? [titulo, ...linhas] : []);

const verHoje = {
  nome: "ver_hoje",
  descricao: "Mostra o Hoje do dono, na mesma ordem do app: o que venceu ou vence hoje, o que está marcado para hoje e o que já foi feito. Uma tarefa com passos abertos aparece pelo passo da vez. Use para \"o que tenho hoje?\" e antes de planejar o dia.",
  entrada: z.strictObject({}),
  ler(app) {
    const l = chamar(app, `() => { const l = paraHoje(), vence = hjVenceHoje(l.filter(i => !i.feitoEm)).map(i => i.id);
      return l.map(i => Object.assign(${COM_NOMES}(i), { grupo: i.feitoEm ? "feitas" : vence.includes(i.id) ? "vence" : "hoje" })); }`);
    const de = (g) => l.filter((t) => t.grupo === g).map((t) => linhaDaTarefa(t));
    const hoje = porExtenso(diaDeHoje()), feitas = de("feitas");
    if (!l.length) return `Hoje, ${hoje}: nada marcado.`;
    return juntar([`Hoje, ${hoje}: ${plural(l.length - feitas.length, "tarefa aberta", "tarefas abertas")} e ${plural(feitas.length, "feita", "feitas")}.`,
      ...comTitulo("Vence hoje ou já venceu:", de("vence")), ...comTitulo("Para hoje:", de("hoje")), ...comTitulo("Já feitas hoje:", feitas)]);
  },
};

const verAgenda = {
  nome: "ver_agenda",
  descricao: `Mostra, dia por dia, os lembretes, prazos, blocos e tarefas marcadas de um período. Use para "o que tenho amanhã?" ou "como está a semana?"; para um dia só, repita a data em "de" e "ate". ${DATAS}.`,
  entrada: z.strictObject({ de: z.string().describe("primeiro dia"), ate: z.string().describe("último dia, inclusive") }),
  ler(app, args) {
    const de = diaSemHora(args.de, "de"), ate = diaSemHora(args.ate, "ate");
    if (ate < de) throw new Error(`o período está ao contrário: de ${porExtenso(de)} até ${porExtenso(ate)}`);
    const eventos = chamar(app, "(de, ate) => eventosDaAgenda(PV.itens.values(), de, ate, { lembretes: true, dia: true, prazos: true, blocos: true })", de, ate);
    const periodo = de === ate ? porExtenso(de) : `De ${porExtenso(de)} até ${porExtenso(ate)}`;
    if (!eventos.length) return `${periodo}: nada marcado.`;
    const TIPO = { lembrete: "lembrete", prazo: "prazo", bloco: "bloco", dia: "no dia, sem hora" };
    const linhas = [`${periodo}: ${plural(eventos.length, "compromisso", "compromissos")}.`];
    let dia = "";
    for (const e of eventos) {
      if (e.dia !== dia) linhas.push(`${porExtenso((dia = e.dia))}:`);
      linhas.push("- " + [e.ini ? `${e.ini} às ${e.fim}` : "", TIPO[e.tipo] + (e.bloco ? ` ${entreAspas(e.bloco, 60)}` : ""), entreAspas(e.titulo), `id ${e.id}`,
        e.mae !== undefined ? `passo de ${entreAspas(e.mae, 80)}` : "", e.feito ? "concluída" : ""].filter(Boolean).join(" · "));
    }
    return juntar(linhas);
  },
};

const verTarefa = {
  nome: "ver_tarefa",
  descricao: "Mostra uma tarefa inteira: os campos, os detalhes (nota), os passos, o plano, a lista em que está, o estado com a IA e quantas fotos tem (as fotos não são lidas nem mudadas). Acha também as concluídas e as do lixo. Vale para item de lista. Use antes de editar e para conferir uma mudança.",
  entrada: z.strictObject({ id: id("da tarefa, da anotação, do passo ou do item de lista") }),
  async ler(app, args) {
    const t = await acharTarefa(app, args.id), i = t.i;
    if (i.lista === "feito") await carregarArquivo(app);  // os passos dela foram para la junto
    const extra = chamar(app, `id => { const i = acharItem(id), b = i.bloco && (blocosDoDia(i.bloco.dia) || []).find(x => x.id === i.bloco.id), pr = i.processo && PV.processos.get(i.processo);
      return { pasta: rotaDoItem(i) ? nomeDaPasta(rotaDoItem(i), i.sub) : "", milhas: i.milhas || null, bloco: i.bloco ? { dia: i.bloco.dia, nome: b ? b.nome : "" } : null, processo: pr ? pr.titulo : "",
        aviso: i.quando ? (typeof i.alarme === "object" && i.alarme ? "Só nesta tarefa" : (planoDoItem(i, PV.tipos) || TIPOS_PADRAO.um).nome) + " (" + resumoDoPlano(planoDoItem(i, PV.tipos) || TIPOS_PADRAO.um) + ")" : "",
        avisos: normalizarAvisarAntes(i.avisarAntes).map(dias => ({ dias, quando: dataDoAviso(momentoDoAviso(i, dias)) })),
        passos: filhosDe(id, new Map([...PV.arquivo, ...PV.itens.values()].map(x => [x.id, x])).values()).map(${COM_NOMES}), antigos: subtarefasDe(i).map(s => ({ texto: s.texto, feito: !!s.feito })), diasComIa: iaDe(i) ? iaDiasCom(i) : "",
        naLista: ${NA_LISTA}(i) }; }`, args.id);
    const linhas = [linhaDaTarefa({ ...t, passos: { feitos: extra.passos.filter((p) => p.i.feitoEm).length, total: extra.passos.length } })];
    if (!["referencia", "colecao"].includes(i.lista)) linhas.push(`Tipo: ${TIPOS_DE_TAREFA[t.tipo]}`);  // anotacao e item de lista nao sao tarefa
    if (extra.aviso) linhas.push(`Tipo de aviso: ${extra.aviso}`);
    if (extra.avisos.length) linhas.push(`Avisar antes: ${extra.avisos.map((a) => plural(a.dias, "dia", "dias") + (a.quando ? ` (${a.quando})` : "")).join(", ")}`);
    if (extra.pasta) linhas.push(`Rota: ${extra.pasta}`);
    if (extra.milhas) linhas.push(`Milhas: ${extra.milhas}`);
    if (extra.bloco) linhas.push(`Bloco: ${extra.bloco.nome ? entreAspas(extra.bloco.nome, 60) + ", " : ""}${porExtenso(extra.bloco.dia)}`);
    if (extra.processo) linhas.push(`Processo: ${entreAspas(extra.processo)}`);
    if (extra.naLista) {
      const l = extra.naLista;
      linhas.push("Na lista: " + [`${entreAspas(l.nome, 80)} (id ${l.id})`, `coluna ${entreAspas(l.coluna, 60)}`, l.ticado ? "ticado" : "", l.marca,
        l.dentro ? `dentro de ${entreAspas(l.dentro.titulo, 80)} (id ${l.dentro.id})` : "", l.filhos ? plural(l.filhos, "item dentro", "itens dentro") : ""].filter(Boolean).join(" · "));
    }
    if (i.criado > 1) linhas.push(`Criada: ${porExtenso(i.criado)}`);
    if (i.mudado > 1) linhas.push(`Mudada: ${porExtenso(i.mudado)}`);
    if (i.ia) {
      if (i.ia.estado === "com") linhas.push(`Com o agente: ${extra.diasComIa}`);
      if (i.ia.link) linhas.push(`Conversa: ${umaLinha(i.ia.link)}`);
      if (i.ia.pedido) linhas.push(`Pedido ao agente: ${cortar(i.ia.pedido, MAX_TEXTO)}`);
      for (const a of i.ia.ajustes || []) linhas.push(`Ajuste pedido em ${porExtenso(a.em)}: ${cortar(umaLinha(a.texto), 300)}`);
    }
    const nFotos = (i.fotos || []).length, nAnexos = (i.anexos || []).length;
    if (nFotos || nAnexos) linhas.push([nFotos ? `Fotos: ${nFotos}` : "", nAnexos ? `Anexos: ${nAnexos}` : ""].filter(Boolean).join(" · ") + " (só no app)");
    const passos = [...extra.passos.map((p) => linhaDaTarefa(p)), ...extra.antigos.map((s) => `- ${entreAspas(s.texto)}${s.feito ? " · feito" : ""}`)];
    const nota = String(i.nota || "");
    return [...linhas, passos.length ? "Passos, na ordem:\n" + juntar(passos) : "",
      nota ? "Detalhes:\n" + comCorte(nota, MAX_NOTA) : ""].filter(Boolean).join("\n");
  },
};

const listar = {
  nome: "listar",
  descricao: "Lista as tarefas abertas de uma lista: entrada (Caixa de entrada), proximas (Próximas ações), aguardando (Aguardando alguém), umdia (Um dia, talvez), referencia (Anotações) ou lixo. Mostra 60 por página (pagina: 2, 3...). Filtros opcionais: rota, com_data e, em aguardando, quem. Para achar uma em especial, use buscar.",
  entrada: z.strictObject({
    lista: z.enum(["entrada", "proximas", "aguardando", "umdia", "referencia", "lixo"]).describe("qual lista"),
    pagina: z.number().int().min(1).optional().describe("a página, de 60 em 60; a primeira é 1"),
    rota: z.string().min(1).optional().describe("só as desta rota (a área: Trabalho, Família...; nas Anotações, a pasta), pelo nome; acento e maiúscula não importam"),
    com_data: z.boolean().optional().describe("true: só as que têm data (estrela de hoje, dia, lembrete ou prazo); false: só as que não têm nenhuma"),
    quem: z.string().min(1).optional().describe("só na lista aguardando: as que esperam por alguém cujo nome tem este pedaço; acento e maiúscula não importam"),
  }),
  async ler(app, { lista, pagina = 1, rota, com_data: comData, quem }) {
    if (quem !== undefined && lista !== "aguardando") throw new Error("o filtro quem vale só para a lista aguardando; nas outras, use buscar");
    if (quem !== undefined && !umaLinha(quem)) throw new Error("diga o nome (ou um pedaço dele) em quem");
    let r = null;
    if (rota !== undefined) {
      r = chamar(app, "nome => { const id = rotaDoRumo(nome); return id ? rotaPorId(id) : null; }", rota);
      if (!r) throw new Error(`não achei a rota ${entreAspas(rota, 60)}; as que existem: ${chamar(app, "() => rotas().map(x => x.nome)").join(", ")}`);
    }
    if (lista === "lixo") await carregarArquivo(app);
    const { total, itens } = chamar(app, `(lista, f, de, max) => {
      let l = lista === "lixo" ? PV.arquivo.filter(i => i.lista === "lixo") : lista === "proximas" ? ordenarPorPontos(abertos(lista), agora()) : abertos(lista);
      if (f.rota) l = l.filter(i => rotaDoItem(i) === f.rota);
      if (f.comData !== null) l = l.filter(i => !!(i.hoje || i.dia || i.quando || i.prazo) === f.comData);
      if (f.quem) l = l.filter(i => semAcento(i.quem).includes(f.quem));
      return { total: l.length, itens: l.slice(de, de + max).map(${COM_NOMES}) }; }`,
    lista, { rota: r && r.id, comData: comData ?? null, quem: quem === undefined ? "" : chamar(app, "t => semAcento(t)", quem) }, (pagina - 1) * MAX_LINHAS, MAX_LINHAS);
    const nome = LISTAS[lista] + (r ? `, rota ${r.nome}` : "") + (comData === undefined ? "" : comData ? ", com data" : ", sem data") + (quem !== undefined ? `, quem com ${entreAspas(quem, 60)}` : "");
    if (!total) return `${nome}: nada aqui.`;
    const paginas = Math.ceil(total / MAX_LINHAS), resto = total - (pagina - 1) * MAX_LINHAS - itens.length;
    if (!itens.length) return `${nome}: ${plural(total, "item", "itens")}, em ${plural(paginas, "página", "páginas")}; a página ${pagina} não existe.`;
    const qual = paginas > 1 ? `; página ${pagina} de ${paginas}${pagina < paginas ? ` (para a seguinte, pagina: ${pagina + 1})` : ""}` : "";
    return [`${nome}: ${plural(total, "item", "itens")}${qual}.`, ...itens.map((t) => linhaDaTarefa(t)), ...(resto > 0 ? [`… e mais ${resto}`] : [])].join("\n");
  },
};

const GRUPOS = { tarefa: "Tarefas", passo: "Passos de planos", anotacao: "Anotações", lista: "Listas", plano: "Planos", processo: "Processos", concluido: "Concluídas", lixo: "Lixo" };
const buscar = {
  nome: "buscar",
  descricao: "Procura um texto em tudo: tarefas, passos, anotações, itens das listas, planos, processos, concluídas e lixo, no título e nos detalhes. Acento e maiúscula não importam. Use para achar o id de algo que o dono citou pelo nome, antes de ver ou mexer.",
  entrada: z.strictObject({ termo: z.string().describe("palavra ou pedaço do texto") }),
  async ler(app, { termo }) {
    if (!umaLinha(termo)) throw new Error("diga o que procurar");
    let aviso = "";
    try { await carregarArquivo(app); } catch { aviso = "Não consegui abrir as concluídas e o lixo agora; a busca foi só no resto."; }
    const achados = chamar(app, `termo => busBuscar(termo, { itens: PV.itens, planos: PV.planos, processos: PV.processos, arquivo: PV.arquivo }).map(a => {
      const i = ["plano", "processo"].includes(a.tipo) ? null : acharItem(a.id); return Object.assign(a, { onde: busMeta(a), tarefa: i ? ${COM_NOMES}(i) : null }); })`, termo);
    if (!achados.length) return ["Nada encontrado.", aviso].filter(Boolean).join("\n");
    const linha = (a) => (a.tarefa ? linhaDaTarefa(a.tarefa) : `- ${[entreAspas(a.titulo), `id ${a.id}`, a.onde].filter(Boolean).join(" · ")}`) + (a.trecho ? ` · trecho: ${entreAspas(a.trecho)}` : "");
    return juntar([`${plural(achados.length, "resultado", "resultados")} para ${entreAspas(termo, 60)}.`, ...(aviso ? [aviso] : []),
      ...Object.entries(GRUPOS).flatMap(([tipo, nome]) => comTitulo(`${nome}:`, achados.filter((a) => a.tipo === tipo).map(linha)))]);
  },
};

const verPlanos = {
  nome: "ver_planos",
  descricao: "Lista os planos de voo (projetos com destino e escalas): em voo, rascunhos e os que já pousaram, com o progresso, as escalas e os ids. Use para achar o id de um plano ou de uma escala, ou para \"como estão meus planos?\".",
  entrada: z.strictObject({}),
  ler(app) {
    const planos = chamar(app, `() => [...planosVivos(), ...[...PV.planos.values()].filter(p => p.estado !== "em_voo").sort((a, b) => (b.mudado || 0) - (a.mudado || 0))]
      .map(p => ({ p, situacao: situacaoDoPlano(p), abertas: acoesDoPlano(p.id).filter(i => !i.feitoEm).length }))`);
    if (!planos.length) return "Nenhum plano ainda.";
    const de = (e) => planos.filter((x) => x.p.estado === e).map((x) => linhaDoPlano(x.p, x.situacao) + (x.abertas ? ` · ${plural(x.abertas, "tarefa aberta", "tarefas abertas")}` : ""));
    return juntar([`${plural(planos.length, "plano", "planos")}.`, ...comTitulo("Em voo:", de("em_voo")), ...comTitulo("Rascunhos:", de("rascunho")), ...comTitulo("Já pousaram:", de("pousou"))]);
  },
};

const verPlano = {
  nome: "ver_plano",
  descricao: "Mostra um plano inteiro: destino, porquê, estimativa, progresso, cada escala e as tarefas de cada uma, com os ids. Use antes de editar o plano, de concluir uma escala ou de pôr uma tarefa nele.",
  entrada: z.strictObject({ id: id("do plano (ver_planos mostra)") }),
  ler(app, args) {
    const p = acharPlano(app, args.id);
    const x = chamar(app, `id => { const p = PV.planos.get(id), de = e => acoesDoPlano(id, e).map(${COM_NOMES}), vez = trechoDaVez(p);
      return { situacao: situacaoDoPlano(p), vez: vez ? vez.id : null, porEscala: p.escalas.map(e => de(e.id)), soltas: de(null),
        chega: ondeChega(p).map(o => o.plano.destino), chegam: planosQueChegam(id).map(q => ({ id: q.id, destino: q.destino })) }; }`, args.id);
    const linhas = [`${linhaDoPlano({ ...p, escalas: [] }, x.situacao).slice(2).replace(" · sem escalas", "")} · ${plural(p.escalas.length, "escala", "escalas")}`];
    if (umaLinha(p.porque)) linhas.push(`Porquê: ${cortar(umaLinha(p.porque), 500)}`);
    if (x.chega.length) linhas.push(`Chega em: ${x.chega.map((d) => entreAspas(d, 80)).join(", ")}`);
    if (x.chegam.length) linhas.push(`Planos que chegam nele: ${x.chegam.map((q) => `${entreAspas(q.destino, 80)} (id ${q.id})`).join(", ")}`);
    const linha = (t) => linhaDaTarefa({ ...t, plano: null, escala: null });  // ja se sabe em que plano e escala
    p.escalas.forEach((e, k) => linhas.push(`Escala ${k + 1}: ${[entreAspas(e.nome, 80), `id ${e.id}`, e.feita ? "feita" : e.id === x.vez ? "a da vez" : "a fazer", e.data ? `até ${porExtenso(e.data)}` : "",
      x.porEscala[k].length ? "" : "sem tarefas"].filter(Boolean).join(" · ")}`, ...x.porEscala[k].map(linha)));
    return juntar([...linhas, ...comTitulo("Sem escala:", x.soltas.map(linha))]);
  },
};

const verComIa = {
  nome: "ver_com_ia",
  descricao: "Mostra as tarefas entregues a agentes de IA, em três filas: Para mandar, Com o agente e Para revisar, com o agente, há quantos dias, o pedido e o último ajuste. Use para saber o que está com a IA; para mudar de fila, use mudar_estado_ia.",
  entrada: z.strictObject({}),
  ler(app) {
    const g = chamar(app, `() => { const g = iaGrupos(agora()), de = l => l.map(i => Object.assign(${COM_NOMES}(i), { dias: iaDiasCom(i), ajuste: iaUltimoAjuste(i) }));
      return { mandar: de(g.mandar), com: de(g.com), revisar: de(g.revisar) }; }`);
    if (!g.mandar.length && !g.com.length && !g.revisar.length) return "Nenhuma tarefa com IA agora.";
    const linha = (t) => [linhaDaTarefa(t), t.i.ia.estado === "com" ? t.dias : "", t.i.ia.link ? `conversa ${umaLinha(t.i.ia.link)}` : "", `pedido: ${entreAspas(t.i.ia.pedido, 200)}`,
      t.ajuste ? `último ajuste: ${entreAspas(t.ajuste, 200)}` : ""].filter(Boolean).join(" · ");
    return juntar([...comTitulo("Para mandar:", g.mandar.map(linha)), ...comTitulo("Com o agente:", g.com.map(linha)), ...comTitulo("Para revisar:", g.revisar.map(linha))]);
  },
};

const verPerformance = {
  nome: "ver_performance",
  descricao: `Lê os números da Performance: concluídas de hoje, da semana e do mês (planos de voo e geral), atrasadas agora, por área e por lista, cada número com o do período anterior até o mesmo ponto entre parênteses. Nas linhas Por área e Por lista, cada nome traz três números, sempre na ordem ${ORDEM_DAS_QUEBRAS}. Só leitura.`,
  entrada: z.strictObject({}),
  async ler(app) {
    // o arquivo desde o comeco do mes passado (desdeDoDesempenho), nao so as 500 mais recentes; a mesma conta da tela
    // (desempenho.js), com o relogio de Sao Paulo dela; parou no limite de paginas, o texto avisa como a tela
    const ms = Date.now(), janela = await carregarArquivo(app, { desde: chamar(app, "ms => desdeDoDesempenho(ms)", ms) });
    const { r, p, aviso } = chamar(app, "ms => ({ r: desempenhoDe([...PV.itens.values(), ...PV.arquivo], ms), p: spPartes(ms), aviso: DESEMPENHO_INCOMPLETO })", ms);
    return textoDaPerformance(r, p, janela && janela.completo ? "" : aviso);
  },
};

const MAX_MUDANCAS = 200, DIA = 24 * 3600e3;
const oQueAIaMudou = {
  nome: "o_que_a_ia_mudou",
  doBanco: true,  // le o registro do banco: uma mudanca ainda na fila nao aparece aqui
  descricao: `Mostra o que a IA mudou por este MCP, da mais nova para a mais velha: quando, o quê, antes → depois e o id. Sem datas, as últimas 24 horas. Use para prestar contas ao dono ou para desfazer algo à mão. ${DATAS}; com hora: "hoje 9h".`,
  entrada: z.strictObject({ de: z.string().optional().describe("começo do período"), ate: z.string().optional().describe("fim do período; sem hora, vale o dia inteiro") }),
  async ler(app, args) {
    const ms = (d, seSemHora) => new Date(`${d.dia}T${d.hora || seSemHora}:00`).getTime();
    const dAte = args.ate ? data(args.ate) : null, fim = dAte ? ms(dAte, "23:59") + 60000 : Date.now() + 60000;
    const comeco = args.de ? ms(data(args.de), "00:00") : (dAte ? fim : Date.now()) - DIA;
    if (comeco >= fim) throw new Error(`o período está ao contrário ou no futuro: começa em ${porExtenso(comeco)}; se for do passado, escreva o ano na data`);
    const { data: linhas, error } = await app.cliente.from("historico").select("id,tabela,alvo,titulo,acao,campos,origem,em").eq("origem", "ia-mcp")
      .gte("em", new Date(comeco).toISOString()).lt("em", new Date(fim).toISOString()).order("id", { ascending: false }).limit(MAX_MUDANCAS + 1);
    if (error || !Array.isArray(linhas)) throw new Error("não consegui ler o registro de mudanças agora; tente de novo em instantes");
    const periodo = `De ${porExtenso(comeco)} até ${porExtenso(Math.min(fim - 60000, Date.now()))}`;
    const { mudancas, nomes } = chamar(app, `(linhas, ms) => ({ nomes: { planos: Object.fromEntries([...PV.planos.values()].map(p => [p.id, p.destino])),
        escalas: Object.fromEntries([...PV.planos.values()].flatMap(p => p.escalas.map(e => [e.id, e.nome]))) },
      mudancas: linhas.filter(l => !linhaDoRegistroEscondida(l)).map(l => ({ alvo: l.alvo, titulo: l.titulo, acao: l.acao, campos: l.campos, em: l.em, frases: frasesDaLinha(l, { atual: acharItem(l.alvo), agoraMs: ms }) })) })`,
    linhas.slice(0, MAX_MUDANCAS), Date.now());
    if (!mudancas.length) return `${periodo}: a IA não mudou nada.`;
    const linha = (m) => "- " + [porExtenso(new Date(m.em).getTime()), m.titulo ? entreAspas(m.titulo, 80) : "", `id ${m.alvo}`,
      [...m.frases, ...(m.acao === "mudou" ? antesEDepois(m.campos, nomes) : [])].map(umaLinha).join("; ")].filter(Boolean).join(" · ");
    return juntar([`${periodo}: ${linhas.length > MAX_MUDANCAS ? `mais de ${MAX_MUDANCAS} mudanças; estas são as mais novas. Para ver as outras, peça um período menor` : plural(mudancas.length, "mudança", "mudanças")}.`,
      ...mudancas.map(linha)]);
  },
};

export const DE_LER = [verHoje, verAgenda, verTarefa, listar, buscar, verPlanos, verPlano, verComIa, oQueAIaMudou, verPerformance];
