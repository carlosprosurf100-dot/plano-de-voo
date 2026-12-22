"use strict";
/* busca.js: Buscar em tudo (a lupa do cabecalho e a tecla /), o remedio para "deixei num lugar que nunca verei".
   - busBuscar(termo, { itens, planos, processos, arquivo }) e puro: procura nas tarefas abertas, nos passos, nas
     anotacoes, nos itens das listas (o grupo "Listas": so item, ticado ou nao, com o nome da lista), nos planos, nos processos e no arquivo (concluidos e lixo) e devolve [{ tipo, id, titulo, trecho, pontos }],
     do mais forte para o mais fraco: o titulo que comeca com o termo (3), o titulo que contem (2), o resto (1: a nota e os
     passos da tarefa, o porque e as escalas do plano, com quem, os protocolos e os acontecimentos do processo), com o
     trecho onde achou. No empate, o que mudou por ultimo. Acento e maiuscula nao contam (semAcento, rotas.js). O item que
     esta aqui e no arquivo aparece uma vez, o daqui (vale mais); o guardado num plano ou processo (origem) nao aparece.
   - A folha (busAbrir) tem um campo so. Digitar refaz so a lista (#bus-resultados) e a contagem, nunca a folha: o teclado
     do celular nao perde a palavra. Os resultados vem agrupados por tipo, com o achado marcado (<mark>) entre pedacos ja
     escapados. O toque abre: a ficha por cima da busca (fechar volta para ela), o plano e o processo na tela deles.
   - Concluidos e lixo: o arquivo nao fica na memoria. Com o banco na nuvem, abrir a folha pede o arquivo uma vez
     (memPedirArquivo, telas-memoria.js) e a lista diz "buscando" ate ele chegar; nunca ao desenhar nem ao digitar.
   Carrega antes do nucleo: ao carregar, so declara e ouve o "input" do campo (pelo id). As acoes (BUS_ACOES) entram no
   registro pelo acoes.js, como as do agente-ia.js. */

const BUS_TIPOS = [["tarefa", "Tarefas"], ["passo", "Passos"], ["anotacao", "Anotações"], ["lista", "Listas"], ["plano", "Planos"], ["processo", "Processos"], ["concluido", "Concluídos"], ["lixo", "Lixo"]];
const BUS_ABERTAS = ["entrada", "proximas", "aguardando", "umdia"];
const BUS_POR_GRUPO = 20;
const BUS_ANTES = 30, BUS_DEPOIS = 60;  // o trecho: letras antes e depois do achado
const BUS_ESTADO_DO_PLANO = { em_voo: "Em voo", pousou: "Pousou", rascunho: "Rascunho" };
const BUS_ESTADO_DO_PROCESSO = { andamento: "Em andamento", esperando: "Esperando resposta", resolvido: "Resolvido", arquivado: "Arquivado" };

/* ---------- o texto comparavel ---------- */
/* Sem acento, sem caixa, os espacos (quebra de linha, tab) juntos num so. */
const busPlano = t => semAcento(String(t == null ? "" : t).replace(/\s+/g, " "));
/* O mesmo texto comparavel, letra por letra, com a posicao de cada letra no original: para recortar o trecho e marcar
   o achado no texto que ele escreveu. */
