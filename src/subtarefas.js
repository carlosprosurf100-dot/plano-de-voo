/* Os passos antigos de uma tarefa: item.subtarefas = [{id, texto, feito: ms|null, nota?, fotos?}], de antes do 4.3.
   Desde o 4.3 cada passo e uma tarefa (passos.js): este arquivo so LE os dados velhos (a conversao, a busca, o registro e
   a ficha de uma tarefa arquivada mostram o que ficou). Nada aqui cria nem muda passo antigo.
   ("passo" de plano de voo e outra coisa: lista "passo".) */

const subtarefasDe = it => (it && Array.isArray(it.subtarefas) ? it.subtarefas : []);

/* "2/5": passos feitos / total. Vazio quando nao ha passos. */
function contagemDeSubtarefas(it) {
  const l = subtarefasDe(it);
  return l.length ? l.filter(s => s.feito != null).length + "/" + l.length : "";
}
