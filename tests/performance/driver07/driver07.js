import http from 'k6/http';
import exec from 'k6/execution';
import { Counter, Rate, Trend } from 'k6/metrics';

const api = (__ENV.DRIVER07_API || '').replace(/\/$/, '');
const caminhoMassa = __ENV.DRIVER07_MASSA || '';
const senha = __ENV.DRIVER07_PASSWORD || '';

if (!/^https?:\/\//.test(api) || !caminhoMassa || !senha) {
  throw new Error(
    'Configure DRIVER07_API, DRIVER07_MASSA e DRIVER07_PASSWORD.'
  );
}

const massa = JSON.parse(open(caminhoMassa));
const TOTAL_EXECUCOES = 30;
const TEMPO_LIMITE_MS = 5000;
const TEMPO_MAXIMO_MS = 10000;
const TIMEOUT_REQUISICAO = '10s';

function validarMassa() {
  if (
    massa.driver !== 'Driver07' ||
    massa.ordens !== 100 ||
    massa.produtos !== 10 ||
    massa.familias !== 2 ||
    massa.maquinas !== 2 ||
    massa.ordens_ids?.length !== 100 ||
    massa.ordens_esperadas?.length !== 100 ||
    massa.produtos_dados?.length !== 10 ||
    massa.familias_dados?.length !== 2 ||
    massa.maquinas_dados?.length !== 2 ||
    massa.setups?.length !== 2 ||
    !massa.conta?.email
  ) {
    throw new Error('Manifesto incompatível com o protocolo Driver07.');
  }

  const idsOrdens = new Set(massa.ordens_ids);
  if (idsOrdens.size !== 100) {
    throw new Error('O manifesto contém IDs de ordens duplicados.');
  }

  const familiasPorCodigo = new Map(
    massa.familias_dados.map(f => [f.codigo, f.id])
  );

  const familiasPorId = new Set(familiasPorCodigo.values());
  const maquinasIds = new Set(
    massa.maquinas_dados.map(m => m.id_maquina)
  );

  if (familiasPorId.size !== 2 || maquinasIds.size !== 2) {
    throw new Error('Famílias ou máquinas duplicadas no manifesto.');
  }

  const produtosPorFamilia = new Map();
  for (const produto of massa.produtos_dados) {
    if (!familiasPorId.has(produto.family_id)) {
      throw new Error('Produto vinculado a família inexistente.');
    }
    produtosPorFamilia.set(
      produto.family_id,
      (produtosPorFamilia.get(produto.family_id) || 0) + 1
    );
  }

  if ([...produtosPorFamilia.values()].some(total => total !== 5)) {
    throw new Error('Esperados cinco produtos por família.');
  }

  const ordemEsperada = new Map();
  massa.ordens_esperadas.forEach((ordem, indice) => {
    if (
      !idsOrdens.has(ordem.ordem_id) ||
      ordemEsperada.has(ordem.ordem_id) ||
      !familiasPorId.has(ordem.familia_id)
    ) {
      throw new Error('Associação inválida no manifesto de ordens.');
    }

    ordemEsperada.set(ordem.ordem_id, {
      familia_id: ordem.familia_id,
      posicao_original: indice + 1,
    });
  });

  if (ordemEsperada.size !== 100) {
    throw new Error('O manifesto não contém as 100 ordens esperadas.');
  }

  const setupsPorPar = new Map();
  for (const setup of massa.setups) {
    const origem = familiasPorCodigo.get(setup.origem);
    const destino = familiasPorCodigo.get(setup.destino);

    if (!origem || !destino || origem === destino) {
      throw new Error('Par de setup inválido no manifesto.');
    }

    setupsPorPar.set(
      `${origem}|${destino}`,
      setup.tempo_setup_minutos
    );
  }

  const familiaA = familiasPorCodigo.get('FAM-A');
  const familiaB = familiasPorCodigo.get('FAM-B');

  if (
    setupsPorPar.get(`${familiaA}|${familiaB}`) !== 8 ||
    setupsPorPar.get(`${familiaB}|${familiaA}`) !== 13
  ) {
    throw new Error('Os tempos direcionais de setup não correspondem ao protocolo.');
  }

  return {
    ordemEsperada,
    maquinasIds,
    setupsPorPar,
  };
}

const validacaoMassa = validarMassa();
const idsSugestoes = new Set();

