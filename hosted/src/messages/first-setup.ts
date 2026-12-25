import { messages } from '../ui/i18n.js';

/**
 * First setup and the Settings index: the onboarding steps that are not the
 * connect form or the AI app guides (D1 success, D3), the index entries and
 * its notice, and the celebration (D15).
 */
export const firstSetup = messages({
  en: {
    // Settings index
    aimharderEntry: 'Credentials, gym and confirmations',
    aiAppsEntry: 'Add or revoke access to AI apps',
    accountEntry: 'Name, sign-in methods and account deletion',
    attentionTitle: 'AimHarder needs attention',
    notConnectedBody: 'Your AI apps can’t reach your gym until you connect your AimHarder account.',
    // D1 success: the next step repeats it for screen readers.
    aimharderConnected: 'AimHarder connected.',
    continue: 'Continue',
    // D3
    gymTitle: 'Choose your default gym',
    gymLater: 'You can change it later in Settings.',
    chooseGym: 'Choose a gym',
    // D15
    appConnected: (app: string) => `${app} is connected`,
    askAnything: 'Ask it anything about your gym, your bookings and your workouts.',
    done: 'Done',
  },
  es: {
    aimharderEntry: 'Credenciales, gimnasio y confirmaciones',
    aiAppsEntry: 'Añade o revoca el acceso de apps de IA',
    accountEntry: 'Nombre, métodos de acceso y eliminación de la cuenta',
    attentionTitle: 'AimHarder necesita tu atención',
    notConnectedBody: 'Tus apps de IA no pueden llegar a tu gimnasio hasta que conectes tu cuenta de AimHarder.',
    aimharderConnected: 'AimHarder conectado.',
    continue: 'Continuar',
    gymTitle: 'Elige tu gimnasio predeterminado',
    gymLater: 'Puedes cambiarlo más tarde en Ajustes.',
    chooseGym: 'Elige un gimnasio',
    appConnected: (app: string) => `${app} está conectado`,
    askAnything: 'Pregúntale lo que quieras sobre tu gimnasio, tus reservas y tus entrenamientos.',
    done: 'Listo',
  },
});
