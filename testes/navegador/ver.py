"""Abre dist/previa.html (rode montar.py antes) no Edge escondido, percorre as telas e confere/fotografa.
Usa so os exemplos, num perfil separado do navegador: nao toca em dados de verdade.

    python ver.py conferir [dark] [w1280] [cena1,cena2,...]   -> erros, rolagem lateral, botoes cortados, alvos pequenos
                                                        e contraste, em 360, 390 e 880 px (com dark: no tema escuro;
                                                        com w1280: so nessa largura; pode repetir)
    python ver.py contraste                           -> os textos em --ambar e os do ceu do Hoje, nos dois temas
    python ver.py fotos 390 [dark] [h844] cena1,cena2,...   -> uma foto por cena e todas.png lado a lado

As cenas pintam a tela direto (T.rota, T.subs, abrir a folha), nunca por navegar(): no Edge escondido a transicao de
tela (startViewTransition) nunca termina e a foto sairia com a tela anterior. A cena que passar por uma transicao e
acusada na conferencia.
"""
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent.parent
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
AQUI = os.path.join(tempfile.gettempdir(), "plano-de-voo-navegador").replace("\\", "/")
os.makedirs(AQUI, exist_ok=True)
# as fontes ao lado das paginas (o estilo as pede em fontes/): medir e fotografar com as letras de verdade
shutil.copytree(RAIZ / "vendor" / "fontes", AQUI + "/fontes", dirs_exist_ok=True)
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
base = (RAIZ / "dist" / "previa.html").read_text(encoding="utf-8")
LONGO = "Um nome bem comprido, com palavras grandes e umapalavragiganteseminterrupcaonenhumaquenaocabe"
ASSIST = ('abrirAssistente({ planoId: "ex-rascunho" }); botoesMudaramEm = 0; var W = folhaAtual.W; W.p.rasc.textos.escala = ""; '
          'W.p.escalas = [{ id: "w1", nome: "Busca do nome feita", feita: false, data: "2030-01-15" }, { id: "w2", nome: "%s", feita: false }]; '
          'W.p.tempestades = [{ id: "t1", nome: "Nome já registrado", planoB: "Ter outras duas opções", resolvida: false }]; gravarAssistente(W, true); ' % LONGO
          + 'Banco.item(novoItem({ titulo: "Consultar o site do registro", lista: "passo", plano: W.p.id, escala: "w1" })); '
          + 'Banco.plano(comoRascunho(novoPlano({ id: "dentro", exemplo: true, estado: "rascunho", destino: "Contador escolhido", escalas: [{ id: "d1", nome: "Três propostas", feita: false }], chega: [{ plano: W.p.id, escala: "w1" }] }))); ')
# 4.5: o caminho e a lista de Ligacoes da ficha com uma cadeia de tres planos, nomes compridos, processo e passos
MAPA_FICHA = ('Banco.plano(novoPlano({ id: "mf-f", exemplo: true, final: true, rota: "trabalho", destino: "Destino final com um nome razoavelmente comprido" })); '
              'Banco.plano(novoPlano({ id: "mf-p", exemplo: true, rota: "trabalho", destino: "Dívida com as marcas paga em mercadoria", chega: [{ plano: "mf-f", escala: null }], '
              'escalas: [{ id: "mf-p1", nome: "Crédito das três marcas confirmado", feita: false }, { id: "mf-p2", nome: "Crédito abatido na planilha", feita: false }] })); '
              'Banco.plano(novoPlano({ id: "mf-q", exemplo: true, rota: "trabalho", destino: "%s", chega: [{ plano: "mf-p", escala: "mf-p1" }], '
              'escalas: Array.from({ length: 12 }, (_, k) => ({ id: "mf-q" + k, nome: "Escala bem comprida número " + k, feita: k < 3 })) })); '
              '__processos(); '
              'Banco.item(novoItem({ id: "mf-t", exemplo: true, titulo: "%s", lista: "proximas", plano: "mf-q", escala: "mf-q4", processo: "pr-1" })); '
              'Banco.item(novoItem({ id: "mf-t1", exemplo: true, titulo: "Passo: %s", lista: "proximas", pai: "mf-t", ordem: 0 })); '
              'Banco.item(novoItem({ id: "mf-t2", exemplo: true, titulo: "Outro passo da mesma tarefa", lista: "proximas", pai: "mf-t", ordem: 1 })); ' % (LONGO, LONGO, LONGO))
# 5.7: os pagamentos das cenas sao os dos testes (testes/apoio-financeiro.mjs), lidos pelo node: uma fonte so
APOIO_FINANCEIRO = (RAIZ / "testes" / "apoio-financeiro.mjs").as_uri()
FIXTURE_FINANCEIRO = subprocess.run(["node", "--input-type=module", "-e",
                                     f'import {{ AGORA, CFG, PAGAMENTOS }} from "{APOIO_FINANCEIRO}"; console.log(JSON.stringify({{ AGORA, CFG, PAGAMENTOS }}));'],
                                    capture_output=True, text=True, encoding="utf-8", check=True).stdout.strip()
