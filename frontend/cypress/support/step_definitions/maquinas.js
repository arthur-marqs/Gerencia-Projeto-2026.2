import { Before, Given, Then, When } from '@badeball/cypress-cucumber-preprocessor'

const menuMaquinas = '[data-cy="menu-maquinas"]'
const campo = nome => cy.get(`[data-cy="maquina-${nome}"]`)
const api = rota => `${Cypress.expose('apiBaseUrl')}${rota}`
const linha = codigo => cy.contains('[data-cy="maquina-item"] td:first-child', codigo).closest('tr')
const sucesso = mensagem => campo('sucesso').last().should('be.visible').and('have.text', mensagem)

function visitarMaquinas() {
  cy.visit('/')
  cy.get(menuMaquinas).click()
  return cy.contains('h1', /^Máquinas$/).should('be.visible')
}

function verificarStatus(alias, status) {
  return cy.wait(`@${alias}`).its('response.statusCode').should('equal', status)
}

function confirmarAcao(codigo, botao, mensagem) {
  linha(codigo).contains('button', botao).click()
  campo('confirmacao-texto').should('be.visible').and('include.text', mensagem)
  return campo('confirmar-acao').click()
}

function cancelarAcao(codigo, botao, mensagem, metodo, alias) {
  cy.intercept(metodo, api(metodo === 'PATCH' ? '/maquinas/*/status' : '/maquinas/*')).as(alias)
  linha(codigo).contains('button', botao).click()
  campo('confirmacao-texto').should('be.visible').and('include.text', mensagem)
  campo('cancelar-acao').click()
  campo('confirmacao-texto').should('not.exist')
  return cy.get(`@${alias}.all`).should('have.length', 0)
}

function alterarDisponibilidade(codigo, ativo) {
  const acao = ativo ? 'ativar' : 'inativar'
  cy.intercept('PATCH', api('/maquinas/*/status')).as('alterarDisponibilidadeUS03')
  confirmarAcao(codigo, ativo ? /^Ativar$/ : /^Inativar$/, `Deseja ${acao} a máquina ${codigo}?`)
  cy.wait('@alterarDisponibilidadeUS03').its('response').should(({ statusCode, body }) => {
    expect(statusCode).to.equal(200)
    expect(body).to.include({ codigo, ativo })
  })
  return sucesso(ativo ? 'Máquina ativada com sucesso.' : 'Máquina inativada com sucesso.')
}

Before({ tags: '@US03 and not @US15' }, () => {
  cy.task('e2e:reset', 'normal', { log: false }).as('dadosUS03')
})

function autenticar(conta) {
  return cy.get('@dadosUS03').then(({ usuarios }) => {
    return cy.request({
      method: 'POST',
      url: api('/auth/login'),
      body: { email: usuarios[conta].email, password: 'SenhaE2E!2026' },
      log: false,
    }).its('status').should('equal', 200)
  })
}

Given('que o Planejador está autenticado para gerenciar máquinas', () => autenticar('ana'))

Given('que existe a máquina {string} com nome {string}', (codigo, nome) => {
  return cy.request('POST', api('/maquinas'), { codigo, nome }).its('status').should('equal', 201)
})

Given('que o Planejador abriu o cadastro de máquinas', visitarMaquinas)
When('reabrir a listagem de máquinas', visitarMaquinas)

When('abrir a edição da máquina {string}', codigo => {
  linha(codigo).contains('button', /^Editar$/).click()
  cy.contains('h2', 'Editar máquina').should('be.visible')
  campo('codigo').should('have.value', codigo)
})

When('salvar a máquina com código {string}, nome {string} e descrição {string}', (codigo, nome, descricao) => {
  // O formulário agora abre em um modal; a edição já abre o mesmo formulário.
  cy.get('body').then($body => {
    if (!$body.find('dialog[open]').length) campo('nova').click()
  })
  cy.intercept('POST', api('/maquinas')).as('cadastrarMaquinaUS03')
  cy.intercept('PUT', api('/maquinas/*')).as('editarMaquinaUS03')
  for (const [nomeCampo, valor] of Object.entries({ codigo, nome, descricao })) {
    campo(nomeCampo).clear()
    if (valor) campo(nomeCampo).type(valor)
  }
  campo('salvar').click()
})

