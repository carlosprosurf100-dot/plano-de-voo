/* Regras do Registro: quem fez, de onde e o que mudou, em portugues claro.
   So funcoes puras: sem tela e sem banco. Quem desenha escapa o texto (esc) antes de mostrar. */

const REG_MOBILE = /Android|iPhone|iPad|Mobile/i;
const REG_IGNORADAS = ["mudado", "marcas", "id", "criado"];
/* ao virar anotacao a limpeza de datas, sapo, bloco e plano acontece junto: a frase e uma so */
const REG_LIMPEZA_ANOTACAO = ["hoje", "dia", "quando", "prazo", "sapo", "bloco", "plano", "escala", "rota", "sub", "avisarAntes"];
const REG_LISTAS = { entrada: "Caixa de entrada", proximas: "Próximas ações", aguardando: "Aguardando", umdia: "Um dia, talvez", referencia: "Anotações", passo: "Passos de um plano", origem: "Guardados num plano", feito: "Concluídos", lixo: "Lixo" };
const REG_CRIOU = { entrada: "Criou na Caixa de entrada", proximas: "Criou em Próximas ações", aguardando: "Criou em Aguardando", umdia: "Criou em Um dia, talvez", passo: "Criou como passo de um plano", origem: "Criou guardado num plano", feito: "Criou já concluída", lixo: "Criou no Lixo" };
const REG_DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function rotuloDaOrigem({ origem, agente, via, acao, campos } = {}) {
  const ag = typeof agente === "string" ? agente : "";
  const celular = REG_MOBILE.test(ag);
  let r;
  if (origem === "app") r = "Celular · app";
  else if (origem === "site") r = celular ? "Celular · site" : "PC · site";
  else if (origem === "celular-captura") r = "Celular · Caixa de entrada (ícone ou Compartilhar)";
  else if (origem === "celular-aviso") r = "Celular · botão do aviso";
  else if (origem === "ia-mcp") r = "IA · Claude";
  else if (origem === "ia-mcp-arrumacao") r = "IA · arrumação do dia";  // o que o app arruma sozinho quando a IA o abre
  else if (origem) r = "Outro programa";
  else if (ag.includes("Python-urllib")) r = "PC · Ditado";
  else if (ag.includes("Dalvik")) r = "Celular · app 1.6 (fora da tela)";
  else if (/^Mozilla\//.test(ag)) r = celular ? "Celular · versão antiga (app 1.6 ou site sem recarregar)" : "PC · site (versão antiga, sem recarregar)";
  /* o Atalho do iPhone grava sem sessao: o pedido chega sem origem nem programa, e quem conta e o item criado */
  else if (!agente && acao === "criou" && campos && campos.origem && campos.origem[1] === "atalho") r = "iPhone · atalho";
  else if (!agente) r = "Manutenção (direto no banco)";
  else r = "Outro programa";
  if (via === "aviso:feito") r += " · pelo aviso (Feito)";
  else if (via === "aviso:adiado") r += " · pelo aviso (Adiar)";
  return r;
}

function tipoDoRotulo(rotulo) {
  const r = String(rotulo || "");
  return r.startsWith("PC") ? "PC" : r.startsWith("Celular") ? "Celular" : "";
}

/* "PC 1", "PC 2"... so para o tipo que tem 2 ou mais aparelhos nas linhas; o mais antigo e o 1. */
function numerarAparelhos(linhas, primeiras) {
  const menor = new Map(), tipoDe = new Map();
  for (const l of linhas || []) {
    if (!l || !l.aparelho || regDeOutro(l)) continue;
    const tipo = tipoDoRotulo(rotuloDaOrigem(l));
    if (!tipo) continue;
    if (!tipoDe.has(l.aparelho)) tipoDe.set(l.aparelho, tipo);
    if (!menor.has(l.aparelho) || l.id < menor.get(l.aparelho)) menor.set(l.aparelho, l.id);
  }
  const chave = a => (primeiras && primeiras.has(a) ? primeiras.get(a) : menor.get(a));
  const saida = new Map();
  for (const tipo of ["PC", "Celular"]) {
    const aps = [...tipoDe].filter(([, t]) => t === tipo).map(([a]) => a);
    if (aps.length < 2) continue;
    aps.sort((a, b) => chave(a) - chave(b));
    aps.forEach((a, k) => saida.set(a, tipo + " " + (k + 1)));
  }
  return saida;
}

/* a mudanca foi de outra pessoa (lista compartilhada): `quem` e o id de quem mexeu; linha antiga (sem quem) e minha.
   O banco nao guarda o lugar, o aparelho nem o programa de outra pessoa (so a origem): pelo site, sem o programa,
   nao se sabe se foi PC ou celular, e fica so "site". */
const regDeOutro = l => !!(l && l.quem && l.quem !== euSou());
function rotuloDaLinha(linha, numeros) {
  const r = rotuloDaOrigem(linha || {});
  if (regDeOutro(linha)) return nomeDaPessoa(linha.quem) + " · " + (linha.origem === "site" && !linha.agente ? r.replace(/^PC · /, "") : r);
  const n = numeros && linha && numeros.get(linha.aparelho);
  return n ? r.replace(/^(PC|Celular)/, n) : r;
}

/* "2026-12-06" -> "06/12"; com hora -> "06/12 09:30"; ano diferente do atual acrescenta "/AA". */
function dataDaFrase(iso, agoraMs = agora()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(iso || ""));
  if (!m) return String(iso || "");
  const ano = Number(m[1]) !== new Date(agoraMs).getFullYear() ? "/" + m[1].slice(2) : "";
  return `${m[3]}/${m[2]}${ano}${m[4] ? " " + m[4] + ":" + m[5] : ""}`;
}

