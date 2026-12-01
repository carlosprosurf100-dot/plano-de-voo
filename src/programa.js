"use strict";
/* O Plano de Voo como programa do PC. Instalado pelo aplicativo do Claude
   ("Instalar como app"), ele ganha janela e icone proprios, um icone ao lado do
   relogio, um atalho global, avisos do Windows e - o principal - recolhe as frases
   que o Ditado grava com Ctrl direito + Shift direito.

   A ponte com o Ditado e uma pasta: ele grava um arquivo por frase em
   ~/ditado/saida; aqui cada arquivo vira um item da caixa de entrada e e apagado
   so depois de salvo no banco. Fora do programa instalado (navegador, celular)
   nada disto existe e a pagina segue normal. */

const Prog = { d: null, instalado: false, podeInstalar: false, voz: "fora", erro: "", recolhidas: 0 };
const PASTA_DA_VOZ = "~/ditado/saida";
const PERMISSOES = ["full-access", "menu-bar", "shortcuts", "notifications"];
const ATALHO_CAPTURA = "Control+Alt+N";
let recolhendo = false, permissoes = {}, lembretesAvisados = new Set();

function desenharIcone() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d");
  x.fillStyle = "#b0126b"; x.beginPath(); x.arc(128, 128, 122, 0, Math.PI * 2); x.fill();
  x.translate(128, 132); x.rotate(-0.5); x.scale(8.2, 8.2); x.translate(-12, -12); x.fillStyle = "#ffffff";
  x.fill(new Path2D("M22 12c0 .8-.9 1.4-2 1.4h-5.2L9.6 21H7.4l2.4-7.6H5.6L4 15.6H2.4L3.3 12l-.9-3.6H4l1.6 2.2h4.2L7.4 3h2.2l5.2 7.6H20c1.1 0 2 .6 2 1.4z"));
  return c.toDataURL("image/png");
}
function avisarNoSistema(texto) {
  if (Prog.instalado && permissoes.notifications === "granted") Prog.d.notification.show({ body: String(texto).slice(0, 290) }).catch(() => {});
}
function trazerParaFrente() { if (Prog.instalado) Prog.d.window.show().catch(() => {}); }
/* Segundo plano: a janela some e o programa continua vivo no icone ao lado do relogio. */
function irParaSegundoPlano() {
  if (!Prog.instalado) return;
  Prog.d.window.hide().catch(() => brinde("Não consegui mandar a janela para o segundo plano."));
}
/* O Ditado abre o programa junto com o Windows e deixa um recado (a "marca") pedindo
   segundo plano. Sem recado recente, quem abriu foi o Carlos: a janela fica. */
async function conferirInicioEscondido() {
  if (Prog.voz !== "ligada" || permissoes["menu-bar"] !== "granted") return;
  const caminho = "~/ditado/iniciar-escondido.marca";
  let dado = null;
  try { dado = JSON.parse(await Prog.d.fs.readFile(caminho, "utf8")); } catch (e) { return; }
  Prog.d.fs.rm(caminho).catch(() => {});
  if (dado && agora() - Number(dado.quando) < 180000) irParaSegundoPlano();
}

