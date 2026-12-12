/* Verifica el sitio compilado. Cada comprobación existe por un fallo real, y
 * todos fallaban en silencio. El detalle, en el README.
 *
 * Regla: ninguna comprobación nombra contenido concreto — un título, un
 * nombre de proyecto, un usuario, una tecnología, un slug de entrada, una
 * fecha, un conteo de entradas. El contenido lo edita un CMS (Sveltia, en
 * /admin) que commitea directo a `main`, y Cloudflare construye esa misma
 * rama: un cambio legítimo de contenido (renombrar un proyecto, agregar el
 * cuerpo de una publicación, quitar una tecnología, cambiar el nombre del
 * dueño del sitio) no puede romper el build. Todo se deriva en su lugar de
 * `src/content/*.md`, de `src/content/perfil.yaml` o de lo que el propio
 * build ya generó en `dist/` — nunca de un literal escrito a mano. Las
 * excepciones son explícitas y llevan su propio comentario: los slugs de
 * sección (vienen de `SECCIONES` en `src/lib/content.ts`, que es código, no
 * contenido del CMS) y algún dato de infraestructura fija (el repositorio
 * que declara `config.yml`, que tampoco lo edita el CMS). */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { parse as parseYaml } from 'yaml';

const DIST = 'dist';
let fails = 0;

const check = (name, cond, detail = '') => {
  if (cond) {
    console.log('  ok    ' + name);
  } else {
    fails++;
    console.log('  FALLA ' + name + (detail ? ' — ' + detail : ''));
  }
};

// Una comprobación que necesita dos entradas hermanas (anterior/siguiente) no
// tiene nada que probar con menos de dos: en vez de fallar por falta de
// contenido o pasar en silencio, queda explícita en la salida como omitida.
const skip = (name, motivo) => console.log('  ok    ' + name + ' — omitida: ' + motivo);

if (!existsSync(DIST)) {
  console.error('No hay dist/. Ejecute `npm run build` primero.');
  process.exit(1);
}

// El sitio tiene páginas de artículo y de tecnología que ninguna comprobación
// anterior recorría: pasaban por no estar en la lista, no por estar bien.
function listarHtml(dir) {
  let out = [];
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) out = out.concat(listarHtml(ruta));
    else if (nombre.endsWith('.html')) out.push(ruta);
  }
  return out;
}
// El panel de administración (Sveltia CMS) no es una página del sitio: no
// lleva sidebar, ni h1 de artículo, ni skip link, no entra al sitemap y su
// propio noindex es intencional en vez de una regresión. Se excluye aquí, una
// sola vez, de las comprobaciones pensadas para las páginas del sitio; sus
// propias comprobaciones viven en la sección «Panel de administración (CMS)»
// más abajo.
const ADMIN_HTML = join(DIST, 'admin', 'index.html');
const paginasHtml = listarHtml(DIST).filter((r) => r !== ADMIN_HTML);

const html = readFileSync(join(DIST, 'index.html'), 'utf8');

// ── Contenido fuente, leído una sola vez ────────────────────────────────────
// Lo que sigue relee las mismas fuentes que el sitio (src/content/*.md y
// perfil.yaml) para derivar lo que antes estaba escrito a mano. No es un
// duplicado de src/lib/content.ts: ese módulo importa `astro:content`, que
// solo existe dentro de Astro, así que aquí se reproduce la misma lectura con
// `fs` — igual que ya hacía el resto del archivo con content.config.ts y con
// el propio perfil.yaml.
function leerFrontmatter(ruta) {
  const texto = readFileSync(ruta, 'utf8');
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: '' };
  return { data: parseYaml(m[1]) ?? {}, body: (m[2] ?? '').trim() };
}
function listarColeccionMd(dir) {
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.md'))
        .map((f) => {
          const { data, body } = leerFrontmatter(join(dir, f));
          return { id: f.replace(/\.md$/, ''), data, body };
        })
    : [];
}
const tieneCuerpoFuente = (entrada) => entrada.body.length > 0;

// Mismo orden que getProyectos()/getPublicaciones() en src/lib/content.ts:
// más reciente primero, sin contar los borradores.
const proyectosSrc = listarColeccionMd('src/content/proyectos')
  .filter((p) => !p.data.borrador)
  .sort((a, b) => String(b.data.fecha ?? '').localeCompare(String(a.data.fecha ?? '')));
// Mismo orden que ordenDeLista() en src/lib/content.ts: el de la lista de
// proyectos y el de la navegación j/k. Primero los destacados, después los de
// salud y al final el resto; dentro de cada grupo, el orden por fecha de
// arriba (sort es estable).
const esSaludFuente = (p) => p.data.area === 'salud';
const esDestacadoFuente = (p) => p.data.destacado === true;
const grupoFuente = (p) => (esDestacadoFuente(p) ? 2 : esSaludFuente(p) ? 1 : 0);
const proyectosEnLista = [...proyectosSrc].sort((a, b) => grupoFuente(b) - grupoFuente(a));
const publicacionesSrc = listarColeccionMd('src/content/publicaciones')
  .filter((p) => !p.data.borrador)
  .sort((a, b) => Number(b.data.anio ?? 0) - Number(a.data.anio ?? 0));
const aportesSrc = listarColeccionMd('src/content/aportes').filter((a) => !a.data.borrador);

// Mismo orden que getExperiencia(): sin fecha de fin primero (sigue vigente),
// luego por fecha de inicio descendente. Una entrada que solo enlaza a un
// proyecto (`proyectos:`) no declara su propio stack — igual que en getStack().
const experienciaSrc = listarColeccionMd('src/content/experiencia').sort((a, b) => {
  if (!a.data.fin && b.data.fin) return -1;
  if (a.data.fin && !b.data.fin) return 1;
  return String(b.data.inicio ?? '').localeCompare(String(a.data.inicio ?? ''));
});
const experienciaConStack = experienciaSrc.find(
  (e) => !(e.data.proyectos ?? []).length && Array.isArray(e.data.st) && e.data.st.length > 0,
);

const perfilYamlData = parseYaml(readFileSync('src/content/perfil.yaml', 'utf8'))?.perfil ?? {};
const nombreEsperado = perfilYamlData.nombre ?? '';
const githubEsperado = perfilYamlData.github ?? '';

// El slug de sección es código (SECCIONES en src/lib/content.ts), no algo que
// edite el CMS: se relee del fuente en vez de retipearlo, para que agregar o
// quitar una sección no desalinee estas comprobaciones en silencio.
function leerSlugsDeSecciones() {
  const src = readFileSync('src/lib/content.ts', 'utf8');
  const inicio = src.indexOf('export const SECCIONES');
  const fin = src.indexOf('\n];', inicio);
  if (inicio === -1 || fin === -1) return [];
  return [...src.slice(inicio, fin).matchAll(/slug:\s*'([^']+)'/g)].map((m) => m[1]);
}
const SECCIONES_SLUGS = leerSlugsDeSecciones();

