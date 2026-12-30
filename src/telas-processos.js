"use strict";
/* telas-processos.js: os processos, na aba Planos (a sub Processos): a lista por estado, a tela do processo e as folhas
   dela, o anexar e o gravador. As regras moram em processos.js; aqui so se desenha, se grava e se responde aos toques.
   Todo texto do usuario passa por esc().

   - Lista: Em andamento e Esperando resposta abertas; Resolvidos e Arquivados recolhidos. O cartao mostra o titulo, com
     quem, o ultimo acontecimento, a proxima acao e o prazo de resposta (ambar perto, vermelho vencido).
   - A tela do processo (T.processoAberto) abre dentro da aba Planos, no lugar da lista, como a do plano: cabecalho,
     Proxima acao (criar aqui manda para Proximas ou Aguardando), Protocolos (Copiar), Linha do tempo (o acontecimento
     novo, com anexos e gravacao) e, no fim, Resolver (celebra), Arquivar e Reabrir.
   - O que se escreve na tela (acontecimento, protocolo, acao) e os anexos ja enviados ficam num rascunho por processo
     (procRascunhos): a tela e refeita a cada dado que chega e nada do que ele escreveu se perde.
   - Chega-se ao processo pela triagem (procTriar), pela ficha (procVirar, o Virar processo) e pelo Novo processo: a
     mesma folha (procAbrirNovo), que, com um item, mostra tambem os processos abertos para juntar.
   - Gravar: MediaRecorder (audio/webm;codecs=opus, senao audio/mp4); sem microfone na pagina, um texto explica o
     Compartilhar do celular. Parar solta o microfone, sobe o audio (Cap.fotos, o balde das fotos, que e o Banco.fotos) e
     grava na hora um acontecimento com ele. Sair da tela do processo para a gravacao (procPararGravacao).
   - A gravacao e guardada NESTE APARELHO antes de subir (IndexedDB, procArmazem: banco "plano-de-voo", loja "gravacoes",
     com o dono) e so sai dali depois de subir E de entrar no processo: fechar o app, o Android matar a pagina ou a
     internet cair no meio nao a perdem. A que nao subiu aparece como "Gravacao nao enviada", com Tentar enviar de novo, e
     sobe sozinha (ao abrir o app, ao abrir o processo, na volta da internet, ao voltar ao app e a cada minuto, no maximo
     uma tentativa por minuto). So as do dono que esta na conta: sair da conta as esconde, nunca as apaga. Sem
     IndexedDB, fica a memoria da pagina (e o aviso diz que fechar o app a perde).
   - Toda gravacao parte do processo vivo (procMudar le de novo PV.processos e grava uma copia). Botao que grava tem a
     trava do toque duplo; o efeito (brinde, celebracao) vem depois da gravacao. */

const PROC_PILULAS = [["andamento", "Em andamento"], ["esperando", "Esperando resposta"]];
const PROC_TIPOS_DE_AUDIO = ["audio/webm;codecs=opus", "audio/mp4"];
const PROC_SEM_GRAVADOR = "Este aparelho não deixa gravar aqui. Grave no celular e use o Compartilhar para mandar o áudio para a Caixa de entrada.";
/* os campos da tela que vao para o rascunho enquanto ele digita */
const PROC_CAMPOS = new Map([["proc-ev-t", "texto"], ["proc-acao-t", "acao"], ["proc-pr-codigo", "codigo"], ["proc-pr-desc", "descricao"]]);
const procRascunhos = new Map();  // id do processo -> { texto, acao, esperar, codigo, descricao, anexos, enviando }
let procGravacao = null;          // a gravacao em andamento: { processoId, tipo, pedacos, inicio, stream, rec, relogio, fim }

registrarAjuda({
  procesperando: ["Esperando resposta", "Os processos em que você já fez a sua parte e espera a empresa, o órgão ou a pessoa responder. Criar uma ação de espera traz o processo para cá; na tela do processo, as pílulas também mudam."],
  procestado: ["Em andamento ou esperando", "Em andamento: a próxima jogada é sua. Esperando resposta: você já fez a sua parte e espera o outro lado. Toque numa pílula para mudar. Resolver e Arquivar ficam no fim da tela."],
  prazoresposta: ["Prazo de resposta", "O dia em que prometeram responder. Não toca: a etiqueta fica âmbar quando faltam 2 dias ou menos e vermelha quando o dia passa, para você saber a hora de cobrar."],
  comquem: ["Com quem", "A empresa, o órgão ou a pessoa do outro lado. A ação criada como espera vai para Aguardando com esse nome."],
  juntarprocesso: ["Juntar a um processo", "O texto do item vira um acontecimento do processo, com as fotos e os anexos, e o item sai da lista onde estava. Escolha um processo aberto ou crie um novo."],
  procreenviar: ["Gravação não enviada", "A gravação ainda não subiu (sem internet ou internet fraca) e fica guardada neste aparelho até ser enviada, mesmo se você fechar o app. Quando a internet voltar, ela sobe sozinha e vira um acontecimento do processo; Tentar enviar de novo manda agora."],
  procreenviarmem: ["Gravação não enviada", "A gravação não conseguiu subir (sem internet ou internet fraca) e ficou guardada aqui. Quando a internet voltar, ela sobe sozinha e vira um acontecimento do processo; Tentar enviar de novo manda agora. Este navegador não deixa guardar no aparelho: ela fica só enquanto o app estiver aberto, então não feche o app antes de ela subir."],
  procsemprocesso: ["Gravação sem processo", "O processo desta gravação foi apagado antes de ela subir. Ela continua guardada neste aparelho e não entra em nenhum processo sozinha. Mandar para a Caixa de entrada sobe o áudio e cria um item com ele, para você decidir onde guardar."],
});