const metricas = {
  tempo: new Trend('driver07_tempo_ms', true),
  execucoes: new Counter('driver07_execucoes'),
  validas: new Counter('driver07_validas'),
  ate5s: new Counter('driver07_ate_5s'),
  acima10s: new Counter('driver07_acima_10s'),
  idsDistintos: new Counter('driver07_ids_distintos'),
  errosTecnicos: new Rate('driver07_erros_tecnicos'),
  respostasInvalidas: new Rate('driver07_respostas_invalidas'),
  falhasEncerramento: new Rate('driver07_falhas_encerramento'),
};

const thresholds = {
  // Critérios de desempenho definidos na SC-54.
  driver07_execucoes: ['count==30'],
  driver07_validas: ['count==30'],
  driver07_ids_distintos: ['count==30'],

  // Pelo menos 29 das 30 execuções devem ocorrer em até 5 segundos.
  driver07_ate_5s: ['count>=29'],

  // Nenhuma execução pode ultrapassar 10 segundos.
  driver07_acima_10s: ['count==0'],

  // Critérios de integridade e encerramento.
  driver07_erros_tecnicos: ['rate==0'],
  driver07_respostas_invalidas: ['rate==0'],
  driver07_falhas_encerramento: ['rate==0'],
};

export const options = {
  scenarios: {
    geracao: {
      executor: 'shared-iterations',
      vus: 1,
      iterations: TOTAL_EXECUCOES,
      maxDuration: '7m',
      gracefulStop: '15s',
      exec: 'gerar',
    },
  },
  thresholds,
  summaryTrendStats: ['count', 'avg', 'med', 'min', 'max', 'p(90)', 'p(95)', 'p(99)'],
  maxRedirects: 0,
  setupTimeout: '1m',
  teardownTimeout: '1m',
};

function parametros(sessao, numeroExecucao) {
  return {
    headers: {
      'Content-Type': 'application/json',
    },
    cookies: {
      setupflow_session: sessao,
    },
    timeout: TIMEOUT_REQUISICAO,
    redirects: 0,
    tags: {
      name: 'gerar_sequencia_sugerida',
      fase: 'medicao',
      execucao: String(numeroExecucao),
    },
    responseCallback: http.expectedStatuses(201),
  };
}

function validarResposta(corpo, usuarioId) {
  if (!corpo || typeof corpo !== 'object') {
    return { valido: false, motivo: 'Corpo da resposta inválido.' };
  }

  if (
    typeof corpo.id_sugestao !== 'string' ||
    corpo.id_sugestao.length === 0 ||
    idsSugestoes.has(corpo.id_sugestao)
  ) {
    return { valido: false, motivo: 'ID de sugestão ausente ou repetido.' };
  }

  if (
    corpo.criado_por !== usuarioId ||
    corpo.planejamento_id !== null ||
    corpo.geracao !== null ||
    !Number.isFinite(Date.parse(corpo.criado_em))
  ) {
    return { valido: false, motivo: 'Metadados da sugestão inválidos.' };
  }

  if (
    !Number.isInteger(corpo.tempo_setup_original_minutos) ||
    corpo.tempo_setup_original_minutos < 0 ||
    !Number.isInteger(corpo.tempo_setup_total_minutos) ||
    corpo.tempo_setup_total_minutos < 0
  ) {
    return { valido: false, motivo: 'Indicadores de setup inválidos.' };
  }

  if (!Array.isArray(corpo.itens) || corpo.itens.length !== 100) {
    return { valido: false, motivo: 'A resposta não contém 100 itens.' };
  }

  const ordensEncontradas = new Set();
  const posicoesEncontradas = new Set();
  const itensPorMaquina = new Map();
  let somaSetups = 0;

  for (const item of corpo.itens) {
    if (
      !item ||
      !validacaoMassa.ordemEsperada.has(item.ordem_id) ||
      ordensEncontradas.has(item.ordem_id)
    ) {
      return { valido: false, motivo: 'Ordem ausente, desconhecida ou duplicada.' };
    }

    const esperada = validacaoMassa.ordemEsperada.get(item.ordem_id);

    if (
      !Number.isInteger(item.posicao) ||
      item.posicao < 1 ||
      item.posicao > 100 ||
      posicoesEncontradas.has(item.posicao) ||
      item.posicao_original !== esperada.posicao_original
    ) {
      return { valido: false, motivo: 'Posição de ordem inválida.' };
    }

    if (
      !validacaoMassa.maquinasIds.has(item.maquina_id) ||
      !Number.isInteger(item.setup_minutos) ||
      item.setup_minutos < 0
    ) {
      return { valido: false, motivo: 'Máquina ou setup inválido.' };
    }

    ordensEncontradas.add(item.ordem_id);
    posicoesEncontradas.add(item.posicao);
    somaSetups += item.setup_minutos;

    if (!itensPorMaquina.has(item.maquina_id)) {
      itensPorMaquina.set(item.maquina_id, []);
    }

    itensPorMaquina.get(item.maquina_id).push({
      item,
      familia_id: esperada.familia_id,
    });
  }

  if (
    ordensEncontradas.size !== 100 ||
    posicoesEncontradas.size !== 100
  ) {
    return { valido: false, motivo: 'A sequência não contém 100 ordens e posições únicas.' };
  }
  // Exige exatamente 50 ordens em cada uma das duas máquinas.
  for (const maquinaId of validacaoMassa.maquinasIds) {
    const total = itensPorMaquina.get(maquinaId)?.length || 0;

    if (total !== 50) {
      return {
        valido: false,
        motivo: `Distribuição inválida na máquina ${maquinaId}: esperadas 50 ordens, recebidas ${total}.`,
      };
    }
  }

  // Confere o setup de cada transição dentro da máquina correspondente.
  for (const itens of itensPorMaquina.values()) {
    itens.sort((a, b) => a.item.posicao - b.item.posicao);

    let familiaAnterior = null;

    for (const atual of itens) {
      let setupEsperado = 0;

      if (familiaAnterior !== null && familiaAnterior !== atual.familia_id) {
        const chave = `${familiaAnterior}|${atual.familia_id}`;
        setupEsperado = validacaoMassa.setupsPorPar.get(chave);

        if (!Number.isInteger(setupEsperado)) {
          return { valido: false, motivo: 'Transição de família sem setup cadastrado.' };
        }
      }

      if (atual.item.setup_minutos !== setupEsperado) {
        return { valido: false, motivo: 'Setup retornado não corresponde à transição.' };
      }

      familiaAnterior = atual.familia_id;
    }
  }

  if (somaSetups !== corpo.tempo_setup_total_minutos) {
    return { valido: false, motivo: 'Total de setup diverge da soma dos itens.' };
  }

  idsSugestoes.add(corpo.id_sugestao);
  return { valido: true };
}

