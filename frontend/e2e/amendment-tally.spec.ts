import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/** A closed amendment vote is a tally, not an adopted amendment (docs/decisions.md D4). */
test('a closed amendment vote reports the tally and never says it passed', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/more/polls');
  const card = page.getByRole('article', {name: 'Amend the bylaws to add a Social chair?'});
  await expect(card.getByText('Reached 67%')).toBeVisible();
  await expect(card.getByText(/takes effect only once it is ratified/)).toBeVisible();
  await expect(card.getByText(/^Passed$/)).toHaveCount(0);
  await expect(card.getByText(/passes with/)).toHaveCount(0);
});
