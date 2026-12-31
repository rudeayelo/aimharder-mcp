import { brand } from '../brand.js';
import { messages } from '../ui/i18n.js';

/** The full name of the person responsible for the data. */
const controllerName = 'Miguel Pérez Ayelo';
/** The day this text last changed, as YYYY-MM-DD. */
export const publicationDate = '2026-12-29';

/**
 * Privacy. The Spanish text is the maintainer's; the English one says the
 * same. A section is a title, then in this order the parts it has: `text`,
 * `items` (a term and what it means) and `after`. A line break in a text starts
 * a new paragraph. The key of a section is its anchor.
 */
export const privacy = messages({
  en: {
    updated: (date: string) => `Last updated: ${date}`,
    onThisPage: 'On this page',
    intro: `${brand.name} lets you use your AimHarder account from an AI app. It is an independent project: it is not an AimHarder product.`,
    sections: {
      controller: {
        title: 'Who is responsible for your data',
        text: `${controllerName} is responsible for the data ${brand.name} handles. For anything about it, write to ${brand.supportEmail}.`,
      },
      stored: {
        title: 'What we store',
        items: {
          access: { term: 'Your AimHarder sign-in:', text: 'your AimHarder email and password, encrypted. The service can decrypt them, because it needs them to sign in to AimHarder for you. Whoever runs the service controls the keys to that encryption.' },
          account: { term: 'Your account here:', text: 'the email you were invited at, your invitation, your status (active or suspended), your role, your AimHarder account number (encrypted) and fingerprints that let us recognize your AimHarder account without storing those details in the clear. Whoever runs the service sees each participant’s email and can suspend an account. If you were invited and never signed in, we store your email and the invitation; write to us to delete them.' },
          settings: { term: 'Your settings:', text: 'your default gym and whether you want to confirm actions.' },
          sessions: { term: 'Your sessions:', text: 'the key that keeps them open, when they were opened and when they expire, and the IP address and browser you signed in from.' },
          apps: { term: 'Your AI apps:', text: 'which ones you have authorized, with their name and the address they return to, the permissions you gave them and the keys they use for access. If you revoke one, it stays recorded as revoked. When an app registers, we store a fingerprint of its IP address for 1 hour, to slow down abuse.' },
          actions: { term: 'What we need so an action is not repeated:', text: 'when you post, book, cancel or delete, we store the type of action and its details (encrypted) for 10 minutes, such as the booking or the result you post.' },
          attempts: { term: 'Sign-in attempts:', text: 'fingerprints of the email and IP address of failed attempts, for about 20 minutes, to slow down attacks. If AimHarder rejects your saved password, we record that until you sign in again or delete the account.' },
        },
        after: 'Outside those 10 minutes, we do not keep a copy of your classes, bookings, workouts, activity or records: they are requested from AimHarder when your AI app asks for them. We do not receive your conversations either, only the requests your app makes for you.',
      },
      purposes: {
        title: 'What for, and on what basis',
        text: 'We use this data to give you the service you ask for (Article 6(1)(b) of the GDPR) and to protect it and fix faults (legitimate interest, Article 6(1)(f)). We do not sell it, there is no advertising and we do not use it to train models.',
      },
      recipients: {
        title: 'Who else receives it',
        items: {
          aimharder: { term: 'AimHarder:', text: 'receives your email and password when the service signs in for you, and the actions you ask for.' },
          app: { term: 'Your AI app', text: '(for example, ChatGPT or Hermes): receives the answers to what you ask. From there, its own privacy policy applies.' },
          cloudflare: { term: 'Cloudflare:', text: `hosts the service and its database, and forwards what you write to ${brand.supportEmail}.` },
          resend: { term: 'Resend:', text: 'sends the invitation emails and our replies.' },
          google: { term: 'Google:', text: 'hosts the mailbox where we read and answer those emails.' },
        },
        after: 'Cloudflare, Resend and Google are companies in the United States. Transfers are made with the safeguards the GDPR provides for (EU-US Data Privacy Framework or standard contractual clauses).',
      },
      logs: {
        title: 'Technical logs',
        text: 'To detect faults we store, on a server of our own, which operation ran, when, how long it took and how it ended, for 90 days. They also help us know which features are used. They do not include your identity, your data or the content of your requests.',
      },
      cookies: {
        title: 'Cookies',
        text: 'We only use our own cookies: the one for your session (7 days, renewable while you use it), the ones for language and theme (1 year) and a 30-minute one to celebrate the first app you connect, plus the occasional very short-lived technical one when you authorize or disconnect apps. We use neither analytics cookies nor third-party cookies.',
      },
      retention: {
        title: 'How long, and how to delete it',
        text: 'We store your data while you have the account. You can delete it in Settings › Account › Delete account: your sign-in details, your sessions, your authorized apps and your invitation are removed immediately. If something fails, your access is blocked and the deletion is completed later. If your account is suspended, ask us by email to delete it.\nBackups normally disappear after 30 days and, if something fails in the cleanup, after 60 at most. We keep random internal identifiers and the date of the deletion, so that restoring a backup does not bring your account back. Resend keeps its own record of the emails we send you.',
        after: 'Deleting your account does not cancel bookings or delete activity in AimHarder.',
      },
      rights: {
        title: 'Your rights',
        text: `You can ask for access to your data, correct it, delete it, restrict or object to its use and receive a copy: write to ${brand.supportEmail}. If you think we do not handle it properly, you can complain to the Spanish Data Protection Agency (aepd.es).`,
      },
      changes: {
        title: 'Changes',
        text: 'If what we store or who receives it changes, we will update this page and its date.',
      },
    },
  },
  es: {
    updated: (date: string) => `Última actualización: ${date}`,
    onThisPage: 'En esta página',
    intro: `${brand.name} te permite usar tu cuenta de AimHarder desde una app de IA. Es un proyecto independiente: no es un producto de AimHarder.`,
    sections: {
      controller: {
        title: 'Quién es responsable de tus datos',
        text: `${controllerName} es responsable de los datos que trata ${brand.name}. Para cualquier cosa sobre ellos, escribe a ${brand.supportEmail}.`,
      },
      stored: {
        title: 'Qué guardamos',
        items: {
          access: { term: 'Tu acceso a AimHarder:', text: 'el correo y la contraseña de AimHarder, cifrados. El servicio puede descifrarlos, porque los necesita para entrar en AimHarder por ti. Quien administra el servicio controla las claves de ese cifrado.' },
          account: { term: 'Tu cuenta aquí:', text: 'el correo al que te invitaron, tu invitación, tu estado (activa o suspendida), tu rol, tu número de cuenta de AimHarder (cifrado) y unas huellas que permiten reconocer tu cuenta de AimHarder sin guardar esos datos en claro. Quien administra el servicio ve el correo de cada participante y puede suspender una cuenta. Si te invitaron y no llegaste a entrar, guardamos tu correo y la invitación; escríbenos para borrarlos.' },
          settings: { term: 'Tus ajustes:', text: 'el gimnasio predeterminado y si quieres confirmar las acciones.' },
          sessions: { term: 'Tus sesiones:', text: 'la clave que las mantiene abiertas, cuándo se abrieron y cuándo caducan, y la dirección IP y el navegador desde los que entraste.' },
          apps: { term: 'Tus apps de IA:', text: 'cuáles has autorizado, con su nombre y la dirección a la que vuelven, los permisos que les diste y las claves con las que acceden. Si revocas una, queda anotada como revocada. Al registrarse una app guardamos durante 1 hora una huella de su dirección IP, para frenar abusos.' },
          actions: { term: 'Lo necesario para no repetir una acción:', text: 'al publicar, reservar, cancelar o borrar, guardamos durante 10 minutos el tipo de acción y sus datos (cifrados), como la reserva o el resultado que publicas.' },
          attempts: { term: 'Intentos de acceso:', text: 'huellas del correo y de la dirección IP de los intentos fallidos, durante unos 20 minutos, para frenar los ataques. Si AimHarder rechaza tu contraseña guardada, lo anotamos hasta que vuelvas a entrar o borres la cuenta.' },
        },
        after: 'Fuera de ese margen de 10 minutos, no guardamos copia de tus clases, reservas, entrenamientos, actividad ni marcas: se piden a AimHarder cuando tu app de IA los pide. Tampoco recibimos tus conversaciones, solo las peticiones que tu app hace por ti.',
      },
      purposes: {
        title: 'Para qué y con qué base',
        text: 'Usamos estos datos para darte el servicio que pides (artículo 6.1.b del RGPD) y para protegerlo y arreglar fallos (interés legítimo, artículo 6.1.f). No los vendemos, no hay publicidad y no los usamos para entrenar modelos.',
      },
      recipients: {
        title: 'Quién más los recibe',
        items: {
          aimharder: { term: 'AimHarder:', text: 'recibe tu correo y tu contraseña cuando el servicio entra por ti, y las acciones que pides.' },
          app: { term: 'Tu app de IA', text: '(por ejemplo, ChatGPT o Hermes): recibe las respuestas a lo que preguntas. A partir de ahí se aplica su propia política de privacidad.' },
          cloudflare: { term: 'Cloudflare:', text: `aloja el servicio y su base de datos, y reenvía lo que escribes a ${brand.supportEmail}.` },
          resend: { term: 'Resend:', text: 'envía los correos de invitación y nuestras respuestas.' },
          google: { term: 'Google:', text: 'aloja el buzón donde leemos y contestamos esos correos.' },
        },
        after: 'Cloudflare, Resend y Google son empresas de Estados Unidos. Las transferencias se hacen con las garantías que prevé el RGPD (Marco de Privacidad de Datos UE-EE. UU. o cláusulas contractuales tipo).',
      },
      logs: {
        title: 'Registros técnicos',
        text: 'Para detectar fallos guardamos, en un servidor propio, qué operación se ejecutó, cuándo, cuánto tardó y cómo acabó, durante 90 días. También nos sirven para saber qué funciones se usan. No incluyen tu identidad, tus datos ni el contenido de tus peticiones.',
      },
      cookies: {
        title: 'Cookies',
        text: 'Solo usamos cookies propias: la de tu sesión (7 días, renovables mientras la uses), las de idioma y tema (1 año) y una de 30 minutos para celebrar la primera app que conectas, además de alguna técnica de muy corta duración al autorizar o desconectar apps. No hay cookies de analítica ni de terceros.',
      },
      retention: {
        title: 'Cuánto tiempo y cómo borrarlo',
        text: 'Guardamos tus datos mientras tengas la cuenta. Puedes borrarla en Ajustes › Cuenta › Eliminar cuenta: se eliminan al momento tus datos de acceso, tus sesiones, tus apps autorizadas y tu invitación. Si algo falla, tu acceso queda bloqueado y el borrado se completa después. Si tu cuenta está suspendida, pídenos el borrado por correo.\nLas copias de seguridad desaparecen normalmente a los 30 días y, si algo falla en la limpieza, como mucho a los 60. Conservamos identificadores internos aleatorios y la fecha del borrado, para que restaurar una copia no recupere tu cuenta. Resend guarda su propio registro de los correos que te enviamos.',
        after: 'Borrar la cuenta no cancela reservas ni borra actividad en AimHarder.',
      },
      rights: {
        title: 'Tus derechos',
        text: `Puedes pedir acceso a tus datos, corregirlos, borrarlos, limitar u oponerte a su uso y recibir una copia: escribe a ${brand.supportEmail}. Si crees que no los tratamos bien, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).`,
      },
      changes: {
        title: 'Cambios',
        text: 'Si cambia qué guardamos o quién lo recibe, actualizaremos esta página y su fecha.',
      },
    },
  },
});
