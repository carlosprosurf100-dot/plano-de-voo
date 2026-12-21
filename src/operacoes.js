// As acoes sobre uma tarefa, so a parte dos dados: criar, editar, concluir, adiar, lixo e repetir.
// Sem tela: nada de brinde, celebracao, desenhar nem pergunta. As telas (ficha.js, folhas-tarefa.js, agente-ia.js)
// guardam a parte visual e chamam estas funcoes para gravar; o servidor MCP chama as mesmas, sem pagina nenhuma.
// Tudo e sincrono, grava pelo Banco e devolve o item vivo (o que esta em PV.itens ou, concluido, em PV.arquivo).
// A ficha (salvarItem, ficha.js) NAO passa por aqui: ela edita a partir do estado da folha (E), e reescreve-la seria
// mexer na tela inteira. aplicarCampos chama os mesmos ajudantes que ela; uma regra que mora so dentro do salvarItem
// pode se afastar daqui (a lista fica no relatorio da tarefa).

const OP_CAMPOS = ["titulo", "nota", "lista", "hoje", "dia", "quando", "prazo", "urgente", "importante", "sapo", "minutos", "lugares", "quem", "plano", "escala"];
const OP_LISTAS = [...ATIVAS, "passo"];

function opAcharViva(id) {
  const it = acharItem(id);
  if (!it) throw new Error("nao achei a tarefa " + id);
  return it;
}
/* AAAA-MM-DD que existe no calendario (30/02 nao existe) */
const opDataReal = v => {
  if (!ehDataISO(v)) return false;
  const [a, m, d] = v.split("-").map(Number), x = new Date(Date.UTC(a, m - 1, d));
  return x.getUTCFullYear() === a && x.getUTCMonth() === m - 1 && x.getUTCDate() === d;
};
/* AAAA-MM-DDTHH:MM com a data no calendario e a hora entre 00:00 e 23:59 */
const opDataHora = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && opDataReal(v.slice(0, 10)) && Number(v.slice(11, 13)) < 24 && Number(v.slice(14, 16)) < 60;
const opDia = (v, nome) => {
  if (v !== null && v !== "" && !opDataReal(v)) throw new Error(`${nome} invalido (use AAAA-MM-DD): ${v}`);
  return v || null;
};

