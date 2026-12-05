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
const venceHoje = (i, agoraMs) => !i.feitoEm && !!diaDoPrazo(i) && diaDoPrazo(i) <= diaDeAgora(agoraMs);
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
