# Relatório de testes — US03: Gerenciamento de máquinas

| Informação | Detalhe |
|---|---|
| Projeto | SetupFlow |
| Release / Sprint | Release 3 / Sprint 4 |
| Data da revisão | 07/12/2026 |
| História | US03 — Gerenciamento de máquinas |
| Critério relacionado | SC-20 |
| Branch | `feature/us03-cypress` |
| Commit base | `5c1beec` |
| Situação | Ajustes implementados e regressão local aprovada em dois navegadores; CI das alterações pendente |

## 1. Objetivo e escopo

Complementar os testes ponta a ponta da US03, incluindo os cancelamentos de
exclusão, ativação e inativação previstos nos critérios de aceite, a preservação
de planejamentos existentes após inativação e a disponibilidade para novas
sugestões após reativação.

## 2. Cobertura adicionada

| Critério | Cenário | Verificação |
|---|---|---|
| SC-20, cenário 7 | Cancelar exclusão, inativação e ativação | Nenhuma chamada DELETE/PATCH é enviada após cancelar; código, nome, descrição e status anteriores continuam na listagem. A máquina é inativada entre os casos de cancelamento da inativação e da ativação. |
| Planejamentos vinculados | Inativar máquina associada a planejamento e sugestão existentes | A máquina fica inativa, enquanto os registros consultados do planejamento manual e da sugestão permanecem iguais aos valores anteriores. |
| Disponibilidade | Reativar máquina pela interface e gerar sugestão | A geração real da sugestão retorna sucesso e atribui a ordem à máquina reativada. |

O caso existente da US15 que rejeita uma nova sugestão quando a única máquina
compatível está inativa foi mantido. A preparação continua usando o seed E2E
existente e seu banco isolado.

## 3. Validação local

Validação E2E executada em contêiner Linux com Node.js 22.23.5, Cypress 16.3.0,
PostgreSQL 18 isolado e o banco `setupflow_e2e_test`. A API e o frontend foram
iniciados dentro do contêiner; o banco foi reinicializado antes de cada cenário.

| Verificação | Resultado |
|---|---|
| `npm run lint` | Aprovado |
| `npm run build` | Aprovado |
| Parser `@cucumber/gherkin` nos arquivos `maquinas.feature` e `compatibilidade.feature` | Aprovado |
| Cypress — Electron 150 headless | 14/14 aprovados; 0 falhas, pendentes ou ignorados; 1min22s |
| Cypress — Chromium 156 headless | 14/14 aprovados; 0 falhas, pendentes ou ignorados; 1min55s |

Cada navegador executou os 10 casos da feature de máquinas e os quatro casos
compatíveis com a US03 na feature de compatibilidade. Os comandos Cypress
executados, com `E2E_TAGS="@US03 and not @wip"` e o banco isolado, foram:

```sh
npx cypress run --browser electron --config-file cypress.config.cjs
npx cypress run --browser /usr/bin/chromium --config-file cypress.config.cjs
```

| Navegador | Cucumber | JUnit — compatibilidade | JUnit — máquinas |
|---|---|---|---|
| Electron | [JSON](evidencias/us03/regressao-electron/cucumber-report.json) | [XML](evidencias/us03/regressao-electron/compatibilidade.xml) | [XML](evidencias/us03/regressao-electron/maquinas.xml) |
| Chromium | [JSON](evidencias/us03/regressao-chromium/cucumber-report.json) | [XML](evidencias/us03/regressao-chromium/compatibilidade.xml) | [XML](evidencias/us03/regressao-chromium/maquinas.xml) |

## 4. CI e situação da revisão

A execução do CI informada para a implementação anterior foi aprovada com
108 testes em cada navegador: [Actions](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/47949000287).
Ela antecede os ajustes desta revisão e não valida os cenários adicionados
neste relatório. É necessário executar novamente a regressão Chrome/Electron
no CI após publicar as alterações.

- [x] Cenários Gherkin e steps Cypress adicionados.
- [x] README Cypress atualizado.
- [x] ESLint e build de produção aprovados localmente.
- [x] Regressão Cypress da US03 aprovada em Electron e Chromium.
- [x] Evidências JUnit e Cucumber atualizadas.
- [ ] Revisão independente e aprovação da PR.
