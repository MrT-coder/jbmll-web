import type { Indice } from '../lib/tipos';
import type { TextosTerminal } from '../i18n/cliente';
import { TEXTOS_CLIENTE } from '../i18n/cliente';
import { rutaLocal } from '../i18n/rutas';
import { renderSecciones, renderEntradas, renderStack } from '../lib/render';

// La terminal.
//
// Vive en un .ts y no dentro del <script> del componente por una razón
// concreta: así `tsc` la revisa. Un script suelto en un .astro no lo comprueba
// nadie, y este archivo maneja navegación, historial y estado.

const nodoScroll = document.getElementById('scroll');
const nodoTerm = document.getElementById('term');
const stPath = document.getElementById('st-path');
const stClock = document.getElementById('st-clock');
// La lista de secciones ya no vive en un header de pestañas: vive en los
// workspaces de la barra lateral. sidebar.ts marca cuál está activo; acá solo
// se lee, para completar comandos y para que un clic sobre un enlace de
// workspace navegue sin recargar en vez de repetir la petición al servidor.
const workspaces = document.getElementById('sidebar-workspaces');
// El h1 de la pantalla montada. `navegar()` lo reescribe con el lead del
// destino para que el encabezado no se quede con el de la página anterior
// (WCAG 2.4.2 / 1.3.1). No todas las páginas lo montan igual, así que se
// tolera que falte.
let nodoLead = document.querySelector<HTMLHeadingElement>('h1.lead');

// Si falta el andamiaje, no hay terminal que arrancar. Fallar acá es mejor que
// dejar media interfaz montada respondiendo a medias.
if (!nodoScroll || !nodoTerm) throw new Error('terminal: falta el andamiaje del documento');

// Se rebautizan después de la comprobación: TypeScript no arrastra el
// estrechamiento hasta dentro de las funciones, y sin esto cada uso pediría un
// `!` que apaga la verificación en vez de aprovecharla.
const scroll = nodoScroll;
const term = nodoTerm;

const BRAIN = term.dataset.brain ?? '';

// El idioma de la página y su prefijo de URL (vacío en español, `/en` en
// inglés) los escribe el servidor en #term. Todo lo que construye o interpreta
// una ruta pasa por acá, para no mezclar los dos árboles de URLs.
const LANG: 'es' | 'en' = term.dataset.lang === 'en' ? 'en' : 'es';
const BASE = term.dataset.base ?? '';
const HOME = rutaLocal(LANG, '/');

/** La ruta de una sección (`''` es el inicio) en el idioma de la página. */
const urlDe = (seccion: string): string => rutaLocal(LANG, seccion ? '/' + seccion : '/');

/**
 * El slug de un enlace interno de ESTE idioma (`''` para el inicio), o null si
 * el enlace no es una ruta interna o cae fuera del árbol de este idioma (el
 * selector de idioma, por ejemplo): ese se navega con una carga normal.
 */
function slugDeHref(href: string): string | null {
  if (!href.startsWith('/')) return null;
  let ruta = href;
  if (BASE) {
    if (ruta !== BASE && !ruta.startsWith(BASE + '/')) return null;
    ruta = ruta.slice(BASE.length) || '/';
  }
  return ruta.slice(1);
}

const SECCIONES: string[] = [...(workspaces?.querySelectorAll('a') ?? [])].map(
  (a) => slugDeHref(a.getAttribute('href') ?? '') ?? '',
);

// Los textos. Hasta que llegue indice.json valen los incorporados (la terminal
// tiene que responder antes de que cargue el índice); al llegar, indice.ui los
// reemplaza por los que sirve el servidor.
let T: TextosTerminal = TEXTOS_CLIENTE[LANG].terminal;

/** Rellena los huecos {0}, {1}... de una plantilla de texto. */
const llenar = (plantilla: string, ...args: string[]): string =>
  plantilla.replace(/\{(\d+)\}/g, (_, i: string) => args[Number(i)] ?? '');

/** Sección montada. Cambia al navegar sin recargar. */
let aqui = term.dataset.seccion ?? '';

// La pantalla tal como la entregó el servidor: arranque, banner y primera
// salida. Se guarda antes de que el prompt la toque y antes de que arrancarAnimado()
// marque nada con .visto, para poder volver a ella limpia (reiniciar()).
const pantallaInicial = scroll.innerHTML;
let indice: Indice | null = null;

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  txt?: string,
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt;
  return e;
};

// Mientras arranca, la salida ya viene escrita por el servidor y el prompt se
// añade al final: desplazarse ahí dejaría a quien llega en la mitad del texto
// —251 px hacia abajo en el inicio— obligándolo a subir para leer desde el
// principio. Una terminal de verdad arranca vacía y crece hacia abajo; esta
// llega con todo escrito, así que el desplazamiento automático solo tiene
// sentido cuando ya hay alguien ejecutando comandos.
let arrancando = true;

// Después de navegar a una pantalla (cd, un clic en la barra lateral, volver a
// ~) la vista se queda arriba, igual que al entrar por URL: lo primero de una
// sección es lo más importante (los proyectos destacados, por ejemplo), y la
// línea de entrada ya no necesita el desplazamiento para verse, porque va fija
// al pie (.inputline.actual en terminal.css). El resto de los comandos (help,
// un error) sigue desplazándose a su salida, como en cualquier terminal.
// run() lo apaga antes de ejecutar; navegar() y reiniciar() lo encienden.
let fijarArriba = false;

const push = (n: Node) => {
  scroll.append(n);
  if (!arrancando && !fijarArriba) term.scrollTop = term.scrollHeight;
};

const line = (cls: string, txt: string) => push(el('div', 'out ' + cls, txt));

