// Ek user ke max 5 Gmail account. Account 1 = purana data (uid), baaki = "uid~2" ... "uid~5"
export const MAX_ACCOUNTS = 5;
export const ownerOf = (acct) => String(acct).split("~")[0];
export const slotOf = (acct) => Number(String(acct).split("~")[1] || 1);
export function accountId(uid, n) {
  const s = n == null || n === "" ? 1 : Number(n);
  if (!Number.isInteger(s) || s < 1 || s > MAX_ACCOUNTS) return null;
  return s === 1 ? uid : `${uid}~${s}`;
}