function busMapa(texto) {
  const t = String(texto == null ? "" : texto), de = [];
  let norm = "", espaco = false;
  for (let k = 0; k < t.length; k++) {
    if (/\s/.test(t[k])) {
      if (norm && !espaco) { norm += " "; de.push(k); }
      espaco = true;
      continue;
    }
    espaco = false;
    const n = semAcento(t[k]);
    for (let j = 0; j < n.length; j++) { norm += n[j]; de.push(k); }
  }
  return { t, norm, de };
}
/* O texto escapado, com cada achado do termo dentro de <mark>. */
function busRealce(texto, termo) {
  const { t, norm, de } = busMapa(texto), q = busPlano(termo);
  if (!q) return esc(t);
  let html = "", desde = 0;
  for (let k = norm.indexOf(q); k >= 0; k = norm.indexOf(q, k + q.length)) {
    const ini = de[k], fim = de[k + q.length - 1] + 1;
    if (ini < desde) continue;
    html += esc(t.slice(desde, ini)) + "<mark>" + esc(t.slice(ini, fim)) + "</mark>";
    desde = fim;
  }
  return html + esc(t.slice(desde));
}
/* Um pedaco do texto em volta do achado, numa linha so, com reticencias onde cortou. */
function busTrecho(texto, q) {
  const { t, norm, de } = busMapa(texto), k = norm.indexOf(q);
  if (k < 0) return "";
  const ini = Math.max(0, de[k] - BUS_ANTES), fim = Math.min(t.length, de[k + q.length - 1] + 1 + BUS_DEPOIS);
  return (ini > 0 ? "…" : "") + t.slice(ini, fim).replace(/\s+/g, " ").trim() + (fim < t.length ? "…" : "");
}

/* ---------- a busca (pura) ---------- */
/* Em que grupo o item cai ("" = fica de fora). busTipoEm recebe os ids das listas, lidos uma vez por busca: a cada letra
   a busca roda sobre todos os itens, e ler as listas para cada um pesava no celular. */
function busTipoDoItem(i) { return busTipoEm(i, new Set(listasCompletas().map(l => l.id))); }
function busTipoEm(i, vivas) {
  if (!i || !i.id) return "";
  if (i.lista === "lixo") return "lixo";
  if (i.lista === "referencia") return "anotacao";
  if (listaDoItemEm(i, vivas) && situacaoNaLista(i) === "item") return "lista";  // so item de uma lista, ticado ou nao
  if (i.lista === "feito" || i.feitoEm) return "concluido";
  if (i.lista === "passo") return "passo";
  return BUS_ABERTAS.includes(i.lista) ? "tarefa" : "";
}
const busOutrosDoItem = i => [i.nota, ...(Array.isArray(i.subtarefas) ? i.subtarefas.map(s => s && s.texto) : [])];
const busOutrosDoPlano = p => [p.porque, ...(Array.isArray(p.escalas) ? p.escalas.map(e => e && e.nome) : [])];
const busOutrosDoProcesso = p => [p.com, p.nota, ...(Array.isArray(p.protocolos) ? p.protocolos.flatMap(x => (x ? [x.codigo, x.descricao] : [])) : []),
  ...(Array.isArray(p.eventos) ? p.eventos.map(e => e && e.texto) : [])];
const busValores = c => (c && typeof c.values === "function" ? [...c.values()] : []);

function busBuscar(termo, { itens, planos, processos, arquivo } = {}) {
  const q = busPlano(termo);
  if (!q) return [];
  const achados = [];
  const avaliar = (tipo, x, titulo, outros) => {
    const t = busPlano(titulo);
    let pontos = t.startsWith(q) ? 3 : t.includes(q) ? 2 : 0, trecho = "";
    if (!pontos) {
      const onde = outros.find(o => o != null && busPlano(o).includes(q));
      if (onde == null) return;
      pontos = 1;
      trecho = busTrecho(onde, q);
    }
    achados.push({ tipo, id: x.id, titulo: String(titulo == null ? "" : titulo), trecho, pontos, mudado: Number(x.mudado) || 0 });
  };
  const vistos = new Set(), vivas = new Set(listasCompletas().map(l => l.id));
  for (const i of [...busValores(itens), ...busValores(arquivo)]) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    const tipo = busTipoEm(i, vivas);
    if (tipo) avaliar(tipo, i, i.titulo, busOutrosDoItem(i));
  }
  for (const p of busValores(planos)) if (p && p.id) avaliar("plano", p, p.destino, busOutrosDoPlano(p));
  for (const p of busValores(processos)) if (p && p.id) avaliar("processo", p, p.titulo, busOutrosDoProcesso(p));
  return achados.sort((a, b) => (b.pontos - a.pontos) || (b.mudado - a.mudado) || a.titulo.localeCompare(b.titulo, "pt-BR"))
    .map(({ tipo, id, titulo, trecho, pontos }) => ({ tipo, id, titulo, trecho, pontos }));
}

