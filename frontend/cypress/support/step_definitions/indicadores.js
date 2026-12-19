import { After, Given, Then, When } from '@badeball/cypress-cucumber-preprocessor'

let massa
const api = caminho => `${Cypress.expose('apiBaseUrl')}${caminho}`
const campo = nome => cy.get(`[data-cy="indicadores-${nome}"]`)
const rotaIndicadores = { method: 'GET', pathname: '/api/indicadores' }

function login(perfil) {
  return cy.request({
    method: 'POST', url: api('/auth/login'), log: false,
    body: { email: massa.usuarios[perfil].email, password: 'SenhaE2E!2026' },
  }).its('status').should('equal', 200)
}

function preparar(modo, perfil = 'ana') {
  return cy.task('e2e:reset', modo, { log: false }).then(dados => {
    massa = dados
    return login(perfil)
  })
}

function post(caminho, body, status = 201) {
  return cy.request({ method: 'POST', url: api(caminho), body, log: false })
    .then(resposta => {
      expect(resposta.status, caminho).to.equal(status)
      return resposta.body
    })
}

function abrirMenu() {
  cy.get('[data-cy="menu-indicadores"]', { timeout: 30000 }).should('be.visible').click()
}

function aguardarConsulta() {
  return cy.wait('@us25Consulta').its('response.statusCode').should('equal', 200)
}

function abrirIndicadores() {
  cy.intercept(rotaIndicadores).as('us25Consulta')
  cy.visit('/')
  abrirMenu()
  aguardarConsulta()
  return campo('pagina').should('be.visible')
}

function conferirSetup(manual, sugerido, aprovado, diferenca, reducao) {
  campo('setup-manual').should('have.text', manual)
  campo('setup-sugerido').should('have.text', sugerido)
  campo('setup-aprovado').should('have.text', aprovado)
  campo('setup-diferenca').should('have.text', diferenca)
  return campo('setup-reducao').should('have.text', reducao)
}

function preencherDatas(inicio, fim) {
  campo('data-inicio').clear().type(inicio).should('have.value', inicio)
  campo('data-fim').clear().type(fim).should('have.value', fim)
}

After({ tags: '@US25' }, ({ pickle }) => {
  const nome = pickle.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')
  return cy.screenshot(`US25-${nome}`, { capture: 'viewport' })
})

function gerarAprovar(codigos, setupEsperado) {
  // Exercita as rotas reais de geração e aprovação, não injeta o retorno de indicadores.
  const ordens_ids = codigos.map(codigo => massa.ordens[codigo].id)
  const maquinas_por_ordem = Object.fromEntries(ordens_ids.map(id => [id, massa.maquinas.M01]))
  return post('/planejamentos', { nome: 'US25 - geração real', ordens_ids, maquinas_por_ordem })
    .then(plano => post('/planejamentos/sugestoes', { ordens_ids, planejamento_id: plano.id_planejamento }))
    .then(sugestao => {
      expect(sugestao.tempo_setup_total_minutos).to.equal(setupEsperado)
      return post('/planejamentos/aprovacoes', {
        origem: 'sugerida', origem_id: sugestao.id_sugestao,
        ordens_ids: sugestao.itens.map(item => item.ordem_id),
        comparacao_sugestao_id: sugestao.id_sugestao,
      }).then(aprovacao => { expect(aprovacao.status).to.equal('APROVADO') })
    })
}

function configurarMatrizUS25() {
  return post('/tempos-setup', {
    familia_origem_id: massa.familias.A, familia_destino_id: massa.familias.B, tempo_setup_minutos: 20,
  }).then(() => post('/tempos-setup', {
    familia_origem_id: massa.familias.B, familia_destino_id: massa.familias.A, tempo_setup_minutos: 30,
  }))
}

