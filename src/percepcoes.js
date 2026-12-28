"use strict";
/* percepcoes.js: as Percepcoes do mes, so as regras (testadas em testes/percepcoes.test.mjs). Sem tela e sem banco.

   No fim de cada mes ele anota o que aconteceu e o que aprendeu, em duas partes (Pessoal e Empresa). Uns 15 dias antes
   do mesmo mes no ano seguinte, o Hoje mostra essas anotacoes para ele se preparar (a tela, a folha e as faixas moram em
   telas-percepcoes.js).

   - Cada mes de cada ano e UMA chave da configuracao: cfg["percepcao.AAAA-MM"] = { pessoal, empresa, mudado }. O banco
     junta a configuracao chave por chave (juntar_cfg), entao dois aparelhos que mexem em meses diferentes nao se pisam.
     As duas partes vazias gravam null (o mes some da tela).
   - cfg["percepcao.visto"] = "AAAA-MM": o Prepare-se daquele mes foi dispensado (Ja vi).
   - cfg["percepcao.pulado"] = "AAAA-MM": o Como foi daquele mes foi pulado.
   - Prepare-se: de PC_DIAS_ANTES dias antes do mes que vem comecar ate a vespera, se houver o que mostrar (anotacao de
     ano anterior daquele mes, ou aniversario marcado nele). Como foi: do ultimo dia do mes ate o dia PC_DIAS_DEPOIS do
     seguinte, enquanto o mes nao tem anotacao. */

const PC_MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const PC_MAX = 5000;        // caracteres por parte
const PC_DIAS_ANTES = 15;   // o Prepare-se aparece esses dias antes do mes comecar
const PC_DIAS_DEPOIS = 5;   // o Como foi continua ate esse dia do mes seguinte
const PC_CHAVE_DO_MES = /^percepcao\.(\d{4})-(\d{2})$/;
const PC_ANO_MIN = 1900, PC_ANO_MAX = 2999;

const pcMesValido = mes => Number.isInteger(mes) && mes >= 1 && mes <= 12;
const pcAnoValido = ano => Number.isInteger(ano) && ano >= PC_ANO_MIN && ano <= PC_ANO_MAX;
const pcMesAno = (ano, mes) => `${ano}-${dois(mes)}`;
const pcChave = (ano, mes) => "percepcao." + pcMesAno(ano, mes);
const pcRotulo = (ano, mes) => (pcMesValido(mes) ? PC_MESES[mes - 1].toLowerCase() : "?") + " de " + ano;
const pcTexto = v => (typeof v === "string" ? v : "");

/* A anotacao de um mes, ou null (falta, nao e objeto, ou as duas partes vazias). */
function pcLer(ano, mes) {
  const v = ((PV && PV.cfg) || {})[pcChave(ano, mes)];
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const pessoal = pcTexto(v.pessoal), empresa = pcTexto(v.empresa);
  if (!pessoal.trim() && !empresa.trim()) return null;
  return { pessoal, empresa, mudado: Number.isFinite(v.mudado) ? v.mudado : 0 };
}
/* Os anos anotados de um mes, do mais novo ao mais velho: [{ ano, pessoal, empresa, mudado }]. */
function pcAnosDoMes(mes) {
  const out = [];
  for (const k of Object.keys((PV && PV.cfg) || {})) {
    const m = PC_CHAVE_DO_MES.exec(k);
    if (!m || Number(m[2]) !== mes) continue;
    const ano = Number(m[1]), v = pcLer(ano, mes);
    if (v) out.push(Object.assign({ ano }, v));
  }
  return out.sort((a, b) => b.ano - a.ano);
}
/* O que gravar: as partes aparadas e cortadas em PC_MAX; as duas vazias, null. */
function pcValor(pessoal, empresa, ms) {
  const p = pcTexto(pessoal).trim().slice(0, PC_MAX), e = pcTexto(empresa).trim().slice(0, PC_MAX);
  return p || e ? { pessoal: p, empresa: e, mudado: ms } : null;
}
/* As linhas com texto, sem o marcador do comeco ("- ", "* ", "•"): cada uma pode virar tarefa. "-30%" e "*frete*" ficam. */
const pcLinhas = texto => pcTexto(texto).split(/\r?\n/).map(l => l.trim().replace(/^(?:[-*]\s+|•\s*)/, "").trim()).filter(Boolean);

