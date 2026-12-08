import {describe, expect, it} from 'vitest';
import {monthName, recapIsOpen, recapOpensOn, recapSummary, type Recap} from '@/features/recap/api';
import {shareCardFileName} from '@/features/recap/shareCard';

const fall = {id: 's', name: 'Fall 2026', starts_on: '2026-08-24', ends_on: '2026-12-13'};

const recap: Recap = {
  semester: {id: 's', name: 'Fall 2026', startsOn: '2026-08-24', endsOn: '2026-12-13'},
  firstName: 'Jordan',
  categories: [
    {name: 'Service', earned: 6, required: 6, complete: true},
    {name: 'Brotherhood', earned: 3, required: 3, complete: true},
    {name: 'Leadership', earned: 1, required: 4, complete: false},
  ],
  categoriesCompleted: 2,
  eventsAttended: 14,
  firstEvent: {title: 'Welcome back meeting', on: '2026-09-03'},
  busiestMonth: {month: '2026-10', events: 6},
  mandatoryHeld: 9,
  mandatoryAttended: 6,
  mandatoryPercent: 75,
  longestStreak: 3,
  gdComplete: true,
  goalsCompleted: 2,
  challengeRounds: 5,
};

describe('when the recap opens', () => {
  it('opens 14 days before the last day, Central Time calendar days', () => {
    expect(recapOpensOn(fall)).toBe('2026-11-29');
    expect(recapIsOpen(fall, '2026-11-28')).toBe(false);
    expect(recapIsOpen(fall, '2026-11-29')).toBe(true);
    expect(recapIsOpen(fall, '2027-03-01')).toBe(true);
  });

  it('accepts a server timestamp for the end date', () => {
    expect(recapOpensOn({...fall, ends_on: '2026-12-13T06:00:00.000Z'})).toBe('2026-11-29');
  });

  it('without an end date, opens only once the semester is closed', () => {
    expect(recapOpensOn({id: 'x', name: 'Summer', ends_on: null})).toBeNull();
    expect(recapIsOpen({id: 'x', name: 'Summer', ends_on: null}, '2030-01-01')).toBe(false);
    expect(recapIsOpen({id: 'x', name: 'Summer', ends_on: null, closed: true}, '2026-01-01')).toBe(true);
    expect(recapIsOpen(undefined)).toBe(false);
  });
});

describe('recap words', () => {
  it('names months', () => {
    expect(monthName('2026-10')).toBe('October');
    expect(monthName('2027-01')).toBe('January');
  });

  it('summarizes every number on the card in one sentence', () => {
    expect(recapSummary(recap)).toBe(
      "Jordan's Fall 2026 with One Army: 14 events attended, 2 of 3 point categories complete, 75% of mandatory meetings, a longest streak of 3 in a row.",
    );
    expect(recapSummary({...recap, firstName: '', eventsAttended: 1, mandatoryPercent: null, longestStreak: 0})).toBe(
      'My Fall 2026 with One Army: 1 event attended, 2 of 3 point categories complete.',
    );
  });

  it('names the PNG after the semester', () => {
    expect(shareCardFileName(recap)).toBe('one-army-fall-2026-recap.png');
    expect(shareCardFileName({...recap, semester: {...recap.semester, name: ' Spring 2027 (Austin) '}})).toBe('one-army-spring-2027-austin-recap.png');
  });
});
