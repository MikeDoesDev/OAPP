import {describe, expect, it} from 'vitest';
import type {GdStatus} from '@/features/progress/api';
import {allComplete} from '@/features/progress/allComplete';

const met = (n: number) => ({earned: n, required: n, remaining: 0});
const short = (earned: number, required: number) => ({earned, required, remaining: required - earned});
const gd = (complete: boolean): GdStatus => ({
  calls: 5, callsRequired: 5, blitz: complete, activitiesDone: 3, activitiesRequired: 3, activities: [], legacyActivities: [], complete,
});

describe('allComplete', () => {
  it('is true when every category is met and Gladiator Dash is complete', () => {
    expect(allComplete({categories: {Service: met(6), Brotherhood: met(3), Leadership: met(4)}, gd: gd(true)})).toBe(true);
  });

  it('counts points beyond the requirement as met', () => {
    expect(allComplete({categories: {Service: {earned: 8, required: 6, remaining: 0}}, gd: gd(true)})).toBe(true);
  });

  it('is false when one category is a point short', () => {
    expect(allComplete({categories: {Service: met(6), Brotherhood: met(3), Leadership: short(3, 4)}, gd: gd(true)})).toBe(false);
  });

  it('is false when Gladiator Dash is not complete', () => {
    expect(allComplete({categories: {Service: met(6), Brotherhood: met(3), Leadership: met(4)}, gd: gd(false)})).toBe(false);
  });

  it('needs only the categories when the member has no Gladiator Dash requirement', () => {
    expect(allComplete({categories: {Service: met(6), Brotherhood: met(3)}})).toBe(true);
    expect(allComplete({categories: {Service: met(6), Brotherhood: short(1, 3)}})).toBe(false);
  });

  it('ignores a category with nothing required', () => {
    expect(allComplete({categories: {Service: met(6), Leadership: {earned: 0, required: 0, remaining: 0}}, gd: gd(true)})).toBe(true);
  });

  it('is false when nothing is required at all', () => {
    expect(allComplete({categories: {Service: {earned: 0, required: 0, remaining: 0}}})).toBe(false);
  });
});
