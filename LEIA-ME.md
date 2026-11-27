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
| `instalar_atalho.py` | Desenha o ícone e cria o atalho que abre a página em janela própria |
| `src/estilo.css` | Visual (carta aeronáutica de dia, cabine à noite) |

## Programa no PC e caixa de entrada por voz

**O que vale hoje (26/11/2026):** o atalho "Plano de Voo" (Área de Trabalho e Menu Iniciar, criado por
`instalar_atalho.py`) abre a página numa janela própria do Chrome (`chrome --app=<URL>`), no perfil
do dia a dia, já logado no Claude. Ícone em `plano-de-voo.ico`.

**Voz → caixa de entrada:** no Ditado (pasta `ditado` do usuário), `Ctrl` direito + `Shift` direito
grava a frase em `~/ditado/saida/<id>.json`. O carteiro do Ditado entrega na janela pela
acessibilidade do Windows: escreve `{id, texto, quando}` no campo escondido `#voz-texto` (nome
acessível "Plano de Voo: frase ditada"), aperta `#voz-anotar` e espera `OK:<id>` no próprio campo.
`receberFraseDitada()` (em `src/programa.js`) só responde OK depois de salvar no banco, e o item
nasce com id `voz-<id>` (entregar duas vezes não duplica). **Não renomeie esse campo nem esse botão,
e não os esconda com `display:none`**: somem da acessibilidade e a voz para.
Conferido de ponta a ponta em 26/11/2026 (frase da fila → janela → banco).

**Instalação como app do Claude (`desktop`):** a página já declara a capacidade e as permissões
(`claude-artifacts-manifest`) e tem o código pronto (`ligarPrograma`, `recolherVoz`: lê a pasta
`saida` direto, sem precisar do carteiro). Mas o aplicativo do Claude do Carlos (6.6395, em
26/11/2026) **não oferece "Instalar como app"**. Se um dia oferecer, é só instalar: cada versão
nova publicada pede a permissão de novo.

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
