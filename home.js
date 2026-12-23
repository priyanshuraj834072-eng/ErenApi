// Overview page: shortcuts, 7 din ka graph, accounts aur recent payments
(() => {
  const home = document.querySelector('.view[data-view="home"]');
  let data = null;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const rupee = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
  const box = el("div", "home-x");
  home.append(box);
  const card = (title) => { const c = el("div", "card"); c.append(el("div", "card-title", title)); return c; };
  const go = (text, view, cls) => { const b = el("button", cls, text); b.type = "button"; b.onclick = () => window.erenShow(view); return b; };

  const day = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const when = (p) => Date.parse(p.date) || p.verified_at || 0;

  function chart(payments) {
    const c = card("Last 7 days"), bars = el("div", "bars");
    const days = Array.from({ length: 7 }, (_, i) => Date.now() - (6 - i) * 86400000);
    const sums = days.map((t) => payments.filter((p) => day(when(p)) === day(t)).reduce((s, p) => s + Number(p.amount || 0), 0));
    const top = Math.max(...sums, 1);
    sums.forEach((v, i) => {
      const col = el("div", "bar"), line = el("i");
      line.style.height = Math.max(3, (v / top) * 100) + "%";
      const track = el("div", "track"); track.append(line);
      col.append(el("small", null, v ? rupee(Math.round(v)) : ""), track, el("span", null, new Date(days[i]).toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" })));
      bars.append(col);
    });
    c.append(bars);
    // API sirf latest 50 payments deta hai
    if (payments.length >= 50 && when(payments[payments.length - 1]) > days[0]) c.append(el("p", "note", "Graph shows your latest 50 payments only."));
    return c;
  }

  function accounts() {
    const c = card("Your accounts");
    const used = window.erenAccounts.all().filter((a) => a.used);
    used.forEach((a) => {
      const row = el("div", "acc-row"), tags = el("div", "tags");
      [["Gmail", a.email], ["UPI", a.upi], ["API key", a.apiKey]].forEach(([t, ok]) => tags.append(el("span", ok ? "tag ok" : "tag", (ok ? "✓ " : "✕ ") + t)));
      row.append(el("strong", null, window.erenAccounts.name(a.account)), tags);
      c.append(row);
    });
    if (!used.length) c.append(el("p", "note", "No Gmail connected yet."));
    c.append(go("Manage", "key", "btn btn-sm"));
    return c;
  }

  function recent(payments) {
    const c = card("Recent payments");
    payments.slice(0, 5).forEach((p) => {
      const row = el("div", "pay-row"), who = el("div");
      who.append(el("strong", null, p.sender_name || "Unknown payer"), el("small", null, new Date(when(p)).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })));
      row.append(who, el("b", null, "+" + rupee(p.amount)));
      c.append(row);
    });
    if (!payments.length) c.append(el("p", "note", "No payments yet. Make a ₹1 test payment."));
    c.append(go("See all", "pay", "btn btn-sm"));
    return c;
  }

  function draw() {
    const quick = el("div", "quick");
    [["Test QR", "test"], ["New invoice", "inv"], ["API key", "key"], ["Add Gmail", "gmail"]].forEach(([t, v]) => quick.append(go(t, v, "btn")));
    box.replaceChildren(quick, ...(data ? [chart(data.payments), recent(data.payments)] : []), accounts());
  }
  document.addEventListener("eren:data", (e) => { data = e.detail; draw(); });
  document.addEventListener("eren:accounts", () => { if (!window.erenAccounts.all().length) data = null; draw(); });
  draw();
})();