/* ---------- pequenas pecas ---------- */
function procRascunho(id) {
  let R = procRascunhos.get(id);
  if (!R) { R = { texto: "", acao: "", esperar: false, codigo: "", descricao: "", anexos: [], enviando: 0 }; procRascunhos.set(id, R); }
  return R;
}
const procCampoDaTela = id => document.querySelector("#" + id);
/* O que esta nos campos da tela vai para o rascunho (o campo manda quando existe). */
function procLerRascunho(id) {
  const R = procRascunho(id);
  for (const [campoId, k] of PROC_CAMPOS) { const el = procCampoDaTela(campoId); if (el) R[k] = String(el.value || ""); }
  const ch = procCampoDaTela("proc-acao-esperar");
  if (ch) R.esperar = !!ch.checked;
  return R;
}
/* Limpa os campos: o redesenho devolveria ao campo com o foco o texto que ele tinha. */
function procLimpar(...ids) { for (const i of ids) { const el = procCampoDaTela(i); if (el) { el.value = ""; el.checked = false; } } }
/* Muda o processo a partir da versao viva. fn devolve false para desistir. */
function procMudar(id, fn) {
  const atual = PV.processos.get(id);
  if (!atual) { brinde("Este processo não existe mais."); desenhar(); return null; }
  const p = copia(atual);
  if (fn(p) === false) return null;
  Banco.processo(p);
  return p;
}
const procAtual = () => PV.processos.get(T.processoAberto) || null;
const procData = t => `${diaDoRegistro(t, agora())} ${horaCurta(t)}`;
const procDataHora = t => { const d = new Date(t); return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()} ${horaCurta(t)}`; };
function procRotaTexto(p) {
  const r = rotaPorId(p.rota), s = r && subDaRota(r.id, p.sub);
  return r ? r.nome + (s ? " › " + s.nome : "") : "";
}
/* O resumo de um acontecimento: a primeira linha do texto ou, sem texto, quantos anexos (SEM esc: quem mostra escapa). */
function procResumo(e) {
  const t = String(e.texto || "").split("\n").map(s => s.trim()).find(Boolean) || "", n = (e.anexos || []).length;
  return (t.length > 110 ? t.slice(0, 108) + "…" : t) || plural(n, "anexo", "anexos");
}
function procEtqPrazo(p, agoraMs = agora()) {
  if (!procAberto(p) || !p.prazoResposta) return "";
  const q = procPrazo(p, agoraMs), d = esc(dataCurta(p.prazoResposta));
  return q === "vencido" ? `<span class="etq vermelho">resposta venceu ${d}</span>` : `<span class="etq${q === "perto" ? " amb" : ""}">resposta até ${d}</span>`;
}
function procEtqEstado(p) {
  if (p.estado === "resolvido") return `<span class="etq ver">resolvido${p.resolvidoEm ? " " + esc(dataCurta(diaISO(new Date(p.resolvidoEm)))) : ""}</span>`;
  return p.estado === "arquivado" ? '<span class="etq">arquivado</span>' : "";
}

/* ---------- a lista ---------- */
function procCartao(p) {
  const aberto = procAberto(p), ult = procUltimoEvento(p), prox = aberto ? procProximaAcao(p) : null;
  const meta = procEtqEstado(p) + procEtqPrazo(p) + (aberto && !prox ? '<span class="etq amb">sem próxima ação</span>' : "");
  return `<button type="button" class="proc-cartao${aberto ? "" : " fechado"}" data-acao="proc-abrir" data-id="${esc(p.id)}">`
    + `<span class="pc-titulo">${ICO.processo}<span>${esc(p.titulo) || "(sem nome)"}</span></span>`
    + (p.com ? `<span class="pc-com">com ${esc(p.com)}</span>` : "") + (meta ? `<span class="meta">${meta}</span>` : "")
    + (ult ? `<span class="pc-linha"><span class="rotulo">Último acontecimento</span><span>${esc(diaDoRegistro(ult.t, agora()))} · ${esc(procResumo(ult))}</span></span>` : "")
    + (prox ? `<span class="pc-linha"><span class="rotulo">Próxima ação</span><span>${esc(prox.titulo)}</span></span>` : "") + "</button>";
}
/* A sub Processos da aba Planos (telas-planos.js chama). */
function telaProcessos() {
  const g = procPorEstado(), cartoes = l => `<div class="cartoes">${l.map(procCartao).join("")}</div>`;
  const novo = `<div class="pl-novo"><button type="button" class="bt forte" data-acao="proc-novo">${ICO.processo}Novo processo</button>${ajuda("processos")}</div>` + procLinhasSemProcesso();
  if (!PV.processos.size) return novo + vazio("Nenhum processo", "Uma reclamação, uma abertura de conta, uma guia do convênio: o que depende dos outros e você acompanha fica aqui, com os protocolos e as provas.");
  const conta = (nome, n) => `${nome} <span class="conta">${n}</span>`;
  return novo
    + (g.andamento.length || g.esperando.length ? "" : vazio("Nada em andamento", "Os processos abertos aparecem aqui."))
    + (g.andamento.length ? secao("Em andamento", "procestado", cartoes(g.andamento)) : "")
    + (g.esperando.length ? secao("Esperando resposta", "procesperando", cartoes(g.esperando)) : "")
    + (g.resolvido.length ? secaoRecolhivel("proc-resolvidos", conta("Resolvidos", g.resolvido.length), cartoes(g.resolvido), false, "resolver") : "")
    + (g.arquivado.length ? secaoRecolhivel("proc-arquivados", conta("Arquivados", g.arquivado.length), cartoes(g.arquivado), false, "resolver") : "");
}

/* ---------- abrir e fechar ---------- */
/* A tela do processo abre na aba Planos, no lugar da lista (telas-planos.js a desenha quando T.processoAberto existe). */
function abrirProcesso(id) {
  if (!PV.processos.has(id)) { brinde("Este processo não existe mais."); return desenhar(); }
  if (T.processoAberto !== id) procPararGravacao();  // a gravacao e do processo que estava na tela
  fecharTodasAsFolhas();
  T.planoAberto = null;
  T.ordenar = null;
  T.processoAberto = id;
  T.subs.planos = "processos";
  botoesMudaram();  // a tela inteira troca: o segundo toque cairia num botao do processo
  navegar("planos");
  procEnviarGuardadas({ calado: true, porTempo: true });  // as gravacoes que esperam a internet tentam de novo
}
function procFechar() {
  procPararGravacao();
  T.processoAberto = null;
  botoesMudaram();
  desenhar();
  if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);
}

/* ---------- a tela do processo ---------- */
function procBlocoAcoes(p) {
  const R = procRascunho(p.id), abertas = procAcoesAbertas(p), aberto = procAberto(p);
  const lista = abertas.length ? fichas(abertas) : `<p class="sub">Nenhuma ação aberta.${aberto ? " Qual é o próximo passo concreto?" : ""}</p>`;
  if (!aberto) return lista;
  return lista + `<form class="proc-form" data-form="proc-acao" autocomplete="off">
    ${campo("Nova ação", `<input type="text" id="proc-acao-t" name="t" value="${esc(R.acao)}" placeholder="Ligar, mandar e-mail, levar um documento…" enterkeyhint="done">`)}
    <label class="proc-check"><input type="checkbox" id="proc-acao-esperar"${R.esperar ? " checked" : ""}><span>Esperando resposta${p.com ? ` de ${esc(p.com)}` : ""} (vai para Aguardando)</span></label>
    <div><button class="bt" type="submit">Criar ação</button></div></form>`;
}
function procBlocoProtocolos(p) {
  const R = procRascunho(p.id), lista = (p.protocolos || []).filter(Boolean).slice().reverse();  // o mais novo em cima
  const linhas = lista.map(x => `<div class="proc-protocolo"><span class="pp-txt"><span class="mono pp-codigo">${esc(x.codigo)}</span>${x.descricao ? `<span>${esc(x.descricao)}</span>` : ""}${x.em ? `<small>${esc(procData(x.em))}</small>` : ""}</span>
    <span class="lado"><button type="button" class="bt" data-acao="proc-copiar" data-id="${esc(x.id)}" aria-label="Copiar o protocolo ${esc(x.codigo)}">${ICO.copiar}Copiar</button><button type="button" class="bt-icone" data-acao="proc-protocolo-tirar" data-id="${esc(x.id)}" aria-label="Apagar o protocolo ${esc(x.codigo)}">${ICO.lixo}</button></span></div>`).join("");
  return (linhas ? `<div class="proc-protocolos">${linhas}</div>` : '<p class="sub">Nenhum protocolo anotado.</p>')
    + `<form class="proc-form" data-form="proc-protocolo" autocomplete="off"><div class="proc-linha2">
      ${campo("Protocolo", `<input type="text" id="proc-pr-codigo" value="${esc(R.codigo)}" placeholder="Número ou código" autocomplete="off">`)}
      ${campo("Descrição (opcional)", `<input type="text" id="proc-pr-desc" value="${esc(R.descricao)}" placeholder="Ex.: chat do SAC">`)}</div>
      <div><button class="bt" type="submit">Guardar protocolo</button></div></form>`;
}
/* O gravador so aparece quando a pagina pode usar o microfone e guardar o arquivo. */
const procPodeGravar = () => typeof navigator !== "undefined" && !!navigator.mediaDevices && !!Cap.fotos;
const procTempo = (G, ate = agora()) => { const s = Math.max(0, Math.floor((ate - G.inicio) / 1000)); return `${dois(Math.floor(s / 60))}:${dois(s % 60)}`; };
/* "Parar" so na tela do processo em que a gravacao comecou */
function procBotaoGravar(p) {
  const G = procGravacao && procGravacao.rec && procGravacao.processoId === p.id ? procGravacao : null;
  return (G ? `<button type="button" class="bt gravando" data-acao="proc-gravar">${ICO.gravar}Parar <span class="mono" id="proc-grav-tempo">${procTempo(G)}</span></button>`
    : `<button type="button" class="bt" data-acao="proc-gravar">${ICO.gravar}Gravar</button>`) + ajuda("gravar");
}
/* As gravacoes deste processo que ainda nao subiram: cada uma com Tentar enviar de novo (enquanto sobe, o botao espera). */
function procLinhasGuardadas(processoId) {
  const chave = procArmazem ? "procreenviar" : "procreenviarmem";
  return procGuardadasDoDono().filter(g => g.processo === processoId).map(g => `<div class="aviso proc-guardada" role="status"><span class="pg-txt"><b>Gravação não enviada</b><small>${esc(g.nome)} · ${esc(g.duracao)}</small></span>
    <span class="av-botoes"><button type="button" class="bt" data-acao="proc-reenviar" data-g="${esc(g.id)}"${g.enviando ? " disabled" : ""}>${g.enviando ? "Enviando…" : "Tentar enviar de novo"}</button>${ajuda(chave)}</span></div>`).join("");
}
/* As gravacoes cujo processo foi apagado: nada as junta sozinho; Mandar para a Caixa de entrada e a escolha dele. */
function procLinhasSemProcesso() {
  const orfas = procGuardadasDoDono().filter(g => !PV.processos.has(g.processo));
  if (!orfas.length) return "";
  return secao("Gravações sem processo", "procsemprocesso", orfas.map(g => `<div class="aviso proc-guardada" role="status"><span class="pg-txt"><b>${esc(g.nome)}</b><small>${esc(g.duracao)} · o processo foi apagado</small></span>
    <span class="av-botoes"><button type="button" class="bt" data-acao="proc-guardada-entrada" data-g="${esc(g.id)}"${g.enviando ? " disabled" : ""}>${g.enviando ? "Enviando…" : "Mandar para a Caixa de entrada"}</button></span></div>`).join(""));
}
function procBlocoEventos(p) {
  const R = procRascunho(p.id), eventos = (p.eventos || []).filter(Boolean).slice().sort((a, b) => (Number(b.t) || 0) - (Number(a.t) || 0));
  const enviando = R.enviando ? `<p class="sub" role="status">Enviando ${plural(R.enviando, "arquivo", "arquivos")}…</p>` : "";
  const anexar = Cap.fotos ? `<button type="button" class="bt" data-acao="proc-anexar">${ICO.anexo}Anexar</button>${ajuda("anexos")}` : "";
  const gravar = procPodeGravar() ? procBotaoGravar(p) : `<p class="sub proc-sem-gravar">Gravar: use o Compartilhar do celular ${ajuda("gravar")}</p>`;
  const novo = procLinhasGuardadas(p.id) + `<form class="proc-form proc-novo-ev" data-form="proc-evento" autocomplete="off">
    ${campo("Novo acontecimento", `<textarea id="proc-ev-t" name="t" rows="3" placeholder="O que aconteceu? Ligação, resposta, visita…">${esc(R.texto)}</textarea>`)}
    ${blocoAnexos(R.anexos, "proc-tirar")}${enviando}
    <div class="proc-botoes">${anexar}${gravar}<button class="bt forte" type="submit">Anotar</button></div></form>`;
  const linhas = eventos.map(e => `<li><span class="quando">${esc(procData(e.t))}</span>${e.texto ? `<span class="proc-texto">${esc(e.texto).replace(/\n/g, "<br>")}</span>` : ""}${blocoAnexos(e.anexos)}</li>`).join("");
  return novo + (linhas ? `<ol class="diario proc-eventos">${linhas}</ol>` : '<p class="sub">Nada anotado ainda.</p>');
}
function procBotoesDoFim(p) {
  const b = (acao, classe, ico, texto) => `<button type="button" class="bt${classe}" data-acao="${acao}">${ico}${texto}</button>`;
  const arquivar = b("proc-arquivar", "", ICO.arquivo, "Arquivar");
  if (procAberto(p)) return b("proc-resolver", " forte", ICO.check, "Resolver") + arquivar + ajuda("resolver");
  return b("proc-reabrir", "", ICO.voltar, "Reabrir") + (p.estado === "resolvido" ? arquivar : "") + ajuda("resolver");
}
function procTela(p) {
  const rota = procRotaTexto(p), meta = procEtqEstado(p) + (rota ? `<span class="etq">${esc(rota)}</span>` : "") + procEtqPrazo(p);
  return [
    `<header class="pl-cab proc-cab"><div class="pl-cab-linha"><button type="button" class="bt leve" data-acao="proc-fechar">${ICO.voltar}Processos</button>
      <span class="av-botoes"><button type="button" class="bt" data-acao="proc-editar">${ICO.lapis}Editar</button></span></div>
      <div class="pl-titulo"><h2 class="pl-destino">${esc(p.titulo) || "(sem nome)"}</h2>${ajuda("processos")}</div>
      ${p.com ? `<p class="proc-com">com <b>${esc(p.com)}</b></p>` : ""}${meta ? `<span class="meta">${meta}</span>` : ""}
      ${procAberto(p) ? pilulas(PROC_PILULAS, p.estado === "esperando" ? "esperando" : "andamento", "proc-estado", "procestado") : ""}
      ${p.nota ? `<p class="sub proc-nota">${esc(p.nota)}</p>` : ""}</header>`,
    secao("Próxima ação", "proximaacao", procBlocoAcoes(p)),
    secao("Protocolos", "protocolo", procBlocoProtocolos(p)),
    secao("Linha do tempo", "acontecimento", procBlocoEventos(p)),
    `<div class="pl-fim">${procBotoesDoFim(p)}</div>`,
  ].join("\n");
}

/* ---------- a folha do processo novo (e de juntar um item) ---------- */
/* itemId: o item que vira acontecimento (triagem ou ficha); abrir: depois, abre a tela do processo. */
function procAbrirNovo({ itemId = null, abrir = false } = {}) {
  const it = itemId ? PV.itens.get(itemId) : null;
  if (itemId && !it) { brinde("Este item não está mais aqui."); return; }
  const PN = { itemId, abrir: abrir || !itemId, lista: it ? it.lista : "", titulo: it ? String(it.titulo || "").split("\n")[0].trim().slice(0, 120) : "",
    com: it ? String(it.quem || "") : "", prazo: "" };
  botoesMudaram();
  abrirFolha({ PN, guardar() { procLerNovo(PN); }, desenhar: () => procDesenharNovo(PN) });
}
function procTriar(itemId) { procAbrirNovo({ itemId }); }
function procVirar(itemId) { procAbrirNovo({ itemId, abrir: true }); }
function procLerNovo(PN) {
  if (temCampo("#proc-n-titulo")) { PN.titulo = valor("#proc-n-titulo"); PN.com = valor("#proc-n-com"); PN.prazo = valor("#proc-n-prazo"); }
  return PN;
}
function procDesenharNovo(PN) {
  const it = PN.itemId ? PV.itens.get(PN.itemId) : null;
  if (PN.itemId && !it) return cabecalhoFolha("Juntar a um processo", "juntarprocesso") + vazio("Não está mais aqui", "Este item foi apagado em outro aparelho.");
  const abertos = it ? [...procPorEstado().andamento, ...procPorEstado().esperando] : [];
  const n = it ? (it.fotos || []).filter(Boolean).length + (it.anexos || []).filter(a => a && a.caminho).length : 0;
  const escolhas = abertos.map(p => `<button type="button" class="escolha" data-acao="proc-juntar" data-id="${esc(p.id)}">${ICO.processo}<span><b>${esc(p.titulo) || "(sem nome)"}</b>`
    + `<small>${p.com ? "com " + esc(p.com) + " · " : ""}${p.estado === "esperando" ? "esperando resposta" : "em andamento"}</small></span></button>`).join("");
  return cabecalhoFolha(it ? "Juntar a um processo" : "Novo processo", it ? "juntarprocesso" : "processos")
    + (it ? `<p class="sub">“${esc(it.titulo)}” vira um acontecimento${n ? `, com ${plural(n, "anexo", "anexos")}` : ""}.</p>` : "")
    + (escolhas ? `<h3 class="rotulo">Juntar a um aberto</h3><div class="escolhas">${escolhas}</div><h3 class="rotulo">Ou um processo novo</h3>` : "")
    + campo("Nome do processo", `<input type="text" id="proc-n-titulo"${escolhas ? "" : " data-foco"} value="${esc(PN.titulo)}" placeholder="Ex.: reclamação da entrega atrasada">`)
    + campo("Com quem", `<input type="text" id="proc-n-com" value="${esc(PN.com)}" placeholder="Empresa, órgão ou pessoa" autocomplete="off">`, "comquem")
    + campo("Prazo de resposta (opcional)", `<input type="date" id="proc-n-prazo" value="${esc(PN.prazo)}">`, "prazoresposta")
    + rodape(`<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt forte" data-acao="proc-criar">${it ? "Criar e juntar" : "Criar processo"}</button>`);
}
/* O item da folha, se ainda esta onde estava quando ela abriu (uma copia, para mudar e gravar); senao avisa e fecha. */
function procItemDaFolha(PN) {
  const it = PV.itens.get(PN.itemId);
  if (it && it.lista === PN.lista && !(it.lista === "origem" && PV.processos.has(it.processo))) return copia(it);
  fecharFolha();
  brinde("Este item mudou em outro lugar. Nada foi juntado.");
  return null;
}
/* Depois de gravar: fecha a folha, abre o processo (da ficha e do Novo) ou segue na triagem, que celebra a caixa vazia. */
function procDepoisDeJuntar(PN, p) {
  const vazia = PN.lista === "entrada" && !abertos("entrada").length;
  fecharFolha();
  if (PN.abrir) abrirProcesso(p.id);
  if (vazia) celebrar(NIVEIS.entrada, { texto: "Caixa vazia, mente limpa", aviao: true });
  brinde(PN.itemId ? `Juntado ao processo “${p.titulo}”.` : "Processo criado.");
}

