"use strict";
/* listas-acoes.js: o que muda as listas e os itens delas, sem tela. A tela das listas e o servidor MCP chamam estas
   funcoes; as regras (o que e cada item, a arvore, a ordem) moram em listas.js.

   Cada acao confere tudo antes de gravar: com um problema, lanca um Error com a mensagem para a pessoa e nada muda.
   Deu certo, devolve o `rastro`, que desfazerLista(rastro) usa para voltar tudo como era. O rastro guarda a copia de
   cada linha antes e depois da acao (e os valores da configuracao); se alguma delas mudou desde entao (outro aparelho,
   outra acao), o Desfazer nao faz nada, para nunca apagar o que veio depois.

   Nas acoes de varias linhas os itens sao gravados antes da chave da lista (lista.<id>): outro aparelho nunca ve a
   lista apagada com os itens ainda nela. Nada se apaga de vez: "apagar" e mandar para o lixo. */

const LA_NAO_TICA = { plano: "Ele fica ticado quando o plano pousar.", processo: "Ele fica ticado quando o processo se resolver.",
  anotacao: "Uma anotação não se tica." };
const LA_VIROU = { tarefa: "tarefa", plano: "plano", processo: "processo", anotacao: "anotação" };
/* o que um item de lista (lista "colecao") nunca tem: sao as marcas de tarefa */
const LA_SO_DE_TAREFA = ["hoje", "dia", "quando", "prazo", "sapo", "bloco", "plano", "serie"];

function laErro(msg) { throw new Error(msg); }
function laSoCampos(c, permitidos) {
  if (c == null) return {};
  if (typeof c !== "object" || Array.isArray(c)) laErro("Os campos vêm num objeto.");
  for (const k of Object.keys(c)) if (!permitidos.includes(k)) laErro(`Campo desconhecido: ${k}.`);
  return c;
}
function laListaViva(id) {
  const l = listaPorId(id);
  if (!l) laErro("Essa lista não existe mais.");
  return l;
}
function laItemDaLista(id) {
  const it = acharItem(id);
  if (!it) laErro("Esse item não existe mais.");
  const listaId = listaDoItem(it);
  if (!listaId) laErro("Esse item não está em nenhuma lista.");
  return { it, listaId };
}
/* a maior posicao entre os irmaos (0 se nao ha nenhum): o proximo entra em +1 */
const laFimDe = irmaos => (irmaos.length ? Math.max(...irmaos.map(chaveDaLista)) : 0);

