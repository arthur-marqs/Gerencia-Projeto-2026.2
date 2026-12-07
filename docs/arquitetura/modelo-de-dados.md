# Modelo de dados do SetupFlow

Atualizado em 07/12/2026. Referência do esquema PostgreSQL até a inicialização de ordens de produção (US19) e do modelo conceitual de evolução. [Entregas integradas](../status-projeto.md)

## 1. Como ler este documento

O documento apresenta o esquema aplicado e o modelo conceitual.

1. **Implementado.** Inventário das tabelas e das relações integradas, com os esquemas detalhados de autenticação e de sugestões de planejamento.
2. **Proposto.** DER conceitual original e mapeamento relacional de referência para a evolução do sistema.

As migrações e os modelos versionados descrevem o esquema executável. [Migrações](../../backend/migrations/versions/) · [Modelos ORM](../../backend/app/models/)

## Esquema integrado

A revisão Alembic `71994360e89d` encerra a árvore atual de migrações.

| Domínio | Tabelas | Relações e regras |
| --- | --- | --- |
| Autenticação e gestão de usuários | `usuarios`, `perfis`, `usuario_perfil`, `sessoes`, `controle_tentativas_login`, `falhas_login` | Usuários têm um ou mais perfis. A migração da US32 adiciona o perfil `ADMINISTRADOR`. Sessões e controle de tentativas são persistidos. |
| Cadastros | `maquinas`, `families`, `produtos`, `produto_maquina` | Produto pode ter uma família e vínculos com várias máquinas. A compatibilidade é registrada por produto e máquina. |
| Ordens e reenvios | `ordens_producao`, `ordens_producao_operacoes` | Ordem referencia um produto e pode ter prazo, prioridade e duração estimada. A coluna `iniciado_em` registra o início da execução. A chave de idempotência é única por usuário e vinculada à ordem criada. |
| Tempos de setup | `tempos_setup_familias` | Cada par ordenado de famílias distintas tem no máximo um tempo positivo. |
| Planejamento manual | `planejamentos`, `itens_planejamento` | Cada plano mantém uma sequência de ordens. Uma ordem ocorre uma vez por plano. |
| Sugestões | `sugestoes_planejamento`, `itens_sugestao_planejamento` | A sugestão persiste a sequência, os tempos de setup e a máquina atribuída a cada ordem. |
| Aprovações | `aprovacoes_planejamento`, `itens_aprovacao_planejamento` | Cada aprovação tem uma origem manual ou sugerida e referencia o usuário que aprovou. Cada ordem pode estar em uma única aprovação. |

Os diagramas estão divididos por assunto. Uma entidade que aparece em mais de um quadro é a mesma entidade; a repetição evita cruzamentos de linhas. Cada quadro é uma visão parcial de um relacionamento, e não um banco separado. Atributos selecionados aparecem nas imagens; os demais são descritos no catálogo e no mapeamento.

### Notação adotada

| Elemento | Representação |
|---|---|
| Entidade | Retângulo. |
| Relacionamento | Losango ligado às entidades, sem seta. |
| Atributo | Elipse ligada à entidade ou ao relacionamento. |
| Chave Primaria | Nome do atributo sublinhado. |
| Participação parcial | Linha simples; mínimo zero. |
| Participação total | Linha dupla; mínimo um. |
| Cardinalidade | Par `(mínimo,máximo)` colocado junto à entidade à qual se refere. |

Usamos Chen com cardinalidade mínima/máxima. Por exemplo: `(0,N)` ao lado de FAMÍLIA significa que **uma família pode participar de zero a muitas ocorrências de AGRUPA**; `(1,1)` ao lado de PRODUTO significa que cada produto participa exatamente uma vez, pertencendo a uma família. Não interpretar esses pares como rótulos de cardinalidade colocados na extremidade oposta.


## 2. Escopo e premissas

As premissas e tabelas desta seção dizem respeito ao **modelo conceitual planejado**. Não presumir que já existam no PostgreSQL.

A base é a proposta do SetupFlow e as decisões da conversa. O backlog completo não foi recuperado na elaboração original; as premissas continuam sujeitas à validação da equipe.

| Premissa | Consequência no DER |
|---|---|
| Cada produto pertence a uma família. | AGRUPA é 1:N; participação total do produto. |
| Cada ordem solicita um produto. | É SOLICITADO é 1:N; participação total da ordem. |
| Compatibilidade é por produto e máquina. | COMPATÍVEL é N:N e possui o atributo tempo por unidade. Validar se a associação deveria ser por família. |
| Ordens não são divididas em lotes ou operações no MVP. | Uma execução por ordem; um item por ordem em cada alternativa. |
| Setup depende da máquina e das famílias de origem/destino. | TRANSIÇÃO SETUP possui vínculos distintos de origem e destino; A→B pode diferir de B→A. |
| Operador/Supervisor é um perfil único. | Perfil é atributo de USUÁRIO; não são criadas duas entidades de usuário. |
| O MVP não é multiempresa. | Não existe entidade EMPRESA para isolamento de clientes. |

A proposta permite cadastrar família, produto ou máquina antes de suas associações, por isso usa mínimo zero nesses lados. Para planejar uma ordem, as regras do serviço devem exigir os dados e compatibilidades necessários.

## Implementação atual — autenticação da US01

### Diagrama de Peter Chen implementado

![DER implementado de login, perfis, sessões e controle de tentativas em notação de Peter Chen](diagramas/der-autenticacao-implementado.jpeg)

O diagrama representa as seis tabelas de autenticação. A relação N:N USUÁRIO–PERFIL é implementada pela entidade associativa `usuario_perfil`. O controle de tentativas é identificado pela combinação de e-mail tentado e IP, incluindo tentativas com e-mail inexistente.

### Onde a implementação está

