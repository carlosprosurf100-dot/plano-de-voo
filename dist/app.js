"use strict";
/* Qual banco este aparelho usa. Tres jeitos, nesta ordem: o link #conectar= (quem recebe o link de quem montou o banco),
   a conexao guardada no aparelho (pv:banco) e o banco padrao (config.js). Sem efeito ao carregar: so funcoes e o estado
   Conexao; quem chama a partida e o config.js. A chave do link tem que ser a PUBLICA (anon) do proprio projeto. */
const SITE_DO_PLANO = "https://carlosprosurf100-dot.github.io/plano-de-voo/";
const CONEXAO_CHAVE = "pv:banco";
/* atual: a conexao em uso; pedido: link de outro banco que nao foi aceito porque o aparelho tem coisa nao enviada;
   linkInvalido: abriram um #conectar= que nao vale */
const Conexao = { atual: null, pedido: null, linkInvalido: false };

/* base64url (sem os "=") <-> texto UTF-8 */
function conexaoTexto64(b64) {
  const limpo = String(b64).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(limpo + "=".repeat((4 - (limpo.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}
function conexao64Texto(texto) {
  const bytes = new TextEncoder().encode(texto);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function conexaoJson64(b64) {
  try { return JSON.parse(conexaoTexto64(b64)); } catch (e) { return null; }
}

/* a chave tem que ser um JWT de tres partes, role anon, do mesmo ref */
function conexaoChaveVale(chave, ref) {
  if (typeof chave !== "string") return false;
  const partes = chave.split(".");
  if (partes.length !== 3 || !partes.every(p => /^[A-Za-z0-9_-]+$/.test(p))) return false;
  const corpo = conexaoJson64(partes[1]);
  return !!corpo && typeof corpo === "object" && corpo.role === "anon" && corpo.ref === ref;
}
function conexaoNomeVale(nome) {
  return typeof nome === "string" && nome.trim().length >= 1 && nome.trim().length <= 40 && !/[\u0000-\u001f\u007f-\u009f]/.test(nome.trim());
}
/* { ref, chave, nome } vindo de fora -> a conexao completa, ou null */
function conexaoMontar(ref, chave, nome) {
  if (typeof ref !== "string" || !/^[a-z]{20}$/.test(ref) || !conexaoChaveVale(chave, ref) || !conexaoNomeVale(nome)) return null;
  return { ref, url: "https://" + ref + ".supabase.co", chave, nome: nome.trim() };
}

/* o link inteiro (...#conectar=X) ou so o X; espaco em volta e texto depois do X (o resto da mensagem do WhatsApp) nao contam */
function conexaoDoLink(texto) {
  const t = String(texto == null ? "" : texto).trim();
  const i = t.indexOf("#conectar=");
  const m = /^[A-Za-z0-9_-]+/.exec(i >= 0 ? t.slice(i + "#conectar=".length) : t);
  if (!m) return null;
  const o = conexaoJson64(m[0]);
  return o && typeof o === "object" ? conexaoMontar(o.u, o.k, o.n) : null;
}
function linkDeConexao({ ref, chave, nome }) {
  return SITE_DO_PLANO + "#conectar=" + conexao64Texto(JSON.stringify({ u: ref, k: chave, n: nome }));
}

/* Banco gratis pausado (o Supabase pausa o que fica uma semana sem uso). Medido num projeto de verdade: pausado, o banco
   responde HTTP 540 "Project paused", ou nem chega a responder (erro de rede). So vale para o banco de uma pessoa: o
   banco padrao e pago e nao pausa. */
const TEXTO_PAUSADO = "O banco deste Plano de Voo não está respondendo, e o mais provável é que esteja pausado: o Supabase pausa banco grátis que fica uma semana sem uso. Para religar, entre em supabase.com, abra o projeto plano-de-voo e toque em “Resume project” (ou peça a quem instalou o app para você). Seus dados voltam como estavam.";
function bancoPausado(status, corpo) {
  return status === 540 || (status >= 500 && /paused/i.test(String(corpo == null ? "" : corpo)));
}
/* este aparelho usa o banco de uma pessoa (nao o padrao)? */
function conexaoDePessoa() { return !!Conexao.atual && !Conexao.atual.padrao; }
/* so depois de uma leitura ou envio que ja falhou. Nunca lanca. */
async function conferirPausa(url, chave) {
  const pedir = async (alvo, opcoes) => {
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const relogio = ctl ? setTimeout(() => ctl.abort(), 8000) : null;
    try { return await fetch(alvo, Object.assign({ cache: "no-store" }, opcoes, ctl ? { signal: ctl.signal } : {})); }
    finally { if (relogio) clearTimeout(relogio); }
  };
  try {
    let r;
    try { r = await pedir(url + "/auth/v1/health", { headers: { apikey: chave } }); }
    catch (e) {
      // o banco nao respondeu: se o site do plano responde, a internet esta boa e o banco e que esta mudo
      try { const s = await pedir(SITE_DO_PLANO + "icone.png", { method: "HEAD" }); return !!s.ok; } catch (e2) { return false; }
    }
    let corpo = "";
    try { corpo = await r.text(); } catch (e) { corpo = ""; }
    return bancoPausado(r.status, corpo);
  } catch (e) { return false; }
}

function conexaoGuardada(guarda) {
  try {
    const o = JSON.parse(guarda.getItem(CONEXAO_CHAVE));
    const c = o && typeof o === "object" ? conexaoMontar(o.ref, o.chave, o.nome) : null;
    return c && o.url === c.url ? c : null;
  } catch (e) { return null; }
}

function conexaoChavesDoAparelho(guarda) {
  const chaves = [];
  for (let i = 0; i < guarda.length; i++) chaves.push(guarda.key(i));
  return chaves;
}
/* quantas mudancas esperam para subir (pv:fila) */
function conexaoFilaTamanho(guarda) {
  try { const fila = JSON.parse(guarda.getItem("pv:fila")); return Array.isArray(fila) ? fila.length : 0; } catch (e) { return 0; }
}
/* limpo = nada esperando para ser enviado e nenhuma sessao de outro banco */
function aparelhoLimpo(guarda) {
  const fila = guarda.getItem("pv:fila");
  if (fila && fila !== "[]") return false;
  return !conexaoChavesDoAparelho(guarda).some(k => String(k).startsWith("pv-sessao"));
}
/* trocar de banco: sai o que e do banco antigo; ficam o aparelho, o lugar, o mapa e o aviso dispensado */
function limparAparelho(guarda) {
  for (const k of conexaoChavesDoAparelho(guarda)) if (/^pv-sessao/.test(k)) guarda.removeItem(k);
  for (const k of [CONEXAO_CHAVE, "pv:fila", "pv:cache", "pv:fotos-pendentes"]) guarda.removeItem(k);
}

/* o banco que esta pagina usa; mexe em Conexao */
function conexaoNaPartida(padrao, guarda, endereco, historico) {
  const guardada = conexaoGuardada(guarda);
  const usada = guardada ? { ...guardada, padrao: false }
    : { ref: (/^https:\/\/([a-z0-9]+)\./.exec(padrao.url) || [])[1] || "", url: padrao.url, chave: padrao.chave, nome: "", padrao: true };
  let escolhida = usada;
  const hash = endereco && typeof endereco.hash === "string" ? endereco.hash : "";
  if (hash.startsWith("#conectar=")) {
    historico.replaceState(historico.state, "", endereco.pathname + endereco.search);
    const link = conexaoDoLink(hash);
    if (!link) Conexao.linkInvalido = true;
    else if (link.ref !== usada.ref) {
      if (aparelhoLimpo(guarda)) {
        limparAparelho(guarda);
        guarda.setItem(CONEXAO_CHAVE, JSON.stringify(link));
        escolhida = { ...link, padrao: false };
      } else Conexao.pedido = link;
    }
  }
  Conexao.atual = escolhida;
  return escolhida;
}

/* trocar o banco deste aparelho: sai da conta do banco antigo (se falhar, segue), limpa o que era dele, guarda o novo
   (c) ou volta ao padrao (null) e recarrega a pagina */
async function trocarDeBanco(c) {
  if (typeof PV !== "undefined" && PV.email) { try { await Banco.sair(); } catch (e) { /* sem rede: o aparelho sai do banco mesmo assim */ } }
  limparAparelho(localStorage);
  if (c) localStorage.setItem(CONEXAO_CHAVE, JSON.stringify({ ref: c.ref, url: c.url, chave: c.chave, nome: c.nome }));
  else localStorage.removeItem(CONEXAO_CHAVE);
  location.reload();
}

/* o que a partida avisa, uma vez, quando o primeiro desenho acaba (aoMudarDados, acoes.js): o link de outro banco que
   espera resposta, ou o link que nao vale. Vale tambem antes de entrar: quem abre o link pode nao estar logado. */
let conexaoPerguntou = false;
function conexaoAvisarNaPartida() {
  if (conexaoPerguntou) return;
  conexaoPerguntou = true;
  if (Conexao.linkInvalido) {
    Conexao.linkInvalido = false;
    const aviso = "O link de conexão aberto não é válido. Peça o link de novo.";
    // a tela de entrar nao mostra PV.erro; e logado, a primeira leitura do banco apagaria um PV.erro na hora
    if (PV.precisaEntrar) { Entrar.erro = aviso; desenhar(); } else brinde(aviso);
  }
  const c = Conexao.pedido;
  if (!c) return;
  const n = conexaoFilaTamanho(localStorage);
  const texto = `Este link liga este aparelho ao banco de <b>${esc(c.nome)}</b>. Trocar agora tira este aparelho do banco atual` +
    (n > 0 ? `, e ${plural(n, "mudança que ainda não subiu se perde", "mudanças que ainda não subiram se perdem")}` : "") + ".";
  confirmar(texto, "Trocar", () => trocarDeBanco(c), { html: true, cancelar: "Manter", aoFechar: () => { Conexao.pedido = null; } });
}

const TIPOS_PADRAO = {"lembrete": {"nome": "Lembrete", "simbolo": "sino", "passos": [{"espera": 0, "jeito": "bipar", "bipes": 1}, {"espera": 5, "jeito": "bipar", "bipes": 2}, {"espera": 5, "jeito": "bipar", "bipes": 3}], "repetir": {"espera": 15, "vezes": 0}}, "urgente": {"nome": "Urgente", "simbolo": "sirene", "passos": [{"espera": 0, "jeito": "vibrar", "bipes": 0}, {"espera": 1, "jeito": "vibrar", "bipes": 0}, {"espera": 1, "jeito": "bipar", "bipes": 1}, {"espera": 1, "jeito": "bipar", "bipes": 1}, {"espera": 1, "jeito": "furar", "bipes": 1}, {"espera": 1, "jeito": "furar", "bipes": 2}, {"espera": 1, "jeito": "furar", "bipes": 3}, {"espera": 1, "jeito": "furar", "bipes": 4}, {"espera": 1, "jeito": "furar", "bipes": 5}, {"espera": 1, "jeito": "furar", "bipes": 6}, {"espera": 1, "jeito": "furar", "bipes": 7}, {"espera": 1, "jeito": "furar", "bipes": 8}, {"espera": 1, "jeito": "furar", "bipes": 9}, {"espera": 1, "jeito": "furar", "bipes": 10}], "repetir": {"espera": 15, "vezes": 3}}, "um": {"nome": "Um aviso só", "simbolo": "sino", "passos": [{"espera": 0, "jeito": "bipar", "bipes": 1}], "repetir": {"espera": 15, "vezes": 0}}};
"use strict";
/* Banco padrao (o do Carlos) e chave PUBLICA (anon); conexao.js escolhe o banco do aparelho: link, guardado ou este. */
const NUVEM = conexaoNaPartida({ url: "https://nuwspqbuemkwinrfwqri.supabase.co", chave: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im51d3NwcWJ1ZW1rd2lucmZ3cXJpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MTI5MTcsImV4cCI6MjExMTM4ODkxN30.GyPGE-08GCWXyU_Tho32nS_kdpGAg8v4WH22lT-ROJQ" }, globalThis.localStorage, globalThis.location, globalThis.history);

"use strict";
/* Dados do Plano de Voo: o que existe, onde fica guardado e como muda.
   Guardado na parte PRIVADA do banco da pagina (data/users/<id>/pv), que so o
   proprio dono le; o PC e o celular enxergam os mesmos dados. Sem banco (pagina
   aberta fora do Claude) roda em modo local, no navegador. */

const PV = { itens: new Map(), planos: new Map(), processos: new Map(), cfg: {}, arquivo: [], pronto: false, local: false, erro: "",
  precisaEntrar: false, email: "", pendentes: 0,
  tipos: new Map(), respostas: new Map(), frescoEm: 0, leuEm: 0 };  // tipos de aviso; "item@quando" -> resposta; quando o banco foi lido inteiro
const ATIVAS = ["entrada", "proximas", "aguardando", "umdia", "referencia"];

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
  for (const i of [...PV.itens.values()]) if (i.feitoEm && i.feitoEm < corte && ATIVAS.includes(i.lista) && i.lista !== "referencia" && !esperaAMae(i) && !comPassoAberto.has(i.id)) {
    Object.assign(i, { lista: "feito", hoje: null, dia: null, sapo: false });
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
      ["grade." + new Date(agora()).getDay()]: GRADE_DE_FABRICA.map(b => Object.assign({}, b)) },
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

"use strict";
/* Regras dos avisos insistentes, sem tela e sem rede (testadas em testes/avisos.test.mjs).

   - Plano de aviso = { nome, simbolo, passos: [{ espera, jeito, bipes }], repetir: { espera, vezes } }.
   - Lembrete = a tarefa + o dia e a hora dela (a "chave"). Mudou a hora, e outro lembrete.
   - Marcas = quando o dia e a hora, e a conclusao, foram mudados DE PROPOSITO pela ultima vez. E com
     elas que uma ficha velha salva depois nao desfaz um Adiar ou um Feito. O banco junta do mesmo
     jeito (juntar_item, em supabase/esquema.sql); mudou aqui, muda la.
   - TIPOS_PADRAO vem de tipos-padrao.json, o mesmo arquivo do app Android e do Ditado. */

const JEITOS = ["vibrar", "bipar", "furar"];  // os dois primeiros respeitam o silencioso
const LIMITES = { avisos: 20, espera: 120, bipes: 20, vezes: 10, esperaRepetir: 240, total: 720, nome: 40 };
const JANELA_DO_AVISO = 12 * 3600000;

/* ---------- dia e hora ---------- */
function msDoQuando(quando) {
  if (!quando) return -1;
  const s = String(quando), t = s.length >= 16 ? s.slice(0, 16) : s.slice(0, 10) + "T09:00";  // so a data: vale 9h
  const ms = new Date(t).getTime();  // sem fuso no texto = hora do aparelho
  return isNaN(ms) ? -1 : ms;
}
const chaveDoLembrete = it => it.item !== undefined ? it.item + "@" + it.quando : it.id + "@" + it.quando;
/* As 14h, marcar 8h nao toca. E diferente do lembrete que chegou atrasado ao aparelho. */
function escolhidoAntes(it) {
  const hora = msDoQuando(it.quando);
  return hora >= 0 && ((it.marcas && it.marcas.quando) || it.criado || 0) <= hora;
}
function adiarPara(quando, opcao, agoraMs) {
  const texto = d => `${diaISO(d)}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
  if (opcao === "amanha") {
    const d = new Date(agoraMs), q = String(quando || "");
    d.setDate(d.getDate() + 1);
    return diaISO(d) + "T" + (q.length >= 16 ? q.slice(11, 16) : "09:00");
  }
  return texto(new Date(Math.ceil((agoraMs + Number(opcao) * 60000) / 60000) * 60000));
}

/* ---------- tipos de aviso ---------- */
const inteiro = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
/* Erro na sequencia (nao olha o nome); "" se esta certa. */
function erroDoPlano(p) {
  if (!p || typeof p !== "object" || !Array.isArray(p.passos) || !p.repetir || typeof p.repetir !== "object") return "Este aviso está incompleto.";
  if (p.simbolo !== "sino" && p.simbolo !== "sirene") return "Escolha sino ou sirene.";
  if (!inteiro(p.passos.length, 1, LIMITES.avisos)) return `Use de 1 a ${LIMITES.avisos} avisos.`;
  for (let k = 0; k < p.passos.length; k++) {
    const a = p.passos[k];
    if (!a || !JEITOS.includes(a.jeito)) return `Escolha o jeito do ${k + 1}º aviso.`;
    if (k ? !inteiro(a.espera, 1, LIMITES.espera) : a.espera !== 0) return k ? `A espera do ${k + 1}º aviso vai de 1 a ${LIMITES.espera} minutos.` : "O 1º aviso toca na hora marcada, sem espera.";
    if (a.jeito === "vibrar" ? a.bipes !== 0 : !inteiro(a.bipes, 1, LIMITES.bipes)) return a.jeito === "vibrar" ? `O ${k + 1}º aviso só vibra, sem bipes.` : `O ${k + 1}º aviso precisa de 1 a ${LIMITES.bipes} bipes.`;
  }
  if (!inteiro(p.repetir.vezes, 0, LIMITES.vezes)) return `Repita de 0 a ${LIMITES.vezes} vezes.`;
  if (!inteiro(p.repetir.espera, 1, LIMITES.esperaRepetir)) return `A espera antes de repetir vai de 1 a ${LIMITES.esperaRepetir} minutos.`;
  if (duracaoTotal(p) > LIMITES.total) return "Com as repetições, passa de 12 horas. Diminua os intervalos ou as repetições.";
  return "";
}
function validarPlano(p) {
  const nome = p && typeof p.nome === "string" ? p.nome.trim() : "";
  if (!nome) return "Dê um nome a este tipo de aviso.";
  if (nome.length > LIMITES.nome) return `Use um nome de até ${LIMITES.nome} letras.`;
  return erroDoPlano(p);
}
const duracaoDaRodada = p => p.passos.reduce((soma, a, k) => soma + (k ? a.espera : 0), 0);
const duracaoTotal = p => duracaoDaRodada(p) * (p.repetir.vezes + 1) + p.repetir.espera * p.repetir.vezes;
const totalDeAvisos = p => p.passos.length * (p.repetir.vezes + 1);
const tempoCurto = min => min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${dois(min % 60)}`;
function resumoDoPlano(p) {
  const n = p.passos.length, fura = p.passos.findIndex(a => a.jeito === "furar"), v = p.repetir.vezes;
  return [n === 1 ? "1 aviso" : `${n} avisos em ${tempoCurto(duracaoDaRodada(p))}`,
    fura < 0 ? "respeita o silencioso" : `fura o silencioso no ${fura + 1}º`,
    v ? `repete ${v} ${v === 1 ? "vez" : "vezes"}` : "não repete"].join(" · ");
}
/* Fabrica + banco. "um" nunca muda; urgente e lembrete nunca somem; os apagados e os estragados ficam de fora. */
function todosOsTipos(mapa) {
  const tipos = copia(TIPOS_PADRAO);
  for (const [id, p] of mapa) if (id !== "um" && p && !p.apagado && !validarPlano(p)) tipos[id] = copia(p);
  return tipos;
}
/* O plano que vale para a tarefa; null = um aviso so. Plano estragado nunca deixa o aviso mudo. */
function planoDoItem(it, mapa) {
  const a = it.alarme;
  if (a === undefined || a === null || a === "um") return null;
  if (typeof a !== "string") return copia(erroDoPlano(a) ? TIPOS_PADRAO.lembrete : a);
  const guardado = mapa.get(a);
  if (guardado !== undefined && !(guardado && guardado.apagado) && erroDoPlano(guardado)) return copia(TIPOS_PADRAO.lembrete);
  const tipos = todosOsTipos(mapa);
  return Object.prototype.hasOwnProperty.call(tipos, a) ? tipos[a] : tipos.lembrete;
}
/* Identifica o aviso escolhido na tarefa sem depender da ordem dos campos (o banco troca a ordem). */
function assinaturaDoAlarme(a) {
  if (a === undefined || a === null) return "um";
  if (typeof a === "string") return a;
  if (erroDoPlano(a)) return "invalido";
  return [a.simbolo, a.passos.map(p => [p.espera, p.jeito, p.bipes].join(",")).join(";"), a.repetir.espera + "," + a.repetir.vezes].join("|");
}

/* ---------- ajuste rapido do editor ---------- */
/* `apaga` = a mudanca joga fora algo que o ajuste rapido nao saberia recriar; a tela pergunta antes. */
function ajusteRapido(passos, campo, valor) {
  const atuais = copia(passos), esperas = atuais.slice(1).map(p => p.espera);
  const intervalo = esperas.length ? esperas[esperas.length - 1] : 1;
  const limitar = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v)) || 0));
  let leves = atuais.filter(p => p.jeito !== "furar"), fortes = atuais.filter(p => p.jeito === "furar"), apaga = false;
  const esperaPropria = p => p !== atuais[0] && p.espera !== intervalo;
  if (campo === "intervalo") {
    const novo = limitar(valor, 1, LIMITES.espera);
    apaga = new Set(esperas).size > 1;
    atuais.forEach((p, k) => { p.espera = k ? novo : 0; });
    return { passos: atuais, apaga };
  }
  if (campo === "suaves") {
    const n = limitar(valor, fortes.length ? 0 : 1, LIMITES.avisos - fortes.length);
    apaga = leves.slice(n).some(p => p.bipes > 1 || esperaPropria(p));
    leves = leves.slice(0, n);
    while (leves.length < n) leves.push({ espera: intervalo, jeito: "bipar", bipes: 1 });
  } else {
    const n = limitar(valor, leves.length ? 0 : 1, LIMITES.avisos - leves.length);
    apaga = fortes.some((p, k) => p.bipes !== k + 1 || esperaPropria(p));
    fortes = Array.from({ length: n }, (_, k) => ({ espera: intervalo, jeito: "furar", bipes: k + 1 }));
  }
  const novos = [...leves, ...fortes];
  novos.forEach((p, k) => { p.espera = k ? p.espera || intervalo : 0; });
  return { passos: novos, apaga };
}

/* ---------- juntar, marcar e responder ---------- */
const marcasDe = it => Object.assign({ quando: 0, feito: 0, quandoMao: 0 }, it.marcas);
const vazioOuValor = v => (v === undefined || v === "" || v === 0 ? null : v);
/* a = o que ja existe; b = o que chega. Nao altera nenhum dos dois. */
function juntarItem(a, b) {
  const nova = (b.mudado || 0) >= (a.mudado || 0), ma = marcasDe(a), mb = marcasDe(b);
  const x = copia(nova ? b : a);
  const deQuem = campo => (mb[campo] > ma[campo] || (mb[campo] === ma[campo] && nova) ? b : a);
  for (const [campo, marca] of [["quando", "quando"], ["feitoEm", "feito"]]) {
    const v = deQuem(marca)[campo];
    if (v !== undefined) x[campo] = copia(v); else if (x[campo] !== undefined) x[campo] = null;
  }
  const marcas = { quando: Math.max(ma.quando, mb.quando), feito: Math.max(ma.feito, mb.feito), quandoMao: Math.max(ma.quandoMao, mb.quandoMao) };
  if (Math.max(marcas.quando, marcas.feito, marcas.quandoMao) > 0) x.marcas = marcas;
  x.mudado = Math.max(a.mudado || 0, b.mudado || 0);
  return x;
}
/* Chamar antes de gravar. `antes` = a ultima versao conhecida da tarefa (null = tarefa nova). */
function marcarMudancas(antes, it, agoraMs, porAdiar) {
  const velho = antes || {}, m = marcasDe(it);
  const mudou = campo => vazioOuValor(velho[campo]) !== vazioOuValor(it[campo]);
  const data = mudou("quando"), feito = mudou("feitoEm");
  if (data && !vazioOuValor(velho.quando) && (it.alarme === undefined || it.alarme === null)) it.alarme = "lembrete";
  if (!data && !feito) return;
  const proxima = v => Math.max(agoraMs, v + 1);  // relogio atrasado nao pode perder para a marca antiga
  if (data) { m.quando = proxima(m.quando); if (!porAdiar) m.quandoMao = Math.max(m.quando, m.quandoMao + 1); }
  if (feito) m.feito = proxima(m.feito);
  it.marcas = m;
}
/* Terminar um lembrete pelo app DEPOIS da hora: devolve { item, quando } para registrar, ou null.
   E esse registro que mantem todos os aparelhos calados se a tarefa for reaberta. it = null: apagada. */
function encerraLembrete(antes, it, agoraMs) {
  if (!antes || antes.feitoEm) return null;
  const hora = msDoQuando(antes.quando);
  if (hora < 0 || hora > agoraMs) return null;
  const acabou = !it || it.feitoEm || vazioOuValor(it.quando) !== vazioOuValor(antes.quando) || (ATIVAS.includes(antes.lista) && !ATIVAS.includes(it.lista));
  return acabou ? { item: antes.id, quando: antes.quando } : null;
}
/* O que o banco faria com uma resposta da notificacao, para a tela mostrar ja (mesmo sem internet). */
function aplicarRespostaLocal(it, r) {
  const x = copia(it), m = marcasDe(x);
  if (!r.aplicar || x.feitoEm) return x;
  if (r.resposta === "adiado" && r.ate && x.quando === r.quando && m.quando < r.em) { x.quando = r.ate; m.quando = r.em; x.marcas = m; }
  if (r.resposta === "feito" && m.feito < r.em && m.quandoMao < r.em) { x.feitoEm = r.em; m.feito = r.em; x.marcas = m; }
  return x;
}

/* ---------- o que falta confirmar e o que pode parar ---------- */
function naoConfirmados(itens, respostas, mapa, agoraMs) {
  return [...itens].filter(i => {
    const hora = msDoQuando(i.quando);
    return hora >= 0 && hora <= agoraMs && !i.feitoEm && ATIVAS.includes(i.lista) && escolhidoAntes(i)
      && !respostas.has(chaveDoLembrete({ id: i.id, quando: i.quando })) && planoDoItem(i, mapa);
  }).sort((a, b) => msDoQuando(a.quando) - msDoQuando(b.quando));
}
/* Para cada sequencia tocando no aparelho: "segue", "para" ou "troca" (mudou o aviso DA TAREFA).
   Falta de informacao nunca cala: a tarefa so serve de prova se os dados acabaram de vir do banco
   (`fresco`) ou se a mudanca foi feita neste aparelho e ainda esta na fila (`pendentes`). Um cache
   velho pode ter a hora de antes de um Adiar, por exemplo. Resposta registrada sempre vale. */
function provaDeFim(tocando, itens, respostas, fresco, pendentes) {
  const daqui = new Set(pendentes || []);
  return tocando.map(t => {
    if (respostas.has(chaveDoLembrete(t))) return "para";
    if (!fresco && !daqui.has(t.item)) return "segue";
    const it = itens.get(t.item);
    if (!it || it.feitoEm || it.quando !== t.quando || !ATIVAS.includes(it.lista)) return "para";
    return assinaturaDoAlarme(it.alarme) === t.alarme ? "segue" : "troca";
  });
}

"use strict";
/* Regras dos planos de voo: so contas sobre PV.planos e PV.itens, sem tela e sem banco.

   - Passo: item da lista "passo", escondido das listas ate virar tarefa (so muda de lista).
   - Item de origem: o que virou plano. Vai para a lista "origem" (com `antes`, para poder voltar)
     ou continua na lista dele, se ainda fizer falta ali (veja ficaNaLista).
   - Rota de convergencia: o plano QUE CHEGA guarda onde chega, em `chega: [{ plano, escala }]`;
     escala null = direto no destino.
   - Trecho da vez: a primeira escala por concluir ou, se nao houver, o destino (null).

   Dois aparelhos sem internet podem gravar um circulo (A chega em B, que chega em A): toda conta
   que anda pelos planos guarda por onde ja passou. */

const PASSO_MUDOU = "Este passo já mudou em outro lugar.";
const chegadas = p => (Array.isArray(p.chega) ? p.chega : []);
/* escala apagada vale como "sem escala" (ou destino), sem regravar o dado */
const escalaValida = (p, id) => (id && p.escalas.some(e => e.id === id) ? id : null);

/* Passos e tarefas do plano. escalaId null = sem escala ou de escala apagada; sem ele = todas. */
function acoesDoPlano(planoId, escalaId) {
  const p = PV.planos.get(planoId);
  return [...PV.itens.values()].filter(i => i.plano === planoId && i.lista !== "lixo" && i.lista !== "origem" && !(p && p.origem === i.id)
    && (escalaId === undefined || (p ? escalaValida(p, i.escala) : i.escala || null) === escalaId))
    .sort((a, b) => chaveDeOrdem(a) - chaveDeOrdem(b) || a.criado - b.criado);
}
/* A ordem que ele escolheu (`ordem`); sem ela, a da criacao. So o item movido ganha `ordem`. */
const chaveDeOrdem = i => (typeof i.ordem === "number" && isFinite(i.ordem) ? i.ordem : i.criado || 0);
/* A `ordem` nova para trocar o item de lugar com o vizinho (dir -1 sobe, 1 desce), ou null na ponta. */
function ordemAoMover(lista, id, dir) {
  const k = lista.findIndex(i => i.id === id), alvo = k + dir;
  if (k < 0 || (dir !== 1 && dir !== -1) || alvo < 0 || alvo >= lista.length) return null;
  const vizinho = chaveDeOrdem(lista[alvo]), alem = lista[alvo + dir];
  return alem ? (vizinho + chaveDeOrdem(alem)) / 2 : vizinho + dir;
}
/* A `ordem` nova para soltar o item logo antes de `antesDeId` (null = no fim), com a mesma regra:
   o meio entre os vizinhos novos, ou um a mais/menos na ponta. null quando ele fica no mesmo lugar. */
function ordemAoSoltar(lista, id, antesDeId) {
  const k = lista.findIndex(i => i.id === id), resto = lista.filter(i => i.id !== id);
  const j = antesDeId == null ? resto.length : resto.findIndex(i => i.id === antesDeId);
  if (k < 0 || j < 0 || j === k || !resto.length) return null;
  const antes = resto[j - 1], depois = resto[j];
  return antes && depois ? (chaveDeOrdem(antes) + chaveDeOrdem(depois)) / 2 : depois ? chaveDeOrdem(depois) - 1 : chaveDeOrdem(antes) + 1;
}
const passosAbertos = (planoId, escalaId) => acoesDoPlano(planoId, escalaId).filter(i => i.lista === "passo" && !i.feitoEm);

/* O que a pagina guarda na memoria e no cache: as listas ativas, os passos, os itens guardados nos
   planos e as tarefas concluidas de um plano (sem elas, o aviao andaria para tras no dia seguinte). */
const ficaNaMemoria = it => ATIVAS.includes(it.lista) || it.lista === "passo" || it.lista === "origem" || (it.lista === "feito" && !!it.plano);

/* ---- ligacoes entre planos ---- */
function ondeChega(p) {
  const vistos = new Set(), saida = [];
  for (const c of chegadas(p)) {
    const plano = PV.planos.get(c.plano);
    if (!plano || plano.id === p.id) continue;
    const id = escalaValida(plano, c.escala), chave = plano.id + "|" + id;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push({ plano, escala: plano.escalas.find(e => e.id === id) || null });
  }
  return saida;
}
/* Os planos que chegam em `planoId`: numa escala, no destino (null) ou, sem escalaId, em qualquer ponto. */
function planosQueChegam(planoId, escalaId) {
  if (!PV.planos.has(planoId)) return [];
  return [...PV.planos.values()].filter(q => ondeChega(q).some(o => o.plano.id === planoId
    && (escalaId === undefined || (o.escala ? o.escala.id : null) === escalaId))).sort((a, b) => a.criado - b.criado);
}
/* `de` chega em `ate`, direto ou passando por outros planos? */
function alcanca(deId, ateId, vistos = new Set()) {
  if (deId === ateId) return true;
  if (vistos.has(deId) || !PV.planos.has(deId)) return false;
  vistos.add(deId);
  return ondeChega(PV.planos.get(deId)).some(o => alcanca(o.plano.id, ateId, vistos));
}
const formariaCirculo = (deId, emId) => alcanca(emId, deId);
const emCirculo = p => ondeChega(p).some(o => alcanca(o.plano.id, p.id));

/* ---- a vez ---- */
const trechoDaVez = p => p.escalas.find(e => !e.feita) || null;
const idDoTrecho = p => { const e = trechoDaVez(p); return e ? e.id : null; };
const planosEsperados = p => planosQueChegam(p.id, idDoTrecho(p)).filter(q => q.estado !== "pousou");
/* Chegou a vez de decidir passos? So os que ele ainda nao deixou para depois. */
function vezPendente(p) {
  if (p.estado !== "em_voo" || planosEsperados(p).length) return null;
  const e = trechoDaVez(p), passos = passosAbertos(p.id, e ? e.id : null).filter(i => !i.depois);
  return passos.length ? { escala: e ? e.id : null, nome: e ? e.nome : p.destino, passos } : null;
}

/* ---- decolar ---- */
/* Um rascunho pode decolar se tem escala ou se algum plano que chega nele ja voou (ou tambem pode). */
function prontoParaDecolar(p, vistos = new Set()) {
  if (p.final || p.escalas.length) return true;
  if (vistos.has(p.id)) return false;
  vistos.add(p.id);
  return planosQueChegam(p.id).some(q => q.estado !== "rascunho" || prontoParaDecolar(q, vistos));
}
/* Os rascunhos que chegam em p, em todos os niveis: os que sobem com ele e os que ainda nao podem. */
function decolamJunto(p) {
  const vao = [], ficam = [], vistos = new Set([p.id]);
  (function descer(id) {
    for (const q of planosQueChegam(id)) {
      if (q.estado !== "rascunho" || vistos.has(q.id)) continue;
      vistos.add(q.id);
      if (!prontoParaDecolar(q)) { ficam.push(q); continue; }
      vao.push(q);
      descer(q.id);
    }
  })(p.id);
  return { vao, ficam };
}

/* ---- quanto do voo ja foi percorrido, de 0 a 1 ---- */
/* Cada escala e um trecho (mais o ultimo, ate o destino). No trecho da vez, contam os passos e
   tarefas feitos e o progresso dos planos que chegam nele (rascunho nao conta). */
function progressoDoPlano(p, vistos = []) {
  if (p.estado === "pousou") return 1;
  if (vistos.includes(p.id)) return 0;
  const trecho = idDoTrecho(p), caminho = [...vistos, p.id];
  const partes = [...acoesDoPlano(p.id, trecho).map(a => ({ peso: milhasDe(a), feito: a.feitoEm ? 1 : 0 })),
    ...planosQueChegam(p.id, trecho).filter(q => q.estado !== "rascunho").map(q => ({ peso: pesoDoVoo(q), feito: progressoDoPlano(q, caminho) }))];
  const total = partes.reduce((a, x) => a + x.peso, 0);
  const parcial = total ? partes.reduce((a, x) => a + x.peso * x.feito, 0) / total * 0.85 : 0;
  return Math.min(1, (p.escalas.filter(e => e.feita).length + parcial) / (p.escalas.length + 1));
}
/* Um plano que chega pesa a soma das milhas das tarefas dele, e nunca menos que uma tarefa media. */
const pesoDoVoo = q => Math.max(250, acoesDoPlano(q.id).reduce((a, x) => a + milhasDe(x), 0));
/* Milhas ja voadas pelo plano (milhasVoadas, rotas.js, e a da tarefa): tarefas feitas do plano e de todo plano (fora rascunho) que chega nele, em qualquer nivel.
   `vistos` e um so para a conta inteira: o plano que chega por dois caminhos (losango) conta uma vez. */
function milhasVoadasDoPlano(p, vistos = new Set()) {
  if (!p || vistos.has(p.id)) return 0;
  vistos.add(p.id);
  return acoesDoPlano(p.id).filter(a => a.feitoEm).reduce((s, a) => s + milhasDe(a), 0)
    + planosQueChegam(p.id).filter(q => q.estado !== "rascunho").reduce((s, q) => s + milhasVoadasDoPlano(q, vistos), 0);
}

/* ---- listas e revisao ---- */
/* Em voo e sem chegar em outro plano em voo. Num circulo, um dos planos entra, para nenhum sumir. */
function planosPrincipais() {
  const voando = planosVivos(), vistos = new Set();
  const marcar = p => { if (vistos.has(p.id)) return; vistos.add(p.id); planosQueChegam(p.id).filter(q => q.estado === "em_voo").forEach(marcar); };
  const saida = voando.filter(p => !ondeChega(p).some(o => o.plano.estado === "em_voo"));
  saida.forEach(marcar);
  for (const p of voando) if (!vistos.has(p.id)) { saida.push(p); marcar(p); }
  return saida;
}
/* Nenhuma tarefa para fazer e nenhum plano em voo a caminho. Passo, rascunho e um plano que espera
   por este (circulo) nao contam. */
function semAndamento(p) {
  return p.estado === "em_voo" && !acoesDoPlano(p.id).some(a => !a.feitoEm && ["entrada", "proximas", "aguardando"].includes(a.lista))
    && !planosEsperados(p).some(q => q.estado === "em_voo" && !alcanca(p.id, q.id));
}
/* Passos que nada mais vai lembrar: adiados, de escala ja concluida ou sem escala antes da hora. */
function passosParados() {
  return planosVivos().map(plano => {
    const feitas = new Set(plano.escalas.filter(e => e.feita).map(e => e.id)), vez = trechoDaVez(plano);
    return { plano, itens: passosAbertos(plano.id).filter(i => i.depois || feitas.has(i.escala) || (vez && !escalaValida(plano, i.escala))) };
  }).filter(x => x.itens.length);
}
/* O item guardado num processo vivo (processos.js) tambem mora em "origem", sem plano: esse nao esta perdido. */
const itensSemPlano = () => [...PV.itens.values()].filter(i => (i.lista === "passo" || i.lista === "origem") && !PV.planos.has(i.plano)
  && !(i.lista === "origem" && PV.processos.has(i.processo)));

const naoPousaram = l => l.filter(q => q.estado !== "pousou");
function faltaNaEscala(p, escalaId) {
  return { planos: naoPousaram(planosQueChegam(p.id, escalaId)), abertos: acoesDoPlano(p.id, escalaId).filter(i => !i.feitoEm).length, vazio: false };
}
function faltaNoPlano(p) {
  const acoes = acoesDoPlano(p.id), planos = planosQueChegam(p.id);
  return { planos: naoPousaram(planos), abertos: acoes.filter(i => !i.feitoEm).length, vazio: !p.escalas.length && !acoes.length && !planos.length };
}

/* ---- passo <-> tarefa ---- */
/* escolha: { modo: "sem" | "hoje" | "data", dia, hora, alarme }. So com hora a tarefa toca.
   Devolve "" ou a mensagem de erro; com erro, nada muda. */
function virarTarefa(it, escolha, agoraMs = agora()) {
  if (!it || it.lista !== "passo" || it.feitoEm) return PASSO_MUDOU;
  const hoje = diaISO(new Date(agoraMs)), datas = { hoje: null, dia: null, quando: null };
  if (escolha.modo === "hoje") datas.hoje = hoje;
  if (escolha.modo === "data") {
    if (!escolha.dia) return "Escolha o dia.";
    if (escolha.dia < hoje) return "Escolha um dia que ainda não passou.";
    if (escolha.hora) {
      datas.quando = `${escolha.dia}T${escolha.hora}`;
      if (msDoQuando(datas.quando) <= agoraMs) return "Escolha um horário que ainda não passou.";
    } else datas.dia = escolha.dia;
  }
  Object.assign(it, datas, { lista: "proximas" });
  if (datas.quando) it.alarme = escolha.alarme || "lembrete"; else delete it.alarme;
  delete it.depois;
  return "";
}
function voltarAPasso(it) {
  Object.assign(it, { lista: "passo", hoje: null, dia: null, quando: null, sapo: false, bloco: null });
  delete it.alarme; delete it.prazo;  // o passo nunca tem prazo
}

/* ---- item <-> plano ---- */
/* Ao virar plano, o item so continua na lista se ainda fizer falta ali: tem data marcada no futuro,
   espera alguem ou e material de consulta. A estrela (`hoje`) nao e data marcada. */
function ficaNaLista(it, agoraMs = agora()) {
  if (it.lista === "aguardando" || it.lista === "referencia") return true;
  if (!ATIVAS.includes(it.lista)) return false;
  return msDoQuando(it.quando) > agoraMs || !!(it.dia && it.dia > diaISO(new Date(agoraMs)));
}
function levarParaOPlano(it, planoId, agoraMs = agora()) {
  const fica = ficaNaLista(it, agoraMs);
  it.antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null };
  if (!fica) it.lista = "origem";
  it.plano = planoId;
  it.escala = null;
  delete it.depois;
}
/* O plano vai ser apagado: o item volta para onde estava. Nao mexe se ele ja foi desligado do plano. */
function devolverDoPlano(it, planoId) {
  if (!it || it.plano !== planoId || !it.antes) return false;
  const { lista, plano, escala } = it.antes, existe = !!plano && plano !== planoId && PV.planos.has(plano);
  it.plano = existe ? plano : null;
  it.escala = existe ? escala : null;
  if (it.lista === "origem") it.lista = lista === "passo" && !existe ? "entrada" : lista;
  delete it.antes;
  return true;
}

"use strict";
/* Rotas (areas da vida): vem da fabrica, e o cfg["rota.<id>"] troca ou apaga (null = apagada).
   Um item, voo ou plano herda a rota pela cadeia "chega". So contas, sem tela e sem banco. */

const ROTAS_DE_FABRICA = [
  { id: "trabalho", nome: "Trabalho", peso: 2, ordem: 1, subs: [] },
  { id: "familia", nome: "Família", peso: 2, ordem: 2, subs: [] },
  { id: "saude", nome: "Saúde", peso: 2, ordem: 3, subs: [] },
  { id: "pessoal", nome: "Pessoal", peso: 2, ordem: 4, subs: [] },
];
const MILHAS = [100, 250, 500];

/* Locais ("Onde da para fazer"): os de fabrica, e o cfg["local.<id>"] = { nome, ordem } troca, cria ou, com null, apaga.
   Remover nunca mexe em tarefa nem em bloco da grade: o id velho continua gravado e so deixa de valer (localVivo). */
const LOCAIS_DE_FABRICA = [
  { id: "pc", nome: "No PC", ordem: 1 },
  { id: "celular", nome: "No celular", ordem: 2 },
  { id: "empresa", nome: "Na empresa", ordem: 3 },
  { id: "rua", nome: "Na rua", ordem: 4 },
  { id: "casa", nome: "Em casa", ordem: 5 },
  { id: "carro", nome: "No carro", ordem: 6 },
];
/* Os locais vivos, em ordem, como { id, nome, ordem }. Valor null ou que nao e objeto no cfg apaga, como nas rotas. */
function locaisCompletos() {
  const cfg = PV.cfg || {}, mapa = new Map(LOCAIS_DE_FABRICA.map(l => [l.id, Object.assign({}, l)]));
  for (const chave of Object.keys(cfg)) {
    if (!chave.startsWith("local.")) continue;
    const id = chave.slice(6), v = cfg[chave];
    if (!id || !v || typeof v !== "object" || Array.isArray(v)) { mapa.delete(id); continue; }
    const base = mapa.get(id) || { id, nome: id, ordem: 99 };
    mapa.set(id, { id, nome: typeof v.nome === "string" && v.nome.trim() ? v.nome : base.nome, ordem: Number.isFinite(v.ordem) ? v.ordem : base.ordem });
  }
  return [...mapa.values()].sort((a, b) => (a.ordem - b.ordem) || String(a.nome).localeCompare(String(b.nome)));
}
/* [id, nome] de cada local vivo: a mesma forma do antigo CONTEXTOS fixo. */
const locais = () => locaisCompletos().map(l => [l.id, l.nome]);
const localVivo = id => !!id && locaisCompletos().some(l => l.id === id);
/* O que sobra de uma lista de ids de locais depois de tirar os apagados. Bloco da grade com lista vazia vale para todas as tarefas. */
const contextosVivos = lista => (Array.isArray(lista) ? lista : []).filter(localVivo);
/* O local de uma tarefa ou de um filtro; um local apagado vale como "Qualquer lugar" (""). Nunca reescreve a tarefa. */
const ctxVivo = id => (localVivo(id) ? id : "");
/* Os lugares onde a tarefa pode ser feita. `contextos` vale so se o primeiro item e o `contexto`: um app velho
   que mude ou limpe o `contexto` mexe so nele, e a mudanca dele e respeitada. Unico lugar que le `i.contexto`. */
function lugaresDe(i) {
  const c = i && i.contexto || "", l = i && i.contextos;
  return Array.isArray(l) && l.length && l[0] === c ? l.slice() : c ? [c] : [];
}
const lugaresVivos = i => contextosVivos(lugaresDe(i));
/* Unica escrita de lugar: tira as repeticoes e grava os dois campos. */
function porLugares(i, lista) {
  const l = [...new Set((Array.isArray(lista) ? lista : []).filter(x => typeof x === "string" && x))];
  i.contextos = l; i.contexto = l[0] || "";
  return i;
}
/* Os nomes dos lugares vivos, juntos com " · "; "" quando nao ha. */
const nomesDosLugares = i => lugaresVivos(i).map(id => (locais().find(x => x[0] === id) || [id, id])[1]).join(" · ");
/* Acende ou apaga um lugar numa lista, sem repetir. */
const alternarLugar = (lista, c) => (lista.includes(c) ? lista.filter(x => x !== c) : [...lista, c]);
const mesmosLugares = (a, b) => a.length === b.length && a.every(x => b.includes(x));

/* As rotas vivas, em ordem. Valor null (apagada) ou que nao e objeto no cfg nao entra. */
function rotas() {
  const cfg = PV.cfg || {}, mapa = new Map(ROTAS_DE_FABRICA.map(r => [r.id, Object.assign({}, r, { subs: [] })]));
  for (const chave of Object.keys(cfg)) {
    if (!chave.startsWith("rota.")) continue;
    const id = chave.slice(5), v = cfg[chave];
    if (!v || typeof v !== "object" || Array.isArray(v)) { mapa.delete(id); continue; }
    const base = mapa.get(id) || { id, nome: id, peso: 2, ordem: 99, subs: [] };
    mapa.set(id, Object.assign({}, base, v, { id, subs: Array.isArray(v.subs) ? v.subs : base.subs }));
  }
  return [...mapa.values()].sort((a, b) => (a.ordem - b.ordem) || String(a.nome).localeCompare(String(b.nome)));
}
const rotaPorId = id => (id && rotas().find(r => r.id === id)) || null;
const subDaRota = (rotaId, subId) => { const r = rotaPorId(rotaId); return (r && subId && r.subs.find(s => s.id === subId)) || null; };

const semAcento = t => String(t == null ? "" : t).normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
/* O texto do rumo antigo ("Saúde") vira o id da rota de mesmo nome. Primeiro o nome de agora; depois o
   nome de fabrica de uma rota que ainda existe (renomear "Trabalho" nao deixa os planos antigos sem rota). */
function rotaDoRumo(rumo) {
  const q = semAcento(rumo);
  if (!q) return null;
  const vivas = rotas(), r = vivas.find(x => semAcento(x.nome) === q);
  if (r) return r.id;
  const f = ROTAS_DE_FABRICA.find(x => semAcento(x.nome) === q && vivas.some(v => v.id === x.id));
  return f ? f.id : null;
}
/* A rota do plano: a dele; senao a do rumo antigo; senao a do primeiro plano onde ele chega. */
function rotaDoPlano(p, vistos = []) {
  if (!p || vistos.includes(p.id)) return null;
  if (rotaPorId(p.rota)) return p.rota;
  /* rota "" = ele escolheu "Sem rota": o rumo antigo nao conta, mas a heranca pela cadeia continua */
  const doRumo = p.rota === "" ? null : rotaDoRumo(p.rumo);
  if (doRumo) return doRumo;
  const daqui = vistos.concat(p.id);
  for (const o of ondeChega(p)) { const id = rotaDoPlano(o.plano, daqui); if (id) return id; }
  return null;
}
function rotaDoItem(i) {
  if (!i) return null;
  if (rotaPorId(i.rota)) return i.rota;
  return i.plano ? rotaDoPlano(PV.planos.get(i.plano)) : null;
}
function subDoItem(i) { const r = rotaDoItem(i); return r && i ? subDaRota(r, i.sub) : null; }
/* So preenche a rota que falta, a partir do rumo antigo; nunca reescreve em massa. */
function completarRota(p) {
  if (p && (p.rota === undefined || p.rota === null)) { const id = rotaDoRumo(p.rumo); if (id) p.rota = id; }
  return p;
}
const milhasDe = i => (i && MILHAS.includes(i.milhas) ? i.milhas : 250);
/* O plano de uma tarefa: o dela ou, sendo passo, o da mae. */
const planoDe = i => (i && (i.plano || (maeDe(i) && maeDe(i).plano))) || null;
/* As milhas que a tarefa voa ao concluir (a conta do progresso: brinde, dia, revisao, concluidos, equilibrio): a mae com
   passos 0 (ela voa a soma dos passos); o valor marcado, sempre; sem marca, 250 em plano e 50 fora dele.
   `maes`: os ids das maes (idsDeMaes), montado uma vez por tela; uma lista de itens tambem serve. Sem ele, olha as listas
   e o arquivo, para a mae no arquivo valer 0 tambem. A torre, a Matriz e o peso dos planos seguem com milhasDe. */
function milhasVoadas(i, maes) {
  if (!i) return 0;
  const ids = maes instanceof Set ? maes : idsDeMaes(maes || [...PV.itens.values(), ...PV.arquivo]);
  if (ids.has(i.id)) return 0;
  return MILHAS.includes(i.milhas) ? i.milhas : planoDe(i) ? 250 : 50;
}
const baseDasMilhas = m => (m === 100 ? 1 : m === 500 ? 4 : 2);
const pesoDaRota = id => { const r = rotaPorId(id); return r && r.peso >= 1 && r.peso <= 3 ? r.peso : 2; };

"use strict";
/* A fila de decolagem: uma regra so (milhas x peso da rota + urgencia do prazo + os bonus de sempre)
   que ordena a torre, a matriz e o Hoje. So contas: sem tela e sem banco. */

const diaDeAgora = agoraMs => diaISO(new Date(agoraMs));
/* O dia do prazo ("AAAA-MM-DD"), ou "" quando nao ha prazo valido. */
const diaDoPrazo = i => { const d = i && i.prazo ? String(i.prazo).slice(0, 10) : ""; return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ""; };
/* Venceu: o dia ja passou, ou e hoje, com hora, e a hora ja chegou. Prazo so com data vence ao fim do dia. */
function prazoVencido(i, agoraMs) {
  const dia = diaDoPrazo(i), hoje = diaDeAgora(agoraMs);
  if (!dia) return false;
  if (dia < hoje) return true;
  return dia === hoje && String(i.prazo).length >= 16 && msDoQuando(i.prazo) <= agoraMs;
}
/* Dias inteiros de hoje ate o dia do prazo; negativo quando ja passou. */
function diasAtePrazo(i, agoraMs) {
  const dia = diaDoPrazo(i);
  if (!dia) return null;
  const f = s => { const [a, m, d] = s.split("-").map(Number); return Date.UTC(a, m - 1, d); };
  return Math.round((f(dia) - f(diaDeAgora(agoraMs))) / 864e5);
}
/* O prazo que ja chegou puxa para Hoje, menos no Um dia, talvez (ali o prazo fica guardado e nao cobra) e menos na tarefa
   que ele planejou para depois: Fazer no dia, estrela ou lembrete num dia que ainda nao chegou (pedido de 15/12/2026). Essa
   sai do Hoje e espera na aba Vencidos das Acoes. A mesma regra mora em Agenda.paraHoje (Java). */
const prazoPuxaParaHoje = (i, agoraMs) => i.lista !== "umdia" && !!diaDoPrazo(i) && diaDoPrazo(i) <= diaDeAgora(agoraMs) &&
  !planejadaParaDepois(i, diaDeAgora(agoraMs));
const venceHoje = (i, agoraMs) => !i.feitoEm && prazoPuxaParaHoje(i, agoraMs);
const URGENCIA_POR_DIA = [150, 100, 60, 40, 35, 30, 25, 20];
function urgenciaDoPrazo(i, agoraMs) {
  const d = diasAtePrazo(i, agoraMs);
  if (d === null) return 0;
  if (prazoVencido(i, agoraMs)) return 200;
  if (d < 8) return URGENCIA_POR_DIA[d];
  return d <= 14 ? 10 : 0;
}
/* O sapo nao entra nos pontos: ele vai na frente em ordenarPorPontos. */
function pontosDeDecolagem(i, agoraMs) {
  const hoje = diaDeAgora(agoraMs), semPrazo = !diaDoPrazo(i), semMilhas = !i.milhas;
  let p = baseDasMilhas(milhasDe(i)) * pesoDaRota(rotaDoItem(i)) * 10 + urgenciaDoPrazo(i, agoraMs);
  if (ehDeHoje(i)) p += 50;
  if (i.quando && String(i.quando).slice(0, 10) <= hoje) p += 60;
  if (i.plano) p += 5;
  if (semMilhas && semPrazo && i.urgente && i.importante) p += 40;
  if (semMilhas && i.importante) p += 20;
  if (semPrazo && i.urgente) p += 15;
  return p;
}
/* Sapo primeiro, depois os pontos (maior antes), depois o mais antigo. */
function ordenarPorPontos(lista, agoraMs) {
  const pts = new Map(lista.map(i => [i, pontosDeDecolagem(i, agoraMs)]));
  return [...lista].sort((a, b) => (!!b.sapo - !!a.sapo) || (pts.get(b) - pts.get(a)) || (a.criado - b.criado));
}

/* ---------- A torre: o que vence agora vem antes de qualquer outra coisa ---------- */
/* Vence agora: tarefa aberta com prazo de hoje ou atrasado, ou com lembrete de hoje (ou antes) cuja hora ja passou. */
function venceAgora(i, agoraMs) {
  if (!i || i.feitoEm) return false;
  if (venceHoje(i, agoraMs)) return true;
  return !!i.quando && String(i.quando).slice(0, 10) === diaDeAgora(agoraMs) && msDoQuando(i.quando) <= agoraMs;  // so o lembrete de hoje (o desenho)
}
/* O momento mais antigo que cobra a tarefa: o prazo ou o lembrete, o que vier primeiro. */
function desdeQuandoVence(i) {
  const ms = [diaDoPrazo(i) ? msDoQuando(i.prazo) : -1, i.quando ? msDoQuando(i.quando) : -1].filter(m => m >= 0);
  return ms.length ? Math.min(...ms) : Infinity;
}
/* Primeiro o que vence agora (o mais atrasado antes); depois o resto, na ordem do ordenarPorPontos. */
function ordenarParaATorre(lista, agoraMs) {
  const base = ordenarPorPontos(lista, agoraMs), vence = base.filter(i => venceAgora(i, agoraMs));
  vence.sort((a, b) => desdeQuandoVence(a) - desdeQuandoVence(b));  // sort estavel: empate fica nos pontos
  return [...vence, ...base.filter(i => !venceAgora(i, agoraMs))];
}
/* Com local escolhido, cabem as tarefas dele e as sem local; local apagado vale como sem local. Local vazio deixa passar tudo. */
const cabeNoLocal = (i, local) => { const l = lugaresVivos(i); return !local || !l.length || l.includes(local); };

/* ---------- A matriz: onde cada tarefa cai, e o que gravar quando ela e solta em outro quadrante ---------- */
/* Importante: milhas valida manda (so 500 e importante); sem milhas valida, vale o booleano antigo. */
const ehImportante = i => (MILHAS.includes(i.milhas) ? i.milhas === 500 : !!i.importante);
/* Urgente pelo lembrete: o lembrete e de hoje ou de antes e a tarefa segue aberta. */
const urgentePeloLembrete = (i, agoraMs) => !!i.quando && !i.feitoEm && String(i.quando).slice(0, 10) <= diaDeAgora(agoraMs);
/* Urgente: prazo a ate 2 dias (ou vencido); sem prazo, o booleano antigo; ou o lembrete de hoje. */
function ehUrgente(i, agoraMs) {
  const porPrazo = diaDoPrazo(i) ? diasAtePrazo(i, agoraMs) <= 2 : !!i.urgente;
  return porPrazo || urgentePeloLembrete(i, agoraMs);
}
/* q1 urgente e importante, q2 so importante, q3 so urgente, q4 nenhum. */
function quadranteDe(i, agoraMs) {
  const u = ehUrgente(i, agoraMs), im = ehImportante(i);
  return u ? (im ? "q1" : "q3") : (im ? "q2" : "q4");
}
const diaMais = (agoraMs, n) => { const d = new Date(agoraMs); d.setDate(d.getDate() + n); return diaISO(d); };
/* Soltar `i` no quadrante `para`. Devolve os campos a gravar, ou { recusa } (o lembrete segura a urgencia),
   ou { perguntarPrazo } (a folha pergunta o prazo e grava { prazo, urgente:false }). So o eixo que mudou e escrito; nunca `quando`. */
function mudancaAoSoltar(i, para, agoraMs) {
  const querU = para === "q1" || para === "q3", querI = para === "q1" || para === "q2";
  const virouU = querU !== ehUrgente(i, agoraMs), virouI = querI !== ehImportante(i);
  const campos = {};
  if (virouI) Object.assign(campos, querI ? { milhas: 500, importante: false } : { milhas: 250, importante: false });
  if (virouU && querU) Object.assign(campos, { prazo: diaMais(agoraMs, 1), urgente: false });
  if (virouU && !querU) {
    if (urgentePeloLembrete(i, agoraMs)) {
      const hora = String(i.quando).slice(11, 16);
      return { recusa: "Urgente pelo lembrete de " + dataCurta(i.quando) + (hora ? " às " + hora : "") + ". Mude o lembrete na ficha" };
    }
    campos.perguntarPrazo = diaMais(agoraMs, 7);
  }
  return campos;
}

"use strict";
/* A grade de slots: o dia tipico em blocos, so como referencia (avisa, nao manda no dia), e o
   congestionamento: os prazos dos proximos 14 dias cabem no tempo livre? So contas, sem tela e sem banco.
   Bloco: { inicio:"HH:MM", fim:"HH:MM", nome, tipo:"rotina"|"agenda"|"tarefas", contextos:[ids] }.
   cfg["grade.<getDay>"] (a Normal): ausente = a de fabrica de segunda a sexta; [] ou null = sem grade nesse dia.
   cfg["rotina.<id>"]: uma rotina com periodo, que vale no lugar da Normal dentro dele (veja gradeDoDia). */

const GRADE_DE_FABRICA = [
  { inicio: "07:00", fim: "09:00", nome: "Rotina pessoal", tipo: "rotina", contextos: [] },
  { inicio: "09:00", fim: "12:00", nome: "Rotina e agenda do trabalho", tipo: "agenda", contextos: [] },
  { inicio: "12:00", fim: "14:30", nome: "Escola e almoço", tipo: "tarefas", contextos: ["carro"] },
  { inicio: "14:30", fim: "16:30", nome: "Agenda e tarefas", tipo: "tarefas", contextos: [] },
  { inicio: "16:30", fim: "17:00", nome: "Rotina", tipo: "rotina", contextos: [] },
];
const DIAS_DA_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/* Data "AAAA-MM-DD" -> Date local do meio-dia-zero (sem desvio de fuso). */
function dataLocal(dataISO) {
  const [a, m, d] = String(dataISO).slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d);
}
const minDeHora = hhmm => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + (m || 0); };

/* A Normal: a grade de sempre (cfg["grade.<dia>"] ou a de fabrica). E a unica que os aparelhos antigos conhecem. */
function gradeNormalDoDia(dataISO) {
  const dow = dataLocal(dataISO).getDay(), cfg = PV.cfg || {}, chave = "grade." + dow;
  if (chave in cfg && (cfg[chave] === null || Array.isArray(cfg[chave]))) {
    return cfg[chave] && cfg[chave].length ? cfg[chave] : null;
  }
  return dow >= 1 && dow <= 5 ? GRADE_DE_FABRICA : null;
}

/* ---------- Rotinas com periodo ----------
   cfg["rotina.<id>"] = { nome, de:"AAAA-MM-DD", ate:"AAAA-MM-DD", dias:{ "0":[blocos], …, "6":[blocos] } }; null = apagada.
   Dentro do periodo vale a rotina, e um dia sem blocos nela e um dia sem grade (nao cai na Normal). Fora de todos, a Normal.
   Periodos que se cruzam: vale o que comecou por ultimo (maior `de`); no empate, o menor id. */
const DATA_DA_ROTINA = /^\d{4}-\d{2}-\d{2}$/;
const periodoValido = r => !!r && DATA_DA_ROTINA.test(String(r.de)) && DATA_DA_ROTINA.test(String(r.ate)) && r.de <= r.ate;
/* `a` vence `b` no trecho em comum? */
const rotinaVence = (a, b) => a.de > b.de || (a.de === b.de && String(a.id) < String(b.id));
const ehObjeto = v => !!v && typeof v === "object" && !Array.isArray(v);

/* As rotinas vivas, em ordem de inicio. Valor estragado (nao objeto, datas fora de AAAA-MM-DD, de > ate, dias que nao
   e objeto) e ignorado, como se nao existisse. */
function rotinas() {
  const cfg = PV.cfg || {}, out = [];
  for (const chave of Object.keys(cfg)) {
    if (!chave.startsWith("rotina.")) continue;
    const v = cfg[chave], id = chave.slice(7);
    if (!id || !ehObjeto(v) || !periodoValido(v) || !ehObjeto(v.dias)) continue;
    out.push({ id, nome: typeof v.nome === "string" ? v.nome : "", de: v.de, ate: v.ate, dias: v.dias });
  }
  return out.sort((a, b) => (a.de < b.de ? -1 : a.de > b.de ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/* A rotina que vale na data, ou null (vale a Normal). */
function rotinaDoDia(dataISO) {
  const dia = String(dataISO).slice(0, 10);
  let melhor = null;
  for (const r of rotinas()) if (r.de <= dia && dia <= r.ate && (!melhor || rotinaVence(r, melhor))) melhor = r;
  return melhor;
}

/* Os blocos que valem na data: a regra mora so aqui. Tudo o que precisa dos blocos de um dia passa por ela. */
function gradeDoDia(dataISO) {
  const r = rotinaDoDia(dataISO);
  if (!r) return gradeNormalDoDia(dataISO);
  const lista = r.dias[String(dataLocal(dataISO).getDay())];
  return Array.isArray(lista) && lista.length ? lista : null;
}

/* Para o aviso do editor: com quais rotinas de `todas` a `rotina` se cruza e qual delas vale no trecho em comum.
   Rotina sem periodo valido nao cruza com ninguem. */
function cruzamentos(rotina, todas) {
  if (!periodoValido(rotina)) return [];
  return (todas || []).filter(o => o && o.id !== rotina.id && periodoValido(o) && o.de <= rotina.ate && rotina.de <= o.ate)
    .map(outra => ({ outra, vence: rotinaVence(outra, rotina) ? outra : rotina }));
}

function blocoNaHora(quandoISO) {
  const grade = gradeDoDia(String(quandoISO).slice(0, 10)), hora = String(quandoISO).slice(11, 16);
  if (!grade || hora.length < 5) return null;
  const t = minDeHora(hora);
  return grade.find(b => minDeHora(b.inicio) <= t && t < minDeHora(b.fim)) || null;
}

function avisoDaGrade(quandoISO, lugares) {
  const b = blocoNaHora(quandoISO);
  if (!b) return "";
  const hora = String(quandoISO).slice(11, 16), ctxs = contextosVivos(b.contextos);
  if (ctxs.length) {
    if (contextosVivos(Array.isArray(lugares) ? lugares : [lugares]).some(c => ctxs.includes(c))) return "";
    const nomes = ctxs.map(c => (locais().find(x => x[0] === c) || [c, c])[1]);
    return `${hora} cai em ${b.nome}: ali só cabe tarefa ${nomes.join(" ou ")}`;
  }
  return b.tipo === "rotina" || b.tipo === "agenda" ? `${hora} cai em ${b.nome}` : "";
}

/* Minutos livres do dia: os blocos "tarefas". `porContexto` e indexado pelo CONJUNTO de contextos do bloco
   ("carro" ou "carro|casa"), para um bloco compartilhado nao contar uma vez por contexto. Hoje conta so o que vem depois de agoraMs. */
function livreNoDia(dataISO, agoraMs) {
  const hoje = dataISO === diaDeAgora(agoraMs), a = new Date(agoraMs);
  const desde = hoje ? a.getHours() * 60 + a.getMinutes() : 0;
  const grade = gradeDoDia(dataISO), out = { geral: 0, porContexto: {} };
  if (!grade) {
    const cru = (PV.cfg || {}).livreSemGrade, h = cru == null ? 2 : Number(cru);
    out.geral = Math.max(0, Math.min((Number.isFinite(h) && h >= 0 ? h : 2) * 60, 1440 - desde));
    return out;
  }
  for (const b of grade) {
    if (b.tipo !== "tarefas") continue;
    const min = Math.max(0, minDeHora(b.fim) - Math.max(minDeHora(b.inicio), desde));
    if (!min) continue;
    const ctxs = contextosVivos(b.contextos);
    if (!ctxs.length) out.geral += min;
    else { const k = ctxs.slice().sort().join("|"); out.porContexto[k] = (out.porContexto[k] || 0) + min; }
  }
  return out;
}

/* O primeiro dia (de hoje a hoje+13) em que o esforco das tarefas com prazo passa do tempo livre. */
function congestionamento(agoraMs) {
  const hoje = new Date(agoraMs);
  const tarefas = [...PV.itens.values()].filter(i => !i.feitoEm && (i.lista === "entrada" || i.lista === "proximas") && diaDoPrazo(i));
  const esf = i => i.minutos || 30;
  let geral = 0;
  const livrePorCtx = {};
  for (let k = 0; k < 14; k++) {
    const dia = diaISO(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + k));
    const l = livreNoDia(dia, agoraMs);
    geral += l.geral;
    for (const c in l.porContexto) livrePorCtx[c] = (livrePorCtx[c] || 0) + l.porContexto[c];
    const due = tarefas.filter(i => diaDoPrazo(i) <= dia);
    const E = due.reduce((s, i) => s + esf(i), 0);
    let soma = 0;
    const emAlgum = new Set();
    for (const k in livrePorCtx) {
      const cs = k.split("|");
      cs.forEach(c => emAlgum.add(c));
      soma += Math.min(livrePorCtx[k], due.filter(i => lugaresDe(i).some(c => cs.includes(c))).reduce((s, i) => s + esf(i), 0));
    }
    /* conjuntos que se cruzam nunca contam os minutos de uma tarefa duas vezes */
    const C = geral + Math.min(soma, due.filter(i => lugaresDe(i).some(c => emAlgum.has(c))).reduce((s, i) => s + esf(i), 0));
    if (E > C) {
      const itens = due.slice().sort((a, b) => (esf(b) - esf(a)) || (milhasDe(a) - milhasDe(b)) || (a.criado - b.criado));
      return { ate: dia, esforco: E, livre: C, itens, semEstimativa: due.filter(i => !i.minutos).length };
    }
  }
  return null;
}

function fmtHoras(min) {
  min = Math.round(min);
  if (min < 60) return min + " min";
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : h + "h";
}

function nomeDoDia(dataISO) {
  const hoje = new Date(), f = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const dif = Math.round((f(dataLocal(dataISO)) - f(hoje)) / 864e5);
  if (dif === 0) return "hoje";
  if (dif === 1) return "amanhã";
  if (dif >= 2 && dif <= 6) return DIAS_DA_SEMANA[dataLocal(dataISO).getDay()];
  const [, m, d] = String(dataISO).slice(0, 10).split("-");
  return `${d}/${m}`;
}

const textoDoCongestionamento = c =>
  "Congestionamento: " + fmtHoras(c.esforco) + " de tarefas com prazo até " + nomeDoDia(c.ate) + ", e você tem " + fmtHoras(c.livre) + " livres até lá";

/* ---------- Blocos do dia: id, quem pertence a qual, e mudar de bloco ----------
   O id sai do inicio ("12:00" -> "h1200"), nunca e gravado: a grade salva sem id (o editor 1.5 descarta campos
   desconhecidos) continua valendo. A mesma regra de pertencer existe em Java (Agenda.noBloco): mude nas duas. */
const idDoBloco = b => { const m = minDeHora(b.inicio); return "h" + dois(Math.floor(m / 60)) + dois(m % 60); };

/* Os blocos do dia como objetos NOVOS, ja com `id`; null sem grade. Nunca mexe na cfg nem na grade de fabrica. */
function blocosDoDia(dataISO) {
  const g = gradeDoDia(dataISO);
  /* No relogio: pelo inicio em minutos ("9:00" vem antes de "10:00"); a grade gravada pode estar fora de ordem. */
  return g ? g.map(b => Object.assign({}, b, { contextos: (b.contextos || []).slice(), id: idDoBloco(b) })).sort((a, b) => minDeHora(a.inicio) - minDeHora(b.inicio)) : null;
}

/* "HH:MM" do lembrete; so a data vale 09:00 (como msDoQuando). */
const horaDoQuando = quando => String(quando).length >= 16 ? String(quando).slice(11, 16) : "09:00";

/* O item `i` pertence ao bloco `b` ({id, inicio, fim}) do dia `dia`? Com `quando`, pela data e hora; sem, pelo campo `bloco`. */
function noBloco(i, dia, b) {
  if (!i || i.feitoEm || !ATIVAS.includes(i.lista) || i.lista === "referencia") return false;
  if (i.quando) {
    if (String(i.quando).slice(0, 10) !== dia) return false;
    const t = minDeHora(horaDoQuando(i.quando));
    return minDeHora(b.inicio) <= t && t < minDeHora(b.fim);
  }
  return !!i.bloco && i.bloco.dia === dia && i.bloco.id === b.id;
}

function blocoDoItem(i, dia) {
  const bs = blocosDoDia(dia);
  const b = bs && bs.find(x => noBloco(i, dia, x));
  return b ? b.id : null;
}

const minDeAgora = agoraMs => { const a = new Date(agoraMs); return a.getHours() * 60 + a.getMinutes(); };

/* O primeiro bloco de hoje que ainda nao acabou. */
function proximoBloco(agoraMs) {
  const bs = blocosDoDia(diaDeAgora(agoraMs)), m = minDeAgora(agoraMs);
  return (bs && bs.find(b => minDeHora(b.fim) > m)) || null;
}
function blocoEmAndamento(agoraMs) {
  const bs = blocosDoDia(diaDeAgora(agoraMs)), m = minDeAgora(agoraMs);
  return (bs && bs.find(b => minDeHora(b.inicio) <= m && m < minDeHora(b.fim))) || null;
}

/* O "Próximo bloco" da folha Quando: o primeiro bloco DEPOIS do da propria tarefa (o do relogio faria ela andar para tras)
   que ainda nao acabou. null = nao ha nenhum hoje (vira amanha cedo) ou a tarefa nao esta num bloco de hoje. */
function blocoDepoisDoItem(i, agoraMs) {
  const dia = diaDeAgora(agoraMs), bs = blocosDoDia(dia), meu = blocoDoItem(i, dia), m = minDeAgora(agoraMs);
  if (!bs || !meu) return null;
  return bs.slice(bs.findIndex(b => b.id === meu) + 1).find(b => minDeHora(b.fim) > m) || null;
}

const abertosNoBloco = (dia, b) => [...PV.itens.values()].filter(i => noBloco(i, dia, b));

/* O bloco de hoje que acabou mais recentemente e ainda tem tarefa aberta. Os itens vem por pontos; no empate, pelo relogio. */
function fimDeBlocoPendente(agoraMs) {
  const dia = diaDeAgora(agoraMs), bs = blocosDoDia(dia), m = minDeAgora(agoraMs);
  if (!bs) return null;
  const achados = bs.filter(b => minDeHora(b.fim) <= m).map(b => ({ b, lista: abertosNoBloco(dia, b) })).filter(x => x.lista.length);
  if (!achados.length) return null;
  const ult = achados.reduce((a, x) => (minDeHora(x.b.fim) >= minDeHora(a.b.fim) ? x : a));
  const hora = i => i.quando ? msDoQuando(i.quando) : Infinity;
  return { bloco: ult.b, itens: ordenarPorPontos(ult.lista.slice().sort((a, b) => hora(a) - hora(b)), agoraMs) };
}

/* A estrela segue a tarefa: se `i` tinha estrela e `campos` leva o horario para outro dia, a estrela vai para esse dia
   (senao ficaria em "Qualquer hora" de hoje com o horario de amanha). Devolve `campos`, com `hoje` quando muda. */
function estrelaNoDia(i, campos) {
  const dia = campos.quando ? String(campos.quando).slice(0, 10) : "";
  if (i.hoje && dia && dia !== i.hoje) campos.hoje = dia;
  return campos;
}

/* Agora, arredondado para cima de 5 em 5 minutos, "HH:MM" local. */
function horaArredondada(agoraMs) {
  const d = new Date(Math.ceil(agoraMs / 300000) * 300000);
  return dois(d.getHours()) + ":" + dois(d.getMinutes());
}

/* Os campos a gravar para levar `i` a `para` ("proximo" | "amanha" | "qualquer" | {id}). Nunca muda `i`; `quando` nunca fica no passado
   nem fora do bloco de destino: se "agora arredondado" ja passou do fim dele, vale o bloco seguinte do dia e, sem outro, amanha cedo.
   Tudo em minutos (minDeHora), nunca texto: "7:00" sem zero e a virada da meia-noite contam certo. */
function mudarDeBloco(i, para, agoraMs) {
  const hoje = diaDeAgora(agoraMs), comHora = !!i.quando;
  const hhmm = min => dois(Math.floor(min / 60)) + ":" + dois(min % 60);
  const amanha = () => {
    const dia = diaMais(agoraMs, 1), bs = blocosDoDia(dia);
    if (comHora) return estrelaNoDia(i, { quando: bs ? dia + "T" + hhmm(minDeHora(bs[0].inicio)) : adiarPara(i.quando, "amanha", agoraMs) });
    return { bloco: bs ? { dia, id: bs[0].id } : null, hoje: dia, dia };
  };
  /* sempre solta o bloco: com o horario apagado, um bloco velho guardado junto voltaria a mandar */
  if (para === "qualquer") return comHora ? { quando: null, hoje, bloco: null } : { bloco: null, hoje };
  if (para === "amanha") return amanha();
  const bs = blocosDoDia(hoje);
  let b;
  if (para === "proximo") { b = proximoBloco(agoraMs); if (!b) return amanha(); }
  else {
    b = para && bs && bs.find(x => x.id === para.id);
    if (!b) return {};
  }
  if (comHora) {
    const arred = new Date(Math.ceil(agoraMs / 300000) * 300000);
    if (diaISO(arred) !== hoje) return amanha();  // passou da meia-noite
    const m = arred.getHours() * 60 + arred.getMinutes();
    const alvo = bs.slice(bs.findIndex(x => x.id === b.id)).find(x => m < minDeHora(x.fim));
    if (!alvo) return amanha();
    return { quando: hoje + "T" + hhmm(Math.max(m, minDeHora(alvo.inicio))) };
  }
  return { bloco: { dia: hoje, id: b.id }, hoje };
}

/* Os fins de bloco dos proximos `dias` dias, para o aparelho avisar. `ids` e a foto de quem estava no bloco agora. */
function finsDeBlocoParaOAparelho(agoraMs, dias = 7) {
  const hoje = new Date(agoraMs), saida = [];
  for (let k = 0; k < dias; k++) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + k), dia = diaISO(d), bs = blocosDoDia(dia);
    if (!bs) continue;
    for (const b of bs) {
      const f = minDeHora(b.fim), fim = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(f / 60), f % 60).getTime();
      if (fim <= agoraMs) continue;
      saida.push({ fim, dia, id: b.id, nome: b.nome, horaInicio: b.inicio, horaFim: b.fim, ids: abertosNoBloco(dia, b).map(i => i.id) });
    }
  }
  return saida;
}

/* Os passos antigos de uma tarefa: item.subtarefas = [{id, texto, feito: ms|null, nota?, fotos?}], de antes do 4.3.
   Desde o 4.3 cada passo e uma tarefa (passos.js): este arquivo so LE os dados velhos (a conversao, a busca, o registro e
   a ficha de uma tarefa arquivada mostram o que ficou). Nada aqui cria nem muda passo antigo.
   ("passo" de plano de voo e outra coisa: lista "passo".) */

const subtarefasDe = it => (it && Array.isArray(it.subtarefas) ? it.subtarefas : []);

/* "2/5": passos feitos / total. Vazio quando nao ha passos. */
function contagemDeSubtarefas(it) {
  const l = subtarefasDe(it);
  return l.length ? l.filter(s => s.feito != null).length + "/" + l.length : "";
}

"use strict";
/* passos.js (4.3): cada passo de uma tarefa e uma tarefa de verdade, na lista "proximas". `pai` guarda o id da
   tarefa-mae e `ordem` a posicao; os dois moram nos dados do item (nada de lista nova nem coluna nova no banco). O passo
   tem tudo o que uma tarefa tem (prazo, lembrete, Fazer no dia, milhas, nota e fotos) e nao leva plano nem escala: ele
   pertence ao plano pela mae.
   - Hoje (deHoje, dados.js): a mae com passo aberto sai; o passo da vez (o primeiro aberto) aparece quando a mae e de
     hoje, e o passo com data propria aparece no dia dele, como qualquer tarefa.
   - Concluir: a mae aberta sem passo aberto se conclui sozinha, e reabrir um passo reabre a mae (maesParaAcertar; a
     pagina aplica a cada mudanca de dados, com o banco lido agora ha pouco e inteiro: acertarPassos, chamado no
     aoMudarDados). A mae concluida fora da ficha (o Feito da notificacao, um aparelho 4.2) leva os passos abertos junto,
     se ninguem mexeu neles depois; o passo tocado depois dela a reabre.
   - O filho so e passo enquanto e tarefa (contaComoPasso): o que foi para Anotacoes ou para um plano vale sozinho.
   - Os passos antigos (item.subtarefas, subtarefas.js) viram itens na primeira abertura do 4.3 (migrarPassos), com id
     fixo "p-<mae>-<passo>": converter de novo nao cria nada.
   As leituras recebem `itens` (qualquer iteravel de itens, lido uma vez so); o padrao e PV.itens.
   ("passo" de plano de voo e outra coisa: a lista "passo", planos.js. Por isso passosAbertosDe, e nao passosAbertos.) */

/* A posicao do passo; sem ordem valida, ele vai para o fim. */
const ordemDoPasso = i => (typeof i.ordem === "number" && isFinite(i.ordem) ? i.ordem : Infinity);
/* O filho (com pai) que conta como passo: so enquanto e tarefa. Aberto, numa lista de tarefa (Caixa de entrada,
   Proximas, Aguardando, Um dia); concluido, tambem no arquivo. O que foi para Anotacoes (referencia), para um plano
   (passo, origem) ou para o lixo nao e passo: nao entra na conta, nao e o da vez e nao segura a mae aberta nem
   escondida; de volta a uma lista de tarefa, volta a ser passo. A mesma regra no widget (Agenda.paraHoje, Java). */
const LISTAS_DE_PASSO = ["entrada", "proximas", "aguardando", "umdia"];
const contaComoPasso = i => !!i && !!i.pai && (LISTAS_DE_PASSO.includes(i.lista) || (!!i.feitoEm && i.lista === "feito"));

/* Os passos de uma mae (contaComoPasso), pela ordem e, no empate, pelo mais antigo. */
function filhosDe(maeId, itens = PV.itens.values()) {
  const l = [];
  if (maeId) for (const i of itens) if (contaComoPasso(i) && i.pai === maeId) l.push(i);
  return l.sort((a, b) => (ordemDoPasso(a) - ordemDoPasso(b)) || ((a.criado || 0) - (b.criado || 0)));
}
const passosAbertosDe = (maeId, itens = PV.itens.values()) => filhosDe(maeId, itens).filter(i => !i.feitoEm);
const temPassoAberto = (i, itens = PV.itens.values()) => !!i && passosAbertosDe(i.id, itens).length > 0;
const ehMae = (i, itens = PV.itens.values()) => !!i && filhosDe(i.id, itens).length > 0;
/* O passo que aparece no Hoje no lugar da mae: o primeiro aberto. Sem passo aberto, null. */
const passoDaVez = (maeId, itens = PV.itens.values()) => passosAbertosDe(maeId, itens)[0] || null;
/* Os ids das maes entre `itens` (quem tem passo): montado uma vez por tela, serve a muitas contas. */
function idsDeMaes(itens = PV.itens.values()) {
  const s = new Set();
  for (const i of itens) if (contaComoPasso(i)) s.add(i.pai);
  return s;
}
/* A mae de um passo. null quando o item nao e passo, ou quando a mae sumiu ou foi para o lixo: ai o passo vale sozinho. */
function maeDe(i) {
  const m = i && i.pai ? acharItem(i.pai) : null;
  return m && m.lista !== "lixo" ? m : null;
}

/* Um passo novo, no fim da fila da mae. Sem plano e sem escala: o passo pertence ao plano pela mae. */
function novoPasso(mae, titulo, itens = PV.itens.values()) {
  const ordens = filhosDe(mae.id, itens).map(f => f.ordem).filter(o => typeof o === "number" && isFinite(o));
  return novoItem({ titulo: String(titulo == null ? "" : titulo).trim(), lista: "proximas", pai: mae.id,
    ordem: ordens.length ? Math.max(...ordens) + 1 : 0, rota: mae.rota });
}

/* A hora da ultima vez que o feito mudou (a marca do feito, avisos.js); 0 = dado sem marca. */
const marcaDoFeito = i => Number(marcasDe(i).feito) || 0;
/* A ultima vez que mexeram no passo: a maior entre a marca do feito, a hora em que foi criado e a da ultima gravacao
   (mudado: toda gravacao carimba, a de qualquer campo, a lista tambem). */
const ultimoToque = i => Math.max(marcaDoFeito(i), Number(i.criado) || 0, Number(i.mudado) || 0);
/* O que a mae tem de ser, pelos passos. So as maes das listas ativas, menos a anotacao (referencia: a anotacao nunca
   e acertada); so os filhos que contam como passo (contaComoPasso).
   - A aberta sem passo aberto se conclui, na hora do ultimo passo concluido (em dois aparelhos, a mesma conta da a
     mesma hora): `fechar`.
   - A concluida com passo aberto: quem mudou por ultimo manda. Se o feito dela (marcas.feito) e mais novo que o ultimo
     toque de cada passo aberto (ultimoToque: a marca do feito dele, a criacao, a ultima gravacao), ninguem mexeu nos
     passos desde que ela foi concluida fora da ficha (o Feito da notificacao, a IA, um aparelho 4.2): os passos abertos
     se concluem com a hora dela (`concluir`, como o concluirComPassos). Senao ela reabre (`reabrir`): um passo criado,
     reaberto, editado ou trazido de volta a uma lista de tarefa depois dela (de Anotacoes, de um plano, do lixo), o
     empate e o dado sem marca. E o lado seguro: nada se conclui pelas costas dele. O custo, aceito: a mae concluida
     num aparelho 4.2 sem rede, que so sobe depois que outro aparelho converteu os passos dela (a conversao grava os
     passos), reabre; a vista, e ele a conclui de novo.
   Pura: devolve copias; quem grava e acertarMaes ou acertarMae. */
function maesParaAcertar(itens = PV.itens.values(), agoraMs = agora()) {
  const todos = [...itens], porMae = new Map(), fechar = [], reabrir = [], concluir = [];
  for (const f of todos) if (contaComoPasso(f)) { if (!porMae.has(f.pai)) porMae.set(f.pai, []); porMae.get(f.pai).push(f); }
  for (const m of todos) {
    const filhos = m && porMae.get(m.id);
    if (!filhos || !ATIVAS.includes(m.lista) || m.lista === "referencia") continue;
    const abertos = filhos.filter(f => !f.feitoEm);
    if (!m.feitoEm && !abertos.length) {
      const ultimo = Math.max(...filhos.map(f => Number(f.feitoEm) || 0));
      fechar.push(Object.assign(copia(m), { feitoEm: ultimo > 0 ? ultimo : agoraMs }));
    } else if (m.feitoEm && abertos.length) {
      const depoisDela = abertos.some(f => ultimoToque(f) >= marcaDoFeito(m));
      if (depoisDela) reabrir.push(Object.assign(copia(m), { feitoEm: null }));
      else for (const f of abertos) concluir.push(Object.assign(copia(f), { feitoEm: m.feitoEm }));
    }
  }
  return { fechar, reabrir, concluir };
}
/* Grava o que o acerto muda (os passos que se concluem com a mae, depois as maes), sem brinde: quem concluiu o ultimo
   passo ja ganhou o dele. Devolve quantas gravacoes. */
function gravarAcerto({ fechar, reabrir, concluir }) {
  for (const x of [...concluir, ...fechar, ...reabrir]) Banco.item(x);
  return concluir.length + fechar.length + reabrir.length;
}
function acertarMaes(agoraMs = agora()) { return gravarAcerto(maesParaAcertar(PV.itens.values(), agoraMs)); }
/* O acerto de uma mae so: a tela que acabou de concluir, reabrir ou criar um passo dela (o dado e daqui e acabou de ser
   gravado). As outras maes esperam o acerto da pagina, com o banco lido agora ha pouco (acertarPassos). */
function acertarMae(maeId, agoraMs = agora()) {
  const mae = maeId ? acharItem(maeId) : null;
  return mae ? gravarAcerto(maesParaAcertar([mae, ...filhosDe(maeId)], agoraMs)) : 0;
}

/* ---------- a conversao dos passos antigos ---------- */
/* Pura: cada passo antigo vira um item, com id fixo, a ordem da lista, o texto, a nota, as fotos e o feito dele. A mae
   volta sem os passos antigos. Se a mae ja tem passos (`itens`: uma conversao de antes, e um aparelho 4.2 gravou de
   volta um passo antigo novo), o que ainda nao existe entra depois deles, com ordem propria (sem empate: o JS e o Java,
   que le os itens sem ordem, acham o mesmo passo da vez). */
function passosParaTarefas(mae, agoraMs = agora(), itens = PV.itens.values()) {
  const ja = filhosDe(mae.id, itens), ids = new Set(ja.map(f => f.id));
  const ordens = ja.map(f => f.ordem).filter(o => typeof o === "number" && isFinite(o));
  let depois = ordens.length ? Math.max(...ordens) + 1 : ja.length;
  const filhos = subtarefasDe(mae).map((s, k) => {
    const id = "p-" + mae.id + "-" + s.id;
    return novoItem({ id, titulo: s.texto, lista: "proximas", pai: mae.id, ordem: !ja.length || ids.has(id) ? k : depois++,
      nota: s.nota || "", fotos: copia(s.fotos) || [], feitoEm: s.feito || null, rota: mae.rota, criado: mae.criado, mudado: agoraMs });
  });
  return { filhos, mae: Object.assign(copia(mae), { subtarefas: [] }) };
}
/* Converte as tarefas abertas das listas ativas que ainda tem passos antigos: cria os passos que faltam (Banco.criarItem
   nao mexe no que ja existe, aqui ou no banco) e grava a mae sem os passos antigos. Ficam como estao, com os passos
   antigos: a tarefa concluida (convertida, um passo que ficou aberto a reabriria sozinha), a aberta com todos os passos
   feitos (convertida, o acerto a concluiria com a data do ultimo passo, e a arrumacao do dia a guardaria sem ele ter
   concluido) e a anotacao (referencia: a lista antiga dela e texto para ler na ficha, nunca tarefa). Devolve quantas
   maes converteu. */
function migrarPassos(agoraMs = agora()) {
  let n = 0;
  for (const it of [...PV.itens.values()]) {
    const subs = subtarefasDe(it);
    if (!subs.length || !ATIVAS.includes(it.lista) || it.lista === "referencia" || it.feitoEm || subs.every(s => s.feito)) continue;
    const { filhos, mae } = passosParaTarefas(it, agoraMs);
    for (const f of filhos) Banco.criarItem(f);
    Banco.item(mae);
    n++;
  }
  return n;
}

/* ---------- na pagina: a cada mudanca de dados (aoMudarDados, acoes.js) ---------- */
let migrouPassos = false;
/* Com os dados prontos, a conta aberta e o banco lido agora ha pouco (podeGerarOcorrencias, a mesma condicao das
   repeticoes): o cache, uma aba parada ou sem o ao vivo podem trazer a tarefa velha, e gravar a mae dela desfaria o que
   mudou em outro aparelho. E lido inteiro (Banco.dadosFrescos): com mais de mil tarefas ativas a leitura vem cortada,
   sem ordem, e o passo aberto que ficou de fora faria o acerto concluir a mae. A conversao dos passos antigos roda uma
   vez por pagina; o acerto das maes, a cada mudanca, grava so o que mudou, sem brinde. Quem conclui ou reabre um passo
   na tela chama acertarMae direto. */
function acertarPassos() {
  if (!podeGerarOcorrencias() || !Banco.dadosFrescos()) return;
  if (!migrouPassos) { migrouPassos = true; migrarPassos(); }
  acertarMaes();
}

/* ---------- nas telas (4.3): listas, torre, Hoje, concluir e reabrir, a ordem ---------- */
/* As maes com passo aberto, numa passada so (as listas de Acoes, a Matriz e a torre tiram essas). */
function maesComPassoAberto(itens = PV.itens.values()) {
  const s = new Set();
  for (const i of itens) if (contaComoPasso(i) && !i.feitoEm) s.add(i.pai);
  return s;
}
/* "1/2" na linha e na ficha da mae: passos feitos / total. Sem passos, os passos antigos (dados de antes do 4.3). */
function contagemDePassos(i, itens = PV.itens.values()) {
  const f = i ? filhosDe(i.id, itens) : [];
  return f.length ? f.filter(x => x.feitoEm).length + "/" + f.length : contagemDeSubtarefas(i);
}
/* "Mae › passo", o titulo do timer de um passo; sem mae, o titulo dele. */
function tituloComMae(i) {
  const mae = maeDe(i);
  return mae ? `${mae.titulo} › ${i.titulo}` : i.titulo;
}
/* O passo que pode ser feito agora (a torre e o cartao Agora): o da vez, ou o que e de hoje por si (data propria). Quem
   nao e passo de uma mae aberta, sempre. */
function passoLiberado(i, itens = PV.itens.values()) {
  const mae = maeDe(i);
  if (!mae || mae.feitoEm || i.feitoEm) return true;
  return (passoDaVez(mae.id, itens) || {}).id === i.id || deHojePorSi(i);
}
/* "Vence hoje" no Hoje: o prazo dele, ou o da mae para o passo da vez (o prazo e da mae; o passo da vez a representa). */
function venceHojeComPassos(i, agoraMs = agora(), itens = PV.itens.values()) {
  if (venceHoje(i, agoraMs)) return true;
  const mae = !i.feitoEm && maeDe(i);
  return !!mae && venceHoje(mae, agoraMs) && (passoDaVez(mae.id, itens) || {}).id === i.id;
}

/* Concluir: os passos abertos (se ela e mae) se concluem antes, com a mesma hora, e depois ela (mae feita <=> todos os
   passos feitos). Grava tudo e devolve os ids dos passos que concluiu: o Desfazer os reabre junto. */
function concluirComPassos(it, agoraMs = agora()) {
  const passos = passosAbertosDe(it.id);
  for (const p of passos) Banco.item(Object.assign(copia(p), { feitoEm: agoraMs }));
  it.feitoEm = agoraMs;
  Banco.item(it);
  return passos.map(p => p.id);
}
/* Reabrir: a mae que tem passos e nenhum aberto reabre junto o ultimo concluido (os concluidos na mesma hora voltam
   juntos: o Concluir da mae fecha os abertos de uma vez). Grava e devolve os ids dos passos reabertos. */
function reabrirComPassos(it) {
  const filhos = filhosDe(it.id), hora = f => Number(f.feitoEm) || 0;
  let voltam = [];
  if (filhos.length && filhos.every(f => f.feitoEm)) {
    const ultima = Math.max(...filhos.map(hora));
    voltam = filhos.filter(f => hora(f) === ultima);
  }
  for (const p of voltam) Banco.item(Object.assign(copia(p), { feitoEm: null }));
  it.feitoEm = null;
  Banco.item(it);
  return voltam.map(p => p.id);
}

/* Poe o item da posicao k na posicao j (fora do intervalo, vai para a ponta). Nunca perde nem repete item. */
function colocarPasso(lista, k, j) {
  if (k < 0 || !isFinite(j)) return lista;
  const alvo = Math.max(0, Math.min(lista.length - 1, Math.trunc(j)));
  if (alvo === k) return lista;
  const [s] = lista.splice(k, 1);
  lista.splice(alvo, 0, s);
  return lista;
}
/* Mudar ordem: o passo `id` vai para a posicao `pos` (0 = primeiro) e os passos da mae ficam com ordem 0, 1, 2... Devolve
   copias so dos que mudaram de ordem (quem grava e a tela); nada mudou de lugar, nada. */
function ordemNovaDosPassos(maeId, id, pos, itens = PV.itens.values()) {
  const l = filhosDe(maeId, itens), antes = l.map(f => f.id).join("\n");
  colocarPasso(l, l.findIndex(f => f.id === id), Number(pos));
  if (l.map(f => f.id).join("\n") === antes) return [];
  return l.map((f, n) => (f.ordem === n ? null : Object.assign(copia(f), { ordem: n }))).filter(Boolean);
}

/* O passo concluido de uma mae aberta (das listas ativas) fica com ela: a arrumacao do dia nao o guarda, a lista e a
   conta "1/3" dela continuam inteiras e reabrir a mae acha o ultimo passo. Vai para o arquivo com ela, na primeira
   arrumacao depois que ela se concluir (guardarConcluidas, dados.js). */
function esperaAMae(i) {
  const mae = i && i.pai ? maeDe(i) : null;
  return !!mae && !mae.feitoEm && ATIVAS.includes(mae.lista);
}
/* O passo concluido antes de hoje que ainda esta numa lista ativa (esperando a mae): o Concluidos da Memoria o mostra,
   como mostraria se ele ja estivesse no arquivo. */
const passoConcluidoAntes = (i, inicioMs = inicioDoDia()) => !!i && !!i.pai && !!i.feitoEm && i.feitoEm < inicioMs && ATIVAS.includes(i.lista);

/* Onde a mae ainda apareceria (Vencidos, Montar o dia): a mae com passo aberto da o lugar ao passo da vez, que entra
   onde ela estava. soLiberados: o passo que nao e o da vez (e nao e de hoje por si) espera a vez dele (Montar o dia, como
   a torre). Sem repetir. */
function trocarMaesPelaVez(lista, itens = PV.itens.values(), { soLiberados = false } = {}) {
  const l = Array.isArray(itens) ? itens : [...itens], maes = maesComPassoAberto(l), vistos = new Set(), saida = [];
  for (const i of lista) {
    const x = maes.has(i.id) ? passoDaVez(i.id, l) : i;
    if (!x || vistos.has(x.id) || (soLiberados && !passoLiberado(x, l))) continue;
    vistos.add(x.id);
    saida.push(x);
  }
  return saida;
}
/* De quem e o prazo que venceu (Vencidos): o dele; para o passo da vez sem prazo vencido, o da mae. */
function donoDoPrazo(i, agoraMs = agora(), itens = PV.itens.values()) {
  if (prazoVencido(i, agoraMs)) return i;
  const mae = maeDe(i);
  return mae && !mae.feitoEm && prazoVencido(mae, agoraMs) && (passoDaVez(mae.id, itens) || {}).id === i.id ? mae : i;
}

/* ---------- o lixo ---------- */
/* A mae que vai para o lixo leva os passos abertos dela, marcados lixoCom: <mae> (voltam com ela). Os concluidos ficam
   como estao. Grava; devolve [passo gravado, lista de antes], para o Desfazer. */
function passosParaOLixo(mae) {
  return passosAbertosDe(mae.id).map(p => {
    const x = Object.assign(copia(p), { lista: "lixo", lixoCom: mae.id });
    Banco.item(x);
    return [x, p.lista];
  });
}
/* O Desfazer: cada passo volta para a lista de antes, sem a marca. */
function devolverPassos(pares) {
  for (const [p, lista] of pares) Banco.item(Object.assign(copia(acharItem(p.id) || p), { lista, lixoCom: null }));
}
/* Restaurar a mae do lixo traz os passos que foram com ela (lixoCom), para Proximas acoes, sem a marca: os do aparelho e
   os do arquivo (o lixo da Memoria). O passo jogado fora sozinho fica no lixo. Grava; devolve os ids. */
function passosDoLixo(maeId) {
  const vistos = new Set(), voltam = [];
  for (const i of [...PV.itens.values(), ...PV.arquivo]) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (i.lista === "lixo" && i.lixoCom === maeId) voltam.push(i);
  }
  for (const p of voltam) Banco.item(Object.assign(copia(p), { lista: "proximas", lixoCom: null }));
  const ids = voltam.map(p => p.id);
  PV.arquivo = PV.arquivo.filter(i => !ids.includes(i.id));
  return ids;
}

/* ---------- Restaurar (Memoria: Concluidos e Lixo), sem quebrar "mae concluida <=> todos os passos concluidos" ---------- */
/* Os passos de uma mae onde quer que estejam: no aparelho e no arquivo (o arquivo vem da Memoria; no modo local, o
   concluido fica no aparelho), sem repetir; o do aparelho vale mais. */
function passosGuardadosDe(maeId) {
  const vistos = new Set(), l = [];
  for (const i of [...PV.itens.values(), ...PV.arquivo]) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (i.pai === maeId) l.push(i);
  }
  return l;
}
/* Os passos arquivados (Concluidos) de uma mae aberta voltam para a lista ativa, concluidos: o passo concluido espera a
   mae aberta nas listas (esperaAMae), e a conta dela fica inteira. reabrir: os ids que voltam abertos. Grava. */
function passosDoArquivo(maeId, reabrir = []) {
  const ids = [];
  for (const f of passosGuardadosDe(maeId)) {
    const arquivado = f.lista === "feito", reabre = reabrir.includes(f.id);
    if (!arquivado && !reabre) continue;
    Banco.item(Object.assign(copia(f), arquivado ? { lista: "proximas" } : {}, reabre ? { feitoEm: null } : {}));
    ids.push(f.id);
  }
  PV.arquivo = PV.arquivo.filter(i => !ids.includes(i.id));
}
/* A mae que volta (Restaurar, ela ja aberta): os passos que foram com ela para o lixo voltam (passosDoLixo, sempre: a
   segunda tentativa tambem os acha), os do arquivo voltam para a lista, e, sem nenhum aberto, o ultimo concluido reabre
   (os da mesma hora, juntos), como no Reabrir. O passo jogado fora sozinho fica no lixo, e o filho que nao e passo
   (contaComoPasso: foi para Anotacoes ou para um plano) nao conta como aberto. Devolve quantos vieram do lixo. */
function restaurarPassosDaMae(maeId) {
  const doLixo = passosDoLixo(maeId).length;
  const filhos = passosGuardadosDe(maeId).filter(contaComoPasso), hora = f => Number(f.feitoEm) || 0;
  if (!filhos.length) return doLixo;
  const ultima = filhos.some(f => !f.feitoEm) ? null : Math.max(...filhos.map(hora));
  passosDoArquivo(maeId, ultima === null ? [] : filhos.filter(f => hora(f) === ultima).map(f => f.id));
  return doLixo;
}
/* O passo que volta (Restaurar) volta aberto: a mae dele, concluida ou arquivada, volta aberta para uma lista ativa, com
   os outros passos guardados dela (mae aberta <=> algum passo aberto). A mae no lixo fica la: o passo vale sozinho. */
function restaurarMaeDoPasso(passo) {
  const mae = passo && passo.pai ? acharItem(passo.pai) : null;
  if (!mae || mae.lista === "lixo") return;
  if (mae.feitoEm || !ATIVAS.includes(mae.lista)) {
    Banco.item(Object.assign(copia(mae), { feitoEm: null }, ATIVAS.includes(mae.lista) ? {} : { lista: "proximas" }));
    PV.arquivo = PV.arquivo.filter(i => i.id !== mae.id);
  }
  passosDoArquivo(mae.id);
}

/* Um link ou um timer do 4.2 que aponta um passo antigo (item + sub): o passo convertido ("p-<mae>-<passo>") se ele
   existe; senao, a tarefa. */
function idDoPassoAntigo(itemId, subId) {
  const convertido = "p-" + itemId + "-" + subId;
  return subId && acharItem(convertido) ? convertido : itemId;
}

"use strict";
/* mapa.js (4.5): a arvore do Mapa (Planos > Mapa) como dado puro: Torre > rota > plano > escala > conexao e tarefa >
   passo, mais o Patio e os Pousados. Sem tela, sem banco e sem gravar nada: so le PV.planos e PV.itens. Quem desenha e
   a tela do Mapa; este arquivo so diz o que pende de que.
   Cada no leva uma `chave` unica (a do pai + "/" + o pedaco), entao o mesmo plano em dois lugares tem duas chaves.
   Pedacos: r:<rota> (r:_ = sem rota), p:<plano>, e:<escala>, d (Destino, so em plano com escalas), s (Sem escala),
   i:<item>, l:<lista>; raizes: r:..., patio, pousados. Nada aqui e HTML: titulo e texto puro.
   - Os planos no ar so (rascunho fica de fora; pousado vai para o fim). Um plano que ja esta no caminho de cima nao
     abre de novo (circulo); um plano que chega em dois lugares aparece nos dois.
   - So o que esta aberto (sem feitoEm). O passo de tarefa (item.pai) fica sob a mae quando a mae esta no mapa. */

const MAPA_LISTAS = [["proximas", "Próximas ações"], ["referencia", "Anotações"], ["entrada", "Caixa de entrada"], ["aguardando", "Aguardando"], ["umdia", "Um dia"]];
const mapaNoAr = p => !!p && p.estado === "em_voo";
const mapaAberto = i => !!i && !i.feitoEm && i.lista !== "lixo" && i.lista !== "origem" && i.lista !== "feito";
const mapaPorOrdem = (a, b) => (chaveDeOrdem(a) - chaveDeOrdem(b)) || ((a.criado || 0) - (b.criado || 0));

/* A mae esta no mapa? Aberta, e fora de plano numa lista do Patio, dentro de um plano no ar, ou no "Plano apagado" do
   Patio (o plano dela sumiu, com o banco lido inteiro). Uma mae que e passo de outra nao conta: ela nem aparece no
   alto, e o passo dela valeria por si so. */
const mapaNaLista = i => MAPA_LISTAS.some(([l]) => l === i.lista);
function mapaMaeNoMapa(m) {
  if (!mapaAberto(m) || contaComoPasso(m)) return false;
  if (!m.plano) return mapaNaLista(m);
  if (PV.planos.has(m.plano)) return mapaNoAr(PV.planos.get(m.plano)) && m.lista !== "passo";
  return !!PV.leuEm && mapaNaLista(m);
}
const mapaPassoSobMae = i => contaComoPasso(i) && mapaMaeNoMapa(PV.itens.get(i.pai));

function mapaNoItem(chavePai, i) {
  const chave = chavePai + "/i:" + i.id;
  const filhos = i.lista === "passo" ? [] : passosAbertosDe(i.id).map(f => ({ chave: chave + "/i:" + f.id, tipo: "item", titulo: f.titulo || "(sem título)", id: f.id, passoDoPlano: false, filhos: [] }));
  return { chave, tipo: "item", titulo: i.titulo || "(sem título)", id: i.id, passoDoPlano: i.lista === "passo", filhos };
}

/* O plano como no; `filhos` so o plano do alto (um pousado e folha). `caminho`: os planos ja no caminho de cima.
   Plano sem escalas: os que chegam no destino dele sao filhos direto (sem o grupo Destino, um nivel a menos). */
function mapaNoPlano(chavePai, p, caminho, folha) {
  const chave = chavePai + "/p:" + p.id, acima = new Set(caminho).add(p.id), filhos = [];
  const conexoes = (base, escalaId) => planosQueChegam(p.id, escalaId).filter(q => mapaNoAr(q) && !acima.has(q.id)).map(q => mapaNoPlano(base, q, acima));
  const itensDe = escalaId => {
    const abertos = acoesDoPlano(p.id, escalaId).filter(i => mapaAberto(i) && !mapaPassoSobMae(i));
    return [...abertos.filter(i => i.lista !== "passo"), ...abertos.filter(i => i.lista === "passo")];
  };
  if (!folha) {
    p.escalas.forEach((e, k) => {
      const ch = chave + "/e:" + e.id;
      filhos.push({ chave: ch, tipo: "escala", titulo: "Escala " + (k + 1) + " · " + e.nome, id: e.id, planoId: p.id, numero: k + 1, feita: !!e.feita,
        filhos: [...conexoes(ch, e.id), ...itensDe(e.id).map(i => mapaNoItem(ch, i))] });
    });
    const sem = itensDe(null);
    if (!p.escalas.length) filhos.push(...conexoes(chave, null));
    else {
      const destino = conexoes(chave + "/d", null);
      if (destino.length) filhos.push({ chave: chave + "/d", tipo: "grupo", titulo: "Destino", id: "destino", filhos: destino });
    }
    if (sem.length) filhos.push({ chave: chave + "/s", tipo: "grupo", titulo: "Sem escala", id: "semescala", filhos: sem.map(i => mapaNoItem(chave + "/s", i)) });
  }
  const vez = trechoDaVez(p);
  return { chave, tipo: "plano", titulo: p.destino || "Sem destino", id: p.id, feitas: p.escalas.filter(e => e.feita).length, total: p.escalas.length,
    vez: vez ? vez.nome : null, conexoes: planosQueChegam(p.id).filter(mapaNoAr).length, final: !!p.final, pousou: p.estado === "pousou", filhos };
}

/* Os planos no ar que abrem a arvore: os destinos finais, depois os que nao chegam em nenhum plano no ar, depois o
   resgate de quem ficou de fora (um circulo: A chega em B, que chega em A). */
function mapaRaizes() {
  const vivos = planosVivos(), raizes = [], vistos = new Set();
  const marcar = p => { if (vistos.has(p.id)) return; vistos.add(p.id); planosQueChegam(p.id).filter(mapaNoAr).forEach(marcar); };
  for (const p of [...vivos.filter(p => p.final), ...vivos.filter(p => !p.final && !ondeChega(p).some(o => mapaNoAr(o.plano)))]) { raizes.push(p); marcar(p); }
  for (const p of vivos) if (!vistos.has(p.id)) { raizes.push(p); marcar(p); }
  return raizes;
}
/* Os planos (ids, sem repetir) dentro de um galho. */
function mapaPlanosDe(no, ids = new Set()) {
  if (no.tipo === "plano") ids.add(no.id);
  no.filhos.forEach(f => mapaPlanosDe(f, ids));
  return ids;
}

function mapaArvore(filtro) {
  filtro = filtro || "";
  const tem = r => (filtro === "" || filtro === (r || "_"));
  const raizes = mapaRaizes(), nomesDeRota = rotas();
  /* o Patio: as tarefas abertas fora de plano, por lista; depois as de plano apagado (so com o banco lido inteiro) */
  const abertosSemPlano = [...PV.itens.values()].filter(i => mapaAberto(i) && !i.plano && !mapaPassoSobMae(i));
  const doPatio = lista => abertosSemPlano.filter(i => i.lista === lista).sort(mapaPorOrdem);
  const apagados = PV.leuEm ? [...PV.itens.values()].filter(i => mapaAberto(i) && i.plano && !PV.planos.has(i.plano)
    && (mapaNaLista(i) || i.lista === "passo") && !mapaPassoSobMae(i)).sort(mapaPorOrdem) : [];
  const pousados = [...PV.planos.values()].filter(p => p.estado === "pousou").sort((a, b) => (b.mudado || 0) - (a.mudado || 0));
  const rotaDe = i => rotaDoItem(i);

  /* os galhos de rota */
  const porRota = new Map();
  for (const p of raizes) { const r = rotaDoPlano(p) || "_"; if (!porRota.has(r)) porRota.set(r, []); porRota.get(r).push(p); }
  const ordemDeRota = [...nomesDeRota.map(r => [r.id, r.nome]), ["_", "Sem rota"]];
  const galhos = [];
  for (const [id, nome] of ordemDeRota) {
    const planos = porRota.get(id) || [];
    if (!tem(id === "_" ? null : id)) continue;
    if (id === "_" && !planos.length) continue;
    const chave = "r:" + id, filhos = planos.map(p => mapaNoPlano(chave, p, new Set()));
    galhos.push({ chave, tipo: "rota", titulo: nome, id: id === "_" ? null : id, planos: mapaPlanosDe({ tipo: "", filhos }).size, filhos });
  }
  const planosNaTorre = new Set();
  galhos.forEach(g => mapaPlanosDe(g, planosNaTorre));

  /* o Patio, filtrado */
  const listas = [];
  for (const [id, nome] of MAPA_LISTAS) {
    const itens = doPatio(id).filter(i => tem(rotaDe(i)));
    if (itens.length) listas.push({ chave: "patio/l:" + id, tipo: "lista", titulo: nome, id, filhos: itens.map(i => mapaNoItem("patio/l:" + id, i)) });
  }
  const apagadosVistos = apagados.filter(i => tem(rotaDe(i)));
  if (apagadosVistos.length) listas.push({ chave: "patio/l:apagado", tipo: "lista", titulo: "Plano apagado", id: "apagado", filhos: apagadosVistos.map(i => mapaNoItem("patio/l:apagado", i)) });
  const noPatio = listas.reduce((n, l) => n + l.filhos.length, 0);
  if (listas.length) galhos.push({ chave: "patio", tipo: "patio", titulo: "Pátio", id: "patio", filhos: listas });

  const pousadosVistos = pousados.filter(p => tem(rotaDoPlano(p)));
  if (pousadosVistos.length) galhos.push({ chave: "pousados", tipo: "pousados", titulo: "Pousados", id: "pousados", filhos: pousadosVistos.map(p => mapaNoPlano("pousados", p, new Set(), true)) });

  /* as pilulas: Tudo e so as rotas que tem algo (um plano, uma tarefa do Patio ou um pousado) */
  const comAlgo = new Set([...porRota.keys(), ...[...abertosSemPlano.filter(mapaNaLista), ...apagados].map(i => rotaDe(i) || "_"), ...pousados.map(p => rotaDoPlano(p) || "_")]);
  const filtros = [["", "Tudo"], ...nomesDeRota.filter(r => comAlgo.has(r.id)).map(r => [r.id, r.nome])];
  if (comAlgo.has("_")) filtros.push(["_", "Sem rota"]);
  return { torre: { planos: planosNaTorre.size, patio: noPatio }, filtros, galhos };
}

/* Todas as chaves, de cima para baixo. */
function mapaChaves(arvore) {
  const saida = [], ir = no => { saida.push(no.chave); no.filhos.forEach(ir); };
  arvore.galhos.forEach(ir);
  return saida;
}

/* As chaves da raiz ate o primeiro no que e o alvo ({ tipo: "plano" | "item", id }), ele incluso; null se nao ha. A
   tarefa aberta que nao esta na arvore (a de um plano pousado) cai no plano dela; a concluida, a do lixo e a de
   rascunho nao estao no mapa. */
function mapaCaminhoAte(arvore, alvo) {
  const achar = (no, tipo, id, trilha) => {
    const aqui = trilha.concat(no.chave);
    if (no.tipo === tipo && no.id === id) return aqui;
    for (const f of no.filhos) { const c = achar(f, tipo, id, aqui); if (c) return c; }
    return null;
  };
  const buscar = (tipo, id) => { for (const g of arvore.galhos) { const c = achar(g, tipo, id, []); if (c) return c; } return null; };
  if (!alvo || !alvo.id) return null;
  const direto = buscar(alvo.tipo, alvo.id);
  if (direto || alvo.tipo !== "item") return direto;
  const item = acharItem(alvo.id), planoId = item && mapaAberto(item) ? planoDe(item) : null;
  return planoId ? buscar("plano", planoId) : null;
}

"use strict";
/* Acoes que se repetem: todo dia, em dias da semana ou todo mes num dia. Cada repeticao (a ocorrencia) e
   uma tarefa comum, que se conclui, adia, filtra e entra em Hoje como qualquer outra, com o campo
   `serie: { id, data }`. A regra mora em cfg["serie.<id>"] (sem lista nova: o Android e o Ditado so leem
   as cinco de sempre) = { regra, modelo, datas, inicio, ate, geradaAte }:
   - regra: { tipo: "dia" } | { tipo: "semana", dias: [0..6] } (domingo = 0) | { tipo: "mes", diaDoMes: 1..31 };
   - modelo: o que cada ocorrencia copia (titulo, nota, lista, rota, sub, milhas, minutos, lugares, quem,
     urgente, importante, alarme). Fotos, passos, ia, plano, sapo, bloco e hoje ficam de fora;
   - datas: a distancia em dias ate a data da ocorrencia, mais a hora:
     { lembrete: { dias, hora } | null, prazo: { dias, hora: "HH:MM" | "" } | null, dia: { dias } | null };
   - inicio: a primeira ocorrencia; ate: a ultima data permitida (null = sem fim); geradaAte: ate onde a serie
     ja nasceu gerada (so muda quando a Ficha a cria ou muda). Apagar a serie = gravar null.
   O avanco da geracao mora numa chave propria, cfg["gerada.<id>"] = "AAAA-MM-DD"; vale o maior entre ela e o
   geradaAte da serie. O gerador so grava essa chave e nunca a serie: o cfg se junta chave por chave, entao um
   aparelho atrasado nao ressuscita uma serie apagada nem desfaz um `ate` ou um modelo mudado em outro aparelho.

   Regras que nao podem quebrar:
   - o id da ocorrencia e "r-" + id da serie + "-" + AAAAMMDD, sem "@" (o app usa id@quando nas respostas
     dos avisos): o PC e o celular criam o mesmo id, e o banco junta as duas versoes numa so;
   - toda ocorrencia nasce por Banco.criarItem, que so cria se o id nao existe (aqui ou no banco, mesmo no
     lixo ou editada); e geradaAte so anda para a frente: uma ocorrencia excluida nao volta;
   - na nuvem, so se gera logo depois de ler o banco (30 s); a virada do dia rele o banco antes de gerar;
   - a referencia de uma ocorrencia e sempre `serie.data`, o dia planejado, e nunca a data para a qual ela
     foi adiada. */

const DIAS_DA_REPETICAO = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MAX_ATRASADAS = 31;  // atraso maior que isso: ficam so as mais recentes
/* onde mora uma ocorrencia aberta; a que virou anotacao, passo, item guardado num plano ou foi para o lixo
   nao e tocada pelas operacoes da serie */
const LISTAS_DA_SERIE = ["entrada", "proximas", "aguardando", "umdia"];
const CAMPOS_DO_MODELO = ["titulo", "nota", "lista", "rota", "sub", "milhas", "minutos", "quem", "urgente", "importante", "alarme"];

/* ---------- o calendario, em "AAAA-MM-DD" (conta em UTC: sem horario de verao no meio) ---------- */
const ehDataISO = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const ehHora = h => typeof h === "string" && /^\d{2}:\d{2}$/.test(h);
const msUTC = iso => { const [a, m, d] = iso.split("-").map(Number); return Date.UTC(a, m - 1, d); };
const somarDias = (iso, n) => new Date(msUTC(iso) + n * 864e5).toISOString().slice(0, 10);
const diasEntre = (de, ate) => Math.round((msUTC(ate) - msUTC(de)) / 864e5);
const diaDaSemana = iso => new Date(msUTC(iso)).getUTCDay();
const diasNoMes = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();  // m de 1 a 12

/* A regra limpa, ou null quando nao vale (semana sem dia, dia do mes fora de 1 a 31). */
function regraValida(r) {
  if (!r || typeof r !== "object") return null;
  if (r.tipo === "dia") return { tipo: "dia" };
  if (r.tipo === "semana") {
    const dias = [...new Set((Array.isArray(r.dias) ? r.dias : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
    return dias.length ? { tipo: "semana", dias } : null;
  }
  if (r.tipo === "mes") { const n = Number(r.diaDoMes); return Number.isInteger(n) && n >= 1 && n <= 31 ? { tipo: "mes", diaDoMes: n } : null; }
  return null;
}
const mesmaRegra = (a, b) => JSON.stringify(regraValida(a)) === JSON.stringify(regraValida(b));
/* O dia `iso` e uma data da regra? No mes, o dia que nao existe vira o ultimo do mes (31 em abril = 30). */
function caiNaRegra(regra, iso) {
  const r = regraValida(regra);
  if (!r || !ehDataISO(iso)) return false;
  if (r.tipo === "dia") return true;
  if (r.tipo === "semana") return r.dias.includes(diaDaSemana(iso));
  const [a, m, d] = iso.split("-").map(Number);
  return d === Math.min(r.diaDoMes, diasNoMes(a, m));
}
/* As datas da regra estritamente depois de `depoisDe`, ate `ate` (inclusive; null = sem fim), no maximo `limite`. */
function proximasDatas(regra, depoisDe, ate, limite) {
  const r = regraValida(regra), out = [];
  if (!r || !ehDataISO(depoisDe) || !(limite > 0) || (ate != null && !ehDataISO(ate))) return out;
  if (ate == null && !Number.isFinite(limite)) return out;  // sem fim e sem limite: nunca acabaria
  if (r.tipo === "mes") {
    let [a, m] = depoisDe.split("-").map(Number);
    while (out.length < limite) {
      const d = `${a}-${dois(m)}-${dois(Math.min(r.diaDoMes, diasNoMes(a, m)))}`;
      if (ate != null && d > ate) break;
      if (d > depoisDe) out.push(d);
      if (++m > 12) { m = 1; a++; }
    }
    return out;
  }
  /* dia a dia; sem `ate`, toda semana tem pelo menos uma data da regra */
  const teto = ate != null ? diasEntre(depoisDe, ate) : 7 * limite + 7;
  for (let k = 1, d = somarDias(depoisDe, 1); k <= teto && out.length < limite; k++, d = somarDias(d, 1)) {
    if (caiNaRegra(r, d)) out.push(d);
  }
  return out;
}
/* As datas a criar agora, em ordem: as da regra depois de geradaAte e ate hoje (inclusive), no maximo as 31
   mais recentes, mais a primeira depois de hoje, para a proxima sempre existir com antecedencia. Nunca antes
   de `inicio` nem depois de `ate`. */
function ocorrenciasAGerar(serie, hojeISO) {
  if (!serie || typeof serie !== "object" || !ehDataISO(hojeISO)) return [];
  const regra = regraValida(serie.regra);
  if (!regra) return [];
  const antesDoInicio = ehDataISO(serie.inicio) ? somarDias(serie.inicio, -1) : "";
  let depoisDe = ehDataISO(serie.geradaAte) ? serie.geradaAte : antesDoInicio;
  if (!depoisDe) return [];
  if (antesDoInicio && depoisDe < antesDoInicio) depoisDe = antesDoInicio;
  const ate = ehDataISO(serie.ate) ? serie.ate : null, fim = ate && ate < hojeISO ? ate : hojeISO;
  const atrasadas = fim > depoisDe ? proximasDatas(regra, depoisDe, fim, Infinity).slice(-MAX_ATRASADAS) : [];
  const [proxima] = proximasDatas(regra, hojeISO, ate, 1);
  return proxima && proxima > depoisDe ? atrasadas.concat(proxima) : atrasadas;
}

/* ---------- a ocorrencia ---------- */
const idDaOcorrencia = (serieId, D) => "r-" + serieId + "-" + String(D).replace(/-/g, "");
/* A data-ancora de uma tarefa: a do lembrete; senao o dia marcado; senao a do prazo; senao hoje. */
function ancoraDe(it, hojeISO = diaISO()) {
  const q = it && it.quando ? String(it.quando).slice(0, 10) : "";
  if (ehDataISO(q)) return q;
  if (it && ehDataISO(it.dia)) return it.dia;
  const p = it && it.prazo ? String(it.prazo).slice(0, 10) : "";
  return ehDataISO(p) ? p : hojeISO;
}
/* As datas da tarefa como distancia ate `ancora` (cada ocorrencia recebe a mesma distancia da sua data). */
function datasDoModelo(it, ancora = ancoraDe(it)) {
  const q = String((it && it.quando) || ""), p = String((it && it.prazo) || "");
  return {
    lembrete: ehDataISO(q.slice(0, 10)) && ehHora(q.slice(11, 16)) ? { dias: diasEntre(ancora, q.slice(0, 10)), hora: q.slice(11, 16) } : null,
    prazo: ehDataISO(p.slice(0, 10)) ? { dias: diasEntre(ancora, p.slice(0, 10)), hora: ehHora(p.slice(11, 16)) ? p.slice(11, 16) : "" } : null,
    dia: it && ehDataISO(it.dia) ? { dias: diasEntre(ancora, it.dia) } : null,
  };
}
/* Os campos de data da ocorrencia do dia D. Sem nenhuma data no modelo, a ocorrencia ganha o dia D. */
function aplicarDatas(datas, D) {
  const d = datas || {}, out = {}, dias = x => (Number.isInteger(x.dias) ? x.dias : 0);
  if (d.lembrete && ehHora(d.lembrete.hora)) out.quando = somarDias(D, dias(d.lembrete)) + "T" + d.lembrete.hora;
  if (d.prazo) out.prazo = somarDias(D, dias(d.prazo)) + (ehHora(d.prazo.hora) ? "T" + d.prazo.hora : "");
  if (d.dia) out.dia = somarDias(D, dias(d.dia));
  if (!out.quando && !out.prazo && !out.dia) out.dia = D;
  return out;
}
/* O modelo que a serie guarda, a partir da tarefa (os lugares sempre pelos dois campos). */
function modeloDe(it) {
  const m = {};
  for (const k of CAMPOS_DO_MODELO) if (it[k] !== undefined && it[k] !== null) m[k] = copia(it[k]);
  m.lista = it.lista === "aguardando" ? "aguardando" : "proximas";
  return porLugares(m, lugaresDe(it));
}
/* A ocorrencia do dia D, nova: o modelo, as datas e a marca da serie. */
function novaOcorrencia(serie, serieId, D) {
  const m = (serie && serie.modelo) || {}, campos = {};
  for (const k of CAMPOS_DO_MODELO) if (m[k] !== undefined && m[k] !== null) campos[k] = copia(m[k]);
  const it = novoItem(Object.assign(campos, { id: idDaOcorrencia(serieId, D), lista: m.lista === "aguardando" ? "aguardando" : "proximas",
    serie: { id: serieId, data: D } }, aplicarDatas(serie && serie.datas, D)));
  return porLugares(it, lugaresDe(m));
}

/* ---------- as series guardadas ---------- */
const serieDe = id => { const v = id && (PV.cfg || {})["serie." + id]; return v && typeof v === "object" && !Array.isArray(v) ? v : null; };
/* Ate onde a serie ja foi gerada: o maior entre o geradaAte dela e o avanco guardado em gerada.<id>. */
function geradaAteDe(id, serie) {
  const g = (PV.cfg || {})["gerada." + id], s = serie && serie.geradaAte;
  return [s, g].filter(ehDataISO).sort().pop() || null;
}
/* E uma ocorrencia: tem a marca da serie e esta numa lista da serie ou em Concluidos. A anotacao, o passo e o
   item guardado num plano que vieram de uma ocorrencia agem como item comum. */
const ehOcorrencia = it => !!(it && it.serie && typeof it.serie === "object" && it.serie.id && (LISTAS_DA_SERIE.includes(it.lista) || it.lista === "feito"));
/* A serie de uma ocorrencia, se ela ainda existe. */
const serieDoItem = it => (ehOcorrencia(it) ? serieDe(it.serie.id) : null);
function seriesGuardadas() {
  const cfg = PV.cfg || {};
  return Object.keys(cfg).filter(k => k.startsWith("serie.")).map(k => [k.slice(6), serieDe(k.slice(6))]).filter(([, s]) => s);
}
/* As ocorrencias abertas da serie: sem feitoEm e numa das listas da serie. */
const ocorrenciasAbertas = serieId => [...PV.itens.values()].filter(i => i.serie && i.serie.id === serieId && !i.feitoEm && LISTAS_DA_SERIE.includes(i.lista));

/* Cria o que falta de cada serie (pelo Banco.criarItem) e anda o gerada.<id>. Com `soSerie`, so aquela. Devolve
   quantas datas criou. Nunca grava a serie. */
function gerarOcorrencias(agoraMs, soSerie) {
  const hoje = diaISO(new Date(agoraMs)), mudou = {};
  let n = 0;
  for (const [id, serie] of seriesGuardadas()) {
    if (soSerie && id !== soSerie) continue;
    const datas = ocorrenciasAGerar(Object.assign({}, serie, { geradaAte: geradaAteDe(id, serie) }), hoje);
    if (!datas.length) continue;
    for (const D of datas) Banco.criarItem(novaOcorrencia(serie, id, D));
    mudou["gerada." + id] = datas[datas.length - 1];
    n += datas.length;
  }
  if (n) Banco.cfg(mudou);
  return n;
}
/* Na nuvem, so logo depois de ler o banco: o cache, ou um aparelho que dormiu, pode trazer uma serie velha. */
const FRESCOR_PARA_GERAR = 30000;
const podeGerarOcorrencias = () => !!PV.pronto && !PV.precisaEntrar && (!Banco.nuvem || (PV.leuEm > 0 && agora() - PV.leuEm < FRESCOR_PARA_GERAR));
const gerarSePuder = agoraMs => (podeGerarOcorrencias() ? gerarOcorrencias(agoraMs) : 0);
/* A virada do dia: na nuvem, le o banco de novo (a resposta cai no aoMudarDados, que gera); sem nuvem, gera ja. */
function gerarNaViradaDoDia(agoraMs) {
  if (!Banco.nuvem) return gerarSePuder(agoraMs);
  Promise.resolve(Banco.atualizar()).catch(() => {});
  return 0;
}

/* ---------- na tela ---------- */
/* "↻ todo dia", "↻ seg · qua" ou "↻ todo dia 10" */
function textoDaRegra(regra) {
  const r = regraValida(regra);
  if (!r) return "";
  if (r.tipo === "dia") return "↻ todo dia";
  if (r.tipo === "mes") return "↻ todo dia " + r.diaDoMes;
  return "↻ " + r.dias.map(d => DIAS_DA_REPETICAO[d].toLowerCase()).join(" · ");
}

/* ---------- criar e mudar a regra (a Ficha chama antes de gravar a tarefa) ---------- */
/* A data da primeira ocorrencia de uma tarefa que passa a se repetir, e a ancora das distancias das datas.
   Vale a primeira data da tarefa (lembrete, dia, prazo) que cai na regra: com lembrete 2 dias antes e prazo no
   dia 10, "Todo mês, dia 10" pega o prazo. Sem nenhuma, a ancora de sempre, e a ocorrencia fica na primeira data
   da regra a partir dela (nunca duas no mesmo mes por causa da ancora). */
function inicioDaSerie(regra, it, hojeISO = diaISO()) {
  const q = it.quando ? String(it.quando).slice(0, 10) : "", p = it.prazo ? String(it.prazo).slice(0, 10) : "";
  const casa = [q, it.dia, p].find(d => ehDataISO(d) && caiNaRegra(regra, d));
  if (casa) return { ancora: casa, data: casa };
  const ancora = ancoraDe(it, hojeISO);
  return { ancora, data: proximasDatas(regra, somarDias(ancora, -1), null, 1)[0] || ancora };
}
/* Copia de `it` para `alvo` os campos do modelo que mudaram ("lugares" = contexto e contextos). */
function copiarDoItem(alvo, it, campos) {
  for (const c of campos) {
    if (c === "lugares") porLugares(alvo, lugaresDe(it));
    else alvo[c] = it[c] == null ? null : copia(it[c]);
  }
  return alvo;
}
/* Manda para o lixo as ocorrencias abertas da serie com data depois de D (menos `exceto`). Devolve [item, lista de antes]. */
function lixoDepoisDe(serieId, D, exceto) {
  const sairam = [];
  for (const o of ocorrenciasAbertas(serieId)) {
    if (o.id === exceto || !(o.serie.data > D)) continue;
    sairam.push([o, o.lista]);
    o.lista = "lixo"; Banco.item(o);
  }
  return sairam;
}
/* A serie que a Ficha cria (ou muda) comeca a gerar de hoje: nada de copias atrasadas de uma tarefa antiga. */
const geradaAteDaFicha = data => { const ontem = somarDias(diaISO(), -1); return data > ontem ? data : ontem; };
/* Uma tarefa comum passa a se repetir: ela vira a primeira ocorrencia (mantem o id) e o modelo e as datas saem dela.
   Sem nenhuma data, ganha o dia da primeira ocorrencia, como as outras. So a serie nova e gerada. */
function criarSerieDoItem(it, regra) {
  const id = novoId(), { ancora, data } = inicioDaSerie(regra, it), datas = datasDoModelo(it, ancora);
  Banco.cfg({ ["serie." + id]: { regra, modelo: modeloDe(it), datas, inicio: data, ate: null, geradaAte: geradaAteDaFicha(data) } });
  if (!datas.lembrete && !datas.prazo && !datas.dia) it.dia = data;
  it.serie = { id, data };
  return () => gerarOcorrencias(agora(), id);
}
/* Numa ocorrencia, Não ou outra regra valem desta em diante: a serie velha acaba nesta (o dia planejado, nunca o
   adiado), as abertas depois dela vao para o lixo e, com outra regra, nasce uma serie nova com esta como a primeira,
   com o modelo e as datas da velha (mais o que ele mudou agora na Ficha). Com Não, esta vira tarefa comum. */
function mudarRegraDaOcorrencia(it, velha, regra, conteudo) {
  const sid = it.serie.id, D0 = it.serie.data, mudou = {};
  mudou["serie." + sid] = Object.assign(copia(velha), { ate: velha.ate && velha.ate < D0 ? velha.ate : D0 });
  lixoDepoisDe(sid, D0, it.id);
  if (!regra) { delete it.serie; Banco.cfg(mudou); return null; }
  const id = novoId(), data = proximasDatas(regra, somarDias(D0, -1), null, 1)[0] || D0;
  mudou["serie." + id] = { regra, modelo: copiarDoItem(copia(velha.modelo || {}), it, conteudo), datas: copia(velha.datas || {}), inicio: data, ate: null, geradaAte: geradaAteDaFicha(data) };
  it.serie = { id, data };
  Banco.cfg(mudou);
  return () => gerarOcorrencias(agora(), id);
}
/* "Esta e as próximas": o modelo da serie e as ocorrencias abertas depois desta recebem os mesmos campos. */
function aplicarNasProximas(it, campos) {
  const sid = it.serie && it.serie.id, s = serieDe(sid);
  if (!s) return;
  Banco.cfg({ ["serie." + sid]: Object.assign(copia(s), { modelo: copiarDoItem(copia(s.modelo || {}), it, campos) }) });
  for (const o of ocorrenciasAbertas(sid)) if (o.id !== it.id && o.serie.data > it.serie.data) Banco.item(copiarDoItem(copia(o), it, campos));
}
/* A etiqueta da ocorrencia aberta: o texto da regra da serie dela. Sem etiqueta quando nenhuma outra vem depois dela
   (a serie acabou nela ou antes, por "Esta e as proximas", "Nao" ou mudar a regra). */
function etiquetaDaSerie(i) {
  if (!i || !i.serie || i.feitoEm) return "";
  const s = serieDoItem(i), segue = s && (!ehDataISO(s.ate) || proximasDatas(s.regra, i.serie.data, s.ate, 1).length > 0);
  const t = segue ? textoDaRegra(s.regra) : "";
  return t ? `<span class="etq">${esc(t)}</span>` : "";
}

"use strict";
/* Anotacoes: item da lista "referencia" (o id interno continua; so o nome na tela muda).
   Aqui so as regras: virar anotacao, a pasta de cada uma e a arvore de pastas. Sem tela e sem banco.
   A tela (a arvore na aba Memoria, telaAnotacoes e ACOES_ANOTACOES) mora em telas-memoria.js.
   Quem grava e o chamador, por Banco.item: so assim marcas.quando avanca e o lembrete antigo nao volta do banco. */

/* Tira do item tudo o que o faria tocar, entrar no Hoje ou contar em plano. So muda campos; nao grava.
   A rota do plano fica com ele (herda antes de soltar o plano). milhas, fotos, nota, titulo, rota, sub e feitoEm nao mudam. */
function paraAnotacao(it) {
  if (!it) return it;
  const plano = it.plano ? PV.planos.get(it.plano) : null;
  if (!rotaPorId(it.rota) && plano) { const r = rotaDoPlano(plano); if (r) it.rota = r; }
  it.lista = "referencia";
  it.hoje = null; it.dia = null; it.quando = null; it.prazo = null;
  it.sapo = false; it.bloco = null;
  if (!(plano && plano.origem === it.id)) { it.plano = null; it.escala = null; }
  return it;
}

/* A pasta da anotacao: rota e subcategoria vivas, ou null onde foram apagadas. */
function pastaDaAnotacao(i) {
  const rota = rotaPorId(rotaDoItem(i));
  return { rota, sub: rota ? subDaRota(rota.id, i && i.sub) : null };
}

/* "Saude › Exames", "Saude" ou "Sem pasta". */
function nomeDaPasta(rotaId, subId) {
  const r = rotaPorId(rotaId);
  if (!r) return "Sem pasta";
  const s = subDaRota(rotaId, subId);
  return s ? r.nome + " › " + s.nome : r.nome;
}

/* As pastas com anotacao: rotas na ordem, depois "Sem pasta"; em cada rota as subcategorias na ordem, depois "Sem subcategoria".
   Cada grupo com a mais nova primeiro. Pasta vazia nao entra. */
function arvoreDeAnotacoes(lista) {
  const porRota = new Map();
  for (const i of lista || []) {
    const { rota, sub } = pastaDaAnotacao(i), a = rota ? rota.id : "", b = sub ? sub.id : "";
    if (!porRota.has(a)) porRota.set(a, new Map());
    const m = porRota.get(a);
    if (!m.has(b)) m.set(b, []);
    m.get(b).push(i);
  }
  const monta = (rota, m) => {
    const subs = rota ? rota.subs.filter(s => m.has(s.id)).map(s => ({ sub: s, itens: m.get(s.id) })) : [];
    if (m.has("")) subs.push({ sub: null, itens: m.get("") });
    const grupos = subs.map(g => ({ sub: g.sub, itens: g.itens.slice().sort((x, y) => (y.criado || 0) - (x.criado || 0)) }));
    return { rota, n: grupos.reduce((s, g) => s + g.itens.length, 0), grupos };
  };
  const out = rotas().filter(r => porRota.has(r.id)).map(r => monta(r, porRota.get(r.id)));
  if (porRota.has("")) out.push(monta(null, porRota.get("")));
  return out;
}

/* Regras do Registro: quem fez, de onde e o que mudou, em portugues claro.
   So funcoes puras: sem tela e sem banco. Quem desenha escapa o texto (esc) antes de mostrar. */

const REG_MOBILE = /Android|iPhone|iPad|Mobile/i;
const REG_IGNORADAS = ["mudado", "marcas", "id", "criado"];
/* ao virar anotacao a limpeza de datas, sapo, bloco e plano acontece junto: a frase e uma so */
const REG_LIMPEZA_ANOTACAO = ["hoje", "dia", "quando", "prazo", "sapo", "bloco", "plano", "escala", "rota", "sub"];
const REG_LISTAS = { entrada: "Caixa de entrada", proximas: "Próximas ações", aguardando: "Aguardando", umdia: "Um dia, talvez", referencia: "Anotações", passo: "Passos de um plano", origem: "Guardados num plano", feito: "Concluídos", lixo: "Lixo" };
const REG_CRIOU = { entrada: "Criou na Caixa de entrada", proximas: "Criou em Próximas ações", aguardando: "Criou em Aguardando", umdia: "Criou em Um dia, talvez", passo: "Criou como passo de um plano", origem: "Criou guardado num plano", feito: "Criou já concluída", lixo: "Criou no Lixo" };
const REG_DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function rotuloDaOrigem({ origem, agente, via } = {}) {
  const ag = typeof agente === "string" ? agente : "";
  const celular = REG_MOBILE.test(ag);
  let r;
  if (origem === "app") r = "Celular · app";
  else if (origem === "site") r = celular ? "Celular · site" : "PC · site";
  else if (origem === "celular-captura") r = "Celular · Caixa de entrada (ícone ou Compartilhar)";
  else if (origem === "celular-aviso") r = "Celular · botão do aviso";
  else if (origem) r = "Outro programa";
  else if (ag.includes("Python-urllib")) r = "PC · Ditado";
  else if (ag.includes("Dalvik")) r = "Celular · app 1.6 (fora da tela)";
  else if (/^Mozilla\//.test(ag)) r = celular ? "Celular · versão antiga (app 1.6 ou site sem recarregar)" : "PC · site (versão antiga, sem recarregar)";
  else if (!agente) r = "Manutenção (direto no banco)";
  else r = "Outro programa";
  if (via === "aviso:feito") r += " · pelo aviso (Feito)";
  else if (via === "aviso:adiado") r += " · pelo aviso (Adiar)";
  return r;
}

function tipoDoRotulo(rotulo) {
  const r = String(rotulo || "");
  return r.startsWith("PC") ? "PC" : r.startsWith("Celular") ? "Celular" : "";
}

/* "PC 1", "PC 2"... so para o tipo que tem 2 ou mais aparelhos nas linhas; o mais antigo e o 1. */
function numerarAparelhos(linhas, primeiras) {
  const menor = new Map(), tipoDe = new Map();
  for (const l of linhas || []) {
    if (!l || !l.aparelho) continue;
    const tipo = tipoDoRotulo(rotuloDaOrigem(l));
    if (!tipo) continue;
    if (!tipoDe.has(l.aparelho)) tipoDe.set(l.aparelho, tipo);
    if (!menor.has(l.aparelho) || l.id < menor.get(l.aparelho)) menor.set(l.aparelho, l.id);
  }
  const chave = a => (primeiras && primeiras.has(a) ? primeiras.get(a) : menor.get(a));
  const saida = new Map();
  for (const tipo of ["PC", "Celular"]) {
    const aps = [...tipoDe].filter(([, t]) => t === tipo).map(([a]) => a);
    if (aps.length < 2) continue;
    aps.sort((a, b) => chave(a) - chave(b));
    aps.forEach((a, k) => saida.set(a, tipo + " " + (k + 1)));
  }
  return saida;
}

function rotuloDaLinha(linha, numeros) {
  const r = rotuloDaOrigem(linha || {});
  const n = numeros && linha && numeros.get(linha.aparelho);
  return n ? r.replace(/^(PC|Celular)/, n) : r;
}

/* "2026-12-06" -> "06/12"; com hora -> "06/12 09:30"; ano diferente do atual acrescenta "/AA". */
function dataDaFrase(iso, agoraMs = agora()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(iso || ""));
  if (!m) return String(iso || "");
  const ano = Number(m[1]) !== new Date(agoraMs).getFullYear() ? "/" + m[1].slice(2) : "";
  return `${m[3]}/${m[2]}${ano}${m[4] ? " " + m[4] + ":" + m[5] : ""}`;
}

const regVazio = v => v == null || v === "" || (Array.isArray(v) && !v.length);
/* Numa mudanca, null, undefined, "", [] e false sao o mesmo nada: de nada para nada nao e frase
   (o banco ve null -> [] como mudanca; ninguem ve isso na tela). */
const regNada = v => regVazio(v) || v === false;
const regChavesQueMudaram = c => Object.keys(c).filter(k => !REG_IGNORADAS.includes(k) && !(Array.isArray(c[k]) && regNada(c[k][0]) && regNada(c[k][1])));
const regCorta = (s, n) => String(s == null ? "" : s).slice(0, n);
/* rota ou subcategoria que nao existe mais: o id dela nao diz nada a ninguem */
const regRota = id => (id ? ((rotaPorId(id) || {}).nome || "uma rota apagada") : "Sem rota");
const regSub = (rota, id) => (id ? ((subDaRota(rota, id) || {}).nome || "uma subcategoria apagada") : "—");
const regOuTraco = v => (regVazio(v) ? "—" : String(v));
const regListaNome = l => REG_LISTAS[l] || String(l || "");
const regTemPasta = c => ("rota" in c) || ("sub" in c);

function regPasta(campos, atual) {
  if (regTemPasta(campos)) {
    const rota = "rota" in campos ? campos.rota[1] : atual && atual.rota;
    const sub = "sub" in campos ? campos.sub[1] : atual && atual.sub;
    return nomeDaPasta(rota, sub);
  }
  if (atual) { const p = pastaDaAnotacao(atual); return nomeDaPasta(p.rota && p.rota.id, p.sub && p.sub.id); }
  return null;
}

/* O campo `ia` (agente de IA): uma frase por mudanca de fase, ver agente-ia.js. */
function regFrasesIA(a, b) {
  if (!b) return ["Deixou de ser tarefa de agente de IA"];
  const nome = b.agente || "de IA";
  if (!a) return b.estado === "com" ? ["Marcou para um agente de IA", "Mandou para o agente " + nome] : ["Marcou para um agente de IA"];
  if (b.aprovadoEm && b.aprovadoEm !== a.aprovadoEm) return ["Aprovou o trabalho do agente"];
  const nA = Array.isArray(a.ajustes) ? a.ajustes.length : 0, nB = Array.isArray(b.ajustes) ? b.ajustes.length : 0;
  if (nB > nA) return ["Pediu ajustes ao agente"];
  if (a.estado !== b.estado) {
    if (b.estado === "com") return ["Mandou para o agente " + nome];
    if (b.estado === "revisar") return ["O agente terminou: para revisar"];
    return ["Mudou o agente de IA"];
  }
  if ((a.agente || "") !== (b.agente || "")) return ["Mudou o agente de IA"];
  if ((a.pedido || "") !== (b.pedido || "") || (a.link || "") !== (b.link || "")) return ["Mudou o pedido ao agente"];
  return [];
}
/* Os nomes dos lugares vivos de um lado da frase; local apagado nao conta, e sem nenhum vale "Qualquer lugar". */
const regLugares = (contexto, contextos) => lugaresDe({ contexto: contexto || "", contextos }).map(nomeCtx).filter(Boolean).join(" · ") || "Qualquer lugar";
function regFrasesItem(l, atual, agoraMs) {
  const c = l.campos || {}, out = [];
  if (l.acao === "criou") {
    const lista = c.lista && c.lista[1];
    if (lista === "referencia") out.push("Criou como anotação em " + (regPasta(c, atual) || "Sem pasta"));
    else out.push(REG_CRIOU[lista] || "Criou");
    return out;
  }
  if (l.acao === "apagou") return ["Apagou de vez"];
  const chaves = regChavesQueMudaram(c);
  let virouAnotacao = false, outros = false;
  const par = k => c[k] || [null, null];
  for (const k of chaves) {
    const [a, b] = par(k);
    if (k === "lista") {
      if (b === "referencia") { virouAnotacao = true; const p = regPasta(c, atual); out.push(p ? "Virou anotação em " + p : "Virou anotação"); }
      else if (a === "referencia" && b === "proximas") out.push("Virou tarefa em Próximas ações");
      else if (b === "lixo") out.push("Foi para o lixo");  // antes do "passo": apagar um plano manda os passos ao lixo
      else if (a === "lixo") out.push("Saiu do lixo para " + regListaNome(b));
      else if (c.ia && (a === "proximas" || a === "aguardando") && (b === "proximas" || b === "aguardando")) continue;  // a frase do agente ja diz
      else if (b === "feito") out.push("Foi para Concluídos");
      else if (a === "passo") out.push("Virou tarefa");
      else out.push("Foi para " + regListaNome(b));
    } else if (k === "titulo") out.push(`Mudou o título: ${regCorta(a, 60)} → ${regCorta(b, 60)}`);
    else if (k === "nota") out.push("Mudou os detalhes");
    else if (k === "feitoEm") {
      const lista = c.lista && c.lista[1], antes = c.lista && c.lista[0];
      if (a == null && b != null) { if (lista !== "feito" && !(c.ia && c.ia[1] && c.ia[1].aprovadoEm)) out.push("Concluiu"); }
      else if (a != null && b == null) { if (antes !== "feito") out.push("Reabriu"); }
      else outros = true;
    } else if (REG_LIMPEZA_ANOTACAO.includes(k) && c.lista && c.lista[1] === "referencia") continue;
    else if (k === "hoje") out.push(regVazio(a) && !regVazio(b) ? "Pôs em Hoje" : !regVazio(a) && regVazio(b) ? "Tirou de Hoje" : "Mudou o dia de Hoje");
    else if (k === "dia" || k === "quando" || k === "prazo") {
      const [nome, tira, muda] = k === "dia" ? ["Marcou o dia", "Tirou o dia marcado", "Mudou o dia marcado"]
        : k === "quando" ? ["Pôs lembrete", "Tirou o lembrete", "Mudou o lembrete"] : ["Pôs prazo", "Tirou o prazo", "Mudou o prazo"];
      if (regVazio(a) && !regVazio(b)) out.push(k === "dia" ? `${nome} ${dataDaFrase(b, agoraMs)}` : `${nome}: ${dataDaFrase(b, agoraMs)}`);
      else if (!regVazio(a) && regVazio(b)) out.push(tira);
      else out.push(`${muda}: ${dataDaFrase(a, agoraMs)} → ${dataDaFrase(b, agoraMs)}`);
    } else if (k === "rota") out.push(`Mudou a rota: ${regRota(a)} → ${regRota(b)}`);
    else if (k === "sub") {
      /* a subcategoria velha se le na rota velha. Mudou de rota e ficou sem subcategoria: "Mudou a rota" ja diz tudo */
      if (chaves.includes("rota") && regVazio(b)) continue;
      const r = c.rota ? c.rota[1] || "" : (atual && atual.rota) || "";
      out.push(`Mudou a subcategoria: ${regSub(c.rota ? c.rota[0] : r, a)} → ${regSub(r, b)}`);
    }
    else if (k === "milhas") out.push(`Mudou as milhas: ${regOuTraco(a)} → ${regOuTraco(b)}`);
    else if (k === "fotos") {
      const A = Array.isArray(a) ? a : [], B = Array.isArray(b) ? b : [];
      const pos = B.filter(x => !A.includes(x)).length, tir = A.filter(x => !B.includes(x)).length;
      const f = n => (n === 1 ? "1 foto" : n + " fotos");
      if (pos && !tir) out.push("Pôs " + f(pos)); else if (tir && !pos) out.push("Tirou " + f(tir)); else out.push("Trocou as fotos");
    } else if (k === "plano") {
      const dest = id => ((PV.planos.get(id) || {}).destino) || "um plano";
      if (!a && b) out.push("Ligou ao plano " + dest(b)); else if (a && !b) out.push("Desligou do plano"); else out.push("Mudou de plano: " + dest(b));
    } else if (k === "escala") out.push("Mudou a escala");
    else if (k === "subtarefas") out.push(...regFrasesDosPassos(a, b));
    else if (k === "alarme") out.push("Mudou o tipo de aviso");
    else if (k === "urgente") out.push("Mudou a urgência");
    else if (k === "importante") out.push("Mudou a importância");
    else if (k === "bloco") out.push(!a && b ? "Pôs num bloco de hoje" : a && !b ? "Tirou do bloco" : "Mudou de bloco");
    else if (k === "sapo") out.push(b ? "Virou o sapo do dia" : "Deixou de ser o sapo");
    else if (k === "contexto") { if (chaves.includes("contextos")) continue; out.push(`Mudou onde: ${regLugares(a)} → ${regLugares(b)}`); }
    else if (k === "contextos") {
      /* cada lado vale pela regra do lugaresDe; sem `contexto` na linha, ele nao mudou: o de depois vale para os dois lados */
      const depois = c.contexto ? c.contexto[1] : (Array.isArray(b) && b[0]) || "", antes = c.contexto ? c.contexto[0] : depois;
      out.push(`Mudou onde: ${regLugares(antes, a)} → ${regLugares(depois, b)}`);
    }
    else if (k === "minutos") out.push(`Mudou o tempo estimado: ${regOuTraco(a)} → ${regOuTraco(b)} min`);
    else if (k === "ia") out.push(...regFrasesIA(a, b));
    else if (k === "quem" && c.ia) continue;
    else if (k === "quem") out.push(`Mudou de quem espera: ${regOuTraco(a)} → ${regOuTraco(b)}`);
    else if (k === "agenda") out.push("Pôs na Google Agenda");
    else if (k === "ordem") out.push("Mudou de posição");
    else outros = true;
  }
  if (outros) out.push("Mudou outros detalhes");
  return out;
}

/* Os passos de uma tarefa: o que mudou de texto, de detalhes e de ordem tem frase propria; o resto (passo novo,
   tirado, feito, foto) fica em "Mudou os passos". */
function regFrasesDosPassos(a, b) {
  const A = (Array.isArray(a) ? a : []).filter(s => s && typeof s === "object"), B = (Array.isArray(b) ? b : []).filter(s => s && typeof s === "object");
  const antes = new Map(A.map(s => [s.id, s])), out = [];
  let resto = A.length !== B.length;
  for (const s of B) {
    const x = antes.get(s.id);
    if (!x || s.id == null) { resto = true; continue; }
    if (String(x.texto) !== String(s.texto)) out.push(`Mudou o passo: ${regCorta(x.texto, 60)} → ${regCorta(s.texto, 60)}`);
    const notaA = String(x.nota || "").trim(), notaB = String(s.nota || "").trim();
    if (notaA !== notaB) { if (notaB) out.push(`Pôs detalhes no passo ${regCorta(s.texto, 60)}`); else resto = true; }
    if ((x.feito == null) !== (s.feito == null) || JSON.stringify(x.fotos || []) !== JSON.stringify(s.fotos || [])) resto = true;
  }
  if (A.some(s => !B.some(x => x.id === s.id))) resto = true;
  const idsB = B.map(s => s.id), comunsA = A.map(s => s.id).filter(id => idsB.includes(id)), comunsB = idsB.filter(id => comunsA.includes(id));
  if (comunsA.some((id, k) => id !== comunsB[k])) out.push("Mudou a ordem dos passos");
  if (resto || !out.length) out.push("Mudou os passos");
  return out;
}

function regFrasesPlano(l, agoraMs) {
  const c = l.campos || {}, out = [];
  const dest = (c.destino && (c.destino[1] != null ? c.destino[1] : c.destino[0])) || l.titulo || "";
  if (l.acao === "criou") return [(c.estado && c.estado[1]) === "rascunho" ? "Começou o rascunho " + dest : "Criou o plano " + dest];
  if (l.acao === "apagou") return ["Apagou o plano"];
  let outros = false;
  for (const k of regChavesQueMudaram(c)) {
    const [a, b] = c[k];
    if (k === "estado") {
      if (a === "rascunho" && b === "em_voo") out.push("Decolou");
      else if (b === "pousou") out.push("Pousou");
      else if (a === "pousou" && b === "em_voo") out.push("Voltou para o ar");
      else outros = true;
    } else if (k === "destino") out.push(`Mudou o destino: ${regCorta(a, 60)} → ${regCorta(b, 60)}`);
    else if (k === "data") out.push(`Mudou a estimativa: ${a ? dataDaFrase(a, agoraMs) : "—"} → ${b ? dataDaFrase(b, agoraMs) : "—"}`);
    else if (k === "rota") out.push(`Mudou a rota: ${regRota(a)} → ${regRota(b)}`);
    else if (k === "escalas") out.push("Mudou as escalas");
    else if (k === "tempestades") out.push("Mudou as tempestades");
    else if (k === "diario") out.push("Escreveu no diário");
    else if (k === "chega") out.push("Mudou onde o plano chega");
    else if (k === "porque") out.push("Mudou o porquê");
    else if (k === "final") out.push(b ? "Virou destino final" : "Deixou de ser destino final");
    else outros = true;
  }
  if (outros) out.push("Mudou outros detalhes");
  return out;
}

function regFrasesRota(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  if (l.acao === "criou") return ["Criou a rota " + ((b && b.nome) || "")];
  if (l.acao === "apagou") return ["Apagou a rota " + ((a && a.nome) || "")];
  const A = a || {}, B = b || {}, nome = B.nome || A.nome || "", out = [];
  const subsA = Array.isArray(A.subs) ? A.subs : [], subsB = Array.isArray(B.subs) ? B.subs : [];
  if (A.nome !== B.nome) out.push(`Mudou a rota: ${A.nome || ""} → ${B.nome || ""}`);
  for (const s of subsB) {
    const antes = subsA.find(x => x.id === s.id);
    if (!antes) out.push(`Mudou a rota ${nome}: nova subcategoria ${s.nome}`);
    else if (antes.nome !== s.nome) out.push(`Mudou a rota ${nome}: subcategoria ${antes.nome} → ${s.nome}`);
  }
  for (const s of subsA) if (!subsB.some(x => x.id === s.id)) out.push(`Mudou a rota ${nome}: tirou a subcategoria ${s.nome}`);
  if (A.peso !== B.peso) out.push("Mudou o peso da rota " + nome);
  return out.length ? out : ["Mudou a rota " + nome];
}

/* Um local: o cfg["local.<id>"] guarda { nome, ordem }. Renomear e mover mostram o nome de antes e o de depois. */
function regFrasesLocal(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  if (l.acao === "criou") {
    const fabrica = LOCAIS_DE_FABRICA.find(x => "local." + x.id === l.alvo);  // o primeiro nome novo de um de fabrica
    if (fabrica) return [`Mudou o local: ${fabrica.nome} → ${(b && b.nome) || ""}`];
    return ["Criou o local " + ((b && b.nome) || "")];
  }
  if (l.acao === "apagou") return ["Apagou o local " + ((a && a.nome) || "")];
  const A = a || {}, B = b || {};
  if (A.nome !== B.nome) return [`Mudou o local: ${A.nome || ""} → ${B.nome || ""}`];
  return ["Mudou o local " + (B.nome || A.nome || "")];
}

/* Uma rotina com periodo: o cfg["rotina.<id>"] guarda { nome, de, ate, dias }. Mudar qualquer coisa diz o nome de agora. */
function regFrasesRotina(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  const nome = x => (x && typeof x === "object" && typeof x.nome === "string" ? x.nome : "");
  if (l.acao === "criou") return ["Criou a rotina " + nome(b)];
  if (l.acao === "apagou") return ["Apagou a rotina " + nome(a)];
  return ["Mudou a rotina " + (nome(b) || nome(a))];
}

/* Uma repeticao: o cfg["serie.<id>"] guarda { regra, modelo, ate, ... }. Ganhar um `ate` e encerrar. */
function regFrasesSerie(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  const nome = x => (x && typeof x === "object" && x.modelo && typeof x.modelo.titulo === "string" && x.modelo.titulo ? ` “${x.modelo.titulo}”` : "");
  if (l.acao === "criou") return ["Criou a repetição" + nome(b)];
  if (l.acao === "apagou") return ["Apagou a repetição" + nome(a)];
  const A = a && typeof a === "object" ? a : {}, B = b && typeof b === "object" ? b : {};
  if (B.ate && B.ate !== A.ate) return ["Encerrou a repetição" + (nome(B) || nome(A))];
  return ["Mudou a repetição" + (nome(B) || nome(A))];
}
/* O avanco da geracao das repeticoes (cfg["gerada.<id>"]) anda sozinho todo dia: nao aparece no Registro. */
const linhaDoRegistroEscondida = l => !!l && l.tabela === "config" && String(l.alvo || "").startsWith("gerada.");

function regFrasesConfig(l) {
  const k = String(l.alvo || ""), [, depois] = (l.campos || {})[k] || [null, null];
  if (k.startsWith("rota.")) return regFrasesRota(l);
  if (k.startsWith("local.")) return regFrasesLocal(l);
  if (k.startsWith("rotina.")) return regFrasesRotina(l);
  if (k.startsWith("serie.")) return regFrasesSerie(l);
  if (k.startsWith("grade.")) { const d = REG_DIAS[Number(k.slice(6))]; return [d && /^\d$/.test(k.slice(6)) ? "Mudou a grade de " + d : "Mudou a grade"]; }
  if (k === "revisao") return ["Fez a revisão semanal"];
  if (k === "agendaLigada") return [depois === true ? "Ligou a Agenda" : "Desligou a Agenda"];
  if (k === "registro.lugar") return [depois === false ? "Desligou o lugar no registro" : "Ligou o lugar no registro"];
  return ["Mudou uma configuração"];
}

/* As frases de uma linha do log, em texto simples (a tela escapa). */
function frasesDaLinha(linha, { atual, agoraMs } = {}) {
  const l = linha || {};
  if (l.tabela === "planos") return regFrasesPlano(l, agoraMs);
  if (l.tabela === "tipos_aviso") {
    if (l.acao === "criou") return ["Criou o tipo de aviso " + (((l.campos || {}).nome || [])[1] || l.titulo || "")];
    return [l.acao === "apagou" ? "Apagou o tipo de aviso" : "Mudou o tipo de aviso"];
  }
  if (l.tabela === "config") return regFrasesConfig(l);
  return regFrasesItem(l, atual, agoraMs);
}

const regMinuto = em => Math.floor(new Date(em).getTime() / 60000);
const regSoOrdem = l => l && l.tabela === "itens" && l.acao === "mudou" && l.campos && regChavesQueMudaram(l.campos).join() === "ordem";

/* Linhas seguidas que so mudaram a ordem, do mesmo aparelho e do mesmo minuto, viram um grupo. */
function agruparOrdem(linhas) {
  const saida = [];
  let corrente = null;
  const mesmo = (a, b) => a.origem === b.origem && a.aparelho === b.aparelho && a.agente === b.agente && regMinuto(a.em) === regMinuto(b.em);
  const fechar = () => { if (corrente) saida.push(corrente.length === 1 ? corrente[0] : { grupo: true, n: corrente.length, linhas: corrente }); corrente = null; };
  for (const l of linhas || []) {
    if (regSoOrdem(l)) {
      if (corrente && mesmo(corrente[0], l)) corrente.push(l);
      else { fechar(); corrente = [l]; }
    } else { fechar(); saida.push(l); }
  }
  fechar();
  return saida;
}

const fraseDoGrupo = g => `Mudou a ordem de ${g.n} tarefas`;

function diaDoRegistro(em, agoraMs) {
  const d = new Date(em), hoje = new Date(agoraMs);
  const dia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((dia(hoje) - dia(d)) / 86400000);
  if (dif === 0) return "Hoje";
  if (dif === 1) return "Ontem";
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`;
}

function horaCurta(em) {
  const d = new Date(em);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

function textoDoLugar(lugar) {
  const ok = v => typeof v === "number" && Number.isFinite(v);
  if (!lugar || !ok(lugar.lat) || !ok(lugar.lon) || !ok(lugar.precisao)) return null;
  return { url: `https://www.google.com/maps?q=${lugar.lat},${lugar.lon}`, texto: lugar.precisao > 1000 ? "lugar aproximado" : "ver no mapa" };
}

/* A mudanca foi feita sem internet quando o banco so a recebeu mais de 5 minutos depois. */
function semInternet(linha) {
  const l = linha || {};
  if (typeof l.feito_em !== "number") return "";
  if (new Date(l.em).getTime() - l.feito_em <= 5 * 60000) return "";
  return "feita sem internet às " + horaCurta(l.feito_em);
}

"use strict";
/* Tarefas para um agente de IA, acompanhadas na mao. O item ganha o campo
   ia = { estado: "mandar" | "com" | "revisar", agente, link, pedido, ajustes: [{ em, texto }], desde: ms, aprovadoEm?: ms }.
   Nao ha lista nova: "mandar" e "revisar" ficam em `proximas`; "com" fica em `aguardando`, com `quem` = o agente.
   Concluir (o check comum) tira a tarefa da aba Com IA: a aba so lista o que nao tem `feitoEm`.
   As regras abaixo mexem no item recebido (como o resto do app) e quem chama le o item de novo (acharItem) antes. */

const IA_ESTADOS = ["mandar", "com", "revisar"];
const IA_LISTA = { mandar: "proximas", com: "aguardando", revisar: "proximas" };
const IA_ROTULO = { mandar: "Para mandar", com: "Com o agente", revisar: "Para revisar" };

const iaDe = it => (it && it.ia && typeof it.ia === "object" && IA_ESTADOS.includes(it.ia.estado) ? it.ia : null);
/* So as tarefas abertas e de lista comum: concluida, no lixo ou guardada num plano sai da aba. */
const iaAberta = it => !!iaDe(it) && !it.feitoEm && (it.lista === "proximas" || it.lista === "aguardando");
const iaLinkSeguro = u => (typeof u === "string" && /^https?:\/\/\S+$/i.test(u.trim()) ? u.trim() : "");

/* O pedido que ja vem escrito: o titulo e, abaixo, a nota. */
const iaPedidoPadrao = it => String((it && it.titulo) || "").trim() + (it && it.nota && String(it.nota).trim() ? "\n\n" + String(it.nota).trim() : "");

function iaIrPara(it, estado, agoraMs) {
  const ia = Object.assign({}, it.ia, { estado, desde: agoraMs });
  delete ia.aprovadoEm;
  it.ia = ia;
  it.lista = IA_LISTA[estado];
  if (estado === "com") it.quem = ia.agente || it.quem || "";
  else if (it.quem && it.quem === ia.agente) it.quem = "";  // o agente nao e mais quem a gente espera
  return it;
}
/* Marca a tarefa para um agente. `mandado`: ja foi mandada (vai direto para Com o agente). */
function iaMarcar(it, { agente = "", pedido = "", link = "", mandado = false } = {}, agoraMs = agora()) {
  it.ia = { estado: "mandar", agente: String(agente).trim(), link: String(link).trim(), pedido: String(pedido).trim() || iaPedidoPadrao(it), ajustes: [], desde: agoraMs };
  return iaIrPara(it, mandado && it.ia.agente ? "com" : "mandar", agoraMs);
}
function iaMandei(it, agente, link, agoraMs = agora()) {
  const ia = iaDe(it); if (!ia || ia.estado !== "mandar") return false;
  const nome = String(agente == null ? ia.agente : agente).trim(); if (!nome) return false;
  it.ia = Object.assign({}, ia, { agente: nome, link: String(link == null ? ia.link || "" : link).trim() });
  iaIrPara(it, "com", agoraMs);
  return true;
}
function iaPronto(it, agoraMs = agora()) {
  const ia = iaDe(it); if (!ia || ia.estado !== "com") return false;
  iaIrPara(it, "revisar", agoraMs);
  return true;
}
function iaAprovar(it, agoraMs = agora()) {
  const ia = iaDe(it); if (!ia || ia.estado !== "revisar") return false;
  it.ia = Object.assign({}, ia, { aprovadoEm: agoraMs });
  it.feitoEm = agoraMs;
  return true;
}
/* Texto vazio nao grava. Os ajustes se acumulam, do mais velho ao mais novo, sobre o que o item tem agora.
   Se outro aparelho ja pediu um ajuste (a tarefa ja voltou para Com o agente), o novo entra depois dele: nenhum se perde. */
function iaPedirAjustes(it, texto, agoraMs = agora()) {
  const ia = iaDe(it), t = String(texto == null ? "" : texto).trim();
  if (!ia || it.feitoEm || (ia.estado !== "revisar" && ia.estado !== "com") || !t) return false;
  it.ia = Object.assign({}, ia, { ajustes: (Array.isArray(ia.ajustes) ? ia.ajustes : []).concat([{ em: agoraMs, texto: t }]) });
  iaIrPara(it, "com", agoraMs);
  return true;
}
/* "Nao e mais com IA": tira o campo e a tarefa volta a ser proxima acao, mesmo vinda de Aguardando. */
function iaTirar(it) {
  const ia = iaDe(it);
  if (it.quem && ia && it.quem === ia.agente) it.quem = "";
  it.ia = null;
  if (it.lista === "aguardando") it.lista = "proximas";
  return it;
}
const iaUltimoAjuste = it => { const a = (iaDe(it) || {}).ajustes; return Array.isArray(a) && a.length ? a[a.length - 1].texto : ""; };
function iaDiasCom(it, agoraMs = agora()) {
  const n = Math.max(0, Math.floor((agoraMs - ((iaDe(it) || {}).desde || agoraMs)) / 864e5));
  return n === 0 ? "desde hoje" : n === 1 ? "há 1 dia" : `há ${n} dias`;
}
/* As tres filas da aba Com IA. */
function iaGrupos(agoraMs = agora()) {
  const todas = [...PV.itens.values()].filter(iaAberta);
  const por = e => todas.filter(i => i.ia.estado === e);
  return { mandar: ordenarPorPontos(por("mandar"), agoraMs), com: por("com").sort((a, b) => (a.ia.desde || 0) - (b.ia.desde || 0)), revisar: ordenarPorPontos(por("revisar"), agoraMs) };
}
/* Os agentes ja usados, do mais recente ao mais antigo, para os atalhos. */
function iaAgentesUsados(limite = 6) {
  const vistos = new Map();
  for (const i of [...PV.itens.values(), ...PV.arquivo]) { const a = i.ia && typeof i.ia.agente === "string" ? i.ia.agente.trim() : ""; if (a) vistos.set(a, Math.max(vistos.get(a) || 0, i.mudado || 0)); }
  return [...vistos].sort((x, y) => y[1] - x[1]).slice(0, limite).map(x => x[0]);
}
/* Etiqueta da ficha, em qualquer lista, enquanto a tarefa esta aberta. */
function iaEtiqueta(i) {
  const ia = iaDe(i); if (!ia || i.feitoEm) return "";
  const txt = ia.estado === "mandar" ? "IA · mandar" : ia.estado === "revisar" ? "IA · revisar" : "IA · com " + (ia.agente || "o agente");
  return `<span class="etq ceu">${esc(txt)}</span>`;
}

/* A aba Com IA (iaBotoes, iaCartao, telaComIA) mora no telas-acoes.js. */

/* ---------- a seção da Ficha ---------- */
function iaSecaoDaFicha(it) {
  if (it.lista !== "proximas" && it.lista !== "aguardando") return "";
  const ia = iaDe(it);
  if (!ia) return `<details class="ia-ficha"><summary>Agente de IA ${ajuda("ia")}</summary><p class="sub">Uma tarefa que um agente de IA pode fazer: você manda o pedido e acompanha aqui.</p>
    <button type="button" class="bt ceu" data-acao="ia-marcar" data-id="${esc(it.id)}">Marcar para um agente de IA</button></details>`;
  const link = iaLinkSeguro(ia.link), ajustes = (Array.isArray(ia.ajustes) ? ia.ajustes : []);
  return `<details class="ia-ficha"><summary>Agente de IA ${ajuda("ia")}</summary>
    <p class="sub">Estado: <b>${IA_ROTULO[ia.estado]}</b>${ia.estado === "com" ? " · " + esc(iaDiasCom(it)) : ""}</p>
    <label class="campo"><span class="rotulo">Agente</span><input type="text" id="e-ia-agente" value="${esc(ia.agente || "")}"></label>
    <label class="campo"><span class="rotulo">Link da conversa</span><input type="text" id="e-ia-link" inputmode="url" value="${esc(ia.link || "")}"></label>
    ${link ? `<p class="sub"><a href="${esc(link)}" target="_blank" rel="noopener">Abrir conversa</a></p>` : ia.link ? '<p class="sub">Este link não é http nem https; fica só como texto.</p>' : ""}
    <label class="campo"><span class="rotulo">O pedido</span><textarea id="e-ia-pedido" rows="4">${esc(ia.pedido || "")}</textarea></label>
    ${ajustes.length ? `<div class="campo"><span class="rotulo">Ajustes já pedidos</span><ol>${ajustes.map(a => `<li>${esc(a.texto)}</li>`).join("")}</ol></div>` : ""}
    <button type="button" class="bt" data-acao="ia-tirar" data-id="${esc(it.id)}">Não é mais com IA</button></details>`;
}
/* O que ele editou na seção, so o que mudou desde que a Ficha abriu, sobre o `ia` que o item tem agora. */
function iaGravarDaFicha(it, aoAbrir) {
  if (!aoAbrir || !iaDe(it) || !document.querySelector("#folha #e-ia-agente")) return;
  const novo = { agente: valor("#e-ia-agente").trim(), link: valor("#e-ia-link").trim(), pedido: valor("#e-ia-pedido").trim() };
  const mudou = Object.keys(novo).filter(k => novo[k] !== aoAbrir[k]);
  if (!mudou.length) return;
  const ia = Object.assign({}, it.ia);
  for (const k of mudou) ia[k] = novo[k];
  if (!ia.pedido) ia.pedido = iaPedidoPadrao(it);
  it.ia = ia;
  if (mudou.includes("agente") && ia.estado === "com") it.quem = ia.agente;
}

/* ---------- copiar ---------- */
/* Sem permissao de copiar (ou sem o recurso), o texto aparece selecionado numa folha. Nunca quebra. */
function iaMostrarParaCopiar(texto) {
  abrirFolha({ desenhar: () => cabecalho("Copiar", "iacopiar") + `<p class="sub">Não consegui copiar sozinho. O texto está selecionado: copie daqui.</p><textarea id="ia-copia" rows="8" readonly>${esc(texto)}</textarea>
    <div class="rodape"><button class="bt forte" data-acao="fechar-folha">Fechar</button></div>` });
  botoesMudaram();
  try { const t = document.getElementById("ia-copia"); if (t) { t.focus({ preventScroll: true }); t.select(); } } catch (e) { /* sem selecao: o texto continua na folha */ }
}
function iaCopiar(texto) {
  const falhou = () => iaMostrarParaCopiar(texto), deu = () => brinde("Copiado.");
  try {
    const p = typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText(texto);
    if (!p) { falhou(); return Promise.resolve(false); }
    return Promise.resolve(p).then(() => { deu(); return true; }, () => { falhou(); return false; });
  } catch (e) { falhou(); return Promise.resolve(false); }
}

/* ---------- as ações ---------- */
function iaVivo(d, estado, tambem) {  // o item de agora, e so se ainda estiver onde o botao dizia
  const it = acharItem(d.id), ia = iaDe(it);
  if (!it || !ia || !iaAberta(it) || (ia.estado !== estado && ia.estado !== tambem)) { brinde("Esta tarefa mudou em outro aparelho."); desenhar(); return null; }
  return it;
}
function iaFolhaDePergunta(d, tipo) {
  const it = iaVivo(d, tipo === "mandei" ? "mandar" : "revisar"); if (!it) return;
  botoesMudaram();
  abrirFolha({
    IA: { id: it.id, tipo },
    desenhar() {
      const v = acharItem(it.id), ia = iaDe(v) || {};
      return tipo === "mandei"
        ? cabecalho("Mandei", "iamandei") + `<p class="sub">${esc(it.titulo)}</p>${ia.agente ? "" : '<label class="campo"><span class="rotulo">Agente</span><input type="text" id="ia-agente" data-foco placeholder="Claude, ChatGPT…"></label>'}
          <label class="campo"><span class="rotulo">Link da conversa (opcional)</span><input type="text" id="ia-link" inputmode="url" value="${esc(ia.link || "")}"></label>
          <div class="rodape"><button class="bt forte" data-acao="ia-mandei-ok">Confirmar</button></div>`
        : cabecalho("Pedir ajustes", "iaajustes") + `<p class="sub">${esc(it.titulo)}</p><label class="campo"><span class="rotulo">O que mudar?</span><textarea id="ia-texto" rows="5" data-foco></textarea></label>
          <div class="rodape"><button class="bt forte" data-acao="ia-ajustes-ok">Confirmar</button></div>`;
    },
  });
}
const ACOES_IA = {
  "ia-copiar"(d) {
    const it = acharItem(d.id), ia = iaDe(it); if (!ia) return;
    const texto = d.o === "ajustes" ? iaUltimoAjuste(it) : ia.pedido || iaPedidoPadrao(it);
    return iaCopiar(texto);
  },
  "ia-mandei"(d) { if (toqueRepetido()) return; iaFolhaDePergunta(d, "mandei"); },
  "ia-mandei-ok"() {
    const f = folhaAtual && folhaAtual.IA; if (!f || toqueRepetido()) return;
    const it = iaVivo({ id: f.id }, "mandar"); if (!it) return fecharFolha();
    const agente = temCampo("#ia-agente") ? valor("#ia-agente") : it.ia.agente;
    if (!String(agente).trim()) return brinde("Diga qual agente recebeu o pedido.");
    iaMandei(it, agente, valor("#ia-link"), agora()); Banco.item(it); botoesMudaram(); fecharFolha(); brinde("Agora ele está com o agente.");
  },
  "ia-pronto"(d) {
    if (toqueRepetido()) return;
    const it = iaVivo(d, "com"); if (!it) return;
    iaPronto(it, agora()); Banco.item(it); botoesMudaram(); desenhar(); brinde("Para revisar.");
  },
  /* Aprovar conclui como o Concluir (passos.js): a mae conclui antes os passos abertos, com a mesma hora, e o ultimo passo
     aberto conclui a mae (mae feita <=> todos os passos feitos). O Desfazer reabre os passos antes dela, e a mae do passo
     volta com ele. */
  "ia-aprovar"(d) {
    if (toqueRepetido()) return;
    const it = iaVivo(d, "revisar"); if (!it) return;
    const ms = agora(), mae = maeDe(it), maeId = mae ? mae.id : null;
    iaAprovar(it, ms);
    const passos = concluirComPassos(it, ms);
    acertarMae(maeId, ms);
    botoesMudaram(); desenhar();
    brinde("Aprovado. Tarefa concluída.", () => {
      for (const p of passos) { const y = acharItem(p); if (y && y.feitoEm) { y.feitoEm = null; Banco.item(y); } }
      const x = acharItem(d.id); if (x && x.ia) { x.feitoEm = null; x.ia = Object.assign({}, x.ia); delete x.ia.aprovadoEm; Banco.item(x); }
      acertarMae(maeId);
    });
  },
  "ia-ajustes"(d) { if (toqueRepetido()) return; iaFolhaDePergunta(d, "ajustes"); },
  "ia-ajustes-ok"() {
    const f = folhaAtual && folhaAtual.IA; if (!f || toqueRepetido()) return;
    const texto = valor("#ia-texto").trim();
    if (!texto) return brinde("Escreva o que mudar.");
    const it = iaVivo({ id: f.id }, "revisar", "com"); if (!it) return fecharFolha();
    iaPedirAjustes(it, texto, agora()); Banco.item(it); botoesMudaram(); fecharFolha(); brinde("Ajuste pedido. Use Copiar ajustes para mandar ao agente.");
  },
  /* na Ficha: primeiro salva o que ele escreveu, como as outras acoes da Ficha. salvarItem ja fecha a ficha: fechar de
     novo fecharia a folha de baixo (o dia da Semana, a torre). Aqui so a tela e a folha de baixo sao refeitas. */
  async "ia-marcar"(d) {
    if (toqueRepetido()) return;
    botoesMudaram();
    if (!(await salvarItem(d.id))) return;
    const it = acharItem(d.id); if (!it || iaDe(it)) { brinde("Esta tarefa mudou em outro aparelho."); return; }
    iaMarcar(it, {}, agora()); Banco.item(it); botoesMudaram(); iaRefazerDepoisDaFicha(); brinde("Marcada para um agente de IA.");
  },
  async "ia-tirar"(d) {
    if (toqueRepetido()) return;
    botoesMudaram();
    if (!(await salvarItem(d.id))) return;
    const it = acharItem(d.id); if (!it || !iaDe(it)) { brinde("Esta tarefa mudou em outro aparelho."); return; }
    iaTirar(it); Banco.item(it); botoesMudaram(); iaRefazerDepoisDaFicha(); brinde("Voltou a ser uma próxima ação.");
  },
};
function iaRefazerDepoisDaFicha() {
  desenhar();
  if (folhaAtual && folhaAtual.viva) redesenharFolha("#nenhum");
}

// celebracao.js: regras puras das celebracoes: nivel, sequencia de dias, milhas do dia. Sem DOM e sem PV: tudo vem por argumento.
const NIVEIS = { passo: 1, tarefa: 2, dia: 3, escala: 3, plano: 5, processo: 4, entrada: 3 };

const celDiaDe = ms => { const d = new Date(ms), z = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
const celDiasEntre = (a, b) => { const f = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 864e5); };
const celMilhas = (i, maes) => (typeof milhasVoadas === "function" ? milhasVoadas(i, maes) : 50);
const celFeitaHoje = (i, hojeISO) => !!i.feitoEm && celDiaDe(i.feitoEm) === hojeISO;
/* Aberta e de hoje pela regra do app (ehDeHojeEm, dados.js): estrela, dia, prazo que chegou, lembrete adiado. */
const celDeHoje = (i, hojeISO) => !i.feitoEm && ehDeHojeEm(i, hojeISO);

/* A sequencia de dias seguidos com algo feito: dia seguinte soma, o mesmo dia fica, buraco volta a 1. */
function atualizarSequencia(cfg, hojeISO) {
  const s = cfg && cfg.sequencia;
  if (!s || !s.dia) return { dia: hojeISO, dias: 1 };
  const d = celDiasEntre(s.dia, hojeISO);
  if (d === 0) return { dia: s.dia, dias: s.dias };
  return { dia: hojeISO, dias: d === 1 ? (s.dias || 0) + 1 : 1 };
}
/* As maes saem de `itens` mesmo: os passos concluidos ficam la ate a mae ser arquivada com eles. */
const milhasDoDia = (itens, hojeISO) => {
  const todos = [...itens], maes = typeof idsDeMaes === "function" ? idsDeMaes(todos) : undefined;
  return todos.filter(i => celFeitaHoje(i, hojeISO)).reduce((t, i) => t + celMilhas(i, maes), 0);
};
const ultimaDoDia = (itens, hojeISO) => {
  const todos = [...itens];
  return todos.some(i => celFeitaHoje(i, hojeISO)) && !todos.some(i => celDeHoje(i, hojeISO));
};

"use strict";
/* processos.js: as regras dos processos. So contas sobre os dados (PV.processos e PV.itens), sem tela e sem banco.

   Um processo e o que eu acompanho e nao dirijo: uma reclamacao na transportadora, uma abertura de conta, uma guia do
   convenio. dados = { id, titulo, com, estado: "andamento"|"esperando"|"resolvido"|"arquivado", rota, sub,
   prazoResposta (dia ISO), nota, protocolos: [{ id, codigo, descricao, em }], eventos: [{ id, t, texto, anexos:
   [{ caminho, tipo, nome }] }], criado, mudado, resolvidoEm }.

   - A tarefa ligada guarda o id no campo solto `processo` (o 3.0 ignora e preserva). Nenhuma lista nova: o item que
     vira acontecimento vai para "origem", como o item que vira plano, com `antes` para poder voltar.
   - As funcoes que mudam (procAdicionarEvento, procResolver, procDoItem...) mexem nos objetos recebidos: quem chama
     passa copias e grava. */

const PROC_ESTADOS = ["andamento", "esperando", "resolvido", "arquivado"];
const PROC_LISTAS_DE_ACAO = ["entrada", "proximas", "aguardando"];  // onde mora uma acao aberta (como nos planos)
const PROC_DIAS_PERTO = 2;  // o prazo de resposta fica ambar com 2 dias ou menos

function procNovo(campos) {
  const t = agora();
  return Object.assign({ id: novoId(), titulo: "", com: "", estado: "andamento", rota: null, sub: null, prazoResposta: null, nota: "",
    protocolos: [], eventos: [], criado: t, mudado: t, resolvidoEm: null }, campos);
}
/* Aberto: em andamento ou esperando resposta. Um estado que esta versao nao conhece vale como em andamento. */
const procAberto = p => !!p && p.estado !== "resolvido" && p.estado !== "arquivado";

/* Os quatro grupos da lista, cada um do mudado mais novo para o mais velho. */
function procPorEstado() {
  const saida = { andamento: [], esperando: [], resolvido: [], arquivado: [] };
  for (const p of PV.processos.values()) (saida[p.estado] || saida.andamento).push(p);
  for (const lista of Object.values(saida)) lista.sort((a, b) => (b.mudado || 0) - (a.mudado || 0));
  return saida;
}
/* As acoes abertas ligadas ao processo, na ordem dos pontos (a da torre). A primeira e a proxima acao. */
const procAcoesAbertas = (p, agoraMs = agora()) => ordenarPorPontos([...PV.itens.values()]
  .filter(i => i.processo === p.id && !i.feitoEm && PROC_LISTAS_DE_ACAO.includes(i.lista)), agoraMs);
const procProximaAcao = (p, agoraMs) => procAcoesAbertas(p, agoraMs)[0] || null;
/* O acontecimento de data mais nova; no empate, o anotado depois. */
function procUltimoEvento(p) {
  let ultimo = null;
  for (const e of (p && p.eventos) || []) if (e && (!ultimo || (Number(e.t) || 0) >= (Number(ultimo.t) || 0))) ultimo = e;
  return ultimo;
}

/* "" | "perto" (faltam 2 dias ou menos, ou e hoje) | "vencido" (o dia ja passou). Processo fechado nao cobra. */
function procDiasAte(dia, agoraMs) {
  const [a, m, d] = String(dia).slice(0, 10).split("-").map(Number), h = new Date(agoraMs);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(h.getFullYear(), h.getMonth(), h.getDate())) / 864e5);
}
function procPrazo(p, agoraMs = agora()) {
  if (!procAberto(p) || !/^\d{4}-\d{2}-\d{2}/.test(String(p.prazoResposta || ""))) return "";
  const dias = procDiasAte(p.prazoResposta, agoraMs);
  return dias < 0 ? "vencido" : dias <= PROC_DIAS_PERTO ? "perto" : "";
}

/* ---- mudar (no objeto recebido) ---- */
const procAnexo = a => ({ caminho: String(a.caminho), tipo: String(a.tipo || "application/octet-stream"), nome: String(a.nome || String(a.caminho).split("/").pop()) });
/* Sem texto e sem anexo nao ha acontecimento: devolve null e nada muda. */
function procAdicionarEvento(p, { texto = "", anexos = [], t } = {}) {
  const ev = { id: novoId(), t: Number(t) || agora(), texto: String(texto || "").trim(), anexos: (anexos || []).filter(a => a && a.caminho).map(procAnexo) };
  if (!ev.texto && !ev.anexos.length) return null;
  p.eventos = (Array.isArray(p.eventos) ? p.eventos : []).concat(ev);
  return ev;
}
function procAdicionarProtocolo(p, { codigo = "", descricao = "" } = {}, agoraMs = agora()) {
  const pr = { id: novoId(), codigo: String(codigo || "").trim(), descricao: String(descricao || "").trim(), em: agoraMs };
  if (!pr.codigo) return null;
  p.protocolos = (Array.isArray(p.protocolos) ? p.protocolos : []).concat(pr);
  return pr;
}
function procResolver(p, agoraMs = agora()) { p.estado = "resolvido"; p.resolvidoEm = agoraMs; return p; }
function procArquivar(p) { p.estado = "arquivado"; return p; }
function procReabrir(p) { p.estado = "andamento"; p.resolvidoEm = null; return p; }

/* O item entra no processo: o texto (titulo e nota) vira um acontecimento com a data em que foi anotado, as fotos e os
   anexos vao junto (o item continua com os dele), e o item vai para "origem", ligado ao processo. Devolve o
   acontecimento (null se o item nao tinha nada para contar). */
function procDoItem(it, p, agoraMs = agora()) {
  const texto = [it.titulo, it.nota].map(s => String(s || "").trim()).filter(Boolean).join("\n\n");
  const anexos = (it.fotos || []).filter(Boolean).map(caminho => ({ caminho, tipo: "image/*", nome: "foto" })).concat((it.anexos || []).filter(a => a && a.caminho));
  const ev = procAdicionarEvento(p, { texto, anexos, t: it.criado || agoraMs });
  if (it.lista !== "origem") it.antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null };
  it.lista = "origem";
  it.processo = p.id;
  delete it.depois;
  return ev;
}
/* A acao nova do processo: Proximas ou, esperando alguem, Aguardando (de quem e o processo). Esperar tira o processo
   de "em andamento". Devolve o item, que quem chama grava (e o processo, se o estado mudou). */
function procNovaAcao(p, { titulo = "", esperar = false } = {}) {
  const it = novoItem({ titulo: String(titulo || "").trim(), lista: esperar ? "aguardando" : "proximas", quem: esperar ? String(p.com || "") : "", processo: p.id, rota: p.rota || null });
  if (p.sub) it.sub = p.sub;
  if (esperar && p.estado === "andamento") p.estado = "esperando";
  return it;
}

"use strict";
/* semana.js: as regras puras de Amanha e Semana. Sem tela e sem gravar: quais tarefas caem em cada dia, quanto custam
   contra o tempo livre da grade e os campos que levam uma tarefa para outro dia. A tela e o telas-semana.js.
   Nenhum campo novo: Amanha e Semana sao so leituras do mesmo modelo (dia, quando, bloco, hoje, prazo). */

const SEM_DIAS = 7;
/* uma tarefa sem horario e sem a estrela vale 30 min na conta do dia (a mesma conta do congestionamento) */
const SEM_MINUTOS_PADRAO = 30;

/* Os sete dias da semana, de hoje a hoje+6, como "AAAA-MM-DD". */
const semDiasDaSemana = agoraMs => Array.from({ length: SEM_DIAS }, (_, k) => diaMais(agoraMs, k));

const semAberta = i => !!i && !i.feitoEm && ATIVAS.includes(i.lista) && i.lista !== "referencia";

/* A tarefa cai no dia D? Hoje vale a regra do Hoje (a estrela de hoje manda; o prazo que chegou puxa). Um dia que ainda
   nao chegou olha so o que foi marcado nele: o dia, o lembrete, o bloco, a estrela e o prazo. A estrela velha nao conta. */
function semCaiNoDia(i, D, agoraMs) {
  if (String(i.quando || "").slice(0, 10) === D || (i.bloco && i.bloco.dia === D) || diaDoPrazo(i) === D) return true;
  if (D === diaDeAgora(agoraMs)) return marcadaParaHojeEm(i, D) || prazoPuxaParaHoje(i, agoraMs) || (!!i.quando && String(i.quando).slice(0, 10) < D);
  return i.dia === D || i.hoje === D;
}

/* As abertas do dia: primeiro as sem horario (sapo e pontos, a regra da fila), depois as com horario, na ordem do relogio.
   comPassos (Amanha): a regra do Hoje para os passos (deHojeComPassos, dados.js), no dia pedido: a tarefa com passo aberto
   sai e o passo da vez entra quando ela cai no dia. A Semana fica sem: la se move a mae, e o dia dela e o que os passos
   herdam. */
function semTarefasDoDia(itens, diaISO, agoraMs, comPassos = false) {
  const dia = String(diaISO).slice(0, 10), todos = [...itens], cai = i => semCaiNoDia(i, dia, agoraMs);
  const caem = todos.filter(i => semAberta(i) && (comPassos ? deHojeComPassos(i, cai, todos, dia) : cai(i)));
  const soltas = ordenarPorPontos(caem.filter(i => !i.quando), agoraMs);
  const comHora = caem.filter(i => i.quando).sort((a, b) => String(a.quando).localeCompare(String(b.quando)) || (a.criado - b.criado));
  return [...soltas, ...comHora];
}

/* O que o dia pede e o que cabe: minutos das tarefas (30 quando nao tem) contra o tempo livre dos blocos de tarefas.
   Dia sem grade (fim de semana) vale o livreSemGrade (2 h). Hoje conta so o que ainda resta do dia. */
function semCargaDoDia(diaISO, agoraMs, comPassos = false) {
  const dia = String(diaISO).slice(0, 10), l = livreNoDia(dia, agoraMs);
  const minutos = semTarefasDoDia(PV.itens.values(), dia, agoraMs, comPassos).reduce((s, i) => s + (Number(i.minutos) || SEM_MINUTOS_PADRAO), 0);
  const livre = l.geral + Object.values(l.porContexto).reduce((s, v) => s + v, 0);
  return { minutos, livre, lotado: minutos > livre };
}

/* Os campos a gravar para levar `i` ao dia D. Nunca muda `i`. Com lembrete: a mesma hora no dia novo, e a estrela segue
   (estrelaNoDia); o dia e o bloco velhos saem para a tarefa nao ficar nas duas colunas. Sem lembrete: o dia, a estrela
   so se D for hoje (a de antes cai) e o bloco solto. */
function semMoverParaDia(i, diaISO, agoraMs) {
  const D = String(diaISO).slice(0, 10), hoje = diaDeAgora(agoraMs);
  if (!i.quando) return { dia: D, hoje: D === hoje ? D : null, bloco: null };
  const campos = { quando: D + (String(i.quando).length >= 16 ? String(i.quando).slice(10, 16) : "") };
  estrelaNoDia(i, campos);
  if (i.dia) campos.dia = D;
  if (i.bloco && i.bloco.dia !== D) campos.bloco = null;
  return campos;
}

/* "Sem dia": as proximas abertas sem nenhuma data (nem dia, lembrete, bloco, estrela ou prazo), pelos pontos. */
function semSemDia(itens, agoraMs) {
  const semData = i => !i.dia && !i.quando && !i.bloco && !i.hoje && !diaDoPrazo(i);
  return ordenarPorPontos([...itens].filter(i => semAberta(i) && i.lista === "proximas" && semData(i)), agoraMs);
}

"use strict";
/* busca.js: Buscar em tudo (a lupa do cabecalho e a tecla /), o remedio para "deixei num lugar que nunca verei".
   - busBuscar(termo, { itens, planos, processos, arquivo }) e puro: procura nas tarefas abertas, nos passos, nas
     anotacoes, nos planos, nos processos e no arquivo (concluidos e lixo) e devolve [{ tipo, id, titulo, trecho, pontos }],
     do mais forte para o mais fraco: o titulo que comeca com o termo (3), o titulo que contem (2), o resto (1: a nota e os
     passos da tarefa, o porque e as escalas do plano, com quem, os protocolos e os acontecimentos do processo), com o
     trecho onde achou. No empate, o que mudou por ultimo. Acento e maiuscula nao contam (semAcento, rotas.js). O item que
     esta aqui e no arquivo aparece uma vez, o daqui (vale mais); o guardado num plano ou processo (origem) nao aparece.
   - A folha (busAbrir) tem um campo so. Digitar refaz so a lista (#bus-resultados) e a contagem, nunca a folha: o teclado
     do celular nao perde a palavra. Os resultados vem agrupados por tipo, com o achado marcado (<mark>) entre pedacos ja
     escapados. O toque abre: a ficha por cima da busca (fechar volta para ela), o plano e o processo na tela deles.
   - Concluidos e lixo: o arquivo nao fica na memoria. Com o banco na nuvem, abrir a folha pede o arquivo uma vez
     (memPedirArquivo, telas-memoria.js) e a lista diz "buscando" ate ele chegar; nunca ao desenhar nem ao digitar.
   Carrega antes do nucleo: ao carregar, so declara e ouve o "input" do campo (pelo id). As acoes (BUS_ACOES) entram no
   registro pelo acoes.js, como as do agente-ia.js. */

const BUS_TIPOS = [["tarefa", "Tarefas"], ["passo", "Passos"], ["anotacao", "Anotações"], ["plano", "Planos"], ["processo", "Processos"], ["concluido", "Concluídos"], ["lixo", "Lixo"]];
const BUS_ABERTAS = ["entrada", "proximas", "aguardando", "umdia"];
const BUS_POR_GRUPO = 20;
const BUS_ANTES = 30, BUS_DEPOIS = 60;  // o trecho: letras antes e depois do achado
const BUS_ESTADO_DO_PLANO = { em_voo: "Em voo", pousou: "Pousou", rascunho: "Rascunho" };
const BUS_ESTADO_DO_PROCESSO = { andamento: "Em andamento", esperando: "Esperando resposta", resolvido: "Resolvido", arquivado: "Arquivado" };

/* ---------- o texto comparavel ---------- */
/* Sem acento, sem caixa, os espacos (quebra de linha, tab) juntos num so. */
const busPlano = t => semAcento(String(t == null ? "" : t).replace(/\s+/g, " "));
/* O mesmo texto comparavel, letra por letra, com a posicao de cada letra no original: para recortar o trecho e marcar
   o achado no texto que ele escreveu. */
function busMapa(texto) {
  const t = String(texto == null ? "" : texto), de = [];
  let norm = "", espaco = false;
  for (let k = 0; k < t.length; k++) {
    if (/\s/.test(t[k])) {
      if (norm && !espaco) { norm += " "; de.push(k); }
      espaco = true;
      continue;
    }
    espaco = false;
    const n = semAcento(t[k]);
    for (let j = 0; j < n.length; j++) { norm += n[j]; de.push(k); }
  }
  return { t, norm, de };
}
/* O texto escapado, com cada achado do termo dentro de <mark>. */
function busRealce(texto, termo) {
  const { t, norm, de } = busMapa(texto), q = busPlano(termo);
  if (!q) return esc(t);
  let html = "", desde = 0;
  for (let k = norm.indexOf(q); k >= 0; k = norm.indexOf(q, k + q.length)) {
    const ini = de[k], fim = de[k + q.length - 1] + 1;
    if (ini < desde) continue;
    html += esc(t.slice(desde, ini)) + "<mark>" + esc(t.slice(ini, fim)) + "</mark>";
    desde = fim;
  }
  return html + esc(t.slice(desde));
}
/* Um pedaco do texto em volta do achado, numa linha so, com reticencias onde cortou. */
function busTrecho(texto, q) {
  const { t, norm, de } = busMapa(texto), k = norm.indexOf(q);
  if (k < 0) return "";
  const ini = Math.max(0, de[k] - BUS_ANTES), fim = Math.min(t.length, de[k + q.length - 1] + 1 + BUS_DEPOIS);
  return (ini > 0 ? "…" : "") + t.slice(ini, fim).replace(/\s+/g, " ").trim() + (fim < t.length ? "…" : "");
}

/* ---------- a busca (pura) ---------- */
/* Em que grupo o item cai ("" = fica de fora). */
function busTipoDoItem(i) {
  if (!i || !i.id) return "";
  if (i.lista === "lixo") return "lixo";
  if (i.lista === "referencia") return "anotacao";
  if (i.lista === "feito" || i.feitoEm) return "concluido";
  if (i.lista === "passo") return "passo";
  return BUS_ABERTAS.includes(i.lista) ? "tarefa" : "";
}
const busOutrosDoItem = i => [i.nota, ...(Array.isArray(i.subtarefas) ? i.subtarefas.map(s => s && s.texto) : [])];
const busOutrosDoPlano = p => [p.porque, ...(Array.isArray(p.escalas) ? p.escalas.map(e => e && e.nome) : [])];
const busOutrosDoProcesso = p => [p.com, p.nota, ...(Array.isArray(p.protocolos) ? p.protocolos.flatMap(x => (x ? [x.codigo, x.descricao] : [])) : []),
  ...(Array.isArray(p.eventos) ? p.eventos.map(e => e && e.texto) : [])];
const busValores = c => (c && typeof c.values === "function" ? [...c.values()] : []);

function busBuscar(termo, { itens, planos, processos, arquivo } = {}) {
  const q = busPlano(termo);
  if (!q) return [];
  const achados = [];
  const avaliar = (tipo, x, titulo, outros) => {
    const t = busPlano(titulo);
    let pontos = t.startsWith(q) ? 3 : t.includes(q) ? 2 : 0, trecho = "";
    if (!pontos) {
      const onde = outros.find(o => o != null && busPlano(o).includes(q));
      if (onde == null) return;
      pontos = 1;
      trecho = busTrecho(onde, q);
    }
    achados.push({ tipo, id: x.id, titulo: String(titulo == null ? "" : titulo), trecho, pontos, mudado: Number(x.mudado) || 0 });
  };
  const vistos = new Set();
  for (const i of [...busValores(itens), ...busValores(arquivo)]) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    const tipo = busTipoDoItem(i);
    if (tipo) avaliar(tipo, i, i.titulo, busOutrosDoItem(i));
  }
  for (const p of busValores(planos)) if (p && p.id) avaliar("plano", p, p.destino, busOutrosDoPlano(p));
  for (const p of busValores(processos)) if (p && p.id) avaliar("processo", p, p.titulo, busOutrosDoProcesso(p));
  return achados.sort((a, b) => (b.pontos - a.pontos) || (b.mudado - a.mudado) || a.titulo.localeCompare(b.titulo, "pt-BR"))
    .map(({ tipo, id, titulo, trecho, pontos }) => ({ tipo, id, titulo, trecho, pontos }));
}

/* ---------- a folha ---------- */
const busIcone = tipo => ({ tarefa: ICO.acoes, passo: ICO.bandeira, anotacao: ICO.lapis, plano: ICO.planos, processo: ICO.processo, concluido: ICO.check, lixo: ICO.lixo }[tipo] || "");
/* A linha de baixo quando o achado foi no titulo: onde o resultado mora. */
function busMeta(a) {
  if (a.tipo === "plano") { const p = PV.planos.get(a.id); return p ? BUS_ESTADO_DO_PLANO[p.estado] || "" : ""; }
  if (a.tipo === "processo") {
    const p = PV.processos.get(a.id);
    return p ? [BUS_ESTADO_DO_PROCESSO[p.estado] || BUS_ESTADO_DO_PROCESSO.andamento, p.com ? "com " + p.com : ""].filter(Boolean).join(" · ") : "";
  }
  const i = acharItem(a.id);
  if (!i) return "";
  if (a.tipo === "tarefa") return REG_LISTAS[i.lista] + (i.lista === "aguardando" && i.quem ? " · de " + i.quem : "");
  if (a.tipo === "passo") { const p = PV.planos.get(i.plano); return p ? `Passo de “${p.destino}”` : "Passo de um plano"; }
  if (a.tipo === "anotacao") { const r = rotaPorId(rotaDoItem(i)), s = subDoItem(i); return r ? r.nome + (s ? " › " + s.nome : "") : "Anotações"; }
  if (a.tipo === "concluido") return i.feitoEm ? "Feito " + dataCurta(diaISO(new Date(i.feitoEm))) : "Concluído";
  return "No lixo";
}
function busLinha(a, termo) {
  const baixo = a.trecho ? busRealce(a.trecho, termo) : esc(busMeta(a));
  return `<button type="button" class="escolha bus-linha" data-acao="bus-abrir" data-tipo="${a.tipo}" data-id="${esc(a.id)}">${busIcone(a.tipo)}` +
    `<span><b>${busRealce(a.titulo, termo) || '<span class="apagado">(sem título)</span>'}</b>${baixo ? `<small>${baixo}</small>` : ""}</span></button>`;
}
/* A lista e a contagem do que esta escrito (a dica, enquanto nada esta). */
function busPartes(B) {
  const aviso = B.arquivo === "pedindo" ? '<p class="sub bus-aviso">Buscando os concluídos e o lixo…</p>'
    : B.arquivo === "nao" ? '<p class="sub bus-aviso">Sem conexão: concluídos e lixo mostram só o que está neste aparelho.</p>' : "";
  if (!busPlano(B.termo)) return { conta: "", lista: aviso + '<p class="sub">Procure em tarefas, passos, anotações, planos e processos. Com internet, também nos concluídos e no lixo.</p>' };
  const achados = busBuscar(B.termo, { itens: PV.itens, planos: PV.planos, processos: PV.processos, arquivo: PV.arquivo });
  if (!achados.length) return { conta: "Nenhum resultado", lista: aviso + vazio("Nada encontrado", "Nenhum item com esse texto. Tente outra palavra.") };
  const grupos = BUS_TIPOS.map(([tipo, nome]) => [nome, achados.filter(a => a.tipo === tipo)]).filter(([, l]) => l.length);
  return { conta: plural(achados.length, "resultado", "resultados"), lista: aviso + grupos.map(([nome, l]) => `<section class="bus-grupo"><h3 class="rotulo">${nome}<span class="conta">${l.length}</span></h3>` +
    `<div class="escolhas">${l.slice(0, BUS_POR_GRUPO).map(a => busLinha(a, B.termo)).join("")}</div>${
      l.length > BUS_POR_GRUPO ? `<p class="sub">E mais ${l.length - BUS_POR_GRUPO}. Escreva mais para afinar.</p>` : ""}</section>`).join("") };
}
function busDesenhar(B) {
  const p = busPartes(B);
  return cabecalhoFolha("Buscar em tudo") +
    campo("Procurar em tudo", `<input type="search" id="bus-termo" placeholder="Tarefa, plano, processo, protocolo…" autocomplete="off" spellcheck="false" enterkeyhint="search" value="${esc(B.termo)}" data-foco>`, "busca") +
    `<p id="bus-conta" class="sub bus-conta" aria-live="polite">${esc(p.conta)}</p><div id="bus-resultados" class="bus-resultados">${p.lista}</div>`;
}
/* So a lista e a contagem, e so com a busca por cima: com outra folha por cima, a busca se refaz inteira ao voltar. */
function busRefazer(B) {
  if (!folhaAtual || folhaAtual.B !== B) return;
  const p = busPartes(B), lista = document.getElementById("bus-resultados"), conta = document.getElementById("bus-conta");
  if (lista) lista.innerHTML = p.lista;
  if (conta) conta.textContent = p.conta;
}
/* O arquivo (concluidos e lixo), uma vez por abertura: o pedido e o da Memoria (um no ar vale para os dois). */
function busPedirArquivo(B) {
  B.arquivo = "pedindo";
  let pedido;
  try { pedido = Promise.resolve(memPedirArquivo()); } catch (e) { pedido = Promise.resolve(false); }
  return pedido.then(chegou => { B.arquivo = chegou ? "ok" : "nao"; busRefazer(B); });
}
function busAbrir() {
  if (folhaAtual && folhaAtual.B) { redesenharFolha("#bus-termo"); return folhaAtual.B; }
  const nuvem = Banco.nuvem === true, B = { termo: "", arquivo: nuvem ? "pedindo" : "ok" };
  botoesMudaram();  // a folha abre onde estava o botao
  abrirFolha({ B, classe: "busca", desenhar: () => busDesenhar(B), guardar() { if (temCampo("#bus-termo")) B.termo = valor("#bus-termo"); } });
  if (nuvem) busPedirArquivo(B);
  return B;
}
/* Digitou no campo da busca: refaz so a lista. */
function busDigitou(ev) {
  const el = ev && ev.target, B = folhaAtual && folhaAtual.B;
  if (!el || el.id !== "bus-termo" || !B) return;
  B.termo = String(el.value || "");
  busRefazer(B);
}

/* ---------- os toques (o acoes.js os registra) ---------- */
const BUS_ACOES = {
  busca() { if (!toqueRepetido()) busAbrir(); },
  /* tarefa, passo, anotacao, concluido e lixo: a ficha por cima; plano e processo: a tela deles (a busca fecha) */
  "bus-abrir"(d) {
    if (!d || !d.id || toqueRepetido()) return;
    if (d.tipo === "plano") {
      if (!PV.planos.has(d.id)) return brinde("Este plano não existe mais.");
      fecharTodasAsFolhas();
      T.planoAberto = null;
      T.processoAberto = null;
      navegar("planos", "voos");
      return abrirPlano(d.id);
    }
    if (d.tipo === "processo") return abrirProcesso(d.id);
    if (!acharItem(d.id)) return brinde("Este item não está mais aqui.");
    abrirEdicao(d.id);
  },
};
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("input", busDigitou);

/* Os gatilhos do Ditado: a lista de frases que abrem um link com a busca falada dentro. Mora na config (PV.cfg) com a
   chave "ditado.gatilhos", como [{ frase, atalho, link }]; o Ditado (no PC) le a mesma lista e vale as mesmas regras.
   Aqui so o modelo: ler, validar, link de teste e gravar. As telas do Ajustes ficam em outro arquivo. */
const GAT_CHAVE = "ditado.gatilhos";
const GAT_LEMBRETE = /^(me lembra|me lembre|me lembrar|lembra de|lembrar de|lembrete)(\W|$)/;

/* a dobra da frase: minusculo, sem acento, pontuacao vira espaco e os espacos se juntam ("Pesquisar,  Produto!" = "pesquisar produto") */
function gatDobrar(texto) {
  let saida = "";
  for (const c of String(texto)) {
    const base = c.normalize("NFD")[0].toLowerCase();
    saida += base.length === 1 ? base : c;
  }
  return saida.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

/* a lista da config, tolerante: o que nao for lista vira [], e entrada sem frase ou sem link e pulada (como o Ditado) */
function gatLista() {
  const dados = PV.cfg && PV.cfg[GAT_CHAVE];
  if (!Array.isArray(dados)) return [];
  const saida = [];
  for (const t of dados) {
    if (!t || typeof t !== "object" || Array.isArray(t)) continue;
    if (typeof t.frase !== "string" || !t.frase.trim() || typeof t.link !== "string" || !t.link.trim()) continue;
    saida.push({ frase: t.frase, atalho: typeof t.atalho === "string" ? t.atalho.trim().toLowerCase() : "", link: t.link });
  }
  return saida;
}

/* a frase (ja dobrada) abre como um lembrete: "me lembra o time" viraria lembrete no Ditado, nao link */
const gatEhDeLembrete = frase => GAT_LEMBRETE.test(frase);

/* os erros da lista que se edita, na ordem das linhas e, em cada uma, frase, link, atalho. linha conta de 0. */
function gatValidar(lista) {
  const erros = [];
  const frases = new Set(lista.map(g => gatDobrar(g.frase || "")).filter(Boolean));
  const vistas = new Set();
  const atalhos = new Set();
  lista.forEach((g, linha) => {
    const erro = (campo, texto) => erros.push({ linha, campo, texto });
    const frase = gatDobrar(g.frase || "");
    if (!frase) erro("frase", "Escreva a frase");
    else if (vistas.has(frase)) erro("frase", "Essa frase já está na lista");
    else if (gatEhDeLembrete(frase)) erro("frase", "Essa frase já é usada para lembretes");
    if (frase) vistas.add(frase);
    if (!/^https?:\/\/\S/i.test(String(g.link || "").trim())) erro("link", "O link precisa começar com http:// ou https://");
    const atalho = String(g.atalho || "").trim().toLowerCase();
    if (atalho) {
      if (!/^[a-z0-9]{1,12}$/.test(atalho)) erro("atalho", "Só letras e números, até 12");
      else if (atalhos.has(atalho) || frases.has(atalho)) erro("atalho", "Esse atalho já está na lista ou é igual a uma frase");
      atalhos.add(atalho);
    }
  });
  return erros;
}

/* o link para o botao Testar: a busca vira "teste" */
function gatLinkDeTeste(g) {
  return String(g.link).replace(/\{busca\}/g, encodeURIComponent("teste"));
}

/* grava so a chave dos gatilhos (o banco junta chave a chave), com frase, link e atalho aparados e o atalho em minusculo */
function gatGravar(lista) {
  Banco.cfg({ [GAT_CHAVE]: lista.map(g => ({ frase: String(g.frase).trim(), atalho: String(g.atalho || "").trim().toLowerCase(), link: String(g.link).trim() })) });
}

"use strict";
/* Todas as explicacoes do "?" moram aqui, num lugar so. Mudou a regra, muda aqui. */
const AJUDA = {
  entrada: ["Caixa de entrada", "Tudo o que passar pela sua cabeça cai aqui primeiro, sem organizar: ideia, pendência, print, recado. O único trabalho é tirar da cabeça. Organizar vem depois, na triagem."],
  triagem: ["Triagem", "Você olha um item por vez e responde: isso pede uma ação? Se não, vai para o lixo, para Um dia ou para Anotações. Se sim e leva menos de 2 minutos, faça já. Senão vira próxima ação, espera de alguém, compromisso com data ou um plano. Cada escolha abre só o essencial dela; Mais detalhes abre a ficha completa."],
  hoje: ["Hoje", "As ações que você escolheu fazer hoje e as que têm hoje como dia marcado. O que não foi feito ontem continua aqui até você concluir ou tirar. O avião anda conforme você conclui."],
  sapo: ["Sapo do dia", "A tarefa mais importante ou mais chata do dia. A ideia é fazer primeiro, antes de qualquer outra, porque depois dela o dia fica leve."],
  proximas: ["Próximas ações", "Ações concretas que só dependem de você e podem ser feitas a qualquer momento. Cada uma é um passo físico: ligar, escrever, comprar."],
  aguardando: ["Aguardando", "O que você pediu ou delegou e está esperando alguém devolver. Anote de quem, para saber quem cobrar."],
  agendadas: ["Com data", "Ações e lembretes que têm dia e hora. Os que você mandar para a Google Agenda tocam no celular mesmo com esta página fechada."],
  umdia: ["Um dia, talvez", "Vontades e ideias que você não vai tocar agora, mas não quer perder. Olhe esta lista na revisão semanal e promova o que amadureceu."],
  matriz: ["Matriz urgente × importante", "Separa as próximas ações em quatro caixas, a partir das milhas e do prazo de cada uma. Importante é a tarefa de 500 milhas; urgente é a de prazo em até 2 dias ou com lembrete hoje. Arraste uma ação para outra caixa (no celular, segure um instante antes) e as milhas ou o prazo mudam junto. Urgente pelo lembrete só sai dali mudando o lembrete na ficha. Em cada caixa, primeiro o que tem mais pontos, como na torre. Um toque abre a ficha."],
  quemfaz: ["Quem faz?", "Separa o que você faz sozinho do que um agente de IA faz. Tudo mostra todas as tarefas; Só eu esconde as que estão com IA; Com IA mostra só as que têm um agente. A escolha vale para a torre, o Hoje e as Próximas ações, e volta para Tudo quando o app abre. A fileira só aparece quando existe alguma tarefa com IA."],
  todas: ["Todas", "As suas ações abertas das três listas juntas: Próximas, Aguardando e Um dia, cada uma na sua seção. Use o Filtrar para ver só um pedaço, por exemplo tudo o que dá para fazer no carro. O grupo Lista, dentro do Filtrar, escolhe de qual lista mostrar. Nesta aba não há criação rápida: use o + ou entre numa das listas."],
  filtros: ["Filtrar", "Escolha o que mostrar nas Próximas ações: com ou sem horário, com ou sem data, uma categoria, um lugar, e quem faz (você ou a IA). Cada grupo tem uma escolha só, e os grupos se somam: a ação precisa passar em todos. Tocar numa pílula já filtra a lista atrás. As pílulas em cima da lista mostram o que está ligado; toque numa para tirá-la. Limpar volta tudo para Tudo. Com horário é só o lembrete; Com data conta lembrete, dia marcado e prazo. Os filtros não ficam guardados: ao abrir o app, voltam para Tudo. Quem faz vale também para a torre e o Hoje. Na aba Todas, o grupo Lista escolhe de qual lista mostrar."],
  contexto: ["Onde dá para fazer", "Marca o lugar ou a ferramenta que a ação exige. Dá para marcar vários lugares: a tarefa aparece em cada um deles. Sem nenhum marcado, vale em qualquer lugar. Na rua, você filtra por \"Na rua\" e só vê o que dá para fazer ali."],
  minutos: ["Tempo estimado", "Quanto você acha que leva, em minutos. Serve para montar o dia e para a torre sugerir algo que caiba no tempo que você tem."],
  planos: ["Planos de voo", "Um plano de voo é qualquer desejo que precisa de mais de um passo. O destino é o que você quer; as escalas são as etapas até lá; as tempestades são o que pode atrapalhar."],
  tras: ["De trás para frente", "Você começa pelo destino e pergunta: o que precisa estar pronto logo antes disso? E antes? Repete até chegar em algo que dá para começar hoje. Assim nenhuma etapa fica faltando no meio."],
  escalas: ["Escalas", "As paradas do voo, na ordem em que acontecem. Cada escala tem seus passos, que viram tarefa quando você quiser, e pode esperar outros planos. Concluiu tudo, toque no número dela e o avião avança."],
  passos: ["Passos", "O que precisa ser feito em cada escala. Um passo fica só no plano: não toca e não entra nas listas. Quando quiser, toque em Virar tarefa. Dá para concluir um passo direto no plano. (Os passos de uma tarefa, criados na ficha dela, são outra coisa: cada um já é uma tarefa.)"],
  virartarefa: ["Virar tarefa", "O passo entra nas suas listas e continua ligado ao plano. Pode ficar sem data, ir para hoje, ter só um dia (não toca) ou dia e hora (toca). A estimativa da escala nunca é copiada."],
  deondeveio: ["De onde veio", "O item que deu origem a este plano, com anotações, fotos e datas. Se tinha data no futuro, esperava alguém ou era material de consulta, ele continua na lista dele. Senão, fica guardado no plano. Para devolver, abra o item e escolha uma lista."],
  convergencia: ["Rota de convergência", "Quando algo que precisa ficar pronto antes é grande, ele vira outro plano, que chega na escala (ou no destino) deste. A escala espera esse plano pousar. Um plano pode chegar em mais de um lugar, mas nunca em círculo."],
  rascunho: ["Rascunho", "O plano que você está montando fica guardado sozinho, até o texto que você ainda não adicionou. Feche quando quiser e continue depois em Planos. Ele só decola quando você tocar em Decolar."],
  estimativa: ["Estimativa", "Uma data aproximada, sempre opcional. Aparece só no plano: não toca, não entra em Hoje nem em Com data e, se passar, não cobra. As datas reais ficam nas tarefas."],
  vez: ["A vez da escala", "Quando uma escala chega na vez e nenhum plano falta chegar nela, aparecem os passos que ainda não viraram tarefa. Agora não deixa esses passos para depois, e a revisão semanal lembra deles. Um passo novo volta a chamar."],
  mudarordem: ["Mudar ordem", "Liga as setas ao lado de cada passo e de cada tarefa do plano. Cada toque troca o item de lugar com o vizinho, dentro da mesma escala. Também dá para arrastar o item para outro lugar da mesma lista (no celular, segure um instante antes). A ordem vale em todos os aparelhos. Toque em Pronto para esconder as setas."],
  semescala: ["Sem escala", "Passos e tarefas deste plano que não estão em nenhuma escala, ou cuja escala foi apagada. Abra um deles para escolher a escala."],
  parados: ["Passos parados", "Passos que ninguém mais vai lembrar: os que você adiou, os de uma escala já concluída e os sem escala, enquanto ainda há escala por concluir. Vire tarefa, mude de escala ou jogue fora."],
  semplano: ["Passos sem plano", "Itens de um plano que foi apagado em outro aparelho. Nada se move sozinho: abra cada um e escolha outro plano ou outra lista."],
  tempestades: ["Tempestades", "O que pode dar errado no caminho. Dê nome ao risco e escreva o desvio: o que você faz se ele acontecer. Risco com plano B deixa de assustar."],
  diario: ["Diário de bordo", "Anotações, decisões e links deste plano. É o arquivo dele: tudo o que você quiser reencontrar depois."],
  copiloto: ["Copiloto", "Pede ao Claude uma sugestão de escalas e de tempestades para o seu destino. Você revisa e fica só com o que fizer sentido. Usa a sua conta do Claude, sem custo à parte."],
  destinofinal: ["Destino final", "Uma meta grande de uma rota da vida, como \"loja própria vendendo sozinha\". Os voos (planos) chegam nele, e cada voo tem as suas escalas. Dá para criar do zero ou responder às perguntas para montar de trás para frente."],
  equilibrio: ["Equilíbrio das rotas", "Soma as milhas das tarefas que você concluiu nos últimos 7 dias, rota por rota. Mostra onde você andou e qual rota ficou parada. Também conta os destinos finais sem nenhum voo andando."],
  milhasvoadas: ["Milhas voadas", "A soma das milhas das tarefas já feitas neste plano e nos voos que chegam nele. Quanto mais milhas voadas, mais perto do destino. Aqui, a tarefa do plano sem milhas marcadas conta 250."],
  hangar: ["Hangar", "Mostra tudo o que está aberto, rota por rota: os destinos finais com os voos que chegam neles, os voos sem destino final e as tarefas soltas por subcategoria. Toque no título para recolher e em Editar para mudar a rota."],
  locais: ["Locais", "Os lugares onde dá para fazer uma tarefa (No PC, Na rua…). Aqui você muda o nome, cria um local novo ou remove. Remover nunca mexe nas tarefas: as que estavam naquele local passam a valer como “Qualquer lugar”, e um bloco da grade que só valia para ele passa a valer para todas as tarefas."],
  rotahangar: ["Rota", "Uma área da vida. Aqui você muda o nome, o peso e as subcategorias, ou apaga a rota. Apagar nunca mexe nas tarefas: elas passam a aparecer em Sem rota."],
  peso: ["Peso da rota", "Quanto esta rota puxa a fila: Baixo, Normal ou Alto. Tarefas de rota mais pesada sobem na torre, na matriz e em Hoje."],
  lembrete: ["Lembrete", "Uma ação com dia e hora. Marcando \"pôr na Google Agenda\", vira um compromisso com aviso, e o celular toca na hora."],
  dia: ["Fazer no dia", "Um dia marcado, sem hora. A tarefa aparece em Com data e, quando o dia chega, entra em Hoje sozinha, sem tocar. Marcar a estrela antes traz a tarefa para hoje e guarda o dia. Para tocar, use o lembrete com dia e hora."],
  celular: ["Ajustes do celular", "O lembrete é um alarme do próprio Android: toca com o app fechado e a tela bloqueada. Para isso o celular precisa deixar o app mostrar avisos, marcar alarme na hora certa e não ser posto para dormir pela economia de bateria. Cada botão abre o ajuste certo; é só ligar e voltar."],
  tipoaviso: ["Tipo de aviso", "Diz como o lembrete insiste: quantas vezes avisa, de quanto em quanto tempo e quando passa a tocar mesmo no silencioso. Só para com Feito, Adiar ou Visto. Dá para mudar os tipos em Arquivo ou montar uma sequência só para uma tarefa."],
  naoconfirmada: ["Não confirmada", "A hora passou e você ainda não respondeu. Feito conclui a tarefa. Adiar muda a hora e recomeça os avisos; Escolher horário abre a folha Quando para escolher dia e hora. Visto para os avisos e deixa a tarefa aberta."],
  jeitos: ["Como cada aviso toca", "Os avisos que respeitam o silencioso vibram ou bipam conforme o modo do celular e ficam mais fortes aos poucos. Os que furam o silencioso tocam como despertador. Só o Silêncio total, e um Não Perturbe que bloqueia alarmes, ainda calam o som."],
  repetir: ["Repetir", "Para a ação que volta sempre, como pagar um boleto todo dia 10: Todo dia, Toda semana (nos dias que você marcar) ou Todo mês (no dia escolhido; num mês mais curto, no último dia dele). Cada vez vira uma tarefa comum, que você conclui ou adia sem mexer nas outras, e a próxima já fica criada com antecedência. As datas da tarefa (lembrete, prazo, dia) acompanham cada vez, na mesma distância. Mudar o nome, os detalhes ou outro dado de uma delas pergunta se vale só para esta ou também para as próximas; mudar só a data vale só para ela. Excluir pergunta se é só esta, esta e as próximas ou todas; as já concluídas ficam em Concluídos."],
  repetiraviso: ["Se ninguém responder", "Depois do último aviso, espera esse tempo e recomeça a sequência. Nada toca mais de 12 horas depois da hora marcada: a partir daí, a tarefa só fica como Não confirmada na tela Hoje."],
  timer: ["Timer de foco", "Um relógio regressivo para trabalhar numa coisa só. 2 minutos é a regra do GTD: se leva isso, faça já. 25 minutos é um bloco de foco clássico."],
  despejo: ["Despejo mental", "Escreva ou dite tudo o que está na cabeça, uma coisa por linha. Cada linha vira uma anotação na pasta que você escolher em Onde guardar, ou um item da caixa de entrada, se você quiser decidir depois o que fazer. A foto ou o print vai junto com a primeira linha (sem texto, vira um item chamado Foto)."],
  ondeguardar: ["Onde guardar", "A pasta das anotações: a rota e, se quiser, a subcategoria, as mesmas do Hangar. Sem escolha, ficam em Sem pasta."],
  importante: ["Importante, sem data certa", "Para a tarefa que é sua e importa, mas ninguém marcou um dia. Ela entra como próxima ação com 500 milhas e um prazo curto, de hoje + 3 dias, que você pode mudar. Daí em diante vale o prazo como em qualquer tarefa: sobe na torre, entra em Faça já quando faltam 2 dias e cai no Hoje no dia."],
  ia: ["Agente de IA", "Para a tarefa que um agente de IA (Claude, ChatGPT…) pode fazer. O app não manda nada sozinho: você copia o pedido, manda ao agente que quiser e acompanha aqui. Para mandar, Com o agente e Para revisar são as três fases; ao aprovar, a tarefa é concluída. O prazo, o lembrete e a estrela valem como em qualquer tarefa."],
  iajamandei: ["Já mandei", "Marque se você já mandou o pedido ao agente. A tarefa vai direto para Com o agente, e você precisa dizer qual agente recebeu. Sem marcar, ela fica em Para mandar, esperando você copiar o pedido e enviar."],
  iamandei: ["Mandei", "Confirma que você mandou o pedido ao agente. Diga qual agente recebeu e, se quiser, cole o link da conversa. A tarefa passa para Com o agente e fica lá até você tocar em Ficou pronto."],
  iaajustes: ["Pedir ajustes", "Escreva o que o agente precisa mudar no trabalho. A tarefa volta para Com o agente, e o texto fica guardado: use Copiar ajustes para mandar a ele."],
  iacopiar: ["Copiar", "O app não conseguiu copiar sozinho. O texto está selecionado nesta folha: copie daqui e cole na conversa com o agente."],
  comia: ["Com IA", "As tarefas que você entregou a um agente de IA, em três grupos. Para mandar: copie o pedido e toque em Mandei. Com o agente: espera o trabalho; toque em Ficou pronto quando ele terminar. Para revisar: Aprovar conclui a tarefa; Pedir ajustes devolve ao agente com o que mudar. Concluir pelo check comum também tira a tarefa daqui."],
  maisdetalhes: ["Mais detalhes", "Guarda o que você já escolheu e abre a ficha completa da tarefa, com todos os campos: lista, datas, passos, plano, minutos e o resto. Ao fechar a ficha, a triagem continua no próximo item."],
  cadalinha: ["Cada linha vira", "Anotação guarda sem virar tarefa: não toca e não conta. Item da Caixa de entrada vai para a triagem, para você decidir depois."],
  anotacao: ["Anotação", "Fica guardada na pasta da rota e da subcategoria: não toca, não entra em Hoje e não conta em nada. Virar tarefa leva para Próximas ações, na mesma rota e subcategoria."],
  rota: ["Rota", "A área da vida a que esta tarefa serve, como Trabalho, Família ou Saúde. Cada rota tem um peso, e tarefas de rota mais pesada sobem na fila. Sem rota, a tarefa conta com o peso normal."],
  sub: ["Subcategoria", "Um jeito de agrupar as tarefas dentro de uma rota, por exemplo Exames dentro de Saúde. Crie uma escolhendo \"+ nova\" na ficha da tarefa ou pelo campo Nova subcategoria na folha da rota, no Hangar."],
  milhas: ["Milhas", "Quanto esta tarefa leva você para perto do destino. 100 é um passo pequeno, 250 médio e 500 grande. O valor marcado na tarefa (100, 250 ou 500) manda; sem marca, vale 50 fora de plano e 250 dentro. A tarefa com passos voa a soma dos passos: o valor marcado nela não conta."],
  prazo: ["Prazo", "O dia (e, se quiser, a hora) em que isto precisa estar pronto. Não toca: só aumenta a prioridade conforme chega perto e entra na conta do congestionamento."],
  vencehoje: ["Vence hoje", "Tarefas cujo prazo é hoje ou já passou. Elas entram em Hoje sozinhas, no topo, sem acender a estrela. O prazo nunca toca: se precisa de aviso, marque um lembrete."],
  qualquerhora: ["Qualquer hora", "As tarefas de hoje sem horário e sem bloco, mais as de dias anteriores que ficaram atrasadas. Aqui também fica o campo para anotar algo novo para hoje."],
  blocohoje: ["Blocos do dia", "Cada bloco da sua grade vira um grupo, na ordem do relógio. A tarefa com horário entra no bloco em que o horário cai; a sem horário entra no bloco que você escolheu na ficha. O bloco em andamento leva a marca agora; os que já passaram ficam esmaecidos mas mostram o que sobrou."],
  bloco: ["Bloco", "Em qual bloco da sua grade você pretende fazer esta tarefa. Escolha primeiro o dia (Hoje, Amanhã ou Outro dia, com uma data): ele vai também para Fazer no dia, e um dia que ainda não chegou tira a estrela de hoje. O prazo não muda: se já venceu, a tarefa continua no topo do Hoje até você mudar o prazo. Depois, se quiser, escolha o bloco daquele dia; Qualquer hora tira do bloco. Bloco de hoje já põe a tarefa em Hoje. Nada se grava até você tocar em Salvar. Tarefa com horário marcado fica no bloco em que o horário cai, e para mudar é preciso mudar o horário."],
  passo: ["Passo de", "Esta tarefa é um passo de outra. Toque para abrir a tarefa-mãe, com todos os passos dela. No Hoje aparece só o passo da vez (o primeiro aberto), no lugar da mãe, quando ela é de hoje. Com data própria, o passo aparece no dia dele, como qualquer tarefa. Concluir o último passo conclui a mãe."],
  verpasso: ["Ver passo", "Cada passo é uma tarefa com ficha própria: toque nele, na lista da tarefa-mãe ou em qualquer lista, para ler os detalhes, abrir os links e ver as fotos enquanto faz."],
  ordempassos: ["Mudar ordem dos passos", "Liga as setas ↑ ↓ ao lado de cada passo e o arrastar (no celular, segure o passo um instante e arraste). A ordem diz qual passo aparece no Hoje: sempre o primeiro que ainda está aberto. Cada mudança vale na hora. Pronto desliga."],
  subtarefas: ["Passos da tarefa", "Quebre a tarefa em passos pequenos: cada passo vira uma tarefa de verdade, com prazo, lembrete, milhas, nota e fotos próprios. Toque no círculo para concluir um passo e no texto para abrir a ficha dele. Enquanto houver passo aberto, a tarefa sai das listas e do Hoje, e o passo da vez aparece no lugar dela. Ao concluir o último, a tarefa se conclui sozinha (dá para desfazer). Na lista, ela mostra quantos já foram, como 2/5."],
  fimdebloco: ["Fim de bloco", "Avisa quando um bloco da grade terminou e ficou tarefa aberta nele. Toque no nome para abrir a tarefa. Para cada uma: Próximo bloco (ou Amanhã cedo, se hoje não há mais), Dia e hora (marque ali mesmo e ela toca nesse horário, insistindo até você responder) ou Qualquer hora. Com mais de uma, Passar leva todas de uma vez; com mais de três, Ver todas abre a lista inteira."],
  quando: ["Adiar para quando", "Amanhã leva a tarefa para o dia seguinte, na mesma hora se ela toca. Escolher dia e hora deixa você marcar o momento exato e adiar. Próximo bloco aparece quando a tarefa está num bloco de hoje e a leva para o bloco seguinte ao dela (ou para amanhã cedo, se não houver). Adiar silencia o aviso que estava tocando."],
  agora: ["Faço agora", "Três jeitos de começar já. Em 2 min liga um timer curto, a regra do GTD: o que leva isso, faça na hora. Definir tempo deixa você escolher os minutos (de 1 a 600; a pílula marcada é o tempo estimado da tarefa). Dividir mostra os passos da tarefa, e Fazer este abre o Agora daquele passo, que é uma tarefa como as outras."],
  tempo: ["Terminou?", "O timer chegou a zero. Feito conclui a tarefa; se ela é um passo, o próximo passo aparece no Hoje, e se era o último, a tarefa-mãe se conclui junto. Mais 5 min liga outro timer para a mesma coisa. Ainda não fecha esta folha e deixa tudo como está."],
  torre: ["Torre, o que faço agora?", "Diga onde você está e quanto tempo tem. Com um local escolhido, aparecem as tarefas daquele local e as que não prendem a lugar nenhum; as de outro local ficam de fora. Em Qualquer lugar entra tudo. A fila vem assim: primeiro o que vence agora (prazo de hoje ou atrasado, lembrete que já tocou), do mais atrasado para o menos; depois o sapo, o que rende mais milhas pelo peso da rota; a fila é só das tarefas de hoje. Passou por todas, a torre oferece os próximos dias ou recomeçar. Toque numa tarefa de Na fila para pô-la como missão; Ver mais mostra mais 5."],
  congestionamento: ["Congestionamento", "Soma o tempo das tarefas com prazo nos próximos 14 dias e compara com o tempo livre da sua grade. Quando o prazo não cabe, esta faixa aparece. Ela some sozinha quando a conta volta a fechar: conclua, adie ou mude o prazo de algo."],
  grade: ["Grade de slots", "O seu dia típico em blocos: rotina, agenda e tarefas, um dia da semana por vez. Só avisa, nunca trava: mostra no Montar o dia quanto cabe, avisa ao escolher a hora de um lembrete e conta o tempo livre do congestionamento. Só os blocos de tarefas contam como tempo livre; um bloco com contextos só vale para tarefas desses contextos."],
  rotinas: ["Rotinas", "Guarde outra grade para uma época diferente, como as férias das crianças. Cada rotina tem um período, de um dia até outro, e o app troca sozinho: dentro do período vale a rotina, fora de todos os períodos vale a Normal. Um dia sem blocos na rotina fica sem grade e usa as horas livres. Se dois períodos se cruzam, vale o que começou por último, como um Natal dentro das férias. Nada é gravado antes de você tocar em Salvar."],
  livregrade: ["Horas livres num dia sem grade", "Quanto tempo livre contar num dia que não tem grade (por padrão, sábado e domingo). Entra na conta do congestionamento. De fábrica, 2 horas."],
  dia135: ["Montar o dia 1-3-5", "Um jeito de não lotar o dia: escolha 1 coisa grande, 3 médias e 5 pequenas. Passou disso, é promessa que não cabe."],
  revisao: ["Revisão semanal", "Uma vez por semana você esvazia a caixa de entrada, repassa as listas e olha os planos. É o que mantém o sistema confiável. A revisão guiada tem 9 passos; se você sair no meio (para abrir um plano, por exemplo), ela continua de onde parou. Recomeçar volta ao passo 1, e o que você já resolveu continua feito."],
  referencia: ["Anotações", "O que você quer tirar da cabeça mas não é tarefa: um dado, um link, um print, uma ideia. Fica na pasta da rota e da subcategoria, nunca toca, não entra em Hoje e não conta em nada. Quando virar ação, abra e toque em Virar tarefa."],
  concluidos: ["Concluídos", "O que você já fez, dia a dia, com a soma das milhas de cada dia. Vai para cá sozinho no dia seguinte. Restaurar devolve o item para Próximas ações. Sem internet, aparece só o que está neste aparelho."],
  historico: ["Histórico", "Tudo o que aconteceu com este item: quando foi criado e cada mudança, com a hora, o aparelho e, se ele deixou, o lugar. O banco anota sozinho e ninguém apaga."],
  registro: ["Registro", "Todas as criações, mudanças e exclusões, da mais nova para a mais velha: tarefas, anotações, planos, rotas, grade e tipos de aviso. Diz quando, de qual aparelho e, se ele deixou, onde. O que foi apagado fica guardado aqui, e ninguém consegue apagar o registro. Toque numa linha para abrir o item; o que foi apagado abre em Como era, só para ler. No fim da lista, um botão traz as 100 anteriores."],
  lugar: ["Lugar no registro", "Guarda a posição do aparelho em cada mudança, para você ver depois no mapa. A posição fica só no seu banco: o app não manda para ninguém. Desligado, o registro continua, sem o lugar. O Ditado, os botões do aviso do celular, o ícone Caixa de entrada e o Compartilhar não guardam lugar."],
  mic: ["Ditar", "Fale e o texto aparece. Neste navegador usa o ditado do Claude; no celular, use o microfone do teclado; no PC, o seu Ditado (Ctrl direito) também funciona."],
  programa: ["Programa no PC", "Instalado pelo aplicativo do Claude, o Plano de Voo é um programa: janela e ícone próprios, e um ícone de avião ao lado do relógio. Em segundo plano a janela some, mas ele continua recebendo o que você dita. Os dados são os mesmos do celular."],
  voz: ["Caixa de entrada por voz", "Com o Ditado ligado no PC, segure Ctrl direito + Shift direito em qualquer programa, fale e solte. A frase não é escrita onde o cursor está: vai direto para a caixa de entrada. A janela do Plano de Voo precisa estar aberta no PC (pode ficar atrás das outras; minimizada não recebe). Se estiver fechada, as frases esperam e entram quando você abrir."],
  entrar: ["Entrar", "Você recebe um código de 6 números no e-mail e digita aqui. Não há senha para lembrar. Cada aparelho entra uma vez e depois lembra."],
  conectar: ["Usar outro banco", "Se alguém montou um banco só seu, ela manda um link de conexão. Cole aqui a mensagem inteira: o app acha o link sozinho e liga este aparelho ao seu banco. Se este aparelho tiver mudanças que ainda não subiram, o app avisa antes de trocar."],
  fila: ["Mudanças esperando", "Sem internet, o que você cria ou muda fica guardado neste aparelho e sobe sozinho quando a conexão voltar, na mesma ordem."],
  foto: ["Foto ou print", "Anexe uma imagem ao item. No PC dá para colar direto (Ctrl+V) um print que você acabou de tirar."],

  /* ---------- 4.0, cabine nova ---------- */
  "agora-cartao": ["Agora", "A próxima missão, só entre as tarefas de hoje, pela mesma regra da torre: primeiro o que vence agora, depois o sapo e o que rende mais milhas. Diga onde você está e quanto tempo tem. Fazer agora liga o timer; Próximo passa para a seguinte (a que você pulou não volta nesta rodada); Trocar mostra as seguintes da fila; Adiar tira esta do caminho. Depois da última, o cartão oferece Ver os próximos dias (os 7 seguintes e, por fim, as sem data) ou Recomeçar. Nos próximos dias, Voltar para hoje traz de volta a fila de hoje."],
  amanha: ["Amanhã", "O que já está marcado para amanhã: dia marcado, lembrete, bloco, estrela ou prazo de amanhã. A linha rápida cria a tarefa com o dia de amanhã, e dá para arrastar para os blocos da grade de amanhã. Nada novo é gravado: são as mesmas tarefas, vistas de outro dia."],
  semana: ["Semana", "Os próximos sete dias lado a lado, com quantas tarefas e quantos minutos cada um tem, contra o tempo livre da sua grade. O dia que não cabe fica em âmbar. Toque num dia para ver a lista dele e mover tarefas para outro dia."],
  semdia: ["Sem dia", "As próximas ações que ainda não têm dia, na ordem dos pontos. Use Pôr em para escolher um dia da semana para cada uma, sem abrir a ficha."],
  processos: ["Processos", "O que está em andamento e você acompanha, sem depender só de você: uma reclamação, uma abertura de conta, uma guia do convênio. Cada processo guarda com quem é, os protocolos, os acontecimentos com as provas (foto, gravação, PDF) e a próxima ação. A lista separa Em andamento, Esperando resposta, Resolvidos e Arquivados."],
  processo: ["Processo", "Esta tarefa faz parte de um processo que você acompanha. Abra o processo para ver os protocolos, o que já aconteceu e as provas guardadas."],
  protocolo: ["Protocolo", "O número que a empresa ou o órgão deu ao seu pedido. Guarde aqui com uma descrição curta; o botão Copiar põe o número na área de transferência, para colar na ligação ou no chat."],
  acontecimento: ["Acontecimento", "Uma linha na história do processo: o que aconteceu, quando, e as provas (print, gravação, PDF). Escreva logo depois da ligação ou da resposta, enquanto lembra dos detalhes."],
  anexos: ["Fotos e anexos", "As imagens abrem no visor com zoom; as gravações tocam aqui mesmo; PDF e outros arquivos abrem no navegador. Tudo fica guardado na sua conta, até 50 MB por arquivo."],
  gravar: ["Gravar", "Grava um áudio aqui mesmo, quando o aparelho deixa usar o microfone. A gravação vira um anexo do acontecimento. Se o aparelho não deixar, grave no celular e use o Compartilhar para mandar o arquivo para a Caixa de entrada."],
  proximaacao: ["Próxima ação", "O passo concreto que move o processo agora: ligar, mandar um e-mail, levar um documento. Ela vai para Próximas ações; se você está esperando a resposta de alguém, vai para Aguardando, com o nome de quem."],
  resolver: ["Resolver", "Marca o processo como resolvido: ele sai de Em andamento e fica em Resolvidos, com a data. Arquivar guarda sem dizer que deu certo. Os dois voltam com Reabrir."],
  memoria: ["Memória", "Tudo o que você guardou e o que já fez: as anotações por pasta, os concluídos dia a dia com as milhas, o Progresso (as milhas da semana ou do mês, por dia, por rota e por plano), o lixo e o registro de cada mudança. Nada aqui toca nem entra em Hoje."],
  busca: ["Buscar em tudo", "Procura nas tarefas abertas, nos passos, nas anotações, nos planos e nos processos. Com internet, procura também nos concluídos e no lixo. Toque num resultado para abri-lo. Acento e maiúscula não fazem diferença."],
  ajustes: ["Ajustes", "O tema da tela, as celebrações, o lugar no registro, os tipos de aviso, os ajustes do celular, a revisão semanal, os exemplos e a sua conta. A versão do app aparece no fim."],
  tema: ["Tema", "Automático segue o claro ou o escuro do aparelho. Claro e Escuro fixam um dos dois, em todos os aparelhos em que você entrou."],
  celebracoes: ["Celebrações", "O que acontece quando você conclui algo: um check desenhado, confete conforme o tamanho da conquista e uma vibração curta. O som vem desligado. Com a opção de reduzir movimento do aparelho ligada, fica só o resultado, sem animação."],
  sequencia: ["Sequência", "Quantos dias seguidos você concluiu pelo menos uma tarefa. Um dia sem nada feito faz a conta recomeçar no dia seguinte."],
  resgate: ["Resgate", "Tarefas abertas que ninguém tocou há mais de 30 dias. Para cada uma, decida: ainda vale (fica), vai para Um dia ou vai para o lixo. Assim nada fica esquecido num canto."],
  deslizar: ["Deslizar", "Na lista, deslize uma tarefa para a direita para concluir (dá para desfazer no aviso de baixo). Para a esquerda abre o menu rápido: Hoje, Amanhã, Agendar, Adiar ou Lixo. Um arrasto mais vertical que horizontal só rola a tela."],
  segurar: ["Segurar", "Segure uma tarefa um instante para arrastá-la: na matriz muda o quadrante, no Hoje muda o bloco, no plano muda a ordem. No PC, a tarefa que dá para arrastar se arrasta com o mouse; nas outras listas, segurar o botão do mouse abre o menu rápido."],
};

const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICO = {
  mais: svg('<path d="M12 5v14M5 12h14"/>'),
  hoje: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'),
  entrada: svg('<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/>'),
  acoes: svg('<path d="M4 6h3M4 12h3M4 18h3M10 6h10M10 12h10M10 18h10"/>'),
  planos: svg('<path d="M21 4L3 11l7 2 2 7z"/><path d="M10 13l5-4"/>'),
  arquivo: svg('<path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4"/>'),
  estrela: svg('<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z"/>'),
  lapis: svg('<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>'),
  local: svg('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0113 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>'),
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>'),
  foto: svg('<rect x="3" y="6" width="18" height="14"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/>'),
  relogio: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>'),
  sirene: svg('<path d="M7 17v-5a5 5 0 0110 0v5M5 17h14v3H5zM12 3V1.500M4.500 6L3.400 4.900M19.500 6l1.100-1.100M12 11v3"/>'),
  sino: svg('<path d="M6 17V11a6 6 0 0112 0v6l2 2H4zM10 21h4"/>'),
  torre: svg('<path d="M9 21V10h6v11M7 10h10l-1-5H8zM12 5V2M5 21h14"/>'),
  nuvem: svg('<path d="M7 17a4 4 0 010-8 5 5 0 019.6-1.2A4.5 4.5 0 0117 17z"/><path d="M12 13l-2 4h3l-2 4"/>'),
  sol: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>'),
  despejo: svg('<path d="M12 3a6 6 0 00-4 10.5V16h8v-2.5A6 6 0 0012 3zM9 19h6M10 22h4"/>'),
  lixo: svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  seta: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  voltar: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  raio: svg('<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>'),
  pessoa: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>'),
  agenda: svg('<rect x="3" y="5" width="18" height="16"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  caixa: svg('<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>'),
  check: svg('<path d="M4 12l5 5L20 6"/>'),
  processo: svg('<path d="M3 6h6l2 2h10v11H3z"/><path d="M14.5 11v4.5a1.8 1.8 0 003.6 0V10"/>'),
  busca: svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>'),
  ajustes: svg('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>'),
  semana: svg('<rect x="2.5" y="5" width="19" height="14"/><path d="M2.5 9.5h19M5.2 9.5V19M7.9 9.5V19M10.6 9.5V19M13.4 9.5V19M16.1 9.5V19M18.8 9.5V19"/>'),
  amanha: svg('<path d="M3 18h18M6.5 18a5.5 5.5 0 0111 0M12 6v3M4.6 10.6l2 1.4M19.4 10.6l-2 1.4M8 21h8"/>'),
  gravar: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5" fill="currentColor"/>'),
  anexo: svg('<path d="M20 11.5l-7.8 7.8a5 5 0 01-7.1-7.1L13 4.4a3.3 3.3 0 014.7 4.7l-7.8 7.8a1.7 1.7 0 01-2.4-2.4L15 7.1"/>'),
  copiar: svg('<rect x="8" y="8" width="12" height="12"/><path d="M16 8V4H4v12h4"/>'),
  opcoes: svg('<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>'),
  subir: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  descer: svg('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  bandeira: svg('<path d="M6 21V4M6 4h11l-2.5 4L17 12H6"/>'),
  aviao: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22 12c0 .8-.9 1.4-2 1.4h-5.2L9.6 21H7.4l2.4-7.6H5.6L4 15.6H2.4L3.3 12l-.9-3.6H4l1.6 2.2h4.2L7.4 3h2.2l5.2 7.6H20c1.1 0 2 .6 2 1.4z"/></svg>',
};
const ajuda = chave => `<button type="button" class="ajuda" data-ajuda="${chave}" title="${esc(AJUDA[chave] ? AJUDA[chave][1] : "")}" aria-label="O que é isto?">?</button>`;

"use strict";
/* O nucleo da cabine nova: o estado da tela (T), o registro do que cada modulo de tela sabe fazer, o desenho
   da pagina, a navegacao entre as abas, a pilha de folhas presa ao historico e as pecas que toda folha usa
   (brinde, confirmar, campos, trava do toque duplo).

   Cada modulo de tela, ao carregar, chama registrarTela("rota", fn), registrarAba(...), registrarAcoes({...}),
   registrarForms({...}), registrarAjuda({...}) e, se precisa buscar algo ao entrar na aba, registrarEntrada("rota", fn).
   O acoes.js so liga os ouvintes da pagina e da a partida.

   Folhas em pilha: abrirFolha empilha e marca o historico (history.pushState({ pv: n })), entao o voltar do
   Android (popstate) fecha a folha de cima em vez de sair do app. fecharFolha fecha a de cima e, se foi ela
   que marcou o historico, volta uma entrada (history.back), cujo eco o popstate ignora. */

/* subs: a sub de cada aba (o segmento Agora/Hoje/Amanha/Semana/Agenda mora em subs.hoje) */
const T = { rota: "hoje", subs: { hoje: "hoje", acoes: "todas", planos: "voos", memoria: "anotacoes" }, ctx: "", quem: "", fHora: "", fData: "", fRota: "", fLista: "",
  busca: "", planoAberto: null, processoAberto: null, ordenar: null, hangarFechado: new Set(), anotFechado: new Set(), torre: { ctx: "", min: 0 } };
const subAtual = () => T.subs[T.rota];
const Agenda = { estado: "indisponivel" };  // a Google Agenda saiu da pagina na 4.0; o nativo.js ainda pergunta por ela
const Cap = { fotos: null, ditado: null };   // o que este aparelho oferece: guardar fotos e anexos, ditar
const $ = (s, r) => (r || document).querySelector(s);

/* ---------- o registro dos modulos ---------- */
const TELAS = {}, ACOES = {}, FORMS = {}, ABAS = [], ENTRADAS = {};
function registrarTela(rota, fn) { TELAS[rota] = fn; }
/* O que uma aba faz ao entrar nela (pedir ao banco o que nao fica na memoria): um por aba. Roda so quando a aba muda
   (navegar), nunca ao desenhar. */
function registrarEntrada(rota, fn) { ENTRADAS[rota] = fn; }
function registrarAcoes(obj) { Object.assign(ACOES, obj); }
function registrarForms(obj) { Object.assign(FORMS, obj); }
function registrarAjuda(obj) { Object.assign(AJUDA, obj); }
/* icone: um dos ICO (SVG); ordem: a posicao na barra. Registrar de novo a mesma rota troca a aba. */
function registrarAba(rota, nome, icone, ordem) {
  const k = ABAS.findIndex(a => a.rota === rota);
  if (k >= 0) ABAS.splice(k, 1);
  ABAS.push({ rota, nome, icone, ordem });
  ABAS.sort((a, b) => a.ordem - b.ordem);
}

/* ---------- desenhar ---------- */
let desenhoAnterior = null;  // "rota|tamanho da pilha" do ultimo desenho: so a mudanca disso anima a troca de tela
/* pinturas: quantas vezes a pagina foi pintada. A transicao de tela pinta depois (no quadro seguinte); se um desenho mais
   novo pintou nesse meio tempo, a tela ja esta certa e a pintura adiada nao a refaz: refazer apagaria o que veio depois
   (o fantasma da linha concluida pela Ficha, hjFantasma). telaPintada: qual tela o ultimo desenho mostrou. */
let pinturas = 0, telaPintada = "", midiaEsperada = null;
function desenhar() {
  if (adiarDesenho()) return;  // arrastando (arrastar.js): a tela e refeita quando ele soltar
  if (typeof ajAplicarTema === "function") ajAplicarTema();  // o tema do cfg no <html> (ajustes.js, que carrega depois)
  if (esperarMidia()) { avisarAndroid(); return; }  // um audio tocando: a tela espera ele pausar; os lembretes do Android nao
  const marca = T.rota + "|" + pilhaDeFolhas.length, mudou = desenhoAnterior !== null && marca !== desenhoAnterior;
  desenhoAnterior = marca;
  if (mudou && typeof document.startViewTransition === "function") {
    const vista = pinturas;
    document.startViewTransition(() => { if (pinturas === vista) pintarPagina(); });
  } else pintarPagina();
}
/* A tela que o desenho mostra: a aba, a sub e o plano ou processo aberto (a mesma chave = refazer a mesma tela). */
const chaveDaTela = () => [!!PV.precisaEntrar, !!PV.pronto, T.rota, subAtual(), T.planoAberto || "", T.processoAberto || ""].join("|");
/* Um audio ou video da tela tocando (a gravacao na linha do tempo do processo): refazer a tela trocaria o elemento e
   pararia o que ele ouve (um dado ao vivo, a internet que volta, o "Enviando"). O desenho da MESMA tela espera ele pausar
   ou acabar e sai uma vez so; trocar de tela nao espera. As folhas por cima desenham normalmente (redesenharFolha).
   Tocando de verdade: sem pausa, sem fim, sem erro e com dados adiante (readyState > 2, HAVE_FUTURE_DATA). Um audio que
   deu erro ou travou sem dados fica com paused falso para sempre: contaria como tocando, e a tela nunca mais seria
   refeita. Erro, travada (stalled), desistencia (abort) e esvaziar (emptied) soltam o desenho que esperava mesmo que o
   elemento ainda pareca tocar; pausa e fim soltam pelo estado dele. */
const midiaTocando = el => !el.paused && !el.ended && !el.error && Number(el.readyState) > 2;
const SOLTAM_PELO_ESTADO = ["pause", "ended"], SOLTAM_SEMPRE = ["error", "stalled", "abort", "emptied"];
let desenhoSolto = false;  // o proximo desenho sai mesmo com o audio parecendo tocar
function esperarMidia() {
  if (desenhoSolto) { desenhoSolto = false; return false; }
  const palco = document.getElementById("palco");
  if (!palco || typeof palco.querySelectorAll !== "function" || chaveDaTela() !== telaPintada) return false;
  const tocando = [...palco.querySelectorAll("audio, video")].find(midiaTocando);
  if (!tocando) return false;
  if (midiaEsperada !== tocando) {
    midiaEsperada = tocando;
    const ouvintes = [...SOLTAM_PELO_ESTADO, ...SOLTAM_SEMPRE].map(tipo => [tipo, () => {
      for (const [t, fn] of ouvintes) tocando.removeEventListener(t, fn);
      if (midiaEsperada !== tocando) return;
      midiaEsperada = null;
      desenhoSolto = SOLTAM_SEMPRE.includes(tipo);
      desenhar();
    }]);
    for (const [t, fn] of ouvintes) tocando.addEventListener(t, fn);
  }
  return true;
}
/* Onde cada audio ou video da tela parou (pelo data-anexo, o caminho do arquivo): o desenho novo troca o elemento, e o
   audio pausado voltaria ao 0:00. A posicao volta no elemento novo quando ele carregar (preload="none": ao tocar). Um
   elemento que ainda nao carregou deixa guardada a posicao que esperava; um que voltou ao comeco ou acabou a esquece. */
const posicoesDaMidia = new Map();
const midiasDaTela = raiz => (raiz && typeof raiz.querySelectorAll === "function" ? [...raiz.querySelectorAll("audio[data-anexo], video[data-anexo]")] : []);
function lembrarPosicoes(raiz) {
  for (const el of midiasDaTela(raiz)) {
    const k = el.dataset && el.dataset.anexo;
    if (!k || !(Number(el.readyState) >= 1)) continue;
    if (el.ended || !(el.currentTime > 0)) posicoesDaMidia.delete(k); else posicoesDaMidia.set(k, el.currentTime);
  }
}
function voltarPosicoes(raiz) {
  if (!posicoesDaMidia.size) return;
  for (const el of midiasDaTela(raiz)) {
    const t = el.dataset && posicoesDaMidia.get(el.dataset.anexo);
    if (!t) continue;
    const por = () => { try { el.currentTime = t; } catch (e) { /* sem posicao: comeca do inicio */ } };
    if (Number(el.readyState) >= 1) por(); else el.addEventListener("loadedmetadata", por, { once: true });
  }
}
function pintarPagina() {
  pinturas++;
  telaPintada = chaveDaTela();
  midiaEsperada = null;  // a tela nova tem os seus proprios audios
  const palco = document.getElementById("palco"), ativo = document.activeElement;
  const foco = ativo && ativo.id && palco.contains && palco.contains(ativo) ? { id: ativo.id, valor: ativo.value, ini: ativo.selectionStart, fim: ativo.selectionEnd } : null;
  lembrarPosicoes(palco);
  palco.innerHTML = telaAtual();
  const fora = !!PV.precisaEntrar;  // antes de entrar: sem cabecalho, sem abas e sem "+"
  const topo = document.getElementById("topo"), barra = document.getElementById("abas"), mais = document.getElementById("mais");
  topo.hidden = fora; barra.hidden = fora; mais.hidden = fora;
  topo.innerHTML = fora ? "" : cabecalhoDaPagina();
  barra.innerHTML = fora ? "" : abas();
  if (foco) {
    const el = document.getElementById(foco.id);
    if (el) { el.value = foco.valor; el.focus({ preventScroll: true }); try { el.setSelectionRange(foco.ini, foco.fim); } catch (e) { /* campo sem selecao */ } }
  }
  nomearFichas(palco);
  mostrarEscolhidas(palco);
  preencherFotos(palco);
  preencherAnexos(palco);
  voltarPosicoes(palco);
  if (typeof ligarGestos === "function") ligarGestos(palco);  // gestos.js
  ligarArrastar();
  avisarAndroid();
  if (typeof atualizarCronometro === "function") atualizarCronometro();  // o timer de foco
}
/* No PC (mouse) a grade e o halo rolam com a pagina (estilo.css, "no PC"), e o topo, parado no alto, repinta esse fundo:
   rolando, o fundo do topo anda o mesmo tanto, e grade e halo seguem sem degrau na borda de baixo dele. So aparencia; no
   celular a camada e parada e o fundo do topo tambem. */
const TOPO_NO_PC = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(hover: hover) and (pointer: fine)") : null;
function fundoDoTopo() {
  const topo = document.getElementById("topo");
  if (topo) topo.style.backgroundPositionY = TOPO_NO_PC.matches && window.scrollY ? -window.scrollY + "px" : "";
}
if (TOPO_NO_PC && window.addEventListener) window.addEventListener("scroll", fundoDoTopo, { passive: true });
/* As fichas levam o nome do item para deslizarem de um lugar para outro na troca de tela. Lista longa fica sem
   nome (animar cada uma custa caro) e um nome repetido estragaria a transicao inteira: so o primeiro leva. */
function nomearFichas(palco) {
  const linhas = palco.querySelectorAll ? [...palco.querySelectorAll(".ficha[data-id]")] : [];
  if (linhas.length > 60) return;
  const usados = new Set();
  for (const f of linhas) {
    const nome = "item-" + String(f.dataset.id).replace(/[^\w-]/g, "_");
    if (usados.has(nome)) continue;
    usados.add(nome);
    f.style.viewTransitionName = nome;
  }
}
/* Todo desenho novo comeca o trilho que rola de lado do inicio: a pilula escolhida mais a direita (a Matriz das Acoes,
   o Registro da Memoria, o sabado da grade) ficava escondida no celular. O trilho rola so o bastante para ela aparecer. */
function mostrarEscolhidas(raiz) {
  if (!raiz || typeof raiz.querySelectorAll !== "function") return;
  for (const t of raiz.querySelectorAll(".trilho")) {
    if (!(t.scrollWidth > t.clientWidth) || typeof t.querySelector !== "function") continue;
    const p = t.querySelector('.pilula[aria-pressed="true"], .pilula[aria-selected="true"]');
    if (!p) continue;
    const a = t.getBoundingClientRect(), b = p.getBoundingClientRect();
    if (b.right > a.right) t.scrollLeft += b.right - a.right + 16;
    else if (b.left < a.left) t.scrollLeft -= a.left - b.left + 16;
  }
}
function telaAtual() {
  if (PV.precisaEntrar) return telaEntrar();
  if (!PV.pronto) return PV.erro ? `<div class="aviso">${esc(PV.erro)}</div>` : esqueleto(4);
  const tela = TELAS[T.rota];
  const fila = PV.pendentes ? `<div class="aviso"><span>${plural(PV.pendentes, "mudança esperando", "mudanças esperando")} a internet voltar. Nada se perde.</span>${ajuda("fila")}</div>` : "";
  return (PV.erro ? `<div class="aviso">${esc(PV.erro)}</div>` : "") + fila + (tela ? tela() : vazio("Em obras", "Esta parte da cabine ainda está sendo montada."));
}
function abas() {
  const n = PV.pronto ? abertos("entrada").length : 0;
  return '<div class="marca" aria-hidden="true">PLANO<br>DE VOO</div>' + ABAS.map(a => `<button type="button" data-ir="${esc(a.rota)}" aria-current="${T.rota === a.rota ? "page" : "false"}">${a.icone}<span>${esc(a.nome)}</span>${
    a.rota === "entrada" && n ? `<span class="conta">${n}</span>` : ""}</button>`).join("");
}
function cabecalhoDaPagina() {
  const aba = ABAS.find(a => a.rota === T.rota);
  return `<h1>${aba ? esc(aba.nome) : "Plano de Voo"}</h1><div class="topo-botoes">
    <button type="button" class="bt-icone" data-acao="busca" aria-label="Buscar em tudo" title="Buscar (tecla /)">${ICO.busca}</button>
    <button type="button" class="bt-icone" data-acao="ajustes" aria-label="Ajustes">${ICO.ajustes}</button></div>`;
}
function navegar(rota, sub) {
  const trocou = T.rota !== rota;
  T.rota = rota;
  if (sub) T.subs[rota] = sub;
  if (rota !== "planos") {
    T.planoAberto = null; T.processoAberto = null;
    if (typeof procPararGravacao === "function") procPararGravacao();  // a gravacao do processo nao segue sem a tela dele
  }
  if (location.hash !== "#" + rota && !escreverNoHistorico(() => history.replaceState(history.state, "", "#" + rota))) location.hash = rota;
  if (trocou) entrarNaAba(rota);  // antes do desenho: a primeira tela ja mostra o "buscando"
  desenhar();
  if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);
}
/* O gancho que quebra (ou cuja promessa e recusada) nunca impede a troca de aba. O endereco trocado a mao (hashchange,
   enderecoMudou) tambem passa por navegar. */
function entrarNaAba(rota) {
  const fn = ENTRADAS[rota];
  if (typeof fn !== "function") return;
  try {
    const r = fn();
    if (r && typeof r.catch === "function") r.catch(() => {});
  } catch (e) { /* a navegacao segue */ }
}

/* ---------- o historico do navegador ---------- */
/* history.back e history.go sao assincronos: o popstate deles chega depois, quando o codigo que fechou a folha ja
   abriu outra ou trocou de aba. Por isso cada volta nossa e contada ate o popstate dela chegar; nesse meio tempo,
   o que se escreveria no historico (pushState da folha nova, replaceState da aba) espera e sai na ordem quando a
   ultima volta chega. O popstate e o hashchange que essas voltas causam sao consumidos, sem fechar folha nem
   trocar de aba: quando a ultima chega, o endereco volta a dizer a aba da tela, e um hashchange atrasado le esse
   endereco e nao faz nada. Se o navegador nao responder em 1,5 s, o que esperava sai assim mesmo. */
let voltasNoAr = 0, relogioDasVoltas = 0;
const escritasEmEspera = [];  // { fazer(), folha? }: a folha cujo pushState espera (fechar a folha cancela o dela)
/* O historico pode faltar (pagina num quadro sem permissao): sem ele, a folha fecha so pelo X. */
function noHistorico(fazer) { try { fazer(); return true; } catch (e) { return false; } }
function escreverNoHistorico(fazer, folha) {
  if (!voltasNoAr) return noHistorico(fazer);
  escritasEmEspera.push({ fazer, folha });
  return true;
}
function voltarNoHistorico(passos) {
  if (!noHistorico(() => (passos === 1 ? history.back() : history.go(-passos)))) return;
  voltasNoAr++;
  clearTimeout(relogioDasVoltas);
  relogioDasVoltas = setTimeout(terminarVoltas, 1500);
}
/* A folha fechou antes de o pushState dela sair: nao ha entrada para voltar, so a escrita a esquecer. */
function esquecerEscritaDa(f) {
  const k = escritasEmEspera.findIndex(e => e.folha === f);
  if (k < 0) return false;
  escritasEmEspera.splice(k, 1);
  return true;
}
function terminarVoltas() {
  clearTimeout(relogioDasVoltas);
  voltasNoAr = 0;
  for (const e of escritasEmEspera.splice(0)) noHistorico(e.fazer);
  acertarEndereco();
}
/* o endereco mostra a aba que esta na tela, mesmo depois de voltar para uma entrada antiga */
function acertarEndereco() { if (location.hash !== "#" + T.rota) noHistorico(() => history.replaceState(history.state, "", "#" + T.rota)); }
/* A partida (acoes.js): depois do F5 a entrada atual guarda o { pv } da folha que estava aberta, mas a pagina nova abre
   sem folha. Sem zerar, a proxima folha marcaria { pv: 1 } por cima e o primeiro voltar (que cai no { pv: 2 } velho) nao
   fecharia nada. O estado sai; o endereco fica como esta. */
function zerarEntradaDoHistorico() { noHistorico(() => { if (history.state != null) history.replaceState(null, ""); }); }
/* popstate: o eco de uma volta nossa so e contado; o resto e o voltar do Android ou do navegador. Seguir um link #item=
   com a pagina aberta tambem avisa o popstate (antes do hashchange, conferido no Edge): esse nao e o voltar, e o
   enderecoMudou que abre a tarefa (nenhuma entrada fica com #item=: o link e trocado pela aba assim que e lido). */
function historicoVoltou(ev) {
  if (voltasNoAr) {
    if (--voltasNoAr === 0) terminarVoltas();
    return;
  }
  if (pedidoDoEndereco(location.hash) || location.hash.startsWith("#conectar=")) return;  // quem trata e o enderecoMudou
  folhaVoltou(ev);
  acertarEndereco();
}
/* hashchange: com uma volta nossa no ar, e dela (o endereco e acertado quando ela chegar); o link #item= abre a
   tarefa; outra aba no endereco (link ou digitada) troca de aba */
function enderecoMudou() {
  if (voltasNoAr) return;
  // um link de conexao colado na barra de endereco com a pagina ja aberta: so a partida le o #conectar=
  if (location.hash.startsWith("#conectar=")) { location.reload(); return; }
  if (lerItemDoEndereco()) return;
  const r = location.hash.slice(1);
  if (TELAS[r] && r !== T.rota) navegar(r);
}
if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("popstate", historicoVoltou);
  window.addEventListener("hashchange", enderecoMudou);
}

/* ---------- folhas em pilha ---------- */
/* Uma folha: { desenhar(): html, cheia?, classe?, guardar?() (passa o que esta escrito nos campos para o estado
   dela), aoFechar?(), viva? (redesenha quando os dados mudam), ...o estado dela }. */
const pilhaDeFolhas = [];
let folhaAtual = null;  // a folha de cima, ou null
function abrirFolha(f) {
  if (f === folhaAtual) return redesenharFolha();
  guardarDigitado();  // a de baixo sai da tela: o que estava escrito nela vai para o estado dela
  pilhaDeFolhas.push(f);
  folhaAtual = f;
  /* o pv e a altura dela na pilha quando o pushState sai (pode esperar uma volta chegar) */
  f.empilhou = escreverNoHistorico(() => history.pushState({ pv: pilhaDeFolhas.indexOf(f) + 1 }, ""), f);
  redesenharFolha();
  marcarMais(true);
}
function redesenharFolha(focoSel) {
  const f = folhaAtual;
  if (!f) return;
  if (!document.getElementById("veu")) {
    const veu = document.createElement("div");
    veu.id = "veu";
    veu.innerHTML = '<div id="folha" role="dialog" aria-modal="true"></div>';
    document.body.appendChild(veu);
  }
  const el = document.getElementById("folha");
  el.className = [f.cheia ? "cheia" : "", f.classe || ""].filter(Boolean).join(" ");
  el.innerHTML = f.desenhar();
  mostrarEscolhidas(el);
  preencherFotos(el);
  preencherAnexos(el);
  if (el.querySelector("[data-solta]")) ligarArrastar();
  const alvo = el.querySelector(focoSel || "[data-foco]");
  if (alvo) {
    alvo.focus({ preventScroll: true });
    if (alvo.value && alvo.setSelectionRange) { try { alvo.setSelectionRange(alvo.value.length, alvo.value.length); } catch (e) { /* tipo sem selecao */ } }
  }
}
/* Tira a folha de cima. peloVoltar: o navegador ja voltou o historico (popstate), nao ha o que voltar. */
function tirarDoTopo(peloVoltar) {
  const f = pilhaDeFolhas.pop();
  if (!f) return null;
  if (f.guardar) f.guardar();
  folhaAtual = pilhaDeFolhas[pilhaDeFolhas.length - 1] || null;
  if (folhaAtual) redesenharFolha("#nenhum");  // a de baixo volta como estava, sem pular o teclado
  else { const veu = document.getElementById("veu"); if (veu) veu.remove(); marcarMais(false); }
  if (!peloVoltar && f.empilhou && !esquecerEscritaDa(f)) voltarNoHistorico(1);
  if (f.aoFechar) f.aoFechar();
  return f;
}
function fecharFolha() {
  if (!tirarDoTopo(false)) return;
  desenhar();
  if (!folhaAtual && typeof abrirTempoPendente === "function") abrirTempoPendente();  // o Tempo! que esperou a folha fechar
}
function fecharTodasAsFolhas() {
  if (!pilhaDeFolhas.length) return;
  guardarDigitado();
  const fechadas = pilhaDeFolhas.splice(0).reverse();
  let marcadas = 0;
  for (const f of fechadas) if (f.empilhou && !esquecerEscritaDa(f)) marcadas++;
  folhaAtual = null;
  const veu = document.getElementById("veu"); if (veu) veu.remove();
  marcarMais(false);
  if (marcadas) voltarNoHistorico(marcadas);
  for (const f of fechadas) if (f.aoFechar) f.aoFechar();
  desenhar();
}
/* O voltar do Android ou do navegador: fecha as folhas acima da entrada do historico onde ele chegou (um estado sem
   pv, como o do visor, vale como a pagina sem folha). */
function folhaVoltou(ev) {
  const pv = Number((ev && ev.state && ev.state.pv) || 0);
  let sobram = pilhaDeFolhas.length - pv;
  if (sobram <= 0) return;
  while (sobram-- > 0) tirarDoTopo(true);
  desenhar();
  if (!folhaAtual && typeof abrirTempoPendente === "function") abrirTempoPendente();  // como no fecharFolha
}
/* a folha volta a mostrar o comeco dela (a missao nova da torre, por exemplo) */
const folhaNoTopo = () => { const f = document.getElementById("folha"); if (f) f.scrollTop = 0; };
const ROTULO_DO_MAIS = "Novo: tirar da cabeça";
function marcarMais(aberta) {
  const mais = document.getElementById("mais");
  if (!mais) return;
  mais.setAttribute("aria-expanded", String(aberta));
  mais.setAttribute("aria-label", aberta ? "Fechar a folha" : ROTULO_DO_MAIS);
}
function guardarDigitado() { if (folhaAtual && folhaAtual.guardar) folhaAtual.guardar(); }

/* ---------- campos da folha aberta ---------- */
const valor = sel => { const el = document.querySelector("#folha " + sel); return el ? el.value : ""; };
const marcado = sel => { const el = document.querySelector("#folha " + sel); return !!(el && el.checked); };
const temCampo = sel => !!document.querySelector("#folha " + sel);

/* ---------- trava do toque duplo ---------- */
/* Quando os botoes mudam de lugar (uma folha abre onde estava outro botao), o segundo toque do mesmo dedo cai
   no botao novo. Por 600 ms depois de botoesMudaram, toqueRepetido() diz que o toque e esse eco. */
const ESPERA_DO_TOQUE = 600;
let botoesMudaramEm = 0;
const botoesMudaram = () => { botoesMudaramEm = agora(); };
const toqueRepetido = () => agora() - botoesMudaramEm < ESPERA_DO_TOQUE;

/* ---------- brinde, balao e confirmar ---------- */
let relogioBrinde = 0, desfazerAtual = null;
function brinde(texto, desfazer) {
  let b = document.getElementById("brinde");
  if (!b) { b = document.createElement("div"); b.id = "brinde"; b.setAttribute("role", "status"); document.body.appendChild(b); }
  b.textContent = texto;
  desfazerAtual = desfazer || null;
  if (desfazer) { const bt = document.createElement("button"); bt.type = "button"; bt.textContent = "Desfazer"; bt.dataset.acao = "desfazer"; b.appendChild(bt); }
  clearTimeout(relogioBrinde);
  relogioBrinde = setTimeout(() => { b.remove(); desfazerAtual = null; }, desfazer ? 6000 : 3800);
}
function fecharBalao() { const b = document.getElementById("balao"); if (b) b.remove(); }
function mostrarBalao(bt) {
  const ja = document.getElementById("balao"), mesma = ja && ja.dataset.de === bt.dataset.ajuda;
  fecharBalao();
  if (mesma) return;
  const dado = AJUDA[bt.dataset.ajuda];
  if (!dado) return;
  const b = document.createElement("div");
  b.id = "balao"; b.dataset.de = bt.dataset.ajuda; b.setAttribute("role", "tooltip");
  const t = document.createElement("b"); t.textContent = dado[0]; b.appendChild(t); b.appendChild(document.createTextNode(dado[1]));
  document.body.appendChild(b);
  const r = bt.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight;
  b.style.left = Math.max(16, Math.min(window.innerWidth - w - 16, r.left - 24)) + "px";
  b.style.top = (r.bottom + 8 + h > window.innerHeight ? Math.max(8, r.top - h - 8) : r.bottom + 8) + "px";
}
/* Uma folha pequena: a pergunta, Cancelar e o botao que faz. Cancelar so fecha (a folha de baixo volta). */
/* mais: { html: o texto ja e HTML seguro (quem chama passa o que e de fora por esc), cancelar: o rotulo do botao que
   desiste, aoFechar: roda quando a pergunta fecha, confirmada ou nao } */
function confirmar(texto, botao, fn, mais = {}) {
  botoesMudaram();  // ela abre onde estava o botao que a chamou
  abrirFolha({ classe: "pequena", aoConfirmar: fn, aoFechar: mais.aoFechar, desenhar: () => cabecalhoFolha("Confirmar") + `<p class="pergunta">${mais.html ? texto : esc(texto)}</p>` +
    rodape(`<button type="button" class="bt leve" data-acao="fechar-folha">${esc(mais.cancelar || "Cancelar")}</button><button type="button" class="bt forte" data-acao="confirmar-ok">${esc(botao)}</button>`) });
}

/* ---------- pequenas pecas de texto ---------- */
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const secao = (titulo, chave, corpo, extra) => `<section class="secao"><header><div class="esq"><h2>${titulo}</h2>${chave ? ajuda(chave) : ""}</div>${extra || ""}</header>${corpo}</section>`;
const acharItem = id => PV.itens.get(id) || PV.arquivo.find(i => i.id === id);

/* ---------- as acoes do proprio nucleo ---------- */
registrarAcoes({
  "fechar-folha"() { fecharFolha(); },
  "confirmar-ok"() {
    if (toqueRepetido()) return;
    const fn = folhaAtual && folhaAtual.aoConfirmar;
    if (!fn) return;
    fecharFolha();
    fn();
  },
  desfazer() {
    const f = desfazerAtual;
    desfazerAtual = null;
    const b = document.getElementById("brinde"); if (b) b.remove();
    if (!f) return;
    f();
    desenhar();
    if (folhaAtual && folhaAtual.viva) redesenharFolha("#nenhum");
  },
  nada() {},
});

"use strict";
/* As pecas de tela da cabine nova. Cada uma devolve HTML a partir dos dados; todo texto do usuario passa por
   esc(). Os titulos e rotulos que vem do codigo (nao do usuario) entram como estao. */

/* o nome de um local pelo id ("" se foi apagado); as frases de lugar do registro.js usam */
const nomeCtx = c => (locais().find(x => x[0] === c) || ["", ""])[1];

/* ---------- etiquetas de um item ---------- */
/* A faixa de hora (hora-breve/perto/atrasada) vem de faixaDoHorario, da aba Hoje; antes dela existir, sem faixa. */
const SEM_FAIXA = { classe: "", texto: "" };
function etiquetas(i) {
  const e = [], hoje = diaISO(), feita = !!i.feitoEm;
  if (i.lista === "passo") e.push('<span class="etq">passo</span>');
  if ([...PV.planos.values()].some(p => p.estado === "rascunho" && p.origem === i.id)) e.push('<span class="etq mag">plano em rascunho</span>');
  if (i.sapo && !feita) e.push('<span class="etq ver">SAPO</span>');
  const deAntes = [i.hoje, i.dia].filter(d => d && d < hoje).sort()[0];
  if (deAntes && !feita) e.push(`<span class="etq amb">de ${esc(dataCurta(deAntes))}</span>`);
  if (i.dia && i.dia > hoje && !feita) { const d = dataCurta(i.dia); e.push(`<span class="etq">${/\d/.test(d) ? "dia " : ""}${esc(d)}</span>`); }
  if (i.quando) {
    const f = feita || typeof faixaDoHorario !== "function" ? SEM_FAIXA : faixaDoHorario(i.quando, agora());
    e.push(`<span class="etq ceu${f.classe ? " " + f.classe : ""}">${esc(quandoCurto(i.quando))}${f.texto ? " · " + esc(f.texto) : ""}${i.agenda ? " · agenda" : ""}</span>`);
  }
  const prazo = diaDoPrazo(i);
  if (prazo && !feita) {
    if (prazoVencido(i, agora())) e.push(`<span class="etq mag">venceu ${esc(dataCurta(prazo))}</span>`);
    else if (prazo === hoje) e.push('<span class="etq mag">vence hoje</span>');
    else e.push(`<span class="etq">prazo ${esc(dataCurta(prazo))}</span>`);
  }
  const rep = etiquetaDaSerie(i); if (rep) e.push(rep);  // a acao que se repete
  if (i.milhas === 500 && !feita) e.push('<span class="etq">500 milhas</span>');
  if (i.quando && !feita && (PV.respostas.get(i.id + "@" + i.quando) || {}).resposta === "visto") e.push('<span class="etq ver">visto</span>');
  if (i.quem && !(iaDe(i) && i.ia.estado === "com" && !feita)) e.push(`<span class="etq amb">de ${esc(i.quem)}</span>`);
  const ia = iaEtiqueta(i); if (ia) e.push(ia);
  const onde = nomesDosLugares(i); if (onde) e.push(`<span class="etq">${esc(onde)}</span>`);
  if (i.minutos) e.push(`<span class="etq">${Number(i.minutos)} min</span>`);
  const passos = contagemDePassos(i); if (passos) e.push(`<span class="etq">${esc(passos)}</span>`);  // a mae: passos feitos / total
  const p = i.plano && PV.planos.get(i.plano);
  if (p && i.lista !== "passo") e.push(`<span class="etq mag">${esc(p.destino.replace(/^Exemplo: /, "").slice(0, 22))}</span>`);
  const pr = i.processo && PV.processos.get(i.processo);
  if (pr) e.push(`<span class="etq ceu">${ICO.processo}${esc(String(pr.titulo || "Processo").slice(0, 22))}</span>`);
  if (i.urgente && i.importante) e.push('<span class="etq mag">urgente + importante</span>');
  for (const f of (i.fotos || []).slice(0, 2)) e.push(imgFoto(f, "mini-foto"));
  const anexos = (i.anexos || []).filter(a => a && a.caminho).length;
  if (anexos) e.push(`<span class="etq">${ICO.anexo}${plural(anexos, "anexo", "anexos")}</span>`);
  if (i.nota) e.push('<span class="etq">nota</span>');
  return e.join("");
}

/* ---------- ficha de item (uma linha de lista) ---------- */
/* "↳ <mae>" em cima do titulo do passo de uma tarefa (passos.js); "" quando nao e passo ou a mae esta no lixo. */
function linhaDaMae(i) {
  const mae = maeDe(i);
  return mae ? `<span class="de-mae">↳ ${esc(mae.titulo) || "(sem título)"}</span>` : "";
}
/* modo: "normal" (concluir + estrela), "triar" (a caixa abre a triagem) ou "simples" (sem estrela).
   deslizar: a ficha aceita os gestos (gestos.js); arrastavel: pode ser arrastada para uma zona (arrastar.js).
   comMae: o passo de uma tarefa (passos.js) leva "↳ <mae>" em cima do titulo; a lista de dentro da mae nao precisa. */
function fichaItem(i, { modo = "normal", etqExtra = "", arrastavel = false, deslizar = true, comMae = true } = {}) {
  const id = esc(i.id), feita = !!i.feitoEm, passo = i.lista === "passo", meta = etiquetas(i) + (etqExtra || "");
  const deMae = comMae ? linhaDaMae(i) : "";
  const caixa = modo === "triar"
    ? `<button type="button" class="caixa triar" data-acao="triar" data-id="${id}" aria-label="Fazer a triagem deste item">${ICO.seta}</button>`
    : `<button type="button" class="caixa" data-acao="concluir" data-id="${id}" aria-label="${feita ? "Reabrir" : "Concluir"}"><svg class="check" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg></button>`;
  const lado = modo === "triar" || modo === "simples" || (passo && feita) ? "" : passo
    ? `<button type="button" class="virar" data-acao="virar-tarefa" data-id="${id}">Virar tarefa</button>`
    : `<button type="button" class="estrela" data-acao="hoje" data-id="${id}" aria-pressed="${marcadaParaHoje(i) && !feita}" aria-label="Pôr ou tirar da lista de hoje">${ICO.estrela}</button>`;
  const classe = "ficha" + (feita ? " feita" : "") + (passo ? " passo" : "") + (i.sapo && !feita ? " sapo" : "");
  return `<div class="${classe}" data-id="${id}"${deslizar ? " data-deslizar" : ""}${arrastavel ? ` data-arrasta="${id}"` : ""}>${caixa}<button type="button" class="corpo" data-acao="editar" data-id="${id}">` +
    `${deMae}<span class="titulo">${esc(i.titulo) || '<span class="apagado">(sem título)</span>'}</span>${meta ? `<span class="meta">${meta}</span>` : ""}</button>${lado}</div>`;
}
const fichas = (lista, opts) => `<div class="fichas">${lista.map(i => fichaItem(i, opts)).join("")}</div>`;

/* ---------- controles ---------- */
/* itens: [[valor, texto]]; a pilula atual fica marcada; o toque chama ACOES[acao] com data-v = valor. chave: o "?" */
const pilulas = (itens, atual, acao, chave) => `<div class="trilho">${itens.map(([v, t]) =>
  `<button type="button" class="pilula" data-acao="${esc(acao)}" data-v="${esc(v)}" aria-pressed="${v === atual}">${esc(t)}</button>`).join("")}${chave ? ajuda(chave) : ""}</div>`;
/* O rotulo aponta para o controle (pelo id) e o "?" fica fora dele: dentro de um label, tocar no texto apertaria o "?". */
function campo(rotulo, html, chaveAjuda) {
  const id = (/\bid="([^"]+)"/.exec(html) || [])[1];
  const nome = id ? `<label class="rotulo" for="${id}">${rotulo}</label>` : `<span class="rotulo">${rotulo}</span>`;
  return `<div class="campo"><div class="rotulo-linha">${nome}${chaveAjuda ? ajuda(chaveAjuda) : ""}</div>${html}</div>`;
}
/* As secoes recolhiveis lembram se ele as abriu ou fechou: a tela e refeita a cada mudanca de dados. */
const dobrasLembradas = new Map();
const lembrarDobra = (id, aberta) => { dobrasLembradas.set(id, !!aberta); };
function secaoRecolhivel(id, titulo, corpo, aberta, chaveAjuda) {
  const abre = dobrasLembradas.has(id) ? dobrasLembradas.get(id) : !!aberta;
  return `<details class="dobra" id="${esc(id)}"${abre ? " open" : ""}><summary><span class="dobra-titulo">${titulo}</span>${chaveAjuda ? ajuda(chaveAjuda) : ""}</summary>` +
    `<div class="dobra-corpo">${corpo}</div></details>`;
}
/* o evento toggle nao sobe: so na captura */
if (typeof document !== "undefined" && document.addEventListener)
  document.addEventListener("toggle", ev => { const d = ev.target; if (d && d.classList && d.classList.contains("dobra") && d.id) lembrarDobra(d.id, d.open); }, true);
const vazio = (titulo, texto, botaoHtml) => `<div class="vazio"><b>${titulo}</b><p>${texto}</p>${botaoHtml || ""}</div>`;
/* enquanto os dados nao chegam: 3 a 5 barras pulsando */
const esqueleto = (n = 4) => `<div class="esqueleto" role="status" aria-label="Carregando">${"<i></i>".repeat(Math.max(3, Math.min(5, n)))}</div>`;
/* frac de 0 a 1; px de 28 a 64 */
function anel(frac, px = 40) {
  const f = Math.max(0, Math.min(1, Number(frac) || 0)), tam = Math.max(28, Math.min(64, Number(px) || 40)), volta = 2 * Math.PI * 16;
  return `<svg class="anel" width="${tam}" height="${tam}" viewBox="0 0 36 36" role="img" aria-label="${Math.round(f * 100)}%"><circle class="anel-fundo" cx="18" cy="18" r="16"/>` +
    `<circle class="anel-feito" cx="18" cy="18" r="16" stroke-dasharray="${(f * volta).toFixed(2)} ${volta.toFixed(2)}" transform="rotate(-90 18 18)"/></svg>`;
}
const cabecalhoFolha = (titulo, chaveAjuda, extraHtml) => `<header class="folha-cab"><div class="esq"><h2>${titulo}</h2>${chaveAjuda ? ajuda(chaveAjuda) : ""}</div>${extraHtml || ""}` +
  `<button type="button" class="fechar" data-acao="fechar-folha" aria-label="Fechar">${ICO.mais}</button></header>`;
const cabecalho = cabecalhoFolha;  // o nome antigo, que o agente-ia.js, o arrastar.js e o lugar.js usam
const rodape = html => `<div class="rodape">${html}</div>`;
const linhaRapida = (form, dica, botao) => `<form class="rapido" data-form="${form}" autocomplete="off"><input type="text" id="rapido-${form}" name="t" placeholder="${dica}" aria-label="${dica}" enterkeyhint="done">` +
  `<button class="bt" type="submit">${botao || "Adicionar"}</button></form>`;

/* ---------- anexos: fotos, audio e outros arquivos ({ caminho, tipo, nome }) ---------- */
/* A foto abre o visor (a conta data-k e so das imagens, como o visor as ve); o audio toca ali; o resto abre no
   navegador. O endereco de cada um e assinado depois (preencherAnexos). acaoRemover: o botao de tirar. */
function blocoAnexos(lista, acaoRemover) {
  const anexos = lista || [];
  if (!anexos.some(a => a && a.caminho)) return "";
  /* data-k do tirar: a posicao na lista recebida (a que o chamador vai mexer) */
  const tirar = k => (acaoRemover ? `<button type="button" class="tirar" data-acao="${esc(acaoRemover)}" data-k="${k}" aria-label="Tirar este anexo">${ICO.mais}</button>` : "");
  let foto = 0;
  return `<div class="anexos fotos">${anexos.map((a, k) => {
    if (!a || !a.caminho) return "";
    const tipo = String(a.tipo || ""), nome = esc(a.nome || String(a.caminho).split("/").pop()), caminho = esc(a.caminho);
    if (tipo.startsWith("image/")) return `<div class="anexo foto"><button type="button" class="ver-foto" data-acao="ver-foto" data-k="${foto++}" aria-label="Ver a foto grande">${imgFoto(a.caminho, "", nome)}</button>${tirar(k)}</div>`;
    if (tipo.startsWith("audio/")) return `<div class="anexo audio"><audio controls preload="none" data-anexo="${caminho}" aria-label="${nome}"></audio><span class="nome">${nome}</span>${tirar(k)}</div>`;
    return `<div class="anexo arquivo"><a class="bt" data-anexo="${caminho}" target="_blank" rel="noopener" aria-disabled="true">${ICO.anexo}Abrir ${nome}</a>${tirar(k)}</div>`;
  }).join("")}</div>`;
}
function preencherAnexos(raiz) {
  if (!Banco.fotos) return;
  for (const el of (raiz || document).querySelectorAll("[data-anexo]")) {
    if (el.dataset.pronto) continue;
    el.dataset.pronto = "1";
    Banco.fotos.url(el.dataset.anexo).then(u => {
      if (!String(u).startsWith("https://")) return;
      if (el.tagName === "AUDIO") el.src = u;
      else { el.href = u; el.removeAttribute("aria-disabled"); }
    }).catch(() => { el.title = "arquivo indisponível"; });
  }
}

// efeitos.js: confete, vibracao, som, contador rolando e celebrar(nivel). Nada aqui grava no Banco.
const EF_CONFETES = [60, 120, 200, 320, 500];
const EF_VIBRACAO = [[10], [15, 40, 15], [20, 40, 20, 40, 20], [30, 50, 30, 50, 30], [40, 60, 40, 60, 40, 60, 40]];
const EF_CORES = ["--destaque", "--ceu", "--ambar", "--verde"];
let efAudio = null, efConfete = null;

const efNivel = n => Math.max(1, Math.min(5, Math.round(Number(n)) || 1));
const confetesDoNivel = n => EF_CONFETES[efNivel(n) - 1];
function reduzMovimento() {
  try { return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
}
const efCfg = () => (PV.cfg && PV.cfg.celebracao) || {};
/* os Ajustes gravam { vibrar, som }; vibra (o nome antigo desta conta) tambem desliga */
const efVibra = () => { const c = efCfg(); return c.vibrar !== false && c.vibra !== false; };

function vibrar(padrao) {
  try { if (typeof navigator !== "undefined" && navigator && typeof navigator.vibrate === "function" && efVibra()) navigator.vibrate(padrao); } catch (e) { /* aparelho sem vibracao */ }
}

/* Duas notas curtas; o AudioContext nasce na primeira vez. So toca se o som estiver ligado nos ajustes. */
function som(tipo) {
  if (efCfg().som !== true) return;
  try {
    const Ctx = typeof AudioContext !== "undefined" ? AudioContext : (typeof webkitAudioContext !== "undefined" ? webkitAudioContext : null);
    if (!Ctx) return;
    if (!efAudio) efAudio = new Ctx();
    const notas = tipo === "plano" ? [523, 784] : [440, 660], t0 = efAudio.currentTime;
    notas.forEach((hz, k) => {
      const osc = efAudio.createOscillator(), ganho = efAudio.createGain(), ini = t0 + k * 0.12;
      osc.frequency.value = hz;
      ganho.gain.setValueAtTime(0.0001, ini);
      ganho.gain.exponentialRampToValueAtTime(0.12, ini + 0.02);
      ganho.gain.exponentialRampToValueAtTime(0.0001, ini + 0.18);
      osc.connect(ganho); ganho.connect(efAudio.destination);
      osc.start(ini); osc.stop(ini + 0.2);
    });
  } catch (e) { /* sem audio: a celebracao segue sem som */ }
}

/* Um passo da fisica de um confete, pelo tempo que passou (dt, em ms): os numeros sao os de um quadro de 60 Hz, e a 120 Hz
   (o S25) cada quadro anda meio passo; sem isso o confete corria o dobro no celular. A queda e a conta exata da gravidade
   (y anda vy*k + g*k*k/2), entao 60 e 120 Hz caem igual. Um dt grande (a aba que volta do fundo) anda no maximo 50 ms. */
const EF_QUADRO = 1000 / 60;
function passoDoConfete(b, dt) {
  const k = Math.max(0, Math.min(Number(dt) || 0, 50)) / EF_QUADRO;
  b.x += b.vx * k;
  b.y += (b.vy + 0.125 * k) * k;
  b.vy += 0.25 * k;
  b.vx *= Math.pow(0.99, k);
}
/* O confete: uma passada no canvas fixo, de 1,2 s, saindo de (x, y). */
function confete(quantos, x, y) {
  const tela = document.getElementById("confete");
  if (!tela || !tela.getContext) return;
  const largura = tela.width = window.innerWidth, altura = tela.height = window.innerHeight, pincel = tela.getContext("2d");
  if (!pincel) return;
  const css = typeof getComputedStyle === "function" ? getComputedStyle(document.documentElement) : null;
  const cores = EF_CORES.map((v, k) => (css && css.getPropertyValue(v).trim()) || ["#5a3fd6", "#1b6aad", "#965800", "#19754d"][k]);
  const ox = x == null ? largura / 2 : x, oy = y == null ? altura * 0.6 : y;
  const bolas = Array.from({ length: quantos }, () => {
    const ang = Math.random() * Math.PI * 2, vel = 2 + Math.random() * 7;
    return { x: ox, y: oy, vx: Math.cos(ang) * vel, vy: Math.sin(ang) * vel - 4, r: 2 + Math.random() * 3, cor: cores[Math.floor(Math.random() * cores.length)] };
  });
  const dur = 1200, ini = performance.now();
  let anterior = ini;
  tela.classList.add("ativo");
  efConfete = ini;
  const quadro = agora => {
    if (efConfete !== ini) return;  // outra celebracao tomou o canvas
    const t = agora - ini, dt = agora - anterior;
    anterior = agora;
    pincel.clearRect(0, 0, largura, altura);
    if (t >= dur) { tela.classList.remove("ativo"); return; }
    pincel.globalAlpha = 1 - t / dur;
    for (const b of bolas) { passoDoConfete(b, dt); pincel.fillStyle = b.cor; pincel.fillRect(b.x, b.y, b.r * 1.6, b.r); }
    requestAnimationFrame(quadro);
  };
  requestAnimationFrame(quadro);
}

/* nivel 1 a 5: confete proporcional, vibracao do nivel e som se ligado; { texto } sobe como "+250".
   carimbo: o texto vira um carimbo (borda, inclinado, entra grande e assenta, depois some): POUSOU e RESOLVIDO.
   aviao: o aviao sobe junto com o texto e some (a caixa de entrada esvaziada). O desenho e todo do estilo.css. */
function celebrar(nivel, { x, y, texto, carimbo = false, aviao = false } = {}) {
  const n = efNivel(nivel);
  vibrar(EF_VIBRACAO[n - 1]);
  som(n >= 5 ? "plano" : "feito");
  if (reduzMovimento()) return;
  try { confete(confetesDoNivel(n), x, y); } catch (e) { /* sem canvas: fica sem confete */ }
  if (texto) {
    const el = document.createElement("div");
    el.className = "milhas-voa" + (carimbo ? " carimbo" : "") + (aviao ? " decola" : "");
    if (aviao) el.innerHTML = `<span class="decola-aviao" aria-hidden="true">${ICO.aviao}</span><span>${esc(texto)}</span>`;
    else el.textContent = texto;
    el.style.left = (x == null ? window.innerWidth / 2 : x) + "px";
    el.style.top = (y == null ? window.innerHeight * (carimbo ? 0.45 : 0.6) : y) + "px";
    document.body.appendChild(el);
    setTimeout(() => el.remove(), carimbo || aviao ? 1700 : 900);
  }
}

/* O numero sobe de `de` a `para` em `ms`. Com movimento reduzido, so o valor final. */
function contadorRolando(el, de, para, ms = 600) {
  if (!el) return;
  if (reduzMovimento() || typeof requestAnimationFrame !== "function") { el.textContent = String(para); return; }
  const ini = performance.now();
  const passo = agora => {
    const f = Math.min(1, (agora - ini) / ms);
    el.textContent = String(Math.round(de + (para - de) * (1 - Math.pow(1 - f, 3))));
    if (f < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

/* O aviao encosta na pista do dia: a classe pousou no ceu. */
function pousarAviao() {
  const ceu = document.querySelector(".ceu-do-dia");
  if (ceu) ceu.classList.add("pousou");
}

// gestos.js: deslizar e segurar nas fichas ([data-deslizar]). Um ouvinte so, na raiz, por delegacao.
const GES_LIMIAR = 44, GES_TRAVA = 10, GES_SEGURAR = 350;

/* A decisao pura: o que o dedo fez ate agora (dx, dy em px; dt em ms desde que encostou).
   Os primeiros `trava` px escolhem o eixo: mais vertical que horizontal e rolar. */
function decidirGesto(dx, dy, dt, { limiar = GES_LIMIAR, trava = GES_TRAVA } = {}) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ay > ax && ay >= trava) return "rolar";
  if (ax >= limiar && ax > ay) return dx > 0 ? "direita" : "esquerda";
  if (ax < trava && ay < trava && dt >= GES_SEGURAR) return "segurar";
  return null;
}

/* Direita conclui: a acao `concluir` e dona do brinde, do desfazer e da celebracao. Ela vai com para: "feita", entao uma
   tarefa ja feita nunca e reaberta pelo gesto (o brinde diz que ja estava concluida). Esquerda abre o menu rapido. */
function executarGesto(gesto, id) {
  if (gesto === "direita") {
    if (typeof ACOES.concluir === "function") ACOES.concluir({ id, origem: "gesto", para: "feita" });
  } else if (gesto === "esquerda" || gesto === "segurar") {
    if (typeof ACOES["menu-rapido"] === "function") ACOES["menu-rapido"]({ id });
  }
}

/* O arrastar.js pegou a ficha (o arrasto comecou: ele marca body.arrastando). Na mesma ficha, arrastar ganha: com o mouse
   ele comeca aos 6 px, antes de o deslizar travar o eixo (10 px); no toque, so depois de segurar. */
const gesArrastando = () => { const b = typeof document !== "undefined" && document.body; return !!(b && b.classList && b.classList.contains("arrastando")); };

function gesLimpar(g) {
  if (g.ficha) { g.ficha.style.transform = ""; g.ficha.classList.remove("deslizando"); delete g.ficha.dataset.lado; }
  if (g.fundo) g.fundo.remove();
  clearTimeout(g.relogio);
}

function ligarGestos(raiz) {
  if (!raiz || !raiz.dataset || raiz.dataset.gestos === "1") return;
  raiz.dataset.gestos = "1";
  let g = null, engoliu = 0;
  const soltar = () => { if (g) gesLimpar(g); g = null; };

  raiz.addEventListener("pointerdown", ev => {
    soltar();
    const ficha = ev.target.closest && ev.target.closest("[data-deslizar]");
    if (!ficha || ev.isPrimary === false || (ev.pointerType === "mouse" && ev.button !== 0)) return;
    g = { ficha, id: ficha.dataset.id, x0: ev.clientX, y0: ev.clientY, t0: Date.now(), eixo: null, pointerId: ev.pointerId, toque: ev.pointerType !== "mouse", fundo: null, relogio: 0 };
    /* segurar no PC abre o menu; no celular quem cuida e o arrastar.js. A ficha que se arrasta (dentro de uma zona) nao:
       com o mouse parado um instante antes de arrastar, o menu abria por cima do arrasto. */
    const arrastavel = typeof ficha.matches === "function" && ficha.matches("[data-solta] [data-arrasta]");
    if (!g.toque && !arrastavel) g.relogio = setTimeout(() => { if (g && !g.eixo) { g.eixo = "segurar"; executarGesto("segurar", g.id); engoliu = Date.now(); } }, GES_SEGURAR);
  });

  raiz.addEventListener("pointermove", ev => {
    if (!g || ev.pointerId !== g.pointerId || g.eixo === "segurar" || g.eixo === "rolar") return;
    if (gesArrastando()) { soltar(); return; }  // o arrasto ganhou: a ficha volta ao lugar e soltar nao conclui
    const dx = ev.clientX - g.x0, dy = ev.clientY - g.y0;
    if (!g.eixo) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < GES_TRAVA) return;
      g.eixo = Math.abs(dy) > Math.abs(dx) ? "rolar" : "lado";
      clearTimeout(g.relogio);
      if (g.eixo === "rolar") return;
      g.ficha.classList.add("deslizando");
      const f = g.ficha, p = f.parentNode;
      if (p && p.insertBefore && f.offsetWidth) {
        g.fundo = document.createElement("div");
        g.fundo.className = "fundo-deslizar";
        g.fundo.style.cssText = `top:${f.offsetTop}px;left:${f.offsetLeft}px;width:${f.offsetWidth}px;height:${f.offsetHeight}px`;
        p.insertBefore(g.fundo, f);
      }
      try { f.setPointerCapture(ev.pointerId); } catch (e) { /* ponteiro ja solto */ }
    }
    g.ficha.style.transform = `translateX(${dx}px)`;
    const lado = dx > 0 ? "direita" : "esquerda";
    g.ficha.dataset.lado = lado;
    if (g.fundo) { g.fundo.dataset.lado = lado; g.fundo.textContent = dx > 0 ? "Concluir" : "Mais"; }
  });

  const fim = ev => {
    if (!g || ev.pointerId !== g.pointerId) return;
    const dx = ev.clientX - g.x0, dy = ev.clientY - g.y0, gesto = g.eixo === "lado" && ev.type === "pointerup" ? decidirGesto(dx, dy, Date.now() - g.t0) : null, id = g.id, lado = g.eixo === "lado";
    soltar();
    if (lado) engoliu = Date.now();  // o clique que sobra do deslizar nao abre a ficha
    if (gesto === "direita" || gesto === "esquerda") executarGesto(gesto, id);
  };
  raiz.addEventListener("pointerup", fim);
  raiz.addEventListener("pointercancel", fim);
  raiz.addEventListener("click", ev => { if (Date.now() - engoliu < 400) { ev.stopPropagation(); ev.preventDefault(); } }, true);
}

"use strict";
/* O mapa do plano de voo: uma rota curva da pista de HOJE ate o destino, com as
   escalas no caminho, os outros planos se juntando a ela (rotas de convergencia), nuvens
   passando, tempestades sobre os trechos de risco e o
   aviao na posicao do progresso real. Desenhado em canvas. */

const ROTA = { a: [0.07, 0.80], c1: [0.30, 0.20], c2: [0.62, 0.92], b: [0.93, 0.34] };
function pontoDaRota(t, W, H) {
  const u = 1 - t, { a, c1, c2, b } = ROTA;
  const x = u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0];
  const y = u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1];
  return [x * W, y * H];
}
function anguloDaRota(t, W, H) {
  const [x1, y1] = pontoDaRota(Math.max(0, t - 0.01), W, H), [x2, y2] = pontoDaRota(Math.min(1, t + 0.01), W, H);
  return Math.atan2(y2 - y1, x2 - x1);
}
const posicaoDaEscala = (i, n) => (i + 1) / (n + 1);

/* Onde cada plano que chega se junta a rota: ate 2 por ponto, um de cada lado; os outros viram "+N".
   A curva sai da borda de cima ou de baixo, (x0, y0), passa por (cx, cy) e termina na escala ou no destino. */
function rotasQueChegam(p, W, H) {
  const rotas = [], extras = [], n = p.escalas.length;
  const pontos = [...p.escalas.map((e, i) => [e.id, posicaoDaEscala(i, n), i]), [null, 1, n]];
  for (const [escalaId, t, i] of pontos) {
    const [x, y] = pontoDaRota(t, W, H), chegam = planosQueChegam(p.id, escalaId);
    chegam.slice(0, 2).forEach((q, k) => {
      const deCima = (i + k) % 2 === 0, y0 = deCima ? 24 : H - 24;
      const x0 = Math.max(deCima ? 16 : W * ROTA.a[0] + 62, x - Math.min(90, W * 0.22));  // embaixo, a esquerda, fica o HOJE
      rotas.push({ plano: q, estado: q.estado, progresso: progressoDoPlano(q), x0, y0, cx: x0 + 6, cy: (y0 + y) / 2, x, y });
    });
    if (chegam.length > 2) extras.push({ x, y, n: chegam.length - 2 });
  }
  return { rotas, extras };
}
const pontoDaChegada = (r, t) => [(1 - t) * (1 - t) * r.x0 + 2 * (1 - t) * t * r.cx + t * t * r.x, (1 - t) * (1 - t) * r.y0 + 2 * (1 - t) * t * r.cy + t * t * r.y];
function distanciaDaRota(r, x, y) {
  let menor = Infinity;
  for (let k = 0; k <= 30; k++) { const [a, b] = pontoDaChegada(r, k / 30); menor = Math.min(menor, Math.hypot(a - x, b - y)); }
  return menor;
}
/* Em cima da escala vale a escala; perto de uma rota, o plano dela; perto da escala, a escala. */
function oQueFoiTocado(p, rotas, W, H, x, y) {
  let escala = null, dEscala = 30, rota = null, dRota = 22;
  p.escalas.forEach((e, i) => { const [ex, ey] = pontoDaRota(posicaoDaEscala(i, p.escalas.length), W, H), d = Math.hypot(ex - x, ey - y); if (d < dEscala) { dEscala = d; escala = e; } });
  for (const r of rotas) { const d = distanciaDaRota(r, x, y); if (d < dRota) { dRota = d; rota = r; } }
  if (rota && !(escala && dEscala <= 14)) return { plano: rota.plano.id };
  return escala ? { escala: escala.id } : null;
}

/* As cores sao os tokens do estilo.css, lidos na hora (o tema pode ter mudado); a rota e o violeta da marca (--rota). */
const VOO_CORES = { ceu: "--ceu", tinta: "--tinta", tinta2: "--tinta-2", rota: "--rota", nuvem: "--nuvem", brava: "--nuvem-brava",
  verde: "--verde", ambar: "--ambar", folha: "--folha", linha: "--linha" };
function coresDoTema() {
  const cs = getComputedStyle(document.documentElement), cores = {};
  for (const [k, token] of Object.entries(VOO_CORES)) cores[k] = cs.getPropertyValue(token).trim();
  return cores;
}

/* As nuvens e o relogio sao da pagina, nao de cada mapa: a tela e redesenhada a
   cada mudanca e o ceu nao pode "pular" quando isso acontece. */
const NUVENS = Array.from({ length: 6 }, () => ({ x: Math.random(), y: 0.08 + Math.random() * 0.5, s: 0.6 + Math.random() * 0.9, v: 0.004 + Math.random() * 0.006 }));
const CEU_T0 = performance.now();

function ligarMapa(canvas, aoTocarEscala, aoTocarPlano) {
  const ctx = canvas.getContext("2d");
  const parado = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let plano = null, alvo = 0, pos = 0, cores = coresDoTema(), W = 0, H = 0, vivo = true;
  let chegam = { rotas: [], extras: [] };  // calculadas so quando os dados ou o tamanho mudam
  const nuvens = NUVENS, t0 = CEU_T0;

  function medir() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(200, r.width); H = Math.max(140, r.height);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (plano) chegam = rotasQueChegam(plano, W, H);
  }
  function nuvem(x, y, s, cor, alfa) {
    ctx.globalAlpha = alfa; ctx.fillStyle = cor; ctx.beginPath();
    for (const [dx, dy, rx, ry] of [[0, 0, 26, 11], [-16, 3, 15, 9], [15, 4, 17, 9], [2, -7, 14, 10]]) {
      ctx.moveTo(x + (dx + rx) * s, y + dy * s); ctx.ellipse(x + dx * s, y + dy * s, rx * s, ry * s, 0, 0, Math.PI * 2);
    }
    ctx.fill(); ctx.globalAlpha = 1;
  }
  function rotulo(texto, x, y, cor, alinhar) {
    ctx.font = "500 11px 'IBM Plex Mono', ui-monospace, monospace"; ctx.textAlign = alinhar || "center"; ctx.textBaseline = "middle";
    const w = ctx.measureText(texto).width + 8, x0 = alinhar === "left" ? x - 4 : alinhar === "right" ? x - w + 4 : x - w / 2;
    ctx.globalAlpha = 0.82; ctx.fillStyle = cores.folha; ctx.fillRect(Math.max(2, Math.min(W - w - 2, x0)), y - 8, w, 16); ctx.globalAlpha = 1;
    ctx.fillStyle = cor; ctx.textAlign = "left"; ctx.fillText(texto, Math.max(2, Math.min(W - w - 2, x0)) + 4, y + 0.5);
  }
  function aviao(x, y, angulo, tamanho, cor) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angulo); ctx.scale(tamanho, tamanho); ctx.fillStyle = cor; ctx.strokeStyle = cores.folha; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(4, -3); ctx.lineTo(-3, -14); ctx.lineTo(-7, -14); ctx.lineTo(-4, -3); ctx.lineTo(-12, -2.5);
    ctx.lineTo(-15, -7); ctx.lineTo(-17.5, -7); ctx.lineTo(-16, 0); ctx.lineTo(-17.5, 7); ctx.lineTo(-15, 7); ctx.lineTo(-12, 2.5); ctx.lineTo(-4, 3);
    ctx.lineTo(-7, 14); ctx.lineTo(-3, 14); ctx.lineTo(4, 3); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
  }
  /* pousado: linha cheia e verde; rascunho: clara e sem aviao */
  function desenharChegadas() {
    for (const r of chegam.rotas) {
      const pousou = r.estado === "pousou", cor = pousou ? cores.verde : cores.ceu;
      ctx.strokeStyle = cor; ctx.lineWidth = pousou ? 2.5 : 1.8; ctx.setLineDash(pousou ? [] : [3, 5]); ctx.globalAlpha = r.estado === "rascunho" ? 0.5 : 1;
      ctx.beginPath(); ctx.moveTo(r.x0, r.y0); ctx.quadraticCurveTo(r.cx, r.cy, r.x, r.y); ctx.stroke(); ctx.setLineDash([]);
      if (r.estado === "em_voo") {
        const t = Math.min(0.94, r.progresso), [x, y] = pontoDaChegada(r, t), [a, b] = pontoDaChegada(r, t + 0.05);
        aviao(x, y, Math.atan2(b - y, a - x), 0.6, cor);
      }
      ctx.globalAlpha = 1;
    }
    const letras = W < 420 ? (chegam.rotas.length > 3 ? 8 : 14) : 22;
    for (const r of chegam.rotas) rotulo(curto(r.plano.destino || "Plano", letras), r.x0, r.y0 < H / 2 ? r.y0 - 12 : r.y0 + 12, r.estado === "rascunho" ? cores.tinta2 : cores.tinta, "left");
    for (const e of chegam.extras) rotulo("+" + e.n, e.x + 22, e.y, cores.ceu);
  }
  const curto = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

  function desenhar(agora) {
    const seg = (agora - t0) / 1000, n = plano.escalas.length, pousou = plano.estado === "pousou";
    ctx.clearRect(0, 0, W, H);

    // nuvens de fundo, andando devagar
    for (const c of nuvens) {
      const x = ((c.x + (parado ? 0 : seg * c.v)) % 1.2 - 0.1) * W;
      nuvem(x, c.y * H, c.s, cores.nuvem, 0.55);
    }
    // rota: tracejada inteira, cheia no trecho ja voado (a tracejada a 0,8 fica acima de 3:1 contra o ceu, nos dois temas)
    ctx.lineWidth = 2; ctx.strokeStyle = cores.rota; ctx.setLineDash([5, 6]); ctx.globalAlpha = 0.8; ctx.beginPath();
    for (let i = 0; i <= 60; i++) { const [x, y] = pontoDaRota(i / 60, W, H); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.lineWidth = 3; ctx.beginPath();
    const passos = Math.max(1, Math.round(pos * 60));
    for (let i = 0; i <= passos; i++) { const [x, y] = pontoDaRota(pos * i / passos, W, H); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();

    desenharChegadas();

    // origem (pista de hoje) e destino
    const [ax, ay] = pontoDaRota(0, W, H), [bx, by] = pontoDaRota(1, W, H);
    ctx.fillStyle = cores.tinta; ctx.fillRect(ax - 14, ay + 6, 28, 4);
    rotulo("HOJE", ax, ay + 22, cores.tinta2);
    ctx.strokeStyle = cores.tinta; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by + 8); ctx.lineTo(bx, by - 18); ctx.stroke();
    ctx.fillStyle = cores.rota; ctx.beginPath(); ctx.moveTo(bx, by - 18); ctx.lineTo(bx + 15, by - 13); ctx.lineTo(bx, by - 8); ctx.fill();
    if (pousou && !parado) for (let i = 0; i < 5; i++) {
      ctx.globalAlpha = (Math.floor(seg * 4) % 5 === i) ? 1 : 0.25; ctx.fillStyle = cores.verde;
      ctx.beginPath(); ctx.arc(bx - 40 + i * 9, by + 12, 2.2, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    rotulo(curto(plano.destino || "Destino", W < 420 ? 16 : 28), bx, by + (by < 40 ? 24 : -30), cores.tinta, "right");

    // escalas
    plano.escalas.forEach((e, i) => {
      const [x, y] = pontoDaRota(posicaoDaEscala(i, n), W, H);
      ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 8, y); ctx.closePath();
      ctx.fillStyle = e.feita ? cores.verde : cores.folha; ctx.fill(); ctx.strokeStyle = e.feita ? cores.verde : cores.tinta; ctx.lineWidth = 2; ctx.stroke();
      const nome = W < 420 || n > 4 ? String(i + 1) : (i + 1) + " " + curto(e.nome, 18);
      rotulo(nome, x, y + (i % 2 ? -20 : 20), cores.tinta2);
    });

    // tempestades sobre o trecho que chega na escala de risco
    plano.tempestades.forEach((s, k) => {
      const idx = Math.max(0, plano.escalas.findIndex(e => e.id === s.escala));
      const tt = n ? (idx + 0.5) / (n + 1) : 0.5, [x, y0] = pontoDaRota(tt, W, H), y = y0 - 34 - (k % 2) * 8;
      if (s.resolvida) { nuvem(x, y, 0.8, cores.nuvem, 0.9); ctx.fillStyle = cores.ambar; ctx.beginPath(); ctx.arc(x + 18, y - 9, 6, 0, 7); ctx.fill(); return; }
      const treme = parado ? 0 : Math.sin(seg * 2 + k) * 2;
      nuvem(x + treme, y, 1.05, cores.brava, 0.95);
      const clarao = !parado && ((seg * 1.3 + k * 0.7) % 3) < 0.18;
      ctx.strokeStyle = cores.ambar; ctx.lineWidth = clarao ? 3 : 2; ctx.globalAlpha = clarao ? 1 : 0.75; ctx.beginPath();
      ctx.moveTo(x + 2, y + 8); ctx.lineTo(x - 5, y + 20); ctx.lineTo(x + 3, y + 20); ctx.lineTo(x - 3, y + 32); ctx.stroke(); ctx.globalAlpha = 1;
      if (!parado) { ctx.strokeStyle = cores.tinta2; ctx.lineWidth = 1; ctx.globalAlpha = 0.5;
        for (let g = 0; g < 4; g++) { const gx = x - 18 + g * 12, gy = y + 12 + ((seg * 40 + g * 9) % 18); ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy + 6); ctx.stroke(); }
        ctx.globalAlpha = 1; }
    });

    // o aviao
    const aqui = pontoDaRota(pos, W, H), px = aqui[0];
    let py = aqui[1];
    if (!parado && !pousou) py += Math.sin(seg * 2.2) * 2.5;
    aviao(px, py, anguloDaRota(pos, W, H), 1, cores.tinta);
  }
  function quadro(agora) {
    if (!vivo || !canvas.isConnected) { vivo = false; return; }
    if (plano) { pos += (alvo - pos) * 0.045; if (Math.abs(alvo - pos) < 0.0005) pos = alvo; desenhar(agora); }
    requestAnimationFrame(quadro);
  }
  canvas.addEventListener("click", ev => {
    if (!plano) return;
    const r = canvas.getBoundingClientRect(), alvoTocado = oQueFoiTocado(plano, chegam.rotas, W, H, ev.clientX - r.left, ev.clientY - r.top);
    if (alvoTocado && alvoTocado.plano) aoTocarPlano(alvoTocado.plano);
    else if (alvoTocado) aoTocarEscala(alvoTocado.escala);
  });
  const aoRedimensionar = () => { if (canvas.isConnected) { medir(); if (parado && plano) desenhar(performance.now()); } };
  window.addEventListener("resize", aoRedimensionar);
  medir();
  if (!parado) requestAnimationFrame(quadro);
  return {
    /* `de`: de onde o aviao parte (o progresso ja mostrado antes); ele voa dali ate o atual. */
    atualizar(p, de) {
      plano = p; cores = coresDoTema(); alvo = progressoDoPlano(p); chegam = rotasQueChegam(p, W, H);
      pos = parado || typeof de !== "number" ? alvo : de;
      if (parado) desenhar(performance.now());
    },
    parar() { vivo = false; window.removeEventListener("resize", aoRedimensionar); },
    /* onde o aviao esta agora (no meio do voo, entre o de partida e o alvo) e de que plano */
    posicao() { return { plano: plano ? plano.id : null, pos }; },
  };
}

/* Rota pequena e parada, para o cartao de cada plano: so tokens (var(--...)), nenhum estilo solto. */
function miniRota(p) {
  const W = 300, H = 74, n = p.escalas.length, prog = progressoDoPlano(p);
  const pt = t => pontoDaRota(t, W, H).map(v => v.toFixed(1)).join(" ");
  const caminho = ate => Array.from({ length: 25 }, (_, i) => (i ? "L" : "M") + pt(ate * i / 24)).join("");
  const ponto = (t, cor, larg) => `<path d="M${pt(t)}l0 0" stroke="${cor}" stroke-width="${larg}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
  const escalas = p.escalas.map((e, i) => ponto(posicaoDaEscala(i, n), e.feita ? "var(--verde)" : "var(--tinta-2)", 7)).join("");
  const riscos = p.tempestades.filter(s => !s.resolvida).length;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${caminho(1)}" fill="none" stroke="var(--rota)" stroke-width="2" stroke-dasharray="4 5" opacity=".8" vector-effect="non-scaling-stroke"/>
    <path d="${caminho(Math.max(prog, 0.001))}" fill="none" stroke="var(--rota)" stroke-width="3" vector-effect="non-scaling-stroke"/>
    ${escalas}${ponto(1, "var(--rota)", 9)}${ponto(prog, "var(--folha)", 15)}${ponto(prog, "var(--tinta)", 10)}
  </svg>${riscos ? `<span class="etq amb pl-risco">${riscos} tempestade${riscos > 1 ? "s" : ""}</span>` : ""}`;
}

"use strict";
/* captura.js: o "+" e o despejo mental. O estado C, a folha de captura com os 8 tipos, capturar(), a pergunta
   "N itens ou 1?" quando a caixa de entrada recebe varias linhas, e os anexos da captura (foto, print, audio, PDF).
   A aba Entrada (telas-entrada.js) usa o mesmo C: o campo grande dela e uma captura do tipo "entrada".

   Timer, torre e plano sao de outras partes (iniciarTimer, abrirTorre, capturarPlano): chamados so quando existem.
   Os anexos sobem por Cap.fotos.upload (o mesmo balde das fotos, ate 50 MB): imagem vai para C.fotos (caminho),
   o resto para C.anexos ({ caminho, tipo, nome }). O envio nao segura a tela; o que termina de subir depois de a
   captura ser guardada entra direto no item salvo. */

const C = { tipo: "entrada", texto: "", fotos: [], anexos: [], vira: "entrada", pasta: { rota: "", sub: "" }, lembrete: "", alarme: "" };
const TIPOS_DE_CAPTURA = [["entrada", "Entrada", ICO.entrada], ["tarefa", "Tarefa", ICO.acoes], ["hoje", "Para hoje", ICO.hoje], ["lembrete", "Lembrete", ICO.sino],
  ["timer", "Timer", ICO.relogio], ["plano", "Plano", ICO.planos], ["torre", "O que faço?", ICO.torre], ["despejo", "Despejo mental", ICO.despejo]];
const LIMITE_DO_ANEXO = 50 * 1024 * 1024;  // o balde "fotos" aceita ate 50 MB por arquivo
/* como cada tipo de texto se apresenta: [rotulo, chave do "?", dica do campo] */
const CAMPO_DA_CAPTURA = { entrada: ["Caixa de entrada", "entrada", "O que está na sua cabeça? Sem organizar."], tarefa: ["Próxima ação", "proximas", "Qual é a ação? Um passo concreto."],
  hoje: ["Entra na lista de hoje", "hoje", "O que você vai fazer hoje?"], plano: ["Plano de voo", "planos", "Aonde você quer chegar?"], despejo: ["Despejo mental", "despejo", "Uma coisa por linha."] };
const GUARDADO_NA_CAPTURA = { entrada: "Guardado na caixa de entrada.", tarefa: "Próxima ação criada.", hoje: "Entrou na lista de hoje.", lembrete: "Lembrete criado.",
  plano: "A tela de planos chega em breve: guardei como próxima ação." };
/* de onde o item veio, como a Entrada mostra: o Ditado do PC, o Compartilhar do celular, um agente, esta pagina */
const NOMES_DA_ORIGEM = { voz: "voz", compartilhado: "compartilhado", agente: "agente", pagina: "digitado" };

registrarAjuda({
  novo: ["O que criar", "Entrada guarda sem decidir nada. Tarefa vira próxima ação. Para hoje entra na lista de hoje. Lembrete toca no dia e na hora. Timer liga um relógio de foco. Plano abre o assistente. O que faço? mostra a próxima missão. Despejo mental guarda várias linhas de uma vez."],
  varias: ["Várias linhas", "Cada linha pode virar um item separado da caixa de entrada, para você decidir um por um na triagem. Ou tudo vira um item só: a primeira linha é o título e o resto fica como nota."],
  ditar: ["Ditar", "Toque, fale e o texto aparece no campo. Toque de novo para parar. Funciona no Chrome e no Edge; no celular, use o microfone do teclado."],
  anexar: ["Anexar", "Foto, print, áudio, PDF ou outro arquivo, até 50 MB cada. As imagens viram fotos do item; o resto fica como anexo. No PC, Ctrl+V cola um print."],
});

/* ---------- origem e idade (a Entrada e o cartao da triagem) ---------- */
function idadeCurta(desde, agoraMs = agora()) {
  const min = Math.floor((agoraMs - Number(desde || 0)) / 60000);
  if (!desde || min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `há ${h} h` : `há ${plural(Math.floor(h / 24), "dia", "dias")}`;
}
const etqDeOrigem = i => `<span class="etq">${esc([NOMES_DA_ORIGEM[i.origem] || "", idadeCurta(i.criado)].filter(Boolean).join(" · "))}</span>`;

/* ---------- a pasta (rota › subcategoria): a captura de anotacoes e a triagem usam ---------- */
function pilulasDePasta(pasta, acao) {
  const r = rotaPorId(pasta.rota), sub = r ? subDaRota(r.id, pasta.sub) : null;
  const pil = (rota, subId, nome, on) => `<button type="button" class="pilula" data-acao="${acao}" data-rota="${esc(rota)}"${subId === null ? "" : ` data-sub="${esc(subId)}"`} aria-pressed="${on}">${esc(nome)}</button>`;
  const linhaRotas = `<div class="trilho" role="group" aria-label="Rota">${pil("", null, "Sem pasta", !r)}${rotas().map(x => pil(x.id, null, x.nome, !!r && r.id === x.id)).join("")}</div>`;
  if (!r || !r.subs.length) return linhaRotas;
  return linhaRotas + `<div class="trilho" role="group" aria-label="Subcategoria">${pil(r.id, "", "Toda a rota", !sub)}${r.subs.map(s => pil(r.id, s.id, s.nome, !!sub && sub.id === s.id)).join("")}</div>`;
}

/* ---------- microfone (Web Speech, quando o navegador tem) ---------- */
let capVoz = null;  // { rec, alvo }: a escuta em andamento e o id do campo que recebe o texto
const capTemVoz = () => typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
function capMarcarMic() {
  for (const b of document.querySelectorAll('[data-acao="cap-mic"]')) {
    const on = !!capVoz && b.dataset.alvo === capVoz.alvo;
    b.classList.toggle("ouvindo", on);
    b.setAttribute("aria-pressed", String(on));
  }
}
function capPararVoz() { if (capVoz) { try { capVoz.rec.stop(); } catch (e) { /* ja parou */ } } }
function capDitar(alvo) {
  if (capVoz) return capPararVoz();
  const Rec = capTemVoz() ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
  if (!Rec) return;
  let rec;
  try { rec = new Rec(); } catch (e) { return brinde("Não consegui ligar o microfone agora."); }
  rec.lang = "pt-BR"; rec.continuous = true; rec.interimResults = false;
  if (alvo === "entrada-texto") C.tipo = "entrada";
  rec.onresult = ev => {
    let dito = "";
    for (let k = ev.resultIndex; k < ev.results.length; k++) if (ev.results[k].isFinal) dito += ev.results[k][0].transcript;
    dito = dito.trim();
    if (!dito) return;
    const el = document.getElementById(alvo), antes = el ? el.value : C.texto;
    const junto = (String(antes).trim() ? String(antes).replace(/\s+$/, "") + (C.tipo === "despejo" ? "\n" : " ") : "") + dito;
    if (el) el.value = junto;
    C.texto = junto;
  };
  rec.onerror = ev => { if (ev && /not-allowed/.test(ev.error || "")) brinde("O navegador não deixou usar o microfone. Libere o microfone nas permissões do site."); };
  rec.onend = () => { capVoz = null; capMarcarMic(); };
  capVoz = { rec, alvo };
  try { rec.start(); } catch (e) { capVoz = null; return brinde("Não consegui ligar o microfone agora."); }
  capMarcarMic();
}
/* Os botoes de microfone e de anexo de um campo de captura (alvo: o id do campo). */
function botoesDaCaptura(alvo) {
  const ouvindo = !!capVoz && capVoz.alvo === alvo;
  const mic = capTemVoz() ? `<button type="button" class="bt-icone mic${ouvindo ? " ouvindo" : ""}" data-acao="cap-mic" data-alvo="${alvo}" aria-pressed="${ouvindo}" aria-label="Ditar">${ICO.mic}</button>${ajuda("ditar")}` : "";
  const clipe = Cap.fotos ? `<button type="button" class="bt-icone" data-acao="cap-anexar" aria-label="Anexar foto ou arquivo">${ICO.anexo}</button>${ajuda("anexar")}` : "";
  return `<div class="midia">${mic}${clipe}</div>`;
}

/* ---------- anexos ---------- */
const capEmEnvio = new WeakMap(), capItemDoLote = new WeakMap();  // chave: o C.fotos daquela captura (o "lote")
let capAnexoPara = null;  // quem recebe os arquivos escolhidos no #arquivo-anexo (a captura, se ninguem disse outro)
/* Abre a escolha de arquivos do aparelho; fn recebe cada arquivo escolhido. */
function escolherArquivos(fn) {
  const el = document.getElementById("arquivo-anexo");
  if (!el || typeof el.click !== "function") return;
  capAnexoPara = fn;
  el.click();
}
const capTemAnexo = () => C.fotos.length > 0 || C.anexos.length > 0 || (capEmEnvio.get(C.fotos) || 0) > 0;
function blocoAnexosDaCaptura() {
  const lista = C.fotos.map(f => ({ caminho: f, tipo: "image/*", nome: "foto" })).concat(C.anexos), n = capEmEnvio.get(C.fotos) || 0;
  return blocoAnexos(lista, "cap-tirar") + (n ? `<p class="sub" role="status">Enviando ${plural(n, "arquivo", "arquivos")}…</p>` : "");
}
/* a captura que esta na tela (a folha do + ou a aba Entrada) mostra o que mudou nos anexos */
function capMostrar() {
  if (folhaAtual && folhaAtual.captura) {
    capGuardar();
    const ativo = document.activeElement;
    redesenharFolha(ativo && ativo.id === "c-texto" ? "#c-texto" : "#nenhum");
  } else if (!folhaAtual && T.rota === "entrada") desenhar();
}
async function capAnexar(arquivo) {
  if (!arquivo) return;
  if (!Cap.fotos) return brinde("Entre na sua conta para anexar arquivos.");
  const nome = String(arquivo.name || "arquivo");
  if (Number(arquivo.size) > LIMITE_DO_ANEXO) return brinde(`“${nome}” passa de 50 MB, o limite de cada arquivo.`);
  const lote = C.fotos, anexos = C.anexos, imagem = String(arquivo.type || "").startsWith("image/");
  capEmEnvio.set(lote, (capEmEnvio.get(lote) || 0) + 1);
  capMostrar();
  let caminho = null;
  try { caminho = (await Cap.fotos.upload(arquivo)).id; } catch (e) { /* avisa abaixo */ }
  capEmEnvio.set(lote, capEmEnvio.get(lote) - 1);
  if (!caminho) { capMostrar(); return brinde(`Não consegui enviar “${nome}”. Confira a internet e tente de novo.`); }
  const anexo = { caminho, tipo: String(arquivo.type || "application/octet-stream"), nome };
  const dono = capItemDoLote.get(lote);
  if (!dono) {
    if (imagem) lote.push(caminho); else anexos.push(anexo);
    return capMostrar();
  }
  const it = acharItem(dono);
  if (!it) return brinde(`“${nome}” subiu, mas o item dele não está mais aqui.`);
  if (imagem) it.fotos = (it.fotos || []).concat(caminho); else it.anexos = (it.anexos || []).concat(anexo);
  Banco.item(it);
  brinde(`Anexado a “${it.titulo}”.`);
}

/* ---------- a folha do + ---------- */
function capGuardar() {
  if (temCampo("#c-texto")) C.texto = valor("#c-texto");
  if (temCampo("#c-quando")) C.lembrete = valor("#c-quando");
  if (temCampo("#c-alarme")) C.alarme = valor("#c-alarme");
}
function capLimpar() {
  Object.assign(C, { texto: "", fotos: [], anexos: [], vira: "entrada", pasta: { rota: "", sub: "" }, lembrete: "", alarme: "" });
  const el = document.getElementById("entrada-texto");  // o campo da aba Entrada mostra o mesmo C
  if (el) el.value = "";
}
const capNoPC = () => { try { return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(pointer: fine)").matches; } catch (e) { return false; } };
function capDesenhar() {
  const t = C.tipo;
  const tipos = `<div class="tipos" role="group" aria-label="O que você quer criar">${TIPOS_DE_CAPTURA.map(([k, nome, ico]) =>
    `<button type="button" data-acao="cap-tipo" data-v="${k}" aria-pressed="${t === k}">${ico}<span>${nome}</span></button>`).join("")}</div>`;
  const guardar = rotulo => `<div class="rodape entre">${botoesDaCaptura("c-texto")}<button type="button" class="bt forte" data-acao="capturar">${rotulo}</button></div>` +
    (capNoPC() ? `<p class="sub">No PC, Ctrl+Enter guarda${Cap.fotos ? " e Ctrl+V cola um print" : ""}.</p>` : "");
  let corpo;
  if (t === "timer") {
    corpo = `<div class="campo"><div class="rotulo-linha"><span class="rotulo">Quanto tempo de foco?</span>${ajuda("timer")}</div><div class="tipos minutos">${
      [2, 10, 25, 50].map(m => `<button type="button" data-acao="cap-timer" data-min="${m}"><span class="mono">${m}</span><span>min</span></button>`).join("")}</div></div>` +
      campo("Em quê? (opcional)", `<input type="text" id="c-texto" value="${esc(C.texto)}" placeholder="Nome da tarefa" autocomplete="off">`);
  } else if (t === "lembrete") {
    const avisos = todosOsTipos(PV.tipos), escolhido = C.alarme || "lembrete";
    corpo = campo("Lembrar de…", `<input type="text" id="c-texto" data-foco value="${esc(C.texto)}" placeholder="O que não pode esquecer" autocomplete="off" enterkeyhint="done">`, "lembrete") +
      campo("Quando", `<input type="datetime-local" id="c-quando" value="${esc(C.lembrete)}">`) +
      campo("Tipo de aviso", `<select id="c-alarme">${Object.entries(avisos).map(([id, p]) => `<option value="${esc(id)}"${id === escolhido ? " selected" : ""}>${esc(p.nome || id)}</option>`).join("")}</select>`, "tipoaviso") +
      blocoAnexosDaCaptura() + guardar("Criar lembrete");
  } else {
    const [rotulo, chave, dica] = CAMPO_DA_CAPTURA[t] || CAMPO_DA_CAPTURA.entrada, despejo = t === "despejo";
    corpo = campo(rotulo, `<textarea id="c-texto" data-foco rows="${despejo ? 8 : 3}" placeholder="${dica}">${esc(C.texto)}</textarea>`, chave) +
      (despejo ? campo("Cada linha vira", pilulas([["entrada", "Item da caixa de entrada"], ["anotacao", "Anotação"]], C.vira, "despejo-vira"), "cadalinha") +
        (C.vira === "anotacao" ? campo("Onde guardar", pilulasDePasta(C.pasta, "cap-pasta"), "ondeguardar") : "") : "") +
      (t === "plano" && typeof capturarPlano !== "function" ? '<p class="sub">A tela de planos chega em breve: por enquanto, o que você escrever vira uma próxima ação.</p>' : "") +
      blocoAnexosDaCaptura() + guardar(despejo ? "Guardar tudo" : "Guardar");
  }
  return cabecalhoFolha("Tirar da cabeça", "novo") + tipos + corpo;
}
/* tipo: um de TIPOS_DE_CAPTURA ("entrada" se vier outro). O rascunho da Entrada (texto e anexos ainda nao
   guardados) vai junto quando a folha abre como Entrada; os outros tipos comecam limpos. */
function abrirCaptura(tipo) {
  let t = TIPOS_DE_CAPTURA.some(x => x[0] === tipo) ? tipo : "entrada";
  if (t === "torre") {  // a torre nao e uma captura: abre a dela, ou, enquanto ela nao existe, a captura da Entrada
    if (typeof abrirTorre === "function") return abrirTorre();
    brinde("A torre de controle ainda está sendo montada nesta versão.");
    t = "entrada";
  }
  if (!(t === "entrada" && C.tipo === "entrada")) capLimpar();
  C.tipo = t;
  botoesMudaram();
  if (folhaAtual && folhaAtual.captura) return redesenharFolha();
  abrirFolha({ captura: true, desenhar: capDesenhar, guardar() { if (!this.fechando) capGuardar(); }, aoFechar() { if (capVoz && capVoz.alvo === "c-texto") capPararVoz(); } });
}
/* Depois de gravar: o que ainda sobe vai para o primeiro item, a captura fica limpa, as folhas da captura fecham. A trava
   do toque duplo e armada: o segundo toque no Guardar acharia o campo vazio e trocaria o brinde do Desfazer por
   "Escreva alguma coisa". */
function capDepoisDeGravar(itens, texto) {
  botoesMudaram();
  capItemDoLote.set(C.fotos, itens[0].id);
  for (const f of pilhaDeFolhas) if (f.captura) f.fechando = true;  // a folha que fecha nao guarda o texto de volta no C
  capLimpar();
  let fechou = false;
  while (folhaAtual && (folhaAtual.captura || folhaAtual.despejo)) { fecharFolha(); fechou = true; }
  if (!fechou) desenhar();
  brinde(texto, () => { for (const i of itens) Banco.apagarItem(i.id); });
}
function capNovoItem(campos, comAnexos) {
  const it = novoItem(Object.assign({ origem: "pagina" }, campos));
  if (comAnexos) { it.fotos = C.fotos.slice(); if (C.anexos.length) it.anexos = copia(C.anexos); }
  return it;
}
const capTituloSemTexto = () => (C.fotos.length || !C.anexos.length ? "Foto" : C.anexos[0].nome);
const capLinhas = texto => String(texto || "").split("\n").map(s => s.trim()).filter(Boolean);

function capturar() {
  guardarDigitado();
  const t = C.tipo, texto = String(C.texto || "").trim(), linhas = capLinhas(texto);
  if (t === "timer" || t === "torre") return;  // o timer tem os botoes dos minutos; a torre abre direto
  if (t === "plano" && typeof capturarPlano === "function") return capturarPlano();
  if (t === "despejo") return capGravarDespejo(linhas);
  if (!texto && !capTemAnexo()) return brinde("Escreva alguma coisa primeiro.");
  if (t === "entrada" && linhas.length >= 2) return abrirDespejo(linhas.length);
  if (t === "lembrete" && !C.lembrete) return brinde("Escolha o dia e a hora do lembrete.");
  const [titulo, ...resto] = texto.split("\n");
  const it = capNovoItem({ titulo: titulo.trim() || capTituloSemTexto(), nota: resto.join("\n").trim() }, true);
  if (t === "tarefa" || t === "hoje" || t === "plano") it.lista = "proximas";
  if (t === "hoje") it.hoje = diaISO();
  if (t === "lembrete") { it.lista = "proximas"; it.quando = C.lembrete; if (C.alarme) it.alarme = C.alarme; }
  Banco.item(it);
  capDepoisDeGravar([it], GUARDADO_NA_CAPTURA[t] || GUARDADO_NA_CAPTURA.entrada);
}
/* Despejo mental (o tipo do +): cada linha vira item da caixa de entrada ou anotacao na pasta escolhida. */
function capGravarDespejo(linhas) {
  if (!linhas.length && !capTemAnexo()) return brinde("Escreva ou dite alguma coisa primeiro.");
  if (!linhas.length) linhas.push(capTituloSemTexto());
  const anot = C.vira === "anotacao", rota = anot && rotaPorId(C.pasta.rota) ? C.pasta.rota : "", sub = rota && subDaRota(rota, C.pasta.sub) ? C.pasta.sub : "";
  const itens = linhas.map((l, k) => {
    const it = capNovoItem(Object.assign({ titulo: l, criado: agora() + k }, anot ? { rota: rota || null, sub: sub || null } : {}), k === 0);
    return anot ? paraAnotacao(it) : it;
  });
  itens.forEach(i => Banco.item(i));
  capDepoisDeGravar(itens, anot ? `${plural(itens.length, "anotação guardada", "anotações guardadas")} em ${nomeDaPasta(rota, sub)}.`
    : `${plural(itens.length, "item", "itens")} na caixa de entrada.`);
}
/* Varias linhas na caixa de entrada: N itens separados ou 1 item com nota? */
function abrirDespejo(n) {
  botoesMudaram();  // a pergunta abre onde estava o botao de guardar
  abrirFolha({ despejo: true, classe: "pequena", desenhar: () => cabecalhoFolha("Várias linhas", "varias") +
    `<p class="pergunta">${n} itens ou 1?</p><p class="sub">Cada linha pode virar um item da caixa de entrada, ou tudo fica num item só, com o resto como nota.</p>` +
    rodape(`<button type="button" class="bt" data-acao="despejo-1">1 item com nota</button><button type="button" class="bt forte" data-acao="despejo-n">${n} itens</button>`) });
}
function capDespejar(separado) {
  const texto = String(C.texto || "").trim(), linhas = capLinhas(texto);
  if (!linhas.length) return fecharFolha();
  let itens;
  if (separado) itens = linhas.map((l, k) => capNovoItem({ titulo: l, criado: agora() + k }, k === 0));
  else { const [titulo, ...resto] = texto.split("\n"); itens = [capNovoItem({ titulo: titulo.trim(), nota: resto.join("\n").trim() }, true)]; }
  itens.forEach(i => Banco.item(i));
  capDepoisDeGravar(itens, separado ? `${plural(itens.length, "item", "itens")} na caixa de entrada.` : "Guardado na caixa de entrada, com o resto como nota.");
}
function capTimer(min) {
  capGuardar();
  if (typeof iniciarTimer !== "function") return brinde("O timer de foco ainda está sendo montado nesta versão.");
  iniciarTimer(min, String(C.texto || "").trim());
  for (const f of pilhaDeFolhas) if (f.captura) f.fechando = true;
  capLimpar();
  while (folhaAtual && folhaAtual.captura) fecharFolha();
  if (TELAS.hoje) navegar("hoje");
  brinde(`Timer de ${min} min ligado.`);
}

registrarAcoes({
  capturar() { if (!toqueRepetido()) capturar(); },
  "cap-tipo"(d) {
    capGuardar();
    const t = d.v;
    if (t === "torre") {
      if (typeof abrirTorre !== "function") return brinde("A torre de controle ainda está sendo montada nesta versão.");
      fecharFolha();
      return abrirTorre();
    }
    if (t === "plano" && typeof capturarPlano === "function") return capturarPlano();
    if (!TIPOS_DE_CAPTURA.some(x => x[0] === t)) return;
    C.tipo = t;
    botoesMudaram();
    redesenharFolha("#c-texto");
  },
  "cap-timer"(d) { capTimer(Number(d.min) || 2); },
  "cap-mic"(d) { capDitar(d.alvo || "c-texto"); },
  "cap-anexar"() { escolherArquivos(capAnexar); },
  "cap-tirar"(d) {
    if (toqueRepetido()) return;  // o segundo toque tiraria o anexo que andou para o lugar
    const k = Number(d.k);
    if (k < C.fotos.length) C.fotos.splice(k, 1); else C.anexos.splice(k - C.fotos.length, 1);
    botoesMudaram();
    capMostrar();
  },
  "cap-pasta"(d) {
    capGuardar();
    const rota = rotaPorId(d.rota) ? d.rota : "";
    C.pasta = { rota, sub: rota && d.sub ? d.sub : "" };
    redesenharFolha("#nenhum");
  },
  /* cada linha do despejo vira anotacao ou item da Caixa de entrada (no 3.0, morava em ACOES_ANOTACOES) */
  "despejo-vira"(d) { C.vira = d.v === "entrada" ? "entrada" : "anotacao"; guardarDigitado(); botoesMudaram(); redesenharFolha("#c-texto"); },
  "despejo-n"() { if (!toqueRepetido()) capDespejar(true); },
  "despejo-1"() { if (!toqueRepetido()) capDespejar(false); },
});

/* Ctrl+Enter guarda a captura (Enter sozinho, no lembrete, que e uma linha); o arquivo escolhido sobe; o print
   colado (Ctrl+V) vira anexo quando a captura esta na tela. */
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("keydown", ev => {
    const el = ev.target;
    if (!el || el.id !== "c-texto" || ev.key !== "Enter" || ev.isComposing) return;
    if (ev.ctrlKey || ev.metaKey || (el.tagName === "INPUT" && C.tipo === "lembrete")) { ev.preventDefault(); capturar(); }
  });
  document.addEventListener("change", ev => {
    const el = ev.target;
    if (!el || el.id !== "arquivo-anexo") return;
    const fn = capAnexoPara || capAnexar;
    capAnexoPara = null;
    for (const a of [...(el.files || [])]) fn(a);
    el.value = "";
  });
  document.addEventListener("paste", capColou);
}
/* So o print sozinho vira anexo. Excel, Word e OneNote poem uma imagem da copia junto com o texto: quando ha
   texto na area de transferencia, quem cola e o campo, e nada sobe. */
function capColou(ev) {
  const naCaptura = folhaAtual ? !!folhaAtual.captura : T.rota === "entrada", dados = ev && ev.clipboardData;
  if (!naCaptura || !dados || [...(dados.types || [])].includes("text/plain")) return;
  const arquivos = [...(dados.files || [])];
  if (!arquivos.length) return;
  ev.preventDefault();
  arquivos.forEach(capAnexar);
}

"use strict";
/* triagem.js: a triagem da caixa de entrada em cartoes. Folha cheia, um item por vez (o mais antigo primeiro):
   o cartao com a foto grande, "N de M" e a pergunta unica "E uma acao?", com as escolhas em duas colunas (Nao | Sim).
   Escolha que nao pede mais nada grava na hora; as outras abrem o passo 2 (Tr.passo), so com o essencial dela.
   Mais detalhes guarda o que ja foi escolhido e abre a ficha (abrirEdicao); quando a ficha fecha, a triagem que
   ficou embaixo ja esta no proximo item. A decisao que esvazia a caixa celebra, sempre depois de Banco.item.

   De outras partes, chamadas so quando existem: iniciarTimer (Faco ja), abrirEdicao (Mais detalhes), procTriar
   (Processo: a opcao so aparece com ela) e virarPlano / abrirAssistente (Virar plano; sem elas, vira proxima acao). */

/* [opcao, nome, dica, icone] */
const TRI_NAO = [["anotacao", "Anotação", "Guardar numa pasta", ICO.arquivo], ["umdia", "Um dia", "Talvez, mais tarde", ICO.caixa],
  ["processo", "Processo", "Juntar a um caso", ICO.processo], ["lixo", "Jogar fora", "Vai para o lixo", ICO.lixo]];
const TRI_SIM = [["ja", "Faço já", "Leva 2 min: liga o timer", ICO.raio], ["proxima", "Próxima ação", "Vai para a lista", ICO.acoes],
  ["esperar", "Esperar alguém", "Fica em Aguardando", ICO.pessoa], ["agendar", "Agendar", "Num dia, ou dia e hora", ICO.agenda],
  ["importante", "Importante", "500 milhas, prazo em 3 dias", ICO.estrela], ["plano", "Virar plano", "Tem vários passos", ICO.planos],
  ["ia", "Para a IA", "O Claude faz, você acompanha", ICO.nuvem]];
/* as escolhas que abrem o passo 2, com o titulo dele */
const TRI_PASSO2 = { esperar: "Esperar alguém", agendar: "Agendar", anotacao: "Anotação", proxima: "Próxima ação", ia: "Para um agente de IA" };
const TRI_DIAS_DO_IMPORTANTE = 3;

registrarAjuda({
  eacao: ["É uma ação?", "Se não pede ação: Anotação guarda numa pasta, Um dia fica para depois, Processo junta a um caso que você acompanha e Jogar fora manda para o lixo. Se pede: Faço já liga um timer de 2 minutos; Próxima ação vai para a lista; Esperar alguém fica em Aguardando; Agendar marca o dia (ou dia e hora); Importante ganha 500 milhas e prazo de 3 dias; Virar plano abre o assistente; Para a IA deixa com o Claude. Pular deixa o item para o fim da fila."],
});

const triEstado = () => (folhaAtual && folhaAtual.Tr) || null;
/* o que espera decisao, do mais antigo para o mais novo */
const triFila = () => abertos("entrada").reverse();
const naEntrada = it => !!it && it.lista === "entrada" && !it.feitoEm;
function triZerar(Tr) { Object.assign(Tr, { passo: "raiz", titulo: null, rota: "", sub: "", ctxs: [], pedido: "" }); }
/* O item da vez: o escolhido, se ainda espera; senao o primeiro que ele nao pulou (pulou todos: a fila recomeca). */
function triItem(Tr) {
  const fila = triFila();
  let it = Tr.atual ? fila.find(i => i.id === Tr.atual) : null;
  if (it) return it;
  it = fila.find(i => !Tr.pulados.has(i.id)) || null;
  if (!it && fila.length) { Tr.pulados.clear(); it = fila[0]; }
  triZerar(Tr);
  Tr.atual = it ? it.id : null;
  return it;
}
/* o texto do titulo que esta no cartao vai para o estado (a folha e refeita a cada passo) */
function triGuardar(Tr) { if (Tr.atual && temCampo("#t-titulo")) Tr.titulo = valor("#t-titulo"); }
/* o titulo e uma linha so: a quebra que ele deixar no campo vira espaco */
const triTitulo = (Tr, it) => String(Tr.titulo == null ? "" : Tr.titulo).replace(/\s*\n\s*/g, " ").trim() || it.titulo;
function triAplicarTitulo(Tr, it) {
  const t = triTitulo(Tr, it);
  if (t === it.titulo) return false;
  it.titulo = t;
  return true;
}

function abrirTriagem(id) {
  const aberta = triEstado();
  if (aberta) {
    if (id && id !== aberta.atual && naEntrada(PV.itens.get(id))) { triZerar(aberta); aberta.atual = id; }
    botoesMudaram();
    redesenharFolha("#nenhum");
    return aberta;
  }
  const Tr = { atual: null, passo: "raiz", vistos: new Set(), pulados: new Set(), titulo: null, rota: "", sub: "", ctxs: [], pedido: "" };
  if (id && naEntrada(PV.itens.get(id))) Tr.atual = id;
  abrirFolha({ Tr, cheia: true, classe: "triagem", desenhar: () => triDesenhar(Tr), guardar: () => triGuardar(Tr) });
  botoesMudaram();  // a folha acabou de aparecer: um segundo toque do mesmo dedo cai aqui
  return Tr;
}

/* ---------- desenho ---------- */
function triDesenhar(Tr) {
  const fila = triFila();
  for (const i of fila) Tr.vistos.add(i.id);
  const feitos = [...Tr.vistos].filter(id => !naEntrada(PV.itens.get(id))).length, it = triItem(Tr);
  if (!it) return cabecalhoFolha("Triagem", "triagem") +
    vazio("Caixa vazia, mente limpa", feitos ? `Você decidiu ${plural(feitos, "item", "itens")}. Nada mais esperando decisão.` : "Nada esperando decisão.") +
    rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Fechar</button>');
  const conta = `<span class="tri-conta mono">${feitos + 1} de ${feitos + fila.length}</span>`;
  return cabecalhoFolha("Triagem", "triagem", conta) + triCartao(Tr, it) + (Tr.passo === "raiz" ? triRaiz() : triPasso2(Tr, it));
}
function triCartao(Tr, it) {
  const fotos = (it.fotos || []).filter(Boolean);
  const galeria = fotos.length ? `<div class="fotos tri-fotos">${fotos.map((f, k) =>
    `<button type="button" class="ver-foto${k ? "" : " grande"}" data-acao="ver-foto" data-k="${k}" aria-label="Ver a foto grande">${imgFoto(f, k ? "mini-foto" : "tri-foto")}</button>`).join("")}</div>` : "";
  return `<article class="cartao tri-cartao">${galeria}
    <textarea id="t-titulo" class="tri-titulo" rows="2" aria-label="Texto do item">${esc(Tr.titulo == null ? it.titulo : Tr.titulo)}</textarea>
    ${it.nota ? `<p class="tri-nota">${esc(it.nota)}</p>` : ""}${blocoLinks(it)}${blocoAnexos(it.anexos)}
    <div class="meta">${etqDeOrigem(it)}</div></article>`;
}
const triEscolha = ([o, nome, dica, ico]) => `<button type="button" class="escolha${o === "lixo" ? " perigo" : ""}" data-acao="tri" data-o="${o}">${ico}<span><b>${nome}</b><small>${dica}</small></span></button>`;
const triBotaoMais = () => `${ajuda("maisdetalhes")}<button type="button" class="bt" data-acao="tri-mais">Mais detalhes</button>`;
function triRaiz() {
  const nao = TRI_NAO.filter(([o]) => o !== "processo" || typeof procTriar === "function");
  return `<div class="tri-pergunta"><p class="pergunta">É uma ação?</p>${ajuda("eacao")}</div>
    <div class="tri-colunas"><div class="tri-col"><div class="rotulo">Não</div>${nao.map(triEscolha).join("")}</div>
    <div class="tri-col"><div class="rotulo">Sim</div>${TRI_SIM.map(triEscolha).join("")}</div></div>
    <div class="rodape entre"><button type="button" class="bt leve" data-acao="tri-pular">Pular</button><span class="lado">${triBotaoMais()}</span></div>`;
}
function triPasso2(Tr) {
  const p = Tr.passo;
  let corpo = "";
  if (p === "esperar") corpo = campo("Esperando de quem?", '<input type="text" id="t-quem" data-foco placeholder="Nome da pessoa ou empresa" autocomplete="off" enterkeyhint="done">', "aguardando");
  else if (p === "agendar") corpo = `<div class="linha2">${campo("Dia", `<input type="date" id="t-dia" data-foco min="${diaISO()}">`, "dia")}${campo("Hora (opcional)", '<input type="time" id="t-hora">', "lembrete")}</div>
    <p class="sub">Só o dia: a tarefa entra no Hoje quando o dia chegar. Com a hora: vira lembrete e toca.</p>`;
  else if (p === "anotacao") corpo = campo("Pasta", pilulasDePasta({ rota: Tr.rota, sub: Tr.sub }, "tri-pasta"), "ondeguardar") + '<p class="sub">Sem escolha, a anotação fica em Sem pasta.</p>';
  else if (p === "proxima") corpo = campo("Onde dá para fazer (opcional)", `<div class="trilho" role="group" aria-label="Onde dá para fazer">${locais().map(([id, nome]) =>
    `<button type="button" class="pilula" data-acao="tri-ctx" data-v="${esc(id)}" aria-pressed="${Tr.ctxs.includes(id)}">${esc(nome)}</button>`).join("")}</div>`, "contexto");
  else if (p === "ia") corpo = campo("O pedido para o Claude", `<textarea id="t-pedido" rows="4" data-foco>${esc(Tr.pedido)}</textarea>`, "ia");
  return `<section class="tri-passo"><h3>${TRI_PASSO2[p]}</h3>${corpo}</section>
    <div class="rodape entre"><button type="button" class="bt leve" data-acao="tri-voltar">${ICO.voltar}Voltar</button>
    <span class="lado">${triBotaoMais()}<button type="button" class="bt forte" data-acao="tri-ok">Confirmar</button></span></div>`;
}

/* ---------- decidir ---------- */
/* O item da decisao, se ainda espera na caixa; senao avisa e segue para o proximo. */
function triAlvo(Tr, id) {
  const alvo = id || Tr.atual, it = alvo ? PV.itens.get(alvo) : null;
  if (naEntrada(it)) {
    if (alvo !== Tr.atual) { triZerar(Tr); Tr.atual = alvo; }
    return it;
  }
  brinde("Este item já foi decidido em outro aparelho.");
  if (alvo === Tr.atual) { triZerar(Tr); Tr.atual = null; }
  botoesMudaram();
  redesenharFolha("#nenhum");
  return null;
}
/* Grava, passa para o proximo e, se a caixa esvaziou, celebra. Nada antes do Banco.item. */
function triGravar(Tr, it, texto, desfazer) {
  Banco.item(it);
  Tr.pulados.delete(it.id);
  triZerar(Tr);
  Tr.atual = null;
  botoesMudaram();
  const vazia = !triFila().length;
  redesenharFolha("#nenhum");
  if (vazia) celebrar(NIVEIS.entrada, { texto: "Caixa vazia, mente limpa", aviao: true });
  if (texto) brinde(texto, desfazer);
}
/* A triagem segue sem decidir este item (ele ficou com outra parte: a ficha, o processo, o assistente). */
function triDeixarCom(Tr, it, mudou) {
  if (mudou) Banco.item(it);
  Tr.pulados.add(it.id);
  triZerar(Tr);
  Tr.atual = null;
  botoesMudaram();
  redesenharFolha("#nenhum");
}
/* O que o passo 2 pede vai para o item. parcial (Mais detalhes): aceita o que estiver pela metade.
   Devolve false, sem mudar nada, quando falta o essencial. */
function triAplicar(it, Tr, passo, parcial) {
  if (passo === "esperar") { it.lista = "aguardando"; it.quem = String(valor("#t-quem") || "").trim(); }
  else if (passo === "agendar") {
    const dia = valor("#t-dia"), hora = valor("#t-hora");
    if (!dia) { if (!parcial) brinde("Escolha o dia."); return !!parcial; }
    it.lista = "proximas";
    if (hora) { it.quando = dia + "T" + hora; it.dia = null; } else { it.dia = dia; it.quando = null; }  // sem hora e um dia marcado, nunca um lembrete
  } else if (passo === "anotacao") {
    it.rota = rotaPorId(Tr.rota) ? Tr.rota : null;
    it.sub = it.rota && subDaRota(it.rota, Tr.sub) ? Tr.sub : null;
    paraAnotacao(it);
  } else if (passo === "proxima") {
    it.lista = "proximas";
    const onde = contextosVivos(Tr.ctxs);
    if (onde.length) porLugares(it, onde);
  } else if (passo === "ia") {
    /* "para mandar": a linha da aba Com IA oferece Copiar pedido e Mandei (nada fora do app le o quem). Fica em
       Aguardando, de Claude, ate ele marcar Mandei. */
    iaMarcar(it, { agente: "Claude", pedido: temCampo("#t-pedido") ? valor("#t-pedido") : Tr.pedido });
    it.lista = "aguardando";
    it.quem = "Claude";
  } else return false;
  return true;
}
/* opcao: anotacao, umdia, processo, lixo, ja, proxima, esperar, agendar, importante, plano, ia. id: o item (o da vez, sem id).
   Abre a triagem se ela nao estiver aberta. */
function triar(opcao, id) {
  const Tr = triEstado() || abrirTriagem(id);
  triGuardar(Tr);  // o titulo da tela e do cartao da vez: lido ANTES de trocar de item (triAlvo zera o titulo ao trocar)
  const it = triAlvo(Tr, id);
  if (!it) return;
  if (TRI_PASSO2[opcao]) {
    Tr.passo = opcao;
    if (opcao === "ia") Tr.pedido = iaPedidoPadrao({ titulo: triTitulo(Tr, it), nota: it.nota });
    botoesMudaram();
    return redesenharFolha();
  }
  const mudou = triAplicarTitulo(Tr, it);
  if (opcao === "processo") {
    if (typeof procTriar !== "function") return;
    triDeixarCom(Tr, it, mudou);
    return procTriar(it.id);
  }
  if (opcao === "plano") {
    const assistente = typeof virarPlano === "function" ? virarPlano
      : typeof abrirAssistente === "function" ? x => abrirAssistente({ destino: it.titulo, deItem: x }) : null;
    if (assistente) { triDeixarCom(Tr, it, mudou); return assistente(it.id); }  // o item so sai da entrada quando o plano decolar
    it.lista = "proximas";
    return triGravar(Tr, it, "A tela de planos chega em breve: guardei como próxima ação.");
  }
  if (opcao === "umdia") { it.lista = "umdia"; return triGravar(Tr, it); }
  if (opcao === "lixo") {
    it.lista = "lixo";
    return triGravar(Tr, it, "Foi para o lixo.", () => { const x = acharItem(it.id) || it; x.lista = "entrada"; Banco.item(x); if (triEstado()) redesenharFolha("#nenhum"); });
  }
  if (opcao === "importante") {
    Object.assign(it, { lista: "proximas", milhas: 500, prazo: diaMais(agora(), TRI_DIAS_DO_IMPORTANTE) });
    return triGravar(Tr, it);
  }
  if (opcao === "ja") {
    Object.assign(it, { lista: "proximas", hoje: diaISO() });
    const temTimer = typeof iniciarTimer === "function";
    triGravar(Tr, it, temTimer ? "" : "Faça já: está na lista de hoje.");
    if (temTimer) { iniciarTimer(2, it.titulo, it.id); brinde("Faça já: o timer de 2 minutos está correndo."); }
  }
}
function triConfirmar() {
  const Tr = triEstado();
  if (!Tr || Tr.passo === "raiz") return;
  triGuardar(Tr);
  const it = triAlvo(Tr);
  if (!it) return;
  if (!triAplicar(it, Tr, Tr.passo, false)) return;
  triAplicarTitulo(Tr, it);
  triGravar(Tr, it);
}
/* Mais detalhes: grava a escolha do passo 2 (se houver), abre a ficha; a triagem fica embaixo, ja no proximo. */
function triMais() {
  const Tr = triEstado();
  if (!Tr) return;
  triGuardar(Tr);
  const it = triAlvo(Tr);
  if (!it) return;
  let mudou = triAplicarTitulo(Tr, it);
  if (Tr.passo !== "raiz") { if (!triAplicar(it, Tr, Tr.passo, true)) return; mudou = true; }
  triDeixarCom(Tr, it, mudou);
  if (mudou && !triFila().length) celebrar(NIVEIS.entrada, { texto: "Caixa vazia, mente limpa", aviao: true });
  if (typeof abrirEdicao === "function") abrirEdicao(it.id);
  else brinde("A ficha completa chega em breve; a triagem seguiu para o próximo item.");
}

registrarAcoes({
  /* a ficha da Entrada (data-id) e o botao Fazer a triagem (sem id) */
  triar(d) { abrirTriagem(d && d.id); },
  tri(d) {
    const o = d && d.o;
    if (!o || (!TRI_PASSO2[o] && toqueRepetido())) return;  // o que grava na hora nao aceita o eco de um toque duplo
    triar(o);
  },
  "tri-ok"() { if (!toqueRepetido()) triConfirmar(); },
  "tri-mais"() { if (!toqueRepetido()) triMais(); },
  "tri-voltar"() {
    const Tr = triEstado();
    if (!Tr) return;
    triGuardar(Tr);
    Tr.passo = "raiz";
    botoesMudaram();
    redesenharFolha("#nenhum");
  },
  "tri-pular"() {
    const Tr = triEstado();
    if (!Tr || toqueRepetido()) return;
    if (Tr.atual) Tr.pulados.add(Tr.atual);
    triZerar(Tr);
    Tr.atual = null;
    botoesMudaram();
    redesenharFolha("#nenhum");
  },
  "tri-pasta"(d) {
    const Tr = triEstado();
    if (!Tr) return;
    triGuardar(Tr);
    Tr.rota = rotaPorId(d.rota) ? d.rota : "";
    Tr.sub = Tr.rota && d.sub ? d.sub : "";
    redesenharFolha("#nenhum");
  },
  /* acende ou apaga um lugar sem refazer a folha */
  "tri-ctx"(d, bt) {
    const Tr = triEstado();
    if (!Tr || !d.v) return;
    Tr.ctxs = alternarLugar(Tr.ctxs, d.v);
    if (bt && bt.setAttribute) bt.setAttribute("aria-pressed", String(Tr.ctxs.includes(d.v)));
  },
});

"use strict";
/* telas-entrada.js: a aba Entrada. O campo grande "Tirar da cabeca" e uma captura do tipo entrada (o C de
   captura.js): Enter guarda, Shift+Enter quebra a linha (a dica so aparece no PC: o celular nao tem Shift), varias
   linhas perguntam "N itens ou 1?". Microfone (quando o navegador tem reconhecimento de voz) e anexo ao lado.
   Embaixo, o que espera decisao, com a origem e a idade, e o
   botao Fazer a triagem. No PC (ponteiro fino) o campo recebe o foco ao chegar na aba e aparece a dica do Ditado;
   no celular o foco nao e roubado (o teclado subiria sozinho). */

const entNoPC = () => { try { return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(pointer: fine)").matches; } catch (e) { return false; } };

/* O Ditado do PC (Ctrl direito + Shift direito) manda a frase direto para a caixa de entrada; so faz sentido no PC. */
function blocoDicaDeVoz() {
  if (!entNoPC()) return "";
  return `<p class="sub dica-voz">Por voz, de qualquer programa do PC: segure <span class="mono">Ctrl direito + Shift direito</span>, fale e solte. ${ajuda("voz")}</p>`;
}

function telaEntrada() {
  const lista = abertos("entrada"), noPC = entNoPC();
  if (noPC) setTimeout(entFocar, 0);  // depois de a tela ir para a pagina; so poe o foco, nao espera nada
  const captura = `<form class="cartao ent-captura" data-form="ent-capturar" autocomplete="off">
    <div class="rotulo-linha"><label class="rotulo" for="entrada-texto">Tirar da cabeça</label>${ajuda("entrada")}</div>
    <textarea id="entrada-texto" name="t" rows="3" placeholder="O que está na sua cabeça?${noPC ? " Enter guarda; Shift+Enter quebra a linha." : ""}" enterkeyhint="done"${noPC ? " autofocus" : ""}>${esc(C.tipo === "entrada" ? C.texto : "")}</textarea>
    ${blocoAnexosDaCaptura()}
    <div class="ent-linha">${botoesDaCaptura("entrada-texto")}<button class="bt forte" type="submit">Guardar</button></div>
    ${blocoDicaDeVoz()}</form>`;
  const corpo = lista.length
    ? `<button type="button" class="bt forte ent-triar" data-acao="triar">${ICO.seta}Fazer a triagem</button>` +
      `<div class="fichas">${lista.map(i => fichaItem(i, { modo: "triar", etqExtra: etqDeOrigem(i) })).join("")}</div>`
    : vazio("Caixa vazia, mente limpa", "Nada esperando decisão. Tire da cabeça o que aparecer, aqui em cima ou pelo +.");
  return captura + secao(lista.length ? plural(lista.length, "item esperando decisão", "itens esperando decisão") : "Esperando decisão", "triagem", corpo);
}
/* Ao chegar na aba pelo PC: o foco vai para o campo, a menos que ele esteja usando outra coisa da tela. */
function entFocar() {
  if (T.rota !== "entrada" || folhaAtual) return;
  const el = document.getElementById("entrada-texto"), ativo = document.activeElement;
  if (!el || typeof el.focus !== "function" || ativo === el) return;
  if (ativo && ativo !== document.body && !(ativo.closest && ativo.closest("#abas"))) return;
  el.focus({ preventScroll: true });
}
/* O toque duplo no Guardar (e o Enter repetido): o segundo, logo depois de guardar, nao vale (capDepoisDeGravar arma a trava). */
function entGuardar() {
  if (folhaAtual || toqueRepetido()) return;
  const el = document.querySelector("#entrada-texto");
  C.tipo = "entrada";
  if (el) C.texto = el.value;
  capturar();
}

registrarTela("entrada", telaEntrada);
registrarAba("entrada", "Entrada", ICO.entrada, 2);
registrarForms({ "ent-capturar"() { entGuardar(); return "folha"; } });

/* Enter no campo grande guarda (Shift+Enter quebra a linha); o que ele digita fica no C, para a tela poder ser
   refeita (dados chegando) sem perder o rascunho. */
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("keydown", ev => {
    const el = ev.target;
    if (!el || el.id !== "entrada-texto" || ev.key !== "Enter" || ev.shiftKey || ev.altKey || ev.isComposing) return;
    ev.preventDefault();
    entGuardar();
  });
  document.addEventListener("input", ev => {
    const el = ev.target;
    if (el && el.id === "entrada-texto") { C.tipo = "entrada"; C.texto = el.value; }
  });
}

"use strict";
/* ficha.js: a Ficha da tarefa. Folha cheia no celular: o titulo grande, a nota (os links viram botoes), a lista e seis
   secoes recolhiveis, abertas so as que tem conteudo: Quando, Onde e quanto, Passos, Ligacoes, Fotos e anexos e
   Historico. Rodape parado: ⋯ (Virar plano, Virar anotacao, Virar processo, Lixo) · Concluir · Salvar.

   A ficha aberta e velha: outro aparelho pode mudar a tarefa enquanto ela esta na tela. Por isso a folha guarda E.ab,
   a tela como estava ao abrir (feita de E.E0, a copia do item de entao), e salvarItem grava no item VIVO so o que a
   tela mudou em relacao a ela. O que esta escrito nos campos vai para o estado E a cada redesenho (guardar), entao a
   folha pode ser refeita inteira sem perder nada. Os passos, as fotos novas e os anexos novos valem na hora (gravam
   no item vivo); tirar foto ou anexo so vale no Salvar.

   Concluir e dono do retorno: grava primeiro, depois um brinde so ("Feito · +N milhas", com Desfazer), a celebracao
   do nivel (tarefa 2; a ultima de hoje 3, com o aviao pousando) e a sequencia de dias. O gesto de deslizar chama a
   mesma acao. As folhas pequenas da tarefa (Agora, Quando, Tempo!, Fim de bloco, menu rapido) moram em folhas-tarefa.js.

   O campo do tipo de aviso e o campoTipoDeAviso (telas-avisos.js). De outras partes, chamadas so quando existem: procVirar
   (Virar processo) e abrirProcesso (o processo da tarefa, em Ligacoes), virarPlano ou abrirAssistente (Virar plano),
   abrirVirarTarefa (folhas-tarefa.js). */

const FX_SO_NESTA = "__so";  // a sequencia de avisos feita so para esta tarefa (um objeto em it.alarme)
const FX_TIPOS_REP = [["", "Não"], ["dia", "Todo dia"], ["semana", "Toda semana"], ["mes", "Todo mês"]];

registrarAjuda({
  ficha: ["Ficha da tarefa", "Tudo sobre a tarefa numa folha só. As seções abrem sozinhas quando têm algo. Salvar grava só o que você mudou aqui: o que outro aparelho mudou enquanto a ficha estava aberta continua valendo. Concluir marca como feita. Os três pontos guardam Virar plano, Virar anotação, Virar processo e Lixo."],
  lista: ["Lista", "Onde a tarefa mora: Caixa de entrada (ainda sem decidir), Próximas ações, Aguardando (depende de alguém), Um dia, talvez, ou Anotações (material de consulta, sem data). Mudar aqui leva a tarefa ao salvar."],
  fquando: ["Quando", "A estrela de hoje, o dia marcado (não toca), o lembrete com dia e hora (toca, com o tipo de aviso), o prazo, o bloco da grade e a repetição. A seção abre sozinha quando a tarefa tem alguma data."],
  fonde: ["Onde e quanto", "Onde dá para fazer (vários lugares), quantos minutos leva, quantas milhas vale (100, 250 ou 500), a rota e a subcategoria, e se é o sapo do dia."],
  fligacoes: ["Ligações", "A que plano de voo e escala a tarefa pertence, o processo que ela acompanha, o agente de IA que a faz e de quem você está esperando algo. No alto fica a lista do que está ligado a ela (o plano, a escala, a tarefa-mãe, os passos e o processo): toque num deles para abrir."],
  maisficha: ["Mais opções", "Virar plano abre o assistente com esta tarefa como destino; se um plano em voo já nasceu dela, Abrir o plano de voo leva até ele. Virar anotação guarda como material de consulta, sem data. Virar processo junta a um caso que você acompanha. Lixo manda para o lixo, com Desfazer; na lixeira, apaga de vez."],
});

/* ---------- o estado da tela ---------- */
const fxAlarmeInicial = it => (it.alarme !== undefined && it.alarme !== null ? it.alarme : it.quando ? "um" : "lembrete");
const fxQuandoNoCampo = q => (q && String(q).length < 16 ? String(q).slice(0, 10) + "T09:00" : String(q || "").slice(0, 16));
const fxMilhas = m => (MILHAS.includes(Number(m)) ? Number(m) : null);
const fxTitulo = E => String(E.titulo || "").replace(/\s*\n\s*/g, " ").trim();
const fxPrazo = E => (E.prazo ? E.prazo + (E.prazoHora ? "T" + E.prazoHora : "") : "");
const fxMesmoAlarme = (a, b) => assinaturaDoAlarme(a) === assinaturaDoAlarme(b);
function fxRepDaRegra(regra) {
  const r = regraValida(regra);
  return { tipo: r ? r.tipo : "", dias: r && r.dias ? r.dias.slice() : [], diaDoMes: (r && r.diaDoMes) || null };
}
const fxRegraDoRep = R => (R && R.tipo ? regraValida({ tipo: R.tipo, dias: R.dias, diaDoMes: R.diaDoMes }) : null);
/* A tela de um item: o que cada campo mostra. A ficha guarda duas: a de abrir (E.ab) e a que ele mexe (E). */
function fxTela(it) {
  const hoje = diaISO(), p = PV.planos.get(it.plano), prazo = String(it.prazo || ""), ia = iaDe(it), serie = serieDoItem(it);
  const bloco = it.bloco && it.bloco.dia >= hoje && it.bloco.id ? it.bloco : null;  // de hoje em diante; nenhum = Qualquer hora
  return {
    titulo: String(it.titulo || ""), nota: String(it.nota || ""), lista: it.lista,
    hoje: !!(it.hoje && it.hoje <= hoje), hojeDe: it.hoje && it.hoje < hoje ? it.hoje : "", sapo: !!it.sapo, dia: it.dia || "", quando: fxQuandoNoCampo(it.quando), alarme: fxAlarmeInicial(it),
    prazo: prazo.slice(0, 10), prazoHora: prazo.slice(11, 16), minutos: it.minutos ? String(it.minutos) : "", quem: String(it.quem || ""),
    plano: it.plano || null, escala: p ? escalaValida(p, it.escala) : null,
    rota: it.rota || "", sub: it.sub || "", milhas: fxMilhas(it.milhas),
    ctxs: it.lista === "referencia" || !locais().length ? null : lugaresVivos(it),  // null = a ficha nao tem o campo
    bloco: bloco ? bloco.id : "", blocoEm: bloco ? bloco.dia : "",
    rep: ["proximas", "aguardando"].includes(it.lista) ? fxRepDaRegra(serie && serie.regra) : null,  // null = sem o campo Repetir
    fotos: (it.fotos || []).filter(Boolean), anexos: copia((it.anexos || []).filter(a => a && a.caminho)),
    ia: ia ? { agente: ia.agente || "", link: ia.link || "", pedido: ia.pedido || "" } : null,
  };
}
/* A ficha aberta deste item na pilha (a de cima, se houver mais de uma), ou null. */
const fxFichaDe = id => [...pilhaDeFolhas].reverse().find(f => f.E && f.id === id) || null;
const fxAberta = () => (folhaAtual && folhaAtual.E ? folhaAtual : null);

function abrirEdicao(id) {
  const it = acharItem(id);
  if (!it) return;
  if (folhaAtual && folhaAtual.E && folhaAtual.id === id) return redesenharFolha("#nenhum");
  const E0 = copia(it), ab = fxTela(E0), hoje = diaISO();
  const E = Object.assign(fxTela(it), { E0, ab, abertaEm: hoje, diaDoBloco: "", novaSub: false, subNome: "", ordenando: false, passoNovo: "",
    perguntaSerie: false, forcar: null, enviando: 0, hist: { estado: "nada", linhas: [] } });
  E.blocoDia = E.blocoEm || (E.dia > hoje ? E.dia : hoje);  // o dia que o campo Bloco mostra (o do bloco, ou o Fazer no dia que nao chegou)
  E.blocoOutro = E.blocoDia !== hoje && E.blocoDia !== diaMais(agora(), 1);
  const f = { E, id, cheia: true, classe: "ficha-tarefa", guardar() { fxGuardar(E); }, opcoesDosPassos: () => ({ ordenando: E.ordenando }) };
  f.desenhar = () => fxDesenhar(f);
  botoesMudaram();
  abrirFolha(f);
}
/* O que esta escrito nos campos vai para o estado. Um campo que nao esta na tela deixa o estado como esta.
   Fazer no dia e o Outro dia do bloco mudam outras coisas (a estrela, o bloco): mexer neles a mao conta aqui. */
function fxGuardar(E) {
  const ler = (sel, k) => { if (temCampo(sel)) E[k] = valor(sel); };
  ler("#e-titulo", "titulo"); ler("#e-nota", "nota"); ler("#e-lista", "lista"); ler("#e-quando", "quando");
  ler("#e-prazo", "prazo"); ler("#e-prazo-hora", "prazoHora"); ler("#e-min", "minutos"); ler("#e-quem", "quem");
  ler("#e-sub-novo", "passoNovo"); ler("#e-sub-nome", "subNome");
  if (temCampo("#e-alarme")) { const v = valor("#e-alarme"); if (v !== FX_SO_NESTA) E.alarme = v; }
  if (temCampo("#e-plano")) { const [p, e] = String(valor("#e-plano")).split("|"); E.plano = p || null; E.escala = (p && e) || null; }
  if (E.rep && E.rep.tipo === "mes" && temCampo("#e-rep-dia")) E.rep.diaDoMes = Number(valor("#e-rep-dia")) || null;
  if (E.ia && temCampo("#e-ia-agente")) E.ia = { agente: valor("#e-ia-agente"), link: valor("#e-ia-link"), pedido: valor("#e-ia-pedido") };
  if (E.blocoOutro && temCampo("#e-bloco-dia")) { const v = valor("#e-bloco-dia"); if (v !== E.blocoDia) fxEscolherDiaDoBloco(E, v); }
  if (temCampo("#e-dia")) { const v = valor("#e-dia"); if (v !== E.dia) fxDiaDigitado(E, v); }
}
/* Mexeu numa pilula: o que esta escrito vai para o estado e a folha e refeita a partir dele. */
function fxMexer(fn, foco) {
  const f = fxAberta();
  if (!f) return;
  fxGuardar(f.E);
  if (fn(f.E, f) === false) return;
  redesenharFolha(foco || "#nenhum");
}

/* ---------- Quando: a estrela, o dia e o bloco andam juntos (as regras de 09/12/2026) ---------- */
/* O dia que um bloco de outro dia pos em Fazer no dia (E.diaDoBloco) so sai se o campo ainda o mostra. */
function fxPoeDia(E, dia, doBloco) {
  E.dia = dia; E.diaDoBloco = doBloco || "";
  const c = document.querySelector("#folha #e-dia"); if (c) c.value = dia;
}
function fxDesfazerDiaDoBloco(E) {
  if (E.diaDoBloco && E.dia === E.diaDoBloco) fxPoeDia(E, E.ab.dia, "");
  E.diaDoBloco = "";
}
/* Fazer hoje: marcar com o Bloco num dia que nao chegou volta o Bloco (e o Fazer no dia, que anda com ele) para hoje,
   sem bloco de outro dia. */
function fxMudouHoje(E, marcou) {
  const hoje = diaISO();
  if (marcou && (E.blocoDia > hoje || (E.bloco && E.blocoEm > hoje))) {
    fxDesfazerDiaDoBloco(E);
    if (E.dia > hoje) fxMudouDia(E, hoje);
    E.bloco = E.blocoEm = ""; E.blocoDia = hoje; E.blocoOutro = false;
  }
  E.hoje = !!marcou;
}
/* Fazer no dia, a mao: um dia que ainda nao chegou tira a estrela de hoje (a tarefa e daquele dia); com bloco de outro
   dia (ou de hoje, com o dia futuro), o Bloco vai para essa data, com o mesmo bloco se existir la, ou para Qualquer hora. */
function fxMudouDia(E, v) {
  const hoje = diaISO(), futuro = !!v && v > hoje;
  E.dia = v; E.diaDoBloco = "";
  if (futuro) E.hoje = false;
  if (!E.bloco || !(E.blocoEm > hoje || futuro)) return;
  const bs = futuro ? blocosDoDia(v) : null;
  if (bs && bs.some(b => b.id === E.bloco)) E.blocoEm = v;
  else E.bloco = E.blocoEm = "";
  if (v >= hoje) { E.blocoDia = v; E.blocoOutro = v !== hoje && v !== diaMais(agora(), 1); }
}
/* O dia digitado tecla a tecla (no PC, um change por tecla: "01" e depois "15"): a estrela e o bloco saem do estado de
   quando ele comecou a mexer no campo (E.antesDoDia), nunca de um valor do meio, que tiraria o bloco de outro dia. O
   resultado e o do seletor do celular, que manda um change so. A foto e tirada no primeiro change e esquecida quando a
   folha e refeita (uma pilula, fxDesenhar) ou quando o campo perde o foco. */
const FX_DO_DIA = ["dia", "hoje", "bloco", "blocoEm", "blocoDia", "blocoOutro", "diaDoBloco"];
function fxDiaDigitado(E, v) {
  if (!E.antesDoDia) E.antesDoDia = Object.fromEntries(FX_DO_DIA.map(k => [k, E[k]]));
  Object.assign(E, E.antesDoDia);
  if (v !== E.dia) fxMudouDia(E, v);
}
/* A fileira de dia do Bloco e o "quando" da tarefa (pedido do Carlos em 15/12/2026): Hoje, Amanha ou a data do Outro dia
   vao tambem para o Fazer no dia, como se ele tivesse digitado la (fxMudouDia: um dia que nao chegou tira a estrela de
   hoje; o bloco vai junto se existir no dia novo, senao sai). O prazo nunca muda, mesmo vencido. Outro dia sozinho so abre
   o campo da data. No PC a data do Outro dia chega tecla a tecla: o estado sai de quando ele comecou a digitar
   (fxDiaDigitado), e um dia do meio que ja passou nao vale. */
function fxEscolherDiaDoBloco(E, v) {
  const hoje = diaISO(), amanha = diaMais(agora(), 1);
  if (v === "outro") { E.blocoOutro = true; if (E.blocoDia === hoje || E.blocoDia === amanha) E.blocoDia = ""; return; }
  if (v === "hoje" || v === "amanha") {
    const dia = v === "hoje" ? hoje : amanha;
    if (E.dia !== dia) fxMudouDia(E, dia);
    if (E.bloco && E.blocoEm > hoje && E.blocoEm !== dia) E.bloco = E.blocoEm = "";
    E.blocoDia = dia; E.blocoOutro = false;
    return;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) && v >= hoje) { fxDiaDigitado(E, v); E.blocoDia = v; }
  else { if (E.antesDoDia) Object.assign(E, E.antesDoDia); E.blocoDia = ""; }
  E.blocoOutro = true;
  fxPoeDia(E, E.dia, E.diaDoBloco);  // o campo Fazer no dia mostra o dia (o fxGuardar le os dois campos)
}
function fxCampoBloco(E) {
  if (!ATIVAS.includes(E.ab.lista) || E.ab.lista === "referencia") return "";
  if (E.quando) {  // com horario, o horario manda: so diz em que bloco ele cai
    const b = E.quando.slice(0, 10) === diaISO() ? blocoNaHora(E.quando) : null;
    return b ? `<p class="sub">No bloco do horário: ${esc(b.nome)} ${ajuda("bloco")}</p>` : "";
  }
  const hoje = diaISO(), amanha = diaMais(agora(), 1), dia = E.blocoDia || "";
  const diaPil = (v, rot, on) => `<button type="button" class="pilula" data-acao="ficha-bloco-dia" data-v="${v}" aria-pressed="${on}">${rot}</button>`;
  return `<div class="campo" id="e-bloco"><div class="rotulo-linha"><span class="rotulo">Bloco</span>${ajuda("bloco")}</div>
    <div class="trilho" role="group" aria-label="Dia do bloco">${diaPil("hoje", "Hoje", !E.blocoOutro && dia === hoje)}${diaPil("amanha", "Amanhã", !E.blocoOutro && dia === amanha)}${diaPil("outro", "Outro dia", !!E.blocoOutro)}</div>
    ${E.blocoOutro ? campo("Outro dia", `<input type="date" id="e-bloco-dia" min="${hoje}" value="${esc(dia)}">`) : ""}
    <div class="trecho" id="e-bloco-lista">${fxListaDeBlocos(E)}</div></div>`;
}
/* Os blocos do dia escolhido no campo Bloco (refeitos sozinhos quando ele digita o Outro dia). */
function fxListaDeBlocos(E) {
  const dia = E.blocoDia || "", bs = dia ? blocosDoDia(dia) : null;
  const pil = (v, rot) => `<button type="button" class="pilula" data-acao="ficha-bloco" data-v="${esc(v)}" aria-pressed="${v ? E.bloco === v && E.blocoEm === dia : !E.bloco}">${esc(rot)}</button>`;
  return `<div class="trilho" role="group" aria-label="Bloco">${pil("", "Qualquer hora")}${(bs || []).map(b => pil(b.id, `${b.inicio} ${b.nome}`)).join("")}</div>
    ${dia && !bs ? '<p class="sub">Nesse dia não há blocos na grade.</p>' : ""}`;
}
/* O tipo de aviso: o campo do telas-avisos.js (o <select id="e-alarme"> que o fxGuardar le, com "So nesta tarefa…"). */
function fxCampoAlarme(it, E) { return campoTipoDeAviso(Object.assign({}, it, { alarme: E.alarme }), "e"); }
function fxCampoRepetir(E) {
  const R = E.rep, pil = (acao, v, rot, on) => `<button type="button" class="pilula" data-acao="${acao}" data-v="${v}" aria-pressed="${on}">${rot}</button>`;
  return `<div class="campo" id="e-repetir"><div class="rotulo-linha"><span class="rotulo">Repetir</span>${ajuda("repetir")}</div>
    <div class="trilho" role="group" aria-label="Repetir">${FX_TIPOS_REP.map(([v, n]) => pil("ficha-repetir", v, n, R.tipo === v)).join("")}</div>
    ${R.tipo === "semana" ? `<div class="trilho" role="group" aria-label="Dias da semana">${DIAS_DA_REPETICAO.map((n, d) => pil("ficha-repetir-dia", d, n, R.dias.includes(d))).join("")}</div>` : ""}
    ${R.tipo === "mes" ? campo("No dia do mês", `<input type="number" id="e-rep-dia" min="1" max="31" inputmode="numeric" value="${esc(R.diaDoMes || "")}">`) : ""}</div>`;
}
/* Os trechos do Quando que dependem do dia e do lembrete: cada um num envoltorio (.trecho) que fxRefazerQuando refaz. */
/* A estrela de outro dia continua valendo (marcadaParaHojeEm); a ficha diz de quando ela e (4.8.2, 18/12/2026). */
const fxEstrelaDe = d => (dataCurta(d) === "ontem" ? "marcada ontem" : `marcada em ${dataCurta(d)}`);
const fxTrechoHoje = E => `<div class="trilho" role="group" aria-label="Hoje"><button type="button" class="pilula" data-acao="ficha-hoje" aria-pressed="${E.hoje}">${ICO.estrela}Fazer hoje</button>${ajuda("hoje")}</div>` +
  (E.hoje && E.hojeDe ? `<p class="sub" id="e-hoje-de">${esc(fxEstrelaDe(E.hojeDe))}</p>` : "");
function fxTrechoLembrete(it, E) {
  const grade = E.quando ? avisoDaGrade(E.quando, E.ctxs || []) : "";
  return (grade ? `<p class="sub" id="e-grade">${esc(grade)}</p>` : "") + (E.quando ? fxCampoAlarme(it, E) : "");
}
function fxCorpoQuando(it, E) {
  return `<div class="trecho" id="e-hoje-linha">${fxTrechoHoje(E)}</div>` +
    campo("Fazer no dia (não toca)", `<input type="date" id="e-dia" value="${esc(E.dia)}">`, "dia") +
    campo("Lembrete: dia e hora (toca)", `<input type="datetime-local" id="e-quando" value="${esc(E.quando)}">`, "lembrete") +
    `<div class="trecho" id="e-lembrete-extra">${fxTrechoLembrete(it, E)}</div>` +
    `<div class="linha2">${campo("Prazo", `<input type="date" id="e-prazo" value="${esc(E.prazo)}">`, "prazo")}${campo("Hora do prazo", `<input type="time" id="e-prazo-hora" value="${esc(E.prazoHora)}">`)}</div>` +
    `<div class="trecho" id="e-bloco-trecho">${fxCampoBloco(E)}</div>` + (E.rep ? fxCampoRepetir(E) : "");
}
/* Mexeu no dia, no lembrete ou no Outro dia do bloco: o estado acompanha e so os trechos que dependem deles sao refeitos
   (a estrela, a dica da grade, o tipo de aviso, o Bloco). O campo em que ele digita nunca e refeito nem perde o foco:
   no PC o Chromium manda um change a cada tecla num campo de data, e refazer a folha inteira jogava fora o resto do que
   ele digitava (o "5" de "15" ia para lugar nenhum). O seletor do celular manda um change so, pelo mesmo caminho. */
function fxRefazerQuando(f, campoId) {
  const E = f.E, it = acharItem(f.id);
  if (!it) return;
  const trocar = (id, html) => { const el = document.getElementById(id); if (el) { el.innerHTML = html; mostrarEscolhidas(el); } };
  trocar("e-hoje-linha", fxTrechoHoje(E));
  trocar("e-lembrete-extra", fxTrechoLembrete(it, E));
  if (campoId === "e-bloco-dia") trocar("e-bloco-lista", fxListaDeBlocos(E));  // o campo do Outro dia mora no Bloco
  else trocar("e-bloco-trecho", fxCampoBloco(E));
}

/* ---------- Onde e quanto ---------- */
/* A mae (passos.js) voa a soma dos passos: no lugar das milhas, uma linha que diz isso. O valor guardado nela fica (o
   Salvar nao o toca) e o controle volta se ela perder os passos. */
function fxCorpoOnde(E, it) {
  const L = E.ab.lista, anot = L === "referencia", rota = rotaPorId(E.rota), sub = rota ? subDaRota(rota.id, E.sub) : null;
  const pil = (acao, v, rot, on) => `<button type="button" class="pilula" data-acao="${acao}" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
  const trilho = (rotulo, html) => `<div class="trilho" role="group" aria-label="${rotulo}">${html}</div>`;
  let h = "";
  if (!anot) {
    if (E.ctxs) h += campo("Onde dá para fazer", trilho("Onde dá para fazer", locais().map(([c, n]) => pil("ficha-ctx", c, n, E.ctxs.includes(c))).join("")), "contexto");
    h += campo("Minutos", `<input type="number" id="e-min" min="1" max="600" inputmode="numeric" value="${esc(E.minutos)}">`, "minutos");
    h += campo("Milhas", it && ehMae(it) ? '<p class="sub">Esta tarefa voa a soma das milhas dos passos.</p>'
      : trilho("Milhas", MILHAS.map(n => pil("ficha-milhas", n, String(n), E.milhas === n)).join("")), "milhas");
  }
  h += campo("Rota", trilho("Rota", pil("ficha-rota", "", "Sem rota", !rota) + rotas().map(r => pil("ficha-rota", r.id, r.nome, !!rota && rota.id === r.id)).join("")), "rota");
  if (rota) {
    h += campo("Subcategoria", trilho("Subcategoria", pil("ficha-sub", "", "Sem subcategoria", !sub) + rota.subs.map(s => pil("ficha-sub", s.id, s.nome, !!sub && sub.id === s.id)).join("") +
      pil("ficha-sub", "__nova", "+ nova", !!E.novaSub)), "sub");
    if (E.novaSub) h += campo("Nome da subcategoria nova", `<form class="rapido" data-form="ficha-sub-nova" autocomplete="off"><input type="text" id="e-sub-nome" data-foco value="${esc(E.subNome)}" enterkeyhint="done"><button type="submit" class="bt">Criar</button></form>`);
  }
  if (!anot && L !== "passo") h += `<div class="trilho" role="group" aria-label="Sapo do dia">${pil("ficha-sapo", "1", "Sapo do dia", E.sapo)}${ajuda("sapo")}</div>`;
  return h;
}

/* ---------- Passos ("Dividir"): cada passo e uma tarefa (passos.js) e vale na hora, nunca pelo Salvar ---------- */
/* Os passos da mae, como as linhas das listas (fichaItem simples: a caixa conclui, o titulo abre a ficha do passo), sem o
   "↳" (a mae e esta). ordenando: as setas e o arrastar do Mudar ordem, que gravam a ordem. fazer: a lista do Dividir da
   Agora, com Fazer este (a Agora do passo). */
function fxListaDePassos(it, { fazer = false, ordenando = false } = {}) {
  const filhos = filhosDe(it.id), id = esc(it.id), ordem = ordenando && !fazer && filhos.length >= 2;
  const seta = (f, dir, rotulo, ico, ponta) => `<button type="button" class="bt-icone" data-acao="passo-mover" data-id="${esc(f.id)}" data-dir="${dir}" aria-label="${rotulo} “${esc(f.titulo)}”"${ponta ? " disabled" : ""}>${ico}</button>`;
  const linhas = filhos.map((f, k) => {
    const lado = fazer ? (f.feitoEm ? "" : `<button type="button" class="bt" data-acao="agora-passo" data-id="${esc(f.id)}">Fazer este</button>`)
      : ordem ? `<span class="setas">${seta(f, -1, "Subir", ICO.subir, k === 0)}${seta(f, 1, "Descer", ICO.descer, k === filhos.length - 1)}</span>` : "";
    return `<div class="passo-linha"${ordem ? ` data-arrasta="${esc(f.id)}"` : ""}>${fichaItem(f, { modo: "simples", deslizar: false, comMae: false })}${lado}</div>`;
  }).join("");
  const botaoOrdem = !fazer && filhos.length >= 2 ? `<div class="passos-ordem"><button type="button" class="bt leve" data-acao="passos-ordem" data-id="${id}" aria-pressed="${!!ordenando}">${ordenando ? "Pronto" : "Mudar ordem"}</button>${ajuda("ordempassos")}</div>` : "";
  return botaoOrdem + `<div class="passos-lista"${ordem ? ` data-solta="passos:${id}"` : ""}>${linhas}</div>`;
}
/* A lista e o campo do proximo passo: digitar + Enter cria o passo e o campo continua pronto para o seguinte. */
function blocoPassos(it, opcoes = {}) {
  return `<div class="passos"><div id="e-passos">${fxListaDePassos(it, opcoes)}</div>
    <div class="rotulo-linha"><label class="rotulo" for="e-sub-novo">Dividir: o próximo passo</label>${ajuda("subtarefas")}</div>
    <form class="rapido passo-novo" data-form="passo-novo" autocomplete="off"><input type="text" id="e-sub-novo" name="t" value="${esc(opcoes.rascunho || "")}" placeholder="Um passo desta tarefa" enterkeyhint="enter">
    <button class="bt" type="submit">+ passo</button></form></div>`;
}
/* Os passos antigos (item.subtarefas, de antes do 4.3) que nao viraram tarefa: a tarefa arquivada, a do plano, a que tinha
   todos feitos. So para ler. */
function fxPassosAntigos(it) {
  const l = subtarefasDe(it).filter(s => s && typeof s === "object");
  return l.length ? `<p class="sub">Passos de antes do 4.3, só para ler:</p><ul class="passos-antigos">${
    l.map(s => `<li${s.feito != null ? ' class="feito"' : ""}>${esc(s.texto)}</li>`).join("")}</ul>` : "";
}
/* Refaz so a lista (e a conta) da folha de cima: o campo do proximo passo continua com o foco e o teclado. */
function fxRedesenharPassos(id) {
  const f = folhaAtual, it = acharItem(id);
  if (!f || f.id !== id || !it || typeof f.opcoesDosPassos !== "function") return;
  const el = document.getElementById("e-passos");
  if (el) el.innerHTML = fxListaDePassos(it, f.opcoesDosPassos());
  const conta = document.getElementById("e-passos-conta");
  if (conta) conta.textContent = contagemDePassos(it);
  if (typeof ligarArrastar === "function") ligarArrastar();
}
/* + passo: um passo novo no fim da fila (novoPasso). Um passo aberto reabre a mae concluida, na hora (acertarMae). */
function fxAdicionarPasso(id) {
  const texto = String(valor("#e-sub-novo") || "").trim(), mae = id ? acharItem(id) : null;
  if (!texto || !mae) return;
  Banco.criarItem(novoPasso(mae, texto));
  acertarMae(mae.id);
  const c = document.querySelector("#folha #e-sub-novo");
  if (c) { c.value = ""; if (typeof c.focus === "function") c.focus({ preventScroll: true }); }
  if (folhaAtual && folhaAtual.E) folhaAtual.E.passoNovo = "";
  if (folhaAtual && folhaAtual.D) folhaAtual.D.rascunho = "";
  fxRedesenharPassos(id);
  botoesMudaram();
}
/* Grava a ordem nova dos passos (so os que mudaram) e refaz a lista. */
function fxGravarOrdem(maeId, mudados) {
  for (const f of mudados) Banco.item(f);
  if (mudados.length) botoesMudaram();  // as setas mudam de lugar: o eco do toque nao vale
  fxRedesenharPassos(maeId);
}
/* Soltou um passo arrastado (arrastar.js): antesDeId = o passo logo abaixo de onde caiu, ou null para o fim. */
function soltarPasso(zona, id, antesDeId) {
  const maeId = zona.slice("passos:".length);
  if (toqueRepetido()) return;
  const resto = filhosDe(maeId).filter(f => f.id !== id), j = antesDeId == null ? resto.length : resto.findIndex(f => f.id === antesDeId);
  fxGravarOrdem(maeId, j < 0 ? [] : ordemNovaDosPassos(maeId, id, j));
}
/* A ficha de um passo: "Passo de", com o botao que abre a mae. */
function fxCampoPassoDe(it, mae) {
  return `<div class="campo passo-de"><div class="rotulo-linha"><span class="rotulo">Passo de</span>${ajuda("passo")}</div>
    <button type="button" class="bt leve proc-link" data-acao="ficha-abrir-mae" data-id="${esc(it.id)}" aria-label="Abrir a tarefa-mãe: ${esc(mae.titulo)}"><span>↳ ${esc(mae.titulo) || "(sem título)"}</span>${ICO.seta}</button></div>`;
}

/* ---------- Ligacoes ---------- */
/* Plano e escala num campo so ("plano|escala"): o plano atual entra mesmo fora dos em voo (sem ele, salvar o soltaria). */
function fxOpcoesDePlano(it, E) {
  const atual = it.plano && PV.planos.get(it.plano), planos = planosVivos();
  if (atual && !planos.includes(atual)) planos.unshift(atual);
  const sel = (p, e) => (E.plano === p && (E.escala || null) === (e || null) ? " selected" : "");
  let h = `<option value=""${E.plano ? "" : " selected"}>Nenhum</option>`;
  if (E.plano && !PV.planos.get(E.plano)) h += `<option value="${esc(E.plano)}|${esc(E.escala || "")}" selected>Plano não encontrado</option>`;
  for (const p of planos) {
    const nome = esc(String(p.destino || "").slice(0, 40));
    h += `<optgroup label="${nome}"><option value="${esc(p.id)}|"${sel(p.id, null)}>${nome}: sem escala</option>${
      (p.escalas || []).map(e => `<option value="${esc(p.id)}|${esc(e.id)}"${sel(p.id, e.id)}>${esc(String(e.nome || "").slice(0, 40))}</option>`).join("")}</optgroup>`;
  }
  return h;
}
function fxCorpoLigacoes(it, E) {
  const L = E.ab.lista;
  /* a lista do que esta ligado vem primeiro (4.5): plano, escala, mae, passos e processo */
  let h = mpLigacoesDaFicha(it) + (L !== "origem" ? campo("Plano de voo e escala", `<select id="e-plano">${fxOpcoesDePlano(it, E)}</select>`, "planos") : "");
  h += iaSecaoDaFicha(E.ia && it.ia ? Object.assign({}, it, { ia: Object.assign({}, it.ia, E.ia) }) : it);
  h += campo("Esperando de quem", `<input type="text" id="e-quem" value="${esc(E.quem)}" autocomplete="off" placeholder="Nome da pessoa ou empresa">`, "aguardando");
  return h;
}

/* ---------- Fotos e anexos ---------- */
function fxBlocoAnexos(E) {
  const lista = E.fotos.map(f => ({ caminho: f, tipo: "image/*", nome: "foto" })).concat(E.anexos);
  const enviando = E.enviando ? `<p class="sub" role="status">Enviando ${plural(E.enviando, "arquivo", "arquivos")}…</p>` : "";
  return (blocoAnexos(lista, "ficha-tirar") || '<p class="sub">Nenhuma foto ou anexo.</p>') + enviando;
}
/* Refaz so o bloco dos anexos: o que ele estiver escrevendo na ficha fica como esta. */
function fxMostrarAnexos(f) {
  if (!f || folhaAtual !== f) return;
  const el = document.getElementById("e-anexos");
  if (!el) return;
  el.innerHTML = fxBlocoAnexos(f.E);
  if (typeof preencherFotos === "function") preencherFotos(el);
  preencherAnexos(el);
}
/* O arquivo novo sobe e entra no item vivo na hora (mesmo que a ficha feche antes de ele terminar de subir). */
async function fxAnexar(id, arquivo) {
  if (!arquivo) return;
  if (!Cap.fotos) return brinde("Entre na sua conta para anexar arquivos.");
  const nome = String(arquivo.name || "arquivo");
  if (Number(arquivo.size) > LIMITE_DO_ANEXO) return brinde(`“${nome}” passa de 50 MB, o limite de cada arquivo.`);
  const f = fxFichaDe(id);
  if (f) { f.E.enviando++; fxMostrarAnexos(f); }
  let caminho = null;
  try { caminho = (await Cap.fotos.upload(arquivo)).id; } catch (e) { /* avisa abaixo */ }
  if (f) f.E.enviando = Math.max(0, f.E.enviando - 1);
  if (!caminho) { fxMostrarAnexos(f); return brinde(`Não consegui enviar “${nome}”. Confira a internet e tente de novo.`); }
  const imagem = String(arquivo.type || "").startsWith("image/"), anexo = { caminho, tipo: String(arquivo.type || "application/octet-stream"), nome };
  const it = acharItem(id);
  if (!it) return brinde(`“${nome}” subiu, mas o item dele não está mais aqui.`);
  if (imagem) it.fotos = (it.fotos || []).concat(caminho); else it.anexos = (it.anexos || []).concat(anexo);
  Banco.item(it);
  const g = fxFichaDe(id);
  if (g) for (const T of [g.E, g.E.ab]) { if (imagem) T.fotos.push(caminho); else T.anexos.push(copia(anexo)); }
  fxMostrarAnexos(g);
  brinde(`Anexado a “${it.titulo}”.`);
}

/* ---------- Historico: o registro do item, buscado so quando ele pede ---------- */
function fxCorpoHistorico(it, H) {
  if (H.estado === "nada") return `<button type="button" class="bt" data-acao="ficha-hist" data-id="${esc(it.id)}">Ver o histórico</button>`;
  if (H.estado === "carregando") return '<p class="sub" role="status">Buscando o histórico…</p>';
  if (H.estado === "sem") return '<p class="sub">O histórico aparece com internet, na sua conta.</p>';
  const agoraMs = agora(), numeros = numerarAparelhos(H.linhas);
  const linhas = H.linhas.map(l => {
    try {
      if (!l || typeof l !== "object") return "";
      const em = new Date(l.em).getTime();
      if (!Number.isFinite(em)) return "";  // sem data de verdade: fica de fora, como no Registro
      const frases = frasesDaLinha(l, { atual: it, agoraMs }).filter(Boolean);
      return `<li><span class="sub">${esc(diaDoRegistro(em, agoraMs))} ${esc(horaCurta(em))} · ${esc(rotuloDaLinha(l, numeros))}</span>${frases.map(t => `<span>${esc(t)}</span>`).join("")}</li>`;
    } catch (e) { return ""; }  // linha estranha: fica de fora
  }).join("");
  /* o item de antes do registro comecar: quando foi criado (telas-registro.js) */
  const criado = typeof regCriadoAntes === "function" ? regCriadoAntes(it, H.linhas) : "";
  if (!linhas) return `<p class="sub">${criado ? esc(criado) : "Nada registrado ainda."}</p>`;
  return `<ul class="hist-lista">${linhas}${criado ? `<li><span class="sub">${esc(criado)}</span></li>` : ""}</ul>`;
}
function fxMostrarHistorico(f) {
  if (!f || folhaAtual !== f) return;
  const el = document.getElementById("e-hist"), it = acharItem(f.id);
  if (el && it) el.innerHTML = fxCorpoHistorico(it, f.E.hist);
}

/* ---------- o desenho ---------- */
function fxListas(it) {
  const listas = [["entrada", "Caixa de entrada"], ["proximas", "Próximas ações"], ["aguardando", "Aguardando"], ["umdia", "Um dia, talvez"], ["referencia", "Anotações"]];
  const p = PV.planos.get(it.plano);
  if (it.lista === "passo" || (p && p.origem !== it.id && ATIVAS.includes(it.lista))) listas.push(["passo", "Passo do plano"]);
  else if (it.lista === "origem") listas.push(["origem", "Guardado no plano"]);
  else if (!ATIVAS.includes(it.lista)) listas.push([it.lista, it.lista === "feito" ? "Concluídos" : "Lixo"]);
  return listas;
}
const FX_NOMES = { passo: "Passo do plano", referencia: "Anotação", origem: "Guardado no plano", feito: "Concluída", lixo: "No lixo" };
const FX_AVISOS = {
  referencia: ["Anotação: não toca, não entra em Hoje e não conta em nada.", "anotacao"],
  passo: ["Passo do plano: fica fora das listas até virar tarefa.", "passos"],
  origem: ["Guardado no plano: as datas não tocam enquanto ele estiver aqui. Escolha outra lista para devolver.", "deondeveio"],
};
const fxTemQuando = (E, it) => !!(E.hoje || E.dia || E.quando || E.prazo || E.bloco || (E.rep && E.rep.tipo) || it.hoje);
const fxTemOnde = E => !!((E.ctxs && E.ctxs.length) || E.minutos || E.milhas || E.rota || E.sapo);
const fxTemLigacoes = (E, it) => !!(E.plano || it.processo || iaDe(it) || E.quem || maeDe(it) || temPassoAberto(it));
function fxDesenhar(f) {
  const E = f.E, it = acharItem(f.id);
  E.antesDoDia = null;  // a folha refeita comeca outra edicao do dia (fxDiaDigitado)
  if (!it) return cabecalhoFolha("Tarefa", "ficha") + vazio("Não está mais aqui", "Este item foi apagado em outro aparelho.") +
    rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Fechar</button>');
  const L = E.ab.lista, id = esc(it.id), passo = L === "passo", origem = L === "origem", anot = L === "referencia", feita = !!it.feitoEm;
  const aviso = FX_AVISOS[L] ? `<p class="sub">${FX_AVISOS[L][0]} ${ajuda(FX_AVISOS[L][1])}</p>` : "";
  /* o passo de uma tarefa (passos.js) mostra a mae; so a tarefa aberta das listas ativas se divide (o passo nao: a vez dele
     e a da mae); o que ficou dos passos antigos aparece so para ler */
  const mae = maeDe(it), filhos = filhosDe(it.id), antigos = subtarefasDe(it).length > 0;
  const dividir = !passo && !origem && !anot && !mae && ATIVAS.includes(L);
  const corpoPassos = (dividir ? blocoPassos(it, { ordenando: E.ordenando, rascunho: E.passoNovo })
    : filhos.length ? `<div id="e-passos">${fxListaDePassos(it, { ordenando: E.ordenando })}</div>` : "") + fxPassosAntigos(it);
  const topo = mpCaminhoDaFicha(it) + campo("O quê", `<textarea id="e-titulo" class="ficha-titulo" rows="1">${esc(E.titulo)}</textarea>`) + (mae ? fxCampoPassoDe(it, mae) : "") +
    campo("Detalhes", `<textarea id="e-nota" rows="3" placeholder="Detalhes, links, telefone…">${esc(E.nota)}</textarea>`) + blocoLinks(it) +
    campo("Lista", `<select id="e-lista">${fxListas(it).map(([k, n]) => `<option value="${esc(k)}"${E.lista === k ? " selected" : ""}>${n}</option>`).join("")}</select>`, "lista") + aviso +
    mpVerNoMapaDaFicha(it);  // 4.5: no alto, sempre a vista, nunca numa secao fechada
  const n = E.fotos.length + E.anexos.length, sid = s => `fx-${s}-${it.id}`;
  const anexar = Cap.fotos ? `<div class="av-botoes"><button type="button" class="bt" data-acao="ficha-anexar" data-id="${id}">${ICO.anexo}Anexar foto ou arquivo</button>${ajuda("anexar")}</div>` : "";
  const secoes = [
    passo || anot ? "" : secaoRecolhivel(sid("quando"), "Quando", fxCorpoQuando(it, E), fxTemQuando(E, it), "fquando"),
    secaoRecolhivel(sid("onde"), anot ? "Pasta" : "Onde e quanto", fxCorpoOnde(E, it), fxTemOnde(E), anot ? "ondeguardar" : "fonde"),
    dividir || filhos.length || antigos ? secaoRecolhivel(sid("passos"), `Passos <span class="conta" id="e-passos-conta">${esc(contagemDePassos(it))}</span>`,
      corpoPassos, filhos.length > 0 || antigos, "subtarefas") : "",
    anot ? "" : secaoRecolhivel(sid("ligacoes"), "Ligações", fxCorpoLigacoes(it, E), fxTemLigacoes(E, it), "fligacoes"),
    secaoRecolhivel(sid("anexos"), `Fotos e anexos${n ? ` <span class="conta">${n}</span>` : ""}`, `<div id="e-anexos">${fxBlocoAnexos(E)}</div>${anexar}`, n > 0, "anexos"),
    secaoRecolhivel(sid("hist"), "Histórico", `<div id="e-hist">${fxCorpoHistorico(it, E.hist)}</div>`, false, "historico"),
  ].join("");
  const concluir = origem || anot ? "" : `<button type="button" class="bt" data-acao="concluir" data-id="${id}" data-para="${feita ? "aberta" : "feita"}" data-fecha="1">${feita ? "Reabrir" : "Concluir"}</button>`;
  return cabecalhoFolha(FX_NOMES[L] || "Tarefa", "ficha") + `<div class="ficha-corpo">${topo}${secoes}${E.perguntaSerie ? fxPerguntaSerie(it.id) : ""}</div>` +
    `<div class="rodape entre"><button type="button" class="bt-icone" data-acao="ficha-mais" data-id="${id}" aria-label="Mais opções">${ICO.opcoes}</button>` +
    `<span class="lado">${concluir}<button type="button" class="bt forte" data-acao="salvar-item" data-id="${id}">Salvar</button></span></div>`;
}

/* ---------- Repetir: a pergunta ao mudar uma ocorrencia (as regras moram em recorrencia.js) ---------- */
/* De onde o campo comeca (o dia da semana e o dia do mes): numa ocorrencia, o dia planejado dela; senao, a
   data-ancora do que esta na tela (lembrete, dia, prazo, hoje). */
function fxAncora(E, it) {
  if (serieDoItem(it) && ehDataISO(it.serie.data)) return it.serie.data;
  return ancoraDe({ quando: E.quando, dia: E.dia, prazo: fxPrazo(E) });
}
/* A regra escolhida: { regra } (null = Nao) ou { erro }. undefined = a ficha nao tem o campo. */
function fxLerRepetir(E) {
  if (!E.rep) return undefined;
  if (!E.rep.tipo) return { regra: null };
  const regra = fxRegraDoRep(E.rep);
  return regra ? { regra } : { regra: null, erro: E.rep.tipo === "semana" ? "Escolha pelo menos um dia da semana." : "Escolha o dia do mês, de 1 a 31." };
}
/* Os campos do modelo que ele mudou na tela (os que perguntam). Datas, lista e alarme nunca perguntam. */
function fxConteudoMudado(E) {
  const A = E.ab, m = [];
  if ((fxTitulo(E) || A.titulo) !== A.titulo) m.push("titulo");
  if (E.nota.trim() !== A.nota.trim()) m.push("nota");
  if (E.rota !== A.rota) m.push("rota");
  if (E.sub !== A.sub) m.push("sub");
  if (E.milhas !== A.milhas) m.push("milhas");
  if ((Number(E.minutos) || null) !== (Number(A.minutos) || null)) m.push("minutos");
  if (E.ctxs && !mesmosLugares(E.ctxs, A.ctxs)) m.push("lugares");
  if (E.quem.trim() !== A.quem.trim()) m.push("quem");
  return m;
}
function fxPerguntaSerie(id) {
  const op = (v, titulo, sub) => `<button type="button" class="escolha" data-acao="serie-salvar" data-id="${esc(id)}" data-v="${v}">${ICO.check}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  return `<div id="e-serie-pergunta" class="cartao serie-pergunta"><div class="rotulo-linha"><p class="pergunta">Mudar só esta ou esta e as próximas?</p>${ajuda("repetir")}</div>
    <div class="escolhas">${op("esta", "Só esta", "As outras repetições ficam como estão.")}${op("proximas", "Esta e as próximas", "Vale também para as que vêm depois desta e para as que ainda vão nascer.")}</div></div>`;
}
/* O que a ficha muda na repeticao antes de gravar o item. Devolve o que fazer depois de grava-lo (ou null). */
function fxRepeticaoAoSalvar(it, { rep, repMudou, serie, conteudo, resposta }) {
  if (serie && repMudou) return mudarRegraDaOcorrencia(it, serie, rep.regra, conteudo);
  if (!serie && repMudou && rep.regra && ["proximas", "aguardando"].includes(it.lista)) return criarSerieDoItem(it, rep.regra);
  if (serie && resposta === "proximas" && conteudo.length) return () => aplicarNasProximas(it, conteudo);
  return null;
}

/* ---------- salvar: so o que a tela mudou, no item vivo ---------- */
/* Devolve true se gravou (e a ficha fechou). extra.lista vale no lugar do campo Lista; extra.serie e a resposta a
   "Mudar só esta ou esta e as próximas?" ("esta" ou "proximas"): sem ela, a ocorrencia que mudou de conteudo pergunta
   e nada se grava. */
async function salvarItem(id, extra = {}) {
  const f = fxFichaDe(id), it = acharItem(id);
  if (!f) return false;
  if (!it) { fxFecharFicha(id); brinde("Este item não existe mais."); return false; }
  const E = f.E, A = E.ab;
  if (f === folhaAtual) fxGuardar(E);
  /* a repeticao e lida antes de mexer no item: uma recusa ou a pergunta nao deixam nada pela metade */
  const rep = fxLerRepetir(E);
  if (rep && rep.erro) { brinde(rep.erro); return false; }
  const serie = serieDoItem(it), repMudou = !!rep && !mesmaRegra(rep.regra, fxRegraDoRep(A.rep));
  const conteudo = serie ? fxConteudoMudado(E) : [];
  if (serie && !repMudou && conteudo.length && !extra.serie) {
    E.forcar = { lista: extra.lista };
    E.perguntaSerie = true;
    botoesMudaram();
    if (f === folhaAtual) {
      redesenharFolha("#nenhum");
      const el = document.getElementById("e-serie-pergunta");
      if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    }
    return false;
  }
  const antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null }, lista = extra.lista || E.lista;
  let aviso = "";
  const titulo = fxTitulo(E);
  if (titulo && titulo !== A.titulo) it.titulo = titulo;
  if (E.nota.trim() !== A.nota.trim()) it.nota = E.nota.trim();
  if (E.ctxs && !mesmosLugares(E.ctxs, A.ctxs)) porLugares(it, E.ctxs);  // o id de um local apagado fica, se ele nao mexeu
  if ((Number(E.minutos) || null) !== (Number(A.minutos) || null)) it.minutos = Math.min(600, Math.max(1, Math.round(Number(E.minutos)))) || null;
  if (E.quem.trim() !== A.quem.trim()) it.quem = E.quem.trim();
  if (f === folhaAtual) iaGravarDaFicha(it, A.ia);
  /* fotos e anexos: so os que ele tirou saem; os que chegaram por outro aparelho ficam */
  const fotosTiradas = A.fotos.filter(x => !E.fotos.includes(x)), anexosTirados = A.anexos.filter(a => !E.anexos.some(b => b.caminho === a.caminho)).map(a => a.caminho);
  if (fotosTiradas.length) it.fotos = (it.fotos || []).filter(x => !fotosTiradas.includes(x));
  if (anexosTirados.length) it.anexos = (it.anexos || []).filter(a => !a || !anexosTirados.includes(a.caminho));
  if (lista !== A.lista) it.lista = lista;
  if (A.lista !== "passo" && A.lista !== "referencia") {  // o passo e a anotacao nao tem datas
    if (E.sapo !== A.sapo) it.sapo = E.sapo;
    const base = E.abertaEm, quando = E.quando;  // o dia em que a ficha abriu: salvar depois da meia-noite nao troca o bloco
    const bFut = !!E.bloco && E.blocoEm > base, bFutura = bFut && !quando;  // com horario, o horario manda
    let dia = E.dia;
    if (quando && E.diaDoBloco && dia === E.diaDoBloco) dia = A.dia;  // o dia que o bloco pos no campo nao vale sem o bloco
    if (E.hoje !== A.hoje) it.hoje = E.hoje ? diaISO() : null;
    if (dia !== A.dia) it.dia = dia || null;
    /* um hoje futuro (posto por um bloco de outro dia) e a face escondida do Fazer no dia: acompanha o campo, ou some */
    const blocoMudou = E.bloco !== A.bloco || E.blocoEm !== A.blocoEm;
    if (!(bFutura && blocoMudou) && it.hoje && it.hoje > base && (dia !== A.dia || (!E.bloco && A.bloco))) {
      it.hoje = dia && dia > base ? dia : null;
      if (it.bloco && it.bloco.dia !== (it.hoje || it.dia)) it.bloco = null;
    }
    if (it.sapo && !it.hoje) it.hoje = diaISO();
    if (bFut) {  // bloco de outro dia: manda sobre a estrela e o dia
      if (bFutura && blocoMudou) Object.assign(it, { bloco: { dia: E.blocoEm, id: E.bloco }, hoje: E.blocoEm, dia: E.blocoEm });
    } else {
      const bloco = E.hoje ? E.bloco : "";  // sem a estrela nao ha bloco de hoje
      if (bloco !== A.bloco || (bloco && E.blocoEm !== A.blocoEm)) it.bloco = bloco ? { dia: base, id: bloco } : null;
    }
    if (quando.slice(0, 16) !== A.quando) it.quando = quando || null;
    if (it.quando && it.bloco) it.bloco = null;  // o horario manda; guardado junto, o bloco velho voltaria quando o horario saisse
    if (!fxMesmoAlarme(E.alarme, A.alarme)) it.alarme = E.alarme;
    const prazo = fxPrazo(E);  // hora sem data nao guarda nada
    if (prazo !== fxPrazo(A)) it.prazo = prazo || null;
  }
  if (E.rota !== A.rota) it.rota = E.rota || null;
  if (E.sub !== A.sub) it.sub = E.sub || null;
  if (E.milhas !== A.milhas) it.milhas = E.milhas;
  if (A.lista !== "origem" && A.lista !== "referencia" && (E.plano !== A.plano || E.escala !== A.escala)) {
    const p = PV.planos.get(E.plano);
    Object.assign(it, { plano: E.plano, escala: p ? escalaValida(p, E.escala) : null });
  }
  if (antes.lista === "origem" && it.lista !== "origem") delete it.antes;  // ele devolveu para uma lista
  if (it.lista === "passo" && !it.plano) { it.lista = "proximas"; aviso = "Sem plano, o passo virou próxima ação."; }
  if (it.lista === "passo") {  // passo nunca tem data, nem a que estava numa ficha velha
    if (antes.lista !== "passo") aviso = "Voltou a ser passo do plano, sem datas.";
    voltarAPasso(it);
  }
  if (it.lista !== antes.lista || it.plano !== antes.plano || it.escala !== antes.escala) delete it.depois;
  if (it.sapo) for (const o of PV.itens.values()) if (o.id !== it.id && o.sapo && !o.feitoEm) { o.sapo = false; Banco.item(o); }
  if (it.lista === "referencia") paraAnotacao(it);  // virou anotacao (ou ja era): nada de data, plano ou lembrete
  const depois = fxRepeticaoAoSalvar(it, { rep, repMudou, serie, conteudo, resposta: extra.serie });
  Banco.item(it);
  PV.arquivo = PV.arquivo.map(i => (i.id === it.id ? it : i)).filter(i => i.id !== it.id || !ATIVAS.includes(it.lista));
  if (depois) depois();
  fxFecharFicha(id);
  if (aviso) brinde(aviso);
  return true;
}
/* Fecha a ficha deste item e o que estiver em cima dela. */
function fxFecharFicha(id) {
  const f = fxFichaDe(id);
  while (f && folhaAtual && pilhaDeFolhas.includes(f)) fecharFolha();
}

/* ---------- concluir, estrela, sapo ---------- */
/* De onde o toque veio, para o confete sair dali. */
function fxOnde(bt) {
  const r = bt && typeof bt.getBoundingClientRect === "function" ? bt.getBoundingClientRect() : null;
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : {};
}
/* Depois de gravar a conclusao: um brinde so (com Desfazer), a celebracao do nivel e a sequencia de dias.
   A ultima de hoje (so se ela era de hoje) pousa o dia. */
function fxDepoisDeConcluir(it, { eraDeHoje, desfazer, x, y, texto, milhas = milhasVoadas(it) }) {
  const hoje = diaISO(), ultima = !!eraDeHoje && ultimaDoDia(PV.itens.values(), hoje);
  const seqAntes = (PV.cfg || {}).sequencia || null, seq = atualizarSequencia(PV.cfg, hoje), mudouSeq = JSON.stringify(seq) !== JSON.stringify(seqAntes);
  const ganho = milhas > 0 ? `+${milhas} milhas` : "";  // a mae que fecha sem passo concluido na hora voa 0: sem linha de milhas
  brinde(ganho ? `${texto || "Feito"} · ${ganho}` : texto || "Feito", () => {
    desfazer();
    if (mudouSeq && !milhasDoDia(PV.itens.values(), hoje)) Banco.cfg({ sequencia: seqAntes });
  });
  celebrar(ultima ? NIVEIS.dia : NIVEIS.tarefa, { x, y, texto: ultima ? "Dia pousado" : ganho });
  if (ultima && typeof pousarAviao === "function") pousarAviao();
  if (mudouSeq) Banco.cfg({ sequencia: seq });
}
/* Concluir ou reabrir. para ("feita" ou "aberta"): o que o botao dizia; se a tarefa ja ficou assim em outro aparelho,
   nada muda. fecha: o Concluir da ficha, que grava antes o que ele escreveu e fecha a ficha.
   Toque duplo: toda conclusao arma a trava (botoesMudaram) e toda entrada a respeita. Sem ela, o segundo toque reabria
   a tarefa (a caixa da lista nao manda data-para) ou, com a lista ja reordenada, concluia a de baixo.
   Os passos (passos.js): mae feita <=> todos os passos feitos, na hora, sem esperar o banco (acertarMae direto, so a mae
   deste passo: o dado e daqui e acabou de ser gravado). Concluir a mae conclui antes os passos abertos, com a mesma hora e um brinde so;
   concluir o ultimo passo conclui a mae antes da celebracao (o dia pode pousar), sem brinde a mais. Reabrir um passo
   reabre a mae; reabrir a mae reabre o ultimo passo concluido. O Desfazer devolve tudo junto. */
async function tocouEmConcluir(d, bt) {
  const id = d && d.id;
  if (!id || toqueRepetido()) return;
  if (d.fecha && fxFichaDe(id) && !(await salvarItem(id))) return;
  const it = acharItem(id);
  if (!it) return;
  if (d.para && (d.para === "feita") === !!it.feitoEm) { brinde(it.feitoEm ? "Já estava concluída." : "Já estava aberta."); return; }
  const mae = maeDe(it);
  const maeId = mae ? mae.id : null;
  if (it.feitoEm) {
    reabrirComPassos(it);
    acertarMae(maeId);
  } else {
    const eraDeHoje = [it, ...passosAbertosDe(it.id)].some(ehDeHoje), ms = agora();
    const passos = concluirComPassos(it, ms);
    acertarMae(maeId, ms);
    const milhas = passos.length ? passos.reduce((s, p) => s + milhasVoadas(acharItem(p)), 0) : milhasVoadas(it);  // a mae voa a soma dos passos que este toque concluiu
    fxDepoisDeConcluir(it, Object.assign({ milhas, eraDeHoje, desfazer: () => {
      /* os passos antes dela, como no reabrirComPassos: no meio do caminho, outro aparelho ve um passo reaberto (mais novo
         que ela) e a reabre, e nunca a mae aberta sem passo aberto, que ele concluiria de novo */
      for (const x of [...passos.map(p => acharItem(p)), acharItem(id) || it]) if (x) { x.feitoEm = null; Banco.item(x); }
      acertarMae(maeId);
    } }, fxOnde(bt)));
  }
  botoesMudaram();  // a linha muda de lugar (as feitas vao para o fim): o eco do toque nao vale
  desenhar();
  fxDepoisDeMexer();
}
/* A folha de cima acompanha o que mudou nas tarefas: a viva se refaz; a ficha (a da mae, com a lista dos passos e o
   Concluir dela) se refaz com o que ele escreveu; o Dividir refaz a lista. */
function fxDepoisDeMexer() {
  const f = folhaAtual;
  if (!f) return;
  if (f.viva) redesenharFolha("#nenhum");
  else if (f.E) { fxGuardar(f.E); redesenharFolha("#nenhum"); }
  else if (f.D) fxRedesenharPassos(f.id);
}
/* Estrela: poe em hoje ou tira. Um dia marcado que ainda nao chegou nunca se perde. */
function alternarHoje(id) {
  const it = acharItem(id);
  if (!it) return;
  if (!marcadaParaHoje(it)) { it.hoje = diaISO(); Banco.item(it); return; }
  const antes = { hoje: it.hoje, dia: it.dia, sapo: it.sapo, bloco: it.bloco }, perdeODia = it.dia && it.dia <= diaISO();
  Object.assign(it, { hoje: null, sapo: false }, perdeODia ? { dia: null } : {});
  if (it.bloco && it.bloco.dia === diaISO()) it.bloco = null;  // sem estrela, sem bloco de hoje
  Banco.item(it);
  if (perdeODia) brinde("Saiu de hoje, e o dia marcado foi tirado.", () => {
    const x = acharItem(id);
    if (x && !x.hoje && !x.dia) { Object.assign(x, antes); Banco.item(x); }
  });
}
function porEmHoje(it) { if (!marcadaParaHoje(it)) it.hoje = diaISO(); }
function alternarSapo(id) {
  const it = acharItem(id);
  if (!it) return;
  for (const o of PV.itens.values()) if (o.sapo && o.id !== it.id) { o.sapo = false; Banco.item(o); }
  it.sapo = !it.sapo;
  if (it.sapo) porEmHoje(it);
  Banco.item(it);
}

/* ---------- lixo e excluir da serie ---------- */
/* Para o lixo, com Desfazer. Os passos (passos.js):
   - a mae leva os passos abertos dela (lixoCom: <mae>); o Desfazer devolve todos, e Restaurar a mae os traz de volta;
   - o ultimo passo aberto, com os outros feitos: a mae se conclui agora, a vista (o brinde e a celebracao do concluir
     dela), aqui mesmo, antes que o acerto da pagina a conclua calado com a hora do passo de antes. O Desfazer tira o
     passo do lixo e reabre a mae;
   - sem passo nenhum depois dele, a mae volta a ser uma tarefa comum (sem filhos, nada a acertar). */
function fxMandarParaOLixo(id, bt) {
  const it = acharItem(id);
  if (!it) return;
  const antes = it.lista, mae = maeDe(it), ms = agora();
  const fechaAMae = !!mae && !mae.feitoEm && !it.feitoEm && ATIVAS.includes(mae.lista) &&
    passosAbertosDe(mae.id).every(p => p.id === it.id) && filhosDe(mae.id).some(f => f.id !== it.id);
  const eraDeHoje = fechaAMae && [it, mae].some(ehDeHoje);
  /* a mae concluida agora e gravada antes de o passo ir para o lixo: outro aparelho que leia o banco no meio do caminho
     nunca a ve aberta sem passo aberto (o acerto dele a concluiria antes, com a data do passo de antes) */
  const m = fechaAMae ? acharItem(mae.id) || mae : null;
  if (m) { m.feitoEm = ms; Banco.item(m); }
  it.lista = "lixo";
  Banco.item(it);
  const levados = passosParaOLixo(it);
  const voltar = () => { const x = acharItem(id) || it; x.lista = antes; Banco.item(x); devolverPassos(levados); };
  if (m) {
    return fxDepoisDeConcluir(m, Object.assign({ eraDeHoje, desfazer: () => {
      voltar();
      const y = acharItem(mae.id);
      if (y && y.feitoEm) { y.feitoEm = null; Banco.item(y); }
      acertarMae(mae.id);
    } }, fxOnde(bt)));
  }
  brinde(levados.length ? `Foi para o lixo, com ${plural(levados.length, "passo aberto", "passos abertos")}.` : "Foi para o lixo.", voltar);
}
/* O Lixo da ficha: na lixeira, apaga de vez; numa ocorrencia, pergunta o que excluir; o resto vai direto para o lixo. */
function fxLixo(id) {
  const it = acharItem(id);
  if (!it) return;
  if (it.lista === "lixo") { Banco.apagarItem(it.id); fxFecharFicha(id); desenhar(); return brinde("Apagado de vez."); }
  if (serieDoItem(it)) return fxAbrirExcluirSerie(id);
  fxFecharFicha(id);
  fxMandarParaOLixo(id);
  desenhar();
}
/* Por cima da ficha: Cancelar (ou fechar) volta para ela; uma escolha fecha as duas. */
function fxAbrirExcluirSerie(id) {
  botoesMudaram();  // a folha aparece onde estava o Lixo: o segundo toque do mesmo dedo nao escolhe nada
  const op = (v, titulo, sub) => `<button type="button" class="escolha" data-acao="serie-excluir" data-id="${esc(id)}" data-v="${v}">${ICO.lixo}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  abrirFolha({ XS: { id }, classe: "pequena", desenhar() {
    const it = acharItem(id), s = it && serieDoItem(it);
    return cabecalhoFolha("Excluir uma ação que se repete", "repetir") + `<p class="pergunta">${esc(it ? it.titulo : "")}${s ? ` <span class="etq">${esc(textoDaRegra(s.regra))}</span>` : ""}</p>
      <div class="escolhas">${op("esta", "Só esta", "As outras continuam.")}${op("proximas", "Esta e as próximas", "A repetição para antes desta; as anteriores continuam.")}${
        op("todas", "Todas", "A repetição acaba. As já concluídas ficam em Concluídos.")}</div>` +
      rodape('<button type="button" class="bt" data-acao="fechar-folha">Cancelar</button>');
  } });
}
/* Só esta: so ela vai para o lixo. Esta e as próximas: ela e as abertas depois dela (pelo dia planejado), e a serie
   acaba no dia anterior. Todas: as abertas vao para o lixo e a serie e apagada; as concluidas ficam. O Desfazer
   devolve todas as que sairam e a serie como estava. */
function fxExcluirDaSerie(id, modo) {
  if (toqueRepetido() || !["esta", "proximas", "todas"].includes(modo)) return;
  const it = acharItem(id);
  if (!it) return fecharFolha();
  const s = serieDoItem(it), sid = s && it.serie.id, chave = "serie." + sid, antes = s && copia(s), sairam = [];
  const avanco = "gerada." + sid, avancoAntes = sid && PV.cfg[avanco] !== undefined ? PV.cfg[avanco] : null;
  /* a ocorrencia que e mae leva os passos abertos dela (passosParaOLixo), e o Desfazer os devolve junto */
  const sair = o => { sairam.push([o, o.lista]); o.lista = "lixo"; Banco.item(o); sairam.push(...passosParaOLixo(o)); };
  if (!s || modo === "esta") sair(it);
  else if (modo === "proximas") {
    const ate = somarDias(it.serie.data, -1);
    sair(it);
    sairam.push(...lixoDepoisDe(sid, it.serie.data, it.id));
    Banco.cfg({ [chave]: Object.assign(copia(s), { ate: s.ate && s.ate < ate ? s.ate : ate }) });
  } else {
    for (const o of ocorrenciasAbertas(sid)) sair(o);
    Banco.cfg({ [chave]: null, [avanco]: null });  // a serie e o avanco da geracao dela
  }
  botoesMudaram();
  if (folhaAtual && folhaAtual.XS) fecharFolha();
  fxFecharFicha(id);
  desenhar();
  brinde("Foi para o lixo.", () => {
    for (const [o, lista] of sairam) { const x = acharItem(o.id) || o; x.lista = lista; if (x.lixoCom) x.lixoCom = null; Banco.item(x); }
    if (s && modo === "proximas") Banco.cfg({ [chave]: antes });
    if (s && modo === "todas") Banco.cfg({ [chave]: antes, [avanco]: avancoAntes });
  });
}

/* ---------- o ⋯ da ficha ---------- */
const fxPodeVirarPlano = it => !!it && !it.feitoEm && (ATIVAS.includes(it.lista) || it.lista === "passo") && it.lista !== "referencia" &&
  (typeof virarPlano === "function" || typeof abrirAssistente === "function");
/* O plano em voo que nasceu deste item (do 3.0): no lugar de Virar plano, o ⋯ o abre. O item pode estar guardado no
   plano (origem) ou ter ficado na lista dele (espera alguem, data no futuro, anotacao). Rascunho continua em Virar plano. */
const fxPlanoQueNasceuDe = id => [...PV.planos.values()].find(p => p.estado === "em_voo" && p.origem === id) || null;
function fxAbrirMais(id) {
  if (!acharItem(id)) return;
  botoesMudaram();
  abrirFolha({ menuDe: id, classe: "pequena", desenhar: () => fxDesenharMais(id) });
}
function fxDesenharMais(id) {
  const it = acharItem(id), cab = cabecalhoFolha("Mais opções", "maisficha");
  if (!it) return cab + vazio("Não está mais aqui", "Este item foi apagado em outro aparelho.");
  const L = it.lista, i = esc(id), op = (acao, ico, titulo, sub, perigo) =>
    `<button type="button" class="escolha${perigo ? " perigo" : ""}" data-acao="${acao}" data-id="${i}">${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  const ops = [], voo = fxPlanoQueNasceuDe(id);
  if ((L === "passo" && !it.feitoEm) || L === "referencia") ops.push(op("ficha-virar-tarefa", ICO.acoes, "Virar tarefa", L === "passo" ? "Entra nas suas listas, ligada ao plano" : "Vai para Próximas ações, na mesma pasta"));
  if (voo) ops.push(op("ficha-abrir-plano", ICO.planos, "Abrir o plano de voo", `Nasceu daqui: ${esc(String(voo.destino || "").slice(0, 40))}`));
  else if (fxPodeVirarPlano(it)) ops.push(op("virar-plano", ICO.planos, "Virar plano", "Tem vários passos: abre o assistente"));
  if (ATIVAS.includes(L) && L !== "referencia") ops.push(op("virar-anotacao", ICO.arquivo, "Virar anotação", "Material de consulta, sem data"));
  if (typeof procVirar === "function" && L !== "referencia" && L !== "lixo") ops.push(op("virar-processo", ICO.processo, "Virar processo", "Juntar a um caso que você acompanha"));
  if (L === "lixo" || L === "feito") ops.push(op("restaurar", ICO.voltar, "Restaurar", "Volta para Próximas ações"));
  ops.push(op("lixo-ficha", ICO.lixo, L === "lixo" ? "Apagar de vez" : "Lixo", L === "lixo" ? "Não dá para desfazer" : "Dá para desfazer no aviso", true));
  return cab + `<p class="pergunta">${esc(it.titulo)}</p><div class="escolhas">${ops.join("")}</div>`;
}
/* As escolhas do ⋯ fecham o menu antes: a ficha volta para cima, com o que ele escreveu. */
function fxSairDoMenu(id) { if (folhaAtual && folhaAtual.menuDe === id) fecharFolha(); }

registrarAcoes({
  concluir: tocouEmConcluir,
  hoje(d) {
    alternarHoje(d.id);
    desenhar();
    if (folhaAtual && folhaAtual.viva) redesenharFolha("#nenhum");
  },
  editar(d) { if (d && d.id) abrirEdicao(d.id); },
  "salvar-item"(d) { if (!toqueRepetido()) salvarItem(d.id); },
  "ficha-mais"(d) { if (!toqueRepetido()) fxAbrirMais(d.id); },  // abrir a folha por cima guarda o que esta escrito
  /* Quando */
  "ficha-hoje"() { fxMexer(E => fxMudouHoje(E, !E.hoje)); },
  "ficha-bloco-dia"(d) { fxMexer(E => fxEscolherDiaDoBloco(E, d.v)); },
  /* Escolher um bloco de hoje poe a estrela; um bloco de outro dia tira a estrela e o dia dele ja esta em Fazer no dia (a
     fileira de dia o pos, fxEscolherDiaDoBloco). Qualquer hora so tira o bloco: o dia que a fileira mostra continua. */
  "ficha-bloco"(d) {
    fxMexer(E => {
      E.bloco = d.v || ""; E.blocoEm = E.bloco ? E.blocoDia : "";
      const futuro = !!E.bloco && E.blocoEm > diaISO();
      if (!futuro) fxDesfazerDiaDoBloco(E);
      if (E.bloco) { E.hoje = !futuro; if (futuro && E.dia !== E.blocoEm) fxPoeDia(E, E.blocoEm, E.blocoEm); }
    });
  },
  /* Nao, Todo dia, Toda semana ou Todo mes: a semana comeca no dia da semana da ancora, o mes no dia dela */
  "ficha-repetir"(d) {
    fxMexer((E, f) => {
      if (!E.rep) return false;
      const ancora = () => fxAncora(E, acharItem(f.id) || {});
      E.rep.tipo = ["dia", "semana", "mes"].includes(d.v) ? d.v : "";
      if (E.rep.tipo === "semana" && !E.rep.dias.length) E.rep.dias = [diaDaSemana(ancora())];
      if (E.rep.tipo === "mes" && !E.rep.diaDoMes) E.rep.diaDoMes = Number(ancora().slice(8, 10));
      botoesMudaram();
    });
  },
  "ficha-repetir-dia"(d) {
    const n = Number(d.v);
    if (!(n >= 0 && n <= 6)) return;
    fxMexer(E => {
      if (!E.rep) return false;
      E.rep.dias = E.rep.dias.includes(n) ? E.rep.dias.filter(x => x !== n) : E.rep.dias.concat(n).sort((a, b) => a - b);
    });
  },
  /* a resposta a pergunta da serie; a lista que quem salvou pediu (Virar anotacao, por exemplo) continua valendo */
  "serie-salvar"(d) {
    if (toqueRepetido()) return;
    const f = fxFichaDe(d.id), antes = (f && f.E.forcar) || {};
    if (f) f.E.perguntaSerie = false;
    salvarItem(d.id, Object.assign({}, antes.lista ? { lista: antes.lista } : {}, { serie: d.v === "proximas" ? "proximas" : "esta" }));
  },
  "serie-excluir"(d) { fxExcluirDaSerie(d.id, d.v); },
  /* Onde e quanto */
  "ficha-ctx"(d) { if (d.v) fxMexer(E => { if (!E.ctxs) return false; E.ctxs = alternarLugar(E.ctxs, d.v); }); },
  "ficha-milhas"(d) { fxMexer(E => { E.milhas = E.milhas === Number(d.v) ? null : fxMilhas(d.v); }); },
  "ficha-rota"(d) { fxMexer(E => { const v = rotaPorId(d.v) ? d.v : ""; if (E.rota !== v) { E.rota = v; E.sub = ""; } E.novaSub = false; }); },
  "ficha-sub"(d) {
    if (d.v === "__nova") return fxMexer(E => { E.novaSub = true; }, "#e-sub-nome");
    fxMexer(E => { E.sub = d.v || ""; E.novaSub = false; });
  },
  "ficha-sub-nova"() {
    if (toqueRepetido()) return;
    fxMexer(E => {
      const rota = rotaPorId(E.rota), nome = String(E.subNome || "").trim();
      if (!rota) return false;
      if (!nome) { brinde("Escreva o nome da subcategoria."); return false; }
      const subs = rota.subs.slice(), ja = subs.find(s => semAcento(s.nome) === semAcento(nome)), id = ja ? ja.id : novoId();
      if (!ja) { subs.push({ id, nome }); Banco.cfg({ ["rota." + rota.id]: { nome: rota.nome, peso: rota.peso, ordem: rota.ordem, subs } }); }
      Object.assign(E, { sub: id, novaSub: false, subNome: "" });
      botoesMudaram();
    });
  },
  "ficha-sapo"() { fxMexer(E => { E.sapo = !E.sapo; }); },
  /* Passos: cada passo e uma tarefa (a caixa conclui pelo concluir, o titulo abre a ficha dele) */
  "passos-ordem"(d) {
    const f = fxAberta();
    if (!f || f.id !== d.id) return;
    f.E.ordenando = !f.E.ordenando;
    botoesMudaram();
    fxRedesenharPassos(d.id);
  },
  /* as setas do Mudar ordem: o passo troca de lugar com o vizinho e a ordem dos passos da mae e gravada */
  "passo-mover"(d) {
    if (toqueRepetido()) return;
    const p = acharItem(d.id), maeId = p && p.pai;
    if (!maeId) return;
    const k = filhosDe(maeId).findIndex(f => f.id === d.id);
    fxGravarOrdem(maeId, ordemNovaDosPassos(maeId, d.id, k + (Number(d.dir) || 0)));
  },
  /* Passo de: salva o que ele mudou na ficha do passo e abre a da mae (a de baixo, se ela ja estava aberta) */
  async "ficha-abrir-mae"(d) {
    const p = acharItem(d.id), mae = p && maeDe(p);
    if (!mae || toqueRepetido()) return;
    if (await salvarItem(d.id)) abrirEdicao(mae.id);
  },
  /* Fotos e anexos */
  "ficha-anexar"(d) { const id = d.id; if (Cap.fotos) escolherArquivos(a => fxAnexar(id, a)); },
  "ficha-tirar"(d) {
    if (toqueRepetido()) return;  // o segundo toque tiraria o anexo que andou para o lugar
    fxMexer(E => {
      const k = Number(d.k);
      if (k < E.fotos.length) E.fotos.splice(k, 1); else E.anexos.splice(k - E.fotos.length, 1);
    });
    botoesMudaram();
  },
  /* Historico: busca as linhas do item; a resposta so desenha se a ficha ainda e a mesma */
  async "ficha-hist"(d) {
    const f = fxFichaDe(d.id), H = f && f.E.hist;
    if (!H || H.estado === "carregando") return;
    Object.assign(H, { estado: "carregando", linhas: [] });
    fxMostrarHistorico(f);
    let linhas = null;
    try { linhas = typeof Banco.historico === "function" ? await Banco.historico({ tabela: "itens", alvo: d.id, limite: 50 }) : null; } catch (e) { linhas = null; }
    if (f.E.hist !== H) return;
    H.linhas = Array.isArray(linhas) ? linhas : [];
    H.estado = Array.isArray(linhas) ? "ok" : "sem";
    fxMostrarHistorico(f);
  },
  /* o ⋯ */
  async "virar-anotacao"(d) {
    fxSairDoMenu(d.id);
    if (await salvarItem(d.id, { lista: "referencia" })) { desenhar(); brinde("Virou anotação."); }
  },
  async "virar-plano"(d) {
    fxSairDoMenu(d.id);
    const it = acharItem(d.id);
    if (!fxPodeVirarPlano(it) || !(await salvarItem(d.id))) return;
    if (typeof virarPlano === "function") virarPlano(d.id);
    else abrirAssistente({ destino: it.titulo, deItem: d.id });
  },
  async "virar-processo"(d) {
    fxSairDoMenu(d.id);
    if (typeof procVirar === "function" && (await salvarItem(d.id))) procVirar(d.id);
  },
  /* o ⋯ do item de onde um plano em voo nasceu: salva o que ele mudou na ficha e abre a tela do plano */
  async "ficha-abrir-plano"(d) {
    fxSairDoMenu(d.id);
    const p = fxPlanoQueNasceuDe(d.id);
    if (!p || typeof abrirPlano !== "function") return;
    if (await salvarItem(d.id)) abrirPlano(p.id);
  },
  /* Ligacoes: salva o que ele mudou na ficha e abre a tela do processo (telas-processos.js) */
  async "ficha-abrir-processo"(d) {
    const it = acharItem(d.id), processo = it && it.processo;
    if (!processo || toqueRepetido() || typeof abrirProcesso !== "function") return;
    if (await salvarItem(d.id)) abrirProcesso(processo);
  },
  /* o passo abre a folha Virar tarefa; a anotacao vai para Proximas acoes (anotacoes.js) */
  async "ficha-virar-tarefa"(d) {
    fxSairDoMenu(d.id);
    const it = acharItem(d.id);
    if (!it) return;
    if (it.lista === "referencia") return ACOES_ANOTACOES["anot-virar-tarefa"](d);
    if (!(await salvarItem(d.id))) return;
    const x = acharItem(d.id);
    if (x && x.lista === "passo" && typeof abrirVirarTarefa === "function") abrirVirarTarefa(d.id);
  },
  "lixo-ficha"(d) { if (toqueRepetido()) return; fxSairDoMenu(d.id); fxLixo(d.id); },
  /* do ⋯ da ficha e da linha de Concluidos e Lixo (telas-memoria.js): a linha some, e o eco do toque cairia na de baixo.
     Mae concluida <=> todos os passos concluidos (passos.js): a mae que volta traz os passos que foram com ela para o lixo
     e os do arquivo, e reabre o ultimo concluido se nenhum ficou aberto (restaurarPassosDaMae); o passo que volta traz a
     mae concluida ou arquivada de volta, aberta (restaurarMaeDoPasso). */
  restaurar(d) {
    const it = acharItem(d.id);
    if (!it || toqueRepetido()) return;
    botoesMudaram();
    fxSairDoMenu(d.id);
    fxFecharFicha(d.id);
    Object.assign(it, { lista: "proximas", feitoEm: null }, it.lixoCom ? { lixoCom: null } : {});
    Banco.item(it);
    PV.arquivo = PV.arquivo.filter(i => i.id !== it.id);
    const doLixo = restaurarPassosDaMae(it.id);
    restaurarMaeDoPasso(it);
    desenhar();
    brinde(doLixo ? `Voltou para as próximas ações, com ${plural(doLixo, "passo", "passos")}.` : "Voltou para as próximas ações.");
  },
});
registrarForms({
  /* Enter no campo do proximo passo (ficha e Dividir): cria o passo e o campo continua pronto */
  "passo-novo"() { fxAdicionarPasso(folhaAtual && folhaAtual.id); return "folha"; },
  "ficha-sub-nova"() { ACOES["ficha-sub-nova"]({}); return "folha"; },
});

/* Mexeu no dia, no lembrete ou no Outro dia do bloco: a folha acompanha (a estrela, o bloco, o tipo de aviso), sem
   refazer o campo em que ele digita (fxRefazerQuando). */
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("change", ev => {
    const el = ev.target, f = fxAberta();
    if (!f || !el || !/^e-(dia|quando|bloco-dia)$/.test(el.id || "")) return;
    fxGuardar(f.E);
    fxRefazerQuando(f, el.id);
  });
  /* o campo do dia perdeu o foco: a proxima mudanca nele comeca de onde as coisas estao agora */
  document.addEventListener("focusout", ev => { const el = ev.target, f = fxAberta(); if (f && el && /^e-(bloco-)?dia$/.test(el.id || "")) f.E.antesDoDia = null; });
}

"use strict";
/* folhas-tarefa.js: as folhas pequenas de agir sobre uma tarefa, a mesma logica do agora.js do 3.0 na cabine nova.
   - Agora: Em 2 min (timer curto), Definir tempo (de 1 a 600 min) e Dividir (os passos, com Fazer este). O passo de uma
     tarefa (passos.js) e uma tarefa: tem a Agora dele, sem Dividir (a vez dele e a da mae).
   - Dividir: a lista de passos; digitar + Enter cria o proximo e o campo continua pronto (blocoPassos, ficha.js). Fazer
     este abre a Agora do passo.
   - O timer de foco carrega a tarefa em cfg.timer; quando acaba, Tempo! pergunta se terminou. Com outra folha aberta,
     ele espera ela fechar (tempoPendente, que o nucleo abre em fecharFolha). Um timer do 4.2 ainda pode levar `sub` (um
     passo antigo): vale o passo convertido, ou a tarefa (idDoPassoAntigo).
   - Quando: Amanha, Proximo bloco (so com um bloco depois do da tarefa; no ultimo, Amanha cedo), Escolher dia e hora.
   - Fim de bloco: as tarefas que ficaram abertas no bloco, uma a uma (a linha tambem serve a faixa da aba Hoje).
   - Menu rapido (deslizar para a esquerda, ou segurar no PC): Hoje · Amanha · Agendar · Adiar · Lixo.
   - Virar tarefa: o passo do plano entra nas listas, sem data, para hoje, ou com dia (e hora).
   Toda gravacao parte do item vivo (acharItem): a folha pode estar aberta ha um tempo. */

const FT_PILULAS = [5, 15, 25, 45, 60];

registrarAjuda({
  menurapido: ["Menu rápido", "Para resolver a tarefa sem abrir a ficha. Hoje põe a estrela. Amanhã marca o dia de amanhã (ou leva a hora do lembrete para amanhã). Agendar escolhe o dia, e a hora se quiser que toque. Adiar abre Quando. Lixo manda para o lixo, com Desfazer."],
  dividir: ["Dividir", "Quebre a tarefa em passos pequenos: escreva um, aperte Enter e já escreva o próximo. Cada passo vira uma tarefa e vale na hora. Fazer este abre o Agora daquele passo; concluir o último conclui a tarefa."],
});

/* ---------- Agora ---------- */
const ftAgoraAberta = () => (folhaAtual && folhaAtual.A ? folhaAtual : null);
function abrirAgora(id) {
  const it = acharItem(id);
  if (!it) return;
  const A = { vista: "menu", min: it.minutos ? String(it.minutos) : "" };
  botoesMudaram();
  abrirFolha({ id, A, desenhar: () => ftDesenharAgora(id, A), guardar() { if (temCampo("#a-min")) A.min = valor("#a-min"); } });
}
function ftDesenharAgora(id, A) {
  const it = acharItem(id), cab = cabecalhoFolha("Agora", "agora");
  if (!it) return cab + vazio("Não está mais aqui", "Esta tarefa foi apagada em outro aparelho.");
  const i = esc(id), op = (acao, ico, titulo, sub) => `<button type="button" class="escolha" data-acao="${acao}" data-id="${i}">${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  const mae = maeDe(it), topo = (mae ? `<p class="sub de-mae">↳ ${esc(mae.titulo)}</p>` : "") + `<p class="pergunta">${esc(it.titulo)}</p>`;
  if (A.vista === "menu") return cab + topo + `<div class="escolhas">${op("agora-2", ICO.raio, "Em 2 min", "O que leva isso, faça na hora")}${
    op("agora-definir", ICO.relogio, "Definir tempo", "Escolha os minutos de foco")}${mae ? "" : op("agora-dividir", ICO.acoes, "Dividir", "Quebre em passos e escolha um")}</div>`;
  const pil = m => `<button type="button" class="pilula" data-acao="agora-min" data-v="${m}" aria-pressed="${Number(A.min) === m}">${m}</button>`;
  return cab + topo + `
    <div class="trilho" role="group" aria-label="Minutos">${FT_PILULAS.map(pil).join("")}${ajuda("timer")}</div>
    <form class="col" data-form="agora-tempo" autocomplete="off">${campo("Minutos (1 a 600)", `<input type="number" id="a-min" min="1" max="600" inputmode="numeric" value="${esc(A.min)}">`)}
    <div class="rodape entre"><button type="button" class="bt leve" data-acao="agora-voltar">${ICO.voltar}Voltar</button><button type="submit" class="bt forte">Começar</button></div></form>`;
}
/* Liga o timer com o tempo do campo; o titulo e "mae › passo" quando e o passo de uma tarefa. Fecha a Agora. */
function ftComecar() {
  const f = ftAgoraAberta();
  if (!f || toqueRepetido()) return;
  f.guardar();
  const texto = String(f.A.min || "").trim(), min = Number(texto);
  if (!/^\d+$/.test(texto) || min < 1 || min > 600) return brinde("Digite entre 1 e 600 minutos.");
  const it = acharItem(f.id);
  if (!it) return fecharFolha();
  iniciarTimer(min, tituloComMae(it), it.id);
  fecharFolha();
  brinde(`Timer de ${min} min ligado.`);
}

/* ---------- Dividir ---------- */
function abrirDividir(id, { fazer = false } = {}) {
  if (!acharItem(id)) return;
  const D = { fazer: !!fazer, rascunho: "" };
  botoesMudaram();
  abrirFolha({ id, D, opcoesDosPassos: () => ({ fazer: D.fazer }), guardar() { if (temCampo("#e-sub-novo")) D.rascunho = valor("#e-sub-novo"); },
    desenhar() {
      const it = acharItem(id), cab = cabecalhoFolha("Dividir", "dividir");
      if (!it) return cab + vazio("Não está mais aqui", "Esta tarefa foi apagada em outro aparelho.");
      return cab + `<p class="pergunta">${esc(it.titulo)}</p>` + blocoPassos(it, { fazer: D.fazer, rascunho: D.rascunho }) +
        rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>');
    } });
}

/* ---------- o timer de foco ---------- */
let tempoPendente = null;  // o Tempo! que espera a folha de cima fechar
let ftSomCtx = null, ftRelogio = 0;
function iniciarTimer(min, titulo, item, sub) {
  tempoPendente = null;  // um Terminou? antigo que esperava uma folha nao aparece por cima do timer novo
  try {
    const Ctx = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (Ctx) { ftSomCtx = ftSomCtx || new Ctx(); if (ftSomCtx.state === "suspended") ftSomCtx.resume(); }  // ligado no toque: o apito do fim pode tocar
  } catch (e) { ftSomCtx = null; }
  Banco.cfg({ timer: { fim: agora() + min * 60000, minutos: min, titulo: titulo || "", item: item || null, sub: sub || null } });
  atualizarCronometro();
}
function pararTimer() { if (PV.cfg.timer) Banco.cfg({ timer: null }); }
function ftApitar() {
  if (!ftSomCtx) return;
  try {
    [0, 0.35, 0.7].forEach(t => {
      const o = ftSomCtx.createOscillator(), g = ftSomCtx.createGain(), ini = ftSomCtx.currentTime + t;
      o.frequency.value = 880; o.connect(g); g.connect(ftSomCtx.destination);
      g.gain.setValueAtTime(0.0001, ini); g.gain.exponentialRampToValueAtTime(0.25, ini + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, ini + 0.28);
      o.start(ini); o.stop(ini + 0.3);
    });
  } catch (e) { /* sem som */ }
}
/* O relogio: escreve o tempo que falta e, no zero, pergunta se terminou. Enquanto houver timer, se chama de novo
   a cada meio segundo (o desenho da pagina tambem o chama). */
function atualizarCronometro() {
  const t = PV.cfg && PV.cfg.timer;
  if (!t || !t.fim) return;
  const resta = Math.max(0, t.fim - agora()), txt = `${Math.floor(resta / 60000)}:${dois(Math.floor(resta / 1000) % 60)}`;
  const el = document.getElementById("cronometro-t");
  if (el) el.textContent = txt;
  if (resta > 0) {
    if (!ftRelogio) ftRelogio = setTimeout(() => { ftRelogio = 0; atualizarCronometro(); }, 500);
    return;
  }
  ftApitar();
  vibrar([200, 100, 200]);
  const titulo = t.titulo;
  pararTimer();
  if (typeof avisarNoSistema === "function") avisarNoSistema(titulo ? "Tempo! " + titulo : "Tempo do timer acabou.");
  const it = t.item && acharItem(t.item), aberta = !!it && !it.feitoEm && ATIVAS.includes(it.lista);
  if (aberta && !folhaAtual) return abrirTempo(t);  // o timer carregava uma tarefa: pergunta se terminou
  if (aberta) tempoPendente = t;  // ele esta numa folha: nao a derrubo, o Tempo! abre quando ela fechar
  brinde(titulo ? `Tempo! “${String(titulo).slice(0, 40)}”` : "Tempo!");
  desenhar();
}
/* O Tempo! que esperou: so abre se a tarefa ainda estiver aberta e nada mais estiver na frente. */
function abrirTempoPendente() {
  const t = tempoPendente;
  if (!t || folhaAtual) return;
  tempoPendente = null;
  const it = acharItem(t.item);
  if (it && !it.feitoEm && ATIVAS.includes(it.lista)) abrirTempo(t);
}
/* A faixa do timer (a aba Hoje a mostra): o titulo, o tempo que falta e Parar. O passo tem a ficha dele (detalhes, links
   e fotos), aberta pela lista como qualquer tarefa. */
function blocoTimer() {
  const t = PV.cfg && PV.cfg.timer;
  if (!t || !t.fim) return "";
  return `<div class="cartao cronometro" id="cronometro"><div class="cron-txt"><span class="rotulo">Foco${t.titulo ? " · " + esc(String(t.titulo).slice(0, 40)) : ""}</span>
    <span class="t mono" id="cronometro-t">--:--</span></div><div class="av-botoes">
    <button type="button" class="bt" data-acao="timer-parar">Parar</button>${ajuda("timer")}</div></div>`;
}

/* ---------- Tempo! ---------- */
const ftTempoAberto = () => (folhaAtual && folhaAtual.T0 ? folhaAtual : null);
/* t: o cfg.timer que acabou ({ item, sub, titulo }). O sub de um timer do 4.2 aponta um passo antigo: vale o passo
   convertido, ou a tarefa. */
function abrirTempo(t) {
  const item = t.sub ? idDoPassoAntigo(t.item, t.sub) : t.item, it = acharItem(item), titulo = String(t.titulo || (it && it.titulo) || "a tarefa");
  botoesMudaram();
  abrirFolha({ T0: { item, titulo }, classe: "pequena", desenhar() {
    return cabecalhoFolha("Tempo!", "tempo") + `<p class="pergunta">Terminou ${esc(titulo)}?</p>` +
      rodape('<button type="button" class="bt leve" data-acao="tempo-ainda-nao">Ainda não</button><button type="button" class="bt" data-acao="tempo-mais">Mais 5 min</button><button type="button" class="bt forte" data-acao="tempo-feito">Feito</button>');
  } });
}

/* ---------- Quando: adiar para um dia e hora de verdade ---------- */
const ftQuandoAberto = () => (folhaAtual && folhaAtual.Q ? folhaAtual : null);
function abrirQuando(id) {
  if (!acharItem(id)) return;
  botoesMudaram();
  abrirFolha({ id, Q: true, classe: "pequena", desenhar() {
    const it = acharItem(id), cab = cabecalhoFolha("Quando", "quando");
    if (!it) return cab + vazio("Não está mais aqui", "Esta tarefa foi apagada em outro aparelho.");
    const noBloco = !!blocoDoItem(it, diaDeAgora(agora())), rotulo = blocoDepoisDoItem(it, agora()) ? "Próximo bloco" : "Amanhã cedo";
    return cab + `<p class="pergunta">${esc(it.titulo)}</p><div class="av-botoes"><button type="button" class="bt forte" data-acao="quando-amanha">${ICO.amanha}Amanhã</button>${
      noBloco ? `<button type="button" class="bt" data-acao="quando-proximo">${rotulo}</button>` : ""}</div>
      <form class="col" data-form="quando-escolher" autocomplete="off">${campo("Escolher dia e hora", '<input type="datetime-local" id="q-quando" value="">')}
      <div class="rodape"><button type="submit" class="bt">Adiar</button></div></form>`;
  } });
}
/* Grava `campos` numa copia fresca do item vivo. Com lembrete antes, cala o aparelho (a hora antiga) e conta como adiada. */
function ftGravarMudanca(id, campos) {
  const vivo = acharItem(id);
  if (!vivo) return false;
  const antes = vivo.quando;
  if (antes && typeof pararNoAparelho === "function") pararNoAparelho(chaveDoLembrete({ id: vivo.id, quando: antes }));
  Banco.item(Object.assign(copia(vivo), campos), { porAdiar: !!antes });
  return true;
}
/* para onde foi, no "Adiada para …" */
function ftNomeDoDestino(c) {
  if (c.quando) return quandoCurto(c.quando);
  if (c.bloco) {
    const b = (blocosDoDia(c.bloco.dia) || []).find(x => x.id === c.bloco.id);
    return (b ? b.nome : "outro bloco") + (c.bloco.dia === diaDeAgora(agora()) ? "" : " " + nomeDoDia(c.bloco.dia));
  }
  return c.dia ? nomeDoDia(c.dia) : "qualquer hora";
}
function ftAdiarDaFolha(campos) {
  const f = ftQuandoAberto();
  if (!f || toqueRepetido()) return;
  if (!ftGravarMudanca(f.id, campos)) return fecharFolha();
  fecharFolha();
  desenhar();
  brinde(`Adiada para ${ftNomeDoDestino(campos)}.`);
}
/* Dia e hora marcados a mao (fim de bloco, Quando): solta o bloco, a estrela vai para o dia novo e toca insistente
   (tarefa sem tipo de aviso ganha "lembrete"; sem isso, avisaria uma vez so). */
function ftComHora(it, quando) {
  const c = estrelaNoDia(it, it.quando ? { quando } : { quando, bloco: null });
  if (it.alarme === undefined || it.alarme === null) c.alarme = "lembrete";
  return c;
}

/* ---------- Fim de bloco ---------- */
/* Qual tarefa do fim de bloco esta com Dia e hora aberto (uma so, na faixa da Hoje ou na folha) e o que ja foi digitado
   nela: a tela se redesenha a cada mudanca de dados, ate as que chegam de outro aparelho. */
let linhaFimAberta = null, ftLinhaFimValores = {};
function abrirLinhaFim(id) { linhaFimAberta = id; ftLinhaFimValores = {}; }
function guardarLinhaFim(el) {
  const form = el && el.closest ? el.closest('form[data-form="fim-marcar"]') : null;
  if (form && el.name && form.dataset.id === linhaFimAberta) ftLinhaFimValores[el.name] = String(el.value || "");
}
/* Uma tarefa que ficou aberta no fim do bloco: o nome abre a ficha; Proximo bloco (ou Amanha cedo), Dia e hora
   (marcado ali mesmo) e Qualquer hora. */
function linhaFimDeBloco(i, prox, agoraMs) {
  const id = esc(i.id), aberta = linhaFimAberta === i.id;
  /* a mesma linha pode estar na faixa da Hoje e na folha: o rotulo envolve o campo, sem id repetido */
  const form = aberta ? `<form class="fim-dh" data-form="fim-marcar" data-id="${id}" autocomplete="off"><div class="linha2">
      <label class="campo"><span class="rotulo">Dia</span><input type="date" name="dia" value="${esc(ftLinhaFimValores.dia || diaDeAgora(agoraMs))}"></label>
      <label class="campo"><span class="rotulo">Hora</span><input type="time" name="hora" value="${esc(ftLinhaFimValores.hora || "")}"></label></div>
      <div class="rodape"><button type="submit" class="bt forte">Marcar</button></div></form>` : "";
  return `<div class="cartao fim-linha"><button type="button" class="fim-titulo" data-acao="editar" data-id="${id}">${esc(i.titulo) || '<span class="apagado">(sem título)</span>'}</button>
    <div class="av-botoes"><button type="button" class="bt${aberta ? "" : " forte"}" data-acao="fim-mover" data-id="${id}" data-para="proximo">${prox ? "Próximo bloco" : "Amanhã cedo"}</button>
    <button type="button" class="bt${aberta ? " forte" : ""}" data-acao="fim-dh" data-id="${id}" aria-expanded="${aberta}">Dia e hora</button>
    <button type="button" class="bt" data-acao="fim-mover" data-id="${id}" data-para="qualquer">Qualquer hora</button></div>${form}</div>`;
}
const ftFimAberto = () => (folhaAtual && folhaAtual.F ? folhaAtual : null);
function ftAbertasDoBloco(dia, blocoId) {
  const b = (blocosDoDia(dia) || []).find(x => x.id === blocoId);
  return b ? { bloco: b, itens: ordenarPorPontos(abertosNoBloco(dia, b), agora()) } : { bloco: null, itens: [] };
}
function abrirFimDeBloco(dia, blocoId) {
  if (!ftAbertasDoBloco(dia, blocoId).itens.length) return brinde("Pista livre.");
  botoesMudaram();
  abrirLinhaFim(null);
  abrirFolha({ F: { dia, blocoId }, viva: true, aoFechar: () => abrirLinhaFim(null), desenhar() {
    const { bloco, itens } = ftAbertasDoBloco(dia, blocoId), cab = cabecalhoFolha("Fim de bloco", "fimdebloco");
    if (!bloco) return cab + vazio("Pista livre", "Esse bloco não existe mais na grade.");
    const prox = proximoBloco(agora());
    return cab + `<p class="sub">${esc(bloco.nome)} · ${esc(bloco.inicio)}–${esc(bloco.fim)}</p>` +
      (itens.length ? `<div class="fichas">${itens.map(i => linhaFimDeBloco(i, prox, agora())).join("")}</div>` : vazio("Pista livre", "Nenhuma tarefa ficou aberta neste bloco."));
  } });
}
/* Uma tarefa do fim de bloco foi tratada: na folha, segue para a proxima (ou fecha com "Pista livre."); na faixa da
   Hoje, redesenha a tela. */
function ftDepoisDoFim(texto) {
  abrirLinhaFim(null);
  const f = ftFimAberto();
  botoesMudaram();
  desenhar();
  if (f && ftAbertasDoBloco(f.F.dia, f.F.blocoId).itens.length) { redesenharFolha("#nenhum"); return brinde(texto); }
  if (f) { fecharFolha(); return brinde("Pista livre."); }
  brinde(texto);
}
const ftRedesenharFim = () => { botoesMudaram(); if (ftFimAberto()) redesenharFolha("#nenhum"); else desenhar(); };
/* O bloco do botao (faixa da Hoje); sem dia e id, o que esta pendente agora. */
function ftBlocoDoBotao(d) {
  if (d && d.dia && d.id) return { dia: d.dia, id: d.id };
  const p = fimDeBlocoPendente(agora());
  return p ? { dia: diaDeAgora(agora()), id: p.bloco.id } : null;
}

/* ---------- Menu rapido ---------- */
const ftMenuAberto = id => (folhaAtual && folhaAtual.R && folhaAtual.id === id ? folhaAtual : null);
function abrirMenuRapido(id) {
  if (!acharItem(id)) return;
  botoesMudaram();
  const R = { vista: "menu", dia: "", hora: "" };
  abrirFolha({ id, R, classe: "pequena", guardar() { if (temCampo("#r-dia")) { R.dia = valor("#r-dia"); R.hora = valor("#r-hora"); } }, desenhar() {
    const it = acharItem(id), cab = cabecalhoFolha("Menu rápido", "menurapido");
    if (!it) return cab + vazio("Não está mais aqui", "Esta tarefa foi apagada em outro aparelho.");
    const i = esc(id), titulo = `<p class="pergunta">${esc(it.titulo)}</p>`;
    if (R.vista === "agendar") return cab + titulo + `<form class="col" data-form="rapido-data" autocomplete="off"><div class="linha2">
      ${campo("Dia", `<input type="date" id="r-dia" data-foco min="${diaISO()}" value="${esc(R.dia)}">`, "dia")}${campo("Hora (opcional)", `<input type="time" id="r-hora" value="${esc(R.hora)}">`, "lembrete")}</div>
      <p class="sub">Só o dia: a tarefa entra no Hoje quando o dia chegar. Com a hora: vira lembrete e toca.</p>
      <div class="rodape entre"><button type="button" class="bt leve" data-acao="rapido-voltar">${ICO.voltar}Voltar</button><button type="submit" class="bt forte">Agendar</button></div></form>`;
    const op = (v, ico, nome, sub, perigo) => `<button type="button" class="escolha${perigo ? " perigo" : ""}" data-acao="rapido-${v}" data-id="${i}">${ico}<span><b>${nome}</b><small>${sub}</small></span></button>`;
    return cab + titulo + `<div class="escolhas">${op("hoje", ICO.estrela, "Hoje", "Põe a estrela")}${op("amanha", ICO.amanha, "Amanhã", "Marca o dia de amanhã")}${
      op("agendar", ICO.agenda, "Agendar", "Escolher o dia, e a hora se quiser")}${op("adiar", ICO.relogio, "Adiar", "Abre Quando")}${op("lixo", ICO.lixo, "Lixo", "Dá para desfazer", true)}</div>`;
  } });
}
/* Grava os campos no item vivo, fecha o menu e avisa, com um Desfazer que devolve so esses campos. */
function ftDoMenu(id, campos, texto) {
  const vivo = acharItem(id);
  if (!vivo) { fecharFolha(); return; }
  const antes = {};
  for (const k of Object.keys(campos)) antes[k] = vivo[k] === undefined ? null : copia(vivo[k]);
  ftGravarMudanca(id, campos);
  if (ftMenuAberto(id)) fecharFolha();
  desenhar();
  brinde(texto, () => { const x = acharItem(id); if (x) { Banco.item(Object.assign(x, antes)); } });
}

/* ---------- Virar tarefa ---------- */
function abrirVirarTarefa(id) {
  const it = acharItem(id);
  if (!it || it.lista !== "passo" || it.feitoEm) { brinde(PASSO_MUDOU); return desenhar(); }
  botoesMudaram();
  const VT = { id, dia: "", hora: "", alarme: "lembrete" };
  const escolha = (modo, ico, titulo, sub) => `<button type="button" class="escolha" data-acao="vt" data-modo="${modo}">${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  /* o "So nesta tarefa…" do campo nao e um tipo: a sequencia (um objeto) vem do editor, por cima desta folha */
  const lerAlarme = () => { const a = valor("#vt-alarme"); if (a !== FX_SO_NESTA) VT.alarme = a; };
  abrirFolha({ VT, guardar() { if (temCampo("#vt-dia")) { VT.dia = valor("#vt-dia"); VT.hora = valor("#vt-hora"); if (temCampo("#vt-alarme")) lerAlarme(); } },
    desenhar() {
      return cabecalhoFolha("Virar tarefa", "virartarefa") + `<p class="pergunta">${esc((acharItem(id) || it).titulo)}</p>
        <div class="escolhas">${escolha("sem", ICO.acoes, "Sem data", "Vai para Próximas ações")}${escolha("hoje", ICO.hoje, "Para hoje", "Entra em Hoje, sem tocar")}</div>
        <form class="col" data-form="vt-data" autocomplete="off"><div class="linha2">${campo("Dia", `<input type="date" id="vt-dia" min="${diaISO()}" value="${esc(VT.dia)}">`)}
          ${campo("Hora (opcional)", `<input type="time" id="vt-hora" value="${esc(VT.hora)}">`)}</div>
          ${campoTipoDeAviso({ alarme: VT.alarme }, "vt", !VT.hora)}
          <p class="sub">Só o dia: entra em Hoje nessa data, sem tocar. Com hora, toca com o tipo de aviso escolhido.</p>
          <div class="rodape"><button class="bt forte" type="submit">Virar tarefa com data</button></div></form>`;
    } });
}
function ftFazerVirarTarefa(id, escolha) {
  const it = acharItem(id), erro = virarTarefa(it, escolha);
  if (erro) { brinde(erro); return false; }
  Banco.item(it);
  brinde(it.quando ? `Virou lembrete: toca ${quandoCurto(it.quando)}.` : it.dia ? `Virou tarefa para ${dataCurta(it.dia)}. Não toca.`
    : it.hoje ? "Virou tarefa e entrou em Hoje." : "Virou tarefa, sem data.", () => {
    const x = acharItem(id);
    if (!x || x.lista !== "proximas" || x.feitoEm) return brinde("Esta tarefa já mudou. Nada foi desfeito.");
    voltarAPasso(x);
    Banco.item(x);
  });
  return true;
}
/* Um erro de data mantem a folha aberta; se o passo mudou em outro lugar, ela fecha. */
function ftEscolherVirarTarefa(escolha) {
  const VT = folhaAtual && folhaAtual.VT;
  if (!VT || toqueRepetido()) return;
  const it = acharItem(VT.id), mudou = !it || it.lista !== "passo" || it.feitoEm;
  if (!ftFazerVirarTarefa(VT.id, escolha) && !mudou) return;
  botoesMudaram();
  fecharFolha();
  desenhar();
}

registrarAcoes({
  /* Agora */
  "agora-2"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id);
    if (!it) return;
    iniciarTimer(2, tituloComMae(it), it.id);
    fecharFolha();
    brinde("Timer de 2 min ligado.");
  },
  "agora-definir"() { const f = ftAgoraAberta(); if (!f) return; f.A.vista = "tempo"; botoesMudaram(); redesenharFolha("#a-min"); },
  "agora-dividir"(d) { const f = ftAgoraAberta(); if (f || d.id) abrirDividir(d.id || f.id, { fazer: true }); },
  /* Fazer este (no Dividir): o Dividir e a Agora da mae saem, e a Agora do passo (uma tarefa) ja pede o tempo dele */
  "agora-passo"(d) {
    const p = acharItem(d.id);
    if (!p || toqueRepetido()) return;
    if (folhaAtual && folhaAtual.D && folhaAtual.id === p.pai) fecharFolha();
    if (folhaAtual && folhaAtual.A && folhaAtual.id === p.pai) fecharFolha();
    abrirAgora(p.id);
    const f = ftAgoraAberta();
    if (!f) return;
    f.A.vista = "tempo";
    botoesMudaram();
    redesenharFolha("#a-min");
  },
  "agora-voltar"() { const f = ftAgoraAberta(); if (!f) return; f.A.vista = "menu"; botoesMudaram(); redesenharFolha("#nenhum"); },
  "agora-min"(d) { const f = ftAgoraAberta(); if (!f) return; f.A.min = String(d.v); redesenharFolha("#nenhum"); },  // o que ele digitou ali sai, de proposito
  /* o timer */
  "timer-parar"() { pararTimer(); desenhar(); },
  /* Feito conclui pelo concluir da ficha: o passo leva junto a mae, se era o ultimo (passos.js) */
  "tempo-feito"(d, bt) {
    const f = ftTempoAberto();
    if (!f || toqueRepetido()) return;
    const { item } = f.T0;
    fecharFolha();
    return tocouEmConcluir({ id: item, para: "feita" }, bt);
  },
  "tempo-mais"() {
    const f = ftTempoAberto();
    if (!f || toqueRepetido()) return;
    const it = acharItem(f.T0.item);  // so religa se a tarefa ainda esta aberta
    if (!it || it.feitoEm || !ATIVAS.includes(it.lista)) return fecharFolha();
    iniciarTimer(5, f.T0.titulo, f.T0.item);
    fecharFolha();
    brinde("Timer de 5 min ligado.");
  },
  "tempo-ainda-nao"() { if (ftTempoAberto()) fecharFolha(); },
  /* Quando */
  "quando-amanha"() {
    const f = ftQuandoAberto();
    if (!f) return;
    const it = acharItem(f.id);
    if (!it) return fecharFolha();
    if (it.quando) return ftAdiarDaFolha(estrelaNoDia(it, { quando: adiarPara(it.quando, "amanha", agora()) }));
    const dia = diaMais(agora(), 1);
    ftAdiarDaFolha({ hoje: dia, dia, bloco: null });  // outro dia: solta o bloco, senao ainda contaria no fim do bloco de hoje
  },
  /* depois do bloco da propria tarefa e ainda por acabar; sem nenhum, amanha cedo (o que o botao diz) */
  "quando-proximo"() {
    const f = ftQuandoAberto();
    if (!f) return;
    const it = acharItem(f.id);
    if (!it) return fecharFolha();
    const alvo = blocoDepoisDoItem(it, agora());
    ftAdiarDaFolha(mudarDeBloco(it, alvo ? { id: alvo.id } : "amanha", agora()));
  },
  /* Fim de bloco */
  "bloco-passar"(d) {
    if (toqueRepetido()) return;
    const alvo = ftBlocoDoBotao(d);
    if (!alvo) return;
    const { itens } = ftAbertasDoBloco(alvo.dia, alvo.id);
    let destino = "";
    for (const i of itens) { const c = mudarDeBloco(i, "proximo", agora()); if (ftGravarMudanca(i.id, c)) destino = ftNomeDoDestino(c); }
    desenhar();
    if (destino) brinde(`${plural(itens.length, "tarefa passada", "tarefas passadas")} para ${destino}.`);
  },
  "bloco-ver"(d) { if (toqueRepetido()) return; const alvo = ftBlocoDoBotao(d); if (alvo) abrirFimDeBloco(alvo.dia, alvo.id); },
  "fim-mover"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id), c = it && !it.feitoEm ? mudarDeBloco(it, d.para, agora()) : null;  // concluida em outro aparelho: nao mexe
    if (c && ftGravarMudanca(it.id, c)) return ftDepoisDoFim(`Adiada para ${ftNomeDoDestino(c)}.`);
    ftRedesenharFim();
  },
  "fim-dh"(d) { abrirLinhaFim(linhaFimAberta === d.id ? null : d.id); ftRedesenharFim(); },
  /* Menu rapido */
  "menu-rapido"(d) { if (d && d.id) abrirMenuRapido(d.id); },
  "rapido-hoje"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id);
    if (!it) return fecharFolha();
    if (marcadaParaHoje(it)) { if (ftMenuAberto(d.id)) fecharFolha(); return brinde("Já está em Hoje."); }
    ftDoMenu(d.id, { hoje: diaISO() }, "Entrou em Hoje.");
  },
  /* Amanha: o dia de amanha, sem a estrela de hoje e sem bloco; com lembrete, a mesma hora amanha */
  "rapido-amanha"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id);
    if (!it) return fecharFolha();
    const dia = diaMais(agora(), 1);
    const campos = it.quando ? { quando: adiarPara(it.quando, "amanha", agora()), hoje: null, bloco: null } : { dia, hoje: null, bloco: null };
    ftDoMenu(d.id, campos, `Adiada para ${ftNomeDoDestino(campos)}.`);
  },
  "rapido-agendar"(d) { const f = ftMenuAberto(d.id); if (!f) return; f.R.vista = "agendar"; botoesMudaram(); redesenharFolha(); },
  "rapido-voltar"() { const f = folhaAtual && folhaAtual.R ? folhaAtual : null; if (!f) return; f.guardar(); f.R.vista = "menu"; botoesMudaram(); redesenharFolha("#nenhum"); },
  "rapido-adiar"(d) { if (toqueRepetido()) return; if (ftMenuAberto(d.id)) fecharFolha(); abrirQuando(d.id); },
  "rapido-lixo"(d) { if (toqueRepetido()) return; if (ftMenuAberto(d.id)) fecharFolha(); fxMandarParaOLixo(d.id); desenhar(); },
  /* Virar tarefa: a linha do passo (data-acao="virar-tarefa") e as escolhas da folha */
  "virar-tarefa"(d) { if (!toqueRepetido() && d && d.id) abrirVirarTarefa(d.id); },
  vt(d) { ftEscolherVirarTarefa({ modo: d.modo === "hoje" ? "hoje" : "sem" }); },
});
registrarForms({
  "agora-tempo"() { ftComecar(); return "folha"; },
  "quando-escolher"() {
    const f = ftQuandoAberto();
    if (!f) return "folha";
    const v = String(valor("#q-quando") || "").trim();
    if (!v) { brinde("Escolha o dia e a hora."); return "folha"; }
    const it = acharItem(f.id);
    if (!it) { fecharFolha(); return "folha"; }
    ftAdiarDaFolha(ftComHora(it, v));
    return "folha";
  },
  /* Marcar na linha do fim de bloco: le o proprio formulario (a faixa da Hoje e a folha podem ter a mesma linha aberta) */
  "fim-marcar"(form) {
    const it = form && form.dataset ? acharItem(form.dataset.id) : null;
    if (!it || it.feitoEm) { abrirLinhaFim(null); ftRedesenharFim(); return "folha"; }  // sumiu ou foi concluida em outro aparelho
    const ler = n => { const el = form.querySelector(`[name="${n}"]`); return el ? String(el.value || "").trim() : ""; };
    const dia = ler("dia"), hora = ler("hora");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) { brinde("Escolha o dia e a hora."); return "folha"; }
    const quando = dia + "T" + hora;
    if (msDoQuando(quando) <= agora()) { brinde("Esse horário já passou."); return "folha"; }
    if (toqueRepetido()) return "folha";
    if (ftGravarMudanca(it.id, ftComHora(it, quando))) ftDepoisDoFim(`Adiada para ${quandoCurto(quando)}.`);
    return "folha";
  },
  /* Agendar do menu rapido: so o dia marca o dia (sem tocar); com a hora, vira lembrete */
  "rapido-data"() {
    const f = folhaAtual && folhaAtual.R ? folhaAtual : null;
    if (!f || toqueRepetido()) return "folha";
    f.guardar();
    const { dia, hora } = f.R, it = acharItem(f.id);
    if (!it) { fecharFolha(); return "folha"; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) { brinde("Escolha o dia."); return "folha"; }
    if (hora) {
      const quando = dia + "T" + hora;
      if (msDoQuando(quando) <= agora()) { brinde("Esse horário já passou."); return "folha"; }
      ftDoMenu(f.id, Object.assign({ dia: null }, ftComHora(it, quando)), `Agendada para ${quandoCurto(quando)}.`);
    } else ftDoMenu(f.id, Object.assign({ dia, quando: null, bloco: null }, dia > diaISO() ? { hoje: null } : {}), `Agendada para ${nomeDoDia(dia)}.`);
    return "folha";
  },
  "vt-data"() {
    const VT = folhaAtual && folhaAtual.VT;
    if (!VT) return "folha";
    folhaAtual.guardar();
    ftEscolherVirarTarefa({ modo: "data", dia: VT.dia, hora: VT.hora, alarme: VT.alarme });
    return "folha";
  },
});

/* O que ele digita no Dia e hora do fim de bloco sobrevive aos redesenhos (a tela se refaz quando chegam dados). */
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("input", ev => guardarLinhaFim(ev.target));
  document.addEventListener("change", ev => guardarLinhaFim(ev.target));
}

"use strict";
/* telas-hoje.js: a aba Hoje, com os cinco segmentos Agora · Hoje · Amanha · Semana · Agenda (Agora e Hoje sao daqui; Amanha e Semana sao do telas-semana.js:
   semTelaAmanha e semTelaSemana; a Agenda, do telas-agenda.js: telaAgenda; antes de existirem, um vazio). O segmento mora
   em T.subs.hoje.

   O segmento Agora: o timer em andamento, o Quem faz e o cartao Agora (a proxima missao pela regra da torre, so as de hoje,
   com o contador, Fazer agora · Proximo · Trocar · Adiar e, no fim da fila, a saida para os proximos dias).

   O segmento Hoje, de cima para baixo: o ceu do dia (a cor muda com a hora; a data, o aviao que anda conforme ele conclui e os
   contadores Entrada · Para hoje · Aguardando), o timer em andamento, as faixas que so aparecem quando existem (fim de bloco, nao confirmadas, a
   vez da escala, congestionamento, ajustes do celular, revisao atrasada, entrada envelhecendo), a rotina do dia, Quem
   faz, Montar o dia e as listas: Vence hoje, a linha do tempo dos blocos, Qualquer hora (com a linha rapida) e Feitas,
   recolhida, com as milhas do dia. Dia sem grade: Vence hoje, Para hoje e Feitas.

   As regras do 3.0 vem com os mesmos nomes (paraHoje, secoesDoHoje, faixaDoHorario, marcaDosHorarios): o nativo.js
   chama paraHoje, e a mesma regra mora em Agenda.paraHoje (Java). O resto usa o prefixo hj. As acoes que outras telas
   registram depois (aviso-*, quem, congest-*) aqui levam hj- para nenhum registro apagar o outro. */

const HJ_MINUTO = 60000;
const HJ_SEGMENTOS = [["agora", "Agora", "torre"], ["hoje", "Hoje", "hoje"], ["amanha", "Amanhã", "amanha"], ["semana", "Semana", "semana"], ["agenda", "Agenda", "agenda"]];
/* "Quanto tempo tenho" (o cartao e a torre): 0 = sem limite */
const HJ_TEMPOS = [[0, "Sem limite"], [5, "5 min"], [15, "15 min"], [30, "30 min"], [60, "1 hora"]];
const HJ_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

registrarAjuda({
  segmentos: ["Agora, Hoje, Amanhã, Semana e Agenda", "Cinco jeitos de olhar o tempo. Agora mostra uma tarefa de cada vez, só das de hoje, e depois oferece os próximos dias. Hoje é o que fazer até o fim do dia. Amanhã mostra o que já está marcado para amanhã. Semana põe os próximos sete dias lado a lado, com o tempo livre de cada um. Agenda é um calendário da semana ou do mês, só para olhar."],
  "agora-filtros": ["Onde estou e quanto tempo tenho", "Diga onde você está e quanto tempo tem, e a missão passa a ser algo que cabe aí. Com um lugar escolhido, ficam de fora as tarefas de outro lugar; as sem lugar continuam. A escolha vale até fechar o app, no cartão e na torre."],
  entradavelha: ["Entrada envelhecendo", "Itens que estão na caixa de entrada há 2 dias ou mais, ainda sem decisão. Uma triagem rápida garante que nada fica esquecido ali. A faixa some sozinha quando a caixa fica em dia."],
  feitashoje: ["Feitas hoje", "O que você concluiu hoje e as milhas que isso rendeu. Fica recolhido para não ocupar a tela, e amanhã vai sozinho para Concluídos. Toque no círculo de uma para reabrir."],
});

/* ---------- a regra do Hoje (3.0) ---------- */
/* Primeiro o que vence hoje (ou ja venceu), depois o que nao tem hora (sapo no topo, o resto pelos pontos),
   depois o que tem hora, na ordem do relogio; feitas no fim. O que e de hoje e o deHoje (dados.js): a tarefa com passo
   aberto sai, o passo da vez entra no lugar dela (passos.js), com o "Vence hoje" dela, e o passo concluido hoje fica em
   Feitas. */
function paraHoje() {
  const hoje = diaISO(), agoraMs = agora(), itens = [...PV.itens.values()];
  const todas = itens.filter(i => ATIVAS.includes(i.lista) && i.lista !== "referencia" && deHoje(i, hoje, agoraMs, itens) &&
    (!i.feitoEm || i.feitoEm >= inicioDoDia()));
  const abertas = todas.filter(i => !i.feitoEm), vence = abertas.filter(i => venceHojeComPassos(i, agoraMs, itens));
  const resto = abertas.filter(i => !vence.includes(i)), soltas = resto.filter(i => !i.quando), comHora = resto.filter(i => i.quando);
  const peloRelogio = (a, b) => String(a.quando || "").localeCompare(String(b.quando || "")) || (a.criado - b.criado);
  const feitas = todas.filter(i => i.feitoEm)
    .sort((a, b) => (!!a.quando - !!b.quando) || (!a.quando && !b.quando ? b.sapo - a.sapo : 0) || peloRelogio(a, b));
  return [...ordenarPorPontos(vence, agoraMs), ...ordenarPorPontos(soltas, agoraMs), ...comHora.sort(peloRelogio), ...feitas];
}
/* O grupo do topo do Hoje: o que ja venceu ou vence hoje, ainda aberto (o passo da vez, pelo prazo da mae). */
const hjVenceHoje = lista => { const ms = agora(), itens = [...PV.itens.values()]; return lista.filter(i => venceHojeComPassos(i, ms, itens)); };
/* O Hoje em blocos: Vence hoje, Qualquer hora, um grupo por bloco da grade (na ordem do relogio) e as feitas. Cada
   aberta cai em exatamente um grupo. Dia sem grade: null. A ordem dentro de cada grupo e a de paraHoje. */
function secoesDoHoje(agoraMs) {
  const dia = diaDeAgora(agoraMs), bs = blocosDoDia(dia);
  if (!bs) return null;
  const lista = paraHoje(), abertas = lista.filter(i => !i.feitoEm), m = minDeAgora(agoraMs);
  const vence = hjVenceHoje(abertas), resto = abertas.filter(i => !vence.includes(i));
  const blocos = bs.map(b => ({ bloco: b, itens: [], estado: minDeHora(b.fim) <= m ? "passou" : minDeHora(b.inicio) <= m ? "agora" : "depois" }));
  const qualquer = [];
  for (const i of resto) {
    const g = blocos.find(x => noBloco(i, dia, x.bloco));
    (g ? g.itens : qualquer).push(i);
  }
  return { vence, qualquer, blocos, feitas: lista.filter(i => i.feitoEm) };
}
/* O quanto falta para a hora: neutro com mais de 60 min, ambar ate 60, laranja ate 15, vermelho depois. */
function faixaDoHorario(quando, agoraMs) {
  const nada = { classe: "", texto: "" }, hora = msDoQuando(quando);
  if (hora < 0 || String(quando).length < 16) return nada;
  const falta = hora - agoraMs;
  if (falta <= 0) {
    const passou = Math.floor(-falta / HJ_MINUTO);
    return { classe: "hora-atrasada", texto: passou < 1 ? "agora" : passou < 60 ? `há ${passou} min` : passou < 1440 ? `há ${Math.floor(passou / 60)} h` : "" };
  }
  const min = Math.ceil(falta / HJ_MINUTO);
  if (min > 60) return nada;
  return { classe: min <= 15 ? "hora-perto" : "hora-breve", texto: `em ${min} min` };
}
/* Muda so quando algo que depende do relogio muda: o sinal de cada hora, o estado de cada bloco, o fim de bloco
   pendente, a cor do ceu e a missao do cartao Agora (um lembrete que passa da hora vira "vence agora"). */
function marcaDosHorarios() {
  const ms = agora();
  const itens = paraHoje().filter(i => i.quando && !i.feitoEm)
    .map(i => { const f = faixaDoHorario(i.quando, ms); return `${i.id}:${f.classe}:${f.texto}`; }).join("|");
  const em = secoesDoHoje(ms), fim = fimDeBlocoPendente(ms), missao = hjMissao().missao;
  const blocos = em ? em.blocos.map(g => g.bloco.id + g.estado[0]).join(",") : "";
  return [itens, blocos, fim ? fim.bloco.id + ":" + fim.itens.length : "", ceuDoDia(ms), missao ? missao.id : ""].join("#");
}
/* A cor do ceu do dia: madrugada (0-6h), manha (6-12h), tarde (12-18h) e noite (18-24h). O gradiente e do estilo.css. */
function ceuDoDia(agoraMs) {
  const h = new Date(agoraMs).getHours();
  return h < 6 ? "madrugada" : h < 12 ? "manha" : h < 18 ? "tarde" : "noite";
}

/* ---------- a missao: a regra da torre ---------- */
/* O dia de uma tarefa que nao e de hoje, para o chip do cartao (so no modo dias): o primeiro dos proximos 7 em que ela e do
   dia (estrela, dia marcado, lembrete) ou, so com prazo, o dia do prazo; "" = sem data (ou alem dos 7). itens: a lista ja
   montada (padrao: PV.itens), para nao refaze-la a cada chamada. */
function diaDaMissao(i, agoraMs, itens = [...PV.itens.values()]) {
  for (let n = 1; n <= 7; n++) { const d = diaMais(agoraMs, n); if (deHoje(i, d, agoraMs, itens)) return d; }
  const p = String(i.prazo || "").slice(0, 10);
  for (let n = 1; n <= 7; n++) if (p && p === diaMais(agoraMs, n)) return p;
  return "";
}
/* A fila do cartao Agora (18/12/2026: "so com o de hoje"). Modo "hoje": o que e de hoje e esta aberto (paraHoje), que cabe
   no lugar (ctx) e no tempo (min, 0 = sem limite), pela ordem da torre (vence agora, sapo, pontos). Modo "dias": as proximas
   acoes abertas que NAO sao de hoje, dia a dia pelos proximos 7 (amanha primeiro, a regra da torre dentro de cada dia) e,
   por ultimo, as sem data. quem: "" | "eu" | "ia". A tarefa com passo aberto nunca e a missao: o passo da vez e (e o passo
   com data propria de hoje); os outros passos esperam a vez deles (passoLiberado, passos.js). */
function missaoAgora(ctx, min, quem, modo = "hoje") {
  const agoraMs = agora(), local = ctxVivo(ctx), lim = Number(min) || 0, itens = [...PV.itens.values()], maes = maesComPassoAberto(itens);
  const cabe = i => !maes.has(i.id) && passoLiberado(i, itens) && (!lim || !i.minutos || i.minutos <= lim) && cabeNoLocal(i, local);
  const deHojeAbertas = paraHoje().filter(i => !i.feitoEm);
  let fila;
  if (modo === "dias") {
    const hojeIds = new Set(deHojeAbertas.map(i => i.id)), dia = diaISO(new Date(agoraMs)), porDia = new Map(), semData = [];
    for (const i of abertos("proximas")) {
      if (hojeIds.has(i.id) || !cabe(i)) continue;
      const d = diaDaMissao(i, agoraMs, itens);
      if (d) porDia.set(d, [...(porDia.get(d) || []), i]);
      else if (!planejadaParaDepois(i, dia)) semData.push(i);
    }
    fila = [...[...porDia.keys()].sort().flatMap(d => ordenarParaATorre(porDia.get(d), agoraMs)), ...ordenarParaATorre(semData, agoraMs)];
  } else fila = ordenarParaATorre(deHojeAbertas.filter(cabe), agoraMs);
  fila = hjFiltroQuem(fila, quem);
  return { missao: fila[0] || null, fila: fila.slice(1) };
}
/* A missao da sessao: a da regra, ou a que ele escolheu na fila da torre (T.torre.id), enquanto ela couber.
   Proximo (15/12/2026): as que ele pulou nesta sessao (T.torre.pulados) vao para o fim da fila, na ordem em que pulou. Pulou
   todas: acabou (sem missao, nada se grava). Ao abrir o app de novo, a fila e a da regra. */
function hjMissao() {
  const modo = T.torre.modo || "hoje", { missao, fila } = missaoAgora(T.torre.ctx, T.torre.min, T.quem, modo), todas = missao ? [missao, ...fila] : [];
  const pulados = T.torre.pulados || [], total = todas.length, vistos = todas.filter(i => pulados.includes(i.id)).length;
  if (total > 0 && vistos === total) return { missao: null, fila: [], total, vistos, acabou: true };
  const escolhida = T.torre.id && todas.find(i => i.id === T.torre.id);
  if (escolhida) return { missao: escolhida, fila: todas.filter(i => i !== escolhida), total, vistos, acabou: false };
  const frente = todas.filter(i => !pulados.includes(i.id)), fim = pulados.map(id => todas.find(i => i.id === id)).filter(Boolean), ordem = [...frente, ...fim];
  return { missao: ordem[0] || null, fila: ordem.slice(1), total, vistos, acabou: false };
}
/* A fila inteira do modo atual (hoje ou proximos dias), sem o filtro Quem faz: e dela que a fileira Quem faz decide se aparece. */
function hjFilaDoModo(ctx, min) {
  const x = missaoAgora(ctx, min, "", T.torre.modo || "hoje");
  return x.missao ? [x.missao, ...x.fila] : [];
}
/* Proximo: a missao de agora vai para o fim da fila (T.torre.pulados) e a seguinte aparece, no cartao e na torre. */
function hjProximaMissao() {
  if (toqueRepetido()) return;
  const { missao } = hjMissao();
  if (!missao) return;
  T.torre.pulados = (T.torre.pulados || []).filter(id => id !== missao.id).concat(missao.id);
  hjMudouAMissao();
}
/* So se chama com um filtro ligado (lugar, tempo ou Quem faz): sem filtro o fim da fila diz "Nada para hoje.". */
function hjSemMissao() {
  return `Nada cabe nesse lugar e nesse tempo. Tente ${T.quem ? "Tudo em Quem faz, " : ""}Qualquer lugar ou mais tempo.`;
}

/* ---------- Quem faz (o filtro e T.quem) ---------- */
const hjFiltroQuem = (lista, quem = T.quem) => (quem === "ia" ? lista.filter(i => !!iaDe(i)) : quem === "eu" ? lista.filter(i => !iaDe(i)) : lista);
/* So aparece se ha tarefa de IA aberta entre as da tela, ou se o filtro ja nao e Tudo (para poder voltar). */
function hjFileiraQuem(semFiltro, quem = T.quem) {
  if (!quem && !semFiltro.some(i => !i.feitoEm && iaDe(i))) return "";
  const p = (q, n) => `<button type="button" class="pilula" data-acao="hj-quem" data-q="${q}" aria-pressed="${quem === q}">${n}</button>`;
  return `<div class="hj-quem"><div class="rotulo-linha"><span class="rotulo">Quem faz?</span>${ajuda("quemfaz")}</div>` +
    `<div class="trilho" role="group" aria-label="Quem faz">${p("", "Tudo")}${p("eu", "Só eu")}${p("ia", "Com IA")}</div></div>`;
}
function hjVazioDoQuem(todas, quem = T.quem) {
  if (!quem || !todas.length || hjFiltroQuem(todas, quem).length) return "";
  return vazio("Nada por aqui", quem === "ia" ? "Nenhuma tarefa com IA hoje. Toque em Tudo para ver as outras." : "Nenhuma tarefa só sua hoje. Toque em Tudo para ver as outras.");
}

/* ---------- a tela ---------- */
function telaHoje() {
  hjLigarRelogio();
  const seg = HJ_SEGMENTOS.some(([v]) => v === T.subs.hoje) ? T.subs.hoje : "hoje", topo = hjSegmentos(seg);
  if (seg === "agora") { hjMarcaVista = marcaDosHorarios(); return [topo, blocoTimer(), hjFileiraQuem(hjFilaDoModo(T.torre.ctx, T.torre.min)), hjCartaoAgora()].filter(Boolean).join("\n"); }
  if (seg === "amanha") return topo + (typeof semTelaAmanha === "function" ? semTelaAmanha() : vazio("Amanhã", "A visão de amanhã ainda está sendo montada."));
  if (seg === "semana") return topo + (typeof semTelaSemana === "function" ? semTelaSemana() : vazio("Semana", "A visão da semana ainda está sendo montada."));
  if (seg === "agenda") return topo + (typeof telaAgenda === "function" ? telaAgenda() : vazio("Agenda", "A agenda ainda está sendo montada."));
  hjMarcaVista = marcaDosHorarios();
  const ms = agora(), lista = paraHoje(), em = secoesDoHoje(ms), rotina = rotinaDoDia(diaDeAgora(ms));
  return [
    topo,
    hjCeu(lista, ms),
    blocoTimer(),
    faixaFimDeBloco(ms),
    blocoNaoConfirmados(),
    blocoDaVez(),
    hjFaixaCongestionamento(ms),
    typeof blocoAjustesDoCelular === "function" ? blocoAjustesDoCelular() : "",
    hjRevisaoAtrasada(ms),
    hjEntradaVelha(ms),
    hjVencidasFora(ms),
    rotina ? `<p class="rotina-hoje">Rotina: ${esc(rotina.nome)}</p>` : "",
    hjFileiraQuem(lista),
    `<div class="hj-ferramentas"><button type="button" class="bt" data-acao="dia135">${ICO.agenda}Montar o dia 1-3-5</button>${ajuda("dia135")}</div>`,
    hjVazioDoQuem(lista),
    em ? hjCorpoEmBlocos(em) : hjCorpoSemGrade(lista),
  ].filter(Boolean).join("\n");
}
function hjSegmentos(seg) {
  return `<div class="segmentos-linha"><div class="segmentos" role="group" aria-label="O que ver">${HJ_SEGMENTOS.map(([v, nome, ico]) =>
    `<button type="button" class="segmento" data-acao="seg" data-seg="${v}" aria-pressed="${seg === v}">${ICO[ico]}<span>${nome}</span></button>`).join("")}</div>${ajuda("segmentos")}</div>`;
}

/* ---------- o ceu do dia ---------- */
/* O aviao: desenhado onde estava e levado ao lugar novo no quadro seguinte, para o left deslizar (.9s no estilo). As
   milhas do dia, do mesmo jeito: o numero de antes no desenho, e os digitos rolam ate o novo (contadorRolando). */
let hjAviaoEm = null, hjMilhasEm = null;
/* As fichas do ceu: as milhas de hoje (so com alguma) e a sequencia de dias (cfg.sequencia), que so aparece com 2 dias ou
   mais e se o ultimo dia com algo feito foi hoje ou ontem (ontem: hoje ainda pode continuar). */
/* Os dias seguidos da sequencia (cfg.sequencia) que valem agora: 0 abaixo de 2 dias ou se o ultimo dia feito nao foi hoje nem ontem. */
function sequenciaVigente(ms) {
  const hoje = diaDeAgora(ms), s = (PV.cfg || {}).sequencia;
  return s && Number(s.dias) >= 2 && (s.dia === hoje || s.dia === diaMais(ms, -1)) ? Number(s.dias) : 0;
}
function hjFichasDoCeu(ms) {
  const hoje = diaDeAgora(ms), milhas = milhasDoDia(PV.itens.values(), hoje), de = hjMilhasEm === null || reduzMovimento() ? milhas : hjMilhasEm;
  hjMilhasEm = milhas;
  if (milhas && de !== milhas) hjRolarMilhas(de, milhas);
  const dias = sequenciaVigente(ms);
  const fichas = (milhas ? `<span class="ceu-chip mono"><b class="ceu-milhas-n">${de}</b> milhas hoje</span>` : "") +
    (dias ? `<span class="ceu-chip mono">${plural(dias, "dia seguido", "dias seguidos")}</span>${ajuda("sequencia")}` : "");
  return fichas ? `<div class="ceu-fichas">${fichas}</div>` : "";
}
function hjRolarMilhas(de, para) {
  const rolar = () => { const el = document.querySelector(".ceu-do-dia .ceu-milhas-n"); if (el) contadorRolando(el, de, para, 700); };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => requestAnimationFrame(rolar));
  else setTimeout(rolar, 0);
}
function hjCeu(lista, ms) {
  const feitas = lista.filter(i => i.feitoEm).length, total = lista.length, abertas = total - feitas, pousou = total > 0 && !abertas;
  const d = new Date(ms), data = `${DIAS_DA_SEMANA[d.getDay()]}, ${d.getDate()} de ${HJ_MESES[d.getMonth()]}`;
  const ate = 4 + (total ? feitas / total : 0) * 88, de = hjAviaoEm === null ? ate : hjAviaoEm;
  hjAviaoEm = ate;
  if (de !== ate) hjAvancarAviao();
  const nEntrada = abertos("entrada").length, nAguardando = abertos("aguardando").length;
  return `<header class="ceu-do-dia ${ceuDoDia(ms)}${pousou ? " pousou" : ""}"><div class="ceu-cab"><p class="ceu-data">${esc(data)}</p>
      <span class="ceu-placar mono">${pousou ? "Dia pousado" : total ? `${feitas} de ${total}` : "Dia livre"}</span>${ajuda("hoje")}</div>${hjFichasDoCeu(ms)}
    <div class="ceu-voo" title="O avião anda conforme você conclui as ações de hoje"><div class="pista"></div><div class="aviao" style="left:${de.toFixed(1)}%" data-ate="${ate.toFixed(1)}">${ICO.aviao}</div></div>
    <div class="ceu-contadores" role="group" aria-label="Painel do dia"><button type="button" class="ceu-n" data-ir="entrada"><b class="mono${nEntrada ? " alerta" : ""}">${nEntrada}</b><span>Entrada</span></button><div class="ceu-n"><b class="mono">${abertas}</b><span>Para hoje</span></div><button type="button" class="ceu-n" data-ir="acoes" data-sub="aguardando"><b class="mono">${nAguardando}</b><span>Aguardando</span></button></div></header>`;
}
function hjAvancarAviao() {
  const ir = () => { const a = document.querySelector(".ceu-do-dia .aviao"); if (a && a.dataset && a.dataset.ate) a.style.left = a.dataset.ate + "%"; };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => requestAnimationFrame(ir));
  else setTimeout(ir, 0);
}

/* ---------- o cartao Agora ---------- */
function hjCartaoAgora() {
  const local = ctxVivo(T.torre.ctx), min = Number(T.torre.min) || 0;
  const lugares = [["", "Qualquer lugar"], ...locais()].map(([c, n]) => `<option value="${esc(c)}"${c === local ? " selected" : ""}>${esc(n)}</option>`).join("");
  const tempos = HJ_TEMPOS.map(([m, n]) => `<option value="${m}"${m === min ? " selected" : ""}>${n}</option>`).join("");
  const topo = `<div class="agora-cab"><h2>O que faço agora?</h2>${ajuda("agora-cartao")}</div>
    <div class="agora-filtros">${campo("Onde estou", `<select id="agora-ctx">${lugares}</select>`, "agora-filtros")}${campo("Quanto tempo", `<select id="agora-min">${tempos}</select>`)}</div>`;
  const x = hjMissao(), { missao, fila } = x;
  if (!missao) return `<section class="cartao agora-cartao" aria-label="Agora">${topo}${hjFimDaFila(x, "Pista livre")}</section>`;
  const id = esc(missao.id), dias = (T.torre.modo || "hoje") === "dias", ms = agora();
  const contador = `${x.vistos + 1} de ${x.total} ${dias ? "dos próximos dias" : "de hoje"}`;
  const dia = dias ? hjChipDoDia(missao, ms) : "";
  const volta = dias ? '<button type="button" class="bt leve" data-acao="agora-recomecar">Voltar para hoje</button>' : "";
  return `<section class="cartao agora-cartao" aria-label="Agora">${topo}<p class="agora-contador mono">${contador}${dia ? ` <span class="etq">${esc(dia)}</span>` : ""}</p>${fichaItem(missao, { modo: "simples", deslizar: false })}
    <div class="agora-botoes"><button type="button" class="bt forte" data-acao="agora-fazer" data-id="${id}">${ICO.relogio}Fazer agora</button><button type="button" class="bt" data-acao="agora-proximo">Próximo</button>${
      fila.length ? '<button type="button" class="bt" data-acao="agora-trocar">Trocar</button>' : ""}<button type="button" class="bt" data-acao="agora-adiar" data-id="${id}">Adiar</button>${volta}</div></section>`;
}
/* O chip do dia da missao nos proximos dias: "amanha", "sex, 20", "prazo 28/12" (so o prazo, alem dos 7 dias) ou "sem data". */
function hjChipDoDia(i, ms) {
  const d = diaDaMissao(i, ms);
  if (!d) { const p = diaDoPrazo(i); return p ? `prazo ${p.slice(8, 10)}/${p.slice(5, 7)}` : "sem data"; }
  if (d === diaMais(ms, 1)) return "amanhã";
  return `${DIAS_DA_SEMANA[new Date(d + "T12:00").getDay()].slice(0, 3)}, ${Number(d.slice(8, 10))}`;
}
/* O fim da fila (cartao e torre): passou por todas, ou nada para ver. Sempre com a saida: os proximos dias, recomecar ou
   voltar para hoje. */
function hjFimDaFila(x, titulo) {
  const dias = (T.torre.modo || "hoje") === "dias", bt = (acao, nome, forte) => `<div class="agora-botoes"><button type="button" class="bt${forte ? " forte" : ""}" data-acao="${acao}">${nome}</button></div>`;
  const dois = (a, b) => `<div class="agora-botoes"><button type="button" class="bt forte" data-acao="${a[0]}">${a[1]}</button><button type="button" class="bt" data-acao="${b[0]}">${b[1]}</button></div>`;
  if (x.acabou) return dias ? vazio(titulo, "Você passou por tudo dos próximos dias.") + bt("agora-recomecar", "Recomeçar pelo de hoje", true)
    : vazio(titulo, x.total === 1 ? "Você passou pela única de hoje." : `Você passou pelas ${x.total} de hoje.`) + dois(["agora-dias", "Ver os próximos dias"], ["agora-recomecar", "Recomeçar"]);
  if (dias) return vazio(titulo, "Nada marcado para os próximos dias.") + bt("agora-recomecar", "Voltar para hoje", true);
  const filtro = ctxVivo(T.torre.ctx) || Number(T.torre.min) || T.quem;
  return vazio(titulo, filtro ? esc(hjSemMissao()) : "Nada para hoje.") + bt("agora-dias", "Ver os próximos dias", true);
}
/* Os seletores do cartao (o evento change, pelo id): o lugar e o tempo valem para a sessao, no cartao e na torre. */
function hjEscolheuNoCartao(el) {
  if (!el || (el.id !== "agora-ctx" && el.id !== "agora-min")) return;
  if (el.id === "agora-ctx") T.torre.ctx = ctxVivo(String(el.value || ""));
  else T.torre.min = hjTempoValido(el.value);
  hjMudouAMissao();
}
const hjTempoValido = v => { const m = Number(v); return HJ_TEMPOS.some(([x]) => x === m) ? m : 0; };
/* Lugar, tempo ou Quem faz mudaram: a missao volta a ser a da regra; a torre aberta volta ao topo, com 5 na fila. */
function hjMudouAMissao(manterEscolha) {
  if (!manterEscolha) T.torre.id = "";
  botoesMudaram();
  desenhar();
  const f = folhaAtual && folhaAtual.torre;
  if (f) { if (!manterEscolha) f.n = 5; redesenharFolha("#nenhum"); folhaNoTopo(); }
}
/* Os proximos dias, ou de volta ao de hoje: a fila recomeca do zero (nada pulado, a escolha da torre some). */
function hjTrocarDeFila(modo) {
  T.torre.modo = modo;
  T.torre.pulados = [];
  T.torre.id = "";
  hjMudouAMissao();
}
/* Fazer agora: poe em hoje, liga o timer (os minutos da tarefa, ou 25, ate o tempo que ele tem) e abre a folha Agora. */
function hjFazerAgora(id) {
  if (toqueRepetido()) return;
  const it = acharItem(id);
  if (!it || it.feitoEm || !ATIVAS.includes(it.lista)) { brinde("Esta tarefa já mudou."); return desenhar(); }
  const lim = Number(T.torre.min) || 0, min = Math.max(1, Math.min(Number(it.minutos) || 25, lim || 600));
  if (!marcadaParaHoje(it)) { porEmHoje(it); Banco.item(it); }
  iniciarTimer(min, tituloComMae(it), it.id);
  botoesMudaram();
  if (folhaAtual && folhaAtual.torre) fecharFolha();
  if (T.rota !== "hoje") navegar("hoje"); else desenhar();
  abrirAgora(it.id);
  brinde(`Timer de ${min} min ligado.`);
}

/* ---------- a torre: a missao e a fila, com o lugar, o tempo e Quem faz ---------- */
function abrirTorre() {
  const S = { n: 5 };
  botoesMudaram();
  abrirFolha({ torre: S, viva: true, desenhar: () => hjDesenharTorre(S) });
}
function hjDesenharTorre(S) {
  const local = ctxVivo(T.torre.ctx), min = Number(T.torre.min) || 0;
  const onde = `<div class="rotulo">Onde você está?</div><div class="trilho" role="group" aria-label="Onde você está">${[["", "Qualquer lugar"], ...locais()].map(([c, n]) =>
    `<button type="button" class="pilula" data-acao="torre-local" data-c="${esc(c)}" aria-pressed="${local === c}">${esc(n)}</button>`).join("")}</div>`;
  const tempos = `<div class="rotulo">Quanto tempo você tem?</div><div class="trilho" role="group" aria-label="Quanto tempo você tem">${HJ_TEMPOS.map(([m, n]) =>
    `<button type="button" class="pilula" data-acao="torre-min" data-min="${m}" aria-pressed="${min === m}">${n}</button>`).join("")}</div>`;
  const topo = cabecalhoFolha("Torre de controle", "torre") + onde + tempos + hjFileiraQuem(hjFilaDoModo(T.torre.ctx, T.torre.min));
  const x = hjMissao(), { missao, fila } = x, dias = (T.torre.modo || "hoje") === "dias";
  if (!missao) return topo + hjFimDaFila(x, "Nenhuma missão");
  const vistas = fila.slice(0, S.n), id = esc(missao.id);
  const milhas = i => (MILHAS.includes(i.milhas) && i.milhas !== 500 ? `<span class="etq">${i.milhas} milhas</span>` : "");
  const linha = i => `<button type="button" class="fila-torre" data-acao="torre-fila" data-id="${esc(i.id)}"><span class="titulo">${esc(i.titulo) || "(sem título)"}</span><span class="meta">${etiquetas(i)}${milhas(i)}</span></button>`;
  const naFila = vistas.length ? `<div class="rotulo">Na fila</div><div class="fichas">${vistas.map(linha).join("")}</div>` +
    (fila.length > vistas.length ? '<button type="button" class="bt leve" data-acao="torre-mais">Ver mais</button>' : "") : "";
  const chip = dias ? ` <span class="etq">${esc(hjChipDoDia(missao, agora()))}</span>` : "", volta = dias ? '<button type="button" class="bt leve" data-acao="agora-recomecar">Voltar para hoje</button>' : "";
  return topo + `<div class="rotulo">Sua missão agora${chip}</div>${fichaItem(missao, { modo: "simples", deslizar: false })}` + volta +
    rodape(`<button type="button" class="bt" data-acao="agora-adiar" data-id="${id}">Adiar</button><button type="button" class="bt" data-acao="agora-proximo">Próximo</button><button type="button" class="bt forte" data-acao="torre-ir" data-id="${id}">${ICO.relogio}Fazer agora</button>`) + naFila;
}

/* ---------- as faixas ---------- */
/* O bloco que acabou com tarefa aberta: ate 3 resolvidas ali mesmo (a linha e a do folhas-tarefa.js); mais, a folha. */
function faixaFimDeBloco(agoraMs) {
  const f = fimDeBlocoPendente(agoraMs);
  if (!f) return "";
  const prox = proximoBloco(agoraMs), n = f.itens.length, dia = diaDeAgora(agoraMs), mostrar = f.itens.slice(0, 3), bloco = esc(f.bloco.id);
  const passar = n > 1 ? `<button type="button" class="bt" data-acao="bloco-passar" data-dia="${dia}" data-id="${bloco}">Passar as ${n} para ${prox ? esc(prox.nome) : "amanhã cedo"}</button>` : "";
  const ver = n > mostrar.length ? `<button type="button" class="bt" data-acao="bloco-ver" data-dia="${dia}" data-id="${bloco}">Ver todas as ${n}</button>` : "";
  return `<section class="aviso faixa fim-bloco"><div class="faixa-cab"><span>${esc(f.bloco.nome)} terminou com ${plural(n, "tarefa aberta", "tarefas abertas")}</span>${ajuda("fimdebloco")}</div>
    <div class="fichas">${mostrar.map(i => linhaFimDeBloco(i, prox, agoraMs)).join("")}</div>${passar || ver ? `<div class="av-botoes">${passar}${ver}</div>` : ""}</section>`;
}
/* O lembrete cuja hora passou sem resposta: Feito · Adiar · Horario · Visto. A linha da Task 10 (blocoNaoConfirmada),
   quando existir, desenha cada uma. */
let hjAdiandoAviso = null;  // a tarefa que mostra as opcoes de Adiar
function blocoNaoConfirmados() {
  const lista = naoConfirmados(PV.itens.values(), PV.respostas, PV.tipos, agora());
  if (!lista.length) return "";
  const linha = typeof blocoNaoConfirmada === "function" ? blocoNaoConfirmada : hjLinhaNaoConfirmada;
  return `<section class="aviso faixa nao-confirmadas"><div class="faixa-cab"><h2>${lista.length === 1 ? "Não confirmada" : "Não confirmadas"}</h2>${ajuda("naoconfirmada")}</div>
    <div class="fichas">${lista.map(i => linha(i)).join("")}</div></section>`;
}
function hjLinhaNaoConfirmada(it) {
  const id = esc(it.id), bt = (acao, rotulo, extra = "", forte = false) => `<button type="button" class="bt${forte ? " forte" : ""}" data-acao="${acao}" data-id="${id}"${extra}>${rotulo}</button>`;
  const botoes = hjAdiandoAviso === it.id
    ? bt("hj-aviso-resp", "10 min", ' data-r="adiado" data-o="10"') + bt("hj-aviso-resp", "1 hora", ' data-r="adiado" data-o="60"') +
      bt("hj-aviso-resp", "Amanhã", ' data-r="adiado" data-o="amanha"') + bt("hj-aviso-horario", "Horário")
    : bt("hj-aviso-resp", "Feito", ' data-r="feito"', true) + bt("hj-aviso-adiar", "Adiar", ' aria-expanded="false"') + bt("hj-aviso-horario", "Horário") + bt("hj-aviso-resp", "Visto", ' data-r="visto"');
  return `<div class="cartao nc-linha"><button type="button" class="fim-titulo" data-acao="editar" data-id="${id}">${esc(it.titulo) || '<span class="apagado">(sem título)</span>'}</button>
    <span class="meta"><span class="etq amb">${esc(quandoCurto(it.quando))}</span></span><div class="av-botoes">${botoes}</div></div>`;
}
/* Feito conclui pela ficha (brinde, milhas, celebracao); Adiar leva a hora (a estrela segue o dia); Visto cala e deixa aberta. */
function hjResponderAviso(id, resposta, opcao) {
  const it = acharItem(id);
  hjAdiandoAviso = null;
  if (!it || !it.quando || it.feitoEm) return desenhar();
  if (resposta === "adiado") {
    const quando = adiarPara(it.quando, opcao, agora());
    ftGravarMudanca(id, estrelaNoDia(it, { quando }));  // cala o aparelho e grava como adiada
    botoesMudaram();
    desenhar();
    return brinde(`Adiada para ${quandoCurto(quando)}.`);
  }
  if (typeof pararNoAparelho === "function") pararNoAparelho(chaveDoLembrete({ id: it.id, quando: it.quando }));  // cala ja
  if (resposta === "feito") return ACOES.concluir({ id, para: "feita" });
  Banco.resposta({ item: it.id, quando: it.quando, resposta: "visto" });
  botoesMudaram();
  desenhar();
  brinde("Visto. A tarefa continua aberta.");
}
/* A vez da escala: passos esperando uma decisao e rascunhos que seguram o voo. As acoes (vez-abrir, vez-depois,
   voo-abrir) sao da tela dos planos. */
function blocoDaVez() {
  const linhas = [], rascunhos = new Set();
  for (const p of planosVivos()) {
    const v = vezPendente(p);
    if (v) linhas.push(`<div class="cartao vez-linha"><div class="vez-txt"><b>${esc(p.destino)}${v.escala ? ` › ${esc(v.nome)}` : ""}</b><small>${plural(v.passos.length, "passo pode virar tarefa", "passos podem virar tarefa")}</small></div>
      <div class="av-botoes"><button type="button" class="bt forte" data-acao="vez-abrir" data-id="${esc(p.id)}">Escolher</button><button type="button" class="bt" data-acao="vez-depois" data-id="${esc(p.id)}">Agora não</button></div></div>`);
    const e = trechoDaVez(p);
    for (const q of planosEsperados(p)) if (q.estado === "rascunho" && !rascunhos.has(q.id)) {
      rascunhos.add(q.id);
      linhas.push(`<div class="cartao vez-linha"><div class="vez-txt"><b>Falta montar “${esc(q.destino)}”</b><small>Ele chega em “${esc(e ? e.nome : p.destino)}”${e ? `, de “${esc(p.destino)}”` : ""}</small></div>
        <div class="av-botoes"><button type="button" class="bt forte" data-acao="voo-abrir" data-id="${esc(q.id)}">Continuar</button></div></div>`);
    }
  }
  return linhas.length ? `<section class="aviso faixa vez"><div class="faixa-cab"><h2>Próxima escala dos voos</h2>${ajuda("vez")}</div><div class="fichas">${linhas.join("")}</div></section>` : "";
}
function hjFaixaCongestionamento(ms) {
  const c = congestionamento(ms);
  return c ? `<div class="aviso congest"><button type="button" class="abre" data-acao="congestionamento">${esc(textoDoCongestionamento(c))}</button>${ajuda("congestionamento")}</div>` : "";
}
function hjRevisaoAtrasada(ms) {
  const ultima = (PV.cfg.revisao && PV.cfg.revisao.ultima) || 0;
  if (!PV.itens.size || ms - ultima <= 7 * 864e5) return "";
  return `<div class="aviso"><span>Faz mais de uma semana desde a última revisão semanal.</span><span class="av-botoes">${ajuda("revisao")}<button type="button" class="bt" data-acao="revisao">${typeof revTextoDoBotao === "function" ? revTextoDoBotao() : "Fazer agora"}</button></span></div>`;
}
/* Nada fica invisivel: o que espera decisao na caixa de entrada ha 2 dias ou mais (dias do calendario). */
/* A vencida que ele marcou para outro dia saiu do Hoje (prazoPuxaParaHoje, 15/12/2026): um aviso leva para a aba Vencidos,
   para ela nao sumir de vista. */
function hjVencidasFora(ms) {
  const n = acVencidas(ms).filter(i => !acPuxaParaHoje(i, ms) && !ehDeHoje(i)).length;  // o passo da vez, pelo prazo da mae
  if (!n) return "";
  return `<div class="aviso vencidas-fora"><span>${plural(n, "tarefa vencida marcada", "tarefas vencidas marcadas")} para outro dia.</span>` +
    `<span class="av-botoes">${ajuda("vencidos")}<button type="button" class="bt" data-ir="acoes" data-sub="vencidos">Ver</button></span></div>`;
}
function hjEntradaVelha(ms) {
  const hoje = diaDeAgora(ms), dias = i => (Number(i.criado) > 0 ? celDiasEntre(celDiaDe(i.criado), hoje) : 0);
  const velhos = abertos("entrada").filter(i => dias(i) >= 2);
  if (!velhos.length) return "";
  const d = Math.min(...velhos.map(dias));  // todos esperam pelo menos isso
  return `<div class="aviso entrada-velha"><span>${plural(velhos.length, "item espera", "itens esperam")} decisão há ${plural(d, "dia", "dias")}.</span>` +
    `<span class="av-botoes">${ajuda("entradavelha")}<button type="button" class="bt" data-acao="triar">Triar</button></span></div>`;
}

/* ---------- as listas ---------- */
/* zona: onde soltar uma tarefa arrastada ("bloco:<id>"; "bloco:" = Qualquer hora) */
const hjSecao = (id, titulo, chave, corpo, zona) => `<section class="secao" data-secao="${id}"${zona != null ? ` data-solta="${zona}"` : ""}>` +
  `<header><div class="esq"><h2>${titulo}</h2>${ajuda(chave)}</div></header>${corpo}</section>`;
const HJ_NADA = ["Nada marcado para hoje", "Toque na estrela de uma ação, use Montar o dia ou escreva aqui embaixo."];
function hjCorpoEmBlocos(em0) {
  const f = hjFiltroQuem, em = { vence: f(em0.vence), qualquer: f(em0.qualquer), feitas: f(em0.feitas), blocos: em0.blocos.map(g => Object.assign({}, g, { itens: f(g.itens) })) };
  const dia = diaISO(), nomeDe = i => { const g = em.blocos.find(x => noBloco(i, dia, x.bloco)); return g ? `<span class="etq">${esc(g.bloco.nome)}</span>` : ""; };
  const tudoVazio = !em0.vence.length && !em0.qualquer.length && em0.blocos.every(g => !g.itens.length) && !em0.feitas.length;
  return [
    em.vence.length ? hjSecao("vence", "Vence hoje", "vencehoje", `<div class="fichas">${em.vence.map(i => fichaItem(i, { etqExtra: nomeDe(i) })).join("")}</div>`) : "",
    `<section class="secao linha-do-tempo"><header><div class="esq"><h2>Blocos do dia</h2>${ajuda("blocohoje")}</div></header><ol class="tl">${em.blocos.map(hjBlocoNaLinha).join("")}</ol></section>`,
    hjSecao("qualquer", "Qualquer hora", "qualquerhora", (em.qualquer.length ? fichas(em.qualquer, { arrastavel: true }) : tudoVazio ? vazio(...HJ_NADA) : "") +
      linhaRapida("hoje", "Algo para fazer hoje…"), "bloco:"),
    hjFeitas(em.feitas),
  ].filter(Boolean).join("\n");
}
/* Um bloco na linha do tempo: a hora a esquerda, o nome, o estado (passou, agora, depois) e as tarefas, que se arrastam
   para outro bloco. Bloco vazio e uma linha fina (.fino), que tambem recebe a tarefa arrastada. */
function hjBlocoNaLinha(g) {
  const b = g.bloco, id = esc(b.id), agoraAqui = g.estado === "agora" ? ' <span class="marca-agora">agora</span>' : "";
  if (!g.itens.length) return `<li class="tl-bloco fino ${g.estado}" data-secao="${id}" data-solta="bloco:${id}"><span class="tl-hora mono">${esc(b.inicio)}</span>` +
    `<div class="tl-corpo"><span class="tl-nome">${esc(b.nome)}${agoraAqui}</span></div></li>`;
  return `<li class="tl-bloco ${g.estado}" data-secao="${id}" data-solta="bloco:${id}"><span class="tl-hora mono">${esc(b.inicio)}<small>${esc(b.fim)}</small></span>` +
    `<div class="tl-corpo"><span class="tl-nome">${esc(b.nome)}${agoraAqui}</span>${fichas(g.itens, { arrastavel: true })}</div></li>`;
}
function hjCorpoSemGrade(lista) {
  const f = hjFiltroQuem, vence = hjVenceHoje(lista), resto = lista.filter(i => !i.feitoEm && !vence.includes(i));
  return [
    f(vence).length ? hjSecao("vence", "Vence hoje", "vencehoje", fichas(f(vence))) : "",
    /* o convite so no dia vazio de verdade: com tudo feito, o ceu ja diz "Dia pousado" */
    hjSecao("parahoje", "Para hoje", "hoje", (f(resto).length ? fichas(f(resto)) : lista.length ? "" : vazio(...HJ_NADA)) + linhaRapida("hoje", "Algo para fazer hoje…")),
    hjFeitas(f(lista.filter(i => i.feitoEm))),
  ].filter(Boolean).join("\n");
}
function hjFeitas(feitas) {
  if (!feitas.length) return "";
  const milhas = milhasDoDia(PV.itens.values(), diaISO());
  /* a feita nao desliza: o deslizar para a direita a reabriria sem aviso (reabrir e pelo circulo) */
  return `<div class="secao" data-secao="feitas">${secaoRecolhivel("hj-feitas", `Feitas <span class="conta">${feitas.length} · +${milhas} milhas</span>`, fichas(feitas, { deslizar: false }), false, "feitashoje")}</div>`;
}

/* ---------- Montar o dia 1-3-5 ---------- */
const hjTamanho = i => (i.minutos >= 60 || (!i.minutos && i.importante && i.urgente) ? "g" : i.minutos && i.minutos <= 15 ? "p" : "m");
function abrirDia135() {
  botoesMudaram();
  abrirFolha({ dia135: true, viva: true, desenhar: hjDesenharDia135 });
}
/* A tarefa com passo aberto da o lugar ao passo da vez, com o nome dela em cima, como no Hoje; os outros passos esperam a
   vez deles (trocarMaesPelaVez, passos.js). */
function hjDesenharDia135() {
  const ms = agora(), itens = [...PV.itens.values()];
  const prox = trocarMaesPelaVez([...abertos("proximas"), ...abertos("entrada").filter(i => venceHoje(i, ms))], itens, { soLiberados: true }), hoje = prox.filter(ehDeHoje);
  const n = t => hoje.filter(i => hjTamanho(i) === t).length, dia = diaISO(), blocos = blocosDoDia(dia) || [], livre = livreNoDia(dia, ms);
  const livreTotal = livre.geral + Object.values(livre.porContexto).reduce((s, v) => s + v, 0), tarefasMin = hoje.reduce((s, i) => s + (Number(i.minutos) || 30), 0);
  const grade = `<div class="dia-bloco">${blocos.length ? `<div class="rotulo-linha"><span class="rotulo">Seu dia</span>${ajuda("grade")}</div><ul class="dia-grade mono">${blocos.map(b =>
      `<li>${esc(b.inicio)}–${esc(b.fim)} · ${esc(b.nome)} · ${fmtHoras(minDeHora(b.fim) - minDeHora(b.inicio))}</li>`).join("")}</ul>` : ""}` +
    `<p class="sub">Tarefas de hoje: ${fmtHoras(tarefasMin)} · Livre nos blocos de tarefas: ${fmtHoras(livreTotal)}</p>` +
    (typeof abrirGrade === "function" ? '<button type="button" class="bt leve" data-acao="grade-abrir">Editar a grade</button>' : "") +
    (tarefasMin > livreTotal ? '<div class="aviso">Passa do tempo livre: o que sobrar não cabe nos blocos de hoje.</div>' : "") + "</div>";
  const grupo = (t, nome, teto) => {
    const l = prox.filter(i => hjTamanho(i) === t);
    return `<div class="dia-bloco"><div class="rotulo-linha"><span class="rotulo">${nome}</span><span class="dia-conta mono">${n(t)}/${teto}</span></div>` +
      `<div class="fichas">${l.map(hjLinhaDoDia135).join("") || '<p class="sub">Nenhuma deste tamanho.</p>'}</div></div>`;
  };
  return cabecalhoFolha("Montar o dia", "dia135") + '<p class="sub">Toque na estrela para escolher. O tamanho vem dos minutos estimados de cada ação.</p>' + grade +
    grupo("g", "1 grande (1 hora ou mais)", 1) + grupo("m", "3 médias", 3) + grupo("p", "5 pequenas (até 15 min)", 5) +
    rodape(`${ajuda("sapo")}<button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>`);
}
function hjLinhaDoDia135(i) {
  const id = esc(i.id), marcada = marcadaParaHoje(i);
  return `<div class="ficha dia-linha${i.sapo ? " sapo" : ""}"><button type="button" class="caixa" data-acao="dia-alternar" data-id="${id}" aria-pressed="${marcada}" aria-label="Pôr ou tirar de hoje">${ICO.estrela}</button>` +
    `<button type="button" class="corpo" data-acao="dia-alternar" data-id="${id}" aria-label="Pôr ou tirar de hoje: ${esc(i.titulo)}">${linhaDaMae(i)}<span class="titulo">${esc(i.titulo) || '<span class="apagado">(sem título)</span>'}</span><span class="meta">${etiquetas(i)}</span></button>` +
    `<button type="button" class="dia-sapo" data-acao="dia-sapo" data-id="${id}" aria-pressed="${!!i.sapo}" title="Sapo do dia">SAPO</button></div>`;
}
/* Estrela ou sapo pela folha: grava, refaz a tela e a folha, e trava o toque duplo (o segundo desfaria o primeiro). */
function hjNoDia135(fn, id) {
  if (toqueRepetido()) return;
  fn(id);
  botoesMudaram();
  desenhar();
  if (folhaAtual && folhaAtual.dia135) redesenharFolha("#nenhum");
}

/* ---------- o congestionamento ---------- */
function abrirCongestionamento() {
  const K = { id: null, modo: null };
  botoesMudaram();
  abrirFolha({ K, desenhar: () => hjDesenharCongestionamento(K) });
}
function hjDesenharCongestionamento(K) {
  const c = congestionamento(agora()), cab = cabecalhoFolha("Congestionamento", "congestionamento");
  if (!c) return cab + vazio("Pista livre", "Os prazos voltaram a caber no tempo livre.");
  const painel = i => {
    if (K.id !== i.id) return "";
    const id = esc(i.id);
    if (K.modo === "adiar") return `<div class="cg-painel">${campo("Novo prazo", `<input type="date" id="cg-data" value="${esc(diaDoPrazo(i))}">`)}<button type="button" class="bt forte" data-acao="hj-cg-adiar" data-id="${id}">Salvar</button></div>`;
    if (K.modo === "delegar") return `<div class="cg-painel">${campo("De quem você espera", '<input type="text" id="cg-quem" data-foco autocomplete="off">')}<button type="button" class="bt forte" data-acao="hj-cg-delegar" data-id="${id}">Delegar</button></div>`;
    if (K.modo === "desistir") return `<div class="av-botoes"><button type="button" class="bt" data-acao="hj-cg-umdia" data-id="${id}">Um dia</button><button type="button" class="bt perigo" data-acao="hj-cg-lixo" data-id="${id}">Lixo</button></div>`;
    return "";
  };
  const botao = (i, modo, nome) => `<button type="button" class="pilula" data-acao="hj-cg-painel" data-id="${esc(i.id)}" data-modo="${modo}" aria-pressed="${K.id === i.id && K.modo === modo}">${nome}</button>`;
  return cab + `<p class="sub">${esc(textoDoCongestionamento(c))}</p><div class="fichas">${c.itens.map(i => `<div class="cartao cg-item"><span class="titulo">${esc(i.titulo) || "(sem título)"}</span>
    <span class="meta"><span class="etq">${i.minutos ? fmtHoras(i.minutos) : "sem estimativa"}</span><span class="etq mag">prazo ${esc(nomeDoDia(diaDoPrazo(i)))}</span></span>
    <div class="trilho" role="group" aria-label="O que fazer">${botao(i, "adiar", "Adiar o prazo")}${botao(i, "delegar", "Delegar")}${botao(i, "desistir", "Desistir")}</div>${painel(i)}</div>`).join("")}</div>`;
}
/* A folha se refaz depois de cada saida: a tarefa sai da lista, a conta muda e, se fechou, a pista esta livre. */
function hjRefazerCongestionamento() {
  botoesMudaram();
  if (folhaAtual && folhaAtual.K) folhaAtual.K.id = folhaAtual.K.modo = null;
  if (!congestionamento(agora())) { if (folhaAtual && folhaAtual.K) fecharFolha(); else desenhar(); brinde("Pista livre."); return; }
  desenhar();
  redesenharFolha("#nenhum");
}
/* A folha e velha: a tarefa pode ter sido concluida ou apagada em outro aparelho. */
function hjAbertaNoCongestionamento(id) {
  const it = acharItem(id);
  if (it && !it.feitoEm && ATIVAS.includes(it.lista)) return it;
  hjRefazerCongestionamento();
  brinde(it && it.feitoEm ? "Essa tarefa já foi concluída." : "Essa tarefa não existe mais.");
  return null;
}
function hjMexerNoCongestionamento(id, mudou) {
  if (toqueRepetido()) return false;
  const it = hjAbertaNoCongestionamento(id);
  if (!it) return false;
  Banco.item(Object.assign(copia(it), mudou));
  return true;
}

/* ---------- revisao (a guiada e da Task 13) ---------- */
function abrirRevisao() {
  if (typeof revAbrir === "function") return revAbrir();
  brinde("Revisão guiada chega em breve.");
}

/* ---------- concluir na lista: a linha sai deslizando ---------- */
/* O concluir e o da ficha.js (grava, brinda, celebra, pousa o dia): ele e chamado uma vez, com o mesmo argumento. Aqui so
   entra a saida: a linha que estava na lista volta por um instante como um fantasma no mesmo lugar, desliza para a
   direita e o envoltorio encolhe (max-height, nunca na ficha). Com movimento reduzido, nada: a lista ja esta certa. */
const hjConcluirDaFicha = ACOES.concluir;
async function hjConcluir(d, bt) {
  const id = d && d.id, antes = id ? acharItem(id) : null;
  const foto = antes && !antes.feitoEm && T.rota === "hoje" && !reduzMovimento() ? hjFotoDaLinha(id) : null;
  const r = await hjConcluirDaFicha(d, bt);
  const depois = foto ? acharItem(id) : null;
  if (depois && depois.feitoEm) hjFantasma(foto);
  return r;
}
/* A linha nas listas do Hoje (nao a do cartao Agora): o html, a secao, a linha de cima e a altura. */
function hjFotoDaLinha(id) {
  const palco = document.getElementById("palco");
  if (!palco || !palco.querySelectorAll) return null;
  const el = [...palco.querySelectorAll("[data-secao] .ficha[data-id]")].find(f => f.dataset.id === id);
  if (!el) return null;
  const irmaos = [...el.parentNode.children], k = irmaos.indexOf(el), antes = k > 0 ? irmaos[k - 1] : null;
  return { html: el.outerHTML, secao: el.closest("[data-secao]").dataset.secao, antes: antes && antes.dataset ? antes.dataset.id || null : null, altura: el.offsetHeight };
}
function hjFantasma(foto) {
  const palco = document.getElementById("palco"), secao = palco && [...palco.querySelectorAll("[data-secao]")].find(s => s.dataset.secao === foto.secao);
  if (!secao) return;
  const lista = secao.querySelector(".fichas"), g = document.createElement("div");
  g.className = "hj-saindo";
  g.setAttribute("aria-hidden", "true");
  g.inert = true;
  g.innerHTML = foto.html;
  const f = g.firstElementChild;
  if (f) for (const a of ["style", "data-id", "data-deslizar", "data-arrasta"]) f.removeAttribute(a);  // sem nome de transicao, sem gesto
  for (const el of g.querySelectorAll("[data-id], [data-acao]")) { el.removeAttribute("data-id"); el.removeAttribute("data-acao"); }  // e ninguem o acha
  g.style.maxHeight = foto.altura + "px";
  if (lista) {
    const ref = foto.antes ? [...lista.children].find(c => c.dataset && c.dataset.id === foto.antes) : null;
    lista.insertBefore(g, ref ? ref.nextSibling : lista.firstChild);
  } else (secao.querySelector(".tl-corpo") || secao).appendChild(g);
  void g.offsetHeight;  // o tamanho de partida vale antes de encolher
  g.classList.add("saindo");
  if (f) f.classList.add("feita");
  setTimeout(() => g.remove(), 300);
}

/* ---------- o relogio de 30 s: redesenha so quando um sinal do relogio mudou ---------- */
let hjRelogio = 0, hjMarcaVista = "";
function hjLigarRelogio() { if (!hjRelogio) hjRelogio = setTimeout(hjConferirHorarios, 30000); }
function hjConferirHorarios() {
  clearTimeout(hjRelogio);
  hjRelogio = 0;
  if (T.rota !== "hoje" || !PV.pronto) return;  // fora do Hoje para; o proximo desenho do Hoje religa
  hjLigarRelogio();
  if ((T.subs.hoje !== "hoje" && T.subs.hoje !== "agora") || folhaAtual || $("#visor") || document.visibilityState !== "visible") return;
  const ativo = document.activeElement;
  if (ativo && /^(INPUT|TEXTAREA|SELECT)$/.test(ativo.tagName)) return;  // nunca no meio do que ele escreve
  if (marcaDosHorarios() !== hjMarcaVista) desenhar();
}

registrarTela("hoje", telaHoje);
registrarAba("hoje", "Hoje", ICO.hoje, 1);
registrarAcoes({
  concluir: hjConcluir,
  seg(d) { T.subs.hoje = HJ_SEGMENTOS.some(([v]) => v === d.seg) ? d.seg : "hoje"; desenhar(); },
  /* o cartao Agora */
  "agora-fazer"(d) { hjFazerAgora(d.id); },
  "agora-trocar"() { if (!toqueRepetido()) abrirTorre(); },
  "agora-proximo"() { hjProximaMissao(); },
  "agora-dias"() { if (!toqueRepetido()) hjTrocarDeFila("dias"); },
  "agora-recomecar"() { if (!toqueRepetido()) hjTrocarDeFila("hoje"); },
  "agora-adiar"(d) { if (!toqueRepetido() && d.id) abrirQuando(d.id); },
  /* a torre */
  torre() { if (!toqueRepetido()) abrirTorre(); },
  "torre-local"(d) { T.torre.ctx = ctxVivo(String(d.c || "")); hjMudouAMissao(); },
  "torre-min"(d) { T.torre.min = hjTempoValido(d.min); hjMudouAMissao(); },
  "torre-fila"(d) { T.torre.id = String(d.id || ""); hjMudouAMissao(true); },
  "torre-mais"() { const f = folhaAtual && folhaAtual.torre; if (f) { f.n += 5; redesenharFolha("#nenhum"); } },
  "torre-ir"(d) { hjFazerAgora(d.id); },
  /* Quem faz: um filtro so, no Hoje, no cartao e na torre */
  "hj-quem"(d) { T.quem = d.q === "ia" || d.q === "eu" ? d.q : ""; hjMudouAMissao(); },
  /* Montar o dia */
  dia135() { if (!toqueRepetido()) abrirDia135(); },
  "dia-alternar"(d) { hjNoDia135(alternarHoje, d.id); },
  "dia-sapo"(d) { hjNoDia135(alternarSapo, d.id); },
  /* nao confirmadas */
  "hj-aviso-resp"(d) {
    if (toqueRepetido() || !["feito", "adiado", "visto"].includes(d.r) || (d.r === "adiado" && !["10", "60", "amanha"].includes(d.o))) return;
    hjResponderAviso(d.id, d.r, d.o);
  },
  "hj-aviso-adiar"(d) { if (toqueRepetido()) return; hjAdiandoAviso = hjAdiandoAviso === d.id ? null : d.id; botoesMudaram(); desenhar(); },
  "hj-aviso-horario"(d) { if (toqueRepetido()) return; hjAdiandoAviso = null; abrirQuando(d.id); },
  /* congestionamento */
  congestionamento() { if (!toqueRepetido()) abrirCongestionamento(); },
  "hj-cg-painel"(d) {
    const K = folhaAtual && folhaAtual.K;
    if (!K) return;
    if (K.id === d.id && K.modo === d.modo) K.id = K.modo = null; else { K.id = d.id; K.modo = d.modo; }
    redesenharFolha(K.modo === "delegar" ? "#cg-quem" : "#nenhum");
  },
  "hj-cg-adiar"(d) {
    const dia = valor("#cg-data");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return brinde("Escolha a nova data do prazo.");
    const it = acharItem(d.id), hora = it && String(it.prazo || "").length > 10 ? String(it.prazo).slice(10) : "";
    if (hjMexerNoCongestionamento(d.id, { prazo: dia + hora })) hjRefazerCongestionamento();
  },
  "hj-cg-delegar"(d) {
    const quem = String(valor("#cg-quem") || "").trim();
    if (!quem) return brinde("Escreva de quem você espera.");
    if (hjMexerNoCongestionamento(d.id, { lista: "aguardando", quem })) hjRefazerCongestionamento();
  },
  "hj-cg-umdia"(d) { if (hjMexerNoCongestionamento(d.id, { lista: "umdia" })) hjRefazerCongestionamento(); },
  "hj-cg-lixo"(d) { if (toqueRepetido() || !hjAbertaNoCongestionamento(d.id)) return; fxMandarParaOLixo(d.id); hjRefazerCongestionamento(); },
  /* revisao */
  revisao() { if (!toqueRepetido()) abrirRevisao(); },
});
registrarForms({
  /* a linha rapida: uma tarefa para hoje */
  hoje(form) {
    const el = form && form.querySelector ? form.querySelector('[name="t"]') : null, t = el ? String(el.value || "").trim() : "";
    if (!t) return;
    el.value = "";
    Banco.item(novoItem({ titulo: t, lista: "proximas", hoje: diaISO() }));
    if (T.quem === "ia") brinde("Criada. Está escondida pelo filtro Com IA.");
  },
});

/* os seletores do cartao Agora (so eles: pelo id) */
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("change", ev => hjEscolheuNoCartao(ev.target));

"use strict";
/* telas-semana.js: os segmentos Amanha e Semana da aba Hoje (o telas-hoje.js chama semTelaAmanha e semTelaSemana).
   Amanha e a mesma estrutura do Hoje para o dia seguinte: a linha do tempo dos blocos da grade de amanha, Qualquer
   hora e a linha rapida (que cria com o dia de amanha). Semana e sete dias de hoje a +6, cada um com a contagem e os
   minutos contra o tempo livre da grade (ambar quando nao cabe); tocar num dia abre a lista dele, com Mover para outro
   dia; abaixo, Sem dia: as proximas sem data, pelos pontos, cada uma com Pôr em… As regras moram no semana.js.
   Nada aqui e gravado a nao ser pelo Banco.item, e o aviso so vem depois que a gravacao foi feita. */

const SEM_ABREV = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const SEM_MAXIMO_SEM_DIA = 20;
/* a tarefa cujo "Pôr em…" esta aberto na Semana */
let semPorId = null;


/* ---------- nomes ---------- */
const semData = dia => { const [, m, d] = String(dia).split("-"); return `${d}/${m}`; };
/* "seg 14/12", "Hoje", "Amanhã": o rotulo de um dia nos botoes */
function semRotulo(dia, agoraMs) {
  const hoje = diaDeAgora(agoraMs);
  if (dia === hoje) return "Hoje";
  if (dia === diaMais(agoraMs, 1)) return "Amanhã";
  return `${SEM_ABREV[dataLocal(dia).getDay()]} ${semData(dia)}`;
}
function semDataPorExtenso(dia) {
  const d = dataLocal(dia);
  return `${DIAS_DA_SEMANA[d.getDay()]}, ${d.getDate()} de ${HJ_MESES[d.getMonth()]}`;
}
const semSecao = (id, titulo, chave, corpo, zona) => `<section class="secao" data-secao="${id}"${zona != null ? ` data-solta="${zona}"` : ""}>` +
  `<header><div class="esq"><h2>${titulo}</h2>${chave ? ajuda(chave) : ""}</div></header>${corpo}</section>`;
/* a conta do dia como etiqueta: ambar quando as tarefas passam do tempo livre */
const semEtqCarga = (c, curta) => `<span class="etq${c.lotado ? " amb" : ""}">${fmtHoras(c.minutos)} de ${fmtHoras(c.livre)}${c.lotado && !curta ? " · não cabe" : ""}</span>`;

/* ---------- Amanha ---------- */
/* Amanha segue a regra do Hoje para os passos: a tarefa com passo aberto da o lugar ao passo da vez, com o nome dela em
   cima (semTarefasDoDia com os passos). */
function semTelaAmanha() {
  const ms = agora(), dia = diaMais(ms, 1), lista = semTarefasDoDia(PV.itens.values(), dia, ms, true), carga = semCargaDoDia(dia, ms, true), bs = blocosDoDia(dia);
  const cab = `<section class="cartao sem-cab"><div class="rotulo-linha"><span class="rotulo">Amanhã</span>${ajuda("amanha")}</div>` +
    `<h2 class="sem-data">${semDataPorExtenso(dia)}</h2><div class="meta">${semEtqCarga(carga)}<span class="etq">${plural(lista.length, "tarefa", "tarefas")}</span></div></section>`;
  const rapida = linhaRapida("amanha", "Algo para fazer amanhã…"), nada = vazio("Nada marcado para amanhã", "Escreva aqui embaixo ou arraste uma tarefa de Hoje.");
  const rota = rotinaDoDia(dia), aviso = rota ? `<p class="sub">Rotina de amanhã: ${esc(rota.nome || "sem nome")}.</p>` : "";
  if (!bs) return cab + aviso + semSecao("amanha", "Para amanhã", "amanha", (lista.length ? fichas(lista, { modo: "simples", arrastavel: true }) : nada) + rapida, `blocodia:${dia}:`);
  const blocos = bs.map(b => ({ bloco: b, itens: lista.filter(i => noBloco(i, dia, b)) })), qualquer = lista.filter(i => !blocos.some(g => g.itens.includes(i)));
  return [cab + aviso,
    `<section class="secao linha-do-tempo"><header><div class="esq"><h2>Blocos de amanhã</h2>${ajuda("amanha")}</div></header><ol class="tl">${blocos.map(g => semBlocoNaLinha(g, dia)).join("")}</ol></section>`,
    semSecao("qualquer", "Qualquer hora", "amanha", (qualquer.length ? fichas(qualquer, { modo: "simples", arrastavel: true }) : lista.length ? "" : nada) + rapida, `blocodia:${dia}:`),
  ].join("\n");
}
/* Um bloco de amanha na linha do tempo; solta aqui = bloco + dia de amanha (semSoltarNoBloco). Vazio e uma linha fina. */
function semBlocoNaLinha(g, dia) {
  const b = g.bloco, id = esc(b.id), zona = `data-secao="${id}" data-solta="blocodia:${dia}:${id}"`;
  if (!g.itens.length) return `<li class="tl-bloco fino depois" ${zona}><span class="tl-hora mono">${esc(b.inicio)}</span><div class="tl-corpo"><span class="tl-nome">${esc(b.nome)}</span></div></li>`;
  return `<li class="tl-bloco depois" ${zona}><span class="tl-hora mono">${esc(b.inicio)}<small>${esc(b.fim)}</small></span>` +
    `<div class="tl-corpo"><span class="tl-nome">${esc(b.nome)}</span>${fichas(g.itens, { modo: "simples", arrastavel: true })}</div></li>`;
}

/* ---------- Semana ---------- */
function semTelaSemana() {
  const ms = agora(), dias = semDiasDaSemana(ms), todas = [...PV.itens.values()];
  const cab = `<section class="cartao sem-cab"><div class="rotulo-linha"><span class="rotulo">Próximos 7 dias</span>${ajuda("semana")}</div>` +
    `<p class="sub">Toque num dia para ver a lista dele e mover tarefas. Âmbar: as tarefas passam do tempo livre.</p></section>`;
  return cab + `<div class="sem-grade">${dias.map(d => semColuna(d, ms)).join("")}</div>` + semSecaoSemDia(semSemDia(todas, ms), dias, ms);
}
function semColuna(dia, ms) {
  const n = semTarefasDoDia(PV.itens.values(), dia, ms).length, c = semCargaDoDia(dia, ms), pct = c.livre ? Math.min(100, Math.round(c.minutos / c.livre * 100)) : c.minutos ? 100 : 0;
  const nome = SEM_ABREV[dataLocal(dia).getDay()], conta = n ? plural(n, "tarefa", "tarefas") : "livre";
  const rotulo = `${semRotulo(dia, ms)}: ${conta}, ${fmtHoras(c.minutos)} de ${fmtHoras(c.livre)} livres${c.lotado ? ", não cabe" : ""}. Abrir o dia`;
  return `<button type="button" class="sem-dia${dia === diaDeAgora(ms) ? " hoje" : ""}${c.lotado ? " lotado" : ""}" data-acao="sem-dia" data-dia="${dia}" aria-label="${esc(rotulo)}">` +
    `<span class="sem-nome"><b>${nome}</b><small>${semData(dia)}</small></span>` +
    `<span class="sem-meio"><span class="sem-n">${conta}${c.lotado ? " · não cabe" : ""}</span><span class="sem-barra" aria-hidden="true"><i style="width:${pct}%"></i></span></span>${semEtqCarga(c, true)}</button>`;
}
function semSecaoSemDia(lista, dias, ms) {
  const mostra = lista.slice(0, SEM_MAXIMO_SEM_DIA);
  const corpo = mostra.length ? mostra.map(i => semLinhaSemDia(i, dias, ms)).join("") + (lista.length > mostra.length ? `<p class="sub">E mais ${lista.length - mostra.length} nas Ações.</p>` : "")
    : vazio("Tudo com dia", "Toda próxima ação já tem um dia ou uma estrela.");
  return `<section class="secao" data-secao="semdia"><header><div class="esq"><h2>Sem dia</h2>${ajuda("semdia")}<span class="conta mono">${lista.length}</span></div></header>${corpo}</section>`;
}
/* a ficha e, embaixo, Pôr em… (que abre os sete dias da semana) */
function semLinhaSemDia(i, dias, ms) {
  const id = esc(i.id), aberto = semPorId === i.id;
  return `<div class="sem-tarefa">${fichaItem(i, { modo: "simples" })}<div class="sem-acoes"><button type="button" class="bt leve" data-acao="sem-por-em" data-id="${id}" aria-expanded="${aberto}">Pôr em…</button></div>` +
    (aberto ? semPilulasDeDias("sem-por-em", id, dias, ms, "Pôr em") : "") + "</div>";
}
/* um botao por dia; `acao` recebe data-id e data-para */
const semPilulasDeDias = (acao, id, dias, ms, rotulo) => `<div class="sem-pilulas" role="group" aria-label="${rotulo}">` +
  dias.map(d => `<button type="button" class="pilula" data-acao="${acao}" data-id="${id}" data-para="${d}">${semRotulo(d, ms)}</button>`).join("") + "</div>";

/* ---------- a folha de um dia ---------- */
function semAbrirDia(diaISO) {
  const dia = String(diaISO || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return;
  botoesMudaram();
  const S = { dia, mover: null };
  abrirFolha({ sem: S, viva: true, desenhar: () => semDesenharDia(S) });
}
function semDesenharDia(S) {
  const ms = agora(), lista = semTarefasDoDia(PV.itens.values(), S.dia, ms), c = semCargaDoDia(S.dia, ms);
  const outros = semDiasDaSemana(ms).filter(d => d !== S.dia);
  const linha = i => {
    const id = esc(i.id), aberto = S.mover === i.id;
    return `<div class="sem-tarefa">${fichaItem(i, { modo: "simples", deslizar: false })}<div class="sem-acoes"><button type="button" class="bt leve" data-acao="sem-mover" data-id="${id}" aria-expanded="${aberto}">Mover para outro dia</button></div>` +
      (aberto ? semPilulasDeDias("sem-mover", id, outros, ms, "Mover para") : "") + "</div>";
  };
  return cabecalhoFolha(semDataPorExtenso(S.dia), "semana") +
    `<div class="meta sem-resumo">${semEtqCarga(c)}<span class="etq">${plural(lista.length, "tarefa", "tarefas")}</span></div>` +
    (lista.length ? `<div class="sem-lista">${lista.map(linha).join("")}</div>` : vazio("Dia livre", "Nada marcado para este dia.")) +
    rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>');
}

/* ---------- gravar ---------- */
/* Leva a tarefa para um dia da semana; o brinde (com Desfazer) so aparece depois que o Banco gravou. */
function semMover(id, para) {
  const ms = agora(), vivo = acharItem(id);
  if (!vivo || !semAberta(vivo) || !semDiasDaSemana(ms).includes(para)) return false;
  const antes = copia(vivo);
  if (!ftGravarMudanca(id, semMoverParaDia(vivo, para, ms))) return false;
  botoesMudaram();
  semPorId = null;
  const S = folhaAtual && folhaAtual.sem;
  if (S) S.mover = null;
  brinde(`Movida para ${nomeDoDia(para)}`, () => Banco.item(antes, { porAdiar: !!antes.quando }));
  desenhar();
  if (S) redesenharFolha("#nenhum");
  return true;
}
/* Soltou uma tarefa num bloco de outro dia (arrastar.js): grava o bloco e o dia; "" = Qualquer hora desse dia.
   Com horario marcado o horario manda: recusa e nao grava. */
function semSoltarNoBloco(id, dia, blocoId) {
  const it = PV.itens.get(id);
  if (!it || it.feitoEm) return desenhar();
  if (it.quando) { brinde("Tem horário marcado. Mude o horário na ficha"); return; }
  if (blocoId && !(blocosDoDia(dia) || []).some(b => b.id === blocoId)) return desenhar();
  const campos = { bloco: blocoId ? { dia, id: blocoId } : null, hoje: dia, dia };
  if (!Object.keys(campos).some(k => JSON.stringify(campos[k]) !== JSON.stringify(it[k] == null ? null : it[k]))) return;
  ftGravarMudanca(id, campos);
  botoesMudaram();
  desenhar();
}

registrarAcoes({
  "sem-dia"(d) { if (!toqueRepetido()) semAbrirDia(d.dia); },
  /* sem `para` abre ou fecha os dias da tarefa; com `para` grava */
  "sem-mover"(d) {
    if (toqueRepetido()) return;
    const S = folhaAtual && folhaAtual.sem;
    if (!S || !d.id) return;
    if (!d.para) { botoesMudaram(); S.mover = S.mover === d.id ? null : d.id; redesenharFolha("#nenhum"); return; }
    semMover(d.id, d.para);
  },
  "sem-por-em"(d) {
    if (toqueRepetido() || !d.id) return;
    if (!d.para) { botoesMudaram(); semPorId = semPorId === d.id ? null : d.id; desenhar(); return; }
    semMover(d.id, d.para);
  },
});
registrarForms({
  /* a linha rapida de Amanha: uma tarefa com o dia de amanha */
  amanha(form) {
    const el = form && form.querySelector ? form.querySelector('[name="t"]') : null, t = el ? String(el.value || "").trim() : "";
    if (!t) return;
    el.value = "";
    Banco.item(novoItem({ titulo: t, lista: "proximas", dia: diaMais(agora(), 1) }));
  },
});

"use strict";
/* telas-agenda.js: Hoje › Agenda, um calendario so para olhar, como o do Google: a semana (domingo a sabado, as horas das 6
   as 23, com a faixa "dia inteiro" em cima) ou o mes. Os registros sao os de sempre (lembrete, dia, estrela, bloco e
   prazo): nada aqui grava e nada se arrasta; tocar num item abre a ficha dele (data-acao="editar", ficha.js). O estado da
   sessao (T.agenda = { modo, inicio, filtros }) nunca vai para o banco nem para o historico, como os segmentos do Hoje.
   - eventosDaAgenda: os eventos de um periodo (conta pura), lidos so dos itens recebidos (a tela passa PV.itens: o arquivo
     nao e buscado). A mae com passo aberto da o lugar ao passo da vez (maesComPassoAberto e passoDaVez, a regra de
     trocarMaesPelaVez, passos.js), com o nome dela em cima; o prazo e o lembrete dela ficam com ela.
   - agFaixas: os eventos com hora de um dia, presos entre 06:00 e 24:00 e com a altura minima do toque (44 px); os que se
     cruzam dividem a largura da coluna em faixas. No celular estreito a coluna do dia com faixas alarga (46 px por faixa)
     e a grade rola de lado: todo item continua com 44 px de toque.
   O telas-hoje.js chama telaAgenda quando o segmento e "agenda". Todo texto do usuario passa por esc(). */

const AG_MODOS = [["semana", "Semana"], ["mes", "Mês"]];
const AG_FILTROS = [["lembretes", "Lembretes"], ["dia", "Tarefas do dia"], ["prazos", "Prazos"], ["blocos", "Blocos da grade"]];
/* as listas que entram: as de tarefa e o feito que ficou na memoria (o lixo, a referencia, o passo de plano e a origem nao) */
const AG_LISTAS = ["entrada", "proximas", "aguardando", "umdia", "feito"];
const AG_DE = 6 * 60, AG_ATE = 24 * 60;  // a grade da semana: de 06:00 a 24:00 (as horas 6 a 23)
const AG_HORA_PX = 48;                   // px por hora: o mesmo --ag-hora do estilo.css
const AG_MIN_VISTO = 55;                 // 55 min = 44 px: a altura minima de um item da grade (o toque)
const AG_LARGURA = 46;                   // px por faixa na coluna do dia (44 de toque + a borda)
const AG_LEMBRETE_MIN = 30;              // o lembrete sem minutos ocupa meia hora
const AG_MES_MAX = 3;                    // itens por dia no mes; o resto vira "+N"
const AG_DATA = /^\d{4}-\d{2}-\d{2}$/;
const AG_TIPOS = ["prazo", "dia", "bloco", "lembrete"];  // a ordem na faixa de cima e no mes

registrarAjuda({
  agenda: ["Agenda", "Um calendário só para olhar, como o do Google: nada aqui muda as suas tarefas, e tocar num item abre a ficha dele. Os filtros escolhem o que aparece: Lembretes (o que tem hora), Tarefas do dia (dia marcado ou estrela: na faixa de cima, ou no horário do bloco em que a tarefa foi posta), Prazos (a marca \"vence\" no dia do prazo) e Blocos da grade (só na Semana: o fundo com os blocos do dia; as tarefas postas neles continuam, com Tarefas do dia). No Mês, toque num dia para abrir a semana dele. Os itens sem horário ficam recolhidos em até 2 linhas por dia: toque em +N para ver todos e em ▴ para recolher."],
  agendamodo: ["Semana ou mês", "Veja a semana de domingo a sábado, hora a hora, ou o mês inteiro. As setas andam uma semana ou um mês e Hoje volta para o período de hoje. Na semana, dois itens no mesmo horário ficam lado a lado. Isto só muda a tela: nada é gravado."],
});

/* ---------- datas ---------- */
/* o dia + n dias, do meio-dia (a virada do horario de verao nao pula nem repete dia) */
const agDia = (dia, n) => diaMais(dataLocal(dia).getTime() + 12 * 36e5, n);
const agDomingo = dia => agDia(dia, -dataLocal(dia).getDay());
const agPrimeiro = dia => String(dia).slice(0, 8) + "01";
const agSomarMes = (dia, n) => { const d = dataLocal(dia); return diaISO(new Date(d.getFullYear(), d.getMonth() + n, 1, 12)); };
const agHoraMin = min => dois(Math.floor(min / 60)) + ":" + dois(min % 60);
/* minutos -> px da grade, e a fracao -> porcentagem, sem o ruido da conta em ponto flutuante */
const agPx = min => Math.round(min * AG_HORA_PX / 6) / 10;
const agPct = frac => Number((frac * 100).toFixed(3));

/* ---------- os eventos (conta pura) ---------- */
/* itens: qualquer iteravel de itens. diaIni e diaFim: "AAAA-MM-DD", inclusive. filtros: { lembretes, dia, prazos, blocos }
   (o que faltar vale true; o filtro blocos e so o fundo da semana: nao tira evento). Devolve [{ id, tipo, dia, ini?, fim?,
   titulo, feito, mae?, bloco? }], na ordem do dia:
   - lembrete: o `quando`, no horario, com a duracao de `minutos` (ou 30), ate 24:00 no maximo;
   - prazo: a marca "vence" no dia do prazo, sempre do proprio item;
   - bloco: a tarefa sem horario posta num bloco ({ id, dia }) entra no horario do bloco (blocosDoDia); bloco que saiu da
     grade fica sem hora, na faixa de cima. E uma Tarefa do dia (o filtro dia): o bloco poe a estrela ou o dia no mesmo dia;
   - dia: o dia marcado ou a estrela de hoje ou do futuro (a estrela velha nao), sem hora; num dia em que quem aparece tem
     hora (o lembrete dele, ou o bloco em que ele entra), ele aparece so no horario. A hora so da mae (o lembrete dela) nao
     tira o passo da vez do dia dela.
   O bloco, o dia e a estrela da mae com passo aberto vao para o passo da vez dela (com mae: o nome dela); o passo com data
   propria aparece como qualquer tarefa. A feita vem com feito: true; a repeticao so com as ocorrencias que ja sao itens. */
function eventosDaAgenda(itens, diaIni, diaFim, filtros, agoraMs = agora()) {
  const f = Object.assign({ lembretes: true, dia: true, prazos: true, blocos: true }, filtros || {});
  const todos = [...itens].filter(Boolean), porId = new Map(todos.map(i => [i.id, i])), maes = maesComPassoAberto(todos), vez = new Map();
  const hoje = diaDeAgora(agoraMs), dentro = d => !!d && d >= diaIni && d <= diaFim, vistos = new Set(), out = [];
  const daVez = id => { if (!vez.has(id)) vez.set(id, passoDaVez(id, todos)); return vez.get(id); };
  /* o dia em que o item tem hora: o do lembrete; sem lembrete, o do bloco */
  const diaComHora = x => (x.quando ? String(x.quando).slice(0, 10) : x.bloco && x.bloco.dia ? String(x.bloco.dia) : "");
  /* o dia do bloco de i, que entra no horario (sem lembrete): o lugar de quem aparece por i (ele ou o passo da vez) */
  const diaDoBloco = i => (!i.quando && i.bloco && i.bloco.dia ? String(i.bloco.dia) : "");
  const por = (x, tipo, dia, mais = {}) => {
    const chave = [tipo, x.id, dia, mais.ini || ""].join("|");
    if (vistos.has(chave)) return;
    vistos.add(chave);
    const mae = x.pai ? porId.get(x.pai) : null;
    out.push(Object.assign({ id: x.id, tipo, dia }, mais, { titulo: String(x.titulo || ""), feito: !!x.feitoEm },
      mae && mae.lista !== "lixo" ? { mae: String(mae.titulo || "") } : {}));
  };
  for (const i of todos) {
    if (!AG_LISTAS.includes(i.lista)) continue;
    if (f.lembretes && i.quando && dentro(String(i.quando).slice(0, 10))) {
      const ini = horaDoQuando(i.quando), dur = Number(i.minutos) > 0 ? Number(i.minutos) : AG_LEMBRETE_MIN;
      por(i, "lembrete", String(i.quando).slice(0, 10), { ini: agHoraMin(minDeHora(ini)), fim: agHoraMin(Math.min(AG_ATE, minDeHora(ini) + dur)) });
    }
    if (f.prazos && dentro(diaDoPrazo(i))) por(i, "prazo", diaDoPrazo(i));
    /* o lugar no tempo sem hora (bloco, dia, estrela): o da mae com passo aberto e do passo da vez */
    const x = maes.has(i.id) ? daVez(i.id) : i;
    if (!x || !f.dia) continue;  // o bloco e o dia sao Tarefas do dia; o filtro blocos so tira o fundo (agTelaSemana)
    if (dentro(diaDoBloco(i))) {
      const b = (blocosDoDia(i.bloco.dia) || []).find(y => y.id === i.bloco.id);
      por(x, "bloco", diaDoBloco(i), b ? { ini: agHoraMin(minDeHora(b.inicio)), fim: agHoraMin(minDeHora(b.fim)), bloco: String(b.nome || "") } : {});
    }
    /* os dias em que quem aparece ja tem hora: os dele, e o bloco de i que ele herdou; nunca o lembrete so da mae */
    const comHora = new Set([diaComHora(x), diaDoBloco(i)]);
    for (const dia of new Set([i.dia, i.hoje && i.hoje >= hoje ? i.hoje : null])) if (dentro(dia) && !comHora.has(dia)) por(x, "dia", dia);
  }
  return out.sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0) || (!!a.ini - !!b.ini) || String(a.ini || "").localeCompare(String(b.ini || "")) ||
    (AG_TIPOS.indexOf(a.tipo) - AG_TIPOS.indexOf(b.tipo)) || (a.feito - b.feito) || String(a.fim || "").localeCompare(String(b.fim || "")) ||
    a.titulo.localeCompare(b.titulo) || String(a.id).localeCompare(String(b.id)));
}

/* As faixas de um dia (conta pura): os eventos com ini/fim "HH:MM" voltam como copias com `de` e `ate` (minutos na grade,
   presos entre 06:00 e 24:00, com pelo menos AG_MIN_VISTO de altura: o horario de verdade continua em ini) e `faixa`/
   `faixas`: os que se cruzam (direta ou indiretamente) dividem a coluna em `faixas` partes, e cada um fica na primeira
   faixa livre. Ninguem cobre ninguem e nada some. */
function agFaixas(eventos) {
  const l = eventos.map(e => {
    const ini = minDeHora(e.ini), fim = Math.max(ini, e.fim ? minDeHora(e.fim) : ini);
    const de = Math.max(AG_DE, Math.min(ini, AG_ATE - AG_MIN_VISTO));
    return Object.assign({}, e, { de, ate: Math.min(AG_ATE, Math.max(fim, de + AG_MIN_VISTO)) });
  }).sort((a, b) => a.de - b.de || b.ate - a.ate);
  let grupo = [], fimDoGrupo = -1;
  const fechar = () => { const n = 1 + Math.max(...grupo.map(e => e.faixa)); for (const e of grupo) e.faixas = n; grupo = []; };
  for (const e of l) {
    if (grupo.length && e.de >= fimDoGrupo) fechar();
    const ocupadas = new Set(grupo.filter(x => x.ate > e.de).map(x => x.faixa));
    let k = 0;
    while (ocupadas.has(k)) k++;
    e.faixa = k;
    grupo.push(e);
    fimDoGrupo = Math.max(fimDoGrupo, e.ate);
  }
  if (grupo.length) fechar();
  return l;
}

/* ---------- o estado da sessao ---------- */
const agFiltrosPadrao = () => ({ lembretes: true, dia: true, prazos: true, blocos: true });
/* T.agenda valido: o modo, o inicio no domingo (semana) ou no dia 1 (mes) e os quatro filtros. Estragado, o de hoje. */
function agEstado() {
  const e = T.agenda;
  if (!e || (e.modo !== "semana" && e.modo !== "mes") || !AG_DATA.test(String(e.inicio))) {
    const hoje = diaDeAgora(agora());
    return (T.agenda = { modo: "semana", inicio: agDomingo(hoje), filtros: agFiltrosPadrao(), cimaAberta: false });
  }
  e.inicio = e.modo === "mes" ? agPrimeiro(e.inicio) : agDomingo(e.inicio);
  const f = e.filtros && typeof e.filtros === "object" ? e.filtros : {};
  e.filtros = Object.fromEntries(AG_FILTROS.map(([k]) => [k, f[k] !== false]));
  e.cimaAberta = e.cimaAberta === true;
  return e;
}
/* Os dias mostrados: a semana, ou as semanas inteiras do mes (5 ou 6: o mes que caberia em 4 ganha a seguinte). */
function agPeriodo(est) {
  const dias = [];
  if (est.modo === "mes") {
    const um = dataLocal(est.inicio), ultimo = diaISO(new Date(um.getFullYear(), um.getMonth() + 1, 0, 12));
    let fim = agDia(agDomingo(ultimo), 6);
    for (let d = agDomingo(est.inicio); d <= fim; d = agDia(d, 1)) dias.push(d);
    if (dias.length < 35) for (let k = 0; k < 7; k++) dias.push(fim = agDia(fim, 1));
  } else for (let k = 0; k < 7; k++) dias.push(agDia(est.inicio, k));
  return { ini: dias[0], fim: dias[dias.length - 1], dias };
}
/* "13 a 19 de dezembro", "29 de novembro a 5 de dezembro", "Dezembro de 2026"; o ano so quando nao e o de hoje */
function agRotulo(est, p, ms) {
  const anoDeHoje = new Date(ms).getFullYear();
  if (est.modo === "mes") { const d = dataLocal(est.inicio), n = HJ_MESES[d.getMonth()]; return `${n.charAt(0).toUpperCase()}${n.slice(1)} de ${d.getFullYear()}`; }
  const a = dataLocal(p.ini), z = dataLocal(p.fim), ano = d => (d.getFullYear() !== anoDeHoje ? ` de ${d.getFullYear()}` : "");
  if (a.getMonth() === z.getMonth()) return `${a.getDate()} a ${z.getDate()} de ${HJ_MESES[z.getMonth()]}${ano(z)}`;
  return `${a.getDate()} de ${HJ_MESES[a.getMonth()]}${a.getFullYear() !== z.getFullYear() ? ano(a) : ""} a ${z.getDate()} de ${HJ_MESES[z.getMonth()]}${ano(z)}`;
}

/* ---------- a tela ---------- */
function telaAgenda() {
  const est = agEstado(), ms = agora(), p = agPeriodo(est);
  return agControles(est, p, ms) + (est.modo === "mes" ? agTelaMes(est, p, ms) : agTelaSemana(est, p, ms));
}
function agControles(est, p, ms) {
  const semana = est.modo === "semana";
  const seta = (v, nome, sinal) => `<button type="button" class="bt leve ag-seta" data-acao="agenda-passo" data-v="${v}" aria-label="${nome}">${sinal}</button>`;
  /* Blocos da grade e so o fundo da Semana: no Mes nao mudaria nada, entao nao aparece (o valor fica em T.agenda.filtros) */
  const filtros = AG_FILTROS.filter(([k]) => semana || k !== "blocos").map(([k, nome]) => `<button type="button" class="pilula" data-acao="agenda-filtro" data-v="${k}" aria-pressed="${!!est.filtros[k]}">${nome}</button>`).join("");
  return `<div class="ag-topo">${pilulas(AG_MODOS, est.modo, "agenda-modo", "agendamodo")}` +
    `<div class="ag-per"><b class="ag-rotulo">${esc(agRotulo(est, p, ms))}</b>${seta("-1", semana ? "Semana anterior" : "Mês anterior", "‹")}` +
    `<button type="button" class="bt ag-hoje" data-acao="agenda-hoje" aria-label="Ir para hoje">Hoje</button>${seta("1", semana ? "Próxima semana" : "Próximo mês", "›")}</div>` +
    `<div class="trilho ag-filtros" role="group" aria-label="O que mostrar">${filtros}${ajuda("agenda")}</div></div>`;
}
/* o que o leitor de tela diz do item (a cor e o lugar nao dizem sozinhos) */
function agNome(e) {
  const tipo = e.tipo === "lembrete" ? `Lembrete, ${e.ini} a ${e.fim}` : e.tipo === "prazo" ? "Vence"
    : e.tipo === "bloco" ? `No bloco${e.bloco ? " " + e.bloco : ""}${e.ini ? `, ${e.ini} a ${e.fim}` : ""}` : "Tarefa do dia";
  return `${tipo}: ${e.titulo || "(sem título)"}${e.mae != null ? ` (passo de ${e.mae || "(sem título)"})` : ""}${e.feito ? ", concluída" : ""}`;
}
/* Um item da semana: na grade (com de/ate/faixa, posicionado) ou na faixa de cima. Em cima do titulo, a hora ou "vence"
   e o nome da mae (o passo da vez). */
function agBotao(e) {
  const pos = e.de != null ? ` style="top:${agPx(e.de - AG_DE)}px;height:${agPx(e.ate - e.de)}px;left:${agPct(e.faixa / e.faixas)}%;width:${agPct(1 / e.faixas)}%"` : "";
  const hora = e.tipo === "prazo" ? "vence" : e.ini || "";
  return `<button type="button" class="ag-ev ${e.tipo}${e.feito ? " feito" : ""}" data-acao="editar" data-id="${esc(e.id)}"${pos} aria-label="${esc(agNome(e))}">` +
    (hora ? `<span class="ag-ev-h">${hora}</span>` : "") + (e.mae != null ? `<span class="ag-ev-m">↳ ${esc(e.mae) || "(sem título)"}</span>` : "") +
    `<span class="ag-ev-t">${esc(e.titulo) || "(sem título)"}</span></button>`;
}
/* o bloco da grade ao fundo da coluna, preso entre 06:00 e 24:00 */
function agFundo(b) {
  const ini = Math.max(AG_DE, minDeHora(b.inicio)), fim = Math.min(AG_ATE, minDeHora(b.fim));
  return fim > ini ? `<div class="ag-bloco" style="top:${agPx(ini - AG_DE)}px;height:${agPx(fim - ini)}px"><span>${esc(b.nome)}</span></div>` : "";
}
/* O rotulo do '+N' da faixa recolhida, para o leitor de tela: quantos itens ficam escondidos e de que dia (ex.: "quarta, 16") */
const agRotuloMais = (n, dia) => `Mostrar mais ${n} ${n === 1 ? "item" : "itens"} de ${DIAS_DA_SEMANA[dataLocal(dia).getDay()]}, ${dataLocal(dia).getDate()}`;
/* A faixa sem horario de um dia: ate 2 itens aparecem sempre; com 3 ou mais, recolhida mostra o primeiro e '+N', aberta
   mostra todos e o '▴' que recolhe. */
function agFaixaCima(d, aberta) {
  if (d.cima.length < 3) return d.cima.map(agBotao).join("");
  const mais = (v, aria, exp, txt) => `<button type="button" class="ag-mais-cima" data-acao="agenda-cima" data-v="${v}" aria-expanded="${exp}" aria-label="${aria}">${txt}</button>`;
  return aberta ? d.cima.map(agBotao).join("") + mais("fechar", "Recolher os itens sem horário", "true", "▴")
    : agBotao(d.cima[0]) + mais("abrir", agRotuloMais(d.cima.length - 1, d.dia), "false", `+${d.cima.length - 1}`);
}
/* A semana: o cabecalho dos dias e a faixa "dia inteiro" ficam presos no alto; a coluna das horas, na esquerda. */
function agTelaSemana(est, p, ms) {
  const hoje = diaDeAgora(ms), ev = eventosDaAgenda(PV.itens.values(), p.ini, p.fim, est.filtros, ms), agoraMin = minDeAgora(ms);
  const dias = p.dias.map(dia => {
    const l = ev.filter(e => e.dia === dia), grade = agFaixas(l.filter(e => e.ini));
    return { dia, cima: l.filter(e => !e.ini), grade, faixas: Math.max(1, ...grade.map(e => e.faixas)), hoje: dia === hoje };
  });
  const cab = dias.map(d => { const dt = dataLocal(d.dia); return `<div class="ag-cab${d.hoje ? " hoje" : ""}"><small>${SEM_ABREV[dt.getDay()]}</small><b>${dt.getDate()}</b></div>`; }).join("");
  const cima = dias.map(d => `<div class="ag-diainteiro${d.hoje ? " hoje" : ""}">${agFaixaCima(d, est.cimaAberta)}</div>`).join("");
  const horas = Array.from({ length: (AG_ATE - AG_DE) / 60 }, (_, k) => `<span class="ag-h" style="top:${k * AG_HORA_PX}px">${k + AG_DE / 60}h</span>`).join("");
  const colunas = dias.map(d => {
    const fundo = est.filtros.blocos ? (blocosDoDia(d.dia) || []).map(agFundo).join("") : "";
    const linha = d.hoje && agoraMin >= AG_DE ? `<i class="ag-agora" style="top:${agPx(agoraMin - AG_DE)}px" aria-hidden="true"></i>` : "";
    return `<div class="ag-col${d.hoje ? " hoje" : ""}" data-col="${d.dia}">${fundo}${d.grade.map(agBotao).join("")}${linha}</div>`;
  }).join("");
  const vista = "semana:" + p.ini;
  agAcertarRolagem(vista, ms);
  return `<div class="ag-semana"><div class="ag-rolo" data-vista="${vista}">` +
    `<div class="ag-tabela" style="grid-template-columns:var(--ag-calha) ${dias.map(d => `minmax(${d.faixas * AG_LARGURA}px, 1fr)`).join(" ")}">` +
    `<div class="ag-canto" aria-hidden="true"></div>${cab}<div class="ag-calha-dia"><span class="ag-oculto">Dia inteiro</span></div>${cima}` +
    `<div class="ag-horas" aria-hidden="true">${horas}</div>${colunas}</div></div></div>`;
}
/* A grade da semana rola por dentro. Ao abrir (ou ao trocar de semana) ela vai para uma hora antes da hora atual e mostra
   a coluna de hoje; o desenho que refaz a mesma semana (um dado que mudou) a deixa onde ele estava. A grade velha e lida
   antes de o desenho a trocar; a nova e acertada logo depois dele, antes de o navegador pintar. */
function agAcertarRolagem(vista, ms) {
  const achar = () => (typeof document !== "undefined" && typeof document.querySelector === "function" ? document.querySelector(".ag-rolo") : null);
  const velha = achar(), antes = velha && velha.dataset && velha.dataset.vista === vista ? { top: velha.scrollTop, left: velha.scrollLeft } : null;
  Promise.resolve().then(() => {
    const r = achar();
    if (!r || !r.dataset || r.dataset.vista !== vista) return;
    if (antes) { r.scrollTop = antes.top; r.scrollLeft = antes.left; return; }
    r.scrollTop = Math.max(0, agPx(minDeAgora(ms) - AG_DE) - AG_HORA_PX);
    const col = typeof r.querySelector === "function" ? r.querySelector(".ag-col.hoje") : null;
    if (col && col.offsetLeft + col.offsetWidth > r.clientWidth) r.scrollLeft = col.offsetLeft + col.offsetWidth - r.clientWidth;
  });
}
/* um item do mes numa linha: a hora ou "vence" na frente */
function agCurto(e) {
  const t = esc(e.titulo) || "(sem título)";
  return e.tipo === "prazo" ? `vence ${t}` : e.ini ? `${e.ini} ${t}` : e.mae != null ? `↳ ${t}` : t;
}
/* O mes: cada dia e um botao que abre a semana dele, com ate 3 itens e "+N". */
function agTelaMes(est, p, ms) {
  const hoje = diaDeAgora(ms), mes = est.inicio.slice(0, 7), ev = eventosDaAgenda(PV.itens.values(), p.ini, p.fim, est.filtros, ms);
  const dias = p.dias.map(dia => {
    const l = ev.filter(e => e.dia === dia), d = dataLocal(dia);
    const itens = l.slice(0, AG_MES_MAX).map(e => `<span class="ag-mi ${e.tipo}${e.feito ? " feito" : ""}">${agCurto(e)}</span>`).join("");
    const mais = l.length > AG_MES_MAX ? `<span class="ag-mais">+${l.length - AG_MES_MAX}</span>` : "";
    return `<button type="button" class="ag-mdia${dia.slice(0, 7) !== mes ? " fora" : ""}${dia === hoje ? " hoje" : ""}" data-acao="agenda-dia" data-dia="${dia}">` +
      `<b class="ag-mn"><span class="ag-oculto">${SEM_ABREV[d.getDay()]} </span>${d.getDate()}</b>${itens}${mais}</button>`;
  }).join("");
  return `<div class="ag-mes"><div class="ag-mgrade">${SEM_ABREV.map(n => `<span class="ag-mcab" aria-hidden="true">${n}</span>`).join("")}${dias}</div></div>`;
}

registrarAcoes({
  /* Semana -> Mes: o mes de hoje, se hoje esta na semana; senao, o mes do meio da semana. Mes -> Semana: a semana de hoje,
     se hoje esta no mes; senao, a semana do dia 1. */
  "agenda-modo"(d) {
    const est = agEstado(), para = d && d.v === "mes" ? "mes" : "semana", hoje = diaDeAgora(agora());
    if (para !== est.modo) {
      if (para === "mes") est.inicio = agPrimeiro(hoje >= est.inicio && hoje <= agDia(est.inicio, 6) ? hoje : agDia(est.inicio, 3));
      else est.inicio = agDomingo(hoje.slice(0, 7) === est.inicio.slice(0, 7) ? hoje : est.inicio);
      est.modo = para;
    }
    desenhar();
  },
  /* v: -1 anda uma semana (ou um mes) para tras; 1, para a frente */
  "agenda-passo"(d) {
    const est = agEstado(), n = d && Number(d.v) < 0 ? -1 : 1;
    est.inicio = est.modo === "mes" ? agSomarMes(est.inicio, n) : agDia(est.inicio, 7 * n);
    desenhar();
  },
  "agenda-hoje"() {
    const est = agEstado(), hoje = diaDeAgora(agora());
    est.inicio = est.modo === "mes" ? agPrimeiro(hoje) : agDomingo(hoje);
    desenhar();
  },
  "agenda-filtro"(d) {
    const est = agEstado(), k = d && d.v;
    if (!AG_FILTROS.some(([v]) => v === k)) return;
    est.filtros[k] = !est.filtros[k];
    desenhar();
  },
  /* a faixa sem horario da semana: v "abrir" mostra todos os itens de todos os dias, "fechar" recolhe */
  "agenda-cima"(d) {
    const v = d && d.v;
    if (v !== "abrir" && v !== "fechar") return;
    agEstado().cimaAberta = v === "abrir";
    desenhar();
  },
  /* o dia tocado no mes abre a semana dele */
  "agenda-dia"(d) {
    const dia = String((d && d.dia) || "").slice(0, 10);
    if (!AG_DATA.test(dia)) return;
    const est = agEstado();
    est.modo = "semana";
    est.inicio = agDomingo(dia);
    desenhar();
  },
});

"use strict";
/* telas-acoes.js: a aba Acoes, com as listas Todas · Vencidos · Proximas · Aguardando · Um dia · Com IA · Matriz (a escolha mora em
   T.subs.acoes), a folha Filtrar e as pilulas dos filtros ligados.

   Todas junta as tres listas em secoes; Todas e Proximas tem o Filtrar (horario, data, categoria, lugar, quem faz e, so em
   Todas, a lista). O estado dos filtros e o do nucleo (T.fHora, T.fData, T.fRota, T.fLista, T.ctx, T.quem) e nao e
   guardado: ao abrir o app, tudo volta para Tudo. T.quem e o mesmo "Quem faz" do Hoje e da torre. Proximas, Aguardando e
   Um dia tem a linha rapida; as fichas deslizam (concluir e menu rapido, do gestos.js; quem conclui e o ACOES.concluir).
   Com IA veio do agente-ia.js (so a parte de tela; as regras ficaram la). A matriz e a do 3.0: o quadrante vem das milhas
   e do prazo (quadranteDe, fila.js) e soltar noutro quadrante e do arrastar.js (zonas q1..q4). "Com data" nao existe mais:
   virou a Semana do Hoje.
   Os nomes do 3.0 ficam (passaNosFiltros, filtrosLigados, filtroQuem, fileiraQuem, telaComIA...); o resto leva ac. */

const AC_SUBS = [["todas", "Todas"], ["vencidos", "Vencidos"], ["proximas", "Próximas"], ["aguardando", "Aguardando"], ["umdia", "Um dia"], ["comia", "Com IA"], ["matriz", "Matriz"]];
const AC_LISTAS = [["proximas", "Próximas"], ["aguardando", "Aguardando"], ["umdia", "Um dia"]];
/* grupo -> [campo de T, valores aceitos (null: rota ou lugar que exista)] */
const AC_GRUPOS = { lista: ["fLista", ["proximas", "aguardando", "umdia"]], hora: ["fHora", ["com", "sem"]], data: ["fData", ["com", "sem"]], rota: ["fRota", null], ctx: ["ctx", null], quem: ["quem", ["eu", "ia"]] };
const AC_QUADRANTES = [["q1", "Faça já", "urgente e importante"], ["q2", "Agende", "importante, sem pressa"], ["q3", "Delegue", "urgente, pouco importante"], ["q4", "Corte", "nem um nem outro"]];

registrarAjuda({
  acoes: ["Ações", "As suas ações em sete vistas. Todas junta Próximas, Aguardando e Um dia. Vencidos mostra as que passaram do prazo. Cada lista sozinha tem a linha para criar ali mesmo. Com IA acompanha o que está com um agente. Matriz separa as próximas em urgente e importante. As que têm data aparecem no Hoje, em Semana."],
  vencidos: ["Vencidos", "As tarefas com o prazo que já passou, da mais atrasada para a mais nova. As que você marcou para outro dia (Fazer no dia, a estrela de um bloco ou um lembrete) saem do Hoje e esperam aqui até o dia chegar; as outras aparecem aqui e também no Hoje. Para tirar daqui, conclua ou mude o prazo na ficha. Um dia, talvez não entra: ali o prazo fica guardado."],
  "filtro-lista": ["Lista", "Só na aba Todas: escolhe de qual lista mostrar as ações, Próximas, Aguardando ou Um dia. Todas mostra as três, cada uma na sua seção."],
  "filtro-hora": ["Horário", "Com horário mostra só as ações com lembrete marcado (dia e hora, que toca). Sem horário mostra as outras. Prazo não conta aqui: ele é data, não lembrete."],
  "filtro-data": ["Data", "Com data mostra as ações que têm lembrete, dia marcado ou prazo. Sem data mostra as que não têm nenhum dos três, boas para escolher o que encaixar no dia."],
  "filtro-rota": ["Categoria", "Mostra só as ações de uma rota (Trabalho, Saúde…). A rota pode vir da própria ação ou do plano em que ela está. Sem categoria mostra as que não têm rota nenhuma."],
  "filtro-lugar": ["Lugar", "Mostra só as ações que dá para fazer num lugar, como No carro ou Na rua. Uma ação marcada em vários lugares aparece em cada um. Qualquer mostra todas."],
  "matriz-q1": ["Faça já", "Urgente e importante: prazo em até 2 dias (ou lembrete de hoje) e 500 milhas. É o que vem primeiro. Arraste para outra caixa para mudar o prazo ou as milhas."],
  "matriz-q2": ["Agende", "Importante, sem pressa: 500 milhas, prazo longe ou nenhum. É onde mora o que faz diferença; marque um dia para não virar urgente."],
  "matriz-q3": ["Delegue", "Urgente, pouco importante: prazo perto, mas de 100 ou 250 milhas. Vale pedir a alguém (Aguardando) ou resolver rápido."],
  "matriz-q4": ["Corte", "Nem urgente nem importante. Vale perguntar se precisa mesmo ser feito, e mandar para Um dia ou para o lixo."],
});

/* A lista escolhida; uma que nao existe (a Com data do 3.0, num link velho) vale como Todas. */
const acSubAtual = () => (AC_SUBS.some(([v]) => v === T.subs.acoes) ? T.subs.acoes : "todas");
/* A tarefa com passo aberto sai das listas: os passos dela aparecem no lugar, com "↳ <mae>" em cima (passos.js). */
const acSemMaes = lista => { const maes = maesComPassoAberto(); return lista.filter(i => !maes.has(i.id)); };
/* As abertas que a lista mostra antes dos filtros: Todas junta as tres. */
const acAbertasDa = sub => acSemMaes(sub === "todas" ? AC_LISTAS.flatMap(([l]) => abertos(l)) : abertos("proximas"));

/* ---------- Vencidos (pedido de 15/12/2026) ---------- */
/* As abertas com o prazo que ja passou (prazoVencido, fila.js), da mais atrasada para a mais nova. Um dia nao entra (ali o
   prazo fica guardado e nao cobra), nem a anotacao. As planejadas para outro dia sairam do Hoje (prazoPuxaParaHoje) e
   esperam aqui; o Hoje avisa delas (hjVencidasFora). A tarefa com passo aberto da o lugar ao passo da vez (passos.js),
   que entra com o prazo dela: a ordem e o grupo vem do dono do prazo (donoDoPrazo). */
function acVencidas(agoraMs = agora()) {
  const itens = [...PV.itens.values()], prazo = i => String(donoDoPrazo(i, agoraMs, itens).prazo);
  const vencidas = itens.filter(i => !i.feitoEm && ATIVAS.includes(i.lista) && i.lista !== "referencia" && i.lista !== "umdia" && prazoVencido(i, agoraMs));
  return trocarMaesPelaVez(vencidas, itens).sort((a, b) => prazo(a).localeCompare(prazo(b)) || (a.criado - b.criado));
}
/* O prazo vencido do item puxa para o Hoje? O do passo da vez e o da mae. */
const acPuxaParaHoje = (i, ms) => prazoPuxaParaHoje(donoDoPrazo(i, ms), ms);
function acVencidos() {
  const ms = agora(), lista = acVencidas(ms);
  if (!lista.length) return secao("Vencidos", "vencidos", vazio("Nada vencido", "Nenhuma tarefa com o prazo vencido."));
  const fora = lista.filter(i => !acPuxaParaHoje(i, ms)), noHoje = lista.filter(i => acPuxaParaHoje(i, ms));
  const grupo = (nome, d) => (d.length ? `<h3 class="rotulo">${nome} (${d.length})</h3>${fichas(d)}` : "");
  return secao("Vencidos", "vencidos", grupo("Marcadas para outro dia", fora) + grupo("No Hoje", noHoje));
}

/* ---------- Quem faz (o filtro e T.quem, o mesmo do Hoje e da torre) ---------- */
const filtroQuem = (lista, quem = T.quem) => (quem === "ia" ? lista.filter(i => !!iaDe(i)) : quem === "eu" ? lista.filter(i => !iaDe(i)) : lista);
/* A fileira da folha Filtrar: so aparece se ha tarefa de IA aberta entre as da lista, ou se o filtro ja nao e Tudo. */
function fileiraQuem(semFiltro, quem = T.quem) {
  if (!quem && !semFiltro.some(i => !i.feitoEm && iaDe(i))) return "";
  const p = (q, n) => `<button type="button" class="pilula" data-acao="quem" data-q="${q}" aria-pressed="${quem === q}">${n}</button>`;
  return campo("Quem faz?", `<div class="trilho" role="group" aria-label="Quem faz">${p("", "Tudo")}${p("eu", "Só eu")}${p("ia", "Com IA")}</div>`, "quemfaz");
}

/* ---------- os filtros ---------- */
/* "lista" so existe na aba Todas: nas Proximas o filtro fica guardado, mas nao conta nem esconde. */
const filtrosDeT = () => ({ hora: T.fHora, data: T.fData, rota: T.fRota, ctx: T.ctx, quem: T.quem, lista: acSubAtual() === "todas" ? T.fLista : "" });
/* Rota apagada vale como Todas; local apagado, como Qualquer. */
const acRotaDoFiltro = r => (r === "sem" || rotaPorId(r) ? r : "");
/* "Com horario" e so o lembrete (quando); "Com data" e quando, dia ou prazo. */
function passaNosFiltros(i, f) {
  if (f.lista && i.lista !== f.lista) return false;
  if (f.hora === "com" && !i.quando) return false;
  if (f.hora === "sem" && i.quando) return false;
  const temData = !!(i.quando || i.dia || i.prazo);
  if (f.data === "com" && !temData) return false;
  if (f.data === "sem" && temData) return false;
  const rota = acRotaDoFiltro(f.rota);
  if (rota === "sem" && rotaDoItem(i)) return false;
  if (rota && rota !== "sem" && rotaDoItem(i) !== rota) return false;
  const lugar = ctxVivo(f.ctx);
  if (lugar && !lugaresVivos(i).includes(lugar)) return false;
  return filtroQuem([i], f.quem).length > 0;
}
/* Os filtros ligados, na ordem da folha: [grupo, texto da pilula]. Filtro apagado nao conta. */
function filtrosLigados(f = filtrosDeT()) {
  const l = [], rot = acRotaDoFiltro(f.rota), lugar = ctxVivo(f.ctx), lis = AC_LISTAS.find(([v]) => v === f.lista);
  if (lis) l.push(["lista", lis[1]]);
  if (f.hora) l.push(["hora", f.hora === "com" ? "Com horário" : "Sem horário"]);
  if (f.data) l.push(["data", f.data === "com" ? "Com data" : "Sem data"]);
  if (rot) l.push(["rota", rot === "sem" ? "Sem categoria" : rotaPorId(rot).nome]);
  if (lugar) l.push(["ctx", nomeCtx(lugar)]);
  if (f.quem) l.push(["quem", f.quem === "ia" ? "Com IA" : "Só eu"]);
  return l;
}
/* A tarefa criada pela linha rapida das Proximas some da tela se nao passa nos filtros: diz onde ela foi parar. */
const escondidaPelosFiltros = it => { if (it && !passaNosFiltros(it, filtrosDeT())) brinde("Criada. Está escondida pelos filtros."); return it; };
/* Valor desconhecido (ou de rota/local que nao existe mais) volta a Tudo. */
function mudarFiltro(grupo, v) {
  if (!Object.prototype.hasOwnProperty.call(AC_GRUPOS, grupo)) return;
  const [campoDeT, aceitos] = AC_GRUPOS[grupo], valorNovo = String(v == null ? "" : v);
  const ok = !valorNovo || (aceitos ? aceitos.includes(valorNovo) : grupo === "rota" ? valorNovo === "sem" || !!rotaPorId(valorNovo) : localVivo(valorNovo));
  T[campoDeT] = ok ? valorNovo : "";
  acFiltrosMudaram();
}
function limparFiltros() { T.fLista = T.fHora = T.fData = T.fRota = T.ctx = T.quem = ""; acFiltrosMudaram(); }
/* A lista de tras e a folha (se aberta) mudam na hora; o eco do toque nao vale (as pilulas mudam de lugar). */
function acFiltrosMudaram() {
  botoesMudaram();
  if (folhaAtual && folhaAtual.filtros) redesenharFolha("#nenhum");
  desenhar();
}

/* ---------- a folha Filtrar ---------- */
function abrirFiltros() {
  botoesMudaram();  // ela abre onde estava o botao
  abrirFolha({ filtros: true, viva: true, desenhar: acDesenharFiltros });
}
/* Um grupo: o rotulo com o "?" e uma fileira de pilulas; tocar numa ja filtra a lista atras. */
const acGrupo = (nome, g, atual, opcoes, chave) => campo(nome, `<div class="trilho" role="group" aria-label="${nome}">${opcoes.map(([v, t]) =>
  `<button type="button" class="pilula" data-acao="filtro" data-g="${g}" data-v="${esc(v)}" aria-pressed="${atual === v}">${esc(t)}</button>`).join("")}</div>`, chave);
function acDesenharFiltros() {
  const sub = acSubAtual(), lugares = locais();
  return cabecalhoFolha("Filtrar", "filtros") +
    (sub === "todas" ? acGrupo("Lista", "lista", T.fLista, [["", "Todas"], ...AC_LISTAS], "filtro-lista") : "") +
    acGrupo("Horário", "hora", T.fHora, [["", "Tudo"], ["com", "Com horário"], ["sem", "Sem horário"]], "filtro-hora") +
    acGrupo("Data", "data", T.fData, [["", "Tudo"], ["com", "Com data"], ["sem", "Sem data"]], "filtro-data") +
    acGrupo("Categoria", "rota", acRotaDoFiltro(T.fRota), [["", "Todas"], ...rotas().map(r => [r.id, r.nome]), ["sem", "Sem categoria"]], "filtro-rota") +
    (lugares.length ? acGrupo("Lugar", "ctx", ctxVivo(T.ctx), [["", "Qualquer"], ...lugares], "filtro-lugar") : "") +
    fileiraQuem(acAbertasDa(sub)) +
    rodape('<button type="button" class="bt" data-acao="filtro-limpar">Limpar</button><button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>');
}

/* ---------- a tela ---------- */
function telaAcoes() {
  const sub = acSubAtual();
  const nVencidas = acVencidas().length, subs = AC_SUBS.map(([v, n]) => [v, v === "vencidos" && nVencidas ? `${n} · ${nVencidas}` : n]);
  const trilho = `<nav class="ac-subs" aria-label="Listas de ações">${pilulas(subs, sub, "acoes-sub")}${ajuda("acoes")}</nav>`;
  const corpo = sub === "todas" || sub === "proximas" ? acComFiltros(sub)
    : sub === "vencidos" ? acVencidos()
    : sub === "aguardando" ? acAguardando()
    : sub === "umdia" ? acUmDia()
    : sub === "comia" ? telaComIA()
    : acMatriz();
  return trilho + "\n" + corpo;
}
/* Todas e Proximas: o Filtrar no cabecalho, as pilulas ligadas (cada uma tira o seu filtro) e "N de M". */
function acComFiltros(sub) {
  const emTodas = sub === "todas", f = filtrosDeT(), ligados = filtrosLigados(f), todas = acAbertasDa(sub), lista = todas.filter(i => passaNosFiltros(i, f));
  const filtrar = `<div class="ac-filtrar"><button type="button" class="bt${ligados.length ? " forte" : ""}" data-acao="filtrar">${ligados.length ? "Filtrar · " + ligados.length : "Filtrar"}</button>${ajuda("filtros")}</div>`;
  const pilulasLigadas = ligados.length ? `<div class="trilho filtros-ligados" role="group" aria-label="Filtros ligados">${ligados.map(([g, t]) =>
    `<button type="button" class="pilula ligada" data-acao="filtro-tirar" data-g="${g}" aria-label="Tirar o filtro ${esc(t)}">${esc(t)}${ICO.mais}</button>`).join("")}` +
    `<span class="mono n-de-m">${lista.length} de ${plural(todas.length, "ação", "ações")}</span></div>` : "";
  const vaziaPorFiltro = ligados.length && todas.length && !lista.length;
  const nada = vaziaPorFiltro ? vazio("Nada por aqui", "Nenhuma ação com esses filtros.", '<button type="button" class="bt" data-acao="filtro-limpar">Limpar filtros</button>')
    : vazio("Nada por aqui", "Faça a triagem da caixa de entrada ou crie uma ação pelo +.");
  if (emTodas) {
    const secoes = AC_LISTAS.map(([l, nome]) => {
      const d = lista.filter(i => i.lista === l);
      return d.length ? `<h3 class="rotulo">${nome} (${d.length})</h3>${fichas(d, { modo: l === "umdia" ? "simples" : "normal" })}` : "";
    }).join("");
    return secao("Todas as ações", "todas", pilulasLigadas + (lista.length ? secoes : nada), filtrar);
  }
  /* as concluidas hoje ficam riscadas embaixo; nao deslizam (deslizar reabriria sem aviso). So as de hoje: o passo
     concluido antes espera a mae nas Proximas (esperaAMae, passos.js) e nao e de hoje */
  const feitas = itensDe("proximas").filter(i => i.feitoEm && i.feitoEm >= inicioDoDia() && passaNosFiltros(i, f));
  return secao("Próximas ações", "proximas", pilulasLigadas + (lista.length ? fichas(lista) : nada) + linhaRapida("proximas", "Nova próxima ação…") +
    (feitas.length ? `<h3 class="rotulo">Concluídas hoje</h3>${fichas(feitas, { deslizar: false })}` : ""), filtrar);
}
function acAguardando() {
  const lista = acSemMaes(abertos("aguardando"));
  return secao("Aguardando", "aguardando", (lista.length ? fichas(lista) : vazio("Ninguém te deve nada", "O que você delegar ou pedir aparece aqui.")) +
    linhaRapida("aguardando", "Estou esperando… (de quem?)"));
}
/* Um dia nao leva a estrela: a estrela poe em hoje, e o que esta aqui ainda nao tem hora. */
function acUmDia() {
  const lista = acSemMaes(abertos("umdia"));
  return secao("Um dia, talvez", "umdia", (lista.length ? fichas(lista, { modo: "simples" }) : vazio("Lista vazia", "Guarde aqui as vontades que ainda não têm hora.")) +
    linhaRapida("umdia", "Um dia eu quero…"));
}

/* ---------- a matriz ---------- */
/* O quadrante vem das milhas e do prazo (fila.js); dentro dele, a ordem dos pontos. Cada quadrante e uma zona do
   arrastar.js (data-solta="q1".."q4"): soltar noutro muda milhas ou prazo (soltarNaMatriz). Um toque abre a ficha. A
   tarefa com passo aberto fica de fora: os passos dela entram como as outras. */
function acMatriz() {
  const agoraMs = agora(), por = { q1: [], q2: [], q3: [], q4: [] };
  for (const i of ordenarPorPontos(acSemMaes(abertos("proximas")), agoraMs)) por[quadranteDe(i, agoraMs)].push(i);
  const linha = i => `<button type="button" class="linha" data-acao="editar" data-id="${esc(i.id)}" data-arrasta="${esc(i.id)}">${linhaDaMae(i)}${esc(i.titulo) || '<span class="apagado">(sem título)</span>'}</button>`;
  const quad = ([q, titulo, dica]) => `<div class="quad ${q}" data-solta="${q}"><div class="quad-cab"><h3>${titulo}</h3>${ajuda("matriz-" + q)}</div><p class="sub">${dica}</p>` +
    (por[q].length ? por[q].map(linha).join("") : '<p class="sub apagado">Nenhuma ação</p>') + "</div>";
  return secao("Urgente × importante", "matriz", `<div class="matriz">${AC_QUADRANTES.map(quad).join("")}</div>` +
    '<p class="sub">Segure e arraste uma ação para outra caixa para mudar as milhas ou o prazo. Um toque abre a ficha.</p>');
}

/* ---------- a aba Com IA (veio do agente-ia.js; as regras e as folhas ficaram la) ---------- */
function iaBotoes(i) {
  const ia = iaDe(i), id = esc(i.id), b = (acao, rot, forte) => `<button type="button" class="bt${forte ? " forte" : ""}" data-acao="${acao}" data-id="${id}">${rot}</button>`;
  const link = iaLinkSeguro(ia.link);
  if (ia.estado === "mandar") return b("ia-copiar", "Copiar pedido") + b("ia-mandei", "Mandei", true);
  if (ia.estado === "com") return (link ? `<a class="bt" href="${esc(link)}" target="_blank" rel="noopener">Abrir conversa</a>` : "") + (iaUltimoAjuste(i) ? `<button type="button" class="bt" data-acao="ia-copiar" data-id="${id}" data-o="ajustes">Copiar ajustes</button>` : "") + b("ia-pronto", "Ficou pronto", true);
  return b("ia-ajustes", "Pedir ajustes") + b("ia-aprovar", "Aprovar", true);
}
function iaCartao(i) {
  const ia = iaDe(i);
  return `<div class="ia-item">${fichaItem(i)}<div class="av-botoes ia-botoes">${ia.estado === "com" ? `<span class="sub">${esc(ia.agente || "agente")} · ${iaDiasCom(i)}</span>` : ""}${iaBotoes(i)}</div></div>`;
}
function telaComIA() {
  const g = iaGrupos(agora());
  const corpo = IA_ESTADOS.filter(e => g[e].length).map(e => `<h3 class="rotulo">${IA_ROTULO[e]} · ${g[e].length}</h3>${g[e].map(iaCartao).join("")}`).join("");
  return secao("Com IA", "comia", corpo || vazio("Nenhuma tarefa com agente", "Na triagem, escolha “Para um agente de IA”; ou, na ficha de uma tarefa, a seção Agente de IA."));
}

/* ---------- linha rapida ---------- */
function acNovoDaLinha(form, campos) {
  const el = form && form.querySelector ? form.querySelector('[name="t"]') : null, t = el ? String(el.value || "").trim() : "";
  if (!t) return null;
  el.value = "";
  const it = novoItem(Object.assign({ titulo: t }, campos));
  Banco.item(it);
  return it;
}

registrarTela("acoes", telaAcoes);
registrarAba("acoes", "Ações", ICO.acoes, 3);
registrarAcoes({
  "acoes-sub"(d) { T.subs.acoes = AC_SUBS.some(([v]) => v === d.v) ? d.v : "todas"; desenhar(); },
  filtrar() { if (!toqueRepetido()) abrirFiltros(); },
  /* as pilulas da folha: o mesmo valor de novo nao muda nada, entao o eco do toque nao precisa de trava */
  filtro(d) { mudarFiltro(d.g, d.v); },
  /* o ✕ tira o filtro e a pilula de baixo sobe para o lugar: o eco do toque tiraria outro */
  "filtro-tirar"(d) { if (!toqueRepetido()) mudarFiltro(d.g, ""); },
  "filtro-limpar"() { limparFiltros(); },
  quem(d) { mudarFiltro("quem", d.q); },
});
registrarForms({
  /* grava o lugar filtrado: a tarefa nova ja nasce dentro do filtro de lugar */
  proximas(form) { escondidaPelosFiltros(acNovoDaLinha(form, porLugares({ lista: "proximas" }, [ctxVivo(T.ctx)]))); },
  aguardando(form) { acNovoDaLinha(form, { lista: "aguardando" }); },
  umdia(form) { acNovoDaLinha(form, { lista: "umdia" }); },
});

"use strict";
/* telas-planos.js: a aba Planos, com Voos · Destinos · Processos · Hangar (a escolha mora em T.subs.planos), a tela do
   plano e as folhas dela. As regras moram em planos.js e nao mudam; aqui so se desenha, se grava e se responde aos toques.
   Todo texto do usuario passa por esc().

   - Voos: os rascunhos, os voos no ar em cartoes (ceu mini, progresso, a proxima acao aberta) com os que chegam neles
     recuados embaixo (a arvore de convergencia) e os pousados, recolhidos. Destinos: os destinos finais por rota.
     Processos e Hangar sao das Tasks 11 e 10 (telaProcessos, telaHangar): antes de existirem, um vazio. Entrar no Hangar
     (a pilula, ou a aba com ele escolhido: registrarEntrada) pede o arquivo do equilibrio (hgPedirArquivo).
   - A tela do plano: o mapa animado (voo.js), as escalas numa linha do tempo vertical com os passos e as tarefas de cada
     uma e o destino no fim, Mudar ordem, tempestades com o plano B, o diario, de onde veio, onde chega, a vez, pousar
     (com a celebracao grande) e apagar (devolve os itens). Marcar a ultima escala pergunta se ja e para pousar.
   - Uma folha pode ficar aberta enquanto outro aparelho muda os dados: antes de gravar, busca-se o item ou o plano de
     novo (mudarPlano grava numa copia do plano vivo). Botao que grava tem a trava do toque duplo (toqueRepetido).
   Os nomes do 3.0 ficam (ACOES_PLANOS, ACOES_DESTINO, FORMS_PLANOS, abrirPlano, mudarPlano, pousarPlano...); o resto leva pl. */

const PL_SUBS = [["voos", "Voos"], ["destinos", "Destinos"], ["processos", "Processos"], ["hangar", "Hangar"], ["mapa", "Mapa"]];
const plProgAnterior = new Map();  // ate onde o aviao de cada plano ja foi desenhado: ele voa dali ate o progresso novo
let plMapa = null;                 // o mapa ligado ao canvas da tela do plano (voo.js)

registrarAjuda({
  planossubs: ["Planos", "Voos são os planos no ar, com os rascunhos e os que já pousaram. Destinos são as metas grandes de cada rota, com os voos que chegam nelas. Processos acompanham o que depende dos outros. O Hangar mostra tudo o que está aberto, rota por rota. O Mapa mostra tudo pendurado em quem manda em quê, da rota até o passo de cada tarefa."],
  voos: ["Voos no ar", "Cada cartão é um plano em voo: o céu mostra o caminho e o avião no progresso, e embaixo vem a próxima ação aberta. Os planos que chegam nele aparecem logo abaixo, recuados. Toque no cartão para abrir o plano."],
  pousados: ["Pousados", "Os planos que chegaram ao destino. Ficam guardados aqui; dá para abrir e, se precisar, voltar para o ar."],
  pousar: ["Pousar", "Confirma que o plano chegou ao destino. Os passos e as tarefas que sobraram continuam onde estão, e o plano vai para Pousados. Se ele chega em outro plano, aquela escala para de esperar por ele."],
  apagarplano: ["Apagar plano", "Os passos vão para o Lixo, as tarefas continuam nas suas listas e o item de onde o plano nasceu volta para onde estava. Os planos que chegam aqui continuam, separados."],
  voltaraoar: ["Voltar para o ar", "O plano pousou, mas ainda falta alguma coisa? Ele volta a ficar em voo, com as escalas como estavam."],
});

/* ---------- mudar um plano ---------- */
/* Muda um plano a partir da versao mais nova: a copia do assistente, se for ele que esta aberto. */
function mudarPlano(id, fn) {
  const W = assistenteAberto();
  if (W && !W.saiu && W.p.id === id) {
    lerCamposDoAssistente(W);
    fn(W.p);
    gravarAssistente(W);
    redesenharFolha("#nenhum");
    return true;
  }
  const atual = PV.planos.get(id);
  if (!atual) { brinde("Este plano não existe mais."); return false; }
  const p = copia(atual);
  fn(p);
  Banco.plano(p);
  desenhar();
  if (W && !W.saiu) { lerCamposDoAssistente(W); redesenharFolha("#nenhum"); }  // o assistente mostra os planos que chegam
  return true;
}
const planoAberto = () => PV.planos.get(T.planoAberto);
const diaMes = iso => { const [a, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}${Number(a) !== new Date().getFullYear() ? "/" + a.slice(2) : ""}`; };
const textoDaEstimativa = data => `estimativa ${diaMes(data)}${data < diaISO() ? ", já passou" : ""}`;
const situacaoDoPlano = p => (p.estado === "pousou" ? "pousou" : p.estado === "rascunho" ? `rascunho, ${plural(p.escalas.length, "escala", "escalas")}` : `em voo, ${Math.round(progressoDoPlano(p) * 100)}% do caminho`);

/* ---------- planos que chegam em outro ---------- */
/* A linha de um plano que chega. Com paiId, mostra tambem o botao de desligar. */
function linhaDoVoo(q, paiId, escalaId) {
  return `<div class="voo${q.estado === "pousou" ? " pousou" : q.estado === "rascunho" ? " rascunho" : ""}">${ICO.planos}<button type="button" class="abrir" data-acao="voo-abrir" data-id="${esc(q.id)}"><b>${esc(q.destino)}</b><small>${situacaoDoPlano(q)}</small></button>${
    paiId ? `<button type="button" class="bt leve" data-acao="voo-desligar" data-id="${esc(q.id)}" data-de="${esc(paiId)}" data-escala="${esc(escalaId || "")}">Desligar</button>` : ""}</div>`;
}
function criarVoo(planoId, escalaId, nome) {
  const pai = PV.planos.get(planoId);
  /* a rota do pai vai junto, ate o "" de Sem rota: sem ela, o rumo copiado poria o filho em outra rota */
  const q = comoRascunho(novoPlano(Object.assign({ estado: "rascunho", destino: nome }, pai && pai.rota != null ? { rota: pai.rota } : {}, pai && pai.rumo ? { rumo: pai.rumo } : {}, { chega: [{ plano: planoId, escala: escalaId || null }] })));
  Banco.plano(q);
  return q;
}
const ligadoEm = (q, planoId, escalaId) => ondeChega(q).some(o => o.plano.id === planoId && (o.escala ? o.escala.id : null) === (escalaId || null));
const planosParaLigar = (planoId, escalaId) => [...PV.planos.values()]
  .filter(q => q.estado !== "pousou" && !q.final && !formariaCirculo(q.id, planoId) && !ligadoEm(q, planoId, escalaId))
  .sort((a, b) => a.destino.localeCompare(b.destino, "pt-BR"));
/* Confere tudo de novo na hora: os dados podem ter mudado com a folha aberta. */
function ligarPlano(id, planoId, escalaId) {
  const q = PV.planos.get(id), pai = PV.planos.get(planoId);
  const erro = !q || !pai || q.estado === "pousou" ? "Este plano já pousou ou não existe mais."
    : q.final ? "Um destino final não chega em outro plano."
    : escalaId && !escalaValida(pai, escalaId) ? "Esta escala não existe mais."
    : formariaCirculo(id, planoId) ? "Esta ligação formaria um círculo." : "";
  if (erro) { brinde(erro); return false; }
  if (ligadoEm(q, planoId, escalaId)) return true;
  return mudarPlano(id, p => { p.chega = chegadas(p).concat({ plano: planoId, escala: escalaId || null }); });
}
function desligarPlano(id, planoId, escalaId) {
  const pai = PV.planos.get(planoId), q = PV.planos.get(id);
  if (!pai || !q || !ligadoEm(q, planoId, escalaId)) return desenhar();
  mudarPlano(id, p => { p.chega = chegadas(p).filter(c => c.plano !== planoId || escalaValida(pai, c.escala) !== (escalaId || null)); });
  brinde("Ligação desfeita. O plano continua existindo.", () => ligarPlano(id, planoId, escalaId));
}

/* ---------- abrir um plano ---------- */
/* Rascunho continua no assistente (dentro do que estiver aberto); os outros abrem na tela deles, sem folha por cima. */
function abrirPlano(id) {
  const p = PV.planos.get(id), W = assistenteAberto();
  if (!p) { brinde("Este plano não existe mais."); return desenhar(); }
  if (p.estado === "rascunho") {
    if (!W) return abrirAssistente({ planoId: id, tela: T.rota === "planos" ? T.planoAberto : null });
    const volta = [...W.volta, W.p.id], k = volta.indexOf(id);
    return abrirAssistente({ planoId: id, volta: k < 0 ? volta : volta.slice(0, k), tela: W.tela });
  }
  fecharTodasAsFolhas();
  if (typeof procPararGravacao === "function") procPararGravacao();  // o plano cobre a tela do processo que gravava
  T.planoAberto = id;
  T.ordenar = null;
  botoesMudaram();  // a tela inteira troca: o segundo toque cairia num botao do plano
  navegarParaPlano();
}
function navegarParaPlano() { navegar("planos"); }
function plFecharPlano() {
  T.planoAberto = null;
  T.ordenar = null;
  botoesMudaram();
  desenhar();
  if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);
}

/* ---------- mudar a ordem: setas no lugar da estrela, so enquanto o modo esta ligado ---------- */
/* Tambem se arrasta (arrastar.js, zona "ordem:"), mas so dentro da propria lista: a escala nao muda por aqui. */
const ordenando = p => T.ordenar === p.id;
const zonaDaOrdem = (planoId, escalaId) => `ordem:${planoId}:${escalaId || ""}`;
function fichasComSetas(lista, zona) {
  const seta = (i, dir, rotulo, ico, ponta) => `<button type="button" class="bt-icone" data-acao="ordem-mover" data-id="${esc(i.id)}" data-dir="${dir}" aria-label="${rotulo} “${esc(i.titulo)}”"${ponta ? " disabled" : ""}>${ico}</button>`;
  return `<div class="fichas" data-solta="${esc(zona)}">${lista.map((i, k) => `<div class="ordenar" data-arrasta="${esc(i.id)}">${fichaItem(i, { modo: "simples", deslizar: false })}<span class="setas">${
    seta(i, -1, "Subir", ICO.subir, k === 0)}${seta(i, 1, "Descer", ICO.descer, k === lista.length - 1)}</span></div>`).join("")}</div>`;
}
/* So a tarefa aberta desliza: o menu rapido poria data num passo (que nunca tem data), e deslizar uma feita a reabriria. */
const plFichas = lista => `<div class="fichas">${lista.map(i => fichaItem(i, { deslizar: i.lista !== "passo" && !i.feitoEm })).join("")}</div>`;
const listaDoPlano = (p, lista, escalaId) => (ordenando(p) ? fichasComSetas(lista, zonaDaOrdem(p.id, escalaId)) : plFichas(lista));
function botaoMudarOrdem(p) {
  const listas = [...p.escalas.map(e => acoesDoPlano(p.id, e.id)), acoesDoPlano(p.id, null)];
  if (!listas.some(l => l.length >= 2)) return "";
  return `<span class="pl-ordem"><button type="button" class="bt leve" data-acao="mudar-ordem" aria-pressed="${ordenando(p)}">${ordenando(p) ? "Pronto" : "Mudar ordem"}</button>${ajuda("mudarordem")}</span>`;
}
function moverNaOrdem(id, dir) {
  if (toqueRepetido()) return;
  const it = PV.itens.get(id), p = it && PV.planos.get(it.plano);
  if (!p) return;
  const nova = ordemAoMover(acoesDoPlano(p.id, escalaValida(p, it.escala)), id, dir);
  if (nova === null) return;
  const x = copia(it);
  x.ordem = nova;
  Banco.item(x);
  botoesMudaram();
  desenhar();
}
/* Soltou um item arrastado: so na propria lista (a escala nao muda por aqui) e so o item movido e gravado. */
function soltarNaOrdem(zona, id, antesDeId) {
  const it = PV.itens.get(id), p = it && PV.planos.get(it.plano), escala = p ? escalaValida(p, it.escala) : null;
  if (!p || zona !== zonaDaOrdem(p.id, escala)) return desenhar();
  const nova = ordemAoSoltar(acoesDoPlano(p.id, escala), id, antesDeId);
  if (nova === null) return;
  const x = copia(it);
  x.ordem = nova;
  Banco.item(x);
  botoesMudaram();
  desenhar();
}

/* ---------- outro plano antes ---------- */
/* Folha por cima: cria um plano que chega naquele ponto ou liga um que ja existe. volta e tela: para o assistente do
   plano novo. Aberta do assistente, fechar volta para ele (a pilha), conferindo antes se outro aparelho mexeu. */
function abrirOutroPlano(planoId, escalaId, { volta = [], tela = null } = {}) {
  const OP = { planoId, escalaId: escalaId || null, volta, tela, nome: "" };
  botoesMudaram();
  abrirFolha({
    OP,
    guardar() { if (temCampo("#op-nome")) OP.nome = valor("#op-nome"); },
    aoFechar() { conferirAssistente(); },
    desenhar() {
      const pai = PV.planos.get(planoId), escala = pai && pai.escalas.find(e => e.id === escalaId);
      if (!pai) return cabecalhoFolha("Outro plano antes") + vazio("Este plano não existe mais", "Ele foi apagado em outro aparelho.");
      const outros = planosParaLigar(planoId, escalaId);
      return cabecalhoFolha("Outro plano antes", "convergencia") + `<p class="sub">Ele vai chegar em “${esc(escala ? escala.nome : pai.destino)}”.</p>
        <form data-form="op-criar" autocomplete="off" class="col">${campo("O que precisa de um plano próprio?", `<input type="text" id="op-nome" data-foco value="${esc(OP.nome)}" placeholder="Ex.: fornecedor escolhido">`)}
          <div class="rodape"><button class="bt forte" type="submit">Criar o plano</button></div></form>
        <h3 class="rotulo">Ou ligar um que já existe</h3>
        ${outros.length ? `<div class="escolhas">${outros.map(q => `<button type="button" class="escolha" data-acao="op-ligar" data-id="${esc(q.id)}">${ICO.planos}<span><b>${esc(q.destino)}</b><small>${situacaoDoPlano(q)}</small></span></button>`).join("")}</div>`
          : '<p class="sub">Nenhum outro plano pode chegar aqui sem formar um círculo.</p>'}`;
    },
  });
}

/* ---------- apagar ---------- */
/* Os passos vao para o lixo, e o item de origem volta para onde estava (no rascunho, quase sempre ele nem saiu de la;
   mas pode ter saido numa decolagem que o banco recusou). As tarefas ficam nas listas. A ligacao fica no plano que
   chega: os outros planos nao mudam. */
function apagarPlanoInteiro(id) {
  const p = PV.planos.get(id);
  if (!p) return;
  for (const i of acoesDoPlano(id)) if (i.lista === "passo") { i.lista = "lixo"; Banco.item(i); }
  const origem = p.origem && acharItem(p.origem);
  if (origem && devolverDoPlano(origem, id)) Banco.item(origem);
  Banco.apagarPlano(id);
  if (T.planoAberto === id) { T.planoAberto = null; T.ordenar = null; }
}
function pedirParaApagarPlano(id) {
  const p = PV.planos.get(id);
  if (!p) return;
  const passos = acoesDoPlano(id).filter(i => i.lista === "passo").length, chegam = planosQueChegam(id).length;
  const origem = p.origem && acharItem(p.origem);
  confirmar(["Apagar este plano de voo?",
    passos ? `${plural(passos, "passo vai", "passos vão")} para o Lixo.` : "",
    "As tarefas continuam nas suas listas.",
    origem && origem.plano === id && origem.antes ? `“${origem.titulo}” volta para onde estava.` : "",
    chegam ? `${plural(chegam, "plano que chega aqui continua, separado", "planos que chegam aqui continuam, separados")}.` : "",
  ].filter(Boolean).join(" "), "Apagar plano", () => { apagarPlanoInteiro(id); desenhar(); brinde("Plano apagado."); });
}

/* ---------- a tela do plano ---------- */
/* Nomes de planos numa frase, SEM esc(): quem mostra na tela escapa. */
function nomesDosPlanos(lista) {
  const nomes = lista.slice(0, 3).map(q => `“${q.destino}”`);
  if (lista.length > 3) nomes.push(`mais ${lista.length - 3}`);
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}` : nomes[0] || "";
}
function textoDoQueFalta({ planos, abertos: n, vazio: semNada }) {
  return [semNada ? "Este plano está vazio." : "", planos.length ? `${nomesDosPlanos(planos)} ainda não ${planos.length > 1 ? "pousaram" : "pousou"}.` : "",
    n ? `${plural(n, "passo ou tarefa continua aberto", "passos ou tarefas continuam abertos")}.` : ""].filter(Boolean).join(" ");
}
function blocoOndeChega(p) {
  const onde = ondeChega(p), circulo = onde.filter(o => alcanca(o.plano.id, p.id));
  return onde.map(o => `<button type="button" class="bt leve pl-chega" data-acao="voo-abrir" data-id="${esc(o.plano.id)}">${ICO.voltar}<span>Chega em “${esc(o.escala ? o.escala.nome : o.plano.destino)}”${o.escala ? `, de “${esc(o.plano.destino)}”` : ""}</span></button>`).join("")
    + (circulo.length ? `<div class="aviso"><span><b>Ligação em círculo.</b> Este plano espera por um que espera por ele. Desligue uma das ligações.</span>${ajuda("convergencia")}${
      circulo.map(o => `<button type="button" class="bt" data-acao="voo-desligar" data-id="${esc(p.id)}" data-de="${esc(o.plano.id)}" data-escala="${esc(o.escala ? o.escala.id : "")}">Desligar de “${esc(o.plano.destino)}”</button>`).join("")}</div>` : "");
}
const NOME_DA_LISTA = { entrada: "na Caixa de entrada", proximas: "em Próximas ações", aguardando: "em Aguardando", umdia: "em Um dia", referencia: "em Anotações", passo: "passo de um plano", origem: "guardado aqui", feito: "concluído" };
function blocoDeOndeVeio(p) {
  if (!p.origem) return "";
  const it = acharItem(p.origem);
  if (!it || it.lista === "lixo") return secao("De onde veio", "deondeveio", '<p class="sub">O item original foi apagado ou está no Lixo.</p>');
  const anexos = (it.fotos || []).map(f => ({ caminho: f, tipo: "image/*", nome: "foto" })).concat(it.anexos || []);
  return secao("De onde veio", "deondeveio", `<div class="cartao origem"><button type="button" class="corpo" data-acao="editar" data-id="${esc(it.id)}"><span class="titulo">${esc(it.titulo)}</span>
    <span class="meta"><span class="etq">${NOME_DA_LISTA[it.lista] || esc(it.lista)}</span>${etiquetas(Object.assign({}, it, { plano: null, nota: "", fotos: [], anexos: [] }))}</span></button>
    ${it.nota ? `<p class="nota">${esc(it.nota)}</p>` : ""}${blocoLinks(it)}${blocoAnexos(anexos)}</div>`);
}
const textoEsperando = l => (l.length ? `<p class="sub">Esperando ${esc(nomesDosPlanos(l))}.</p>` : "");
const botaoOutroPlano = (escalaId, rotulo) => `<div class="lt-outro"><button type="button" class="bt leve" data-acao="outro-plano" data-escala="${esc(escalaId || "")}">${ICO.planos}${rotulo}</button>${ajuda("convergencia")}</div>`;
/* Uma escala na linha do tempo: o numero (ou o check) e o botao de concluir; o nome, a estimativa, os planos que chegam,
   os passos e as tarefas dela, a linha do passo novo e Outro plano antes. */
function cartaoDaEscala(p, e, numero) {
  const acoes = acoesDoPlano(p.id, e.id), daVez = p.estado === "em_voo" && trechoDaVez(p) === e, id = esc(e.id), pid = esc(p.id);
  return `<li class="lt-escala${e.feita ? " feita" : daVez ? " vez" : ""}" id="escala-${id}">
    <button type="button" class="lt-num" data-acao="escala-feita" data-plano="${pid}" data-id="${id}" aria-label="${e.feita ? "Reabrir" : "Concluir"} a escala ${numero}">${e.feita ? ICO.check : numero}</button>
    <div class="lt-corpo"><div class="lt-cab"><div class="lt-txt"><span class="lt-nome">${esc(e.nome)}</span><button type="button" class="est" data-acao="escala-editar" data-id="${id}" data-plano="${pid}">${e.data ? esc(textoDaEstimativa(e.data)) : "pôr estimativa (opcional)"}</button></div>
      <span class="lt-lado"><button type="button" class="bt-icone" data-acao="escala-editar" data-id="${id}" data-plano="${pid}" aria-label="Editar a escala">${ICO.lapis}</button><button type="button" class="bt-icone" data-acao="escala-apagar" data-plano="${pid}" data-id="${id}" aria-label="Apagar a escala">${ICO.lixo}</button></span></div>
      ${planosQueChegam(p.id, e.id).map(q => linhaDoVoo(q, p.id, e.id)).join("")}${daVez ? textoEsperando(planosEsperados(p)) : ""}
      ${acoes.length ? listaDoPlano(p, acoes, e.id) : '<p class="sub">Nenhum passo nesta escala ainda.</p>'}
      <form class="rapido" data-form="passo-escala" data-escala="${id}" autocomplete="off"><input type="text" name="t" id="passo-${id}" placeholder="Novo passo desta escala…" aria-label="Novo passo desta escala" enterkeyhint="done"><button class="bt" type="submit">Adicionar</button></form>
      ${botaoOutroPlano(e.id, "Outro plano antes")}</div></li>`;
}
/* O fim da linha do tempo: o destino, os planos que chegam direto nele e Outro plano antes do destino. */
function plNoDoDestino(p) {
  const voando = p.estado === "em_voo";
  return `<li class="lt-destino${p.estado === "pousou" ? " feita" : ""}"><span class="lt-num lt-bandeira" aria-hidden="true">${ICO.bandeira}</span>
    <div class="lt-corpo"><div class="lt-txt"><span class="rotulo">Destino</span><span class="lt-nome">${esc(p.destino)}</span></div>
      ${planosQueChegam(p.id, null).map(q => linhaDoVoo(q, p.id, null)).join("")}${voando && !trechoDaVez(p) ? textoEsperando(planosEsperados(p)) : ""}
      ${botaoOutroPlano(null, "Outro plano antes do destino")}</div></li>`;
}
function plLinhaDoTempo(p) {
  return (p.escalas.length ? "" : '<p class="sub">Sem escalas ainda. Adicione a primeira etapa abaixo; um plano também pode ser feito só de outros planos.</p>')
    + `<ol class="linha-tempo">${p.escalas.map((e, k) => cartaoDaEscala(p, e, k + 1)).join("")}${plNoDoDestino(p)}</ol>`;
}
/* o destino final so convida a pousar quando algum voo chega nele e todos ja pousaram */
const plPodePousar = p => p.estado === "em_voo" && !trechoDaVez(p) && (!p.final || (planosQueChegam(p.id).length > 0 && planosEsperados(p).length === 0));
function plFaixaDaVez(p) {
  const v = vezPendente(p);
  if (!v) return "";
  return `<div class="aviso pl-vez"><span>Chegou a vez de “${esc(v.nome)}”: ${plural(v.passos.length, "passo pode virar tarefa", "passos podem virar tarefa")}.</span>
    <span class="av-botoes">${ajuda("vez")}<button type="button" class="bt forte" data-acao="vez-abrir" data-id="${esc(p.id)}">Escolher</button><button type="button" class="bt" data-acao="vez-depois" data-id="${esc(p.id)}">Agora não</button></span></div>`;
}
function plTempestades(p) {
  const linhas = p.tempestades.map(s => {
    const e = p.escalas.find(x => x.id === s.escala), id = esc(s.id);
    return `<div class="tempestade${s.resolvida ? " passou" : ""}"><span class="ico">${s.resolvida ? ICO.sol : ICO.nuvem}</span>
      <span class="txt"><b>${esc(s.nome)}</b>${e ? `<small>antes de: ${esc(e.nome)}</small>` : ""}${s.planoB ? `<small>Desvio: ${esc(s.planoB)}</small>` : ""}</span>
      <span class="lado"><button type="button" class="bt leve" data-acao="tempestade-passou" data-id="${id}">${s.resolvida ? "Voltou" : "Passou"}</button><button type="button" class="bt-icone" data-acao="tempestade-apagar" data-id="${id}" aria-label="Apagar o risco “${esc(s.nome)}”">${ICO.lixo}</button></span></div>`;
  }).join("");
  return `<div class="fichas">${linhas || vazio("Céu limpo", "Nenhum risco anotado. O que pode dar errado no caminho?")}</div><div><button type="button" class="bt" data-acao="nova-tempestade">${ICO.nuvem}Anotar um risco</button></div>`;
}
function plDiario(p) {
  const linhas = (p.diario || []).slice().reverse().map(d => `<li><span class="quando">${esc(new Date(d.t).toLocaleDateString("pt-BR"))}</span><span>${esc(d.texto).replace(/\n/g, "<br>")}</span></li>`).join("");
  return `<form data-form="diario" class="col pl-diario" autocomplete="off">${campo("Nova anotação", '<textarea id="diario-t" name="t" rows="2" placeholder="Decisão, link, anotação…"></textarea>')}
    <div><button class="bt" type="submit">Anotar</button></div></form>${linhas ? `<ul class="diario">${linhas}</ul>` : ""}`;
}
function telaPlano(p) {
  const n = p.escalas.length, feitas = p.escalas.filter(e => e.feita).length, prox = trechoDaVez(p), voando = p.estado === "em_voo";
  const pct = Math.round(progressoDoPlano(p) * 100), milhas = milhasVoadasDoPlano(p), passou = voando && p.data && p.data < diaISO(), soltos = acoesDoPlano(p.id, null);
  plLigarMapaDepois();
  const placa = p.estado === "pousou" ? "POUSO CONFIRMADO" : `${pct}% DO CAMINHO${milhas > 0 ? ` · ${milhas} MILHAS VOADAS` : ""}${passou ? " · ESTIMATIVA PASSOU" : ""}`;
  const proxima = prox ? "PRÓXIMA ESCALA: " + esc(prox.nome.toUpperCase().slice(0, 34)) : n ? "TODAS AS ESCALAS FEITAS" : "SEM ESCALAS";
  return [
    `<header class="pl-cab"><div class="pl-cab-linha"><button type="button" class="bt leve" data-acao="fechar-plano">${ICO.voltar}Planos</button>
      <span class="av-botoes"><button type="button" class="bt" data-acao="plano-ver-no-mapa">${ICO.planos}Ver no mapa</button><button type="button" class="bt" data-acao="editar-plano">${ICO.lapis}Editar</button>${Cap.amostra ? `<button type="button" class="bt ceu" data-acao="copiloto">Copiloto</button>${ajuda("copiloto")}` : ""}</span></div>
      <div class="pl-titulo"><h2 class="pl-destino">${esc(p.destino)}</h2>${ajuda("planos")}</div>${p.final || p.estado === "pousou" ? `<span class="meta">${p.final ? '<span class="etq mag">destino final</span>' : ""}${p.estado === "pousou" ? '<span class="etq ver">pousou</span>' : ""}</span>` : ""}
      ${p.porque ? `<p class="sub">Porque: ${esc(p.porque)}</p>` : ""}${blocoOndeChega(p)}</header>`,
    blocoDeOndeVeio(p),
    `<div class="mapa"><div class="ceu"><canvas id="mapa" role="img" aria-label="Mapa do plano: ${pct}% do caminho, ${feitas} de ${n} escalas"></canvas></div>
      <p class="placa">${placa}<br>${proxima}${p.data ? "<br>POUSO ESTIMADO: " + esc(diaMes(p.data)) : ""}${milhas > 0 && p.estado !== "pousou" ? " " + ajuda("milhasvoadas") : ""}</p></div>`,
    plPodePousar(p) ? `<div class="aviso pl-pousar"><span>${n ? "Todas as escalas concluídas. Pista liberada." : "Nenhuma escala por concluir. Dá para pousar quando quiser."}</span>
      <span class="av-botoes">${ajuda("pousar")}<button type="button" class="bt forte" data-acao="pousar" data-id="${esc(p.id)}">Pousar</button></span></div>` : "",
    plFaixaDaVez(p),
    secao("Escalas", "escalas", plLinhaDoTempo(p) + linhaRapida("escala", "Nova escala (etapa)…"), botaoMudarOrdem(p)),
    soltos.length ? secao("Sem escala", "semescala", listaDoPlano(p, soltos, null)) : "",
    secao("Tempestades", "tempestades", plTempestades(p)),
    secao("Diário de bordo", "diario", plDiario(p)),
    `<div class="pl-fim">${p.estado === "pousou" ? `<button type="button" class="bt" data-acao="decolar-de-novo">Voltar para o ar</button>${ajuda("voltaraoar")}` : ""}
      <button type="button" class="bt perigo" data-acao="apagar-plano">${ICO.lixo}Apagar plano</button>${ajuda("apagarplano")}</div>`,
  ].filter(Boolean).join("\n");
}

/* ---------- o mapa ---------- */
/* Depois do desenho da pagina (o canvas ja esta no lugar) o mapa liga; o de antes para. Sem canvas de verdade, nada. */
function plLigarMapaDepois() {
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(plLigarMapa);
  else setTimeout(plLigarMapa, 0);
}
/* Cada desenho da tela troca o canvas, e o mapa e ligado de novo. O aviao parte de onde o mapa anterior o deixou (no meio
   do voo, se ainda voava): assim o voo da "Escala concluida" segue inteiro mesmo com dois desenhos seguidos (concluir
   desenha, o banco confirma e desenha de novo). Sem mapa anterior deste plano, parte do progresso ja mostrado
   (plProgAnterior): o avanco feito fora da tela do plano voa uma vez, quando ele abre o plano. */
function plLigarMapa() {
  const antes = plMapa && typeof plMapa.posicao === "function" ? plMapa.posicao() : null;
  if (plMapa) { plMapa.parar(); plMapa = null; }
  const tela = document.getElementById("mapa"), p = T.rota === "planos" && T.planoAberto ? PV.planos.get(T.planoAberto) : null;
  if (!tela || typeof tela.getContext !== "function" || !p || p.estado === "rascunho") return;
  const irParaEscala = id => { const el = document.getElementById("escala-" + id); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const de = antes && antes.plano === p.id && typeof antes.pos === "number" ? antes.pos : plProgAnterior.has(p.id) ? plProgAnterior.get(p.id) : 0;
  plMapa = ligarMapa(tela, irParaEscala, abrirPlano);
  plMapa.atualizar(p, de);
  plProgAnterior.set(p.id, progressoDoPlano(p));
}

/* ---------- escalas e pouso ---------- */
function abrirEscala(planoId, escalaId) {
  const p = PV.planos.get(planoId), e = p && p.escalas.find(x => x.id === escalaId);
  if (!e) { brinde("Esta escala não existe mais."); return desenhar(); }
  const ES = { planoId, escalaId, nome: e.nome, data: e.data || "" }, campos = { nome: ES.nome, data: ES.data };  // ES: como estava ao abrir
  botoesMudaram();
  abrirFolha({ ES, classe: "pequena",
    guardar() { if (temCampo("#es-nome")) { campos.nome = valor("#es-nome"); campos.data = valor("#es-data"); } },
    desenhar: () => cabecalhoFolha("Editar a escala", "escalas") + `<form data-form="escala-salvar" autocomplete="off" class="col">
      ${campo("Nome", `<input type="text" id="es-nome" value="${esc(campos.nome)}">`)}
      ${campo("Estimativa (opcional, não toca)", `<input type="date" id="es-data" value="${esc(campos.data)}">`, "estimativa")}
      ${rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">Salvar</button>')}</form>` });
}
/* Grava so o que ele mudou na folha, no plano vivo. */
function salvarEscala() {
  const ES = folhaAtual && folhaAtual.ES;
  if (!ES) return;
  const nome = valor("#es-nome").trim(), data = valor("#es-data"), p = PV.planos.get(ES.planoId);
  fecharFolha();
  if (!p || !p.escalas.some(e => e.id === ES.escalaId)) return brinde("Esta escala não existe mais.");
  if ((!nome || nome === ES.nome) && data === ES.data) return;
  mudarPlano(ES.planoId, x => {
    const e = x.escalas.find(y => y.id === ES.escalaId);
    if (nome && nome !== ES.nome) e.nome = nome;
    if (data !== ES.data) { if (data) e.data = data; else delete e.data; }
  });
}
/* Se falta algo, pergunta. Confirmar muda so o plano: passos e tarefas ficam como estao. */
function seNadaFaltar(falta, pergunta, rotulo, fazer) {
  const texto = textoDoQueFalta(falta);
  if (texto) confirmar(`${texto} ${pergunta}`, rotulo, fazer); else fazer();
}
/* Concluir celebra (nivel 3) depois de gravar. A ultima escala pergunta se ja e para pousar, dizendo o que falta. */
function concluirEscala(planoId, escalaId) {
  const p = PV.planos.get(planoId), e = p && p.escalas.find(x => x.id === escalaId);
  if (!e) { brinde("Esta escala não existe mais."); return desenhar(); }
  const marcar = feita => mudarPlano(planoId, x => { const y = x.escalas.find(z => z.id === escalaId); if (y) y.feita = feita; });
  botoesMudaram();
  if (e.feita) {  // reabrir: os passos dela voltam a chamar
    marcar(false);
    for (const i of passosAbertos(planoId, escalaId)) if (i.depois) { const x = copia(i); delete x.depois; Banco.item(x); }
    return desenhar();
  }
  return seNadaFaltar(faltaNaEscala(p, escalaId), "Concluir a escala mesmo assim?", "Concluir", () => {
    if (!marcar(true)) return;
    celebrar(NIVEIS.escala);
    const agora = PV.planos.get(planoId);
    if (agora && trechoDaVez(agora)) { brinde("Escala concluída. O avião avançou."); return abrirVezSePendente([planoId]); }
    if (agora && plPodePousar(agora)) return confirmar(["Última escala feita.", textoDoQueFalta(faltaNoPlano(agora)), "Pousar?"].filter(Boolean).join(" "), "Pousar", () => pousarAgora(planoId));
    brinde("Última escala feita. Pista de pouso à vista.");
  });
}
function pousarPlano(id) {
  const p = PV.planos.get(id);
  if (!p || p.estado !== "em_voo" || trechoDaVez(p)) return desenhar();
  return seNadaFaltar(faltaNoPlano(p), "Pousar mesmo assim?", "Pousar", () => pousarAgora(id));
}
/* Grava o pouso; so depois celebra (nivel 5, POUSOU) e da um brinde so. O plano onde ele chega pode ter a vez agora. */
function pousarAgora(id) {
  const p = PV.planos.get(id);
  if (!p || p.estado !== "em_voo") return desenhar();
  if (!mudarPlano(id, x => { x.estado = "pousou"; x.diario = (x.diario || []).concat({ t: agora(), texto: "Pouso confirmado." }); })) return;
  celebrar(NIVEIS.plano, { texto: "POUSOU", carimbo: true });
  const onde = ondeChega(p).filter(o => o.plano.estado === "em_voo"), o = onde[0];
  const faltam = o ? planosQueChegam(o.plano.id, o.escala ? o.escala.id : null).filter(q => q.estado !== "pousou") : [];
  const nome = o && (o.escala ? o.escala.nome : o.plano.destino);
  brinde(!o ? "Pouso confirmado. Parabéns pelo voo." : faltam.length ? `Pousou. “${nome}” ainda espera ${nomesDosPlanos(faltam)}.` : `Pousou. “${nome}” não espera mais nenhum plano.`);
  abrirVezSePendente(onde.map(x => x.plano.id));
}

/* ---------- chegou a vez da escala ---------- */
/* Folha "viva": so tem botoes (nenhum campo), entao se redesenha quando os dados mudam. Virar tarefa e a ficha abrem
   por cima dela (a pilha) e, ao fechar, ela volta com um passo a menos. */
const passosDaVez = p => (p && p.estado === "em_voo" ? passosAbertos(p.id, idDoTrecho(p)) : []);
function abrirVez(id) {
  botoesMudaram();
  abrirFolha({
    V: { id }, viva: true,
    desenhar() {
      const p = PV.planos.get(id), passos = passosDaVez(p), e = p && trechoDaVez(p);
      if (!passos.length) return cabecalhoFolha("Chegou a vez", "vez") + vazio("Nenhum passo para decidir", "Os passos desta parte já foram decididos.") +
        rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>');
      return cabecalhoFolha(`Chegou a vez de “${esc(e ? e.nome : p.destino)}”`, "vez") + `<p class="sub">Plano: ${esc(p.destino)}. Quais passos viram tarefa agora?</p>${fichas(passos)}` +
        `<div class="rodape entre"><button type="button" class="bt" data-acao="vez-depois" data-id="${esc(id)}">Agora não</button><button type="button" class="bt forte" data-acao="vez-todas">Virar todas, sem data</button></div>`;
    },
  });
}
/* Abre no maximo uma, de preferencia a do plano que esta na tela. As outras ficam em Hoje. */
function abrirVezSePendente(planoIds) {
  const pendentes = planoIds.filter(id => PV.planos.has(id) && vezPendente(PV.planos.get(id)));
  if (pendentes.length) abrirVez(pendentes.includes(T.planoAberto) ? T.planoAberto : pendentes[0]);
}
function adiarPassos(planoId) {
  for (const i of passosDaVez(PV.planos.get(planoId))) if (!i.depois) { const x = copia(i); x.depois = true; Banco.item(x); }
  botoesMudaram();
  if (folhaAtual && folhaAtual.V) fecharFolha(); else desenhar();
  brinde("Os passos continuam no plano e aparecem na revisão semanal. Um passo novo volta a chamar.");
}
function virarTodas() {
  const V = folhaAtual && folhaAtual.V;
  if (!V) return;
  const ids = [];
  for (const i of passosDaVez(PV.planos.get(V.id))) if (!virarTarefa(i, { modo: "sem" })) { Banco.item(i); ids.push(i.id); }
  botoesMudaram();
  fecharFolha();
  if (ids.length) brinde(`${plural(ids.length, "passo virou tarefa", "passos viraram tarefas")}, sem data.`, () => {
    for (const x of ids.map(acharItem)) if (x && x.lista === "proximas" && !x.feitoEm) { voltarAPasso(x); Banco.item(x); }
  });
}

/* ---------- as listas: Voos e Destinos ---------- */
/* A proxima acao aberta do plano: no trecho da vez, a tarefa antes do passo; sem nada ali, a primeira aberta do plano. */
function plProximaAcao(p) {
  const abertas = l => l.filter(i => !i.feitoEm), vez = abertas(acoesDoPlano(p.id, idDoTrecho(p))), todas = abertas(acoesDoPlano(p.id));
  return vez.find(i => i.lista !== "passo") || vez[0] || todas.find(i => i.lista !== "passo") || todas[0] || null;
}
function cartaoPlano(p) {
  const n = p.escalas.length, feitas = p.escalas.filter(e => e.feita).length, prog = progressoDoPlano(p), prox = p.estado === "em_voo" ? plProximaAcao(p) : null;
  const finais = ondeChega(p).filter(o => o.plano.final && o.plano.estado === "em_voo").map(o => `<span class="etq mag">chega em “${esc(o.plano.destino)}”</span>`).join("");
  return `<button type="button" class="plano-cartao" data-acao="abrir-plano" data-id="${esc(p.id)}"><span class="ceu-mini">${miniRota(p)}</span>
    <span class="pl-dados"><span class="pl-nome">${esc(p.destino)}</span>
      <span class="meta"><span class="etq">${feitas}/${plural(n, "escala", "escalas")}</span>${p.data ? `<span class="etq">pouso estimado ${esc(diaMes(p.data))}</span>` : ""}${p.estado === "pousou" ? '<span class="etq ver">pousou</span>' : ""}${finais}</span>
      ${prox ? `<span class="pl-prox"><span class="rotulo">Próxima ação</span>${esc(prox.titulo)}</span>` : ""}</span>
    <span class="pl-pct">${anel(prog, 40)}<span class="mono">${Math.round(prog * 100)}%</span></span></button>`;
}
/* Os planos em voo que chegam em p, em todos os niveis, recuados. `caminho` segura os circulos. */
function linhasRecuadas(p, caminho = [p.id]) {
  return planosQueChegam(p.id).filter(q => q.estado === "em_voo" && !caminho.includes(q.id))
    .map(q => `<div class="recuo" style="--nivel:${Math.min(caminho.length, 4)}">${linhaDoVoo(q)}</div>${linhasRecuadas(q, [...caminho, q.id])}`).join("");
}
function linhaDoRascunho(p) {
  const onde = ondeChega(p).map(o => `“${o.escala ? o.escala.nome : o.plano.destino}”`).join(" e ");
  return `<div class="linha-voo rascunho"><span class="lv-txt"><b>${esc(p.destino || "Sem destino")}</b><small>${plural(p.escalas.length, "escala", "escalas")}${onde ? `. Chega em ${esc(onde)}` : ""}</small></span>
    <span class="av-botoes"><button type="button" class="bt forte" data-acao="voo-abrir" data-id="${esc(p.id)}">Continuar</button><button type="button" class="bt perigo" data-acao="rascunho-apagar" data-id="${esc(p.id)}">Apagar</button></span></div>`;
}
const TEXTO_APAGAR_RASCUNHO = "Apagar este rascunho? Os passos dele vão para o Lixo. O item de origem e os planos que chegam nele continuam.";
/* Os voos de cima: em voo, fora os destinos finais, e sem chegar em outro voo (o que chega num destino final fica
   aqui, ja que o destino mora em Destinos). Num circulo, um deles entra, para nenhum sumir. */
function plVoosDeCima() {
  const voando = planosVivos().filter(p => !p.final), vistos = new Set();
  const marcar = p => { if (vistos.has(p.id)) return; vistos.add(p.id); planosQueChegam(p.id).filter(q => q.estado === "em_voo" && !q.final).forEach(marcar); };
  const saida = voando.filter(p => !ondeChega(p).some(o => o.plano.estado === "em_voo" && !o.plano.final));
  saida.forEach(marcar);
  for (const p of voando) if (!vistos.has(p.id)) { saida.push(p); marcar(p); }
  return saida;
}
const plGrupo = p => `<div class="grupo-plano">${cartaoPlano(p)}${linhasRecuadas(p)}</div>`;
function listaEmVoo() {
  const porData = (a, b) => b.mudado - a.mudado, todos = [...PV.planos.values()];
  const rascunhos = todos.filter(p => p.estado === "rascunho").sort(porData), pousados = todos.filter(p => p.estado === "pousou").sort(porData), deCima = plVoosDeCima();
  return `<div class="pl-novo"><button type="button" class="bt forte" data-acao="novo-plano">${ICO.planos}Novo plano</button>${ajuda("tras")}</div>`
    + (rascunhos.length ? secao("Rascunhos", "rascunho", `<div class="fichas">${rascunhos.map(linhaDoRascunho).join("")}</div>`) : "")
    + (deCima.length ? secao("No ar", "voos", `<div class="cartoes">${deCima.map(plGrupo).join("")}</div>`)
      : vazio("Nenhum voo no ar", "Tem um desejo que pede mais de um passo? Monte o plano de trás para frente."))
    + (pousados.length ? secaoRecolhivel("pl-pousados", `Pousados <span class="conta">${pousados.length}</span>`, `<div class="cartoes">${pousados.map(cartaoPlano).join("")}</div>`, false, "pousados") : "");
}
/* Os destinos finais em voo, uma rota de cada vez (a que foi apagada vale como "Sem rota"), com os voos recuados. */
function listaDeDestinos() {
  const finais = planosVivos().filter(p => p.final), nomes = [...rotas().map(r => [r.id, r.nome]), [null, "Sem rota"]];
  const grupos = nomes.map(([id, nome]) => [nome, finais.filter(p => rotaDoPlano(p) === id)]).filter(([, l]) => l.length)
    .map(([nome, l]) => `<h3 class="rotulo">${esc(nome)}</h3><div class="cartoes">${l.map(plGrupo).join("")}</div>`).join("");
  const novo = `<button type="button" class="bt forte" data-acao="novo-destino-final">${ICO.planos}Novo destino final</button>`;
  return `<div class="pl-novo">${novo}${ajuda("destinofinal")}</div>`
    + (grupos ? secao("Destinos finais", "destinofinal", grupos) : vazio("Nenhum destino final", "Uma meta grande de uma rota da vida, como “loja própria vendendo sozinha”. Os voos chegam nela."));
}
const plSubAtual = () => (PL_SUBS.some(([v]) => v === T.subs.planos) ? T.subs.planos : "voos");
function telaPlanos() {
  const aberto = PV.planos.get(T.planoAberto);
  if (aberto && aberto.estado !== "rascunho") return telaPlano(aberto);
  const processo = T.processoAberto && typeof procTela === "function" ? PV.processos.get(T.processoAberto) : null;
  if (processo) return procTela(processo);  // a tela do processo (telas-processos.js), no lugar da lista, como a do plano
  const sub = plSubAtual(), emObras = nome => vazio(nome, "Esta parte da cabine ainda está sendo montada.");
  const corpo = sub === "destinos" ? listaDeDestinos()
    : sub === "processos" ? (typeof telaProcessos === "function" ? telaProcessos() : emObras("Processos"))
    : sub === "hangar" ? (typeof telaHangar === "function" ? telaHangar() : emObras("Hangar"))
    : sub === "mapa" ? telaMapa()
    : listaEmVoo();
  return `<nav class="pl-subs" aria-label="Partes dos planos">${pilulas(PL_SUBS, sub, "planos-sub")}${ajuda("planossubs")}</nav>\n${corpo}`;
}

/* ---------- novo destino final ---------- */
function abrirDestinoFinal() {
  const DF = { rota: "", destino: "", porque: "", data: "" };
  botoesMudaram();
  abrirFolha({
    DF,
    guardar() { if (temCampo("#df-destino")) lerDestinoFinal(DF); },
    desenhar() {
      const pil = (v, rot, on) => `<button type="button" class="pilula" data-acao="df-rota" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
      return cabecalhoFolha("Novo destino final", "destinofinal")
        + campo("O que é chegar lá?", `<input type="text" id="df-destino" data-foco value="${esc(DF.destino)}" placeholder="Ex.: loja própria vendendo sozinha">`)
        + campo("Por que isso importa?", `<input type="text" id="df-porque" value="${esc(DF.porque)}" placeholder="O motivo é o combustível">`)
        + campo("Rota", `<div class="trilho" role="group" aria-label="Rota">${pil("", "Sem rota", !rotaPorId(DF.rota)) + rotas().map(r => pil(r.id, r.nome, DF.rota === r.id)).join("")}</div>`, "rota")
        + campo("Pouso estimado (opcional)", `<input type="date" id="df-data" value="${esc(DF.data)}">`, "estimativa")
        + rodape('<button type="button" class="bt" data-acao="df-perguntas">Responder perguntas</button><button type="button" class="bt forte" data-acao="df-criar">Criar</button>');
    },
  });
}
/* O que ele escreveu na folha passa para DF antes de qualquer redesenho. */
function lerDestinoFinal(DF) {
  DF.destino = valor("#df-destino"); DF.porque = valor("#df-porque"); DF.data = valor("#df-data");
  return DF;
}

/* ---------- tempestade e editar o plano ---------- */
function abrirTempestade(p) {
  const TS = { planoId: p.id, nome: "", escala: (p.escalas.find(e => !e.feita) || p.escalas[0] || {}).id || "", planoB: "" };
  botoesMudaram();
  abrirFolha({
    TS,
    guardar() { if (temCampo("#s-nome")) { TS.nome = valor("#s-nome"); TS.escala = valor("#s-escala"); TS.planoB = valor("#s-b"); } },
    desenhar() {
      const x = PV.planos.get(TS.planoId) || p;
      const opcoes = x.escalas.map(e => `<option value="${esc(e.id)}"${e.id === TS.escala ? " selected" : ""}>${esc(e.nome.slice(0, 50))}</option>`).join("") || '<option value="">(plano sem escalas)</option>';
      return cabecalhoFolha("Anotar um risco", "tempestades")
        + campo("O que pode atrapalhar?", `<input type="text" id="s-nome" data-foco value="${esc(TS.nome)}">`)
        + campo("Antes de qual escala?", `<select id="s-escala">${opcoes}</select>`)
        + campo("O desvio: se acontecer, eu…", `<input type="text" id="s-b" value="${esc(TS.planoB)}">`)
        + rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt forte" data-acao="tempestade-salvar">Anotar</button>');
    },
  });
}
/* A rota do plano em pilulas, como no assistente. O rumo antigo fica guardado e so aparece como dica, quando o plano
   nao tem rota e o rumo nao casa com nenhuma. Salvar grava so o que mudou na folha. */
function abrirEdicaoDoPlano(p) {
  const rota = rotaPorId(p.rota) ? p.rota : (p.rota !== "" && rotaDoRumo(p.rumo)) || "";
  const semRota = p.rota == null || (p.rota !== "" && !rotaPorId(p.rota));
  const ao = { destino: p.destino, porque: p.porque || "", data: p.data || "" };
  const PE = { id: p.id, rota, rotaAoAbrir: rota, dica: semRota && p.rumo && !rotaDoRumo(p.rumo) ? p.rumo : "", ao, campos: Object.assign({}, ao) };
  botoesMudaram();
  abrirFolha({
    PE,
    guardar() { if (temCampo("#p-destino")) lerEdicaoDoPlano(PE); },
    desenhar() {
      const pil = (v, rot, on) => `<button type="button" class="pilula" data-acao="plano-rota" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
      return cabecalhoFolha("Editar plano", "planos")
        + campo("Destino", `<input type="text" id="p-destino" value="${esc(PE.campos.destino)}">`)
        + campo("Por que importa", `<input type="text" id="p-porque" value="${esc(PE.campos.porque)}">`)
        + campo("Pouso estimado (opcional)", `<input type="date" id="p-data" value="${esc(PE.campos.data)}">`, "estimativa")
        + campo("Rota", `<div class="trilho" role="group" aria-label="Rota">${pil("", "Sem rota", !rotaPorId(PE.rota)) + rotas().map(r => pil(r.id, r.nome, PE.rota === r.id)).join("")}</div>` +
          (PE.dica && !rotaPorId(PE.rota) ? `<p class="sub">Rumo antigo: “${esc(PE.dica)}”</p>` : ""), "rota")
        + rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt forte" data-acao="plano-salvar">Salvar</button>');
    },
  });
}
/* O que ele escreveu passa para PE antes de qualquer redesenho. */
function lerEdicaoDoPlano(PE) {
  PE.campos = { destino: valor("#p-destino"), porque: valor("#p-porque"), data: valor("#p-data") };
  return PE;
}
function salvarEdicaoDoPlano() {
  const PE = folhaAtual && folhaAtual.PE;
  if (!PE) return;
  const { destino, porque, data } = lerEdicaoDoPlano(PE).campos, mudou = {};
  if (destino.trim() && destino.trim() !== PE.ao.destino) mudou.destino = destino.trim();
  if (porque.trim() !== PE.ao.porque) mudou.porque = porque.trim();
  if (data !== PE.ao.data) mudou.data = data || null;
  if (PE.rota !== PE.rotaAoAbrir) mudou.rota = PE.rota;  // "" = ele escolheu Sem rota; o rumo nunca e gravado aqui
  fecharFolha();
  if (Object.keys(mudou).length) mudarPlano(PE.id, x => Object.assign(x, mudou));
}

/* ---------- os toques ---------- */
/* o texto da linha rapida: le e limpa o campo do proprio formulario */
function plLerLinha(form) {
  const el = form && form.querySelector ? form.querySelector('[name="t"]') : null, t = el ? String(el.value || "").trim() : "";
  if (el && t) el.value = "";
  return t;
}
const ACOES_PLANOS = {
  "planos-sub"(d) {
    T.subs.planos = PL_SUBS.some(([v]) => v === d.v) ? d.v : "voos"; T.planoAberto = null; T.processoAberto = null; T.ordenar = null;
    if (typeof procPararGravacao === "function") procPararGravacao();  // telas-processos.js: a gravacao nao segue sem a tela do processo
    if (T.subs.planos === "hangar" && typeof hgPedirArquivo === "function") hgPedirArquivo();  // o arquivo do equilibrio: ao entrar, nunca ao desenhar
    desenhar();
  },
  "abrir-plano"(d) { if (!toqueRepetido()) abrirPlano(d.id); },
  "fechar-plano"() { plFecharPlano(); },
  "editar-plano"() { const p = planoAberto(); if (p && !toqueRepetido()) abrirEdicaoDoPlano(p); },
  "plano-salvar"() { if (!toqueRepetido()) salvarEdicaoDoPlano(); },
  copiloto() { const p = planoAberto(); if (!p || toqueRepetido()) return; if (!Cap.amostra) return brinde("O copiloto só funciona com a página aberta dentro do Claude."); abrirCopiloto(p); },
  "copiloto-aceitar"() {
    const S = folhaAtual && folhaAtual.S, id = S && S.planoId;
    if (!S || !S.sug || toqueRepetido()) return;
    fecharFolha();
    if (mudarPlano(id, p => {
      S.sug.escalas.forEach((n, k) => { if (S.marca["e" + k]) p.escalas.push({ id: novoId(), nome: n, feita: false }); });
      S.sug.tempestades.forEach((s, k) => { if (S.marca["t" + k]) p.tempestades.push({ id: novoId(), nome: s.nome, planoB: s.planoB, escala: (p.escalas[p.escalas.length - 1] || {}).id || null, resolvida: false }); });
    })) brinde("Sugestões adicionadas ao plano.");
  },
  "nova-tempestade"() { const p = planoAberto(); if (p && !toqueRepetido()) abrirTempestade(p); },
  "tempestade-salvar"() {
    const TS = folhaAtual && folhaAtual.TS;
    if (!TS || toqueRepetido()) return;
    folhaAtual.guardar();
    const nome = TS.nome.trim();
    if (!nome) return brinde("Dê um nome ao risco.");
    fecharFolha();
    mudarPlano(TS.planoId, p => { p.tempestades.push({ id: novoId(), nome, escala: escalaValida(p, TS.escala), planoB: TS.planoB.trim(), resolvida: false }); });
  },
  "tempestade-passou"(d) {
    const p = planoAberto(), s = p && p.tempestades.find(x => x.id === d.id);
    if (!s || toqueRepetido()) return;
    const passou = !s.resolvida;
    botoesMudaram();
    if (mudarPlano(p.id, x => { const y = x.tempestades.find(z => z.id === d.id); if (y) y.resolvida = passou; }) && passou) brinde("Tempestade ficou para trás.");
  },
  "tempestade-apagar"(d) {
    const p = planoAberto(), k = p ? p.tempestades.findIndex(x => x.id === d.id) : -1;
    if (k < 0 || toqueRepetido()) return;
    const s = p.tempestades[k];
    botoesMudaram();
    if (mudarPlano(p.id, x => { x.tempestades = x.tempestades.filter(y => y.id !== d.id); }))
      brinde("Risco apagado.", () => mudarPlano(p.id, x => { if (!x.tempestades.some(y => y.id === s.id)) x.tempestades.splice(Math.min(k, x.tempestades.length), 0, s); }));
  },
  "decolar-de-novo"() {
    const p = planoAberto();
    if (!p || p.estado !== "pousou" || toqueRepetido()) return;
    botoesMudaram();
    if (mudarPlano(p.id, x => { x.estado = "em_voo"; x.diario = (x.diario || []).concat({ t: agora(), texto: "Voltou para o ar." }); })) brinde("O plano voltou para o ar.");
  },
  "apagar-plano"() { if (T.planoAberto && !toqueRepetido()) pedirParaApagarPlano(T.planoAberto); },
  "novo-destino-final"() { if (!toqueRepetido()) abrirDestinoFinal(); },
  "df-rota"(d) { const DF = folhaAtual && folhaAtual.DF; if (!DF) return; lerDestinoFinal(DF).rota = d.v; redesenharFolha("#nenhum"); },
  "df-criar"() {
    const DF = folhaAtual && folhaAtual.DF;
    if (!DF || toqueRepetido()) return;
    lerDestinoFinal(DF);
    const destino = DF.destino.trim();
    if (!destino) return brinde("Diga qual é o destino.");
    const p = novoPlano(Object.assign({ final: true, estado: "em_voo", destino, porque: DF.porque.trim(), data: DF.data || null }, rotaPorId(DF.rota) ? { rota: DF.rota } : {}));
    Banco.plano(p);
    abrirPlano(p.id);
  },
  "df-perguntas"() {
    const DF = folhaAtual && folhaAtual.DF;
    if (!DF || toqueRepetido()) return;
    lerDestinoFinal(DF);
    const destino = DF.destino.trim();
    fecharFolha();
    abrirAssistente({ final: true, destino, porque: DF.porque.trim(), rota: rotaPorId(DF.rota) ? DF.rota : "", data: DF.data || null, guardar: !!destino });
  },
  "escala-feita"(d) { if (!toqueRepetido()) concluirEscala(d.plano, d.id); },
  "escala-editar"(d) { if (!toqueRepetido()) abrirEscala(d.plano, d.id); },
  "escala-apagar"(d) {
    if (toqueRepetido()) return;
    confirmar("Apagar esta escala? Os passos e tarefas dela vão para “Sem escala”, e os planos que chegam nela passam a chegar no destino.", "Apagar",
      () => mudarPlano(d.plano, p => { p.escalas = p.escalas.filter(e => e.id !== d.id); }));
  },
  pousar(d) { if (!toqueRepetido()) pousarPlano(d.id); },
  "outro-plano"(d) { if (!toqueRepetido() && T.planoAberto) abrirOutroPlano(T.planoAberto, d.escala || null, { tela: T.planoAberto }); },
  "vez-abrir"(d) { if (!toqueRepetido() && d.id) abrirVez(d.id); },
  "vez-depois"(d) { if (!toqueRepetido() && d.id) adiarPassos(d.id); },
  "vez-todas"() { if (!toqueRepetido()) virarTodas(); },
  "mudar-ordem"() { if (!T.planoAberto) return; T.ordenar = T.ordenar === T.planoAberto ? null : T.planoAberto; botoesMudaram(); desenhar(); },
  "ordem-mover"(d) { moverNaOrdem(d.id, Number(d.dir)); },
  "rascunho-apagar"(d) {
    if (toqueRepetido()) return;
    confirmar(TEXTO_APAGAR_RASCUNHO, "Apagar rascunho", () => { apagarPlanoInteiro(d.id); desenhar(); brinde("Rascunho apagado."); });
  },
  "voo-abrir"(d) { if (!toqueRepetido()) abrirPlano(d.id); },
  "voo-desligar"(d) { if (!toqueRepetido()) { desligarPlano(d.id, d.de, d.escala || null); botoesMudaram(); } },
  "op-ligar"(d) {
    const OP = folhaAtual && folhaAtual.OP;
    if (!OP || toqueRepetido() || !ligarPlano(d.id, OP.planoId, OP.escalaId)) return;
    botoesMudaram();
    fecharFolha();
    brinde("Plano ligado. Ele agora chega aqui.");
  },
};
const ACOES_DESTINO = {
  /* a rota na folha "Editar plano" */
  "plano-rota"(d) {
    const PE = folhaAtual && folhaAtual.PE;
    if (!PE) return;
    lerEdicaoDoPlano(PE).rota = d.v || "";
    botoesMudaram();
    redesenharFolha("#nenhum");
  },
};
/* O passo novo numa escala do plano (escala que nao existe mais vale como sem escala). A linha "Novo passo desta escala…"
   e a revisao semanal (o plano sem proxima acao, na escala da vez) usam esta. */
function plNovoPasso(p, escalaId, titulo) {
  const it = novoItem({ titulo, lista: "passo", plano: p.id, escala: escalaValida(p, escalaId) });
  Banco.item(it);
  return it;
}
const FORMS_PLANOS = {
  "escala-salvar"() { salvarEscala(); return "folha"; },
  "passo-escala"(f) {
    const p = PV.planos.get(T.planoAberto), titulo = p ? plLerLinha(f) : "";
    if (!titulo) return;
    plNovoPasso(p, f && f.dataset ? f.dataset.escala : null, titulo);
  },
  /* a nova escala entra no fim da linha do tempo, logo antes do destino */
  escala(f) {
    const p = planoAberto(), nome = p ? plLerLinha(f) : "";
    if (nome) mudarPlano(p.id, x => { x.escalas.push({ id: novoId(), nome, feita: false }); });
  },
  diario(f) {
    const p = planoAberto(), texto = p ? plLerLinha(f) : "";
    if (texto) mudarPlano(p.id, x => { x.diario = (x.diario || []).concat({ t: agora(), texto }); });
  },
  /* cria o voo chegando naquele ponto e abre o assistente dele no lugar da folha (e do assistente de baixo, se houver) */
  "op-criar"() {
    const OP = folhaAtual && folhaAtual.OP;
    if (!OP || toqueRepetido()) return "folha";
    folhaAtual.guardar();
    const nome = OP.nome.trim();
    if (!nome) { brinde("Diga o que precisa de um plano próprio."); return "folha"; }
    if (!PV.planos.has(OP.planoId)) { brinde("Este plano não existe mais."); return "folha"; }
    const q = criarVoo(OP.planoId, OP.escalaId, nome);
    fecharFolha();
    abrirAssistente({ planoId: q.id, volta: OP.volta, tela: OP.tela });
    return "folha";
  },
};

registrarTela("planos", telaPlanos);
registrarAba("planos", "Planos", ICO.planos, 4);
/* voltar para Planos com o Hangar escolhido: o arquivo do equilibrio que ainda nao chegou e pedido de novo */
registrarEntrada("planos", () => { if (T.subs.planos === "hangar" && !T.planoAberto && typeof hgPedirArquivo === "function") hgPedirArquivo(); });
registrarAcoes({ ...ACOES_PLANOS, ...ACOES_DESTINO });
registrarForms(FORMS_PLANOS);

"use strict";
/* telas-mapa.js (4.5): a parte "Mapa" de Planos: a arvore de mapa.js desenhada recuada. Para ver e abrir, nao para editar:
   a seta ▸/▾ abre e fecha o galho, o "›" abre a coisa (o plano, a tarefa ou a lista). O que ficou aberto e lembrado neste
   aparelho (pv:mapa, como as outras escolhas de tela), nunca no banco. Rotas abrem sozinhas; o resto nasce fechado.
   Contrato da linha (a folha "Ver no mapa" usa): <div class="mp-linha mp-<tipo>" data-chave style="--nivel:n">, e a linha que
   acende leva mp-acesa por 2 s (em todo desenho desses 2 s: o eco do banco redesenha a tela logo depois). */

/* alvo: a chave a rolar ate depois do proximo desenho; acesa: { chave, ate }, a linha acesa ate esse instante */
const MP = { filtro: "", alvo: null, acesa: null };
const MP_CHAVE = "pv:mapa", MP_LIMITE = 400, MP_NIVEIS = 9, MP_ACESA = 2000;
let mpMemoria = null;  // a escolha desta pagina que o aparelho nao guardou (cheio, bloqueado): vale no lugar do que se le

registrarAjuda({
  mapa: ["Mapa", "Tudo o que está no ar, pendurado em quem manda em quê: rotas, planos, escalas, conexões e tarefas. O Pátio são as tarefas fora de plano. Toque numa linha para abrir ou fechar o galho; a seta › abre o plano, a tarefa ou a lista."],
});

/* ---------- o que ficou aberto ---------- */
function mpLer() {
  if (mpMemoria) return mpMemoria;
  try {
    const v = JSON.parse(lerDoAparelho(MP_CHAVE));
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch (e) { /* lixo ou nada: o padrao */ }
  return {};
}
function mpAberto(chave, memo) {
  const lembrado = (memo || mpLer())[chave];
  return typeof lembrado === "boolean" ? lembrado : String(chave).split("/").pop().startsWith("r:");
}
function mpLembrar(chave, aberto) {
  const novo = { ...mpLer() };
  delete novo[chave];  // sai e entra: o mais recente fica no fim
  novo[chave] = !!aberto;
  const todas = Object.keys(novo);
  for (const k of todas.slice(0, Math.max(0, todas.length - MP_LIMITE))) delete novo[k];
  mpGravar(novo);
}
/* Uma gravacao so. Se o aparelho nao ficou com ela, esta pagina segue com a dela (o que leu mais o que ele escolheu). */
function mpGravar(novo) {
  const texto = JSON.stringify(novo);
  gravarNoAparelho(MP_CHAVE, texto);
  mpMemoria = lerDoAparelho(MP_CHAVE) === texto ? null : novo;
}

/* ---------- o progresso de um plano: bolinhas, aviao na da vez e o placar ---------- */
/* O progresso em palavras (texto puro): o que as bolinhas dizem ao leitor de tela. */
function mpProgressoTexto(p) {
  const escalas = p.escalas || [], total = escalas.length;
  if (!total) return `sem escalas · ${plural(planosQueChegam(p.id).filter(mapaNoAr).length, "conexão", "conexões")}`;
  const feitas = escalas.filter(e => e.feita).length, vez = escalas.find(e => !e.feita);
  return vez ? `${feitas} de ${total} escalas, a próxima é ${vez.nome}` : `${total} de ${total} escalas, todas feitas`;
}
function mpProgresso(p) {
  const escalas = p.escalas || [], total = escalas.length, texto = mpProgressoTexto(p);
  if (!total) return `<span class="meta">${esc(texto)}</span>`;
  const feitas = escalas.filter(e => e.feita).length, vez = escalas.find(e => !e.feita);
  const bolinhas = escalas.map(e => (e.feita ? '<i class="mp-b feita"></i>' : e === vez ? `<i class="mp-b vez">${ICO.aviao}</i>` : '<i class="mp-b"></i>')).join("");
  return `<span class="mp-rota" role="img" aria-label="${esc(texto)}">${bolinhas}</span><span class="mp-placar mono">${feitas}/${total}</span>`;
}

/* ---------- as linhas ---------- */
function mpTexto(no) {
  const t = esc(no.titulo);
  if (no.tipo === "rota") return `${t} · ${no.planos ? plural(no.planos, "plano no ar", "planos no ar") : "nenhum plano no ar"}`;
  if (no.tipo === "patio") return `Pátio · ${plural(no.filhos.reduce((n, l) => n + l.filhos.length, 0), "tarefa fora de plano", "tarefas fora de plano")}`;
  if (no.tipo === "lista" || no.tipo === "pousados") return `${t} · ${no.filhos.length}`;
  if (no.tipo === "plano") return `<span class="mp-ico" aria-hidden="true">${ICO.aviao}</span>${t}${no.final ? ' <span class="etq mag">destino final</span>' : ""}`;
  if (no.tipo === "escala") return `${t}${no.feita ? ' <span class="etq ver">feita</span>' : ""}`;
  if (no.tipo === "item") return no.passoDoPlano ? `${t} <span class="etq">passo do plano</span>` : `<span class="mp-ico" aria-hidden="true">☐</span>${t}`;
  return t;
}
const mpAbrivel = no => no.tipo === "plano" || no.tipo === "item" || (no.tipo === "lista" && no.id !== "apagado");
/* O nome do que leva a coisa (a seta, ou a linha sem galho): "Ir para o plano X", nunca o "Abrir X" do galho ao lado. A
   linha sem galho e o botao inteiro: o nome dela leva tambem o que ela mostra (texto puro; quem chama escapa). */
const MP_IR = { plano: "Ir para o plano", item: "Ir para a tarefa", lista: "Ir para a lista" };
const mpIrPara = (no, ...mais) => [`${MP_IR[no.tipo]} ${no.titulo}`, ...mais.filter(Boolean)].join(", ");
const mpAcesa = chave => !!MP.acesa && MP.acesa.chave === chave && agora() < MP.acesa.ate;

function mpLinhas(no, nivel, memo, saida) {
  const aberto = mpAberto(no.chave, memo), n = Math.min(nivel, MP_NIVEIS), chave = esc(no.chave), t = esc(no.titulo);
  const classe = `mp-linha mp-${no.tipo}${no.passoDoPlano ? " mp-passo-plano" : ""}${mpAcesa(no.chave) ? " mp-acesa" : ""}`;
  const abre = `<div class="${classe}" data-chave="${chave}" style="--nivel:${n}">`;
  const dados = `data-tipo="${esc(no.tipo)}" data-id="${esc(no.id)}"`;
  const plano = no.tipo === "plano" ? PV.planos.get(no.id) : null;
  const prog = plano && plano.estado !== "pousou" ? mpProgresso(plano) : "";
  if (!no.filhos.length) {
    if (!mpAbrivel(no)) { saida.push(`${abre}<span class="mp-txt">${mpTexto(no)}</span></div>`); return; }
    const nome = mpIrPara(no, no.final && "destino final", prog && mpProgressoTexto(plano), no.passoDoPlano && "passo do plano");
    saida.push(`${abre}<button type="button" class="mp-galho mp-folha" data-acao="mapa-abrir" ${dados} aria-label="${esc(nome)}"><span class="mp-txt">${mpTexto(no)}</span>${prog ? `<span class="mp-prog">${prog}</span>` : ""}</button></div>`);
    return;
  }
  saida.push(`${abre}<button type="button" class="mp-galho" data-acao="mapa-galho" data-chave="${chave}" aria-expanded="${aberto}" aria-label="${aberto ? "Fechar" : "Abrir"} ${t}">` +
    `<span class="mp-seta" aria-hidden="true">${aberto ? "▾" : "▸"}</span><span class="mp-txt">${mpTexto(no)}</span></button>` +
    (mpAbrivel(no) ? `<button type="button" class="mp-abrir" data-acao="mapa-abrir" ${dados} aria-label="${esc(mpIrPara(no))}">›</button>` : "") +
    (prog ? `<div class="mp-prog">${prog}</div>` : "") + "</div>");
  if (!aberto) return;
  let rotulado = false;
  for (const f of no.filhos) {
    if (no.tipo === "escala" && f.tipo === "plano" && !rotulado) { rotulado = true; saida.push(`<p class="mp-rotulo" style="--nivel:${Math.min(nivel + 1, MP_NIVEIS)}">Conexões que chegam aqui</p>`); }
    mpLinhas(f, nivel + 1, memo, saida);
  }
}

function telaMapa() {
  let arv = mapaArvore(MP.filtro);  // os filtros nao dependem do filtro: a arvore sai uma vez so
  if (!mpFiltroValido(arv.filtros)) { MP.filtro = ""; arv = mapaArvore(""); }  // a rota do filtro sumiu: Tudo
  const memo = mpLer(), linhas = [];
  arv.galhos.forEach(g => mpLinhas(g, 0, memo, linhas));
  const vazia = !arv.torre.planos && !arv.galhos.some(g => g.tipo === "patio" || g.tipo === "pousados");
  const topo = `<header class="mp-torre"><span class="mp-torre-nome">TORRE</span> · ${plural(arv.torre.planos, "plano no ar", "planos no ar")} · ${arv.torre.patio} no pátio</header>` +
    `<div class="mp-ctrl">${pilulas(arv.filtros, MP.filtro, "mapa-filtro")}<button type="button" class="bt leve" data-acao="mapa-fechar-tudo">Fechar tudo</button>${ajuda("mapa")}</div>`;
  if (MP.alvo) mpAcenderDepois();
  return `${topo}\n` + (vazia ? vazio("Nada no ar", "Quando houver planos no ar ou tarefas abertas, elas aparecem aqui.") : `<div class="mp-arvore">${linhas.join("")}</div>`);
}
const mpFiltroValido = filtros => MP.filtro === "" || filtros.some(([v]) => v === MP.filtro);

/* ---------- acender a linha de uma chave (a folha "Ver no mapa") ---------- */
/* Depois do desenho: rola ate a linha uma vez e a acende por 2 s. A linha viva ganha a classe agora; os desenhos que
   vierem nesses 2 s a trazem de novo (mpLinhas), e o relogio apaga so a sua (outro Ver no mapa pode ter acendido outra). */
function mpAcenderDepois(tentativa = 0) {
  const roda = () => mpAcender(tentativa);
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(roda);
  else setTimeout(roda, 0);
}
const mpLinhasVivas = chave => (typeof document !== "undefined" && document.querySelectorAll ? [...document.querySelectorAll(".mp-linha")] : [])
  .filter(l => l.dataset && l.dataset.chave === chave);  // comparado em JS: a chave nunca vira seletor
function mpAcender(tentativa) {
  if (!MP.alvo) return;
  const el = mpLinhasVivas(MP.alvo)[0];
  if (!el) { if (tentativa < 4) mpAcenderDepois(tentativa + 1); else MP.alvo = null; return; }
  const acesa = MP.acesa = { chave: MP.alvo, ate: agora() + MP_ACESA };
  MP.alvo = null;
  const quieto = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (el.scrollIntoView) el.scrollIntoView({ block: "center", behavior: quieto ? "auto" : "smooth" });
  el.classList.add("mp-acesa");
  setTimeout(() => {
    if (MP.acesa !== acesa) return;
    MP.acesa = null;
    for (const l of mpLinhasVivas(acesa.chave)) l.classList.remove("mp-acesa");
  }, MP_ACESA);
}

/* ---------- toques ---------- */
registrarAcoes({
  "mapa-galho"(d) {
    if (toqueRepetido()) return;
    mpLembrar(d.chave, !mpAberto(d.chave));
    desenhar();
  },
  "mapa-abrir"(d) {
    if (toqueRepetido()) return;
    if (d.tipo === "plano") abrirPlano(d.id);
    else if (d.tipo === "item") abrirEdicao(d.id);
    else if (d.tipo === "lista") {
      if (d.id === "entrada") navegar("entrada");
      else if (d.id === "referencia") navegar("memoria", "anotacoes");
      else if (["proximas", "aguardando", "umdia"].includes(d.id)) navegar("acoes", d.id);
    }
  },
  "mapa-filtro"(d) { MP.filtro = mapaArvore("").filtros.some(([v]) => v === d.v) ? d.v : ""; desenhar(); },
  /* Uma gravacao so: as rotas fechadas. O resto ja nasce fechado, entao esquecer o que estava aberto fecha tudo. */
  "mapa-fechar-tudo"() {
    mpGravar(Object.fromEntries(mapaArvore("").galhos.filter(g => g.tipo === "rota").map(g => [g.chave, false])));
    desenhar();
  },
});

/* ---------- 4.5: da tarefa e do plano ao galho ---------- */
/* Abre Planos > Mapa com o galho da coisa aberto e a linha acesa. Devolve false (e avisa) quando ela nao esta no mapa. */
function verNoMapa(alvo) {
  const caminho = mapaCaminhoAte(mapaArvore(""), alvo);
  if (!caminho || !caminho.length) { brinde("Isto não está no mapa"); return false; }
  MP.filtro = "";
  for (const c of caminho.slice(0, -1)) mpLembrar(c, true);
  MP.alvo = caminho[caminho.length - 1];
  mpIrAoMapa();
  return true;
}
/* Sai do que estiver na tela para Planos > Mapa: fecha as folhas, para a gravacao do processo (a tela dele sai) e
   esquece o plano, o processo e a ordem abertos. O Ver no mapa e a rota do caminho da ficha passam por aqui. */
function mpIrAoMapa() {
  fecharTodasAsFolhas();
  if (typeof procPararGravacao === "function") procPararGravacao();
  T.planoAberto = null;
  T.processoAberto = null;
  T.ordenar = null;
  T.subs.planos = "mapa";
  botoesMudaram();  // a tela inteira troca: o segundo toque cairia numa linha do Mapa
  navegar("planos");
}

/* O caminho da tarefa, de cima para baixo: rota > planos que ela alimenta > plano > escala > mae > esta tarefa. */
function mpCaminhoDaFicha(it) {
  const p = PV.planos.get(planoDe(it));
  if (!p) return "";
  const id = esc(it.id), dono = it.plano ? it : maeDe(it), mae = maeDe(it);
  const elo = (v, extra, texto) => `<button type="button" class="mp-elo" data-acao="ficha-caminho" data-id="${id}" data-v="${v}"${extra}>${texto}</button>`;
  const nomeDe = q => esc(q.destino) || "(sem nome)";
  /* a cadeia inteira para cima (o caminho mostra os quatro mais perto); a rota e a do plano do alto dela, a raiz do
     galho no Mapa: a rota de um plano do meio (a dele mesmo) abriria um Mapa filtrado onde a tarefa nao esta */
  const acima = [], vistos = new Set([p.id]);
  for (let atual = p; ;) {
    const o = ondeChega(atual)[0];
    if (!o || vistos.has(o.plano.id)) break;
    vistos.add(o.plano.id);
    acima.unshift(o.plano);
    atual = o.plano;
  }
  const partes = [], rota = rotaPorId(rotaDoPlano(acima[0] || p));
  if (rota) partes.push(elo("rota", ` data-rota="${esc(rota.id)}"`, esc(rota.nome)));
  for (const q of acima.slice(-4).concat(p)) partes.push(elo("plano", ` data-plano="${esc(q.id)}"`, nomeDe(q)));
  const escala = dono ? escalaValida(p, dono.escala) : null;
  if (escala) partes.push(elo("escala", ` data-plano="${esc(p.id)}" data-escala="${esc(escala)}"`, `Escala ${p.escalas.findIndex(e => e.id === escala) + 1}`));
  if (mae) partes.push(elo("mae", "", esc(mae.titulo) || "(sem título)"));
  partes.push('<span aria-current="page">esta tarefa</span>');
  return `<nav class="mp-caminho" aria-label="Caminho desta tarefa">${partes.join('<span aria-hidden="true">›</span>')}</nav>`;
}

/* O Ver no mapa da ficha: no alto, sempre a vista (nunca numa secao fechada). So quando a coisa pode estar no mapa: a
   concluida, a do lixo e a da origem de um plano nunca estao. */
const mpVerNoMapaDaFicha = it => (mapaAberto(it)
  ? `<div class="mp-ver"><button type="button" class="bt" data-acao="ficha-ver-no-mapa" data-id="${esc(it.id)}">${ICO.planos}Ver no mapa</button></div>` : "");

/* A lista de Ligacoes da ficha: o plano e a escala, a mae, os passos abertos e o processo. Nada ligado, nada de lista. */
function mpLigacoesDaFicha(it) {
  const id = esc(it.id), li = [], p = PV.planos.get(planoDe(it)), mae = maeDe(it), abertos = passosAbertosDe(it.id);
  const lig = (acao, extra, corpo, rotulo) => `<button type="button" class="bt leve proc-link" data-acao="${acao}" data-id="${id}"${extra}${rotulo ? ` aria-label="${esc(rotulo)}"` : ""}>${corpo}${ICO.seta}</button>`;
  if (p) {
    const dono = it.plano ? it : mae, e = dono ? escalaValida(p, dono.escala) : null;
    li.push(`<li>${lig("ficha-caminho", ` data-v="plano" data-plano="${esc(p.id)}"`, `<span>${esc(p.destino) || "(sem nome)"}</span>${p.estado === "pousou" ? "" : mpProgresso(p)}`)}</li>`);
    if (e) li.push(`<li>${lig("ficha-caminho", ` data-v="escala" data-plano="${esc(p.id)}" data-escala="${esc(e)}"`,
      `<span>Escala ${p.escalas.findIndex(x => x.id === e) + 1} de ${p.escalas.length} · ${esc(p.escalas.find(x => x.id === e).nome)}</span>`)}</li>`);
  }
  if (mae) li.push(`<li>${lig("ficha-abrir-mae", "", `<span>Tarefa-mãe: ${esc(mae.titulo) || "(sem título)"}</span>`, "Abrir a tarefa-mãe: " + (mae.titulo || "(sem título)"))}</li>`);
  if (abertos.length) li.push(`<li><span class="sub">Passos · ${plural(abertos.length, "aberto", "abertos")}</span><ul class="mp-passos">${
    abertos.map(f => `<li>${lig("ficha-abrir-ligado", ` data-alvo="${esc(f.id)}"`, `<span>${esc(f.titulo) || "(sem título)"}</span>`)}</li>`).join("")}</ul></li>`);
  const pr = it.processo && PV.processos.get(it.processo);
  if (it.processo) li.push(pr
    ? `<li><span class="sub">Processo</span>${ajuda("processo")}<button type="button" class="bt leve proc-link" data-acao="ficha-abrir-processo" data-id="${id}" aria-label="Abrir o processo ${esc(pr.titulo || "Processo")}">${ICO.processo}<span>${esc(pr.titulo || "Processo")}</span>${ICO.seta}</button></li>`
    : '<li><p class="sub">Processo não encontrado</p></li>');
  return li.length ? `<ul class="mp-ligacoes">${li.join("")}</ul>` : "";
}

/* Rola ate a escala depois do desenho (o mesmo "depois do desenho" do mapa do plano). */
function mpRolarParaEscalaDepois(escalaId) {
  const roda = () => {
    const el = document.getElementById("escala-" + escalaId);
    const quieto = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: quieto ? "auto" : "smooth", block: "center" });
  };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(roda);
  else setTimeout(roda, 0);
}

registrarAcoes({
  /* o que nao esta no mapa avisa antes de salvar: a ficha fica aberta, como estava */
  "ficha-ver-no-mapa"(d) {
    if (toqueRepetido()) return;
    if (!mapaCaminhoAte(mapaArvore(""), { tipo: "item", id: d.id })) { brinde("Isto não está no mapa"); return; }
    return mpDaFicha(d, () => verNoMapa({ tipo: "item", id: d.id }));
  },
  "ficha-caminho"(d) {
    return mpDaFicha(d, () => {
      if (d.v === "rota") { MP.filtro = String(d.rota || ""); mpIrAoMapa(); }
      else if (d.v === "plano") abrirPlano(d.plano);
      else if (d.v === "escala") { abrirPlano(d.plano); mpRolarParaEscalaDepois(d.escala); }
      else if (d.v === "mae") { const mae = maeDe(acharItem(d.id)); if (mae) abrirEdicao(mae.id); }
    });
  },
  "ficha-abrir-ligado"(d) { return mpDaFicha(d, () => abrirEdicao(d.alvo)); },
  "plano-ver-no-mapa"() { if (!toqueRepetido()) verNoMapa({ tipo: "plano", id: T.planoAberto }); },
});
/* Os toques da ficha: salvam o que ele mudou e so entao seguem (como o "Passo de"); parar no erro de gravacao. */
async function mpDaFicha(d, seguir) {
  if (toqueRepetido()) return;
  if (await salvarItem(d.id)) seguir();
}

"use strict";
/* assistente.js: o assistente de tras para frente. Monta um plano a partir do destino ("o que precisa estar pronto
   logo antes?") e um plano dentro do outro; no fim, decola.

   Ele edita um plano de verdade, em estado "rascunho", para nada se perder (a logica e a do 3.0):
   - W.p e uma COPIA de trabalho; W.base e como ela estava na ultima gravacao (null = o rascunho ainda nao existe).
     So grava se algo mudou: a cada botao, ao fechar ou cobrir a folha, quando a pagina sai da frente e numa pausa da
     digitacao;
   - o texto digitado e nao adicionado fica em rasc.textos e volta para o campo;
   - abrir e fechar sem mexer em nada nao cria rascunho;
   - se o plano decolar ou for apagado em outro aparelho, a folha fecha SEM gravar (conferirAssistente).
   Na pilha de folhas o assistente e uma folha so: andar de um plano para o outro (E outro plano, Voltar para, abrir um
   rascunho que chega) troca o W dentro da mesma folha, e W.volta guarda o caminho de volta. Um botao muda de lugar a
   cada passo: por isso o segundo toque de um toque duplo nao conta. */

let PAUSA_PARA_GUARDAR = 800, relogioDoAssistente = 0;

registrarAjuda({
  decolar: ["Decolar", "O plano sai do rascunho e entra em voo, junto com os planos que chegam nele e já estão prontos. A primeira ação vira tarefa, se você escreveu uma. Depois disso ele aparece em Voos, e o item de onde ele nasceu vai junto."],
});

/* O conteudo do plano, sem a hora e com os campos em ordem (o banco devolve os campos em outra ordem). */
const emOrdem = v => (Array.isArray(v) ? v.map(emOrdem) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, emOrdem(v[k])])) : v);
const retratoDoPlano = p => JSON.stringify(emOrdem(Object.assign({}, p, { mudado: 0 })));
/* Uma copia do rascunho com todos os campos do assistente. */
function comoRascunho(plano) {
  const p = copia(plano), rasc = p.rasc || {};
  p.chega = chegadas(p);
  completarRota(p);  // os botoes mostram o que vai ser gravado (o banco faz o mesmo), tambem ao reler o rascunho
  p.rasc = Object.assign({ passo: 1, primeira: "", hoje: true }, rasc, { textos: Object.assign({ escala: "", risco: "", desvio: "", passos: {} }, rasc.textos) });
  return p;
}
const assistenteAberto = () => (folhaAtual && folhaAtual.W) || null;
const rascunhoDoItem = itemId => [...PV.planos.values()].find(p => p.estado === "rascunho" && p.origem === itemId) || null;
/* O assistente de cima, se ainda for um rascunho (em outro aparelho, ele pode ter decolado ou sido apagado). */
const assistenteDeCima = W => W.volta.map(id => PV.planos.get(id)).filter(p => p && p.estado === "rascunho").pop() || null;

/* ---------- guardar ---------- */
function lerCamposDoAssistente(W) {
  const { p, aberta } = W, t = p.rasc.textos;
  const ler = (id, gravar) => { const el = document.querySelector("#folha #" + id); if (el) gravar(el.value, el); };
  ler("w-destino", v => { p.destino = v; });
  ler("w-porque", v => { p.porque = v; });
  ler("w-data", v => { p.data = v || null; });
  ler("w-escala", v => { t.escala = v; });
  ler("w-temp-n", v => { t.risco = v; });
  ler("w-temp-b", v => { t.desvio = v; });
  ler("w-primeira", v => { p.rasc.primeira = v; });
  ler("w-hoje", (v, el) => { p.rasc.hoje = !!el.checked; });
  const e = p.escalas.find(x => x.id === aberta);
  if (!e) return;
  ler("w-nome", v => { if (v.trim()) e.nome = v.trim(); });
  ler("w-est", v => { if (v) e.data = v; else delete e.data; });
  ler("w-passo", v => { if (v) t.passos[e.id] = v; else delete t.passos[e.id]; });
}
/* Sem destino escrito, o que ele mudou e guardado com o ultimo destino (na tela, o campo continua vazio). */
const versaoParaGuardar = W => (W.p.destino.trim() || W.base === null ? W.p : Object.assign({}, W.p, { destino: JSON.parse(W.base).destino }));
/* criar: cria o rascunho mesmo sem nada ter mudado (ele tocou em "Tracar a rota"). Devolve se gravou. */
function guardarAssistente({ criar = false } = {}) {
  clearTimeout(relogioDoAssistente);
  const W = assistenteAberto();
  if (!W || W.saiu) return false;
  lerCamposDoAssistente(W);
  const versao = versaoParaGuardar(W), agoraEsta = retratoDoPlano(versao), novo = W.base === null;
  if (!versao.destino.trim() || agoraEsta === (novo ? (criar ? null : W.inicial) : W.base)) return false;
  Banco.plano(copia(versao));
  W.base = agoraEsta;
  return true;
}
function digitouNoAssistente() {
  if (!assistenteAberto()) return;
  clearTimeout(relogioDoAssistente);
  relogioDoAssistente = setTimeout(guardarAssistente, PAUSA_PARA_GUARDAR);
}
/* Grava a copia de trabalho como esta, sem reler os campos da tela. */
function gravarAssistente(W, criar) {
  clearTimeout(relogioDoAssistente);
  const versao = versaoParaGuardar(W), agoraEsta = retratoDoPlano(versao);
  if (W.saiu || !versao.destino.trim() || (W.base === null && !criar) || agoraEsta === W.base) return;
  Banco.plano(copia(versao));
  W.base = agoraEsta;
}
/* Chegou dado novo. O rascunho de outro aparelho so entra se aqui nada mudou desde a ultima gravacao. */
function conferirAssistente() {
  const W = assistenteAberto();
  if (!W || W.saiu || W.base === null) return;
  const daqui = PV.planos.get(W.p.id);
  if (!daqui || daqui.estado !== "rascunho") {
    W.saiu = true;
    fecharFolha();
    return brinde(daqui ? "Este plano decolou em outro aparelho." : "Este rascunho foi apagado em outro aparelho.");
  }
  const novo = comoRascunho(daqui), retrato = retratoDoPlano(novo);
  if (retrato === W.base) return;
  lerCamposDoAssistente(W);
  if (retratoDoPlano(W.p) !== W.base) return;  // ele esta escrevendo: vale o que ele fizer aqui
  W.p = novo;
  W.base = retrato;
  const foco = document.activeElement;
  redesenharFolha(foco && foco.id ? "#" + foco.id : "#nenhum");
}

/* ---------- abrir ---------- */
/* planoId: continua um rascunho. deItem: o item que vira plano (se ja ha rascunho dele, continua).
   chega: onde o plano novo chega. volta: ids dos assistentes de cima. tela: o plano em cuja tela se abriu.
   guardar: cria o rascunho ja (o destino foi digitado por ele, no "+").
   final: um destino final (sem escalas, sem tempestades); porque, rota e data vem da folha "Novo destino final".
   Com um assistente ja no topo, este toma o lugar dele na mesma folha (o de antes e guardado). */
function abrirAssistente({ planoId, destino = "", deItem = null, chega = [], volta = [], tela = null, guardar = false, final = false, porque = "", rota = "", data = null } = {}) {
  const existente = planoId ? PV.planos.get(planoId) : deItem ? rascunhoDoItem(deItem) : null;
  if (planoId && (!existente || existente.estado !== "rascunho")) {
    fecharTodasAsFolhas();
    if (!existente) return brinde("Este rascunho não existe mais.");
    T.planoAberto = planoId;
    T.ordenar = null;
    return navegarParaPlano();
  }
  const pai = chega.length && PV.planos.get(chega[0].plano);
  /* o plano que chega leva a rota do pai, ate o "" de Sem rota (como criarVoo) */
  const p = comoRascunho(existente || novoPlano(Object.assign({ estado: "rascunho", destino, chega, rumo: pai ? pai.rumo || "" : "" }, pai && pai.rota != null ? { rota: pai.rota } : {},
    deItem ? { origem: deItem } : {}, final ? { final: true } : {}, porque ? { porque } : {}, rota ? { rota } : {}, data ? { data } : {})));
  const inicial = retratoDoPlano(p), W = { p, base: existente ? inicial : null, inicial, volta, tela, aberta: "", saiu: false, pensando: false };
  const anterior = assistenteAberto();
  if (anterior && !anterior.saiu) { guardarAssistente({ criar: true }); anterior.saiu = true; }
  botoesMudaram();
  if (anterior) {
    folhaAtual.W = W;
    redesenharFolha();
    folhaNoTopo();
  } else abrirFolha({
    W, cheia: true,
    guardar() { guardarAssistente(); },
    aoFechar() { if (!this.W.saiu && this.W.base !== null) brinde("Rascunho guardado."); },
    desenhar() { return desenharAssistente(this.W); },
  });
  if (guardar) gravarAssistente(W, true);
}

/* ---------- item -> plano ---------- */
const podeVirarPlano = it => !!it && !it.feitoEm && (ATIVAS.includes(it.lista) || it.lista === "passo");
/* O item so muda quando o plano decola. Se ele ja e de um plano, o novo chega na escala dele. */
function virarPlano(itemId) {
  const it = acharItem(itemId);
  if (!podeVirarPlano(it)) { brinde("Este item já mudou em outro lugar."); return desenhar(); }
  const pai = PV.planos.get(it.plano);
  abrirAssistente({ destino: it.titulo, deItem: it.id, tela: T.rota === "planos" ? T.planoAberto : null,
    chega: pai && pai.origem !== it.id ? [{ plano: pai.id, escala: escalaValida(pai, it.escala) }] : [] });
}
/* Do "+": se ha mais do que uma linha de texto, anexo ou lembrete, o que foi capturado vira um item ANTES de abrir o
   assistente, e fica mesmo que ele desista do plano. O anexo que ainda sobe vai para esse item. Devolve o item ou null. */
function capturarComoOrigem() {
  const [titulo, ...resto] = String(C.texto || "").trim().split("\n"), nota = resto.join("\n").trim();
  const lembrete = C.tipo === "lembrete" && C.lembrete;
  if (!nota && !capTemAnexo() && !lembrete) return null;
  const it = capNovoItem(Object.assign({ titulo: titulo.trim() || capTituloSemTexto(), nota },
    lembrete ? Object.assign({ lista: "proximas", quando: C.lembrete }, C.alarme ? { alarme: C.alarme } : {}) : {}), true);
  Banco.item(it);
  capItemDoLote.set(C.fotos, it.id);
  return it;
}
/* O tipo Plano do "+": a captura fecha e o assistente abre no lugar dela. */
function capturarPlano() {
  if (toqueRepetido()) return;
  guardarDigitado();
  if (C.tipo === "lembrete" && C.lembrete && !String(C.texto || "").trim() && !capTemAnexo()) return brinde("Escreva alguma coisa primeiro.");
  const it = capturarComoOrigem(), destino = it ? it.titulo : String(C.texto || "").trim();
  for (const f of pilhaDeFolhas) if (f.captura) f.fechando = true;  // a folha que fecha nao guarda o texto de volta no C
  capLimpar();
  while (folhaAtual && (folhaAtual.captura || folhaAtual.despejo)) fecharFolha();
  abrirAssistente(it ? { destino, deItem: it.id } : { destino, guardar: true });
}

/* ---------- desenhar ---------- */
function desenharAssistente(W) {
  const { p } = W, passo = p.rasc.passo, final = !!p.final, passos = final ? [1, 2, 4] : [1, 2, 3, 4], cima = assistenteDeCima(W), item = p.origem && acharItem(p.origem);
  const topo = (titulo, chave) => cabecalhoFolha(titulo, chave)
    + `<div class="as-passos" role="img" aria-label="Passo ${passos.indexOf(passo) + 1} de ${passos.length}">${passos.map(n => `<i class="${n <= passo ? "ok" : ""}"></i>`).join("")}</div>`
    + (cima ? `<div><button type="button" class="bt leve" data-acao="w-subir">${ICO.voltar}Voltar para “${esc(cima.destino)}”</button></div>` : "")
    + ondeChega(p).map(o => `<p class="sub">Chega em “${esc(o.escala ? o.escala.nome : o.plano.destino)}”${o.escala ? `, de “${esc(o.plano.destino)}”` : ""}. ${ajuda("convergencia")}</p>`).join("")
    + (item ? `<p class="sub">Nasceu de “${esc(item.titulo)}”. O item só muda quando o plano decolar.</p>` : "");
  const apagar = W.base === null ? "" : `<button type="button" class="bt perigo" data-acao="w-apagar">${ICO.lixo}Apagar rascunho</button>`;
  const fim = (rotulo, acao = "w-seguir") => `<div class="as-rasc"><span class="sub">Tudo fica guardado como rascunho.</span>${ajuda("rascunho")}${apagar}</div>` +
    `<div class="rodape entre"><button type="button" class="bt" data-acao="${passo > 1 ? "w-voltar" : "fechar-folha"}">${passo > 1 ? "Voltar" : "Fechar"}</button><button type="button" class="bt forte" data-acao="${acao}">${rotulo}</button></div>`;
  if (passo === 1) return topo(final ? "Novo destino final" : "Novo plano de voo", final ? "destinofinal" : "planos") + passoDestino(p) + fim("Traçar a rota");
  if (passo === 2) return topo("De trás para frente", "tras") + (final ? passoDeTrasFinal(W) : passoDeTras(W)) + fim("Daqui já começo");
  if (passo === 3) return topo("Tempestades", "tempestades") + passoTempestades(p) + fim(p.tempestades.length ? "Seguir" : "Sem riscos, seguir");
  return topo("Decolagem", "decolar") + passoDecolagem(p, cima) + (cima ? fim("Guardar e voltar", "w-subir") : fim("Decolar", "w-decolar"));
}
function passoDestino(p) {
  const rota = rotaPorId(p.rota), pil = (v, rot, on) => `<button type="button" class="pilula" data-acao="w-rota" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
  return campo(p.final ? "O que é chegar lá?" : "Aonde você quer chegar?", `<input type="text" id="w-destino" data-foco value="${esc(p.destino)}" placeholder="Ex.: loja própria vendendo sozinha" autocomplete="off">`)
    + campo("Por que isso importa?", `<input type="text" id="w-porque" value="${esc(p.porque || "")}" placeholder="O motivo é o combustível" autocomplete="off">`)
    + campo("Pouso estimado (opcional)", `<input type="date" id="w-data" value="${esc(p.data || "")}">`, "estimativa")
    + campo("Rota", `<div class="trilho" role="group" aria-label="Rota">${pil("", "Sem rota", !rota) + rotas().map(r => pil(r.id, r.nome, !!rota && rota.id === r.id)).join("")}</div>` +
      (!rota && p.rota !== "" && p.rumo ? `<p class="sub">Rumo antigo: “${esc(p.rumo)}”</p>` : ""), "rota");
}
/* Destino final: so os voos que ja chegam nele, e o botao para criar mais um. Nao ha escalas nem pergunta de escala. */
function passoDeTrasFinal(W) {
  const { p } = W;
  return `<div class="cadeia"><div class="elo destino"><span class="rotulo">Destino final</span><span class="nome">${esc(p.destino)}</span></div>${planosQueChegam(p.id).map(q => linhaDoVoo(q, p.id, null)).join("")}
    <div><button type="button" class="bt forte" data-acao="w-outro-plano" data-escala="">${ICO.planos}Que voo leva até lá?</button></div></div>
    <p class="sub">Cada voo é um plano que chega aqui. Dá para decolar sem nenhum e ligar depois.</p>`;
}
function passoDeTras(W) {
  const { p, aberta } = W, t = p.rasc.textos, alvo = p.escalas[0] ? p.escalas[0].nome : p.destino;
  const voos = escalaId => planosQueChegam(p.id, escalaId).map(q => linhaDoVoo(q, p.id, escalaId)).join("");
  const outro = escalaId => `<button type="button" class="bt leve" data-acao="w-outro-plano" data-escala="${esc(escalaId || "")}">${ICO.planos}Outro plano antes</button>`;
  const elo = e => {
    const acoes = acoesDoPlano(p.id, e.id), abriu = aberta === e.id;
    return `<div class="seta">${ICO.subir}<span>logo antes</span></div>
      <button type="button" class="elo abre" data-acao="w-abrir" data-id="${esc(e.id)}" aria-expanded="${abriu}"><span class="nome">${esc(e.nome)}</span>
        <span class="meta">${e.data ? `<span class="etq">${esc(textoDaEstimativa(e.data))}</span>` : ""}${acoes.length ? `<span class="etq">${plural(acoes.length, "passo", "passos")}</span>` : ""}<span class="etq ceu">${abriu ? "fechar" : "detalhes"}</span></span></button>
      ${abriu ? `<div class="det">${campo("Nome da escala", `<input type="text" id="w-nome" value="${esc(e.nome)}" autocomplete="off">`)}
        ${campo("Estimativa (opcional, não toca)", `<input type="date" id="w-est" value="${esc(e.data || "")}">`, "estimativa")}
        ${acoes.map(i => `<div class="linha-passo"><span>${esc(i.titulo)}</span>${i.lista === "passo" ? `<button type="button" class="bt-icone tirar-passo" data-acao="w-passo-tirar" data-id="${esc(i.id)}" aria-label="Jogar o passo “${esc(i.titulo)}” no lixo">${ICO.mais}</button>` : ""}</div>`).join("")}
        <form class="rapido" data-form="w-passo" autocomplete="off"><input type="text" id="w-passo" value="${esc(t.passos[e.id] || "")}" placeholder="Novo passo desta escala…" aria-label="Novo passo desta escala"><button class="bt" type="submit">Adicionar</button></form>
        <div class="rodape entre">${outro(e.id)}<button type="button" class="bt perigo" data-acao="w-tirar" data-id="${esc(e.id)}">Tirar escala</button></div></div>` : ""}${voos(e.id)}`;
  };
  return `<div class="cadeia"><div class="elo destino"><span class="rotulo">Destino</span><span class="nome">${esc(p.destino)}</span></div>${voos(null)}<div>${outro(null)}</div>${p.escalas.slice().reverse().map(elo).join("")}</div>
    <form data-form="w-escala" autocomplete="off" class="col"><label class="pergunta" for="w-escala">Para chegar em “${esc(alvo)}”, o que precisa estar pronto logo antes?</label>
      <input type="text" id="w-escala" data-foco value="${esc(t.escala)}" placeholder="Um resultado concreto" autocomplete="off">
      <div class="av-botoes"><button class="bt forte" type="submit">É uma escala</button><button class="bt ceu" type="button" data-acao="w-outro">${ICO.planos}É outro plano</button>${ajuda("convergencia")}
      ${Cap.amostra ? `<button type="button" class="bt" data-acao="w-copiloto"${W.pensando ? " disabled" : ""}>${W.pensando ? "Copiloto pensando…" : "Copiloto: sugerir a rota"}</button>` : ""}</div></form>
    <p class="sub">Pare quando chegar em algo que dá para começar hoje.</p>`;
}
function passoTempestades(p) {
  const t = p.rasc.textos;
  return `<div class="fichas">${p.tempestades.map(s => `<div class="tempestade"><span class="ico">${ICO.nuvem}</span><span class="txt"><b>${esc(s.nome)}</b>${s.planoB ? `<small>Desvio: ${esc(s.planoB)}</small>` : ""}</span>
    <span class="lado"><button type="button" class="bt-icone tirar-passo" data-acao="w-tirar-temp" data-id="${esc(s.id)}" aria-label="Tirar o risco “${esc(s.nome)}”">${ICO.mais}</button></span></div>`).join("") || vazio("Céu limpo por enquanto", "O que pode dar errado no caminho?")}</div>
    <form data-form="w-temp" autocomplete="off" class="col">${campo("O que pode atrapalhar?", `<input type="text" id="w-temp-n" value="${esc(t.risco)}" autocomplete="off">`)}
      ${campo("Se acontecer, eu… (o desvio)", `<input type="text" id="w-temp-b" value="${esc(t.desvio)}" autocomplete="off">`)}<div><button class="bt" type="submit">Anotar risco</button></div></form>`;
}
function passoDecolagem(p, cima) {
  const { vao, ficam } = decolamJunto(p), linhas = l => l.map(q => linhaDoVoo(q)).join("");
  return `<div class="cadeia"><div class="elo"><span class="rotulo">Hoje</span></div>${p.escalas.map(e => `<div class="seta">${ICO.descer}</div><div class="elo"><span class="nome">${esc(e.nome)}</span></div>`).join("")}
    <div class="seta">${ICO.descer}</div><div class="elo destino"><span class="rotulo">Destino</span><span class="nome">${esc(p.destino)}</span></div></div>
    ${cima ? `<p class="sub">Este plano decola junto com “${esc(cima.destino)}”, se tiver uma escala ou outro plano pronto chegando nele.</p>` : ""}
    ${vao.length ? `<h3 class="rotulo">Decolam junto</h3>${linhas(vao)}` : ""}
    ${ficam.length ? `<h3 class="rotulo">Continuam em rascunho</h3><p class="sub">Ainda sem escala nem outro plano pronto chegando.</p>${linhas(ficam)}` : ""}
    ${campo("Primeira ação, que dá para fazer já (opcional)", `<input type="text" id="w-primeira" data-foco value="${esc(p.rasc.primeira)}" placeholder="Ligar, escrever, pesquisar…" autocomplete="off">`)}
    <label class="as-hoje"><input type="checkbox" id="w-hoje"${p.rasc.hoje ? " checked" : ""}><span>Pôr essa ação na lista de hoje</span></label>`;
}

/* ---------- mexer ---------- */
function adicionarPassoDigitado(W, escalaId) {
  const t = W.p.rasc.textos, texto = (t.passos[escalaId] || "").trim();
  delete t.passos[escalaId];
  if (texto) Banco.item(novoItem({ titulo: texto, lista: "passo", plano: W.p.id, escala: escalaId }));
  return !!texto;
}
function adicionarRiscoDigitado(W) {
  const t = W.p.rasc.textos, nome = t.risco.trim();
  if (!nome) return;
  W.p.tempestades.push({ id: novoId(), nome, planoB: t.desvio.trim(), escala: null, resolvida: false });
  t.risco = t.desvio = "";
}
/* Um toque no assistente: confere se ainda e um rascunho, le os campos, mexe na copia de trabalho, grava e redesenha.
   fn devolve false para nao redesenhar (os campos ficam como estao). */
function noAssistente(fn, foco) {
  conferirAssistente();
  const W = assistenteAberto();
  if (!W || W.saiu || toqueRepetido()) return;
  lerCamposDoAssistente(W);
  if (fn(W) === false || assistenteAberto() !== W) return;
  gravarAssistente(W);
  redesenharFolha(foco);
}
const resolvaOTexto = t => `Você escreveu “${t}”. Escolha “É uma escala” ou “É outro plano”, ou apague o texto.`;

/* Sobe o plano e os que chegam nele e ja estao prontos. Devolve os que decolaram.
   Cada um leva o seu item de origem, a sua primeira acao e o que ficou digitado. Na fila vao primeiro os planos: se so
   uma parte subir, nenhum item fica apontando para um plano que nao existe. O que se cria aqui tem id fixo: decolar o
   mesmo plano em dois aparelhos nao duplica nada. Depois, a tela vai para o plano (ou para aquele em que ele abriu). */
function decolar() {
  conferirAssistente();
  const W = assistenteAberto();
  if (!W || W.saiu || toqueRepetido()) return [];
  lerCamposDoAssistente(W);
  gravarAssistente(W, true);
  const subiram = [W.p, ...decolamJunto(W.p).vao].map(x => levantarVoo(x));
  for (const { p } of subiram) levarOrigem(p);
  for (const { p, rasc } of subiram) criarDoRascunho(p, rasc);
  W.saiu = true;
  botoesMudaram();
  fecharTodasAsFolhas();
  T.planoAberto = W.tela && PV.planos.has(W.tela) ? W.tela : W.p.id;
  T.ordenar = null;
  navegarParaPlano();
  brinde("Decolagem autorizada. Boa viagem.");
  abrirVezSePendente(subiram.map(x => x.p.id));
  return subiram.map(x => x.p);
}
function levantarVoo(rascunho) {
  const p = comoRascunho(rascunho), { rasc } = p;
  p.destino = p.destino.trim();
  if (rasc.textos.risco.trim()) p.tempestades.push({ id: novoId(), nome: rasc.textos.risco.trim(), planoB: rasc.textos.desvio.trim(), escala: null, resolvida: false });
  p.tempestades.forEach((s, k) => { if (!s.escala) s.escala = (p.escalas[Math.min(p.escalas.length - 1, k + 1)] || p.escalas[0] || {}).id || null; });
  p.diario.push({ t: agora(), texto: "Plano traçado de trás para frente." });
  p.estado = "em_voo";
  delete p.rasc;
  Banco.plano(p);
  return { p, rasc };
}
function levarOrigem(p) {
  const it = p.origem && PV.itens.get(p.origem);
  if (!podeVirarPlano(it) || (it.antes && it.plano === p.id)) return;
  const outro = it.antes && PV.planos.get(it.plano);
  if (outro && outro.origem === it.id && outro.estado !== "rascunho") return;  // ja virou outro plano
  levarParaOPlano(it, p.id);
  Banco.item(it);
}
function criarDoRascunho(p, { primeira, hoje, textos }) {
  const criar = (id, titulo, campos) => { if (titulo.trim()) Banco.criarItem(novoItem(Object.assign({ id, titulo: titulo.trim(), plano: p.id }, campos))); };
  for (const [escala, texto] of Object.entries(textos.passos)) criar(`passo-${p.id}-${escala}`, texto, { lista: "passo", escala: escalaValida(p, escala) });
  criar(`passo-${p.id}`, textos.escala, { lista: "passo", escala: null });  // resposta que ele nao disse se era escala ou plano
  criar(`acao-${p.id}`, primeira, { lista: "proximas", escala: p.escalas[0] ? p.escalas[0].id : null, hoje: hoje ? diaISO() : null, importante: true });
}

const ACOES_ASSISTENTE = {
  "novo-plano"() { if (!toqueRepetido()) abrirAssistente({}); },
  "w-seguir"() {
    noAssistente(W => {
      const { p } = W, passo = p.rasc.passo;
      if (passo === 1) {
        p.destino = p.destino.trim();
        if (!p.destino) { brinde("Diga qual é o destino."); return false; }
      }
      if (passo === 2) {
        if (p.rasc.textos.escala.trim()) { gravarAssistente(W); brinde(resolvaOTexto(p.rasc.textos.escala.trim())); return false; }
        if (!p.final && !p.escalas.length && !planosQueChegam(p.id).length) { brinde("Adicione pelo menos uma escala ou outro plano antes do destino."); return false; }
        for (const id of Object.keys(p.rasc.textos.passos)) adicionarPassoDigitado(W, id);
      }
      if (passo === 3) adicionarRiscoDigitado(W);
      p.rasc.passo = p.final && passo === 2 ? 4 : Math.min(4, passo + 1);
      W.aberta = "";
      gravarAssistente(W, true);
      botoesMudaram();
    });
  },
  "w-voltar"() { noAssistente(W => { const p = W.p; p.rasc.passo = p.final && p.rasc.passo === 4 ? 2 : Math.max(1, p.rasc.passo - 1); botoesMudaram(); }); },
  "w-rota"(d) { noAssistente(W => { W.p.rota = d.v || ""; }, "#nenhum"); },
  "w-abrir"(d) { noAssistente(W => { W.aberta = W.aberta === d.id ? "" : d.id; }, "#nenhum"); },
  "w-tirar"(d) {
    noAssistente(W => {
      const k = W.p.escalas.findIndex(e => e.id === d.id);
      if (k < 0) return;
      adicionarPassoDigitado(W, d.id);
      const [escala] = W.p.escalas.splice(k, 1), id = W.p.id;
      W.aberta = "";
      brinde("Escala tirada. Os passos dela continuam no plano, sem escala.", () => mudarPlano(id, p => {
        if (!p.escalas.some(e => e.id === escala.id)) p.escalas.splice(Math.min(k, p.escalas.length), 0, escala);
      }));
    }, "#nenhum");
  },
  "w-passo-tirar"(d) { noAssistente(() => { fxMandarParaOLixo(d.id); }, "#nenhum"); },
  "w-tirar-temp"(d) { noAssistente(W => { W.p.tempestades = W.p.tempestades.filter(s => s.id !== d.id); }, "#nenhum"); },
  /* a resposta da pergunta e outro plano: cria ja, chegando no ponto da pergunta, e abre o assistente dele */
  "w-outro"() {
    noAssistente(W => {
      const t = W.p.rasc.textos, nome = t.escala.trim();
      if (!nome) { brinde("Escreva o que precisa estar pronto antes."); return false; }
      t.escala = "";
      gravarAssistente(W, true);
      const q = criarVoo(W.p.id, W.p.escalas[0] ? W.p.escalas[0].id : null, nome);
      W.saiu = true;  // ja gravado: os campos da tela nao valem mais
      abrirAssistente({ planoId: q.id, volta: [...W.volta, W.p.id], tela: W.tela });
      return false;
    });
  },
  /* a folha Outro plano antes abre por cima; desistir volta para este assistente */
  "w-outro-plano"(d) {
    noAssistente(W => {
      gravarAssistente(W, true);
      abrirOutroPlano(W.p.id, d.escala || null, { volta: [...W.volta, W.p.id], tela: W.tela });
      return false;
    });
  },
  "w-subir"() {
    noAssistente(W => {
      const cima = assistenteDeCima(W);
      if (!cima) return undefined;
      if (W.p.rasc.passo === 4) { for (const id of Object.keys(W.p.rasc.textos.passos)) adicionarPassoDigitado(W, id); adicionarRiscoDigitado(W); }
      gravarAssistente(W);
      W.saiu = true;
      abrirAssistente({ planoId: cima.id, volta: W.volta.slice(0, W.volta.indexOf(cima.id)), tela: W.tela });
      return false;
    });
  },
  "w-decolar"() { decolar(); },
  /* a pergunta abre por cima; Cancelar volta para o assistente */
  "w-apagar"() {
    noAssistente(W => {
      if (W.base === null) return undefined;
      gravarAssistente(W);
      const id = W.p.id;
      confirmar(TEXTO_APAGAR_RASCUNHO, "Apagar rascunho", () => {
        const cima = assistenteDeCima(W);
        W.saiu = true;
        apagarPlanoInteiro(id);
        if (cima) abrirAssistente({ planoId: cima.id, volta: W.volta.slice(0, W.volta.indexOf(cima.id)), tela: W.tela });
        else if (assistenteAberto() === W) fecharFolha();
        else desenhar();
        brinde("Rascunho apagado.");
      });
      return false;
    });
  },
  "w-copiloto"() { copilotoNoAssistente(); },
};
const FORMS_ASSISTENTE = {
  "w-escala"() {
    noAssistente(W => {
      const t = W.p.rasc.textos, nome = t.escala.trim();
      if (!nome) return false;
      W.p.escalas.unshift({ id: novoId(), nome, feita: false });
      t.escala = "";
      gravarAssistente(W, true);
    }, "#w-escala");
    return "folha";
  },
  "w-passo"() { noAssistente(W => (W.aberta && adicionarPassoDigitado(W, W.aberta) ? undefined : false), "#w-passo"); return "folha"; },
  "w-temp"() { noAssistente(W => { adicionarRiscoDigitado(W); }, "#w-temp-n"); return "folha"; },
};

/* ---------- copiloto (so existe dentro do Claude: Cap.amostra) ---------- */
async function pedirCopiloto(destino, porque, existentes) {
  const pedido = `Você é o copiloto de um aplicativo pessoal de planejamento. O usuário quer chegar a este destino (objetivo): "${destino}".` +
    (porque ? ` Motivo: "${porque}".` : "") + (existentes.length ? ` Etapas que ele já definiu, em ordem: ${JSON.stringify(existentes)}.` : "") +
    ` Planeje DE TRÁS PARA FRENTE: parta do destino e pergunte o que precisa estar pronto logo antes, até chegar em algo que dá para começar hoje.` +
    ` Responda SOMENTE com JSON neste formato: {"escalas": ["..."], "tempestades": [{"nome": "...", "planoB": "..."}], "primeira_acao": "..."}.` +
    ` "escalas": de 3 a 6 etapas na ordem em que acontecem (da primeira até a última antes do destino), cada uma um resultado concreto com até 7 palavras, sem repetir as que ele já definiu.` +
    ` "tempestades": 2 ou 3 riscos reais do caminho, cada um com um desvio prático em "planoB". "primeira_acao": uma ação física que cabe em 15 minutos. Português do Brasil.`;
  const r = await Cap.amostra.json(pedido, { modelTier: "default" });
  const txt = v => (typeof v === "string" ? v.trim().slice(0, 120) : "");
  return {
    escalas: (Array.isArray(r && r.escalas) ? r.escalas : []).map(txt).filter(Boolean).slice(0, 6),
    tempestades: (Array.isArray(r && r.tempestades) ? r.tempestades : []).map(s => ({ nome: txt(s && s.nome), planoB: txt(s && s.planoB) })).filter(s => s.nome).slice(0, 3),
    primeira: txt(r && r.primeira_acao),
  };
}
async function copilotoNoAssistente() {
  const W = assistenteAberto();
  if (!W || !Cap.amostra) return;
  lerCamposDoAssistente(W);
  W.pensando = true;
  redesenharFolha();
  try {
    const s = await pedirCopiloto(W.p.destino, W.p.porque, W.p.escalas.map(e => e.nome));
    if (assistenteAberto() !== W || W.saiu) return;
    lerCamposDoAssistente(W);
    W.p.escalas = s.escalas.map(nome => ({ id: novoId(), nome, feita: false })).concat(W.p.escalas);
    if (!W.p.tempestades.length) W.p.tempestades = s.tempestades.map(x => Object.assign({ id: novoId(), escala: null, resolvida: false }, x));
    if (!W.p.rasc.primeira) W.p.rasc.primeira = s.primeira;
    gravarAssistente(W, true);
    brinde("O copiloto sugeriu a rota. Tire o que não fizer sentido.");
  } catch (e) { brinde(e && e.code === "rate_limited" ? "O copiloto está ocupado. Tente daqui a pouco." : "O copiloto não respondeu. Siga na mão."); }
  W.pensando = false;
  if (assistenteAberto() === W) redesenharFolha();
}
/* Na tela do plano: as sugestoes vem marcadas; Adicionar as marcadas grava so elas (copiloto-aceitar, telas-planos.js). */
function abrirCopiloto(p) {
  const S = { estado: "pensando", sug: null, marca: {}, planoId: p.id };
  botoesMudaram();
  abrirFolha({
    S,
    desenhar() {
      if (S.estado === "pensando") return cabecalhoFolha("Copiloto", "copiloto") + vazio("Calculando a rota", "O copiloto está pensando no seu destino…");
      if (S.estado === "erro") return cabecalhoFolha("Copiloto", "copiloto") + '<div class="aviso">O copiloto não respondeu agora. Tente de novo em instantes.</div>' + rodape('<button type="button" class="bt" data-acao="fechar-folha">Fechar</button>');
      const linha = (k, texto, sub) => `<label class="escolha"><input type="checkbox" data-marca="${k}"${S.marca[k] ? " checked" : ""}><span><b>${esc(texto)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></label>`;
      return cabecalhoFolha("Copiloto", "copiloto") + `<h3 class="rotulo">Escalas sugeridas</h3><div class="escolhas">${S.sug.escalas.map((e, k) => linha("e" + k, e)).join("") || '<p class="sub">Nenhuma sugestão nova.</p>'}</div>
        <h3 class="rotulo">Tempestades possíveis</h3><div class="escolhas">${S.sug.tempestades.map((s, k) => linha("t" + k, s.nome, s.planoB ? "Desvio: " + s.planoB : "")).join("") || '<p class="sub">Nenhuma.</p>'}</div>` +
        rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Descartar</button><button type="button" class="bt forte" data-acao="copiloto-aceitar">Adicionar as marcadas</button>');
    },
  });
  pedirCopiloto(p.destino, p.porque, p.escalas.map(e => e.nome)).then(s => {
    S.sug = s; S.estado = "pronto"; s.escalas.forEach((_, k) => { S.marca["e" + k] = true; }); s.tempestades.forEach((_, k) => { S.marca["t" + k] = true; });
  }).catch(() => { S.estado = "erro"; }).then(() => { if (folhaAtual && folhaAtual.S === S) redesenharFolha(); });
}

registrarAcoes(ACOES_ASSISTENTE);
registrarForms(FORMS_ASSISTENTE);

/* Os campos do assistente (ids w-...): digitar agenda a gravacao; a pagina sair da frente guarda na hora. As marcas da
   folha do copiloto (data-marca) vao para o estado dela. Cada ouvinte olha so o que e dele. */
function asDigitou(ev) {
  const el = ev && ev.target;
  if (el && /^w-/.test(el.id || "")) digitouNoAssistente();
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("input", asDigitou);
  document.addEventListener("change", ev => {
    asDigitou(ev);
    const el = ev.target, S = folhaAtual && folhaAtual.S;
    if (S && S.marca && el && el.dataset && el.dataset.marca) S.marca[el.dataset.marca] = !!el.checked;
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") guardarAssistente(); });
}
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("pagehide", () => guardarAssistente());

"use strict";
/* hangar.js: o Hangar, a quarta parte da aba Planos (telaHangar, que o telas-planos.js chama), e as folhas dele.
   - A tela, de cima para baixo: as ferramentas (Grade de slots, cada rotina com periodo, Locais e Passos parados), os
     passos sem plano (so quando existem), tudo o que esta aberto, rota por rota (os destinos finais com os voos que
     chegam neles, os voos sem destino final e as tarefas soltas por subcategoria; cada rota recolhe) e o equilibrio das
     rotas nos ultimos 7 dias.
   - A folha da rota muda nome, peso e subcategorias e apaga a rota; a dos locais muda nome, cria e remove; a grade edita a
     Normal dia a dia, as rotinas com periodo e as horas livres num dia sem grade. Tudo isso so escreve o cfg, nunca um item.
   - Folha aberta e velha: a da rota e a dos locais gravam so o que mudou em relacao ao que mostraram ao abrir, por cima do
     que o banco tem agora; a grade grava so os dias e as rotinas que mudaram. O digitado vai para o estado da folha a cada
     folha que abre por cima (guardar), entao confirmar ou criar uma subcategoria nao apaga nada.
   As regras moram em grade.js, rotas.js e planos.js e nao mudam. Os nomes do 3.0 ficam (ACOES_HANGAR, FORMS_HANGAR,
   abrirGrade, abrirLocais, salvarGrade...); a folha da rota agora e abrirRota, e o que e novo leva hg. */

const PESOS_DA_ROTA = [[1, "Baixo"], [2, "Normal"], [3, "Alto"]];
const LISTAS_DO_HANGAR = ["entrada", "proximas", "aguardando", "umdia"];
const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const TIPOS_DE_BLOCO = [["rotina", "Rotina"], ["agenda", "Agenda"], ["tarefas", "Tarefas"]];
/* o arquivo (concluidos e lixo), que o equilibrio precisa: "nao" (ainda nao chegou, ou falhou), "pedindo" ou "ok" */
let hgArquivo = "nao";

registrarAjuda({
  equilibrio: ["Equilíbrio das rotas", "Soma as milhas das tarefas que você concluiu nos últimos 7 dias, rota por rota. Mostra onde você andou e qual rota ficou parada. Também conta os destinos finais sem nenhum voo andando. Sem internet, a conta fica só com o que está neste aparelho; Buscar os concluídos tenta de novo."],
  hangar: ["Hangar", "Mostra tudo o que está aberto, rota por rota: os destinos finais com os voos que chegam neles, os voos sem destino final e as tarefas soltas por subcategoria. Toque no nome da rota para recolher e em Editar para mudar nome, peso e subcategorias."],
  ferramentas: ["Ferramentas", "O que molda o seu dia: a grade de slots (o dia típico em blocos), as rotinas com período (as férias, por exemplo), os locais onde dá para fazer cada tarefa e os passos parados, que nada mais vai lembrar."],
  novarota: ["Nova rota", "Uma área nova da vida, como Estudos ou Casa. Ela nasce com peso Normal, depois das outras, e passa a aparecer aqui, na ficha da tarefa e nos destinos finais."],
  blocosdodia: ["Blocos do dia", "O dia da semana escolhido em blocos, na ordem do relógio: início, fim, nome, tipo (rotina, agenda ou tarefas) e onde dá para fazer. Um dia sem blocos é um dia sem grade, que usa as horas livres lá embaixo."],
  copiargrade: ["Copiar para os outros dias", "Leva os blocos deste dia para os dias marcados, de uma vez. Só vale depois do Salvar; até lá, nada muda na grade."],
  novasub: ["Nova subcategoria", "Um jeito de agrupar as tarefas dentro desta rota, como Exames dentro de Saúde. Ela vale na hora, e aparece na ficha da tarefa e aqui no Hangar."],
});

/* ---------- a tela ---------- */
/* Passos e tarefas abertos do plano e de tudo o que chega nele (a conta de cada rota). */
function abertosDoVoo(p, caminho = [p.id]) {
  return acoesDoPlano(p.id).filter(a => !a.feitoEm).length
    + planosQueChegam(p.id).filter(q => q.estado !== "rascunho" && !caminho.includes(q.id)).reduce((s, q) => s + abertosDoVoo(q, [...caminho, q.id]), 0);
}
/* Os voos de uma rota, cada um com os que chegam nele recuados embaixo (as mesmas linhas da aba Voos). */
const hgArvore = planos => `<div class="hg-voos">${planos.map(p => linhaDoVoo(p) + linhasRecuadas(p)).join("")}</div>`;
const hgGrupo = (titulo, n, corpo) => `<div class="hg-grupo"><h3 class="rotulo">${titulo}<span class="conta">${n}</span></h3>${corpo}</div>`;
/* Uma rota (ou Sem rota, com r null) numa dobra: aberta quando tem algo aberto, e ele pode recolher. */
function blocoDaRota(r) {
  const id = r ? r.id : "", dela = p => (rotaDoPlano(p) || "") === id;
  const principais = planosPrincipais().filter(dela), finais = principais.filter(p => p.final), semFinal = principais.filter(p => !p.final);
  const soltos = LISTAS_DO_HANGAR.flatMap(abertos).filter(i => !i.plano && (rotaDoItem(i) || "") === id);
  const grupos = [...(r ? r.subs : []).map(s => [s, soltos.filter(i => { const x = subDoItem(i); return x && x.id === s.id; })]), [null, soltos.filter(i => !subDoItem(i))]];
  const somaDosVoos = l => l.reduce((s, p) => s + abertosDoVoo(p), 0);
  const corpo = [
    finais.length ? hgGrupo("Destinos finais", somaDosVoos(finais), hgArvore(finais)) : "",
    semFinal.length ? hgGrupo("Voos sem destino final", somaDosVoos(semFinal), hgArvore(semFinal)) : "",
    ...grupos.filter(([s, l]) => s || l.length).map(([s, l]) => hgGrupo(s ? esc(s.nome) : "Sem subcategoria", l.length, l.length ? fichas(l) : '<p class="sub">Nenhuma tarefa solta aqui.</p>')),
  ].join("");
  const n = somaDosVoos(principais) + soltos.length;
  const peso = r ? (PESOS_DA_ROTA.find(([v]) => v === r.peso) || PESOS_DA_ROTA[1])[1] : "";
  const editar = r ? `<div class="hg-rota-cab"><span class="sub">Peso ${peso}${r.subs.length ? " · " + plural(r.subs.length, "subcategoria", "subcategorias") : ""}</span>` +
    `<button type="button" class="bt" data-acao="hangar-rota" data-id="${esc(r.id)}" aria-label="Editar a rota ${esc(r.nome)}">${ICO.lapis}Editar</button></div>` : "";
  return secaoRecolhivel("hg-r-" + (id || "sem"), `${r ? esc(r.nome) : "Sem rota"}<span class="conta">${plural(n, "aberto", "abertos")}</span>`,
    editar + (corpo || '<p class="sub">Nada aqui ainda.</p>'), n > 0);
}
const diaEMes = iso => String(iso).slice(8, 10) + "/" + String(iso).slice(5, 7);
const hgHorasLivres = () => { const cru = (PV.cfg || {}).livreSemGrade; return cru == null || !Number.isFinite(Number(cru)) ? 2 : Number(cru); };
/* A grade, cada rotina com periodo, os locais e os passos parados: uma linha de cada, com o que importa dela. */
function hgFerramentas() {
  const hoje = diaDeAgora(agora()), vale = rotinaDoDia(hoje), blocos = gradeDoDia(hoje) || [];
  const parados = passosParados().reduce((n, g) => n + g.itens.length, 0), nLocais = locais().length;
  const linha = (acao, ico, titulo, sub, extra = "") => `<button type="button" class="escolha" data-acao="${acao}"${extra}>${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  return secao("Ferramentas", "ferramentas", `<div class="escolhas">
    ${linha("grade-abrir", ICO.semana, "Grade de slots", `Hoje: ${vale ? esc(vale.nome || "Sem nome") : "Normal"}, ${blocos.length ? plural(blocos.length, "bloco", "blocos") : "sem grade"}. Dia sem grade: ${fmtHoras(hgHorasLivres() * 60)} livres`)}
    ${rotinas().map(r => linha("hg-rotina", ICO.agenda, esc(r.nome || "Sem nome"), `Rotina de ${diaEMes(r.de)}–${diaEMes(r.ate)}${vale && vale.id === r.id ? " · vale hoje" : ""}`, ` data-id="${esc(r.id)}"`)).join("")}
    ${linha("locais-abrir", ICO.local, "Locais", nLocais ? plural(nLocais, "lugar onde dá para fazer", "lugares onde dá para fazer") : "Nenhum: toda tarefa vale em qualquer lugar")}
    ${linha("passos-parados", ICO.relogio, "Passos parados", parados ? plural(parados, "passo parado", "passos parados") : "Nenhum passo parado")}</div>`);
}
/* O arquivo (concluidos e lixo) nao fica na memoria, e o equilibrio precisa dele. E pedido ao entrar no Hangar (a pilula,
   no telas-planos.js) e pelo botao do aviso do equilibrio, nunca ao desenhar a tela. Sem esperar: o Hangar se refaz quando
   ele chega (ou falha), se ainda estiver na tela. Chegou = o banco trocou PV.arquivo. Na falha, o banco poe o motivo em
   PV.erro, que apareceria no topo de toda aba por um arquivo que ele nem abriu: aqui a falha so vira o aviso do
   equilibrio, e o proximo pedido tenta de novo. */
function hgPedirArquivo() {
  if (hgArquivo !== "nao" || !Banco.buscarArquivo) return;
  hgArquivo = "pedindo";
  const arquivoAntes = PV.arquivo, erroAntes = PV.erro;
  const fim = () => {
    const chegou = PV.arquivo !== arquivoAntes;
    if (!chegou && PV.erro !== erroAntes) PV.erro = erroAntes;
    hgArquivo = chegou ? "ok" : "nao";
    if (T.rota === "planos" && T.subs.planos === "hangar" && !T.planoAberto) desenhar();
  };
  let pedido;
  try { pedido = Promise.resolve(Banco.buscarArquivo()); } catch (e) { pedido = Promise.reject(e); }
  pedido.then(fim, fim);
}
/* Milhas das tarefas concluidas nos ultimos 7 dias, rota por rota (as listas e o arquivo, sem o lixo). Sem rota vem por
   ultimo, so quando tem milhas. A revisao semanal usa a mesma conta. */
function equilibrioDasRotas(agoraMs = agora()) {
  const corte = agoraMs - 7 * 864e5, vistos = new Set(), soma = new Map(), todos = [...PV.itens.values(), ...PV.arquivo], maes = idsDeMaes(todos);
  for (const i of todos) {
    if (vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (!i.feitoEm || i.feitoEm < corte || i.lista === "lixo") continue;
    const rota = rotaDoItem(i);
    soma.set(rota, (soma.get(rota) || 0) + milhasVoadas(i, maes));
  }
  return [...rotas().map(r => ({ id: r.id, nome: r.nome, milhas: soma.get(r.id) || 0 })), ...(soma.get(null) ? [{ id: null, nome: "Sem rota", milhas: soma.get(null) }] : [])];
}
function hgEquilibrio() {
  const linhas = equilibrioDasRotas(), maior = Math.max(1, ...linhas.map(x => x.milhas));
  const parados = planosVivos().filter(p => p.final && semAndamento(p)).length;
  /* sem o arquivo, a conta e so do que esta na memoria: diz isso, e o botao pede de novo */
  const parcial = hgArquivo === "ok" ? "" : hgArquivo === "pedindo" ? '<p class="sub hg-parcial">Buscando os concluídos dos últimos dias…</p>'
    : '<div class="hg-parcial"><p class="sub">Sem o arquivo dos concluídos: a conta mostra só o que está neste aparelho.</p><button type="button" class="bt" data-acao="hg-arquivo">Buscar os concluídos</button></div>';
  return secao("Equilíbrio das rotas", "equilibrio", `<div class="cartao hg-eq"><p class="sub">Milhas feitas nos últimos 7 dias</p>${parcial}${linhas.map(x =>
    `<div class="eq-linha"><span class="eq-nome">${esc(x.nome)}</span><span class="eq-trilho" aria-hidden="true"><i style="--eq:${(x.milhas / maior).toFixed(3)}"></i></span><b class="mono">${x.milhas}</b></div>`).join("")}
    <p class="sub">Destinos finais sem voo andando: ${parados}</p></div>`);
}
function telaHangar() {
  const nova = campo("Nova rota", `<form class="rapido" data-form="hangar-nova-rota" autocomplete="off"><input type="text" id="hg-nova" name="n" placeholder="Ex.: Estudos" enterkeyhint="done"><button class="bt" type="submit">Criar</button></form>`, "novarota");
  return `<div class="hg">${hgFerramentas()}${blocoItensSemPlano()}
    ${secao("Rotas", "hangar", `${nova}<div class="hg-rotas">${rotas().map(blocoDaRota).join("")}${blocoDaRota(null)}</div>`)}
    ${hgEquilibrio()}</div>`;
}
/* Da revisao semanal e das ferramentas: passos que nada mais lembraria. */
function abrirPassosParados() {
  botoesMudaram();
  abrirFolha({
    parados: true, viva: true,
    desenhar() {
      const grupos = passosParados();
      return cabecalhoFolha("Passos parados", "parados") + (grupos.map(g => `<h3 class="rotulo hg-titulo">${esc(g.plano.destino)}</h3>${fichas(g.itens)}`).join("")
        || vazio("Nenhum passo parado", "Todos os passos têm a sua vez.")) + '<p class="sub">Toque no passo para mudar de escala, jogar no lixo ou virar plano.</p>' +
        rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>');
    },
  });
}
function blocoItensSemPlano() {
  const lista = PV.leuEm ? itensSemPlano() : [];  // sem ler o banco inteiro, o plano pode so nao ter chegado
  return lista.length ? secao("Passos sem plano", "semplano", `<p class="sub">O plano destes itens foi apagado em outro aparelho. Abra um item para escolher outro plano ou outra lista.</p>${fichas(lista)}`) : "";
}

/* ---------- a grade de slots ---------- */
/* Uma data qualquer (dos proximos 7 dias) que cai no dia da semana `dow`: e por ela que gradeNormalDoDia acha o dia. */
function dataDoDiaDaSemana(dow) {
  const h = new Date(agora());
  for (let k = 0; k < 7; k++) { const d = new Date(h.getFullYear(), h.getMonth(), h.getDate() + k); if (d.getDay() === dow) return diaISO(d); }
  return diaISO(h);
}
/* Bloco na forma de gravar, e a lista por hora de inicio: e o que se compara para saber se o dia mudou. */
const blocoLimpo = b => ({ inicio: b.inicio, fim: b.fim, nome: b.nome, tipo: b.tipo, contextos: (b.contextos || []).slice() });
const gradeLimpa = lista => lista.map(blocoLimpo).sort((a, b) => minDeHora(a.inicio) - minDeHora(b.inicio));
/* O que vai para o cfg: a lista limpa, e o bloco sem nome ganha o nome do tipo. */
const gradeParaGravar = lista => gradeLimpa(lista).map(b => ({ ...b, nome: b.nome || (TIPOS_DE_BLOCO.find(([v]) => v === b.tipo) || [0, "Bloco"])[1] }));
/* Copiar para: de segunda a sexta, menos o dia na tela. */
const copiaPadrao = dia => new Set([1, 2, 3, 4, 5].filter(d => d !== dia));
const gradeEmEdicao = () => (folhaAtual && folhaAtual.G) || null;

/* A folha edita copias: G.rotina e "normal" ou o id de uma rotina com periodo; G.dias/G.antes sao a Normal, carregada
   dia a dia (a de fabrica e compartilhada); G.rotinas[id] = { nome, de, ate, dias: {0..6}, nova, antes }, com os 7 dias,
   porque a rotina grava inteira; G.ordem e a ordem das pilulas; G.apagar, as marcadas para apagar ao salvar. */
function normalEditada(G, dow) {
  /* a Normal, nunca a rotina que vale na data: gradeDoDia daria a das ferias para a quinta da semana que vem */
  if (!G.dias[dow]) { G.dias[dow] = copia(gradeNormalDoDia(dataDoDiaDaSemana(dow)) || []); G.antes[dow] = JSON.stringify(gradeLimpa(G.dias[dow])); }
  return G.dias[dow];
}
const rotinaEditada = G => (G.rotina !== "normal" && G.rotinas[G.rotina]) || null;
/* Os blocos do dia `dow` na rotina escolhida. */
function blocosDaGradeEditada(G, dow) {
  const R = rotinaEditada(G);
  return R ? R.dias[dow] : normalEditada(G, dow);
}
/* Os dias da rotina escolhida, onde o Copiar escreve. */
const diasEditados = G => (rotinaEditada(G) || G).dias;
/* A rotina com periodo como vai para o cfg["rotina.<id>"]: inteira, os 7 dias. */
const rotinaParaGravar = R => ({ nome: String(R.nome || "").trim(), de: R.de, ate: R.ate,
  dias: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [String(d), gradeParaGravar(R.dias[d] || [])])) });
function rotinaEmEdicao(r) {
  const dias = {};
  for (let d = 0; d < 7; d++) { const l = r.dias[String(d)]; dias[d] = Array.isArray(l) ? copia(l.filter(b => b && typeof b === "object")) : []; }
  const R = { nome: r.nome, de: r.de, ate: r.ate, dias, nova: false, antes: "" };
  R.antes = JSON.stringify(rotinaParaGravar(R));
  return R;
}
const nomeDaRotinaEditada = R => String(R.nome || "").trim() || "Sem nome";
function rotuloDaRotina(G, id) {
  const R = G.rotinas[id];
  return esc(nomeDaRotinaEditada(R)) + (periodoValido(R) ? " · " + diaEMes(R.de) + "–" + diaEMes(R.ate) : "") + (G.apagar.has(id) ? " (apagar ao salvar)" : "");
}
/* A fileira Rotina: Normal, cada rotina com o periodo curto e + Nova rotina. */
const fileiraDasRotinas = G => campo("Rotina", `<div class="trilho" role="tablist" aria-label="Rotina"><button type="button" class="pilula" role="tab" data-acao="grade-rotina" data-r="normal" aria-selected="${G.rotina === "normal"}">Normal</button>${
  G.ordem.map(id => `<button type="button" class="pilula" role="tab" data-acao="grade-rotina" data-r="${esc(id)}" aria-selected="${G.rotina === id}">${rotuloDaRotina(G, id)}</button>`).join("")}<button type="button" class="pilula" data-acao="grade-rotina-nova">+ Nova rotina</button></div>`, "rotinas");
/* Nome, De e Ate da rotina escolhida, o aviso de cruzamento e Apagar; marcada, so o aviso e Manter. */
function camposDaRotina(G, R) {
  if (G.apagar.has(G.rotina)) return `<p class="sub">“${esc(nomeDaRotinaEditada(R))}” será apagada quando você tocar em Salvar.</p>` +
    rodape('<button type="button" class="bt" data-acao="grade-rotina-manter">Manter</button>');
  return campo("Nome", `<input type="text" id="gr-rot-nome" value="${esc(R.nome)}">`) +
    `<div class="linha2">${campo("De", `<input type="date" id="gr-rot-de" value="${esc(R.de)}">`)}${campo("Até", `<input type="date" id="gr-rot-ate" value="${esc(R.ate)}">`)}</div>` +
    `<div class="trecho" id="gr-rot-avisos">${avisosDaRotina(G, R)}</div>` + rodape('<button type="button" class="bt perigo" data-acao="grade-rotina-apagar">Apagar rotina</button>');
}
/* O aviso de cruzamento da rotina escolhida com as outras (refeito sozinho quando ele digita De ou Ate). */
function avisosDaRotina(G, R) {
  const vivas = G.ordem.filter(id => !G.apagar.has(id)).map(id => Object.assign({ id }, G.rotinas[id]));
  return cruzamentos(Object.assign({ id: G.rotina }, R), vivas)
    .map(c => `<p class="aviso-rotina">Cruza com “${esc(nomeDaRotinaEditada(c.outra))}”: no trecho em comum vale “${esc(nomeDaRotinaEditada(c.vence))}”.</p>`).join("");
}
/* Passa o que esta escrito nos campos para o estado, antes de qualquer redesenho (que apagaria o digitado). */
function lerGrade(G = gradeEmEdicao()) {
  if (!G) return null;
  const campoDa = sel => document.querySelector("#folha " + sel);
  if (!(rotinaEditada(G) && G.apagar.has(G.rotina))) blocosDaGradeEditada(G, G.dia).forEach((b, k) => {
    const i = campoDa("#gr-i-" + k), f = campoDa("#gr-f-" + k), n = campoDa("#gr-n-" + k), t = campoDa("#gr-t-" + k);
    if (i) b.inicio = i.value;
    if (f) b.fim = f.value;
    if (n) b.nome = n.value.trim();
    if (t && TIPOS_DE_BLOCO.some(([v]) => v === t.value)) b.tipo = t.value;
  });
  const R = rotinaEditada(G);
  if (R) {
    const n = campoDa("#gr-rot-nome"), de = campoDa("#gr-rot-de"), ate = campoDa("#gr-rot-ate");
    if (n) R.nome = n.value.trim();
    if (de) R.de = de.value;
    if (ate) R.ate = ate.value;
  }
  const l = campoDa("#gr-livre"); if (l) G.livre = l.value;
  return G;
}
/* De ou Ate mudou: o aviso de cruzamento e o periodo na pilula da rotina acompanham sem esperar outro toque. So eles sao
   refeitos: no PC o Chromium manda um change a cada tecla num campo de data, e refazer a folha trocaria o campo em que ele
   digita (a tecla seguinte se perderia). */
function mudouPeriodoDaRotina() {
  const G = lerGrade(), R = G && rotinaEditada(G);
  if (!R || G.apagar.has(G.rotina)) return;
  const avisos = document.getElementById("gr-rot-avisos");
  if (avisos) avisos.innerHTML = avisosDaRotina(G, R);
  for (const pilula of document.querySelectorAll('#folha [data-acao="grade-rotina"]')) if (pilula.dataset.r === G.rotina) pilula.innerHTML = rotuloDaRotina(G, G.rotina);
}
function hgDesenharGrade(G) {
  const R = rotinaEditada(G);
  const livre = campo("Horas livres num dia sem grade", `<input type="number" id="gr-livre" min="0" max="24" step="0.5" inputmode="decimal" value="${esc(G.livre)}">`, "livregrade") +
    rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">Salvar</button>') + "</form>";
  const topo = cabecalhoFolha("Grade de slots", "grade") + `<form class="col" data-form="grade-salvar" autocomplete="off">${fileiraDasRotinas(G)}${R ? camposDaRotina(G, R) : ""}`;
  if (R && G.apagar.has(G.rotina)) return topo + livre;
  const ls = locais(), blocos = blocosDaGradeEditada(G, G.dia);
  const linhas = blocos.map((b, k) => `<div class="bloco-grade">
      <div class="linha2">${campo("Início", `<input type="time" id="gr-i-${k}" value="${esc(b.inicio)}">`)}${campo("Fim", `<input type="time" id="gr-f-${k}" value="${esc(b.fim)}">`)}</div>
      <div class="linha2">${campo("Nome", `<input type="text" id="gr-n-${k}" value="${esc(b.nome)}">`)}${campo("Tipo", `<select id="gr-t-${k}">${TIPOS_DE_BLOCO.map(([v, n]) => `<option value="${v}"${v === b.tipo ? " selected" : ""}>${n}</option>`).join("")}</select>`)}</div>
      ${ls.length ? campo("Onde", `<div class="trilho" role="group" aria-label="Onde, no bloco ${k + 1}">${ls.map(([c, n]) => `<button type="button" class="pilula" data-acao="grade-ctx" data-k="${k}" data-c="${esc(c)}" aria-pressed="${(b.contextos || []).includes(c)}">${esc(n)}</button>`).join("")}</div>`, "contexto") : ""}
      ${rodape(`<button type="button" class="bt perigo" data-acao="grade-remover" data-k="${k}">Remover</button>`)}</div>`).join("");
  return topo + `
    ${campo("Dia da semana", `<div class="trilho" role="tablist" aria-label="Dia da semana">${DIAS_CURTOS.map((n, d) => `<button type="button" class="pilula" role="tab" data-acao="grade-dia" data-d="${d}" aria-selected="${d === G.dia}">${n}</button>`).join("")}</div>`, "blocosdodia")}
    ${linhas || '<p class="sub">Sem grade neste dia. Os dias sem grade usam as horas livres abaixo.</p>'}
    <div class="av-botoes"><button type="button" class="bt" data-acao="grade-bloco">${ICO.mais}Bloco</button></div>
    ${campo("Copiar para os outros dias", `<div class="trilho" role="group" aria-label="Copiar para">${DIAS_CURTOS.map((n, d) => d === G.dia ? "" : `<button type="button" class="pilula" data-acao="grade-copia-dia" data-d="${d}" aria-pressed="${G.copiar.has(d)}">${n}</button>`).join("")}</div>`, "copiargrade")}
    <div class="av-botoes"><button type="button" class="bt" data-acao="grade-copiar">Copiar</button></div>
    ${livre}`;
}
/* rotinaId: abrir direto nessa rotina (abrirRotina); sem ele, na rotina que vale hoje, ou na Normal. */
function abrirGrade(rotinaId) {
  const atual = hgHorasLivres(), dia = new Date(agora()).getDay(), salvas = rotinas(), vale = rotinaDoDia(diaDeAgora(agora()));
  const G = { rotina: vale ? vale.id : "normal", rotinas: {}, ordem: salvas.map(r => r.id), apagar: new Set(),
    dia, dias: {}, antes: {}, copiar: copiaPadrao(dia), livre: String(atual), livreAntes: atual };
  for (const r of salvas) G.rotinas[r.id] = rotinaEmEdicao(r);
  if (rotinaId && G.rotinas[rotinaId]) G.rotina = rotinaId;
  botoesMudaram();
  abrirFolha({ G, guardar() { lerGrade(G); }, desenhar: () => hgDesenharGrade(G) });
}
const abrirRotina = id => abrirGrade(id);
/* Dia por dia da Normal, o que muda de fato: so os dias cuja grade ficou diferente da que estava. */
const diasMudados = G => Object.keys(G.dias).map(Number).filter(d => JSON.stringify(gradeLimpa(G.dias[d])) !== G.antes[d]);
/* As rotinas com periodo que o Salvar grava: as novas e as que mudaram, fora as marcadas para apagar. */
const rotinasMudadas = G => G.ordem.filter(id => !G.apagar.has(id) && (G.rotinas[id].nova || JSON.stringify(rotinaParaGravar(G.rotinas[id])) !== G.rotinas[id].antes));
/* As regras dos blocos de um dia (lista ja limpa): o texto do erro, ou "". */
function erroDosBlocos(lista) {
  if (lista.some(b => !/^\d{2}:\d{2}$/.test(b.inicio) || !/^\d{2}:\d{2}$/.test(b.fim))) return "Preencha o início e o fim de cada bloco.";
  if (lista.some(b => !(minDeHora(b.inicio) < minDeHora(b.fim)))) return "O bloco precisa terminar depois de começar.";
  const k = lista.findIndex((b, j) => j && minDeHora(b.inicio) < minDeHora(lista[j - 1].fim));
  return k > 0 ? `Dois blocos se sobrepõem às ${lista[k].inicio}.` : "";
}
const erroDoPeriodo = R => !String(R.nome || "").trim() ? "Escreva o nome da rotina."
  : !DATA_DA_ROTINA.test(String(R.de)) || !DATA_DA_ROTINA.test(String(R.ate)) ? "Escolha o início e o fim do período."
  : R.de > R.ate ? "O período precisa terminar depois de começar." : "";
/* Leva a folha para a rotina e o dia do erro, e avisa. */
function erroNaGrade(G, rotina, dia, erro) {
  if (rotina !== G.rotina || dia !== G.dia) { G.rotina = rotina; G.dia = dia; G.copiar = copiaPadrao(dia); redesenharFolha("#nenhum"); }
  brinde(erro);
  return "folha";
}
/* Grava tudo o que mudou, em todas as rotinas, num Banco.cfg so: grade.<dia> so dos dias mudados da Normal, cada
   rotina nova ou mudada inteira, as marcadas como null, e as horas livres. */
function salvarGrade() {
  const G = lerGrade(); if (!G || toqueRepetido()) return "folha";
  const mudados = diasMudados(G), rots = rotinasMudadas(G);
  for (const d of mudados) { const erro = erroDosBlocos(gradeLimpa(G.dias[d])); if (erro) return erroNaGrade(G, "normal", d, erro); }
  for (const id of rots) {
    const R = G.rotinas[id], erro = erroDoPeriodo(R);
    if (erro) return erroNaGrade(G, id, G.dia, erro);
    for (let d = 0; d < 7; d++) { const e = erroDosBlocos(gradeLimpa(R.dias[d])); if (e) return erroNaGrade(G, id, d, e); }
  }
  const horas = Number(String(G.livre).replace(",", "."));
  if (String(G.livre).trim() === "" || !Number.isFinite(horas) || horas < 0 || horas > 24) { brinde("Use um número de horas entre 0 e 24."); return "folha"; }
  const parcial = {};
  for (const d of mudados) parcial["grade." + d] = gradeParaGravar(G.dias[d]);
  for (const id of rots) parcial["rotina." + id] = rotinaParaGravar(G.rotinas[id]);
  for (const id of G.apagar) if (!G.rotinas[id].nova) parcial["rotina." + id] = null;
  if (horas !== G.livreAntes) parcial.livreSemGrade = horas;
  const grava = Object.keys(parcial).length > 0;
  if (grava) Banco.cfg(parcial);
  botoesMudaram();
  fecharFolha();
  if (grava) brinde("Grade salva.");
  return "folha";
}
const ACOES_GRADE = {
  "grade-abrir"() { if (!toqueRepetido()) abrirGrade(); },
  "hg-rotina"(d) { if (!toqueRepetido()) abrirRotina(d.id); },
  "grade-dia"(d) { const G = lerGrade(); if (!G) return; G.dia = Number(d.d); G.copiar = copiaPadrao(G.dia); redesenharFolha("#nenhum"); },
  /* trocar de rotina fica no mesmo dia da semana */
  "grade-rotina"(d) {
    const G = lerGrade(); if (!G || (d.r !== "normal" && !G.rotinas[d.r])) return;
    G.rotina = d.r; G.copiar = copiaPadrao(G.dia); redesenharFolha("#nenhum");
  },
  /* + Nova rotina, Apagar rotina e Manter mudam as linhas de lugar: o segundo toque de um toque duplo nao conta */
  "grade-rotina-nova"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    const id = novoId(), dias = {};
    for (let d = 0; d < 7; d++) dias[d] = gradeLimpa(normalEditada(G, d));  // copia do que a Normal tem na folha agora
    G.rotinas[id] = { nome: "", de: "", ate: "", dias, nova: true, antes: "" };
    G.ordem.push(id); G.rotina = id; G.copiar = copiaPadrao(G.dia);
    redesenharFolha("#gr-rot-nome");
    botoesMudaram();
  },
  "grade-rotina-apagar"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G || !rotinaEditada(G)) return;
    G.apagar.add(G.rotina);
    redesenharFolha("#nenhum");
    botoesMudaram();
  },
  "grade-rotina-manter"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G || !rotinaEditada(G)) return;
    G.apagar.delete(G.rotina);
    redesenharFolha("#nenhum");
    botoesMudaram();
  },
  /* + Bloco e Remover mudam as linhas de lugar: o segundo toque de um toque duplo nao conta */
  "grade-bloco"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    const b = blocosDaGradeEditada(G, G.dia), fimDoUltimo = b.length ? b.map(x => minDeHora(x.fim)).reduce((a, c) => Math.max(a, Number.isFinite(c) ? c : 0), 0) : 9 * 60;
    const hh = m => dois(Math.floor(m / 60)) + ":" + dois(m % 60), ini = Math.min(fimDoUltimo, 23 * 60);
    b.push({ inicio: hh(ini), fim: hh(Math.min(ini + 60, 24 * 60 - 1)), nome: "Tarefas", tipo: "tarefas", contextos: [] });
    redesenharFolha("#gr-n-" + (b.length - 1));
    botoesMudaram();
  },
  "grade-remover"(d) {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    blocosDaGradeEditada(G, G.dia).splice(Number(d.k), 1);
    redesenharFolha("#nenhum");
    botoesMudaram();
  },
  "grade-ctx"(d) {
    const G = lerGrade(), b = G && blocosDaGradeEditada(G, G.dia)[Number(d.k)]; if (!b) return;
    b.contextos = alternarLugar(b.contextos || [], d.c);
    redesenharFolha("#nenhum");
  },
  "grade-copia-dia"(d) { const G = lerGrade(); if (!G) return; const n = Number(d.d); if (G.copiar.has(n)) G.copiar.delete(n); else G.copiar.add(n); redesenharFolha("#nenhum"); },
  "grade-copiar"() {
    const G = lerGrade(); if (!G) return;
    const para = [...G.copiar].filter(d => d !== G.dia).sort();
    if (!para.length) return brinde("Escolha os dias que vão receber esta grade.");
    const origem = gradeLimpa(blocosDaGradeEditada(G, G.dia));
    for (const d of para) { blocosDaGradeEditada(G, d); diasEditados(G)[d] = copia(origem); }
    redesenharFolha("#nenhum");
    brinde("Copiado para " + para.map(d => DIAS_CURTOS[d]).join(", ") + ". Toque em Salvar para guardar.");
  },
};

/* ---------- a folha da rota ---------- */
/* R guarda o que a folha mostrou ao abrir (antes) e o que esta digitado (nome, peso, subs, novaSub). */
const hgTelaDaRota = r => ({ nome: r.nome, peso: String(r.peso), subs: Object.fromEntries(r.subs.map(s => [s.id, s.nome])) });
function abrirRota(id) {
  const r0 = rotaPorId(id);
  if (!r0) return;
  const R = Object.assign({ id, antes: hgTelaDaRota(r0), novaSub: "" }, hgTelaDaRota(r0));
  botoesMudaram();
  abrirFolha({ R, guardar() { lerRota(R); }, desenhar: () => hgDesenharRota(R, r0) });
}
function lerRota(R) {
  if (temCampo("#hr-nome")) R.nome = valor("#hr-nome");
  if (temCampo("#hr-peso")) R.peso = valor("#hr-peso");
  if (temCampo("#hr-nova-sub")) R.novaSub = valor("#hr-nova-sub");
  const r = rotaPorId(R.id);
  for (const s of r ? r.subs : []) if (temCampo("#hr-sub-" + s.id)) R.subs[s.id] = valor("#hr-sub-" + s.id);
  return R;
}
function hgDesenharRota(R, r0) {
  const r = rotaPorId(R.id) || r0, nomeDaSub = s => (s.id in R.subs ? R.subs[s.id] : s.nome);
  const subs = r.subs.map(s => `<div class="rapido"><input type="text" id="hr-sub-${esc(s.id)}" value="${esc(nomeDaSub(s))}" aria-label="Nome da subcategoria">` +
    `<button type="button" class="bt perigo" data-acao="hangar-sub-apagar" data-id="${esc(r.id)}" data-sub="${esc(s.id)}">Apagar</button></div>`).join("");
  return cabecalhoFolha("Rota", "rotahangar") + `<form class="col" data-form="hangar-rota-salvar" autocomplete="off">
    ${campo("Nome", `<input type="text" id="hr-nome" value="${esc(R.nome)}">`)}
    ${campo("Peso", `<select id="hr-peso">${PESOS_DA_ROTA.map(([v, n]) => `<option value="${v}"${String(v) === String(R.peso) ? " selected" : ""}>${n}</option>`).join("")}</select>`, "peso")}
    <div class="campo"><div class="rotulo-linha"><span class="rotulo">Subcategorias</span>${ajuda("sub")}</div>${subs || '<p class="sub">Nenhuma ainda.</p>'}</div>
    ${campo("Nova subcategoria", `<div class="rapido"><input type="text" id="hr-nova-sub" value="${esc(R.novaSub)}" placeholder="Ex.: Exames"><button type="button" class="bt" data-acao="hangar-sub-nova" data-id="${esc(r.id)}">Criar</button></div>`, "novasub")}
    ${rodape(`<button type="button" class="bt perigo" data-acao="hangar-rota-apagar" data-id="${esc(r.id)}">${ICO.lixo}Apagar rota</button><button class="bt forte" type="submit">Salvar</button>`)}</form>`;
}
/* A rota inteira, com a fabrica por baixo: o cfg guarda o objeto todo de uma chave so. */
const rotaParaGravar = (r, mudou) => Object.assign({ nome: r.nome, peso: r.peso, ordem: r.ordem, subs: r.subs }, mudou);
const rotaAberta = id => (folhaAtual && folhaAtual.R && folhaAtual.R.id === id ? folhaAtual.R : null);
function salvarRotaDoHangar() {
  const f = folhaAtual, R = f && f.R, r = R && rotaPorId(R.id);
  if (!r || toqueRepetido()) return "folha";
  lerRota(R);
  const nome = String(R.nome).trim(), peso = Number(R.peso), mudou = {};
  if (!nome) { brinde("Dê um nome à rota."); return "folha"; }
  if (nome !== R.antes.nome.trim()) mudou.nome = nome;
  if (peso >= 1 && peso <= 3 && String(peso) !== R.antes.peso) mudou.peso = peso;
  let subsMudou = false;
  const subs = r.subs.map(s => {
    const n = s.id in R.subs ? String(R.subs[s.id]).trim() : "";
    if (n && n !== R.antes.subs[s.id]) { subsMudou = true; return { id: s.id, nome: n }; }
    return s;
  });
  if (subsMudou) mudou.subs = subs;
  const grava = Object.keys(mudou).length > 0;
  if (grava) Banco.cfg({ ["rota." + r.id]: rotaParaGravar(r, mudou) });
  botoesMudaram();
  fecharFolha();
  if (grava) brinde("Rota salva.");
  return "folha";
}

/* ---------- a folha dos locais ---------- */
const localParaGravar = (l, nome) => ({ nome, ordem: l.ordem });
/* L guarda o que a folha mostrou ao abrir (antes: id -> nome) e o que foi digitado e ainda nao salvo (digitado, novo):
   Salvar compara com o que estava na tela, nao com o que o banco tem agora (outro aparelho pode ter mexido). */
const hgLocaisDeAgora = () => ({ antes: Object.fromEntries(locaisCompletos().map(l => [l.id, l.nome])), digitado: {}, novo: "" });
function abrirLocais() {
  const L = hgLocaisDeAgora();
  botoesMudaram();
  abrirFolha({ L, guardar() { lerLocais(L); }, desenhar: () => hgDesenharLocais(L) });
}
function hgDesenharLocais(L) {
  const ls = locaisCompletos();
  for (const l of ls) if (!(l.id in L.antes)) L.antes[l.id] = l.nome;  // um local criado em outro aparelho entra quando aparece na folha
  const linhas = ls.map(l => `<div class="rapido"><input type="text" id="hl-${esc(l.id)}" value="${esc(l.id in L.digitado ? L.digitado[l.id] : l.nome)}" aria-label="Nome do local">` +
    `<button type="button" class="bt perigo" data-acao="locais-remover" data-id="${esc(l.id)}">Remover</button></div>`).join("");
  return cabecalhoFolha("Locais", "locais") + `<form class="col" data-form="locais-salvar" autocomplete="off">
    <div class="campo"><div class="rotulo-linha"><span class="rotulo">Onde dá para fazer</span>${ajuda("contexto")}</div>${linhas || '<p class="sub">Nenhum local. Toda tarefa vale como “Qualquer lugar”.</p>'}</div>
    ${campo("Novo local", `<div class="rapido"><input type="text" id="hl-novo" placeholder="Ex.: Na academia" value="${esc(L.novo)}"><button type="button" class="bt" data-acao="locais-novo">${ICO.mais}Adicionar</button></div>`)}
    ${rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">Salvar</button>')}</form>`;
}
/* Passa o digitado para o estado da folha, antes de qualquer redesenho. */
function lerLocais(L = folhaAtual && folhaAtual.L) {
  if (!L) return null;
  for (const l of locaisCompletos()) { const el = document.querySelector("#folha #hl-" + l.id); if (el) L.digitado[l.id] = el.value; }
  const n = document.querySelector("#folha #hl-novo"); if (n) L.novo = n.value;
  return L;
}
/* Os nomes que mudaram na folha em relacao ao que ela mostrou ao abrir, como { "local.<id>": { nome, ordem } }.
   Linha que a folha nunca mostrou nao conta. Sai null se algum nome ficou vazio (ja avisou). */
function nomesDosLocaisMudados(L) {
  const out = {};
  for (const l of locaisCompletos()) {
    if (!(l.id in L.antes) || !(l.id in L.digitado)) continue;
    const n = String(L.digitado[l.id]).trim();
    if (!n) { brinde("Escreva o nome do local."); return null; }
    if (n !== L.antes[l.id]) out["local." + l.id] = localParaGravar(l, n);
  }
  return out;
}
/* O local novo, depois do ultimo; chave e valor para o mesmo Banco.cfg dos nomes mudados. */
const localNovoParaGravar = nome => ({ ["local." + novoId()]: { nome, ordem: Math.max(0, ...locaisCompletos().map(l => l.ordem)) + 1 } });
const tarefasAbertasNoLocal = id => [...PV.itens.values()].filter(i => lugaresDe(i).includes(id) && !i.feitoEm && ATIVAS.includes(i.lista)).length;
/* A folha dos locais de cima, se for ela que esta aberta: depois de gravar, ela se refaz com o que o banco tem. */
const locaisAbertos = () => (folhaAtual && folhaAtual.L ? folhaAtual : null);

const ACOES_HANGAR = {
  ...ACOES_GRADE,
  "locais-abrir"() { if (!toqueRepetido()) abrirLocais(); },
  "locais-remover"(d) {
    const l = locaisCompletos().find(x => x.id === d.id); if (!l || toqueRepetido()) return;
    const f = locaisAbertos(), L = f && lerLocais(f.L), n = tarefasAbertasNoLocal(l.id);
    const quantas = n === 0 ? "Nenhuma tarefa aberta estava nele." : `${n} ${n === 1 ? "tarefa aberta estava nele e passa" : "tarefas abertas estavam nele e passam"} a valer como “Qualquer lugar”.`;
    confirmar(`Remover o local “${l.nome}”? ${quantas}`, "Remover", () => {
      Banco.cfg({ ["local." + l.id]: null });
      if (L) { delete L.antes[l.id]; delete L.digitado[l.id]; }
      botoesMudaram();
      if (locaisAbertos()) redesenharFolha("#nenhum");
      desenhar();
      brinde("Local removido.");
    });
  },
  "locais-novo"() {
    const f = locaisAbertos(); if (!f || toqueRepetido()) return;
    const L = lerLocais(f.L), nome = String(L.novo).trim();
    if (!nome) return brinde("Escreva o nome do local.");
    const mudados = nomesDosLocaisMudados(L); if (!mudados) return;
    Banco.cfg(Object.assign(mudados, localNovoParaGravar(nome)));
    Object.assign(L, hgLocaisDeAgora());  // tudo o que estava digitado acabou de ser gravado
    botoesMudaram();
    redesenharFolha("#hl-novo");
    desenhar();
    brinde("Local criado.");
  },
  "hangar-rota"(d) { if (!toqueRepetido()) abrirRota(d.id); },
  "hangar-rota-apagar"(d) {
    const r = rotaPorId(d.id); if (!r || toqueRepetido()) return;
    const R = rotaAberta(r.id); if (R) lerRota(R);
    confirmar(`Apagar a rota “${r.nome}”? As tarefas dela vão para “Sem rota”.`, "Apagar rota", () => {
      Banco.cfg({ ["rota." + r.id]: null });
      botoesMudaram();
      if (rotaAberta(r.id)) fecharFolha();
      desenhar();
      brinde("Rota apagada. As tarefas dela estão em “Sem rota”.");
    });
  },
  "hangar-sub-nova"(d) {
    const r = rotaPorId(d.id), R = rotaAberta(d.id); if (!r || !R || toqueRepetido()) return;
    lerRota(R);
    const nome = String(R.novaSub).trim();
    if (!nome) return brinde("Escreva o nome da subcategoria.");
    if (r.subs.some(s => semAcento(s.nome) === semAcento(nome))) return brinde("Já existe uma subcategoria com esse nome.");
    const sub = { id: novoId(), nome };
    Banco.cfg({ ["rota." + r.id]: rotaParaGravar(r, { subs: [...r.subs, sub] }) });
    R.antes.subs[sub.id] = nome; R.novaSub = "";
    botoesMudaram();
    redesenharFolha("#hr-nova-sub");
    desenhar();
    brinde("Subcategoria criada.");
  },
  "hangar-sub-apagar"(d) {
    const r = rotaPorId(d.id), s = r && r.subs.find(x => x.id === d.sub); if (!s || toqueRepetido()) return;
    const R = rotaAberta(r.id); if (R) lerRota(R);
    confirmar(`Apagar a subcategoria “${s.nome}”? Os itens dela vão para “Sem subcategoria”.`, "Apagar", () => {
      const viva = rotaPorId(r.id); if (!viva) return;
      Banco.cfg({ ["rota." + viva.id]: rotaParaGravar(viva, { subs: viva.subs.filter(x => x.id !== s.id) }) });
      if (R) { delete R.antes.subs[s.id]; delete R.subs[s.id]; }
      botoesMudaram();
      if (rotaAberta(r.id)) redesenharFolha("#nenhum");
      desenhar();
      brinde("Subcategoria apagada.");
    });
  },
  "passos-parados"() { if (!toqueRepetido()) abrirPassosParados(); },
  "hg-arquivo"() { if (toqueRepetido()) return; hgPedirArquivo(); botoesMudaram(); desenhar(); },
};
const FORMS_HANGAR = {
  "grade-salvar": salvarGrade,
  "locais-salvar"() {
    const f = locaisAbertos(); if (!f || toqueRepetido()) return "folha";
    const L = lerLocais(f.L), mudados = nomesDosLocaisMudados(L); if (!mudados) return "folha";
    const novo = String(L.novo).trim();  // Enter ou "Ir" no teclado salva o formulario inteiro: o que esta no campo nao se perde
    if (novo) Object.assign(mudados, localNovoParaGravar(novo));
    const grava = Object.keys(mudados).length > 0;
    if (grava) Banco.cfg(mudados);
    botoesMudaram();
    fecharFolha();
    if (grava) brinde("Locais salvos.");
    return "folha";
  },
  "hangar-rota-salvar": salvarRotaDoHangar,
  "hangar-nova-rota"(f) {
    const el = f && (f.n || (f.querySelector && f.querySelector('[name="n"]'))), nome = el ? String(el.value || "").trim() : "";
    if (toqueRepetido()) return;
    if (!nome) return brinde("Escreva o nome da rota.");
    el.value = "";
    Banco.cfg({ ["rota." + novoId()]: { nome, peso: 2, ordem: Math.max(0, ...rotas().map(r => r.ordem)) + 1, subs: [] } });
    botoesMudaram();
    brinde(`Rota “${nome}” criada.`);
  },
};

registrarAcoes(ACOES_HANGAR);
registrarForms(FORMS_HANGAR);
/* De ou Ate da rotina mudou: o aviso de cruzamento acompanha (so esses dois campos, pelo id) */
if (typeof document !== "undefined" && document.addEventListener)
  document.addEventListener("change", ev => { const el = ev.target; if (el && (el.id === "gr-rot-de" || el.id === "gr-rot-ate") && gradeEmEdicao()) mudouPeriodoDaRotina(); });

"use strict";
/* telas-avisos.js: as telas dos avisos insistentes. As regras moram em avisos.js (o mesmo comportamento do Tipos.java)
   e nao mudam; aqui so se desenha e se responde aos toques.
   - O campo "Tipo de aviso" (campoTipoDeAviso), que a ficha (E.alarme) e o Virar tarefa (VT.alarme) usam: os tipos e
     "So nesta tarefa…", que abre o editor por cima da folha; salvar ali poe a sequencia so na folha (ela vale quando a
     tarefa for salva). O campo escolhe direto no estado da folha aberta, e o rotulo, o "?" e os ids (e-alarme, vt-alarme)
     sao os que as folhas leem.
   - A linha da nao confirmada (blocoNaoConfirmada), que a faixa do Hoje desenha: Feito · Adiar · Visto; Adiar abre
     10 min · 1 hora · Amanha · Escolher horario. Responder e a mesma regra da faixa do Hoje.
   - A lista de tipos (abrirTiposDeAviso, que os Ajustes abrem) e o editor de um tipo (abrirEditorDeTipo), com a sequencia
     desenhada em SVG. Um numero enorme travava o app ao desenhar: todo numero passa por entre() antes.
   Os nomes do 3.0 ficam (ACOES_AVISOS, campoTipo, caixaTipo, responderAviso, abrirEditorDeTipo, mudouNoAviso...); a
   lista agora e abrirTiposDeAviso. */

const SO_NESTA = "__so";
const DE_FABRICA = ["lembrete", "urgente"];  // mudam e voltam ao padrao, mas nao se apagam
const NOME_DO_JEITO = { vibrar: "Só vibra", bipar: "Vibra e bipa", furar: "Fura o silencioso" };
const ORDEM_DOS_TIPOS = { lembrete: 0, urgente: 1, um: 3 };
let adiandoAviso = null;   // a tarefa que esta mostrando as opcoes de adiar
let avBotoesNaTela = "";   // os lembretes da faixa na ultima vez: mudou, e os botoes trocaram de lugar

registrarAjuda({
  tipoaviso: ["Tipo de aviso", "Diz como o lembrete insiste: quantas vezes avisa, de quanto em quanto tempo e quando passa a tocar mesmo no silencioso. Só para com Feito, Adiar ou Visto. Os tipos mudam em Ajustes, Tipos de aviso; Só nesta tarefa monta uma sequência só para esta."],
  simboloaviso: ["Desenho no PC", "O ícone que aparece no aviso do computador: o sino para o lembrete comum, a sirene para o que não pode passar. No celular, o que muda é como cada aviso toca."],
  avisoporaviso: ["Aviso por aviso", "Cada linha é um aviso da sequência: quantos minutos espera depois do anterior, como toca (só vibra, vibra e bipa, ou fura o silencioso) e quantos bipes. O primeiro toca na hora marcada."],
  testaraviso: ["Testar", "Toca a sequência de verdade neste celular, com 3 segundos entre um aviso e o outro, para você ouvir como fica. Parar o teste, ou fechar esta folha, corta na hora."],
});

const temProprio = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
/* A folha aberta que tem o campo: a ficha (E) ou o Virar tarefa (VT). */
function ondeFicaOAlarme() {
  if (!folhaAtual) return null;
  if (folhaAtual.E) return { dono: folhaAtual.E, prefixo: "e" };
  return folhaAtual.VT ? { dono: folhaAtual.VT, prefixo: "vt" } : null;
}

/* ---------- o campo ---------- */
function campoTipo(prefixo, alarme) {
  const tipos = todosOsTipos(PV.tipos), so = !!alarme && typeof alarme === "object";
  const atual = so ? SO_NESTA : alarme === undefined || alarme === null ? "um" : temProprio(tipos, alarme) ? alarme : "lembrete";
  const plano = so ? planoDoItem({ alarme }, PV.tipos) : tipos[atual];
  const opcao = (v, nome) => `<option value="${esc(v)}"${v === atual ? " selected" : ""}>${esc(nome)}</option>`, p = esc(prefixo);
  return campo("Tipo de aviso", `<select id="${p}-alarme" data-av-campo="${p}">${Object.entries(tipos).map(([id, t]) => opcao(id, t.nome)).join("")}${opcao(SO_NESTA, "Só nesta tarefa…")}</select>`, "tipoaviso") +
    `<p class="sub av-resumo"><span>${esc(resumoDoPlano(plano))}</span>${so ? '<button type="button" class="bt leve" data-acao="av-mudar-so">Mudar</button>' : ""}</p>`;
}
const caixaTipo = (prefixo, alarme, escondida) => `<div id="${esc(prefixo)}-campo-alarme" class="campo-alarme"${escondida ? " hidden" : ""}>${campoTipo(prefixo, alarme)}</div>`;
/* O campo inteiro para a folha de it: prefixo "e" (ficha) ou "vt" (Virar tarefa); sem ele, o da folha aberta. escondida: o
   Virar tarefa sem hora (o tipo so faz sentido com hora; acertarCampoTipo mostra quando a hora e escrita). */
function campoTipoDeAviso(it, prefixo, escondida) {
  const onde = prefixo || (ondeFicaOAlarme() || { prefixo: "e" }).prefixo;
  return caixaTipo(onde, it ? it.alarme : undefined, escondida);
}
/* No Virar tarefa, o tipo so faz sentido com hora: aparece quando a hora e escrita e some quando ela e apagada. (Na ficha,
   o campo so e desenhado com o lembrete, e ela se refaz quando ele muda.) */
function acertarCampoTipo() {
  const el = folhaAtual && folhaAtual.VT ? document.getElementById("vt-campo-alarme") : null;
  if (el) el.hidden = !valor("#vt-hora");
}
/* Escolheu um tipo: so o campo se refaz (o resumo muda), sem redesenhar a folha (que perderia o digitado). */
function refazerCampoTipo() {
  const f = ondeFicaOAlarme(), el = f && document.getElementById(f.prefixo + "-campo-alarme");
  if (el) el.innerHTML = campoTipo(f.prefixo, f.dono.alarme);
}
/* O editor abre por cima da folha: ela guarda o digitado (guardar) e volta como estava ao fechar. Salvar ali poe a
   sequencia so no estado da folha; a tarefa grava quando ela for salva. */
function abrirSoNesta() {
  const f = ondeFicaOAlarme(); if (!f) return;
  const dono = f.dono, atual = planoDoItem({ alarme: dono.alarme }, PV.tipos) || copia(TIPOS_PADRAO.um);
  abrirEditorDeTipo({ so: true, plano: Object.assign(atual, { nome: "Só nesta tarefa" }), aoSalvar(plano) { dono.alarme = plano; } });
}

/* ---------- a linha da nao confirmada (a faixa e do Hoje) ---------- */
/* Toque duplo: depois de uma resposta, outra tarefa (ou outra opcao) aparece no mesmo lugar, e o segundo toque valeria
   para ela. Mudou a lista (ate por resposta em outro aparelho), os toques esperam um instante (botoesMudaram). */
function avConferirBotoes() {
  const lista = naoConfirmados(PV.itens.values(), PV.respostas, PV.tipos, agora());
  const botoes = lista.map(i => chaveDoLembrete({ id: i.id, quando: i.quando }) + (adiandoAviso === i.id ? "+" : "")).join("|");
  if (botoes === avBotoesNaTela) return;
  if (avBotoesNaTela) botoesMudaram();
  avBotoesNaTela = botoes;
}
function blocoNaoConfirmada(it) {
  avConferirBotoes();
  const id = esc(it.id), bt = (r, rotulo, extra = "", forte = false) => `<button type="button" class="bt${forte ? " forte" : ""}" data-acao="aviso-resp" data-id="${id}" data-r="${r}"${extra}>${rotulo}</button>`;
  const botoes = adiandoAviso === it.id
    ? bt("adiado", "10 min", ' data-o="10"') + bt("adiado", "1 hora", ' data-o="60"') + bt("adiado", "Amanhã", ' data-o="amanha"') + `<button type="button" class="bt" data-acao="aviso-horario" data-id="${id}">Escolher horário</button>`
    : bt("feito", "Feito", "", true) + `<button type="button" class="bt" data-acao="aviso-adiar" data-id="${id}">Adiar</button>` + bt("visto", "Visto");
  return `<div class="cartao nc-linha"><button type="button" class="fim-titulo" data-acao="editar" data-id="${id}">${esc(it.titulo) || '<span class="apagado">(sem título)</span>'}</button>
    <span class="meta"><span class="etq amb">${esc(quandoCurto(it.quando))}</span></span><div class="av-botoes">${botoes}</div></div>`;
}
/* Feito conclui pela ficha (milhas, celebracao); Adiar leva a hora e cala a antiga; Visto cala e deixa aberta. A regra e a
   da faixa do Hoje, num lugar so. */
function responderAviso(id, resposta, opcao) {
  adiandoAviso = null;
  return hjResponderAviso(id, resposta, opcao);
}

/* ---------- a lista de tipos ---------- */
function abrirTiposDeAviso() {
  botoesMudaram();
  abrirFolha({
    tiposDeAviso: true, viva: true,
    desenhar() {
      const lista = Object.entries(todosOsTipos(PV.tipos)).sort(([a, p], [b, q]) =>
        (ORDEM_DOS_TIPOS[a] ?? 2) - (ORDEM_DOS_TIPOS[b] ?? 2) || String(p.nome).localeCompare(String(q.nome), "pt-BR"));
      const linha = ([id, p]) => {
        const dentro = `${p.simbolo === "sirene" ? ICO.sirene : ICO.sino}<span><b>${esc(p.nome)}</b><small>${esc(resumoDoPlano(p))}</small></span>`;
        return id === "um" ? `<div class="escolha parada">${dentro}</div>` : `<button type="button" class="escolha" data-acao="av-editar" data-id="${esc(id)}">${dentro}</button>`;
      };
      return cabecalhoFolha("Tipos de aviso", "tipoaviso") + `<div class="escolhas">${lista.map(linha).join("")}</div>
        <p class="sub">Mudar um tipo vale para os próximos avisos. O que já está tocando continua como começou.</p>` +
        rodape('<button type="button" class="bt forte" data-acao="av-novo">Criar um tipo</button>');
    },
  });
}

/* ---------- o editor ---------- */
const entre = (v, min, max) => Math.min(max, Math.max(min, v));  // um numero enorme travava o app ao desenhar o grafico
const ajeitarEsperas = passos => passos.forEach((a, k) => { a.espera = k ? a.espera || 1 : 0; });
/* A amostra de cor da legenda e de cada bloco do desenho: so SVG. */
const avAmostra = jeito => `<svg class="av-amostra ${jeito}" width="16" height="10" viewBox="0 0 16 10" aria-hidden="true"><rect x="1" y="1" width="14" height="8" rx="2"/></svg>`;
/* A sequencia: uma coluna por aviso, com um bloco por bipe (o que so vibra, um tracejado), e embaixo o minuto em que ele
   toca. A largura e a das colunas: com muitos avisos, o desenho rola de lado dentro da caixa dele. */
function graficoDoPlano(p) {
  const COL = 24, ALTO = 150, CHAO = 126;  // 24 px por aviso: os 14 do Urgente cabem no celular, e o minuto (ate 720) cabe na coluna
  const passos = p.passos.slice(0, LIMITES.avisos), maior = Math.max(1, ...passos.map(a => entre(Number(a.bipes) || 0, 0, LIMITES.bipes)));
  const bloco = Math.max(3, Math.min(22, Math.floor(110 / maior) - 2)), largura = passos.length * COL;
  let minuto = 0;
  const colunas = passos.map((a, k) => {
    minuto += k ? entre(Number(a.espera) || 0, 0, LIMITES.espera) : 0;
    const n = a.jeito === "vibrar" ? 1 : entre(Number(a.bipes) || 1, 1, LIMITES.bipes), alto = a.jeito === "vibrar" ? 8 : bloco, x = k * COL + 4;
    const blocos = Array.from({ length: n }, (_, j) => `<rect x="${x}" y="${CHAO - (j + 1) * (alto + 2)}" width="${COL - 8}" height="${alto}" rx="2"/>`).join("");
    return `<g class="av-col ${esc(a.jeito)}">${blocos}<text x="${k * COL + COL / 2}" y="${ALTO - 6}">${minuto}</text></g>`;
  }).join("");
  return `<div class="av-grafico"><svg class="av-seq" width="${largura}" height="${ALTO}" viewBox="0 0 ${largura} ${ALTO}" role="img" aria-label="${esc(resumoDoPlano(p))}">` +
    `<line class="av-chao" x1="0" y1="${CHAO + 1}" x2="${largura}" y2="${CHAO + 1}"/>${colunas}</svg></div>` +
    `<p class="sub av-legenda"><span>${avAmostra("vibrar")}só vibra</span><span>${avAmostra("bipar")}respeita o silencioso</span><span>${avAmostra("furar")}fura o silencioso</span></p>`;
}
/* { id?, plano, aoSalvar(plano), voltar?() (ao fechar), so? (a sequencia de uma tarefa so: sem nome, sem apagar) } */
function abrirEditorDeTipo({ id, plano, aoSalvar, voltar, so } = {}) {
  const Av = { id, so: !!so, plano: copia(plano), aberto: false, pergunta: null, erro: "", testando: false, aoSalvar };
  botoesMudaram();
  abrirFolha({
    Av, guardar() { guardarNomeDoTipo(Av); },
    desenhar: () => avDesenharEditor(Av),
    aoFechar() {
      if (Av.testando && Nativo.P) { Av.testando = false; try { Promise.resolve(Nativo.P.pararTeste()).catch(() => {}); } catch (e) { /* o aparelho ja parou */ } }
      if (voltar) voltar();
    },
  });
}
function avDesenharEditor(Av) {
  const p = Av.plano, fortes = p.passos.filter(a => a.jeito === "furar").length, leves = p.passos.length - fortes;
  const intervalo = p.passos.length > 1 ? p.passos[p.passos.length - 1].espera : 1;
  const faixa = (grupo, nome, rotulo, min, max, v, unidade) => `<div class="campo"><label class="rotulo av-valor" for="av-${nome}"><span>${rotulo}</span><b id="av-v-${nome}" data-unidade="${unidade}">${v}${unidade}</b></label>` +
    `<input type="range" id="av-${nome}" data-av-${grupo}="${nome.replace("rep-", "")}" data-av-mostra="av-v-${nome}" min="${min}" max="${max}" value="${v}"></div>`;
  const passo = (a, k) => `<div class="av-linha"><b>${k + 1}º</b>
    <input type="number" id="av-e${k}" data-av-k="${k}" data-av-c="espera" inputmode="numeric" min="${k ? 1 : 0}" max="${LIMITES.espera}" value="${a.espera}" aria-label="Espera do ${k + 1}º aviso, em minutos"${k ? "" : " disabled"}>
    <select id="av-j${k}" data-av-k="${k}" data-av-c="jeito" aria-label="Jeito do ${k + 1}º aviso">${JEITOS.map(v => `<option value="${v}"${v === a.jeito ? " selected" : ""}>${NOME_DO_JEITO[v]}</option>`).join("")}</select>
    <input type="number" id="av-b${k}" data-av-k="${k}" data-av-c="bipes" inputmode="numeric" min="1" max="${LIMITES.bipes}" value="${a.bipes || ""}" aria-label="Bipes do ${k + 1}º aviso"${a.jeito === "vibrar" ? " disabled" : ""}>
    <button type="button" class="bt" data-acao="av-tirar" data-k="${k}" aria-label="Tirar o ${k + 1}º aviso"${p.passos.length === 1 ? " disabled" : ""}>${ICO.lixo}</button></div>`;
  const erro = Av.erro || (Av.so ? erroDoPlano(p) : "");
  const lado = Av.so || !Av.id ? "" : DE_FABRICA.includes(Av.id)
    ? '<button type="button" class="bt" data-acao="av-padrao">Voltar ao padrão</button>' : `<button type="button" class="bt perigo" data-acao="av-apagar">${ICO.lixo}Apagar</button>`;
  return cabecalhoFolha(Av.so ? "Só nesta tarefa" : "Tipo de aviso", "tipoaviso") +
    (Av.so ? "" : campo("Nome", `<input type="text" id="av-nome" maxlength="${LIMITES.nome}" value="${esc(p.nome || "")}" placeholder="Ex.: Remédio">`)) +
    campo("Desenho no PC", `<div class="trilho" role="group" aria-label="Desenho no PC">${[["sino", "Sino"], ["sirene", "Sirene"]].map(([s, n]) =>
      `<button type="button" class="pilula" data-acao="av-simbolo" data-s="${s}" aria-pressed="${p.simbolo === s}">${n}</button>`).join("")}</div>`, "simboloaviso") +
    `<p class="av-total"><b>${esc(resumoDoPlano(p))}</b>${p.repetir.vezes ? `<br>Sem resposta: ${totalDeAvisos(p)} avisos em ${tempoCurto(duracaoTotal(p))}` : ""}</p>` +
    graficoDoPlano(p) +
    (Av.pergunta ? `<div class="aviso" role="alert"><span>${esc(Av.pergunta.texto)}</span><span class="av-botoes"><button type="button" class="bt" data-acao="av-nao">Manter</button><button type="button" class="bt forte" data-acao="av-sim">${esc(Av.pergunta.sim)}</button></span></div>` : "") +
    `<div class="rotulo-linha av-titulo"><span class="rotulo">Ajuste rápido</span>${ajuda("jeitos")}</div>
    <div class="av-faixas">${faixa("rapido", "intervalo", "Intervalo", 1, Math.max(30, intervalo), intervalo, " min")}
      ${faixa("rapido", "suaves", "Respeitam o silencioso", fortes ? 0 : 1, Math.max(leves, Math.min(10, LIMITES.avisos - fortes)), leves, "")}
      ${faixa("rapido", "bipes", "Bipes ao furar o silencioso, até", leves ? 0 : 1, Math.max(fortes, Math.min(10, LIMITES.avisos - leves)), fortes, "")}</div>
    <div class="rotulo-linha"><button type="button" class="bt" data-acao="av-detalhes" aria-expanded="${Av.aberto}">${Av.aberto ? "Fechar o aviso por aviso" : "Ajustar aviso por aviso"}</button>${ajuda("avisoporaviso")}</div>
    ${Av.aberto ? `<div class="av-linhas"><div class="av-linha av-cab" aria-hidden="true"><span></span><span>Espera (min)</span><span>Jeito</span><span>Bipes</span><span></span></div>${p.passos.map(passo).join("")}
      <div class="av-botoes"><button type="button" class="bt" data-acao="av-mais"${p.passos.length >= LIMITES.avisos ? " disabled" : ""}>${ICO.mais}Adicionar aviso</button></div></div>` : ""}
    <div class="rotulo-linha av-titulo"><span class="rotulo">Se ninguém responder</span>${ajuda("repetiraviso")}</div>
    <div class="av-faixas">${faixa("repetir", "rep-vezes", "Repetir", 0, LIMITES.vezes, p.repetir.vezes, "×")}
      ${faixa("repetir", "rep-espera", "Depois de esperar", 1, Math.max(60, p.repetir.espera), p.repetir.espera, " min")}</div>` +
    (erro ? `<div class="aviso" role="alert"><span>${esc(erro)}</span></div>` : "") +
    (Nativo.P ? `<div class="av-botoes"><button type="button" class="bt" data-acao="av-testar">Testar</button><button type="button" class="bt" data-acao="av-parar">Parar o teste</button>${ajuda("testaraviso")}</div>` : "") +
    `<div class="rodape entre"><span>${lado}</span><button type="button" class="bt forte" data-acao="av-salvar">Salvar</button></div>`;
}
const editor = () => (folhaAtual && folhaAtual.Av) || null;
function guardarNomeDoTipo(Av = editor()) {
  const el = document.querySelector("#folha #av-nome");
  if (Av && !Av.so && el) Av.plano.nome = el.value;
}
function redesenharEditor(foco) { guardarNomeDoTipo(); redesenharFolha(foco || "#nenhum"); }

/* Os ouvintes da pagina (no fim deste arquivo) chamam em "input" e "change", so para os campos dos avisos. */
function mudouNoAviso(el, evento) {
  const d = el.dataset || {};
  if (el.id === "vt-hora") return acertarCampoTipo();
  if (d.avCampo !== undefined) {
    const f = ondeFicaOAlarme();
    if (evento !== "change" || !f) return;
    if (el.value === SO_NESTA) return abrirSoNesta();
    f.dono.alarme = el.value;
    return refazerCampoTipo();
  }
  const Av = editor(); if (!Av) return;
  if (d.avMostra && evento === "input") {  // arrastando: so mostra o numero
    const v = document.getElementById(d.avMostra);
    if (v) v.textContent = el.value + ((v.dataset && v.dataset.unidade) || "");
    return;
  }
  if (evento !== "change") return;
  const foco = el.id ? "#" + el.id : "", n = el.value === "" ? NaN : Number(el.value);
  if (d.avRapido) {
    const x = ajusteRapido(Av.plano.passos, d.avRapido, n);
    Av.pergunta = x.apaga ? { texto: "Isso apaga ajustes que você fez aviso por aviso.", sim: "Mudar mesmo assim", fazer() { Av.plano.passos = x.passos; } } : null;
    if (!x.apaga) Av.plano.passos = x.passos;
    if (x.apaga) botoesMudaram();  // a pergunta aparece no meio da folha
  } else if (d.avRepetir) {
    if (Number.isInteger(n)) Av.plano.repetir[d.avRepetir] = d.avRepetir === "vezes" ? entre(n, 0, LIMITES.vezes) : entre(n, 1, LIMITES.esperaRepetir);
  } else if (d.avK !== undefined) {
    const a = Av.plano.passos[Number(d.avK)]; if (!a) return;
    if (d.avC === "jeito" && JEITOS.includes(el.value)) { a.jeito = el.value; a.bipes = a.jeito === "vibrar" ? 0 : Math.max(1, a.bipes); }
    else if (d.avC === "espera" && Number.isInteger(n)) a.espera = Number(d.avK) ? entre(n, 1, LIMITES.espera) : 0;
    else if (d.avC === "bipes" && Number.isInteger(n)) a.bipes = a.jeito === "vibrar" ? 0 : entre(n, 1, LIMITES.bipes);
    Av.pergunta = null;
  } else return;
  Av.erro = "";
  redesenharEditor(foco);
}
/* So os campos dos avisos, dentro da folha: o campo do tipo (data-av-campo), os do editor (id av-...) e a hora do Virar tarefa. */
const avDoAviso = el => !!(el && el.dataset && (el.dataset.avCampo !== undefined || /^av-/.test(el.id || "") || el.id === "vt-hora") && el.closest && el.closest("#folha"));

const ACOES_AVISOS = {
  "aviso-resp"(d) {
    if (toqueRepetido() || !["feito", "adiado", "visto"].includes(d.r) || (d.r === "adiado" && !["10", "60", "amanha"].includes(d.o))) return;
    responderAviso(d.id, d.r, d.o);
  },
  "aviso-horario"(d) { if (toqueRepetido()) return; adiandoAviso = null; abrirQuando(d.id); },
  "aviso-adiar"(d) { if (toqueRepetido()) return; adiandoAviso = d.id; botoesMudaram(); desenhar(); },
  "av-tipos"() { if (!toqueRepetido()) abrirTiposDeAviso(); },
  "av-mudar-so"() { if (!toqueRepetido()) abrirSoNesta(); },
  "av-novo"() {
    if (toqueRepetido()) return;
    const id = "t" + novoId();
    abrirEditorDeTipo({ plano: Object.assign(copia(TIPOS_PADRAO.lembrete), { nome: "" }), aoSalvar: p => Banco.tipo(id, p) });
  },
  "av-editar"(d) {
    const tipos = todosOsTipos(PV.tipos);
    if (toqueRepetido() || d.id === "um" || !temProprio(tipos, d.id)) return;
    abrirEditorDeTipo({ id: d.id, plano: tipos[d.id], aoSalvar: p => Banco.tipo(d.id, p) });
  },
  "av-simbolo"(d) { const Av = editor(); if (Av && (d.s === "sino" || d.s === "sirene")) { Av.plano.simbolo = d.s; redesenharEditor(); } },
  "av-detalhes"() { const Av = editor(); if (Av) { Av.aberto = !Av.aberto; redesenharEditor(); } },
  "av-mais"() {
    const Av = editor(); if (!Av || Av.plano.passos.length >= LIMITES.avisos) return;
    const ultimo = Av.plano.passos[Av.plano.passos.length - 1];
    Av.plano.passos.push(Object.assign(copia(ultimo), { espera: ultimo.espera || 1 }));
    Av.erro = ""; redesenharEditor();
  },
  "av-tirar"(d) {
    const Av = editor(); if (!Av || Av.plano.passos.length <= 1 || toqueRepetido()) return;
    Av.plano.passos.splice(Number(d.k), 1);
    ajeitarEsperas(Av.plano.passos);
    Av.erro = ""; botoesMudaram(); redesenharEditor();
  },
  "av-sim"() {
    const Av = editor(); if (!Av || !Av.pergunta || toqueRepetido()) return;
    const q = Av.pergunta; Av.pergunta = null; q.fazer();
    if (editor() === Av) redesenharEditor();
  },
  "av-nao"() { const Av = editor(); if (Av) { Av.pergunta = null; redesenharEditor(); } },
  "av-padrao"() {
    const Av = editor(); if (!Av || !temProprio(TIPOS_PADRAO, Av.id)) return;
    Av.plano = copia(TIPOS_PADRAO[Av.id]); Av.pergunta = null; Av.erro = "";
    redesenharFolha("#nenhum");
    brinde("Voltou ao padrão. Toque em Salvar para valer.");
  },
  "av-apagar"() {
    const Av = editor(); if (!Av || toqueRepetido()) return;
    Av.pergunta = { texto: "Quem usa este tipo passa a usar o Lembrete.", sim: "Apagar", fazer() {
      Banco.tipo(Av.id, Object.assign(copia(PV.tipos.get(Av.id) || Av.plano), { apagado: true }));
      botoesMudaram();
      fecharFolha();
      brinde("Tipo apagado. Quem usava passa a usar o Lembrete.");
    } };
    botoesMudaram();
    redesenharEditor();
  },
  "av-salvar"() {
    const Av = editor(); if (!Av || toqueRepetido()) return;
    guardarNomeDoTipo(Av);
    const p = copia(Av.plano);
    if (typeof p.nome === "string") p.nome = p.nome.trim();
    delete p.mudado; delete p.apagado;
    Av.erro = validarPlano(p);
    if (Av.erro) return redesenharFolha("#nenhum");
    Av.aoSalvar(p);
    botoesMudaram();
    fecharFolha();
    if (!Av.so) brinde("Tipo de aviso salvo.");
  },
  "av-testar"() {
    const Av = editor(); if (!Av || !Nativo.P) return;
    const erro = erroDoPlano(Av.plano);
    if (erro) { Av.erro = erro; return redesenharEditor(); }
    Av.testando = true;
    Promise.resolve(Nativo.P.testar({ plano: copia(Av.plano) })).catch(() => brinde("Não consegui tocar o teste agora."));
  },
  "av-parar"() { const Av = editor(); if (Av && Nativo.P) { Av.testando = false; Promise.resolve(Nativo.P.pararTeste()).catch(() => {}); } },
};

registrarAcoes(ACOES_AVISOS);
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("input", ev => { if (avDoAviso(ev.target)) mudouNoAviso(ev.target, "input"); });
  document.addEventListener("change", ev => { if (avDoAviso(ev.target)) mudouNoAviso(ev.target, "change"); });
}

"use strict";
/* telas-gatilhos.js: Ajustes > Gatilhos do Ditado. O modelo (ler, validar, link de teste, gravar) mora em gatilhos.js;
   aqui so se desenha e se responde aos toques.
   - O bloco dos Ajustes (gatCorpoDoBloco): a contagem e o botao que abre a lista.
   - A lista (abrirGatilhos), uma folha viva: uma linha por gatilho (frase, atalho, link curto) e "Criar um gatilho".
   - O editor (abrirEditorDeGatilho): frase, atalho e link. Salvar valida a lista INTEIRA com a linha aplicada e mostra,
     ao lado de cada campo, so os erros da linha que se edita. Testar e um link (<a target="_blank">), como os de dados.js:
     o href acompanha o campo do link a cada tecla, sem redesenhar a folha. */

registrarAjuda({
  gatilhos: ["Gatilhos do Ditado", "Um gatilho é uma frase que abre uma página com a sua pesquisa dentro. Diga, por exemplo, “James, pesquisar produto GV2374”: o Ditado abre o link do gatilho com GV2374 no lugar de {busca}. No PC também dá para digitar: Shift esquerdo duas vezes, depois o atalho e a busca (pp GV2374). O que você muda aqui chega ao PC em até 1 minuto."],
});

const GAT_AVISO_PC = "O Ditado pega em até 1 minuto.";
const gatEhHttp = link => /^https?:\/\/\S/i.test(String(link || "").trim());

/* o endereco sem o https:// e cortado, so para caber na linha da lista */
function gatLinkCurto(link) {
  const s = String(link || "").replace(/^https?:\/\//i, "");
  return s.length > 42 ? s.slice(0, 41) + "…" : s;
}

function gatCorpoDoBloco() {
  const n = gatLista().length;
  return `<p class="sub">${n ? esc(plural(n, "gatilho", "gatilhos")) : "Nenhum ainda"}</p>` +
    `<div class="aj-botoes"><button type="button" class="bt" data-acao="gat-lista">Gatilhos do Ditado</button></div>`;
}

/* ---------- a lista ---------- */
function abrirGatilhos() {
  botoesMudaram();
  abrirFolha({
    gatilhos: true, viva: true,
    desenhar() {
      const lista = gatLista();
      const linha = (t, k) => `<button type="button" class="escolha" data-acao="gat-editar" data-id="${k}"><span><b>${esc(t.frase)}</b>` +
        `<small>${t.atalho ? `<span class="etq mono">${esc(t.atalho)}</span> ` : ""}${esc(gatLinkCurto(t.link))}</small></span></button>`;
      return cabecalhoFolha("Gatilhos do Ditado", "gatilhos") +
        (lista.length ? `<div class="escolhas">${lista.map(linha).join("")}</div>` : '<p class="sub">Nenhum gatilho ainda.</p>') +
        rodape('<button type="button" class="bt forte" data-acao="gat-novo">Criar um gatilho</button>');
    },
  });
}

/* ---------- o editor ---------- */
/* { indice (null: um gatilho novo), g: a linha como esta na tela, erros: [{linha, campo, texto}] da linha, fora: texto do
   conflito que esta em OUTRA linha da lista }. */
function abrirEditorDeGatilho(indice) {
  const lista = gatLista();
  const g = indice === null ? { frase: "", atalho: "", link: "" } : Object.assign({}, lista[indice]);
  botoesMudaram();
  abrirFolha({
    Gat: { indice, g, erros: [], fora: "", original: indice === null ? null : lista[indice].frase },
    guardar() { gatGuardarDigitado(); },
    desenhar() { return gatDesenharEditor(this.Gat); },
  });
}
const gatEditor = () => (folhaAtual && folhaAtual.Gat) || null;

/* o que esta escrito nos campos vai para o estado da folha (ela guarda ao ser coberta pela de confirmar e ao fechar) */
function gatGuardarDigitado(Gat = gatEditor()) {
  if (!Gat) return;
  for (const c of ["frase", "atalho", "link"]) {
    const el = document.querySelector("#folha #gat-" + c);
    if (el) Gat.g[c] = el.value;
  }
}

function gatDesenharEditor(Gat) {
  const g = Gat.g, erroDe = c => Gat.erros.find(e => e.campo === c);
  const comErro = (c, atributos) => (erroDe(c) ? `${atributos} aria-invalid="true" aria-describedby="gat-erro-${c}"` : atributos);
  const msg = c => (erroDe(c) ? `<p class="gat-erro" id="gat-erro-${c}" role="alert">${esc(erroDe(c).texto)}</p>` : "");
  const testavel = gatEhHttp(g.link);
  const testar = testavel
    ? `<a id="gat-testar" class="bt" href="${esc(gatLinkDeTeste({ link: String(g.link).trim() }))}" target="_blank" rel="noopener">Testar</a>`
    : '<a id="gat-testar" class="bt" target="_blank" rel="noopener" aria-disabled="true">Testar</a>';
  const lado = Gat.indice === null ? "" : `<button type="button" class="bt perigo" data-acao="gat-apagar">${ICO.lixo}Apagar</button>`;
  return cabecalhoFolha(Gat.indice === null ? "Novo gatilho" : "Gatilho", "gatilhos") +
    campo("Frase", `<input type="text" id="gat-frase" value="${esc(g.frase)}" placeholder="Ex.: pesquisar produto" autocomplete="off"${comErro("frase", "")}>` + msg("frase")) +
    campo("Atalho (opcional)", `<input type="text" id="gat-atalho" value="${esc(g.atalho)}" maxlength="12" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="Ex.: pp"${comErro("atalho", "")}>` +
      '<p class="sub">Para digitar no PC: Shift esquerdo duas vezes, o atalho e a busca.</p>' + msg("atalho")) +
    campo("Link", `<input type="url" id="gat-link" inputmode="url" value="${esc(g.link)}" placeholder="https://exemplo.com/busca?q={busca}" autocomplete="off" spellcheck="false"${comErro("link", "")}>` +
      '<p class="sub">Ponha {busca} onde entra a pesquisa. Sem {busca}, a página abre como está.</p>' + msg("link")) +
    (Gat.fora ? `<div class="aviso" role="alert"><span>${esc(Gat.fora)}</span></div>` : "") +
    `<div class="aj-botoes">${testar}</div>` +
    `<div class="rodape entre"><span>${lado}</span><button type="button" class="bt forte" data-acao="gat-salvar">Salvar</button></div>`;
}

/* onde a linha deste editor esta na lista de agora: no mesmo indice se ainda tem a frase de quando abriu; senao, onde
   essa frase foi parar (outro aparelho mexeu na lista); -1 se sumiu. Gatilho novo: -1. */
function gatAcharLinha(lista, Gat) {
  if (Gat.indice === null) return -1;
  const o = Gat.original;
  if (lista[Gat.indice] && lista[Gat.indice].frase === o) return Gat.indice;
  return lista.findIndex(t => t.frase === o);
}

/* a lista com a linha editada no lugar (ou no fim, se e nova ou se a linha sumiu em outro aparelho) */
function gatListaComALinha(Gat) {
  const lista = gatLista(), linha = { frase: Gat.g.frase, atalho: Gat.g.atalho, link: Gat.g.link };
  const achada = gatAcharLinha(lista, Gat), k = achada >= 0 ? achada : lista.length;
  lista[k] = linha;
  return { lista, k };
}

/* Os erros que valem para esta gravacao: os da linha editada e os que ela CAUSA em outra linha (o gatValidar culpa a
   linha de baixo de um par repetido, entao editar a de cima faz o erro cair na outra). Erro que ja existia sem a linha
   editada (uma linha velha invalida) nao trava ninguem. Os causados viram mensagem no mesmo campo da linha editada;
   o que nao der para ligar a um campo vai para "fora" (a faixa). */
function gatErrosDaGravacao(lista, k) {
  const todos = gatValidar(lista);
  const sem = lista.slice(); sem[k] = { frase: "", atalho: "", link: "" };
  const antes = gatValidar(sem).filter(e => e.linha !== k).map(e => e.linha + "|" + e.campo + "|" + e.texto);
  const proprios = todos.filter(e => e.linha === k), erros = proprios.slice(), nomeados = new Set(proprios.map(e => e.campo));
  let fora = "";
  const meu = String(lista[k].atalho || "").trim().toLowerCase();
  for (const e of todos) {
    if (e.linha === k || antes.includes(e.linha + "|" + e.campo + "|" + e.texto)) continue;
    const campo = e.campo === "frase" ? "frase" : e.campo === "atalho" && meu && meu === lista[e.linha].atalho ? "atalho" : "";
    if (campo && !nomeados.has(campo)) { nomeados.add(campo); erros.push({ linha: k, campo, texto: campo === "frase" ? "Já existe outro gatilho com essa frase" : "Já existe outro gatilho com esse atalho" }); }
    else if (!campo && !fora) fora = `Isso conflita com o gatilho “${String(lista[e.linha].frase).trim()}”: ${e.texto}.`;
  }
  return { erros, fora };
}

/* "Testar" acompanha o link digitado: href com a busca "teste"; sem http(s), sem href e desligado */
function gatAtualizarTeste(texto) {
  const a = document.getElementById("gat-testar");
  if (!a) return;
  const link = String(texto || "").trim();
  if (gatEhHttp(link)) { a.setAttribute("href", gatLinkDeTeste({ link })); a.removeAttribute("aria-disabled"); }
  else { a.removeAttribute("href"); a.setAttribute("aria-disabled", "true"); }
}

const ACOES_GATILHOS = {
  "gat-lista"() { if (!toqueRepetido()) abrirGatilhos(); },
  "gat-novo"() { if (!toqueRepetido()) abrirEditorDeGatilho(null); },
  "gat-editar"(d) {
    const k = Number(d && d.id);
    if (toqueRepetido() || !Number.isInteger(k) || k < 0 || k >= gatLista().length) return;
    abrirEditorDeGatilho(k);
  },
  "gat-salvar"() {
    const Gat = gatEditor(); if (!Gat || toqueRepetido()) return;
    gatGuardarDigitado(Gat);
    const { lista, k } = gatListaComALinha(Gat), r = gatErrosDaGravacao(lista, k);
    Gat.erros = r.erros; Gat.fora = r.fora;
    if (Gat.erros.length || Gat.fora) return redesenharFolha("#" + (Gat.erros[0] ? "gat-" + Gat.erros[0].campo : "nenhum"));
    gatGravar(lista);
    botoesMudaram();
    fecharFolha();
    brinde("Gatilho salvo. " + GAT_AVISO_PC);
  },
  "gat-apagar"() {
    const Gat = gatEditor(); if (!Gat || Gat.indice === null || toqueRepetido()) return;
    confirmar("Apagar este gatilho?", "Apagar", () => {
      if (gatEditor() !== Gat) return;
      const lista = gatLista(), k = gatAcharLinha(lista, Gat);
      if (k < 0) { botoesMudaram(); fecharFolha(); return brinde("Esse gatilho já tinha sido apagado."); }
      lista.splice(k, 1);
      gatGravar(lista);
      botoesMudaram();
      fecharFolha();
      brinde("Gatilho apagado. " + GAT_AVISO_PC);
    });
  },
};

registrarAcoes(ACOES_GATILHOS);
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("input", ev => {
    const el = ev.target;
    if (el && el.id === "gat-link" && el.closest && el.closest("#folha")) gatAtualizarTeste(el.value);
  });
}

"use strict";
/* telas-processos.js: os processos, na aba Planos (a sub Processos): a lista por estado, a tela do processo e as folhas
   dela, o anexar e o gravador. As regras moram em processos.js; aqui so se desenha, se grava e se responde aos toques.
   Todo texto do usuario passa por esc().

   - Lista: Em andamento e Esperando resposta abertas; Resolvidos e Arquivados recolhidos. O cartao mostra o titulo, com
     quem, o ultimo acontecimento, a proxima acao e o prazo de resposta (ambar perto, vermelho vencido).
   - A tela do processo (T.processoAberto) abre dentro da aba Planos, no lugar da lista, como a do plano: cabecalho,
     Proxima acao (criar aqui manda para Proximas ou Aguardando), Protocolos (Copiar), Linha do tempo (o acontecimento
     novo, com anexos e gravacao) e, no fim, Resolver (celebra), Arquivar e Reabrir.
   - O que se escreve na tela (acontecimento, protocolo, acao) e os anexos ja enviados ficam num rascunho por processo
     (procRascunhos): a tela e refeita a cada dado que chega e nada do que ele escreveu se perde.
   - Chega-se ao processo pela triagem (procTriar), pela ficha (procVirar, o Virar processo) e pelo Novo processo: a
     mesma folha (procAbrirNovo), que, com um item, mostra tambem os processos abertos para juntar.
   - Gravar: MediaRecorder (audio/webm;codecs=opus, senao audio/mp4); sem microfone na pagina, um texto explica o
     Compartilhar do celular. Parar solta o microfone, sobe o audio (Cap.fotos, o balde das fotos, que e o Banco.fotos) e
     grava na hora um acontecimento com ele. Sair da tela do processo para a gravacao (procPararGravacao).
   - A gravacao e guardada NESTE APARELHO antes de subir (IndexedDB, procArmazem: banco "plano-de-voo", loja "gravacoes",
     com o dono) e so sai dali depois de subir E de entrar no processo: fechar o app, o Android matar a pagina ou a
     internet cair no meio nao a perdem. A que nao subiu aparece como "Gravacao nao enviada", com Tentar enviar de novo, e
     sobe sozinha (ao abrir o app, ao abrir o processo, na volta da internet, ao voltar ao app e a cada minuto, no maximo
     uma tentativa por minuto). So as do dono que esta na conta: sair da conta as esconde, nunca as apaga. Sem
     IndexedDB, fica a memoria da pagina (e o aviso diz que fechar o app a perde).
   - Toda gravacao parte do processo vivo (procMudar le de novo PV.processos e grava uma copia). Botao que grava tem a
     trava do toque duplo; o efeito (brinde, celebracao) vem depois da gravacao. */

const PROC_PILULAS = [["andamento", "Em andamento"], ["esperando", "Esperando resposta"]];
const PROC_TIPOS_DE_AUDIO = ["audio/webm;codecs=opus", "audio/mp4"];
const PROC_SEM_GRAVADOR = "Este aparelho não deixa gravar aqui. Grave no celular e use o Compartilhar para mandar o áudio para a Caixa de entrada.";
/* os campos da tela que vao para o rascunho enquanto ele digita */
const PROC_CAMPOS = new Map([["proc-ev-t", "texto"], ["proc-acao-t", "acao"], ["proc-pr-codigo", "codigo"], ["proc-pr-desc", "descricao"]]);
const procRascunhos = new Map();  // id do processo -> { texto, acao, esperar, codigo, descricao, anexos, enviando }
let procGravacao = null;          // a gravacao em andamento: { processoId, tipo, pedacos, inicio, stream, rec, relogio, fim }

registrarAjuda({
  procesperando: ["Esperando resposta", "Os processos em que você já fez a sua parte e espera a empresa, o órgão ou a pessoa responder. Criar uma ação de espera traz o processo para cá; na tela do processo, as pílulas também mudam."],
  procestado: ["Em andamento ou esperando", "Em andamento: a próxima jogada é sua. Esperando resposta: você já fez a sua parte e espera o outro lado. Toque numa pílula para mudar. Resolver e Arquivar ficam no fim da tela."],
  prazoresposta: ["Prazo de resposta", "O dia em que prometeram responder. Não toca: a etiqueta fica âmbar quando faltam 2 dias ou menos e vermelha quando o dia passa, para você saber a hora de cobrar."],
  comquem: ["Com quem", "A empresa, o órgão ou a pessoa do outro lado. A ação criada como espera vai para Aguardando com esse nome."],
  juntarprocesso: ["Juntar a um processo", "O texto do item vira um acontecimento do processo, com as fotos e os anexos, e o item sai da lista onde estava. Escolha um processo aberto ou crie um novo."],
  procreenviar: ["Gravação não enviada", "A gravação ainda não subiu (sem internet ou internet fraca) e fica guardada neste aparelho até ser enviada, mesmo se você fechar o app. Quando a internet voltar, ela sobe sozinha e vira um acontecimento do processo; Tentar enviar de novo manda agora."],
  procreenviarmem: ["Gravação não enviada", "A gravação não conseguiu subir (sem internet ou internet fraca) e ficou guardada aqui. Quando a internet voltar, ela sobe sozinha e vira um acontecimento do processo; Tentar enviar de novo manda agora. Este navegador não deixa guardar no aparelho: ela fica só enquanto o app estiver aberto, então não feche o app antes de ela subir."],
  procsemprocesso: ["Gravação sem processo", "O processo desta gravação foi apagado antes de ela subir. Ela continua guardada neste aparelho e não entra em nenhum processo sozinha. Mandar para a Caixa de entrada sobe o áudio e cria um item com ele, para você decidir onde guardar."],
});

/* ---------- pequenas pecas ---------- */
function procRascunho(id) {
  let R = procRascunhos.get(id);
  if (!R) { R = { texto: "", acao: "", esperar: false, codigo: "", descricao: "", anexos: [], enviando: 0 }; procRascunhos.set(id, R); }
  return R;
}
const procCampoDaTela = id => document.querySelector("#" + id);
/* O que esta nos campos da tela vai para o rascunho (o campo manda quando existe). */
function procLerRascunho(id) {
  const R = procRascunho(id);
  for (const [campoId, k] of PROC_CAMPOS) { const el = procCampoDaTela(campoId); if (el) R[k] = String(el.value || ""); }
  const ch = procCampoDaTela("proc-acao-esperar");
  if (ch) R.esperar = !!ch.checked;
  return R;
}
/* Limpa os campos: o redesenho devolveria ao campo com o foco o texto que ele tinha. */
function procLimpar(...ids) { for (const i of ids) { const el = procCampoDaTela(i); if (el) { el.value = ""; el.checked = false; } } }
/* Muda o processo a partir da versao viva. fn devolve false para desistir. */
function procMudar(id, fn) {
  const atual = PV.processos.get(id);
  if (!atual) { brinde("Este processo não existe mais."); desenhar(); return null; }
  const p = copia(atual);
  if (fn(p) === false) return null;
  Banco.processo(p);
  return p;
}
const procAtual = () => PV.processos.get(T.processoAberto) || null;
const procData = t => `${diaDoRegistro(t, agora())} ${horaCurta(t)}`;
const procDataHora = t => { const d = new Date(t); return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()} ${horaCurta(t)}`; };
function procRotaTexto(p) {
  const r = rotaPorId(p.rota), s = r && subDaRota(r.id, p.sub);
  return r ? r.nome + (s ? " › " + s.nome : "") : "";
}
/* O resumo de um acontecimento: a primeira linha do texto ou, sem texto, quantos anexos (SEM esc: quem mostra escapa). */
function procResumo(e) {
  const t = String(e.texto || "").split("\n").map(s => s.trim()).find(Boolean) || "", n = (e.anexos || []).length;
  return (t.length > 110 ? t.slice(0, 108) + "…" : t) || plural(n, "anexo", "anexos");
}
function procEtqPrazo(p, agoraMs = agora()) {
  if (!procAberto(p) || !p.prazoResposta) return "";
  const q = procPrazo(p, agoraMs), d = esc(dataCurta(p.prazoResposta));
  return q === "vencido" ? `<span class="etq vermelho">resposta venceu ${d}</span>` : `<span class="etq${q === "perto" ? " amb" : ""}">resposta até ${d}</span>`;
}
function procEtqEstado(p) {
  if (p.estado === "resolvido") return `<span class="etq ver">resolvido${p.resolvidoEm ? " " + esc(dataCurta(diaISO(new Date(p.resolvidoEm)))) : ""}</span>`;
  return p.estado === "arquivado" ? '<span class="etq">arquivado</span>' : "";
}

/* ---------- a lista ---------- */
function procCartao(p) {
  const aberto = procAberto(p), ult = procUltimoEvento(p), prox = aberto ? procProximaAcao(p) : null;
  const meta = procEtqEstado(p) + procEtqPrazo(p) + (aberto && !prox ? '<span class="etq amb">sem próxima ação</span>' : "");
  return `<button type="button" class="proc-cartao${aberto ? "" : " fechado"}" data-acao="proc-abrir" data-id="${esc(p.id)}">`
    + `<span class="pc-titulo">${ICO.processo}<span>${esc(p.titulo) || "(sem nome)"}</span></span>`
    + (p.com ? `<span class="pc-com">com ${esc(p.com)}</span>` : "") + (meta ? `<span class="meta">${meta}</span>` : "")
    + (ult ? `<span class="pc-linha"><span class="rotulo">Último acontecimento</span><span>${esc(diaDoRegistro(ult.t, agora()))} · ${esc(procResumo(ult))}</span></span>` : "")
    + (prox ? `<span class="pc-linha"><span class="rotulo">Próxima ação</span><span>${esc(prox.titulo)}</span></span>` : "") + "</button>";
}
/* A sub Processos da aba Planos (telas-planos.js chama). */
function telaProcessos() {
  const g = procPorEstado(), cartoes = l => `<div class="cartoes">${l.map(procCartao).join("")}</div>`;
  const novo = `<div class="pl-novo"><button type="button" class="bt forte" data-acao="proc-novo">${ICO.processo}Novo processo</button>${ajuda("processos")}</div>` + procLinhasSemProcesso();
  if (!PV.processos.size) return novo + vazio("Nenhum processo", "Uma reclamação, uma abertura de conta, uma guia do convênio: o que depende dos outros e você acompanha fica aqui, com os protocolos e as provas.");
  const conta = (nome, n) => `${nome} <span class="conta">${n}</span>`;
  return novo
    + (g.andamento.length || g.esperando.length ? "" : vazio("Nada em andamento", "Os processos abertos aparecem aqui."))
    + (g.andamento.length ? secao("Em andamento", "procestado", cartoes(g.andamento)) : "")
    + (g.esperando.length ? secao("Esperando resposta", "procesperando", cartoes(g.esperando)) : "")
    + (g.resolvido.length ? secaoRecolhivel("proc-resolvidos", conta("Resolvidos", g.resolvido.length), cartoes(g.resolvido), false, "resolver") : "")
    + (g.arquivado.length ? secaoRecolhivel("proc-arquivados", conta("Arquivados", g.arquivado.length), cartoes(g.arquivado), false, "resolver") : "");
}

/* ---------- abrir e fechar ---------- */
/* A tela do processo abre na aba Planos, no lugar da lista (telas-planos.js a desenha quando T.processoAberto existe). */
function abrirProcesso(id) {
  if (!PV.processos.has(id)) { brinde("Este processo não existe mais."); return desenhar(); }
  if (T.processoAberto !== id) procPararGravacao();  // a gravacao e do processo que estava na tela
  fecharTodasAsFolhas();
  T.planoAberto = null;
  T.ordenar = null;
  T.processoAberto = id;
  T.subs.planos = "processos";
  botoesMudaram();  // a tela inteira troca: o segundo toque cairia num botao do processo
  navegar("planos");
  procEnviarGuardadas({ calado: true, porTempo: true });  // as gravacoes que esperam a internet tentam de novo
}
function procFechar() {
  procPararGravacao();
  T.processoAberto = null;
  botoesMudaram();
  desenhar();
  if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);
}

/* ---------- a tela do processo ---------- */
function procBlocoAcoes(p) {
  const R = procRascunho(p.id), abertas = procAcoesAbertas(p), aberto = procAberto(p);
  const lista = abertas.length ? fichas(abertas) : `<p class="sub">Nenhuma ação aberta.${aberto ? " Qual é o próximo passo concreto?" : ""}</p>`;
  if (!aberto) return lista;
  return lista + `<form class="proc-form" data-form="proc-acao" autocomplete="off">
    ${campo("Nova ação", `<input type="text" id="proc-acao-t" name="t" value="${esc(R.acao)}" placeholder="Ligar, mandar e-mail, levar um documento…" enterkeyhint="done">`)}
    <label class="proc-check"><input type="checkbox" id="proc-acao-esperar"${R.esperar ? " checked" : ""}><span>Esperando resposta${p.com ? ` de ${esc(p.com)}` : ""} (vai para Aguardando)</span></label>
    <div><button class="bt" type="submit">Criar ação</button></div></form>`;
}
function procBlocoProtocolos(p) {
  const R = procRascunho(p.id), lista = (p.protocolos || []).filter(Boolean).slice().reverse();  // o mais novo em cima
  const linhas = lista.map(x => `<div class="proc-protocolo"><span class="pp-txt"><span class="mono pp-codigo">${esc(x.codigo)}</span>${x.descricao ? `<span>${esc(x.descricao)}</span>` : ""}${x.em ? `<small>${esc(procData(x.em))}</small>` : ""}</span>
    <span class="lado"><button type="button" class="bt" data-acao="proc-copiar" data-id="${esc(x.id)}" aria-label="Copiar o protocolo ${esc(x.codigo)}">${ICO.copiar}Copiar</button><button type="button" class="bt-icone" data-acao="proc-protocolo-tirar" data-id="${esc(x.id)}" aria-label="Apagar o protocolo ${esc(x.codigo)}">${ICO.lixo}</button></span></div>`).join("");
  return (linhas ? `<div class="proc-protocolos">${linhas}</div>` : '<p class="sub">Nenhum protocolo anotado.</p>')
    + `<form class="proc-form" data-form="proc-protocolo" autocomplete="off"><div class="proc-linha2">
      ${campo("Protocolo", `<input type="text" id="proc-pr-codigo" value="${esc(R.codigo)}" placeholder="Número ou código" autocomplete="off">`)}
      ${campo("Descrição (opcional)", `<input type="text" id="proc-pr-desc" value="${esc(R.descricao)}" placeholder="Ex.: chat do SAC">`)}</div>
      <div><button class="bt" type="submit">Guardar protocolo</button></div></form>`;
}
/* O gravador so aparece quando a pagina pode usar o microfone e guardar o arquivo. */
const procPodeGravar = () => typeof navigator !== "undefined" && !!navigator.mediaDevices && !!Cap.fotos;
const procTempo = (G, ate = agora()) => { const s = Math.max(0, Math.floor((ate - G.inicio) / 1000)); return `${dois(Math.floor(s / 60))}:${dois(s % 60)}`; };
/* "Parar" so na tela do processo em que a gravacao comecou */
function procBotaoGravar(p) {
  const G = procGravacao && procGravacao.rec && procGravacao.processoId === p.id ? procGravacao : null;
  return (G ? `<button type="button" class="bt gravando" data-acao="proc-gravar">${ICO.gravar}Parar <span class="mono" id="proc-grav-tempo">${procTempo(G)}</span></button>`
    : `<button type="button" class="bt" data-acao="proc-gravar">${ICO.gravar}Gravar</button>`) + ajuda("gravar");
}
/* As gravacoes deste processo que ainda nao subiram: cada uma com Tentar enviar de novo (enquanto sobe, o botao espera). */
function procLinhasGuardadas(processoId) {
  const chave = procArmazem ? "procreenviar" : "procreenviarmem";
  return procGuardadasDoDono().filter(g => g.processo === processoId).map(g => `<div class="aviso proc-guardada" role="status"><span class="pg-txt"><b>Gravação não enviada</b><small>${esc(g.nome)} · ${esc(g.duracao)}</small></span>
    <span class="av-botoes"><button type="button" class="bt" data-acao="proc-reenviar" data-g="${esc(g.id)}"${g.enviando ? " disabled" : ""}>${g.enviando ? "Enviando…" : "Tentar enviar de novo"}</button>${ajuda(chave)}</span></div>`).join("");
}
/* As gravacoes cujo processo foi apagado: nada as junta sozinho; Mandar para a Caixa de entrada e a escolha dele. */
function procLinhasSemProcesso() {
  const orfas = procGuardadasDoDono().filter(g => !PV.processos.has(g.processo));
  if (!orfas.length) return "";
  return secao("Gravações sem processo", "procsemprocesso", orfas.map(g => `<div class="aviso proc-guardada" role="status"><span class="pg-txt"><b>${esc(g.nome)}</b><small>${esc(g.duracao)} · o processo foi apagado</small></span>
    <span class="av-botoes"><button type="button" class="bt" data-acao="proc-guardada-entrada" data-g="${esc(g.id)}"${g.enviando ? " disabled" : ""}>${g.enviando ? "Enviando…" : "Mandar para a Caixa de entrada"}</button></span></div>`).join(""));
}
function procBlocoEventos(p) {
  const R = procRascunho(p.id), eventos = (p.eventos || []).filter(Boolean).slice().sort((a, b) => (Number(b.t) || 0) - (Number(a.t) || 0));
  const enviando = R.enviando ? `<p class="sub" role="status">Enviando ${plural(R.enviando, "arquivo", "arquivos")}…</p>` : "";
  const anexar = Cap.fotos ? `<button type="button" class="bt" data-acao="proc-anexar">${ICO.anexo}Anexar</button>${ajuda("anexos")}` : "";
  const gravar = procPodeGravar() ? procBotaoGravar(p) : `<p class="sub proc-sem-gravar">Gravar: use o Compartilhar do celular ${ajuda("gravar")}</p>`;
  const novo = procLinhasGuardadas(p.id) + `<form class="proc-form proc-novo-ev" data-form="proc-evento" autocomplete="off">
    ${campo("Novo acontecimento", `<textarea id="proc-ev-t" name="t" rows="3" placeholder="O que aconteceu? Ligação, resposta, visita…">${esc(R.texto)}</textarea>`)}
    ${blocoAnexos(R.anexos, "proc-tirar")}${enviando}
    <div class="proc-botoes">${anexar}${gravar}<button class="bt forte" type="submit">Anotar</button></div></form>`;
  const linhas = eventos.map(e => `<li><span class="quando">${esc(procData(e.t))}</span>${e.texto ? `<span class="proc-texto">${esc(e.texto).replace(/\n/g, "<br>")}</span>` : ""}${blocoAnexos(e.anexos)}</li>`).join("");
  return novo + (linhas ? `<ol class="diario proc-eventos">${linhas}</ol>` : '<p class="sub">Nada anotado ainda.</p>');
}
function procBotoesDoFim(p) {
  const b = (acao, classe, ico, texto) => `<button type="button" class="bt${classe}" data-acao="${acao}">${ico}${texto}</button>`;
  const arquivar = b("proc-arquivar", "", ICO.arquivo, "Arquivar");
  if (procAberto(p)) return b("proc-resolver", " forte", ICO.check, "Resolver") + arquivar + ajuda("resolver");
  return b("proc-reabrir", "", ICO.voltar, "Reabrir") + (p.estado === "resolvido" ? arquivar : "") + ajuda("resolver");
}
function procTela(p) {
  const rota = procRotaTexto(p), meta = procEtqEstado(p) + (rota ? `<span class="etq">${esc(rota)}</span>` : "") + procEtqPrazo(p);
  return [
    `<header class="pl-cab proc-cab"><div class="pl-cab-linha"><button type="button" class="bt leve" data-acao="proc-fechar">${ICO.voltar}Processos</button>
      <span class="av-botoes"><button type="button" class="bt" data-acao="proc-editar">${ICO.lapis}Editar</button></span></div>
      <div class="pl-titulo"><h2 class="pl-destino">${esc(p.titulo) || "(sem nome)"}</h2>${ajuda("processos")}</div>
      ${p.com ? `<p class="proc-com">com <b>${esc(p.com)}</b></p>` : ""}${meta ? `<span class="meta">${meta}</span>` : ""}
      ${procAberto(p) ? pilulas(PROC_PILULAS, p.estado === "esperando" ? "esperando" : "andamento", "proc-estado", "procestado") : ""}
      ${p.nota ? `<p class="sub proc-nota">${esc(p.nota)}</p>` : ""}</header>`,
    secao("Próxima ação", "proximaacao", procBlocoAcoes(p)),
    secao("Protocolos", "protocolo", procBlocoProtocolos(p)),
    secao("Linha do tempo", "acontecimento", procBlocoEventos(p)),
    `<div class="pl-fim">${procBotoesDoFim(p)}</div>`,
  ].join("\n");
}

/* ---------- a folha do processo novo (e de juntar um item) ---------- */
/* itemId: o item que vira acontecimento (triagem ou ficha); abrir: depois, abre a tela do processo. */
function procAbrirNovo({ itemId = null, abrir = false } = {}) {
  const it = itemId ? PV.itens.get(itemId) : null;
  if (itemId && !it) { brinde("Este item não está mais aqui."); return; }
  const PN = { itemId, abrir: abrir || !itemId, lista: it ? it.lista : "", titulo: it ? String(it.titulo || "").split("\n")[0].trim().slice(0, 120) : "",
    com: it ? String(it.quem || "") : "", prazo: "" };
  botoesMudaram();
  abrirFolha({ PN, guardar() { procLerNovo(PN); }, desenhar: () => procDesenharNovo(PN) });
}
function procTriar(itemId) { procAbrirNovo({ itemId }); }
function procVirar(itemId) { procAbrirNovo({ itemId, abrir: true }); }
function procLerNovo(PN) {
  if (temCampo("#proc-n-titulo")) { PN.titulo = valor("#proc-n-titulo"); PN.com = valor("#proc-n-com"); PN.prazo = valor("#proc-n-prazo"); }
  return PN;
}
function procDesenharNovo(PN) {
  const it = PN.itemId ? PV.itens.get(PN.itemId) : null;
  if (PN.itemId && !it) return cabecalhoFolha("Juntar a um processo", "juntarprocesso") + vazio("Não está mais aqui", "Este item foi apagado em outro aparelho.");
  const abertos = it ? [...procPorEstado().andamento, ...procPorEstado().esperando] : [];
  const n = it ? (it.fotos || []).filter(Boolean).length + (it.anexos || []).filter(a => a && a.caminho).length : 0;
  const escolhas = abertos.map(p => `<button type="button" class="escolha" data-acao="proc-juntar" data-id="${esc(p.id)}">${ICO.processo}<span><b>${esc(p.titulo) || "(sem nome)"}</b>`
    + `<small>${p.com ? "com " + esc(p.com) + " · " : ""}${p.estado === "esperando" ? "esperando resposta" : "em andamento"}</small></span></button>`).join("");
  return cabecalhoFolha(it ? "Juntar a um processo" : "Novo processo", it ? "juntarprocesso" : "processos")
    + (it ? `<p class="sub">“${esc(it.titulo)}” vira um acontecimento${n ? `, com ${plural(n, "anexo", "anexos")}` : ""}.</p>` : "")
    + (escolhas ? `<h3 class="rotulo">Juntar a um aberto</h3><div class="escolhas">${escolhas}</div><h3 class="rotulo">Ou um processo novo</h3>` : "")
    + campo("Nome do processo", `<input type="text" id="proc-n-titulo"${escolhas ? "" : " data-foco"} value="${esc(PN.titulo)}" placeholder="Ex.: reclamação da entrega atrasada">`)
    + campo("Com quem", `<input type="text" id="proc-n-com" value="${esc(PN.com)}" placeholder="Empresa, órgão ou pessoa" autocomplete="off">`, "comquem")
    + campo("Prazo de resposta (opcional)", `<input type="date" id="proc-n-prazo" value="${esc(PN.prazo)}">`, "prazoresposta")
    + rodape(`<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt forte" data-acao="proc-criar">${it ? "Criar e juntar" : "Criar processo"}</button>`);
}
/* O item da folha, se ainda esta onde estava quando ela abriu (uma copia, para mudar e gravar); senao avisa e fecha. */
function procItemDaFolha(PN) {
  const it = PV.itens.get(PN.itemId);
  if (it && it.lista === PN.lista && !(it.lista === "origem" && PV.processos.has(it.processo))) return copia(it);
  fecharFolha();
  brinde("Este item mudou em outro lugar. Nada foi juntado.");
  return null;
}
/* Depois de gravar: fecha a folha, abre o processo (da ficha e do Novo) ou segue na triagem, que celebra a caixa vazia. */
function procDepoisDeJuntar(PN, p) {
  const vazia = PN.lista === "entrada" && !abertos("entrada").length;
  fecharFolha();
  if (PN.abrir) abrirProcesso(p.id);
  if (vazia) celebrar(NIVEIS.entrada, { texto: "Caixa vazia, mente limpa", aviao: true });
  brinde(PN.itemId ? `Juntado ao processo “${p.titulo}”.` : "Processo criado.");
}

/* ---------- editar ---------- */
function procAbrirEdicao(p) {
  const valida = rotaPorId(p.rota) ? p.rota : "";
  const ao = { titulo: p.titulo || "", com: p.com || "", prazo: p.prazoResposta || "", nota: p.nota || "", rota: valida, sub: valida && subDaRota(valida, p.sub) ? p.sub : "" };
  const PX = { id: p.id, ao, campos: Object.assign({}, ao) };
  botoesMudaram();
  abrirFolha({
    PX,
    guardar() { procLerEdicao(PX); },
    desenhar: () => cabecalhoFolha("Editar processo", "processos")
      + campo("Nome do processo", `<input type="text" id="proc-e-titulo" value="${esc(PX.campos.titulo)}">`)
      + campo("Com quem", `<input type="text" id="proc-e-com" value="${esc(PX.campos.com)}" placeholder="Empresa, órgão ou pessoa" autocomplete="off">`, "comquem")
      + campo("Prazo de resposta (opcional)", `<input type="date" id="proc-e-prazo" value="${esc(PX.campos.prazo)}">`, "prazoresposta")
      + campo("Rota", procPilulasDeRota(PX.campos.rota, PX.campos.sub), "rota")
      + campo("Anotações", `<textarea id="proc-e-nota" rows="3" placeholder="Número do pedido, nome do atendente…">${esc(PX.campos.nota)}</textarea>`)
      + rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt forte" data-acao="proc-salvar">Salvar</button>'),
  });
}
function procLerEdicao(PX) {
  if (temCampo("#proc-e-titulo")) Object.assign(PX.campos, { titulo: valor("#proc-e-titulo"), com: valor("#proc-e-com"), prazo: valor("#proc-e-prazo"), nota: valor("#proc-e-nota") });
  return PX;
}
/* A rota e a subcategoria em pilulas, como na ficha da tarefa. */
function procPilulasDeRota(rota, sub) {
  const r = rotaPorId(rota), pil = (rid, sid, nome, on) => `<button type="button" class="pilula" data-acao="proc-ed-rota" data-rota="${esc(rid)}" data-sub="${esc(sid)}" aria-pressed="${on}">${esc(nome)}</button>`;
  const linha = `<div class="trilho" role="group" aria-label="Rota">${pil("", "", "Sem rota", !r)}${rotas().map(x => pil(x.id, "", x.nome, !!r && r.id === x.id)).join("")}</div>`;
  if (!r || !r.subs.length) return linha;
  return linha + `<div class="trilho" role="group" aria-label="Subcategoria">${pil(r.id, "", "Toda a rota", !sub)}${r.subs.map(s => pil(r.id, s.id, s.nome, sub === s.id)).join("")}</div>`;
}

/* ---------- anexar e gravar ---------- */
const procMostrar = id => { if (T.rota === "planos" && T.processoAberto === id) desenhar(); };
/* Sobe um arquivo para o balde das fotos, mostrando "Enviando" na tela do processo. Devolve o caminho, ou null.
   calado: quem chamou da o aviso da falha (a gravacao, que fica guardada para depois). */
async function procEnviar(id, arquivo, nome, { calado = false } = {}) {
  if (!Cap.fotos) { if (!calado) brinde("Entre na sua conta para anexar arquivos."); return null; }
  if (Number(arquivo.size) > LIMITE_DO_ANEXO) { if (!calado) brinde(`“${nome}” passa de 50 MB, o limite de cada arquivo.`); return null; }
  const R = procRascunho(id);
  R.enviando++;
  procMostrar(id);
  let caminho = null;
  try { caminho = (await Cap.fotos.upload(arquivo)).id; } catch (e) { /* avisa abaixo */ }
  R.enviando = Math.max(0, R.enviando - 1);
  procMostrar(id);
  if (!caminho && !calado) brinde(`Não consegui enviar “${nome}”. Confira a internet e tente de novo.`);
  return caminho;
}
/* O arquivo escolhido vai para o rascunho do acontecimento (ele escreve o texto e toca em Anotar). */
async function procSubir(id, arquivo, nome, tipo) {
  const caminho = await procEnviar(id, arquivo, nome);
  if (caminho) { procRascunho(id).anexos.push({ caminho, tipo, nome }); procMostrar(id); }
  return caminho;
}
const procAnexar = (id, arquivo) => (arquivo ? procSubir(id, arquivo, String(arquivo.name || "arquivo"), String(arquivo.type || "application/octet-stream")) : null);
function procTipoDeAudio() {
  if (typeof MediaRecorder === "undefined") return "";
  const aceita = t => { try { return typeof MediaRecorder.isTypeSupported !== "function" || MediaRecorder.isTypeSupported(t); } catch (e) { return false; } };
  return PROC_TIPOS_DE_AUDIO.find(aceita) || "";
}
/* Grava ou, se ja esta gravando, para. A gravacao pertence ao processo em que comecou e so existe enquanto a tela dele
   esta aberta: sair dela (procFechar, outro processo, outra aba, outro plano) para a gravacao (procPararGravacao). */
async function procGravarAudio() {
  if (procGravacao) return procPararGravacao();
  const id = T.processoAberto;
  if (!id || !PV.processos.has(id)) return;
  if (!Cap.fotos) return brinde("Entre na sua conta para gravar.");
  const tipo = procTipoDeAudio(), md = typeof navigator !== "undefined" && navigator.mediaDevices;
  if (!tipo || !md || typeof md.getUserMedia !== "function") return brinde(PROC_SEM_GRAVADOR);
  const G = { processoId: id, tipo, pedacos: [], inicio: agora(), fimEm: 0, stream: null, rec: null, relogio: 0, fim: false, cancelada: false };
  procGravacao = G;  // enquanto o aparelho pergunta pelo microfone, outro toque nao abre outra gravacao
  botoesMudaram();   // e o segundo toque do mesmo dedo nao a cancela
  try { G.stream = await md.getUserMedia({ audio: true }); } catch (e) {
    if (procGravacao === G) procGravacao = null;
    return G.cancelada ? undefined : brinde("Sem acesso ao microfone. Libere o microfone para esta página e tente de novo.");
  }
  if (G.cancelada) return procSoltarMicrofone(G);  // ele saiu da tela enquanto o aparelho perguntava
  try { G.rec = new MediaRecorder(G.stream, { mimeType: tipo }); } catch (e) {
    procSoltarMicrofone(G);
    procGravacao = null;
    return brinde(PROC_SEM_GRAVADOR);
  }
  G.rec.ondataavailable = ev => { if (ev && ev.data && ev.data.size) G.pedacos.push(ev.data); };
  G.rec.onstop = () => { procGravacaoParou(G); };
  G.inicio = agora();
  G.rec.start(1000);
  G.relogio = setTimeout(procMostrarTempo, 1000);
  botoesMudaram();
  procMostrar(id);
}
/* Para a gravacao em andamento (nada, se nao ha). A que ainda espera o microfone e cancelada. Tambem e chamada ao sair
   da tela do processo: nucleo.js (navegar) e telas-planos.js chamam se ela existir. */
function procPararGravacao() {
  const G = procGravacao;
  if (!G) return;
  if (!G.rec) { G.cancelada = true; procGravacao = null; return; }
  try { if (G.rec.state !== "inactive") return G.rec.stop(); } catch (e) { /* para abaixo */ }
  procGravacaoParou(G);
}
function procSoltarMicrofone(G) {
  try { for (const t of (G.stream && typeof G.stream.getTracks === "function" ? G.stream.getTracks() : [])) t.stop(); } catch (e) { /* ja solto */ }
}
/* o relogio do botao Parar, de segundo em segundo, so enquanto grava */
function procMostrarTempo() {
  const G = procGravacao;
  if (!G || !G.rec || G.fim) return;
  const el = document.getElementById("proc-grav-tempo");
  if (el) el.textContent = procTempo(G);
  G.relogio = setTimeout(procMostrarTempo, 1000);
}
/* Parou: solta o microfone, GUARDA o audio neste aparelho, sobe e o grava na hora como um acontecimento do processo (com
   a hora em que a gravacao comecou); so entao a copia do aparelho sai. Sem internet, fica guardada e sobe sozinha depois.
   Se o processo sumiu nesse meio tempo, ela nao entra em nada: fica guardada e aparece em Processos (procLinhasSemProcesso). */
async function procGravacaoParou(G) {
  if (G.fim) return;
  G.fim = true;
  G.fimEm = agora();
  clearTimeout(G.relogio);
  procSoltarMicrofone(G);
  if (procGravacao === G) procGravacao = null;
  botoesMudaram();
  const tipo = G.tipo.split(";")[0], audio = new Blob(G.pedacos, { type: tipo }), nome = "Gravação " + procDataHora(G.inicio);
  procMostrar(G.processoId);
  if (!audio.size) return brinde("A gravação saiu vazia. Tente de novo.");
  const g = { id: novoId(), processo: G.processoId, dono: procDono(), blob: audio, nome, tipo, criadoEm: agora(), inicio: G.inicio, duracao: procTempo(G, G.fimEm), caminho: "" };
  procGuardadas.set(g.id, g);
  const guardou = await procGuardarNoAparelho(g);  // primeiro no aparelho, depois a internet
  if (await procEnviarGuardada(g.id, { primeira: true, calado: true })) return;
  procMostrar(G.processoId);
  const onde = guardou ? "neste aparelho" : "aqui";
  if (!PV.processos.has(G.processoId)) return brinde(`O processo não existe mais. A gravação ficou guardada ${onde}, em Processos.`);
  if (Number(audio.size) > LIMITE_DO_ANEXO) return brinde(`“${nome}” passa de 50 MB, o limite de cada arquivo. A gravação ficou guardada ${onde}.`);
  brinde(guardou ? "A gravação ficou guardada neste aparelho. Envio sozinho quando a internet voltar."
    : "A gravação ficou guardada aqui. Vou tentar de novo quando a internet voltar.");
}

/* ---------- as gravacoes guardadas neste aparelho ---------- */
/* O armazem (IndexedDB): guardar(g), listar(), apagar(id), todos devolvem promessa. Os testes trocam por um de mentira.
   O Chromium e o WebView guardam o Blob do audio como ele e. Sem IndexedDB: null, e fica so a memoria da pagina. */
function procArmazemDoAparelho() {
  try { if (typeof indexedDB === "undefined" || !indexedDB || typeof indexedDB.open !== "function") return null; } catch (e) { return null; }
  let aberto = null;
  const abrir = () => aberto || (aberto = new Promise((ok, erro) => {
    const r = indexedDB.open("plano-de-voo", 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("gravacoes")) r.result.createObjectStore("gravacoes", { keyPath: "id" }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error || new Error("IndexedDB"));
    r.onblocked = () => erro(new Error("IndexedDB bloqueado"));
  }).catch(e => { aberto = null; throw e; }));
  const pedir = (modo, fazer) => abrir().then(db => new Promise((ok, erro) => {
    const tx = db.transaction("gravacoes", modo), pedido = fazer(tx.objectStore("gravacoes"));
    tx.oncomplete = () => ok(pedido.result);
    tx.onerror = tx.onabort = () => erro(tx.error || new Error("IndexedDB"));
  }));
  return {
    guardar: g => pedir("readwrite", loja => loja.put(g)).then(() => true),
    listar: () => pedir("readonly", loja => loja.getAll()).then(l => (Array.isArray(l) ? l : [])),
    apagar: id => pedir("readwrite", loja => loja.delete(id)).then(() => true),
  };
}
let procArmazem = procArmazemDoAparelho();
/* A copia em memoria (id -> gravacao, com enviando e tentouEm) e as subidas em andamento (id -> promessa). */
const procGuardadas = new Map(), procNoAr = new Map();
let procCarregouPara = null, procPediuPersistencia = false;
const procDono = () => (typeof Banco !== "undefined" && Banco && typeof Banco.quem === "function" ? Banco.quem() || "" : "");
/* As gravacoes guardadas do dono que esta na conta (as de outra conta ficam guardadas, sem aparecer e sem subir). */
const procGuardadasDoDono = () => { const dono = procDono(); return dono ? [...procGuardadas.values()].filter(g => g.dono === dono) : []; };
/* So os campos que vao para o aparelho (sem enviando, tentouEm). */
const procParaGuardar = g => ({ id: g.id, processo: g.processo, dono: g.dono, blob: g.blob, nome: g.nome, tipo: g.tipo, criadoEm: g.criadoEm,
  inicio: g.inicio, duracao: g.duracao, caminho: g.caminho || "" });
/* Pede ao navegador para nao apagar os dados do app quando faltar espaco (o Edge do PC apaga os de sites pouco usados). */
function procPedirPersistencia() {
  if (procPediuPersistencia) return;
  procPediuPersistencia = true;
  try { if (typeof navigator !== "undefined" && navigator.storage && navigator.storage.persist) Promise.resolve(navigator.storage.persist()).catch(() => {}); } catch (e) { /* sem pedido */ }
}
/* Guarda (ou regrava) a copia do aparelho. Se o IndexedDB falhar, a pagina segue so com a memoria. */
async function procGuardarNoAparelho(g) {
  if (!procArmazem) return false;
  procPedirPersistencia();
  try { await procArmazem.guardar(procParaGuardar(g)); return true; } catch (e) { procArmazem = null; return false; }
}
async function procApagarDoAparelho(id) {
  procGuardadas.delete(id);
  if (procArmazem) try { await procArmazem.apagar(id); } catch (e) { /* fica no aparelho; o caminho guardado evita juntar duas vezes */ }
}
/* Ao abrir o app (dados prontos, conta aberta): le o que ficou guardado e tenta mandar as deste dono. Uma vez por conta;
   sair da conta zera, entrar de novo le outra vez. */
async function procConferirGuardadas() {
  const dono = procDono();
  if (!dono || !PV.pronto || PV.precisaEntrar) { if (!dono || PV.precisaEntrar) procCarregouPara = null; return; }
  if (procCarregouPara === dono) return;
  procCarregouPara = dono;
  if (procArmazem) {
    procPedirPersistencia();
    let lista = [];
    try { lista = await procArmazem.listar(); } catch (e) { procArmazem = null; }
    for (const g of lista) if (g && g.id && !procGuardadas.has(g.id)) procGuardadas.set(g.id, Object.assign({}, g, { enviando: false, tentouEm: 0 }));
    if (lista.length) desenhar();
  }
  await procEnviarGuardadas({ calado: true });  // uma vez por entrada na conta: tenta ja, sem esperar o minuto
}
/* Sobe (se ainda nao subiu) e junta ao processo uma gravacao guardada; a copia do aparelho so sai depois das duas coisas.
   Uma subida por gravacao: o botao, a internet que volta e o relogio esperam a mesma promessa (nunca juntam duas vezes). */
function procEnviarGuardada(id, opcoes = {}) {
  if (!procNoAr.has(id)) procNoAr.set(id, procEnviarGuardadaAgora(id, opcoes).finally(() => procNoAr.delete(id)));
  return procNoAr.get(id);
}
async function procEnviarGuardadaAgora(id, { calado = false, primeira = false } = {}) {
  const g = procGuardadas.get(id);
  if (!g || !g.dono || g.dono !== procDono() || PV.precisaEntrar) return false;
  if (!PV.processos.has(g.processo)) {  // apagado: nao entra em nenhum processo sozinha
    if (!calado) brinde("O processo desta gravação foi apagado. Ela continua guardada neste aparelho, em Processos.");
    return false;
  }
  g.tentouEm = agora();
  if (!g.caminho) {
    g.enviando = true;
    procMostrar(g.processo);
    const caminho = await procEnviar(g.processo, g.blob, g.nome, { calado: true });
    g.enviando = false;
    if (caminho) { g.caminho = caminho; await procGuardarNoAparelho(g); }  // a copia sabe que ja subiu: nao sobe de novo
  }
  if (!g.caminho) {
    procMostrar(g.processo);
    if (!calado) brinde(Number(g.blob && g.blob.size) > LIMITE_DO_ANEXO ? `“${g.nome}” passa de 50 MB, o limite de cada arquivo.`
      : procArmazem ? "Ainda sem internet. A gravação continua guardada neste aparelho." : "Ainda sem internet. A gravação continua guardada aqui.");
    return false;
  }
  const p = procJuntarGravacao(g);
  if (!p) { procMostrar(g.processo); return false; }  // o processo sumiu enquanto subia: continua guardada
  await procApagarDoAparelho(g.id);
  desenhar();
  brinde(primeira ? `Gravação guardada em “${p.titulo || "Processo"}”.` : `Gravação enviada para “${p.titulo || "Processo"}”.`);
  return true;
}
/* O audio que subiu vira um acontecimento do processo, com a hora em que a gravacao comecou. Se ele ja esta la (o app
   fechou depois de juntar e antes de apagar a copia), nao junta de novo. Devolve o processo, ou null se ele sumiu. */
function procJuntarGravacao(g) {
  const atual = PV.processos.get(g.processo);
  if (!atual) return null;
  if ((atual.eventos || []).some(e => e && (e.anexos || []).some(a => a && a.caminho === g.caminho))) return atual;
  const anexo = { caminho: g.caminho, tipo: g.tipo, nome: g.nome };
  return procMudar(g.processo, x => (procAdicionarEvento(x, { texto: "Gravação de " + g.duracao, anexos: [anexo], t: g.inicio }) ? undefined : false));
}
/* Tenta mandar as gravacoes guardadas deste dono, uma por vez. porTempo (abrir o processo, o relogio, voltar ao app): no
   maximo uma tentativa por gravacao a cada minuto. O botao, a volta da internet e a entrada na conta tentam sempre. */
async function procEnviarGuardadas({ calado = true, porTempo = false } = {}) {
  if (PV.precisaEntrar || !PV.pronto || !Cap.fotos) return;
  for (const g of procGuardadasDoDono()) {
    if (!PV.processos.has(g.processo) || (porTempo && g.tentouEm && agora() - g.tentouEm < 60000)) continue;
    await procEnviarGuardada(g.id, { calado });
  }
}
/* A gravacao sem processo, a pedido dele: sobe (se ainda nao subiu) e vira um item da Caixa de entrada. */
function procMandarParaEntrada(id) {
  if (!procNoAr.has(id)) procNoAr.set(id, procMandarParaEntradaAgora(id).finally(() => procNoAr.delete(id)));
  return procNoAr.get(id);
}
async function procMandarParaEntradaAgora(id) {
  const g = procGuardadas.get(id);
  if (!g || !g.dono || g.dono !== procDono()) return false;
  if (PV.processos.has(g.processo)) return procEnviarGuardadaAgora(id);  // o processo voltou: vai para ele
  if (!g.caminho) {
    g.enviando = true;
    desenhar();
    const caminho = await procEnviar(g.processo, g.blob, g.nome, { calado: true });
    g.enviando = false;
    if (caminho) { g.caminho = caminho; await procGuardarNoAparelho(g); }
  }
  if (!g.caminho) { desenhar(); brinde("Ainda sem internet. A gravação continua guardada neste aparelho."); return false; }
  Banco.item(novoItem({ titulo: g.nome, lista: "entrada", anexos: [{ caminho: g.caminho, tipo: g.tipo, nome: g.nome }] }));
  await procApagarDoAparelho(g.id);
  desenhar();
  brinde("A gravação foi para a Caixa de entrada.");
  return true;
}

/* ---------- os toques ---------- */
/* Resolver e arquivar com o retorno: a tela do processo e a revisao semanal (revisao.js) usam os mesmos. Devolvem true se
   gravaram. Resolver grava primeiro; so depois a celebracao (nivel 4) e um brinde so. Arquivar tem Desfazer. */
function procResolverComRetorno(id) {
  const p = PV.processos.get(id);
  if (!p || !procAberto(p)) return false;
  botoesMudaram();
  if (!procMudar(id, x => (procAberto(x) ? void procResolver(x, agora()) : false))) { desenhar(); return false; }
  desenhar();
  celebrar(NIVEIS.processo, { texto: "RESOLVIDO", carimbo: true });
  const n = procAcoesAbertas(p).length;
  brinde(n ? `Processo resolvido. ${plural(n, "ação ligada continua aberta", "ações ligadas continuam abertas")}.` : "Processo resolvido. Fica guardado em Resolvidos.");
  return true;
}
function procArquivarComRetorno(id) {
  const p = PV.processos.get(id);
  if (!p || p.estado === "arquivado") return false;
  const antes = p.estado;
  botoesMudaram();
  if (!procMudar(id, x => (x.estado === "arquivado" ? false : void procArquivar(x)))) { desenhar(); return false; }
  desenhar();
  brinde("Processo arquivado.", () => procMudar(id, x => (x.estado === "arquivado" ? void (x.estado = antes) : false)));
  return true;
}

const PROC_ACOES = {
  "proc-abrir"(d) { if (d.id && !toqueRepetido()) abrirProcesso(d.id); },
  "proc-fechar"() { procFechar(); },
  "proc-novo"() { if (!toqueRepetido()) procAbrirNovo(); },
  "proc-criar"() {
    const PN = folhaAtual && folhaAtual.PN;
    if (!PN || toqueRepetido()) return;
    procLerNovo(PN);
    const titulo = PN.titulo.trim();
    if (!titulo) return brinde("Dê um nome ao processo.");
    const x = PN.itemId ? procItemDaFolha(PN) : null;
    if (PN.itemId && !x) return;
    const rota = x && rotaPorId(x.rota) ? x.rota : null;
    const p = procNovo({ titulo, com: PN.com.trim(), prazoResposta: PN.prazo || null, rota, sub: rota && subDaRota(rota, x.sub) ? x.sub : null });
    if (x) procDoItem(x, p);
    Banco.processo(p);
    if (x) Banco.item(x);
    procDepoisDeJuntar(PN, p);
  },
  "proc-juntar"(d) {
    const PN = folhaAtual && folhaAtual.PN;
    if (!PN || !PN.itemId || toqueRepetido()) return;
    const destino = PV.processos.get(d.id);
    if (!procAberto(destino)) { brinde("Este processo não está mais aberto."); botoesMudaram(); return redesenharFolha("#nenhum"); }
    const x = procItemDaFolha(PN);
    if (!x) return;
    const p = procMudar(d.id, y => { procDoItem(x, y); });
    if (!p) return;
    Banco.item(x);
    procDepoisDeJuntar(PN, p);
  },
  "proc-editar"() { const p = procAtual(); if (p && !toqueRepetido()) procAbrirEdicao(p); },
  "proc-ed-rota"(d) {
    const PX = folhaAtual && folhaAtual.PX;
    if (!PX) return;
    const c = procLerEdicao(PX).campos;
    c.rota = rotaPorId(d.rota) ? d.rota : "";
    c.sub = c.rota && d.sub && subDaRota(c.rota, d.sub) ? d.sub : "";
    botoesMudaram();
    redesenharFolha("#nenhum");
  },
  /* grava so o que ele mudou na folha, no processo vivo; nome apagado fica o de antes */
  "proc-salvar"() {
    const PX = folhaAtual && folhaAtual.PX;
    if (!PX || toqueRepetido()) return;
    const c = procLerEdicao(PX).campos, ao = PX.ao, mudou = {};
    if (c.titulo.trim() && c.titulo.trim() !== ao.titulo) mudou.titulo = c.titulo.trim();
    if (c.com.trim() !== ao.com) mudou.com = c.com.trim();
    if (c.prazo !== ao.prazo) mudou.prazoResposta = c.prazo || null;
    if (c.nota.trim() !== ao.nota.trim()) mudou.nota = c.nota.trim();
    if (c.rota !== ao.rota || c.sub !== ao.sub) Object.assign(mudou, { rota: c.rota || null, sub: c.sub || null });
    fecharFolha();
    if (Object.keys(mudou).length && procMudar(PX.id, x => { Object.assign(x, mudou); })) desenhar();
  },
  "proc-estado"(d) {
    const p = procAtual();
    if (!p || !procAberto(p) || p.estado === d.v || !PROC_PILULAS.some(([v]) => v === d.v) || toqueRepetido()) return;
    botoesMudaram();
    if (procMudar(p.id, x => (procAberto(x) ? void (x.estado = d.v) : false))) desenhar();
  },
  "proc-copiar"(d) {
    const p = procAtual(), x = p && (p.protocolos || []).find(y => y && y.id === d.id);
    if (x) iaCopiar(x.codigo);
  },
  "proc-protocolo-tirar"(d) {
    const p = procAtual(), k = p ? (p.protocolos || []).findIndex(x => x && x.id === d.id) : -1;
    if (k < 0 || toqueRepetido()) return;
    const pr = p.protocolos[k];
    procLerRascunho(p.id);
    botoesMudaram();
    if (!procMudar(p.id, x => { x.protocolos = (x.protocolos || []).filter(y => y && y.id !== d.id); })) return;
    desenhar();
    brinde("Protocolo apagado.", () => procMudar(p.id, x => {
      const l = (x.protocolos || []).slice();
      if (l.some(y => y && y.id === pr.id)) return false;
      l.splice(Math.min(k, l.length), 0, pr);
      x.protocolos = l;
    }));
  },
  "proc-anexar"() {
    const id = T.processoAberto;
    if (!id) return;
    if (!Cap.fotos) return brinde("Entre na sua conta para anexar arquivos.");
    procLerRascunho(id);
    escolherArquivos(a => procAnexar(id, a));
  },
  "proc-tirar"(d) {
    const id = T.processoAberto;
    if (!id || toqueRepetido()) return;  // o segundo toque tiraria o anexo que andou para o lugar
    const R = procLerRascunho(id), k = Number(d.k);
    if (!(k >= 0 && k < R.anexos.length)) return;
    R.anexos.splice(k, 1);
    botoesMudaram();
    desenhar();
  },
  "proc-reenviar"(d) {
    if (!d.g || toqueRepetido()) return;
    if (T.processoAberto) procLerRascunho(T.processoAberto);
    botoesMudaram();  // o botao vira "Enviando…": o segundo toque nao manda de novo
    procEnviarGuardada(d.g);
  },
  "proc-guardada-entrada"(d) {
    if (!d.g || toqueRepetido()) return;
    botoesMudaram();
    procMandarParaEntrada(d.g);
  },
  "proc-gravar"() {
    if (toqueRepetido()) return;
    if (T.processoAberto) procLerRascunho(T.processoAberto);
    procGravarAudio();
  },
  "proc-resolver"() {
    const p = procAtual();
    if (!p || !procAberto(p) || toqueRepetido()) return;
    procLerRascunho(p.id);
    procResolverComRetorno(p.id);
  },
  "proc-arquivar"() {
    const p = procAtual();
    if (!p || p.estado === "arquivado" || toqueRepetido()) return;
    procLerRascunho(p.id);
    procArquivarComRetorno(p.id);
  },
  "proc-reabrir"() {
    const p = procAtual();
    if (!p || procAberto(p) || toqueRepetido()) return;
    procLerRascunho(p.id);
    botoesMudaram();
    if (!procMudar(p.id, x => (procAberto(x) ? false : void procReabrir(x)))) return desenhar();
    desenhar();
    brinde("Processo reaberto.");
  },
};

/* Os formularios da tela: leem os campos (e o rascunho), gravam no processo vivo e limpam o que foi gravado. Um
   segundo envio acha o campo vazio e nao grava de novo. */
const PROC_FORMS = {
  "proc-evento"() {
    const id = T.processoAberto;
    if (!id) return;
    const R = procLerRascunho(id);
    if (R.enviando) return void brinde("Espere o arquivo terminar de subir.");
    if (!R.texto.trim() && !R.anexos.length) { if (!toqueRepetido()) brinde("Escreva o que aconteceu ou anexe uma prova."); return; }
    if (!procMudar(id, x => (procAdicionarEvento(x, { texto: R.texto, anexos: R.anexos }) ? undefined : false))) return;
    R.texto = "";
    R.anexos = [];
    procLimpar("proc-ev-t");
    botoesMudaram();
  },
  "proc-protocolo"() {
    const id = T.processoAberto;
    if (!id) return;
    const R = procLerRascunho(id);
    if (!R.codigo.trim()) { if (!toqueRepetido()) brinde("Escreva o número do protocolo."); return; }
    if (!procMudar(id, x => (procAdicionarProtocolo(x, { codigo: R.codigo, descricao: R.descricao }) ? undefined : false))) return;
    R.codigo = "";
    R.descricao = "";
    procLimpar("proc-pr-codigo", "proc-pr-desc");
    botoesMudaram();
  },
  /* a acao nova vai para Proximas ou Aguardando; o processo so e gravado se passou a esperar */
  "proc-acao"() {
    const id = T.processoAberto;
    if (!id) return;
    const R = procLerRascunho(id), titulo = R.acao.trim(), atual = PV.processos.get(id);
    if (!titulo) { if (!toqueRepetido()) brinde("Escreva a ação."); return; }
    if (!atual) return void brinde("Este processo não existe mais.");
    const p = copia(atual), it = procNovaAcao(p, { titulo, esperar: R.esperar });
    Banco.item(it);
    if (p.estado !== atual.estado) Banco.processo(p);
    R.acao = "";
    R.esperar = false;
    procLimpar("proc-acao-t", "proc-acao-esperar");
    botoesMudaram();
    brinde(it.lista === "aguardando" ? `Ação em Aguardando${p.com ? ", de " + p.com : ""}.` : "Ação em Próximas ações.");
  },
};

registrarAcoes(PROC_ACOES);
registrarForms(PROC_FORMS);

/* O que ele digita na tela vai para o rascunho do processo aberto: os dados que chegam refazem a tela sem perder nada. */
function procDigitou(ev) {
  const el = ev && ev.target, id = T.processoAberto;
  if (!el || !id || !el.id) return;
  if (el.id === "proc-acao-esperar") procRascunho(id).esperar = !!el.checked;
  else if (PROC_CAMPOS.has(el.id)) procRascunho(id)[PROC_CAMPOS.get(el.id)] = String(el.value || "");
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("input", procDigitou);
  document.addEventListener("change", procDigitou);
}
/* As gravacoes guardadas tentam de novo: na volta da internet (sempre) e ao voltar ao app (no maximo uma vez por minuto).
   A partida e o relogio de um minuto do acoes.js chamam procConferirGuardadas e procEnviarGuardadas. */
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("online", () => { procEnviarGuardadas({ calado: true }); });
if (typeof document !== "undefined" && document.addEventListener)
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") procEnviarGuardadas({ calado: true, porTempo: true }); });

"use strict";
/* telas-memoria.js: a aba Memoria, com Anotacoes · Concluidos · Lixo · Registro (a escolha mora em T.subs.memoria), e a
   busca local da aba (T.busca). O Registro (telaRegistro, carregarRegistro, Como era) mora em telas-registro.js.
   Todo texto do usuario passa por esc().

   - Anotacoes: a arvore de pastas (rota › subcategoria, arvoreDeAnotacoes do anotacoes.js) em dobras. Quem diz o que
     esta recolhido e T.anotFechado (o summary e um toque; o details nao abre nem fecha sozinho), e a busca abre tudo.
     + Anotacao abre o despejo. Abrir uma anotacao por aqui marca "vista as HH:MM" so na tela (memVistas: nada e
     gravado). Virar tarefa fica no ⋯ da ficha (ficha-virar-tarefa chama ACOES_ANOTACOES["anot-virar-tarefa"]).
   - Concluidos: por dia, o mais novo primeiro, com a soma das milhas do dia. Lixo: o mais novo primeiro e Esvaziar lixo
     (confirma, apaga de vez, um brinde so depois). Os dois com Restaurar: o restaurar do ficha.js (volta para Proximas).
   - Concluidos e lixo vem de PV.itens (os passos concluidos de um plano; no modo local, tudo), que vale mais, e do
     arquivo (PV.arquivo), que nao fica na memoria: ele e pedido ao entrar na parte (a pilula, ou a aba com ela
     escolhida: memAoEntrar), pelo Buscar mais antigos e ao abrir uma linha do Registro, nunca ao desenhar. Na falha, o
     erro do banco nao fica no topo de todas as abas. O Registro le do mesmo jeito (memAoEntrar).
   - As linhas nao deslizam e nao tem a caixa de concluir: ali ela concluiria uma anotacao (a ficha nem oferece) ou
     "reabriria" um concluido sem tira-lo de Concluidos. No lugar dela, um icone parado.
   - A busca refaz so a lista (#mem-corpo), nao a pagina: o campo nao e trocado enquanto ele digita (o teclado do celular
     nao perde a palavra que esta compondo).
   Os nomes do 3.0 ficam (telaAnotacoes, ACOES_ANOTACOES e os anot-*); o resto leva mem. */

const MEM_SUBS = [["anotacoes", "Anotações"], ["concluidos", "Concluídos"], ["progresso", "Progresso"], ["lixo", "Lixo"], ["registro", "Registro"]];
const MEM_DICA = { anotacoes: "Procurar nas anotações…", concluidos: "Procurar nos concluídos…", lixo: "Procurar no lixo…", registro: "Procurar no registro…" };
/* o arquivo (concluidos e lixo): "nao" (ainda nao chegou, ou falhou), "pedindo" ou "ok"; memPedido: o pedido no ar */
let memArquivo = "nao", memPedido = null;
/* id da anotacao -> quando ele a abriu por aqui. So na tela: nunca vai para o banco */
const memVistas = new Map();

registrarAjuda({
  membusca: ["Procurar", "Filtra a parte aberta da Memória enquanto você digita: as anotações, os concluídos e o lixo pelo título e pelos detalhes; o registro pelo título. Acento e maiúscula não fazem diferença. Para procurar em todo o app, use a lupa lá em cima."],
  lixo: ["Lixo", "O que você jogou fora, o mais recente primeiro. Restaurar devolve o item para Próximas ações. Esvaziar lixo apaga de vez tudo o que está aqui: não dá para desfazer, mas o Registro guarda como cada item era. Sem internet, aparece só o que está neste aparelho."],
});

/* ---------- pequenas pecas ---------- */
const memSubAtual = () => (MEM_SUBS.some(([v]) => v === T.subs.memoria) ? T.subs.memoria : "anotacoes");
const memTermo = () => semAcento(T.busca);
const memCasa = (i, termo) => !termo || semAcento(`${i.titulo || ""} ${i.nota || ""}`).includes(termo);
/* Os itens de uma lista que nao fica toda na memoria (feito ou lixo): os de PV.itens, que valem mais (a copia do
   arquivo pode ser velha: o restaurado continua la ate a proxima busca), e os do arquivo, sem repetir. */
function memDaLista(lista) {
  const vistos = new Set(), out = [];
  for (const i of PV.itens.values()) { vistos.add(i.id); if (i.lista === lista) out.push(i); }
  for (const i of PV.arquivo) if (i && i.lista === lista && !vistos.has(i.id)) { vistos.add(i.id); out.push(i); }
  return out;
}
/* Uma linha: a ficha do item sem a caixa de concluir. caixa: o icone parado no lugar dela (ou nada, com a classe
   mem-anot); lado: o que vai a direita; acao: o toque no corpo; extra: etiquetas a mais. */
function memFicha(i, { caixa = "", lado = "", acao = "editar", extra = "", classe = "" } = {}) {
  const id = esc(i.id), meta = etiquetas(i) + extra;
  return `<div class="ficha${classe}" data-id="${id}">${caixa}<button type="button" class="corpo" data-acao="${acao}" data-id="${id}">` +
    `<span class="titulo">${esc(i.titulo) || '<span class="apagado">(sem título)</span>'}</span>${meta ? `<span class="meta">${meta}</span>` : ""}</button>${lado}</div>`;
}
const memRestaurar = i => `<button type="button" class="bt leve mem-restaurar" data-acao="restaurar" data-id="${esc(i.id)}">${ICO.voltar}Restaurar</button>`;
const memMarca = (icone, classe) => `<span class="caixa mem-marca${classe || ""}" aria-hidden="true">${icone}</span>`;
/* "Hoje", "Ontem", "09/12" ou "09/12/25" */
const memRotuloDoDia = iso => { const t = dataCurta(iso); return t.charAt(0).toUpperCase() + t.slice(1); };
/* "vista às 14:32" no mesmo dia; depois, "vista ontem" ou "vista 09/12" */
function memVista(ms) {
  const dia = diaISO(new Date(ms));
  return "vista " + (dia === diaISO() ? "às " + horaCurta(ms) : dataCurta(dia));
}

/* ---------- o arquivo (concluidos e lixo) ---------- */
/* Pede o arquivo ao banco, sem esperar: a aba se refaz quando ele chega (ou falha). Com um pedido no ar, devolve o
   mesmo. Chegou = o banco trocou PV.arquivo; na falha, o banco poe o motivo em PV.erro, que apareceria no topo de toda
   aba: aqui a falha so vira a dica da parte, e o proximo pedido tenta de novo. Resolve com true quando chegou. */
function memPedirArquivo() {
  if (memPedido) return memPedido;
  if (!Banco.buscarArquivo) return Promise.resolve(false);
  memArquivo = "pedindo";
  const antes = PV.arquivo, erroAntes = PV.erro;
  const fim = () => {
    const chegou = PV.arquivo !== antes;
    if (!chegou && PV.erro !== erroAntes) PV.erro = erroAntes;
    memArquivo = chegou ? "ok" : "nao";
    memPedido = null;
    if (T.rota === "memoria") desenhar();
    return chegou;
  };
  let pedido;
  try { pedido = Promise.resolve(Banco.buscarArquivo()); } catch (e) { pedido = Promise.reject(e); }
  memPedido = pedido.then(fim, fim);
  return memPedido;
}
/* enquanto o arquivo nao chegou: so o que esta no aparelho, e o botao que pede de novo */
function memParcial() {
  if (memArquivo === "ok") return "";
  if (memArquivo === "pedindo") return '<p class="sub mem-parcial" role="status">Buscando os mais antigos…</p>';
  return '<div class="mem-parcial"><p class="sub">Mostrando só o que está neste aparelho.</p><button type="button" class="bt" data-acao="mem-arquivo">Buscar mais antigos</button></div>';
}

/* ---------- Anotacoes ---------- */
/* Uma pasta: o summary e o toque que recolhe (anot-recolher); recolhida, o corpo nem e desenhado. O id do summary
   devolve o foco a ele quando a tela e refeita (teclado). */
function memPasta(k, titulo, n, corpo, aberta) {
  return `<details class="dobra mem-pasta"${aberta ? " open" : ""}><summary id="anot-${esc(k.replace(/[^\w-]/g, "_"))}" data-acao="anot-recolher" data-k="${esc(k)}">` +
    `<span class="dobra-titulo">${titulo}<span class="conta">${plural(n, "anotação", "anotações")}</span></span></summary>${aberta ? `<div class="dobra-corpo">${corpo}</div>` : ""}</details>`;
}
/* A anotacao: o titulo e as etiquetas (com "vista …" quando ele a abriu por aqui) e, a direita, o dia em que nasceu. */
function memLinhaDaAnotacao(i) {
  const vista = memVistas.get(i.id), criado = Number(i.criado);
  const data = Number.isFinite(criado) && criado > 0 ? dataCurta(diaISO(new Date(criado))) : "";
  return memFicha(i, { acao: "anot-abrir", classe: " mem-anot", extra: vista ? `<span class="etq">${esc(memVista(vista))}</span>` : "",
    lado: data ? `<span class="mem-data mono">${esc(data)}</span>` : "" });
}
/* A arvore de pastas. `abrirTudo` (busca ativa) ignora o que estava recolhido e, sem nada, diz que a busca nao achou.
   Uma pasta que so tem "Sem subcategoria" mostra as linhas direto, sem a pasta de dentro. */
function telaAnotacoes(lista, abrirTudo) {
  const arv = arvoreDeAnotacoes(lista);
  if (!arv.length) return abrirTudo ? vazio("Nada aqui", "Nenhuma anotação com esse texto.") : vazio("Nenhuma anotação", "Use + Anotação para tirar algo da cabeça sem virar tarefa.");
  const aberta = k => abrirTudo || !T.anotFechado.has(k);
  const linhas = itens => `<div class="fichas">${itens.map(memLinhaDaAnotacao).join("")}</div>`;
  return `<div class="mem-pastas">${arv.map(f => {
    const rk = "r:" + (f.rota ? f.rota.id : "sem"), direto = f.grupos.length === 1 && !f.grupos[0].sub;
    const corpo = direto ? linhas(f.grupos[0].itens) : f.grupos.map(g => {
      const sk = rk + ":s:" + (g.sub ? g.sub.id : "nsub");
      return memPasta(sk, g.sub ? esc(g.sub.nome) : "Sem subcategoria", g.itens.length, linhas(g.itens), aberta(sk));
    }).join("");
    return memPasta(rk, f.rota ? esc(f.rota.nome) : "Sem pasta", f.n, corpo, aberta(rk));
  }).join("")}</div>`;
}
function memAnotacoes() {
  const termo = memTermo(), lista = itensDe("referencia").filter(i => memCasa(i, termo));
  return `<div class="mem-cab"><button type="button" class="bt forte" data-acao="anot-nova">+ Anotação</button>${ajuda("referencia")}</div>` + telaAnotacoes(lista, !!termo);
}

/* ---------- Concluidos e Lixo ---------- */
const memQuando = i => Number(i.feitoEm) || Number(i.mudado) || 0;
/* O arquivo e, sem repetir, o passo concluido antes de hoje que espera a mae aberta numa lista ativa (esperaAMae,
   passos.js): sem ele, o passo sumiria daqui ate a mae se concluir. */
function memDosConcluidos() {
  const lista = memDaLista("feito"), ids = new Set(lista.map(i => i.id));
  for (const i of PV.itens.values()) if (passoConcluidoAntes(i) && !ids.has(i.id)) lista.push(i);
  return lista;
}
function memConcluidos() {
  const termo = memTermo(), lista = memDosConcluidos().filter(i => memCasa(i, termo)).sort((a, b) => memQuando(b) - memQuando(a));
  const dias = [];
  for (const i of lista) {
    const k = diaISO(new Date(memQuando(i))), d = dias[dias.length - 1];
    if (d && d.k === k) d.itens.push(i); else dias.push({ k, itens: [i] });
  }
  const cab = `<div class="mem-cab"><p class="sub">O que você já fez, dia a dia, com as milhas.</p>${ajuda("concluidos")}</div>` + memParcial();
  if (!dias.length) return cab + (termo ? vazio("Nada aqui", "Nenhum item com esse texto.") : vazio("Nada concluído por aqui", "O que você concluir vem para cá no dia seguinte, com as milhas do dia."));
  const maes = idsDeMaes([...PV.itens.values(), ...PV.arquivo]);  // uma vez por tela: a mae no arquivo voa 0, os passos dela, os proprios
  const linha = i => memFicha(i, { caixa: memMarca(ICO.check, " feito"), lado: memRestaurar(i), extra: milhasVoadas(i, maes) ? `<span class="etq">${milhasVoadas(i, maes)} milhas</span>` : "" });
  return cab + dias.map(d => {
    const milhas = d.itens.reduce((s, i) => s + milhasVoadas(i, maes), 0);
    return secao(esc(memRotuloDoDia(d.k)), "", `<div class="fichas">${d.itens.map(linha).join("")}</div>`,
      `<span class="mem-dia-conta mono">${plural(d.itens.length, "tarefa", "tarefas")} · ${milhas} milhas</span>`);
  }).join("");
}
function memLixo() {
  const todos = memDaLista("lixo"), termo = memTermo();
  const lista = todos.filter(i => memCasa(i, termo)).sort((a, b) => (Number(b.mudado) || 0) - (Number(a.mudado) || 0));
  const esvaziar = todos.length ? `<button type="button" class="bt perigo" data-acao="esvaziar-lixo">${ICO.lixo}Esvaziar lixo</button>` : "";
  const cab = `<div class="mem-cab"><p class="sub">O que você jogou fora.</p>${esvaziar}${ajuda("lixo")}</div>` + memParcial();
  if (!lista.length) return cab + (termo && todos.length ? vazio("Nada aqui", "Nenhum item com esse texto.") : vazio("Lixo vazio", "O que você jogar fora fica aqui até você esvaziar."));
  return cab + `<div class="fichas">${lista.map(i => memFicha(i, { caixa: memMarca(ICO.lixo), lado: memRestaurar(i) })).join("")}</div>`;
}

/* ---------- a tela ---------- */
function memCorpo(sub = memSubAtual()) {
  return sub === "concluidos" ? memConcluidos() : sub === "progresso" ? progressoCorpo() : sub === "lixo" ? memLixo() : sub === "registro" ? telaRegistro() : memAnotacoes();
}
function telaMemoria() {
  const sub = memSubAtual();
  const trilho = `<nav class="mem-subs" aria-label="Partes da memória">${pilulas(MEM_SUBS, sub, "memoria-sub")}${ajuda("memoria")}</nav>`;
  /* Progresso so mostra numeros: nao ha o que filtrar, entao nao tem a caixa */
  const busca = sub === "progresso" ? "" : campo("Procurar", `<input type="search" id="mem-busca" placeholder="${MEM_DICA[sub]}" autocomplete="off" enterkeyhint="search" value="${esc(T.busca)}">`, "membusca");
  return trilho + busca + `<div id="mem-corpo" class="mem-corpo">${memCorpo(sub)}</div>`;
}
/* Digitou na busca da aba: refaz so a lista. Fora da aba (nao deveria acontecer), a pagina inteira. */
function memDigitou(ev) {
  const el = ev && ev.target;
  if (!el || el.id !== "mem-busca") return;
  T.busca = String(el.value || "");
  const corpo = document.getElementById("mem-corpo");
  if (!corpo || T.rota !== "memoria") return desenhar();
  corpo.innerHTML = memCorpo();
  preencherFotos(corpo);
}

/* ---------- os toques ---------- */
const ACOES_ANOTACOES = {
  /* o summary da pasta: quem abre e fecha e T.anotFechado (o details nao muda sozinho) */
  "anot-recolher"(d, bt, ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    if (!d || !d.k) return;
    if (T.anotFechado.has(d.k)) T.anotFechado.delete(d.k); else T.anotFechado.add(d.k);
    desenhar();
  },
  "anot-nova"() { abrirCaptura("despejo"); },
  /* a ficha da anotacao; o "vista" fica so na tela */
  "anot-abrir"(d) {
    if (!d || !d.id || !acharItem(d.id)) return;
    memVistas.set(d.id, agora());
    abrirEdicao(d.id);
  },
  /* Salva o que ele digitou e leva para Proximas acoes, na mesma pasta; abre a ficha de tarefa (do ⋯ da ficha). */
  async "anot-virar-tarefa"(d) {
    if (toqueRepetido()) return;
    botoesMudaram();
    if (await salvarItem(d.id, { lista: "proximas" })) { abrirEdicao(d.id); brinde("Virou tarefa em Próximas ações."); }
  },
};

/* O que a parte escolhida precisa e nao fica na memoria: Concluidos e Lixo pedem o arquivo (de novo, mesmo ja chegado:
   o que foi para o lixo em outra aba so aparece assim), o Registro le a primeira pagina. Ao entrar na aba
   (registrarEntrada) e ao tocar na pilula; nunca ao desenhar. */
function memAoEntrar() {
  const sub = memSubAtual();
  if (sub === "concluidos" || sub === "progresso" || sub === "lixo") return memPedirArquivo();
  if (sub === "registro") return carregarRegistro();
  return null;
}

registrarTela("memoria", telaMemoria);
registrarAba("memoria", "Memória", ICO.arquivo, 5);
registrarEntrada("memoria", memAoEntrar);
registrarAcoes(ACOES_ANOTACOES);
registrarAcoes({
  /* a pilula (de novo na mesma, recarrega) */
  "memoria-sub"(d) {
    T.subs.memoria = MEM_SUBS.some(([v]) => v === d.v) ? d.v : "anotacoes";
    memAoEntrar();
    desenhar();
  },
  "mem-arquivo"() { if (toqueRepetido()) return; memPedirArquivo(); botoesMudaram(); desenhar(); },
  /* Apaga de vez o que esta no lixo (o que esta aqui: o aparelho e o arquivo que chegou). Um brinde so, depois. */
  "esvaziar-lixo"() {
    if (toqueRepetido()) return;
    const n = memDaLista("lixo").length;
    if (!n) return;
    confirmar(`Apagar de vez ${plural(n, "item", "itens")} do lixo? Não dá para desfazer.`, "Esvaziar", () => {
      const fora = new Set(memDaLista("lixo").map(i => i.id));
      for (const id of fora) Banco.apagarItem(id);
      PV.arquivo = PV.arquivo.filter(i => !fora.has(i.id));
      desenhar();
      brinde(fora.size ? `Lixo esvaziado: ${plural(fora.size, "item apagado", "itens apagados")} de vez.` : "O lixo já estava vazio.");
    });
  },
});
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("input", memDigitou);

"use strict";
/* telas-progresso.js: Memoria › Progresso. As milhas voadas (milhasVoadas, rotas.js) por dia, por rota e por plano, numa
   semana (domingo a sabado) ou num mes do calendario, com o total e a sequencia de dias. So leitura: o estado da sessao
   (T.progresso = { modo, desloc }) nunca vai para o banco. Conta o que foi concluido (feitoEm) dentro do periodo, em
   PV.itens e no arquivo (PV.arquivo, pedido por memAoEntrar como em Concluidos), sem o lixo. A mae com passos voa 0:
   os passos dela carregam o voo, no plano e na rota da mae. Todo texto do usuario passa por esc(). */

const PG_MODOS = [["semana", "Semana"], ["mes", "Mês"]];
const PG_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const PG_DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

registrarAjuda({
  progresso: ["Progresso", "Quantas milhas você voou: o total do período, o que cada dia rendeu e de onde vieram, por rota e por plano. A conta é a de sempre: tarefa solta voa 50 milhas, tarefa de plano 250, e a tarefa com passos vale o que os passos voaram."],
  progressomodo: ["Semana ou mês", "Escolha ver uma semana (de domingo a sábado) ou um mês inteiro. As setas andam um período para trás ou para a frente; não dá para ir além do período de hoje. Isto só muda a tela: nada é gravado."],
  progressodias: ["Milhas por dia", "Cada barra é um dia, e o número em cima dela é o que você voou naquele dia. A altura é proporcional ao seu melhor dia do período. No mês, role de lado para ver todos os dias."],
  progressorotas: ["Por rota", "As milhas do período divididas pelas suas rotas (Saúde, Pessoal e as outras). Tarefa sem rota aparece no fim, como Sem rota. Serve para ver se você está voando só para um lado."],
  progressoplanos: ["Por plano", "As milhas do período divididas pelos seus planos. Tarefa que não é de nenhum plano soma em Voo livre; se o plano foi apagado, aparece como Plano apagado."],
});

/* ---------- a conta (pura) ---------- */
/* Os dias de inicioISO a fimISO, inclusive (meio-dia: a virada do horario de verao nao pula nem repete dia). */
function pgDiasEntre(inicioISO, fimISO) {
  const [a, m, d] = inicioISO.split("-").map(Number), fim = [];
  for (let k = 0; k < 400; k++) {
    const iso = diaISO(new Date(a, m - 1, d + k, 12));
    if (iso > fimISO) break;
    fim.push(iso);
  }
  return fim;
}
/* itens: os concluidos de PV.itens e do arquivo (a tela junta; aqui o id repetido vale uma vez, a primeira copia). Fora:
   o lixo e o que foi feito fora do periodo. A mae com passos soma 0 (milhasVoadas) e por isso nao vira linha. */
function progressoDoPeriodo(itens, inicioISO, fimISO) {
  const lista = [...itens], maes = idsDeMaes(lista), vistos = new Set();
  const porDia = pgDiasEntre(inicioISO, fimISO).map(dia => ({ dia, milhas: 0 })), indice = new Map(porDia.map((d, k) => [d.dia, k]));
  const rotas_ = new Map(), planos_ = new Map();
  let total = 0;
  for (const i of lista) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (!i.feitoEm || i.lista === "lixo") continue;
    const k = indice.get(diaISO(new Date(Number(i.feitoEm))));
    if (k === undefined) continue;
    const milhas = milhasVoadas(i, maes);
    if (!milhas) continue;
    porDia[k].milhas += milhas;
    total += milhas;
    const rota = rotaDoItem(i) || null, plano = planoDe(i) || null;
    rotas_.set(rota, (rotas_.get(rota) || 0) + milhas);
    planos_.set(plano, (planos_.get(plano) || 0) + milhas);
  }
  const maisMilhas = (a, b) => b.milhas - a.milhas;
  const porRota = [...rotas_].filter(([id]) => id !== null).map(([id, milhas]) => ({ id, nome: (rotaPorId(id) || {}).nome || id, milhas })).sort(maisMilhas);
  if (rotas_.has(null)) porRota.push({ id: null, nome: "Sem rota", milhas: rotas_.get(null) });
  const porPlano = [...planos_].filter(([id]) => id !== null).map(([id, milhas]) => ({ id, nome: PV.planos.has(id) ? PV.planos.get(id).destino || "(sem nome)" : "Plano apagado", milhas })).sort(maisMilhas);
  if (planos_.has(null)) porPlano.push({ id: null, nome: "Voo livre", milhas: planos_.get(null) });
  return { total, porDia, porRota, porPlano };
}
/* O periodo mostrado: { inicio, fim, rotulo }. desloc anda semanas ou meses inteiros (0 = o de hoje, negativo = passado). */
function pgPeriodo(modo, desloc, ms) {
  const h = new Date(ms), n = Math.min(0, Math.trunc(Number(desloc)) || 0);
  if (modo === "mes") {
    const a = new Date(h.getFullYear(), h.getMonth() + n, 1, 12), z = new Date(a.getFullYear(), a.getMonth() + 1, 0, 12);
    const nome = PG_MESES[a.getMonth()];
    return { inicio: diaISO(a), fim: diaISO(z), rotulo: n === 0 ? "Este mês" : `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${a.getFullYear()}` };
  }
  const a = new Date(h.getFullYear(), h.getMonth(), h.getDate() - h.getDay() + 7 * n, 12), z = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6, 12);
  const curto = d => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  return { inicio: diaISO(a), fim: diaISO(z), rotulo: n === 0 ? "Esta semana" : `Semana de ${curto(a)} a ${curto(z)}` };
}
/* Os concluidos de PV.itens (que valem mais) e do arquivo, sem repetir; os passos que esperam a mae aberta ja estao em PV.itens. */
function pgFeitas() {
  const vistos = new Set(), out = [];
  for (const i of [...PV.itens.values(), ...PV.arquivo]) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (i.feitoEm && i.lista !== "lixo") out.push(i);
  }
  return out;
}

/* ---------- a tela ---------- */
const pgEstado = () => (T.progresso && (T.progresso.modo === "mes" || T.progresso.modo === "semana") ? T.progresso : (T.progresso = { modo: "semana", desloc: 0 }));
function pgBarras(dias, modo) {
  const maior = Math.max(1, ...dias.map(d => d.milhas));
  const col = d => {
    const dt = new Date(Number(d.dia.slice(0, 4)), Number(d.dia.slice(5, 7)) - 1, Number(d.dia.slice(8, 10)), 12);
    const rotulo = modo === "mes" ? String(dt.getDate()) : `${PG_DIAS[dt.getDay()]} ${dt.getDate()}`;
    return `<div class="pg-col${d.milhas ? "" : " zero"}"><span class="pg-n mono">${d.milhas}</span><span class="pg-trilho" aria-hidden="true"><i class="pg-barra" style="--h:${(d.milhas / maior).toFixed(3)}"></i></span><span class="pg-dia">${rotulo}</span></div>`;
  };
  return `<div class="pg-dias${modo === "mes" ? " mes" : ""}" role="group" aria-label="Milhas por dia">${dias.map(col).join("")}</div>`;
}
function pgLinhas(lista) {
  const maior = Math.max(1, ...lista.map(x => x.milhas));
  return lista.map(x => `<div class="eq-linha"><span class="eq-nome">${esc(x.nome)}</span><span class="eq-trilho" aria-hidden="true"><i style="--eq:${(x.milhas / maior).toFixed(3)}"></i></span><b class="mono">${x.milhas}</b></div>`).join("");
}
function progressoCorpo() {
  const est = pgEstado(), ms = agora(), per = pgPeriodo(est.modo, est.desloc, ms);
  const r = progressoDoPeriodo(pgFeitas(), per.inicio, per.fim), dias = sequenciaVigente(ms);
  const passo = (v, nome, sinal, off) => `<button type="button" class="bt leve pg-seta" data-acao="progresso-passo" data-v="${v}" aria-label="${nome}"${off ? " disabled" : ""}>${sinal}</button>`;
  const cab = `<div class="pg-nav">${pilulas(PG_MODOS, est.modo, "progresso-modo", "progressomodo")}</div>` +
    `<div class="pg-per">${passo("-1", "Período anterior", "‹")}<b class="pg-rotulo">${esc(per.rotulo)}</b>${passo("1", "Próximo período", "›", est.desloc >= 0)}</div>`;
  const seq = `<p class="sub pg-seq">${dias ? `<b class="mono">${plural(dias, "dia seguido", "dias seguidos")}</b> com algo feito.${ajuda("sequencia")}` : "Sem sequência de dias no momento."}</p>`;
  const total = `<div class="cartao pg-resumo"><p class="sub">Milhas voadas</p><b class="mono pg-total">${r.total}</b>${ajuda("progresso")}</div>`;
  if (!r.total) return cab + memParcial() + total + vazio("Nenhum voo neste período", "O que você concluir aparece aqui, com as milhas de cada dia.") + seq;
  return cab + memParcial() + total + secao("Por dia", "progressodias", pgBarras(r.porDia, est.modo)) +
    secao("Por rota", "progressorotas", `<div class="cartao hg-eq">${pgLinhas(r.porRota)}</div>`) +
    secao("Por plano", "progressoplanos", `<div class="cartao hg-eq">${pgLinhas(r.porPlano)}</div>`) + seq;
}

registrarAcoes({
  "progresso-modo"(d) {
    const est = pgEstado();
    est.modo = d && d.v === "mes" ? "mes" : "semana";
    est.desloc = 0;
    desenhar();
  },
  /* v: -1 anda um periodo para tras; 1, para a frente (nunca alem do de hoje) */
  "progresso-passo"(d) {
    const est = pgEstado();
    est.desloc = Math.min(0, est.desloc + (d && Number(d.v) < 0 ? -1 : 1));
    desenhar();
  },
});

"use strict";
/* telas-registro.js: o Registro, a quarta parte da aba Memoria (telaRegistro, que o telas-memoria.js chama), e Como era
   (o item apagado, so para ler). As frases vem de registro.js; aqui ficam so a tela e os toques. O Historico de um item
   mora na ficha (ficha.js), que pede aqui so a ultima linha do item de antes do registro (regCriadoAntes).

   Regras (do 3.0):
   - desenhar nunca espera a rede: so os toques buscam (a pilula Registro, Ver mais, Tentar de novo, abrir uma linha),
     e a tela se refaz quando a resposta chega;
   - todo texto que volta do banco (titulos, valores de antes e de depois) passa por esc();
   - cada linha e desenhada dentro do proprio try: uma linha estranha fica de fora e a tela continua;
   - a ordem e as paginas seguem o id (a ordem em que o banco anotou); o dia segue `em`;
   - sem banco (sem internet, previa, banco ainda sem a tabela): "O histórico aparece com internet."
   A chave "Guardar o lugar de cada mudanca" mora nos Ajustes; aqui ficam o "ver no mapa" de cada linha e o aviso de
   quando o aparelho nao deixou. Os nomes do 3.0 ficam (R, carregarRegistro, telaRegistro, abrirComoEra, ACOES_REGISTRO...);
   o que e novo leva reg. */

const R = { linhas: [], estado: "nada", fim: false, primeiras: new Map() };  // estado: nada | carregando | ok | sem
const REGISTRO_POR_VEZ = 100, HISTORICO_POR_ITEM = 50;
const HISTORICO_SEM_BANCO = "O histórico aparece com internet.";
let registroVez = 0, registroMais = false;  // a leitura que vale (a mais nova) e o Ver mais no ar

const linhaDoLogValida = l => !!l && typeof l === "object" && Number.isFinite(new Date(l.em).getTime());
const diaMesDoLog = em => { const d = new Date(em); return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`; };
const dataHoraDoLog = em => diaMesDoLog(em) + " " + horaCurta(em);
const frasesEmHtml = frases => frases.map(f => `<span>${esc(f)}</span>`).join("");

/* "14:32 · PC · site · ver no mapa" */
function topoDoLog(l, numeros) {
  const lugar = textoDoLugar(l.lugar);
  return `<span class="log-quando mono">${esc(horaCurta(l.em))} · ${esc(rotuloDaLinha(l, numeros))}${
    lugar ? ` · <a class="log-mapa" href="${esc(lugar.url)}" target="_blank" rel="noopener">${esc(lugar.texto)}</a>` : ""}</span>`;
}
function semInternetDoLog(l) { const s = semInternet(l); return s ? `<span class="log-sem">${esc(s)}</span>` : ""; }
function numerosDosAparelhos(linhas) {
  try { return numerarAparelhos((linhas || []).filter(linhaDoLogValida), R.primeiras); } catch (e) { return new Map(); }
}
/* Pergunta ao banco a primeira vez dos aparelhos que precisam de numero (dois ou mais do mesmo tipo)
   e ainda nao tem. So depois de as linhas chegarem; `depois` redesenha quando algo novo chegou. */
async function pedirPrimeirasVezes(linhas, depois) {
  let faltam;
  try { faltam = [...numerarAparelhos((linhas || []).filter(linhaDoLogValida), R.primeiras).keys()].filter(a => !R.primeiras.has(a)); } catch (e) { return; }
  if (!faltam.length) return;
  const achados = await Promise.all(faltam.map(a => Promise.resolve().then(() => Banco.primeiraVezDoAparelho(a)).catch(() => null)));
  let novo = false;
  faltam.forEach((a, k) => { if (typeof achados[k] === "number" && Number.isFinite(achados[k])) { R.primeiras.set(a, achados[k]); novo = true; } });
  if (novo) depois();
}

/* ---------- o Registro ---------- */
/* Le a primeira pagina (de novo, a cada vez) ou, com `mais`, as 100 seguintes a partir da ultima. Redesenha ja (o
   "Buscando…" ou o Ver mais apagado) e de novo quando a resposta chega. */
async function carregarRegistro(mais) {
  let antesDe = null;
  if (mais) {
    if (R.estado !== "ok" || R.fim || registroMais) return;
    antesDe = R.linhas.reduce((m, l) => (l && Number.isFinite(Number(l.id)) ? Math.min(m, Number(l.id)) : m), Infinity);
    if (!Number.isFinite(antesDe)) return;
    registroMais = true;
  } else {
    Object.assign(R, { linhas: [], estado: "carregando", fim: false });
    registroMais = false;
  }
  const vez = ++registroVez;
  desenhar();
  let linhas = null;
  try { linhas = await Banco.historico(mais ? { antesDe, limite: REGISTRO_POR_VEZ } : { limite: REGISTRO_POR_VEZ }); } catch (e) { linhas = null; }
  if (vez !== registroVez) return;  // outra leitura comecou depois desta: vale a dela
  registroMais = false;
  if (!Array.isArray(linhas)) {
    if (mais) brinde(HISTORICO_SEM_BANCO); else R.estado = "sem";
    return desenhar();
  }
  const ja = new Set(R.linhas.map(l => l && l.id));
  R.linhas = R.linhas.concat(linhas.filter(l => !(l && ja.has(l.id))));
  R.fim = linhas.length < REGISTRO_POR_VEZ;
  R.estado = "ok";
  desenhar();
  await pedirPrimeirasVezes(R.linhas, desenhar);
}

function telaRegistro() {
  const negou = lugarLigado() && Lugar.negado
    ? `<div class="aviso"><span>O aparelho não deixou. Libere a localização do Plano de Voo nas configurações.</span>${ajuda("lugar")}</div>` : "";
  return `<div class="mem-cab"><p class="sub">Cada criação, mudança e exclusão, da mais nova para a mais velha.</p>${ajuda("registro")}</div>${negou}${corpoDoRegistro()}`;
}
function corpoDoRegistro() {
  const tentar = rotulo => `<button type="button" class="bt" data-acao="reg-carregar">${rotulo}</button>`;
  if (R.estado === "nada") return vazio("O registro", "Tudo o que aconteceu nas tarefas, anotações e planos.", tentar("Ver o registro"));
  if (R.estado === "carregando") return '<p class="sub" role="status">Buscando o histórico…</p>';
  if (R.estado === "sem") return vazio("Sem o registro agora", HISTORICO_SEM_BANCO, tentar("Tentar de novo"));
  if (!R.linhas.length) return vazio("Registro vazio", "Nada registrado ainda.");
  const termo = semAcento(T.busca), agoraMs = agora();
  const pos = new Map(R.linhas.map((l, k) => [l, k]));
  const visiveis = R.linhas.filter(l => linhaDoLogValida(l) && !linhaDoRegistroEscondida(l) && (!termo || semAcento(l.titulo).includes(termo)));
  let grupos;
  try { grupos = agruparOrdem(visiveis); } catch (e) { grupos = visiveis; }
  const numeros = numerosDosAparelhos(R.linhas), dias = [];
  for (const x of grupos) {
    try {
      const dia = diaDoRegistro((x.grupo ? x.linhas[0] : x).em, agoraMs), html = linhaDoRegistro(x, pos.get(x), numeros, agoraMs);
      if (!dias.length || dias[dias.length - 1].dia !== dia) dias.push({ dia, html: [] });
      dias[dias.length - 1].html.push(html);
    } catch (e) { /* linha estranha: fica de fora */ }
  }
  const mais = R.fim ? "" : `<div class="reg-mais"><button type="button" class="bt" data-acao="reg-mais"${registroMais ? " disabled" : ""}>Ver mais</button></div>`;
  if (!dias.length) return (termo ? vazio("Nada aqui", "Nenhum item com esse texto.") : vazio("Registro vazio", "Nada registrado ainda.")) + mais;
  return dias.map(d => secao(esc(d.dia), "", `<div class="fichas">${d.html.join("")}</div>`)).join("") + mais;
}
/* Uma linha: a hora, quem e onde; o titulo; as frases. Linha de item ou de plano abre ao tocar.
   A rajada de "so mudou a ordem" vira uma linha so, que nao abre nada. */
function linhaDoRegistro(x, k, numeros, agoraMs) {
  if (x.grupo) return `<div class="ficha log"><div class="corpo">${topoDoLog(x.linhas[0], numeros)}<span>${esc(fraseDoGrupo(x))}</span></div></div>`;
  const l = x, atual = l.tabela === "itens" ? acharItem(l.alvo) : undefined;
  const miolo = (l.titulo ? `<span class="titulo">${esc(l.titulo)}</span>` : "") + frasesEmHtml(frasesDaLinha(l, { atual, agoraMs })) + semInternetDoLog(l);
  const abre = (l.tabela === "itens" || l.tabela === "planos") && k != null;
  return `<div class="ficha log"><div class="corpo log-topo">${topoDoLog(l, numeros)}</div>${
    abre ? `<button type="button" class="corpo log-miolo" data-acao="reg-abrir" data-k="${k}">${miolo}</button>` : `<div class="corpo log-miolo">${miolo}</div>`}</div>`;
}

/* ---------- o Historico da ficha: a linha do item de antes do registro ---------- */
/* A mudanca deste item ainda espera a internet neste aparelho (a fila e lida do aparelho, sem rede). */
function naFilaDoAparelho(id) {
  try { return typeof Banco.idsPendentes === "function" && Banco.idsPendentes().includes(id); } catch (e) { return false; }
}
/* O texto que a ficha poe no fim do Historico quando nenhuma linha diz "criou": o item veio de antes do registro.
   Com 50 linhas, o "criou" pode so estar mais para tras; sem linha nenhuma e com a mudanca dele ainda na fila deste
   aparelho, o banco nem soube dele. "" quando nao ha o que dizer (sem esc: quem mostra escapa). */
function regCriadoAntes(it, linhas) {
  const criado = Number(it && it.criado), lista = Array.isArray(linhas) ? linhas : [];
  if (!Number.isFinite(criado) || criado <= 0) return "";
  if (lista.length ? lista.length >= HISTORICO_POR_ITEM || lista.some(l => l && l.acao === "criou") : naFilaDoAparelho(it.id)) return "";
  return `Criado em ${diaMesDoLog(criado)} às ${horaCurta(criado)} (antes do registro começar)`;
}

/* ---------- Como era: o item apagado, so para ler ---------- */
function abrirComoEra(linha) {
  const c = linha && linha.campos && typeof linha.campos === "object" ? linha.campos : {};
  const antes = k => (Array.isArray(c[k]) ? c[k][0] : null);
  const titulo = antes("titulo") != null ? antes("titulo") : linha.titulo, lista = antes("lista"), nota = antes("nota"), rota = antes("rota");
  const valorEm = (rotulo, valor, classe) => `<div class="campo"><span class="rotulo">${rotulo}</span><div class="${classe || "como-era-valor"}">${valor}</div></div>`;
  botoesMudaram();
  abrirFolha({
    comoEra: true,
    desenhar() {
      let quem = "";
      try { quem = `Apagado em ${dataHoraDoLog(linha.em)} · ${rotuloDaLinha(linha, numerosDosAparelhos(R.linhas))}`; } catch (e) { quem = ""; }
      return cabecalhoFolha("Como era", "registro") + `<div class="como-era">${quem ? `<p class="sub">${esc(quem)}</p>` : ""}` +
        `<p class="pergunta">${esc(titulo == null || titulo === "" ? "(sem título)" : titulo)}</p>` +
        `<div class="linha2">${valorEm("Lista", esc(lista ? regListaNome(lista) : "—"))}${rota ? valorEm("Pasta", esc(nomeDaPasta(rota, antes("sub")))) : ""}</div>` +
        valorEm("Detalhes", nota == null || nota === "" ? "—" : esc(nota), "como-era-nota") + "</div>" +
        rodape('<button type="button" class="bt forte" data-acao="fechar-folha">Fechar</button>');
    },
  });
}

/* ---------- toques ---------- */
const ACOES_REGISTRO = {
  "reg-mais"() { return carregarRegistro(true); },
  /* o Ver o registro e o Tentar de novo (sem internet) */
  "reg-carregar"() { if (!toqueRepetido()) return carregarRegistro(); },
  /* Item: a ficha (o concluido e o do lixo sao buscados antes, no arquivo). Apagado de vez: Como era, de qualquer
     linha dele, com a linha "apagou" (a unica que traz tudo o que ele era). Plano: a tela dele. */
  async "reg-abrir"(d) {
    const l = R.linhas[Number(d.k)];
    if (!l || typeof l !== "object") return;
    if (l.tabela === "planos") return abrirPlano(l.alvo);
    if (l.tabela !== "itens") return;
    if (!acharItem(l.alvo)) await memPedirArquivo();  // sem rede: fica o que ha aqui
    if (acharItem(l.alvo)) return abrirEdicao(l.alvo);
    const apagou = l.acao === "apagou" ? l : R.linhas.find(x => x && x.tabela === l.tabela && x.alvo === l.alvo && x.acao === "apagou");
    if (apagou) return abrirComoEra(apagou);
    brinde("Este item não está neste aparelho agora.");
  },
};
registrarAcoes(ACOES_REGISTRO);

"use strict";
/* revisao.js: a revisao semanal guiada (o "Reflect"). Uma folha em 9 passos, cada um com a lista e os botoes para
   resolver ali mesmo; o que abre por cima (a triagem, a ficha, a vez, os passos parados) volta para ela ao fechar.
     1 Esvaziar a Entrada · 2 O que voce fez (feitas da semana, milhas, uma celebracao ao chegar) · 3 Resgate (abertas
     sem toque ha 30+ dias: fica, Um dia ou lixo) · 4 Aguardando (Cobrar cria a proxima acao) · 5 Planos (sem proxima
     acao, a vez, passos parados) · 6 Processos (prazo de resposta vencido ou nada acontecendo ha 7+ dias) · 7 Um dia
     (Promover) · 8 A semana que vem (ate 3 importantes, 500 milhas, cada uma num dia dos proximos 7) · 9 Equilibrio das
     rotas.
   - A revisao em andamento mora em revSessao (so na memoria, nada no cfg, nunca no T): o passo, as cobrancas feitas, as
     importantes escolhidas e a celebracao do passo 2. Ela sobrevive a folha fechar (Abrir um plano ou um processo, o X,
     o voltar): abrir de novo continua no mesmo passo, e o Hoje e os Ajustes dizem "Continuar a revisão (passo N)". So
     Revisao feita e Recomecar (que confirma) a encerram. A folha e viva, menos enquanto ele escreve o proximo passo.
   - Resolver ali mesmo: o plano sem proxima acao ganha o proximo passo pela linha rapida (plNovoPasso, a regra da tela do
     plano, na escala da vez: o plano passa para Chegou a vez); o processo parado tem Cobrar (procNovaAcao, em Aguardando),
     Resolvido e Arquivar (os mesmos da tela do processo) e, por ultimo, Abrir.
   - Fim: Revisao feita (rev-ok, revConcluir) grava cfg.revisao como no 3.0 ({ ultima, sequencia }: a sequencia soma 1
     se a anterior foi ha menos de 10 dias, senao volta a 1), fecha a folha e so depois celebra (nivel 3) com um brinde.
   - Tudo o que grava passa pelo Banco, e o retorno vem depois; os botoes que gravam tem a trava do toque duplo (a linha
     resolvida sai da lista e a de baixo sobe para o lugar dela).
   - O que voce fez e o equilibrio precisam do arquivo (concluidos): com o banco na nuvem, abrir a folha o pede uma vez
     (memPedirArquivo, telas-memoria.js) e a folha se refaz quando ele chega; nunca ao desenhar.
   revResgate e pura. */

const REV_DIAS_RESGATE = 30;  // sem toque ha mais que isso: o resgate pergunta se ainda vale
const REV_DIAS_PARADO = 7;    // processo sem acontecimento ha isso ou mais: parado (o ritmo da revisao)
const REV_DIAS_EM_DIA = 10;   // a sequencia de semanas continua se a anterior foi ha menos que isso (do 3.0)
const REV_IMPORTANTES = 3;    // a semana que vem: ate 3 importantes
const REV_POR_LISTA = 10;     // linhas por lista; as de baixo aparecem quando estas saem
const REV_PASSOS = [
  { titulo: "Esvaziar a Entrada", ajuda: "rev-entrada", corpo: revPassoEntrada },
  { titulo: "O que você fez", ajuda: "rev-fez", corpo: revPassoFez },
  { titulo: "Resgate", ajuda: "resgate", corpo: revPassoResgate },
  { titulo: "Aguardando", ajuda: "rev-aguardando", corpo: revPassoAguardando },
  { titulo: "Planos", ajuda: "rev-planos", corpo: revPassoPlanos },
  { titulo: "Processos", ajuda: "rev-processos", corpo: revPassoProcessos },
  { titulo: "Um dia", ajuda: "rev-umdia", corpo: revPassoUmDia },
  { titulo: "A semana que vem", ajuda: "rev-semana", corpo: revPassoSemana },
  { titulo: "Equilíbrio das rotas", ajuda: "equilibrio", corpo: revPassoEquilibrio },
];
const REV_JA_SAO_3 = "Já são 3 importantes. Mude o dia de uma delas ou siga em frente.";
/* A revisao em andamento: passo; cobrados (ids de Aguardando ja cobrados); procCobrados (processos ja cobrados); semana
   (id -> dia das importantes); celebrou (o passo 2 ja celebrou); rascunhos (plano -> o proximo passo sendo escrito). */
let revSessao = null;
const revNovaSessao = () => ({ passo: 0, cobrados: new Set(), procCobrados: new Set(), semana: new Map(), celebrou: false, rascunhos: {} });
const revS = () => revSessao || (revSessao = revNovaSessao());
/* o texto do botao que abre a revisao (o Hoje e os Ajustes) */
const revTextoDoBotao = () => (revSessao ? `Continuar a revisão (passo ${revSessao.passo + 1})` : "Fazer agora");

registrarAjuda({
  "rev-entrada": ["Esvaziar a Entrada", "Tudo o que caiu na Caixa de entrada durante a semana espera uma decisão. Esvaziar agora abre a triagem, um item por vez; ao terminar, você volta para este passo da revisão."],
  "rev-fez": ["O que você fez", "As tarefas que você concluiu nos últimos 7 dias e as milhas que elas renderam, contando os concluídos guardados no arquivo. Olhar para trás mostra que o sistema está funcionando."],
  "rev-aguardando": ["Cobrar o que está aguardando", "O que você pediu a alguém e ainda não voltou. Cobrar cria em Próximas ações a tarefa “Cobrar fulano: …”; o item continua em Aguardando até a resposta chegar."],
  "rev-planos": ["Planos", "Cada plano em voo precisa de uma próxima ação ou de outro plano a caminho. No plano que não tem nenhuma, escreva o próximo passo ali mesmo: ele entra na escala da vez e o plano passa para Chegou a vez, onde Escolher transforma o passo em tarefa. Também aparecem os passos parados, que nada mais vai lembrar. Abrir leva à tela do plano; a revisão espera você voltar."],
  "rev-processos": ["Processos", "Os processos em aberto com o prazo de resposta vencido ou em que nada acontece há 7 dias ou mais. Cobrar cria em Aguardando a cobrança de quem cuida do processo; Resolvido e Arquivar fazem o mesmo que na tela do processo. Abrir leva à tela dele, para anotar o que aconteceu; a revisão espera você voltar."],
  "rev-umdia": ["Um dia, talvez", "Passeie pelas ideias guardadas. Promover leva a que amadureceu para Próximas ações; as outras continuam guardadas, sem cobrar nada."],
  "rev-semana": ["A semana que vem", "Escolha até 3 tarefas que importam de verdade. Cada escolhida vira importante (500 milhas) e vai para o dia que você tocar, dentro dos próximos 7 dias. O aviso de baixo tem Desfazer."],
});

/* ---------- regras ---------- */
const revToque = i => Number(i.mudado) || Number(i.criado) || 0;
/* Abertas em Proximas ou Um dia sem toque ha mais de 30 dias, a mais esquecida primeiro. Aguardando (quem deve e outra
   pessoa), as concluidas e as outras listas ficam de fora. */
function revResgate(itens, agoraMs) {
  const corte = agoraMs - REV_DIAS_RESGATE * 864e5;
  return [...(itens && typeof itens.values === "function" ? itens.values() : [])]
    .filter(i => i && !i.feitoEm && (i.lista === "proximas" || i.lista === "umdia") && revToque(i) < corte)
    .sort((a, b) => revToque(a) - revToque(b));
}
/* As concluidas nos ultimos 7 dias, daqui e do arquivo (o daqui vale), sem o lixo; a mais nova primeiro. */
function revFeitasDaSemana(agoraMs) {
  const corte = agoraMs - 7 * 864e5, vistos = new Set(), saida = [];
  for (const i of [...PV.itens.values(), ...PV.arquivo]) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (i.feitoEm && i.feitoEm >= corte && i.lista !== "lixo") saida.push(i);
  }
  return saida.sort((a, b) => b.feitoEm - a.feitoEm);
}
const revDias = (desde, agoraMs) => Math.max(0, Math.floor((agoraMs - desde) / 864e5));
const revHaDias = n => (n === 0 ? "desde hoje" : "há " + plural(n, "dia", "dias"));
function revProcessoParado(p, agoraMs) {
  const e = procUltimoEvento(p);
  return revDias(e ? Number(e.t) || 0 : Number(p.criado) || 0, agoraMs) >= REV_DIAS_PARADO;
}
/* "Hoje", "Amanhã" ou "Seg 14" */
function revRotuloDoDia(dia, agoraMs) {
  if (dia === diaDeAgora(agoraMs)) return "Hoje";
  if (dia === diaMais(agoraMs, 1)) return "Amanhã";
  const [a, m, d] = String(dia).split("-").map(Number);
  return `${DIAS_CURTOS[new Date(a, m - 1, d).getDay()]} ${dois(d)}`;
}

/* ---------- pecas ---------- */
const revFolha = () => (folhaAtual && folhaAtual.revisao ? folhaAtual : null);
const revBotao = (acao, id, texto, classe = "") => `<button type="button" class="bt${classe ? " " + classe : ""}" data-acao="${acao}" data-id="${esc(id)}">${texto}</button>`;
/* Uma linha: o titulo (o toque abre a ficha, se houver acao), a linha pequena (ja escapada) e os botoes. */
function revLinha(id, titulo, meta, botoes, { acao = "editar", extra = "", classe = "" } = {}) {
  const dentro = `<b>${esc(titulo) || '<span class="apagado">(sem título)</span>'}</b>${meta ? `<small>${meta}</small>` : ""}`;
  return `<div class="cartao rev-linha${classe}">${acao ? `<button type="button" class="rev-abre" data-acao="${acao}" data-id="${esc(id)}">${dentro}</button>` : `<div class="rev-abre">${dentro}</div>`}` +
    `${botoes ? `<div class="rev-botoes">${botoes}</div>` : ""}${extra}</div>`;
}
const revLinhas = html => `<div class="rev-linhas">${html}</div>`;
const revMais = n => (n > REV_POR_LISTA ? `<p class="sub">E mais ${n - REV_POR_LISTA}: aparecem quando estas saírem da lista.</p>` : "");
const revAvisoDoArquivo = f => (f.arquivo === "pedindo" ? '<p class="sub rev-aviso">Buscando os concluídos…</p>'
  : f.arquivo === "nao" ? '<p class="sub rev-aviso">Sem conexão: a conta mostra só o que está neste aparelho.</p>' : "");

/* ---------- os 9 passos ---------- */
function revPassoEntrada() {
  const l = abertos("entrada");
  if (!l.length) return vazio("Caixa vazia, mente limpa", "Nada esperando decisão na Entrada.");
  return `<p class="sub">${plural(l.length, "item espera", "itens esperam")} decisão.</p>${fichas(l.slice(0, REV_POR_LISTA), { modo: "triar", deslizar: false })}${revMais(l.length)}` +
    `<div class="rev-botoes"><button type="button" class="bt forte" data-acao="triar">${ICO.seta}Esvaziar agora</button></div>`;
}
function revPassoFez(f, agoraMs) {
  const l = revFeitasDaSemana(agoraMs), maes = idsDeMaes([...PV.itens.values(), ...PV.arquivo]), milhas = l.reduce((s, i) => s + milhasVoadas(i, maes), 0);
  if (!l.length) return revAvisoDoArquivo(f) + vazio("Nada concluído nesta semana", "Tudo bem: a semana que vem começa nesta revisão.");
  return revAvisoDoArquivo(f) + `<p class="rev-numeros"><span><b class="mono">${l.length}</b> ${l.length === 1 ? "tarefa feita" : "tarefas feitas"}</span>` +
    `<span><b class="mono">${milhas}</b> milhas</span></p><p class="sub">Bom voo! Isto é o que você tirou do caminho nos últimos 7 dias.</p>` +
    `<ul class="rev-feitas">${l.slice(0, REV_POR_LISTA).map(i => `<li><span>${esc(i.titulo) || "(sem título)"}</span>${milhasVoadas(i, maes) ? `<span class="etq">${milhasVoadas(i, maes)} milhas</span>` : ""}</li>`).join("")}</ul>` +
    (l.length > REV_POR_LISTA ? `<p class="sub">E mais ${l.length - REV_POR_LISTA}.</p>` : "");
}
function revPassoResgate(f, agoraMs) {
  const l = revResgate(PV.itens, agoraMs);
  if (!l.length) return vazio("Nada esquecido", "Toda tarefa aberta foi tocada nos últimos 30 dias.");
  return `<p class="sub">${plural(l.length, "tarefa sem toque", "tarefas sem toque")} há mais de 30 dias. Ainda vale?</p>` + revLinhas(l.slice(0, REV_POR_LISTA).map(i => revLinha(i.id, i.titulo,
    esc(`${REG_LISTAS[i.lista]} · sem toque ${revHaDias(revDias(revToque(i), agoraMs))}`),
    revBotao("rev-fica", i.id, "Fica") + (i.lista === "proximas" ? revBotao("rev-umdia", i.id, "Um dia") : "") + revBotao("rev-lixo", i.id, ICO.lixo + "Lixo", "perigo"))).join("")) +
    revMais(l.length);
}
function revPassoAguardando(f, agoraMs) {
  const l = abertos("aguardando");
  if (!l.length) return vazio("Ninguém devendo nada", "Nada esperando a resposta de outra pessoa.");
  return `<p class="sub">${plural(l.length, "coisa espera", "coisas esperam")} por alguém. Alguma precisa de cobrança?</p>` + revLinhas(l.slice(0, REV_POR_LISTA).map(i => revLinha(i.id, i.titulo,
    esc([i.quem ? "de " + i.quem : "", "esperando " + revHaDias(revDias(revToque(i), agoraMs))].filter(Boolean).join(" · ")),
    revS().cobrados.has(i.id) ? '<span class="etq ver">cobrança criada</span>' : revBotao("rev-cobrar", i.id, "Cobrar"))).join("")) + revMais(l.length);
}
function revPassoPlanos() {
  const vivos = planosVivos();
  if (!vivos.length) return vazio("Nenhum plano em voo", "Quando um plano decolar, ele aparece aqui na revisão.");
  const daVez = vivos.map(p => [p, vezPendente(p)]).filter(([, v]) => v), semAcao = vivos.filter(p => semAndamento(p) && !vezPendente(p));
  const comAcao = vivos.filter(p => !semAndamento(p)).length, parados = passosParados().reduce((n, g) => n + g.itens.length, 0);
  const partes = [];
  if (semAcao.length) partes.push(`<h4 class="rotulo">Sem próxima ação</h4>` + revLinhas(semAcao.map(p => revLinha(p.id, p.destino, "Nenhuma tarefa nem voo a caminho", "",
    { acao: "", extra: revLinhaDoPasso(p) + `<div class="rev-botoes">${revBotao("abrir-plano", p.id, "Abrir o plano", "leve")}</div>` })).join("")));
  if (daVez.length) partes.push(`<h4 class="rotulo">Chegou a vez</h4>` + revLinhas(daVez.map(([p, v]) => revLinha(p.id, p.destino,
    esc(`${v.escala ? `Escala “${v.nome}” · ` : ""}${plural(v.passos.length, "passo pode virar tarefa", "passos podem virar tarefa")}`),
    revBotao("vez-abrir", p.id, "Escolher", "forte"), { acao: "" })).join("")));
  if (parados) partes.push(`<div class="rev-botoes"><button type="button" class="bt" data-acao="passos-parados">${ICO.relogio}Ver ${plural(parados, "passo parado", "passos parados")}</button></div>`);
  const resumo = comAcao ? `<p class="sub">${plural(comAcao, "plano tem", "planos têm")} próxima ação.</p>` : "";
  return partes.length ? resumo + partes.join("") : vazio("Todos em voo", "Cada plano tem uma próxima ação ou um voo a caminho.") + resumo;
}
/* A linha rapida do proximo passo do plano (o rascunho dele fica na sessao enquanto a folha se refaz). */
function revLinhaDoPasso(p) {
  const id = "rev-passo-" + String(p.id).replace(/[^\w-]/g, "_");
  return campo("Próximo passo", `<form class="rapido" data-form="rev-passo" data-plano="${esc(p.id)}" autocomplete="off"><input type="text" name="t" id="${esc(id)}" ` +
    `data-rev-plano="${esc(p.id)}" placeholder="Ex.: ligar para o fornecedor" enterkeyhint="done" value="${esc(revS().rascunhos[p.id] || "")}"><button class="bt" type="submit">Adicionar</button></form>`);
}
/* O que ele escreveu nas linhas do proximo passo vai para a sessao: antes de a folha se refazer e quando outra abre por cima. */
function revGuardarRascunhos() {
  if (!revSessao || typeof document === "undefined" || !document.querySelectorAll) return;
  for (const el of document.querySelectorAll("#folha [data-rev-plano]")) revSessao.rascunhos[el.dataset.revPlano] = el.value;
}
function revPassoProcessos(f, agoraMs) {
  const venceu = p => procPrazo(p, agoraMs) === "vencido";
  const l = [...PV.processos.values()].filter(p => procAberto(p) && (venceu(p) || revProcessoParado(p, agoraMs)))
    .sort((a, b) => (venceu(b) - venceu(a)) || ((Number(a.mudado) || 0) - (Number(b.mudado) || 0)));
  if (!l.length) return vazio("Nenhum processo parado", "Os processos em aberto andaram nesta semana e nenhum prazo de resposta venceu.");
  return revLinhas(l.map(p => {
    const e = procUltimoEvento(p), dias = revDias(e ? Number(e.t) || 0 : Number(p.criado) || 0, agoraMs), prox = procProximaAcao(p, agoraMs);
    const meta = [p.com ? "com " + p.com : "", venceu(p) ? "prazo de resposta venceu " + dataCurta(p.prazoResposta) : "",
      dias >= REV_DIAS_PARADO ? "nada acontece " + revHaDias(dias) : "", prox ? "próxima ação: " + prox.titulo : "sem próxima ação"].filter(Boolean).join(" · ");
    const cobrar = revS().procCobrados.has(p.id) ? '<span class="etq ver">cobrança criada</span>' : revBotao("rev-proc-cobrar", p.id, "Cobrar");
    return revLinha(p.id, p.titulo || "Processo", esc(meta), cobrar + revBotao("rev-proc-resolver", p.id, "Resolvido") +
      revBotao("rev-proc-arquivar", p.id, "Arquivar") + revBotao("proc-abrir", p.id, "Abrir", "leve"), { acao: "" });
  }).join(""));
}
function revPassoUmDia(f, agoraMs) {
  const l = abertos("umdia");
  if (!l.length) return vazio("Nada guardado", "Nenhuma ideia em Um dia, talvez.");
  return `<p class="sub">Alguma destas amadureceu?</p>` + revLinhas(l.slice(0, REV_POR_LISTA).map(i => revLinha(i.id, i.titulo,
    esc("sem toque " + revHaDias(revDias(revToque(i), agoraMs))), revBotao("rev-promover", i.id, "Promover"))).join("")) + revMais(l.length);
}
function revPassoSemana(f, agoraMs) {
  const dias = semDiasDaSemana(agoraMs);
  const semana = revS().semana, escolhidas = [...semana.keys()].map(id => acharItem(id)).filter(i => i && !i.feitoEm);
  const lista = [...escolhidas, ...ordenarPorPontos(abertos("proximas").filter(i => !semana.has(i.id)), agoraMs).slice(0, REV_POR_LISTA)];
  if (!lista.length) return vazio("Nenhuma próxima ação", "Quando houver tarefas em Próximas ações, escolha aqui as importantes da semana.");
  const linha = i => {
    const dia = semana.get(i.id), aberta = f.semAberta === i.id;
    const seletor = aberta ? `<div class="trilho rev-dias" role="group" aria-label="${esc("Dia para " + i.titulo)}">${dias.map(d =>
      `<button type="button" class="pilula" data-acao="rev-dia" data-id="${esc(i.id)}" data-dia="${d}" aria-pressed="${d === dia}">${revRotuloDoDia(d, agoraMs)}</button>`).join("")}</div>` : "";
    return revLinha(i.id, i.titulo, esc(dia ? `500 milhas · ${revRotuloDoDia(dia, agoraMs)}` : `${milhasDe(i)} milhas`),
      `<button type="button" class="bt" data-acao="rev-escolher" data-id="${esc(i.id)}" aria-expanded="${aberta}">${dia ? "Mudar dia" : "Escolher"}</button>`,
      { extra: seletor, classe: dia ? " escolhida" : "" });
  };
  return `<p class="sub">Escolha até 3 tarefas importantes (500 milhas) e o dia de cada uma. <b>${semana.size} de ${REV_IMPORTANTES} escolhidas</b>.</p>` + revLinhas(lista.map(linha).join(""));
}
function revPassoEquilibrio(f, agoraMs) {
  if (typeof equilibrioDasRotas !== "function") return "";
  const linhas = equilibrioDasRotas(agoraMs), maior = Math.max(1, ...linhas.map(x => x.milhas));
  const finais = planosVivos().filter(p => p.final && semAndamento(p)).length;
  return revAvisoDoArquivo(f) + `<div class="cartao hg-eq"><p class="sub">Milhas feitas nos últimos 7 dias</p>${linhas.map(x =>
    `<div class="eq-linha"><span class="eq-nome">${esc(x.nome)}</span><span class="eq-trilho" aria-hidden="true"><i style="--eq:${(x.milhas / maior).toFixed(3)}"></i></span><b class="mono">${x.milhas}</b></div>`).join("")}
    <p class="sub">Destinos finais sem voo andando: ${finais}</p></div><p class="sub">Alguma rota ficou parada? Leve isso para a semana que vem. Depois, toque em Revisão feita.</p>`;
}

/* ---------- a folha ---------- */
const revComProgresso = S => S.passo > 0 || S.cobrados.size > 0 || S.procCobrados.size > 0 || S.semana.size > 0 || S.celebrou;
function revDesenhar(f) {
  revGuardarRascunhos();  // a folha vai ser refeita: o que ele escrevia nas linhas do proximo passo fica na sessao
  const S = revS(), n = REV_PASSOS.length, k = Math.max(0, Math.min(n - 1, S.passo)), p = REV_PASSOS[k], agoraMs = agora();
  const voltar = k ? '<button type="button" class="bt" data-acao="rev-voltar">Voltar</button>' : "";
  const seguir = k < n - 1 ? '<button type="button" class="bt forte" data-acao="rev-proximo">Próximo</button>' : '<button type="button" class="bt forte" data-acao="rev-ok">Revisão feita</button>';
  const recomecar = revComProgresso(S) ? '<button type="button" class="bt leve rev-recomecar" data-acao="rev-recomecar">Recomeçar</button>' : "";
  return cabecalhoFolha("Revisão semanal", "revisao") +
    `<div class="rev-cab"><div class="rev-cab-linha"><span class="rotulo">Passo ${k + 1} de ${n}</span>${recomecar}</div>` +
    `<span class="rev-progresso" aria-hidden="true"><i style="--rev:${((k + 1) / n).toFixed(3)}"></i></span>` +
    `<div class="rotulo-linha"><h3>${p.titulo}</h3>${ajuda(p.ajuda)}</div></div><div class="rev-corpo">${p.corpo(f, agoraMs)}</div>` +
    `<div class="rodape${voltar ? " entre" : ""}">${voltar}${seguir}</div>`;
}
/* O arquivo (concluidos), uma vez por abertura: o pedido e o da Memoria (um no ar vale para os dois). */
function revPedirArquivo(f) {
  f.arquivo = "pedindo";
  let pedido;
  try { pedido = Promise.resolve(memPedirArquivo()); } catch (e) { pedido = Promise.resolve(false); }
  return pedido.then(chegou => { f.arquivo = chegou ? "ok" : "nao"; if (folhaAtual === f) redesenharFolha("#nenhum"); });
}
/* Abre a revisao no passo em que ela estava (uma sessao nova, se nao havia). Na folha so fica o que e da tela: os dias
   abertos de uma tarefa e o arquivo. */
function revAbrir() {
  const aberta = revFolha();
  if (aberta) { redesenharFolha("#nenhum"); return aberta; }
  revS();
  const nuvem = Banco.nuvem === true;
  const f = { revisao: true, cheia: true, classe: "revisao", arquivo: nuvem ? "pedindo" : "ok", semAberta: null, guardar: revGuardarRascunhos,
    /* viva (refeita quando os dados mudam), menos enquanto ele escreve numa linha do proximo passo: o teclado nao fecha */
    get viva() { const el = typeof document !== "undefined" ? document.activeElement : null; return !(el && el.dataset && el.dataset.revPlano); } };
  f.desenhar = () => revDesenhar(f);
  botoesMudaram();  // a folha abre onde estava o botao
  abrirFolha(f);
  if (nuvem) revPedirArquivo(f);
  return f;
}
/* Grava a revisao como no 3.0, encerra a sessao, fecha a folha e so entao celebra, com um brinde so. */
function revConcluir() {
  const r = (PV.cfg || {}).revisao || {}, agoraMs = agora(), ultima = Number(r.ultima) || 0;
  const sequencia = ultima && agoraMs - ultima < REV_DIAS_EM_DIA * 864e5 ? (Number(r.sequencia) || 1) + 1 : 1;
  Banco.cfg({ revisao: { ultima: agoraMs, sequencia } });
  revSessao = null;
  if (revFolha()) fecharFolha(); else desenhar();
  celebrar(NIVEIS.dia);
  brinde(sequencia > 1 ? `Revisão feita: ${sequencia} semanas seguidas.` : "Revisão feita. Sistema em dia.");
}
/* A pagina e a revisao (se estiver por cima) mostram o que acabou de ser gravado. */
function revRefazer() {
  desenhar();
  if (revFolha()) redesenharFolha("#nenhum");
}
function revAndar(passos) {
  const f = revFolha(), S = revS();
  if (!f || toqueRepetido()) return;
  const k = Math.max(0, Math.min(REV_PASSOS.length - 1, S.passo + passos));
  if (k === S.passo) return;
  S.passo = k;
  f.semAberta = null;
  botoesMudaram();  // o Proximo fica no mesmo lugar: o segundo toque do mesmo dedo nao pula um passo
  redesenharFolha("#nenhum");
  folhaNoTopo();
  if (k === 1 && !S.celebrou) {
    const feitas = revFeitasDaSemana(agora());
    if (feitas.length) { const maes = idsDeMaes([...PV.itens.values(), ...PV.arquivo]), n = feitas.reduce((s, i) => s + milhasVoadas(i, maes), 0); S.celebrou = true; celebrar(NIVEIS.tarefa, n > 0 ? { texto: `+${n} milhas` } : {}); }
  }
}
/* Muda uma tarefa aberta da lista do passo; campos(it) diz o que muda ({} so toca; null nao faz nada). */
function revMexer(d, campos, texto) {
  if (!revFolha() || toqueRepetido()) return;
  const it = d && d.id ? acharItem(d.id) : null;
  if (!it || it.feitoEm) return;
  const mudou = campos(it);
  if (!mudou) return;
  Banco.item(Object.assign(copia(it), mudou));
  botoesMudaram();  // a linha sai da lista: o segundo toque cairia na de baixo
  revRefazer();
  brinde(texto);
}

/* ---------- os toques ---------- */
registrarAcoes({
  "rev-proximo"() { revAndar(1); },
  "rev-voltar"() { revAndar(-1); },
  "rev-ok"() { if (!toqueRepetido()) revConcluir(); },
  /* Comeca de novo do passo 1, esquecendo a sessao (o que ja foi gravado continua). Confirma antes. */
  "rev-recomecar"() {
    if (!revFolha() || toqueRepetido()) return;
    confirmar("Recomeçar a revisão do passo 1? O que você já resolveu continua feito.", "Recomeçar", () => {
      revSessao = revNovaSessao();
      const f = revFolha();
      if (f) f.semAberta = null;
      revRefazer();
      folhaNoTopo();
    });
  },
  /* Resgate: fica (so o toque: sai do resgate por mais 30 dias), Um dia, lixo (com Desfazer, o da ficha) */
  "rev-fica"(d) { revMexer(d, () => ({}), "Continua valendo."); },
  "rev-umdia"(d) { revMexer(d, it => (it.lista === "proximas" ? { lista: "umdia" } : null), "Foi para Um dia."); },
  "rev-lixo"(d) {
    if (!revFolha() || toqueRepetido() || !d || !acharItem(d.id)) return;
    fxMandarParaOLixo(d.id);
    botoesMudaram();
    revRefazer();
  },
  /* Aguardando: a cobranca e uma proxima acao nova, na mesma rota (e no mesmo processo), uma por revisao */
  "rev-cobrar"(d) {
    const S = revS();
    if (!revFolha() || toqueRepetido()) return;
    const it = d && d.id ? acharItem(d.id) : null;
    if (!it || it.lista !== "aguardando" || it.feitoEm || S.cobrados.has(it.id)) return;
    const quem = String(it.quem || "").trim(), nova = novoItem({ titulo: `Cobrar${quem ? " " + quem : ""}: ${it.titulo}`, lista: "proximas" });
    for (const k of ["rota", "sub", "processo"]) if (it[k]) nova[k] = it[k];
    Banco.item(nova);
    S.cobrados.add(it.id);
    botoesMudaram();
    revRefazer();
    brinde("Cobrança criada em Próximas ações.");
  },
  /* Processo parado: a cobranca vai para Aguardando, de quem e o processo, ligada a ele (procNovaAcao, a da tela do
     processo), uma por revisao; Resolvido e Arquivar sao os da tela do processo (gravam primeiro, depois o retorno). */
  "rev-proc-cobrar"(d) {
    const S = revS();
    if (!revFolha() || toqueRepetido() || !d || !d.id) return;
    const atual = PV.processos.get(d.id);
    if (!atual || !procAberto(atual) || S.procCobrados.has(d.id)) return;
    const p = copia(atual), it = procNovaAcao(p, { titulo: `Cobrar${p.com ? " " + p.com : ""}: ${p.titulo || "Processo"}`, esperar: true });
    Banco.item(it);
    if (p.estado !== atual.estado) Banco.processo(p);
    S.procCobrados.add(d.id);
    botoesMudaram();
    revRefazer();
    brinde(`Cobrança em Aguardando${p.com ? ", de " + p.com : ""}.`);
  },
  "rev-proc-resolver"(d) {
    if (!revFolha() || toqueRepetido() || !d || !d.id) return;
    if (procResolverComRetorno(d.id)) revRefazer();
  },
  "rev-proc-arquivar"(d) {
    if (!revFolha() || toqueRepetido() || !d || !d.id) return;
    if (procArquivarComRetorno(d.id)) revRefazer();
  },
  "rev-promover"(d) { revMexer(d, it => (it.lista === "umdia" ? { lista: "proximas" } : null), "Promovida para Próximas ações."); },
  /* A semana que vem: abre (ou fecha) os dias de uma tarefa; com 3 escolhidas, so as escolhidas mudam de dia */
  "rev-escolher"(d) {
    const f = revFolha(), semana = revS().semana;
    if (!f || !d || !d.id || toqueRepetido()) return;
    if (f.semAberta === d.id) f.semAberta = null;
    else if (!semana.has(d.id) && semana.size >= REV_IMPORTANTES) return brinde(REV_JA_SAO_3);
    else f.semAberta = d.id;
    botoesMudaram();  // os dias aparecem embaixo do botao
    redesenharFolha("#nenhum");
  },
  /* A tarefa vira importante (500 milhas) e vai para o dia (semMoverParaDia, a regra da Semana). Desfazer volta so o que mudou. */
  "rev-dia"(d) {
    const f = revFolha(), S = revS();
    if (!f || !d || !d.id || toqueRepetido()) return;
    const it = acharItem(d.id), agoraMs = agora();
    if (!it || it.feitoEm || it.lista !== "proximas" || !semDiasDaSemana(agoraMs).includes(d.dia)) return;
    const tinha = S.semana.get(it.id);
    if (!tinha && S.semana.size >= REV_IMPORTANTES) return brinde(REV_JA_SAO_3);
    const antes = copia(it), mudou = Object.assign({ milhas: 500 }, semMoverParaDia(it, d.dia, agoraMs));
    Banco.item(Object.assign(copia(it), mudou));
    S.semana.set(it.id, d.dia);
    f.semAberta = null;
    botoesMudaram();
    revRefazer();
    brinde(`Importante para ${revRotuloDoDia(d.dia, agoraMs)}.`, () => {
      const x = acharItem(it.id);
      if (x) {
        const volta = copia(x);
        for (const k of Object.keys(mudou)) { if (k in antes) volta[k] = antes[k]; else delete volta[k]; }
        Banco.item(volta);
      }
      if (tinha) S.semana.set(it.id, tinha); else S.semana.delete(it.id);
    });
  },
});
registrarForms({
  /* O plano sem proxima acao ganha o proximo passo na escala da vez (plNovoPasso, a regra da tela do plano): ele passa
     para Chegou a vez, onde o passo vira tarefa. O campo esvazia: um segundo envio nao grava de novo. */
  "rev-passo"(form) {
    const el = form && form.querySelector ? form.querySelector('[name="t"]') : null, titulo = el ? String(el.value || "").trim() : "";
    const p = form && form.dataset ? PV.planos.get(form.dataset.plano) : null;
    if (!titulo || !p) return "folha";
    el.value = "";
    if (revSessao) delete revSessao.rascunhos[p.id];
    plNovoPasso(p, idDoTrecho(p), titulo);
    botoesMudaram();
    revRefazer();
    brinde(`Passo novo em “${p.destino}”.`);
    return "folha";
  },
});

"use strict";
/* ajustes.js: a folha dos Ajustes (a engrenagem do cabecalho) e o tema da tela.
   Na ordem do desenho: Tema (cfg.tema: auto | claro | escuro) · Tipos de aviso · Gatilhos do Ditado (telas-gatilhos.js) · Ajustes do celular (o bloco do
   nativo.js) · Lugar no registro (cfg["registro.lugar"], a chave que era do Registro do 3.0) · Celebracoes
   (cfg.celebracao = { vibrar, som }; de fabrica vibra e nao toca som) · Revisao semanal (fazer agora, a ultima e a
   sequencia) · Exemplos (so quando existem) · Conta (o e-mail e sair deste aparelho) · Versao.
   - Todo ajuste grava pelo Banco.cfg (so a chave que mudou) e o retorno (brinde, a folha refeita) vem depois de gravar.
     Os botoes que gravam tem a trava do toque duplo; numa caixa de marcar travada, a folha volta a mostrar o gravado.
   - A folha e viva (so botoes e caixas, nenhum texto digitado): o que muda em outro aparelho aparece nela.
   - ajAplicarTema poe o tema do cfg no <html> (data-theme="light" | "dark"; Automatico tira e o aparelho decide). O
     nucleo a chama a cada desenho; ela so mexe no <html> quando o tema muda. */

const VERSAO = "4.8.2";
const AJ_TEMAS = [["auto", "Automático"], ["claro", "Claro"], ["escuro", "Escuro"]];
const AJ_ATRIBUTO = { claro: "light", escuro: "dark" };
const AJ_NEGOU = "O aparelho não deixou. Libere a localização do Plano de Voo nas configurações.";
let ajTemaPosto = "auto";  // o tema que esta no <html> agora (posto por aqui); "auto" = sem data-theme

registrarAjuda({
  exemplos: ["Exemplos", "Na prévia, o app vem com tarefas, anotações e planos de exemplo, com o nome começando por “Exemplo:”, para você ver como cada parte funciona. Apagar os exemplos tira todos de uma vez, e só eles: o que você criou continua."],
  banco: ["Banco", "Onde seus dados ficam guardados. Cada pessoa tem o seu banco. Trocar de banco tira este aparelho do banco atual: os dados continuam lá e voltam quando você conectar de novo."],
  conta: ["Conta", "O e-mail com que você entrou. Sair deste aparelho desconecta só este aparelho: seus dados continuam guardados na conta e aparecem nos outros. Para voltar, você entra de novo com o código que chega no e-mail. O que ainda não subiu por falta de internet se perde ao sair."],
});

/* ---------- o que esta gravado ---------- */
const ajTema = () => { const t = (PV.cfg || {}).tema; return AJ_ATRIBUTO[t] ? t : "auto"; };
/* { vibrar, som }: vibrar vale ate ser desligado; o som so quando ligado */
const ajCelebracao = () => { const c = (PV.cfg || {}).celebracao || {}; return { vibrar: c.vibrar !== false && c.vibra !== false, som: c.som === true }; };
const ajTemExemplos = () => [...PV.itens.values(), ...PV.arquivo].some(i => i && i.exemplo) || [...PV.planos.values()].some(p => p && p.exemplo);

function ajAplicarTema() {
  const tema = ajTema(), raiz = typeof document !== "undefined" ? document.documentElement : null;
  if (!raiz || tema === ajTemaPosto) return;
  if (tema === "auto") raiz.removeAttribute("data-theme"); else raiz.setAttribute("data-theme", AJ_ATRIBUTO[tema]);
  ajTemaPosto = tema;
}

/* ---------- a folha ---------- */
const ajBloco = (titulo, chave, corpo) => `<section class="aj-bloco"><div class="rotulo-linha"><h3>${titulo}</h3>${chave ? ajuda(chave) : ""}</div>${corpo}</section>`;
/* a caixa de marcar com o rotulo na mesma linha (o toque vale na linha toda) */
const ajChave = (id, acao, ligada, texto) => `<label class="aj-chave"><input type="checkbox" id="${id}" data-acao="${acao}"${ligada ? " checked" : ""}><span>${texto}</span></label>`;

function ajCorpoDoCelular() {
  const bloco = typeof blocoAjustesDoCelular === "function" ? blocoAjustesDoCelular() : "";
  if (bloco) return bloco;
  const noApp = typeof Nativo !== "undefined" && Nativo && Nativo.P;
  return `<p class="sub">${noApp ? "Nada a ajustar agora." : "Só no app do celular: as permissões para os lembretes tocarem com o app fechado."}</p>`;
}
function ajCorpoDaRevisao() {
  const r = (PV.cfg || {}).revisao || {}, ultima = Number(r.ultima) || 0;
  const emDia = ultima && agora() - ultima < REV_DIAS_EM_DIA * 864e5;  // a regra da sequencia (revisao.js)
  const linha = !ultima ? "Você ainda não fez a revisão semanal."
    : `Última revisão: ${esc(dataCurta(diaISO(new Date(ultima))))} · ${emDia ? "sequência de " + plural(Number(r.sequencia) || 1, "semana", "semanas") : "a sequência recomeça na próxima"}.`;
  return `<p class="sub">${linha}</p><div class="aj-botoes"><button type="button" class="bt forte" data-acao="revisao">${revTextoDoBotao()}</button></div>`;
}
function ajCorpoDaConta() {
  const quem = PV.email ? `<p class="sub">Você entrou como <b>${esc(PV.email)}</b>.</p>` : "";
  const local = Banco.nuvem === true ? "" : '<p class="sub">Modo local: os dados estão só neste navegador.</p>';
  const c = Conexao.atual, nome = c && !c.padrao && c.nome ? `<p class="sub">Banco de <b>${esc(c.nome)}</b>.${ajuda("banco")}</p>` : "";
  const sair = Banco.nuvem === true ? '<div class="aj-botoes"><button type="button" class="bt" data-acao="sair">Sair deste aparelho</button><button type="button" class="bt" data-acao="aj-trocar-banco">Trocar de banco</button>' + ajuda("banco") + '</div>' : "";
  return nome + quem + local + sair;
}
function ajDesenhar() {
  const tema = ajTema(), cel = ajCelebracao(), lugar = lugarLigado();
  return cabecalhoFolha("Ajustes", "ajustes") + `<div class="aj-blocos">` +
    ajBloco("Tema", "tema", `<div class="trilho" role="group" aria-label="Tema">${AJ_TEMAS.map(([v, t]) =>
      `<button type="button" class="pilula" data-acao="aj-tema" data-v="${v}" aria-pressed="${v === tema}">${t}</button>`).join("")}</div>`) +
    ajBloco("Tipos de aviso", "tipoaviso", `<p class="sub">Como os lembretes insistem até você responder.</p><div class="aj-botoes"><button type="button" class="bt" data-acao="av-tipos">${ICO.sino}Tipos de aviso</button></div>`) +
    ajBloco("Gatilhos do Ditado", "gatilhos", gatCorpoDoBloco()) +
    ajBloco("Ajustes do celular", "celular", ajCorpoDoCelular()) +
    ajBloco("Lugar no registro", "lugar", ajChave("reg-lugar", "reg-lugar", lugar, "Guardar o lugar de cada mudança") +
      (lugar && Lugar.negado ? `<div class="aviso"><span>${AJ_NEGOU}</span></div>` : "")) +
    ajBloco("Celebrações", "celebracoes", ajChave("aj-vibrar", "aj-vibrar", cel.vibrar, "Vibrar ao concluir") + ajChave("aj-som", "aj-som", cel.som, "Tocar um som")) +
    ajBloco("Revisão semanal", "revisao", ajCorpoDaRevisao()) +
    (ajTemExemplos() ? ajBloco("Exemplos", "exemplos", `<p class="sub">Os itens marcados “Exemplo” são só para você ver como funciona.</p><div class="aj-botoes"><button type="button" class="bt perigo" data-acao="limpar-exemplos">Apagar os exemplos</button></div>`) : "") +
    ajBloco("Conta", "conta", ajCorpoDaConta()) +
    `</div><p class="sub aj-versao">Plano de Voo <span class="mono">${VERSAO}</span></p>`;
}
function ajAbrir() {
  if (folhaAtual && folhaAtual.ajustes) return redesenharFolha("#nenhum");
  botoesMudaram();  // a folha abre onde estava a engrenagem
  abrirFolha({ ajustes: true, viva: true, cheia: true, classe: "ajustes", desenhar: ajDesenhar });
}
/* A pagina e os Ajustes (se estiverem por cima) mostram o que esta gravado agora. */
function ajRefazer() {
  desenhar();
  if (folhaAtual && folhaAtual.ajustes) redesenharFolha("#nenhum");
}
/* Toque travado numa caixa de marcar: o navegador ja a virou; a folha volta a mostrar o que esta gravado. */
function ajTravado() {
  if (!toqueRepetido()) return false;
  if (folhaAtual && folhaAtual.ajustes) redesenharFolha("#nenhum");
  return true;
}
function ajMudarCelebracao(chave) {
  if (ajTravado()) return;
  const c = ajCelebracao();
  c[chave] = !c[chave];
  Banco.cfg({ celebracao: c });
  botoesMudaram();
  ajRefazer();
  brinde(chave === "som" ? (c.som ? "Som ligado nas celebrações." : "Som desligado.") : (c.vibrar ? "Vibração ligada." : "Vibração desligada."));
}

/* ---------- os toques ---------- */
registrarAcoes({
  ajustes() { if (!toqueRepetido()) ajAbrir(); },
  "aj-tema"(d) {
    if (toqueRepetido()) return;
    const escolhido = AJ_TEMAS.find(([v]) => v === (d && d.v));
    if (!escolhido || escolhido[0] === ajTema()) return;
    Banco.cfg({ tema: escolhido[0] });
    botoesMudaram();
    ajAplicarTema();
    ajRefazer();
    brinde(escolhido[0] === "auto" ? "Tema automático: segue o aparelho." : `Tema ${escolhido[1].toLowerCase()}.`);
  },
  "aj-vibrar"() { ajMudarCelebracao("vibrar"); },
  "aj-som"() { ajMudarCelebracao("som"); },
  /* do 3.0: a chave e gravada ANTES de pedir a posicao (pedirPosicao nao pede nada com o lugar desligado) */
  async "reg-lugar"() {
    if (ajTravado()) return;
    const ligar = !lugarLigado();
    Banco.cfg({ "registro.lugar": ligar });
    botoesMudaram();
    ajRefazer();
    if (!ligar) return;
    await pedirPosicao(true);  // o "nao deixou" aparece ja, e nao so na proxima mudanca
    ajRefazer();
  },
  /* do 3.0: os itens (daqui e do arquivo) e os planos de exemplo, so eles, depois de confirmar */
  "limpar-exemplos"() {
    if (toqueRepetido() || !ajTemExemplos()) return;
    confirmar("Apagar todos os exemplos? O que você criou continua.", "Apagar", () => {
      const fora = new Set([...PV.itens.values(), ...PV.arquivo].filter(i => i && i.exemplo).map(i => i.id));
      for (const id of fora) Banco.apagarItem(id);
      PV.arquivo = PV.arquivo.filter(i => !fora.has(i.id));
      for (const p of [...PV.planos.values()]) if (p.exemplo) Banco.apagarPlano(p.id);
      ajRefazer();
      brinde("Exemplos apagados. Agora é tudo seu.");
    });
  },
  "aj-trocar-banco"() {
    if (toqueRepetido()) return;
    confirmar("Trocar de banco? Este aparelho sai deste banco e volta para a tela de entrar. Seus dados continuam guardados no banco; o que ainda não subiu por falta de internet se perde.", "Trocar", () => {
      fecharTodasAsFolhas();
      trocarDeBanco(null);
    });
  },
  /* do 3.0: confirma (dizendo o que se perde) e sai so deste aparelho; a tela de entrar e o retorno */
  sair() {
    if (toqueRepetido()) return;
    const n = Number(PV.pendentes) || 0;
    confirmar(n ? `Há ${plural(n, "mudança deste aparelho que ainda não subiu e será perdida", "mudanças deste aparelho que ainda não subiram e serão perdidas")} se você sair agora. Sair mesmo assim?`
      : "Sair deste aparelho? Seus dados continuam guardados; para voltar, você entra de novo com o código.", "Sair", () => {
      fecharTodasAsFolhas();
      Promise.resolve().then(() => Banco.sair()).catch(() => brinde("Não consegui sair agora. Tente de novo."));
    });
  },
});

"use strict";
/* A ponte do Ditado (o programa de voz do PC) e o aviso de lembrete com a pagina aberta.

   O Ditado preenche o campo escondido #voz-texto (pagina.html) pela acessibilidade do Windows, com
   {"id","texto","quando"}, e aperta #voz-anotar. A resposta volta no proprio campo, e o Ditado a le: "AGUARDE:<id>"
   enquanto grava, "OK:<id>" so depois de salvo de verdade (ao ler OK ele apaga a frase da fila dele) ou
   "ERRO:<motivo>" (formato, vazio, carregando, banco), e entao tenta de novo depois. O item e "voz-<id>": a mesma
   frase chegando duas vezes nao duplica. A dica do Ditado na Entrada (blocoDicaDeVoz) mora no telas-entrada.js. */

const lembretesAvisados = new Set();  // id + quando de cada lembrete ja avisado (ou que ja tinha passado da janela)

async function receberFraseDitada() {
  const caixa = document.getElementById("voz-texto"); if (!caixa) return;
  let dado; try { dado = JSON.parse(caixa.value); } catch (e) { caixa.value = "ERRO:formato"; return; }
  const texto = String((dado && dado.texto) || "").trim(), bruto = String((dado && dado.id) || "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 60);
  if (!texto || !bruto) { caixa.value = "ERRO:vazio"; return; }
  if (!PV.pronto) { caixa.value = "ERRO:carregando"; return; }
  caixa.value = "AGUARDE:" + bruto;
  try {
    const id = "voz-" + bruto;
    if (!(await Banco.existeItem(id))) await Banco.gravarItem(novoItem({ id, titulo: texto.slice(0, 280), nota: texto.length > 280 ? texto : "", origem: "voz", criado: Date.parse(dado.quando) || agora() }));
    caixa.value = "OK:" + bruto; desenhar();
  } catch (e) { caixa.value = "ERRO:banco"; }
}

/* Lembrete com dia e hora: avisa quando chega a hora, se a pagina estiver aberta (nos 5 min seguintes; o que ja
   tinha passado disso fica marcado e nao avisa mais). A hora mudada e outro lembrete. */
function conferirLembretes() {
  if (!PV.pronto) return;
  const agoraMs = agora();
  for (const i of PV.itens.values()) {
    if (!i.quando || i.feitoEm || !ATIVAS.includes(i.lista) || lembretesAvisados.has(i.id + i.quando)) continue;
    const t = new Date(i.quando).getTime();
    if (t <= agoraMs && agoraMs - t < 5 * 60000) {
      lembretesAvisados.add(i.id + i.quando); brinde("Lembrete: " + i.titulo);
      desenhar();  // a tela Hoje passa a mostrar "Nao confirmada"
    } else if (t <= agoraMs) lembretesAvisados.add(i.id + i.quando);
  }
}

"use strict";
/* O Plano de Voo dentro do app Android. Fora do app (PC, navegador) nada daqui roda.

   Quem manda no login, no app, e o lado Android (Plano.token): assim a pagina e o conferidor de
   fundo nao giram a chave de acesso um contra o outro. A pagina so pede o token quando precisa.

   Daqui a pagina conta ao Android, a cada mudanca (juntando 2 s), quais lembretes armar, quantos
   itens sao para hoje (widget) e quando o timer acaba. E recebe dele os atalhos (widget, botao da
   barra, atalhos do icone). Os avisos insistentes tocam no Android (Insistencia.java): a pagina manda
   os lembretes com o plano pronto, pede para parar o que terminou e mostra as respostas dadas na
   notificacao. O "Compartilhar -> Caixa de entrada" e todo do Android (Entrada.java):
   ele grava direto no banco e so avisa a pagina para buscar de novo. */

const MAX_ALARMES = 200;  // o Android recusa app com alarmes demais; os 200 mais proximos bastam
const DISPENSA_AJUSTES = "pv:ajustes-dispensado", FOTOS_PENDENTES = "pv:fotos-pendentes";

/* ---------- funcoes puras (testadas) ---------- */
/* O mesmo que Agenda.lembreteDoItem, no Android. */
function lembreteDoItem(i, tipos) {
  return { id: String(i.id), titulo: String(i.titulo || "Lembrete").slice(0, 120), quando: msDoQuando(i.quando), quandoTexto: String(i.quando || ""),
    alarme: assinaturaDoAlarme(i.alarme), plano: planoDoItem(i, tipos), escolhido: (i.marcas && i.marcas.quando) || i.criado || 0 };
}
/* lembretes = os que ainda vao tocar; vencidos = a hora ja passou (ate 12 h), tem sequencia e ninguem respondeu. */
function planejarLembretes(itens, agoraMs, tipos, respostas) {
  const todos = [...itens].filter(i => i && !i.feitoEm && i.quando && ATIVAS.includes(i.lista)).map(i => [i, lembreteDoItem(i, tipos)])
    .filter(([, l]) => l.quando >= 0).sort(([, a], [, b]) => a.quando - b.quando);
  return {
    lembretes: todos.filter(([, l]) => l.quando > agoraMs).slice(0, MAX_ALARMES).map(([, l]) => l),
    vencidos: todos.filter(([i, l]) => l.quando <= agoraMs && agoraMs - l.quando <= JANELA_DO_AVISO && l.plano && escolhidoAntes(i)
      && !respostas.has(chaveDoLembrete({ id: i.id, quando: i.quando }))).slice(0, MAX_ALARMES).map(([, l]) => l),
  };
}

/* A sessao que o banco usa quando a pagina roda no app: tudo passa pelo Android. */
function sessaoNativa(P, cfg) {
  const pronto = cfg ? Promise.resolve(P.configurar(cfg)).catch(() => {}) : Promise.resolve();
  return {
    async obter() {
      await pronto;
      const s = await P.sessao();
      // o id do aparelho guardado pelo Android (app 1.7+) vale tambem para a pagina (lugar.js)
      if (s && s.aparelho) { try { guardarAparelho(s.aparelho); } catch (e) { /* sem ele, a pagina usa o dela */ } }
      return s && s.entrou ? { usuario: s.usuario, email: s.email || "" } : null;
    },
    async enviarCodigo(email) { await pronto; await P.enviarCodigo({ email }); },
    async confirmarCodigo(email, codigo) { await pronto; await P.entrar({ email, codigo }); },
    async sair() { await P.sair(); },
    /* sem token, o pedido FALHA (vira "sem conexao") em vez de ir sem login e voltar vazio */
    async token() {
      await pronto;
      const r = await P.token();
      if (!r || !r.token) throw Object.assign(new Error("sem sessão no celular"), { semSessao: true });  // falha de rede chega como rejeicao, sem a marca
      return r.token;
    },
  };
}

/* ---------- o app ---------- */
function pluginDoApp() {
  const c = typeof window !== "undefined" && window.Capacitor;
  return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.Plano ? c.Plugins.Plano : null;
}
const Nativo = { P: null, App: null, espera: null, ultimo: "", link: null, estado: null, itemDoEndereco: null,
  tentouLerEm: 0,   // a ultima leitura do banco pedida por um aviso tocando: no maximo uma a cada 30 s
  voltouEm: 0,      // quando o app abriu ou voltou para a frente
  respostasLidas: false };  // nada e agendado antes de saber o que foi respondido na notificacao

function ligarNativo() {
  const P = pluginDoApp(); if (!P) return;
  Nativo.P = P; Nativo.App = window.Capacitor.Plugins.App || null;
  Nativo.voltouEm = Date.now();
  document.documentElement.classList.add("no-app");
  if (Nativo.App) {
    Nativo.App.addListener("appUrlOpen", ev => { Nativo.link = ev && ev.url; tentarPendentes(); });
    Nativo.App.getLaunchUrl().then(r => { if (r && r.url) { Nativo.link = r.url; tentarPendentes(); } }).catch(() => {});
  }
  P.addListener("entrou", aoChegarCompartilhado);  // o icone "Caixa de entrada" gravou um item por fora da pagina
  P.addListener("respondeu", aoResponderNaNotificacao);
  lerRespostasDoAparelho();
  lerEstado();
  document.addEventListener("visibilitychange", () => aoMudarVisibilidade(document.visibilityState));
  window.addEventListener("online", () => subirFotosPendentes());
}
function aoChegarCompartilhado() { if (PV.pronto) Banco.voltouRede(); }
function aoMudarVisibilidade(estado) {
  if (estado === "hidden") { clearTimeout(Nativo.espera); enviarAoAndroid(); return; }  // o Android pode congelar a pagina logo
  if (estado === "visible") {
    Nativo.ultimo = ""; Nativo.tentouLerEm = 0; Nativo.voltouEm = Date.now(); Nativo.respostasLidas = false;
    lerRespostasDoAparelho(); lerEstado(); subirFotosPendentes(); }    // o conferidor pode ter mexido nos alarmes
}
/* As respostas dadas na notificacao (as que esperam para subir e as das ultimas 24 h). */
async function lerRespostasDoAparelho() {
  try {
    const r = await Nativo.P.respostasPendentes();
    Banco.respostasDoAparelho((r && r.respostas) || []);
  } catch (e) { /* segue com o que tem: pior seria nao agendar nada */ }
  Nativo.respostasLidas = true;
  avisarAndroid();
}
function aoResponderNaNotificacao(d) {
  Banco.respostasDoAparelho((d && d.respostas) || []);
  if (PV.pronto) Banco.voltouRede();
}
/* Cala um lembrete neste celular, agora. Fora do app, nao faz nada. */
function pararNoAparelho(chave) {
  if (!Nativo.P || !Nativo.P.parar) return;
  try { Promise.resolve(Nativo.P.parar({ chaves: [chave] })).catch(() => {}); } catch (e) { /* o proximo conciliar tenta de novo */ }
}
/* Confere o que esta tocando no celular com o que a pagina sabe. Se os dados nao acabaram de vir do
   banco, le antes; sem conseguir, so vale o que mudou aqui (ver provaDeFim, em avisos.js). */
async function conciliarNoAparelho() {
  const P = Nativo.P;
  if (!P || !P.tocando || !PV.pronto) return;
  try {
    const tocando = ((await P.tocando()) || {}).avisos || [];
    if (!tocando.length) return;
    /* Sem internet, a leitura falha e redesenha a tela, e cada desenho chama esta funcao de novo: sem
       este limite, viraria uma repeticao sem fim enquanto o aviso tocasse (achado da revisao de 30/11). */
    if (!Banco.dadosFrescos() && Date.now() - Nativo.tentouLerEm >= VALIDADE_DOS_DADOS) {
      Nativo.tentouLerEm = Date.now();
      await Banco.atualizar();
    }
    const decisoes = provaDeFim(tocando, PV.itens, PV.respostas, Banco.dadosFrescos(), Banco.idsPendentes());
    const parar = tocando.filter((t, k) => decisoes[k] === "para").map(chaveDoLembrete);
    if (parar.length) await P.parar({ chaves: parar });
    for (const t of tocando.filter((_, k) => decisoes[k] === "troca"))
      await P.trocar({ chave: chaveDoLembrete(t), lembrete: lembreteDoItem(PV.itens.get(t.item), PV.tipos) });
  } catch (e) { /* sem prova, segue tocando */ }
}
async function lerEstado() {
  try { Nativo.estado = await Nativo.P.estado(); } catch (e) { Nativo.estado = null; }
  desenhar();
}

/* Chamado a cada desenho da tela. */
function avisarAndroid() {
  if (!Nativo.P) return;
  tentarPendentes();
  if (!PV.pronto) return;
  clearTimeout(Nativo.espera);
  Nativo.espera = setTimeout(enviarAoAndroid, 2000);
}
function enviarAoAndroid() {
  if (!PV.pronto || !Nativo.respostasLidas) return;
  conciliarNoAparelho();
  const { lembretes, vencidos } = planejarLembretes(PV.itens.values(), Date.now(), PV.tipos, PV.respostas);
  const paraHojeN = paraHoje().filter(i => !i.feitoEm).length;
  const t = PV.cfg.timer, timer = t && t.fim > Date.now() ? { quando: t.fim, titulo: String(t.titulo || ""), item: t.item || "", sub: t.sub || "" } : { quando: 0, titulo: "", item: "", sub: "" };
  /* o app 1.5 nao tem o metodo blocos: so manda se existir */
  const blocos = Nativo.P.blocos ? finsDeBlocoParaOAparelho(Date.now()) : null;
  const pendentes = Banco.idsPendentes();  // sem internet: o conferidor de fundo respeita a pagina nesses
  /* sem ter lido o banco desde que abriu, a copia daqui pode ser velha: o Android nao troca a lista inteira */
  const leuBanco = PV.leuEm >= Nativo.voltouEm;
  const marca = JSON.stringify([lembretes, vencidos, paraHojeN, timer, pendentes, leuBanco, blocos]);
  if (marca === Nativo.ultimo) return;
  Nativo.ultimo = marca;
  Nativo.P.agendar({ lembretes, vencidos, paraHoje: paraHojeN, pendentes, leuBanco }).catch(() => { Nativo.ultimo = ""; });
  Nativo.P.timer(timer).catch(() => { Nativo.ultimo = ""; });
  if (blocos) { try { Promise.resolve(Nativo.P.blocos({ fins: blocos })).catch(() => { Nativo.ultimo = ""; }); } catch (e) { Nativo.ultimo = ""; } }
}

/* O link espera a conta abrir; sem conta, e descartado. */
function tentarPendentes() {
  if (!Nativo.link) return;
  if (PV.precisaEntrar) { Nativo.link = null; return; }
  if (!PV.pronto) return;
  const link = Nativo.link;
  Nativo.link = null;
  abrirLinkDoApp(link);
}
function abrirLinkDoApp(url) {
  const m = /^planodevoo:\/\/([a-z]+)\/?(?:\?(.*))?$/i.exec(String(url || ""));
  if (!m) return;
  const rota = m[1].toLowerCase(), tipo = new URLSearchParams(m[2] || "").get("tipo");
  if (rota === "hoje" || rota === "entrada") { if (folhaAtual) fecharFolha(); navegar(rota); return; }
  if (rota === "item") {
    const ped = lerPedido(new URLSearchParams(m[2] || ""));
    if (ped) abrirPedido(ped);
    else { if (folhaAtual) fecharFolha(); navegar("hoje"); }
    return;
  }
  if (rota === "bloco") {
    const b = blocoDoLink(new URLSearchParams(m[2] || ""));
    if (folhaAtual) fecharFolha();
    navegar("hoje");
    if (b) abrirFimDeBloco(b.dia, b.id);
    return;
  }
  if (rota === "captura") abrirCaptura(TIPOS_DE_CAPTURA.some(([k]) => k === tipo) ? tipo : "entrada");
}
/* Links de acao: o id e o sub usam o mesmo padrao; q e um quando (dia ou dia+hora); acao fora da lista vira null. */
const ACOES_DO_LINK = ["agora", "quando", "fim-timer"];
const ID_DO_LINK = /^[\w.:-]{1,100}$/;
function lerPedido(params) {
  const id = params.get("id");
  if (!id || !ID_DO_LINK.test(id)) return null;
  const acao = params.get("acao"), q = params.get("q"), sub = params.get("sub");
  return {
    id,
    acao: ACOES_DO_LINK.includes(acao) ? acao : null,
    q: /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(q || "") ? q : null,
    sub: sub && ID_DO_LINK.test(sub) ? sub : null,
  };
}
/* #item=<id>[&acao=..&q=..&sub=..]: o aviso do PC abre a tarefa no site. O id vem primeiro; chave desconhecida recusa o link. */
function pedidoDoEndereco(hash) {
  const m = /^#item=([^&#]{1,300})((?:&(?:acao|q|sub)=[^&#]{0,300}){0,3})$/.exec(String(hash || ""));
  if (!m) return null;
  let id;
  try { id = decodeURIComponent(m[1]); } catch (e) { return null; }
  const params = new URLSearchParams(m[2].slice(1));
  params.set("id", id);
  return lerPedido(params);
}
/* planodevoo://bloco?dia=..&id=..: so dia valido e id de bloco (h + HHMM). */
function blocoDoLink(params) {
  const dia = params.get("dia"), id = params.get("id");
  return /^\d{4}-\d{2}-\d{2}$/.test(dia || "") && /^h\d{4}$/.test(id || "") ? { dia, id } : null;
}
/* Abre o que o link pediu. Espera os dados (o pedido fica guardado ate PV.pronto). Com acao, o aviso que tocou
   para: o "visto" so vale se a tarefa ainda tem o mesmo quando e ninguem respondeu (adiada em outro lugar = nada). */
function abrirPedido(ped) {
  if (!ped || !ped.id) return;
  if (!PV.pronto) { Nativo.itemDoEndereco = ped; return; }
  if (folhaAtual) fecharFolhaDoPedido();
  const it = acharItem(ped.id);
  if (!it) { navegar("hoje"); brinde("Essa tarefa não está mais aqui."); return; }
  if (ped.acao && ped.q && it.quando === ped.q && !PV.respostas.has(ped.id + "@" + ped.q)) {
    Banco.resposta({ item: ped.id, quando: ped.q, resposta: "visto" });
    pararNoAparelho(ped.id + "@" + ped.q);
  }
  /* o fim do timer: gasta a copia da pagina, senao o relogio dela abre o Tempo! de novo. So se for o mesmo timer (mesma
     tarefa, mesmo passo) e ja vencido: um link velho nao para o timer que ele religou depois */
  const t = PV.cfg && PV.cfg.timer;
  const meu = ped.acao === "fim-timer" && !!t && t.item === ped.id && (t.sub || null) === (ped.sub || null) && t.fim <= agora();
  if (meu) { tempoPendente = null; pararTimer(); }
  /* o link de um passo antigo (sub, de um aviso ou timer do 4.2): desde o 4.3 o passo e uma tarefa. Abre a ficha do passo
     convertido, ou a da tarefa (idDoPassoAntigo, passos.js) */
  if (ped.sub) { abrirEdicao(idDoPassoAntigo(ped.id, ped.sub)); return; }
  if (ped.acao && it.feitoEm) { abrirEdicao(ped.id); return; }  // ja concluida: nem Agora, nem Quando, nem "terminou?"
  if (ped.acao === "agora") abrirAgora(ped.id);
  else if (ped.acao === "quando") abrirQuando(ped.id);
  else if (ped.acao === "fim-timer") abrirTempo({ item: ped.id, sub: null, titulo: meu && t.titulo ? String(t.titulo) : it.titulo });
  else abrirEdicao(ped.id);
}
/* A tarefa do link abre no lugar da folha de cima. O link #item= seguido com a pagina aberta empilhou a entrada dele
   (sem o pv da folha) por cima da folha: ela sai junto com a da folha, num passo so (history.go(-2), como o
   fecharTodasAsFolhas). Dois history.back() seguidos o Chromium nao garante como duas voltas, e a que sobrasse viraria
   um voltar morto depois. O link do app (planodevoo://) nao empilha nada: a entrada atual e a da folha, e o fecharFolha
   volta so ela. Com uma volta nossa no ar o historico ainda nao diz onde esta, entao nada a mais (e o #item= nem chega
   aqui nessa hora: o enderecoMudou volta sem ler o endereco). */
function fecharFolhaDoPedido() {
  const f = folhaAtual;
  const porCima = !voltasNoAr && !!f.empilhou && !(history.state && history.state.pv === pilhaDeFolhas.length);
  if (!porCima) return fecharFolha();
  voltarNoHistorico(esquecerEscritaDa(f) ? 1 : 2);  // antes do aoFechar dela, como no tirarDoTopo
  tirarDoTopo(true);
  desenhar();
  if (!folhaAtual && typeof abrirTempoPendente === "function") abrirTempoPendente();  // como no fecharFolha
}
function lerItemDoEndereco() {
  const ped = pedidoDoEndereco(location.hash);
  if (!ped) return false;
  Nativo.itemDoEndereco = ped;
  escreverNoHistorico(acertarEndereco);  // o endereco volta a dizer a aba, e a entrada guarda o estado que tinha
  abrirItemDoEndereco();
  return true;
}
function abrirItemDoEndereco() {
  const ped = Nativo.itemDoEndereco;
  if (!ped || !PV.pronto || PV.precisaEntrar) return;
  Nativo.itemDoEndereco = null;
  abrirPedido(ped);
}
/* Sobra da versao 1.0: print compartilhado sem internet que ainda espera para subir. Na 1.1 quem
   cuida disso e a fila do Android; isto so termina o que ficou. */
async function lerArquivoDoCelular(caminho) {
  const r = await fetch(window.Capacitor.convertFileSrc("file://" + caminho));
  if (!r.ok) throw new Error("arquivo sumiu");
  return r.blob();
}
function lerFotosPendentes() { try { return JSON.parse(localStorage.getItem(FOTOS_PENDENTES) || "[]"); } catch (e) { return []; } }
let subindoFotos = false;
async function subirFotosPendentes() {
  if (subindoFotos || !PV.pronto || !Cap.fotos) return;
  subindoFotos = true;
  try {
    for (const p of lerFotosPendentes()) {
      const tirar = () => { try { localStorage.setItem(FOTOS_PENDENTES, JSON.stringify(lerFotosPendentes().filter(x => !(x.item === p.item && x.caminho === p.caminho)))); } catch (e) { /* sem espaco */ } };
      const it = PV.itens.get(p.item);
      if (!it) { tirar(); continue; }  // item apagado ou concluido antes de a foto subir
      let blob;
      try { blob = await lerArquivoDoCelular(p.caminho); } catch (e) { tirar(); continue; }
      let r;
      try { r = await Cap.fotos.upload(blob); } catch (e) { break; }  // ainda sem rede: tenta na proxima
      it.fotos = (it.fotos || []).concat(r.id);
      Banco.item(it);
      tirar();
    }
  } finally { subindoFotos = false; }
}

/* ---------- ajustes do celular: sem eles o lembrete nao toca com o app fechado ---------- */
function blocoAjustesDoCelular() {
  const e = Nativo.estado;
  if (!Nativo.P || !e || PV.precisaEntrar) return "";
  const falta = [];
  if (!e.notificacoes) falta.push(["Permitir avisos", "nativo-notificacoes", "", "sem isso nenhum lembrete aparece"]);
  if (!e.alarmesExatos) falta.push(["Permitir alarmes na hora certa", "nativo-ajuste", "alarmes", "sem isso o aviso pode atrasar alguns minutos"]);
  if (!e.bateriaLivre) falta.push(["Tirar a economia de bateria", "nativo-ajuste", "bateria", "sem isso o celular pode calar o app quando está bloqueado"]);
  if (e.canalAvisos === false) falta.push(["Ligar o canal dos avisos", "nativo-ajuste", "canal", "os avisos insistentes estão desligados nas notificações: sem isso eles não aparecem nem tocam"]);
  if (e.silencioTotal) falta.push(["Ver o Não Perturbe", "nativo-ajuste", "naoperturbe", "o Silêncio total está ligado: nele, nem despertador toca"]);
  else if (e.alarmesNoNaoPerturbe === false) falta.push(["Permitir alarmes", "nativo-ajuste", "naoperturbe", "o Não Perturbe está ligado e bloqueia alarmes: os avisos não vão tocar"]);
  if (!falta.length) return "";
  let dispensado = 0; try { dispensado = Number(localStorage.getItem(DISPENSA_AJUSTES) || 0); } catch (x) { dispensado = 0; }
  const essencial = !e.notificacoes || e.canalAvisos === false;
  if (!essencial && Date.now() - dispensado < 7 * 86400000) return "";  // avisos sao essenciais: esses nunca somem
  const samsung = /samsung/i.test(e.fabricante || "") ? `<p class="sub">No Samsung, confira também: Configurações &gt; Aplicativos &gt; Plano de Voo &gt; Bateria &gt; <b>Sem restrições</b>.</p>` : "";
  return `<div class="aviso" style="flex-direction:column;align-items:stretch;gap:8px"><span style="display:flex;justify-content:space-between;align-items:center"><b>Para os lembretes tocarem com o app fechado</b>${ajuda("celular")}</span>
    ${falta.map(([rot, acao, qual, porque]) => `<span style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="sub" style="margin:0">${porque}</span><button class="bt" data-acao="${acao}" data-qual="${qual}">${rot}</button></span>`).join("")}
    ${samsung}
    <p class="sub">Para ver os botões com a tela bloqueada, deixe as notificações dela em modo detalhado.</p>
    <span style="text-align:right"><button class="bt" data-acao="nativo-ajuste" data-qual="telabloqueada">Ver notificações</button></span>
    <p class="sub">Se você usar “Forçar parada” nas configurações, os avisos só voltam quando abrir o app.</p>
    ${!essencial ? '<span style="text-align:right"><button class="bt" data-acao="nativo-dispensar">Agora não</button></span>' : ""}</div>`;
}
const ACOES_NATIVAS = {
  async "nativo-notificacoes"() { try { Nativo.estado = await Nativo.P.pedirNotificacoes(); } catch (e) { /* recusou */ } desenhar(); },
  "nativo-ajuste"(d) { Nativo.P.abrirAjuste({ qual: d.qual }).catch(() => brinde("Não consegui abrir os ajustes do celular.")); },
  "nativo-dispensar"() { try { localStorage.setItem(DISPENSA_AJUSTES, String(Date.now())); } catch (e) { /* sem armazenamento */ } desenhar(); },
};

"use strict";
/* O recado de cada gravacao: de onde veio (app ou site), de qual aparelho e, se ligado, de qual lugar.
   Vai como cabecalho do pedido (x-pv-origem, x-pv-aparelho, x-pv-lugar, ver nuvem.js) e o banco o
   anota no historico.

   Regras:
   - o recado sai NA HORA, com o que ja se sabe: salvar nunca espera a posicao;
   - a posicao e pedida por fora, no maximo uma vez por minuto e nunca duas ao mesmo tempo, e so vale
     ate 15 min; fica guardada no aparelho (pv:lugar) para a proxima abertura;
   - ela e pedida na gravacao e tambem de antemao, ao abrir e ao voltar para a pagina (aquecerLugar),
     mas o primeiro aviso de permissao vem sempre na primeira gravacao, nunca ao abrir;
   - o aparelho que negou nao e mais perguntado sozinho: so o ligar do Registro tenta de novo
     (pedirPosicao(true)). A permissao e pedida pelo sistema uma vez so;
   - cfg["registro.lugar"] === false desliga o lugar (nem manda, nem pede); qualquer outro valor liga;
   - o aparelho e um id de 8 letras criado uma vez por instalacao (pv:aparelho). No app, vale o id do
     Android, entregue pela sessao (nativo.js). */

const CHAVE_APARELHO = "pv:aparelho", CHAVE_LUGAR = "pv:lugar";
const LUGAR_VALE = 15 * 60000, LUGAR_INTERVALO = 60000;
const OPCOES_DO_LUGAR = { enableHighAccuracy: false, maximumAge: 300000, timeout: 20000 };
const APARELHO_VALIDO = /^[0-9a-z]{4,40}$/;
const Lugar = { aparelho: "", pos: null, pedindo: false, pedidoEm: 0, negado: false };
let posicaoNoAr = null;  // o pedido em andamento: quem pede de novo espera o mesmo

function lerDoAparelho(k) {
  try { return typeof localStorage !== "undefined" && localStorage ? localStorage.getItem(k) : null; } catch (e) { return null; }
}
function gravarNoAparelho(k, v) {
  try { if (typeof localStorage !== "undefined" && localStorage) localStorage.setItem(k, v); } catch (e) { /* sem armazenamento: vale so nesta pagina */ }
}

function origemDaPagina() { return pluginDoApp() ? "app" : "site"; }

function idDoAparelho() {
  if (Lugar.aparelho) return Lugar.aparelho;
  const guardado = lerDoAparelho(CHAVE_APARELHO);
  if (typeof guardado === "string" && APARELHO_VALIDO.test(guardado)) return (Lugar.aparelho = guardado);
  let id = "";
  while (id.length < 8) id += Math.random().toString(36).slice(2);
  Lugar.aparelho = id.slice(0, 8);
  gravarNoAparelho(CHAVE_APARELHO, Lugar.aparelho);
  return Lugar.aparelho;
}
/* O id que o Android guardou (prefs pv_nuvem, chave aparelho): no app, ele vale para a pagina tambem. */
function guardarAparelho(id) {
  if (typeof id !== "string" || !APARELHO_VALIDO.test(id)) return;
  Lugar.aparelho = id;
  gravarNoAparelho(CHAVE_APARELHO, id);
}

function lugarLigado() { return !(PV.cfg && PV.cfg["registro.lugar"] === false); }

const numeroFinito = v => typeof v === "number" && isFinite(v);
function posicaoGuardada() {
  try {
    const p = JSON.parse(lerDoAparelho(CHAVE_LUGAR) || "null");
    return p && [p.lat, p.lon, p.precisao, p.em].every(numeroFinito) ? { lat: p.lat, lon: p.lon, precisao: p.precisao, em: p.em } : null;
  } catch (e) { return null; }
}

/* Pede a posicao sem segurar ninguem. Sempre se resolve (nunca rejeita). forcar: o "ligar" do Registro,
   que ignora o minuto de espera e tenta de novo no aparelho que negou, mas nunca abre um segundo pedido
   com um no ar. */
function pedirPosicao(forcar) {
  try {
    if (Lugar.pedindo) return posicaoNoAr || Promise.resolve();
    if (!lugarLigado() || (!forcar && (Lugar.negado || Math.abs(agora() - Lugar.pedidoEm) < LUGAR_INTERVALO))) return Promise.resolve();
    const geo = typeof navigator !== "undefined" && navigator ? navigator.geolocation : null;
    if (!geo || typeof geo.getCurrentPosition !== "function") return Promise.resolve();
    let fim, acabou = false, vigia = null;
    const promessa = new Promise(ok => { fim = ok; });
    const terminar = () => {
      if (acabou) return;
      acabou = true;
      if (vigia !== null && typeof clearTimeout === "function") clearTimeout(vigia);
      Lugar.pedindo = false;
      if (posicaoNoAr === promessa) posicaoNoAr = null;
      fim();
    };
    const chegou = p => {
      try {
        const c = p && p.coords;
        if (c && numeroFinito(c.latitude) && numeroFinito(c.longitude)) {
          Lugar.pos = { lat: c.latitude, lon: c.longitude, precisao: numeroFinito(c.accuracy) ? c.accuracy : 0, em: agora() };
          Lugar.negado = false;
          gravarNoAparelho(CHAVE_LUGAR, JSON.stringify(Lugar.pos));
        }
      } catch (e) { /* posicao estranha: fica a que havia */ }
      terminar();
    };
    const falhou = e => { if (e && e.code === 1) Lugar.negado = true; terminar(); };
    Lugar.pedindo = true;
    Lugar.pedidoEm = agora();
    posicaoNoAr = promessa;
    /* o timeout das opcoes so conta depois da permissao: um aviso de permissao esquecido (ou um WebView
       que nunca o mostra) prenderia a trava para sempre */
    if (typeof setTimeout === "function") {
      vigia = setTimeout(terminar, LUGAR_INTERVALO);
      if (vigia && vigia.unref) vigia.unref();  // no teste (Node) nao segura o programa aberto
    }
    try { geo.getCurrentPosition(chegou, falhou, Object.assign({}, OPCOES_DO_LUGAR)); } catch (e) { terminar(); }
    return promessa;
  } catch (e) {
    return Promise.resolve();
  }
}

/* Ao abrir a pagina e ao voltar para ela: pede a posicao de antemao, para a primeira mudanca da sessao
   ja sair com lugar. So quando este aparelho ja deu uma posicao antes (pv:lugar) ou a permissao ja esta
   concedida: o primeiro aviso de permissao continua vindo na primeira gravacao. Nunca espera nada. */
function aquecerLugar() {
  try {
    const pode = () => PV.pronto && lugarLigado() && !Lugar.negado;  // pronto: o cfg (lugar ligado ou nao) ja chegou
    if (!pode()) return;
    if (posicaoGuardada()) { pedirPosicao(); return; }
    const perm = typeof navigator !== "undefined" && navigator ? navigator.permissions : null;
    if (!perm || typeof perm.query !== "function") return;
    Promise.resolve(perm.query({ name: "geolocation" }))
      .then(s => { if (s && s.state === "granted" && pode()) pedirPosicao(); })
      .catch(() => { /* navegador que nao sabe responder: a gravacao pede */ });
  } catch (e) { /* idem */ }
}

/* "lat,lon,precisao": 5 casas (cerca de 1 m) e a precisao em metros inteiros. */
const lugarParaRecado = p => p.lat.toFixed(5) + "," + p.lon.toFixed(5) + "," + Math.round(p.precisao);

/* O recado desta gravacao, com o que ja se sabe. Nunca falha e nunca espera. */
function recadoAgora() {
  const rec = { origem: "site", aparelho: "", lugar: "" };
  try { rec.origem = origemDaPagina(); } catch (e) { /* fica site */ }
  try { rec.aparelho = idDoAparelho(); } catch (e) { /* sem aparelho */ }
  try {
    if (lugarLigado()) {
      if (!Lugar.pos) Lugar.pos = posicaoGuardada();
      const p = Lugar.pos;
      if (p && [p.lat, p.lon, p.precisao, p.em].every(numeroFinito) && Math.abs(agora() - p.em) <= LUGAR_VALE) rec.lugar = lugarParaRecado(p);
      pedirPosicao();  // para a proxima: esta gravacao nao espera (e o aparelho que negou nao e perguntado de novo)
    }
  } catch (e) { rec.lugar = ""; }
  return rec;
}

"use strict";
/* O banco na nuvem (Supabase). Mesma interface do Banco antigo (que morava dentro do Claude):
   ligar, item, apagarItem, plano, apagarPlano, processo, apagarProcesso, cfg, buscarArquivo, existeItem,
   gravarItem; e as leituras do registro (historico, primeiraVezDoAparelho), que so leem.

   Regras:
   - tudo o que vem do banco passa por copia(): os dados chegam congelados;
   - toda mudanca aparece na hora na tela e entra numa FILA guardada no aparelho; a fila sobe em
     ordem e, sem internet, espera a rede voltar (sobrevive a fechar o app);
   - duas mudancas do mesmo item na fila viram uma (vale a mais nova);
   - tarefa nunca e trocada as cegas: o que chega e o que ja esta aqui passam por juntarItem
     (avisos.js), igual ao que o banco faz. Depois de subir, a pagina adota o que o banco guardou;
   - respostas aos lembretes so se acrescentam; planos, processos e tipos de aviso valem pela gravacao mais nova.
     O banco ainda recusa, SEM dar erro, um rascunho por cima de um plano que ja decolou. */

const CHAVE_FILA = "pv:fila", CHAVE_CACHE = "pv:cache";
const SEM_CONEXAO = "Sem conexão. Mostrando o que estava guardado neste aparelho.";
const VALIDADE_DOS_DADOS = 30000;  // depois disso, o que veio do banco nao serve de prova para calar um aviso

/* A pagina altera as tarefas no lugar; para saber o que mudou de proposito, guarda-se a parte como
   cada uma estava (retrato). Serve aos dois bancos: o da nuvem e o local. */
function criarRetratos() {
  const m = new Map();
  return {
    guardar(it) { m.set(it.id, { id: it.id, quando: it.quando, feitoEm: it.feitoEm, lista: it.lista }); },
    limpar() { m.clear(); },
    /* marca as mudancas em `it`; devolve o lembrete que terminou ({ item, quando }) ou null */
    antesDeGravar(it, porAdiar) {
      const antes = m.get(it.id) || null, t = agora();
      marcarMudancas(antes, it, t, porAdiar);
      this.guardar(it);
      return this.semRegistro(encerraLembrete(antes, it, t));
    },
    antesDeApagar(id) {
      const antes = m.get(id) || null;
      m.delete(id);
      return this.semRegistro(encerraLembrete(antes, null, agora()));
    },
    semRegistro(fim) { return fim && !PV.respostas.has(chaveDoLembrete(fim)) ? fim : null; },
  };
}
/* A hora da mudanca, sempre depois da versao que ela substitui: se o relogio do outro aparelho estava
   adiantado, o banco recusaria esta mudanca sem avisar. */
const depoisDe = anterior => Math.max(agora(), (anterior || 0) + 1);
const novaResposta = (dono, r) => Object.assign({ id: "pg-" + novoId(), dono, ate: null, aplicar: false, em: agora() }, r);
/* O recado da mudanca (lugar.js) vai nos cabecalhos do pedido; o banco o anota no historico. Valor vazio
   ou estranho fica de fora: um cabecalho que o navegador recusasse travaria a fila. */
function comRecado(consulta, rec) {
  if (!consulta || typeof consulta.setHeader !== "function" || !rec) return consulta;
  let q = consulta;
  for (const [nome, valor] of [["x-pv-origem", rec.origem], ["x-pv-aparelho", rec.aparelho], ["x-pv-lugar", rec.lugar]]) {
    if (typeof valor === "string" && /^[\x21-\x7e]{1,100}$/.test(valor)) q = q.setHeader(nome, valor) || q;
  }
  return q;
}

function criarBanco(cliente, guarda, opcoes) {
  opcoes = opcoes || {};
  let avisar = () => {}, dono = null, enviando = false, novaTentativa = null, canal = null;
  let sondouPausa = false, leiturasBoas = 0;  // a sonda do banco pausado: uma vez por sequencia de falhas
  let doAparelho = [];  // respostas dadas na notificacao e ainda na fila do Android
  const retratos = criarRetratos();
  const primeiras = new Map();  // aparelho -> promessa do menor id dele no registro (uma leitura por sessao)
  /* O que mudou ENQUANTO o banco era lido: a resposta dele ja chega velha e nao pode apagar isso.
     O que mudou antes nao conta: uma mudanca recusada tem de dar lugar ao que esta no banco. */
  const toques = new Map();
  let nToques = 0;
  const tocar = chaveDoQue => toques.set(chaveDoQue, ++nToques);
  /* Quem cuida do login: no PC/navegador, a propria biblioteca; no app Android, o Android
     (opcoes.sessao, ver nativo.js) - ai cliente.auth nem pode ser tocado. */
  const sessao = opcoes.sessao || {
    async obter() {
      const s = (await cliente.auth.getSession()).data.session;
      return s ? { usuario: s.user.id, email: s.user.email || "" } : null;
    },
    async enviarCodigo(email) {
      const r = await cliente.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });  // conta nova so pelo agente
      if (r.error) throw r.error;
    },
    async confirmarCodigo(email, codigo) {
      const r = await cliente.auth.verifyOtp({ email, token: codigo, type: "email" });
      if (r.error) throw r.error;
    },
    async sair() { await cliente.auth.signOut({ scope: "local" }); },  // "deste aparelho": o celular continua logado
  };
  /* No app, o ao vivo precisa do login do celular: a biblioteca (2.45) nao repassa o accessToken a ele
     e, com a chave anonima, o banco nao manda evento nenhum (achado da revisao de 28/11). */
  let relogioAoVivo = null;
  function perdeuSessao() { PV.precisaEntrar = true; PV.pronto = false; PV.frescoEm = 0; avisar(); }
  async function autenticarAoVivo() {
    if (!sessao.token || !cliente.realtime) return true;
    try { cliente.realtime.setAuth(await sessao.token()); return true; }
    catch (e) { if (e && e.semSessao) { perdeuSessao(); return false; } suspeitarDePausa(); return true; }  // sem rede: segue com o que tem
  }
  /* Banco de pessoa que falhou (leitura, ou o token no Android): confere, sem esperar nem travar nada, se o banco
     gratis foi pausado. Uma vez por sequencia de falhas (a proxima leitura boa zera). So troca um aviso de "sem
     conexao" ou nenhum: nao passa por cima de outro aviso, nem de uma leitura boa que chegou enquanto a sonda ia. */
  function suspeitarDePausa() {
    if (sondouPausa || typeof conexaoDePessoa !== "function" || !conexaoDePessoa()) return;  // (os testes soltos do nuvem.js nao carregam o conexao.js)
    sondouPausa = true;
    const boas = leiturasBoas, c = Conexao.atual;
    conferirPausa(c.url, c.chave).then(pausado => {
      if (!pausado || boas !== leiturasBoas || (PV.erro && PV.erro !== SEM_CONEXAO)) return;
      PV.erro = TEXTO_PAUSADO;
      avisar();
    });
  }
  const ler = (k, padrao) => { try { const v = guarda.getItem(k); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; } };
  const gravar = (k, v) => { try { guarda.setItem(k, JSON.stringify(v)); } catch (e) { /* aparelho sem espaco: segue na memoria */ } };
  /* A fila mora no aparelho e e relida antes de cada mudanca: duas janelas abertas nao apagam
     a fila uma da outra (achado da revisao de 28/11/2026). */
  const lerFila = () => ler(CHAVE_FILA, []);
  const gravarFila = f => { gravar(CHAVE_FILA, f); PV.pendentes = f.length; };
  const chave = op => op.tabela + ":" + op.id;
  /* o nome do que a operacao mudou, em `toques` (a configuracao nao tem) */
  const toqueDe = op => ({ itens: "i:" + op.id, planos: "p:" + op.id, processos: "pr:" + op.id, tipos_aviso: "t:" + op.id,
    respostas: op.tabela === "respostas" ? "r:" + chaveDoLembrete(op.dados) : "" })[op.tabela];
  const pendente = (tabela, id) => lerFila().some(op => op.tabela === tabela && op.id === id);

  function salvarCache() {
    gravar(CHAVE_CACHE, { dono, itens: [...PV.itens.values()], planos: [...PV.planos.values()], processos: [...PV.processos.values()], cfg: PV.cfg,
      tipos: [...PV.tipos], respostas: [...PV.respostas.values()].filter(x => PV.itens.has(x.item)) });
  }
  /* poe na tela uma versao que NAO e mudanca desta pagina (veio do banco, do cache ou da notificacao) */
  function adotar(it) {
    let x = it;
    for (const resp of doAparelho) if (resp.item === x.id) x = aplicarRespostaLocal(x, resp);
    retratos.guardar(x);
    if (ficaNaMemoria(x)) PV.itens.set(x.id, x); else PV.itens.delete(x.id);
    PV.arquivo = PV.arquivo.map(i => (i.id === x.id ? x : i));
  }
  function porResposta(linha) {
    const k = chaveDoLembrete(linha);
    if (!PV.respostas.has(k)) PV.respostas.set(k, linha);
  }
  function porTipo(id, dados) {
    const atual = PV.tipos.get(id);
    if (!atual || (atual.mudado || 0) <= (dados.mudado || 0)) PV.tipos.set(id, copia(dados));
  }
  /* aplica a fila sobre o que veio do banco: o que este aparelho mudou e ainda nao subiu vale */
  function aplicarFila() {
    for (const op of lerFila()) {
      if (op.tabela === "config") { PV.cfg = Object.assign({}, PV.cfg, copia(op.dados)); continue; }
      if (op.tabela === "respostas") { porResposta(op.dados); continue; }
      if (op.tabela === "tipos_aviso") { porTipo(op.id, op.dados); continue; }
      if (op.tabela === "planos") { if (op.apagar) PV.planos.delete(op.id); else PV.planos.set(op.id, copia(op.dados)); continue; }
      if (op.tabela === "processos") { if (op.apagar) PV.processos.delete(op.id); else PV.processos.set(op.id, copia(op.dados)); continue; }
      if (op.apagar) { PV.itens.delete(op.id); continue; }
      const doBanco = PV.itens.get(op.id);
      adotar(doBanco ? juntarItem(doBanco, op.dados) : copia(op.dados));
    }
    for (const resp of doAparelho) porResposta(resp);
  }
  function enfileirar(op) {
    op.uid = novoId();
    op.rec = recadoAgora();  // quem e onde, desta hora: sem internet, sobe depois com o recado de agora
    const fila = lerFila().filter(o => chave(o) !== chave(op));
    fila.push(op);
    gravarFila(fila);
    salvarCache();
    enviar();
  }
  /* 4xx que nao e falta de login, tempo esgotado nem excesso de pedidos: tentar de novo nao adianta. */
  function permanente(r) {
    const e = r && r.error;
    if (!e) return false;
    const st = Number(r.status || e.status || e.statusCode || (/^\d{3}$/.test(String(e.code)) ? e.code : 0));
    return st >= 400 && st < 500 && ![401, 403, 408, 429].includes(st);
  }
  async function executar(op) {
    // mudanca que entrou na fila antes do recado existir: sobe com origem e aparelho, sem lugar
    const rec = op.rec || { origem: origemDaPagina(), aparelho: idDoAparelho(), lugar: "" };
    if (op.tabela === "config") return comRecado(cliente.from("config").upsert({ dono, dados: op.dados }), rec);
    if (op.tabela === "respostas") return comRecado(cliente.from("respostas").upsert(op.dados, { onConflict: "id", ignoreDuplicates: true }), rec);
    if (op.apagar) return comRecado(cliente.from(op.tabela).delete(), rec).eq("id", op.id);
    const linha = { id: op.id, dono, dados: op.dados, mudado: new Date(op.dados.mudado || Date.now()).toISOString() };
    if (op.tabela === "tipos_aviso") return comRecado(cliente.from("tipos_aviso").upsert(linha, { onConflict: "dono,id" }), rec);
    if (op.tabela !== "itens") return comRecado(cliente.from(op.tabela).upsert(linha), rec);
    linha.lista = op.dados.lista;
    linha.formato = 2;  // avisa o banco que esta gravacao traz as marcas
    if (op.soSeNovo) return comRecado(cliente.from("itens").upsert(linha, { onConflict: "id", ignoreDuplicates: true }), rec).select("dados");
    return comRecado(cliente.from("itens").upsert(linha), rec).select("dados");
  }
  /* O banco pode ter juntado a tarefa com uma resposta ou com outro aparelho: mostra o que ficou la. */
  async function adotarOGravado(id, linhas, soSeNovo) {
    if (pendente("itens", id)) return;  // mudou de novo: a versao nova sobe na vez dela
    const jaExistia = !!soSeNovo && !(linhas && linhas.length);
    if (!linhas || !linhas.length) {    // nada mudou no banco (ele nao devolve a linha): busca
      let busca;
      try { busca = await cliente.from("itens").select("id,dados").eq("id", id).limit(1); } catch (e) { return; }
      if (busca.error || !busca.data || !busca.data.length || pendente("itens", id)) return;
      linhas = busca.data;
    }
    const daqui = PV.itens.get(id), gravado = copia(linhas[0].dados);
    // ja existia (so se cria se for novo): vale o do banco, mesmo sendo mais velho que o daqui
    const x = daqui && !jaExistia ? juntarItem(daqui, gravado) : gravado, antes = JSON.stringify(daqui);
    if (!daqui && ficaNaMemoria(x)) return;  // saiu da tela no meio do caminho: nao traz de volta
    adotar(x);
    tocar("i:" + id);
    if (JSON.stringify(PV.itens.get(id)) !== antes) { salvarCache(); avisar(); }
  }
  /* O rascunho pode ter sido recusado em silencio (o plano ja decolou em outro aparelho): le o plano
     de novo e mostra o que esta no banco. */
  async function adotarPlanoGravado(id) {
    if (pendente("planos", id)) return;
    let busca;
    try { busca = await cliente.from("planos").select("id,dados").eq("id", id).limit(1); } catch (e) { return; }
    const daqui = PV.planos.get(id);
    if (busca.error || !busca.data || !busca.data.length || !daqui || pendente("planos", id)) return;
    const gravado = copia(busca.data[0].dados);
    // mesmo estado e nao mais nova: nada foi recusado (ou chegou outra versao ao vivo, mais nova que esta leitura)
    if (gravado.estado === daqui.estado && (gravado.mudado || 0) <= (daqui.mudado || 0)) return;
    PV.planos.set(id, gravado);
    tocar("p:" + id);
    salvarCache();
    avisar();
  }
  async function enviar() {
    if (enviando || !dono) return;
    enviando = true;
    try {
      for (;;) {
        const op = lerFila()[0];
        if (!op) break;
        let r;
        try { r = await executar(op); } catch (e) { r = { error: e }; }
        if (permanente(r)) {
          PV.erro = "Uma mudança não foi salva e foi descartada (" + String(r.error.message || "recusada pelo banco").slice(0, 80) + "). As outras seguiram.";
          gravarFila(lerFila().filter(o => o.uid !== op.uid));
          continue;
        }
        if (r && r.error) {
          PV.frescoEm = 0;
          if (!novaTentativa) novaTentativa = setTimeout(() => { novaTentativa = null; enviar(); }, opcoes.espera || 20000);
          if (novaTentativa && novaTentativa.unref) novaTentativa.unref();  // no teste (Node) nao segura o programa aberto
          break;
        }
        gravarFila(lerFila().filter(o => o.uid !== op.uid));  // se o mesmo item mudou de novo no meio, a versao nova fica
        // saiu da fila agora: uma leitura que ja tinha comecado traz a versao de antes e nao pode desfazer isto
        if (toqueDe(op)) tocar(toqueDe(op));
        if (op.tabela === "itens" && !op.apagar) await adotarOGravado(op.id, r && r.data, op.soSeNovo);
        if (op.tabela === "planos" && !op.apagar && op.dados.estado === "rascunho") await adotarPlanoGravado(op.id);
      }
    } finally {
      enviando = false;
      const antes = PV.pendentes;
      PV.pendentes = lerFila().length;
      if (antes !== PV.pendentes || PV.erro) avisar();
    }
  }
  function aoVivo(tabela, evento) {
    const mapa = tabela === "itens" ? PV.itens : tabela === "processos" ? PV.processos : PV.planos;
    if (tabela === "config") {
      if (evento.new) {  // o que este aparelho mudou e ainda nao subiu vale por cima do que chegou
        const op = lerFila().find(o => o.tabela === "config" && o.id === dono);
        PV.cfg = Object.assign({}, copia(evento.new.dados || {}), op ? copia(op.dados) : {});
        avisar();
      }
      return;
    }
    const id = (evento.new && evento.new.id) || (evento.old && evento.old.id);
    if (!id) return;
    if (tabela === "respostas") { if (evento.new && evento.new.item) { porResposta(copia(evento.new)); tocar("r:" + chaveDoLembrete(evento.new)); salvarCache(); avisar(); } return; }
    if (tabela === "tipos_aviso") { if (evento.new && evento.new.dados) { porTipo(id, evento.new.dados); tocar("t:" + id); salvarCache(); avisar(); } return; }
    const naFila = pendente(tabela, id), atual = mapa.get(id);
    if (naFila && (tabela !== "itens" || evento.eventType === "DELETE" || !atual)) return;
    tocar((tabela === "itens" ? "i:" : tabela === "processos" ? "pr:" : "p:") + id);
    if (evento.eventType === "DELETE") { mapa.delete(id); avisar(); return; }
    const novo = copia(evento.new.dados);
    if (tabela === "itens") {
      // no empate, vale o que esta na fila daqui; sem fila, vale o banco
      adotar(!atual ? novo : naFila ? juntarItem(novo, atual) : juntarItem(atual, novo));
    } else {
      if (atual && (atual.mudado || 0) > (novo.mudado || 0)) return;
      mapa.set(id, novo);
    }
    salvarCache();
    avisar();
  }
  function escutar() {
    if (!cliente.channel) return;
    canal = cliente.channel("plano-de-voo");
    for (const tabela of ["itens", "planos", "processos", "config", "tipos_aviso", "respostas"]) {
      canal.on("postgres_changes", { event: "*", schema: "public", table: tabela, filter: "dono=eq." + dono }, ev => aoVivo(tabela, ev));
    }
    canal.subscribe();
  }
  async function recarregar() {
    const marco = nToques, mexeu = oQue => (toques.get(oQue) || 0) > marco;
    const [a, b, pr, c, t, resp, dosPlanos, feitas] = await Promise.all([
      cliente.from("itens").select("id,dados").in("lista", ATIVAS).limit(1000),
      cliente.from("planos").select("id,dados").order("mudado", { ascending: false }).limit(1000),
      cliente.from("processos").select("id,dados").order("mudado", { ascending: false }).limit(1000),
      cliente.from("config").select("dados").maybeSingle(),
      cliente.from("tipos_aviso").select("id,dados").limit(300),
      cliente.from("respostas").select("id,item,quando,resposta,ate,aplicar,em").order("em", { ascending: false }).limit(1000),
      // separadas da primeira: frescoEm depende de a leitura das listas ativas vir inteira
      cliente.from("itens").select("id,dados").in("lista", ["passo", "origem"]).order("mudado", { ascending: false }).limit(1000),
      cliente.from("itens").select("id,dados").eq("lista", "feito").not("dados->>plano", "is", null).order("mudado", { ascending: false }).limit(1000),
    ]);
    /* os processos ficam fora da conta: a tabela que falta (ou falha) nao pode fazer o app parecer sem internet */
    if ([a, b, c, t, resp, dosPlanos, feitas].some(x => x.error)) {
      PV.frescoEm = 0;
      if (!PV.pronto && PV.erro !== TEXTO_PAUSADO) PV.erro = SEM_CONEXAO;  // ja dito "pausado": nao volta atras
      avisar();
      suspeitarDePausa();
      return false;
    }
    const aqui = PV.itens, planosDaqui = PV.planos, processosDaqui = PV.processos, tiposDaqui = PV.tipos, respostasDaqui = PV.respostas;
    PV.itens = new Map();
    for (const l of [...a.data, ...dosPlanos.data, ...feitas.data]) {
      const x = copia(l.dados);
      // mudou de lista entre uma leitura e outra: veio duas vezes
      if (!mexeu("i:" + l.id)) adotar(PV.itens.has(l.id) ? juntarItem(PV.itens.get(l.id), x) : x);
      else if (aqui.has(l.id)) adotar(juntarItem(x, aqui.get(l.id)));
    }
    for (const [id, it] of aqui) if (mexeu("i:" + id) && !PV.itens.has(id)) PV.itens.set(id, it);
    PV.planos = new Map();
    for (const l of b.data) {
      const daqui = planosDaqui.get(l.id);
      if (!mexeu("p:" + l.id)) PV.planos.set(l.id, copia(l.dados));
      else if (daqui) PV.planos.set(l.id, (daqui.mudado || 0) >= (l.dados.mudado || 0) ? daqui : copia(l.dados));
    }
    for (const [id, p] of planosDaqui) if (mexeu("p:" + id) && !PV.planos.has(id)) PV.planos.set(id, p);
    if (pr.error) console.warn("Plano de Voo: nao consegui ler os processos; ficam os que ja estavam na tela.", pr.error.message || pr.error);
    else {
      PV.processos = new Map();
      for (const l of pr.data) {
        const daqui = processosDaqui.get(l.id);
        if (!mexeu("pr:" + l.id)) PV.processos.set(l.id, copia(l.dados));
        else if (daqui) PV.processos.set(l.id, (daqui.mudado || 0) >= (l.dados.mudado || 0) ? daqui : copia(l.dados));
      }
      for (const [id, p] of processosDaqui) if (mexeu("pr:" + id) && !PV.processos.has(id)) PV.processos.set(id, p);
    }
    PV.cfg = c.data ? copia(c.data.dados) : {};
    PV.tipos = new Map();
    for (const l of t.data) porTipo(l.id, l.dados);
    for (const [id, dados] of tiposDaqui) if (mexeu("t:" + id)) porTipo(id, dados);
    PV.respostas = new Map();
    for (const [k, linha] of respostasDaqui) if (mexeu("r:" + k)) porResposta(linha);
    for (const l of resp.data) porResposta(copia(l));  // da mais nova para a mais velha: fica a mais nova
    aplicarFila();
    PV.frescoEm = a.data.length < 1000 ? agora() : 0;  // lista cortada nao prova que uma tarefa sumiu
    PV.leuEm = agora();
    PV.pronto = true;
    PV.erro = "";
    sondouPausa = false; leiturasBoas++;
    salvarCache();
    avisar();
    return true;
  }

  return {
    nuvem: true,
    async ligar(aoMudar) {
      avisar = aoMudar || avisar;
      let quem = null;
      try { quem = await sessao.obter(); } catch (e) { quem = null; }
      if (!quem) { PV.precisaEntrar = true; PV.pronto = false; avisar(); return; }
      dono = quem.usuario;
      PV.precisaEntrar = false;
      PV.email = quem.email;
      const guardado = ler(CHAVE_CACHE, null);
      if (guardado && guardado.dono === dono) {  // abre na hora com o que tinha; o banco atualiza logo depois
        PV.itens = new Map();
        PV.tipos = new Map(guardado.tipos || []);
        PV.respostas = new Map();
        for (const x of guardado.respostas || []) porResposta(x);
        for (const i of guardado.itens) adotar(i);
        PV.planos = new Map(guardado.planos.map(p => [p.id, p]));
        PV.processos = new Map((guardado.processos || []).map(p => [p.id, p]));  // cache de antes dos processos nao tem a chave
        PV.cfg = guardado.cfg || {};
        aplicarFila();
        PV.pronto = true;
        avisar();
      }
      PV.pendentes = lerFila().length;
      await recarregar();
      if (!(await autenticarAoVivo())) return;
      if (sessao.token && !relogioAoVivo) { relogioAoVivo = setInterval(autenticarAoVivo, 10 * 60000); if (relogioAoVivo.unref) relogioAoVivo.unref(); }
      escutar();
      await enviar();
    },
    async voltouRede() { if (!(await autenticarAoVivo())) return; await enviar(); await recarregar(); },
    /* Le o banco de novo. true = deu certo, e por 30 s os dados servem de prova para parar um aviso. */
    async atualizar() { if (!dono) return false; try { return await recarregar(); } catch (e) { PV.frescoEm = 0; return false; } },
    dadosFrescos() { return PV.frescoEm > 0 && agora() - PV.frescoEm <= VALIDADE_DOS_DADOS; },
    /* o id do dono que esta na conta (null fora dela): as gravacoes guardadas no aparelho so sobem para ele */
    quem() { return dono; },
    idsPendentes() { return lerFila().filter(op => op.tabela === "itens").map(op => op.id); },
    /* porAdiar: a data mudou pelo Adiar, e nao porque ele a trocou a mao. soSeNovo: veja criarItem. */
    item(it, { porAdiar = false, soSeNovo = false } = {}) {
      const fim = retratos.antesDeGravar(it, porAdiar);
      tocar("i:" + it.id);
      it.mudado = depoisDe(it.mudado);
      if (ficaNaMemoria(it)) PV.itens.set(it.id, it); else PV.itens.delete(it.id);
      PV.arquivo = PV.arquivo.map(i => (i.id === it.id ? it : i));
      enfileirar(Object.assign({ tabela: "itens", id: it.id, dados: copia(it) }, soSeNovo ? { soSeNovo } : {}));
      if (fim) this.resposta(Object.assign(fim, { resposta: "encerrado" }));
    },
    /* Cria um item de id fixo. Se ele ja existe (aqui ou no banco, mesmo editado), nada muda. */
    criarItem(it) { if (!PV.itens.has(it.id)) this.item(it, { soSeNovo: true }); },
    resposta(r) {
      const linha = novaResposta(dono, r);
      porResposta(linha);
      tocar("r:" + chaveDoLembrete(linha));
      if (typeof pararNoAparelho === "function") pararNoAparelho(chaveDoLembrete(linha));  // no app, cala o aviso ja
      enfileirar({ tabela: "respostas", id: linha.id, dados: linha });
    },
    tipo(id, plano) {
      const dados = Object.assign(copia(plano), { mudado: Math.max(agora(), ((PV.tipos.get(id) || {}).mudado || 0) + 1) });
      PV.tipos.set(id, dados);
      tocar("t:" + id);
      enfileirar({ tabela: "tipos_aviso", id, dados: copia(dados) });
    },
    /* As respostas que ainda estao na fila do Android: aparecem na tela, mas quem manda para o banco e ele. */
    respostasDoAparelho(linhas) {
      doAparelho = copia(linhas) || [];
      for (const resp of doAparelho) {
        porResposta(resp);
        const it = PV.itens.get(resp.item);
        if (it) adotar(it);
      }
      if (!dono || !PV.pronto) return;  // ainda nao abriu: gravar agora apagaria o que esta guardado; ligar() aplica
      salvarCache();
      avisar();
    },
    async existeItem(id) {
      if (PV.itens.has(id)) return true;
      const r = await cliente.from("itens").select("id").eq("id", id).limit(1);
      return !!(r.data && r.data.length);
    },
    async gravarItem(it) { this.item(it); },
    apagarItem(id) {
      const fim = retratos.antesDeApagar(id);
      tocar("i:" + id);
      PV.itens.delete(id);
      PV.arquivo = PV.arquivo.filter(i => i.id !== id);
      enfileirar({ tabela: "itens", id, apagar: true });
      if (fim) this.resposta(Object.assign(fim, { resposta: "encerrado" }));
    },
    plano(p) {
      completarRota(p);
      tocar("p:" + p.id);
      p.mudado = depoisDe(Math.max(p.mudado || 0, (PV.planos.get(p.id) || {}).mudado || 0));
      PV.planos.set(p.id, p);
      enfileirar({ tabela: "planos", id: p.id, dados: copia(p) });
    },
    apagarPlano(id) { tocar("p:" + id); PV.planos.delete(id); enfileirar({ tabela: "planos", id, apagar: true }); },
    processo(p) {
      tocar("pr:" + p.id);
      p.mudado = depoisDe(Math.max(p.mudado || 0, (PV.processos.get(p.id) || {}).mudado || 0));
      PV.processos.set(p.id, p);
      enfileirar({ tabela: "processos", id: p.id, dados: copia(p) });
    },
    apagarProcesso(id) { tocar("pr:" + id); PV.processos.delete(id); enfileirar({ tabela: "processos", id, apagar: true }); },
    cfg(parcial) {
      PV.cfg = Object.assign({}, PV.cfg, parcial);
      /* so as chaves que mudaram: o banco junta chave por chave (juntar_cfg) */
      const op = lerFila().find(o => o.tabela === "config" && o.id === dono);
      enfileirar({ tabela: "config", id: dono, dados: Object.assign({}, op && op.dados, copia(parcial)) });
    },
    async buscarArquivo() {
      const r = await cliente.from("itens").select("id,dados").in("lista", ["feito", "lixo"]).order("mudado", { ascending: false }).limit(500);
      if (r.error) { PV.erro = "Não consegui abrir o arquivo agora (sem conexão?)."; return; }
      PV.arquivo = r.data.map(l => copia(l.dados));
      for (const i of PV.arquivo) retratos.guardar(i);
    },
    /* ---- o registro (historico): o banco anota sozinho; a pagina so le ----
       Do mais novo para o mais velho pelo id (a ordem em que o banco anotou); `antesDe` pagina pelo id.
       null = nao deu para ler (sem login, sem rede, sem a tabela): a tela diz "com internet". Nao entra
       no ao vivo nem no cache. */
    async historico({ tabela, alvo, antesDe, limite = 100 } = {}) {
      if (!dono) return null;
      try {
        let q = cliente.from("historico").select("id,tabela,alvo,acao,em,feito_em,aparelho,titulo,campos,origem,agente,via,lugar");
        if (tabela) q = q.eq("tabela", tabela);
        if (alvo) q = q.eq("alvo", alvo);
        if (antesDe != null) q = q.lt("id", antesDe);
        const r = await q.order("id", { ascending: false }).limit(limite);
        return r && !r.error && Array.isArray(r.data) ? copia(r.data) : null;
      } catch (e) { return null; }
    },
    /* O menor id de um aparelho no registro inteiro: numera "PC 1", "PC 2" sempre do mesmo jeito.
       Guardado na memoria (uma leitura por aparelho); o que falhou nao fica guardado. */
    primeiraVezDoAparelho(aparelho) {
      if (!dono || typeof aparelho !== "string" || !aparelho) return Promise.resolve(null);
      if (!primeiras.has(aparelho)) {
        const pedido = (async () => {
          try {
            const r = await cliente.from("historico").select("id").eq("aparelho", aparelho).order("id", { ascending: true }).limit(1);
            const id = r && !r.error && Array.isArray(r.data) && r.data.length ? Number(r.data[0].id) : NaN;
            return Number.isFinite(id) ? id : null;
          } catch (e) { return null; }
        })();
        primeiras.set(aparelho, pedido);
        pedido.then(id => { if (id == null && primeiras.get(aparelho) === pedido) primeiras.delete(aparelho); });
      }
      return primeiras.get(aparelho);
    },
    /* ---- entrar e sair ---- */
    async enviarCodigo(email) { await sessao.enviarCodigo(email); },
    async confirmarCodigo(email, codigo) {
      await sessao.confirmarCodigo(email, codigo);
      await this.ligar();
    },
    async sair() {
      if (canal && cliente.removeChannel) cliente.removeChannel(canal);
      await sessao.sair();
      gravarFila([]);
      gravar(CHAVE_CACHE, null);
      dono = null;
      doAparelho = [];
      retratos.limpar();
      toques.clear();
      primeiras.clear();
      PV.itens = new Map(); PV.planos = new Map(); PV.processos = new Map(); PV.cfg = {}; PV.pronto = false; PV.precisaEntrar = true;
      PV.tipos = new Map(); PV.respostas = new Map(); PV.frescoEm = 0; PV.leuEm = 0;
      PV.arquivo = []; PV.email = ""; PV.erro = ""; PV.pendentes = 0;  // nada do dono anterior fica na memoria da pagina
      URLS_DE_FOTO.clear();
      avisar();
    },
    /* ---- fotos (bucket privado "fotos", pasta do dono) ---- */
    fotos: {
      /* Sem tipo (o navegador nao reconheceu o arquivo): application/octet-stream e a extensao do proprio arquivo, so letras
         e numeros (senao bin), como o app Android faz. Com tipo, a extensao vem do tipo. */
      async upload(blob) {
        const proprio = String(blob.type || ""), tipo = proprio || "application/octet-stream";
        const doNome = (/\.([^./\\]+)$/.exec(String(blob.name || "")) || [])[1] || "";
        const ext = proprio ? (proprio.split("/")[1] || "bin").replace("jpeg", "jpg").replace("+xml", "")
          : doNome.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";
        const caminho = `${dono}/${novoId()}.${ext}`;
        const r = await cliente.storage.from("fotos").upload(caminho, blob, { contentType: tipo, upsert: false });
        if (r.error) throw r.error;
        return { id: caminho };
      },
      async url(caminho) {
        const guardada = URLS_DE_FOTO.get(caminho);
        if (guardada && guardada.vale > Date.now()) return guardada.url;
        /* foto HEIC (Samsung "alta eficiencia"): navegador e app nao a mostram, o Supabase converte */
        const opcoes = /\.hei[cf]$/i.test(caminho) ? { transform: { width: 2000, resize: "contain" } } : undefined;
        const r = await cliente.storage.from("fotos").createSignedUrl(caminho, 3600, opcoes);
        if (r.error) throw r.error;
        URLS_DE_FOTO.set(caminho, { url: r.data.signedUrl, vale: Date.now() + 50 * 60000 });
        return r.data.signedUrl;
      },
    },
  };
}
const URLS_DE_FOTO = new Map();

/* Sem banco (previa aberta direto do disco): roda so no navegador, com os exemplos. */
function criarBancoLocal() {
  const CHAVE = "plano-de-voo:v1";
  let avisar = () => {};
  const retratos = criarRetratos();
  const gravarLocal = () => {
    try { localStorage.setItem(CHAVE, JSON.stringify({ itens: [...PV.itens.values()], planos: [...PV.planos.values()], processos: [...PV.processos.values()], cfg: PV.cfg, tipos: [...PV.tipos], respostas: [...PV.respostas] })); } catch (e) { /* sem armazenamento */ }
  };
  return {
    nuvem: false,
    async ligar(aoMudar) {
      avisar = aoMudar || avisar;
      PV.local = true;
      let salvo = null;
      try { salvo = JSON.parse(localStorage.getItem(CHAVE) || "null"); } catch (e) { salvo = null; }
      const origem = salvo && (salvo.itens.length || salvo.planos.length || (salvo.processos || []).length) ? salvo : EXEMPLOS();
      PV.itens = new Map(origem.itens.map(i => [i.id, i]));
      PV.planos = new Map(origem.planos.map(p => [p.id, p]));
      PV.processos = new Map((origem.processos || []).map(p => [p.id, p]));
      PV.cfg = origem.cfg || {};
      PV.tipos = new Map(origem.tipos || []);
      PV.respostas = new Map(origem.respostas || []);
      for (const i of PV.itens.values()) retratos.guardar(i);
      PV.pronto = true;
      avisar();
    },
    async voltouRede() {},
    async atualizar() { return true; },
    dadosFrescos() { return true; },
    quem() { return "local"; },
    item(it, { porAdiar = false } = {}) {
      const fim = retratos.antesDeGravar(it, porAdiar);
      it.mudado = agora(); PV.itens.set(it.id, it); gravarLocal();
      if (fim) this.resposta(Object.assign(fim, { resposta: "encerrado" }));
    },
    criarItem(it) { if (!PV.itens.has(it.id)) this.item(it); },
    resposta(r) { PV.respostas.set(chaveDoLembrete(r), novaResposta("local", r)); gravarLocal(); },
    tipo(id, plano) { PV.tipos.set(id, Object.assign(copia(plano), { mudado: agora() })); gravarLocal(); },
    respostasDoAparelho() {},
    async existeItem(id) { return PV.itens.has(id); },
    async gravarItem(it) { this.item(it); },
    apagarItem(id) {
      const fim = retratos.antesDeApagar(id);
      PV.itens.delete(id); PV.arquivo = PV.arquivo.filter(i => i.id !== id); gravarLocal();
      if (fim) this.resposta(Object.assign(fim, { resposta: "encerrado" }));
    },
    plano(p) { completarRota(p); p.mudado = agora(); PV.planos.set(p.id, p); gravarLocal(); },
    apagarPlano(id) { PV.planos.delete(id); gravarLocal(); },
    processo(p) { p.mudado = agora(); PV.processos.set(p.id, p); gravarLocal(); },
    apagarProcesso(id) { PV.processos.delete(id); gravarLocal(); },
    cfg(parcial) { PV.cfg = Object.assign({}, PV.cfg, parcial); gravarLocal(); },
    async buscarArquivo() { PV.arquivo = [...PV.itens.values()].filter(i => i.lista === "feito" || i.lista === "lixo"); },
    /* a previa nao tem banco: o Historico e o Registro dizem "com internet" */
    historico() { return Promise.resolve(null); },
    primeiraVezDoAparelho() { return Promise.resolve(null); },
    async enviarCodigo() {}, async confirmarCodigo() {}, async sair() {},
    idsPendentes() { return []; },
    fotos: null,
  };
}

const SESSAO_DO_APP = pluginDoApp() && typeof NUVEM !== "undefined" ? sessaoNativa(pluginDoApp(), { url: NUVEM.url, chave: NUVEM.chave }) : null;
const Banco = (typeof window !== "undefined" && window.supabase && typeof NUVEM !== "undefined")
  ? criarBanco(window.supabase.createClient(NUVEM.url, NUVEM.chave, SESSAO_DO_APP
      ? { accessToken: () => SESSAO_DO_APP.token() }  // no app, o token vem do Android
      : { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "pv-sessao" } }),
    window.localStorage, SESSAO_DO_APP ? { sessao: SESSAO_DO_APP } : {})
  : criarBancoLocal();

"use strict";
/* Entrar na conta (e-mail -> codigo de 6 digitos) e as fotos que vem do banco. Antes de entrar a pagina nao tem
   cabecalho, abas nem "+" (nucleo.js): a tela traz a marca, um cartao com o campo da etapa e o erro, que diz o que
   fazer. Os dois campos dividem o mesmo "?" (AJUDA.entrar); "Usar outro banco" e o campo do link tem o seu (AJUDA.conectar). */

const Entrar = { email: "", etapa: "email", enviando: false, erro: "" };

function telaEntrar() {
  const enviando = Entrar.enviando, parado = enviando ? " disabled" : "";
  const banco = Conexao.atual && !Conexao.atual.padrao && Conexao.atual.nome ? `<p class="sub">Banco de <b>${esc(Conexao.atual.nome)}</b></p>` : "";
  const passo = Entrar.etapa === "banco"
    ? `<form data-form="entrar-banco" class="cartao entrar-form" autocomplete="off">
        ${campo("Link de conexão", `<input type="text" id="entrar-link" name="link" autocomplete="off" autocapitalize="off" spellcheck="false" required placeholder="Cole aqui o link que você recebeu">`, "conectar")}
        <div class="entrar-botoes"><button class="bt forte" type="submit">Conectar</button>
          <button class="bt leve" type="button" data-acao="entrar-voltar">Voltar</button></div>
      </form>`
    : Entrar.etapa === "email"
    ? `<form data-form="entrar-email" class="cartao entrar-form" autocomplete="on">
        ${campo("Seu e-mail", `<input type="email" id="entrar-email" name="email" inputmode="email" autocomplete="email" required value="${esc(Entrar.email)}" placeholder="voce@exemplo.com">`, "entrar")}
        <button class="bt forte" type="submit"${parado}>${enviando ? "Enviando…" : "Enviar o código"}</button>
        <div class="entrar-botoes"><button class="bt leve" type="button" data-acao="entrar-outro-banco">Usar outro banco</button>${ajuda("conectar")}</div>
      </form>`
    : `<form data-form="entrar-codigo" class="cartao entrar-form" autocomplete="one-time-code">
        <p class="sub">Mandamos um código de 6 números para <b>${esc(Entrar.email)}</b>. Ele vale por 10 minutos.</p>
        ${campo("Código do e-mail", `<input type="text" id="entrar-codigo" name="codigo" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" class="mono entrar-codigo">`, "entrar")}
        <div class="entrar-botoes"><button class="bt forte" type="submit"${parado}>${enviando ? "Conferindo…" : "Entrar"}</button>
          <button class="bt leve" type="button" data-acao="entrar-voltar">Trocar o e-mail</button></div>
      </form>`;
  return `<div class="entrar">
    <header class="vazio entrar-cab">${ICO.aviao}<h1>Plano de Voo</h1><p>Entre com o seu e-mail. Não há senha: chega um código.</p>${banco}</header>
    ${Entrar.erro ? `<div class="aviso" role="alert">${esc(Entrar.erro)}</div>` : ""}
    ${passo}
    <p class="sub">Você entra uma vez em cada aparelho. Depois ele lembra.</p></div>`;
}

function mensagemDeLogin(e) {
  const m = String((e && (e.message || e.msg)) || "").toLowerCase();
  if (m.includes("expired") || m.includes("invalid") || m.includes("token")) return "Código errado ou vencido. Confira e tente de novo, ou peça outro.";
  if (m.includes("rate") || m.includes("too many") || m.includes("security purposes")) return "Muitos pedidos de código em pouco tempo. Espere um minuto e tente de novo.";
  if (m.includes("signups not allowed") || m.includes("not allowed")) return "Este e-mail não tem acesso a este Plano de Voo. Confira se digitou certo ou use o e-mail da sua conta.";
  if (m.includes("fetch") || m.includes("network")) return "Sem conexão. Confira a internet e tente de novo.";
  return "Não deu certo agora. Tente de novo em instantes.";
}

/* registradas pela partida (acoes.js) */
const ACOES_ENTRAR = {
  "entrar-outro-banco"() { Entrar.etapa = "banco"; Entrar.erro = ""; desenhar(); },
  "entrar-voltar"() { Entrar.etapa = "email"; Entrar.erro = ""; desenhar(); },
};

const FORMS_ENTRAR = {
  async "entrar-banco"(f) {
    const c = conexaoDoLink(f.link.value);
    if (!c) { Entrar.erro = "Este link não é um link de conexão do Plano de Voo. Copie de novo a mensagem inteira e cole aqui."; desenhar(); return "folha"; }
    // o mesmo banco que este aparelho ja usa: nada muda (fila, cache e sessao ficam); so segue para o e-mail
    if (Conexao.atual && c.ref === Conexao.atual.ref) {
      Entrar.etapa = "email"; Entrar.erro = ""; desenhar();
      brinde("Este já é o banco deste aparelho.");
      return "folha";
    }
    // outro banco com mudancas que ainda nao subiram: a mesma pergunta da partida (Trocar / Manter)
    if (conexaoFilaTamanho(localStorage) > 0) {
      Conexao.pedido = c; conexaoPerguntou = false; conexaoAvisarNaPartida();
      return "folha";
    }
    await trocarDeBanco(c);
    return "folha";
  },
  async "entrar-email"(f) {
    Entrar.email = f.email.value.trim().toLowerCase();
    Entrar.enviando = true; Entrar.erro = ""; desenhar();
    try { await Banco.enviarCodigo(Entrar.email); Entrar.etapa = "codigo"; }
    catch (e) {
      Entrar.erro = mensagemDeLogin(e);
      // banco de pessoa que nao responde: pode estar pausado (banco gratis sem uso por uma semana)
      if (conexaoDePessoa() && await conferirPausa(Conexao.atual.url, Conexao.atual.chave)) Entrar.erro = TEXTO_PAUSADO;
    }
    Entrar.enviando = false; desenhar();
    return "folha";
  },
  async "entrar-codigo"(f) {
    Entrar.enviando = true; Entrar.erro = ""; desenhar();
    try { await Banco.confirmarCodigo(Entrar.email, f.codigo.value.trim()); Entrar.etapa = "email"; Cap.fotos = Banco.fotos; }
    catch (e) { Entrar.erro = mensagemDeLogin(e); }
    Entrar.enviando = false; desenhar();
    return "folha";
  },
};

/* ---- fotos guardadas no banco: a imagem nasce vazia e ganha o endereco assinado depois ---- */
const FOTO_VAZIA = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const imgFoto = (caminho, classe, alt) => `<img class="${classe}" data-foto="${esc(caminho)}" src="${FOTO_VAZIA}" alt="${alt || "foto anexada"}" loading="lazy">`;
function preencherFotos(raiz) {
  if (!Banco.fotos) return;
  for (const img of (raiz || document).querySelectorAll("img[data-foto]")) {
    if (img.dataset.pronta) continue;
    img.dataset.pronta = "1";
    Banco.fotos.url(img.dataset.foto).then(u => { if (u.startsWith("https://")) img.src = u; }).catch(() => { img.alt = "foto indisponível"; });
  }
}

"use strict";
/* Visor de foto: tocar numa foto da ficha ou do plano abre a foto inteira, por cima de tudo.
   Aproxima com dois dedos, dois toques, a roda do mouse ou um clique. Fecha pelo X, pelo fundo,
   pelo Esc e pelo voltar do Android: o visor entra no historico, e o voltar o tira (popstate). */

const ZOOM_MAX = 5, ZOOM_DO_TOQUE = 2.5, ARRASTO_PARA_PASSAR = 60, DOIS_TOQUES_MS = 300;
const V = { ids: [], k: 0, escala: 1, x: 0, y: 0, dedos: new Map(), pinca: null, arrasto: null, moveu: false, ultimoToque: 0 };

const limitarZoom = e => Math.min(ZOOM_MAX, Math.max(1, e));
/* A foto aproximada anda no maximo o que sobra dela para cada lado. */
function limitarDeslocamento(x, y, escala, largura, altura) {
  const mx = (escala - 1) * largura / 2, my = (escala - 1) * altura / 2;
  return { x: Math.max(-mx, Math.min(mx, x)) || 0, y: Math.max(-my, Math.min(my, y)) || 0 };
}
function htmlDoVisor(ids, k) {
  const n = ids.length;
  const seta = (dir, rotulo, ico, ponta) => `<button type="button" class="visor-seta ${dir < 0 ? "ant" : "prox"}" data-acao="visor-passar" data-dir="${dir}" aria-label="${rotulo}"${ponta ? " disabled" : ""}>${ico}</button>`;
  return `<div class="visor-palco" data-acao="visor-fundo">${imgFoto(ids[k], "visor-img", n > 1 ? `foto ${k + 1} de ${n}` : "foto anexada")}</div>
    <button type="button" class="visor-x" data-acao="visor-fechar" aria-label="Fechar a foto">×</button>
    ${n > 1 ? seta(-1, "Foto anterior", "‹", k === 0) + seta(1, "Próxima foto", "›", k === n - 1) + `<span class="visor-conta">${k + 1} de ${n}</span>` : ""}`;
}
const fotosDoBloco = bt => [...((bt && bt.closest(".fotos")) || document).querySelectorAll("img[data-foto]")].map(i => i.dataset.foto);

function abrirVisor(ids, k) {
  if (!ids.length) return;
  let el = document.getElementById("visor");
  if (!el) {
    el = document.createElement("div");
    el.id = "visor";
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Foto");
    document.body.appendChild(el);
    ligarGestosDoVisor(el);
    try { history.pushState({ visor: 1 }, "", location.href); } catch (e) { /* sem historico: fecha so pelo X */ }
  }
  V.ids = ids.slice();
  V.k = Math.max(0, Math.min(ids.length - 1, k || 0));
  desenharVisor(el);
}
function desenharVisor(el) {
  V.escala = 1; V.x = 0; V.y = 0; V.dedos.clear(); V.pinca = null; V.arrasto = null;
  el.classList.remove("perto");
  el.innerHTML = htmlDoVisor(V.ids, V.k);
  preencherFotos(el);
  const x = el.querySelector(".visor-x"); if (x) x.focus({ preventScroll: true });
}
/* peloVoltar: o historico ja saiu (voltar do Android ou do navegador). Senao, o visor tira a propria entrada pelo
   nucleo, que conta a volta: o eco dela nao fecha a folha que abrir logo depois. */
function fecharVisor(peloVoltar) {
  const el = document.getElementById("visor"); if (!el) return;
  el.remove();
  V.dedos.clear();
  if (!peloVoltar && history.state && history.state.visor) voltarNoHistorico(1);
}
function passarFoto(dir) {
  const k = V.k + dir, el = document.getElementById("visor");
  if (!el || k < 0 || k >= V.ids.length) return;
  V.k = k;
  desenharVisor(el);
}

/* ---- zoom e arrasto ---- */
function aplicarZoom(el) {
  const img = el.querySelector(".visor-img"); if (!img) return;
  const d = limitarDeslocamento(V.x, V.y, V.escala, img.clientWidth, img.clientHeight);
  V.x = d.x; V.y = d.y;
  img.style.transform = `translate(${V.x}px, ${V.y}px) scale(${V.escala})`;
  el.classList.toggle("perto", V.escala > 1);
}
/* aproxima mantendo parado o ponto da foto que esta embaixo do dedo (ou do mouse) */
function zoomEm(escala, cx, cy, el) {
  const palco = el.querySelector(".visor-palco"); if (!palco) return;
  const r = palco.getBoundingClientRect(), nova = limitarZoom(escala);
  const px = cx - (r.left + r.width / 2), py = cy - (r.top + r.height / 2);
  const qx = (px - V.x) / V.escala, qy = (py - V.y) / V.escala;
  V.x = nova === 1 ? 0 : px - nova * qx;
  V.y = nova === 1 ? 0 : py - nova * qy;
  V.escala = nova;
  aplicarZoom(el);
}
function ligarGestosDoVisor(el) {
  el.addEventListener("pointerdown", ev => {
    const palco = ev.target.closest && ev.target.closest(".visor-palco"); if (!palco) return;
    V.dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try { palco.setPointerCapture(ev.pointerId); } catch (e) { /* ponteiro ja solto */ }
    if (V.dedos.size === 2) {
      const [a, b] = [...V.dedos.values()];
      V.pinca = { dist: Math.hypot(a.x - b.x, a.y - b.y), escala: V.escala };
      V.arrasto = null;
    } else if (V.dedos.size === 1) {
      V.arrasto = { x0: ev.clientX, y0: ev.clientY, x: V.x, y: V.y };
      V.moveu = false;
    }
  });
  el.addEventListener("pointermove", ev => {
    if (!V.dedos.has(ev.pointerId)) return;
    V.dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (V.pinca && V.dedos.size >= 2) {
      const [a, b] = [...V.dedos.values()], dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (V.pinca.dist > 0) zoomEm(V.pinca.escala * dist / V.pinca.dist, (a.x + b.x) / 2, (a.y + b.y) / 2, el);
      V.moveu = true;
      return;
    }
    const A = V.arrasto; if (!A) return;
    const dx = ev.clientX - A.x0, dy = ev.clientY - A.y0;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) V.moveu = true;
    if (V.escala > 1) { V.x = A.x + dx; V.y = A.y + dy; aplicarZoom(el); }
  });
  const soltar = ev => {
    if (!V.dedos.has(ev.pointerId)) return;
    V.dedos.delete(ev.pointerId);
    const A = V.arrasto;
    if (V.dedos.size < 2) V.pinca = null;
    if (V.dedos.size === 1) {
      const [d] = [...V.dedos.values()];
      V.arrasto = { x0: d.x, y0: d.y, x: V.x, y: V.y };
      return;
    }
    V.arrasto = null;
    if (A && V.escala === 1 && ev.type === "pointerup") {
      const dx = ev.clientX - A.x0, dy = ev.clientY - A.y0;
      if (Math.abs(dx) >= ARRASTO_PARA_PASSAR && Math.abs(dx) > Math.abs(dy) * 1.5) { V.moveu = true; passarFoto(dx < 0 ? 1 : -1); }
    }
  };
  el.addEventListener("pointerup", soltar);
  el.addEventListener("pointercancel", soltar);
  el.addEventListener("wheel", ev => {
    if (!ev.target.closest || !ev.target.closest(".visor-palco")) return;
    ev.preventDefault();
    zoomEm(V.escala * (ev.deltaY < 0 ? 1.2 : 1 / 1.2), ev.clientX, ev.clientY, el);
  }, { passive: false });
}
/* Toque no fundo fecha. Na foto: clique do mouse, ou dois toques do dedo, aproxima ou afasta. */
function tocouNoVisor(ev) {
  if (V.moveu) { V.moveu = false; return; }  // fim de um arrasto ou de uma pinca, nao um toque
  const el = document.getElementById("visor"); if (!el) return;
  if (!(ev.target.classList && ev.target.classList.contains("visor-img"))) return fecharVisor();
  if (ev.pointerType === "touch" || ev.pointerType === "pen") {
    const t = Date.now();
    if (t - V.ultimoToque > DOIS_TOQUES_MS) { V.ultimoToque = t; return; }
    V.ultimoToque = 0;
  }
  if (V.escala > 1) { V.escala = 1; V.x = 0; V.y = 0; aplicarZoom(el); } else zoomEm(ZOOM_DO_TOQUE, ev.clientX, ev.clientY, el);
}

"use strict";
/* Arrastar com o dedo e com o mouse, sem biblioteca: eventos de ponteiro e setPointerCapture.
   Serve a matriz (mudar de quadrante muda milhas ou prazo) e o "Mudar ordem" do plano.

   - Mouse: o arrasto comeca depois de 6 px de movimento.
   - Dedo: depois de segurar 300 ms sem mexer mais de 6 px. Mexeu antes disso: e rolagem, e a pagina rola.
     Soltou antes, ou segurou e soltou sem mexer: e um toque, e o clique segue (abre a ficha).
   - Uma copia flutuante segue o ponteiro, a zona embaixo dele acende e, perto da borda, a pagina rola.
   - Soltar chama aoSoltar(zona, id, antesDeId). Esc, pointercancel ou a janela perder o foco desistem.
   - Arrastando, a tela nao e refeita: a gravacao anterior voltando do banco tiraria o item da mao dele.
     O desenho espera ele soltar (adiarDesenho, chamado no comeco de desenhar).
   - Depois de um arrasto de verdade, o clique que o navegador manda logo ao soltar e engolido (so ele:
     um clique que vem depois, por exemplo do teclado, vale). */

const LIMIAR_PX = 6, SEGURAR_MS = 300, BORDA_PX = 56, CLIQUE_DO_SOLTAR_MS = 400;
let gesto = null;  // o gesto em andamento
/* Ate quando um clique e o do fim do arrasto. Infinity: desistiu com o botao ainda apertado, e a
   contagem comeca quando ele soltar. */
let engolirCliqueAte = 0, ouvindoAPagina = false, desenhoAdiado = false;

const ehQuadrante = z => /^q[1-4]$/.test(z);
/* Onde pode soltar: um quadrante aceita outro; a lista do plano so aceita ela mesma. */
/* "bloco:<id>" = o dia de hoje; "blocodia:<dia>:<id>" = um bloco de outro dia (Amanha, semTelaAmanha) */
const ehBloco = z => z.startsWith("bloco:") || z.startsWith("blocodia:");
const zonaAceita = (origem, alvo) => (ehQuadrante(origem) ? ehQuadrante(alvo) : ehBloco(origem) ? ehBloco(alvo) : alvo === origem);

/* true = arrastando agora: quem ia desenhar desiste, e a tela e refeita quando ele soltar. */
function adiarDesenho() {
  if (!gesto || !gesto.ativo) return false;
  desenhoAdiado = true;
  return true;
}
/* Liga, a cada desenho, os itens arrastaveis ([data-arrasta]) que estao dentro de uma zona ([data-solta]). */
function ligarArrastar() {
  desistirDoArrasto();  // a tela foi refeita no meio de um aperto: o item apertado nao existe mais
  if (!ouvindoAPagina) {
    ouvindoAPagina = true;
    window.addEventListener("blur", desistirDoArrasto);  // trocou de janela com o botao apertado: o soltar nao chega aqui
    document.addEventListener("pointerdown", () => { engolirCliqueAte = 0; }, true);
    document.addEventListener("pointerup", () => { if (engolirCliqueAte === Infinity) engolirCliqueAte = performance.now() + CLIQUE_DO_SOLTAR_MS; }, true);
    document.addEventListener("click", ev => {
      if (performance.now() >= engolirCliqueAte) return;
      engolirCliqueAte = 0;
      ev.preventDefault();
      ev.stopPropagation();
    }, true);
    document.addEventListener("keydown", ev => {
      if (ev.key !== "Escape" || !gesto) return;
      const arrastava = gesto.ativo;
      desistirDoArrasto();
      if (arrastava) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
  }
  for (const el of document.querySelectorAll("#palco [data-solta] [data-arrasta], #folha [data-solta] [data-arrasta]")) {
    el.addEventListener("pointerdown", apertouArrastavel);
    el.addEventListener("touchmove", segurarRolagem, { passive: false });
    el.addEventListener("contextmenu", impedirMenu);
    el.addEventListener("dragstart", impedirArrastoNativo);
  }
}
/* Arrastando, o dedo nao rola a pagina (o ouvinte precisa existir antes do toque para poder impedir). */
function segurarRolagem(ev) { if (gesto && gesto.ativo) ev.preventDefault(); }
/* Segurar o dedo nao abre o menu do navegador, nem comeca o arrastar nativo (de uma foto, por exemplo). */
function impedirMenu(ev) { if (gesto) ev.preventDefault(); }
function impedirArrastoNativo(ev) { ev.preventDefault(); }

function apertouArrastavel(ev) {
  if (gesto || !ev.isPrimary || (ev.pointerType === "mouse" && ev.button !== 0)) return;
  const el = ev.currentTarget, zona = el.closest("[data-solta]");
  if (!zona) return;
  gesto = { el, origem: zona.dataset.solta, id: el.dataset.arrasta, pid: ev.pointerId, dedo: ev.pointerType !== "mouse",
    x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, ativo: false, mexeu: false, relogio: 0, rolagem: 0, copia: null, alvo: null, marca: null };
  if (gesto.dedo) gesto.relogio = setTimeout(comecarArrasto, SEGURAR_MS);
  document.addEventListener("pointermove", moveuArrastando, true);
  document.addEventListener("pointerup", soltouArrasto, true);
  document.addEventListener("pointercancel", cancelouArrasto, true);
}
function moveuArrastando(ev) {
  if (!gesto || ev.pointerId !== gesto.pid) return;
  gesto.x = ev.clientX; gesto.y = ev.clientY;
  const longe = Math.hypot(gesto.x - gesto.x0, gesto.y - gesto.y0) > LIMIAR_PX;
  if (!gesto.ativo) {
    if (!longe) return;
    if (gesto.dedo) return desistirDoArrasto();  // mexeu antes de segurar: e rolagem, nao arrasto
    comecarArrasto();
  }
  if (longe) gesto.mexeu = true;
  moverArrasto();
}
function comecarArrasto() {
  if (!gesto || gesto.ativo) return;
  clearTimeout(gesto.relogio);
  gesto.ativo = true;
  try { gesto.el.setPointerCapture(gesto.pid); } catch (e) { /* o ponteiro ja saiu */ }
  const r = gesto.el.getBoundingClientRect(), c = gesto.el.cloneNode(true);
  c.classList.add("copia-arrastada");
  c.setAttribute("aria-hidden", "true");
  Object.assign(c.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px" });
  document.body.appendChild(c);
  gesto.copia = c;
  gesto.el.classList.add("arrastado");
  document.body.classList.add("arrastando");
  moverArrasto();
}
function moverArrasto() {
  if (!gesto || !gesto.ativo) return;
  gesto.copia.style.transform = `translate(${gesto.x - gesto.x0}px, ${gesto.y - gesto.y0}px)`;
  const alvo = zonaEmbaixo(gesto.x, gesto.y);
  if (alvo !== gesto.alvo) {
    if (gesto.alvo) gesto.alvo.classList.remove("solta-aqui");
    if (alvo) alvo.classList.add("solta-aqui");
    gesto.alvo = alvo;
  }
  /* na lista do plano, uma linha mostra onde ele vai cair; na matriz a ordem e a dos pontos */
  let marca = null;
  if (alvo && !ehQuadrante(gesto.origem) && !ehBloco(gesto.origem)) {
    const antes = itemAntesDe(alvo, gesto.y, gesto.el), outros = [...alvo.querySelectorAll("[data-arrasta]")].filter(o => o !== gesto.el);
    marca = antes ? { el: antes, cls: "antes-daqui" } : outros.length ? { el: outros[outros.length - 1], cls: "depois-daqui" } : null;
  }
  if (gesto.marca) gesto.marca.el.classList.remove(gesto.marca.cls);
  if (marca) marca.el.classList.add(marca.cls);
  gesto.marca = marca;
  rolarNaBorda();
}
function zonaEmbaixo(x, y) {
  const el = document.elementFromPoint(x, y), zona = el && el.closest("[data-solta]");
  return zona && zonaAceita(gesto.origem, zona.dataset.solta) ? zona : null;
}
/* O primeiro item da zona (fora o arrastado) cujo meio fica abaixo do ponteiro; null = no fim. */
function itemAntesDe(zona, y, arrastado) {
  for (const o of zona.querySelectorAll("[data-arrasta]")) {
    if (o === arrastado) continue;
    const r = o.getBoundingClientRect();
    if (y < r.top + r.height / 2) return o;
  }
  return null;
}
/* Perto da borda de cima ou de baixo, a pagina rola um pouco a cada quadro enquanto o ponteiro estiver la. */
/* O pai mais proximo que rola (a folha, por exemplo); null = a janela. */
function rolavelDe(el) {
  for (let p = el && el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}
function rolarNaBorda() {
  if (gesto.rolagem) return;
  const painel = rolavelDe(gesto.el), area = painel ? painel.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const sentido = gesto.y < area.top + BORDA_PX ? -1 : gesto.y > area.bottom - BORDA_PX ? 1 : 0;
  if (!sentido) return;
  gesto.rolagem = requestAnimationFrame(() => {
    if (!gesto || !gesto.ativo) return;
    gesto.rolagem = 0;
    if (painel) painel.scrollTop += sentido * 8; else window.scrollBy(0, sentido * 8);
    moverArrasto();
  });
}
function soltouArrasto(ev) {
  if (!gesto || ev.pointerId !== gesto.pid) return;
  if (!gesto.ativo || !gesto.mexeu) return limparArrasto();  // um toque, mesmo demorado: o clique segue e abre a ficha
  const alvo = zonaEmbaixo(ev.clientX, ev.clientY), antes = alvo && itemAntesDe(alvo, ev.clientY, gesto.el), id = gesto.id;
  engolirCliqueAte = performance.now() + CLIQUE_DO_SOLTAR_MS;
  limparArrasto();
  if (alvo) aoSoltar(alvo.dataset.solta, id, antes ? antes.dataset.arrasta : null);
}
/* O navegador tomou o ponteiro (rolagem, por exemplo): nada muda, e nenhum clique vem depois. */
function cancelouArrasto(ev) { if (gesto && ev.pointerId === gesto.pid) limparArrasto(); }
/* Esc ou a tela refeita: nada muda. Se ja arrastava, o clique de quando ele soltar nao conta. */
function desistirDoArrasto() {
  if (!gesto) return;
  if (gesto.ativo) engolirCliqueAte = Infinity;
  limparArrasto();
}
function limparArrasto() {
  const g = gesto;
  if (!g) return;
  gesto = null;
  clearTimeout(g.relogio);
  if (g.rolagem) cancelAnimationFrame(g.rolagem);
  document.removeEventListener("pointermove", moveuArrastando, true);
  document.removeEventListener("pointerup", soltouArrasto, true);
  document.removeEventListener("pointercancel", cancelouArrasto, true);
  if (g.copia) g.copia.remove();
  g.el.classList.remove("arrastado");
  if (g.alvo) g.alvo.classList.remove("solta-aqui");
  if (g.marca) g.marca.el.classList.remove(g.marca.cls);
  document.body.classList.remove("arrastando");
  try { if (g.el.hasPointerCapture(g.pid)) g.el.releasePointerCapture(g.pid); } catch (e) { /* ja solto */ }
  if (desenhoAdiado) { desenhoAdiado = false; desenhar(); }
}
function aoSoltar(zona, id, antesDeId) {
  if (ehQuadrante(zona)) soltarNaMatriz(id, zona);
  else if (zona.startsWith("ordem:")) soltarNaOrdem(zona, id, antesDeId);
  else if (zona.startsWith("passos:")) soltarPasso(zona, id, antesDeId);
  else if (zona.startsWith("blocodia:")) { const [, dia, bloco] = zona.split(":"); semSoltarNoBloco(id, dia, bloco || ""); }
  else if (ehBloco(zona)) soltarNoBloco(id, zona.slice(6));
}

/* ---------- a matriz ---------- */
/* Grava so o que mudou, numa copia nova da tarefa como ela esta agora. */
function gravarNaMatriz(id, campos) {
  const it = PV.itens.get(id);
  if (!it) return false;
  const x = copia(it);
  Object.assign(x, campos);
  Banco.item(x);
  return true;
}
/* Soltou num quadrante: so o eixo que mudou e gravado (mudancaAoSoltar, em fila.js). Nunca o lembrete. */
function soltarNaMatriz(id, quadrante) {
  const it = PV.itens.get(id);
  if (!it || it.lista !== "proximas" || it.feitoEm) return desenhar();
  const { recusa, perguntarPrazo, ...campos } = mudancaAoSoltar(it, quadrante, agora());
  if (recusa) return mostrarRecusa(id, recusa);
  if (perguntarPrazo) return abrirNovoPrazo(id, perguntarPrazo, campos);
  if (!Object.keys(campos).length) return;  // o mesmo quadrante
  gravarNaMatriz(id, campos);
  botoesMudaram();
  desenhar();
}
/* ---------- os blocos do Hoje ---------- */
/* Soltou num bloco ("" = Qualquer hora). Com horario marcado o horario manda: recusa e nao grava. Sem horario grava
   so {bloco, hoje} numa copia nova da tarefa como ela esta agora, e so se algo mudou. */
function soltarNoBloco(id, blocoId) {
  const it = PV.itens.get(id);
  if (!it || it.feitoEm) return desenhar();
  if (it.quando) { brinde("Tem horário marcado. Mude o horário na ficha"); return; }
  const campos = mudarDeBloco(it, blocoId ? { id: blocoId } : "qualquer", agora());
  if (!Object.keys(campos).some(k => JSON.stringify(campos[k]) !== JSON.stringify(it[k] == null ? null : it[k]))) return;
  gravarNaMatriz(id, campos);
  botoesMudaram();
  desenhar();
}
/* A recusa aparece no brinde, que se ve mesmo com o topo da matriz fora da tela (no celular, a matriz
   e mais alta que a tela). E fica numa linha em cima da matriz, com o botao Abrir ficha (o brinde so tem
   Desfazer), ate o proximo desenho; a pagina rola ate a linha. O leitor de tela ouve so o brinde. */
function mostrarRecusa(id, texto) {
  brinde(texto);
  const matriz = document.querySelector("#palco .matriz");
  if (!matriz) return;
  const velha = document.getElementById("recusa-matriz");
  if (velha) velha.remove();
  const linha = document.createElement("div");
  linha.id = "recusa-matriz";
  linha.className = "aviso";
  linha.innerHTML = `<span>${esc(texto)}</span><button class="bt" data-acao="editar" data-id="${esc(id)}">Abrir ficha</button>`;
  matriz.parentNode.insertBefore(linha, matriz);
  linha.scrollIntoView({ block: "nearest" });
  botoesMudaram();
}
/* Saiu de urgente: pergunta o prazo novo, com +7 dias ja preenchido. Cancelar nao grava nada; Salvar e
   Sem prazo gravam a resposta junto com as milhas, quando o quadrante novo tambem as mudou. */
function abrirNovoPrazo(id, sugerido, campos) {
  botoesMudaram();
  abrirFolha({
    NP: { id, campos },
    desenhar() {
      const it = PV.itens.get(id);
      return cabecalho("Novo prazo?", "prazo") + `<form data-form="novo-prazo" autocomplete="off" class="col">
        ${it ? `<p style="overflow-wrap:anywhere"><b>${esc(it.titulo)}</b></p>` : ""}
        <p class="sub">Urgente é prazo em até 2 dias. Escolha um prazo mais longe ou fique sem prazo.</p>
        <label class="campo"><span class="rotulo">Prazo</span><input type="date" id="np-prazo" value="${esc(sugerido)}"></label>
        <div class="rodape"><button type="button" class="bt" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt" data-acao="np-sem-prazo">Sem prazo</button><button class="bt forte" type="submit">Salvar</button></div></form>`;
    },
  });
}
function responderNovoPrazo(prazo) {
  const NP = folhaAtual && folhaAtual.NP;
  if (!NP || toqueRepetido()) return;
  const gravou = gravarNaMatriz(NP.id, Object.assign({}, NP.campos, { prazo, urgente: false }));
  botoesMudaram();
  fecharFolha();
  if (!gravou) brinde("Esta tarefa não existe mais.");
}

const ACOES_ARRASTAR = {
  "np-sem-prazo"() { responderNovoPrazo(null); },
};
const FORMS_ARRASTAR = {
  "novo-prazo"() { responderNovoPrazo(valor("#np-prazo") || null); return "folha"; },
};

"use strict";
/* A partida da pagina e os ouvintes globais. Cada toque, formulario e tecla vai para o registro do nucleo
   (ACOES, FORMS); cada tela registra o que faz no proprio modulo, e os campos (input, change, colar) cada modulo ouve
   por conta propria. O historico (popstate, hashchange) e do nucleo; aqui, so o do visor. A ponte do Ditado e o
   aviso de lembrete moram no voz.js; a partida so os liga. */

let varreuEm = "", lugarAquecido = false, entrouNaAbaDaPartida = false;

/* ---------- arrumacao diaria (a regra, guardarConcluidas, mora no dados.js) ---------- */
function varrer() {
  const dia = diaISO(); if (varreuEm === dia || !PV.pronto) return; varreuEm = dia;
  guardarConcluidas();
}
function aoMudarDados() {
  varrer();
  gerarSePuder(agora());  // as acoes que se repetem (recorrencia.js): ao abrir e quando chegam dados (na nuvem, so logo depois de ler o banco)
  acertarPassos();  // os passos (passos.js): a conversao dos antigos e o acerto das maes, tambem so logo depois de ler o banco
  if (PV.pronto && Banco.nuvem && !lugarAquecido) { lugarAquecido = true; aquecerLugar(); }  // ao abrir: a 1a mudanca ja sai com lugar
  /* a aba aberta pelo endereco (#memoria, #planos) busca o que precisa, como se ele tivesse entrado nela: uma vez,
     com os dados e a conta prontos, e antes do desenho (a primeira tela ja mostra o "buscando") */
  if (PV.pronto && !entrouNaAbaDaPartida) { entrouNaAbaDaPartida = true; entrarNaAba(T.rota); }
  desenhar();
  if (typeof conferirAssistente === "function") conferirAssistente();  // o rascunho aberto no assistente pode ter mudado em outro aparelho
  if (folhaAtual && folhaAtual.viva) redesenharFolha("#nenhum");
  abrirItemDoEndereco();
  conexaoAvisarNaPartida();  // o link de outro banco pergunta antes de trocar (conexao.js); so na primeira vez
  if (typeof procConferirGuardadas === "function") procConferirGuardadas();  // as gravacoes guardadas no aparelho (telas-processos.js)
}

/* ---------- o que cada botao faz ---------- */
/* Os modulos que ficaram do 3.0 guardam as acoes deles em objetos proprios; as telas novas registram as suas. A busca
   (busca.js) carrega antes do nucleo e tambem entra por aqui: a lupa do cabecalho e a tecla /. */
registrarAcoes({
  ...ACOES_NATIVAS,
  ...ACOES_IA,
  ...ACOES_ARRASTAR,
  ...ACOES_ENTRAR,
  ...BUS_ACOES,
  "ver-foto"(d, bt) { abrirVisor(fotosDoBloco(bt), Number(d.k)); },
  "visor-fundo"(d, bt, ev) { tocouNoVisor(ev); },
  "visor-fechar"() { fecharVisor(); },
  "visor-passar"(d) { passarFoto(Number(d.dir)); },
});
registrarForms({ ...FORMS_ENTRAR, ...FORMS_ARRASTAR });

/* ---------- ouvir a pagina ---------- */
const ehCampo = el => /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
document.addEventListener("click", ev => {
  const alvo = ev.target.closest ? ev.target : ev.target.parentElement; if (!alvo) return;
  const aj = alvo.closest("[data-ajuda]"); if (aj) { ev.preventDefault(); return mostrarBalao(aj); }
  fecharBalao();
  if (alvo.id === "veu") { if (!toqueRepetido()) fecharFolha(); return; }  // o segundo toque de um toque duplo pode cair no fundo, quando a folha encolhe
  const ir = alvo.closest("[data-ir]");
  if (ir && ir.dataset.ir) { if (ir.dataset.fecha) fecharTodasAsFolhas(); return navegar(ir.dataset.ir, ir.dataset.sub); }
  const b = alvo.closest("[data-acao]");
  if (b) { const f = ACOES[b.dataset.acao]; if (f) f(b.dataset, b, ev); return; }
  const ctx = alvo.closest("[data-ctx]"); if (ctx) { T.ctx = ctx.dataset.ctx; return desenhar(); }
  const sub = alvo.closest("[data-sub]"); if (sub) { T.subs[T.rota] = sub.dataset.sub; return desenhar(); }
});
document.addEventListener("submit", ev => {
  const f = ev.target.closest("form[data-form]"); if (!f) return;
  ev.preventDefault(); const fn = FORMS[f.dataset.form]; if (!fn) return;
  if (fn(f) !== "folha") desenhar();
});
document.addEventListener("keydown", ev => {
  if ($("#visor")) {  // o visor por cima de tudo: so ele ouve o teclado
    if (ev.key === "Escape") { ev.preventDefault(); fecharVisor(); }
    else if (ev.key === "ArrowLeft") passarFoto(-1);
    else if (ev.key === "ArrowRight") passarFoto(1);
    return;
  }
  if (ev.key === "Escape") { if ($("#balao")) return fecharBalao(); if (folhaAtual) return fecharFolha(); }
  if (folhaAtual || ev.ctrlKey || ev.metaKey || ev.altKey || ehCampo(ev.target)) return;
  if ((ev.key === "+" || ev.key === "n") && typeof abrirCaptura === "function") { ev.preventDefault(); abrirCaptura(); }
  else if (ev.key === "/" && ACOES.busca) { ev.preventDefault(); ACOES.busca({}); }
});
/* as folhas e o endereco (popstate e hashchange) o nucleo cuida sozinho; aqui, so o visor */
window.addEventListener("popstate", () => { if ($("#visor")) fecharVisor(true); });

/* ---------- partida ---------- */
(function iniciar() {
  const r = location.hash.slice(1); if (TELAS[r]) T.rota = r;
  zerarEntradaDoHistorico();  // o F5 deixa na entrada o { pv } da folha que estava aberta
  $("#mais").addEventListener("click", () => { if (folhaAtual) fecharFolha(); else if (typeof abrirCaptura === "function") abrirCaptura(); });
  document.getElementById("voz-anotar").addEventListener("click", receberFraseDitada);  // o Ditado aperta o botao escondido
  desenhar();  // antes dos dados: o esqueleto
  Banco.ligar(aoMudarDados);
  lerItemDoEndereco();
  ligarNativo();
  if (Banco.nuvem) {
    Cap.fotos = Banco.fotos;
    window.addEventListener("online", () => Banco.voltouRede());
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && PV.pronto) { Banco.voltouRede(); aquecerLugar(); } });
  }
  setInterval(() => {
    if (varreuEm && varreuEm !== diaISO()) { varrer(); gerarNaViradaDoDia(agora()); desenhar(); }
    /* a internet fraca do 4G pode nunca "voltar" (online): as gravacoes guardadas tentam de novo a cada minuto */
    if (typeof procEnviarGuardadas === "function") procEnviarGuardadas({ calado: true, porTempo: true });
  }, 60000);
  setInterval(conferirLembretes, 20000);
})();