/* ---- o nome e as colunas ---- */
const laNomeLimpo = v => String(v == null ? "" : v).replace(/\s+/g, " ").trim();
/* dois nomes sao o mesmo sem contar acento, maiuscula e espaco */
const laChaveDoNome = v => laNomeLimpo(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function laNomeDaLista(nome, id) {
  const n = laNomeLimpo(nome);
  if (!n) laErro("Dê um nome para a lista.");
  if (n.length > LISTA_NOME_MAX) laErro(`O nome da lista cabe em até ${LISTA_NOME_MAX} letras.`);
  const k = laChaveDoNome(n), outra = listasCompletas().find(l => l.id !== id && laChaveDoNome(l.nome) === k);
  if (outra) laErro(`Já existe a lista “${outra.nome}”.`);
  return n;
}
/* As colunas pedidas: de 2 a 6, cada uma com nome. A que ja tem id o guarda (os itens dela continuam nela); a nova
   ganha um id. Coluna tirada nao mexe nos itens: eles aparecem na primeira (colunaMostrada). */
function laColunas(cols) {
  const [min, max] = LISTA_COLUNAS;
  if (!Array.isArray(cols) || cols.length < min || cols.length > max) laErro(`Uma lista tem de ${min} a ${max} colunas; a última é a dos feitos.`);
  const vistos = new Set();
  return cols.map(c => {
    const nome = laNomeLimpo(c && c.nome);
    if (!nome) laErro("Toda coluna precisa de um nome.");
    if (nome.length > LISTA_NOME_MAX) laErro(`O nome da coluna cabe em até ${LISTA_NOME_MAX} letras.`);
    let id = c && typeof c.id === "string" ? c.id.trim() : "";
    if (!id || vistos.has(id)) id = novoId();
    vistos.add(id);
    return { id, nome };
  });
}
function laConferirJeito(c) {
  if ("ver" in c && !LISTA_FORMATOS.includes(c.ver)) laErro("Esse formato não existe: escolha lista, tick, quadro ou árvore.");
  if ("relembrar" in c && typeof c.relembrar !== "boolean") laErro("O relembrar é sim ou não.");
  if ("ordem" in c && !Number.isFinite(c.ordem)) laErro("A ordem da lista é um número.");
}

/* ---- o item como so item, como tarefa, fora da lista ---- */
/* So item da lista: o de "Um dia" aberto e a linha de sempre (lista "umdia"); o resto e lista "colecao". */
function laComoSoItem(x, listaId) {
  if (listaId === LISTA_UMDIA && !x.feitoEm) { x.lista = LISTA_UMDIA; delete x.colecao; }
  else { x.lista = "colecao"; x.colecao = listaId; }
  return x;
}
/* Leva para outra lista: o so item muda de linha; a tarefa, o plano, o processo e a anotacao so trocam a `colecao`. O
   item de Um dia ja guardado em Concluidos (lista "feito") tambem: continua concluido, ticado na outra lista. */
function laLevarPara(x, listaId) {
  if (situacaoNaLista(x) === "item" && x.lista !== "feito") return laComoSoItem(x, listaId);
  x.colecao = listaId;
  return x;
}
/* "" ou a recusa, se alguma das linhas, como vao ficar (o item primeiro, depois os de dentro), e lista "colecao" com
   data, estrela, sapo, bloco, prazo, plano ou repeticao: o Android e a web nao leem a lista "colecao", e o alarme
   calaria. Um dia aceita, como sempre (a linha continua "umdia"). L: a lista para onde vao. A mesma conta vale na
   Entrada, no mudar de lista, no apagar a lista e no MCP. */
function laDataQueImpede(linhas, L) {
  const x = linhas.find(i => i.lista === "colecao" && LA_SO_DE_TAREFA.some(k => !!i[k]));
  if (!x) return "";
  return `Um item de lista não tem data. Tire a data ${x === linhas[0] ? "" : `de “${x.titulo}” `}na ficha antes de guardar em ${L.nome}.`;
}
/* Tira o que faz dele tarefa: datas, estrela, sapo, bloco, plano, repeticao, IA, processo. Muda so a copia. */
function laLimparParaSoItem(x) {
  Object.assign(x, { hoje: null, dia: null, quando: null, prazo: null, sapo: false, bloco: null, plano: null, escala: null, avisarAntes: null });
  if (iaDe(x)) iaTirar(x); else if (x.ia) x.ia = null;
  delete x.alarme; delete x.serie; delete x.antes; delete x.depois; delete x.processo;
  return x;
}
function laSoltarDaLista(x) {
  delete x.colecao; delete x.coluna; delete x.dentroDe; delete x.ordemLista;
  return x;
}

/* ---- o rastro e o Desfazer ---- */
/* Roda `fazer(tocar)` anotando cada linha e cada chave da configuracao que ele grava: a copia de antes (a de agora, na
   primeira vez) e a de depois. `tocar(id)` anota antes uma linha que vai ser mudada no lugar (o item vivo), porque ai o
   Banco ja recebe o item mudado. Uma linha viva gravada sem tocar, ou um plano ou processo gravado, deixa o rastro
   incompleto: o Desfazer recusa. */
function laComRastro(fazer) {
  const B = Banco, linhas = new Map(), chaves = new Map(), velhos = {}, proprios = {};
  let incompleto = false;
  const tocar = id => {
    if (!linhas.has(id)) { const v = acharItem(id); linhas.set(id, { antes: v ? copia(v) : null, ultimo: null }); }
  };
  const trocar = (nome, f) => { proprios[nome] = Object.prototype.hasOwnProperty.call(B, nome); velhos[nome] = B[nome]; B[nome] = f; };
  trocar("item", function (it) {
    if (it && it.id && !linhas.has(it.id)) {
      const v = acharItem(it.id);
      if (v && v === it) incompleto = true;  // ja chegou mudado: nao ha copia de antes
      linhas.set(it.id, { antes: v && v !== it ? copia(v) : null, ultimo: null });
    }
    const r = velhos.item.apply(B, arguments);
    if (it && it.id) linhas.get(it.id).ultimo = it;
    return r;
  });
  trocar("cfg", function (parcial) {
    const cfg = PV.cfg || {};
    for (const k of Object.keys(parcial || {})) if (!chaves.has(k)) chaves.set(k, k in cfg && cfg[k] != null ? copia(cfg[k]) : null);
    return velhos.cfg.apply(B, arguments);
  });
  for (const nome of ["apagarItem", "plano", "apagarPlano", "processo", "apagarProcesso"])
    if (typeof B[nome] === "function") trocar(nome, function () { incompleto = true; return velhos[nome].apply(B, arguments); });
  let valor;
  try { valor = fazer(tocar); } finally {
    for (const nome of Object.keys(velhos)) { if (proprios[nome]) B[nome] = velhos[nome]; else delete B[nome]; }
  }
  const rastro = { itens: [], cfg: [], incompleto };
  for (const [id, l] of linhas) if (l.ultimo) rastro.itens.push({ id, antes: l.antes, depois: copia(l.ultimo) });
  for (const [chave, antes] of chaves) { const v = (PV.cfg || {})[chave]; rastro.cfg.push({ chave, antes, depois: v == null ? null : copia(v) }); }
  return { valor, rastro };
}
/* A mesma linha, sem contar a ordem dos campos nem campo vazio (null e ausente sao o mesmo) */
function laAssinatura(v) {
  if (Array.isArray(v)) return "[" + v.map(laAssinatura).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).filter(k => v[k] != null).sort().map(k => JSON.stringify(k) + ":" + laAssinatura(v[k])).join(",") + "}";
  return JSON.stringify(v == null ? null : v);
}
function laLinhaMudou(l) {
  const v = PV.itens.get(l.id) || (PV.arquivo || []).find(i => i && i.id === l.id) || null;
  if (!v) return ficaNaMemoria(l.depois);  // fora da memoria: so mudou se devia estar nela
  return laAssinatura(v) !== laAssinatura(l.depois);
}
/* Volta tudo o que a acao gravou. false, sem gravar nada, se o rastro nao serve ou se alguma linha mudou desde entao. */
function desfazerLista(rastro) {
  if (!rastro || rastro.incompleto) return false;
  const itens = Array.isArray(rastro.itens) ? rastro.itens : [], cfg = Array.isArray(rastro.cfg) ? rastro.cfg : [];
  if (itens.some(laLinhaMudou)) return false;
  if (cfg.some(c => laAssinatura((PV.cfg || {})[c.chave]) !== laAssinatura(c.depois))) return false;
  /* a lista volta antes dos itens dela; a lista criada sai depois dos itens */
  const volta = {}, sai = {};
  for (const c of cfg) { if (c.antes != null) volta[c.chave] = copia(c.antes); else sai[c.chave] = null; }
  if (Object.keys(volta).length) Banco.cfg(volta);
  for (const l of itens) {
    if (!l.antes) { Banco.apagarItem(l.id); continue; }  // nasceu nesta acao (como o Desfazer da captura)
    const x = copia(l.antes);
    x.mudado = Math.max(Number(l.antes.mudado) || 0, Number(l.depois && l.depois.mudado) || 0);
    Banco.item(x);
    if (ATIVAS.includes(x.lista)) PV.arquivo = (PV.arquivo || []).filter(i => !i || i.id !== x.id);  // como o editarTarefa
  }
  if (Object.keys(sai).length) Banco.cfg(sai);
  return true;
}

