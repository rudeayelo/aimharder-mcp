import { messages } from '../ui/i18n.js';

/**
 * Texts of the invitation, verification and recovery emails (Figma «Emails ·
 * Round 9»). The plain-text lines are written out as approved, at most 54
 * characters each; only the brand name, domain, support address and the link
 * are filled in.
 */
type Brand = { name: string; domain: string; supportEmail: string };
type Email = {
  subject: (name: string) => string;
  preheader: string;
  title: string;
  body: string;
  button: string;
  reason: string;
  /** The plain-text paragraphs before the link, with their line breaks. */
  textIntro: string;
  /** The plain-text line after the link. */
  textLifetime: string;
  /** The plain-text reason and what to do, with its line breaks. */
  textReason: string;
};

export const email = messages({
  en: {
    hint: 'If the button does not work, copy and paste this link into your browser:',
    support: 'Questions? Write to',
    disclosure: 'Independent project. Not affiliated with or endorsed by AimHarder.',
    textFooter: (b: Brand) => `Questions? Write to ${b.supportEmail}\n\n${b.name} · ${b.domain}\nIndependent project. Not affiliated with or endorsed\nby AimHarder.`,
    invitation: {
      subject: name => `Your ${name} invitation`,
      preheader: 'Use your AimHarder account from the AI app you already have. The link works for 7 days.',
      title: 'You’re invited',
      body: 'Use your own AimHarder account from the AI app you already have: see your classes, workouts and activity, and manage your bookings. Accept with this email address, with Google or with a password. The link works for 7 days.',
      button: 'Accept invitation',
      reason: 'You received this email because an administrator invited this address.',
      textIntro: 'Use your own AimHarder account from the AI app you\nalready have: see your classes, workouts and activity,\nand manage your bookings.\n\nAccept with this email address, with Google or with\na password:',
      textLifetime: 'The link works for 7 days.',
      textReason: 'You received this email because an administrator\ninvited this address. If you weren’t expecting it,\nyou can ignore it.',
    } satisfies Email as Email,
    verification: {
      subject: name => `Verify your email for ${name}`,
      preheader: 'Open the link within 1 hour to finish joining.',
      title: 'Verify your email',
      body: 'Open this link within 1 hour to finish joining. Then you can sign in.',
      button: 'Verify email',
      reason: 'You received this email because this address was used to accept an invitation.',
      textIntro: 'Open this link to finish joining.\nThen you can sign in.',
      textLifetime: 'The link works for 1 hour.',
      textReason: 'You received this email because this address was\nused to accept an invitation. If that wasn’t you,\nyou can ignore it.',
    } satisfies Email as Email,
    recovery: {
      subject: name => `Reset your ${name} password`,
      preheader: 'This is your portal password, not your AimHarder one. The link works for 1 hour.',
      title: 'Reset your portal password',
      body: 'Use this link within 1 hour to set a new portal password. Your AimHarder password doesn’t change. If you didn’t ask for this, ignore this email and nothing changes.',
      button: 'Set new password',
      reason: 'You received this email because someone asked to reset the portal password for this address.',
      textIntro: 'Use this link to set a new portal password.\nYour AimHarder password doesn’t change.',
      textLifetime: 'The link works for 1 hour.',
      textReason: 'You received this email because someone asked to\nreset the portal password for this address. If you\ndidn’t ask for it, ignore this email: nothing\nchanges.',
    } satisfies Email as Email,
  },
  es: {
    hint: 'Si el botón no funciona, copia y pega este enlace en tu navegador:',
    support: '¿Preguntas? Escribe a',
    disclosure: 'Proyecto independiente. No está afiliado a AimHarder ni cuenta con su respaldo.',
    textFooter: (b: Brand) => `¿Preguntas? Escribe a ${b.supportEmail}\n\n${b.name} · ${b.domain}\nProyecto independiente. No está afiliado a AimHarder\nni cuenta con su respaldo.`,
    invitation: {
      subject: name => `Tu invitación a ${name}`,
      preheader: 'Usa tu cuenta de AimHarder desde la app de IA que ya tienes. El enlace funciona durante 7 días.',
      title: 'Tienes una invitación',
      body: 'Usa tu propia cuenta de AimHarder desde la app de IA que ya tienes: consulta tus clases, entrenamientos y actividad, y gestiona tus reservas. Acepta con este correo electrónico, con Google o con una contraseña. El enlace funciona durante 7 días.',
      button: 'Aceptar invitación',
      reason: 'Has recibido este correo porque un administrador ha invitado a esta dirección.',
      textIntro: 'Usa tu propia cuenta de AimHarder desde la app de IA\nque ya tienes: consulta tus clases, entrenamientos y\nactividad, y gestiona tus reservas.\n\nAcepta con este correo electrónico, con Google o con\nuna contraseña:',
      textLifetime: 'El enlace funciona durante 7 días.',
      textReason: 'Has recibido este correo porque un administrador ha\ninvitado a esta dirección. Si no lo esperabas, puedes\nignorarlo.',
    },
    verification: {
      subject: name => `Verifica tu correo para ${name}`,
      preheader: 'Abre el enlace en menos de 1 hora para terminar de unirte.',
      title: 'Verifica tu correo',
      body: 'Abre este enlace en menos de 1 hora para terminar de unirte. Después podrás iniciar sesión.',
      button: 'Verificar correo',
      reason: 'Has recibido este correo porque se usó esta dirección para aceptar una invitación.',
      textIntro: 'Abre este enlace para terminar de unirte.\nDespués podrás iniciar sesión.',
      textLifetime: 'El enlace funciona durante 1 hora.',
      textReason: 'Has recibido este correo porque se usó esta\ndirección para aceptar una invitación. Si no has\nsido tú, puedes ignorarlo.',
    },
    recovery: {
      subject: name => `Restablece tu contraseña de ${name}`,
      preheader: 'Es la contraseña del portal, no la de AimHarder. El enlace funciona durante 1 hora.',
      title: 'Restablece la contraseña del portal',
      body: 'Usa este enlace en menos de 1 hora para crear una nueva contraseña del portal. Tu contraseña de AimHarder no cambia. Si no lo has pedido, ignora este correo y no cambiará nada.',
      button: 'Crear nueva contraseña',
      reason: 'Has recibido este correo porque alguien pidió restablecer la contraseña del portal de esta dirección.',
      textIntro: 'Usa este enlace para crear una nueva contraseña del\nportal. Tu contraseña de AimHarder no cambia.',
      textLifetime: 'El enlace funciona durante 1 hora.',
      textReason: 'Has recibido este correo porque alguien pidió\nrestablecer la contraseña del portal de esta\ndirección. Si no lo has pedido, ignora este correo:\nno cambiará nada.',
    },
  },
});
