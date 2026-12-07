# language: pt
@US19 @R3 @regressao
Funcionalidade: Iniciar a execução de uma ordem aprovada
  Como Operador
  Quero iniciar uma ordem de produção aprovada
  Para registrar o começo da sua execução

  @US19_01 @smoke
  Cenário: Iniciar uma ordem pendente da sequência aprovada
    Dado que a massa de programação da US19 está preparada
    E que o "operador" está autenticado para executar a US19
    Quando acessar a programação da produção para a US19
    E iniciar a terceira ordem da primeira sequência aprovada
    Então a ordem iniciada deve exibir o status em execução e o horário registrado
    E a ordem iniciada não deve oferecer a opção de iniciar novamente

  @US19_02
  Cenário: Impedir o reinício de ordens já iniciadas ou concluídas
    Dado que a massa de programação da US19 está preparada
    E que o "operador" está autenticado para executar a US19
    Quando acessar a programação da produção para a US19
    Então ordens em execução e concluídas não devem oferecer a opção de iniciar

  @US19_03
  Cenário: Ocultar a ação de início para o Planejador
    Dado que a massa de programação da US19 está preparada
    E que o "ana" está autenticado para executar a US19
    Quando acessar a programação da produção para a US19
    Então não deve existir opção de iniciar ordem

  @US19_04
  Cenário: Exibir erro quando a ordem deixa de estar disponível antes do início
    Dado que a massa de programação da US19 está preparada
    E que o "operador" está autenticado para executar a US19
    Quando acessar a programação da produção para a US19
    E o servidor rejeitar o início da terceira ordem como indisponível
    Então a interface deve informar que a ordem não está disponível para execução

  @US19_05
  Cenário: Exibir erro quando a ordem já foi iniciada antes da confirmação
    Dado que a massa de programação da US19 está preparada
    E que o "operador" está autenticado para executar a US19
    Quando acessar a programação da produção para a US19
    E o servidor rejeitar o início da terceira ordem porque ela já foi iniciada
    Então a interface deve informar que a ordem já foi iniciada ou concluída
