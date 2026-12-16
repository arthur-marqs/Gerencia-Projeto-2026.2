import { Before, After, Given, When, Then } from '@badeball/cypress-cucumber-preprocessor'

const api = rota => `${Cypress.expose('apiBaseUrl')}${rota}`

let massa, produto, familia, outroProduto, maquina

function listar(rota) {
  return cy.request({ url: api(rota), log: false }).then(({ status, body }) => {
    expect(status).to.equal(200)
    expect(body).to.be.an('array')
    return body
  })
}

function consultarProduto() {
  return listar('/produtos').then(produtos => {
    const atual = produtos.find(p => p.id_produto === produto.id_produto)
    expect(atual, 'produto existente na API').to.exist
    return atual
  })
}

function abrirProdutos() {
  cy.get('[data-cy="menu-produtos"]').click()
  cy.contains('h1', 'Produtos').should('be.visible')
  cy.get('[data-cy="produto-item"]').should('exist')
}

function seletorFamilia() {
  return cy.get(`[data-cy="produto-familia-${produto.id_produto}"]`)
}

function botaoConfirmar() {
  return cy.get(`[data-cy="produto-familia-confirmar-${produto.id_produto}"]`)
}

function botaoRemover() {
  return cy.get(`[data-cy="produto-familia-remover-${produto.id_produto}"]`)
}

function validarRespostaAssociacao(familyId) {
  cy.wait('@sc87Associacao').then(({ request, response }) => {
    expect(request.body).to.deep.equal({ family_id: familyId })
    expect(response.statusCode).to.equal(200)
    expect(response.body.id_produto).to.equal(produto.id_produto)
    expect(response.body.family_id).to.equal(familyId)
  })
}

Before({ tags: '@SC87' }, () => {
  massa = produto = familia = outroProduto = maquina = undefined
  cy.task('e2e:reset', 'matriz-vazia', { log: false }).then(dados => {
    massa = dados
  })
})

After({ tags: '@SC87' }, ({ pickle }) => {
  const nome = pickle.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 -]/g, '')

  cy.screenshot(nome, { capture: 'viewport' })
})

Given('que o Planejador está autenticado para associar produtos a famílias', () => {
  const conta = massa.usuarios.ana
  cy.intercept('POST', api('/auth/login')).as('sc87Login')

  cy.visit('/')
  cy.get('[data-cy="login-email"]').type(conta.email)
  cy.get('[data-cy="login-senha"]').type('SenhaE2E!2026', { log: false })
  cy.get('[data-cy="login-entrar"]').click()
  cy.wait('@sc87Login', { log: false, responseTimeout: 30000 })
    .its('response.statusCode').should('equal', 200)
  cy.contains('h1', `Bem-vindo, ${conta.nome}.`).should('be.visible')

  cy.request({ url: api('/auth/me'), log: false }).then(({ body }) => {
    expect(body.usuario.id).to.equal(conta.id)
    expect(body.usuario.perfis).to.deep.equal(['PLANEJADOR'])
  })
})

Given('existe o produto {string} sem família e a família ativa {string}', (codigoProduto, codigoFamilia) => {
  listar('/produtos').then(produtos => {
    produto = produtos.find(p => p.codigo === codigoProduto)
    expect(produto, 'produto cadastrado').to.exist
    expect(produto.ativo).to.equal(true)
    expect(produto.family_id).to.equal(null)
  })
  listar('/families').then(familias => {
    familia = familias.find(f => f.code === codigoFamilia)
    expect(familia, 'família cadastrada').to.exist
    expect(familia.is_active).to.equal(true)
  })
})

Given('está na tela de produtos para associar uma família', () => {
  abrirProdutos()
  seletorFamilia().should('be.visible').and('have.value', '')
  seletorFamilia().find('option').should(opcoes => {
    const opcao = [...opcoes].find(item => item.value === familia.id)
    expect(opcao, 'família disponível na listagem').to.exist
    expect(opcao.disabled).to.equal(false)
    expect(opcao.textContent.trim()).to.equal(`${familia.code} - ${familia.name}`)
  })
  cy.intercept('PATCH', api(`/produtos/${produto.id_produto}/familia`)).as('sc87Associacao')
})

When('selecionar a família cadastrada para o produto', () => {
  seletorFamilia().select(familia.id).should('have.value', familia.id)
})

Then('a seleção não deve alterar o produto antes da confirmação', () => {
  consultarProduto().then(atual => expect(atual).to.deep.equal(produto))
  cy.get('@sc87Associacao.all').should('have.length', 0)
})