function aplicarPermissoes() {
  const d = Prog.d, voz = permissoes["full-access"];
  Prog.voz = voz === "granted" ? "ligada" : voz === "denied" ? "negada" : voz === "prompt" ? "pedir" : "indisponivel";
  if (permissoes["menu-bar"] === "granted") d.tray.set({ icon: desenharIcone(), iconIsTemplate: false, toolTip: "Plano de Voo",
    menu: [{ label: "Abrir o Plano de Voo", click: trazerParaFrente }, { label: "Capturar…", click: () => { trazerParaFrente(); abrirCaptura(); } },
      { label: "Deixar em segundo plano", click: irParaSegundoPlano }] }).then(ok => { Prog.bandeja = !!ok; }).catch(() => { Prog.bandeja = false; });
  if (permissoes.shortcuts === "granted") d.globalShortcut.register(ATALHO_CAPTURA, () => { trazerParaFrente(); if (!folhaAtual) abrirCaptura(); }).catch(() => {});
  if (Prog.voz === "ligada") recolherVoz();
}
async function ligarPrograma() {
  const c = window.claude; if (!c || typeof c.use !== "function") return;
  let d = null; try { d = await c.use("desktop"); } catch (e) { d = null; }
  Prog.d = d; if (!d) return;
  if (!d.fs) { // aberto no navegador ou no painel: so da para oferecer a instalacao
    try { Prog.podeInstalar = (await d.install.state()) === "available"; } catch (e) { Prog.podeInstalar = false; }
    return desenhar();
  }
  Prog.instalado = true;
  d.app.dock.setIcon(desenharIcone()).catch(() => {});
  d.window.setOptions({ width: 1080, height: 780, minWidth: 380, minHeight: 560 }).catch(() => {});
  try { permissoes = await d.permissions.state(); } catch (e) { permissoes = {}; }
  aplicarPermissoes(); desenhar();
  conferirInicioEscondido();
  setInterval(recolherVoz, 4000);
  window.addEventListener("focus", recolherVoz);
}
/* Pede as permissoes de uma vez. So pode ser chamado a partir de um clique. */
async function pedirPermissoes() {
  if (!Prog.instalado) return;
  try { permissoes = await Prog.d.permissions.request(PERMISSOES); } catch (e) { Prog.erro = String((e && e.message) || e).slice(0, 140); }
  aplicarPermissoes(); desenhar();
  brinde(Prog.voz === "ligada" ? "Caixa de entrada por voz ligada." : "Sem a permissão, a caixa por voz fica desligada.");
}
/* Imagens coladas no botao "+" chegam como PNG ao lado do pedido. */
async function subirImagens(nomes) {
  const ids = [];
  if (!nomes.length) return ids;
  if (!Cap.fotos) throw new Error("envio de imagens indisponível nesta janela");
  for (const nome of nomes) {
    let bytes;
    try { bytes = await Prog.d.fs.readFile(PASTA_DA_VOZ + "/" + nome); }
    catch (e) { if (String(e && e.message).startsWith("ENOENT")) continue; throw e; }
    ids.push((await Cap.fotos.upload(new Blob([bytes], { type: "image/png" }))).id);
  }
  return ids;
}
async function apagarImagens(nomes) {
  for (const nome of nomes) await Prog.d.fs.rm(PASTA_DA_VOZ + "/" + nome).catch(() => {});
}

/* Um pedido vindo da pasta do Ditado: fala (Ctrl+Shift direitos) ou o botao "+" flutuante.
   Devolve quantos itens criou. Cada pedido tem id proprio, entao chegar duas vezes nao duplica. */
async function aplicarPedido(dado, nomeDoArquivo) {
  const tipo = String((dado && dado.tipo) || "entrada");
  const texto = dado && typeof dado.texto === "string" ? dado.texto.trim() : "";
  const base = "voz-" + String((dado && dado.id) || nomeDoArquivo).replace(/[^A-Za-z0-9-]/g, "").slice(0, 60);
  const criado = Date.parse(dado && dado.quando) || agora();
  if (tipo === "timer") {
    const min = Math.max(1, Math.min(600, Number(dado.minutos) || 25));
    iniciarTimer(min, texto); return 0;
  }
  if (tipo === "abrir") {
    trazerParaFrente();
    if (dado.tela === "plano") abrirAssistente({});
    else if (dado.tela === "torre") abrirTorre();
    return 0;
  }
  const imagens = Array.isArray(dado && dado.imagens)
    ? dado.imagens.filter(n => typeof n === "string" && /^[A-Za-z0-9-]+\.png$/.test(n)).slice(0, 5) : [];
  if (!texto && !imagens.length) return 0;
  const item = (id, titulo, campos) => novoItem(Object.assign({ id, titulo: titulo.slice(0, 280), nota: titulo.length > 280 ? titulo : "", origem: "voz", criado }, campos));
  if (tipo === "despejo") {
    let n = 0;
    const linhas = texto.split(/\n+/).map(l => l.trim()).filter(Boolean).slice(0, 50);
    for (let k = 0; k < linhas.length; k++) {
      const id = base + "-" + k;
      if (!(await Banco.existeItem(id))) { await Banco.gravarItem(item(id, linhas[k], { criado: criado + k })); n++; }
    }
    return n;
  }
  if (await Banco.existeItem(base)) { await apagarImagens(imagens); return 0; }
  const campos = { entrada: {}, tarefa: { lista: "proximas" }, hoje: { lista: "proximas", hoje: diaISO() },
    lembrete: { lista: "proximas", quando: typeof dado.lembrete === "string" ? dado.lembrete.slice(0, 16) : null } }[tipo] || {};
  campos.fotos = await subirImagens(imagens); // falha aqui deixa o pedido na pasta: tenta de novo daqui a pouco
  await Banco.gravarItem(item(base, texto || "Imagem colada", campos));
  await apagarImagens(imagens);
  return 1;
}

