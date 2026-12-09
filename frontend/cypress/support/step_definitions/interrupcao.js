import { After, Given, Then, When } from '@badeball/cypress-cucumber-preprocessor'

let ordem
let registro
let respostaNegada

const api = (rota) => `${Cypress.expose('apiBaseUrl')}${rota}`
const rotaOrdem = () => `/ordens-producao/${ordem.ordem_id}`
const rotaInterrupcoes = () => `${rotaOrdem()}/interrupcoes`
const linha = () => cy.contains('li[data-cy="ordem-aprovada"]', ordem.codigo_ordem)
const historico = () => cy.get('dialog[open] section[aria-label^="Interrupções da ordem"]')

function abrirExecucao() {
  cy.get('[data-cy="menu-execucao"]').click()
  linha().should('be.visible')
}

function informarMotivo(motivo) {
  historico().find('textarea').type(motivo)
  historico().contains('button', 'Salvar interrupção').click()
}

function salvarInterrupcao(motivo) {
  informarMotivo(motivo)
  cy.wait('@us21Registro').then(({ response }) => {
    expect(response.statusCode).to.equal(201)
    expect(response.body.ordem_id).to.equal(ordem.ordem_id)
    expect(response.body.motivo).to.equal(motivo)
    expect(Date.parse(response.body.registrado_em)).to.be.finite
    registro = response.body
  })
  historico().contains('li', motivo).should('be.visible')
}

Given('que o {string} acessou uma ordem em execução para a US21', (perfil) => {
  return cy.task('e2e:reset', 'programacao', { log: false }).then((massa) => {
    cy.request({
      method: 'POST', url: api('/auth/login'), log: false,
      body: { email: massa.usuarios[perfil].email, password: 'SenhaE2E!2026' },
    }).its('status').should('equal', 200)
    return cy.request(api(`/planejamentos/aprovacoes/${massa.aprovacoes[0].id}/itens`))
  }).its('body.itens.0').then((item) => {
    ordem = item
    cy.intercept('POST', '**/api/ordens-producao/*/interrupcoes').as('us21Registro')
    cy.visit('/')
    abrirExecucao()
    return linha().find('[data-cy="status-ordem"]').should('have.text', 'Em execução')
  })
})

When('abrir o registro de interrupções da ordem', () => {
  linha().contains('button', 'Registrar interrupção').click()
  historico().contains('Nenhuma interrupção registrada.').should('be.visible')
})

When('salvar uma interrupção com motivo {string}', salvarInterrupcao)
When('salvar outra interrupção com motivo {string}', salvarInterrupcao)

function finalizarPelaApi() {
  cy.request('POST', api(`${rotaOrdem()}/finalizar`)).its('body.status').should('equal', 'CONCLUIDA')
}

When('a ordem for concluída enquanto o formulário permanece aberto', finalizarPelaApi)

When('tentar salvar uma interrupção nessa ordem', () => informarMotivo('Falta de material'))

When('tentar salvar uma interrupção sem motivo', () => {
  historico().contains('button', 'Salvar interrupção').click()
})

When('concluir a ordem e consultar o histórico após recarregar a página', () => {
  finalizarPelaApi()
  cy.reload()
  abrirExecucao()
  linha().find('[data-cy="status-ordem"]').should('have.text', 'Concluída')
  linha().contains('button', 'Ver interrupções').click()
  historico().find('form').should('not.exist')
})

When('tentar registrar uma interrupção pela API como Planejador', () => {
  cy.request({
    method: 'POST', url: api(rotaInterrupcoes()),
    body: { motivo: 'Falta de material' }, failOnStatusCode: false,
  }).then((resposta) => { respostaNegada = resposta })
})

Then('o histórico deve exibir {string} com a data e a hora do registro', (motivo) => {
  historico().contains('li', motivo).find('time')
    .should('have.attr', 'datetime', registro.registrado_em)
})

Then('a ordem deve continuar em execução', () => {
  linha().find('[data-cy="status-ordem"]').should('have.text', 'Em execução')
})

function conferirHistoricoVazio() {
  cy.request(api(rotaInterrupcoes())).its('body').should('deep.equal', [])
}

Then('a tela deve informar que a ordem não está em execução e o histórico deve permanecer vazio', () => {
  cy.wait('@us21Registro').its('response.statusCode').should('equal', 409)
  cy.get('[data-cy="interrupcao-conflito"]').should('be.visible')
    .and('have.text', 'A ordem de produção não está em execução. Atualize a consulta antes de tentar novamente.')
  cy.get('dialog[open]').should('not.exist')
  linha().find('[data-cy="status-ordem"]').should('have.text', 'Concluída')
  linha().contains('button', 'Registrar interrupção').should('not.exist')
  conferirHistoricoVazio()
  linha().contains('button', 'Ver interrupções').click()
  historico().contains('Nenhuma interrupção registrada.').should('be.visible')
  historico().find('form').should('not.exist')
})

Then('a tela deve informar que o motivo é obrigatório sem registrar a interrupção', () => {
  historico().find('[role="alert"]').should('have.text', 'O preenchimento do motivo é obrigatório.')
  cy.get('@us21Registro.all').should('have.length', 0)
  conferirHistoricoVazio()
})

Then('o histórico deve preservar os motivos {string} e {string}', (primeiro, segundo) => {
  historico().find('li').should('have.length', 2)
  historico().find('li').eq(0).should('contain.text', primeiro).find('time').should('have.attr', 'datetime')
  historico().find('li').eq(1).should('contain.text', segundo).find('time').should('have.attr', 'datetime')
})

Then('a API deve negar a operação e a tela não deve oferecer o registro', () => {
  expect(respostaNegada.status).to.equal(403)
  linha().contains('button', 'Registrar interrupção').should('not.exist')
})

After({ tags: '@US21' }, ({ pickle }) => {
  const tag = pickle.tags.find(({ name }) => /^@US21_\d+$/.test(name))
  cy.screenshot(tag.name.slice(1), { capture: 'viewport' })
})
