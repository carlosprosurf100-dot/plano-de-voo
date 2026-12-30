"use strict";
/* O Plano de Voo dentro do app Android. Fora do app (PC, navegador) nada daqui roda.

   Quem manda no login, no app, e o lado Android (Plano.token): assim a pagina e o conferidor de
   fundo nao giram a chave de acesso um contra o outro. A pagina so pede o token quando precisa.

   Daqui a pagina conta ao Android, a cada mudanca (juntando 2 s), quais lembretes armar, quantos
   itens sao para hoje (widget) e quando o timer acaba. E recebe dele os atalhos (widget, botao da
   barra, atalhos do icone). Os avisos insistentes tocam no Android (Insistencia.java): a pagina manda
   os lembretes com o plano pronto, pede para parar o que terminou e mostra as respostas dadas na
   notificacao. O "Compartilhar -> Caixa de entrada" e todo do Android (Entrada.java):
   ele grava direto no banco e so avisa a pagina para buscar de novo. */

const MAX_ALARMES = 200;  // o Android recusa app com alarmes demais; os 200 mais proximos bastam
const DISPENSA_AJUSTES = "pv:ajustes-dispensado", FOTOS_PENDENTES = "pv:fotos-pendentes";

/* ---------- funcoes puras (testadas) ---------- */
/* O mesmo que Agenda.lembreteDoItem, no Android. */
function lembreteDoItem(i, tipos) {
  return { id: String(i.id), titulo: String(i.titulo || "Lembrete").slice(0, 120), quando: msDoQuando(i.quando), quandoTexto: String(i.quando || ""),
    alarme: assinaturaDoAlarme(i.alarme), plano: planoDoItem(i, tipos), escolhido: (i.marcas && i.marcas.quando) || i.criado || 0 };
}
/* lembretes = os que ainda vao tocar, com os avisos antes (antecipados.js) e os pagamentos no mesmo limite;
   vencidos = a hora ja passou (ate 12 h), tem sequencia e ninguem respondeu. Aviso antes nunca vence. */
function planejarLembretes(itens, agoraMs, tipos, respostas, pagamentos = [], hora = FIN_HORA_PADRAO) {
  const lista = [...itens];  // pode vir um iterador, e os itens sao lidos duas vezes
  const contas = [...pagamentos].filter(p => financeiro(p.financeiro));  // financeiro apagado ou no Lixo nao toca
  const todos = lista.filter(i => i && !i.feitoEm && i.quando && ATIVAS.includes(i.lista)).map(i => [i, lembreteDoItem(i, tipos)])
    .filter(([, l]) => l.quando >= 0).sort(([, a], [, b]) => a.quando - b.quando);
  return {
    lembretes: todos.filter(([, l]) => l.quando > agoraMs).map(([, l]) => l)
      .concat(avisosParaTocar(lista, respostas, tipos, agoraMs), lembretesDePagamentos(contas, respostas, tipos, agoraMs, hora)).sort((a, b) => a.quando - b.quando).slice(0, MAX_ALARMES),
    vencidos: todos.filter(([i, l]) => l.quando <= agoraMs && agoraMs - l.quando <= JANELA_DO_AVISO && l.plano && escolhidoAntes(i)
      && !respostas.has(chaveDoLembrete({ id: i.id, quando: i.quando }))).slice(0, MAX_ALARMES).map(([, l]) => l),
  };
}

/* A sessao que o banco usa quando a pagina roda no app: tudo passa pelo Android. */
function sessaoNativa(P, cfg) {
  const pronto = cfg ? Promise.resolve(P.configurar(cfg)).catch(() => {}) : Promise.resolve();
  return {
    async obter() {
      await pronto;
      const s = await P.sessao();
      // o id do aparelho guardado pelo Android (app 1.7+) vale tambem para a pagina (lugar.js)
      if (s && s.aparelho) { try { guardarAparelho(s.aparelho); } catch (e) { /* sem ele, a pagina usa o dela */ } }
      return s && s.entrou ? { usuario: s.usuario, email: s.email || "" } : null;
    },
    async enviarCodigo(email) { await pronto; await P.enviarCodigo({ email }); },
    async confirmarCodigo(email, codigo) { await pronto; await P.entrar({ email, codigo }); },
    async sair() { await P.sair(); },
    /* sem token, o pedido FALHA (vira "sem conexao") em vez de ir sem login e voltar vazio */
    async token() {
      await pronto;
      const r = await P.token();
      if (!r || !r.token) throw Object.assign(new Error("sem sessão no celular"), { semSessao: true });  // falha de rede chega como rejeicao, sem a marca
      return r.token;
    },
  };
}