// El teclado no sube solo: en un teléfono tapa media pantalla, y esta página se
// lee entera sin escribir nada. Solo lo levanta tocar el prompt.
const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches;

// En escritorio el campo real queda fuera de pantalla y la línea visible es un
// espejo que dibuja el prompt de starship (.entry, sincronizar()). En táctil no:
// ese campo de 8×6 px agregado a <body> descolocaba el cursor en algunos
// teclados reales y «hola» salía «aloh». Allí el campo es el de verdad, dentro
// de la línea (.entry-vivo en terminal.css, con letra de --text-input para que
// iOS no haga zoom): prompt() lo mueve a la línea viva en cada pantalla nueva.
const input = el('input', TOUCH ? 'entry-vivo' : 'entry');
input.setAttribute('aria-label', T.campo);
input.type = 'text';
input.autocomplete = 'off';
input.spellcheck = false;
// Un campo de comandos no es un campo de texto corriente: sin mayúscula
// inicial, sin autocorrección, con «ir» en la tecla Enter del teléfono.
input.setAttribute('inputmode', 'text');
input.setAttribute('enterkeyhint', 'go');
input.setAttribute('autocapitalize', 'off');
input.setAttribute('autocorrect', 'off');
if (TOUCH) input.placeholder = T.tocar;
if (!TOUCH) document.body.append(input);

/** True entre compositionstart y compositionend (teclados con predicción o IME). */
let componiendo = false;
input.addEventListener('compositionstart', () => (componiendo = true));
input.addEventListener('compositionend', () => (componiendo = false));

interface Live {
  node: HTMLElement;
  typed: HTMLElement;
}

let live: Live | null = null;
let ok = true;

// ── Historial ──────────────────────────────────────────────────────────────
// Se guarda en la sesión y no en el almacenamiento persistente: es un historial
// de comandos, no un dato del usuario que valga la pena conservar entre visitas.
const CLAVE = 'jbsh:historial';

const cargarHistorial = (): string[] => {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE) ?? '[]') as string[];
  } catch {
    // Una sesión sin almacenamiento —ventana privada, permisos— no es motivo
    // para quedarse sin terminal.
    return [];
  }
};

let historial = cargarHistorial();
let hIdx = historial.length;
/** Lo que se estaba escribiendo al empezar a recorrer el historial con ↑. */
let borrador: string | null = null;

const recordar = (cmd: string) => {
  if (!cmd.trim() || historial[historial.length - 1] === cmd) return;
  historial = [...historial, cmd].slice(-50);
  hIdx = historial.length;
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify(historial));
  } catch {
    /* sin almacenamiento el historial dura lo que la página */
  }
};

// ── Movimiento ─────────────────────────────────────────────────────────────
// Todo es un añadido visual sobre un DOM que ya está completo: el texto de cada
// línea (incluido el comando que se «escribe») está entero desde el primer
// momento, porque #scroll es aria-live y animar el contenido letra por letra
// haría que el lector de pantalla lo anunciara así. Lo único que cambia es qué
// se ve (opacity, clip-path), y eso lo dicen las clases de terminal.css.

const raiz = document.documentElement;

/** Se consulta cada vez: la persona puede cambiar la preferencia con la página abierta. */
const reducido = matchMedia('(prefers-reduced-motion: reduce)');

/** Valor de un token de movimiento de tokens.css (en ms), para que el CSS y el
 * escalonado de aquí no se desincronicen. */
const mov = (token: string, defecto: number): number => {
  const v = parseFloat(getComputedStyle(raiz).getPropertyValue(token));
  return Number.isFinite(v) ? v : defecto;
};

/** Lo que dura como máximo la cascada de una salida, sea cual sea su tamaño. */
const TOPE_CASCADA = 600;

// Un solo planificador: todo temporizador de la animación pasa por programar(),
// así terminarAnimacion() los cancela todos juntos. Sin esto, navegar dos veces
// seguidas dejaría relojes de la pantalla anterior tocando nodos que ya no están.
let relojes: number[] = [];

const programar = (fn: () => void, ms: number) => {
  relojes.push(window.setTimeout(fn, ms));
};

/**
 * Corta la animación en curso y deja todo en su estado final y visible. Es
 * idempotente: se llama al empezar cada navegación, al ejecutar un comando y
 * al terminar la propia animación.
 */
function terminarAnimacion() {
  for (const id of relojes) clearTimeout(id);
  relojes = [];
  raiz.classList.remove('arranque', 'entrada');
  scroll.classList.remove('cambia');
  for (const n of scroll.querySelectorAll('.entra, .escribiendo, .visto')) {
    n.classList.remove('entra', 'escribiendo', 'visto');
  }
}

/** Reinicia el fundido de la pantalla (quitar, forzar el cálculo, volver a poner). */
function desvanecer() {
  if (reducido.matches) return;
  scroll.classList.remove('cambia');
  void scroll.offsetWidth;
  scroll.classList.add('cambia');
}

/**
 * El arranque del inicio: las líneas, el `ok`, la ficha y el resto de la
 * pantalla van apareciendo en ese orden, cada vez que se muestra el inicio. La
 * clase .arranque de <html> la pone arranque-gate.js en una carga completa de
 * «/», o reiniciar() al volver al inicio sin recargar; acá solo se ejecuta.
 *
 * Historia, para no repetirla: esto se limitó a la primera visita de cada
 * sesión (con sessionStorage) y el dueño del sitio lo revirtió el 2026-10-07:
 * se ve siempre, incluso al recargar. Nada recuerda ya que se animó.
 */
