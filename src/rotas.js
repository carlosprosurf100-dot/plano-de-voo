"use strict";
/* Rotas (areas da vida): vem da fabrica, e o cfg["rota.<id>"] troca ou apaga (null = apagada).
   Um item, voo ou plano herda a rota pela cadeia "chega". So contas, sem tela e sem banco. */

const ROTAS_DE_FABRICA = [
  { id: "trabalho", nome: "Trabalho", peso: 2, ordem: 1, subs: [] },
  { id: "familia", nome: "Família", peso: 2, ordem: 2, subs: [] },
  { id: "saude", nome: "Saúde", peso: 2, ordem: 3, subs: [] },
  { id: "pessoal", nome: "Pessoal", peso: 2, ordem: 4, subs: [] },
];
const MILHAS = [100, 250, 500];

/* As rotas vivas, em ordem. Valor null (apagada) ou que nao e objeto no cfg nao entra. */
function rotas() {
  const cfg = PV.cfg || {}, mapa = new Map(ROTAS_DE_FABRICA.map(r => [r.id, Object.assign({}, r, { subs: [] })]));
  for (const chave of Object.keys(cfg)) {
    if (!chave.startsWith("rota.")) continue;
    const id = chave.slice(5), v = cfg[chave];
    if (!v || typeof v !== "object" || Array.isArray(v)) { mapa.delete(id); continue; }
    const base = mapa.get(id) || { id, nome: id, peso: 2, ordem: 99, subs: [] };
    mapa.set(id, Object.assign({}, base, v, { id, subs: Array.isArray(v.subs) ? v.subs : base.subs }));
  }
  return [...mapa.values()].sort((a, b) => (a.ordem - b.ordem) || String(a.nome).localeCompare(String(b.nome)));
}
const rotaPorId = id => (id && rotas().find(r => r.id === id)) || null;
const subDaRota = (rotaId, subId) => { const r = rotaPorId(rotaId); return (r && subId && r.subs.find(s => s.id === subId)) || null; };

const semAcento = t => String(t == null ? "" : t).normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
/* O texto do rumo antigo ("Saúde") vira o id da rota de mesmo nome. Primeiro o nome de agora; depois o
   nome de fabrica de uma rota que ainda existe (renomear "Trabalho" nao deixa os planos antigos sem rota). */
function rotaDoRumo(rumo) {
  const q = semAcento(rumo);
  if (!q) return null;
  const vivas = rotas(), r = vivas.find(x => semAcento(x.nome) === q);
  if (r) return r.id;
  const f = ROTAS_DE_FABRICA.find(x => semAcento(x.nome) === q && vivas.some(v => v.id === x.id));
  return f ? f.id : null;
}
/* A rota do plano: a dele; senao a do rumo antigo; senao a do primeiro plano onde ele chega. */
function rotaDoPlano(p, vistos = []) {
  if (!p || vistos.includes(p.id)) return null;
  if (rotaPorId(p.rota)) return p.rota;
  /* rota "" = ele escolheu "Sem rota": o rumo antigo nao conta, mas a heranca pela cadeia continua */
  const doRumo = p.rota === "" ? null : rotaDoRumo(p.rumo);
  if (doRumo) return doRumo;
  const daqui = vistos.concat(p.id);
  for (const o of ondeChega(p)) { const id = rotaDoPlano(o.plano, daqui); if (id) return id; }
  return null;
}
function rotaDoItem(i) {
  if (!i) return null;
  if (rotaPorId(i.rota)) return i.rota;
  return i.plano ? rotaDoPlano(PV.planos.get(i.plano)) : null;
}
function subDoItem(i) { const r = rotaDoItem(i); return r && i ? subDaRota(r, i.sub) : null; }
/* So preenche a rota que falta, a partir do rumo antigo; nunca reescreve em massa. */
function completarRota(p) {
  if (p && (p.rota === undefined || p.rota === null)) { const id = rotaDoRumo(p.rumo); if (id) p.rota = id; }
  return p;
}
const milhasDe = i => (i && MILHAS.includes(i.milhas) ? i.milhas : 250);
const baseDasMilhas = m => (m === 100 ? 1 : m === 500 ? 4 : 2);
const pesoDaRota = id => { const r = rotaPorId(id); return r && r.peso >= 1 && r.peso <= 3 ? r.peso : 2; };
