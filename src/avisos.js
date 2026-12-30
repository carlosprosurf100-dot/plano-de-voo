"use strict";
/* Regras dos avisos insistentes, sem tela e sem rede (testadas em testes/avisos.test.mjs).

   - Plano de aviso = { nome, simbolo, passos: [{ espera, jeito, bipes }], repetir: { espera, vezes } }.
   - Lembrete = a tarefa + o dia e a hora dela (a "chave"). Mudou a hora, e outro lembrete.
   - Marcas = quando o dia e a hora, e a conclusao, foram mudados DE PROPOSITO pela ultima vez. E com
     elas que uma ficha velha salva depois nao desfaz um Adiar ou um Feito. O banco junta do mesmo
     jeito (juntar_item, em supabase/esquema.sql); mudou aqui, muda la.
   - TIPOS_PADRAO vem de tipos-padrao.json, o mesmo arquivo do app Android e do Ditado. */

const JEITOS = ["vibrar", "bipar", "furar"];  // os dois primeiros respeitam o silencioso
const LIMITES = { avisos: 20, espera: 120, bipes: 20, vezes: 10, esperaRepetir: 240, total: 720, nome: 40 };
const JANELA_DO_AVISO = 12 * 3600000;

/* ---------- dia e hora ---------- */
function msDoQuando(quando) {
  if (!quando) return -1;
  const s = String(quando), t = s.length >= 16 ? s.slice(0, 16) : s.slice(0, 10) + "T09:00";  // so a data: vale 9h
  const ms = new Date(t).getTime();  // sem fuso no texto = hora do aparelho
  return isNaN(ms) ? -1 : ms;
}
const chaveDoLembrete = it => it.item !== undefined ? it.item + "@" + it.quando : it.id + "@" + it.quando;
/* As 14h, marcar 8h nao toca. E diferente do lembrete que chegou atrasado ao aparelho. */
function escolhidoAntes(it) {
  const hora = msDoQuando(it.quando);
  return hora >= 0 && ((it.marcas && it.marcas.quando) || it.criado || 0) <= hora;
}
function adiarPara(quando, opcao, agoraMs) {
  const texto = d => `${diaISO(d)}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
  if (opcao === "amanha") {
    const d = new Date(agoraMs), q = String(quando || "");
    d.setDate(d.getDate() + 1);
    return diaISO(d) + "T" + (q.length >= 16 ? q.slice(11, 16) : "09:00");
  }
  return texto(new Date(Math.ceil((agoraMs + Number(opcao) * 60000) / 60000) * 60000));
}

/* ---------- tipos de aviso ---------- */
const inteiro = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
/* Erro na sequencia (nao olha o nome); "" se esta certa. */
function erroDoPlano(p) {
  if (!p || typeof p !== "object" || !Array.isArray(p.passos) || !p.repetir || typeof p.repetir !== "object") return "Este aviso está incompleto.";
  if (p.simbolo !== "sino" && p.simbolo !== "sirene") return "Escolha sino ou sirene.";
  if (!inteiro(p.passos.length, 1, LIMITES.avisos)) return `Use de 1 a ${LIMITES.avisos} avisos.`;
  for (let k = 0; k < p.passos.length; k++) {
    const a = p.passos[k];
    if (!a || !JEITOS.includes(a.jeito)) return `Escolha o jeito do ${k + 1}º aviso.`;
    if (k ? !inteiro(a.espera, 1, LIMITES.espera) : a.espera !== 0) return k ? `A espera do ${k + 1}º aviso vai de 1 a ${LIMITES.espera} minutos.` : "O 1º aviso toca na hora marcada, sem espera.";
    if (a.jeito === "vibrar" ? a.bipes !== 0 : !inteiro(a.bipes, 1, LIMITES.bipes)) return a.jeito === "vibrar" ? `O ${k + 1}º aviso só vibra, sem bipes.` : `O ${k + 1}º aviso precisa de 1 a ${LIMITES.bipes} bipes.`;
  }
  if (!inteiro(p.repetir.vezes, 0, LIMITES.vezes)) return `Repita de 0 a ${LIMITES.vezes} vezes.`;
  if (!inteiro(p.repetir.espera, 1, LIMITES.esperaRepetir)) return `A espera antes de repetir vai de 1 a ${LIMITES.esperaRepetir} minutos.`;
  if (duracaoTotal(p) > LIMITES.total) return "Com as repetições, passa de 12 horas. Diminua os intervalos ou as repetições.";
  return "";
}
function validarPlano(p) {
  const nome = p && typeof p.nome === "string" ? p.nome.trim() : "";
  if (!nome) return "Dê um nome a este tipo de aviso.";
  if (nome.length > LIMITES.nome) return `Use um nome de até ${LIMITES.nome} letras.`;
  return erroDoPlano(p);
}
const duracaoDaRodada = p => p.passos.reduce((soma, a, k) => soma + (k ? a.espera : 0), 0);
const duracaoTotal = p => duracaoDaRodada(p) * (p.repetir.vezes + 1) + p.repetir.espera * p.repetir.vezes;
const totalDeAvisos = p => p.passos.length * (p.repetir.vezes + 1);
const tempoCurto = min => min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${dois(min % 60)}`;
function resumoDoPlano(p) {
  const n = p.passos.length, fura = p.passos.findIndex(a => a.jeito === "furar"), v = p.repetir.vezes;
  return [n === 1 ? "1 aviso" : `${n} avisos em ${tempoCurto(duracaoDaRodada(p))}`,
    fura < 0 ? "respeita o silencioso" : `fura o silencioso no ${fura + 1}º`,
    v ? `repete ${v} ${v === 1 ? "vez" : "vezes"}` : "não repete"].join(" · ");
}
/* Fabrica + banco. "um" nunca muda; urgente e lembrete nunca somem; os apagados e os estragados ficam de fora. */
function todosOsTipos(mapa) {
  const tipos = copia(TIPOS_PADRAO);
  for (const [id, p] of mapa) if (id !== "um" && p && !p.apagado && !validarPlano(p)) tipos[id] = copia(p);
  return tipos;
}
/* O plano que vale para a tarefa; null = um aviso so. Plano estragado nunca deixa o aviso mudo. */
function planoDoItem(it, mapa) {
  const a = it.alarme;
  if (a === undefined || a === null || a === "um") return null;
  if (typeof a !== "string") return copia(erroDoPlano(a) ? TIPOS_PADRAO.lembrete : a);
  const guardado = mapa.get(a);
  if (guardado !== undefined && !(guardado && guardado.apagado) && erroDoPlano(guardado)) return copia(TIPOS_PADRAO.lembrete);
  const tipos = todosOsTipos(mapa);
  return Object.prototype.hasOwnProperty.call(tipos, a) ? tipos[a] : tipos.lembrete;
}
/* Identifica o aviso escolhido na tarefa sem depender da ordem dos campos (o banco troca a ordem). */
function assinaturaDoAlarme(a) {
  if (a === undefined || a === null) return "um";
  if (typeof a === "string") return a;
  if (erroDoPlano(a)) return "invalido";
  return [a.simbolo, a.passos.map(p => [p.espera, p.jeito, p.bipes].join(",")).join(";"), a.repetir.espera + "," + a.repetir.vezes].join("|");
}

/* ---------- ajuste rapido do editor ---------- */
/* `apaga` = a mudanca joga fora algo que o ajuste rapido nao saberia recriar; a tela pergunta antes. */
function ajusteRapido(passos, campo, valor) {
  const atuais = copia(passos), esperas = atuais.slice(1).map(p => p.espera);
  const intervalo = esperas.length ? esperas[esperas.length - 1] : 1;
  const limitar = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v)) || 0));
  let leves = atuais.filter(p => p.jeito !== "furar"), fortes = atuais.filter(p => p.jeito === "furar"), apaga = false;
  const esperaPropria = p => p !== atuais[0] && p.espera !== intervalo;
  if (campo === "intervalo") {
    const novo = limitar(valor, 1, LIMITES.espera);
    apaga = new Set(esperas).size > 1;
    atuais.forEach((p, k) => { p.espera = k ? novo : 0; });
    return { passos: atuais, apaga };
  }
  if (campo === "suaves") {
    const n = limitar(valor, fortes.length ? 0 : 1, LIMITES.avisos - fortes.length);
    apaga = leves.slice(n).some(p => p.bipes > 1 || esperaPropria(p));
    leves = leves.slice(0, n);
    while (leves.length < n) leves.push({ espera: intervalo, jeito: "bipar", bipes: 1 });
  } else {
    const n = limitar(valor, leves.length ? 0 : 1, LIMITES.avisos - leves.length);
    apaga = fortes.some((p, k) => p.bipes !== k + 1 || esperaPropria(p));
    fortes = Array.from({ length: n }, (_, k) => ({ espera: intervalo, jeito: "furar", bipes: k + 1 }));
  }
  const novos = [...leves, ...fortes];
  novos.forEach((p, k) => { p.espera = k ? p.espera || intervalo : 0; });
  return { passos: novos, apaga };
}

