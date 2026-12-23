/** Ability scores granted by a species or background, which are themselves chosen in their own steps. */
class CharBuilderStatGenEntityBase {
	_title;
	_titleShort;
	_propIxEntity;
	_propIxAbilityScoreSet;
	_propEntity;
	_propChoiceMetasFrom;
	_propChoiceWeighted;

	constructor ({parent}) {
		this._parent = parent;

		this._pbHookMetas = [];
	}

	render () {
		const wrp = veT`<div class="ve-flex"></div>`;
		const wrpOuter = veT`<div class="ve-flex-col">
			<div class="ve-my-1 ve-charbuilder-statgen__header ve-charbuilder-statgen__header--group ve-mr-3 ve-text-center ve-italic ve-small ve-help-subtle" title="Ability Score Changes from ${this._title}">${this._titleShort}</div>

			${wrp}
		</div>`;

		// Ensure this is run first, and doesn't trigger further state changes
		this._parent._addHookBase(this._propIxEntity, () => {
			if (!this._parent.isSettingStateFromOverwrite()) this._parent.__state[this._propIxAbilityScoreSet] = 0;
		});

		const hkIxEntity = (prop) => {
			this._pb_unhookRender();
			const isInitialLoad = prop == null;
			if (!isInitialLoad && !this._parent.isSettingStateFromOverwrite()) {
				this._parent._state[this._propChoiceMetasFrom] = [];
				this._parent._state[this._propChoiceWeighted] = [];
			}
			wrpOuter.vee.toggle(this._render_pointBuy(wrp));
		};
		this._parent._addHookBase(this._propIxEntity, hkIxEntity);
		this._bindAdditionalHooks_hkIxEntity(hkIxEntity);
		this._parent._addHookBase(this._propIxAbilityScoreSet, hkIxEntity);
		hkIxEntity();

		const {sel: selAbilitySet, setValues: setValuesSelAbilitySet} = ComponentUiUtil.getSelEnum(
			this._parent,
			this._propIxAbilityScoreSet,
			{
				values: [],
				asMeta: true,
				fnDisplay: ixAbSet => {
					const lst = this._pb_getAbilityList();
					if (!lst?.[ixAbSet]) return "(Unknown)";
					return Renderer.getAbilityData([lst[ixAbSet]]).asText;
				},
			},
		);

		const stgAbilityScoreSet = veT`<div class="ve-flex-v-center ve-mb-2">
			<div class="ve-mr-2 ve-no-wrap">Ability Score Increase</div>
			<div>${selAbilitySet}</div>
		</div>`;

		const hkSetValuesSelAbilitySet = () => {
			const entity = this._parent[this._propEntity];
			stgAbilityScoreSet.vee.toggle(!!entity && entity.ability?.length > 1);

			// Set to empty array between real sets, as otherwise two matching sets of list indices
			//   will be considered "the same list," even though their display will ultimately be different.
			// Using a blank list here forces any real list to cause a refresh.
			setValuesSelAbilitySet([]);

			setValuesSelAbilitySet(
				[...new Array(entity?.ability?.length || 0)].map((_, ix) => ix),
			);
		};
		this._parent._addHookBase(this._propIxEntity, hkSetValuesSelAbilitySet);
		this._bindAdditionalHooks_hkSetValuesSelAbilitySet(hkSetValuesSelAbilitySet);
		hkSetValuesSelAbilitySet();

		return {
			wrpOuter,
			stgSel: veT`<div class="ve-flex-col ve-mt-3">${stgAbilityScoreSet}</div>`,
		};
	}

	_pb_unhookRender () {
		this._pbHookMetas.forEach(it => it.unhook());
		this._pbHookMetas = [];
	}

