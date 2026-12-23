import { randomBytes } from "node:crypto";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { getFirebaseApp } from "../lib/firebase.js";
import { parseFamPayEmail } from "../lib/emailParser.js";
import { searchPaymentEmails, GmailNotConnectedError } from "../lib/gmail.js";
import { subscriptionActive } from "../lib/orders.js";

import { accountId, ownerOf, slotOf } from "../lib/accounts.js";

const send = (res, status, body) => res.status(status).json(body);
const fail = (res, status, message) => send(res, status, { success: false, message });
const statusOf = (v) => v.status === "pending" && Date.now() > v.expiresAt ? "expired" : v.status;
const view = (id, v) => ({ id, amount: v.amount, title: v.title, customer: v.customer || null, status: statusOf(v), created_at: v.createdAt });

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const app = getFirebaseApp(), db = getDatabase(app);
    const body = (typeof req.body === "string" ? JSON.parse(req.body) : req.body) || {};
    const id = String(req.query.id || "");

    // ---- customer side (public, needs only the link) ----
    if (id) {
      if (!/^[a-f0-9]{24}$/.test(id)) return fail(res, 404, "Invoice not found");
      const ref = db.ref(`invoices/${id}`);
      const inv = (await ref.get()).val();
      if (!inv) return fail(res, 404, "Invoice not found");
      if (req.method === "GET") {
        const { uid, ...rest } = inv;
        return send(res, 200, { success: true, ...view(id, rest), upi: inv.upi, payee: inv.payee });
      }
      if (req.method !== "POST") return fail(res, 405, "Method not allowed");
      if (statusOf(inv) !== "pending") return fail(res, 400, "This invoice is " + statusOf(inv));
      const utr = String(body.utr || "").trim().toUpperCase();
      if (!/^[A-Z0-9]{8,40}$/.test(utr)) return fail(res, 400, "Enter a valid UTR or transaction ID");

      // at most 10 tries per invoice, 5 seconds apart
      const now = Date.now();
      const lim = await db.ref(`invoiceTries/${id}`).transaction((c) =>
        c && (c.n >= 10 || now - c.at < 5000) ? undefined : { n: (c?.n || 0) + 1, at: now });
      if (!lim.committed) return fail(res, 429, "Too many tries. Wait a little, or contact the seller");

      const q = /^\d+$/.test(utr) ? { utr } : { transactionId: utr };
      for (const raw of await searchPaymentEmails(inv.uid, q)) {
        const p = parseFamPayEmail(raw);
        if (!p || (q.utr ? p.utr : p.transactionId) !== utr) continue;
        if (Math.abs(p.amount - inv.amount) > 0.001) continue;
        // only payments made after the invoice was created (emails show minutes only)
        if (!p.date || Date.parse(p.date) < inv.createdAt - 120000) continue;
        const key = String(p.transactionId || p.utr).replace(/[.#$/\[\]]/g, "_");
        const tx = await db.ref(`verifiedPayments/${ownerOf(inv.uid)}/${key}`).transaction((c) => c ? undefined : {
          verifiedAt: now, account: slotOf(inv.uid), amount: p.amount, utr: p.utr, transactionId: p.transactionId,
          senderName: p.senderName, paymentDate: p.date, source: "invoice"
        });
        if (!tx.committed) return fail(res, 400, "This payment was already used");
        await ref.update({ status: "paid", paidAt: now });
        return send(res, 200, { success: true, status: "paid" });
      }
      return fail(res, 404, "Payment not found yet. Check the UTR and try again in a minute");
    }

    // ---- merchant side (dashboard login) ----
    const m = (req.headers.authorization || "").match(/^Bearer (.+)$/);
    const user = m && await getAuth(app).verifyIdToken(m[1]).catch(() => null);
    if (!user) return fail(res, 401, "Please sign in again");
    const uid = user.uid;

    if (req.method === "GET") {
      const ids = Object.keys((await db.ref(`merchantInvoices/${uid}`).get()).val() || {});
      const all = await Promise.all(ids.map(async (i) => [i, (await db.ref(`invoices/${i}`).get()).val()]));
      const invoices = all.filter(([, v]) => v).map(([i, v]) => view(i, v)).sort((a, b) => b.created_at - a.created_at);
      return send(res, 200, { success: true, invoices });
    }
    if (req.method !== "POST") return fail(res, 405, "Method not allowed");
    if (!(await subscriptionActive(db, uid))) return fail(res, 402, "Subscription inactive. Renew to create invoices");
    const amount = Math.round(Number(body.amount) * 100) / 100;
    const title = String(body.title || "").trim().slice(0, 80);
    const days = [1, 7, 30].includes(Number(body.days)) ? Number(body.days) : 7;
    if (!(amount >= 1 && amount <= 100000)) return fail(res, 400, "Amount must be from 1 to 100000");
    if (!title) return fail(res, 400, "Write what the payment is for");
    const acct = accountId(uid, body.account);
    if (!acct) return fail(res, 400, "Invalid account");
    const upi = (await db.ref(`merchantSettings/${acct}/upi`).get()).val();
    if (!upi?.id) return fail(res, 400, "Save your UPI ID first");

    const newId = randomBytes(12).toString("hex"), now = Date.now();
    await db.ref().update({
      [`invoices/${newId}`]: { uid: acct, amount, title, customer: String(body.customer || "").trim().slice(0, 50) || null,
        upi: upi.id, payee: upi.name || user.name || null, status: "pending", createdAt: now, expiresAt: now + days * 86400000 },
      [`merchantInvoices/${uid}/${newId}`]: true
    });
    return send(res, 201, { success: true, id: newId });
  } catch (error) {
    if (error instanceof GmailNotConnectedError) return fail(res, 500, "The seller has not connected Gmail");
    console.error("Invoice failed:", error.message);
    return fail(res, 500, "Something went wrong. Try again");
  }
}
