# US18 — Visualizar sequência de produção aprovada

| Informação | Detalhe |
| --- | --- |
| Data da validação local | 02/12/2026 |
| Release / Sprint | Release 3 / Sprint 4 |
| História | US18 — Visualizar sequência de produção aprovada |
| Dependências | US02 — perfis; US17 — publicação de aprovações |
| Branch | `feature/US18---Visualizar-sequência-de-produção-aprovada` |
| Commit base | `36c56592fef221e693d45852226cf827d7e81aa0` |
| Estado | [PR #36 aberto](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/pull/36); CI #220 aprovado em `99742ba`; revisão humana, integração e aceite do PO pendentes |

## Entrega

Na tela **Execução da produção**, o Operador consulta a sequência
publicada pelo Planejador, com posição de execução, código da ordem, máquina
quando atribuída e status atual. A consulta começa pela aprovação mais recente,
permite selecionar outras aprovações e navegar em páginas de até 50 ordens.
O botão **Atualizar sequência** refaz as consultas e retorna à primeira página
da aprovação mais recente. Não há atualização automática em tempo real.

A interface usa `GET /api/planejamentos/aprovacoes/resumos` para escolher a
publicação sem carregar suas ordens. Os itens são consultados em
`GET /api/planejamentos/aprovacoes/{id_aprovacao}/itens`, com `LIMIT`/`OFFSET`
no banco e ordenação por `posicao`. Ambas as rotas aceitam `pagina` (a partir
de 1) e `tamanho_pagina` (entre 1 e 50). A resposta
inclui totais e número de páginas. Página além do total retorna lista vazia.

O status é lido da ordem de produção a cada consulta, enquanto as posições e
máquinas vêm da aprovação registrada. A implementação reutiliza as tabelas da
US17 e mantém o contrato da consulta legada de aprovações. A aprovação continua
exclusiva do Planejador, que também pode consultar a programação.

As funções de operador/supervisor pertencem ao mesmo perfil **OPERADOR**,
conforme esclarecimento do produto. Existem somente **ADMINISTRADOR**,
**PLANEJADOR** e **OPERADOR**. Supervisor foi retirado do cadastro, navegação,
permissões e fixtures. A API rejeita esse código no cadastro de usuários.
A migration corretiva `18c2a70e6f94` converte eventuais vínculos legados para
Operador, evita duplicidades e preserva os demais perfis, usuários e sessões.
A revisão anterior permanece no histórico por já ter sido publicada e
executada no CI; instalações novas também terminam com os três perfis oficiais.
O downgrade corretivo preserva a consolidação e não recria o perfil removido.
Administrador sem perfil de produção recebe HTTP 403;
ausência de sessão válida recebe HTTP 401. Nenhuma operação de início,
conclusão ou alteração de status das ordens foi adicionada à interface da US18.

## Critérios de aceite e cobertura

| Critério | Validação |
| --- | --- |
| 1 — sequência, posições e status atuais | API com Operador e Planejador; origens manual e sugerida; alteração do status após a aprovação sem alterar a publicação. Cypress `@US18_01` com Operador. |
| 2 — ausência de sequência aprovada | API vazia e tentativa de consultar planejamento não aprovado; mensagem específica na interface em `@US18_02`. |
| 3 — até 50 ordens e ordem preservada | API com 49, 50, 51 e 101 ordens; consulta de tamanho menor; página além do total. Cypress `@US18_03` percorre 50/50/1, volta à página anterior e troca de publicação. |
| US02 — controle de acesso | 401 sem sessão, 403 para administrador exclusivo, Operador consulta sem aprovar ou acessar candidatos. Recusa de perfil inexistente e consolidação dos vínculos legados. Regressão dos dez casos `@SC85`. |
| US17 — integração | Aprovação real de manual e sugestão nos testes da API; CT-123, CT-124 e CT-125 preservados na regressão Cypress. |
| Falhas de consulta | `@US18_04`: erro 503 e recuperação; `@US18_05`: 401 tratado pela aplicação e retorno ao login; `@US18_06`: menu e API bloqueados ao administrador exclusivo. |
| Base configurável | `@US18_API_CONFIG`: URLs reais de login, identidade, resumos e itens usando `VITE_API_URL`. |

Os códigos das fixtures são decrescentes para detectar uma ordenação alfabética
indevida. Os status das duas primeiras ordens são alterados após a publicação.
Os testes da API também verificam o status atualizado numa segunda consulta.

## Execução local inicial (antes da revisão)

Windows, Python 3.11.9, Node.js 26.13.0 e Cypress 16.3.0. Instância PostgreSQL
descartável no loopback, separada dos bancos de desenvolvimento: banco Pytest
`us18_backend_test`, banco Cypress `us18_e2e_test` e banco de migração
`us18_migration_test`. Chrome e Electron executados sequencialmente no banco E2E.
Os cenários utilizam autenticação, API e banco reais; somente as falhas 503/401
dos testes de interface são injetadas por interceptação.

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| Regressão completa de backend | 350/350 aprovados | [JUnit](evidencias/us18/backend/regressao.xml) |
| Aceite da API US18 | 19/19 aprovados | [JUnit](evidencias/us18/backend/us18.xml) |
| Regressão Cypress — Chrome | 84/84 aprovados | [Resumo](evidencias/us18/chrome/run-summary.json), [JUnit](evidencias/us18/chrome/junit/) |
| Regressão Cypress — Electron | 84/84 aprovados | [Resumo](evidencias/us18/electron/run-summary.json), [JUnit](evidencias/us18/electron/junit/) |
| ESLint | Aprovado | `npm run lint` |
| TypeScript e build de produção | Aprovados | `npm run build` |
| Migration | Upgrade, downgrade com usuário vinculado e novo upgrade aprovados | Banco exclusivo; os três perfis anteriores foram preservados |

Os 19 casos da API já integram os 350 testes de backend; os sete casos da US18
já integram os 84 testes Cypress por navegador. Não devem ser somados novamente.
O cenário preexistente `@US16_Catalogo` passou nas duas regressões; essa aprovação
não comprova correção da ocorrência intermitente relatada anteriormente na US02.

As capturas iniciais da US18 estão em [screenshots](evidencias/us18/screenshots/).
Esses resultados e capturas, incluindo o perfil retirado, são registros
históricos. A matriz e os testes vigentes seguem a correção de produto abaixo.
Os artefatos completos, incluindo vídeos e relatórios Cucumber, ficam localmente
em `frontend/artifacts/cypress/<navegador>/us18-regressao/` e são ignorados pelo Git.
Os resumos versionados identificam a base, a árvore com alterações locais e o
SHA-256 das fontes executadas; não representam execução de um commit publicado.
Os hashes dos resumos diferem porque o runner também inclui o README do Cypress,
atualizado entre as execuções. O código da aplicação e dos testes não foi
alterado entre as duas rodadas.
O Chrome 158 concluiu a regressão em aproximadamente 3 minutos e o Electron 150
em aproximadamente 2 minutos e 57 segundos. Não houve falhas ou casos ignorados.

## Revisão de Arthur — configuração, permissões e CI

Todas as telas usam `frontend/src/lib/apiConfig.ts`, com `VITE_API_URL`
incluindo o prefixo `/api`. Login, identidade, logout, cadastros, aprovação e
consulta usam a mesma base. O padrão local é `http://localhost:8000/api`;
barras finais são removidas. Para homologação com proxy na mesma origem,
definir `VITE_API_URL=/api` antes de `npm run build` e encaminhar `/api` ao
backend. Também é aceita URL HTTPS absoluta. Com origens diferentes, CORS e
cookies devem permitir a topologia. Alterar a variável exige novo build.
Há um exemplo público em `frontend/.env.example`.

O cenário `@US18_API_CONFIG` passou com build usando
`VITE_API_URL=http://127.0.0.1:8000/api///`, API real e frontend em
`http://127.0.0.1:5173`, verificando as URLs de autenticação e programação.

### Matriz de permissões vigente

| Ação | ADMINISTRADOR exclusivo | PLANEJADOR | OPERADOR |
| --- | --- | --- | --- |
| Consultar programação aprovada | Não | Sim | Sim |
| Consultar candidatos e aprovar | Não | Sim | Não |
| Gerenciar usuários | Sim | Não | Não |

Múltiplos perfis acumulam suas permissões. Supervisão é função do Operador.

### CI remoto confirmado

O [CI #220](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/actions/runs/46932766079)
foi concluído com sucesso em 02/12/2026, por evento `push`, no commit
`99742ba0729cd578ae92883de8b910f54fe9efbd`. Foram conferidos os cinco jobs e os
logs de backend, Chrome e Electron.

| Job | Resultado |
| --- | --- |
| Backend pytest | 350/350 aprovados |
| Frontend lint and build | Aprovado |
| Frontend Cypress BDD | Aprovado |
| Acceptance BDD — Chrome | 84/84 aprovados |
| Acceptance BDD — Electron | 84/84 aprovados |

Os artefatos `backend-junit-report`, `acceptance-bdd-chrome` e
`acceptance-bdd-electron` foram publicados. Esse CI valida o commit informado,
anterior às correções da revisão, e não alterações ainda não publicadas.

### Validação local das correções

| Verificação | Resultado |
| --- | --- |
| Regressão completa de backend | 351/351 aprovados |
| Aceite da API US18 e consolidação dos perfis | 20/20 aprovados, incluídos no backend |
| URL alternativa para autenticação e programação | 1/1 aprovado |
| Regressão Cypress — Chrome | 84/84 aprovados |
| Regressão Cypress — Electron | 84/84 aprovados |
| Autenticação e recuperação de sessão — Chrome | 17/17 aprovados |
| Migração em instalação nova e com vínculos legados | Aprovada; usuários e demais perfis preservados |
| ESLint | Aprovado |
| TypeScript e build com URL alternativa e padrão | Aprovados |

As evidências desta revisão ficam em
[`evidencias/us18/revisao-arthur/`](evidencias/us18/revisao-arthur/).

## Reproduzir

1. Aplicar `alembic upgrade head` nos bancos correspondentes para consolidar
   eventuais vínculos legados no perfil Operador.
2. Configurar `VITE_API_URL` e iniciar API e frontend conforme os READMEs.
   Atribuir `OPERADOR` ao usuário de consulta. Como Planejador, aprovar uma sequência.
3. Acessar **Execução da produção** com o perfil de consulta, conferir as posições
   e os status e navegar entre as páginas quando houver mais de 50 ordens.
4. Executar os testes com bancos exclusivos, conforme o
   [guia do backend](../../../../backend/README.md#us18--visualizar-sequência-de-produção-aprovada)
   e o [guia Cypress](../../../../frontend/cypress/README.md#cenários-da-us18).

```sh
# backend, com TEST_DATABASE_URL para um banco exclusivo terminado em _test
python -m pytest testes -q

# frontend, com as variáveis E2E e a API/banco isolados do guia
npm run lint
npm run build
npm run test:e2e -- --browser chrome --tags '@US18' --suite us18
npm run test:e2e:regressao -- --browser chrome
npm run test:e2e:regressao -- --browser electron
```

## Definition of Done

- [ ] Código revisado por outro integrante e integrado via Pull Request.
- [ ] Critérios de aceite validados formalmente pelo QA.
- [x] Testes escritos e validação técnica local registrada.
- [x] CI remoto do commit `99742ba` aprovado e confirmado.
- [ ] Homologação, quando exigida na release.
- [x] Documentação atualizada.
- [ ] Aceite do Product Owner.

A tag `@regressao` e a descoberta automática de testes incluem a US18 nos jobs
existentes de backend, Chrome e Electron. A execução remota deve ser conferida
após a publicação das correções no PR #36. Este relatório não declara integração, homologação ou
aprovação humana já realizadas.