function arrancarAnimado() {
  if (!raiz.classList.contains('arranque')) return;
  if (reducido.matches) return terminarAnimacion();

  const fade = mov('--mov-fade', 200);
  const paso = mov('--mov-arranque', 80);
  const escalon = mov('--mov-escalon', 60);
  const mostrar = (n: Element, ms: number) => programar(() => n.classList.add('visto'), ms);

  let t = 0;
  for (const l of scroll.querySelectorAll('.boot .out')) {
    mostrar(l, t);
    t += paso;
  }
  // El `ok` se enciende cuando la última línea ya terminó de aparecer.
  const ok = scroll.querySelector('.boot .ok');
  t += fade - paso;
  if (ok) mostrar(ok, t);
  t += fade;
  const ficha = scroll.querySelector('.fetch');
  if (ficha) mostrar(ficha, t);
  t += fade / 2;
  // Lo demás —encabezado, comando, salida, prompt— entra en cascada corta.
  for (const n of scroll.querySelectorAll(':scope > :not(.boot, .fetch)')) {
    mostrar(n, t);
    t += escalon;
  }
  programar(terminarAnimacion, t + fade);
}

/**
 * La salida de un `cd`: el comando se escribe y, cuando termina, las entradas
 * aparecen una a una. `entradas` ya está dentro de #scroll; aquí solo se ocultan
 * para mostrarlas por turnos.
 */
function animarNavegacion(typed: HTMLElement, entradas: Element[]) {
  const n = (typed.textContent ?? '').length;
  typed.style.setProperty('--n', String(n));
  typed.classList.add('escribiendo');
  desvanecer();

  const escalon = mov('--mov-escalon', 60);
  const inicio = n * mov('--mov-tipeo', 25) + escalon;
  const paso = Math.min(escalon, TOPE_CASCADA / Math.max(entradas.length, 1));
  entradas.forEach((e, i) => {
    e.classList.add('entra');
    programar(() => e.classList.add('visto'), inicio + i * paso);
  });
  programar(terminarAnimacion, inicio + entradas.length * paso + mov('--mov-fade', 200));
}

/**
 * Las entradas que se muestran en cascada en una página que el servidor
 * entregó completa: las filas y paneles de #salida, los hijos de un artículo y
 * los bloques de primer nivel del resto. No cada nodo pequeño: la cascada tiene
 * que leerse como líneas que llegan, no como un temblor.
 */
function entradasDePagina(): Element[] {
  const entradas: Element[] = [];
  for (const hijo of scroll.children) {
    if (hijo.matches('.done, .sp, .inputline, .boot, .fetch')) continue;
    if (hijo.id === 'salida') {
      const filas = [...hijo.querySelectorAll('.panels > *, tr')];
      entradas.push(...(filas.length ? filas : hijo.children));
    } else if (hijo.matches('article')) {
      entradas.push(...hijo.children);
    } else {
      entradas.push(hijo);
    }
  }
  return entradas;
}

/**
 * El mismo `cd` de navegar(), para una página entregada por el servidor a la
 * que se llegó desde dentro del sitio. arranque-gate.js ya ocultó el contenido
 * antes del primer pintado (clase .entrada); acá se reparte el estado oculto
 * fino y se quita la clase gruesa en el mismo turno.
 */
function entrarPagina() {
  if (!raiz.classList.contains('entrada')) return;
  const typed = scroll.querySelector<HTMLElement>('.done .typed');
  if (reducido.matches || !typed) return terminarAnimacion();
  animarNavegacion(typed, entradasDePagina());
  raiz.classList.remove('entrada');
}

// Restaurada desde la caché de atrás/adelante, la página vuelve con su estado:
// nada debe quedar oculto ni repetirse a medias.
addEventListener('pageshow', (ev) => {
  if (ev.persisted) terminarAnimacion();
});

// ── Prompt ─────────────────────────────────────────────────────────────────

function prompt() {
  // .actual: la línea viva, la única que va fija al pie (terminal.css). Las
  // anteriores quedan en el historial, en su lugar.
  const l = el('div', 'out inputline actual');
  const brain = el('span', 'brain ' + (ok ? 'ok' : 'err'), BRAIN);
  if (TOUCH) {
    // El campo real ocupa el lugar del texto y del cursor. .typed sigue
    // existiendo, oculto, porque run() deja ahí el comando ejecutado.
    l.classList.add('vivo');
    l.append(brain, el('span', 'typed', ''), input);
  } else {
    l.append(
      brain,
      el('span', 'typed', ''),
      el('span', 'caret'),
      el('span', 'tap-hint', T.tocar),
    );
  }
  push(l);
  const typed = l.querySelector<HTMLElement>('.typed');
  live = typed ? { node: l, typed } : null;
  componiendo = false;
  input.value = '';
  cerrarListView();
  if (!TOUCH) input.focus({ preventScroll: true });
}

// ── Comandos ───────────────────────────────────────────────────────────────

// La tabla de ayuda vive en T.ayuda (src/i18n/cliente.ts), por idioma.

// Todo lo que se puede completar con Tab, en el contexto actual. Sin repetidos y
// sin la sección vacía: HELP repite `cd`, `contacto` ya es una sección y el
// enlace de la marca entra en SECCIONES como cadena vacía (daba un «cd »
// fantasma). En una lista de filas de 44px en el teléfono, cada una se nota.
const completables = (): string[] => {
  const secciones = SECCIONES.filter(Boolean);
  return [
    ...new Set([
      ...T.ayuda.map(([c]) => c.split(' ')[0]),
      ...secciones,
      ...secciones.map((s) => 'cd ' + s),
      ...(indice?.entradas[aqui] ?? []).map((f) => 'cat ' + f.slug),
    ]),
  ];
};

/**
 * Navegación sin recarga. La URL cambia de verdad: quien comparte el enlace
 * comparte lo que está viendo, y el botón «atrás» hace lo que promete.
 *
 * Si algo falla —el índice no cargó, la sección no existe— se cae a una
 * navegación normal. El servidor ya sabe renderizar cualquiera de estas URLs.
 */
