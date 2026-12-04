# language: pt
@US05 @regressao
Funcionalidade: Cadastrar famílias de produtos
  Como Planejador de Produção
  Quero cadastrar famílias de produtos
  Para agrupar produtos conforme características relevantes ao planejamento

  Contexto:
    Dado que o Planejador está autenticado no SetupFlow
    E está na tela de famílias de produtos

  @US05-01 @smoke
  Cenário: Cadastrar família com dados válidos e disponibilizá-la para produtos
    Quando cadastrar a família com código "FAM-US05-001", nome "Família US05 E2E" e descrição "Família criada pelo teste de aceitação da US05."
    Então o cadastro da família deve ser realizado com sucesso
    E a família cadastrada deve estar disponível para associação a produtos

  @US05-02 @excecao
  Esquema do Cenário: Impedir cadastro sem campo obrigatório
    Quando tentar cadastrar uma família sem preencher o campo obrigatório "<campo>"
    Então o navegador deve indicar que o campo "<campo>" é obrigatório
    E nenhuma família deve ser cadastrada

    Exemplos:
      | campo |
      | codigo |
      | nome |
