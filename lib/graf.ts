// Én grafdefinisjon → ECharts (skjerm), PNG (utklippstavle/fil) og innebygd PowerPoint-graf (redigerbar i PPT).
import type { EChartsOption } from 'echarts';
import { S } from '@/lib/sektor';

export interface Serie {
  navn: string;
  data: (number | null)[]; // null = mangler (tegnes ikke, aldri som 0)
  farge?: string;
  fargerPerPunkt?: string[]; // f.eks. partifarge per stolpe
}

export interface GrafSpec {
  id: string;
  tittel: string;
  undertittel?: string;
  kilde?: string;
  form: 'stolpe' | 'liggende' | 'linje';
  stablet?: boolean;
  kategorier: string[];
  kategoriBilder?: ({ src: string; forhold: number } | null)[]; // logo i stedet for tekst på aksen (f.eks. partier)
  kategoriStil?: ('dempet' | null)[]; // kursiv og grå tekst, f.eks. representanter utenfor helsekomiteen
  serier: Serie[];
  enhet?: string;
  skjulLegende?: boolean; // når undertittelen forklarer fargene selv
  skraEtiketter?: boolean; // datoer på x-aksen skråstilt (tette tidsserier)
  /** Hva slags tall dette er, vises over grafen og følger med ved eksport */
  datatype?: Datatype;
  /** Kort forklaring av tallene (utvalg, usikkerhet, sammenlignbarhet). Vises under grafen og følger med ved eksport. */
  merknad?: string;
  /** Vis tall med én desimal (f.eks. 26,3 %) */
  desimaler?: number;
  /** Trekk linjen forbi manglende tall (f.eks. når seriene har ulike år). Punktene vises da alltid. */
  kobleHull?: boolean;
  /** Loddrette markeringer på kategoriaksen (hendelser), bare i linjegrafer */
  markeringer?: { kategori: string; tekst: string }[];
  /** Vannrette referanselinjer (f.eks. sperregrensen eller flertall) */
  referanselinjer?: { verdi: number; tekst: string }[];
  /** Skyggelagte perioder på kategoriaksen (f.eks. regjeringsperioder) */
  omrader?: { fra: string; til: string; tekst: string; farge?: string }[];
  /** Ikke vis serienavn ved enden av linjene (når de ville overlappe). Legenden vises fortsatt. */
  utenEndeEtikett?: boolean;
}

export type Datatype = 'valgresultat' | 'maling' | 'valgundersokelse' | 'panel' | 'registerdata' | 'medieanalyse' | 'egen';
export const DATATYPE_NAVN: Record<Datatype, string> = {
  valgresultat: 'Valgresultat', maling: 'Meningsmåling', valgundersokelse: 'Valgundersøkelse', panel: 'Panelundersøkelse',
  registerdata: 'Registerdata', medieanalyse: 'Medieanalyse', egen: 'Egen beregning',
};
/** Kildelinjen slik den står på eksporterte grafer: kilde, datatype og måleenhet. */
export function kildeLinje(spec: GrafSpec) {
  const deler = [spec.kilde || STANDARD_KILDE];
  if (spec.datatype) deler.push(`Datatype: ${DATATYPE_NAVN[spec.datatype]}.`);
  if (spec.enhet && !/prosent|%|mandater|poeng|skala|antall|indeks/i.test(`${spec.undertittel || ''} ${spec.tittel}`)) deler.push(`Enhet: ${spec.enhet}.`);
  if (spec.merknad) deler.push(spec.merknad);
  return deler.map((d) => d.trim().replace(/([^.!?])$/, '$1.')).join(' ');
}

export const WA = {
  ink: '#0A0A0A',
  ink2: '#4A4843',
  muted: '#7D7A74',
  line: '#E4E1D8',
  bg: '#F8F7F3',
  blue: '#3D99C7',
  blueLight: '#D8EBF4',
  pink: '#FFC8D0',
  red: '#FD3B25',
  brown: '#685048',
};
export const FONT = '"DM Sans", system-ui, sans-serif';
const STANDARD_KILDE = 'Kilde: Stortinget (data.stortinget.no) og regjeringen.no. Bearbeidet av Wergeland Apenes.';

const tall = (v: unknown) => (typeof v === 'number' ? v.toLocaleString('nb-NO', { maximumFractionDigits: 2 }) : v == null || v === '-' ? '–' : String(v));
const prikk = (f: string) => `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${f};margin-right:8px;vertical-align:-1px"></span>`;

