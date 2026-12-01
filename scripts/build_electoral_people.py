"""Build 2024 House and post-election Senate party delegations. Bismillah."""
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def winners(filename):
    with (ROOT / 'data' / filename).open() as handle:
        return list({r['constituency_code']: r for r in csv.DictReader(handle)}.values())

house = defaultdict(Counter)
for row in winners('us_2024_house_fpp.csv'):
    house[row['electorate_type']][row['elected_party']] += 1
senate = defaultdict(Counter)
# Three distinct regular Senate classes: all 100 seats, not just 2024 contests.
# Same-party replacements/special elections do not change these party counts.
for year in (2020, 2022, 2024):
    for row in winners(f'us_{year}_senate_state_fpp.csv'):
        senate[row['district']][row['elected_party']] += 1
assert sum(map(lambda c: sum(c.values()), house.values())) == 435
assert sum(c['Republican'] for c in house.values()) == 220
assert len(senate) == 50 and all(sum(c.values()) == 2 for c in senate.values())
assert Counter({p: sum(c[p] for c in senate.values()) for p in ('Republican', 'Democratic', 'Independent')}) == Counter(Republican=53, Democratic=45, Independent=2)
output = {
    'snapshot': '2024 election outcome, including continuing Senate seats; not current membership',
    'sources': {
        'house': 'https://history.house.gov/Congressional-Overview/Profiles/119th/',
        'house_returns': 'data/us_2024_house_fpp.csv',
        'senate': 'https://www.govinfo.gov/content/pkg/CCAL-119scal-2025-01-29/pdf/CCAL-119scal-2025-01-29-pt1.pdf',
        'senate_returns': [f'data/us_{y}_senate_state_fpp.csv' for y in (2020, 2022, 2024)],
    },
    'house': dict(house), 'senate': dict(senate),
}
(ROOT / 'data' / 'us_2024_people_delegations.json').write_text(json.dumps(output, indent=2) + '\n')
print('Validated House: 220 R / 215 D. Senate: 53 R / 45 D / 2 I, two per state.')
