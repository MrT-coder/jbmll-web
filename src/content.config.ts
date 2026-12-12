import { defineCollection, z } from 'astro:content';
import type { ZodType } from 'zod';
import { glob, file } from 'astro/loaders';

// Astro 7 usa la Content Layer y busca este archivo en src/content.config.ts.
// La ruta antigua, src/content/config.ts, está deprecada.

const base = (nombre: string) =>
  glob({ pattern: '**/*.md', base: `./src/content/${nombre}` });

// Un mes basta para ordenar y para mostrar. El día no aporta nada en un
// portafolio y obliga a inventarlo cuando no se recuerda. El mes también es
// opcional: hay entradas de las que solo consta el año, y exigirlo obligaría a
// inventar precisión que no existe.
const mes = z
  .string()
  .regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/, 'Formato AAAA o AAAA-MM, por ejemplo 2025-09');

// El orden lexicográfico de AAAA-MM coincide con el cronológico, así que
// ordenar no necesita convertir a fecha.

/**
 * Un campo opcional que además acepta como «no hay dato» lo que el panel
 * escribe cuando se deja en blanco: `''` en un texto y `null` en un número.
 *
 * El panel no omite la clave: la guarda vacía. Un `url: ''` llegaba al esquema
 * como una URL inválida y un `horas: null` como un objeto, y rompían la
 * construcción, y como el verificador corre en el build de Cloudflare, eso bloqueaba la
 * publicación de todo lo demás que sí estaba bien. Para el sitio, vacío y
 * ausente significan lo mismo, así que se normalizan antes de validar en vez
 * de pedirle a quien edita que recuerde borrar la clave a mano.
 */
const opcional = <T extends ZodType>(esquema: T) =>
  z.preprocess((v: unknown) => (v === '' || v === null ? undefined : v), esquema.optional());

const experiencia = defineCollection({
  loader: base('experiencia'),
  schema: z.object({
    puesto: z.string(),
    organizacion: z.string(),
    ubicacion: z.string(),
    modalidad: opcional(z.enum(['presencial', 'remoto', 'híbrido'])),
    inicio: mes,
    // Ausente significa «hasta hoy». Un valor centinela obligaría a recordar
    // cuál es, y tarde o temprano alguien lo compara con una fecha real.
    fin: opcional(mes),

    // Un puesto cuyo trabajo ya está descrito como proyectos no declara stack:
    // lo hereda de ahí. Si declarara el suyo, cada tecnología contaría dos
    // veces y el stack quedaría inflado sin que nadie mintiera. Es una lista
    // porque un trabajo independiente reúne varios proyectos (ids de la
    // colección de proyectos).
    proyectos: z.array(z.string()).default([]),
    st: z.array(z.string()).default([]),
    kw: z.array(z.string()).default([]),
  }),
});

