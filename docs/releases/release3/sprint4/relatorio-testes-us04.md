# Relatório de testes — US04: Cadastro de produtos

| Informação | Detalhe |
|---|---|
| Projeto | SetupFlow |
| Release / Sprint | Release 3 / Sprint 4 |
| Responsável | Luiz Inácio Moura da Costa |
| Data | 03/12/2026 |
| História de usuário | US04 (SC-21) |
| Task | SC-93 |
| Branch | `feature/SC-93-us04-cypress-cadastro-produtos` |
| Commit base | `a43f9f4` |
| Situação | Validação local aprovada; PR, CI e revisão pendentes |

## 1. Objetivo e escopo

Complementar a cobertura ponta a ponta do cadastro de produtos, verificando o cadastro válido, a disponibilidade do produto nas ordens de produção e a rejeição de cadastros sem campos obrigatórios. Também foi incluída a rejeição de código duplicado, com preservação do registro original.

## 2. Implementação

- `frontend/cypress/e2e/produtos.feature`: quatro cenários Gherkin, incluindo um esquema com três exemplos, totalizando seis casos.
- `frontend/cypress/support/step_definitions/produtos.js`: steps de autenticação, preenchimento, validação da interface, consulta à API e captura de evidências.
- Reutilização do seed `normal`, com preparação do banco antes de cada cenário e autenticação real como Planejador. A URL da API é obtida por `Cypress.expose('apiBaseUrl')`.
- Inclusão na regressão existente pela tag `@regressao`. As tags `@US04` e `@SC93` permitem execução direcionada.

Não foram necessárias alterações no código funcional, nas migrations ou na infraestrutura compartilhada de testes. A disponibilidade em ordens foi verificada pela seleção do produto no formulário, sem efetuar o cadastro de uma nova ordem.

## 3. Critérios de aceite e cobertura

| Caso | Cenário | Validação | Resultado local |
|---|---|---|---|
| SC93-01 | Cadastro válido | HTTP 201, mensagem de sucesso, dados na tabela e persistência após recarga e consulta à API | Aprovado |
| SC93-02 | Disponibilidade em ordens | Produto ativo disponível e selecionável pelo identificador no formulário de ordens | Aprovado |
| SC93-03.1 | Ausência de código | Mensagem de validação; ausência de POST e preservação da lista de produtos | Aprovado |
| SC93-03.2 | Ausência de nome | Mensagem de validação; ausência de POST e preservação da lista de produtos | Aprovado |
| SC93-03.3 | Ausência de unidade | Mensagem de validação; ausência de POST e preservação da lista de produtos | Aprovado |
| SC93-04 | Código duplicado | HTTP 409, mensagem de erro e preservação do produto original | Aprovado |

Os identificadores são referências locais da SC-93; os sufixos representam os exemplos parametrizados. Os três casos de campos obrigatórios verificam o bloqueio na interface, não uma requisição inválida enviada diretamente à API.

## 4. Ambiente de validação

- Windows 10; Python 3.12.10; Node.js 24.11.1; npm 11.6.2; Cypress 16.3.0.
- Chrome 158 e Electron 150, ambos em modo headless (identificação apresentada pelo runner).
- PostgreSQL local, banco exclusivo `setupflow_e2e_test`, com migration `18c2a70e6f94` aplicada.
- API FastAPI na porta 8000 e frontend Vite Preview na porta 5173. Build de produção aprovado.
- Ambiente virtual do backend ativo no terminal do runner; `E2E_DATABASE_URL` configurada para o banco E2E, sem registro de credenciais neste relatório.

A base Git utilizada foi `a43f9f4`, com os dois arquivos de teste ainda não rastreados durante a validação. Os hashes de conteúdo conferidos antes das regressões foram:

| Arquivo | Git blob hash |
|---|---|
| `produtos.feature` | `8468603db34ae6abf1a230ab62fc1827dfaa1879` |
| `produtos.js` | `112a9d39e2ff9c4bb023838dd52f99d447c291f6` |

## 5. Execuções locais

Com os servidores ativos, banco isolado configurado e ambiente virtual ativado, os comandos executados na pasta `frontend` foram:

