"use strict";
/* mapa.js (4.5): a arvore do Mapa (Planos > Mapa) como dado puro: Torre > rota > plano > escala > conexao e tarefa >
   passo, mais o Patio e os Pousados. Sem tela, sem banco e sem gravar nada: so le PV.planos e PV.itens. Quem desenha e
   a tela do Mapa; este arquivo so diz o que pende de que.
   Cada no leva uma `chave` unica (a do pai + "/" + o pedaco), entao o mesmo plano em dois lugares tem duas chaves.
   Pedacos: r:<rota> (r:_ = sem rota), p:<plano>, e:<escala>, d (Destino, so em plano com escalas), s (Sem escala),
   i:<item>, l:<lista>; raizes: r:..., patio, pousados. Nada aqui e HTML: titulo e texto puro.
   - Os planos no ar so (rascunho fica de fora; pousado vai para o fim). Um plano que ja esta no caminho de cima nao
     abre de novo (circulo); um plano que chega em dois lugares aparece nos dois.
   - So o que esta aberto (sem feitoEm). O passo de tarefa (item.pai) fica sob a mae quando a mae esta no mapa. */

const MAPA_LISTAS = [["proximas", "Próximas ações"], ["referencia", "Anotações"], ["entrada", "Caixa de entrada"], ["aguardando", "Aguardando"], ["umdia", "Um dia"]];
const mapaNoAr = p => !!p && p.estado === "em_voo";
const mapaAberto = i => !!i && !i.feitoEm && i.lista !== "colecao" && i.lista !== "lixo" && i.lista !== "origem" && i.lista !== "feito";
const mapaPorOrdem = (a, b) => (chaveDeOrdem(a) - chaveDeOrdem(b)) || ((a.criado || 0) - (b.criado || 0));

/* A mae esta no mapa? Aberta, e fora de plano numa lista do Patio, dentro de um plano no ar, ou no "Plano apagado" do
   Patio (o plano dela sumiu, com o banco lido inteiro). Uma mae que e passo de outra nao conta: ela nem aparece no
   alto, e o passo dela valeria por si so. */
const mapaNaLista = i => MAPA_LISTAS.some(([l]) => l === i.lista);
function mapaMaeNoMapa(m) {
  if (!mapaAberto(m) || contaComoPasso(m)) return false;
  if (!m.plano) return mapaNaLista(m);
  if (PV.planos.has(m.plano)) return mapaNoAr(PV.planos.get(m.plano)) && m.lista !== "passo";
  return !!PV.leuEm && mapaNaLista(m);
}
const mapaPassoSobMae = i => contaComoPasso(i) && mapaMaeNoMapa(PV.itens.get(i.pai));

function mapaNoItem(chavePai, i) {
  const chave = chavePai + "/i:" + i.id;
  const filhos = i.lista === "passo" ? [] : passosAbertosDe(i.id).map(f => ({ chave: chave + "/i:" + f.id, tipo: "item", titulo: f.titulo || "(sem título)", id: f.id, passoDoPlano: false, filhos: [] }));
  return { chave, tipo: "item", titulo: i.titulo || "(sem título)", id: i.id, passoDoPlano: i.lista === "passo", filhos };
}

/* O plano como no; `filhos` so o plano do alto (um pousado e folha). `caminho`: os planos ja no caminho de cima.
   Plano sem escalas: os que chegam no destino dele sao filhos direto (sem o grupo Destino, um nivel a menos). */
