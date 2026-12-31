"""Turns the transparent renders of roof_model.py into the frames of the site, in public/roof.

  python tools/bake_frames.py --src render --out public/roof

The light sky of the hero turns into the dark band while the garden fades out, so the frames are opaque and the page
only has to show them. (A transparent WebP showed banding in the soft shadow.)
"""
import argparse, os
from multiprocessing import Pool
import numpy as np
from PIL import Image

SKY_TOP, SKY_LOW, DARK = (np.array(c, float) for c in ((244, 241, 236), (233, 220, 202), (30, 27, 25)))
FRAMES = 120
time_of = lambda f: -24 + f * 128 / (FRAMES - 1)

ap = argparse.ArgumentParser()
ap.add_argument('--src', default='render'); ap.add_argument('--out', default='public/roof')
ap.add_argument('--frames', type=int, nargs='*', default=range(FRAMES))
args = ap.parse_args()
noise = np.random.default_rng(1)

def fade(t, a, b):
    x = min(1, max(0, (t - a) / (b - a)))
    return x * x * (3 - 2 * x)

def bake(path, dark):
    """Puts a render on the sky, which is as dark as the number `dark` says. Also gives the opacity of the render."""
    px = np.asarray(Image.open(path).convert('RGBA')).astype(float)
    h, w = px.shape[:2]
    alpha = px[..., 3:] / 255
    y = np.linspace(0, 1, h)[:, None, None]
    sky = SKY_TOP + (SKY_LOW - SKY_TOP) * np.clip(y / .55, 0, 1)
    out = px[..., :3] * alpha + (sky * (1 - dark) + DARK * dark) * (1 - alpha)
    return out + noise.uniform(-.5, .5, (h, w, 1)) * (alpha < .75), alpha

def save(pixels, target, quality):
    os.makedirs(os.path.dirname(target), exist_ok=True)
    Image.fromarray(np.clip(pixels, 0, 255).round().astype('uint8')).save(target, quality=quality, method=6)

def frame(job):
    view, f = job
    t = time_of(f)
    garden, plain = (f'{args.src}/{view}/{f:03d}{part}.png' for part in ('-garden', ''))
    if not os.path.exists(garden):
        pixels, _ = bake(plain, 1)
    else:
        dark = fade(t, -18, -7)
        pixels, _ = bake(garden, dark)
        if os.path.exists(plain):
            house, alpha = bake(plain, 1)
            # Evening falls over the garden, not over the house. Then the garden disappears.
            pixels += (DARK - pixels) * .85 * dark * (1 - np.clip((alpha - .8) / .2, 0, 1))
            k = fade(t, -15, -3)
            pixels = pixels * (1 - k) + house * k
    save(pixels, f'{args.out}/{view}/{f:03d}.webp', 80)

if __name__ == '__main__':
    with Pool() as pool:
        pool.map(frame, [(view, f) for view in ('wide', 'tall') for f in args.frames])
    # The first thing a visitor sees, so sharper than the frames.
    for view in ('wide', 'tall'):
        save(bake(f'{args.src}/{view}-hero/000-garden.png', 0)[0], f'{args.out}/{view}/hero.webp', 82)
