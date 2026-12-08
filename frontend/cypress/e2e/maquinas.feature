# language: pt
@US03 @regressao
Funcionalidade: Gerenciar máquinas
  Como Planejador de Produção
  Quero manter o cadastro de máquinas e sua disponibilidade
  Para usar máquinas disponíveis no planejamento de produção

  Contexto:
    Dado que o Planejador está autenticado para gerenciar máquinas

  @smoke
  Cenário: Cadastrar uma máquina ativa e consultá-la novamente
    Dado que o Planejador abriu o cadastro de máquinas
    Então a listagem de máquinas deve estar vazia
    Quando salvar a máquina com código " maq-001 ", nome "  Cortadora  " e descrição "  Corte CNC  "
    Então o cadastro da máquina deve ser confirmado
    Quando reabrir a listagem de máquinas
    Então a máquina "MAQ-001" deve constar como "Ativa" com nome "Cortadora" e descrição "Corte CNC"

  Cenário: Aceitar cadastro sem descrição
    Dado que o Planejador abriu o cadastro de máquinas
    Quando salvar a máquina com código "MAQ-002", nome "Prensa" e descrição ""
    Então o cadastro da máquina deve ser confirmado
    E a máquina "MAQ-002" deve constar como "Ativa" com nome "Prensa" e descrição "—"

  Esquema do Cenário: Exigir código e nome no cadastro
    Dado que o Planejador abriu o cadastro de máquinas
    Quando salvar a máquina com código "<codigo>", nome "<nome>" e descrição ""
    Então o campo da máquina "<campo>" deve indicar "<mensagem>"
    E nenhum cadastro de máquina deve ter sido enviado à API
    E a listagem de máquinas deve estar vazia

    Exemplos:
      | codigo  | nome  | campo  | mensagem                     |
      |         | Torno | codigo | Informe o código da máquina. |
      | MAQ-001 |       | nome   | Informe o nome da máquina.   |

  Cenário: Rejeitar código duplicado mesmo com espaços e letras minúsculas
    Dado que existe a máquina "MAQ-001" com nome "Torno"
    E que o Planejador abriu o cadastro de máquinas
    Quando salvar a máquina com código " maq-001 ", nome "Duplicada" e descrição ""
    Então a API deve rejeitar o cadastro duplicado
    Quando reabrir a listagem de máquinas
    Então a máquina "MAQ-001" deve constar como "Ativa" com nome "Torno" e descrição "—"
    E a listagem de máquinas deve conter 1 registro

  Cenário: Editar código, nome e descrição de uma máquina
    Dado que existe a máquina "MAQ-001" com nome "Torno"
    E que o Planejador abriu o cadastro de máquinas
    Quando abrir a edição da máquina "MAQ-001"
    E salvar a máquina com código " maq-002 ", nome " Torno CNC " e descrição " Usinagem "
    Então a edição da máquina deve ser confirmada
    Quando reabrir a listagem de máquinas
    Então a máquina "MAQ-002" deve constar como "Ativa" com nome "Torno CNC" e descrição "Usinagem"
    E a listagem de máquinas deve conter 1 registro

  Cenário: Inativar e reativar a mesma máquina sem excluí-la
    Dado que existe a máquina "MAQ-001" com nome "Torno"
    E que o Planejador abriu o cadastro de máquinas
    Quando inativar a máquina "MAQ-001" pela tela de máquinas
    E reabrir a listagem de máquinas
    Então a máquina "MAQ-001" deve constar como "Inativa" com nome "Torno" e descrição "—"
    Quando reativar a máquina "MAQ-001" pela tela de máquinas
    E reabrir a listagem de máquinas
    Então a máquina "MAQ-001" deve constar como "Ativa" com nome "Torno" e descrição "—"

  Cenário: Cancelar exclusão e alterações de disponibilidade preserva a máquina
    Dado que existe a máquina "MAQ-001" com nome "Torno"
    E que o Planejador abriu o cadastro de máquinas
    Quando cancelar a exclusão da máquina "MAQ-001"
    Então a máquina "MAQ-001" deve constar como "Ativa" com nome "Torno" e descrição "—"
    Quando cancelar a inativação da máquina "MAQ-001"
    Então a máquina "MAQ-001" deve constar como "Ativa" com nome "Torno" e descrição "—"
    Quando inativar a máquina "MAQ-001" pela tela de máquinas
    E reabrir a listagem de máquinas
    E cancelar a ativação da máquina "MAQ-001"
    Então a máquina "MAQ-001" deve constar como "Inativa" com nome "Torno" e descrição "—"

  Cenário: Excluir uma máquina sem vínculos
    Dado que existe a máquina "MAQ-001" com nome "Torno"
    E que o Planejador abriu o cadastro de máquinas
    Quando confirmar a exclusão da máquina "MAQ-001"
    Então a exclusão da máquina deve ser confirmada
    Quando reabrir a listagem de máquinas
    Então a listagem de máquinas deve estar vazia

  Cenário: Restringir o acesso ao cadastro de máquinas ao Planejador
    Dado que existe a máquina "MAQ-001" com nome "Torno"
    Quando acessar o SetupFlow como Operador para consultar máquinas
    Então o menu de máquinas deve estar indisponível
    E a API deve negar a consulta de máquinas ao Operador
