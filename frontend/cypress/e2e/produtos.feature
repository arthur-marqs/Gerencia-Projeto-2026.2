# language: pt
@US04 @SC93 @regressao
Funcionalidade: Cadastrar produtos
  Como Planejador de Produção
  Quero cadastrar produtos com seus dados obrigatórios
  Para utilizá-los nas ordens de produção

  Contexto:
    Dado que o Planejador está autenticado para cadastrar produtos
    E está na tela de cadastro de produtos

  @SC93-01 @smoke
  Cenário: Cadastrar produto com dados válidos
    Quando cadastrar o produto "PROD-SC93" com nome "Produto SC93" e unidade "UN"
    Então o cadastro do produto deve ser realizado com sucesso
    E o produto "PROD-SC93" deve aparecer na listagem com nome "Produto SC93" e unidade "UN"
    E o produto deve permanecer cadastrado após recarregar a página

  @SC93-02
  Cenário: Disponibilizar produto cadastrado nas ordens de produção
    Quando cadastrar o produto "PROD-ORDEM" com nome "Produto para Ordem" e unidade "UN"
    Então o cadastro do produto deve ser realizado com sucesso
    Quando acessar a tela de ordens de produção para cadastrar uma ordem
    Então o produto "PROD-ORDEM" deve estar disponível para seleção na ordem de produção

  @SC93-03 @excecao
  Esquema do Cenário: Impedir cadastro sem campo obrigatório
    Quando tentar cadastrar um produto sem preencher o campo "<campo>"
    Então deve apresentar a mensagem de validação "<mensagem>"
    E nenhum novo produto deve ser cadastrado

    Exemplos:
      | campo   | mensagem                      |
      | codigo  | Informe o código do produto.  |
      | nome    | Informe o nome do produto.    |
      | unidade | Informe a unidade do produto. |

  @SC93-04 @excecao
  Cenário: Impedir cadastro de produto com código duplicado
    Dado que existe um produto cadastrado com código "PROD-E2E"
    Quando tentar cadastrar outro produto com o código "PROD-E2E"
    Então o cadastro duplicado deve ser rejeitado
    E o produto original deve permanecer inalterado
