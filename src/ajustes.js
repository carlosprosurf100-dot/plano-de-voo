"use strict";
/* ajustes.js: a folha dos Ajustes (a engrenagem do cabecalho) e o tema da tela.
   Na ordem do desenho: Tema (cfg.tema: auto | claro | escuro) · Tipos de aviso · Gatilhos do Ditado (telas-gatilhos.js) · Ajustes do celular (o bloco do
   nativo.js) · Lugar no registro (cfg["registro.lugar"], a chave que era do Registro do 3.0) · Celebracoes
   (cfg.celebracao = { vibrar, som }; de fabrica vibra e nao toca som) · Revisao semanal (fazer agora, a ultima e a
   sequencia) · Exemplos (so quando existem) · Atalho do iPhone (so na nuvem) · Conta (o e-mail e sair deste aparelho)
   · Versao.
   - A chave do atalho do iPhone aparece uma vez: fica so em ajAtChave, nunca no aparelho, no cfg ou no PV.
   - Todo ajuste grava pelo Banco.cfg (so a chave que mudou) e o retorno (brinde, a folha refeita) vem depois de gravar.
     Os botoes que gravam tem a trava do toque duplo; numa caixa de marcar travada, a folha volta a mostrar o gravado.
   - A folha e viva (so botoes e caixas, nenhum texto digitado): o que muda em outro aparelho aparece nela.
   - ajAplicarTema poe o tema do cfg no <html> (data-theme="light" | "dark"; Automatico tira e o aparelho decide). O
     nucleo a chama a cada desenho; ela so mexe no <html> quando o tema muda. */

const VERSAO = "5.9";
const AJ_TEMAS = [["auto", "Automático"], ["claro", "Claro"], ["escuro", "Escuro"]];
const AJ_ATRIBUTO = { claro: "light", escuro: "dark" };
const AJ_NEGOU = "O aparelho não deixou. Libere a localização do Plano de Voo nas configurações.";
let ajTemaPosto = "auto";  // o tema que esta no <html> agora (posto por aqui); "auto" = sem data-theme
/* o atalho do iPhone: o estado lido do banco (undefined = ainda nao; null = sem chave; { criada, usada }), a chave recem
   gerada (so aqui, ate o Pronto ou a proxima abertura), o erro da leitura e se ha um pedido de gerar ou apagar no ar */
let ajAtEstado, ajAtChave = "", ajAtErro = "", ajAtOcupado = false;
let ajAtVez = 0;  // sobe a cada leitura, geracao e desligamento: a resposta de uma leitura ja ultrapassada nao vale

registrarAjuda({
  atalho: ["Atalho do iPhone", "O atalho do iPhone guarda na sua caixa de entrada o link ou o texto que você compartilhar de outro app. A sua chave só serve para isso: não lê nem muda nada do que é seu. Gerar uma chave nova faz a antiga parar de funcionar; Desligar apaga a chave. Sem internet o atalho avisa e não guarda; fotos e arquivos não entram."],
  exemplos: ["Exemplos", "Na prévia, o app vem com tarefas, anotações e planos de exemplo, com o nome começando por “Exemplo:”, para você ver como cada parte funciona. Apagar os exemplos tira todos de uma vez, e só eles: o que você criou continua."],
  ajia: ["IA", "A IA do computador lê e muda o Plano de Voo pelo MCP. Desligar a IA faz ela recusar todo pedido, de ler e de mudar, até você ligar de novo. O botão existe porque o app não consegue encerrar a sessão que a IA tem no computador; a chave vale mesmo com a sessão aberta."],
  ajfinanceiro: ["Financeiro", "A hora em que os pagamentos tocam no celular, no dia do vencimento. Vale para todos os financeiros. Na notificação, Paguei marca o pagamento como pago e Amanhã toca de novo no dia seguinte."],
  banco: ["Banco", "Onde seus dados ficam guardados. Cada pessoa tem o seu banco. Trocar de banco tira este aparelho do banco atual: os dados continuam lá e voltam quando você conectar de novo."],
  conta: ["Conta", "O e-mail com que você entrou. Sair deste aparelho desconecta só este aparelho: seus dados continuam guardados na conta e aparecem nos outros. Para voltar, você entra de novo com o código que chega no e-mail. O que ainda não subiu por falta de internet se perde ao sair."],
});

