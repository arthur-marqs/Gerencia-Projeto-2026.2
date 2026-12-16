import { Given, When, Then } from '@badeball/cypress-cucumber-preprocessor'

let massa
let concluida
let executada
let interrupcao
const api = caminho => `${Cypress.expose('apiBaseUrl')}${caminho}`
const dialogo = () => cy.get('dialog[open]')
const linhas = () => cy.get('[data-cy="historico-ordem"]')

function login(perfil) {
  return cy.request({ method: 'POST', url: api('/auth/login'), log: false,
    body: { email: massa.usuarios[perfil].email, password: 'SenhaE2E!2026' } })
    .its('status').should('equal', 200)
}

function preparar(modo = 'programacao', perfil = 'ana', abrir = true) {
  return cy.task('e2e:reset', modo, { log: false }).then(dados => {
    massa = dados
    return login(perfil)
  }).then(() => {
    if (modo === 'programacao') {
      return cy.request(api(`/planejamentos/aprovacoes/${massa.aprovacoes[1].id}/itens`)).then(({ body }) => {
        concluida = body.itens[1]
        executada = body.itens[0]
      })
    }
  }).then(() => {
    if (abrir) abrirHistorico()
  })
}

function abrirHistorico() {
  cy.intercept('GET', '**/api/historico-producao?*').as('us24Lista')
  cy.visit('/')
  cy.get('[data-cy="menu-historico"]').click()
  cy.wait('@us24Lista')
}

function detalhes(codigo) {
  cy.intercept('GET', '**/api/historico-producao/*').as('us24Detalhes')
  cy.contains('[data-cy="historico-ordem"]', codigo).contains('button', 'Ver detalhes').click()
  cy.wait('@us24Detalhes')
}

Given('que o Planejador acessou o histórico da US24', () => preparar())
Given('que o Planejador acessou o histórico vazio da US24', () => preparar('programacao-vazia'))
Given('que o Operador acessou o sistema para a US24', () => {
  preparar('programacao', 'operador', false)
  cy.visit('/')
  cy.contains('Dashboard').should('be.visible')
})

Then('o histórico da US24 deve listar somente as ordens concluídas', () => {
  linhas().should('have.length', 2)
  massa.aprovacoes.forEach(aprovacao => {
    linhas().should('contain.text', aprovacao.codigos[1])
    linhas().should('not.contain.text', aprovacao.codigos[0])
  })
  linhas().should('contain.text', 'Produto US18').and('contain.text', '10 UN')
})

Then('o histórico da US24 deve oferecer somente consulta', () => {
  cy.get('main').find('button').each(botao => {
    expect(botao.text()).not.to.match(/Editar|Excluir|Salvar|Registrar|Iniciar|Finalizar/)
  })
  if (Cypress.$('dialog[open]').length) {
    dialogo().find('input, textarea, select, button[type="submit"]').should('not.exist')
  }
})

Given('que uma ordem foi executada com interrupção e tempo real para a US24', () => {
  preparar('programacao', 'operador', false)
  cy.then(() => {
    return cy.request('POST', api(`/ordens-producao/${executada.ordem_id}/interrupcoes`), { motivo: 'Falta de matéria-prima US24' })
  }).then(({ body }) => { interrupcao = body })
  cy.then(() => cy.request('PATCH', api(`/ordens-producao/${executada.ordem_id}/tempo-real`), {
    tempo_real_execucao_minutos: '105.125', versao_tempo_real: executada.versao_tempo_real,
  }))
  cy.then(() => cy.request('POST', api(`/ordens-producao/${executada.ordem_id}/finalizar`)))
    .then(({ body }) => { executada = body })
  cy.then(() => login('ana'))
})

When('o Planejador consultar essa ordem no histórico da US24', () => {
  abrirHistorico()
  cy.then(() => detalhes(executada.codigo))
})

Then('os detalhes da US24 devem corresponder aos registros da execução', () => {
  cy.get('@us24Detalhes').then(({ response }) => {
    expect(response.body.iniciado_em).to.equal(executada.iniciado_em)
    expect(response.body.concluido_em).to.equal(executada.concluido_em)
    expect(response.body.tempo_real_execucao_minutos).to.equal(executada.tempo_real_execucao_minutos)
    expect(response.body.interrupcoes).to.deep.equal([interrupcao])
  })
  dialogo().should('contain.text', '105,125 min').and('contain.text', 'Falta de matéria-prima US24')
})

