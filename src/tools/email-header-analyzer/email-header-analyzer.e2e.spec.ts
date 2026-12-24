import { expect, test } from '@playwright/test';

test.describe('Tool - Email header analyzer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/email-header-analyzer');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('Email header analyzer - Tech Tools');
  });

  test('Displays parsed hops and authentication verdicts for sample headers', async ({ page }) => {
    await expect(page.getByText('SPF: PASS')).toBeVisible();
    await expect(page.getByText('DKIM: PASS')).toBeVisible();
    await expect(page.getByText('DMARC: PASS')).toBeVisible();
    await expect(page.getByText('Weekly Security Digest').first()).toBeVisible();
  });
});
