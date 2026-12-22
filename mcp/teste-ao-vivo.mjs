// O roteiro ao vivo do MCP: usa as ferramentas no banco de verdade, como a IA as usaria, confere cada resposta e o
// registro, e no fim apaga tudo o que criou (limpar-teste.mjs). Tudo o que ele cria comeca com "[teste MCP]".
// Cria e apaga tambem uma lista de teste, com dois itens (passo 8); o relembrar dela fica desligado.
// Roda-se depois de mcp\entrar.cmd: node mcp/teste-ao-vivo.mjs. Cada linha diz "OK <passo>" ou "FALHOU <passo>: <motivo>";
// a saida e 0 so se todas forem OK. O registro (historico) guarda o que ele fez: isso nao se apaga.
// Os imports estaticos seriam rodados antes da primeira linha: o fuso vem antes de qualquer Date (como em servidor.mjs).
process.env.TZ = "America/Sao_Paulo";

const { abrirApp } = await import("./app-sem-tela.mjs");
const { FERRAMENTAS } = await import("./ferramentas.mjs");
const { resolverData } = await import("./datas.mjs");
const { pastaDoMcp } = await import("./sessao.mjs");
const { conferir, escreverLinha, falarLimpeza, limpar, MARCA, protegerSaidas, relator, sair } = await import("./limpar-teste.mjs");

const TAREFA = `${MARCA} tarefa`, NOTA = `${MARCA} nota`, PLANO = `${MARCA} plano`, ESCALA = `${MARCA} escala`, DO_PLANO = `${MARCA} tarefa do plano`;
const LISTA = `${MARCA} lista`, ITEM_1 = `${MARCA} item 1`, ITEM_2 = `${MARCA} item 2`;
const LEMBRETE = "amanhã 9h";
const PERDIDA = "Atenção: uma mudança de um pedido anterior não foi salva";

const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const p2 = (n) => String(n).padStart(2, "0");
const isoDe = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };

// A ferramenta como a IA a chama. A primeira linha da resposta tem de ser `esperado` (texto igual, ou a expressao);
// um aviso de que uma mudanca anterior nao foi salva tambem e falha.
async function usar(app, nome, args, esperado) {
  const resposta = await FERRAMENTAS.find((f) => f.nome === nome).executar(app, args), linhas = resposta.split("\n");
  if (typeof esperado === "string" ? linhas[0] !== esperado : !esperado.test(linhas[0])) throw new Error(`${nome} respondeu: ${linhas[0]}`);
  const perdida = linhas.find((l) => l.startsWith(PERDIDA));
  if (perdida) throw new Error(`${nome}: ${perdida}`);
  return resposta;
}
// O id que a resposta da a uma tarefa, a um plano, a uma lista ou a um item dela: `"<titulo>" · id <id>`.
function idDe(resposta, titulo) {
  const m = new RegExp(`"${escapar(titulo)}" · id ([^\\s·]+)`).exec(resposta);
  if (!m) throw new Error(`a resposta não trouxe o id de "${titulo}"`);
  return m[1];
}
const linhaDe = (resposta, id) => resposta.split("\n").find((l) => l.split(" · ").includes(`id ${id}`)) || "";
const exigir = (certo, motivo) => { if (!certo) throw new Error(motivo); };
// O registro da ultima hora, so o da origem ia-mcp (o que a arrumacao do dia fez nao entra), mostra cada um de `vistos`.
async function conferirRegistro(app, vistos) {
  const linhas = (await usar(app, "o_que_a_ia_mudou", { de: isoDe(Date.now() - 3600e3) }, /^De .* até /)).split("\n");
  const faltam = vistos.filter(([, id, frase]) => !linhas.some((l) => l.split(" · ").includes(`id ${id}`) && l.includes(frase)));
  exigir(!faltam.length, `o registro (origem ia-mcp) não mostra: ${faltam.map(([feito]) => feito).join(", ")}`);
}