const proyectos = defineCollection({
  loader: base('proyectos'),
  schema: z.object({
    titulo: z.string(),
    desc: z.string(),

    // El ciclo de vida del proyecto: qué tan lejos está de terminado. «tesis»
    // vivía acá antes, pero no es un estado — es de dónde sale el proyecto, y
    // un proyecto de tesis puede estar en cualquiera de estos cinco (de hecho
    // hay uno que sigue construyéndose). Ver `contexto`, abajo.
    estado: z.enum(['produccion', 'construyendo', 'prueba-de-concepto', 'archivado', 'cancelado']),

    // De dónde sale el proyecto. Opcional porque no todo proyecto tiene un
    // origen que valga la pena declarar (uno personal sin más contexto no
    // pierde nada quedándose sin esta clave).
    contexto: opcional(z.enum(['tesis', 'laboral', 'personal', 'academico'])),

    // El área a la que sirve el proyecto. Hoy solo existe «salud»: los
    // proyectos de salud llevan una marca propia y van antes que el resto
    // (después de los destacados).
    // Es un enum y no un booleano para que sumar otra área no obligue a
    // cambiar la forma del dato.
    area: opcional(z.enum(['salud'])),

    organizacion: opcional(z.string()),
    fecha: mes,

    // Sin stack, un proyecto no aporta nada al cálculo y es justo lo que el
    // sitio promete mostrar. Se exige al menos uno.
    st: z.array(z.string()).min(1),
    kw: z.array(z.string()).default([]),

    // Las viñetas con que el proyecto entra al CV. Un CV no es el artículo
    // del proyecto: son dos o tres líneas cortas. Sin viñetas el proyecto no
    // entra al CV (el artículo largo no se resume solo sin inventar nada).
    cv: z.array(z.string()).default([]),

    repo: opcional(z.url()),
    demo: opcional(z.url()),
    // Los destacados llevan borde dorado y ★, y van primero en la lista (ver
    // ordenDeLista() en src/lib/content.ts). Pocos: si son muchos, deja de
    // significar algo.
    destacado: z.boolean().default(false),
    // El proyecto se hizo con Gentle AI (github.com/Gentleman-Programming/gentle-ai).
    // Se marca solo cuando el README del repositorio ya lleva el badge oficial
    // «Built with Gentle-AI»: la web repite lo que el repo declara, no lo supone.
    gentleAi: z.boolean().default(false),
    borrador: z.boolean().default(false),
  }),
});

const publicaciones = defineCollection({
  loader: base('publicaciones'),
  schema: z.object({
    titulo: z.string(),
    autores: z.array(z.string()).min(1),
    anio: z.number().int(),
    tipo: z.enum(['journal', 'conference', 'preprint', 'capitulo']),
    venue: z.string(),
    serie: opcional(z.string()),
    editorial: opcional(z.string()),
    paginas: opcional(z.string()),
    doi: opcional(z.string()),
    url: opcional(z.url()),

    // El trabajo que dio origen al artículo. Igual que en experiencia, el
    // stack se hereda de ahí y no se vuelve a contar.
    proyecto: opcional(z.string()),
    kw: z.array(z.string()).default([]),
    borrador: z.boolean().default(false),
  }),
});

// Los aportes a proyectos de código abierto de otros: una entrada por proyecto
// (OpenMRS…). Qué aporté va en el cuerpo; lo propio que se relaciona se enlaza
// por id en `proyectos`, sin volver a describirlo.
const aportes = defineCollection({
  loader: base('aportes'),
  schema: z.object({
    titulo: z.string(),
    desc: z.string(),
    // Agrupa la sección. Es obligatoria: un aporte sin área no tendría grupo.
    // Para sumar otra: este enum, AREAS y ETIQUETAS_AREA en src/lib/content.ts,
    // y las opciones en public/admin/config.yml.
    area: z.enum(['salud']),
    rol: opcional(z.string()),
    // El sitio del proyecto.
    url: z.url(),
    // Los ids de mis proyectos relacionados (colección de proyectos).
    proyectos: z.array(z.string()).default([]),
    borrador: z.boolean().default(false),
  }),
});

// Un archivo que sube el CMS (PDF o imagen): lo abre el visor flotante. Es el
// mismo candado que usa `foto` en `perfil`: `/media/` es el único
// `public_folder` del CMS, así que una ruta pegada a mano no pasa el esquema. La
// extensión decide, en el visor, si se incrusta como <object> o como <img>.
const archivoMedia = z
  .string()
  .startsWith('/media/', 'Debe empezar con /media/')
  .regex(/\.(pdf|png|jpe?g|webp|avif)$/i, 'Debe terminar en .pdf, .png, .jpg, .jpeg, .webp o .avif');

const educacion = defineCollection({
  loader: base('educacion'),
  schema: z.object({
    titulo: z.string(),
    institucion: z.string(),
    ubicacion: z.string(),
    inicio: mes,
    fin: opcional(mes),
    registro: opcional(z.string()),
    // El título o certificado que respalda la entrada (ver `archivoMedia`).
    archivo: opcional(archivoMedia),
  }),
});