/* ---------- o que esta gravado ---------- */
const ajTema = () => { const t = (PV.cfg || {}).tema; return AJ_ATRIBUTO[t] ? t : "auto"; };
/* { vibrar, som }: vibrar vale ate ser desligado; o som so quando ligado */
const ajCelebracao = () => { const c = (PV.cfg || {}).celebracao || {}; return { vibrar: c.vibrar !== false && c.vibra !== false, som: c.som === true }; };
const ajListasDeExemplo = () => Object.keys(PV.cfg || {}).filter(k => k.startsWith("lista.") && PV.cfg[k] && PV.cfg[k].exemplo);
const ajTemExemplos = () => [...PV.itens.values(), ...PV.arquivo].some(i => i && i.exemplo) || [...PV.planos.values()].some(p => p && p.exemplo) || ajListasDeExemplo().length > 0;

function ajAplicarTema() {
  const tema = ajTema(), raiz = typeof document !== "undefined" ? document.documentElement : null;
  if (!raiz || tema === ajTemaPosto) return;
  if (tema === "auto") raiz.removeAttribute("data-theme"); else raiz.setAttribute("data-theme", AJ_ATRIBUTO[tema]);
  ajTemaPosto = tema;
}

/* ---------- a folha ---------- */
const ajBloco = (titulo, chave, corpo) => `<section class="aj-bloco"><div class="rotulo-linha"><h3>${titulo}</h3>${chave ? ajuda(chave) : ""}</div>${corpo}</section>`;
/* a caixa de marcar com o rotulo na mesma linha (o toque vale na linha toda) */
const ajChave = (id, acao, ligada, texto) => `<label class="aj-chave"><input type="checkbox" id="${id}" data-acao="${acao}"${ligada ? " checked" : ""}><span>${texto}</span></label>`;

