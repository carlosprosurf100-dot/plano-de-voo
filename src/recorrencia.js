"use strict";
/* Acoes que se repetem: todo dia, em dias da semana ou todo mes num dia. Cada repeticao (a ocorrencia) e
   uma tarefa comum, que se conclui, adia, filtra e entra em Hoje como qualquer outra, com o campo
   `serie: { id, data }`. A regra mora em cfg["serie.<id>"] (sem lista nova: o Android e o Ditado so leem
   as cinco de sempre) = { regra, modelo, datas, inicio, ate, geradaAte }:
   - regra: { tipo: "dia" } | { tipo: "semana", dias: [0..6] } (domingo = 0) | { tipo: "mes", diaDoMes: 1..31 };
   - modelo: o que cada ocorrencia copia (titulo, nota, lista, rota, sub, milhas, minutos, lugares, quem,
     urgente, importante, alarme, rotina). Fotos, passos, ia, plano, sapo, bloco e hoje ficam de fora;
   - datas: a distancia em dias ate a data da ocorrencia, mais a hora:
     { lembrete: { dias, hora } | null, prazo: { dias, hora: "HH:MM" | "" } | null, dia: { dias } | null };
   - inicio: a primeira ocorrencia; ate: a ultima data permitida (null = sem fim); geradaAte: ate onde a serie
     ja nasceu gerada (so muda quando a Ficha a cria ou muda). Apagar a serie = gravar null.
   O avanco da geracao mora numa chave propria, cfg["gerada.<id>"] = "AAAA-MM-DD"; vale o maior entre ela e o
   geradaAte da serie. O gerador so grava essa chave e nunca a serie: o cfg se junta chave por chave, entao um
   aparelho atrasado nao ressuscita uma serie apagada nem desfaz um `ate` ou um modelo mudado em outro aparelho.

   Regras que nao podem quebrar:
   - o id da ocorrencia e "r-" + id da serie + "-" + AAAAMMDD, sem "@" (o app usa id@quando nas respostas
     dos avisos): o PC e o celular criam o mesmo id, e o banco junta as duas versoes numa so;
   - toda ocorrencia nasce por Banco.criarItem, que so cria se o id nao existe (aqui ou no banco, mesmo no
     lixo ou editada); e geradaAte so anda para a frente: uma ocorrencia excluida nao volta;
   - na nuvem, so se gera logo depois de ler o banco (30 s); a virada do dia rele o banco antes de gerar;
   - a referencia de uma ocorrencia e sempre `serie.data`, o dia planejado, e nunca a data para a qual ela
     foi adiada. */

const DIAS_DA_REPETICAO = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MAX_ATRASADAS = 31;  // atraso maior que isso: ficam so as mais recentes
/* onde mora uma ocorrencia aberta; a que virou anotacao, passo, item guardado num plano ou foi para o lixo
   nao e tocada pelas operacoes da serie */
const LISTAS_DA_SERIE = ["entrada", "proximas", "aguardando", "umdia"];
const CAMPOS_DO_MODELO = ["titulo", "nota", "lista", "rota", "sub", "milhas", "minutos", "quem", "urgente", "importante", "alarme", "rotina", "avisarAntes"];

/* ---------- o calendario, em "AAAA-MM-DD" (conta em UTC: sem horario de verao no meio) ---------- */
const ehDataISO = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const ehHora = h => typeof h === "string" && /^\d{2}:\d{2}$/.test(h);
const msUTC = iso => { const [a, m, d] = iso.split("-").map(Number); return Date.UTC(a, m - 1, d); };
const somarDias = (iso, n) => new Date(msUTC(iso) + n * 864e5).toISOString().slice(0, 10);
const diasEntre = (de, ate) => Math.round((msUTC(ate) - msUTC(de)) / 864e5);
const diaDaSemana = iso => new Date(msUTC(iso)).getUTCDay();
const diasNoMes = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();  // m de 1 a 12

