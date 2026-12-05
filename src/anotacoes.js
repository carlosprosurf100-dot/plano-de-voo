"use strict";
/* Anotacoes: item da lista "referencia" (o id interno continua; so o nome na tela muda).
   Aqui so as regras: virar anotacao, a pasta de cada uma e a arvore de pastas. Sem tela e sem banco.
   Quem grava e o chamador, por Banco.item: so assim marcas.quando avanca e o lembrete antigo nao volta do banco. */

/* Tira do item tudo o que o faria tocar, entrar no Hoje ou contar em plano. So muda campos; nao grava.
   A rota do plano fica com ele (herda antes de soltar o plano). milhas, fotos, nota, titulo, rota, sub e feitoEm nao mudam. */
function paraAnotacao(it) {
  if (!it) return it;
  const plano = it.plano ? PV.planos.get(it.plano) : null;
  if (!rotaPorId(it.rota) && plano) { const r = rotaDoPlano(plano); if (r) it.rota = r; }
  it.lista = "referencia";
  it.hoje = null; it.dia = null; it.quando = null; it.prazo = null;
  it.sapo = false; it.bloco = null;
  if (!(plano && plano.origem === it.id)) { it.plano = null; it.escala = null; }
  return it;
}

/* A pasta da anotacao: rota e subcategoria vivas, ou null onde foram apagadas. */
function pastaDaAnotacao(i) {
  const rota = rotaPorId(rotaDoItem(i));
  return { rota, sub: rota ? subDaRota(rota.id, i && i.sub) : null };
}

/* "Saude › Exames", "Saude" ou "Sem pasta". */
function nomeDaPasta(rotaId, subId) {
  const r = rotaPorId(rotaId);
  if (!r) return "Sem pasta";
  const s = subDaRota(rotaId, subId);
  return s ? r.nome + " › " + s.nome : r.nome;
}

/* As pastas com anotacao: rotas na ordem, depois "Sem pasta"; em cada rota as subcategorias na ordem, depois "Sem subcategoria".
   Cada grupo com a mais nova primeiro. Pasta vazia nao entra. */
function arvoreDeAnotacoes(lista) {
  const porRota = new Map();
  for (const i of lista || []) {
    const { rota, sub } = pastaDaAnotacao(i), a = rota ? rota.id : "", b = sub ? sub.id : "";
    if (!porRota.has(a)) porRota.set(a, new Map());
    const m = porRota.get(a);
    if (!m.has(b)) m.set(b, []);
    m.get(b).push(i);
  }
  const monta = (rota, m) => {
    const subs = rota ? rota.subs.filter(s => m.has(s.id)).map(s => ({ sub: s, itens: m.get(s.id) })) : [];
    if (m.has("")) subs.push({ sub: null, itens: m.get("") });
    const grupos = subs.map(g => ({ sub: g.sub, itens: g.itens.slice().sort((x, y) => (y.criado || 0) - (x.criado || 0)) }));
    return { rota, n: grupos.reduce((s, g) => s + g.itens.length, 0), grupos };
  };
  const out = rotas().filter(r => porRota.has(r.id)).map(r => monta(r, porRota.get(r.id)));
  if (porRota.has("")) out.push(monta(null, porRota.get("")));
  return out;
}

/* ---------- na tela ---------- */
/* A arvore de pastas dentro do Arquivo. `abrirTudo` (busca ativa) ignora o que estava recolhido. */
function telaAnotacoes(lista, abrirTudo) {
  const arv = arvoreDeAnotacoes(lista);
  if (!arv.length) return vazio("Nenhuma anotação", "Use + Anotação para tirar algo da cabeça sem virar tarefa.");
  const aberto = k => abrirTudo || !T.anotFechado.has(k);
  const no = (k, nome, n, corpo, classe) => { const ab = aberto(k);
    return `<section class="no-hangar ${classe}"><header><button class="recolher" data-acao="anot-recolher" data-k="${esc(k)}" aria-expanded="${ab}"><span class="seta">${ab ? "▾" : "▸"}</span><span class="nome">${nome}</span><span class="etq">${n}</span></button></header>${ab ? `<div class="corpo-hangar">${corpo}</div>` : ""}</section>`; };
  const data = i => { const d = i.criado ? new Date(i.criado) : null; return d && !isNaN(d) ? d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : ""; };
  const linha = i => `<div class="ficha" style="grid-template-columns:minmax(0,1fr) auto"><button class="corpo" data-acao="editar" data-id="${esc(i.id)}"><span class="titulo">${esc(i.titulo)}</span></button><span class="lado apagado mono" style="padding:0 10px;align-self:center">${esc(data(i))}</span></div>`;
  return `<div class="fichas">${arv.map(f => {
    const rk = "r:" + (f.rota ? f.rota.id : "sem");
    const corpo = f.grupos.map(g => { const sk = rk + ":s:" + (g.sub ? g.sub.id : "nsub");
      return no(sk, esc(g.sub ? g.sub.nome : "Sem subcategoria") + " · " + g.itens.length, "", `<div class="fichas">${g.itens.map(linha).join("")}</div>`, "nivel2"); }).join("");
    return no(rk, esc(f.rota ? f.rota.nome : "Sem pasta") + " · " + f.n, "", corpo, "nivel1");
  }).join("")}</div>`;
}

const ACOES_ANOTACOES = {
  "anot-recolher"(d) { if (T.anotFechado.has(d.k)) T.anotFechado.delete(d.k); else T.anotFechado.add(d.k); desenhar(); },
  "anot-nova"() { abrirCaptura("despejo"); },
  /* Salva o que ele digitou e leva para Proximas acoes, na mesma pasta; abre a ficha de tarefa. */
  async "anot-virar-tarefa"(d) {
    if (toqueRepetido()) return;
    botoesMudaram();
    if (await salvarItem(d.id, { lista: "proximas" })) { abrirEdicao(d.id); brinde("Virou tarefa em Próximas ações."); }
  },
  "despejo-vira"(d) { C.vira = d.v === "entrada" ? "entrada" : "anotacao"; guardarDigitado(); botoesMudaram(); redesenharFolha("#c-texto"); },
};
