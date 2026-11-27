# Plano de Voo

Organizador pessoal do Carlos no método GTD, publicado como artefato privado do Claude:
https://claude.ai/artifact/3RSWVncXDGAW2LgKYyiHJW

Abre no PC e no celular com os mesmos dados (ficam na parte privada do banco do artefato,
`data/users/<id>/pv`, que só ele lê).

## Como mexer

1. Edite os arquivos em `src/`.
2. `python montar.py` junta tudo em `dist/plano-de-voo.html` (e em `dist/previa.html`, que abre
   direto no navegador, em modo local e com dados de exemplo).
3. `node --check dist/app.js` confere a sintaxe.
4. Publique **o mesmo arquivo** `dist/plano-de-voo.html` pela ferramenta de artefatos, passando a
   URL acima, para manter o endereço. As permissões (banco, usuário, ditado, fotos, copiloto e
   Google Agenda) são guardadas e seguem valendo se não forem redeclaradas.

## Onde está cada coisa

| Arquivo | O que tem |
|---|---|
| `src/dados.js` | Modelo (item, plano), leitura e gravação no banco, modo local, exemplos |
| `src/ajuda.js` | Todos os textos do "?" e os ícones — fonte única |
| `src/voo.js` | O mapa animado do plano (canvas) e a rota pequena dos cartões |
| `src/telas.js` | As cinco telas: Hoje, Entrada, Ações, Planos, Arquivo |
| `src/folhas.js` | Os painéis: o "+", ficha do item, triagem, assistente de plano, copiloto, timer, torre, 1-3-5, revisão |
| `src/programa.js` | Recebedor das frases ditadas (`receberFraseDitada`), lembretes, e o modo instalado como app do Claude |
| `src/acoes.js` | Desenho da tela, toques, Google Agenda, fotos, ditado, partida |
| `instalar_atalho.py` | Do plano B: atalho que pede ao Ditado para mostrar a janela do Chrome próprio (hoje sem uso; os atalhos foram removidos) |
| `src/estilo.css` | Visual (carta aeronáutica de dia, cabine à noite) |

## Programa no PC e caixa de entrada por voz

**O que vale (desde 26/11/2026, 23h50):** o Carlos instalou a página como programa pelo aplicativo do
Claude — "Plano de Voo (Artifact)", atalho `claude-desktop.exe --artifact-app=e7f7eb2dc0812cf21444c1787f959125`
(Área de Trabalho e Menu Iniciar > Claude Apps). Nesse programa a página tem a capacidade `desktop`:

- `ligarPrograma()` desenha o ícone, pede as permissões **a partir do clique em "Ligar"** e põe o
  ícone do avião ao lado do relógio (`tray.set`), com "Abrir", "Capturar…" e "Deixar em segundo plano".
- `recolherVoz()` lê `~/ditado/saida` a cada 4 s (mais devagar com a janela escondida: o Chromium
  freia os relógios), cria o item `voz-<id>` na caixa de entrada e apaga o arquivo.
- `conferirInicioEscondido()` lê `~/ditado/iniciar-escondido.marca`, que o Ditado grava ao abrir o
  programa junto com o Windows; se a marca tem menos de 3 minutos, a janela vai para o segundo plano.
- `Ctrl+Alt+N` abre a captura por escrito; timer e lembretes viram aviso do Windows.

**Cada versão nova publicada pede a permissão de novo** (regra da plataforma): depois de republicar,
avise o Carlos de que ele precisa tocar em "Ligar" outra vez, senão a voz e o ícone param.

**Plano B, pronto e desligado:** o recebedor de acessibilidade (`#voz-texto` + `#voz-anotar`, fora da
tela) continua na página. O carteiro do Ditado entrega por ele em qualquer janela visível do Chrome
ou do Claude que tenha a página aberta; e o Ditado sabe abrir a página num Chrome próprio e escondê-la
(`plano_de_voo = true` no `config.toml` dele). **Não renomeie esse campo nem esse botão, e não os
esconda com `display:none`.** Conferido de ponta a ponta em 26/11/2026 (frase → janela → banco).

## Regras que não podem quebrar

- Permissão do programa nunca é pedida no carregamento: só a partir de um clique (`pedirPermissoes`).

- Só `data/users/<id>/...` — nada do Carlos em caminho compartilhado.
- **Todo dado lido do banco passa por `copia()`** (`src/dados.js`): o banco entrega os dados congelados e a
  página altera itens e planos no lugar. Sem a cópia, concluir/editar/lixo falham em silêncio (27/11/2026).
- Concluídos e lixo ficam fora da leitura ao vivo (limite de 1.000 documentos por consulta); só
  vêm quando o Arquivo abre.
- Um item concluído fica na lista até o dia seguinte e só então vira `feito` (`varrer()`), para o
  avião do dia e o "concluídas hoje" funcionarem.
- Texto do usuário, da agenda e do copiloto sempre passa por `esc()` antes de virar HTML.
- O nome do conector nas chamadas é `Google Calendar` (confirmado na publicação).
- Todo botão e toda seção novos ganham um "?" com texto em `AJUDA`.