/* ---------- a folha ---------- */
const busIcone = tipo => ({ tarefa: ICO.acoes, passo: ICO.bandeira, anotacao: ICO.lapis, lista: ICO.lista, plano: ICO.planos, processo: ICO.processo, concluido: ICO.check, lixo: ICO.lixo }[tipo] || "");
/* listas: as listas por id, lidas uma vez por desenho da lista de resultados */
const busListasPorId = () => new Map(listasCompletas().map(l => [l.id, l]));
const busNomeDaLista = (i, listas = busListasPorId()) => (listas.get(listaDoItemEm(i, listas)) || {}).nome || "Lista";
/* A linha de baixo quando o achado foi no titulo: onde o resultado mora. */
function busMeta(a, listas) {
  if (a.tipo === "plano") { const p = PV.planos.get(a.id); return p ? BUS_ESTADO_DO_PLANO[p.estado] || "" : ""; }
  if (a.tipo === "processo") {
    const p = PV.processos.get(a.id);
    return p ? [BUS_ESTADO_DO_PROCESSO[p.estado] || BUS_ESTADO_DO_PROCESSO.andamento, p.com ? "com " + p.com : ""].filter(Boolean).join(" · ") : "";
  }
  const i = acharItem(a.id);
  if (!i) return "";
  if (a.tipo === "tarefa") return REG_LISTAS[i.lista] + (i.lista === "aguardando" && i.quem ? " · de " + i.quem : "");
  if (a.tipo === "lista") return busNomeDaLista(i, listas);
  if (a.tipo === "passo") { const p = PV.planos.get(i.plano); return p ? `Passo de “${p.destino}”` : "Passo de um plano"; }
  if (a.tipo === "anotacao") { const r = rotaPorId(rotaDoItem(i)), s = subDoItem(i); return r ? r.nome + (s ? " › " + s.nome : "") : "Anotações"; }
  if (a.tipo === "concluido") return i.feitoEm ? "Feito " + dataCurta(diaISO(new Date(i.feitoEm))) : "Concluído";
  return "No lixo";
}
function busLinha(a, termo, listas) {
  const baixo = a.trecho ? busRealce(a.trecho, termo) : esc(busMeta(a, listas));
  return `<button type="button" class="escolha bus-linha" data-acao="bus-abrir" data-tipo="${a.tipo}" data-id="${esc(a.id)}">${busIcone(a.tipo)}` +
    `<span><b>${busRealce(a.titulo, termo) || '<span class="apagado">(sem título)</span>'}</b>${baixo ? `<small>${baixo}</small>` : ""}</span></button>`;
}
/* A lista e a contagem do que esta escrito (a dica, enquanto nada esta). */
function busPartes(B) {
  const aviso = B.arquivo === "pedindo" ? '<p class="sub bus-aviso">Buscando os concluídos e o lixo…</p>'
    : B.arquivo === "nao" ? '<p class="sub bus-aviso">Sem conexão: concluídos e lixo mostram só o que está neste aparelho.</p>' : "";
  if (!busPlano(B.termo)) return { conta: "", lista: aviso + '<p class="sub">Procure em tarefas, passos, anotações, listas, planos e processos. Com internet, também nos concluídos e no lixo.</p>' };
  const achados = busBuscar(B.termo, { itens: PV.itens, planos: PV.planos, processos: PV.processos, arquivo: PV.arquivo });
  if (!achados.length) return { conta: "Nenhum resultado", lista: aviso + vazio("Nada encontrado", "Nenhum item com esse texto. Tente outra palavra.") };
  const grupos = BUS_TIPOS.map(([tipo, nome]) => [nome, achados.filter(a => a.tipo === tipo)]).filter(([, l]) => l.length), listas = busListasPorId();
  return { conta: plural(achados.length, "resultado", "resultados"), lista: aviso + grupos.map(([nome, l]) => `<section class="bus-grupo"><h3 class="rotulo">${nome}<span class="conta">${l.length}</span></h3>` +
    `<div class="escolhas">${l.slice(0, BUS_POR_GRUPO).map(a => busLinha(a, B.termo, listas)).join("")}</div>${
      l.length > BUS_POR_GRUPO ? `<p class="sub">E mais ${l.length - BUS_POR_GRUPO}. Escreva mais para afinar.</p>` : ""}</section>`).join("") };
}
function busDesenhar(B) {
  const p = busPartes(B);
  return cabecalhoFolha("Buscar em tudo") +
    campo("Procurar em tudo", `<input type="search" id="bus-termo" placeholder="Tarefa, plano, processo, protocolo…" autocomplete="off" spellcheck="false" enterkeyhint="search" value="${esc(B.termo)}" data-foco>`, "busca") +
    `<p id="bus-conta" class="sub bus-conta" aria-live="polite">${esc(p.conta)}</p><div id="bus-resultados" class="bus-resultados">${p.lista}</div>`;
}
/* So a lista e a contagem, e so com a busca por cima: com outra folha por cima, a busca se refaz inteira ao voltar. */
function busRefazer(B) {
  if (!folhaAtual || folhaAtual.B !== B) return;
  const p = busPartes(B), lista = document.getElementById("bus-resultados"), conta = document.getElementById("bus-conta");
  if (lista) lista.innerHTML = p.lista;
  if (conta) conta.textContent = p.conta;
}
/* O arquivo (concluidos e lixo), uma vez por abertura: o pedido e o da Memoria (um no ar vale para os dois). */
function busPedirArquivo(B) {
  B.arquivo = "pedindo";
  let pedido;
  try { pedido = Promise.resolve(memPedirArquivo()); } catch (e) { pedido = Promise.resolve(false); }
  return pedido.then(chegou => { B.arquivo = chegou ? "ok" : "nao"; busRefazer(B); });
}
function busAbrir() {
  if (folhaAtual && folhaAtual.B) { redesenharFolha("#bus-termo"); return folhaAtual.B; }
  const nuvem = Banco.nuvem === true, B = { termo: "", arquivo: nuvem ? "pedindo" : "ok" };
  botoesMudaram();  // a folha abre onde estava o botao
  abrirFolha({ B, classe: "busca", desenhar: () => busDesenhar(B), guardar() { if (temCampo("#bus-termo")) B.termo = valor("#bus-termo"); } });
  if (nuvem) busPedirArquivo(B);
  return B;
}
/* Digitou no campo da busca: refaz so a lista. */
function busDigitou(ev) {
  const el = ev && ev.target, B = folhaAtual && folhaAtual.B;
  if (!el || el.id !== "bus-termo" || !B) return;
  B.termo = String(el.value || "");
  busRefazer(B);
}

/* ---------- os toques (o acoes.js os registra) ---------- */
const BUS_ACOES = {
  busca() { if (!toqueRepetido()) busAbrir(); },
  /* tarefa, passo, anotacao, concluido e lixo: a ficha por cima; plano e processo: a tela deles (a busca fecha) */
  "bus-abrir"(d) {
    if (!d || !d.id || toqueRepetido()) return;
    if (d.tipo === "plano") {
      if (!PV.planos.has(d.id)) return brinde("Este plano não existe mais.");
      fecharTodasAsFolhas();
      T.planoAberto = null;
      T.processoAberto = null;
      navegar("planos", "voos");
      return abrirPlano(d.id);
    }
    if (d.tipo === "processo") return abrirProcesso(d.id);
    if (!acharItem(d.id)) return brinde("Este item não está mais aqui.");
    if (d.tipo === "lista") return abrirItemDaLista(d.id);
    abrirEdicao(d.id);
  },
};
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("input", busDigitou);
