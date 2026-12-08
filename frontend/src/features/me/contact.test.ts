import {describe, expect, it} from 'vitest';
import {contactItems, sharingSummary} from '@/features/me/contact';

describe('shared contact rows', () => {
  it('lists nothing when nothing is shared', () => {
    expect(contactItems(undefined)).toEqual([]);
    expect(contactItems({emails: [], phone: null, payout: null})).toEqual([]);
  });

  it('lists emails, then phone, then the payout method, each with a link and the text to copy', () => {
    const items = contactItems({emails: ['a@home.example', 'a@school.example'], phone: '9795550100', payout: {method: 'VENMO', handle: 'alex-m'}});
    expect(items.map((i) => i.label)).toEqual(['Email', 'Email', 'Phone', 'Venmo']);
    expect(items[0]).toMatchObject({text: 'a@home.example', href: 'mailto:a@home.example', copy: 'a@home.example'});
    expect(items[2]).toMatchObject({text: '(979) 555-0100', href: 'tel:+19795550100', copy: '(979) 555-0100'});
    expect(items[3]).toMatchObject({text: '@alex-m', href: 'https://venmo.com/u/alex-m', copy: '@alex-m'});
  });

  it('shows a Zelle phone formatted and a Zelle email as written, with nothing to open', () => {
    expect(contactItems({emails: [], phone: null, payout: {method: 'ZELLE', handle: '9795550100'}})[0]).toMatchObject({label: 'Zelle', text: '(979) 555-0100', href: null});
    expect(contactItems({emails: [], phone: null, payout: {method: 'ZELLE', handle: 'alex@bank.example'}})[0]).toMatchObject({text: 'alex@bank.example', href: null});
  });
});

describe('what the Privacy switch says', () => {
  it('names what is shared, so a partly-on switch is clear in words', () => {
    expect(sharingSummary({email: false, phone: false, payout: false})).toBe('Not sharing any contact info.');
    expect(sharingSummary({email: true, phone: false, payout: false})).toBe('Sharing your email with members and alumni, under Contact on your profile.');
    expect(sharingSummary({email: true, phone: false, payout: true})).toBe('Sharing your email and Venmo or Zelle with members and alumni, under Contact on your profile.');
    expect(sharingSummary({email: true, phone: true, payout: true})).toBe('Sharing all of it with members and alumni, under Contact on your profile.');
  });
});
