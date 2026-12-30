"""conferir.py e criar_projeto.py servem a qualquer projeto + token, sem rede (tudo simulado)."""
import io
import json
import sys
import tempfile
import unittest
import urllib.request
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "supabase"))
import conexao  # noqa: E402
import conferir  # noqa: E402
import criar_projeto  # noqa: E402

REF = "abcdefghijklmnopqrst"
URL = f"https://{REF}.supabase.co"
ALVO = conferir.Alvo(REF, URL, "ANON", "TOKEN")


class Resposta:
    status = 200

    def read(self):
        return b"[]"

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class TestAlvo(unittest.TestCase):
    def test_conferir_usa_o_alvo(self):
        chamadas, pedidos = [], []

        def chamar(metodo, caminho, corpo=None, token=None):
            chamadas.append((metodo, caminho, token))
            return [{"relname": t, "relrowsecurity": True} for t in conferir.TABELAS] if "pg_class" in (corpo or {}).get("query", "") else [{"muda": False, "grava": False, "n": 0}]

        def urlopen(req, timeout=None):
            pedidos.append((req.full_url, req.get_header("Apikey")))
            return Resposta()

        with mock.patch.object(criar_projeto, "chamar", chamar), mock.patch.object(urllib.request, "urlopen", urlopen), \
                mock.patch.object(conferir, "chamar", chamar), redirect_stdout(io.StringIO()):
            conferir.conferir(ALVO)
            conferir.aplicar(ALVO)
        self.assertIn("pagamentos", conferir.TABELAS)
        self.assertTrue(pedidos)
        for url, chave in pedidos:
            self.assertTrue(url.startswith(URL + "/"), url)
            self.assertEqual(chave, "ANON")
        self.assertTrue(chamadas)
        for _, caminho, token in chamadas:
            self.assertTrue(caminho.startswith(f"/projects/{REF}/"), caminho)
            self.assertEqual(token, "TOKEN")

    def test_compartilhamento_so_por_funcao(self):
        consultas, saida = [], io.StringIO()

        def chamar(metodo, caminho, corpo=None, token=None):
            consultas.append((corpo or {}).get("query", ""))
            return [{"relname": t, "relrowsecurity": True} for t in conferir.TABELAS] if "pg_class" in consultas[-1] else [{"muda": False, "grava": False, "n": 0}]

        with mock.patch.object(conferir, "chamar", chamar), mock.patch.object(conferir, "publico", lambda *a, **k: (401, "")), \
                redirect_stdout(saida):
            self.assertTrue(conferir.conferir(ALVO))
        self.assertIn("pessoas", conferir.TABELAS)
        self.assertIn("compartilhamentos", conferir.TABELAS)
        muda = next(c for c in consultas if "public.compartilhamentos" in c)
        for t in ("compartilhamentos", "pessoas"):
            for p in ("insert", "update", "delete"):
                self.assertIn(f"has_table_privilege('authenticated', 'public.{t}', '{p}')", muda)
        self.assertNotIn("'select'", muda)
        self.assertIn("OK    compartilhamento so muda por funcao", saida.getvalue())
        funcoes = [c for c in consultas if "has_function_privilege" in c]
        self.assertEqual(len(funcoes), 2)
        anon, logado = funcoes
        self.assertIn("'anon'", anon)
        self.assertNotIn("not in", anon)  # a chave publica nao chama nenhuma, nem as do app
        self.assertIn("'authenticated'", logado)
        for f in ("pv_ve_lista", "pv_item_comum", "convidar", "responder_convite", "sair_do_compartilhamento",
                  "retratar_lista", "mudar_meu_nome"):
            self.assertIn(f"'{f}'", logado)

    def test_login_fecha_cadastro(self):
        vistas = []
        with mock.patch.object(conferir, "chamar", lambda m, c, corpo=None, token=None: vistas.append((m, c, corpo, token))), \
                redirect_stdout(io.StringIO()):
            conferir.configurar_login(ALVO)
        metodo, caminho, corpo, token = vistas[0]
        self.assertEqual((metodo, caminho, token), ("PATCH", f"/projects/{REF}/config/auth", "TOKEN"))
        self.assertIs(corpo["disable_signup"], True)
        self.assertEqual(corpo["mailer_otp_exp"], 600)
        self.assertEqual(corpo["mailer_otp_length"], 6)
        self.assertEqual(corpo["site_url"], conexao.SITE)

    def test_configurar_remetente_corpo(self):
        vistas, saida = [], io.StringIO()
        with mock.patch.object(conferir, "chamar", lambda m, c, corpo=None, token=None: vistas.append((m, c, corpo, token))), \
                redirect_stdout(saida):
            conferir.configurar_remetente(ALVO, "pessoa@exemplo.com", "abcdefghijklmnop")
        self.assertEqual(vistas, [("PATCH", f"/projects/{REF}/config/auth", {
            "smtp_admin_email": "pessoa@exemplo.com", "smtp_user": "pessoa@exemplo.com", "smtp_pass": "abcdefghijklmnop",
            "smtp_host": "smtp.gmail.com", "smtp_port": "465", "smtp_sender_name": "Plano de Voo",
            "rate_limit_email_sent": 30,
        }, "TOKEN")])
        self.assertEqual(saida.getvalue().strip(), "remetente configurado")

    def test_cli_do_carlos_igual(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / ".env.local").write_text(f"SUPABASE_REF={REF}\nSUPABASE_URL={URL}\nSUPABASE_ANON=ANON\nOUTRO=x\n", encoding="utf-8")
            with mock.patch.object(criar_projeto, "RAIZ", Path(d)):
                alvo = conferir.alvo_do_carlos()
        self.assertEqual(alvo, conferir.Alvo(REF, URL, "ANON", None))
        self.assertIsNone(alvo.token)


if __name__ == "__main__":
    unittest.main()
