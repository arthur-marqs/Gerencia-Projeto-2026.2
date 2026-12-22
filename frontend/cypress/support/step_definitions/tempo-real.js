import { After, Given, Then, When } from '@badeball/cypress-cucumber-preprocessor'

let massa
let ordens
const api = rota => `${Cypress.expose('apiBaseUrl')}${rota}`
const estados = { 'Em execução': 0, 'Concluída': 1, 'Pendente': 2 }
const item = estado => ordens[estados[estado]]
const linha = estado => cy.contains('li[data-cy="ordem-aprovada"]', item(estado).codigo_ordem)
const rota = estado => `/ordens-producao/${item(estado).ordem_id}`
const dialogo = () => cy.get('dialog[open]')
const input = () => dialogo().find('[data-cy="tempo-real-input"]')
const salvar = () => dialogo().find('[data-cy="salvar-tempo-real"]').click()
const valor = estado => linha(estado).find('[data-cy="tempo-real-valor"]')

function login(perfil) {
  return cy.request({ method: 'POST', url: api('/auth/login'), log: false,
    body: { email: massa.usuarios[perfil].email, password: 'SenhaE2E!2026' } })
    .its('status').should('equal', 200)
}

function abrirProgramacao() {
  cy.get('[data-cy="menu-execucao"]').click()
  cy.get('[data-cy="selecionar-aprovacao"]').select(massa.aprovacoes[1].id)
  cy.get('[data-cy="ordem-aprovada"]').should('have.length', 3)
  linha('Em execução').should('be.visible')
}

function abrirTempo(estado) {
  linha(estado).find('[data-cy="registrar-tempo-real"]').click()
  input().should('be.visible')
}

function preencher(tempo) {
  input().clear()
  if (tempo !== '') input().type(tempo)
  salvar()
}

Given('que o {string} acessou a programação para a US22', perfil => {
  massa = undefined
  ordens = undefined
  return cy.task('e2e:reset', 'programacao', { log: false }).then(dados => {
    massa = dados
    return login(perfil)
  }).then(() => {
    return cy.request(api(`/planejamentos/aprovacoes/${massa.aprovacoes[1].id}/itens`))
      .its('body.itens')
  }).then(itens => {
    expect(itens.map(i => i.status_ordem)).to.deep.equal(['EM_EXECUCAO', 'CONCLUIDA', 'PENDENTE'])
    ordens = itens
    cy.intercept('PATCH', '**/api/ordens-producao/*/tempo-real').as('us22Salvar')
    cy.visit('/')
    abrirProgramacao()
  })
})

When('registrar o tempo real {string} na ordem {string}', (tempo, estado) => {
  abrirTempo(estado)
  preencher(tempo)
  cy.wait('@us22Salvar').then(({ response }) => {
    expect(response.statusCode).to.equal(200)
    expect(Number(response.body.tempo_real_execucao_minutos)).to.equal(Number(tempo.replace(',', '.')))
  })
  dialogo().should('not.exist')
})

Then('a ordem {string} deve exibir o tempo real {string}', (estado, tempo) => {
  linha(estado).find('[data-cy="status-ordem"]').should('have.text', estado)
  valor(estado).should('contain.text', tempo)
})

When('recarregar a programação da US22', () => {
  cy.reload()
  abrirProgramacao()
})

Then('a ordem {string} não deve oferecer registro de tempo real', estado => {
  linha(estado).find('[data-cy="status-ordem"]').should('have.text', estado)
  linha(estado).find('[data-cy="registrar-tempo-real"]').should('not.exist')
})

Then('a ordem pendente deve informar {string}', mensagem => {
  linha('Pendente').find('[data-cy="tempo-real-orientacao"]').should('be.visible').and('have.text', mensagem)
  linha('Pendente').find('[data-cy="iniciar-ordem"]').should('be.visible').and('be.enabled')
})

Then('a API deve recusar o registro da ordem pendente com a mesma orientação sem gravar', () => {
  linha('Pendente').find('[data-cy="tempo-real-orientacao"]').invoke('text').then(mensagem => {
    cy.request({ method: 'PATCH', url: api(`${rota('Pendente')}/tempo-real`),
      body: { tempo_real_execucao_minutos: 100, versao_tempo_real: item('Pendente').versao_tempo_real }, failOnStatusCode: false })
      .then(({ status, body }) => {
        expect(status).to.equal(409)
        expect(body.detail).to.equal(mensagem)
      })
  })
  cy.request(api(`/planejamentos/aprovacoes/${massa.aprovacoes[1].id}/itens`)).its('body.itens').then(itens => {
    const ordem = itens.find(i => i.ordem_id === item('Pendente').ordem_id)
    expect(ordem.status_ordem).to.equal('PENDENTE')
    expect(ordem.iniciado_em).to.equal(null)
    expect(ordem.tempo_real_execucao_minutos).to.equal(null)
    expect(ordem.versao_tempo_real).to.equal(item('Pendente').versao_tempo_real)
  })
})