/* ---------- juntar, marcar e responder ---------- */
const marcasDe = it => Object.assign({ quando: 0, feito: 0, quandoMao: 0 }, it.marcas);
const vazioOuValor = v => (v === undefined || v === "" || v === 0 ? null : v);
/* a = o que ja existe; b = o que chega. Nao altera nenhum dos dois. */
function juntarItem(a, b) {
  const nova = (b.mudado || 0) >= (a.mudado || 0), ma = marcasDe(a), mb = marcasDe(b);
  const x = copia(nova ? b : a);
  const deQuem = campo => (mb[campo] > ma[campo] || (mb[campo] === ma[campo] && nova) ? b : a);
  for (const [campo, marca] of [["quando", "quando"], ["feitoEm", "feito"]]) {
    const v = deQuem(marca)[campo];
    if (v !== undefined) x[campo] = copia(v); else if (x[campo] !== undefined) x[campo] = null;
  }
  const marcas = { quando: Math.max(ma.quando, mb.quando), feito: Math.max(ma.feito, mb.feito), quandoMao: Math.max(ma.quandoMao, mb.quandoMao) };
  if (Math.max(marcas.quando, marcas.feito, marcas.quandoMao) > 0) x.marcas = marcas;
  x.mudado = Math.max(a.mudado || 0, b.mudado || 0);
  return x;
}
/* Chamar antes de gravar. `antes` = a ultima versao conhecida da tarefa (null = tarefa nova). */
function marcarMudancas(antes, it, agoraMs, porAdiar) {
  const velho = antes || {}, m = marcasDe(it);
  const mudou = campo => vazioOuValor(velho[campo]) !== vazioOuValor(it[campo]);
  const data = mudou("quando"), feito = mudou("feitoEm");
  if (data && !vazioOuValor(velho.quando) && (it.alarme === undefined || it.alarme === null)) it.alarme = "lembrete";
  if (!data && !feito) return;
  const proxima = v => Math.max(agoraMs, v + 1);  // relogio atrasado nao pode perder para a marca antiga
  if (data) { m.quando = proxima(m.quando); if (!porAdiar) m.quandoMao = Math.max(m.quando, m.quandoMao + 1); }
  if (feito) m.feito = proxima(m.feito);
  it.marcas = m;
}
/* Terminar um lembrete pelo app DEPOIS da hora: devolve { item, quando } para registrar, ou null.
   E esse registro que mantem todos os aparelhos calados se a tarefa for reaberta. it = null: apagada. */
