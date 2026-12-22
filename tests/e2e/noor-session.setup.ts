import { test as setup } from '@playwright/test';
import { baseURL, noorSession } from './owner-page.ts';
import { signIn } from './sign-in.ts';

setup('sign in as noor', async ({ page }) => {
  await signIn(page, 'qa-other@example.test', 'qa-other-password-not-secret');
  await page.waitForURL(`${baseURL}/dashboard`);
  await page.context().storageState({ path: noorSession });
});
