# US25 — Visualizar indicadores de setup e atraso

## 1. Identificação da entrega

| Campo | Informação |
|---|---|
| História de usuário | US25 — Indicadores de setup e atraso |
| Issue | SC-42 |
| Release / Sprint | Release 3 / Sprint 5 |
| Responsável pelo desenvolvimento e validação local | Luiz Inácio |
| Branch | `feature/SC-42-us25-indicadores-setup-atraso` |
| Commit-base das validações | `be2c63fcba1185006f41af1ee3dd98fafc44b0b8` |
| Commit de implementação | `6dd04b6da71f1547c1889b554fc0c7f39ae92d18` |
| Data das validações locais | 16–17/12/2026 |
| Pull Request | Pendente de abertura no momento deste relatório |
| Revisão independente / homologação | Pendentes |

Este relatório registra as validações do autor sobre as alterações locais da US25. Os resultados originais abaixo foram obtidos antes dos ajustes solicitados na revisão da PR #48; não representam uma nova execução após as correções. Os resumos Cypress registram `dirty=true`; portanto, o commit-base não representa, sozinho, o código testado. Os hashes de fonte e as execuções distintas estão identificados na seção 6. O aceite do PO, a revisão independente do QA e o CI da PR não são considerados concluídos por estes testes locais.

## 2. Objetivo e implementação

Disponibilizar ao planejador uma tela **Indicadores**, acessível pelo menu lateral, para avaliar a eficiência prevista dos planejamentos e o cumprimento real dos prazos das ordens executadas.

### 2.1. Indicadores de setup

O setup representa o tempo **previsto** de preparação entre famílias de produtos consecutivas na mesma máquina. Não é o tempo de fabricação nem uma medição do setup real na produção. A matriz de setup é direcional: a troca de A para B pode ter um tempo diferente da troca de B para A. Não se contabiliza troca entre ordens atribuídas a máquinas diferentes.

| Indicador | Regra |
|---|---|
| Sequência manual | Soma das previsões manuais disponíveis da última geração no período, incluindo previsões legadas verificáveis, mais as aprovações manuais no período com previsão registrada, somente para planos sem contribuição manual válida da geração selecionada. |
| Sequência sugerida | Soma das previsões persistidas da última geração de cada planejamento dentro do período. |
| Sequência aprovada | Soma das previsões conhecidas das sequências efetivamente aprovadas no período. |
| Diferença | Setup manual comparável menos setup sugerido comparável, em minutos. |
| Redução prevista | Diferença / setup manual comparável × 100, somente quando o denominador é maior que zero. |

O gráfico, a diferença e a redução consideram somente os planejamentos que possuem ambas as previsões; o total manual pode incluir aprovações diretas, e o total sugerido pode incluir registros sem previsão manual verificável. Os totais e a cobertura são apresentados separadamente para evitar interpretar valores parciais como uma comparação completa. Caso a diferença seja negativa, a sugestão aumentou o tempo previsto; não se transforma esse resultado em uma economia fictícia.

A geração de uma sugestão registra o setup da fila manual conforme as máquinas efetivamente atribuídas, independentemente da distribuição utilizada pela sugestão. A aprovação registra a previsão da alternativa escolhida. Alterações posteriores da matriz não recalculam retroativamente esses snapshots.

A última geração de um planejamento dentro do intervalo é considerada uma vez, evitando duplicidade por regeneração. Sugestões avulsas sem vínculo com planejamento não entram nos indicadores de comparação. Aprovações manuais com previsão registrada contribuem para o total aprovado e também para o total manual se a geração selecionada ainda não forneceu uma previsão manual válida (persistida ou recuperada). Essa contribuição usa a data de aprovação e não entra na base comparável. Cada plano contribui no máximo uma vez para o total manual do intervalo.

### 2.2. Indicadores de cumprimento de prazos

