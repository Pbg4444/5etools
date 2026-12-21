/**
 * A service worker which makes the browser check the server for a newer copy of every file of the site, rather than
 * re-using its cached copy for a while (GitHub Pages tells browsers that they may do so for 10 minutes, which mixes old
 * and new files just after an update). Unchanged files are confirmed with a small "304 Not Modified" reply.
 *
 * Nothing is stored here; the site works offline only as far as the browser's own cache allows.
 * Registered by `js/charbuilder/charbuilder-revalidate.js`.
 */

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", evt => evt.waitUntil(self.clients.claim()));

self.addEventListener("fetch", evt => {
	const req = evt.request;
	if (req.method !== "GET") return;
	if (new URL(req.url).origin !== self.location.origin) return;
	// Requests which already choose how to use the cache (e.g. "only-if-cached", or a forced reload) are left alone
	if (req.cache !== "default") return;

	evt.respondWith(fetch(req, {cache: "no-cache"}));
});
