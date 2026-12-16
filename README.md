# DeStress — Menos estrés. Más diversión.

DeStress es una aplicación web con tres minijuegos cortos para soltar tensión
rompiendo cosas sin culpa:

1. **Asedio medieval** — una catapulta contra un castillo (física real).
2. **Oficina en crisis** — 75 segundos para destrozar la oficina a golpes y combos.
3. **Reacción en cadena** — un empujoncito y la física hace el resto.
4. **Presión extrema** — una prensa hidráulica sobre una cinta: aplastá todo lo que pase.

Los niveles se desbloquean en orden. Al completar los tres se abre la pantalla de
felicitaciones y el **modo libre**, donde se puede jugar cualquier juego sin límite
de tiempo ni de intentos. También hay 9 logros, ajustes de sonido y movimiento, y
el progreso se guarda en el navegador.

## Requisitos

- Node.js 22 o superior y npm 10.
- Para las pruebas de navegación: el navegador Chromium de Playwright
  (`npx playwright install chromium`).

## Instalación

```bash
npm ci
```

## Ejecución en desarrollo

```bash
npm run dev
```

Abre `http://localhost:5173/`. La navegación usa el *hash* de la URL
(`#/play/siege`, `#/free`, `#/congrats`…), así que no hace falta configurar el servidor.

## Compilación

```bash
npm run build      # genera dist/
npm run preview    # sirve dist/ en local para revisarlo
```

El build usa rutas relativas (`base: './'`): el mismo `dist/` funciona en la raíz
de un dominio y en la subruta de GitHub Pages (`/destress/`).

## Pruebas

```bash
npm run typecheck  # comprobación de tipos (TypeScript)
npm test           # pruebas unitarias (Vitest + jsdom)
npm run test:e2e   # pruebas de navegación (Playwright, Chromium)
```

Las pruebas de navegación compilan un build especial (`npm run build:e2e`, con
`VITE_TEST_MODE=true`) y lo sirven a la vez en la raíz y en `/destress/`, como
GitHub Pages; cada prueba se ejecuta en las dos rutas. Ese build incluye un
*modo de prueba* (`window.__destressTest`) que permite terminar una partida con
un resultado dado, para probar menús y progreso sin depender de la física. El
build de producción no lo incluye.

Qué cubren:

| Archivo | Qué comprueba |
| --- | --- |
| `e2e/journey.spec.ts` | **Recorrido completo con los juegos reales y sin el modo de prueba**, en escritorio (1280×800, ratón) y en móvil (Pixel 7, 412×839, toques reales): gana los cuatro niveles en orden (la prensa, con pulsaciones reales durante toda la cinta), comprueba que «Continuar» abre el nivel 5, Limpieza extrema, y vuelve al inicio, recarga y comprueba niveles, puntuaciones, estrellas, logros y ajustes; juega los tres juegos en modo libre sin límites; reinicia el progreso y vuelve al estado inicial. Falla si hay errores en la consola. |
| `e2e/siege.spec.ts`, `office.spec.ts`, `chain.spec.ts` | Cada juego real: ganar con entrada real, perder (pantalla de derrota con pista) y reintentar de inmediato. |
| `e2e/pressure.spec.ts` | Presión extrema: el puntero real y la barra espaciadora aplastan objetos; entrar y salir cinco veces no deja motores, contextos WebGL ni recursos. |
| `e2e/cleaning.spec.ts` | Limpieza extrema con una partida guardada que tiene los niveles 1–4: tarjeta con imagen, victoria barriendo con el ratón, teclado, sonido del chorro solo mientras se dispara (y cortado en pausa y al salir), liberación de motores y recursos, Pausa rápida sin tocar el progreso y un inicio que no descarga el juego ni sus sonidos. |
| `e2e/a11y.spec.ts` | Inicio, ajustes, instrucciones, logros, modo libre y felicitaciones pasan las reglas WCAG 2.1 A/AA de axe-core (contraste, nombres accesibles, ARIA…) y muestran el foco al recorrerlas con Tab. |
| `e2e/app.spec.ts` | Menús, progreso, pausa, sonido, ajustes, almacenamiento dañado o bloqueado, fugas de memoria, tamaños de pantalla, logros, felicitaciones, modo libre y presupuesto de carga. |
| `e2e/engines.spec.ts` | El adaptador de motor con un juego de prueba en Three.js que solo existe en el build de pruebas (`#/play/three-test`): ciclo de vida completo desde la pantalla de juego común, velocidad real con paso fijo, 10 entradas y salidas de ese juego y de Asedio sin motores, contextos WebGL ni recursos pendientes, y que el inicio no descargue ningún motor ni juego (ni un juego en Phaser descargue Three.js). |
| `src/**/*.test.ts` | Lógica pura: progreso y guardado, logros, simulaciones de los tres juegos, motor de paso fijo, audio, registro de juegos y la guía para añadir un minijuego (`src/games/newGame.test.ts`). |