async function recolherVoz() {
  if (recolhendo || Prog.voz !== "ligada" || !PV.pronto || PV.local) return;
  recolhendo = true;
  const d = Prog.d; let novas = 0;
  try {
    let nomes = [];
    try { nomes = (await d.fs.readdir(PASTA_DA_VOZ)).filter(e => e.isFile && e.name.endsWith(".json")).map(e => e.name).sort(); }
    catch (e) { if (!String(e && e.message).startsWith("ENOENT")) throw e; } // pasta ainda nao existe: nada falado
    for (const nome of nomes.slice(0, 25)) {
      const caminho = PASTA_DA_VOZ + "/" + nome;
      let dado; try { dado = JSON.parse(await d.fs.readFile(caminho, "utf8")); } catch (e) { continue; }
      novas += await aplicarPedido(dado, nome.slice(0, -5));
      await d.fs.rm(caminho).catch(() => {}); // so depois de salvo; se o carteiro do Ditado ja apagou, tudo bem
    }
    Prog.erro = "";
  } catch (e) {
    Prog.erro = String((e && e.message) || e).slice(0, 140);
    if (Prog.erro.startsWith("EPERM")) { permissoes["full-access"] = "prompt"; Prog.voz = "pedir"; }
  }
  recolhendo = false;
  if (novas) { Prog.recolhidas += novas; desenhar(); }
}
/* Lembrete com dia e hora: avisa quando chega a hora, se a pagina estiver aberta. */
function conferirLembretes() {
  if (!PV.pronto) return;
  const agoraMs = agora();
  for (const i of PV.itens.values()) {
    if (!i.quando || i.feitoEm || !ATIVAS.includes(i.lista) || lembretesAvisados.has(i.id + i.quando)) continue;
    const t = new Date(i.quando).getTime();
    if (t <= agoraMs && agoraMs - t < 5 * 60000) {
      lembretesAvisados.add(i.id + i.quando); brinde("Lembrete: " + i.titulo); avisarNoSistema("Lembrete: " + i.titulo);
      desenhar();  // a tela Hoje passa a mostrar "Nao confirmada"
    } else if (t <= agoraMs) lembretesAvisados.add(i.id + i.quando);
  }
}

