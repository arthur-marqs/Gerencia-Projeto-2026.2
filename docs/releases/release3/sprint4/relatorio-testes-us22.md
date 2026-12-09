# US22 — Registrar tempo real de execução

## Dados da entrega

- **Issue:** SC-39 — Release 3, Sprint 4.
- **PR:** [#44](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/pull/44).
- **Branch:** `feature/SC-39-us22-tempo-real`.
- **Data das validações locais:** 09/12/2026.
- **Versão:** implementação no commit `801a51b`; retestes QA01 e QA02 sobre alterações locais posteriores ao commit `493148fd71f0956eede15b7f60d8ab4e6e5da34b`. O commit definitivo das correções ainda está pendente.

## Objetivo e implementação

Registrar os minutos efetivos de fabricação, sem incluir interrupções, para permitir o acompanhamento da execução de uma ordem. O operador pode registrar e editar o tempo real em ordens em execução ou concluídas que possuam início registrado. O planejador pode consultar o valor, mas não alterá-lo.

A rota `PATCH /api/ordens-producao/{id_ordem}/tempo-real` exige o perfil `OPERADOR` e recebe `tempo_real_execucao_minutos` e `versao_tempo_real`. A atualização condicional incrementa a versão e retorna HTTP 409 em caso de versão desatualizada, sem sobrescrever o registro mais recente. O registro não altera o status, os horários nem as interrupções. Valores inválidos retornam HTTP 422; ordens inexistentes retornam 404; operações sem autenticação ou permissão retornam 401 ou 403, respectivamente.

## Precisão do tempo real — decisão técnica proposta (QA03)

A coluna `tempo_real_execucao_minutos` utiliza `Numeric(14, 3)` no PostgreSQL. O schema aplica `max_digits=14`, `decimal_places=3` e valor maior que zero. O formulário aceita números positivos com vírgula ou ponto decimal, sem separador de milhares, e normaliza zeros redundantes antes do envio.

- Unidade: minuto efetivo de fabricação.
- Precisão: até 11 dígitos inteiros e 3 casas decimais significativas.
- Intervalo representável positivo: de `0,001` até `99999999999,999` minutos.
- Resolução: `0,001` minuto corresponde a `0,06` segundo (60 milissegundos).
- Antes da persistência, valores que excedam a precisão são rejeitados, sem arredondamento silencioso pelo fluxo de registro.

| Exemplo no formulário | Resultado esperado |
|---|---|
| `105`, `105,5`, `105.500` | Aceito |
| `0,001` | Aceito |
| `105,1234`, `0,0001` | Rejeitado por precisão |
| `0`, `-50`, vazio, `abc` | Rejeitado por validação |
| `100000000000` | Rejeitado por exceder 11 dígitos inteiros |

A escolha mantém a representação decimal consistente entre interface, API e banco, com resolução inferior a um segundo. Trata-se de uma restrição técnica da implementação, não de uma regra originalmente expressa no critério de aceite. A manutenção deste limite é proposta para aceite do PO e revisão do QA. Não houve mudança de precisão nem nova migration para este apontamento.

## Ajustes após revisão QA

### QA01 — Estado legado

A migration `34f8a2c6e901` normaliza `EM_PRODUCAO` para `EM_EXECUCAO` e adiciona uma restrição que impede novas gravações da nomenclatura legada. Não altera os horários, o tempo real ou as interrupções. A normalização não cria horários ausentes; a US22 continua exigindo início registrado. O downgrade remove a restrição, mas não restaura os rótulos antigos, pois não é possível distinguir com segurança os registros convertidos dos originalmente canônicos.

A consulta ao banco de desenvolvimento anterior à migration identificou 5 ordens pendentes, 1 em execução e 4 concluídas, sem registros `EM_PRODUCAO`. O teste de integração exercita a migration real em banco isolado, verifica a rejeição de nova gravação legada e confirma o registro do tempo após normalização, com histórico preservado.

### QA02 — Ordem pendente

O botão de registro permanece indisponível e a interface informa: “A ordem ainda não foi iniciada. Inicie a execução para registrar o tempo real.” A API retorna HTTP 409 com a mesma orientação. Os testes verificam a mensagem e a ausência de gravação.

## Rastreabilidade dos testes

Os identificadores abaixo são as tags dos cenários Cypress existentes, não novos identificadores oficiais de critérios de aceite.

| Cenário | Comportamento coberto |
|---|---|
| `US22_01` | Registrar, editar e consultar após recarregar |
| `US22_02` | Registrar em ordem concluída |
| `US22_03` | Bloquear ordem pendente e informar o motivo na tela e API |
| `US22_04` | Rejeitar campo vazio |
| `US22_05` | Rejeitar zero |
| `US22_06` | Rejeitar valor negativo |
| `US22_07` | Rejeitar texto não numérico |
| `US22_08` | Rejeitar precisão superior à permitida |
| `US22_09` | Preservar tempo e interrupções após finalização |
| `US22_10` | Permitir consulta e impedir alteração pelo planejador |
| `US22_11` | Informar conflito de versão e preservar o valor mais recente |

Os testes unitários cobrem os limites numéricos, o preenchimento e a versão. Os testes de integração cobrem persistência, estados, permissões, interrupções, conflitos, mensagem de ordem pendente e normalização legada. A verificação de versão desatualizada não substitui os testes de concorrência simultânea previstos no Driver03.

## Resultados registrados

Ambiente local: Windows 10, Python 3.12.10, pytest 8.4.2, Node 24.11.1, Cypress 16.3.0 e Chrome 158. Bancos isolados: `setupflow_test` (pytest) e `setupflow_e2e_test` (Cypress).

| Execução | Resultado | Observação |
|---|---|---|
| Testes manuais iniciais | 15/15 | Resultado informado pelo executor; capturas ainda não consolidadas |
| Unitários iniciais US22 | 25/25 | Antes dos ajustes QA |
| Integração inicial US22 | 13/13 | Antes dos ajustes QA |
| Regressão backend | 467/467 | Após correção da duplicidade de nomes de módulos de teste; antes dos ajustes QA |
| Cypress US22 inicial | 11/11 | Após correção da preparação assíncrona dos cenários |
| Regressão Chrome inicial | 118/132 | 14 falhas; retestes direcionados 18/19 e 1/1 |
| Regressão Chrome posterior local | Falha intermitente observada | Resultado integral não consolidado |
| CI da PR #44 antes dos ajustes QA | Aprovado conforme revisão QA | Nova execução necessária após o push das correções |
| Integração QA01 | 14/14 — 14,81 s | Normalização legada |
| Integração QA02 | 14/14 — 14,58 s | Normalização e mensagem de ordem pendente |
| Lint e build QA02 | Aprovados | Build em 6,94 s |
| Cypress QA02 | 1/1 — 39 s | `US22_03`, sem falhas ou cenários ignorados |

## Reprodução e evidências

Com o ambiente de testes isolado configurado e migrations aplicadas:

```bash
# backend
python -m pytest -v testes/unit/test_us22_tempo_real_unit.py testes/integration/test_us22_tempo_real.py
# frontend (servidores E2E ativos)
npm run test:e2e -- --browser chrome --tags "@US22" --suite us22-validacao
npm run lint
npm run build
```

Relatórios locais gerados na pasta `evidencias/us22/`:

- `pytest-integracao-us22.xml`
- `pytest-regressao-backend.xml` (primeira tentativa, erro de coleta)
- `pytest-regressao-backend-v2.xml`
- `pytest-integracao-qa01.xml`
- `pytest-integracao-qa02.xml`

O cenário QA02 gerou uma captura `US22_03.png`, vídeo `tempo-real.feature.mp4` e relatórios Cypress na suíte `frontend/artifacts/cypress/chrome/us22-qa02-feedback/`. Os relatórios JSON, JUnit e a captura de tela foram consolidados em evidencias/us22/cypress-qa02/. Os XMLs foram conferidos e os resultados confirmados. O vídeo permanece nos artefatos locais. Preservar as execuções anteriores, inclusive falhas, sem substituir relatórios por resultados de versões diferentes.

## Pendências de conclusão

- Aceite da precisão numérica pelo PO/QA.
- [x] Migration aplicada nos bancos de desenvolvimento, integração e E2E.
- Revisar o diff, registrar commit das correções e enviar à PR #44.
- [x] Documentação e evidências locais consolidadas.
- Validar novamente o CI (pytest, lint, build, Chrome e Electron) após as correções.
- Obter aprovação independente e realizar o merge conforme as regras do repositório.
