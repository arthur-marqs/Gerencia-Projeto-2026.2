// Testa a contabilidade e a validação do roteiro sem depender de um servidor lento.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');

function executar(resposta, ausencia = false, inicio = 61000) {
  const registros = {};
  class Metrica {
    constructor(nome) { this.nome = nome; registros[nome] = []; }
    add(valor) { registros[this.nome].push(Number(valor)); }
  }
  const massa = {
    ordens: 10000, ordens_aprovadas: 500, tamanho_pagina: 50, aprovacao_id: 'aprovada',
    ausente_id: 'ausente', contas: Array.from({ length: 30 }, (_, i) => ({ email: `${i}@example.com` })),
    itens_esperados: Array.from({ length: 500 }, (_, i) => ({
      ordem_id: `ordem-${i}`, codigo_ordem: `OP-${500 - i}`, posicao: i + 1,
      maquina_id: null, codigo_maquina: null, status_ordem: 'PENDENTE', iniciado_em: null, concluido_em: null,
    })),
  };
  const pagina = { id_aprovacao: 'aprovada', pagina: 1, tamanho_pagina: 50,
    total: 500, total_paginas: 10, itens: massa.itens_esperados.slice(0, 50) };
  let tempo = inicio;
  const origem = readFileSync(join(__dirname, 'driver08.js'), 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
  const contexto = vm.createContext({
    __ENV: { DRIVER08_API: 'http://homologacao', DRIVER08_PASSWORD: 'fixture' },
    open: () => JSON.stringify(massa), Counter: Metrica, Rate: Metrica, Trend: Metrica,
    sleep: () => {}, console: { error: () => {} }, Date: { now: () => tempo },
    exec: { vu: { idInTest: 1, iterationInScenario: 0 }, scenario: { startTime: 0 } },
    http: { expectedStatuses: () => null, get: () => {
      tempo += 10000;
      const r = resposta(pagina);
      return { error_code: 0, ...r, json: () => r.corpo };
    } },
  });
  vm.runInContext(origem + `\n${ausencia ? 'ausencia' : 'carga'}(['sessao']);`, contexto);
  return { registros, contexto };
}

function consultar(resposta, ausencia = false, inicio = 61000) {
  return executar(resposta, ausencia, inicio).registros;
}

test('aceita somente a página completa e contabiliza uma solicitação válida', () => {
  const m = consultar(p => ({ status: 200, corpo: p }));
  assert.deepEqual(m.driver08_carga_validas, [1]);
  assert.deepEqual(m.driver08_carga_erros_tecnicos, [0]);
  assert.deepEqual(m.driver08_carga_solicitacoes, [1]);
});

for (const alterar of [p => ({ ...p, itens: [] }), p => ({ ...p, total: 0 }),
  p => ({ ...p, itens: [...p.itens].reverse() }),
  p => ({ ...p, itens: p.itens.map(i => ({ ...i, codigo_ordem: 'incorreto' })) })]) {
  test('reprova resposta rápida com conteúdo vazio, metadados ou ordens incorretas', () => {
    const m = consultar(p => ({ status: 200, corpo: alterar(p) }));
    assert.deepEqual(m.driver08_carga_validas, [0]);
    assert.deepEqual(m.driver08_carga_respostas_incorretas, [1]);
  });
}

for (const status of [0, 408, 429, 500, 502, 503, 504]) {
  test(`inclui falha ${status} no denominador e na distribuição de latência`, () => {
    const m = consultar(() => ({ status, corpo: null }));
    assert.deepEqual(m.driver08_carga_solicitacoes, [1]);
    assert.deepEqual(m.driver08_carga_erros_tecnicos, [1]);
    assert.deepEqual(m.driver08_carga_validas, [0]);
    assert.deepEqual(m.driver08_carga_ms, [10000]);
  });
}

test('404 documentado representa ausência válida, inclusive com error_code HTTP do k6', () => {
  const m = consultar(() => ({ status: 404, error_code: 1404,
    corpo: { detail: 'Planejamento aprovado não encontrado.' } }), true);
  assert.deepEqual(m.driver08_ausencia_validas, [1]);
  assert.deepEqual(m.driver08_ausencia_erros_tecnicos, [0]);
  assert.deepEqual(m.driver08_ausencia_respostas_incorretas, [0]);
});

test('exclui do período medido a consulta iniciada no aquecimento, mesmo terminando depois', () => {
  const m = consultar(p => ({ status: 200, corpo: p }), false, 59999);
  assert.deepEqual(m.driver08_carga_solicitacoes, []);
  assert.deepEqual(m.driver08_carga_ms, []);
});

test('401 reprova o ensaio como resposta inesperada e entra no total de solicitações', () => {
  const m = consultar(() => ({ status: 401, corpo: { detail: 'Sessão expirada.' } }));
  assert.deepEqual(m.driver08_carga_solicitacoes, [1]);
  assert.deepEqual(m.driver08_carga_erros_tecnicos, [0]);
  assert.deepEqual(m.driver08_carga_respostas_incorretas, [1]);
});

test('resumo publicado e stdout omitem setup e campos desconhecidos, inclusive dentro das métricas', () => {
  const { contexto } = executar(p => ({ status: 200, corpo: p }));
  const segredo = 'CREDENCIAL_SINTETICA_QUE_NAO_PODE_SER_PUBLICADA';
  contexto.dadosTeste = {
    setup_data: [segredo], options: { cookies: segredo }, desconhecido: segredo,
    state: { testRunDurationMs: 476000, cookie: segredo },
    metrics: {
      driver08_carga_validas: { type: 'counter', contains: 'default',
        values: { count: 1200, password: segredo }, setup_data: segredo },
      driver08_ausencia_validas: { values: { count: 100 } },
      driver08_carga_ms: { type: 'trend', contains: 'time',
        values: { 'p(95)': 41, 'p(99)': 69, max: 90 },
        thresholds: { 'p(95)<=2000': { ok: true, cookie: segredo } } },
      cookie_desconhecido: { values: { value: segredo } },
    },
  };
  const saidas = vm.runInContext('handleSummary(dadosTeste)', contexto);
  assert.equal(saidas.stdout, saidas['driver08-resultados.json']);
  assert.ok(!saidas.stdout.includes(segredo));
  assert.ok(!saidas.stdout.includes('setup_data'));
  const resumo = JSON.parse(saidas.stdout);
  assert.equal(resumo.resultados.carga.consultas_validas, 1200);
  assert.equal(resumo.resultados.carga.p95_ms, 41);
  assert.equal(resumo.resultados.carga.p99_ms, 69);
  assert.equal(resumo.k6.metrics.driver08_carga_ms.values.max, 90);
  assert.equal(resumo.k6.metrics.driver08_carga_ms.thresholds['p(95)<=2000'].ok, true);
  assert.equal(resumo.k6.state.testRunDurationMs, 476000);
  assert.equal(resumo.atendeu_thresholds, false); // Threshold ausente não representa aprovação.
});

test('teardown encerra todas as sessões fora das métricas da carga e registra falhas de limpeza', () => {
  const { contexto, registros } = executar(p => ({ status: 200, corpo: p }));
  const chamadas = [];
  contexto.http.post = (url, body, params) => {
    chamadas.push({ url, body, params });
    return { status: chamadas.length === 2 ? 503 : 204 };
  };
  vm.runInContext("teardown(['sintetica-1', 'sintetica-2', 'sintetica-3'])", contexto);
  assert.equal(chamadas.length, 3);
  assert.ok(chamadas.every(c => c.url.endsWith('/api/auth/logout')));
  assert.equal(chamadas[0].params.cookies.setupflow_session, 'sintetica-1');
  assert.deepEqual(registros.driver08_encerramento_falhas, [1]);
  assert.deepEqual(registros.driver08_carga_solicitacoes, [1]);
});
