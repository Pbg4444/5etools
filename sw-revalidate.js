/**
 * Re-validate site files on each request, as GitHub Pages allows browsers to use cached copies for 10 minutes, which can
 * mix old and new files following an update. This does not store anything.
 * See `js/charbuilder/charbuilder-revalidate.js`.
 */

const _RE_CACHEABLE = /\/(?:data|fonts|img|lib)\/|\.(?:woff2?|ttf|png|jpe?g|webp|svg|ico)$/i;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", evt => evt.waitUntil(self.clients.claim()));

self.addEventListener("fetch", evt => {
	const req = evt.request;
	if (req.method !== "GET") return;
	if (new URL(req.url).origin !== self.location.origin) return;
	// Skip requests with an explicit cache mode, e.g. forced reloads
	if (req.cache !== "default") return;
	// Allow cached copies of files which rarely change
	if (_RE_CACHEABLE.test(new URL(req.url).pathname)) return;

	evt.respondWith(fetch(req, {cache: "no-cache"}));
});