/* ---------- o app ---------- */
function pluginDoApp() {
  const c = typeof window !== "undefined" && window.Capacitor;
  return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.Plano ? c.Plugins.Plano : null;
}
const Nativo = { P: null, App: null, espera: null, ultimo: "", link: null, estado: null, itemDoEndereco: null,
  tentouLerEm: 0,   // a ultima leitura do banco pedida por um aviso tocando: no maximo uma a cada 30 s
  voltouEm: 0,      // quando o app abriu ou voltou para a frente
  respostasLidas: false };  // nada e agendado antes de saber o que foi respondido na notificacao

function ligarNativo() {
  const P = pluginDoApp(); if (!P) return;
  Nativo.P = P; Nativo.App = window.Capacitor.Plugins.App || null;
  Nativo.voltouEm = Date.now();
  document.documentElement.classList.add("no-app");
  if (Nativo.App) {
    Nativo.App.addListener("appUrlOpen", ev => { Nativo.link = ev && ev.url; tentarPendentes(); });
    Nativo.App.getLaunchUrl().then(r => { if (r && r.url) { Nativo.link = r.url; tentarPendentes(); } }).catch(() => {});
  }
  P.addListener("entrou", aoChegarCompartilhado);  // o icone "Caixa de entrada" gravou um item por fora da pagina
  P.addListener("respondeu", aoResponderNaNotificacao);
  lerRespostasDoAparelho();
  lerEstado();
  document.addEventListener("visibilitychange", () => aoMudarVisibilidade(document.visibilityState));
  window.addEventListener("online", () => subirFotosPendentes());
}
function aoChegarCompartilhado() { if (PV.pronto) Banco.voltouRede(); }
function aoMudarVisibilidade(estado) {
  if (estado === "hidden") { clearTimeout(Nativo.espera); enviarAoAndroid(); return; }  // o Android pode congelar a pagina logo
  if (estado === "visible") {
    Nativo.ultimo = ""; Nativo.tentouLerEm = 0; Nativo.voltouEm = Date.now(); Nativo.respostasLidas = false;
    lerRespostasDoAparelho(); lerEstado(); subirFotosPendentes(); }    // o conferidor pode ter mexido nos alarmes
}
/* As respostas dadas na notificacao (as que esperam para subir e as das ultimas 24 h). */
async function lerRespostasDoAparelho() {
  try {
    const r = await Nativo.P.respostasPendentes();
    Banco.respostasDoAparelho((r && r.respostas) || []);
  } catch (e) { /* segue com o que tem: pior seria nao agendar nada */ }
  Nativo.respostasLidas = true;
  avisarAndroid();
}
function aoResponderNaNotificacao(d) {
  Banco.respostasDoAparelho((d && d.respostas) || []);
  if (PV.pronto) Banco.voltouRede();
}
/* Cala um lembrete neste celular, agora. Fora do app, nao faz nada. */
function pararNoAparelho(chave) {
  if (!Nativo.P || !Nativo.P.parar) return;
  try { Promise.resolve(Nativo.P.parar({ chaves: [chave] })).catch(() => {}); } catch (e) { /* o proximo conciliar tenta de novo */ }
}
/* Confere o que esta tocando no celular com o que a pagina sabe. Se os dados nao acabaram de vir do
   banco, le antes; sem conseguir, so vale o que mudou aqui (ver provaDeFim, em avisos.js). */
