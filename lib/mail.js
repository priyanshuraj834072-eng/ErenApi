// Sends the reset code with Resend. Needs RESEND_API_KEY and MAIL_FROM in Vercel env vars.
export async function sendCode(to, code, purpose = "reset your password") {
  const { RESEND_API_KEY, MAIL_FROM } = process.env;
  if (!RESEND_API_KEY || !MAIL_FROM) throw new Error("Email is not configured");

  const html = `<div style="background:#08090d;padding:32px;border-radius:16px;max-width:460px;margin:auto;font-family:Arial,sans-serif;color:#eef1fa">
<div style="font-size:20px;font-weight:bold">Eren Gateway</div>
<p style="color:#c3c9da">Use this code to ${purpose}:</p>
<div style="background:#1a1d28;border-radius:12px;padding:22px;text-align:center;font-size:36px;font-weight:bold;letter-spacing:10px">${code}</div>
<p style="color:#8d94ab;font-size:13px">It expires in 10 minutes. If you didn't ask for this, you can ignore this email.</p>
</div>`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: MAIL_FROM,
      to: [to],
      subject: `${code} is your Eren Gateway code`,
      html,
      text: `Your Eren Gateway code is ${code}. It expires in 10 minutes.`
    })
  });
  if (!r.ok) throw new Error(`Resend failed (${r.status})`);
}
