import { getDatabase } from "firebase-admin/database";
import { getFirebaseApp } from "../../../lib/firebase.js";
import { authenticateApiKey } from "../../../lib/apiKey.js";
import { ownerOf, slotOf } from "../../../lib/accounts.js";
import { searchMails, GmailNotConnectedError } from "../../../lib/gmail.js";
import { parseCwalletEmail } from "../../../lib/cwalletParser.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const SENDERS = (process.env.CWALLET_SENDERS || "cwallet.com").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

function reply(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return reply(res, 405, { success: false, message: "Method not allowed" });
  }
  try {
    const db = getDatabase(getFirebaseApp());
    const uid = await authenticateApiKey(req, db);
    if (!uid) return reply(res, 401, { success: false, message: "Invalid API key" });

    if (process.env.SKIP_SUBSCRIPTION_CHECK !== "true") {
      const sub = (await db.ref(`merchants/${ownerOf(uid)}/subscription`).get()).val();
      if (!(sub && Number(sub.expiresAt) > Date.now())) {
        return reply(res, 402, { success: false, message: "Subscription inactive. Renew to keep verifying payments." });
      }
    }

    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { body = null; }
    }
    const txid = String(body?.txid ?? "").trim();
    const coin = String(body?.coin || "USDT").trim().toUpperCase();
    const amount = body?.amount == null ? null : Number(body.amount);
    if (!/^[A-Za-z0-9]{16,128}$/.test(txid)) return reply(res, 400, { success: false, message: "Send a valid txid" });
    if (amount !== null && (!Number.isFinite(amount) || amount <= 0)) {
      return reply(res, 400, { success: false, message: "amount must be a positive number" });
    }

    let match = null, mismatch = null;
    for (const raw of await searchMails(uid, txid, SENDERS)) {
      const p = parseCwalletEmail(raw);
      if (!p || p.txid.toLowerCase() !== txid.toLowerCase()) continue;
      if (p.date && Date.now() - new Date(p.date).getTime() > DAY_MS) continue;
      if (p.coin !== coin) { mismatch = "coin"; continue; }
      if (amount !== null && Math.abs(p.amount - amount) > 1e-8) { mismatch = "amount"; continue; }
      match = p;
      break;
    }
    if (!match) {
      return reply(res, 200, {
        success: true,
        received: false,
        message: mismatch ? `A deposit was found but the ${mismatch} does not match` : "No matching deposit found in the last 24 hours"
      });
    }

    // Ek TXID sirf ek baar verify hota hai. FamPay (INR) list se alag node.
    const result = await db.ref(`cwalletPayments/${ownerOf(uid)}/${match.txid.toLowerCase()}`).transaction((current) =>
      current ? undefined : { verifiedAt: Date.now(), account: slotOf(uid), amount: match.amount, coin: match.coin, date: match.date });
    if (!result.committed) {
      return reply(res, 200, { success: true, received: false, already_verified: true, message: "Payment was already verified" });
    }
    return reply(res, 200, {
      success: true, received: true, amount: match.amount, coin: match.coin,
      txid: match.txid, date: match.date, message: "Payment received successfully"
    });
  } catch (error) {
    if (error instanceof GmailNotConnectedError) {
      return reply(res, 500, { success: false, message: "Gmail is not connected for this account" });
    }
    console.error("CWallet verification failed:", error.message);
    return reply(res, 500, { success: false, message: "Verification failed on our side" });
  }
}
