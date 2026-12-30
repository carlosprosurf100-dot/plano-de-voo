export const HOJE = "2027-01-08";                                   // sexta
export const AGORA = new Date(2027, 0, 8, 8, 0).getTime();          // 08:00 local
export const CFG = {
  "fin.pessoal": { nome: "Pessoal", ordem: 1, grupos: [{ id: "g-eu", nome: "Eu" }, { id: "g-ana", nome: "Ana" }],
                   categorias: [{ id: "c-luz", nome: "Energia" }, { id: "c-alug", nome: "Aluguel" }] },
  "fin.empresa": { nome: "Empresa", ordem: 2, grupos: [], categorias: [] },
};
const p = (id, para, valor, vencimento, mais = {}) => ({ id, financeiro: "pessoal", para, valor, vencimento, ref: vencimento,
  grupo: null, categoria: null, obs: "", rep: null, pagoEm: null, lixoEm: null, criado: 1, mudado: 1, ...mais });
export const PAGAMENTOS = [
  p("p1", "Luz", 12000, "2027-01-05", { categoria: "c-luz", grupo: "g-eu" }),
  p("p2", "Aluguel", 150000, "2027-01-08", { categoria: "c-alug", grupo: "g-eu", rep: { tipo: "mes", dia: 8, antecipa: true } }),
  p("p3", "Internet", 9990, "2027-01-08", { grupo: "g-ana" }),
  p("p4", "Cartão", 45050, "2027-01-15"),
  p("p5", "Seguro", null, "2027-01-12"),
  p("p6", "Água", 8000, "2027-01-16"),
  p("p7", "Escola", 70000, "2027-01-03", { pagoEm: "2027-01-03" }),
  p("p8", "Gás", 5000, "2026-12-20"),
  p("p9", "Condomínio", 60000, "2027-01-10", { lixoEm: 1 }),
  p("e1", "Contador", 30000, "2027-01-08", { financeiro: "empresa" }),
];
