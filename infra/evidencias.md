# Evidências do deploy distribuído do DistriSchool

A homologação foi implantada manualmente na AWS e acessada pelo frontend na Vercel. Os testes de rede confirmaram o acesso privado ao PostgreSQL e ao RabbitMQ, e o Caddy bloqueou o Actuator pela URL pública. O registro de 29 de novembro de 2026 reúne a configuração dos servidores, o fluxo de CI/CD e as evidências do monitoramento. [Teste de carga com k6](teste_carga.md) · [Teste de Circuit Breaker](circuitbreaker.md)

## Arquitetura e configuração dos servidores

| Nó | Configuração | Serviço e acesso |
| --- | --- | --- |
| Frontend | Vercel com raiz `frontend` e branch de produção `main` | `VITE_API_URL=https://diszcademy.duckdns.org`. A origem HTTPS de produção da Vercel está em `APP_ALLOWED_ORIGINS` na EC2 de Aplicação. |
| EC2 de Aplicação | Ubuntu Server 24.04 LTS, `t3.small`, 2 vCPUs e 2 GiB de RAM. A nova instância tem IPv4 privado `172.31.22.240`. | Caddy em `80/443`, sete JVMs em `8080–8086` e Node Exporter em `9100`. O Prometheus coleta pela rede privada. O DuckDNS aponta para o IPv4 público da nova EC2. |
| EC2 de Dados | Ubuntu Server 24.04 LTS, IPv4 privado `172.31.28.100` e swap de 2 GiB ativo com entrada no `fstab`. | PostgreSQL 15 em `5432`, RabbitMQ em `5672` e métricas em `15692`, Node Exporter em `9100`. Prometheus e Grafana acessíveis no loopback em `9090` e `3001`. |

O Caddy encaminha `/api/*` ao gateway e responde `403` a `/actuator` e seus subcaminhos. O Security Group de Dados permite `5432` e `5672` a partir do grupo da Aplicação. O teste via Windows no IPv4 público de Dados retornou SSH `22` acessível e `5432` e `5672` inacessíveis. O teste na EC2 de Aplicação confirmou conexão TCP ao IPv4 privado de Dados em ambas as portas. [Compose da aplicação](deploy/docker-compose.app.yml) · [Compose de Dados](deploy/docker-compose.data.yml) · [Caddyfile](deploy/Caddyfile)

| Ambiente | Branch e tag | Banco acadêmico | Banco Auth |
| --- | --- | --- | --- |
| Desenvolvimento | `dev` e `:dev` | `distrischool_dev` | `auth_dev` |
| Homologação | `main` e `:homolog` | `distrischool_db` | `auth_db` |

A consulta ao catálogo do PostgreSQL retornou os quatro bancos. `admin` é dono dos bancos acadêmicos e `auth_user` é dono dos bancos de autenticação. O Compose usa `infra/deploy/.env.data` na EC2 de Dados e `infra/deploy/.env.dev` ou `infra/deploy/.env.homolog` na EC2 de Aplicação. Os valores são preenchidos nos servidores a partir dos modelos. [Script de inicialização do PostgreSQL](deploy/postgres-init/init-databases.sh) · [Modelo da aplicação](deploy/.env.app.example) · [Modelo de Dados](deploy/.env.data.example)

## Implantação manual e incidentes

Os servidores usam Docker e Compose V2. Cada EC2 tem uma chave de deploy somente leitura para buscar `BiancaHCastro/DistriAcademic` em `~/distrischool`. A aplicação usa imagens públicas do GHCR em `ghcr.io/biancahcastro/distrischool-<serviço>:<tag>`. A primeira tentativa de download falhou com `unauthorized` e prosseguiu após o ajuste de visibilidade dos pacotes.

- **PostgreSQL.** O Auth recebeu `28P01` para `auth_user`. A senha configurada na EC2 de Dados funcionou via TCP. As senhas carregadas nas duas EC2s eram diferentes. Depois de corrigir a configuração da aplicação, o Auth conectou ao banco `auth_db`.
- **Memória.** A `t3.micro` apresentou paginação intensa. A aplicação foi migrada para uma `t3.small` e iniciada em sequência. Falhas de `OutOfMemoryError: Metaspace` apareceram em chamadas reais mesmo com os health checks em `UP`. A homologação recebeu `192m` de Metaspace para o Auth e os serviços acadêmicos. O ajuste local no Compose preserva `96m` para o gateway e o heap máximo de `128m` para as JVMs.
- **Validação funcional.** As portas `8080–8086` retornaram `UP` e HTTP 200 simultaneamente. O Node Exporter retornou HTTP 200 em `/metrics`. A URL pública retornou HTTP 403 para `/actuator/health`, e o login foi efetuado pelo frontend na Vercel. A listagem de Turmas e Matrículas usa o mesmo `turma-service`.

### Amostra de recursos na aplicação

Na amostra de 40 segundos iniciada em `23:26:14 UTC`, a aplicação tinha `1,9 GiB` de RAM visível no Ubuntu, `155 MiB` disponíveis e `1,3 GiB` de `3 GiB` de swap em uso. Às `23:26:22 UTC`, o `vmstat` registrou `si=23020`, `so=16000` e `wa=73%`. No fim da amostra, o `wa` retornou a `0%`. O painel voltou a responder durante a navegação manual usada nessa medição.