function navegar(seccion: string, empujar = true): boolean {
  const url = urlDe(seccion);

  // El inicio no es una sección más: su pantalla es el arranque, la foto y el
  // bloque de datos, y eso solo lo tiene el HTML que entregó el servidor.
  // Repintar su listado dejaba el inicio sin nada de eso —lo notó el dueño del
  // sitio al hacer clic en la marca—, así que se restituye esa pantalla tal
  // cual, o se pide al servidor si venimos de otra URL.
  if (!seccion) return reiniciar();

  // Sin índice no hay nada que renderizar acá. El servidor sabe hacerlo.
  if (!indice) return irFuera(url);

  // Una sección de tipo página no es una lista: su contenido son bloques con
  // experiencia, formación o datos de contacto, y eso lo arma el servidor. Solo
  // las colecciones se pueden listar en el cliente.
  const meta = indice.secciones.find((s) => s.slug === seccion);
  if (seccion && meta?.tipo !== 'coleccion') return irFuera(url);

  // Cambiar de sección limpia la pantalla, como `clear && ls`. Antes la salida
  // se añadía debajo, con el historial completo: tenía sentido cuando la
  // pantalla era solo un historial, pero desde que el <title> y el h1 cambian
  // por sección (abajo), la página afirma ser una sección y mostraba la
  // anterior encima. El h1 se conserva —es el encabezado del documento, no
  // salida— y la línea del comando se repone para que la pantalla quede igual
  // que si el servidor la hubiera entregado así.
  //
  // Antes de tocar nada se corta la animación anterior: si la persona navega
  // otra vez a mitad de una cascada, no quedan relojes ni nodos a medio mostrar.
  terminarAnimacion();
  for (const nodo of [...scroll.children]) if (nodo !== nodoLead) nodo.remove();
  fijarArriba = true;
  term.scrollTop = 0;
  const comando = seccion ? `cd ${seccion}` : 'ls';
  const linea = el('div', 'out done');
  const typed = el('span', 'typed', comando);
  linea.append(el('span', 'brain ok', BRAIN), typed);
  push(linea);
  const salida = fragmento(seccion ? renderEntradas(indice.entradas[seccion] ?? [], indice.lang) : renderSecciones(indice.secciones, indice.lang));
  // Las filas de la salida, para la cascada. Se toman antes de push(): al
  // insertar el fragmento deja de tener hijos.
  const entradas = [...salida.querySelectorAll('.panels > *, tr')];
  if (!entradas.length) entradas.push(...salida.children);
  push(salida);
  if (!reducido.matches) animarNavegacion(typed, entradas);

  aqui = seccion;
  term.dataset.seccion = seccion;
  // Nunca a una página de detalle: esta rama solo navega entre workspaces
  // completos. sidebar.ts observa este atributo para actualizar la barra
  // lateral sin que este módulo tenga que conocerla.
  term.dataset.detalle = '';
  if (stPath) stPath.textContent = seccion ? `~/${seccion}` : '~/';

  // El <title> y el h1 no vienen fijos en el marcado de esta pantalla: sin
  // esto, `cd proyectos` dejaba la pestaña y el encabezado del inicio después
  // de navegar sin recargar (hallazgo U2 del QA, WCAG 2.4.2 / 1.3.1). El
  // destino es el inicio o la sección que se acaba de renderizar arriba.
  const datos = seccion ? meta : indice.inicio;
  if (datos) {
    document.title = datos.titulo;
    // El lead es contenido propio, como la salida de render.ts: ya viene de
    // confianza y no de algo que haya escrito quien visita el sitio.
    if (nodoLead) nodoLead.innerHTML = datos.lead;
  }

  if (empujar) history.pushState({ seccion }, '', url);
  return true;
}

/** HTML de render.ts a nodos. El contenido es propio y ya viene escapado. */
function fragmento(html: string): DocumentFragment {
  return document.createRange().createContextualFragment(html);
}

const irFuera = (href: string): boolean => {
  location.href = href;
  return true;
};

