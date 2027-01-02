import { createHash, timingSafeEqual } from "node:crypto";
import { accountId } from "./accounts.js";

// Key format: er_live_<uid>_<64 hex characters>
// Returns the merchant uid when the Bearer API key is valid, otherwise null.
// kind "fam" ya "cw": ek gateway ki key doosre par nahi chalti
export async function authenticateApiKey(req, db, kind = "fam") {
  const m = (req.headers.authorization || "").match(/^Bearer (er_live_(.+)_([0-9a-f]{64}))$/);
  if (!m) return null;
  const apiKey = m[1];
  const uid = m[2];
  if (kindOf(uid) !== kind) return null;

  const record = (await db.ref(`merchantApiKeys/${uid}`).get()).val();
  if (!record || record.status !== "active" || !record.keyHash) return null;

  const given = Buffer.from(createHash("sha256").update(apiKey).digest("hex"));
  const stored = Buffer.from(String(record.keyHash));
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) return null;
  return uid;
}

// CWallet ke bhi 5 slot: "cw" = purana data (uid~cw), baaki "cw2" ... "cw5" = uid~cw2 ... uid~cw5
export const isCwAcct = (acct) => /~cw[2-5]?$/.test(String(acct));
export const kindOf = (acct) => (isCwAcct(acct) ? "cw" : /~ap[2-5]?$/.test(String(acct)) ? "ap" : "fam");
export const acctOf = (uid, n) => (/^(cw|ap)[2-5]?$/.test(String(n)) ? `${uid}~${n}` : accountId(uid, n));
