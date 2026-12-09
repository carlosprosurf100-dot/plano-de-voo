# Plano de Voo

Organizador pessoal no método GTD (caixa de entrada, hoje, próximas ações, planos de trás para
frente, um plano dentro do outro), com os mesmos dados no site, no app Android e no PC. Um usuário só.

- **Site:** https://carlosprosurf100-dot.github.io/plano-de-voo/
- **App Android:** a mesma página dentro do Capacitor, com lembretes, avisos insistentes, atalhos,
  widget e o ícone "Caixa de entrada" (que também recebe o Compartilhar).
- **PC:** o Ditado (outro projeto, fora deste repositório) grava direto no banco e mostra os avisos
  no botão "+" (sininho ou sirene, sem som).
- **Banco:** Supabase. Cada linha tem dono (RLS); login por código de e-mail; cadastro fechado.

**Este repositório é público.** Segredos ficam só em `.env.local` e `.chaves/`; as cópias do banco, em
`.backup/`. Os três estão fora do git. A chave em `src/config.js` é pública por desenho. **Perder
`.chaves/plano-de-voo.jks` ou a senha dela impede atualizar o app sem desinstalar.**

## Como mexer

1. Edite os arquivos em `src/`.
2. `node --test "testes/*.test.mjs"` (com o padrão entre aspas, e não só a pasta).
3. `python montar.py` gera `dist/` (site e prévia) e `dist-app/` (o que vai dentro do app). Para
   conferir: `node --check dist/app.js` e abra `dist/previa.html` (modo local, com exemplos).
   No Edge escondido, só com os exemplos: `python testes/navegador/caminho.py` faz o caminho inteiro,
   com cliques de verdade; `python testes/navegador/ver.py conferir` passa por todas as telas em três
   larguras (e `ver.py fotos 390 plano,hoje` fotografa).
4. Site: `python publicar_site.py` (publica o que está em `dist/`).
5. App:
   - aumente o `versionCode` em `app/android/app/build.gradle`;
   - em `app`: `npx cap sync android`;
   - em `app/android`, com o `JAVA_HOME` no JDK 21: `./gradlew.bat testDebugUnitTest assembleRelease --no-daemon`
     (sem `--no-daemon`, um arquivo de teste pode ficar preso e falhar sem rodar nada);
   - o APK sai em `app/build/outputs/apk/release/`.

### Mudar o banco

**Primeiro o banco, depois o site e o app.** A página nova com o banco antigo perderia edições, porque
o banco as recusaria de vez.

1. `python supabase/testar_juncao.py` aplica `esquema.sql` e prova as regras dentro de uma transação que
   **sempre se desfaz**.
2. `python supabase/copiar_banco.py` faz a cópia de segurança e confere a contagem.
3. `python supabase/conferir.py --esquema` aplica tudo ou nada e prova que estranhos não chegam aos
   dados. `--aplicar` também regrava a configuração do login.
4. `python supabase/copiar_banco.py --comparar ARQUIVO` mostra se algo da cópia mudou.

## Onde está cada coisa

