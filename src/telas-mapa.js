"use strict";
/* telas-mapa.js (4.5): a parte "Mapa" de Planos: a arvore de mapa.js desenhada recuada. Para ver e abrir, nao para editar:
   a seta ▸/▾ abre e fecha o galho, o "›" abre a coisa (o plano, a tarefa ou a lista). O que ficou aberto e lembrado neste
   aparelho (pv:mapa, como as outras escolhas de tela), nunca no banco. Rotas abrem sozinhas; o resto nasce fechado.
   Contrato da linha (a folha "Ver no mapa" usa): <div class="mp-linha mp-<tipo>" data-chave style="--nivel:n">, e a linha que
   acende leva mp-acesa por 2 s. */

const MP = { filtro: "", alvo: null };  // alvo: a chave a acender depois do proximo desenho
const MP_CHAVE = "pv:mapa", MP_LIMITE = 400;
let mpMemoria = {};  // o que foi escolhido nesta pagina: vale quando o armazenamento do aparelho falha

registrarAjuda({
  mapa: ["Mapa", "Tudo o que está no ar, pendurado em quem manda em quê: rotas, planos, escalas, conexões e tarefas. O Pátio são as tarefas fora de plano. Toque numa linha para abrir ou fechar o galho; a seta › abre o plano, a tarefa ou a lista."],
});