async function conciliarNoAparelho() {
  const P = Nativo.P;
  if (!P || !P.tocando || !PV.pronto) return;
  try {
    const tocando = ((await P.tocando()) || {}).avisos || [];
    if (!tocando.length) return;
    /* Sem internet, a leitura falha e redesenha a tela, e cada desenho chama esta funcao de novo: sem
       este limite, viraria uma repeticao sem fim enquanto o aviso tocasse (achado da revisao de 30/11). */
    if (!Banco.dadosFrescos() && Date.now() - Nativo.tentouLerEm >= VALIDADE_DOS_DADOS) {
      Nativo.tentouLerEm = Date.now();
      await Banco.atualizar();
    }
    /* com a leitura dos pagamentos falha, a copia daqui nao prova nada contra o aviso de um pagamento */
    const decisoes = provaDeFim(tocando, PV.itens, PV.respostas, Banco.dadosFrescos(), Banco.idsPendentes(), PV.pagamentosLidos ? PV.pagamentos : null);
    const parar = tocando.filter((t, k) => decisoes[k] === "para").map(chaveDoLembrete);
    if (parar.length) await P.parar({ chaves: parar });
    for (const t of tocando.filter((_, k) => decisoes[k] === "troca"))
      await P.trocar({ chave: chaveDoLembrete(t), lembrete: lembreteDoItem(PV.itens.get(t.item), PV.tipos) });
  } catch (e) { /* sem prova, segue tocando */ }
}
async function lerEstado() {
  try { Nativo.estado = await Nativo.P.estado(); } catch (e) { Nativo.estado = null; }
  desenhar();
}

/* Chamado a cada desenho da tela. */
function avisarAndroid() {
  if (!Nativo.P) return;
  tentarPendentes();
  if (!PV.pronto) return;
  clearTimeout(Nativo.espera);
  Nativo.espera = setTimeout(enviarAoAndroid, 2000);
}
function enviarAoAndroid() {
  if (!PV.pronto || !Nativo.respostasLidas) return;
  conciliarNoAparelho();
  const { lembretes, vencidos } = planejarLembretes(PV.itens.values(), Date.now(), PV.tipos, PV.respostas, PV.pagamentos.values(), horaDosPagamentos());
  const paraHojeN = paraHoje().filter(i => !i.feitoEm).length;
  const t = PV.cfg.timer, timer = t && t.fim > Date.now() ? { quando: t.fim, titulo: String(t.titulo || ""), item: t.item || "", sub: t.sub || "" } : { quando: 0, titulo: "", item: "", sub: "" };
  /* o app 1.5 nao tem o metodo blocos: so manda se existir */
  const blocos = Nativo.P.blocos ? finsDeBlocoParaOAparelho(Date.now()) : null;
  const pendentes = Banco.idsPendentes();  // sem internet: o conferidor de fundo respeita a pagina nesses
  /* sem ter lido o banco desde que abriu, a copia daqui pode ser velha: o Android nao troca a lista inteira */
  const leuBanco = PV.leuEm >= Nativo.voltouEm;
  const marca = JSON.stringify([lembretes, vencidos, paraHojeN, timer, pendentes, leuBanco, blocos]);
  if (marca === Nativo.ultimo) return;
  Nativo.ultimo = marca;
  Nativo.P.agendar({ lembretes, vencidos, paraHoje: paraHojeN, pendentes, leuBanco }).catch(() => { Nativo.ultimo = ""; });
  Nativo.P.timer(timer).catch(() => { Nativo.ultimo = ""; });
  if (blocos) { try { Promise.resolve(Nativo.P.blocos({ fins: blocos })).catch(() => { Nativo.ultimo = ""; }); } catch (e) { Nativo.ultimo = ""; } }
}

