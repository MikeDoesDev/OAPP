import {describe, expect, it} from 'vitest';
import {isWithin, matchPath} from './router';

describe('matching a path to a screen pattern', () => {
  it('matches a fixed path exactly', () => {
    expect(matchPath('/events', '/events')).toEqual({});
  });

  it('reads a named part', () => {
    expect(matchPath('/events/:id', '/events/123')).toEqual({id: '123'});
  });

  it('reads several named parts', () => {
    expect(matchPath('/group/:group/posts/:post', '/group/g1/posts/p2')).toEqual({group: 'g1', post: 'p2'});
  });

  it('decodes an encoded named part', () => {
    expect(matchPath('/join/:token', '/join/a%20b%2Fc')).toEqual({token: 'a b/c'});
  });

  it('ignores a trailing slash', () => {
    expect(matchPath('/events/:id', '/events/123/')).toEqual({id: '123'});
  });

  it('does not match when a fixed part differs', () => {
    expect(matchPath('/events/:id', '/members/123')).toBeNull();
  });

  it('does not match a path that is shorter than the pattern', () => {
    expect(matchPath('/events/:id', '/events')).toBeNull();
  });

  it('does not match a path that is longer than the pattern', () => {
    expect(matchPath('/events/:id', '/events/123/edit')).toBeNull();
  });

  it('matches the root only at the root', () => {
    expect(matchPath('/', '/')).toEqual({});
    expect(matchPath('/', '/events')).toBeNull();
  });

  it('matches anything below a pattern ending in "/*"', () => {
    expect(matchPath('/officer/*', '/officer/roster/new')).toEqual({});
  });

  it('matches the base itself for a pattern ending in "/*"', () => {
    expect(matchPath('/officer/*', '/officer')).toEqual({});
  });

  it('reads named parts before the "/*"', () => {
    expect(matchPath('/members/:id/*', '/members/42/history')).toEqual({id: '42'});
  });

  it('does not match a different base for a pattern ending in "/*"', () => {
    expect(matchPath('/officer/*', '/events/1')).toBeNull();
  });
});

describe('whether a path is within a section', () => {
  it('includes the section itself', () => {
    expect(isWithin('/officer', '/officer')).toBe(true);
  });

  it('includes screens below it', () => {
    expect(isWithin('/officer', '/officer/roster')).toBe(true);
    expect(isWithin('/officer', '/officer/roster/new')).toBe(true);
  });

  it('excludes a different section that only starts with the same letters', () => {
    expect(isWithin('/me', '/members')).toBe(false);
    expect(isWithin('/events', '/eventsarchive')).toBe(false);
  });

  it('excludes the parent of the section', () => {
    expect(isWithin('/group/activity', '/group')).toBe(false);
  });
});