function exec(raw: string): boolean {
  const partes = raw.trim().split(/\s+/);
  // Lo que se escribió, para los mensajes, y el comando al que equivale: en
  // inglés `contact` es el `contacto` de siempre.
  const escrito = partes[0];
  const cmd = T.alias[escrito] ?? escrito;
  const arg = partes[1];
  if (!cmd) return true;

  switch (cmd) {
    case 'help':
    case '?': {
      const t = el('table', 'list');
      T.ayuda.forEach(([c, d]) => {
        const tr = el('tr');
        tr.append(el('td', 'n', c), el('td', 'd', d));
        t.append(tr);
      });
      push(t);
      return true;
    }

    case 'ls':
    case 'll':
    case 'dir': {
      if (!indice) return irFuera(urlDe(aqui));
      const html = aqui
        ? renderEntradas(indice.entradas[aqui] ?? [], indice.lang)
        : renderSecciones(indice.secciones, indice.lang);
      push(fragmento(html));
      return true;
    }

    case 'cd':
    case 'z': {
      if (!arg || arg === '~' || arg === '/') return navegar('');
      const escrito = arg.replace(/^\/+|\/+$/g, '');
      const destino = T.seccionAlias[escrito] ?? escrito;
      if (SECCIONES.includes(destino)) return navegar(destino);
      line('fg-red', llenar(T.cdNoExiste, destino));
      line('fg-dim', T.pistaLs);
      return false;
    }

    case '..':
    case '...':
      return navegar('');

    case 'pwd':
      line('fg-blue', aqui ? '/' + aqui : '/');
      return true;

    case 'cat':
    case 'bat':
    case 'glow':
    case 'less':
    case 'open': {
      if (!arg) {
        line('fg-red', llenar(T.faltaArg, escrito));
        return false;
      }
      const fila = (indice?.entradas[aqui] ?? []).find((f) => f.slug === arg);
      if (!fila) {
        line('fg-red', llenar(T.noExiste, escrito, arg));
        return false;
      }
      // El cuerpo se lee en su propia URL, con el Markdown ya procesado por
      // Astro. Traerlo acá obligaría a mandar un analizador al navegador.
      const destino = fila.href ?? fila.externo?.href;
      if (!destino) {
        line('fg-dim', llenar(T.sinCuerpo, arg));
        return false;
      }
      return irFuera(destino);
    }

    case 'stack': {
      if (!indice) return irFuera(urlDe('sobre-mi') + '#stack');
      push(fragmento(renderStack(indice.stack, undefined, indice.lang)));
      return true;
    }

    case 'whoami':
      return irFuera(urlDe('sobre-mi'));

    case 'contacto':
      return irFuera(urlDe('contacto'));

    case 'c':
    case 'clear':
    case 'cls':
      // Limpia y vuelve a la pantalla de inicio: el arranque, la ficha y el
      // listado, desde cualquier sección. Historia, para no repetirla: esto ya
      // fue así, y se cambió a «limpiar la sección actual» porque en el inicio
      // parecía no hacer nada —restituía la misma pantalla sin señal alguna—
      // y en una sección sacaba de donde estabas. El dueño del sitio pidió
      // volver al inicio (2026-10-07). Lo primero ya no ocurre: reiniciar()
      // hace un fundido, así que la limpieza se ve aunque la pantalla resulte
      // igual. Una pantalla vacía de verdad sigue sin servir: en un sitio web
      // es un callejón sin salida.
      return reiniciar();

    case 'g':
    case 'github':
      return irFuera('https://github.com/MrT-coder');

    case 'date':
      line('fg-muted', new Date().toLocaleString(T.locale));
      return true;

    default:
      line('fg-red', llenar(T.noCmd, escrito));
      line('fg-dim', T.pistaHelp);
      return false;
  }
}

/**
 * Vuelve al inicio: la portada, con su arranque y su listado. Desde otra URL
 * hace falta pedirla al servidor, que es quien tiene ese HTML.
 */
function reiniciar(): boolean {
  // El inicio inglés es `/en`, pero `/en/` cuenta igual como inicio.
  if ((location.pathname.replace(/\/+$/, '') || '/') !== (HOME.replace(/\/+$/, '') || '/')) return irFuera(HOME);
  // Volver al inicio también reproduce el arranque (decisión del dueño,
  // 2026-10-07: antes era solo de la primera carga). Orden: se corta lo que
  // estuviera animando (sin relojes encimados si se repite `c`) y se pone
  // .arranque ANTES de restituir el HTML, en el mismo turno: el navegador no
  // pinta entre medio, así que no hay un cuadro con todo visible antes de
  // ocultarlo. Con prefers-reduced-motion no se anima nada.
  terminarAnimacion();
  const animar = !reducido.matches;
  if (animar) raiz.classList.add('arranque');
  scroll.innerHTML = pantallaInicial;
  // El h1 vive dentro de #scroll, así que reemplazar el HTML lo sustituye por
  // otro nodo: sin volver a buscarlo, la referencia apuntaría a un elemento
  // que ya no está en la página y el encabezado dejaría de actualizarse.
  nodoLead = document.querySelector<HTMLHeadingElement>('h1.lead');
  if (indice) document.title = indice.inicio.titulo;
  aqui = '';
  term.dataset.seccion = '';
  term.dataset.detalle = '';
  if (stPath) stPath.textContent = '~/';
  fijarArriba = true;
  term.scrollTop = 0;
  // En una microtarea y no aquí: quien llamó a reiniciar() añade el prompt justo
  // después (run(), los clics), y tiene que existir para entrar en la cascada;
  // si no, quedaría oculto hasta que termine el arranque. Una microtarea corre
  // antes del siguiente pintado.
  if (animar) queueMicrotask(arrancarAnimado);
  return true;
}

function run() {
  const raw = input.value;
  const escribiendo = document.activeElement === input;
  // Quien ejecuta algo no espera a que termine la animación anterior, y lo que
  // este comando añada no debe quedar oculto detrás de ella.
  terminarAnimacion();
  fijarArriba = false;
  if (live) {
    live.node.querySelector('.caret')?.remove();
    live.node.querySelector('.tap-hint')?.remove();
    // La línea deja de ser la viva: el comando ejecutado vuelve a verse en
    // .typed y el campo (que prompt() muda a la línea nueva) se oculta aquí.
    live.node.classList.remove('vivo', 'actual');
    live.typed.textContent = raw;
    live = null;
  }
  recordar(raw);
  ok = exec(raw);
  prompt();
  if (escribiendo && live) {
    (live as Live).node.classList.add('typing');
    input.focus();
  }
}

// ── ListView ───────────────────────────────────────────────────────────────
// La respuesta de PSReadLine al «no sé qué escribir»: las opciones aparecen
// mientras se teclea, en vez de esconderse detrás de Tab.

let lv: HTMLElement | null = null;
/** Las opciones con que se abrió la lista. Recorrerlas no las vuelve a filtrar. */
let lvOpciones: string[] = [];
/** Fila seleccionada con las flechas; -1 es «ninguna»: el texto que escribió la persona. */
let lvSel = -1;
/** Lo que había en el campo al abrir la lista, para que Escape (o volver a -1) lo devuelva. */
let lvEscrito = '';

