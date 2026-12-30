"use strict";
/* telas-acoes.js: a aba Acoes, com as listas Todas · Vencidos · Proximas · Aguardando · Um dia · Com IA · Matriz (a escolha mora em
   T.subs.acoes), a folha Filtrar e as pilulas dos filtros ligados.

   Todas junta as tres listas em secoes; Todas e Proximas tem o Filtrar (horario, data, categoria, lugar, quem faz e, so em
   Todas, a lista). O estado dos filtros e o do nucleo (T.fHora, T.fData, T.fRota, T.fLista, T.ctx, T.quem) e nao e
   guardado: ao abrir o app, tudo volta para Tudo. T.quem e o mesmo "Quem faz" do Hoje e da torre. Proximas, Aguardando e
   Um dia tem a linha rapida (Um dia e a tela de lista, telas-listas.js); as fichas deslizam (concluir e menu rapido, do gestos.js; quem conclui e o ACOES.concluir).
   Com IA veio do agente-ia.js (so a parte de tela; as regras ficaram la). A matriz e a do 3.0: o quadrante vem das milhas
   e do prazo (quadranteDe, fila.js) e soltar noutro quadrante e do arrastar.js (zonas q1..q4). "Com data" nao existe mais:
   virou a Semana do Hoje.
   Os nomes do 3.0 ficam (passaNosFiltros, filtrosLigados, filtroQuem, fileiraQuem, telaComIA...); o resto leva ac. */

const AC_SUBS = [["todas", "Todas"], ["vencidos", "Vencidos"], ["proximas", "Próximas"], ["aguardando", "Aguardando"], ["umdia", "Um dia"], ["comia", "Com IA"], ["matriz", "Matriz"]];
const AC_LISTAS = [["proximas", "Próximas"], ["aguardando", "Aguardando"], ["umdia", "Um dia"]];
/* grupo -> [campo de T, valores aceitos (null: rota ou lugar que exista)] */
const AC_GRUPOS = { lista: ["fLista", ["proximas", "aguardando", "umdia"]], hora: ["fHora", ["com", "sem"]], data: ["fData", ["com", "sem"]], rota: ["fRota", null], ctx: ["ctx", null], quem: ["quem", ["eu", "ia"]] };
const AC_QUADRANTES = [["q1", "Faça já", "urgente e importante"], ["q2", "Agende", "importante, sem pressa"], ["q3", "Delegue", "urgente, pouco importante"], ["q4", "Corte", "nem um nem outro"]];

registrarAjuda({
  acoes: ["Ações", "As suas ações em sete vistas. Todas junta Próximas, Aguardando e Um dia. Vencidos mostra as que passaram do prazo. Cada lista sozinha tem a linha para criar ali mesmo. Com IA acompanha o que está com um agente. Matriz separa as próximas em urgente e importante. As que têm data aparecem no Hoje, em Semana."],
  vencidos: ["Vencidos", "As tarefas com o prazo que já passou, da mais atrasada para a mais nova. As que você marcou para outro dia (Fazer no dia, a estrela de um bloco ou um lembrete) saem do Hoje e esperam aqui até o dia chegar; as outras aparecem aqui e também no Hoje. Para tirar daqui, conclua ou mude o prazo na ficha. Um dia, talvez não entra: ali o prazo fica guardado."],
  "filtro-lista": ["Lista", "Só na aba Todas: escolhe de qual lista mostrar as ações, Próximas, Aguardando ou Um dia. Todas mostra as três, cada uma na sua seção."],
  "filtro-hora": ["Horário", "Com horário mostra só as ações com lembrete marcado (dia e hora, que toca). Sem horário mostra as outras. Prazo não conta aqui: ele é data, não lembrete."],
  "filtro-data": ["Data", "Com data mostra as ações que têm lembrete, dia marcado ou prazo. Sem data mostra as que não têm nenhum dos três, boas para escolher o que encaixar no dia."],
  "filtro-rota": ["Categoria", "Mostra só as ações de uma rota (Trabalho, Saúde…). A rota pode vir da própria ação ou do plano em que ela está. Sem categoria mostra as que não têm rota nenhuma."],
  "filtro-ordem": ["Ordem", "Padrão mostra as mais novas primeiro. Prazo mais perto põe em cima a que vence antes. Fazer no dia mais perto põe em cima a do dia marcado mais próximo (o dia do lembrete também conta). As que não têm a data escolhida ficam no fim. A escolha fica guardada neste aparelho."],
  "acoes-escondidas": ["Escondidas pela categoria", "Algumas categorias (rotas) escondem as ações delas aqui: Só a partir do dia esconde até a data chegar; Nunca esconde sempre. No Hoje e nos lembretes elas aparecem normalmente. Toque em Ver para mostrar as de uma categoria. Para mudar, Filtrar > Editar categorias."],
  "filtro-lugar": ["Lugar", "Mostra só as ações que dá para fazer num lugar, como No carro ou Na rua. Uma ação marcada em vários lugares aparece em cada um. Qualquer mostra todas."],
  "matriz-q1": ["Faça já", "Urgente e importante: prazo em até 2 dias (ou lembrete de hoje) e 500 milhas. É o que vem primeiro. Arraste para outra caixa para mudar o prazo ou as milhas."],
  "matriz-q2": ["Agende", "Importante, sem pressa: 500 milhas, prazo longe ou nenhum. É onde mora o que faz diferença; marque um dia para não virar urgente."],
  "matriz-q3": ["Delegue", "Urgente, pouco importante: prazo perto, mas de 100 ou 250 milhas. Vale pedir a alguém (Aguardando) ou resolver rápido."],
  "matriz-q4": ["Corte", "Nem urgente nem importante. Vale perguntar se precisa mesmo ser feito, e mandar para Um dia ou para o lixo."],
});

