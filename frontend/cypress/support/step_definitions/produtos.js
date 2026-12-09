import { Before, After, Given, When, Then } from '@badeball/cypress-cucumber-preprocessor'

const NAV = 'nav[aria-label="Navegação principal"]'
const campo = nome => `[data-cy="produto-${nome}"]`
const api = rota => `${Cypress.expose('apiBaseUrl')}${rota}`
let massa, anteriores, criado, original

function listar() {
  return cy.request({ url: api('/produtos'), log: false }).then(({ status, body }) => {
    expect(status).to.equal(200)
    expect(body).to.be.an('array')
    return body
  })
}

function abrirProdutos() {
  cy.get('[data-cy="menu-produtos"]').click()
  cy.contains('h1', 'Produtos').should('be.visible')
  cy.get('[data-cy="produto-item"]').should('exist')
}

function preencher(dados) {
  cy.get(campo('novo')).click()
  for (const [nome, valor] of Object.entries(dados)) {
    cy.get(campo(nome)).clear()
    if (valor) cy.get(campo(nome)).type(valor)
  }
  cy.get(campo('salvar')).click()
}

function conferirLinha(codigo, nome, unidade) {
  cy.contains('[data-cy="produto-item"] td', new RegExp(`^${codigo}$`)).closest('tr').should(linha => {
    const celulas = linha.find('td')
    expect(celulas.eq(1).text().trim()).to.equal(nome)
    expect(celulas.eq(2).text().trim()).to.equal(unidade)
  })
}

Before({ tags: '@SC93' }, () => {
  massa = anteriores = criado = original = undefined
  cy.task('e2e:reset', 'normal', { log: false }).then(dados => { massa = dados })
})

After({ tags: '@SC93' }, ({ pickle }) => {
  const nome = pickle.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9 -]/g, '')
  cy.screenshot(nome, { capture: 'viewport' })
})

Given('que o Planejador está autenticado para cadastrar produtos', () => {
  const conta = massa.usuarios.ana
  cy.intercept('POST', api('/auth/login')).as('sc93Login')
  cy.visit('/')
  cy.get('[data-cy="login-email"]').type(conta.email)
  cy.get('[data-cy="login-senha"]').type('SenhaE2E!2026', { log: false })
  cy.get('[data-cy="login-entrar"]').click()
  cy.wait('@sc93Login', { log: false, responseTimeout: 30000 }).its('response.statusCode').should('equal', 200)
  cy.contains('h1', `Bem-vindo, ${conta.nome}.`).should('be.visible')
  cy.request({ url: api('/auth/me'), log: false }).then(({ body }) => {
    expect(body.usuario.id).to.equal(conta.id)
    expect(body.usuario.perfis).to.deep.equal(['PLANEJADOR'])
  })
})
Given('está na tela de cadastro de produtos', abrirProdutos)

When('cadastrar o produto {string} com nome {string} e unidade {string}', (codigo, nome, unidade) => {
  cy.intercept('POST', api('/produtos')).as('sc93Cadastro')
  preencher({ codigo, nome, unidade })
  cy.wait('@sc93Cadastro').then(({ response }) => {
    expect(response.statusCode).to.equal(201)
    expect(response.body).to.include({ codigo, nome, unidade, ativo: true })
    criado = response.body
  })
})
Then('o cadastro do produto deve ser realizado com sucesso', () => {
  cy.get(campo('sucesso')).should('be.visible').and('have.text', 'Produto cadastrado com sucesso.')
})
Then('o produto {string} deve aparecer na listagem com nome {string} e unidade {string}', conferirLinha)
Then('o produto deve permanecer cadastrado após recarregar a página', () => {
  cy.reload()
  abrirProdutos()
  conferirLinha(criado.codigo, criado.nome, criado.unidade)
  listar().then(produtos => expect(produtos.find(p => p.id_produto === criado.id_produto)).to.deep.equal(criado))
})
When('acessar a tela de ordens de produção para cadastrar uma ordem', () => {
  cy.contains(`${NAV} button`, 'Ordens de produção').click()
  cy.contains('button', '+ Nova ordem', { timeout: 30000 }).should('be.enabled').click()
  cy.contains('dialog[open] h2', 'Cadastrar ordem').should('be.visible')
})
Then('o produto {string} deve estar disponível para seleção na ordem de produção', codigo => {
  expect(criado.codigo).to.equal(codigo)
  cy.get('#ordem-produto').should('be.enabled').find('option').should(opcoes => {
    const opcao = [...opcoes].find(item => item.value === criado.id_produto)
    expect(opcao).to.exist
    expect(opcao.textContent).to.equal(`${codigo} — ${criado.nome} (${criado.unidade})`)
  })
  cy.get('#ordem-produto').select(criado.id_produto).should('have.value', criado.id_produto)
})
When('tentar cadastrar um produto sem preencher o campo {string}', ausente => {
  const dados = { codigo: 'SC93-INVALIDO', nome: 'Produto inválido', unidade: 'UN' }
  expect(dados).to.have.property(ausente)
  dados[ausente] = ''
  listar().then(produtos => { anteriores = produtos })
  cy.intercept('POST', api('/produtos')).as('sc93Invalido')
  preencher(dados)
})
Then('deve apresentar a mensagem de validação {string}', mensagem => {
  cy.contains('form p', mensagem).should('be.visible')
})
Then('nenhum novo produto deve ser cadastrado', () => {
  listar().then(produtos => expect(produtos).to.deep.equal(anteriores))
  cy.get('@sc93Invalido.all').should('have.length', 0)
  cy.get(campo('sucesso')).should('not.exist')
  cy.get('[data-cy="produto-item"]').should('have.length', anteriores.length)
})
Given('que existe um produto cadastrado com código {string}', codigo => {
  listar().then(produtos => {
    anteriores = produtos
    original = produtos.find(p => p.codigo === codigo)
    expect(original).to.exist
  })
})
When('tentar cadastrar outro produto com o código {string}', codigo => {
  cy.intercept('POST', api('/produtos')).as('sc93Duplicado')
  preencher({ codigo, nome: 'Produto duplicado SC93', unidade: 'KG' })
})
Then('o cadastro duplicado deve ser rejeitado', () => {
  cy.wait('@sc93Duplicado').its('response.statusCode').should('equal', 409)
  cy.get(campo('erro')).should('be.visible').and('contain.text', 'Já existe um produto com este código.')
  cy.get(campo('sucesso')).should('not.exist')
})
Then('o produto original deve permanecer inalterado', () => {
  listar().then(produtos => expect(produtos).to.deep.equal(anteriores))
  conferirLinha(original.codigo, original.nome, original.unidade)
})