# o que as cenas usam: pintar uma aba direto, mudar a hora do relogio do app e criar processos de exemplo
AJUDANTES = """
function __ir(rota, sub) {
  T.rota = rota; if (sub) T.subs[rota] = sub;
  if (rota !== "planos") { T.planoAberto = null; T.processoAberto = null; }
  desenhoAnterior = null; desenhar();   // sem transicao: o desenho anterior e esquecido
  entrarNaAba(rota);                     // o que a aba busca ao entrar (Memoria, Hangar)
  desenhoAnterior = null; desenhar();
}
function __hora(h, m) { const d = new Date(); d.setHours(h, m || 0, 0, 0); const ms = d.getTime(); Date.now = () => ms; }
/* duas gravacoes guardadas no aparelho que nao subiram: uma do processo pr-1, outra de um processo apagado (so na memoria) */
function __guardadas() {
  const g = (id, processo, nome) => procGuardadas.set(id, { id, processo, dono: procDono(), blob: new Blob(["x"], { type: "audio/webm" }), nome, tipo: "audio/webm",
    criadoEm: agora(), inicio: agora(), duracao: "01:05", caminho: "", enviando: false, tentouEm: agora() });
  g("gv-1", "pr-1", "Gravação 12/12/2026 10:15");
  g("gv-2", "apagado", "Gravação da ligação com um nome bem comprido, gravada quando a internet tinha caído");
}
/* as fichas do ceu do Hoje: uma tarefa feita hoje (as milhas) e 4 dias seguidos (a sequencia) */
function __fichas() {
  Banco.cfg({ sequencia: { dia: diaISO(), dias: 4 } });
  if (!PV.itens.has("c-feita")) Banco.item(novoItem({ id: "c-feita", titulo: "Café com o contador", lista: "proximas", hoje: diaISO(), feitoEm: agora(), exemplo: true }));
}
/* a semana da Agenda cheia: dois lembretes as 15h (lado a lado), um de titulo comprido, uma feita e um lembrete de madrugada */
function __agenda() {
  const hoje = diaISO(), it = c => Banco.item(novoItem(Object.assign({ lista: "proximas", exemplo: true }, c)));
  it({ titulo: "Ligar para o banco", quando: hoje + "T15:00" });
  it({ titulo: "Um nome bem comprido, com palavras grandes e umapalavragiganteseminterrupcaonenhumaquenaocabe", quando: hoje + "T15:00", minutos: 60 });
  it({ titulo: "Café com o contador", dia: hoje, feitoEm: agora() });
  it({ titulo: "Remédio da madrugada", quando: hoje + "T05:00" });
  it({ titulo: "Separar as notas", dia: hoje });
  T.agenda = null;
}
/* a Agenda cheia: a de sempre mais sete tarefas sem horario hoje (titulos de tamanhos diferentes, uma feita, uma com prazo hoje) */
function __agendaCheia() {
  __agenda();
  const hoje = diaISO(), it = c => Banco.item(novoItem(Object.assign({ lista: "proximas", exemplo: true, dia: hoje }, c)));
  it({ titulo: "Pagar a fatura" }); it({ titulo: "Responder o e-mail da contadora sobre o fechamento do mês" }); it({ titulo: "Ligar" });
  it({ titulo: "Renovar o seguro do carro", prazo: hoje }); it({ titulo: "Comprar presente", feitoEm: agora() });
  it({ titulo: "Marcar o dentista para a semana que vem, de preferência de manhã" }); it({ titulo: "Arrumar a mesa" });
  T.agenda = null;
}
/* Memoria › Listas: uma lista com item dentro de item (4 niveis), ticados, uma tarefa, um nome comprido e um link, no
   formato pedido; ela fica aberta. Um dia ganha um item com o mesmo nome comprido. */
function __lista(ver) {
  const L = criarLista({ nome: "Filmes e séries para ver com calma" }).lista, g = (t, mais) => guardarNaLista(L.id, [Object.assign({ titulo: t }, mais || {})]).itens[0];
  const a = g("Interestelar"), b = g("Breaking Bad"), b1 = g("Temporada 1", { dentroDe: b.id }), b2 = g("Temporada 2", { dentroDe: b.id });
  const b3 = g("Episódio final, o mais comentado", { dentroDe: b2.id }); g("Os bastidores", { dentroDe: b3.id });
  g("Um nome bem comprido, com palavras grandes e umapalavragiganteseminterrupcaonenhumaquenaocabe", { nota: "Ver em https://exemplo.com/um-endereco-bem-comprido-para-testar" });
  const c = g("A Chegada"), t = g("Comprar o ingresso do cinema");
  ticarItemDaLista(c.id, true); ticarItemDaLista(b1.id, true);
  moverNaLista(a.id, { coluna: L.colunas[1].id });
  itemViraTarefa(t.id, { modo: "sem" });
  guardarNaLista(LISTA_UMDIA, [{ titulo: "Um nome bem comprido, com palavras grandes e umapalavragiganteseminterrupcaonenhumaquenaocabe" }]);
  editarLista(L.id, { ver, relembrar: true });
  lsAbrir(L.id);
  __ir("memoria", "listas");
}
/* o relogio vai para o dia dos testes (08/01/2027, 08:00) e entram os financeiros e os pagamentos deles */
function __financeiro() {
  const F = __FIXTURE;
  Date.now = () => F.AGORA;
  Banco.cfg(F.CFG);
  for (const p of F.PAGAMENTOS) Banco.pagamento(copia(p));
}
function __processos() {
  const dia = n => diaISO(new Date(agora() + n * 864e5)), antes = horas => agora() - horas * 36e5;
  Banco.processo(procNovo({ id: "pr-1", titulo: "Reclamação da entrega atrasada", com: "Transportadora Rápida", prazoResposta: dia(1), nota: "Pedido 4471, atendente Júlia",
    protocolos: [{ id: "pp1", codigo: "2026-123456789", descricao: "Primeira ligação", em: antes(50) }, { id: "pp2", codigo: "PROTOCOLO-0001-2026-ATENDIMENTO-DIGITAL-SEGUNDA-VIA", descricao: "O do chat", em: antes(2) }],
    eventos: [{ id: "e1", t: antes(50), texto: "Liguei e abri a reclamação. Disseram que respondem em até 5 dias úteis.", anexos: [] },
      { id: "e2", t: antes(26), texto: "Ligaram de volta", anexos: [{ caminho: "x/gravacao.webm", tipo: "audio/webm", nome: "Gravação de 01:12" }] },
      { id: "e3", t: antes(3), texto: "Mandaram e-mail pedindo a nota fiscal", anexos: [{ caminho: "x/nota.pdf", tipo: "application/pdf", nome: "nota-fiscal-4471-segunda-via-transportadora.pdf" }] }] }));
  Banco.processo(procNovo({ id: "pr-2", titulo: "Abertura da conta PJ", com: "Banco", estado: "esperando", prazoResposta: dia(-1) }));
  Banco.processo(procNovo({ id: "pr-3", titulo: "Guia do convênio", com: "Convênio", estado: "resolvido", resolvidoEm: antes(30) }));
  Banco.item(novoItem({ titulo: "Mandar a nota fiscal para a transportadora", lista: "proximas", processo: "pr-1", exemplo: true }));
  Banco.item(novoItem({ titulo: "Resposta do banco", lista: "aguardando", quem: "Banco", processo: "pr-2", exemplo: true }));
}
"""
# nome: (codigo, o que tem de estar na tela). "seletor|texto": o seletor visivel, com esse texto.
CENAS = {
    "hoje": ('T.subs.hoje = "hoje"; __fichas(); desenhar();', ['#abas [data-ir="hoje"][aria-current="page"]', ".ceu-do-dia", ".ceu-chip|4 dias seguidos", '.segmento[aria-pressed="true"]|Hoje']),
    # 4.8: o cartao Agora mora no segmento Agora (o primeiro); o fim da fila de hoje oferece os proximos dias; e o modo Proximos dias, com o chip do dia
    "hoje-agora": ('T.torre.modo = "hoje"; T.torre.pulados = []; __ir("hoje", "agora");', ['.segmento[aria-pressed="true"]|Agora', ".agora-cartao", ".agora-contador|de hoje", '.agora-cartao [data-acao="agora-proximo"]']),
    "agora-fim": ('T.torre.modo = "hoje"; var x = missaoAgora(T.torre.ctx, T.torre.min, T.quem); T.torre.pulados = [x.missao, ...x.fila].map(i => i.id); __ir("hoje", "agora");',
                  [".agora-cartao", '.agora-cartao [data-acao="agora-dias"]|Ver os próximos dias', '.agora-cartao [data-acao="agora-recomecar"]|Recomeçar']),
    "agora-dias": ('Banco.item(novoItem({ titulo: "Mandar o orçamento", lista: "proximas", hoje: diaISO(new Date(agora() + 864e5)), exemplo: true })); T.torre.modo = "dias"; T.torre.pulados = []; __ir("hoje", "agora");',
                   [".agora-cartao", ".agora-contador|dos próximos dias", ".agora-contador .etq", '.agora-cartao [data-acao="agora-recomecar"]|Voltar para hoje']),
    "hoje-noite": ('T.subs.hoje = "hoje"; __hora(21); __fichas(); document.documentElement.dataset.theme = "dark"; desenhoAnterior = null; desenhar();', [".ceu-do-dia.noite", '.segmento[aria-pressed="true"]|Hoje', ".ceu-chip|milhas hoje"]),
    "amanha": ('__ir("hoje", "amanha");', ['.segmento[aria-pressed="true"]|Amanhã', ".sem-cab .rotulo|Amanhã"]),
    "semana": ('__ir("hoje", "semana");', ['.segmento[aria-pressed="true"]|Semana', ".sem-grade"]),
    # Hoje › Agenda (4.3), so para olhar: a semana com os dois lembretes das 15h lado a lado e a linha do agora; o mes
    "agenda-semana": ('__hora(10, 30); __agenda(); __ir("hoje", "agenda");',
                      ['.segmento[aria-pressed="true"]|Agenda', '[data-acao="agenda-modo"][aria-pressed="true"]|Semana', ".ag-semana .ag-col.hoje .ag-agora",
                       ".ag-col.hoje .ag-ev.lembrete|Ligar para o banco", ".ag-diainteiro .ag-ev.prazo|vence"]),
    "agenda-cheia": ('__hora(10, 30); __agendaCheia(); __ir("hoje", "agenda");',
                     ['.ag-semana .ag-col.hoje .ag-agora', '.ag-diainteiro .ag-mais-cima[data-v="abrir"]|+']),
    "agenda-cheia-aberta": ('__hora(10, 30); __agendaCheia(); __ir("hoje", "agenda"); ACOES["agenda-cima"]({ v: "abrir" });',
                            ['.ag-diainteiro .ag-mais-cima[data-v="fechar"]', ".ag-diainteiro .ag-ev .ag-ev-m"]),
    "agenda-mes": ('__agenda(); T.agenda = { modo: "mes", inicio: diaISO().slice(0, 8) + "01", filtros: { lembretes: true, dia: true, prazos: true, blocos: true } }; __ir("hoje", "agenda");',
                   ['[data-acao="agenda-modo"][aria-pressed="true"]|Mês', ".ag-mes .ag-mdia.hoje", ".ag-mdia.hoje .ag-mi.prazo|vence", ".ag-mdia.hoje .ag-mais"]),
    "entrada": ('Banco.item(novoItem({ titulo: "%s", lista: "entrada", exemplo: true })); __ir("entrada");' % LONGO,
                ['#abas [data-ir="entrada"][aria-current="page"]', ".ent-captura", ".ent-triar"]),
    "triagem": ('abrirTriagem();', ["#folha.triagem .folha-cab h2|Triagem", ".tri-colunas"]),
    # 5.6: a ficha inteira dentro da triagem (Agendar), com o titulo comprido; e a mesma com o dia e os avisos postos
    "triagem-ficha": ('Banco.item(novoItem({ id: "tf-1", titulo: "%s", lista: "entrada", exemplo: true })); abrirTriagem("tf-1"); triar("agendar");' % LONGO,
                      ["#folha.triagem .folha-cab h2|Triagem", "#folha .ficha-corpo #e-dia", '#folha [data-acao="tri-ficha-voltar"]|Voltar', '#folha [data-acao="ficha-mais"]',
                       '#folha .rodape [data-acao="concluir"]|Concluir', '#folha [data-acao="salvar-item"]|Salvar e próximo']),
    "triagem-avisar": ('Banco.item(novoItem({ id: "tf-2", titulo: "Renovar o seguro da Ana", lista: "entrada", exemplo: true })); abrirTriagem("tf-2"); triar("agendar"); '
                       'var E = folhaAtual.E; E.dia = diaMais(agora(), 30); E.avisar = [10, 5, 1]; redesenharFolha("#nenhum"); document.getElementById("e-avisar-trecho").scrollIntoView({ block: "center" });',
                       ['#folha [data-acao="ficha-avisar"][aria-pressed="true"]|10 dias', "#e-avisar-trecho p.sub|10 dias antes", '#folha [data-acao="salvar-item"]|Salvar e próximo']),
    # 5.6: a linha Avisar antes da ficha: com avisos e o campo do + outro (um ja passou), e sem data (desligada)
    "ficha-avisar": ('Banco.item(novoItem({ id: "av-1", titulo: "Renovar o seguro da Ana", lista: "proximas", dia: diaMais(agora(), 8), avisarAntes: [10, 5, 3, 1], exemplo: true })); abrirEdicao("av-1"); '
                     'folhaAtual.E.avisarOutro = true; redesenharFolha("#nenhum"); document.getElementById("e-avisar-trecho").scrollIntoView({ block: "center" });',
                     ['#folha [data-acao="ficha-avisar"][aria-pressed="true"]|10 dias', '#folha [data-acao="ficha-avisar-outro"]|+ outro', "#e-avisar-dias", "#e-avisar-trecho p.sub|já passou"]),
    "ficha-avisar-semdata": ('Banco.item(novoItem({ id: "av-2", titulo: "Sem data ainda", lista: "proximas", exemplo: true })); abrirEdicao("av-2"); lembrarDobra("fx-quando-av-2", true); '
                             'redesenharFolha("#nenhum"); document.getElementById("e-avisar-trecho").scrollIntoView({ block: "center" });',
                             ['#folha [data-acao="ficha-avisar"][disabled]|10 dias', "#e-avisar-trecho p.sub|Ponha um dia"]),
    # 5.6: o bloco Avisos antecipados do Hoje (um de titulo comprido, um de amanha, sem o Adiar) e a folha de Adiar aviso
    "hoje-avisos": ('Banco.item(novoItem({ id: "aa-1", titulo: "%s", lista: "proximas", dia: diaMais(agora(), 5), avisarAntes: [10], exemplo: true })); '
                    'Banco.item(novoItem({ id: "aa-2", titulo: "Pagar a anuidade da Ana", lista: "proximas", dia: diaMais(agora(), 1), avisarAntes: [5], exemplo: true })); '
                    '__ir("hoje", "hoje"); document.querySelector(\'[data-secao="avisos-antecipados"]\').scrollIntoView({ block: "center" });' % LONGO,
                    ['[data-secao="avisos-antecipados"] h2|Avisos antecipados', '[data-acao="aa-adiar"]|Adiar aviso', '[data-acao="aa-abrir"]|Abrir tarefa', '[data-acao="aa-visto"]|Já vi']),
    "aviso-adiar": ('Banco.item(novoItem({ id: "aa-3", titulo: "Pagar a anuidade da Ana", lista: "proximas", dia: diaMais(agora(), 5), avisarAntes: [10], exemplo: true })); __ir("hoje", "hoje"); abrirAdiarAviso("aa-3");',
                    ["#folha .folha-cab h2|Adiar aviso", '#folha [data-o="amanha"]|Amanhã', "#folha #aa-dia"]),
    # Listas: a faixa "Foram direto para as listas" (nome comprido) e a Numa lista da triagem, com Um dia primeiro
    "entrada-pelo-nome": ('criarLista({ nome: "Filmes" }); for (const t of ["lista filmes Interestelar", "lista filmes %s"]) Banco.item(novoItem({ titulo: t, lista: "entrada", exemplo: true })); '
                          'levarPeloNome(agora()); __ir("entrada");' % LONGO,
                          [".ent-pelo-nome h2|Foram direto para as listas", '.ent-levado [data-acao="ent-voltar"]|Voltar para a Entrada', ".ent-triar"]),
    "triagem-lista": ('criarLista({ nome: "Filmes" }); criarLista({ nome: "%s" }); abrirTriagem(); triar("lista");' % LONGO[:60],
                      ["#folha .tri-passo h3|Numa lista", '#folha [data-acao="tri-lista"][data-lista="umdia"]|Um dia', '#folha [data-acao="tri-voltar"]']),
    "acoes-todas": ('for (const [t, l] of [["Ligar para o dentista", "aguardando"], ["Ler o livro", "umdia"]]) Banco.item(novoItem({ titulo: t, lista: l, exemplo: true })); __ir("acoes", "todas");',
                    ['#abas [data-ir="acoes"][aria-current="page"]', '[data-acao="acoes-sub"][aria-pressed="true"]|Todas']),
    "filtrar": ('T.fData = "com"; T.fRota = "saude"; __ir("acoes", "proximas"); abrirFiltros();',
                ['[data-acao="acoes-sub"][aria-pressed="true"]|Próximas', "#folha .folha-cab h2|Filtrar"]),
    "matriz": ('__ir("acoes", "matriz");', ['[data-acao="acoes-sub"][aria-pressed="true"]|Matriz', ".matriz .quad.q3"]),
    "ficha": ('var it = PV.itens.get("ex-12"); it.nota = "Ver https://exemplo.com/um-endereco-bem-comprido-para-testar-a-quebra e guardar"; Banco.item(it); abrirEdicao("ex-12");',
              ["#folha.ficha-tarefa .ficha-corpo", "#folha textarea.ficha-titulo"]),
    # os passos da tarefa (4.3): cada passo e uma tarefa, na lista da ficha da mae, com o titulo comprido e um link na nota
    "ficha-passos": ('var p = PV.itens.get("p-ex-4-ex-s2"); p.titulo = "%s"; p.nota = "Ver https://exemplo.com/precos-do-concorrente-com-um-endereco-bem-comprido e anotar"; '
                     'p.prazo = diaISO(); Banco.item(p); abrirEdicao("ex-4"); document.getElementById("fx-passos-ex-4").scrollIntoView();' % LONGO,
                     ["#folha.ficha-tarefa .passos-lista .passo-linha .ficha", "#folha .dobra-titulo .conta|1/2"]),
    "ficha-passos-ordem": ('Banco.item(novoItem({ id: "p-ex-4-x3", titulo: "%s", lista: "proximas", pai: "ex-4", ordem: 2, exemplo: true })); abrirEdicao("ex-4"); '
                           'folhaAtual.E.ordenando = true; redesenharFolha("#nenhum"); document.getElementById("fx-passos-ex-4").scrollIntoView();' % LONGO,
                           ['#folha .passos-lista[data-solta="passos:ex-4"] .passo-linha .setas', '#folha [data-acao="passos-ordem"]|Pronto']),
    "ficha-passo": ('var m = PV.itens.get("ex-4"); m.titulo = "%s"; Banco.item(m); abrirEdicao("p-ex-4-ex-s2");' % LONGO,
                    ['#folha .passo-de [data-acao="ficha-abrir-mae"]']),
    "dividir": ('abrirAgora("ex-4"); abrirDividir("ex-4", { fazer: true });', ["#folha .folha-cab h2|Dividir", '#folha [data-acao="agora-passo"]|Fazer este']),
    # a tarefa com passo aberto da o lugar ao passo da vez, com o nome dela em cima: Vencidos e Montar o dia
    "vencidos-passo": ('var m = PV.itens.get("ex-4"); m.titulo = "%s"; m.prazo = diaISO(new Date(agora() - 864e5)); Banco.item(m); __ir("acoes", "vencidos");' % LONGO,
                       ['[data-acao="acoes-sub"][aria-pressed="true"]|Vencidos', '#palco [data-id="p-ex-4-ex-s2"] .de-mae']),
    "dia135-passo": ('abrirDia135();', ["#folha .folha-cab h2|Montar o dia", '#folha [data-id="p-ex-4-ex-s2"] .de-mae']),
    "agora": ('abrirAgora("ex-4");', ["#folha .folha-cab h2|Agora", "#folha .escolhas"]),
    "quando": ('abrirQuando("ex-13");', ["#folha.pequena .folha-cab h2|Quando", "#q-quando"]),
    "tempo": ('abrirTempo({ item: "ex-4", sub: null, titulo: "Exemplo: revisar preços da coleção nova" });', ["#folha.pequena .folha-cab h2|Tempo!"]),
    "fim-bloco": ('for (const t of ["Ligar para o banco antes das 16h, sem falta, e confirmar o boleto", "Pagar o boleto"]) Banco.item(novoItem({ titulo: t, lista: "proximas", bloco: { dia: diaISO(), id: "h0900" }, exemplo: true })); '
                  'abrirFimDeBloco(diaISO(), "h0900");', ["#folha .folha-cab h2|Fim de bloco", "#folha .fim-linha"]),
    "torre": ('abrirTorre();', ["#folha .folha-cab h2|Torre de controle"]),
    "planos": ('__ir("planos", "voos");', ['#abas [data-ir="planos"][aria-current="page"]', '[data-acao="planos-sub"][aria-pressed="true"]|Voos', ".plano-cartao"]),
    "plano": ('var p = copia(PV.planos.get("ex-plano")); p.escalas[1].nome = "%s"; Banco.plano(p); var o = PV.itens.get("ex-2"); o.nota = "Ver https://exemplo.com/um-endereco-bem-comprido-para-testar e guardar"; levarParaOPlano(o, "ex-plano"); Banco.item(o); '
              'Banco.plano(novoPlano({ id: "pousado", exemplo: true, estado: "pousou", destino: "Exemplo: modelos desenhados", chega: [{ plano: "ex-plano", escala: "ex-e1" }] })); '
              'Banco.item(novoItem({ titulo: "Solto, sem escala", lista: "passo", plano: "ex-plano", exemplo: true })); T.planoAberto = "ex-plano"; __ir("planos");' % LONGO,
              ['#abas [data-ir="planos"][aria-current="page"]', ".pl-cab .pl-destino", ".linha-tempo"]),
    "assistente-2": (ASSIST + 'W.p.rasc.passo = 2; W.aberta = "w1"; redesenharFolha("#nenhum");', ["#folha.cheia #w-escala", "#folha .det"]),
    "hangar": ('__ir("planos", "hangar");', ['[data-acao="planos-sub"][aria-pressed="true"]|Hangar', ".hg"]),
    "mapa": ('for (const c of mapaChaves(mapaArvore("")).filter(c => /\\/(p:[^/]+|d)$/.test(c))) mpLembrar(c, true); __ir("planos", "mapa");', ['[data-acao="planos-sub"][aria-pressed="true"]|Mapa', ".mp-torre|TORRE", "span.mp-rota"]),
    "mapa-aberto": ('Banco.plano(novoPlano({ id: "mp-longo", exemplo: true, destino: "%s", chega: [{ plano: "ex-voo", escala: "ex-v2" }], escalas: Array.from({ length: 12 }, (_, k) => ({ id: "mp-e" + k, nome: "Escala bem comprida número " + k, feita: k < 3 })) })); '
                    'Banco.plano(novoPlano({ id: "mp-fundo", exemplo: true, destino: "%s", chega: [{ plano: "mp-longo", escala: "mp-e5" }], escalas: [{ id: "mp-f1", nome: "%s", feita: false }] })); '
                    'Banco.item(novoItem({ id: "mp-ft", exemplo: true, titulo: "%s", lista: "proximas", plano: "mp-fundo", escala: "mp-f1" })); '
                    'Banco.item(novoItem({ id: "mp-fp", exemplo: true, titulo: "%s", lista: "proximas", pai: "mp-ft", ordem: 0 })); '
                    'for (const c of mapaChaves(mapaArvore(""))) mpLembrar(c, true); __ir("planos", "mapa");' % (LONGO, LONGO, LONGO, LONGO, LONGO),
                    [".mp-torre|TORRE", ".mp-placar", ".mp-passo-plano|passo do plano", ".mp-rotulo|Conexões que chegam aqui", '.mp-linha[data-chave="patio"]',
                     '.mp-linha[style="--nivel:8"]', '.mp-linha[style="--nivel:9"]']),
    # a ficha de um passo: o caminho fundo (rota > tres planos > Escala > mae > esta tarefa), o Ver no mapa no alto e a lista com a mae
    "mapa-ficha-passo": (MAPA_FICHA + 'abrirEdicao("mf-t1");',
                         ["#folha .mp-caminho", '#folha .mp-caminho [aria-current="page"]|esta tarefa', '#folha .mp-ver [data-acao="ficha-ver-no-mapa"]|Ver no mapa',
                          "#folha .mp-ligacoes", '#folha .mp-ligacoes [data-acao="ficha-abrir-mae"]']),
    # a ficha da mae: a lista com o plano (bolinhas), a escala, os passos e o processo com o "?"; o Ver no mapa no alto
    "mapa-ficha-mae": (MAPA_FICHA + 'abrirEdicao("mf-t"); document.getElementById("fx-ligacoes-mf-t").scrollIntoView();',
                       ["#folha .mp-caminho", "#folha .mp-ligacoes span.mp-rota", "#folha .mp-ligacoes .mp-passos", '#folha .mp-ligacoes [data-acao="ficha-abrir-processo"]',
                        '#folha .mp-ligacoes [data-ajuda="processo"]', '#folha .mp-ver [data-acao="ficha-ver-no-mapa"]|Ver no mapa']),
    # a anotacao: sem a secao Ligacoes, o Ver no mapa no alto, como nas outras fichas
    "mapa-anotacao": ('abrirEdicao("ex-anot");', ['#folha .mp-ver [data-acao="ficha-ver-no-mapa"]|Ver no mapa']),
    # toda linha acesa (o pior caso do contraste da linha do Ver no mapa, inclusive o passo do plano)
    "mapa-acesa": (MAPA_FICHA + 'for (const c of mapaChaves(mapaArvore(""))) mpLembrar(c, true); __ir("planos", "mapa"); for (const l of document.querySelectorAll(".mp-linha")) l.classList.add("mp-acesa");',
                   [".mp-linha.mp-acesa", ".mp-passo-plano.mp-acesa"]),
    "grade": ('abrirGrade();', ["#folha .folha-cab h2|Grade de slots"]),
    "processos": ('__processos(); __ir("planos", "processos");', ['[data-acao="planos-sub"][aria-pressed="true"]|Processos', ".proc-cartao"]),
    "processo": ('__processos(); T.processoAberto = "pr-1"; __ir("planos", "processos");', ['#abas [data-ir="planos"][aria-current="page"]', ".proc-protocolos .proc-protocolo", ".proc-novo-ev"]),
    "processo-guardada": ('__processos(); __guardadas(); T.processoAberto = "pr-1"; __ir("planos", "processos");', [".proc-guardada|Gravação não enviada", '[data-acao="proc-reenviar"]|Tentar enviar de novo']),
    "processos-sem-processo": ('__processos(); __guardadas(); __ir("planos", "processos");', [".secao h2|Gravações sem processo", '[data-acao="proc-guardada-entrada"]|Mandar para a Caixa de entrada']),
    "listas-lista": ('__lista("lista");', ['[data-acao="memoria-sub"][aria-pressed="true"]|Listas', '.ls-cab h2|Filmes e séries', '[data-acao="ls-formato"][aria-pressed="true"]|Lista', ".ls-dentro .ficha"]),
    "listas-tick": ('__lista("tick"); ACOES["ls-ticados"]({ lista: lsAberta() });', ['[data-acao="ls-formato"][aria-pressed="true"]|Com tick', '.ficha [data-acao="ls-ticar"]', ".ls-ticados[open]"]),
    "listas-quadro": ('__lista("quadro");', ['[data-acao="ls-formato"][aria-pressed="true"]|Kanban', ".ls-quadro .ls-col", ".ls-cartao .de-mae"]),
    "listas-arvore": ('__lista("arvore");', ['[data-acao="ls-formato"][aria-pressed="true"]|Organograma', ".ls-arvore .ls-no", '.ls-ramo[aria-expanded="true"]']),
    "listas-ordem": ('__lista("lista"); ACOES["ls-ordenar"]({ lista: lsAberta() });', ['[data-acao="ls-ordenar"]|Pronto', '[data-acao="ls-ordem"]']),
    "listas-colunas": ('__lista("quadro"); ACOES["ls-colunas"]({ lista: lsAberta() });', ["#folha .folha-cab h2|Colunas do kanban", "#ls-col-0"]),
    "listas-menu": ('__lista("lista"); ACOES["ls-menu"]({ lista: lsAberta() });', ['#folha [data-acao="ls-fileira"]', '#folha [data-acao="ls-apagar"]']),
    # o toque no item (Task 5): a folha com as escolhas e o Abrir o site, o Colocar dentro de…, o Virar tarefa com prazo e
    # a caixa do assistente que leva os de dentro
    "listas-item": ('__lista("lista"); abrirItemDaLista(itensDaLista(lsAberta()).find(i => i.titulo.startsWith("Um nome")).id);',
                    ["#folha .folha-cab h2|Item da lista", '#folha [data-acao="ls-virar-tarefa"]|Virar tarefa', "#folha a.escolha|Abrir o site", '#folha [data-acao="ls-lixo"]|Lixo']),
    "listas-colocar": ('__lista("lista"); ACOES["ls-colocar"]({ id: itensDaLista(lsAberta()).find(i => i.titulo === "Os bastidores").id });',
                       ["#folha .folha-cab h2|Colocar dentro de", "#folha .ls-alvo|Solto na lista", "#folha .ls-alvo small|Ele já está dentro deste"]),
    "listas-virar-tarefa": ('__lista("lista"); abrirVirarTarefa(itensDaLista(lsAberta()).find(i => i.titulo === "Breaking Bad").id);',
                            ["#folha .folha-cab h2|Virar tarefa", "#folha #vt-prazo", '#folha [data-acao="vt"]|Sem data']),
    "listas-levar": ('__lista("lista"); virarPlano(itensDaLista(lsAberta()).find(i => i.titulo === "Breaking Bad").id);',
                     ["#folha #w-levar", "#folha .as-levar|Levar o item de dentro como passo"]),
    # a lembranca no Hoje: um item de dentro (com o nome do de cima) e o nome comprido. Os cartoes da vez moram na pagina (LB)
    # o bloco Sem data: a de Proximas, com o titulo comprido; a ajuda e o total
    "hoje-semdata": ('Banco.item(novoItem({ id: "sd-1", titulo: "%s", lista: "proximas", importante: true, exemplo: true })); SD.pedida = false; SD.id = "sd-1"; T.subs.hoje = "hoje"; __ir("hoje"); '
                     'document.querySelector(\'[data-secao="semdata"]\').scrollIntoView();' % LONGO,
                     ['[data-secao="semdata"] h2|Sem data', '[data-secao="semdata"] .lb-cartao|sem data', '[data-secao="semdata"] [data-acao="hj-sd-data"]|Dar data',
                      '[data-secao="semdata"] [data-acao="hj-sd-outra"]|Ver outra']),
    "hoje-lembranca": ('__lista("lista"); var __L = itensDaLista(lsAberta()); LB.pedida = false; LB.dispensados = []; '
                       'LB.ids = [__L.find(i => i.titulo === "Os bastidores").id, __L.find(i => i.titulo.startsWith("Um nome")).id]; T.subs.hoje = "hoje"; __ir("hoje");',
                       ['[data-secao="lembranca"] h2|Para relembrar', ".lb-cartao .de-mae|Episódio final", '.lb-cartao [data-acao="hj-lemb-hoje"]|Fazer hoje',
                        '.lb-cartao [data-acao="hj-lemb-data"]|Marcar data', '.lb-cartao [data-acao="hj-lemb-nao"]|Agora não']),
    "acoes-umdia": ('__lista("lista"); __ir("acoes", "umdia");', ['[data-acao="acoes-sub"][aria-pressed="true"]|Um dia', ".ls-cab h2|Um dia", '[data-acao="ls-formato"]']),
    "memoria": ('__ir("memoria", "anotacoes");', ['#abas [data-ir="memoria"][aria-current="page"]', '[data-acao="memoria-sub"][aria-pressed="true"]|Anotações']),
    "progresso": ('for (var k = 0; k < 6; k++) Banco.item(novoItem({ titulo: "Feita " + k, lista: "feito", feitoEm: agora() - k * 864e5 / 2, plano: k % 2 ? "ex-plano" : null, exemplo: true })); __ir("memoria", "progresso");', ['#abas [data-ir="memoria"][aria-current="page"]', '[data-acao="memoria-sub"][aria-pressed="true"]|Progresso', '[data-acao="progresso-modo"][aria-pressed="true"]|Semana', ".pg-barra", ".pg-total"]),
    "performance": ('const L = criarLista({ nome: "Filmes e séries para ver com calma" }).lista; const dia = 864e5, it = (n, atras, mais) => Banco.item(novoItem(Object.assign({ titulo: "Feita " + n, lista: "feito", feitoEm: agora() - atras * dia, exemplo: true }, mais))); '
                    'for (let k = 0; k < 24; k++) it(k, [0, 0, 1, 2, 7, 8, 9, 31][k % 8], { plano: k % 2 ? "ex-plano" : null, rota: ["saude", "pessoal", "trabalho", null][k % 4], colecao: k % 3 ? "" : L.id }); '
                    'Banco.item(novoItem({ titulo: "Vencida", lista: "proximas", prazo: diaISO(new Date(agora() - 2 * dia)), exemplo: true })); T.performance = { recorte: "geral" }; __ir("memoria", "performance");',
                    ['[data-acao="memoria-sub"][aria-pressed="true"]|Performance', ".pf-destaque .pf-seta", ".pf-geral|Atrasadas agora", '[data-acao="performance-recorte"][aria-pressed="true"]|Geral', ".pf-tabela th|Sem área", ".pf-tabela th|Filmes e séries"]),
    "registro": ('T.rota = "memoria"; T.subs.memoria = "registro"; desenhoAnterior = null; Promise.resolve(carregarRegistro()).then(() => { R.estado = "ok"; R.fim = true; var ago = m => new Date(Date.now() - m * 60000).toISOString(); '
                 'R.linhas = [{ id: 3, tabela: "itens", alvo: "ex-8", acao: "mudou", em: ago(5), feito_em: null, aparelho: "abc12345", titulo: "Ligar para o banco", campos: { prazo: [null, "2026-12-20"] }, origem: "app", agente: null, via: null, lugar: { lat: -23.55052, lon: -46.63331, precisao: 35 } }, '
                 '{ id: 2, tabela: "config", alvo: "rota.saude", acao: "criou", em: ago(90), feito_em: null, aparelho: "abc12345", titulo: null, campos: { "rota.saude": [null, { nome: "Saúde" }] }, origem: "site", agente: null, via: null, lugar: null }, '
                 '{ id: 1, tabela: "itens", alvo: "ex-x", acao: "apagou", em: ago(1500), feito_em: null, aparelho: "zzz99999", titulo: "Renovar o contrato de aluguel do escritório da avenida paulista com a imobiliária e conferir todas as cláusulas", campos: { titulo: ["Renovar o contrato", null] }, origem: "site", agente: null, via: null, lugar: null }]; desenhar(); });',
                 ['#abas [data-ir="memoria"][aria-current="page"]', '[data-acao="memoria-sub"][aria-pressed="true"]|Registro', ".ficha.log"]),
    "busca": ('__processos(); var B = busAbrir(); B.termo = "transportadora"; redesenharFolha("#nenhum");', ["#folha .folha-cab h2|Buscar em tudo", "#folha .bus-grupo"]),
    # 5.7: a aba Financeiro (todos os financeiros), o resumo do mes, a ficha, o cartao do Hoje e a folha Importar
    "financeiro": ('__financeiro(); FIN.sel = null; FIN.parte = "vencimentos"; __ir("financeiro");',
                   ['#abas [data-ir="financeiro"][aria-current="page"]', ".fin-nome|Empresa", '[data-secao="fin-atrasados"]|Atrasados', '[data-acao="fin-paguei"]|Paguei']),
    "financeiro-resumo": ('__financeiro(); FIN.sel = null; FIN.parte = "resumo"; __ir("financeiro");',
                          ['#abas [data-ir="financeiro"][aria-current="page"]', ".fin-mesnav|janeiro", '[data-secao="fin-res-totais"]|A pagar', '[data-secao="fin-res-antes"]|meses anteriores']),
    "financeiro-ficha": ('__financeiro(); __ir("financeiro"); abrirPagamento("p2");',
                         ["#folha .folha-cab h2|Pagamento", "#folha #pag-antecipa", '#folha [data-acao="pag-salvar"]|Salvar', '#folha [data-acao="pag-paguei"]|Paguei']),
    "financeiro-hoje": ('__financeiro(); T.subs.hoje = "hoje"; __ir("hoje"); document.querySelector(\'[data-secao="financeiro-hoje"]\').scrollIntoView({ block: "center" });',
                        ['[data-secao="financeiro-hoje"] h2|Financeiro', ".fin-hoje-linha|vencem hoje"]),
    "financeiro-importar": ('__financeiro(); __ir("financeiro"); abrirImportar("pessoal"); var I = folhaAtual.IMP; I.nome = "contas.csv"; '
                            'I.linhas = [["Para", "Valor", "Vencimento", "Grupo", "Categoria"], ["Telefone", "89,90", "20/01/2027", "Ana", "Comunicação"], '
                            '["Internet", "99,90", "08/01/2027", "Ana", ""], ["Um nome bem comprido de conta para pagar todo mês", "12.345,67", "31/01/2027", "Eu", "Energia"], '
                            '["Sem data", "10,00", "", "", ""]]; I.mapa = adivinharColunas(I.linhas[0]); redesenharFolha("#nenhum");',
                            ["#folha .folha-cab h2|Importar", "#folha .imp-linha|parece repetido", '#folha [data-acao="fin-imp-importar"]|Importar 2']),
    "ajustes": ('ajAbrir();', ["#folha.ajustes .folha-cab h2|Ajustes", "#folha .aj-blocos"]),
    # os gatilhos do Ditado (4.6): so dados de exemplo, links de https://exemplo.com
    "gatilhos": ('Banco.cfg({ "ditado.gatilhos": [{ frase: "Pesquisar produto", atalho: "pp", link: "https://exemplo.com/busca?q={busca}" }, { frase: "Abrir o painel de pedidos da loja de exemplo com um nome bem comprido", atalho: "", link: "https://exemplo.com/um/endereco/bem/comprido/para/testar/a/quebra/da/linha?pedido={busca}" }] }); abrirGatilhos();',
                 ["#folha .folha-cab h2|Gatilhos do Ditado", "#folha .escolha .etq.mono|pp", '#folha [data-acao="gat-novo"]|Criar um gatilho']),
    "gatilho-editor": ('Banco.cfg({ "ditado.gatilhos": [{ frase: "Pesquisar produto", atalho: "pp", link: "https://exemplo.com/busca?q={busca}" }] }); abrirEditorDeGatilho(null); '
                       'document.getElementById("gat-frase").value = "Pesquisar produto"; document.getElementById("gat-atalho").value = "pp"; document.getElementById("gat-link").value = "exemplo.com/sem-http"; '
                       'botoesMudaramEm = 0; ACOES["gat-salvar"]();',
                       ["#folha .folha-cab h2|Novo gatilho", "#folha .gat-erro|Essa frase já está na lista", "#folha .gat-erro|O link precisa começar", '#folha a#gat-testar[aria-disabled="true"]|Testar']),
    "revisao-1": ('abrirRevisao();', ["#folha.revisao .rev-cab .rotulo|Passo 1 de 9"]),
    "revisao-8": ('revS().passo = 7; var f = abrirRevisao(); f.semAberta = "ex-12"; redesenharFolha("#nenhum");', ["#folha.revisao .rev-cab .rotulo|Passo 8 de 9", "#folha .rev-dias"]),
    # o tipo escolhido e o microfone ouvindo pintam o destaque (violeta) como texto e como fundo; sem o microfone na
    # tela (navegador sem reconhecimento de voz) a cena acusa, em vez de passar sem medir o branco sobre o destaque
    "captura": ('abrirCaptura("entrada"); var m = document.querySelector("#folha .bt-icone.mic"); if (m) m.classList.add("ouvindo");',
                ['#folha .tipos button[aria-pressed="true"]', "#folha .bt-icone.mic.ouvindo"]),
    # o tipo Lista do +: os 9 tipos em tres fileiras e a fileira das listas (uma de nome comprido), Um dia marcada
    "captura-lista": ('criarLista({ nome: "Filmes" }); criarLista({ nome: "%s" }); abrirCaptura("lista");' % LONGO[:60],
                      ['#folha .cap-tipos button[aria-pressed="true"]|Lista', '#folha [data-acao="cap-lista"][aria-pressed="true"]|Um dia', "#folha #c-texto"]),
    # a estrela de hoje acesa (a cor do destaque como texto)
    "estrela": ('var e = PV.itens.get("ex-12"); e.hoje = diaISO(); Banco.item(e); __ir("acoes", "todas");', ['.estrela[aria-pressed="true"]']),
    "entrar": ('PV.precisaEntrar = true; desenhoAnterior = null; desenhar();', [".entrar #entrar-email"]),
    # 4.7: a tela de entrar de um banco conectado (ref e chave de mentira) e o passo de colar o link de outro banco
    "entrar-de-banco": ('Conexao.atual = { ref: "abcdefghijklmnopqrst", url: "https://abcdefghijklmnopqrst.supabase.co", chave: "x", nome: "Ana Teste", padrao: false }; '
                        'PV.precisaEntrar = true; desenhoAnterior = null; desenhar();', [".entrar .sub|Banco de Ana Teste", '.entrar [data-acao="entrar-outro-banco"]|Usar outro banco']),
    "entrar-outro-banco": ('PV.precisaEntrar = true; Entrar.etapa = "banco"; Entrar.erro = "Este link não é um link de conexão do Plano de Voo. Copie de novo a mensagem inteira e cole aqui."; desenhoAnterior = null; desenhar();',
                           [".entrar #entrar-link", ".entrar .aviso|Este link não é um link de conexão", '.entrar [data-acao="entrar-voltar"]|Voltar']),
    # a tela de entrar mostra o "?" do Usar outro banco; e a pergunta do link de outro banco, por cima dela, com mudancas esperando
    "entrar-ajuda-banco": ('PV.precisaEntrar = true; Entrar.etapa = "email"; Entrar.erro = ""; desenhoAnterior = null; desenhar();',
                           ['.entrar .entrar-botoes .ajuda[data-ajuda="conectar"]', '.entrar [data-acao="entrar-outro-banco"]|Usar outro banco']),
    "entrar-pergunta-link": ('PV.precisaEntrar = true; Entrar.etapa = "email"; desenhoAnterior = null; desenhar(); '
                             'localStorage.setItem("pv:fila", JSON.stringify([{ a: 1 }, { b: 2 }])); '
                             'Conexao.pedido = { ref: "abcdefghijklmnopqrst", url: "https://abcdefghijklmnopqrst.supabase.co", chave: "x", nome: "Ana Teste" }; '
                             'conexaoPerguntou = false; conexaoAvisarNaPartida();',
                             ["#folha .pergunta|Este link liga este aparelho ao banco de Ana Teste", '#folha [data-acao="fechar-folha"]|Manter', '#folha [data-acao="confirmar-ok"]|Trocar']),
    # Ajustes > Conta com o banco de uma pessoa conectado: a linha "Banco de ..." e o Trocar de banco, os dois com o "?"
    "ajustes-banco-de-pessoa": ('Banco.nuvem = true; PV.email = "ana@exemplo.com"; '
                                'Conexao.atual = { ref: "abcdefghijklmnopqrst", url: "https://abcdefghijklmnopqrst.supabase.co", chave: "x", nome: "Ana Teste", padrao: false }; ajAbrir();',
                                ["#folha.ajustes .folha-cab h2|Ajustes", "#folha .sub|Banco de Ana Teste", '#folha [data-acao="aj-trocar-banco"]|Trocar de banco',
                                 '#folha .aj-botoes .ajuda[data-ajuda="banco"]']),
}
# antes do app: limpa o aparelho e anota os erros; as transicoes de tela sao contadas (cenas) ou desligadas (caminho)
INICIO = """<script>
try { localStorage.clear(); } catch (e) {}
var __erros = [], __transicoes = 0;
addEventListener("error", e => __erros.push(e.message + " (linha " + e.lineno + ")"));
addEventListener("unhandledrejection", e => __erros.push("promessa: " + (e.reason && e.reason.message || e.reason)));
const __consoleError = console.error; console.error = (...a) => { __erros.push("console: " + a.join(" ")); __consoleError(...a); };
const __transicao = document.startViewTransition;
TRANSICAO
</script>"""
CONTAR = "if (__transicao) document.startViewTransition = function (fn) { __transicoes++; return __transicao.call(document, fn); };"
# Sem transicao de tela, o desenho e o do navegador que nao tem startViewTransition (o caminho do app quando ela falta).
SEM_TRANSICAO = "document.startViewTransition = undefined;"

