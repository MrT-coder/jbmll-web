---
titulo: songkey, a gate that stops duplicate song downloads
desc: Self-hosted service that, before downloading a YouTube link, checks whether the song is already in the Navidrome library and files new ones into a playlist.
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
  - self-hosted
  - duplicate detection
  - home server
  - modest hardware
  - open source
repo: https://github.com/MrT-coder/songkey
destacado: false
borrador: false
---

I built a self-hosted service that answers a single question before a song is downloaded: do I already have it? It takes a YouTube link, a single song or a whole playlist, checks it against my Navidrome library, rejects duplicates, hands only the new songs to MeTube and adds each finished download to a playlist. I use it every day from a phone shortcut.

The code is public at [github.com/MrT-coder/songkey](https://github.com/MrT-coder/songkey).

## Three detection layers, cheapest first

First it compares the video id, an in-memory lookup with no network call. If that does not match, one metadata call to yt-dlp normalizes the title, stripping "(Official Video)", "[HD]", "Lyrics", accents and featured artists, and compares it together with the duration. A difference of more than four seconds rules the match out, so live versions and covers are not mistaken for the same recording. Nothing is discarded silently: a suspected duplicate is reported with both titles and the reason, and `force=1` overrides it.

## Built for a server from 2007

The server has two cores and under 2 GB of RAM, so I avoided work instead of parallelizing it. yt-dlp is invoked only for new links, as a standalone binary, with no resident interpreter. The process makes no requests while no downloads are pending, and library scans are incremental and batched. songkey only speaks HTTP and does not mount the music folder, so it cannot touch it even by accident.

## Published as an image

Every release publishes an image to GHCR for amd64 and arm64, so nothing is compiled on the server. `go vet` and `go test -race` run on every change.

## Pending

The HTTP API is not versioned yet. I plan to add acoustic fingerprinting with Chromaprint as a fourth layer, applied after the download.