/* ---- as listas ---- */
function criarLista(campos = {}) {
  const c = laSoCampos(campos, ["nome", "ver", "relembrar", "colunas"]);
  const nome = laNomeDaLista(c.nome, null);
  laConferirJeito(c);
  const colunas = "colunas" in c ? laColunas(c.colunas) : listaColunasPadrao();
  const id = novoId(), ordem = Math.max(0, ...listasCompletas().map(l => l.ordem)) + 1;
  const lista = { nome, ordem, ver: "ver" in c ? c.ver : "tick", relembrar: "relembrar" in c ? c.relembrar : false, colunas, criada: agora() };
  const { rastro } = laComRastro(() => Banco.cfg({ ["lista." + id]: lista }));
  return { lista: listaPorId(id), rastro };
}
function editarLista(id, campos = {}) {
  const c = laSoCampos(campos, ["nome", "ver", "relembrar", "colunas", "ordem"]), atual = laListaViva(id);
  if (ehListaDeOutro(id)) {  // a lista e de outra pessoa: so o que e meu muda (relembrar e ordem), em cfg["listaDeOutro.<id>"]
    if ("nome" in c || "ver" in c || "colunas" in c) laErro(CP_SO_DONO);
    laConferirJeito(c);
    const meu = { relembrar: "relembrar" in c ? c.relembrar : atual.relembrar, ordem: "ordem" in c ? c.ordem : atual.ordem };
    const { rastro } = laComRastro(() => Banco.cfg({ ["listaDeOutro." + id]: meu }));
    return { lista: listaPorId(id), rastro };
  }
  const nova = { nome: atual.nome, ordem: atual.ordem, ver: atual.ver, relembrar: atual.relembrar, colunas: atual.colunas, criada: atual.criada };
  if ("nome" in c) {
    if (id !== LISTA_UMDIA) nova.nome = laNomeDaLista(c.nome, id);
    else if (laChaveDoNome(c.nome) !== laChaveDoNome(atual.nome)) laErro("A lista Um dia não muda de nome.");
  }
  laConferirJeito(c);
  for (const k of ["ver", "relembrar", "ordem"]) if (k in c) nova[k] = c[k];
  if ("colunas" in c) nova.colunas = laColunas(c.colunas);
  if (id === LISTA_UMDIA) delete nova.nome;  // o nome dela e sempre "Um dia"
  const { rastro } = laComRastro(() => Banco.cfg({ ["lista." + id]: nova }));
  return { lista: listaPorId(id), rastro };
}
/* para: "lixo" (o so item vai para o lixo; tarefa, plano, processo e anotacao so saem da lista) ou o id de outra lista
   (tudo vai para ela, na mesma arvore, depois dos itens dela). Devolve os itens gravados. */
