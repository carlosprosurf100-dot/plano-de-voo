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
RPC_ATALHO = "/rest/v1/rpc/guardar_na_entrada"
RECUSA = '{"code":"P0001","details":null,"hint":null,"message":"Chave não reconhecida. Gere uma nova em Ajustes, Atalho do iPhone."}'


def banco_sem_brecha(consultas):
    """O chamar() de um banco certo: RLS ligada em todas, nenhum privilegio a mais, nenhuma funcao aberta."""
    def chamar(metodo, caminho, corpo=None, token=None):
        consultas.append((corpo or {}).get("query", ""))
        return [{"relname": t, "relrowsecurity": True} for t in conferir.TABELAS] if "pg_class" in consultas[-1] else [{"muda": False, "grava": False, "n": 0}]
    return chamar


def publico_certo(atalho=(400, RECUSA), atalho_so_apikey=None, pedidos=None):
    """Estranho barrado em tudo (401); o atalho responde `atalho` (com so a apikey: `atalho_so_apikey`)."""
    def publico(alvo, metodo, caminho, corpo=None, so_apikey=False):
        if pedidos is not None:
            pedidos.append((metodo, caminho, corpo, so_apikey))
        if caminho == RPC_ATALHO:
            return atalho_so_apikey if so_apikey and atalho_so_apikey else atalho
        return 401, ""
    return publico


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
        with mock.patch.object(conferir, "chamar", banco_sem_brecha(consultas)), \
                mock.patch.object(conferir, "publico", publico_certo()), redirect_stdout(saida):
            self.assertTrue(conferir.conferir(ALVO), saida.getvalue())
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
        # a chave publica so chama a do atalho do iPhone; nenhuma do app
        self.assertIn("and p.proname not in ('guardar_na_entrada')", anon)
        self.assertIn("OK    nenhuma funcao do banco aberta a anon (fora o atalho do iPhone)", saida.getvalue())
        self.assertIn("'authenticated'", logado)
        for f in ("pv_ve_lista", "pv_item_comum", "convidar", "responder_convite", "sair_do_compartilhamento",
                  "retratar_lista", "mudar_meu_nome", "gerar_chave_entrada", "estado_chave_entrada", "apagar_chave_entrada"):
            self.assertIn(f"'{f}'", logado)
            self.assertNotIn(f"'{f}'", anon)
        self.assertNotIn("guardar_na_entrada", logado)  # logado, o atalho nao passa
        self.assertIn("OK    nenhuma funcao do banco aberta a authenticated (fora as do app)", saida.getvalue())
        self.assertIn("chaves_entrada", conferir.TABELAS)
        self.assertIn("OK    RLS ligada nas 11 tabelas", saida.getvalue())

    def test_atalho_chave_errada_recusada_com_e_sem_authorization(self):
        pedidos, saida = [], io.StringIO()
        with mock.patch.object(conferir, "chamar", banco_sem_brecha([])), \
                mock.patch.object(conferir, "publico", publico_certo(pedidos=pedidos)), redirect_stdout(saida):
            self.assertTrue(conferir.conferir(ALVO), saida.getvalue())
        atalho = [(caminho, so) for _, caminho, _, so in pedidos if caminho == RPC_ATALHO]
        self.assertEqual(atalho, [(RPC_ATALHO, False), (RPC_ATALHO, True)])
        for metodo, caminho, corpo, _ in pedidos:
            if caminho == RPC_ATALHO:
                self.assertEqual((metodo, corpo), ("POST", {"chave": "0" * 64, "texto": "teste-conferir"}))
        self.assertIn("OK    chave errada nao grava", saida.getvalue())
        self.assertIn("OK    o atalho chega so com a apikey", saida.getvalue())

    def test_atalho_mensagem_com_acento_escapado_vale(self):
        escapado = '{"code":"P0001","message":"Chave n\\u00e3o reconhecida. Gere uma nova em Ajustes, Atalho do iPhone."}'
        self.assertNotIn("não", escapado)
        saida = io.StringIO()
        with mock.patch.object(conferir, "chamar", banco_sem_brecha([])), \
                mock.patch.object(conferir, "publico", publico_certo(atalho=(400, escapado))), redirect_stdout(saida):
            self.assertTrue(conferir.conferir(ALVO), saida.getvalue())

    def test_atalho_reprova(self):
        for atalho, atalho_so_apikey, falha in (
            ((200, '{"message":"Guardado na caixa de entrada."}'), None, "FALHA chave errada nao grava"),
            ((404, '{"message":"Could not find the function public.guardar_na_entrada"}'), None, "FALHA chave errada nao grava"),
            ((400, '{"message":"Nada para guardar: o texto veio vazio."}'), None, "FALHA chave errada nao grava"),
            ((400, RECUSA), (401, '{"message":"No API key found in request"}'), "FALHA o atalho chega so com a apikey"),
        ):
            saida = io.StringIO()
            with mock.patch.object(conferir, "chamar", banco_sem_brecha([])), \
                    mock.patch.object(conferir, "publico", publico_certo(atalho, atalho_so_apikey)), redirect_stdout(saida):
                self.assertFalse(conferir.conferir(ALVO))
            self.assertIn(falha, saida.getvalue())

    def test_publico_so_apikey_manda_so_os_cabecalhos_do_atalho(self):
        vistos = []

        def urlopen(req, timeout=None):
            vistos.append(req)
            return Resposta()

        with mock.patch.object(urllib.request, "urlopen", urlopen):
            conferir.publico(ALVO, "POST", RPC_ATALHO, {"chave": "0" * 64, "texto": "teste-conferir"}, so_apikey=True)
            conferir.publico(ALVO, "GET", "/rest/v1/itens?select=*")
        atalho, normal = vistos
        self.assertEqual(atalho.full_url, URL + RPC_ATALHO)
        self.assertEqual(atalho.get_method(), "POST")
        self.assertEqual(dict(atalho.header_items()), {"Apikey": "ANON", "Content-type": "application/json"})
        self.assertIsNone(atalho.get_header("Authorization"))
        self.assertEqual(json.loads(atalho.data), {"chave": "0" * 64, "texto": "teste-conferir"})
        self.assertEqual(normal.get_header("Authorization"), "Bearer ANON")
        self.assertEqual(normal.get_header("Apikey"), "ANON")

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
