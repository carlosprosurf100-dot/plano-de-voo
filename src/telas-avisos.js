"use strict";
/* As telas dos avisos insistentes: o campo "Tipo de aviso", a lista e o editor de tipos, e o bloco
   "Nao confirmada" da tela Hoje. As regras moram em avisos.js; aqui so se desenha e se responde aos toques.

   A folha que tem o campo guarda a escolha em `alarme`: C (criar), E (ficha), VT (virar tarefa) ou Tr (triagem). */

const SO_NESTA = "__so";
const DE_FABRICA = ["lembrete", "urgente"];  // mudam e voltam ao padrao, mas nao se apagam
const NOME_DO_JEITO = { vibrar: "Só vibra", bipar: "Vibra e bipa", furar: "Fura o silencioso" };
let adiandoAviso = null;  // a tarefa que esta mostrando as opcoes de adiar
/* Toque duplo: depois de uma resposta, outra tarefa (ou outra opcao) aparece no mesmo lugar, e o
   segundo toque valeria para ela. Por isso, logo depois de os botoes mudarem, os toques nao contam. */
const ESPERA_DO_TOQUE = 500;
let botoesNaTela = "", botoesMudaramEm = 0;
const toqueRepetido = () => agora() - botoesMudaramEm < ESPERA_DO_TOQUE;

const temProprio = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
/* O que a ficha mostra para uma tarefa: com hora e sem escolha, um aviso so; sem hora, vai nascer Lembrete. */
const alarmeInicial = it => (it.alarme !== undefined && it.alarme !== null ? it.alarme : it.quando ? "um" : "lembrete");
const quandoNoCampo = q => (q && String(q).length < 16 ? String(q).slice(0, 10) + "T09:00" : String(q || "").slice(0, 16));
function ondeFicaOAlarme() {
  if (!folhaAtual) return null;
  if (folhaAtual === folhaCaptura) return { dono: C, prefixo: "c" };
  if (folhaAtual.E) return { dono: folhaAtual.E, prefixo: "e" };
  if (folhaAtual.VT) return { dono: folhaAtual.VT, prefixo: "vt" };
  return folhaAtual.Tr ? { dono: folhaAtual.Tr, prefixo: "t" } : null;
}

/* ---------- o campo ---------- */
function campoTipo(prefixo, alarme) {
  const tipos = todosOsTipos(PV.tipos), so = !!alarme && typeof alarme === "object";
  const atual = so ? SO_NESTA : alarme === undefined || alarme === null ? "um" : temProprio(tipos, alarme) ? alarme : "lembrete";
  const plano = so ? planoDoItem({ alarme }, PV.tipos) : tipos[atual];
  const opcao = (v, nome) => `<option value="${esc(v)}"${v === atual ? " selected" : ""}>${esc(nome)}</option>`;
  return `<label class="campo"><span class="rotulo">Tipo de aviso ${ajuda("tipoaviso")}</span><select id="${prefixo}-alarme" data-av-campo="${prefixo}">${
    Object.entries(tipos).map(([id, p]) => opcao(id, p.nome)).join("")}${opcao(SO_NESTA, "Só nesta tarefa…")}</select></label>
    <p class="sub av-resumo"><span>${esc(resumoDoPlano(plano))}</span>${so ? '<button type="button" class="bt leve" data-acao="av-mudar-so">Mudar</button>' : ""}</p>`;
}
const caixaTipo = (prefixo, alarme, escondida) => `<div id="${prefixo}-campo-alarme" class="campo-alarme"${escondida ? " hidden" : ""}>${campoTipo(prefixo, alarme)}</div>`;
function refazerCampoTipo() {
  const f = ondeFicaOAlarme(), el = f && document.getElementById(f.prefixo + "-campo-alarme");
  if (el) el.innerHTML = campoTipo(f.prefixo, f.dono.alarme);
}
/* Na ficha e em Virar tarefa, o tipo so faz sentido com hora. */
function acertarCampoTipo() {
  const campo = !folhaAtual ? "" : folhaAtual.E ? "#e-quando" : folhaAtual.VT ? "#vt-hora" : "";
  const el = campo && document.getElementById(folhaAtual.E ? "e-campo-alarme" : "vt-campo-alarme");
  if (el) el.hidden = !valor(campo);
}