São considerados os registros de ordens com status `CONCLUIDA`. A classificação usa a data local de conclusão efetiva e o prazo registrado:

- Conclusão até o dia do prazo, inclusive: **dentro do prazo**.
- Conclusão após o dia do prazo: **com atraso**.
- Ordem concluída sem prazo ou sem data de conclusão: não participa do denominador dos percentuais.
- Ordens pendentes ou em execução não entram no total de concluídas.
- Percentual de cada grupo = quantidade do grupo / total de ordens avaliáveis × 100. Se não houver ordens avaliáveis, o percentual fica indisponível.

Os cards mostram o total de concluídas, as quantidades no prazo e com atraso. O gráfico e as informações complementares identificam a base avaliável e os registros sem dados suficientes.

### 2.3. Período, atualização e permissões

A consulta `GET /api/indicadores` admite os parâmetros opcionais `data_inicio` e `data_fim` (formato ISO `AAAA-MM-DD`). A filtragem é inclusiva e considera o fuso `America/Recife` (horário de Brasília). Sem datas, é consultado todo o histórico. As datas representam eventos diferentes, conforme o indicador:

| Informação | Data de referência |
|---|---|
| Setup manual válido da geração selecionada e setup sugerido | Geração da sugestão |
| Setup manual de planos sem previsão manual válida na geração selecionada | Aprovação manual, quando a previsão está registrada |
| Setup aprovado | Aprovação da sequência |
| Prazo cumprido / atraso | Conclusão da ordem |

Consequentemente, uma ordem ainda pendente pode contribuir com sua previsão de setup por meio do planejamento, mas não com indicadores de conclusão. Um intervalo invertido é rejeitado pela interface e pela API (HTTP 422). Nova consulta ou ação de atualização recupera os registros atuais.

A funcionalidade exige o perfil `PLANEJADOR`, inclusive em contas com múltiplos perfis. Operadores e administradores exclusivos não visualizam o menu e recebem HTTP 403 ao tentar consultar a API. Consultas sem sessão válida recebem HTTP 401.

### 2.4. Persistência e dados anteriores à US25

A migration Alembic `f81b2d7e25a0` (anterior: `34f8a2c6e901`) adiciona os campos opcionais não negativos:

- `sugestoes_planejamento.tempo_setup_manual_minutos`.
- `aprovacoes_planejamento.tempo_setup_previsto_minutos`.

Os registros existentes são preservados. Não foi realizado backfill indiscriminado. Para sugestões vinculadas com previsão manual nula, a consulta pode recuperar a previsão se a assinatura dos dados atuais coincidir com a registrada na geração, as atribuições originais e sugeridas forem válidas e o total sugerido recalculado conferir com o persistido. A recuperação é somente leitura: pode ficar indisponível se esses dados mudarem depois. Snapshots já registrados nunca são recalculados. Uma aprovação sugerida anterior à US25 pode utilizar a previsão persistida da sugestão vinculada; uma aprovação manual antiga sem snapshot permanece indisponível. Zero é um resultado válido e distinto de ausência de informação.

## 3. Critérios de aceite e rastreabilidade

Os nomes abaixo correspondem aos cenários existentes no arquivo [indicadores.feature](../../../../frontend/cypress/e2e/indicadores.feature), com a tag `@US25`. Não são identificadores oficiais de casos de teste adicionais.

