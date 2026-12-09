"use strict";
/* O Registro (Arquivo) e o Historico (ficha): o que o banco anotou de cada criacao, mudanca e exclusao.
   As frases vem de registro.js; aqui ficam so a tela e os toques.

   Regras:
   - desenhar nunca espera a rede: so os toques (async) buscam, e redesenham quando a resposta chega;
   - todo texto que volta do banco (titulos, valores de antes e de depois) passa por esc();
   - cada linha e desenhada dentro do proprio try: uma linha estranha fica de fora e a tela continua;
   - a ordem e as paginas seguem o id (a ordem em que o banco anotou); o dia segue `em`;
   - sem banco (sem internet, previa, banco ainda sem a tabela): "O histórico aparece com internet." */

const R = { linhas: [], estado: "nada", fim: false, primeiras: new Map() };  // estado: nada | carregando | ok | sem
const REGISTRO_POR_VEZ = 100, HISTORICO_POR_ITEM = 50;
const HISTORICO_SEM_BANCO = "O histórico aparece com internet.";
let registroVez = 0, registroMais = false, historicoVez = 0;  // a leitura que vale (a mais nova) e o Ver mais no ar

const linhaDoLogValida = l => !!l && typeof l === "object" && Number.isFinite(new Date(l.em).getTime());
const diaMesDoLog = em => { const d = new Date(em); return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`; };
const dataHoraDoLog = em => diaMesDoLog(em) + " " + horaCurta(em);
const frasesEmHtml = frases => frases.map(f => `<span>${esc(f)}</span>`).join("");
const LINHA_DO_LOG = 'class="ficha" style="grid-template-columns:minmax(0,1fr);min-height:0"';

/* "14:32 · PC · site · ver no mapa"; na ficha vem com o dia: "05/12 14:32 · …" */
function topoDoLog(l, numeros, comDia) {
  const lugar = textoDoLugar(l.lugar);
  return `<span class="apagado mono" style="font-size:.82rem">${esc(comDia ? dataHoraDoLog(l.em) : horaCurta(l.em))} · ${esc(rotuloDaLinha(l, numeros))}${
    lugar ? ` · <a href="${esc(lugar.url)}" target="_blank" rel="noopener">${esc(lugar.texto)}</a>` : ""}</span>`;
}
function semInternetDoLog(l) { const s = semInternet(l); return s ? `<span class="apagado" style="font-size:.85rem">${esc(s)}</span>` : ""; }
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

/* ---------- Registro (Arquivo) ---------- */
/* Le a primeira pagina (de novo, a cada entrada) ou, com `mais`, as 100 seguintes a partir da ultima. */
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
  const ligado = lugarLigado();
  return `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="reg-lugar" data-acao="reg-lugar"${ligado ? " checked" : ""} style="width:20px;height:20px"> Guardar o lugar de cada mudança</label>${ajuda("lugar")}</div>
    ${ligado && Lugar.negado ? '<div class="aviso"><span>O aparelho não deixou. Libere a localização do Plano de Voo nas configurações.</span></div>' : ""}
    ${corpoDoRegistro()}`;
}
function corpoDoRegistro() {
  if (R.estado === "sem") return `<div class="vazio">${HISTORICO_SEM_BANCO}</div>`;
  if (R.estado !== "ok") return '<div class="vazio">Buscando o histórico…</div>';
  if (!R.linhas.length) return '<div class="vazio">Nada registrado ainda.</div>';
  const termo = T.busca.trim().toLowerCase(), agoraMs = agora();
  const pos = new Map(R.linhas.map((l, k) => [l, k]));
  const visiveis = R.linhas.filter(l => linhaDoLogValida(l) && !linhaDoRegistroEscondida(l) && (!termo || String(l.titulo || "").toLowerCase().includes(termo)));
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
  const mais = R.fim ? "" : `<div><button class="bt" data-acao="reg-mais"${registroMais ? " disabled" : ""}>Ver mais</button></div>`;
  if (!dias.length) return (termo ? vazio("Nada aqui", "Nenhum item com esse texto.") : '<div class="vazio">Nada registrado ainda.</div>') + mais;
  return dias.map(d => secao(esc(d.dia), "", `<div class="fichas">${d.html.join("")}</div>`)).join("") + mais;
}
/* Uma linha: a hora, quem e onde; o titulo; as frases. Linha de item ou de plano abre ao tocar.
   A rajada de "so mudou a ordem" vira uma linha so, que nao abre nada. */
function linhaDoRegistro(x, k, numeros, agoraMs) {
  if (x.grupo) return `<div ${LINHA_DO_LOG}><div class="corpo">${topoDoLog(x.linhas[0], numeros)}<span>${esc(fraseDoGrupo(x))}</span></div></div>`;
  const l = x, atual = l.tabela === "itens" ? acharItem(l.alvo) : undefined;
  const miolo = (l.titulo ? `<span class="titulo">${esc(l.titulo)}</span>` : "") + frasesEmHtml(frasesDaLinha(l, { atual, agoraMs })) + semInternetDoLog(l);
  const abre = (l.tabela === "itens" || l.tabela === "planos") && k != null;
  return `<div ${LINHA_DO_LOG}><div class="corpo" style="padding-bottom:0">${topoDoLog(l, numeros)}</div>${
    abre ? `<button class="corpo" data-acao="reg-abrir" data-k="${k}" style="padding-top:2px">${miolo}</button>` : `<div class="corpo" style="padding-top:2px">${miolo}</div>`}</div>`;
}

/* ---------- Historico (no fim da ficha) ---------- */
/* H = { aberto, estado, linhas }, guardado em folhaAtual.H. Recolhido nao busca nada. */
function blocoHistorico(it, H) {
  const h = H || { aberto: false, estado: "nada", linhas: [] };
  const topo = `<div style="display:flex;gap:6px;align-items:center"><button type="button" class="bt leve" data-acao="hist-abrir" data-id="${esc(it.id)}" aria-expanded="${!!h.aberto}">${h.aberto ? "▾" : "▸"} Histórico</button>${ajuda("historico")}</div>`;
  return h.aberto ? topo + `<div class="fichas">${corpoDoHistorico(it, h)}</div>` : topo;
}
function corpoDoHistorico(it, h) {
  if (h.estado === "sem") return `<p class="sub">${HISTORICO_SEM_BANCO}</p>`;
  if (h.estado !== "ok") return '<p class="sub">Buscando o histórico…</p>';
  const linhas = Array.isArray(h.linhas) ? h.linhas : [];
  const criado = Number(it.criado), temCriado = Number.isFinite(criado) && criado > 0;
  const criadoAntes = () => `<p class="sub">Criado em ${esc(diaMesDoLog(criado))} às ${esc(horaCurta(criado))} (antes do registro começar)</p>`;
  /* nenhuma linha: item de antes do registro que ninguem mexeu desde entao. Se ainda esta na fila deste
     aparelho, o banco nem soube dele: ai nao ha o que dizer. */
  if (!linhas.length) return temCriado && !naFilaDoAparelho(it.id) ? criadoAntes() : '<p class="sub">Nada registrado ainda.</p>';
  const agoraMs = agora(), numeros = numerosDosAparelhos(linhas);
  const html = linhas.map(l => {
    try {
      if (!linhaDoLogValida(l)) return "";
      return `<div ${LINHA_DO_LOG}><div class="corpo">${topoDoLog(l, numeros, true)}${frasesEmHtml(frasesDaLinha(l, { atual: it, agoraMs }))}${semInternetDoLog(l)}</div></div>`;
    } catch (e) { return ""; }  // linha estranha: fica de fora
  }).join("");
  /* item de antes do registro: nenhuma linha "criou". Com 50 linhas, o "criou" pode so estar mais para tras. */
  const antes = linhas.length < HISTORICO_POR_ITEM && !linhas.some(l => l && l.acao === "criou") && temCriado ? criadoAntes() : "";
  return html + antes;
}
/* A mudanca deste item ainda espera a internet neste aparelho (a fila e lida do aparelho, sem rede). */
function naFilaDoAparelho(id) {
  try { return typeof Banco.idsPendentes === "function" && Banco.idsPendentes().includes(id); } catch (e) { return false; }
}
/* Redesenha so o bloco: refazer a ficha apagaria o que ele ja digitou nos outros campos. */
function redesenharHistorico(f) {
  if (!f || folhaAtual !== f) return;
  const el = document.getElementById("e-hist"), it = acharItem(f.id);
  if (el && it) el.innerHTML = blocoHistorico(it, f.H);
}

/* ---------- Como era: o item apagado, so para ler ---------- */
function abrirComoEra(linha) {
  const c = linha && linha.campos && typeof linha.campos === "object" ? linha.campos : {};
  const antes = k => (Array.isArray(c[k]) ? c[k][0] : null);
  const titulo = antes("titulo") != null ? antes("titulo") : linha.titulo, lista = antes("lista"), nota = antes("nota"), rota = antes("rota");
  const campo = (rotulo, valor, estilo) => `<div class="campo"><span class="rotulo">${rotulo}</span><div style="overflow-wrap:anywhere${estilo || ""}">${valor}</div></div>`;
  abrirFolha({
    comoEra: true,
    desenhar() {
      let quem = "";
      try { quem = `Apagado em ${dataHoraDoLog(linha.em)} · ${rotuloDaLinha(linha, numerosDosAparelhos(R.linhas))}`; } catch (e) { quem = ""; }
      return cabecalho("Como era", "registro") + `
        ${quem ? `<p class="sub">${esc(quem)}</p>` : ""}
        <p style="overflow-wrap:anywhere"><b>${esc(titulo == null || titulo === "" ? "(sem título)" : titulo)}</b></p>
        <div class="linha2">${campo("Lista", esc(lista ? regListaNome(lista) : "—"))}${rota ? campo("Rota", esc(nomeDaPasta(rota, antes("sub")))) : ""}</div>
        ${campo("Detalhes", nota == null || nota === "" ? "—" : esc(nota), ";white-space:pre-wrap")}
        <div class="rodape"><button class="bt" data-acao="fechar-folha">Fechar</button></div>`;
    },
  });
}

/* ---------- toques ---------- */
const ACOES_REGISTRO = {
  /* Abre (busca as 50 linhas mais novas do item) ou recolhe. A resposta so desenha se a ficha ainda for a mesma. */
  async "hist-abrir"(d) {
    const f = folhaAtual, H = f && f.H;
    if (!H || !f.E || f.id !== d.id) return;
    if (H.aberto) { H.aberto = false; return redesenharHistorico(f); }
    Object.assign(H, { aberto: true, estado: "carregando", linhas: [] });
    const vez = ++historicoVez;
    redesenharHistorico(f);
    let linhas = null;
    try { linhas = await Banco.historico({ tabela: "itens", alvo: d.id, limite: HISTORICO_POR_ITEM }); } catch (e) { linhas = null; }
    if (vez !== historicoVez || folhaAtual !== f || f.H !== H || !H.aberto) return;
    H.linhas = Array.isArray(linhas) ? linhas : [];
    H.estado = Array.isArray(linhas) ? "ok" : "sem";
    redesenharHistorico(f);
    if (H.estado === "ok") await pedirPrimeirasVezes(H.linhas, () => redesenharHistorico(f));
  },
  "reg-mais"() { return carregarRegistro(true); },
  /* Item: a ficha (o concluido e o do lixo sao buscados antes). Apagado de vez: Como era, de qualquer linha
     dele, com a linha "apagou" (a unica que traz tudo o que ele era). Plano: a tela dele. */
  async "reg-abrir"(d) {
    const l = R.linhas[Number(d.k)];
    if (!l || typeof l !== "object") return;
    if (l.tabela === "planos") return abrirPlano(l.alvo);
    if (l.tabela !== "itens") return;
    if (!acharItem(l.alvo)) { try { await Banco.buscarArquivo(); } catch (e) { /* sem rede: fica o que ha aqui */ } }
    if (acharItem(l.alvo)) return abrirEdicao(l.alvo);
    const apagou = l.acao === "apagou" ? l : R.linhas.find(x => x && x.tabela === l.tabela && x.alvo === l.alvo && x.acao === "apagou");
    if (apagou) return abrirComoEra(apagou);
    brinde("Este item não está neste aparelho agora.");
  },
  /* A chave e gravada ANTES de pedir a posicao: pedirPosicao nao pede nada com o lugar desligado. */
  async "reg-lugar"() {
    const ligar = !lugarLigado();
    Banco.cfg({ "registro.lugar": ligar });
    desenhar();
    if (!ligar) return;
    await pedirPosicao(true);  // o "nao deixou" aparece ja, e nao so na proxima mudanca
    desenhar();
  },
};
