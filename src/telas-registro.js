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
