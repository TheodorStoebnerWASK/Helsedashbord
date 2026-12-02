# Lager config/pa/lokalvalgte-2023.json fra Valgdirektoratets lister over valgte kandidater (Excel).
# Bare innvalgte representanter tas med, og bare navn, parti og rangering (ikke fødselsdato).
# Bruk: python3 scripts/verktoy/lokalvalgte.py <kommunestyre.xlsx> <fylkesting.xlsx>
import sys, json, collections, openpyxl

def les(fil, nr, navn):
    wb = openpyxl.load_workbook(fil, read_only=True)
    rader = list(wb.worksheets[0].iter_rows(values_only=True))
    h = rader[0]
    ut = collections.OrderedDict()
    for r in rader[1:]:
        r = dict(zip(h, r))
        if str(r.get('innvalgt') or '').lower() != 'ja': continue
        e = ut.setdefault(str(r[nr]).zfill(4 if nr == 'kommunenummer' else 2), {'navn': r[navn], 'partier': collections.Counter(), 'valgte': []})
        e['partier'][r['partinavn']] += 1
        e['valgte'].append([r['navn'], r['partinavn'], r.get('personstemmer') or 0])
    for e in ut.values():
        e['mandater'] = sum(e['partier'].values())
        e['partier'] = dict(e['partier'].most_common())
        e['valgte'].sort(key=lambda v: (-e['partier'][v[1]], v[1], -(v[2] or 0)))
    return ut

ko = les(sys.argv[1], 'kommunenummer', 'kommune')
fy = les(sys.argv[2], 'fylkesnummer', 'fylke')
json.dump({'kilde': 'Valgdirektoratet: valgte kandidater ved kommunestyre- og fylkestingsvalget 2023 (med forbehold om senere endringer)', 'kommuner': ko, 'fylker': fy},
          open('config/pa/lokalvalgte-2023.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(ko), 'kommuner,', sum(e['mandater'] for e in ko.values()), 'kommunestyrerepresentanter;', len(fy), 'fylker,', sum(e['mandater'] for e in fy.values()), 'fylkestingsrepresentanter')