function mapaNoPlano(chavePai, p, caminho, folha) {
  const chave = chavePai + "/p:" + p.id, acima = new Set(caminho).add(p.id), filhos = [];
  const conexoes = (base, escalaId) => planosQueChegam(p.id, escalaId).filter(q => mapaNoAr(q) && !acima.has(q.id)).map(q => mapaNoPlano(base, q, acima));
  const itensDe = escalaId => {
    const abertos = acoesDoPlano(p.id, escalaId).filter(i => mapaAberto(i) && !mapaPassoSobMae(i));
    return [...abertos.filter(i => i.lista !== "passo"), ...abertos.filter(i => i.lista === "passo")];
  };
  if (!folha) {
    p.escalas.forEach((e, k) => {
      const ch = chave + "/e:" + e.id;
      filhos.push({ chave: ch, tipo: "escala", titulo: "Escala " + (k + 1) + " · " + e.nome, id: e.id, planoId: p.id, numero: k + 1, feita: !!e.feita,
        filhos: [...conexoes(ch, e.id), ...itensDe(e.id).map(i => mapaNoItem(ch, i))] });
    });
    const sem = itensDe(null);
    if (!p.escalas.length) filhos.push(...conexoes(chave, null));
    else {
      const destino = conexoes(chave + "/d", null);
      if (destino.length) filhos.push({ chave: chave + "/d", tipo: "grupo", titulo: "Destino", id: "destino", filhos: destino });
    }
    if (sem.length) filhos.push({ chave: chave + "/s", tipo: "grupo", titulo: "Sem escala", id: "semescala", filhos: sem.map(i => mapaNoItem(chave + "/s", i)) });
  }
  const vez = trechoDaVez(p);
  return { chave, tipo: "plano", titulo: p.destino || "Sem destino", id: p.id, feitas: p.escalas.filter(e => e.feita).length, total: p.escalas.length,
    vez: vez ? vez.nome : null, conexoes: planosQueChegam(p.id).filter(mapaNoAr).length, final: !!p.final, pousou: p.estado === "pousou", filhos };
}

/* Os planos no ar que abrem a arvore: os destinos finais, depois os que nao chegam em nenhum plano no ar, depois o
   resgate de quem ficou de fora (um circulo: A chega em B, que chega em A). */
function mapaRaizes() {
  const vivos = planosVivos(), raizes = [], vistos = new Set();
  const marcar = p => { if (vistos.has(p.id)) return; vistos.add(p.id); planosQueChegam(p.id).filter(mapaNoAr).forEach(marcar); };
  for (const p of [...vivos.filter(p => p.final), ...vivos.filter(p => !p.final && !ondeChega(p).some(o => mapaNoAr(o.plano)))]) { raizes.push(p); marcar(p); }
  for (const p of vivos) if (!vistos.has(p.id)) { raizes.push(p); marcar(p); }
  return raizes;
}
/* Os planos (ids, sem repetir) dentro de um galho. */
function mapaPlanosDe(no, ids = new Set()) {
  if (no.tipo === "plano") ids.add(no.id);
  no.filhos.forEach(f => mapaPlanosDe(f, ids));
  return ids;
}