/* Ao abrir o editor por cima de uma ficha, o que estava digitado volta depois. */
const camposDaFolha = () => [...document.querySelectorAll("#folha input[id], #folha select[id], #folha textarea[id]")].filter(el => !/-alarme$/.test(el.id));
function abrirSoNesta() {
  const f = ondeFicaOAlarme(); if (!f) return;
  const folha = folhaAtual, digitado = camposDaFolha().map(el => [el.id, el.value, el.checked]);
  const atual = planoDoItem({ alarme: f.dono.alarme }, PV.tipos) || copia(TIPOS_PADRAO.um);
  abrirEditorDeTipo({
    so: true, plano: Object.assign(atual, { nome: "Só nesta tarefa" }),
    aoSalvar(plano) { f.dono.alarme = plano; },
    voltar() {
      abrirFolha(folha);
      const agoraNaTela = new Map(camposDaFolha().map(el => [el.id, el]));
      for (const [id, v, marcadoAntes] of digitado) {
        const el = agoraNaTela.get(id); if (!el) continue;
        el.value = v; el.checked = marcadoAntes;
        if (id === "e-plano") mostrarEscalas(v);
      }
      acertarCampoTipo();
    },
  });
}

/* ---------- tela Hoje: o que ficou sem resposta ---------- */
function blocoNaoConfirmados() {
  const lista = naoConfirmados(PV.itens.values(), PV.respostas, PV.tipos, agora());
  const botoes = lista.map(i => chaveDoLembrete({ id: i.id, quando: i.quando }) + (adiandoAviso === i.id ? "+" : "")).join("|");
  if (botoes !== botoesNaTela) { if (botoesNaTela) botoesMudaramEm = agora(); botoesNaTela = botoes; }
  if (!lista.length) return "";
  const bt = (it, r, rotulo, extra, forte) => `<button class="bt${forte ? " forte" : ""}" data-acao="aviso-resp" data-id="${esc(it.id)}" data-r="${r}"${extra || ""}>${rotulo}</button>`;
  return secao(lista.length === 1 ? "Não confirmada" : "Não confirmadas", "naoconfirmada", `<div class="fichas">${lista.map(it => `<div class="av-pendente">
      <button class="corpo" data-acao="editar" data-id="${esc(it.id)}"><span class="titulo">${esc(it.titulo)}</span><span class="meta"><span class="etq amb">${esc(quandoCurto(it.quando))}</span></span></button>
      <div class="av-botoes">${adiandoAviso === it.id
        ? bt(it, "adiado", "10 min", ' data-o="10"') + bt(it, "adiado", "1 hora", ' data-o="60"') + bt(it, "adiado", "Amanhã", ' data-o="amanha"') + `<button class="bt" data-acao="aviso-horario" data-id="${esc(it.id)}">Escolher horário</button>`
        : bt(it, "feito", "Feito", "", true) + `<button class="bt" data-acao="aviso-adiar" data-id="${esc(it.id)}">Adiar</button>` + bt(it, "visto", "Visto")}</div></div>`).join("")}</div>`);
}
function responderAviso(id, resposta, opcao) {
  const it = PV.itens.get(id);
  if (!it || !it.quando) return;
  adiandoAviso = null;
  if (typeof pararNoAparelho === "function") pararNoAparelho(chaveDoLembrete({ id: it.id, quando: it.quando }));  // cala ja
  if (resposta === "feito") { if (!it.feitoEm) alternarConclusao(id); }
  else if (resposta === "adiado") {
    it.quando = adiarPara(it.quando, opcao, agora());
    Banco.item(it, { porAdiar: true });
    brinde(`Adiada para ${quandoCurto(it.quando)}.`);
  } else {
    Banco.resposta({ item: it.id, quando: it.quando, resposta: "visto" });
    brinde("Visto. A tarefa continua aberta.");
  }
  desenhar();
}