function apagarLista(id, { para } = {}) {
  if (id === LISTA_UMDIA) laErro("A lista Um dia não se apaga.");
  laListaViva(id);
  if (ehListaDeOutro(id)) laErro(CP_SO_DONO);
  if (para !== "lixo" && ehListaDeOutro(para)) laErro(CP_SO_NOVOS);
  if (para !== "lixo" && (para === id || !listaPorId(para))) laErro("Diga para onde vão os itens: o lixo ou outra lista.");
  const membros = itensDaLista(id), arv = listaArvore(id);
  /* as linhas como vao ficar, conferidas antes de gravar qualquer uma */
  let k = 0;
  const fim = para === "lixo" ? 0 : laFimDe(arvoreDaLista(para).map(n => n.it));
  const linhas = membros.map(i => {
    const x = copia(i);
    if (para === "lixo") {
      if (situacaoNaLista(i) === "item") Object.assign(x, { lista: "lixo", eraItem: true });
      else laSoltarDaLista(x);
    } else {
      laLevarPara(x, para);
      delete x.coluna;
      if (!arv.pai.has(i.id)) { delete x.dentroDe; x.ordemLista = fim + (++k); }
    }
    return x;
  });
  const recusa = para === "lixo" ? "" : laDataQueImpede(linhas, listaPorId(para));
  if (recusa) laErro(recusa);
  const { valor, rastro } = laComRastro(() => {
    const gravados = [];
    for (const x of linhas) {
      Banco.item(x);
      gravados.push(acharItem(x.id) || x);
    }
    Banco.cfg({ ["lista." + id]: null });
    return gravados;
  });
  return { itens: valor, rastro };
}

/* ---- os itens ---- */
/* Guarda itens novos no fim da lista (ou no fim dos de dentro de `dentroDe`), na ordem em que vieram. Cada novo:
   { titulo, nota?, dentroDe?, fotos?, anexos? } (as fotos e os anexos ja enviados, como os da captura). */
function guardarNaLista(listaId, novos) {
  laListaViva(listaId);
  if (!Array.isArray(novos) || !novos.length) laErro("Diga o que guardar.");
  const arv = listaArvore(listaId);
  const prontos = novos.map(n => {
    const titulo = fxTitulo({ titulo: n && n.titulo }), dentroDe = (n && n.dentroDe) || null;
    if (!titulo) laErro("Todo item precisa de um título.");
    if (dentroDe) {
      const no = arv.nos.get(dentroDe);
      if (!no) laErro("Só dá para guardar dentro de um item da mesma lista.");
      if (no.nivel + 1 >= LISTA_NIVEIS_MAX) laErro(`Cabem no máximo ${LISTA_NIVEIS_MAX} níveis de item dentro de item.`);
    }
    const fotos = Array.isArray(n && n.fotos) ? n.fotos.filter(f => typeof f === "string" && f) : [];
    const anexos = Array.isArray(n && n.anexos) ? copia(n.anexos.filter(a => a && typeof a.caminho === "string" && a.caminho)) : [];
    return { titulo, nota: String((n && n.nota) == null ? "" : n.nota).trim(), dentroDe, fotos, anexos };
  });
  const fins = new Map();
  const fimDe = pai => {
    if (!fins.has(pai)) fins.set(pai, laFimDe((pai ? arv.nos.get(pai).filhos : arv.raizes).map(no => no.it)));
    return fins.get(pai);
  };
  const { valor, rastro } = laComRastro(() => prontos.map(p => {
    const ordemLista = fimDe(p.dentroDe) + 1;
    fins.set(p.dentroDe, ordemLista);
    const it = laComoSoItem(novoItem({ titulo: p.titulo, nota: p.nota, ordemLista, fotos: p.fotos }), listaId);
    if (p.anexos.length) it.anexos = p.anexos;
    if (p.dentroDe) it.dentroDe = p.dentroDe;
    Banco.item(it);
    return acharItem(it.id) || it;
  }));
  return { itens: valor, rastro };
}
/* Um item da Caixa de entrada vai para a lista, no fim dela, como so item: a triagem (Numa lista) e o nome da lista na
   frente (levarPeloNome). titulo: o texto que fica (sem ele, o de agora); porNome: a marca da regra do nome. Fotos,
   anexos e detalhes vao junto. A lista de itens (sem data) recusa o que tem data; Um dia aceita, como sempre. */
