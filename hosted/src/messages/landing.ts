import { messages } from '../ui/i18n.js';

/**
 * Texts of the public landing (`/` without a session). None of its questions
 * is also on `/faq` (messages/access.ts); one that is asked in both places
 * must read the same message.
 */
export const landing = messages({
  en: {
    /** The headline's lines: `first` in the text color, `then` in the brand's. */
    headline: { first: ['Focus more', 'on training,'], then: ['less on tapping.'] },
    lead: 'Book classes, check your workouts and review your activity from the AI chat you already use, with your AimHarder account.',
    pageNavigation: 'Page',
    howItWorks: 'How it works',
    worksWith: 'Works with',
    andMore: 'and more',
    /** The hero's conversation: question, answer, question, answer. */
    conversation: { ask: 'Book me into tomorrow’s 19:00 class.', offer: 'WOD, tomorrow at 19:00. Shall I book it?', confirm: 'Yes.', done: 'Booked. See you there.' },
    questionsTitle: 'Your classes, workouts and records, one question away',
    /** Question, the answer in short, and its detail. The first two show without movement. */
    exchanges: [
      { question: 'What weight do I use tomorrow?', answer: '92 kg for back squat, 5 × 5.', detail: 'That’s 80% of your 115 kg 1RM.' },
      { question: 'Is my deadlift going up?', answer: 'Yes, it’s up 5 kg.', detail: 'Your 1RM was 135 kg in August and 140 kg in November.' },
      { question: 'What classes are on tonight?', answer: 'WOD at 18:00 and 19:00.', detail: 'The 18:00 class has 9 of 14 places taken.' },
      { question: 'What’s today’s workout?', answer: 'Front squat, 5 sets of 3.', detail: 'Then a 12-minute AMRAP: 8 burpees and 12 swings.' },
      { question: 'What did I log last week?', answer: 'Fran on Monday, in 5:42.', detail: 'And back squat on Thursday, 5 × 5 at 90 kg.' },
      { question: 'What have I got booked?', answer: 'Tuesday at 19:00.', detail: 'You’re also on the waitlist for Saturday at 10:00.' },
    ],
    /** The surface of questions behind the conversation: eleven lines of eight. */
    questionLines: [
      ['What classes are on tomorrow evening?', 'What’s my snatch 1RM?', 'Show today’s strength block.', 'Book me into Friday at 7:30.', 'What did I log on Tuesday?', 'Are there pull-ups today?', 'When is my next class?', 'How many places are taken at 19:00?'],
      ['What’s tomorrow’s workout?', 'How full is the 18:00 class?', 'What’s my 5RM for front squat?', 'Which waitlists am I on?', 'What are the RX weights today?', 'Show my activity this week.', 'What’s the last class tonight?', 'What’s my thruster 1RM?'],
      ['What did I log on Monday?', 'Which levels are there tomorrow?', 'Cancel my Thursday class.', 'When did I set my clean 1RM?', 'What time is the first class on Friday?', 'How heavy are the thrusters today?', 'Show my past bookings.', 'Are there double-unders tomorrow?'],
      ['What’s my power clean 1RM?', 'What’s the conditioning block today?', 'What’s my bench press 1RM?', 'Which classes are on this Saturday?', 'What did I log in October?', 'Is Saturday’s workout published?', 'Show my deadlift records.', 'What time is my class on Friday?'],
      ['What’s Tuesday’s workout?', 'What’s my 3RM for back squat?', 'Which classes are on this Wednesday?', 'Is my snatch going up?', 'What did I book last week?', 'What are today’s scaled weights?', 'Show my front squat records.', 'Cancel my class on Monday.'],
      ['What’s my back squat 1RM?', 'Book the 18:00 class on Monday.', 'What’s Thursday’s workout?', 'What did I log yesterday?', 'Which classes start after 19:00?', 'How long is tomorrow’s AMRAP?', 'What’s my 3RM for deadlift?', 'Show tomorrow morning’s classes.'],
      ['Are there squats tomorrow?', 'Which bookings did I cancel late?', 'How has my front squat changed?', 'Is there Open Box on Sunday?', 'Which movements are in today’s workout?', 'What score did I log on Wednesday?', 'Cancel tomorrow’s 7:30 class.', 'What did I log on Friday?'],
      ['Which class has the fewest bookings tomorrow?', 'What’s my push press 1RM?', 'What’s the scaled version today?', 'Which days did I log this month?', 'Book Open Box on Saturday at 10:00.', 'What was Monday’s workout?', 'What’s my clean 1RM?', 'How many wall balls are there today?'],
      ['What did I log this morning?', 'What time is the last class on Thursday?', 'What’s my 5RM for bench press?', 'Is there running tomorrow?', 'Book tomorrow’s 12:00 class.', 'How has my strict press changed?', 'Show this week’s workouts.', 'What’s my front squat 1RM?'],
      ['What load do I use for today’s deadlift?', 'What classes are on next Monday?', 'Is my back squat going up?', 'How many burpees are there today?', 'What did I log last weekend?', 'How many places does the 7:30 class have?', 'What’s my 10RM for strict press?', 'Book me into Tuesday at 18:00.'],
      ['Is there a 12:00 class tomorrow?', 'When was my last snatch record?', 'What’s Friday’s strength block?', 'Compare my 1RM and 5RM back squat.', 'Book me into tomorrow’s first class.', 'Show my entries from 1 to 15 November.', 'Which kettlebell weights are there today?', 'When did I set my deadlift 1RM?'],
    ],
    /** The hero's button: while the conversation plays, and afterwards. The closing has the last two. */
    stopConversation: 'Stop the conversation and the background',
    backgroundMovement: { pause: 'Pause the background', resume: 'Resume the background' },
    questionsMovement: { pause: 'Pause the questions', resume: 'Resume the questions' },
    diagramMovement: { pause: 'Pause the diagram', resume: 'Resume the diagram' },
    diagramApps: (apps: string) => `AI apps in the diagram: ${apps}.`,
    startTitle: 'Two steps to get started',
    startText: (name: string) => `Connect with your AimHarder account and add ${name} to your AI apps. Ready in 2 minutes.`,
    faqTitle: 'Frequently asked questions',
    noAnswer: 'Can’t find the answer you need?',
    writeToUs: 'Drop us a line.',
    questions: {
      access: { question: 'How do I get access?', answer: () => 'For now it is a pilot, by invitation only. If you have an invitation, open its link and sign in with the AimHarder account you already have. If you would like to join, email support and we will reply.' },
      chats: { question: 'Which AI chats can I use?', answer: (tested: string, untested: string) => `${tested}. ${untested} should work too, but we have not tested them with our service yet. Connect ChatGPT on a computer, in ChatGPT on the web: its phone app can’t add custom servers.` },
      password: { question: 'What happens to my AimHarder password?', answer: () => 'You type it on our site and we store it encrypted. Our service can decrypt it to sign in to AimHarder for you. It never enters the chat, and your AI app never sees it.' },
      disconnect: { question: 'How do I disconnect it?', answer: () => 'In Settings, open AI apps and revoke the app: it can no longer use your account. To leave completely, delete your account there. That removes your saved password and every authorization. Your bookings and activity stay in AimHarder. Encrypted backups normally expire after 30 days, and after 60 days at most.' },
      official: { question: 'Is this an official AimHarder product?', answer: () => 'No. It is an independent project, not affiliated with or endorsed by AimHarder.' },
    },
    closing: { first: 'Your next class is on the timetable.', then: 'Just ask for it.' },
    footer: 'Footer',
  },
  es: {
    headline: { first: ['Más entrenar,'], then: ['menos tocar', 'la pantalla.'] },
    lead: 'Reserva clases, consulta tus entrenamientos y revisa tu actividad desde el chat de IA que ya usas, con tu cuenta de AimHarder.',
    pageNavigation: 'Página',
    howItWorks: 'Cómo funciona',
    worksWith: 'Funciona con',
    andMore: 'y más',
    conversation: { ask: 'Apúntame a la clase de mañana a las 19:00.', offer: 'WOD, mañana a las 19:00. ¿Te la reservo?', confirm: 'Sí.', done: 'Reservada. ¡A por ella!' },
    questionsTitle: 'Tus clases, entrenos y marcas, a solo una pregunta',
    exchanges: [
      { question: '¿Qué peso uso mañana?', answer: '92 kg en back squat, 5 × 5.', detail: 'Es el 80 % de tu 1RM, que es de 115 kg.' },
      { question: '¿Estoy mejorando en peso muerto?', answer: 'Sí, has subido 5 kg.', detail: 'Tu 1RM era de 135 kg en agosto y de 140 kg en noviembre.' },
      { question: '¿Qué clases hay esta tarde?', answer: 'WOD a las 18:00 y 19:00.', detail: 'La de las 18:00 tiene 9 de 14 plazas ocupadas.' },
      { question: '¿Qué entreno toca hoy?', answer: 'Front squat, 5 series de 3.', detail: 'Luego, AMRAP de 12 minutos: 8 burpees y 12 swings.' },
      { question: '¿Qué registré la semana pasada?', answer: 'Fran el lunes, en 5:42.', detail: 'Y back squat el jueves, 5 × 5 a 90 kg.' },
      { question: '¿Qué tengo reservado?', answer: 'Martes a las 19:00.', detail: 'También estás en lista de espera el sábado a las 10:00.' },
    ],
    questionLines: [
      ['¿Qué clases hay mañana por la tarde?', '¿Cuál es mi 1RM de snatch?', 'Enséñame la fuerza de hoy.', 'Resérvame el viernes a las 7:30.', '¿Qué registré el martes?', '¿Hay dominadas hoy?', '¿Cuándo es mi próxima clase?', '¿Cuántas plazas hay ocupadas a las 19:00?'],
      ['¿Qué entreno hay mañana?', '¿Cómo de llena está la clase de las 18:00?', '¿Cuál es mi 5RM de front squat?', '¿En qué listas de espera estoy?', '¿Qué pesos hay hoy en RX?', 'Enséñame mi actividad de esta semana.', '¿Cuál es la última clase de hoy?', '¿Cuál es mi 1RM de thruster?'],
      ['¿Qué registré el lunes?', '¿Qué niveles hay mañana?', 'Cancela mi clase del jueves.', '¿Cuándo hice mi 1RM de clean?', '¿A qué hora es la primera clase del viernes?', '¿Cuánto pesan hoy los thrusters?', 'Enséñame mis reservas pasadas.', '¿Hay dobles de comba mañana?'],
      ['¿Cuál es mi 1RM de power clean?', '¿Qué acondicionamiento toca hoy?', '¿Cuál es mi 1RM de press de banca?', '¿Qué clases hay este sábado?', '¿Qué registré en octubre?', '¿Está publicado el entreno del sábado?', 'Enséñame mis marcas de peso muerto.', '¿A qué hora es mi clase del viernes?'],
      ['¿Qué entreno hay el martes?', '¿Cuál es mi 3RM de back squat?', '¿Qué clases hay este miércoles?', '¿Estoy mejorando en snatch?', '¿Qué reservé la semana pasada?', '¿Qué pesos hay hoy en escalado?', 'Enséñame mis marcas de front squat.', 'Cancela mi clase del lunes.'],
      ['¿Cuál es mi 1RM de back squat?', 'Reserva la clase de las 18:00 del lunes.', '¿Qué entreno hay el jueves?', '¿Qué registré ayer?', '¿Qué clases empiezan después de las 19:00?', '¿Cuánto dura el AMRAP de mañana?', '¿Cuál es mi 3RM de peso muerto?', 'Enséñame las clases de mañana por la mañana.'],
      ['¿Hay sentadillas mañana?', '¿Qué reservas cancelé tarde?', '¿Cómo ha cambiado mi front squat?', '¿Hay Open Box el domingo?', '¿Qué ejercicios tiene el entreno de hoy?', '¿Qué resultado registré el miércoles?', 'Cancela la clase de mañana a las 7:30.', '¿Qué registré el viernes?'],
      ['¿Qué clase tiene menos reservas mañana?', '¿Cuál es mi 1RM de push press?', '¿Cuál es hoy la versión escalada?', '¿Qué días he registrado este mes?', 'Reserva Open Box el sábado a las 10:00.', '¿Qué entreno hubo el lunes?', '¿Cuál es mi 1RM de clean?', '¿Cuántos wall balls hay hoy?'],
      ['¿Qué he registrado esta mañana?', '¿A qué hora es la última clase del jueves?', '¿Cuál es mi 5RM de press de banca?', '¿Hay carrera mañana?', 'Reserva la clase de mañana a las 12:00.', '¿Cómo ha cambiado mi press estricto?', 'Enséñame los entrenos de esta semana.', '¿Cuál es mi 1RM de front squat?'],
      ['¿Qué carga uso hoy en peso muerto?', '¿Qué clases hay el lunes que viene?', '¿Estoy mejorando en back squat?', '¿Cuántos burpees hay hoy?', '¿Qué registré el fin de semana pasado?', '¿Cuántas plazas tiene la clase de las 7:30?', '¿Cuál es mi 10RM de press estricto?', 'Resérvame el martes a las 18:00.'],
      ['¿Hay clase mañana a las 12:00?', '¿Cuándo fue mi última marca de snatch?', '¿Qué fuerza toca el viernes?', 'Compara mi 1RM y mi 5RM de back squat.', 'Resérvame la primera clase de mañana.', 'Enséñame lo que registré del 1 al 15 de noviembre.', '¿Qué pesos de kettlebell hay hoy?', '¿Cuándo hice mi 1RM de peso muerto?'],
    ],
    stopConversation: 'Parar la conversación y el fondo',
    backgroundMovement: { pause: 'Pausar el fondo', resume: 'Reanudar el fondo' },
    questionsMovement: { pause: 'Pausar las preguntas', resume: 'Reanudar las preguntas' },
    diagramMovement: { pause: 'Pausar el diagrama', resume: 'Reanudar el diagrama' },
    diagramApps: (apps: string) => `Apps de IA del diagrama: ${apps}.`,
    startTitle: 'Empieza en dos pasos',
    startText: (name: string) => `Conecta con tu cuenta de AimHarder y añade ${name} a tus apps de IA. Listo en 2 minutos.`,
    faqTitle: 'Preguntas frecuentes',
    noAnswer: '¿No encuentras la respuesta?',
    writeToUs: 'Escríbenos.',
    questions: {
      access: { question: '¿Cómo consigo acceso?', answer: () => 'De momento es un piloto, solo con invitación. Si tienes una, abre su enlace e inicia sesión con la cuenta de AimHarder que ya tienes. Si quieres unirte, escribe a soporte y te responderemos.' },
      chats: { question: '¿Qué chats de IA puedo usar?', answer: (tested: string, untested: string) => `${tested}. ${untested} también deberían funcionar, pero todavía no los hemos probado con nuestro servicio. Conecta ChatGPT en un ordenador, en ChatGPT en la web: su app para el móvil no puede añadir servidores personalizados.` },
      password: { question: '¿Qué pasa con mi contraseña de AimHarder?', answer: () => 'La escribes en nuestra web y la guardamos cifrada. Nuestro servicio puede descifrarla para iniciar sesión en AimHarder por ti. Nunca entra en el chat, y tu app de IA nunca la ve.' },
      disconnect: { question: '¿Cómo lo desconecto?', answer: () => 'En Ajustes, abre Apps de IA y revoca la app: ya no podrá usar tu cuenta. Para dejarlo del todo, elimina allí tu cuenta. Eso borra tu contraseña guardada y todas las autorizaciones. Tus reservas y tu actividad se quedan en AimHarder. Las copias de seguridad cifradas caducan normalmente a los 30 días y, como máximo, a los 60.' },
      official: { question: '¿Es un producto oficial de AimHarder?', answer: () => 'No. Es un proyecto independiente. No está afiliado a AimHarder ni cuenta con su respaldo.' },
    },
    closing: { first: 'Tu próxima clase está en el horario.', then: 'Solo tienes que pedirla.' },
    footer: 'Pie de página',
  },
});
