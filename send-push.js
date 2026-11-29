// notice.json에 새로 생긴 알림을 Firebase(FCM)로 모든 휴대폰에 보내기 (패키지 설치 없음, Node 18+)
// 필요: 환경변수 FCM_SERVICE_ACCOUNT = Firebase 서비스 계정 키(JSON 전체)
const fs = require('fs'), crypto = require('crypto'), { execSync } = require('child_process');
const FCM_BASE = process.env.FCM_BASE || 'https://fcm.googleapis.com';
function load(rev) {
  try { return JSON.parse(rev ? execSync('git show ' + rev + ':notice.json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString() : fs.readFileSync('notice.json', 'utf8')); }
  catch (e) { return { alerts: [] }; }
}
const b64u = b => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
async function token(sa) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: sa.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = b64u(crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), sa.private_key));
  const r = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + head + '.' + body + '.' + sig });
  const j = await r.json(); if (!j.access_token) throw new Error('토큰 발급 실패: ' + JSON.stringify(j)); return j.access_token;
}
(async () => {
  const raw = process.env.FCM_SERVICE_ACCOUNT;
  if (!raw) { console.log('FCM_SERVICE_ACCOUNT 비밀값이 없어서 휴대폰 알림은 건너뜀'); return; }
  const sa = JSON.parse(raw);
  const old = new Set((load(process.env.BEFORE || 'HEAD~1').alerts || []).map(a => a.id));
  const now = Date.now();
  const fresh = (load().alerts || []).filter(a => a && a.id && !old.has(a.id) && a.push !== false && (!a.until || Date.parse(a.until) > now));
  if (!fresh.length) { console.log('새 알림 없음'); return; }
  const tk = await token(sa);
  for (const a of fresh) {
    const title = 'G@Y Archive · ' + String(a.title || '알림').slice(0, 40);
    const body = String(a.body || '').replace(/\s+/g, ' ').slice(0, 150) + (a.gift ? ' 🎁 선물 도착!' : '');
    const msg = { message: { topic: 'all', notification: { title, body },
      android: { priority: 'HIGH', notification: { channel_id: 'gay_notice', icon: 'ic_stat_gay', color: '#2a8cff', tag: String(a.id), default_sound: true } },
      data: { id: String(a.id) } } };
    const r = await fetch(FCM_BASE + '/v1/projects/' + sa.project_id + '/messages:send', { method: 'POST',
      headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify(msg) });
    const t = await r.text();
    console.log((r.ok ? '보냄 ✓ ' : '실패 ✗ ') + a.id + ' · ' + title + (r.ok ? '' : ' · ' + t));
    if (!r.ok) process.exitCode = 1;
  }
})().catch(e => { console.error(e.message || e); process.exit(1); });
