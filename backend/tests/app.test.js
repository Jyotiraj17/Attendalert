import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_for_unit_tests_123456';
process.env.WHATSAPP_VERIFY_TOKEN = 'test_verify_token';

const { createApp } = await import('../src/app.js');

let server;
let baseUrl;

async function req(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

describe('Express App Middleware & Route Protection', () => {
  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('returns consistent JSON 404 for unknown routes', async () => {
    const { status, json } = await req('/api/does-not-exist');
    assert.equal(status, 404);
    assert.equal(json.success, false);
    assert.match(json.message, /Route not found/);
  });

  it('returns 503 degraded health check when MongoDB is not connected', async () => {
    const { status, json } = await req('/api/health');
    assert.equal(status, 503);
    assert.equal(json.data.database, 'disconnected');
    assert.equal(json.data.timezone, 'Asia/Kolkata');
  });

  it('blocks unauthenticated access to protected routes with 401', async () => {
    for (const path of [
      '/api/auth/me',
      '/api/users',
      '/api/students',
      '/api/batches',
      '/api/attendance',
      '/api/notifications',
      '/api/notifications/provider-status',
      '/api/parent/responses',
      '/api/reports/daily',
      '/api/settings',
    ]) {
      const { status, json } = await req(path);
      assert.equal(status, 401, `Expected 401 for ${path}`);
      assert.equal(json.success, false);
    }
  });

  it('validates login payload and returns 400 with field errors', async () => {
    const { status, json } = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'not-an-email', password: '' }),
    });
    assert.equal(status, 400);
    assert.equal(json.success, false);
    assert.ok(Array.isArray(json.errors) && json.errors.length >= 2);
  });

  it('rejects invalid login role with 400', async () => {
    const { status, json } = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@example.com', password: 'Password123', role: 'owner' }),
    });
    assert.equal(status, 400);
    assert.equal(json.success, false);
  });

  it('validates forgot-password payload', async () => {
    const { status, json } = await req('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: 'bad' }),
    });
    assert.equal(status, 400);
    assert.equal(json.success, false);
  });

  it('validates reset-password token length and password strength', async () => {
    const { status, json } = await req('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token: 'short', newPassword: 'weak' }),
    });
    assert.equal(status, 400);
    assert.equal(json.success, false);
    assert.ok(json.errors.length >= 2);
  });

  it('handles WhatsApp webhook GET verification challenge', async () => {
    const ok = await req('/api/notifications/webhook?hub.mode=subscribe&hub.verify_token=test_verify_token&hub.challenge=12345');
    assert.equal(ok.status, 200);
    assert.equal(ok.text, '12345');

    const fail = await req('/api/notifications/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345');
    assert.equal(fail.status, 403);
  });

  it('blocks unauthenticated POST to /api/notifications/test-email', async () => {
    const { status, json } = await req('/api/notifications/test-email', {
      method: 'POST',
      body: JSON.stringify({ to: 'parent@example.com' }),
    });
    assert.equal(status, 401);
    assert.equal(json.success, false);
  });

  it('blocks unauthenticated POST to temporary /api/test-email', async () => {
    const { status, json } = await req('/api/test-email', {
      method: 'POST',
      body: JSON.stringify({ to: 'parent@example.com' }),
    });
    assert.equal(status, 401);
    assert.equal(json.success, false);
  });
});
