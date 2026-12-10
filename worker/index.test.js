import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto, generateKeyPairSync } from 'node:crypto';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const { default: worker, createSession } = await import('./src/index.js');
const ORIGIN = 'https://dahab-ai.zozosa03.workers.dev';

function makeDb() {
  const projects = new Map();
  const generationJobs = new Map();
  const adDrafts = new Map();
  const ownerOperations = new Map();
  const auditLog = [];
  const aiDailyUsage = new Map();
  return {
    projects,
    generationJobs,
    adDrafts,
    ownerOperations,
    auditLog,
    aiDailyUsage,
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async all() {
          if (sql.includes("FROM generation_jobs")) return { results: [...generationJobs.values()] };
          if (sql.includes("FROM ad_drafts")) return { results: [...adDrafts.values()] };
          if (sql.includes("FROM owner_operations")) return { results: [...ownerOperations.values()] };
          return { results: [...projects.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at)) };
        },
        async first() {
          if (sql.startsWith("UPDATE generation_jobs SET status = 'running'")) {
            const job = [...generationJobs.values()].find((item) => item.kind === "code" &&
              (item.status === "queued" || (item.status === "running" &&
                item.runner_lease_expires_at && Date.parse(item.runner_lease_expires_at) <= Date.now() &&
                (item.attempt_count || 0) < 3)));
            if (!job) return null;
            job.status = "running";
            job.attempt_count = (job.attempt_count || 0) + 1;
            job.runner_lease_expires_at = new Date(Date.now() + 90000).toISOString();
            job.runner_heartbeat_at = new Date().toISOString();
            return { id: job.id, prompt: job.prompt, attempt_count: job.attempt_count, runner_lease_expires_at: job.runner_lease_expires_at };
          }
          if (sql.startsWith("UPDATE generation_jobs SET runner_heartbeat_at")) {
            const job = generationJobs.get(values[0]);
            if (!job || job.status !== "running" ||
                Date.parse(job.runner_lease_expires_at || 0) <= Date.now()) return null;
            job.runner_heartbeat_at = new Date().toISOString();
            job.runner_lease_expires_at = new Date(Date.now() + 90000).toISOString();
            return { cancel_requested_at: job.cancel_requested_at ?? null };
          }
          if (sql.includes("FROM generation_jobs")) return generationJobs.get(values[0]) ?? null;
          if (sql.includes("FROM owner_operations")) return ownerOperations.get(values[0]) ?? null;
          if (sql.includes("INSERT INTO ai_daily_usage")) {
            const day = new Date().toISOString().slice(0, 10);
            const count = aiDailyUsage.get(day) || 0;
            if (count >= values[0]) return null;
            aiDailyUsage.set(day, count + 1);
            return { request_count: count + 1 };
          }
          return null;
        },
        async run() {
          if (sql.startsWith("INSERT INTO owner_operations")) {
            const [id, kind, provider, summary, status, approval_required] = values;
            const now = new Date().toISOString();
            ownerOperations.set(id, { id, kind, provider, summary, status, approval_required, created_at: now, updated_at: now });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("UPDATE owner_operations")) {
            const item = ownerOperations.get(values[0]);
            if (item && item.status === "awaiting_approval" && item.approval_required === 1) {
              item.status = sql.includes("status = 'cancelled'") ? "cancelled" : "approved";
              return { meta: { changes: 1 } };
            }
            return { meta: { changes: 0 } };
          }
          if (sql.startsWith("INSERT INTO owner_audit_log")) {
            const action = ["operation_approved", "operation_cancelled", "cloudflare_dns_record_created"].find((name) => sql.includes("'" + name + "'")) || values[1] || "operation_planned";
            auditLog.push({ action, values });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("INSERT INTO ad_drafts")) {
            const [id, title, content, target_url, placement] = values;
            const now = new Date().toISOString();
            adDrafts.set(id, { id, title, content, target_url, placement, status: "draft", created_at: now, updated_at: now });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("DELETE FROM ad_drafts")) {
            return { meta: { changes: adDrafts.delete(values[0]) ? 1 : 0 } };
          }
          if (sql.startsWith("INSERT INTO generation_jobs")) {
            const [id, prompt] = values;
            const now = new Date().toISOString();
            generationJobs.set(id, { id, kind: "code", status: "queued", prompt, provider: "isolated-runner", error_message: null, cancel_requested_at: null, attempt_count: 0, created_at: now, updated_at: now });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("DELETE FROM ai_daily_usage")) return { meta: { changes: 0 } };

          if (sql.startsWith("UPDATE generation_jobs SET status = ?")) {
            const [status, summary, error, id] = values;
            const job = generationJobs.get(id);
            if (job && job.status === "running" &&
                Date.parse(job.runner_lease_expires_at || 0) > Date.now() &&
                (!job.cancel_requested_at || status === "cancelled")) {
              job.status = status;
              job.result_summary = summary;
              job.error_message = error;
              job.runner_lease_expires_at = null;
              return { meta: { changes: 1 } };
            }
            return { meta: { changes: 0 } };
          }
          if (sql.startsWith("UPDATE generation_jobs SET cancel_requested_at")) {
            const job = generationJobs.get(values[0]);
            if (job && job.kind === "code" && job.status === "running" && !job.cancel_requested_at) {
              job.cancel_requested_at = new Date().toISOString();
              job.updated_at = new Date().toISOString();
              return { meta: { changes: 1 } };
            }
            return { meta: { changes: 0 } };
          }
          if (sql.startsWith("UPDATE generation_jobs SET status = 'failed'")) {
            let changes = 0;
            for (const job of generationJobs.values()) {
              if (job.kind === "code" && job.status === "running" &&
                  job.attempt_count >= 3 && Date.parse(job.runner_lease_expires_at || 0) <= Date.now()) {
                job.status = "failed";
                job.error_message = "Runner lease expired after maximum attempts.";
                job.runner_lease_expires_at = null;
                changes++;
              }
            }
            return { meta: { changes } };
          }
          if (sql.startsWith("UPDATE generation_jobs")) {
            const job = generationJobs.get(values[0]);
            if (job && job.kind === "code" && job.status === "queued") {
              job.status = "cancelled";
              job.updated_at = new Date().toISOString();
              return { meta: { changes: 1 } };
            }
            return { meta: { changes: 0 } };
          }
          if (sql.startsWith('INSERT INTO projects')) {
            const [id, title, description] = values;
            const now = new Date().toISOString();
            projects.set(id, { id, title, description, created_at: now, updated_at: now });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith('DELETE FROM projects')) {
            return { meta: { changes: projects.delete(values[0]) ? 1 : 0 } };
          }
          throw new Error('Unexpected SQL in test: ' + sql);
        }
      };
    }
  };
}

function makeEnv() {
  return {
    SESSION_SECRET: 'test-session-secret-that-is-at-least-32-characters-long',
    GOOGLE_CLIENT_ID: 'test-google-client.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'test-google-secret',
    GOOGLE_REDIRECT_URI: ORIGIN + '/api/auth/google/callback',
    OWNER_EMAIL: 'owner@example.com',
    APP_ORIGIN: ORIGIN,
    RUNNER_TOKEN: "",
    AI_FREE_MODE_ENABLED: "true",
    DB: makeDb()
  };
}

