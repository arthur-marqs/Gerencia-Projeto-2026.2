# language: pt
@US22 @R3 @regressao
Funcionalidade: Registrar tempo real de execução
  Como Operador
  Quero registrar o tempo efetivo de fabricação
  Para acompanhar a execução da produção

  @US22_01 @smoke
  Cenário: Registrar e editar tempo real em uma ordem em execução
    Dado que o "operador" acessou a programação para a US22
    Quando registrar o tempo real "105,5" na ordem "Em execução"
    Então a ordem "Em execução" deve exibir o tempo real "105,5 min"
    Quando registrar o tempo real "115" na ordem "Em execução"
    E recarregar a programação da US22
    Então a ordem "Em execução" deve exibir o tempo real "115 min"

  @US22_02
  Cenário: Registrar tempo real em ordem concluída
    Dado que o "operador" acessou a programação para a US22
    Quando registrar o tempo real "110" na ordem "Concluída"
    Então a ordem "Concluída" deve exibir o tempo real "110 min"

  @US22_03 @excecao
  Cenário: Impedir registro em ordem pendente
    Dado que o "operador" acessou a programação para a US22
    Então a ordem "Pendente" não deve oferecer registro de tempo real
    E a ordem pendente deve informar "A ordem ainda não foi iniciada. Inicie a execução para registrar o tempo real."
    E a API deve recusar o registro da ordem pendente com a mesma orientação sem gravar

  @US22_04 @excecao
  Cenário: Rejeitar campo vazio
    Dado que o "operador" acessou a programação para a US22
    Quando tentar informar o tempo real "" na ordem concluída
    Então o formulário da US22 deve informar "Informe o tempo real de execução." sem gravar

  @US22_05 @excecao
  Cenário: Rejeitar valor zero
    Dado que o "operador" acessou a programação para a US22
    Quando tentar informar o tempo real "0" na ordem concluída
    Então o formulário da US22 deve informar "O tempo real deve ser maior que zero." sem gravar

  @US22_06 @excecao
  Cenário: Rejeitar valor negativo
    Dado que o "operador" acessou a programação para a US22
    Quando tentar informar o tempo real "-50" na ordem concluída
    Então o formulário da US22 deve informar "Informe um número positivo, sem separador de milhares." sem gravar

  @US22_07 @excecao
  Cenário: Rejeitar texto não numérico
    Dado que o "operador" acessou a programação para a US22
    Quando tentar informar o tempo real "abc" na ordem concluída
    Então o formulário da US22 deve informar "Informe um número positivo, sem separador de milhares." sem gravar

  @US22_08 @excecao
  Cenário: Rejeitar precisão decimal inválida
    Dado que o "operador" acessou a programação para a US22
    Quando tentar informar o tempo real "105,1234" na ordem concluída
    Então o formulário da US22 deve informar "Informe até 11 dígitos inteiros e 3 casas decimais." sem gravar

  @US22_09
  Cenário: Preservar interrupções e tempo real após finalização
    Dado que o "operador" acessou a programação para a US22
    Quando registrar uma interrupção de teste para a US22
    E registrar o tempo real "105,5" na ordem "Em execução"
    E finalizar a ordem em execução para a US22
    Então a ordem finalizada deve manter o tempo real e a interrupção

  @US22_10 @excecao
  Cenário: Permitir consulta e impedir alteração pelo Planejador
    Dado que o "operador" acessou a programação para a US22
    Quando registrar o tempo real "110" na ordem "Concluída"
    E acessar a programação da US22 como Planejador
    Então a ordem "Concluída" deve exibir o tempo real "110 min"
    E a ordem "Concluída" não deve oferecer registro de tempo real
    E a API deve negar a alteração do tempo real pelo Planejador

  @US22_11 @excecao
  Cenário: Informar conflito de versão sem sobrescrever o registro mais recente
    Dado que o "operador" acessou a programação para a US22
    Quando abrir o tempo real da ordem em execução e atualizar pela API
    E tentar salvar o valor antigo no formulário da US22
    Então a tela deve atualizar o tempo real após informar o conflito