| Critério da história | Cenário Cypress / comportamento | Resultado local |
|---|---|---|
| CA 1 — Visualizar setup | Calcular os tempos a partir de uma sequência gerada e aprovada | Aprovado |
| CA 2 — Visualizar atraso | Avaliar prazo, atraso e ordem sem prazo sem distorcer os percentuais | Aprovado |
| CA 3 — Filtrar período | Filtrar registros por período e limpar o filtro | Aprovado |
| CA 4 — Atualizar indicadores | Atualizar os indicadores após uma conclusão real | Aprovado |
| CA 5 — Dados insuficientes | Tratar ausência de registros | Aprovado |
| CA 5 — Divisão por zero | Distinguir setup zero de previsão indisponível | Aprovado |
| CA 3 — Validação do intervalo | Impedir intervalo invertido | Aprovado |
| Regra de acesso | Restringir o acesso ao perfil de Planejador (Operador) | Aprovado |
| Regra de acesso | Restringir o acesso ao perfil de Planejador (Administrador exclusivo) | Aprovado |
| Regra de acesso | Permitir acesso a usuário com múltiplos perfis incluindo Planejador | Aprovado |
| Tratamento de falha | Recuperar a consulta após indisponibilidade | Aprovado |

Os cenários utilizam uma massa controlada em PostgreSQL isolado. A geração e aprovação da sequência são exercitadas por rotas reais, assim como a finalização da ordem em execução. O histórico com datas fixas permite verificar os filtros, a exclusão de ordens sem prazo do denominador e as previsões legadas sem depender dos cadastros de desenvolvimento.

### 3.1. Testes de backend

| Arquivo | Quantidade | Cobertura principal |
|---|---:|---|
| [Unitário — setup previsto](../../../../backend/testes/unit/test_us25_setup_previsto_unit.py) | 7 | Setup direcional por máquina e dados insuficientes |
| [Unitário — indicadores](../../../../backend/testes/unit/test_us25_indicadores_unit.py) | 6 | Percentuais, arredondamento, queda, aumento e denominador zero |
| [Integração — setup previsto](../../../../backend/testes/integration/test_us25_setup_previsto.py) | 5 | Preservação do setup previsto da fila manual efetivamente atribuída, aprovação manual/sugerida, aprovações sem sugestão e sugestão avulsa |
| [Integração — indicadores](../../../../backend/testes/integration/test_us25_indicadores.py) | 10 | Filtros, permissões, versão das sugestões, histórico, dados parciais, zero legítimo, fuso e atualização |
| **Total específico da US25** | **28** | **13 unitários + 15 de integração** |

A regressão completa posterior confirmou os 28 testes juntamente com os demais testes do backend.

## 4. Validação prática da interface

Foi utilizado o banco local de desenvolvimento `setupflow_dev`, separado dos bancos automatizados.

- Antes do novo planejamento, registros antigos possuíam previsão manual indisponível e cobertura parcial. A interface informou a limitação em vez de substituir valores desconhecidos por zero.
- No primeiro planejamento de teste, três ordens foram atribuídas a máquinas distintas. A previsão manual, sugerida e aprovada foi zero, sem divisão por zero no percentual de redução.
- Em outro planejamento (`teste55`), a comparação apresentou setup manual de 90 minutos e sugerido de 0 minuto. Após a aprovação sugerida, a tela consolidada apresentou 90 minutos manuais, 0 sugerido, 0 aprovado, diferença de 90 minutos e redução prevista de 100%.
- Ao concluir uma ordem com prazo de 31/12/2026, os indicadores de execução passaram de quatro para cinco ordens concluídas dentro do prazo, mantendo 100% de pontualidade.
- O filtro por período, o caso de atraso, a ausência de dados e o caso de denominador zero também foram exercitados de forma controlada nos testes automatizados.

Os resultados manuais descritos foram observados nas capturas e informações enviadas durante a implementação. As capturas consolidadas no repositório são as evidências automatizadas da massa E2E, não reproduções das capturas manuais.

## 5. Resultados das execuções

Ambiente de desenvolvimento e testes: Windows 10, Python 3.12.10, pytest 8.4.2, Node 24.11.1, Cypress 16.3.0, Chrome 159 e Electron 150 (headless). Foram utilizados PostgreSQL local e os bancos distintos `setupflow_test` (Pytest), `setupflow_e2e_test` (Cypress) e `setupflow_dev` (validação manual). Nenhuma fixture E2E foi executada no banco de desenvolvimento.