function mapaArvore(filtro) {
  filtro = filtro || "";
  const tem = r => (filtro === "" || filtro === (r || "_"));
  const raizes = mapaRaizes(), nomesDeRota = rotas();
  /* o Patio: as tarefas abertas fora de plano, por lista; depois as de plano apagado (so com o banco lido inteiro) */
  const abertosSemPlano = [...PV.itens.values()].filter(i => mapaAberto(i) && !i.plano && !mapaPassoSobMae(i));
  const doPatio = lista => abertosSemPlano.filter(i => i.lista === lista).sort(mapaPorOrdem);
  const apagados = PV.leuEm ? [...PV.itens.values()].filter(i => mapaAberto(i) && i.plano && !PV.planos.has(i.plano)
    && (mapaNaLista(i) || i.lista === "passo") && !mapaPassoSobMae(i)).sort(mapaPorOrdem) : [];
  const pousados = [...PV.planos.values()].filter(p => p.estado === "pousou").sort((a, b) => (b.mudado || 0) - (a.mudado || 0));
  const rotaDe = i => rotaDoItem(i);

  /* os galhos de rota */
  const porRota = new Map();
  for (const p of raizes) { const r = rotaDoPlano(p) || "_"; if (!porRota.has(r)) porRota.set(r, []); porRota.get(r).push(p); }
  const ordemDeRota = [...nomesDeRota.map(r => [r.id, r.nome]), ["_", "Sem rota"]];
  const galhos = [];
  for (const [id, nome] of ordemDeRota) {
    const planos = porRota.get(id) || [];
    if (!tem(id === "_" ? null : id)) continue;
    if (id === "_" && !planos.length) continue;
    const chave = "r:" + id, filhos = planos.map(p => mapaNoPlano(chave, p, new Set()));
    galhos.push({ chave, tipo: "rota", titulo: nome, id: id === "_" ? null : id, planos: mapaPlanosDe({ tipo: "", filhos }).size, filhos });
  }
  const planosNaTorre = new Set();
  galhos.forEach(g => mapaPlanosDe(g, planosNaTorre));

  /* o Patio, filtrado */
  const listas = [];
  for (const [id, nome] of MAPA_LISTAS) {
    const itens = doPatio(id).filter(i => tem(rotaDe(i)));
    if (itens.length) listas.push({ chave: "patio/l:" + id, tipo: "lista", titulo: nome, id, filhos: itens.map(i => mapaNoItem("patio/l:" + id, i)) });
  }
  const apagadosVistos = apagados.filter(i => tem(rotaDe(i)));
  if (apagadosVistos.length) listas.push({ chave: "patio/l:apagado", tipo: "lista", titulo: "Plano apagado", id: "apagado", filhos: apagadosVistos.map(i => mapaNoItem("patio/l:apagado", i)) });
  const noPatio = listas.reduce((n, l) => n + l.filhos.length, 0);
  if (listas.length) galhos.push({ chave: "patio", tipo: "patio", titulo: "Pátio", id: "patio", filhos: listas });

  const pousadosVistos = pousados.filter(p => tem(rotaDoPlano(p)));
  if (pousadosVistos.length) galhos.push({ chave: "pousados", tipo: "pousados", titulo: "Pousados", id: "pousados", filhos: pousadosVistos.map(p => mapaNoPlano("pousados", p, new Set(), true)) });

  /* as pilulas: Tudo e so as rotas que tem algo (um plano, uma tarefa do Patio ou um pousado) */
  const comAlgo = new Set([...porRota.keys(), ...[...abertosSemPlano.filter(mapaNaLista), ...apagados].map(i => rotaDe(i) || "_"), ...pousados.map(p => rotaDoPlano(p) || "_")]);
  const filtros = [["", "Tudo"], ...nomesDeRota.filter(r => comAlgo.has(r.id)).map(r => [r.id, r.nome])];
  if (comAlgo.has("_")) filtros.push(["_", "Sem rota"]);
  return { torre: { planos: planosNaTorre.size, patio: noPatio }, filtros, galhos };
}

/* Todas as chaves, de cima para baixo. */
function mapaChaves(arvore) {
  const saida = [], ir = no => { saida.push(no.chave); no.filhos.forEach(ir); };
  arvore.galhos.forEach(ir);
  return saida;
}

/* As chaves da raiz ate o primeiro no que e o alvo ({ tipo: "plano" | "item", id }), ele incluso; null se nao ha. A
   tarefa aberta que nao esta na arvore (a de um plano pousado) cai no plano dela; a concluida, a do lixo e a de
   rascunho nao estao no mapa. */
function mapaCaminhoAte(arvore, alvo) {
  const achar = (no, tipo, id, trilha) => {
    const aqui = trilha.concat(no.chave);
    if (no.tipo === tipo && no.id === id) return aqui;
    for (const f of no.filhos) { const c = achar(f, tipo, id, aqui); if (c) return c; }
    return null;
  };
  const buscar = (tipo, id) => { for (const g of arvore.galhos) { const c = achar(g, tipo, id, []); if (c) return c; } return null; };
  if (!alvo || !alvo.id) return null;
  const direto = buscar(alvo.tipo, alvo.id);
  if (direto || alvo.tipo !== "item") return direto;
  const item = acharItem(alvo.id), planoId = item && mapaAberto(item) ? planoDe(item) : null;
  return planoId ? buscar("plano", planoId) : null;
}