CONFERE = r"""
/* qualquer cor do CSS -> [r, g, b, a]: o navegador desenha um ponto e devolve os numeros */
function __cor(css) {
  const c = __cor.c || (__cor.c = document.createElement("canvas")); c.width = c.height = 1;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.clearRect(0, 0, 1, 1); x.fillStyle = "#000"; x.fillStyle = css; x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255];
}
const __sobre = (a, b) => [0, 1, 2].map(k => a[k] * a[3] + b[k] * (1 - a[3])).concat(1);
const __lum = c => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const __razao = (a, b) => { const x = __lum(a), y = __lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const __hex = c => "#" + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
/* Os fundos possiveis atras do elemento: as cores de fundo dos ancestrais, uma sobre a outra, ate uma opaca. Um
   gradiente (linear) vale cada uma das suas paradas: o pior caso e o que conta. */
function __fundos(el) {
  const camadas = [];
  let opaco = false;
  for (let e = el; e && !opaco; e = e.parentElement) {
    const s = getComputedStyle(e), img = s.backgroundImage, k = img && img !== "none" ? img.indexOf("linear-gradient(") : -1;
    if (k >= 0) {
      const paradas = (img.slice(k).match(/rgba?\([^)]*\)|color\([^)]*\)/g) || []).map(__cor);
      if (paradas.length) { camadas.push(paradas); opaco = paradas.every(p => p[3] >= 0.999); }
    }
    if (opaco) break;
    const bg = __cor(s.backgroundColor);
    if (bg[3] > 0) { camadas.push([bg]); opaco = bg[3] >= 0.999; }
  }
  let fundos = [[255, 255, 255, 1]];
  for (const c of camadas.reverse()) fundos = c.flatMap(cor => fundos.map(f => __sobre(cor, f)));
  return fundos;
}
/* A pior razao de contraste do texto do elemento contra os fundos dele. */
function __contraste(el) {
  const s = getComputedStyle(el);
  let cor = __cor(s.color), op = 1;
  for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
  cor = cor.slice(0, 3).concat(cor[3] * op);
  let pior = null;
  for (const f of __fundos(el)) { const r = __razao(__sobre(cor, f), f); if (!pior || r < pior.r) pior = { r, cor: __hex(__sobre(cor, f)), fundo: __hex(f) }; }
  return pior;
}
const __temTexto = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
const __quem = el => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className) ? "." + String(el.className.baseVal !== undefined ? el.className.baseVal : el.className).trim().split(/\s+/).join(".") : "") + " '" + (el.textContent || el.placeholder || el.getAttribute("aria-label") || "").trim().slice(0, 30) + "'";
const __visivel = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && r.right >= 0; };
/* A area de toque: a caixa do botao, ou o ::after/::before posicionado sobre ela quando ele a aumenta (o "?" e o
   tirar desenham 24 e 32 px e tocam em 44, a pilula desenha 38) */
function __alvo(el) {
  const r = el.getBoundingClientRect(), es = getComputedStyle(el);
  let w = r.width, h = r.height;
  if (es.position === "static") return [w, h];
  const bx = parseFloat(es.borderLeftWidth) + parseFloat(es.borderRightWidth), by = parseFloat(es.borderTopWidth) + parseFloat(es.borderBottomWidth);
  for (const p of ["::after", "::before"]) {
    const s = getComputedStyle(el, p);
    if (s.content === "none" || s.content === "normal" || (s.position !== "absolute" && s.position !== "fixed")) continue;
    const n = v => (v === "auto" ? null : parseFloat(v)), L = n(s.left), R = n(s.right), T0 = n(s.top), B = n(s.bottom);
    w = Math.max(w, L != null && R != null ? w - bx - L - R : parseFloat(s.width) || 0);
    h = Math.max(h, T0 != null && B != null ? h - by - T0 - B : parseFloat(s.height) || 0);
  }
  return [w, h];
}
/* Texto que passa da borda do botao. Mede o texto (Range), nao o scrollWidth: o ::after que aumenta o toque (o "?",
   o tirar) tambem conta no scrollWidth e nao e texto. O texto dentro de um filho que corta de proposito (overflow
   escondido, com reticencias) fica de fora. */
function __cortado(el) {
  const r = el.getBoundingClientRect(), s = getComputedStyle(el);
  const esq = r.left + parseFloat(s.borderLeftWidth), dir = r.right - parseFloat(s.borderRightWidth);
  const andar = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = andar.nextNode(); n; n = andar.nextNode()) {
    if (!n.textContent.trim()) continue;
    let p = n.parentElement, corta = false;
    for (; p && p !== el; p = p.parentElement) if (getComputedStyle(p).overflowX !== "visible") { corta = true; break; }
    if (corta) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    for (const q of rg.getClientRects()) if (q.width && (q.right > dir + 1 || q.left < esq - 1)) return true;
  }
  return false;
}
/* Um bloco da folha espremido: o que esta dentro dele (elementos e texto) desce alem da borda de baixo. O scrollHeight
   sozinho nao serve: o ::after do "?" no fim de um paragrafo passa 11 px da linha, e isso e area de toque, nao texto. */
function __espremido(el) {
  if (el.scrollHeight <= el.clientHeight + 2) return 0;
  const fim = el.getBoundingClientRect().top + el.clientTop + el.clientHeight;
  let fundo = fim;
  for (const d of el.querySelectorAll("*")) if (__visivel(d)) fundo = Math.max(fundo, d.getBoundingClientRect().bottom);
  const rg = document.createRange(); rg.selectNodeContents(el);
  for (const q of rg.getClientRects()) fundo = Math.max(fundo, q.bottom);
  return fundo - fim > 2 ? Math.round(fundo - fim) : 0;
}
function __conferir(nome, espera) {
  const ruins = [], L = document.documentElement.clientWidth;
  if (__transicoes) ruins.push("a cena passou por " + __transicoes + " transicao de tela (no Edge escondido a foto sairia com a tela anterior)");
  for (const e of espera) {
    const [sel, txt] = e.split("|"), achados = [...document.querySelectorAll(sel)].filter(__visivel);
    if (!achados.some(x => !txt || x.textContent.trim().includes(txt))) ruins.push("tela errada: falta " + e);
  }
  if (document.documentElement.scrollWidth > L + 1) ruins.push("pagina rola de lado: " + document.documentElement.scrollWidth + " > " + L);
  const folha = document.querySelector("#folha");
  if (folha && folha.scrollWidth > folha.clientWidth + 1) ruins.push("folha rola de lado: " + folha.scrollWidth + " > " + folha.clientWidth);
  const raiz = folha || document.body;
  for (const el of raiz.querySelectorAll("button, input, select, textarea, h1, h2, .titulo, .nome, .linha-voo, .voo, .ficha, .elo")) {
    if (!__visivel(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > L + 1 || r.left < -1) && !el.closest(".trilho, .arvore, .av-grafico, .ag-rolo, .ls-quadro, .ls-arvore")) ruins.push("sai da tela: " + __quem(el));
    if (el.tagName === "BUTTON" && __cortado(el)) ruins.push("texto cortado: " + __quem(el));
  }
  /* alvo de toque >= 44 px nas duas medidas (o que esta atras da folha aberta nao conta) */
  for (const el of raiz.querySelectorAll('button, a[href], summary, select, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), input[type="checkbox"], input[type="radio"]')) {
    if (!__visivel(el) || el.closest("[hidden]")) continue;
    const alvo = /checkbox|radio/.test(el.type) && el.closest("label") ? el.closest("label") : el, [w, h] = __alvo(alvo);
    if (w < 43.5 || h < 43.5) ruins.push("alvo pequeno (" + Math.round(w) + "x" + Math.round(h) + "px): " + __quem(alvo));
  }
  if (folha) for (const el of folha.children) { const a = __espremido(el); if (a) ruins.push("espremido na folha (passa " + a + "px de " + el.clientHeight + "px): " + __quem(el)); }
  for (const el of raiz.querySelectorAll('.arvore .etq, .linha-voo .etq, .elo .etq')) if (el.scrollWidth > el.clientWidth + 1) ruins.push('etiqueta cortada: ' + el.textContent);
  /* contraste: todo texto visivel, contra o fundo de verdade (o pior ponto do gradiente). Desabilitado nao conta. */
  for (const el of raiz.querySelectorAll("*")) {
    if (/^(SCRIPT|STYLE|OPTION|svg)$/i.test(el.tagName) || !__temTexto(el) || !__visivel(el) || el.closest('[disabled], [aria-disabled="true"], [aria-hidden="true"]')) continue;
    const c = __contraste(el);
    if (c && c.r < 4.5) ruins.push("contraste " + c.r.toFixed(2) + ":1 (" + c.cor + " sobre " + c.fundo + "): " + __quem(el));
  }
  return ruins;
}
"""


