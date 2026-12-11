"use strict";
/* telas-avisos.js: as telas dos avisos insistentes. As regras moram em avisos.js (o mesmo comportamento do Tipos.java)
   e nao mudam; aqui so se desenha e se responde aos toques.
   - O campo "Tipo de aviso" (campoTipoDeAviso), que a ficha (E.alarme) e o Virar tarefa (VT.alarme) usam: os tipos e
     "So nesta tarefa…", que abre o editor por cima da folha; salvar ali poe a sequencia so na folha (ela vale quando a
     tarefa for salva). O campo escolhe direto no estado da folha aberta, e o rotulo, o "?" e os ids (e-alarme, vt-alarme)
     sao os que as folhas leem.
   - A linha da nao confirmada (blocoNaoConfirmada), que a faixa do Hoje desenha: Feito · Adiar · Visto; Adiar abre
     10 min · 1 hora · Amanha · Escolher horario. Responder e a mesma regra da faixa do Hoje.
   - A lista de tipos (abrirTiposDeAviso, que os Ajustes abrem) e o editor de um tipo (abrirEditorDeTipo), com a sequencia
     desenhada em SVG. Um numero enorme travava o app ao desenhar: todo numero passa por entre() antes.
   Os nomes do 3.0 ficam (ACOES_AVISOS, campoTipo, caixaTipo, responderAviso, abrirEditorDeTipo, mudouNoAviso...); a
   lista agora e abrirTiposDeAviso. */

const SO_NESTA = "__so";
const DE_FABRICA = ["lembrete", "urgente"];  // mudam e voltam ao padrao, mas nao se apagam
const NOME_DO_JEITO = { vibrar: "Só vibra", bipar: "Vibra e bipa", furar: "Fura o silencioso" };
const ORDEM_DOS_TIPOS = { lembrete: 0, urgente: 1, um: 3 };
let adiandoAviso = null;   // a tarefa que esta mostrando as opcoes de adiar
let avBotoesNaTela = "";   // os lembretes da faixa na ultima vez: mudou, e os botoes trocaram de lugar

registrarAjuda({
  tipoaviso: ["Tipo de aviso", "Diz como o lembrete insiste: quantas vezes avisa, de quanto em quanto tempo e quando passa a tocar mesmo no silencioso. Só para com Feito, Adiar ou Visto. Os tipos mudam em Ajustes, Tipos de aviso; Só nesta tarefa monta uma sequência só para esta."],
  simboloaviso: ["Desenho no PC", "O ícone que aparece no aviso do computador: o sino para o lembrete comum, a sirene para o que não pode passar. No celular, o que muda é como cada aviso toca."],
  avisoporaviso: ["Aviso por aviso", "Cada linha é um aviso da sequência: quantos minutos espera depois do anterior, como toca (só vibra, vibra e bipa, ou fura o silencioso) e quantos bipes. O primeiro toca na hora marcada."],
  testaraviso: ["Testar", "Toca a sequência de verdade neste celular, com 3 segundos entre um aviso e o outro, para você ouvir como fica. Parar o teste, ou fechar esta folha, corta na hora."],
});

const temProprio = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
/* A folha aberta que tem o campo: a ficha (E) ou o Virar tarefa (VT). */
function ondeFicaOAlarme() {
  if (!folhaAtual) return null;
  if (folhaAtual.E) return { dono: folhaAtual.E, prefixo: "e" };
  return folhaAtual.VT ? { dono: folhaAtual.VT, prefixo: "vt" } : null;
}