When('buscar o código de uma ordem concluída no histórico da US24', () => {
  cy.get('[data-cy="historico-busca"]').type(` ${concluida.codigo_ordem.toLowerCase()} `)
  cy.contains('button', 'Buscar').click()
  cy.wait('@us24Lista').its('response.statusCode').should('equal', 200)
})
Then('o histórico da US24 deve apresentar somente a ordem buscada', () => {
  linhas().should('have.length', 1).and('contain.text', concluida.codigo_ordem)
})
When('limpar a busca do histórico da US24', () => {
  cy.contains('button', 'Limpar busca').click()
  cy.wait('@us24Lista')
})
When('buscar um código inexistente no histórico da US24', () => {
  cy.get('[data-cy="historico-busca"]').type('INEXISTENTE{enter}')
  cy.wait('@us24Lista')
})
Then('a busca da US24 deve informar que nenhuma ordem foi encontrada', () => {
  cy.get('[data-cy="historico-vazio"]').should('have.text', 'Nenhuma ordem concluída encontrada para o código informado.')
})
When('consultar uma ordem sem tempo real no histórico da US24', () => detalhes(concluida.codigo_ordem))
Then('os detalhes da US24 devem informar os dados indisponíveis', () => {
  dialogo().find('[data-cy="historico-detalhes"]').should('contain.text', 'Tempo real ainda não registrado.').and('contain.text', 'Indisponível')
  dialogo().should('contain.text', 'Nenhuma interrupção registrada.')
  dialogo().contains('dt', 'Máquina utilizada').next().should('have.text', 'Indisponível')
  dialogo().contains('dt', 'Duração estimada').next().should('have.text', 'Indisponível')
})
Then('o histórico da US24 deve informar que não existem registros disponíveis', () => {
  cy.get('[data-cy="historico-vazio"]').should('have.text', 'Não existem registros disponíveis no histórico da produção.')
})
Then('o menu e a API do histórico da US24 devem impedir seu acesso', () => {
  cy.get('[data-cy="menu-historico"]').should('not.exist')
  for (const caminho of ['/historico-producao', `/historico-producao/${concluida.ordem_id}`]) {
    cy.request({ url: api(caminho), failOnStatusCode: false }).its('status').should('equal', 403)
  }
})

Given('que a consulta do histórico da US24 falhou', () => {
  preparar('programacao', 'ana', false)
  cy.intercept('GET', '**/api/historico-producao?*', { statusCode: 503 })
  abrirHistorico()
})
Then('o histórico da US24 deve exibir o erro de carregamento', () => {
  cy.get('main [role="alert"]').should('contain.text', 'Não foi possível carregar o histórico da produção.')
  cy.get('[data-cy="historico-vazio"]').should('not.exist')
})
When('atualizar a consulta do histórico da US24', () => {
  cy.intercept('GET', '**/api/historico-producao?*', requisicao => requisicao.continue()).as('us24ListaRecuperada')
  cy.contains('button', 'Atualizar histórico').click()
  cy.wait('@us24ListaRecuperada').its('response.statusCode').should('equal', 200)
})
When('a consulta dos detalhes da US24 falhar', () => {
  cy.intercept('GET', '**/api/historico-producao/*', { statusCode: 503 })
  detalhes(concluida.codigo_ordem)
})
Then('o modal da US24 deve exibir o erro dos detalhes', () => {
  dialogo().find('[role="alert"]').should('contain.text', 'Não foi possível consultar os detalhes da ordem.')
})
When('tentar consultar novamente os detalhes da US24', () => {
  cy.intercept('GET', '**/api/historico-producao/*', requisicao => requisicao.continue()).as('us24DetalhesRecuperados')
  dialogo().contains('button', 'Tentar novamente').click()
  cy.wait('@us24DetalhesRecuperados').its('response.statusCode').should('equal', 200)
})
When('consultar o histórico da US24 com largura de {int} pixels', largura => {
  cy.viewport(largura, 900)
  detalhes(concluida.codigo_ordem)
})
Then('o histórico e seus detalhes devem caber na tela da US24', () => {
  cy.document().then(documento => {
    expect(documento.documentElement.scrollWidth).to.be.at.most(documento.documentElement.clientWidth)
  })
  dialogo().should('be.visible').then(elemento => {
    const rect = elemento[0].getBoundingClientRect()
    expect(rect.left).to.be.at.least(0)
    expect(rect.right).to.be.at.most(Cypress.config('viewportWidth'))
  })
  dialogo().contains('button', 'Fechar').click()
  linhas().should('have.length', 2)
})
