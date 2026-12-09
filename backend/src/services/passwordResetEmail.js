async function sendPasswordResetEmail(email, token) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const frontendUrl = process.env.FRONTEND_URL;

  if (!apiKey || !from || !frontendUrl) {
    throw new Error('Password reset email is not configured.');
  }

  if (typeof fetch !== 'function') {
    throw new Error('Password reset email delivery is unavailable.');
  }

  const resetUrl = new URL('/reset-password', frontendUrl);
  resetUrl.searchParams.set('token', token);
  const htmlResetUrl = resetUrl.toString().replace(/&/g, '&amp;').replace(/"/g, '&quot;');

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      from,
      to: [email],
      subject: 'Reset your MarketPulse password',
      text: `Use this link to reset your MarketPulse password. It expires in 30 minutes: ${resetUrl}`,
      html: `<p>Use the link below to reset your MarketPulse password. It expires in 30 minutes.</p><p><a href="${htmlResetUrl}">Reset password</a></p>`,
    }),
  });

  if (!response.ok) {
    // Do not include provider response details, credentials, or reset URLs in errors.
    throw new Error('Password reset email delivery failed.');
  }
}

module.exports = { sendPasswordResetEmail };
