"use strict";
/* telas-importar.js: a folha "Importar" (arquivo, colunas, previa). As regras sao do importar.js e as gravacoes do
   financeiro-acoes.js. O que veio do arquivo mora so em folha.IMP, some quando a folha fecha, e passa por esc().
   Nada vai para o Banco antes do botao Importar. */

registrarAjuda({
  importar: ["Importar", "Traz pagamentos de uma planilha .csv ou .xlsx (até 1.000 linhas). Escolha o arquivo, confira de que coluna vem cada coisa e veja a prévia: nada é gravado antes de Importar. O que parece repetido fica de fora, a não ser que você marque. Grupos e categorias que ainda não existem são criados. Os importados não se repetem sozinhos."],
});

const IMP_COLUNAS = [["para", "Para*"], ["valor", "Valor"], ["vencimento", "Vencimento*"], ["grupo", "Grupo"], ["categoria", "Categoria"], ["obs", "Observação"]];
const IMP_PREVIA = 20;

const impAberta = () => (folhaAtual && folhaAtual.IMP ? folhaAtual.IMP : null);
/* o preparo com o que ha agora; null enquanto falta o arquivo ou uma coluna obrigatoria */
function impPreparo(I) {
  const fin = financeiro(I.finId);
  if (!I.linhas || !fin || I.mapa.para < 0 || I.mapa.vencimento < 0) return null;
  const prep = importarPreparar(I.linhas, I.mapa, { financeiro: fin.id, fin, existentes: [...PV.pagamentos.values()], temCabecalho: I.temCab });
  const vao = prep.linhas.filter(l => l.dados && (I.repetidos || !l.repetido));
  /* so se cria o que alguma linha que vai entrar usa */
  const usados = (nomes, campoDe) => nomes.filter(n => vao.some(l => impMesmoNome(l.dados[campoDe], n)));
  return { linhas: prep.linhas, vao, categorias: usados(prep.novasCategorias, "categoriaNome"), grupos: usados(prep.novosGrupos, "grupoNome") };
}
/* "A", "B"... quando nao ha cabecalho (ou ele esta vazio ali) */
function impNomeDaColuna(I, k) {
  const nome = I.temCab ? impUmaLinha((I.linhas[0] || [])[k]) : "";
  return nome ? nome.slice(0, 40) : "Coluna " + (k >= 26 ? String.fromCharCode(64 + Math.floor(k / 26)) : "") + String.fromCharCode(65 + (k % 26));
}
function impLinhaDaPrevia(I, l) {
  const bruto = campoDe => (I.mapa[campoDe] >= 0 ? impUmaLinha(I.linhas[l.n - 1][I.mapa[campoDe]]).slice(0, 120) : "");
  const d = l.dados;
  const textos = d ? [d.para, d.valor == null ? "sem valor" : reais(d.valor), `${d.data.slice(8)}/${d.data.slice(5, 7)}/${d.data.slice(0, 4)}`, d.grupoNome, d.categoriaNome]
    : [bruto("para"), bruto("valor"), bruto("vencimento")];
  const marca = l.erro ? `<span class="etq vermelho">${esc(l.erro)}</span>` : l.repetido ? '<span class="etq">parece repetido</span>' : "";
  return `<div class="cartao imp-linha"><span class="sub">Linha ${l.n}</span>${textos.filter(Boolean).map((t, k) =>
    `<span class="${k ? "imp-dado" : "fin-para"}">${esc(t)}</span>`).join("")}${marca}</div>`;
}
function impDesenharPrevia(I, prep) {
  const erros = prep.linhas.filter(l => l.erro).length, iguais = prep.linhas.filter(l => l.repetido).length;
  const novos = (rotulo, nomes) => (nomes.length ? `<p class="sub">${rotulo}: ${esc(nomes.join(", "))}</p>` : "");
  return `<p role="status">${prep.vao.length} para importar · ${erros} com erro · ${iguais} ${iguais === 1 ? "parece repetido" : "parecem repetidos"}</p>` +
    novos("Categorias novas", prep.categorias) + novos("Grupos novos", prep.grupos) +
    `<label class="fin-marcar"><input type="checkbox" id="imp-rep"${I.repetidos ? " checked" : ""}> Importar também os que parecem repetidos</label>` +
    `<div class="fichas">${prep.linhas.slice(0, IMP_PREVIA).map(l => impLinhaDaPrevia(I, l)).join("")}</div>` +
    (prep.linhas.length > IMP_PREVIA ? `<p class="sub">Mostrando ${IMP_PREVIA} de ${prep.linhas.length} linhas.</p>` : "");
}
function impDesenhar(I) {
  const opcoes = (itens, sel) => itens.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(sel) ? " selected" : ""}>${esc(t)}</option>`).join("");
  const corpo = [
    campo("Financeiro", `<select id="imp-fin">${opcoes(financeiros().map(f => [f.id, f.nome]), I.finId)}</select>`),
    campo("Arquivo (.csv ou .xlsx)", '<input type="file" id="imp-arquivo" accept=".csv,.xlsx">'),
    I.nome ? `<p class="sub imp-nome">${I.lendo ? "Lendo o arquivo" : "Arquivo"}: ${esc(I.nome)}</p>` : "",
    I.erro ? `<p class="aviso" id="imp-erro" role="alert">${esc(I.erro)}</p>` : "",
  ];
  let prep = null;
  if (I.linhas) {
    const largura = I.linhas.reduce((n, l) => Math.max(n, l.length), 0);
    const colunas = [[-1, "Nenhuma"], ...Array.from({ length: Math.min(largura, IMP_MAX_COLUNAS) }, (_, k) => [k, impNomeDaColuna(I, k)])];
    prep = impPreparo(I);
    corpo.push(...IMP_COLUNAS.map(([c, rotulo]) => campo(rotulo, `<select id="imp-col-${c}">${opcoes(colunas, I.mapa[c])}</select>`)),
      `<label class="fin-marcar"><input type="checkbox" id="imp-cab"${I.temCab ? " checked" : ""}> A primeira linha é o cabeçalho</label>`,
      prep ? impDesenharPrevia(I, prep) : '<p class="sub">Escolha as colunas Para e Vencimento.</p>');
  }
  const n = prep ? prep.vao.length : 0;
  const botao = I.linhas ? `<button type="button" class="bt forte" data-acao="fin-imp-importar"${n ? "" : " disabled"}>Importar ${n}</button>` : "";
  return cabecalhoFolha("Importar", "importar") + `<div class="ficha-corpo">${corpo.join("")}</div>` +
    rodape(`<button type="button" class="bt leve" data-acao="fechar-folha">Cancelar</button>${botao}`);
}
function abrirImportar(finId) {
  const I = { finId, nome: "", linhas: null, mapa: null, temCab: true, repetidos: false, erro: "", lendo: false, pedido: 0 };
  botoesMudaram();
  abrirFolha({ IMP: I, cheia: true, classe: "importar", desenhar: () => impDesenhar(I),
    aoFechar() { I.pedido++; I.linhas = null; I.nome = ""; } });
}
function impRefazer(I, foco = "#nenhum") {
  botoesMudaram();  // o que esta embaixo muda de lugar
  if (impAberta() === I) redesenharFolha(foco);
}
/* so vale a ultima escolha; a folha fechada no meio da leitura nao recebe nada */
async function impLerArquivo(I, arquivo) {
  const pedido = ++I.pedido;
  Object.assign(I, { nome: String(arquivo.name), linhas: null, erro: "", lendo: true, temCab: true, repetidos: false });
  impRefazer(I);
  let lido;
  try {
    /* o grande demais nem e lido */
    lido = arquivo.size > IMP_MAX_BYTES ? { erro: IMP_ERRO_GRANDE } : await lerPlanilha(arquivo.name, new Uint8Array(await arquivo.arrayBuffer()));
  } catch (e) { lido = { erro: "Não consegui abrir esse arquivo." }; }
  if (pedido !== I.pedido) return;
  I.lendo = false;
  I.erro = lido.erro || "";
  I.linhas = lido.linhas || null;
  if (I.linhas) I.mapa = adivinharColunas(I.linhas[0] || []);
  else I.nome = "";
  impRefazer(I);
}
/* cria os grupos e categorias novos e depois um pagamento avulso por linha */
function impImportar() {
  const I = impAberta();
  if (!I || toqueRepetido()) return;
  const prep = impPreparo(I);
  if (!prep || !prep.vao.length) return impRefazer(I);
  let n = 0;
  Banco.emLote(() => {  // ate 1.000 linhas: uma escrita no aparelho, e nao uma por linha
    prep.grupos.forEach(nome => criarRotulo(I.finId, "grupos", nome));
    prep.categorias.forEach(nome => criarRotulo(I.finId, "categorias", nome));
    const fin = financeiro(I.finId);
    const idDe = (tipo, nome) => (nome && fin[tipo].find(x => impMesmoNome(x.nome, nome)) || {}).id || null;
    for (const { dados: d } of prep.vao) {
      const r = novoPagamento({ financeiro: d.financeiro, para: d.para, valor: d.valor, data: d.data, obs: d.obs, rep: null,
        grupo: idDe("grupos", d.grupoNome), categoria: idDe("categorias", d.categoriaNome) });
      if (!r.erro) n++;
    }
  });
  botoesMudaram();
  fecharFolha();
  brinde(plural(n, "pagamento importado.", "pagamentos importados."));
}

registrarAcoes({
  "fin-importar"() {
    if (toqueRepetido()) return;
    const sel = finEscolhido();
    abrirImportar(sel === "todos" ? financeiros()[0].id : sel);
  },
  "fin-imp-importar": () => impImportar(),
});

if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("change", ev => {
  const el = ev.target, I = impAberta();
  if (!I || !el || !/^imp-/.test(el.id || "")) return;
  if (el.id === "imp-arquivo") { if (el.files && el.files[0]) impLerArquivo(I, el.files[0]); return; }
  const sel = "#" + el.id;
  if (el.id === "imp-fin") I.finId = valor(sel);
  else if (el.id === "imp-cab") I.temCab = marcado(sel);
  else if (el.id === "imp-rep") I.repetidos = marcado(sel);
  else if (I.mapa) I.mapa[el.id.slice("imp-col-".length)] = Number(valor(sel));
  impRefazer(I, sel);
});
