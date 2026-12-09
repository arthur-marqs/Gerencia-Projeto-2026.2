import { Given, When, Then, After } from '@badeball/cypress-cucumber-preprocessor'

let massa

Given('que a massa de programação da US20 está preparada', () => {
  return cy.task('e2e:reset', 'programacao', { log: false })
    .then(dados => { massa = dados })
})

Given('que o {string} está autenticado para executar a US20', perfil => {
  const conta = massa.usuarios[perfil]

  cy.clearCookies()
  cy.intercept('POST', '**/api/auth/login').as('us20Login')
  cy.visit('/')

  cy.get('[data-cy="login-entrar"]', { timeout: 30000 }).should('be.visible')
  cy.request({ url: `${Cypress.expose('apiBaseUrl')}/auth/me`, failOnStatusCode: false, log: false })
    .its('status').should('equal', 401)
  cy.get('[data-cy="login-email"]').type(conta.email)
  cy.get('[data-cy="login-senha"]').type('SenhaE2E!2026', { log: false })
  cy.get('[data-cy="login-entrar"]').click()

  cy.wait('@us20Login', { log: false })
    .its('response.statusCode')
    .should('equal', 200)

  cy.contains('h1', `Bem-vindo, ${conta.nome}.`, { timeout: 30000 }).should('be.visible')
  cy.request({ url: `${Cypress.expose('apiBaseUrl')}/auth/me`, log: false }).then(({ status, body }) => {
    expect(status).to.equal(200)
    expect(body.usuario.id).to.equal(conta.id)
    expect(body.usuario.perfis).to.have.members(conta.perfis)
  })
})

When('acessar a programação da produção para a US20', () => {
  cy.get('[data-cy="menu-execucao"]').click()
})

When('finalizar a primeira ordem em execução da sequência aprovada', () => {
  const codigo = massa.aprovacoes[0].codigos[0]

  cy.intercept('POST', '**/api/ordens-producao/*/finalizar').as('us20Finalizar')

  cy.contains('li[data-cy="ordem-aprovada"]', codigo)
    .within(() => {
      cy.get('[data-cy="finalizar-ordem"]').should('be.visible').click()
    })

  cy.get('[data-cy="confirmar-finalizacao"]').click()
  cy.wait('@us20Finalizar').then(({ response }) => {
    expect(response.statusCode).to.equal(200)
    expect(response.body.status).to.equal('CONCLUIDA')
    expect(response.body.iniciado_em).to.be.a('string').and.not.be.empty
    expect(response.body.concluido_em).to.be.a('string').and.not.be.empty
  })
})

Then('a ordem deve exibir o status concluído e o horário de conclusão', () => {
  const codigo = massa.aprovacoes[0].codigos[0]

  cy.contains('li[data-cy="ordem-aprovada"]', codigo).within(() => {
    cy.get('[data-cy="status-ordem"]').should('have.text', 'Concluída')
    cy.contains('Iniciada em').should('be.visible')
    cy.contains('Concluída em').should('be.visible')
    cy.get('[data-cy="finalizar-ordem"]').should('not.exist')
  })
})

Then('a ordem já concluída deve exibir o horário sem oferecer finalização', () => {
  const codigo = massa.aprovacoes[0].codigos[1]

  cy.contains('li[data-cy="ordem-aprovada"]', codigo).within(() => {
    cy.get('[data-cy="status-ordem"]').should('have.text', 'Concluída')
    cy.contains('Concluída em').should('be.visible')
    cy.get('[data-cy="finalizar-ordem"]').should('not.exist')
  })
})

Then('a ordem pendente não deve oferecer a opção de finalizar', () => {
  const codigo = massa.aprovacoes[0].codigos[2]

  cy.contains('li[data-cy="ordem-aprovada"]', codigo).within(() => {
    cy.get('[data-cy="status-ordem"]').should('have.text', 'Pendente')
    cy.get('[data-cy="finalizar-ordem"]').should('not.exist')
  })
})

Then('não deve existir opção de finalizar ordem', () => {
  cy.get('[data-cy="ordem-aprovada"]').should('have.length.greaterThan', 0)
  cy.get('[data-cy="finalizar-ordem"]').should('not.exist')
})

When('o servidor rejeitar a finaliza\u00e7\u00e3o da primeira ordem em execu\u00e7\u00e3o', () => {
  const codigo = massa.aprovacoes[0].codigos[0]
  let conflitoSimulado = false

  cy.intercept('POST', '**/api/ordens-producao/*/finalizar', (req) => {
    conflitoSimulado = true

    req.reply({
      statusCode: 409,
      body: {
        detail: 'A ordem nao esta em execucao e nao pode ser finalizada. Atualize a consulta antes de tentar novamente.',
      },
    })
  }).as('us20FinalizacaoRejeitada')

  cy.intercept('GET', '**/api/planejamentos/aprovacoes/*/itens*', (req) => {
    req.continue((res) => {
      if (!conflitoSimulado) return

      const item = res.body.itens.find(
        (ordem) => ordem.codigo_ordem === codigo,
      )

      expect(item, 'ordem atualizada pela consulta').to.exist

      item.status_ordem = 'CONCLUIDA'
      item.concluido_em = new Date().toISOString()
    })
  }).as('us20AtualizarItens')

  cy.contains('li[data-cy="ordem-aprovada"]', codigo)
    .within(() => {
      cy.get('[data-cy="finalizar-ordem"]').should('be.visible').click()
    })

  cy.get('[data-cy="confirmar-finalizacao"]').click()
  cy.wait('@us20FinalizacaoRejeitada')
    .its('response.statusCode')
    .should('equal', 409)

  cy.wait('@us20AtualizarItens')
    .its('response.statusCode')
    .should('equal', 200)
})

Then('a interface deve informar que a ordem n\u00e3o pode ser finalizada', () => {
  cy.get('[role="alert"]')
    .should('be.visible')
    .and('contain.text', 'A ordem nao esta em execucao e nao pode ser finalizada. Atualize a consulta antes de tentar novamente.')

  const codigo = massa.aprovacoes[0].codigos[0]

  cy.contains('li[data-cy="ordem-aprovada"]', codigo).within(() => {
    cy.get('[data-cy="status-ordem"]').should('have.text', 'Conclu\u00edda')
    cy.get('[data-cy="finalizar-ordem"]').should('not.exist')
    cy.contains('Conclu\u00edda em').should('be.visible')
  })
})

After({ tags: '@US20' }, ({ pickle }) => {
  cy.screenshot(
    pickle.name.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
    { capture: 'viewport' },
  )
})
