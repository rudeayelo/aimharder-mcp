import { messages } from '../ui/i18n.js';

/**
 * AI apps: connecting ChatGPT or Hermes, consent and connected clients.
 * Functions that take `…Html` receive markup the page built (code, links).
 */
export const aiApps = messages({
  en: {
    connectClients: 'Connect ChatGPT or Hermes',
    serverUrl: 'MCP server URL',
    operatorClient: (scopesHtml: string) => `Ask the service operator for your approved client ID and exact callback configuration. Select OAuth with a provided public client, no client secret, and scopes ${scopesHtml}.`,
    chatgpt: 'In ChatGPT, add a custom MCP server from Plugins and select the provided OAuth client. Use the callback shown by the connection management page. If the UI does not offer provided clients, stop and contact the operator.',
    hermes: (codeHtml: (text: string) => string, slug: string) => `In Hermes, set the remote server URL, ${codeHtml('auth: oauth')}, ${codeHtml('oauth.client_id')}, ${codeHtml('oauth.redirect_host')} and the approved ${codeHtml('oauth.redirect_port')}, then run ${codeHtml('hermes mcp login')} with the server key from your own config in a fresh terminal, for example ${codeHtml(`hermes mcp login ${slug}`)}. An existing entry under another key keeps working with that key.`,
    consentReview: 'Sign in to this portal and review the client consent screen. Before your AimHarder account is connected, account queries return a not-connected result.',
    refresh: (linkHtml: string) => `Refresh is automatic in compatible clients. To disconnect one client, open ${linkHtml}. Your other clients and portal account remain available.`,
    connectedClients: 'Connected MCP clients',
    clientUnavailable: 'Client unavailable',
    startAgain: 'Start again from your MCP client.',
    authorizeClient: 'Authorize MCP client',
    requestsAccess: (client: string, product: string) => `${client} requests access to your ${product} portal account. Your AimHarder password will not be shared with the client.`,
    authorizesAccess: 'This authorizes service access. Booking and activity actions, when available, require their exact preview and separate confirmation.',
    scopes: 'Scopes',
    authorize: 'Authorize',
    deny: 'Deny',
    authorizationUnavailable: 'Authorization unavailable',
    revokeIntro: 'Revoking a client stops its access and refresh. Your portal account and other clients stay connected.',
    revoke: 'Revoke',
    noClients: 'No clients are connected.',
  },
  es: {
    connectClients: 'Conectar ChatGPT o Hermes',
    serverUrl: 'URL del servidor MCP',
    operatorClient: (scopesHtml: string) => `Pide al operador del servicio tu ID de cliente aprobado y la configuración exacta de la URL de retorno. Elige OAuth con un cliente público proporcionado, sin secreto de cliente, y los permisos ${scopesHtml}.`,
    chatgpt: 'En ChatGPT, añade un servidor MCP personalizado desde Plugins y elige el cliente OAuth proporcionado. Usa la URL de retorno que muestra la página de gestión de conexiones. Si la interfaz no ofrece clientes proporcionados, detente y contacta con el operador.',
    hermes: (codeHtml: (text: string) => string, slug: string) => `En Hermes, configura la URL del servidor remoto, ${codeHtml('auth: oauth')}, ${codeHtml('oauth.client_id')}, ${codeHtml('oauth.redirect_host')} y el ${codeHtml('oauth.redirect_port')} aprobado; después ejecuta ${codeHtml('hermes mcp login')} con la clave del servidor de tu propia configuración en una terminal nueva, por ejemplo ${codeHtml(`hermes mcp login ${slug}`)}. Una entrada que ya exista con otra clave sigue funcionando con esa clave.`,
    consentReview: 'Inicia sesión en este portal y revisa la pantalla de consentimiento del cliente. Hasta que conectes tu cuenta de AimHarder, las consultas de la cuenta devuelven un resultado de no conectada.',
    refresh: (linkHtml: string) => `La renovación es automática en los clientes compatibles. Para desconectar un cliente, abre ${linkHtml}. Tus demás clientes y tu cuenta del portal siguen disponibles.`,
    connectedClients: 'Clientes MCP conectados',
    clientUnavailable: 'Cliente no disponible',
    startAgain: 'Vuelve a empezar desde tu cliente MCP.',
    authorizeClient: 'Autorizar el cliente MCP',
    requestsAccess: (client: string, product: string) => `${client} solicita acceso a tu cuenta del portal de ${product}. Tu contraseña de AimHarder no se compartirá con el cliente.`,
    authorizesAccess: 'Esto autoriza el acceso al servicio. Las acciones de reserva y de actividad, cuando estén disponibles, necesitan su vista previa exacta y una confirmación aparte.',
    scopes: 'Permisos',
    authorize: 'Autorizar',
    deny: 'Denegar',
    authorizationUnavailable: 'Autorización no disponible',
    revokeIntro: 'Revocar un cliente detiene su acceso y su renovación. Tu cuenta del portal y los demás clientes siguen conectados.',
    revoke: 'Revocar',
    noClients: 'No hay clientes conectados.',
  },
});