function levarDaEntrada(id, listaId, { titulo, porNome } = {}) {
  const it = acharItem(id), L = laListaViva(listaId);
  if (ehListaDeOutro(listaId)) laErro(CP_SO_NOVOS);
  if (!it) laErro("Esse item não existe mais.");
  if (it.lista !== "entrada" || it.feitoEm) laErro("Este item já foi decidido em outro aparelho.");
  const x = laComoSoItem(laSoltarDaLista(copia(it)), listaId), recusa = laDataQueImpede([x], L);
  if (recusa) laErro(recusa);
  const t = titulo == null ? it.titulo : fxTitulo({ titulo });
  if (!t) laErro("Todo item precisa de um título.");
  const fim = laFimDe(arvoreDaLista(listaId).map(n => n.it));
  const { rastro } = laComRastro(() => {
    Object.assign(x, { titulo: t, ordemLista: fim + 1 }, porNome ? { porNome } : {});
    Banco.item(x);
  });
  return { item: acharItem(id) || it, rastro };
}

/* Ticar ou desticar no lugar, ja conferido. Vale a lista a que o item pertence (listaId), nao a linha: o so item ganha
   so o feitoEm (a linha antiga "umdia" de outra lista tambem, e passa a ser a linha "colecao" dela); o de Um dia e a
   tarefa concluem pela funcao de sempre (os passos abertos fecham junto); a tarefa ja guardada em Concluidos volta pelo
   Restaurar. */
function laTicar(it, ticado, ms, tocar, listaId) {
  if (!!it.feitoEm === ticado) return;
  tocar(it.id);
  if (it.lista === "colecao" || (it.lista === LISTA_UMDIA && listaId !== LISTA_UMDIA)) {
    const x = copia(it);
    x.feitoEm = ticado ? ms : null;
    if (x.lista !== "colecao" || (!ticado && x.colecao === LISTA_UMDIA)) laComoSoItem(x, listaId);
    Banco.item(x);
    return;
  }
  if (!ticado && it.lista === "feito") { tirarDoLixoComPassos(it.id); return; }
  if (ticado) lembrarDaLista(it);
  concluirTarefa(it.id, ticado, ms);
}
function ticarItemDaLista(id, ticado, ms = agora()) {
  const { it, listaId } = laItemDaLista(id), sit = situacaoNaLista(it);
  if (LA_NAO_TICA[sit]) laErro(LA_NAO_TICA[sit]);
  const { rastro } = laComRastro(tocar => laTicar(it, !!ticado, ms, tocar, listaId));
  return { item: acharItem(id) || it, rastro };
}

/* A posicao entre os irmaos (`irmaos` sem o item) para ficar antes de `antesDe`, ou no fim. */
function laOrdemNoGrupo(irmaos, id, antesDe) {
  const fora = irmaos.filter(i => i.id !== id);
  if (!antesDe) return laFimDe(fora) + 1;
  return ordemListaAoSoltar(fora.concat([{ id, criado: 0 }]), id, antesDe);
}
/* coluna: a ultima tica, sair dela destica (a coluna guardada continua a de antes, para o item voltar a ela).
   dentroDe: o item de cima (null = a raiz). antesDe: o irmao que fica logo depois dele (null = o fim). */
function moverNaLista(id, campos = {}, ms = agora()) {
  const c = laSoCampos(campos, ["coluna", "dentroDe", "antesDe"]);
  const { it, listaId } = laItemDaLista(id), lista = listaPorId(listaId), sit = situacaoNaLista(it);
  let ticar = null, coluna = null;
  if ("coluna" in c) {
    const k = lista.colunas.findIndex(col => col.id === c.coluna);
    if (k < 0) laErro("Essa coluna não existe mais.");
    if (k === lista.colunas.length - 1) {
      if (LA_NAO_TICA[sit]) laErro(LA_NAO_TICA[sit]);
      ticar = true;
    } else {
      coluna = c.coluna;
      if (ticadoNaLista(it)) {
        if (LA_NAO_TICA[sit]) laErro(LA_NAO_TICA[sit]);
        ticar = false;
      }
    }
  }
  const arv = listaArvore(listaId), paiAgora = arv.pai.get(id) || null;
  const paiNovo = "dentroDe" in c ? c.dentroDe || null : paiAgora;
  if (paiNovo !== paiAgora) { const e = podeFicarDentro(id, paiNovo); if (e) laErro(e); }
  const irmaos = (paiNovo ? arv.nos.get(paiNovo).filhos : arv.raizes).map(n => n.it);
  const antesDe = c.antesDe || null;
  if (antesDe && antesDe !== id && !irmaos.some(i => i.id === antesDe)) laErro("Só dá para pôr antes de um item do mesmo nível.");
  let ordem = null;
  if (paiNovo !== paiAgora) ordem = laOrdemNoGrupo(irmaos, id, antesDe === id ? null : antesDe);
  else if ("antesDe" in c && antesDe !== id) ordem = ordemListaAoSoltar(irmaos, id, antesDe);
  const { rastro } = laComRastro(tocar => {
    const x = copia(it);
    let mudou = false;
    if (coluna && x.coluna !== coluna) { x.coluna = coluna; mudou = true; }
    if (paiNovo !== paiAgora) { if (paiNovo) x.dentroDe = paiNovo; else delete x.dentroDe; mudou = true; }
    if (ordem != null) { x.ordemLista = ordem; mudou = true; }
    if (mudou) Banco.item(x);
    if (ticar !== null) laTicar(acharItem(id) || x, ticar, ms, tocar, listaId);
  });
  return { item: acharItem(id) || it, rastro };
}

