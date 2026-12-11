"use strict";
/* O nucleo da cabine nova: o estado da tela (T), o registro do que cada modulo de tela sabe fazer, o desenho
   da pagina, a navegacao entre as abas, a pilha de folhas presa ao historico e as pecas que toda folha usa
   (brinde, confirmar, campos, trava do toque duplo).

   Cada modulo de tela, ao carregar, chama registrarTela("rota", fn), registrarAba(...), registrarAcoes({...}),
   registrarForms({...}) e registrarAjuda({...}). O acoes.js so liga os ouvintes da pagina e da a partida.

   Folhas em pilha: abrirFolha empilha e marca o historico (history.pushState({ pv: n })), entao o voltar do
   Android (popstate) fecha a folha de cima em vez de sair do app. fecharFolha fecha a de cima e, se foi ela
   que marcou o historico, volta uma entrada (history.back), cujo eco o popstate ignora. */

/* subs: a sub de cada aba (o segmento Hoje/Amanha/Semana mora em subs.hoje) */
const T = { rota: "hoje", subs: { hoje: "hoje", acoes: "todas", planos: "voos", memoria: "anotacoes" }, ctx: "", quem: "", fHora: "", fData: "", fRota: "", fLista: "",
  busca: "", planoAberto: null, processoAberto: null, ordenar: null, hangarFechado: new Set(), anotFechado: new Set(), torre: { ctx: "", min: 0 } };
const subAtual = () => T.subs[T.rota];
const Agenda = { estado: "indisponivel" };  // a Google Agenda saiu da pagina na 4.0; o nativo.js ainda pergunta por ela
const Cap = { fotos: null, ditado: null };   // o que este aparelho oferece: guardar fotos e anexos, ditar
const $ = (s, r) => (r || document).querySelector(s);

/* ---------- o registro dos modulos ---------- */
const TELAS = {}, ACOES = {}, FORMS = {}, ABAS = [];
function registrarTela(rota, fn) { TELAS[rota] = fn; }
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
function desenhar() {
  if (adiarDesenho()) return;  // arrastando (arrastar.js): a tela e refeita quando ele soltar
  const marca = T.rota + "|" + pilhaDeFolhas.length, mudou = desenhoAnterior !== null && marca !== desenhoAnterior;
  desenhoAnterior = marca;
  if (mudou && typeof document.startViewTransition === "function") document.startViewTransition(pintarPagina);
  else pintarPagina();
}
function pintarPagina() {
  const palco = document.getElementById("palco"), ativo = document.activeElement;
  const foco = ativo && ativo.id && palco.contains && palco.contains(ativo) ? { id: ativo.id, valor: ativo.value, ini: ativo.selectionStart, fim: ativo.selectionEnd } : null;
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
  preencherFotos(palco);
  preencherAnexos(palco);
  if (typeof ligarGestos === "function") ligarGestos(palco);  // gestos.js
  ligarArrastar();
  avisarAndroid();
  if (typeof atualizarCronometro === "function") atualizarCronometro();  // o timer de foco
}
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
  T.rota = rota;
  if (sub) T.subs[rota] = sub;
  if (rota !== "planos") { T.planoAberto = null; T.processoAberto = null; }
  if (location.hash !== "#" + rota && !noHistorico(() => history.replaceState(history.state, "", "#" + rota))) location.hash = rota;
  desenhar();
  if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);
}

/* ---------- folhas em pilha ---------- */
/* Uma folha: { desenhar(): html, cheia?, classe?, guardar?() (passa o que esta escrito nos campos para o estado
   dela), aoFechar?(), viva? (redesenha quando os dados mudam), ...o estado dela }. */
const pilhaDeFolhas = [];
let folhaAtual = null;  // a folha de cima, ou null
/* O historico pode faltar (pagina num quadro sem permissao): sem ele, a folha fecha so pelo X. */
function noHistorico(fazer) { try { fazer(); return true; } catch (e) { return false; } }
function abrirFolha(f) {
  if (f === folhaAtual) return redesenharFolha();
  guardarDigitado();  // a de baixo sai da tela: o que estava escrito nela vai para o estado dela
  pilhaDeFolhas.push(f);
  folhaAtual = f;
  f.empilhou = noHistorico(() => history.pushState({ pv: pilhaDeFolhas.length }, ""));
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
  if (!peloVoltar && f.empilhou) noHistorico(() => history.back());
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
  const fechadas = pilhaDeFolhas.splice(0).reverse(), marcadas = fechadas.filter(f => f.empilhou).length;
  folhaAtual = null;
  const veu = document.getElementById("veu"); if (veu) veu.remove();
  marcarMais(false);
  if (marcadas) noHistorico(() => history.go(-marcadas));
  for (const f of fechadas) if (f.aoFechar) f.aoFechar();
  desenhar();
}
/* O voltar do Android ou do navegador: fecha as folhas acima da entrada do historico onde ele chegou. O eco do
   history.back de fecharFolha chega com pv igual ao tamanho da pilha e nao fecha nada. */
function folhaVoltou(ev) {
  const pv = Number((ev && ev.state && ev.state.pv) || 0);
  let sobram = pilhaDeFolhas.length - pv;
  if (sobram <= 0) return;
  while (sobram-- > 0) tirarDoTopo(true);
  desenhar();
}
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("popstate", folhaVoltou);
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
function confirmar(texto, botao, fn) {
  botoesMudaram();  // ela abre onde estava o botao que a chamou
  abrirFolha({ classe: "pequena", aoConfirmar: fn, desenhar: () => cabecalhoFolha("Confirmar") + `<p class="pergunta">${esc(texto)}</p>` +
    rodape(`<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt forte" data-acao="confirmar-ok">${esc(botao)}</button>`) });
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
