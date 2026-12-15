// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countOnResume, countVisit, RESUME_GAP_MS } from '../src/analytics';

const w = window as unknown as { goatcounter?: unknown };

function addScript(): HTMLScriptElement {
  const s = document.createElement('script');
  s.setAttribute('data-goatcounter', 'https://scodella.goatcounter.com/count');
  document.head.append(s);
  return s;
}

/** Un finto GoatCounter con la stessa forma di quello vero: `count` invia ciò che `get_data` compone, query dell'indirizzo compresa. */
function fakeGoatCounter(sent: Record<string, unknown>[]) {
  const gc = {
    get_data: (vars: { path?: string; title?: string } = {}) => ({ p: vars.path, t: vars.title, q: location.search, r: document.referrer }),
    count: (vars: { path: string; title: string }) => void sent.push(gc.get_data(vars)),
  };
  w.goatcounter = gc;
}

describe('contatore di visite', () => {
  beforeEach(() => {
    history.replaceState(null, '', '/?menu=autunnale-2026--no-carne&saved=a|b&lang=hi&names=Anna|Luca#/2026-11-10');
  });
  afterEach(() => {
    document.head.querySelectorAll('script[data-goatcounter]').forEach((s) => s.remove());
    delete w.goatcounter;
    vi.unstubAllGlobals();
  });

  it('conta una visita come pagina «/<lingua>», senza query: né menu né nomi', () => {
    const sent: Record<string, unknown>[] = [];
    addScript();
    fakeGoatCounter(sent);
    countVisit('hi');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ p: '/hi', q: '' });
    expect(JSON.stringify(sent[0])).not.toMatch(/menu|saved|lang=|names|Anna|Luca|autunnale/);
  });

  it('una lingua sconosciuta non si invia (il percorso non è mai testo libero)', () => {
    const sent: Record<string, unknown>[] = [];
    addScript();
    fakeGoatCounter(sent);
    countVisit('../Anna');
    countVisit('xx');
    expect(sent).toHaveLength(0);
  });

  it('se lo script non è ancora caricato aspetta il caricamento', () => {
    const sent: Record<string, unknown>[] = [];
    const script = addScript();
    countVisit('it');
    fakeGoatCounter(sent);
    expect(sent).toHaveLength(0);
    script.dispatchEvent(new Event('load'));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ p: '/it', q: '' });
  });

  it('con «Do Not Track» non invia nulla', () => {
    vi.stubGlobal('navigator', { ...navigator, doNotTrack: '1' });
    const sent: Record<string, unknown>[] = [];
    addScript();
    fakeGoatCounter(sent);
    countVisit('it');
    expect(sent).toHaveLength(0);
  });

  it('senza lo script (sviluppo, test, fork senza contatore) non fa niente', () => {
    const sent: Record<string, unknown>[] = [];
    fakeGoatCounter(sent);
    countVisit('it');
    expect(sent).toHaveLength(0);
  });

  it('con il vero count.js di GoatCounter la richiesta contiene la lingua come pagina e nulla altro dell’indirizzo', () => {
    let real: string;
    try {
      real = readFileSync(process.env.GC_COUNT_JS ?? '', 'utf8');
    } catch {
      return; // il file vero si scarica a mano (GC_COUNT_JS=percorso): non serve la rete per la suite
    }
    const beacons: string[] = [];
    vi.stubGlobal('navigator', { ...navigator, sendBeacon: (u: string) => (beacons.push(u), true) });
    addScript().setAttribute('data-goatcounter-settings', '{"no_onload":true,"allow_local":true}');
    new Function(real).call(window); // eslint-disable-line no-new-func
    countVisit('hi');
    expect(beacons).toHaveLength(1);
    const q = new URL(beacons[0]);
    expect(q.hostname).toBe('scodella.goatcounter.com');
    expect(q.searchParams.get('p')).toBe('/hi');
    expect(beacons[0]).not.toMatch(/menu|saved|lang=|names|Anna|Luca|autunnale/);
  });
});

describe('ritorno in primo piano', () => {
  const HOUR = 3_600_000;
  const visibility = (state: 'visible' | 'hidden') => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  let stop = () => {};
  const sent: Record<string, unknown>[] = [];
  let lang = 'it';

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T08:00:00Z'));
    sent.length = 0;
    lang = 'it';
    addScript();
    fakeGoatCounter(sent);
    countVisit('it'); // l'apertura: la prima visita
    stop = countOnResume(() => lang);
  });
  afterEach(() => {
    stop();
    visibility('visible');
    delete (document as unknown as Record<string, unknown>).visibilityState;
    document.head.querySelectorAll('script[data-goatcounter]').forEach((s) => s.remove());
    delete w.goatcounter;
    vi.useRealTimers();
  });

  it('prima di 12 ore non conta di nuovo, anche se la pagina esce e rientra più volte', () => {
    expect(sent).toHaveLength(1);
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(HOUR);
      visibility('hidden');
      visibility('visible');
    }
    expect(sent).toHaveLength(1);
  });

  it('dopo 12 ore al ritorno conta una nuova visita, con la lingua di quel momento e sempre senza query', () => {
    vi.advanceTimersByTime(RESUME_GAP_MS + 1000);
    lang = 'hi';
    visibility('visible');
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ p: '/hi', q: '' });
    expect(JSON.stringify(sent[1])).not.toMatch(/menu|saved|lang=|names|Anna|Luca/);
    // e il conteggio riparte da lì: un altro ritorno subito dopo non conta
    visibility('visible');
    expect(sent).toHaveLength(2);
    vi.advanceTimersByTime(RESUME_GAP_MS);
    visibility('visible');
    expect(sent).toHaveLength(3);
  });

  it('mentre la pagina è in secondo piano non conta, nemmeno dopo molte ore', () => {
    vi.advanceTimersByTime(30 * HOUR);
    visibility('hidden');
    expect(sent).toHaveLength(1);
  });

  it('con «Do Not Track» nemmeno al ritorno', () => {
    vi.advanceTimersByTime(RESUME_GAP_MS + 1000);
    vi.stubGlobal('navigator', { ...navigator, doNotTrack: '1' });
    visibility('visible');
    expect(sent).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('togliere l’ascolto lo ferma', () => {
    stop();
    vi.advanceTimersByTime(RESUME_GAP_MS + 1000);
    visibility('visible');
    expect(sent).toHaveLength(1);
  });

  it('get_data si sostituisce una sola volta anche contando più volte', () => {
    const gc = w.goatcounter as { get_data: unknown };
    const first = gc.get_data;
    vi.advanceTimersByTime(RESUME_GAP_MS + 1000);
    visibility('visible');
    expect(gc.get_data).toBe(first);
  });
});
