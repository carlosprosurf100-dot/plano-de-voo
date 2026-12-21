// Data falada em portugues -> data do app. Usa o fuso do processo (o chamador poe America/Sao_Paulo).
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const SEMANA = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
const p2 = (n) => String(n).padStart(2, "0");

function recusar(texto) {
  return new Error(`nao entendi a data: ${texto}`);
}

// Date local so se o dia existe de verdade (31/02 vira null).
function dataValida(a, m, d) {
  const x = new Date(a, m - 1, d);
  return x.getFullYear() === a && x.getMonth() === m - 1 && x.getDate() === d ? x : null;
}

function horaValida(h, m) {
  return h >= 0 && h <= 23 && m >= 0 && m <= 59 ? `${p2(h)}:${p2(m)}` : null;
}

export function resolverData(texto, agoraMs) {
  const original = texto;
  if (typeof texto !== "string") throw recusar(String(original));
  let t = texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  if (!t) throw recusar(original);

  const agora = new Date(agoraMs);
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  let dia = null;
  let hora = null;

  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:t(\d{2}):(\d{2}))?$/);
  if (iso) {
    dia = dataValida(+iso[1], +iso[2], +iso[3]);
    if (iso[4] !== undefined) {
      hora = horaValida(+iso[4], +iso[5]);
      if (!hora) throw recusar(original);
    }
  } else {
    // hora no fim do texto: 15h, 15h30, 15:30, com "as" opcional
    const h = t.match(/(?:^|\s)(?:as\s+)?(\d{1,2})(?:h(\d{2})?|:(\d{2}))$/);
    if (h) {
      hora = horaValida(+h[1], +(h[2] ?? h[3] ?? 0));
      if (!hora) throw recusar(original);
      t = t.slice(0, h.index).trim();
    }
    t = t.replace(/^(?:dia|na|no)\s+/, "");

    let m;
    if (t === "" && hora) dia = hoje;
    else if (t === "hoje") dia = hoje;
    else if (t === "amanha") dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1);
    else if (t === "depois de amanha") dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 2);
    else if ((m = t.match(/^(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:[- ]feira)?(?: que vem)?$/))) {
      let falta = (SEMANA[m[1]] - hoje.getDay() + 7) % 7;
      if (falta === 0) falta = 7;
      dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + falta);
    } else if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
      dia = dataValida(+m[3], +m[2], +m[1]);
    } else if ((m = t.match(/^(\d{1,2})\/(\d{1,2})$/))) {
      const ano = hoje.getFullYear();
      const este = dataValida(ano, +m[2], +m[1]);
      dia = este && este >= hoje ? este : dataValida(ano + 1, +m[2], +m[1]);
    } else if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/))) {
      dia = dataValida(+m[1], +m[2], +m[3]);
    }
  }
  if (!dia) throw recusar(original);

  const ymd = `${dia.getFullYear()}-${p2(dia.getMonth() + 1)}-${p2(dia.getDate())}`;
  const br = `${p2(dia.getDate())}/${p2(dia.getMonth() + 1)}/${dia.getFullYear()}`;
  return {
    dia: ymd,
    hora,
    porExtenso: `${DIAS[dia.getDay()]}, ${br}${hora ? ` às ${hora}` : ""}`,
  };
}

export function diaDe(r) {
  return r.dia;
}

export function quandoDe(r) {
  if (!r.hora) throw new Error(`falta a hora: "${r.porExtenso}" veio sem horario, entao nao da para marcar um horario.`);
  return `${r.dia}T${r.hora}`;
}
