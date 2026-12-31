import {describe, expect, it} from 'vitest';
import {addToMyGroup, amountText, arrange, challengeWeeks, deadline, markMine, rankGroups, type Challenge, type Standing} from './challengeModel';

const groups: Standing[] = [
  {name: 'Bravo', participants: 3, completed: 0, score: 40, total: 9000, per_member: 3000},
  {name: 'Alpha', participants: 2, completed: 1, score: 75, total: 12000, per_member: 6000, mine: true, you: 4000},
  {name: 'Charlie', participants: 4, completed: 0, score: 0, total: 0, per_member: 0},
];

describe('rankGroups', () => {
  it('ranks by total and scales bars to the leader', () => {
    const ranked = rankGroups(groups, 'TOTAL');
    expect(ranked.map((g) => g.name)).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(ranked.map((g) => g.share)).toEqual([1, 0.75, 0]);
  });

  it('ranks per member when the challenge says so', () => {
    const ranked = rankGroups(groups, 'PER_MEMBER');
    expect(ranked.map((g) => [g.name, g.value, g.share])).toEqual([['Alpha', 6000, 1], ['Bravo', 3000, 0.5], ['Charlie', 0, 0]]);
  });

  it('scales the capped average to 100%, not to the leader', () => {
    const ranked = rankGroups(groups, 'CAPPED_AVERAGE');
    expect(ranked.map((g) => [g.name, g.share])).toEqual([['Alpha', 0.75], ['Bravo', 0.4], ['Charlie', 0]]);
  });

  it('gives every bar zero length before anyone logs, and breaks ties by name', () => {
    const empty = groups.map((g) => ({...g, total: 0}));
    const ranked = rankGroups(empty, 'TOTAL');
    expect(ranked.map((g) => g.name)).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(ranked.every((g) => g.share === 0 && g.rank === null)).toBe(true);
  });

  it('gives tied groups the same rank, and none to a group with nothing', () => {
    const tied = ['Delta', 'Alpha', 'Charlie', 'Bravo'].map((name, i) => ({name, participants: 5, completed: 0, score: [60, 80, 0, 80][i]}));
    expect(rankGroups(tied, 'CAPPED_AVERAGE').map((g) => [g.name, g.rank])).toEqual([['Alpha', 1], ['Bravo', 1], ['Delta', 3], ['Charlie', null]]);
  });

  it('reads numbers sent as strings and tolerates standings from before totals', () => {
    const old = [{name: 'A', participants: 2, completed: 0, score: '30' as unknown as number}];
    expect(rankGroups(old, 'TOTAL')[0]).toMatchObject({value: 0, share: 0});
    expect(rankGroups(old, 'CAPPED_AVERAGE')[0]).toMatchObject({value: 30, share: 0.3});
  });
});

describe('addToMyGroup', () => {
  it('moves only your group: its total, per member and your contribution', () => {
    const after = addToMyGroup(groups, 3001);
    expect(after[1]).toMatchObject({total: 15001, per_member: 7500.5, you: 7001});
    expect(after[0]).toBe(groups[0]);
    expect(rankGroups(after, 'TOTAL')[0].name).toBe('Alpha');
  });

  it('can overtake another group at once', () => {
    const behind = groups.map((g) => (g.mine ? {...g, total: 8000, per_member: 4000} : g));
    expect(rankGroups(addToMyGroup(behind, 1500), 'TOTAL')[0].name).toBe('Alpha');
  });
});

describe('markMine', () => {
  const rows: Standing[] = [
    {name: 'Alpha', participants: 3, completed: 1, score: 33.3, mine: true, you: 0},
    {name: 'Bravo', participants: 2, completed: 1, score: 50},
  ];

  it('moves your group by one and back again', () => {
    const done = markMine(rows, true);
    expect(done[0]).toMatchObject({completed: 2, score: 66.7, you: 1});
    expect(done[1]).toBe(rows[1]);
    expect(markMine(done, false)[0]).toMatchObject({completed: 1, score: 33.3, you: 0});
  });

  it('counts you once, however often it is asked', () => {
    const done = markMine(rows, true);
    expect(markMine(done, true)).toEqual(done);
    expect(markMine(rows, false)).toEqual(rows);
  });
});

describe('deadline', () => {
  const week = {starts_on: '2027-01-12', ends_on: '2027-01-18'};

  it('names the night it ends', () => {
    expect(deadline({...week, status: 'active'}, '2027-01-13')).toBe('Ends Monday night, Jan 18');
    expect(deadline({...week, status: 'active'}, '2027-01-18')).toBe('Ends tonight');
    expect(deadline({...week, status: 'past'}, '2027-01-19')).toBe('Ended Jan 18');
    expect(deadline({...week, status: 'upcoming'}, '2027-01-11')).toBe('Starts Tuesday, Jan 12');
  });
});

describe('challengeWeeks', () => {
  it('runs from Tuesday to the next Monday', () => {
    expect(challengeWeeks('2027-01-12')).toMatchObject({ // Tuesday, the meeting
      current: {start: '2027-01-12', end: '2027-01-18'}, next: {start: '2027-01-19', end: '2027-01-25'}, suggested: {start: '2027-01-12'}});
    expect(challengeWeeks('2027-01-15').suggested).toEqual({start: '2027-01-15', end: '2027-01-18'}); // Friday
  });

  it('suggests next week from Saturday to Monday', () => {
    for (const day of ['2027-01-16', '2027-01-17', '2027-01-18']) {
      expect(challengeWeeks(day).suggested).toEqual({start: '2027-01-19', end: '2027-01-25'});
    }
    expect(challengeWeeks('2027-01-18').current).toEqual({start: '2027-01-18', end: '2027-01-18'});
  });

  it('keeps its days across both clock changes', () => {
    expect(challengeWeeks('2027-03-09').suggested).toEqual({start: '2027-03-09', end: '2027-03-15'}); // clocks change 14 March
    expect(challengeWeeks('2026-10-27').suggested).toEqual({start: '2026-10-27', end: '2026-11-02'}); // and 1 November
  });
});

describe('arrange', () => {
  const c = (id: string, status: Challenge['status'], ends_on: string) => ({id, status, starts_on: ends_on, ends_on}) as Challenge;
  const ids = (list: Challenge[]) => list.map((x) => x.id);

  it('keeps the last results on top until the next challenge starts', () => {
    const between = arrange([c('next', 'upcoming', '2027-01-25'), c('last', 'past', '2027-01-18'), c('older', 'past', '2027-01-11')]);
    expect([ids(between.current), ids(between.upcoming), ids(between.past)]).toEqual([['last'], ['next'], ['older']]);
  });

  it('moves them to the past once one is open', () => {
    const open = arrange([c('now', 'active', '2027-01-25'), c('older', 'past', '2027-01-11'), c('last', 'past', '2027-01-18')]);
    expect([ids(open.current), ids(open.past)]).toEqual([['now'], ['last', 'older']]);
  });
});

describe('amountText', () => {
  it('uses the challenge label', () => {
    expect(amountText({format: 'count', unit: 'lb'}, 40000)).toBe('40,000 lb');
    expect(amountText({format: 'daily', unit: 'days'}, 1)).toBe('Done for the day');
    expect(amountText({format: 'completion', unit: 'completion'}, 1)).toBe('Done');
  });
});