| Responsabilidade | Arquivos | O que fazem |
|---|---|---|
| Modelos SQLAlchemy | `backend/app/models/usuario.py`, `perfil.py`, `usuario_perfil.py`, `sessao.py`, `controle_tentativas_login.py`, `falha_login.py` | Definem colunas, tipos, chaves, índices e restrições ORM. `backend/app/models/__init__.py` importa os modelos para registrá-los no metadata. |
| Criação do esquema | `backend/migrations/versions/8c4926160d84_cria_esquema_de_autenticacao.py` | Cria as seis tabelas, FKs, chaves, checks e índices declarados nesta revisão. |
| Dados iniciais de perfil | `backend/migrations/versions/4ba7b334799a_insere_perfis_de_acesso.py` | Insere `PLANEJADOR` e `OPERADOR`. |
| Configuração das migrations | `backend/alembic.ini`, `backend/migrations/env.py` | Configuram Alembic e carregam os modelos para o metadata das migrations. |
| Engine e sessão do banco | `backend/app/db/base.py`, `backend/app/db/session.py`, `backend/app/api/deps.py` | Definem a base ORM, conectam ao PostgreSQL e fornecem sessões às rotas. |
| Contrato de entrada | `backend/app/schemas/auth.py` | Valida e-mail e senha, normalizando o e-mail para minúsculas e removendo espaços externos. |
| Regras de autenticação | `backend/app/api/routes/auth.py` | Verifica credenciais, conta falhas, bloqueia tentativas, cria/revoga sessões e responde `/api/auth/me`. |
| Hashes e token | `backend/app/core/security.py` | Gera/verifica hash de senha e gera o token aleatório, armazenando o hash SHA-256 da sessão. |
| Testes com banco real | `backend/testes/integration/conftest.py`, `test_us01_auth.py`, `drivers/test_driver05_rate_limiting.py` | Protegem o banco `_test`, aplicam migrations e exercitam login, ciclo da sessão e Driver05. |

### Tabelas realmente criadas

Tipos abaixo são PostgreSQL/SQLAlchemy. `UUID` usa `gen_random_uuid()` como valor padrão; timestamps usam fuso horário. O sufixo `NULL` indica campo opcional.

#### `usuarios`

| Coluna | Tipo | Chave / regra |
|---|---|---|
| `id_usuario` | UUID | PK, gerado pelo banco. |
| `nome` | `varchar(150)` | Obrigatório; não pode ser vazio após `trim`. |
| `email` | `varchar(254)` | Obrigatório, único; deve estar em minúsculas, sem espaços externos, e não vazio. |
| `senha_hash` | `text` | Obrigatório e não vazio; guarda somente o hash da senha. |
| `ativo` | boolean | Obrigatório, padrão `TRUE`. Login e consulta de sessão exigem usuário ativo. |
| `criado_em` | `timestamptz` | Obrigatório, padrão `CURRENT_TIMESTAMP`. |

Não há coluna `perfil` ou `role` em `usuarios`: um usuário pode ter vários perfis por meio de `usuario_perfil`.

#### `perfis`

| Coluna | Tipo | Chave / regra |
|---|---|---|
| `id_perfil` | UUID | PK, gerado pelo banco. |
| `codigo` | `varchar(30)` | Obrigatório e único; deve ser maiúsculo, sem espaços externos e não vazio. |
| `nome` | `varchar(80)` | Obrigatório e não vazio após `trim`. |
| `descricao` | text | Opcional. |

Os códigos iniciais inseridos por migration são `PLANEJADOR` e `OPERADOR`.

#### `usuario_perfil`

| Coluna | Tipo | Chave / regra |
|---|---|---|
| `id_usuario` | UUID | PK composta e FK para `usuarios.id_usuario`; `ON DELETE CASCADE`. |
| `id_perfil` | UUID | PK composta e FK para `perfis.id_perfil`; `ON DELETE RESTRICT`. |

A PK é `(id_usuario, id_perfil)`, impedindo a mesma associação duplicada. O índice `ix_usuario_perfil_perfil` permite localizar usuários por perfil. O banco permite que usuário ou perfil ainda não tenha associações; a regra de que cada usuário ativo receba ao menos um perfil não é uma constraint implementada.

#### `sessoes`

| Coluna | Tipo | Chave / regra |
|---|---|---|
| `id_sessao` | UUID | PK, gerado pelo banco. |
| `id_usuario` | UUID | Obrigatório; FK para `usuarios.id_usuario`, `ON DELETE CASCADE`. |
| `token_hash` | `varchar(64)` | Obrigatório e único; deve conter exatamente 64 caracteres hexadecimais minúsculos. |
| `criada_em` | `timestamptz` | Obrigatório, padrão `CURRENT_TIMESTAMP`. |
| `expira_em` | `timestamptz` | Obrigatório e posterior a `criada_em`. |
| `invalidada_em` | `timestamptz NULL` | Nulo enquanto válida; se preenchido, não pode anteceder `criada_em`. Logout registra a invalidação. |

Índices: `ix_sessoes_usuario` em `id_usuario` e `ix_sessoes_expiracao` em `expira_em`. A relação é USUÁRIO `(0,N)` — POSSUI — SESSÃO `(1,1)`: uma sessão pertence a exatamente um usuário, e o modelo permite múltiplas sessões por usuário.

O token em texto puro é emitido no cookie `setupflow_session` com `HttpOnly`; o banco recebe apenas o SHA-256. A duração configurada por padrão é oito horas (`SESSION_TTL_HOURS`), e não uma coluna adicional no modelo.

#### `controle_tentativas_login`

| Coluna | Tipo | Chave / regra |
|---|---|---|
| `email_tentado` | `varchar(254)` | Obrigatório; primeira parte da PK composta; minúsculas, sem espaços externos e não vazio. |
| `ip_origem` | `inet` | Obrigatório; segunda parte da PK composta. |
| `bloqueado_ate` | `timestamptz NULL` | Instante até o qual novas requisições da combinação são recusadas. |
| `atualizado_em` | `timestamptz` | Obrigatório, padrão `CURRENT_TIMESTAMP`. |

A PK `(email_tentado, ip_origem)` isola o estado por login tentado e endereço IP. Não há FK dessa tabela para `usuarios`, intencionalmente: tentativas para e-mails inexistentes também recebem controle. A combinação é compartilhada entre instâncias porque o estado fica no PostgreSQL, e não em memória local.

