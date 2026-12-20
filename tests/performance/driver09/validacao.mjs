// Valida o contrato da API sem expor corpos, cabeçalhos ou sessões.
export const MOTIVO = 'Interrupção sintética Driver09';
export const TEMPO_REAL = 25;
const estados = ['PENDENTE', 'EM_EXECUCAO', 'CONCLUIDA'];
const dataValida = valor => typeof valor === 'string' && Number.isFinite(Date.parse(valor));

export function estadoValido(ordem, estado) {
  if (!ordem || !estados.includes(estado)) return false;
  if (estado === 'PENDENTE') return ordem.iniciado_em === null && ordem.concluido_em === null;
  if (!dataValida(ordem.iniciado_em)) return false;
  return estado === 'EM_EXECUCAO' ? ordem.concluido_em === null :
    dataValida(ordem.concluido_em) && Date.parse(ordem.concluido_em) >= Date.parse(ordem.iniciado_em);
}

export function paginaValida(corpo, operador, pagina, tamanho) {
  const esperado = operador.ordens_smoke.concat(operador.ordens_carga)
    .slice((pagina - 1) * tamanho, pagina * tamanho);
  return corpo?.id_aprovacao === operador.aprovacao_id && corpo.pagina === pagina &&
    corpo.tamanho_pagina === tamanho && corpo.total === operador.total_ordens &&
    corpo.total_paginas === Math.ceil(operador.total_ordens / tamanho) &&
    Array.isArray(corpo.itens) && corpo.itens.length === esperado.length &&
    esperado.every((ordem, i) => {
      const item = corpo.itens[i];
      return item?.ordem_id === ordem.ordem_id && item.codigo_ordem === ordem.codigo &&
        item.posicao === ordem.posicao && item.maquina_id === operador.maquina_id &&
        item.codigo_maquina === operador.codigo_maquina && item.codigo_produto === 'D09-P' &&
        Number(item.quantidade) === 10 && item.duracao_estimada_minutos === 30 &&
        estadoValido(item, item.status_ordem);
    });
}

export function resumosValidos(corpo, operadores, tamanho) {
  return corpo?.pagina === 1 && corpo.tamanho_pagina === tamanho &&
    corpo.total === operadores.length && corpo.total_paginas === 1 &&
    Array.isArray(corpo.itens) && corpo.itens.length === operadores.length &&
    operadores.every(op => corpo.itens.some(i => i.id_aprovacao === op.aprovacao_id &&
      i.origem === 'manual' && i.total_ordens === op.total_ordens));
}

export function ordemValida(corpo, esperado, estado, versao) {
  return corpo?.id_ordem === esperado.ordem_id && corpo.codigo === esperado.codigo &&
    (estado === null || corpo.status === estado) && estadoValido(corpo, corpo.status) &&
    (versao === null || corpo.versao_tempo_real === versao) &&
    (versao !== 1 || Number(corpo.tempo_real_execucao_minutos) === TEMPO_REAL);
}

export function interrupcaoValida(corpo, ordem) {
  return corpo?.ordem_id === ordem.ordem_id && corpo.motivo === MOTIVO &&
    typeof corpo.id_interrupcao === 'string' && dataValida(corpo.registrado_em);
}

export function classificar(status, esperado, conteudoValido) {
  if (status === 0 || status === 408 || status === 429 || status >= 500) return 'tecnico';
  if (status === 409) return 'conflito';
  return status === esperado && conteudoValido ? 'valida' : 'incorreta';
}