console.log('\nDocumento');
check('doctype', html.trimStart().toLowerCase().startsWith('<!doctype html>'));
check('lang declarado', /<html[^>]+lang="es"/.test(html));
check('charset utf-8', /<meta\s+charset="utf-8"/i.test(html));
check('viewport', /name="viewport"[^>]*width=device-width/.test(html));
check('title no vacío', /<title>[^<]{10,}<\/title>/.test(html));
check('description', /name="description"[^>]*content="[^"]{40,}"/.test(html));
check('canonical absoluta', /rel="canonical"[^>]*href="https:\/\//.test(html));
check('open graph', /property="og:title"/.test(html));
check('autor', /name="author"/.test(html));

const h1s = html.match(/<h1[\s\S]*?<\/h1>/g) || [];
check('exactamente un h1', h1s.length === 1, h1s.length + ' encontrados');
const h1txt = (h1s[0] || '').replace(/<[^>]+>/g, '');
// Astro recorta el espacio al final de línea: un salto junto a una etiqueta
// pega las palabras. Se lee bien en el código y se ve mal en pantalla.
const h1limpio = h1txt.replace(/\s+/g, ' ').trim();
check(
  'h1 con el nombre completo',
  nombreEsperado.length > 0 && h1limpio.includes(nombreEsperado),
  `"${h1limpio}" ≠ contiene "${nombreEsperado || '(perfil.yaml sin nombre)'}"`,
);
// Se ata a la forma del fallo y no al texto: una minúscula seguida de mayúscula
// o de un paréntesis es una palabra pegada. Atarlo a una frase concreta lo
// convierte en una prueba que hay que reescribir cada vez que cambia la copia.
const pegadas = h1limpio.match(/[a-záéíóúñ][A-ZÁÉÍÓÚÑ(]/g) || [];
check('h1 sin palabras pegadas', pegadas.length === 0, pegadas.join(', '));
check('theme-color', /name="theme-color"/.test(html));

// El favicon y el logo son dibujos de píxeles: se sostienen en que cada bloque
// caiga en un píxel entero y en no usar más color que los tres de la paleta. Un
// degradado o media unidad fuera de la rejilla se ve como un borde sucio justo
// al tamaño en que el favicon se mira, 16 px. Probado en el navegador el
// 2026-09-17: el logo completo NO sobrevive a 16 px —el marco se corta y «JB»
// se empasta—, así que el favicon lleva solo el prompt.
const COLORES_MARCA = ['#06080F', '#B7CC85', '#E0C15A'];
// El lado ya no se fija a un número: el favicon salió del propio logo, así que
// su rejilla es la del recorte. Lo que importa es que sea cuadrada y entera —una
// rejilla a medias saca los bloques de los píxeles y ensucia los bordes.
for (const archivo of ['favicon.svg', 'logo.svg']) {
  const svg = existsSync(join(DIST, archivo)) ? readFileSync(join(DIST, archivo), 'utf8') : '';
  check(`${archivo} servido`, svg !== '');
  if (svg === '') continue;
  const vb = (svg.match(/viewBox="0 0 (\d+) (\d+)"/) || []).slice(1).map(Number);
  check(
    `${archivo} dibuja sobre una rejilla cuadrada y entera`,
    vb.length === 2 && vb[0] === vb[1] && vb[0] > 0,
    (svg.match(/viewBox="[^"]*"/) || ['sin viewBox'])[0],
  );
  const colores = [...new Set([...svg.matchAll(/#[0-9a-fA-F]{3,6}/g)].map((m) => m[0].toUpperCase()))];
  check(
    `${archivo} usa solo los tres colores de la marca`,
    colores.every((c) => COLORES_MARCA.includes(c)),
    colores.join(', '),
  );
  // Un favicon que pide otro archivo no se pinta en una pestaña: el navegador
  // no resuelve referencias externas ahí. Tampoco hay degradados, que a 16 px
  // se convierten en barro.
  check(
    `${archivo} no depende de nada externo ni usa degradados`,
    !/<image|xlink:href|url\(|Gradient/i.test(svg),
  );
  check(
    `${archivo} pinta con bordes duros, sin suavizado`,
    /shape-rendering="crispEdges"/.test(svg),
    'sin crispEdges el navegador interpola los bloques y los bordes salen sucios',
  );
}

// Los navegadores guardan el favicon en una caché propia que no se refresca ni
// con recarga forzada: quien ya visitó el sitio seguía viendo el anterior. La
// versión en la URL es lo único que los obliga a pedirlo de nuevo.
check(
  'el favicon se declara con versión en la URL',
  paginasHtml.every((r) => /rel="icon" href="\/favicon\.svg\?v=\d+"/.test(readFileSync(r, 'utf8'))),
  'sin ?v= un favicon nuevo no llega a quien ya tenía el viejo en caché',
);

// Los medios se sirven con una hora de caché, no para siempre: el panel los
// reemplaza con el mismo nombre, y una respuesta cacheada sin límite deja
// servido el archivo viejo —o sus cabeceras viejas— hasta que alguien purgue a
// mano. Pasó con la política del PDF el 2026-09-17.
const headersMedios = readFileSync('public/_headers', 'utf8');
check(
  'los medios declaran un límite de caché',
  /\/media\/\*[\s\S]*?Cache-Control: public, max-age=3600/.test(headersMedios),
  'sin límite, un archivo reemplazado desde el panel queda servido viejo',
);

// El navegador pide /favicon.ico por su cuenta cuando una página no declara
// icono —el panel no lo declara—, y eso daba 404 en producción. Se sirve uno de
// 32 px generado del mismo vector: 0.3 KB, contra los 264 KB que pesa el .ico
// que exporta una herramienta de diseño con una sola imagen de 256 px.
check('favicon.ico servido para quien lo pide por su cuenta', existsSync(join(DIST, 'favicon.ico')));
const pesoIco = existsSync(join(DIST, 'favicon.ico')) ? statSync(join(DIST, 'favicon.ico')).size : 0;
check('el favicon.ico pesa menos de 10 KB', pesoIco > 0 && pesoIco < 10 * 1024, `${(pesoIco / 1024).toFixed(1)} KB`);

// iOS ignora el favicon SVG y usa este PNG para el icono de la pantalla de
// inicio. Sin declararlo, recorta una captura de la página.
check('apple-touch-icon servido', existsSync(join(DIST, 'apple-touch-icon.png')));
check(
  'todas las páginas declaran el apple-touch-icon',
  paginasHtml.every((r) => /rel="apple-touch-icon"/.test(readFileSync(r, 'utf8'))),
);

console.log('\nDominio');
// Un solo dominio en canónica, robots y sitemap. Si no coinciden, el buscador
// le acredita el contenido a otro sitio y la vista previa al compartir apunta
// donde no debe. Falla en silencio: la página se ve perfecta.
const dominio = (t) => (t.match(/https:\/\/[a-z0-9.-]+/i) || [''])[0];
const canon = dominio(html.match(/rel="canonical"[^>]*href="([^"]+)"/)?.[1] || '');
const robots = existsSync(join(DIST, 'robots.txt'))
  ? dominio(readFileSync(join(DIST, 'robots.txt'), 'utf8').match(/Sitemap:\s*(\S+)/)?.[1] || '')
  : '';
const sitemapPath = join(DIST, 'sitemap-index.xml');
check('sitemap generado', existsSync(sitemapPath), 'robots.txt lo anuncia; tiene que existir');
const mapa = existsSync(sitemapPath) ? dominio(readFileSync(sitemapPath, 'utf8')) : '';
check('canónica, robots y sitemap en el mismo dominio', canon && canon === robots && canon === mapa, [
  'canónica ' + (canon || '—'),
  'robots ' + (robots || '—'),
  'sitemap ' + (mapa || '—'),
].join(' · '));

// Con build.format 'file' la URL de cada página termina en .html, pero
// Cloudflare Pages responde a esa ruta con un 308 hacia la versión sin
// extensión, que es la que lista el sitemap. Una canónica con .html le da al
// buscador tres URL para el mismo documento: la declarada, la redirigida y la
// del mapa. Cada página indexable debe declarar exactamente la URL del sitemap.
const sinBarraFinal = (u) => u.replace(/\/$/, '');
const urlsMapa = new Set(
  readdirSync(DIST)
    .filter((n) => /^sitemap-\d+\.xml$/.test(n))
    .flatMap((n) => [...readFileSync(join(DIST, n), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => sinBarraFinal(m[1]))),
);
const canonicasMal = [];
let canonicasRevisadas = 0;
for (const ruta of paginasHtml) {
  const nombre = relative(DIST, ruta).replace(/\\/g, '/');
  if (nombre === '404.html') continue;
  const contenido = readFileSync(ruta, 'utf8');
  const canonica = contenido.match(/rel="canonical"[^>]*href="([^"]+)"/)?.[1] || '';
  const ogUrl = contenido.match(/property="og:url"[^>]*content="([^"]+)"/)?.[1] || '';
  canonicasRevisadas++;
  if (!urlsMapa.has(sinBarraFinal(canonica)) || ogUrl !== canonica) {
    canonicasMal.push(`${nombre} → ${canonica || '—'}${ogUrl !== canonica ? ` (og:url ${ogUrl || '—'})` : ''}`);
  }
}
// La página 404 se sirve en cualquier ruta inexistente: una canónica ahí le
// propone al buscador una URL (/404) que no existe como documento. No declara
// canónica ni og:url y pide no indexarse.
const html404 = existsSync(join(DIST, '404.html')) ? readFileSync(join(DIST, '404.html'), 'utf8') : '';
check(
  '404 sin canónica y con noindex',
  html404 !== '' &&
    !/rel="canonical"/.test(html404) &&
    !/property="og:url"/.test(html404) &&
    /<meta\s+name="robots"\s+content="noindex"/.test(html404),
);
check(
  'solo la 404 pide noindex',
  paginasHtml.every((r) => relative(DIST, r).replace(/\\/g, '/') === '404.html' || !/name="robots"[^>]*noindex/.test(readFileSync(r, 'utf8'))),
);

check(
  'canónica y og:url de cada página coinciden con el sitemap',
  urlsMapa.size > 0 && canonicasRevisadas === urlsMapa.size && canonicasMal.length === 0,
  canonicasMal.length ? canonicasMal.join(' · ') : `${canonicasRevisadas} páginas, ${urlsMapa.size} en el sitemap`,
);

console.log('\nTipografía');
// Área de Uso Privado: sin la fuente empaquetada es un cuadrado vacío.
check('cerebro U+EE9C presente', html.includes(''));
// Las fuentes se sirven desde /_astro/ con el hash del contenido en el nombre.
// Con un nombre fijo y caché `immutable`, un navegador que ya la tenía nunca
// veía los glifos agregados después: los iconos del stack quedaban vacíos.
const fuentesServidas = readdirSync(join(DIST, '_astro')).filter((f) => /^jb-(Regular|Bold)\.[\w-]+\.woff2$/.test(f));
check('fuente Regular servida con hash', fuentesServidas.some((f) => f.startsWith('jb-Regular.')));
check('fuente Bold servida con hash', fuentesServidas.some((f) => f.startsWith('jb-Bold.')));
check(
  'ninguna fuente con nombre fijo',
  !existsSync(join(DIST, 'fonts')) || !readdirSync(join(DIST, 'fonts')).some((f) => f.endsWith('.woff2')),
  'una fuente sin hash queda cacheada para siempre con glifos viejos',
);
const preloadFuente = html.match(/<link[^>]*rel="preload"[^>]*href="\/_astro\/(jb-Regular\.[\w-]+\.woff2)"[^>]*>/);
check('preload de la fuente', Boolean(preloadFuente) && fuentesServidas.includes(preloadFuente[1]));
check(
  'preload con crossorigin',
  Boolean(preloadFuente) && preloadFuente[0].includes('crossorigin'),
  'sin crossorigin el navegador descarta la precarga y descarga dos veces',
);

console.log('\nBanner');
// Los espacios finales son parte del dibujo y los editores los borran.
const banner = readFileSync('src/data/banner.txt', 'utf8').replace(/\n+$/, '').split('\n');
const anchos = new Set(banner.map((r) => r.length));
check('banner alineado', anchos.size === 1, 'anchos distintos: ' + [...anchos].join(', '));
// La foto reemplaza al banner en el bloque de arranque cuando perfil.yaml
// trae `foto` (ver Terminal.astro); sin ella, el propio componente cae al
// banner y esta comprobación sigue teniendo sentido tal como estaba.
const fotoYaml = perfilYamlData.foto;
if (fotoYaml && fotoYaml.src) {
  skip('banner en el HTML', 'perfil.yaml trae foto: el arranque muestra la foto en vez del banner ASCII');
} else {
  check('banner en el HTML', html.includes('█'));
}

// La marca de la barra lateral, desde que la foto ocupa el bloque de arranque:
// es el único lugar donde queda el nombre dibujado, así que se comprueba que
// esté, que quepa y que no se lea dos veces. El ancho de la barra son 24ch
// (src/styles/sidebar.css) menos su relleno a los lados, y el dibujo se pinta
// a --text-xs (0.8em): el presupuesto es (24 - 2) / 0.8 ≈ 27 columnas. Por
// encima, el dibujo se corta o fuerza una barra de desplazamiento. La medida
// de verdad la da el navegador; esto solo ataja el desborde evidente.
const hayMarca = existsSync('src/data/marca.txt');
check('existe el dibujo de la marca', hayMarca, 'falta src/data/marca.txt');
const marca = hayMarca ? readFileSync('src/data/marca.txt', 'utf8').replace(/\n+$/, '').split('\n') : [''];
const anchosMarca = new Set(marca.map((r) => r.length));
const marcaHtml = (html.match(/<a[^>]*class="sidebar-marca"[\s\S]*?<\/a>/) || [])[0] || '';
// Sin el archivo estas tres no pueden afirmar nada: un dibujo vacío tiene
// todas sus filas del mismo ancho, cabe en cualquier barra y está contenido
// en cualquier HTML. Sin esta guarda daban verde justo cuando falta.
if (!hayMarca) {
  skip('marca alineada', 'no hay src/data/marca.txt que medir');
  skip('la marca cabe en la barra lateral', 'no hay src/data/marca.txt que medir');
  skip('la barra lateral dibuja la marca', 'no hay src/data/marca.txt que buscar en el HTML');
} else {
  check('marca alineada', anchosMarca.size === 1, 'anchos distintos: ' + [...anchosMarca].join(', '));
  check(
    'la marca cabe en la barra lateral',
    [...anchosMarca][0] <= 27,
    `${[...anchosMarca][0]} columnas; el presupuesto es 27`,
  );
  check('la barra lateral dibuja la marca', marcaHtml.includes(marca[marca.length - 1]), marcaHtml.slice(0, 80));
}
// El dibujo no es texto: sin aria-hidden un lector de pantalla leería las
// filas de bloques carácter por carácter, y sin nombre accesible el enlace
// quedaría anunciado como «enlace» y nada más.
check('el dibujo de la marca queda oculto al lector de pantalla', /<pre[^>]*aria-hidden="true"/.test(marcaHtml));
check('el enlace de la marca conserva su nombre accesible', /aria-label="[^"]+"/.test(marcaHtml));
// letter-spacing hereda de .sidebar-marca (--tracking-wide) y separaría las
// columnas del dibujo, que dejarían de formar las letras.
check(
  'el dibujo de la marca no arrastra letter-spacing',
  /\.sidebar-marca-dibujo[^{]*\{[^}]*letter-spacing:\s*normal/.test(readFileSync('src/styles/sidebar.css', 'utf8')),
);

console.log('\nCSS');
const cssFiles = existsSync(join(DIST, '_astro'))
  ? readdirSync(join(DIST, '_astro')).filter((f) => f.endsWith('.css'))
  : [];
const css =
  cssFiles.map((f) => readFileSync(join(DIST, '_astro', f), 'utf8')).join('\n') +
  (html.match(/<style>[\s\S]*?<\/style>/g) || []).join('\n');
// CSS no avisa de una variable inexistente: hereda en silencio.
const usadas = new Set([...css.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
const definidas = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
const fantasma = [...usadas].filter((v) => !definidas.has(v));
check('sin variables fantasma', fantasma.length === 0, fantasma.join(', '));

console.log('\nFoto de perfil (bloque de arranque)');
// Mismo criterio que arriba: sin `foto` en perfil.yaml, el arranque cae al
// banner y estas comprobaciones no tienen nada que probar — quedan omitidas,
// no en rojo ni en verde por accidente.
//
// El tamaño real se lee del propio JPEG (marcador SOF) en vez de confiar en
// el width/height que puso el HTML: comparar el HTML contra sí mismo no
// probaría nada.
function tamanoJpeg(ruta) {
  // Acepta la ruta o el búfer ya leído: la comprobación de imágenes del cuerpo
  // pasa el búfer, la de la foto de perfil pasa la ruta.
  const buf = Buffer.isBuffer(ruta) ? ruta : readFileSync(ruta);
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    const marcador = buf[i + 1];
    if (marcador === 0xd8 || marcador === 0xd9) {
      i += 2;
      continue;
    }
    if (marcador >= 0xd0 && marcador <= 0xd7) {
      i += 2;
      continue;
    }
    const largo = buf.readUInt16BE(i + 2);
    const esSOF =
      (marcador >= 0xc0 && marcador <= 0xc3) ||
      (marcador >= 0xc5 && marcador <= 0xc7) ||
      (marcador >= 0xc9 && marcador <= 0xcb) ||
      (marcador >= 0xcd && marcador <= 0xcf);
    if (esSOF) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + largo;
  }
  return null;
}

const NOMBRES_CHECK_FOTO = [
  'la home trae exactamente una <img>',
  'el alt de la foto no está vacío',
  'width y height están presentes, son numéricos y coinciden (foto cuadrada)',
  'el archivo de la foto existe en dist/',
  'la foto pesa menos de 200 KB',
  'la ruta de la foto en el HTML coincide con perfil.yaml',
  'width/height del HTML coinciden con el tamaño real del archivo',
  'el CSS de .foto no fija width (solo max-width): nunca se agranda más allá de su tamaño real',
];
if (!fotoYaml || !fotoYaml.src) {
  for (const nombre of NOMBRES_CHECK_FOTO) skip(nombre, 'perfil.yaml no trae foto: el arranque usa el banner ASCII');
} else {
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  check('la home trae exactamente una <img>', imgs.length === 1, `${imgs.length} encontradas`);
  const imgTag = imgs[0] || '';
  const altHome = (imgTag.match(/\salt="([^"]*)"/) || [])[1] ?? '';
  const widthHome = Number((imgTag.match(/\swidth="(\d+)"/) || [])[1] ?? NaN);
  const heightHome = Number((imgTag.match(/\sheight="(\d+)"/) || [])[1] ?? NaN);
  check('el alt de la foto no está vacío', altHome.trim().length > 0);
  check(
    'width y height están presentes, son numéricos y coinciden (foto cuadrada)',
    Number.isFinite(widthHome) && Number.isFinite(heightHome) && widthHome === heightHome,
    `width="${widthHome}" height="${heightHome}"`,
  );

  const fotoDistPath = join(DIST, fotoYaml.src.replace(/^\//, ''));
  const fotoExiste = existsSync(fotoDistPath);
  check('el archivo de la foto existe en dist/', fotoExiste, fotoDistPath);
  const pesoFoto = fotoExiste ? statSync(fotoDistPath).size : Infinity;
  check(
    'la foto pesa menos de 200 KB',
    pesoFoto < 200 * 1024,
    Number.isFinite(pesoFoto) ? (pesoFoto / 1024).toFixed(1) + ' KB' : 'no existe',
  );

  const srcHome = (imgTag.match(/\ssrc="([^"]*)"/) || [])[1] ?? '';
  check(
    'la ruta de la foto en el HTML coincide con perfil.yaml',
    srcHome === fotoYaml.src,
    `html "${srcHome}" ≠ yaml "${fotoYaml.src}"`,
  );

  const tamReal = fotoExiste ? tamanoJpeg(fotoDistPath) : null;
  check(
    'width/height del HTML coinciden con el tamaño real del archivo',
    !!tamReal && widthHome === tamReal.width && heightHome === tamReal.height,
    tamReal
      ? `html ${widthHome}x${heightHome} ≠ archivo ${tamReal.width}x${tamReal.height}`
      : 'no se pudo leer el marcador SOF del JPEG',
  );

  // La CSP del sitio no admite atributos style= ni <style> en línea (ver
  // Terminal.astro), así que el tope no puede llevar el ancho real inyectado:
  // en vez de eso, la regla evita `width` y solo declara `max-width` en ch —
  // sin `width` propio, el navegador usa el tamaño intrínseco (los atributos
  // width/height ya comprobados arriba) como ancho por defecto, y max-width
  // únicamente puede achicarlo, nunca agrandarlo.
  // Astro añade [data-astro-cid-...] al selector con alcance de componente, y
  // el CSS de producción sale minificado: la búsqueda tolera ambas cosas.
  const reglaFoto = (css.match(/\.foto(?:\[[^\]]*\])?\s*\{[^}]*\}/) || [''])[0];
  const maxWidthCh = /max-width\s*:\s*[\d.]+ch/.test(reglaFoto);
  // Lookbehind negativo: excluye el "width:" que ya trae "max-width:" o
  // "min-width:", sin tocar un "width:" propio si alguna vez se cuela uno.
  const sinWidthPropio = !/(?<!-)\bwidth\s*:/.test(reglaFoto);
  check(
    'el CSS de .foto no fija width (solo max-width): nunca se agranda más allá de su tamaño real',
    reglaFoto !== '' && maxWidthCh && sinWidthPropio,
    reglaFoto || '(sin regla .foto en el CSS)',
  );
}

console.log('\nEscala de espaciado');
// Un rem o px suelto en margin/padding/gap/inset es la escala arbitraria que
// --space-* vino a reemplazar: si se cuela uno nuevo, esta comprobación lo
// atrapa antes de que se sume a la mezcla.
function archivosConExtension(dir, ext) {
  let out = [];
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) out = out.concat(archivosConExtension(ruta, ext));
    else if (nombre.endsWith(ext)) out.push(ruta);
  }
  return out;
}
const fuentesCss = archivosConExtension('src', '.css');
const fuentesAstro = archivosConExtension('src', '.astro');

const PROP_ESPACIADO =
  /\b(margin(?:-top|-right|-bottom|-left)?|padding(?:-top|-right|-bottom|-left)?|row-gap|column-gap|gap|inset)\s*:\s*([^;]+);/;
const VALOR_CRUDO = /(-?\d*\.?\d+)(rem|px)/g;

// 0 no necesita token, auto no es una medida y -9999px es el truco conocido
// para sacar un elemento de pantalla sin tocar el layout: los tres quedan
// fuera del barrido a propósito.
function valoresCrudos(valor) {
  return [...valor.matchAll(VALOR_CRUDO)].filter(([literal, num]) => {
    if (literal === '-9999px') return false;
    return Number(num) !== 0;
  });
}

function crudosEnTexto(rutaMostrada, texto, offsetLinea) {
  const encontrados = [];
  texto.split('\n').forEach((linea, i) => {
    const decl = PROP_ESPACIADO.exec(linea);
    if (!decl) return;
    if (valoresCrudos(decl[2]).length > 0) {
      encontrados.push(`${rutaMostrada}:${offsetLinea + i + 1}`);
    }
  });
  return encontrados;
}

let crudos = [];
for (const ruta of fuentesCss) {
  const mostrada = ruta.replace(/\\/g, '/');
  crudos = crudos.concat(crudosEnTexto(mostrada, readFileSync(ruta, 'utf8'), 0));
}
for (const ruta of fuentesAstro) {
  const mostrada = ruta.replace(/\\/g, '/');
  const contenido = readFileSync(ruta, 'utf8');
  const bloque = contenido.match(/<style>[\s\S]*?<\/style>/);
  if (!bloque) continue;
  const offsetLinea = contenido.slice(0, bloque.index).split('\n').length - 1;
  crudos = crudos.concat(crudosEnTexto(mostrada, bloque[0], offsetLinea));
}
check(
  'sin rem/px sueltos en margin/padding/gap/inset',
  crudos.length === 0,
  crudos.join(' · '),
);

const tokensSrc = readFileSync('src/styles/tokens.css', 'utf8');
const espaciosFaltantes = [];
for (let n = 1; n <= 10; n++) {
  if (!new RegExp(`--space-${n}:\\s*[\\d.]+rem`).test(tokensSrc)) espaciosFaltantes.push(`--space-${n}`);
}
check('las diez variables --space-* existen en tokens.css', espaciosFaltantes.length === 0, espaciosFaltantes.join(', '));

console.log('\nPunto de quiebre');
// Dos anchos de quiebre son dos sitios donde el diseño puede desalinearse
// entre sí sin que ninguna comprobación anterior lo note.
const anchosDistintos = [];
for (const ruta of [...fuentesCss, ...fuentesAstro]) {
  const contenido = readFileSync(ruta, 'utf8');
  for (const m of contenido.matchAll(/@media[^{]*\((?:max|min)-width:\s*([^)]+)\)/g)) {
    const valor = m[1].trim();
    if (valor !== '660px') anchosDistintos.push(`${ruta.replace(/\\/g, '/')}: ${valor}`);
  }
}
check('un solo punto de quiebre, 660px', anchosDistintos.length === 0, anchosDistintos.join(' · '));

console.log('\nEscala tipográfica');
// Un em, un número o una unidad sueltos en font-size/line-height/letter-spacing
// son la escala arbitraria que --text-*/--lh-*/--tracking-* vino a reemplazar:
// si se cuela uno nuevo, esta comprobación lo atrapa antes de que se sume a la
// mezcla.

// Las excepciones se atan al selector de la regla y no al número de línea: una
// línea agregada más arriba no rompe la comprobación, y un valor crudo nuevo no
// se cuela por caer en una línea exceptuada.

// El banner ASCII vive fuera de la escala: su clamp en px mantiene el dibujo
// dentro del ancho, no es texto que deba medirse en em.
const BANNER_EXCEPCIONES = [/^\.logo$/];

// Ninguna regla de este sitio necesita hoy una excepción de letter-spacing:
// se deja el mecanismo listo (así lo usaba la barra del stack, con glifos █
// pegados) para el día que alguna vuelva a necesitarlo.
const GLIFO_EXCEPCIONES = [];

const RAW_FONT_SIZE = /\bfont-size\s*:\s*([^;]+);/;
const RAW_LINE_HEIGHT = /\bline-height\s*:\s*([^;]+);/;
const RAW_LETTER_SPACING = /\bletter-spacing\s*:\s*([^;]+);/;
const esCrudo = (valor) => /\d/.test(valor) && !/^var\(/.test(valor.trim());

function crudosDeclaracion(regexProp, excepciones) {
  const encontrados = [];
  const revisarTexto = (mostrada, texto, offsetLinea) => {
    let selector = '';
    texto.split('\n').forEach((linea, i) => {
      const apertura = linea.match(/^\s*([^{}]+?)\s*\{\s*$/);
      if (apertura) selector = apertura[1];
      const m = regexProp.exec(linea);
      if (m && esCrudo(m[1]) && !excepciones.some((re) => re.test(selector))) {
        encontrados.push(`${mostrada}:${offsetLinea + i + 1}`);
      }
    });
  };
  for (const ruta of fuentesCss) {
    revisarTexto(ruta.replace(/\\/g, '/'), readFileSync(ruta, 'utf8'), 0);
  }
  for (const ruta of fuentesAstro) {
    const contenido = readFileSync(ruta, 'utf8');
    const bloque = contenido.match(/<style>[\s\S]*?<\/style>/);
    if (!bloque) continue;
    const offsetLinea = contenido.slice(0, bloque.index).split('\n').length - 1;
    revisarTexto(ruta.replace(/\\/g, '/'), bloque[0], offsetLinea);
  }
  return encontrados;
}

const crudosFontSize = crudosDeclaracion(RAW_FONT_SIZE, BANNER_EXCEPCIONES);
check('sin font-size crudo fuera de --text-*', crudosFontSize.length === 0, crudosFontSize.join(' · '));

const crudosLineHeight = crudosDeclaracion(RAW_LINE_HEIGHT, BANNER_EXCEPCIONES);
check('sin line-height crudo fuera de --lh-*', crudosLineHeight.length === 0, crudosLineHeight.join(' · '));

const crudosLetterSpacing = crudosDeclaracion(RAW_LETTER_SPACING, GLIFO_EXCEPCIONES);
check(
  'sin letter-spacing crudo fuera de --tracking-*',
  crudosLetterSpacing.length === 0,
  crudosLetterSpacing.join(' · '),
);

const TOKENS_TIPOGRAFIA = [
  '--text-xs',
  '--text-sm',
  '--text-base',
  '--text-md',
  '--text-lg',
  '--text-xl',
  '--text-2xl',
  '--lh-tight',
  '--lh-snug',
  '--lh-loose',
  '--tracking-tight',
  '--tracking-wide',
  '--tracking-wider',
];
const tokensTipografiaFaltantes = TOKENS_TIPOGRAFIA.filter(
  (t) => !new RegExp(`${t}:\\s*\\S`).test(tokensSrc),
);
check(
  'las variables de escala tipográfica existen en tokens.css',
  tokensTipografiaFaltantes.length === 0,
  tokensTipografiaFaltantes.join(', '),
);

function valoresDeclaracion(regexProp) {
  const valores = [];
  const revisarTexto = (mostrada, texto) => {
    for (const m of texto.matchAll(new RegExp(regexProp.source, 'g'))) {
      valores.push({ ruta: mostrada, valor: m[1].trim() });
    }
  };
  for (const ruta of fuentesCss) {
    revisarTexto(ruta.replace(/\\/g, '/'), readFileSync(ruta, 'utf8'));
  }
  for (const ruta of fuentesAstro) {
    const contenido = readFileSync(ruta, 'utf8');
    const bloque = contenido.match(/<style>[\s\S]*?<\/style>/);
    if (!bloque) continue;
    revisarTexto(ruta.replace(/\\/g, '/'), bloque[0]);
  }
  return valores;
}

// Solo dos archivos de fuente se sirven, Regular y Bold: cualquier otro peso
// lo sintetiza el navegador, y una negrita sintética no es la misma letra.
const pesos = valoresDeclaracion(/\bfont-weight\s*:\s*([^;]+);/);
const pesosInvalidos = pesos.filter((p) => p.valor !== '400' && p.valor !== '700');
check(
  'todo font-weight es 400 o 700 (únicas fuentes servidas)',
  pesosInvalidos.length === 0,
  pesosInvalidos.map((p) => `${p.ruta}: ${p.valor}`).join(' · '),
);

console.log('\nAlcance del CSS');
// Los estilos de un .astro llevan alcance y no alcanzan a los elementos que
// crea el script. La página se ve casi bien y nada avisa.
const RUNTIME = ['tap-hint', 'caret', 'brain', 'inputline', 'typed', 'entry', 'out'];
for (const cls of RUNTIME) {
  const suelta = new RegExp('\\.' + cls + '(?![\\w-])(?!\\[data-astro-cid)');
  check(
    'sin alcance: .' + cls,
    suelta.test(css),
    'solo existe con alcance de componente; el script crea ese elemento y no lo recibe',
  );
}

// El enlace vive en el HTML y el comando `contacto` lo repite dentro del script.
// Estuvieron apuntando a un usuario que no existe y la página no se rompe: un
// enlace muerto se ve igual que uno bueno hasta que alguien lo pulsa.
const jsFiles = existsSync(join(DIST, '_astro'))
  ? readdirSync(join(DIST, '_astro')).filter((f) => f.endsWith('.js'))
  : [];
const js = jsFiles.map((f) => readFileSync(join(DIST, '_astro', f), 'utf8')).join('\n');
const handles = new Set(
  [...(html + '\n' + js).matchAll(/github\.com\/([\w-]+)/g)].map((m) => m[1]),
);
check('un solo usuario de GitHub', handles.size === 1, [...handles].join(', '));
check(
  'usuario de GitHub correcto',
  githubEsperado.length > 0 && handles.has(githubEsperado),
  `${[...handles].join(', ')} ≠ "${githubEsperado || '(perfil.yaml sin github)'}"`,
);

console.log('\nDatos');
// El stack es la promesa del sitio: cada tecnología enlaza a la evidencia de
// haberla usado. Si el número y las fuentes se separan, el sitio miente sin que
// nadie lo haya escrito.
const stackPath = join(DIST, 'stack.json');
check('stack.json generado', existsSync(stackPath));
const stack = existsSync(stackPath) ? JSON.parse(readFileSync(stackPath, 'utf8')) : [];
check('stack no vacío', stack.length > 0);

const sinFuente = stack.filter((s) => s.usos !== s.fuentes.length);
check(
  'cada uso del stack tiene su fuente',
  sinFuente.length === 0,
  sinFuente.map((s) => `${s.tech}: ${s.usos} usos, ${s.fuentes.length} fuentes`).join('; '),
);

// La misma entrada contada dos veces infla el número sin que se note.
const repetidas = stack.filter((s) => new Set(s.fuentes.map((f) => f.id)).size !== s.fuentes.length);
check('sin fuentes repetidas', repetidas.length === 0, repetidas.map((s) => s.tech).join(', '));

// «PostgreSQL» y «postgresql» son la misma tecnología escrita de dos formas, y
// el conteo se parte en dos sin avisar. Es el fallo más fácil de cometer al
// agregar una entrada nueva.
const porNombre = new Map();
for (const s of stack) {
  const clave = s.tech.toLowerCase().replace(/[\s.-]/g, '');
  porNombre.set(clave, [...(porNombre.get(clave) || []), s.tech]);
}
const variantes = [...porNombre.values()].filter((v) => v.length > 1);
check(
  'sin tecnologías escritas de dos formas',
  variantes.length === 0,
  variantes.map((v) => v.join(' / ')).join('; '),
);

// Ordenado por frecuencia: es lo que hace legible la lista.
const ordenado = stack.every((s, i) => i === 0 || stack[i - 1].usos >= s.usos);
check('stack ordenado por frecuencia', ordenado);

console.log('\nRutas');
const leer = (f) => (existsSync(join(DIST, f)) ? readFileSync(join(DIST, f), 'utf8') : '');

// El sitio se navega por URL, no solo desde la terminal. Cada sección tiene que
// responder por su cuenta.
// Sin 404.html, Cloudflare Pages responde a CUALQUIER ruta inexistente con
// index.html y estado 200: infinitas URLs sirviendo lo mismo, que para un
// buscador es contenido duplicado, y ningún enlace roto se detecta jamás.
check('404.html generada', existsSync(join(DIST, '404.html')), 'sin ella toda ruta inventada responde 200');

for (const sec of SECCIONES_SLUGS) {
  check(`/${sec} generada`, existsSync(join(DIST, `${sec}.html`)));
}

// Sin JavaScript la página tiene que traer su contenido. Es la diferencia entre
// una página que un buscador lee y una que ve vacía. «panel» es la clase que
// render.ts pone en cada tarjeta (ver `panel()` en src/lib/render.ts): es
// marcado del sitio, no contenido del CMS, así que sí puede nombrarse aquí.
const proyectos = leer('proyectos.html');
check(
  '/proyectos trae su contenido sin JavaScript',
  proyectosSrc.length > 0 &&
    proyectosSrc.every((p) => proyectos.includes(p.data.titulo)) &&
    proyectos.includes('panel'),
  proyectosSrc.length === 0 ? 'no hay proyectos para probar esta comprobación' : '',
);
const sobreMi = leer('sobre-mi.html');
check(
  '/sobre-mi trae experiencia y stack sin JavaScript',
  !!experienciaConStack &&
    sobreMi.includes(experienciaConStack.data.organizacion) &&
    experienciaConStack.data.st.some((t) => sobreMi.includes(t)),
  experienciaConStack ? '' : 'no hay ninguna experiencia con stack propio para probar esta comprobación',
);

// El sitio se navega por enlace tanto como por comando: un href que apunta a
// nada es invisible hasta que alguien hace clic. `build.format: 'file'` sirve
// cada ruta como <ruta>.html salvo la raíz y los recursos estáticos, que ya
// tienen su propia extensión y viven tal cual en dist/.
const enlacesRotos = [];
for (const archivo of paginasHtml) {
  const contenido = readFileSync(archivo, 'utf8');
  const hrefs = [...contenido.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]);
  for (const href of hrefs) {
    if (href.startsWith('http')) continue; // externo: fuera del barrido
    // Se quitan el ancla y la cadena de consulta: ninguna de las dos es parte
    // del archivo en disco. El `?v=` del favicon existe para saltar la caché
    // de favicons del navegador, y sin esto se contaba como enlace roto.
    const sinAncla = href.split('#')[0].split('?')[0];
    if (!sinAncla) continue; // era solo un ancla, «#lo-que-sea»
    // Un archivo de /media/ con espacios (u otro carácter fuera de lo
    // "seguro") en el nombre llega acá codificado (rutaMedia(), en
    // src/lib/render.ts): hay que decodificarlo antes de buscarlo en disco,
    // donde vive con su nombre real, sin el %20.
    let sinCodificar;
    try {
      sinCodificar = decodeURI(sinAncla);
    } catch {
      sinCodificar = sinAncla;
    }
    const destino =
      sinCodificar === '/'
        ? 'index.html'
        : extname(sinCodificar)
          ? sinCodificar.slice(1)
          : sinCodificar.slice(1) + '.html';
    if (!existsSync(join(DIST, destino))) {
      enlacesRotos.push(`${relative(DIST, archivo)} → ${href}`);
    }
  }
}
check(
  'todo enlace interno resuelve',
  enlacesRotos.length === 0,
  `${enlacesRotos.length} rotos — ` +
    [...new Set(enlacesRotos)].slice(0, 6).join(' · ') +
    (enlacesRotos.length > 6 ? ' …' : ''),
);

console.log('\nAccesibilidad');
// Estas cuatro comprobaciones vienen del barrido manual de axe-core y del
// recorrido por teclado del QA de 2026-09-15: automatizan lo que ese barrido
// encontró para que no vuelva a colarse en silencio.

// `dist/index.html` sí tenía su h1, y esa fue la única página que se miraba.
// Las otras tres compilaban igual de verdes sin ningún encabezado de primer
// nivel: WCAG 1.3.1 y 2.4.6 exigen exactamente uno por documento.
const sinUnH1 = paginasHtml
  .map((ruta) => ({
    ruta: relative(DIST, ruta),
    n: (readFileSync(ruta, 'utf8').match(/<h1[\s>]/g) || []).length,
  }))
  .filter((p) => p.n !== 1);
check(
  'exactamente un h1 en cada página',
  sinUnH1.length === 0,
  sinUnH1.map((p) => `${p.ruta} (${p.n})`).join(', '),
);

// Fórmula de contraste de WCAG 2.1: cada canal sRGB (0-255) se normaliza a
// 0-1, se linealiza (curva gamma ~2.4, con tramo lineal bajo 0.03928) y se
// pondera 0.2126/0.7152/0.0722 para R/G/B — la luminancia relativa L. El
// contraste entre dos colores es (L1+0.05)/(L2+0.05), con L1 el más claro.
function luminanciaRelativa(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const linealizar = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linealizar(r) + 0.7152 * linealizar(g) + 0.0722 * linealizar(b);
}
function contraste(hexA, hexB) {
  const [claro, oscuro] = [luminanciaRelativa(hexA), luminanciaRelativa(hexB)].sort((a, b) => b - a);
  return (claro + 0.05) / (oscuro + 0.05);
}

const tokensCss = readFileSync('src/styles/tokens.css', 'utf8');
const leerToken = (nombre) =>
  (tokensCss.match(new RegExp(`--${nombre}:\\s*(#[0-9a-fA-F]{6})`)) || [])[1] ?? '';
const bg = leerToken('bg');
for (const token of ['fg', 'muted', 'dim', 'prose']) {
  const hex = leerToken(token);
  const ratio = hex && bg ? contraste(hex, bg) : 0;
  check(
    `--${token} contra --bg ≥ 4.5:1 (WCAG 1.4.3 AA)`,
    ratio >= 4.5,
    `${hex || '¿?'} sobre ${bg || '¿?'}: ${ratio.toFixed(2)}:1`,
  );
}

// Comprobar solo contra --bg deja un hueco: la barra de estado no vive sobre
// --bg sino sobre --panel, que es más claro, y un token que pasa sobre el
// fondo oscuro puede fallar ahí. Por ese hueco se coló el reloj a 4.18:1 el
// 2026-09-15. Los tokens no se listan a mano: se leen de las propias reglas
// .status, para que una regla nueva entre sola en la comprobación.
const panel = leerToken('panel');
const statuslineAstro = readFileSync('src/components/Statusline.astro', 'utf8');
const tokensSobrePanel = [
  ...new Set(
    (statuslineAstro.match(/\.status[^{]*\{[^}]*\}/g) ?? [])
      .flatMap((regla) => [...regla.matchAll(/color:\s*var\(--([a-z0-9-]+)\)/g)])
      .map((m) => m[1]),
  ),
];
for (const token of tokensSobrePanel) {
  const hex = leerToken(token);
  // Un token que no es un color literal de tokens.css no se puede medir aquí.
  if (!hex) continue;
  const ratio = panel ? contraste(hex, panel) : 0;
  check(
    `--${token} contra --panel ≥ 4.5:1 (barra de estado, WCAG 1.4.3 AA)`,
    ratio >= 4.5,
    `${hex} sobre ${panel || '¿?'}: ${ratio.toFixed(2)}:1`,
  );
}

// El mismo hueco, en la barra lateral: el subtítulo de cada fila se mide sobre
// --bg, pero la fila actual se pinta sobre --sel y la fila bajo el puntero o
// con foco sobre --panel, los dos más claros. El QA de 2026-09-17 midió el
// subtítulo de la fila actual a 3.11:1. El color efectivo es el de la regla
// más específica que exista para ese estado; si no hay, el de la regla base.
// Sin comentarios: el que precede a una regla quedaría pegado a su selector.
const sidebarCss = readFileSync('src/styles/sidebar.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const colorDe = (selector) => {
  const reglas = [...sidebarCss.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, sel]) =>
    sel.split(',').map((s) => s.trim()).includes(selector),
  );
  const colores = reglas.flatMap(([, , cuerpo]) => [...cuerpo.matchAll(/(?:^|[;\s])color:\s*var\(--([a-z0-9-]+)\)/g)]);
  return colores.at(-1)?.[1];
};
for (const [fila, sub] of [['ws', 'ws-sub'], ['ab', 'ab-sub']]) {
  // Cada estado lista sus selectores del más al menos específico: la fila
  // actual bajo el puntero conserva --sel, y ahí la regla de :hover ganaría a
  // la de la fila actual si esta no la nombrara también.
  for (const [estado, selectores, fondo] of [
    ['actual', [`.${fila}-actual .${sub}`], 'sel'],
    ['actual bajo el puntero', [`.${fila}-actual:hover .${sub}`, `.${fila}-item:hover .${sub}`], 'sel'],
    ['bajo el puntero', [`.${fila}-item:hover .${sub}`], 'panel'],
    ['con foco', [`.${fila}-item:focus-visible .${sub}`], 'panel'],
  ]) {
    const token = [...selectores, `.${sub}`].map(colorDe).find(Boolean);
    const hex = token ? leerToken(token) : '';
    const hexFondo = leerToken(fondo);
    const ratio = hex && hexFondo ? contraste(hex, hexFondo) : 0;
    check(
      `.${sub} en fila ${estado} contra --${fondo} ≥ 4.5:1 (barra lateral, WCAG 1.4.3 AA)`,
      ratio >= 4.5,
      `--${token ?? '¿?'} ${hex || '¿?'} sobre ${hexFondo || '¿?'}: ${ratio.toFixed(2)}:1`,
    );
  }
}

console.log('\nContraste no textual en glifos decorativos (WCAG 1.4.11, guarda propia)');
// .ws-glifo/.ab-glifo y el pre del banner llevan aria-hidden en la plantilla
// (Sidebar.astro, Terminal.astro); .rule y .brain no lo llevan todavía, pero
// tampoco transmiten información propia — repiten en símbolos lo que el texto
// de al lado ya dice. axe no calcula contraste sobre ninguno de los cinco (el
// glifo lo pinta un script, o su color depende de una clase de estado), así
// que esta comprobación no reemplaza a axe: existe para que un cambio de
// token futuro no los deje invisibles en silencio, no porque axe lo exija hoy.
const sel = leerToken('sel');

function colorTokenPara(cssTexto, selector) {
  const reglas = [...cssTexto.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, listaSel]) =>
    listaSel.split(',').map((s) => s.trim()).includes(selector),
  );
  const colores = reglas.flatMap(([, , cuerpo]) => [...cuerpo.matchAll(/(?:^|[;\s])color:\s*var\(--([a-z0-9-]+)\)/g)]);
  return colores.at(-1)?.[1];
}

function noTextual(nombre, token, fondoNombre) {
  const hex = token ? leerToken(token) : '';
  const hexFondo = leerToken(fondoNombre);
  const ratio = hex && hexFondo ? contraste(hex, hexFondo) : 0;
  check(
    `${nombre} ≥ 3:1 contra --${fondoNombre} (WCAG 1.4.11)`,
    ratio >= 3,
    `--${token ?? '¿?'} ${hex || '¿?'} sobre ${hexFondo || '¿?'}: ${ratio.toFixed(2)}:1`,
  );
}

noTextual('.ws-glifo/.ab-glifo (estado base)', colorDe('.ws-glifo'), 'bg');
noTextual('.ws-actual .ws-glifo/.ab-actual .ab-glifo (fila actual)', colorDe('.ws-actual .ws-glifo'), 'sel');
noTextual('.ws-visitada .ws-glifo (visitado)', colorDe('.ws-visitada .ws-glifo'), 'bg');

const terminalAstroCss = (
  readFileSync('src/components/Terminal.astro', 'utf8').match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? ''
).replace(/\/\*[\s\S]*?\*\//g, '');
noTextual('.rule (separador del panel de arranque)', colorTokenPara(terminalAstroCss, '.info .rule'), 'bg');
noTextual('.logo (banner pre)', colorTokenPara(terminalAstroCss, '.logo'), 'bg');

const terminalCssSrc = readFileSync('src/styles/terminal.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
noTextual('.brain.ok (símbolo del prompt)', colorTokenPara(terminalCssSrc, '.brain.ok'), 'bg');
noTextual('.brain.err (símbolo del prompt)', colorTokenPara(terminalCssSrc, '.brain.err'), 'bg');

// Comprobación estructural por expresión regular: no sustituye una prueba real
// de teclado en el navegador (foco, Shift+Tab, salida hacia los enlaces), solo
// evita la regresión concreta de 2026-09-15: que el bloque de Tab vuelva a
// llamar preventDefault() sin haber comprobado antes una guarda de salida.
// Se lee el archivo acá y no del `tsScript` de más abajo porque esa constante
// todavía no existe en este punto del script.
const terminalTs = existsSync('src/scripts/terminal.ts')
  ? readFileSync('src/scripts/terminal.ts', 'utf8')
  : '';
// Los textos que la terminal muestra (ayuda, nombres de las teclas) viven en un
// diccionario por idioma: src/i18n/cliente.ts. Lo que se comprueba de ellos
// existe en cada idioma, no en uno solo.
const clienteTs = existsSync('src/i18n/cliente.ts') ? readFileSync('src/i18n/cliente.ts', 'utf8') : '';
const idiomasCliente = [...clienteTs.matchAll(/^  (es|en): \{/gm)].map((m) => m[1]);
// Al cargar, la salida ya viene escrita por el servidor, así que desplazarse
// al prompt deja a quien llega en la mitad del texto: en el inicio eran 251 px
// hacia abajo. push() tiene que llevar el desplazamiento solo cuando ya hay
// alguien escribiendo comandos, no durante el arranque. Comprobación
// estructural: no sustituye la prueba en el navegador, solo evita que la
// guarda desaparezca sin que nadie lo note.
const cuerpoPush = (terminalTs.match(/const push = \([^)]*\) => \{([\s\S]*?)\n\};/) || [])[1] || '';
check(
  'el desplazamiento automático no corre durante el arranque',
  /scrollTop/.test(cuerpoPush) && /\bif\s*\([^)]*\)/.test(cuerpoPush.slice(0, cuerpoPush.indexOf('scrollTop'))),
  cuerpoPush.trim() || '(no se encontró push())',
);

// Un .ts sin import ni export es, para TypeScript, un script global: sus
// variables comparten ámbito con las de los demás y dos scripts que declaren
// el mismo nombre no compilan (ts2451). Pasó entre visor.ts y sidebar.ts con
// `botonCerrar`, y lo vio el CI, no el build: acá se ataja antes.
// El panel guarda un campo opcional vacío como `''` y no lo omite, así que un
// `.optional()` a secas rechaza lo que el propio panel escribe: pasó con
// `url: ''` en certificaciones y, con el verificador corriendo en el build de
// Cloudflare, bloqueó la publicación de todo lo demás. Cada campo opcional
// tiene que pasar por el ayudante `opcional()`, que normaliza el vacío antes
// de validar. La única aparición legítima de `.optional()` es la de su propia
// definición.
const configContenido = readFileSync('src/content.config.ts', 'utf8');
const optionalesSueltos = configContenido
  .split('\n')
  .map((linea, i) => ({ n: i + 1, linea }))
  .filter(({ linea }) => linea.includes('.optional()') && !linea.includes('esquema.optional()'));
check(
  'cada campo opcional del esquema acepta el vacío que escribe el panel',
  optionalesSueltos.length === 0,
  optionalesSueltos.map(({ n, linea }) => `línea ${n}: ${linea.trim()}`).join(' · '),
);

const scriptsSueltos = readdirSync('src/scripts')
  .filter((n) => n.endsWith('.ts'))
  .filter((n) => !/^\s*(import|export)\b/m.test(readFileSync(join('src/scripts', n), 'utf8')));
check(
  'cada script del sitio es un módulo, no un script global',
  scriptsSueltos.length === 0,
  scriptsSueltos.join(', ') + ' — sin import ni export comparten ámbito global',
);

// La pantalla del inicio —arranque, foto y bloque de datos— solo existe en el
// HTML que entrega el servidor: repintar su listado la dejaba sin nada de eso,
// y ahí van a parar la marca, el workspace «~» y el comando `c`. navegar() tiene
// que delegar el inicio en reiniciar(), que restituye esa pantalla o la pide al
// servidor. Comprobación estructural; la de verdad se hizo en el navegador.
const navegarFuente = (terminalTs.match(/function navegar\([^)]*\): boolean \{([\s\S]*?)\n\}/) || [])[1] || '';
check(
  'el inicio se restituye completo en vez de repintar su listado',
  /if \(!seccion\) return reiniciar\(\);/.test(navegarFuente),
  'sin esto, la marca y «~» dejan el inicio sin arranque, sin foto y sin datos',
);

const desdeTab = terminalTs.slice(terminalTs.indexOf("if (ev.key === 'Tab')"));
const bloqueTab = desdeTab.slice(0, desdeTab.indexOf("if (ev.key === 'ArrowUp'"));
const idxReturn = bloqueTab.search(/\breturn\b/);
const idxPreventDefault = bloqueTab.indexOf('ev.preventDefault()');
check(
  'Tab no se secuestra incondicionalmente',
  idxPreventDefault === -1 || (idxReturn !== -1 && idxReturn < idxPreventDefault),
  'preventDefault() se llama antes de comprobar ninguna guarda: Shift+Tab también queda atrapado',
);

// Una publicación sin cuerpo propio no genera página. Si la generara, sería un
// título repetido compitiendo con el original del editor (ver tieneCuerpo() en
// src/lib/content.ts y el filtro en publicaciones/[slug].astro). La regla se
// deriva de src/content/publicaciones/*.md, no de una publicación concreta:
// funciona igual si el CMS agrega, quita o le pone cuerpo a cualquier entrada.
const sitemap = leer('sitemap-0.xml');
const publicaciones = leer('publicaciones.html');

const publicacionesConCuerpo = publicacionesSrc.filter(tieneCuerpoFuente);
const publicacionesSinCuerpo = publicacionesSrc.filter((p) => !tieneCuerpoFuente(p));

const sinCuerpoConPagina = publicacionesSinCuerpo.filter((p) =>
  existsSync(join(DIST, 'publicaciones', `${p.id}.html`)),
);
check(
  'ninguna publicación sin cuerpo genera página propia',
  sinCuerpoConPagina.length === 0,
  publicacionesSinCuerpo.length === 0
    ? 'no hay publicaciones sin cuerpo en este build'
    : sinCuerpoConPagina.map((p) => p.id).join(', '),
);

const conCuerpoSinPagina = publicacionesConCuerpo.filter(
  (p) => !existsSync(join(DIST, 'publicaciones', `${p.id}.html`)),
);
check(
  'toda publicación con cuerpo genera su página propia',
  conCuerpoSinPagina.length === 0,
  publicacionesConCuerpo.length === 0
    ? 'no hay publicaciones con cuerpo en este build'
    : conCuerpoSinPagina.map((p) => p.id).join(', '),
);

const sinCuerpoEnSitemap = publicacionesSinCuerpo.filter((p) => sitemap.includes(p.id));
check(
  'las publicaciones sin cuerpo no están en el sitemap',
  sinCuerpoEnSitemap.length === 0,
  publicacionesSinCuerpo.length === 0
    ? 'no hay publicaciones sin cuerpo en este build'
    : sinCuerpoEnSitemap.map((p) => p.id).join(', '),
);

const conCuerpoFueraDeSitemap = publicacionesConCuerpo.filter((p) => !sitemap.includes(p.id));
check(
  'las publicaciones con cuerpo sí están en el sitemap',
  conCuerpoFueraDeSitemap.length === 0,
  publicacionesConCuerpo.length === 0
    ? 'no hay publicaciones con cuerpo en este build'
    : conCuerpoFueraDeSitemap.map((p) => p.id).join(', '),
);

// El DOI solo aparece como enlace en el índice para una publicación SIN
// página propia (panel() en src/lib/render.ts prioriza el enlace a la página
// propia sobre el enlace externo): una con cuerpo lo muestra en su propia
// página, no en la fila del índice. Por eso esta comprobación se limita a las
// publicaciones sin cuerpo, no a todas.
const publicacionesSinDoiEnIndice = publicacionesSinCuerpo
  .filter((p) => p.data.doi)
  .filter((p) => !publicaciones.includes(`doi.org/${p.data.doi}`));
check(
  'toda publicación sin página propia muestra su DOI en el índice',
  publicacionesSinDoiEnIndice.length === 0,
  publicacionesSinCuerpo.some((p) => p.data.doi)
    ? publicacionesSinDoiEnIndice.map((p) => p.id).join(', ')
    : 'no hay publicaciones sin cuerpo con doi en este build',
);

// Una página de tecnología con un solo uso no dice nada que la lista de origen
// no diga ya.
const conPagina = stack.filter((s) => s.usos >= 2).map((s) => s.tech);
const paginasStack = existsSync(join(DIST, 'stack'))
  ? readdirSync(join(DIST, 'stack')).filter((f) => f.endsWith('.html'))
  : [];
check(
  'una página de stack por cada tecnología con 2+ usos',
  paginasStack.length === conPagina.length,
  `${paginasStack.length} páginas para ${conPagina.length} tecnologías`,
);
const soloUno = stack.filter((s) => s.usos < 2).length;
check('ninguna página para las de un solo uso', soloUno > 0 && paginasStack.length < stack.length);

console.log('\nStack: contexto de cada fuente y comando de la terminal');
// El QA de 2026-09-17 encontró dos fallos en /stack/<tech>: cada fuente era un
// enlace desnudo sin decir nada que la lista de origen no dijera ya, y la
// terminal mostraba «cd sobre-mi» — la sección que sidebar.ts usa para marcar
// el padre en la barra lateral, no la página en la que realmente se está.
const stackDirDist = join(DIST, 'stack');
const sinDetalleEnFuente = [];
const conCdSobreMi = [];
for (const nombre of paginasStack) {
  const contenido = readFileSync(join(stackDirDist, nombre), 'utf8');
  // Astro marca con data-astro-cid-* cada etiqueta de un componente con
  // <style>: los selectores no pueden asumir el atributo exacto que trae cada
  // etiqueta, solo que existe alguno.
  const bloqueFuentes = contenido.match(/<ul class="fuentes"[^>]*>[\s\S]*?<\/ul>/)?.[0] ?? '';
  const filas = bloqueFuentes.match(/<li[^>]*>[\s\S]*?<\/li>/g) ?? [];
  const filasSinDetalle = filas.filter((li) => !/class="fuente-detalle"[^>]*>\s*\S/.test(li));
  if (filas.length > 0 && filasSinDetalle.length > 0) sinDetalleEnFuente.push(`${nombre} (${filasSinDetalle.length})`);

  const lineaComando = contenido.match(/<div class="out done"[^>]*>[\s\S]*?<\/div>/)?.[0] ?? '';
  if (/<span class="typed"[^>]*>cd sobre-mi<\/span>/.test(lineaComando)) conCdSobreMi.push(nombre);
}
check(
  'cada fuente de una página de stack trae su línea de contexto',
  paginasStack.length > 0 && sinDetalleEnFuente.length === 0,
  sinDetalleEnFuente.join(', '),
);
check(
  'ninguna página de stack muestra «cd sobre-mi» como comando ejecutado',
  paginasStack.length > 0 && conCdSobreMi.length === 0,
  conCdSobreMi.join(', '),
);

// El número que se ve y el número al que se llama tienen que ser el mismo.
// Escribirlos por separado es cómo dejan de serlo.
const contacto = leer('contacto.html');
const wa = (contacto.match(/wa\.me\/(\d+)/) || [])[1] || '';
const visible = (contacto.match(/\+(\d[\d\s]+\d)/) || [])[1] || '';
check('el enlace de WhatsApp existe', wa.length > 0);
check(
  'el número visible es el número del enlace',
  wa.length > 0 && wa === visible.replace(/\s/g, ''),
  `enlace ${wa} · visible ${visible}`,
);

console.log('\nContacto: el texto de cada enlace no repite su propia etiqueta');
// El enlace de LinkedIn mostraba «linkedin», la misma palabra que ya está en
// la celda de la izquierda: no aporta nada que la etiqueta no dijera ya, a
// diferencia de github, que sí muestra el destino (github.com/<usuario>).
const filasContacto = [
  ...contacto.matchAll(/<td class="n">([^<]*)<\/td>\s*<td class="d">\s*<a[^>]*>([^<]*)<\/a>/g),
];
const enlacesRedundantes = filasContacto.filter(
  ([, etiqueta, texto]) => etiqueta.trim().toLowerCase() === texto.trim().toLowerCase(),
);
check(
  'ningún texto de enlace de contacto repite su propia etiqueta',
  filasContacto.length > 0 && enlacesRedundantes.length === 0,
  enlacesRedundantes.map(([, etiqueta]) => etiqueta).join(', '),
);

console.log('\nStack visual');
const sm = leer('sobre-mi.html');

// Si alguna vez aparece un porcentaje, es que el número se inventó.
check('sin porcentajes de dominio', !/\b\d{1,3}\s*%/.test(sm), 'ese número no sale de ningún dato');

console.log('\nStack: mapa de calor');
// El mapa de calor reemplaza las 29 filas con barra por una cuadrícula donde
// el color codifica los usos. Sin el número escrito dentro de la celda, ese
// color sería la única forma de leerlo — justo lo que WCAG 1.4.1 prohíbe.
const bloqueHeat = sm.match(/<ul class="stack-heat">[\s\S]*?<\/ul>/)?.[0] ?? '';
const celdasHtml = [...bloqueHeat.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
check('el mapa de calor se pinta como lista', celdasHtml.length > 0, `${celdasHtml.length} celdas`);
check(
  'cada tecnología del índice tiene exactamente una celda',
  celdasHtml.length === stack.length,
  `${celdasHtml.length} celdas ≠ ${stack.length} tecnologías`,
);

// El color nunca es la única forma de leer el número: tiene que estar también
// como texto dentro de la celda.
const celdasSinNumero = celdasHtml.filter((c) => !/<span class="stack-usos">\d+ usos?<\/span>/.test(c));
check(
  'ninguna celda depende solo del color: el número también va como texto',
  celdasSinNumero.length === 0,
  `${celdasSinNumero.length} sin número`,
);

// El número escrito en cada celda tiene que coincidir con stack.json: dos
// fuentes del mismo dato que se puedan desincronizar es peor que una sola.
// Mismo esc() que src/lib/render.ts: el nombre en el HTML sale escapado y hay
// que escapar igual el de stack.json antes de comparar.
function esc(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
const celdasDatos = [
  ...bloqueHeat.matchAll(/<span class="stack-nombre">([^<]*)<\/span><span class="stack-usos">(\d+) usos?<\/span>/g),
].map(([, nombre, usos]) => ({ nombre, usos: Number(usos) }));
const conteoEsperado = new Map(stack.map((s) => [esc(s.tech), s.usos]));
const celdasDesalineadas = celdasDatos.filter(({ nombre, usos }) => conteoEsperado.get(nombre) !== usos);
check(
  'el número de cada celda coincide con stack.json',
  celdasDatos.length === stack.length && celdasDesalineadas.length === 0,
  celdasDesalineadas.map((c) => c.nombre).join(', '),
);

// Solo una tecnología con página propia (2+ usos, ver MINIMO_PARA_PAGINA_DE_STACK
// en src/lib/content.ts) es un enlace; el resto es una celda sin afordancia.
// El nombre accesible de cada enlace lleva el número adentro: no hace falta
// ver el color de fondo para saber cuántos usos tiene.
const enlacesCelda = [
  ...bloqueHeat.matchAll(/<a class="stack-celda nivel-\d" href="[^"]+" aria-label="([^"]+)">/g),
].map((m) => m[1]);
check(
  'las tecnologías con página propia son enlaces en el mapa de calor',
  enlacesCelda.length === conPagina.length,
  `${enlacesCelda.length} enlaces ≠ ${conPagina.length} con página`,
);
check(
  'el nombre accesible de cada enlace incluye el número de usos',
  enlacesCelda.length > 0 && enlacesCelda.every((label) => /\d+ usos?/.test(label)),
);

console.log('\nStack: escala de color');
const NIVELES = [1, 2, 3, 4, 5];
const nivelesFaltantes = NIVELES.filter(
  (n) => !new RegExp(`--nivel-${n}:\\s*#[0-9a-fA-F]{6}`).test(tokensSrc),
);
check('los cinco tokens --nivel-* existen en tokens.css', nivelesFaltantes.length === 0, nivelesFaltantes.join(', '));

const fgToken = leerToken('fg');
for (const n of NIVELES) {
  const hexNivel = leerToken(`nivel-${n}`);
  const ratioNivel = hexNivel && fgToken ? contraste(fgToken, hexNivel) : 0;
  check(
    `--fg sobre --nivel-${n} ≥ 4.5:1 (WCAG 1.4.3 AA)`,
    ratioNivel >= 4.5,
    `${fgToken || '¿?'} sobre ${hexNivel || '¿?'}: ${ratioNivel.toFixed(2)}:1`,
  );
}

// Ni un nivel de más que nadie pueda alcanzar (.nivel-6...) ni uno de menos
// que el CSS use sin declararlo en tokens.css.
const nivelesEnCss = new Set([...css.matchAll(/\.nivel-(\d+)\b/g)].map((m) => Number(m[1])));
check(
  'el CSS usa exactamente los niveles que declara (nada de .nivel-6, ninguno sin usar)',
  [...nivelesEnCss].every((n) => NIVELES.includes(n)) && NIVELES.every((n) => nivelesEnCss.has(n)),
  `en CSS: ${[...nivelesEnCss].sort().join(', ')}`,
);

// El nivel más oscuro mide 1.13:1 contra --bg: sin borde propio, esa celda
// desaparece contra la página.
check(
  'cada celda del mapa de calor lleva un borde visible',
  /\.stack-celda\s*\{[^}]*border:\s*1px solid var\(--line\)/.test(css),
);

const bloqueLeyenda = sm.match(/<ul class="stack-leyenda">[\s\S]*?<\/ul>/)?.[0] ?? '';
const pasosLeyenda = [...bloqueLeyenda.matchAll(/nivel-(\d)/g)].map((m) => Number(m[1]));
check(
  'la leyenda muestra los cinco pasos de la escala',
  NIVELES.every((n) => pasosLeyenda.includes(n)) && pasosLeyenda.length === 5,
  `pasos encontrados: ${pasosLeyenda.join(', ')}`,
);
check('la leyenda marca el último paso como «5+»', /5\+/.test(bloqueLeyenda));
// El texto de la leyenda no puede ir en el color de la propia serie: ese color
// ya lo lleva el recuadro de al lado.
check(
  'el texto de la leyenda usa un token de texto, no el de la serie',
  /\.stack-leyenda-t\s*\{[^}]*color:\s*var\(--(dim|muted|fg|prose)\)/.test(css),
);

// Los iconos son caracteres de la fuente empaquetada, no imágenes: no tocan
// img-src, escalan y heredan el color del texto.
check('los iconos son texto, no imágenes', /class="ico"/.test(sm) && !/<img/.test(sm));
check('los iconos no los lee un lector de pantalla', /class="ico" aria-hidden="true"/.test(sm));

// Un codepoint del Área de Uso Privado que no esté en la fuente sale como
// cuadrado vacío, y nada avisa.
const declarados = [
  ...readFileSync('src/data/iconos.ts', 'utf8').matchAll(/\\u([0-9A-Fa-f]{4})/g),
].map((m) => parseInt(m[1], 16));
check('hay iconos declarados', declarados.length > 0, `${declarados.length}`);
const usadosEnHtml = [...sm.matchAll(/<span class="ico"[^>]*>(.)</g)].map((m) =>
  m[1].codePointAt(0),
);
check(
  'todo icono que se pinta está declarado',
  usadosEnHtml.every((c) => declarados.includes(c)),
  'un codepoint sin glifo sale como cuadrado vacío',
);

console.log('\nPáginas en Markdown');
// La prosa se escribe libre; los bloques de datos los arma el sitio. Así lo que
// se calcula no se puede desincronizar escribiéndolo a mano.
check('la prosa de sobre-mí viene de un Markdown', existsSync('src/content/paginas/sobre-mi.md'));
check('la de contacto también', existsSync('src/content/paginas/contacto.md'));
check('la prosa llega procesada al HTML', /class="prose intro"/.test(sm));
check(
  'el stack sigue saliendo de los datos, no del Markdown',
  !readFileSync('src/content/paginas/sobre-mi.md', 'utf8').includes('█'),
  'si el Markdown dibujara el stack, dejaría de contarse solo',
);

console.log('\nLector');
// «El primer proyecto» sirve para probar cualquier propiedad estructural de
// una página de detalle: cuál sea no importa, solo que exista.
const primerProyecto = proyectosSrc[0];
const art = primerProyecto ? leer(`proyectos/${primerProyecto.id}.html`) : '';
check(
  'la página de artículo se genera',
  proyectosSrc.length > 0 && art.length > 0,
  proyectosSrc.length === 0 ? 'no hay proyectos en este build' : '',
);

// El cuerpo lo procesa Astro al compilar. Si apareciera un analizador de
// Markdown en el cliente, serían kilobytes enviados para hacer dos veces algo
// que ya está hecho.
check(
  'el cuerpo llega procesado, no en Markdown',
  art.includes('<h2') && !art.includes('## Acceso'),
);
check('sin analizador de Markdown en el cliente', !/marked|markdown-it|remark|micromark/i.test(js));

// La medida acotada es lo que hace legible la prosa monoespaciada. El problema
// nunca fue la fuente, fue el largo de renglón.
check('la prosa tiene medida acotada', /\.prose\s*\{[^}]*max-width:\s*64ch/.test(css));

// El aire ANTES de un encabezado es varias veces el de un párrafo y el de
// DESPUÉS es mínimo: eso agrupa cada sección con su texto. Con un espaciado
// uniforme el texto se lee plano por buena que sea la tipografía.
const h2Antes = (css.match(/\.prose h2\s*\{\s*margin-top:\s*([\d.]+)em/) || [])[1];
const h2Despues = (css.match(/\.prose h2\s*\+\s*\*\s*\{\s*margin-top:\s*([\d.]+)em/) || [])[1];
check(
  'ritmo vertical: más aire antes del encabezado que después',
  h2Antes && h2Despues && Number(h2Antes) > Number(h2Despues) * 2,
  `antes ${h2Antes}em, después ${h2Despues}em`,
);

// Cada salida lleva su tecla escrita. Una tecla que aparece en pantalla y no
// hace nada es peor que no ponerla.
const teclas = [...art.matchAll(/<kbd>([^<]+)<\/kbd>/g)].map((m) => m[1].trim());
check('el fin de artículo ofrece salidas', teclas.length > 0, teclas.join(' '));
check(
  'las teclas escritas las lee el script',
  /\.eof-acts a/.test(js) && /querySelector\(['"`]kbd['"`]\)/.test(js),
  'el HTML declara la tecla y el script la lee de ahí',
);

// Llegar al final y no tener a dónde ir es cuando alguien cierra la pestaña.
check('el artículo enlaza a su colección', art.includes('href="/proyectos"'));
// Anterior/siguiente son las dos primeras entradas de la colección ya
// ordenada, igual que vecinos() en src/lib/content.ts: la de índice 0 no tiene
// anterior, pero sí siguiente; la de índice 1 enlaza de vuelta a la 0. Con
// menos de dos proyectos no hay par que comprobar.
if (proyectosEnLista.length >= 2) {
  const [p0, p1] = proyectosEnLista;
  const html0 = leer(`proyectos/${p0.id}.html`);
  const html1 = leer(`proyectos/${p1.id}.html`);
  check(
    'los artículos se enlazan entre sí (anterior/siguiente)',
    html0.includes(`/proyectos/${p1.id}`) && html1.includes(`/proyectos/${p0.id}`),
    `${p0.id} ↔ ${p1.id}`,
  );
} else {
  skip('los artículos se enlazan entre sí (anterior/siguiente)', 'hay menos de dos proyectos para comparar');
}

// Destacados y salud: el orden de la lista (destacados, salud, resto), las
// marcas de cada uno (★ y ✚, con nota en data-tip y nombre accesible en
// aria-label) en la lista y en su página, y el borde de cada panel: dorado si
// es destacado, verde si solo es de salud.
{
  const ordenIndice = (JSON.parse(leer('indice.json') || '{}').entradas?.proyectos || []).map((f) => f.slug);
  const ordenEsperado = proyectosEnLista.map((p) => p.id);
  check(
    'la lista va con los destacados primero, después los de salud y luego el resto, cada grupo por fecha',
    ordenIndice.join(',') === ordenEsperado.join(','),
    `índice: ${ordenIndice.join(', ')} · esperado: ${ordenEsperado.join(', ')}`,
  );

  const lista = leer('proyectos.html');
  const paneles = [...lista.matchAll(/<article class="panel([^"]*)"[^>]*>([\s\S]*?)<\/article>/g)].map((m) => ({
    clase: m[1].trim(),
    html: m[2],
  }));
  const marcaCompleta = (tipo) =>
    new RegExp(`<span class="marca marca-${tipo}" tabindex="0" role="img" aria-label="[^"]+" data-tip="[^"]+"`);
  const malEnLista = proyectosEnLista
    .map((p, i) => ({ p, panel: paneles[i] }))
    .filter(({ p, panel }) => {
      if (!panel) return true;
      const claseEsperada = esDestacadoFuente(p) ? 'panel-destacado' : esSaludFuente(p) ? 'panel-salud' : '';
      return (
        panel.clase !== claseEsperada ||
        marcaCompleta('destacado').test(panel.html) !== esDestacadoFuente(p) ||
        marcaCompleta('salud').test(panel.html) !== esSaludFuente(p)
      );
    })
    .map(({ p }) => p.id);
  check(
    'en la lista, cada panel lleva su borde y sus marcas (★ destacado, ✚ salud), y solo los que corresponden',
    paneles.length === proyectosEnLista.length && malEnLista.length === 0,
    malEnLista.join(', '),
  );

  const malEnDetalle = proyectosSrc
    .filter((p) => {
      const html = leer(`proyectos/${p.id}.html`);
      return marcaCompleta('destacado').test(html) !== esDestacadoFuente(p) || marcaCompleta('salud').test(html) !== esSaludFuente(p);
    })
    .map((p) => p.id);
  check(
    'la página de cada proyecto muestra sus marcas, enfocables y con nombre accesible, y solo las suyas',
    malEnDetalle.length === 0,
    malEnDetalle.join(', '),
  );

  // Una publicación no declara área: hereda la de su proyecto (`proyecto:`).
  // Así el dato vive en un solo lugar y no puede contradecirse.
  const saludPorId = new Set(proyectosSrc.filter(esSaludFuente).map((p) => p.id));
  const esPublicacionDeSalud = (pub) => saludPorId.has(pub.data.proyecto);
  const listaPub = leer('publicaciones.html');
  const panelesPub = [...listaPub.matchAll(/<article class="panel([^"]*)"[^>]*>([\s\S]*?)<\/article>/g)].map((m) => ({
    clase: m[1].trim(),
    html: m[2],
  }));
  const malPubEnLista = publicacionesSrc
    .map((pub, i) => ({ pub, panel: panelesPub[i] }))
    .filter(({ pub, panel }) => {
      if (!panel) return true;
      const salud = esPublicacionDeSalud(pub);
      return panel.clase !== (salud ? 'panel-salud' : '') || marcaCompleta('salud').test(panel.html) !== salud;
    })
    .map(({ pub }) => pub.id);
  check(
    'en la lista de publicaciones, las de un proyecto de salud llevan el borde verde y la ✚, y solo ellas',
    panelesPub.length === publicacionesSrc.length && malPubEnLista.length === 0,
    malPubEnLista.join(', '),
  );

  const malPubEnDetalle = publicacionesSrc
    .filter((pub) => existsSync(join(DIST, 'publicaciones', `${pub.id}.html`)))
    .filter((pub) => marcaCompleta('salud').test(leer(`publicaciones/${pub.id}.html`)) !== esPublicacionDeSalud(pub))
    .map((pub) => pub.id);
  check(
    'la página de cada publicación de un proyecto de salud muestra la ✚, y solo esas',
    malPubEnDetalle.length === 0,
    malPubEnDetalle.join(', '),
  );
}

// Hecho con Gentle AI: la línea del cierre aparece en las páginas de los
// proyectos con `gentleAi: true`, enlazada al repositorio, y en ninguna otra.
{
  const conGentle = proyectosSrc.filter((p) => p.data.gentleAi === true).map((p) => p.id);
  const lineaGentle = (id) =>
    /<p class="hecho-con">[\s\S]*?href="https:\/\/github\.com\/Gentleman-Programming\/gentle-ai"/.test(
      leer(`proyectos/${id}.html`),
    );
  const mal = proyectosSrc.filter((p) => lineaGentle(p.id) !== conGentle.includes(p.id)).map((p) => p.id);
  check('la línea «hecho con gentle-ai» sale solo en los proyectos marcados con gentleAi', mal.length === 0, mal.join(', '));
}

console.log('\nFiguras del cuerpo (imágenes en Markdown)');
// rehype-figuras.mjs (conectado desde astro.config.mjs) envuelve cada <img>
// del cuerpo en <figure class="figura">, con <figcaption> cuando el Markdown
// trae el argumento de título. Nada de esto nombra un proyecto o una
// publicación concreta: se recorre TODO el cuerpo ya construido —cada
// proyecto y cada publicación con página propia— y, mientras ninguno traiga
// todavía una imagen (es el estado real de este build: agregar una es el
// siguiente paso del dueño desde /admin), la comprobación se omite en vez de
// fingir un resultado. skip() ya existe para exactamente este caso, arriba.

// La cabecera IHDR de un PNG: mismo criterio y misma forma que tamanoJpeg(),
// abajo, duplicada a propósito porque corre en otro proceso de build que
// src/lib/rehype-figuras.mjs (ese módulo lo importa astro.config.mjs; este
// archivo relee dist/ por su cuenta, como el resto del verificador).
function tamanoPng(buf) {
  const firmaOk =
    buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  return firmaOk ? { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) } : null;
}

// El tamaño de un WebP, mismo criterio que tamanoWebp() en
// src/lib/rehype-figuras.mjs: según su primer chunk (VP8, VP8L o VP8X).
function tamanoWebp(buf) {
  const firmaOk =
    buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  if (!firmaOk) return null;
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  return null;
}

// El cuerpo vive entre el `<div class="prose">` de la plantilla y lo que le
// sigue siempre en las dos páginas de detalle (src/vistas/Proyecto.astro
// y .../publicaciones/[slug].astro): el Visor, con su comentario delante, o
// directamente el `<footer class="eof">`. Un límite estable para no confundir
// esta prosa con cualquier otra <img> que la página pudiera traer en otro lado.
function prosaDe(htmlPagina) {
  const limite = /<div class="prose">([\s\S]*?)<\/div>\s*(?:<!--[\s\S]*?-->\s*)?(?:<dialog id="visor"|<footer class="eof">)/;
  return (htmlPagina.match(limite) || ['', ''])[1];
}

const paginasConCuerpo = [
  ...proyectosSrc.map((p) => ({ id: p.id, ruta: `proyectos/${p.id}.html`, dir: 'proyectos' })),
  ...publicacionesSrc.filter(tieneCuerpoFuente).map((p) => ({ id: p.id, ruta: `publicaciones/${p.id}.html`, dir: 'publicaciones' })),
];

// Astro no rompe el build cuando un plugin de Markdown lanza un error al
// renderizar una entrada: lo registra y sirve la página con el cuerpo vacío.
// Por eso se comprueba acá que todo cuerpo escrito en la fuente llegue al
// HTML, en vez de confiar en que el build haya terminado.
const cuerposPerdidos = [
  ...proyectosSrc.filter(tieneCuerpoFuente).map((p) => ({ id: p.id, ruta: `proyectos/${p.id}.html` })),
  ...publicacionesSrc.filter(tieneCuerpoFuente).map((p) => ({ id: p.id, ruta: `publicaciones/${p.id}.html` })),
].filter((p) => prosaDe(leer(p.ruta)).trim() === '');
check(
  'todo cuerpo escrito en el Markdown aparece en su página de detalle',
  cuerposPerdidos.length === 0,
  cuerposPerdidos.map((p) => p.id).join(', ') +
    ' — revisar el log del build: un error de render deja el cuerpo vacío sin romperlo',
);
// El visor flotante (Visor.astro) tiene que estar en la página, con
// imágenes o sin ellas todavía: es infraestructura, no algo que dependa de
// si el cuerpo ya trae una figura o un PDF propio. Sin él, el enlace que
// arma rehype-figuras.mjs existe en el HTML pero no hay ningún
// <dialog id="visor"> que scripts/visor.ts pueda abrir.
const sinVisor = paginasConCuerpo.filter((p) => !leer(p.ruta).includes('<dialog id="visor"'));
check(
  'toda página de detalle con cuerpo incluye el componente Visor',
  paginasConCuerpo.length > 0 && sinVisor.length === 0,
  paginasConCuerpo.length === 0
    ? 'no hay ningún proyecto ni publicación con cuerpo en este build'
    : sinVisor.map((p) => p.id).join(', '),
);

const prosasDelSitio = paginasConCuerpo
  .map((p) => ({ ...p, prosa: prosaDe(leer(p.ruta)) }))
  .filter((p) => p.prosa !== '');

const imgsEnProsa = prosasDelSitio.flatMap((p) =>
  [...p.prosa.matchAll(/<img\b[^>]*>/g)].map((m) => ({ id: p.id, tag: m[0] })),
);

if (imgsEnProsa.length === 0) {
  const motivo = 'ningún proyecto ni publicación trae todavía una imagen en su cuerpo';
  skip('toda <img> del cuerpo vive dentro de <figure class="figura">', motivo);
  skip('toda <img> del cuerpo tiene alt, loading="lazy" y decoding="async"', motivo);
  skip('toda imagen local (/media/) del cuerpo trae width/height que coinciden con el archivo real', motivo);
  skip('el pie de una figura, cuando existe, sale como <figcaption> con ese texto exacto', motivo);
} else {
  // Toda <img> de la prosa tiene que quedar dentro de un bloque
  // <figure class="figura">…</figure>: se listan esos bloques y se comprueba
  // que cada etiqueta <img> aparezca dentro de alguno.
  const figurasDelSitio = prosasDelSitio.flatMap((p) =>
    [...p.prosa.matchAll(/<figure class="figura">[\s\S]*?<\/figure>/g)].map((m) => ({ id: p.id, bloque: m[0] })),
  );
  const sinFigura = imgsEnProsa.filter(
    ({ tag }) => !figurasDelSitio.some((f) => f.bloque.includes(tag)),
  );
  check(
    'toda <img> del cuerpo vive dentro de <figure class="figura">',
    sinFigura.length === 0,
    sinFigura.map((i) => `${i.id}: ${i.tag}`).join(' · '),
  );

  const sinAtributos = imgsEnProsa.filter(
    ({ tag }) =>
      !/\salt="[^"]+"/.test(tag) || !/\sloading="lazy"/.test(tag) || !/\sdecoding="async"/.test(tag),
  );
  check(
    'toda <img> del cuerpo tiene alt, loading="lazy" y decoding="async"',
    sinAtributos.length === 0,
    sinAtributos.map((i) => `${i.id}: ${i.tag}`).join(' · '),
  );

  // El tamaño real se compara contra el propio archivo servido en dist/, no
  // contra otro número escrito a mano: mismo criterio que la foto de perfil,
  // arriba.
  const imgsLocales = imgsEnProsa.filter((i) => /\ssrc="\/media\//.test(i.tag));
  const dimensionesMal = imgsLocales.filter(({ tag }) => {
    const src = (tag.match(/\ssrc="([^"]+)"/) || [])[1] ?? '';
    const w = Number((tag.match(/\swidth="(\d+)"/) || [])[1] ?? NaN);
    const h = Number((tag.match(/\sheight="(\d+)"/) || [])[1] ?? NaN);
    let decodificado;
    try {
      decodificado = decodeURI(src);
    } catch {
      return true;
    }
    const ruta = join(DIST, decodificado.replace(/^\//, ''));
    if (!existsSync(ruta)) return true;
    const buf = readFileSync(ruta);
    const ext = extname(ruta).toLowerCase();
    const real =
      ext === '.png'
        ? tamanoPng(buf)
        : ext === '.jpg' || ext === '.jpeg'
          ? tamanoJpeg(buf)
          : ext === '.webp'
            ? tamanoWebp(buf)
            : null;
    return !real || real.width !== w || real.height !== h;
  });
  check(
    'toda imagen local (/media/) del cuerpo trae width/height que coinciden con el archivo real',
    imgsLocales.length === 0 || dimensionesMal.length === 0,
    imgsLocales.length === 0
      ? 'ninguna imagen del cuerpo es local en este build'
      : dimensionesMal.map((i) => `${i.id}: ${i.tag}`).join(' · '),
  );

  // El texto esperado del pie no se puede derivar del propio HTML sin
  // comprobar nada consigo mismo: se deriva del argumento de título en el
  // Markdown fuente, releído con la misma leerFrontmatter() de más arriba.
  const piesEnMarkdown = paginasConCuerpo.flatMap(({ id, dir }) => {
    const cuerpo = leerFrontmatter(`src/content/${dir}/${id}.md`).body;
    return [...cuerpo.matchAll(/!\[[^\]]*\]\([^)\s]+\s+"([^"]+)"\)/g)].map((m) => ({ id, pie: m[1] }));
  });
  if (piesEnMarkdown.length === 0) {
    skip(
      'el pie de una figura, cuando existe, sale como <figcaption> con ese texto exacto',
      'ninguna imagen del cuerpo trae argumento de título en este build',
    );
  } else {
    const piesSinFigcaption = piesEnMarkdown.filter(
      ({ id, pie }) =>
        !figurasDelSitio.some((f) => f.id === id && f.bloque.includes(`<figcaption>${pie}</figcaption>`)),
    );
    check(
      'el pie de una figura, cuando existe, sale como <figcaption> con ese texto exacto',
      piesSinFigcaption.length === 0,
      piesSinFigcaption.map((p) => `${p.id}: "${p.pie}"`).join(' · '),
    );
  }
}

console.log('\nEnlaces a un PDF propio en el cuerpo (visor)');
// Solo un PDF bajo /media/: uno externo no pasa por rehype-figuras.mjs y
// sigue siendo un enlace normal, así que no tiene nada que comprobar aquí.
const enlacesPdfEnProsa = prosasDelSitio.flatMap((p) =>
  [...p.prosa.matchAll(/<a\b[^>]*href="(\/media\/[^"]+\.pdf(?:[?#][^"]*)?)"[^>]*>/gi)].map((m) => ({
    id: p.id,
    tag: m[0],
    href: m[1],
  })),
);
if (enlacesPdfEnProsa.length === 0) {
  skip(
    'todo enlace del cuerpo a un PDF propio lleva la clase que usa el visor y resuelve en dist/',
    'ningún proyecto ni publicación enlaza todavía un PDF propio desde su cuerpo',
  );
} else {
  const enlacesMal = enlacesPdfEnProsa.filter(({ tag, href }) => {
    if (!/class="[^"]*\bvisor-abrir\b[^"]*"/.test(tag)) return true;
    let decodificado;
    try {
      decodificado = decodeURI(href);
    } catch {
      return true;
    }
    return !existsSync(join(DIST, decodificado.replace(/^\//, '')));
  });
  check(
    'todo enlace del cuerpo a un PDF propio lleva la clase que usa el visor y resuelve en dist/',
    enlacesMal.length === 0,
    enlacesMal.map((e) => `${e.id}: ${e.href}`).join(' · '),
  );
}

console.log('\nAlcance del CSS en set:html');
// Lo que se inserta con set:html no recibe la marca de alcance de Astro, igual
// que lo que crea el script. Sus estilos tienen que estar sin alcance o la
// página se ve casi bien y nada avisa.
const INYECTADAS = [
  'panel',
  'panel-t',
  'panel-d',
  'chips',
  'chip',
  'panels',
  'row-go',
  'stack-heat',
  'stack-celda',
  'stack-nombre',
  'stack-usos',
  'stack-leyenda',
  'stack-leyenda-t',
  'stack-swatch',
  'nivel-1',
  'nivel-2',
  'nivel-3',
  'nivel-4',
  'nivel-5',
];
for (const cls of INYECTADAS) {
  const suelta = new RegExp('\\.' + cls + '(?![\\w-])(?!\\[data-astro-cid)');
  check(
    'sin alcance: .' + cls,
    suelta.test(css),
    'lo inserta set:html y nunca recibe la marca de alcance',
  );
}

console.log('\nTerminal');
// Los datos que la terminal necesita para navegar sin recargar. Si no se
// generan, cada comando cae a una navegación normal y nadie se entera de que
// la mitad de la fase no está haciendo nada.
const indicePath = join(DIST, 'indice.json');
check('indice.json generado', existsSync(indicePath));
const indice = existsSync(indicePath) ? JSON.parse(readFileSync(indicePath, 'utf8')) : {};
check(
  'el índice trae secciones, entradas y stack',
  Array.isArray(indice.secciones) && indice.entradas && Array.isArray(indice.stack),
);
check(
  'las entradas del índice son las mismas del sitio',
  (indice.entradas?.proyectos || []).length === proyectosSrc.length &&
    (indice.entradas?.publicaciones || []).length === publicacionesSrc.length,
  `índice: ${indice.entradas?.proyectos?.length ?? 0} proyectos, ${indice.entradas?.publicaciones?.length ?? 0} publicaciones · fuente: ${proyectosSrc.length} proyectos, ${publicacionesSrc.length} publicaciones`,
);

// El prototipo tenía href reales y ningún pushState: navegar dejaba la URL en
// la portada, así que nada era compartible ni indexable.
check('la navegación cambia la URL', /pushState/.test(js));
check('el botón atrás está atendido', /popstate/.test(js));
check(
  'el estado inicial entra al historial',
  /replaceState/.test(js),
  'sin él, el primer «atrás» tras navegar no tiene a dónde volver',
);

// Escribir sin saber qué se puede escribir es la barrera de entrada de
// cualquier terminal.
check('completado con Tab', /Tab/.test(js));
check('historial con las flechas', /ArrowUp/.test(js) && /ArrowDown/.test(js));
check('atajos de sección', /altKey/.test(js));

// El historial de comandos es de la sesión, no un dato que valga la pena
// conservar entre visitas.
check('el historial usa almacenamiento de sesión', /sessionStorage/.test(js));
check('sin almacenamiento persistente', !/localStorage/.test(js));

// La terminal se apoya en el índice, pero la página tiene que servir igual si
// ese índice no llega.
check(
  'la terminal cae a navegación normal sin el índice',
  /location\.href/.test(js),
  'si el índice falla, el servidor renderiza igual cada URL',
);

// El script vive en un .ts para que la verificación de tipos lo alcance. Dentro
// de un .astro no lo revisa nadie.
check('la terminal es un módulo aparte', existsSync('src/scripts/terminal.ts'));
const tsScript = existsSync('src/scripts/terminal.ts')
  ? readFileSync('src/scripts/terminal.ts', 'utf8')
  : '';
check(
  'el componente no lleva lógica suelta',
  readFileSync('src/components/Terminal.astro', 'utf8').includes("import '../scripts/terminal'"),
);
// Un `!` apaga la comprobación justo donde hace falta.
const bangs = tsScript.match(/\w!\.|\w!\)/g) || [];
check('sin aserciones que apaguen la verificación', bangs.length === 0, bangs.join(' '));

// El proyecto va en español neutro, en el producto y en la conversación.
const voseo = /\bprobá\b|\bmirá\b|\bfijate\b|\btenés\b|\bpodés\b|\bhacé\b|\bescribí\b/i;
check('sin voseo en la interfaz', !voseo.test(tsScript) && !voseo.test(html));

// Sin un enlace de vuelta al inicio en la barra lateral no hay forma de volver
// sin escribir un comando, y quien llega de un buscador no sabe que puede
// escribir. El workspace `~` es ese enlace.
check(
  'la barra lateral lleva un enlace de vuelta al inicio',
  /aria-label="Workspaces"[^>]*>[\s\S]*?href="\/"/.test(html),
);

// Sin flex-shrink: 0 el navegador le quita ancho a la barra lateral cuando
// falta espacio, y el texto de cada workspace se aprieta hasta ser ilegible.
check(
  'la barra lateral no puede encogerse',
  /\.sidebar[^{]*\{[^}]*flex:\s*0\s+0/.test(css),
  'sin flex: 0 0 la barra se encoge junto con el contenido',
);

console.log('\nSaltar al contenido (WCAG 2.4.1)');
// El QA de 2026-09-17 contó hasta 13 enlaces de la barra lateral antes del
// contenido en cada página. El primer elemento enfocable del <body> tiene que
// ser el enlace que lo salta, su destino tiene que existir y poder recibir el
// foco (un <main> sin tabindex no lo recibe en todos los navegadores), y el
// enlace tiene que verse al enfocarlo: uno invisible con foco es una trampa.
const sinSalto = paginasHtml
  .map((ruta) => {
    const doc = readFileSync(ruta, 'utf8');
    const cuerpo = doc.slice(doc.indexOf('<body'));
    const primero = cuerpo.match(/<(a|button|input|select|textarea)\b[^>]*>/)?.[0] ?? '';
    const destino = primero.match(/href="#([^"]+)"/)?.[1];
    const ok = destino && new RegExp(`id="${destino}"[^>]*tabindex="-1"|tabindex="-1"[^>]*id="${destino}"`).test(doc);
    return ok ? null : `${relative(DIST, ruta)} (${primero || 'sin enfocables'})`;
  })
  .filter(Boolean);
check('el primer enfocable de cada página salta al contenido', sinSalto.length === 0, sinSalto.join(' · '));
check(
  'el enlace de salto se ve al recibir el foco',
  /\.saltar:focus[^{]*\{[^}]*(clip-path:\s*none|position:\s*(static|fixed))/.test(css),
  'falta una regla .saltar:focus que lo saque de su escondite',
);

// En una pantalla táctil sin teclado, «q volver a proyectos» promete una tecla
// que no existe (QA 2026-09-17). La consulta es la misma con la que
// terminal.ts decide TOUCH: si divergen, una pantalla ve la pista y no tiene
// el atajo, o al revés.
const bloquesTactiles = [...css.matchAll(/@media\s*\(hover:\s*none\)\s*and\s*\(pointer:\s*coarse\)\s*\{([\s\S]*?\})\s*\}/g)].map(
  (m) => m[1],
);
check(
  'las pistas de teclado se ocultan en pantallas táctiles',
  bloquesTactiles.some((b) => /\.eof-acts kbd\s*\{[^}]*display:\s*none/.test(b)),
  'falta .eof-acts kbd { display: none } bajo (hover: none) and (pointer: coarse)',
);
check(
  'terminal.ts detecta lo táctil con la misma consulta',
  /matchMedia\('\(hover: none\) and \(pointer: coarse\)'\)/.test(terminalTs),
);

console.log('\nTítulo y encabezado (WCAG 2.4.2 / 1.3.1)');
// El QA de 2026-09-17 (hallazgo U2) encontró que `cd proyectos` no cambiaba ni
// el <title> ni el <h1>: la pestaña y el encabezado se quedaban con los de la
// portada. La causa era que cada página escribía su título y su lead a mano;
// ahora salen todos de SECCIONES/INICIO en content.ts, y esto comprueba que
// el HTML servido y el índice que consume la navegación sin recargar cuentan
// la misma historia.

check(
  'el índice trae título y lead para el inicio',
  typeof indice.inicio?.titulo === 'string' &&
    indice.inicio.titulo.length > 0 &&
    typeof indice.inicio?.lead === 'string' &&
    indice.inicio.lead.length > 0,
);

const seccionesSinTituloOLead = (indice.secciones || []).filter((s) => !s.titulo || !s.lead);
check(
  'el índice trae título y lead para cada sección',
  Array.isArray(indice.secciones) && indice.secciones.length > 0 && seccionesSinTituloOLead.length === 0,
  seccionesSinTituloOLead.map((s) => s.slug).join(', '),
);

function tituloDe(contenido) {
  return (contenido.match(/<title>([^<]*)<\/title>/) || [])[1] ?? '';
}
function leadDe(contenido) {
  const m = contenido.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  return m ? m[1] : '';
}

const PAGINAS_CON_TITULO_Y_LEAD = [
  ['index.html', indice.inicio],
  ['proyectos.html', (indice.secciones || []).find((s) => s.slug === 'proyectos')],
  ['publicaciones.html', (indice.secciones || []).find((s) => s.slug === 'publicaciones')],
  ['open-source.html', (indice.secciones || []).find((s) => s.slug === 'open-source')],
  ['sobre-mi.html', (indice.secciones || []).find((s) => s.slug === 'sobre-mi')],
  ['contacto.html', (indice.secciones || []).find((s) => s.slug === 'contacto')],
];

const tituloMal = [];
const leadMal = [];
for (const [archivo, esperado] of PAGINAS_CON_TITULO_Y_LEAD) {
  const contenido = leer(archivo);
  const tituloEsperado = esperado?.titulo ?? '';
  const leadEsperado = esperado?.lead ?? '';
  const tituloReal = tituloDe(contenido);
  const leadReal = leadDe(contenido);
  if (!tituloEsperado || tituloReal !== tituloEsperado) {
    tituloMal.push(`${archivo}: "${tituloReal}" ≠ "${tituloEsperado}"`);
  }
  if (!leadEsperado || leadReal !== leadEsperado) {
    leadMal.push(`${archivo}: "${leadReal}" ≠ "${leadEsperado}"`);
  }
}
check('<title> de cada página coincide con el título del índice', tituloMal.length === 0, tituloMal.join(' · '));
check('el h1 de cada página coincide con el lead del índice', leadMal.length === 0, leadMal.join(' · '));

// Comprobación estructural por expresión regular: no sustituye una prueba real
// de teclado/lector de pantalla en el navegador, solo evita que `navegar()`
// vuelva a dejar el <title> y el <h1> de la página anterior tras `cd
// <sección>` o el botón «atrás» (el hallazgo U2 de arriba).
const desdeNavegar = tsScript.slice(tsScript.indexOf('function navegar('));
const cuerpoNavegar = desdeNavegar.slice(0, desdeNavegar.indexOf('\nfunction fragmento'));
check(
  'navegar() actualiza document.title y el h1 tras renderizar',
  /document\.title\s*=/.test(cuerpoNavegar) && /\.innerHTML\s*=/.test(cuerpoNavegar),
  'sin esto, cd <sección> deja la pestaña y el encabezado de la página anterior',
);

console.log('\nBarra lateral');
// El header de pestañas se reemplazó por una barra lateral inspirada en herdr:
// workspaces arriba, documentos abiertos abajo. Cada comprobación de acá existe
// porque se escribió en rojo antes de implementar la barra, siguiendo TDD.

const navSidebarSrc = '<nav[^>]*aria-label="Workspaces"[^>]*>[\\s\\S]*?<\\/nav>';
// El español vive en la raíz y el inglés bajo /en (su portada es /en, sin barra:
// Astro la emite como en.html). Las rutas esperadas dependen del idioma de la
// página que se mira, no de un literal.
const prefijoDe = (archivo) => {
  const r = relative(DIST, archivo).replaceAll('\\', '/');
  return r === 'en.html' || r.startsWith('en/') ? '/en' : '';
};
const workspacesEsperados = (archivo) => {
  const base = prefijoDe(archivo);
  return [base || '/', ...SECCIONES_SLUGS.map((s) => `${base}/${s}`)];
};

function navsDeWorkspaces(contenido) {
  return contenido.match(new RegExp(navSidebarSrc, 'g')) || [];
}

const navFaltanteOMultiple = [];
const navOrdenIncorrecto = [];
for (const archivo of paginasHtml) {
  const contenido = readFileSync(archivo, 'utf8');
  const navs = navsDeWorkspaces(contenido);
  if (navs.length !== 1) {
    navFaltanteOMultiple.push(`${relative(DIST, archivo)} (${navs.length})`);
    continue;
  }
  const hrefs = [...navs[0].matchAll(/<a[^>]*\shref="([^"]+)"/g)].map((m) => m[1]);
  if (JSON.stringify(hrefs) !== JSON.stringify(workspacesEsperados(archivo))) {
    navOrdenIncorrecto.push(`${relative(DIST, archivo)}: ${hrefs.join(' ')}`);
  }
}
check(
  'cada página tiene exactamente un nav[aria-label="Workspaces"]',
  navFaltanteOMultiple.length === 0,
  navFaltanteOMultiple.join(', '),
);
check(
  'los workspaces están en el orden y con las rutas correctas',
  navOrdenIncorrecto.length === 0,
  navOrdenIncorrecto.join(' · '),
);

function navWorkspacesDe(archivo) {
  const contenido = leer(archivo);
  return navsDeWorkspaces(contenido)[0] || '';
}
function actualesDe(navHtml) {
  return [...navHtml.matchAll(/<a[^>]*\shref="([^"]+)"[^>]*\saria-current="(page|location)"/g)];
}

// El workspace actual: exactamente uno por página, y el correcto. Las páginas
// de detalle marcan `location` sobre el workspace padre, no `page`: no son la
// raíz de la sección, son un documento dentro de ella. Los dos casos de
// detalle son «cualquier proyecto» y «cualquier tecnología con página propia»:
// cuál sea no importa, solo que exista al menos uno de cada tipo.
const primerProyectoArchivo = primerProyecto ? `proyectos/${primerProyecto.id}.html` : null;
const primeraPaginaStack = paginasStack.length > 0 ? `stack/${[...paginasStack].sort()[0]}` : null;
const CASOS_ACTUAL = [
  ['index.html', '/', 'page'],
  ['sobre-mi.html', '/sobre-mi', 'page'],
  ['proyectos.html', '/proyectos', 'page'],
  ...(primerProyectoArchivo ? [[primerProyectoArchivo, '/proyectos', 'location']] : []),
  ...(primeraPaginaStack ? [[primeraPaginaStack, '/sobre-mi', 'location']] : []),
  ['publicaciones.html', '/publicaciones', 'page'],
  ['open-source.html', '/open-source', 'page'],
  ['contacto.html', '/contacto', 'page'],
];
if (!primerProyectoArchivo) skip('workspace actual en una página de detalle de proyecto', 'no hay proyectos en este build');
if (!primeraPaginaStack) skip('workspace actual en una página de detalle de tecnología', 'ninguna tecnología tiene página propia en este build');
const actualMal = [];
for (const [archivo, hrefEsperado, tipoEsperado] of CASOS_ACTUAL) {
  const actuales = actualesDe(navWorkspacesDe(archivo));
  const ok =
    actuales.length === 1 && actuales[0][1] === hrefEsperado && actuales[0][2] === tipoEsperado;
  if (!ok) {
    actualMal.push(`${archivo}: ${actuales.map((a) => a[1] + '=' + a[2]).join(',') || 'ninguno'}`);
  }
}
check(
  'exactamente un workspace actual por página, y el correcto',
  actualMal.length === 0,
  actualMal.join(' · '),
);

// «Abiertos»: una página de detalle se sirve a sí misma como el único
// «leyendo», sin depender de JavaScript. Una página de sección no tiene nada
// que ofrecer todavía: el estado vacío.
const abiertosListaSrc = '<ul[^>]*id="sidebar-abiertos-lista"[^>]*>[\\s\\S]*?<\\/ul>';
function abiertosDe(archivo) {
  return (leer(archivo).match(new RegExp(abiertosListaSrc)) || [])[0] || '';
}

const CASOS_DETALLE = [primerProyectoArchivo, primeraPaginaStack].filter(Boolean);
const detalleMal = CASOS_DETALLE.filter((a) => {
  const bloque = abiertosDe(a);
  const items = (bloque.match(/<li/g) || []).length;
  return items !== 1 || !/ab-actual/.test(bloque) || !/leyendo/.test(bloque);
});
check(
  'una página de detalle se sirve como el único «leyendo» en abiertos',
  detalleMal.length === 0,
  CASOS_DETALLE.length === 0 ? 'no hay ninguna página de detalle en este build' : detalleMal.join(', '),
);

const CASOS_SECCION = ['index.html', 'sobre-mi.html', 'proyectos.html', 'publicaciones.html', 'open-source.html', 'contacto.html'];
const seccionMal = CASOS_SECCION.filter((a) => {
  const bloque = abiertosDe(a);
  return !/nada abierto/.test(bloque) || /ab-actual/.test(bloque);
});
check(
  'una página de sección sirve el estado vacío de abiertos',
  seccionMal.length === 0,
  seccionMal.join(', '),
);

// Los conteos de cada subtítulo salen del índice, nunca escritos a mano: si se
// separan, el sitio miente sin que nadie lo haya escrito.
const nProyectosIdx = indice.entradas?.proyectos?.length ?? 0;
const nPublicacionesIdx = indice.entradas?.publicaciones?.length ?? 0;
const subProyectosEsperado = `${nProyectosIdx} ${nProyectosIdx === 1 ? 'proyecto' : 'proyectos'}`;
const subPublicacionesEsperado = `${nPublicacionesIdx} ${nPublicacionesIdx === 1 ? 'publicación' : 'publicaciones'}`;
const navInicio = navWorkspacesDe('index.html');
check(
  'el subtítulo de proyectos cuenta lo que hay en el índice',
  navInicio.includes(subProyectosEsperado),
  `se esperaba "${subProyectosEsperado}"`,
);
check(
  'el subtítulo de publicaciones cuenta lo que hay en el índice',
  navInicio.includes(subPublicacionesEsperado),
  `se esperaba "${subPublicacionesEsperado}"`,
);

console.log('\nOpen source');
// Los aportes a proyectos de otros viven en su propia sección, agrupados por
// área. Todo se deriva de src/content/aportes/*.md, sin nombrar ninguno.
for (const [archivo, base, idx] of [
  ['open-source.html', '', 'indice.json'],
  ['en/open-source.html', '/en', 'en/indice.json'],
]) {
  const pagina = existsSync(join(DIST, archivo)) ? leer(archivo) : '';
  const datos = JSON.parse(leer(idx));
  check(
    `${archivo}: el índice y la página traen cada aporte publicado`,
    pagina !== '' &&
      (datos.entradas?.['open-source'] ?? []).length === aportesSrc.length &&
      aportesSrc.every((a) => pagina.includes(`id="${a.id}"`)),
  );
  check(
    `${archivo}: hay un grupo por cada área con aportes, y solo esos`,
    JSON.stringify([...pagina.matchAll(/data-area="([^"]+)"/g)].map((m) => m[1]).sort()) ===
      JSON.stringify([...new Set(aportesSrc.map((a) => a.data.area))].sort()),
  );
  const sinEnlace = aportesSrc.flatMap((a) =>
    (a.data.proyectos ?? []).filter((id) => !pagina.includes(`href="${base}/proyectos/${id}"`)),
  );
  check(`${archivo}: cada proyecto relacionado enlaza a su ficha`, pagina !== '' && sinEnlace.length === 0, sinEnlace.join(', '));
}
const relacionadosRotos = ['src/content/aportes', 'src/content/aportes/en']
  .flatMap(listarColeccionMd)
  .filter((a) => !a.data.borrador)
  .flatMap((a) => (a.data.proyectos ?? []).filter((id) => !proyectosSrc.some((p) => p.id === id)));
check('los proyectos relacionados de un aporte existen y están publicados', relacionadosRotos.length === 0, relacionadosRotos.join(', '));
check(
  'el listado del inicio cuenta los aportes',
  aportesSrc.length === 0 ||
    new RegExp(`href="/open-source">open-source/</a></td>\\s*<td class="c">${aportesSrc.length}</td>`).test(html),
);
check(
  '/sobre-mi enlaza a la sección open source y no la repite',
  /href="\/open-source"/.test(leer('sobre-mi.html').match(/<main[\s\S]*<\/main>/)?.[0] ?? '') &&
    !/id="open-source"/.test(leer('sobre-mi.html')),
);

// El header de pestañas es historia: si algo de su marcado sobrevive, es que
// quedó a medio migrar.
check('el header de pestañas desapareció', !/id="tabs"/.test(html) && !/class="marca"/.test(html));

// El guion del lado del cliente vive en su propio módulo, igual que la
// terminal, para que `tsc` lo revise.
const sidebarTsPath = 'src/scripts/sidebar.ts';
check('src/scripts/sidebar.ts existe', existsSync(sidebarTsPath));
const sidebarTs = existsSync(sidebarTsPath) ? readFileSync(sidebarTsPath, 'utf8') : '';
const totalSessionStorageSidebar = (sidebarTs.match(/sessionStorage\./g) || []).length;
const tryBlocksSidebar = sidebarTs.match(/try\s*\{[\s\S]*?\}\s*catch/g) || [];
const sessionStorageEnTry = tryBlocksSidebar.reduce(
  (n, b) => n + (b.match(/sessionStorage\./g) || []).length,
  0,
);
check(
  'todo acceso a sessionStorage en sidebar.ts va dentro de un try',
  totalSessionStorageSidebar > 0 && totalSessionStorageSidebar === sessionStorageEnTry,
  `${sessionStorageEnTry} de ${totalSessionStorageSidebar} dentro de un try`,
);

console.log('\nSidebar: nombre accesible solo con role (axe aria-prohibited-attr)');
// axe marca aria-prohibited-attr cuando un aria-label es estático sobre un
// elemento sin role: no hay «rol + nombre» que anunciar si no hay rol. El
// nombre solo tiene sentido mientras sidebar.ts declara role="dialog" para la
// cortina móvil (ver abrir()/cerrar() más abajo).
const sidebarConAriaEstatico = paginasHtml.filter((ruta) => {
  const etiqueta = readFileSync(ruta, 'utf8').match(/<div id="sidebar"[^>]*>/)?.[0] ?? '';
  return /\s(aria-label|aria-labelledby)=/.test(etiqueta);
});
check(
  'ningún #sidebar servido lleva aria-label/aria-labelledby estático',
  sidebarConAriaEstatico.length === 0,
  sidebarConAriaEstatico.map((r) => relative(DIST, r)).join(', '),
);

// Comprobación estructural sobre el fuente .ts, no una prueba de navegador:
// aquí no corre ningún script, solo se ata que aria-label se declare junto con
// role/aria-modal en el mismo bloque de apertura, y se retire junto con ellos
// en el mismo bloque de cierre — para que nunca quede el nombre sin el rol.
const bloqueAbrirSidebar = sidebarTs.slice(
  sidebarTs.indexOf('function abrir('),
  sidebarTs.indexOf('function cerrar('),
);
const bloqueCerrarSidebar = sidebarTs.slice(
  sidebarTs.indexOf('function cerrar('),
  sidebarTs.indexOf('function estaAbierta('),
);
check(
  'abrir() declara aria-label junto con role="dialog"',
  /setAttribute\('role',\s*'dialog'\)/.test(bloqueAbrirSidebar) &&
    /setAttribute\('aria-label',\s*\S/.test(bloqueAbrirSidebar),
);
check(
  'cerrar() retira aria-label junto con role/aria-modal',
  /removeAttribute\('role'\)/.test(bloqueCerrarSidebar) &&
    /removeAttribute\('aria-modal'\)/.test(bloqueCerrarSidebar) &&
    /removeAttribute\('aria-label'\)/.test(bloqueCerrarSidebar),
);

console.log('\nBarra lateral (retoque visual)');
// Estas comprobaciones nacieron de una revisión visual sobre capturas de
// pantalla, no de una regresión de comportamiento: el HTML era válido y el
// script funcionaba, pero el navegador dibujaba viñetas y dos columnas con
// indentaciones distintas. Se leen contra la hoja de estilos porque ahí es
// donde vive el fallo — el marcado no deja ningún rastro de una lista sin
// resetear.

check(
  'las listas de la barra lateral resetean list-style',
  /\.sidebar\s+ul\s*\{[^}]*list-style:\s*none/.test(css),
  'sin el reseteo, el navegador dibuja • en cada fila (el fallo real: el nav de workspaces no llevaba la clase que traía el reseteo)',
);

// El mismo fallo se repitió dos veces en esta ronda: una regla de CSS
// correcta que apunta a una clase que el elemento nunca llevó. Esta
// comprobación ata el nav al selector real que usa su relleno, para que un
// tercer descuido de este tipo no vuelva a pasar en silencio.
check(
  'el nav de workspaces lleva la clase que le da su relleno',
  /<nav id="sidebar-workspaces" class="sidebar-workspaces"/.test(html),
  'sin la clase, .sidebar-workspaces { padding: ... } nunca se aplica y la fila queda pegada al borde',
);

// Desde que la marca es un dibujo, «JBMLL» ya no es el texto del enlace sino
// su nombre accesible: lo que esta comprobación protege es que la marca siga
// existiendo, nombrando al sitio y llevando al inicio, no la forma de
// escribirla.
check(
  'la marca JBMLL vuelve a estar en la barra lateral, enlazada al inicio',
  /<a class="sidebar-marca"[^>]*href="\/"/.test(marcaHtml) && /aria-label="[^"]*JBMLL/.test(marcaHtml),
  marcaHtml.slice(0, 100),
);

// La marca vive fuera del nav[aria-label="Workspaces"]: si estuviera dentro,
// sería un sexto enlace y rompería el orden de los cinco workspaces que ya
// comprueba la sección «Barra lateral».
check(
  'la marca no es parte de la lista de workspaces',
  !/sidebar-marca/.test(navInicio),
);

check(
  'la columna de glifo tiene un ancho fijo, igual en workspaces y abiertos',
  /\.ws-glifo\s*,\s*\.ab-glifo\s*\{[^}]*width:\s*2ch/.test(css),
  'sin un ancho compartido, ✓ y ◉ no alinean con el resto de la fila',
);

console.log('\nStatusline');

check(
  'la statusline ya no vive dentro de la columna de lectura (.wrap)',
  !/<div class="status">\s*<div class="wrap">/.test(html),
  '.wrap la centraba en una columna de 96ch, desalineada de la barra lateral',
);

check(
  'la statusline cuenta documentos abiertos, no un total de secciones escrito a mano',
  /id="st-abiertos"[^>]*>\d+\s+(?:abierto|abiertos)</.test(html) && !/\d+\s+secciones</.test(html),
);

// `clear` en una terminal vacía la pantalla. En un sitio web eso deja al
// visitante en un callejón sin salida, así que vuelve al inicio.
check(
  'clear vuelve al inicio, no al vacío',
  /function reiniciar/.test(tsScript) && !/scroll\.replaceChildren/.test(tsScript),
  'los nombres locales no sobreviven al minificado: se comprueba en el fuente',
);

// Una sección de tipo página no es una lista: su contenido lo arma el servidor.
// Renderizarla en el cliente deja un prompt donde no pasó nada.
check(
  'solo las colecciones se listan en el cliente',
  /tipo !== 'coleccion'/.test(tsScript) && /coleccion/.test(js),
  'una sección de tipo página tiene que navegarse de verdad',
);

console.log('\nBlindaje');
// Cloudflare Pages sirve las cabeceras desde este archivo. Si no viaja dentro
// de dist/, el sitio se despliega sin ninguna protección y responde igual.
const headersPath = join(DIST, '_headers');
check('_headers desplegado', existsSync(headersPath), 'sin él Cloudflare no aplica ninguna cabecera');
const headers = existsSync(headersPath) ? readFileSync(headersPath, 'utf8') : '';
for (const h of [
  'Content-Security-Policy',
  'Strict-Transport-Security',
  'X-Content-Type-Options',
  'X-Frame-Options',
  'Referrer-Policy',
  'Permissions-Policy',
]) {
  check('cabecera ' + h, new RegExp('^\\s*' + h + ':', 'm').test(headers));
}

// Una sola concesión de más vuelve la CSP decorativa, y el navegador no se
// queja: sigue cargando todo igual.
const scriptSrc = (headers.match(/script-src[^;]*/) || [''])[0];
for (const flojo of ["'unsafe-inline'", "'unsafe-eval'", '*']) {
  check('script-src sin ' + flojo, scriptSrc !== '' && !scriptSrc.includes(flojo));
}

// El visor incrusta un PDF del propio origen con <object>: sin object-src la
// CSP hereda default-src 'none' y el navegador lo bloquea en silencio, con el
// panel abriéndose vacío. Se concede solo 'self' — nada de blob:, data: ni un
// origen ajeno — para no abrir más de lo que este archivo necesita.
// Solo la línea de la cabecera, no todo el archivo: los comentarios que
// explican cada directiva la nombran, y buscar en el archivo entero encontraba
// el comentario antes que la política. Lo aprendí rompiendo esta comprobación.
const cspSitioLinea = (headers.match(/^\s*Content-Security-Policy:.*$/m) || [''])[0];
const objectSrc = (cspSitioLinea.match(/object-src[^;]*/) || [''])[0];
check(
  "CSP del sitio: object-src 'self' (y nada más ancho)",
  objectSrc.trim() === "object-src 'self'",
  objectSrc || '(sin object-src: el <object> del visor se bloquearía)',
);

// object-src no alcanza: Chromium pinta el PDF incrustado dentro de un marco
// propio, así que la política también tiene que permitir enmarcar el propio
// origen. En producción, sin esto, el visor caía a su enlace de emergencia con
// «El navegador no pudo mostrar el PDF» — y no se veía en local, porque astro
// preview no aplica public/_headers. Esta comprobación existe por ese fallo.
const frameSrc = (cspSitioLinea.match(/frame-src[^;]*/) || [''])[0];
check(
  "CSP del sitio: frame-src 'self' (el PDF incrustado se pinta en un marco)",
  frameSrc.trim() === "frame-src 'self'",
  frameSrc || '(sin frame-src: el PDF del visor queda bloqueado en producción)',
);

// Y frame-src tampoco alcanza solo: Cloudflare Pages aplica las cabeceras a
// todas las respuestas, así que el PDF llegaba con el `frame-ancestors 'none'`
// del sitio y se negaba a ser enmarcado por la propia página que lo incrusta.
// La regla de /media/* lo permite desde este origen y nada más. Verificado en
// el despliegue de vista previa, que es el único sitio donde estas cabeceras
// existen de verdad.
const bloqueMedia = (headers.match(/\n\/media\/\*\n([\s\S]*?)(?=\n\/\S|\n#|\n*$)/) || [])[1] || '';
check('_headers trae un bloque /media/*', bloqueMedia !== '');
check(
  'los medios se pueden enmarcar desde el propio origen, y solo desde ahí',
  /frame-ancestors 'self'/.test(bloqueMedia) && /^\s*!\s*Content-Security-Policy\s*$/m.test(bloqueMedia),
  bloqueMedia.trim().split('\n').join(' · ') || '(sin bloque)',
);
check(
  'los medios no heredan X-Frame-Options: DENY',
  /^\s*!\s*X-Frame-Options\s*$/m.test(bloqueMedia) && /X-Frame-Options:\s*SAMEORIGIN/.test(bloqueMedia),
  'un DENY heredado bloquea el marco igual que la CSP en los navegadores que no la leen',
);

// Un script en línea obligaría a aflojar la CSP. define:vars lo produce sin
// avisar y la página se ve idéntica, hasta que en producción queda bloqueado.
const inline = (html.match(/<script(?![^>]*\ssrc=)[^>]*>/g) || []).filter(
  (t) => !/type="application\/(ld\+json|json)"/.test(t),
);
check('sin scripts en línea', inline.length === 0, inline.join(' '));
check('sin estilos en línea', !/<style[\s>]/.test(html));
// Un atributo style= también lo bloquea style-src, y no deja rastro visible:
// el estilo simplemente no se aplica. Es más fácil de colar que un <style>.
const atributos = html.match(/\sstyle="[^"]*"/g) || [];
check('sin atributos style=', atributos.length === 0, atributos.join(' '));

// La comprobación de arriba solo mira index.html. El mapa de calor del stack
// pinta sus niveles con clases (.nivel-1…5) precisamente porque un atributo
// style= también lo bloquea style-src y no deja rastro visible: el barrido
// tiene que cubrir todas las páginas del sitio, no solo la de inicio.
const atributosStyleSitio = [];
for (const archivo of paginasHtml) {
  const encontrados = readFileSync(archivo, 'utf8').match(/\sstyle="[^"]*"/g) || [];
  if (encontrados.length > 0) atributosStyleSitio.push(`${relative(DIST, archivo).replace(/\\/g, '/')}: ${encontrados.length}`);
}
check(
  'sin atributos style= en ninguna página del sitio',
  atributosStyleSitio.length === 0,
  atributosStyleSitio.join(' · '),
);
check('script servido como archivo', /<script[^>]+src="\/_astro\/[^"]+\.js"/.test(html));

// La versión exacta del framework es una pista gratis para quien busca un CVE.
check('sin meta generator', !/name="generator"/.test(html));

console.log('\nPerfil editable (CMS)');
// El perfil deja de ser un literal en TypeScript y pasa a vivir en
// src/content/perfil.yaml: un CMS basado en Git (Sveltia, en una PR futura)
// puede editar YAML pero no TypeScript. Los cálculos que sí son código — el
// teléfono legible, los enlaces de contacto — se quedan en src/data/perfil.ts,
// pero el dato en sí no puede seguir ahí, o el CMS no tendría nada que editar.
const perfilYamlPath = 'src/content/perfil.yaml';
const perfilYamlExiste = existsSync(perfilYamlPath);
check('src/content/perfil.yaml existe', perfilYamlExiste);
const perfilYaml = perfilYamlExiste ? readFileSync(perfilYamlPath, 'utf8') : '';
check('el YAML declara la entrada "perfil"', /^perfil:/m.test(perfilYaml));

// Se lee con una expresión regular y no con un parser de YAML: el archivo es
// plano (una sola entrada, campos escalares) y así la comprobación no suma una
// dependencia solo para leer cinco líneas.
function leerCampoYaml(campo) {
  const m = perfilYaml.match(new RegExp(`^\\s*${campo}:\\s*['"]?([^'"\\n]+?)['"]?\\s*$`, 'm'));
  return m ? m[1].trim() : '';
}
const correoYaml = leerCampoYaml('correo');
const telefonoYaml = leerCampoYaml('telefono');
const githubYaml = leerCampoYaml('github');
const linkedinYaml = leerCampoYaml('linkedin');
const orcidYaml = leerCampoYaml('orcid');
check(
  'el YAML trae correo, teléfono, github, linkedin y orcid',
  [correoYaml, telefonoYaml, githubYaml, linkedinYaml, orcidYaml].every((v) => v.length > 0),
);

const perfilTsPath = 'src/data/perfil.ts';
const perfilTsExiste = existsSync(perfilTsPath);
const perfilTs = perfilTsExiste ? readFileSync(perfilTsPath, 'utf8') : '';

// Cada comprobación exige que el YAML ya tenga el dato (si no lo tiene, no hay
// nada que comparar y la migración no terminó) y que ese mismo valor no
// aparezca también escrito en el código.
const sinLiteral = (valor) => perfilYamlExiste && valor.length > 0 && (!perfilTsExiste || !perfilTs.includes(valor));
check('src/data/perfil.ts no repite el correo del perfil', sinLiteral(correoYaml));
check('src/data/perfil.ts no repite el teléfono del perfil', sinLiteral(telefonoYaml));
check('src/data/perfil.ts no repite el usuario de GitHub del perfil', sinLiteral(githubYaml));
check('src/data/perfil.ts no repite el usuario de LinkedIn del perfil', sinLiteral(linkedinYaml));
check('src/data/perfil.ts no repite el ORCID del perfil', sinLiteral(orcidYaml));

console.log('\nPanel de administración (CMS)');
// Sveltia CMS vive en public/admin/ y se sirve tal cual desde dist/admin/: es
// HTML y YAML estáticos, sin paso de compilación propio. Estas comprobaciones
// se escribieron antes de crear los archivos (TDD): corridas contra un dist/
// sin /admin/ fallaban todas, y solo entonces se implementó el panel.
const adminHtmlPath = join(DIST, 'admin', 'index.html');
const adminHtmlExiste = existsSync(adminHtmlPath);
check('dist/admin/index.html existe', adminHtmlExiste);
const adminHtml = adminHtmlExiste ? readFileSync(adminHtmlPath, 'utf8') : '';
check('el panel pide noindex', /<meta\s+name="robots"\s+content="noindex"/.test(adminHtml));

// Mismo criterio que «Blindaje» más arriba, aplicado a esta página aparte: un
// script en línea sin src, o cualquier estilo en línea, rompería la CSP
// propia del panel (script-src/style-src sin 'unsafe-inline' para script).
const adminInlineScripts = (adminHtml.match(/<script(?![^>]*\ssrc=)[^>]*>/g) || []).filter(
  (t) => !/type="application\/(ld\+json|json)"/.test(t),
);
check(
  'el panel no lleva scripts en línea',
  adminHtmlExiste && adminInlineScripts.length === 0,
  adminInlineScripts.join(' '),
);
check('el panel no lleva <style>', adminHtmlExiste && !/<style[\s>]/.test(adminHtml));
const adminAtributosStyle = adminHtml.match(/\sstyle="[^"]*"/g) || [];
check(
  'el panel no lleva atributos style=',
  adminHtmlExiste && adminAtributosStyle.length === 0,
  adminAtributosStyle.join(' '),
);

// El bundle de Sveltia lo copia scripts/copiar-admin.mjs antes del build
// (hook prebuild/predev): si ese paso no corrió, el <script src="..."> del
// panel apunta a un archivo que no existe en dist/.
const adminBundleSrc = (adminHtml.match(/<script\s+src="([^"]+)"/) || [])[1] || '';
check(
  'el panel referencia un bundle propio, no unpkg ni ningún otro CDN',
  adminBundleSrc.startsWith('/admin/'),
  adminBundleSrc || '(sin script)',
);
check(
  'el bundle referenciado existe en dist/',
  adminBundleSrc !== '' && existsSync(join(DIST, adminBundleSrc.replace(/^\//, ''))),
  adminBundleSrc,
);

const adminConfigPath = join(DIST, 'admin', 'config.yml');
const adminConfigExiste = existsSync(adminConfigPath);
check('dist/admin/config.yml existe', adminConfigExiste);
const cmsConfig = adminConfigExiste ? parseYaml(readFileSync(adminConfigPath, 'utf8')) : {};

check('el backend del CMS es github', cmsConfig.backend?.name === 'github');
// El nombre del repositorio ("jbmll-web") es infraestructura fija, no lo edita
// el CMS: se deja literal. El usuario sí es un dato del perfil y se deriva.
const repoEsperado = `${githubEsperado}/jbmll-web`;
check(
  `el repositorio es ${repoEsperado || '(perfil.yaml sin github)'}`,
  githubEsperado.length > 0 && cmsConfig.backend?.repo === repoEsperado,
  cmsConfig.backend?.repo ?? '(sin repo)',
);
check('la rama es main', cmsConfig.backend?.branch === 'main');
check(
  'solo se permite iniciar sesión con token (sin worker de OAuth)',
  Array.isArray(cmsConfig.backend?.auth_methods) &&
    cmsConfig.backend.auth_methods.length === 1 &&
    cmsConfig.backend.auth_methods[0] === 'token',
);

// --- Cada colección de content.config.ts tiene su espejo en el CMS --------
// No hay forma de importar Zod desde un script plano de Node para leer los
// esquemas de verdad, así que esto lee el FUENTE de content.config.ts con
// expresiones regulares: busca el bloque `schema: z.object({ ... })` de cada
// colección (contando llaves, para no cortarlo a mitad — una `{` de un
// cuantificador de regex como `{4}` siempre trae su `}` en la misma línea, así
// que el conteo total no se desalinea) y de ahí extrae los nombres de campo de
// nivel superior. Funciona porque en este archivo cada campo de cada esquema
// se escribe en su propia línea indentada exactamente 4 espacios —
// `    <nombre>: z.algo(...)` o `    <nombre>: mes` (el validador de mes
// compartido no empieza con `z.`, así que la búsqueda se ata a la columna, no
// al prefijo) — y ninguno de los siete esquemas anida un z.object() dentro de
// otro: si eso cambiara, esta comprobación tendría que cambiar con ello. Es
// una lectura posicional del código fuente, no un analizador real de
// TypeScript/Zod.
const configTs = readFileSync('src/content.config.ts', 'utf8');

function nombresDeEsquema(nombreConst) {
  const inicioConst = configTs.search(new RegExp(`const ${nombreConst} = defineCollection\\(`));
  if (inicioConst === -1) return null;
  const marcaSchema = 'schema: z.object({';
  const idx = configTs.indexOf(marcaSchema, inicioConst);
  if (idx === -1) return null;
  const inicioLlave = idx + marcaSchema.length - 1;
  let profundidad = 0;
  let fin = -1;
  for (let i = inicioLlave; i < configTs.length; i++) {
    if (configTs[i] === '{') profundidad++;
    else if (configTs[i] === '}') {
      profundidad--;
      if (profundidad === 0) {
        fin = i;
        break;
      }
    }
  }
  if (fin === -1) return null;
  const bloque = configTs.slice(inicioLlave, fin + 1);
  return [...bloque.matchAll(/^ {4}(\w+):/gm)].map((m) => m[1]);
}

// Nombre de constante en content.config.ts → cómo llegar hasta el arreglo de
// nombres de campo del CMS que hay que comparar contra ese esquema. Tres
// colecciones necesitan «desenvolver» un nivel antes de comparar: ver los
// comentarios de cada una.
const COLECCIONES_CMS = [
  { astro: 'experiencia', campos: () => cmsConfig.collections?.find((c) => c.name === 'experiencia')?.fields?.map((f) => f.name) },
  // «body» no es una clave del esquema: es la prosa que va fuera del
  // frontmatter y que el sitio renderiza en la página de detalle. Se excluye de
  // la comparación, igual que en «paginas».
  {
    astro: 'proyectos',
    campos: () =>
      cmsConfig.collections
        ?.find((c) => c.name === 'proyectos')
        ?.fields?.map((f) => f.name)
        .filter((n) => n !== 'body'),
  },
  {
    astro: 'publicaciones',
    campos: () =>
      cmsConfig.collections
        ?.find((c) => c.name === 'publicaciones')
        ?.fields?.map((f) => f.name)
        .filter((n) => n !== 'body'),
  },
  { astro: 'educacion', campos: () => cmsConfig.collections?.find((c) => c.name === 'educacion')?.fields?.map((f) => f.name) },
  {
    astro: 'aportes',
    campos: () =>
      cmsConfig.collections
        ?.find((c) => c.name === 'aportes')
        ?.fields?.map((f) => f.name)
        .filter((n) => n !== 'body'),
  },
  {
    // Colección de archivos: sus entradas comparten el mismo conjunto de
    // campos de frontmatter. "body" es el contenido Markdown fuera del
    // frontmatter — no es una clave del esquema de Zod — así que se excluye a
    // propósito de la comparación.
    astro: 'paginas',
    campos: () => {
      const archivos = cmsConfig.collections?.find((c) => c.name === 'paginas')?.files || [];
      const conjuntos = archivos.map((a) => (a.fields || []).map((f) => f.name).filter((n) => n !== 'body'));
      if (conjuntos.length === 0) return null;
      const mismos = conjuntos.every(
        (c) => JSON.stringify([...c].sort()) === JSON.stringify([...conjuntos[0]].sort()),
      );
      return mismos ? conjuntos[0] : ['(los archivos de "paginas" no comparten los mismos campos)'];
    },
  },
  {
    // El archivo es un arreglo YAML en la raíz, sin clave que lo envuelva: los
    // campos que hay que comparar son los del campo `list` con `root: true`,
    // no el nombre de ese campo.
    astro: 'certificaciones',
    campos: () => {
      const archivo = cmsConfig.collections?.find((c) => c.name === 'certificaciones')?.files?.[0];
      const listaRaiz = archivo?.fields?.find((f) => f.widget === 'list' && f.root === true);
      return listaRaiz?.fields?.map((f) => f.name);
    },
  },
  {
    // perfil.yaml envuelve sus campos en una sola clave de nivel superior
    // ("perfil:"), reproducida con un campo widget:object del mismo nombre:
    // los campos que hay que comparar son sus subcampos, no "perfil" mismo.
    astro: 'perfil',
    campos: () => {
      const singleton = cmsConfig.singletons?.find((s) => s.name === 'perfil');
      const objeto = singleton?.fields?.find((f) => f.name === 'perfil' && f.widget === 'object');
      return objeto?.fields?.map((f) => f.name);
    },
  },
  {
    // Igual que «perfil»: perfil.en.yaml envuelve sus campos en "perfil:".
    astro: 'perfilEn',
    campos: () => {
      const singleton = cmsConfig.singletons?.find((s) => s.name === 'perfilEn');
      const objeto = singleton?.fields?.find((f) => f.name === 'perfil' && f.widget === 'object');
      return objeto?.fields?.map((f) => f.name);
    },
  },
];

// export const collections = { paginas, experiencia, ... }; — la lista real de
// colecciones que Astro compila, para no dar por hecho a mano cuáles son
// «todas».
const exportBloque = (configTs.match(/export const collections = \{([\s\S]*?)\};/) || [])[1] || '';
const coleccionesAstro = [...exportBloque.matchAll(/(\w+)/g)].map((m) => m[1]);

const sinEspejo = coleccionesAstro.filter((c) => !COLECCIONES_CMS.some((m) => m.astro === c));
check('toda colección de content.config.ts tiene su espejo en el CMS', sinEspejo.length === 0, sinEspejo.join(', '));

for (const { astro, campos } of COLECCIONES_CMS) {
  const esperados = nombresDeEsquema(astro);
  const reales = adminConfigExiste ? campos() : null;
  const ok =
    Array.isArray(esperados) &&
    Array.isArray(reales) &&
    JSON.stringify([...esperados].sort()) === JSON.stringify([...reales].sort());
  check(
    `"${astro}": los campos del CMS son los mismos que los del esquema`,
    ok,
    `esquema: ${(esperados || []).join(', ') || '¿?'} · cms: ${(reales || []).join(', ') || '¿?'}`,
  );
}

console.log('\nPanel de administración: cabeceras');
const headersSrc = readFileSync('public/_headers', 'utf8');
const bloqueAdmin = (headersSrc.match(/\n\/admin\/\*\n([\s\S]*?)(?=\n\/\S|\n*$)/) || [])[1] || '';
check('_headers trae un bloque /admin/*', bloqueAdmin !== '');
check('el bloque /admin/* desprende la CSP heredada', /^\s*!\s*Content-Security-Policy\s*$/m.test(bloqueAdmin));
const cspAdmin = (bloqueAdmin.match(/^\s*Content-Security-Policy:\s*(.+)$/m) || [])[1] || '';
check(
  'la CSP del panel declara connect-src con la API de GitHub',
  /connect-src[^;]*\bhttps:\/\/api\.github\.com\b/.test(cspAdmin),
  cspAdmin || '(sin CSP propia)',
);
// La intención de esta comprobación es que el bundle del panel venga del
// propio origen y no de un CDN, y eso lo decide script-src, no la CSP entera:
// unpkg sí está permitido en connect-src, donde Sveltia consulta su versión
// publicada (ver el comentario de public/_headers). Mirar la CSP completa
// confundía las dos cosas y daba rojo por un permiso que sí queremos.
const scriptSrcAdmin = (cspAdmin.match(/script-src([^;]*)/) || [])[1] || '';
check(
  'el panel no carga su bundle de un CDN: script-src solo permite el propio origen',
  scriptSrcAdmin.trim() === "'self'",
  scriptSrcAdmin.trim() || '(sin script-src)',
);
check('_headers también cubre /admin, sin barra ni comodín', /\n\/admin\n/.test(headersSrc));

const bloqueSitio = (headersSrc.match(/\n\/\*\n([\s\S]*?)(?=\n\/\S|\n*$)/) || [])[1] || '';
const cspSitio = (bloqueSitio.match(/^\s*Content-Security-Policy:\s*(.+)$/m) || [])[1] || '';
check(
  'la CSP del resto del sitio sigue con script-src \'self\' y sin unsafe-inline',
  /script-src[^;]*'self'/.test(cspSitio) && !/script-src[^;]*unsafe-inline/.test(cspSitio),
  cspSitio || '(sin CSP)',
);

console.log('\nPanel de administración: rastreo e indexación');
const robotsTxt = readFileSync('public/robots.txt', 'utf8');
check('robots.txt no permite rastrear /admin/', /^Disallow:\s*\/admin\/\s*$/m.test(robotsTxt));
check('el panel no aparece en el sitemap generado', !sitemap.includes('/admin'));

console.log('\nVisor de certificados');
// El marcado del panel flotante vive una sola vez en src/components/Visor.astro
// —vacío y cerrado por defecto—, incluido en /sobre-mi junto a la tabla que lo
// abre; scripts/visor.ts lo llena al vuelo con el archivo de la certificación
// que se pulsó. Estas comprobaciones se escribieron en rojo antes de crear
// Visor.astro y el campo `archivo` (TDD): sin ellos, todo lo de abajo fallaba.
// Ninguna nombra una certificación concreta: todo se deriva de
// src/content/certificaciones.yaml, igual que el resto del archivo.

const dialogs = [...sobreMi.matchAll(/<dialog\b[^>]*>/g)].map((m) => m[0]);
check('/sobre-mi renderiza exactamente un <dialog>', dialogs.length === 1, `${dialogs.length} encontrados`);
const dialogTag = dialogs[0] || '';
check(
  'el <dialog> no trae el atributo open: cerrado por defecto',
  dialogs.length === 1 && !/\sopen(?=[\s=>])/.test(dialogTag),
  dialogTag,
);

const labelledbyId = (dialogTag.match(/aria-labelledby="([^"]+)"/) || [])[1] || '';
check(
  'el <dialog> declara un nombre accesible (aria-labelledby) que apunta a un elemento que existe',
  labelledbyId !== '' && new RegExp(`id="${labelledbyId}"`).test(sobreMi),
  labelledbyId || '(sin aria-labelledby)',
);

const bloqueVisor = (sobreMi.match(/<dialog\b[^>]*>[\s\S]*?<\/dialog>/) || [''])[0];
const botonesVisor = bloqueVisor.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) || [];
check(
  'el visor trae exactamente un botón de cerrar, con nombre accesible propio',
  botonesVisor.length === 1 && /aria-label="[^"]+"/.test(botonesVisor[0] || ''),
  botonesVisor.join(' · '),
);
check('el visor ofrece la pista de cerrar con Esc', /Esc/.test(bloqueVisor), bloqueVisor);

// El esquema (content.config.ts) es la fuente de verdad de qué certificación
// trae `archivo`, `url` o `credencial`.
const certificacionesSrc = parseYaml(readFileSync('src/content/certificaciones.yaml', 'utf8')) ?? [];
const conArchivo = certificacionesSrc.filter((c) => c.archivo);
const conUrl = certificacionesSrc.filter((c) => c.url);
const conCredencial = certificacionesSrc.filter((c) => c.credencial);
// El visor también abre el título de cada entrada de educación que trae archivo.
const educacionConArchivo = listarColeccionMd('src/content/educacion').filter((e) => e.data.archivo);

// Mismo criterio que rutaMedia() en src/lib/render.ts: una ruta ya codificada
// (con un '%XX') se deja tal cual, para no codificarla dos veces.
const rutaMedia = (ruta) => (/%[0-9a-fA-F]{2}/.test(ruta) ? ruta : encodeURI(ruta));
const escRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Un enlace puede llevar <span> dentro (la marca de «se abre en pestaña nueva»).
const anchorsSobreMi = [...sobreMi.matchAll(/<a\b[^>]*>(?:[^<]|<span\b[^>]*>[^<]*<\/span>)*<\/a>/g)].map((m) => m[0]);
const anchorParaHref = (href) => anchorsSobreMi.find((a) => a.includes(`href="${href}"`));

const versRenderizados = anchorsSobreMi.filter((a) => /class="[^"]*\bvisor-abrir\b[^"]*"/.test(a));
if (conArchivo.length === 0) {
  skip('cada certificación con archivo (y solo esas) renderiza su enlace [ver]', 'ninguna certificación trae archivo en este build');
  skip('el enlace [ver] incluye el nombre de la certificación en su nombre accesible', 'ninguna certificación trae archivo en este build');
} else {
  check(
    'cada certificación con archivo (y solo esas) renderiza su enlace [ver]',
    versRenderizados.length === conArchivo.length + educacionConArchivo.length,
    `${versRenderizados.length} enlaces [ver] · ${conArchivo.length} certificaciones y ${educacionConArchivo.length} títulos con archivo`,
  );
  const verMal = conArchivo.filter((c) => {
    const a = anchorParaHref(rutaMedia(c.archivo));
    return !a || !new RegExp(`aria-label="[^"]*${escRegex(c.nombre)}[^"]*"`).test(a) || !/class="[^"]*\bvisor-abrir\b[^"]*"/.test(a);
  });
  check(
    'el enlace [ver] de cada certificación con archivo apunta a su ruta (codificada) y su nombre accesible incluye el nombre de la certificación',
    verMal.length === 0,
    verMal.map((c) => c.id).join(', '),
  );
}

if (conUrl.length === 0) {
  skip('cada certificación con url (y solo esas) renderiza su enlace [verificar]', 'ninguna certificación trae url en este build');
} else {
  const verificarRenderizados = conUrl.filter((c) => {
    const a = anchorParaHref(c.url);
    return a && new RegExp(`aria-label="[^"]*${escRegex(c.nombre)}[^"]*"`).test(a);
  });
  check(
    'el enlace [verificar] de cada certificación con url apunta a esa url y su nombre accesible incluye el nombre de la certificación',
    verificarRenderizados.length === conUrl.length,
    `${verificarRenderizados.length} de ${conUrl.length}`,
  );
}

const credSpans = [...sobreMi.matchAll(/<span class="cred"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
if (conCredencial.length === 0) {
  skip('cada certificación con credencial (y solo esas) la muestra', 'ninguna certificación trae credencial en este build');
} else {
  check(
    'cada certificación con credencial (y solo esas) la muestra, discreta',
    credSpans.length === conCredencial.length && conCredencial.every((c) => credSpans.includes(c.credencial)),
    `mostradas: ${credSpans.join(', ') || '—'} · esperadas: ${conCredencial.map((c) => c.credencial).join(', ')}`,
  );
}

// Comprobación estructural por expresión regular sobre el propio código del
// script: no sustituye una prueba real de teclado/lector de pantalla en el
// navegador. Solo evita la regresión de reimplementar a mano lo que
// showModal() ya resuelve — el pedido explícito de esta funcionalidad.
const visorTsPath = 'src/scripts/visor.ts';
const visorTsExiste = existsSync(visorTsPath);
check('visor.ts existe como módulo aparte, para que tsc lo revise', visorTsExiste);
const visorTs = visorTsExiste ? readFileSync(visorTsPath, 'utf8') : '';
check('visor.ts abre el panel con showModal()', /\.showModal\(\)/.test(visorTs));
check(
  'visor.ts no maneja "Escape" a mano (lo resuelve el <dialog> nativo)',
  !/Escape/.test(visorTs),
);
check(
  'visor.ts no implementa su propio atrapado de foco (ninguna referencia a "Tab": responsabilidad de showModal())',
  !/\bTab\b/.test(visorTs),
);
check(
  'Visor.astro carga visor.ts como los demás scripts del sitio (sin lógica suelta en el componente)',
  existsSync('src/components/Visor.astro') &&
    readFileSync('src/components/Visor.astro', 'utf8').includes("import '../scripts/visor'"),
);
check(
  '/sobre-mi incluye el componente Visor',
  existsSync('src/vistas/SobreMi.astro') && readFileSync('src/vistas/SobreMi.astro', 'utf8').includes('<Visor'),
);

console.log('\nRutas de medios (/media/)');
// Toda ruta /media/ que llega al HTML tiene que poder decodificarse a un
// archivo real dentro de dist/: un espacio sin codificar en el nombre de un
// archivo subido por el CMS rompe la petición (corta la URL en el espacio), y
// una ruta que no resuelve a ningún archivo da un 404 en silencio — ninguno
// de los dos deja rastro visible sin esta comprobación.
const rutasMedia = new Set();
for (const archivo of paginasHtml) {
  const contenido = readFileSync(archivo, 'utf8');
  for (const m of contenido.matchAll(/(?:href|src|data)="(\/media\/[^"]*)"/g)) rutasMedia.add(m[1]);
}
const mediaConEspacio = [...rutasMedia].filter((r) => /\s/.test(r));
check(
  'ninguna ruta /media/ del HTML lleva un espacio sin codificar',
  mediaConEspacio.length === 0,
  mediaConEspacio.join(', '),
);
const mediaFaltante = [];
for (const ruta of rutasMedia) {
  if (/\s/.test(ruta)) continue; // ya reportada arriba
  let decodificada;
  try {
    decodificada = decodeURI(ruta);
  } catch {
    mediaFaltante.push(`${ruta} (no se pudo decodificar)`);
    continue;
  }
  if (!existsSync(join(DIST, decodificada.replace(/^\//, '')))) mediaFaltante.push(ruta);
}
check(
  'toda ruta /media/ del HTML resuelve, ya decodificada, a un archivo dentro de dist/',
  rutasMedia.size > 0 && mediaFaltante.length === 0,
  rutasMedia.size === 0 ? 'no hay ninguna ruta /media/ en este build' : mediaFaltante.join(', '),
);

console.log('\nEnlaces externos');
// Quien sale del sitio en la misma pestaña no siempre vuelve: todo enlace a
// un sitio ajeno se abre en pestaña nueva, con su aviso accesible. Mismo
// criterio de "externo" que esExterno() en src/lib/render.ts y en
// src/lib/rehype-figuras.mjs (repetido en ese archivo por la misma razón que
// rutaMedia() ahí: corre en su propio proceso de Node) — así que se reusa acá
// el dominio propio ya derivado de la canónica (`canon`, arriba en «Dominio»)
// en vez de escribir "jbmllnube.com" una cuarta vez.
const hostPropio = canon ? new URL(canon).host : '';
function esExternoHref(href) {
  if (!hostPropio || !/^https?:\/\//i.test(href)) return false;
  try {
    return new URL(href).host !== hostPropio;
  } catch {
    return false;
  }
}
// Captura la etiqueta de apertura y el contenido hasta el cierre, no solo el
// `<a ...>`: la comprobación de más abajo necesita mirar adentro del enlace
// (el anuncio de pestaña nueva vive ahí, o en aria-label cuando el enlace ya
// tiene uno — ver el comentario de [verificar] en sobre-mi.astro). Ningún
// <a> del sitio anida otro <a> dentro, así que el .*? no greedy alcanza.
const enlaces = [];
for (const archivo of paginasHtml) {
  const contenido = readFileSync(archivo, 'utf8');
  for (const m of contenido.matchAll(/<a\s([^>]*)>([\s\S]*?)<\/a>/g)) {
    const atributos = m[1];
    const hrefM = atributos.match(/href="([^"]*)"/);
    if (!hrefM) continue;
    enlaces.push({ archivo, href: hrefM[1], atributos, interior: m[2] });
  }
}
check('el HTML compilado trae enlaces para revisar', enlaces.length > 0);

// /media/ (certificados, figuras del cuerpo) ya abre en pestaña nueva por su
// cuenta, desde antes de este cambio y por un motivo aparte (el visor
// flotante — Visor.astro/scripts/visor.ts): no es un enlace "externo" bajo
// este criterio (no es http(s)) y esta sección no lo toca ni en un sentido ni
// en el otro.
const esMedia = (href) => href.startsWith('/media/');

const externos = enlaces.filter((e) => esExternoHref(e.href));
const externosSinBlank = externos.filter((e) => !/target="_blank"/.test(e.atributos));
check(
  'todo enlace externo (http(s) a un host distinto del propio) lleva target="_blank"',
  hostPropio !== '' && externosSinBlank.length === 0,
  externosSinBlank.map((e) => `${relative(DIST, e.archivo)}: ${e.href}`).join(', '),
);
const externosSinNoopener = externos.filter((e) => !/rel="[^"]*\bnoopener\b[^"]*"/.test(e.atributos));
check(
  'todo enlace externo lleva rel="noopener" (target="_blank" sin él expone window.opener al destino)',
  hostPropio !== '' && externosSinNoopener.length === 0,
  externosSinNoopener.map((e) => `${relative(DIST, e.archivo)}: ${e.href}`).join(', '),
);
// El aviso puede vivir como texto dentro del enlace (MARCA_EXTERNA) o dentro
// de aria-label, cuando el enlace ya tiene uno propio que reemplaza su
// nombre accesible entero (ver [verificar] en sobre-mi.astro): cualquiera de
// los dos cumple WCAG 3.2.5, así que la comprobación acepta ambos.
const externosSinAviso = externos.filter(
  (e) =>
    !/se abre en una pestaña nueva|opens in a new tab/.test(e.interior) &&
    !/aria-label="[^"]*(pestaña nueva|new tab)[^"]*"/.test(e.atributos),
);
check(
  'todo enlace externo anuncia, en su propio nombre accesible, que abre en pestaña nueva (WCAG 3.2.5)',
  hostPropio !== '' && externosSinAviso.length === 0,
  externosSinAviso.map((e) => `${relative(DIST, e.archivo)}: ${e.href}`).join(', '),
);

// Al revés: ni un enlace interno de navegación ni un mailto:/tel: se abren en
// pestaña nueva. mailto:/tel: con target="_blank" deja una pestaña en blanco
// huérfana en varios navegadores (el motivo por el que este cambio los deja
// afuera desde el vamos); un enlace interno con target="_blank" sería la
// regresión contraria a la que existe esta sección entera.
const internosConBlank = enlaces.filter(
  (e) => !esExternoHref(e.href) && !esMedia(e.href) && /target="_blank"/.test(e.atributos),
);
check(
  'ningún enlace interno (ni /media/, que ya tiene su propio target="_blank" por el visor) abre en pestaña nueva',
  internosConBlank.length === 0,
  internosConBlank.map((e) => `${relative(DIST, e.archivo)}: ${e.href}`).join(', '),
);
const mailtoTelConBlank = enlaces.filter(
  (e) => /^(mailto|tel):/i.test(e.href) && /target="_blank"/.test(e.atributos),
);
check(
  'ningún mailto:/tel: abre en pestaña nueva (dejaría una pestaña en blanco huérfana)',
  mailtoTelConBlank.length === 0,
  mailtoTelConBlank.map((e) => `${relative(DIST, e.archivo)}: ${e.href}`).join(', '),
);

console.log('\nEstados de proyecto');
// El estado de un proyecto es su ciclo de vida (¿está construyendo, en
// producción, abandonado?); el contexto es de dónde sale (tesis, trabajo,
// personal, académico). Mezclarlos en un solo enum —«tesis» viviendo dentro
// de `estado`— fue el error que esta sección deja de poder repetir: ningún
// valor se nombra a mano, todos se derivan del propio esquema, así que
// agregar o quitar un estado sin ponerle etiqueta, color o hueco en el CMS
// queda en rojo en vez de en silencio.
function valoresDeEnum(regex) {
  const m = configContenido.match(regex);
  if (!m) return [];
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}
const estadoValores = valoresDeEnum(/estado:\s*z\.enum\(\[([^\]]+)\]\)/);
const contextoValores = valoresDeEnum(/contexto:\s*opcional\(z\.enum\(\[([^\]]+)\]\)\)/);
check('el esquema declara al menos un valor de estado', estadoValores.length > 0);
check('el esquema declara al menos un valor de contexto', contextoValores.length > 0);

// Las etiquetas viven en src/lib/content.ts, en los mapas que exporta para que
// el índice (filaDeProyecto) y la página de detalle (proyectos/[slug].astro)
// lean la misma palabra en vez de repetirla cada uno por su cuenta.
const contentTsSrc = readFileSync('src/lib/content.ts', 'utf8');
function extraerMapa(nombreConst) {
  const inicio = contentTsSrc.indexOf(nombreConst);
  if (inicio === -1) return {};
  const inicioLlave = contentTsSrc.indexOf('{', inicio);
  const finLlave = contentTsSrc.indexOf('};', inicioLlave);
  if (inicioLlave === -1 || finLlave === -1) return {};
  const bloque = contentTsSrc.slice(inicioLlave + 1, finLlave);
  const mapa = {};
  for (const m of bloque.matchAll(/(?:'([^']+)'|([\w$]+)):\s*'([^']*)'/g)) {
    mapa[m[1] ?? m[2]] = m[3];
  }
  return mapa;
}
const etiquetasEstado = extraerMapa('export const ETIQUETAS_ESTADO');
const etiquetasContexto = extraerMapa('export const ETIQUETAS_CONTEXTO');

const clavesEstado = Object.keys(etiquetasEstado);
check(
  'cada estado del esquema tiene una etiqueta en ETIQUETAS_ESTADO, y ninguna etiqueta sobra',
  estadoValores.length > 0 &&
    estadoValores.every((v) => clavesEstado.includes(v)) &&
    clavesEstado.every((v) => estadoValores.includes(v)),
  `esquema: ${estadoValores.join(', ')} · etiquetas: ${clavesEstado.join(', ')}`,
);

const clavesContexto = Object.keys(etiquetasContexto);
check(
  'cada contexto del esquema tiene una etiqueta en ETIQUETAS_CONTEXTO, y ninguna etiqueta sobra',
  contextoValores.length > 0 &&
    contextoValores.every((v) => clavesContexto.includes(v)) &&
    clavesContexto.every((v) => contextoValores.includes(v)),
  `esquema: ${contextoValores.join(', ')} · etiquetas: ${clavesContexto.join(', ')}`,
);

// El color de cada estado vive como regla propia en terminal.css
// (`.estado-<clave> { color: var(--token); }`), sin alcance de componente
// porque panel() y la página de detalle insertan ese marcado fuera de lo que
// Astro puede alcanzar con estilos de componente (ver la nota del encabezado
// de terminal.css).
// Reutiliza terminalCssSrc, ya leído (sin comentarios) más arriba, en la
// sección «Contraste no textual en glifos decorativos».
const reglasEstadoCss = [
  ...terminalCssSrc.matchAll(/\.estado-([a-z0-9-]+)\s*\{[^}]*color:\s*var\(--([a-z0-9-]+)\)/g),
].map(([, clave, token]) => ({ clave, token }));
const clavesCss = reglasEstadoCss.map((r) => r.clave);
check(
  'cada estado del esquema tiene su regla de color en terminal.css, y ninguna regla sobra',
  estadoValores.length > 0 &&
    estadoValores.every((v) => clavesCss.includes(v)) &&
    clavesCss.every((v) => estadoValores.includes(v)),
  `esquema: ${estadoValores.join(', ')} · css: ${clavesCss.join(', ')}`,
);

// Mismas fórmula y funciones que la sección «Accesibilidad»: no se repiten,
// se reutilizan contraste()/leerToken()/bg ya definidos arriba.
for (const { clave, token } of reglasEstadoCss) {
  const hex = leerToken(token);
  const ratio = hex && bg ? contraste(hex, bg) : 0;
  check(
    `--${token} (estado ${clave}) contra --bg ≥ 4.5:1 (WCAG 1.4.3 AA)`,
    ratio >= 4.5,
    `${hex || '¿?'} sobre ${bg || '¿?'}: ${ratio.toFixed(2)}:1`,
  );
}

// Ningún estado en --blue: es el color de los títulos enlazados de los
// paneles, y «construyendo» en azul se leía como parte del título (lo notó el
// dueño del sitio). Los estados son cinco colores distintos entre sí, para
// que dos estados no se confundan.
check(
  'ningún estado usa --blue (el color de los títulos enlazados), y cada estado tiene su propio color',
  reglasEstadoCss.every((r) => r.token !== 'blue') &&
    new Set(reglasEstadoCss.map((r) => r.token)).size === reglasEstadoCss.length,
  reglasEstadoCss.map((r) => `${r.clave}: --${r.token}`).join(', '),
);

// Cada proyecto listado en /proyectos tiene que mostrar SU estado, con la
// clase que corresponde a su propio dato — no basta con que exista alguna
// clase .estado en la página.
const estadosSinClasePropia = proyectosSrc.filter(
  (p) => !new RegExp(`class="estado estado-${p.data.estado}"`).test(proyectos),
);
check(
  'cada proyecto en /proyectos muestra su estado con la clase que corresponde a su dato',
  proyectosSrc.length > 0 && estadosSinClasePropia.length === 0,
  proyectosSrc.length === 0
    ? 'no hay proyectos para probar esta comprobación'
    : estadosSinClasePropia.map((p) => `${p.id}: ${p.data.estado}`).join(', '),
);

// El contexto es opcional: solo se comprueba para los proyectos que sí lo
// declaran, y solo que su etiqueta aparezca en la página.
const proyectosConContexto = proyectosSrc.filter((p) => p.data.contexto);
const contextoNoRenderizado = proyectosConContexto.filter(
  (p) => !proyectos.includes(etiquetasContexto[p.data.contexto] ?? '\0'),
);
check(
  'el contexto, cuando existe, se renderiza en /proyectos',
  proyectosConContexto.length === 0 || contextoNoRenderizado.length === 0,
  proyectosConContexto.length === 0
    ? 'no hay proyectos con contexto en este build'
    : contextoNoRenderizado.map((p) => p.id).join(', '),
);

// El CMS y el esquema tienen que ofrecer exactamente los mismos valores: uno
// que el esquema acepta pero el CMS no ofrece no se puede escribir desde el
// panel, y uno que el CMS ofrece pero el esquema rechaza rompe el build en
// cuanto alguien lo elige.
const proyectosCms = cmsConfig.collections?.find((c) => c.name === 'proyectos');
const opcionesEstadoCms = proyectosCms?.fields?.find((f) => f.name === 'estado')?.options ?? [];
const opcionesContextoCms = proyectosCms?.fields?.find((f) => f.name === 'contexto')?.options ?? [];
check(
  'las opciones de "estado" en el CMS son exactamente las del esquema',
  estadoValores.length > 0 &&
    JSON.stringify([...estadoValores].sort()) === JSON.stringify([...opcionesEstadoCms].sort()),
  `esquema: ${estadoValores.join(', ')} · cms: ${opcionesEstadoCms.join(', ')}`,
);
check(
  'las opciones de "contexto" en el CMS son exactamente las del esquema',
  contextoValores.length > 0 &&
    JSON.stringify([...contextoValores].sort()) === JSON.stringify([...opcionesContextoCms].sort()),
  `esquema: ${contextoValores.join(', ')} · cms: ${opcionesContextoCms.join(', ')}`,
);

console.log('\nAnimaciones de la terminal');
// El movimiento es un añadido: el contenido siempre está en el HTML del
// servidor y nada puede quedar oculto si el script falla o si la persona pidió
// menos movimiento. Estas comprobaciones son estructurales (aquí no corre
// ningún navegador): atan las garantías de mejora progresiva a las fuentes.
const rutaGateArranque = 'src/scripts/arranque-gate.js';
const gateArranque = existsSync(rutaGateArranque) ? readFileSync(rutaGateArranque, 'utf8') : '';
const terminalCss = readFileSync('src/styles/terminal.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const reiniciarFuente = (terminalTs.match(/function reiniciar\(\): boolean \{([\s\S]*?)\n\}/) || [])[1] || '';
const runFuente = (terminalTs.match(/function run\(\) \{([\s\S]*?)\n\}/) || [])[1] || '';

// T1 · Arranque del inicio (cada vez que se muestra; T8 quitó el límite de una vez por sesión)
check(
  'el arranque tiene un guion previo al primer pintado, separado del módulo',
  existsSync(rutaGateArranque),
  'sin él, el contenido se vería, desaparecería y recién entonces se animaría',
);
check(
  'el guion previo no anima con prefers-reduced-motion y tolera que matchMedia lance',
  /prefers-reduced-motion:\s*reduce/.test(gateArranque) && /try\s*\{[\s\S]*matchMedia[\s\S]*\}\s*catch/.test(gateArranque),
);
check(
  'el guion previo tiene un plazo: si el módulo no corre, el contenido reaparece',
  /setTimeout\(/.test(gateArranque) && /classList\.remove\(clase\)/.test(gateArranque) && /clase = 'arranque'/.test(gateArranque),
);
// El arranque se reproduce cada vez que se muestra el inicio (decisión del
// dueño, 2026-10-07, que revirtió el «solo la primera visita de la sesión»):
// nada lo recuerda, ni el guion previo ni terminal.ts.
check(
  'el arranque no se limita a una vez por sesión: nada lo recuerda en sessionStorage',
  !/sessionStorage|jbsh:arranque/.test(gateArranque.replace(/^\s*\/\/.*$/gm, '')) &&
    !/CLAVE_ARRANQUE|jbsh:arranque/.test(terminalTs),
);
// La marca del logo es un enlace a «/»: el manejador de clics lo convierte en
// navegar(''), que va a reiniciar(); sin índice cae a una carga completa de «/»,
// que el guion previo también anima. Ninguna de las dos rutas se salta el arranque.
check(
  'el logo y «~» llegan a reiniciar() (o a una carga completa de «/» que el guion anima)',
  /class="sidebar-marca" href="\/"/.test(html) &&
    /function slugDeHref\(/.test(terminalTs) &&
    /if \(!seccion\) return reiniciar\(\);/.test(terminalTs) &&
    /function reiniciar\(\)[\s\S]*?return irFuera\(HOME\);/.test(terminalTs),
);
const totalSsTerminal = (terminalTs.match(/sessionStorage\./g) || []).length;
const ssEnTryTerminal = (terminalTs.match(/try\s*\{[\s\S]*?\}\s*catch/g) || []).reduce(
  (n, b) => n + (b.match(/sessionStorage\./g) || []).length,
  0,
);
check(
  'todo acceso a sessionStorage en terminal.ts va dentro de un try',
  totalSsTerminal > 0 && totalSsTerminal === ssEnTryTerminal,
  `${ssEnTryTerminal} de ${totalSsTerminal} dentro de un try`,
);
// Toda página montada en la terminal (las que tienen #scroll) carga el guion
// previo; el modo lo dice la propia etiqueta: el inicio arranca, el resto entra.
const paginasTerminal = paginasHtml.filter((r) => /id="scroll"/.test(readFileSync(r, 'utf8')));
// La portada de cada idioma: /index.html en español, /en.html en inglés (con
// build.format 'file' Astro emite /en como en.html).
const esPortada = (r) => r === join(DIST, 'index.html') || r === join(DIST, 'en.html');
const modoDeGate = (r) =>
  (readFileSync(r, 'utf8').match(/<script[^>]*\ssrc="[^"]*arranque-gate[^"]*"[^>]*>/) || [])[0]?.match(
    /data-modo="(\w+)"/,
  )?.[1];
check(
  'el inicio carga el guion previo en modo arranque; el resto de páginas de la terminal, en modo entrada',
  paginasTerminal.length > 1 &&
    paginasTerminal.every((r) => modoDeGate(r) === (esPortada(r) ? 'arranque' : 'entrada')),
  paginasTerminal
    .filter((r) => modoDeGate(r) !== (esPortada(r) ? 'arranque' : 'entrada'))
    .map((r) => relative(DIST, r))
    .join(', '),
);
check(
  'el arranque sigue completo en el HTML del servidor (líneas, ok y ficha)',
  /<div class="boot"[^>]*>[\s\S]*class="ok"[\s\S]*<div class="fetch"/.test(html),
);
check(
  'el contenido solo se oculta detrás de .arranque, .entrada o .entra, nunca por defecto',
  /:root\.arranque/.test(terminalCss) &&
    /:root\.entrada\s+#scroll/.test(terminalCss) &&
    [...terminalCss.matchAll(/([^{}@]+)\{([^{}]*opacity:\s*0\s*;[^{}]*)\}/g)]
      .map((m) => m[1].trim())
      .filter((sel) => !/^(\.entry|\.caret|50%)/.test(sel))
      .every((sel) => /:root\.arranque|:root\.entrada|\.entra\b/.test(sel)),
);
check(
  'el arranque se lanza al cargar y reiniciar() lo vuelve a armar, sin temporizadores encimados',
  (terminalTs.match(/^arrancarAnimado\(\);/gm) || []).length === 1 &&
    /arrancarAnimado/.test(reiniciarFuente) &&
    /classList\.add\('arranque'\)/.test(reiniciarFuente) &&
    reiniciarFuente.indexOf('terminarAnimacion()') !== -1 &&
    reiniciarFuente.indexOf('terminarAnimacion()') < reiniciarFuente.indexOf("classList.add('arranque')") &&
    reiniciarFuente.indexOf("classList.add('arranque')") < reiniciarFuente.indexOf('innerHTML'),
  'la clase se pone antes de restituir la pantalla: sin un cuadro con todo visible antes de ocultarlo',
);
check(
  'reiniciar() respeta prefers-reduced-motion al armar el arranque',
  /reducido\.matches/.test(reiniciarFuente),
);

// T2 · Tipeo del comando y cascada de la salida
check(
  'navegar() termina la animación en curso antes de repintar',
  navegarFuente.indexOf('terminarAnimacion()') !== -1 &&
    navegarFuente.indexOf('terminarAnimacion()') < navegarFuente.indexOf('.remove()'),
  'dos navegaciones seguidas no pueden dejar temporizadores ni contenido viejo',
);
check(
  'el comando de navegar() ya está escrito entero en el DOM; el tipeo es solo visual',
  /el\('span', 'typed', comando\)/.test(navegarFuente) &&
    /classList\.add\('escribiendo'\)/.test(terminalTs) &&
    !/typed\.textContent\s*\+=/.test(terminalTs),
  'el aria-live de #scroll anunciaría el comando letra por letra',
);
check(
  'los temporizadores de la animación pasan por un solo planificador que se puede cancelar',
  /clearTimeout/.test(terminalTs) &&
    (terminalTs.match(/\bsetTimeout\(/g) || []).length <= 2 &&
    !/\bsetInterval\([^)]*(entra|visto|escribiendo)/.test(terminalTs),
);
check(
  'ejecutar un comando mientras anima termina la animación (nada queda oculto)',
  /terminarAnimacion\(\)/.test(runFuente),
);
check(
  'terminal.css define el tipeo por pasos y la entrada en cascada',
  /@keyframes tipeo/.test(terminalCss) && /steps\(var\(--n\)/.test(terminalCss) && /\.entra/.test(terminalCss),
);

// T5 · La misma entrada en las páginas que el servidor renderiza completas
const bloqueEntradaGate = gateArranque.slice(gateArranque.indexOf("'entrada'"));
check(
  'la entrada solo se prepara sin reduced-motion, en una navegación normal y desde el mismo origen',
  /prefers-reduced-motion:\s*reduce/.test(gateArranque) &&
    /\.type\s*!==\s*'navigate'/.test(gateArranque) &&
    /document\.referrer/.test(gateArranque) &&
    /\.origin\s*!==\s*location\.origin/.test(gateArranque) &&
    /clase = 'entrada'/.test(bloqueEntradaGate) && /classList\.add\(clase\)/.test(gateArranque),
  'sin referente del mismo sitio (buscador, enlace externo, URL escrita), recarga o atrás/adelante: todo se ve de golpe',
);
check(
  'la entrada tiene su plazo: el guion previo también quita .entrada si el módulo no corre',
  /classList\.remove\(clase\)/.test(gateArranque) && /setTimeout\(/.test(gateArranque) && /clase = 'entrada'/.test(gateArranque),
);
check(
  'el guion previo no usa almacenamiento para la entrada (el referente basta)',
  !/sessionStorage/.test(bloqueEntradaGate.slice(0, bloqueEntradaGate.indexOf("clase = 'entrada'"))),
);
const entrarFuente = (terminalTs.match(/function entrarPagina\(\) \{([\s\S]*?)\n\}/) || [])[1] || '';
check(
  'entrarPagina() reutiliza animarNavegacion() y se lanza una sola vez, al cargar',
  /animarNavegacion\(/.test(entrarFuente) &&
    (terminalTs.match(/^entrarPagina\(\);/gm) || []).length === 1 &&
    !/entrarPagina\(/.test(reiniciarFuente),
);
check(
  'terminarAnimacion() quita .entrada y restaurar desde la caché (pageshow persisted) deja todo visible',
  /classList\.remove\('arranque',\s*'entrada'\)/.test(terminalTs) &&
    /addEventListener\('pageshow'[\s\S]*?persisted[\s\S]*?terminarAnimacion\(\)/.test(terminalTs),
);
check(
  'el CSS de la entrada no declara transiciones propias: al quitar .entrada todo salta a su sitio sin parpadeo',
  ![...terminalCss.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].some(
    (m) => /:root\.entrada/.test(m[1]) && /transition|animation/.test(m[2]),
  ),
);

// T3 · Transición de sección
check(
  'terminal.css define el fundido breve del contenido al cambiar de sección',
  /@keyframes cambio/.test(terminalCss) && /\.cambia/.test(terminalCss),
);
check(
  'el indicador del workspace activo lo crea sidebar.ts y se desliza con transform',
  /ws-indicador/.test(sidebarTs) && /\.ws-indicador[^{]*\{[^}]*transition:[^;]*transform/.test(sidebarCss),
);
check('la plantilla no trae el indicador: sin JavaScript no existe', !/ws-indicador/.test(html));
const bloqueMovilSidebar = sidebarCss.slice(sidebarCss.indexOf('@media (max-width: 660px)'));
check(
  'la cortina móvil sigue sin animación y el indicador no se dibuja en ella',
  !/\b(transition|animation)\s*:/.test(bloqueMovilSidebar) &&
    /\.ws-indicador\s*\{[^}]*display:\s*none/.test(bloqueMovilSidebar),
);

// T4 · scroll suave que respeta prefers-reduced-motion
check(
  'ningún scroll suave incondicional: scrollIntoView consulta prefers-reduced-motion',
  !/behavior:\s*'smooth'/.test(terminalTs) &&
    /matchMedia\('\(prefers-reduced-motion:\s*reduce\)'\)/.test(terminalTs) &&
    /behavior:\s*reducido\.matches\s*\?\s*'auto'\s*:\s*'smooth'/.test(terminalTs),
);

// Comunes
check(
  'la regla global de prefers-reduced-motion de tokens.css sigue apagando animaciones y transiciones',
  /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*animation-duration:[\s\S]*transition-duration:/.test(
    tokensCss,
  ),
);
check(
  'las duraciones del movimiento nuevo salen de tokens (--mov-*), no de números sueltos',
  /--mov-fade:/.test(tokensCss) &&
    /--mov-escalon:/.test(tokensCss) &&
    /--mov-tipeo:/.test(tokensCss) &&
    [terminalCss, sidebarCss]
      .flatMap((c) => c.match(/\b(?:transition|animation):[^;]+;/g) || [])
      .filter((d) => !/\bblink\b|:\s*none;/.test(d))
      .every((d) => /var\(--mov-/.test(d)),
);
check(
  'ni terminal.ts ni sidebar.ts escriben atributos style= (la CSP los bloquea): solo CSSOM',
  [terminalTs, sidebarTs]
    .map((ts) => ts.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''))
    .every((ts) => !/setAttribute\(\s*'style'/.test(ts) && !/cssText/.test(ts) && !/style="/.test(ts)),
);

console.log('\nEnlace de distribuidor: marca de afiliado');
// La divulgación de la comisión es obligatoria, pero ya no es un párrafo: es
// una marca corta en la misma fila que el enlace. Se deriva de perfil.yaml,
// no de un literal escrito acá.
const distribuidorYaml = perfilYamlData.distribuidor;
const configContenidoDist = readFileSync('src/content.config.ts', 'utf8');
// El campo ocupa varias líneas (z.string().trim().min().max()): se lee hasta el
// cierre de la coma que lo termina, sin comentarios de por medio.
const lineaDivulgacion = (configContenidoDist.match(/divulgacion: z[\s\S]*?\)\s*,\s*\n/) ?? [''])[0].replace(/\s+/g, ' ');
check(
  'el esquema sigue exigiendo la divulgación y ahora la limita a una marca corta',
  /\.min\(1,/.test(lineaDivulgacion) && /\.max\(\d+,/.test(lineaDivulgacion),
  lineaDivulgacion.trim(),
);
const topeMarca = Number((lineaDivulgacion.match(/\.max\((\d+),/) || [])[1] ?? 0);
if (!distribuidorYaml?.href) {
  skip('la marca de afiliado en /contacto y /sobre-mi', 'perfil.yaml no declara distribuidor en este build');
} else {
  const marca = String(distribuidorYaml.divulgacion ?? '');
  check(
    'la divulgación de perfil.yaml es una marca corta, no una frase',
    marca.length > 0 && topeMarca > 0 && marca.length <= topeMarca,
    `${marca.length} caracteres, tope ${topeMarca}`,
  );
  const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const pagina of ['contacto.html', 'sobre-mi.html']) {
    const doc = leer(pagina);
    const ancla = doc.match(new RegExp(String.raw`<a\b[^>]*href="${escapar(distribuidorYaml.href)}"[^>]*>`))?.[0] ?? '';
    const rels = ancla.match(/\srel="([^"]*)"/g) || [];
    const relValores = (ancla.match(/\srel="([^"]*)"/)?.[1] ?? '').split(/\s+/);
    check(
      `${pagina}: el enlace de distribuidor lleva sponsored y noopener en un solo rel`,
      rels.length === 1 && relValores.includes('sponsored') && relValores.includes('noopener'),
      ancla,
    );
    const idMarca = ancla.match(/aria-describedby="([^"]+)"/)?.[1];
    const desdeAncla = doc.slice(doc.indexOf(ancla));
    const fila = desdeAncla.slice(0, desdeAncla.search(/<\/tr>|<\/p>/));
    check(
      `${pagina}: la marca está en la misma fila que el enlace y el enlace la tiene como descripción`,
      Boolean(idMarca) &&
        new RegExp(String.raw`<span[^>]*\sid="${escapar(idMarca ?? '')}"[^>]*>\s*${escapar(marca)}\s*</span>`).test(fila),
      idMarca ? `aria-describedby="${idMarca}"` : 'sin aria-describedby',
    );
    check(
      `${pagina}: no queda un párrafo de divulgación aparte`,
      !new RegExp(`<p[^>]*>[^<]*${escapar(marca)}[^<]*</p>`).test(doc),
    );
  }
  const hintCms = readFileSync('public/admin/config.yml', 'utf8').match(/name:\s*divulgacion[\s\S]{0,400}/)?.[0] ?? '';
  check(
    'el panel presenta la divulgación como una marca corta y obligatoria, con su indicación',
    /label:[^\n]*marca/i.test(hintCms) && /hint:/.test(hintCms),
    hintCms.split('\n').slice(0, 6).join(' | '),
  );
}

console.log('\nListView: flechas y historial');
// Con la lista de sugerencias abierta, ↑/↓ recorren la lista (como el ListView
// de PSReadLine); cerrada, recorren el historial. Pasar del final del historial
// devuelve lo que se estaba escribiendo, nunca ''. Comprobaciones estructurales
// sobre el fuente: aquí no corre ningún navegador.
// La lógica de las flechas y de Escape vive en acciones con nombre
// (accionFlecha, accionEscape) que comparten el teclado físico y la barra de
// teclas del teléfono: se lee ahí y no en el manejador de keydown.
const bloqueFlechas = terminalTs.slice(
  terminalTs.indexOf('function accionFlecha'),
  terminalTs.indexOf('function accionEscape'),
);
const bloqueEscape = terminalTs.slice(
  terminalTs.indexOf('function accionEscape'),
  terminalTs.indexOf("input.addEventListener('input'"),
);
const seleccionarFuente = (terminalTs.match(/function seleccionar\([^)]*\)[^{]*\{([\s\S]*?)\n\}/) || [])[1] || '';
check(
  'las flechas consultan el ListView antes que el historial',
  bloqueFlechas.includes('lv') &&
    bloqueFlechas.search(/\blv\b/) !== -1 &&
    bloqueFlechas.search(/\blv\b/) < bloqueFlechas.indexOf('hIdx'),
  'con la lista abierta, ↓ perdía lo escrito al pasar al final del historial',
);
check(
  'pasar del final del historial restaura el borrador, no ""',
  !/historial\[hIdx\]\s*\?\?\s*''/.test(terminalTs) && /borrador/.test(bloqueFlechas),
);
check(
  'seleccionar() muestra la opción en el prompt sin volver a filtrar la lista',
  seleccionarFuente.length > 0 &&
    /sincronizar\(\)/.test(seleccionarFuente) &&
    !/abrirListView\(|\.filter\(/.test(seleccionarFuente),
);
check(
  'Escape cierra la lista y devuelve lo que la persona había escrito',
  /input\.value\s*=\s*lvEscrito/.test(bloqueEscape) && /cerrarListView\(\)/.test(bloqueEscape),
);
check(
  'el ListView es un listbox con opciones, y el campo apunta a la seleccionada',
  /setAttribute\('role',\s*'listbox'\)/.test(terminalTs) &&
    /setAttribute\('role',\s*'option'\)/.test(terminalTs) &&
    /aria-selected/.test(terminalTs) &&
    /setAttribute\('aria-activedescendant'/.test(terminalTs) &&
    /removeAttribute\('aria-activedescendant'\)/.test(terminalTs) &&
    /setAttribute\('aria-controls'/.test(terminalTs) &&
    /removeAttribute\('aria-controls'\)/.test(terminalTs),
);
check(
  'la fila seleccionada se ve como la fila bajo el puntero, solo con tokens',
  /\.lv-i\.sel[^{]*\{[^}]*background:\s*var\(--sel\)[^}]*color:\s*var\(--fg\)/.test(terminalCss) ||
    /\.lv-i:hover,\s*\.lv-i\.sel\s*\{[^}]*background:\s*var\(--sel\)[^}]*color:\s*var\(--fg\)/.test(terminalCss),
);

console.log('\nclear');
// `c`, `clear` y `cls` llevan siempre a la pantalla de inicio, desde cualquier
// sección: lo pidió el dueño del sitio. Se comprueba sobre el case entero, hasta
// el siguiente, para que una rama que repinte la sección actual no se cuele.
const casoClear = (terminalTs.match(/case 'c':\s*case 'clear':\s*case 'cls':[\s\S]*?(?=\n\s*case ')/) ?? [''])[0];
const casoClearSinComentarios = casoClear.replace(/^\s*\/\/.*$/gm, '');
check(
  'c / clear / cls vuelven siempre al inicio con reiniciar(), sin repintar la sección actual',
  /return reiniciar\(\);/.test(casoClearSinComentarios) && !/navegar\(/.test(casoClearSinComentarios),
);
check(
  'la ayuda describe c como volver al inicio',
  // Cada idioma lleva su fila `['c', '…']`, con el texto de su propia lengua: el
  // español nombra el «inicio», el inglés el «start».
  idiomasCliente.length > 1 &&
    (clienteTs.match(/\['c',\s*'[^']+'\]/g) || []).length === idiomasCliente.length &&
    /\['c',\s*'[^']*inicio[^']*'\]/.test(clienteTs),
);

console.log('\nTerminal en el teléfono: campo de escritura (M1)');
// El dueño escribía «hola» en su teléfono y salía «aloh»: el <input> real estaba
// fuera de pantalla (8×6 px, en <body>) y la línea visible era un espejo. En
// táctil el campo es el de verdad, dentro de la línea del prompt. Comprobaciones
// estructurales sobre el fuente: aquí no corre ningún navegador; el
// comportamiento se vio con playwright-cli (ver odd/tasks/terminal-movil.md) y
// el fallo del IME real solo se descarta con un teléfono de verdad.
const promptFuente = (terminalTs.match(/function prompt\(\) \{([\s\S]*?)\n\}/) || [])[1] || '';
const pxDe = (valor) => {
  const m = String(valor).trim().match(/^([\d.]+)(px|rem)$/);
  return m ? Number(m[1]) * (m[2] === 'rem' ? 16 : 1) : 0;
};
const textoInput = (tokensCss.match(/--text-input:\s*([^;]+);/) || [])[1] || '';
check(
  'el campo táctil usa una letra de 16 px o más (--text-input): menos hace zoom en iOS',
  pxDe(textoInput) >= 16,
  textoInput || '(sin --text-input en tokens.css)',
);
const reglaVivo = (terminalCss.match(/\.entry-vivo\s*\{([^}]*)\}/) || [])[1] || '';
check(
  '.entry-vivo se ve como la terminal: transparente, sin borde, hereda la fuente y usa --text-input',
  reglaVivo !== '' &&
    /background:\s*transparent/.test(reglaVivo) &&
    /border:\s*0/.test(reglaVivo) &&
    /font:\s*inherit/.test(reglaVivo) &&
    /font-size:\s*var\(--text-input\)/.test(reglaVivo) &&
    /color:\s*inherit/.test(reglaVivo) &&
    /caret-color:\s*var\(--/.test(reglaVivo),
  reglaVivo.replace(/\s+/g, ' ') || '(sin regla .entry-vivo)',
);
check(
  '.entry-vivo no se saca de pantalla (sin left negativo, sin tamaño de 1px)',
  reglaVivo !== '' && !/left:\s*-|width:\s*1px|height:\s*1px|position:\s*absolute/.test(reglaVivo),
);
check(
  'en táctil el campo real vive dentro de la línea del prompt, no en <body>',
  /input = el\('input',\s*TOUCH \? 'entry-vivo' : 'entry'\)/.test(terminalTs) &&
    /if \(!TOUCH\) document\.body\.append\(input\)/.test(terminalTs) &&
    /if \(TOUCH\)[\s\S]*?\.append\([\s\S]*?\binput\b\s*\)/.test(promptFuente),
  'sin esto vuelve el espejo fuera de pantalla que invertía el texto',
);
check(
  'el campo pide teclado de comandos: inputmode, enterkeyhint=go, sin mayúscula ni autocorrección',
  /setAttribute\('inputmode',\s*'text'\)/.test(terminalTs) &&
    /setAttribute\('enterkeyhint',\s*'go'\)/.test(terminalTs) &&
    /setAttribute\('autocapitalize',\s*'off'\)/.test(terminalTs) &&
    /setAttribute\('autocorrect',\s*'off'\)/.test(terminalTs),
);
check(
  'la composición del IME no se pisa: compositionstart/end y Enter ignorado mientras compone',
  /addEventListener\('compositionstart'/.test(terminalTs) &&
    /addEventListener\('compositionend'/.test(terminalTs) &&
    /ev\.isComposing/.test(terminalTs),
  'reescribir input.value a mitad de una composición descoloca el cursor',
);
check(
  'terminal.css distingue el campo vivo (.entry-vivo) del campo oculto de escritorio (.entry)',
  /\.entry\s*\{[^}]*left:\s*-9999px/.test(terminalCss) && reglaVivo !== '',
);

console.log('\nTerminal en el teléfono: barra de teclas (M2)');
// Termux y Moshi ponen sobre el teclado las teclas que el teléfono no tiene
// (Tab, flechas, Esc). Aquí además hay comandos que se tocan: escribir es
// opcional. La barra solo existe en táctil y reutiliza las MISMAS acciones que
// el teclado físico (accionTab/accionFlecha/accionEscape): una copia aparte
// terminaría divergiendo del historial y del ListView.
const keydownFuente = terminalTs.slice(
  terminalTs.indexOf("input.addEventListener('keydown'"),
  terminalTs.indexOf('function prefijoComun'),
);
const barraFuente = (terminalTs.match(/function montarBarra\(\) \{([\s\S]*?)\n\}/) || [])[1] || '';
const reglaTecla = (terminalCss.match(/\.tecla\s*\{([^}]*)\}/) || [])[1] || '';
const reglaTeclas = (terminalCss.match(/\.teclas\s*\{([^}]*)\}/) || [])[1] || '';
const reglaCmds = (terminalCss.match(/\.teclas-cmds\s*\{([^}]*)\}/) || [])[1] || '';
check(
  'Tab, flechas y Escape son acciones con nombre, y el keydown las usa',
  /function accionTab\(/.test(terminalTs) &&
    /function accionFlecha\(/.test(terminalTs) &&
    /function accionEscape\(/.test(terminalTs) &&
    /accionTab\(/.test(keydownFuente) &&
    /accionFlecha\(/.test(keydownFuente) &&
    /accionEscape\(/.test(keydownFuente),
);
check(
  'la barra llama a esas mismas acciones y no fabrica KeyboardEvent',
  /accionTab\(/.test(barraFuente) &&
    /accionFlecha\(/.test(barraFuente) &&
    /accionEscape\(/.test(barraFuente) &&
    !/new KeyboardEvent|dispatchEvent/.test(terminalTs),
);
check(
  'la barra solo se monta en pantallas táctiles',
  /if \(TOUCH\) montarBarra\(\);/.test(terminalTs),
  'en escritorio no debe existir en el DOM',
);
check(
  'la barra es un toolbar con nombre y sus teclas son botones con aria-label',
  /setAttribute\('role',\s*'toolbar'\)/.test(barraFuente) &&
    // El nombre de la barra también sale del diccionario (T.barraTeclas).
    /setAttribute\('aria-label',\s*T\.barraTeclas\)/.test(barraFuente) &&
    // Los nombres de las teclas salen del diccionario de cada idioma, no de un
    // literal en la barra: cada una tiene que existir en los dos.
    ['teclaTab', 'teclaArriba', 'teclaAbajo', 'teclaEsc'].every(
      (k) => barraFuente.includes(k) && (clienteTs.match(new RegExp(`\\b${k}:`, 'g')) || []).length > idiomasCliente.length,
    ) &&
    /type = 'button'/.test(terminalTs),
);
const rapidoFuente = (terminalTs.match(/function ejecutarRapido\([^)]*\)[^{]*\{([\s\S]*?)\n\}/) || [])[1] || '';
check(
  'los comandos rápidos salen de SECCIONES y se ejecutan sin teclado (run)',
  /SECCIONES\.filter\(Boolean\)\.map\(/.test(barraFuente) && /\brun\(\)/.test(rapidoFuente),
);
check(
  'tocar la barra no le quita el foco al campo: pointerdown y mousedown con preventDefault',
  /preventDefault\(\)/.test(barraFuente) &&
    /addEventListener\('pointerdown',\s*noRobarFoco\)/.test(barraFuente) &&
    /addEventListener\('mousedown',\s*noRobarFoco\)/.test(barraFuente),
  'sin esto el teclado se cierra cada vez que se toca una tecla',
);
check(
  'con el teclado abierto la barra queda sobre él: visualViewport marca la raíz (solo táctil) y el CSS esconde statusline y pie',
  /classList\.toggle\('teclado',\s*TOUCH && /.test(terminalTs) &&
    /:root\.teclado\s+\.status/.test(terminalCss) &&
    /:root\.teclado\s+\.foot/.test(terminalCss),
);
check(
  'la barra va a todo el ancho sobre la statusline, con los comandos en una franja que se desliza en horizontal',
  /flex:\s*0 0 auto/.test(reglaTeclas) && /overflow-x:\s*auto/.test(reglaCmds) && /min-width:\s*0/.test(reglaCmds),
  'sin min-width: 0 la franja empuja el ancho de la página',
);
check(
  'las teclas usan solo tokens (sin colores crudos)',
  reglaTecla !== '' && !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test([reglaTeclas, reglaCmds, reglaTecla].join('\n')),
);

console.log('\nTerminal en el teléfono: primera pantalla compacta (M3)');
// A 393 px de ancho las líneas del arranque se partían en dos renglones, la
// foto ocupaba 192 px de alto sola y la presentación, el `ls` y el prompt
// quedaban bajo el pliegue. A ≤660 px el arranque se recorta con puntos
// suspensivos (el texto sigue entero en el DOM: solo cambia lo que se ve) y la
// foto va al lado de los datos. Escritorio no cambia: todo vive dentro del
// único @media del punto de quiebre.
const bloqueQuiebre = (css, consulta) => {
  const i = css.indexOf(consulta);
  if (i === -1) return '';
  let prof = 0;
  for (let k = css.indexOf('{', i); k < css.length; k++) {
    if (css[k] === '{') prof++;
    if (css[k] === '}' && --prof === 0) return css.slice(css.indexOf('{', i) + 1, k);
  }
  return '';
};
const movilAstro = bloqueQuiebre(terminalAstroCss, '@media (max-width: 660px)');
const reglaMovil = (css, sel) =>
  (css.match(new RegExp('(?:^|\\n|\\})\\s*' + escRegex(sel) + '\\s*\\{([^}]*)\\}')) || [])[1] || '';
const bootMovil = reglaMovil(movilAstro, '.boot .out');
check(
  'a ≤660px las líneas del arranque no se parten: una sola línea con puntos suspensivos',
  /white-space:\s*nowrap/.test(bootMovil) && /overflow:\s*hidden/.test(bootMovil) && /text-overflow:\s*ellipsis/.test(bootMovil),
  bootMovil.replace(/\s+/g, ' ') || '(sin regla .boot .out en el @media móvil)',
);
check(
  'a ≤660px el arranque baja un paso de letra (--text-xs) para que quepa más de cada línea',
  /font-size:\s*var\(--text-xs\)/.test(reglaMovil(movilAstro, '.boot')),
);
const fetchMovil = reglaMovil(movilAstro, '.fetch:has(> .foto)');
const fotoMovil = reglaMovil(movilAstro, '.foto');
const anchoFotoMovil = Number((fotoMovil.match(/max-width:\s*(\d+)ch/) || [])[1] || 99);
check(
  'a ≤660px la foto va al lado de los datos, no encima',
  /flex-direction:\s*row/.test(fetchMovil) && /flex-wrap:\s*nowrap/.test(fetchMovil),
  fetchMovil.replace(/\s+/g, ' ') || '(sin regla .fetch:has(> .foto) en el @media móvil)',
);
check(
  'a ≤660px la foto es pequeña (≤12ch) y los datos pueden encogerse (min-width: 0)',
  anchoFotoMovil <= 12 && /min-width:\s*0/.test(reglaMovil(movilAstro, '.info')),
  `max-width de la foto: ${anchoFotoMovil}ch`,
);
check(
  'el banner ASCII (sin foto) conserva la columna a ≤660px',
  /flex-direction:\s*column/.test(reglaMovil(movilAstro, '.fetch')),
);

console.log('\nTerminal en el teléfono: objetivos táctiles (M4)');
// WCAG 2.5.8 (AA) pide 24 px como mínimo; 44 px es lo que recomienda 2.5.5 y lo
// que un pulgar acierta sin zoom. Las filas del ListView (.lv-i) medían ~25 px
// y las teclas de la barra, 35 px. --toque es el mínimo del sistema para
// cualquier cosa que se toque.
const toqueToken = (tokensCss.match(/--toque:\s*([^;]+);/) || [])[1] || '';
check(
  '--toque existe y vale al menos 44 px',
  pxDe(toqueToken) >= 44,
  toqueToken || '(sin --toque en tokens.css)',
);
const bloqueTactil = (css) =>
  [...css.matchAll(/@media\s*\(hover:\s*none\)\s*and\s*\(pointer:\s*coarse\)\s*\{/g)]
    .map((m) => bloqueQuiebre(css.slice(m.index), '@media'))
    .join('\n');
const tactilTerminal = bloqueTactil(terminalCss);
const reglaLvTactil = reglaMovil(tactilTerminal, '.lv-i');
check(
  'las filas del ListView (.lv-i) miden al menos --toque de alto en táctil, con el texto centrado',
  /min-height:\s*var\(--toque\)/.test(reglaLvTactil) && /display:\s*flex/.test(reglaLvTactil) && /align-items:\s*center/.test(reglaLvTactil),
  reglaLvTactil.replace(/\s+/g, ' ') || '(sin regla .lv-i bajo (hover: none) and (pointer: coarse))',
);
check(
  'las teclas y los comandos de la barra miden al menos --toque, y las teclas fijas también de ancho',
  /min-height:\s*var\(--toque\)/.test(reglaTecla) &&
    /min-width:\s*var\(--toque\)/.test((terminalCss.match(/\.tecla-fija\s*\{([^}]*)\}/) || [])[1] || ''),
);
check(
  'las teclas centran su texto (con min-height ya no lo da el relleno)',
  /display:\s*inline-flex|display:\s*flex/.test(reglaTecla) && /align-items:\s*center/.test(reglaTecla) && /justify-content:\s*center/.test(reglaTecla),
);

const completablesFuente = (terminalTs.match(/const completables = \(\): string\[\] => \{([\s\S]*?)\n\};/) || [])[1] || '';
check(
  'las sugerencias no repiten comandos ni incluyen la sección vacía (el enlace de la marca)',
  /new Set\(/.test(completablesFuente) && /SECCIONES\.filter\(Boolean\)/.test(completablesFuente),
  'con filas de 44px cada «cd» repetido y cada «cd » fantasma ocupa una pantalla',
);

console.log('\nTerminal en el teléfono: menos marco (M5)');
// En un iPhone 15 el botón de menú, la statusline y el pie ocupaban ~116 px de
// 659 (más la barra de teclas, que hace falta). A ≤660px el marco se aprieta:
// menos relleno, el pie en una sola línea y menos aire arriba del contenido. No
// se quita nada: el botón de menú, el enlace «saltar al contenido», la ruta y el
// reloj siguen ahí.
const primerToken = (valor) => (valor.trim().match(/^var\(--space-\d+\)/) || [''])[0];
const sidebarMovil = bloqueQuiebre(sidebarCss, '@media (max-width: 660px)');
const reglaAlterna = reglaMovil(sidebarMovil, ':root.js .sidebar-alterna');
const margenAlterna = (reglaAlterna.match(/margin:\s*([^;]+);/) || [])[1] || '';
const rellenoAlterna = (reglaAlterna.match(/padding:\s*([^;]+);/) || [])[1] || '';
const pasoEspacio = (tk) => Number((tk.match(/--space-(\d+)/) || [])[1] || 99);
check(
  'el botón de menú es más bajo a ≤660px: margen y relleno verticales de --space-2 o menos',
  pasoEspacio(primerToken(margenAlterna)) <= 2 && pasoEspacio(primerToken(rellenoAlterna)) <= 2,
  `margin: ${margenAlterna || '—'} · padding: ${rellenoAlterna || '—'}`,
);
const statuslineCss = (
  readFileSync('src/components/Statusline.astro', 'utf8').match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? ''
).replace(/\/\*[\s\S]*?\*\//g, '');
const statusMovil = bloqueQuiebre(statuslineCss, '@media (max-width: 660px)');
const rellenoStatus = (reglaMovil(statusMovil.replace(/\s+/g, ' '), '.status .mode, .status .seg').match(/padding:\s*([^;]+);/) || [])[1] || '';
check(
  'la statusline es más baja a ≤660px: relleno vertical de --space-1',
  pasoEspacio(primerToken(rellenoStatus)) <= 1,
  rellenoStatus || '(sin regla .status .mode, .status .seg en el @media móvil)',
);
const footMovil = reglaMovil(movilAstro, '.foot');
const rellenoFoot = (footMovil.match(/padding:\s*([^;]+);/) || [])[1] || '';
check(
  'el pie va en una sola línea a ≤660px, con relleno vertical de --space-2 o menos',
  /flex-wrap:\s*nowrap/.test(footMovil) && pasoEspacio(primerToken(rellenoFoot)) <= 2,
  footMovil.replace(/\s+/g, ' ') || '(sin regla .foot en el @media móvil)',
);
const termMovil = reglaMovil(movilAstro, '.term');
check(
  'hay menos aire sobre el contenido a ≤660px (relleno superior de .term ≤ --space-3)',
  pasoEspacio(primerToken((termMovil.match(/padding:\s*([^;]+);/) || [])[1] || '')) <= 3,
  termMovil.replace(/\s+/g, ' ') || '(sin regla .term en el @media móvil)',
);
check(
  'no se pierde nada: sigue el botón de menú, el enlace de salto, la ruta y el reloj',
  /class="saltar"/.test(html) &&
    /class="sidebar-alterna"/.test(html) &&
    /id="st-path"/.test(html) &&
    /id="st-clock"/.test(html) &&
    /class="foot"/.test(html),
);

// --- El CV en PDF ----------------------------------------------------------
// Se genera en el build desde las colecciones (src/pages/cv/[archivo].pdf.ts).
// Un PDF que falta o sale vacío no rompe nada a la vista: el enlace sigue ahí y
// el visitante se lleva un 404. Por eso se comprueba el archivo y no solo el
// enlace. Nada de lo que se compara es contenido: el nombre del archivo y los
// idiomas salen del perfil y de IDIOMAS en src/lib/content.ts.
console.log('\nCV en PDF');
const idiomasCv = ((readFileSync('src/lib/content.ts', 'utf8').match(/IDIOMAS: Idioma\[\] = \[([^\]]*)\]/) || [])[1] || '')
  .split(',')
  .map((s) => s.replace(/['"\s]/g, ''))
  .filter(Boolean);
check('IDIOMAS declara al menos un idioma', idiomasCv.length > 0);

const slugCv = nombreEsperado
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');
for (const lang of idiomasCv) {
  const ruta = join(DIST, 'cv', `${slugCv}-cv-${lang}.pdf`);
  const existe = existsSync(ruta);
  check(`el CV en ${lang} existe en dist/cv/`, existe, ruta);
  if (!existe) continue;
  const pdf = readFileSync(ruta);
  check(`el CV en ${lang} es un PDF`, pdf.subarray(0, 5).toString() === '%PDF-');
  // /Type /Page (no /Pages): una por hoja.
  const hojas = (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
  check(`el CV en ${lang} cabe en 1 a 3 hojas`, hojas >= 1 && hojas <= 3, `${hojas} hojas`);
  check(`el CV en ${lang} pesa menos de 200 KB`, pdf.length < 200 * 1024, (pdf.length / 1024).toFixed(1) + ' KB');
}

// Todo enlace a un PDF del CV apunta a un archivo que existe, y trae download.
const enlacesCv = paginasHtml.flatMap((p) =>
  [...readFileSync(p, 'utf8').matchAll(/<a\b[^>]*href="(\/cv\/[^"]+\.pdf)"[^>]*>/g)].map((m) => ({
    pagina: relative(DIST, p),
    href: m[1],
    etiqueta: m[0],
  })),
);
check('alguna página enlaza al CV', enlacesCv.length > 0);
const rotosCv = enlacesCv.filter((e) => !existsSync(join(DIST, e.href)));
check('todo enlace al CV apunta a un archivo que existe', rotosCv.length === 0, rotosCv.map((e) => e.pagina + ' → ' + e.href).join(', '));
const sinDownload = enlacesCv.filter((e) => !/\sdownload[\s>=]/.test(e.etiqueta));
check('todo enlace al CV lleva download', sinDownload.length === 0, sinDownload.map((e) => e.pagina).join(', '));

// --- Idiomas ---------------------------------------------------------------
// El español vive en la raíz y el inglés bajo /en (portada: en.html). Nada de lo
// que se compara es texto: el idioma lo dice la ruta, y de ahí salen el
// atributo lang, los pares hreflang, el CV enlazado y el índice de la terminal.
console.log('\nIdiomas');
const idiomaDeArchivo = (archivo) => (prefijoDe(archivo) === '/en' ? 'en' : 'es');
const rutaDeArchivo = (archivo) => {
  const r = relative(DIST, archivo).replaceAll('\\', '/').replace(/\.html$/, '');
  return r === 'index' ? '/' : '/' + r;
};
const sinPrefijo = (ruta) => (ruta === '/en' ? '/' : ruta.replace(/^\/en(?=\/)/, ''));
const paginasDeSitio = paginasHtml.filter((r) => relative(DIST, r) !== '404.html');

const langMal = paginasHtml.filter((r) => {
  const lang = (readFileSync(r, 'utf8').match(/<html[^>]*\slang="([^"]+)"/) || [])[1];
  return lang !== idiomaDeArchivo(r);
});
check('el atributo lang de cada página es el idioma de su ruta', langMal.length === 0, langMal.map((r) => relative(DIST, r)).join(', '));

// Cada página existe en los dos idiomas: mismas rutas, con y sin /en.
const rutasEs = new Set(paginasDeSitio.filter((r) => idiomaDeArchivo(r) === 'es').map((r) => rutaDeArchivo(r)));
const rutasEn = new Set(paginasDeSitio.filter((r) => idiomaDeArchivo(r) === 'en').map((r) => sinPrefijo(rutaDeArchivo(r))));
const soloEs = [...rutasEs].filter((r) => !rutasEn.has(r));
const soloEn = [...rutasEn].filter((r) => !rutasEs.has(r));
check('toda página en español tiene su par en inglés, y al revés', soloEs.length === 0 && soloEn.length === 0, `solo es: ${soloEs.join(' ')} · solo en: ${soloEn.join(' ')}`);

// hreflang: cada página se declara a sí misma y a su par, y el par existe.
const hrefDe = (html, hreflang) =>
  (html.match(new RegExp(`<link[^>]*rel="alternate"[^>]*hreflang="${hreflang}"[^>]*href="([^"]+)"`)) || [])[1];
const sinPar = [];
for (const archivo of paginasDeSitio) {
  const html = readFileSync(archivo, 'utf8');
  const lang = idiomaDeArchivo(archivo);
  const otro = lang === 'es' ? 'en' : 'es';
  const propia = hrefDe(html, lang);
  const par = hrefDe(html, otro);
  const rutaPar = par ? new URL(par).pathname : '';
  const existePar = par && paginasDeSitio.some((r) => rutaDeArchivo(r) === (rutaPar === '/' ? '/' : rutaPar.replace(/\/$/, '')));
  if (!propia || !par || !existePar) sinPar.push(relative(DIST, archivo));
}
check('toda página declara hreflang de sí misma y de su par, y el par existe', sinPar.length === 0, sinPar.join(', '));

// El CV que se enlaza es el del idioma de la página.
const cvMal = [];
for (const archivo of paginasDeSitio) {
  const lang = idiomaDeArchivo(archivo);
  for (const m of readFileSync(archivo, 'utf8').matchAll(/href="\/cv\/([^"]+)\.pdf"/g)) {
    if (!m[1].endsWith(`-cv-${lang}`)) cvMal.push(`${relative(DIST, archivo)} → ${m[1]}`);
  }
}
check('cada página enlaza al CV de su propio idioma', cvMal.length === 0, cvMal.join(', '));

// El índice de la terminal: uno por idioma, con su idioma declarado y con las
// rutas dentro de su propio árbol.
for (const [archivo, lang] of [['indice.json', 'es'], [join('en', 'indice.json'), 'en']]) {
  const ruta = join(DIST, archivo);
  const nombre = archivo.replaceAll('\\', '/');
  const existe = existsSync(ruta);
  check(`${nombre} existe`, existe);
  if (!existe) continue;
  const indice = JSON.parse(readFileSync(ruta, 'utf8'));
  check(`${nombre} declara lang ${lang} y trae sus textos`, indice.lang === lang && !!indice.ui?.terminal);
  const hrefsIndice = [
    ...indice.secciones.map((s) => s.href),
    ...Object.values(indice.entradas).flat().map((f) => f.href).filter(Boolean),
  ];
  const fuera = hrefsIndice.filter((h) => (lang === 'en') !== (h === '/en' || h.startsWith('/en/')));
  check(`las rutas de ${nombre} están en el árbol de su idioma`, fuera.length === 0, fuera.join(', '));
}

console.log('\nPeso');
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
const htmlSize = Buffer.byteLength(html);
console.log('  html  ' + kb(htmlSize));
console.log('  css   ' + kb(Buffer.byteLength(css)));
const pesoFuentes = fuentesServidas.reduce((n, f) => n + statSync(join(DIST, '_astro', f)).size, 0);
console.log('  fuentes ' + kb(pesoFuentes));
check('las fuentes por debajo de 80 KB', pesoFuentes < 80 * 1024, kb(pesoFuentes));
check('html por debajo de 50 KB', htmlSize < 50 * 1024, kb(htmlSize));

console.log(fails ? '\n' + fails + ' FALLAS\n' : '\ntodo verde\n');
process.exit(fails ? 1 : 0);
