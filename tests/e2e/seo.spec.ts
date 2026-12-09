import { expect, test } from '@playwright/test';
import { installAuthenticatedSession } from './support/auth';

test('login sahifasi ham admin domen bilan birga indeksdan yopiladi', async ({ page }) => {
  await page.goto('/login');

  await expect(page).toHaveTitle('Elchi Market — panelga kirish');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /boshqaruv paneliga kiring/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow, noarchive');
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/og-elchi\.jpg$/);
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
});

test('panel sahifalari qidiruv tizimlaridan yopiladi', async ({ page }) => {
  await installAuthenticatedSession(page);
  await page.goto('/affiliate');

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    'noindex, nofollow, noarchive',
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
});

test('brauzer tarjimasi o‘chiq — til almashganda ham (Chrome tarjimasi React matnlarini buzadi)', async ({ page }) => {
  await page.goto('/login');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('translate', 'no');
  await expect(html).toHaveAttribute('lang', 'uz-Latn');
  await expect(page.locator('meta[name="google"]')).toHaveAttribute('content', 'notranslate');

  await page.evaluate(() => localStorage.setItem('markethub_language', 'ru'));
  await page.reload();
  await expect(html).toHaveAttribute('lang', 'ru');
  await expect(html).toHaveAttribute('translate', 'no');
});
