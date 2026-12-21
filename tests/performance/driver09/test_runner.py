import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
import json

from massa import criar_massa
from run import selecionar, conferir_persistencia, extrair_amostras


class RunnerTest(unittest.TestCase):
    def setUp(self):
        self.massa = criar_massa()
        self.operadores = [c for c in self.massa["contas"] if c["perfil"] == "OPERADOR"]
        self.ordens = {o["ordem_id"]: ("PENDENTE", 0, "None", None, None)
                       for c in self.operadores for o in c["ordens_smoke"] + c["ordens_carga"]}
        self.estado = ("18", self.ordens, {})
        self.agora = datetime.now(timezone.utc)

    def test_smoke_e_carga_nao_compartilham_ordens(self):
        slot, smoke = selecionar(self.massa, self.estado, "smoke")
        self.assertEqual(slot, 0)
        _, carga = selecionar(self.massa, self.estado, "carga")
        self.assertEqual(len(carga), 2000)
        self.assertFalse(smoke & carga)
        self.ordens[next(iter(smoke))] = ("EM_EXECUCAO", 0, "None", self.agora, None)
        self.assertEqual(selecionar(self.massa, self.estado, "smoke")[0], 1)
        self.ordens[next(iter(carga))] = ("EM_EXECUCAO", 0, "None", self.agora, None)
        with self.assertRaises(RuntimeError):
            selecionar(self.massa, self.estado, "carga")

    def test_conferencia_persistencia_recusa_efeito_parcial_ou_externo(self):
        _, ids = selecionar(self.massa, self.estado, "smoke")
        oid = next(iter(ids))
        ordens = dict(self.ordens)
        ordens[oid] = ("CONCLUIDA", 1, "25.000", self.agora, self.agora)
        interrompidas = {oid: [("Interrupção sintética Driver09", self.agora)]}
        resultado = conferir_persistencia(self.estado, ("18", ordens, interrompidas), ids)
        self.assertEqual(resultado["ordens_concluidas_validadas"], 1)
        outra = self.operadores[1]["ordens_carga"][0]["ordem_id"]
        ordens[outra] = ("EM_EXECUCAO", 0, "None", self.agora, None)
        resultado = conferir_persistencia(self.estado, ("18", ordens, interrompidas), ids)
        self.assertEqual(resultado["alteracoes_fora_da_reserva"], 1)
        self.assertEqual(resultado["ordens_incompletas_ou_incorretas"], 1)
        resultado = conferir_persistencia(self.estado, ("18", ordens, {}), ids)
        self.assertEqual(resultado["ordens_concluidas_validadas"], 0)

    def test_auditoria_conta_todas_amostras_incluindo_falhas(self):
        with tempfile.TemporaryDirectory() as tmp:
            raw, csv = Path(tmp)/"raw.json", Path(tmp)/"latencias.csv"
            pontos = [{"type": "Point", "metric": "vus", "data": {"value": 20}}]
            for i, ms, resultado in [(1, 100, "valida"), (2, 6000, "tecnico"), (2, 2, "conflito")]:
                pontos.append({"type": "Point", "metric": "driver09_tempo_ms", "data": {
                    "time": "instante", "value": ms, "tags": {"perfil": "OPERADOR",
                    "operacao": "iniciar", "vu": str(i), "resultado": resultado,
                    "cookie": "NUNCA_EXPORTAR"}}})
            raw.write_text("\n".join(map(json.dumps, pontos)), encoding="utf-8")
            result = extrair_amostras(raw, csv)
            self.assertEqual(result["amostras"], 3)
            self.assertEqual(result["ate_2s"], 2)
            self.assertEqual(result["max_ms"], 6000)
            self.assertEqual(result["vus_distintos"], 2)
            self.assertEqual(result["por_resultado"], {"valida": 1, "tecnico": 1, "conflito": 1})
            self.assertNotIn("NUNCA_EXPORTAR", csv.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