/* A lista escolhida; uma que nao existe (a Com data do 3.0, num link velho) vale como Todas. */
const acSubAtual = () => (AC_SUBS.some(([v]) => v === T.subs.acoes) ? T.subs.acoes : "todas");
/* A tarefa com passo aberto sai das listas: os passos dela aparecem no lugar, com "↳ <mae>" em cima (passos.js). */
const acSemMaes = lista => { const maes = maesComPassoAberto(); return lista.filter(i => !maes.has(i.id)); };
/* As abertas que a lista mostra antes dos filtros: Todas junta as tres. */
const acAbertasDa = sub => acSemMaes(sub === "todas" ? AC_LISTAS.flatMap(([l]) => abertos(l)) : abertos("proximas"));
/* As que a rota manda esconder nas Acoes (escondidaNasAcoes, rotas.js) saem; filtrar pela rota mostra todas as dela. */
const acVisiveis = (lista, ms = agora()) => { const f = acRotaDoFiltro(T.fRota); return lista.filter(i => !escondidaNasAcoes(i, ms, f)); };
/* "Ver <rota> (n)": uma pilula por rota com acao escondida; tocar liga o filtro da rota. */
function acVerEscondidas(lista, ms = agora()) {
  const f = acRotaDoFiltro(T.fRota), n = new Map();
  for (const i of lista) if (escondidaNasAcoes(i, ms, f)) { const r = rotaDoItem(i); n.set(r, (n.get(r) || 0) + 1); }
  if (!n.size) return "";
  const pil = [...n].map(([r, k]) => `<button type="button" class="pilula" data-acao="filtro" data-g="rota" data-v="${esc(r)}">Ver ${esc(rotaPorId(r).nome)} (${k})</button>`).join("");
  return `<div class="trilho escondidas" role="group" aria-label="Escondidas pela categoria"><span class="sub">Escondidas:</span>${pil}${ajuda("acoes-escondidas")}</div>`;
}

/* ---------- a ordem (pedido de 27/12/2026): Padrao, Prazo mais perto ou Fazer no dia mais perto ----------
   Guardada no aparelho (localStorage), ao contrario dos filtros: e um jeito de ver, nao uma busca. */