function blocoPrograma() {
  let corpo;
  if (Prog.instalado) {
    const estado = { ligada: "ligada", pedir: "aguardando a sua permissão", negada: "bloqueada nas permissões do programa", indisponivel: "indisponível nesta janela" }[Prog.voz] || "desligada";
    corpo = `<p class="sub">Programa instalado. Caixa de entrada por voz: <b>${estado}</b>${Prog.recolhidas ? ` · ${plural(Prog.recolhidas, "frase recolhida", "frases recolhidas")} nesta sessão` : ""}.</p>
      ${Prog.voz === "ligada" ? `<p class="sub">Em qualquer programa: segure <span class="mono">Ctrl direito + Shift direito</span>, fale e solte. <span class="mono">Ctrl+Alt+N</span> abre a captura por escrito.</p>` : ""}
      ${Prog.voz === "ligada" ? '<div><button class="bt" data-acao="segundo-plano">Deixar em segundo plano</button></div><p class="sub">Em segundo plano a janela some e o programa continua no ícone do avião, ao lado do relógio. O Ditado abre o programa junto com o Windows, já em segundo plano.</p>' : ""}
      ${Prog.voz === "pedir" ? '<div><button class="bt forte" data-acao="ligar-voz">Ligar a caixa de entrada por voz</button></div>' : ""}
      ${Prog.voz === "negada" ? '<div><button class="bt" data-acao="permissoes-programa">Abrir as permissões</button></div>' : ""}
      ${Prog.erro ? `<div class="aviso"><span>Detalhe técnico: ${esc(Prog.erro)}</span></div>` : ""}`;
  } else if (Prog.podeInstalar) {
    corpo = `<p class="sub">Instale o Plano de Voo como programa: janela e ícone próprios, e a caixa de entrada por voz.</p><div><button class="bt forte" data-acao="instalar-programa">Instalar como programa</button></div>`;
  } else {
    corpo = `<p class="sub">No PC, use o programa <b>Plano de Voo (Artifact)</b>, que fica no Menu Iniciar e na Área de Trabalho: janela própria e ícone ao lado do relógio.</p>
      <p class="sub">Caixa de entrada por voz: com o programa ligado no PC, segure <span class="mono">Ctrl direito + Shift direito</span> em qualquer programa, fale e solte.${Prog.recolhidas ? ` ${plural(Prog.recolhidas, "frase recebida", "frases recebidas")} nesta sessão.` : ""}</p>`;
  }
  return secao("Programa no PC", "programa", corpo);
}
function dicaDeVoz() {
  if (!Prog.instalado) {
    const noPC = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
    return noPC ? `<p class="sub">Por voz, de qualquer programa do PC: segure <span class="mono">Ctrl direito + Shift direito</span>, fale e solte. ${ajuda("voz")}</p>` : "";
  }
  if (Prog.voz === "ligada") return `<p class="sub">Por voz, de qualquer programa: segure <span class="mono">Ctrl direito + Shift direito</span>, fale e solte. ${ajuda("voz")}</p>`;
  if (Prog.voz === "pedir") return `<div class="aviso"><span>A caixa de entrada por voz precisa da sua permissão.</span><span style="display:flex;gap:6px;align-items:center">${ajuda("voz")}<button class="bt forte" data-acao="ligar-voz">Ligar</button></span></div>`;
  return "";
}

/* Recebedor de frases ditadas, para quando o programa NAO esta instalado (janela
   do navegador ou do aplicativo do Claude). O Ditado preenche o campo escondido
   #voz-texto pela acessibilidade do Windows, com {"id","texto","quando"}, e aperta
   #voz-anotar. A resposta volta no proprio campo: "OK:<id>" ou "ERRO:<motivo>" -
   e so depois de salvo de verdade, porque o Ditado apaga a frase da fila ao ler OK. */
async function receberFraseDitada() {
  const campo = document.getElementById("voz-texto"); if (!campo) return;
  let dado; try { dado = JSON.parse(campo.value); } catch (e) { campo.value = "ERRO:formato"; return; }
  const texto = String((dado && dado.texto) || "").trim(), bruto = String((dado && dado.id) || "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 60);
  if (!texto || !bruto) { campo.value = "ERRO:vazio"; return; }
  if (!PV.pronto) { campo.value = "ERRO:carregando"; return; }
  campo.value = "AGUARDE:" + bruto;
  try {
    const id = "voz-" + bruto;
    if (!(await Banco.existeItem(id))) await Banco.gravarItem(novoItem({ id, titulo: texto.slice(0, 280), nota: texto.length > 280 ? texto : "", origem: "voz", criado: Date.parse(dado.quando) || agora() }));
    campo.value = "OK:" + bruto; Prog.recolhidas++; desenhar();
  } catch (e) { campo.value = "ERRO:banco"; }
}