## Despliegue (GitHub Pages)

El workflow `.github/workflows/deploy.yml` se ejecuta con cada cambio en `main`
(o a mano desde la pestaña *Actions*): instala, comprueba tipos, ejecuta las
pruebas unitarias y de navegación, compila y publica `dist/` en GitHub Pages. Si
falla cualquier paso, **no se publica**.

**Paso manual único** (lo hace la persona dueña del repositorio, una sola vez):
en GitHub, *Settings → Pages → Build and deployment → Source*, elegir
**GitHub Actions**. Después, el siguiente cambio en `main` publica el sitio en
`https://luisrogero.github.io/destress/`.

> **Repositorio privado:** GitHub Pages solo publica repositorios privados con un
> plan de pago (GitHub Pro, Team o Enterprise). Con el plan gratuito, el
> repositorio tiene que ser público.

## Arquitectura

Una aplicación de página única con React para los menús y Phaser (con Matter.js)
para los juegos. Cada juego es un módulo independiente que la plataforma carga
bajo demanda y controla a través de un contrato común.

```
src/
├── main.tsx              Punto de entrada
├── config.ts             Valores ajustables de la plataforma (guardado, logros, audio, física, efectos)
├── app/                  Pantallas React: inicio, juego (marco común), ajustes, logros, modo libre, felicitaciones
├── games/
│   ├── contract.ts       Contrato de minijuegos (GameDefinition, GameModule, GameInstance, GameResult)
│   ├── registry.ts       Registro central: orden, título, color y carga diferida de cada juego
│   ├── siege/            Asedio medieval (config.ts con todos sus valores de dificultad)
│   ├── office/           Oficina en crisis (config.ts)
│   ├── chain/            Reacción en cadena (config.ts)
│   ├── pressure/         Presión extrema (config.ts con la secuencia de la cinta; sim.ts sin dibujo)
│   └── cleaning/         Limpieza extrema, nivel 5 (config.ts; la mugre es una grilla lógica en sim.ts)
├── engine/               Motores compartidos: Phaser (phaser.ts), Three.js (three.ts), registro de recursos (resources.ts), paso fijo, reloj activo, materiales, efectos
├── progress/             Guardado versionado en localStorage, progreso y logros (lógica pura)
├── audio/                Motor de audio y catálogo de sonidos sintetizados
├── i18n/es.ts            Todos los textos de la interfaz
└── styles/               Tema (colores, tipografía) y estilos
e2e/                      Pruebas de navegación (Playwright) y servidor estático de pruebas
.github/workflows/        Compilación, pruebas y publicación en GitHub Pages
```

