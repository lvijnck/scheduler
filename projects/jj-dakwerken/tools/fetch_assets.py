"""Downloads the plants, sky and wood of the 3D scene from Poly Haven (all CC0) to a folder, about 320 MB.

  python tools/fetch_assets.py assets3d
"""
import json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

MODELS = ('tree_small_02', 'jacaranda_tree', 'searsia_lucida', 'grass_medium_01', 'grass_bermuda_01')

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'}), timeout=120).read()

def save(job):
    url, path = job
    if os.path.exists(path): return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = get(url)
    with open(path, 'wb') as f: f.write(data)

def files(asset): return json.loads(get(f'https://api.polyhaven.com/files/{asset}'))

out = sys.argv[1]; jobs = []
for name in MODELS:
    blend = files(name)['blend']['1k']['blend']
    jobs.append((blend['url'], f'{out}/{name}/{name}.blend'))
    for path, file in blend['include'].items():
        assert '..' not in path and not path.startswith('/'), path
        jobs.append((file['url'], f'{out}/{name}/{path}'))
jobs.append((files('citrus_orchard_road_puresky')['hdri']['2k']['hdr']['url'], f'{out}/sky.hdr'))
wood = files('oak_wood_planks')
for part, key in (('color', 'Diffuse'), ('rough', 'Rough')): jobs.append((wood[key]['1k']['jpg']['url'], f'{out}/wood_{part}.jpg'))
with ThreadPoolExecutor(8) as pool: list(pool.map(save, jobs))