#### `falhas_login`

| Coluna | Tipo | Chave / regra |
|---|---|---|
| `id_falha` | UUID | PK, gerado pelo banco. |
| `email_tentado` | `varchar(254)` | Obrigatório; integra a FK composta para o controle. |
| `ip_origem` | `inet` | Obrigatório; integra a FK composta para o controle. |
| `ocorrida_em` | `timestamptz` | Obrigatório, padrão `CURRENT_TIMESTAMP`. |

`(email_tentado, ip_origem)` referencia a PK composta de `controle_tentativas_login`, com `ON DELETE CASCADE`. Cada falha pertence a um controle; um controle pode ter zero ou várias falhas. A rota remove falhas anteriores à janela de cinco minutos antes de contar as recentes.

**Diferença ORM/migration a conhecer:** o modelo `FalhaLogin` declara o índice `ix_falhas_login_combinacao_data` em `(email_tentado, ip_origem, ocorrida_em)`, mas a migration inicial contém a criação desse índice comentada em uma string. Portanto, um banco criado apenas com as migrations atuais **não recebe esse índice**. A migration ou o modelo deve ser alinhado em uma migration futura antes de se considerar o índice presente nos bancos.

### Relações e cardinalidades do esquema atual

Cardinalidades no formato (mínimo, máximo), vistas da participação da entidade indicada:

| Relação implementada | Participações | Implementação relacional |
|---|---|---|
| USUÁRIO — POSSUI — PERFIL | Usuário `(0,N)`; Perfil `(0,N)` | N:N resolvida por `usuario_perfil`; ambos os lados podem ter zero vínculos. |
| USUÁRIO — MANTÉM — SESSÃO | Usuário `(0,N)`; Sessão `(1,1)` | FK obrigatória `sessoes.id_usuario`. |
| CONTROLE TENTATIVAS — REGISTRA — FALHA LOGIN | Controle `(0,N)`; Falha `(1,1)` | FK composta da falha para `(email_tentado, ip_origem)` do controle. |

Essa interpretação reflete as constraints do banco. A imagem de Peter Chen é uma representação conceitual; as cardinalidades e a garantia física devem ser lidas conforme a tabela acima e as FKs/constraints da migration.

### Como o Driver05 usa esses dados

`POST /api/auth/login` obtém o e-mail validado pelo schema e o IP do cliente (`request.client.host`). Em uma transação, cria se necessário e bloqueia a linha de `controle_tentativas_login` com `SELECT ... FOR UPDATE`. Se `bloqueado_ate` ainda estiver no futuro, responde `429` antes de verificar a senha ou criar sessão.

Quando as credenciais falham, a rota exclui falhas anteriores a cinco minutos, insere uma linha em `falhas_login` e conta as falhas da combinação dentro da janela. A quinta falha define `bloqueado_ate` para 15 minutos à frente e responde `429`. Falhas anteriores à quinta respondem `401`. Durante o bloqueio, inclusive com senha correta, não se cria sessão nem cookie. Em login válido após o bloqueio, falhas são apagadas e `bloqueado_ate` volta a `NULL`.

O `SELECT ... FOR UPDATE` serializa atualizações para a mesma combinação e o PostgreSQL compartilha o controle entre instâncias que usam esse banco. A garantia depende de todas as instâncias apontarem para o mesmo PostgreSQL.

### Migrations e evolução do esquema

| Revisão | Conteúdo |
|---|---|
| `8c4926160d84` | Cria `controle_tentativas_login`, `perfis`, `usuarios`, `falhas_login`, `sessoes` e `usuario_perfil`, com constraints e índices efetivamente executados pela migration. |
| `4ba7b334799a` | Insere os perfis `PLANEJADOR` e `OPERADOR`. |
| `5ccce81c5c27` | Cria a tabela `produtos`. |
| `7a2c9f1d4e6b` | Cria a tabela `maquinas`. |
| `13e41f6d48c2` | Cria `sugestoes_planejamento` e `itens_sugestao_planejamento` para a US13. |
| `6b14a2e9c703` | Remove a restrição que limitava o setup total sugerido ao setup total original, permitindo considerar prazos e prioridades na US14. |
| `7c15a3e9d204` | Adiciona `maquina_id`, sua chave estrangeira e seu índice em `itens_sugestao_planejamento` para a US15. |
| `b872837156bd` | Une as revisões `6b14a2e9c703` e `7c15a3e9d204` em um único head, sem alterações adicionais no esquema. |
| `71994360e89d` | Adiciona a coluna nullable `ordens_producao.iniciado_em`, do tipo `DateTime(timezone=True)`, para registrar o início da execução. Revisão anterior: `18c2a70e6f94`. |

As migrations são aplicadas com `alembic upgrade head`, a partir de `backend/`. Para alterar o esquema, atualize o modelo e crie uma nova migration revisada; não edite uma migration já aplicada em ambientes compartilhados. A suíte de integração também aplica `head` automaticamente, sempre no PostgreSQL selecionado por `TEST_DATABASE_URL` validada com sufixo `_test`.

## Implementação atual - execução de ordens (US19)

| Tabela | Campo | Tipo | Regra |
|---|---|---|---|
| `ordens_producao` | `iniciado_em` | `DateTime(timezone=True)`, aceita `NULL` | Registra a data e hora em que o Operador inicia a execução de uma ordem vinculada a uma sequência aprovada. Antes do início, permanece `NULL`. |

A inicialização altera o status da ordem para `EM_EXECUCAO` e registra o horário em `iniciado_em`. A operação utiliza uma atualização condicional no banco de dados, impedindo que requisições concorrentes iniciem a mesma ordem. Apenas uma requisição consegue realizar a transição; as demais recebem conflito HTTP `409`.

## Implementação atual — sugestões de planejamento (US13, US14 e US15)

