"use strict";
/* telas-memoria.js: a aba Memoria, com Listas · Anotacoes · Concluidos · Performance · Lixo · Registro (a escolha mora em
   T.subs.memoria), e a busca local da aba (T.busca). O Registro (telaRegistro, carregarRegistro, Como era) mora em
   telas-registro.js; as Listas (telaListas, a fileira e a lista aberta), em telas-listas.js.
   Todo texto do usuario passa por esc().

   - Anotacoes: a arvore de pastas (rota › subcategoria, arvoreDeAnotacoes do anotacoes.js) em dobras. Quem diz o que
     esta recolhido e T.anotFechado (o summary e um toque; o details nao abre nem fecha sozinho), e a busca abre tudo.
     + Anotacao abre o despejo. Abrir uma anotacao por aqui marca "vista as HH:MM" so na tela (memVistas: nada e
     gravado). Virar tarefa fica no ⋯ da ficha (ficha-virar-tarefa chama ACOES_ANOTACOES["anot-virar-tarefa"]).
   - Concluidos: por dia, o mais novo primeiro, com a soma das milhas do dia. Lixo: o mais novo primeiro e Esvaziar lixo
     (confirma, apaga de vez, um brinde so depois). Os dois com Restaurar: o restaurar do ficha.js (volta para Proximas).
   - Concluidos e lixo vem de PV.itens (os passos concluidos de um plano; no modo local, tudo), que vale mais, e do
     arquivo (PV.arquivo), que nao fica na memoria: ele e pedido ao entrar na parte (a pilula, ou a aba com ela
     escolhida: memAoEntrar), pelo Buscar mais antigos e ao abrir uma linha do Registro, nunca ao desenhar. Na falha, o
     erro do banco nao fica no topo de todas as abas. O Registro le do mesmo jeito (memAoEntrar).
   - As linhas nao deslizam e nao tem a caixa de concluir: ali ela concluiria uma anotacao (a ficha nem oferece) ou
     "reabriria" um concluido sem tira-lo de Concluidos. No lugar dela, um icone parado.
   - A busca refaz so a lista (#mem-corpo), nao a pagina: o campo nao e trocado enquanto ele digita (o teclado do celular
     nao perde a palavra que esta compondo).
   Os nomes do 3.0 ficam (telaAnotacoes, ACOES_ANOTACOES e os anot-*); o resto leva mem. */

const MEM_SUBS = [["listas", "Listas"], ["anotacoes", "Anotações"], ["percepcoes", "Percepções"], ["concluidos", "Concluídos"], ["performance", "Performance"], ["progresso", "Progresso"], ["lixo", "Lixo"], ["registro", "Registro"]];
const MEM_DICA = { listas: "Procurar na lista…", anotacoes: "Procurar nas anotações…", concluidos: "Procurar nos concluídos…", lixo: "Procurar no lixo…", registro: "Procurar no registro…" };
/* o arquivo (concluidos e lixo): "nao" (ainda nao chegou, ou falhou), "pedindo" ou "ok"; memPedido: o pedido no ar, memNoAr
   o desde dele (null = os 500 mais recentes; so a Performance pede com desde) e memEsperam quantos esperam ele acabar para
   pedir o seu */
let memArquivo = "nao", memPedido = null, memNoAr = null, memEsperam = 0;
/* id da anotacao -> quando ele a abriu por aqui. So na tela: nunca vai para o banco */
const memVistas = new Map();

registrarAjuda({
  membusca: ["Procurar", "Filtra a parte aberta da Memória enquanto você digita: os itens da lista aberta (com os de cima deles), as anotações, os concluídos e o lixo pelo título e pelos detalhes; o registro pelo título. Acento e maiúscula não fazem diferença. Para procurar em todo o app, use a lupa lá em cima."],
  lixo: ["Lixo", "O que você jogou fora, o mais recente primeiro. Restaurar devolve o item para Próximas ações. Esvaziar lixo apaga de vez tudo o que está aqui: não dá para desfazer, mas o Registro guarda como cada item era. Sem internet, aparece só o que está neste aparelho."],
});

