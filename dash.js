(() => {
  const $ = (id) => document.getElementById(id), root = $("dashboard");
  const [account, two, payments, orders] = [...root.children].filter((e) => !e.matches(".dash-head"));
  const [keyCard, upiCard] = two.children;
  const make = (html) => { const d = document.createElement("div"); d.innerHTML = html; return d.firstElementChild; };

  $("gmailEmpty").append(make(`<div class="apw">
    <b>Or use an App Password</b>
    <small>Turn on 2-Step Verification, then <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">create an App Password</a>. It is stored encrypted.</small>
    <input class="in" id="apEmail" type="email" placeholder="you@gmail.com" aria-label="Gmail address">
    <input class="in" id="apPass" type="password" placeholder="16 letter App Password" aria-label="App Password" autocomplete="off">
    <button class="btn btn-primary btn-sm" id="apSave" type="button">Connect with App Password</button></div>`));
  $("apSave").onclick = async () => {
    const out = $("gmailStatus"), btn = $("apSave");
    btn.disabled = true; out.textContent = "Checking with Gmail…";
    try {
      const { auth } = await import("/firebase.js");
      const r = await fetch("/api/gmail/password", { method: "POST",
        headers: { Authorization: "Bearer " + await auth.currentUser.getIdToken(), "Content-Type": "application/json" },
        body: JSON.stringify({ email: $("apEmail").value, password: $("apPass").value }) });
      const d = await r.json();
      if (!d.success) throw new Error(d.error);
      $("apPass").value = ""; location.reload();
    } catch (e) { out.textContent = e.message || "Could not connect."; btn.disabled = false; }
  };

  const steps = make(`<div class="card steps"><div class="card-title">Get ready to take payments</div><div id="stepList"></div></div>`);
  const tabs = make(`<div class="tabs" role="tablist"></div>`);
  const views = { Home: [steps, payments], Setup: [account, upiCard], API: [keyCard], Orders: [orders] };
  const show = (name) => {
    for (const [k, els] of Object.entries(views)) els.forEach((e) => (e.style.display = k === name ? "" : "none"));
    [...tabs.children].forEach((b) => b.setAttribute("aria-selected", b.textContent === name));
  };
  Object.keys(views).forEach((n) => { const b = make(`<button type="button" role="tab">${n}</button>`); b.onclick = () => show(n); tabs.append(b); });
  two.style.display = "contents";
  root.querySelector(".dash-head").after(tabs);
  payments.before(steps);

  const hidden = (id) => $(id).classList.contains("hidden");
  const draw = () => {
    const list = [["Connect Gmail", !hidden("gmailView"), "Setup"], ["Add your UPI ID", !hidden("upiView"), "Setup"], ["Create an API key", !hidden("apiKeyResult"), "API"]];
    $("stepList").replaceChildren(...list.map(([text, done, tab]) => {
      const b = make(`<button type="button" class="step-row${done ? " done" : ""}"><i>${done ? "✓" : ""}</i>${text}<span>${done ? "Done" : "Set up"}</span></button>`);
      b.onclick = () => show(tab); return b;
    }));
  };
  const watch = new MutationObserver(draw);
  ["gmailView", "upiView", "apiKeyResult"].forEach((id) => watch.observe($(id), { attributes: true, attributeFilter: ["class"] }));
  draw(); show(new URLSearchParams(location.search).get("gmail") ? "Setup" : "Home");
})();
