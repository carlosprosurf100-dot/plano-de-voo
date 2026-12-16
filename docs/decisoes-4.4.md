---
tipo: registro
assunto: Plano de Voo 4.4 — decisões tomadas durante a construção
data: 2026-12-16
---

# Plano de Voo 4.4 — decisões tomadas durante a construção

A 4.4 trocou o rosa pelo violeta e deixou o app mais "futurista": grade fina no fundo, brilho no topo, bordas violeta finas e degradê nos botões principais. Ela também trouxe a faixa "sem horário" da Agenda, que agora se recolhe. Na construção, em 16/12/2026, tomei as decisões abaixo sem chamar o Carlos. Estão na ordem em que foram tomadas, cada uma com o custo se estiver errada. Para discordar de alguma, basta pedir a mudança pelo número.

## Decisões

1. **O ícone do atalho do PC muda na hora da entrega, junto com o site, e não antes.** Se errei: um comando a mais.
2. **Você não foi chamado para revisar o plano de construção.** Você aprovou o desenho, e o método (um construtor e um revisor por etapa, mais uma revisão final do conjunto) é o mesmo desde a 4.0. Se errei: um detalhe que você mudaria só aparece na entrega.
3. **As linhas finas da grade do fundo contam como textura, não como fundo do texto.** A regra é que todo texto tenha contraste de pelo menos 4,5 para 1 (o mínimo para ler sem esforço). O fundo de verdade (página mais brilho) cumpre a regra em todo lugar. Só nos poucos pontos em que uma linha de 1 px cruza uma letra, perto do topo e no tema claro, o contraste cai para cerca de 4,3. Para cumprir a regra até nesses pontos, a grade teria de quase sumir no tema claro. Se errei: etiquetas azuis, amarelas, verdes e vermelhas logo abaixo do topo ficam um pouco menos nítidas nesses pixels; é um número para baixar.
4. **No PC, a grade rola junto com a página; no celular, ela fica parada.** A grade parada no PC deixava todas as letras das telas que rolam um pouco borradas: o navegador deixa de usar o ClearType (o recurso que afia as letras na tela do computador). No seu PC isso pesa mais, porque a tela é Full HD em 100%. Se errei: no PC a grade se move com a página. A volta é uma linha.
5. **A borda violeta fina fica só nos cartões e nas seções.** Ela não entra nas linhas das listas nem em painéis menores (ajustes, matriz, processos). Assim as listas do dia continuam calmas. Se errei: alguns painéis ficam um pouco mais simples que os cartões; é uma lista de nomes a aumentar.
6. **A faixa recolhida da Agenda entrou na 4.4.** Assim você instala um app novo só uma vez, e não duas. Se errei: a 4.4 saiu cerca de uma hora mais tarde.
7. **A faixa da Agenda não tem a setinha no canto.** A coluna das horas tem 26 px e não cabe um toque de 44 px (o tamanho mínimo para o dedo acertar). Por isso a faixa abre pelo "+N" e recolhe por um "▴" no fim de cada dia que tem 3 itens ou mais. Se errei: você procura a setinha do Google. Alargar a coluna das horas faria a semana passar da largura do celular.
8. **O brilho lilás do topo ficou um pouco mais fraco no tema claro** (de 10% para 8,5%). Com 10%, os textos coloridos logo abaixo do topo ficavam em 4,42 para 1, abaixo do mínimo. O desenho aprovado manda ajustar pelo menor passo que cumpre a regra, e foi o que fiz. Se errei: o topo brilha um pouco menos que nas fotos que você escolheu; é um número.
9. **O cartão do céu, no tema escuro, ganhou uma linha fina violeta desenhada por dentro, e não uma borda.** Sem a linha, ele se misturava com o fundo da página. Uma borda comum mostraria uma beirada de cor errada nas variações de manhã, tarde e noite. Se errei: nada que se veja.

## Ficou para depois

O que você pode notar:

- Na Matriz, os títulos do quadrante 1 (violeta) e do quadrante 2 (azul) ficaram mais parecidos do que eram com o rosa. O nome e a posição continuam separando os dois.
- O Ditado (o programa de voz do PC) continua rosa até a entrega dele, que está em construção à parte.
- A linha do "agora" da Agenda some quando passa por cima de um vencimento; isso já acontecia antes da 4.4.

Para quem mexer no código:

- A grade e o brilho estão escritos em dois lugares (o fundo e o topo), e o tamanho da célula de 26 px depende da coluna de abas de 108 px no computador. Nenhum teste amarra os dois.
- Uma pequena função que acompanha a rolagem (para o topo acompanhar a grade no PC) também roda no celular, onde não faz nada.
- A conferência automática de contraste não enxerga o brilho nem a grade do fundo. Um teste de conta (brilho sobre a página) segura o pior caso no tema claro.
- A animação de milhas voando, as cores de arrastar e mais três detalhes passageiros não têm tela de teste no navegador; as cores deles passam na conta.
- O ícone do PC (`plano-de-voo.ico`) não tem conferência automática.