export function setup() {
  const resposta = http.post(
    `${api}/api/auth/login`,
    JSON.stringify({
      email: massa.conta.email,
      password: senha,
    }),
    {
      headers: { 'Content-Type': 'application/json' },
      timeout: TIMEOUT_REQUISICAO,
      redirects: 0,
      tags: { fase: 'autenticacao' },
      responseCallback: http.expectedStatuses(200),
    }
  );

  let corpo = null;
  try {
    corpo = resposta.json();
  } catch {
    // O login será abortado se não retornar JSON válido.
  }

  const sessao = resposta.cookies.setupflow_session?.[0]?.value;
  const usuario = corpo?.usuario;

  if (
    resposta.status !== 200 ||
    !sessao ||
    !usuario?.id ||
    usuario.email !== massa.conta.email ||
    !Array.isArray(usuario.perfis) ||
    !usuario.perfis.includes('PLANEJADOR')
  ) {
    exec.test.abort(`Falha na autenticação de preparo: HTTP ${resposta.status}.`);
  }

  // A sessão será enviada explicitamente em cada chamada medida.
  http.cookieJar().clear(api);

  return {
    sessao,
    usuarioId: usuario.id,
  };
}

export function gerar(contexto) {
  const numeroExecucao = exec.vu.iterationInScenario + 1;



  // Uma única chamada por iteração. Não há lógica de repetição.
  const resposta = http.post(
    `${api}/api/planejamentos/sugestoes`,
    JSON.stringify({
      ordens_ids: massa.ordens_ids,
    }),
    parametros(contexto.sessao, numeroExecucao)
  );

  const duracao = resposta.timings.duration;

  let valido = false;
  let motivo = 'HTTP diferente de 201.';

  if (resposta.status === 201) {
    try {
      const resultado = validarResposta(
        resposta.json(),
        contexto.usuarioId
      );
      valido = resultado.valido;
      motivo = resultado.motivo || '';
    } catch {
      motivo = 'Resposta JSON inválida.';
    }
  }

  const tecnico =
    resposta.status === 0 ||
    resposta.status === 408 ||
    resposta.status === 429 ||
    resposta.status >= 500;

  metricas.tempo.add(duracao);
  metricas.execucoes.add(1);
  metricas.validas.add(valido ? 1 : 0);
  metricas.ate5s.add(valido && duracao <= TEMPO_LIMITE_MS ? 1 : 0);
  metricas.acima10s.add(duracao > TEMPO_MAXIMO_MS ? 1 : 0);
  metricas.idsDistintos.add(valido ? 1 : 0);
  metricas.errosTecnicos.add(tecnico);
  metricas.respostasInvalidas.add(!valido);

  if (!valido) {
    console.error(
      `Driver07 execução ${numeroExecucao}: HTTP ${resposta.status}, ` +
      `${duracao} ms. ${motivo}`
    );
  }
}