	_render_pointBuy (wrp) {
		wrp.vee.empty();

		const fromEntity = this._pb_getAbility();
		if (fromEntity == null) return false;

		let ptBase = null;
		if (Parser.ABIL_ABVS.some(it => fromEntity[it])) {
			const wrpsEntity = Parser.ABIL_ABVS.map(ab => {
				return veT`<div class="ve-my-1 ve-charbuilder-statgen__cell">
					<input class="ve-form-control form-control--minimal ve-charbuilder-statgen__ipt ve-text-right" type="number" readonly value="${fromEntity[ab] || 0}">
				</div>`;
			});

			ptBase = veT`<div class="ve-flex-col ve-mr-3">
				<div class="ve-my-1 ve-charbuilder-statgen__header ve-flex-vh-center">Static</div>
				${wrpsEntity}
			</div>`;
		}

		let ptChooseFrom = null;
		if (fromEntity.choose && fromEntity.choose.from) {
			const amount = fromEntity.choose.amount || 1;
			const count = fromEntity.choose.count || 1;

			const wrpsChoose = Parser.ABIL_ABVS.map(ab => {
				if (!fromEntity.choose.from.includes(ab)) return `<div class="ve-my-1 ve-charbuilder-statgen__cell"></div>`;

				const cb = veT`<input type="checkbox">`
					.vee.onn("change", () => {
						const existing = this._parent._state[this._propChoiceMetasFrom].find(it => it.ability === ab);
						if (existing) {
							this._parent._state[this._propChoiceMetasFrom] = this._parent._state[this._propChoiceMetasFrom].filter(it => it !== existing);
							return;
						}

						// If we're already at the max number of choices, remove the oldest one
						if (this._parent._state[this._propChoiceMetasFrom].length >= count) {
							while (this._parent._state[this._propChoiceMetasFrom].length >= count) this._parent._state[this._propChoiceMetasFrom].shift();
							this._parent._state[this._propChoiceMetasFrom] = [...this._parent._state[this._propChoiceMetasFrom]];
						}

						this._parent._state[this._propChoiceMetasFrom] = [
							...this._parent._state[this._propChoiceMetasFrom],
							{ability: ab, amount},
						];
					});

				const hk = () => cb.vee.prop("checked", this._parent._state[this._propChoiceMetasFrom].some(it => it.ability === ab));
				this._parent._addHookBase(this._propChoiceMetasFrom, hk);
				this._pbHookMetas.push({unhook: () => this._parent._removeHookBase(this._propChoiceMetasFrom, hk)});
				hk();

				return veT`<label class="ve-my-1 ve-charbuilder-statgen__cell ve-flex-vh-center">${cb}</label>`;
			});

			ptChooseFrom = veT`<div class="ve-flex-col ve-mr-3">
				<div class="ve-my-1 ve-charbuilder-statgen__header ve-charbuilder-statgen__header--choose-from ve-flex-vh-center">
					<div class="${count !== 1 ? `ve-mr-1` : ""}">${UiUtil.intToBonus(amount, {isPretty: true})}</div>${count !== 1 ? `<div class="ve-small ve-muted">(x${count})</div>` : ""}
				</div>
				${wrpsChoose}
			</div>`;
		}

		let ptsChooseWeighted = null;
		if (fromEntity.choose && fromEntity.choose.weighted && fromEntity.choose.weighted.weights) {
			ptsChooseWeighted = fromEntity.choose.weighted.weights.map((weight, ixWeight) => {
				const wrpsChoose = Parser.ABIL_ABVS.map(ab => {
					if (!fromEntity.choose.weighted.from.includes(ab)) return `<div class="ve-my-1 ve-charbuilder-statgen__cell"></div>`;

					const cb = veT`<input type="checkbox">`
						.vee.onn("change", () => {
							const existing = this._parent._state[this._propChoiceWeighted].find(it => it.ability === ab && it.ix === ixWeight);
							if (existing) {
								this._parent._state[this._propChoiceWeighted] = this._parent._state[this._propChoiceWeighted].filter(it => it !== existing);
								return;
							}

							// Remove other selections for the same ability score, or selections for the same weight
							const withSameAbil = this._parent._state[this._propChoiceWeighted].filter(it => it.ability === ab || it.ix === ixWeight);
							if (withSameAbil.length) {
								this._parent._state[this._propChoiceWeighted] = this._parent._state[this._propChoiceWeighted].filter(it => it.ability !== ab && it.ix !== ixWeight);
							}

							this._parent._state[this._propChoiceWeighted] = [
								...this._parent._state[this._propChoiceWeighted],
								{ability: ab, amount: weight, ix: ixWeight},
							];
						});

					const hk = () => {
						cb.vee.prop("checked", this._parent._state[this._propChoiceWeighted].some(it => it.ability === ab && it.ix === ixWeight));
					};
					this._parent._addHookBase(this._propChoiceWeighted, hk);
					this._pbHookMetas.push({unhook: () => this._parent._removeHookBase(this._propChoiceWeighted, hk)});
					hk();

					return veT`<label class="ve-my-1 ve-charbuilder-statgen__cell ve-flex-vh-center">${cb}</label>`;
				});

				return veT`<div class="ve-flex-col ve-mr-3">
					<div class="ve-my-1 ve-charbuilder-statgen__header ve-charbuilder-statgen__header--choose-from ve-flex-vh-center">${UiUtil.intToBonus(weight, {isPretty: true})}</div>
					${wrpsChoose}
				</div>`;
			});
		}

		veT(wrp)`
				${ptBase}
				${ptChooseFrom}
				${ptsChooseWeighted}
			`;

		return ptBase || ptChooseFrom || ptsChooseWeighted;
	}

	/** @abstract */
	_pb_getAbilityList () { throw new Error("Unimplemented!"); }

	/** @abstract */
	_pb_getAbility () { throw new Error("Unimplemented!"); }