/* ---------- o campo ---------- */
function campoTipo(prefixo, alarme) {
  const tipos = todosOsTipos(PV.tipos), so = !!alarme && typeof alarme === "object";
  const atual = so ? SO_NESTA : alarme === undefined || alarme === null ? "um" : temProprio(tipos, alarme) ? alarme : "lembrete";
  const plano = so ? planoDoItem({ alarme }, PV.tipos) : tipos[atual];
  const opcao = (v, nome) => `<option value="${esc(v)}"${v === atual ? " selected" : ""}>${esc(nome)}</option>`, p = esc(prefixo);
  return campo("Tipo de aviso", `<select id="${p}-alarme" data-av-campo="${p}">${Object.entries(tipos).map(([id, t]) => opcao(id, t.nome)).join("")}${opcao(SO_NESTA, "Só nesta tarefa…")}</select>`, "tipoaviso") +
    `<p class="sub av-resumo"><span>${esc(resumoDoPlano(plano))}</span>${so ? '<button type="button" class="bt leve" data-acao="av-mudar-so">Mudar</button>' : ""}</p>`;
}
const caixaTipo = (prefixo, alarme, escondida) => `<div id="${esc(prefixo)}-campo-alarme" class="campo-alarme"${escondida ? " hidden" : ""}>${campoTipo(prefixo, alarme)}</div>`;
/* O campo inteiro para a folha de it: prefixo "e" (ficha) ou "vt" (Virar tarefa); sem ele, o da folha aberta. escondida: o
   Virar tarefa sem hora (o tipo so faz sentido com hora; acertarCampoTipo mostra quando a hora e escrita). */
function campoTipoDeAviso(it, prefixo, escondida) {
  const onde = prefixo || (ondeFicaOAlarme() || { prefixo: "e" }).prefixo;
  return caixaTipo(onde, it ? it.alarme : undefined, escondida);
}
/* No Virar tarefa, o tipo so faz sentido com hora: aparece quando a hora e escrita e some quando ela e apagada. (Na ficha,
   o campo so e desenhado com o lembrete, e ela se refaz quando ele muda.) */
function acertarCampoTipo() {
  const el = folhaAtual && folhaAtual.VT ? document.getElementById("vt-campo-alarme") : null;
  if (el) el.hidden = !valor("#vt-hora");
}
/* Escolheu um tipo: so o campo se refaz (o resumo muda), sem redesenhar a folha (que perderia o digitado). */
function refazerCampoTipo() {
  const f = ondeFicaOAlarme(), el = f && document.getElementById(f.prefixo + "-campo-alarme");
  if (el) el.innerHTML = campoTipo(f.prefixo, f.dono.alarme);
}
/* O editor abre por cima da folha: ela guarda o digitado (guardar) e volta como estava ao fechar. Salvar ali poe a
   sequencia so no estado da folha; a tarefa grava quando ela for salva. */
function abrirSoNesta() {
  const f = ondeFicaOAlarme(); if (!f) return;
  const dono = f.dono, atual = planoDoItem({ alarme: dono.alarme }, PV.tipos) || copia(TIPOS_PADRAO.um);
  abrirEditorDeTipo({ so: true, plano: Object.assign(atual, { nome: "Só nesta tarefa" }), aoSalvar(plano) { dono.alarme = plano; } });
}

/* ---------- a linha da nao confirmada (a faixa e do Hoje) ---------- */
/* Toque duplo: depois de uma resposta, outra tarefa (ou outra opcao) aparece no mesmo lugar, e o segundo toque valeria
   para ela. Mudou a lista (ate por resposta em outro aparelho), os toques esperam um instante (botoesMudaram). */
