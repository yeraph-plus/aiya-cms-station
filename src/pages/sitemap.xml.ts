import type { APIRoute } from 'astro';
import { sitemap } from '@/lib/sitemap.server';

export const GET: APIRoute = () => sitemap.index();
