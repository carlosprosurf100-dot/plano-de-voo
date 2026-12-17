"use strict";
/* telas-mapa.js (4.5): a parte "Mapa" de Planos: a arvore de mapa.js desenhada recuada. Para ver e abrir, nao para editar:
   a seta ▸/▾ abre e fecha o galho, o "›" abre a coisa (o plano, a tarefa ou a lista). O que ficou aberto e lembrado neste
   aparelho (pv:mapa, como as outras escolhas de tela), nunca no banco. Rotas abrem sozinhas; o resto nasce fechado.
   Contrato da linha (a folha "Ver no mapa" usa): <div class="mp-linha mp-<tipo>" data-chave style="--nivel:n">, e a linha que
   acende leva mp-acesa por 2 s (em todo desenho desses 2 s: o eco do banco redesenha a tela logo depois). */

/* alvo: a chave a rolar ate depois do proximo desenho; acesa: { chave, ate }, a linha acesa ate esse instante */
const MP = { filtro: "", alvo: null, acesa: null };
const MP_CHAVE = "pv:mapa", MP_LIMITE = 400, MP_NIVEIS = 9, MP_ACESA = 2000;
let mpMemoria = null;  // a escolha desta pagina que o aparelho nao guardou (cheio, bloqueado): vale no lugar do que se le

registrarAjuda({
  mapa: ["Mapa", "Tudo o que está no ar, pendurado em quem manda em quê: rotas, planos, escalas, conexões e tarefas. O Pátio são as tarefas fora de plano. Toque numa linha para abrir ou fechar o galho; a seta › abre o plano, a tarefa ou a lista."],
});

