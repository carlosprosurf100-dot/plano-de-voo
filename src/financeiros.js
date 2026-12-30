"use strict";
/* Os financeiros (Pessoal, Empresa...), cada um com os seus grupos e categorias, no cfg["fin.<id>"] =
   { nome, ordem, grupos: [{id, nome}], categorias: [{id, nome}], lixoEm? }; a hora dos pagamentos e a chave da IA.
   Sem chave fin.* nenhuma vale o Pessoal de fabrica, gravado na primeira vez que for preciso. Chave com null e a marca
   de apagado que o juntar_cfg do banco guarda: conta como existente, como nas rotas. So contas e cfg, sem tela. */

const FIN_DE_FABRICA = { nome: "Pessoal", ordem: 1, grupos: [], categorias: [] };
const FIN_ROTULOS = {
  grupos: { prefixo: "g", vazio: "Dê um nome ao grupo.", repetido: "Já existe um grupo com esse nome.", sem: "Sem grupo" },
  categorias: { prefixo: "c", vazio: "Dê um nome à categoria.", repetido: "Já existe uma categoria com esse nome.", sem: "Sem categoria" },
};

const semChaveDeFinanceiro = () => !Object.keys(PV.cfg || {}).some(k => k.startsWith("fin."));
/* Todos os que existem (vivos e no Lixo), em ordem, em copia. */
function todosOsFinanceiros() {
  const pares = semChaveDeFinanceiro() ? [["fin.pessoal", FIN_DE_FABRICA]] : Object.entries(PV.cfg);
  const saida = [];
  for (const [chave, v] of pares) {
    if (!chave.startsWith("fin.") || !v || typeof v !== "object" || Array.isArray(v)) continue;
    saida.push(Object.assign({ id: chave.slice(4), nome: typeof v.nome === "string" ? v.nome : chave.slice(4), ordem: Number.isFinite(v.ordem) ? v.ordem : 99,
      grupos: Array.isArray(v.grupos) ? copia(v.grupos) : [], categorias: Array.isArray(v.categorias) ? copia(v.categorias) : [] },
      v.lixoEm ? { lixoEm: v.lixoEm } : {}));
  }
  return saida.sort((a, b) => (a.ordem - b.ordem) || a.nome.localeCompare(b.nome, "pt-BR"));
}
const financeiros = () => todosOsFinanceiros().filter(f => !f.lixoEm);
const financeiro = id => financeiros().find(f => f.id === id) || null;
const financeirosNoLixo = () => todosOsFinanceiros().filter(f => f.lixoEm);

/* O financeiro como o cfg guarda (o objeto todo numa chave so). */
const finGravavel = f => Object.assign({ nome: f.nome, ordem: f.ordem, grupos: f.grupos, categorias: f.categorias }, f.lixoEm ? { lixoEm: f.lixoEm } : {});
const gravarFinanceiro = f => Banco.cfg({ ["fin." + f.id]: finGravavel(f) });

function garantirFinanceiro(id) {
  if (id === "pessoal" && semChaveDeFinanceiro()) Banco.cfg({ "fin.pessoal": copia(FIN_DE_FABRICA) });
}

/* 1 a 40 letras, sem repetir (sem contar acento nem caixa) entre os outros da lista */
function erroDoNome(nome, lista, semId, vazio, repetido) {
  if (!nome) return vazio;
  if (nome.length > 40) return "Use até 40 letras no nome.";
  return lista.some(x => x.id !== semId && semAcento(x.nome) === semAcento(nome)) ? repetido : "";
}
const erroDoNomeDoFinanceiro = (nome, semId) =>
  erroDoNome(nome, todosOsFinanceiros(), semId, "Dê um nome ao financeiro.", "Já existe um financeiro com esse nome.");

function criarFinanceiro(nome) {
  const limpo = String(nome || "").trim(), erro = erroDoNomeDoFinanceiro(limpo);
  if (erro) return { erro };
  const id = "f" + novoId(), ordem = Math.max(0, ...todosOsFinanceiros().map(f => f.ordem)) + 1;
  /* o primeiro novo leva junto o Pessoal de fabrica, senao ele sumiria */
  Banco.cfg(Object.assign(semChaveDeFinanceiro() ? { "fin.pessoal": copia(FIN_DE_FABRICA) } : {},
    { ["fin." + id]: { nome: limpo, ordem, grupos: [], categorias: [] } }));
  return { id };
}
function renomearFinanceiro(id, nome) {
  const f = financeiro(id), limpo = String(nome || "").trim();
  if (!f) return "Esse financeiro não existe.";
  const erro = erroDoNomeDoFinanceiro(limpo, id);
  if (!erro) gravarFinanceiro(Object.assign(f, { nome: limpo }));
  return erro;
}

/* ---------- grupos e categorias (tipo = "grupos" | "categorias") ---------- */
function criarRotulo(finId, tipo, nome) {
  const f = financeiro(finId), limpo = String(nome || "").trim(), t = FIN_ROTULOS[tipo];
  if (!f) return { erro: "Esse financeiro não existe." };
  const erro = erroDoNome(limpo, f[tipo], null, t.vazio, t.repetido);
  if (erro) return { erro };
  const id = t.prefixo + novoId();
  f[tipo].push({ id, nome: limpo });
  gravarFinanceiro(f);
  return { id };
}
function renomearRotulo(finId, tipo, id, nome) {
  const f = financeiro(finId), limpo = String(nome || "").trim(), t = FIN_ROTULOS[tipo];
  const r = f && f[tipo].find(x => x.id === id);
  if (!r) return "Esse nome não existe mais.";
  const erro = erroDoNome(limpo, f[tipo], id, t.vazio, t.repetido);
  if (!erro) { r.nome = limpo; gravarFinanceiro(f); }
  return erro;
}
/* Os pagamentos nao mudam: o id que sai passa a contar como "sem". */
function tirarRotulo(finId, tipo, id) {
  const f = financeiro(finId);
  if (!f || !f[tipo].some(x => x.id === id)) return;
  f[tipo] = f[tipo].filter(x => x.id !== id);
  gravarFinanceiro(f);
}
function nomeDoRotulo(fin, tipo, id) {
  const r = fin && fin[tipo].find(x => x.id === id);
  return r ? r.nome : FIN_ROTULOS[tipo].sem;
}

/* ---------- a hora dos pagamentos e a IA ---------- */
const horaValida = h => typeof h === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
const horaDosPagamentos = () => (horaValida(PV.cfg.financeiroHora) ? PV.cfg.financeiroHora : FIN_HORA_PADRAO);
function mudarHoraDosPagamentos(h) {
  if (!horaValida(h)) return "Escolha uma hora.";
  Banco.cfg({ financeiroHora: h });
  return "";
}
/* ligada = sem a chave; desligada, o MCP recusa todo pedido */
const iaDesligada = () => PV.cfg["ia.desligada"] === true;
function desligarIa(desligada) { Banco.cfg({ "ia.desligada": desligada ? true : null }); }
