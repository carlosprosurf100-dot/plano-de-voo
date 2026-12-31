"use strict";
/* captura.js: o "+" e o despejo mental. O estado C, a folha de captura com os 9 tipos, capturar(), a pergunta
   das varias linhas (N itens ou um so) quando a caixa de entrada (ou uma lista) recebe varias linhas, e os anexos da captura (foto, print,
   audio, PDF). A aba Entrada (telas-entrada.js) usa o mesmo C: o campo grande dela e uma captura do tipo "entrada".
   O tipo Lista guarda direto numa lista (a ultima usada fica marcada, lembrada no aparelho); na Entrada, o texto que
   comeca com o nome de uma lista ("lista filmes, Interestelar") vai direto para ela (a regra mora em listas-nome.js).

   Timer, torre e plano sao de outras partes (iniciarTimer, abrirTorre, capturarPlano): chamados so quando existem.
   Os anexos sobem por Cap.fotos.upload (o mesmo balde das fotos, ate 50 MB): imagem vai para C.fotos (caminho),
   o resto para C.anexos ({ caminho, tipo, nome }). O envio nao segura a tela; o que termina de subir depois de a
   captura ser guardada entra direto no item salvo. */

const C = { tipo: "entrada", texto: "", fotos: [], anexos: [], vira: "entrada", pasta: { rota: "", sub: "" }, lembrete: "", alarme: "", lista: "" };
const TIPOS_DE_CAPTURA = [["entrada", "Entrada", ICO.entrada], ["lista", "Lista", ICO.lista], ["tarefa", "Tarefa", ICO.acoes], ["hoje", "Para hoje", ICO.hoje], ["lembrete", "Lembrete", ICO.sino],
  ["timer", "Timer", ICO.relogio], ["plano", "Plano", ICO.planos], ["torre", "O que faço?", ICO.torre], ["despejo", "Despejo mental", ICO.despejo]];
const LIMITE_DO_ANEXO = 50 * 1024 * 1024;  // o balde "fotos" aceita ate 50 MB por arquivo
/* como cada tipo de texto se apresenta: [rotulo, chave do "?", dica do campo] */
const CAMPO_DA_CAPTURA = { entrada: ["Caixa de entrada", "entrada", "O que está na sua cabeça? Sem organizar."],
  lista: ["O que guardar", "listamais", "Um filme, um livro, uma ideia, um link."], tarefa: ["Próxima ação", "proximas", "Qual é a ação? Um passo concreto."],
  hoje: ["Entra na lista de hoje", "hoje", "O que você vai fazer hoje?"], plano: ["Plano de voo", "planos", "Aonde você quer chegar?"], despejo: ["Despejo mental", "despejo", "Uma coisa por linha."] };
const GUARDADO_NA_CAPTURA = { entrada: "Guardado na caixa de entrada.", tarefa: "Próxima ação criada.", hoje: "Entrou na lista de hoje.", lembrete: "Lembrete criado.",
  plano: "A tela de planos chega em breve: guardei como próxima ação." };
const CAP_CHAVE_LISTA = "pv:lista-do-mais";  // a ultima lista usada no tipo Lista, so neste aparelho
/* de onde o item veio, como a Entrada mostra: o Ditado do PC, o Compartilhar do celular, o Atalho do iPhone, um agente, esta pagina */
const NOMES_DA_ORIGEM = { voz: "voz", compartilhado: "compartilhado", atalho: "atalho do iPhone", agente: "agente", pagina: "digitado" };