/* ---------- pequenas pecas ---------- */
const memSubAtual = () => (MEM_SUBS.some(([v]) => v === T.subs.memoria) ? T.subs.memoria : "listas");
const memTermo = () => semAcento(T.busca);
const memCasa = (i, termo) => !termo || semAcento(`${i.titulo || ""} ${i.nota || ""}`).includes(termo);
/* Os itens de uma lista que nao fica toda na memoria (feito ou lixo): os de PV.itens, que valem mais (a copia do
   arquivo pode ser velha: o restaurado continua la ate a proxima busca), e os do arquivo, sem repetir. */
function memDaLista(lista) {
  const vistos = new Set(), out = [];
  for (const i of PV.itens.values()) { vistos.add(i.id); if (i.lista === lista) out.push(i); }
  for (const i of PV.arquivo) if (i && i.lista === lista && !vistos.has(i.id)) { vistos.add(i.id); out.push(i); }
  return out;
}
/* Uma linha: a ficha do item sem a caixa de concluir. caixa: o icone parado no lugar dela (ou nada, com a classe
   mem-anot); lado: o que vai a direita; acao: o toque no corpo; extra: etiquetas a mais. */
function memFicha(i, { caixa = "", lado = "", acao = "editar", extra = "", classe = "" } = {}) {
  const id = esc(i.id), meta = etiquetas(i) + extra;
  return `<div class="ficha${classe}" data-id="${id}">${caixa}<button type="button" class="corpo" data-acao="${acao}" data-id="${id}">` +
    `<span class="titulo">${esc(i.titulo) || '<span class="apagado">(sem título)</span>'}</span>${meta ? `<span class="meta">${meta}</span>` : ""}</button>${lado}</div>`;
}
const memRestaurar = i => `<button type="button" class="bt leve mem-restaurar" data-acao="restaurar" data-id="${esc(i.id)}">${ICO.voltar}Restaurar</button>`;
const memMarca = (icone, classe) => `<span class="caixa mem-marca${classe || ""}" aria-hidden="true">${icone}</span>`;
/* "Hoje", "Ontem", "09/12" ou "09/12/25" */
const memRotuloDoDia = iso => { const t = dataCurta(iso); return t.charAt(0).toUpperCase() + t.slice(1); };
/* "vista às 14:32" no mesmo dia; depois, "vista ontem" ou "vista 09/12" */
function memVista(ms) {
  const dia = diaISO(new Date(ms));
  return "vista " + (dia === diaISO() ? "às " + horaCurta(ms) : dataCurta(dia));
}

/* ---------- o arquivo (concluidos e lixo) ---------- */
/* Pede o arquivo ao banco, sem esperar: a aba se refaz quando ele chega (ou falha). desde: o da Performance
   (desdeDoDesempenho); sem ele, os 500 mais recentes. Com um pedido no ar que serve (o mesmo, ou uma janela que comeca
   antes) e ninguem na fila, devolve o mesmo; senao entra na fila e pede o seu na vez dele. Dois no ar, o que chegasse
   por ultimo valeria (a Performance contaria os 500 dos Concluidos); na fila, o ultimo pedido e o ultimo a chegar
   (Concluidos, Performance e Concluidos de novo: ficam os 500). Chegou = o banco trocou PV.arquivo; na falha, o banco
   poe o motivo em PV.erro, que apareceria no topo de toda aba: aqui a falha so vira a dica da parte, e o proximo pedido
   tenta de novo. Resolve com true quando chegou. */
function memPedirArquivo({ desde = null } = {}) {
  if (memPedido) {
    if (!memEsperam && (desde === null ? memNoAr === null : memNoAr !== null && memNoAr <= desde)) return memPedido;
    memEsperam++;
    const depois = () => { memEsperam--; return memPedirArquivo({ desde }); };
    return memPedido.then(depois, depois);
  }
  if (!Banco.buscarArquivo) return Promise.resolve(false);
  memArquivo = "pedindo";
  memNoAr = desde;
  const antes = PV.arquivo, erroAntes = PV.erro;
  const fim = () => {
    const chegou = PV.arquivo !== antes;
    if (!chegou && PV.erro !== erroAntes) PV.erro = erroAntes;
    memPedido = null;
    if (memEsperam) return chegou;  // quem espera pede o seu agora: a aba se refaz quando ele acabar
    memArquivo = chegou ? "ok" : "nao";
    if (T.rota === "memoria") desenhar();
    return chegou;
  };
  let pedido;
  try { pedido = Promise.resolve(desde === null ? Banco.buscarArquivo() : Banco.buscarArquivo({ desde })); } catch (e) { pedido = Promise.reject(e); }
  memPedido = pedido.then(fim, fim);
  return memPedido;
}
/* O arquivo que a parte precisa: a Performance, tudo desde o comeco do mes passado (desempenho.js); as outras, os 500
   mais recentes, como sempre. */
