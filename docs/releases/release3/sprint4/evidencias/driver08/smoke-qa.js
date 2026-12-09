import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import { setup, teardown, handleSummary as resumoOriginal } from '../../tests/performance/driver08/driver08.js';
export { setup, teardown };
const massa = JSON.parse(open(__ENV.DRIVER08_MASSA));
export const options = {
  scenarios: { smoke: { executor: 'constant-vus', vus: 30, duration: '2s', gracefulStop: '15s' } },
  thresholds: { checks: ['rate==1'], driver08_encerramento_falhas: ['count==0'] },
  summaryTrendStats: ['count', 'avg', 'p(95)', 'p(99)', 'max'],
};
export default function (sessoes) {
  const resposta = http.get(`${__ENV.DRIVER08_API}/api/planejamentos/aprovacoes/${massa.aprovacao_id}/itens?pagina=1&tamanho_pagina=50`, {
    cookies: { setupflow_session: sessoes[exec.vu.idInTest - 1] }, timeout: '10s',
  });
  check(resposta, { 'pagina autenticada valida': r => r.status === 200 &&
    r.json('total') === 500 && r.json('itens').length === 50 });
  sleep(0.1);
}
export function handleSummary(data) {
  const saidas = resumoOriginal(data);
  for (const texto of Object.values(saidas)) {
    for (const cookie of data.setup_data || []) {
      if (texto.includes(cookie)) throw new Error('Cookie detectado no resumo; valores omitidos.');
    }
  }
  const resumo = JSON.parse(saidas.stdout);
  const registro = {
    tipo_execucao: 'smoke tecnico de privacidade e encerramento; nao e aceite de carga',
    usuarios: 30, duracao_configurada_segundos: 2,
    verificacoes: data.metrics.checks.values,
    falhas_encerramento: data.metrics.driver08_encerramento_falhas.values.count,
    cookies_no_arquivo_e_stdout: 0,
    metricas_sanitizadas: resumo.k6,
  };
  const texto = JSON.stringify(registro, null, 2) + '\n';
  return { [__ENV.DRIVER08_SUMMARY]: texto, stdout: texto };
}
