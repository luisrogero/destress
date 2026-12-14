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
    muted: 'Silenciar todo',
    volume: 'Volumen',
    music: 'Música ambiental',
    motion: 'Movimiento',
    reducedMotion: 'Movimiento reducido',
    reducedMotionOptions: { system: 'Según el sistema', on: 'Activado', off: 'Desactivado' },
    screenShake: 'Sacudida de pantalla',
    display: 'Pantalla',
    fullscreen: 'Pantalla completa',
    exitFullscreen: 'Salir de pantalla completa',
    progress: 'Progreso',
    reset: 'Reiniciar progreso',
    resetConfirmTitle: '¿Reiniciar todo el progreso?',
    resetConfirmText:
      'Se borran niveles, récords y estrellas. Tus ajustes de sonido y movimiento se mantienen. No se puede deshacer.',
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
    title: '¡Desafío completado!',
    text: 'Superaste los tres niveles. Tu nivel de estrés oficialmente bajó (según nuestros cálculos nada científicos).',
    home: 'Volver al inicio',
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
  },
  placeholder: {
    notice: 'Versión provisional del nivel. Tocá la escena para jugar con la física.',
    win: 'Ganar',
    lose: 'Perder',
    hint: 'Probá con otro ángulo: a veces el caos necesita puntería.',
  },
} as const;

export type InstructionIcon = (typeof t.games)[keyof typeof t.games]['instructions'][number]['icon'];
