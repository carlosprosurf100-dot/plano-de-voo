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
const T = { rota: "hoje", subs: { hoje: "hoje", acoes: "todas", planos: "voos", memoria: "listas" }, ctx: "", quem: "", fHora: "", fData: "", fRota: "", fLista: "",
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
  if (typeof aplicarBlocos === "function") aplicarBlocos(palco);  // blocos.js: a chave de cada bloco e os escondidos
  mostrarEscolhidas(palco);
  marcarMenusQueTransbordam();  // componentes.js: o "Mais" do menu de abas
  preencherFotos(palco);
  preencherAnexos(palco);
  voltarPosicoes(palco);
  if (typeof ligarGestos === "function") ligarGestos(palco);  // gestos.js
  if (typeof ligarBlocos === "function") ligarBlocos(palco);  // blocos.js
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
  if (trocou) for (const k in MENU_ABERTO) MENU_ABERTO[k] = false;  // componentes.js: o menu de abas volta fechado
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
