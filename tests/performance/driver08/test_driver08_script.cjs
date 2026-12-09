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
  return registros;
}

test('aceita somente a página completa e contabiliza uma solicitação válida', () => {
  const m = executar(p => ({ status: 200, corpo: p }));
  assert.deepEqual(m.driver08_carga_validas, [1]);
  assert.deepEqual(m.driver08_carga_erros_tecnicos, [0]);
  assert.deepEqual(m.driver08_carga_solicitacoes, [1]);
});

for (const alterar of [p => ({ ...p, itens: [] }), p => ({ ...p, total: 0 }),
  p => ({ ...p, itens: [...p.itens].reverse() }),
  p => ({ ...p, itens: p.itens.map(i => ({ ...i, codigo_ordem: 'incorreto' })) })]) {
  test('reprova resposta rápida com conteúdo vazio, metadados ou ordens incorretas', () => {
    const m = executar(p => ({ status: 200, corpo: alterar(p) }));
    assert.deepEqual(m.driver08_carga_validas, [0]);
    assert.deepEqual(m.driver08_carga_respostas_incorretas, [1]);
  });
}

for (const status of [0, 503]) {
  test(`inclui falha ${status} no denominador e na distribuição de latência`, () => {
    const m = executar(() => ({ status, corpo: null }));
    assert.deepEqual(m.driver08_carga_solicitacoes, [1]);
    assert.deepEqual(m.driver08_carga_erros_tecnicos, [1]);
    assert.deepEqual(m.driver08_carga_validas, [0]);
    assert.deepEqual(m.driver08_carga_ms, [10000]);
  });
}

test('404 documentado representa ausência válida, inclusive com error_code HTTP do k6', () => {
  const m = executar(() => ({ status: 404, error_code: 1404,
    corpo: { detail: 'Planejamento aprovado não encontrado.' } }), true);
  assert.deepEqual(m.driver08_ausencia_validas, [1]);
  assert.deepEqual(m.driver08_ausencia_erros_tecnicos, [0]);
  assert.deepEqual(m.driver08_ausencia_respostas_incorretas, [0]);
});

test('exclui do período medido a consulta iniciada no aquecimento, mesmo terminando depois', () => {
  const m = executar(p => ({ status: 200, corpo: p }), false, 59999);
  assert.deepEqual(m.driver08_carga_solicitacoes, []);
  assert.deepEqual(m.driver08_carga_ms, []);
});

test('401 reprova o ensaio como resposta inesperada e entra no total de solicitações', () => {
  const m = executar(() => ({ status: 401, corpo: { detail: 'Sessão expirada.' } }));
  assert.deepEqual(m.driver08_carga_solicitacoes, [1]);
  assert.deepEqual(m.driver08_carga_erros_tecnicos, [0]);
  assert.deepEqual(m.driver08_carga_respostas_incorretas, [1]);
});