/* ---------- datas ---------- */
const pcInicio = (ano, mes) => new Date(ano, mes - 1, 1).getTime();
/* O mes que vem: { ano, mes }. */
function pcMesSeguinte(ms) {
  const d = new Date(ms);
  return d.getMonth() === 11 ? { ano: d.getFullYear() + 1, mes: 1 } : { ano: d.getFullYear(), mes: d.getMonth() + 2 };
}
/* A vespera da proxima vez que o mes comeca (depois de hoje), "AAAA-MM-DD": o prazo da tarefa de preparacao. */
function pcPrazo(mes, ms) {
  const hoje = new Date(ms), ano = hoje.getFullYear();
  const inicio = new Date(ano, mes - 1, 1) > new Date(ano, hoje.getMonth(), hoje.getDate()) ? ano : ano + 1;
  return diaISO(new Date(inicio, mes - 1, 0));
}

/* ---------- os aniversarios do mes (o extra aprovado) ---------- */
/* As categorias de aniversarios: o nome, sem acento, tem "aniversar". */
const pcRotasDeAniversario = () => new Set(rotas().filter(r => semAcento(r.nome).includes("aniversar")).map(r => r.id));
/* As abertas (nas listas ativas, fora das anotacoes) dessas categorias com o dia naquele mes, de qualquer ano, pelo dia. */
function pcAniversarios(mes) {
  const ids = pcRotasDeAniversario();
  if (!ids.size || !pcMesValido(mes)) return [];
  const doMes = [];
  for (const i of PV.itens.values()) {
    if (i.feitoEm || !ATIVAS.includes(i.lista) || i.lista === "referencia" || !ids.has(rotaDoItem(i))) continue;
    /* o dia do aniversario vale mais que o lembrete (que pode tocar na vespera, no mes de antes) */
    const d = [i.dia, i.prazo, i.quando].find(x => typeof x === "string" && x) || "";
    if (d && Number(d.slice(5, 7)) === mes) doMes.push({ i, dia: d.slice(8, 10), d });
  }
  return doMes.sort((a, b) => a.dia.localeCompare(b.dia) || a.d.localeCompare(b.d) || String(a.i.titulo || "").localeCompare(String(b.i.titulo || ""))).map(x => x.i);
}

/* ---------- os avisos do Hoje ---------- */
/* O Prepare-se: { ano, mes } do mes que vem, ou null. */
function pcAvisoPreparar(ms) {
  const alvo = pcMesSeguinte(ms);
  if (ms < pcInicio(alvo.ano, alvo.mes) - PC_DIAS_ANTES * 864e5) return null;
  if ((PV.cfg || {})["percepcao.visto"] === pcMesAno(alvo.ano, alvo.mes)) return null;
  const temAnotacao = pcAnosDoMes(alvo.mes).some(x => x.ano < alvo.ano);
  return temAnotacao || pcAniversarios(alvo.mes).length ? alvo : null;
}
/* O Como foi: { ano, mes } do mes a anotar, ou null. */
function pcAvisoBalanco(ms) {
  const d = new Date(ms), amanha = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  let alvo = null;
  if (amanha.getDate() === 1) alvo = { ano: d.getFullYear(), mes: d.getMonth() + 1 };  // o ultimo dia do mes
  else if (d.getDate() <= PC_DIAS_DEPOIS) alvo = d.getMonth() === 0 ? { ano: d.getFullYear() - 1, mes: 12 } : { ano: d.getFullYear(), mes: d.getMonth() };
  if (!alvo || pcLer(alvo.ano, alvo.mes)) return null;
  return (PV.cfg || {})["percepcao.pulado"] === pcMesAno(alvo.ano, alvo.mes) ? null : alvo;
}
