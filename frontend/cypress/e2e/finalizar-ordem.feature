# language: pt
@US20 @R3 @regressao
Funcionalidade: Finalizar a execução de uma ordem aprovada
  Como Operador
  Quero finalizar uma ordem de produção em execução
  Para registrar sua conclusão e o horário correspondente

  @US20_01 @smoke
  Cenário: Finalizar uma ordem em execução
    Dado que a massa de programação da US20 está preparada
    E que o "operador" está autenticado para executar a US20
    Quando acessar a programação da produção para a US20
    E finalizar a primeira ordem em execução da sequência aprovada
    Então a ordem deve exibir o status concluído e o horário de conclusão

  @US20_02
  Cenário: Impedir nova finalização de uma ordem já concluída
    Dado que a massa de programação da US20 está preparada
    E que o "operador" está autenticado para executar a US20
    Quando acessar a programação da produção para a US20
    Então a ordem já concluída deve exibir o horário sem oferecer finalização

  @US20_03
  Cenário: Ocultar a ação de finalização para uma ordem pendente
    Dado que a massa de programação da US20 está preparada
    E que o "operador" está autenticado para executar a US20
    Quando acessar a programação da produção para a US20
    Então a ordem pendente não deve oferecer a opção de finalizar

  @US20_04
  Cenário: Ocultar a ação de finalização para o Planejador
    Dado que a massa de programação da US20 está preparada
    E que o "ana" está autenticado para executar a US20
    Quando acessar a programação da produção para a US20
    Então não deve existir opção de finalizar ordem

  @US20_05
  Cenário: Exibir erro quando o servidor rejeitar a finalização
    Dado que a massa de programação da US20 está preparada
    E que o "operador" está autenticado para executar a US20
    Quando acessar a programação da produção para a US20
    E o servidor rejeitar a finalização da primeira ordem em execução
    Então a interface deve informar que a ordem não pode ser finalizada