## Fluxo de CI e CD por SSH

O workflow executa os testes dos sete serviços em pull requests e pushes. Em pushes, publica as imagens no GHCR após os testes. O job `deploy-dev` atualiza a aplicação usando `.env.dev`. O job `deploy-homolog` atualiza a pilha de Dados e aguarda sua prontidão antes de atualizar a aplicação usando `.env.homolog`. [Workflow](../.github/workflows/ci-cd.yml)

| Secret do GitHub Actions | Finalidade |
| --- | --- |
| `EC2_APP_HOST` | Host SSH da EC2 de Aplicação. O domínio `diszcademy.duckdns.org` aponta para essa instância. |
| `EC2_DATA_HOST` | Host SSH da EC2 de Dados, usado em `homolog`. |
| `EC2_SSH_KEY` | Chave privada autorizada para o acesso do workflow por SSH. |
| `EC2_KNOWN_HOSTS` | Secret opcional com as entradas esperadas de identificação SSH dos servidores. |

O ajuste do deploy está na branch `dev` local. A simulação confirmou o início sequencial das JVMs, a preservação da pilha quando o download falha e a retenção do Caddy parado quando uma JVM não fica saudável. O SSH manual na EC2 de Dados foi validado com a regra `My IP`. [Script de deploy](deploy/deploy-app.sh)

| Evidência de integração e entrega | Resultado registrado |
| --- | --- |
| Imagens de homologação no GHCR | Visibilidade corrigida e download confirmado durante o deploy manual. |
| Sequência de deploy | Validada em simulação local. |
| Execução real de `deploy-dev` | Sem execução registrada. |
| Execução real de `deploy-homolog` | Sem execução registrada. |

### Capturas do GitHub Actions e das instâncias

> Espaço para a captura de `deploy-dev` com branch, commit e status do job.

> Espaço para a captura de `deploy-homolog` com o status de Dados e Aplicação.

> Espaço para as capturas de tipo, armazenamento e Security Groups das duas EC2s.

## Coleta no Prometheus e no Grafana

O Prometheus coleta a cada 30 segundos. Na EC2 de Dados, o arquivo carregado foi atualizado para usar `172.31.22.240`, o IPv4 privado da nova EC2 de Aplicação. Após a recarga, `/api/v1/targets` confirmou **10/10 alvos `up`**, incluindo os sete serviços Java, os dois Node Exporters e o RabbitMQ. O Compose limita a retenção a 24 horas ou 256 MB.

| Conjunto | Alvos | Resultado |
| --- | --- | --- |
| Spring Boot | Sete serviços em `/actuator/prometheus` nas portas `8080–8086` | 7 de 7 `up` |
| Node Exporter | Aplicação e Dados na porta `9100` | 2 de 2 `up` |
| RabbitMQ | `rabbitmq:15692` na rede da EC2 de Dados | 1 de 1 `up` |

O login no Grafana foi confirmado por túnel SSH para `127.0.0.1:3001` na EC2 de Dados. Os dashboards do projeto são **Infraestrutura & Containers** (`distrischool-infra`) e **Spring Boot & Circuit Breakers** (`distrischool-spring`). [Template do Prometheus](monitoring/prometheus.yml.template) · [Dashboards provisionados](monitoring/grafana/provisioning/dashboards/json)

A execução de carga em `dev` de 30 de novembro de 2026 atingiu 25 usuários virtuais e aprovou os dois thresholds. Os percentis e a taxa de falhas estão no relatório, junto com os gráficos gerados a partir do resumo do k6. [Resultados da execução](teste_carga.md#resultados-do-k6-em-dev)

### Capturas da linha de base

#### Alvos do Prometheus

Os contadores do Prometheus mostram **7/7** serviços Spring Boot, **2/2** Node Exporters e **1/1** RabbitMQ em `UP`.

![Alvos do Prometheus agrupados por Spring Boot, Node Exporter e RabbitMQ](evidencias/linha-base/prometheus-target.png)

#### CPU por EC2

No recorte mais amplo, a aplicação apresentou um pico inicial próximo de 55%. No recorte mais curto, a CPU ficou perto de 1% a 2% na aplicação e de 6% a 8% na EC2 de Dados.

![CPU das duas EC2s no intervalo mais amplo](evidencias/linha-base/2grafana_cpu.png)

![CPU das duas EC2s no intervalo mais curto](evidencias/linha-base/grafana_cpu.png)

#### Memória usada por EC2

A memória usada na aplicação permaneceu acima de 90% nos dois recortes. A EC2 de Dados variou entre aproximadamente 60% e 76% no recorte mais amplo.

![Memória usada nas duas EC2s no intervalo mais amplo](evidencias/linha-base/2grafana_ram.png)

![Memória usada nas duas EC2s no intervalo mais curto](evidencias/linha-base/grafana_ram.png)

#### Heap usado pelas JVMs

O painel apresenta as sete JVMs. O heap usado ficou aproximadamente entre 28 MiB e 84 MiB no recorte capturado.

![Séries de heap usado pelos sete serviços Java](evidencias/linha-base/heap_jvm.png)
