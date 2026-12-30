// Travas contra mudanca em massa feita por engano pela IA.
export const LIMITES = {
  criadasPorPedido: 30,
  lixoPorPedido: 10,
  mudancasPorHora: 100,
  lixoPorHora: 20,
};

export function conferirLimiteDaChamada({ criadas = 0, lixo = 0 } = {}) {
  if (criadas > LIMITES.criadasPorPedido) {
    throw new Error(
      `acima do limite por pedido: pediram para criar ${criadas} tarefas e o máximo por pedido é ${LIMITES.criadasPorPedido}. Nada foi feito; divida em pedidos menores.`
    );
  }
  if (lixo > LIMITES.lixoPorPedido) {
    throw new Error(
      `acima do limite por pedido: pediram para mandar ${lixo} tarefas para o lixo e o máximo por pedido é ${LIMITES.lixoPorPedido}. Nada foi feito; divida em pedidos menores.`
    );
  }
}

// linhas: historico de origem ia-mcp na ultima hora. `lista` guarda [antes, depois].
export function contarUltimaHora(linhas) {
  let lixo = 0;
  for (const l of linhas) {
    const lista = l?.campos?.lista, lixoEm = l?.campos?.lixoEm;  // o pagamento vai para o lixo por lixoEm
    if ((Array.isArray(lista) && lista[1] === "lixo") || (Array.isArray(lixoEm) && lixoEm[0] == null && lixoEm[1] != null)) lixo++;
  }
  return { mudancas: linhas.length, lixo };
}

export function conferirLimiteDaHora(contagem, pedido) {
  const mudancas = contagem.mudancas + (pedido.mudancas || 0);
  const lixo = contagem.lixo + (pedido.lixo || 0);
  if (mudancas > LIMITES.mudancasPorHora) {
    throw new Error(
      `acima do limite por hora: na última hora já houve ${contagem.mudancas} mudanças e este pedido faria mais ${pedido.mudancas || 0} (total ${mudancas}); o máximo é ${LIMITES.mudancasPorHora} por hora. Nada foi feito; espere ou avise o dono.`
    );
  }
  if (lixo > LIMITES.lixoPorHora) {
    throw new Error(
      `acima do limite por hora: na última hora já foram ${contagem.lixo} tarefas para o lixo e este pedido mandaria mais ${pedido.lixo || 0} (total ${lixo}); o máximo é ${LIMITES.lixoPorHora} no lixo por hora. Nada foi feito; espere ou avise o dono.`
    );
  }
}
