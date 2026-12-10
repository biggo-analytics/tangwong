import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The sign-in buttons show one link per provider the server offers (GET /api/auth/providers), in a fixed order, and
 * nothing when it offers none. The module asks the server once, so each test loads a fresh copy.
 */

let root: HTMLElement;

async function show(offered: unknown, ok = true) {
  vi.resetModules();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      ok
        ? new Response(JSON.stringify(offered), { status: 200, headers: { 'Content-Type': 'application/json' } })
        : new Response('down', { status: 503 }),
    ),
  );
  const { SignInButtons } = await import('../src/ui/SignIn');
  await act(() => render(h(SignInButtons, { next: '/h/abc?x=1', label: 'เข้าด้วย' }), root));
  // let the providers request settle and the signal re-render
  for (let i = 0; i < 5; i++) await act(() => Promise.resolve());
  return [...root.querySelectorAll<HTMLAnchorElement>('.signin a')];
}

beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  vi.unstubAllGlobals();
});

describe('sign-in buttons', () => {
  it('lists the offered providers in a fixed order, each with its own start link', async () => {
    const links = await show({
      github: true,
      google: true,
      line: false,
      discord: true,
      facebook: true,
      microsoft: true,
    });
    expect(links.map((a) => a.textContent)).toEqual([
      'เข้าด้วย Google',
      'เข้าด้วย Facebook',
      'เข้าด้วย Discord',
      'เข้าด้วย Microsoft',
      'เข้าด้วย GitHub',
    ]);
    expect(links.map((a) => a.className)).toEqual([
      'btn google',
      'btn facebook',
      'btn discord',
      'btn microsoft',
      'btn github',
    ]);
    expect(links[4]!.getAttribute('href')).toBe('/api/auth/github/start?next=%2Fh%2Fabc%3Fx%3D1');
  });

  it('works with an older server that only knows Google and LINE', async () => {
    const links = await show({ google: false, line: true });
    expect(links.map((a) => a.textContent)).toEqual(['เข้าด้วย LINE']);
  });

  it('shows nothing when no provider is offered or the server cannot be reached', async () => {
    expect(await show({ google: false, line: false, github: false })).toEqual([]);
    expect(await show({}, false)).toEqual([]);
  });
});
