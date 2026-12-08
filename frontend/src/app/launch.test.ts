import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {describe, expect, it} from 'vitest';

// The launch screen (T21) lives in index.html, so the page that draws first stays small.
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const logo = html.match(/<svg[^>]*role="img"[\s\S]*?<\/svg>/)?.[0] ?? '';

describe('index.html', () => {
  it('stays under 10 KB as sent (compressed by the host)', () => {
    expect(gzipSync(html).length).toBeLessThan(10_000);
  });

  it('draws the traced logo as paths, never as text or a font (docs rule: never redraw the logo)', () => {
    expect(logo).toContain('<path d="M');
    expect(logo).not.toMatch(/<text|<image|font/);
    expect(logo.length).toBeLessThan(15_000); // the trace, optimised to one decimal place
  });
});
