# US20 — Finalizar ordens de produção

## Dados da entrega

- **Branch:** `feature/US20-finalizar-ordem-producao`
- **Commit:** `0749843` — feat(us20): finalizar ordem de produção
- **Data dos testes:** 07/12/2026
- **Pytest:** 6 aprovados, 0 falhas.
- **Cypress US20:** 5 aprovados, 0 falhas.
- **Regressão US19:** 5 aprovados, 0 falhas.

A branch foi enviada para `origin/feature/US20-finalizar-ordem-producao`. Os testes Cypress foram executados localmente antes do commit final e registraram o commit-base `5e08d03a8c54dac5d1af5f515f4fc7b72c0b3bc8`, com alterações locais presentes (`dirty: true`). Os resultados não representam uma execução do CI remoto.

## Critérios de aceite e cobertura

| Critério | Cobertura |
|---|---|
| Somente Operador pode finalizar ordens | Pytest e cenário US20_04 |
| Finalizar apenas ordens em execução | Pytest e cenário US20_01 |
| Registrar status `CONCLUIDA` e horário de conclusão | Pytest e cenário US20_01 |
| Preservar o horário de início | Pytest |
| Impedir finalização de ordens pendentes ou já concluídas | Pytest, cenários US20_02 e US20_03 |
| Retornar 404 para ordem inexistente | Pytest |
| Retornar 409 para estado inválido | Pytest e cenário US20_05 |
| Impedir duas finalizações simultâneas | Pytest: uma requisição retorna 200 e a outra 409 |

## Implementação

A migração `d4fcb6d1953b` adiciona a coluna nullable `concluido_em` à tabela `ordens_producao`.

O endpoint `POST /api/ordens-producao/{id_ordem}/finalizar` exige o perfil `OPERADOR`. A atualização é condicional e atômica: a ordem precisa estar em execução, possuir horário de início e ainda não possuir horário de conclusão.

Quando a operação é válida, o sistema altera o status para `CONCLUIDA` e registra `concluido_em` usando o horário do banco de dados.

No frontend, a ação de finalizar aparece somente para o Operador e para ordens em execução. Após a operação, a interface atualiza os dados e exibe o horário de conclusão.

O seed E2E `programacao` também foi atualizado para preencher os horários de início e conclusão das ordens utilizadas nos cenários automatizados.

## Testes de integração — Pytest

- **Banco utilizado:** `setupflow_test`.
- **Resultado:** 6 aprovados, 0 falhas.
- **Tempo registrado:** 16,65 segundos.

Os testes verificam finalização bem-sucedida, persistência dos horários, estados inválidos, ordem inexistente, permissões e concorrência.

Resultado registrado em `evidencias/us20/pytest-us20.txt`.

## Testes de aceitação — Cypress

- **Navegador:** Electron 150.0.7871.250.
- **Cypress:** 16.3.0.
- **Node.js:** v24.22.1.
- **US20:** 5 aprovados, 0 falhas.
- **Regressão US19:** 5 aprovados, 0 falhas.

| Cenário | Resultado |
|---|---|
| US20_01 — Finalizar ordem em execução | Aprovado |
| US20_02 — Impedir nova finalização | Aprovado |
| US20_03 — Ocultar ação para ordem pendente | Aprovado |
| US20_04 — Ocultar ação para Planejador | Aprovado |
| US20_05 — Exibir erro quando a API rejeita a finalização | Aprovado |

O cenário US20_05 utiliza uma resposta HTTP 409 interceptada para validar a mensagem apresentada pela interface. As regras reais de estado, persistência, permissões e concorrência são verificadas pelos testes de integração do backend.

A regressão da US19 foi executada para verificar se a atualização do seed compartilhado preservou os cenários de início de ordem.

Uma execução intermediária apresentou timeout no hook de captura `cy.screenshot()`. A execução posterior foi concluída com os cinco cenários aprovados e JUnit sem falhas. Os dois registros foram preservados nas evidências.

## Build e lint

- `npm run build`: aprovado.
- `npm run lint`: aprovado.

## Comandos para reprodução

Na pasta `backend`, com `TEST_DATABASE_URL` apontando para um banco de testes:

- `.\.venv\Scripts\python.exe -m pytest .\testes\integration\test_us20_finalizar_ordem.py -v`

Na pasta `frontend`, com o ambiente E2E configurado:

- `npm run test:e2e -- --browser electron --tags "@US20" --suite us20`
- `npm run test:e2e -- --browser electron --tags "@US19" --suite us19`

Esses comandos são instruções de reprodução para quem consultar esta documentação. Não fazem parte da execução dos testes realizada durante a criação deste relatório.

## Evidências

As capturas de tela estão na pasta `evidencias/us20/screenshots/`.

Os arquivos de resumo, relatórios Cucumber, JUnit e o resultado do Pytest estão na pasta `evidencias/us20/`.

Consulte o [README das evidências](evidencias/us20/README.md) para localizar os registros.

O vídeo completo da execução permanece nos artefatos locais ignorados pelo Git, em `frontend/artifacts/cypress/electron/us20/videos/`.

## Definition of Done

- [x] Migração implementada e aplicada no banco de testes.
- [x] Seis testes de integração aprovados.
- [x] Cinco cenários Cypress da US20 aprovados.
- [x] Cinco cenários de regressão da US19 aprovados.
- [x] Build e lint do frontend aprovados.
- [x] Relatório e evidências locais registrados.
- [ ] CI remoto aprovado após abertura do PR.
- [ ] Revisão e aprovação final do PR.
- [ ] Integração à `main` e atualização do status geral do projeto.