Flujo: `App` lee la ruta del *hash*, el progreso guardado y los ajustes. Al entrar
a un nivel, `PlayScreen` descarga el módulo del juego (y con él el motor), lo
inicia en su contenedor y le pasa modo, límites, ayuda, preferencias de
movimiento y sonido. El juego avisa una sola vez con `onFinish(resultado)`;
`App` actualiza progreso y logros y muestra victoria o derrota. Fuera de su
carpeta, nadie sabe cómo se juega cada juego.

## Decisiones técnicas

| Decisión | Por qué |
| --- | --- |
| TypeScript 7.0, React 19.3, Vite 8.4 | Tipado estricto, menús declarativos y un build rápido con división de código. |
| Phaser 4.3 con Matter.js | Física 2D real (bloques, péndulos, impactos) y render WebGL/Canvas listo para móvil. |
| Motor de juego cargado bajo demanda | La pantalla de inicio carga rápido: el motor solo se descarga al entrar a un nivel. Phaser y Three.js van cada uno en su propio archivo (`src/build.test.ts` lo comprueba sobre la salida del build). |
| Three.js solo para el 3D real, sin motor de física 3D | Solo Agujero negro será 3D; ningún juego en Phaser descarga Three.js. |
| Paso de física fijo (1/60 s) y reloj de tiempo activo | La misma entrada da el mismo resultado; las pausas no cuentan como tiempo jugado. |
| Navegación por *hash* y `base: './'` | Funciona en GitHub Pages en una subruta sin reglas de servidor. |
| Guardado versionado en `localStorage` | Sin servidor ni cuentas; los datos dañados se reparan campo a campo y se conservan los válidos. Antes de reescribir un guardado (por ejemplo, al migrar el de la 1.0) se copia el texto original una sola vez en `destress:save:backup`, que nunca se borra. Si el almacenamiento está bloqueado, se avisa y se puede jugar igual. |
| Sonidos sintetizados con Web Audio | Sin archivos de audio; nada suena antes de la primera interacción. |
| Valores de dificultad centralizados | `src/games/*/config.ts` y `src/config.ts`: se ajusta la dificultad sin tocar la lógica. |
| Vitest 5.1, Playwright 1.66, axe-core 4.14 | Pruebas unitarias, de navegación en Chromium real y de accesibilidad automática. |
| GitHub Actions + GitHub Pages | Publicación automática en cada cambio en `main`, solo si todo pasa. |

**Presupuesto de carga:** la pantalla de inicio carga un solo archivo JavaScript
que no incluye el motor de juego. Medido en el build de producción:
**83,3 KB comprimido con gzip** (267,9 KB sin comprimir), frente a un límite de
200 KB. Phaser va en un archivo aparte (~414 KB gzip) que solo se descarga al
entrar a un nivel. `e2e/app.spec.ts` comprueba en cada ejecución que se carga un
único script y que pesa menos de 200 KB comprimido.

## Cómo añadir un minijuego nuevo

No hace falta modificar los juegos existentes. `src/games/newGame.test.ts` sigue
estos pasos con un juego mínimo de ejemplo y lo comprueba.

