---
titulo: Álbum del Mejor Papá, un editor de álbum de figuritas para imprimir
desc: Editor web que arma un álbum de figuritas estilo mundial con fotos propias y lo descarga en PDF listo para imprimir, sin que las fotos salgan del navegador.
estado: archivado
fecha: 2026-05
st:
  - JavaScript
  - Tailwind CSS
  - jsPDF
  - modern-screenshot
  - Cloudflare
kw:
  - generación de PDF
  - imposición para impresión
  - privacidad en el navegador
  - sitio estático
repo: https://github.com/MrT-coder/album-papa
demo: https://album-papa.pages.dev/
destacado: false
borrador: false
---

Construí un editor web que arma un álbum de figuritas al estilo de un mundial, dedicado a papá: se editan los textos, se suben las fotos y se descargan en PDF el álbum, las hojas de cromos para recortar y un sobre coleccionable para armar.

Puedes probarlo en [album-papa.pages.dev](https://album-papa.pages.dev/). El código es público en [github.com/MrT-coder/album-papa](https://github.com/MrT-coder/album-papa).

![El editor con los campos de la portada a la izquierda y la vista previa del álbum a la derecha](/media/album-papa-editor.webp "El editor y la vista previa, que se actualiza al escribir.")

## Las fotos no salen del navegador

Son fotos familiares, así que no hay backend. El sitio es estático, el progreso se guarda en localStorage y cada foto se reduce a 900 px como máximo antes de guardarla. No hay tracking ni cookies.

## Un PDF hecho de imágenes

Para que el PDF se vea igual que la vista previa, rasterizo cada página con modern-screenshot y la empaqueto con jsPDF. Ajusté la escala a 1.5 y la calidad JPEG a 0.85, lo que redujo el peso a cerca de la mitad sin perder calidad visible. Separé la descarga en tres PDF (álbum, cromos y sobre) para que cada uno se imprima en el papel que le corresponde.

![Página de introducción del álbum con el mensaje a la izquierda y los dos primeros espacios para figuritas](/media/album-papa-intro.webp "Las páginas se arman en formato libro, para imprimir a doble cara y doblar al medio.")

## Medidas que sirven al imprimir

Las páginas se acomodan en formato libro horizontal, para doblarlas a la mitad. Cada cromo mide 39 × 52 mm impreso, igual que el espacio que lo recibe. Los campos de texto limitan los caracteres según el ancho real de cada franja con la fuente Bebas Neue, para que un texto largo no rompa el diseño.

## Peso y seguridad

Pasé la imagen de fondo de 5.6 MB a 377 KB. El sitio se sirve en Cloudflare Pages con cabeceras CSP, X-Frame-Options y Permissions-Policy. Además, mantuve las dependencias sin vulnerabilidades conocidas según `bun audit`.

![El editor en un celular, con el botón flotante para abrir la vista previa](/media/album-papa-movil.webp "En el celular, la vista previa se abre desde un botón flotante.")
