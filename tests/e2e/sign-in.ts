import type { Page } from '@playwright/test';

export const owner = { email: 'qa-owner@example.test', password: 'qa-owner-password-not-secret' };

export async function signIn(page: Page, email: string, password: string, next?: string) {
  await page.goto(next === undefined ? '/sign-in' : `/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
