/**
 * Register `sw-revalidate.js`, to pick up site updates on reload, rather than on cache expiry.
 * Built versions of the site use their own service worker (`sw.js`), which is left in place.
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
			// Registration may fail in e.g. private windows; updates are then picked up on cache expiry
		}
	}
}