function cerrarListView() {
  lv?.remove();
  lv = null;
  lvOpciones = [];
  lvSel = -1;
  // El campo deja de apuntar a una lista que ya no existe.
  input.removeAttribute('aria-activedescendant');
  input.removeAttribute('aria-controls');
}

function abrirListView(opciones: string[]) {
  cerrarListView();
  if (!opciones.length || !live) return;
  const caja = el('div', 'lv');
  caja.id = 'lv-lista';
  caja.setAttribute('role', 'listbox');
  caja.setAttribute('aria-label', T.sugerencias);
  lvOpciones = opciones.slice(0, 6);
  lvEscrito = input.value;
  lvOpciones.forEach((o, i) => {
    const fila = el('div', 'lv-i');
    fila.id = 'lv-i-' + i;
    fila.setAttribute('role', 'option');
    fila.setAttribute('aria-selected', 'false');
    fila.textContent = o;
    fila.addEventListener('click', () => {
      input.value = o;
      sincronizar();
      run();
    });
    caja.append(fila);
  });
  live.node.after(caja);
  lv = caja;
  input.setAttribute('aria-controls', caja.id);
  term.scrollTop = term.scrollHeight;
}

/**
 * Marca la fila `i` (o ninguna, con -1) y la muestra en el prompt, como el
 * ListView de PSReadLine. No vuelve a filtrar: la lista conserva las opciones
 * originales para poder seguir recorriéndola; solo teclear de nuevo la rehace.
 */
function seleccionar(i: number) {
  if (!lv) return;
  lvSel = i;
  [...lv.children].forEach((fila, k) => {
    fila.classList.toggle('sel', k === i);
    fila.setAttribute('aria-selected', String(k === i));
  });
  input.value = i < 0 ? lvEscrito : lvOpciones[i];
  if (i < 0) input.removeAttribute('aria-activedescendant');
  else {
    input.setAttribute('aria-activedescendant', 'lv-i-' + i);
    lv.children[i].scrollIntoView({ block: 'nearest' });
  }
  sincronizar();
}

const sincronizar = () => {
  if (live) live.typed.textContent = input.value;
};

// ── Entrada ────────────────────────────────────────────────────────────────

// Tab, ↑, ↓ y Escape son acciones con nombre y no código dentro del keydown: el
// teclado físico y la barra de teclas del teléfono (montarBarra) tienen que
// hacer exactamente lo mismo, y fabricar un KeyboardEvent para eso sería frágil
// (los navegadores ni siquiera los tratan igual). Cada una devuelve si «se
// quedó» con la tecla, para que quien llama decida el preventDefault.
//
// Ninguna escribe en el campo mientras un teclado está componiendo: asignar
// input.value a mitad de una composición del IME cancela la palabra y descoloca
// el cursor, que es justo el tipo de fallo que esta rama persigue.

/** Tab: completa lo escrito. Devuelve false si no hay nada que completar. */
function accionTab(): boolean {
  if (componiendo) return false;
  // Con el input vacío tampoco hay nada que completar: el teclado físico deja
  // salir el foco hacia los enlaces de la página (una terminal que se queda con
  // la tecla y no devuelve nada deja fuera a quien no usa ratón).
  const v = input.value.trim();
  if (!v) return false;
  const opciones = completables().filter((c) => c.startsWith(v));
  if (!opciones.length) return true;
  // Con una sola opción, completar. Con varias, el prefijo común: es lo que
  // hace una terminal de verdad y evita elegir por el usuario.
  input.value = opciones.length === 1 ? opciones[0] : prefijoComun(opciones);
  sincronizar();
  abrirListView(opciones.filter((c) => c !== input.value));
  return true;
}

/** ↑ (-1) y ↓ (1): recorren el ListView si está abierto y, si no, el historial. */
function accionFlecha(dir: -1 | 1): boolean {
  if (componiendo) return false;
  // Con la lista abierta, las flechas son suyas. Antes iban siempre al
  // historial: ↓ pasaba del final, ponía '' en el campo y cerraba la lista,
  // y lo escrito se perdía.
  if (lv) {
    // Da la vuelta pasando por «ninguna» (-1, el texto original): así se
    // puede volver a lo que se escribió sin salir con Escape.
    const n = lvOpciones.length;
    seleccionar(dir === 1 ? (lvSel + 1 >= n ? -1 : lvSel + 1) : lvSel - 1 < -1 ? n - 1 : lvSel - 1);
    return true;
  }
  if (!historial.length) return false;
  if (dir === -1) {
    // Al empezar a recorrer el historial se guarda lo que había escrito.
    if (hIdx === historial.length) borrador = input.value;
    hIdx = Math.max(0, hIdx - 1);
  } else {
    // ↓ sin haber subido no tiene a dónde ir: no toca el campo.
    if (hIdx === historial.length) return true;
    hIdx = hIdx + 1;
  }
  // Pasar de la entrada más reciente devuelve el borrador, nunca ''.
  input.value = hIdx === historial.length ? (borrador ?? '') : historial[hIdx];
  if (hIdx === historial.length) borrador = null;
  sincronizar();
  return true;
}

/** Escape: cierra la lista y deja lo que la persona había escrito. */
function accionEscape() {
  // Cerrar la lista deja en el campo lo que la persona había escrito, no la
  // opción que las flechas tuvieran marcada.
  if (lv && lvSel >= 0 && !componiendo) {
    input.value = lvEscrito;
    sincronizar();
  }
  cerrarListView();
}

input.addEventListener('input', () => {
  // Teclear de nuevo abandona el recorrido del historial: el borrador ya no es
  // el que se guardó.
  borrador = null;
  hIdx = historial.length;
  sincronizar();
  const v = input.value.trim();
  if (!v) return cerrarListView();
  abrirListView(completables().filter((c) => c.startsWith(v) && c !== v));
});

