"use strict";
/* Dados do Plano de Voo: o que existe, onde fica guardado e como muda.
   Guardado na parte PRIVADA do banco da pagina (data/users/<id>/pv), que so o
   proprio dono le; o PC e o celular enxergam os mesmos dados. Sem banco (pagina
   aberta fora do Claude) roda em modo local, no navegador. */

const PV = { itens: new Map(), planos: new Map(), cfg: {}, arquivo: [], pronto: false, local: false, erro: "" };
const ATIVAS = ["entrada", "proximas", "aguardando", "umdia", "referencia"];
const CONTEXTOS = [["pc", "No PC"], ["celular", "No celular"], ["empresa", "Na empresa"], ["rua", "Na rua"], ["casa", "Em casa"]];

const agora = () => Date.now();
const novoId = () => agora().toString(36) + Math.random().toString(36).slice(2, 7);
const dois = n => String(n).padStart(2, "0");
const diaISO = (d = new Date()) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
const inicioDoDia = () => new Date(new Date().setHours(0, 0, 0, 0)).getTime();
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* O banco entrega os dados CONGELADOS (nao se altera no lugar). A pagina altera itens e
   planos no lugar antes de gravar, entao todo dado lido do banco passa por uma copia.
   Sem isso, concluir, editar e jogar no lixo falhavam em silencio (defeito de 27/11/2026). */
const copia = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
const linkSeguro = u => (typeof u === "string" && u.startsWith("https://") ? u : "");

function dataCurta(iso) {
  if (!iso) return "";
  const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  const dt = new Date(a, m - 1, d), hoje = inicioDoDia(), dif = Math.round((dt.getTime() - hoje) / 864e5);
  if (dif === 0) return "hoje";
  if (dif === 1) return "amanhã";
  if (dif === -1) return "ontem";
  return `${dois(d)}/${dois(m)}${a !== new Date().getFullYear() ? "/" + String(a).slice(2) : ""}`;
}
function quandoCurto(iso) {
  if (!iso) return "";
  const hora = String(iso).slice(11, 16);
  return dataCurta(iso) + (hora ? " " + hora : "");
}

function novoItem(campos) {
  return Object.assign({ id: novoId(), titulo: "", nota: "", lista: "entrada", hoje: null, sapo: false, contexto: "",
    urgente: false, importante: false, minutos: null, quando: null, quem: "", plano: null, escala: null, fotos: [],
    criado: agora(), mudado: agora(), feitoEm: null, agenda: "" }, campos);
}
function novoPlano(campos) {
  return Object.assign({ id: novoId(), destino: "", porque: "", data: null, rumo: "", escalas: [], tempestades: [], diario: [],
    estado: "em_voo", criado: agora(), mudado: agora() }, campos);
}

/* ---- leituras ---- */
const itensDe = lista => [...PV.itens.values()].filter(i => i.lista === lista).sort((a, b) => b.criado - a.criado);
const abertos = lista => itensDe(lista).filter(i => !i.feitoEm);
const ehDeHoje = i => i.hoje && i.hoje <= diaISO() && ATIVAS.includes(i.lista) && i.lista !== "referencia";
function listaDeHoje() {
  return [...PV.itens.values()].filter(ehDeHoje)
    .sort((a, b) => (!!a.feitoEm - !!b.feitoEm) || (b.sapo - a.sapo) || (a.criado - b.criado));
}
const agendados = () => [...PV.itens.values()].filter(i => i.quando && !i.feitoEm && ATIVAS.includes(i.lista))
  .sort((a, b) => String(a.quando).localeCompare(String(b.quando)));
const planosVivos = () => [...PV.planos.values()].filter(p => p.estado === "em_voo").sort((a, b) => b.criado - a.criado);
const acoesDoPlano = (planoId, escalaId) => [...PV.itens.values()]
  .filter(i => i.plano === planoId && (escalaId === undefined || i.escala === escalaId) && i.lista !== "lixo")
  .sort((a, b) => a.criado - b.criado);

/* Quanto do voo ja foi percorrido, de 0 a 1: cada escala vale um trecho; dentro
   da escala atual, as acoes concluidas contam fracao do trecho. */
