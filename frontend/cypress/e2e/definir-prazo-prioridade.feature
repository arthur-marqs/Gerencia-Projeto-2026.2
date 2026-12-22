# language: pt
@US08 @SC94 @regressao
Funcionalidade: Definir prazo e prioridade de uma ordem de produção

  Contexto:
    Dado que existe uma ordem pendente e sem vínculos para a US08

  @SC94-01 @smoke
  Cenário: Definir prazo para hoje e prioridade Baixa
    Dado que o Planejador está autenticado para a US08
    E que a ordem está sem prazo e prioridade
    Quando editar a ordem com prazo "hoje" e prioridade "Baixa"
    E confirmar a edição da US08
    Então a ordem deve persistir com prazo "hoje" e prioridade "Baixa"

  @SC94-02
  Cenário: Alterar o prazo e a prioridade já definidos
    Dado que o Planejador está autenticado para a US08
    E que a ordem tem prazo e prioridade definidos
    Quando editar a ordem com prazo "futuro" e prioridade "Alta"
    E confirmar a edição da US08
    Então a ordem deve persistir com prazo "futuro" e prioridade "Alta"

  @excecao
  Esquema do Cenário: Preservar a ordem ao rejeitar <caso> no formulário
    Dado que o Planejador está autenticado para a US08
    E que a ordem tem prazo e prioridade definidos
    Quando editar a ordem com prazo "<prazo>" e prioridade "<prioridade>"
    E confirmar a edição da US08
    Então o formulário deve informar "<mensagem>" no campo "<campo>"
    E a edição da US08 não deve ser enviada
    E a API de edição deve rejeitar o mesmo prazo "<prazo>" e prioridade "<prioridade>" com "<mensagem>"
    E a ordem deve conservar os dados anteriores

    @SC94-03
    Exemplos:
      | caso          | prazo   | prioridade | campo | mensagem               |
      | prazo ausente | ausente | Alta       | prazo | O prazo é obrigatório. |

    @SC94-04
    Exemplos:
      | caso          | prazo   | prioridade | campo | mensagem                           |
      | prazo passado | passado | Alta       | prazo | O prazo não pode estar no passado. |

    @SC94-05
    Exemplos:
      | caso             | prazo  | prioridade | campo      | mensagem                             |
      | prioridade vazia | futuro |            | prioridade | Uma prioridade válida é obrigatória. |

  @excecao
  Esquema do Cenário: Rejeitar <campo> inválido na API da US08
    Dado que o Planejador está autenticado para a US08
    E que a ordem tem prazo e prioridade definidos
    Quando enviar "<valor>" como "<campo>" para a API da US08
    Então a API deve rejeitar o campo "<campo>" com HTTP 422
    E a ordem deve conservar os dados anteriores

    @SC94-04
    Exemplos:
      | campo | valor      |
      | prazo | 2026-02-30 |

    @SC94-05
    Exemplos:
      | campo      | valor   |
      | prioridade | Urgente |

  @SC94-06 @excecao
  Cenário: Rejeitar a edição de uma ordem excluída após abrir o formulário
    Dado que o Planejador está autenticado para a US08
    Quando editar a ordem com prazo "futuro" e prioridade "Alta"
    E a ordem for excluída antes de confirmar a edição da US08
    E confirmar a edição da US08
    Então o sistema deve informar que a ordem não foi encontrada
    E nenhuma ordem deve ser recriada

  @SC94-07 @excecao
  Cenário: Impedir que o Operador edite o prazo e a prioridade
    Dado que o Operador está autenticado para a US08
    Quando tentar alterar o prazo e a prioridade pela API da US08
    Então a API deve negar a edição e o menu de ordens deve estar indisponível
    E a ordem deve conservar os dados anteriores