input.addEventListener('keydown', (ev) => {
  // Mientras un teclado compone (predicción, IME), Enter confirma la palabra y
  // no es «ejecutar»; el código 229 es como lo reportan los navegadores que no
  // llenan isComposing.
  if (ev.isComposing || ev.keyCode === 229) return;
  if (ev.key === 'Enter') {
    ev.preventDefault();
    run();
    return;
  }

  if (ev.key === 'Tab') {
    // Shift+Tab nunca completa: siempre sale hacia atrás. Con el input vacío
    // tampoco hay nada que completar, así que Tab se comporta como Tab normal
    // y deja salir el foco hacia los enlaces de la página.
    if (ev.shiftKey || !input.value.trim()) return;
    ev.preventDefault();
    accionTab();
    return;
  }

  if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
    if (accionFlecha(ev.key === 'ArrowUp' ? -1 : 1)) ev.preventDefault();
    return;
  }

  if (ev.key === 'Escape') accionEscape();
});

function prefijoComun(xs: string[]): string {
  if (!xs.length) return '';
  let p = xs[0];
  for (const x of xs) {
    while (!x.startsWith(p)) p = p.slice(0, -1);
  }
  return p;
}

// ── Barra de teclas (teléfono) ─────────────────────────────────────────────
// Lo que Termux y Moshi hacen sobre el teclado: las teclas que un teléfono no
// tiene (Tab, ↑, ↓, Esc) y, aparte, comandos que se tocan, porque escribir en
// una pantalla pequeña es lo último que debería hacer falta para leer este
// sitio. Solo existe en táctil (ver el `if (TOUCH)` del arranque): en escritorio
// ni siquiera está en el DOM.

/** Ejecuta un comando como si se hubiera escrito, sin abrir el teclado. */
function ejecutarRapido(cmd: string) {
  // Escribir y ejecutar a la vez pisaría la composición en curso.
  if (componiendo) return;
  input.value = cmd;
  sincronizar();
  run();
}

/** Tab con el campo vacío no completa nada: aquí enseña lo que hay, que es lo que Tab promete. */
function sugerirComandos() {
  const nombres = new Set(completables().filter((c) => !c.includes(' ')));
  abrirListView([...nombres]);
}

function montarBarra() {
  const shell = document.querySelector('.shell');
  if (!shell) return;

  const barra = el('div', 'teclas');
  barra.setAttribute('role', 'toolbar');
  barra.setAttribute('aria-label', T.barraTeclas);

  const boton = (cls: string, texto: string, etiqueta: string, alTocar: () => void) => {
    const b = el('button', 'tecla ' + cls, texto);
    b.type = 'button';
    b.setAttribute('aria-label', etiqueta);
    // click y no pointerup: así también responde a Enter/Espacio con el foco
    // en el botón (quien usa un teclado externo o un lector de pantalla).
    b.addEventListener('click', alTocar);
    return b;
  };

  const fijas = el('div', 'teclas-fijas');
  fijas.append(
    boton('tecla-fija', 'tab', T.teclaTab, () => {
      if (!accionTab() && !input.value.trim()) sugerirComandos();
    }),
    boton('tecla-fija', '↑', T.teclaArriba, () => void accionFlecha(-1)),
    boton('tecla-fija', '↓', T.teclaAbajo, () => void accionFlecha(1)),
    boton('tecla-fija', 'esc', T.teclaEsc, () => accionEscape()),
    // Sin teclado abierto no hay otro Enter: recuperar un comando con ↑ y no
    // poder ejecutarlo sería una tecla a medias.
    boton('tecla-fija', '↵', T.teclaEjecutar, () => run()),
  );

  // Las secciones salen de la barra lateral (SECCIONES), no de una lista
  // escrita aquí: si el sitio gana o pierde una, los comandos la siguen. El
  // enlace de la marca apunta a «/», que se lee como la sección vacía: no es
  // una sección, es el inicio (`c` ya lleva ahí).
  const comandos = ['ls', ...SECCIONES.filter(Boolean).map((s) => 'cd ' + s), 'whoami', 'help', 'c'];
  const cmds = el('div', 'teclas-cmds');
  for (const c of comandos) {
    cmds.append(boton('tecla-cmd', c, llenar(T.ejecutar, c), () => ejecutarRapido(c)));
  }
  barra.append(fijas, cmds);

  // Tocar una tecla no debe quitarle el foco al campo: sin esto el teclado se
  // cierra y vuelve a abrirse con cada toque. pointerdown cubre el táctil y el
  // lápiz; mousedown, los navegadores que aún generan el evento de ratón.
  const noRobarFoco = (ev: Event) => {
    if (ev.target instanceof Element && ev.target.closest('button')) ev.preventDefault();
  };
  barra.addEventListener('pointerdown', noRobarFoco);
  barra.addEventListener('mousedown', noRobarFoco);

  // Entre el contenido y la statusline: abajo del todo, pegada al teclado.
  shell.after(barra);
}

// ── Clics ──────────────────────────────────────────────────────────────────

