---
titulo: Álbum del Mejor Papá, a printable sticker album editor
desc: Web editor that builds a World Cup–style sticker album from your own photos and downloads it as a print-ready PDF, without the photos ever leaving the browser.
estado: archivado
fecha: 2026-05
st:
  - JavaScript
  - Tailwind CSS
  - jsPDF
  - modern-screenshot
  - Cloudflare
kw:
  - PDF generation
  - print imposition
  - in-browser privacy
  - static site
repo: https://github.com/MrT-coder/album-papa
demo: https://album-papa.pages.dev/
destacado: false
borrador: false
---

I built a web editor that assembles a World Cup–style sticker album dedicated to dad: you edit the texts, upload the photos, and download as PDF the album, the sticker sheets to cut out, and a collectible pack to fold.

You can try it at [album-papa.pages.dev](https://album-papa.pages.dev/). The code is public at [github.com/MrT-coder/album-papa](https://github.com/MrT-coder/album-papa).

![The editor with the cover fields on the left and the album preview on the right](/media/album-papa-editor.webp "The editor and the preview, which updates as you type.")

## Photos never leave the browser

They are family photos, so there is no backend. The site is static, progress is saved in localStorage, and each photo is scaled down to at most 900 px before it is stored. There is no tracking and there are no cookies.

## A PDF made of images

To make the PDF look exactly like the preview, I rasterize each page with modern-screenshot and pack it with jsPDF. I set the scale to 1.5 and JPEG quality to 0.85, which cut the file size roughly in half with no visible loss. I split the download into three PDFs (album, stickers and pack) so each one prints on the paper it needs.

![The album's intro page with the message on the left and the first two sticker slots](/media/album-papa-intro.webp "Pages are laid out as a book, to print double-sided and fold in half.")

## Measurements that work on paper

Pages are laid out as a landscape booklet, to be folded in half. Each sticker prints at 39 × 52 mm, the same size as the slot it goes into. Text fields limit characters by the real width of each banner in the Bebas Neue font, so a long text cannot break the layout.

## Size and security

I shrank the background image from 5.6 MB to 377 KB. The site is served on Cloudflare Pages with CSP, X-Frame-Options and Permissions-Policy headers. I also kept the dependencies free of known vulnerabilities according to `bun audit`.

![The editor on a phone, with the floating button that opens the preview](/media/album-papa-movil.webp "On the phone, the preview opens from a floating button.")
