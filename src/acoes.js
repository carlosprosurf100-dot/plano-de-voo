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
  aplicarPagosDoCelular(agora());  // o "Paguei" da notificacao (financeiro-acoes.js), tambem so logo depois de ler o banco
  /* o nome da lista na frente (listas-nome.js): "lista filmes, Interestelar" que chegou na caixa vai para Filmes, na
     nuvem so com o banco recem-lido, e quem esta com o app aberto ve o aviso. So aqui: o MCP nao carrega este arquivo. */
  const levados = levarPeloNome(agora());
  if (levados.length) entAvisarLevados(levados);
  /* os cartoes da lembranca (lembranca.js): com a vez pedida (ao abrir, ou na volta depois de 15 min), os proximos da
     fila das listas, na nuvem so com o banco recem-lido. Tambem so aqui: o MCP nao escolhe. */
  lembrarSePuder(agora());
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
  /* a volta para a tela depois de 15 min conta como abertura: troca os cartoes da lembranca (lembranca.js). Sem nuvem
     escolhe ja; na nuvem, quem escolhe e o aoMudarDados da releitura do voltouRede (o ouvinte abaixo) */
  document.addEventListener("visibilitychange", () => { if (lbAoMudarVisibilidade(document.visibilityState, agora()) && !Banco.nuvem && lembrarSePuder(agora())) desenhar(); });
  /* o mesmo para o bloco Sem data (semdata.js): a volta pede outra tarefa e redesenha na hora, tambem na nuvem (a
     releitura pode demorar ou nao vir, e o cartao nao deve trocar debaixo do dedo) */
  document.addEventListener("visibilitychange", () => { if (sdAoMudarVisibilidade(document.visibilityState, agora())) desenhar(); });
  if (Banco.nuvem) {
    Cap.fotos = Banco.fotos;
    window.addEventListener("online", () => Banco.voltouRede());
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && PV.pronto) { Banco.voltouRede(); aquecerLugar(); } });
  }
  setInterval(() => {
    /* a virada do dia com o app aberto: a arrumacao e as acoes que se repetem. Os cartoes da lembranca nao trocam aqui:
       so a cada abertura */
    if (varreuEm && varreuEm !== diaISO()) { varrer(); gerarNaViradaDoDia(agora()); desenhar(); }
    /* a internet fraca do 4G pode nunca "voltar" (online): as gravacoes guardadas tentam de novo a cada minuto */
    if (typeof procEnviarGuardadas === "function") procEnviarGuardadas({ calado: true, porTempo: true });
  }, 60000);
  setInterval(conferirLembretes, 20000);
})();
