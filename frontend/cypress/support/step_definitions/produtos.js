import { Before, Given, When, Then } from '@badeball/cypress-cucumber-preprocessor'

const API = Cypress.expose('apiBaseUrl')
const SENHA = 'SenhaE2E!2026'

let estado
let produtoAtual
let requisicoesCadastroProduto

Before({ tags: '@US04' }, () => {
  estado = undefined
  produtoAtual = undefined
  requisicoesCadastroProduto = 0

  // Usa a mesma preparação de dados já adotada nos testes de usuários.
  cy.task('e2e:reset', 'normal', { log: false }).then((dados) => {
    estado = dados
  })
})

Given('que estou autenticado como planejador', () => {
  cy.clearCookies()
  cy.visit('/')
  cy.get('[data-cy="login-email"]').should('be.visible')
    .type(estado.usuarios.ana.email)
  cy.get('[data-cy="login-senha"]').type(SENHA, { log: false })
  cy.get('[data-cy="login-entrar"]').click()
  cy.contains('h1', 'Bem-vindo').should('be.visible')
})

When(
  'cadastro um produto com código {string}, nome {string} e unidade {string}',
  (codigo, nome, unidade) => {
    produtoAtual = { codigo: codigo.toUpperCase(), nome, unidade }
    cy.intercept('POST', '**/api/produtos').as('criarProduto')

    cy.get('[data-cy="menu-produtos"]').should('be.visible').click()
    cy.get('[data-cy="produto-codigo"]').should('be.visible').clear().type(codigo)
    cy.get('[data-cy="produto-nome"]').clear().type(nome)
    cy.get('[data-cy="produto-unidade"]').clear().type(unidade)
    cy.get('[data-cy="produto-salvar"]').click()

    cy.wait('@criarProduto').then(({ response }) => {
      expect(response, 'resposta da API ao cadastrar produto').to.exist
      expect(response.statusCode).to.eq(201)
      produtoAtual.id_produto = response.body.id_produto
      expect(response.body.codigo).to.eq(produtoAtual.codigo)
    })
  },
)

Then('o produto deve ser cadastrado com sucesso', () => {
  cy.get('[data-cy="produto-sucesso"]').should('be.visible')
})

Then('o produto deve estar disponível na listagem', () => {
  cy.get('[data-cy="produtos-tabela"]')
    .should('be.visible')
    .and('contain', produtoAtual.codigo)
    .and('contain', produtoAtual.nome)

  cy.request({
    method: 'GET',
    url: `${API}/produtos`,
  }).then((response) => {
    expect(response.status).to.eq(200)
    const produto = response.body.find(
      (item) => item.codigo === produtoAtual.codigo,
    )
    expect(produto, 'produto persistido na API').to.exist
    expect(produto.nome).to.eq(produtoAtual.nome)
    expect(produto.unidade).to.eq(produtoAtual.unidade)
    expect(produto.ativo).to.eq(true)
  })
})

When('cadastro uma ordem de produção para esse produto', () => {
  cy.contains('button', /ordens de produção/i).should('be.visible').click()
  cy.get('#ordem-codigo').should('be.visible').clear().type('OP-E2E-US04-002')
  cy.get('#ordem-produto').select(String(produtoAtual.id_produto))
  cy.get('#ordem-quantidade').clear().type('10')

  cy.intercept('POST', '**/api/ordens-producao').as('criarOrdem')
  cy.contains('button', 'Cadastrar ordem').click()
  cy.wait('@criarOrdem').then(({ response }) => {
    expect(response, 'resposta da API ao cadastrar ordem').to.exist
    expect(response.statusCode).to.eq(201)
  })
})

Then('a ordem deve ser cadastrada com sucesso', () => {
  cy.get('[role="status"]')
    .should('be.visible')
    .and('contain', 'OP-E2E-US04-002')
    .and('contain', 'cadastrada e disponível para planejamento')
})

When('tento cadastrar um produto sem preencher os campos obrigatórios', () => {
  requisicoesCadastroProduto = 0
  cy.intercept('POST', '**/api/produtos', () => {
    requisicoesCadastroProduto += 1
  }).as('tentativaCadastroProduto')

  cy.get('[data-cy="menu-produtos"]').should('be.visible').click()
  cy.get('[data-cy="produto-codigo"]').should('be.visible').clear()
  cy.get('[data-cy="produto-nome"]').clear()
  cy.get('[data-cy="produto-unidade"]').clear()
  cy.get('[data-cy="produto-salvar"]').click()
})

Then('o cadastro do produto deve ser bloqueado', () => {
  cy.contains('Informe o código do produto.').should('be.visible')
  cy.contains('Informe o nome do produto.').should('be.visible')
  cy.contains('Informe a unidade do produto.').should('be.visible')
  cy.then(() => {
    expect(requisicoesCadastroProduto, 'requisições POST feitas com campos vazios').to.eq(0)
  })
})