function ajCorpoDoCelular() {
  const bloco = typeof blocoAjustesDoCelular === "function" ? blocoAjustesDoCelular() : "";
  if (bloco) return bloco;
  const noApp = typeof Nativo !== "undefined" && Nativo && Nativo.P;
  return `<p class="sub">${noApp ? "Nada a ajustar agora." : "Só no app do celular: as permissões para os lembretes tocarem com o app fechado."}</p>`;
}
function ajCorpoDaRevisao() {
  const r = (PV.cfg || {}).revisao || {}, ultima = Number(r.ultima) || 0;
  const emDia = ultima && agora() - ultima < REV_DIAS_EM_DIA * 864e5;  // a regra da sequencia (revisao.js)
  const linha = !ultima ? "Você ainda não fez a revisão semanal."
    : `Última revisão: ${esc(dataCurta(diaISO(new Date(ultima))))} · ${emDia ? "sequência de " + plural(Number(r.sequencia) || 1, "semana", "semanas") : "a sequência recomeça na próxima"}.`;
  return `<p class="sub">${linha}</p><div class="aj-botoes"><button type="button" class="bt forte" data-acao="revisao">${revTextoDoBotao()}</button></div>`;
}
function ajCorpoDaConta() {
  const quem = PV.email ? `<p class="sub">Você entrou como <b>${esc(PV.email)}</b>.</p>` : "";
  const local = Banco.nuvem === true ? "" : '<p class="sub">Modo local: os dados estão só neste navegador.</p>';
  const c = Conexao.atual, nome = c && !c.padrao && c.nome ? `<p class="sub">Banco de <b>${esc(c.nome)}</b>.${ajuda("banco")}</p>` : "";
  const sair = Banco.nuvem === true ? '<div class="aj-botoes"><button type="button" class="bt" data-acao="sair">Sair deste aparelho</button><button type="button" class="bt" data-acao="aj-trocar-banco">Trocar de banco</button>' + ajuda("banco") + '</div>' : "";
  return nome + quem + local + sair;
}
function ajCorpoDoNome() {
  const eu = euSou(), p = eu && PV.pessoas.get(eu), atual = p && p.nome ? p.nome : String(PV.email || (p && p.email) || "").split("@")[0];
  return '<p class="sub">Seu nome para quem compartilha com você.</p><div class="aj-botoes">' +
    `<input type="text" id="aj-nome" maxlength="40" value="${esc(atual)}" autocomplete="off" aria-label="Seu nome"><button type="button" class="bt forte" data-acao="aj-nome">Salvar</button></div>`;
}
function ajCorpoDoFinanceiro() {
  return '<p class="sub">Hora em que os pagamentos tocam, no dia do vencimento.</p><div class="aj-botoes">' +
    `<input type="time" id="aj-fin-hora" value="${esc(horaDosPagamentos())}" aria-label="Hora dos pagamentos"><button type="button" class="bt forte" data-acao="aj-fin-hora">Salvar</button></div>`;
}
function ajCorpoDaIa() {
  const fora = iaDesligada();
  return `<p class="sub">${fora ? "A IA está desligada: não lê nem muda nada." : "A IA do computador pode ler e mudar o Plano de Voo."}</p>` +
    `<div class="aj-botoes"><button type="button" class="bt" data-acao="aj-ia">${fora ? "Ligar a IA de novo" : "Desligar a IA"}</button></div>`;
}
/* ---------- Atalho do iPhone ---------- */
const ajAtEndereco = () => (Conexao.atual ? Conexao.atual.url + "/rest/v1/rpc/guardar_na_entrada" : "");
/* o que cada botao Copiar leva (data-v) */
const ajAtValor = v => (v === "endereco" ? ajAtEndereco() : v === "publica" ? (Conexao.atual ? Conexao.atual.chave : "") : v === "chave" ? ajAtChave : "");
const ajAtLinha = (v, rotulo) => {
  const valor = ajAtValor(v);
  return valor ? `<div class="aj-copiar"><label for="aj-at-${v}">${rotulo}</label><input id="aj-at-${v}" class="mono" readonly value="${esc(valor)}"><button type="button" class="bt" data-acao="aj-atalho-copiar" data-v="${v}">Copiar</button></div>` : "";
};
const ajAtBotao = (acao, texto, classe) => `<button type="button" class="bt${classe ? " " + classe : ""}" data-acao="${acao}">${texto}</button>`;
const ajAtPassos = `<ol class="aj-passos">
<li>No app Atalhos, toque em + e adicione a ação <b>Obter conteúdo do URL</b>. No endereço, cole o <b>Endereço</b>.</li>
<li>Toque na seta da ação: Método <b>POST</b>. Em Cabeçalhos, adicione <b>apikey</b> com a <b>Chave pública</b>. Em Corpo da Solicitação, escolha <b>JSON</b> e adicione dois campos de texto: <b>chave</b>, com a <b>Sua chave</b>, e <b>texto</b>, com a variável <b>Entrada do Atalho</b>.</li>
<li>Adicione <b>Obter Valor do Dicionário</b> com a chave <b>message</b> e depois <b>Mostrar Notificação</b> com o <b>Valor do Dicionário</b>.</li>
<li>Nos detalhes do atalho (o ⓘ), ligue <b>Mostrar na Planilha de Compartilhamento</b> e dê o nome <b>Plano de Voo</b>.</li>
<li>Teste: no Safari, toque em Compartilhar e escolha <b>Plano de Voo</b>. Na primeira vez, toque em <b>Sempre Permitir</b>.</li>
</ol>`;
function ajAtCorpo() {
  if (ajAtChave) {
    return '<div class="aviso"><span>Copie agora: <b>a sua chave só aparece esta vez.</b> Se ela sumir antes de terminar, gere outra.</span></div>' +
      ajAtLinha("endereco", "Endereço") + ajAtLinha("publica", "Chave pública") + ajAtLinha("chave", "Sua chave") + ajAtPassos +
      `<div class="aj-botoes">${ajAtBotao("aj-atalho-pronto", "Pronto", "forte")}</div>`;
  }
  if (ajAtErro) return `<p class="sub">${esc(ajAtErro)}</p><div class="aj-botoes">${ajAtBotao("aj-atalho-ler", "Tentar de novo")}</div>`;
  if (ajAtEstado === undefined) return '<p class="sub">Conferindo o atalho…</p>';
  if (!ajAtEstado) {
    return '<p class="sub">Guarde na caixa de entrada o link ou texto que você compartilhar de outro app do iPhone.</p>' +
      `<div class="aj-botoes">${ajAtBotao("aj-atalho-gerar", "Gerar chave", "forte")}</div>`;
  }
  const dia = ms => esc(dataCurta(diaISO(new Date(ms))));
  return `<p class="sub">Chave criada em ${dia(ajAtEstado.criada)} · ${ajAtEstado.usada ? "último uso " + dia(ajAtEstado.usada) : "ainda não usada"}.</p>` +
    ajAtLinha("endereco", "Endereço") + ajAtLinha("publica", "Chave pública") +
    `<div class="aj-botoes">${ajAtBotao("aj-atalho-gerar", "Gerar nova chave")}${ajAtBotao("aj-atalho-desligar", "Desligar o atalho", "perigo")}</div>`;
}
/* os Ajustes podem ter fechado enquanto o banco respondia */
const ajAtMostrar = () => { if (folhaAtual && folhaAtual.ajustes) ajRefazer(); };
const ajAtPorque = e => (e && e.message ? e.message : "Não deu certo.");
function ajAtLer() {
  const vez = ++ajAtVez;
  return Promise.resolve().then(() => Banco.estadoChaveEntrada())
    .then(e => { if (vez === ajAtVez) { ajAtEstado = e || null; ajAtErro = ""; } },
      e => { if (vez === ajAtVez) ajAtErro = ajAtPorque(e); })
    .then(ajAtMostrar);
}
/* gerar e apagar: um pedido por vez (o banco pode demorar mais que a trava do toque duplo) */
function ajAtPedir(fazer, deu) {
  if (ajAtOcupado) return;
  ajAtOcupado = true;
  Promise.resolve().then(fazer)
    .then(r => { ajAtOcupado = false; ajAtVez++; deu(r); ajAtMostrar(); }, e => { ajAtOcupado = false; brinde(ajAtPorque(e)); });
}
function ajAtGerar() {
  ajAtPedir(() => Banco.gerarChaveEntrada(), chave => {
    ajAtChave = String(chave || "");
    ajAtEstado = { criada: agora(), usada: null };
    ajAtErro = "";
    botoesMudaram();  // a parte cresce e os botoes mudam de lugar
    brinde("Chave gerada. Copie agora.");
  });
}

