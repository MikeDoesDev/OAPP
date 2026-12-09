import {describe, expect, it} from 'vitest';
import {FIRST_LOOK_MS, hasNews, stripNames, teammates} from '@/features/group/teammates';

const person = (id: string, display_name: string) => ({id, display_name, has_photo: false});

describe('teammate strip', () => {
  it('lists everyone but you, alphabetically, whatever order they come in', () => {
    const group = [person('c', 'carlos Reyes'), person('m', 'Alex Member'), person('b', 'Ben Hardy'), person('a', 'Ávila Ana')];
    expect(teammates(group, 'm').map((m) => m.id)).toEqual(['a', 'b', 'c']);
  });

  it('shows first names, with a last initial only where two teammates share one', () => {
    const names = stripNames([person('1', 'Ben Hardy'), person('2', 'ben Kim'), person('3', 'Carlos  Reyes'), person('4', 'Prince')]);
    expect([...names.values()]).toEqual(['Ben H.', 'ben K.', 'Carlos', 'Prince']);
  });
});

describe('the something-new dot', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();

  it('shows news since you last opened their week', () => {
    const opened = now - 5 * 3_600_000;
    expect(hasNews(hoursAgo(1), opened, now)).toBe(true);
    expect(hasNews(hoursAgo(5), opened, now)).toBe(false); // the news you saw then
    expect(hasNews(hoursAgo(9), opened, now)).toBe(false);
  });

  it('before a first look, counts only the last week as new', () => {
    expect(hasNews(hoursAgo(24), undefined, now)).toBe(true);
    expect(hasNews(new Date(now - FIRST_LOOK_MS - 1).toISOString(), undefined, now)).toBe(false);
  });

  it('has nothing to show without any news', () => {
    expect(hasNews(null, undefined, now)).toBe(false);
    expect(hasNews(undefined, 0, now)).toBe(false);
    expect(hasNews('not a date', undefined, now)).toBe(false);
  });
});
