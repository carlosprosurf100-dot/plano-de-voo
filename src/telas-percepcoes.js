"use strict";
/* telas-percepcoes.js: as Percepcoes do mes na tela. As regras (a chave de cada mes, os avisos, o prazo, os aniversarios)
   moram em percepcoes.js; aqui ficam a parte Percepcoes da aba Memoria, a folha de anotar e os toques. Todo texto do
   usuario passa por esc(), e o Virar tarefa le a linha da configuracao, nunca do HTML.

   - A parte mostra a grade dos 12 meses (T.pcMes vazio) ou o mes aberto (T.pcMes = 1..12): os anos anotados, do mais
     novo ao mais velho, com Pessoal e Empresa linha por linha (cada linha com Virar tarefa), os aniversarios do mes, a
     linha da Nova tarefa de preparacao e o Anotar (o ano de agora, ou outro ate PC_ANOS_ATRAS para tras).
   - A folha do mes ({ P: { ano, mes, pessoal, empresa } }) guarda o que foi digitado quando outra folha abre por cima, e
     Salvar grava a chave inteira do mes (as duas partes vazias: null). O microfone e o da captura (botaoDeDitar), com uma
     ideia por linha (data-linhas).
   - Virar tarefa: Proximas acoes, o texto da linha (ate 280), prazo na vespera da proxima vez que o mes comeca, a rota
     trabalho na Empresa (se existir); abre a ficha para ajustar. */

const PC_ANOS_ATRAS = 5;
const PC_TITULO_MAX = 280;

registrarAjuda({
  percepcoes: ["Percepções", "No fim de cada mês, anote o que aconteceu e o que você aprendeu, no Pessoal e na Empresa. Uns 15 dias antes do mesmo mês no ano seguinte, o Hoje avisa para você se preparar e mostra essas anotações. Cada mês de cada ano fica num lugar só: mudou aqui, muda em todo lugar."],
  pcaniversarios: ["Aniversários do mês", "As ações abertas das categorias de aniversários com data neste mês. Toque para abrir a ficha."],
  pctarefa: ["Tarefa de preparação", "Virar tarefa (em cada linha) e Criar levam a tarefa para Próximas ações, com prazo na véspera do mês. A ficha abre em seguida para você ajustar."],
});

const pcMesAberto = () => { const mes = Number(T.pcMes); return pcMesValido(mes) ? mes : 0; };
const pcAnoDeAgora = () => new Date(agora()).getFullYear();
/* O ano que o Anotar oferece: o mes que ainda nao chegou neste ano so pode ser anotado do ano passado para tras. */
const pcAnoPadrao = mes => { const d = new Date(agora()); return mes <= d.getMonth() + 1 ? d.getFullYear() : d.getFullYear() - 1; };
/* O que foi digitado e nao salvo, por mes e ano ({ pessoal, empresa }): fechar a folha sem salvar nao perde o texto. So
   nesta abertura do app, como os outros rascunhos; Salvar limpa. */
const pcRascunhos = new Map();

