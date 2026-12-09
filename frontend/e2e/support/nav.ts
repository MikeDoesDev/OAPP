import {test, type Page} from '@playwright/test';

/**
 * Opens the Officer Portal the way a person would on this layout: the sidebar link on desktop, More → Officer Portal
 * on a phone (Phase 1 navigation, docs/superpowers/specs/2026-12-02-progress-events-gd-design.md decision 23).
 */
export async function openOfficerPortal(page: Page) {
  if (test.info().project.name === 'mobile') {
    await page.locator('.tabbar').getByRole('link', {name: /^More/}).click();
    await page.getByRole('navigation', {name: 'More'}).getByRole('link', {name: /^Officer Portal/}).click();
  } else {
    await page.getByRole('link', {name: 'Officer Portal', exact: true}).click();
  }
}

/** Opens Me: your photo in the phone top bar, or your name at the foot of the desktop sidebar. */
export async function openMe(page: Page) {
  await page.locator('a.account-avatar:visible, .account-link:visible').first().click();
}

/** Opens the Gladiator Dash sheet from its row on the Progress scoreboard (T23) and returns the sheet. */
export async function openGdSheet(page: Page) {
  await page.getByRole('button', {name: /^Gladiator Dash: /}).click();
  return page.getByRole('dialog', {name: 'Gladiator Dash'});
}