const regVazio = v => v == null || v === "" || (Array.isArray(v) && !v.length);
/* Numa mudanca, null, undefined, "", [] e false sao o mesmo nada: de nada para nada nao e frase
   (o banco ve null -> [] como mudanca; ninguem ve isso na tela). */
const regNada = v => regVazio(v) || v === false;
const regChavesQueMudaram = c => Object.keys(c).filter(k => !REG_IGNORADAS.includes(k) && !(Array.isArray(c[k]) && regNada(c[k][0]) && regNada(c[k][1])));
const regCorta = (s, n) => String(s == null ? "" : s).slice(0, n);
/* [10, 5, 1] -> "10, 5 e 1 dias antes" */
function regDiasAntes(dias) {
  const d = [].concat(dias), fim = d.pop();
  return (d.length ? d.join(", ") + " e " : "") + fim + (!d.length && fim === 1 ? " dia antes" : " dias antes");
}
/* rota ou subcategoria que nao existe mais: o id dela nao diz nada a ninguem */
const regRota = id => (id ? ((rotaPorId(id) || {}).nome || "uma rota apagada") : "Sem rota");
const regSub = (rota, id) => (id ? ((subDaRota(rota, id) || {}).nome || "uma subcategoria apagada") : "—");
const regOuTraco = v => (regVazio(v) ? "—" : String(v));
const regListaNome = l => REG_LISTAS[l] || String(l || "");
/* O nome de uma lista de itens (Filmes, Ideias...) pelo id; a que sumiu nao deixa o id cru. */
const regNomeDaLista = id => (id ? (listaPorId(id) || {}).nome || "uma lista apagada" : "");
/* "colecao" e "umdia" sao as duas linhas do item que ainda nao virou nada (so item de uma lista). */
const regSoItem = l => l === "colecao" || l === "umdia";
const regTemPasta = c => ("rota" in c) || ("sub" in c);

function regPasta(campos, atual) {
  if (regTemPasta(campos)) {
    const rota = "rota" in campos ? campos.rota[1] : atual && atual.rota;
    const sub = "sub" in campos ? campos.sub[1] : atual && atual.sub;
    return nomeDaPasta(rota, sub);
  }
  if (atual) { const p = pastaDaAnotacao(atual); return nomeDaPasta(p.rota && p.rota.id, p.sub && p.sub.id); }
  return null;
}