When('tentar informar o tempo real {string} na ordem concluída', tempo => {
  abrirTempo('Concluída')
  preencher(tempo)
})

Then('o formulário da US22 deve informar {string} sem gravar', mensagem => {
  dialogo().find('[data-cy="tempo-real-erro"]').should('have.text', mensagem)
  cy.get('@us22Salvar.all').should('have.length', 0)
  cy.request(api(`/planejamentos/aprovacoes/${massa.aprovacoes[1].id}/itens`)).its('body.itens').then(itens => {
    const ordem = itens.find(i => i.ordem_id === item('Concluída').ordem_id)
    expect(ordem.tempo_real_execucao_minutos).to.equal(null)
  })
})

When('registrar uma interrupção de teste para a US22', () => {
  linha('Em execução').contains('button', 'Registrar interrupção').click()
  dialogo().find('textarea').type('Falta de material')
  cy.intercept('POST', '**/api/ordens-producao/*/interrupcoes').as('us22Interrupcao')
  dialogo().contains('button', 'Salvar interrupção').click()
  cy.wait('@us22Interrupcao').its('response.statusCode').should('equal', 201)
  dialogo().contains('li', 'Falta de material').should('be.visible')
  dialogo().find('button[aria-label="Fechar formulário"]').click()
})

When('finalizar a ordem em execução para a US22', () => {
  linha('Em execução').find('[data-cy="finalizar-ordem"]').click()
  cy.intercept('POST', '**/api/ordens-producao/*/finalizar').as('us22Finalizar')
  dialogo().find('[data-cy="confirmar-finalizacao"]').click()
  cy.wait('@us22Finalizar').its('response.statusCode').should('equal', 200)
})

Then('a ordem finalizada deve manter o tempo real e a interrupção', () => {
  linha('Em execução').find('[data-cy="status-ordem"]').should('have.text', 'Concluída')
  valor('Em execução').should('contain.text', '105,5 min')
  linha('Em execução').contains('button', 'Ver interrupções').click()
  dialogo().contains('li', 'Falta de material').should('be.visible')
})

When('acessar a programação da US22 como Planejador', () => {
  cy.request('POST', api('/auth/logout'))
  login('ana')
  cy.visit('/')
  abrirProgramacao()
})

Then('a API deve negar a alteração do tempo real pelo Planejador', () => {
  cy.request({ method: 'PATCH', url: api(`${rota('Concluída')}/tempo-real`),
    body: { tempo_real_execucao_minutos: 120, versao_tempo_real: 1 }, failOnStatusCode: false })
    .its('status').should('equal', 403)
  valor('Concluída').should('contain.text', '110 min')
})

When('abrir o tempo real da ordem em execução e atualizar pela API', () => {
  abrirTempo('Em execução')
  cy.request('PATCH', api(`${rota('Em execução')}/tempo-real`), {
    tempo_real_execucao_minutos: 100, versao_tempo_real: item('Em execução').versao_tempo_real,
  }).its('status').should('equal', 200)
})

When('tentar salvar o valor antigo no formulário da US22', () => preencher('95'))

Then('a tela deve atualizar o tempo real após informar o conflito', () => {
  cy.wait('@us22Salvar').its('response.statusCode').should('equal', 409)
  cy.contains('O tempo real foi alterado. Atualize a consulta antes de tentar novamente.').should('be.visible')
  dialogo().should('not.exist')
  valor('Em execução').should('contain.text', '100 min')
})

After({ tags: '@US22' }, ({ pickle }) => {
  // No Electron headless, o vídeo registra o cenário sem bloquear o resultado na captura manual.
  if (Cypress.browser.name === 'electron' && Cypress.browser.isHeadless) return

  const tag = pickle.tags.find(({ name }) => /^@US22_\d+$/.test(name))
  cy.screenshot(tag.name.slice(1), { capture: 'viewport' })
})