/* ---------- editar ---------- */
function procAbrirEdicao(p) {
  const valida = rotaPorId(p.rota) ? p.rota : "";
  const ao = { titulo: p.titulo || "", com: p.com || "", prazo: p.prazoResposta || "", nota: p.nota || "", rota: valida, sub: valida && subDaRota(valida, p.sub) ? p.sub : "" };
  const PX = { id: p.id, ao, campos: Object.assign({}, ao) };
  botoesMudaram();
  abrirFolha({
    PX,
    guardar() { procLerEdicao(PX); },
    desenhar: () => cabecalhoFolha("Editar processo", "processos")
      + campo("Nome do processo", `<input type="text" id="proc-e-titulo" value="${esc(PX.campos.titulo)}">`)
      + campo("Com quem", `<input type="text" id="proc-e-com" value="${esc(PX.campos.com)}" placeholder="Empresa, órgão ou pessoa" autocomplete="off">`, "comquem")
      + campo("Prazo de resposta (opcional)", `<input type="date" id="proc-e-prazo" value="${esc(PX.campos.prazo)}">`, "prazoresposta")
      + campo("Rota", procPilulasDeRota(PX.campos.rota, PX.campos.sub), "rota")
      + campo("Anotações", `<textarea id="proc-e-nota" rows="3" placeholder="Número do pedido, nome do atendente…">${esc(PX.campos.nota)}</textarea>`)
      + rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt forte" data-acao="proc-salvar">Salvar</button>'),
  });
}
function procLerEdicao(PX) {
  if (temCampo("#proc-e-titulo")) Object.assign(PX.campos, { titulo: valor("#proc-e-titulo"), com: valor("#proc-e-com"), prazo: valor("#proc-e-prazo"), nota: valor("#proc-e-nota") });
  return PX;
}
/* A rota e a subcategoria em pilulas, como na ficha da tarefa. */
function procPilulasDeRota(rota, sub) {
  const r = rotaPorId(rota), pil = (rid, sid, nome, on) => `<button type="button" class="pilula" data-acao="proc-ed-rota" data-rota="${esc(rid)}" data-sub="${esc(sid)}" aria-pressed="${on}">${esc(nome)}</button>`;
  const linha = `<div class="trilho" role="group" aria-label="Rota">${pil("", "", "Sem rota", !r)}${rotas().map(x => pil(x.id, "", x.nome, !!r && r.id === x.id)).join("")}</div>`;
  if (!r || !r.subs.length) return linha;
  return linha + `<div class="trilho" role="group" aria-label="Subcategoria">${pil(r.id, "", "Toda a rota", !sub)}${r.subs.map(s => pil(r.id, s.id, s.nome, sub === s.id)).join("")}</div>`;
}

