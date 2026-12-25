/**
 * Reusable Phase 2.3 Verification Script (zero extra dependencies — uses Node 18+ fetch).
 * Usage (from repository root in CMD / PowerShell / Git Bash):
 *   node server/scripts/verify_phase2_3.js
 *
 * Optional env vars:
 *   BASE_URL=http://localhost:8080
 *   TEST_EMAIL_A=audit_a@example.com
 *   TEST_PASS_A=StrongPass123!
 *   TEST_EMAIL_B=audit_b@example.com
 *   TEST_PASS_B=StrongPass123!
 */
const BASE = (process.env.BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');

const results = [];
function record(name, pass, detail = '') {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function req(method, path, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json, headers: res.headers };
}

async function main() {
  console.log(`Verifying FinAdvise backend at ${BASE}\n`);

  // 1. Removed demo route & unauthenticated 401 checks
  const addRes = await req('GET', '/api/add?a=2&b=3');
  record('GET /api/add returns 404', addRes.status === 404, `got ${addRes.status}`);

  const unauthChecks = [
    ['GET', '/api/communities'],
    ['GET', '/api/meetings/upcoming'],
    ['GET', '/api/meetings/user/bookmarks'],
    ['POST', '/api/financial-advice/chat', { message: 'hi' }],
    ['POST', '/api/voice-navigation/process-intent', { transcript: 'home' }],
    ['GET', '/api/media/news']
  ];
  for (const [m, p, b] of unauthChecks) {
    const r = await req(m, p, { body: b });
    record(`${m} ${p} (unauth) returns 401`, r.status === 401, `got ${r.status}`);
  }

  // 2. Register / Login disposable User A and User B (only if ALLOW_DISPOSABLE=true)
  if (process.env.ALLOW_DISPOSABLE !== 'true') {
    console.log('\nSkipping mutating auth/CRUD/IDOR tests (set ALLOW_DISPOSABLE=true to run against a disposable DB).');
  } else {
    const stamp = Date.now();
    const emailA = process.env.TEST_EMAIL_A || `audit_a_${stamp}@example.com`;
    const passA = process.env.TEST_PASS_A || `AuditPass_${stamp}_A!`;
    const emailB = process.env.TEST_EMAIL_B || `audit_b_${stamp}@example.com`;
    const passB = process.env.TEST_PASS_B || `AuditPass_${stamp}_B!`;

    const regA = await req('POST', '/api/auth/register', { body: { name: 'Audit A', email: emailA, password: passA } });
    record('Register User A (201)', regA.status === 201, `got ${regA.status}`);
    const dupA = await req('POST', '/api/auth/register', { body: { name: 'Audit A', email: emailA, password: passA } });
    record('Duplicate email rejected (400)', dupA.status === 400, `got ${dupA.status}`);
    const badLogin = await req('POST', '/api/auth/login', { body: { email: emailA, password: 'WrongPassword!' } });
    record('Wrong password rejected (401)', badLogin.status === 401, `got ${badLogin.status}`);

    const loginA = await req('POST', '/api/auth/login', { body: { email: emailA, password: passA } });
    const tokenA = loginA.json?.token;
    record('Login User A (200 + token)', loginA.status === 200 && Boolean(tokenA), `got ${loginA.status}`);

    const regB = await req('POST', '/api/auth/register', { body: { name: 'Audit B', email: emailB, password: passB } });
    const tokenB = regB.json?.token;
    record('Register User B (201 + token)', regB.status === 201 && Boolean(tokenB), `got ${regB.status}`);

    if (tokenA && tokenB) {
      // Invalid input checks
      const badChat = await req('POST', '/api/financial-advice/chat', { token: tokenA, body: { message: '' } });
      record('Invalid chat message returns 400', badChat.status === 400, `got ${badChat.status}`);
      const badVoice = await req('POST', '/api/voice-navigation/process-intent', { token: tokenA, body: { transcript: '' } });
      record('Invalid voice transcript returns 400', badVoice.status === 400, `got ${badVoice.status}`);

      // Community ownership, IDOR & owner-leave guard
      const comm = await req('POST', '/api/communities', {
        token: tokenA,
        body: { name: `AuditRoom_${stamp}`, description: 'temp test' }
      });
      const commId = comm.json?._id;
      record('User A creates community (201)', comm.status === 201 && Boolean(commId), `got ${comm.status}`);

      if (commId) {
        const ownerLeave = await req('POST', `/api/communities/${commId}/leave`, { token: tokenA });
        record('Owner cannot leave own community (400)', ownerLeave.status === 400, `got ${ownerLeave.status}`);

        const idorDel = await req('DELETE', `/api/communities/${commId}`, { token: tokenB });
        record('User B cannot delete User A community (403)', idorDel.status === 403, `got ${idorDel.status}`);

        const cleanDel = await req('DELETE', `/api/communities/${commId}`, { token: tokenA });
        record('User A deletes own community (200)', cleanDel.status === 200, `got ${cleanDel.status}`);
      }

      // Meeting ownership, bookmarks CRUD & cleanup
      const mtg = await req('POST', '/api/meetings', {
        token: tokenA,
        body: {
          title: `Audit Meeting ${stamp}`,
          description: 'temp',
          type: 'qna',
          date: '2027-01-15',
          time: '15:00',
          language: 'English'
        }
      });
      const mtgId = mtg.json?._id;
      record('User A creates meeting (201)', mtg.status === 201 && Boolean(mtgId), `got ${mtg.status}`);

      if (mtgId) {
        const bmAdd = await req('POST', `/api/meetings/${mtgId}/bookmark`, { token: tokenB });
        record('User B bookmarks meeting (200)', bmAdd.status === 200, `got ${bmAdd.status}`);
        const bmList = await req('GET', '/api/meetings/user/bookmarks', { token: tokenB });
        record(
          'User B sees bookmark',
          bmList.status === 200 && Array.isArray(bmList.json) && bmList.json.some((b) => String(b.sessionId) === String(mtgId)),
          `got ${bmList.status}`
        );
        const bmDel = await req('DELETE', `/api/meetings/${mtgId}/bookmark`, { token: tokenB });
        record('User B removes bookmark (200)', bmDel.status === 200, `got ${bmDel.status}`);

        const idorMtg = await req('DELETE', `/api/meetings/${mtgId}`, { token: tokenB });
        record('User B cannot delete User A meeting (403)', idorMtg.status === 403, `got ${idorMtg.status}`);

        const idorAtt = await req('GET', `/api/meetings/${mtgId}/attendees`, { token: tokenB });
        record('User B cannot view User A attendees (403)', idorAtt.status === 403, `got ${idorAtt.status}`);

        const cleanMtg = await req('DELETE', `/api/meetings/${mtgId}`, { token: tokenA });
        record('User A deletes own meeting (200)', cleanMtg.status === 200, `got ${cleanMtg.status}`);
      }
    }
  }

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nSummary: ${passed}/${results.length} checks passed.`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((err) => {
  console.error('Verification script error:', err.message);
  process.exit(1);
});
