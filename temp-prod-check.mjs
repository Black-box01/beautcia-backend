// Temporary production diagnosis. Deleted after use.
import 'dotenv/config';
import pg from 'pg';
import bcrypt from 'bcrypt';

const BASE = process.env.PROD_BASE || 'https://beautcia-backend.vercel.app';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: true });
await c.connect();

const hash = await bcrypt.hash('TestPush123!', 10);
const ins = await c.query(
  `INSERT INTO "User" (id, email, password, name, role, "isEmailVerified")
   VALUES (gen_random_uuid(), 'prod.diag.probe@test.local', $1, 'Prod Diag Probe', 'super_admin', true)
   RETURNING id`,
  [hash],
);
const uid = ins.rows[0].id;
try {
  const login = await (
    await fetch(BASE + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'prod.diag.probe@test.local', password: 'TestPush123!' }),
    })
  ).json();
  const token = login.token || login.accessToken;
  const H = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };

  // Full send-push result incl. error message
  const ios = (await c.query(`SELECT id FROM "User" WHERE email = 'djdewofa@gmail.com'`)).rows[0];
  const r1 = await (
    await fetch(BASE + '/notifications/admin/send-push', {
      method: 'POST',
      headers: H,
      body: JSON.stringify({ title: 'PROD diag', body: 'diagnosis', targetUsers: [ios.id] }),
    })
  ).json();
  console.log('SEND-PUSH result[0]:', JSON.stringify(r1.results?.[0]));

  // GET history: inspect full response headers + body
  const histRes = await fetch(BASE + '/notifications/history?limit=3&cb=' + Date.now(), {
    headers: { Authorization: 'Bearer ' + token },
  });
  console.log('HISTORY status=' + histRes.status);
  for (const [k, v] of histRes.headers) if (/vercel|cache|auth|www/i.test(k)) console.log('  hdr', k + ':', v);
  console.log('HISTORY body:', (await histRes.text()).slice(0, 300));
} finally {
  await c.query(`DELETE FROM "User" WHERE id = $1`, [uid]);
  console.log('probe deleted');
  await c.end();
}