| Arquivo | O que tem |
|---|---|
| `src/dados.js` | Modelo (item, plano), as três datas (`hoje`, `dia`, `quando`), exemplos |
| `src/avisos.js` | Regras dos avisos: tipos, marcas, juntar versões, adiar, o que pode parar |
| `src/planos.js` | Regras dos planos, sem tela nem banco: progresso, vez da escala, círculos, decolar, item ↔ plano, passo ↔ tarefa |
| `src/tipos-padrao.json` | Tipos de aviso de fábrica: **um arquivo só**, usado pela página e pelo app; o Ditado tem uma cópia |
| `src/nuvem.js` | Banco na nuvem: fila sem internet, ao vivo, cache; e o banco local da prévia |
| `src/nativo.js` | Ponte com o app Android: alarmes, avisos tocando, respostas, links; e o `#item=<id>` com que o aviso do PC (Ditado) abre a tarefa no site |
| `src/rotas.js` | Rotas (áreas da vida): de fábrica, trocadas ou apagadas pelo `cfg`; herança pela cadeia "chega"; milhas |
| `src/fila.js` | Prazo, urgência, `pontosDeDecolagem`, ordem, quadrante da matriz e regras de soltar |
| `src/grade.js` | Grade semanal de horários livres, tempo livre e congestionamento; id e dono de cada bloco (`noBloco`), mover tarefa de bloco, blocos que terminam |
| `src/subtarefas.js` | Regras puras dos passos de uma tarefa (`subtarefas` no `dados` do item): marcar, tirar, editar, mudar a ordem, fotos e `nota` de cada passo; a folha do Passo mora em `src/folhas.js` |
| `src/recorrencia.js` | Ações que se repetem (todo dia, dias da semana, todo mês): regras do calendário, datas de cada ocorrência e a geração (`gerarOcorrencias`). A série mora em `cfg["serie.<id>"]`; cada ocorrência é um item comum com `serie: { id, data }` e id `r-<série>-AAAAMMDD`, criado só por `Banco.criarItem`. O gerador só grava o avanço em `cfg["gerada.<id>"]`, nunca a série, e na nuvem só gera logo depois de ler o banco |
| `src/agora.js` | Folhas Agora, Quando, Fim de bloco e Tempo! |
| `src/hangar.js` | Hangar (árvore por rota e subcategoria), folhas de rota e subcategoria, editor da grade, folha do congestionamento |
| `src/arrastar.js` | Arrastar com eventos de ponteiro, para a matriz e o "Mudar ordem" |
| `src/telas.js`, `src/folhas.js` | Telas e painéis (o "+", ficha, triagem, revisão…) |
| `src/agente-ia.js` | Tarefas para agente de IA (campo `ia` no item, sem lista nova): regras, aba Com IA, seção da ficha, copiar pedido |
| `src/anotacoes.js` | Regras das anotações (`paraAnotacao`), árvore do Arquivo por pasta e `ACOES_ANOTACOES` |
| `src/registro.js` | Regras puras do registro: rótulos de origem e frases de cada mudança |
| `src/telas-registro.js` | Tela Registro do Arquivo, bloco Histórico da ficha e o "Como era" |
| `src/lugar.js` | Lugar de cada mudança (posição em segundo plano), id do aparelho e recado das escritas |
| `src/telas-planos.js` | Tela do plano, listas, virar tarefa, chegou a vez, ligar e apagar planos |
| `src/assistente.js` | Assistente (rascunho salvo, um plano dentro do outro) e decolagem |
| `src/telas-avisos.js` | Tipos de aviso (lista e editor), campo na tarefa e bloco "Não confirmada" |
| `src/acoes.js` | Desenho da tela, toques, partida |
| `src/entrar.js` | Tela de entrar e fotos |
| `src/visor.js` | Foto em tela cheia, com zoom. Entra no histórico: o voltar do Android fecha o visor sem ouvir o botão |
| `src/ajuda.js` | Todos os textos do "?" e os ícones |
| `src/voo.js`, `src/estilo.css` | Mapa animado e visual |
| `src/programa.js` | Lembretes com a página aberta e restos do antigo programa do Claude |
| `supabase/` | Esquema, provas e cópia de segurança |
| `app/android/` | App Android (veja abaixo) |

### App Android (`app/android/app/src/main/java/br/carlos/planodevoo/`)

| Classe | O que faz |
|---|---|
| `Sequencia`, `Tipos`, `Respostas`, `Entrada` | Regras e filas **sem nada do Android**, com teste automático |
| `Insistencia` | Sequências em andamento: cada aviso deixa o próximo armado |
| `AvisoService`, `Tocador` | Serviço curto que mostra e toca; volume de alarme e vibração |
| `Avisos`, `RespostaReceiver` | Notificações com Feito, Adiar e Visto |
| `Agenda`, `AlarmeReceiver`, `InicioReceiver` | Alarmes dos lembretes e religar o celular |
| `ConferirWorker`, `EntradaWorker` | Conferir o banco a cada 15 min; enviar as filas |
| `FimDeBlocoWorker` | Trabalho único e urgente que, quando um bloco termina, busca os dados, conta as tarefas abertas e avisa uma vez (sem rede, usa a foto que a página deixou) |
| `Nuvem`, `PlanoPlugin` | Login e banco; ponte com a página |
| `Recado` | Cabeçalhos `x-pv-origem` e `x-pv-aparelho` que o Java manda em cada escrita (o Java nunca manda lugar) |
| `EntradaActivity` | Ícone "Caixa de entrada" e Compartilhar |

## Planos, passos e rascunhos

- **Passo** (`lista: "passo"`) e **item guardado num plano** (`lista: "origem"`, com `antes` para voltar)
  são itens fora de `ATIVAS`: não tocam nem entram nas listas. Virar tarefa só muda a lista.
- **Quem chega guarda a ligação** (`chega: [{plano, escala}]`; `escala: null` = destino). Escala apagada
  vale como destino ou "sem escala", sem regravar nada. **Toda conta que anda pelos planos guarda por
  onde já passou**: dois aparelhos sem internet podem gravar um círculo.
