/* Os gatilhos do Ditado: a lista de frases que abrem um link com a busca falada dentro. Mora na config (PV.cfg) com a
   chave "ditado.gatilhos", como [{ frase, atalho, link }]; o Ditado (no PC) le a mesma lista e vale as mesmas regras.
   Aqui so o modelo: ler, validar, link de teste e gravar. As telas do Ajustes ficam em outro arquivo. */
const GAT_CHAVE = "ditado.gatilhos";
const GAT_LEMBRETES = ["me lembrar de", "me lembra de", "me lembre de", "e lembra de", "lembrar de", "lembra de", "lembrete"];

/* minusculo e sem acento, com o MESMO numero de caracteres (o que nao decompoe em uma letra so fica como esta) */
function gatDobrar(texto) {
  let saida = "";
  for (const c of String(texto)) {
    const base = c.normalize("NFD")[0].toLowerCase();
    saida += base.length === 1 ? base : c;
  }
  return saida;
}

/* as palavras dobradas, juntas por um espaco so: "  Pesquisar   Produto " e "pesquisar produto" sao a mesma frase */
const gatPalavras = frase => gatDobrar(frase).split(/\s+/).filter(Boolean).join(" ");

/* a lista da config, tolerante: o que nao for lista vira [], e entrada sem frase ou sem link e pulada (como o Ditado) */
function gatLista() {
  const dados = PV.cfg && PV.cfg[GAT_CHAVE];
  if (!Array.isArray(dados)) return [];
  const saida = [];
  for (const t of dados) {
    if (!t || typeof t !== "object" || Array.isArray(t)) continue;
    if (typeof t.frase !== "string" || !t.frase.trim() || typeof t.link !== "string" || !t.link.trim()) continue;
    saida.push({ frase: t.frase, atalho: typeof t.atalho === "string" ? t.atalho.trim().toLowerCase() : "", link: t.link });
  }
  return saida;
}

/* a frase colide com a abertura de lembrete ("me lembra de ...") quando comeca por ela, ou e so o comeco dela ("me lembra") */
function gatEhDeLembrete(frase) {
  const p = gatPalavras(frase);
  if (!p) return false;
  return GAT_LEMBRETES.some(a => (p + " ").startsWith(a + " ") || (a + " ").startsWith(p + " "));
}

/* os erros da lista que se edita, na ordem das linhas e, em cada uma, frase, link, atalho. linha conta de 0. */
function gatValidar(lista) {
  const erros = [];
  const frases = new Set(lista.map(g => gatPalavras(g.frase || "")).filter(Boolean));
  const vistas = new Set();
  const atalhos = new Set();
  lista.forEach((g, linha) => {
    const erro = (campo, texto) => erros.push({ linha, campo, texto });
    const frase = gatPalavras(g.frase || "");
    if (!frase) erro("frase", "Escreva a frase");
    else if (vistas.has(frase)) erro("frase", "Essa frase já está na lista");
    else if (gatEhDeLembrete(frase)) erro("frase", "Essa frase já é usada para lembretes");
    if (frase) vistas.add(frase);
    if (!/^https?:\/\/\S/i.test(String(g.link || "").trim())) erro("link", "O link precisa começar com http:// ou https://");
    const atalho = String(g.atalho || "").trim().toLowerCase();
    if (atalho) {
      if (!/^[a-z0-9]{1,12}$/.test(atalho)) erro("atalho", "Só letras e números, até 12");
      else if (atalhos.has(atalho) || frases.has(atalho)) erro("atalho", "Esse atalho já está na lista ou é igual a uma frase");
      atalhos.add(atalho);
    }
  });
  return erros;
}

/* o link para o botao Testar: a busca vira "teste" */
function gatLinkDeTeste(g) {
  return String(g.link).replace(/\{busca\}/g, encodeURIComponent("teste"));
}

/* grava so a chave dos gatilhos (o banco junta chave a chave), com o atalho em minusculo e aparado */
function gatGravar(lista) {
  Banco.cfg({ [GAT_CHAVE]: lista.map(g => ({ frase: g.frase, atalho: String(g.atalho || "").trim().toLowerCase(), link: g.link })) });
}