/* ---------- anexar e gravar ---------- */
const procMostrar = id => { if (T.rota === "planos" && T.processoAberto === id) desenhar(); };
/* Sobe um arquivo para o balde das fotos, mostrando "Enviando" na tela do processo. Devolve o caminho, ou null.
   calado: quem chamou da o aviso da falha (a gravacao, que fica guardada para depois). */
async function procEnviar(id, arquivo, nome, { calado = false } = {}) {
  if (!Cap.fotos) { if (!calado) brinde("Entre na sua conta para anexar arquivos."); return null; }
  if (Number(arquivo.size) > LIMITE_DO_ANEXO) { if (!calado) brinde(`“${nome}” passa de 50 MB, o limite de cada arquivo.`); return null; }
  const R = procRascunho(id);
  R.enviando++;
  procMostrar(id);
  let caminho = null;
  try { caminho = (await Cap.fotos.upload(arquivo)).id; } catch (e) { /* avisa abaixo */ }
  R.enviando = Math.max(0, R.enviando - 1);
  procMostrar(id);
  if (!caminho && !calado) brinde(`Não consegui enviar “${nome}”. Confira a internet e tente de novo.`);
  return caminho;
}
/* O arquivo escolhido vai para o rascunho do acontecimento (ele escreve o texto e toca em Anotar). */
async function procSubir(id, arquivo, nome, tipo) {
  const caminho = await procEnviar(id, arquivo, nome);
  if (caminho) { procRascunho(id).anexos.push({ caminho, tipo, nome }); procMostrar(id); }
  return caminho;
}
const procAnexar = (id, arquivo) => (arquivo ? procSubir(id, arquivo, String(arquivo.name || "arquivo"), String(arquivo.type || "application/octet-stream")) : null);
function procTipoDeAudio() {
  if (typeof MediaRecorder === "undefined") return "";
  const aceita = t => { try { return typeof MediaRecorder.isTypeSupported !== "function" || MediaRecorder.isTypeSupported(t); } catch (e) { return false; } };
  return PROC_TIPOS_DE_AUDIO.find(aceita) || "";
}
/* Grava ou, se ja esta gravando, para. A gravacao pertence ao processo em que comecou e so existe enquanto a tela dele
   esta aberta: sair dela (procFechar, outro processo, outra aba, outro plano) para a gravacao (procPararGravacao). */
