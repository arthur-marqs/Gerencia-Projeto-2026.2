import { Before, After, Given, When, Then } from '@badeball/cypress-cucumber-preprocessor'

const API = 'http://localhost:8000/api'
const SENHA = 'SenhaE2E!2026'
const NAVEGACAO = 'nav[aria-label="Navegação principal"]'
const MENUS_PLANEJADOR = [
  'Dashboard', 'Produtos', 'Famílias de produtos', 'Ordens de produção',
  'Tempos de setup', 'Matriz de setup', 'Planejamento da produção', 'Máquinas',
  'Execução da produção', 'Histórico da Produção', 'Indicadores',
]
const MENUS_OPERADOR = ['Dashboard', 'Execução da produção']
const MENUS_ADMIN = ['Dashboard', 'Usuários']
const CONTAS = { planejador: 'ana', operador: 'operador', administrador: 'admin_exclusivo' }
let massa
let conta
let resposta
let estadoAnterior

function requisitar(method, rota, body) {
  return cy.request({ method, url: API + rota, ...(body ? { body } : {}), failOnStatusCode: false, log: false })
}

function conferirSessao() {
  return requisitar('GET', '/auth/me').then(({ status, body }) => {
    expect(status).to.equal(200)
    expect(body.usuario.id).to.equal(conta.id)
    expect(body.usuario.perfis).to.have.members(conta.perfis)
  })
}

function entrar() {
  cy.clearCookies()
  cy.intercept('POST', `${API}/auth/login`).as('sc85Login')
  cy.visit('/')
  cy.get('[data-cy="login-entrar"]', { timeout: 30000 }).should('be.visible')
  // A montagem do React pode cancelar consultas /me; valide a sessão real.
  requisitar('GET', '/auth/me').its('status').should('equal', 401)
  cy.get('[data-cy="login-email"]').type(conta.email)
  cy.get('[data-cy="login-senha"]').type(SENHA, { log: false })
  cy.get('[data-cy="login-entrar"]').click()
  cy.wait('@sc85Login', { responseTimeout: 30000, log: false }).its('response.statusCode').should('equal', 200)
  cy.contains('h1', `Bem-vindo, ${conta.nome}.`, { timeout: 30000 }).should('be.visible')
  conferirSessao()
}

function conferirMenus(esperados) {
  cy.get(NAVEGACAO).should('be.visible').find('button').should(botoes => {
    expect([...botoes].map(botao => botao.textContent.trim())).to.have.members(esperados)
  })
}

function abrirPagina(menu, titulo = menu) {
  cy.contains(`${NAVEGACAO} button`, menu).should('be.visible').click()
  cy.contains('h1', titulo).should('be.visible')
}

function inspecionar() {
  return cy.task('e2e:inspecionar-controle-acesso', null, { log: false })
}

Before({ tags: '@SC85' }, () => {
  massa = conta = resposta = estadoAnterior = undefined
  cy.task('e2e:reset', 'controle-acesso', { log: false }).then(dados => { massa = dados })
})

After({ tags: '@SC85' }, ({ pickle }) => {
  const nome = pickle.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9 -]/g, '').slice(0, 150)
  cy.screenshot(nome, { capture: 'viewport' })
})

Given('que um usuário possui exclusivamente o perfil de planejador', () => { conta = massa.usuarios.ana })
Given('que um usuário possui exclusivamente o perfil de operador', () => { conta = massa.usuarios.operador })
Given('que um usuário possui exclusivamente o perfil de administrador', () => { conta = massa.usuarios.admin_exclusivo })
Given('que um usuário possui os perfis de administrador e planejador', () => { conta = massa.usuarios.admin })
Given('que um usuário está autenticado exclusivamente como {string}', perfil => {
  conta = massa.usuarios[CONTAS[perfil]]
  expect(conta.perfis).to.have.length(1)
  entrar()
})

When('realizar o login no SetupFlow', entrar)

