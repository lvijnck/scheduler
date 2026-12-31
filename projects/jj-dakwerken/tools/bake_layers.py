"""Cuts the renders of roof_model.py to size for the site: public/roof/*.avif and src/lib/roof-images.json.

  python tools/bake_layers.py --src render --out public/roof --json src/lib/roof-images.json

The JSON says where every image goes, in percentages of the scene, and how wide its two files are.
"""
import argparse, json, os
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('--src', default='render'); ap.add_argument('--out', default='public/roof'); ap.add_argument('--json', default='src/lib/roof-images.json')
args = ap.parse_args()
ORIGIN = dict(garden_wide=(-.25, 0), garden_tall=(.2, 0))  # the same as GARDEN in roof_model.py

os.makedirs(args.out, exist_ok=True)
scene_w, scene_h = Image.open(f'{args.src}/base.png').size
images = {}
for file in sorted(os.listdir(args.src)):
    name = file.removesuffix('.png')
    image = Image.open(f'{args.src}/{file}').convert('RGBA')
    box = image.getchannel('A').point(lambda a: 255 * (a > 2)).getbbox()
    image = image.crop(box)
    x, y = ORIGIN.get(name, (0, 0))
    percent = lambda part, whole: round(100 * part / whole, 3)
    images[name] = dict(left=percent(box[0] + x * scene_w, scene_w), top=percent(box[1] + y * scene_h, scene_h),
                        width=percent(image.width, scene_w), height=percent(image.height, scene_h), pixels=[image.width // 2, image.width])
    for w in images[name]['pixels']:
        small = image.resize((w, round(image.height * w / image.width)), Image.LANCZOS) if w != image.width else image
        small.save(f'{args.out}/{name}-{w}.avif', quality=55 if name in ORIGIN else 75, speed=3)
with open(args.json, 'w') as out:
    json.dump(images, out, indent=2); out.write('\n')
