// CWallet test form aur docs copy button
(() => {
  const $ = (id) => document.getElementById(id);
  $("cwVerify").onclick = async () => {
    const out = $("cwResult"), btn = $("cwVerify"), key = window.erenAccounts.key($("cwAcct").value);
    const txid = $("cwTxid").value.trim(), amount = $("cwAmt").value.trim();
    if (!key) return (out.textContent = "Connect Gmail and create an API key first.");
    if (!txid) return (out.textContent = "Enter the TXID.");
    btn.disabled = true; out.textContent = "Checking your inbox…";
    try {
      const body = { txid, coin: $("cwCoin").value.trim() || "USDT" };
      if (amount) body.amount = Number(amount);
      const r = await fetch("/api/v1/cwallet/verify", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      out.textContent = (d.received ? "✅ " : "❌ ") + (d.message || "Request failed") + (d.received ? " " + d.amount + " " + d.coin : "");
    } catch (e) { out.textContent = e.message; }
    btn.disabled = false;
  };
  $("cwCopy").onclick = async () => {
    try { await navigator.clipboard.writeText($("cwDocs").innerText.replace("Copy CWallet docs", "").trim()); $("cwCopy").textContent = "Copied"; }
    catch { $("cwCopy").textContent = "Copy failed"; }
  };
})();
