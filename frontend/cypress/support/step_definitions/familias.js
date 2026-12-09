import { Before, After, Given, When, Then } from '@badeball/cypress-cucumber-preprocessor'

const NAV = 'nav[aria-label="Navegação principal"]'

const api = rota => `${Cypress.expose('apiBaseUrl')}${rota}`

const CAMPOS = {
  codigo: '#family-code',
  nome: '#family-name',
}

let massa
let familiaCriada

function listarFamilias() {
  return cy.request({
    url: api('/families'),
    log: false,
  }).then(({ status, body }) => {
    expect(status).to.equal(200)
    expect(body).to.be.an('array')
    return body
  })
}

Before({ tags: '@US05' }, () => {
  massa = undefined
  familiaCriada = undefined

  cy.task('e2e:reset', 'normal', { log: false })
    .then(dados => {
      massa = dados
    })
})

After({ tags: '@US05' }, ({ pickle }) => {
  const nome = pickle.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 -]/g, '')

  cy.screenshot(nome, { capture: 'viewport' })
})

Given('que o Planejador está autenticado no SetupFlow', () => {
  const conta = massa.usuarios.ana

  cy.intercept('POST', api('/auth/login')).as('us05Login')

  cy.visit('/')

  cy.get('[data-cy="login-email"]').type(conta.email)
  cy.get('[data-cy="login-senha"]').type('SenhaE2E!2026', { log: false })
  cy.get('[data-cy="login-entrar"]').click()

  cy.wait('@us05Login', {
    log: false,
    responseTimeout: 30000,
  }).its('response.statusCode').should('equal', 200)

  cy.contains('h1', `Bem-vindo, ${conta.nome}.`).should('be.visible')

  cy.request({
    url: api('/auth/me'),
    log: false,
  }).then(({ body }) => {
    expect(body.usuario.id).to.equal(conta.id)
    expect(body.usuario.perfis).to.deep.equal(['PLANEJADOR'])
  })
})

Given('está na tela de famílias de produtos', () => {
  cy.intercept('GET', api('/families')).as('us05ListarFamilias')

  cy.contains(`${NAV} button`, 'Famílias de produtos').click()

  cy.contains('h1', 'Famílias de produtos').should('be.visible')
  cy.contains('button', 'Nova família').click()
  cy.contains('h2', 'Cadastrar família').should('be.visible')

  cy.wait('@us05ListarFamilias')
    .its('response.statusCode')
    .should('equal', 200)
})

When(
  'cadastrar a família com código {string}, nome {string} e descrição {string}',
  (codigo, nome, descricao) => {
    cy.intercept('POST', api('/families')).as('us05Cadastro')

    cy.get('#family-code').clear().type(codigo)
    cy.get('#family-name').clear().type(nome)
    cy.get('#family-description').clear().type(descricao)

    cy.contains('button[type="submit"]', 'Cadastrar família').click()

    cy.wait('@us05Cadastro').then(({ response }) => {
      expect(response.statusCode).to.equal(201)

      expect(response.body).to.include({
        code: codigo,
        name: nome,
        description: descricao,
        is_active: true,
      })

      expect(response.body.id).to.be.a('string').and.not.be.empty

      familiaCriada = response.body
    })
  },
)

Then('o cadastro da família deve ser realizado com sucesso', () => {
  cy.get('[data-cy="familia-sucesso"]')
    .last()
    .should('be.visible')
    .and(
      'contain.text',
      `Família "${familiaCriada.name}" cadastrada com sucesso.`,
    )

  cy.contains('td', familiaCriada.code)
    .closest('tr')
    .should('contain.text', familiaCriada.name)
})

Then('a família cadastrada deve estar disponível para associação a produtos', () => {
  cy.intercept('GET', api('/produtos')).as('us05ListarProdutos')
  cy.intercept('GET', api('/families')).as('us05FamiliasNosProdutos')

  cy.contains(`${NAV} button`, 'Produtos').click()

  cy.contains('h1', 'Produtos').should('be.visible')

  cy.wait('@us05ListarProdutos')
    .its('response.statusCode')
    .should('equal', 200)

  cy.wait('@us05FamiliasNosProdutos')
    .its('response.statusCode')
    .should('equal', 200)

  cy.contains('[data-cy="produto-item"]', 'PROD-E2E')
    .find('select')
    .find('option')
    .should(opcoes => {
      const opcao = [...opcoes].find(
        item => item.value === familiaCriada.id,
      )

      expect(opcao, 'família cadastrada disponível no seletor').to.exist

      expect(opcao.textContent.trim()).to.equal(
        `${familiaCriada.code} - ${familiaCriada.name}`,
      )
    })
})

When(
  'tentar cadastrar uma família sem preencher o campo obrigatório {string}',
  campo => {
    expect(CAMPOS).to.have.property(campo)

    cy.get('#family-code').clear()
    cy.get('#family-name').clear()
    cy.get('#family-description').clear()

    if (campo === 'codigo') {
      cy.get('#family-name').type('Família inválida US05')
    } else {
      cy.get('#family-code').type('FAM-US05-INVALIDA')
    }

    cy.intercept('POST', api('/families')).as('us05CadastroInvalido')

    cy.get('button[type="submit"]').click()
  },
)

Then('o navegador deve indicar que o campo {string} é obrigatório', campo => {
  const seletor = CAMPOS[campo]

  expect(seletor).to.exist

  cy.get(seletor).should($input => {
    const elemento = $input[0]

    expect(elemento.validity.valueMissing).to.be.true
    expect(elemento.validationMessage).to.not.be.empty
  })
})

Then('nenhuma família deve ser cadastrada', () => {
  cy.get('@us05CadastroInvalido.all').should('have.length', 0)

  listarFamilias().then(familias => {
    expect(familias).to.have.length(0)
  })

  cy.get('[data-cy="familia-sucesso"]').should('not.exist')
})
