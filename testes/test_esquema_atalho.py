"""O atalho do iPhone no esquema.sql e a prova SQL dele, lidos como texto: nada vai ao banco."""
import re
import sys
import unittest
from pathlib import Path

PASTA = Path(__file__).resolve().parent.parent / "supabase"
sys.path.insert(0, str(PASTA))
import testar_juncao  # noqa: E402

# assinatura (como aparece no grant/revoke) e o que devolve
FUNCOES = {
    "gerar_chave_entrada()": "text",
    "estado_chave_entrada()": "jsonb",
    "apagar_chave_entrada()": "void",
    "guardar_na_entrada(text, text)": "jsonb",
}
DO_LOGADO = ("gerar_chave_entrada()", "estado_chave_entrada()", "apagar_chave_entrada()")
ERROS = (
    "Entre na sua conta para usar o atalho.",
    "Chave não reconhecida. Gere uma nova em Ajustes, Atalho do iPhone.",
    "Nada para guardar: o texto veio vazio.",
    "Texto grande demais: o máximo é 20 mil letras.",
    "Limite de 200 envios por dia. Amanhã volta.",
)
CASOS = ("anon_nao_gera", "gera_formato", "so_o_hash", "tabela_fechada", "estado", "chave_errada_nao_grava",
         "grava_na_caixa_do_dono", "uma_pessoa_nao_escreve_na_caixa_de_outra", "chave_com_espacos_e_maiusculas",
         "vazio", "grande_demais", "titulo_longo", "limite_do_dia", "nova_chave_cancela_a_antiga", "apagar")


def enxuto(nome):
    """O SQL sem comentarios, com um espaco so entre as palavras."""
    texto = (PASTA / nome).read_text(encoding="utf-8")
    return " ".join(re.sub(r"--[^\n]*", "", texto).split())


class Trechos(unittest.TestCase):
    def tem(self, trecho, texto, msg=None):
        """assertIn sem despejar o esquema inteiro na falha."""
        self.assertTrue(trecho in texto, msg or "falta: " + trecho)