/* Para outra lista, com os de dentro. O de cima perde a coluna e o item de cima dele, e vai para o fim da raiz; os de
   dentro perdem a coluna e continuam dentro dele. laComoFicamEm confere tudo e devolve as linhas como vao ficar, sem
   gravar (o MCP a usa para recusar antes); a primeira e a do item. */
function laComoFicamEm(id, listaId) {
  const { it, listaId: de } = laItemDaLista(id), L = laListaViva(listaId);
  if (PV.donoDe.has(id)) laErro(CP_ITEM_ALHEIO);
  if (ehListaDeOutro(listaId)) laErro(CP_SO_NOVOS);
  if (listaId === de) laErro("Ele já está nessa lista.");
  const x = laLevarPara(copia(it), listaId);
  delete x.coluna; delete x.dentroDe;
  x.ordemLista = laFimDe(arvoreDaLista(listaId).map(n => n.it)) + 1;
  const linhas = [x, ...dentroNaLista(id).map(i => { const y = laLevarPara(copia(i), listaId); delete y.coluna; return y; })];
  const recusa = laDataQueImpede(linhas, L);
  if (recusa) laErro(recusa);
  return { it, linhas };
}
function mudarDeLista(id, listaId) {
  const { it, linhas } = laComoFicamEm(id, listaId);
  const { valor, rastro } = laComRastro(() => linhas.map(x => { Banco.item(x); return acharItem(x.id) || x; }).slice(1));
  return { item: acharItem(id) || it, levados: valor, rastro };
}

/* escolha: { modo: "sem" | "hoje" | "data", dia, hora, alarme, prazo }, as mesmas regras e mensagens da folha dos passos
   (datasDaEscolha). A tarefa continua na lista, na mesma coluna e dentro do mesmo item, com a marca "tarefa". */
function itemViraTarefa(id, escolha = {}, ms = agora()) {
  const { it } = laItemDaLista(id), sit = situacaoNaLista(it), e = escolha || {};
  if (sit !== "item") laErro(`Ele já virou ${LA_VIROU[sit]}.`);
  if (!["sem", "hoje", "data"].includes(e.modo)) laErro("Escolha sem data, hoje ou um dia.");
  if (e.modo === "data" && e.dia && !opDataReal(e.dia)) laErro("Escolha o dia.");
  if (e.modo === "data" && e.hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.hora)) laErro("Escolha a hora, como 15:00.");
  const { erro, datas } = datasDaEscolha(e, ms);
  if (erro) laErro(erro);
  const prazo = e.prazo == null || e.prazo === "" ? null : String(e.prazo);
  if (prazo && !(opDataReal(prazo) || opDataHora(prazo))) laErro("O prazo é uma data (AAAA-MM-DD), com hora se quiser (AAAA-MM-DDTHH:MM).");
  if (PV.donoDe.has(id)) {  // item de outra pessoa: o item fica como esta e nasce uma tarefa minha, fora da lista
    const { valor, rastro } = laComRastro(() => {
      const t = novoItem({ id: novoId(), titulo: it.titulo, nota: it.nota || "", lista: "proximas", criado: ms, prazo });
      Object.assign(t, datas);
      if (datas.quando) t.alarme = e.alarme || "lembrete";
      Banco.item(t);
      return t.id;
    });
    return { item: acharItem(valor), rastro };
  }
  const { rastro } = laComRastro(() => {
    const x = copia(it);
    lembrarDaLista(x);
    Object.assign(x, datas, { lista: "proximas", feitoEm: null, prazo });
    if (datas.quando) x.alarme = e.alarme || "lembrete"; else delete x.alarme;
    delete x.depois; delete x.eraItem;  // o de Um dia ja guardado em Concluidos (eraItem) volta aberto, como tarefa
    Banco.item(x);
    PV.arquivo = (PV.arquivo || []).filter(i => !i || i.id !== id);  // e a copia de Concluidos sai (como o editarTarefa)
  });
  return { item: acharItem(id) || it, rastro };
}

/* O que o aviso de "voltar a ser só item" conta antes: os passos abertos (viram itens dentro dele), se a repeticao
   acaba, o plano e o processo que perdem a ligacao (eles continuam). */