/* ---------- o que ficou aberto ---------- */
function mpLer() {
  if (mpMemoria) return mpMemoria;
  try {
    const v = JSON.parse(lerDoAparelho(MP_CHAVE));
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch (e) { /* lixo ou nada: o padrao */ }
  return {};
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
  mpGravar(novo);
}
/* Uma gravacao so. Se o aparelho nao ficou com ela, esta pagina segue com a dela (o que leu mais o que ele escolheu). */
function mpGravar(novo) {
  const texto = JSON.stringify(novo);
  gravarNoAparelho(MP_CHAVE, texto);
  mpMemoria = lerDoAparelho(MP_CHAVE) === texto ? null : novo;
}

/* ---------- o progresso de um plano: bolinhas, aviao na da vez e o placar ---------- */
/* O progresso em palavras (texto puro): o que as bolinhas dizem ao leitor de tela. */
function mpProgressoTexto(p) {
  const escalas = p.escalas || [], total = escalas.length;
  if (!total) return `sem escalas · ${plural(planosQueChegam(p.id).filter(mapaNoAr).length, "conexão", "conexões")}`;
  const feitas = escalas.filter(e => e.feita).length, vez = escalas.find(e => !e.feita);
  return vez ? `${feitas} de ${total} escalas, a próxima é ${vez.nome}` : `${total} de ${total} escalas, todas feitas`;
}
function mpProgresso(p) {
  const escalas = p.escalas || [], total = escalas.length, texto = mpProgressoTexto(p);
  if (!total) return `<span class="meta">${esc(texto)}</span>`;
  const feitas = escalas.filter(e => e.feita).length, vez = escalas.find(e => !e.feita);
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
/* O nome do que leva a coisa (a seta, ou a linha sem galho): "Ir para o plano X", nunca o "Abrir X" do galho ao lado. A
   linha sem galho e o botao inteiro: o nome dela leva tambem o que ela mostra (texto puro; quem chama escapa). */
const MP_IR = { plano: "Ir para o plano", item: "Ir para a tarefa", lista: "Ir para a lista" };
const mpIrPara = (no, ...mais) => [`${MP_IR[no.tipo]} ${no.titulo}`, ...mais.filter(Boolean)].join(", ");
const mpAcesa = chave => !!MP.acesa && MP.acesa.chave === chave && agora() < MP.acesa.ate;

function mpLinhas(no, nivel, memo, saida) {
  const aberto = mpAberto(no.chave, memo), n = Math.min(nivel, MP_NIVEIS), chave = esc(no.chave), t = esc(no.titulo);
  const classe = `mp-linha mp-${no.tipo}${no.passoDoPlano ? " mp-passo-plano" : ""}${mpAcesa(no.chave) ? " mp-acesa" : ""}`;
  const abre = `<div class="${classe}" data-chave="${chave}" style="--nivel:${n}">`;
  const dados = `data-tipo="${esc(no.tipo)}" data-id="${esc(no.id)}"`;
  const plano = no.tipo === "plano" ? PV.planos.get(no.id) : null;
  const prog = plano && plano.estado !== "pousou" ? mpProgresso(plano) : "";
  if (!no.filhos.length) {
    if (!mpAbrivel(no)) { saida.push(`${abre}<span class="mp-txt">${mpTexto(no)}</span></div>`); return; }
    const nome = mpIrPara(no, no.final && "destino final", prog && mpProgressoTexto(plano), no.passoDoPlano && "passo do plano");
    saida.push(`${abre}<button type="button" class="mp-galho mp-folha" data-acao="mapa-abrir" ${dados} aria-label="${esc(nome)}"><span class="mp-txt">${mpTexto(no)}</span>${prog ? `<span class="mp-prog">${prog}</span>` : ""}</button></div>`);
    return;
  }
  saida.push(`${abre}<button type="button" class="mp-galho" data-acao="mapa-galho" data-chave="${chave}" aria-expanded="${aberto}" aria-label="${aberto ? "Fechar" : "Abrir"} ${t}">` +
    `<span class="mp-seta" aria-hidden="true">${aberto ? "▾" : "▸"}</span><span class="mp-txt">${mpTexto(no)}</span></button>` +
    (mpAbrivel(no) ? `<button type="button" class="mp-abrir" data-acao="mapa-abrir" ${dados} aria-label="${esc(mpIrPara(no))}">›</button>` : "") +
    (prog ? `<div class="mp-prog">${prog}</div>` : "") + "</div>");
  if (!aberto) return;
  let rotulado = false;
  for (const f of no.filhos) {
    if (no.tipo === "escala" && f.tipo === "plano" && !rotulado) { rotulado = true; saida.push(`<p class="mp-rotulo" style="--nivel:${Math.min(nivel + 1, MP_NIVEIS)}">Conexões que chegam aqui</p>`); }
    mpLinhas(f, nivel + 1, memo, saida);
  }
}

function telaMapa() {
  let arv = mapaArvore(MP.filtro);  // os filtros nao dependem do filtro: a arvore sai uma vez so
  if (!mpFiltroValido(arv.filtros)) { MP.filtro = ""; arv = mapaArvore(""); }  // a rota do filtro sumiu: Tudo
  const memo = mpLer(), linhas = [];
  arv.galhos.forEach(g => mpLinhas(g, 0, memo, linhas));
  const vazia = !arv.torre.planos && !arv.galhos.some(g => g.tipo === "patio" || g.tipo === "pousados");
  const topo = `<header class="mp-torre"><span class="mp-torre-nome">TORRE</span> · ${plural(arv.torre.planos, "plano no ar", "planos no ar")} · ${arv.torre.patio} no pátio</header>` +
    `<div class="mp-ctrl">${pilulas(arv.filtros, MP.filtro, "mapa-filtro")}<button type="button" class="bt leve" data-acao="mapa-fechar-tudo">Fechar tudo</button>${ajuda("mapa")}</div>`;
  if (MP.alvo) mpAcenderDepois();
  return `${topo}\n` + (vazia ? vazio("Nada no ar", "Quando houver planos no ar ou tarefas abertas, elas aparecem aqui.") : `<div class="mp-arvore">${linhas.join("")}</div>`);
}
const mpFiltroValido = filtros => MP.filtro === "" || filtros.some(([v]) => v === MP.filtro);

/* ---------- acender a linha de uma chave (a folha "Ver no mapa") ---------- */
/* Depois do desenho: rola ate a linha uma vez e a acende por 2 s. A linha viva ganha a classe agora; os desenhos que
   vierem nesses 2 s a trazem de novo (mpLinhas), e o relogio apaga so a sua (outro Ver no mapa pode ter acendido outra). */
function mpAcenderDepois(tentativa = 0) {
  const roda = () => mpAcender(tentativa);
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(roda);
  else setTimeout(roda, 0);
}
const mpLinhasVivas = chave => (typeof document !== "undefined" && document.querySelectorAll ? [...document.querySelectorAll(".mp-linha")] : [])
  .filter(l => l.dataset && l.dataset.chave === chave);  // comparado em JS: a chave nunca vira seletor
function mpAcender(tentativa) {
  if (!MP.alvo) return;
  const el = mpLinhasVivas(MP.alvo)[0];
  if (!el) { if (tentativa < 4) mpAcenderDepois(tentativa + 1); else MP.alvo = null; return; }
  const acesa = MP.acesa = { chave: MP.alvo, ate: agora() + MP_ACESA };
  MP.alvo = null;
  const quieto = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (el.scrollIntoView) el.scrollIntoView({ block: "center", behavior: quieto ? "auto" : "smooth" });
  el.classList.add("mp-acesa");
  setTimeout(() => {
    if (MP.acesa !== acesa) return;
    MP.acesa = null;
    for (const l of mpLinhasVivas(acesa.chave)) l.classList.remove("mp-acesa");
  }, MP_ACESA);
}

/* ---------- toques ---------- */
registrarAcoes({
  "mapa-galho"(d) {
    if (toqueRepetido()) return;
    mpLembrar(d.chave, !mpAberto(d.chave));
    desenhar();
  },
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
  /* Uma gravacao so: as rotas fechadas. O resto ja nasce fechado, entao esquecer o que estava aberto fecha tudo. */
  "mapa-fechar-tudo"() {
    mpGravar(Object.fromEntries(mapaArvore("").galhos.filter(g => g.tipo === "rota").map(g => [g.chave, false])));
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
  mpIrAoMapa();
  return true;
}
/* Sai do que estiver na tela para Planos > Mapa: fecha as folhas, para a gravacao do processo (a tela dele sai) e
   esquece o plano, o processo e a ordem abertos. O Ver no mapa e a rota do caminho da ficha passam por aqui. */
function mpIrAoMapa() {
  fecharTodasAsFolhas();
  if (typeof procPararGravacao === "function") procPararGravacao();
  T.planoAberto = null;
  T.processoAberto = null;
  T.ordenar = null;
  T.subs.planos = "mapa";
  botoesMudaram();  // a tela inteira troca: o segundo toque cairia numa linha do Mapa
  navegar("planos");
}

/* O caminho da tarefa, de cima para baixo: rota > planos que ela alimenta > plano > escala > mae > esta tarefa. */
function mpCaminhoDaFicha(it) {
  const p = PV.planos.get(planoDe(it));
  if (!p) return "";
  const id = esc(it.id), dono = it.plano ? it : maeDe(it), mae = maeDe(it);
  const elo = (v, extra, texto) => `<button type="button" class="mp-elo" data-acao="ficha-caminho" data-id="${id}" data-v="${v}"${extra}>${texto}</button>`;
  const nomeDe = q => esc(q.destino) || "(sem nome)";
  /* a cadeia inteira para cima (o caminho mostra os quatro mais perto); a rota e a do plano do alto dela, a raiz do
     galho no Mapa: a rota de um plano do meio (a dele mesmo) abriria um Mapa filtrado onde a tarefa nao esta */
  const acima = [], vistos = new Set([p.id]);
  for (let atual = p; ;) {
    const o = ondeChega(atual)[0];
    if (!o || vistos.has(o.plano.id)) break;
    vistos.add(o.plano.id);
    acima.unshift(o.plano);
    atual = o.plano;
  }
  const partes = [], rota = rotaPorId(rotaDoPlano(acima[0] || p));
  if (rota) partes.push(elo("rota", ` data-rota="${esc(rota.id)}"`, esc(rota.nome)));
  for (const q of acima.slice(-4).concat(p)) partes.push(elo("plano", ` data-plano="${esc(q.id)}"`, nomeDe(q)));
  const escala = dono ? escalaValida(p, dono.escala) : null;
  if (escala) partes.push(elo("escala", ` data-plano="${esc(p.id)}" data-escala="${esc(escala)}"`, `Escala ${p.escalas.findIndex(e => e.id === escala) + 1}`));
  if (mae) partes.push(elo("mae", "", esc(mae.titulo) || "(sem título)"));
  partes.push('<span aria-current="page">esta tarefa</span>');
  return `<nav class="mp-caminho" aria-label="Caminho desta tarefa">${partes.join('<span aria-hidden="true">›</span>')}</nav>`;
}

/* O Ver no mapa da ficha: no alto, sempre a vista (nunca numa secao fechada). So quando a coisa pode estar no mapa: a
   concluida, a do lixo e a da origem de um plano nunca estao. */
const mpVerNoMapaDaFicha = it => (mapaAberto(it)
  ? `<div class="mp-ver"><button type="button" class="bt" data-acao="ficha-ver-no-mapa" data-id="${esc(it.id)}">${ICO.planos}Ver no mapa</button></div>` : "");

/* A lista de Ligacoes da ficha: o plano e a escala, a mae, os passos abertos e o processo. Nada ligado, nada de lista. */
function mpLigacoesDaFicha(it) {
  const id = esc(it.id), li = [], p = PV.planos.get(planoDe(it)), mae = maeDe(it), abertos = passosAbertosDe(it.id);
  const lig = (acao, extra, corpo, rotulo) => `<button type="button" class="bt leve proc-link" data-acao="${acao}" data-id="${id}"${extra}${rotulo ? ` aria-label="${esc(rotulo)}"` : ""}>${corpo}${ICO.seta}</button>`;
  if (p) {
    const dono = it.plano ? it : mae, e = dono ? escalaValida(p, dono.escala) : null;
    li.push(`<li>${lig("ficha-caminho", ` data-v="plano" data-plano="${esc(p.id)}"`, `<span>${esc(p.destino) || "(sem nome)"}</span>${p.estado === "pousou" ? "" : mpProgresso(p)}`)}</li>`);
    if (e) li.push(`<li>${lig("ficha-caminho", ` data-v="escala" data-plano="${esc(p.id)}" data-escala="${esc(e)}"`,
      `<span>Escala ${p.escalas.findIndex(x => x.id === e) + 1} de ${p.escalas.length} · ${esc(p.escalas.find(x => x.id === e).nome)}</span>`)}</li>`);
  }
  if (mae) li.push(`<li>${lig("ficha-abrir-mae", "", `<span>Tarefa-mãe: ${esc(mae.titulo) || "(sem título)"}</span>`, "Abrir a tarefa-mãe: " + (mae.titulo || "(sem título)"))}</li>`);
  if (abertos.length) li.push(`<li><span class="sub">Passos · ${plural(abertos.length, "aberto", "abertos")}</span><ul class="mp-passos">${
    abertos.map(f => `<li>${lig("ficha-abrir-ligado", ` data-alvo="${esc(f.id)}"`, `<span>${esc(f.titulo) || "(sem título)"}</span>`)}</li>`).join("")}</ul></li>`);
  const pr = it.processo && PV.processos.get(it.processo);
  if (it.processo) li.push(pr
    ? `<li><span class="sub">Processo</span>${ajuda("processo")}<button type="button" class="bt leve proc-link" data-acao="ficha-abrir-processo" data-id="${id}" aria-label="Abrir o processo ${esc(pr.titulo || "Processo")}">${ICO.processo}<span>${esc(pr.titulo || "Processo")}</span>${ICO.seta}</button></li>`
    : '<li><p class="sub">Processo não encontrado</p></li>');
  return li.length ? `<ul class="mp-ligacoes">${li.join("")}</ul>` : "";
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
  /* o que nao esta no mapa avisa antes de salvar: a ficha fica aberta, como estava */
  "ficha-ver-no-mapa"(d) {
    if (toqueRepetido()) return;
    if (!mapaCaminhoAte(mapaArvore(""), { tipo: "item", id: d.id })) { brinde("Isto não está no mapa"); return; }
    return mpDaFicha(d, () => verNoMapa({ tipo: "item", id: d.id }));
  },
  "ficha-caminho"(d) {
    return mpDaFicha(d, () => {
      if (d.v === "rota") { MP.filtro = String(d.rota || ""); mpIrAoMapa(); }
      else if (d.v === "plano") abrirPlano(d.plano);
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