function aprovarManual(codigos) {
  const ordens_ids = codigos.map(codigo => massa.ordens[codigo].id)
  const maquinas_por_ordem = Object.fromEntries(ordens_ids.map(id => [id, massa.maquinas.M01]))
  return post('/planejamentos', { nome: 'US25 - aprovação direta', ordens_ids, maquinas_por_ordem })
    .then(plano => post('/planejamentos/aprovacoes', {
      origem: 'manual', origem_id: plano.id_planejamento, ordens_ids,
    }))
    .then(aprovacao => { expect(aprovacao.status).to.equal('APROVADO') })
}

Given('que o Planejador gerou e aprovou uma sequência para a US25', () => {
  return preparar('sugestao')
    .then(configurarMatrizUS25)
    .then(() => gerarAprovar(['OP01', 'OP02', 'OP03'], 20))
})

Given('que existe uma comparação legada válida para a US25', () => (
  preparar('indicadores-legado-valido').then(() => cy.request({
    url: api(`/planejamentos/${massa.planejamento_id}/comparacao`),
  })).then(({ status, body }) => {
    expect(status).to.equal(200)
    expect(body.setup).to.include({ manual_minutos: 50, sugerido_minutos: 20 })
  })
))

Given('que o Planejador aprovou diretamente uma sequência manual para a US25', () => (
  preparar('sugestao').then(configurarMatrizUS25)
    .then(() => aprovarManual(['OP01', 'OP02', 'OP03']))
))

Given('que o Planejador gerou uma sugestão sem setup manual e depois aprovou a fila manual para a US25', () => {
  let planoId
  return preparar('sugestao')
    .then(() => post('/maquinas', { codigo: 'M02', nome: 'Máquina M02' }))
    .then(maquina => cy.request({
      method: 'PUT', url: api(`/produtos/${massa.ordens.OP02.produto_id}/maquinas`),
      body: { maquinas_ids: [massa.maquinas.M01, maquina.id_maquina] }, log: false,
    })).then(resposta => {
      expect(resposta.status).to.equal(200)
      const ordens_ids = ['OP01', 'OP02', 'OP03'].map(codigo => massa.ordens[codigo].id)
      const maquinas_por_ordem = Object.fromEntries(ordens_ids.map(id => [id, massa.maquinas.M01]))
      return post('/planejamentos', { nome: 'US25 - manual sem setup na geração', ordens_ids, maquinas_por_ordem })
        .then(plano => {
          planoId = plano.id_planejamento
          return post('/planejamentos/sugestoes', { ordens_ids, planejamento_id: planoId })
        })
    })
    .then(sugestao => {
      expect(sugestao.tempo_setup_total_minutos).to.equal(0)
      return cy.request({ url: api('/indicadores') }).its('body.setup')
        .should('include', { manual_minutos: null, planejamentos_comparaveis: 0 })
    })
    .then(configurarMatrizUS25)
    .then(() => post('/planejamentos/aprovacoes', { origem: 'manual', origem_id: planoId }))
    .then(aprovacao => { expect(aprovacao.status).to.equal('APROVADO') })
})

Then('a US25 deve mostrar 50 minutos manuais e aprovados e zero sugerido sem comparação', () => {
  conferirSetup('50 min', '0 min', '50 min', 'Não disponível', 'Não disponível')
  campo('base-comparacao').should('contain.text', '0 de 1')
  campo('manuais-sem-sugestao').should('be.visible')
  campo('cobertura-parcial').should('be.visible')
  campo('comparacao-indisponivel').should('be.visible')
  campo('grafico-setup').should('not.exist')
})

Given('o Planejador aprovou outra sequência manual sem sugestão para a US25', () => (
  aprovarManual(['US25-DIRETA-1', 'US25-DIRETA-2', 'US25-DIRETA-3'])
))

Then('a US25 deve mostrar 50 minutos manuais e aprovados sem comparação', () => {
  conferirSetup('50 min', 'Não disponível', '50 min', 'Não disponível', 'Não disponível')
  campo('base-comparacao').should('contain.text', '0 de 0')
  campo('manuais-sem-sugestao').should('be.visible')
  campo('comparacao-indisponivel').should('be.visible')
  campo('grafico-setup').should('not.exist')
})