function avConferirBotoes() {
  const lista = naoConfirmados(PV.itens.values(), PV.respostas, PV.tipos, agora());
  const botoes = lista.map(i => chaveDoLembrete({ id: i.id, quando: i.quando }) + (adiandoAviso === i.id ? "+" : "")).join("|");
  if (botoes === avBotoesNaTela) return;
  if (avBotoesNaTela) botoesMudaram();
  avBotoesNaTela = botoes;
}
function blocoNaoConfirmada(it) {
  avConferirBotoes();
  const id = esc(it.id), bt = (r, rotulo, extra = "", forte = false) => `<button type="button" class="bt${forte ? " forte" : ""}" data-acao="aviso-resp" data-id="${id}" data-r="${r}"${extra}>${rotulo}</button>`;
  const botoes = adiandoAviso === it.id
    ? bt("adiado", "10 min", ' data-o="10"') + bt("adiado", "1 hora", ' data-o="60"') + bt("adiado", "Amanhã", ' data-o="amanha"') + `<button type="button" class="bt" data-acao="aviso-horario" data-id="${id}">Escolher horário</button>`
    : bt("feito", "Feito", "", true) + `<button type="button" class="bt" data-acao="aviso-adiar" data-id="${id}">Adiar</button>` + bt("visto", "Visto");
  return `<div class="cartao nc-linha"><button type="button" class="fim-titulo" data-acao="editar" data-id="${id}">${esc(it.titulo) || '<span class="apagado">(sem título)</span>'}</button>
    <span class="meta"><span class="etq amb">${esc(quandoCurto(it.quando))}</span></span><div class="av-botoes">${botoes}</div></div>`;
}
/* Feito conclui pela ficha (milhas, celebracao); Adiar leva a hora e cala a antiga; Visto cala e deixa aberta. A regra e a
   da faixa do Hoje, num lugar so. */
function responderAviso(id, resposta, opcao) {
  adiandoAviso = null;
  return hjResponderAviso(id, resposta, opcao);
}

/* ---------- a lista de tipos ---------- */
function abrirTiposDeAviso() {
  botoesMudaram();
  abrirFolha({
    tiposDeAviso: true, viva: true,
    desenhar() {
      const lista = Object.entries(todosOsTipos(PV.tipos)).sort(([a, p], [b, q]) =>
        (ORDEM_DOS_TIPOS[a] ?? 2) - (ORDEM_DOS_TIPOS[b] ?? 2) || String(p.nome).localeCompare(String(q.nome), "pt-BR"));
      const linha = ([id, p]) => {
        const dentro = `${p.simbolo === "sirene" ? ICO.sirene : ICO.sino}<span><b>${esc(p.nome)}</b><small>${esc(resumoDoPlano(p))}</small></span>`;
        return id === "um" ? `<div class="escolha parada">${dentro}</div>` : `<button type="button" class="escolha" data-acao="av-editar" data-id="${esc(id)}">${dentro}</button>`;
      };
      return cabecalhoFolha("Tipos de aviso", "tipoaviso") + `<div class="escolhas">${lista.map(linha).join("")}</div>
        <p class="sub">Mudar um tipo vale para os próximos avisos. O que já está tocando continua como começou.</p>` +
        rodape('<button type="button" class="bt forte" data-acao="av-novo">Criar um tipo</button>');
    },
  });
}

/* ---------- o editor ---------- */
const entre = (v, min, max) => Math.min(max, Math.max(min, v));  // um numero enorme travava o app ao desenhar o grafico
const ajeitarEsperas = passos => passos.forEach((a, k) => { a.espera = k ? a.espera || 1 : 0; });
/* A amostra de cor da legenda e de cada bloco do desenho: so SVG. */
const avAmostra = jeito => `<svg class="av-amostra ${jeito}" width="16" height="10" viewBox="0 0 16 10" aria-hidden="true"><rect x="1" y="1" width="14" height="8" rx="2"/></svg>`;
/* A sequencia: uma coluna por aviso, com um bloco por bipe (o que so vibra, um tracejado), e embaixo o minuto em que ele
   toca. A largura e a das colunas: com muitos avisos, o desenho rola de lado dentro da caixa dele. */
