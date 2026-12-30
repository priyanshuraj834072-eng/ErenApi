(() => {
  const $ = (id) => document.getElementById(id), root = $("dashboard");
  // login wale user ko refresh par seedha dashboard (home page flash nahi hoga)
  try {
    if (localStorage.getItem("eren_in") === "1") {
      document.body.classList.add("app");
      $("signinCard").classList.add("hidden");
      root.classList.remove("hidden");
    }
  } catch {}
  const saved = () => { try { return sessionStorage.getItem("eren_view"); } catch { return null; } };
  const tabs = [...root.querySelectorAll("[data-v]")];
  const menu = (open) => root.classList.toggle("open", open);
  const show = (name) => {
    root.querySelectorAll(".view").forEach((v) => (v.hidden = v.dataset.view !== name));
    tabs.forEach((b) => b.setAttribute("aria-current", b.dataset.v === name));
    // docs dashboard ke andar hi khulte hain (link nahi badalta); har gateway ka apna docs block
    if (name === "docs") root.querySelector('[data-view="docs"]').append($("famDocs"));
    $("viewTitle").textContent = tabs.find((b) => b.dataset.v === name).textContent;
    try { sessionStorage.setItem("eren_view", name); } catch {}
    menu(false); scrollTo(0, 0);
  };
  tabs.forEach((b) => (b.onclick = () => show(b.dataset.v)));
  $("menu").onclick = () => menu(true);
  $("shade").onclick = () => menu(false);

  window.erenShow = show;

  const draw = () => {
    const a = window.erenAccounts.all();
    const list = [["Connect Gmail", a.some((x) => x.email), "gmail"], ["Add your UPI ID", a.some((x) => x.upi), "key"], ["Create an API key", a.some((x) => x.apiKey), "key"]];
    $("stepList").replaceChildren(...list.map(([text, done, view]) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "step-row" + (done ? " done" : "");
      b.innerHTML = `<i>${done ? "✓" : ""}</i>${text}<span>${done ? "Done" : "Set up"}</span>`;
      b.onclick = () => show(view); return b;
    }));
  };
  document.addEventListener("eren:accounts", draw);
  const last = tabs.some((b) => b.dataset.v === saved()) ? saved() : "home";
  const first = new URLSearchParams(location.search).get("gmail") ? "gmail" : last;
  draw(); show(first);
  // Invoices ki list click par load hoti hai, login ke baad dobara chalao
  if (first === "inv") document.addEventListener("eren:accounts", () => root.querySelector('[data-v="inv"]').click(), { once: true });
})();
