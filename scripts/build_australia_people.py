"""Build the 2025 Australian House people map from pinned AEC returns. Bismillah."""
import argparse
import csv
import hashlib
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'data/sources/australia-people-2025'
OUTPUT = ROOT / 'data/australia_2025_people.json'
CHECKSUMS = {
    'HouseMembersElectedDownload-31496.csv': '2bb8da54d136fcb93b2b775d59f0d234998583966e00d35645f4df8e4d38b32c',
    'HousePartyRepresentationLeadingDownload-31496.csv': 'b2d2584d5dbb128df7b5f11851757274867349dfd90b9190a0cca4bf95df7cee',
}
PARTIES = [
    ('Australian Labor Party', 'Labor', '#c43e43', 'Labor'),
    ('Liberal', 'Liberal', '#24589b', 'Coalition'),
    ('Liberal National Party of Queensland', 'LNP', '#497db4', 'Coalition'),
    ('The Nationals', 'Nationals', '#183d70', 'Coalition'),
    ('Independent', 'Independent', '#008b91', 'Independent'),
    ('The Greens', 'Greens', '#398347', 'Greens'),
    ('Centre Alliance', 'Centre Alliance', '#d59021', 'Centre Alliance'),
    ("Katter's Australian Party (KAP)", "Katter’s", '#8c509e', "Katter's Australian Party"),
]
REGION_TOTALS = dict(NSW=46, VIC=38, QLD=30, WA=16, SA=10, TAS=5, ACT=3, NT=2)

def official_rows(name):
    path = SOURCE / name
    assert hashlib.sha256(path.read_bytes()).hexdigest() == CHECKSUMS[name], f'Source changed: {name}'
    with path.open(encoding='utf-8-sig', newline='') as handle:
        next(handle)  # AEC archive metadata line
        return list(csv.DictReader(handle))

def build():
    members = official_rows('HouseMembersElectedDownload-31496.csv')
    representation = official_rows('HousePartyRepresentationLeadingDownload-31496.csv')
    with (ROOT / 'data/federal_2025_au_district_summary.csv').open(newline='') as handle:
        summary_rows = list(csv.DictReader(handle))
    summary = {r['district']: r for r in summary_rows}
    assert len(members) == len(summary_rows) == len(summary) == 150
    assert {r['DivisionNm'] for r in members} == set(summary)
    assert len({r['DivisionID'] for r in members}) == 150
    palette = {name: {'short': short, 'color': color, 'bloc': bloc} for name, short, color, bloc in PARTIES}
    for m in members:
        assert m['StateAb'] in REGION_TOTALS and m['PartyNm'] in palette
        s = summary[m['DivisionNm']]
        assert s['elected_party'] == m['PartyNm'], m['DivisionNm']
        assert s['winner'] == s['elected_member'], m['DivisionNm']
        assert int(s['winner_final_votes']) + int(s['runner_up_final_votes']) == int(s['formal_votes']), m['DivisionNm']
        assert int(s['final_margin']) == int(s['winner_final_votes']) - int(s['runner_up_final_votes']), m['DivisionNm']
        assert s['elected_member'] == f"{m['Surname']}, {m['GivenNm']}", m['DivisionNm']
    totals = Counter(m['PartyNm'] for m in members)
    assert list(totals[name] for name, *_ in PARTIES) == [94, 18, 16, 9, 10, 1, 1, 1]
    regions = {}
    for code, count in REGION_TOTALS.items():
        rows = [m for m in members if m['StateAb'] == code]
        assert len(rows) == count
        counts = Counter(m['PartyNm'] for m in rows)
        for rep in representation:
            if rep['Party'] in palette:
                assert int(rep[code]) == counts[rep['Party']], (code, rep['Party'])
        blocs = Counter()
        for party, n in counts.items():
            blocs[palette[party]['bloc']] += n
        leaders = [party for party, n in blocs.items() if n == max(blocs.values())]
        leader = leaders[0] if len(leaders) == 1 else 'Tied'
        regions[code] = {
            'counts': {party: counts[party] for party in palette if counts[party]},
            'leader': leader,
            'fill': {'Labor': '#d28d83', 'Coalition': '#88aac9'}.get(leader, '#b4c3c8'),
            'members': [{'division': m['DivisionNm'], 'division_id': int(m['DivisionID']), 'name': f"{m['GivenNm']} {m['Surname']}", 'party': m['PartyNm'],
                         'final_share': round(int(summary[m['DivisionNm']]['winner_final_votes']) / int(summary[m['DivisionNm']]['formal_votes']) * 100, 3),
                         'lead_pct': round(int(summary[m['DivisionNm']]['final_margin']) / int(summary[m['DivisionNm']]['formal_votes']) * 100, 3)} for m in sorted(rows, key=lambda m: m['DivisionNm'])],
        }
    return {
        'election': 'Australian Federal 2025', 'total': 150, 'majority': 76,
        'snapshot': 'Final 2025 election outcome; not current membership',
        'source': 'https://results.aec.gov.au/31496/Website/HousePartyRepresentationLeading-31496.htm',
        'source_files': CHECKSUMS,
        'source_note': "The archived party-summary CSV retains a stale 'Too close to attribute' row. Only named-party counts are used; all 150 named elected members reconcile with the repository results and the AEC final party table.",
        'palette': palette, 'totals': dict(totals), 'regions': regions,
    }

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    text = json.dumps(build(), indent=2, ensure_ascii=False) + '\n'
    if args.check:
        assert OUTPUT.read_text() == text, 'Generated Australian delegation data is stale'
    else:
        OUTPUT.write_text(text)
    print('Validated: 150 House seats across 8 regions; 94 Labor, 43 Coalition, 13 crossbench; every named party and state reconciles to AEC data.')
