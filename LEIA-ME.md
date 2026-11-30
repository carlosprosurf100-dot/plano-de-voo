# Plano de Voo

Organizador pessoal no método GTD (caixa de entrada, hoje, próximas ações, planos de trás para
frente), com os mesmos dados no site, no app Android e no PC. Um usuário só.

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
4. Site: `python publicar_site.py` (publica o que está em `dist/`).
5. App:
   - aumente o `versionCode` em `app/android/app/build.gradle`;
   - em `app`: `npx cap sync android`;
   - em `app/android`, com o `JAVA_HOME` no JDK 21: `./gradlew.bat testDebugUnitTest assembleRelease`;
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
| `src/dados.js` | Modelo (item, plano), estado da página, exemplos |
| `src/avisos.js` | Regras dos avisos: tipos, marcas, juntar versões, adiar, o que pode parar |
| `src/tipos-padrao.json` | Tipos de aviso de fábrica: **um arquivo só**, usado pela página e pelo app; o Ditado tem uma cópia |
| `src/nuvem.js` | Banco na nuvem: fila sem internet, ao vivo, cache; e o banco local da prévia |
| `src/nativo.js` | Ponte com o app Android: alarmes, avisos tocando, respostas, links |
| `src/telas.js`, `src/folhas.js` | Telas e painéis (o "+", ficha, triagem, assistente…) |
| `src/telas-avisos.js` | Tipos de aviso (lista e editor), campo na tarefa e bloco "Não confirmada" |
| `src/acoes.js` | Desenho da tela, toques, partida |
| `src/entrar.js` | Tela de entrar e fotos |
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
| `Nuvem`, `PlanoPlugin` | Login e banco; ponte com a página |
| `EntradaActivity` | Ícone "Caixa de entrada" e Compartilhar |

## Regras que não podem quebrar

- **Falta de informação nunca cala um aviso.** Só para com uma resposta, com dados recém-lidos do
  banco (30 s) ou com uma mudança feita no próprio aparelho que ainda não subiu.
- **As mesmas regras existem em mais de uma linguagem.** Mudou uma, mude todas:
  - juntar versões de uma tarefa: `juntarItem` (JS) e `juntar_item` (SQL);
  - aplicar respostas: `aplicarRespostaLocal` (JS), `Respostas.aplicar` (Java), `aplicar_respostas`
    (Python, no Ditado) e `juntar_item` (SQL);
  - adiar: `adiarPara` (JS e Java) e `adiar_para` (Python);
  - tipos e assinatura do aviso: `avisos.js` e `Tipos.java`.
- **Estado gravado antes de tocar**, com `commit()` (não `apply()`): o app pode morrer logo em seguida.
- **No app, o login é do Android** (`Nuvem.java`). A página pede o token; se os dois renovassem, um
  deslogaria o outro.
- **Nada de rede ou de espera na linha da tela** (página, Android e Ditado).
- O que vem do banco passa por `copia()`: os dados chegam congelados.
- Todo texto do usuário passa por `esc()`; todo controle novo tem "?" em `src/ajuda.js`.
- Tabela nova: RLS por dono, nada para `anon`. Função nova: só de gatilho, com execução revogada.
- `nativo.js` vem antes de `nuvem.js` na ordem do `montar.py`.