/* ---------- lista de tipos ---------- */
const ORDEM_DOS_TIPOS = { lembrete: 0, urgente: 1, um: 3 };
function abrirTipos() {
  abrirFolha({
    desenhar() {
      const lista = Object.entries(todosOsTipos(PV.tipos)).sort(([a, p], [b, q]) =>
        (ORDEM_DOS_TIPOS[a] ?? 2) - (ORDEM_DOS_TIPOS[b] ?? 2) || p.nome.localeCompare(q.nome, "pt-BR"));
      const linha = ([id, p]) => {
        const dentro = `${p.simbolo === "sirene" ? ICO.sirene : ICO.sino}<span><b>${esc(p.nome)}</b><small>${esc(resumoDoPlano(p))}</small></span>`;
        return id === "um" ? `<div class="escolha parada">${dentro}</div>` : `<button class="escolha" data-acao="av-editar" data-id="${esc(id)}">${dentro}</button>`;
      };
      return cabecalho("Tipos de aviso", "tipoaviso") + `<div class="escolhas">${lista.map(linha).join("")}</div>
        <p class="sub">Mudar um tipo vale para os próximos avisos. O que já está tocando continua como começou.</p>
        <div class="rodape"><button class="bt forte" data-acao="av-novo">Criar um tipo</button></div>`;
    },
  });
}

