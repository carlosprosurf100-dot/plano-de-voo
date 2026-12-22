"use strict";
/* assistente.js: o assistente de tras para frente. Monta um plano a partir do destino ("o que precisa estar pronto
   logo antes?") e um plano dentro do outro; no fim, decola.

   Ele edita um plano de verdade, em estado "rascunho", para nada se perder (a logica e a do 3.0):
   - W.p e uma COPIA de trabalho; W.base e como ela estava na ultima gravacao (null = o rascunho ainda nao existe).
     So grava se algo mudou: a cada botao, ao fechar ou cobrir a folha, quando a pagina sai da frente e numa pausa da
     digitacao;
   - o texto digitado e nao adicionado fica em rasc.textos e volta para o campo;
   - abrir e fechar sem mexer em nada nao cria rascunho;
   - se o plano decolar ou for apagado em outro aparelho, a folha fecha SEM gravar (conferirAssistente).
   Na pilha de folhas o assistente e uma folha so: andar de um plano para o outro (E outro plano, Voltar para, abrir um
   rascunho que chega) troca o W dentro da mesma folha, e W.volta guarda o caminho de volta. Um botao muda de lugar a
   cada passo: por isso o segundo toque de um toque duplo nao conta. */

let PAUSA_PARA_GUARDAR = 800, relogioDoAssistente = 0;

registrarAjuda({
  decolar: ["Decolar", "O plano sai do rascunho e entra em voo, junto com os planos que chegam nele e já estão prontos. A primeira ação vira tarefa, se você escreveu uma. Depois disso ele aparece em Voos, e o item de onde ele nasceu vai junto."],
});

/* O conteudo do plano, sem a hora e com os campos em ordem (o banco devolve os campos em outra ordem). */
const emOrdem = v => (Array.isArray(v) ? v.map(emOrdem) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, emOrdem(v[k])])) : v);
const retratoDoPlano = p => JSON.stringify(emOrdem(Object.assign({}, p, { mudado: 0 })));
/* Uma copia do rascunho com todos os campos do assistente. */
function comoRascunho(plano) {
  const p = copia(plano), rasc = p.rasc || {};
  p.chega = chegadas(p);
  completarRota(p);  // os botoes mostram o que vai ser gravado (o banco faz o mesmo), tambem ao reler o rascunho
  p.rasc = Object.assign({ passo: 1, primeira: "", hoje: true }, rasc, { textos: Object.assign({ escala: "", risco: "", desvio: "", passos: {} }, rasc.textos) });
  return p;
}
const assistenteAberto = () => (folhaAtual && folhaAtual.W) || null;
const rascunhoDoItem = itemId => [...PV.planos.values()].find(p => p.estado === "rascunho" && p.origem === itemId) || null;
/* O assistente de cima, se ainda for um rascunho (em outro aparelho, ele pode ter decolado ou sido apagado). */
const assistenteDeCima = W => W.volta.map(id => PV.planos.get(id)).filter(p => p && p.estado === "rascunho").pop() || null;

/* ---------- guardar ---------- */
function lerCamposDoAssistente(W) {
  const { p, aberta } = W, t = p.rasc.textos;
  const ler = (id, gravar) => { const el = document.querySelector("#folha #" + id); if (el) gravar(el.value, el); };
  ler("w-destino", v => { p.destino = v; });
  ler("w-porque", v => { p.porque = v; });
  ler("w-data", v => { p.data = v || null; });
  ler("w-escala", v => { t.escala = v; });
  ler("w-temp-n", v => { t.risco = v; });
  ler("w-temp-b", v => { t.desvio = v; });
  ler("w-primeira", v => { p.rasc.primeira = v; });
  ler("w-hoje", (v, el) => { p.rasc.hoje = !!el.checked; });
  ler("w-levar", (v, el) => { p.rasc.levarDentro = !!el.checked; });
  const e = p.escalas.find(x => x.id === aberta);
  if (!e) return;
  ler("w-nome", v => { if (v.trim()) e.nome = v.trim(); });
  ler("w-est", v => { if (v) e.data = v; else delete e.data; });
  ler("w-passo", v => { if (v) t.passos[e.id] = v; else delete t.passos[e.id]; });
}
/* Sem destino escrito, o que ele mudou e guardado com o ultimo destino (na tela, o campo continua vazio). */
const versaoParaGuardar = W => (W.p.destino.trim() || W.base === null ? W.p : Object.assign({}, W.p, { destino: JSON.parse(W.base).destino }));
/* criar: cria o rascunho mesmo sem nada ter mudado (ele tocou em "Tracar a rota"). Devolve se gravou. */
function guardarAssistente({ criar = false } = {}) {
  clearTimeout(relogioDoAssistente);
  const W = assistenteAberto();
  if (!W || W.saiu) return false;
  lerCamposDoAssistente(W);
  const versao = versaoParaGuardar(W), agoraEsta = retratoDoPlano(versao), novo = W.base === null;
  if (!versao.destino.trim() || agoraEsta === (novo ? (criar ? null : W.inicial) : W.base)) return false;
  Banco.plano(copia(versao));
  W.base = agoraEsta;
  return true;
}
function digitouNoAssistente() {
  if (!assistenteAberto()) return;
  clearTimeout(relogioDoAssistente);
  relogioDoAssistente = setTimeout(guardarAssistente, PAUSA_PARA_GUARDAR);
}
/* Grava a copia de trabalho como esta, sem reler os campos da tela. */
function gravarAssistente(W, criar) {
  clearTimeout(relogioDoAssistente);
  const versao = versaoParaGuardar(W), agoraEsta = retratoDoPlano(versao);
  if (W.saiu || !versao.destino.trim() || (W.base === null && !criar) || agoraEsta === W.base) return;
  Banco.plano(copia(versao));
  W.base = agoraEsta;
}
/* Chegou dado novo. O rascunho de outro aparelho so entra se aqui nada mudou desde a ultima gravacao. */
function conferirAssistente() {
  const W = assistenteAberto();
  if (!W || W.saiu || W.base === null) return;
  const daqui = PV.planos.get(W.p.id);
  if (!daqui || daqui.estado !== "rascunho") {
    W.saiu = true;
    fecharFolha();
    return brinde(daqui ? "Este plano decolou em outro aparelho." : "Este rascunho foi apagado em outro aparelho.");
  }
  const novo = comoRascunho(daqui), retrato = retratoDoPlano(novo);
  if (retrato === W.base) return;
  lerCamposDoAssistente(W);
  if (retratoDoPlano(W.p) !== W.base) return;  // ele esta escrevendo: vale o que ele fizer aqui
  W.p = novo;
  W.base = retrato;
  const foco = document.activeElement;
  redesenharFolha(foco && foco.id ? "#" + foco.id : "#nenhum");
}