/* O link espera a conta abrir; sem conta, e descartado. */
function tentarPendentes() {
  if (!Nativo.link) return;
  if (PV.precisaEntrar) { Nativo.link = null; return; }
  if (!PV.pronto) return;
  const link = Nativo.link;
  Nativo.link = null;
  abrirLinkDoApp(link);
}
function abrirLinkDoApp(url) {
  const m = /^planodevoo:\/\/([a-z]+)\/?(?:\?(.*))?$/i.exec(String(url || ""));
  if (!m) return;
  const rota = m[1].toLowerCase(), tipo = new URLSearchParams(m[2] || "").get("tipo");
  if (rota === "hoje" || rota === "entrada") { if (folhaAtual) fecharFolha(); navegar(rota); return; }
  if (rota === "item") {
    const ped = lerPedido(new URLSearchParams(m[2] || ""));
    if (ped) abrirPedido(ped);
    else { if (folhaAtual) fecharFolha(); navegar("hoje"); }
    return;
  }
  if (rota === "bloco") {
    const b = blocoDoLink(new URLSearchParams(m[2] || ""));
    if (folhaAtual) fecharFolha();
    navegar("hoje");
    if (b) abrirFimDeBloco(b.dia, b.id);
    return;
  }
  if (rota === "pagamento") {
    const id = new URLSearchParams(m[2] || "").get("id");
    if (!id || !ID_DO_LINK.test(id)) return;
    if (folhaAtual) fecharFolhaDoPedido();
    abrirPagamento(id);
    return;
  }
  if (rota === "captura") abrirCaptura(TIPOS_DE_CAPTURA.some(([k]) => k === tipo) ? tipo : "entrada");
}
/* Links de acao: o id e o sub usam o mesmo padrao; q e um quando (dia ou dia+hora); acao fora da lista vira null. */
const ACOES_DO_LINK = ["agora", "quando", "fim-timer", "adiar-aviso"];
const ID_DO_LINK = /^[\w.:-]{1,100}$/;
function lerPedido(params) {
  const id = params.get("id");
  if (!id || !ID_DO_LINK.test(id)) return null;
  const acao = params.get("acao"), q = params.get("q"), sub = params.get("sub"), dias = params.get("dias");
  return {
    id,
    acao: ACOES_DO_LINK.includes(acao) ? acao : null,
    q: /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(q || "") ? q : null,
    sub: sub && ID_DO_LINK.test(sub) ? sub : null,
    dias: /^\d{1,3}$/.test(dias || "") ? Number(dias) : null,
  };
}
/* #item=<id>[&acao=..&q=..&sub=..]: o aviso do PC abre a tarefa no site. O id vem primeiro; chave desconhecida recusa o link. */
function pedidoDoEndereco(hash) {
  const m = /^#item=([^&#]{1,300})((?:&(?:acao|q|sub)=[^&#]{0,300}){0,3})$/.exec(String(hash || ""));
  if (!m) return null;
  let id;
  try { id = decodeURIComponent(m[1]); } catch (e) { return null; }
  const params = new URLSearchParams(m[2].slice(1));
  params.set("id", id);
  return lerPedido(params);
}
/* planodevoo://bloco?dia=..&id=..: so dia valido e id de bloco (h + HHMM). */
function blocoDoLink(params) {
  const dia = params.get("dia"), id = params.get("id");
  return /^\d{4}-\d{2}-\d{2}$/.test(dia || "") && /^h\d{4}$/.test(id || "") ? { dia, id } : null;
}
/* Abre o que o link pediu. Espera os dados (o pedido fica guardado ate PV.pronto). Com acao, o aviso que tocou
   para: o "visto" so vale se a tarefa ainda tem o mesmo quando e ninguem respondeu (adiada em outro lugar = nada).
   O "Adiar aviso" de um aviso antes nao e "visto" de nada: abre a folha de adiar, ou a ficha se nao ha mais aviso. */
