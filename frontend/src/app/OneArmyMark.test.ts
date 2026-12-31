import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('OneArmyMark', () => {
  it('is the launch screen trace, unchanged (docs rule: never redraw the logo)', () => {
    const logo = read('../../index.html').match(/<g id="launch-mark"><path d="(M[^M"]+)/)?.[1].trim();
    const mark = read('./OneArmyMark.tsx').match(/ d="([^"]+)"/)?.[1];
    expect(logo).toBeTruthy();
    expect(mark).toBe(logo);
  });
});
