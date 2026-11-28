/**
 * E-mails do login (código de 6 números do "Esqueci minha senha") por SMTP — por padrão o Gmail do dono
 * (grátis, até ~500 por dia, entrega para qualquer endereço, sem domínio próprio).
 *   SMTP_USER=seuemail@gmail.com   SMTP_PASS=senha de app do Google (16 letras)
 *   opcionais: SMTP_HOST (smtp.gmail.com), SMTP_PORT (465), EMAIL_FROM_NAME (Carretel)
 * Sem SMTP configurado (desenvolvimento) o código só aparece no console do servidor.
 */
import "server-only";
import nodemailer from "nodemailer";
import { appUrl } from "@/config/brand";
import { legal } from "@/config/legal";
import { codeEmailHtml, codeEmailText } from "./email-template";
import { logError } from "@/server/log";
import { isAppLocale, type AppLocale } from "@/i18n/locales";

const SUBJECT: Record<string, Record<AppLocale, string>> = {
  "forget-password": { "pt-BR": "Seu código para trocar a senha", es: "Su código para cambiar la contraseña", en: "Your code to change your password", fr: "Votre code pour changer de mot de passe", ko: "비밀번호 변경 코드" },
  "sign-in": { "pt-BR": "Seu código de acesso", es: "Su código de acceso", en: "Your sign-in code", fr: "Votre code d'accès", ko: "로그인 코드" },
  "email-verification": { "pt-BR": "Confirme seu e-mail", es: "Confirme su correo", en: "Confirm your email", fr: "Confirmez votre e-mail", ko: "이메일을 확인하세요" },
};

/** Idioma de quem pediu o código: cookie do next-intl (NEXT_LOCALE) ou o idioma do endereço de onde veio o pedido. */
export async function requestLocale(): Promise<AppLocale> {
  try {
    const { cookies, headers } = await import("next/headers");
    const fromCookie = (await cookies()).get("NEXT_LOCALE")?.value;
    if (isAppLocale(fromCookie)) return fromCookie;
    const ref = (await headers()).get("referer");
    const seg = ref ? new URL(ref).pathname.split("/")[1] : undefined;
    if (isAppLocale(seg)) return seg;
  } catch {
    /* fora de uma requisição (script ou teste) */
  }
  return "pt-BR";
}

let transport: nodemailer.Transporter | null = null;
function smtp(): nodemailer.Transporter | null {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) return null;
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user, pass: pass.replace(/\s+/g, "") }, // a senha de app do Google vem com espaços
    });
  }
  return transport;
}

/** Há envio de e-mail configurado? Sem ele, o código de troca de senha é gerado pelo admin. */
export function emailEnabled(): boolean {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

export async function sendAuthCode(email: string, otp: string, type: string, locale?: AppLocale) {
  locale ??= await requestLocale();
  const subject = SUBJECT[type]?.[locale] ?? SUBJECT["forget-password"]![locale];
  const t = smtp();
  if (!t) {
    console.info(`\n[carretel] ${subject} para ${email}: ${otp}\n`);
    return;
  }
  const data = {
    locale,
    subject,
    code: otp,
    minutes: 30,
    actionUrl: `${appUrl()}/${locale}/esqueci-senha?email=${encodeURIComponent(email)}&codigo=1`,
    supportEmail: legal.supportEmail,
    cnpj: legal.cnpj,
  };
  try {
    await t.sendMail({
      from: { name: process.env.EMAIL_FROM_NAME || "Carretel", address: process.env.SMTP_USER! },
      to: email,
      subject,
      text: codeEmailText(data),
      html: codeEmailHtml(data),
    });
  } catch (err) {
    await logError("auth_email_failed", err, { source: "email", lookupRequest: false });
    throw new Error("email_failed");
  }
}