function abrirPedido(ped) {
  if (!ped || !ped.id) return;
  if (!PV.pronto) { Nativo.itemDoEndereco = ped; return; }
  if (folhaAtual) fecharFolhaDoPedido();
  const it = acharItem(ped.id);
  if (!it) { navegar("hoje"); brinde("Essa tarefa não está mais aqui."); return; }
  if (ped.acao && ped.acao !== "adiar-aviso" && ped.q && it.quando === ped.q && !PV.respostas.has(ped.id + "@" + ped.q)) {
    Banco.resposta({ item: ped.id, quando: ped.q, resposta: "visto" });
    pararNoAparelho(ped.id + "@" + ped.q);
  }
  /* o fim do timer: gasta a copia da pagina, senao o relogio dela abre o Tempo! de novo. So se for o mesmo timer (mesma
     tarefa, mesmo passo) e ja vencido: um link velho nao para o timer que ele religou depois */
  const t = PV.cfg && PV.cfg.timer;
  const meu = ped.acao === "fim-timer" && !!t && t.item === ped.id && (t.sub || null) === (ped.sub || null) && t.fim <= agora();
  if (meu) { tempoPendente = null; pararTimer(); }
  /* o link de um passo antigo (sub, de um aviso ou timer do 4.2): desde o 4.3 o passo e uma tarefa. Abre a ficha do passo
     convertido, ou a da tarefa (idDoPassoAntigo, passos.js) */
  if (ped.sub) { abrirEdicao(idDoPassoAntigo(ped.id, ped.sub)); return; }
  if (ped.acao && it.feitoEm) { abrirEdicao(ped.id); return; }  // ja concluida: nem Agora, nem Quando, nem "terminou?"
  if (ped.acao === "agora") abrirAgora(ped.id);
  else if (ped.acao === "quando") abrirQuando(ped.id);
  else if (ped.acao === "adiar-aviso") { if (!abrirAdiarAviso(ped.id)) abrirEdicao(ped.id); }
  else if (ped.acao === "fim-timer") abrirTempo({ item: ped.id, sub: null, titulo: meu && t.titulo ? String(t.titulo) : it.titulo });
  else abrirEdicao(ped.id);
}
/* A tarefa do link abre no lugar da folha de cima. O link #item= seguido com a pagina aberta empilhou a entrada dele
   (sem o pv da folha) por cima da folha: ela sai junto com a da folha, num passo so (history.go(-2), como o
   fecharTodasAsFolhas). Dois history.back() seguidos o Chromium nao garante como duas voltas, e a que sobrasse viraria
   um voltar morto depois. O link do app (planodevoo://) nao empilha nada: a entrada atual e a da folha, e o fecharFolha
   volta so ela. Com uma volta nossa no ar o historico ainda nao diz onde esta, entao nada a mais (e o #item= nem chega
   aqui nessa hora: o enderecoMudou volta sem ler o endereco). */
function fecharFolhaDoPedido() {
  const f = folhaAtual;
  const porCima = !voltasNoAr && !!f.empilhou && !(history.state && history.state.pv === pilhaDeFolhas.length);
  if (!porCima) return fecharFolha();
  voltarNoHistorico(esquecerEscritaDa(f) ? 1 : 2);  // antes do aoFechar dela, como no tirarDoTopo
  tirarDoTopo(true);
  desenhar();
  if (!folhaAtual && typeof abrirTempoPendente === "function") abrirTempoPendente();  // como no fecharFolha
}
function lerItemDoEndereco() {
  const ped = pedidoDoEndereco(location.hash);
  if (!ped) return false;
  Nativo.itemDoEndereco = ped;
  escreverNoHistorico(acertarEndereco);  // o endereco volta a dizer a aba, e a entrada guarda o estado que tinha
  abrirItemDoEndereco();
  return true;
}
function abrirItemDoEndereco() {
  const ped = Nativo.itemDoEndereco;
  if (!ped || !PV.pronto || PV.precisaEntrar) return;
  Nativo.itemDoEndereco = null;
  abrirPedido(ped);
}
/* Sobra da versao 1.0: print compartilhado sem internet que ainda espera para subir. Na 1.1 quem
   cuida disso e a fila do Android; isto so termina o que ficou. */
async function lerArquivoDoCelular(caminho) {
  const r = await fetch(window.Capacitor.convertFileSrc("file://" + caminho));
  if (!r.ok) throw new Error("arquivo sumiu");
  return r.blob();
}
function lerFotosPendentes() { try { return JSON.parse(localStorage.getItem(FOTOS_PENDENTES) || "[]"); } catch (e) { return []; } }
let subindoFotos = false;
async function subirFotosPendentes() {
  if (subindoFotos || !PV.pronto || !Cap.fotos) return;
  subindoFotos = true;
  try {
    for (const p of lerFotosPendentes()) {
      const tirar = () => { try { localStorage.setItem(FOTOS_PENDENTES, JSON.stringify(lerFotosPendentes().filter(x => !(x.item === p.item && x.caminho === p.caminho)))); } catch (e) { /* sem espaco */ } };
      const it = PV.itens.get(p.item);
      if (!it) { tirar(); continue; }  // item apagado ou concluido antes de a foto subir
      let blob;
      try { blob = await lerArquivoDoCelular(p.caminho); } catch (e) { tirar(); continue; }
      let r;
      try { r = await Cap.fotos.upload(blob); } catch (e) { break; }  // ainda sem rede: tenta na proxima
      it.fotos = (it.fotos || []).concat(r.id);
      Banco.item(it);
      tirar();
    }
  } finally { subindoFotos = false; }
}

