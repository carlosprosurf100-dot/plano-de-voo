"use strict";
/* Anotacoes: item da lista "referencia" (o id interno continua; so o nome na tela muda).
   Aqui so as regras: virar anotacao, a pasta de cada uma e a arvore de pastas. Sem tela e sem banco.
   A tela (a arvore na aba Memoria, telaAnotacoes e ACOES_ANOTACOES) mora em telas-memoria.js.
   Quem grava e o chamador, por Banco.item: so assim marcas.quando avanca e o lembrete antigo nao volta do banco. */

/* Tira do item tudo o que o faria tocar, entrar no Hoje ou contar em plano. So muda campos; nao grava.
   A rota do plano fica com ele (herda antes de soltar o plano). milhas, fotos, nota, titulo, rota, sub e feitoEm nao mudam. */
function paraAnotacao(it) {
  if (!it) return it;
  if (typeof lembrarDaLista === "function") lembrarDaLista(it);  // o item de Um dia continua nela, como anotacao
  const plano = it.plano ? PV.planos.get(it.plano) : null;
  if (!rotaPorId(it.rota) && plano) { const r = rotaDoPlano(plano); if (r) it.rota = r; }
  it.lista = "referencia";
  it.hoje = null; it.dia = null; it.quando = null; it.prazo = null;
  it.sapo = false; it.bloco = null; it.avisarAntes = null;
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