/* ---------- a parte na Memoria ---------- */
function telaPercepcoes() {
  const mes = pcMesAberto();
  return mes ? pcTelaDoMes(mes) : pcGrade();
}
function pcGrade() {
  const ms = agora(), atual = new Date(ms).getMonth() + 1, proximo = pcMesSeguinte(ms).mes;
  const botoes = PC_MESES.map((nome, k) => {
    const mes = k + 1, n = pcAnosDoMes(mes).length, marca = mes === atual ? " · este mês" : mes === proximo ? " · o próximo" : "";
    return `<button type="button" class="pc-mes" data-acao="pc-mes" data-v="${mes}"${mes === atual ? ' aria-current="true"' : ""}>` +
      `<b>${nome}</b><small>${n ? plural(n, "ano", "anos") : "nada ainda"}${marca}</small></button>`;
  }).join("");
  return secao("Percepções", "percepcoes", `<p class="sub">O que cada mês costuma trazer, ano a ano. Toque num mês.</p><div class="pc-meses">${botoes}</div>`);
}
function pcParte(a, mes, parte, rotulo) {
  const linhas = pcLinhas(a[parte]);
  if (!linhas.length) return "";
  return `<div class="pc-parte"><h3>${rotulo}</h3>${linhas.map((l, n) => `<div class="pc-linha"><span>${esc(l)}</span>` +
    `<button type="button" class="bt leve" data-acao="pc-tarefa" data-ano="${a.ano}" data-mes="${mes}" data-parte="${parte}" data-n="${n}">${ICO.mais}Virar tarefa</button></div>`).join("")}</div>`;
}
function pcTelaDoMes(mes) {
  const nome = PC_MESES[mes - 1], anos = pcAnosDoMes(mes), aniv = pcAniversarios(mes), agoraAno = pcAnoDeAgora(), padrao = pcAnoPadrao(mes);
  const topo = `<div class="pc-topo"><button type="button" class="bt leve" data-acao="pc-meses">${ICO.voltar}Meses</button><h2>${nome}</h2>${ajuda("percepcoes")}</div>`;
  const blocos = anos.map(a => secao(String(a.ano), "", pcParte(a, mes, "pessoal", "Pessoal") + pcParte(a, mes, "empresa", "Empresa"),
    `<button type="button" class="bt leve" data-acao="pc-editar" data-ano="${a.ano}" data-mes="${mes}">${ICO.lapis}Editar</button>`)).join("");
  const nada = anos.length ? "" : vazio(`Nada anotado em ${nome.toLowerCase()}`, "Anote o que aconteceu e o que você aprendeu neste mês: no ano que vem, o Hoje mostra isso antes de ele chegar.");
  const anivs = aniv.length ? secao(`Aniversários em ${nome.toLowerCase()}`, "pcaniversarios", fichas(aniv)) : "";
  const preparar = secao("Preparar", "pctarefa", linhaRapida("pc-nova-tarefa", "Nova tarefa de preparação…", "Criar"));
  const opcoes = Array.from({ length: padrao - (agoraAno - PC_ANOS_ATRAS) + 1 }, (_, k) => padrao - k).map(a => `<option value="${a}">${a}</option>`).join("");
  const anotarAgora = anos.some(a => a.ano === padrao) ? "" : `<button type="button" class="bt forte" data-acao="pc-editar" data-ano="${padrao}" data-mes="${mes}">${ICO.mais}Anotar ${padrao}</button>`;
  const anotar = `<div class="pc-anotar">${anotarAgora}<select id="pc-ano" aria-label="Ano">${opcoes}</select>` +
    `<button type="button" class="bt" data-acao="pc-anotar-outro" data-mes="${mes}">Anotar outro ano</button></div>`;
  return topo + nada + blocos + anivs + preparar + anotar;
}