// Las páginas: sobre-mí, open source y contacto. Su prosa se escribe en Markdown y sus
// bloques de datos los arma el sitio. Separarlos deja escribir libre lo que es
// libre, sin poder desincronizar lo que se calcula.
const paginas = defineCollection({
  loader: base('paginas'),
  schema: z.object({
    titulo: z.string(),
    desc: z.string(),
  }),
});

// Nueve entradas de una línea, sin cuerpo. Nueve archivos sueltos serían nueve
// oportunidades de escribir el frontmatter distinto.
const certificaciones = defineCollection({
  loader: file('./src/content/certificaciones.yaml'),
  schema: z.object({
    id: z.string(),
    nombre: z.string(),
    emisor: opcional(z.string()),
    // Solo cuando el nombre o el emisor cambian al traducirse; vacío = el mismo.
    nombre_en: opcional(z.string()),
    emisor_en: opcional(z.string()),
    // Varias certificaciones no traen fecha en el CV; exigirla obligaría a
    // inventarla.
    fecha: opcional(mes),
    horas: opcional(z.number().int().positive()),
    credencial: opcional(z.string()),
    url: opcional(z.url()),
    tipo: z.enum(['certificacion', 'curso']).default('certificacion'),

    // El archivo que sube el CMS (casi siempre un PDF): el visor flotante lo
    // abre sin salir de la página (ver Visor.astro/src/scripts/visor.ts).
    // `startsWith('/media/')` es el mismo candado que ya usa `foto` en
    // `perfil`, más abajo: es el único `public_folder` que sirve el CMS (ver
    // public/admin/config.yml), así que una ruta pegada a mano no pasa el
    // esquema. La extensión decide, en el visor, si el archivo se incrusta
    // como <object> (PDF) o como <img> (imagen); no se exige aquí ningún
    // carácter «seguro» en el nombre — un espacio u otro carácter del archivo
    // real que suba el dueño se codifica al renderizar (rutaMedia(), en
    // src/lib/render.ts), no al guardar el dato.
    archivo: opcional(archivoMedia),
  }),
});

