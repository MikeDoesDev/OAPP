import {expect, it} from 'vitest';
import {acceptedText} from './PendingCheckIns';

it.each([
  ['Firesides', {status: 'ACCEPTED' as const, awardedPoints: 2}, 'You’re checked in to Firesides. 2 points recorded.'],
  ['', {status: 'ACCEPTED' as const, awardedPoints: 1}, 'You’re checked in. 1 point recorded.'],
  ['', {status: 'ALREADY_RECORDED' as const}, 'You’re already checked in.'],
])('the toast for a saved check-in to "%s" reads well', (title, result, text) => expect(acceptedText(title, result)).toBe(text));
