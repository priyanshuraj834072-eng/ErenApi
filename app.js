import config from "/config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";

const auth = getAuth(initializeApp(config));
const $ = (id) => document.getElementById(id);
const say = (t) => { $("msg").textContent = t; $("msg").hidden = !t; };
let signup = false;

async function call(url, method = "GET", body) {
  const headers = { "Content-Type": "application/json" };
  if (auth.currentUser) headers.Authorization = "Bearer " + await auth.currentUser.getIdToken();
  const r = await fetch(url, { method, headers, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.success) throw new Error(d.error || d.message || "Request failed. Try again");
  return d;
}
const on = (b, fn) => (b.onclick = async () => { b.disabled = true; say(""); try { await fn(); } catch (e) { say(e.message); } b.disabled = false; });
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

$("swap").onclick = () => {
  signup = !signup; say("");
  $("otpbox").hidden = !signup;
  $("title").textContent = $("go").textContent = signup ? "Create account" : "Log in";
  $("swap").textContent = signup ? "I already have an account" : "Create a new account";
};
on($("google"), () => signInWithPopup(auth, new GoogleAuthProvider()));
on($("resend"), async () => {
  await call("/api/auth/otp", "POST", { email: $("email").value });
  $("resend").textContent = "Resend code"; say("Code sent. Check your email.");
});
on($("go"), async () => {
  const email = $("email").value.trim(), password = $("pass").value;
  if (signup) await call("/api/auth/register", "POST", { email, password, code: $("code").value });
  await signInWithEmailAndPassword(auth, email, password);
});
on($("out"), () => signOut(auth));

async function load() {
  const d = await call("/api/gmail/accounts");
  const used = d.accounts.filter((a) => a.email);
  const free = d.accounts.find((a) => !a.email);
  $("count").textContent = `${used.length}/${d.max}`;
  $("add").hidden = !free;
  $("add").dataset.slot = free?.account || "";
  $("list").replaceChildren(...used.map((a) => {
    const box = el("div", ""), row = el("div", a.email), off = el("button", "Disconnect"), out = el("code", "");
    row.className = "row"; off.className = "alt"; row.append(off);
    const q = "?account=" + a.account;
    on(off, async () => { if (off.textContent !== "Tap again to disconnect") return void (off.textContent = "Tap again to disconnect"); await call("/api/gmail/disconnect" + q, "POST"); await load(); });
    const upi = el("input", ""); upi.placeholder = "Your FamPay UPI ID"; upi.value = a.upi?.id || "";
    const save = el("button", "Save UPI ID"), key = el("button", "Generate new API key"); key.className = "alt";
    on(save, async () => { await call("/api/merchant/upi" + q, "PUT", { upi_id: upi.value.trim(), name: a.upi?.name || "" }); say("UPI ID saved."); });
    on(key, async () => { out.textContent = (await call("/api/merchant/key" + q, "POST", {})).apiKey; say("New key ready. The old key no longer works."); });
    box.append(row, upi, save, key, out);
    return box;
  }));
}
on($("connect"), async () => {
  say("Checking with Gmail…");
  await call("/api/gmail/password?account=" + $("add").dataset.slot, "POST", { email: $("gm").value, password: $("ap").value });
  $("gm").value = $("ap").value = "";
  await load(); say("Gmail connected.");
});
const soon = {
  paytm: ["Paytm for Business", "Add your Paytm Business UPI ID and connect the Gmail that gets its payment emails. Each order gets a unique amount and is matched from your inbox."],
  bharatpe: ["BharatPe", "Add your BharatPe UPI ID. Payments to your QR will be matched to orders."],
  slice: ["Slice", "Add your Slice UPI ID. Payments will be matched to orders."],
  cwallet: ["CWallet", "Connect your CWallet account to accept payments. Setup steps will be shared at launch."]
};
function show(id) { for (const s of ["boards", "fam", "soon"]) $(s).hidden = s !== id; say(""); }
document.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => {
  const info = soon[b.dataset.p];
  if (info) { $("sname").textContent = info[0]; $("show").textContent = info[1]; }
  show(info ? "soon" : "fam");
}));
document.querySelectorAll(".back").forEach((b) => (b.onclick = () => show("boards")));

onAuthStateChanged(auth, (u) => {
  show("boards");
  $("guest").hidden = !!u; $("dash").hidden = $("out").hidden = !u;
  $("list").replaceChildren();
  if (u) load().catch((e) => say(e.message));
});
