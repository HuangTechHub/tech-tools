import { expect, test } from '@playwright/test';

test.describe('Tool - Docker Compose to docker run', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/docker-compose-to-docker-run');
  });

  test('Has correct title', async ({ page }) => {
    await expect(page).toHaveTitle('Docker Compose to docker run - Tech Tools');
  });

  test('Converts sample compose YAML into a docker run command', async ({ page }) => {
    await expect(page.getByTestId('area-content')).toContainText('docker run');
    await expect(page.getByTestId('area-content')).toContainText('ghcr.io/huangtechhub/tech-tools:latest');
  });
});
