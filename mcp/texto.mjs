// So texto: recebe o que ja foi lido e devolve linhas curtas em portugues. Nao conhece o app nem o banco.
import { resolverData } from "./datas.mjs";

export const MAX_LINHAS = 60, MAX_TEXTO = 2000, MAX_NOTA = 20000;
export const LISTAS = { entrada: "Caixa de entrada", proximas: "Próximas ações", aguardando: "Aguardando", umdia: "Um dia, talvez", referencia: "Anotações",
  passo: "passo de um plano", origem: "guardada num plano", feito: "Concluídos", lixo: "Lixo", colecao: "item de lista" };
const IA = { mandar: "Para mandar", com: "Com o agente", revisar: "Para revisar" };
export const TIPOS_DE_TAREFA = { plano: "plano de voo", avulsa: "avulsa", rotina: "rotina" };
const PLANO = { em_voo: "em voo", pousou: "pousou", rascunho: "rascunho" };
const CAMPOS = { titulo: "título", nota: "detalhes", hoje: "estrela de hoje", quando: "lembrete", sapo: "sapo do dia", contextos: "lugares", contexto: "lugar", feitoEm: "concluída",
  ia: "com IA", porque: "porquê", avisarAntes: "avisar antes" };
export const nomeDoCampo = (k) => CAMPOS[k] || k;
export const comCorte = (t, max) => (t.length > max ? `${t.slice(0, max)}\n(cortado: o texto inteiro tem ${t.length} letras)` : t);

export const umaLinha = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
// O titulo como o app o guarda (fxTitulo): so a quebra de linha vira espaco.
export const semQuebras = (t) => String(t ?? "").replace(/\s*[\r\n]+\s*/g, " ").trim();
export const cortar = (t, n) => (t.length > n ? t.slice(0, n).trimEnd() + "…" : t);
// A aspa de dentro vira ”: um titulo nunca fecha as aspas para fingir outro id ou outra linha.
export const entreAspas = (t, n = 200) => `"${cortar(umaLinha(t).replaceAll('"', "”"), n) || "(sem título)"}"`;
export const plural = (n, um, muitos) => `${n} ${n === 1 ? um : muitos}`;