registrarAjuda({
  novo: ["O que criar", "Entrada guarda sem decidir nada. Lista guarda direto numa das suas listas. Tarefa vira próxima ação. Para hoje entra na lista de hoje. Lembrete toca no dia e na hora. Timer liga um relógio de foco. Plano abre o assistente. O que faço? mostra a próxima missão. Despejo mental guarda várias linhas de uma vez."],
  varias: ["Várias linhas", "Cada linha pode virar um item separado da caixa de entrada, para você decidir um por um na triagem. Ou tudo vira um item só: a primeira linha é o título e o resto fica como nota."],
  variaslista: ["Várias linhas", "Cada linha pode virar um item separado da lista, na ordem em que você escreveu. Ou tudo vira um item só: a primeira linha é o título e o resto fica como nota. A foto e o anexo vão com o primeiro."],
  qualista: ["Em qual lista", "A lista que recebe o que você escrever. A última que você usou aqui vem marcada (vale para este aparelho). Para criar uma lista nova, vá em Memória › Listas."],
  listamais: ["Guardar numa lista", "O que não é tarefa: um filme para ver, um livro, uma ideia, um link. Vai direto para a lista escolhida, sem passar pela triagem, e não toca nem entra em Hoje. Na Entrada também dá: comece com o nome da lista, como \"lista filmes, Interestelar\"."],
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
    const linhas = C.tipo === "despejo" || !!(el && el.dataset && el.dataset.linhas);  // o despejo e o campo de uma ideia por linha
    const junto = (String(antes).trim() ? String(antes).replace(/\s+$/, "") + (linhas ? "\n" : " ") : "") + dito;
    if (el) el.value = junto;
    if (alvo === "c-texto" || alvo === "entrada-texto") C.texto = junto;  // outro campo (as percepcoes) nao e o rascunho da captura
  };
  rec.onerror = ev => { if (ev && /not-allowed/.test(ev.error || "")) brinde("O navegador não deixou usar o microfone. Libere o microfone nas permissões do site."); };
  rec.onend = () => { capVoz = null; capMarcarMic(); };
  capVoz = { rec, alvo };
  try { rec.start(); } catch (e) { capVoz = null; return brinde("Não consegui ligar o microfone agora."); }
  capMarcarMic();
}
/* O botao de microfone de um campo (alvo: o id do campo); sem o ditado do navegador, nada. As Percepcoes usam so ele. */
function botaoDeDitar(alvo) {
  const ouvindo = !!capVoz && capVoz.alvo === alvo;
  return capTemVoz() ? `<button type="button" class="bt-icone mic${ouvindo ? " ouvindo" : ""}" data-acao="cap-mic" data-alvo="${alvo}" aria-pressed="${ouvindo}" aria-label="Ditar">${ICO.mic}</button>${ajuda("ditar")}` : "";
}
/* Os botoes de microfone e de anexo de um campo de captura (alvo: o id do campo). */
function botoesDaCaptura(alvo) {
  const mic = botaoDeDitar(alvo);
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
  Object.assign(C, { texto: "", fotos: [], anexos: [], vira: "entrada", pasta: { rota: "", sub: "" }, lembrete: "", alarme: "", lista: "" });
  const el = document.getElementById("entrada-texto");  // o campo da aba Entrada mostra o mesmo C
  if (el) el.value = "";
}
const capNoPC = () => { try { return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(pointer: fine)").matches; } catch (e) { return false; } };
function capDesenhar() {
  const t = C.tipo;
  const tipos = `<div class="tipos cap-tipos" role="group" aria-label="O que você quer criar">${TIPOS_DE_CAPTURA.map(([k, nome, ico]) =>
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
    corpo = (t === "lista" ? campo("Em qual lista", pilulas(listasCompletas().map(l => [l.id, l.nome]), capListaEscolhida(), "cap-lista"), "qualista") : "") +
      campo(rotulo, `<textarea id="c-texto" data-foco rows="${despejo ? 8 : 3}" placeholder="${dica}">${esc(C.texto)}</textarea>`, chave) +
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
  if ((t === "entrada" || t === "lista") && linhas.length >= 2) return abrirDespejo(linhas.length, t === "lista");
  if (t === "lista") return capNaLista(capListaEscolhida(), [{ titulo: linhas[0] || capTituloSemTexto() }], true);
  if (t === "entrada") {  // "lista filmes, Interestelar": vai direto, mesmo sem internet (vai para a fila como qualquer item)
    const achou = listaPeloNome(texto, listasCompletas());
    if (achou) return capNaLista(achou.id, [{ titulo: achou.resto }], false, `Foi para ${listaPorId(achou.id).nome}.`);
  }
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
/* Guarda na lista (o tipo Lista e o nome da lista na Entrada): as fotos e os anexos da captura vao com o primeiro. O
   Desfazer tira o que nasceu. lembrar: a lista vira a marcada do tipo Lista neste aparelho. */
function capNaLista(listaId, novos, lembrar, texto) {
  novos[0] = Object.assign({}, novos[0], { fotos: C.fotos.slice(), anexos: C.anexos.slice() });
  let r;
  try { r = guardarNaLista(listaId, novos); } catch (e) { return brinde(e.message); }
  if (lembrar) gravarNoAparelho(CAP_CHAVE_LISTA, listaId);
  const L = listaPorId(listaId);
  capDepoisDeGravar(r.itens, texto || (r.itens.length === 1 ? `Guardado em ${L.nome}.` : `${r.itens.length} itens guardados em ${L.nome}.`));
}
/* A lista marcada no tipo Lista: a que ele tocou agora, senao a ultima usada neste aparelho, senao Um dia. */
function capListaEscolhida() {
  for (const id of [C.lista, lerDoAparelho(CAP_CHAVE_LISTA)]) if (id && listaPorId(id)) return id;
  return LISTA_UMDIA;
}
/* A pergunta das varias linhas, a mesma na Entrada, no tipo Lista e na linha de baixo de uma lista: N itens ou um so?
   onde: "da caixa de entrada" ou "da lista"; marca: o que a folha leva (quem responde a acha por ela); um e todos: as
   acoes dos dois botoes. */
function perguntarLinhas(n, { onde, chave, marca, um, todos }) {
  botoesMudaram();  // a pergunta abre onde estava o botao de guardar
  abrirFolha(Object.assign({ classe: "pequena", desenhar: () => cabecalhoFolha("Várias linhas", chave) +
    `<p class="pergunta">${n} itens ou 1?</p><p class="sub">Cada linha pode virar um item ${onde}, ou tudo fica num item só, com o resto como nota.</p>` +
    rodape(`<button type="button" class="bt" data-acao="${um}">1 item com nota</button><button type="button" class="bt forte" data-acao="${todos}">${n} itens</button>`) }, marca));
}
/* Varias linhas na caixa de entrada (ou no tipo Lista): N itens separados ou 1 item com nota? */
function abrirDespejo(n, naLista) {
  perguntarLinhas(n, naLista ? { onde: "da lista", chave: "variaslista", marca: { despejo: true }, um: "despejo-1", todos: "despejo-n" }
    : { onde: "da caixa de entrada", chave: "varias", marca: { despejo: true }, um: "despejo-1", todos: "despejo-n" });
}
function capDespejar(separado) {
  const texto = String(C.texto || "").trim(), linhas = capLinhas(texto);
  if (!linhas.length) return fecharFolha();
  if (C.tipo === "lista") {
    const [titulo, ...resto] = texto.split("\n");
    return capNaLista(capListaEscolhida(), separado ? linhas.map(l => ({ titulo: l })) : [{ titulo: titulo.trim(), nota: resto.join("\n").trim() }], true);
  }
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
  /* o tipo Lista: qual lista recebe (o que estava escrito fica) */
  "cap-lista"(d) {
    capGuardar();
    if (listaPorId(d.v)) C.lista = d.v;
    botoesMudaram();
    redesenharFolha("#c-texto");
  },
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
