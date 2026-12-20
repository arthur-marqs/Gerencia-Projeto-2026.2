# language: pt
@US23 @R3 @regressao
Funcionalidade: Replanejar uma produção aprovada

  Cenário: Analisar, cancelar e publicar uma proposta após interrupção
    Dado um planejamento aprovado para a US23 com uma ordem em execução e uma pendente
    Quando o Planejador consultar o replanejamento antes de uma alteração relevante
    Então deve receber a informação de que o replanejamento não é necessário
    Quando o Operador registrar uma interrupção para a US23
    E o Planejador gerar a proposta de replanejamento
    Então a proposta deve preservar a ordem em execução e atribuir a pendente à máquina alternativa
    Quando o Planejador cancelar o replanejamento
    Então a ordem pendente deve permanecer na máquina original
    Quando o Planejador gerar a proposta de replanejamento
    E aprovar o replanejamento
    Então o Operador deve consultar a ordem pendente na máquina alternativa e a ordem em execução na máquina original