const p2 = (n) => String(n).padStart(2, "0");
// "2026-12-26T15:00" -> "sábado, 26/12/2026 às 15:00"; aceita tambem os milissegundos do app.
export function porExtenso(v) {
  const d = typeof v === "number" ? new Date(v) : null;
  const iso = d ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}` : String(v).slice(0, 16);
  try { return resolverData(iso, 0).porExtenso; } catch { return String(v); }
}
export const diaDeHoje = (ms = Date.now()) => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };

// No maximo MAX_LINHAS linhas de item ("- ..."), fora os titulos; o que sobrou vira "… e mais N".
export function juntar(linhas) {
  const ehItem = (l) => /^\s*- /.test(l), itens = linhas.filter(ehItem).length;
  if (itens <= MAX_LINHAS) return linhas.join("\n");
  let n = 0;
  const corte = linhas.findIndex((l) => ehItem(l) && ++n === MAX_LINHAS) + 1;
  return [...linhas.slice(0, corte), `… e mais ${itens - MAX_LINHAS}`].join("\n");
}

const diasFalados = (l) => l.map((d) => plural(d, "dia", "dias")).join(", ");
const estadoIa = (ia) => (ia ? IA[ia.estado] + (ia.agente ? ` (${umaLinha(ia.agente)})` : "") : "");

/* Uma tarefa numa linha. `t` vem do app (COM_NOMES, ferramentas-ler.mjs): o item e os nomes que o id sozinho nao diz.
   O so item de uma lista (lista "colecao") diz a lista no lugar; a tarefa que veio de uma lista diz de qual. */
export function linhaDaTarefa(t, hoje = diaDeHoje()) {
  const i = t.i, naLista = t.naLista || null, soItem = i.lista === "colecao";
  const partes = [entreAspas(i.titulo), `id ${i.id}`, soItem ? `item da lista ${entreAspas(naLista ? naLista.nome : "Um dia", 80)}` : LISTAS[i.lista] || i.lista];
  if (naLista && !soItem && i.lista !== "umdia") partes.push(`da lista ${entreAspas(naLista.nome, 80)}`);
  if (naLista && naLista.dentro) partes.push(`dentro de ${entreAspas(naLista.dentro.titulo, 80)} (id ${naLista.dentro.id})`);
  const vencido = i.prazo && !i.feitoEm && String(i.prazo).slice(0, 10) < hoje ? " (vencido)" : "";
  if (i.feitoEm) partes.push(`${soItem ? "ticado" : "concluída"} ${porExtenso(Number(i.feitoEm))}`);
  if (i.quando) partes.push(`lembrete ${porExtenso(i.quando)}`);
  if (i.dia) partes.push(`dia ${porExtenso(i.dia)}`);
  if (i.prazo) partes.push(`prazo ${porExtenso(i.prazo)}${vencido}`);
  if (i.hoje) partes.push(i.hoje === hoje ? "estrela de hoje" : `estrela de ${porExtenso(i.hoje)}`);
  if (i.sapo) partes.push("sapo do dia");
  if (i.urgente) partes.push("urgente");
  if (i.importante) partes.push("importante");
  if (i.minutos) partes.push(`${i.minutos} min`);
  if (Array.isArray(i.avisarAntes) && i.avisarAntes.length) partes.push(`avisa antes: ${diasFalados(i.avisarAntes)}`);
  if (t.lugares) partes.push(t.lugares);
  if (i.quem) partes.push(`com ${umaLinha(i.quem)}`);
  if (t.repete) partes.push(`repete ${t.repete.replace("↻ ", "")}`);
  if (t.plano) partes.push(`plano ${entreAspas(t.plano.destino, 80)} (id ${t.plano.id})` + (t.escala ? `, escala ${entreAspas(t.escala.nome, 80)} (id ${t.escala.id})` : ""));
  if (t.mae) partes.push(`passo de ${entreAspas(t.mae.titulo, 80)} (id ${t.mae.id}${t.mae.prazo ? `, prazo ${porExtenso(t.mae.prazo)}` : ""})`);
  if (t.passos.total) partes.push(`${t.passos.feitos} de ${plural(t.passos.total, "passo feito", "passos feitos")}`);
  if (i.ia) partes.push(`IA: ${estadoIa(i.ia)}`);
  return "- " + partes.join(" · ") + (t.tipo === "rotina" ? " (rotina)" : "");
}

const escalaFalada = (e) => `${entreAspas(e.nome, 80)} (id ${e.id}${e.feita ? ", feita" : ""}${e.data ? `, até ${porExtenso(e.data)}` : ""})`;
export const linhaDoPlano = (p, situacao = PLANO[p.estado] || p.estado) => "- Plano " + [entreAspas(p.destino), `id ${p.id}`, situacao, p.data ? `estimativa ${porExtenso(p.data)}` : "",
  (p.escalas || []).length ? `escalas: ${p.escalas.map(escalaFalada).join("; ")}` : "sem escalas"].filter(Boolean).join(" · ");

// `p` vem do app com o dinheiro por escrito e os nomes (DO_PAGAMENTO, ferramentas-financeiro.mjs).
const REPETE = { mes: "todo mês", semana: "toda semana", ano: "todo ano" };
export const linhaDoPagamento = (p) => "- Pagamento " + [entreAspas(p.para), `id ${p.id}`, p.dinheiro, `vence ${porExtenso(p.vencimento)}`,
  p.pagoEm ? `pago ${porExtenso(p.pagoEm)}` : "", p.rep ? `repete ${REPETE[p.rep.tipo]}` : "", p.categoriaNome ? `categoria ${entreAspas(p.categoriaNome, 40)}` : "",
  p.grupoNome ? `grupo ${entreAspas(p.grupoNome, 40)}` : "", p.obs ? `obs ${entreAspas(p.obs, 120)}` : "", p.lixoEm ? "no lixo" : ""].filter(Boolean).join(" · ");

/* ---------- a Performance ---------- */
// `r`: o que desempenhoDe devolve (desempenho.js); `p`: o relogio de Sao Paulo da conta (spPartes); `aviso`: a linha que
// diz que os numeros podem estar incompletos (a leitura do arquivo parou no limite de paginas), logo abaixo da primeira.
// Entre parenteses, o periodo anterior ate o mesmo ponto. As quebras dizem a ordem dos tres numeros em cada linha
// ("hoje · semana · mês"): a IA que le o texto nao ve este comentario.
export const ORDEM_DAS_QUEBRAS = "hoje · semana · mês";
export function textoDaPerformance(r, p, aviso = "") {
  const conta = (c) => [c.hoje, c.semana, c.mes].map(({ n, antes }) => `${n} (${antes})`);
  const destaque = (c) => { const [, s, m] = conta(c); return `hoje ${c.hoje.n} (ontem até esta hora: ${c.hoje.antes}) · semana ${s} · mês ${m}`; };
  const geral = (c) => { const [h, s, m] = conta(c); return `hoje ${h} · semana ${s} · mês ${m}`; };
  const quebra = (titulo, recorte, linhas) => (linhas.length ? [`${titulo} (${recorte}; ${ORDEM_DAS_QUEBRAS}): ${linhas.map((l) => `${cortar(umaLinha(l.nome), 60)} ${conta(l).join(" · ")}`).join("; ")}`] : []);
  return [`Performance em ${p2(p.dia)}/${p2(p.mes)}/${p.ano} às ${p2(p.hora)}:${p2(p.minuto)} (fuso de São Paulo; semana começa na segunda)`,
    ...(aviso ? [aviso] : []),
    `Planos de voo: ${destaque(r.planos)}`,
    `Geral: ${geral(r.geral)} · atrasadas agora: ${r.atrasadas}`,
    ...quebra("Por área", "geral", r.porArea.geral), ...quebra("Por lista", "geral", r.porLista.geral),
    ...quebra("Por área", "planos de voo", r.porArea.planos), ...quebra("Por lista", "planos de voo", r.porLista.planos)].join("\n");
}

/* ---------- antes e depois ---------- */
export const vazio = (v) => v === null || v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length);
const SIM_OU_NAO = ["urgente", "importante", "sapo"], DATAS = ["hoje", "dia", "quando", "prazo", "data", "feitoEm"];
/* `nomes`: { planos: {id: destino}, escalas: {id: nome} } */
export function valorFalado(k, v, nomes = {}) {
  if (SIM_OU_NAO.includes(k)) return v ? "sim" : "não";
  if (vazio(v)) return "nada";
  if (DATAS.includes(k)) return porExtenso(v);
  if (k === "lista") return LISTAS[v] || String(v);
  if (k === "estado") return PLANO[v] || String(v);
  if (k === "plano") return entreAspas(nomes.planos?.[v] || v, 80);
  if (k === "escala") return entreAspas(nomes.escalas?.[v] || v, 80);
  if (k === "ia") return estadoIa(v);
  if (k === "avisarAntes") return diasFalados(v);
  if (k === "escalas") return cortar(v.map((e) => umaLinha(e.nome) + (e.feita ? " (feita)" : "")).join(", "), 200);
  if (typeof v === "object") return cortar(JSON.stringify(v), 80);
  return typeof v === "number" ? String(v) : entreAspas(v, 80);
}
// As frases do registro (frasesDaLinha) ja dizem o antes e o depois do titulo e de outros; estes campos, nao.
const SEM_ANTES_E_DEPOIS = ["nota", "lista", "feitoEm", "hoje", "plano", "escala", "urgente", "importante", "sapo", "ia", "porque", "escalas", "estado"];
export function antesEDepois(campos, nomes) {
  return Object.entries(campos || {}).filter(([k, par]) => Array.isArray(par) && !(vazio(par[0]) && vazio(par[1])) &&
    (SEM_ANTES_E_DEPOIS.includes(k) || (["dia", "quando", "prazo"].includes(k) && par.some(vazio))))
    .map(([k, [a, b]]) => `${nomeDoCampo(k)}: ${valorFalado(k, a, nomes)} → ${valorFalado(k, b, nomes)}`);
}

/* ---------- o que mudou sem ter sido pedido ---------- */
// Carimbos e campos de dentro do app, que nao dizem nada ao dono; `contexto` e o `contextos` do app antigo, `alarme` segue o lembrete.
// Os das listas (colecao, coluna, dentroDe, ordemLista, eraItem, porNome): a linha do item ja diz a lista e quem o contem.
const DE_DENTRO = ["id", "mudado", "marcas", "formato", "alarme", "ordem", "serie", "depois", "antes", "lixoCom", "contexto", "sub", "agenda",
  "colecao", "coluna", "dentroDe", "ordemLista", "eraItem", "porNome"];
const COM_ARTIGO = { lista: "a lista", quando: "o lembrete", dia: "o dia", prazo: "o prazo", hoje: "a estrela", sapo: "o sapo do dia", plano: "o plano", escala: "a escala", bloco: "o bloco", rota: "a rota",
  quem: "a pessoa", feitoEm: "a conclusão", ia: "o estado com a IA",
  avisarAntes: "o aviso antes" };
// `nomes`: { plano, escala, bloco, rota, lugares } do item, porque o id sozinho nao diz nada.
function campoFalado(k, v, nomes, hoje) {
  const nome = COM_ARTIGO[k] || nomeDoCampo(k);
  if (k === "sapo") return [nome, ""];
  if (k === "hoje") return [nome, `de ${v === hoje ? "hoje" : porExtenso(v)}`];
  if (k === "plano" || k === "escala") return [nome, entreAspas(nomes[k] || v, 80)];
  if (k === "bloco") return [nome, (nomes.bloco ? entreAspas(nomes.bloco, 60) + ", " : "") + porExtenso(v.dia)];
  if (k === "rota") return [nome, nomes.rota];
  if (k === "contextos") return [nome, nomes.lugares];
  if (k === "quem") return [nome, `com ${umaLinha(v)}`];
  return [nome, valorFalado(k, v)];
}
/* Os campos em `mudaram`, com o valor que estava la: "saiu o lembrete (sexta, ...)", "a lista (era Aguardando)", "entrou a estrela de hoje". */
export function mudancasFaladas(mudaram, antes, depois, nomesAntes, nomesDepois, hoje = diaDeHoje()) {
  const colar = ([nome, valor]) => nome + (!valor ? "" : /^("|de )/.test(valor) ? ` ${valor}` : ` (${valor})`);
  return mudaram.filter((k) => !DE_DENTRO.includes(k)).map((k) => {
    if (vazio(antes[k])) return `entrou ${colar(campoFalado(k, depois[k], nomesDepois, hoje))}`;
    const [nome, valor] = campoFalado(k, antes[k], nomesAntes, hoje);
    return vazio(depois[k]) ? `saiu ${colar([nome, valor])}` : nome + (valor ? ` (era ${valor})` : "");
  }).join(", ");
}