async function procGravarAudio() {
  if (procGravacao) return procPararGravacao();
  const id = T.processoAberto;
  if (!id || !PV.processos.has(id)) return;
  if (!Cap.fotos) return brinde("Entre na sua conta para gravar.");
  const tipo = procTipoDeAudio(), md = typeof navigator !== "undefined" && navigator.mediaDevices;
  if (!tipo || !md || typeof md.getUserMedia !== "function") return brinde(PROC_SEM_GRAVADOR);
  const G = { processoId: id, tipo, pedacos: [], inicio: agora(), fimEm: 0, stream: null, rec: null, relogio: 0, fim: false, cancelada: false };
  procGravacao = G;  // enquanto o aparelho pergunta pelo microfone, outro toque nao abre outra gravacao
  botoesMudaram();   // e o segundo toque do mesmo dedo nao a cancela
  try { G.stream = await md.getUserMedia({ audio: true }); } catch (e) {
    if (procGravacao === G) procGravacao = null;
    return G.cancelada ? undefined : brinde("Sem acesso ao microfone. Libere o microfone para esta página e tente de novo.");
  }
  if (G.cancelada) return procSoltarMicrofone(G);  // ele saiu da tela enquanto o aparelho perguntava
  try { G.rec = new MediaRecorder(G.stream, { mimeType: tipo }); } catch (e) {
    procSoltarMicrofone(G);
    procGravacao = null;
    return brinde(PROC_SEM_GRAVADOR);
  }
  G.rec.ondataavailable = ev => { if (ev && ev.data && ev.data.size) G.pedacos.push(ev.data); };
  G.rec.onstop = () => { procGravacaoParou(G); };
  G.inicio = agora();
  G.rec.start(1000);
  G.relogio = setTimeout(procMostrarTempo, 1000);
  botoesMudaram();
  procMostrar(id);
}
/* Para a gravacao em andamento (nada, se nao ha). A que ainda espera o microfone e cancelada. Tambem e chamada ao sair
   da tela do processo: nucleo.js (navegar) e telas-planos.js chamam se ela existir. */
function procPararGravacao() {
  const G = procGravacao;
  if (!G) return;
  if (!G.rec) { G.cancelada = true; procGravacao = null; return; }
  try { if (G.rec.state !== "inactive") return G.rec.stop(); } catch (e) { /* para abaixo */ }
  procGravacaoParou(G);
}
function procSoltarMicrofone(G) {
  try { for (const t of (G.stream && typeof G.stream.getTracks === "function" ? G.stream.getTracks() : [])) t.stop(); } catch (e) { /* ja solto */ }
}
/* o relogio do botao Parar, de segundo em segundo, so enquanto grava */
function procMostrarTempo() {
  const G = procGravacao;
  if (!G || !G.rec || G.fim) return;
  const el = document.getElementById("proc-grav-tempo");
  if (el) el.textContent = procTempo(G);
  G.relogio = setTimeout(procMostrarTempo, 1000);
}
/* Parou: solta o microfone, GUARDA o audio neste aparelho, sobe e o grava na hora como um acontecimento do processo (com
   a hora em que a gravacao comecou); so entao a copia do aparelho sai. Sem internet, fica guardada e sobe sozinha depois.
   Se o processo sumiu nesse meio tempo, ela nao entra em nada: fica guardada e aparece em Processos (procLinhasSemProcesso). */
async function procGravacaoParou(G) {
  if (G.fim) return;
  G.fim = true;
  G.fimEm = agora();
  clearTimeout(G.relogio);
  procSoltarMicrofone(G);
  if (procGravacao === G) procGravacao = null;
  botoesMudaram();
  const tipo = G.tipo.split(";")[0], audio = new Blob(G.pedacos, { type: tipo }), nome = "Gravação " + procDataHora(G.inicio);
  procMostrar(G.processoId);
  if (!audio.size) return brinde("A gravação saiu vazia. Tente de novo.");
  const g = { id: novoId(), processo: G.processoId, dono: procDono(), blob: audio, nome, tipo, criadoEm: agora(), inicio: G.inicio, duracao: procTempo(G, G.fimEm), caminho: "" };
  procGuardadas.set(g.id, g);
  const guardou = await procGuardarNoAparelho(g);  // primeiro no aparelho, depois a internet
  if (await procEnviarGuardada(g.id, { primeira: true, calado: true })) return;
  procMostrar(G.processoId);
  const onde = guardou ? "neste aparelho" : "aqui";
  if (!PV.processos.has(G.processoId)) return brinde(`O processo não existe mais. A gravação ficou guardada ${onde}, em Processos.`);
  if (Number(audio.size) > LIMITE_DO_ANEXO) return brinde(`“${nome}” passa de 50 MB, o limite de cada arquivo. A gravação ficou guardada ${onde}.`);
  brinde(guardou ? "A gravação ficou guardada neste aparelho. Envio sozinho quando a internet voltar."
    : "A gravação ficou guardada aqui. Vou tentar de novo quando a internet voltar.");
}