// Os passos 1 a 8. `vistos`: o que o registro precisa mostrar ([o que foi feito, id, frase do registro]); o passo 7
// confere os dos passos 1 a 6, e o passo 8 confere os dele.
async function roteiro(app, passo, meus) {
  const vistos = [];
  let tarefa;
  await passo("1 criar_tarefa", async () => {
    const r = await usar(app, "criar_tarefa", { titulo: TAREFA, lembrete: LEMBRETE }, "Tarefa criada.");
    meus.add((tarefa = idDe(r, TAREFA)));
    const quando = resolverData(LEMBRETE, Date.now()).porExtenso;
    exigir(linhaDe(r, tarefa).includes(`lembrete ${quando}`), `a resposta não diz o lembrete ${quando}`);
    vistos.push(["criar_tarefa", tarefa, "Criou em Próximas ações"]);
  });
  await passo("2 editar_tarefa", async () => {
    await usar(app, "editar_tarefa", { id: tarefa, nota: NOTA }, "Tarefa mudada.");
    vistos.push(["editar_tarefa", tarefa, "Mudou os detalhes"]);
  });
  await passo("3 concluir e reabrir", async () => {
    exigir(linhaDe(await usar(app, "concluir", { id: tarefa }, "Tarefa concluída."), tarefa).includes(" · concluída "), "a resposta do concluir não diz concluída");
    exigir(!linhaDe(await usar(app, "reabrir", { id: tarefa }, "Tarefa reaberta."), tarefa).includes(" · concluída "), "a resposta do reabrir ainda diz concluída");
    vistos.push(["concluir", tarefa, "Concluiu"], ["reabrir", tarefa, "Reabriu"]);
  });
  await passo("4 adiar", async () => {
    // adiar nunca leva o lembrete para tras, e o de amanha 9h esta depois de "daqui a 1 h": ele sai antes, e o adiar
    // cria o novo
    await usar(app, "editar_tarefa", { id: tarefa, lembrete: null }, "Tarefa mudada.");
    const r = await usar(app, "adiar", { id: tarefa, para: "1h" }, "Tarefa adiada.");
    exigir(linhaDe(r, tarefa).includes(" · lembrete "), "a resposta do adiar não diz o lembrete");
    vistos.push(["tirar o lembrete", tarefa, "Tirou o lembrete"], ["adiar", tarefa, "Pôs lembrete"]);
  });
  await passo("5 mandar_para_o_lixo e tirar_do_lixo", async () => {
    exigir(linhaDe(await usar(app, "mandar_para_o_lixo", { ids: [tarefa] }, "Tarefa foi para o lixo."), tarefa).includes(" · Lixo"), "a resposta não diz Lixo");
    exigir(linhaDe(await usar(app, "tirar_do_lixo", { id: tarefa }, "Tarefa de volta em Próximas ações."), tarefa).includes(" · Próximas ações"),
      "a resposta não diz Próximas ações");
    vistos.push(["mandar_para_o_lixo", tarefa, "Foi para o lixo"], ["tirar_do_lixo", tarefa, "Saiu do lixo para Próximas ações"]);
  });
  await passo("6 criar_plano e concluir_escala", async () => {
    const r = await usar(app, "criar_plano", { destino: PLANO, escalas: [{ nome: ESCALA, tarefas: [{ titulo: DO_PLANO }] }] }, "Plano criado, em voo.");
    const plano = idDe(r, PLANO), daTarefa = idDe(r, DO_PLANO), escala = new RegExp(`"${escapar(ESCALA)}" \\(id ([^\\s,)]+)`).exec(r);
    meus.add(plano).add(daTarefa);
    exigir(escala, "a resposta não trouxe o id da escala");
    meus.add(escala[1]);
    vistos.push(["criar_plano", plano, "Criou o plano"], ["a tarefa do plano", daTarefa, "Criou em Próximas ações"]);
    await usar(app, "concluir_escala", { plano, escala: escala[1] }, "Escala concluída.");
    vistos.push(["concluir_escala", plano, "Mudou as escalas"]);
  });
  await passo("7 o_que_a_ia_mudou", () => conferirRegistro(app, vistos));
  await passo("8 listas", async () => {
    const desde = vistos.length;
    // a lista nasce como o app a cria: tick, relembrar desligado
    let r = await usar(app, "criar_lista", { nome: LISTA }, "Lista criada.");
    const lista = idDe(r, LISTA);
    exigir(linhaDe(r, lista).includes(" · relembrar desligado · "), "a resposta não diz o relembrar desligado");
    vistos.push(["criar_lista", `lista.${lista}`, `Criou a lista ${LISTA}`]);
    // o item 2 vai dentro do 1: dentro_de so aceita um item que ja esta na lista, entao sao dois pedidos
    const guardei = `Guardei 1 item em "${LISTA}".`;
    const item1 = idDe(await usar(app, "guardar_na_lista", { lista, itens: [{ titulo: ITEM_1 }] }, guardei), ITEM_1);
    meus.add(item1);
    r = await usar(app, "guardar_na_lista", { lista, itens: [{ titulo: ITEM_2, dentro_de: item1 }] }, guardei);
    const item2 = idDe(r, ITEM_2);
    meus.add(item2);
    exigir(linhaDe(r, item2).includes(` · dentro de "${ITEM_1}" (id ${item1})`), "a resposta não diz que o item 2 está dentro do 1");
    vistos.push(["guardar_na_lista do item 1", item1, `Guardou em ${LISTA}`], ["guardar_na_lista do item 2", item2, `Guardou em ${LISTA}`]);
    // os dois, cada um com o id, e o 2 recuado logo abaixo do 1
    const ver = (await usar(app, "ver_lista", { lista }, new RegExp(`^Lista ${escapar(`"${LISTA}" · id ${lista} · `)}`))).split("\n");
    const k = ver.findIndex((l) => l.startsWith(`- "${ITEM_1}" · id ${item1} · `));
    exigir(k >= 0, "o ver_lista não mostra o item 1 com o id");
    exigir((ver[k + 1] || "").startsWith(`  - "${ITEM_2}" · id ${item2} · `), "o ver_lista não mostra o item 2, com o id, dentro do 1");
    r = await usar(app, "mudar_item_da_lista", { id: item2, ticado: true }, `Item mudado na lista "${LISTA}".`);
    exigir(linhaDe(r, item2).includes(" · ticado "), "a resposta do mudar_item_da_lista não diz ticado");
    vistos.push(["mudar_item_da_lista", item2, `Ticou em ${LISTA}`]);
    r = await usar(app, "item_vira_tarefa", { id: item1, hoje: true }, `"${ITEM_1}" virou tarefa em Próximas ações e continua na lista "${LISTA}", com a marca.`);
    exigir(linhaDe(r, item1).includes(" · Próximas ações · "), "a resposta do item_vira_tarefa não diz Próximas ações");
    exigir(linhaDe(r, item1).includes(" · estrela de hoje"), "a resposta do item_vira_tarefa não diz a estrela de hoje");
    vistos.push(["item_vira_tarefa", item1, "Virou tarefa"]);
    await conferirRegistro(app, vistos.slice(desde));
  });
}

