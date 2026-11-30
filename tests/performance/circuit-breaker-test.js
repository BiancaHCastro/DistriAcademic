import { sleep } from 'k6';
import http from 'k6/http';
import { Counter, Rate } from 'k6/metrics';
import { autenticar, baseUrl, parametrosConsulta } from './distrischool.js';

export { gerarResumo as handleSummary } from './distrischool.js';

const alunoId = __ENV.DISTRISCHOOL_ALUNO_ID || '1';
const rotaTurmas = '/api/turmas';
const rotaNotas = '/api/notas/aluno/:id/situacao';
const statusEsperadosNotas = http.expectedStatuses(200, 503);

const turmasHttp200 = new Rate('turmas_http_200');
const notasHttp503 = new Counter('notas_http_503');
const notasStatusInesperado = new Rate('notas_status_inesperado');
const notasRecuperacoes = new Counter('notas_recuperacoes');

let ultimoStatusTurmas;
let ultimoStatusNotas;
let notasIndisponiveis = false;

export const options = {
  discardResponseBodies: true,
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
  scenarios: {
    circuitbreaker: {
      executor: 'constant-vus',
      vus: 1,
      duration: __ENV.DISTRISCHOOL_CB_DURATION || '8m',
      gracefulStop: '10s',
    },
  },
  thresholds: {
    turmas_http_200: ['rate>0.95'],
    notas_status_inesperado: ['rate<0.05'],
    notas_http_503: ['count>0'],
    notas_recuperacoes: ['count>0'],
  },
};

function consultarEmParalelo(sessao) {
  return http.batch({
    turmas: {
      method: 'GET',
      url: `${baseUrl}${rotaTurmas}`,
      params: parametrosConsulta(sessao, rotaTurmas),
    },
    notas: {
      method: 'GET',
      url: `${baseUrl}/api/notas/aluno/${alunoId}/situacao`,
      params: {
        ...parametrosConsulta(sessao, rotaNotas),
        responseCallback: statusEsperadosNotas,
      },
    },
  });
}

export function setup() {
  if (!/^[1-9]\d*$/.test(alunoId)) {
    throw new Error('DISTRISCHOOL_ALUNO_ID deve ser um número inteiro positivo.');
  }

  const sessao = autenticar();
  const { turmas, notas } = consultarEmParalelo(sessao);
  if (turmas.status !== 200 || notas.status !== 200) {
    throw new Error(`Linha de base indisponível. Turmas HTTP ${turmas.status}, Notas HTTP ${notas.status}.`);
  }
  console.log('Linha de base confirmada. Turmas HTTP 200, Notas HTTP 200.');
  return sessao;
}

export default function (sessao) {
  const { turmas, notas } = consultarEmParalelo(sessao);
  turmasHttp200.add(turmas.status === 200);
  notasStatusInesperado.add(notas.status !== 200 && notas.status !== 503);
  notasHttp503.add(notas.status === 503 ? 1 : 0);

  const recuperou = notasIndisponiveis && notas.status === 200;
  notasRecuperacoes.add(recuperou ? 1 : 0);
  if (notas.status === 503 || notas.status === 200) {
    notasIndisponiveis = notas.status === 503;
  }

  if (turmas.status !== ultimoStatusTurmas) {
    console.log(`Turmas HTTP ${turmas.status}`);
    ultimoStatusTurmas = turmas.status;
  }
  if (notas.status !== ultimoStatusNotas) {
    console.log(`Notas HTTP ${notas.status}`);
    ultimoStatusNotas = notas.status;
  }
  sleep(1);
}