/* ---------- editor ---------- */
function graficoDoPlano(p) {
  let minuto = 0;
  const bloco = Math.min(22, Math.floor(120 / Math.max(1, ...p.passos.map(a => a.bipes))) - 2);
  return `<div class="av-seq" style="--bloco:${Math.max(3, bloco)}px" role="img" aria-label="${esc(resumoDoPlano(p))}">${p.passos.map((a, k) => {
    minuto += k ? a.espera : 0;
    return `<span class="av-col ${a.jeito}">${"<i></i>".repeat(a.jeito === "vibrar" ? 1 : a.bipes)}<b>${minuto}</b></span>`;
  }).join("")}</div>
    <p class="sub av-legenda"><span class="vibrar"><i></i>só vibra</span><span class="bipar"><i></i>respeita o silencioso</span><span class="furar"><i></i>fura o silencioso</span></p>`;
}
/* { id?, plano, aoSalvar(plano), voltar?(), so?, apagavel? } */
function abrirEditorDeTipo({ id, plano, aoSalvar, voltar, so }) {
  const Av = { id, so: !!so, plano: copia(plano), aberto: false, pergunta: null, erro: "", testando: false, aoSalvar };
  abrirFolha({
    Av,
    desenhar() {
      const p = Av.plano, fortes = p.passos.filter(a => a.jeito === "furar").length, leves = p.passos.length - fortes;
      const intervalo = p.passos.length > 1 ? p.passos[p.passos.length - 1].espera : 1;
      const faixa = (grupo, campo, rotulo, min, max, v, unidade) => `<label class="campo"><span class="rotulo av-valor">${rotulo}<b id="av-v-${campo}" data-unidade="${unidade}">${v}${unidade}</b></span>
        <input type="range" id="av-${campo}" data-av-${grupo}="${campo.replace("rep-", "")}" data-av-mostra="av-v-${campo}" min="${min}" max="${max}" value="${v}"></label>`;
      const passo = (a, k) => `<div class="av-linha"><b>${k + 1}º</b>
        <input type="number" id="av-e${k}" data-av-k="${k}" data-av-c="espera" inputmode="numeric" min="${k ? 1 : 0}" max="${LIMITES.espera}" value="${a.espera}" aria-label="Espera do ${k + 1}º aviso, em minutos"${k ? "" : " disabled"}>
        <select id="av-j${k}" data-av-k="${k}" data-av-c="jeito" aria-label="Jeito do ${k + 1}º aviso">${JEITOS.map(v => `<option value="${v}"${v === a.jeito ? " selected" : ""}>${NOME_DO_JEITO[v]}</option>`).join("")}</select>
        <input type="number" id="av-b${k}" data-av-k="${k}" data-av-c="bipes" inputmode="numeric" min="1" max="${LIMITES.bipes}" value="${a.bipes || ""}" aria-label="Bipes do ${k + 1}º aviso"${a.jeito === "vibrar" ? " disabled" : ""}>
        <button type="button" class="bt" data-acao="av-tirar" data-k="${k}" aria-label="Tirar o ${k + 1}º aviso"${p.passos.length === 1 ? " disabled" : ""}>×</button></div>`;
      const erro = Av.erro || (Av.so ? erroDoPlano(p) : "");
      return cabecalho(Av.so ? "Só nesta tarefa" : "Tipo de aviso", "tipoaviso") + `
        ${Av.so ? "" : `<label class="campo"><span class="rotulo">Nome</span><input type="text" id="av-nome" maxlength="${LIMITES.nome}" value="${esc(p.nome || "")}" placeholder="Ex.: Remédio"></label>`}
        <div><div class="rotulo">Desenho no PC</div><div class="trilho">${[["sino", "Sino"], ["sirene", "Sirene"]].map(([s, n]) =>
          `<button type="button" class="pilula" data-acao="av-simbolo" data-s="${s}" aria-pressed="${p.simbolo === s}">${n}</button>`).join("")}</div></div>
        <p class="av-total"><b>${esc(resumoDoPlano(p))}</b>${p.repetir.vezes ? `<br>Sem resposta: ${totalDeAvisos(p)} avisos em ${tempoCurto(duracaoTotal(p))}` : ""}</p>
        ${graficoDoPlano(p)}
        ${Av.pergunta ? `<div class="aviso" role="alert"><span>${Av.pergunta.texto}</span><span class="av-botoes"><button class="bt" data-acao="av-nao">Manter</button><button class="bt forte" data-acao="av-sim">${Av.pergunta.sim}</button></span></div>` : ""}
        <div class="rotulo">Ajuste rápido ${ajuda("jeitos")}</div>
        <div class="linha2">${faixa("rapido", "intervalo", "Intervalo", 1, Math.max(30, intervalo), intervalo, " min")}
          ${faixa("rapido", "suaves", "Respeitam o silencioso", fortes ? 0 : 1, Math.max(leves, Math.min(10, LIMITES.avisos - fortes)), leves, "")}
          ${faixa("rapido", "bipes", "Bipes ao furar o silencioso, até", leves ? 0 : 1, Math.max(fortes, Math.min(10, LIMITES.avisos - leves)), fortes, "")}</div>
        <button type="button" class="bt" data-acao="av-detalhes" aria-expanded="${Av.aberto}">${Av.aberto ? "Fechar o aviso por aviso" : "Ajustar aviso por aviso"}</button>
        ${Av.aberto ? `<div class="av-linhas"><div class="av-linha av-cab"><span></span><span>Espera (min)</span><span>Jeito</span><span>Bipes</span><span></span></div>${p.passos.map(passo).join("")}
          <button type="button" class="bt" data-acao="av-mais"${p.passos.length >= LIMITES.avisos ? " disabled" : ""}>Adicionar aviso</button></div>` : ""}
        <div class="rotulo">Se ninguém responder ${ajuda("repetiraviso")}</div>
        <div class="linha2">${faixa("repetir", "rep-vezes", "Repetir", 0, LIMITES.vezes, p.repetir.vezes, "×")}
          ${faixa("repetir", "rep-espera", "Depois de esperar", 1, Math.max(60, p.repetir.espera), p.repetir.espera, " min")}</div>
        ${erro ? `<div class="aviso" role="alert"><span>${esc(erro)}</span></div>` : ""}
        ${Nativo.P ? `<div class="av-botoes"><button class="bt" data-acao="av-testar">Testar</button><button class="bt" data-acao="av-parar">Parar o teste</button></div>
          <p class="sub">O teste toca a sequência de verdade, com 3 segundos entre os avisos.</p>` : ""}
        <div class="rodape" style="justify-content:space-between"><span>${Av.so || !Av.id ? "" : DE_FABRICA.includes(Av.id)
          ? '<button class="bt" data-acao="av-padrao">Voltar ao padrão</button>' : `<button class="bt perigo" data-acao="av-apagar">${ICO.lixo}Apagar</button>`}</span>
          <button class="bt forte" data-acao="av-salvar">Salvar</button></div>`;
    },
    aoFechar() {
      if (Av.testando && Nativo.P) Nativo.P.pararTeste().catch(() => {});
      if (voltar) voltar();
    },
  });
}
const editor = () => (folhaAtual && folhaAtual.Av) || null;
function guardarNomeDoTipo() {
  const Av = editor(), el = document.querySelector("#folha #av-nome");
  if (Av && !Av.so && el) Av.plano.nome = el.value;
}
function redesenharEditor(foco) { guardarNomeDoTipo(); redesenharFolha(foco || "#nenhum"); }
const entre = (v, min, max) => Math.min(max, Math.max(min, v));  // um numero enorme travava o app ao desenhar o grafico
const ajeitarEsperas = passos => passos.forEach((a, k) => { a.espera = k ? a.espera || 1 : 0; });