/* O campo `ia` (agente de IA): uma frase por mudanca de fase, ver agente-ia.js. */
function regFrasesIA(a, b) {
  if (!b) return ["Deixou de ser tarefa de agente de IA"];
  const nome = b.agente || "de IA";
  if (!a) return b.estado === "com" ? ["Marcou para um agente de IA", "Mandou para o agente " + nome] : ["Marcou para um agente de IA"];
  if (b.aprovadoEm && b.aprovadoEm !== a.aprovadoEm) return ["Aprovou o trabalho do agente"];
  const nA = Array.isArray(a.ajustes) ? a.ajustes.length : 0, nB = Array.isArray(b.ajustes) ? b.ajustes.length : 0;
  if (nB > nA) return ["Pediu ajustes ao agente"];
  if (a.estado !== b.estado) {
    if (b.estado === "com") return ["Mandou para o agente " + nome];
    if (b.estado === "revisar") return ["O agente terminou: para revisar"];
    return ["Mudou o agente de IA"];
  }
  if ((a.agente || "") !== (b.agente || "")) return ["Mudou o agente de IA"];
  if ((a.pedido || "") !== (b.pedido || "") || (a.link || "") !== (b.link || "")) return ["Mudou o pedido ao agente"];
  return [];
}
/* Os nomes dos lugares vivos de um lado da frase; local apagado nao conta, e sem nenhum vale "Qualquer lugar". */
const regLugares = (contexto, contextos) => lugaresDe({ contexto: contexto || "", contextos }).map(nomeCtx).filter(Boolean).join(" · ") || "Qualquer lugar";
function regFrasesItem(l, atual, agoraMs) {
  const c = l.campos || {}, out = [];
  if (l.acao === "criou") {
    const lista = c.lista && c.lista[1];
    if (lista === "referencia") out.push("Criou como anotação em " + (regPasta(c, atual) || "Sem pasta"));
    else if (lista === "colecao") out.push("Guardou em " + (regNomeDaLista((c.colecao && c.colecao[1]) || (atual && atual.colecao)) || "uma lista"));
    else out.push(REG_CRIOU[lista] || "Criou");
    return out;
  }
  if (l.acao === "apagou") return ["Apagou de vez"];
  const chaves = regChavesQueMudaram(c);
  let virouAnotacao = false, outros = false;
  const par = k => c[k] || [null, null];
  /* a lista do item, depois e antes da mudanca ("" = nenhuma; sem `colecao` na linha, ela nao mudou) */
  const colecaoDepois = c.colecao ? c.colecao[1] : (atual && atual.colecao) || "", colecaoAntes = c.colecao ? c.colecao[0] : colecaoDepois;
  const porNome = !!(c.porNome && c.porNome[1] && !c.porNome[1].voltou);
  for (const k of chaves) {
    const [a, b] = par(k);
    if (k === "lista") {
      if (b === "referencia") { virouAnotacao = true; const p = regPasta(c, atual); out.push(p ? "Virou anotação em " + p : "Virou anotação"); }
      else if (a === "referencia" && b === "proximas") out.push("Virou tarefa em Próximas ações");
      else if (b === "lixo") out.push("Foi para o lixo");  // antes do "passo": apagar um plano manda os passos ao lixo
      else if (a === "lixo") out.push("Saiu do lixo para " + (b === "colecao" ? regNomeDaLista(colecaoDepois) || "uma lista" : regListaNome(b)));
      else if (c.ia && (a === "proximas" || a === "aguardando") && (b === "proximas" || b === "aguardando")) continue;  // a frase do agente ja diz
      else if (b === "feito") out.push("Foi para Concluídos");
      else if (a === "passo") out.push("Virou tarefa");
      else if (regSoItem(a) && regSoItem(b)) {  // so item de uma lista para so item de outra (ou da mesma: ticar troca a linha)
        const de = (a === "umdia" ? colecaoAntes || "umdia" : colecaoAntes) || "umdia", para = b === "umdia" ? "umdia" : colecaoDepois || "umdia";
        if (de !== para) out.push(`Mudou de lista: ${regNomeDaLista(de)} → ${regNomeDaLista(para)}`);
      }
      else if (regSoItem(b) && (b === "colecao" || porNome)) {  // chegou numa lista
        const para = regNomeDaLista(b === "umdia" ? "umdia" : colecaoDepois || "umdia");
        out.push(a === "entrada" ? (porNome ? `Foi direto para ${para}, pelo nome` : "Guardou em " + para) : "Voltou a ser só item de " + para);
      }
      else if (regSoItem(a) && b !== "entrada") out.push("Virou tarefa");
      else out.push("Foi para " + regListaNome(b));
    } else if (k === "titulo") out.push(`Mudou o título: ${regCorta(a, 60)} → ${regCorta(b, 60)}`);
    else if (k === "nota") out.push("Mudou os detalhes");
    else if (k === "feitoEm") {
      const lista = c.lista && c.lista[1], antes = c.lista && c.lista[0];
      const naLista = c.lista ? c.lista[1] : atual && atual.lista;  // o so item se tica na lista dele: nao conclui
      const ondeTica = regSoItem(naLista) ? regNomeDaLista(naLista === "umdia" ? "umdia" : colecaoDepois || "umdia") : "";
      if (a == null && b != null) { if (lista !== "feito" && !(c.ia && c.ia[1] && c.ia[1].aprovadoEm)) out.push(ondeTica ? "Ticou em " + ondeTica : "Concluiu"); }
      else if (a != null && b == null) { if (antes !== "feito") out.push(ondeTica ? "Tirou o tique em " + ondeTica : "Reabriu"); }
      else outros = true;
    } else if (REG_LIMPEZA_ANOTACAO.includes(k) && c.lista && c.lista[1] === "referencia") continue;
    else if (k === "hoje") out.push(regVazio(a) && !regVazio(b) ? "Pôs em Hoje" : !regVazio(a) && regVazio(b) ? "Tirou de Hoje" : "Mudou o dia de Hoje");
    else if (k === "dia" || k === "quando" || k === "prazo") {
      const [nome, tira, muda] = k === "dia" ? ["Marcou o dia", "Tirou o dia marcado", "Mudou o dia marcado"]
        : k === "quando" ? ["Pôs lembrete", "Tirou o lembrete", "Mudou o lembrete"] : ["Pôs prazo", "Tirou o prazo", "Mudou o prazo"];
      if (regVazio(a) && !regVazio(b)) out.push(k === "dia" ? `${nome} ${dataDaFrase(b, agoraMs)}` : `${nome}: ${dataDaFrase(b, agoraMs)}`);
      else if (!regVazio(a) && regVazio(b)) out.push(tira);
      else out.push(`${muda}: ${dataDaFrase(a, agoraMs)} → ${dataDaFrase(b, agoraMs)}`);
    } else if (k === "rota") out.push(`Mudou a rota: ${regRota(a)} → ${regRota(b)}`);
    else if (k === "sub") {
      /* a subcategoria velha se le na rota velha. Mudou de rota e ficou sem subcategoria: "Mudou a rota" ja diz tudo */
      if (chaves.includes("rota") && regVazio(b)) continue;
      const r = c.rota ? c.rota[1] || "" : (atual && atual.rota) || "";
      out.push(`Mudou a subcategoria: ${regSub(c.rota ? c.rota[0] : r, a)} → ${regSub(r, b)}`);
    }
    else if (k === "milhas") out.push(`Mudou as milhas: ${regOuTraco(a)} → ${regOuTraco(b)}`);
    else if (k === "fotos") {
      const A = Array.isArray(a) ? a : [], B = Array.isArray(b) ? b : [];
      const pos = B.filter(x => !A.includes(x)).length, tir = A.filter(x => !B.includes(x)).length;
      const f = n => (n === 1 ? "1 foto" : n + " fotos");
      if (pos && !tir) out.push("Pôs " + f(pos)); else if (tir && !pos) out.push("Tirou " + f(tir)); else out.push("Trocou as fotos");
    } else if (k === "plano") {
      const dest = id => ((PV.planos.get(id) || {}).destino) || "um plano";
      if (!a && b) out.push("Ligou ao plano " + dest(b)); else if (a && !b) out.push("Desligou do plano"); else out.push("Mudou de plano: " + dest(b));
    } else if (k === "escala") out.push("Mudou a escala");
    else if (k === "subtarefas") out.push(...regFrasesDosPassos(a, b));
    else if (k === "alarme") out.push("Mudou o tipo de aviso");
    else if (k === "avisarAntes") {
      if (regVazio(a)) out.push(`Pôs aviso antecipado: ${regDiasAntes(b)}`);
      else out.push(regVazio(b) ? "Tirou os avisos antecipados" : "Mudou os avisos antecipados");
    }
    else if (k === "urgente") out.push("Mudou a urgência");
    else if (k === "importante") out.push("Mudou a importância");
    else if (k === "bloco") out.push(!a && b ? "Pôs num bloco de hoje" : a && !b ? "Tirou do bloco" : "Mudou de bloco");
    else if (k === "sapo") out.push(b ? "Virou o sapo do dia" : "Deixou de ser o sapo");
    else if (k === "rotina") out.push(b ? "Marcou como rotina" : "Deixou de ser rotina");
    else if (k === "contexto") { if (chaves.includes("contextos")) continue; out.push(`Mudou onde: ${regLugares(a)} → ${regLugares(b)}`); }
    else if (k === "contextos") {
      /* cada lado vale pela regra do lugaresDe; sem `contexto` na linha, ele nao mudou: o de depois vale para os dois lados */
      const depois = c.contexto ? c.contexto[1] : (Array.isArray(b) && b[0]) || "", antes = c.contexto ? c.contexto[0] : depois;
      out.push(`Mudou onde: ${regLugares(antes, a)} → ${regLugares(depois, b)}`);
    }
    else if (k === "minutos") out.push(`Mudou o tempo estimado: ${regOuTraco(a)} → ${regOuTraco(b)} min`);
    else if (k === "ia") out.push(...regFrasesIA(a, b));
    else if (k === "quem" && c.ia) continue;
    else if (k === "quem") out.push(`Mudou de quem espera: ${regOuTraco(a)} → ${regOuTraco(b)}`);
    else if (k === "agenda") out.push("Pôs na Google Agenda");
    else if (k === "ordem" || k === "ordemLista") out.push("Mudou de posição");
    else if (k === "coluna") out.push("Mudou a coluna");
    else if (k === "dentroDe") out.push("Mudou de lugar na lista");
    else if (k === "eraItem" || k === "porNome") continue;  // marcas de dentro: a frase de lista ja diz o que houve
    else if (k === "colecao") {
      if (chaves.includes("lista")) continue;  // a frase de `lista` ja diz
      const de = a || (atual && atual.lista === "umdia" ? "umdia" : "");
      if (de && b && de !== b) out.push(`Mudou de lista: ${regNomeDaLista(de)} → ${regNomeDaLista(b)}`);
      else if (!de && b && b !== "umdia") out.push("Guardou em " + regNomeDaLista(b));
      else if (a && !b) out.push("Saiu da lista " + regNomeDaLista(a));
    }
    else outros = true;
  }
  if (outros) out.push("Mudou outros detalhes");
  return out;
}