def edge(*args, tempo=9000):
    return subprocess.run([EDGE, "--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars", "--user-data-dir=" + AQUI + "/perfil",
                           f"--virtual-time-budget={tempo}", *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)


def pagina(nome, codigo, tema, transicao=CONTAR):
    html = base.replace("<body>", "<body>" + INICIO.replace("TRANSICAO", transicao), 1)
    tema_js = f'document.documentElement.dataset.theme = "{tema}";'
    html = html[: html.rindex("</body>")] + f"<script>{tema_js}const __FIXTURE = {FIXTURE_FINANCEIRO};{AJUDANTES}{CONFERE}setTimeout(() => {{ {codigo} }}, 700);</script></body></html>"
    io.open(f"{AQUI}/{nome}", "w", encoding="utf-8").write(html)


def em_fila(paginas, largura, tempo):
    """Abre as paginas uma depois da outra, no mesmo Edge, e devolve o que cada uma mandou (postMessage) ou None."""
    io.open(f"{AQUI}/fila.html", "w", encoding="utf-8").write(
        f"<!doctype html><meta charset=utf-8><body style='margin:0'><iframe id=f style='border:0;width:{largura}px;height:800px'></iframe><pre id=r>NADA</pre><script>"
        f"const nomes = {json.dumps(paginas)}, saida = {{}}; let k = -1, relogio = 0;"
        "function proxima() { clearTimeout(relogio); if (++k >= nomes.length) { r.textContent = 'JSON' + JSON.stringify(saida) + 'FIM'; return; }"
        "  relogio = setTimeout(() => { saida[nomes[k]] = null; proxima(); }, 8000); f.src = nomes[k]; }"
        "addEventListener('message', e => { if (k < nomes.length && e.source === f.contentWindow) { saida[nomes[k]] = e.data; proxima(); } });"
        "proxima();</script>")
    r = edge("--window-size=1000,900", "--dump-dom", f"file:///{AQUI}/fila.html", tempo=tempo)
    m = re.search(r"JSON(\{.*?\})FIM", r.stdout, re.S)
    if not m:
        return {p: None for p in paginas}
    return json.loads(m.group(1).replace("&gt;", ">").replace("&lt;", "<").replace("&amp;", "&"))


if sys.argv[1] == "conferir":
    tema = "dark" if "dark" in sys.argv[2:] else "light"
    larguras = [int(a[1:]) for a in sys.argv[2:] if re.fullmatch(r"w\d+", a)] or [360, 390, 880]
    so = next((a.split(",") for a in sys.argv[2:] if a != "dark" and not re.fullmatch(r"w\d+", a)), None)
    nomes = [n for n in CENAS if not so or n in so]
    for nome in nomes:
        codigo, espera = CENAS[nome]
        pagina(f"c-{nome}.html", f"__transicoes = 0; try {{ {codigo} }} catch (e) {{ __erros.push('cena: ' + e.message); }} "
               f"setTimeout(() => parent.postMessage({{ ruins: __conferir('{nome}', {json.dumps(espera)}), erros: __erros }}, '*'), 600);", tema)
    total = 0
    for largura in larguras:
        saida = em_fila([f"c-{n}.html" for n in nomes], largura, 2500 * len(nomes) + 5000)
        for nome in nomes:
            d = saida.get(f"c-{nome}.html")
            if not d:
                print(largura, tema, nome, "SEM RESPOSTA")
                total += 1
                continue
            for x in d["erros"] + d["ruins"]:
                print(largura, tema, nome, "->", x)
                total += 1
    print("problemas:", total, "em", len(nomes) * len(larguras), "telas", "(" + tema + ")")
    sys.exit(1 if total else 0)
elif sys.argv[1] == "contraste":
    # (rotulo, o que montar, os textos a medir). Cada caso desenha a tela dele; a medida e a pior razao entre os elementos.
    CASOS = [(f"ceu {nome} ({h}h): {o}", f'__hora({h}); __fichas(); T.rota = "hoje"; T.subs.hoje = "hoje"; fecharTodasAsFolhas(); desenhar();', sel)
             for nome, h in (("madrugada", 3), ("manha", 9), ("tarde", 15), ("noite", 21))
             for o, sel in (("data", ".ceu-data"), ("placar", ".ceu-placar"), ("contadores", ".ceu-n b, .ceu-n span"), ("fichas", ".ceu-chip"))]
    CASOS += [
        ("matriz: Delegue (.quad.q3 h3)", 'T.rota = "acoes"; T.subs.acoes = "matriz"; fecharTodasAsFolhas(); desenhar();', ".quad.q3 h3"),
        ("etiqueta ambar (.etq.amb, de quem)", 'T.rota = "acoes"; T.subs.acoes = "todas"; desenhar();', ".etq.amb"),
        ("hora em 30 min (.etq.hora-breve)", 'var q = n => { var d = new Date(agora() + n * 60000); return diaISO(d) + "T" + dois(d.getHours()) + ":" + dois(d.getMinutes()); }; '
         'Banco.item(novoItem({ id: "c-30", titulo: "Daqui a meia hora", lista: "proximas", quando: q(30), exemplo: true })); '
         'Banco.item(novoItem({ id: "c-10", titulo: "Daqui a dez minutos", lista: "proximas", quando: q(10), exemplo: true })); T.rota = "hoje"; desenhar();', ".etq.hora-breve"),
        ("hora em 10 min (.etq.hora-perto)", 'desenhar();', ".etq.hora-perto"),
        ("faixa de aviso (.aviso)", 'var v = novoItem({ titulo: "Esperando há dias", lista: "entrada", exemplo: true }); v.criado = agora() - 3 * 864e5; Banco.item(v); T.rota = "hoje"; desenhar();', ".aviso span, .aviso .abre"),
        ("rotinas que se cruzam (.aviso-rotina)", 'var b = [{ inicio: "08:00", fim: "10:00", nome: "Café", tipo: "rotina", contextos: [] }], dd = {}; for (var k = 0; k < 7; k++) dd[k] = b; '
         'PV.cfg = Object.assign({}, PV.cfg, { "rotina.a": { nome: "Férias", de: diaISO(), ate: diaISO(new Date(agora() + 30 * 864e5)), dias: dd }, '
         '"rotina.b": { nome: "Obra em casa", de: diaISO(), ate: diaISO(new Date(agora() + 10 * 864e5)), dias: dd } }); abrirGrade();', ".aviso-rotina"),
        ("prazo de resposta perto (processo)", '__processos(); fecharTodasAsFolhas(); T.rota = "planos"; T.subs.planos = "processos"; T.processoAberto = null; desenhar();', ".proc-cartao .etq.amb"),
        ("tempestade no voo (.pl-risco)", 'T.subs.planos = "voos"; desenhar();', ".pl-risco"),
        ("achado da busca (mark)", 'var B = busAbrir(); B.termo = "transportadora"; redesenharFolha("#nenhum");', ".bus-linha mark"),
    ]
    MEDIR = f"""
    const casos = {json.dumps(CASOS)}, saida = [];
    for (const [rotulo, montar, sel] of casos) {{
      try {{ eval(montar); }} catch (e) {{ saida.push([rotulo, null, "erro: " + e.message]); continue; }}
      const els = [...document.querySelectorAll(sel)].filter(__visivel);
      if (!els.length) {{ saida.push([rotulo, null, "nada na tela"]); continue; }}
      let pior = null;
      for (const el of els) {{ const c = __contraste(el); if (c && (!pior || c.r < pior.r)) pior = c; }}
      saida.push([rotulo, pior.r, pior.cor + " sobre " + pior.fundo]);
    }}
    parent.postMessage({{ saida, erros: __erros }}, "*");"""
    ruins = 0
    for tema in ("light", "dark"):
        pagina(f"contraste-{tema}.html", MEDIR, tema, SEM_TRANSICAO)
        d = em_fila([f"contraste-{tema}.html"], 390, 20000).get(f"contraste-{tema}.html")
        if not d:
            print(tema, "SEM RESPOSTA")
            ruins += 1
            continue
        for rotulo, r, extra in d["saida"]:
            ok = r is not None and r >= 4.5
            ruins += 0 if ok else 1
            print(f"{tema:5} {'ok   ' if ok else 'RUIM '} {('%.2f:1' % r) if r else '  -   ':>8}  {rotulo}  ({extra})")
        for e in d["erros"]:
            print(tema, "erro:", e)
            ruins += 1
    sys.exit(1 if ruins else 0)
else:
    from PIL import Image

    W = int(sys.argv[2])
    tema = "dark" if "dark" in sys.argv else "light"
    nomes = sys.argv[-1].split(",")
    H = next((int(a[1:]) for a in sys.argv if re.fullmatch(r"h\d+", a)), 1500)
    imgs = []
    for nome in nomes:
        pagina(f"f-{nome}.html", CENAS[nome][0], tema)
        io.open(f"{AQUI}/mf.html", "w", encoding="utf-8").write(f"<!doctype html><meta charset=utf-8><body style='margin:0'><iframe src='f-{nome}.html' style='border:0;width:{W}px;height:{H}px'></iframe>")
        foto = f"{AQUI}/{nome}{'-dark' if tema == 'dark' else ''}.png"
        edge(f"--window-size={max(W, 600)},{H}", f"--screenshot={foto}", f"file:///{AQUI}/mf.html")
        imgs.append(Image.open(foto).crop((0, 0, W, H)))
        imgs[-1].save(foto)
    folha = Image.new("RGB", (len(imgs) * (W + 12), H), (120, 120, 120))
    for k, i in enumerate(imgs):
        folha.paste(i, (k * (W + 12), 0))
    folha.save(AQUI + "/todas.png")
    print("ok", folha.size, AQUI + "/todas.png")
