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

/* ---------- 4.5: da tarefa e do plano ao galho ---------- */
/* Abre Planos > Mapa com o galho da coisa aberto e a linha acesa. Devolve false (e avisa) quando ela nao esta no mapa. */
function verNoMapa(alvo) {
  const caminho = mapaCaminhoAte(mapaArvore(""), alvo);
  if (!caminho || !caminho.length) { brinde("Isto não está no mapa"); return false; }
  MP.filtro = "";
  for (const c of caminho.slice(0, -1)) mpLembrar(c, true);
  MP.alvo = caminho[caminho.length - 1];
  fecharTodasAsFolhas();
  T.planoAberto = null;
  T.processoAberto = null;
  T.subs.planos = "mapa";
  botoesMudaram();
  navegar("planos");
  return true;
}

/* O caminho da tarefa, de cima para baixo: rota > planos que ela alimenta > plano > escala > mae > esta tarefa. */
function mpCaminhoDaFicha(it) {
  const p = PV.planos.get(planoDe(it));
  if (!p) return "";
  const id = esc(it.id), dono = it.plano ? it : maeDe(it), mae = maeDe(it);
  const elo = (v, extra, texto) => `<button type="button" class="mp-elo" data-acao="ficha-caminho" data-id="${id}" data-v="${v}"${extra}>${texto}</button>`;
  const nomeDe = q => esc(q.destino) || "(sem nome)";
  const partes = [], rota = rotaPorId(rotaDoPlano(p));
  if (rota) partes.push(elo("rota", ` data-rota="${esc(rota.id)}"`, esc(rota.nome)));
  const acima = [], vistos = new Set([p.id]);
  for (let atual = p; acima.length < 4;) {
    const o = ondeChega(atual)[0];
    if (!o || vistos.has(o.plano.id)) break;
    vistos.add(o.plano.id);
    acima.unshift(o.plano);
    atual = o.plano;
  }
  for (const q of acima.concat(p)) partes.push(elo("plano", ` data-plano="${esc(q.id)}"`, nomeDe(q)));
  const escala = dono ? escalaValida(p, dono.escala) : null;
  if (escala) partes.push(elo("escala", ` data-plano="${esc(p.id)}" data-escala="${esc(escala)}"`, `Escala ${p.escalas.findIndex(e => e.id === escala) + 1}`));
  if (mae) partes.push(elo("mae", "", esc(mae.titulo) || "(sem título)"));
  partes.push('<span aria-current="page">esta tarefa</span>');
  return `<nav class="mp-caminho" aria-label="Caminho desta tarefa">${partes.join('<span aria-hidden="true">›</span>')}</nav>`;
}

/* A lista de Ligacoes da ficha: o plano e a escala, a mae, os passos abertos, o processo e, no fim, o Ver no mapa. */
function mpLigacoesDaFicha(it) {
  const id = esc(it.id), li = [], p = PV.planos.get(planoDe(it)), mae = maeDe(it), abertos = passosAbertosDe(it.id);
  const lig = (acao, extra, corpo, rotulo) => `<button type="button" class="bt leve proc-link" data-acao="${acao}" data-id="${id}"${extra}${rotulo ? ` aria-label="${esc(rotulo)}"` : ""}>${corpo}${ICO.seta}</button>`;
  if (p) {
    const dono = it.plano ? it : mae, e = dono ? escalaValida(p, dono.escala) : null;
    li.push(`<li>${lig("ficha-caminho", ` data-v="plano" data-plano="${esc(p.id)}"`, `<span>${esc(p.destino) || "(sem nome)"}</span>${p.estado === "pousou" ? "" : mpProgresso(p)}`)}</li>`);
    if (e) li.push(`<li>${lig("ficha-caminho", ` data-v="escala" data-plano="${esc(p.id)}" data-escala="${esc(e)}"`,
      `<span>Escala ${p.escalas.findIndex(x => x.id === e) + 1} de ${p.escalas.length} · ${esc(p.escalas.find(x => x.id === e).nome)}</span>`)}</li>`);
  }
  if (mae) li.push(`<li>${lig("ficha-abrir-mae", "", `<span>Tarefa-mãe: ${esc(mae.titulo) || "(sem título)"}</span>`, "Abrir a tarefa-mãe: " + mae.titulo)}</li>`);
  if (abertos.length) li.push(`<li><span class="sub">Passos · ${plural(abertos.length, "aberto", "abertos")}</span><ul class="mp-passos">${
    abertos.map(f => `<li>${lig("ficha-abrir-ligado", ` data-alvo="${esc(f.id)}"`, `<span>${esc(f.titulo) || "(sem título)"}</span>`)}</li>`).join("")}</ul></li>`);
  const pr = it.processo && PV.processos.get(it.processo);
  if (it.processo) li.push(pr
    ? `<li><span class="sub">Processo</span><button type="button" class="bt leve proc-link" data-acao="ficha-abrir-processo" data-id="${id}" aria-label="Abrir o processo ${esc(pr.titulo || "Processo")}">${ICO.processo}<span>${esc(pr.titulo || "Processo")}</span>${ICO.seta}</button></li>`
    : '<li><p class="sub">Processo não encontrado</p></li>');
  li.push(`<li><button type="button" class="bt" data-acao="ficha-ver-no-mapa" data-id="${id}">${ICO.planos}Ver no mapa</button></li>`);
  return `<ul class="mp-ligacoes">${li.join("")}</ul>`;
}

/* Rola ate a escala depois do desenho (o mesmo "depois do desenho" do mapa do plano). */
function mpRolarParaEscalaDepois(escalaId) {
  const roda = () => {
    const el = document.getElementById("escala-" + escalaId);
    const quieto = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: quieto ? "auto" : "smooth", block: "center" });
  };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(roda);
  else setTimeout(roda, 0);
}

registrarAcoes({
  "ficha-ver-no-mapa"(d) { return mpDaFicha(d, () => verNoMapa({ tipo: "item", id: d.id })); },
  "ficha-caminho"(d) {
    return mpDaFicha(d, () => {
      if (d.v === "rota") {
        fecharTodasAsFolhas();
        MP.filtro = String(d.rota || "");
        T.planoAberto = null;
        T.subs.planos = "mapa";
        navegar("planos");
      } else if (d.v === "plano") abrirPlano(d.plano);
      else if (d.v === "escala") { abrirPlano(d.plano); mpRolarParaEscalaDepois(d.escala); }
      else if (d.v === "mae") { const mae = maeDe(acharItem(d.id)); if (mae) abrirEdicao(mae.id); }
    });
  },
  "ficha-abrir-ligado"(d) { return mpDaFicha(d, () => abrirEdicao(d.alvo)); },
  "plano-ver-no-mapa"() { if (!toqueRepetido()) verNoMapa({ tipo: "plano", id: T.planoAberto }); },
});
/* Os toques da ficha: salvam o que ele mudou e so entao seguem (como o "Passo de"); parar no erro de gravacao. */
async function mpDaFicha(d, seguir) {
  if (toqueRepetido()) return;
  if (await salvarItem(d.id)) seguir();
}