const AC_ORDENS = [["", "Padrão"], ["prazo", "Prazo mais perto"], ["dia", "Fazer no dia mais perto"]];
const AC_CHAVE_ORDEM = "pv.ordemAcoes";
function ordemDasAcoes() {
  let v = "";
  try { v = typeof localStorage !== "undefined" && localStorage ? localStorage.getItem(AC_CHAVE_ORDEM) || "" : ""; } catch (e) { v = ""; }
  return AC_ORDENS.some(([k]) => k && k === v) ? v : "";
}
T.ordemAcoes = ordemDasAcoes();
function mudarOrdem(v) {
  T.ordemAcoes = AC_ORDENS.some(([k]) => k === v) ? v : "";
  try { if (typeof localStorage !== "undefined" && localStorage) localStorage.setItem(AC_CHAVE_ORDEM, T.ordemAcoes); } catch (e) { /* vale so nesta pagina */ }
  acFiltrosMudaram();
}
/* A data que a ordem usa: o prazo (o da mae, para o passo sem prazo) ou o dia de fazer (senao o dia do lembrete). */
function acDataDaOrdem(i, ordem) {
  if (ordem === "prazo") { const m = maeDe(i); return i.prazo || (m && m.prazo) || ""; }
  if (ordem === "dia") return i.dia || (i.quando ? String(i.quando).slice(0, 10) : "");
  return "";
}
/* Do mais perto para o mais longe; sem a data no fim, na ordem de antes (o sort e estavel). */
function acOrdenar(lista, ordem = T.ordemAcoes) {
  if (!ordem) return lista;
  const d = new Map(lista.map(i => [i.id, acDataDaOrdem(i, ordem)]));
  return lista.slice().sort((a, b) => { const x = d.get(a.id), y = d.get(b.id); return x && y ? x.localeCompare(y) : x ? -1 : y ? 1 : 0; });
}

/* ---------- Vencidos (pedido de 15/12/2026) ---------- */
/* As abertas com o prazo que ja passou (prazoVencido, fila.js), da mais atrasada para a mais nova. Um dia nao entra (ali o
   prazo fica guardado e nao cobra), nem a anotacao. As planejadas para outro dia sairam do Hoje (prazoPuxaParaHoje) e
   esperam aqui; o Hoje avisa delas (hjVencidasFora). A tarefa com passo aberto da o lugar ao passo da vez (passos.js),
   que entra com o prazo dela: a ordem e o grupo vem do dono do prazo (donoDoPrazo). */
function acVencidas(agoraMs = agora()) {
  const itens = [...PV.itens.values()], prazo = i => String(donoDoPrazo(i, agoraMs, itens).prazo);
  const vencidas = itens.filter(i => !i.feitoEm && ATIVAS.includes(i.lista) && i.lista !== "referencia" && i.lista !== "umdia" && prazoVencido(i, agoraMs));
  return acVisiveis(trocarMaesPelaVez(vencidas, itens), agoraMs).sort((a, b) => prazo(a).localeCompare(prazo(b)) || (a.criado - b.criado));
}
/* O prazo vencido do item puxa para o Hoje? O do passo da vez e o da mae. */
const acPuxaParaHoje = (i, ms) => prazoPuxaParaHoje(donoDoPrazo(i, ms), ms);
function acVencidos() {
  const ms = agora(), lista = acVencidas(ms);
  if (!lista.length) return secao("Vencidos", "vencidos", vazio("Nada vencido", "Nenhuma tarefa com o prazo vencido."));
  const fora = lista.filter(i => !acPuxaParaHoje(i, ms)), noHoje = lista.filter(i => acPuxaParaHoje(i, ms));
  const grupo = (nome, d) => (d.length ? `<h3 class="rotulo">${nome} (${d.length})</h3>${fichas(d)}` : "");
  return secao("Vencidos", "vencidos", grupo("Marcadas para outro dia", fora) + grupo("No Hoje", noHoje));
}

/* ---------- Quem faz (o filtro e T.quem, o mesmo do Hoje e da torre) ---------- */
const filtroQuem = (lista, quem = T.quem) => (quem === "ia" ? lista.filter(i => !!iaDe(i)) : quem === "eu" ? lista.filter(i => !iaDe(i)) : lista);
/* A fileira da folha Filtrar: so aparece se ha tarefa de IA aberta entre as da lista, ou se o filtro ja nao e Tudo. */
function fileiraQuem(semFiltro, quem = T.quem) {
  if (!quem && !semFiltro.some(i => !i.feitoEm && iaDe(i))) return "";
  const p = (q, n) => `<button type="button" class="pilula" data-acao="quem" data-q="${q}" aria-pressed="${quem === q}">${n}</button>`;
  return campo("Quem faz?", `<div class="trilho" role="group" aria-label="Quem faz">${p("", "Tudo")}${p("eu", "Só eu")}${p("ia", "Com IA")}</div>`, "quemfaz");
}