| Execução | Aprovados / total | Falhas | Duração | Situação |
|---|---:|---:|---|---|
| Unitários específicos US25 | 13/13 | 0 | Execuções separadas | Aprovado |
| Integração específica US25 | 15/15 | 0 | Execuções separadas | Aprovado |
| Pytest completo — primeira coleta | Não executado | 2 erros de coleta | 3,78 s | Corrigido |
| Pytest completo — após renomear testes | 567/567 | 0 | 7 min 22 s | Aprovado |
| Lint e build frontend | — | 0 | Build: 5,98 s | Aprovados; aviso não impeditivo de tamanho do bundle |
| Cypress US25 — Chrome | 11/11 | 0 | 3 min 28 s | Aprovado |
| Cypress regressão — Chrome | 157/159 | 2 | 52 min 53 s | Falha de expectativa de menu; reteste aprovado |
| Cypress reteste SC85 — Chrome | 10/10 | 0 | 3 min 48 s | Aprovado |
| Cypress regressão — Electron | 158/159 | 1 | 59 min 35 s | Falha na SC87; reteste aprovado |
| Cypress reteste SC87 — Electron | 4/4 | 0 | 1 min 29 s | Aprovado |

### 5.1. Falhas e encaminhamentos

1. **Banco de desenvolvimento desatualizado:** a primeira consulta da tela retornou HTTP 500 por ausência da coluna de setup manual. As migrations estavam atualizadas no banco E2E, mas não em `setupflow_dev`. Após verificar o banco conectado e aplicar `alembic upgrade head` no banco local de desenvolvimento, a tela carregou normalmente.
2. **Conflito de módulos Pytest:** os arquivos unitários e de integração possuíam nomes idênticos. Os arquivos unitários receberam o sufixo `_unit.py`. A coleta inicial com dois erros foi preservada; a regressão seguinte executou 567 testes com sucesso.
3. **Regressão SC85 no Chrome:** dois cenários verificavam a lista exata de menus do Planejador e da conta com múltiplos perfis. A expectativa anterior não incluía o novo menu Indicadores. A lista esperada foi atualizada apenas para esses perfis, mantendo as restrições do Operador e Administrador exclusivo; os dez cenários passaram no reteste.
4. **Regressão SC87 no Electron:** o cenário “Preservar seleção pendente ao salvar compatibilidade de outro produto” falhou porque uma requisição interceptada não apresentou `response.statusCode`. O reteste dos quatro cenários SC87 passou sem alteração do código. Trata-se de comportamento compatível com intermitência, cuja causa raiz ainda não foi determinada. A execução original permanece registrada como falha; não foi apresentada como uma regressão integral aprovada.

A confirmação integral da versão final em Chrome e Electron deverá ocorrer no CI da PR. Não houve nova execução completa do Chrome local após a correção da expectativa do menu.

## 6. Evidências e versões testadas

Os arquivos foram consolidados a partir dos artefatos reais existentes, com verificação dos totais JUnit e dos resumos Cypress. São 77 arquivos de evidências, além do [manifesto de sanitização](evidencias/us25/sanitizacoes.json). Na cópia do JUnit de backend, três ocorrências de informações de conexão foram ocultadas; os totais e a quantidade de casos permaneceram válidos e o original permanece no ambiente local. Os demais arquivos selecionados foram copiados sem alterações. Os vídeos e os relatórios Cucumber das regressões completas permanecem nos artefatos locais, sem inclusão desnecessária no Git.

### 6.1. Relatórios e capturas

