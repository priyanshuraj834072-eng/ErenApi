import { getDatabase } from "firebase-admin/database";
import { getFirebaseApp } from "../../../lib/firebase.js";
import { authenticateApiKey } from "../../../lib/apiKey.js";
import { parseFamPayEmail, parseCwalletEmail, parseAirtelEmail } from "../../../lib/emailParser.js";
import { searchPaymentEmails, searchMails, GmailNotConnectedError } from "../../../lib/gmail.js";
import { compareNames } from "../../../lib/nameMatch.js";

import { ownerOf, slotOf } from "../../../lib/accounts.js";

const AP_SENDERS = (process.env.AIRTEL_SENDERS || "airtel.bank.in").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
const DAY_MS = 24 * 60 * 60 * 1000;
const CW_SENDERS = (process.env.CWALLET_SENDERS || "cwallet.com").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);

function reply(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

async function subscriptionActive(db, uid) {
  if (process.env.PAID_MODE !== "true") return true; // abhi free hai. Paid karna ho to PAID_MODE=true set karo
  const sub = (await db.ref(`merchants/${uid}/subscription`).get()).val();
  return Boolean(sub && Number(sub.expiresAt) > Date.now());
}

// CWallet: /api/v1/cwallet/verify (vercel.json rewrite se yahin aata hai)
async function verifyCwallet(req, res, db, uid) {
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
  for (const raw of await searchMails(uid, txid, CW_SENDERS)) {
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
    current ? undefined : { verifiedAt: Date.now(), account: uid.split("~")[1], amount: match.amount, coin: match.coin, date: match.date });
  if (!result.committed) {
    return reply(res, 200, { success: true, received: false, already_verified: true, message: "Payment was already verified" });
  }
  return reply(res, 200, {
    success: true, received: true, amount: match.amount, coin: match.coin,
    txid: match.txid, date: match.date, message: "Payment received successfully"
  });
}

// Airtel: /api/v1/airtel/verify
async function verifyAirtel(req, res, db, uid) {
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const utr = String(body?.utr ?? "").trim();
  const amount = Number(body?.amount);
  if (!/^\d{8,30}$/.test(utr)) return reply(res, 400, { success: false, message: "Send a valid utr" });
  if (!Number.isFinite(amount) || amount <= 0) return reply(res, 400, { success: false, message: "Send the amount" });
  const bank = (await db.ref(`merchantSettings/${uid}/bank`).get()).val();
  if (!bank) return reply(res, 400, { success: false, message: "Connect your Airtel account first" });

  const match = (await searchMails(uid, utr, AP_SENDERS)).map(parseAirtelEmail).find((p) =>
    p && p.utr === utr && bank.number.endsWith(p.last4) && Math.abs(p.amount - amount) < 0.001 &&
    !(p.date && Date.now() - Date.parse(p.date) > DAY_MS));
  if (!match) return reply(res, 200, { success: true, received: false, message: "No matching payment found in the last 24 hours" });

  const result = await db.ref(`airtelPayments/${ownerOf(uid)}/${utr}`).transaction((cur) =>
    cur ? undefined : { verifiedAt: Date.now(), account: uid.split("~")[1], amount: match.amount, date: match.date });
  if (!result.committed) return reply(res, 200, { success: true, received: false, already_verified: true, message: "Payment was already verified" });
  return reply(res, 200, { success: true, received: true, amount: match.amount, currency: "INR", utr, date: match.date, message: "Payment received successfully" });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return reply(res, 405, { success: false, message: "Method not allowed" });
  }

  try {
    const db = getDatabase(getFirebaseApp());

    const cw = req.query?.gw === "cw";
    const ap = req.query?.gw === "ap";
    const uid = await authenticateApiKey(req, db, cw ? "cw" : ap ? "ap" : "fam");
    if (!uid) return reply(res, 401, { success: false, message: cw ? "Invalid API key. Use the key from the CWallet section." : "Invalid API key" });

    if (!(await subscriptionActive(db, ownerOf(uid)))) {
      return reply(res, 402, { success: false, message: "Subscription inactive. Renew to keep verifying payments." });
    }

    if (cw) return await verifyCwallet(req, res, db, uid);
    if (ap) return await verifyAirtel(req, res, db, uid);

    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { body = null; }
    }
    if (!body || typeof body !== "object") {
      return reply(res, 400, { success: false, message: "Request body must be valid JSON" });
    }

    const utr = body.utr == null ? null : String(body.utr).trim().toUpperCase();
    const transactionId = body.transaction_id == null ? null : String(body.transaction_id).trim().toUpperCase();
    const amount = body.amount == null ? null : Number(body.amount);
    const expectedName = body.expected_name == null ? null : String(body.expected_name).trim();
    const strictName = body.strict_name === true;

    if (!utr && !transactionId) {
      return reply(res, 400, { success: false, message: "Send utr or transaction_id" });
    }
    if (utr && !/^[A-Z0-9]{8,30}$/.test(utr)) {
      return reply(res, 400, { success: false, message: "utr format is invalid" });
    }
    if (transactionId && !/^[A-Z0-9]{8,40}$/.test(transactionId)) {
      return reply(res, 400, { success: false, message: "transaction_id format is invalid" });
    }
    if (amount !== null && (!Number.isFinite(amount) || amount <= 0)) {
      return reply(res, 400, { success: false, message: "amount must be a positive number" });
    }

    if (expectedName !== null && (expectedName.length < 2 || expectedName.length > 100)) {
      return reply(res, 400, { success: false, message: "expected_name must be 2 to 100 characters" });
    }

    // Look in the merchant's own inbox
    const emails = await searchPaymentEmails(uid, { utr, transactionId });

    const now = Date.now();
    let match = null;
    let amountMismatch = false;

    for (const raw of emails) {
      const p = parseFamPayEmail(raw);
      if (!p) continue;
      if (utr && p.utr !== utr) continue;
      if (transactionId && p.transactionId !== transactionId) continue;
      if (p.date && now - new Date(p.date).getTime() > DAY_MS) continue;
      if (amount !== null && Math.abs(p.amount - amount) > 0.001) { amountMismatch = true; continue; }
      match = p;
      break;
    }

    if (!match) {
      return reply(res, 200, {
        success: true,
        received: false,
        message: amountMismatch
          ? "A payment was found but the amount does not match"
          : "No matching payment found in the last 24 hours"
      });
    }

    // Optional name check: compare the customer's KYC name with the payer name
    let nameMatch = null;
    if (expectedName !== null) {
      nameMatch = compareNames(expectedName, match.senderName);
      const ok = strictName ? nameMatch === "full" : nameMatch !== "none";
      if (!ok) {
        // Payment is NOT marked as used, so a correct retry can still succeed
        return reply(res, 200, {
          success: true,
          received: false,
          name_match: nameMatch,
          sender_name: match.senderName,
          message: "Payment found but the payer name does not match"
        });
      }
    }

    // Duplicate protection: only the first verification of a payment succeeds
    const paymentKey = (match.transactionId || match.utr).replace(/[.#$/\[\]]/g, "_");
    const result = await db.ref(`verifiedPayments/${ownerOf(uid)}/${paymentKey}`).transaction((current) => {
      if (current) return undefined; // already exists: abort
      return {
        verifiedAt: Date.now(),
        account: slotOf(uid),
        amount: match.amount,
        utr: match.utr,
        transactionId: match.transactionId,
        senderName: match.senderName,
        paymentDate: match.date
      };
    });

    if (!result.committed) {
      return reply(res, 200, {
        success: true,
        received: false,
        already_verified: true,
        message: "Payment was already verified"
      });
    }

    return reply(res, 200, {
      success: true,
      received: true,
      amount: match.amount,
      currency: "INR",
      transaction_id: match.transactionId,
      utr: match.utr,
      sender_name: match.senderName,
      date: match.date,
      ...(nameMatch ? { name_match: nameMatch } : {}),
      message: "Payment received successfully"
    });
  } catch (error) {
    if (error instanceof GmailNotConnectedError) {
      return reply(res, 500, { success: false, message: "Gmail is not connected for this account" });
    }
    console.error("Payment verification failed:", error.message);
    return reply(res, 500, { success: false, message: "Verification failed on our side" });
  }
}
