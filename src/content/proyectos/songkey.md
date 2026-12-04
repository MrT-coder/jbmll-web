---
titulo: songkey, un filtro que evita descargar canciones repetidas
desc: Servicio autoalojado que, antes de descargar un enlace de YouTube, comprueba si la canción ya está en la biblioteca de Navidrome y agrega las nuevas a una lista.
estado: construyendo
contexto: personal
fecha: 2026-11
st:
  - Go
  - Docker
  - GitHub Actions
  - Navidrome
  - MeTube
  - yt-dlp
kw:
  - autoalojado
  - detección de duplicados
  - servidor doméstico
  - hardware modesto
  - código abierto
repo: https://github.com/MrT-coder/songkey
destacado: false
borrador: false
---

Construí un servicio autoalojado que responde una sola pregunta antes de descargar una canción: ¿ya la tengo? Recibe un enlace de YouTube, sea una canción o una lista completa, lo compara con mi biblioteca de Navidrome, rechaza los repetidos, le pasa a MeTube solo lo nuevo y agrega cada descarga terminada a una lista. Lo uso a diario desde un atajo del teléfono.

El código es público en [github.com/MrT-coder/songkey](https://github.com/MrT-coder/songkey).

## Tres capas de detección, de la más barata a la más cara

Primero se compara el identificador del video, una búsqueda en memoria sin llamadas de red. Si no coincide, una llamada de metadatos a yt-dlp normaliza el título, quitando «(Official Video)», «[HD]», «Lyrics», acentos y colaboraciones, y lo compara junto con la duración. Una diferencia de más de cuatro segundos descarta la coincidencia, para no confundir versiones en vivo o covers. Nada se descarta en silencio: un posible duplicado se informa con ambos títulos y el motivo, y `force=1` lo fuerza.

## Diseñado para un servidor de 2007

El servidor tiene dos núcleos y menos de 2 GB de RAM, así que evité trabajo en lugar de paralelizarlo. yt-dlp se invoca solo para enlaces nuevos, como un binario aparte, sin un intérprete residente. El proceso no hace peticiones mientras no hay descargas pendientes, y los escaneos de la biblioteca son incrementales y agrupados. songkey solo habla HTTP y no monta la carpeta de música, así que no puede tocarla ni por accidente.

## Publicación como imagen

Cada versión publica una imagen en GHCR para amd64 y arm64, de modo que nada se compila en el servidor. `go vet` y `go test -race` corren en cada cambio.

## Pendiente

La API HTTP todavía no está versionada. Planeo agregar huellas acústicas con Chromaprint como cuarta capa, aplicada después de la descarga.
