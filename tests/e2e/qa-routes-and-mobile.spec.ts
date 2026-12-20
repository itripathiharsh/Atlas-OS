import { test, expect, type Page } from '@playwright/test';

const ADMIN_EMAIL = process.env.ATLAS_TEST_ADMIN_EMAIL || 'admin@atlas.local';
const ADMIN_PASSWORD = process.env.ATLAS_TEST_ADMIN_PASSWORD || 'Atlas@Admin2026!';

async function loginAdmin(page: Page) {
  await page.goto('/login');
  await page.fill('input[type="email"]', ADMIN_EMAIL);
  await page.fill('input[type="password"]', ADMIN_PASSWORD);
  await page.click('button[type="submit"]');
  await expect(page.locator('nav[aria-label="Breadcrumb"]')).toContainText('My Work', { timeout: 15000 });
}

const ROUTES_TO_SWEEP = [
  '/my-work',
  '/people',
  '/attendance',
  '/leave',
  '/approvals',
  '/my-team',
  '/payroll',
  '/expenses',
  '/documents',
  '/requests',
  '/organisation',
  '/projects',
  '/calendar',
  '/meetings',
  '/knowledge',
  '/files',
  '/announcements',
  '/onboarding',
  '/payroll-intel',
  '/people-intel',
  '/doc-intel',
  '/performance-okrs',
  '/lms',
  '/integrations',
  '/reports',
  '/import-export',
  '/notifications',
  '/settings',
  '/add-ons',
  '/admin',
];

test.describe('Atlas QA Route, Console & Mobile Responsive Sweep', () => {
  test('Desktop (1440x900): sweeps 30 routes with zero page errors and zero console errors', async ({ page }) => {
    test.setTimeout(90000);
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    const unexpectedHttpErrors: string[] = [];
    const expectedStub503s: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(`${page.url()} :: ${err.message}`));
    page.on('response', (res) => {
      const url = res.url();
      const status = res.status();
      if (status < 400) return;
      if (url.includes('realtime/v1/websocket') && status === 404) return;
      if (status === 503 && (url.includes('/functions/v1/extensions') || url.includes('/functions/v1/google-integration'))) {
        expectedStub503s.push(`${status} ${url}`);
        return;
      }
      unexpectedHttpErrors.push(`${page.url()} :: HTTP ${status} ${url}`);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (text.includes('realtime/v1/websocket') && text.includes('404')) return;
        // Browser emits generic "Failed to load resource: ... 503" for stubbed Edge Functions; real HTTP errors are caught above via response listener
        if (text.includes('Failed to load resource') && text.includes('503 (Service Unavailable)')) return;
        consoleErrors.push(`${page.url()} :: ${text}`);
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAdmin(page);

    const routeTimings: Array<{ route: string; loadMs: number; hasHeading: boolean }> = [];
    for (const route of ROUTES_TO_SWEEP) {
      const t0 = Date.now();
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.locator('h1, h2').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(250);
      const hasHeading = (await page.locator('h1, h2').count()) > 0;
      const bodyText = (await page.locator('body').innerText()).trim();
      expect(bodyText.length, `Route ${route} rendered empty body`).toBeGreaterThan(20);
      routeTimings.push({ route, loadMs: Date.now() - t0, hasHeading });
    }

    console.log('=== DESKTOP ROUTE SWEEP TIMINGS ===');
    console.log(JSON.stringify(routeTimings));
    console.log('=== EXPECTED LOCAL-STUB 503s ===', JSON.stringify(expectedStub503s));
    console.log('=== UNEXPECTED HTTP ERRORS ===', JSON.stringify(unexpectedHttpErrors));
    console.log('=== PAGE ERRORS ===', JSON.stringify(pageErrors));
    console.log('=== CONSOLE ERRORS ===', JSON.stringify(consoleErrors));

    expect(unexpectedHttpErrors, `Unexpected HTTP >=400 responses: ${unexpectedHttpErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Mobile (390x844): verifies zero severe horizontal overflow on key screens', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAdmin(page);

    const mobileRoutes = ['/my-work', '/attendance', '/leave', '/payroll', '/expenses', '/add-ons', '/settings', '/announcements'];
    const overflows: Array<{ route: string; scrollWidth: number; clientWidth: number }> = [];

    for (const route of mobileRoutes) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(450);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      if (metrics.scrollWidth > metrics.clientWidth + 4) {
        overflows.push({ route, ...metrics });
      }
    }

    console.log('=== MOBILE OVERFLOW AUDIT (390x844) ===');
    console.log(JSON.stringify(overflows));
    expect(overflows, `Mobile horizontal overflow detected: ${JSON.stringify(overflows)}`).toEqual([]);
  });
});
