/**
 * Reusable Two-Account Socket.IO Integration Test (disposable DB only).
 *
 * Prerequisites:
 *   - Backend running at BASE_URL (default http://localhost:8080)
 *   - socket.io-client resolvable (e.g. from client/node_modules)
 *
 * Usage (Windows CMD):
 *   set ALLOW_DISPOSABLE=true&& node server\scripts\verify_socketio_two_accounts.js
 */
const path = require('path');

function loadSocketIoClient() {
  try {
    return require('socket.io-client').io;
  } catch {
    try {
      return require(path.join(__dirname, '../../client/node_modules/socket.io-client')).io;
    } catch {
      console.error('Could not resolve socket.io-client. Run from repo root with client/node_modules installed.');
      process.exit(1);
    }
  }
}

const io = loadSocketIoClient();
const BASE = (process.env.BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');

const results = [];
function record(name, pass, detail = '') {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function api(method, urlPath, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  let json = null;
  try { json = await res.json(); } catch { json = null; }
  return { status: res.status, json };
}

function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const s = io(BASE, {
      transports: ['websocket', 'polling'],
      auth: token ? { token } : undefined,
      reconnection: true,
      reconnectionAttempts: 2,
      timeout: 5000
    });
    const timer = setTimeout(() => { s.disconnect(); reject(new Error('timeout')); }, 6000);
    s.once('connect', () => { clearTimeout(timer); resolve(s); });
    s.once('connect_error', (err) => { clearTimeout(timer); s.disconnect(); reject(err); });
  });
}

async function main() {
  if (process.env.ALLOW_DISPOSABLE !== 'true') {
    console.log('Safety guard: set ALLOW_DISPOSABLE=true to run against a disposable test database.');
    process.exit(0);
  }

  // 1. Invalid JWT must be rejected
  try {
    await connectSocket('invalid.jwt.token');
    record('Invalid JWT rejected on Socket.IO handshake', false, 'unexpectedly connected');
  } catch (err) {
    record('Invalid JWT rejected on Socket.IO handshake', true, err.message);
  }

  const stamp = Date.now();
  const users = ['a', 'b', 'c'].map((tag) => ({
    name: `Socket Test ${tag.toUpperCase()}`,
    email: `sock_${tag}_${stamp}@example.com`,
    password: `SockPass_${stamp}_${tag}!`
  }));

  const tokens = [];
  for (const u of users) {
    const r = await api('POST', '/api/auth/register', { body: u });
    if (r.status !== 201 || !r.json?.token) {
      throw new Error(`Failed to register ${u.email}: HTTP ${r.status}`);
    }
    tokens.push(r.json.token);
  }
  const [tokA, tokB, tokC] = tokens;

  const comm = await api('POST', '/api/communities', {
    token: tokA,
    body: { name: `SockRoom_${stamp}`, description: 'two-account test' }
  });
  const commId = comm.json?._id;
  record('User A creates community', comm.status === 201 && Boolean(commId));

  await api('POST', `/api/communities/${commId}/join`, { token: tokB });

  const sockA = await connectSocket(tokA);
  const sockB = await connectSocket(tokB);
  const sockC = await connectSocket(tokC);
  record('Authenticated sockets A, B, C connect', true);

  try {
    // Non-member C must receive socketError
    const cErrPromise = new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 3000);
      sockC.once('socketError', (e) => { clearTimeout(t); resolve(e); });
    });
    sockC.emit('joinCommunity', commId);
    const cErr = await cErrPromise;
    record('Non-member C rejected from room', Boolean(cErr?.error), cErr?.error || 'no error emitted');

    // Authorized A and B join room
    sockA.emit('joinCommunity', commId);
    sockB.emit('joinCommunity', commId);
    await new Promise((r) => setTimeout(r, 300));

    // Real-time delivery + persistence
    const received = [];
    sockB.on('newMessage', (msg) => received.push(msg));

    const testText = `Hello from A ${stamp}`;
    const saved = await api('POST', `/api/communities/${commId}/messages`, {
      token: tokA,
      body: { text: testText }
    });
    sockA.emit('sendMessage', {
      communityId: commId,
      _id: saved.json?._id,
      text: saved.json?.text || testText,
      userName: 'Socket Test A'
    });

    await new Promise((r) => setTimeout(r, 500));
    record(
      'User B receives message in real time (no dupes)',
      received.length === 1 && received[0].text === testText,
      `received=${received.length}`
    );

    const history = await api('GET', `/api/communities/${commId}/messages`, { token: tokB });
    record(
      'Message persisted in MongoDB',
      history.status === 200 && Array.isArray(history.json) && history.json.some((m) => m.text === testText)
    );

    // Invalid oversized payload rejected
    const badErrPromise = new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 3000);
      sockA.once('socketError', (e) => { clearTimeout(t); resolve(e); });
    });
    sockA.emit('sendMessage', { communityId: commId, text: 'x'.repeat(2005) });
    const badErr = await badErrPromise;
    record('Oversized payload rejected', Boolean(badErr?.error), badErr?.error || 'no error emitted');

    // Cleanup community
    await api('DELETE', `/api/communities/${commId}`, { token: tokA });
  } finally {
    sockA.disconnect();
    sockB.disconnect();
    sockC.disconnect();
  }

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nSummary: ${passed}/${results.length} Socket.IO checks passed.`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((err) => {
  console.error('Socket.IO test failed:', err.message);
  process.exit(1);
});