1. **Crea la carpeta del juego**, por ejemplo `src/games/garden/`, con un
   `index.ts` que exporte por defecto un `GameModule` (ver `src/games/contract.ts`):

   ```ts
   import type { GameModule, GameResult } from '../contract';

   const game: GameModule = {
     async init(ctx) {
       // Dibujá el juego dentro de ctx.container con Phaser o con Three.js (ver «Motor», abajo).
       let finished = false;
       const instance = {
         start() { finished = false; /* arrancar reloj y simulación */ },
         pause() { /* detener reloj y simulación */ },
         resume() { /* reanudar */ },
         restart() { /* volver al estado inicial */ instance.start(); },
         finish(result: GameResult) {
           if (finished) return;
           finished = true;
           ctx.onFinish(result); // una sola vez por partida
         },
         destroy() { /* liberar TODO: motor, escenas, texturas, listeners, timers y DOM */ },
       };
       return instance;
     },
   };
   export default game;
   ```

   Respetá el contrato: `ctx.options` (modo `challenge`/`free`/`quick`,
   `timeLimit`, `attemptLimit`, `assists` con los ids de las ayudas activas y
   `assist`, que indica si hay alguna), `ctx.env` (movimiento reducido, sacudida
   de pantalla, `graphicsQuality` `low`/`medium`/`high`) y `ctx.sound.play(...)`
   para los sonidos del catálogo. Las partidas `quick` (pausa rápida) no cuentan
   para el progreso. Al terminar,
   llamá a `ctx.onFinish` con `outcome`, `score`, `stars` (1–3 al ganar, 0 al
   perder), `activeTimeMs` (sin pausas), `hint` opcional para la derrota y `stats`.
   Poné todos los valores de dificultad en un `config.ts` dentro de la carpeta.

   **Motor: Phaser o Three.js.** Un juego usa uno de los dos (`engine` en el
   registro, paso 3). Importá el motor solo desde la carpeta del juego: así se
   descarga al entrar al juego y nunca en el inicio.

   - **Phaser (2D, con Matter):** `createEngine` de `src/engine/phaser.ts` con
     una escena que extienda `FixedStepScene` (la lógica va en `fixedUpdate`).
     Pausá y reanudá con `game.pause()`/`game.resume()` y liberalo con
     `game.destroy(true)`.
   - **Three.js (3D real, sin motor de física 3D):** `createThreeEngine` de
     `src/engine/three.ts` crea el renderer dentro de un elemento tuyo, escala
     la vista como los juegos en Phaser (encaja y centra, con la proporción de
     `width`/`height`) y avanza `fixedUpdate` con el mismo paso fijo. Llamá a
     `engine.resume()` en `start()`/`resume()` y a `engine.pause()` en
     `pause()`/`finish()`. Resolución, sombras y antialias siguen
     `ctx.env.graphicsQuality` (valores en `CONFIG.graphics.three`).
     `src/games/threeTest/` es un ejemplo completo.

   **Regla: `destroy()` libera todo lo que creó el juego.** Lo más simple es
   un `GameResources` (`src/engine/resources.ts`), que sirve con los dos
   motores: registrá con `resources.add(...)` texturas, geometrías, materiales
   y render targets de Three.js u objetos de Phaser; usá `resources.listen(...)`
   en lugar de `addEventListener`, `resources.timeout`/`interval` en lugar de
   `setTimeout`/`setInterval`, y `resources.onRelease(fn)` para cualquier otra
   cosa (por ejemplo, quitar tu elemento del DOM). Con Three.js,
   `createThreeEngine` ya registra el renderer y su contexto WebGL, el bucle y
   todo lo que esté en la escena. En `destroy()` basta con
   `resources.dispose()`. Las pruebas de navegación fallan si tras salir queda
   un motor, un contexto WebGL, un recurso registrado, un listener o un timer.

2. **Añade sus textos** en `src/i18n/es.ts`, dentro de `games`: `title`,
   `tagline` e `instructions` (pasos cortos con un icono de los existentes). Un
   juego «próximamente» solo necesita `title`.

