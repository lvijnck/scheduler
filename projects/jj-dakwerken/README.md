# jj-dakwerken

One-page website for JJ Dakwerken, roofers in Bilzen. Next.js, Tailwind and shadcn, built to plain files for any
static host. You need Node.js 26 or newer.

```sh
make install
make dev      # http://localhost:3002
make build    # writes out/
```

## Before launch

The site is still a concept. Until these are done, keep `noindex` in `src/app/layout.tsx`.

- **Images**: the house is a 3D render, not work of JJ.
- **Texts**: JJ should check the explanations of the roof layers.
- **Logo**: plain text for now. Ask JJ for the file.

## The scrolling roof

The hero and the roof story are one shot: the camera rises from the garden, evening falls, and the same house opens layer
by layer. `src/app/roof-story.tsx` draws one of 120 frames, chosen by the scroll position. The layers, their texts and
their frames are in `src/lib/roof-story.ts`. `public/roof/wide` is for landscape screens, `public/roof/tall` for phones.

To change the house, the garden or the camera, edit `tools/roof_model.py` and render again. This takes about 15 minutes
on a recent Mac; leave out `--gpu` elsewhere. It needs Python 3.13.

```sh
uv venv --python 3.13 .venv && uv pip install bpy==5.3.1 numpy pillow
.venv/bin/python tools/fetch_assets.py assets3d   # plants, sky and wood from Poly Haven, CC0, 320 MB
for view in wide tall; do
  .venv/bin/python tools/roof_model.py --gpu --view $view --out render/$view
  .venv/bin/python tools/roof_model.py --gpu --view $view --out render/$view-hero --frames 0 --scale 1.6 --samples 128
done
.venv/bin/python tools/bake_frames.py
```

Frames that exist are skipped, so delete `render/` after a change. For a quick look, add `--frames 0,22,60 --scale .5`.
