---
titulo: jbn-player, un reproductor de música de bandeja para un servidor Navidrome
desc: Reproductor de escritorio para Windows y Linux que vive en la bandeja del sistema, reproduce desde un servidor Navidrome propio y sigue funcionando sin conexión.
estado: construyendo
contexto: personal
fecha: 2026-11
st:
  - Go
  - Preact
  - libmpv
  - Navidrome
kw:
  - reproductor de música
  - bandeja del sistema
  - modo sin conexión
  - API Subsonic
  - código abierto
repo: https://github.com/MrT-coder/jbn-player
destacado: false
borrador: false
---

Construí un reproductor de música para Windows y Linux que vive en la bandeja del sistema y reproduce desde mi propio servidor Navidrome, mediante la API Subsonic. Es el equivalente en el PC de la app que ya usaba en el teléfono. Tiene licencia MIT.

![La ventana de jbn-player en la pestaña de álbumes, con el buscador, los filtros de orden y el aviso de una versión nueva con el botón Update](/media/jbn-player-albums.webp "La ventana que se abre desde la bandeja, con el aviso de actualización.")

El código es público en [github.com/MrT-coder/jbn-player](https://github.com/MrT-coder/jbn-player).

## Un proceso que solo reproduce

La prioridad fue el consumo. El proceso residente solo carga el ícono de la bandeja, su menú y el motor de audio, sin ninguna biblioteca de interfaz. El audio corre sobre libmpv, que se carga en tiempo de ejecución con purego, así que el ejecutable se compila sin cgo y sale uno por plataforma.

## Una ventana que se destruye al cerrarse

Para navegar la biblioteca se abre una ventana pequeña junto a la bandeja: WebView2 en Windows y WebKitGTK en Linux, con la interfaz en Preact sin paso de compilación. Corre como un proceso aparte que termina al cerrarse, así no queda un navegador ocupando memoria. Se comunica con el reproductor por HTTP solo en loopback, con un token que únicamente puede leer el mismo usuario.

## Música sin servidor

Una canción, un álbum o una lista se pueden marcar para escucharlos sin conexión. Si existe la copia local, se usa; si no, la canción se transmite desde el servidor. Cuando el servidor no responde, la ventana pasa a modo sin conexión y muestra solo la música descargada, con sus portadas.

## Agregar música con songkey

Desde la pestaña de listas se pega un enlace de YouTube, y el reproductor lo envía a [songkey](/proyectos/songkey), que rechaza las canciones repetidas antes de descargarlas, y sigue el progreso hasta que la canción llega a la biblioteca. El token de songkey se guarda cifrado y nunca llega a la página de la ventana.

## Un atajo global también en Wayland

En Wayland una aplicación no puede registrar un atajo de teclado global por sí misma, así que en Linux lo pido al escritorio mediante el portal GlobalShortcuts de XDG: la primera vez el escritorio pide confirmarlo y desde entonces lo administra él. Lo probé en KDE Plasma 6. En Windows se registra directamente y se rechaza una combinación que otra aplicación ya ocupa.

## Actualización desde la propia ventana

Desde la versión 0.7.0, el reproductor consulta la última versión publicada en GitHub como máximo una vez al día y solo con la ventana abierta. Si hay una nueva, muestra un aviso: el botón ejecuta el mismo instalador en segundo plano y el reproductor se reinicia en la versión nueva. No envía nada sobre el usuario ni su biblioteca.

## Credenciales cifradas

Las contraseñas se guardan con DPAPI en Windows y con AES-GCM en Linux, bajo una clave que solo puede leer el usuario.

## Pendiente

Es una versión temprana (v0.x). macOS y móviles no están previstos por ahora.
