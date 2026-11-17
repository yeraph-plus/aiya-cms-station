import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Public fixture metadata and disposable local credentials arrive on stdin;
// neither this runner nor its output needs the backend bearer token.
const fixture = JSON.parse(readFileSync(0, 'utf8'));
const origin = new URL(process.env.AIYA_TEST_FRONT_URL ?? 'http://localhost:4399');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname), 'Use a loopback frontend.');
let cookie = '';

async function request(path, init = {}, authenticated = true) {
  return fetch(new URL(path, origin), {
    ...init,
    headers: { ...(authenticated && cookie ? { Cookie: cookie } : {}), ...init.headers },
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  });
}

const login = await request('/api/auth/login/', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: origin.origin },
  body: JSON.stringify({ email: fixture.email, password: fixture.password, remember: false }),
});
assert.equal(login.status, 200, 'Real login proxy failed.');
assert.equal((await login.json()).ok, true);
const sessionHeader = login.headers
  .getSetCookie()
  .find((value) => value.startsWith('aiya_session='));
assert(sessionHeader, 'No session cookie was issued.');
assert.match(sessionHeader, /;\s*HttpOnly/i);
cookie = sessionHeader.split(';')[0];
console.log('PASS real login proxy issues an HttpOnly session');

try {
  for (const [gate, post] of Object.entries(fixture.posts)) {
    const detail = await request('/posts/' + encodeURIComponent(post.slug) + '/');
    assert.equal(detail.status, 200, gate + ' SSR detail failed.');
    const html = await detail.text();
    assert(html.includes('Integration fixture.'), gate + ' body was gated for an eligible viewer.');
    assert(
      html.includes(fixture.prefix + '-' + gate + '-comment-'),
      'SSR did not include approved comments.',
    );
    assert(!html.includes('held-must-not-leak'), 'SSR leaked a held comment.');
    const response = await request(
      '/api/content/' + post.id + '/comments/?page=2&perPage=1&order=asc',
    );
    assert.equal(response.status, 200, gate + ' later page lost session identity.');
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.deepEqual(
      body.items.map((item) => item.id),
      [post.comments[1]],
    );
    assert.equal(body.pagination.totalItems, post.comments.length);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    const guest = await request(
      '/api/content/' + post.id + '/comments/?page=2&perPage=1',
      {},
      false,
    );
    assert.equal(guest.status, 404, 'A guest crossed the content gate.');
    console.log('PASS ' + gate + ' SSR, authenticated later page, moderation and guest denial');
  }
} finally {
  const logout = await request('/api/auth/logout/', {
    method: 'POST',
    headers: { Origin: origin.origin },
  });
  assert.equal(logout.status, 200, 'Logout proxy failed.');
}
console.log('PASS real logout proxy');
