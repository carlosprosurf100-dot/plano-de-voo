"use strict";
/* A partida da pagina e os ouvintes globais. Cada toque, formulario e tecla vai para o registro do nucleo
   (ACOES, FORMS); cada tela registra o que faz no proprio modulo.
   Cabine nova, primeira versao: a ponte do Ditado (voz.js), o anexar, a captura pelo teclado e as linhas
   rapidas globais entram junto com as telas que as usam. */

let varreuEm = "", lugarAquecido = false;

/* ---------- arrumacao diaria ---------- */
/* Uma vez por dia: o que foi concluido ate ontem vai para o arquivo. O passo concluido fica no plano. */
function guardarConcluidas() {
  const corte = inicioDoDia();
  for (const i of [...PV.itens.values()]) if (i.feitoEm && i.feitoEm < corte && ATIVAS.includes(i.lista) && i.lista !== "referencia") {
    Object.assign(i, { lista: "feito", hoje: null, dia: null, sapo: false });
    Banco.item(i);
  }
}
function varrer() {
  const dia = diaISO(); if (varreuEm === dia || !PV.pronto) return; varreuEm = dia;
  guardarConcluidas();
}
function aoMudarDados() {
  varrer();
  gerarSePuder(agora());  // as acoes que se repetem (recorrencia.js): ao abrir e quando chegam dados (na nuvem, so logo depois de ler o banco)
  if (PV.pronto && Banco.nuvem && !lugarAquecido) { lugarAquecido = true; aquecerLugar(); }  // ao abrir: a 1a mudanca ja sai com lugar
  desenhar();
  if (folhaAtual && folhaAtual.viva) redesenharFolha("#nenhum");
  abrirItemDoEndereco();
}

/* ---------- o que cada botao faz ---------- */
/* Os modulos que ficaram do 3.0 guardam as acoes deles em objetos proprios; as telas novas registram as suas. */
registrarAcoes({
  ...ACOES_NATIVAS,
  ...ACOES_IA,
  ...ACOES_ARRASTAR,
  "ver-foto"(d, bt) { abrirVisor(fotosDoBloco(bt), Number(d.k)); },
  "visor-fundo"(d, bt, ev) { tocouNoVisor(ev); },
  "visor-fechar"() { fecharVisor(); },
  "visor-passar"(d) { passarFoto(Number(d.dir)); },
  "entrar-voltar"() { Entrar.etapa = "email"; Entrar.erro = ""; desenhar(); },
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
window.addEventListener("popstate", () => { if ($("#visor")) fecharVisor(true); });  // as folhas o nucleo fecha sozinho
window.addEventListener("hashchange", () => { if (lerItemDoEndereco()) return; const r = location.hash.slice(1); if (TELAS[r] && r !== T.rota) navegar(r); });

/* ---------- partida ---------- */
(function iniciar() {
  const r = location.hash.slice(1); if (TELAS[r]) T.rota = r;
  $("#mais").addEventListener("click", () => { if (folhaAtual) fecharFolha(); else if (typeof abrirCaptura === "function") abrirCaptura(); });
  desenhar();
  Banco.ligar(aoMudarDados);
  lerItemDoEndereco();
  ligarNativo();
  if (Banco.nuvem) {
    Cap.fotos = Banco.fotos;
    window.addEventListener("online", () => Banco.voltouRede());
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && PV.pronto) { Banco.voltouRede(); aquecerLugar(); } });
  }
  setInterval(() => { if (varreuEm && varreuEm !== diaISO()) { varrer(); gerarNaViradaDoDia(agora()); desenhar(); } }, 60000);
})();
