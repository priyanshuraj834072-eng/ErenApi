(() => {
  const $ = (id) => document.getElementById(id);
  const key = () => $("apiKeyOutput").value;
  async function call(url, token, body) {
    const r = await fetch(url, { method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: body && JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.success === false) throw new Error(d.message || d.error || "Request failed");
    return d;
  }
  const needKey = (out) => key() ? false : (out.textContent = "Create your API key first (API key page).", true);

  let timer, current;
  $("tpGo").onclick = async () => {
    const out = $("tpStatus"), btn = $("tpGo");
    if (needKey(out)) return;
    clearTimeout(timer); $("tpBox").hidden = true; btn.disabled = true; out.textContent = "Creating QR…";
    try {
      const o = await call("/api/v1/orders", key(), { amount: Number($("tpAmt").value) });
      current = o.order_id;
      $("tpImg").src = o.qr_url; $("tpPay").textContent = "Pay exactly ₹" + o.pay_amount.toFixed(2); $("tpBox").hidden = false;
      out.textContent = "Waiting for payment…";
      const poll = async () => {
        const id = o.order_id;
        try {
          const s = await call("/api/v1/orders/" + id, key());
          if (id !== current) return;
          if (s.status !== "pending") {
            out.textContent = s.status === "paid" ? "✅ Payment received from " + (s.payment.sender_name || "customer") : s.message;
            $("tpBox").hidden = true; return;
          }
          out.textContent = "Waiting for payment… " + s.expires_in_seconds + "s left";
        } catch (e) { if (id !== current) return; out.textContent = e.message; }
        if (Date.now() < Date.parse(o.expires_at) + 60000) timer = setTimeout(poll, 5000);
      };
      timer = setTimeout(poll, 5000);
    } catch (e) { out.textContent = e.message; }
    btn.disabled = false;
  };

  $("tpVerify").onclick = async () => {
    const out = $("tpResult"), v = $("tpUtr").value.trim(), btn = $("tpVerify");
    if (needKey(out)) return;
    if (!v) return (out.textContent = "Enter a UTR or transaction ID.");
    btn.disabled = true; out.textContent = "Checking your inbox…";
    try {
      const d = await call("/api/v1/payment/verify", key(), /^\d+$/.test(v) ? { utr: v } : { transaction_id: v });
      out.textContent = (d.already_verified ? "⚠️ " : d.received ? "✅ " : "❌ ") + d.message + (d.received ? " ₹" + d.amount : "");
    } catch (e) { out.textContent = e.message; }
    btn.disabled = false;
  };

  const el = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text ?? ""; if (cls) n.className = cls; return n; };
  const day = (p) => new Date(p.date || p.verified_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  const num = (p) => "INV-" + String(p.id).slice(-8).toUpperCase();

  function open(p) {
    const sheet = $("invSheet"), rows = el("div");
    [["Invoice no", num(p)], ["Date", day(p)], ["Received from", p.sender_name || "Not available"], ["UTR", p.utr || "-"], ["Transaction ID", p.transaction_id || "-"], ["Amount paid", "₹" + Number(p.amount).toFixed(2)]]
      .forEach(([k, v]) => { const r = el("div", "", "kv"); r.append(el("span", k, "label"), el("strong", v)); rows.append(r); });
    const print = el("button", "Print / Save PDF", "btn btn-primary wide noprint"); print.onclick = () => window.print();
    sheet.replaceChildren(el("div", "Payment receipt", "card-title"), rows, print);
    sheet.hidden = false; scrollTo(0, 0);
  }

  async function load() {
    const list = $("invList");
    $("invSheet").hidden = true; list.replaceChildren(el("p", "Loading…", "pempty"));
    try {
      const { auth } = await import("/firebase.js?v=2");
      const { payments } = await call("/api/merchant/payments", await auth.currentUser.getIdToken());
      list.replaceChildren(...(payments.length ? payments.map((p) => {
        const b = el("button", "", "step-row");
        b.type = "button"; b.append(el("b", "₹" + p.amount), el("small", num(p) + " · " + day(p)), el("span", "View"));
        b.onclick = () => open(p); return b;
      }) : [el("p", "No verified payments yet.", "pempty")]));
    } catch (e) { list.replaceChildren(el("p", e.message, "pempty")); }
  }
  document.querySelector('[data-v="inv"]').addEventListener("click", load);
})();