3. **Regístralo** en `src/games/registry.ts` con un elemento más en la lista:

   ```ts
   {
     id: 'garden',            // estable: se usa en la URL y en el guardado
     order: 9,                // posición en el desafío
     title: t.games.garden.title,
     color: '#7dd3fc',
     category: 'relaxation',  // destruction, skill, logic, relaxation, precision, physics
     durationMin: 3,          // duración estimada en minutos
     difficulty: 1,           // 1 a 3
     engine: 'phaser',        // o 'three'
     assists: [{ id: 'slowMotion', changesConditions: true }],
     // image: () => import('../assets/garden/cover.webp').then((m) => m.default),
     // sounds: { rain: { files: [lluvia], channel: 'ambience', volume: 0.6, pitchVariation: 0.1 } },
     status: 'playable',
     tagline: t.games.garden.tagline,
     instructions: t.games.garden.instructions,
     load: () => import('./garden').then((m) => m.default),
   },
   ```

   Con eso aparece en el inicio, se desbloquea al completar el nivel anterior y
   guarda su progreso. Mientras no esté hecho, registralo con
   `status: 'comingSoon'` y sin `tagline`, `instructions` ni `load`: se ve como
   «Próximamente», cuenta para el orden y no se puede abrir, ni siquiera por la
   URL. `image` (imagen de presentación) y `sounds` (sonidos grabados con canal
   `effects`/`ambience`/`music`, volumen y variación de tono) son opcionales y se
   cargan bajo demanda. Las ayudas se ofrecen de a una tras varias derrotas
   seguidas; si una tiene `changesConditions: true`, los récords conseguidos con
   ella se guardan aparte.

   **Recursos (imágenes, audio):** van en `src/assets/<id>/`, o en
   `src/assets/shared/` si los usan varios juegos. Cada archivo necesita su
   entrada en `src/assets/credits.json` (ruta relativa a `src/assets/` →
   `source`, `author`, `url`, `license`), con licencia CC0 o compatible (lista
   en `CONFIG.assets.licenses`). El audio va en formatos que decodifican Chrome,
   Firefox y Safari (`CONFIG.assets.audioFormats`). Los límites de tamaño por
   archivo y por juego están en `CONFIG.assets` de `src/config.ts`.
   `src/assets/assets.test.ts` falla si falta un crédito, si la licencia no está
   permitida o si se supera un límite.

4. **Opcional:** logros propios en `src/progress/achievements.ts` (con sus
   textos en `es.ts`) leyendo las `stats` que devuelve el juego.

5. **Pruebas:** la lógica del juego, separada del dibujo, con Vitest (como
   `src/games/siege/siege.test.ts`), y una prueba de navegación que lo gane y lo
   pierda con entrada real (como `e2e/chain.spec.ts`). Actualizá la lista de ids
   esperada en `src/games/registry.test.ts`.

Ten en cuenta: varios textos dicen «tres» niveles o desafíos (`es.ts`). La
pantalla de felicitaciones y el modo libre de todos los juegos se abren al
completar **todos** los niveles registrados. Quien terminó la versión 1.0
conserva las felicitaciones y el modo libre de Asedio, Oficina y Reacción
(`CONFIG.legacyGames`), y tiene el nivel 4 disponible en cuanto sea jugable.

## Kit compartido de materiales (`src/engine/kit/`)

Siete materiales (piedra, madera, vidrio, metal, plástico, fruta y agua) que
cualquier juego puede usar, con física, aspecto, partículas y sonido.

- **Física separada del dibujo.** `KitSim` (`sim.ts`) es una simulación Matter
  sin Phaser: `add(material, x, y, forma)`, `addStatic`, `strike`, `push`,
  `step(dt)` y `drainEvents()` (golpes y roturas con su fuerza). Se puede probar
  en Vitest sin navegador (`kit.test.ts`).
- **Dibujo.** `KitStage` (`stage.ts`) dibuja cada cuerpo de la simulación con su
  aspecto procedural (color, veta, brillo, desgaste y variantes por semilla),
  sombra suave, luz direccional y partículas de impacto y rotura según la
  fuerza. Se llama a `stage.update(dt)` una vez por cuadro, después de
  `sim.step`. `setView(cuerpo, vista)` cambia la vista de un cuerpo y
  `setQuality(calidad)` lo redibuja todo; ninguno toca la simulación.
  `depthLayer(scene, distancia)` crea capas de fondo con paralaje.
- **Calidad.** `CONFIG.kit.quality` (baja, media, alta) solo cambia el detalle
  de las texturas, las partículas (con tope), las sombras y las luces. La física
  es la misma en las tres.
- **Agua.** No es un fluido: superficie animada con ondas, salpicaduras, gotas
  y sonido.
