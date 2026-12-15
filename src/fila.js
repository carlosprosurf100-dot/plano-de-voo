"use strict";
/* A fila de decolagem: uma regra so (milhas x peso da rota + urgencia do prazo + os bonus de sempre)
   que ordena a torre, a matriz e o Hoje. So contas: sem tela e sem banco. */

const diaDeAgora = agoraMs => diaISO(new Date(agoraMs));
/* O dia do prazo ("AAAA-MM-DD"), ou "" quando nao ha prazo valido. */
const diaDoPrazo = i => { const d = i && i.prazo ? String(i.prazo).slice(0, 10) : ""; return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ""; };
/* Venceu: o dia ja passou, ou e hoje, com hora, e a hora ja chegou. Prazo so com data vence ao fim do dia. */
function prazoVencido(i, agoraMs) {
  const dia = diaDoPrazo(i), hoje = diaDeAgora(agoraMs);
  if (!dia) return false;
  if (dia < hoje) return true;
  return dia === hoje && String(i.prazo).length >= 16 && msDoQuando(i.prazo) <= agoraMs;
}
/* Dias inteiros de hoje ate o dia do prazo; negativo quando ja passou. */
function diasAtePrazo(i, agoraMs) {
  const dia = diaDoPrazo(i);
  if (!dia) return null;
  const f = s => { const [a, m, d] = s.split("-").map(Number); return Date.UTC(a, m - 1, d); };
  return Math.round((f(dia) - f(diaDeAgora(agoraMs))) / 864e5);
}
/* O prazo que ja chegou puxa para Hoje, menos no Um dia, talvez (ali o prazo fica guardado e nao cobra) e menos na tarefa
   que ele planejou para depois: Fazer no dia, estrela ou lembrete num dia que ainda nao chegou (pedido de 15/12/2026). Essa
   sai do Hoje e espera na aba Vencidos das Acoes. A mesma regra mora em Agenda.paraHoje (Java). */
const prazoPuxaParaHoje = (i, agoraMs) => i.lista !== "umdia" && !!diaDoPrazo(i) && diaDoPrazo(i) <= diaDeAgora(agoraMs) &&
  !planejadaParaDepois(i, diaDeAgora(agoraMs));
const venceHoje = (i, agoraMs) => !i.feitoEm && prazoPuxaParaHoje(i, agoraMs);
const URGENCIA_POR_DIA = [150, 100, 60, 40, 35, 30, 25, 20];
function urgenciaDoPrazo(i, agoraMs) {
  const d = diasAtePrazo(i, agoraMs);
  if (d === null) return 0;
  if (prazoVencido(i, agoraMs)) return 200;
  if (d < 8) return URGENCIA_POR_DIA[d];
  return d <= 14 ? 10 : 0;
}
/* O sapo nao entra nos pontos: ele vai na frente em ordenarPorPontos. */
function pontosDeDecolagem(i, agoraMs) {
  const hoje = diaDeAgora(agoraMs), semPrazo = !diaDoPrazo(i), semMilhas = !i.milhas;
  let p = baseDasMilhas(milhasDe(i)) * pesoDaRota(rotaDoItem(i)) * 10 + urgenciaDoPrazo(i, agoraMs);
  if (ehDeHoje(i)) p += 50;
  if (i.quando && String(i.quando).slice(0, 10) <= hoje) p += 60;
  if (i.plano) p += 5;
  if (semMilhas && semPrazo && i.urgente && i.importante) p += 40;
  if (semMilhas && i.importante) p += 20;
  if (semPrazo && i.urgente) p += 15;
  return p;
}
/* Sapo primeiro, depois os pontos (maior antes), depois o mais antigo. */
function ordenarPorPontos(lista, agoraMs) {
  const pts = new Map(lista.map(i => [i, pontosDeDecolagem(i, agoraMs)]));
  return [...lista].sort((a, b) => (!!b.sapo - !!a.sapo) || (pts.get(b) - pts.get(a)) || (a.criado - b.criado));
}

