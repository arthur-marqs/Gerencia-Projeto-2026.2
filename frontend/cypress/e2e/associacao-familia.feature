# language: pt
@US06 @SC87 @regressao
Funcionalidade: Associar produto a uma família
  Como Planejador de Produção
  Quero associar um produto a uma família cadastrada
  Para utilizar esse agrupamento no planejamento da produção

  Contexto:
    Dado que o Planejador está autenticado para associar produtos a famílias
    E existe o produto "PROD-E2E" sem família e a família ativa "FAM-A"
    E está na tela de produtos para associar uma família

  @SC87-01 @smoke
  Cenário: Associar produto existente a uma família cadastrada
    Quando selecionar a família cadastrada para o produto
    Então a seleção não deve alterar o produto antes da confirmação
    Quando confirmar a associação de família do produto
    Então a associação de família deve ser registrada com sucesso
    E a família associada deve permanecer salva após recarregar a página

  @SC87-02 @excecao
  Cenário: Rejeitar confirmação sem família selecionada
    Quando tentar confirmar a associação sem selecionar uma família
    Então deve informar que uma família precisa ser selecionada
    E o produto deve permanecer sem família sem enviar a associação

  @SC87-03
  Cenário: Remover uma associação de família existente
    Quando selecionar a família cadastrada para o produto
    E confirmar a associação de família do produto
    Então a associação de família deve ser registrada com sucesso
    Quando remover a família associada ao produto
    Então a remoção da família deve ser registrada com sucesso
    E o produto deve permanecer sem família após recarregar a página

  @SC87-04
  Cenário: Preservar seleção pendente ao salvar compatibilidade de outro produto
    Dado que existe outro produto e uma máquina ativa para testar a compatibilidade
    Quando selecionar a família cadastrada para o produto
    E salvar a compatibilidade de máquinas do outro produto
    Então a seleção pendente de família deve permanecer visível
    E a seleção não deve alterar o produto antes da confirmação
    Quando confirmar a associação de família do produto
    Então a associação de família deve ser registrada com sucesso
    E a família associada deve permanecer salva após recarregar a página