class TestEsquemaAtalho(Trechos):
    def setUp(self):
        self.esquema = enxuto("esquema.sql")

    def test_tabela_fechada(self):
        tabela = re.search(r"create table if not exists public\.chaves_entrada \((.*?)\);", self.esquema)
        self.assertIsNotNone(tabela, "falta a tabela public.chaves_entrada")
        self.assertEqual([c.strip() for c in tabela.group(1).split(",")], [
            "dono uuid primary key references auth.users (id) on delete cascade",
            "hash text not null unique",
            "criada timestamptz not null default now()",
            "usada timestamptz",
            "dia date",
            "usos integer not null default 0",
        ])
        self.tem("alter table public.chaves_entrada enable row level security;", self.esquema)
        self.tem("revoke all on public.chaves_entrada from public, anon, authenticated;", self.esquema)
        self.assertNotRegex(self.esquema, r"create policy [^;]* on public\.chaves_entrada\b")
        self.assertNotRegex(self.esquema, r"grant [^;]* on (table )?[^;]*public\.chaves_entrada\b")
        self.assertNotIn("add table public.chaves_entrada", self.esquema)  # fora do ao vivo

    def test_funcoes_e_permissoes(self):
        for assinatura, volta in FUNCOES.items():
            nome = assinatura.split("(")[0]
            cabeca = re.search(rf"create or replace function public\.{nome}\(([^)]*)\) returns (\w+) "
                               r"language plpgsql security definer set search_path = '' as \$\$", self.esquema)
            self.assertIsNotNone(cabeca, nome)
            self.assertEqual(cabeca.group(2), volta, nome)
        self.tem("create or replace function public.guardar_na_entrada(chave text, texto text) returns jsonb",
                 self.esquema)

        revogadas = [f for alvo, quem in re.findall(r"revoke all on function ([^;]*?) from ([^;]*);", self.esquema)
                     if quem == "public, anon, authenticated" for f in FUNCOES if f"public.{f}" in alvo]
        self.assertEqual(sorted(revogadas), sorted(FUNCOES))

        dadas = {f: set() for f in FUNCOES}
        for alvo, quem in re.findall(r"grant execute on function ([^;]*?) to ([^;]*);", self.esquema):
            for f in FUNCOES:
                if f"public.{f}" in alvo:
                    dadas[f] |= {q.strip() for q in quem.split(",")}
        self.tem("grant execute on function public.guardar_na_entrada(text, text) to anon;", self.esquema)
        self.assertEqual(dadas["guardar_na_entrada(text, text)"], {"anon"})
        for f in DO_LOGADO:
            self.assertEqual(dadas[f], {"authenticated"}, f)

        # primeiro fecha, depois abre
        revoke = self.esquema.index("revoke all on function public.gerar_chave_entrada()")
        self.assertLess(revoke, self.esquema.index("grant execute on function public.gerar_chave_entrada()"))
        self.assertLess(revoke, self.esquema.index("grant execute on function public.guardar_na_entrada(text, text)"))

    def test_mensagens(self):
        bruto = (PASTA / "esquema.sql").read_text(encoding="utf-8")
        for m in ERROS:
            self.tem(m, bruto)
            self.tem(f"raise exception '%', '{m}';", self.esquema)
        self.tem("jsonb_build_object('message', 'Guardado na caixa de entrada.')", self.esquema)

    def test_chave_so_hash(self):
        self.tem("sha256(convert_to(", self.esquema)
        self.tem("'^[0-9a-f]{64}$'", self.esquema)
        self.tem("replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')", self.esquema)
        self.tem(r"lower(btrim(guardar_na_entrada.chave, E' \t\r\n'))", self.esquema)
        self.tem("hash = encode(sha256(convert_to(", self.esquema)  # a busca compara o resumo
        # a chave gerada so entra na tabela como resumo
        insercoes = re.findall(r"insert into public\.chaves_entrada\b[^;]*;", self.esquema)
        self.assertEqual(len(insercoes), 1, insercoes)
        self.assertRegex(insercoes[0], r"values \(\w+, encode\(sha256\(convert_to\(\w+, 'UTF8'\)\), 'hex'\)\)")
        self.assertRegex(insercoes[0], r"on conflict \(dono\) do update set hash = excluded\.hash, criada = now\(\), "
                                       r"usada = null, dia = null, usos = 0;")
        for mudanca in re.findall(r"update public\.chaves_entrada\b[^;]*;", self.esquema):
            self.assertNotRegex(mudanca.split(" where ")[0], r"\bhash =", mudanca)

    def test_limites_e_item(self):
        corpo = re.search(r"function public\.guardar_na_entrada\(.*?end \$\$;", self.esquema).group(0)
        for trecho in (
            "(now() at time zone 'America/Sao_Paulo')::date",
            "for update;",
            "> 20000 then",
            ">= 200 then",
            "'atalho-' || replace(gen_random_uuid()::text, '-', '')",
            "insert into public.itens (id, dono, lista, dados) values (",
            "'lista', 'entrada'",
            "'contextos', '[]'::jsonb",
            "'origem', 'atalho'",
            "floor(extract(epoch from now()) * 1000)::bigint",
            "280",
        ):
            self.tem(trecho, corpo)
        # a ordem: chave, linha travada, texto, limite do dia, conta, item
        ordem = [corpo.index(t) for t in ("'^[0-9a-f]{64}$'", "for update;", "Nada para guardar", "Texto grande demais",
                                          "Limite de 200", "update public.chaves_entrada", "insert into public.itens")]
        self.assertEqual(ordem, sorted(ordem))


class TestProvaSql(Trechos):
    def setUp(self):
        self.bruto = (PASTA / "testes_atalho.sql").read_text(encoding="utf-8")
        self.sql = enxuto("testes_atalho.sql")

    def test_prova_sql(self):
        for caso in CASOS:
            self.assertRegex(self.bruto, rf"(?m)^\s*-- {caso}\b", caso)
            self.assertRegex(self.sql, rf"assert [^;]*'{caso}\b", caso)
        self.assertTrue(self.sql.endswith("raise exception 'TUDO_OK'; end $$;"))
        self.assertTrue(self.sql.startswith("do $$"))
        self.assertEqual(self.sql.count("do $$"), 1)
        self.assertNotIn("@", self.bruto)
        self.assertIsNone(re.search(r"[0-9a-f]{8}-[0-9a-f]{4}-", self.bruto, re.I))
        self.assertIn("testes_atalho.sql", testar_juncao.ARQUIVOS)

    def test_troca_de_papel(self):
        for trecho in ("perform set_config('role', 'anon', true);", "perform set_config('role', 'authenticated', true);",
                       "perform set_config('role', 'none', true);", "perform set_config('request.jwt.claims', '', true);",
                       "order by u.created_at limit 1", "order by u.created_at offset 1 limit 1"):
            self.tem(trecho, self.sql)

    def test_so_textos_de_teste(self):
        textos = re.findall(r"guardar_na_entrada\([^,()]+(?:\([^()]*\))?[^,()]*, '([^']*)'", self.sql)
        self.assertTrue(textos)
        for t in textos:
            self.assertTrue(t.startswith("teste-"), t)


if __name__ == "__main__":
    unittest.main()