/* ---------- abrir ---------- */
/* planoId: continua um rascunho. deItem: o item que vira plano (se ja ha rascunho dele, continua).
   chega: onde o plano novo chega. volta: ids dos assistentes de cima. tela: o plano em cuja tela se abriu.
   guardar: cria o rascunho ja (o destino foi digitado por ele, no "+").
   final: um destino final (sem escalas, sem tempestades); porque, rota e data vem da folha "Novo destino final".
   levarDentro: o item de lista tem itens dentro; a caixa que os leva como passos nasce marcada.
   Com um assistente ja no topo, este toma o lugar dele na mesma folha (o de antes e guardado). */
function abrirAssistente({ planoId, destino = "", deItem = null, chega = [], volta = [], tela = null, guardar = false, final = false, porque = "", rota = "", data = null, levarDentro = false } = {}) {
  const existente = planoId ? PV.planos.get(planoId) : deItem ? rascunhoDoItem(deItem) : null;
  if (planoId && (!existente || existente.estado !== "rascunho")) {
    fecharTodasAsFolhas();
    if (!existente) return brinde("Este rascunho não existe mais.");
    T.planoAberto = planoId;
    T.ordenar = null;
    return navegarParaPlano();
  }
  const pai = chega.length && PV.planos.get(chega[0].plano);
  /* o plano que chega leva a rota do pai, ate o "" de Sem rota (como criarVoo) */
  const p = comoRascunho(existente || novoPlano(Object.assign({ estado: "rascunho", destino, chega, rumo: pai ? pai.rumo || "" : "" }, pai && pai.rota != null ? { rota: pai.rota } : {},
    deItem ? { origem: deItem } : {}, final ? { final: true } : {}, porque ? { porque } : {}, rota ? { rota } : {}, data ? { data } : {},
    levarDentro ? { rasc: { levarDentro: true } } : {})));
  const inicial = retratoDoPlano(p), W = { p, base: existente ? inicial : null, inicial, volta, tela, aberta: "", saiu: false, pensando: false };
  const anterior = assistenteAberto();
  if (anterior && !anterior.saiu) { guardarAssistente({ criar: true }); anterior.saiu = true; }
  botoesMudaram();
  if (anterior) {
    folhaAtual.W = W;
    redesenharFolha();
    folhaNoTopo();
  } else abrirFolha({
    W, cheia: true,
    guardar() { guardarAssistente(); },
    aoFechar() { if (!this.W.saiu && this.W.base !== null) brinde("Rascunho guardado."); },
    desenhar() { return desenharAssistente(this.W); },
  });
  if (guardar) gravarAssistente(W, true);
}

/* ---------- item -> plano ---------- */
const podeVirarPlano = it => !!it && !it.feitoEm && (ATIVAS.includes(it.lista) || it.lista === "passo" || it.lista === "colecao");
/* O item so muda quando o plano decola. Se ele ja e de um plano, o novo chega na escala dele. O item de lista com itens
   dentro abre com a caixa "Levar os itens de dentro como passos" marcada (rasc.levarDentro). */
