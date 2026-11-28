import { expect, test } from '@playwright/test';

test('Template preview server renders cleanly with zero external network calls', async ({ page }) => {
  const externalRequests: string[] = [];
  const pageErrors: string[] = [];

  await page.route('**/*', (route) => {
    const reqUrl = route.request().url();
    if (
      reqUrl.startsWith('http://127.0.0.1') ||
      reqUrl.startsWith('http://localhost') ||
      reqUrl.startsWith('file://') ||
      reqUrl.startsWith('data:') ||
      reqUrl.startsWith('blob:')
    ) {
      return route.continue();
    }
    externalRequests.push(reqUrl);
    return route.abort();
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });
  await expect(page.getByTestId('wireflow-container')).toBeVisible();
  await expect(page.getByTestId('edge-legend')).toBeVisible();
  await expect(page.getByTestId('btn-reset-layout')).toBeVisible();

  expect(externalRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});
