(() => {
  const $ = (id) => document.getElementById(id), root = $("dashboard");
  const tabs = [...root.querySelectorAll("[data-v]")];
  const menu = (open) => root.classList.toggle("open", open);
  const show = (name) => {
    root.querySelectorAll(".view").forEach((v) => (v.hidden = v.dataset.view !== name));
    tabs.forEach((b) => b.setAttribute("aria-current", b.dataset.v === name));
    $("viewTitle").textContent = tabs.find((b) => b.dataset.v === name).textContent;
    menu(false); scrollTo(0, 0);
  };
  tabs.forEach((b) => (b.onclick = () => show(b.dataset.v)));
  $("menu").onclick = () => menu(true);
  $("shade").onclick = () => menu(false);
  root.querySelector('a[href="#docs"]').onclick = () => { menu(false); };

  $("apSave").onclick = async () => {
    const out = $("gmailStatus"), btn = $("apSave");
    btn.disabled = true; out.textContent = "Checking with Gmail…";
    try {
      const { auth } = await import("/firebase.js?v=2");
      const r = await fetch("/api/gmail/password", { method: "POST",
        headers: { Authorization: "Bearer " + await auth.currentUser.getIdToken(), "Content-Type": "application/json" },
        body: JSON.stringify({ email: $("apEmail").value, password: $("apPass").value }) });
      const d = await r.json();
      if (!d.success) throw new Error(d.error);
      $("apPass").value = ""; location.reload();
    } catch (e) { out.textContent = e.message || "Could not connect."; btn.disabled = false; }
  };

  const hidden = (id) => $(id).classList.contains("hidden");
  const draw = () => {
    const list = [["Connect Gmail", !hidden("gmailView"), "gmail"], ["Add your UPI ID", !hidden("upiView"), "upi"], ["Create an API key", !hidden("apiKeyResult"), "key"]];
    $("stepList").replaceChildren(...list.map(([text, done, view]) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "step-row" + (done ? " done" : "");
      b.innerHTML = `<i>${done ? "✓" : ""}</i>${text}<span>${done ? "Done" : "Set up"}</span>`;
      b.onclick = () => show(view); return b;
    }));
  };
  const watch = new MutationObserver(draw);
  ["gmailView", "upiView", "apiKeyResult"].forEach((id) => watch.observe($(id), { attributes: true, attributeFilter: ["class"] }));
  draw(); show(new URLSearchParams(location.search).get("gmail") ? "gmail" : "home");
})();
