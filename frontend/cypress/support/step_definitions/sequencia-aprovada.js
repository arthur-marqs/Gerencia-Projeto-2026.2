import { Given, When, Then, After } from '@badeball/cypress-cucumber-preprocessor'

const API = 'http://localhost:8000/api/planejamentos/aprovacoes'
const PAGINACAO = 'nav[aria-label="Paginação de ordens"]'
const SEM_SEQUENCIA = 'Não existe uma sequência aprovada disponível.'
let massa

Given('que as chamadas de autenticação e programação são observadas', () => {
  cy.intercept('GET', '**/api/auth/me').as('us18IdentidadeConfigurada')
  cy.intercept('POST', '**/api/auth/login').as('us18LoginConfigurado')
  cy.intercept('GET', '**/api/planejamentos/aprovacoes/resumos*').as('us18ResumosConfigurados')
  cy.intercept('GET', '**/api/planejamentos/aprovacoes/*/itens*').as('us18ItensConfigurados')
})
Then('as chamadas devem utilizar a base de API configurada', () => {
  const base = Cypress.expose('apiBaseUrl')
  for (const alias of ['us18IdentidadeConfigurada', 'us18LoginConfigurado', 'us18ResumosConfigurados', 'us18ItensConfigurados']) {
    cy.get(`@${alias}.all`).should(chamadas => {
      expect(chamadas).not.to.be.empty
      for (const chamada of chamadas) expect(chamada.request.url).to.match(new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`))
    })
  }
})

After({ tags: '@US18' }, ({ pickle }) => {
  cy.screenshot(pickle.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9 -]/g, ''), { capture: 'viewport' })
})

Given('que existem sequências aprovadas para a US18', () => {
  cy.task('e2e:reset', 'programacao', { log: false }).then(dados => { massa = dados })
})
Given('que não existem sequências aprovadas para a US18', () => {
  cy.task('e2e:reset', 'programacao-vazia', { log: false }).then(dados => { massa = dados })
})
Given('que o {string} está autenticado na programação', perfil => {
  const conta = massa.usuarios[perfil]
  cy.intercept('POST', '**/api/auth/login').as('us18Login')
  cy.visit('/')
  cy.get('[data-cy="login-email"]').type(conta.email)
  cy.get('[data-cy="login-senha"]').type('SenhaE2E!2026', { log: false })
  cy.get('[data-cy="login-entrar"]').click()
  cy.wait('@us18Login', { log: false }).its('response.statusCode').should('equal', 200)
  cy.contains('h1', `Bem-vindo, ${conta.nome}.`).should('be.visible')
})
When('acessar a programação da produção', () => cy.get('[data-cy="menu-execucao"]').click())

function conferirPagina(inicio, fim, indicePlano = 0) {
  cy.get('[data-cy="visualizacao-execucao"]').select('sequencia')
  cy.get('[data-cy="ordem-aprovada"]').should('have.length', fim - inicio + 1)
  cy.get('[data-cy="ordem-sequenciada"]').should(elementos => {
    expect([...elementos].map(item => item.textContent)).to.deep.equal(massa.aprovacoes[indicePlano].codigos.slice(inicio - 1, fim))
  })
  cy.get('[data-cy="posicao-ordem"]').should(elementos => {
    expect([...elementos].map(item => item.textContent)).to.deep.equal(Array.from({ length: fim - inicio + 1 }, (_, i) => `${inicio + i}º`))
  })
}
Then('a primeira página deve mostrar as posições de 1 até 50 na sequência aprovada', () => conferirPagina(1, 50))
Then('a página deve mostrar as posições de 51 até 100 na sequência aprovada', () => conferirPagina(51, 100))
Then('a página deve mostrar a posição 101 na sequência aprovada', () => conferirPagina(101, 101))
Then('os status atuais das ordens devem ser exibidos', () => {
  cy.get('[data-cy="visualizacao-execucao"]').select('sequencia')
  cy.get('[data-cy="status-ordem"]').then(elementos => {
    expect(elementos[0].textContent).to.equal('Em execução')
    expect(elementos[1].textContent).to.equal('Concluída')
    expect(elementos[2].textContent).to.equal('Pendente')
  })
})
Then('não deve existir opção para aprovar como perfil de consulta', () => cy.get('[data-cy="aprovar-planejamento"]').should('not.exist'))
Then('a programação deve informar que não existe sequência aprovada disponível', () => {
  cy.contains('[role="status"]', SEM_SEQUENCIA).should('be.visible')
  cy.get('[data-cy="ordem-aprovada"]').should('not.exist')
})
When('avançar a página de ordens', () => cy.contains(`${PAGINACAO} button`, 'Próxima').click())
When('voltar a página de ordens', () => cy.contains(`${PAGINACAO} button`, 'Anterior').click())
Then('o botão de próxima página deve estar desabilitado', () => cy.contains(`${PAGINACAO} button`, 'Próxima').should('be.disabled'))
When('selecionar outro planejamento aprovado', () => cy.get('[data-cy="selecionar-aprovacao"]').select(massa.aprovacoes[1].id))
Then('a consulta deve começar na primeira página do outro planejamento', () => {
  conferirPagina(1, 3, 1)
  cy.get('[data-cy="resumo-sequencia"]').should('contain.text', 'Página 1 de 1')
  cy.get(PAGINACAO).should('not.exist')
})
Given('a consulta das ordens aprovadas falha temporariamente', () => {
  cy.intercept({ method: 'GET', url: `${API}/*/itens*`, times: 1 }, { statusCode: 503, body: { detail: 'Indisponível' } })
})
Then('a tela deve informar a falha sem apresentar ausência de sequência', () => {
  cy.contains('[role="alert"]', 'Não foi possível consultar a sequência aprovada.').should('be.visible')
  cy.contains(SEM_SEQUENCIA).should('not.exist')
})
When('atualizar a sequência aprovada', () => cy.get('[data-cy="atualizar-sequencia"]').click())
Given('a consulta das ordens aprovadas rejeita a sessão', () => {
  cy.intercept('GET', `${API}/*/itens*`, { statusCode: 401, body: { detail: 'Sessão inválida ou expirada.' } })
})
Then('a programação deve retornar à tela de login', () => {
  cy.get('[data-cy="login-entrar"]').should('be.visible')
  cy.get('nav[aria-label="Navegação principal"]').should('not.exist')
})
Then('o menu de execução deve estar indisponível', () => cy.get('[data-cy="menu-execucao"]').should('not.exist'))
Then('a API deve negar a consulta da programação com 403', () => {
  for (const rota of ['/resumos', `/${massa.aprovacoes[0].id}/itens`]) {
    cy.request({ url: API + rota, failOnStatusCode: false, log: false }).its('status').should('equal', 403)
  }
})
