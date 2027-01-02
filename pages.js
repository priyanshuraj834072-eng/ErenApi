(() => {
  const $ = (id) => document.getElementById(id);
  const key = () => window.erenAccounts.key($("tpAcct").value);
  async function call(url, token, body) {
    const r = await fetch(url, { method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: body && JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.success === false) throw new Error(d.message || d.error || "Request failed");
    return d;
  }
  const needKey = (out) => key() ? false : (out.textContent = "Create an API key for this Gmail first (API key page).", true);

  let paid = null; // amount of the QR on screen
  $("tpGo").onclick = async () => {
    const out = $("tpStatus"), btn = $("tpGo"), amount = Number($("tpAmt").value);
    if (needKey(out)) return;
    if (!(amount > 0)) return (out.textContent = "Enter an amount.");
    paid = null; $("tpBox").hidden = true; btn.disabled = true; out.textContent = "Creating QR…";
    try {
      const r = await fetch("/api/v1/qr?format=png&amount=" + amount, { headers: { Authorization: "Bearer " + key() } });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || "Could not create the QR");
      URL.revokeObjectURL($("tpImg").src);
      $("tpImg").src = URL.createObjectURL(await r.blob());
      paid = amount; $("tpPay").textContent = "Pay ₹" + amount.toFixed(2); $("tpBox").hidden = false;
      out.textContent = "After paying, enter the UTR below.";
    } catch (e) { out.textContent = e.message; }
    btn.disabled = false;
  };

  $("tpAcct").onchange = () => { paid = null; $("tpBox").hidden = true; };

  $("tpVerify").onclick = async () => {
    const out = $("tpResult"), v = $("tpUtr").value.trim(), btn = $("tpVerify");
    if (needKey(out)) return;
    if (!v) return (out.textContent = "Enter a UTR or transaction ID.");
    btn.disabled = true; out.textContent = "Checking your inbox…";
    try {
      const body = /^\d+$/.test(v) ? { utr: v } : { transaction_id: v };
      if (paid) body.amount = paid;
      const d = await call("/api/v1/payment/verify", key(), body);
      out.textContent = (d.already_verified ? "⚠️ " : d.received ? "✅ " : "❌ ") + d.message + (d.received ? " ₹" + d.amount : "");
    } catch (e) { out.textContent = e.message; }
    btn.disabled = false;
  };

  const el = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text ?? ""; if (cls) n.className = cls; return n; };
  const token = async () => (await import("/firebase.js?v=2")).auth.currentUser.getIdToken();

  async function share(id, btn) {
    const url = location.origin + "/pay.html?id=" + id;
    try {
      if (navigator.share) await navigator.share({ url });
      else { await navigator.clipboard.writeText(url); btn.textContent = "Link copied"; }
    } catch {}
  }

  async function load() {
    const list = $("invList");
    try {
      const { invoices } = await call("/api/invoice", await token());
      const paid = invoices.filter((i) => i.status === "paid");
      $("invPaid").textContent = paid.length;
      $("invWait").textContent = invoices.filter((i) => i.status === "pending").length;
      list.replaceChildren(...(invoices.length ? invoices.map((i) => {
        const row = el("div", "", "pr"), left = el("div", "", "inf"), b = el("button", "Share link", "btn btn-sm");
        left.append(el("strong", "₹" + i.amount + " · " + i.title), el("small", [i.customer, i.status].filter(Boolean).join(" · ")));
        b.type = "button"; b.onclick = () => share(i.id, b);
        row.append(left, b); return row;
      }) : [el("p", "No invoices yet.", "pempty")]));
    } catch (e) { list.replaceChildren(el("p", e.message, "pempty")); }
  }

  $("invGo").onclick = async () => {
    const out = $("invStatus"), btn = $("invGo");
    btn.disabled = true; out.textContent = "Creating…";
    try {
      const d = await call("/api/invoice", await token(), { amount: $("invAmt").value, title: $("invTitle").value, customer: $("invCust").value, days: $("invDays").value, account: $("invAcct").value });
      out.textContent = "Invoice created. Share the link from the list.";
      $("invAmt").value = $("invTitle").value = $("invCust").value = "";
      await load(); share(d.id, out);
    } catch (e) { out.textContent = e.message; }
    btn.disabled = false;
  };
  document.querySelector('[data-v="inv"]').addEventListener("click", load);
})();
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
// Airtel test form
document.getElementById("apVerify").onclick = async () => {
  const $ = (id) => document.getElementById(id), out = $("apResult"), key = window.erenAccounts.key($("apSel").value);
  if (!key) return (out.textContent = "Connect Gmail and create an API key first.");
  out.textContent = "Checking your inbox…";
  try {
    const r = await fetch("/api/v1/airtel/verify", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ utr: $("apUtr").value.trim(), amount: Number($("apAmt").value) }) });
    const d = await r.json();
    out.textContent = (d.received ? "✅ " : "❌ ") + d.message;
  } catch (e) { out.textContent = e.message; }
};
document.getElementById("apCopy").onclick = async (e) => {
  const text = [...document.querySelectorAll("#apDocs .card")].map((c) => c.innerText).join("\n\n");
  try { await navigator.clipboard.writeText(text); e.target.textContent = "Copied"; }
  catch { e.target.textContent = "Copy failed"; }
};
