import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { getFirebaseApp } from "../../lib/firebase.js";
import { encrypt, decrypt, signState, verifyState } from "../../lib/crypto.js";

import { accountId, ownerOf, MAX_ACCOUNTS } from "../../lib/accounts.js";
import { testLogin } from "../../lib/imap.js";

const SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
// The redirect link always uses the website the merchant is on (it must be added in Google Cloud)
const redirectUriFor = (req) =>
  process.env.GMAIL_REDIRECT_URI || `https://${req.headers.host}/api/gmail/callback`;

function json(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

function redirect(res, to) {
  res.setHeader("Cache-Control", "no-store");
  res.writeHead(302, { Location: to });
  return res.end();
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

    // 1. The dashboard asks for the Google permission link
    if (action === "start") {
      if (req.method !== "POST") return json(res, 405, { success: false, error: "Method not allowed" });
      const owner = await merchantUid(req, app);
      if (!owner) return json(res, 401, { success: false, error: "Login required" });
      const uid = accountId(owner, req.query.account);
      if (!uid) return json(res, 400, { success: false, error: "Invalid account" });
      if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return json(res, 500, { success: false, error: "Gmail is not configured on the server" });
      }

      const state = signState({ uid, exp: Date.now() + 10 * 60 * 1000 });
      const url =
        "https://accounts.google.com/o/oauth2/v2/auth?" +
        new URLSearchParams({
          client_id: process.env.GOOGLE_CLIENT_ID,
          redirect_uri: redirectUriFor(req),
          response_type: "code",
          scope: SCOPE,
          access_type: "offline",
          prompt: "consent",
          state
        });
      return json(res, 200, { success: true, url });
    }

    // 2. Google sends the merchant back here after they allow access
    if (action === "callback") {
      if (req.method !== "GET") return json(res, 405, { success: false, error: "Method not allowed" });
      if (req.query.error) return redirect(res, "/?gmail=denied#get-started");

      const st = verifyState(req.query.state);
      const code = req.query.code;
      if (!st || typeof code !== "string") return redirect(res, "/?gmail=error#get-started");

      const tokens = await postForm("https://oauth2.googleapis.com/token", {
        code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUriFor(req),
        grant_type: "authorization_code"
      });

      if (!tokens.refresh_token) return redirect(res, "/?gmail=error#get-started");
      if (!String(tokens.scope || "").includes("gmail.readonly")) {
        return redirect(res, "/?gmail=noscope#get-started");
      }

      const pr = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
        headers: { Authorization: `Bearer ${tokens.access_token}` }
      });
      const profile = await pr.json().catch(() => ({}));
      if (!pr.ok || !profile.emailAddress) return redirect(res, "/?gmail=error#get-started");

      if (await alreadyUsed(db, st.uid, profile.emailAddress)) return redirect(res, "/?gmail=duplicate#get-started");

      await db.ref(`merchantSettings/${st.uid}/gmail`).set({
        email: profile.emailAddress,
        refreshToken: encrypt(tokens.refresh_token),
        connectedAt: Date.now()
      });
      return redirect(res, "/?gmail=connected#get-started");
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
    if (action === "callback") return redirect(res, "/?gmail=error#get-started");
    return json(res, 500, { success: false, error: "Gmail request failed" });
  }
}
