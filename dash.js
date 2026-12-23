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
  draw(); show(new URLSearchParams(location.search).get("gmail") ? "gmail" : "home");
})();
