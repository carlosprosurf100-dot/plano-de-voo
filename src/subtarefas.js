/* Passos dentro de uma tarefa: item.subtarefas = [{id, texto, feito: ms|null}].
   ("passo" de plano de voo e outra coisa: lista "passo".) Regras puras: devolvem copias, nunca mexem no item recebido. */

const novaSubtarefa = texto => ({ id: novoId(), texto: String(texto).trim(), feito: null });

const subtarefasDe = it => (it && Array.isArray(it.subtarefas) ? it.subtarefas : []);

/* Marca ou desmarca um passo. Marcar o ultimo aberto conclui a tarefa; desmarcar um passo de tarefa concluida reabre. */
function marcarSubtarefa(it, subId, feito, agoraMs) {
  const antes = subtarefasDe(it);
  const feitoEm = it && it.feitoEm ? it.feitoEm : null;
  const alvo = antes.find(s => s.id === subId);
  if (!alvo) return { subtarefas: antes.map(s => Object.assign({}, s)), feitoEm, concluiu: false, reabriu: false };
  const subtarefas = antes.map(s => s.id === subId ? Object.assign({}, s, { feito: feito ? agoraMs : null }) : Object.assign({}, s));
  if (feito) {
    const concluiu = alvo.feito == null && !feitoEm && subtarefas.every(s => s.feito != null);
    return { subtarefas, feitoEm: concluiu ? agoraMs : feitoEm, concluiu, reabriu: false };
  }
  const reabriu = !!feitoEm;
  return { subtarefas, feitoEm: null, concluiu: false, reabriu };
}

/* Tirar um passo nunca conclui a tarefa, nem se era o unico aberto. */
const tirarSubtarefa = (it, subId) => subtarefasDe(it).filter(s => s.id !== subId).map(s => Object.assign({}, s));

/* "2/5": passos feitos / total. Vazio quando nao ha passos. */
function contagemDeSubtarefas(it) {
  const l = subtarefasDe(it);
  return l.length ? l.filter(s => s.feito != null).length + "/" + l.length : "";
}