function ajDesenhar() {
  const tema = ajTema(), cel = ajCelebracao(), lugar = lugarLigado();
  return cabecalhoFolha("Ajustes", "ajustes") + `<div class="aj-blocos">` +
    ajBloco("Tema", "tema", `<div class="trilho" role="group" aria-label="Tema">${AJ_TEMAS.map(([v, t]) =>
      `<button type="button" class="pilula" data-acao="aj-tema" data-v="${v}" aria-pressed="${v === tema}">${t}</button>`).join("")}</div>`) +
    ajBloco("Tipos de aviso", "tipoaviso", `<p class="sub">Como os lembretes insistem até você responder.</p><div class="aj-botoes"><button type="button" class="bt" data-acao="av-tipos">${ICO.sino}Tipos de aviso</button></div>`) +
    ajBloco("Gatilhos do Ditado", "gatilhos", gatCorpoDoBloco()) +
    ajBloco("Ajustes do celular", "celular", ajCorpoDoCelular()) +
    ajBloco("Lugar no registro", "lugar", ajChave("reg-lugar", "reg-lugar", lugar, "Guardar o lugar de cada mudança") +
      (lugar && Lugar.negado ? `<div class="aviso"><span>${AJ_NEGOU}</span></div>` : "")) +
    ajBloco("Celebrações", "celebracoes", ajChave("aj-vibrar", "aj-vibrar", cel.vibrar, "Vibrar ao concluir") + ajChave("aj-som", "aj-som", cel.som, "Tocar um som")) +
    ajBloco("Revisão semanal", "revisao", ajCorpoDaRevisao()) +
    (ajTemExemplos() ? ajBloco("Exemplos", "exemplos", `<p class="sub">Os itens marcados “Exemplo” são só para você ver como funciona.</p><div class="aj-botoes"><button type="button" class="bt perigo" data-acao="limpar-exemplos">Apagar os exemplos</button></div>`) : "") +
    (Banco.nuvem === true ? ajBloco("Seu nome", "", ajCorpoDoNome()) : "") +
    ajBloco("Financeiro", "ajfinanceiro", ajCorpoDoFinanceiro()) +
    ajBloco("IA", "ajia", ajCorpoDaIa()) +
    (Banco.nuvem === true ? ajBloco("Atalho do iPhone", "atalho", ajAtCorpo()) : "") +
    ajBloco("Conta", "conta", ajCorpoDaConta()) +
    `</div><p class="sub aj-versao">Plano de Voo <span class="mono">${VERSAO}</span></p>`;
}
function ajAbrir() {
  if (folhaAtual && folhaAtual.ajustes) return redesenharFolha("#nenhum");
  botoesMudaram();  // a folha abre onde estava a engrenagem
  ajAtChave = ""; ajAtErro = ""; ajAtEstado = undefined;
  abrirFolha({ ajustes: true, viva: true, cheia: true, classe: "ajustes", desenhar: ajDesenhar });
  if (Banco.nuvem === true) ajAtLer();
}
/* A pagina e os Ajustes (se estiverem por cima) mostram o que esta gravado agora. */
function ajRefazer() {
  desenhar();
  if (folhaAtual && folhaAtual.ajustes) redesenharFolha("#nenhum");
}
/* Toque travado numa caixa de marcar: o navegador ja a virou; a folha volta a mostrar o que esta gravado. */
function ajTravado() {
  if (!toqueRepetido()) return false;
  if (folhaAtual && folhaAtual.ajustes) redesenharFolha("#nenhum");
  return true;
}
function ajMudarCelebracao(chave) {
  if (ajTravado()) return;
  const c = ajCelebracao();
  c[chave] = !c[chave];
  Banco.cfg({ celebracao: c });
  botoesMudaram();
  ajRefazer();
  brinde(chave === "som" ? (c.som ? "Som ligado nas celebrações." : "Som desligado.") : (c.vibrar ? "Vibração ligada." : "Vibração desligada."));
}

