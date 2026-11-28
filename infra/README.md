# Implantação distribuída do DistriSchool

A topologia usa quatro EC2s Linux na mesma VPC e um projeto Vite na Vercel. Use IPs privados estáveis ou DNS privado para substituir os exemplos `ec2-*.internal` em `infra/deploy/.env`.

| Host | Componentes e portas |
| --- | --- |
| EC2 #1 Gateway | Caddy `80/443`, API Gateway `8080`, Node Exporter `9100` |
| EC2 #2 Auth | Auth `8081`, Node Exporter `9100` |
| EC2 #3 Acadêmicos | Aluno `8082`, Professor `8083`, Turma `8084`, Frequência `8085`, Nota `8086`, Node Exporter `9100` |
| EC2 #4 Dados | PostgreSQL acadêmico `5432`, PostgreSQL auth `5433`, RabbitMQ `5672`, métricas RabbitMQ `15692`, Node Exporter `9100` |
| EC2 dev | Pilha local do Compose da raiz. Node Exporter `9100` no IP privado quando monitorada |

## Imagens

Em uma máquina de build com Docker, configure `GITHUB_OWNER` em minúsculas e `IMAGE_TAG` em `infra/deploy/.env`. Use a mesma arquitetura das EC2s. Autentique essa máquina no GHCR com acesso de escrita, então execute na raiz do repositório.

```bash
services=(api-gateway auth-service aluno-service professor-service turma-service attendance-service nota-service)
docker compose --env-file infra/deploy/.env -f docker-compose.yml build "${services[@]}"
docker compose --env-file infra/deploy/.env -f docker-compose.yml push "${services[@]}"
```

Nas EC2s de aplicação, autentique o Docker no GHCR com acesso de leitura se as imagens forem privadas. Mantenha a mesma tag nas três EC2s de aplicação. [Autenticação e envio de imagens ao GHCR](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)

## Rede

Aponte o DNS de `PUBLIC_DOMAIN` para o endereço público da EC2 #1. No Security Group, permita `80/443` públicos nessa EC2. Para o tráfego privado, permita as portas abaixo a partir dos Security Groups dos hosts indicados.

| Destino | Portas | Origem |
| --- | --- | --- |
| Gateway | `8080` | Prometheus na EC2 #1 |
| Auth | `8081` | Gateway, serviços acadêmicos e Prometheus |
| Acadêmicos | `8082–8086` | Gateway e Prometheus |
| Dados | `5432` | Serviços acadêmicos |
| Dados | `5433` | Auth |
| Dados | `5672` | Auth e serviços acadêmicos |
| Dados | `15692` | Prometheus |
| Todas as EC2s | `9100` | Prometheus |

Caddy ativa HTTPS para `PUBLIC_DOMAIN`, encaminha `/api/*` ao Gateway e responde com HTTP 403 a `/actuator` e seus subcaminhos. O Prometheus coleta Actuator pelas portas privadas dos serviços.

## Inicialização

Na raiz do repositório de cada EC2, copie `infra/deploy/.env.example` para `infra/deploy/.env` e preencha as variáveis usadas pelo Compose daquele host. Proteja o arquivo com `chmod 600 infra/deploy/.env`. Reaproveite os nomes das variáveis da instalação existente. Nos dois bancos, preencha o usuário, o nome e a senha correspondentes aos dados que serão restaurados. Use o mesmo `JWT_SECRET` nas aplicações e a mesma `NOTIFICATION_LOOKUP_KEY` no Auth e nos serviços acadêmicos.

Suba as pilhas na ordem Dados, Auth, Acadêmicos e Gateway. Na primeira linha, escolha o sufixo do Compose para o host atual.

```bash
stack=data  # data, auth, academic ou gateway
docker compose --env-file infra/deploy/.env -f "infra/deploy/docker-compose.$stack.yml" config --quiet
docker compose --env-file infra/deploy/.env -f "infra/deploy/docker-compose.$stack.yml" up -d --wait
```

Se estiver migrando da EC2 única, restaure os backups dos dois bancos nos respectivos contêineres da EC2 #4 antes de subir Auth e Acadêmicos. Os volumes do Compose anterior ficam no host antigo. Confira também se há mensagens pendentes no RabbitMQ antes da troca.

Em execução direta na máquina de desenvolvimento, aponte `DB_HOST`, `AUTH_DB_HOST` e `RABBITMQ_HOST` para `localhost` quando as dependências estiverem acessíveis localmente. Ajuste as portas publicadas e as URLs dos serviços conforme o ambiente. Os padrões de DNS das aplicações continuam sendo os nomes do Compose local.

## Vercel

No projeto da Vercel, selecione `frontend` como **Root Directory** e Vite como framework. Configure `VITE_API_URL=https://<PUBLIC_DOMAIN>` no ambiente correspondente e execute o build. O cliente também aceita o formato anterior com `/api`. O `frontend/vercel.json` direciona as rotas da SPA para `/index.html` ao abrir ou recarregar um link direto. No Gateway, configure a variável obrigatória `APP_ALLOWED_ORIGINS` com a origem HTTPS exata da Vercel, sem barra final. Separe origens adicionais por vírgulas. [Configuração do Vite na Vercel](https://vercel.com/docs/frameworks/frontend/vite)

## Monitoramento

Na EC2 #1, copie `infra/monitoring/prometheus.yml.template` para `infra/monitoring/prometheus.yml` e substitua os cinco placeholders pelos IPs privados. Na EC2 dev, defina `NODE_EXPORTER_BIND_ADDRESS` com seu IP privado no `.env` da raiz e permita a porta `9100` a partir do Security Group do Prometheus. Se não houver EC2 dev, remova o bloco com `__EC2_DEV_PRIVATE_IP__` da cópia local.

Copie `infra/monitoring/.env.example` para `infra/monitoring/.env` e configure `GF_SECURITY_ADMIN_USER` e `GF_SECURITY_ADMIN_PASSWORD`. O cAdvisor coleta os contêineres da EC2 #1. Para Docker Engine 29 ou armazenamento de imagens via containerd, selecione uma versão compatível da imagem oficial em `CADVISOR_IMAGE`. [Imagens oficiais do cAdvisor](https://github.com/google/cadvisor/pkgs/container/cadvisor)

```bash
docker compose --env-file infra/monitoring/.env -f infra/monitoring/docker-compose.monitoring.yml up -d --wait
```

O Prometheus (`9090`), o Grafana (`3001`) e o cAdvisor (`8089`) escutam em loopback. Use um túnel SSH para acessar o Prometheus e o Grafana.

```bash
ssh -L 3001:127.0.0.1:3001 -L 9090:127.0.0.1:9090 usuario@host-gateway
```

Em `http://localhost:9090/targets`, verifique o scrape dos sete backends, dos Node Exporters das EC2s, do RabbitMQ e do cAdvisor. Em `http://localhost:3001`, abra a pasta **DistriSchool** para consultar **Infraestrutura & Containers** e **Spring Boot & Circuit Breakers**.
