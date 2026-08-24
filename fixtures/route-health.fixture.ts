import { test as base, expect, Page, BrowserContext } from '@playwright/test';

export interface FailedRequestLog {
  url: string;
  status: number;
  method: string;
  headers: Record<string, string>;
  timestamp: string;
}

export type RouteHealthFixture = {
  scanRoute: (route: string) => Promise<void>;
};

// Đã có 'export' ở dòng này nên không export lại ở cuối file nữa
export const test = base.extend<RouteHealthFixture>({
  scanRoute: async ({ browser }, use, testInfo) => {
    const runScan = async (route: string) => {
      const context: BrowserContext = await browser.newContext({
        storageState: { cookies: [], origins: [] },
      });
      const page: Page = await context.newPage();
      const failedRequests: FailedRequestLog[] = [];

      page.on('response', (response) => {
        if (response.status() >= 500) {
          failedRequests.push({
            url: response.url(),
            status: response.status(),
            method: response.request().method(),
            headers: response.headers(),
            timestamp: new Date().toISOString(),
          });
        }
      });

      const response = await page.goto(route, { waitUntil: 'networkidle' });
      const mainStatus = response?.status() ?? 0;
      const has500Error = mainStatus >= 500 || failedRequests.length > 0;

      if (has500Error) {
        console.error(`🚨 [COLD 500 DETECTED] Route: ${route}`, {
          mainStatus,
          failuresCount: failedRequests.length,
        });

        const sanitizeRoute = route.replace(/[\/\\]/g, '_');
        
        await testInfo.attach(`error-log-cold${sanitizeRoute}.json`, {
          body: JSON.stringify({ mainStatus, failedRequests }, null, 2),
          contentType: 'application/json',
        });

        const screenshotPath = testInfo.outputPath(`cold-500${sanitizeRoute}.png`);
        await page.screenshot({ path: screenshotPath, fullPage: true });
        await testInfo.attach(`screenshot-cold${sanitizeRoute}`, {
          path: screenshotPath,
          contentType: 'image/png',
        });

        console.log(`🔄 Attempting Warm Reload for ${route}...`);
        const warmFailedRequests: FailedRequestLog[] = [];
        
        const warmResponseListener = (res: any) => {
          if (res.status() >= 500) {
            warmFailedRequests.push({
              url: res.url(),
              status: res.status(),
              method: res.request().method(),
              headers: res.headers(),
              timestamp: new Date().toISOString(),
            });
          }
        };

        page.on('response', warmResponseListener);
        const warmReloadResponse = await page.reload({ waitUntil: 'networkidle' });
        const warmMainStatus = warmReloadResponse?.status() ?? 0;

        console.log(`📊 Warm Reload Result for ${route}: Main Status=${warmMainStatus}, Asset 500s=${warmFailedRequests.length}`);

        await testInfo.attach(`warm-reload-log${sanitizeRoute}.json`, {
          body: JSON.stringify({
            warmMainStatus,
            resolved: warmMainStatus < 500 && warmFailedRequests.length === 0,
            warmFailedRequests,
          }, null, 2),
          contentType: 'application/json',
        });
      }

      expect(mainStatus, `Main document returned HTTP ${mainStatus} on cold visit for ${route}`).toBeLessThan(500);
      expect(failedRequests.length, `Underlying assets failed with 5xx on ${route}: ${JSON.stringify(failedRequests, null, 2)}`).toBe(0);

      await context.close();
    };

    await use(runScan);
  },
});

// Chỉ export expect tại đây để tránh trùng lặp với 'export const test' phía trên
export { expect };