import test from 'node:test';
import assert from 'node:assert/strict';
import { classificar, estadoValido, paginaValida, ordemValida, interrupcaoValida, resumosValidos, MOTIVO } from './validacao.mjs';

const ordem = { ordem_id: 'op1', codigo: 'D09-1', posicao: 1 };
const op = { aprovacao_id: 'a1', maquina_id: 'm1', codigo_maquina: 'D09-M-01',
  total_ordens: 1, ordens_smoke: [], ordens_carga: [ordem] };
const pendente = { status_ordem: 'PENDENTE', iniciado_em: null, concluido_em: null };
const item = { ...pendente, ordem_id: 'op1', codigo_ordem: 'D09-1', posicao: 1,
  maquina_id: 'm1', codigo_maquina: 'D09-M-01', codigo_produto: 'D09-P',
  quantidade: '10.000', duracao_estimada_minutos: 30 };
const pagina = { id_aprovacao: 'a1', pagina: 1, tamanho_pagina: 50,
  total: 1, total_paginas: 1, itens: [item] };

test('separa falhas técnicas, conflitos, conteúdo incorreto e sucesso', () => {
  for (const status of [0, 408, 429, 500, 503]) assert.equal(classificar(status, 200, false), 'tecnico');
  assert.equal(classificar(409, 200, false), 'conflito');
  for (const status of [401, 403, 404, 422, 302]) assert.equal(classificar(status, 200, false), 'incorreta');
  assert.equal(classificar(200, 200, false), 'incorreta');
  assert.equal(classificar(200, 200, true), 'valida');
});
test('página confere identidade, máquina, posição, quantidade, total e estado', () => {
  assert.equal(paginaValida(pagina, op, 1, 50), true);
  for (const [chave, valor] of [['ordem_id','outra'], ['posicao',2], ['maquina_id','outra'],
    ['quantidade',0], ['status_ordem','CONCLUIDA']]) {
    assert.equal(paginaValida({...pagina, itens:[{...item, [chave]:valor}]}, op, 1, 50), false);
  }
  assert.equal(paginaValida({...pagina, total:2}, op, 1, 50), false);
});
test('resumos não aceitam aprovações duplicadas ou quantidade incorreta', () => {
  const corpo = { pagina:1, tamanho_pagina:50, total:1, total_paginas:1,
    itens:[{id_aprovacao:'a1', origem:'manual',total_ordens:1}] };
  assert.equal(resumosValidos(corpo,[op],50),true);
  assert.equal(resumosValidos({...corpo,itens:[]},[op],50),false);
});
test('conclusão exige horários válidos e tempo real exige versão e valor', () => {
  const inicio = '2026-01-01T00:00:00Z', fim = '2026-01-01T00:01:00Z';
  const c = { id_ordem:'op1', codigo:'D09-1', status:'CONCLUIDA', iniciado_em:inicio,
    concluido_em:fim, versao_tempo_real:1, tempo_real_execucao_minutos:'25.000' };
  assert.equal(ordemValida(c,ordem,'CONCLUIDA',1),true);
  assert.equal(ordemValida({...c,versao_tempo_real:0},ordem,'CONCLUIDA',1),false);
  assert.equal(ordemValida({...c,tempo_real_execucao_minutos:24},ordem,'CONCLUIDA',1),false);
  assert.equal(estadoValido({...c,concluido_em:'2025-12-31T00:00:00Z'},'CONCLUIDA'),false);
  assert.equal(interrupcaoValida({id_interrupcao:'i',ordem_id:'op1',motivo:MOTIVO,registrado_em:inicio},ordem),true);
  assert.equal(interrupcaoValida({id_interrupcao:'i',ordem_id:'outra',motivo:MOTIVO,registrado_em:inicio},ordem),false);
});
