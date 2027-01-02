// Reads a FamPay "You have successfully received" payment email.
const MONTHS = {
  january: "01", february: "02", march: "03", april: "04", may: "05", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12"
};

function toIso(timeText, dateText) {
  const t = timeText.match(/(\d{1,2}):(\d{2})\s*([AP]M)/i);
  const d = dateText.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (!t || !d) return null;
  const month = MONTHS[d[2].toLowerCase()];
  if (!month) return null;
  let hour = Number(t[1]) % 12;
  if (t[3].toUpperCase() === "PM") hour += 12;
  const pad = (n) => String(n).padStart(2, "0");
  return `${d[3]}-${month}-${pad(d[1])}T${pad(hour)}:${t[2]}:00+05:30`;
}

export function parseFamPayEmail(raw) {
  const text = String(raw || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const amount = text.match(/received\s*₹\s*([\d,]+(?:\.\d+)?)/i);
  // Name ends where the time ("at 03:22 PM"), "Transaction ID", "with" or "UTR" starts
  const from = text.match(
    /received\s*₹\s*[\d,.]+\s*from\s+(.+?)(?=\s+at\s+\d{1,2}:\d{2}\s*[AP]M|\s+Transaction ID|\s+with\b|\s+UTR\b)/i
  );
  const tid = text.match(/Transaction ID\s*:?\s*([A-Za-z0-9]+)/i);
  const utr = text.match(/UTR\s*:?\s*([A-Za-z0-9]+)/i);
  // Time appears as "Date : 08:31 AM IST, 18 October 2026" or "at 03:22 PM IST, 28 October 2026"
  const date = text.match(
    /(?:Date\s*:?|\bat)\s*(\d{1,2}:\d{2}\s*[AP]M)\s*IST,?\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i
  );
  // Fallback: the time Gmail received the email (added by lib/gmail.js)
  const received = text.match(/Gmail-Received:\s*(\S+)/);

  if (!amount || (!tid && !utr)) return null;

  return {
    amount: Number(amount[1].replace(/,/g, "")),
    senderName: from ? from[1].trim() : null,
    transactionId: tid ? tid[1].toUpperCase() : null,
    utr: utr ? utr[1].toUpperCase() : null,
    date: date ? toIso(date[1], date[2]) : received ? received[1] : null
  };
  // The "Updated Balance" in the email is never read or returned.
}

// CWallet ka "Deposit Successful" mail padhta hai
export function parseCwalletEmail(raw) {
  const text = String(raw || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
  const dep = text.match(/deposit of ([\d,]+(?:\.\d+)?) ([A-Za-z0-9]{2,12}) has been credited to your Cwallet account/i);
  // EVM hash mail mein do line mein toot sakta hai, isliye beech ke space allow hain
  const tx = text.match(/TXID\s*:\s*(0x(?:\s*[0-9a-f]){64}|[A-Za-z0-9]{16,128})/i);
  const at = text.match(/Gmail-Received:\s*(\S+)/);
  if (!dep || !tx) return null;
  return {
    amount: Number(dep[1].replace(/,/g, "")),
    coin: dep[2].toUpperCase(),
    txid: tx[1].replace(/\s+/g, ""),
    date: at ? at[1] : null
  };
}

// Airtel Payments Bank ka "Account Credited" mail
export function parseAirtelEmail(raw) {
  const text = String(raw || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
  const credit = text.match(/([\d,]+(?:\.\d+)?) was credited to your Airtel Payments Bank account X*(\d{4})\b/i);
  const id = text.match(/Transaction ID\s*:\s*(\d{8,30})/i);
  const at = text.match(/Gmail-Received:\s*(\S+)/);
  if (!credit || !id) return null;
  return { amount: Number(credit[1].replace(/,/g, "")), last4: credit[2], utr: id[1], date: at ? at[1] : null };
}