function oQueVoltaDesfaz(id) {
  const { it } = laItemDaLista(id);
  const plano = listaPlanoDoItem(it) || (it.plano ? PV.planos.get(it.plano) || null : null);
  const proc = it.processo ? PV.processos.get(it.processo) || null : null;
  return { passos: passosAbertosDe(id).length, repete: listaSeRepete(it),
    plano: plano ? { id: plano.id, destino: plano.destino } : null, processo: proc ? { id: proc.id, titulo: proc.titulo } : null };
}
/* Tarefa, plano, processo ou anotacao volta a ser so item da lista dele: sem datas, estrela, sapo, bloco, plano, IA e
   prazo; a repeticao acaba; os passos abertos viram itens dentro dele, depois dos que ja estao la (sem lugar para mais
   um nivel, ficam logo depois dele, no mesmo nivel); os concluidos perdem a mae e ficam como tarefas concluidas. O
   plano e o processo continuam; so a ligacao com o item se corta. */
function voltarASoItem(id) {
  const { it, listaId } = laItemDaLista(id);
  if (situacaoNaLista(it) === "item") laErro("Ele já é só um item da lista.");
  const arv = listaArvore(listaId), no = arv.nos.get(id), abertos = passosAbertosDe(id), paiDele = arv.pai.get(id) || null;
  const cabe = !no || no.nivel + 1 < LISTA_NIVEIS_MAX;
  let posicao;
  if (cabe) {
    const fim = laFimDe(no ? no.filhos.map(n => n.it) : []);
    posicao = k => fim + k + 1;
  } else {  // entre ele e o irmao seguinte
    const irmaos = (paiDele ? arv.nos.get(paiDele).filhos : arv.raizes).map(n => n.it), j = irmaos.findIndex(i => i.id === id);
    const de = chaveDaLista(it), ate = j >= 0 && irmaos[j + 1] ? chaveDaLista(irmaos[j + 1]) : de + abertos.length + 1;
    posicao = k => de + (ate - de) * (k + 1) / (abertos.length + 1);
  }
  const { rastro } = laComRastro(tocar => {
    tocar(id);
    if (serieDoItem(it)) {
      for (const o of ocorrenciasAbertas(it.serie.id)) tocar(o.id);
      mudarRepeticao(id, null);
    }
    abertos.forEach((p, k) => {
      const x = laLimparParaSoItem(copia(p));
      delete x.pai; delete x.coluna;
      laComoSoItem(x, listaId);
      x.ordemLista = posicao(k);
      if (cabe) x.dentroDe = id; else if (paiDele) x.dentroDe = paiDele; else delete x.dentroDe;
      Banco.item(x);
    });
    for (const p of passosGuardadosDe(id)) if (p.feitoEm && contaComoPasso(p)) { const x = copia(p); delete x.pai; Banco.item(x); }
    Banco.item(laComoSoItem(laLimparParaSoItem(copia(acharItem(id) || it)), listaId));
  });
  return { item: acharItem(id) || it, rastro };
}

/* Para o lixo, da lista, com a arvore inteira de dentro, tudo marcado lixoCom: <ele> para voltar junto no Restaurar: o
   so item (com os passos abertos dele) e a tarefa (pelo lixo de sempre, com os passos dela). O plano e o processo de
   dentro nao vao: ficam vivos e sobem para a raiz (`ficaram`, para a confirmacao), mas os de dentro deles vao. */
function jogarForaDaLista(id, ms = agora()) {
  const { it, listaId } = laItemDaLista(id), arv = listaArvore(listaId), levar = [], ficam = [];
  const descer = no => {
    for (const f of no.filhos) {
      const s = situacaoNaLista(f.it);
      (s === "plano" || s === "processo" ? ficam : levar).push(f.it);
      descer(f);
    }
  };
  if (arv.nos.has(id)) descer(arv.nos.get(id));
  const { valor, rastro } = laComRastro(tocar => {
    const foi = new Set([id]), levados = [];
    const levou = x => { foi.add(x.id); levados.push(x); };
    const pelaLixeira = alvo => {  // mandarParaOLixoComRastro muda o item e a mae no lugar
      tocar(alvo.id);
      const mae = maeDe(alvo);
      if (mae) tocar(mae.id);
      return mandarParaOLixoComRastro(alvo.id, ms);
    };
    const r = pelaLixeira(it);
    for (const [x] of r.levados) levou(x);
    for (const i of levar) {
      if (foi.has(i.id)) continue;
      if (situacaoNaLista(i) === "item") {
        const x = copia(i);
        lembrarDaLista(x);
        Banco.item(Object.assign(x, { lista: "lixo", lixoCom: id, eraItem: true }));
        levou(x);
        for (const p of passosAbertosDe(i.id)) {
          if (foi.has(p.id)) continue;
          const y = Object.assign(copia(p), { lista: "lixo", lixoCom: id });
          Banco.item(y);
          levou(y);
        }
        continue;
      }
      const ri = pelaLixeira(acharItem(i.id) || i);
      for (const x of [ri.item, ...ri.levados.map(([p]) => p)]) {
        const y = Object.assign(copia(x), { lixoCom: id });
        Banco.item(y);
        levou(y);
      }
    }
    return { item: r.item, levados };
  });
  return { item: valor.item, levados: valor.levados, ficaram: ficam.map(i => copia(i)), rastro };
}