function graficoDoPlano(p) {
  const COL = 24, ALTO = 150, CHAO = 126;  // 24 px por aviso: os 14 do Urgente cabem no celular, e o minuto (ate 720) cabe na coluna
  const passos = p.passos.slice(0, LIMITES.avisos), maior = Math.max(1, ...passos.map(a => entre(Number(a.bipes) || 0, 0, LIMITES.bipes)));
  const bloco = Math.max(3, Math.min(22, Math.floor(110 / maior) - 2)), largura = passos.length * COL;
  let minuto = 0;
  const colunas = passos.map((a, k) => {
    minuto += k ? entre(Number(a.espera) || 0, 0, LIMITES.espera) : 0;
    const n = a.jeito === "vibrar" ? 1 : entre(Number(a.bipes) || 1, 1, LIMITES.bipes), alto = a.jeito === "vibrar" ? 8 : bloco, x = k * COL + 4;
    const blocos = Array.from({ length: n }, (_, j) => `<rect x="${x}" y="${CHAO - (j + 1) * (alto + 2)}" width="${COL - 8}" height="${alto}" rx="2"/>`).join("");
    return `<g class="av-col ${esc(a.jeito)}">${blocos}<text x="${k * COL + COL / 2}" y="${ALTO - 6}">${minuto}</text></g>`;
  }).join("");
  return `<div class="av-grafico"><svg class="av-seq" width="${largura}" height="${ALTO}" viewBox="0 0 ${largura} ${ALTO}" role="img" aria-label="${esc(resumoDoPlano(p))}">` +
    `<line class="av-chao" x1="0" y1="${CHAO + 1}" x2="${largura}" y2="${CHAO + 1}"/>${colunas}</svg></div>` +
    `<p class="sub av-legenda"><span>${avAmostra("vibrar")}só vibra</span><span>${avAmostra("bipar")}respeita o silencioso</span><span>${avAmostra("furar")}fura o silencioso</span></p>`;
}
/* { id?, plano, aoSalvar(plano), voltar?() (ao fechar), so? (a sequencia de uma tarefa so: sem nome, sem apagar) } */
function abrirEditorDeTipo({ id, plano, aoSalvar, voltar, so } = {}) {
  const Av = { id, so: !!so, plano: copia(plano), aberto: false, pergunta: null, erro: "", testando: false, aoSalvar };
  botoesMudaram();
  abrirFolha({
    Av, guardar() { guardarNomeDoTipo(Av); },
    desenhar: () => avDesenharEditor(Av),
    aoFechar() {
      if (Av.testando && Nativo.P) { Av.testando = false; try { Promise.resolve(Nativo.P.pararTeste()).catch(() => {}); } catch (e) { /* o aparelho ja parou */ } }
      if (voltar) voltar();
    },
  });
}
function avDesenharEditor(Av) {
  const p = Av.plano, fortes = p.passos.filter(a => a.jeito === "furar").length, leves = p.passos.length - fortes;
  const intervalo = p.passos.length > 1 ? p.passos[p.passos.length - 1].espera : 1;
  const faixa = (grupo, nome, rotulo, min, max, v, unidade) => `<div class="campo"><label class="rotulo av-valor" for="av-${nome}"><span>${rotulo}</span><b id="av-v-${nome}" data-unidade="${unidade}">${v}${unidade}</b></label>` +
    `<input type="range" id="av-${nome}" data-av-${grupo}="${nome.replace("rep-", "")}" data-av-mostra="av-v-${nome}" min="${min}" max="${max}" value="${v}"></div>`;
  const passo = (a, k) => `<div class="av-linha"><b>${k + 1}º</b>
    <input type="number" id="av-e${k}" data-av-k="${k}" data-av-c="espera" inputmode="numeric" min="${k ? 1 : 0}" max="${LIMITES.espera}" value="${a.espera}" aria-label="Espera do ${k + 1}º aviso, em minutos"${k ? "" : " disabled"}>
    <select id="av-j${k}" data-av-k="${k}" data-av-c="jeito" aria-label="Jeito do ${k + 1}º aviso">${JEITOS.map(v => `<option value="${v}"${v === a.jeito ? " selected" : ""}>${NOME_DO_JEITO[v]}</option>`).join("")}</select>
    <input type="number" id="av-b${k}" data-av-k="${k}" data-av-c="bipes" inputmode="numeric" min="1" max="${LIMITES.bipes}" value="${a.bipes || ""}" aria-label="Bipes do ${k + 1}º aviso"${a.jeito === "vibrar" ? " disabled" : ""}>
    <button type="button" class="bt" data-acao="av-tirar" data-k="${k}" aria-label="Tirar o ${k + 1}º aviso"${p.passos.length === 1 ? " disabled" : ""}>${ICO.lixo}</button></div>`;
  const erro = Av.erro || (Av.so ? erroDoPlano(p) : "");
  const lado = Av.so || !Av.id ? "" : DE_FABRICA.includes(Av.id)
    ? '<button type="button" class="bt" data-acao="av-padrao">Voltar ao padrão</button>' : `<button type="button" class="bt perigo" data-acao="av-apagar">${ICO.lixo}Apagar</button>`;
  return cabecalhoFolha(Av.so ? "Só nesta tarefa" : "Tipo de aviso", "tipoaviso") +
    (Av.so ? "" : campo("Nome", `<input type="text" id="av-nome" maxlength="${LIMITES.nome}" value="${esc(p.nome || "")}" placeholder="Ex.: Remédio">`)) +
    campo("Desenho no PC", `<div class="trilho" role="group" aria-label="Desenho no PC">${[["sino", "Sino"], ["sirene", "Sirene"]].map(([s, n]) =>
      `<button type="button" class="pilula" data-acao="av-simbolo" data-s="${s}" aria-pressed="${p.simbolo === s}">${n}</button>`).join("")}</div>`, "simboloaviso") +
    `<p class="av-total"><b>${esc(resumoDoPlano(p))}</b>${p.repetir.vezes ? `<br>Sem resposta: ${totalDeAvisos(p)} avisos em ${tempoCurto(duracaoTotal(p))}` : ""}</p>` +
    graficoDoPlano(p) +
    (Av.pergunta ? `<div class="aviso" role="alert"><span>${esc(Av.pergunta.texto)}</span><span class="av-botoes"><button type="button" class="bt" data-acao="av-nao">Manter</button><button type="button" class="bt forte" data-acao="av-sim">${esc(Av.pergunta.sim)}</button></span></div>` : "") +
    `<div class="rotulo-linha av-titulo"><span class="rotulo">Ajuste rápido</span>${ajuda("jeitos")}</div>
    <div class="av-faixas">${faixa("rapido", "intervalo", "Intervalo", 1, Math.max(30, intervalo), intervalo, " min")}
      ${faixa("rapido", "suaves", "Respeitam o silencioso", fortes ? 0 : 1, Math.max(leves, Math.min(10, LIMITES.avisos - fortes)), leves, "")}
      ${faixa("rapido", "bipes", "Bipes ao furar o silencioso, até", leves ? 0 : 1, Math.max(fortes, Math.min(10, LIMITES.avisos - leves)), fortes, "")}</div>
    <div class="rotulo-linha"><button type="button" class="bt" data-acao="av-detalhes" aria-expanded="${Av.aberto}">${Av.aberto ? "Fechar o aviso por aviso" : "Ajustar aviso por aviso"}</button>${ajuda("avisoporaviso")}</div>
    ${Av.aberto ? `<div class="av-linhas"><div class="av-linha av-cab" aria-hidden="true"><span></span><span>Espera (min)</span><span>Jeito</span><span>Bipes</span><span></span></div>${p.passos.map(passo).join("")}
      <div class="av-botoes"><button type="button" class="bt" data-acao="av-mais"${p.passos.length >= LIMITES.avisos ? " disabled" : ""}>${ICO.mais}Adicionar aviso</button></div></div>` : ""}
    <div class="rotulo-linha av-titulo"><span class="rotulo">Se ninguém responder</span>${ajuda("repetiraviso")}</div>
    <div class="av-faixas">${faixa("repetir", "rep-vezes", "Repetir", 0, LIMITES.vezes, p.repetir.vezes, "×")}
      ${faixa("repetir", "rep-espera", "Depois de esperar", 1, Math.max(60, p.repetir.espera), p.repetir.espera, " min")}</div>` +
    (erro ? `<div class="aviso" role="alert"><span>${esc(erro)}</span></div>` : "") +
    (Nativo.P ? `<div class="av-botoes"><button type="button" class="bt" data-acao="av-testar">Testar</button><button type="button" class="bt" data-acao="av-parar">Parar o teste</button>${ajuda("testaraviso")}</div>` : "") +
    `<div class="rodape entre"><span>${lado}</span><button type="button" class="bt forte" data-acao="av-salvar">Salvar</button></div>`;
}
const editor = () => (folhaAtual && folhaAtual.Av) || null;
function guardarNomeDoTipo(Av = editor()) {
  const el = document.querySelector("#folha #av-nome");
  if (Av && !Av.so && el) Av.plano.nome = el.value;
}
function redesenharEditor(foco) { guardarNomeDoTipo(); redesenharFolha(foco || "#nenhum"); }