/* Os passos de uma tarefa: o que mudou de texto, de detalhes e de ordem tem frase propria; o resto (passo novo,
   tirado, feito, foto) fica em "Mudou os passos". */
function regFrasesDosPassos(a, b) {
  const A = (Array.isArray(a) ? a : []).filter(s => s && typeof s === "object"), B = (Array.isArray(b) ? b : []).filter(s => s && typeof s === "object");
  const antes = new Map(A.map(s => [s.id, s])), out = [];
  let resto = A.length !== B.length;
  for (const s of B) {
    const x = antes.get(s.id);
    if (!x || s.id == null) { resto = true; continue; }
    if (String(x.texto) !== String(s.texto)) out.push(`Mudou o passo: ${regCorta(x.texto, 60)} → ${regCorta(s.texto, 60)}`);
    const notaA = String(x.nota || "").trim(), notaB = String(s.nota || "").trim();
    if (notaA !== notaB) { if (notaB) out.push(`Pôs detalhes no passo ${regCorta(s.texto, 60)}`); else resto = true; }
    if ((x.feito == null) !== (s.feito == null) || JSON.stringify(x.fotos || []) !== JSON.stringify(s.fotos || [])) resto = true;
  }
  if (A.some(s => !B.some(x => x.id === s.id))) resto = true;
  const idsB = B.map(s => s.id), comunsA = A.map(s => s.id).filter(id => idsB.includes(id)), comunsB = idsB.filter(id => comunsA.includes(id));
  if (comunsA.some((id, k) => id !== comunsB[k])) out.push("Mudou a ordem dos passos");
  if (resto || !out.length) out.push("Mudou os passos");
  return out;
}