Then('o cadastro da máquina deve ser confirmado', () => {
  verificarStatus('cadastrarMaquinaUS03', 201)
  return sucesso('Máquina cadastrada com sucesso.')
})

Then('a edição da máquina deve ser confirmada', () => {
  verificarStatus('editarMaquinaUS03', 200)
  return sucesso('Máquina atualizada com sucesso.')
})

Then('a API deve rejeitar o cadastro duplicado', () => {
  verificarStatus('cadastrarMaquinaUS03', 409)
  return cy.get('dialog [data-cy="maquina-erro"]').should('be.visible').and('have.text', 'Já existe uma máquina com este código.')
})

Then('o campo da máquina {string} deve indicar {string}', (nomeCampo, mensagem) => {
  campo(nomeCampo).should('have.attr', 'aria-invalid', 'true')
  cy.contains('form p', mensagem).should('be.visible')
})

Then('nenhum cadastro de máquina deve ter sido enviado à API', () => {
  return cy.get('@cadastrarMaquinaUS03.all').should('have.length', 0)
})

Then('a listagem de máquinas deve estar vazia', () => {
  return cy.contains('Nenhuma máquina cadastrada.').should('be.visible')
})

Then('a listagem de máquinas deve conter {int} registro', total => {
  return campo('item').should('have.length', total)
})

Then('a máquina {string} deve constar como {string} com nome {string} e descrição {string}', (codigo, status, nome, descricao) => {
  return linha(codigo).find('td').should(celulas => {
    expect(celulas.toArray().slice(0, 4).map(celula => celula.textContent.trim()))
      .to.deep.equal([codigo, nome, descricao, status])
  })
})

When('inativar a máquina {string} pela tela de máquinas', codigo => alterarDisponibilidade(codigo, false))
When('reativar a máquina {string} pela tela de máquinas', codigo => alterarDisponibilidade(codigo, true))

When('cancelar a exclusão da máquina {string}', codigo => (
  cancelarAcao(codigo, /^Excluir$/, `Deseja excluir definitivamente a máquina ${codigo}?`, 'DELETE', 'cancelarExclusaoUS03')
))

When('cancelar a inativação da máquina {string}', codigo => (
  cancelarAcao(codigo, /^Inativar$/, `Deseja inativar a máquina ${codigo}?`, 'PATCH', 'cancelarInativacaoUS03')
))

When('cancelar a ativação da máquina {string}', codigo => (
  cancelarAcao(codigo, /^Ativar$/, `Deseja ativar a máquina ${codigo}?`, 'PATCH', 'cancelarAtivacaoUS03')
))

When('confirmar a exclusão da máquina {string}', codigo => {
  cy.intercept('DELETE', api('/maquinas/*')).as('excluirMaquinaUS03')
  return confirmarAcao(codigo, /^Excluir$/, `Deseja excluir definitivamente a máquina ${codigo}?`)
})

Then('a exclusão da máquina deve ser confirmada', () => {
  verificarStatus('excluirMaquinaUS03', 204)
  return sucesso('Máquina excluída com sucesso.')
})

Then('a exclusão deve ser bloqueada pelo vínculo da máquina', () => {
  verificarStatus('excluirMaquinaUS03', 409)
  return campo('erro').last().should('be.visible').and('contain.text', 'A máquina possui registros vinculados')
})

When('acessar o SetupFlow como Operador para consultar máquinas', () => {
  autenticar('operador')
  cy.visit('/')
  return cy.contains('h1', /^Bem-vindo, Operador E2E\.$/).should('be.visible')
})

Then('o menu de máquinas deve estar indisponível', () => cy.get(menuMaquinas).should('not.exist'))

Then('a API deve negar a consulta de máquinas ao Operador', () => {
  return cy.request({ url: api('/maquinas'), failOnStatusCode: false })
    .its('status').should('equal', 403)
})