| Tabela | Dados e vínculos |
|---|---|
| `sugestoes_planejamento` | `id_sugestao` como chave primária, `criado_por` referenciando `usuarios`, `criado_em` e os totais de setup original e sugerido em minutos. Os totais original e sugerido são maiores ou iguais a zero. O total sugerido pode superar o original. |
| `itens_sugestao_planejamento` | Chave composta por `sugestao_id` e `ordem_id`, com referências à sugestão e a `ordens_producao`. Guarda a posição original, a posição sugerida, o setup em minutos e `maquina_id` (FK opcional para `maquinas.id_maquina`). As posições de cada sequência são positivas e únicas por sugestão. O primeiro item de cada máquina tem setup zero nas novas sugestões. |

Cada geração grava a sugestão e os itens em uma transação. A consulta pelo
planejamento recupera a última sugestão cujos itens correspondem exatamente às
ordens registradas em `itens_planejamento`. O histórico pode ser consultado pelo
identificador de cada sugestão. [Contrato da API](../../backend/README.md#us13--sequência-sugerida-de-produção)

### Alteração das restrições na US14

Na US13, o banco exigia que `tempo_setup_total_minutos` fosse menor ou igual a
`tempo_setup_original_minutos`. A US14 remove essa comparação entre os totais,
pois uma sequência que favorece o atendimento aos prazos e às prioridades pode
exigir mais tempo de setup.

A alteração foi realizada no modelo
`backend/app/models/sugestao_planejamento.py` e na migration
`backend/migrations/versions/6b14a2e9c703_permite_setup_maior_us14.py`,
posterior à revisão `13e41f6d48c2`. As restrições de não negatividade dos totais
são mantidas. Não foram adicionadas tabelas, colunas ou relacionamentos pela US14.

O algoritmo utiliza os dados já existentes das ordens de produção: prazo,
prioridade (Alta, Média ou Baixa) e duração estimada em minutos. Quando alguma
ordem selecionada possui prazo ou prioridade, todas as ordens da seleção devem
possuir os três dados para gerar a sugestão. Essa validação ocorre na aplicação,
não por uma nova restrição da tabela de sugestões. Quando nenhuma ordem possui
prazo ou prioridade, permanece o comportamento de redução de setup da US13, aplicado por máquina após a US15.

Os diagramas conceituais permanecem inalterados, pois a US14 não modifica as
entidades nem seus relacionamentos. As regras da implementação estão descritas
no [README do backend](../../backend/README.md#us14--prazos-e-prioridades-no-sequenciamento).
Os resultados dos testes estão no
[relatório da US14](../releases/release2/sprint3/relatorio-testes-us14.md).

### Associação de máquinas às sugestões na US15

A US15 registra a máquina atribuída a cada ordem na sequência sugerida.
A compatibilidade utiliza a associação existente entre produto e máquina
(`produto_maquina`). Somente máquinas ativas e associadas ao produto podem
receber novas ordens na sugestão.

| Coluna | Tipo | Chave / regra |
|---|---|---|
| `itens_sugestao_planejamento.maquina_id` | UUID NULL | FK para `maquinas.id_maquina`, denominada `fk_item_sugestao_maquina`. Índice `ix_itens_sugestao_planejamento_maquina_id`. |

A coluna aceita `NULL` para preservar sugestões gravadas antes da US15.
Não há preenchimento retroativo nem alteração da chave primária composta.
Nas novas sugestões, a aplicação sempre atribui uma máquina a cada item.
A participação relacional é MÁQUINA `(0,N)` — ITEM DA SUGESTÃO `(0,1)`;
para novos itens, a regra da aplicação exige exatamente uma máquina.
A FK garante a existência da máquina referenciada, mas não valida sua
compatibilidade com o produto nem seu estado ativo: essas verificações
ocorrem na geração da sugestão.

Quando há mais de uma máquina compatível ativa, a distribuição escolhe
aquela com menos ordens já atribuídas na sugestão, com desempate pelo
código da máquina. Essa heurística não representa uma otimização global
da carga ou da duração. Quando não existe máquina compatível ativa para
uma ordem, a API retorna 422, identifica a pendência e não grava a sugestão.

O sequenciamento é realizado separadamente para cada máquina, utilizando
as regras das US13 e US14. O primeiro item de cada máquina tem setup zero,
e não são contabilizadas trocas entre máquinas distintas. Os tempos de
setup continuam cadastrados por par direcionado de famílias, e não por
máquina. Os totais original e sugerido somam os setups das respectivas
sequências por máquina, usando a mesma distribuição de ordens. As posições
continuam globais e únicas por sugestão. Quando há dados de urgência,
as máquinas são avaliadas a partir do mesmo horário inicial.

A máquina registrada permanece vinculada ao histórico mesmo se a
compatibilidade do produto for alterada posteriormente. A consulta não
recalcula a atribuição. A FK impede a exclusão de uma máquina referenciada
por um item de sugestão.

A alteração está em `backend/app/models/sugestao_planejamento.py` e na
migration `backend/migrations/versions/7c15a3e9d204_adiciona_maquina_sugestao_us15.py`.
Essa revisão e a revisão `6b14a2e9c703` têm como origem comum a
`13e41f6d48c2`. A migration
`backend/migrations/versions/b872837156bd_unifica_migrations_us14_e_us15.py`
une as duas revisões sem executar DDL adicional.

Após `alembic upgrade head`, a revisão esperada nesta entrega é
`b872837156bd` (head). A aplicação foi confirmada nos dois bancos
isolados da US15. O downgrade da revisão da US15 remove a coluna e,
consequentemente, perde as atribuições de máquina armazenadas nela.

Os diagramas conceituais abaixo permanecem como referência de evolução;
não representam integralmente o esquema físico das sugestões.
As regras atuais estão no [README do backend](../../backend/README.md)
e os resultados no
[relatório de testes da US15](../releases/release2/sprint3/relatorio-testes-us15.md).

## 3. DER conceitual proposto — cadastros e ordens (parcialmente implementado)

![DER de cadastros em Peter Chen](diagramas/chen-cadastros.png)

| Relacionamento | Participação da primeira entidade | Participação da segunda entidade |
|---|---|---|
| FAMÍLIA — AGRUPA — PRODUTO | Família `(0,N)` | Produto `(1,1)` |
| PRODUTO — COMPATÍVEL — MÁQUINA | Produto `(0,N)` | Máquina `(0,N)` |
| PRODUTO — É SOLICITADO — ORDEM | Produto `(0,N)` | Ordem `(1,1)` |
| USUÁRIO — CRIA — ORDEM | Usuário `(0,N)` | Ordem `(1,1)` |

**Tempo por unidade pertence ao relacionamento COMPATÍVEL**, pois pode variar conforme o par produto–máquina. No modelo relacional, esse relacionamento origina `product_machines`.

## 4. DER conceitual anterior — sessões e controles técnicos (substituído)

![DER de segurança em Peter Chen](diagramas/chen-seguranca.png)

Este é um desenho conceitual anterior, não o esquema implementado. Para o modelo real de login, perfil, sessão e Driver05, use exclusivamente o DER e o catálogo da seção **Implementação atual — autenticação da US01**.

| Relacionamento | Participação da primeira entidade | Participação da segunda entidade |
|---|---|---|
| USUÁRIO — POSSUI — SESSÃO | Usuário `(0,N)` | Sessão `(1,1)` |
| USUÁRIO — ASSOCIA-SE — CONTROLE LOGIN | Usuário `(0,1)` | Controle `(0,1)` |
| USUÁRIO — SOLICITA — REGISTRO IDEMP. | Usuário `(0,N)` | Registro `(1,1)` |
| ORDEM — É RESULTADO — REGISTRO IDEMP. | Ordem `(0,1)` | Registro `(1,1)` |

No esquema integrado, `controle_tentativas_login` é identificado por `(email_tentado, ip_origem)` e pode existir para um e-mail sem usuário cadastrado. A idempotência do cadastro é implementada em `ordens_producao_operacoes`.

## 5. DER — planejamento

![DER de planejamento em Peter Chen](diagramas/chen-planejamento.png)

| Relacionamento | Participação da primeira entidade | Participação da segunda entidade |
|---|---|---|
| PLANO — CONTÉM — ALTERNATIVA | Plano `(0,N)` | Alternativa `(1,1)` |
| ALTERNATIVA — ORGANIZA — ITEM PLANEJADO | Alternativa `(0,N)` | Item `(1,1)` |
| ORDEM — É PROGRAMADA — ITEM PLANEJADO | Ordem `(0,N)` | Item `(1,1)` |
| MÁQUINA — RECEBE — ITEM PLANEJADO | Máquina `(0,N)` | Item `(1,1)` |

ITEM PLANEJADO tem identidade própria e atributos como posição, início e fim previstos. Cada item pertence a uma alternativa, representa uma ordem e indica uma máquina. Uma ordem pode aparecer em alternativas diferentes, mas somente uma vez dentro da mesma alternativa.

Plano e alternativa podem começar vazios durante sua preparação. A aprovação deve exigir conteúdo válido. O desenho não autoriza aprovar uma alternativa vazia.

### Relacionamentos complementares previstos

Para evitar uma imagem excessivamente grande, os vínculos abaixo são especificados em tabela. **Eles ainda não estão desenhados nas imagens** e devem ser acrescentados ao DER completo quando suas funcionalidades forem detalhadas.

| Relacionamento | Participações propostas | Observação |
|---|---|---|
| MÁQUINA — TEM — TRANSIÇÃO SETUP | Máquina `(0,N)`; transição `(1,1)` | A transição pertence a uma máquina. |
| FAMÍLIA — É ORIGEM — TRANSIÇÃO SETUP | Família `(0,N)`; transição `(1,1)` | Papel de origem. |
| FAMÍLIA — É DESTINO — TRANSIÇÃO SETUP | Família `(0,N)`; transição `(1,1)` | Papel de destino; não confundir com origem. |
| MÁQUINA — TEM — INDISPONIBILIDADE | Máquina `(0,N)`; intervalo `(1,1)` | Se exigido pelo backlog. |
| USUÁRIO — ELABORA — PLANO | Usuário `(0,N)`; plano `(1,1)` | Autor do plano. |
| PLANO novo — SUBSTITUI — PLANO anterior | Novo `(0,1)`; anterior `(0,N)` | Autorrelacionamento com papéis; apenas um sucessor pode permanecer vigente segundo a regra de aprovação. |
| USUÁRIO — REGISTRA — APROVAÇÃO | Usuário `(0,N)`; aprovação `(1,1)` | Autor do aceite. |
| PLANO — RECEBE — APROVAÇÃO | Plano `(0,1)`; aprovação `(1,1)` | Uma aprovação por revisão. |
| ALTERNATIVA — É ESCOLHIDA — APROVAÇÃO | Alternativa `(0,1)`; aprovação `(1,1)` | A alternativa deve pertencer ao plano aprovado. |
| ORDEM — ESTÁ ALOCADA EM — ITEM PLANEJADO | Ordem `(0,1)`; item `(0,1)` | Relacionamento adicional de alocação vigente, diferente do vínculo histórico É PROGRAMADA. |

Restrições como a alternativa pertencer ao plano aprovado e uma ordem não ocupar dois planos vigentes não são expressas somente pelas cardinalidades; precisam das regras descritas no mapeamento.

## 6. DER — execução

![DER de execução em Peter Chen](diagramas/chen-execucao.png)

| Relacionamento | Participação da primeira entidade | Participação da segunda entidade |
|---|---|---|
| ORDEM — TEM — EXECUÇÃO | Ordem `(0,1)` | Execução `(1,1)` |
| MÁQUINA — REALIZA — EXECUÇÃO | Máquina `(0,N)` | Execução `(1,1)` |
| EXECUÇÃO — REGISTRA — PAUSA | Execução `(0,N)` | Pausa `(1,1)` |
| ITEM PLANEJADO — ORIGINA — EXECUÇÃO | Item `(0,1)` | Execução `(1,1)` |

O vínculo obrigatório com ITEM PLANEJADO pressupõe execução iniciada a partir de uma sequência aprovada. Se o backlog permitir iniciar sem planejamento, essa participação precisa ser revista. A máquina e a ordem da execução devem corresponder ao item de origem.

Vínculos de autoria complementares: USUÁRIO — INICIA — EXECUÇÃO e USUÁRIO — REGISTRA — PAUSA, ambos com usuário `(0,N)` e ocorrência `(1,1)`. Para auditoria, USUÁRIO — REALIZA — EVENTO AUDITORIA tem usuário `(0,N)` e evento `(0,1)`, permitindo eventos do sistema.

## 7. Catálogo de atributos conceituais

Esta tabela descreve o DER **proposto**, não os atributos implantados. Para os campos e chaves do esquema atual, consulte as tabelas da seção **Implementação atual — autenticação da US01**. Identificadores dos desenhos estão sublinhados. Na tabela abaixo, eles aparecem em coluna própria. Não se incluem FKs como atributos conceituais: os vínculos são representados pelos relacionamentos.

| Entidade ou relacionamento | Identificador proposto | Outros atributos principais |
|---|---|---|
| USUÁRIO | identificador | nome, login, perfil, ativo |
| FAMÍLIA | código | nome, descrição, ativa |
| PRODUTO | código | nome, unidade, ativo |
| MÁQUINA | código | nome, descrição, ativa |
| ORDEM | código | quantidade, prazo, prioridade, estado |
| COMPATÍVEL (relacionamento) | par produto–máquina | tempo por unidade, ativo |
| SESSÃO | identificador | criação, expiração, último uso, revogação |
| CONTROLE LOGIN | login normalizado | tentativas falhas, início da janela, bloqueado até |
| REGISTRO IDEMPOTÊNCIA | identificador | chave da operação, tipo de operação, criação, expiração |
| TRANSIÇÃO SETUP | identificador | duração |
| INDISPONIBILIDADE | identificador | início, fim, motivo |
| PLANO | identificador | nome, horizonte, revisão, estado |
| ALTERNATIVA | identificador | nome, método, versão do algoritmo, métricas |
| ITEM PLANEJADO | identificador | posição, início/fim previstos, tempo de setup, tempo de processamento |
| APROVAÇÃO | plano (identificação dependente) | instante de aprovação |
| EXECUÇÃO | identificador | início, fim, estado |
| PAUSA | identificador | início, fim, motivo |
| EVENTO AUDITORIA | identificador | ação, tipo de objeto, objeto, instante, detalhes |

Na proposta conceitual, APROVAÇÃO é identificada pelo plano. A implementação da US17 possui a própria chave `id_aprovacao` e referencia uma origem, manual ou sugerida.

O código é um identificador de negócio para cadastros e ordens. O inventário do esquema e as migrações registram as tabelas e restrições integradas.

## 8. Mapeamento relacional proposto para PostgreSQL (não implantado)

Esta parte é **relacional**, não uma continuação da notação gráfica de Chen. As tabelas e regras abaixo são uma proposta para evolução e **não são criadas pelas migrations atuais**. A exceção — o esquema implementado de autenticação — está documentada no início do documento; não use os nomes de tabela desta seção como se já estivessem no banco.

- Entidade forte → tabela com chave primária.
- Relacionamento 1:N → FK no lado N, obrigatória quando a participação desse lado for total.
- Relacionamento N:N → tabela associativa com as duas FKs e os atributos do relacionamento.
- Relacionamento 1:1 → FK com unicidade e nulabilidade conforme a participação, ou tabela própria quando necessário.
- Identificadores de negócio → constraints de unicidade, mesmo quando a PK usa UUID.

Por exemplo, FAMÍLIA — AGRUPA — PRODUTO é convertido em `products.family_id`; COMPATÍVEL é convertido em `product_machines`, contendo o tempo por unidade.

### 2. Convenções

- Tabelas e colunas em inglês e `snake_case`, alinhadas aos arquivos Python.
- `id`: UUID, chave primária, salvo quando indicada chave composta.
- Datas de eventos: `timestamptz`; armazenar instantes e converter para o fuso da interface.
- Quantidades: `numeric(14,3)` positivo; validar se o domínio exige somente inteiros.
- Durações estimadas: segundos, com `numeric(14,3)` quando houver frações.
- Entidades mutáveis: `created_at`, `updated_at` e `version bigint NOT NULL DEFAULT 1`.
- Cadastros referenciados por histórico devem ser inativados, não apagados em cascata.
- Códigos e login normalizados antes da gravação, com unicidade no banco.
- Estados e perfis devem ter valores controlados por constraint ou enum; sua lista definitiva depende dos critérios de aceite.

### 3. Tabelas — base funcional


#### `users` — usuários

| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK. |
| `name` | varchar(150) | Obrigatório. |
| `login` | varchar(254) | Obrigatório, normalizado e único. Validar uso de e-mail como login. |
| `password_hash` | text | Hash de senha; nunca retornar na API. |
| `role` | varchar(30) | Proposta: `planner` ou `operator_supervisor`. |
| `is_active` | boolean | Controla acesso sem excluir histórico. |
| `created_at`, `updated_at`, `version` | campos comuns | Rastreabilidade e concorrência. |

#### `machines` — máquinas

| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK. |
| `code` | varchar(50) | Único e obrigatório. |
| `name` | varchar(150) | Obrigatório. |
| `description` | text | Opcional. |
| `is_active` | boolean | Máquina inativa não recebe novos planejamentos. |
| `created_at`, `updated_at`, `version` | campos comuns | Rastreabilidade e concorrência. |

Disponibilidade não deve ser inferida apenas de `is_active`: manutenção e indisponibilidade temporal pertencem a intervalos próprios, caso exigidos pelo backlog.

#### `families` — famílias de produtos

| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK. |
| `code` | varchar(50) | Único e obrigatório. |
| `name` | varchar(150) | Obrigatório. |
| `description` | text | Opcional. |
| `is_active` | boolean | Preserva referências históricas. |
| `created_at`, `updated_at`, `version` | campos comuns | Rastreabilidade e concorrência. |

#### `products` — produtos

| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK. |
| `family_id` | uuid | FK para `families`, obrigatória. |
| `code` | varchar(50) | Único e obrigatório. |
| `name` | varchar(150) | Obrigatório. |
| `unit` | varchar(20) | Unidade da quantidade, por exemplo `un` ou `kg`; validar domínio. |
| `is_active` | boolean | Impede uso em novos cadastros conforme regra acordada. |
| `created_at`, `updated_at`, `version` | campos comuns | Rastreabilidade e concorrência. |

#### `product_machines` — compatibilidade e tempo de processamento

| Campo | Tipo | Regra |
|---|---|---|
| `product_id` | uuid | FK para `products`; parte da PK composta. |
| `machine_id` | uuid | FK para `machines`; parte da PK composta. |
| `processing_seconds_per_unit` | numeric(14,3) | Maior que zero; proposto como entrada da estimativa de duração. |
| `is_active` | boolean | Controla a disponibilidade da associação. |
| `created_at`, `updated_at`, `version` | campos comuns | Rastreabilidade e concorrência. |

A fórmula inicial é `duração = quantidade × tempo por unidade`. Confirmar se os dados de entrada do backlog usam velocidade, duração por lote ou outra medida antes de adotar esse campo.

#### `production_orders` — ordens de produção

| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK. |
| `code` | varchar(50) | Identificador único de negócio. |
| `product_id` | uuid | FK para `products`, obrigatória. |
| `quantity` | numeric(14,3) | Maior que zero. |
| `due_at` | timestamptz | Prazo de conclusão; validar obrigatoriedade. |
| `priority` | smallint | Proposta: 1 a 5, sendo 1 a maior prioridade; confirmar escala. |
| `status` | varchar(30) | Proposta: `pending`, `in_progress`, `completed`, `cancelled`. |
| `created_by` | uuid | FK para `users`, obrigatória. |
| `created_at`, `updated_at`, `version` | campos comuns | Rastreabilidade e concorrência. |

Não criar uma restrição única sobre produto, quantidade e prazo: duas ordens legítimas podem compartilhar esses valores. A prevenção de reenvios depende da chave de idempotência.

O vínculo com planejamento é representado pelos itens e pela aprovação da sequência. Evitar duplicar essa informação em um estado `planned` sem uma regra explícita de sincronização.

### 4. Proposta anterior de autenticação e idempotência — substituída para autenticação

`auth_sessions`, `login_guards` e `idempotency_records` pertencem ao mapeamento conceitual. A API integrada usa `sessoes`, `controle_tentativas_login`, `falhas_login` e `ordens_producao_operacoes`.


#### `auth_sessions`

| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK. |
| `user_id` | uuid | FK obrigatória para `users`. |
| `token_hash` | text | Único; hash do token aleatório enviado ao navegador. |
| `created_at` | timestamptz | Início da sessão. |
| `expires_at` | timestamptz | Expiração absoluta obrigatória. |
| `last_seen_at` | timestamptz | Suporte a timeout por inatividade se exigido pelo Driver06. |
| `revoked_at` | timestamptz | Nulo enquanto não revogada. |

Uma sessão só autoriza acesso se o usuário estiver ativo e todos os limites de expiração/revogação forem respeitados. Atualizar `last_seen_at` não deve eliminar a expiração absoluta. Validar no Driver06 os limites exatos e a política de sessões simultâneas.

#### `login_guards`

| Campo | Tipo | Regra |
|---|---|---|
| `normalized_login` | varchar(254) | PK; permite controlar tentativas mesmo para login inexistente. |
| `user_id` | uuid | FK opcional para `users`, única quando preenchida. |
| `failed_attempts` | integer | Maior ou igual a zero. |
| `window_started_at` | timestamptz | Início da janela de contagem. |
| `blocked_until` | timestamptz | Opcional; representa o bloqueio em vigor. |
| `updated_at` | timestamptz | Última atualização. |

Criar/atualizar o controle atomicamente, com unicidade e bloqueio de linha ou operação equivalente. Contadores por IP, se necessários, são complementares e precisam de regra própria. Validar no Driver05 limiar, janela, duração e condições de reset. Aplicar retenção a registros de logins inexistentes para evitar crescimento ilimitado.

Na árvore anterior foi sugerido `login_attempt.py`; este modelo propõe `login_guard.py` para representar o estado agregado. Um log de cada tentativa pode ser adicionado separadamente se houver requisito de auditoria.

#### `idempotency_records`

Escopo inicial: cadastro de ordem de produção. Uma generalização para outros recursos exige um contrato explícito.

| Campo | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK. |
| `user_id` | uuid | FK obrigatória para `users`. |
| `operation` | varchar(80) | Tipo de operação; inicialmente `create_production_order`. |
| `idempotency_key` | varchar(128) | Chave recebida do cliente. |
| `request_hash` | text | Hash dos dados validados e normalizados da solicitação. |
| `production_order_id` | uuid | FK obrigatória e única para a ordem criada. |
| `response_status` | smallint | Status HTTP do resultado persistido. |
| `response_body` | jsonb | Resposta original, sem segredos, para repetição consistente. |
| `created_at` | timestamptz | Registro da operação. |
| `expires_at` | timestamptz | Fim da retenção mínima definida no Driver02. |

Constraint: `UNIQUE(user_id, operation, idempotency_key)`.

A ordem e o registro de idempotência são confirmados na **mesma transação**. Em corrida entre duas solicitações, a perdedora deve desfazer integralmente sua tentativa e consultar o resultado confirmado. Nenhuma resposta de sucesso deve ser emitida antes do commit. A exclusão de chaves expiradas não pode ocorrer antes da janela garantida.

### 5. Evolução — planejamento e setups

As entidades desta seção pertencem ao mapeamento original. O inventário do esquema integrado registra as tabelas de setup, planejamento manual, sugestões e aprovações que entraram na Release 2.


| Entidade | Campos principais propostos | Regras |
|---|---|---|
| `setup_transitions` | `id`, `machine_id` FK, `from_family_id` FK, `to_family_id` FK, `duration_seconds`, `version` | Único por máquina/origem/destino; duração ≥ 0. Não presumir simetria nem setup zero quando faltar configuração. |
| `machine_unavailability` | `id`, `machine_id` FK, `starts_at`, `ends_at`, `reason` | Intervalo final posterior ao inicial; criar se a indisponibilidade temporal for exigida. |
| `production_plans` | `id`, `name`, `horizon_start`, `horizon_end`, `revision`, `supersedes_plan_id` FK opcional, `status`, `created_by` FK, `version` | Horizonte válido; revisão preserva o plano anterior. |
| `plan_alternatives` | `id`, `plan_id` FK, `name`, `method`, `algorithm_version`, `input_snapshot` jsonb, `metrics` jsonb, `created_at` | Alternativas manuais e geradas; snapshot guarda entradas e versões usadas. |
| `plan_items` | `id`, `alternative_id` FK, `order_id` FK, `machine_id` FK, `position`, `planned_start`, `planned_end`, `setup_seconds`, `processing_seconds` | Único por `(alternative_id, order_id)` e por `(alternative_id, machine_id, position)`; tempos válidos. |
| `plan_approvals` | `plan_id` PK/FK, `alternative_id`, `approved_by` FK, `approved_at` | Uma alternativa aprovada por revisão do plano; FK composta garante que a alternativa pertence ao plano. |
| `active_order_allocations` | `order_id` PK/FK, `plan_item_id` FK única | Uma alocação ativa por ordem entre todos os planos aprovados. |

Para a FK composta de aprovação, definir `UNIQUE(plan_id, id)` em `plan_alternatives` e fazer `(plan_id, alternative_id)` de `plan_approvals` referenciar esse par.

Ao aprovar ou replanejar, atualizar aprovação, alocações ativas e substituição do plano em uma única transação. A unicidade de `active_order_allocations.order_id` evita que dois planos concorrentes aprovem a mesma ordem. A relação entre alocação, item e ordem também deve ser garantida por FK composta ou regra transacional equivalente, não apenas pela interface.

Conflitos de ocupação da mesma máquina exigem serialização consistente da aprovação por máquina (por exemplo, bloqueios transacionais adquiridos em ordem estável) e revalidação de intervalos. A unicidade da ordem, sozinha, não impede sobreposição de ordens diferentes.

Ficam pendentes: estado inicial da máquina para o primeiro setup, setups por produto, significado de início/fim em relação ao setup, horizonte por turno, calendário de trabalho e critérios de desempate. Essas definições afetam o cálculo do prazo e devem integrar os testes do algoritmo.

### 6. Evolução — execução e indicadores


| Entidade | Campos principais propostos | Regras |
|---|---|---|
| `executions` | `id`, `order_id` FK única, `machine_id` FK, `source_plan_item_id` FK, `started_by` FK, `started_at`, `finished_at`, `status`, `version` | Uma execução por ordem no MVP sem divisão de lote; conclusão não antecede início; preservar vínculo ao planejamento usado no início. |
| `execution_pauses` | `id`, `execution_id` FK, `started_at`, `ended_at`, `reason`, `created_by` FK | No máximo uma pausa aberta por execução; intervalos não podem se sobrepor. |
| `audit_events` | `id`, `actor_user_id` FK opcional, `action`, `entity_type`, `entity_id`, `occurred_at`, `request_id`, `details` jsonb | Registro de ações relevantes; não incluir senhas, cookies ou tokens. |

Proteger início, pausa, retomada e conclusão com transação e controle de concorrência. Ao concluir uma execução, definir o tratamento de uma pausa ainda aberta. O início deve validar a alocação aprovada e a ocupação da máquina.

Se o tempo real descontar pausas, calcular `fim − início − soma das pausas válidas`, evitando dupla subtração por intervalos sobrepostos. Não interpretar pausas de produção como setup sem regra explícita.

Indicadores iniciais podem ser consultas sobre planos e execuções. Não é necessário criar uma tabela genérica de indicadores antes de definir as métricas e sua frequência de atualização.

### 7. Integridade, concorrência e índices

| Necessidade | Implementação proposta |
|---|---|
| Atualizações concorrentes | `UPDATE ... WHERE id = :id AND version = :expected_version`, incrementando `version` na mesma instrução; zero linhas implica conflito. |
| Operações com várias gravações | Serviço controla uma transação; repositórios usam a mesma sessão e não confirmam isoladamente. |
| Preservação histórica | FKs com exclusão restrita nos cadastros usados; inativação como regra inicial. |
| Consulta de ordens | Índice proposto em `(status, due_at)`; validar com consultas reais. |
| Sessões | Índice único em `token_hash`; índices em `user_id` e `expires_at` conforme consultas e limpeza. |
| Idempotência | Índice único composto da chave; índice em `expires_at` para limpeza. |
| Sequência aprovada | Índice de itens por `(alternative_id, machine_id, position)` e consulta pela aprovação. |
| Execuções e pausas | Índices por `order_id` e `execution_id`; índice único parcial para pausa aberta. |

Não criar índices indiscriminadamente: medir consultas com volumes representativos e verificar planos de execução. A paginação, a ordenação estável e a ausência de consultas repetidas por item também fazem parte do desempenho.

### 8. Ordem de implementação sugerida

1. Configurar Alembic, convenções e banco de teste.
2. Criar usuários, sessões e controle de login.
3. Criar famílias, máquinas, produtos e associação de compatibilidade, após validar suas cardinalidades.
4. Criar ordens e idempotência; testar integridade e atualizações concorrentes.
5. Evoluir setups, planos, alternativas, aprovação e alocações.
6. Evoluir execução, pausas e indicadores conforme as US.

Cada etapa precisa de migrações revisadas e testes sobre PostgreSQL. Os testes dos drivers devem incluir falhas e concorrência real, além dos fluxos de sucesso. A aprovação deste documento não substitui o aceite das US nem as evidências do DoD.

### 9. Referências

- Proposta do SetupFlow, versão 1.0, de 09/10/2026: escopo macro, perfis e stack.
- Decisões de organização e drivers discutidas na conversa do projeto.
- [Arquitetura do sistema](arquitetura.md).

Este arquivo é uma proposta lógica. Limites dos drivers, regras de acesso e detalhes de negócio devem ser confrontados com as especificações aprovadas antes das migrações definitivas.