/* ---------- o que ficou aberto ---------- */
function mpLer() {
  try {
    const v = JSON.parse(lerDoAparelho(MP_CHAVE));
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch (e) { /* lixo ou nada: vale o desta pagina */ }
  return mpMemoria;
}
function mpAberto(chave, memo) {
  const lembrado = (memo || mpLer())[chave];
  return typeof lembrado === "boolean" ? lembrado : String(chave).split("/").pop().startsWith("r:");
}
function mpLembrar(chave, aberto) {
  const novo = { ...mpLer() };
  delete novo[chave];  // sai e entra: o mais recente fica no fim
  novo[chave] = !!aberto;
  const todas = Object.keys(novo);
  for (const k of todas.slice(0, Math.max(0, todas.length - MP_LIMITE))) delete novo[k];
  mpMemoria = novo;
  gravarNoAparelho(MP_CHAVE, JSON.stringify(novo));
}

/* ---------- o progresso de um plano: bolinhas, aviao na da vez e o placar ---------- */
function mpProgresso(p) {
  const escalas = p.escalas || [], total = escalas.length;
  if (!total) {
    const n = planosQueChegam(p.id).filter(mapaNoAr).length;
    return `<span class="meta">sem escalas · ${plural(n, "conexão", "conexões")}</span>`;
  }
  const feitas = escalas.filter(e => e.feita).length, vez = escalas.find(e => !e.feita);
  const texto = vez ? `${feitas} de ${total} escalas, a próxima é ${vez.nome}` : `${total} de ${total} escalas, todas feitas`;
  const bolinhas = escalas.map(e => (e.feita ? '<i class="mp-b feita"></i>' : e === vez ? `<i class="mp-b vez">${ICO.aviao}</i>` : '<i class="mp-b"></i>')).join("");
  return `<span class="mp-rota" role="img" aria-label="${esc(texto)}">${bolinhas}</span><span class="mp-placar mono">${feitas}/${total}</span>`;
}

/* ---------- as linhas ---------- */
function mpTexto(no) {
  const t = esc(no.titulo);
  if (no.tipo === "rota") return `${t} · ${no.planos ? plural(no.planos, "plano no ar", "planos no ar") : "nenhum plano no ar"}`;
  if (no.tipo === "patio") return `Pátio · ${plural(no.filhos.reduce((n, l) => n + l.filhos.length, 0), "tarefa fora de plano", "tarefas fora de plano")}`;
  if (no.tipo === "lista" || no.tipo === "pousados") return `${t} · ${no.filhos.length}`;
  if (no.tipo === "plano") return `<span class="mp-ico" aria-hidden="true">${ICO.aviao}</span>${t}${no.final ? ' <span class="etq mag">destino final</span>' : ""}`;
  if (no.tipo === "escala") return `${t}${no.feita ? ' <span class="etq ver">feita</span>' : ""}`;
  if (no.tipo === "item") return no.passoDoPlano ? `${t} <span class="etq">passo do plano</span>` : `<span class="mp-ico" aria-hidden="true">☐</span>${t}`;
  return t;
}
const mpAbrivel = no => no.tipo === "plano" || no.tipo === "item" || (no.tipo === "lista" && no.id !== "apagado");

function mpLinhas(no, nivel, memo, saida) {
  const aberto = mpAberto(no.chave, memo), n = Math.min(nivel, 5), chave = esc(no.chave), t = esc(no.titulo);
  const classe = `mp-linha mp-${no.tipo}${no.passoDoPlano ? " mp-passo-plano" : ""}`, abre = `<div class="${classe}" data-chave="${chave}" style="--nivel:${n}">`;
  const dados = `data-tipo="${esc(no.tipo)}" data-id="${esc(no.id)}"`;
  const plano = no.tipo === "plano" ? PV.planos.get(no.id) : null;
  const prog = plano && plano.estado !== "pousou" ? mpProgresso(plano) : "";
  if (!no.filhos.length) {
    if (!mpAbrivel(no)) saida.push(`${abre}<span class="mp-txt">${mpTexto(no)}</span></div>`);
    else saida.push(`${abre}<button type="button" class="mp-galho mp-folha" data-acao="mapa-abrir" ${dados}><span class="mp-txt">${mpTexto(no)}</span>${prog ? `<span class="mp-prog">${prog}</span>` : ""}</button></div>`);
    return;
  }
  saida.push(`${abre}<button type="button" class="mp-galho" data-acao="mapa-galho" data-chave="${chave}" aria-expanded="${aberto}" aria-label="${aberto ? "Fechar" : "Abrir"} ${t}">` +
    `<span class="mp-seta" aria-hidden="true">${aberto ? "▾" : "▸"}</span><span class="mp-txt">${mpTexto(no)}</span></button>` +
    (mpAbrivel(no) ? `<button type="button" class="mp-abrir" data-acao="mapa-abrir" ${dados} aria-label="Abrir ${t}">›</button>` : "") +
    (prog ? `<div class="mp-prog">${prog}</div>` : "") + "</div>");
  if (!aberto) return;
  let rotulado = false;
  for (const f of no.filhos) {
    if (no.tipo === "escala" && f.tipo === "plano" && !rotulado) { rotulado = true; saida.push(`<p class="mp-rotulo" style="--nivel:${Math.min(nivel + 1, 5)}">Conexões que chegam aqui</p>`); }
    mpLinhas(f, nivel + 1, memo, saida);
  }
}

function telaMapa() {
  if (!mpFiltroValido(mapaArvore("").filtros)) MP.filtro = "";
  const arv = mapaArvore(MP.filtro), memo = mpLer(), linhas = [];
  arv.galhos.forEach(g => mpLinhas(g, 0, memo, linhas));
  const vazia = !arv.torre.planos && !arv.galhos.some(g => g.tipo === "patio" || g.tipo === "pousados");
  const topo = `<header class="mp-torre"><span class="mp-torre-nome">TORRE</span> · ${plural(arv.torre.planos, "plano no ar", "planos no ar")} · ${arv.torre.patio} no pátio</header>` +
    `<div class="mp-ctrl">${pilulas(arv.filtros, MP.filtro, "mapa-filtro")}<button type="button" class="bt leve" data-acao="mapa-fechar-tudo">Fechar tudo</button>${ajuda("mapa")}</div>`;
  if (MP.alvo) mpAcenderDepois();
  return `${topo}\n` + (vazia ? vazio("Nada no ar", "Quando houver planos no ar ou tarefas abertas, elas aparecem aqui.") : `<div class="mp-arvore">${linhas.join("")}</div>`);
}
const mpFiltroValido = filtros => MP.filtro === "" || filtros.some(([v]) => v === MP.filtro);

/* ---------- acender a linha de uma chave (a folha "Ver no mapa") ---------- */
function mpAcenderDepois(tentativa = 0) {
  const roda = () => mpAcender(tentativa);
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(roda);
  else setTimeout(roda, 0);
}
function mpAcender(tentativa) {
  if (!MP.alvo) return;
  const linhas = typeof document !== "undefined" && document.querySelectorAll ? [...document.querySelectorAll(".mp-linha")] : [];
  const el = linhas.find(l => l.dataset && l.dataset.chave === MP.alvo);  // comparado em JS: a chave nunca vira seletor
  if (!el) { if (tentativa < 4) mpAcenderDepois(tentativa + 1); else MP.alvo = null; return; }
  MP.alvo = null;
  const quieto = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (el.scrollIntoView) el.scrollIntoView({ block: "center", behavior: quieto ? "auto" : "smooth" });
  el.classList.add("mp-acesa");
  setTimeout(() => { el.classList.remove("mp-acesa"); }, 2000);
}

/* ---------- toques ---------- */
registrarAcoes({
  "mapa-galho"(d) { mpLembrar(d.chave, !mpAberto(d.chave)); desenhar(); },
  "mapa-abrir"(d) {
    if (toqueRepetido()) return;
    if (d.tipo === "plano") abrirPlano(d.id);
    else if (d.tipo === "item") abrirEdicao(d.id);
    else if (d.tipo === "lista") {
      if (d.id === "entrada") navegar("entrada");
      else if (d.id === "referencia") navegar("memoria", "anotacoes");
      else if (["proximas", "aguardando", "umdia"].includes(d.id)) navegar("acoes", d.id);
    }
  },
  "mapa-filtro"(d) { MP.filtro = mapaArvore("").filtros.some(([v]) => v === d.v) ? d.v : ""; desenhar(); },
  "mapa-fechar-tudo"() {
    for (const c of mapaChaves(mapaArvore("")).reverse()) mpLembrar(c, false);  // de tras para frente: as rotas sao as mais recentes do limite
    desenhar();
  },
});
