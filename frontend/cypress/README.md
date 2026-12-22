# Aceite BDD das US02, US03, US04, US05, US06, US08, US11, US13, US14, US15, US16, US17, US18, US19, US20, US21 e US32

A suíte utiliza Cypress 16 + Cucumber/Gherkin em português, API FastAPI real e PostgreSQL exclusivo para testes.

Os PRs integrados e o DoD concluído por entrega estão no [estado das entregas](../../docs/status-projeto.md). Os cenários de recuperação após falha temporária de identidade entraram na `main` com o BUG-005. Os resultados do reteste local foram obtidos em `docs/qualidade`. [PR #32](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/pull/32) · [Reteste do BUG-005](../../docs/qualidade/release-2/auditoria-bugs/reteste-bug005.md)

A US32 cobre o gerenciamento de usuários, com os casos `@CT32` a `@CT43`. A US11 cobre a consulta da matriz de setup e a regressão de famílias ausentes. A US13 automatiza os 13 casos de geração e consulta da sequência sugerida em [`sugestao.feature`](e2e/sugestao.feature).

A US14 automatiza seis execuções de sequenciamento por prazos e prioridades
em [`prazos-prioridades.feature`](e2e/prazos-prioridades.feature).

A US15 automatiza cinco cenários de compatibilidade entre produtos e máquinas
em [`compatibilidade.feature`](e2e/compatibilidade.feature).

A US16 automatiza a consulta comparativa em [`comparacao.feature`](e2e/comparacao.feature).
O mesmo arquivo cobre a comparação durante falha do catálogo de máquinas.

A US17 automatiza os cenários de aprovação e consulta da sequência para
execução em [`aprovacao.feature`](e2e/aprovacao.feature).

O smoke usa `@smoke` e a regressão usa `@regressao`. Na US13, o smoke inclui o CT-107 e o CT-110.

## US03 · Gerenciamento de máquinas

Os cenários foram derivados da [implementação original](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/pull/6) e dos [testes de integração da US03](../../backend/testes/integration/test_us03_maquinas.py). A história está registrada em [SC-20](https://gerencia-team-arthur-leo-luiz.atlassian.net/browse/SC-20).

- [Cadastro de máquinas](e2e/maquinas.feature) valida campos obrigatórios, descrição opcional, normalização e unicidade do código, consulta após recarregar, edição, inativação, reativação, cancelamento de exclusão/ativação/inativação, exclusão sem vínculos e acesso restrito ao Planejador.
- [Compatibilidade e sequenciamento](e2e/compatibilidade.feature) reaproveita o caso `US15_CT04` para inativar a máquina pela tela e confirmar que a geração de uma nova sugestão é rejeitada. Também verifica que a inativação preserva planejamentos existentes, que a reativação permite novas sugestões e que a exclusão continua bloqueada quando um item de sugestão referencia a máquina.

Com o ambiente local abaixo em execução, rode somente os cenários da US03 a partir de `frontend`:

```powershell
npm run test:e2e -- --tags "@US03 and not @wip" --suite us03 --browser chrome
```

A regressão no GitHub Actions inclui a US03 nos jobs **Acceptance BDD - regressão**. Os artefatos `acceptance-bdd-chrome` e `acceptance-bdd-electron` incluem o resumo da execução, relatórios Cucumber e JUnit, vídeos e capturas de falhas.

## Ambiente local

Use um banco **exclusivo** terminado em `_e2e_test`, por exemplo
`setupflow_e2e_test`. Ele será limpo antes de **cada** cenário. O banco usado
por Pytest e o banco de desenvolvimento/demonstração devem ser diferentes.

No PostgreSQL, com uma conta autorizada a criar bancos, prepare:

```sql
CREATE DATABASE setupflow_e2e_test OWNER setupflow_dev ENCODING 'UTF8';
```

No primeiro PowerShell, na raiz do repositório, configure as credenciais locais
sem incluí-las nas evidências. Informe uma URL SQLAlchemy válida, com a senha
percent-encoded se contiver caracteres especiais:

```powershell
$env:DB_USER = 'setupflow_dev'
$env:DB_PASSWORD = Read-Host 'Senha local do PostgreSQL'
$env:DB_HOST = 'localhost'
$env:DB_PORT = '5432'
$env:DB_NAME = 'setupflow_e2e_test'
$env:COOKIE_SECURE = 'false'
$env:E2E_DATABASE_URL = Read-Host 'URL PostgreSQL do banco E2E (postgresql+psycopg://...)'
Set-Location backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

No segundo terminal, a partir da raiz:

```powershell
Set-Location frontend
npm ci
npx cypress install
npm run build
npm run preview -- --host 0.0.0.0 --port 5173
```

No terceiro terminal, a partir da raiz, informe a **mesma URL E2E** usada pelo
backend. As variáveis `DB_*` também são necessárias para executar o script inicial
no cenário de instalação, pois a configuração da aplicação é validada no import.

```powershell
$env:DB_USER = 'setupflow_dev'
$env:DB_PASSWORD = Read-Host 'Senha local do PostgreSQL'
$env:DB_HOST = 'localhost'
$env:DB_PORT = '5432'
$env:DB_NAME = 'setupflow_e2e_test'
$env:E2E_DATABASE_URL = Read-Host 'URL PostgreSQL do banco E2E (postgresql+psycopg://...)'
$env:E2E_PYTHON = (Resolve-Path backend/.venv/Scripts/python.exe).Path
Set-Location frontend
npm run test:e2e:smoke -- --browser chrome
npm run test:e2e:regressao -- --browser chrome
npm run test:e2e:regressao -- --browser electron
```

Execute os navegadores sequencialmente quando compartilham o banco local. No
CI, cada navegador roda em outro job, com seu próprio serviço PostgreSQL.
Para o modo interativo, use `npm run test:e2e:open` no mesmo ambiente. O terminal
não deve definir `ELECTRON_RUN_AS_NODE` para iniciar o aplicativo interativo.

## Como a preparação funciona

`cypress.config.cjs` registra tasks Node que executam `scripts.seed_e2e`, sem
expor endpoints de teste na API. O script só abre conexão para um PostgreSQL
cujo nome termine em `_e2e_test`. Há seis testes unitários verificando a recusa
antes de qualquer conexão para configurações inválidas ou bancos indevidos.

As fixtures geram usuários fictícios com perfis Administrador/Planejador/Operador,
conta inativa, conta sem vínculos e autores de ordem e planejamento. A senha
fictícia da suíte é definida em `seed_e2e.py` e nos steps. Senhas são digitadas
com `log: false`; os tasks de autenticação não registram cookies nos relatórios.

Para a US11, os modos `matriz` e `matriz-vazia` preparam duas famílias fictícias (`FAM-A` e `FAM-B`). O modo `matriz` cadastra tempos direcionais de 30 minutos de A para B e 75 minutos de B para A. O modo `matriz-vazia` mantém as famílias, mas não cadastra tempos de setup.

Cada funcionalidade prepara seus dados em um hook restrito à tag da US correspondente.

### Cenários da US04

[`produtos.feature`](e2e/produtos.feature) complementa a cobertura do cadastro de
produtos (SC-21, task SC-93). Os steps reutilizam o seed `normal` antes de cada
cenário, com autenticação real do Planejador, API e PostgreSQL isolado.
A URL da API é obtida de `Cypress.expose('apiBaseUrl')`.

| Tag | Cobertura |
| --- | --- |
| `@SC93-01` | Cadastro válido (HTTP 201), listagem e persistência após recarregar |
| `@SC93-02` | Produto cadastrado disponível e selecionável no formulário de ordens |
| `@SC93-03` | Três exemplos: ausência de código, nome ou unidade; bloqueio na interface e preservação dos registros |
| `@SC93-04` | Código duplicado (HTTP 409) e preservação do produto original |

As tags `@US04` e `@SC93` selecionam as seis execuções. A tag `@regressao`
integra os casos à regressão existente em Chrome e Electron; `@smoke` seleciona
o cadastro válido. Os testes verificam a seleção do produto na ordem, sem
cadastrar uma nova ordem. Os resultados locais e as evidências selecionadas
estão no [relatório de testes da US04](../../docs/releases/release3/sprint4/relatorio-testes-us04.md).
A aprovação local não substitui a execução no CI.

No Windows CMD, se o runner não encontrar dependências Python (por exemplo,
`pwdlib`), configure `E2E_PYTHON` na pasta `frontend` para apontar ao ambiente
virtual do backend, ou ative esse ambiente antes de executar o Cypress:

```cmd
set "E2E_PYTHON=%CD%\..\backend\.venv\Scripts\python.exe"
```

### Cenários da US05

[`familias.feature`](e2e/familias.feature) automatiza o cadastro de famílias de produtos. Os steps estão em [`familias.js`](support/step_definitions/familias.js).

A suíte utiliza a tag `@US05`, com preparação da massa `normal` antes de cada cenário, autenticação real de um Planejador de Produção e API/PostgreSQL de testes.

| Tag | Cobertura |
| --- | --- |
| `@US05-01` | Cadastro válido, mensagem de sucesso, exibição na listagem e disponibilidade no seletor de famílias dos produtos |
| `@US05-02` | Dois exemplos: ausência de código e ausência de nome; validação HTML e bloqueio do POST |

A tag `@smoke` seleciona o cadastro válido. A tag `@excecao` seleciona os dois exemplos de campos obrigatórios não preenchidos. A tag `@regressao` inclui todos os três casos na regressão.

Comandos para executar a US05:

```sh
npm run test:e2e -- --browser chrome --tags "@US05 and not @wip"
npm run test:e2e -- --browser electron --tags "@US05 and not @wip"
```

Os resultados e as evidências das execuções locais estão no [relatório de testes da US05](../../docs/releases/release3/sprint4/relatorio-testes-us05.md).

### Cenários da US06

[`associacao-familia.feature`](e2e/associacao-familia.feature) complementa a cobertura
da associação de produtos a famílias (SC-23, task SC-87). Os steps estão em
[`associacao-familia.js`](support/step_definitions/associacao-familia.js).

Cada cenário reutiliza o seed `matriz-vazia`, com o produto `PROD-E2E` sem família,
as famílias ativas e a autenticação real de um Planejador no banco E2E isolado.

| Tag | Cobertura |
| --- | --- |
| `@SC87-01` | Seleção sem gravação imediata, confirmação (HTTP 200) e persistência após recarregar |
| `@SC87-02` | Rejeição da confirmação sem família, mensagem de validação e ausência de PATCH |
| `@SC87-03` | Remoção explícita da associação, preservação do produto e persistência após recarregar |

A tag `@smoke` seleciona a associação válida. As tags `@SC87` e `@US06`
selecionam os três cenários, e `@regressao` os inclui na regressão existente
de Chrome e Electron no CI. Não há necessidade de um novo workflow.

```cmd
npm run test:e2e -- --browser chrome --tags "@SC87" --suite sc87-us06
npm run test:e2e -- --browser chrome --tags "@SC87 or @US04 or @US05" --suite sc87-validacao-local
```

O [relatório de testes da US06](../../docs/releases/release3/sprint5/relatorio-testes-us06.md)
registra as execuções locais, o timeout de preparação da US04 e o reteste
isolado. A validação local não substitui o CI nem a revisão independente.

### Cenários da US13

O modo `sugestao` prepara usuários, famílias A e B, a máquina ativa M01 e as ordens OP01 a OP05 em um banco reiniciado por cenário. Os produtos das ordens são associados à M01, inclusive o produto sem família usado nos testes de validação. Os steps cadastram os tempos direcionais necessários pela API real. O task `e2e:inspecionar-sugestoes` lê as contagens de sugestões e itens no banco isolado para verificar que uma falha de validação não grava registros parciais.

| Tags | Cobertura |
| --- | --- |
| `@CT79`, `@CT80`, `@CT81` | Redução de setup, ordem única e resultado restrito aos IDs selecionados |
| `@CT82`, `@CT83`, `@CT84` | Produto sem família, sentido de troca ausente e nova tentativa após corrigir os dados |
| `@CT85` | Negação de acesso ao Operador pela API e preservação da sugestão e do planejamento existentes |
| `@CT107`, `@CT108`, `@CT109` | Geração antes de salvar o manual, preservação da sequência de menor custo e empate |
| `@CT110`, `@CT111`, `@CT112` | Recuperação após recarregar, seleção vazia e várias ordens da mesma família |

O CT-119 depende da integração com a US15. Os cenários específicos abaixo
validam a compatibilidade; não há confirmação de equivalência com o CT-119
nos identificadores registrados nesta execução.

### Cenários da US14

A US14 utiliza o modo `sugestao` para preparar os dados de teste,
reaproveitando as fixtures e os steps da US13.

Os cenários verificam o sequenciamento considerando prazos, prioridades,
durações estimadas e tempos de setup, utilizando a API e o banco de testes.

| Caso | Cobertura |
| --- | --- |
| US14_CT01 | Priorização de ordem urgente mesmo com aumento de setup |
| US14_CT02 | Prazo mais próximo antes do setup menor em ordens de mesma prioridade |
| US14_CT03 | Prioridades diferentes em ordens de mesmo prazo |
| US14_CT04 | Bloqueio da geração com dados de planejamento incompletos |
| CT-115 (`@US14_CT05`, `@CT115`) | Prazo restritivo antecipa Baixa sem atrasar Alta. Com ambos os prazos viáveis, Alta vem primeiro |

A tag `@US14` seleciona todos os casos da história. A tag `@CT115`
seleciona os dois exemplos de conflito.

### Cenários da US15

A US15 compartilha o modo `sugestao` e os steps da US13 e US14. Os cenários
criam máquinas adicionais e alteram as associações dos produtos pela API.
A validação confere a atribuição de máquinas na resposta da API e na tela,
bem como a persistência da sugestão ou a ausência de registros em caso de erro.

| Caso | Cobertura |
| --- | --- |
| `@US15_CT01` | Atribuição a máquinas compatíveis diferentes, sem setup entre máquinas |
| `@US15_CT02` | Distribuição de ordens entre máquinas compatíveis |
| `@US15_CT03` | Bloqueio de ordem sem máquina compatível, sem persistência |
| `@US15_CT04` | Bloqueio quando a única máquina compatível está inativa |
| `@US15_CT05` | Separação de famílias entre máquinas compatíveis quando faltam setups na distribuição inicial |

A tag `@US15` seleciona os cinco cenários. A regressão direcionada às três
histórias de sequenciamento usa `@US13 or @US14 or @US15`.

### Cenários da US16

| Caso | Cobertura |
| --- | --- |
| CT-120 | Sequências lado a lado, mudanças de posição e diferença de setup |
| CT-121 | Orientação para gerar uma sugestão antes de comparar |
| CT-122 | Preservação das sequências gravadas após a consulta |
| `@US16_Catalogo` | Comparação e ordens disponíveis com HTTP 503 simulado no catálogo, aviso específico e retorno da identificação nominal |

### Cenários da US17

| Caso | Cobertura |
| --- | --- |
| CT-123 | Aprovar o manual, recarregar e conferir a sequência persistida com o Planejador e o Operador |
| CT-124 | Informar ausência de planejamento e verificar que nenhuma aprovação foi registrada |
| CT-125 | Escolher explicitamente a sugestão entre duas sequências e preservar os registros de origem |

### Cenários da US18

[`sequencia-aprovada.feature`](e2e/sequencia-aprovada.feature) cobre sete execuções:
consulta como Operador, status atuais, ausência de aprovação,
paginação de 101 ordens em 50/50/1 com posições contínuas, troca de aprovação,
recuperação após HTTP 503, retorno ao login por HTTP 401 e bloqueio do
Administrador exclusivo com HTTP 403 e uso da URL configurada para login,
identidade e programação (`@US18_API_CONFIG`). As funções de supervisão
pertencem ao perfil Operador; não há perfil Supervisor separado.

Os modos `programacao` e `programacao-vazia` do seed usam somente o banco
`*_e2e_test`. O primeiro prepara duas publicações (101 e 3 ordens), códigos
em ordem decrescente para detectar reordenação indevida e estados posteriores
à aprovação. O segundo mantém usuários sem aprovações. A conta de Administrador
exclusivo é criada apenas nesses modos e no controle de acesso, preservando as
fixtures das demais histórias. A migration `18c2a70e6f94` deve estar aplicada.

```sh
npm run test:e2e -- --browser chrome --tags '@US18' --suite us18
npm run test:e2e -- --browser chrome --tags '@US18 or @US17 or @SC85' --suite us18-integrada
npm run test:e2e:regressao -- --browser chrome
npm run test:e2e:regressao -- --browser electron
```

Para validar a base configurada, gere o frontend com
`VITE_API_URL=http://127.0.0.1:8000/api///`, execute o preview e rode o cenário
`@US18_API_CONFIG` com `E2E_API_URL=http://127.0.0.1:8000` e
`CYPRESS_baseUrl=http://127.0.0.1:5173`. O teste verifica as URLs reais de
login, identidade, resumos e itens. As barras finais são normalizadas pela
configuração central. Refaça o build sem o override para executar as demais
suítes existentes, cujas fixtures usam a API local padrão.

A tag `@regressao` inclui automaticamente a US18 nos dois navegadores do CI.
Os testes usam login real, API e PostgreSQL; apenas os cenários de erro
interceptam a consulta para injetar 503 ou 401. Um print por cenário é salvo
nos artefatos, junto aos relatórios e vídeos do runner existente.
As execuções locais e evidências selecionadas estão no
[relatório da US18](../../docs/releases/release3/sprint4/relatorio-testes-us18.md).

### Cenários da US19

[`iniciar-ordem.feature`](e2e/iniciar-ordem.feature) automatiza cinco cenários da inicialização de ordens aprovadas:

| Tag | Cobertura |
|---|---|
| `@US19_01` | Operador inicia uma ordem pendente e a interface mostra status e horário registrados |
| `@US19_02` | Ordens em execução ou concluídas não oferecem a ação de início |
| `@US19_03` | O Planejador não visualiza a ação de início |
| `@US19_04` | A interface apresenta o conflito quando a ordem deixa de estar disponível |
| `@US19_05` | A interface apresenta o conflito quando a ordem já foi iniciada |

Os cenários usam o seed `programacao` e o banco exclusivo `*_e2e_test`.

Na pasta `frontend`, configure `E2E_PYTHON` e `E2E_DATABASE_URL` conforme as instruções gerais deste guia.

Comando de execução:

    npm run test:e2e -- --browser chrome --tags "@US19" --suite us19

Os cenários `US19_04` e `US19_05` interceptam respostas HTTP `409` para verificar as mensagens apresentadas na interface. As respostas reais do endpoint são verificadas pelos testes de integração do backend.

Os resultados e capturas estão no [relatório de testes da US19](../../docs/releases/release3/sprint4/relatorio-testes-us19.md) e no [registro de evidências](../../docs/releases/release3/sprint4/evidencias/us19/README.md).

### Cenários da US20

O arquivo `finalizar-ordem.feature` contém cinco cenários de aceitação:

| Tag | Cobertura |
|---|---|
| `@US20_01` | Operador finaliza ordem em execução e visualiza o horário de conclusão |
| `@US20_02` | Ordem concluída não permite nova finalização |
| `@US20_03` | Ordem pendente não apresenta a ação de finalização |
| `@US20_04` | Planejador não visualiza a ação de finalização |
| `@US20_05` | Interface apresenta mensagem quando a API rejeita a operação com HTTP 409 |

Os cenários utilizam o seed `programacao` e o banco exclusivo de testes E2E.

Para executar a US20, na pasta `frontend`, utilize:

`npm run test:e2e -- --browser electron --tags "@US20" --suite us20`

A regressão da US19 pode ser executada com:

`npm run test:e2e -- --browser electron --tags "@US19" --suite us19`

Os resultados locais e as capturas estão documentados no [relatório de testes da US20](../../docs/releases/release3/sprint4/relatorio-testes-us20.md) e no [README das evidências](../../docs/releases/release3/sprint4/evidencias/us20/README.md).

### Cenários da US21

A feature [`registrar-interrupcao.feature`](e2e/registrar-interrupcao.feature) usa o seed `programacao` e a API real. No cenário de conflito, a ordem é concluída pela API enquanto o formulário permanece aberto no navegador. Assim, o teste verifica o HTTP 409, a mensagem da tela e a ausência de registros no histórico.

| Tag | Cobertura |
| --- | --- |
| `@US21_01` | Registrar interrupção, exibir data e hora e manter a ordem em execução |
| `@US21_02` | Rejeitar o registro após conclusão da ordem e preservar o histórico vazio |
| `@US21_03` | Exigir o motivo na tela e impedir a gravação |
| `@US21_04` | Recuperar múltiplas interrupções após finalizar a ordem e recarregar a página |
| `@US21_05` | Restringir a ação ao Operador na API e na interface |

O primeiro cenário participa do smoke e os cinco participam da regressão em Chrome e Electron. Para rodar somente a US21, execute na pasta `frontend` com o ambiente E2E configurado.

```powershell
npm run test:e2e -- --browser electron --tags "@US21" --suite us21
```

Os resultados estão no [relatório de testes da US21](../../docs/releases/release3/sprint4/relatorio-testes-us21.md) e as capturas no [registro de evidências](../../docs/releases/release3/sprint4/evidencias/us21/README.md).

### Cenários da US08

[Definir prazo e prioridade](e2e/definir-prazo-prioridade.feature) cobre os sete
critérios de aceite da [US08 (SC-25)](https://gerencia-team-arthur-leo-luiz.atlassian.net/browse/SC-25)
na [SC-94](https://gerencia-team-arthur-leo-luiz.atlassian.net/browse/SC-94).
A suíte reaproveita os casos da [integração original](../../backend/testes/integration/test_us08_prazo_prioridade_ordem.py)
e prepara uma ordem pendente e sem vínculos no banco E2E antes de cada execução.

Os nove casos verificam definição com prazo para hoje, alteração com prazo futuro,
consulta após recarregar e preservação do identificador e da quantidade de ordens.
A suíte também cobre campos vazios, prazo passado, data malformada, prioridade
fora do domínio, exclusão entre a abertura e o envio do formulário e acesso do
Operador. A data de referência vem do backend.

```powershell
npm run test:e2e -- --browser chrome --tags '@US08' --suite us08
```

A regressão de aceite do GitHub Actions inclui `@US08` em Chrome e Electron.
Os artefatos `acceptance-bdd-chrome` e `acceptance-bdd-electron` registram o resumo
da execução, relatórios Cucumber e JUnit, vídeos e capturas de falhas.

### Cenários da US32

O CT43 começa sem contas e chama o script inicial com entradas controladas;
depois verifica o login do administrador e o cadastro de outra conta pela tela.
Os demais cenários também são independentes e podem ser executados isoladamente.

### Execução com contêiner

Quando o Python está em um contêiner já configurado para esse banco, é possível
usar `E2E_SEED_CONTAINER=<nome>` em vez de `E2E_PYTHON`. O contêiner deve ter o
repositório montado, dependências instaladas, diretório de trabalho `backend` e
as variáveis `DB_*`/`E2E_DATABASE_URL` corretas. Não é necessário para executar no CI.

## Tags e comandos

`cypress.config.cjs` descobre as features de aceite em `cypress/e2e/*.feature` e filtra os cenários pelas tags, com API e banco reais. `cypress.config.ts` executa os cenários de autenticação.


| Comando | Seleção |
| --- | --- |
| `npm run test:e2e:smoke -- --browser chrome` | `@smoke and not @wip` |
| `npm run test:e2e:regressao -- --browser electron` | `@regressao and not @wip` |
| `npm run test:e2e -- --browser chrome --tags "@SC93" --suite sc93-us04` | Seis casos de cadastro de produtos (US04) |
| `npm run test:e2e -- --browser chrome --tags "@SC87" --suite sc87-us06` | Três casos de associação de produto à família (US06) |
| `npm run test:e2e -- --browser chrome --tags "@US13 and not @wip"` | Os 13 casos da sequência sugerida |
| `npm run test:e2e -- --browser chrome --tags "@US14 and not @wip"` | Os seis casos de prazos e prioridades |
| `npm run test:e2e -- --browser chrome --tags "@US15" --suite us15` | Os cinco cenários de compatibilidade |
| `npm run test:e2e -- --browser chrome --tags "@US16" --suite us16` | Casos da comparação e regressão do catálogo |
| `npm run test:e2e -- --browser chrome --tags "@US17" --suite us17` | CT-123 a CT-125 da aprovação de planejamento |
| `npm run test:e2e -- --browser chrome --tags "@US18" --suite us18` | Sete casos da consulta paginada de sequências aprovadas |
| `npm run test:e2e -- --browser chrome --tags "@US13 or @US14 or @US15" --suite us15-integrada` | Regressão direcionada das três histórias de sequenciamento |
| `npm run test:e2e -- --browser chrome --tags "@CT110"` | Recuperação da sugestão e preservação do planejamento manual |
| `npm run test:e2e -- --browser chrome --tags "@CT39"` | Somente bloqueios por vínculos |
| `npm run test:e2e:open` | Interface interativa do Cypress |
| `npm run test:e2e:login -- --browser chrome` | Validação de login, sem preparação do banco E2E |

O runner passa as tags para `config.expose`, usado pelo preprocessor no Cypress 16.
Credenciais e URL do banco não são copiadas para `expose`.

## Evidências

Os comandos geram `frontend/artifacts/cypress/<navegador>/<smoke|regressao>/`:

- `run-summary.json`: data UTC, branch/commit, alterações locais, hash das fontes,
  ambiente, versões, duração e status de cada cenário.
- `cucumber-report.json` e `cucumber-report.html`: resultado Gherkin e anexos.
- `junit/results-*.xml`: resultado para ferramentas de CI.
- `screenshots/`: uma captura por cenário, capturas intermediárias relevantes e
  captura automática de falhas.
- `videos/`: gravação da spec executada, inclusive quando houver falha.

No GitHub Actions, a regressão BDD inclui a feature da US14 em Chrome
e Electron pela tag `@regressao`. Os jobs publicam os relatórios e capturas nos artefatos `acceptance-bdd-chrome` e `acceptance-bdd-electron`, inclusive em caso de falha. As capturas da US13 usam os IDs dos casos do plano. O CT-85 é verificado pela API e consta nos relatórios.

O runner retorna erro se o Cypress falhar, houver teste reprovado ou nenhum teste
for selecionado. Os relatórios locais não afirmam que houve execução remota do CI.
Os artefatos completos são ignorados pelo Git. Os relatórios e prints selecionados
desta entrega estão no [registro de evidências da US-32](../../docs/releases/release2/sprint2/evidencias/us32/README.md).

Os resultados locais da US14 e da regressão completa no Chrome estão
documentados no [relatório de testes da US14](../../docs/releases/release2/sprint3/relatorio-testes-us14.md),
com os relatórios JUnit, resumos de execução e capturas dos quatro cenários.

A regressão local integrada da US15 no Chrome registrou 23 cenários aprovados
(13 da US13, seis da US14 e quatro da US15). Os relatórios e as quatro capturas
selecionadas estão no [relatório de testes da US15](../../docs/releases/release2/sprint3/relatorio-testes-us15.md).
A execução não representa uma regressão completa de todas as features nem
uma execução do CI ou do Electron.

Se a preparação do banco exceder o tempo limite de `cy.task`, confira a execução
isolada do script de seed e os limites do Cypress e do processo Python iniciado
pelo Node. O limite do Cypress pode ser configurado localmente com
`$env:CYPRESS_taskTimeout = '150000'` no PowerShell. Isso não altera o limite
interno do processo Python. Use sempre o banco exclusivo de E2E.

## Autenticação e recuperação de sessão

Com o frontend disponível em `http://localhost:5173`, execute na pasta
`frontend` a suíte de login e Driver06. Ela simula as respostas da API para
verificar a interface.

```sh
npm run test:e2e:login -- --browser chrome
npm run test:e2e:login -- --browser chrome --tags '@BUG005'
```

A tag `@BUG005` cobre HTTP 503, falha de rede, nova tentativa com a API ainda
indisponível e recuperação após o login. O botão **Tentar novamente** repete
a consulta de identidade. HTTP 200 restaura a navegação com a sessão existente
e HTTP 401 exibe o formulário de login. Os cenários do Driver06 verificam
também a remoção da área autenticada quando uma operação protegida retorna 401.

## Histórico da Produção (SC-41-US24)

Com a API e o frontend em execução, configure `E2E_DATABASE_URL` para o mesmo
banco descartável da API, terminado em `_e2e_test`, e `E2E_PYTHON` para o Python
do ambiente do backend. Execute na pasta `frontend`:

```powershell
npm run test:e2e -- --tags '@US24' --suite us24
```

Os 12 cenários de `historico-producao.feature` cobrem a listagem de concluídas,
detalhes com interrupções e tempo real persistidos, busca e limpeza, ausência de
resultados, campos indisponíveis, histórico vazio, acesso do Operador, recuperação
de falhas na consulta e telas de 360, 768 e 1440 pixels. Os dados usam a fixture
`programacao`; o cenário de execução registra a interrupção, o tempo e a conclusão
pela API real. Apenas os cenários de erro simulam respostas HTTP 503.

## Referências de configuração

- [Preprocessor Cucumber — configuração oficial](https://github.com/badeball/cypress-cucumber-preprocessor/blob/master/docs/quick-start.md).
- [Cypress — execução em GitHub Actions](https://docs.cypress.io/app/continuous-integration/github-actions).
- [Plano de testes original](../../docs/qualidade/Plano-de-Teste-SetupFlow.docx).
