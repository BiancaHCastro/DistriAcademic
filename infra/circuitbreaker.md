# Resultados do teste de Circuit Breaker do DistriSchool

## Eventos observados em homologação

O gateway registrou os seguintes eventos enquanto o `aluno-service` apresentava `OutOfMemoryError: Metaspace` ao processar a listagem de alunos.

| Evento | Resultado observado |
| --- | --- |
| `ERROR` | O gateway registrou Serviço indisponível. |
| `FAILURE_RATE_EXCEEDED` | A taxa de falhas atingiu o limiar do circuito. |
| `CLOSED → OPEN` | O circuito do `aluno-service` abriu. |
| `NOT_PERMITTED` | O gateway bloqueou uma chamada enquanto o circuito estava aberto. |
| `OPEN → HALF_OPEN` | O gateway voltou a admitir chamadas de tentativa. |
| `ERROR` após `HALF_OPEN` | Uma chamada de tentativa também falhou. |

Após o aumento do Metaspace para 192 MiB, `GET /api/students` pelo gateway retornou HTTP 200 em 0,03 s. O trecho de eventos coletado termina com a falha após `HALF_OPEN`. [Configuração do Circuit Breaker](../backend/api-gateway/src/main/resources/application-resilience.properties)

## Resultados do teste controlado em dev

A validação local com respostas simuladas confirmou as consultas paralelas e a contagem de recuperação de HTTP 503 para HTTP 200. A execução controlada do `nota-service` na EC2 ainda está sem resultado registrado. [Script do k6](../tests/performance/circuit-breaker-test.js)

| Medida | Resultado da execução |
| --- | --- |
| Data e intervalo em UTC, branch e commit | A preencher |
| Horários da parada e da retomada de Nota | A preencher |
| Respostas HTTP 200 de Turmas durante a ocorrência | A preencher |
| Primeiro HTTP 503 e retorno a HTTP 200 em Notas | A preencher |
| Transições e horários registrados pelo Actuator | A preencher |

### Captura do k6

> Espaço para a saída das consultas a Turmas e Notas.

### Captura das transições no Actuator

> Espaço para os eventos do gateway com as transições e horários.

### Captura dos estados no Grafana

> Espaço para o gráfico de estados do circuito no intervalo do teste controlado.
