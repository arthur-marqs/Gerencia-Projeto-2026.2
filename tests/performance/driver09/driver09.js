import http from 'k6/http';
import exec from 'k6/execution';
import { sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { MOTIVO, TEMPO_REAL, paginaValida, resumosValidos, ordemValida,
  interrupcaoValida, classificar } from './validacao.mjs';

const API = 'http://127.0.0.1:8019';
const massa = JSON.parse(open(__ENV.D09_MASSA));
const modo = __ENV.D09_MODO;
const smoke = modo === 'smoke';
const slot = Number(__ENV.D09_SMOKE_SLOT || 0);
const planejadores = massa.contas.filter(c => c.perfil === 'PLANEJADOR');
const operadores = massa.contas.filter(c => c.perfil === 'OPERADOR');
const contas = smoke ? [planejadores[0], operadores[0]] : [...planejadores, ...operadores];
const tamanho = massa.tamanho_pagina;
if (!['smoke', 'carga'].includes(modo) || massa.banco !== 'setupflow_driver09_test' ||
    planejadores.length !== 10 || operadores.length !== 10 || tamanho !== 50 ||
    !__ENV.D09_PASSWORD || !__ENV.D09_SUMMARY ||
    (smoke && (!Number.isInteger(slot) || slot < 0 || slot >= operadores[0].ordens_smoke.length))) {
  throw new Error('Configuração inválida do Driver09. Use run.py.');
}

const tempo = new Trend('driver09_tempo_ms', true);
const ate2s = new Rate('driver09_ate_2s');
const tentativas = new Counter('driver09_tentativas');
const validas = new Counter('driver09_validas');
const tecnicos = new Counter('driver09_erros_tecnicos');
const conflitos = new Counter('driver09_conflitos');
const incorretas = new Counter('driver09_incorretas');
const ciclos = new Counter('driver09_ciclos_validos');
const ciclosIniciados = new Counter('driver09_ciclos_iniciados');
const ciclosFinalizados = new Counter('driver09_ciclos_finalizados');
const falhasEncerramento = new Counter('driver09_falhas_logout');
const operacoes = ['resumos', 'sequencia', 'consultar_ordem', 'iniciar', 'interrupcao',
  'finalizar', 'tempo_real', 'conferir_sequencia', 'conferir_interrupcao'];
const thresholds = {
  driver09_tempo_ms: ['p(95)<=2000', 'max<=5000'],
  driver09_ate_2s: ['rate>=0.95'],
  driver09_tentativas: [smoke ? 'count==10' : 'count>=100'],
  driver09_erros_tecnicos: ['count==0'],
  driver09_conflitos: ['count==0'],
  driver09_incorretas: ['count==0'],
  driver09_falhas_logout: ['count==0'],
};
for (let i = 1; i <= contas.length; i++) thresholds[`driver09_ciclos_validos{vu:${i}}`] = ['count>=1'];
for (const op of operacoes) thresholds[`driver09_tentativas{operacao:${op}}`] = ['count>=1'];

export const options = {
  scenarios: {
    usuarios: smoke ? {
      executor: 'per-vu-iterations', vus: 2, iterations: 1, maxDuration: '1m', gracefulStop: '30s',
    } : {
      executor: 'constant-vus', vus: 20, duration: '180s', gracefulStop: '30s',
    },
  },
  thresholds,
  maxRedirects: 0,
  setupTimeout: '3m',
  teardownTimeout: '3m',
  summaryTrendStats: ['count', 'avg', 'med', 'min', 'p(95)', 'p(99)', 'max'],
  // Só métricas customizadas determinam o aceite; login/logout não entram.
  systemTags: ['status', 'method', 'name', 'scenario', 'error_code', 'expected_response'],
};

function params(sessao, nome, esperado, fase) {
  return {
    cookies: sessao ? { setupflow_session: { value: sessao, replace: true } } : {},
    headers: { 'Content-Type': 'application/json' },
    timeout: '10s', redirects: 0, tags: { name: nome, fase },
    responseCallback: http.expectedStatuses(esperado),
  };
}

function sair(sessao) {
  const resp = http.post(API + '/api/auth/logout', null, params(sessao, 'logout', 204, 'preparo'));
  return resp.status === 204;
}

export function setup() {
  const sessoes = [];
  for (const conta of contas) {
    const resp = http.post(API + '/api/auth/login', JSON.stringify({
      email: conta.email, password: __ENV.D09_PASSWORD,
    }), params(null, 'login', 200, 'preparo'));
    const cookie = resp.cookies.setupflow_session?.[0]?.value;
    let usuario;
    try { usuario = resp.json().usuario; } catch { /* resposta inválida */ }
    if (cookie) sessoes.push(cookie);
    if (resp.status !== 200 || !cookie || usuario?.id !== conta.usuario_id ||
        usuario.email !== conta.email || usuario.perfis?.length !== 1 || usuario.perfis[0] !== conta.perfil) {
      for (const s of sessoes) sair(s);
      exec.test.abort(`Falha na autenticação de preparo: HTTP ${resp.status}.`);
    }
    http.cookieJar().clear(API);
  }
  if (new Set(sessoes).size !== contas.length) {
    for (const s of sessoes) sair(s);
    exec.test.abort('Sessões não são individuais.');
  }
  return { sessoes };
}

export function teardown(dados) {
  let falhas = 0;
  for (const sessao of dados?.sessoes || []) {
    if (!sair(sessao)) falhas++;
  }
  falhasEncerramento.add(falhas);
}

function solicitar(sessao, perfil, op, metodo, rota, status, dados, validar) {
  const tags = { perfil, operacao: op, vu: String(exec.vu.idInTest) };
  const inicio = Date.now();
  const resp = http.request(metodo, API + rota, dados === null ? null : JSON.stringify(dados),
    params(sessao, op, status, 'medicao'));
  const ms = Date.now() - inicio;
  let corpo = null, correto = false;
  if (resp.status === status) {
    try { corpo = resp.json(); correto = Boolean(validar(corpo)); } catch { /* erro de conteúdo */ }
  }
  const resultado = classificar(resp.status, status, correto);
  tempo.add(ms, { ...tags, resultado });
  ate2s.add(ms <= 2000, tags);
  tentativas.add(1, tags);
  validas.add(resultado === 'valida' ? 1 : 0, tags);
  tecnicos.add(resultado === 'tecnico' ? 1 : 0, tags);
  conflitos.add(resultado === 'conflito' ? 1 : 0, tags);
  incorretas.add(resultado === 'incorreta' ? 1 : 0, tags);
  if (resultado !== 'valida') {
    // Nunca logar cabeçalhos, cookies, e-mail, corpo ou credenciais.
    console.error(`Driver09 ${op} vu=${tags.vu} HTTP=${resp.status} classificação=${resultado}`);
    return null;
  }
  return corpo;
}

function lerPagina(sessao, perfil, op, operador, ordem, estado = null, versao = null) {
  const pagina = Math.ceil(ordem.posicao / tamanho);
  const rota = `/api/planejamentos/aprovacoes/${operador.aprovacao_id}/itens?pagina=${pagina}&tamanho_pagina=${tamanho}`;
  return solicitar(sessao, perfil, op, 'GET', rota, 200, null, corpo => {
    if (!paginaValida(corpo, operador, pagina, tamanho)) return false;
    const item = corpo.itens.find(i => i.ordem_id === ordem.ordem_id);
    return Boolean(item) && (estado === null || item.status_ordem === estado) &&
      (versao === null || item.versao_tempo_real === versao) &&
      (versao !== 1 || Number(item.tempo_real_execucao_minutos) === TEMPO_REAL);
  });
}

function cicloPlanejador(sessao, conta, idx, iteracao) {
  const operador = operadores[idx % operadores.length];
  const ordem = operador.ordens_carga[iteracao % operador.ordens_carga.length];
  const perfil = conta.perfil;
  return Boolean(solicitar(sessao, perfil, 'resumos', 'GET',
    '/api/planejamentos/aprovacoes/resumos?pagina=1&tamanho_pagina=50', 200, null,
    c => resumosValidos(c, operadores, tamanho)) &&
    lerPagina(sessao, perfil, 'sequencia', operador, ordem) &&
    solicitar(sessao, perfil, 'consultar_ordem', 'GET', '/api/ordens-producao/' + ordem.ordem_id,
      200, null, c => ordemValida(c, ordem, null, null)));
}

function cicloOperador(sessao, conta, iteracao) {
  const ordem = smoke ? conta.ordens_smoke[slot] : conta.ordens_carga[iteracao];
  if (!ordem) exec.test.abort('Reserva de ordens esgotada. A medição fica incompleta.');
  const perfil = conta.perfil;
  const rota = '/api/ordens-producao/' + ordem.ordem_id;
  if (!lerPagina(sessao, perfil, 'sequencia', conta, ordem, 'PENDENTE', 0)) return false;
  if (!solicitar(sessao, perfil, 'iniciar', 'POST', rota + '/iniciar', 200, {
    programacao: { aprovacao_id: conta.aprovacao_id, posicao: ordem.posicao, maquina_id: conta.maquina_id },
  }, c => ordemValida(c, ordem, 'EM_EXECUCAO', 0))) return false;
  const pausa = solicitar(sessao, perfil, 'interrupcao', 'POST', rota + '/interrupcoes', 201,
    { motivo: MOTIVO }, c => interrupcaoValida(c, ordem));
  if (!pausa) return false;
  if (!solicitar(sessao, perfil, 'finalizar', 'POST', rota + '/finalizar', 200, null,
    c => ordemValida(c, ordem, 'CONCLUIDA', 0))) return false;
  if (!solicitar(sessao, perfil, 'tempo_real', 'PATCH', rota + '/tempo-real', 200,
    { tempo_real_execucao_minutos: TEMPO_REAL, versao_tempo_real: 0 },
    c => ordemValida(c, ordem, 'CONCLUIDA', 1))) return false;
  return Boolean(lerPagina(sessao, perfil, 'conferir_sequencia', conta, ordem, 'CONCLUIDA', 1) &&
    solicitar(sessao, perfil, 'conferir_interrupcao', 'GET', rota + '/interrupcoes', 200, null,
      c => Array.isArray(c) && c.length === 1 && c[0].id_interrupcao === pausa.id_interrupcao &&
        interrupcaoValida(c[0], ordem)));
}

export default function (dados) {
  const idx = exec.vu.idInTest - 1;
  const conta = contas[idx];
  const sessao = dados.sessoes[idx];
  if (!conta || !sessao) exec.test.abort('VU sem conta individual.');
  const tags = { perfil: conta.perfil, vu: String(idx + 1) };
  ciclosIniciados.add(1, tags);
  const valido = conta.perfil === 'PLANEJADOR'
    ? cicloPlanejador(sessao, conta, idx, exec.vu.iterationInScenario)
    : cicloOperador(sessao, conta, exec.vu.iterationInScenario);
  ciclos.add(valido ? 1 : 0, tags);
  ciclosFinalizados.add(1, tags);
  if (!smoke) sleep(1);
}

export function handleSummary(data) {
  const valor = nome => data.metrics[nome]?.values || {};
  const contagem = nome => valor(nome).count ?? 0;
  const metas = Object.fromEntries(Object.entries(thresholds).map(([nome, expressoes]) =>
    [nome, Object.fromEntries(expressoes.map(e => [e, data.metrics[nome]?.thresholds?.[e]?.ok === true]))]));
  const iniciados = contagem('driver09_ciclos_iniciados');
  const finalizados = contagem('driver09_ciclos_finalizados');
  const validos = contagem('driver09_ciclos_validos');
  const todasMetas = Object.values(metas).every(m => Object.values(m).every(Boolean));
  const resumo = {
    driver: 'SC-62', modo, vus_configurados: contas.length,
    duracao_medicao_s: smoke ? null : 180, duracao_total_ms: data.state.testRunDurationMs,
    tentativas: contagem('driver09_tentativas'), validas: contagem('driver09_validas'),
    p95_ms: valor('driver09_tempo_ms')['p(95)'] ?? null,
    max_ms: valor('driver09_tempo_ms').max ?? null,
    proporcao_ate_2s: valor('driver09_ate_2s').rate ?? null,
    erros_tecnicos: contagem('driver09_erros_tecnicos'), conflitos: contagem('driver09_conflitos'),
    incorretas: contagem('driver09_incorretas'), falhas_logout: contagem('driver09_falhas_logout'),
    ciclos_iniciados: iniciados, ciclos_finalizados: finalizados, ciclos_validos: validos,
    metas, atendeu_thresholds: todasMetas && iniciados > 0 && iniciados === finalizados && finalizados === validos &&
      contagem('driver09_tentativas') === contagem('driver09_validas'),
  };
  // data.setup_data contém cookies: exportar somente os campos numéricos e booleanos selecionados.
  const saida = JSON.stringify(resumo, null, 2) + '\n';
  return { [__ENV.D09_SUMMARY]: saida, stdout: saida };
}
