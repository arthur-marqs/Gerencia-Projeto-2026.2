# language: pt
@US04 @regressao
Funcionalidade: Cadastro de produtos
  Como planejador
  Quero cadastrar produtos
  Para utilizá-los no planejamento da produção

  Contexto:
    Dado que estou autenticado como planejador

  Cenário: CT04-01 - Cadastrar produto com dados válidos
    Quando cadastro um produto com código "prd-e2e-001", nome "Produto E2E" e unidade "un"
    Então o produto deve ser cadastrado com sucesso
    E o produto deve estar disponível na listagem

  Cenário: CT04-02 - Utilizar produto cadastrado em uma ordem de produção
    Quando cadastro um produto com código "prd-e2e-002", nome "Produto para Ordem" e unidade "un"
    E cadastro uma ordem de produção para esse produto
    Então a ordem deve ser cadastrada com sucesso

  Cenário: CT04-03 - Impedir cadastro com campos obrigatórios vazios
    Quando tento cadastrar um produto sem preencher os campos obrigatórios
    Então o cadastro do produto deve ser bloqueado

