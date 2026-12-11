import http from "k6/http";
import { check, sleep } from "k6";
import { Rate, Trend } from "k6/metrics";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";
const REALTIME_URL = __ENV.REALTIME_URL || "http://localhost:4001";
const PROFILE = __ENV.STAGE_PROFILE || "staged";

const errorRate = new Rate("trustwatch_error_rate");
const healthLatency = new Trend("trustwatch_health_ms");
const loginLatency = new Trend("trustwatch_login_ms");

const profiles = {
  "50": [{ duration: "20s", target: 50 }, { duration: "20s", target: 50 }, { duration: "10s", target: 0 }],
  "100": [{ duration: "20s", target: 100 }, { duration: "20s", target: 100 }, { duration: "10s", target: 0 }],
  "250": [{ duration: "20s", target: 250 }, { duration: "20s", target: 250 }, { duration: "10s", target: 0 }],
  "500": [{ duration: "25s", target: 500 }, { duration: "25s", target: 500 }, { duration: "10s", target: 0 }],
  staged: [
    { duration: "15s", target: 50 },
    { duration: "15s", target: 100 },
    { duration: "15s", target: 250 },
    { duration: "15s", target: 500 },
    { duration: "10s", target: 0 },
  ],
};

export const options = {
  stages: profiles[PROFILE] || profiles.staged,
  thresholds: {
    http_req_failed: ["rate<0.05"],
    trustwatch_health_ms: ["p(95)<1500"],
  },
};

export default function runLoadScenario() {
  // 1. Next.js Health Check (DB + Redis connectivity)
  const healthRes = http.get(`${BASE_URL}/api/health`);
  healthLatency.add(healthRes.timings.duration);
  const healthOk = check(healthRes, {
    "health status 200": (r) => r.status === 200,
  });
  errorRate.add(!healthOk);

  // 2. Public Landing Page SSR
  const homeRes = http.get(`${BASE_URL}/`);
  const homeOk = check(homeRes, {
    "home status 200": (r) => r.status === 200,
  });
  errorRate.add(!homeOk);

  // 3. Realtime Socket.IO Service Health
  const rtRes = http.get(`${REALTIME_URL}/health`);
  check(rtRes, {
    "realtime health 200": (r) => r.status === 200,
  });

  // 4. Auth CSRF & Login Page Load (simulating student login burst)
  const csrfRes = http.get(`${BASE_URL}/api/auth/csrf`);
  loginLatency.add(csrfRes.timings.duration);
  const csrfOk = check(csrfRes, {
    "csrf status 200": (r) => r.status === 200,
  });
  errorRate.add(!csrfOk);

  sleep(0.5);
}
