import { Given, When, Then } from '@badeball/cypress-cucumber-preprocessor'

const codigo = 'OP-E2E'
const ordemMenu = 'nav[aria-label="Navegação principal"]'
const prazoInput = '#ordem-prazo'
const prioridadeInput = '#ordem-prioridade'
let massa
let estadoAnterior

function ordensUrl() {
  return `${Cypress.expose('apiBaseUrl')}/ordens-producao`
}

function ordemUrl() {
  return `${ordensUrl()}/${massa.ordem_id}`
}

function prazoEm(dias) {
  const data = new Date(`${massa.hoje}T00:00:00Z`)
  data.setUTCDate(data.getUTCDate() + dias)
  return data.toISOString().slice(0, 10)
}

function prazoPara(opcao) {
  return prazoEm({ hoje: 0, futuro: 14, passado: -1 }[opcao])
}

function autenticarApi(conta) {
  return cy.request({
    method: 'POST',
    url: `${Cypress.expose('apiBaseUrl')}/auth/login`,
    body: { email: conta.email, password: 'SenhaE2E!2026' },
    log: false,
  }).its('status', { log: false }).should('equal', 200)
}

function abrirLista() {
  cy.contains(`${ordemMenu} button`, /^Ordens de produção$/).click()
}

function linhaDaOrdem() {
  return cy.contains('tbody td', new RegExp(`^${codigo}$`)).closest('tr')
}

function guardarEstadoAnterior() {
  return cy.request(ordemUrl()).its('body').then(ordem => { estadoAnterior = ordem })
}

function verificarOrdemUnica() {
  cy.request(ordensUrl()).its('body').should(ordens => {
    expect(ordens.map(ordem => ordem.id_ordem), 'identificadores persistidos').to.deep.equal([massa.ordem_id])
  })
}

function enviarEdicaoCompleta(prazo, prioridade) {
  const { codigo, produto_id, quantidade, duracao_estimada_minutos } = estadoAnterior
  const anterior = {
    codigo, produto_id, quantidade, duracao_estimada_minutos,
    prazo: estadoAnterior.prazo,
    prioridade: estadoAnterior.prioridade,
  }
  return cy.request({
    method: 'PUT',
    url: `${ordemUrl()}/dados`,
    body: { ...anterior, prazo, prioridade, anterior },
    failOnStatusCode: false,
  })
}

Given('que existe uma ordem pendente e sem vínculos para a US08', () => {
  cy.task('e2e:reset', 'prazo-prioridade', { log: false }).then(dados => {
    massa = dados
    estadoAnterior = null
  })
})

Given('que o Planejador está autenticado para a US08', () => {
  autenticarApi(massa.usuarios.ana)
  cy.visit('/')
})

Given('que o Operador está autenticado para a US08', () => {
  autenticarApi(massa.usuarios.ana)
  guardarEstadoAnterior()
  cy.request('POST', `${Cypress.expose('apiBaseUrl')}/auth/logout`)
  autenticarApi(massa.usuarios.operador)
  cy.visit('/')
  cy.contains('h1', `Bem-vindo, ${massa.usuarios.operador.nome}.`).should('be.visible')
})

Given('que a ordem está sem prazo e prioridade', () => {
  guardarEstadoAnterior().then(() => {
    expect(estadoAnterior).to.include({ prazo: null, prioridade: null })
  })
})

Given('que a ordem tem prazo e prioridade definidos', () => {
  cy.request('PUT', ordemUrl(), { prazo: prazoEm(7), prioridade: 'Média' })
    .its('status').should('equal', 200)
  guardarEstadoAnterior()
})

When('editar a ordem com prazo {string} e prioridade {string}', (opcao, prioridade) => {
  abrirLista()
  linhaDaOrdem().contains('button', /^Editar$/).click()
  cy.get('dialog').should('contain.text', codigo)
  cy.get(prazoInput).clear()
  if (opcao !== 'ausente') cy.get(prazoInput).type(prazoPara(opcao))
  cy.get(prioridadeInput).select(prioridade)
})