/* ---------- as gravacoes guardadas neste aparelho ---------- */
/* O armazem (IndexedDB): guardar(g), listar(), apagar(id), todos devolvem promessa. Os testes trocam por um de mentira.
   O Chromium e o WebView guardam o Blob do audio como ele e. Sem IndexedDB: null, e fica so a memoria da pagina. */
function procArmazemDoAparelho() {
  try { if (typeof indexedDB === "undefined" || !indexedDB || typeof indexedDB.open !== "function") return null; } catch (e) { return null; }
  let aberto = null;
  const abrir = () => aberto || (aberto = new Promise((ok, erro) => {
    const r = indexedDB.open("plano-de-voo", 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("gravacoes")) r.result.createObjectStore("gravacoes", { keyPath: "id" }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error || new Error("IndexedDB"));
    r.onblocked = () => erro(new Error("IndexedDB bloqueado"));
  }).catch(e => { aberto = null; throw e; }));
  const pedir = (modo, fazer) => abrir().then(db => new Promise((ok, erro) => {
    const tx = db.transaction("gravacoes", modo), pedido = fazer(tx.objectStore("gravacoes"));
    tx.oncomplete = () => ok(pedido.result);
    tx.onerror = tx.onabort = () => erro(tx.error || new Error("IndexedDB"));
  }));
  return {
    guardar: g => pedir("readwrite", loja => loja.put(g)).then(() => true),
    listar: () => pedir("readonly", loja => loja.getAll()).then(l => (Array.isArray(l) ? l : [])),
    apagar: id => pedir("readwrite", loja => loja.delete(id)).then(() => true),
  };
}
let procArmazem = procArmazemDoAparelho();
/* A copia em memoria (id -> gravacao, com enviando e tentouEm) e as subidas em andamento (id -> promessa). */
const procGuardadas = new Map(), procNoAr = new Map();
let procCarregouPara = null, procPediuPersistencia = false;
const procDono = () => (typeof Banco !== "undefined" && Banco && typeof Banco.quem === "function" ? Banco.quem() || "" : "");
/* As gravacoes guardadas do dono que esta na conta (as de outra conta ficam guardadas, sem aparecer e sem subir). */
const procGuardadasDoDono = () => { const dono = procDono(); return dono ? [...procGuardadas.values()].filter(g => g.dono === dono) : []; };
/* So os campos que vao para o aparelho (sem enviando, tentouEm). */
const procParaGuardar = g => ({ id: g.id, processo: g.processo, dono: g.dono, blob: g.blob, nome: g.nome, tipo: g.tipo, criadoEm: g.criadoEm,
  inicio: g.inicio, duracao: g.duracao, caminho: g.caminho || "" });
/* Pede ao navegador para nao apagar os dados do app quando faltar espaco (o Edge do PC apaga os de sites pouco usados). */
function procPedirPersistencia() {
  if (procPediuPersistencia) return;
  procPediuPersistencia = true;
  try { if (typeof navigator !== "undefined" && navigator.storage && navigator.storage.persist) Promise.resolve(navigator.storage.persist()).catch(() => {}); } catch (e) { /* sem pedido */ }
}
/* Guarda (ou regrava) a copia do aparelho. Se o IndexedDB falhar, a pagina segue so com a memoria. */
async function procGuardarNoAparelho(g) {
  if (!procArmazem) return false;
  procPedirPersistencia();
  try { await procArmazem.guardar(procParaGuardar(g)); return true; } catch (e) { procArmazem = null; return false; }
}
async function procApagarDoAparelho(id) {
  procGuardadas.delete(id);
  if (procArmazem) try { await procArmazem.apagar(id); } catch (e) { /* fica no aparelho; o caminho guardado evita juntar duas vezes */ }
}
/* Ao abrir o app (dados prontos, conta aberta): le o que ficou guardado e tenta mandar as deste dono. Uma vez por conta;
   sair da conta zera, entrar de novo le outra vez. */
async function procConferirGuardadas() {
  const dono = procDono();
  if (!dono || !PV.pronto || PV.precisaEntrar) { if (!dono || PV.precisaEntrar) procCarregouPara = null; return; }
  if (procCarregouPara === dono) return;
  procCarregouPara = dono;
  if (procArmazem) {
    procPedirPersistencia();
    let lista = [];
    try { lista = await procArmazem.listar(); } catch (e) { procArmazem = null; }
    for (const g of lista) if (g && g.id && !procGuardadas.has(g.id)) procGuardadas.set(g.id, Object.assign({}, g, { enviando: false, tentouEm: 0 }));
    if (lista.length) desenhar();
  }
  await procEnviarGuardadas({ calado: true });  // uma vez por entrada na conta: tenta ja, sem esperar o minuto
}
/* Sobe (se ainda nao subiu) e junta ao processo uma gravacao guardada; a copia do aparelho so sai depois das duas coisas.
   Uma subida por gravacao: o botao, a internet que volta e o relogio esperam a mesma promessa (nunca juntam duas vezes). */
function procEnviarGuardada(id, opcoes = {}) {
  if (!procNoAr.has(id)) procNoAr.set(id, procEnviarGuardadaAgora(id, opcoes).finally(() => procNoAr.delete(id)));
  return procNoAr.get(id);
}
async function procEnviarGuardadaAgora(id, { calado = false, primeira = false } = {}) {
  const g = procGuardadas.get(id);
  if (!g || !g.dono || g.dono !== procDono() || PV.precisaEntrar) return false;
  if (!PV.processos.has(g.processo)) {  // apagado: nao entra em nenhum processo sozinha
    if (!calado) brinde("O processo desta gravação foi apagado. Ela continua guardada neste aparelho, em Processos.");
    return false;
  }
  g.tentouEm = agora();
  if (!g.caminho) {
    g.enviando = true;
    procMostrar(g.processo);
    const caminho = await procEnviar(g.processo, g.blob, g.nome, { calado: true });
    g.enviando = false;
    if (caminho) { g.caminho = caminho; await procGuardarNoAparelho(g); }  // a copia sabe que ja subiu: nao sobe de novo
  }
  if (!g.caminho) {
    procMostrar(g.processo);
    if (!calado) brinde(Number(g.blob && g.blob.size) > LIMITE_DO_ANEXO ? `“${g.nome}” passa de 50 MB, o limite de cada arquivo.`
      : procArmazem ? "Ainda sem internet. A gravação continua guardada neste aparelho." : "Ainda sem internet. A gravação continua guardada aqui.");
    return false;
  }
  const p = procJuntarGravacao(g);
  if (!p) { procMostrar(g.processo); return false; }  // o processo sumiu enquanto subia: continua guardada
  await procApagarDoAparelho(g.id);
  desenhar();
  brinde(primeira ? `Gravação guardada em “${p.titulo || "Processo"}”.` : `Gravação enviada para “${p.titulo || "Processo"}”.`);
  return true;
}
/* O audio que subiu vira um acontecimento do processo, com a hora em que a gravacao comecou. Se ele ja esta la (o app
   fechou depois de juntar e antes de apagar a copia), nao junta de novo. Devolve o processo, ou null se ele sumiu. */