// El perfil es único y no se lista, así que el YAML trae una sola clave de
// nivel superior («perfil») en vez de una lista con id. El loader `file()`
// trata un objeto (no un arreglo) como un mapa id → datos: cada clave de
// nivel superior se vuelve una entrada, así que esto da exactamente una
// entrada con id «perfil» — confirmado en
// node_modules/astro/dist/content/loaders/file.js (rama `typeof data ===
// 'object'`, línea ~78: `Object.entries(data)` y `store.set({ id, data:
// parsedData, ... })` por cada clave).
const perfil = defineCollection({
  loader: file('./src/content/perfil.yaml'),
  schema: z.object({
    nombre: z.string(),
    marca: z.string(),
    titular: z.string(),
    ubicacion: z.string(),
    disponibilidad: z.string(),

    // Para el CV. El párrafo de «Perfil profesional»: la web no tiene otro
    // lugar donde esté escrito, y un CV sin él no pasa de una lista de datos.
    resumen: opcional(z.string()),
    idiomas: z.array(z.object({ idioma: z.string(), nivel: z.string() })).default([]),

    correo: z.email(),
    // E.164: el signo más y de 6 a 15 dígitos, sin separadores. Es lo que
    // espera wa.me y lo que evita que el enlace y el número visible se
    // separen (ver telefonoLegible() en src/data/perfil.ts).
    telefono: z.string().regex(/^\+\d{6,15}$/, 'Formato E.164, por ejemplo +593958774749'),
    github: z.string(),
    linkedin: z.string(),
    orcid: z.string().regex(/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/, 'Formato ORCID, por ejemplo 0009-0004-2687-2314'),

    // Opcional: sin ella, el bloque de arranque de la portada cae al banner
    // ASCII (ver Terminal.astro). `src` vive bajo /media/, que es el único
    // `public_folder` que sirve el CMS (ver public/admin/config.yml) — así un
    // valor pegado desde otra ruta no pasa el esquema.
    foto: opcional(
      z.object({
        src: z.string().startsWith('/media/', 'Debe empezar con /media/'),
        alt: z.string().min(1, 'El alt no puede quedar vacío'),
      }),
    ),

    // Un enlace de distribuidor (afiliado), no un medio de contacto: por eso
    // no vive en enlacesDeContacto() (src/data/perfil.ts), que solo arma
    // formas de llegar a la persona, sino como su propio bloque de datos.
    // Opcional: sin alianza vigente, ni /contacto ni /sobre-mi muestran nada
    // (ver src/pages/contacto.astro y src/pages/sobre-mi.astro). La
    // divulgación viaja pegada al enlace, no suelta en la prosa de una sola
    // página, porque es obligatoria dondequiera que el enlace aparezca y el
    // enlace aparece en dos.
    // El enlace de distribuidor, con su divulgación pegada al dato y no suelta
    // en la prosa de una página: es obligatoria dondequiera que el enlace
    // aparezca, y aparece en /contacto y en /sobre-mi.
    //
    // opcional() por sí solo no alcanza, y el motivo es el mismo que explica su
    // propia definición: el panel no omite la clave, la guarda vacía. Vaciar los
    // campos desde el CMS deja un objeto con sus tres claves en blanco, que no
    // es '' ni null y por eso atraviesa esa normalización intacto. De ahí el
    // preprocesado de afuera: sin URL no hay enlace que mostrar, así que el
    // bloque entero se apaga —vacío y ausente significan lo mismo, igual que
    // en opcional()— en vez de romper el esquema con una URL inválida y
    // bloquear, desde el verificador del build de Cloudflare, la publicación de
    // todo el resto del sitio.
    //
    // Lo que sí falla a propósito es la URL cargada SIN divulgación: ahí no hay
    // nada que normalizar, hay un enlace con comisión sin declarar. Entre no
    // publicar y publicarlo sin avisar, no publicar.
    distribuidor: z.preprocess(
      (v: unknown) => {
        if (typeof v !== 'object' || v === null) return v;
        const { href } = v as Record<string, unknown>;
        return href === '' || href === null || href === undefined ? undefined : v;
      },
      opcional(
        z.object({
          etiqueta: z.string().min(1, 'La etiqueta no puede quedar vacía'),
          href: z.url(),
          // Una marca corta (`afiliado`) y no una frase: se dibuja junto al
          // enlace, en su misma fila. El tope impide que vuelva a ser un
          // párrafo sin que nadie lo note; trim() para que un espacio no
          // cuente como divulgación.
          divulgacion: z
            .string()
            .trim()
            .min(1, 'La marca de afiliado es obligatoria')
            .max(24, 'La marca de afiliado debe ser corta (24 caracteres como máximo)'),
        }),
      ),
    ),
  }),
});

// Lo que cambia del perfil al pasar al inglés. Todo lo demás (contacto, foto,
// enlaces) es el mismo dato y no se escribe dos veces: getPerfil() superpone
// esto sobre el perfil base. Cada campo es opcional: lo que falta cae al español.
const perfilEn = defineCollection({
  loader: file('./src/content/perfil.en.yaml'),
  schema: z.object({
    titular: opcional(z.string()),
    ubicacion: opcional(z.string()),
    disponibilidad: opcional(z.string()),
    resumen: opcional(z.string()),
    idiomas: z.array(z.object({ idioma: z.string(), nivel: z.string() })).default([]),
    foto_alt: opcional(z.string()),
    distribuidor_etiqueta: opcional(z.string()),
    distribuidor_divulgacion: opcional(z.string().max(24)),
  }),
});

export const collections = {
  paginas,
  experiencia,
  proyectos,
  publicaciones,
  aportes,
  educacion,
  certificaciones,
  perfil,
  perfilEn,
};
