# Driver08 — Tempo de resposta da sequência aprovada

Roteiro preparado para Leonardo; QA executa e revisa antes da R3 e após alterações na consulta, paginação ou estrutura persistida. O aceite exige homologação com **2 vCPUs e 4 GB de RAM compartilhados entre API e PostgreSQL**, gerador em outra máquina na mesma rede, sem geração/replanejamento durante o ensaio. Preencha `ambiente.example.json` com a configuração efetiva e salve uma cópia nas evidências. Um teste local não certifica esse ambiente.

O [relatório de verificação local](../../../docs/releases/release3/sprint4/relatorio-driver08.md) contém resultados e evidências da execução inicial, com o aceite de homologação pendente.

## Consulta implementada

`GET /api/planejamentos/aprovacoes/{aprovacao_id}/itens?pagina=1&tamanho_pagina=50` exige sessão de Operador ou Planejador. A leitura usa a publicação persistida, sem executar sequenciamento. Conta os itens no banco e recupera no máximo 50 ordens com posição, código, máquina e estado atual, incluindo os horários de início e conclusão. A paginação usa `LIMIT/OFFSET` e a ordenação por posição; o índice composto já existe pela constraint `uq_item_aprovacao_posicao (aprovacao_id, posicao)`, criada na US17. Não é necessária nova migration.

O serviço carrega somente os campos utilizados na resposta e bloqueia carregamentos implícitos. São três consultas de leitura, além das duas consultas de sessão/perfil, independentemente das 10.000 ordens da base. O contrato da US18 permanece: um identificador de aprovação inexistente retorna `404` com `{"detail":"Planejamento aprovado não encontrado."}`. Esse identificador é o filtro do cenário de ausência; a resposta é válida para esse cenário. A lista de resumos vazia continua retornando `200` e `itens: []`.

## Preparação da massa

Use Python 3.11 com `backend/requirements.txt` e k6 instalado. Crie um PostgreSQL exclusivo e vazio chamado **driver08_test**, com uma conta autorizada a aplicar migrations. O preparador aplica as migrations, recusa dados preexistentes e não executa remoções.

Na raiz do repositório, no servidor de homologação:

```powershell
$env:DRIVER08_DATABASE_URL = 'postgresql+psycopg://<USUARIO>:<SENHA>@<HOST>:5432/driver08_test'
$env:DRIVER08_PASSWORD = '<SENHA-DAS-CONTAS-SINTETICAS>'
backend/.venv/Scripts/python.exe tests/performance/driver08/seed.py --out .tmp/driver08-massa/massa.json
```

O manifesto contém 30 contas de Operador, 10.000 ordens cadastradas e os dados esperados das 500 ordens de um planejamento manual aprovado. Os códigos estão em ordem decrescente para detectar ordenação indevida. As contas compartilham a senha sintética informada por variável de ambiente; a senha não é gravada no manifesto. O planejamento e sua aprovação são fixtures gravadas diretamente no banco, sem geração no ensaio. O preparador executa `ANALYZE` após inserir os dados.

Configure a API para esse banco usando `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT` e `DB_NAME=driver08_test`, aplique os limites compartilhados e inicie Uvicorn sem `--reload`. Registre o comando completo, a quantidade de workers, os limites e a versão do PostgreSQL em `ambiente.json`. Se usar HTTP, configure `COOKIE_SECURE=false`; para HTTPS, use `COOKIE_SECURE=true`.

Transfira o manifesto para a máquina geradora e configure nela a mesma senha sintética. Não execute Pytest nesse banco durante a carga: seus fixtures limpam tabelas. Os testes funcionais devem usar outro banco terminado em `_test`.

## Execução e extensão da medição

Na máquina geradora, com o repositório e suas dependências disponíveis:

```powershell
$env:DRIVER08_API = 'http://<SERVIDOR-HOMOLOGACAO>:8000'
$env:DRIVER08_MASSA = '<CAMINHO-ABSOLUTO>/massa.json'
$env:DRIVER08_PASSWORD = '<SENHA-DAS-CONTAS-SINTETICAS>'
backend/.venv/Scripts/python.exe tests/performance/driver08/run.py --out .tmp/driver08-homologacao --environment <CAMINHO>/ambiente.json
```

Use `--k6 <caminho-do-binario>` se necessário. O roteiro autentica as 30 contas antes da carga, com uma sessão por usuário virtual. Mantém 30 VUs durante **60 s de aquecimento + 300 s de medição**, alternando as dez páginas de 50 ordens e pausando 1 s depois de cada consulta. Usa o executor [constant-vus do k6](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-vus/). Login, aquecimento e ausência têm métricas separadas.

Se houver menos de 1.000 consultas válidas, o executor repete o ensaio completo com uma janela contínua maior, preservando a rodada anterior. O intervalo aumenta até atingir o mínimo ou o limite de 1.800 s de medição. As amostras de rodadas distintas **não são somadas** para obter o aceite. `--measurement-seconds` permite começar com uma janela maior e `--max-measurement-seconds` ajusta o limite de extensão. Ausência de progresso ou esgotamento do limite termina com falha e resultado incompleto.

