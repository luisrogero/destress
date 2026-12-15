/**
 * Every visible text of the app, in Rioplatense Spanish. Keep strings here (not
 * in components) so a future translation only has to provide another catalog.
 */
export const t = {
  app: {
    name: 'DeStress',
    slogan: 'Menos estrés. Más diversión.',
    description:
      'Tres minijuegos cortos para soltar la tensión del trabajo o del estudio. Rompé, derribá y encadená: acá nada tiene consecuencias.',
    storageUnavailable:
      'No podemos guardar en este navegador: podés seguir jugando, pero tu progreso no se va a conservar.',
    lockedLevel: 'Ese nivel todavía está bloqueado. Superá el anterior para desbloquearlo.',
  },
  // The eight phrases from the brief, verbatim.
  phrases: [
    'Tu código puede esperar. Ese castillo no.',
    'Demasiadas reuniones. Pocos castillos destruidos.',
    'Convertí tu estrés en puntos.',
    'Una pequeña pausa. Tres grandes desafíos.',
    'Los bugs no se pueden golpear. Los barriles sí.',
    'No podés destruir tus problemas, pero sí un castillo.',
    'Desconectá un rato. Te lo ganaste.',
    'Menos reuniones, más catapultas.',
  ],
  home: {
    start: 'Comenzar desafío',
    continue: 'Continuar jugando',
    progress: (done: number, total: number) => `${done} de ${total} niveles completados`,
    more: 'Más para hacer',
    achievements: 'Ver logros',
    free: 'Modo libre',
    congrats: 'Ver felicitaciones',
    progressLabel: 'Progreso general',
    levels: 'Niveles',
    level: (n: number) => `Nivel ${n}`,
    play: 'Jugar',
    best: (score: number) => `Récord: ${score.toLocaleString('es-AR')}`,
    status: {
      locked: 'Bloqueado',
      available: 'Disponible',
      completed: 'Completado',
    },
    comingSoon: 'Próximamente',
  },
  nav: {
    help: 'Instrucciones',
    settings: 'Ajustes',
    soundOn: 'Silenciar sonido',
    soundOff: 'Activar sonido',
    close: 'Cerrar',
    menu: 'Menú',
  },
  help: {
    title: 'Cómo se juega',
    items: [
      'Son tres niveles cortos. Superá uno y se desbloquea el siguiente.',
      'Cada nivel te da de 1 a 3 estrellas según cómo lo resuelvas. Tu mejor puntaje queda guardado.',
      'Si perdés, reintentás al toque: no hay penalizaciones ni esperas.',
      'Pausá cuando quieras con el botón de pausa o la tecla Esc. Si cambiás de pestaña, el juego se pausa solo.',
      'En Ajustes podés bajar el volumen, activar música ambiental o reducir el movimiento.',
    ],
  },
  settings: {
    title: 'Ajustes',
    sound: 'Sonido',
    silent: 'Modo silencioso',
    volumes: { masterVolume: 'Volumen general', musicVolume: 'Música', effectsVolume: 'Efectos', ambienceVolume: 'Ambiente' },
    motion: 'Movimiento',
    reducedMotion: 'Movimiento reducido',
    reducedMotionOptions: { system: 'Según el sistema', on: 'Activado', off: 'Desactivado' },
    screenShake: 'Sacudida de pantalla',
    graphicsQuality: 'Calidad gráfica',
    graphicsQualityOptions: { low: 'Baja', medium: 'Media', high: 'Alta' },
    graphicsQualityHints: {
      low: 'Menos partículas y efectos, para equipos lentos.',
      medium: 'Equilibrio entre detalle y fluidez.',
      high: 'Más partículas y detalle; pide más al equipo.',
    },
    display: 'Pantalla',
    fullscreen: 'Pantalla completa',
    exitFullscreen: 'Salir de pantalla completa',
    progress: 'Progreso',
    reset: 'Reiniciar progreso',
    resetConfirmTitle: '¿Reiniciar todo el progreso?',
    resetConfirmText:
      'Se borran niveles, récords, estrellas, logros y las estadísticas del modo libre. Tus ajustes de sonido y movimiento se mantienen. No se puede deshacer.',
    resetConfirm: 'Sí, reiniciar',
    cancel: 'Cancelar',
  },
  play: {
    instructionsTitle: 'Antes de arrancar',
    go: '¡A jugar!',
    loading: 'Cargando…',
    pause: 'Pausar',
    resume: 'Reanudar',
    restart: 'Reiniciar',
    menu: 'Volver al menú',
    paused: 'En pausa',
    pausedText: 'Tomate tu tiempo. El reloj está detenido.',
    win: '¡Nivel superado!',
    score: 'Puntuación',
    newRecord: '¡Nuevo récord!',
    stars: (n: number) => `${n} de 3 estrellas`,
    next: 'Continuar',
    replay: 'Repetir',
    retry: 'Reintentar',
    hint: 'Pista',
    assistOffer: '¿Querés una mano? La ayuda hace el nivel un poco más fácil.',
    assistEnable: 'Activar ayuda',
    assistOn: 'Ayuda activada',
    loseMessages: [
      'Casi. El estrés ganó esta ronda, pero no la guerra.',
      'Nada que un segundo intento no arregle.',
      'Eso fue un calentamiento. Ahora va en serio.',
      'Hasta los mejores demoledores fallan alguna vez.',
    ],
  },
  congrats: {
    // Title, paragraphs and email from the brief (section 12).
    title: '¡Felicitaciones! ¡Sos un campeón de DeStress!',
    // Shown before the email address.
    paragraphs: [
      'Superaste los tres desafíos de nuestra primera versión.',
      'Destruiste castillos, sobreviviste al caos de la oficina y dominaste las reacciones en cadena.',
      '¿Te quedaste con ganas de más?',
      '¡Ayudanos a hacer realidad DeStress 2.0!',
      'Si querés nuevos desafíos, más minijuegos y nuevas formas de liberar estrés, escribinos a:',
    ],
    // Shown after the email address.
    closing: 'Contanos qué nuevos juegos te gustaría encontrar en la próxima versión.',
    stats: 'Tu resumen',
    totalScore: 'Puntuación total',
    totalTime: 'Tiempo de juego',
    attempts: 'Intentos',
    stars: 'Estrellas',
    starsValue: (n: number, max: number) => `${n} de ${max}`,
    challenges: 'Los tres desafíos',
    challengeLine: (score: number, attempts: number) =>
      `Récord: ${score.toLocaleString('es-AR')} · ${attempts} ${attempts === 1 ? 'intento' : 'intentos'}`,
    achievements: 'Logros desbloqueados',
    noAchievements: 'Todavía no desbloqueaste logros. ¡Hay revancha!',
    want: '¡Quiero DeStress 2.0!',
    mailSubject: '¡Quiero DeStress 2.0!',
    mailBody:
      '¡Hola!\n\nHe completado los tres desafíos de DeStress y me gustaría que desarrollen una segunda versión con nuevos minijuegos.\n\nMis sugerencias para la próxima versión son:\n',
    share: 'Compartir DeStress',
    shareCopied: '¡Enlace copiado! Pasáselo a quien necesite una pausa.',
    shareManual: 'No pudimos copiar el enlace. Copialo desde acá:',
    shareLinkLabel: 'Enlace de DeStress',
    replay: 'Volver a jugar',
    free: 'Modo libre',
    home: 'Volver al inicio',
  },
  achievements: {
    title: 'Logros',
    intro: 'Se consiguen jugando el desafío. El modo libre es para relajarse: ahí no se cuentan.',
    count: (n: number, total: number) => `${n} de ${total} logros`,
    unlocked: 'Obtenido',
    locked: 'Pendiente',
    toast: (name: string) => `¡Logro desbloqueado! ${name}`,
    items: {
      catapultMaster: { name: 'Maestro de la catapulta', condition: 'Ganá Asedio medieval con tres estrellas.' },
      castleDestroyer: { name: 'Destructor de castillos', condition: 'Destruí el 95 % o más del castillo en una partida.' },
      chaosArchitect: { name: 'Arquitecto del caos', condition: 'Destruí el 40 % o más del castillo con un solo disparo.' },
      bugSpecialist: { name: 'Especialista en bugs', condition: 'Aplastá 20 bugs en total.' },
      printerDestroyer: { name: 'Destructor de impresoras', condition: 'Destruí 5 impresoras en total.' },
      comboMaster: { name: 'Maestro de los combos', condition: 'Hacé un combo de 15 o más.' },
      chainGenius: { name: 'Genio de las reacciones en cadena', condition: 'Lográ una cadena de 8 o más activaciones.' },
      stressEliminated: { name: 'Estrés eliminado', condition: 'Completá los tres niveles.' },
      champion: { name: 'Campeón de DeStress', condition: 'Conseguí tres estrellas en los tres niveles.' },
    },
  },
  free: {
    title: 'Modo libre',
    intro: 'Sin objetivos ni presión: elegí un juego y jugá lo que quieras. Nada de acá cuenta para el desafío.',
    locked: 'Completá los tres niveles para desbloquearlo.',
    lockedNotice: 'El modo libre se desbloquea al completar los tres niveles.',
    options: 'Antes de empezar',
    noTimeLimit: 'Sin límite de tiempo',
    noAttemptLimit: 'Sin límite de lanzamientos o acciones',
    stats: 'Tus estadísticas del modo libre',
    plays: (n: number) => `${n} ${n === 1 ? 'partida' : 'partidas'}`,
    time: (d: string) => `Tiempo: ${d}`,
    best: (score: number) => `Mejor puntuación: ${score.toLocaleString('es-AR')}`,
    badge: 'Modo libre',
  },
  format: {
    duration: (ms: number) => {
      const s = Math.round(ms / 1000);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      if (h > 0) return `${h} h ${m} min`;
      return m > 0 ? `${m} min ${s % 60} s` : `${s} s`;
    },
  },
  categories: {
    destruction: 'Destrucción',
    relaxation: 'Relajación',
    precision: 'Precisión',
    logic: 'Lógica',
    physics: 'Físicas',
    skill: 'Habilidad',
  },
  games: {
    siege: {
      title: 'Asedio medieval',
      tagline: 'Catapulta, piedras y un castillo que pide a gritos caerse.',
      instructions: [
        { icon: 'target', text: 'Apuntá la catapulta arrastrando hacia atrás.' },
        { icon: 'burst', text: 'Soltá para disparar y derribá el castillo.' },
        { icon: 'star', text: 'Menos disparos, más estrellas.' },
      ],
    },
    office: {
      title: 'Oficina en crisis',
      tagline: 'Impresoras rebeldes, bugs sueltos y cero reuniones.',
      instructions: [
        { icon: 'target', text: 'Tocá o hacé clic sobre los objetos para romperlos.' },
        { icon: 'burst', text: 'Encadená golpes rápidos para sumar combos.' },
        { icon: 'star', text: 'Más precisión, más estrellas.' },
      ],
    },
    chain: {
      title: 'Reacción en cadena',
      tagline: 'Un empujoncito y que la física haga el resto.',
      instructions: [
        { icon: 'target', text: 'Elegí dónde dar el primer empujón.' },
        { icon: 'burst', text: 'Mirá cómo se activa todo en cadena.' },
        { icon: 'star', text: 'Menos acciones, más estrellas.' },
      ],
    },
    // Not built yet: only their names, shown as «Próximamente».
    pressure: { title: 'Presión extrema' },
    cleaning: { title: 'Limpieza extrema' },
    demolition: { title: 'Demolición extrema' },
    zen: { title: 'Tiro zen' },
    blackhole: { title: 'Agujero negro' },
  },
} as const;

type GameTexts = (typeof t.games)[keyof typeof t.games];
export type InstructionIcon = Extract<GameTexts, { instructions: unknown }>['instructions'][number]['icon'];