- **Sonido.** `MATERIAL_SOUNDS` (`materials.ts`) es el manifiesto de golpes y
  roturas de cada material, con variantes, en el formato de `RecordedSound`. El
  juego pasa a `KitStage` una función `sound(nombre, volumen)` que los
  reproduce.
- **Galería (solo en la build de pruebas):** `#/kit/<low|medium|high>` muestra
  los siete materiales en reposo, golpeados y rotos (`e2e/kit.spec.ts`).

Los materiales y efectos anteriores (`src/engine/materials.ts`) siguen como
estaban para Asedio, Oficina y Reacción.

## Procedencia de los recursos

- **Gráficos:** originales, dibujados con código (formas vectoriales de Phaser y
  SVG en línea), salvo las texturas CC0 de Presión extrema y de Limpieza extrema
  indicadas abajo y la textura de tierra de «Demolición extrema»
  (`src/assets/demolition/ground.webp`, «brown_mud_rocks_01» de Rob Tuytel en
  Poly Haven, CC0, reducida a 512 px). Su portada (`cover.webp`) es una captura
  del propio juego.
- **Sonidos y música:** originales, sintetizados en el navegador con Web Audio,
  salvo los golpes y roturas del kit de materiales y las grabaciones de
  «Presión extrema», «Limpieza extrema» y «Demolición extrema».
- **Sonidos de «Demolición extrema»** (`src/assets/demolition/`): motor diésel
  en bucle de Nayckron (OpenGameArt, CC-BY 3.0, sin cambios), hidráulica de
  nuckan (Freesound 212941, CC0, recortada) y derrumbe de craigsmith
  (Freesound 487142, CC0, recortado). Cada uno figura en
  `src/assets/credits.json`.
- **Sonidos de materiales** (`src/assets/shared/materials/`): grabaciones CC0
  de OpenGameArt (packs de rubberduck, «Lego bricks» de zq y «Squish Sounds
  Effects» de EZduzziteh). Cada archivo tiene su origen, autor, enlace y
  licencia en `src/assets/credits.json`. Se procesaron a mono, recortadas, con
  fundido y normalizadas, y se comprimieron a MP3 de 96 kbps.
- **Presión extrema** (`src/assets/pressure/`): siseos hidráulicos («Steam
  release sounds» de bart), motor («Generator (loop)» de ycbcr) y cinta
  («rolling» de rubberduck), grabaciones CC0 de OpenGameArt; texturas de chapa
  y goma CC0 de ambientCG; la portada es una captura del propio juego. Cada
  archivo tiene su origen y licencia en `src/assets/credits.json`.
- **Limpieza extrema** (`src/assets/cleaning/`): texturas CC0 de ambientCG
  (Bricks059, WoodSiding008, PavingStones130, Ground048) reducidas a WebP de
  512 px; el chorro y el agua son grabaciones CC0 de Freesound («Pressure
  Washer» de richwise y «Hose Sounds.mp3» de JazzyBay), recortadas a bucles de
  4 s. La portada es una captura del juego. Todo figura en `src/assets/credits.json`.
- **Textos:** originales.
- **Tipografías:** Inter y Outfit (licencia SIL Open Font License 1.1), instaladas
  con npm (`@fontsource-variable/*`) y servidas desde el propio sitio. Son las
  únicas piezas de terceros que se ven; no se carga nada de servidores externos.

## Qué está verificado y qué no

### Verificado (y cómo)

Ejecutado el 14 de diciembre de 2026 en Windows 11, Node.js 22.12.0 y npm 10.9.0,
con el Chromium de Playwright 1.66 (sin pantalla), desde una instalación limpia:

