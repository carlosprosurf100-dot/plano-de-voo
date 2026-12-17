---
tipo: registro
assunto: Plano de Voo 4.5 — decisões tomadas durante a construção
data: 2026-12-17
---

# Plano de Voo 4.5 — decisões tomadas durante a construção

A 4.5 trouxe o **Mapa**, uma parte nova em Planos que mostra tudo o que está no ar numa árvore recuada: Torre, rotas, planos com as bolinhas de progresso e o avião, escalas, conexões, tarefas e passos, além do Pátio (tarefas fora de plano) e dos Pousados. A ficha da tarefa ganhou três coisas: o caminho no topo (Rota › Plano › Escala), a lista de ligações e o botão "Ver no mapa", que também aparece na tela do plano.

Na construção, entre 16 e 17/12/2026, tomei as decisões abaixo sem chamar o Carlos. Estão na ordem em que foram tomadas, cada uma com o custo se estiver errada. Para discordar de alguma, basta pedir a mudança pelo número.

## Decisões

1. **Você não foi chamado para revisar o plano de construção.** Você aprovou o desenho, e o método é o mesmo da 4.4: um construtor e um revisor por etapa, mais uma revisão final do conjunto. Se errei: um detalhe que você mudaria só aparece na entrega.
2. **O Pátio e os Pousados só aparecem quando têm alguma coisa.** As rotas aparecem sempre, mesmo vazias ("nenhum plano no ar"). Se errei: duas linhas vazias a mais.
3. **O número do Pátio na Torre conta também as tarefas do grupo "Plano apagado"** (tarefas cujo plano foi apagado em outro aparelho). Elas estão no Pátio, então entram na conta. Se errei: é só o número.
4. **As Anotações também têm "Ver no mapa".** Elas moram no Pátio do Mapa e precisavam de um caminho até lá. Se errei: um botão a menos.
5. **O recuo de cada nível ficou menor (10 px) e vai até 9 níveis.** Antes eram 14 px até 5 níveis. No formato real dos seus planos (rota › plano › escala › conexão › escala › tarefa › passo), com 5 níveis o passo ficava no mesmo recuo da tarefa-mãe e não dava para distinguir um do outro. Mesmo com 9 níveis, sobram cerca de 238 px de linha num celular de 360 px. Se errei: são dois números.
6. **Um plano sem escalas mostra os voos que chegam nele direto embaixo, sem o grupo "Destino".** É o caso dos destinos finais: o grupo "Destino" só custava um nível e um toque a mais. Planos com escalas continuam com o grupo "Destino" no fim. Se errei: um grupo volta.
7. **A rota do caminho na ficha é a rota do plano mais alto da cadeia**, e não a do plano da tarefa. Tocar nela abre o Mapa filtrado na rota em que a tarefa de fato aparece. Se errei: tocar na rota pode abrir um Mapa em que a tarefa não está.
8. **As setas "›" dizem "Ir para o plano X", "Ir para a tarefa X" ou "Ir para a lista X" para o leitor de tela** (o programa que lê a tela em voz alta). O botão do galho continua dizendo "Abrir X" ou "Fechar X". Antes, os dois botões de uma mesma linha tinham o mesmo nome. Se errei: é texto.
9. **O "Ver no mapa" fica no topo da ficha, sempre visível, logo abaixo do campo "Lista".** Foi decisão sua em 17/12/2026 ("põe o botão sempre visível"). Ele aparece uma vez só, e não aparece em tarefa concluída, no Lixo nem em item guardado num plano, porque esses nunca estão no Mapa. Se errei: o botão aparece onde não leva a lugar nenhum.
10. **"Ver no mapa" numa coisa que não está no Mapa avisa "Isto não está no mapa" sem fechar a ficha.** É o caso de uma tarefa de rascunho, por exemplo. Se errei: nada se perde, a ficha continua aberta.
11. **"Fechar tudo" fecha também as rotas.** Por padrão, as rotas abrem e o resto fica fechado. Se errei: um toque por rota para reabrir.

## Ficou para depois

O que você pode notar:

- **Num passo de tarefa, o link para a tarefa-mãe aparece duas vezes:** em "Passo de" (como já era) e na lista de Ligações (como o desenho pede).
- **O caminho da ficha segue o primeiro plano em que o plano da tarefa chega.** Se esse primeiro for um rascunho ou já tiver pousado, o caminho e o Mapa podem mostrar galhos diferentes.
- **O voltar do Android depois do "Ver no mapa" não volta para a ficha.** É o mesmo comportamento das outras abas do app.
- **Com nome comprido, o caminho no topo da ficha pode ocupar várias linhas no celular.**
- **Se o aparelho não deixar guardar** (memória cheia, por exemplo), o que está aberto ou fechado no Mapa vale só enquanto a página está aberta.
- **No Mapa, a linha da tarefa acende por 2 s depois do "Ver no mapa".** Isso só foi conferido com o banco de teste; com o seu banco de verdade, vale olhar uma vez.