/* ---------- A torre: o que vence agora vem antes de qualquer outra coisa ---------- */
/* Vence agora: tarefa aberta com prazo de hoje ou atrasado, ou com lembrete de hoje (ou antes) cuja hora ja passou. */
function venceAgora(i, agoraMs) {
  if (!i || i.feitoEm) return false;
  if (venceHoje(i, agoraMs)) return true;
  return !!i.quando && String(i.quando).slice(0, 10) === diaDeAgora(agoraMs) && msDoQuando(i.quando) <= agoraMs;  // so o lembrete de hoje (o desenho)
}
/* O momento mais antigo que cobra a tarefa: o prazo ou o lembrete, o que vier primeiro. */
function desdeQuandoVence(i) {
  const ms = [diaDoPrazo(i) ? msDoQuando(i.prazo) : -1, i.quando ? msDoQuando(i.quando) : -1].filter(m => m >= 0);
  return ms.length ? Math.min(...ms) : Infinity;
}
/* Primeiro o que vence agora (o mais atrasado antes); depois o resto, na ordem do ordenarPorPontos. */
function ordenarParaATorre(lista, agoraMs) {
  const base = ordenarPorPontos(lista, agoraMs), vence = base.filter(i => venceAgora(i, agoraMs));
  vence.sort((a, b) => desdeQuandoVence(a) - desdeQuandoVence(b));  // sort estavel: empate fica nos pontos
  return [...vence, ...base.filter(i => !venceAgora(i, agoraMs))];
}
/* Com local escolhido, cabem as tarefas dele e as sem local; local apagado vale como sem local. Local vazio deixa passar tudo. */
const cabeNoLocal = (i, local) => { const l = lugaresVivos(i); return !local || !l.length || l.includes(local); };

/* ---------- A matriz: onde cada tarefa cai, e o que gravar quando ela e solta em outro quadrante ---------- */
/* Importante: milhas valida manda (so 500 e importante); sem milhas valida, vale o booleano antigo. */
const ehImportante = i => (MILHAS.includes(i.milhas) ? i.milhas === 500 : !!i.importante);
/* Urgente pelo lembrete: o lembrete e de hoje ou de antes e a tarefa segue aberta. */
const urgentePeloLembrete = (i, agoraMs) => !!i.quando && !i.feitoEm && String(i.quando).slice(0, 10) <= diaDeAgora(agoraMs);
/* Urgente: prazo a ate 2 dias (ou vencido); sem prazo, o booleano antigo; ou o lembrete de hoje. */
function ehUrgente(i, agoraMs) {
  const porPrazo = diaDoPrazo(i) ? diasAtePrazo(i, agoraMs) <= 2 : !!i.urgente;
  return porPrazo || urgentePeloLembrete(i, agoraMs);
}
/* q1 urgente e importante, q2 so importante, q3 so urgente, q4 nenhum. */
function quadranteDe(i, agoraMs) {
  const u = ehUrgente(i, agoraMs), im = ehImportante(i);
  return u ? (im ? "q1" : "q3") : (im ? "q2" : "q4");
}
const diaMais = (agoraMs, n) => { const d = new Date(agoraMs); d.setDate(d.getDate() + n); return diaISO(d); };
/* Soltar `i` no quadrante `para`. Devolve os campos a gravar, ou { recusa } (o lembrete segura a urgencia),
   ou { perguntarPrazo } (a folha pergunta o prazo e grava { prazo, urgente:false }). So o eixo que mudou e escrito; nunca `quando`. */
function mudancaAoSoltar(i, para, agoraMs) {
  const querU = para === "q1" || para === "q3", querI = para === "q1" || para === "q2";
  const virouU = querU !== ehUrgente(i, agoraMs), virouI = querI !== ehImportante(i);
  const campos = {};
  if (virouI) Object.assign(campos, querI ? { milhas: 500, importante: false } : { milhas: 250, importante: false });
  if (virouU && querU) Object.assign(campos, { prazo: diaMais(agoraMs, 1), urgente: false });
  if (virouU && !querU) {
    if (urgentePeloLembrete(i, agoraMs)) {
      const hora = String(i.quando).slice(11, 16);
      return { recusa: "Urgente pelo lembrete de " + dataCurta(i.quando) + (hora ? " às " + hora : "") + ". Mude o lembrete na ficha" };
    }
    campos.perguntarPrazo = diaMais(agoraMs, 7);
  }
  return campos;
}