const memPedirDaParte = (sub = memSubAtual()) => memPedirArquivo(sub === "performance" ? { desde: desdeDoDesempenho(agora()) } : {});
/* enquanto o arquivo nao chegou: so o que esta no aparelho, e o botao que pede de novo. estado: o da Performance, que
   olha tambem a janela (pfParcial) */
function memParcial(estado = memArquivo) {
  if (estado === "ok") return "";
  if (estado === "pedindo") return '<p class="sub mem-parcial" role="status">Buscando os mais antigos…</p>';
  return '<div class="mem-parcial"><p class="sub">Mostrando só o que está neste aparelho.</p><button type="button" class="bt" data-acao="mem-arquivo">Buscar mais antigos</button></div>';
}

/* ---------- Anotacoes ---------- */
/* Uma pasta: o summary e o toque que recolhe (anot-recolher); recolhida, o corpo nem e desenhado. O id do summary
   devolve o foco a ele quando a tela e refeita (teclado). */
function memPasta(k, titulo, n, corpo, aberta) {
  return `<details class="dobra mem-pasta"${aberta ? " open" : ""}><summary id="anot-${esc(k.replace(/[^\w-]/g, "_"))}" data-acao="anot-recolher" data-k="${esc(k)}">` +
    `<span class="dobra-titulo">${titulo}<span class="conta">${plural(n, "anotação", "anotações")}</span></span></summary>${aberta ? `<div class="dobra-corpo">${corpo}</div>` : ""}</details>`;
}
/* A anotacao: o titulo e as etiquetas (com "vista …" quando ele a abriu por aqui) e, a direita, o dia em que nasceu. */
function memLinhaDaAnotacao(i) {
  const vista = memVistas.get(i.id), criado = Number(i.criado);
  const data = Number.isFinite(criado) && criado > 0 ? dataCurta(diaISO(new Date(criado))) : "";
  return memFicha(i, { acao: "anot-abrir", classe: " mem-anot", extra: vista ? `<span class="etq">${esc(memVista(vista))}</span>` : "",
    lado: data ? `<span class="mem-data mono">${esc(data)}</span>` : "" });
}
/* A arvore de pastas. `abrirTudo` (busca ativa) ignora o que estava recolhido e, sem nada, diz que a busca nao achou.
   Uma pasta que so tem "Sem subcategoria" mostra as linhas direto, sem a pasta de dentro. O data-secao e a chave do bloco
   (blocos.js): escondido, ele continua escondido quando a busca tira pastas ou o contador de uma muda. */
function telaAnotacoes(lista, abrirTudo) {
  const arv = arvoreDeAnotacoes(lista);
  if (!arv.length) return abrirTudo ? vazio("Nada aqui", "Nenhuma anotação com esse texto.") : vazio("Nenhuma anotação", "Use + Anotação para tirar algo da cabeça sem virar tarefa.");
  const aberta = k => abrirTudo || !T.anotFechado.has(k);
  const linhas = itens => `<div class="fichas">${itens.map(memLinhaDaAnotacao).join("")}</div>`;
  return `<div class="mem-pastas" data-secao="pastas">${arv.map(f => {
    const rk = "r:" + (f.rota ? f.rota.id : "sem"), direto = f.grupos.length === 1 && !f.grupos[0].sub;
    const corpo = direto ? linhas(f.grupos[0].itens) : f.grupos.map(g => {
      const sk = rk + ":s:" + (g.sub ? g.sub.id : "nsub");
      return memPasta(sk, g.sub ? esc(g.sub.nome) : "Sem subcategoria", g.itens.length, linhas(g.itens), aberta(sk));
    }).join("");
    return memPasta(rk, f.rota ? esc(f.rota.nome) : "Sem pasta", f.n, corpo, aberta(rk));
  }).join("")}</div>`;
}
function memAnotacoes() {
  const termo = memTermo(), lista = itensDe("referencia").filter(i => memCasa(i, termo));
  return `<div class="mem-cab"><button type="button" class="bt forte" data-acao="anot-nova">+ Anotação</button>${ajuda("referencia")}</div>` + telaAnotacoes(lista, !!termo);
}

