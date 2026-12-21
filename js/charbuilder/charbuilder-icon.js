import {CharBuilderPdf} from "./charbuilder-pdf.js";

/**
 * A character's icon (portrait): an uploaded image (stored, shrunk, in the character) or an image URL.
 * Characters without one show their initial.
 */
export class CharBuilderIcon {
	static _SIZE_PX = 256;

	static _MENU = null;

	/**
	 * @param icon The icon (an image URL, or a data URL), if any.
	 * @param name The character's name, for the initial.
	 * @param clazz CSS class(es) for the avatar element.
	 * @param [pFnSetIcon] If set, the avatar can be clicked to change the icon; called with the new icon (or `null`).
	 */
	static getAvatar ({icon, name, clazz, pFnSetIcon = null}) {
		const initial = (`${name || ""}`.trim()[0] || "?").toUpperCase();

		const ele = veT`<div class="${clazz} ve-charbuilder-icon ${pFnSetIcon ? "ve-charbuilder-icon--editable" : ""}"></div>`;
		if (icon) {
			const img = veT`<img class="ve-charbuilder-icon__img" alt="" loading="lazy">`;
			ele.classList.add("ve-charbuilder-icon--has-img");
			img.addEventListener("error", () => {
				ele.classList.remove("ve-charbuilder-icon--has-img");
				img.remove();
				ele.vee.txt(initial);
			});
			img.src = icon;
			ele.vee.appends(img);
		} else {
			ele.vee.txt(initial);
		}

		if (!pFnSetIcon) return ele;

		ele.title = "Change the character's icon";
		ele.setAttribute("tabindex", "0");
		ele.setAttribute("role", "button");
		const pOpen = evt => this._pShowMenu(evt, {icon, pFnSetIcon});
		ele.vee.onn("click", pOpen);
		ele.vee.onn("keydown", evt => {
			if (evt.key === "Enter" || evt.key === " ") pOpen(evt);
		});
		return ele;
	}

	/** Show the menu to change a character's icon (upload, URL, or remove), e.g. from another menu. */
	static async pShowMenu (evt, {icon, pFnSetIcon}) {
		return this._pShowMenu(evt, {icon, pFnSetIcon});
	}

	static async _pShowMenu (evt, {icon, pFnSetIcon}) {
		this._MENU ||= ContextUtil.getMenu([
			new ContextUtil.Action(`<span class="fas fa-upload ve-mr-2 ve-charbuilder__ctx-icon"></span>Upload Image\u2026`, async (evt, {userData}) => {
				const nxt = await this._pGetUploadedIcon();
				if (nxt) await userData.pFnSetIcon(nxt);
			}),
			new ContextUtil.Action(`<span class="fas fa-link ve-mr-2 ve-charbuilder__ctx-icon"></span>Image from URL\u2026`, async (evt, {userData}) => {
				const nxt = await this._pGetUrlIcon(userData.icon);
				if (nxt) await userData.pFnSetIcon(nxt);
			}),
			null,
			new ContextUtil.Action(`<span class="fas fa-xmark ve-mr-2 ve-charbuilder__ctx-icon"></span>Remove Icon`, async (evt, {userData}) => {
				await userData.pFnSetIcon(null);
			}),
		]);
		await ContextUtil.pOpenMenu(evt, this._MENU, {userData: {icon, pFnSetIcon}});
	}

	static async _pGetUrlIcon (iconCur) {
		const url = await InputUiUtil.pGetUserString({
			title: "Image URL",
			htmlDescription: `<div class="ve-mb-2">Link to an image to use as the character's icon.</div>`,
			default: iconCur && !iconCur.startsWith("data:") ? iconCur : "",
			fnIsValid: str => /^https?:\/\/\S+$/i.test(str.trim()),
		});
		return url?.trim() || null;
	}

	/** Ask for an image file, and shrink it to a square icon, so that it can be saved with the character. */
	static async _pGetUploadedIcon () {
		const file = await CharBuilderPdf.pGetUserFile({accept: "image/*"});
		if (!file) return null;
		try {
			return await this._pGetResizedDataUrl(file);
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Could not read "${file.name}" as an image.`});
			return null;
		}
	}

	static async _pGetResizedDataUrl (file) {
		const url = URL.createObjectURL(file);
		try {
			const img = await new Promise((resolve, reject) => {
				const img = new Image();
				img.onload = () => resolve(img);
				img.onerror = reject;
				img.src = url;
			});

			// Crop to a centered square, and shrink
			const side = Math.min(img.naturalWidth, img.naturalHeight);
			const size = Math.min(this._SIZE_PX, side);
			const canvas = document.createElement("canvas");
			canvas.width = size;
			canvas.height = size;
			canvas.getContext("2d").drawImage(
				img,
				(img.naturalWidth - side) / 2,
				(img.naturalHeight - side) / 2,
				side,
				side,
				0,
				0,
				size,
				size,
			);

			const webp = canvas.toDataURL("image/webp", 0.85);
			return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.85);
		} finally {
			URL.revokeObjectURL(url);
		}
	}
}