/* ---------- a folha do mes ---------- */
function pcAbrirFolha(ano, mes) {
  if (!pcAnoValido(ano) || !pcMesValido(mes)) return;
  const v = pcRascunhos.get(pcChave(ano, mes)) || pcLer(ano, mes) || { pessoal: "", empresa: "" };
  const P = { ano, mes, pessoal: v.pessoal, empresa: v.empresa, salvo: false };
  botoesMudaram();
  abrirFolha({ P, guardar() { pcLerFolha(P); if (!P.salvo) pcGuardarRascunho(P); }, aoFechar() { if (capVoz && /^pc-/.test(capVoz.alvo)) capPararVoz(); }, desenhar: () => pcDesenharFolha(P) });
}
/* O rascunho fica so quando difere do que esta salvo (o que chegou de outro aparelho depois vale ao reabrir). */
function pcGuardarRascunho(P) {
  const salvo = pcLer(P.ano, P.mes) || { pessoal: "", empresa: "" }, igual = (a, b) => String(a || "").trim() === String(b || "").trim();
  if (igual(P.pessoal, salvo.pessoal) && igual(P.empresa, salvo.empresa)) pcRascunhos.delete(pcChave(P.ano, P.mes));
  else pcRascunhos.set(pcChave(P.ano, P.mes), { pessoal: String(P.pessoal || ""), empresa: String(P.empresa || "") });
}
function pcLerFolha(P) {
  if (temCampo("#pc-pessoal")) P.pessoal = valor("#pc-pessoal");
  if (temCampo("#pc-empresa")) P.empresa = valor("#pc-empresa");
  return P;
}
function pcDesenharFolha(P) {
  const area = (id, rotulo, dica, texto, foco) => campo(rotulo, `<textarea id="${id}" rows="6" maxlength="${PC_MAX}" placeholder="${dica}" data-linhas="1"${foco ? " data-foco" : ""}>${esc(texto)}</textarea>` +
    `<div class="midia">${botaoDeDitar(id)}</div>`);
  return cabecalhoFolha(`${PC_MESES[P.mes - 1]} de ${P.ano}`, "percepcoes") + `<form class="col" data-form="pc-salvar" autocomplete="off">` +
    area("pc-pessoal", "Pessoal", "Aniversários, presentes, festas, gastos da família…", P.pessoal, true) +
    area("pc-empresa", "Empresa", "Vendas, caixa, produtos que venderam, datas comerciais…", P.empresa, false) +
    `<p class="sub">Uma ideia por linha: cada linha pode virar tarefa depois.</p>` +
    rodape(`<button class="bt forte" type="submit">Salvar</button>`) + `</form>`;
}
function pcSalvar() {
  const f = folhaAtual, P = f && f.P;
  if (!P || toqueRepetido()) return "folha";
  pcLerFolha(P);
  const v = pcValor(P.pessoal, P.empresa, agora()), antes = pcLer(P.ano, P.mes);
  if (!v && !antes) { brinde("Escreva algo no Pessoal ou na Empresa."); return "folha"; }
  Banco.cfg({ [pcChave(P.ano, P.mes)]: v });
  P.salvo = true;
  pcRascunhos.delete(pcChave(P.ano, P.mes));
  botoesMudaram();
  fecharFolha();
  brinde(`Percepções de ${pcRotulo(P.ano, P.mes)} ${v ? "guardadas" : "apagadas"}.`);
  return "folha";
}

/* ---------- tarefa de preparacao ---------- */
/* Cria em Proximas acoes e abre a ficha. parte: "empresa" leva a rota trabalho, se ela existir. */
function pcCriarTarefa(titulo, mes, parte) {
  const t = String(titulo || "").trim().slice(0, PC_TITULO_MAX);
  if (!t || !pcMesValido(mes)) return null;
  const prazo = pcPrazo(mes, agora()), campos = { titulo: t, lista: "proximas", prazo };
  if (parte === "empresa" && rotaPorId("trabalho")) campos.rota = "trabalho";
  const it = novoItem(campos);
  Banco.item(it);
  botoesMudaram();
  abrirEdicao(it.id);
  brinde(`Virou tarefa em Próximas ações, prazo ${dataCurta(prazo)}.`);
  return it;
}

registrarForms({
  "pc-salvar": pcSalvar,
  "pc-nova-tarefa"(form) {
    const el = form && form.querySelector ? form.querySelector('[name="t"]') : null, t = el ? String(el.value || "").trim() : "";
    if (!t) { brinde("Escreva a tarefa de preparação."); return "folha"; }
    if (toqueRepetido()) return "folha";
    el.value = "";
    pcCriarTarefa(t, pcMesAberto(), "");
    return "folha";
  },
});
registrarAcoes({
  "pc-mes"(d) { const mes = Number(d && d.v); T.pcMes = pcMesValido(mes) ? mes : ""; desenhar(); },
  "pc-meses"() { T.pcMes = ""; desenhar(); },
  "pc-editar"(d) { pcAbrirFolha(Number(d && d.ano), Number(d && d.mes)); },
  "pc-anotar-outro"(d) {
    const mes = Number(d && d.mes), el = document.getElementById("pc-ano"), ano = Number(el && el.value);
    if (!pcMesValido(mes)) return;
    const ate = pcAnoPadrao(mes), de = pcAnoDeAgora() - PC_ANOS_ATRAS;
    if (!(ano <= ate && ano >= de)) return brinde("Escolha um ano entre " + de + " e " + ate + ".");
    pcAbrirFolha(ano, mes);
  },
  /* a linha vem da configuracao: o que a tela mostrou pode ter mudado em outro aparelho, e o HTML nunca e lido */
  "pc-tarefa"(d) {
    if (toqueRepetido()) return;
    const ano = Number(d && d.ano), mes = Number(d && d.mes), parte = d && d.parte, n = Number(d && d.n);
    if (parte !== "pessoal" && parte !== "empresa") return;
    const v = pcLer(ano, mes), linha = v && Number.isInteger(n) ? pcLinhas(v[parte])[n] : "";
    if (!linha) return brinde("Essa linha mudou. Abra o mês de novo.");
    pcCriarTarefa(linha, mes, parte);
  },
});