function regFrasesPlano(l, agoraMs) {
  const c = l.campos || {}, out = [];
  const dest = (c.destino && (c.destino[1] != null ? c.destino[1] : c.destino[0])) || l.titulo || "";
  if (l.acao === "criou") return [(c.estado && c.estado[1]) === "rascunho" ? "Começou o rascunho " + dest : "Criou o plano " + dest];
  if (l.acao === "apagou") return ["Apagou o plano"];
  let outros = false;
  for (const k of regChavesQueMudaram(c)) {
    const [a, b] = c[k];
    if (k === "estado") {
      if (a === "rascunho" && b === "em_voo") out.push("Decolou");
      else if (b === "pousou") out.push("Pousou");
      else if (a === "pousou" && b === "em_voo") out.push("Voltou para o ar");
      else outros = true;
    } else if (k === "destino") out.push(`Mudou o destino: ${regCorta(a, 60)} → ${regCorta(b, 60)}`);
    else if (k === "data") out.push(`Mudou a estimativa: ${a ? dataDaFrase(a, agoraMs) : "—"} → ${b ? dataDaFrase(b, agoraMs) : "—"}`);
    else if (k === "rota") out.push(`Mudou a rota: ${regRota(a)} → ${regRota(b)}`);
    else if (k === "escalas") out.push("Mudou as escalas");
    else if (k === "tempestades") out.push("Mudou as tempestades");
    else if (k === "diario") out.push("Escreveu no diário");
    else if (k === "chega") out.push("Mudou onde o plano chega");
    else if (k === "porque") out.push("Mudou o porquê");
    else if (k === "final") out.push(b ? "Virou destino final" : "Deixou de ser destino final");
    else outros = true;
  }
  if (outros) out.push("Mudou outros detalhes");
  return out;
}

