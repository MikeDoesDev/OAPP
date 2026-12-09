import {describe, expect, it} from 'vitest';
import type {MemberProfile} from '@/features/me/Profile';
import {bodyOf, checkPart, draftOf, isFinished, previewOf, samePart, withPart} from '@/features/me/profileDraft';

const me: MemberProfile = {
  id: 'm', display_name: 'AJ', preferred_name: 'AJ', roster_name: 'Alex Member', role: 'member', email: 'alex@example.com',
  personal_email: null, school_work_email: 'alex@tamu.edu', bio: null, status_kind: 'AWAY', status_text: null,
  pronouns: 'he/him', accent: 'gold', major: 'Finance', cc_year: 26, grad_month: 5, grad_year: 2028,
  birthday_month: null, birthday_day: null, phone: '9795550100', has_photo: false, socials: {instagram: 'aj'}, self: true,
  sharing: {email: false, phone: true, payout: false}, payout: {method: 'VENMO', handle: 'aj-pays'},
  contact_email: 'aj@work.example', contact_email_visible: false,
};

describe('the profile draft', () => {
  it('starts from the saved profile and turns back into the same request', () => {
    const d = draftOf(me);
    expect(d.phone).toBe('(979) 555-0100');
    expect(d.socials).toEqual({instagram: 'aj', linkedin: '', snapchat: '', x: '', tiktok: ''});
    expect(bodyOf(d)).toEqual({
      preferredName: 'AJ', pronouns: 'he/him', statusKind: 'AWAY', statusText: null, accent: 'gold', bio: null,
      personalEmail: null, schoolWorkEmail: 'alex@tamu.edu', major: 'Finance', ccYear: 26, gradMonth: 5, gradYear: 2028,
      phone: '(979) 555-0100', birthdayMonth: null, birthdayDay: null,
      socials: {instagram: 'aj', linkedin: '', snapchat: '', x: '', tiktok: ''},
    });
  });

  it('saves one part at a time on top of what was saved', () => {
    const saved = draftOf(me);
    const typed = {...saved, pronouns: 'they/them', major: 'half-typed', socials: {...saved.socials, x: 'aj_x'}};
    const next = withPart('pronouns', saved, typed);
    expect(next.pronouns).toBe('they/them');
    expect(next.major).toBe('Finance');
    expect(withPart('social-x', saved, typed).socials).toEqual({...saved.socials, x: 'aj_x'});
    expect(samePart('pronouns', saved, typed)).toBe(false);
    expect(samePart('ccYear', saved, typed)).toBe(true);
    expect(samePart('bio', saved, {...saved, bio: '  '})).toBe(true);
  });

  it('waits for both halves of a pair and the words of a custom status', () => {
    const d = draftOf(me);
    expect(isFinished('graduation', {...d, gradYear: ''})).toBe(false);
    expect(isFinished('graduation', {...d, gradMonth: '', gradYear: ''})).toBe(true);
    expect(isFinished('status', {...d, statusKind: 'CUSTOM', statusText: ' '})).toBe(false);
    expect(checkPart('graduation', {...d, gradYear: ''})).toBe('Choose both a graduation month and year, or neither.');
    expect(checkPart('birthday', {...d, birthdayMonth: '2', birthdayDay: '30'})).toBe("That birthday isn't a real date.");
    expect(checkPart('birthday', {...d, birthdayMonth: '2', birthdayDay: '29'})).toBeNull();
  });

  it('checks each part the way the server does', () => {
    const d = draftOf(me);
    expect(checkPart('pronouns', {...d, pronouns: 'é'.repeat(40)})).toBeNull();
    expect(checkPart('pronouns', {...d, pronouns: 'x'.repeat(41)})).toBe('Keep your pronouns to 40 characters.');
    expect(checkPart('bio', {...d, bio: Array.from({length: 151}, () => 'well-known').join(' ')})).toBe('Keep About me to 150 words (you have 151).');
    expect(checkPart('personalEmail', {...d, personalEmail: 'nope'})).toBe('Enter a valid personal email, like name@example.com.');
    expect(checkPart('phone', {...d, phone: '555-0100'})).toBe('Enter a phone number with area code.');
    expect(checkPart('phone', {...d, phone: ''})).toBeNull();
    expect(checkPart('social-instagram', {...d, socials: {...d.socials, instagram: 'https://instagram.com/aj'}})).toMatch(/just your username/);
    expect(checkPart('social-instagram', {...d, socials: {...d.socials, instagram: '@aj.s'}})).toBeNull();
  });

  it('previews the profile exactly as members see it, Contact included', () => {
    const typed = {...draftOf(me), preferredName: '', pronouns: 'they/them', socials: {...draftOf(me).socials, x: '@aj_x'}};
    const preview = previewOf(me, typed, {email: true, phone: true, payout: false}, me.payout);
    expect(preview.self).toBe(false);
    expect(preview.display_name).toBe('Alex Member');
    expect(preview.pronouns).toBe('they/them');
    expect(preview.socials).toEqual({instagram: 'aj', x: 'aj_x'});
    expect(preview.phone).toBeNull();
    expect(preview.email).toBeUndefined();
    expect(preview.contact_email).toBeNull();
    expect(preview.contact).toEqual({emails: ['alex@tamu.edu'], phone: '9795550100', payout: null});

    const noContactEmails = {...typed, schoolWorkEmail: ''};
    expect(previewOf(me, noContactEmails, {email: true, phone: false, payout: true}, me.payout).contact)
      .toEqual({emails: ['alex@example.com'], phone: null, payout: {method: 'VENMO', handle: 'aj-pays'}});
    expect(previewOf(me, typed, {email: false, phone: false, payout: false}, me.payout).contact)
      .toEqual({emails: [], phone: null, payout: null});
  });
});