/* ---------- os filtros ---------- */
/* "lista" so existe na aba Todas: nas Proximas o filtro fica guardado, mas nao conta nem esconde. */
const filtrosDeT = () => ({ hora: T.fHora, data: T.fData, rota: T.fRota, ctx: T.ctx, quem: T.quem, lista: acSubAtual() === "todas" ? T.fLista : "" });
/* Rota apagada vale como Todas; local apagado, como Qualquer. */
const acRotaDoFiltro = r => (r === "sem" || rotaPorId(r) ? r : "");
/* "Com horario" e so o lembrete (quando); "Com data" e quando, dia ou prazo. */
function passaNosFiltros(i, f) {
  if (f.lista && i.lista !== f.lista) return false;
  if (f.hora === "com" && !i.quando) return false;
  if (f.hora === "sem" && i.quando) return false;
  const temData = !!(i.quando || i.dia || i.prazo);
  if (f.data === "com" && !temData) return false;
  if (f.data === "sem" && temData) return false;
  const rota = acRotaDoFiltro(f.rota);
  if (rota === "sem" && rotaDoItem(i)) return false;
  if (rota && rota !== "sem" && rotaDoItem(i) !== rota) return false;
  const lugar = ctxVivo(f.ctx);
  if (lugar && !lugaresVivos(i).includes(lugar)) return false;
  return filtroQuem([i], f.quem).length > 0;
}
/* Os filtros ligados, na ordem da folha: [grupo, texto da pilula]. Filtro apagado nao conta. */
function filtrosLigados(f = filtrosDeT()) {
  const l = [], rot = acRotaDoFiltro(f.rota), lugar = ctxVivo(f.ctx), lis = AC_LISTAS.find(([v]) => v === f.lista);
  if (lis) l.push(["lista", lis[1]]);
  if (f.hora) l.push(["hora", f.hora === "com" ? "Com horário" : "Sem horário"]);
  if (f.data) l.push(["data", f.data === "com" ? "Com data" : "Sem data"]);
  if (rot) l.push(["rota", rot === "sem" ? "Sem categoria" : rotaPorId(rot).nome]);
  if (lugar) l.push(["ctx", nomeCtx(lugar)]);
  if (f.quem) l.push(["quem", f.quem === "ia" ? "Com IA" : "Só eu"]);
  return l;
}
/* A tarefa criada pela linha rapida das Proximas some da tela se nao passa nos filtros: diz onde ela foi parar. */
const escondidaPelosFiltros = it => { if (it && !passaNosFiltros(it, filtrosDeT())) brinde("Criada. Está escondida pelos filtros."); return it; };
/* Valor desconhecido (ou de rota/local que nao existe mais) volta a Tudo. */
function mudarFiltro(grupo, v) {
  if (!Object.prototype.hasOwnProperty.call(AC_GRUPOS, grupo)) return;
  const [campoDeT, aceitos] = AC_GRUPOS[grupo], valorNovo = String(v == null ? "" : v);
  const ok = !valorNovo || (aceitos ? aceitos.includes(valorNovo) : grupo === "rota" ? valorNovo === "sem" || !!rotaPorId(valorNovo) : localVivo(valorNovo));
  T[campoDeT] = ok ? valorNovo : "";
  acFiltrosMudaram();
}
function limparFiltros() { T.fLista = T.fHora = T.fData = T.fRota = T.ctx = T.quem = ""; acFiltrosMudaram(); }
/* A lista de tras e a folha (se aberta) mudam na hora; o eco do toque nao vale (as pilulas mudam de lugar). */
function acFiltrosMudaram() {
  botoesMudaram();
  if (folhaAtual && folhaAtual.filtros) redesenharFolha("#nenhum");
  desenhar();
}

