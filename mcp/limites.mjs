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
      `acima do limite por pedido: pediram para criar ${criadas} tarefas e o maximo por pedido e ${LIMITES.criadasPorPedido}. Nada foi feito; divida em pedidos menores.`
    );
  }
  if (lixo > LIMITES.lixoPorPedido) {
    throw new Error(
      `acima do limite por pedido: pediram para mandar ${lixo} tarefas para o lixo e o maximo por pedido e ${LIMITES.lixoPorPedido}. Nada foi feito; divida em pedidos menores.`
    );
  }
}

// linhas: historico de origem ia-mcp na ultima hora. `lista` guarda [antes, depois].
export function contarUltimaHora(linhas) {
  let lixo = 0;
  for (const l of linhas) {
    const lista = l?.campos?.lista;
    if (Array.isArray(lista) && lista[1] === "lixo") lixo++;
  }
  return { mudancas: linhas.length, lixo };
}

export function conferirLimiteDaHora(contagem, pedido) {
  const mudancas = contagem.mudancas + (pedido.mudancas || 0);
  const lixo = contagem.lixo + (pedido.lixo || 0);
  if (mudancas > LIMITES.mudancasPorHora) {
    throw new Error(
      `acima do limite por hora: na ultima hora ja houve ${contagem.mudancas} mudancas e este pedido faria mais ${pedido.mudancas || 0} (total ${mudancas}); o maximo e ${LIMITES.mudancasPorHora} por hora. Nada foi feito; espere ou avise o dono.`
    );
  }
  if (lixo > LIMITES.lixoPorHora) {
    throw new Error(
      `acima do limite por hora: na ultima hora ja foram ${contagem.lixo} tarefas para o lixo e este pedido mandaria mais ${pedido.lixo || 0} (total ${lixo}); o maximo e ${LIMITES.lixoPorHora} no lixo por hora. Nada foi feito; espere ou avise o dono.`
    );
  }
}
