# Lager config/pa/statsbudsjett.json fra Finansdepartementets «Gul bok datagrunnlag» (Excel).
# Bruk: python3 scripts/verktoy/gulbok.py <fil.xlsx> <år> "<navn>"
import sys, json, collections, openpyxl
fil, aar, navn = sys.argv[1], int(sys.argv[2]), sys.argv[3]
wb = openpyxl.load_workbook(fil, read_only=True)
rader = list(wb['Data'].iter_rows(values_only=True))
h = rader[0]
rader = [dict(zip(h, r)) for r in rader[1:] if r[h.index('kap_nr')] is not None]
s = lambda x: (x or '').strip()
mill = lambda x: round(x / 1e6, 1)
dep = collections.OrderedDict()
omr = collections.defaultdict(float)
for r in rader:
    d = dep.setdefault(s(r['fdep_navn']), {'utg': 0, 'inn': 0, 'lan': 0, 'kap': collections.OrderedDict()})
    b = r['beløp'] or 0
    utgift = r['kap_nr'] < 3000
    if utgift:
        d['utg'] += b
        if r['post_nr'] >= 90: d['lan'] += b
        omr[s(r['omr_navn'])] += b
    else:
        d['inn'] += b
    k = d['kap'].setdefault(r['kap_nr'], {'nr': r['kap_nr'], 'navn': s(r['kap_navn']), 'kat': s(r['kat_navn']), 'omr': s(r['omr_navn']), 'b': 0, 'poster': []})
    k['b'] += b
    k['poster'].append({'nr': r['post_nr'], 'navn': s(r['post_navn']), 'b': mill(b), **({'stikkord': s(r['stikkord'])} if s(r['stikkord']) else {})})
ut = []
for n, d in dep.items():
    kap = sorted(d['kap'].values(), key=lambda k: k['nr'])
    for k in kap: k['b'] = mill(k['b'])
    ut.append({'navn': n, 'utgifter': mill(d['utg']), 'inntekter': mill(d['inn']), 'utgifterUtenLan': mill(d['utg'] - d['lan']), 'kapitler': kap})
ut.sort(key=lambda d: -d['utgifter'])
data = {
    'kilde': 'Finansdepartementet, Gul bok (datagrunnlag)',
    'forklaring': 'Bevilgningsforslag i millioner kroner. Utgifter er kapittel 1–2999, inntekter kapittel 3000–5999. «Uten lån» trekker fra post 90–99 (utlån, aksjer og overføringer til fond).',
    'budsjetter': [{'aar': aar, 'navn': navn, 'departementer': ut,
                    'omrader': sorted([{'navn': k, 'utgifter': mill(v)} for k, v in omr.items()], key=lambda x: -x['utgifter'])}],
}
json.dump(data, open('config/pa/statsbudsjett.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(rader), 'poster,', len(ut), 'departementer')
