import { Given, Then, When } from '@badeball/cypress-cucumber-preprocessor'

let massa
let aprovacaoId
const api = rota => `${Cypress.expose('apiBaseUrl')}${rota}`
const campo = seletor => cy.get(`[data-cy="${seletor}"]`)

function login(perfil) {
  cy.then(() => cy.request({
    url: api('/auth/login'), method: 'POST', log: false,
    body: { email: massa.usuarios[perfil].email, password: 'SenhaE2E!2026' },
  })).its('status').should('eq', 200)
}

function post(rota, body, status = 201) {
  return cy.request({ url: api(rota), method: 'POST', body }).then(resposta => {
    expect(resposta.status).to.eq(status)
    return resposta.body
  })
}

function abrirPlanejamento() {
  cy.visit('/')
  campo('menu-planejamentos').click()
}

function gerar() {
  campo('replanejar-producao').click()
  campo('gerar-replanejamento').click()
}

Given('um planejamento aprovado para a US23 com uma ordem em execução e uma pendente', () => {
  cy.task('e2e:reset', 'sugestao', { log: false }).then(resultado => { massa = resultado })
  login('ana')
  cy.then(() => post('/maquinas', { codigo: 'M02', nome: 'Máquina alternativa' })).then(maquina => {
    return cy.request({
      url: api(`/produtos/${massa.ordens.OP03.produto_id}/maquinas`), method: 'PUT',
      body: { maquinas_ids: [massa.maquinas.M01, maquina.id_maquina] },
    })
  })
  cy.then(() => {
    const ids = [massa.ordens.OP01.id, massa.ordens.OP03.id]
    return post('/planejamentos', {
      nome: 'Planejamento US23', ordens_ids: ids,
      maquinas_por_ordem: Object.fromEntries(ids.map(id => [id, massa.maquinas.M01])),
    })
  }).then(plano => post('/planejamentos/aprovacoes', { origem: 'manual', origem_id: plano.id_planejamento }))
    .then(aprovacao => { aprovacaoId = aprovacao.id_aprovacao })
  login('operador')
  cy.then(() => post(`/ordens-producao/${massa.ordens.OP01.id}/iniciar`, {}, 200))
  login('ana')
  abrirPlanejamento()
})

When('o Planejador consultar o replanejamento antes de uma alteração relevante', gerar)

Then('deve receber a informação de que o replanejamento não é necessário', () => {
  campo('erro-replanejamento').should('contain.text', 'Não existem alterações')
  campo('cancelar-replanejamento').click()
})

When('o Operador registrar uma interrupção para a US23', () => {
  login('operador')
  cy.then(() => post(`/ordens-producao/${massa.ordens.OP01.id}/interrupcoes`, { motivo: 'Parada para manutenção' }))
  login('ana')
  abrirPlanejamento()
})

When('o Planejador gerar a proposta de replanejamento', gerar)

Then('a proposta deve preservar a ordem em execução e atribuir a pendente à máquina alternativa', () => {
  cy.contains('dialog tr', 'OP03').should('contain.text', 'M02')
  cy.contains('dialog li', 'OP01').should('contain.text', 'Em execução').and('contain.text', 'M01')
})

When('o Planejador cancelar o replanejamento', () => {
  cy.intercept('DELETE', '**/api/planejamentos/aprovacoes/*/replanejamentos/*').as('cancelarUS23')
  campo('cancelar-replanejamento').click()
  cy.wait('@cancelarUS23').its('response.body.status').should('eq', 'CANCELADO')
  cy.get('dialog').should('not.exist')
})

Then('a ordem pendente deve permanecer na máquina original', () => {
  cy.then(() => cy.request(api(`/planejamentos/aprovacoes/${aprovacaoId}/itens`)))
    .its('body.itens').should(itens => {
      expect(itens.find(item => item.codigo_ordem === 'OP03').codigo_maquina).to.eq('M01')
    })
})

When('aprovar o replanejamento', () => {
  campo('aprovar-replanejamento').click()
  cy.contains('Programação atualizada e disponível para os operadores.').should('be.visible')
})

Then('o Operador deve consultar a ordem pendente na máquina alternativa e a ordem em execução na máquina original', () => {
  login('operador')
  cy.visit('/')
  campo('menu-execucao').click()
  campo('visualizacao-execucao').select('sequencia')
  cy.contains('[data-cy="ordem-aprovada"]', 'OP03').should('contain.text', 'M02')
  cy.contains('[data-cy="ordem-aprovada"]', 'OP01').should('contain.text', 'M01').and('contain.text', 'Em execução')
})
