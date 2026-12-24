import { expect, test } from '@playwright/test';

test.describe('Tool - IPv6 subnet calculator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/ipv6-subnet-calculator');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('IPv6 subnet calculator - Tech Tools');
  });

  test('Displays compressed, expanded, and network prefix details', async ({ page }) => {
    await expect(page.getByText('2001:db8:0:42:0:8a2e:370:7334')).toBeVisible();
    await expect(page.getByText('2001:db8:0:42::/64')).toBeVisible();
  });
});