/* ---------- Concluidos e Lixo ---------- */
const memQuando = i => Number(i.feitoEm) || Number(i.mudado) || 0;
/* O arquivo e, sem repetir, o passo concluido antes de hoje que espera a mae aberta numa lista ativa (esperaAMae,
   passos.js): sem ele, o passo sumiria daqui ate a mae se concluir. */
function memDosConcluidos() {
  const lista = memDaLista("feito"), ids = new Set(lista.map(i => i.id));
  for (const i of PV.itens.values()) if (passoConcluidoAntes(i) && !ids.has(i.id)) lista.push(i);
  return lista;
}
function memConcluidos() {
  const termo = memTermo(), lista = memDosConcluidos().filter(i => memCasa(i, termo)).sort((a, b) => memQuando(b) - memQuando(a));
  const dias = [];
  for (const i of lista) {
    const k = diaISO(new Date(memQuando(i))), d = dias[dias.length - 1];
    if (d && d.k === k) d.itens.push(i); else dias.push({ k, itens: [i] });
  }
  const cab = `<div class="mem-cab"><p class="sub">O que você já fez, dia a dia, com as milhas.</p>${ajuda("concluidos")}</div>` + memParcial();
  if (!dias.length) return cab + (termo ? vazio("Nada aqui", "Nenhum item com esse texto.") : vazio("Nada concluído por aqui", "O que você concluir vem para cá no dia seguinte, com as milhas do dia."));
  const maes = idsDeMaes([...PV.itens.values(), ...PV.arquivo]);  // uma vez por tela: a mae no arquivo voa 0, os passos dela, os proprios
  const linha = i => memFicha(i, { caixa: memMarca(ICO.check, " feito"), lado: memRestaurar(i), extra: milhasVoadas(i, maes) ? `<span class="etq">${milhasVoadas(i, maes)} milhas</span>` : "" });
  return cab + dias.map(d => {
    const milhas = d.itens.reduce((s, i) => s + milhasVoadas(i, maes), 0);
    return secao(esc(memRotuloDoDia(d.k)), "", `<div class="fichas">${d.itens.map(linha).join("")}</div>`,
      `<span class="mem-dia-conta mono">${plural(d.itens.length, "tarefa", "tarefas")} · ${milhas} milhas</span>`);
  }).join("");
}
function memLixo() {
  const todos = memDaLista("lixo"), termo = memTermo();
  const lista = todos.filter(i => memCasa(i, termo)).sort((a, b) => (Number(b.mudado) || 0) - (Number(a.mudado) || 0));
  const esvaziar = todos.length ? `<button type="button" class="bt perigo" data-acao="esvaziar-lixo">${ICO.lixo}Esvaziar lixo</button>` : "";
  const cab = `<div class="mem-cab"><p class="sub">O que você jogou fora.</p>${esvaziar}${ajuda("lixo")}</div>` + memParcial();
  if (!lista.length) return cab + (termo && todos.length ? vazio("Nada aqui", "Nenhum item com esse texto.") : vazio("Lixo vazio", "O que você jogar fora fica aqui até você esvaziar."));
  return cab + `<div class="fichas">${lista.map(i => memFicha(i, { caixa: memMarca(ICO.lixo), lado: memRestaurar(i) })).join("")}</div>`;
}