function virarPlano(itemId) {
  const it = acharItem(itemId);
  if (!podeVirarPlano(it)) { brinde("Este item já mudou em outro lugar."); return desenhar(); }
  const pai = PV.planos.get(it.plano);
  abrirAssistente({ destino: it.titulo, deItem: it.id, tela: T.rota === "planos" ? T.planoAberto : null,
    chega: pai && pai.origem !== it.id ? [{ plano: pai.id, escala: escalaValida(pai, it.escala) }] : [], levarDentro: itensQueViramPassos(it.id).length > 0 });
}
/* Do "+": se ha mais do que uma linha de texto, anexo ou lembrete, o que foi capturado vira um item ANTES de abrir o
   assistente, e fica mesmo que ele desista do plano. O anexo que ainda sobe vai para esse item. Devolve o item ou null. */
function capturarComoOrigem() {
  const [titulo, ...resto] = String(C.texto || "").trim().split("\n"), nota = resto.join("\n").trim();
  const lembrete = C.tipo === "lembrete" && C.lembrete;
  if (!nota && !capTemAnexo() && !lembrete) return null;
  const it = capNovoItem(Object.assign({ titulo: titulo.trim() || capTituloSemTexto(), nota },
    lembrete ? Object.assign({ lista: "proximas", quando: C.lembrete }, C.alarme ? { alarme: C.alarme } : {}) : {}), true);
  Banco.item(it);
  capItemDoLote.set(C.fotos, it.id);
  return it;
}
/* O tipo Plano do "+": a captura fecha e o assistente abre no lugar dela. */
function capturarPlano() {
  if (toqueRepetido()) return;
  guardarDigitado();
  if (C.tipo === "lembrete" && C.lembrete && !String(C.texto || "").trim() && !capTemAnexo()) return brinde("Escreva alguma coisa primeiro.");
  const it = capturarComoOrigem(), destino = it ? it.titulo : String(C.texto || "").trim();
  for (const f of pilhaDeFolhas) if (f.captura) f.fechando = true;  // a folha que fecha nao guarda o texto de volta no C
  capLimpar();
  while (folhaAtual && (folhaAtual.captura || folhaAtual.despejo)) fecharFolha();
  abrirAssistente(it ? { destino, deItem: it.id } : { destino, guardar: true });
}

/* ---------- desenhar ---------- */
function desenharAssistente(W) {
  const { p } = W, passo = p.rasc.passo, final = !!p.final, passos = final ? [1, 2, 4] : [1, 2, 3, 4], cima = assistenteDeCima(W), item = p.origem && acharItem(p.origem);
  const topo = (titulo, chave) => cabecalhoFolha(titulo, chave)
    + `<div class="as-passos" role="img" aria-label="Passo ${passos.indexOf(passo) + 1} de ${passos.length}">${passos.map(n => `<i class="${n <= passo ? "ok" : ""}"></i>`).join("")}</div>`
    + (cima ? `<div><button type="button" class="bt leve" data-acao="w-subir">${ICO.voltar}Voltar para “${esc(cima.destino)}”</button></div>` : "")
    + ondeChega(p).map(o => `<p class="sub">Chega em “${esc(o.escala ? o.escala.nome : o.plano.destino)}”${o.escala ? `, de “${esc(o.plano.destino)}”` : ""}. ${ajuda("convergencia")}</p>`).join("")
    + (item ? `<p class="sub">Nasceu de “${esc(item.titulo)}”. O item só muda quando o plano decolar.</p>` : "");
  const apagar = W.base === null ? "" : `<button type="button" class="bt perigo" data-acao="w-apagar">${ICO.lixo}Apagar rascunho</button>`;
  const fim = (rotulo, acao = "w-seguir") => `<div class="as-rasc"><span class="sub">Tudo fica guardado como rascunho.</span>${ajuda("rascunho")}${apagar}</div>` +
    `<div class="rodape entre"><button type="button" class="bt" data-acao="${passo > 1 ? "w-voltar" : "fechar-folha"}">${passo > 1 ? "Voltar" : "Fechar"}</button><button type="button" class="bt forte" data-acao="${acao}">${rotulo}</button></div>`;
  if (passo === 1) return topo(final ? "Novo destino final" : "Novo plano de voo", final ? "destinofinal" : "planos") + passoDestino(p) + fim("Traçar a rota");
  if (passo === 2) return topo("De trás para frente", "tras") + (final ? passoDeTrasFinal(W) : passoDeTras(W)) + fim("Daqui já começo");
  if (passo === 3) return topo("Tempestades", "tempestades") + passoTempestades(p) + fim(p.tempestades.length ? "Seguir" : "Sem riscos, seguir");
  return topo("Decolagem", "decolar") + passoDecolagem(p, cima) + (cima ? fim("Guardar e voltar", "w-subir") : fim("Decolar", "w-decolar"));
}
/* O item de lista com itens abertos logo dentro: a caixa que os leva como passos do plano (marcada, se ele nao a tirou).
   Aparece no destino e na decolagem. */
