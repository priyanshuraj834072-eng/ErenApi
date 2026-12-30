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