/* ---------- ajustes do celular: sem eles o lembrete nao toca com o app fechado ---------- */
function blocoAjustesDoCelular() {
  const e = Nativo.estado;
  if (!Nativo.P || !e || PV.precisaEntrar) return "";
  const falta = [];
  if (!e.notificacoes) falta.push(["Permitir avisos", "nativo-notificacoes", "", "sem isso nenhum lembrete aparece"]);
  if (!e.alarmesExatos) falta.push(["Permitir alarmes na hora certa", "nativo-ajuste", "alarmes", "sem isso o aviso pode atrasar alguns minutos"]);
  if (!e.bateriaLivre) falta.push(["Tirar a economia de bateria", "nativo-ajuste", "bateria", "sem isso o celular pode calar o app quando está bloqueado"]);
  if (e.canalAvisos === false) falta.push(["Ligar o canal dos avisos", "nativo-ajuste", "canal", "os avisos insistentes estão desligados nas notificações: sem isso eles não aparecem nem tocam"]);
  if (e.silencioTotal) falta.push(["Ver o Não Perturbe", "nativo-ajuste", "naoperturbe", "o Silêncio total está ligado: nele, nem despertador toca"]);
  else if (e.alarmesNoNaoPerturbe === false) falta.push(["Permitir alarmes", "nativo-ajuste", "naoperturbe", "o Não Perturbe está ligado e bloqueia alarmes: os avisos não vão tocar"]);
  if (!falta.length) return "";
  let dispensado = 0; try { dispensado = Number(localStorage.getItem(DISPENSA_AJUSTES) || 0); } catch (x) { dispensado = 0; }
  const essencial = !e.notificacoes || e.canalAvisos === false;
  if (!essencial && Date.now() - dispensado < 7 * 86400000) return "";  // avisos sao essenciais: esses nunca somem
  const samsung = /samsung/i.test(e.fabricante || "") ? `<p class="sub">No Samsung, confira também: Configurações &gt; Aplicativos &gt; Plano de Voo &gt; Bateria &gt; <b>Sem restrições</b>.</p>` : "";
  return `<div class="aviso" style="flex-direction:column;align-items:stretch;gap:8px"><span style="display:flex;justify-content:space-between;align-items:center"><b>Para os lembretes tocarem com o app fechado</b>${ajuda("celular")}</span>
    ${falta.map(([rot, acao, qual, porque]) => `<span style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="sub" style="margin:0">${porque}</span><button class="bt" data-acao="${acao}" data-qual="${qual}">${rot}</button></span>`).join("")}
    ${samsung}
    <p class="sub">Para ver os botões com a tela bloqueada, deixe as notificações dela em modo detalhado.</p>
    <span style="text-align:right"><button class="bt" data-acao="nativo-ajuste" data-qual="telabloqueada">Ver notificações</button></span>
    <p class="sub">Se você usar “Forçar parada” nas configurações, os avisos só voltam quando abrir o app.</p>
    ${!essencial ? '<span style="text-align:right"><button class="bt" data-acao="nativo-dispensar">Agora não</button></span>' : ""}</div>`;
}
const ACOES_NATIVAS = {
  async "nativo-notificacoes"() { try { Nativo.estado = await Nativo.P.pedirNotificacoes(); } catch (e) { /* recusou */ } desenhar(); },
  "nativo-ajuste"(d) { Nativo.P.abrirAjuste({ qual: d.qual }).catch(() => brinde("Não consegui abrir os ajustes do celular.")); },
  "nativo-dispensar"() { try { localStorage.setItem(DISPENSA_AJUSTES, String(Date.now())); } catch (e) { /* sem armazenamento */ } desenhar(); },
};
