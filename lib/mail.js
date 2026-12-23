// Sends the reset code with Resend. Needs RESEND_API_KEY and MAIL_FROM in Vercel env vars.
export async function sendCode(to, code) {
  const { RESEND_API_KEY, MAIL_FROM } = process.env;
  if (!RESEND_API_KEY || !MAIL_FROM) throw new Error("Email is not configured");

  const html = `<div style="background:#17120f;padding:32px;border-radius:16px;max-width:460px;margin:auto;font-family:Arial,sans-serif;color:#f6ede4">
<div style="font-size:20px;font-weight:bold">Eren<span style="color:#ff7a45">Api</span></div>
<p style="color:#cbbdb0">Use this code to reset your password:</p>
<div style="background:#261d18;border-radius:12px;padding:22px;text-align:center;font-size:36px;font-weight:bold;letter-spacing:10px">${code}</div>
<p style="color:#a8998c;font-size:13px">It expires in 10 minutes. If you didn't ask for this, you can ignore this email.</p>
</div>`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: MAIL_FROM,
      to: [to],
      subject: `${code} is your ErenApi code`,
      html,
      text: `Your ErenApi password reset code is ${code}. It expires in 10 minutes.`
    })
  });
  if (!r.ok) throw new Error(`Resend failed (${r.status})`);
}
