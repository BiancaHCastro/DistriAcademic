import { check, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter } from 'k6/metrics';
import { autenticar, baseUrl, parametrosConsulta } from './distrischool.js';

export { gerarResumo as handleSummary } from './distrischool.js';

const rotas = [
  '/api/students',
  '/api/teachers',
  '/api/turmas',
  '/api/matriculas',
  '/api/academic/presencas',
  '/api/notas',
];
const respostas5xx = new Counter('respostas_5xx');

export const options = {
  discardResponseBodies: true,
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
  scenarios: {
    carga: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 10 },
        { duration: '30s', target: 25 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '5s',
      gracefulStop: '5s',
    },
  },
  thresholds: {
    'http_req_failed{scenario:carga}': ['rate<0.05'],
    'http_req_duration{scenario:carga}': ['p(95)<1500'],
  },
};

export const setup = autenticar;

export default function (sessao) {
  const rota = rotas[exec.scenario.iterationInTest % rotas.length];
  const resposta = http.get(`${baseUrl}${rota}`, parametrosConsulta(sessao, rota));

  check(resposta, { 'consulta retorna HTTP 200': (r) => r.status === 200 }, { rota });
  respostas5xx.add(resposta.status >= 500 && resposta.status < 600 ? 1 : 0, { rota });
  sleep(1);
}