/* ---------- a folha Filtrar ---------- */
function abrirFiltros() {
  botoesMudaram();  // ela abre onde estava o botao
  abrirFolha({ filtros: true, viva: true, desenhar: acDesenharFiltros });
}
/* Um grupo: o rotulo com o "?" e uma fileira de pilulas; tocar numa ja filtra a lista atras. */
const acGrupo = (nome, g, atual, opcoes, chave) => campo(nome, `<div class="trilho" role="group" aria-label="${nome}">${opcoes.map(([v, t]) =>
  `<button type="button" class="pilula" data-acao="filtro" data-g="${g}" data-v="${esc(v)}" aria-pressed="${atual === v}">${esc(t)}</button>`).join("")}</div>`, chave);
function acDesenharFiltros() {
  const sub = acSubAtual(), lugares = locais();
  return cabecalhoFolha("Filtrar", "filtros") +
    (sub === "todas" ? acGrupo("Lista", "lista", T.fLista, [["", "Todas"], ...AC_LISTAS], "filtro-lista") : "") +
    acGrupo("Horário", "hora", T.fHora, [["", "Tudo"], ["com", "Com horário"], ["sem", "Sem horário"]], "filtro-hora") +
    acGrupo("Data", "data", T.fData, [["", "Tudo"], ["com", "Com data"], ["sem", "Sem data"]], "filtro-data") +
    acGrupo("Categoria", "rota", acRotaDoFiltro(T.fRota), [["", "Todas"], ...rotas().map(r => [r.id, r.nome]), ["sem", "Sem categoria"]], "filtro-rota") +
    '<p class="sub"><button type="button" class="bt leve" data-ir="planos" data-sub="hangar" data-fecha="1">Editar categorias</button></p>' +
    (lugares.length ? acGrupo("Lugar", "ctx", ctxVivo(T.ctx), [["", "Qualquer"], ...lugares], "filtro-lugar") : "") +
    fileiraQuem(acAbertasDa(sub)) +
    campo("Ordem", `<div class="trilho" role="group" aria-label="Ordem">${AC_ORDENS.map(([v, t]) =>
      `<button type="button" class="pilula" data-acao="acoes-ordem" data-v="${v}" aria-pressed="${T.ordemAcoes === v}">${t}</button>`).join("")}</div>`, "filtro-ordem") +
    rodape('<button type="button" class="bt" data-acao="filtro-limpar">Limpar</button><button type="button" class="bt forte" data-acao="fechar-folha">Pronto</button>');
}

