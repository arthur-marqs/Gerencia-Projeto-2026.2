# language: pt
@US21 @R3 @regressao
Funcionalidade: Registrar interrupções na produção
  Como Operador
  Quero registrar o motivo de uma interrupção na ordem em execução
  Para consultar o histórico da produção

  @US21_01 @smoke
  Cenário: Registrar interrupção com data e hora e preservar o status
    Dado que o "operador" acessou uma ordem em execução para a US21
    Quando abrir o registro de interrupções da ordem
    E salvar uma interrupção com motivo "Falta de material"
    Então o histórico deve exibir "Falta de material" com a data e a hora do registro
    E a ordem deve continuar em execução

  @US21_02 @excecao
  Cenário: Rejeitar uma interrupção após a ordem sair de execução
    Dado que o "operador" acessou uma ordem em execução para a US21
    Quando abrir o registro de interrupções da ordem
    E a ordem for concluída enquanto o formulário permanece aberto
    E tentar salvar uma interrupção nessa ordem
    Então a tela deve informar que a ordem não está em execução e o histórico deve permanecer vazio

  @US21_03 @excecao
  Cenário: Exigir o motivo para salvar uma interrupção
    Dado que o "operador" acessou uma ordem em execução para a US21
    Quando abrir o registro de interrupções da ordem
    E tentar salvar uma interrupção sem motivo
    Então a tela deve informar que o motivo é obrigatório sem registrar a interrupção

  @US21_04
  Cenário: Recuperar múltiplas interrupções depois da conclusão da ordem
    Dado que o "operador" acessou uma ordem em execução para a US21
    Quando abrir o registro de interrupções da ordem
    E salvar uma interrupção com motivo "Falta de material"
    E salvar outra interrupção com motivo "Ajuste da máquina"
    E concluir a ordem e consultar o histórico após recarregar a página
    Então o histórico deve preservar os motivos "Falta de material" e "Ajuste da máquina"

  @US21_05 @excecao
  Cenário: Impedir o Planejador de registrar interrupções
    Dado que o "ana" acessou uma ordem em execução para a US21
    Quando tentar registrar uma interrupção pela API como Planejador
    Então a API deve negar a operação e a tela não deve oferecer o registro
