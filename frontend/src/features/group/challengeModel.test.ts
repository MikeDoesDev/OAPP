import {describe, expect, it} from 'vitest';
import {addToMyGroup, amountText, rankGroups, type Standing} from './challengeModel';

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
    expect(ranked.every((g) => g.share === 0)).toBe(true);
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

describe('amountText', () => {
  it('uses the challenge label', () => {
    expect(amountText({format: 'count', unit: 'lb'}, 40000)).toBe('40,000 lb');
    expect(amountText({format: 'daily', unit: 'days'}, 1)).toBe('Done for the day');
    expect(amountText({format: 'completion', unit: 'completion'}, 1)).toBe('Completed');
  });
});
