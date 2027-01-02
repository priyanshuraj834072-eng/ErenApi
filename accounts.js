// Har Gmail ka ek box: Gmail, API key aur receiving UPI ID. Max 5.
(() => {
  const $ = (id) => document.getElementById(id);
  let list = [], max = 5, adding = null, run = 0, cwl = [], apl = [];
  // CWallet mode me sirf CWallet ke box dikhte hain ("cw", "cw2" ... "cw5")
  const isCwSlot = (n) => String(n).startsWith("cw");
  const isApSlot = (n) => String(n).startsWith("ap");
  const isAp = () => document.documentElement.classList.contains("ap");
  const isCw = () => document.documentElement.classList.contains("cw");
  const shownList = () => (isAp() ? apl : isCw() ? cwl : list);
  const find = (n) => (isApSlot(n) ? apl.find((a) => a.account === n) : isCwSlot(n) ? cwl.find((a) => a.account === n) : list.find((a) => a.account === Number(n || 1)));
  const target = () => adding || freeSlot() || (isAp() ? "ap" : isCw() ? "cw" : 1);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (text, cls, fn) => { const b = el("button", "btn " + cls, text); b.type = "button"; b.onclick = async () => { b.disabled = true; try { await fn(b); } finally { b.disabled = false; } }; return b; };
  const token = async () => (await import("/firebase.js?v=2")).auth.currentUser.getIdToken();
  async function call(url, method = "GET", body) {
    const r = await fetch(url, { method, headers: { Authorization: "Bearer " + await token(), "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.success) throw new Error(d.error || d.message || "Request failed");
    return d;
  }
  // Gmail logo
  const gmailIcon = () => { const t = document.createElement("template"); t.innerHTML = '<svg class="gm-i" viewBox="0 0 52 42" aria-hidden="true"><path fill="#4285F4" d="M3.5 42H12V21.5L0 12.5v26C0 40.4 1.6 42 3.5 42z"/><path fill="#34A853" d="M40 42h8.5c1.9 0 3.5-1.6 3.5-3.5v-26l-12 9V42z"/><path fill="#FBBC04" d="M40 3.5v18l12-9V7c0-4.4-5-6.9-8.5-4.3L40 3.5z"/><path fill="#EA4335" d="M12 21.5v-18L26 14 40 3.5v18L26 32 12 21.5z"/><path fill="#C5221F" d="M0 7v5.5l12 9v-18L8.5 2.7C5 0.1 0 2.6 0 7z"/></svg>'; return t.content.firstChild; };
  const freeSlot = () => shownList().find((a) => !a.email)?.account || null;
  const say = (text) => ($("gmailStatus").textContent = text || "");
  const name = (n) => find(n)?.email || (isApSlot(n) ? "Airtel " + (String(n).slice(2) || 1) : isCwSlot(n) ? "CWallet " + (String(n).slice(2) || 1) : "Account " + (n || 1));

  const tab = (guide) => {
    $("gmFill").hidden = guide; $("gmGuide").hidden = !guide;
    $("gmTabFill").classList.toggle("on", !guide); $("gmTabGuide").classList.toggle("on", guide);
  };
  const note = (text) => ($("apStatus").textContent = text || "");

  // Connect Gmail ka popup
  function openConnect(slot) {
    adding = slot; say(""); note(""); tab(false);
    window.erenShow("gmail");
    const a = find(target());
    $("apEmail").value = $("apPass").value = "";
    $("apUpi").value = a?.upi?.id || "";
    $("apName").value = a?.upi?.name || "";
    $("apHolder").value = a?.bank?.name || "";
    $("apAcc").value = a?.bank?.number || "";
    $("apIfsc").value = a?.bank?.ifsc || "";
    $("gmDlg").showModal();
  }

  async function disconnect(a) {
    const extra = a.account !== 1;
    const cw = isCwSlot(a.account);
    const ok = await window.confirmBox({ title: "Disconnect " + a.email + "?", text: isApSlot(a.account) ? "This Airtel API key and bank details are removed too." : cw ? "This CWallet API key is removed too. FamPay is not affected." : extra ? "Its API key and UPI ID are removed too." : "Verification will not work until you connect again.", ok: "Disconnect" });
    if (!ok) return;
    try { await call("/api/gmail/disconnect?account=" + a.account, "POST"); await load(); say("Gmail disconnected."); }
    catch (e) { say(e.message); }
  }

  function drawGmail() {
    const connected = shownList().filter((a) => a.email);
    $("gmList").replaceChildren(...connected.map((a) => {
      const row = el("div", "gm-row"), who = el("div", "gm-who");
      who.append(gmailIcon(), el("strong", null, a.email), el("small", null, a.method === "password" ? "App Password" : "Google"));
      row.append(who, btn("Disconnect", "btn-sm btn-danger", () => disconnect(a)));
      return row;
    }));
    const slot = adding || (connected.length ? null : freeSlot());
    $("gmailEmpty").classList.toggle("hidden", !slot);
    $("gmMore").classList.toggle("hidden", Boolean(slot) || !freeSlot() || connected.length >= max);
  }

  function keyPart(a) {
    const box = el("div"), out = el("p", "status");
    const input = el("input", "key-box"); input.type = "password"; input.readOnly = true; input.setAttribute("aria-label", "API key");
    const actions = el("div", "dashboard-actions");
    const draw = () => {
      input.value = a.apiKey || ""; input.type = "password"; input.hidden = !a.apiKey;
      const make = btn(a.apiKey ? "Generate new key" : "Generate API key", "btn-primary", async () => {
        if (a.apiKey && !(await window.confirmBox())) return;
        try { a.apiKey = (await call("/api/merchant/key?account=" + a.account, "POST", {})).apiKey; draw(); out.textContent = "New API key ready."; changed(); }
        catch (e) { out.textContent = e.message; }
      });
      actions.replaceChildren(...(a.apiKey ? [
        btn("Show key", "", (b) => { const show = input.type === "password"; input.type = show ? "text" : "password"; b.textContent = show ? "Hide key" : "Show key"; }),
        btn("Copy key", "", async () => { try { await navigator.clipboard.writeText(a.apiKey); out.textContent = "API key copied."; } catch { out.textContent = "Copy failed. Tap Show key."; } }),
      ] : []), make);
    };
    draw();
    box.append(input, actions, out);
    return box;
  }

  function upiPart(a) {
    const box = el("div", "upi-part"), out = el("p", "status");
    const field = (label, value, hint) => { const l = el("label", "field"), i = el("input", "in"); i.value = value || ""; i.placeholder = hint; i.autocomplete = "off"; l.append(el("span", null, label), i); return [l, i]; };
    const [l1, id] = field("Receiving UPI ID", a.upi?.id, isApSlot(a.account) ? "9876543210@airtel" : "yourname@fam");
    const [l2, payee] = field("Payee name (optional)", a.upi?.name, "My Store");
    const actions = el("div", "dashboard-actions");
    actions.append(btn("Save UPI ID", "btn-primary btn-sm", async () => {
      try { a.upi = (await call("/api/merchant/upi?account=" + a.account, "PUT", { upi_id: id.value.trim(), name: payee.value.trim() })).upi; out.textContent = "UPI ID saved."; changed(); }
      catch (e) { out.textContent = e.message; }
    }));
    box.append(l1, l2, actions, out);
    return box;
  }

  function drawBoxes() {
    let shown = shownList().filter((a) => a.used);
    if (!shown.length) shown = shownList().slice(0, 1);
    $("acctList").replaceChildren(...shown.map((a) => {
      const card = el("div", "card"), head = el("div", "acct-head");
      head.append(el("div", "card-title", "API key"));
      if (a.email) { const g = el("div", "acct-mail"); g.append(gmailIcon(), el("span", null, a.email)); head.append(g); }
      else head.append(btn("Connect Gmail", "btn-sm", () => openConnect(a.account)));
      card.append(head, keyPart(a), upiPart(a));
      return card;
    }));
    $("acctMore").classList.toggle("hidden", !freeSlot() || !shownList().some((a) => a.email));
  }

  // Dropdown (Test payment, Invoices) aur overview ko update karo
  function changed() {
    document.querySelectorAll(".acct-pick").forEach((s) => {
      const old = s.value;
      const options = s.id === "apSel" ? apl.filter((a) => a.used || a.account === "ap") : s.id === "cwAcct" ? cwl.filter((a) => a.used || a.account === "cw") : list.filter((a) => a.used || a.account === 1);
      s.replaceChildren(...options.map((a) => new Option(name(a.account), a.account)));
      if ([...s.options].some((o) => o.value === old)) s.value = old;
    });
    document.dispatchEvent(new Event("eren:accounts"));
  }

  async function load() {
    const mine = ++run;
    const boxes = ["gmList", "acctList"].map($);
    if (!list.length) boxes.forEach((b) => b.replaceChildren(el("p", "note", "Loading…")));
    try {
      const d = await call("/api/gmail/accounts");
      // CWallet ki key bhi FamPay keys ke saath hi aati hai (alag se wait nahi)
      await Promise.all([...d.accounts.filter((a) => a.used || a.account === 1), ...(d.cws || []).filter((a) => a.used || a.account === "cw"), ...(d.aps || []).filter((a) => a.used || a.account === "ap")].map(async (a) => {
        a.apiKey = (await call("/api/merchant/key?account=" + a.account)).apiKey || null;
      }));
      if (mine !== run) return;
      apl = d.aps || []; cwl = d.cws || []; list = d.accounts; max = d.max; adding = null;
      drawGmail(); drawBoxes(); changed();
    } catch (e) {
      say(e.message);
      if (mine === run && !list.length) boxes.forEach((b) => b.replaceChildren(el("p", "note", "Could not load: " + e.message + ". Reload the page.")));
    }
  }

  function clear() {
    run++; list = []; cwl = []; apl = []; adding = null; say("");
    ["acctList", "gmList"].forEach((id) => $(id).replaceChildren());
    changed();
  }

  $("gmMore").onclick = $("acctMore").onclick = () => openConnect(freeSlot());
  $("gmOpen").onclick = () => openConnect(freeSlot());
  $("gmClose").onclick = () => $("gmDlg").close();
  $("gmDlg").addEventListener("close", () => { $("apPass").value = ""; adding = null; drawGmail(); });
  $("gmTabFill").onclick = () => tab(false);
  $("gmTabGuide").onclick = () => tab(true);
  $("apSave").onclick = async () => {
    const b = $("apSave"), slot = target(), cw = isCw();
    const upi = $("apUpi").value.trim(), payee = $("apName").value.trim();
    if (!cw && !isAp() && !/^[a-zA-Z0-9.\-_]{2,100}@[a-zA-Z]{2,64}$/.test(upi)) return note("Enter a valid UPI ID (example: name@fam)");
    b.disabled = true; note("Checking with Gmail…");
    try {
      await call("/api/gmail/password?account=" + slot, "POST", { email: $("apEmail").value, password: $("apPass").value, account_name: $("apHolder").value, account_number: $("apAcc").value, ifsc: $("apIfsc").value });
      if (!cw && !isAp()) await call("/api/merchant/upi?account=" + slot, "PUT", { upi_id: upi, name: payee });
      $("gmDlg").close();
      await load(); say("Gmail connected.");
    } catch (e) { note(e.message); }
    b.disabled = false;
  };

  // gateway badalne par Gmail aur API key page dobara banao
  document.addEventListener("eren:mode", () => { if (!list.length) return; adding = null; say(""); drawGmail(); drawBoxes(); });

  window.erenAccounts = { load, clear, name, all: () => list, key: (n) => find(n)?.apiKey || "" };
})();