// Limpa as sobras de uma rodada que parou no meio, roda o roteiro e, sempre, limpa e confere que nao sobrou nada.
// O conferir procura tambem pelo id o que esta rodada criou e mandou apagar.
// Depois de um passo que falha, os seguintes nao rodam. Devolve true so se todas as linhas foram OK.
export async function rodar(app, { escrever = escreverLinha } = {}) {
  const meus = new Set(), apagadas = new Set(), rel = relator(escrever, meus);
  let parou = false;
  const passo = async (nome, fn) => {
    if (parou) return rel.falhou(nome, "não rodou, porque um passo anterior falhou");
    parou = !(await rel.tentar(nome, fn));
  };
  try {
    await passo("limpar sobras", async () => falarLimpeza(await limpar(app, { apagadas })));
    await roteiro(app, passo, meus);
  } finally {
    await rel.tentar("limpar no fim", async () => falarLimpeza(await limpar(app, { apagadas })));
    await rel.tentar("conferir", () => conferir(app, { ids: [...meus, ...apagadas] }));
  }
  return rel.ok;
}

if (import.meta.main) {
  protegerSaidas();
  const rel = relator(escreverLinha);
  let app = null, ok = false;
  await rel.tentar("abrir o app", async () => { app = await abrirApp({ pasta: pastaDoMcp() }); });
  if (app) {
    try { ok = await rodar(app); } catch (e) { rel.falhou("roteiro", e); } finally { app.fechar(); }
  }
  sair(ok && rel.ok ? 0 : 1);
}
