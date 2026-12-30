import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { getFirebaseApp } from "../../lib/firebase.js";
import { encrypt } from "../../lib/crypto.js";

import { accountId, ownerOf, MAX_ACCOUNTS } from "../../lib/accounts.js";
import { testLogin } from "../../lib/imap.js";

function json(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

async function merchantUid(req, app) {
  const m = (req.headers.authorization || "").match(/^Bearer (.+)$/);
  if (!m) return null;
  try {
    const t = await getAuth(app).verifyIdToken(m[1]);
    return t.email_verified ? t.uid : null;
  } catch {
    return null;
  }
}

// Ek hi Gmail do account me na jude
async function alreadyUsed(db, acct, email) {
  const owner = ownerOf(acct);
  for (let n = 1; n <= MAX_ACCOUNTS; n++) {
    const other = accountId(owner, n);
    if (other === acct) continue;
    const g = (await db.ref(`merchantSettings/${other}/gmail`).get()).val();
    if (g?.email?.toLowerCase() === email.toLowerCase()) return true;
  }
  return false;
}

export default async function handler(req, res) {
  const action = req.query.action;

  try {
    const app = getFirebaseApp();
    const db = getDatabase(app);

    // Dashboard ke saare account box
    if (action === "accounts") {
      if (req.method !== "GET") return json(res, 405, { success: false, error: "Method not allowed" });
      const owner = await merchantUid(req, app);
      if (!owner) return json(res, 401, { success: false, error: "Login required" });
      const all = await Promise.all(Array.from({ length: MAX_ACCOUNTS }, async (_, i) => {
        const acct = accountId(owner, i + 1);
        const [settings, key] = await Promise.all([
          db.ref(`merchantSettings/${acct}`).get(),
          db.ref(`merchantApiKeys/${acct}/status`).get()
        ]);
        const g = settings.val()?.gmail;
        const upi = settings.val()?.upi;
        return {
          account: i + 1,
          email: g?.email || null,
          method: g ? (g.appPassword ? "password" : "google") : null,
          upi: upi ? { id: upi.id, name: upi.name || null } : null,
          used: Boolean(g || upi || key.val())
        };
      }));
      return json(res, 200, { success: true, max: MAX_ACCOUNTS, accounts: all });
    }

    if (action === "password") {
      if (req.method !== "POST") return json(res, 405, { success: false, error: "Method not allowed" });
      const owner = await merchantUid(req, app);
      if (!owner) return json(res, 401, { success: false, error: "Login required" });
      const uid = accountId(owner, req.query.account);
      if (!uid) return json(res, 400, { success: false, error: "Invalid account" });
      const email = String(req.body?.email || "").trim().toLowerCase();
      const pass = String(req.body?.password || "").replace(/\s/g, "");
      if (!/^[^@\s]+@[^@\s]+$/.test(email) || !/^[a-zA-Z]{16}$/.test(pass)) {
        return json(res, 400, { success: false, error: "Enter your Gmail and the 16 letter App Password" });
      }
      if (await alreadyUsed(db, uid, email)) return json(res, 400, { success: false, error: "This Gmail is already connected" });
      try { await testLogin(email, pass); }
      catch { return json(res, 400, { success: false, error: "Gmail login failed. Check the App Password" }); }
      await db.ref(`merchantSettings/${uid}/gmail`).set({ email, appPassword: encrypt(pass), connectedAt: Date.now() });
      return json(res, 200, { success: true, connected: true, email });
    }

    // 3. Is Gmail connected? (for the dashboard)
    if (action === "status") {
      if (req.method !== "GET") return json(res, 405, { success: false, error: "Method not allowed" });
      const owner = await merchantUid(req, app);
      if (!owner) return json(res, 401, { success: false, error: "Login required" });
      const uid = accountId(owner, req.query.account);
      if (!uid) return json(res, 400, { success: false, error: "Invalid account" });
      const v = (await db.ref(`merchantSettings/${uid}/gmail`).get()).val();
      return json(res, 200, {
        success: true,
        connected: Boolean(v && (v.refreshToken || v.appPassword)),
        email: v ? v.email : null,
        connected_at: v ? v.connectedAt : null
      });
    }

    // 4. Disconnect
    if (action === "disconnect") {
      if (req.method !== "POST") return json(res, 405, { success: false, error: "Method not allowed" });
      const owner = await merchantUid(req, app);
      if (!owner) return json(res, 401, { success: false, error: "Login required" });
      const uid = accountId(owner, req.query.account);
      if (!uid) return json(res, 400, { success: false, error: "Invalid account" });
      const ref = db.ref(`merchantSettings/${uid}/gmail`);
      await ref.remove();
      // Extra account ka poora box hatta hai: UPI aur API key bhi
      if (uid !== owner) {
        await db.ref(`merchantSettings/${uid}`).remove();
        await db.ref(`merchantApiKeys/${uid}`).remove();
      }
      return json(res, 200, { success: true });
    }

    return json(res, 404, { success: false, error: "Not found" });
  } catch (error) {
    console.error("Gmail action failed:", action, error.message);
    return json(res, 500, { success: false, error: "Gmail request failed" });
  }
}
