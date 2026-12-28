import type { Brand } from '../brand.js';
import { messages } from '../ui/i18n.js';

/**
 * Texts of the invitation email (Figma «Emails · Round 9», with the sign-in
 * line of Round 11). The plain-text lines are written out as approved, at most 54
 * characters each; only the brand name, domain, support address and the link
 * are filled in. The HTML disclosure is the portal's (messages/common.ts).
 */
export const email = messages({
  en: {
    hint: 'If the button does not work, copy and paste this link into your browser:',
    support: 'Questions? Write to',
    textFooter: (b: Brand) => `Questions? Write to ${b.supportEmail}\n\n${b.name} · ${b.domain}\nIndependent project. Not affiliated with or endorsed\nby AimHarder.`,
    subject: (name: string) => `Your ${name} invitation`,
    preheader: 'Use your AimHarder account from the AI app you already have. The link works for 7 days.',
    title: 'You’re invited',
    body: 'Use your own AimHarder account from the AI app you already have: see your classes, workouts and activity, and manage your bookings. Accept with your AimHarder email and password. The link works for 7 days.',
    button: 'Accept invitation',
    reason: 'You received this email because an administrator invited this address.',
    textIntro: 'Use your own AimHarder account from the AI app you\nalready have: see your classes, workouts and activity,\nand manage your bookings.\n\nAccept with your AimHarder email and password:',
    textLifetime: 'The link works for 7 days.',
    textReason: 'You received this email because an administrator\ninvited this address. If you weren’t expecting it,\nyou can ignore it.',
  },
  es: {
    hint: 'Si el botón no funciona, copia y pega este enlace en tu navegador:',
    support: '¿Preguntas? Escribe a',
    textFooter: (b: Brand) => `¿Preguntas? Escribe a ${b.supportEmail}\n\n${b.name} · ${b.domain}\nProyecto independiente. No está afiliado a AimHarder\nni cuenta con su respaldo.`,
    subject: (name: string) => `Tu invitación a ${name}`,
    preheader: 'Usa tu cuenta de AimHarder desde la app de IA que ya tienes. El enlace funciona durante 7 días.',
    title: 'Tienes una invitación',
    body: 'Usa tu propia cuenta de AimHarder desde la app de IA que ya tienes: consulta tus clases, entrenamientos y actividad, y gestiona tus reservas. Acepta con tu correo y tu contraseña de AimHarder. El enlace funciona durante 7 días.',
    button: 'Aceptar invitación',
    reason: 'Has recibido este correo porque un administrador ha invitado a esta dirección.',
    textIntro: 'Usa tu propia cuenta de AimHarder desde la app de IA\nque ya tienes: consulta tus clases, entrenamientos y\nactividad, y gestiona tus reservas.\n\nAcepta con tu correo y tu contraseña de AimHarder:',
    textLifetime: 'El enlace funciona durante 7 días.',
    textReason: 'Has recibido este correo porque un administrador ha\ninvitado a esta dirección. Si no lo esperabas, puedes\nignorarlo.',
  },
});
