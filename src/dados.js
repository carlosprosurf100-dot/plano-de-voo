"use strict";
/* Dados do Plano de Voo: o que existe, onde fica guardado e como muda.
   Guardado na parte PRIVADA do banco da pagina (data/users/<id>/pv), que so o
   proprio dono le; o PC e o celular enxergam os mesmos dados. Sem banco (pagina
   aberta fora do Claude) roda em modo local, no navegador. */

/* arquivoJanela: o que PV.arquivo tem (Banco.buscarArquivo): { desde, completo } = tudo o que mudou desde `desde` (ms),
   completo = false quando a leitura parou no limite de paginas; null = os 500 mais recentes, ou nada lido ainda
   pagamentos (Financeiro) ficam fora dos itens; pagamentosLidos = false quando a ultima leitura deles falhou;
   pagamentosInteiros = false quando ela falhou ou veio cortada (ha abertas que ficaram de fora) */
const PV = { itens: new Map(), planos: new Map(), processos: new Map(), pagamentos: new Map(), pagamentosLidos: true, pagamentosInteiros: true, cfg: {}, arquivo: [], arquivoJanela: null, pronto: false, local: false, erro: "",
  precisaEntrar: false, email: "", pendentes: 0,
  tipos: new Map(), respostas: new Map(), frescoEm: 0, leuEm: 0,
  eu: null, compartilhamentos: [], pessoas: new Map(), donoDe: new Map() };  // eu: quem esta na conta; donoDe: item de OUTRA pessoa -> dono  // tipos de aviso; "item@quando" -> resposta; quando o banco foi lido inteiro
const ATIVAS = ["entrada", "proximas", "aguardando", "umdia", "referencia"];

/* Concluida para as contas do app (milhas, sequencia de dias, balanco, revisao, progresso): o item ticado de uma lista
   (lista = "colecao") tem feitoEm, mas nao e uma conquista. */
const contaComoFeita = i => !!i.feitoEm && i.lista !== "colecao";

const agora = () => Date.now();
const novoId = () => agora().toString(36) + Math.random().toString(36).slice(2, 7);
const dois = n => String(n).padStart(2, "0");
const diaISO = (d = new Date()) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
const inicioDoDia = () => new Date(new Date().setHours(0, 0, 0, 0)).getTime();
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* O banco entrega os dados CONGELADOS (nao se altera no lugar). A pagina altera itens e
   planos no lugar antes de gravar, entao todo dado lido do banco passa por uma copia.
   Sem isso, concluir, editar e jogar no lixo falhavam em silencio (defeito de 27/11/2026). */
