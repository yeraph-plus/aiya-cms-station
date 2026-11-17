import type { APIRoute } from 'astro';
import { sitemap } from '@/lib/sitemap.server';

export const GET: APIRoute = ({ params }) => sitemap.part(params.name ?? '');
