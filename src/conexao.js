"use strict";
/* Qual banco este aparelho usa. Tres jeitos, nesta ordem: o link #conectar= (quem recebe o link de quem montou o banco),
   a conexao guardada no aparelho (pv:banco) e o banco padrao (config.js). Sem efeito ao carregar: so funcoes e o estado
   Conexao; quem chama a partida e o config.js. A chave do link tem que ser a PUBLICA (anon) do proprio projeto. */
const SITE_DO_PLANO = "https://carlosprosurf100-dot.github.io/plano-de-voo/";
const CONEXAO_CHAVE = "pv:banco";
/* atual: a conexao em uso; pedido: link de outro banco que nao foi aceito porque o aparelho tem coisa nao enviada;
   linkInvalido: abriram um #conectar= que nao vale */
const Conexao = { atual: null, pedido: null, linkInvalido: false };

/* base64url (sem os "=") <-> texto UTF-8 */
function conexaoTexto64(b64) {
  const limpo = String(b64).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(limpo + "=".repeat((4 - (limpo.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}
function conexao64Texto(texto) {
  const bytes = new TextEncoder().encode(texto);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function conexaoJson64(b64) {
  try { return JSON.parse(conexaoTexto64(b64)); } catch (e) { return null; }
}

/* a chave tem que ser um JWT de tres partes, role anon, do mesmo ref */
function conexaoChaveVale(chave, ref) {
  if (typeof chave !== "string") return false;
  const partes = chave.split(".");
  if (partes.length !== 3 || !partes.every(p => /^[A-Za-z0-9_-]+$/.test(p))) return false;
  const corpo = conexaoJson64(partes[1]);
  return !!corpo && typeof corpo === "object" && corpo.role === "anon" && corpo.ref === ref;
}
function conexaoNomeVale(nome) {
  return typeof nome === "string" && nome.trim().length >= 1 && nome.trim().length <= 40 && !/[\u0000-\u001f\u007f-\u009f]/.test(nome.trim());
}
/* { ref, chave, nome } vindo de fora -> a conexao completa, ou null */
function conexaoMontar(ref, chave, nome) {
  if (typeof ref !== "string" || !/^[a-z]{20}$/.test(ref) || !conexaoChaveVale(chave, ref) || !conexaoNomeVale(nome)) return null;
  return { ref, url: "https://" + ref + ".supabase.co", chave, nome: nome.trim() };
}

/* o link inteiro (...#conectar=X) ou so o X; espaco em volta e texto depois do X (o resto da mensagem do WhatsApp) nao contam */
function conexaoDoLink(texto) {
  const t = String(texto == null ? "" : texto).trim();
  const i = t.indexOf("#conectar=");
  const m = /^[A-Za-z0-9_-]+/.exec(i >= 0 ? t.slice(i + "#conectar=".length) : t);
  if (!m) return null;
  const o = conexaoJson64(m[0]);
  return o && typeof o === "object" ? conexaoMontar(o.u, o.k, o.n) : null;
}
function linkDeConexao({ ref, chave, nome }) {
  return SITE_DO_PLANO + "#conectar=" + conexao64Texto(JSON.stringify({ u: ref, k: chave, n: nome }));
}

function conexaoGuardada(guarda) {
  try {
    const o = JSON.parse(guarda.getItem(CONEXAO_CHAVE));
    const c = o && typeof o === "object" ? conexaoMontar(o.ref, o.chave, o.nome) : null;
    return c && o.url === c.url ? c : null;
  } catch (e) { return null; }
}

function conexaoChavesDoAparelho(guarda) {
  const chaves = [];
  for (let i = 0; i < guarda.length; i++) chaves.push(guarda.key(i));
  return chaves;
}
/* limpo = nada esperando para ser enviado e nenhuma sessao de outro banco */
function aparelhoLimpo(guarda) {
  const fila = guarda.getItem("pv:fila");
  if (fila && fila !== "[]") return false;
  return !conexaoChavesDoAparelho(guarda).some(k => String(k).startsWith("pv-sessao"));
}
/* trocar de banco: sai o que e do banco antigo; ficam o aparelho, o lugar, o mapa e o aviso dispensado */
function limparAparelho(guarda) {
  for (const k of conexaoChavesDoAparelho(guarda)) if (/^pv-sessao/.test(k)) guarda.removeItem(k);
  for (const k of [CONEXAO_CHAVE, "pv:fila", "pv:cache", "pv:fotos-pendentes"]) guarda.removeItem(k);
}

/* o banco que esta pagina usa; mexe em Conexao */
function conexaoNaPartida(padrao, guarda, endereco, historico) {
  const guardada = conexaoGuardada(guarda);
  const usada = guardada ? { ...guardada, padrao: false }
    : { ref: (/^https:\/\/([a-z0-9]+)\./.exec(padrao.url) || [])[1] || "", url: padrao.url, chave: padrao.chave, nome: "", padrao: true };
  let escolhida = usada;
  const hash = endereco && typeof endereco.hash === "string" ? endereco.hash : "";
  if (hash.startsWith("#conectar=")) {
    historico.replaceState(historico.state, "", endereco.pathname + endereco.search);
    const link = conexaoDoLink(hash);
    if (!link) Conexao.linkInvalido = true;
    else if (link.ref !== usada.ref) {
      if (aparelhoLimpo(guarda)) {
        limparAparelho(guarda);
        guarda.setItem(CONEXAO_CHAVE, JSON.stringify(link));
        escolhida = { ...link, padrao: false };
      } else Conexao.pedido = link;
    }
  }
  Conexao.atual = escolhida;
  return escolhida;
}
