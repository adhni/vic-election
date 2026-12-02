"""Build generalized, shared-border geometry for the people map. Bismillah.

Regenerate with Python + shapely and Node/npm installed. The main explorer keeps
its original detail. --check is offline and uses only the Python standard library.
"""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'data/federal_2025_au_division_boundaries.geojson'
OUTPUT = ROOT / 'data/australia_2025_people_districts.geojson'
VERSION = '0.7.45'


def coordinates(value):
    if isinstance(value[0], (float, int)):
        yield value
    else:
        for child in value:
            yield from coordinates(child)


def contains(geometry, point):
    polygons = [geometry['coordinates']] if geometry['type'] == 'Polygon' else geometry['coordinates']
    x, y = point
    for polygon in polygons:
        inside = False
        for ring in polygon:
            for a, b in zip(ring, ring[1:]):
                if (a[1] > y) != (b[1] > y) and x < (b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]:
                    inside = not inside
        if inside:
            return True
    return False


def validate(data):
    original = json.loads(SOURCE.read_text())
    assert data['source_sha256'] == hashlib.sha256(SOURCE.read_bytes()).hexdigest()
    features = data['features']
    assert len(features) == 150
    assert [f['properties']['district'] for f in features] == [f['properties']['district'] for f in original['features']]
    for f in features:
        assert contains(f['geometry'], f['properties']['anchor']), f['properties']['district']
        assert all(-180 <= p[0] <= 180 and -90 <= p[1] <= 90 for p in coordinates(f['geometry']['coordinates']))
    assert sum(sum(1 for _ in coordinates(f['geometry']['coordinates'])) for f in features) < 45000
    assert OUTPUT.stat().st_size < 1000000
    print(f'Validated 150 districts and interior anchors; generalized asset {OUTPUT.stat().st_size:,} bytes.')


def build(simplified):
    from shapely.geometry import shape
    data = json.loads(simplified.read_text())
    for f in data['features']:
        geometry = shape(f['geometry'])
        assert geometry.is_valid and not geometry.is_empty
        largest = max(geometry.geoms, key=lambda p: p.area) if geometry.geom_type == 'MultiPolygon' else geometry
        anchor = largest.centroid
        if not largest.contains(anchor):
            anchor = largest.representative_point()
        f['properties'] = {'district': f['properties']['district'], 'anchor': [round(anchor.x, 6), round(anchor.y, 6)]}
    data = {'type': 'FeatureCollection', 'source_sha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
            'source': 'https://www.aec.gov.au/Electorates/files/2025/AUS-March-2025-esri.zip',
            'generalization': f'mapshaper {VERSION}; clean; simplify 10% keep-shapes; precision 0.00001. Display geometry, not legal boundaries.',
            'features': data['features']}
    OUTPUT.write_text(json.dumps(data, separators=(',', ':')) + '\n')
    validate(data)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--from-simplified', type=Path, help='use an already generalized mapshaper result')
    args = parser.parse_args()
    if args.check:
        validate(json.loads(OUTPUT.read_text()))
    elif args.from_simplified:
        build(args.from_simplified)
    else:
        with tempfile.TemporaryDirectory() as temp:
            target = Path(temp) / 'districts.geojson'
            subprocess.run(['npx', '--yes', f'mapshaper@{VERSION}', str(SOURCE), '-clean', '-simplify', '10%', 'keep-shapes', '-o', 'format=geojson', 'precision=0.00001', str(target)], check=True)
            build(target)
