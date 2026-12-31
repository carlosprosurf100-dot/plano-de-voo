# Plano de Voo

Organizador pessoal no método GTD (caixa de entrada, hoje, próximas ações, planos de trás para
frente, um plano dentro do outro, processos que você acompanha), com os mesmos dados no site, no app
Android e no PC. Um usuário por banco (veja [Outras pessoas](#outras-pessoas)).

A versão 4.0 ("cabine nova") trocou as telas e manteve o banco, as regras, o app Android e o Ditado. São
seis abas (Hoje · Entrada · Ações · Planos · Memória · Financeiro, esta desde a 5.7), a busca em tudo e os Ajustes no cabeçalho, e o "+"
para capturar de qualquer tela. No alto da Memória, das Ações e dos Planos, quando alguma aba não cabe, o "▾ Mais" abre
todas sem arrastar (desde a 5.8). Para voltar ao 3.0, veja [Voltar para o 3.0](#voltar-para-o-30).
Desde a 4.4 a cor da marca é violeta (no site, no app, nos ícones e no atalho do PC) e o visual é mais futurista.

- **Site:** https://carlosprosurf100-dot.github.io/plano-de-voo/
- **App Android:** a mesma página dentro do Capacitor, com lembretes, avisos insistentes, atalhos,
  widget e o ícone "Caixa de entrada" (que também recebe o Compartilhar: imagem, áudio, PDF, qualquer arquivo).
- **PC:** o Ditado (outro projeto, fora deste repositório) grava direto no banco e mostra os avisos
  no botão "+" (sininho ou sirene, sem som).
- **Banco:** Supabase. Cada linha tem dono (RLS); login por código de e-mail; cadastro fechado.

**Este repositório é público.** Segredos ficam só em `.env.local` e `.chaves/`; as cópias do banco, em
`.backup/`. Os três estão fora do git. A chave em `src/config.js` é pública por desenho. **Perder
`.chaves/plano-de-voo.jks` ou a senha dela impede atualizar o app sem desinstalar.**

**Atalho do iPhone (5.9).** Nos Ajustes, com a conta no banco, a parte "Atalho do iPhone" gera uma chave (mostrada uma
vez só) e ensina a montar, no app Atalhos, um atalho que guarda na caixa de entrada o link ou o texto compartilhado de
outro app. A chave só serve para guardar: não lê nem muda nada. Gerar uma nova invalida a antiga; Desligar apaga.

## Como mexer

1. Edite os arquivos em `src/`.
2. `node --test "testes/*.test.mjs"` (com o padrão entre aspas, e não só a pasta).
3. `python montar.py` gera `dist/` (site e prévia) e `dist-app/` (o que vai dentro do app), com as fontes
   em `fontes/`. Ele recusa nome repetido e roda `node --check dist/app.js` no fim. Para ver: abra
   `dist/previa.html` (modo local, com exemplos).
4. No Edge escondido, só com os exemplos (rode o `montar.py` antes, eles leem `dist/`):
   - `python testes/navegador/caminho.py`: o caminho inteiro com cliques de verdade (capturar, triar,
     fazer, concluir, processo, matriz, blocos, links);
   - `python testes/navegador/ver.py conferir` e `... conferir dark`: todas as cenas em 360, 390 e 880 px,
     procurando erro, rolagem de lado, botão cortado, alvo menor que 44 px e contraste baixo;
   - `python testes/navegador/ver.py contraste`: os textos em âmbar e os do céu do Hoje, nos dois temas;
   - `python testes/navegador/ver.py fotos 390 hoje,ficha`: uma foto por cena e todas lado a lado.
5. Site: `python publicar_site.py`. **Antes de publicar ele aplica `supabase/esquema.sql` em todos os bancos** (o do Carlos,
   o de produção, e o de cada pessoa) e prova que estão fechados; se algum estiver atrasado ou fora do ar, ele para e
   nada é publicado. Depois publica o que está em `dist/`. O esquema que vai para os bancos é o do seu
   checkout, mesmo sem commit: só publique com o `esquema.sql` já testado (`testar_juncao.py`) e com a cópia de
   segurança feita (veja "Mudar o banco").
6. App:
   - aumente o `versionCode` em `app/android/app/build.gradle` (a 4.0 é o 23);
   - em `app`: `npx cap sync android`;
   - em `app/android`, com o `JAVA_HOME` no JDK 21:
     `./gradlew.bat --init-script %LOCALAPPDATA%/pv-android/fora-do-onedrive.gradle testDebugUnitTest assembleRelease --no-daemon`.
     O `--init-script` (fora do repositório) monta fora do OneDrive, que trava os arquivos temporários; sem
     `--no-daemon`, um arquivo de teste pode ficar preso e falhar sem rodar nada;
   - o APK sai em `%LOCALAPPDATA%/pv-android/build/_app/outputs/apk/release/`. Um APK velho pode estar em
     `app/android/app/build/` (de antes desse jeito de montar): confira a data e a versão antes de enviar.

### Mudar o banco

**Primeiro o banco, depois o site e o app.** A página nova com o banco antigo perderia edições, porque
o banco as recusaria de vez.

1. `python supabase/testar_juncao.py` aplica `esquema.sql` e prova as regras dentro de uma transação que
   **sempre se desfaz**.
2. `python supabase/copiar_banco.py` faz a cópia de segurança e confere a contagem.
3. `python supabase/conferir.py --esquema` aplica tudo ou nada e prova que estranhos não chegam aos
   dados. `--aplicar` também regrava a configuração do login.
4. `python supabase/copiar_banco.py --comparar ARQUIVO` mostra se algo da cópia mudou.
5. Os bancos das outras pessoas (um por pessoa, no plano grátis do Supabase de cada uma) recebem o mesmo esquema com
   `python supabase/atualizar_bancos.py`, que também roda sozinho no começo do `publicar_site.py` (e aplica no do
   Carlos também). O `conferir.py` e o `copiar_banco.py` falam só com o banco do Carlos.

As tabelas são `itens`, `planos`, `processos`, `config`, `pagamentos`, `tipos_aviso`, `respostas` e `historico`; o
`copiar_banco.py` e o `conferir.py` conhecem todas.
A cópia de segurança (`copiar_banco.py`) deixa de fora, de propósito, a `chaves_entrada`: ela só guarda o resumo
(hash) das chaves do Atalho do iPhone, e uma chave perdida se gera de novo em Ajustes.

## Onde está cada coisa

### A página (`src/`, na ordem do `montar.py`)

O `montar.py` junta os `.js` num script só, nesta ordem: primeiro as regras, depois o núcleo e as telas,
por fim a partida (`acoes.js`).

| Arquivo | O que tem |
|---|---|
| `src/config.js` | Endereço e chave **pública** (anon) do banco **padrão** (o do Carlos); a partida usa o banco de outra pessoa quando o aparelho tem uma conexão guardada (`src/conexao.js`). Quem protege os dados é a RLS |
| `src/dados.js` | Modelo (item, plano), as três datas (`hoje`, `dia`, `quando`), o que é de hoje, guardar as concluídas, os exemplos da prévia |
| `src/avisos.js` | Regras dos avisos: tipos, marcas, juntar versões, adiar, não confirmadas, o que pode parar |
| `src/planos.js` | Regras dos planos, sem tela nem banco: progresso, vez da escala, círculos, decolar, item ↔ plano, passo ↔ tarefa, passos sem plano |
| `src/rotas.js` | Rotas (áreas da vida): de fábrica, trocadas ou apagadas pelo `cfg`; herança pela cadeia "chega"; milhas; `semAcento` |
| `src/fila.js` | Prazo, urgência, `pontosDeDecolagem`, a ordem da torre (`ordenarParaATorre`), quadrante da matriz e regras de soltar |
| `src/grade.js` | Grade semanal de blocos, rotinas com período, tempo livre e congestionamento; id e dono de cada bloco (`noBloco`), fim de bloco |
| `src/subtarefas.js` | Regras puras dos passos antigos (`subtarefas` no item), que a 4.3 converte em tarefas na primeira abertura; o que sobra dele é a conversão e a leitura do formato velho |
| `src/recorrencia.js` | Ações que se repetem (todo dia, dias da semana, todo mês). A série mora em `cfg["serie.<id>"]`; cada ocorrência é um item comum com `serie: { id, data }` e id `r-<série>-AAAAMMDD`, criado só por `Banco.criarItem`. O gerador só grava o avanço em `cfg["gerada.<id>"]` e, na nuvem, só gera logo depois de ler o banco |
| `src/anotacoes.js` | Regras das anotações (`paraAnotacao`, a pasta de cada uma, a árvore de pastas) |
| `src/registro.js` | Regras puras do registro: rótulos de origem e frases de cada mudança |
| `src/agente-ia.js` | Tarefas para um agente de IA (campo `ia` no item, sem lista nova): regras, seção da ficha, copiar pedido, Mandei |
| `src/celebracao.js` | Regras puras das celebrações: nível de cada conclusão, sequência de dias (`cfg.sequencia`), milhas do dia, a última do dia |
| `src/processos.js` | Regras puras dos processos: criar, estados, protocolos, acontecimentos, ação ligada, prazo de resposta |
| `src/pagamentos.js` | Regras puras dos pagamentos: dinheiro em centavos, datas e repetição, validação, "parece repetido", as faixas, o resumo do mês e os lembretes |
| `src/financeiros.js` | Os financeiros, grupos e categorias (na `config`), a hora em que os pagamentos tocam e o interruptor da IA |
| `src/financeiro-acoes.js` | Toda gravação de pagamento: criar, editar, Paguei/Desfazer, Lixo e as respostas dadas no celular |
| `src/importar.js` | Regras puras da importação: ler CSV e Excel (.xlsx), entender datas e valores, adivinhar as colunas e preparar as linhas |
| `src/semana.js` | Regras puras de Amanhã e Semana: o que cai em cada dia, a carga contra o tempo livre, mover para um dia |
| `src/busca.js` | Buscar em tudo (a lupa e a tecla `/`): a busca pura e a folha. As ações entram no registro pelo `acoes.js` |
| `src/ajuda.js` | Os textos do "?" de fora das telas e os ícones (`ICO`, SVG) |
| `src/nucleo.js` | O núcleo: o estado da tela `T`, o registro (`registrarTela`, `registrarAcoes`...), `desenhar` com a transição de tela, `navegar`, a pilha de folhas presa ao histórico, brinde, confirmar, campos da folha e a trava do toque duplo |
| `src/componentes.js` | As peças de tela: ficha da lista, etiquetas, pílulas, campo com "?", seção recolhível, vazio, esqueleto, anel, cabeçalho e rodapé de folha, linha rápida, anexos |
| `src/efeitos.js` | Confete, vibração, som (de fábrica desligado), contador rolando, `celebrar(nivel)` e o avião pousando. `prefers-reduced-motion` desliga tudo |
| `src/gestos.js` | Deslizar (direita conclui, esquerda abre o menu rápido) e segurar, com o eixo travado nos primeiros 10 px |
| `src/voo.js` | O mapa animado do plano (rota, escalas, convergência, nuvens, tempestades) |
| `src/captura.js` | O "+": a folha de captura com os 8 tipos, o despejo mental ("N itens ou 1?"), microfone, foto e arquivo, colar print |
| `src/triagem.js` | A triagem em cartões: "É uma ação?" e o passo 2 só com o essencial; Mais detalhes abre a ficha |
| `src/telas-entrada.js` | A aba Entrada: o campo "Tirar da cabeça" e a lista do que espera decisão, com origem e idade |
| `src/ficha.js` | A ficha da tarefa: seis seções recolhíveis (Quando, Onde e quanto, Passos, Ligações, Fotos e anexos, Histórico), salvar só o que mudou, concluir, repetir e excluir da série, os passos (cada um é uma tarefa, aberta pela mesma ficha), o ⋯ (virar plano, anotação ou processo, abrir o plano que nasceu dela, lixo) |
| `src/folhas-tarefa.js` | As folhas pequenas da tarefa: Agora (2 min, definir tempo, dividir), o timer e Tempo!, Quando, Fim de bloco, menu rápido, Virar tarefa |
| `src/telas-hoje.js` | A aba Hoje: céu do dia, cartão Agora e a torre, as faixas (fim de bloco, não confirmadas, a vez da escala, congestionamento, ajustes do celular, revisão atrasada, entrada envelhecendo), Montar o dia 1-3-5, Quem faz, Vence hoje, blocos, Qualquer hora e Feitas |
| `src/telas-semana.js` | Os segmentos Amanhã e Semana da aba Hoje, a folha de um dia e Sem dia |
| `src/telas-acoes.js` | A aba Ações: Todas, Próximas, Aguardando, Um dia, Com IA e Matriz, com a folha Filtrar |
| `src/telas-planos.js` | A aba Planos (Voos, Destinos, Processos, Hangar), a tela do plano e as folhas dela |
| `src/assistente.js` | O assistente de trás para frente (rascunho salvo, um plano dentro do outro, 4 passos) e a decolagem |
| `src/hangar.js` | O Hangar: rotas (nome, peso, subcategorias), locais, grade por dia, rotinas, horas livres sem grade, equilíbrio, passos parados, sem plano |
| `src/telas-avisos.js` | Tipos de aviso (lista e editor rápido e avançado, testar), o campo na tarefa ("Só nesta tarefa") e a linha da não confirmada |
| `src/telas-gatilhos.js` | Ajustes > Gatilhos do Ditado (4.6): a lista, o editor (frase, atalho, link, com o erro ao lado do campo), o Testar (um link `<a target="_blank">` cujo href acompanha o campo) e o Apagar. A lista mora na config (`ditado.gatilhos`) e o Ditado, no PC, a lê em até 1 minuto |
| `src/telas-processos.js` | Os processos: lista por estado, tela do processo (protocolos, linha do tempo, anexos, gravar áudio com `MediaRecorder`, próxima ação, resolver, arquivar), juntar da triagem e virar processo |
| `src/telas-financeiro.js` | A aba Financeiro (vencimentos e resumo do mês) e o cartão Financeiro do Hoje |
| `src/ficha-pagamento.js` | A ficha de um pagamento, novo ou já gravado |
| `src/folhas-financeiro.js` | As folhas "Financeiros" (nomes, grupos e categorias) e a do Lixo do financeiro |
| `src/telas-importar.js` | A folha Importar: arquivo, colunas, prévia e gravação |
| `src/telas-memoria.js` | A aba Memória: Anotações (pastas, busca, nova), Concluídos (por dia, com as milhas), Progresso e Lixo (restaurar, esvaziar) |
| `src/telas-progresso.js` | Memória › Progresso: as milhas da semana ou do mês, uma barra por dia, a soma por rota e por plano ("Voo livre" para o que está fora de plano) e a sequência de dias |
| `src/telas-agenda.js` | Hoje › Agenda, só para olhar: Semana (7 colunas, 6h às 23h, faixa do dia inteiro) e Mês (até 3 itens por dia e "+N"), com filtros; tocar abre a ficha, nada se arrasta |
| `src/telas-registro.js` | O Registro da Memória (tudo o que aconteceu, lugar, Como era) e a última linha do Histórico da ficha |
| `src/revisao.js` | A revisão semanal guiada em 9 passos, que continua de onde parou |
| `src/ajustes.js` | A folha Ajustes: tema, tipos de aviso, ajustes do celular, lugar no registro, celebrações, revisão, exemplos, conta (sair), versão |
| `src/voz.js` | A ponte do Ditado (`#voz-texto`, `#voz-anotar`) e o aviso de lembrete com a página aberta |
| `src/nativo.js` | Ponte com o app Android: alarmes, avisos tocando, respostas, links `planodevoo://`; e o `#item=<id>` com que o aviso do PC (Ditado) abre a tarefa no site |
| `src/lugar.js` | Lugar de cada mudança, id do aparelho e o recado das escritas (`x-pv-*`) |
| `src/nuvem.js` | Banco na nuvem: fila sem internet, ao vivo, cache, `processos`, fotos e anexos; e o banco local da prévia |
| `src/conexao.js` | De qual banco este aparelho é: o link `#conectar=`, a conexão guardada (`pv:banco`) e a escolha na partida; as folhas "Usar outro banco" e "Trocar de banco" (com aviso do que se perderia) |
| `src/entrar.js` | A tela de entrar (e-mail e código) e as fotos que vêm do banco |
| `src/visor.js` | Foto em tela cheia, com zoom. Entra no histórico: o voltar do Android fecha o visor |
| `src/arrastar.js` | Arrastar com eventos de ponteiro: matriz, blocos do Hoje e de Amanhã, Mudar ordem do plano e dos passos |
| `src/acoes.js` | A partida da página e os ouvintes globais (clique, envio de formulário, teclas) que levam ao registro |
| `src/pagina.html` | A casca: cabeçalho, palco, barra de abas, o "+", o confete e os campos escondidos do Ditado |
| `src/estilo.css` | O visual: as cores em variáveis (claro e escuro), as fontes de `vendor/fontes/`, alvos de 44 px |
| `src/tipos-padrao.json` | Tipos de aviso de fábrica: **um arquivo só**, usado pela página e pelo app; o Ditado tem uma cópia |
| `vendor/` | A biblioteca do Supabase e as fontes (Barlow, Barlow Condensed, IBM Plex Mono), embutidas no app |
| `supabase/` | Esquema, provas e cópia de segurança; `conexao.py` (monta o link), `novo_banco.py` e `atualizar_bancos.py` (veja [Outras pessoas](#outras-pessoas)) |
| `app/android/` | App Android (veja abaixo) |
| `mcp/ferramentas-financeiro.mjs` | As ferramentas do Financeiro que a IA usa (ver, criar, editar, marcar pago, mandar para o lixo), veja [MCP](#mcp-a-ia-mexendo-no-plano-de-voo) |

### Os testes (`testes/`)

| Arquivo | O que prova |
|---|---|
| `apoio-telas.mjs` | O apoio dos testes de tela: carrega `src/` na ordem do `montar.py`, sem navegador, com um banco de mentira e um histórico que se comporta como o do Edge (voltar e avançar assíncronos). `esperar(ms)` deixa o tempo correr; `assentar()` espera o histórico terminar |
| `apoio-integracao.mjs` | A página inteira com o `nuvem.js` de verdade contra um Supabase de mentira, cujas respostas podem ficar seguradas (pedido em trânsito) |
| `avisos`, `fila`, `grade`, `planos`, `rotas`, `subtarefas`, `recorrencia`, `registro`, `lugar`, `celebracao`, `processos`, `semana`, `gestos`, `busca` `.test.mjs` | As regras puras |
| `nuvem`, `integracao` `.test.mjs` | Fila sem internet, ao vivo, cache e a leitura que cruza com um envio |
| `nucleo`, `componentes`, `voo`, `partida`, `nativo`, `visor` `.test.mjs` | A pilha de folhas e o histórico, as peças, o mapa, a partida e o Ditado, o app Android, o visor |
| `captura`, `triagem`, `ficha`, `passos`, `folhas-tarefa`, `hoje`, `acoes`, `ia`, `anotacoes`, `assistente`, `telas-planos`, `hangar`, `telas-avisos`, `telas-gatilhos`, `telas-processos`, `telas-memoria`, `telas-progresso`, `telas-agenda`, `passos-tarefas`, `telas-registro`, `revisao`, `ajustes` `.test.mjs` | Cada tela e cada folha |
| `conexao`, `conexao-telas` `.test.mjs` | O link e a conexão guardada (regras puras) e as folhas de trocar de banco |
| `test_conexao_py`, `test_novo_banco`, `test_atualizar_bancos`, `test_conferir_alvo` `.py` | O mesmo link em Python, a montagem do banco de uma pessoa e a atualização de todos os bancos (rodam sem rede, com a API de mentira): `python -m unittest discover -s testes -p "test_*.py"` |
| `navegador/ver.py` | Conferência e fotos de todas as cenas no Edge escondido |
| `navegador/caminho.py` | O caminho inteiro com cliques de verdade no Edge escondido |

### App Android (`app/android/app/src/main/java/br/carlos/planodevoo/`)

| Classe | O que faz |
|---|---|
| `Sequencia`, `Tipos`, `Respostas`, `Entrada` | Regras e filas **sem nada do Android**, com teste automático |
| `Pagamentos` | Os alarmes dos pagamentos, sem nada do Android: as mesmas regras de `src/pagamentos.js`, para rearmar com a página fechada |
| `Insistencia` | Sequências em andamento: cada aviso deixa o próximo armado |
| `AvisoService`, `Tocador` | Serviço curto que mostra e toca; volume de alarme e vibração |
| `Avisos`, `RespostaReceiver` | Notificações com Feito, Adiar e Visto |
| `Agenda`, `AlarmeReceiver`, `InicioReceiver` | Alarmes dos lembretes e religar o celular |
| `ConferirWorker`, `EntradaWorker` | Conferir o banco a cada 15 min; enviar as filas |
| `FimDeBlocoWorker` | Trabalho único e urgente que, quando um bloco termina, busca os dados, conta as tarefas abertas e avisa uma vez (sem rede, usa a foto que a página deixou) |
| `Nuvem`, `PlanoPlugin` | Login e banco; ponte com a página |
| `Recado` | Cabeçalhos `x-pv-origem` e `x-pv-aparelho` que o Java manda em cada escrita (o Java nunca manda lugar) |
| `EntradaActivity` | Ícone "Caixa de entrada" e Compartilhar: qualquer tipo de arquivo; imagem até 15 MB vai para `fotos`, o resto até 50 MB para `anexos` |
| `MainActivity`, `PlanoWidget`, `CapturaTile` | A página, o widget e o botão "+ Plano de Voo" da barra de notificações |

## Outras pessoas

Cada pessoa usa o app com **o banco dela** (um projeto Supabase só dela). O código e o site são os mesmos;
o que muda é a que banco o aparelho fala.

- **`pv:banco`** é a chave do `localStorage` onde o aparelho guarda o banco dele: `{"ref","url","chave","nome"}`
  (a chave é a pública, `anon`). Sem `pv:banco` e sem link, a página usa o banco de quem fez o site, como sempre.
  Trocar de banco apaga a fila, o cache, as fotos pendentes e a sessão; mantém o id do aparelho, o lugar e os
  ajustes dispensados. Se houver mudança sem enviar, a página pergunta antes e diz quantas se perderiam.
- **O link** é o endereço do site com `#conectar=<payload>`. O `<payload>` é o JSON `{"u":<ref>,"k":<chave anon>,"n":<nome>}`
  em base64url, sem `=`. Só vale com chave `anon` do mesmo `ref`; chave `service_role` é recusada e nada é guardado.
  Quem abre o link vê "Banco de <nome>" na tela de entrar. `src/conexao.js` e `supabase/conexao.py` geram o mesmo link.
- **Montar o banco de uma pessoa:** ela cria a conta no Supabase e gera um token de acesso; ele e o e-mail que ela usará
  no app vão num arquivo `<pessoa>.env` em `~/.plano-de-voo-bancos/`
  (`PESSOA=`, `EMAIL_APP=`, `SUPABASE_ACCESS_TOKEN=`). O e-mail do código sai de um Gmail com senha de app
  (verificação em duas etapas ligada e uma senha de app chamada "Plano de Voo", como o Google mostra, com ou sem espaços),
  porque o plano gratuito só aceita o nosso e-mail em português com remetente próprio. Dois jeitos:
  `SMTP_SENHA=` no `.env` da pessoa (o remetente é o Gmail dela, `EMAIL_APP`), ou um remetente comum para todas em
  `~/.plano-de-voo-bancos/remetente.txt` (`SMTP_USUARIO=` com o Gmail que envia e `SMTP_SENHA=`). A senha da pessoa vence
  a comum; o `.txt` nunca vira banco, porque `atualizar_bancos.py` só lê `*.env`. Depois: `python supabase/novo_banco.py <pessoa> --nome "Nome"`.
  Ele cria (ou reaproveita) a organização, o projeto e o usuário, aplica o esquema, configura o remetente e o login,
  grava `SUPABASE_REF`, `SUPABASE_URL` e `SUPABASE_ANON` no mesmo `.env` e escreve `<pessoa>-mensagem.txt`
  (o texto de WhatsApp com o link). Pode rodar de novo: nada que já existe é criado outra vez. Não imprime token nem chave.
- **Mensagem com o Ditado:** `python supabase/novo_banco.py <pessoa> --so-mensagem --ditado <link>` reescreve `<pessoa>-mensagem.txt` com os quatro passos do instalador do Ditado, usando só o que já está no arquivo da pessoa (sem chamar o Supabase e sem mexer em nenhuma chave). `--ditado` só vale com `--so-mensagem`. Se o banco foi montado com `--nome`, passe o mesmo `--nome` aqui: ele não fica guardado, e sem ele o nome do link volta a ser o `PESSOA` com a primeira letra maiúscula. O link do instalador e a imagem do SmartScreen só vão para a pessoa com o OK do Carlos.
- **Atualizar todos os bancos:** `python supabase/atualizar_bancos.py` aplica o esquema e confere o do Carlos e o de cada
  pessoa. Um banco com problema não impede os outros; o resultado é falha se algum falhar.
- **Ordem de uma versão nova:** 1) `python supabase/copiar_banco.py` (cópia do banco do Carlos);
  2) `python montar.py`; 3) `python publicar_site.py`, que **começa rodando `atualizar_bancos.py` e não publica se algum
  banco falhar** (banco primeiro, site depois); 4) o APK (`versionCode` e `versionName` em `app/android/app/build.gradle`
  e o `npx cap sync android` antes, como em [Como mexer](#como-mexer)).
- **Android:** o app tem `android:allowBackup="false"`, o que desliga o backup na nuvem do Google (o banco guardado e a
  sessão não vão para lá). Algumas marcas de celular ainda podem copiar os dados do app numa transferência de um
  celular para outro; isso não está tratado aqui.
- **Nunca versione nada de `~/.plano-de-voo-bancos/`** (tokens, chaves, links e mensagens). Este repositório é público:
  nenhum ref, chave, e-mail ou link de conexão real entra em código, teste, exemplo ou documento (os testes usam um ref de mentira).

## Planos, processos, passos e rascunhos

- **Passo de plano** (`lista: "passo"`; não confundir com os passos de uma tarefa, acima) e **item guardado** (`lista: "origem"`, com `antes` para voltar) são itens
  fora de `ATIVAS`: não tocam nem entram nas listas. Virar tarefa só muda a lista. O item guardado pode
  ser de um plano (`plano`) ou de um processo (`processo`).
- **Passos são tarefas (4.3).** Cada passo de uma tarefa é uma tarefa de verdade, com prazo, lembrete que toca,
  Fazer no dia, milhas, nota e fotos. Quem é a mãe e quem é o passo vem da ligação entre os dois; o campo
  antigo `subtarefas` deixa de ser escrito.
  - Em Ações, o passo aparece com o nome da mãe acima dele. A mãe sai das listas, do Hoje e da torre
    enquanto tiver passo aberto.
  - O Hoje mostra só o próximo passo (e o que tiver data própria). Concluído um, aparece o seguinte;
    concluído o último, a mãe conclui sozinha. "Desfazer" reabre os dois.
  - Concluir a mãe conclui os passos abertos; reabrir a mãe reabre o último passo. Mandar a mãe para o
    lixo leva os passos abertos junto, e restaurá-la os traz de volta.
  - Os passos antigos (subtarefas) são convertidos sozinhos na primeira vez que a 4.3 abre.
  - **Atualize o PC (F5) e o celular juntos.** Um aparelho 4.2 que ficou para trás pode gravar de volta os
    passos no formato velho.
- **Milhas (4.3).** O valor marcado na tarefa (100, 250 ou 500) manda; sem marca, vale 50 fora de plano e
  250 dentro. A tarefa com passos voa a soma dos passos: o valor marcado nela não conta. Na ficha dela, o
  lugar das milhas diz isso. Isso vale no céu do Hoje, no aviso "+N milhas", em Concluídos, na revisão
  semanal, no Equilíbrio e no Progresso. A ordem da torre, a Matriz e os planos não mudam.
- **Progresso (Memória › Progresso).** As milhas da semana ou do mês: uma barra por dia com o número escrito
  nela, a soma por rota e por plano ("Voo livre" para o que está fora de plano) e a sequência de dias. A
  semana começa no domingo.
- **Agenda (Hoje › Agenda).** Só para olhar.
  - **Semana:** 7 colunas, das 6h às 23h, rola até agora, com uma faixa para o que dura o dia inteiro.
  - **Mês:** até 3 itens por dia e "+N"; tocar num dia abre a semana dele.
  - **Filtros:** Lembretes, Tarefas do dia (inclusive as dentro de um bloco, no horário do bloco), Prazos
    ("vence") e Blocos da grade (o fundo claro, só na Semana).
  - Tocar num item abre a ficha; nada se arrasta. O feito aparece esmaecido. O passo da vez ocupa o lugar da
    mãe no dia dela.
- **Quem chega guarda a ligação** (`chega: [{plano, escala}]`; `escala: null` = destino). Escala apagada
  vale como destino ou "sem escala", sem regravar nada. **Toda conta que anda pelos planos guarda por
  onde já passou**: dois aparelhos sem internet podem gravar um círculo.
- **O assistente edita uma cópia** (`W.p`) de um plano `rascunho` e só grava se algo mudou desde a última
  gravação (`W.base`). Leia os campos **antes** de mexer. O banco recusa, **sem dar erro**, um rascunho
  por cima de um plano que já decolou; por isso, a página lê o plano depois de enviar um rascunho.
- **Processo** mora na tabela `processos` (um por linha, `dados` em jsonb: título, com quem, estado
  `andamento` | `esperando` | `resolvido` | `arquivado`, rota, prazo de resposta, `protocolos` e `eventos`
  com `anexos`). A tarefa ligada guarda o id no campo `processo`; nenhuma lista nova.
- **Anexos:** imagens continuam em `fotos` (caminhos); o resto (áudio, PDF, qualquer arquivo) vai em
  `anexos: [{ caminho, tipo, nome }]`, no item e nos acontecimentos do processo. Tudo no mesmo bucket
  privado `fotos`, na pasta do dono, até 50 MB por arquivo.
- **Datas:** `hoje` é a estrela, `dia` é um dia marcado (não toca) e `quando` tem hora (toca). As
  estimativas (`data` do plano e da escala) só aparecem no plano. Nunca grave `quando` só com o dia.
  Amanhã e Semana são só leituras dessas datas: nenhum campo novo.
- **Anotação** é `lista: "referencia"` e nunca guarda `hoje`, `dia`, `quando`, `prazo` nem `plano`
  (`paraAnotacao` limpa tudo isso, e também `sapo` e `bloco`).
- **Folha aberta é velha:** outro aparelho pode ter mudado o item. Busque-o de novo e grave **só o que
  ele mudou ali**.
- **Toque duplo:** quando os botões mudam de lugar, chame `botoesMudaram()`; os botões que criam,
  apagam ou mudam de passo conferem `toqueRepetido()`.

## MCP (a IA mexendo no Plano de Voo)

O `mcp/` é um servidor MCP: deixa uma IA (o Claude Code, por exemplo) ler e mexer no Plano de Voo, no banco de
verdade e com as mesmas regras da página. Por dentro ele roda o código de `src/` sem tela, com o `Banco` e a fila
de gravação de verdade. Toda escrita de uma ferramenta leva a origem `ia-mcp`; a arrumação que o app faz sozinho no
começo de cada chamada (guardar as concluídas, gerar as repetições, acertar os passos) leva `ia-mcp-arrumacao`.

- **Ler:** `ver_hoje`, `ver_agenda`, `ver_tarefa`, `listar`, `buscar`, `ver_planos`, `ver_plano`, `ver_com_ia`,
  `o_que_a_ia_mudou`, `ver_performance`, `ver_listas`, `ver_lista`.
- **Tipo e rotina:** `ver_tarefa` diz o tipo (plano de voo, avulsa ou rotina) e as linhas de rotina terminam em
  "(rotina)"; `editar_tarefa` com `rotina: true` ou `false` marca e desmarca (numa repetição, só esta).
- **Mexer:** `criar_tarefa`, `editar_tarefa`, `concluir`, `reabrir`, `adiar`, `mandar_para_o_lixo`, `tirar_do_lixo`,
  `criar_passo`, `ordenar_passos`, `criar_plano`, `editar_plano`, `concluir_escala`, `por_tarefa_no_plano`,
  `mudar_estado_ia`, `guardar_na_lista`, `mudar_item_da_lista`, `item_vira_tarefa`, `criar_lista`, `editar_lista`.
- **Financeiro:** `ver_financeiro`, `criar_pagamento`, `editar_pagamento`, `marcar_pago`, `pagamento_para_o_lixo`. A IA não cria
  financeiro, grupo nem categoria, e o app nunca paga nada. Ajustes > IA > Desligar a IA faz o MCP recusar toda chamada.
- **Listas:** a IA acha a lista pelo id ou pelo nome (sem acento nem maiúscula); nome errado responde com os nomes que
  existem. `guardar_na_lista` grava até 20 itens por pedido, só o título, os detalhes e quem contém. Um só item de
  lista não recebe data, plano nem repetição: antes, `item_vira_tarefa` (ou `criar_plano` com `a_partir_de`, que leva
  os de dentro como passos). Ticar o que virou plano ou processo é recusado com a frase do app. `mandar_para_o_lixo`
  num só item leva os de dentro e diz quais; numa tarefa leva só ela e diz o que ficou na lista. `editar_tarefa` com
  `lista: "umdia"` numa tarefa de outra lista a devolve para ela ("Voltou para Filmes"). Apagar uma lista é só no app,
  e o título que começa com o nome de uma lista não é levado para ela pelo MCP.
- **Limite das listas no app:** com 1.000 tarefas ativas ou mais, a leitura do banco vem cortada. Aí o nome no começo do
  título ("lista filmes …") nunca leva o item para a lista (ele fica na Caixa de entrada); os cartões de relembrar continuam,
  porque olha só a hora da última leitura (`leuEm`), e não se ela veio inteira.
- As respostas são texto curto em português, com o id de cada tarefa e cada data por extenso ("sexta, 26/12/2026
  às 15:00"). As datas são do Brasil (fuso de São Paulo). "Feito" só depois de o banco confirmar.

**Instalar e entrar (uma vez):**

1. Dentro de `mcp/`: `npm install` (Node 24 ou mais novo).
2. Rode `mcp\entrar.cmd` (dois cliques ou no terminal). Ele pede o e-mail e o código que chega por e-mail e guarda a
   sessão. Só se roda de novo quando o MCP responder "o MCP precisa entrar de novo: rode mcp\entrar.cmd".
3. Registre no Claude Code, com o caminho do seu repositório:
   `claude mcp add --scope user plano-de-voo -- node "C:\caminho\do\plano-de-voo\mcp\servidor.mjs"`.
   O servidor não depende da pasta de onde é rodado. No Claude Code, `/mcp` mostra se ele conectou.

**Onde fica a sessão:** em `%LOCALAPPDATA%\plano-de-voo-mcp\`, fora do repositório: `sessao.json` (a sessão),
`sessao.lock` (a trava de quando duas janelas renovam a sessão juntas) e `aparelho.txt` (o id deste MCP no
registro). `PV_MCP_PASTA` troca a pasta. Apagar a pasta é sair da conta.

**Limites:**

- Nada é apagado de vez: "apagar" é mandar para o Lixo, e `tirar_do_lixo` traz de volta.
- Por chamada: até 30 tarefas criadas e 10 mandadas para o Lixo. Por hora (contadas no registro, origem `ia-mcp`):
  até 100 mudanças e 20 mandadas para o Lixo.
- As fotos não são lidas nem mudadas. Cada item guardado numa lista e cada item de dentro levado ao Lixo conta no
  limite por hora.
- Não há canal ao vivo: cada chamada lê o banco de novo antes de responder.
- A fila de gravação mora só na memória. Quando o Claude fecha, uma mudança que ainda está subindo tem até 5 s; se
  sobrar alguma e o servidor ainda estiver rodando, ele diz quantas no stderr (o log do MCP no Claude Code), sem os
  títulos. Se o Claude encerrar o servidor antes disso (no Windows pode ser em uns 2 s), nada é dito.
- Uma mudança que a IA já avisou como "ainda não confirmada" pode se perder se o Claude fechar logo em seguida: o
  envio dela já falhou e só seria tentado de novo depois de 20 s. Confira no app.

**Ver o que a IA mudou:** peça `o_que_a_ia_mudou`, ou abra Memória › Registro: o que a IA mudou aparece como
"IA · Claude" (origem `ia-mcp`); o que o app arrumou sozinho no começo de uma chamada, como "IA · arrumação do dia"
(origem `ia-mcp-arrumacao`, que o `o_que_a_ia_mudou` não mostra).

**Testes:** `node --test "mcp/testes/*.test.mjs"`, da raiz do repositório. Usam um banco de mentira
(`mcp/testes/apoio-mcp.mjs`) e nenhum toca o banco de verdade. O `servidor.test.mjs` roda o servidor como o Claude
Code roda, com `PV_MCP_FALSO=1`: o banco de mentira e uma pasta temporária, sem ler nem criar a pasta da sessão. Essa
variável só existe para o teste; ligada por engano, o servidor avisa no stderr ao começar e toda resposta começa com
"[banco de teste — nada disto vai para o app]".

**Teste ao vivo** (depois do `mcp\entrar.cmd`): `node mcp/teste-ao-vivo.mjs` usa as ferramentas no banco de verdade e
no fim apaga o que criou (tudo começa com `[teste MCP]`; o registro fica); `node mcp/limpar-teste.mjs` apaga o que sobrou.

| Arquivo | O que tem |
|---|---|
| `mcp/servidor.mjs` | O que o Claude Code roda: fuso de São Paulo, nada no stdout além do protocolo, o fim (o que ainda está subindo tem até 5 s) |
| `mcp/montar-servidor.mjs` | A lista de ferramentas, cada chamada (o app abre na primeira) e o fechar. Usa o `Server` do SDK, não o `McpServer`: quem confere o pedido é a ferramenta, em português |
| `mcp/ferramentas.mjs`, `ferramentas-ler.mjs`, `ferramentas-mexer.mjs` | As ferramentas e a ordem de cada chamada (ler o banco, conferir, mexer, esperar a confirmação, responder) |
| `mcp/ferramentas-listas.mjs` | As ferramentas das listas (ver, guardar, mudar um item, virar tarefa, criar e editar a lista), pelas ações sem tela de `src/listas-acoes.js` |
| `mcp/app-sem-tela.mjs` | O código de `src/` (na ordem do `montar.py`) num vm, com o `Banco` de verdade |
| `mcp/cliente.mjs`, `sessao.mjs`, `entrar.mjs`, `entrar.cmd` | A conexão com o banco, a sessão própria do MCP com a trava, e o entrar |
| `mcp/datas.mjs`, `limites.mjs`, `texto.mjs` | As datas faladas, os limites e os textos das respostas |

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
- **Nenhuma lista nova.** O Java e o Ditado leem as cinco listas (`entrada`, `proximas`, `aguardando`,
  `umdia`, `referencia`). O que é novo vira campo solto no item (`processo`, `anexos`) ou chave do `cfg`
  (`tema`, `sequencia`, `celebracao`), que o 3.0 ignora e preserva.
- **A pilha de folhas é do núcleo.** `abrirFolha(f)` empilha a folha e marca o histórico
  (`pushState({ pv: n })`); `folhaAtual` é a de cima; `fecharFolha()` fecha a de cima e volta a entrada
  que ela marcou; `fecharTodasAsFolhas()` fecha todas com um `history.go(-n)` só (dois `history.back()`
  seguidos o Chromium junta numa volta). **O voltar do Android fecha a folha de cima**, não sai do app.
- **Ninguém mexe no `history` direto:** só `escreverNoHistorico(fn)` (pushState e replaceState) e
  `voltarNoHistorico(n)` (back e go). Eles contam as voltas que ainda não chegaram: o eco de uma volta não
  fecha a folha que abriu logo depois, e o que se escreveria espera a volta chegar. (O visor marca a
  própria entrada ao abrir e a tira pelo `voltarNoHistorico`.) As abas usam `replaceState("#rota")` e
  não empilham nada.
- **Cada tela registra o que faz no próprio arquivo:** `registrarTela("rota", fn)` (o HTML da aba),
  `registrarAba(rota, nome, ícone, ordem)`, `registrarAcoes({ nome(dataset, botão) })` (o `data-acao` do
  botão), `registrarForms({ nome(form) })` (o `data-form`; devolver `"folha"` evita redesenhar a página),
  `registrarAjuda({ chave: [título, texto] })` (o "?") e `registrarEntrada("rota", fn)` (o que a aba busca
  ao entrar, nunca ao desenhar). **O registro junta por cima, sem aviso:** ação nova leva o prefixo do
  arquivo (`hj-`, `sem-`, `proc-`…) para não apagar a de outro.
- **Links de ação e blocos.** O link de uma tarefa pode levar `acao` (`agora`, `quando`, `fim-timer`),
  `q` (o `quando` do lembrete, para só marcar `visto` se ainda for o mesmo) e `calar` (silenciar o aviso
  no aparelho antes de a página abrir). O id de um bloco vem sempre do `inicio` (`"h" + HHMM`, 12:00 vira
  `h1200`) e nunca é gravado na grade: a grade salva pelo app 1.5, sem `id`, continua valendo. Os nomes que
  o `nativo.js` chama (`abrirEdicao`, `abrirAgora`, `abrirQuando`, `abrirTempo`, `abrirFimDeBloco`,
  `abrirCaptura`, `navegar`, `fecharFolha`) não mudam de nome nem de assinatura.
- **`cfg` junta por chave (`juntar_cfg`):** a página manda só as chaves que mudou; rotas e grade ficam
  uma chave cada.
- **Estado gravado antes de tocar**, com `commit()` (não `apply()`): o app pode morrer logo em seguida.
- **No app, o login é do Android** (`Nuvem.java`). A página pede o token; se os dois renovassem, um
  deslogaria o outro.
- **Nada de rede ou de espera na linha da tela** (página, Android e Ditado). O desenho nunca busca nada:
  quem busca é o toque ou o `registrarEntrada`. Nem o envio de uma foto segura o salvar: ela entra no item
  quando terminar de subir. **Nenhum efeito segura um toque:** a celebração roda depois de gravar.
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
- Todo texto do usuário passa por `esc()`; todo controle novo tem "?" (`registrarAjuda`); alvo de toque
  com pelo menos 44 px; contraste de 4,5:1 nos dois temas (o `ver.py conferir` mede).
- Tabela nova: RLS por dono, nada para `anon`, ao vivo, `manter_mais_novo` e `anotar_historico`. Função
  nova: só de gatilho, com execução revogada.
- `nativo.js` vem antes de `nuvem.js` na ordem do `montar.py`.

## Voltar para o 3.0

O 3.0 abre o mesmo banco: os campos novos (`processo`, `anexos`, `cfg.tema`, `cfg.sequencia`,
`cfg.celebracao`) ele ignora e preserva, porque grava o item inteiro, e a tabela `processos` ele nem vê.
Voltar não perde dado. O que some da tela é o que só o 4.0 mostra (processos e anexos que não são foto);
o item guardado num processo aparece no 3.0 entre os itens sem plano.

- **Código:** a marca git `v3.0-antes-do-novo` (o `dist/` dela já é o site 3.0 montado).
- **Site:** numa cópia à parte, `git worktree add ../plano-de-voo-3.0 v3.0-antes-do-novo`, e lá
  `python publicar_site.py`.
- **App:** `Plano de Voo 3.0.apk`, na Área de Trabalho. O Android não instala uma versão mais velha por
  cima (o 3.0 é o `versionCode` 22; o 4.0, o 23): abra o 4.0 com internet para a fila subir, desinstale
  e instale o 3.0. Os dados vêm do banco; entre de novo com o código do e-mail.
- **Dados:** as cópias em `.backup/` (fora do git). A de antes do 4.0 é `banco-2026-12-11-005955.json`
  (199 itens, 8 planos), com as fotos em `fotos-2026-12-11/` (40 arquivos). Elas servem para conferir
  (`copiar_banco.py --comparar ARQUIVO`); não há script que regrave o banco a partir delas.