/** bredde: grafens bredde i piksler. Brukes til å gi tegnforklaringen nok plass når den går over flere linjer. */
export function lagEchartsOpsjon(spec: GrafSpec, bredde?: number): EChartsOption {
  const liggende = spec.form === 'liggende';
  const linje = spec.form === 'linje';
  const flere = spec.serier.length > 1;
  const visVerdier = !spec.stablet && !linje && spec.kategorier.length * spec.serier.length <= 24;
  // Med verdier på stolpene er verdiaksen overflødig: renere graf, særlig i presentasjoner
  const skjulVerdiakse = visVerdier && liggende;
  const enhet = spec.enhet ? ' ' + spec.enhet : '';
  const langeEtiketter = Math.max(0, ...spec.kategorier.map((k) => k.length)) > 7;
  const verdiAkse = {
    type: 'value' as const,
    minInterval: 1,
    show: !skjulVerdiakse,
    axisLabel: { color: WA.muted, fontFamily: FONT, fontSize: 11, formatter: (v: number) => v.toLocaleString('nb-NO') },
    splitLine: { lineStyle: { color: WA.line, width: 1, type: [3, 3] as number[] } },
    axisLine: { show: false },
    axisTick: { show: false },
  };
  const katAkse = {
    type: 'category' as const,
    data: spec.kategorier,
    inverse: liggende,
    axisLabel: {
      color: WA.ink2, fontFamily: FONT, fontSize: 12, margin: 10,
      // Korte etiketter (f.eks. måneder) står rett og tynnes ut ved behov; lange skråstilles
      interval: spec.skraEtiketter ? ('auto' as const) : !liggende && !linje && langeEtiketter === false && spec.kategorier.length > 12 ? ('auto' as const) : 0,
      width: liggende ? 190 : undefined, overflow: 'truncate' as const,
      rotate: spec.skraEtiketter ? 40 : !liggende && !linje && spec.kategorier.length > 8 && langeEtiketter ? 35 : 0,
      hideOverlap: linje && !spec.skraEtiketter,
      ...(spec.kategoriBilder || spec.kategoriStil ? {
        formatter: (v: string, i: number) => {
          if (spec.kategoriBilder?.[i]) return liggende ? `{b${i}|}  ${v}` : `{b${i}|}`;
          if (spec.kategoriStil?.[i] === 'dempet') return `{d|${v}}`;
          return v;
        },
        rich: {
          d: { fontStyle: 'italic' as const, color: WA.muted, fontFamily: FONT, fontSize: 12 },
          ...Object.fromEntries((spec.kategoriBilder || []).map((b, i) => [`b${i}`, b ? { height: liggende ? 18 : 26, width: Math.round((liggende ? 18 : 26) * Math.min(b.forhold, 2)), backgroundColor: { image: b.src.replace(/-ikon\.png$/, '-ikon-s.png') } } : {}])),
        },
      } : {}),
    },
    // Liggende stolper trenger ingen akselinje; stående og linjer får en tynn grunnlinje
    axisLine: { show: !liggende, lineStyle: { color: WA.ink2, width: 1 } },
    axisTick: { show: false },
  };
  // Tegnforklaringen brytes over flere linjer på smale skjermer: anslå antall linjer så grafen flyttes ned og ikke dekkes
  let legendeRader = 1;
  if (bredde && flere && !spec.skjulLegende) {
    let x = 0;
    for (const s of spec.serier) {
      const w = 10 + 5 + s.navn.length * 6.8 + 18;
      if (x > 0 && x + w > bredde) { legendeRader++; x = 0; }
      x += w;
    }
  }
  // Navn ved enden av linjene: bare når det er plass, og med nok marg til høyre så de ikke kuttes
  const visEndeEtikett = linje && flere && !spec.utenEndeEtikett && spec.serier.length <= 4 && (!bredde || bredde >= 520);
  const endeBredde = Math.min(150, 14 + Math.max(...spec.serier.map((s) => s.navn.length)) * 6.4);
  return {
    animationDuration: 500,
    animationEasing: 'cubicOut',
    textStyle: { fontFamily: FONT },
    color: spec.serier.map((s) => s.farge || WA.blue),
    // Logoer på aksen måles ikke av ECharts, så de får fast plass til venstre
    grid: { left: spec.kategoriBilder && liggende ? 64 : spec.skraEtiketter ? 28 : 4, right: visVerdier ? 44 : visEndeEtikett ? endeBredde : 16, top: flere && !spec.skjulLegende ? 16 + legendeRader * 22 + 6 : 16, bottom: spec.kategoriBilder && !liggende ? 36 : 4, containLabel: true },
    legend: flere && !spec.skjulLegende ? { top: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, itemGap: 18, textStyle: { color: WA.ink2, fontFamily: FONT, fontSize: 12 } } : undefined,
    tooltip: {
      trigger: 'axis',
      confine: true,
      axisPointer: { type: linje ? 'line' : 'shadow', shadowStyle: { color: 'rgba(10,10,10,0.04)' }, lineStyle: { color: WA.muted, type: [3, 3] } },
      backgroundColor: '#fff', borderColor: WA.line, borderWidth: 1, padding: [10, 12],
      extraCssText: 'box-shadow:0 6px 24px rgba(10,10,10,.10);border-radius:4px;',
      textStyle: { color: WA.ink, fontFamily: FONT, fontSize: 12 },
      formatter: (ps: unknown) => {
        const liste = (Array.isArray(ps) ? ps : [ps]) as { axisValue?: string; name: string; seriesName: string; value: number; color: string }[];
        const synlige = liste.filter((p) => (p.value !== 0 && p.value != null) || liste.length === 1);
        const rader = synlige.map((p) => `<div style="display:flex;justify-content:space-between;gap:18px;line-height:1.7">${flere ? `<span>${prikk(p.color)}${p.seriesName}</span>` : `<span>${prikk(p.color)}${spec.tittel.split(':')[0]}</span>`}<b style="font-weight:600">${tall(p.value)}${enhet}</b></div>`);
        const sum = spec.stablet && synlige.length > 1 ? `<div style="display:flex;justify-content:space-between;gap:18px;border-top:1px solid ${WA.line};margin-top:4px;padding-top:4px"><span>Totalt</span><b style="font-weight:600">${tall(synlige.reduce((a, p) => a + (Number(p.value) || 0), 0))}${enhet}</b></div>` : '';
        return `<div style="font-weight:600;margin-bottom:4px">${liste[0]?.axisValue ?? liste[0]?.name ?? ''}</div>${rader.join('')}${sum}`;
      },
    },
    xAxis: liggende ? verdiAkse : katAkse,
    yAxis: liggende ? katAkse : verdiAkse,
    series: spec.serier.map((s, si) => {
      const sisteStabel = si === spec.serier.length - 1;
      // Hendelser, referanselinjer og perioder legges på første serie
      const ekstra = si !== 0 ? {} : {
        ...(spec.markeringer?.length || spec.referanselinjer?.length ? {
          markLine: {
            silent: false, symbol: 'none', animation: false,
            data: [
              ...(spec.markeringer || []).filter((m) => spec.kategorier.includes(m.kategori)).map((m) => ({
                [liggende ? 'yAxis' : 'xAxis']: m.kategori, name: m.tekst,
                lineStyle: { color: WA.muted, type: [4, 3], width: 1 },
                label: { show: true, formatter: m.tekst, position: 'insideEndTop', color: WA.ink2, fontFamily: FONT, fontSize: 10, rotate: 90 },
              })),
              ...(spec.referanselinjer || []).map((r) => ({
                [liggende ? 'xAxis' : 'yAxis']: r.verdi, name: r.tekst,
                lineStyle: { color: WA.red, type: [6, 4], width: 1.2 },
                label: { show: true, formatter: r.tekst, position: 'insideEndTop', color: WA.red, fontFamily: FONT, fontSize: 11 },
              })),
            ],
          },
        } : {}),
        ...(spec.omrader?.length ? {
          markArea: {
            silent: true,
            data: spec.omrader.filter((o) => spec.kategorier.includes(o.fra) || spec.kategorier.includes(o.til)).map((o) => [
              { [liggende ? 'yAxis' : 'xAxis']: spec.kategorier.includes(o.fra) ? o.fra : spec.kategorier[0], name: o.tekst, itemStyle: { color: o.farge || 'rgba(10,10,10,0.04)' }, label: { color: WA.muted, fontFamily: FONT, fontSize: 10, position: 'insideTop' } },
              { [liggende ? 'yAxis' : 'xAxis']: spec.kategorier.includes(o.til) ? o.til : spec.kategorier[spec.kategorier.length - 1] },
            ]),
          },
        } : {}),
      };
      const radius = spec.stablet && !sisteStabel ? 0 : liggende ? [0, 3, 3, 0] : [3, 3, 0, 0];
      if (linje) {
        const farge = /^#[0-9a-f]{6}$/i.test(s.farge || '') ? s.farge! : WA.blue;
        return {
          type: 'line', name: s.navn, data: s.data, connectNulls: !!spec.kobleHull, smooth: 0.15, symbol: 'circle', symbolSize: 8, showSymbol: spec.kobleHull || s.data.length <= 14,
          lineStyle: { width: 2, color: farge }, itemStyle: { color: farge, borderColor: '#fff', borderWidth: 2 },
          // Én serie: svak fyll under linjen
          areaStyle: flere ? undefined : { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: farge + '33' }, { offset: 1, color: farge + '00' }] } },
          emphasis: { focus: 'series' },
          endLabel: visEndeEtikett ? { show: true, formatter: '{a}', color: WA.ink2, fontFamily: FONT, fontSize: 11 } : undefined,
          labelLayout: visEndeEtikett ? { moveOverlap: 'shiftY' as const } : undefined,
          ...ekstra,
        };
      }
      return {
        type: 'bar', name: s.navn, stack: spec.stablet ? 'total' : undefined, barMaxWidth: liggende ? 20 : 34, barGap: '16%', barCategoryGap: liggende ? '32%' : '28%',
        data: s.data.map((v, i) => ({ value: v, itemStyle: { color: s.fargerPerPunkt?.[i] || s.farge, borderRadius: radius } })),
        // 2 px hvit luft mellom stablede segmenter
        itemStyle: spec.stablet ? { borderColor: '#fff', borderWidth: 1 } : undefined,
        label: visVerdier ? { show: true, position: liggende ? 'right' : 'top', distance: 6, color: WA.ink, fontFamily: FONT, fontSize: 12, fontWeight: 500, formatter: (p: { value: number | null }) => (p.value == null ? '' : spec.desimaler ? p.value.toLocaleString('nb-NO', { minimumFractionDigits: spec.desimaler, maximumFractionDigits: spec.desimaler }) : tall(p.value)) } : undefined,
        emphasis: { focus: flere ? 'series' : 'none', itemStyle: { opacity: 0.85 } },
        ...ekstra,
      };
    }) as EChartsOption['series'],
  };
}