/* Aplica `campos` em `it` (muda o proprio `it`, nao grava nada). Campo que nao existe aqui e erro, nunca ignorado. */
function aplicarCampos(it, campos, hojeISO = diaISO()) {
  const c = campos || {};
  for (const k of Object.keys(c)) if (!OP_CAMPOS.includes(k)) throw new Error("campo desconhecido: " + k);
  const antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null };
  /* como o salvarItem: na origem de um plano e na anotacao o plano e a escala nao se mexem. Aqui e erro, nao silencio */
  if (("plano" in c || "escala" in c) && (antes.lista === "origem" || antes.lista === "referencia"))
    throw new Error(`a tarefa em ${antes.lista === "origem" ? "Origem" : "Referencia"} nao aceita plano nem escala`);
  if ("titulo" in c) { const t = fxTitulo({ titulo: c.titulo }); if (t) it.titulo = t; }  // titulo vazio nao apaga o que ja existe
  if ("nota" in c) it.nota = String(c.nota == null ? "" : c.nota).trim();
  if ("quem" in c) it.quem = String(c.quem == null ? "" : c.quem).trim();
  if ("urgente" in c) it.urgente = !!c.urgente;
  if ("importante" in c) it.importante = !!c.importante;
  if ("minutos" in c) it.minutos = c.minutos == null || c.minutos === "" ? null : Math.min(600, Math.max(1, Math.round(Number(c.minutos)))) || null;
  if ("lugares" in c) porLugares(it, c.lugares);
  if ("lista" in c) {
    if (!OP_LISTAS.includes(c.lista)) throw new Error("lista invalida: " + c.lista);
    it.lista = c.lista;
  }
  if ("plano" in c || "escala" in c) {
    if ("plano" in c) it.plano = c.plano || null;
    const p = it.plano ? PV.planos.get(it.plano) : null;
    it.escala = p ? escalaValida(p, "escala" in c ? c.escala : it.escala) : null;
  }
  /* as datas, na ordem em que uma nao desfaz a outra: o dia, a estrela, o lembrete, o prazo, o sapo */
  if ("dia" in c) {
    it.dia = opDia(c.dia, "dia");
    if (it.dia && it.dia > hojeISO && it.hoje) {  // um dia que ainda nao chegou tira a estrela, e o bloco dela
      it.hoje = null;
      if (it.bloco && it.bloco.dia !== it.dia) it.bloco = null;
    }
  }
  if ("hoje" in c) {
    if (c.hoje) {  // estrela (alternarHoje ligando): so poe a de hoje, o dia e o bloco ficam como estao
      it.hoje = hojeISO;
    } else {  // sem estrela (a regra do alternarHoje): o dia que ja chegou, o sapo e o bloco de hoje saem junto
      it.hoje = null; it.sapo = false;
      if (it.dia && it.dia <= hojeISO) it.dia = null;
      if (it.bloco && it.bloco.dia === hojeISO) it.bloco = null;
    }
  }
  if ("quando" in c) {
    if (c.quando && !opDataHora(c.quando)) throw new Error("quando invalido (use AAAA-MM-DDTHH:MM): " + c.quando);
    it.quando = c.quando || null;
    if (it.quando) {
      it.bloco = null;  // o horario manda; guardado junto, o bloco velho voltaria quando o horario saisse
      if (it.alarme == null) it.alarme = "lembrete";
    }
  }
  if ("prazo" in c) {
    const p = fxPrazo({ prazo: c.prazo });
    if (p && !(opDataReal(p) || opDataHora(p))) throw new Error("prazo invalido (use AAAA-MM-DD ou AAAA-MM-DDTHH:MM): " + p);
    it.prazo = p || null;
  }
  if ("sapo" in c) {
    it.sapo = !!c.sapo;
    if (it.sapo && !marcadaParaHojeEm(it, hojeISO)) it.hoje = hojeISO;  // o sapo e de hoje (alternarSapo)
  }
  /* as listas que mandam sobre o resto, como no fim do salvarItem */
  if (antes.lista === "origem" && it.lista !== "origem") delete it.antes;
  if (it.lista === "passo" && !it.plano) it.lista = "proximas";  // passo sem plano nao existe: vira proxima acao
  if (it.lista === "passo") voltarAPasso(it);
  if (it.lista !== antes.lista || (it.plano || null) !== antes.plano || (it.escala || null) !== antes.escala) delete it.depois;
  if (it.lista === "referencia") paraAnotacao(it);
  return it;
}

/* So um sapo aberto por vez: quem ganha o sapo tira o das outras (grava as outras; o `it` fica para quem chamou). */
function opTirarOutroSapo(it) {
  if (!it.sapo) return;
  for (const o of [...PV.itens.values()]) if (o.id !== it.id && o.sapo && !o.feitoEm) { o.sapo = false; Banco.item(o); }
}

function criarTarefa(campos) {
  const c = Object.assign({ lista: "proximas" }, campos);
  if (!fxTitulo({ titulo: c.titulo })) throw new Error("a tarefa precisa de um titulo");
  const it = aplicarCampos(novoItem({ lista: "proximas" }), c);
  opTirarOutroSapo(it);
  Banco.item(it);
  return acharItem(it.id) || it;
}

function editarTarefa(id, campos) {
  const it = aplicarCampos(copia(opAcharViva(id)), campos);
  opTirarOutroSapo(it);
  Banco.item(it);
  /* a tarefa concluida mora em PV.arquivo: a copia nova toma o lugar dela (como o salvarItem) */
  PV.arquivo = PV.arquivo.map(i => (i.id === it.id ? it : i)).filter(i => i.id !== it.id || !ATIVAS.includes(it.lista));
  return acharItem(id) || it;
}

/* Concluir (feita = true) ou reabrir (false). A mae leva os passos abertos junto, e o passo acerta a mae
   (mae feita <=> todos os passos feitos, passos.js). Ja estando como pedido, nada muda. */
function concluirTarefa(id, feita, ms = agora()) {
  const it = opAcharViva(id);
  if (!!it.feitoEm === !!feita) return { item: it, passos: [] };
  const mae = maeDe(it), maeId = mae ? mae.id : null;
  const passos = feita ? concluirComPassos(it, ms) : reabrirComPassos(it);
  acertarMae(maeId, ms);
  return { item: acharItem(id) || it, passos };
}