Then('a US25 deve mostrar o total manual de 100 minutos sem distorcer a comparação de 50 e 20 minutos', () => {
  conferirSetup('100 min', '20 min', '70 min', '30 min', '60%')
  campo('base-comparacao').should('contain.text', '1 de 1')
  campo('manuais-sem-sugestao').should('be.visible')
  campo('grafico-setup').should('be.visible')
    .and('contain.text', '50 min').and('contain.text', '20 min').and('not.contain.text', '100 min')
})

Given('que o Planejador aprovou uma sequência sem trocas de família para a US25', () => (
  preparar('sugestao').then(() => gerarAprovar(['OP01'], 0))
))
Then('a US25 deve mostrar setup zero e redução indisponível', () => {
  conferirSetup('0 min', '0 min', '0 min', '0 min', 'Não disponível')
  campo('base-comparacao').should('contain.text', '1 de 1')
  campo('grafico-setup').should('be.visible')
  campo('comparacao-indisponivel').should('not.exist')
})

Given('que existem registros históricos completos e legados para a US25', () => preparar('indicadores'))
Given('que não existem registros de produção para a US25', () => preparar('programacao-vazia'))

When('o Planejador acessar os indicadores da US25', abrirIndicadores)

Then('a US25 deve apresentar {int} minutos manuais, {int} sugeridos, {int} aprovados, {int} de diferença e {string} de redução',
  (manual, sugerido, aprovado, diferenca, reducao) => {
    conferirSetup(`${manual} min`, `${sugerido} min`, `${aprovado} min`, `${diferenca} min`, reducao)
    campo('grafico-setup').should('be.visible').and('contain.text', `${manual} min`).and('contain.text', `${sugerido} min`)
  })

Then('a US25 deve mostrar uma comparação completa sem avisos de cobertura parcial', () => {
  campo('base-comparacao').should('contain.text', '1 de 1')
  campo('cobertura-parcial').should('not.exist')
  campo('aprovacoes-parciais').should('not.exist')
  campo('setup').should('contain.text', 'não tempos reais medidos na produção')
  campo('setup').scrollIntoView()
  cy.screenshot('US25-setup-geracao-aprovacao', { capture: 'viewport' })
})

Then('a US25 deve apresentar {int} no total de concluídas, {int} dentro do prazo e {int} com atraso', (total, dentro, atraso) => {
  campo('total-concluidas').should('have.text', String(total))
  campo('dentro-prazo').should('have.text', String(dentro))
  campo('com-atraso').should('have.text', String(atraso))
})

Then('a US25 deve mostrar {int} no total de avaliáveis, {int} sem prazo, {string} no prazo e {string} de atraso',
  (avaliaveis, semPrazo, dentro, atraso) => {
    campo('ordens-avaliaveis').should('contain.text', `${avaliaveis} ordens avaliáveis`)
    campo('sem-prazo').should('contain.text', `${semPrazo} sem prazo`)
    campo('percentual-dentro').should('have.text', dentro)
    campo('percentual-atraso').should('have.text', atraso)
    campo('grafico-prazos').should('be.visible').and('contain.text', dentro)
  })

Then('a US25 deve informar a cobertura parcial das previsões', () => {
  conferirSetup('50 min', '20 min', '20 min', '30 min', '60%')
  campo('base-comparacao').should('contain.text', '1 de 2')
  campo('cobertura-parcial').should('be.visible')
  campo('aprovacoes-parciais').should('be.visible')
})

When('selecionar o período de {string} a {string} na US25', (inicio, fim) => {
  preencherDatas(inicio, fim)
  campo('aplicar-filtro').click()
  cy.wait('@us25Consulta').then(({ request, response }) => {
    expect(response.statusCode).to.equal(200)
    expect(request.query).to.deep.include({ data_inicio: inicio, data_fim: fim })
    expect(response.body).to.include({ data_inicio: inicio, data_fim: fim })
  })
  const br = data => data.split('-').reverse().join('/')
  campo('periodo-aplicado').should('have.text', `${br(inicio)} a ${br(fim)}`)
})

