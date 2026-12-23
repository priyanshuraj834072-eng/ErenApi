// Section icons, aur FamPay logo (official file /fampay.png rakhne par hi dikhega)
(() => {
  const P = {
    mail: "M4 6h16v12H4zM4 7l8 6 8-6",
    lock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3",
    shield: "M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4",
    wallet: "M4 7h16v12H4zM4 7l12-3v3M15 13h3",
    qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2z",
    search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4 4",
    doc: "M6 3h9l3 3v15H6zM9 10h6M9 14h6",
    key: "M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 12l8-8M16 7l3 3",
    cart: "M3 4h2l2 11h11l2-8H6M9 20h.01M17 20h.01",
    send: "M21 3L3 10l7 3 3 7zM10 13l5-4",
    code: "M9 7l-5 5 5 5M15 7l5 5-5 5",
    check: "M5 13l4 4L19 7",
  };
  const icon = (n) => {
    const s = document.createElement("span");
    s.className = "ic";
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = `<svg viewBox="0 0 24 24"><path d="${P[n]}"/></svg>`;
    return s;
  };
  // dashboard cards (jin title me pehle se logo hai unko chhod do)
  const titles = {
    "Get ready": "check", "Option 1": "lock", "Option 2": "shield", "Receiving UPI": "wallet",
    "1. Generate": "qr", "2. Verify": "search", "New invoice": "doc", "Your invoices": "doc",
    "API key": "key", "Payments received": "wallet", "Orders": "cart",
  };
  document.querySelectorAll("#dashboard .card-title").forEach((t) => {
    const k = Object.keys(titles).find((k) => t.textContent.trim().startsWith(k));
    if (!k || t.id || t.querySelector("svg")) return;
    t.classList.add("ic-h");
    t.prepend(icon(titles[k]));
  });
  // home page ke cards
  const steps = {
    "Customer pays": "wallet", "You send us the ID": "send", "You get the answer": "check",
    "Bot owners": "send", "Online sellers": "cart", "Developers": "code",
  };
  document.querySelectorAll(".step h3").forEach((h) => {
    const n = steps[h.textContent.trim()];
    if (!n) return;
    h.parentElement.querySelector(":scope>b")?.remove();
    h.before(icon(n));
  });
  // FamPay logo: official fampay.svg (ya fampay.png) repo root me rakho
  const img = new Image();
  img.onload = () => {
    const spots = ["gmail", "upi", "test"].map((v) => `.view[data-view="${v}"] .card-title`);
    spots.push(".p-top", "#authSub", ".head h2");
    spots.forEach((q) => {
      const t = document.querySelector(q);
      if (!t) return;
      const c = img.cloneNode();
      c.className = "fp";
      if (t.matches(".card-title")) t.classList.add("ic-h");
      t.append(c);
    });
  };
  img.onerror = () => {
    if (img.src.endsWith(".svg")) img.src = "/fampay.png";
  };
  img.alt = "FamPay";
  img.src = "/fampay.svg";
})();