/* "amanha" (o dia de amanha; com lembrete, a mesma hora amanha, sem a estrela nem o bloco) ou 10 e 60 minutos. */
function adiarTarefa(id, opcao, ms = agora()) {
  const it = opAcharViva(id);
  let campos;
  if (opcao === "amanha") {
    campos = it.quando ? { quando: adiarPara(it.quando, "amanha", ms), hoje: null, bloco: null } : { dia: diaMais(ms, 1), hoje: null, bloco: null };
  } else if (Number(opcao) === 10 || Number(opcao) === 60) {
    campos = estrelaNoDia(it, { quando: adiarPara(it.quando, Number(opcao), ms) });  // a estrela segue o dia do lembrete
  } else throw new Error('opcao de adiamento invalida (use "amanha", 10 ou 60): ' + opcao);
  Banco.item(Object.assign(copia(it), campos), { porAdiar: true });
  return acharItem(id) || it;
}

/* Para o lixo. Nunca apaga de vez, nem a que ja esta no lixo (isso e da tela). Devolve tambem o que a tela precisa
   para o brinde e o Desfazer: a lista de antes, os passos levados e a mae que fechou junto.
   - a mae leva os passos abertos (lixoCom: <mae>);
   - o ultimo passo aberto, com os outros feitos: a mae se conclui agora, gravada antes de o passo sair, para que outro
     aparelho nunca veja a mae aberta sem passo aberto;
   - sem passo nenhum depois dele, a mae volta a ser uma tarefa comum. */
function mandarParaOLixoComRastro(id, ms = agora()) {
  const it = opAcharViva(id);
  const antes = it.lista, mae = maeDe(it);
  const fechaAMae = !!mae && !mae.feitoEm && !it.feitoEm && ATIVAS.includes(mae.lista) &&
    passosAbertosDe(mae.id).every(p => p.id === it.id) && filhosDe(mae.id).some(f => f.id !== it.id);
  const eraDeHoje = fechaAMae && [it, mae].some(ehDeHoje);
  const m = fechaAMae ? acharItem(mae.id) || mae : null;
  if (m) { m.feitoEm = ms; Banco.item(m); }
  it.lista = "lixo";
  Banco.item(it);
  const levados = passosParaOLixo(it);
  return { item: acharItem(id) || it, antes, levados, maeConcluida: m, eraDeHoje };
}
const mandarParaOLixo = (id, ms = agora()) => mandarParaOLixoComRastro(id, ms).item;

/* Do lixo (ou dos concluidos) de volta para Proximas acoes. A mae traz os passos que foram com ela e os do arquivo;
   o passo traz a mae de volta, aberta. Devolve tambem quantos passos voltaram do lixo, para o brinde da tela. */
function tirarDoLixoComPassos(id) {
  const it = opAcharViva(id);
  Object.assign(it, { lista: "proximas", feitoEm: null }, it.lixoCom ? { lixoCom: null } : {});
  Banco.item(it);
  PV.arquivo = PV.arquivo.filter(i => i.id !== it.id);
  const doLixo = restaurarPassosDaMae(it.id);
  restaurarMaeDoPasso(it);
  return { item: acharItem(id) || it, doLixo };
}
const tirarDoLixo = id => tirarDoLixoComPassos(id).item;

/* Faz a tarefa se repetir (so as de Proximas e Aguardando): grava a serie, a tarefa vira a primeira ocorrencia e as
   proximas nascem na hora (o padrao do fxRepeticaoAoSalvar). */
function repetirTarefa(id, regra) {
  const vivo = opAcharViva(id), r = regraValida(regra);
  if (!r) throw new Error("regra de repeticao invalida");
  if (!["proximas", "aguardando"].includes(vivo.lista)) throw new Error("so tarefa em Proximas acoes ou Aguardando pode se repetir");
  if (serieDoItem(vivo)) throw new Error("a tarefa ja se repete");
  const it = copia(vivo), gerar = criarSerieDoItem(it, r);
  Banco.item(it);
  gerar();
  return acharItem(id) || it;
}
