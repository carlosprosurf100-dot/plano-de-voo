"use strict";
/* Entrar na conta (e-mail -> codigo de 6 digitos) e as fotos que vem do banco. */

const Entrar = { email: "", etapa: "email", enviando: false, erro: "" };

function telaEntrar() {
  const passo = Entrar.etapa === "email"
    ? `<form data-form="entrar-email" class="secao" autocomplete="on">
         <label class="rotulo" for="entrar-email">Seu e-mail</label>
         <input type="email" id="entrar-email" name="email" inputmode="email" autocomplete="email" required value="${esc(Entrar.email)}" placeholder="voce@exemplo.com">
         <button class="bt forte" type="submit"${Entrar.enviando ? " disabled" : ""}>${Entrar.enviando ? "Enviando…" : "Enviar o código"}</button>
       </form>`
    : `<form data-form="entrar-codigo" class="secao" autocomplete="one-time-code">
         <p class="sub">Mandamos um código de 6 números para <b>${esc(Entrar.email)}</b>. Ele vale por 10 minutos.</p>
         <label class="rotulo" for="entrar-codigo">Código</label>
         <input type="text" id="entrar-codigo" name="codigo" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" class="mono" style="font-size:1.6rem;letter-spacing:.4em">
         <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="bt forte" type="submit"${Entrar.enviando ? " disabled" : ""}>${Entrar.enviando ? "Conferindo…" : "Entrar"}</button>
         <button class="bt leve" type="button" data-acao="entrar-voltar">Trocar o e-mail</button></div>
       </form>`;
  return `<header class="topo"><div><div class="rotulo">Plano de Voo</div><h1>Entrar ${ajuda("entrar")}</h1></div></header>
    <div class="voo-do-dia"><div class="pista"></div><div class="aviao" style="left:8%">${ICO.aviao}</div><div class="txt">pista liberada</div></div>
    ${Entrar.erro ? `<div class="aviso">${esc(Entrar.erro)}</div>` : ""}${passo}
    <p class="sub">Você entra uma vez em cada aparelho. Depois ele lembra.</p>`;
}

function mensagemDeLogin(e) {
  const m = String((e && (e.message || e.msg)) || "").toLowerCase();
  if (m.includes("expired") || m.includes("invalid") || m.includes("token")) return "Código errado ou vencido. Confira e tente de novo, ou peça outro.";
  if (m.includes("rate") || m.includes("too many") || m.includes("security purposes")) return "Muitos pedidos de código em pouco tempo. Espere um minuto e tente de novo.";
  if (m.includes("signups not allowed") || m.includes("not allowed")) return "Este e-mail não tem acesso a este Plano de Voo.";
  if (m.includes("fetch") || m.includes("network")) return "Sem conexão. Confira a internet e tente de novo.";
  return "Não deu certo agora. Tente de novo em instantes.";
}

const FORMS_ENTRAR = {
  async "entrar-email"(f) {
    Entrar.email = f.email.value.trim().toLowerCase();
    Entrar.enviando = true; Entrar.erro = ""; desenhar();
    try { await Banco.enviarCodigo(Entrar.email); Entrar.etapa = "codigo"; }
    catch (e) { Entrar.erro = mensagemDeLogin(e); }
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
