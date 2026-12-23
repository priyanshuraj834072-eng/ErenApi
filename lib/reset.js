// Forgot password: emails a 6 digit code, then sets the new password.
import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";

const TTL_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_SENDS = 5; // per email per hour
const MAX_IP_SENDS = 15; // per IP per hour
const MAX_TRIES = 5; // wrong codes per sent code

const sha = (t) => createHash("sha256").update(t).digest("hex");

function codeHash(email, code) {
  const s = process.env.KEY_ENCRYPTION_SECRET;
  if (!s || s.length < 32) throw new Error("KEY_ENCRYPTION_SECRET is missing or too short");
  return createHmac("sha256", s + ":otp").update(`${email}:${code}`).digest("hex");
}

export const validEmail = (e) => e.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

async function allowIp(db, ip, now) {
  const tx = await db.ref(`otpIp/${sha(ip)}`).transaction((cur) => {
    if (!cur || now - cur.start > HOUR_MS) return { start: now, count: 1 };
    if (cur.count >= MAX_IP_SENDS) return undefined;
    return { start: cur.start, count: cur.count + 1 };
  });
  return tx.committed;
}

// The answer is the same whether or not the account exists
export async function requestCode({ db, auth, send, email, ip, now = Date.now() }) {
  if (!(await allowIp(db, ip, now))) return false;

  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const tx = await db.ref(`passwordResets/${sha(email)}`).transaction((cur) => {
    const fresh = !cur || now - cur.windowStart > HOUR_MS;
    if (cur && now - cur.sentAt < COOLDOWN_MS) return undefined;
    if (!fresh && cur.sends >= MAX_SENDS) return undefined;
    return {
      hash: codeHash(email, code),
      expiresAt: now + TTL_MS,
      sentAt: now,
      windowStart: fresh ? now : cur.windowStart,
      sends: fresh ? 1 : cur.sends + 1,
      tries: 0
    };
  });
  if (!tx.committed) return true;

  try {
    await auth.getUserByEmail(email);
  } catch (e) {
    if (e.code === "auth/user-not-found") return true;
    throw e;
  }
  await send(email, code);
  return true;
}

export async function resetPassword({ db, auth, email, code, password, now = Date.now() }) {
  const ref = db.ref(`passwordResets/${sha(email)}`);
  const given = Buffer.from(codeHash(email, code));
  let ok = false;

  // Counting the try and checking the code happen in one transaction
  await ref.transaction((cur) => {
    ok = false;
    if (!cur) return cur;
    if (!cur.hash || now > cur.expiresAt || cur.tries >= MAX_TRIES) return cur;
    const stored = Buffer.from(cur.hash);
    ok = stored.length === given.length && timingSafeEqual(stored, given);
    // a correct code is used up at once
    return ok ? { ...cur, hash: null } : { ...cur, tries: cur.tries + 1 };
  });
  if (!ok) return false;

  const user = await auth.getUserByEmail(email);
  await auth.updateUser(user.uid, { password, emailVerified: true });
  await auth.revokeRefreshTokens(user.uid);
  return true;
}