document.addEventListener('click', (ev) => {
  const t = ev.target;
  if (!(t instanceof Element)) return;

  // Un enlace interno a una sección se navega sin recargar. El resto —clic del
  // medio, otra pestaña, enlaces externos— sigue su camino normal.
  const a = t.closest('a');
  if (a) {
    const mouse = ev as MouseEvent;
    if (mouse.metaKey || mouse.ctrlKey || mouse.shiftKey || mouse.button !== 0) return;
    // El selector de idioma lleva a otro árbol de URLs: carga normal.
    if (a.closest('.sidebar-idioma')) return;
    const destino = slugDeHref(a.getAttribute('href') ?? '');
    if (destino !== null && SECCIONES.includes(destino) && indice) {
      ev.preventDefault();
      escribirComando('cd ' + destino);
      navegar(destino);
      prompt();
    }
    return;
  }

  // Las marcas (★ destacado, ✚ salud) muestran su nota al enfocarse: en
  // pantallas táctiles no hay hover, y si el toque navegara al proyecto la
  // nota nunca se vería.
  if (t.closest('.marca')) return;

  const panel = t.closest<HTMLElement>('.panel[data-go]');
  if (panel && !getSelection()?.toString()) {
    const destino = panel.dataset.go;
    if (destino) location.href = destino;
    return;
  }

  const l = t.closest('.inputline');
  if (!l) {
    if (!TOUCH && !getSelection()?.toString() && t.closest('#term')) input.focus();
    return;
  }
  l.classList.add('typing');
  input.focus();
  setTimeout(
    () => l.scrollIntoView({ block: 'end', behavior: reducido.matches ? 'auto' : 'smooth' }),
    320,
  );
});

/** Deja el comando escrito en el prompt vivo, como si se hubiera tecleado. */
function escribirComando(cmd: string) {
  if (!live) return;
  live.node.querySelector('.caret')?.remove();
  live.node.querySelector('.tap-hint')?.remove();
  live.node.classList.remove('vivo', 'actual');
  live.typed.textContent = cmd;
  live = null;
  recordar(cmd);
}

// ── Teclado global ─────────────────────────────────────────────────────────

document.addEventListener('keydown', (ev) => {
  if (!ev.altKey || ev.ctrlKey || ev.metaKey) return;
  const i = Number(ev.key) - 1;
  if (i >= 0 && i < SECCIONES.length) {
    ev.preventDefault();
    escribirComando('cd ' + SECCIONES[i]);
    navegar(SECCIONES[i]);
    prompt();
  }
});

// Las teclas del final de un artículo salen del propio HTML: cada salida lleva
// su <kbd> escrito. Declarar la tecla en el botón y otra vez acá es cómo dejan
// de coincidir.
const salidas = new Map<string, string>();
document.querySelectorAll('.eof-acts a').forEach((a) => {
  const k = a.querySelector('kbd');
  const href = a.getAttribute('href');
  if (k?.textContent && href) salidas.set(k.textContent.trim().toLowerCase(), href);
});

if (salidas.size) {
  document.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    // Si hay algo escrito en el prompt, la tecla es parte del comando.
    if (input.value !== '') return;
    const href = salidas.get(ev.key.toLowerCase());
    if (!href) return;
    ev.preventDefault();
    location.href = href;
  });
}

// ── Atrás y adelante ───────────────────────────────────────────────────────
// Sin esto, el botón «atrás» del navegador saldría del sitio después de
// navegar sin recargar: es la queja clásica contra este tipo de páginas.

addEventListener('popstate', (ev) => {
  const estado = ev.state as { seccion?: string } | null;
  const destino = estado?.seccion ?? rutaActual();
  if (destino !== null) navegar(destino, false);
  else location.reload();
});

/** La sección de la URL actual, o null si es una página que no renderizamos. */
function rutaActual(): string | null {
  let ruta = location.pathname;
  if (BASE) {
    if (ruta !== BASE && !ruta.startsWith(BASE + '/')) return null;
    ruta = ruta.slice(BASE.length);
  }
  const p = ruta.replace(/^\/+|\/+$/g, '');
  if (p === '') return '';
  return SECCIONES.includes(p) ? p : null;
}

// El estado inicial también entra al historial: sin él, el primer «atrás»
// después de navegar no tendría a dónde volver.
history.replaceState({ seccion: aqui }, '', location.pathname);

// ── Viewport ───────────────────────────────────────────────────────────────
// Solo cuando el teclado achica de verdad: aplicado siempre rompe el layout,
// porque fuera de ese caso el alto reportado no es el del marco.

if (window.visualViewport) {
  const vv = window.visualViewport;
  const ajustar = () => {
    const hueco = window.innerHeight - vv.height;
    const abierto = hueco > 120;
    document.documentElement.style.setProperty('--vh', abierto ? vv.height + 'px' : '100dvh');
    // Con el teclado arriba, la barra de teclas tiene que quedar justo sobre él:
    // terminal.css esconde entonces la statusline y el pie (:root.teclado), que
    // de otro modo se interpondrían. Solo en táctil: en escritorio un hueco así
    // es zoom o una ventana a medias, no un teclado.
    raiz.classList.toggle('teclado', TOUCH && abierto);
  };
  vv.addEventListener('resize', ajustar);
  ajustar();
}

// ── Reloj ──────────────────────────────────────────────────────────────────

const reloj = () => {
  const d = new Date();
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};

if (stClock) {
  const tic = () => (stClock.textContent = reloj());
  tic();
  setInterval(tic, 20000);
}

// ── Arranque ───────────────────────────────────────────────────────────────

if (TOUCH) montarBarra();
prompt();
arrancarAnimado();
entrarPagina();

// De acá en adelante cada salida es consecuencia de algo que alguien hizo, así
// que sí corresponde llevarlo a verla.
arrancando = false;

// El índice llega después del primer pintado: la página ya es legible sin él y
// solo hace falta cuando alguien navega o completa con Tab.
fetch(BASE + '/indice.json')
  .then((r) => (r.ok ? (r.json() as Promise<Indice>) : null))
  .then((datos) => {
    indice = datos;
    if (datos?.ui?.terminal) T = datos.ui.terminal;
  })
  .catch(() => {
    // Sin índice la terminal sigue funcionando: cada comando cae a una
    // navegación normal y el servidor renderiza igual.
    indice = null;
  });