function procJuntarGravacao(g) {
  const atual = PV.processos.get(g.processo);
  if (!atual) return null;
  if ((atual.eventos || []).some(e => e && (e.anexos || []).some(a => a && a.caminho === g.caminho))) return atual;
  const anexo = { caminho: g.caminho, tipo: g.tipo, nome: g.nome };
  return procMudar(g.processo, x => (procAdicionarEvento(x, { texto: "Gravação de " + g.duracao, anexos: [anexo], t: g.inicio }) ? undefined : false));
}
/* Tenta mandar as gravacoes guardadas deste dono, uma por vez. porTempo (abrir o processo, o relogio, voltar ao app): no
   maximo uma tentativa por gravacao a cada minuto. O botao, a volta da internet e a entrada na conta tentam sempre. */
async function procEnviarGuardadas({ calado = true, porTempo = false } = {}) {
  if (PV.precisaEntrar || !PV.pronto || !Cap.fotos) return;
  for (const g of procGuardadasDoDono()) {
    if (!PV.processos.has(g.processo) || (porTempo && g.tentouEm && agora() - g.tentouEm < 60000)) continue;
    await procEnviarGuardada(g.id, { calado });
  }
}
/* A gravacao sem processo, a pedido dele: sobe (se ainda nao subiu) e vira um item da Caixa de entrada. */
function procMandarParaEntrada(id) {
  if (!procNoAr.has(id)) procNoAr.set(id, procMandarParaEntradaAgora(id).finally(() => procNoAr.delete(id)));
  return procNoAr.get(id);
}
async function procMandarParaEntradaAgora(id) {
  const g = procGuardadas.get(id);
  if (!g || !g.dono || g.dono !== procDono()) return false;
  if (PV.processos.has(g.processo)) return procEnviarGuardadaAgora(id);  // o processo voltou: vai para ele
  if (!g.caminho) {
    g.enviando = true;
    desenhar();
    const caminho = await procEnviar(g.processo, g.blob, g.nome, { calado: true });
    g.enviando = false;
    if (caminho) { g.caminho = caminho; await procGuardarNoAparelho(g); }
  }
  if (!g.caminho) { desenhar(); brinde("Ainda sem internet. A gravação continua guardada neste aparelho."); return false; }
  if (g.dono !== procDono() || PV.precisaEntrar) return false;  // saiu ou trocou de conta durante a subida: fica para a dona
  Banco.item(novoItem({ titulo: g.nome, lista: "entrada", anexos: [{ caminho: g.caminho, tipo: g.tipo, nome: g.nome }] }));
  await procApagarDoAparelho(g.id);
  desenhar();
  brinde("A gravação foi para a Caixa de entrada.");
  return true;
}

/* ---------- os toques ---------- */
/* Resolver e arquivar com o retorno: a tela do processo e a revisao semanal (revisao.js) usam os mesmos. Devolvem true se
   gravaram. Resolver grava primeiro; so depois a celebracao (nivel 4) e um brinde so. Arquivar tem Desfazer. */
function procResolverComRetorno(id) {
  const p = PV.processos.get(id);
  if (!p || !procAberto(p)) return false;
  botoesMudaram();
  if (!procMudar(id, x => (procAberto(x) ? void procResolver(x, agora()) : false))) { desenhar(); return false; }
  desenhar();
  celebrar(NIVEIS.processo, { texto: "RESOLVIDO", carimbo: true });
  const n = procAcoesAbertas(p).length;
  brinde(n ? `Processo resolvido. ${plural(n, "ação ligada continua aberta", "ações ligadas continuam abertas")}.` : "Processo resolvido. Fica guardado em Resolvidos.");
  return true;
}
function procArquivarComRetorno(id) {
  const p = PV.processos.get(id);
  if (!p || p.estado === "arquivado") return false;
  const antes = p.estado;
  botoesMudaram();
  if (!procMudar(id, x => (x.estado === "arquivado" ? false : void procArquivar(x)))) { desenhar(); return false; }
  desenhar();
  brinde("Processo arquivado.", () => procMudar(id, x => (x.estado === "arquivado" ? void (x.estado = antes) : false)));
  return true;
}

