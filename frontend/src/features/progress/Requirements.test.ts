import {describe, expect, it} from 'vitest';
import type {MyRequirement, RequirementStanding} from '@/features/progress/api';
import {requirementSentence} from '@/features/progress/Requirements';

type Category = RequirementStanding['categories'][number];

/** A requirement due 1 December 2026; by default the member qualifies. */
function requirement(
  options: {categories?: Category[]; gdRequired?: boolean; gdComplete?: boolean; deadline?: string; deadlinePassed?: boolean} = {},
): Pick<MyRequirement, 'deadline' | 'deadlinePassed' | 'standing'> {
  const categories = options.categories ?? [{category: 'Service', required: 3, earned: 3, short: 0}];
  const gdRequired = options.gdRequired ?? false;
  const gdComplete = options.gdComplete ?? false;
  return {
    deadline: options.deadline ?? '2026-12-01',
    deadlinePassed: options.deadlinePassed ?? false,
    standing: {
      categories,
      gdRequired,
      gdComplete,
      qualifies: categories.every((c) => c.short === 0) && (!gdRequired || gdComplete),
    },
  };
}

const short = (category: string, missing: number): Category => ({category, required: 3, earned: 3 - missing, short: missing});
const met = (category: string): Category => short(category, 0);

describe('requirement sentence when the member qualifies', () => {
  it('encourages them to keep it up while the deadline is upcoming', () => {
    expect(requirementSentence(requirement())).toBe('You qualify. Keep it up through Dec 1.');
  });

  it('confirms they qualified once the deadline has passed', () => {
    expect(requirementSentence(requirement({deadlinePassed: true}))).toBe('You qualified by Dec 1.');
  });

  it('counts a completed Gladiator Dash as met', () => {
    expect(requirementSentence(requirement({gdRequired: true, gdComplete: true}))).toBe('You qualify. Keep it up through Dec 1.');
  });

  it('qualifies a member when the event requires nothing but a date', () => {
    expect(requirementSentence(requirement({categories: []}))).toBe('You qualify. Keep it up through Dec 1.');
  });
});

describe('requirement sentence when the member is short and the deadline is upcoming', () => {
  it('names the one missing category', () => {
    expect(requirementSentence(requirement({categories: [short('Service', 2)]}))).toBe('You need 2 more Service by Dec 1.');
  });

  it('joins two missing categories with "and"', () => {
    const r = requirement({categories: [short('Service', 2), short('Brotherhood', 1)]});
    expect(requirementSentence(r)).toBe('You need 2 more Service and 1 more Brotherhood by Dec 1.');
  });

  it('lists three missing categories with commas and a final "and"', () => {
    const r = requirement({categories: [short('Service', 2), short('Brotherhood', 1), short('Leadership', 3)]});
    expect(requirementSentence(r)).toBe('You need 2 more Service, 1 more Brotherhood and 3 more Leadership by Dec 1.');
  });

  it('leaves out categories that are already met', () => {
    const r = requirement({categories: [met('Service'), short('Leadership', 1)]});
    expect(requirementSentence(r)).toBe('You need 1 more Leadership by Dec 1.');
  });

  it('asks for Gladiator Dash when it is the only thing missing', () => {
    expect(requirementSentence(requirement({gdRequired: true}))).toBe('You need Gladiator Dash complete by Dec 1.');
  });

  it('puts Gladiator Dash after the missing points', () => {
    const r = requirement({categories: [short('Service', 1)], gdRequired: true});
    expect(requirementSentence(r)).toBe('You need 1 more Service and Gladiator Dash complete by Dec 1.');
  });
});

describe('requirement sentence when the member fell short and the deadline has passed', () => {
  it('says what was still needed', () => {
    const r = requirement({categories: [short('Service', 2)], deadlinePassed: true});
    expect(requirementSentence(r)).toBe("You didn't reach the bar by Dec 1: 2 more Service needed.");
  });

  it('lists everything that was still needed, Gladiator Dash included', () => {
    const r = requirement({categories: [short('Service', 2), short('Brotherhood', 1)], gdRequired: true, deadlinePassed: true});
    expect(requirementSentence(r)).toBe("You didn't reach the bar by Dec 1: 2 more Service, 1 more Brotherhood and Gladiator Dash complete needed.");
  });
});

describe('the deadline in a requirement sentence', () => {
  it('reads the server timestamp form of a date without a day-early shift', () => {
    expect(requirementSentence(requirement({deadline: '2026-12-01T06:00:00.000Z'}))).toBe('You qualify. Keep it up through Dec 1.');
  });

  it('shows a deadline across the new year', () => {
    expect(requirementSentence(requirement({categories: [short('Service', 1)], deadline: '2027-01-04'}))).toBe('You need 1 more Service by Jan 4.');
  });
});