const copia = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
/* Links https do titulo e da nota (o que veio do Compartilhar), sem repetir e sem a pontuacao do fim. */
function linksDoItem(it) {
  const achados = `${it.titulo || ""}\n${it.nota || ""}`.match(/https:\/\/[^\s<>"]+/g) || [];
  return [...new Set(achados.map(u => u.replace(u.includes("(") ? /[.,;:!?'…]+$/ : /[.,;:!?'…)\]]+$/, "")))].slice(0, 5);
}
function blocoLinks(it) {
  const links = linksDoItem(it);
  if (!links.length) return "";
  return `<div class="links">${links.map(u => `<a class="bt" href="${esc(u)}" target="_blank" rel="noopener">Abrir ${esc(u.slice(8).split(/[/?#]/)[0].replace(/^www\./, "").slice(0, 40))}</a>`).join("")}</div>`;
}
const linkSeguro = u => (typeof u === "string" && u.startsWith("https://") ? u : "");

function dataCurta(iso) {
  if (!iso) return "";
  const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  const dt = new Date(a, m - 1, d), hoje = inicioDoDia(), dif = Math.round((dt.getTime() - hoje) / 864e5);
  if (dif === 0) return "hoje";
  if (dif === 1) return "amanhã";
  if (dif === -1) return "ontem";
  return `${dois(d)}/${dois(m)}${a !== new Date().getFullYear() ? "/" + String(a).slice(2) : ""}`;
}
function quandoCurto(iso) {
  if (!iso) return "";
  const hora = String(iso).slice(11, 16);
  return dataCurta(iso) + (hora ? " " + hora : "");
}

function novoItem(campos) {
  const i = Object.assign({ id: novoId(), titulo: "", nota: "", lista: "entrada", hoje: null, sapo: false, contexto: "", contextos: [],
    urgente: false, importante: false, minutos: null, dia: null, quando: null, quem: "", plano: null, escala: null, fotos: [],
    criado: agora(), mudado: agora(), feitoEm: null, agenda: "" }, campos);
  if (campos && campos.contexto && !("contextos" in campos)) porLugares(i, [campos.contexto]);  // contexto == contextos[0], tambem nos exemplos
  return i;
}
function novoPlano(campos) {
  return Object.assign({ id: novoId(), destino: "", porque: "", data: null, rumo: "", escalas: [], chega: [], tempestades: [], diario: [],
    estado: "em_voo", criado: agora(), mudado: agora() }, campos);
}

/* ---- leituras ---- */
const itensDe = lista => [...PV.itens.values()].filter(i => i.lista === lista).sort((a, b) => b.criado - a.criado);
const abertos = lista => itensDe(lista).filter(i => !i.feitoEm);
/* Tres datas independentes: `hoje` (a estrela), `dia` (dia marcado, sem tocar) e `quando` (lembrete,
   com hora, que toca). E de hoje o que tem a estrela ou cujo dia ja chegou. */
/* Planejada para depois de hoje: o lembrete, o dia marcado ou a estrela ja estao num dia que ainda nao chegou. */
const planejadaParaDepois = (i, hoje = diaISO()) => !!((i.quando && String(i.quando).slice(0, 10) > hoje) || (i.dia && i.dia > hoje) || (i.hoje && i.hoje > hoje));
/* A estrela de hoje manda. Uma estrela velha ou um dia que ja chegou so valem se nada a planejou para depois:
   o lembrete adiado para amanha tira a tarefa de hoje (09/12/2026). O prazo que chegou puxa por conta propria (fila.js). */
const marcadaParaHojeEm = (i, h) => { return i.hoje === h || (!!((i.hoje && i.hoje < h) || (i.dia && i.dia <= h)) && !planejadaParaDepois(i, h)); };
const marcadaParaHoje = i => marcadaParaHojeEm(i, diaISO());
/* De hoje por si, a regra do Hoje (paraHoje): a estrela ou o dia marcado, o prazo que chegou (fila.js) ou o lembrete de
   hoje ou de antes. */
const deHojePorSi = (i, h = diaISO(), agoraMs = agora()) =>
  !!(marcadaParaHojeEm(i, h) || prazoPuxaParaHoje(i, agoraMs) || (i.quando && String(i.quando).slice(0, 10) <= h));
/* Os passos (passos.js) mudam o "de hoje" de tres jeitos: a mae com passo aberto sai (os passos aparecem no lugar dela),
   o passo da vez (o primeiro aberto) herda o "de hoje" da mae aberta, e o passo concluido no dia h de uma mae de hoje
   continua de hoje (aparece em Feitas: o passo pequeno feito tambem se ve). O passo com data propria vale por si, e o
   passo planejado para depois (o "Amanha" do menu rapido) nao herda: sai de hoje mesmo com a mae de hoje (18/12/2026).
   porSi: a regra de quem pergunta, para um item sozinho. Os passos so sao procurados quando a resposta depende deles. */
function deHojeComPassos(i, porSi, itens, h) {
  const l = itens == null || Array.isArray(itens) ? itens : [...itens];  // um iteravel so se le uma vez
  const mae = maeDe(i), feitoNoDia = !!i.feitoEm && (!h || diaISO(new Date(i.feitoEm)) === h);
  const vale = porSi(i) || (!!mae && porSi(mae) && (feitoNoDia || (!i.feitoEm && !mae.feitoEm && !planejadaParaDepois(i, h || diaISO()) && (passoDaVez(mae.id, l) || {}).id === i.id)));
  return vale && !temPassoAberto(i, l);
}
/* De hoje, com os passos: o que o Hoje mostra (paraHoje, telas-hoje.js). itens: padrao PV.itens. */
const deHoje = (i, h = diaISO(), agoraMs = agora(), itens) => deHojeComPassos(i, x => deHojePorSi(x, h, agoraMs), itens, h);
/* ehDeHojeEm: a mesma regra para um dia dado (celebracao.js), com as mesmas duas excecoes dos passos; o prazo que chegou
   conta pelo relogio de agora. */
const ehDeHojeEm = (i, h) => ATIVAS.includes(i.lista) && i.lista !== "referencia" &&
  deHojeComPassos(i, x => marcadaParaHojeEm(x, h) || venceHoje(x, agora()), undefined, h);
const ehDeHoje = i => ehDeHojeEm(i, diaISO());
function listaDeHoje() {
  return [...PV.itens.values()].filter(ehDeHoje)
    .sort((a, b) => (!!a.feitoEm - !!b.feitoEm) || (b.sapo - a.sapo) || (a.criado - b.criado));
}
/* Com data: todo lembrete e todo dia marcado que ainda nao chegou; com os dois, vale o primeiro. */
const primeiraData = i => [i.quando, i.dia && i.dia > diaISO() ? i.dia : null].filter(Boolean).map(String).sort()[0] || "";
const agendados = () => [...PV.itens.values()].filter(i => primeiraData(i) && !i.feitoEm && ATIVAS.includes(i.lista))
  .sort((a, b) => primeiraData(a).localeCompare(primeiraData(b)));
const planosVivos = () => [...PV.planos.values()].filter(p => p.estado === "em_voo").sort((a, b) => b.criado - a.criado);
/* Arrumacao diaria (a pagina chama uma vez por dia): o que foi concluido ate ontem vai para o arquivo, sem a estrela,
   o dia e o sapo. A anotacao e o passo concluido nao saem do lugar (o passo continua no plano), e o passo concluido de
   uma tarefa ainda aberta espera por ela (esperaAMae, passos.js): os dois vao juntos, depois que ela se concluir. A mae
   concluida que ainda tem passo aberto (concluida fora da ficha) tambem fica: o acerto (maesParaAcertar) a resolve
   antes, e guardada ela deixaria os passos abertos soltos. */
function guardarConcluidas() {
  const corte = inicioDoDia(), comPassoAberto = maesComPassoAberto();
  for (const i of [...PV.itens.values()]) if (contaComoFeita(i) && i.feitoEm < corte && ATIVAS.includes(i.lista) && i.lista !== "referencia" && !esperaAMae(i) && !comPassoAberto.has(i.id)) {
    /* o item de Um dia (sem de cima) conclui e continua na lista dele, ticado: lembra de onde veio e que era so item. A
       tarefa perde a marca que ficou de outra vez (ela faria a linha "feito" ser lida como so item, situacaoNaLista) */
    const eraItem = i.lista === "umdia" && !i.pai;
    lembrarDaLista(i);
    Object.assign(i, { lista: "feito", hoje: null, dia: null, sapo: false }, eraItem ? { eraItem: true } : {});
    if (!eraItem) delete i.eraItem;
    Banco.item(i);
  }
}

/* Dados de exemplo: so aparecem no modo local, quando ainda nao ha nada. */
function EXEMPLOS() {
  const hoje = diaISO(), p = "ex-plano", e1 = "ex-e1", e2 = "ex-e2", e3 = "ex-e3", daqui = dias => diaISO(new Date(agora() + dias * 864e5));
  const it = c => novoItem(Object.assign({ exemplo: true }, c));
  return {
    cfg: { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "ex-sub", nome: "Exames" }] },
      /* a grade de hoje existe mesmo no fim de semana, para a previa mostrar o Hoje em blocos */
      ["grade." + new Date(agora()).getDay()]: GRADE_DE_FABRICA.map(b => Object.assign({}, b)),
      /* uma lista de exemplo, em kanban: some junto com os exemplos (ajustes.js) */
      "lista.ex-filmes": { nome: "Exemplo: filmes", ordem: 1, ver: "quadro", relembrar: false, exemplo: true, criada: agora() } },  // sem `colunas`: valem as de fabrica (Ideia, Em andamento, Feito)
    itens: [
      it({ id: "ex-1", titulo: "Exemplo: ideia de vitrine nova para o site", lista: "entrada" }),
      it({ id: "ex-2", titulo: "Exemplo: print do concorrente que vi no Instagram", lista: "entrada" }),
      it({ id: "ex-3", titulo: "Exemplo: ligar para a transportadora", lista: "proximas", hoje, sapo: true, contexto: "celular", minutos: 10, urgente: true, importante: true, quando: hoje + "T10:00" }),
      it({ id: "ex-4", titulo: "Exemplo: revisar preços da coleção nova", lista: "proximas", hoje, contexto: "pc", minutos: 45, importante: true, prazo: hoje }),
      /* os passos do ex-4 (passos.js), com os ids que a conversao dos passos antigos daria */
      it({ id: "p-ex-4-ex-s1", titulo: "Separar a planilha de custos", lista: "proximas", pai: "ex-4", ordem: 0, feitoEm: agora() }),
      it({ id: "p-ex-4-ex-s2", titulo: "Comparar com o preço do concorrente", lista: "proximas", pai: "ex-4", ordem: 1 }),
      it({ id: "ex-5", titulo: "Exemplo: escolher 3 fornecedores para pedir amostra", lista: "proximas", contexto: "pc", minutos: 30, plano: p, escala: e1, importante: true }),
      it({ id: "ex-8", titulo: "Exemplo: enviar as medidas das modelos", lista: "proximas", dia: daqui(6), plano: p, escala: e1 }),
      it({ id: "ex-9", titulo: "Exemplo: pedir as peças-piloto", lista: "passo", plano: p, escala: e2 }),
      it({ id: "ex-10", titulo: "Exemplo: testar o tecido", lista: "passo", plano: p, escala: e2 }),
      it({ id: "ex-11", titulo: "Exemplo: comparar preço e prazo", lista: "passo", plano: "ex-voo", escala: "ex-v2" }),
      it({ id: "ex-12", titulo: "Exemplo: marcar o check-up", lista: "proximas", rota: "saude", sub: "ex-sub", milhas: 500, prazo: daqui(1), minutos: 15 }),
      it({ id: "ex-13", titulo: "Exemplo: arrumar a gaveta de cabos", lista: "proximas", contexto: "casa", minutos: 20, hoje, bloco: { dia: hoje, id: "h1430" } }),
      it({ id: "ex-6", titulo: "Exemplo: resposta do contador sobre o DAS", lista: "aguardando", quem: "Contador" }),
      it({ id: "ex-7", titulo: "Exemplo: curso de fotografia de produto", lista: "umdia" }),
      it({ id: "ex-l1", titulo: "Exemplo: Interestelar", lista: "colecao", colecao: "ex-filmes", coluna: "ideia", ordemLista: 1 }),
      it({ id: "ex-l2", titulo: "Exemplo: ver um clássico do cinema mudo", lista: "colecao", colecao: "ex-filmes", coluna: "andamento", ordemLista: 2 }),
      it({ id: "ex-l3", titulo: "Exemplo: trilha sonora", lista: "colecao", colecao: "ex-filmes", dentroDe: "ex-l1", ordemLista: 3 }),
      it({ id: "ex-anot", titulo: "Exemplo: resultado do colesterol", lista: "referencia", rota: "saude", sub: "ex-sub", nota: "Pedir 2ª via no laboratório" }),
    ],
    planos: [novoPlano({
      id: p, exemplo: true, destino: "Exemplo: lançar a linha própria de lingerie", porque: "Margem maior e marca que é nossa",
      rumo: "Crescer a empresa", rota: "trabalho", data: null, chega: [{ plano: "ex-destino", escala: null }],
      escalas: [{ id: e1, nome: "Fornecedor escolhido", feita: false }, { id: e2, nome: "Peças-piloto aprovadas", feita: false, data: daqui(45) }, { id: e3, nome: "Fotos e anúncios prontos", feita: false }],
      tempestades: [{ id: "ex-t1", nome: "Amostra chega com defeito", escala: e2, planoB: "Ter um segundo fornecedor aquecido", resolvida: false }],
      diario: [{ t: agora(), texto: "Plano criado de trás para frente: do lançamento até o primeiro passo." }],
    }), novoPlano({
      id: "ex-destino", exemplo: true, final: true, rota: "trabalho", destino: "Exemplo: empresa com o dobro do lucro",
    }), novoPlano({
      id: "ex-voo", exemplo: true, destino: "Exemplo: amostras comparadas", rumo: "Crescer a empresa", chega: [{ plano: p, escala: e1 }],
      escalas: [{ id: "ex-v1", nome: "Amostras pedidas", feita: true }, { id: "ex-v2", nome: "Amostras recebidas", feita: false }],
    }), novoPlano({
      id: "ex-rascunho", exemplo: true, estado: "rascunho", destino: "Exemplo: marca registrada", rumo: "Crescer a empresa", chega: [{ plano: p, escala: e3 }],
    })],
  };
}
