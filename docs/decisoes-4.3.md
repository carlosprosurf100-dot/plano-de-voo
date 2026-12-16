---
tipo: registro
assunto: Plano de Voo 4.3 — decisões tomadas durante a construção
data: 2026-12-16
---

# Plano de Voo 4.3 — decisões tomadas durante a construção

A 4.3 trouxe a Agenda, a tela Progresso e os passos que viram tarefas. Durante a construção (15 e 16/12/2026) tomei as decisões abaixo sem chamar o Carlos. Estão na ordem em que foram tomadas, cada uma com o custo se estiver errada. Quem discordar de alguma pede a mudança pelo número.

Palavras usadas aqui:

- **Mãe:** a tarefa que tem passos.
- **Passo da vez:** o primeiro passo ainda aberto de uma mãe.
- **Acerto:** a conferência que o app faz sozinho para manter a regra "a mãe está concluída quando todos os passos estão".

## Decisões

### Antes de começar

1. **Construção em duas etapas ficou com um intervalo sem entrega.** A regra do "o que é de hoje" mudou primeiro no site e só na etapa seguinte no celular. Aceitei porque nada foi entregue entre as duas. Se errei: nada.
2. **A tela de passos antiga ficou vazia entre duas etapas internas.** Mesmo motivo, mesmo custo: nada.
3. **Os nomes das funções foram fixados no plano**, para as etapas se encaixarem. Se errei: nada.
4. **Método de construção: um construtor e um revisor por etapa, e uma revisão final do conjunto.** É o que você escolheu desde a 4.0. Se errei: gastou mais processamento do que fazer tudo de uma vez.
5. **Os passos antigos são convertidos pelo próprio app, na primeira abertura da 4.3,** e não por um comando direto no banco. Assim a conversão passa pelo mesmo caminho seguro de qualquer gravação e pode rodar duas vezes sem duplicar. Se errei: a conversão acontece no primeiro aparelho que abrir a 4.3, e não na hora da entrega.
6. **O passo não guarda o plano dele: herda o da mãe.** Assim o progresso dos planos, as escalas e a "vez" continuam como estavam. Se errei: os passos não aparecem dentro das telas de plano.

### Passos viram tarefas

7. **Aceitei quatro escolhas do construtor:** um nome de função trocado, a conversão só de tarefas abertas, a espera por uma leitura recente do banco antes de converter, e a função do acerto. Se errei: nada.
8. **Quatro regras que acrescentei:**
   - o passo concluído hoje aparece em "Feitas";
   - concluir o último passo conclui a mãe na hora;
   - concluir a mãe conclui os passos abertos, e reabrir a mãe reabre o último passo concluído;
   - o passo da vez herda o grupo "Vence hoje" da mãe.

   Se errei: comportamentos a desfazer em poucas linhas.
9. **Tarefa aberta com todos os passos antigos já feitos não é convertida.** No seu banco não havia nenhuma em 15/12. Se errei: nada.
10. **Um celular ainda na 4.2 pode gravar de volta um passo antigo.** Aceitei como risco da troca de versão; por isso o pedido de atualizar PC e celular juntos. Se errei: uma edição feita num passo antigo, na 4.2, se perde.
11. **Passo concluído continua junto da mãe enquanto ela está aberta.** Assim a contagem "1/3" não encolhe no dia seguinte. Se errei: alguns itens concluídos ficam um tempo a mais na lista interna.
12. **Mandar para o lixo o último passo aberto conclui a mãe na hora, com aviso e "Desfazer".** Sem isso ela fecharia sozinha depois, com data antiga e sem comemoração. Se errei: ao reorganizar passos você vê a tarefa fechar; o Desfazer resolve.
13. **A mãe que vai para o lixo leva os passos abertos, e restaurá-la traz os passos de volta.** Sem isso os passos ficariam soltos como tarefas. Se errei: um campo a mais guardado.
14. **Vencidos, "Montar o dia" e Amanhã mostram o passo da vez no lugar da mãe, como o Hoje. A Semana continua mostrando a mãe.** Se errei: uma pequena diferença entre a Semana e as outras telas.
15. **Aceitei seis pontos do construtor:**
    - passo não tem passo dentro;
    - a torre mostra o passo da vez e os passos com data de hoje;
    - links de passos antigos abrem a ficha;
    - só links seguros (https);
    - um texto de ajuda que ficou sem uso;
    - o formato de fim de linha dos arquivos.

    Se errei: nada.
16. **As milhas ficaram para a etapa seguinte:** a mãe não conta milhas próprias, e o Progresso lê também as tarefas já arquivadas. Se errei: nada.
17. **Aceitei cinco limites da função Restaurar,** todos recuperáveis: restaurar fora da Memória pode não trazer passos do lixo que ainda não foram carregados; o passo restaurado volta para Próximas; entre outros. Se errei: uma mãe restaurada pode vir sem um passo, ou com um passo feito a mais na contagem.
18. **Restaurar um passo reabre a mãe arquivada com todos os passos dela,** em vez de soltar o passo. Se errei: uma mãe volta às listas quando você queria só o passo.

### Milhas e Progresso

19. **O contador antigo de milhas do plano mudou de nome por dentro;** o comportamento é o mesmo. Se errei: nada.

### Agenda

