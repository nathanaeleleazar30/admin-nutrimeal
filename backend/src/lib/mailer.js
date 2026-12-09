let nodemailer = null;
try {
  nodemailer = require('nodemailer');
} catch {
  nodemailer = null;
}

async function sendMailWithFallback({ to, subject, text, html, devLabel, otp }) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user || 'no-reply@nutrimeal.id';
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();

  // Opsi 1 (Tercepat di Cloud/Render): HTTP API Resend (port 443, tidak pernah diblokir firewall)
  if (resendApiKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `NutriMeal Catering <${process.env.RESEND_FROM || 'onboarding@resend.dev'}>`,
        to: [to],
        subject,
        text,
        html,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Gagal kirim email via Resend (${res.status}): ${errBody}`);
    }
    return { sent: true, mode: 'resend' };
  }

  // Opsi 2: SMTP (Nodemailer) dengan timeout agar tidak hang lama di Render
  if (nodemailer && host && user && pass) {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });

    await transporter.sendMail({
      from: `"NutriMeal Catering" <${from}>`,
      to,
      subject,
      text,
      html,
    });

    return { sent: true, mode: 'smtp' };
  }

  console.log(`📧 [DEV ${devLabel}] Kode OTP untuk ${to}: ${otp} (berlaku 10 menit; SMTP belum diset di .env)`);
  return { sent: false, mode: 'console_log' };
}

async function sendVerificationOtp({ to, otp, name = 'Pelanggan NutriMeal' }) {
  return sendMailWithFallback({
    to,
    otp,
    devLabel: 'EMAIL VERIFICATION OTP',
    subject: `Kode Verifikasi Email NutriMeal: ${otp}`,
    text: `Halo ${name},\n\nKode OTP verifikasi email Anda adalah: ${otp}\nKode ini berlaku selama 10 menit.\n\nJika Anda tidak merasa meminta kode ini, silakan abaikan email ini.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="color: #065f46; margin-bottom: 8px;">Verifikasi Email NutriMeal</h2>
        <p style="color: #334155; font-size: 14px;">Halo <b>${name}</b>,</p>
        <p style="color: #334155; font-size: 14px;">Gunakan kode OTP berikut untuk memverifikasi alamat email Anda (berlaku selama 10 menit):</p>
        <div style="margin: 20px 0; padding: 14px; background: #ecfdf5; border: 1px dashed #059669; border-radius: 8px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 8px; color: #065f46;">
          ${otp}
        </div>
        <p style="color: #64748b; font-size: 12px;">Jika Anda tidak meminta verifikasi ini, silakan abaikan email ini.</p>
      </div>
    `,
  });
}

async function sendPasswordResetOtp({ to, otp, name = 'Pelanggan NutriMeal' }) {
  return sendMailWithFallback({
    to,
    otp,
    devLabel: 'PASSWORD RESET OTP',
    subject: `Kode OTP Reset Kata Sandi NutriMeal: ${otp}`,
    text: `Halo ${name},\n\nKode OTP untuk mengatur ulang kata sandi akun NutriMeal Anda adalah: ${otp}\nKode ini berlaku selama 10 menit.\n\nJika Anda tidak meminta reset kata sandi, silakan abaikan email ini.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="color: #065f46; margin-bottom: 8px;">Reset Kata Sandi NutriMeal</h2>
        <p style="color: #334155; font-size: 14px;">Halo <b>${name}</b>,</p>
        <p style="color: #334155; font-size: 14px;">Gunakan kode OTP berikut untuk mengatur ulang kata sandi akun Anda (berlaku selama 10 menit):</p>
        <div style="margin: 20px 0; padding: 14px; background: #ecfdf5; border: 1px dashed #059669; border-radius: 8px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 8px; color: #065f46;">
          ${otp}
        </div>
        <p style="color: #64748b; font-size: 12px;">Jika Anda tidak meminta reset kata sandi, abaikan email ini dan akun Anda tetap aman.</p>
      </div>
    `,
  });
}

module.exports = {
  sendVerificationOtp,
  sendPasswordResetOtp,
};
