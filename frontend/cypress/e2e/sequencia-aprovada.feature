# language: pt
@US18 @R3 @regressao
Funcionalidade: Visualizar a sequência de produção aprovada
  Como Operador ou Supervisor
  Quero consultar a sequência aprovada e o status atual de cada ordem
  Para saber quais ordens executar e em qual ordem

  @US18_01 @smoke
  Esquema do Cenário: Consultar a sequência aprovada como <perfil>
    Dado que existem sequências aprovadas para a US18
    E que o "<perfil>" está autenticado na programação
    Quando acessar a programação da produção
    Então a primeira página deve mostrar as posições de 1 até 50 na sequência aprovada
    E os status atuais das ordens devem ser exibidos
    E não deve existir opção para aprovar como perfil de consulta

    Exemplos:
      | perfil     |
      | operador   |
      | supervisor |

  @US18_02 @excecao
  Cenário: Informar ausência de sequência aprovada
    Dado que não existem sequências aprovadas para a US18
    E que o "operador" está autenticado na programação
    Quando acessar a programação da produção
    Então a programação deve informar que não existe sequência aprovada disponível

  @US18_03
  Cenário: Paginar 101 ordens sem perder a ordem de execução
    Dado que existem sequências aprovadas para a US18
    E que o "operador" está autenticado na programação
    Quando acessar a programação da produção
    Então a primeira página deve mostrar as posições de 1 até 50 na sequência aprovada
    Quando avançar a página de ordens
    Então a página deve mostrar as posições de 51 até 100 na sequência aprovada
    Quando avançar a página de ordens
    Então a página deve mostrar a posição 101 na sequência aprovada
    E o botão de próxima página deve estar desabilitado
    Quando voltar a página de ordens
    Então a página deve mostrar as posições de 51 até 100 na sequência aprovada
    Quando selecionar outro planejamento aprovado
    Então a consulta deve começar na primeira página do outro planejamento

  @US18_04 @excecao
  Cenário: Recuperar a consulta após falha temporária
    Dado que existem sequências aprovadas para a US18
    E que o "operador" está autenticado na programação
    E a consulta das ordens aprovadas falha temporariamente
    Quando acessar a programação da produção
    Então a tela deve informar a falha sem apresentar ausência de sequência
    Quando atualizar a sequência aprovada
    Então a primeira página deve mostrar as posições de 1 até 50 na sequência aprovada

  @US18_05 @excecao
  Cenário: Encerrar a área autenticada quando a consulta retorna 401
    Dado que existem sequências aprovadas para a US18
    E que o "supervisor" está autenticado na programação
    E a consulta das ordens aprovadas rejeita a sessão
    Quando acessar a programação da produção
    Então a programação deve retornar à tela de login

  @US18_06 @excecao
  Cenário: Negar acesso ao administrador sem perfil de produção
    Dado que existem sequências aprovadas para a US18
    E que o "admin_exclusivo" está autenticado na programação
    Então o menu de execução deve estar indisponível
    E a API deve negar a consulta da programação com 403