| Execução | Evidências |
|---|---|
| Backend — coleta inicial | [JUnit com erros de coleta](evidencias/us25/backend/pytest-coleta-falhou.xml) |
| Backend — regressão | [JUnit 567 testes](evidencias/us25/backend/pytest-regressao.xml) |
| Chrome — US25 | [Resumo](evidencias/us25/chrome-us25-01/run-summary.json) · [JUnit](evidencias/us25/chrome-us25-01/junit/) · [Cucumber JSON](evidencias/us25/chrome-us25-01/cucumber-report.json) · [Cucumber HTML](evidencias/us25/chrome-us25-01/cucumber-report.html) · [Capturas](evidencias/us25/chrome-us25-01/screenshots/) |
| Chrome — regressão | [Resumo original](evidencias/us25/chrome-regressao/run-summary.json) · [19 JUnit XML](evidencias/us25/chrome-regressao/junit/) |
| Chrome — reteste SC85 | [Resumo do reteste](evidencias/us25/chrome-reteste-sc85/run-summary.json) · [JUnit](evidencias/us25/chrome-reteste-sc85/junit/) · [Capturas dos perfis corrigidos](evidencias/us25/chrome-reteste-sc85/screenshots/) |
| Electron — regressão | [Resumo original](evidencias/us25/electron-regressao/run-summary.json) · [19 JUnit XML](evidencias/us25/electron-regressao/junit/) · [Capturas US25](evidencias/us25/electron-regressao/screenshots/) |
| Electron — reteste SC87 | [Resumo do reteste](evidencias/us25/electron-reteste-sc87/run-summary.json) · [JUnit](evidencias/us25/electron-reteste-sc87/junit/) · [Captura do cenário retestado](evidencias/us25/electron-reteste-sc87/screenshots/Preservar%20selecao%20pendente%20ao%20salvar%20compatibilidade%20de%20outro%20produto.png) |

Capturas de aceite selecionadas (massa E2E):

| Indicador / situação | Captura |
|---|---|
| Setup gerado e aprovado | [Comparação e economia prevista](evidencias/us25/chrome-us25-01/screenshots/US25-setup-geracao-aprovacao.png) |
| Cumprimento dos prazos | [Ordens pontuais, atrasadas e sem prazo](evidencias/us25/chrome-us25-01/screenshots/US25-avaliar-prazo-atraso-e-ordem-sem-prazo-sem-distorcer-os-percentuais.png) |
| Ausência de registros | [Estado sem dados suficientes](evidencias/us25/chrome-us25-01/screenshots/US25-tratar-ausencia-de-registros.png) |
| Zero legítimo | [Setup zero, redução indisponível](evidencias/us25/chrome-us25-01/screenshots/US25-distinguir-setup-zero-de-previsao-indisponivel.png) |

### 6.2. Identificação das versões Cypress

Todas as execuções utilizaram a branch e o commit-base informados na seção 1, com alterações locais ainda não commitadas. O hash `sourceSha256` produzido pelo executor inclui as fontes de frontend, backend, scripts e testes; identifica as versões de código testadas:

| Execução | sourceSha256 |
|---|---|
| Chrome — US25 inicial | `8c3f6f7fe26305d338634d0c0fb5b3447262f2f1307306eb2acf1a98c15e4d01` |
| Chrome — regressão inicial | `7273ceffa172af8b88628b240cd2f5ad149f3f93ef3689cbb7a8603c6370d118` |
| Chrome — reteste SC85 | `674d07261c81ec40e8c2b0ffc6bc07a05931bd5b87b47c7dc7fea2753e9a73c3` |
| Electron — regressão | `674d07261c81ec40e8c2b0ffc6bc07a05931bd5b87b47c7dc7fea2753e9a73c3` |
| Electron — reteste SC87 | `674d07261c81ec40e8c2b0ffc6bc07a05931bd5b87b47c7dc7fea2753e9a73c3` |

## 7. Reprodução

Utilizar as dependências do projeto, PostgreSQL e migrations atualizadas. Configurar `TEST_DATABASE_URL` para o banco exclusivo do Pytest e `DB_NAME` / `E2E_DATABASE_URL` para o banco exclusivo E2E quando iniciar a API e os testes Cypress. Não versionar credenciais, arquivos `.env` ou artefatos brutos contendo informações de autenticação. A fixture Cypress reinicializa somente bancos com sufixo `_e2e_test`.

