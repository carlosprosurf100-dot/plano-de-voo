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

/* Locais ("Onde da para fazer"): os de fabrica, e o cfg["local.<id>"] = { nome, ordem } troca, cria ou, com null, apaga.
   Remover nunca mexe em tarefa nem em bloco da grade: o id velho continua gravado e so deixa de valer (localVivo). */
const LOCAIS_DE_FABRICA = [
  { id: "pc", nome: "No PC", ordem: 1 },
  { id: "celular", nome: "No celular", ordem: 2 },
  { id: "empresa", nome: "Na empresa", ordem: 3 },
  { id: "rua", nome: "Na rua", ordem: 4 },
  { id: "casa", nome: "Em casa", ordem: 5 },
  { id: "carro", nome: "No carro", ordem: 6 },
];
/* Os locais vivos, em ordem, como { id, nome, ordem }. Valor null ou que nao e objeto no cfg apaga, como nas rotas. */
function locaisCompletos() {
  const cfg = PV.cfg || {}, mapa = new Map(LOCAIS_DE_FABRICA.map(l => [l.id, Object.assign({}, l)]));
  for (const chave of Object.keys(cfg)) {
    if (!chave.startsWith("local.")) continue;
    const id = chave.slice(6), v = cfg[chave];
    if (!id || !v || typeof v !== "object" || Array.isArray(v)) { mapa.delete(id); continue; }
    const base = mapa.get(id) || { id, nome: id, ordem: 99 };
    mapa.set(id, { id, nome: typeof v.nome === "string" && v.nome.trim() ? v.nome : base.nome, ordem: Number.isFinite(v.ordem) ? v.ordem : base.ordem });
  }
  return [...mapa.values()].sort((a, b) => (a.ordem - b.ordem) || String(a.nome).localeCompare(String(b.nome)));
}
/* [id, nome] de cada local vivo: a mesma forma do antigo CONTEXTOS fixo. */
const locais = () => locaisCompletos().map(l => [l.id, l.nome]);
const localVivo = id => !!id && locaisCompletos().some(l => l.id === id);
/* O que sobra de uma lista de ids de locais depois de tirar os apagados. Bloco da grade com lista vazia vale para todas as tarefas. */
const contextosVivos = lista => (Array.isArray(lista) ? lista : []).filter(localVivo);
/* O local de uma tarefa ou de um filtro; um local apagado vale como "Qualquer lugar" (""). Nunca reescreve a tarefa. */
const ctxVivo = id => (localVivo(id) ? id : "");
/* Os lugares onde a tarefa pode ser feita. `contextos` vale so se o primeiro item e o `contexto`: um app velho
   que mude ou limpe o `contexto` mexe so nele, e a mudanca dele e respeitada. Unico lugar que le `i.contexto`. */
function lugaresDe(i) {
  const c = i && i.contexto || "", l = i && i.contextos;
  return Array.isArray(l) && l.length && l[0] === c ? l.slice() : c ? [c] : [];
}
const lugaresVivos = i => contextosVivos(lugaresDe(i));
/* Unica escrita de lugar: tira as repeticoes e grava os dois campos. */
function porLugares(i, lista) {
  const l = [...new Set((Array.isArray(lista) ? lista : []).filter(x => typeof x === "string" && x))];
  i.contextos = l; i.contexto = l[0] || "";
  return i;
}
/* Os nomes dos lugares vivos, juntos com " · "; "" quando nao ha. */
const nomesDosLugares = i => lugaresVivos(i).map(id => (locais().find(x => x[0] === id) || [id, id])[1]).join(" · ");
/* Acende ou apaga um lugar numa lista, sem repetir. */
const alternarLugar = (lista, c) => (lista.includes(c) ? lista.filter(x => x !== c) : [...lista, c]);
const mesmosLugares = (a, b) => a.length === b.length && a.every(x => b.includes(x));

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

/* ---------- a rota nas Acoes (pedido de 27/12/2026: avisos e aniversarios enchiam as Proximas) ----------
   Cada rota diz quando as acoes dela aparecem na aba Acoes: "sempre" (sem escolha), "nodia" (so a partir do dia: a de
   data futura fica escondida ate a data chegar) ou "nunca". O Hoje, a Agenda e os lembretes nao mudam. */
const MODOS_NAS_ACOES = ["sempre", "nodia", "nunca"];
function modoNasAcoes(rotaId) { const r = rotaPorId(rotaId), m = r && r.acoes; return MODOS_NAS_ACOES.includes(m) ? m : "sempre"; }
/* A rota como o cfg guarda (o objeto todo numa chave so), com o Nas Acoes dela: quem regrava a rota (o Hangar, a
   subcategoria nova da ficha e do destino) passa por aqui para nao apagar a escolha. */
const rotaGravavel = (r, mudou) => Object.assign({ nome: r.nome, peso: r.peso, ordem: r.ordem, subs: r.subs }, MODOS_NAS_ACOES.includes(r.acoes) ? { acoes: r.acoes } : {}, mudou);
/* A data mais perto da tarefa: lembrete, fazer no dia ou prazo ("" sem nenhuma). O texto ISO compara na ordem certa. */
function dataDoItem(i) {
  const ds = [i && i.quando, i && i.dia, i && i.prazo].filter(d => typeof d === "string" && d);
  return ds.length ? ds.reduce((a, b) => (b < a ? b : a)) : "";
}
/* A rota manda esconder esta tarefa nas Acoes agora? Filtrar pela propria rota mostra tudo dela. */
function escondidaNasAcoes(i, agoraMs = agora(), rotaFiltrada = "") {
  const rota = rotaDoItem(i);
  if (!rota || rota === rotaFiltrada) return false;
  const modo = modoNasAcoes(rota);
  if (modo === "nunca") return true;
  const d = modo === "nodia" ? dataDoItem(i) : "";
  return !!d && d.slice(0, 10) > diaISO(new Date(agoraMs));
}
/* So preenche a rota que falta, a partir do rumo antigo; nunca reescreve em massa. */
function completarRota(p) {
  if (p && (p.rota === undefined || p.rota === null)) { const id = rotaDoRumo(p.rumo); if (id) p.rota = id; }
  return p;
}
const milhasDe = i => (i && MILHAS.includes(i.milhas) ? i.milhas : 250);
/* O plano de uma tarefa: o dela ou, sendo passo, o da mae. */
const planoDe = i => (i && (i.plano || (maeDe(i) && maeDe(i).plano))) || null;
/* As milhas que a tarefa voa ao concluir (a conta do progresso: brinde, dia, revisao, concluidos, equilibrio): a mae com
   passos 0 (ela voa a soma dos passos); o valor marcado, sempre; sem marca, 250 em plano e 50 fora dele.
   `maes`: os ids das maes (idsDeMaes), montado uma vez por tela; uma lista de itens tambem serve. Sem ele, olha as listas
   e o arquivo, para a mae no arquivo valer 0 tambem. A torre, a Matriz e o peso dos planos seguem com milhasDe. */
function milhasVoadas(i, maes) {
  if (!i) return 0;
  const ids = maes instanceof Set ? maes : idsDeMaes(maes || [...PV.itens.values(), ...PV.arquivo]);
  if (ids.has(i.id)) return 0;
  return MILHAS.includes(i.milhas) ? i.milhas : planoDe(i) ? 250 : 50;
}
const baseDasMilhas = m => (m === 100 ? 1 : m === 500 ? 4 : 2);
const pesoDaRota = id => { const r = rotaPorId(id); return r && r.peso >= 1 && r.peso <= 3 ? r.peso : 2; };
