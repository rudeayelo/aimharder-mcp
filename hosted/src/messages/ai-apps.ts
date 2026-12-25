import { messages } from '../ui/i18n.js';

/**
 * AI apps: the list and its revoke confirmation (E13, F1), choosing an app
 * (D5), the ChatGPT and Hermes guides (D6), consent (D10) and the two ways an
 * authorization request ends without it (D11, D12). Functions that take
 * `strong` wrap the name of something the reader sees in the app.
 */
type Strong = (text: string) => string;

export const aiApps = messages({
  en: {
    authorized: 'Authorized',
    authorizedOn: (date: string) => `Authorized on ${date}`,
    noApps: 'No AI apps yet.',
    connectApp: 'Connect an app',
    connectAnotherApp: 'Connect another app',
    revoke: 'Revoke',
    revokeApp: (app: string) => `Revoke ${app}`,
    revokeQuestion: (app: string) => `Revoke ${app}?`,
    revokeBody: (app: string) => `${app} can no longer use your account. Your AimHarder connection and your other AI apps stay. You can connect it again at any time.`,
    cancel: 'Cancel',

    chooseApp: 'Choose your AI app',
    guideTitle: (app: string) => `Connect ${app}`,
    differentApp: 'Use a different app',

    chatgptWebOnly: 'Do this on a computer, in ChatGPT on the web. The ChatGPT phone app can’t add custom servers.',
    openPluginsTitle: 'Open Plugins in ChatGPT',
    openPluginsBody: (strong: Strong) => `Go to chatgpt.com/plugins, select the plus button, then ${strong('Add custom MCP server')}.`,
    nameTitle: 'Name it and add the server URL',
    nameBody: (strong: Strong, name: string) => `Enter ${name} as the name. Under ${strong('Connection')}, paste this URL.`,
    serverUrl: 'Server URL',
    oauthTitle: 'Choose OAuth and enter the client ID',
    oauthBody: (strong: Strong) => `Under authentication, choose ${strong('OAuth')}. Enter this client ID, with no client secret, and these scopes.`,
    clientId: 'Client ID',
    scopes: 'Scopes',
    createTitle: 'Create it, then sign in and allow',
    createBody: (strong: Strong) => `Tick ${strong('I understand and want to continue')} and select ${strong('Create as a plugin')}. ChatGPT opens this portal: sign in and allow it.`,
    openChatgpt: 'Open ChatGPT',

    configTitle: 'Add the server to your config',
    configBody: 'In your Hermes profile’s config.yaml.',
    loginTitle: 'Sign in from a new terminal',
    loginBody: 'Your browser opens this portal. Sign in and review what Hermes can do.',
    command: 'Command',
    reloadTitle: 'Reload Hermes',
    reloadBody: 'Restart or reload your Hermes session.',

    allowQuestion: (app: string) => `Allow ${app}?`,
    appCan: (app: string) => `${app} can`,
    seeData: 'See your classes, bookings, workouts, activity and RMs',
    actForYou: 'Book, cancel and post for you, following your confirmation settings',
    neverSeesPassword: 'It never sees your AimHarder password.',
    allow: 'Allow',
    deny: 'Deny',
    cantConnectTitle: 'This app can’t connect yet',
    cantConnectBody: 'It isn’t set up for this service. Ask support to set it up, then start again from your AI app.',
    writeTo: 'Write to',
    expiredTitle: 'This request has expired',
    expiredBody: 'Go back to your AI app and connect again.',
  },
  es: {
    authorized: 'Autorizadas',
    authorizedOn: (date: string) => `Autorizada el ${date}`,
    noApps: 'Todavía no hay apps de IA.',
    connectApp: 'Conectar una app',
    connectAnotherApp: 'Conectar otra app',
    revoke: 'Revocar',
    revokeApp: (app: string) => `Revocar ${app}`,
    revokeQuestion: (app: string) => `¿Revocar el acceso a ${app}?`,
    revokeBody: (app: string) => `${app} ya no podrá usar tu cuenta. Tu conexión con AimHarder y tus otras apps de IA se mantienen. Puedes volver a conectarlo cuando quieras.`,
    cancel: 'Cancelar',

    chooseApp: 'Elige tu app de IA',
    guideTitle: (app: string) => `Conectar ${app}`,
    differentApp: 'Usar otra app',

    chatgptWebOnly: 'Hazlo en un ordenador, en ChatGPT en la web. La app de ChatGPT para el móvil no puede añadir servidores personalizados.',
    openPluginsTitle: 'Abre Plugins en ChatGPT',
    openPluginsBody: (strong: Strong) => `Ve a chatgpt.com/plugins, pulsa el botón más y luego ${strong('Add custom MCP server')}.`,
    nameTitle: 'Ponle nombre y añade la URL del servidor',
    nameBody: (strong: Strong, name: string) => `Escribe ${name} como nombre. En ${strong('Connection')}, pega esta URL.`,
    serverUrl: 'URL del servidor',
    oauthTitle: 'Elige OAuth y escribe el ID de cliente',
    oauthBody: (strong: Strong) => `En la autenticación, elige ${strong('OAuth')}. Escribe este ID de cliente, sin secreto de cliente, y estos permisos.`,
    clientId: 'ID de cliente',
    scopes: 'Permisos',
    createTitle: 'Créalo, inicia sesión y permite el acceso',
    createBody: (strong: Strong) => `Marca ${strong('I understand and want to continue')} y pulsa ${strong('Create as a plugin')}. ChatGPT abre este portal: inicia sesión y permite el acceso.`,
    openChatgpt: 'Abrir ChatGPT',

    configTitle: 'Añade el servidor a tu configuración',
    configBody: 'En el config.yaml de tu perfil de Hermes.',
    loginTitle: 'Inicia sesión desde una terminal nueva',
    loginBody: 'Tu navegador abre este portal. Inicia sesión y revisa lo que podrá hacer Hermes.',
    command: 'Comando',
    reloadTitle: 'Recarga Hermes',
    reloadBody: 'Reinicia o recarga tu sesión de Hermes.',

    allowQuestion: (app: string) => `¿Permitir el acceso a ${app}?`,
    appCan: (app: string) => `${app} podrá`,
    seeData: 'Ver tus clases, reservas, entrenamientos, actividad y RM',
    actForYou: 'Reservar, cancelar y publicar por ti, según tus confirmaciones',
    neverSeesPassword: 'Nunca ve tu contraseña de AimHarder.',
    allow: 'Permitir',
    deny: 'Denegar',
    cantConnectTitle: 'Esta app aún no puede conectarse',
    cantConnectBody: 'No está configurada para este servicio. Pide a soporte que la configure y vuelve a empezar desde tu app de IA.',
    writeTo: 'Escribe a',
    expiredTitle: 'Esta solicitud ha caducado',
    expiredBody: 'Vuelve a tu app de IA y conéctala de nuevo.',
  },
});