/* ---------- a tela ---------- */
function memCorpo(sub = memSubAtual()) {
  return sub === "concluidos" ? memConcluidos() : sub === "performance" ? performanceCorpo() : sub === "progresso" ? progressoCorpo() : sub === "lixo" ? memLixo() : sub === "registro" ? telaRegistro() : sub === "percepcoes" ? telaPercepcoes() : sub === "listas" ? telaListas() : memAnotacoes();
}
function telaMemoria() {
  const sub = memSubAtual();
  const trilho = menuDeAbas("memoria", MEM_SUBS, sub, "memoria-sub", "memoria", "Partes da memória");
  /* Performance e Progresso so mostram numeros e as Percepcoes tem a grade dos meses: nao ha o que filtrar, entao nao tem a caixa */
  const busca = sub === "performance" || sub === "progresso" || sub === "percepcoes" ? "" : campo("Procurar", `<input type="search" id="mem-busca" placeholder="${MEM_DICA[sub]}" autocomplete="off" enterkeyhint="search" value="${esc(T.busca)}">`, "membusca");
  return trilho + busca + `<div id="mem-corpo" class="mem-corpo">${memCorpo(sub)}</div>`;
}
/* Digitou na busca da aba: refaz so a lista. Fora da aba (nao deveria acontecer), a pagina inteira. */
function memDigitou(ev) {
  const el = ev && ev.target;
  if (!el || el.id !== "mem-busca") return;
  T.busca = String(el.value || "");
  const corpo = document.getElementById("mem-corpo");
  if (!corpo || T.rota !== "memoria") return desenhar();
  corpo.innerHTML = memCorpo();
  if (typeof aplicarBlocos === "function") aplicarBlocos(corpo);  // os blocos escondidos continuam escondidos
  preencherFotos(corpo);
  if (typeof ligarArrastar === "function") ligarArrastar();
}

/* ---------- os toques ---------- */
const ACOES_ANOTACOES = {
  /* o summary da pasta: quem abre e fecha e T.anotFechado (o details nao muda sozinho) */
  "anot-recolher"(d, bt, ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    if (!d || !d.k) return;
    if (T.anotFechado.has(d.k)) T.anotFechado.delete(d.k); else T.anotFechado.add(d.k);
    desenhar();
  },
  "anot-nova"() { abrirCaptura("despejo"); },
  /* a ficha da anotacao; o "vista" fica so na tela */
  "anot-abrir"(d) {
    if (!d || !d.id || !acharItem(d.id)) return;
    memVistas.set(d.id, agora());
    abrirEdicao(d.id);
  },
  /* Salva o que ele digitou e leva para Proximas acoes, na mesma pasta; abre a ficha de tarefa (do ⋯ da ficha). */
  async "anot-virar-tarefa"(d) {
    if (toqueRepetido()) return;
    botoesMudaram();
    if (await salvarItem(d.id, { lista: "proximas" })) { abrirEdicao(d.id); brinde("Virou tarefa em Próximas ações."); }
  },
};

/* O que a parte escolhida precisa e nao fica na memoria: Concluidos e Lixo pedem o arquivo (de novo, mesmo ja chegado:
   o que foi para o lixo em outra aba so aparece assim; a Performance, o dela: memPedirDaParte), o Registro le a primeira
   pagina. Ao entrar na aba (registrarEntrada) e ao tocar na pilula; nunca ao desenhar. */
function memAoEntrar() {
  const sub = memSubAtual();
  if (sub === "concluidos" || sub === "performance" || sub === "progresso" || sub === "lixo") return memPedirDaParte(sub);
  if (sub === "registro") return carregarRegistro();
  return null;
}

registrarTela("memoria", telaMemoria);
registrarAba("memoria", "Memória", ICO.arquivo, 5);
registrarEntrada("memoria", memAoEntrar);
registrarAcoes(ACOES_ANOTACOES);
registrarAcoes({
  /* a pilula (de novo na mesma, recarrega) */
  "memoria-sub"(d) {
    if (toqueRepetido()) return;
    fecharMenuDeAbas("memoria");
    T.subs.memoria = MEM_SUBS.some(([v]) => v === d.v) ? d.v : "listas";
    memAoEntrar();
    desenhar();
  },
  "mem-arquivo"() { if (toqueRepetido()) return; memPedirDaParte(); botoesMudaram(); desenhar(); },
  /* Apaga de vez o que esta no lixo (o que esta aqui: o aparelho e o arquivo que chegou). Um brinde so, depois. */
  "esvaziar-lixo"() {
    if (toqueRepetido()) return;
    const n = memDaLista("lixo").length;
    if (!n) return;
    confirmar(`Apagar de vez ${plural(n, "item", "itens")} do lixo? Não dá para desfazer.`, "Esvaziar", () => {
      const fora = new Set(memDaLista("lixo").map(i => i.id));
      for (const id of fora) Banco.apagarItem(id);
      PV.arquivo = PV.arquivo.filter(i => !fora.has(i.id));
      desenhar();
      brinde(fora.size ? `Lixo esvaziado: ${plural(fora.size, "item apagado", "itens apagados")} de vez.` : "O lixo já estava vazio.");
    });
  },
});
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("input", memDigitou);
