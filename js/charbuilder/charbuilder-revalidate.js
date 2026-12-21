/**
 * Register `sw-revalidate.js`, so that an update of the site (e.g. a push to GitHub Pages) is picked up on the next
 * reload, rather than after the browser's cached copies expire.
 *
 * A full build of the site registers its own service worker (`sw.js`, via `sw-injector.js`), which handles updates
 * itself; that one is left in place.
 */
export class CharBuilderRevalidate {
	static _SW_URL = "sw-revalidate.js";

	static async pInit () {
		if (!navigator.serviceWorker || !window.isSecureContext) return;

		try {
			const reg = await navigator.serviceWorker.getRegistration();
			const urlActive = (reg?.active || reg?.waiting || reg?.installing)?.scriptURL;
			if (urlActive && !urlActive.endsWith(`/${this._SW_URL}`)) return;

			await navigator.serviceWorker.register(this._SW_URL);
		} catch (e) {
			// Not being able to register (e.g. in a private window) only means that updates may take a little longer
		}
	}
}