```cmd
npm run test:e2e -- --browser chrome --tags "@SC93" --suite sc93-us04
npm run test:e2e -- --browser chrome --tags "@SC93" --suite sc93-us04-reteste
npm run test:e2e:regressao -- --browser chrome --suite sc93-regressao
npm run test:e2e:regressao -- --browser electron --suite sc93-regressao
```

| Execução | Testes | Aprovados | Falhas | Duração |
|---|---:|---:|---:|---:|
| Primeira tentativa — Chrome | 6 | 0 | 6 | 00:47 |
| Reteste específico — Chrome | 6 | 6 | 0 | 02:05 |
| Regressão — Chrome | 90 | 90 | 0 | 29:37 |
| Regressão — Electron | 90 | 90 | 0 | 38:16 |

Nenhum teste ficou pendente ou foi ignorado nessas execuções. Na primeira tentativa, todos os cenários falharam na preparação da massa, pois o interpretador Python utilizado pelo runner não encontrava `pwdlib`. A ativação da `.venv` e a confirmação da importação corrigiram o ambiente, sem alteração nos testes. O reteste foi executado com outro identificador de suíte para preservar os resultados iniciais.

### Regressão por funcionalidade

| Feature | Chrome | Electron |
|---|---:|---:|
| aprovacao | 3/3 | 3/3 |
| comparacao | 4/4 | 4/4 |
| compatibilidade | 5/5 | 5/5 |
| controle-acesso | 10/10 | 10/10 |
| matriz-setup | 4/4 | 4/4 |
| prazos-prioridades | 6/6 | 6/6 |
| produtos | 6/6 | 6/6 |
| sequencia-aprovada | 7/7 | 7/7 |
| sugestao | 13/13 | 13/13 |
| usuarios | 32/32 | 32/32 |
| **Total** | **90/90** | **90/90** |

São 90 casos únicos na regressão, incluindo seis novos casos da US04, e 180 execuções aprovadas nos dois navegadores. O reteste específico repete seis desses casos. Não foram executadas novas suítes Pytest nesta task; a mudança é restrita à cobertura E2E.

## 6. Evidências

| Execução | Resumo | JUnit | Screenshots selecionados |
|---|---|---|---|
| Primeira tentativa | [JSON](evidencias/us04/primeira-tentativa/run-summary.json) | [XML](evidencias/us04/primeira-tentativa/junit/results-c4caaea48bb44c1f4f979215ae6e5c77.xml) | — |
| Reteste específico | [JSON](evidencias/us04/testes-especificos/run-summary.json) | [XML](evidencias/us04/testes-especificos/junit/results-195abd8af54d0a8e044523a9d728481e.xml) | [6 imagens](evidencias/us04/testes-especificos/screenshots/) |
| Regressão Chrome | [JSON](evidencias/us04/regressao-chrome/run-summary.json) | [10 XML](evidencias/us04/regressao-chrome/junit/) | — |
| Regressão Electron | [JSON](evidencias/us04/regressao-electron/run-summary.json) | [10 XML](evidencias/us04/regressao-electron/junit/) | — |

Os relatórios Cucumber HTML/JSON, vídeos e demais screenshots permanecem nos diretórios locais `frontend/artifacts/cypress/`. A seleção para o repositório contém 22 XML, quatro resumos JSON e seis screenshots. A revisão do conteúdo das evidências antes do commit permanece necessária.

## 7. Situação da entrega

- [x] Cenários Gherkin e steps Cypress implementados.
- [x] Cadastro válido, disponibilidade em ordens e campos obrigatórios validados localmente.
- [x] Banco E2E isolado configurado e utilizado na preparação dos cenários.
- [x] Regressão local aprovada em Chrome e Electron.
- [x] Evidências locais geradas e copiadas para a estrutura de documentação.
- [ ] Revisão das evidências e atualização do README Cypress.
- [ ] Commit, push e abertura da PR vinculada à SC-93.
- [ ] Execução e aprovação no CI.
- [ ] Revisão independente e integração conforme o fluxo da equipe.

O aviso de descontinuação futura do Electron não impediu a execução. Uma eventual mudança de navegador no CI deve ser avaliada separadamente. As validações locais não substituem o CI nem a revisão de outro integrante.
