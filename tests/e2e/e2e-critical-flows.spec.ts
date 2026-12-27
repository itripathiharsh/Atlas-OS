import { test, expect, type Page } from '@playwright/test';

const ADMIN_EMAIL = process.env.ATLAS_TEST_ADMIN_EMAIL || 'admin@atlas.local';
const ADMIN_PASSWORD = process.env.ATLAS_TEST_ADMIN_PASSWORD || 'Atlas@Admin2026!';
const EMPLOYEE_EMAIL = process.env.ATLAS_TEST_EMPLOYEE_EMAIL || 'employee@atlas.local';
const EMPLOYEE_PASSWORD = process.env.ATLAS_TEST_EMPLOYEE_PASSWORD || 'Atlas@Emp2026!';

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await expect(page.locator('nav[aria-label="Breadcrumb"]')).toContainText('My Work', { timeout: 15000 });
  await expect(page.locator('h1.hero-title')).toBeVisible({ timeout: 10000 });
}

test.describe('Atlas E2E Critical User Workflows (QA Stabilisation)', () => {
  test('1. Renders login page with Atlas brand and auth fields', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('text=Atlas').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });

  test('2. Authenticates as Super Admin and loads My Work with one task list and formatted dates', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();
    await expect(page.locator('.work-row').first()).toBeVisible();
    // Each task is listed once
    const titles = await page.locator('.work-row .work-title').allInnerTexts();
    expect(new Set(titles).size).toBe(titles.length);
    // Ensure raw ISO timestamps like T00:00:00.000Z are formatted for humans (BUG-QA-06)
    await expect(page.locator('main')).not.toContainText('T00:00:00.000Z');
  });

  test('3. Navigates to Knowledge Hub and verifies Policies & playbooks UI', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.goto('/knowledge');
    await expect(page.locator('h1:has-text("Policies")')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('input[placeholder*="Search"]').first()).toBeVisible();
  });

  test('4. Navigates to Files & Vault and verifies screen loads', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.goto('/files');
    await expect(page.getByRole('heading', { level: 1, name: 'Files', exact: true })).toBeVisible({ timeout: 10000 });
  });

  test('5. Verifies Settings page, Theme toggle, and Security/MFA card', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.goto('/settings');
    await expect(page.locator('h2:has-text("Profile")')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('h2:has-text("Appearance")')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=Security, MFA')).toBeVisible({ timeout: 10000 });
  });

  test('6. Verifies Add-ons catalog excludes removed duplicates', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.goto('/add-ons');
    await expect(page.locator('h2:has-text("Atlas Add-ons")')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=Atlas Echo').first()).toBeVisible();
    await expect(page.locator('text=Atlas Flow')).toHaveCount(0);
    await expect(page.locator('text=Atlas Hiring')).toHaveCount(0);
  });

  test('7. Verifies Announcements page loads cleanly for Admin', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.goto('/announcements');
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });
  });

  test('8. Negative RBAC: Employee is blocked from /payroll-intel, /people-intel, /integrations, and /admin', async ({ page }) => {
    await login(page, EMPLOYEE_EMAIL, EMPLOYEE_PASSWORD);
    for (const restrictedPath of ['/payroll-intel', '/people-intel', '/integrations', '/admin']) {
      await page.goto(restrictedPath);
      await expect(page.locator('text=/Access Denied|restricted|not enabled|unavailable/i').first()).toBeVisible({ timeout: 10000 });
    }
  });

  test('9. A picture added in Files can be seen, saved and deleted', async ({ page }) => {
    const name = `Preview check ${Date.now()} (नया).png`;
    const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    page.on('dialog', (d) => d.accept());
    await login(page, EMPLOYEE_EMAIL, EMPLOYEE_PASSWORD);
    await page.goto('/files');
    await page.getByRole('button', { name: 'Upload Asset' }).first().click();
    await page.setInputFiles('input[type="file"]', { name, mimeType: 'image/png', buffer: picture });
    await page.locator('form button[type="submit"]').click();
    const row = page.locator('tr', { hasText: name });
    await row.getByTitle('Preview File').click();
    const dialog = page.getByRole('dialog');
    await expect.poll(() => dialog.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1);
    const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByText('Download', { exact: true }).click()]);
    expect(download.suggestedFilename()).toBe(name);
    await page.keyboard.press('Escape');
    await row.getByTitle('Delete file').click();
    await expect(row).toHaveCount(0);
  });
});
