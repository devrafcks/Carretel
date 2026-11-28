/**
 * HTML do e-mail do código (troca de senha / acesso). Feito para clientes de e-mail:
 * tabelas, estilos inline, fontes seguras, só tema claro e um texto escondido de pré-visualização.
 */
import type { AppLocale } from "@/i18n/locales";
export type CodeEmail = {
  locale: AppLocale;
  subject: string;
  code: string;
  minutes: number;
  actionUrl: string;
  supportEmail: string;
  cnpj: string;
};

const C = {
  ink: "#121815",
  muted: "#515b57",
  line: "#e3ebe6",
  bg: "#f2f6f3",
  mint: "#eafaf0",
  mintStrong: "#d2f5e1",
  green: "#1f855d",
  greenDark: "#0b6545",
  white: "#ffffff",
};

type Copy = { preheader: string; hello: string; lead: string; valid: string; button: string; howTitle: string; steps: string[]; safeTitle: string; safe: string; help: string; tagline: string; textCode: string; textNew: string; textNotYou: string; textHelp: string };

/** Textos do e-mail nos 5 idiomas do app. */
function copy(e: Pick<CodeEmail, "locale" | "code" | "minutes">): Copy {
  const m = e.minutes;
  const c = e.code;
  const T: Record<AppLocale, Copy> = {
    "pt-BR": {
      preheader: `Seu código: ${c}. Vale por ${m} minutos.`,
      hello: "Olá!",
      lead: "Recebemos um pedido para criar uma senha nova na sua conta do Carretel. Use o código abaixo:",
      valid: `Vale por ${m} minutos e só pode ser usado uma vez.`,
      button: "Criar minha senha nova",
      howTitle: "Como usar",
      steps: ["Toque no botão acima (ou abra “Esqueci minha senha”).", "Digite o código de 6 números.", "Escolha a senha nova e pronto."],
      safeTitle: "Não foi você?",
      safe: "Pode ignorar este e-mail: sua senha continua a mesma. Nunca passe este código para ninguém, nem para quem diz ser do Carretel.",
      help: "Dúvidas? Responda este e-mail ou escreva para",
      tagline: "O caderno do seu taller.",
      textCode: "Seu código",
      textNew: "Criar a senha nova",
      textNotYou: "Não foi você? Ignore este e-mail: sua senha continua a mesma.",
      textHelp: "Dúvidas",
    },
    es: {
      preheader: `Su código: ${c}. Vale ${m} minutos.`,
      hello: "¡Hola!",
      lead: "Recibimos un pedido para crear una contraseña nueva en su cuenta de Carretel. Use el código de abajo:",
      valid: `Vale ${m} minutos y se usa una sola vez.`,
      button: "Crear mi contraseña nueva",
      howTitle: "Cómo usarlo",
      steps: ["Toque el botón de arriba (o abra “Olvidé mi contraseña”).", "Escriba el código de 6 números.", "Elija la contraseña nueva y listo."],
      safeTitle: "¿No fue usted?",
      safe: "Puede ignorar este correo: su contraseña sigue igual. Nunca pase este código a nadie, ni a quien diga ser de Carretel.",
      help: "¿Dudas? Responda este correo o escriba a",
      tagline: "El cuaderno de su taller.",
      textCode: "Su código",
      textNew: "Crear la contraseña nueva",
      textNotYou: "¿No fue usted? Ignore este correo: su contraseña sigue igual.",
      textHelp: "Dudas",
    },
    en: {
      preheader: `Your code: ${c}. Valid for ${m} minutes.`,
      hello: "Hello!",
      lead: "We received a request to create a new password for your Carretel account. Use the code below:",
      valid: `Valid for ${m} minutes and can only be used once.`,
      button: "Create my new password",
      howTitle: "How to use it",
      steps: ["Tap the button above (or open “I forgot my password”).", "Enter the 6-digit code.", "Choose your new password and you're done."],
      safeTitle: "Wasn't you?",
      safe: "You can ignore this email: your password stays the same. Never share this code with anyone, not even someone claiming to be from Carretel.",
      help: "Questions? Reply to this email or write to",
      tagline: "Your workshop's notebook.",
      textCode: "Your code",
      textNew: "Create the new password",
      textNotYou: "Wasn't you? Ignore this email: your password stays the same.",
      textHelp: "Questions",
    },
    fr: {
      preheader: `Votre code : ${c}. Valable ${m} minutes.`,
      hello: "Bonjour !",
      lead: "Nous avons reçu une demande de nouveau mot de passe pour votre compte Carretel. Utilisez le code ci-dessous :",
      valid: `Valable ${m} minutes, utilisable une seule fois.`,
      button: "Créer mon nouveau mot de passe",
      howTitle: "Mode d'emploi",
      steps: ["Touchez le bouton ci-dessus (ou ouvrez « Mot de passe oublié »).", "Saisissez le code à 6 chiffres.", "Choisissez le nouveau mot de passe, c'est fait."],
      safeTitle: "Ce n'était pas vous ?",
      safe: "Vous pouvez ignorer cet e-mail : votre mot de passe reste le même. Ne donnez jamais ce code à personne, même à quelqu'un qui dit venir de Carretel.",
      help: "Des questions ? Répondez à cet e-mail ou écrivez à",
      tagline: "Le carnet de votre atelier.",
      textCode: "Votre code",
      textNew: "Créer le nouveau mot de passe",
      textNotYou: "Ce n'était pas vous ? Ignorez cet e-mail : votre mot de passe reste le même.",
      textHelp: "Questions",
    },
    ko: {
      preheader: `인증 코드: ${c}. ${m}분 동안 유효합니다.`,
      hello: "안녕하세요!",
      lead: "Carretel 계정의 새 비밀번호 요청을 받았습니다. 아래 코드를 사용하세요:",
      valid: `${m}분 동안 유효하며 한 번만 쓸 수 있습니다.`,
      button: "새 비밀번호 만들기",
      howTitle: "사용 방법",
      steps: ["위 버튼을 누르세요 (또는 “비밀번호를 잊었어요”를 여세요).", "6자리 코드를 입력하세요.", "새 비밀번호를 정하면 끝입니다."],
      safeTitle: "본인이 아닌가요?",
      safe: "이 메일은 무시해도 됩니다: 비밀번호는 그대로입니다. 이 코드는 Carretel 직원이라고 하는 사람을 포함해 누구에게도 알려 주지 마세요.",
      help: "궁금한 점은 이 메일에 답장하거나 다음 주소로 보내세요:",
      tagline: "봉제 공장의 장부.",
      textCode: "인증 코드",
      textNew: "새 비밀번호 만들기",
      textNotYou: "본인이 아닌가요? 이 메일은 무시하세요: 비밀번호는 그대로입니다.",
      textHelp: "문의",
    },
  };
  return T[e.locale] ?? T["pt-BR"];
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function codeEmailHtml(e: CodeEmail): string {
  const L = copy(e);
  const digits = e.code
    .split("")
    .map(
      (d) =>
        `<td align="center" style="width:40px;height:54px;background:${C.white};border:1px solid ${C.mintStrong};border-radius:12px;font-family:'Courier New',Courier,monospace;font-size:30px;font-weight:bold;color:${C.ink}">${esc(d)}</td><td style="width:6px"></td>`,
    )
    .join("");

  return `<!doctype html>
<html lang="${e.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${esc(e.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${C.bg};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg}">${esc(L.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}">
<tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px">

    <!-- marca -->
    <tr><td style="background:${C.ink};border-radius:20px 20px 0 0;padding:22px 28px">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="width:30px;height:30px;background:${C.green};border-radius:15px;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:${C.white}">C</td>
        <td style="padding-left:10px;font-family:Arial,Helvetica,sans-serif;font-size:19px;font-weight:bold;color:${C.white};letter-spacing:-0.2px">carretel</td>
      </tr></table>
    </td></tr>

    <!-- corpo -->
    <tr><td style="background:${C.white};padding:30px 28px 8px;font-family:Arial,Helvetica,sans-serif;color:${C.ink}">
      <p style="margin:0;font-size:22px;font-weight:bold">${esc(e.subject)}</p>
      <p style="margin:14px 0 0;font-size:15px;line-height:22px;color:${C.muted}">${esc(L.hello)} ${esc(L.lead)}</p>
    </td></tr>

    <!-- código -->
    <tr><td style="background:${C.white};padding:18px 28px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.mint};border-radius:16px">
        <tr><td align="center" style="padding:22px 12px 8px">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>${digits}</tr></table>
        </td></tr>
        <tr><td align="center" style="padding:6px 16px 20px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:${C.greenDark}">${esc(L.valid)}</td></tr>
      </table>
    </td></tr>

    <!-- botão -->
    <tr><td align="center" style="background:${C.white};padding:24px 28px 6px">
      <a href="${esc(e.actionUrl)}" style="display:inline-block;background:${C.ink};color:${C.white};font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;text-decoration:none;padding:15px 28px;border-radius:999px">${esc(L.button)}</a>
    </td></tr>

    <!-- como usar -->
    <tr><td style="background:${C.white};padding:22px 28px 6px;font-family:Arial,Helvetica,sans-serif">
      <p style="margin:0 0 10px;font-size:13px;font-weight:bold;color:${C.ink};text-transform:uppercase;letter-spacing:0.6px">${esc(L.howTitle)}</p>
      ${L.steps
        .map(
          (s, i) =>
            `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px"><tr><td valign="top" style="width:24px"><div style="width:24px;height:24px;background:${C.mint};border-radius:12px;text-align:center;font-size:12px;font-weight:bold;color:${C.greenDark};line-height:24px">${i + 1}</div></td><td style="padding-left:10px;font-size:14px;line-height:22px;color:${C.muted}">${esc(s)}</td></tr></table>`,
        )
        .join("")}
    </td></tr>

    <!-- segurança -->
    <tr><td style="background:${C.white};padding:14px 28px 28px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${C.line}">
        <tr><td style="padding-top:18px;font-family:Arial,Helvetica,sans-serif">
          <p style="margin:0;font-size:13px;font-weight:bold;color:${C.ink}">${esc(L.safeTitle)}</p>
          <p style="margin:4px 0 0;font-size:13px;line-height:20px;color:${C.muted}">${esc(L.safe)}</p>
        </td></tr>
      </table>
    </td></tr>

    <!-- rodapé -->
    <tr><td style="background:${C.white};border-radius:0 0 20px 20px;border-top:1px solid ${C.line};padding:18px 28px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:${C.muted}">
      ${esc(L.help)} <a href="mailto:${esc(e.supportEmail)}" style="color:${C.greenDark};text-decoration:underline">${esc(e.supportEmail)}</a>.
    </td></tr>
    <tr><td align="center" style="padding:16px 12px 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:16px;color:${C.muted}">
      Carretel · ${esc(L.tagline)}${e.cnpj ? ` · CNPJ ${esc(e.cnpj)}` : ""}
    </td></tr>

  </table>
</td></tr>
</table>
</body>
</html>`;
}

export function codeEmailText(e: CodeEmail): string {
  const L = copy(e);
  return `${e.subject}\n\n${L.textCode}: ${e.code}\n${L.valid}\n\n${L.textNew}: ${e.actionUrl}\n\n${L.textNotYou}\n${L.textHelp}: ${e.supportEmail}`;
}
