import http from 'k6/http';

export const baseUrl = (__ENV.DISTRISCHOOL_BASE_URL || '').trim().replace(/\/+$/, '');
const somente200 = http.expectedStatuses(200);

export function autenticar() {
  const email = (__ENV.DISTRISCHOOL_EMAIL || '').trim();
  const password = __ENV.DISTRISCHOOL_PASSWORD;

  if (!/^https:\/\/[^/?#@\s]+$/i.test(baseUrl)) {
    throw new Error('Defina DISTRISCHOOL_BASE_URL com a origem HTTPS da API, sem /api.');
  }
  if (!email || !password) {
    throw new Error('Defina DISTRISCHOOL_EMAIL e DISTRISCHOOL_PASSWORD para a conta de dev.');
  }

  const resposta = http.post(`${baseUrl}/api/auth/login`, JSON.stringify({ email, password }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'POST /api/auth/login' },
    timeout: '10s',
    redirects: 0,
    responseType: 'text',
    responseCallback: somente200,
  });
  if (resposta.status !== 200) {
    throw new Error(`Login falhou com HTTP ${resposta.status}. Confira o acesso ao ambiente dev.`);
  }

  const token = resposta.json('token');
  if (typeof token !== 'string' || !token) {
    throw new Error('A resposta do login não trouxe o token esperado.');
  }
  return { token };
}

export function parametrosConsulta(sessao, rota) {
  return {
    headers: { Authorization: `Bearer ${sessao.token}`, Accept: 'application/json' },
    tags: { name: `GET ${rota}` },
    timeout: '5s',
    redirects: 0,
    responseCallback: somente200,
  };
}

export function gerarResumo(data) {
  const { metrics, root_group, state } = data;
  const metricasPrincipais = new Set(['http_reqs', 'http_req_duration', 'http_req_failed', 'checks', 'iterations', 'vus_max']);
  const linhas = ['Resumo do k6'];

  for (const [nome, metrica] of Object.entries(metrics)) {
    if (!metricasPrincipais.has(nome) && !metrica.thresholds && nome !== 'respostas_5xx') {
      continue;
    }
    const valores = Object.entries(metrica.values).map(([chave, valor]) => {
      const numero = chave === 'rate' && metrica.type === 'rate' ? `${(valor * 100).toFixed(2)}%` : valor.toFixed(2);
      return `${chave}=${numero}`;
    });
    linhas.push(`${nome}: ${valores.join(' ')}`);
    for (const [limite, estado] of Object.entries(metrica.thresholds || {})) {
      linhas.push(`  ${limite} ${estado.ok ? 'aprovado' : 'violado'}`);
    }
  }

  const saida = { stdout: `${linhas.join('\n')}\n` };
  const arquivo = __ENV.DISTRISCHOOL_K6_SUMMARY;
  if (arquivo) {
    saida[arquivo] = `${JSON.stringify({ metrics, root_group, state }, null, 2)}\n`;
  }
  return saida;
}
