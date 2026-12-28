"""Compare replay output against the pre-release engine on the same inputs."""
import json
import sys
from pathlib import Path

root = Path(sys.argv[1])
for cohort, size in [('held',720), ('replay',4896), ('no-elevation',4896)]:
    old, new = [json.loads((root / f'{cohort}-{rev}.json').read_text())
                for rev in ('old','new')]
    assert len(old) == len(new) == size
    seen = set()
    total = fixed = changed = 0
    for a,b in zip(old,new):
        key = ('site','date','context','region','high','mean')
        k = tuple(a[i] for i in key)
        assert k == tuple(b[i] for i in key) and k not in seen
        seen.add(k)
        assert a['picks'].keys() == b['picks'].keys()
        score = b['score']
        assert 0 <= score <= 100
        for species,pick in b['picks'].items():
            prev = a['picks'][species]
            total += 1
            assert len(pick) == 5 and len(set(pick[1:])) == 4
            assert pick[0] == ('active' if score >= 70 else 'suppressed' if score <= 35 else 'neutral')
            if prev[0] == 'missing':
                assert b['region']=='mountain_alpine' and species.endswith('_bass')
                fixed += 1
            else:
                changed += prev[1:] != pick[1:]
    print(cohort, total, 'sets,',fixed,'restored,', changed, 'changed')
    assert fixed == (816 if cohort == 'replay' else 0)
    for name in ['all','river','lake_pond','freezing']:
        def stats(rows):
            scores = [x['score'] for x in rows if x['date'][5:7] in ('12','01','02')
                      and (name in ('all',x['context']) or (name=='freezing' and x['high']<=32))]
            return len(scores), round(sum(scores)/len(scores)/10,2), sum(s>=65 for s in scores),sum(s>=80 for s in scores)
        print(name, stats(old), stats(new))

import csv
sensors = Path(__file__).resolve().parents[3] / 'docs/audits/river-run-muskegon-winter-steelhead-activity-review-100.csv'
with sensors.open() as f:
    by_date = {r['date']: float(r['temp_f']) for r in csv.DictReader(f)}
for rev in ('old','new'):
    overlap = [(r['score'],by_date[r['date']]) for r in json.loads((root/f'held-{rev}.json').read_text())
               if r['site']=='Croton' and r['context']=='river' and r['date'] in by_date]
    assert len(overlap)==22
    print('Croton',rev,len(overlap),'matched days',min(t for _,t in overlap),max(t for _,t in overlap),
          'F, Good+',sum(s>=65 for s,_ in overlap),'mean',round(sum(s for s,_ in overlap)/220,2))