Then('deve visualizar os menus permitidos ao planejador', () => conferirMenus(MENUS_PLANEJADOR))
Then('deve conseguir acessar as páginas de planejamento', () => {
  abrirPagina('Planejamento da produção')
  cy.get('[data-cy="novo-planejamento"]').should('be.visible')
  abrirPagina('Execução da produção')
  cy.get('[data-cy="aprovar-planejamento"]').should('not.exist')
  cy.contains('h2', 'Planejamentos aprovados').should('be.visible')
  abrirPagina('Planejamento da produção')
  cy.get('[data-cy="abrir-aprovacao-legada"]').should('be.visible')
})
Then('não deve visualizar o menu Usuários', () => cy.get('[data-cy="menu-usuarios"]').should('not.exist'))

Then('deve visualizar os menus permitidos ao operador', () => conferirMenus(MENUS_OPERADOR))
Then('deve conseguir consultar a execução da produção', () => {
  abrirPagina('Execução da produção')
  cy.contains('h2', 'Planejamentos aprovados').should('be.visible')
  requisitar('GET', '/planejamentos/aprovacoes').its('status').should('equal', 200)
})
Then('não deve visualizar a opção de aprovar planejamento', () => cy.get('[data-cy="aprovar-planejamento"]').should('not.exist'))
Then('não deve visualizar os menus exclusivos dos demais perfis', () => conferirMenus(MENUS_OPERADOR))

Then('deve visualizar os menus permitidos ao administrador', () => conferirMenus(MENUS_ADMIN))
Then('deve conseguir acessar o gerenciamento de usuários', () => {
  abrirPagina('Usuários')
  cy.get('[data-cy="usuario-linha"]').should('exist')
})
Then('não deve visualizar os menus de planejamento e execução', () => conferirMenus(MENUS_ADMIN))

Then('deve visualizar os menus permitidos aos dois perfis', () => conferirMenus([...MENUS_PLANEJADOR, 'Usuários']))
Then('deve conseguir acessar produtos e o gerenciamento de usuários', () => {
  abrirPagina('Produtos')
  cy.get('[data-cy="produto-item"]').should('exist')
  abrirPagina('Usuários')
  cy.get('[data-cy="usuario-linha"]').should('exist')
})

When('solicitar a operação protegida {string} diretamente pela API', operacao => {
  const operacoes = {
    'consultar produtos': ['GET', '/produtos'],
    'cadastrar produto': ['POST', '/produtos', { codigo: 'SC85-BLOQUEADO', nome: 'Produto bloqueado', unidade: 'UN' }],
    'aprovar planejamento': ['POST', '/planejamentos/aprovacoes', {
      origem: 'manual', origem_id: massa.planejamento_id, ordens_ids: [massa.ordem_id],
    }],
    'consultar usuários': ['GET', '/usuarios'],
  }
  expect(operacoes).to.have.property(operacao)
  inspecionar().then(dados => { estadoAnterior = dados })
  requisitar(...operacoes[operacao]).then(dados => { resposta = dados })
})
Then('a operação deve ser rejeitada com status 403', () => {
  expect(resposta.status).to.equal(403)
  expect(resposta.body.detail).to.equal('Acesso não autorizado para este perfil.')
})
Then('os dados relacionados à operação devem permanecer inalterados', () => {
  inspecionar().should('deep.equal', estadoAnterior)
})
Then('a sessão do usuário deve continuar válida', () => {
  conferirSessao()
  cy.contains('h1', 'Bem-vindo').should('be.visible')
})

When('sua sessão for removida do navegador', () => {
  cy.getCookie('setupflow_session', { log: false }).should('exist')
  cy.clearCookie('setupflow_session', { log: false })
})
When('a aplicação for recarregada', () => cy.reload())
Then('deve retornar para a tela de login', () => cy.get('[data-cy="login-entrar"]').should('be.visible'))
Then('não deve visualizar a navegação autenticada', () => cy.get(NAVEGACAO).should('not.exist'))
Then('a consulta de produtos pela API deve retornar 401', () => requisitar('GET', '/produtos').its('status').should('equal', 401))
