# Relatório de testes automatizados — US05

## 1. Identificação

- **História de usuário:** US05 — Cadastro de famílias de produtos.
- **Branch:** `feature/US05-cypress-e2e`
- **Commit-base registrado:** `01ebb367a4261fbae004e4266529f70b327a0596`
- **Data das execuções:** 03/12/2026.
- **Ferramenta:** Cypress 16.3.0 com Cucumber/Gherkin.
- **Ambiente:** Windows 10 (build 26300), Node.js v24.22.1.
- **Backend:** API FastAPI real e PostgreSQL de testes.

## 2. Objetivo

Validar o cadastro de famílias de produtos, verificando o comportamento da aplicação diante de dados válidos e o bloqueio de cadastros que não atendam aos campos obrigatórios.

## 3. Cenários cobertos

| Tag | Cenário | Resultado esperado |
| --- | --- | --- |
| `@US05-01` | Cadastro de família com dados válidos | Cadastro realizado, mensagem de sucesso, exibição na listagem e disponibilidade no seletor de famílias dos produtos |
| `@US05-02` | Cadastro sem campos obrigatórios | Validação dos campos código e nome, impedindo o envio do cadastro inválido |

O cenário `@US05-02` utiliza dois exemplos de execução, um para cada campo obrigatório ausente.

## 4. Ambiente e execução

Foram realizadas execuções independentes nos navegadores Chrome e Electron, utilizando a configuração `cypress.config.cjs` e o filtro `@US05 and not @wip`.

### Chrome

- **Versão:** 158.0.8127.108
- **Início:** 03/12/2026 às 23:07:23 (UTC−3).
- **Término:** 03/12/2026 às 23:10:44 (UTC−3).
- **Total de testes:** 3.
- **Aprovados:** 3.
- **Falhados:** 0.
- **Pendentes:** 0.
- **Ignorados:** 0.

### Electron

- **Versão:** 150.0.7871.250
- **Início:** 03/12/2026 às 22:54:06 (UTC−3).
- **Término:** 03/12/2026 às 22:57:06 (UTC−3).
- **Total de testes:** 3.
- **Aprovados:** 3.
- **Falhados:** 0.
- **Pendentes:** 0.
- **Ignorados:** 0.

## 5. Resultado consolidado

| Indicador | Chrome | Electron | Total |
| --- | ---: | ---: | ---: |
| Testes executados | 3 | 3 | 6 |
| Aprovados | 3 | 3 | 6 |
| Falhados | 0 | 0 | 0 |
| Pendentes | 0 | 0 | 0 |
| Ignorados | 0 | 0 | 0 |

As duas execuções foram concluídas sem falhas. Os resultados dos arquivos `run-summary.json` são consistentes com os respectivos relatórios JUnit.

## 6. Evidências

As evidências foram organizadas por navegador em `evidencias/us05/`.

Cada diretório contém:

- `run-summary.json`: resumo da execução, ambiente, versões e resultados.
- `cucumber-report.json`: relatório detalhado dos cenários BDD.
- `junit/`: resultado da execução no formato JUnit.
- `screenshots/`: capturas de tela dos cenários.

Capturas de tela disponíveis em ambos os navegadores:

- `cadastro-valido.png`
- `codigo-obrigatorio.png`
- `nome-obrigatorio.png`

## 7. Observações de rastreabilidade

Os dois resumos registram o mesmo commit-base e o mesmo valor de `sourceSha256`:

`3f52aaf644d1bf293384ea6028a982acb32579148e7491be58de783181766c62`

Ambos também registram `dirty: true`, indicando que havia alterações locais não commitadas no momento da execução. Portanto, o commit informado identifica a referência HEAD, não necessariamente todo o conteúdo exato do ambiente testado.

## 8. Conclusão

A cobertura automatizada da US05 apresentou resultado satisfatório nos dois navegadores utilizados. Os seis casos executados foram aprovados, contemplando o cadastro válido de famílias de produtos e a validação dos campos obrigatórios.

As evidências JSON, JUnit e capturas de tela foram preservadas para consulta e rastreabilidade das execuções.