function regFrasesRota(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  if (l.acao === "criou") return ["Criou a rota " + ((b && b.nome) || "")];
  if (l.acao === "apagou") return ["Apagou a rota " + ((a && a.nome) || "")];
  const A = a || {}, B = b || {}, nome = B.nome || A.nome || "", out = [];
  const subsA = Array.isArray(A.subs) ? A.subs : [], subsB = Array.isArray(B.subs) ? B.subs : [];
  if (A.nome !== B.nome) out.push(`Mudou a rota: ${A.nome || ""} → ${B.nome || ""}`);
  for (const s of subsB) {
    const antes = subsA.find(x => x.id === s.id);
    if (!antes) out.push(`Mudou a rota ${nome}: nova subcategoria ${s.nome}`);
    else if (antes.nome !== s.nome) out.push(`Mudou a rota ${nome}: subcategoria ${antes.nome} → ${s.nome}`);
  }
  for (const s of subsA) if (!subsB.some(x => x.id === s.id)) out.push(`Mudou a rota ${nome}: tirou a subcategoria ${s.nome}`);
  if (A.peso !== B.peso) out.push("Mudou o peso da rota " + nome);
  return out.length ? out : ["Mudou a rota " + nome];
}

/* Um local: o cfg["local.<id>"] guarda { nome, ordem }. Renomear e mover mostram o nome de antes e o de depois. */
function regFrasesLocal(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  if (l.acao === "criou") {
    const fabrica = LOCAIS_DE_FABRICA.find(x => "local." + x.id === l.alvo);  // o primeiro nome novo de um de fabrica
    if (fabrica) return [`Mudou o local: ${fabrica.nome} → ${(b && b.nome) || ""}`];
    return ["Criou o local " + ((b && b.nome) || "")];
  }
  if (l.acao === "apagou") return ["Apagou o local " + ((a && a.nome) || "")];
  const A = a || {}, B = b || {};
  if (A.nome !== B.nome) return [`Mudou o local: ${A.nome || ""} → ${B.nome || ""}`];
  return ["Mudou o local " + (B.nome || A.nome || "")];
}

/* Uma rotina com periodo: o cfg["rotina.<id>"] guarda { nome, de, ate, dias }. Mudar qualquer coisa diz o nome de agora. */
function regFrasesRotina(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  const nome = x => (x && typeof x === "object" && typeof x.nome === "string" ? x.nome : "");
  if (l.acao === "criou") return ["Criou a rotina " + nome(b)];
  if (l.acao === "apagou") return ["Apagou a rotina " + nome(a)];
  return ["Mudou a rotina " + (nome(b) || nome(a))];
}

/* Uma repeticao: o cfg["serie.<id>"] guarda { regra, modelo, ate, ... }. Ganhar um `ate` e encerrar. */
function regFrasesSerie(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  const nome = x => (x && typeof x === "object" && x.modelo && typeof x.modelo.titulo === "string" && x.modelo.titulo ? ` “${x.modelo.titulo}”` : "");
  if (l.acao === "criou") return ["Criou a repetição" + nome(b)];
  if (l.acao === "apagou") return ["Apagou a repetição" + nome(a)];
  const A = a && typeof a === "object" ? a : {}, B = b && typeof b === "object" ? b : {};
  if (B.ate && B.ate !== A.ate) return ["Encerrou a repetição" + (nome(B) || nome(A))];
  return ["Mudou a repetição" + (nome(B) || nome(A))];
}
/* O avanco da geracao das repeticoes (cfg["gerada.<id>"]) e a fila da lembranca das listas (cfg.lembranca, que anda a
   cada abertura do app) andam sozinhos: nao aparecem no Registro. */
