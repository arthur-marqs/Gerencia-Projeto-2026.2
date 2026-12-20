import json
import unittest
from uuid import UUID

from massa import BANCO, criar_massa


class MassaDriver09Test(unittest.TestCase):
    def setUp(self):
        self.massa = criar_massa()
        self.operadores = [c for c in self.massa["contas"] if c["perfil"] == "OPERADOR"]

    def test_vinte_contas_distintas_e_perfis_corretos(self):
        contas = self.massa["contas"]
        self.assertEqual(self.massa["banco"], BANCO)
        self.assertEqual(len(contas), 20)
        self.assertEqual(len(self.operadores), 10)
        self.assertEqual(sum(c["perfil"] == "PLANEJADOR" for c in contas), 10)
        self.assertEqual(len({c["usuario_id"] for c in contas}), 20)
        self.assertEqual(len({c["email"] for c in contas}), 20)

    def test_ordens_reservadas_sem_colisoes(self):
        carga, smoke = [], []
        for operador in self.operadores:
            self.assertEqual(len(operador["ordens_carga"]), 200)
            ordens = operador["ordens_smoke"] + operador["ordens_carga"]
            self.assertEqual([o["posicao"] for o in ordens], list(range(1, len(ordens) + 1)))
            self.assertEqual(operador["total_ordens"], len(ordens))
            carga.extend(operador["ordens_carga"])
            smoke.extend(operador["ordens_smoke"])
        self.assertEqual(len(carga), 2000)
        self.assertEqual(len(smoke), 5)
        ordens = carga + smoke
        self.assertEqual(len(ordens), self.massa["total_ordens"])
        self.assertEqual(len({UUID(o["ordem_id"]) for o in ordens}), len(ordens))
        self.assertEqual(len({o["codigo"] for o in ordens}), len(ordens))

    def test_maquinas_e_aprovacoes_exclusivas(self):
        for campo in ("maquina_id", "planejamento_id", "aprovacao_id"):
            self.assertEqual(len({UUID(c[campo]) for c in self.operadores}), 10)

    def test_manifesto_serializavel_sem_credenciais(self):
        serializado = json.dumps(self.massa)
        self.assertEqual(json.loads(serializado), self.massa)
        for chave in ("senha", "password", "token", "cookie", "database_url"):
            self.assertNotIn(chave, serializado.lower())


if __name__ == "__main__":
    unittest.main()
