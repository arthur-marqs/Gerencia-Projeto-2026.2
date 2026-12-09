import http from 'k6/http';
import exec from 'k6/execution';
import { sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

const api = (__ENV.DRIVER08_API || '').replace(/\/$/, '');
const massa = JSON.parse(open(__ENV.DRIVER08_MASSA));
const medicaoSegundos = Number(__ENV.DRIVER08_MEDICAO_SEGUNDOS || 300);
if (!/^https?:\/\//.test(api) || !__ENV.DRIVER08_PASSWORD ||
    !Number.isInteger(medicaoSegundos) || medicaoSegundos < 300 ||
    massa.ordens !== 10000 || massa.ordens_aprovadas !== 500 ||
    massa.tamanho_pagina !== 50 || massa.contas.length !== 30 || massa.itens_esperados.length !== 500) {
  throw new Error('Configuração inválida: use a massa Driver08, API, senha e medição de pelo menos 300s.');
}

const metricas = {};
const thresholds = {};
for (const nome of ['carga', 'ausencia']) {
  metricas[nome] = {
    tempo: new Trend(`driver08_${nome}_ms`, true),
    solicitacoes: new Counter(`driver08_${nome}_solicitacoes`),
    validas: new Counter(`driver08_${nome}_validas`),
    erros: new Rate(`driver08_${nome}_erros_tecnicos`),
    conteudo: new Rate(`driver08_${nome}_respostas_incorretas`),
  };
  thresholds[`driver08_${nome}_ms`] = nome === 'carga' ? ['p(95)<=2000', 'p(99)<=3000'] : ['p(95)<=2000'];
  thresholds[`driver08_${nome}_solicitacoes`] = [nome === 'carga' ? 'count>=1000' : 'count==100'];
  thresholds[`driver08_${nome}_validas`] = [nome === 'carga' ? 'count>=1000' : 'count==100'];
  thresholds[`driver08_${nome}_erros_tecnicos`] = [nome === 'carga' ? 'rate<=0.01' : 'rate==0'];
  thresholds[`driver08_${nome}_respostas_incorretas`] = ['rate==0'];
}
const falhasEncerramento = new Counter('driver08_encerramento_falhas');
thresholds.driver08_encerramento_falhas = ['count==0'];

export const options = {
  scenarios: {
    carga: {
      executor: 'constant-vus', vus: 30, duration: `${60 + medicaoSegundos}s`,
      gracefulStop: '15s', exec: 'carga',
    },
    ausencia: {
      executor: 'shared-iterations', vus: 1, iterations: 100,
      startTime: `${60 + medicaoSegundos + 15}s`, maxDuration: '20m',
      gracefulStop: '15s', exec: 'ausencia',
    },
  },
  thresholds,
  summaryTrendStats: ['count', 'avg', 'med', 'p(95)', 'p(99)', 'max'],
  maxRedirects: 0,
  setupTimeout: '2m',
};

function params(sessao, nome) {
  return {
    cookies: { setupflow_session: sessao }, timeout: '10s', redirects: 0,
    tags: { name: 'consulta_sequencia_aprovada', fase: nome },
    responseCallback: http.expectedStatuses(nome === 'ausencia' ? 404 : 200),
  };
}

export function setup() {
  const sessoes = [];
  for (const conta of massa.contas) {
    const resposta = http.post(`${api}/api/auth/login`, JSON.stringify({
      email: conta.email, password: __ENV.DRIVER08_PASSWORD,
    }), { headers: { 'Content-Type': 'application/json' }, timeout: '10s', tags: { fase: 'login' } });
    const cookie = resposta.cookies.setupflow_session?.[0]?.value;
    if (resposta.status !== 200 || !cookie) exec.test.abort(`Falha no login de preparo: HTTP ${resposta.status}`);
    sessoes.push(cookie);
  }
  // Nenhum cookie da última conta deve substituir a sessão exclusiva de cada VU.
  http.cookieJar().clear(api);
  return sessoes;
}

export function teardown(sessoes) {
  let falhas = 0;
  for (const sessao of sessoes || []) {
    const resposta = http.post(`${api}/api/auth/logout`, null, {
      ...params(sessao, 'encerramento'), responseCallback: http.expectedStatuses(204),
    });
    if (resposta.status !== 204) falhas += 1;
  }
  falhasEncerramento.add(falhas);
  if (falhas) console.error(`Driver08: falha ao encerrar ${falhas} sessões; revogue-as no banco de teste.`);
}

function validarPagina(corpo, pagina) {
  const esperados = massa.itens_esperados.slice((pagina - 1) * 50, pagina * 50);
  return corpo.id_aprovacao === massa.aprovacao_id && corpo.pagina === pagina &&
    corpo.tamanho_pagina === 50 && corpo.total === 500 && corpo.total_paginas === 10 &&
    Array.isArray(corpo.itens) && corpo.itens.length === 50 &&
    esperados.every((esperado, i) => Object.keys(esperado).every(chave => corpo.itens[i][chave] === esperado[chave]));
}

function consultar(sessoes, nome, id, pagina) {
  const inicio = Date.now();
  // O relógio abrange o envio até o recebimento completo, inclusive conexão e timeout.
  const resposta = http.get(`${api}/api/planejamentos/aprovacoes/${id}/itens?pagina=${pagina}&tamanho_pagina=50`,
    params(sessoes[(exec.vu.idInTest - 1) % 30], nome));
  const duracao = Date.now() - inicio;
  const tecnico = resposta.status === 0 || resposta.status >= 500 ||
    resposta.status === 408 || resposta.status === 429;
  let valido = false;
  try {
    const corpo = resposta.json();
    valido = nome === 'ausencia'
      ? resposta.status === 404 && corpo.detail === 'Planejamento aprovado não encontrado.'
      : resposta.status === 200 && validarPagina(corpo, pagina);
  } catch { /* JSON ausente ou inválido reprova a resposta. */ }
  if (nome === 'aquecimento') return;
  const m = metricas[nome];
  m.tempo.add(duracao);
  m.solicitacoes.add(1);
  m.validas.add(valido ? 1 : 0);
  m.erros.add(tecnico);
  m.conteudo.add(!tecnico && !valido);
  if (!valido) console.error(`Driver08 fase=${nome} pagina=${pagina} status=${resposta.status} erro=${resposta.error_code || 0}`);
}

export function carga(sessoes) {
  const decorrido = Date.now() - exec.scenario.startTime;
  const nome = decorrido < 60000 ? 'aquecimento' : 'carga';
  // Não inicia novas consultas durante a janela de graça; termina as já iniciadas.
  if (decorrido >= (60 + medicaoSegundos) * 1000) return;
  const pagina = ((exec.vu.iterationInScenario + exec.vu.idInTest - 1) % 10) + 1;
  consultar(sessoes, nome, massa.aprovacao_id, pagina);
  sleep(1);
}

export function ausencia(sessoes) {
  consultar(sessoes, 'ausencia', massa.ausente_id, 1);
  sleep(1);
}

function metricasParaAuditoria(origem) {
  const nomes = [...Object.keys(thresholds), 'http_req_duration', 'http_req_failed', 'http_reqs',
    'iterations', 'iteration_duration', 'vus', 'vus_max', 'data_sent', 'data_received'];
  const campos = ['count', 'rate', 'avg', 'med', 'min', 'max', 'value', 'passes', 'fails', 'p(95)', 'p(99)'];
  const auditoria = {};
  for (const nome of nomes) {
    const metrica = origem[nome];
    if (!metrica) continue;
    auditoria[nome] = {
      type: ['counter', 'rate', 'trend', 'gauge'].includes(metrica.type) ? metrica.type : undefined,
      contains: ['default', 'time', 'data'].includes(metrica.contains) ? metrica.contains : undefined,
      values: Object.fromEntries(campos.filter(campo => Number.isFinite(metrica.values?.[campo]))
        .map(campo => [campo, metrica.values[campo]])),
      thresholds: Object.fromEntries((thresholds[nome] || []).map(expressao =>
        [expressao, { ok: metrica.thresholds?.[expressao]?.ok === true }])),
    };
  }
  return auditoria;
}

export function handleSummary(data) {
  const resultados = {};
  for (const nome of ['carga', 'ausencia']) {
    const valor = sufixo => data.metrics[`driver08_${nome}_${sufixo}`]?.values || {};
    resultados[nome] = {
      solicitacoes: valor('solicitacoes').count || 0, consultas_validas: valor('validas').count || 0,
      p95_ms: valor('ms')['p(95)'] ?? null, p99_ms: valor('ms')['p(99)'] ?? null,
      erros_tecnicos_taxa: valor('erros_tecnicos').rate ?? null,
      respostas_incorretas_taxa: valor('respostas_incorretas').rate ?? null,
    };
  }
  const atendeu = resultados.carga.consultas_validas >= 1000 &&
    resultados.ausencia.consultas_validas === 100 && Object.entries(thresholds).every(([nome, expressoes]) =>
      expressoes.every(expressao => data.metrics[nome]?.thresholds?.[expressao]?.ok === true));
  const resumo = {
    driver: 'Driver08', atendeu_thresholds: atendeu, aquecimento_segundos: 60,
    medicao_segundos: medicaoSegundos, usuarios_simultaneos: 30, pausa_segundos: 1,
    timeout_segundos: 10, tamanho_pagina: 50, massa_criada_em: massa.criado_em,
    duracao_total_ms: data.state.testRunDurationMs, resultados,
    prolongar_medicao: resultados.carga.consultas_validas < 1000,
    // Nunca serializar data inteiro: setup_data contém as credenciais retornadas por setup().
    k6: {
      metrics: metricasParaAuditoria(data.metrics),
      state: { testRunDurationMs: data.state.testRunDurationMs },
    },
  };
  const saida = JSON.stringify(resumo, null, 2) + '\n';
  return { [__ENV.DRIVER08_SUMMARY || 'driver08-resultados.json']: saida, stdout: saida };
}