function progressoDoPlano(p) {
  const n = p.escalas.length;
  if (p.estado === "pousou") return 1;
  if (!n) return 0;
  const feitas = p.escalas.filter(e => e.feita).length;
  const atual = p.escalas.find(e => !e.feita);
  let parcial = 0;
  if (atual) {
    const acoes = acoesDoPlano(p.id, atual.id);
    if (acoes.length) parcial = acoes.filter(a => a.feitoEm).length / acoes.length * 0.85;
  }
  return Math.min(1, (feitas + parcial) / (n + 1));
}

/* ---- banco ---- */
const Banco = (() => {
  let db = null, base = "", avisar = () => {};
  const fila = new Map();
  const CHAVE = "plano-de-voo:v1";

  function gravarLocal() {
    try {
      localStorage.setItem(CHAVE, JSON.stringify({ itens: [...PV.itens.values()], planos: [...PV.planos.values()], cfg: PV.cfg }));
    } catch (e) { /* navegador sem armazenamento: segue so na memoria */ }
  }
  function lerLocal() {
    try { return JSON.parse(localStorage.getItem(CHAVE) || "null"); } catch (e) { return null; }
  }
  /* Uma escrita por vez em cada documento; a mais nova substitui a que esperava. */
  async function escrever(caminho, dados) {
    if (!db) { gravarLocal(); return; }
    let f = fila.get(caminho);
    if (!f) { f = { enviando: false, espera: undefined }; fila.set(caminho, f); }
    if (f.enviando) { f.espera = dados; return; }
    f.enviando = true;
    let atual = dados;
    while (atual !== undefined) {
      try {
        if (atual === null) await db.doc(caminho).delete(); else await db.doc(caminho).set(atual);
        if (PV.erro) { PV.erro = ""; avisar(); }
      } catch (e) {
        PV.erro = "Não consegui salvar a última mudança. Confira a internet e tente de novo.";
        avisar();
      }
      atual = f.espera; f.espera = undefined;
    }
    f.enviando = false;
  }
  function falha() {
    PV.erro = "Não consegui ler seus dados. Recarregue a página; se continuar, confira se você está logado no Claude.";
    avisar();
  }

  return {
    async ligar(aoMudar) {
      avisar = aoMudar;
      let user = null;
      try {
        if (window.claude && typeof window.claude.use === "function") {
          [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
        }
      } catch (e) { db = null; }
      let id = null;
      try { id = user ? await user.id() : null; } catch (e) { id = null; }
      if (!db || !id) {
        db = null; PV.local = true;
        const salvo = lerLocal();
        const origem = salvo && (salvo.itens.length || salvo.planos.length) ? salvo : EXEMPLOS();
        PV.itens = new Map(origem.itens.map(i => [i.id, i]));
        PV.planos = new Map(origem.planos.map(p => [p.id, p]));
        PV.cfg = origem.cfg || {};
        PV.pronto = true; avisar(); return;
      }
      base = "data/users/" + id + "/pv";
      const chegou = { itens: false, planos: false };
      const relogio = setTimeout(() => {
        if (!PV.pronto) { PV.erro = "Seus dados estão demorando para chegar. Confira a internet."; avisar(); }
      }, 10000);
      const conferir = () => {
        if (chegou.itens && chegou.planos && !PV.pronto) { PV.pronto = true; clearTimeout(relogio); PV.erro = ""; }
        avisar();
      };
      db.collection(base + "/itens").where("lista", "in", ATIVAS).limit(1000).onSnapshot(s => {
        PV.itens = new Map(s.docs.map(d => [d.id, copia(d.data())])); chegou.itens = true; conferir();
      }, falha);
      db.collection(base + "/planos").limit(300).onSnapshot(s => {
        PV.planos = new Map(s.docs.map(d => [d.id, copia(d.data())])); chegou.planos = true; conferir();
      }, falha);
      db.doc(base).onSnapshot(s => { PV.cfg = (s.exists && copia(s.data())) || {}; avisar(); }, falha);
    },
    item(it) {
      it.mudado = agora();
      if (PV.local || ATIVAS.includes(it.lista)) PV.itens.set(it.id, it); else PV.itens.delete(it.id);
      escrever(base + "/itens/" + it.id, it);
    },
    /* Usados pela caixa de entrada por voz: precisam saber se deu certo antes de apagar o arquivo. */
    async existeItem(id) {
      if (PV.itens.has(id)) return true;
      if (!db) return false;
      return (await db.doc(base + "/itens/" + id).get()).exists;
    },
    async gravarItem(it) {
      it.mudado = agora();
      if (db) await db.doc(base + "/itens/" + it.id).set(it);
      PV.itens.set(it.id, it);
      if (!db) gravarLocal();
    },
    apagarItem(id) { PV.itens.delete(id); PV.arquivo = PV.arquivo.filter(i => i.id !== id); escrever(base + "/itens/" + id, null); },
    plano(p) { p.mudado = agora(); PV.planos.set(p.id, p); escrever(base + "/planos/" + p.id, p); },
    apagarPlano(id) { PV.planos.delete(id); escrever(base + "/planos/" + id, null); },
    cfg(parcial) { PV.cfg = Object.assign({}, PV.cfg, parcial); escrever(base, PV.cfg); },
    /* Concluidos e lixo ficam fora da leitura ao vivo; vem so quando o Arquivo abre. */
    async buscarArquivo() {
      if (PV.local) { PV.arquivo = [...PV.itens.values()].filter(i => i.lista === "feito" || i.lista === "lixo"); return; }
      try {
        const s = await db.collection(base + "/itens").where("lista", "in", ["feito", "lixo"]).limit(500).get();
        PV.arquivo = s.docs.map(d => copia(d.data()));
      } catch (e) { PV.erro = "Não consegui abrir o arquivo agora."; }
    },
  };
})();

/* Dados de exemplo: so aparecem no modo local, quando ainda nao ha nada. */
function EXEMPLOS() {
  const hoje = diaISO(), p = "ex-plano", e1 = "ex-e1", e2 = "ex-e2", e3 = "ex-e3";
  const it = c => novoItem(Object.assign({ exemplo: true }, c));
  return {
    cfg: {},
    itens: [
      it({ id: "ex-1", titulo: "Exemplo: ideia de vitrine nova para o site", lista: "entrada" }),
      it({ id: "ex-2", titulo: "Exemplo: print do concorrente que vi no Instagram", lista: "entrada" }),
      it({ id: "ex-3", titulo: "Exemplo: ligar para a transportadora", lista: "proximas", hoje, sapo: true, contexto: "celular", minutos: 10, urgente: true, importante: true }),
      it({ id: "ex-4", titulo: "Exemplo: revisar preços da coleção nova", lista: "proximas", hoje, contexto: "pc", minutos: 45, importante: true }),
      it({ id: "ex-5", titulo: "Exemplo: escolher 3 fornecedores para pedir amostra", lista: "proximas", contexto: "pc", minutos: 30, plano: p, escala: e1, importante: true }),
      it({ id: "ex-6", titulo: "Exemplo: resposta do contador sobre o DAS", lista: "aguardando", quem: "Contador" }),
      it({ id: "ex-7", titulo: "Exemplo: curso de fotografia de produto", lista: "umdia" }),
    ],
    planos: [novoPlano({
      id: p, exemplo: true, destino: "Exemplo: lançar a linha própria de lingerie", porque: "Margem maior e marca que é nossa",
      rumo: "Crescer a empresa", data: null,
      escalas: [{ id: e1, nome: "Fornecedor escolhido", feita: false }, { id: e2, nome: "Peças-piloto aprovadas", feita: false }, { id: e3, nome: "Fotos e anúncios prontos", feita: false }],
      tempestades: [{ id: "ex-t1", nome: "Amostra chega com defeito", escala: e2, planoB: "Ter um segundo fornecedor aquecido", resolvida: false }],
      diario: [{ t: agora(), texto: "Plano criado de trás para frente: do lançamento até o primeiro passo." }],
    })],
  };
}