When('confirmar a associação de família do produto', () => {
  botaoConfirmar().should('be.enabled').click()
})

Then('a associação de família deve ser registrada com sucesso', () => {
  validarRespostaAssociacao(familia.id)
  cy.get('[data-cy="produto-associacao-sucesso"]').last()
    .should('be.visible').and('have.text', 'Família associada ao produto com sucesso.')
  seletorFamilia().should('have.value', familia.id)
  consultarProduto().then(atual => expect(atual.family_id).to.equal(familia.id))
})

Then('a família associada deve permanecer salva após recarregar a página', () => {
  cy.reload()
  abrirProdutos()
  seletorFamilia().should('have.value', familia.id)
  consultarProduto().then(atual => expect(atual.family_id).to.equal(familia.id))
})

When('tentar confirmar a associação sem selecionar uma família', () => {
  seletorFamilia().should('have.value', '')
  botaoConfirmar().should('be.enabled').click()
})

Then('deve informar que uma família precisa ser selecionada', () => {
  cy.get('[data-cy="produto-associacao-erro"]').last()
    .should('be.visible').and('have.text', 'Selecione uma família para associar ao produto.')
  cy.get('[data-cy="produto-associacao-sucesso"]').should('not.exist')
  cy.screenshot('SC87-02-mensagem-rejeicao', { capture: 'viewport' })
})

Then('o produto deve permanecer sem família sem enviar a associação', () => {
  consultarProduto().then(atual => expect(atual).to.deep.equal(produto))
  cy.get('@sc87Associacao.all').should('have.length', 0)
  seletorFamilia().should('have.value', '')
  botaoRemover().should('not.exist')
})

When('remover a família associada ao produto', () => {
  botaoRemover().should('be.enabled').click()
})

Then('a remoção da família deve ser registrada com sucesso', () => {
  validarRespostaAssociacao(null)
  cy.get('[data-cy="produto-associacao-sucesso"]').last()
    .should('be.visible').and('have.text', 'Associação de família removida com sucesso.')
  seletorFamilia().should('have.value', '')
  consultarProduto().then(atual => expect(atual).to.deep.equal(produto))
})

Then('o produto deve permanecer sem família após recarregar a página', () => {
  cy.reload()
  abrirProdutos()
  seletorFamilia().should('have.value', '')
  botaoRemover().should('not.exist')
  consultarProduto().then(atual => expect(atual).to.deep.equal(produto))
})

Given('que existe outro produto e uma máquina ativa para testar a compatibilidade', () => {
  cy.request('POST', api('/produtos'), {
    codigo: 'PROD-SC87-B', nome: 'Produto SC87 B', unidade: 'UN',
  }).then(({ status, body }) => {
    expect(status).to.equal(201)
    outroProduto = body
  })
  cy.request('POST', api('/maquinas'), {
    codigo: 'MAQ-SC87', nome: 'Máquina SC87',
  }).then(({ status, body }) => {
    expect(status).to.equal(201)
    maquina = body
  })
  cy.reload()
  abrirProdutos()
  cy.then(() => {
    expect(outroProduto, 'outro produto criado').to.have.property('id_produto')
    expect(maquina, 'máquina criada').to.have.property('id_maquina')
    cy.get(`[data-cy="produto-compatibilidade-${outroProduto.id_produto}"]`).should('be.visible')
  })
})

When('salvar a compatibilidade de máquinas do outro produto', () => {
  cy.intercept('PUT', api(`/produtos/${outroProduto.id_produto}/maquinas`)).as('sc87Compatibilidade')
  cy.get(`[data-cy="produto-compatibilidade-${outroProduto.id_produto}"]`).click()
  cy.get(`[data-cy="compatibilidade-maquina-${maquina.id_maquina}"]`).check()
  cy.get('[data-cy="compatibilidade-salvar"]').click()
  cy.wait('@sc87Compatibilidade').its('response.statusCode').should('equal', 200)
  cy.get('[data-cy="compatibilidade-modal"]').should('not.exist')
  listar('/produtos').then(produtos => {
    const atual = produtos.find(p => p.id_produto === outroProduto.id_produto)
    expect(atual.maquinas_ids).to.include(maquina.id_maquina)
  })
})

Then('a seleção pendente de família deve permanecer visível', () => {
  seletorFamilia().should('have.value', familia.id)
  seletorFamilia().closest('td').should('contain.text', 'Alteração não salva.')
})
