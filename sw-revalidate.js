/**
 * A service worker which makes the browser check the server for a newer copy of every file of the site, rather than
 * re-using its cached copy for a while (GitHub Pages tells browsers that they may do so for 10 minutes, which mixes old
 * and new files just after an update). Unchanged files are confirmed with a small "304 Not Modified" reply.
 *
 * Data, fonts, images and libraries are left to the browser's cache as usual: they change rarely, and an older copy of
 * them for a few minutes doesn't break the site.
 *
 * Nothing is stored here; the site works offline only as far as the browser's own cache allows.
 * Registered by `js/charbuilder/charbuilder-revalidate.js`.
 */

const _RE_CACHEABLE = /\/(?:data|fonts|img|lib)\/|\.(?:woff2?|ttf|png|jpe?g|webp|svg|ico)$/i;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", evt => evt.waitUntil(self.clients.claim()));

self.addEventListener("fetch", evt => {
	const req = evt.request;
	if (req.method !== "GET") return;
	if (new URL(req.url).origin !== self.location.origin) return;
	// Requests which already choose how to use the cache (e.g. "only-if-cached", or a forced reload) are left alone
	if (req.cache !== "default") return;
	// Data, fonts, images and libraries change rarely; let the browser re-use its cached copy, which saves a request for
	//  each when moving between pages
	if (_RE_CACHEABLE.test(new URL(req.url).pathname)) return;

	evt.respondWith(fetch(req, {cache: "no-cache"}));
});
