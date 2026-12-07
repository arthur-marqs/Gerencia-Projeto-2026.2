# US19 — Iniciar a execução de ordens de produção aprovadas

## Entrega

- **Branch:** `feature/US19-iniciar-ordem-producao`
- **Commit-base registrado pelo Cypress:** `c578d8b6c4718fe911ca87ee4a7996e782977bff`
- **Data dos testes:** 07/12/2026
- **Resultado local:** 11 testes aprovados, sem falhas.

A execução Cypress ocorreu com alterações locais ainda não commitadas (`dirty: true`). O commit informado identifica a base da branch, não todas as correções desta revisão. Os resultados são locais e não representam uma execução do CI.

## Critérios de aceite e cobertura

| Comportamento | Validação |
|---|---|
| Somente o Operador pode iniciar uma ordem | Pytest e cenário US19_03 |
| Iniciar ordem pendente vinculada a aprovação | Pytest e cenário US19_01 |
| Registrar horário e alterar status para `EM_EXECUCAO` | Pytest e cenário US19_01 |
| Bloquear ordem sem aprovação | Pytest |
| Impedir reinício de ordens em execução ou concluídas | Pytest e cenário US19_02 |
| Impedir duas inicializações simultâneas | Pytest: somente uma requisição tem sucesso e o horário original é preservado |
| Exibir mensagem quando a API rejeita o início | Cenários US19_04 e US19_05 |

## Testes de integração — Pytest

- **Banco:** `setupflow_test`, por meio de `TEST_DATABASE_URL`.
- **Ambiente:** Windows, Python 3.11.9 e pytest 8.4.2.
- **Resultado:** 6 aprovados, 0 falhas, em 21,51 segundos.

Os testes cobrem início por Operador, ausência de aprovação, bloqueio de reinício nos estados `EM_EXECUCAO` e `CONCLUIDA`, controle de perfil e duas requisições simultâneas para a mesma ordem.

O registro da execução está em [pytest-us19.txt](evidencias/us19/pytest-us19.txt).

## Testes de aceitação — Cypress

- **Navegador:** Chrome 158.0.8127.108.
- **Cypress:** 16.3.0.
- **Node.js:** v24.22.1.
- **Banco:** `setupflow_e2e_test`, por meio de `E2E_DATABASE_URL`.
- **Resultado:** 5 aprovados, 0 falhas, em aproximadamente 90 segundos.

| Cenário | Resultado |
|---|---|
| US19_01 — Iniciar ordem pendente da sequência aprovada | Aprovado |
| US19_02 — Impedir reinício de ordens iniciadas ou concluídas | Aprovado |
| US19_03 — Ocultar ação de início para o Planejador | Aprovado |
| US19_04 — Exibir erro para ordem indisponível | Aprovado |
| US19_05 — Exibir erro para ordem já iniciada | Aprovado |

Os cenários US19_04 e US19_05 interceptam respostas HTTP `409` para verificar a mensagem apresentada pela interface. As regras reais do endpoint são verificadas pelos testes de integração do backend.

As capturas e os relatórios brutos estão no [registro de evidências da US19](evidencias/us19/README.md).

## Como reproduzir

Na pasta `backend`, com `TEST_DATABASE_URL` apontando para um PostgreSQL de testes terminado em `_test`:

```powershell
.\.venv\Scripts\python.exe -m pytest .\testes\integration\test_us19_iniciar_ordem.py -v
```

Na pasta `frontend`, com backend, frontend e banco E2E disponíveis, e `E2E_DATABASE_URL` apontando para `setupflow_e2e_test`:

```powershell
npm run test:e2e -- --browser chrome --tags "@US19" --suite us19
```

## Evidências

- [Captura 01 — Início de ordem pendente](evidencias/us19/screenshots/01-iniciar-ordem-pendente.png)
- [Captura 02 — Bloqueio de reinício](evidencias/us19/screenshots/02-impedir-reinicio.png)
- [Captura 03 — Ação oculta para Planejador](evidencias/us19/screenshots/03-ocultar-acao-planejador.png)
- [Captura 04 — Erro de ordem indisponível](evidencias/us19/screenshots/04-erro-ordem-indisponivel.png)
- [Captura 05 — Erro de ordem já iniciada](evidencias/us19/screenshots/05-erro-ordem-ja-iniciada.png)
- `run-summary.json`, `cucumber-report.html` e `cucumber-report.json`.

O vídeo completo permanece nos artefatos locais ignorados pelo Git em `frontend/artifacts/cypress/chrome/us19/videos/`.

Nota sobre as capturas: os arquivos 04 e 05 possuem conte?do id?ntico. As mensagens distintas dos cen?rios US19_04 e US19_05 s?o verificadas pelas asser??es Cypress e pelos relat?rios Cucumber.

## Definition of Done

- [x] Testes locais de integração aprovados.
- [x] Cinco cenários Cypress aprovados no Chrome.
- [x] Relatório e evidências registrados na Sprint 4.
- [ ] CI remoto atualizado após o push das correções.
- [ ] Revisão e aprovação final do PR.
