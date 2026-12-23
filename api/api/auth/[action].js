import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { getFirebaseApp } from "../../lib/firebase.js";
import { requestCode, resetPassword, validEmail } from "../../lib/reset.js";
import { sendCode } from "../../lib/mail.js";

function json(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

export default async function handler(req, res) {
  const { action } = req.query;
  if (action !== "forgot" && action !== "reset") return json(res, 404, { success: false, error: "Not found" });
  if (req.method !== "POST") return json(res, 405, { success: false, error: "Method not allowed" });

  try {
    const app = getFirebaseApp();
    const db = getDatabase(app);
    const auth = getAuth(app);
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!validEmail(email)) return json(res, 400, { success: false, error: "Enter a valid email" });

    if (action === "forgot") {
      const ip = String(req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
      if (!(await requestCode({ db, auth, send: sendCode, email, ip }))) {
        return json(res, 429, { success: false, error: "Too many requests. Try again later" });
      }
      return json(res, 200, { success: true });
    }

    const code = String(req.body?.code || "").trim();
    const password = String(req.body?.password || "");
    if (!/^\d{6}$/.test(code)) return json(res, 400, { success: false, error: "Enter the 6 digit code" });
    if (password.length < 8 || password.length > 100) {
      return json(res, 400, { success: false, error: "Password must be at least 8 characters" });
    }
    if (!(await resetPassword({ db, auth, email, code, password }))) {
      return json(res, 400, { success: false, error: "Wrong or expired code" });
    }
    return json(res, 200, { success: true });
  } catch (error) {
    console.error("Auth action failed:", action, error.message);
    return json(res, 500, { success: false, error: "Something went wrong. Try again" });
  }
}
