import { createHash, randomInt } from "node:crypto";
const h = (s) => createHash("sha256").update(s + process.env.KEY_ENCRYPTION_SECRET).digest("hex");

// 1 code per minute per email, 10 per hour per IP
export async function sendOtp({ db, send, email, ip, now = Date.now() }) {
  const hit = await db.ref(`otpIp/${h(ip)}`).transaction((c) => {
    if (!c || now - c.start > 3600000) return { start: now, n: 1 };
    return c.n >= 10 ? undefined : { start: c.start, n: c.n + 1 };
  });
  if (!hit.committed) return false;
  const code = String(randomInt(100000, 1000000));
  const tx = await db.ref(`otp/${h(email)}`).transaction((c) =>
    c && now - c.sentAt < 60000 ? undefined : { code: h(email + code), sentAt: now, tries: 0 });
  if (!tx.committed) return false;
  await send(email, code);
  return true;
}

// Valid for 10 minutes, 5 tries, single use
export async function checkOtp({ db, email, code, now = Date.now() }) {
  let ok = false;
  await db.ref(`otp/${h(email)}`).transaction((c) => {
    ok = false;
    if (!c) return c;
    if (now - c.sentAt > 600000 || c.tries >= 5) return c;
    if (c.code === h(email + code)) { ok = true; return null; }
    return { ...c, tries: c.tries + 1 };
  });
  return ok;
}
