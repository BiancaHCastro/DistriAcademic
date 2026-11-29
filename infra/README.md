# DistriSchool em duas EC2s

Aplique os composes em duas instâncias Linux na mesma VPC e publique o frontend na Vercel.

| Host | Componentes | Portas no host |
| --- | --- | --- |
| EC2 #1 Aplicação | Sete serviços Java, Caddy e Node Exporter | `80/443`, `8080–8086`, `9100` |
| EC2 #2 Dados | PostgreSQL 15, RabbitMQ, Prometheus, Grafana e Node Exporter | `5432`, `5672`, `15692`, `9100`, `9090` e `3001` |

## Capacidade e custo

Use `t3.micro` ou `t2.micro` conforme elegibilidade da conta e da região. Confira os créditos, os volumes EBS e o IPv4 público no Billing. O plano gratuito atual da AWS termina após seis meses ou quando os créditos acabam. Nas instâncias T3, use o modo **Standard** para evitar cobranças por créditos de CPU excedentes. [Free Tier do EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) · [Modos de créditos de CPU](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/burstable-performance-instances.html)

Dimensione estas instâncias de 1 GiB para demonstrações e tráfego leve. Cada JVM tem até 128 MiB de heap e usa memória adicional para metaspace e threads. Antes de subir os sete serviços, prepare 2 GiB de swap no volume da EC2 de Aplicação e confirme com `swapon --show`. Exemplo para uma máquina sem `/swapfile`:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
printf '/swapfile none swap sw 0 0\n' | sudo tee -a /etc/fstab
```

Acompanhe memória e swap no Grafana. O Compose limita cada pool JDBC a quatro conexões e o Prometheus retém até 24 horas de métricas, com limite de 256 MB para os blocos.

## Rede

Aponte `PUBLIC_DOMAIN` para a EC2 de Aplicação. No Security Group da Aplicação, permita `80/443` públicos e `8080–8086` e `9100` somente a partir do Security Group de Dados. No de Dados, permita `5432` e `5672` somente a partir do Security Group de Aplicação. O Prometheus coleta `15692` e `9100` na própria rede Docker da EC2 de Dados. Grafana e Prometheus escutam em loopback no host de Dados.

Caddy termina HTTPS, encaminha `/api/*` ao Gateway e responde `403` para `/actuator` e seus subcaminhos. Os serviços se chamam por nome na rede Docker. Para administração por SSH, use uma origem autorizada no Security Group.

## Dados

Na raiz do repositório da EC2 de Dados, copie `infra/deploy/.env.data.example` para `infra/deploy/.env.data` e preencha as senhas. Mantenha `POSTGRES_USER` e `AUTH_POSTGRES_USER` distintos. A topologia consolidada usa `admin` para os bancos acadêmicos e `auth_user` para os bancos de autenticação. Copie o template do Prometheus e substitua o placeholder pelo IP privado real da EC2 de Aplicação.

```bash
cp infra/monitoring/prometheus.yml.template infra/monitoring/prometheus.yml
chmod 600 infra/deploy/.env.data
docker compose --env-file infra/deploy/.env.data -f infra/deploy/docker-compose.data.yml config --quiet
docker compose --env-file infra/deploy/.env.data -f infra/deploy/docker-compose.data.yml up -d --wait
```

O PostgreSQL inicializa `distrischool_db`, `distrischool_dev`, `auth_db` e `auth_dev` no primeiro uso do volume. Para migração, faça backups lógicos dos bancos anteriores e restaure cada um no banco correspondente antes de iniciar a Aplicação. Restaure os dados do Auth como o novo papel de autenticação, usando `pg_restore --no-owner --no-acl` para um backup em formato customizado. Preserve os volumes antigos até verificar a restauração. Se reutilizar o host anterior, libere as portas ocupadas pelas pilhas antigas após o backup. A imagem executa o script de inicialização automaticamente com o diretório de dados vazio. [Inicialização da imagem oficial do PostgreSQL](https://github.com/docker-library/docs/blob/master/postgres/README.md#initialization-scripts)

## Aplicação

Na EC2 de Aplicação, copie `infra/deploy/.env.app.example` para `infra/deploy/.env.app`, informe os IPs privados, o namespace em minúsculas do GHCR e as credenciais correspondentes à EC2 de Dados. Use o mesmo usuário e vhost do RabbitMQ. Caso reaproveite o volume do RabbitMQ e troque o vhost, crie-o e conceda permissão ao usuário do broker antes de subir a Aplicação.

```bash
chmod 600 infra/deploy/.env.app
docker compose --env-file infra/deploy/.env.app -f infra/deploy/docker-compose.app.yml config --quiet
docker compose --env-file infra/deploy/.env.app -f infra/deploy/docker-compose.app.yml pull
docker compose --env-file infra/deploy/.env.app -f infra/deploy/docker-compose.app.yml up -d
```

Para usar as imagens privadas, autentique o Docker da Aplicação no GHCR com acesso de leitura. Para o deploy do GitHub Actions, use `infra/deploy/.env.app.example` como base para `infra/deploy/.env.dev` e `infra/deploy/.env.homolog` na EC2 de Aplicação. Em dev, configure `DB_NAME=distrischool_dev` e `AUTH_DB_NAME=auth_dev`. Em homolog, use `DB_NAME=distrischool_db` e `AUTH_DB_NAME=auth_db`. Use o mesmo projeto Compose nos dois arquivos, pois os ambientes compartilham a EC2 e as portas.

O workflow publica a tag `dev` na branch `dev` e `homolog` na branch `main`. Ambos usam o secret `EC2_APP_HOST` e o checkout em `~/distrischool`. O deploy de homologação usa também `EC2_DATA_HOST` e aguarda a pilha de Dados, configurada por `infra/deploy/.env.data`, antes de atualizar a Aplicação.

Os fallbacks de host nos arquivos Spring usam os nomes DNS do Compose. Para rodar o Java diretamente fora do Docker com as dependências locais, informe `DB_HOST=localhost`, `AUTH_DB_HOST=localhost` e `RABBITMQ_HOST=localhost` e ajuste as portas publicadas. Os nomes legados `POSTGRES_DB` e `AUTH_POSTGRES_DB` continuam aceitos como fallback.

## Vercel e monitoramento

Configure `frontend` como **Root Directory** na Vercel e `VITE_API_URL=https://<PUBLIC_DOMAIN>`. Preencha `APP_ALLOWED_ORIGINS` com as origens HTTPS exatas da Vercel, separadas por vírgula. O rewrite da SPA fica em `frontend/vercel.json`. [Vite na Vercel](https://vercel.com/docs/frameworks/frontend/vite)

Use um túnel SSH para a EC2 de Dados para acessar o Grafana e o Prometheus.

```bash
ssh -L 3001:127.0.0.1:3001 -L 9090:127.0.0.1:9090 ubuntu@host-dados
```

Verifique os alvos em `http://localhost:9090/targets`. Em `http://localhost:3001`, abra a pasta **DistriSchool** para consultar os dashboards de infraestrutura e de Spring Boot e circuit breakers.
