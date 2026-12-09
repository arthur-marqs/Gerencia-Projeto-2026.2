# Driver08 — Consulta paginada da sequência aprovada

Implementação e verificação local em **09/12/2026**, relacionadas à US18. A leitura consulta a sequência aprovada persistida, usa o índice composto existente por aprovação/posição e carrega somente os campos necessários das 50 ordens solicitadas, com seus estados atuais. Não executa o algoritmo de sequenciamento. Os testes guardam o limite de consultas SQL e de objetos carregados.

O [roteiro de homologação](../../../../tests/performance/driver08/README.md) inclui massa reproduzível, 30 operadores autenticados, aquecimento, medição sustentada, extensão automática da janela quando faltarem consultas válidas, verificação do conteúdo e coleta de evidências. A validação isolada do roteiro foi adicionada ao CI; o teste de carga deve ser executado no ambiente especificado para o aceite.

## Resultado obtido na execução local

| Cenário | Solicitações | Válidas | p95 | p99 | Erros técnicos | Conteúdo incorreto |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Consulta sob carga | 8.867 | 8.867 | 41 ms | 69 ms | 0% | 0% |
| Ausência de aprovação para o identificador consultado | 100 | 100 | 8 ms | 8 ms | 0% | 0% |

A carga manteve **30 usuários simultâneos durante 300 s de medição**, após **60 s de aquecimento**, com páginas de 50 ordens e pausa de 1 s entre consultas. Não foi necessário prolongar a medição. Depois do escoamento das requisições, o cenário de ausência executou 100 consultas com um usuário autenticado. A duração total reportada pelo k6 foi de **476,916 s**, incluindo aquecimento, intervalo entre cenários e ausência.

O tempo foi medido no cliente em torno da chamada HTTP, até o recebimento completo do corpo. Todas as tentativas medidas entram no denominador e na distribuição de latências; apenas respostas conferidas contra o manifesto contam como válidas. Para a ausência, o contrato existente da US18 é HTTP `404` com `Planejamento aprovado não encontrado.`; as 100 respostas apresentaram esse conteúdo. Nenhum erro técnico ocorreu.

**Atendeu? Parcial.** Os dois cenários passaram nos thresholds da execução local. O aceite arquitetural permanece pendente de QA em homologação com 2 vCPUs e 4 GB compartilhados entre API e PostgreSQL e gerador externo na mesma rede.

O ambiente utilizado foi Windows, host com 24 processadores lógicos, Uvicorn com um worker e pool SQLAlchemy padrão, PostgreSQL 18.6 e k6 2.4.0. API, banco e gerador executaram na mesma máquina, via loopback, sem limites de 2 vCPUs/4 GB. Portanto, os percentis locais não comprovam o desempenho no ambiente de aceite. Não houve geração ou replanejamento durante a medição. A base consultada foi exclusiva e continha exatamente 10.000 ordens e uma aprovação com 500 itens.

## Evidências

- [Resumo completo do k6 e thresholds](evidencias/driver08/resultados-local.json).
- [Latências individuais das 8.967 consultas medidas](evidencias/driver08/latencias-local.csv), incluindo os dois cenários; o aquecimento não entra nesse CSV.
- [Log do k6](evidencias/driver08/k6-local.log) e [manifesto com horários, SHA base, alterações locais, comando e código de saída](evidencias/driver08/manifesto-local.json).
- [Configuração efetiva do ambiente local](evidencias/driver08/ambiente-local.json) e [conferência da massa, índice e migration](evidencias/driver08/base-verificada.json).
- [Roteiro executado](../../../../tests/performance/driver08/driver08.js), [preparador da massa](../../../../tests/performance/driver08/seed.py) e [hashes dos arquivos da consulta e do roteiro](evidencias/driver08/sha256-arquivos.json). O SHA do roteiro coincide com a cópia utilizada pelo k6.

O SHA do manifesto identifica a base do repositório, com alterações locais declaradas; a implementação foi medida antes de ser commitada. Os hashes identificam o código de consulta e o roteiro da medição original, anterior à correção de privacidade. Após a revisão QA, os dois artefatos que continham dados de preparo foram higienizados e as 30 sessões correspondentes foram invalidadas, sem alterar métricas ou latências. Consulte a [correção da revisão QA](revisao-qa-driver08.md). O stream bruto, a massa sintética e a cópia do roteiro estão também em `.tmp/driver08/execucao-local/` na máquina de execução; as cópias locais dos relatórios também foram higienizadas.

Os testes funcionais da US18 e Driver08 passaram em PostgreSQL isolado, incluindo a navegação das dez páginas com 10.000 ordens, leitura sem recomputação, estados atuais das ordens e 100 respostas de ausência. Os testes isolados do executor verificam a extensão sem somar amostras de rodadas distintas, o limite máximo e a preservação de falhas de threshold. O roteiro também testa sua contabilidade de timeouts/5xx, recusa conteúdo incorreto e exclui o aquecimento.

Verificações executadas:

- US18 + Driver08: **22 testes aprovados** ([JUnit](evidencias/driver08/integracao-direcionada.xml)).
- Suíte unitária do backend: **27 testes aprovados**, incluindo quatro casos do executor do Driver08.
- Validação isolada do roteiro em Node.js: **10 testes aprovados**.
- Regressão completa do backend, executada após o término do k6: **379 aprovados e uma falha** ([JUnit completo](evidencias/driver08/regressao-backend.xml)).

A falha está em `test_us21_registrar_interrupcao.py::test_registra_data_e_preserva_ordem_em_execucao`: o teste compara o timestamp do PostgreSQL com o relógio do Python sem tolerância. Na regressão, o horário do banco ficou cerca de 2 ms à frente da leitura imediatamente posterior do Python; a resposta HTTP foi `201`, com ordem e motivo corretos. O caso falhou novamente no [reteste isolado](evidencias/driver08/us21-reteste.xml) e com a [rota original de HEAD, sem o serviço Driver08](evidencias/driver08/us21-baseline.xml), confirmando que a falha também existe sem a mudança da consulta. A implementação e o teste da US21 não foram alterados. Essa pendência fica registrada separadamente do aceite de desempenho.

QA deve repetir o protocolo antes da R3 e após alterações na consulta, paginação ou estrutura de dados, anexando o novo manifesto, relatório, roteiro e configuração de homologação. O responsável por QA revisa os resultados e preenche o aceite definitivo.