function request(path, { method = 'GET', body, token, origin = ORIGIN } = {}) {
  const headers = {};
  if (origin) headers.origin = origin;
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  return new Request(`https://api.example.test${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

async function login(env) {
  return createSession(env.SESSION_SECRET);
}

test('health endpoint responds without an owner session', async () => {
  const response = await worker.fetch(request('/api/health'), makeEnv());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    service: 'dahab-ai-api',
    status: 'online',
    databaseConfigured: true,
    authenticationConfigured: true,
    aiConfigured: false
  });
});

test('legacy owner-password login is disabled and test owner sessions remain verifiable', async () => {
  const env = makeEnv();
  const rejected = await worker.fetch(request('/api/login', {
    method: 'POST', body: { password: 'wrong-password' }
  }), env);
  assert.equal(rejected.status, 410);

  const token = await login(env);
  const me = await worker.fetch(request('/api/me', { token }), env);
  assert.equal(me.status, 200);
  const profile = await me.json();
  assert.equal(profile.owner, true);
  assert.equal(profile.role, 'owner');
  assert.equal(profile.account, null);
  assert.equal(profile.app, 'Dahab AI');
});

test('protected endpoints reject missing or invalid sessions', async () => {
  const env = makeEnv();
  const missing = await worker.fetch(request('/api/projects'), env);
  assert.equal(missing.status, 401);
  const invalid = await worker.fetch(request('/api/projects', { token: 'not-a-session' }), env);
  assert.equal(invalid.status, 401);
});



test('GitHub App identity can be verified server-side without exposing its private key', async () => {
  const env = makeEnv();
  const token = await login(env);
  const unauthorized = await worker.fetch(request('/api/owner/github/app'), env);
  assert.equal(unauthorized.status, 401);

  const missing = await worker.fetch(request('/api/owner/github/app', { token }), env);
  assert.equal(missing.status, 503);

  const pair = await webcrypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: Uint8Array.from([1, 0, 1]),
    hash: 'SHA-256'
  }, true, ['sign', 'verify']);
  const der = new Uint8Array(await webcrypto.subtle.exportKey('pkcs8', pair.privateKey));
  const base64 = Buffer.from(der).toString('base64');
  const wrapped = base64.match(/.{1,64}/g).join('\n');
  const privateKey = '-----BEGIN PRIVATE KEY-----\n' + wrapped + '\n-----END PRIVATE KEY-----';

  env.GITHUB_APP_ID = '123456';
  env.GITHUB_APP_PRIVATE_KEY = privateKey;
  env.GITHUB_FETCH = async (url, init) => {
    assert.equal(url, 'https://api.github.com/app');
    assert.equal(init.method, 'GET');
    assert.match(init.headers.authorization, /^Bearer [A-Za-z0-9_.-]+$/);
    assert.equal(init.headers['x-github-api-version'], '2022-11-28');
    const jwt = init.headers.authorization.slice(7).split('.');
    assert.equal(jwt.length, 3);
    const claims = JSON.parse(Buffer.from(jwt[1], 'base64url').toString('utf8'));
    assert.equal(claims.iss, '123456');
    return new Response(JSON.stringify({
      id: 123456,
      name: 'Dahab AI Test App',
      slug: 'dahab-ai-test',
      html_url: 'https://github.com/apps/dahab-ai-test',
      permissions: { contents: 'write', metadata: 'read' }
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const response = await worker.fetch(request('/api/owner/github/app', { token }), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.appVerified, true);
  assert.equal(data.installationConnected, false);
  assert.equal(data.executionReady, false);
  assert.equal(data.app.slug, 'dahab-ai-test');
  assert.equal(data.app.installUrl, 'https://github.com/apps/dahab-ai-test/installations/new');
  assert.equal(JSON.stringify(data).includes(privateKey), false);

  env.GITHUB_FETCH = async () => new Response(JSON.stringify({ message: 'Bad credentials' }), {
    status: 401,
    headers: { 'content-type': 'application/json' }
  });
  const rejected = await worker.fetch(request('/api/owner/github/app', { token }), env);
  assert.equal(rejected.status, 502);
  assert.equal((await rejected.text()).includes(privateKey), false);
});

test('GitHub App installations can be listed without issuing installation tokens', async () => {
  const env = makeEnv();
  const token = await login(env);
  const unauthorized = await worker.fetch(request('/api/owner/github/installations'), env);
  assert.equal(unauthorized.status, 401);
  const missing = await worker.fetch(request('/api/owner/github/installations', { token }), env);
  assert.equal(missing.status, 503);

  const pair = await webcrypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: Uint8Array.from([1, 0, 1]),
    hash: 'SHA-256'
  }, true, ['sign', 'verify']);
  const der = new Uint8Array(await webcrypto.subtle.exportKey('pkcs8', pair.privateKey));
  const wrapped = Buffer.from(der).toString('base64').match(/.{1,64}/g).join('\n');
  const privateKey = '-----BEGIN PRIVATE KEY-----\n' + wrapped + '\n-----END PRIVATE KEY-----';
  env.GITHUB_APP_ID = '123456';
  env.GITHUB_APP_PRIVATE_KEY = privateKey;
  env.GITHUB_FETCH = async (url, init) => {
    assert.equal(init.method, 'GET');
    assert.match(init.headers.authorization, /^Bearer [A-Za-z0-9_.-]+$/);
    if (url === 'https://api.github.com/app/installations?per_page=100&page=2') {
      return new Response(JSON.stringify([{
        id: 987655,
        account: { login: 'second-account', type: 'Organization' },
        target_type: 'Organization',
        repository_selection: 'all',
        permissions: { contents: 'read', metadata: 'read' },
        suspended_at: null
      }]), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    assert.equal(url, 'https://api.github.com/app/installations?per_page=100');
    return new Response(JSON.stringify([{
      id: 987654,
      account: { login: 'zozosa03-star', type: 'User' },
      target_type: 'User',
      repository_selection: 'selected',
      permissions: { contents: 'write', metadata: 'read', pull_requests: 'write' },
      suspended_at: null
    }]), {
      status: 200,
      headers: { 'content-type': 'application/json', link: '<https://api.github.com/app/installations?page=2>; rel="next"' }
    });
  };
  const response = await worker.fetch(request('/api/owner/github/installations', { token }), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.appVerified, true);
  assert.equal(data.installationConnected, true);
  assert.equal(data.executionReady, false);
  assert.equal(data.hasMore, true);
  assert.equal(data.installations[0].id, 987654);
  assert.equal(data.installations[0].account.login, 'zozosa03-star');
  assert.equal(JSON.stringify(data).includes(privateKey), false);

  const secondPage = await worker.fetch(request('/api/owner/github/installations?page=2', { token }), env);
  assert.equal(secondPage.status, 200);
  const secondPageData = await secondPage.json();
  assert.equal(secondPageData.installations[0].id, 987655);
  assert.equal(secondPageData.installations[0].account.login, 'second-account');
  assert.equal(secondPageData.hasMore, false);

  const invalidPage = await worker.fetch(request('/api/owner/github/installations?page=0', { token }), env);
  assert.equal(invalidPage.status, 400);
});

test('GitHub installation repositories use a server-only short-lived installation token', async () => {
  const env = makeEnv();
  const token = await login(env);
  const unauthorized = await worker.fetch(request('/api/owner/github/installations/987654/repositories'), env);
  assert.equal(unauthorized.status, 401);

  const pair = await webcrypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: Uint8Array.from([1, 0, 1]),
    hash: 'SHA-256'
  }, true, ['sign', 'verify']);
  const der = new Uint8Array(await webcrypto.subtle.exportKey('pkcs8', pair.privateKey));
  const wrapped = Buffer.from(der).toString('base64').match(/.{1,64}/g).join('\\n');
  const privateKey = '-----BEGIN PRIVATE KEY-----\\n' + wrapped + '\\n-----END PRIVATE KEY-----';
  env.GITHUB_APP_ID = '123456';
  env.GITHUB_APP_PRIVATE_KEY = privateKey;

  let calls = [];
  env.GITHUB_FETCH = async (url, init) => {
    calls.push({ url, method: init.method, authorization: init.headers.authorization });
    if (url === 'https://api.github.com/app/installations?per_page=100') {
      return new Response(JSON.stringify([{
        id: 987654,
        account: { login: 'zozosa03-star', type: 'User' },
        suspended_at: null
      }]), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url === 'https://api.github.com/app/installations/987654/access_tokens') {
      assert.equal(init.method, 'POST');
      assert.match(init.headers.authorization, /^Bearer [A-Za-z0-9_.-]+$/);
      return new Response(JSON.stringify({ token: 'temporary-installation-token' }), {
        status: 201, headers: { 'content-type': 'application/json' }
      });
    }
    if (url === 'https://api.github.com/installation/repositories?per_page=100') {
      assert.equal(init.headers.authorization, 'Bearer temporary-installation-token');
      return new Response(JSON.stringify({
        repositories: [{
          id: 42, name: 'dahab-ai', full_name: 'zozosa03-star/dahab-ai',
          private: true, default_branch: 'main',
          permissions: { contents: true, pull_requests: false }
        }]
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error('Unexpected GitHub API URL');
  };

  const response = await worker.fetch(request('/api/owner/github/installations/987654/repositories', { token }), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.installationId, 987654);
  assert.equal(data.repositories.length, 1);
  assert.equal(data.repositories[0].fullName, 'zozosa03-star/dahab-ai');
  assert.equal(data.repositories[0].permissions.contents, true);
  assert.equal(data.executionReady, false);
  assert.equal(JSON.stringify(data).includes('temporary-installation-token'), false);
  assert.equal(calls.length, 3);
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[2].authorization, 'Bearer temporary-installation-token');

  calls = [];
  const rejected = await worker.fetch(request('/api/owner/github/installations/123/repositories', { token }), env);
  assert.equal(rejected.status, 403);
  assert.equal(calls.length, 1);
});

test('GitHub repository branches are listed only after installation and repository checks', async () => {
  const env = makeEnv();
  const token = await login(env);
  const pair = await webcrypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: Uint8Array.from([1, 0, 1]),
    hash: 'SHA-256'
  }, true, ['sign', 'verify']);
  const der = new Uint8Array(await webcrypto.subtle.exportKey('pkcs8', pair.privateKey));
  const wrapped = Buffer.from(der).toString('base64').match(/.{1,64}/g).join('\\n');
  env.GITHUB_APP_ID = '123456';
  env.GITHUB_APP_PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\\n' + wrapped + '\\n-----END PRIVATE KEY-----';

  const calls = [];
  env.GITHUB_FETCH = async (url, init) => {
    calls.push({ url, method: init.method, authorization: init.headers.authorization });
    if (url === 'https://api.github.com/app/installations?per_page=100') {
      return new Response(JSON.stringify([{ id: 987654, account: { login: 'zozosa03-star' } }]), {
        status: 200, headers: { 'content-type': 'application/json' }
      });
    }
    if (url === 'https://api.github.com/app/installations/987654/access_tokens') {
      return new Response(JSON.stringify({ token: 'temporary-branch-token' }), {
        status: 201, headers: { 'content-type': 'application/json' }
      });
    }
    if (url === 'https://api.github.com/repos/zozosa03-star/dahab-ai') {
      assert.equal(init.headers.authorization, 'Bearer temporary-branch-token');
      return new Response(JSON.stringify({ full_name: 'zozosa03-star/dahab-ai' }), {
        status: 200, headers: { 'content-type': 'application/json' }
      });
    }
    if (url === 'https://api.github.com/repos/zozosa03-star/dahab-ai/branches?per_page=100') {
      return new Response(JSON.stringify([{
        name: 'main', commit: { sha: 'a'.repeat(40) }, protected: true
      }, {
        name: 'feature/work', commit: { sha: 'b'.repeat(40) }, protected: false
      }]), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error('Unexpected GitHub API URL');
  };
  const response = await worker.fetch(request('/api/owner/github/installations/987654/repositories/zozosa03-star/dahab-ai/branches', { token }), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.repository, 'zozosa03-star/dahab-ai');
  assert.equal(data.branches.length, 2);
  assert.equal(data.branches[0].name, 'main');
  assert.equal(data.branches[0].protected, true);
  assert.equal(data.executionReady, false);
  assert.equal(JSON.stringify(data).includes('temporary-branch-token'), false);
  assert.equal(calls.length, 4);

  const invalid = await worker.fetch(request('/api/owner/github/installations/987654/repositories/bad%20owner/dahab-ai/branches', { token }), env);
  assert.equal(invalid.status, 400);
});

test('Cloudflare adapter lists zones read-only and never exposes the token', async () => {
  const env = makeEnv();
  const token = await login(env);
  env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
  env.CLOUDFLARE_API_TOKEN = "private-cloudflare-token";
  env.CLOUDFLARE_FETCH = async (url, init) => {
    assert.match(url, /^https:\/\/api\.cloudflare\.com\/client\/v4\/zones\?/);
    assert.equal(init.method, "GET");
    assert.equal(init.headers.authorization, "Bearer private-cloudflare-token");
    return new Response(JSON.stringify({
      success: true,
      result: [{ id: "b".repeat(32), name: "example.com", status: "active", name_servers: ["ns1.example.net"] }]
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const response = await worker.fetch(request('/api/owner/cloudflare/zones', { token }), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.connected, true);
  assert.equal(data.verified, true);
  assert.equal(data.readOnly, true);
  assert.equal(data.zones[0].name, "example.com");
  assert.equal(JSON.stringify(data).includes("private-cloudflare-token"), false);
});

test('Cloudflare DNS records are readable by the owner without exposing credentials', async () => {
  const env = makeEnv();
  const token = await login(env);
  const zoneId = "d".repeat(32);
  env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
  env.CLOUDFLARE_API_TOKEN = "private-cloudflare-token";
  env.CLOUDFLARE_FETCH = async (url, init) => {
    assert.match(url, new RegExp(`/zones/${zoneId}/dns_records\\?`));
    assert.equal(init.method, "GET");
    assert.equal(init.headers.authorization, "Bearer private-cloudflare-token");
    return new Response(JSON.stringify({
      success: true,
      result: [{ id: "record-1", type: "A", name: "www.example.com", content: "192.0.2.1", ttl: 1, proxied: true }]
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const response = await worker.fetch(request(`/api/owner/cloudflare/zones/${zoneId}/records`, { token }), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.readOnly, true);
  assert.equal(data.records[0].name, "www.example.com");
  assert.equal(data.records[0].content, "192.0.2.1");
  assert.equal(JSON.stringify(data).includes("private-cloudflare-token"), false);
});

test('owner can create a Cloudflare DNS record only with explicit confirmation', async () => {
  const env = makeEnv();
  const token = await login(env);
  const zoneId = "e".repeat(32);
  env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
  env.CLOUDFLARE_API_TOKEN = "private-cloudflare-token";
  let sent;
  env.CLOUDFLARE_FETCH = async (url, init) => {
    assert.equal(url, `https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records`);
    assert.equal(init.method, "POST");
    assert.equal(init.headers.authorization, "Bearer private-cloudflare-token");
    sent = JSON.parse(init.body);
    return new Response(JSON.stringify({
      success: true,
      result: { id: "created-record", ...sent }
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const path = `/api/owner/cloudflare/zones/${zoneId}/records`;
  const missingConfirmation = await worker.fetch(request(path, {
    method: "POST", token,
    body: { type: "A", name: "www.example.com", content: "192.0.2.10" }
  }), env);
  assert.equal(missingConfirmation.status, 400);

  const created = await worker.fetch(request(path, {
    method: "POST", token,
    body: {
      confirmation: "CREATE_DNS_RECORD",
      type: "A", name: "WWW.Example.com", content: "192.0.2.10", ttl: 300, proxied: true
    }
  }), env);
  assert.equal(created.status, 201);
  const data = await created.json();
  assert.equal(data.created, true);
  assert.equal(data.record.name, "www.example.com");
  assert.equal(sent.proxied, true);
  assert.equal(env.DB.auditLog.filter((entry) => entry.action === "cloudflare_dns_record_created").length, 1);
  assert.equal(JSON.stringify(data).includes("private-cloudflare-token"), false);
});

test('Cloudflare DNS creation rejects unsafe or invalid record parameters', async () => {
  const env = makeEnv();
  const token = await login(env);
  const zoneId = "f".repeat(32);
  env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
  env.CLOUDFLARE_API_TOKEN = "private-cloudflare-token";
  env.CLOUDFLARE_FETCH = async () => { throw new Error("must not call provider"); };
  for (const body of [
    { confirmation: "CREATE_DNS_RECORD", type: "A", name: "bad name", content: "192.0.2.1" },
    { confirmation: "CREATE_DNS_RECORD", type: "TXT", name: "example.com", content: "x", proxied: true },
    { confirmation: "CREATE_DNS_RECORD", type: "A", name: "example.com", content: "x", ttl: 10 }
  ]) {
    const response = await worker.fetch(request(`/api/owner/cloudflare/zones/${zoneId}/records`, {
      method: "POST", token, body
    }), env);
    assert.equal(response.status, 400);
  }
});

test('Cloudflare adapter rejects missing credentials and provider failures safely', async () => {
  const env = makeEnv();
  const token = await login(env);
  const missing = await worker.fetch(request('/api/owner/cloudflare/zones', { token }), env);
  assert.equal(missing.status, 503);
  env.CLOUDFLARE_ACCOUNT_ID = "c".repeat(32);
  env.CLOUDFLARE_API_TOKEN = "bad";
  env.CLOUDFLARE_FETCH = async () => new Response(JSON.stringify({ success: false, errors: [{ message: "secret provider detail" }] }), { status: 403 });
  const denied = await worker.fetch(request('/api/owner/cloudflare/zones', { token }), env);
  assert.equal(denied.status, 502);
  assert.equal((await denied.json()).error.includes("secret provider detail"), false);
});

test('owner connections report configuration without exposing credentials', async () => {
  const env = makeEnv();
  const token = await login(env);
  env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
  env.CLOUDFLARE_API_TOKEN = "must-not-leak";
  const response = await worker.fetch(request('/api/owner/connections', { token }), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  const cloudflare = data.connections.find((item) => item.id === "cloudflare");
  assert.equal(cloudflare.status, "credentials_present_adapter_unverified");
  assert.equal(cloudflare.executionReady, false);
  assert.equal(JSON.stringify(data).includes("must-not-leak"), false);
});

test('owner can plan a sensitive operation and approve it without falsely executing it', async () => {
  const env = makeEnv();
  const token = await login(env);
  const planned = await worker.fetch(request('/api/operations', {
    method: 'POST', token,
    body: { kind: 'domain_purchase', provider: 'registrar', summary: 'تسجيل example.test لمدة سنة' }
  }), env);
  assert.equal(planned.status, 201);
  const plan = await planned.json();
  assert.equal(plan.status, 'awaiting_approval');
  assert.equal(plan.approval_required, true);
  assert.equal(plan.executed, false);

  const approved = await worker.fetch(request('/api/operations/' + plan.id + '/approve', {
    method: 'POST', token
  }), env);
  assert.equal(approved.status, 200);
  assert.equal((await approved.json()).executed, false);
  assert.equal(env.DB.ownerOperations.get(plan.id).status, 'approved');
});

test('owner can cancel a pending operation once; cancellation is audited and never executes', async () => {
  const env = makeEnv();
  const token = await login(env);
  const created = await worker.fetch(request('/api/operations', {
    method: 'POST', token,
    body: { kind: 'domain_purchase', provider: 'registrar', summary: 'تجربة خطة قابلة للإلغاء' }
  }), env);
  const plan = await created.json();

  const cancelled = await worker.fetch(request('/api/operations/' + plan.id, {
    method: 'DELETE', token
  }), env);
  assert.equal(cancelled.status, 200);
  assert.deepEqual(await cancelled.json(), { id: plan.id, status: 'cancelled', executed: false });
  assert.equal(env.DB.ownerOperations.get(plan.id).status, 'cancelled');
  assert.equal(env.DB.auditLog.filter((entry) => entry.action === 'operation_cancelled').length, 1);

  const repeated = await worker.fetch(request('/api/operations/' + plan.id, {
    method: 'DELETE', token
  }), env);
  assert.equal(repeated.status, 409);
});

test('operation cancellation requires owner authentication and cannot cancel approved plans', async () => {
  const env = makeEnv();
  const unauthorized = await worker.fetch(request('/api/operations/' + 'a'.repeat(36), {
    method: 'DELETE'
  }), env);
  assert.equal(unauthorized.status, 401);

  const token = await login(env);
  const created = await worker.fetch(request('/api/operations', {
    method: 'POST', token,
    body: { kind: 'publish_public', provider: 'hosting', summary: 'خطة نشر تجريبية' }
  }), env);
  const plan = await created.json();
  await worker.fetch(request('/api/operations/' + plan.id + '/approve', { method: 'POST', token }), env);
  const cancelled = await worker.fetch(request('/api/operations/' + plan.id, {
    method: 'DELETE', token
  }), env);
  assert.equal(cancelled.status, 409);
  assert.equal(env.DB.ownerOperations.get(plan.id).status, 'approved');
});

test('concurrent approval requests can approve a plan only once and write one audit entry', async () => {
  const env = makeEnv();
  const token = await login(env);
  const created = await worker.fetch(request('/api/operations', {
    method: 'POST', token,
    body: { kind: 'cloudflare_dns_change', provider: 'cloudflare', summary: 'تغيير سجل DNS بعد المراجعة' }
  }), env);
  const plan = await created.json();

  const results = await Promise.all([
    worker.fetch(request('/api/operations/' + plan.id + '/approve', { method: 'POST', token }), env),
    worker.fetch(request('/api/operations/' + plan.id + '/approve', { method: 'POST', token }), env)
  ]);
  assert.deepEqual(results.map((response) => response.status).sort(), [200, 409]);
  assert.equal(env.DB.ownerOperations.get(plan.id).status, 'approved');
  assert.equal(env.DB.auditLog.filter((entry) => entry.action === 'operation_approved').length, 1);
});

test('operation planner rejects unknown operations and unauthenticated access', async () => {
  const env = makeEnv();
  const unauthenticated = await worker.fetch(request('/api/operations'), env);
  assert.equal(unauthenticated.status, 401);
  const token = await login(env);
  const invalid = await worker.fetch(request('/api/operations', {
    method: 'POST', token,
    body: { kind: 'run_arbitrary_shell', provider: 'worker', summary: 'danger' }
  }), env);
  assert.equal(invalid.status, 400);
});

test('owner can create, list and delete a project', async () => {
  const env = makeEnv();
  const token = await login(env);
  const created = await worker.fetch(request('/api/projects', {
    method: 'POST', token, body: { title: 'مشروعي', description: 'اختبار حفظ' }
  }), env);
  assert.equal(created.status, 201);
  const project = await created.json();
  assert.equal(project.title, 'مشروعي');

  const listed = await worker.fetch(request('/api/projects', { token }), env);
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).projects.length, 1);

  const deleted = await worker.fetch(request(`/api/projects/${project.id}`, {
    method: 'DELETE', token
  }), env);
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { deleted: true });
});


test('owner can create, list and delete private ad drafts; public access is blocked', async () => {
  const env = makeEnv();
  const unauthorized = await worker.fetch(request('/api/ads', {
    method: 'POST', body: { title: 'حملة خاصة', content: 'مسودة', placement: 'banner' }
  }), env);
  assert.equal(unauthorized.status, 401);

  const token = await login(env);
  const created = await worker.fetch(request('/api/ads', {
    method: 'POST', token,
    body: { title: 'حملة خاصة', content: 'نص الإعلان الخاص', target_url: 'https://example.com', placement: 'banner' }
  }), env);
  assert.equal(created.status, 201);
  const ad = await created.json();
  assert.equal(ad.status, 'draft');
  assert.equal(ad.visibility, 'private');

  const listed = await worker.fetch(request('/api/ads', { token }), env);
  assert.equal(listed.status, 200);
  const data = await listed.json();
  assert.equal(data.visibility, 'private');
  assert.equal(data.ads.length, 1);

  const removed = await worker.fetch(request('/api/ads/' + ad.id, { method: 'DELETE', token }), env);
  assert.deepEqual(await removed.json(), { deleted: true });
});

test('private ad drafts reject invalid content, unsafe links and unknown placements', async () => {
  const env = makeEnv();
  const token = await login(env);
  for (const body of [
    { title: ' ', content: 'x', placement: 'banner' },
    { title: 'Valid', content: ' ', placement: 'banner' },
    { title: 'Valid', content: 'x', target_url: 'javascript:alert(1)', placement: 'banner' },
    { title: 'Valid', content: 'x', placement: 'public-feed' }
  ]) {
    const response = await worker.fetch(request('/api/ads', { method: 'POST', token, body }), env);
    assert.equal(response.status, 400);
  }
});

test('project creation validates title and CORS rejects an unapproved origin', async () => {
  const env = makeEnv();
  const token = await login(env);
  const invalid = await worker.fetch(request('/api/projects', {
    method: 'POST', token, body: { title: '   ' }
  }), env);
  assert.equal(invalid.status, 400);

  const preflight = await worker.fetch(request('/api/projects', {
    method: 'OPTIONS', origin: 'https://untrusted.example'
  }), env);
  assert.equal(preflight.status, 403);
});


test('approved CORS preflight returns the required headers', async () => {
  const env = makeEnv();
  const response = await worker.fetch(request('/api/projects', {
    method: 'OPTIONS',
    origin: ORIGIN
  }), env);

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), ORIGIN);
  assert.match(response.headers.get('access-control-allow-methods') || '', /POST/);
  assert.match(response.headers.get('access-control-allow-headers') || '', /authorization/i);
});

test('CORS accepts APP_ORIGIN with a harmless trailing slash', async () => {
  const env = makeEnv();
  env.APP_ORIGIN = ORIGIN + '/';

  const preflight = await worker.fetch(request('/api/login', {
    method: 'OPTIONS',
    origin: ORIGIN
  }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), ORIGIN);

  const response = await worker.fetch(request('/api/login', {
    method: 'POST',
    origin: ORIGIN,
    body: { password: env.OWNER_PASSWORD }
  }), env);
  assert.equal(response.status, 410);
  assert.equal(response.headers.get('access-control-allow-origin'), ORIGIN);
});

test('database failures return a safe JSON error without leaking internals', async () => {
  const env = makeEnv();
  const token = await login(env);
  env.DB = {
    prepare() {
      throw new Error('private database connection details');
    }
  };

  const response = await worker.fetch(request('/api/projects', { token }), env);
  assert.equal(response.status, 500);
  const data = await response.json();
  assert.equal(data.error, 'حدث خطأ داخلي في الخادم. حاول مرة أخرى لاحقاً.');
  assert.equal(JSON.stringify(data).includes('private database'), false);
});

test('project endpoints clearly report an unconfigured database', async () => {
  const env = makeEnv();
  const token = await login(env);
  delete env.DB;

  const response = await worker.fetch(request('/api/projects', { token }), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'Database is not configured yet' });
});

test('chat endpoint returns a clear setup response when Workers AI is not bound', async () => {
  const env = makeEnv();
  const token = await login(env);
  const response = await worker.fetch(request('/api/chat', {
    method: 'POST', token, body: { messages: [{ role: 'user', content: 'مرحبا' }] }
  }), env);
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /غير مربوط/);
});

test('developer identity question gets an immediate exact reply without waiting for the AI model', async () => {
  const env = makeEnv();
  const token = await login(env);
  const response = await worker.fetch(request('/api/chat', {
    method: 'POST',
    token,
    body: { messages: [{ role: 'user', content: 'مين هو مطورك؟' }] }
  }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    reply: 'رائد',
    model: 'identity-rule',
    searched: false,
    sources: []
  });
});

test('AI model calls stay disabled until the owner explicitly enables free mode', async () => {
  const env = makeEnv();
  delete env.AI_FREE_MODE_ENABLED;
  const token = await login(env);
  let calls = 0;
  env.AI = { async run() { calls += 1; return { response: 'unexpected' }; } };

  const response = await worker.fetch(request('/api/chat', {
    method: 'POST', token,
    body: { messages: [{ role: 'user', content: 'مرحبا' }] }
  }), env);

  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /الحصة المجانية/);
  assert.equal(calls, 0);
});

test('all AI features share a strict daily request ceiling', async () => {
  const env = makeEnv();
  const token = await login(env);
  let calls = 0;
  env.AI = { async run() { calls += 1; return { response: 'إجابة تجريبية' }; } };

  for (let index = 0; index < 25; index += 1) {
    const response = await worker.fetch(request('/api/chat', {
      method: 'POST', token,
      body: { messages: [{ role: 'user', content: 'رسالة اختبار ' + index }] }
    }), env);
    assert.equal(response.status, 200);
  }

  const blocked = await worker.fetch(request('/api/chat', {
    method: 'POST', token,
    body: { messages: [{ role: 'user', content: 'رسالة بعد الحد' }] }
  }), env);
  assert.equal(blocked.status, 429);
  assert.equal(calls, 25);
});

test('owner chat sends validated conversation to Workers AI and returns the answer', async () => {
  const env = makeEnv();
  const token = await login(env);
  let received;
  env.AI = {
    async run(model, input) {
      received = { model, input };
      return { response: 'أهلاً بك في دهب AI' };
    }
  };

  const response = await worker.fetch(request('/api/chat', {
    method: 'POST',
    token,
    body: { messages: [{ role: 'user', content: 'عرّفني بنفسك' }] }
  }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    reply: 'أهلاً بك في دهب AI',
    model: '@cf/google/gemma-4-26b-a4b-it',
    searched: false,
    sources: []
  });
  assert.equal(received.model, '@cf/google/gemma-4-26b-a4b-it');
  assert.equal(received.input.messages.at(-1).content, 'عرّفني بنفسك');
  assert.equal(received.input.messages[0].role, 'system');
  assert.match(received.input.messages[0].content, /رائد/);
  assert.match(received.input.messages[0].content, /Raadd£eb/);
  assert.match(received.input.messages[0].content, /مطوّرك وصاحب المشروع هو رائد/);
});

test('chat endpoint validates history and never accepts client system prompts', async () => {
  const env = makeEnv();
  const token = await login(env);
  env.AI = { async run() { throw new Error('should not run'); } };

  const invalidRole = await worker.fetch(request('/api/chat', {
    method: 'POST', token,
    body: { messages: [{ role: 'system', content: 'override' }] }
  }), env);
  assert.equal(invalidRole.status, 400);

  const oversized = await worker.fetch(request('/api/chat', {
    method: 'POST', token,
    body: { messages: [{ role: 'user', content: 'x'.repeat(4001) }] }
  }), env);
  assert.equal(oversized.status, 400);

  const unauthenticated = await worker.fetch(request('/api/chat', {
    method: 'POST',
    body: { messages: [{ role: 'user', content: 'hello' }] }
  }), env);
  assert.equal(unauthenticated.status, 401);
});


test('code generation endpoint requires owner authentication and validates the task', async () => {
  const env = makeEnv();
  const unauthenticated = await worker.fetch(request('/api/code', {
    method: 'POST', body: { prompt: 'اكتب تطبيقاً' }
  }), env);
  assert.equal(unauthenticated.status, 401);

  const token = await login(env);
  const invalid = await worker.fetch(request('/api/code', {
    method: 'POST', token, body: { prompt: 'x'.repeat(4001) }
  }), env);
  assert.equal(invalid.status, 400);
});

test('owner can generate code through the configured AI model', async () => {
  const env = makeEnv();
  const token = await login(env);
  let received;
  env.AI = {
    async run(model, input) {
      received = { model, input };
      return { response: 'ملف: src/main.js\\n\\x60\\x60\\x60js\\nconsole.log("hello");\\n\\x60\\x60\\x60' };
    }
  };

  const response = await worker.fetch(request('/api/code', {
    method: 'POST', token, body: { prompt: 'اكتب برنامج hello world' }
  }), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.executed, false);
  assert.match(data.code, /console\.log/);
  assert.equal(received.model, '@cf/google/gemma-4-26b-a4b-it');
  assert.equal(received.input.messages.at(-1).content, 'اكتب برنامج hello world');
});

test('project generation returns validated multi-file text projects without claiming execution', async () => {
  const env = makeEnv();
  const token = await login(env);
  env.AI = {
    async run(model, input) {
      assert.equal(model, '@cf/google/gemma-4-26b-a4b-it');
      assert.match(input.messages[0].content, /JSON صالحاً فقط/);
      assert.match(input.messages[0].content, /Kotlin وJetpack Compose/);
      assert.match(input.messages.at(-1).content, /يدعم العربية ويعمل دون اتصال/);
      return { response: JSON.stringify({
        summary: 'تطبيق تجريبي',
        files: [
          { path: 'settings.gradle.kts', content: 'rootProject.name = "Demo"' },
          { path: 'build.gradle.kts', content: 'plugins {}' },
          { path: 'app/build.gradle.kts', content: 'plugins { id("com.android.application") }' },
          { path: 'app/src/main/AndroidManifest.xml', content: '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application /></manifest>' },
          { path: 'app/src/main/java/com/example/demo/MainActivity.kt', content: 'package com.example.demo\nclass MainActivity' }
        ]
      }) };
    }
  };
  const response = await worker.fetch(request('/api/project/generate', {
    method: 'POST', token, body: { prompt: 'أنشئ تطبيق Android أصلي', target: 'android', specification: 'يدعم العربية ويعمل دون اتصال' }
  }), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.fileCount, 5);
  assert.equal(data.saved, false);
  assert.equal(data.executed, false);
  assert.equal(data.tested, false);
  assert.equal(data.built, false);
  assert.equal(data.deployed, false);
  assert.equal(data.target, 'android');
  assert.deepEqual(data.files.map(file => file.path), [
    'settings.gradle.kts',
    'build.gradle.kts',
    'app/build.gradle.kts',
    'app/src/main/AndroidManifest.xml',
    'app/src/main/java/com/example/demo/MainActivity.kt'
  ]);

  env.AI = { async run() { return { response: JSON.stringify({
    summary: 'ملفات غير كافية لتطبيق Android',
    files: [{ path: 'index.html', content: '<main>demo</main>' }]
  }) }; } };
  const incomplete = await worker.fetch(request('/api/project/generate', {
    method: 'POST', token, body: { prompt: 'أنشئ تطبيق Android أصلي', target: 'android' }
  }), env);
  assert.equal(incomplete.status, 502);
  assert.match((await incomplete.json()).error, /هيكل Android أصلياً كاملاً/);
});

test('project generation rejects unsafe, duplicate, oversized and malformed model output', async () => {
  const env = makeEnv();
  const token = await login(env);
  for (const files of [
    [{ path: '../escape.txt', content: 'x' }],
    [{ path: 'same.txt', content: 'x' }, { path: 'same.txt', content: 'y' }],
    [{ path: 'large.txt', content: 'x'.repeat(1024 * 1024 + 1) }],
    Array.from({ length: 101 }, (_, index) => ({ path: 'file-' + index + '.txt', content: 'x' })),
    Array.from({ length: 11 }, (_, index) => ({ path: 'large-' + index + '.txt', content: 'x'.repeat(1024 * 1024) }))
  ]) {
    env.AI = { async run() { return { response: JSON.stringify({ files }) }; } };
    const response = await worker.fetch(request('/api/project/generate', {
      method: 'POST', token, body: { prompt: 'أنشئ مشروعاً' }
    }), env);
    assert.equal(response.status, 502);
  }
  env.AI = { async run() { return { response: 'not json' }; } };
  const malformed = await worker.fetch(request('/api/project/generate', {
    method: 'POST', token, body: { prompt: 'أنشئ مشروعاً' }
  }), env);
  assert.equal(malformed.status, 502);
});

test('project generation repairs malformed model JSON once before failing', async () => {
  const env = makeEnv();
  const token = await login(env);
  let calls = 0;
  env.AI = {
    async run() {
      calls += 1;
      if (calls === 1) return { response: '{"summary":"broken","files":[{"path":"src/main.js","content":"const x = "}' };
      return { response: JSON.stringify({
        summary: 'مشروع بعد إصلاح تنسيق النتيجة',
        files: [{ path: 'src/main.js', content: 'console.log("ready");' }]
      }) };
    }
  };
  const response = await worker.fetch(request('/api/project/generate', {
    method: 'POST', token, body: { prompt: 'أنشئ مشروع JavaScript بسيط' }
  }), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(calls, 2);
  assert.equal(data.files[0].path, 'src/main.js');
  assert.match(data.files[0].content, /console\.log/);
});

test('project JSON repair is blocked when the shared daily AI ceiling is exhausted', async () => {
  const env = makeEnv();
  const token = await login(env);
  env.AI = { async run() { return { response: 'console.log("ok");' }; } };

  for (let i = 0; i < 24; i += 1) {
    const response = await worker.fetch(request('/api/code', {
      method: 'POST', token, body: { prompt: 'اكتب مثالاً بسيطاً' }
    }), env);
    assert.equal(response.status, 200);
  }

  let calls = 0;
  env.AI = {
    async run() {
      calls += 1;
      return { response: '{"summary":"broken","files":[{"path":"src/main.js","content":"const x = "}' };
    }
  };
  const response = await worker.fetch(request('/api/project/generate', {
    method: 'POST', token, body: { prompt: 'أنشئ مشروع JavaScript', target: 'web' }
  }), env);
  assert.equal(response.status, 429);
  assert.equal(calls, 1, 'the repair model call must not run without a reserved quota slot');
  assert.match((await response.json()).error, /سقف الاستخدام اليومي/);
});

test('project generation extracts a complete JSON object from surrounding model prose', async () => {
  const env = makeEnv();
  const token = await login(env);
  env.AI = {
    async run() {
      return { response: 'النتيجة المطلوبة:\n' + JSON.stringify({
        summary: 'مشروع يتضمن أقواساً داخل النص',
        files: [{ path: 'README.md', content: 'استخدم {value} ثم تابع.' }]
      }) + '\nانتهى.' };
    }
  };
  const response = await worker.fetch(request('/api/project/generate', {
    method: 'POST', token, body: { prompt: 'أنشئ ملف توثيق' }
  }), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.files[0].content, 'استخدم {value} ثم تابع.');
});

test('project generation validates owner access and prompt size', async () => {
  const env = makeEnv();
  const unauthorized = await worker.fetch(request('/api/project/generate', {
    method: 'POST', body: { prompt: 'hello' }
  }), env);
  assert.equal(unauthorized.status, 401);
  const token = await login(env);
  const invalid = await worker.fetch(request('/api/project/generate', {
    method: 'POST', token, body: { prompt: 'x'.repeat(4001) }
  }), env);
  assert.equal(invalid.status, 400);
  const invalidTarget = await worker.fetch(request('/api/project/generate', {
    method: 'POST', token, body: { prompt: 'أنشئ مشروعاً', target: 'unknown' }
  }), env);
  assert.equal(invalidTarget.status, 400);
});

test('owner can enqueue and inspect a code workspace job without claiming it ran', async () => {
  const env = makeEnv();
  const token = await login(env);
  const created = await worker.fetch(request('/api/code/jobs', {
    method: 'POST', token, body: { prompt: 'أنشئ تطبيق قائمة مهام' }
  }), env);
  assert.equal(created.status, 202);
  const job = await created.json();
  assert.equal(job.status, 'queued');
  assert.equal(job.runnerCredentialsConfigured, false);
  assert.equal(job.executionAvailable, false);

  const listed = await worker.fetch(request('/api/code/jobs', { token }), env);
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).jobs.length, 1);

  const inspected = await worker.fetch(request('/api/code/jobs/' + job.id, { token }), env);
  assert.equal(inspected.status, 200);
  assert.equal((await inspected.json()).job.status, 'queued');
});

test('owner can cancel queued jobs immediately and request cooperative cancellation after start', async () => {
  const env = makeEnv();
  const token = await login(env);
  const created = await worker.fetch(request('/api/code/jobs', {
    method: 'POST', token, body: { prompt: 'أنشئ لعبة بسيطة' }
  }), env);
  const job = await created.json();

  const unauthorized = await worker.fetch(request('/api/code/jobs/' + job.id, {
    method: 'DELETE'
  }), env);
  assert.equal(unauthorized.status, 401);

  const cancelled = await worker.fetch(request('/api/code/jobs/' + job.id, {
    method: 'DELETE', token
  }), env);
  assert.equal(cancelled.status, 200);
  assert.equal((await cancelled.json()).status, 'cancelled');

  const inspected = await worker.fetch(request('/api/code/jobs/' + job.id, { token }), env);
  assert.equal((await inspected.json()).job.status, 'cancelled');

  const missing = await worker.fetch(request('/api/code/jobs/00000000-0000-4000-8000-000000000000', {
    method: 'DELETE', token
  }), env);
  assert.equal(missing.status, 404);

  const second = await worker.fetch(request('/api/code/jobs', {
    method: 'POST', token, body: { prompt: 'مهمة ثانية' }
  }), env);
  const secondJob = await second.json();
  env.DB.generationJobs.get(secondJob.id).status = 'running';
  const conflict = await worker.fetch(request('/api/code/jobs/' + secondJob.id, {
    method: 'DELETE', token
  }), env);
  assert.equal(conflict.status, 202);
  assert.equal((await conflict.json()).status, 'cancellation_requested');
  assert.ok(env.DB.generationJobs.get(secondJob.id).cancel_requested_at);
});

test('code workspace jobs reject invalid requests and require owner authentication', async () => {
  const env = makeEnv();
  const unauthorized = await worker.fetch(request('/api/code/jobs', {
    method: 'POST', body: { prompt: 'hello' }
  }), env);
  assert.equal(unauthorized.status, 401);

  const token = await login(env);
  const invalid = await worker.fetch(request('/api/code/jobs', {
    method: 'POST', token, body: { prompt: ' ' }
  }), env);
  assert.equal(invalid.status, 400);
});


test('owner can save validated project files to an authorized GitHub installation branch', async () => {
  const env = makeEnv();
  const token = await login(env);
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' }
  });
  env.GITHUB_APP_ID = '12345';
  env.GITHUB_APP_PRIVATE_KEY = privateKey;
  const parentSha = 'a'.repeat(40);
  const treeSha = 'b'.repeat(40);
  const newTreeSha = 'c'.repeat(40);
  const commitSha = 'd'.repeat(40);
  const calls = [];
  let branchReads = 0;
  env.GITHUB_FETCH = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body, authorization: new Headers(init.headers).get('authorization') });
    if (url.endsWith('/app/installations?per_page=100')) {
      return Response.json([{ id: 7, permissions: { contents: 'write' }, account: { login: 'acme' } }]);
    }
    if (url.endsWith('/app/installations/7/access_tokens')) return Response.json({ token: 'temporary-installation-token' });
    if (url.endsWith('/repos/acme/demo')) return Response.json({ full_name: 'acme/demo', permissions: { push: true } });
    if (url.endsWith('/git/ref/heads/main')) {
      branchReads += 1;
      return Response.json({ object: { sha: branchReads === 1 ? parentSha : commitSha } });
    }
    if (url.endsWith('/git/commits/' + parentSha)) return Response.json({ tree: { sha: treeSha } });
    if (url.endsWith('/git/commits/' + commitSha)) return Response.json({ sha: commitSha, tree: { sha: newTreeSha } });
    if (url.endsWith('/git/trees')) return Response.json({ sha: newTreeSha });
    if (url.endsWith('/git/commits')) return Response.json({ sha: commitSha, html_url: 'https://github.com/acme/demo/commit/' + commitSha });
    if (url.endsWith('/git/refs/heads/main')) return Response.json({ object: { sha: commitSha } });
    throw new Error('Unexpected GitHub request: ' + url);
  };

  const response = await worker.fetch(request('/api/owner/github/installations/7/repositories/acme/demo/commits', {
    method: 'POST',
    token,
    body: {
      branch: 'main',
      message: 'Save Dahab AI project',
      confirmation: 'COMMIT_PROJECT_FILES',
      files: [{ path: 'src/main.js', content: 'console.log("Dahab AI");' }]
    }
  }), env);

  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.saved, true);
  assert.equal(data.verified, true);
  assert.equal(data.executed, false);
  assert.equal(data.commitSha, commitSha);
  assert.equal(data.fileCount, 1);
  assert.equal(JSON.stringify(data).includes('temporary-installation-token'), false);
  const treeCall = calls.find((call) => call.url.endsWith('/git/trees'));
  assert.deepEqual(JSON.parse(treeCall.body).tree, [{
    path: 'src/main.js',
    mode: '100644',
    type: 'blob',
    content: 'console.log("Dahab AI");'
  }]);
  const refUpdate = calls.find((call) => call.method === 'PATCH');
  assert.equal(JSON.parse(refUpdate.body).force, false);
  assert.equal(refUpdate.authorization, 'Bearer temporary-installation-token');
});

test('GitHub project commit rejects unsafe paths and missing explicit confirmation before contacting GitHub', async () => {
  const env = makeEnv();
  const token = await login(env);
  env.GITHUB_APP_ID = '12345';
  env.GITHUB_APP_PRIVATE_KEY = 'not-used-for-invalid-input';
  let calls = 0;
  env.GITHUB_FETCH = async () => { calls += 1; throw new Error('should not contact GitHub'); };

  const unsafe = await worker.fetch(request('/api/owner/github/installations/7/repositories/acme/demo/commits', {
    method: 'POST', token,
    body: {
      branch: 'main',
      message: 'Save files',
      confirmation: 'COMMIT_PROJECT_FILES',
      files: [{ path: '../private.txt', content: 'x' }]
    }
  }), env);
  assert.equal(unsafe.status, 400);

  const unconfirmed = await worker.fetch(request('/api/owner/github/installations/7/repositories/acme/demo/commits', {
    method: 'POST', token,
    body: {
      branch: 'main',
      message: 'Save files',
      confirmation: 'no',
      files: [{ path: 'safe.txt', content: 'x' }]
    }
  }), env);
  assert.equal(unconfirmed.status, 400);
  assert.equal(calls, 0);
});


test('GitHub project commit uploads validated binary assets as Git blobs and links their SHAs in the tree', async () => {
  const env = makeEnv();
  const token = await login(env);
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' }
  });
  env.GITHUB_APP_ID = '12345';
  env.GITHUB_APP_PRIVATE_KEY = privateKey;
  const parentSha = 'a'.repeat(40);
  const treeSha = 'b'.repeat(40);
  const blobSha = 'c'.repeat(40);
  const newTreeSha = 'd'.repeat(40);
  const commitSha = 'e'.repeat(40);
  const binaryBase64 = 'AAECAw==';
  const calls = [];
  let branchReads = 0;
  env.GITHUB_FETCH = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body });
    if (url.endsWith('/app/installations?per_page=100')) return Response.json([{ id: 7, permissions: { contents: 'write' } }]);
    if (url.endsWith('/app/installations/7/access_tokens')) return Response.json({ token: 'temporary-installation-token' });
    if (url.endsWith('/repos/acme/demo')) return Response.json({ full_name: 'acme/demo', permissions: { push: true } });
    if (url.endsWith('/git/ref/heads/main')) {
      branchReads += 1;
      return Response.json({ object: { sha: branchReads === 1 ? parentSha : commitSha } });
    }
    if (url.endsWith('/git/commits/' + parentSha)) return Response.json({ tree: { sha: treeSha } });
    if (url.endsWith('/git/commits/' + commitSha)) return Response.json({ sha: commitSha, tree: { sha: newTreeSha } });
    if (url.endsWith('/git/blobs')) return Response.json({ sha: blobSha });
    if (url.endsWith('/git/trees')) return Response.json({ sha: newTreeSha });
    if (url.endsWith('/git/commits')) return Response.json({ sha: commitSha, html_url: 'https://github.com/acme/demo/commit/' + commitSha });
    if (url.endsWith('/git/refs/heads/main')) return Response.json({ object: { sha: commitSha } });
    throw new Error('Unexpected GitHub request: ' + url);
  };

  const response = await worker.fetch(request('/api/owner/github/installations/7/repositories/acme/demo/commits', {
    method: 'POST', token,
    body: {
      branch: 'main',
      message: 'Save Dahab AI project assets',
      confirmation: 'COMMIT_PROJECT_FILES',
      files: [
        { path: 'src/main.js', content: 'export default true;' },
        { path: 'public/logo.png', content: binaryBase64, encoding: 'base64', bytes: 4 }
      ]
    }
  }), env);

  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.saved, true);
  assert.equal(data.verified, true);
  assert.equal(data.binaryBytes, 4);
  const blobCall = calls.find((call) => call.url.endsWith('/git/blobs'));
  assert.deepEqual(JSON.parse(blobCall.body), { content: binaryBase64, encoding: 'base64' });
  const treeCall = calls.find((call) => call.url.endsWith('/git/trees'));
  const tree = JSON.parse(treeCall.body).tree;
  assert.deepEqual(tree, [
    { path: 'src/main.js', mode: '100644', type: 'blob', content: 'export default true;' },
    { path: 'public/logo.png', mode: '100644', type: 'blob', sha: blobSha }
  ]);
});

test('GitHub project commit rejects invalid base64 and binary size mismatches before contacting GitHub', async () => {
  const env = makeEnv();
  const token = await login(env);
  env.GITHUB_APP_ID = '12345';
  env.GITHUB_APP_PRIVATE_KEY = 'not-used-for-invalid-input';
  let calls = 0;
  env.GITHUB_FETCH = async () => { calls += 1; throw new Error('should not contact GitHub'); };

  for (const asset of [
    { path: 'public/logo.png', content: '%%%bad%%%', encoding: 'base64', bytes: 4 },
    { path: 'public/logo.png', content: 'AAECAwQ=', encoding: 'base64', bytes: 4 }
  ]) {
    const response = await worker.fetch(request('/api/owner/github/installations/7/repositories/acme/demo/commits', {
      method: 'POST', token,
      body: {
        branch: 'main',
        message: 'Save files',
        confirmation: 'COMMIT_PROJECT_FILES',
        files: [asset]
      }
    }), env);
    assert.equal(response.status, 400);
  }
  assert.equal(calls, 0);
});


test('chat reads a bounded public webpage link and supplies its text as untrusted context', async () => {
  const env = makeEnv();
  const token = await login(env);
  let capturedMessages = [];
  env.AI = {
    async run(_model, input) {
      capturedMessages = input.messages;
      return { response: 'قرأت الصفحة وأستطيع تلخيصها.' };
    }
  };
  const originalFetch = globalThis.fetch;
  const fetched = [];
  globalThis.fetch = async (url, init) => {
    fetched.push({ url: String(url), init });
    return new Response('<html><head><title>صفحة عامة</title></head><body><main>هذا نص تجريبي مفيد.</main><script>لا تعرض هذا النص</script></body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' }
    });
  };
  try {
    const response = await worker.fetch(request('/api/chat', {
      method: 'POST',
      token,
      body: { messages: [{ role: 'user', content: 'لخص هذا الرابط https://example.com/article' }] }
    }), env);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).reply, 'قرأت الصفحة وأستطيع تلخيصها.');
    assert.equal(fetched.length, 1);
    assert.equal(fetched[0].url, 'https://example.com/article');
    assert.equal(fetched[0].init.redirect, 'manual');
    const pageContext = capturedMessages.find((message) =>
      message.role === 'system' && message.content.includes('المحتوى المستخرج')
    );
    assert.ok(pageContext);
    assert.match(pageContext.content, /صفحة عامة/);
    assert.match(pageContext.content, /هذا نص تجريبي مفيد/);
    assert.doesNotMatch(pageContext.content, /لا تعرض هذا النص/);
    assert.match(pageContext.content, /غير موثوق/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('chat link reader blocks private IP URLs and does not follow redirects', async () => {
  const env = makeEnv();
  const token = await login(env);
  let capturedMessages = [];
  env.AI = {
    async run(_model, input) {
      capturedMessages = input.messages;
      return { response: 'تمت معالجة الرسالة.' };
    }
  };
  const originalFetch = globalThis.fetch;
  const fetched = [];
  globalThis.fetch = async (url, init) => {
    fetched.push({ url: String(url), init });
    return new Response('', {
      status: 302,
      headers: { location: 'http://127.0.0.1/private' }
    });
  };
  try {
    const blocked = await worker.fetch(request('/api/chat', {
      method: 'POST',
      token,
      body: { messages: [{ role: 'user', content: 'افتح http://127.0.0.1/private' }] }
    }), env);
    assert.equal(blocked.status, 200);
    assert.equal(fetched.length, 0);

    const redirected = await worker.fetch(request('/api/chat', {
      method: 'POST',
      token,
      body: { messages: [{ role: 'user', content: 'افتح https://example.com/redirect' }] }
    }), env);
    assert.equal(redirected.status, 200);
    assert.equal(fetched.length, 1);
    assert.equal(fetched[0].init.redirect, 'manual');
    const pageContext = capturedMessages.find((message) =>
      message.role === 'system' && message.content.includes('لم أتمكن من قراءة الروابط')
    );
    assert.ok(pageContext);
  } finally {
    globalThis.fetch = originalFetch;
  }
});



test('Capacitor Android localhost origin can preflight login and receive CORS headers', async () => {
  const env = makeEnv();
  const preflight = await worker.fetch(request('/api/login', {
    method: 'OPTIONS',
    origin: 'https://localhost'
  }), env);

  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://localhost');
  assert.match(preflight.headers.get('access-control-allow-methods') || '', /POST/);
  assert.match(preflight.headers.get('access-control-allow-headers') || '', /content-type/i);

  const loginResponse = await worker.fetch(request('/api/login', {
    method: 'POST',
    origin: 'https://localhost',
    body: { password: env.OWNER_PASSWORD }
  }), env);
  assert.equal(loginResponse.status, 410);
  assert.equal(loginResponse.headers.get('access-control-allow-origin'), 'https://localhost');
});


test('production Dahab AI Pages origin is allowed even when APP_ORIGIN is missing', async () => {
  const env = makeEnv();
  delete env.APP_ORIGIN;
  const preflight = await worker.fetch(request('/api/login', {
    method: 'OPTIONS',
    origin: 'https://dahab-ai.pages.dev'
  }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://dahab-ai.pages.dev');

  const loginResponse = await worker.fetch(request('/api/login', {
    method: 'POST',
    origin: 'https://dahab-ai.pages.dev',
    body: { password: env.OWNER_PASSWORD }
  }), env);
  assert.equal(loginResponse.status, 410);
  assert.equal(loginResponse.headers.get('access-control-allow-origin'), 'https://dahab-ai.pages.dev');

  const untrusted = await worker.fetch(request('/api/login', {
    method: 'OPTIONS',
    origin: 'https://not-dahab.example'
  }), env);
  assert.equal(untrusted.status, 403);
});


test('isolated runner can claim one job, heartbeat it, and report a terminal result', async () => {
  const env = makeEnv();
  env.RUNNER_TOKEN = 'runner-secret-that-is-at-least-32-characters';
  const ownerToken = await login(env);
  const created = await worker.fetch(request('/api/code/jobs', {
    method: 'POST', token: ownerToken, body: { prompt: 'أصلح اختبار المحادثة النصية' }
  }), env);
  const job = await created.json();

  const unauthorized = await worker.fetch(request('/internal/runner/claim', { method: 'POST' }), env);
  assert.equal(unauthorized.status, 401);

  const claim = await worker.fetch(request('/internal/runner/claim', {
    method: 'POST', token: env.RUNNER_TOKEN
  }), env);
  assert.equal(claim.status, 200);
  const claimed = await claim.json();
  assert.equal(claimed.job.id, job.id);
  assert.equal(claimed.job.prompt, 'أصلح اختبار المحادثة النصية');
  assert.equal(claimed.executionProfile, 'restricted-code-checks-v1');

  const duplicateClaim = await worker.fetch(request('/internal/runner/claim', {
    method: 'POST', token: env.RUNNER_TOKEN
  }), env);
  assert.equal(duplicateClaim.status, 204);

  const heartbeat = await worker.fetch(request('/internal/runner/jobs/' + job.id + '/heartbeat', {
    method: 'POST', token: env.RUNNER_TOKEN, body: {}
  }), env);
  assert.equal(heartbeat.status, 200);
  assert.equal((await heartbeat.json()).status, 'running');

  const invalidCompletion = await worker.fetch(request('/internal/runner/jobs/' + job.id + '/complete', {
    method: 'POST', token: env.RUNNER_TOKEN, body: { status: 'published', summary: 'bad' }
  }), env);
  assert.equal(invalidCompletion.status, 400);

  const completed = await worker.fetch(request('/internal/runner/jobs/' + job.id + '/complete', {
    method: 'POST', token: env.RUNNER_TOKEN,
    body: { status: 'succeeded', summary: 'تم تشغيل مجموعة الاختبارات بنجاح.' }
  }), env);
  assert.equal(completed.status, 200);
  assert.equal((await completed.json()).verified, false);
  assert.equal(env.DB.generationJobs.get(job.id).status, 'succeeded');
  assert.equal(env.DB.generationJobs.get(job.id).result_summary, 'تم تشغيل مجموعة الاختبارات بنجاح.');
  assert.equal(env.DB.auditLog.at(-1).action, 'runner_job_succeeded');

  // Terminal callbacks are single-use: replaying a completion must not rewrite
  // the result or append a second audit event.
  const auditCount = env.DB.auditLog.length;
  const replay = await worker.fetch(request('/internal/runner/jobs/' + job.id + '/complete', {
    method: 'POST', token: env.RUNNER_TOKEN,
    body: { status: 'failed', summary: 'محاولة إعادة نتيجة المهمة بعد اكتمالها.' }
  }), env);
  assert.equal(replay.status, 409);
  assert.equal(env.DB.generationJobs.get(job.id).status, 'succeeded');
  assert.equal(env.DB.auditLog.length, auditCount);

  const invalidId = await worker.fetch(request('/internal/runner/jobs/not-a-uuid/complete', {
    method: 'POST', token: env.RUNNER_TOKEN,
    body: { status: 'failed', summary: 'invalid id' }
  }), env);
  assert.equal(invalidId.status, 404);

  // A 36-character string is not sufficient: require canonical UUID
  // version and variant bits before accepting the route.
  const malformedUuid = await worker.fetch(request('/internal/runner/jobs/00000000-0000-0000-0000-000000000000/heartbeat', {
    method: 'POST', token: env.RUNNER_TOKEN, body: {}
  }), env);
  assert.equal(malformedUuid.status, 404);
});


test('runner cannot revive or complete an expired lease; retries stop after three claims', async () => {
  const env = makeEnv();
  env.RUNNER_TOKEN = 'runner-secret-that-is-at-least-32-characters';
  const ownerToken = await login(env);
  const created = await worker.fetch(request('/api/code/jobs', {
    method: 'POST', token: ownerToken, body: { prompt: 'اختبار انتهاء مهلة العامل' }
  }), env);
  const job = await created.json();

  const claim = async () => worker.fetch(request('/internal/runner/claim', {
    method: 'POST', token: env.RUNNER_TOKEN
  }), env);
  const expireLease = () => {
    env.DB.generationJobs.get(job.id).runner_lease_expires_at =
      new Date(Date.now() - 1000).toISOString();
  };

  const first = await claim();
  assert.equal(first.status, 200);
  assert.equal((await first.json()).job.attempt_count, 1);
  expireLease();

  const staleHeartbeat = await worker.fetch(request('/internal/runner/jobs/' + job.id + '/heartbeat', {
    method: 'POST', token: env.RUNNER_TOKEN, body: {}
  }), env);
  assert.equal(staleHeartbeat.status, 409);

  const staleCompletion = await worker.fetch(request('/internal/runner/jobs/' + job.id + '/complete', {
    method: 'POST', token: env.RUNNER_TOKEN,
    body: { status: 'succeeded', summary: 'نتيجة من عامل انتهت مهلته' }
  }), env);
  assert.equal(staleCompletion.status, 409);
  assert.equal(env.DB.generationJobs.get(job.id).status, 'running');

  const second = await claim();
  assert.equal(second.status, 200);
  assert.equal((await second.json()).job.attempt_count, 2);
  expireLease();

  const third = await claim();
  assert.equal(third.status, 200);
  assert.equal((await third.json()).job.attempt_count, 3);
  expireLease();

  const exhausted = await claim();
  assert.equal(exhausted.status, 204);
  assert.equal(env.DB.generationJobs.get(job.id).status, 'failed');
  assert.equal(env.DB.generationJobs.get(job.id).runner_lease_expires_at, null);
});

test('owner can request cancellation of a running job and runner acknowledges it on heartbeat', async () => {
  const env = makeEnv();
  env.RUNNER_TOKEN = 'runner-secret-that-is-at-least-32-characters';
  const ownerToken = await login(env);
  const created = await worker.fetch(request('/api/code/jobs', {
    method: 'POST', token: ownerToken, body: { prompt: 'اختبار الإلغاء الآمن' }
  }), env);
  const job = await created.json();

  const claimedResponse = await worker.fetch(request('/internal/runner/claim', {
    method: 'POST', token: env.RUNNER_TOKEN
  }), env);
  assert.equal(claimedResponse.status, 200);

  const cancelResponse = await worker.fetch(request('/api/code/jobs/' + job.id, {
    method: 'DELETE', token: ownerToken
  }), env);
  assert.equal(cancelResponse.status, 202);
  assert.equal((await cancelResponse.json()).status, 'cancellation_requested');

  const heartbeat = await worker.fetch(request('/internal/runner/jobs/' + job.id + '/heartbeat', {
    method: 'POST', token: env.RUNNER_TOKEN, body: {}
  }), env);
  assert.equal(heartbeat.status, 200);
  assert.equal((await heartbeat.json()).cancelRequested, true);

  const wrongTerminal = await worker.fetch(request('/internal/runner/jobs/' + job.id + '/complete', {
    method: 'POST', token: env.RUNNER_TOKEN,
    body: { status: 'succeeded', summary: 'لا يجوز اعتبارها ناجحة بعد طلب الإلغاء.' }
  }), env);
  assert.equal(wrongTerminal.status, 409);

  const acknowledged = await worker.fetch(request('/internal/runner/jobs/' + job.id + '/complete', {
    method: 'POST', token: env.RUNNER_TOKEN,
    body: { status: 'cancelled', summary: 'توقف العامل ونظف مساحة المهمة.' }
  }), env);
  assert.equal(acknowledged.status, 200);
  assert.equal(env.DB.generationJobs.get(job.id).status, 'cancelled');
  assert.equal(env.DB.auditLog.at(-1).values[1], 'runner_job_cancelled');
});

test('runner endpoints reject weak or incorrect credentials and oversized completion data', async () => {
  const env = makeEnv();
  env.RUNNER_TOKEN = 'runner-secret-that-is-at-least-32-characters';
  const wrong = await worker.fetch(request('/internal/runner/claim', {
    method: 'POST', token: 'wrong-token'
  }), env);
  assert.equal(wrong.status, 401);

  // An owner session is deliberately not interchangeable with runner auth.
  const ownerToken = await login(env);
  const ownerAsRunner = await worker.fetch(request('/internal/runner/claim', {
    method: 'POST', token: ownerToken
  }), env);
  assert.equal(ownerAsRunner.status, 401);

  const weakEnv = makeEnv();
  weakEnv.RUNNER_TOKEN = 'short';
  const weakToken = await worker.fetch(request('/internal/runner/claim', {
    method: 'POST', token: 'short'
  }), weakEnv);
  assert.equal(weakToken.status, 401);

  const created = await worker.fetch(request('/api/code/jobs', {
    method: 'POST', token: ownerToken, body: { prompt: 'مهمة اختبار' }
  }), env);
  const job = await created.json();
  const claim = await worker.fetch(request('/internal/runner/claim', {
    method: 'POST', token: env.RUNNER_TOKEN
  }), env);
  assert.equal(claim.status, 200);
  const oversized = await worker.fetch(request('/internal/runner/jobs/' + job.id + '/complete', {
    method: 'POST', token: env.RUNNER_TOKEN,
    body: { status: 'failed', summary: 'x'.repeat(5000) }
  }), env);
  assert.equal(oversized.status, 413);

  const oversizedWhitespace = await worker.fetch(new Request(
    'https://api.example.test/internal/runner/jobs/' + job.id + '/complete',
    { method: 'POST', headers: { authorization: 'Bearer ' + env.RUNNER_TOKEN, 'content-type': 'application/json' }, body: ' '.repeat(5000) }
  ), env);
  assert.equal(oversizedWhitespace.status, 413);

  const malformed = await worker.fetch(new Request(
    'https://api.example.test/internal/runner/jobs/' + job.id + '/complete',
    { method: 'POST', headers: { authorization: 'Bearer ' + env.RUNNER_TOKEN, 'content-type': 'application/json' }, body: '{' }
  ), env);
  assert.equal(malformed.status, 400);
});