20. **Aceitei sete escolhas do construtor para a Agenda:**
    - quando dois compromissos se sobrepõem, o dia alarga e a semana rola para o lado;
    - a estrela de hoje conta como tarefa do dia;
    - o que tem hora não se repete na faixa "dia inteiro";
    - passos de plano não aparecem;
    - o bloco e a estrela da mãe vão para o passo da vez;
    - tarefa de um bloco que foi apagado aparece sem hora;
    - a linha do "agora" só anda quando a tela é redesenhada.

    Se errei: pequeno ajuste de layout.
21. **O passo da vez sumia quando a mãe tinha hora marcada no próprio dia.** O revisor classificou como detalhe; tratei como erro e mandei corrigir. Se errei: algumas linhas a mais.
22. **O botão "Blocos" não aparece na visão de Mês,** porque ali ele não mudava nada. Se errei: nada.

### Revisão final e entrega

23. **A rodada de correções levou o erro sério, três proteções de dados e cinco ajustes pequenos.** Todos mexem nos seus dados ou no que você lê. Se errei: uma rodada um pouco maior.
24. **Deixei quatro pontos para depois;** estão na lista "Ficou para depois", abaixo. Se errei: pequenas diferenças que você pode notar.
25. **A assinatura dos registros de código** passou a citar o modelo que está escrevendo. Se errei: nada.
26. **Um registro feito por outro modelo manteve a assinatura dele,** porque foi ele que escreveu. Se errei: nada.
27. **A tarefa que virou plano fica com os 7 passos antigos só para ler.** A 4.2 já escondia esses passos. Por isso a conversão é de 16 passos em 5 tarefas, e não de 23 em 6 como estava no desenho. Se errei: você redigita até 6 passos como passos do plano.
28. **Fiz uma segunda correção, pequena, depois da rodada única prevista.** A primeira correção tinha criado um caso em que um passo trazido de volta era concluído sozinho. Se errei: meia hora a mais.
29. **Regra dessa segunda correção:** passo em que você mexeu depois de a mãe ser concluída faz a mãe reabrir. Se errei: uma mãe concluída num celular 4.2 sem internet pode reabrir quando sincronizar; você conclui de novo.
30. **Deixei como está um caso raro com dois aparelhos abertos ao mesmo tempo:** um passo mandado para o lixo pode voltar como tarefa concluída. Precisa de o outro aparelho ter lido o banco nos 30 segundos anteriores. Se errei: você apaga o passo de novo.
31. **Mandar o último passo aberto para Anotações conclui a mãe sem aviso,** com a data do último passo feito. É coerente (todos os passos de verdade estão feitos) e trazer o passo de volta a reabre. Se errei: uma tarefa sai das listas sem comemoração; ela está em Concluídos.
32. **Juntei a 4.3 à linha principal do código e entreguei (site e instalador) sem perguntar a forma de juntar.** O desenho aprovado já previa a entrega, e as versões 4.0 a 4.2 foram fechadas assim. Se errei: desfaz-se voltando a linha principal para a 4.2 e republicando o site.

## Ficou para depois

Nada aqui perde dado. São diferenças pequenas e casos raros, anotados para uma próxima versão.

### O que você pode notar

- **Dois totais de milhas do plano:** a tela do plano e o Progresso podem mostrar números diferentes.
- **Semana:** conta a mãe e também os passos dela que têm data.
- **Agenda:** um passo concluído hoje, sem data, não aparece.
- **Agenda:** lembrete e bloco se distinguem só pela cor.
- **Fim de bloco:** ainda lista a mãe que tem passo aberto; o passo da vez não herda o bloco dela no Hoje.
- **Etiqueta "Passo de":** um filho que foi para Anotações ou para um plano ainda mostra a etiqueta.
- **Milhas na ficha de uma mãe arquivada:** ainda aparecem os botões de milhas.
- **Ajuda do Progresso:** falta dizer que os valores 50 e 250 valem só para tarefa sem milhas marcadas.
- **Contagem "n/m" curta:** se uma mãe concluída ainda tinha passo aberto e reabre, os passos já feitos dela podem ter sido arquivados.

### Por dentro (para quem for mexer no código)

- A triagem e a repetição mandam itens para o lixo sem levar os passos (`triagem.js:201`, `recorrencia.js:228`).
- `fechaAMae` aceita mãe que virou anotação: mandar para o lixo o último passo dela a conclui (`ficha.js:695`).
- Passos feitos de uma anotação ficam para sempre nas listas ativas e contam para o limite de 1.000 linhas da leitura.
- Com mais de 1.000 tarefas ativas, nem a conversão nem o acerto rodam, e nada avisa (hoje são 151).
- Relógios diferentes entre aparelhos podem inverter a comparação de "quem mexeu por último".
- `progressoDoPeriodo` monta a lista de mães só com as concluídas; Concluídos e Equilíbrio usam todas.
- Três versões do mesmo filtro "mãe com passo aberto" (`acSemMaes`, `trocarMaesPelaVez`, `missaoAgora`).
- `maeDe` no site enxerga mães em listas de plano; o widget só recebe as listas ativas.
- `milhasVoadas` é recalculada mais vezes do que precisa (`ficha.js:636`, `revisao.js:119`, `telas-memoria.js:146`).
- Comentário velho acima de `sequenciaVigente` (`telas-hoje.js:90`).
- Falta teste da virada de semana no horário de verão.
- Ícones dos botões do Hoje sem teste entre 440 e 485 px de largura.
- O roteiro `caminho.py` falha se a execução atravessa a meia-noite (os exemplos fixam o "hoje" quando são criados, `dados.js:137`).