| Comando | Resultado |
| --- | --- |
| `npm ci` | 101 paquetes instalados, 0 vulnerabilidades (13 s). |
| `npm run typecheck` | Sin errores (2 s). |
| `npm test` | 11 archivos, **103/103 pruebas** pasadas (7 s). |
| `CI=1 npm run test:e2e` | **72/72 pruebas** pasadas: 36 pruebas × 2 rutas (raíz y `/destress/`), 12,6 min. |
| `npm run build` | Sin errores; JavaScript inicial 267,9 KB (**83,3 KB gzip**), motor aparte 414,4 KB gzip. |

Con eso queda comprobado:

- **Recorrido completo con los juegos reales**, sin el modo de prueba, en
  escritorio con ratón y en un Pixel 7 emulado con toques: gana Asedio medieval
  (arrastrando la catapulta), Oficina en crisis (golpeando los objetos) y
  Reacción en cadena (tocando los activadores); cada nivel se abre al ganar el
  anterior; llega a las felicitaciones sin errores en la consola. Para encontrar
  los objetos de la oficina la prueba lee su posición del juego; los golpes son
  entrada real.
- Tras recargar se conservan niveles completados, puntuaciones, estrellas,
  logros y ajustes; el modo libre juega los tres juegos sin límites (lanzamientos
  «∞», acciones «sin límite», opciones `timeLimit` y `attemptLimit` desactivadas)
  sin tocar los récords del desafío.
- Perder en cada juego real muestra la derrota con su pista, y «Reintentar»
  vuelve a empezar la partida al instante.
- Reiniciar el progreso tras completarlo todo vuelve al estado inicial (solo el
  primer nivel disponible), también después de recargar.
- Las pantallas de menú pasan axe-core (WCAG 2.1 A/AA) y muestran el foco al
  recorrerlas con Tab.
- La carga inicial no incluye el motor y pesa menos de 200 KB comprimido.
- Seguir la guía de «Cómo añadir un minijuego nuevo» con un juego mínimo no
  requiere tocar los tres juegos existentes (`src/games/newGame.test.ts`).

### No verificado

- **Equilibrio de dificultad.** Ninguna prueba automática puede decir si la
  dificultad es razonable para una persona. Las pruebas solo demuestran que cada
  nivel se puede ganar y perder. Hay que jugarlo; los valores están en
  `src/games/*/config.ts` y `src/config.ts`.
- **Dispositivos reales.** Solo se probó en Chromium de escritorio (Windows) y en
  Chromium emulando un Pixel 7 con toques. No se probó en teléfonos o tabletas
  reales, ni en Safari (iOS/macOS) ni en Firefox, ni se midió el rendimiento
  (fps, batería, calor) en un dispositivo real.
- **Publicación en GitHub Pages.** El workflow `.github/workflows/deploy.yml`
  está listo, pero todavía no se ejecutó en GitHub. La publicación se
  comprobará cuando este cambio llegue a `main` y Pages esté activado con
  origen GitHub Actions. Desde aquí no se pudo verificar si el repositorio es
  público: la API pública de GitHub responde 404 sin autenticación, lo que
  apunta a un repositorio privado (que necesitaría un plan de pago para Pages).
  Tampoco se comprobó que el sitio publicado cargue y se juegue desde
  `https://luisrogero.github.io/destress/`; las pruebas sí lo sirven desde esa
  subruta en local.
- **Lectores de pantalla.** La accesibilidad se comprobó con reglas automáticas
  (axe-core) y navegación con teclado, no con un lector de pantalla real (NVDA,
  VoiceOver, TalkBack).
- **Sonido.** Las pruebas comprueban cuándo se crea el audio y que los ajustes se
  guardan, no cómo suena.

## Limitaciones conocidas

- El progreso vive en el `localStorage` del navegador: no se sincroniza entre
  dispositivos y se pierde si se borran los datos del sitio.
- Oficina en crisis coloca los objetos al azar en cada partida, así que su
  dificultad varía un poco entre partidas.
- La interfaz solo está en español.
- El correo de contacto de las felicitaciones está fijo en `src/config.ts`.
