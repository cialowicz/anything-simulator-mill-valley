// Which build of the game a page runs, so a page left open while the Mac's game was updated
// can say so and offer a reload, rather than play along out of step. The built game's entry
// script carries a content hash in its name (index-ABC123.js): that name is the build. Only
// erasable TypeScript, so the server uses it as is. See specs/31-multiplayer.md#joining.

/** The build in a script URL or path: its file name, or null outside a built game. */
export function buildOf(url: string): string | null {
  const name = url.split(/[?#]/)[0].split('/').pop() ?? '';
  return /^index-[A-Za-z0-9_-]+\.js$/.test(name) ? name : null;
}

/** The build the built game's index.html loads, or null. */
export function servedBuild(indexHtml: string): string | null {
  const m = indexHtml.match(/<script[^>]*type="module"[^>]*src="([^"]+)"/);
  return m ? buildOf(m[1]) : null;
}

/** The build this page runs: its entry script's name (null in development, or on the server). */
export const pageBuild = (): string | null => buildOf(import.meta.url);

/** Is this page out of date with the server's game? Only when both builds are known and differ. */
export const staleBuild = (page: string | null, served: string | null | undefined) => !!page && !!served && page !== served;
