import nodemailer from 'nodemailer'

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
})

export async function sendMail({ to, subject, html }) {
  try {
    await transporter.sendMail({
      from: `"Elite Pet Care" <${process.env.MAIL_FROM}>`,
      to,
      subject,
      html,
    })
  } catch (err) {
    console.error('[mail] failed:', err.message)
  }
}