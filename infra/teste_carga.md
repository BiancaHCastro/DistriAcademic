# Resultados do teste de carga do DistriSchool

## Medição em homologação

Uma sondagem autenticada executou consultas individuais na EC2 de Aplicação. Quando o gateway retornou erro, a mesma rota foi consultada diretamente na porta do serviço. A medição foi feita por HTTP local na EC2. [Configuração da instância](evidencias.md#arquitetura-e-configuração-dos-servidores)

| Consulta | Pelo gateway | Direto no serviço |
| --- | --- | --- |
| Alunos | HTTP 503 em 1,39 s | HTTP 200 em 5,34 s |
| Professores | HTTP 503 em 1,23 s | Timeout com limite de 10 s |
| Turmas | HTTP 200 em 0,64 s | — |
| Matrículas | HTTP 200 em 0,05 s | — |
| Presenças | HTTP 503 em 1,24 s | Timeout com limite de 10 s |
| Notas | HTTP 503 em 1,22 s | HTTP 200 em 8,22 s |

Todos os sete health checks retornaram HTTP 200 nessa sondagem. Em uma amostra posterior de navegação, as telas voltaram a responder. A instância registrou 155 MiB de RAM disponível, 1,3 GiB de swap em uso e pico de 73% de espera por I/O, com retorno a 0% no fim da amostra. [Amostra de recursos](evidencias.md#amostra-de-recursos-na-aplicação)

## Resultados do k6 em dev

O teste de carga de **30 de novembro de 2026** terminou com **código 0** e aprovou os dois thresholds. O k6 executou 924 consultas autenticadas, das quais 918 retornaram HTTP 200 e seis retornaram `5xx`. A requisição de login elevou o total da execução a 925. [Resumo JSON](evidencias/carga/20261130T011949Z/k6-summary.json) · [Saída do terminal](evidencias/carga/20261130T011949Z/k6-terminal.txt) · [Registro da execução](evidencias/carga/20261130T011949Z/execucao.txt)

O Docker no Windows usou `grafana/k6:2.4.0` com commit do k6 `dd9395906d` e plataforma `linux/amd64`. [Script do k6](../tests/performance/load-test.js)

| Medida | Resultado da execução |
| --- | --- |
| Intervalo registrado em UTC | 01:19:57 a 01:21:30 de 30/11/2026 |
| Ambiente e commit da aplicação | `dev` confirmado. Commit da EC2 sem registro na execução. |
| Concorrência e duração | Pico de 25 usuários virtuais. Rampa programada de 90 s. |
| Volume de consultas | 924 consultas, a 10,06 por segundo |
| Latência das consultas | Média 128,65 ms, p50 123,99 ms, p95 146,80 ms e p99 188,01 ms |
| Resultado HTTP | 918 HTTP 200, equivalentes a 99,35%. Seis respostas `5xx`, equivalentes a 0,65%. |
| Threshold de falhas | Aprovado com 0,65% para limite abaixo de 5%. |
| Threshold de p95 | Aprovado com 146,80 ms para limite abaixo de 1.500 ms. |
| CPU, RAM, swap, I/O e heap durante o teste | Sem captura vinculada ao intervalo da carga. |

### Gráficos da execução do k6

![Percentis p50, p95 e p99 das consultas medidas pelo k6](evidencias/carga/20261130T011949Z/k6-latencia.png)

![Taxa observada de falhas comparada com o limite do teste](evidencias/carga/20261130T011949Z/k6-falhas.png)

### Capturas do Grafana

A linha de base de CPU, RAM e heap tem capturas registradas. O uso de swap consta na amostra de recursos da aplicação. [Capturas da linha de base](evidencias.md#capturas-da-linha-de-base) · [Amostra de recursos](evidencias.md#amostra-de-recursos-na-aplicação)

> Espaço para os gráficos de infraestrutura e Spring Boot no intervalo exato da execução de carga.
