---
titulo: jbn-player, a tray music player for a Navidrome server
desc: Desktop player for Windows and Linux that lives in the system tray, plays from your own Navidrome server and keeps working offline.
estado: construyendo
contexto: personal
fecha: 2026-11
st:
  - Go
  - Preact
  - libmpv
  - Navidrome
kw:
  - music player
  - system tray
  - offline mode
  - Subsonic API
  - open source
repo: https://github.com/MrT-coder/jbn-player
destacado: false
borrador: false
---

I built a music player for Windows and Linux that lives in the system tray and plays from my own Navidrome server through the Subsonic API. It is the PC counterpart of the app I already used on my phone. It is released under the MIT license.

![The jbn-player window on the albums tab, with the search box, the sort filters and a new-version notice with an Update button](/media/jbn-player-albums.webp "The window that opens from the tray, showing the update notice.")

The code is public at [github.com/MrT-coder/jbn-player](https://github.com/MrT-coder/jbn-player).

## A process that only plays

Resource use came first. The resident process loads only the tray icon, its menu and the audio engine, with no UI toolkit at all. Audio runs on libmpv, loaded at runtime with purego, so the executable builds without cgo and ships as one file per platform.

## A window that is destroyed on close

To browse the library, a small window opens next to the tray: WebView2 on Windows and WebKitGTK on Linux, with a Preact UI that needs no build step. It runs as a separate process that exits when closed, so no browser engine stays in memory. It talks to the player over loopback-only HTTP, with a token only the same user can read.

## Music without the server

A song, album or playlist can be marked for offline listening. If a local copy exists it is used; otherwise the song is streamed from the server. When the server does not answer, the window switches to offline mode and shows only the downloaded music, with its covers.

## Adding music with songkey

From the playlists tab you paste a YouTube link, the player sends it to [songkey](/en/proyectos/songkey), which rejects duplicate songs before they are downloaded, and follows it until the song reaches the library. The songkey token is stored encrypted and never reaches the window's web page.

## A global shortcut on Wayland too

On Wayland an application cannot register a global keyboard shortcut by itself, so on Linux I ask the desktop for it through the XDG GlobalShortcuts portal: the desktop asks for confirmation once and owns the keys from then on. I tested it on KDE Plasma 6. On Windows it is registered directly, and a combination another application already holds is refused.

## Updating from the window itself

Since version 0.7.0, the player checks the latest GitHub release at most once a day, and only while the window is open. When there is a new one, it shows a notice: the button runs the same installer in the background and the player restarts on the new version. Nothing about the user or their library is sent.

## Encrypted credentials

Passwords are stored with DPAPI on Windows and with AES-GCM on Linux, under a key only the user can read.

## Pending

It is an early version (v0.x). macOS and mobile are not planned for now.