function encerraLembrete(antes, it, agoraMs) {
  if (!antes || antes.feitoEm) return null;
  const hora = msDoQuando(antes.quando);
  if (hora < 0 || hora > agoraMs) return null;
  const acabou = !it || it.feitoEm || vazioOuValor(it.quando) !== vazioOuValor(antes.quando) || (ATIVAS.includes(antes.lista) && !ATIVAS.includes(it.lista));
  return acabou ? { item: antes.id, quando: antes.quando } : null;
}
/* O que o banco faria com uma resposta da notificacao, para a tela mostrar ja (mesmo sem internet). */
function aplicarRespostaLocal(it, r) {
  const x = copia(it), m = marcasDe(x);
  if (!r.aplicar || x.feitoEm) return x;
  if (r.resposta === "adiado" && r.ate && x.quando === r.quando && m.quando < r.em) { x.quando = r.ate; m.quando = r.em; x.marcas = m; }
  if (r.resposta === "feito" && m.feito < r.em && m.quandoMao < r.em) { x.feitoEm = r.em; m.feito = r.em; x.marcas = m; }
  return x;
}

/* ---------- o que falta confirmar e o que pode parar ---------- */
function naoConfirmados(itens, respostas, mapa, agoraMs) {
  return [...itens].filter(i => {
    const hora = msDoQuando(i.quando);
    return hora >= 0 && hora <= agoraMs && !i.feitoEm && ATIVAS.includes(i.lista) && escolhidoAntes(i)
      && !respostas.has(chaveDoLembrete({ id: i.id, quando: i.quando })) && planoDoItem(i, mapa);
  }).sort((a, b) => msDoQuando(a.quando) - msDoQuando(b.quando));
}
/* Para cada sequencia tocando no aparelho: "segue", "para" ou "troca" (mudou o aviso DA TAREFA).
   Falta de informacao nunca cala: a tarefa so serve de prova se os dados acabaram de vir do banco
   (`fresco`) ou se a mudanca foi feita neste aparelho e ainda esta na fila (`pendentes`). Um cache
   velho pode ter a hora de antes de um Adiar, por exemplo. Resposta registrada sempre vale.
   Aviso antes (`t.tarefa`): a prova e a tarefa dele, e ele nunca troca, so segue ou para.
   Pagamento (`t.pagamento`): a prova e ele (aberto, no mesmo vencimento, de financeiro vivo); tambem nunca troca.
   `lidos` = false quando a ultima leitura dos pagamentos falhou: ai so o que mudou aqui (pendentes) serve de prova.
   `inteiros` = false quando ela veio cortada: ai o pagamento que nao veio e desconhecido, e nao apagado. */
function provaDeFim(tocando, itens, respostas, fresco, pendentes, pagamentos = new Map(), lidos = true, inteiros = true) {
  const daqui = new Set(pendentes || []);
  return tocando.map(t => {
    if (respostas.has(chaveDoLembrete(t))) return "para";
    if (!fresco && !daqui.has(t.tarefa || t.pagamento || t.item)) return "segue";
    if (t.pagamento) {
      if (!lidos && !daqui.has(t.pagamento)) return "segue";
      const p = pagamentos.get(t.pagamento);
      if (!p && !inteiros && !daqui.has(t.pagamento)) return "segue";
      return p && pagamentoAberto(p) && financeiro(p.financeiro) && p.vencimento === t.vencimento ? "segue" : "para";
    }
    if (t.tarefa) return avisoVigente(itens.get(t.tarefa), t.dias, t.ancora, diaDeAgora(agora())) ? "segue" : "para";
    const it = itens.get(t.item);
    if (!it || it.feitoEm || it.quando !== t.quando || !ATIVAS.includes(it.lista)) return "para";
    return assinaturaDoAlarme(it.alarme) === t.alarme ? "segue" : "troca";
  });
}
