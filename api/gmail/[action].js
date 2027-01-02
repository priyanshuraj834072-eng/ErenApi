import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { getFirebaseApp } from "../../lib/firebase.js";
import { encrypt, decrypt } from "../../lib/crypto.js";

import { ownerOf, MAX_ACCOUNTS } from "../../lib/accounts.js";
import { acctOf, kindOf } from "../../lib/apiKey.js";
import { testLogin } from "../../lib/imap.js";


function json(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

async function postForm(url, data) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(data)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

async function merchantUid(req, app) {
  const m = (req.headers.authorization || "").match(/^Bearer (.+)$/);
  if (!m) return null;
  try {
    return (await getAuth(app).verifyIdToken(m[1])).uid;
  } catch {
    return null;
  }
}

const slot = (k, n) => (k === "fam" ? n : n === 1 ? k : `${k}${n}`);

// Ek hi Gmail do account me na jude
async function alreadyUsed(db, acct, email) {
  // FamPay aur CWallet alag group hain: dono me wahi Gmail jud sakta hai
  const kind = kindOf(acct);
  const owner = ownerOf(acct);
  for (let n = 1; n <= MAX_ACCOUNTS; n++) {
    const other = acctOf(owner, slot(kind, n));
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
      const box = async (n) => {
        const acct = acctOf(owner, n);
        const [settings, key] = await Promise.all([
          db.ref(`merchantSettings/${acct}`).get(),
          db.ref(`merchantApiKeys/${acct}/status`).get()
        ]);
        const g = settings.val()?.gmail;
        const upi = settings.val()?.upi;
        return {
          account: n,
          email: g?.email || null,
          method: g ? (g.appPassword ? "password" : "google") : null,
          bank: settings.val()?.bank || null,
          upi: upi ? { id: upi.id, name: upi.name || null } : null,
          used: Boolean(g || upi || key.val())
        };
      };
      const all = await Promise.all(Array.from({ length: MAX_ACCOUNTS }, (_, i) => box(i + 1)));
      const cws = await Promise.all(Array.from({ length: MAX_ACCOUNTS }, (_, i) => box(slot("cw", i + 1))));
      const aps = await Promise.all(Array.from({ length: MAX_ACCOUNTS }, (_, i) => box(slot("ap", i + 1))));
      return json(res, 200, { success: true, max: MAX_ACCOUNTS, accounts: all, cws, aps });
    }

    if (action === "password") {
      if (req.method !== "POST") return json(res, 405, { success: false, error: "Method not allowed" });
      const owner = await merchantUid(req, app);
      if (!owner) return json(res, 401, { success: false, error: "Login required" });
      const uid = acctOf(owner, req.query.account);
      if (!uid) return json(res, 400, { success: false, error: "Invalid account" });
      const email = String(req.body?.email || "").trim().toLowerCase();
      const pass = String(req.body?.password || "").replace(/\s/g, "");
      if (!/^[^@\s]+@[^@\s]+$/.test(email) || !/^[a-zA-Z]{16}$/.test(pass)) {
        return json(res, 400, { success: false, error: "Enter your Gmail and the 16 letter App Password" });
      }
      const number = String(req.body?.account_number || "").trim();
      const ifsc = String(req.body?.ifsc || "").trim().toUpperCase();
      const airtel = kindOf(uid) === "ap";
      const holder = String(req.body?.account_name || "").trim();
      if (airtel && (holder.length < 2 || holder.length > 50)) {
        return json(res, 400, { success: false, error: "Enter the account holder name" });
      }
      if (airtel && (!/^\d{9,18}$/.test(number) || !/^AIRP0[A-Z0-9]{6}$/.test(ifsc))) {
        return json(res, 400, { success: false, error: "Enter your Airtel account number and IFSC (starts with AIRP0)" });
      }
      if (await alreadyUsed(db, uid, email)) return json(res, 400, { success: false, error: "This Gmail is already connected" });
      try { await testLogin(email, pass); }
      catch { return json(res, 400, { success: false, error: "Gmail login failed. Check the App Password" }); }
      await db.ref(`merchantSettings/${uid}/gmail`).set({ email, appPassword: encrypt(pass), connectedAt: Date.now() });
      if (airtel) await db.ref(`merchantSettings/${uid}/bank`).set({ number, ifsc, name: holder });
      return json(res, 200, { success: true, connected: true, email });
    }

    // 3. Is Gmail connected? (for the dashboard)
    if (action === "status") {
      if (req.method !== "GET") return json(res, 405, { success: false, error: "Method not allowed" });
      const owner = await merchantUid(req, app);
      if (!owner) return json(res, 401, { success: false, error: "Login required" });
      const uid = acctOf(owner, req.query.account);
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
      const uid = acctOf(owner, req.query.account);
      if (!uid) return json(res, 400, { success: false, error: "Invalid account" });
      const ref = db.ref(`merchantSettings/${uid}/gmail`);
      const v = (await ref.get()).val();
      if (v && v.refreshToken) {
        try {
          await postForm("https://oauth2.googleapis.com/revoke", { token: decrypt(v.refreshToken) });
        } catch {
          // revoking is best effort; the stored token is deleted below either way
        }
      }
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
