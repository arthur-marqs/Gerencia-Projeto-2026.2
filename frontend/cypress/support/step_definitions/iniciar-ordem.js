import { Given, When, Then, After } from '@badeball/cypress-cucumber-preprocessor'

let massa

Given('que a massa de programação da US19 está preparada', () => {
  return cy.task('e2e:reset', 'programacao', { log: false })
    .then(dados => { massa = dados })
})

Given('que o {string} está autenticado para executar a US19', perfil => {
  const conta = massa.usuarios[perfil]

  cy.intercept('POST', '**/api/auth/login').as('us19Login')
  cy.visit('/')
  cy.get('[data-cy="login-email"]').type(conta.email)
  cy.get('[data-cy="login-senha"]').type('SenhaE2E!2026', { log: false })
  cy.get('[data-cy="login-entrar"]').click()

  cy.wait('@us19Login', { log: false })
    .its('response.statusCode')
    .should('equal', 200)

  cy.contains('h1', `Bem-vindo, ${conta.nome}.`).should('be.visible')
})

When('acessar a programação da produção para a US19', () => {
  cy.get('[data-cy="menu-execucao"]').click()
})

When('iniciar a terceira ordem da primeira sequência aprovada', () => {
  const codigo = massa.aprovacoes[0].codigos[2]

  cy.intercept('POST', '**/api/ordens-producao/*/iniciar').as('us19Iniciar')

  cy.contains('li[data-cy="ordem-aprovada"]', codigo)
    .within(() => {
      cy.get('[data-cy="iniciar-ordem"]').should('be.visible').click()
    })

  cy.wait('@us19Iniciar').then(({ response }) => {
    expect(response.statusCode).to.equal(200)
    expect(response.body.status).to.equal('EM_EXECUCAO')
    expect(response.body.iniciado_em).to.be.a('string').and.not.be.empty
  })
})

Then('a ordem iniciada deve exibir o status em execução e o horário registrado', () => {
  const codigo = massa.aprovacoes[0].codigos[2]

  cy.contains('li[data-cy="ordem-aprovada"]', codigo).within(() => {
    cy.get('[data-cy="status-ordem"]').should('have.text', 'Em execução')
    cy.contains('Iniciada em').should('be.visible')
  })
})

Then('a ordem iniciada não deve oferecer a opção de iniciar novamente', () => {
  const codigo = massa.aprovacoes[0].codigos[2]

  cy.contains('li[data-cy="ordem-aprovada"]', codigo)
    .find('[data-cy="iniciar-ordem"]')
    .should('not.exist')
})

Then('ordens em execução e concluídas não devem oferecer a opção de iniciar', () => {
  const codigos = massa.aprovacoes[0].codigos.slice(0, 2)

  for (const codigo of codigos) {
    cy.contains('li[data-cy="ordem-aprovada"]', codigo)
      .find('[data-cy="iniciar-ordem"]')
      .should('not.exist')
  }
})

Then('não deve existir opção de iniciar ordem', () => {
  cy.get('[data-cy="ordem-aprovada"]').should('have.length.greaterThan', 0)
  cy.get('[data-cy="iniciar-ordem"]').should('not.exist')
})

function simularFalhaAoIniciarOrdem(alias, mensagem) {
  const codigo = massa.aprovacoes[0].codigos[2]

  cy.intercept('POST', '**/api/ordens-producao/*/iniciar', {
    statusCode: 409,
    body: { detail: mensagem },
  }).as(alias)

  cy.contains('li[data-cy="ordem-aprovada"]', codigo)
    .within(() => {
      cy.get('[data-cy="iniciar-ordem"]').should('be.visible').click()
    })

  cy.wait(`@${alias}`).then(({ response }) => {
    expect(response.statusCode).to.equal(409)
  })
}

When('o servidor rejeitar o início da terceira ordem como indisponível', () => {
  simularFalhaAoIniciarOrdem(
    'us19Indisponivel',
    'A ordem de produção não está disponível para execução.',
  )
})

Then('a interface deve informar que a ordem não está disponível para execução', () => {
  cy.get('[role="alert"]')
    .should('be.visible')
    .and('contain.text', 'A ordem de produção não está disponível para execução.')
})

When('o servidor rejeitar o início da terceira ordem porque ela já foi iniciada', () => {
  simularFalhaAoIniciarOrdem(
    'us19JaIniciada',
    'A ordem já foi iniciada ou concluída e não pode ser iniciada novamente. Atualize a consulta antes de tentar novamente.',
  )
})

Then('a interface deve informar que a ordem já foi iniciada ou concluída', () => {
  cy.get('[role="alert"]')
    .should('be.visible')
    .and('contain.text', 'A ordem já foi iniciada ou concluída e não pode ser iniciada novamente. Atualize a consulta antes de tentar novamente.')
})

After({ tags: '@US19' }, ({ pickle }) => {
  cy.screenshot(
    pickle.name.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
    { capture: 'viewport' },
  )
})
