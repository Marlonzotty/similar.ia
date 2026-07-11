type CounterKey =
  | "http.requests.total"
  | "search.executed"
  | "search.zero_results"
  | "auth.login.success"
  | "auth.login.failed"
  | "auth.logout"
  | "legal_topics.generated"
  | "agent.fallback.used";

type HttpMetric = {
  method: string;
  route: string;
  statusCode: number;
  durationMs: number;
};

const counters = new Map<CounterKey, number>();
const httpRequests: HttpMetric[] = [];
const MAX_HTTP_SAMPLES = 200;

function setCounter(key: CounterKey, nextValue: number) {
  counters.set(key, nextValue);
}

export function incrementMetric(key: CounterKey, amount = 1) {
  setCounter(key, (counters.get(key) ?? 0) + amount);
}

export function recordHttpRequest(metric: HttpMetric) {
  incrementMetric("http.requests.total");
  httpRequests.unshift(metric);

  if (httpRequests.length > MAX_HTTP_SAMPLES) {
    httpRequests.length = MAX_HTTP_SAMPLES;
  }
}

function summarizeHttpMetrics() {
  const total = httpRequests.length;
  const avgDurationMs =
    total === 0 ? 0 : Number((httpRequests.reduce((sum, item) => sum + item.durationMs, 0) / total).toFixed(2));

  const byRoute: Record<string, number> = {};

  for (const request of httpRequests) {
    const key = `${request.method} ${request.route}`;
    byRoute[key] = (byRoute[key] ?? 0) + 1;
  }

  return {
    sampleSize: total,
    avgDurationMs,
    byRoute
  };
}

export function getMetricsSnapshot() {
  return {
    counters: Object.fromEntries(counters.entries()),
    http: summarizeHttpMetrics()
  };
}

export function resetMetrics() {
  counters.clear();
  httpRequests.length = 0;
}
