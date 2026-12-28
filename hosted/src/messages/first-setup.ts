import { messages } from '../ui/i18n.js';

/**
 * First setup and the Settings index: the default gym step, the index entries
 * and the celebration (D15).
 */
export const firstSetup = messages({
  en: {
    // Settings index
    aiAppsEntry: 'Add or revoke access to AI apps',
    accountEntry: 'AimHarder, confirmations and account deletion',
    continue: 'Continue',
    // D3
    gymTitle: 'Choose your default gym',
    gymLater: 'You can change it later in Settings.',
    // D15
    appConnected: (app: string) => `${app} is connected`,
    askAnything: 'Ask it anything about your gym, your bookings and your workouts.',
    done: 'Done',
  },
  es: {
    aiAppsEntry: 'Añade o revoca el acceso de apps de IA',
    accountEntry: 'AimHarder, confirmaciones y eliminación de la cuenta',
    continue: 'Continuar',
    gymTitle: 'Elige tu gimnasio predeterminado',
    gymLater: 'Puedes cambiarlo más tarde en Ajustes.',
    appConnected: (app: string) => `${app} está conectado`,
    askAnything: 'Pregúntale lo que quieras sobre tu gimnasio, tus reservas y tus entrenamientos.',
    done: 'Listo',
  },
});
