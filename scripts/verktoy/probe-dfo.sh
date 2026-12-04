#!/usr/bin/env bash
# Laster ned DFØs filer om bevilgninger og statsregnskapet og skriver struktur og utvalg (kjøres i GitHub Actions)
set +e
B=https://statsregnskapet.dfo.no/nedlasting
mkdir -p /tmp/dfo && cd /tmp/dfo
for f in bevilgninger_beskrivelse_av_kolonner.csv statsregnskapet_beskrivelse_av_kolonner.csv; do echo "== $f"; curl -sL "$B/$f" | head -60; done
for f in bevilgninger_full_historikk.zip statsregnskapet_full_historikk.zip; do
  curl -sL -o $f "$B/$f"; echo "== $f $(stat -c %s $f) byte"; unzip -l $f | head -20; unzip -o -q $f -d ${f%.zip}
done
for d in bevilgninger_full_historikk statsregnskapet_full_historikk; do
  for c in $(find $d -type f | head -3); do
    echo "== $c $(wc -l < "$c") linjer, $(file -b "$c")"
    head -c 3000 "$c" | iconv -f latin1 -t utf8 2>/dev/null | head -6
  done
done