const PROC_ACOES = {
  "proc-abrir"(d) { if (d.id && !toqueRepetido()) abrirProcesso(d.id); },
  "proc-fechar"() { procFechar(); },
  "proc-novo"() { if (!toqueRepetido()) procAbrirNovo(); },
  "proc-criar"() {
    const PN = folhaAtual && folhaAtual.PN;
    if (!PN || toqueRepetido()) return;
    procLerNovo(PN);
    const titulo = PN.titulo.trim();
    if (!titulo) return brinde("Dê um nome ao processo.");
    const x = PN.itemId ? procItemDaFolha(PN) : null;
    if (PN.itemId && !x) return;
    const rota = x && rotaPorId(x.rota) ? x.rota : null;
    const p = procNovo({ titulo, com: PN.com.trim(), prazoResposta: PN.prazo || null, rota, sub: rota && subDaRota(rota, x.sub) ? x.sub : null });
    if (x) procDoItem(x, p);
    Banco.processo(p);
    if (x) Banco.item(x);
    procDepoisDeJuntar(PN, p);
  },
  "proc-juntar"(d) {
    const PN = folhaAtual && folhaAtual.PN;
    if (!PN || !PN.itemId || toqueRepetido()) return;
    const destino = PV.processos.get(d.id);
    if (!procAberto(destino)) { brinde("Este processo não está mais aberto."); botoesMudaram(); return redesenharFolha("#nenhum"); }
    const x = procItemDaFolha(PN);
    if (!x) return;
    const p = procMudar(d.id, y => { procDoItem(x, y); });
    if (!p) return;
    Banco.item(x);
    procDepoisDeJuntar(PN, p);
  },
  "proc-editar"() { const p = procAtual(); if (p && !toqueRepetido()) procAbrirEdicao(p); },
  "proc-ed-rota"(d) {
    const PX = folhaAtual && folhaAtual.PX;
    if (!PX) return;
    const c = procLerEdicao(PX).campos;
    c.rota = rotaPorId(d.rota) ? d.rota : "";
    c.sub = c.rota && d.sub && subDaRota(c.rota, d.sub) ? d.sub : "";
    botoesMudaram();
    redesenharFolha("#nenhum");
  },
  /* grava so o que ele mudou na folha, no processo vivo; nome apagado fica o de antes */
  "proc-salvar"() {
    const PX = folhaAtual && folhaAtual.PX;
    if (!PX || toqueRepetido()) return;
    const c = procLerEdicao(PX).campos, ao = PX.ao, mudou = {};
    if (c.titulo.trim() && c.titulo.trim() !== ao.titulo) mudou.titulo = c.titulo.trim();
    if (c.com.trim() !== ao.com) mudou.com = c.com.trim();
    if (c.prazo !== ao.prazo) mudou.prazoResposta = c.prazo || null;
    if (c.nota.trim() !== ao.nota.trim()) mudou.nota = c.nota.trim();
    if (c.rota !== ao.rota || c.sub !== ao.sub) Object.assign(mudou, { rota: c.rota || null, sub: c.sub || null });
    fecharFolha();
    if (Object.keys(mudou).length && procMudar(PX.id, x => { Object.assign(x, mudou); })) desenhar();
  },
  "proc-estado"(d) {
    const p = procAtual();
    if (!p || !procAberto(p) || p.estado === d.v || !PROC_PILULAS.some(([v]) => v === d.v) || toqueRepetido()) return;
    botoesMudaram();
    if (procMudar(p.id, x => (procAberto(x) ? void (x.estado = d.v) : false))) desenhar();
  },
  "proc-copiar"(d) {
    const p = procAtual(), x = p && (p.protocolos || []).find(y => y && y.id === d.id);
    if (x) iaCopiar(x.codigo);
  },
  "proc-protocolo-tirar"(d) {
    const p = procAtual(), k = p ? (p.protocolos || []).findIndex(x => x && x.id === d.id) : -1;
    if (k < 0 || toqueRepetido()) return;
    const pr = p.protocolos[k];
    procLerRascunho(p.id);
    botoesMudaram();
    if (!procMudar(p.id, x => { x.protocolos = (x.protocolos || []).filter(y => y && y.id !== d.id); })) return;
    desenhar();
    brinde("Protocolo apagado.", () => procMudar(p.id, x => {
      const l = (x.protocolos || []).slice();
      if (l.some(y => y && y.id === pr.id)) return false;
      l.splice(Math.min(k, l.length), 0, pr);
      x.protocolos = l;
    }));
  },
  "proc-anexar"() {
    const id = T.processoAberto;
    if (!id) return;
    if (!Cap.fotos) return brinde("Entre na sua conta para anexar arquivos.");
    procLerRascunho(id);
    escolherArquivos(a => procAnexar(id, a));
  },
  "proc-tirar"(d) {
    const id = T.processoAberto;
    if (!id || toqueRepetido()) return;  // o segundo toque tiraria o anexo que andou para o lugar
    const R = procLerRascunho(id), k = Number(d.k);
    if (!(k >= 0 && k < R.anexos.length)) return;
    R.anexos.splice(k, 1);
    botoesMudaram();
    desenhar();
  },
  "proc-reenviar"(d) {
    if (!d.g || toqueRepetido()) return;
    if (T.processoAberto) procLerRascunho(T.processoAberto);
    botoesMudaram();  // o botao vira "Enviando…": o segundo toque nao manda de novo
    procEnviarGuardada(d.g);
  },
  "proc-guardada-entrada"(d) {
    if (!d.g || toqueRepetido()) return;
    botoesMudaram();
    procMandarParaEntrada(d.g);
  },
  "proc-gravar"() {
    if (toqueRepetido()) return;
    if (T.processoAberto) procLerRascunho(T.processoAberto);
    procGravarAudio();
  },
  "proc-resolver"() {
    const p = procAtual();
    if (!p || !procAberto(p) || toqueRepetido()) return;
    procLerRascunho(p.id);
    procResolverComRetorno(p.id);
  },
  "proc-arquivar"() {
    const p = procAtual();
    if (!p || p.estado === "arquivado" || toqueRepetido()) return;
    procLerRascunho(p.id);
    procArquivarComRetorno(p.id);
  },
  "proc-reabrir"() {
    const p = procAtual();
    if (!p || procAberto(p) || toqueRepetido()) return;
    procLerRascunho(p.id);
    botoesMudaram();
    if (!procMudar(p.id, x => (procAberto(x) ? false : void procReabrir(x)))) return desenhar();
    desenhar();
    brinde("Processo reaberto.");
  },
};

/* Os formularios da tela: leem os campos (e o rascunho), gravam no processo vivo e limpam o que foi gravado. Um
   segundo envio acha o campo vazio e nao grava de novo. */
const PROC_FORMS = {
  "proc-evento"() {
    const id = T.processoAberto;
    if (!id) return;
    const R = procLerRascunho(id);
    if (R.enviando) return void brinde("Espere o arquivo terminar de subir.");
    if (!R.texto.trim() && !R.anexos.length) { if (!toqueRepetido()) brinde("Escreva o que aconteceu ou anexe uma prova."); return; }
    if (!procMudar(id, x => (procAdicionarEvento(x, { texto: R.texto, anexos: R.anexos }) ? undefined : false))) return;
    R.texto = "";
    R.anexos = [];
    procLimpar("proc-ev-t");
    botoesMudaram();
  },
  "proc-protocolo"() {
    const id = T.processoAberto;
    if (!id) return;
    const R = procLerRascunho(id);
    if (!R.codigo.trim()) { if (!toqueRepetido()) brinde("Escreva o número do protocolo."); return; }
    if (!procMudar(id, x => (procAdicionarProtocolo(x, { codigo: R.codigo, descricao: R.descricao }) ? undefined : false))) return;
    R.codigo = "";
    R.descricao = "";
    procLimpar("proc-pr-codigo", "proc-pr-desc");
    botoesMudaram();
  },
  /* a acao nova vai para Proximas ou Aguardando; o processo so e gravado se passou a esperar */
  "proc-acao"() {
    const id = T.processoAberto;
    if (!id) return;
    const R = procLerRascunho(id), titulo = R.acao.trim(), atual = PV.processos.get(id);
    if (!titulo) { if (!toqueRepetido()) brinde("Escreva a ação."); return; }
    if (!atual) return void brinde("Este processo não existe mais.");
    const p = copia(atual), it = procNovaAcao(p, { titulo, esperar: R.esperar });
    Banco.item(it);
    if (p.estado !== atual.estado) Banco.processo(p);
    R.acao = "";
    R.esperar = false;
    procLimpar("proc-acao-t", "proc-acao-esperar");
    botoesMudaram();
    brinde(it.lista === "aguardando" ? `Ação em Aguardando${p.com ? ", de " + p.com : ""}.` : "Ação em Próximas ações.");
  },
};

registrarAcoes(PROC_ACOES);
registrarForms(PROC_FORMS);

/* O que ele digita na tela vai para o rascunho do processo aberto: os dados que chegam refazem a tela sem perder nada. */
function procDigitou(ev) {
  const el = ev && ev.target, id = T.processoAberto;
  if (!el || !id || !el.id) return;
  if (el.id === "proc-acao-esperar") procRascunho(id).esperar = !!el.checked;
  else if (PROC_CAMPOS.has(el.id)) procRascunho(id)[PROC_CAMPOS.get(el.id)] = String(el.value || "");
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("input", procDigitou);
  document.addEventListener("change", procDigitou);
}
/* As gravacoes guardadas tentam de novo: na volta da internet (sempre) e ao voltar ao app (no maximo uma vez por minuto).
   A partida e o relogio de um minuto do acoes.js chamam procConferirGuardadas e procEnviarGuardadas. */
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("online", () => { procEnviarGuardadas({ calado: true }); });
if (typeof document !== "undefined" && document.addEventListener)
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") procEnviarGuardadas({ calado: true, porTempo: true }); });