/* Chamada pelos ouvintes da pagina (acoes.js) em "input" e "change". */
function mudouNoAviso(el, evento) {
  const d = el.dataset || {};
  if (el.id === "e-quando" || el.id === "vt-hora") return acertarCampoTipo();
  if (d.avCampo !== undefined) {
    const f = ondeFicaOAlarme();
    if (evento !== "change" || !f) return;
    if (el.value === SO_NESTA) return abrirSoNesta();
    f.dono.alarme = el.value;
    return refazerCampoTipo();
  }
  const Av = editor(); if (!Av) return;
  if (d.avMostra && evento === "input") {  // arrastando: so mostra o numero
    const v = document.getElementById(d.avMostra);
    if (v) v.textContent = el.value + (v.dataset.unidade || "");
    return;
  }
  if (evento !== "change") return;
  const foco = el.id ? "#" + el.id : "", n = el.value === "" ? NaN : Number(el.value);
  if (d.avRapido) {
    const x = ajusteRapido(Av.plano.passos, d.avRapido, n);
    Av.pergunta = x.apaga ? { texto: "Isso apaga ajustes que você fez aviso por aviso.", sim: "Mudar mesmo assim", fazer() { Av.plano.passos = x.passos; } } : null;
    if (!x.apaga) Av.plano.passos = x.passos;
  } else if (d.avRepetir) {
    if (Number.isInteger(n)) Av.plano.repetir[d.avRepetir] = d.avRepetir === "vezes" ? entre(n, 0, LIMITES.vezes) : entre(n, 1, LIMITES.esperaRepetir);
  } else if (d.avK !== undefined) {
    const a = Av.plano.passos[Number(d.avK)]; if (!a) return;
    if (d.avC === "jeito" && JEITOS.includes(el.value)) { a.jeito = el.value; a.bipes = a.jeito === "vibrar" ? 0 : Math.max(1, a.bipes); }
    else if (d.avC === "espera" && Number.isInteger(n)) a.espera = Number(d.avK) ? entre(n, 1, LIMITES.espera) : 0;
    else if (d.avC === "bipes" && Number.isInteger(n)) a.bipes = a.jeito === "vibrar" ? 0 : entre(n, 1, LIMITES.bipes);
    Av.pergunta = null;
  } else return;
  Av.erro = "";
  redesenharEditor(foco);
}

