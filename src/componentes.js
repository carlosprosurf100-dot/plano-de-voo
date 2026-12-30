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
/* ---------- o menu de abas que expande (Memoria, Acoes e Planos) ---------- */
/* aberto ou fechado so na memoria; escolher uma aba fecha (as acoes "*-sub" de cada tela) */
const MENU_ABERTO = { memoria: false, acoes: false, planos: false };
const MENU_CLASSE = { memoria: "mem-subs", acoes: "ac-subs", planos: "pl-subs" };
/* A fileira de abas com o "Mais" no fim: aberta, todas as abas aparecem em linhas, sem arrastar. O botao so aparece
   quando alguma aba nao cabe (data-transborda, medido depois de cada desenho) ou com o menu aberto (estilo.css). */
function menuDeAbas(nome, itens, atual, acao, chave, rotulo) {
  const aberto = !!MENU_ABERTO[nome];
  return `<nav class="menu-abas ${MENU_CLASSE[nome]}" data-menu="${nome}" aria-label="${rotulo}"${aberto ? " data-aberto" : ""}>${pilulas(itens, atual, acao)}` +
    `<button type="button" class="pilula menu-mais" data-acao="menu-abas" data-v="${nome}" aria-expanded="${aberto}" aria-label="${aberto ? "Mostrar menos abas" : "Mostrar todas as abas"}">${aberto ? "▴ Menos" : "▾ Mais"}</button>${ajuda(chave)}</nav>`;
}
/* Mede sem o botao (ele tira largura da fileira: numa janela que alargou, ficaria para sempre). Aberta, a fileira quebra
   de linha e nunca transborda: o data-aberto segura o botao. Fechada, o botao que apareceu pode ter coberto a escolhida:
   mostrarEscolhidas rola so a fileira (scrollIntoView rolaria tambem a pagina, a cada dado que chega). */
function marcarMenusQueTransbordam(raiz = document) {
  if (!raiz || typeof raiz.querySelectorAll !== "function") return;
  for (const menu of raiz.querySelectorAll(".menu-abas")) {
    const trilho = menu.querySelector(".trilho");
    if (!trilho) continue;
    menu.toggleAttribute("data-transborda", false);
    menu.toggleAttribute("data-transborda", trilho.scrollWidth > trilho.clientWidth + 1);
    if (!menu.hasAttribute("data-aberto")) mostrarEscolhidas(menu);
  }
}
/* a janela mudou de largura, ou as letras de verdade chegaram depois do desenho: mede de novo */
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("resize", () => marcarMenusQueTransbordam());
if (typeof document !== "undefined" && document.fonts && document.fonts.addEventListener)
  document.fonts.addEventListener("loadingdone", () => marcarMenusQueTransbordam());
/* abrir e fechar mudam os botoes de lugar debaixo do dedo: o segundo toque e eco (trava do toque duplo, nucleo.js) */
registrarAcoes({ "menu-abas"(d) { if (toqueRepetido()) return; botoesMudaram(); MENU_ABERTO[d.v] = !MENU_ABERTO[d.v]; desenhar(); } });
/* escolher uma aba fecha o menu; estando aberto, os botoes mudam de lugar */
function fecharMenuDeAbas(nome) { if (MENU_ABERTO[nome]) botoesMudaram(); MENU_ABERTO[nome] = false; }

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
