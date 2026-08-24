import { test } from '../fixtures/route-health.fixture';
import { TARGET_ROUTES } from '../config/routes.config';

test.describe('Edge HTTP 500 Investigation & Baseline Route Scan', () => {
  for (const route of TARGET_ROUTES) {
    test(`Verify cold-start response & network health for ${route}`, async ({ scanRoute }) => {
      await scanRoute(route);
    });
  }
});