function caixaLevarDentro(p) {
  const n = p.origem ? itensQueViramPassos(p.origem).length : 0;
  if (!n) return "";
  return `<div class="as-levar"><label class="as-hoje"><input type="checkbox" id="w-levar"${p.rasc.levarDentro !== false ? " checked" : ""}><span>${n === 1 ? "Levar o item de dentro como passo" : `Levar os ${n} itens de dentro como passos`}</span></label>${ajuda("levardentro")}</div>
    <p class="sub">${n === 1 ? "Ele continua" : "Eles continuam"} na lista, com a marca de passo do plano.</p>`;
}
function passoDestino(p) {
  const rota = rotaPorId(p.rota), pil = (v, rot, on) => `<button type="button" class="pilula" data-acao="w-rota" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
  return caixaLevarDentro(p) + campo(p.final ? "O que é chegar lá?" : "Aonde você quer chegar?", `<input type="text" id="w-destino" data-foco value="${esc(p.destino)}" placeholder="Ex.: loja própria vendendo sozinha" autocomplete="off">`)
    + campo("Por que isso importa?", `<input type="text" id="w-porque" value="${esc(p.porque || "")}" placeholder="O motivo é o combustível" autocomplete="off">`)
    + campo("Pouso estimado (opcional)", `<input type="date" id="w-data" value="${esc(p.data || "")}">`, "estimativa")
    + campo("Rota", `<div class="trilho" role="group" aria-label="Rota">${pil("", "Sem rota", !rota) + rotas().map(r => pil(r.id, r.nome, !!rota && rota.id === r.id)).join("")}</div>` +
      (!rota && p.rota !== "" && p.rumo ? `<p class="sub">Rumo antigo: “${esc(p.rumo)}”</p>` : ""), "rota");
}
/* Destino final: so os voos que ja chegam nele, e o botao para criar mais um. Nao ha escalas nem pergunta de escala. */
function passoDeTrasFinal(W) {
  const { p } = W;
  return `<div class="cadeia"><div class="elo destino"><span class="rotulo">Destino final</span><span class="nome">${esc(p.destino)}</span></div>${planosQueChegam(p.id).map(q => linhaDoVoo(q, p.id, null)).join("")}
    <div><button type="button" class="bt forte" data-acao="w-outro-plano" data-escala="">${ICO.planos}Que voo leva até lá?</button></div></div>
    <p class="sub">Cada voo é um plano que chega aqui. Dá para decolar sem nenhum e ligar depois.</p>`;
}
function passoDeTras(W) {
  const { p, aberta } = W, t = p.rasc.textos, alvo = p.escalas[0] ? p.escalas[0].nome : p.destino;
  const voos = escalaId => planosQueChegam(p.id, escalaId).map(q => linhaDoVoo(q, p.id, escalaId)).join("");
  const outro = escalaId => `<button type="button" class="bt leve" data-acao="w-outro-plano" data-escala="${esc(escalaId || "")}">${ICO.planos}Outro plano antes</button>`;
  const elo = e => {
    const acoes = acoesDoPlano(p.id, e.id), abriu = aberta === e.id;
    return `<div class="seta">${ICO.subir}<span>logo antes</span></div>
      <button type="button" class="elo abre" data-acao="w-abrir" data-id="${esc(e.id)}" aria-expanded="${abriu}"><span class="nome">${esc(e.nome)}</span>
        <span class="meta">${e.data ? `<span class="etq">${esc(textoDaEstimativa(e.data))}</span>` : ""}${acoes.length ? `<span class="etq">${plural(acoes.length, "passo", "passos")}</span>` : ""}<span class="etq ceu">${abriu ? "fechar" : "detalhes"}</span></span></button>
      ${abriu ? `<div class="det">${campo("Nome da escala", `<input type="text" id="w-nome" value="${esc(e.nome)}" autocomplete="off">`)}
        ${campo("Estimativa (opcional, não toca)", `<input type="date" id="w-est" value="${esc(e.data || "")}">`, "estimativa")}
        ${acoes.map(i => `<div class="linha-passo"><span>${esc(i.titulo)}</span>${i.lista === "passo" ? `<button type="button" class="bt-icone tirar-passo" data-acao="w-passo-tirar" data-id="${esc(i.id)}" aria-label="Jogar o passo “${esc(i.titulo)}” no lixo">${ICO.mais}</button>` : ""}</div>`).join("")}
        <form class="rapido" data-form="w-passo" autocomplete="off"><input type="text" id="w-passo" value="${esc(t.passos[e.id] || "")}" placeholder="Novo passo desta escala…" aria-label="Novo passo desta escala"><button class="bt" type="submit">Adicionar</button></form>
        <div class="rodape entre">${outro(e.id)}<button type="button" class="bt perigo" data-acao="w-tirar" data-id="${esc(e.id)}">Tirar escala</button></div></div>` : ""}${voos(e.id)}`;
  };
  return `<div class="cadeia"><div class="elo destino"><span class="rotulo">Destino</span><span class="nome">${esc(p.destino)}</span></div>${voos(null)}<div>${outro(null)}</div>${p.escalas.slice().reverse().map(elo).join("")}</div>
    <form data-form="w-escala" autocomplete="off" class="col"><label class="pergunta" for="w-escala">Para chegar em “${esc(alvo)}”, o que precisa estar pronto logo antes?</label>
      <input type="text" id="w-escala" data-foco value="${esc(t.escala)}" placeholder="Um resultado concreto" autocomplete="off">
      <div class="av-botoes"><button class="bt forte" type="submit">É uma escala</button><button class="bt ceu" type="button" data-acao="w-outro">${ICO.planos}É outro plano</button>${ajuda("convergencia")}
      ${Cap.amostra ? `<button type="button" class="bt" data-acao="w-copiloto"${W.pensando ? " disabled" : ""}>${W.pensando ? "Copiloto pensando…" : "Copiloto: sugerir a rota"}</button>` : ""}</div></form>
    <p class="sub">Pare quando chegar em algo que dá para começar hoje.</p>`;
}
function passoTempestades(p) {
  const t = p.rasc.textos;
  return `<div class="fichas">${p.tempestades.map(s => `<div class="tempestade"><span class="ico">${ICO.nuvem}</span><span class="txt"><b>${esc(s.nome)}</b>${s.planoB ? `<small>Desvio: ${esc(s.planoB)}</small>` : ""}</span>
    <span class="lado"><button type="button" class="bt-icone tirar-passo" data-acao="w-tirar-temp" data-id="${esc(s.id)}" aria-label="Tirar o risco “${esc(s.nome)}”">${ICO.mais}</button></span></div>`).join("") || vazio("Céu limpo por enquanto", "O que pode dar errado no caminho?")}</div>
    <form data-form="w-temp" autocomplete="off" class="col">${campo("O que pode atrapalhar?", `<input type="text" id="w-temp-n" value="${esc(t.risco)}" autocomplete="off">`)}
      ${campo("Se acontecer, eu… (o desvio)", `<input type="text" id="w-temp-b" value="${esc(t.desvio)}" autocomplete="off">`)}<div><button class="bt" type="submit">Anotar risco</button></div></form>`;
}
function passoDecolagem(p, cima) {
  const { vao, ficam } = decolamJunto(p), linhas = l => l.map(q => linhaDoVoo(q)).join("");
  return `<div class="cadeia"><div class="elo"><span class="rotulo">Hoje</span></div>${p.escalas.map(e => `<div class="seta">${ICO.descer}</div><div class="elo"><span class="nome">${esc(e.nome)}</span></div>`).join("")}
    <div class="seta">${ICO.descer}</div><div class="elo destino"><span class="rotulo">Destino</span><span class="nome">${esc(p.destino)}</span></div></div>
    ${cima ? `<p class="sub">Este plano decola junto com “${esc(cima.destino)}”, se tiver uma escala ou outro plano pronto chegando nele.</p>` : ""}
    ${vao.length ? `<h3 class="rotulo">Decolam junto</h3>${linhas(vao)}` : ""}
    ${ficam.length ? `<h3 class="rotulo">Continuam em rascunho</h3><p class="sub">Ainda sem escala nem outro plano pronto chegando.</p>${linhas(ficam)}` : ""}
    ${campo("Primeira ação, que dá para fazer já (opcional)", `<input type="text" id="w-primeira" data-foco value="${esc(p.rasc.primeira)}" placeholder="Ligar, escrever, pesquisar…" autocomplete="off">`)}
    <label class="as-hoje"><input type="checkbox" id="w-hoje"${p.rasc.hoje ? " checked" : ""}><span>Pôr essa ação na lista de hoje</span></label>
    ${caixaLevarDentro(p)}`;  // de novo aqui: o rascunho retomado pode pular o passo 1, e o item pode ter ganho itens dentro
}

/* ---------- mexer ---------- */
function adicionarPassoDigitado(W, escalaId) {
  const t = W.p.rasc.textos, texto = (t.passos[escalaId] || "").trim();
  delete t.passos[escalaId];
  if (texto) Banco.item(novoItem({ titulo: texto, lista: "passo", plano: W.p.id, escala: escalaId }));
  return !!texto;
}
function adicionarRiscoDigitado(W) {
  const t = W.p.rasc.textos, nome = t.risco.trim();
  if (!nome) return;
  W.p.tempestades.push({ id: novoId(), nome, planoB: t.desvio.trim(), escala: null, resolvida: false });
  t.risco = t.desvio = "";
}
/* Um toque no assistente: confere se ainda e um rascunho, le os campos, mexe na copia de trabalho, grava e redesenha.
   fn devolve false para nao redesenhar (os campos ficam como estao). */
function noAssistente(fn, foco) {
  conferirAssistente();
  const W = assistenteAberto();
  if (!W || W.saiu || toqueRepetido()) return;
  lerCamposDoAssistente(W);
  if (fn(W) === false || assistenteAberto() !== W) return;
  gravarAssistente(W);
  redesenharFolha(foco);
}
const resolvaOTexto = t => `Você escreveu “${t}”. Escolha “É uma escala” ou “É outro plano”, ou apague o texto.`;

/* Sobe o plano e os que chegam nele e ja estao prontos. Devolve os que decolaram.
   Cada um leva o seu item de origem, a sua primeira acao e o que ficou digitado. Na fila vao primeiro os planos: se so
   uma parte subir, nenhum item fica apontando para um plano que nao existe. O que se cria aqui tem id fixo: decolar o
   mesmo plano em dois aparelhos nao duplica nada. Depois, a tela vai para o plano (ou para aquele em que ele abriu). */
function decolar() {
  conferirAssistente();
  const W = assistenteAberto();
  if (!W || W.saiu || toqueRepetido()) return [];
  lerCamposDoAssistente(W);
  gravarAssistente(W, true);
  const subiram = [W.p, ...decolamJunto(W.p).vao].map(x => levantarVoo(x));
  for (const { p, rasc } of subiram) levarOrigem(p, rasc);
  for (const { p, rasc } of subiram) criarDoRascunho(p, rasc);
  W.saiu = true;
  botoesMudaram();
  fecharTodasAsFolhas();
  T.planoAberto = W.tela && PV.planos.has(W.tela) ? W.tela : W.p.id;
  T.ordenar = null;
  navegarParaPlano();
  brinde("Decolagem autorizada. Boa viagem.");
  abrirVezSePendente(subiram.map(x => x.p.id));
  return subiram.map(x => x.p);
}
function levantarVoo(rascunho) {
  const p = comoRascunho(rascunho), { rasc } = p;
  p.destino = p.destino.trim();
  if (rasc.textos.risco.trim()) p.tempestades.push({ id: novoId(), nome: rasc.textos.risco.trim(), planoB: rasc.textos.desvio.trim(), escala: null, resolvida: false });
  p.tempestades.forEach((s, k) => { if (!s.escala) s.escala = (p.escalas[Math.min(p.escalas.length - 1, k + 1)] || p.escalas[0] || {}).id || null; });
  p.diario.push({ t: agora(), texto: "Plano traçado de trás para frente." });
  p.estado = "em_voo";
  delete p.rasc;
  Banco.plano(p);
  return { p, rasc };
}
/* O item de origem vai para o plano e, se a caixa ficou marcada (o padrao), os itens de dentro viram passos. */
function levarOrigem(p, rasc) {
  if (p.origem) levarItemParaOPlano(p, p.origem, !rasc || rasc.levarDentro !== false);
}
function criarDoRascunho(p, { primeira, hoje, textos }) {
  const criar = (id, titulo, campos) => { if (titulo.trim()) Banco.criarItem(novoItem(Object.assign({ id, titulo: titulo.trim(), plano: p.id }, campos))); };
  for (const [escala, texto] of Object.entries(textos.passos)) criar(`passo-${p.id}-${escala}`, texto, { lista: "passo", escala: escalaValida(p, escala) });
  criar(`passo-${p.id}`, textos.escala, { lista: "passo", escala: null });  // resposta que ele nao disse se era escala ou plano
  criar(`acao-${p.id}`, primeira, { lista: "proximas", escala: p.escalas[0] ? p.escalas[0].id : null, hoje: hoje ? diaISO() : null, importante: true });
}

const ACOES_ASSISTENTE = {
  "novo-plano"() { if (!toqueRepetido()) abrirAssistente({}); },
  "w-seguir"() {
    noAssistente(W => {
      const { p } = W, passo = p.rasc.passo;
      if (passo === 1) {
        p.destino = p.destino.trim();
        if (!p.destino) { brinde("Diga qual é o destino."); return false; }
      }
      if (passo === 2) {
        if (p.rasc.textos.escala.trim()) { gravarAssistente(W); brinde(resolvaOTexto(p.rasc.textos.escala.trim())); return false; }
        if (!p.final && !p.escalas.length && !planosQueChegam(p.id).length) { brinde("Adicione pelo menos uma escala ou outro plano antes do destino."); return false; }
        for (const id of Object.keys(p.rasc.textos.passos)) adicionarPassoDigitado(W, id);
      }
      if (passo === 3) adicionarRiscoDigitado(W);
      p.rasc.passo = p.final && passo === 2 ? 4 : Math.min(4, passo + 1);
      W.aberta = "";
      gravarAssistente(W, true);
      botoesMudaram();
    });
  },
  "w-voltar"() { noAssistente(W => { const p = W.p; p.rasc.passo = p.final && p.rasc.passo === 4 ? 2 : Math.max(1, p.rasc.passo - 1); botoesMudaram(); }); },
  "w-rota"(d) { noAssistente(W => { W.p.rota = d.v || ""; }, "#nenhum"); },
  "w-abrir"(d) { noAssistente(W => { W.aberta = W.aberta === d.id ? "" : d.id; }, "#nenhum"); },
  "w-tirar"(d) {
    noAssistente(W => {
      const k = W.p.escalas.findIndex(e => e.id === d.id);
      if (k < 0) return;
      adicionarPassoDigitado(W, d.id);
      const [escala] = W.p.escalas.splice(k, 1), id = W.p.id;
      W.aberta = "";
      brinde("Escala tirada. Os passos dela continuam no plano, sem escala.", () => mudarPlano(id, p => {
        if (!p.escalas.some(e => e.id === escala.id)) p.escalas.splice(Math.min(k, p.escalas.length), 0, escala);
      }));
    }, "#nenhum");
  },
  "w-passo-tirar"(d) { noAssistente(() => { fxMandarParaOLixo(d.id); }, "#nenhum"); },
  "w-tirar-temp"(d) { noAssistente(W => { W.p.tempestades = W.p.tempestades.filter(s => s.id !== d.id); }, "#nenhum"); },
  /* a resposta da pergunta e outro plano: cria ja, chegando no ponto da pergunta, e abre o assistente dele */
  "w-outro"() {
    noAssistente(W => {
      const t = W.p.rasc.textos, nome = t.escala.trim();
      if (!nome) { brinde("Escreva o que precisa estar pronto antes."); return false; }
      t.escala = "";
      gravarAssistente(W, true);
      const q = criarVoo(W.p.id, W.p.escalas[0] ? W.p.escalas[0].id : null, nome);
      W.saiu = true;  // ja gravado: os campos da tela nao valem mais
      abrirAssistente({ planoId: q.id, volta: [...W.volta, W.p.id], tela: W.tela });
      return false;
    });
  },
  /* a folha Outro plano antes abre por cima; desistir volta para este assistente */
  "w-outro-plano"(d) {
    noAssistente(W => {
      gravarAssistente(W, true);
      abrirOutroPlano(W.p.id, d.escala || null, { volta: [...W.volta, W.p.id], tela: W.tela });
      return false;
    });
  },
  "w-subir"() {
    noAssistente(W => {
      const cima = assistenteDeCima(W);
      if (!cima) return undefined;
      if (W.p.rasc.passo === 4) { for (const id of Object.keys(W.p.rasc.textos.passos)) adicionarPassoDigitado(W, id); adicionarRiscoDigitado(W); }
      gravarAssistente(W);
      W.saiu = true;
      abrirAssistente({ planoId: cima.id, volta: W.volta.slice(0, W.volta.indexOf(cima.id)), tela: W.tela });
      return false;
    });
  },
  "w-decolar"() { decolar(); },
  /* a pergunta abre por cima; Cancelar volta para o assistente */
  "w-apagar"() {
    noAssistente(W => {
      if (W.base === null) return undefined;
      gravarAssistente(W);
      const id = W.p.id;
      confirmar(TEXTO_APAGAR_RASCUNHO, "Apagar rascunho", () => {
        const cima = assistenteDeCima(W);
        W.saiu = true;
        apagarPlanoInteiro(id);
        if (cima) abrirAssistente({ planoId: cima.id, volta: W.volta.slice(0, W.volta.indexOf(cima.id)), tela: W.tela });
        else if (assistenteAberto() === W) fecharFolha();
        else desenhar();
        brinde("Rascunho apagado.");
      });
      return false;
    });
  },
  "w-copiloto"() { copilotoNoAssistente(); },
};
const FORMS_ASSISTENTE = {
  "w-escala"() {
    noAssistente(W => {
      const t = W.p.rasc.textos, nome = t.escala.trim();
      if (!nome) return false;
      W.p.escalas.unshift({ id: novoId(), nome, feita: false });
      t.escala = "";
      gravarAssistente(W, true);
    }, "#w-escala");
    return "folha";
  },
  "w-passo"() { noAssistente(W => (W.aberta && adicionarPassoDigitado(W, W.aberta) ? undefined : false), "#w-passo"); return "folha"; },
  "w-temp"() { noAssistente(W => { adicionarRiscoDigitado(W); }, "#w-temp-n"); return "folha"; },
};

/* ---------- copiloto (so existe dentro do Claude: Cap.amostra) ---------- */
async function pedirCopiloto(destino, porque, existentes) {
  const pedido = `Você é o copiloto de um aplicativo pessoal de planejamento. O usuário quer chegar a este destino (objetivo): "${destino}".` +
    (porque ? ` Motivo: "${porque}".` : "") + (existentes.length ? ` Etapas que ele já definiu, em ordem: ${JSON.stringify(existentes)}.` : "") +
    ` Planeje DE TRÁS PARA FRENTE: parta do destino e pergunte o que precisa estar pronto logo antes, até chegar em algo que dá para começar hoje.` +
    ` Responda SOMENTE com JSON neste formato: {"escalas": ["..."], "tempestades": [{"nome": "...", "planoB": "..."}], "primeira_acao": "..."}.` +
    ` "escalas": de 3 a 6 etapas na ordem em que acontecem (da primeira até a última antes do destino), cada uma um resultado concreto com até 7 palavras, sem repetir as que ele já definiu.` +
    ` "tempestades": 2 ou 3 riscos reais do caminho, cada um com um desvio prático em "planoB". "primeira_acao": uma ação física que cabe em 15 minutos. Português do Brasil.`;
  const r = await Cap.amostra.json(pedido, { modelTier: "default" });
  const txt = v => (typeof v === "string" ? v.trim().slice(0, 120) : "");
  return {
    escalas: (Array.isArray(r && r.escalas) ? r.escalas : []).map(txt).filter(Boolean).slice(0, 6),
    tempestades: (Array.isArray(r && r.tempestades) ? r.tempestades : []).map(s => ({ nome: txt(s && s.nome), planoB: txt(s && s.planoB) })).filter(s => s.nome).slice(0, 3),
    primeira: txt(r && r.primeira_acao),
  };
}
async function copilotoNoAssistente() {
  const W = assistenteAberto();
  if (!W || !Cap.amostra) return;
  lerCamposDoAssistente(W);
  W.pensando = true;
  redesenharFolha();
  try {
    const s = await pedirCopiloto(W.p.destino, W.p.porque, W.p.escalas.map(e => e.nome));
    if (assistenteAberto() !== W || W.saiu) return;
    lerCamposDoAssistente(W);
    W.p.escalas = s.escalas.map(nome => ({ id: novoId(), nome, feita: false })).concat(W.p.escalas);
    if (!W.p.tempestades.length) W.p.tempestades = s.tempestades.map(x => Object.assign({ id: novoId(), escala: null, resolvida: false }, x));
    if (!W.p.rasc.primeira) W.p.rasc.primeira = s.primeira;
    gravarAssistente(W, true);
    brinde("O copiloto sugeriu a rota. Tire o que não fizer sentido.");
  } catch (e) { brinde(e && e.code === "rate_limited" ? "O copiloto está ocupado. Tente daqui a pouco." : "O copiloto não respondeu. Siga na mão."); }
  W.pensando = false;
  if (assistenteAberto() === W) redesenharFolha();
}
/* Na tela do plano: as sugestoes vem marcadas; Adicionar as marcadas grava so elas (copiloto-aceitar, telas-planos.js). */
function abrirCopiloto(p) {
  const S = { estado: "pensando", sug: null, marca: {}, planoId: p.id };
  botoesMudaram();
  abrirFolha({
    S,
    desenhar() {
      if (S.estado === "pensando") return cabecalhoFolha("Copiloto", "copiloto") + vazio("Calculando a rota", "O copiloto está pensando no seu destino…");
      if (S.estado === "erro") return cabecalhoFolha("Copiloto", "copiloto") + '<div class="aviso">O copiloto não respondeu agora. Tente de novo em instantes.</div>' + rodape('<button type="button" class="bt" data-acao="fechar-folha">Fechar</button>');
      const linha = (k, texto, sub) => `<label class="escolha"><input type="checkbox" data-marca="${k}"${S.marca[k] ? " checked" : ""}><span><b>${esc(texto)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></label>`;
      return cabecalhoFolha("Copiloto", "copiloto") + `<h3 class="rotulo">Escalas sugeridas</h3><div class="escolhas">${S.sug.escalas.map((e, k) => linha("e" + k, e)).join("") || '<p class="sub">Nenhuma sugestão nova.</p>'}</div>
        <h3 class="rotulo">Tempestades possíveis</h3><div class="escolhas">${S.sug.tempestades.map((s, k) => linha("t" + k, s.nome, s.planoB ? "Desvio: " + s.planoB : "")).join("") || '<p class="sub">Nenhuma.</p>'}</div>` +
        rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Descartar</button><button type="button" class="bt forte" data-acao="copiloto-aceitar">Adicionar as marcadas</button>');
    },
  });
  pedirCopiloto(p.destino, p.porque, p.escalas.map(e => e.nome)).then(s => {
    S.sug = s; S.estado = "pronto"; s.escalas.forEach((_, k) => { S.marca["e" + k] = true; }); s.tempestades.forEach((_, k) => { S.marca["t" + k] = true; });
  }).catch(() => { S.estado = "erro"; }).then(() => { if (folhaAtual && folhaAtual.S === S) redesenharFolha(); });
}

registrarAcoes(ACOES_ASSISTENTE);
registrarForms(FORMS_ASSISTENTE);

/* Os campos do assistente (ids w-...): digitar agenda a gravacao; a pagina sair da frente guarda na hora. As marcas da
   folha do copiloto (data-marca) vao para o estado dela. Cada ouvinte olha so o que e dele. */
function asDigitou(ev) {
  const el = ev && ev.target;
  if (el && /^w-/.test(el.id || "")) digitouNoAssistente();
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("input", asDigitou);
  document.addEventListener("change", ev => {
    asDigitou(ev);
    const el = ev.target, S = folhaAtual && folhaAtual.S;
    if (S && S.marca && el && el.dataset && el.dataset.marca) S.marca[el.dataset.marca] = !!el.checked;
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") guardarAssistente(); });
}
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("pagehide", () => guardarAssistente());