When('confirmar a edição da US08', () => {
  cy.intercept('PUT', '**/api/ordens-producao/**').as('us08Edicao')
  cy.contains('dialog button[type="submit"]', 'Salvar alterações').click()
})

Then('a ordem deve persistir com prazo {string} e prioridade {string}', (opcao, prioridade) => {
  const prazo = prazoPara(opcao)
  cy.wait('@us08Edicao').then(({ request, response }) => {
    expect(new URL(request.url).pathname).to.equal(`/api/ordens-producao/${massa.ordem_id}/dados`)
    expect(response.statusCode).to.equal(200)
  })
  cy.get('dialog').should('not.exist')
  cy.reload()
  abrirLista()
  linhaDaOrdem().within(() => {
    cy.contains('td', prazo.split('-').reverse().join('/')).should('be.visible')
    cy.contains('td', prioridade).should('be.visible')
  })
  cy.request(ordemUrl()).its('body').should('deep.equal', { ...estadoAnterior, prazo, prioridade })
  verificarOrdemUnica()
})

Then('o formulário deve informar {string} no campo {string}', (mensagem, campo) => {
  cy.get(`#ordem-${campo}`).should('have.attr', 'aria-invalid', 'true')
  cy.get(`#ordem-${campo}-erro`).should('be.visible').and('have.text', mensagem)
})

Then('a edição da US08 não deve ser enviada', () => {
  cy.get('@us08Edicao.all').should('have.length', 0)
})

Then('a API de edição deve rejeitar o mesmo prazo {string} e prioridade {string} com {string}', (opcao, prioridade, mensagem) => {
  enviarEdicaoCompleta(opcao === 'ausente' ? null : prazoPara(opcao), prioridade || null)
    .then(({ status, body }) => {
      expect(status).to.equal(422)
      expect(body.detail).to.equal(mensagem)
    })
})

Then('a ordem deve conservar os dados anteriores', () => {
  cy.request(ordemUrl()).its('body').should('deep.equal', estadoAnterior)
  verificarOrdemUnica()
})

When('enviar {string} como {string} para a API da US08', (valor, campo) => {
  cy.request({
    method: 'PUT',
    url: ordemUrl(),
    body: { prazo: prazoPara('futuro'), prioridade: 'Alta', [campo]: valor },
    failOnStatusCode: false,
  }).as('us08Resposta')
})

Then('a API deve rejeitar o campo {string} com HTTP 422', campo => {
  cy.get('@us08Resposta').then(({ status, body }) => {
    expect(status).to.equal(422)
    expect(body.detail).to.have.length(1)
    expect(body.detail[0].loc).to.deep.equal(['body', campo])
    if (campo === 'prioridade') expect(body.detail[0].msg).to.include('Uma prioridade válida')
  })
})

When('a ordem for excluída antes de confirmar a edição da US08', () => {
  cy.request('DELETE', ordemUrl()).its('status').should('equal', 204)
})

Then('o sistema deve informar que a ordem não foi encontrada', () => {
  cy.wait('@us08Edicao').its('response.statusCode').should('equal', 404)
  cy.get('dialog [role="alert"]').should('have.text', 'Ordem de produção não encontrada.')
})

Then('nenhuma ordem deve ser recriada', () => {
  cy.request(ordensUrl()).its('body').should('deep.equal', [])
})

When('tentar alterar o prazo e a prioridade pela API da US08', () => {
  enviarEdicaoCompleta(prazoPara('futuro'), 'Alta').as('us08Resposta')
})

Then('a API deve negar a edição e o menu de ordens deve estar indisponível', () => {
  cy.get('@us08Resposta').then(({ status, body }) => {
    expect(status).to.equal(403)
    expect(body.detail).to.equal('Acesso não autorizado para este perfil.')
  })
  cy.contains(`${ordemMenu} button`, /^Ordens de produção$/).should('not.exist')
  cy.request('POST', `${Cypress.expose('apiBaseUrl')}/auth/logout`)
  autenticarApi(massa.usuarios.ana)
})