/* A regra limpa, ou null quando nao vale (semana sem dia, dia do mes fora de 1 a 31). */
function regraValida(r) {
  if (!r || typeof r !== "object") return null;
  if (r.tipo === "dia") return { tipo: "dia" };
  if (r.tipo === "semana") {
    const dias = [...new Set((Array.isArray(r.dias) ? r.dias : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
    return dias.length ? { tipo: "semana", dias } : null;
  }
  if (r.tipo === "mes") { const n = Number(r.diaDoMes); return Number.isInteger(n) && n >= 1 && n <= 31 ? { tipo: "mes", diaDoMes: n } : null; }
  return null;
}
const mesmaRegra = (a, b) => JSON.stringify(regraValida(a)) === JSON.stringify(regraValida(b));
/* O dia `iso` e uma data da regra? No mes, o dia que nao existe vira o ultimo do mes (31 em abril = 30). */
function caiNaRegra(regra, iso) {
  const r = regraValida(regra);
  if (!r || !ehDataISO(iso)) return false;
  if (r.tipo === "dia") return true;
  if (r.tipo === "semana") return r.dias.includes(diaDaSemana(iso));
  const [a, m, d] = iso.split("-").map(Number);
  return d === Math.min(r.diaDoMes, diasNoMes(a, m));
}
/* As datas da regra estritamente depois de `depoisDe`, ate `ate` (inclusive; null = sem fim), no maximo `limite`. */
function proximasDatas(regra, depoisDe, ate, limite) {
  const r = regraValida(regra), out = [];
  if (!r || !ehDataISO(depoisDe) || !(limite > 0) || (ate != null && !ehDataISO(ate))) return out;
  if (ate == null && !Number.isFinite(limite)) return out;  // sem fim e sem limite: nunca acabaria
  if (r.tipo === "mes") {
    let [a, m] = depoisDe.split("-").map(Number);
    while (out.length < limite) {
      const d = `${a}-${dois(m)}-${dois(Math.min(r.diaDoMes, diasNoMes(a, m)))}`;
      if (ate != null && d > ate) break;
      if (d > depoisDe) out.push(d);
      if (++m > 12) { m = 1; a++; }
    }
    return out;
  }
  /* dia a dia; sem `ate`, toda semana tem pelo menos uma data da regra */
  const teto = ate != null ? diasEntre(depoisDe, ate) : 7 * limite + 7;
  for (let k = 1, d = somarDias(depoisDe, 1); k <= teto && out.length < limite; k++, d = somarDias(d, 1)) {
    if (caiNaRegra(r, d)) out.push(d);
  }
  return out;
}
/* As datas a criar agora, em ordem: as da regra depois de geradaAte e ate hoje (inclusive), no maximo as 31
   mais recentes, mais a primeira depois de hoje, para a proxima sempre existir com antecedencia. Nunca antes
   de `inicio` nem depois de `ate`. */
function ocorrenciasAGerar(serie, hojeISO) {
  if (!serie || typeof serie !== "object" || !ehDataISO(hojeISO)) return [];
  const regra = regraValida(serie.regra);
  if (!regra) return [];
  const antesDoInicio = ehDataISO(serie.inicio) ? somarDias(serie.inicio, -1) : "";
  let depoisDe = ehDataISO(serie.geradaAte) ? serie.geradaAte : antesDoInicio;
  if (!depoisDe) return [];
  if (antesDoInicio && depoisDe < antesDoInicio) depoisDe = antesDoInicio;
  const ate = ehDataISO(serie.ate) ? serie.ate : null, fim = ate && ate < hojeISO ? ate : hojeISO;
  const atrasadas = fim > depoisDe ? proximasDatas(regra, depoisDe, fim, Infinity).slice(-MAX_ATRASADAS) : [];
  const [proxima] = proximasDatas(regra, hojeISO, ate, 1);
  return proxima && proxima > depoisDe ? atrasadas.concat(proxima) : atrasadas;
}

/* ---------- a ocorrencia ---------- */
const idDaOcorrencia = (serieId, D) => "r-" + serieId + "-" + String(D).replace(/-/g, "");
/* A data-ancora de uma tarefa: a do lembrete; senao o dia marcado; senao a do prazo; senao hoje. */
function ancoraDe(it, hojeISO = diaISO()) {
  const q = it && it.quando ? String(it.quando).slice(0, 10) : "";
  if (ehDataISO(q)) return q;
  if (it && ehDataISO(it.dia)) return it.dia;
  const p = it && it.prazo ? String(it.prazo).slice(0, 10) : "";
  return ehDataISO(p) ? p : hojeISO;
}
/* As datas da tarefa como distancia ate `ancora` (cada ocorrencia recebe a mesma distancia da sua data). */
function datasDoModelo(it, ancora = ancoraDe(it)) {
  const q = String((it && it.quando) || ""), p = String((it && it.prazo) || "");
  return {
    lembrete: ehDataISO(q.slice(0, 10)) && ehHora(q.slice(11, 16)) ? { dias: diasEntre(ancora, q.slice(0, 10)), hora: q.slice(11, 16) } : null,
    prazo: ehDataISO(p.slice(0, 10)) ? { dias: diasEntre(ancora, p.slice(0, 10)), hora: ehHora(p.slice(11, 16)) ? p.slice(11, 16) : "" } : null,
    dia: it && ehDataISO(it.dia) ? { dias: diasEntre(ancora, it.dia) } : null,
  };
}
/* Os campos de data da ocorrencia do dia D. Sem nenhuma data no modelo, a ocorrencia ganha o dia D. */
function aplicarDatas(datas, D) {
  const d = datas || {}, out = {}, dias = x => (Number.isInteger(x.dias) ? x.dias : 0);
  if (d.lembrete && ehHora(d.lembrete.hora)) out.quando = somarDias(D, dias(d.lembrete)) + "T" + d.lembrete.hora;
  if (d.prazo) out.prazo = somarDias(D, dias(d.prazo)) + (ehHora(d.prazo.hora) ? "T" + d.prazo.hora : "");
  if (d.dia) out.dia = somarDias(D, dias(d.dia));
  if (!out.quando && !out.prazo && !out.dia) out.dia = D;
  return out;
}
/* O modelo que a serie guarda, a partir da tarefa (os lugares sempre pelos dois campos). */
function modeloDe(it) {
  const m = {};
  for (const k of CAMPOS_DO_MODELO) if (it[k] !== undefined && it[k] !== null) m[k] = copia(it[k]);
  m.lista = it.lista === "aguardando" ? "aguardando" : "proximas";
  return porLugares(m, lugaresDe(it));
}
/* A ocorrencia do dia D, nova: o modelo, as datas e a marca da serie. */
function novaOcorrencia(serie, serieId, D) {
  const m = (serie && serie.modelo) || {}, campos = {};
  for (const k of CAMPOS_DO_MODELO) if (m[k] !== undefined && m[k] !== null) campos[k] = copia(m[k]);
  const it = novoItem(Object.assign(campos, { id: idDaOcorrencia(serieId, D), lista: m.lista === "aguardando" ? "aguardando" : "proximas",
    serie: { id: serieId, data: D } }, aplicarDatas(serie && serie.datas, D)));
  return porLugares(it, lugaresDe(m));
}

/* ---------- as series guardadas ---------- */
const serieDe = id => { const v = id && (PV.cfg || {})["serie." + id]; return v && typeof v === "object" && !Array.isArray(v) ? v : null; };
/* Ate onde a serie ja foi gerada: o maior entre o geradaAte dela e o avanco guardado em gerada.<id>. */
function geradaAteDe(id, serie) {
  const g = (PV.cfg || {})["gerada." + id], s = serie && serie.geradaAte;
  return [s, g].filter(ehDataISO).sort().pop() || null;
}
/* E uma ocorrencia: tem a marca da serie e esta numa lista da serie ou em Concluidos. A anotacao, o passo e o
   item guardado num plano que vieram de uma ocorrencia agem como item comum. */
const ehOcorrencia = it => !!(it && it.serie && typeof it.serie === "object" && it.serie.id && (LISTAS_DA_SERIE.includes(it.lista) || it.lista === "feito"));
/* A serie de uma ocorrencia, se ela ainda existe. */
const serieDoItem = it => (ehOcorrencia(it) ? serieDe(it.serie.id) : null);
/* Rotina (5.3): o bloco discreto do fim do Hoje. E rotina a tarefa que ele marcou na ficha (rotina: true) ou a repeticao de uma
   serie viva que ele nao desmarcou (rotina: false). O passo de uma tarefa (passos.js) sem marca propria segue a mae, como segue
   o plano e o Vence hoje dela (so um nivel: um pai em circulo nao prende a conta). A marca entra no modelo: as repeticoes que
   nascem depois a copiam. */
const ehRotinaPropria = it => !!it && (it.rotina === true || (it.rotina !== false && !!serieDoItem(it)));
const ehRotina = it => !!it && (it.rotina === true || (it.rotina !== false && (!!serieDoItem(it) || (!!it.pai && ehRotinaPropria(maeDe(it))))));
function seriesGuardadas() {
  const cfg = PV.cfg || {};
  return Object.keys(cfg).filter(k => k.startsWith("serie.")).map(k => [k.slice(6), serieDe(k.slice(6))]).filter(([, s]) => s);
}
/* As ocorrencias abertas da serie: sem feitoEm e numa das listas da serie. */
const ocorrenciasAbertas = serieId => [...PV.itens.values()].filter(i => i.serie && i.serie.id === serieId && !i.feitoEm && LISTAS_DA_SERIE.includes(i.lista));

/* Cria o que falta de cada serie (pelo Banco.criarItem) e anda o gerada.<id>. Com `soSerie`, so aquela. Devolve
   quantas datas criou. Nunca grava a serie. */
function gerarOcorrencias(agoraMs, soSerie) {
  const hoje = diaISO(new Date(agoraMs)), mudou = {};
  let n = 0;
  for (const [id, serie] of seriesGuardadas()) {
    if (soSerie && id !== soSerie) continue;
    const datas = ocorrenciasAGerar(Object.assign({}, serie, { geradaAte: geradaAteDe(id, serie) }), hoje);
    if (!datas.length) continue;
    for (const D of datas) Banco.criarItem(novaOcorrencia(serie, id, D));
    mudou["gerada." + id] = datas[datas.length - 1];
    n += datas.length;
  }
  if (n) Banco.cfg(mudou);
  return n;
}
/* Na nuvem, so logo depois de ler o banco: o cache, ou um aparelho que dormiu, pode trazer uma serie velha. */
const FRESCOR_PARA_GERAR = 30000;
/* O banco foi lido nesta pagina ha menos de 30 s (sem nuvem, sempre). Vale tambem a leitura cortada (mais de 1.000
   tarefas ativas, frescoEm = 0): a configuracao vem sempre inteira. Usam: as repeticoes e a lembranca das listas. */
const bancoLidoHaPouco = (agoraMs = agora()) => !Banco.nuvem || (PV.leuEm > 0 && agoraMs - PV.leuEm < FRESCOR_PARA_GERAR);
const podeGerarOcorrencias = () => !!PV.pronto && !PV.precisaEntrar && bancoLidoHaPouco();
const gerarSePuder = agoraMs => (podeGerarOcorrencias() ? gerarOcorrencias(agoraMs) : 0);
/* A virada do dia: na nuvem, le o banco de novo (a resposta cai no aoMudarDados, que gera); sem nuvem, gera ja. */
function gerarNaViradaDoDia(agoraMs) {
  if (!Banco.nuvem) return gerarSePuder(agoraMs);
  Promise.resolve(Banco.atualizar()).catch(() => {});
  return 0;
}

/* ---------- na tela ---------- */
/* "↻ todo dia", "↻ seg · qua" ou "↻ todo dia 10" */
function textoDaRegra(regra) {
  const r = regraValida(regra);
  if (!r) return "";
  if (r.tipo === "dia") return "↻ todo dia";
  if (r.tipo === "mes") return "↻ todo dia " + r.diaDoMes;
  return "↻ " + r.dias.map(d => DIAS_DA_REPETICAO[d].toLowerCase()).join(" · ");
}

/* ---------- criar e mudar a regra (a Ficha chama antes de gravar a tarefa) ---------- */
/* A data da primeira ocorrencia de uma tarefa que passa a se repetir, e a ancora das distancias das datas.
   Vale a primeira data da tarefa (lembrete, dia, prazo) que cai na regra: com lembrete 2 dias antes e prazo no
   dia 10, "Todo mês, dia 10" pega o prazo. Sem nenhuma, a ancora de sempre, e a ocorrencia fica na primeira data
   da regra a partir dela (nunca duas no mesmo mes por causa da ancora). */
function inicioDaSerie(regra, it, hojeISO = diaISO()) {
  const q = it.quando ? String(it.quando).slice(0, 10) : "", p = it.prazo ? String(it.prazo).slice(0, 10) : "";
  const casa = [q, it.dia, p].find(d => ehDataISO(d) && caiNaRegra(regra, d));
  if (casa) return { ancora: casa, data: casa };
  const ancora = ancoraDe(it, hojeISO);
  return { ancora, data: proximasDatas(regra, somarDias(ancora, -1), null, 1)[0] || ancora };
}
/* Copia de `it` para `alvo` os campos do modelo que mudaram ("lugares" = contexto e contextos). */
function copiarDoItem(alvo, it, campos) {
  for (const c of campos) {
    if (c === "lugares") porLugares(alvo, lugaresDe(it));
    else alvo[c] = it[c] == null ? null : copia(it[c]);
  }
  return alvo;
}
/* Manda para o lixo as ocorrencias abertas da serie com data depois de D (menos `exceto`). Devolve [item, lista de antes]. */
function lixoDepoisDe(serieId, D, exceto) {
  const sairam = [];
  for (const o of ocorrenciasAbertas(serieId)) {
    if (o.id === exceto || !(o.serie.data > D)) continue;
    sairam.push([o, o.lista]);
    o.lista = "lixo"; Banco.item(o);
  }
  return sairam;
}
/* A serie que a Ficha cria (ou muda) comeca a gerar de hoje: nada de copias atrasadas de uma tarefa antiga. */
const geradaAteDaFicha = data => { const ontem = somarDias(diaISO(), -1); return data > ontem ? data : ontem; };
/* Uma tarefa comum passa a se repetir: ela vira a primeira ocorrencia (mantem o id) e o modelo e as datas saem dela.
   Sem nenhuma data, ganha o dia da primeira ocorrencia, como as outras. So a serie nova e gerada. */
function criarSerieDoItem(it, regra) {
  const id = novoId(), { ancora, data } = inicioDaSerie(regra, it), datas = datasDoModelo(it, ancora);
  Banco.cfg({ ["serie." + id]: { regra, modelo: modeloDe(it), datas, inicio: data, ate: null, geradaAte: geradaAteDaFicha(data) } });
  if (!datas.lembrete && !datas.prazo && !datas.dia) it.dia = data;
  it.serie = { id, data };
  return () => gerarOcorrencias(agora(), id);
}
/* Numa ocorrencia, Não ou outra regra valem desta em diante: a serie velha acaba nesta (o dia planejado, nunca o
   adiado), as abertas depois dela vao para o lixo e, com outra regra, nasce uma serie nova com esta como a primeira,
   com o modelo e as datas da velha (mais o que ele mudou agora na Ficha). Com Não, esta vira tarefa comum. */
function mudarRegraDaOcorrencia(it, velha, regra, conteudo) {
  const sid = it.serie.id, D0 = it.serie.data, mudou = {};
  mudou["serie." + sid] = Object.assign(copia(velha), { ate: velha.ate && velha.ate < D0 ? velha.ate : D0 });
  lixoDepoisDe(sid, D0, it.id);
  if (!regra) { delete it.serie; Banco.cfg(mudou); return null; }
  const id = novoId(), data = proximasDatas(regra, somarDias(D0, -1), null, 1)[0] || D0;
  mudou["serie." + id] = { regra, modelo: copiarDoItem(copia(velha.modelo || {}), it, conteudo), datas: copia(velha.datas || {}), inicio: data, ate: null, geradaAte: geradaAteDaFicha(data) };
  it.serie = { id, data };
  Banco.cfg(mudou);
  return () => gerarOcorrencias(agora(), id);
}
/* "Esta e as próximas": o modelo da serie e as ocorrencias abertas depois desta recebem os mesmos campos. */
function aplicarNasProximas(it, campos) {
  const sid = it.serie && it.serie.id, s = serieDe(sid);
  if (!s) return;
  Banco.cfg({ ["serie." + sid]: Object.assign(copia(s), { modelo: copiarDoItem(copia(s.modelo || {}), it, campos) }) });
  for (const o of ocorrenciasAbertas(sid)) if (o.id !== it.id && o.serie.data > it.serie.data) Banco.item(copiarDoItem(copia(o), it, campos));
}
/* A etiqueta da ocorrencia aberta: o texto da regra da serie dela. Sem etiqueta quando nenhuma outra vem depois dela
   (a serie acabou nela ou antes, por "Esta e as proximas", "Nao" ou mudar a regra). */
function etiquetaDaSerie(i) {
  if (!i || !i.serie || i.feitoEm) return "";
  const s = serieDoItem(i), segue = s && (!ehDataISO(s.ate) || proximasDatas(s.regra, i.serie.data, s.ate, 1).length > 0);
  const t = segue ? textoDaRegra(s.regra) : "";
  return t ? `<span class="etq">${esc(t)}</span>` : "";
}