/* ---------- os toques ---------- */
registrarAcoes({
  ajustes() { if (!toqueRepetido()) ajAbrir(); },
  "aj-tema"(d) {
    if (toqueRepetido()) return;
    const escolhido = AJ_TEMAS.find(([v]) => v === (d && d.v));
    if (!escolhido || escolhido[0] === ajTema()) return;
    Banco.cfg({ tema: escolhido[0] });
    botoesMudaram();
    ajAplicarTema();
    ajRefazer();
    brinde(escolhido[0] === "auto" ? "Tema automático: segue o aparelho." : `Tema ${escolhido[1].toLowerCase()}.`);
  },
  "aj-vibrar"() { ajMudarCelebracao("vibrar"); },
  "aj-som"() { ajMudarCelebracao("som"); },
  /* do 3.0: a chave e gravada ANTES de pedir a posicao (pedirPosicao nao pede nada com o lugar desligado) */
  async "reg-lugar"() {
    if (ajTravado()) return;
    const ligar = !lugarLigado();
    Banco.cfg({ "registro.lugar": ligar });
    botoesMudaram();
    ajRefazer();
    if (!ligar) return;
    await pedirPosicao(true);  // o "nao deixou" aparece ja, e nao so na proxima mudanca
    ajRefazer();
  },
  /* do 3.0: os itens (daqui e do arquivo) e os planos de exemplo, so eles, depois de confirmar */
  "limpar-exemplos"() {
    if (toqueRepetido() || !ajTemExemplos()) return;
    confirmar("Apagar todos os exemplos? O que você criou continua.", "Apagar", () => {
      const fora = new Set([...PV.itens.values(), ...PV.arquivo].filter(i => i && i.exemplo).map(i => i.id));
      for (const id of fora) Banco.apagarItem(id);
      PV.arquivo = PV.arquivo.filter(i => !fora.has(i.id));
      for (const p of [...PV.planos.values()]) if (p.exemplo) Banco.apagarPlano(p.id);
      for (const k of ajListasDeExemplo()) Banco.cfg({ [k]: null });  // a lista de exemplo sai junto com os itens dela
      ajRefazer();
      brinde("Exemplos apagados. Agora é tudo seu.");
    });
  },
  "aj-fin-hora"() {
    if (toqueRepetido()) return;
    const hora = valor("#aj-fin-hora"), erro = mudarHoraDosPagamentos(hora);
    if (erro) return brinde(erro);
    botoesMudaram();
    ajRefazer();
    brinde(`Os pagamentos tocam às ${hora}.`);
  },
  "aj-ia"() {
    if (toqueRepetido()) return;
    const desligar = !iaDesligada();
    desligarIa(desligar);
    botoesMudaram();
    ajRefazer();
    brinde(desligar ? "IA desligada: ela não lê nem muda mais nada." : "IA ligada de novo.");
  },
  "aj-nome"() {
    if (toqueRepetido()) return;
    const nome = valor("#aj-nome");
    new Promise((ok, falhou) => { try { ok(Banco.mudarMeuNome(nome)); } catch (e) { falhou(e); } })
      .then(() => { brinde("Nome salvo."); ajRefazer(); }, e => brinde(e && e.message ? e.message : "Não deu certo."));
  },
  "aj-atalho-gerar"() {
    if (toqueRepetido()) return;
    botoesMudaram();
    if (!ajAtEstado) return ajAtGerar();
    confirmar("Gerar uma chave nova? A chave de agora para de funcionar, e o atalho do iPhone precisa da nova.", "Gerar", ajAtGerar);
  },
  "aj-atalho-pronto"() {
    if (toqueRepetido()) return;
    ajAtChave = "";
    botoesMudaram();
    ajRefazer();
  },
  "aj-atalho-desligar"() {
    if (toqueRepetido()) return;
    botoesMudaram();
    confirmar("Desligar o atalho do iPhone? A chave é apagada e o atalho para de guardar.", "Desligar", () => {
      ajAtPedir(() => Banco.apagarChaveEntrada(), () => {
        ajAtChave = ""; ajAtErro = ""; ajAtEstado = null;
        botoesMudaram();
        brinde("Atalho desligado.");
      });
    });
  },
  "aj-atalho-copiar"(d) {
    if (toqueRepetido()) return;
    const texto = ajAtValor(d && d.v);
    if (!texto) return;
    botoesMudaram();
    iaCopiar(texto);
  },
  "aj-atalho-ler"() {
    if (toqueRepetido()) return;
    ajAtErro = ""; ajAtEstado = undefined;
    botoesMudaram();
    ajRefazer();
    ajAtLer();
  },
  "aj-trocar-banco"() {
    if (toqueRepetido()) return;
    confirmar("Trocar de banco? Este aparelho sai deste banco e volta para a tela de entrar. Seus dados continuam guardados no banco; o que ainda não subiu por falta de internet se perde.", "Trocar", () => {
      fecharTodasAsFolhas();
      trocarDeBanco(null);
    });
  },
  /* do 3.0: confirma (dizendo o que se perde) e sai so deste aparelho; a tela de entrar e o retorno */
  sair() {
    if (toqueRepetido()) return;
    const n = Number(PV.pendentes) || 0;
    confirmar(n ? `Há ${plural(n, "mudança deste aparelho que ainda não subiu e será perdida", "mudanças deste aparelho que ainda não subiram e serão perdidas")} se você sair agora. Sair mesmo assim?`
      : "Sair deste aparelho? Seus dados continuam guardados; para voltar, você entra de novo com o código.", "Sair", () => {
      fecharTodasAsFolhas();
      Promise.resolve().then(() => Banco.sair()).catch(() => brinde("Não consegui sair agora. Tente de novo."));
    });
  },
});