/* ---- as portas das outras telas (ficha, revisao, editarTarefa, Hoje) ---- */
/* Antes de mudar a lista de `it` (no lugar, sem gravar): para a Caixa de entrada ele sai da lista; saindo de Um dia,
   lembra que era dela; voltando para Um dia, a linha volta a ser a de sempre. */
function itemAoTrocarDeLista(it, nova) {
  if (!it || nova === it.lista) return it;
  if (nova === "entrada") return laSoltarDaLista(it);
  lembrarDaLista(it);
  if (nova === LISTA_UMDIA && it.colecao === LISTA_UMDIA) delete it.colecao;
  return it;
}
/* "Mandar para Um dia" a tarefa (plano, processo, anotacao) de outra lista: ela volta a ser so item da lista dela, e nao
   vai para Um dia. Devolve o id dessa lista, ou "" quando vale o de sempre. */
function listaParaQuemVaiAUmDia(it) {
  const l = it ? listaDoItem(it) : "";
  return l && l !== LISTA_UMDIA && situacaoNaLista(it) !== "item" ? l : "";
}
/* A recusa de quem quer pôr data (ou, com `plano`, levar para um plano) num so item de lista. */
function recusaDoItemDeLista(it, plano) {
  const l = listaPorId(listaDoItem(it));
  return `Isso é um item da lista ${l ? l.nome : "Um dia"}. Vire tarefa antes de ${plano ? "levar para um plano" : "pôr data"}.`;
}
/* "" ou a recusa: o so item de uma lista nao tem data, estrela, sapo, bloco, prazo, plano nem repeticao. */
function itemDeListaComData(it) {
  if (!it || it.lista !== "colecao" || !LA_SO_DE_TAREFA.some(k => !!it[k])) return "";
  return recusaDoItemDeLista(it, !!it.plano);
}
/* O passo de plano que veio de uma lista que ainda existe. */
const passoDeLista = i => !!i && i.lista === "passo" && typeof i.colecao === "string" && !!listaPorId(i.colecao);
/* O plano vai ser apagado: o passo dele que veio de uma lista viva volta para ela como so item (muda no lugar), sem a
   ordem que tinha no plano. */
function passoVoltaParaALista(i) {
  if (!passoDeLista(i)) return false;
  laComoSoItem(laLimparParaSoItem(i), i.colecao);
  delete i.ordem;
  return true;
}

/* ---- virar plano: o item e os de dentro ---- */
/* Os itens logo dentro dele que viram passos do plano: so itens abertos que nao viraram nada, na ordem da lista. Os
   netos ficam onde estao (continuam dentro de quem vira passo). */
function itensQueViramPassos(itemId) {
  const it = acharItem(itemId), listaId = it ? listaDoItem(it) : "";
  const no = listaId ? listaArvore(listaId).nos.get(itemId) : null;
  return no ? no.filhos.map(n => n.it).filter(i => !i.feitoEm && situacaoNaLista(i) === "item") : [];
}
/* O plano `p` decolou: o item de onde ele nasceu vai para o plano (levarParaOPlano) e, com `levarDentro`, os itens logo
   dentro dele viram passos na primeira escala, na ordem da lista. Os passos continuam na lista (`colecao`, `coluna` e
   `dentroDe` ficam), com a marca "passo do plano"; apagar o plano os devolve (passoVoltaParaALista). Nao mexe no item
   que mudou (concluido, no lixo, ja em outro plano em voo): devolve { item: null, passos: [] }. */
function levarItemParaOPlano(p, itemId, levarDentro) {
  const it = p && itemId ? PV.itens.get(itemId) : null, nada = { item: null, passos: [] };
  if (it && PV.donoDe.has(it.id)) laErro(CP_SO_TAREFA);
  if (!it || it.feitoEm || !(ATIVAS.includes(it.lista) || it.lista === "passo" || it.lista === "colecao")) return nada;
  if (it.antes && it.plano === p.id) return nada;  // ja levado (decolou em outro aparelho)
  const outro = it.antes && PV.planos.get(it.plano);
  if (outro && outro.origem === it.id && outro.estado !== "rascunho") return nada;  // ja virou outro plano
  const filhos = levarDentro ? itensQueViramPassos(it.id) : [];
  levarParaOPlano(it, p.id);
  Banco.item(it);
  const escala = p.escalas && p.escalas[0] ? p.escalas[0].id : null;
  const passos = filhos.map((f, k) => {
    const x = copia(f);
    lembrarDaLista(x);
    voltarAPasso(x);
    Object.assign(x, { plano: p.id, escala, ordem: k + 1 });
    delete x.depois;
    Banco.item(x);
    return acharItem(x.id) || x;
  });
  return { item: acharItem(it.id) || it, passos };
}
