"""O link de conexao do lado do Python (supabase/conexao.py): tem que sair igual ao do JS (testes/conexao.test.mjs)."""
import base64
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "supabase"))
import conexao  # noqa: E402

REF = "abcdefghijklmnopqrst"


def b64(o):
    return base64.urlsafe_b64encode(json.dumps(o, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).decode().rstrip("=")


def jwt(p):
    return f'{b64({"alg": "HS256", "typ": "JWT"})}.{b64(p)}.assinatura'


ANON = jwt({"iss": "supabase", "ref": REF, "role": "anon"})
SITE = "https://carlosprosurf100-dot.github.io/plano-de-voo/"
# o mesmo texto esta em conexao.test.mjs
LINK_ESPERADO = SITE + "#conectar=eyJ1IjoiYWJjZGVmZ2hpamtsbW5vcHFyc3QiLCJrIjoiZXlKaGJHY2lPaUpJVXpJMU5pSXNJblI1Y0NJNklrcFhWQ0o5LmV5SnBjM01pT2lKemRYQmhZbUZ6WlNJc0luSmxaaUk2SW1GaVkyUmxabWRvYVdwcmJHMXViM0J4Y25OMElpd2ljbTlzWlNJNkltRnViMjRpZlEuYXNzaW5hdHVyYSIsIm4iOiJBbmEgVGVzdGUifQ"


class ConexaoTest(unittest.TestCase):
    def test_link_igual_ao_do_js(self):
        self.assertEqual(conexao.link_de_conexao(REF, ANON, "Ana Teste"), LINK_ESPERADO)

    def test_ida_e_volta_e_texto_em_volta(self):
        esperado = {"ref": REF, "url": f"https://{REF}.supabase.co", "chave": ANON, "nome": "Ana Teste"}
        self.assertEqual(conexao.conexao_do_link("  " + LINK_ESPERADO + " \nVeja o passo a passo"), esperado)
        self.assertEqual(conexao.conexao_do_link(LINK_ESPERADO.split("#conectar=")[1]), esperado)

    def test_recusa_service_role(self):
        servico = jwt({"iss": "supabase", "ref": REF, "role": "service_role"})
        self.assertIsNone(conexao.conexao_do_link(SITE + "#conectar=" + b64({"u": REF, "k": servico, "n": "Ana"})))

    def test_recusa_o_resto(self):
        outra = jwt({"iss": "supabase", "ref": "tsrqponmlkjihgfedcba", "role": "anon"})
        for texto in ["", "https://exemplo.com", LINK_ESPERADO[:-80],
                      "#conectar=" + b64({"u": REF, "k": outra, "n": "Ana"}),
                      "#conectar=" + b64({"u": "ABC", "k": ANON, "n": "Ana"}),
                      "#conectar=" + b64({"u": REF, "k": ANON, "n": ""}),
                      "#conectar=" + b64({"u": REF, "k": ANON, "n": "x" * 41}),
                      "#conectar=" + b64({"u": REF, "k": ANON, "n": "Ana\nMaria"}),
                      "#conectar=" + b64({"u": REF, "k": ANON, "n": "😀" * 21})]:  # 42 unidades UTF-16, como no JS
            self.assertIsNone(conexao.conexao_do_link(texto), texto)


if __name__ == "__main__":
    unittest.main()