const linhaDoRegistroEscondida = l => !!l && l.tabela === "config" && (String(l.alvo || "").startsWith("gerada.") || l.alvo === "lembranca");

/* Uma lista: o cfg["lista.<id>"] guarda { nome, ordem, ver, relembrar, colunas, criada }. A lista que sumiu leva o
   nome da propria linha (o antes). "Um dia" existe de fabrica: gravar nela a primeira vez e mudar, nao criar. */
function regFrasesLista(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  const umdia = l.alvo === "lista.umdia", solto = x => (x && typeof x === "object" && !Array.isArray(x) ? x : null);
  const A = solto(a), B = solto(b), nome = x => (umdia ? "Um dia" : x && typeof x.nome === "string" ? x.nome : "");
  if (!B) return ["Apagou a lista" + (nome(A) ? " " + nome(A) : "")];
  if (!A && !umdia) return ["Criou a lista " + nome(B)];
  const base = umdia ? { ver: "tick", relembrar: true } : {}, X = Object.assign({}, base, A), Y = Object.assign({}, base, B), n = nome(Y), out = [];
  const cols = x => JSON.stringify(listaColunasValidas(x.colunas));
  if (!umdia && X.nome !== Y.nome) out.push(`Mudou a lista: ${X.nome || ""} → ${Y.nome || ""}`);
  if (!!X.relembrar !== !!Y.relembrar) out.push(`${Y.relembrar ? "Ligou" : "Desligou"} o relembrar de ${n}`);
  if (cols(X) !== cols(Y)) out.push("Mudou as colunas de " + n);
  if ((X.ver || "tick") !== (Y.ver || "tick")) out.push("Mudou o formato de " + n);
  if (Number.isFinite(X.ordem) && Number.isFinite(Y.ordem) && X.ordem !== Y.ordem) out.push(`Mudou a posição de ${n} na fileira`);
  return out.length ? out : ["Mudou a lista " + n];
}

/* Um financeiro: o cfg["fin.<id>"]. O Pessoal existe de fabrica: gravar a primeira vez e mudar, nao criar. */
function regFrasesFinanceiro(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  const solto = x => (x && typeof x === "object" && !Array.isArray(x) ? x : null);
  const A = solto(a) || (l.alvo === "fin.pessoal" ? FIN_DE_FABRICA : null), B = solto(b);
  if (!B) return ["Apagou o financeiro " + ((A && A.nome) || "")];
  if (!A) return ["Criou o financeiro " + (B.nome || "")];
  if (!A.lixoEm !== !B.lixoEm) return [(B.lixoEm ? "Mandou para o lixo" : "Tirou do lixo") + " o financeiro " + (B.nome || "")];
  if (A.nome !== B.nome) return [`Mudou o financeiro: ${A.nome || ""} → ${B.nome || ""}`];
  return ["Mudou o financeiro " + (B.nome || "")];
}

function regFrasesConfig(l) {
  const k = String(l.alvo || ""), [, depois] = (l.campos || {})[k] || [null, null];
  if (k.startsWith("rota.")) return regFrasesRota(l);
  if (k.startsWith("local.")) return regFrasesLocal(l);
  if (k.startsWith("rotina.")) return regFrasesRotina(l);
  if (k.startsWith("serie.")) return regFrasesSerie(l);
  if (k.startsWith("lista.")) return regFrasesLista(l);
  if (k.startsWith("fin.")) return regFrasesFinanceiro(l);
  if (k === "financeiroHora") return ["Mudou a hora dos pagamentos para " + (depois || FIN_HORA_PADRAO)];
  if (k === "ia.desligada") return [depois === true ? "Desligou a IA" : "Ligou a IA"];
  if (k.startsWith("grade.")) { const d = REG_DIAS[Number(k.slice(6))]; return [d && /^\d$/.test(k.slice(6)) ? "Mudou a grade de " + d : "Mudou a grade"]; }
  if (k === "revisao") return ["Fez a revisão semanal"];
  if (k === "agendaLigada") return [depois === true ? "Ligou a Agenda" : "Desligou a Agenda"];
  if (k === "registro.lugar") return [depois === false ? "Desligou o lugar no registro" : "Ligou o lugar no registro"];
  if (k === "percepcao.visto") return ["Dispensou o aviso para se preparar"];
  if (k === "percepcao.pulado") return ["Pulou o balanço do mês"];
  const mes = /^percepcao\.(\d{4})-(\d{2})$/.exec(k);
  if (mes) return [(depois ? "Anotou" : "Apagou") + " as percepções de " + pcRotulo(Number(mes[1]), Number(mes[2]))];
  return ["Mudou uma configuração"];
}