	_bindAdditionalHooks_hkIxEntity (hkIxEntity) { /* Implement as required */ }
	_bindAdditionalHooks_hkSetValuesSelAbilitySet (hkSetValuesSelAbilitySet) { /* Implement as required */ }
}

export class CharBuilderStatGenSpecies extends CharBuilderStatGenEntityBase {
	_title = "Species";
	_titleShort = "Species";
	_propIxEntity = "common_ixRace";
	_propIxAbilityScoreSet = "common_ixAbilityScoreSetRace";
	_propEntity = "race";
	_propChoiceMetasFrom = "common_raceChoiceMetasFrom";
	_propChoiceWeighted = "common_raceChoiceMetasWeighted";

	render () {
		const out = super.render();

		const {stgTashasControls, dispTashas} = this._getPtsTashas();

		out.stgSel.vee.appends(stgTashasControls);

		out.dispTashas = dispTashas;

		return out;
	}

	_pb_getAbilityList () {
		return this._parent._pb_getRaceAbilityList();
	}

	_pb_getAbility () {
		return this._parent._pb_getRaceAbility();
	}

	_bindAdditionalHooks_hkIxEntity (hkIxEntity) {
		this._parent._addHookBase("common_isTashas", hkIxEntity);
		this._parent._addHookBase("common_isAllowTashasRules", hkIxEntity);
	}

	_bindAdditionalHooks_hkSetValuesSelAbilitySet (hkSetValuesSelAbilitySet) {
		this._parent._addHookBase("common_isTashas", hkSetValuesSelAbilitySet);
		this._parent._addHookBase("common_isAllowTashasRules", hkSetValuesSelAbilitySet);
	}

	_getPtsTashas () {
		const btnToggleTashasPin = ComponentUiUtil.getBtnBool(
			this._parent,
			"common_isShowTashasRules",
			{
				html: `<button class="ve-btn ve-btn-xxs ve-btn-default ve-small ve-p-0 ve-charbuilder-statgen__btn-tashas ve-flex-vh-center" title="Toggle &quot;Customizing Your Origin&quot; Section"><span class="glyphicon glyphicon-eye-open"></span></button>`,
			},
		);

		const stgTashasControls = veT`<div class="ve-flex-col ve-w-100">
			<label class="ve-flex-v-center ve-mb-1">
				${ComponentUiUtil.getCbBool(this._parent, "common_isTashas")}
				<div class="ve-ml-2">Allow Origin Customization</div>
			</label>

			<div class="ve-flex">
				<div class="ve-small ve-muted ve-italic ve-mr-1">${Renderer.get().render(`An {@variantrule Customizing Your Origin|TCE|optional rule}`)}</div>
				${btnToggleTashasPin}
				<div class="ve-small ve-muted ve-italic ve-ml-1">${Renderer.get().render(`from Tasha's Cauldron of Everything, page 8.`)}</div>
			</div>
		</div>`;
		this._parent._addHookBase("common_isAllowTashasRules", () => {
			stgTashasControls.vee.toggle(this._parent._state.common_isAllowTashasRules);
		})();

		const dispTashas = veT`<div class="ve-flex-col"><div class="ve-italic ve-muted">Loading...</div></div>`;
		DataLoader.pCacheAndGet(UrlUtil.PG_VARIANTRULES, Parser.SRC_TCE, UrlUtil.URL_TO_HASH_BUILDER[UrlUtil.PG_VARIANTRULES]({name: "Customizing Your Origin", source: Parser.SRC_TCE}))
			.then(rule => {
				veT(dispTashas.vee.empty())`${Renderer.hover.getHoverContent_stats(UrlUtil.PG_VARIANTRULES, rule)}<hr class="ve-hr-3">`;
			});
		const hkIsShowTashas = () => {
			dispTashas.vee.toggle(this._parent._state.common_isShowTashasRules && this._parent._state.common_isAllowTashasRules);
		};
		this._parent._addHookBase("common_isShowTashasRules", hkIsShowTashas);
		this._parent._addHookBase("common_isAllowTashasRules", hkIsShowTashas);
		hkIsShowTashas();

		return {
			stgTashasControls,
			dispTashas,
		};
	}
}

export class CharBuilderStatGenBackground extends CharBuilderStatGenEntityBase {
	_title = "Background";
	_titleShort = "Backg.";
	_propIxEntity = "common_ixBackground";
	_propIxAbilityScoreSet = "common_ixAbilityScoreSetBackground";
	_propEntity = "background";
	_propChoiceMetasFrom = "common_backgroundChoiceMetasFrom";
	_propChoiceWeighted = "common_backgroundChoiceMetasWeighted";

	_pb_getAbilityList () {
		return this._parent._pb_getBackgroundAbilityList();
	}

	_pb_getAbility () {
		return this._parent._pb_getBackgroundAbility();
	}
}
