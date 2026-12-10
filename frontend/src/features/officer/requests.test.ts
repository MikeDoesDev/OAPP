import {describe, expect, it} from 'vitest';
import {permissionChecks, type Member, type Permission} from '@/app/session';
import {isGdCategory, visibleAreas} from '@/features/officer/requests';

/* Permission sets as the positions grant them (migrations V22, V24, V38, V40 and V41). */
const PRESIDENT: Permission[] = ['events_all', 'requests_all', 'points_correct', 'gd', 'posts', 'roster', 'semesters', 'positions', 'finance'];
const VICE_PRESIDENT: Permission[] = ['events_all', 'requests_all', 'points_correct', 'gd', 'posts', 'roster', 'semesters'];
const SERVICE_CHAIR: Permission[] = ['events_service', 'requests_service'];
const BROTHERHOOD_CHAIR: Permission[] = ['events_brotherhood', 'requests_brotherhood'];
const LEADERSHIP_CHAIR: Permission[] = ['events_leadership', 'requests_leadership', 'challenges'];
const SOCIAL: Permission[] = ['posts'];
const TREASURER: Permission[] = ['finance'];

const officer = (permissions: Permission[] | undefined, extra: Partial<Member> = {}) =>
  permissionChecks({id: 'm1', displayName: 'Officer', role: 'officer', permissions, ...extra});

describe('Gladiator Dash request categories', () => {
  it('include Gladiator Dash', () => {
    expect(isGdCategory('Gladiator Dash')).toBe(true);
  });

  it('include Sponsorship Blitz', () => {
    expect(isGdCategory('Sponsorship Blitz')).toBe(true);
  });

  it('do not include the point categories', () => {
    for (const category of ['Service', 'Brotherhood', 'Leadership']) expect(isGdCategory(category)).toBe(false);
  });

  it('do not include a missing category', () => {
    expect(isGdCategory(null)).toBe(false);
    expect(isGdCategory(undefined)).toBe(false);
    expect(isGdCategory('')).toBe(false);
  });

  it('match the exact name only', () => {
    expect(isGdCategory('gladiator dash')).toBe(false);
  });
});

describe('the request tabs an officer sees', () => {
  it('gives the President every tab', () => {
    expect(visibleAreas(officer(PRESIDENT))).toEqual(['all', 'service', 'brotherhood', 'leadership', 'gd', 'absences', 'reimbursements', 'posts']);
  });

  it('gives the Vice President every tab except reimbursements', () => {
    expect(visibleAreas(officer(VICE_PRESIDENT))).toEqual(['all', 'service', 'brotherhood', 'leadership', 'gd', 'absences', 'posts']);
  });

  it('gives the Service chair Service and its absences', () => {
    expect(visibleAreas(officer(SERVICE_CHAIR))).toEqual(['all', 'service', 'absences']);
  });

  it('gives the Brotherhood chair Brotherhood and its absences', () => {
    expect(visibleAreas(officer(BROTHERHOOD_CHAIR))).toEqual(['all', 'brotherhood', 'absences']);
  });

  it('gives the Leadership chair Leadership and its absences', () => {
    expect(visibleAreas(officer(LEADERSHIP_CHAIR))).toEqual(['all', 'leadership', 'absences']);
  });

  it('gives Social only reported posts, since Social decides no requests', () => {
    expect(visibleAreas(officer(SOCIAL))).toEqual(['all', 'posts']);
  });

  it('gives an officer with no switches no tabs', () => {
    expect(visibleAreas(officer([]))).toEqual([]);
  });

  it('gives the Treasurer only reimbursements', () => {
    expect(visibleAreas(officer(TREASURER))).toEqual(['all', 'reimbursements']);
  });

  it('gives a Gladiator Dash role holder the Gladiator Dash tab without officer access', () => {
    const member = permissionChecks({id: 'm2', displayName: 'Member', role: 'member', responsibilities: ['gd_marketing']});
    expect(visibleAreas(member)).toEqual(['all', 'gd']);
  });

  it('gives an officer with only the gd switch Gladiator Dash and absences', () => {
    expect(visibleAreas(officer(['gd']))).toEqual(['all', 'gd', 'absences']);
  });

  it('gives a plain member no tabs', () => {
    expect(visibleAreas(permissionChecks({id: 'm3', displayName: 'Member', role: 'member'}))).toEqual([]);
  });

  it('treats an officer from an older server without a permission list as allowed everything', () => {
    expect(visibleAreas(officer(undefined))).toEqual(['all', 'service', 'brotherhood', 'leadership', 'gd', 'absences', 'reimbursements', 'posts']);
  });
});