/* Os ouvintes da pagina (no fim deste arquivo) chamam em "input" e "change", so para os campos dos avisos. */
function mudouNoAviso(el, evento) {
  const d = el.dataset || {};
  if (el.id === "vt-hora") return acertarCampoTipo();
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
    if (v) v.textContent = el.value + ((v.dataset && v.dataset.unidade) || "");
    return;
  }
  if (evento !== "change") return;
  const foco = el.id ? "#" + el.id : "", n = el.value === "" ? NaN : Number(el.value);
  if (d.avRapido) {
    const x = ajusteRapido(Av.plano.passos, d.avRapido, n);
    Av.pergunta = x.apaga ? { texto: "Isso apaga ajustes que você fez aviso por aviso.", sim: "Mudar mesmo assim", fazer() { Av.plano.passos = x.passos; } } : null;
    if (!x.apaga) Av.plano.passos = x.passos;
    if (x.apaga) botoesMudaram();  // a pergunta aparece no meio da folha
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
/* So os campos dos avisos, dentro da folha: o campo do tipo (data-av-campo), os do editor (id av-...) e a hora do Virar tarefa. */
const avDoAviso = el => !!(el && el.dataset && (el.dataset.avCampo !== undefined || /^av-/.test(el.id || "") || el.id === "vt-hora") && el.closest && el.closest("#folha"));

const ACOES_AVISOS = {
  "aviso-resp"(d) {
    if (toqueRepetido() || !["feito", "adiado", "visto"].includes(d.r) || (d.r === "adiado" && !["10", "60", "amanha"].includes(d.o))) return;
    responderAviso(d.id, d.r, d.o);
  },
  "aviso-horario"(d) { if (toqueRepetido()) return; adiandoAviso = null; abrirQuando(d.id); },
  "aviso-adiar"(d) { if (toqueRepetido()) return; adiandoAviso = d.id; botoesMudaram(); desenhar(); },
  "av-tipos"() { if (!toqueRepetido()) abrirTiposDeAviso(); },
  "av-mudar-so"() { if (!toqueRepetido()) abrirSoNesta(); },
  "av-novo"() {
    if (toqueRepetido()) return;
    const id = "t" + novoId();
    abrirEditorDeTipo({ plano: Object.assign(copia(TIPOS_PADRAO.lembrete), { nome: "" }), aoSalvar: p => Banco.tipo(id, p) });
  },
  "av-editar"(d) {
    const tipos = todosOsTipos(PV.tipos);
    if (toqueRepetido() || d.id === "um" || !temProprio(tipos, d.id)) return;
    abrirEditorDeTipo({ id: d.id, plano: tipos[d.id], aoSalvar: p => Banco.tipo(d.id, p) });
  },
  "av-simbolo"(d) { const Av = editor(); if (Av && (d.s === "sino" || d.s === "sirene")) { Av.plano.simbolo = d.s; redesenharEditor(); } },
  "av-detalhes"() { const Av = editor(); if (Av) { Av.aberto = !Av.aberto; redesenharEditor(); } },
  "av-mais"() {
    const Av = editor(); if (!Av || Av.plano.passos.length >= LIMITES.avisos) return;
    const ultimo = Av.plano.passos[Av.plano.passos.length - 1];
    Av.plano.passos.push(Object.assign(copia(ultimo), { espera: ultimo.espera || 1 }));
    Av.erro = ""; redesenharEditor();
  },
  "av-tirar"(d) {
    const Av = editor(); if (!Av || Av.plano.passos.length <= 1 || toqueRepetido()) return;
    Av.plano.passos.splice(Number(d.k), 1);
    ajeitarEsperas(Av.plano.passos);
    Av.erro = ""; botoesMudaram(); redesenharEditor();
  },
  "av-sim"() {
    const Av = editor(); if (!Av || !Av.pergunta || toqueRepetido()) return;
    const q = Av.pergunta; Av.pergunta = null; q.fazer();
    if (editor() === Av) redesenharEditor();
  },
  "av-nao"() { const Av = editor(); if (Av) { Av.pergunta = null; redesenharEditor(); } },
  "av-padrao"() {
    const Av = editor(); if (!Av || !temProprio(TIPOS_PADRAO, Av.id)) return;
    Av.plano = copia(TIPOS_PADRAO[Av.id]); Av.pergunta = null; Av.erro = "";
    redesenharFolha("#nenhum");
    brinde("Voltou ao padrão. Toque em Salvar para valer.");
  },
  "av-apagar"() {
    const Av = editor(); if (!Av || toqueRepetido()) return;
    Av.pergunta = { texto: "Quem usa este tipo passa a usar o Lembrete.", sim: "Apagar", fazer() {
      Banco.tipo(Av.id, Object.assign(copia(PV.tipos.get(Av.id) || Av.plano), { apagado: true }));
      botoesMudaram();
      fecharFolha();
      brinde("Tipo apagado. Quem usava passa a usar o Lembrete.");
    } };
    botoesMudaram();
    redesenharEditor();
  },
  "av-salvar"() {
    const Av = editor(); if (!Av || toqueRepetido()) return;
    guardarNomeDoTipo(Av);
    const p = copia(Av.plano);
    if (typeof p.nome === "string") p.nome = p.nome.trim();
    delete p.mudado; delete p.apagado;
    Av.erro = validarPlano(p);
    if (Av.erro) return redesenharFolha("#nenhum");
    Av.aoSalvar(p);
    botoesMudaram();
    fecharFolha();
    if (!Av.so) brinde("Tipo de aviso salvo.");
  },
  "av-testar"() {
    const Av = editor(); if (!Av || !Nativo.P) return;
    const erro = erroDoPlano(Av.plano);
    if (erro) { Av.erro = erro; return redesenharEditor(); }
    Av.testando = true;
    Promise.resolve(Nativo.P.testar({ plano: copia(Av.plano) })).catch(() => brinde("Não consegui tocar o teste agora."));
  },
  "av-parar"() { const Av = editor(); if (Av && Nativo.P) { Av.testando = false; Promise.resolve(Nativo.P.pararTeste()).catch(() => {}); } },
};

registrarAcoes(ACOES_AVISOS);
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("input", ev => { if (avDoAviso(ev.target)) mudouNoAviso(ev.target, "input"); });
  document.addEventListener("change", ev => { if (avDoAviso(ev.target)) mudouNoAviso(ev.target, "change"); });
}