/* Um pagamento (Financeiro): o titulo da linha e o "para". */
function regFrasesPagamento(l) {
  const c = l.campos || {}, nome = ` “${l.titulo || (c.para || [])[1] || (c.para || [])[0] || ""}”`;
  if (l.acao === "criou") return ["Criou o pagamento" + nome];
  if (l.acao === "apagou") return ["Apagou de vez o pagamento" + nome];
  const virou = k => { const [a, b] = c[k] || []; return !a === !b ? "" : b ? "pos" : "tirou"; };
  if (virou("pagoEm")) return [(virou("pagoEm") === "pos" ? "Marcou como pago" : "Desfez o pago de") + nome];
  if (virou("lixoEm")) return [(virou("lixoEm") === "pos" ? "Mandou para o lixo" : "Tirou do lixo") + " o pagamento" + nome];
  return ["Mudou o pagamento" + nome];
}

/* As frases de uma linha do log, em texto simples (a tela escapa). */
function frasesDaLinha(linha, { atual, agoraMs } = {}) {
  const l = linha || {};
  if (l.tabela === "planos") return regFrasesPlano(l, agoraMs);
  if (l.tabela === "pagamentos") return regFrasesPagamento(l);
  if (l.tabela === "tipos_aviso") {
    if (l.acao === "criou") return ["Criou o tipo de aviso " + (((l.campos || {}).nome || [])[1] || l.titulo || "")];
    return [l.acao === "apagou" ? "Apagou o tipo de aviso" : "Mudou o tipo de aviso"];
  }
  if (l.tabela === "config") return regFrasesConfig(l);
  return regFrasesItem(l, atual, agoraMs);
}

const regMinuto = em => Math.floor(new Date(em).getTime() / 60000);
const regSoOrdem = l => l && l.tabela === "itens" && l.acao === "mudou" && l.campos && regChavesQueMudaram(l.campos).join() === "ordem";

/* Linhas seguidas que so mudaram a ordem, do mesmo aparelho e do mesmo minuto, viram um grupo. */
function agruparOrdem(linhas) {
  const saida = [];
  let corrente = null;
  const mesmo = (a, b) => a.origem === b.origem && a.aparelho === b.aparelho && a.agente === b.agente && regMinuto(a.em) === regMinuto(b.em);
  const fechar = () => { if (corrente) saida.push(corrente.length === 1 ? corrente[0] : { grupo: true, n: corrente.length, linhas: corrente }); corrente = null; };
  for (const l of linhas || []) {
    if (regSoOrdem(l)) {
      if (corrente && mesmo(corrente[0], l)) corrente.push(l);
      else { fechar(); corrente = [l]; }
    } else { fechar(); saida.push(l); }
  }
  fechar();
  return saida;
}

const fraseDoGrupo = g => `Mudou a ordem de ${g.n} tarefas`;

function diaDoRegistro(em, agoraMs) {
  const d = new Date(em), hoje = new Date(agoraMs);
  const dia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((dia(hoje) - dia(d)) / 86400000);
  if (dif === 0) return "Hoje";
  if (dif === 1) return "Ontem";
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`;
}

function horaCurta(em) {
  const d = new Date(em);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

function textoDoLugar(lugar) {
  const ok = v => typeof v === "number" && Number.isFinite(v);
  if (!lugar || !ok(lugar.lat) || !ok(lugar.lon) || !ok(lugar.precisao)) return null;
  return { url: `https://www.google.com/maps?q=${lugar.lat},${lugar.lon}`, texto: lugar.precisao > 1000 ? "lugar aproximado" : "ver no mapa" };
}

/* A mudanca foi feita sem internet quando o banco so a recebeu mais de 5 minutos depois. */
function semInternet(linha) {
  const l = linha || {};
  if (typeof l.feito_em !== "number") return "";
  if (new Date(l.em).getTime() - l.feito_em <= 5 * 60000) return "";
  return "feita sem internet às " + horaCurta(l.feito_em);
}
