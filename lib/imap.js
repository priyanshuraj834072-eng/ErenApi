import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";

const client = (user, pass) => new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user, pass }, logger: false, socketTimeout: 20000 });

// Trust only Gmail's own (top-most) DKIM/DMARC result, for a FamPay domain
export function authOk(header, domains) {
  const h = String(header || "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!h.startsWith("mx.google.com")) return false;
  return h.split(";").some((c) => {
    const m = c.trim().startsWith("dkim=pass") ? c.match(/header\.(?:d|i)=@?(?:[^ @]*@)?([a-z0-9.-]+)/)
      : c.trim().startsWith("dmarc=pass") ? c.match(/header\.from=([a-z0-9.-]+)/) : null;
    return Boolean(m && domains.some((d) => m[1] === d || m[1].endsWith("." + d)));
  });
}

export async function testLogin(user, pass) {
  const c = client(user, pass);
  await c.connect();
  await c.logout();
}

export async function imapBodies(user, pass, query, domains, senderAllowed) {
  const c = client(user, pass);
  await c.connect();
  try {
    await c.mailboxOpen("INBOX", { readOnly: true });
    const ids = (await c.search({ gmraw: query }, { uid: true })) || [];
    const out = [];
    for (const id of ids.slice(-30).reverse()) {
      const msg = await c.fetchOne(String(id), { source: true, internalDate: true }, { uid: true });
      const mail = await simpleParser(msg.source);
      const auth = mail.headerLines.find((x) => x.key === "authentication-results");
      if (!senderAllowed(mail.from?.text) || !authOk(auth?.line.replace(/^[^:]+:/, ""), domains)) continue;
      out.push(`${mail.text || mail.html || ""}\n\nGmail-Received: ${new Date(msg.internalDate).toISOString()}`);
    }
    return out;
  } finally {
    await c.logout().catch(() => {});
  }
}