Then('a US25 deve apresentar somente a previsão sugerida de zero minutos', () => {
  conferirSetup('Não disponível', '0 min', 'Não disponível', 'Não disponível', 'Não disponível')
  campo('base-comparacao').should('contain.text', '0 de 1')
  campo('comparacao-indisponivel').should('be.visible')
  campo('grafico-setup').should('not.exist')
})

When('limpar o filtro da US25', () => {
  campo('limpar-filtro').click()
  cy.wait('@us25Consulta').then(({ request, response }) => {
    expect(response.statusCode).to.equal(200)
    expect(request.query).not.to.have.property('data_inicio')
    expect(request.query).not.to.have.property('data_fim')
  })
  campo('data-inicio').should('have.value', '')
  campo('data-fim').should('have.value', '')
  campo('periodo-aplicado').should('have.text', 'Todo o período')
})

When('o Operador concluir a ordem em execução e o Planejador atualizar a US25', () => {
  login('operador')
  cy.then(() => post(`/ordens-producao/${massa.ordem_em_execucao_id}/finalizar`, {}, 200))
    .then(ordem => {
      expect(ordem.status).to.equal('CONCLUIDA')
      expect(ordem.concluido_em).to.be.a('string')
    })
  login('ana')
  campo('atualizar').click()
  aguardarConsulta()
})

Then('a US25 deve informar dados insuficientes sem apresentar percentuais incorretos', () => {
  conferirSetup(...Array(5).fill('Não disponível'))
  campo('comparacao-indisponivel').should('be.visible')
  campo('total-concluidas').should('have.text', '0')
  campo('dentro-prazo').should('have.text', '0')
  campo('com-atraso').should('have.text', '0')
  campo('prazos-indisponiveis').should('be.visible')
  campo('percentual-dentro').should('have.text', 'Não disponível')
  campo('percentual-atraso').should('have.text', 'Não disponível')
  campo('pagina').should('not.contain.text', 'NaN').and('not.contain.text', 'Infinity')
})

When('informar um intervalo invertido na US25', () => {
  preencherDatas('2024-06-11', '2024-06-10')
  campo('aplicar-filtro').click()
})
Then('a US25 deve informar o erro sem mudar o período aplicado', () => {
  campo('erro-filtro').should('contain.text', 'A data inicial não pode ser posterior')
  campo('periodo-aplicado').should('have.text', 'Todo o período')
  campo('total-concluidas').should('have.text', '3')
  cy.get('@us25Consulta.all').should('have.length', 1)
})

Given('que o usuário {string} acessou o sistema para a US25', perfil => {
  preparar('indicadores', perfil)
  cy.visit('/')
  cy.contains('Dashboard').should('be.visible')
})
Then('o menu e a API dos indicadores da US25 devem impedir o acesso', () => {
  cy.get('[data-cy="menu-indicadores"]').should('not.exist')
  cy.request({ url: api('/indicadores'), failOnStatusCode: false }).its('status').should('equal', 403)
})
When('acessar o menu de indicadores da US25', () => {
  cy.intercept(rotaIndicadores).as('us25Consulta')
  abrirMenu()
  aguardarConsulta()
})

When('a primeira consulta dos indicadores da US25 falhar', () => {
  cy.intercept(rotaIndicadores).as('us25Consulta')
  cy.intercept({ ...rotaIndicadores, times: 1 }, { statusCode: 503 }).as('us25Falha')
  cy.visit('/')
  abrirMenu()
  cy.wait('@us25Falha').its('response.statusCode').should('equal', 503)
})
Then('a US25 deve exibir o erro de carregamento', () => {
  campo('erro').should('be.visible').and('contain.text', 'Não foi possível carregar os indicadores')
  campo('setup').should('not.exist')
  campo('prazos').should('not.exist')
})
When('tentar novamente a consulta da US25', () => {
  campo('erro').contains('button', 'Tentar novamente').click()
  aguardarConsulta()
})