// ---------- PNG ----------
function brytLinjer(ctx: CanvasRenderingContext2D, tekst: string, bredde: number) {
  const ord = tekst.split(' '); const linjer: string[] = []; let l = '';
  for (const o of ord) { const t = l ? `${l} ${o}` : o; if (ctx.measureText(t).width > bredde && l) { linjer.push(l); l = o; } else l = t; }
  if (l) linjer.push(l);
  return linjer;
}
async function lastBilde(src: string) { const img = new Image(); img.src = src; await img.decode(); return img; }

/**
 * PNG klar for presentasjon: tittel, undertittel, grafen, kilde og WA-logo på hvit bakgrunn.
 * grafUrl er grafen tegnet med pixelRatio = skala.
 */
export async function lagPresentasjonsPng(spec: GrafSpec, grafUrl: string, grafBredde: number, grafHoyde: number, skala = 2) {
  await Promise.all([document.fonts?.load('300 30px "Source Serif 4"'), document.fonts?.load('400 15px "DM Sans"'), document.fonts?.load('300 12px "DM Sans"')].map((p) => p?.catch(() => null)));
  const pad = 44, bredde = Math.max(grafBredde, 640) + pad * 2;
  const maal = document.createElement('canvas').getContext('2d')!;
  maal.font = '300 30px "Source Serif 4", Georgia, serif';
  const tittel = brytLinjer(maal, spec.tittel, bredde - pad * 2);
  maal.font = '400 15px "DM Sans", sans-serif';
  const under = spec.undertittel ? brytLinjer(maal, spec.undertittel, bredde - pad * 2) : [];
  maal.font = '300 12px "DM Sans", sans-serif';
  const kilde = brytLinjer(maal, kildeLinje(spec), bredde - pad * 2 - 190);
  const topp = pad + tittel.length * 38 + (under.length ? 6 + under.length * 22 : 0) + 22;
  const bunn = 30 + kilde.length * 17 + pad;
  const hoyde = topp + grafHoyde + bunn;
  const c = document.createElement('canvas');
  c.width = bredde * skala; c.height = hoyde * skala;
  const ctx = c.getContext('2d')!;
  ctx.scale(skala, skala);
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, bredde, hoyde);
  let y = pad;
  ctx.textBaseline = 'top';
  ctx.fillStyle = WA.ink; ctx.font = '300 30px "Source Serif 4", Georgia, serif';
  for (const l of tittel) { ctx.fillText(l, pad, y); y += 38; }
  ctx.fillStyle = WA.ink2; ctx.font = '400 15px "DM Sans", sans-serif';
  if (under.length) { y += 6; for (const l of under) { ctx.fillText(l, pad, y); y += 22; } }
  const graf = await lastBilde(grafUrl);
  ctx.drawImage(graf, pad, topp, grafBredde, grafHoyde);
  y = topp + grafHoyde + 22;
  ctx.fillStyle = WA.line; ctx.fillRect(pad, y, bredde - pad * 2, 1);
  y += 12;
  ctx.fillStyle = WA.muted; ctx.font = '300 12px "DM Sans", sans-serif';
  for (const [i, l] of kilde.entries()) ctx.fillText(l, pad, y + i * 17);
  try {
    const logo = await lastBilde('/wa-logo.svg');
    const lb = 160, lh = (lb * logo.naturalHeight) / logo.naturalWidth || 10;
    ctx.drawImage(logo, bredde - pad - lb, y + 1, lb, lh);
  } catch { /* uten logo */ }
  return c.toDataURL('image/png');
}

