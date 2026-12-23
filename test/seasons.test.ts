import { describe, expect, it } from 'vitest';
import { buildCalendar } from '../src/domain/ics';
import { Model } from '../src/domain/model';
import { EMPTY_FEED, EMPTY_PACK, type Feed } from '../src/domain/types';
import { data, menus } from './helpers';

const model = (id: string, today: string, feed: Feed = EMPTY_FEED) => new Model(data, feed, EMPTY_PACK, 'it', id, today);
const keys = (m: Model, d: string) => m.content(d)?.entries.map((e) => e.originalKey) ?? [];

describe('ogni giorno usa il menu della sua stagione (autunnale fino al 10/1/2027, invernale dall’11)', () => {
  it('prima e dopo il cambio si vedono entrambe le stagioni', () => {
    for (const today of ['2026-12-23', '2027-01-08', '2027-01-11', '2027-02-15']) {
      const m = model('autunnale-2026', today);
      expect(m.menuOn('2027-01-08')!.id).toBe('autunnale-2026');
      expect(m.menuOn('2027-01-11')!.id).toBe('invernale-2027');
      expect(keys(m, '2027-01-08')).toContain('risi e bisi alla veneta');
      expect(keys(m, '2027-01-11')).toContain('casatella trevigiana dop');
      expect(m.content('2027-01-11')!.day.week).toBe('A');
      expect(m.content('2027-07-01')).toBeNull();
    }
  });

  it('la dieta resta la stessa, «Senza maiale» compreso', () => {
    for (const diet of new Set(menus.flatMap((m) => m.diet ?? []))) {
      expect(model(`autunnale-2026--${diet}`, '2026-12-23').menuOn('2027-01-11')!.id).toBe(`invernale-2027--${diet}`);
    }
    // lunedì 1 febbraio: settimana D, lonza al limone
    const lonza = model('autunnale-2026--no-maiale', '2026-12-23').content('2027-02-01')!.entries.find((e) => e.instead)!;
    expect(lonza).toMatchObject({ text: 'Asiago DOP', instead: 'Lonza di maiale al limone' });
  });

  it('applica le variazioni dell’altra stagione', () => {
    const feed: Feed = {
      ...EMPTY_FEED,
      variations: [{ id: 'v', menuId: 'invernale-2027', date: '2027-01-12', originalKey: 'insalata', kind: 'REPLACE', catalogKey: 'carote julienne', active: true, updatedAt: 1 }],
    };
    expect(model('autunnale-2026', '2026-12-23', feed).content('2027-01-12')!.entries.find((e) => e.originalKey === 'insalata')).toMatchObject({ replaced: true });
  });

  it('il calendario di chi si è abbonato d’autunno prosegue con l’inverno', () => {
    const ics = buildCalendar({ model: model('autunnale-2026', '2026-11-02'), baseUrl: 'https://example.org/', uidDomain: 'example.org', now: 1 });
    expect(ics).toContain('UID:autunnale-2026-20270108@');
    expect(ics).toContain('UID:autunnale-2026-20270111@');
    expect(ics.match(/UID:/g)!.length).toBe(new Set(ics.match(/UID:.*/g)).size);
  });
});