/* ---------- a tela ---------- */
function telaAcoes() {
  const sub = acSubAtual();
  const nVencidas = acVencidas().length, subs = AC_SUBS.map(([v, n]) => [v, v === "vencidos" && nVencidas ? `${n} · ${nVencidas}` : n]);
  const trilho = menuDeAbas("acoes", subs, sub, "acoes-sub", "acoes", "Listas de ações");
  const corpo = sub === "todas" || sub === "proximas" ? acComFiltros(sub)
    : sub === "vencidos" ? acVencidos()
    : sub === "aguardando" ? acAguardando()
    : sub === "umdia" ? acUmDia()
    : sub === "comia" ? telaComIA()
    : acMatriz();
  return trilho + "\n" + corpo;
}
/* Todas e Proximas: o Filtrar no cabecalho, as pilulas ligadas (cada uma tira o seu filtro) e "N de M". */
function acComFiltros(sub) {
  const ms = agora(), emTodas = sub === "todas", f = filtrosDeT(), ligados = filtrosLigados(f), abertasDaLista = acAbertasDa(sub), todas = acVisiveis(abertasDaLista, ms);
  const lista = acOrdenar(todas.filter(i => passaNosFiltros(i, f))), verEscondidas = acVerEscondidas(abertasDaLista.filter(i => passaNosFiltros(i, Object.assign({}, f, { rota: "" }))), ms);
  const ordem = AC_ORDENS.find(([v]) => v && v === T.ordemAcoes);
  const pilulaOrdem = ordem ? `<button type="button" class="pilula ligada" data-acao="acoes-ordem" data-v="" aria-label="Voltar à ordem padrão">${esc(ordem[1])}${ICO.mais}</button>` : "";
  const filtrar = `<div class="ac-filtrar"><button type="button" class="bt${ligados.length ? " forte" : ""}" data-acao="filtrar">${ligados.length ? "Filtrar · " + ligados.length : "Filtrar"}</button>${ajuda("filtros")}</div>`;
  const pilulasLigadas = (ligados.length || pilulaOrdem ? `<div class="trilho filtros-ligados" role="group" aria-label="Filtros ligados">${ligados.map(([g, t]) =>
    `<button type="button" class="pilula ligada" data-acao="filtro-tirar" data-g="${g}" aria-label="Tirar o filtro ${esc(t)}">${esc(t)}${ICO.mais}</button>`).join("")}${pilulaOrdem}` +
    (ligados.length ? `<span class="mono n-de-m">${lista.length} de ${plural(todas.length, "ação", "ações")}</span>` : "") + "</div>" : "") + verEscondidas;
  const vaziaPorFiltro = ligados.length && todas.length && !lista.length;
  const nada = vaziaPorFiltro ? vazio("Nada por aqui", "Nenhuma ação com esses filtros.", '<button type="button" class="bt" data-acao="filtro-limpar">Limpar filtros</button>')
    : vazio("Nada por aqui", "Faça a triagem da caixa de entrada ou crie uma ação pelo +.");
  if (emTodas) {
    const secoes = AC_LISTAS.map(([l, nome]) => {
      const d = lista.filter(i => i.lista === l);
      return d.length ? `<h3 class="rotulo">${nome} (${d.length})</h3>${fichas(d, { modo: l === "umdia" ? "simples" : "normal" })}` : "";
    }).join("");
    return secao("Todas as ações", "todas", pilulasLigadas + (lista.length ? secoes : nada), filtrar);
  }
  /* as concluidas hoje ficam riscadas embaixo; nao deslizam (deslizar reabriria sem aviso). So as de hoje: o passo
     concluido antes espera a mae nas Proximas (esperaAMae, passos.js) e nao e de hoje */
  const feitas = itensDe("proximas").filter(i => i.feitoEm && i.feitoEm >= inicioDoDia() && passaNosFiltros(i, f));
  return secao("Próximas ações", "proximas", pilulasLigadas + (lista.length ? fichas(lista) : nada) + linhaRapida("proximas", "Nova próxima ação…") +
    (feitas.length ? `<h3 class="rotulo">Concluídas hoje</h3>${fichas(feitas, { deslizar: false })}` : ""), filtrar);
}
function acAguardando() {
  const lista = acVisiveis(acSemMaes(abertos("aguardando")));
  return secao("Aguardando", "aguardando", (lista.length ? fichas(lista) : vazio("Ninguém te deve nada", "O que você delegar ou pedir aparece aqui.")) +
    linhaRapida("aguardando", "Estou esperando… (de quem?)"));
}
/* Um dia e uma lista como as da Memoria (telas-listas.js): os quatro formatos, item dentro de item, o Relembrar. Os
   passos de um item ficam com ele (a contagem ao lado do titulo), nao soltos na lista. */
function acUmDia() { return telaDaLista(LISTA_UMDIA); }

/* ---------- a matriz ---------- */
/* O quadrante vem das milhas e do prazo (fila.js); dentro dele, a ordem dos pontos. Cada quadrante e uma zona do
   arrastar.js (data-solta="q1".."q4"): soltar noutro muda milhas ou prazo (soltarNaMatriz). Um toque abre a ficha. A
   tarefa com passo aberto fica de fora: os passos dela entram como as outras. */
function acMatriz() {
  const agoraMs = agora(), por = { q1: [], q2: [], q3: [], q4: [] };
  for (const i of ordenarPorPontos(acVisiveis(acSemMaes(abertos("proximas")), agoraMs), agoraMs)) por[quadranteDe(i, agoraMs)].push(i);
  const linha = i => `<button type="button" class="linha" data-acao="editar" data-id="${esc(i.id)}" data-arrasta="${esc(i.id)}">${linhaDaMae(i)}${esc(i.titulo) || '<span class="apagado">(sem título)</span>'}</button>`;
  const quad = ([q, titulo, dica]) => `<div class="quad ${q}" data-solta="${q}"><div class="quad-cab"><h3>${titulo}</h3>${ajuda("matriz-" + q)}</div><p class="sub">${dica}</p>` +
    (por[q].length ? por[q].map(linha).join("") : '<p class="sub apagado">Nenhuma ação</p>') + "</div>";
  return secao("Urgente × importante", "matriz", `<div class="matriz">${AC_QUADRANTES.map(quad).join("")}</div>` +
    '<p class="sub">Segure e arraste uma ação para outra caixa para mudar as milhas ou o prazo. Um toque abre a ficha.</p>');
}

