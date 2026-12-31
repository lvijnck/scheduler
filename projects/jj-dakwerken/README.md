# jj-dakwerken

One-page website for JJ Dakwerken, roofers in Bilzen. Next.js, Tailwind and shadcn, built to plain files for any
static host. You need Node.js 26 or newer.

```sh
make install
make dev      # http://localhost:3002
make build    # writes out/
```

## Before launch

The site is still a concept. Until these are done, keep `noindex` in `src/app/layout.tsx` and the notice in the footer.

- **Contact form**: it only shows a confirmation. Nothing is sent.
- **Projects and images**: all images are 3D renders, and the project names and texts are made up.
- **Texts**: JJ should check the explanations of the roof layers, services and benefits.
- **Logo**: plain text for now. Ask JJ for the file.

## The scrolling roof

`src/app/roof-story.tsx` draws one of 96 frames from `public/roof`, chosen by the scroll position. The layers, their
texts and their frames are in `src/lib/roof-story.ts`.

The frames are opaque, with the colour of the dark band in them. Another background needs new frames: run
`tools/frames_to_webp.py --paper '<colour>'` from the original concept (`jj-dakwerken.zip`). It also has the transparent
frames (15 MB) and the Blender model, which are not in this repository.