export async function dataUrlTilBlob(url: string) {
  return (await fetch(url)).blob();
}

export async function kopierBilde(dataUrl: string | Promise<string>) {
  // Safari krever at ClipboardItem får et løfte direkte i klikket
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': Promise.resolve(dataUrl).then(dataUrlTilBlob) })]);
}

export function lastNed(dataUrl: string, filnavn: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filnavn;
  a.click();
}

export const filnavn = (s: string) =>
  s.toLowerCase().replace(/[æ]/g, 'ae').replace(/[ø]/g, 'o').replace(/[å]/g, 'a').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// ---------- PowerPoint ----------
let logoPng: string | null = null;
async function hentLogo(farge = '#0A0A0A'): Promise<string> {
  if (logoPng && farge === '#0A0A0A') return logoPng;
  const svg = (await (await fetch('/wa-mark.svg')).text()).replace('currentColor', farge);
  const img = new Image();
  img.src = 'data:image/svg+xml;base64,' + btoa(svg);
  await img.decode();
  const c = document.createElement('canvas');
  c.width = 375 * 2;
  c.height = 202 * 2;
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/png');
  if (farge === '#0A0A0A') logoPng = url;
  return url;
}

const hex = (f?: string) => (f || WA.blue).replace('#', '').toUpperCase();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function leggTilGrafSlide(pptx: any, spec: GrafSpec, logo: string) {
  const slide = pptx.addSlide();
  slide.background = { color: 'FFFFFF' };
  slide.addText(spec.tittel, { x: 0.6, y: 0.4, w: 12.1, h: 0.7, fontFace: 'DM Sans', fontSize: 28, color: '0A0A0A', margin: 0 });
  if (spec.undertittel)
    slide.addText(spec.undertittel, { x: 0.6, y: 1.08, w: 12.1, h: 0.4, fontFace: 'DM Sans Light', fontSize: 14, color: '4A4843', margin: 0 });

  // Stolper med egen farge per punkt (f.eks. partier) blir én serie per punkt, stablet – da beholder hver stolpe fargen sin og grafen er fortsatt redigerbar.
  let serier = spec.serier;
  let stablet = !!spec.stablet;
  let overlapp = false; // én serie per punkt som ligger oppå hverandre (100 % overlapp) – gir verdier utenfor stolpen
  if (spec.serier.length === 1 && spec.serier[0].fargerPerPunkt && spec.form !== 'linje') {
    const s = spec.serier[0];
    serier = spec.kategorier.map((k, i) => ({
      navn: k, farge: s.fargerPerPunkt![i], data: spec.kategorier.map((_, j) => (j === i ? s.data[i] : 0)),
    }));
    overlapp = true;
  }
  const etiketter = spec.kategorier.map((k, i) => (spec.kategoriStil?.[i] === 'dempet' ? `${k} *` : k));
  // PowerPoint-grafer kan ikke ha tomme verdier i stolper; manglende tall blir tomme celler i linjer og 0 uten etikett i stolper
  const data = serier.map((s) => ({ name: s.navn, labels: etiketter, values: s.data.map((v) => (v == null ? (linje ? null : 0) : v)) }));
  const harDesimaler = spec.desimaler != null ? spec.desimaler > 0 : serier.some((s) => s.data.some((v) => v != null && !Number.isInteger(v)));
  const liggende = spec.form === 'liggende';
  const linje = spec.form === 'linje';
  const visLegend = spec.serier.length > 1;
  const visVerdier = !linje && !stablet && spec.kategorier.length <= 24;
  slide.addChart(linje ? pptx.ChartType.line : pptx.ChartType.bar, data, {
    x: 0.6, y: spec.undertittel ? 1.65 : 1.35, w: 12.1, h: spec.undertittel ? 5.0 : 5.3,
    barDir: liggende ? 'bar' : 'col',
    barGrouping: stablet ? 'stacked' : 'clustered',
    barGapWidthPct: overlapp ? 60 : 40,
    barOverlapPct: overlapp ? 100 : undefined,
    chartColors: serier.map((s) => hex(s.farge)),
    catAxisOrientation: liggende ? 'maxMin' : 'minMax',
    valAxisHidden: false,
    catAxisLabelFontFace: 'DM Sans', catAxisLabelFontSize: 11, catAxisLabelColor: '4A4843',
    valAxisLabelFontFace: 'DM Sans', valAxisLabelFontSize: 10, valAxisLabelColor: '8A877F',
    catAxisLineShow: true, catAxisLineColor: '0A0A0A',
    valAxisLineShow: false,
    valGridLine: { color: 'E4E1D8', size: 0.75 },
    catGridLine: { style: 'none' },
    showLegend: visLegend, legendPos: 't', legendFontFace: 'DM Sans', legendFontSize: 11, legendColor: '4A4843',
    showValue: visVerdier, dataLabelFontFace: 'DM Sans', dataLabelFontSize: 10, dataLabelColor: '4A4843',
    dataLabelFormatCode: harDesimaler ? '#,##0.0;-#,##0.0;' : '#,##0;-#,##0;', dataLabelPosition: stablet ? 'ctr' : 'outEnd',
    lineSize: 2, lineDataSymbol: 'circle', lineDataSymbolSize: 6,
  });
  slide.addText(kildeLinje(spec), { x: 0.6, y: 6.85, w: 11.4, h: 0.45, fontFace: 'DM Sans Light', fontSize: 9, valign: 'top', color: '8A877F', margin: 0 });
  slide.addImage({ data: logo, x: 12.3, y: 6.9, w: 0.42, h: 0.226 });
}

export async function lagPowerPoint(specs: GrafSpec[], navn: string, medForside = false) {
  const { default: PptxGenJS } = await import('pptxgenjs');
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = `Wergeland Apenes, ${S().navn}`;
  pptx.title = navn;
  pptx.theme = { headFontFace: 'DM Sans', bodyFontFace: 'DM Sans Light' };
  if (medForside) {
    const hvit = await hentLogo('#FFFFFF');
    const s = pptx.addSlide();
    s.background = { color: '0A0A0A' };
    s.addText(navn, { x: 0.8, y: 2.6, w: 11.7, h: 1.2, fontFace: 'Source Serif 4 Light', fontSize: 40, color: 'FFFFFF', margin: 0 });
    s.addText(new Date().toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase(), {
      x: 0.8, y: 3.8, w: 8, h: 0.4, fontFace: 'DM Sans', fontSize: 11, color: 'FFFFFF', charSpacing: 2, margin: 0,
    });
    s.addImage({ data: hvit, x: 12.3, y: 6.9, w: 0.42, h: 0.226 });
  }
  const logo = await hentLogo();
  for (const spec of specs) leggTilGrafSlide(pptx, spec, logo);
  await pptx.writeFile({ fileName: `${filnavn(navn)}.pptx` });
}