/* ---------- a aba Com IA (veio do agente-ia.js; as regras e as folhas ficaram la) ---------- */
function iaBotoes(i) {
  const ia = iaDe(i), id = esc(i.id), b = (acao, rot, forte) => `<button type="button" class="bt${forte ? " forte" : ""}" data-acao="${acao}" data-id="${id}">${rot}</button>`;
  const link = iaLinkSeguro(ia.link);
  if (ia.estado === "mandar") return b("ia-copiar", "Copiar pedido") + b("ia-mandei", "Mandei", true);
  if (ia.estado === "com") return (link ? `<a class="bt" href="${esc(link)}" target="_blank" rel="noopener">Abrir conversa</a>` : "") + (iaUltimoAjuste(i) ? `<button type="button" class="bt" data-acao="ia-copiar" data-id="${id}" data-o="ajustes">Copiar ajustes</button>` : "") + b("ia-pronto", "Ficou pronto", true);
  return b("ia-ajustes", "Pedir ajustes") + b("ia-aprovar", "Aprovar", true);
}
function iaCartao(i) {
  const ia = iaDe(i);
  return `<div class="ia-item">${fichaItem(i)}<div class="av-botoes ia-botoes">${ia.estado === "com" ? `<span class="sub">${esc(ia.agente || "agente")} · ${iaDiasCom(i)}</span>` : ""}${iaBotoes(i)}</div></div>`;
}
function telaComIA() {
  const g = iaGrupos(agora());
  const corpo = IA_ESTADOS.filter(e => g[e].length).map(e => `<h3 class="rotulo">${IA_ROTULO[e]} · ${g[e].length}</h3>${g[e].map(iaCartao).join("")}`).join("");
  return secao("Com IA", "comia", corpo || vazio("Nenhuma tarefa com agente", "Na triagem, escolha “Para um agente de IA”; ou, na ficha de uma tarefa, a seção Agente de IA."));
}

/* ---------- linha rapida ---------- */
function acNovoDaLinha(form, campos) {
  const el = form && form.querySelector ? form.querySelector('[name="t"]') : null, t = el ? String(el.value || "").trim() : "";
  if (!t) return null;
  el.value = "";
  const it = novoItem(Object.assign({ titulo: t }, campos));
  Banco.item(it);
  return it;
}

registrarTela("acoes", telaAcoes);
registrarAba("acoes", "Ações", ICO.acoes, 3);
registrarAcoes({
  "acoes-sub"(d) { if (toqueRepetido()) return; fecharMenuDeAbas("acoes"); T.subs.acoes = AC_SUBS.some(([v]) => v === d.v) ? d.v : "todas"; desenhar(); },
  filtrar() { if (!toqueRepetido()) abrirFiltros(); },
  /* as pilulas da folha: o mesmo valor de novo nao muda nada, entao o eco do toque nao precisa de trava */
  filtro(d) { mudarFiltro(d.g, d.v); },
  /* o ✕ tira o filtro e a pilula de baixo sobe para o lugar: o eco do toque tiraria outro */
  "filtro-tirar"(d) { if (!toqueRepetido()) mudarFiltro(d.g, ""); },
  "filtro-limpar"() { limparFiltros(); },
  quem(d) { mudarFiltro("quem", d.q); },
  "acoes-ordem"(d) { if (!toqueRepetido()) mudarOrdem(d.v); },
});
registrarForms({
  /* grava o lugar filtrado: a tarefa nova ja nasce dentro do filtro de lugar */
  proximas(form) { escondidaPelosFiltros(acNovoDaLinha(form, porLugares({ lista: "proximas" }, [ctxVivo(T.ctx)]))); },
  aguardando(form) { acNovoDaLinha(form, { lista: "aguardando" }); },
  /* o nome antigo da linha de Um dia: hoje ela e a linha da lista (ls-guardar) */
  umdia(form) { lsGuardarDaLinha(form, LISTA_UMDIA); },
});