export function teardown(contexto) {
  if (!contexto?.sessao) {
    metricas.falhasEncerramento.add(true);
    return;
  }

  const resposta = http.post(
    `${api}/api/auth/logout`,
    null,
    {
      cookies: {
        setupflow_session: contexto.sessao,
      },
      timeout: TIMEOUT_REQUISICAO,
      redirects: 0,
      tags: { fase: 'encerramento' },
      responseCallback: http.expectedStatuses(204),
    }
  );

  const falhou = resposta.status !== 204;
  metricas.falhasEncerramento.add(falhou);

  if (falhou) {
    console.error(
      `Driver07: falha ao encerrar sessão. HTTP ${resposta.status}.`
    );
  }
}

function valoresMetrica(data, nome) {
  return data.metrics[nome]?.values || {};
}

function thresholdsAtendidos(data) {
  return Object.entries(thresholds).every(([nome, expressoes]) =>
    expressoes.every(expressao =>
      data.metrics[nome]?.thresholds?.[expressao]?.ok === true
    )
  );
}

export function handleSummary(data) {
  const tempo = valoresMetrica(data, 'driver07_tempo_ms');

  const resultados = {
    execucoes: valoresMetrica(data, 'driver07_execucoes').count || 0,
    solicitacoes_validas: valoresMetrica(data, 'driver07_validas').count || 0,
    ate_5_segundos: valoresMetrica(data, 'driver07_ate_5s').count || 0,
    acima_10_segundos: valoresMetrica(data, 'driver07_acima_10s').count || 0,
    ids_distintos: valoresMetrica(data, 'driver07_ids_distintos').count || 0,
    tempo_ms: {
      amostras: tempo.count || 0,
      minimo: tempo.min ?? null,
      medio: tempo.avg ?? null,
      mediana: tempo.med ?? null,
      p90: tempo['p(90)'] ?? null,
      p95: tempo['p(95)'] ?? null,
      p99: tempo['p(99)'] ?? null,
      maximo: tempo.max ?? null,
    },
    erros_tecnicos_taxa:
      valoresMetrica(data, 'driver07_erros_tecnicos').rate ?? null,
    respostas_invalidas_taxa:
      valoresMetrica(data, 'driver07_respostas_invalidas').rate ?? null,
    falhas_encerramento_taxa:
      valoresMetrica(data, 'driver07_falhas_encerramento').rate ?? null,
  };

  const resumo = {
    driver: 'Driver07',
    atendeu_thresholds: thresholdsAtendidos(data),
    meta_desempenho_oficial_definida: false,
    aprovacao_formal: false,
    observacao_criterio: 'A validação técnica não representa aprovação formal de desempenho; a meta oficial do Driver07 ainda precisa ser confirmada.',
    protocolo: {
      execucoes_planejadas: TOTAL_EXECUCOES,
      usuarios_virtuais: 1,
      sequencial: true,
      tentativas_por_execucao: 1,
      timeout_requisicao_ms: 10000,
      referencia_observacional_5s_ms: TEMPO_LIMITE_MS,
      referencia_observacional_10s_ms: TEMPO_MAXIMO_MS,
      ordens_por_execucao: 100,
      produtos: 10,
      familias: 2,
      maquinas: 2,
    },
    massa_criada_em: massa.criado_em,
    duracao_total_ms: data.state.testRunDurationMs,
    resultados,
    thresholds: Object.fromEntries(
      Object.entries(thresholds).map(([nome, expressoes]) => [
        nome,
        Object.fromEntries(
          expressoes.map(expressao => [
            expressao,
            data.metrics[nome]?.thresholds?.[expressao]?.ok === true,
          ])
        ),
      ])
    ),
  };

  const saida = JSON.stringify(resumo, null, 2) + '\n';

  return {
    [__ENV.DRIVER07_SUMMARY || 'driver07-resultados.json']: saida,
    stdout: saida,
  };
}