const ACOES_AVISOS = {
  "aviso-resp"(d) { if (!toqueRepetido()) responderAviso(d.id, d.r, d.o); },
  "aviso-horario"(d) { if (!toqueRepetido()) { adiandoAviso = null; abrirQuando(d.id); } },
  "aviso-adiar"(d) { if (!toqueRepetido()) { adiandoAviso = d.id; desenhar(); } },
  "av-tipos"() { abrirTipos(); },
  "av-mudar-so"() { abrirSoNesta(); },
  "av-novo"() {
    const id = "t" + novoId();
    abrirEditorDeTipo({ plano: Object.assign(copia(TIPOS_PADRAO.lembrete), { nome: "" }), aoSalvar: p => Banco.tipo(id, p), voltar: abrirTipos });
  },
  "av-editar"(d) {
    const tipos = todosOsTipos(PV.tipos);
    if (d.id === "um" || !temProprio(tipos, d.id)) return;
    abrirEditorDeTipo({ id: d.id, plano: tipos[d.id], aoSalvar: p => Banco.tipo(d.id, p), voltar: abrirTipos });
  },
  "av-simbolo"(d) { const Av = editor(); if (Av) { Av.plano.simbolo = d.s; redesenharEditor(); } },
  "av-detalhes"() { const Av = editor(); if (Av) { Av.aberto = !Av.aberto; redesenharEditor(); } },
  "av-mais"() {
    const Av = editor(); if (!Av || Av.plano.passos.length >= LIMITES.avisos) return;
    const ultimo = Av.plano.passos[Av.plano.passos.length - 1];
    Av.plano.passos.push(Object.assign(copia(ultimo), { espera: ultimo.espera || 1 }));
    Av.erro = ""; redesenharEditor();
  },
  "av-tirar"(d) {
    const Av = editor(); if (!Av || Av.plano.passos.length <= 1) return;
    Av.plano.passos.splice(Number(d.k), 1);
    ajeitarEsperas(Av.plano.passos);
    Av.erro = ""; redesenharEditor();
  },
  "av-sim"() { const Av = editor(); if (!Av || !Av.pergunta) return; const q = Av.pergunta; Av.pergunta = null; q.fazer(); if (editor() === Av) redesenharEditor(); },
  "av-nao"() { const Av = editor(); if (Av) { Av.pergunta = null; redesenharEditor(); } },
  "av-padrao"() {
    const Av = editor(); if (!Av) return;
    Av.plano = copia(TIPOS_PADRAO[Av.id]); Av.pergunta = null; Av.erro = "";
    redesenharFolha("#nenhum");
    brinde("Voltou ao padrão. Toque em Salvar para valer.");
  },
  "av-apagar"() {
    const Av = editor(); if (!Av) return;
    Av.pergunta = { texto: "Quem usa este tipo passa a usar o Lembrete.", sim: "Apagar",
      fazer() { Banco.tipo(Av.id, Object.assign(copia(PV.tipos.get(Av.id) || Av.plano), { apagado: true })); fecharFolha(); } };
    redesenharEditor();
  },
  "av-salvar"() {
    const Av = editor(); if (!Av) return;
    guardarNomeDoTipo();
    const p = copia(Av.plano);
    if (typeof p.nome === "string") p.nome = p.nome.trim();
    delete p.mudado; delete p.apagado;
    Av.erro = validarPlano(p);
    if (Av.erro) return redesenharFolha("#nenhum");
    Av.aoSalvar(p);
    fecharFolha();
  },
  "av-testar"() {
    const Av = editor(); if (!Av || !Nativo.P) return;
    const erro = erroDoPlano(Av.plano);
    if (erro) { Av.erro = erro; return redesenharEditor(); }
    Av.testando = true;
    Nativo.P.testar({ plano: copia(Av.plano) }).catch(() => brinde("Não consegui tocar o teste agora."));
  },
  "av-parar"() { const Av = editor(); if (Av && Nativo.P) { Av.testando = false; Nativo.P.pararTeste().catch(() => {}); } },
};