```bash
# Backend, em ambiente isolado de teste
python -m alembic upgrade head
python -m pytest -v testes/unit/test_us25_indicadores_unit.py testes/unit/test_us25_setup_previsto_unit.py testes/integration/test_us25_indicadores.py testes/integration/test_us25_setup_previsto.py
python -m pytest -v --junitxml=junit.xml testes

# Frontend, com API E2E e frontend ativos
npm run lint
npm run build
npm run test:e2e -- --browser chrome --tags "@US25" --suite us25-validacao
npm run test:e2e:regressao -- --browser chrome
npm run test:e2e:regressao -- --browser electron
npm run test:e2e -- --browser chrome --tags "@SC85"
npm run test:e2e -- --browser electron --tags "@SC87"
```

## 8. Definition of Done — situação na execução original

- [x] Funcionalidade e regras de negócio implementadas.
- [x] Critérios de aceite exercitados nos testes do autor.
- [x] 28 testes específicos de backend escritos e aprovados; regressão backend 567/567.
- [x] 11 cenários Cypress US25 escritos e aprovados em Chrome e Electron.
- [x] Evidências locais consolidadas, incluindo falhas e retestes.
- [x] Documentação técnica e de teste atualizada neste relatório.
- [ ] Conferência visual final das evidências antes do staging.
- [ ] Commit e Pull Request.
- [ ] CI integral sem falhas na versão final.
- [ ] Revisão independente e validação do QA.
- [ ] Homologação, se exigida na release.
- [ ] Aceite pelo PO e integração na branch principal.

**Conclusão da execução original:** os cenários então existentes foram validados localmente pelo autor. A revisão independente da PR #48 identificou lacunas no indicador de setup manual, descritas abaixo. A conclusão formal da história depende da revalidação das correções, do CI final e da integração/aceite previstos na Definition of Done.

## Reteste da revisão de QA — PR #48 (SC-42)

