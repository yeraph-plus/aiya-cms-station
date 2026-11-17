import { serverClient, siteOrigin } from '@/lib/core/server';
import { backend } from '@/lib/core/health';
import { createSitemapService } from './sitemap';

// One anonymous service instance shared by the index and its child route.
export const sitemap = createSitemapService({
  client: serverClient,
  origin: siteOrigin,
  reachable: backend.isReachable,
});
