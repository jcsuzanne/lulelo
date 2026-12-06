// Routage par hash : #/r/<projet>/<branche>?rev=<n>
export interface Route { project?: string; branch?: string; rev?: number }

function parse(): Route {
  const h = location.hash.replace(/^#/, '');
  const [p, q] = h.split('?');
  const parts = p.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] !== 'r' || parts.length < 3) return {};
  const rev = Number(new URLSearchParams(q ?? '').get('rev'));
  return { project: parts[1], branch: parts[2], rev: Number.isInteger(rev) && rev > 0 ? rev : undefined };
}

export const route = $state<{ current: Route }>({ current: parse() });
addEventListener('hashchange', () => { route.current = parse(); });

export function href(project: string, branch: string, rev?: number) {
  return `#/r/${encodeURIComponent(project)}/${encodeURIComponent(branch)}${rev ? `?rev=${rev}` : ''}`;
}