Referência: [PR #48](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/pull/48), revisão do commit `05eec67`.

| Apontamento | Ajuste | Cobertura adicionada | Resultado após o ajuste |
|---|---|---|---|
| Comparação legada válida omitida | Recuperação condicionada à assinatura, às atribuições e à consistência do setup sugerido | Pytest executa downgrade/upgrade do DDL da revisão US25 com catálogo preservado e alterado; Cypress consulta uma comparação legada verificável | Aprovado nos retestes locais |
| Aprovação manual sem sugestão omitida | Inclui o snapshot manual registrado, filtrado pela data de aprovação, sem duplicar planos com sugestão | Pytest cobre 50 min, zero e previsão ausente, inclusive filtro; Cypress aprova diretamente via API e confere os cards | Aprovado nos retestes locais |
| Totais gerais e comparação | Retorna `manual_comparavel_minutos` e `planejamentos_com_previsao_manual`, mantendo a diferença e redução restritas aos pares comparáveis | Pytest e Cypress verificam total manual 100 min, comparação 50 vs. 20 min, diferença 30 min e redução 60% | Aprovado nos retestes locais |

Os relatórios anteriores e capturas originais são mantidos sem alterações. Os novos testes e a regressão completa passaram na execução local; os resultados e evidências são registrados abaixo. O resultado anterior não é usado como comprovação das correções.

### Evidências e execução após os ajustes

Execuções locais de 19/12/2026, após as correções de QA. Os relatórios anteriores permanecem como histórico.

| Validação | Resultado | Duração | Evidência |
|---|---:|---|---|
| Pytest US25 (13 unitários + 22 de integração) | 35/35 | 25,08 s | [JUnit](evidencias/us25/qa-pr48/backend/pytest-focado.xml) |
| Pytest regressão completa | 574/574 | 6 min 52 s | [JUnit](evidencias/us25/qa-pr48/backend/pytest-regressao.xml) |
| ESLint | Aprovado | — | Saída local fornecida pelo autor |
| TypeScript + Vite build | Aprovado | 6,20 s | Saída local; aviso não bloqueante de tamanho do bundle |
| Cypress US25 — Chrome | 14/14 | 3 min 24 s | [Resumo](evidencias/us25/qa-pr48/chrome-focado/run-summary.json) · [JUnit](evidencias/us25/qa-pr48/chrome-focado/junit/) |
| Cypress regressão — Chrome | 162/162 | 51 min 30 s | [Resumo](evidencias/us25/qa-pr48/chrome-regressao/run-summary.json) · [JUnit](evidencias/us25/qa-pr48/chrome-regressao/junit/) |
| Cypress regressão — Electron | 162/162 | 58 min 01 s | [Resumo](evidencias/us25/qa-pr48/electron-regressao/run-summary.json) · [JUnit](evidencias/us25/qa-pr48/electron-regressao/junit/) |

As três execuções Cypress registraram a branch e o commit-base da PR, com alterações locais ainda não commitadas.
Fingerprint de código idêntico nos três relatórios e na árvore de trabalho conferida: `656105251f631d26ed028917feaf96b13e9127fccb837b0cd5fa0f926f436583`.
Não há falhas, cenários pendentes ou ignorados nas execuções acima. Os testes focados estão contidos nas regressões; não são somados como casos distintos.

#### Capturas das novas verificações

- Comparação legada válida: [Chrome](evidencias/us25/qa-pr48/chrome-focado/screenshots/US25-recuperar-a-previsao-manual-de-uma-comparacao-legada-valida.png) · [Electron](evidencias/us25/qa-pr48/electron-regressao/screenshots/US25-recuperar-a-previsao-manual-de-uma-comparacao-legada-valida.png).
- Aprovação manual sem sugestão: [Chrome](evidencias/us25/qa-pr48/chrome-focado/screenshots/US25-contabilizar-uma-aprovacao-manual-sem-sugestao.png) · [Electron](evidencias/us25/qa-pr48/electron-regressao/screenshots/US25-contabilizar-uma-aprovacao-manual-sem-sugestao.png).
- Total manual separado da base comparável: [Chrome](evidencias/us25/qa-pr48/chrome-focado/screenshots/US25-separar-o-total-manual-da-base-comparavel.png) · [Electron](evidencias/us25/qa-pr48/electron-regressao/screenshots/US25-separar-o-total-manual-da-base-comparavel.png).

- [Relatórios Cucumber do aceite específico](evidencias/us25/qa-pr48/chrome-focado/).
- [Manifesto de sanitização](evidencias/us25/qa-pr48/sanitizacoes.json). Cópias verificadas; os originais permanecem nos artefatos locais.

**Situação após o reteste:** os dois apontamentos de QA foram exercitados pelos novos testes, incluindo o caso misto e a preservação de previsões históricas. Os resultados locais estão aprovados. A confirmação visual das evidências, o novo commit, o CI do novo head, a revisão do QA e o aceite do PO continuam pendentes.

### Complemento ao reteste do PR #48

O segundo reteste de QA (commit `1349365`) identificou a situação em que uma sugestão é criada sem setups suficientes para a fila manual; após o cadastro dos setups, a aprovação manual registra a previsão, mas o total manual ficava indisponível.

A consulta utiliza agora a previsão da aprovação manual para planos que ainda não contribuíram com uma previsão manual válida no período. A prevenção de dupla contagem considera snapshots persistidos (inclusive zero) e previsões legadas recuperadas. Não se combina a previsão posterior da aprovação com a sugestão anterior na comparação.

Validações acrescentadas: fluxo real de geração sem previsão manual, cadastro dos setups e aprovação; filtros pelas datas de geração e aprovação; última geração sem previsão manual mesmo quando uma geração anterior tinha previsão; consolidação com outro plano comparável sem distorcer a redução; não duplicação de previsões legadas recuperadas, inclusive zero; conferência dos cards no Cypress. Resultado esperado da variante: 50 min manuais, 0 min sugeridos, 50 min aprovados, diferença e redução indisponíveis.

**Resultados destas novas validações:** execução local de 19/12/2026. As evidências anteriores permanecem vinculadas às respectivas versões.

| Validação | Resultado | Duração | Evidência |
|---|---|---|---|
| Pytest US25 (13 unitários + 26 de integração) | 39/39 aprovados | 38.48 s | [JUnit](evidencias/us25/qa-pr48-v2/backend/pytest-focado.xml) |
| ESLint | Aprovado | — | Saída local informada pelo autor |
| TypeScript + Vite build | Aprovado | 7,19 s | Saída local; aviso não bloqueante de tamanho do bundle |
| Cypress US25 — Chrome | 9/15 aprovados; 6 timeouts | 12 min 40 s | [Resumo](evidencias/us25/qa-pr48-v2/chrome-focado/run-summary.json) · [JUnit](evidencias/us25/qa-pr48-v2/chrome-focado/junit/) |

Fingerprint do Cypress conferido com a árvore atual: `21b50e60efa8fcf7666442863689411cb13a91daa13bddf7ed608edac0e552c7`. Commit-base: `1349365bb4423b0af0d6380aa3e8d39f6217aa90`, com alterações locais.

**Cenário solicitado pelo QA aprovado no Pytest e no Cypress:** o total manual e o aprovado exibem 50 min, o sugerido exibe 0 min e os indicadores de diferença e redução permanecem indisponíveis. Os cenários de comparação legada, aprovação direta, base comparável e filtragem por período também passaram.

Os seis cenários abaixo falharam com timeout de 60 s em `cy.task('e2e:reset')`, durante a preparação dos dados. A causa da demora não está confirmada; os comportamentos correspondentes não foram validados por esta execução Cypress:

- Atualizar os indicadores após uma conclusão real
- Tratar ausência de registros
- Distinguir setup zero de previsão indisponível
- Impedir intervalo invertido
- Restringir o acesso ao perfil de Planejador (example #1)
- Restringir o acesso ao perfil de Planejador (example #2)

Não houve cenários pendentes ou ignorados no relatório. A execução inicial do Cypress não iniciou os testes porque o frontend não estava disponível; após iniciar os serviços, o reteste produziu o resultado acima. As falhas de preparação não devem ser tratadas como aprovação nem como defeito funcional comprovado.

#### Capturas da validação local

- [Comparação legada recuperada](evidencias/us25/qa-pr48-v2/chrome-focado/screenshots/US25-recuperar-a-previsao-manual-de-uma-comparacao-legada-valida.png).
- [Aprovação manual sem sugestão](evidencias/us25/qa-pr48-v2/chrome-focado/screenshots/US25-contabilizar-uma-aprovacao-manual-sem-sugestao.png).
- [Variante solicitada no segundo reteste de QA](evidencias/us25/qa-pr48-v2/chrome-focado/screenshots/US25-contabilizar-a-aprovacao-manual-de-uma-sugestao-sem-previsao-manual.png).
- [Total manual e base comparável](evidencias/us25/qa-pr48-v2/chrome-focado/screenshots/US25-separar-o-total-manual-da-base-comparavel.png).

- [Manifesto de sanitização](evidencias/us25/qa-pr48-v2/sanitizacoes.json). Os artefatos originais permanecem intactos; vídeos não foram versionados.

**Situação:** correção direcionada validada; reteste Cypress local parcialmente inconclusivo por timeouts na preparação. Regressão integral do novo código no GitHub Actions, revisão de QA e aceite permanecem pendentes. Não se presume aprovação do pipeline nem prontidão para merge.