Ao final da carga, após 15 s reservados para escoamento das requisições, o roteiro faz exatamente 100 consultas ao mesmo identificador sem aprovação. Cada resposta deve ter o `404` e a mensagem previstos, sem erros técnicos, e p95 ≤ 2.000 ms. A ausência é testada na mesma base e API, com um usuário autenticado e pausa de 1 s.

## Métricas e condições de aprovação

| Medida | Carga | Ausência |
| --- | --- | --- |
| p95 do tempo completo da consulta | ≤ 2.000 ms | ≤ 2.000 ms |
| p99 do tempo completo da consulta | ≤ 3.000 ms | Registrado |
| Erros técnicos / todas as solicitações medidas | ≤ 1% | 0% |
| Consultas válidas | ≥ 1.000 | Exatamente 100 |
| Respostas com status/conteúdo incorreto, excetuando erros técnicos | 0 | 0 |
| Duração sustentada com 30 VUs | ≥ 300 s, após 60 s de aquecimento | Não se aplica |

Cada tempo customizado `driver08_*_ms` usa o relógio do cliente em torno de `http.get`, desde a chamada até o corpo completo, incluindo conexão, recebimento e eventual timeout; o parsing e a conferência do JSON acontecem depois do cronômetro. A interface não participa. O timeout é 10 s. A medição inclui consultas iniciadas após o aquecimento e antes do final da janela, mesmo que terminem durante a graça de 15 s. Falhas também entram na distribuição de tempos.

Erros técnicos incluem falhas de transporte/timeouts, HTTP 408, HTTP 429 e HTTP 5xx. O denominador inclui **todas** as tentativas medidas, inclusive falhas. Uma resposta só aumenta `consultas_validas` após conferir status, identificador, página, total de 500, dez páginas, 50 itens, IDs, posições, códigos, máquina, estado e horários de cada ordem contra o manifesto. Respostas vazias, ordens trocadas, 401/403 e demais respostas inesperadas reprovam o conteúdo. Não use apenas `http_req_failed` para calcular a taxa do Driver08.

Os [thresholds do k6](https://grafana.com/docs/k6/latest/using-k6/thresholds/) fazem o processo retornar código diferente de zero quando uma meta falha. `atendeu_thresholds` indica apenas as condições automatizadas; QA também deve conferir o ambiente e a execução. Não equivale ao aceite da homologação por si só.

## Evidências e resultado

O diretório novo de saída guarda `manifesto.json` (horários em America/Sao_Paulo, SHA, alterações locais, versão do k6, comandos e códigos de saída), `ambiente.json`, `roteiro.js`, `massa.json` e uma pasta por tentativa com `resultados.json`, `amostras.json` e `k6.log`. O JSON de resultados contém p95, p99, quantidade válida, total de solicitações, taxa de erros, duração e métricas numéricas permitidas para auditoria. O stream `amostras.json` permite auditar as medições individuais. Anexe esses arquivos revisados ao registro de QA, sem variáveis de ambiente ou credenciais.

`handleSummary()` exporta somente campos permitidos, sem `setup_data`, cookies, cabeçalhos ou opções arbitrárias do k6. O arquivo e o stdout recebem o mesmo resumo seguro. O executor verifica os artefatos antes de aceitar a rodada; o CI também confere as evidências versionadas. A detecção de formatos de token é uma proteção adicional; a prevenção principal é a seleção explícita dos campos exportados. Para auditar uma pasta e um intervalo de commits:

```powershell
backend/.venv/Scripts/python.exe tests/performance/driver08/validate_evidence.py <PASTA-DE-EVIDENCIAS> --history-range origin/main..HEAD
```

Ao final normal da execução, `teardown()` faz logout das 30 sessões fora das métricas da carga. Falhas de encerramento reprovam o threshold `driver08_encerramento_falhas`. Se o processo for interrompido antes de concluir essa etapa, revogue as sessões no banco exclusivo antes de publicar evidências. Não use `--http-debug`, pois ele pode imprimir cabeçalhos de autenticação.

| Campo do aceite | Preenchimento por QA |
| --- | --- |
| Resultado obtido | p95, p99, taxa de erros, duração medida, solicitações totais e válidas por cenário |
| Atendeu? | Sim, Não ou Parcial, após conferir também ambiente e conteúdo |
| Evidência | Diretório/artefato com manifesto, resultados, amostras, logs, roteiro e ambiente efetivo |
| Revisão | Responsável e data; repetir antes da R3 e após mudanças na leitura/paginação/dados |

## Verificações funcionais

Na pasta `backend`, usando `TEST_DATABASE_URL` para outro PostgreSQL descartável terminado em `_test`:

```powershell
.venv/Scripts/python.exe -m pytest -q testes/integration/test_us18_sequencia_aprovada.py testes/integration/drivers/test_driver08_consulta_aprovada.py testes/unit/test_driver08_roteiro.py
```

Na raiz, execute a validação isolada da contabilidade do roteiro (Node.js, sem dependências):

```powershell
node tests/performance/driver08/test_driver08_script.cjs
```

Esses testes cobrem limite de materialização, número constante de consultas SQL, ordem das dez páginas na massa de 10.000 registros, ausência em 100 requisições e recusa de conteúdo inválido/falhas no roteiro. As metas quantitativas de latência são verificadas pelo ensaio k6.
