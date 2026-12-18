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
