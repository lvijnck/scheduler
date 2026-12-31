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

The house is a stack of still images in `public/roof`, one or two per roof layer, all from the same point of view.
`src/app/roof-story.tsx` picks the step that is in the middle of the screen, and CSS transitions move the layers up and
down. The layers, their texts and how far they lift are in `src/lib/roof-story.ts`.

To change the house or the garden, edit `tools/roof_model.py` and render again. This takes a few minutes on a recent
Mac; leave out `--gpu` elsewhere. It needs Python 3.13.

```sh
uv venv --python 3.13 .venv && uv pip install bpy==5.3.1 numpy pillow
.venv/bin/python tools/fetch_assets.py assets3d   # plants, sky and wood from Poly Haven, CC0, 320 MB
.venv/bin/python tools/roof_model.py --gpu        # add --scale .3 for a quick look
.venv/bin/python tools/bake_layers.py
```