- **O assistente edita uma cópia** (`W.p`) de um plano `rascunho` e só grava se algo mudou desde a última
  gravação (`W.base`). Leia os campos **antes** de mexer. O banco recusa, **sem dar erro**, um rascunho
  por cima de um plano que já decolou; por isso, a página lê o plano depois de enviar um rascunho.
- **Datas:** `hoje` é a estrela, `dia` é um dia marcado (não toca) e `quando` tem hora (toca). As
  estimativas (`data` do plano e da escala) só aparecem no plano. Nunca grave `quando` só com o dia.
- **Anotação** é `lista: "referencia"` e nunca guarda `hoje`, `dia`, `quando`, `prazo` nem `plano`
  (`paraAnotacao` limpa tudo isso, e também `sapo` e `bloco`).
- **Folha aberta é velha:** outro aparelho pode ter mudado o item. Busque-o de novo e grave **só o que
  ele mudou ali**.
- **Toque duplo:** quando os botões mudam de lugar, chame `botoesMudaram()`; os botões que criam,
  apagam ou mudam de passo conferem `toqueRepetido()`.

## Regras que não podem quebrar

- **Falta de informação nunca cala um aviso.** Só para com uma resposta, com dados recém-lidos do
  banco (30 s) ou com uma mudança feita no próprio aparelho que ainda não subiu.
- **As mesmas regras existem em mais de uma linguagem.** Mudou uma, mude todas:
  - juntar versões de uma tarefa: `juntarItem` (JS) e `juntar_item` (SQL);
  - aplicar respostas: `aplicarRespostaLocal` (JS), `Respostas.aplicar` (Java), `aplicar_respostas`
    (Python, no Ditado) e `juntar_item` (SQL);
  - adiar: `adiarPara` (JS e Java) e `adiar_para` (Python);
  - tipos e assinatura do aviso: `avisos.js` e `Tipos.java`;
  - contar o que é para hoje: `paraHoje` (JS) e `Agenda.paraHoje` (Java), ambos com `prazo`, que não puxa
    o que está em Um dia (`prazoPuxaParaHoje`);
  - pertencer a um bloco: `noBloco` (JS) e `Agenda.noBloco` (Java).
- **Links de ação e blocos.** O link de uma tarefa pode levar `acao` (`agora`, `quando`, `fim-timer`),
  `q` (o `quando` do lembrete, para só marcar `visto` se ainda for o mesmo) e `calar` (silenciar o aviso
  no aparelho antes de a página abrir). O id de um bloco vem sempre do `inicio` (`"h" + HHMM`, 12:00 vira
  `h1200`) e nunca é gravado na grade: a grade salva pelo app 1.5, sem `id`, continua valendo.
- **`cfg` junta por chave (`juntar_cfg`):** a página manda só as chaves que mudou; rotas e grade ficam
  uma chave cada.
- **Estado gravado antes de tocar**, com `commit()` (não `apply()`): o app pode morrer logo em seguida.
- **No app, o login é do Android** (`Nuvem.java`). A página pede o token; se os dois renovassem, um
  deslogaria o outro.
- **Nada de rede ou de espera na linha da tela** (página, Android e Ditado). Nem o envio de uma foto
  segura o salvar: ela entra no item quando terminar de subir.
- **Uma leitura pode cruzar com um envio.** O que muda na página, e o que acaba de sair da fila, passa
  por `tocar()`; sem isso, a leitura que já tinha começado traz a versão antiga de volta. Os testes
  ficam em `testes/integracao.test.mjs`.
- **O registro (`historico`) é do banco:** nenhum aparelho grava nele; só o gatilho `anotar_historico`.
- **Toda escrita da página leva `x-pv-origem`, `x-pv-aparelho` e `x-pv-lugar`**, guardados na fila
  junto com a mudança (a que sobe depois leva o lugar e o aparelho de quando foi feita).
- **O Java manda `celular-aviso`** (em `respostas`) **e `celular-captura`** (em `itens`).
- **`cfg.timer` não entra no registro.**
- **O `montar.py` recusa qualquer nome de primeiro nível repetido** (`function`, `class`, `const`, `let`,
  `var`: todos os arquivos viram um script só) e roda `node --check` no `dist/app.js` no fim.
- **`mudado` sempre aumenta** (`depoisDe`): com o relógio de outro aparelho adiantado, o banco
  recusaria a mudança sem avisar.
- O que vem do banco passa por `copia()`: os dados chegam congelados.
- Todo texto do usuário passa por `esc()`; todo controle novo tem "?" em `src/ajuda.js`.
- Tabela nova: RLS por dono, nada para `anon`. Função nova: só de gatilho, com execução revogada.
- `nativo.js` vem antes de `nuvem.js` na ordem do `montar.py`.
