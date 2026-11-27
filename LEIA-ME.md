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
| `src/programa.js` | O programa instalado no PC: ícone, bandeja, atalho `Ctrl+Alt+N`, avisos do Windows e a caixa de entrada por voz |
| `src/acoes.js` | Desenho da tela, toques, Google Agenda, fotos, ditado, partida |
| `src/estilo.css` | Visual (carta aeronáutica de dia, cabine à noite) |

## Programa no PC e caixa de entrada por voz

A página declara a capacidade `desktop` e, no próprio HTML, as permissões que usa
(`claude-artifacts-manifest`: `full-access`, `menu-bar`, `shortcuts`, `notifications`). O Carlos
instala pelo aplicativo do Claude para computador ("Instalar como app"). **Cada versão nova
publicada pede a permissão de novo** no primeiro uso — é regra da plataforma. Ao republicar,
redeclare o conjunto inteiro de capacidades (`db`, `user`, `dictation`, `assets`, `sample`,
`desktop`, `mcp` com a Google Agenda) ou omita o campo para manter o que está guardado.

A ponte com o Ditado (pasta `ditado` na pasta do usuário) é a pasta `~/ditado/saida`: o gesto
`Ctrl` direito + `Shift` direito grava um arquivo `<id>.json` por frase (`{id, texto, quando}`);
`recolherVoz()` lê a pasta a cada 4 s, cria o item `voz-<id>` na caixa de entrada e só então apaga
o arquivo. Sem o programa aberto, as frases esperam na pasta.

## Regras que não podem quebrar

- Permissão do programa nunca é pedida no carregamento: só a partir de um clique (`pedirPermissoes`).

- Só `data/users/<id>/...` — nada do Carlos em caminho compartilhado.
- Concluídos e lixo ficam fora da leitura ao vivo (limite de 1.000 documentos por consulta); só
  vêm quando o Arquivo abre.
- Um item concluído fica na lista até o dia seguinte e só então vira `feito` (`varrer()`), para o
  avião do dia e o "concluídas hoje" funcionarem.
- Texto do usuário, da agenda e do copiloto sempre passa por `esc()` antes de virar HTML.
- O nome do conector nas chamadas é `Google Calendar` (confirmado na publicação).
- Todo botão e toda seção novos ganham um "?" com texto em `AJUDA`.
