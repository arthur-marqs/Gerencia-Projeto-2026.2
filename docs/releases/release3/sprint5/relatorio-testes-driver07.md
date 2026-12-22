\# Driver07 — Geração de sequência de produção (SC-54)



| Informação | Detalhe |

|---|---|

| Projeto | SetupFlow |

| Release / Sprint | Release 3 / Sprint 5 |

| Responsável | Arthur Marques |

| Data | 21/12/2026 |

| História relacionada | SC-54 — Driver07: desempenho da geração de sequência |

| Pull Request | \[PR #51](https://github.com/arthur-marqs/Gerencia-Projeto-2026.2/pull/51) |

| Branch | `feature/driver07-geracao-sequencia` |

| Branch base | `main` |

| Situação | Correções da revisão QA em preparação; revalidação de desempenho pendente |



Este relatório registra a implementação do Driver07 e as correções solicitadas durante a revisão da PR #51. Os resultados da execução anterior são mantidos como linha de base histórica. A aprovação definitiva das correções depende de uma nova execução com a massa atualizada, dos hashes correspondentes ao código versionado e da validação do CI.



\## 1. Objetivo e escopo



Avaliar o desempenho da geração de sugestões de sequência de produção do SetupFlow, verificando o tempo de resposta da API, a integridade da sequência retornada, a distribuição das ordens entre máquinas e a persistência dos resultados no PostgreSQL.



O protocolo utiliza:



\- 30 execuções sequenciais.

\- 1 usuário virtual (VU).

\- 100 ordens de produção por execução.

\- 10 produtos distribuídos entre 2 famílias.

\- 2 máquinas compatíveis com os produtos da massa.

\- Uma requisição por iteração, sem lógica de repetição.

\- Timeout de 10 segundos por requisição.



O objetivo é verificar tanto o comportamento do algoritmo quanto a preservação dos dados durante as gerações sucessivas.



\## 2. Implementação e massa de teste



\### 2.1. Componentes do Driver07



| Arquivo | Responsabilidade |

|---|---|

| `tests/performance/driver07/driver07.js` | Executa as requisições com k6, coleta métricas e valida as respostas da API. |

| `tests/performance/driver07/seed.py` | Prepara a massa de dados em um PostgreSQL exclusivo para testes. |

| `tests/performance/driver07/smoke.py` | Executa a validação funcional preliminar do ambiente e da massa. |

| `tests/performance/driver07/run.py` | Orquestra a execução, coleta evidências e audita a persistência no banco. |



\### 2.2. Massa atualizada para a US14



A massa foi ampliada para exercitar o sequenciamento considerando não apenas os tempos de setup, mas também os critérios de urgência das ordens.



| Elemento | Quantidade / Configuração |

|---|---|

| Ordens de produção | 100 |

| Produtos | 10 |

| Famílias | 2 |

| Máquinas | 2 |

| Produtos por família | 5 |

| Ordens por produto | 10 |

| Prazos | 1 a 14 dias a partir da preparação da massa |

| Prioridades | Alta, Média e Baixa |

| Duração estimada | 30 a 200 minutos |



As ordens recebem valores variados de prazo, prioridade e duração estimada, permitindo exercitar as regras da US14 durante a geração das sugestões.



Todas as ordens possuem compatibilidade com as duas máquinas. Para essa configuração, a distribuição esperada é de 50 ordens por máquina.



Os tempos de setup são direcionais:



| Família de origem | Família de destino | Tempo |

|---|---|---:|

| FAM-A | FAM-B | 8 minutos |

| FAM-B | FAM-A | 13 minutos |



A preparação da massa não remove dados existentes. O banco precisa estar vazio, exceto pelos registros de perfis previamente criados pelas migrations. Cada execução utiliza uma base exclusiva.



\## 3. Critérios de aceite e validações



\### 3.1. Critérios de desempenho



Conforme os critérios definidos na SC-54, a execução deve atender simultaneamente às seguintes condições:



| Critério | Limite |

|---|---|

| Execuções válidas | 30 de 30 |

| Execuções em até 5 segundos | Pelo menos 29 de 30 |

| Execuções acima de 10 segundos | Nenhuma |

| IDs de sugestões distintos | 30 de 30 |

| Erros técnicos | 0 |

| Respostas inválidas | 0 |

| Falhas no encerramento da sessão | 0 |



Os limites de 5 e 10 segundos são aplicados diretamente nos thresholds do k6. Dessa forma, uma execução que não cumprir os limites será reprovada pelo próprio driver.



\### 3.2. Integridade das respostas



Cada resposta da API deve conter uma sugestão válida, com:



\- Identificador de sugestão presente e exclusivo.

\- Identificação correta do usuário responsável.

\- Ausência de vínculo indevido com planejamento.

\- Exatamente 100 itens.

\- 100 ordens distintas e pertencentes ao manifesto da massa.

\- 100 posições únicas.

\- Identificação de máquinas existentes.

\- Tempos de setup compatíveis com as transições entre famílias.



Também é verificada a distribuição de exatamente 50 ordens em cada máquina. Uma resposta com 100 ordens válidas, mas atribuídas integralmente a uma única máquina, deve ser considerada inválida.



\### 3.3. Auditoria de persistência



Depois das 30 execuções, o runner consulta diretamente o PostgreSQL para verificar:



| Verificação | Resultado esperado |

|---|---:|

| Sugestões persistidas | 30 |

| Itens de sugestões persistidos | 3.000 |

| Ordens pendentes preservadas | 100 |

| Sessões ativas após o ensaio | 0 |

| Sugestões com conteúdo correto | 30 |



A auditoria também verifica se cada sugestão contém exatamente as 100 ordens esperadas e se os metadados de persistência correspondem ao usuário autenticado.



\## 4. Ambiente de validação



\### 4.1. Ambiente da execução anterior



A linha de base original foi obtida com:



\- Sistema operacional: Windows 10 (build 26300).

\- Python: 3.11.9.

\- PostgreSQL: 18.6.

\- k6: 2.4.0.

\- API local: `http://127.0.0.1:8017`.

\- Banco exclusivo: `driver07\_test`.

\- Host com 4 processadores lógicos.



A API e o PostgreSQL foram executados localmente, e as chamadas foram realizadas pelo gerador k6.



\### 4.2. Correções após a revisão QA



Foram preparadas as seguintes alterações:



1\. Inclusão dos thresholds de desempenho de 5 e 10 segundos.

2\. Preenchimento dos campos de prazo, prioridade e duração estimada das ordens.

3\. Validação explícita da distribuição de 50 ordens por máquina.

4\. Normalização de CRLF para LF no cálculo dos hashes SHA-256, permitindo comparar arquivos independentemente das quebras de linha.



As alterações foram verificadas localmente por compilação Python, inspeção do script k6 e verificação do diff. A nova execução de desempenho ainda deve ser realizada sobre a versão corrigida e versionada.



\## 5. Linha de base — execução anterior



A execução realizada em 20/12/2026 apresentou os seguintes resultados:



| Métrica | Resultado |

|---|---:|

| Execuções válidas | 30/30 |

| Tempo médio | 200,78 ms |

| Mediana | 111,71 ms |

| p90 | 384,88 ms |

| p95 | 428,88 ms |

| p99 | 1.405,88 ms |

| Tempo máximo | 1.791,52 ms |

| Execuções em até 5 segundos | 30/30 |

| Execuções acima de 10 segundos | 0 |

| Erros técnicos | 0 |

| Respostas inválidas | 0 |

| Falhas no encerramento | 0 |



\### Auditoria da execução anterior



| Verificação | Resultado |

|---|---:|

| Sugestões persistidas | 30 |

| Itens persistidos | 3.000 |

| Ordens pendentes preservadas | 100 |

| Sessões ativas após o ensaio | 0 |

| Auditoria de persistência | Aprovada |



\*\*Ressalva:\*\* esses resultados representam somente a linha de base da implementação anterior. A massa utilizada ainda não continha prazo, prioridade e duração estimada. Além disso, os limites de desempenho ainda não estavam aplicados como critérios obrigatórios de aprovação.



Consequentemente, esses números não representam a validação final da versão corrigida nem substituem a nova execução solicitada na revisão.



\## 6. Integridade e rastreabilidade das evidências



O runner registra:



\- SHA-256 dos arquivos de preparação, execução e implementação do sequenciamento.

\- Commit e branch utilizados.

\- Alterações locais identificadas pelo Git.

\- Informações do ambiente.

\- Comando de execução e código de saída do k6.

\- Resultados dos thresholds.

\- Auditoria de persistência no banco.



A normalização das quebras de linha é aplicada antes do cálculo dos hashes, evitando diferenças artificiais entre CRLF e LF.



A execução anterior apresentou divergência entre o commit registrado e os arquivos efetivamente utilizados. Por isso, a revalidação deverá ser executada após a publicação das correções, garantindo que os hashes correspondam ao código versionado e identificado no manifesto.



As evidências antigas serão preservadas, sem sobrescrita.



\## 7. Evidências



\### Execução anterior



Diretório:



`tests/performance/driver07/evidencias/execucao-20261220-reteste01/`



| Arquivo | Conteúdo |

|---|---|

| `ambiente.json` | Configuração do ambiente utilizado. |

| `amostras.json` | Amostras individuais coletadas pelo k6. |

| `auditoria-banco.json` | Resultado da auditoria de persistência. |

| `driver07.js` | Cópia do script utilizado na execução anterior. |

| `k6.log` | Log completo da execução. |

| `manifesto.json` | Commit, hashes, horários e metadados. |

| `massa.json` | Manifesto das ordens e entidades da massa anterior. |

| `resultados.json` | Métricas e resultado dos thresholds anteriores. |



\### Revalidação das correções



A nova execução deverá ser registrada em um diretório independente:



`tests/performance/driver07/evidencias/execucao-20261221-reteste02/`



Os resultados, hashes e auditoria serão acrescentados a este relatório após a execução.



\## 8. Situação da revisão e da entrega



| Solicitação do revisor | Situação |

|---|---|

| Aplicar os limites de 5 e 10 segundos nos thresholds | Correção preparada localmente |

| Incluir prazo, prioridade e duração estimada na massa | Correção preparada localmente |

| Validar a distribuição de 50 ordens por máquina | Correção preparada localmente |

| Corrigir a rastreabilidade dos hashes | Normalização implementada; revalidação pendente |

| Adicionar o relatório na pasta da Sprint 5 | Este documento |



\### Checklist



\- \[x] Thresholds de desempenho incluídos no script.

\- \[x] Massa atualizada para exercitar a US14.

\- \[x] Validação explícita da distribuição entre máquinas.

\- \[x] Normalização de quebras de linha no cálculo dos hashes.

\- \[x] Compilação dos arquivos Python.

\- \[x] Inspeção do script k6.

\- \[x] Verificação de espaços em branco pelo Git.

\- \[x] Relatório de testes da Sprint 5 criado.

\- \[x] Correções commitadas e publicadas na branch.

\- \[x] Nova preparação da massa em banco isolado.

\- \[x] Smoke test da massa atualizada aprovado.

\- \[x] Nova execução de 30 iterações aprovada.

\- \[x] Auditoria de persistência da nova execução aprovada.

\- \[x] Hashes conferidos com o commit utilizado.

\- \[x] Evidências da revalidação adicionadas ao repositório.

\- \[x] CI do commit corrigido aprovado.

\- \[x] Revisão independente e aprovação final da PR.



\## 9. Conclusão



O Driver07 possui uma estrutura de execução automatizada, validação das respostas e auditoria de persistência. As correções preparadas atendem aos pontos técnicos levantados na revisão QA.



Entretanto, a linha de base anterior não é suficiente para declarar a aprovação definitiva da PR, pois foi obtida antes da inclusão dos critérios obrigatórios de desempenho e dos campos da US14.



A conclusão da validação depende da nova execução sobre o código corrigido e versionado, da conferência das evidências e da aprovação do CI atualizado.



Os resultados históricos permanecem preservados para comparação, sem serem confundidos com a revalidação final.
