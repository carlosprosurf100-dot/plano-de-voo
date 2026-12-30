"""A tabela pagamentos no esquema.sql e o teste SQL dela, lidos como texto: nada vai ao banco."""
import re
import unittest
from pathlib import Path

PASTA = Path(__file__).resolve().parent.parent / "supabase"


def enxuto(nome):
    """O SQL sem comentarios, com um espaco so entre as palavras."""
    texto = (PASTA / nome).read_text(encoding="utf-8")
    return " ".join(re.sub(r"--[^\n]*", "", texto).split())


class TestEsquema(unittest.TestCase):
    def test_tabela_e_regras(self):
        esquema = enxuto("esquema.sql")
        for trecho in (
            "create table if not exists public.pagamentos ( id text primary key, "
            "dono uuid not null default auth.uid() references auth.users (id) on delete cascade, "
            "dados jsonb not null, mudado timestamptz not null default now() );",
            "alter table public.pagamentos enable row level security;",
            'drop policy if exists "so o dono" on public.pagamentos;',
            'create policy "so o dono" on public.pagamentos for all to authenticated '
            "using (dono = auth.uid()) with check (dono = auth.uid());",
            "revoke all on public.pagamentos from anon;",
            "grant select, insert, update, delete on public.pagamentos to authenticated;",
            "if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' "
            "and tablename = 'pagamentos') then alter publication supabase_realtime add table public.pagamentos;",
            "alter table public.pagamentos replica identity full;",
            "drop trigger if exists manter_mais_novo on public.pagamentos;",
            "create trigger manter_mais_novo before update on public.pagamentos "
            "for each row execute function public.manter_mais_novo();",
            "drop trigger if exists anotar_historico on public.pagamentos;",
            "create trigger anotar_historico after insert or update or delete on public.pagamentos "
            "for each row execute function public.anotar_historico();",
        ):
            self.assertIn(trecho, esquema)

    def test_historico_usa_o_para(self):
        caso = re.search(r"nome := case tg_table_name (.*?) end;", enxuto("esquema.sql")).group(1)
        self.assertIn("when 'pagamentos' then 'para'", caso)


class TestTesteSql(unittest.TestCase):
    def setUp(self):
        self.bruto = (PASTA / "testes_pagamentos.sql").read_text(encoding="utf-8")
        self.sql = enxuto("testes_pagamentos.sql")

    def test_nada_pessoal(self):
        self.assertNotIn("@", self.bruto)
        self.assertIsNone(re.search(r"[0-9a-f]{8}-[0-9a-f]{4}-", self.bruto, re.I))

    def test_usuarios_de_mentira(self):
        """Ana e Bia sao criadas na transacao: nenhum usuario de verdade do banco e lido."""
        self.assertIsNone(re.search(r"\bemail\b", self.sql))
        self.assertIn("insert into auth.users (id) values (ana), (bia);", self.sql)
        self.assertEqual(self.sql.count("auth.users"), 1)
        for quem in ("ana", "bia"):
            self.assertIn(f"{quem} uuid := gen_random_uuid();", self.sql)

    def test_so_linhas_de_teste(self):
        alvos = re.findall(r"insert into ([\w.]+)", self.sql)
        self.assertEqual(set(alvos), {"auth.users", "public.pagamentos"})
        ids = re.findall(r"insert into public\.pagamentos \(id[^)]*\) values \(\s*'([^']*)'", self.sql)
        self.assertEqual(len(ids), alvos.count("public.pagamentos"))
        for i in ids:
            self.assertTrue(i.startswith("teste-"), i)

    def test_desfaz_no_fim(self):
        self.assertTrue(self.sql.endswith("raise exception 'TUDO_OK'; end $$;"))

    def test_cobre_cada_caso(self):
        for caso in ("rls ligado", "na publicacao", "replica full", "ana grava e le", "bia nao le a da ana",
                     "bia nao muda a da ana", "bia nao apaga a da ana", "bia nao grava como ana",
                     "ana nao ve a da bia", "gravacao velha nao passa por cima", "anon sem acesso",
                     "historico com o para"):
            self.assertRegex(self.sql, rf"assert [^;]*'{caso}\b", caso)


if __name__ == "__main__":
    unittest.main()