/* ---------- as faixas do Hoje ---------- */
registrarAjuda({
  pcpreparar: ["Prepare-se", "O mês que vem está chegando: veja o que você anotou dele nos anos anteriores e os aniversários marcados. Ver abre o mês; Já vi tira o aviso até o mês seguinte. Nada vira tarefa sozinho."],
  pcbalanco: ["Como foi o mês", "No último dia do mês (e até o dia 5 do seguinte), anote o que aconteceu e o que você aprendeu. Pular tira o aviso deste mês."],
});
const pcChaveValida = c => /^\d{4}-\d{2}$/.test(String(c || "")) && pcMesValido(Number(String(c).slice(5)));
/* O Prepare-se e o Como foi, no formato da faixa da revisao semanal; nada quando nao e a hora. */
function hjPercepcoes(ms) {
  const out = [], prep = pcAvisoPreparar(ms), bal = pcAvisoBalanco(ms);
  if (prep) {
    const nome = PC_MESES[prep.mes - 1].toLowerCase(), anos = pcAnosDoMes(prep.mes).filter(a => a.ano < prep.ano).length, aniv = pcAniversarios(prep.mes).length;
    const oQue = [anos ? "anotações de " + plural(anos, "ano", "anos") : "", aniv ? plural(aniv, "aniversário", "aniversários") : ""].filter(Boolean).join(" e ");
    out.push(`<div class="aviso pc-aviso"><span>Prepare-se para ${nome}: ${oQue}.</span><span class="av-botoes">${ajuda("pcpreparar")}` +
      `<button type="button" class="bt leve" data-acao="pc-visto" data-chave="${pcMesAno(prep.ano, prep.mes)}">Já vi</button>` +
      `<button type="button" class="bt" data-acao="pc-abrir" data-mes="${prep.mes}">Ver</button></span></div>`);
  }
  if (bal) {
    out.push(`<div class="aviso pc-aviso"><span>Como foi ${PC_MESES[bal.mes - 1].toLowerCase()}? Anote o que aconteceu e o que você aprendeu.</span><span class="av-botoes">${ajuda("pcbalanco")}` +
      `<button type="button" class="bt leve" data-acao="pc-pular" data-chave="${pcMesAno(bal.ano, bal.mes)}">Pular</button>` +
      `<button type="button" class="bt" data-acao="pc-balanco" data-ano="${bal.ano}" data-mes="${bal.mes}">Anotar</button></span></div>`);
  }
  return out.join("");
}
registrarAcoes({
  "pc-abrir"(d) { const mes = Number(d && d.mes); if (!pcMesValido(mes)) return; T.pcMes = mes; navegar("memoria", "percepcoes"); },
  "pc-visto"(d) { if (toqueRepetido() || !pcChaveValida(d && d.chave)) return; Banco.cfg({ "percepcao.visto": d.chave }); botoesMudaram(); desenhar(); },
  "pc-pular"(d) { if (toqueRepetido() || !pcChaveValida(d && d.chave)) return; Banco.cfg({ "percepcao.pulado": d.chave }); botoesMudaram(); desenhar(); },
  "pc-balanco"(d) { pcAbrirFolha(Number(d && d.ano), Number(d && d.mes)); },
});
