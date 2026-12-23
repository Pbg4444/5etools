import {CharBuilderStatGenAsi} from "./charbuilder-statgen-asi.js";
import {CharBuilderStatGenBackground, CharBuilderStatGenSpecies} from "./charbuilder-statgen-entity.js";
import {CharBuilderStatGenPbRules} from "./charbuilder-statgen-pb-rules.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
import {VetoolsConfig} from "../utils-config/utils-config-config.js";
import {SITE_STYLE__ONE} from "../consts.js";

/** Ability score generation, plus the feats and ability score increases gained along the way. */
export class CharBuilderStatGenUi extends BaseComponent {
	/** Saved characters, and links, refer to modes by index and by name respectively. */
	static MODES = ["none", "rolled", "array", "pointbuy", "manual"];
	static _MODE_NAMES = {
		none: "Select...",
		rolled: "Roll",
		array: "Standard Array",
		pointbuy: "Point Buy",
		manual: "Manual",
	};

	static _STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

	/** Prefixes of state which is only present when required, e.g. choices for each feat. */
	static _PROP_PREFIX_ASI = "common_asi_";
	static _PROP_PREFIX_ADDITIONAL_FEATS = "common_additionalFeats_";

	/** @param {CharBuilderUi} parent */
	constructor ({parent}) {
		super();
		this._parent = parent;

		this._rollIptFormula = null;

		this._compAsi = new CharBuilderStatGenAsi({parent: this});
		this._renderSpecies = new CharBuilderStatGenSpecies({parent: this});
		this._renderBackground = new CharBuilderStatGenBackground({parent: this});

		this._isSettingStateFromOverwrite = false;

		// Saved entities which are not loaded, e.g. homebrew; see `getSaveableState`
		this._unresolvedHashes = {};
	}

	/* -------------------------------------------- */

	// region Accessors

	get state () { return this._state; }

	get feats () { return this._parent.feats; }
	getFeatByUid (uid) { return this._parent.getFeatByUid(uid); }
	get modalFilterFeats () { return this._parent.modalFilterFeats; }

	get race () { return this._parent.races[this._state.common_ixRace]; }
	get background () { return this._parent.backgrounds[this._state.common_ixBackground]; }

	get mode () { return this.constructor.MODES[this._parent.state.statgenIxTab] || "none"; }
	set mode (mode) { this._parent.state.statgenIxTab = this.constructor.MODES.indexOf(mode); }
	_addHookMode (hook) { this._parent.addHookBase("statgenIxTab", hook); }

	isSettingStateFromOverwrite () { return this._isSettingStateFromOverwrite; }

	addHookBase (prop, hook) { return this._addHookBase(prop, hook); }
	removeHookBase (prop, hook) { return this._removeHookBase(prop, hook); }
	addHookAll (hookProp, hook) { return this._addHookAll(hookProp, hook); }
	proxyAssignSimple (hookProp, toObj, isOverwrite) { return this._proxyAssignSimple(hookProp, toObj, isOverwrite); }

	registerLock (ele, fnIsSetInBaseline) { return this._parent.registerLock(ele, fnIsSetInBaseline); }

	getFormDataAsi () { return this._compAsi.getFormData(); }

	/** @return {Object<string, number>} Total scores, or zeroes if no mode is selected. */
	getScores () {
		const bonuses = this._getBonuses();
		return Parser.ABIL_ABVS.mergeMap(ab => {
			const base = this._getBaseScore(ab);
			return {[ab]: base == null ? 0 : base + this._state[this.constructor._common_getProps(ab).propUserBonus] + (bonuses[ab] || 0)};
		});
	}

	// endregion

	/* -------------------------------------------- */

	getPropsAsi (ix, namespace) {
		const prefix = `${this.constructor._PROP_PREFIX_ASI}${namespace}_${ix}_`;
		return {
			prefix,
			propMode: `${prefix}mode`,
			propIxAsiPointOne: `${prefix}asiPointOne`,
			propIxAsiPointTwo: `${prefix}asiPointTwo`,
			propIxFeat: `${prefix}ixFeat`,
			propIxFeatAbility: `${prefix}ixFeatAbility`,
			propFeatAbilityChooseFrom: `${prefix}featAbilityChooseFrom`,
		};
	}

	getPropsAdditionalFeats (namespace) {
		const prefix = `${this.constructor._PROP_PREFIX_ADDITIONAL_FEATS}${namespace}_`;
		return {
			prefix,
			propIxSel: `${prefix}ixSel`,
		};
	}

	getPropsAdditionalFeatsFeatSet (namespace, featsAdditionType, ix) {
		const prefix = `${this.getPropsAdditionalFeats(namespace).prefix}${featsAdditionType}_${ix}_`;
		return {
			propIxFeat: `${prefix}ixFeat`,
			propIxFeatAbility: `${prefix}ixFeatAbility`,
			propFeatAbilityChooseFrom: `${prefix}featAbilityChooseFrom`,
		};
	}

	static _RX_PROP_IX_FEAT = /^common_(?:asi|additionalFeats)_.+_ixFeat$/;
	static _RX_PROP_FEAT_HASH = /^_common_(?:asi|additionalFeats)_.+_hash$/;

	/** Get the property used in saved characters, which refer to feats by hash. */
	static getPropFeatHash (propIxFeat) { return `_${propIxFeat.replace(/ixFeat$/, "hash")}`; }

	static _getPropIxFromHash (propHash) {
		switch (propHash) {
			case "_pb_raceHash": return "common_ixRace";
			case "_pb_backgroundHash": return "common_ixBackground";
			default: return propHash.replace(/^_(.+)hash$/, "$1ixFeat");
		}
	}

	/** Get the name of a chosen species/background which is not loaded, e.g. homebrew. */
	getEntityNameNotLoaded (propHash) {
		const hash = this._unresolvedHashes[propHash];
		return hash ? CharBuilderUtil.getNameFromHash(hash) : null;
	}

	/** Get the names of chosen entities which are not loaded, e.g. homebrew. */
	getNamesNotLoaded () {
		return Object.entries(this._unresolvedHashes)
			.filter(([propHash]) => (this._state[this.constructor._getPropIxFromHash(propHash)] ?? -1) === -1)
			.map(([, hash]) => CharBuilderUtil.getNameFromHash(hash));
	}

	/** Get the hash of a chosen feat which is not loaded, e.g. homebrew. */
	getUnresolvedFeatHash (propIxFeat) {
		if (this._state[propIxFeat] != null) return null;
		return this._unresolvedHashes[this.constructor.getPropFeatHash(propIxFeat)] || null;
	}

	doClearUnresolvedFeats (prefix) {
		Object.keys(this._unresolvedHashes).filter(k => k.startsWith(`_${prefix}`)).forEach(k => delete this._unresolvedHashes[k]);
	}

	/* -------------------------------------------- */

	async _roll_pGetRolledStats () {
		const wrpTree = Renderer.dice.lang.getTree3(this._state.rolled_formula);
		if (!wrpTree) {
			this._rollIptFormula.vee.addClass("form-control--error");
			return;
		}

		const rolls = [];
		for (let i = 0; i < Parser.ABIL_ABVS.length; i++) {
			const meta = {};
			meta.total = wrpTree.tree.evl(meta);
			rolls.push(meta);
		}
		rolls.sort((a, b) => SortUtil.ascSort(b.total, a.total));

		return rolls.map(r => ({total: r.total, txt: (r.text || []).join("")}));
	}

	render (parent) {
		const selMode = ComponentUiUtil.getSelEnum(
			this._parent,
			"statgenIxTab",
			{
				values: this.constructor.MODES.map((_, ix) => ix),
				fnDisplay: ix => this.constructor._MODE_NAMES[this.constructor.MODES[ix]],
			},
		)
			.vee.addClass("ve-max-w-200p");
		const wrpMode = veT`<div class="ve-flex-v-center">
			<div class="ve-mr-2"><b>Mode</b></div>
			${selMode}
		</div>`;
		this._registerLockBase(wrpMode);

		veT(parent.vee.empty())`
			${wrpMode}
			<hr class="ve-hr-2">
			${this._render_getStgNone()}
			${this._render_getStgMain()}
		`;

		this._addHookBase("common_cntAsi", () => this._state.common_pulseAsi = !this._state.common_pulseAsi);
		this._addHookBase("common_cntFeatsCustom", () => this._state.common_pulseAsi = !this._state.common_pulseAsi);
	}

	_render_getStgRolledHeader () {
		this._rollIptFormula = ComponentUiUtil.getIptStr(this, "rolled_formula")
			.vee.addClass("ve-text-center")
			.vee.addClass("ve-max-w-100p")
			.vee.onn("keydown", evt => {
				if (evt.key === "Enter") setTimeout(() => btnRoll.vee.trigger("click")); // Defer to allow `.change` to fire first
			})
			.vee.onn("change", () => this._rollIptFormula.vee.removeClass("form-control--error"));

		const lockRoll = new VeLock();
		const btnRoll = veT`<button class="ve-btn ve-btn-primary ve-bold">Roll</button>`
			.vee.onn("click", async () => {
				try {
					await lockRoll.pLock();
					this._state.rolled_rolls = await this._roll_pGetRolledStats();
				} finally {
					lockRoll.unlock();
				}
			});

		const btnRandom = veT`<button class="ve-btn ve-btn-xs ve-btn-default ve-mt-2">Randomly Assign</button>`
			.vee.hide()
			.vee.onn("click", () => {
				const abs = [...Parser.ABIL_ABVS].shuffle();
				abs.forEach((ab, i) => {
					const {propAbilSelectedRollIx} = this.constructor._rolled_getProps(ab);
					this._state[propAbilSelectedRollIx] = i;
				});
			});

		const wrpRolled = veT`<div class="ve-flex-v-center ve-mr-auto ve-charbuilder-statgen__wrp-rolls ve-py-1"></div>`;
		const wrpTotal = veT`<div class="ve-muted ve-small ve-italic ve-text-right ve-pr-1 ve-help-subtle" title="The sum total of the above rolls."></div>`;
		const wrpRolledOuter = veT`<div class="ve-flex-col">
			<div class="ve-flex-v-center ve-mb-1"><div class="ve-mr-2">=</div>${wrpRolled}</div>
			${wrpTotal}
		</div>`;

		const hkRolled = () => {
			wrpRolledOuter.vee.toggle(this._state.rolled_rolls.length);
			btnRandom.vee.toggle(this._state.rolled_rolls.length);

			wrpRolled.vee.html(this._state.rolled_rolls.map((it, i) => {
				const cntPrevRolls = this._state.rolled_rolls.slice(0, i).filter(r => r.total === it.total).length;
				return `<div class="ve-px-3 ve-py-1 ve-help-subtle ve-flex-vh-center" title="${it.txt.qq()}"><div class="ve-muted">[</div><div class="ve-flex-vh-center ve-charbuilder-statgen__disp-roll">${it.total}${cntPrevRolls ? Parser.numberToSubscript(cntPrevRolls) : ""}</div><div class="ve-muted">]</div></div>`;
			}));
			wrpTotal.vee.txt(`Total: ${this._state.rolled_rolls.map(roll => roll.total).sum()}`);
		};
		this._addHookBase("rolled_rolls", hkRolled);
		hkRolled();

		return veT`<div class="ve-flex-col ve-mb-3 ve-mr-auto">
			<div class="ve-flex ve-mb-2">
				<div class="ve-flex-col ve-flex-h-center ve-mr-3">
					<label class="ve-flex-v-center"><div class="ve-mr-2 ve-no-shrink ve-w-100p">Formula:</div>${this._rollIptFormula}</label>
				</div>
				${btnRoll}
			</div>

			${wrpRolledOuter}

			<div class="ve-flex-v-center">${btnRandom}</div>
		</div>`;
	}

	_render_getStgArrayHeader () {
		const btnRandom = veT`<button class="ve-btn ve-btn-xs ve-btn-default">Randomly Assign</button>`
			.vee.onn("click", () => {
				const abs = [...Parser.ABIL_ABVS].shuffle();
				abs.forEach((ab, i) => {
					const {propAbilSelectedScoreIx} = this.constructor._array_getProps(ab);
					this._state[propAbilSelectedScoreIx] = i;
				});
			});

		return veT`<div class="ve-flex-col ve-mb-3 ve-mr-auto">
			<div class="ve-mb-2">Assign these numbers to your abilities as desired:</div>
			<div class="ve-bold ve-mb-2">${this.constructor._STANDARD_ARRAY.join(", ")}</div>
			<div class="ve-flex">${btnRandom}</div>
		</div>`;
	}

	_render_getStgManualHeader () {
		return veT`<div class="ve-flex-col ve-mb-3 ve-mr-auto">
			<div>Enter your desired ability scores in the &quot;Base&quot; column below.</div>
		</div>`;
	}

	_doReset () {
		const nxtState = this._getDefaultStateCommonResettable();

		switch (this.mode) {
			case "rolled": Object.assign(nxtState, this._getDefaultStateRolledResettable()); break;
			case "array": Object.assign(nxtState, this._getDefaultStateArrayResettable()); break;
			case "pointbuy": Object.assign(nxtState, this._getDefaultStatePointBuyResettable()); break;
			case "manual": Object.assign(nxtState, this._getDefaultStateManualResettable()); break;
		}

		this._proxyAssignSimple("state", nxtState);
	}

	doResetAll () {
		this._unresolvedHashes = {};
		this._proxyAssignSimple("state", this._getDefaultState(), true);
	}

	_render_getStgPbHeader () {
		const iptBudget = ComponentUiUtil.getIptInt(
			this,
			"pb_budget",
			0,
			{
				html: `<input type="text" class="ve-form-control ve-charbuilder-statgen__ipt-budget ve-text-center ve-charbuilder-statgen__ipt">`,
				min: 0,
				fallbackOnNaN: 0,
			},
		);
		const hkIsCustom = () => {
			iptBudget.vee.attr("readonly", !this._state.pb_isCustom);
		};
		this._addHookBase("pb_isCustom", hkIsCustom);
		hkIsCustom();

		const iptRemaining = ComponentUiUtil.getIptInt(
			this,
			"pb_points",
			0,
			{
				html: `<input type="text" class="ve-form-control ve-charbuilder-statgen__ipt-budget ve-text-center ve-charbuilder-statgen__ipt">`,
				min: 0,
				fallbackOnNaN: 0,
			},
		).vee.attr("readonly", true);

		const hkPoints = () => {
			this._state.pb_points = this._pb_getPointsRemaining(this._state);
			iptRemaining.vee.toggleClass(`ve-charbuilder-statgen__ipt-budget--error`, this._state.pb_points < 0);
		};
		this._addHookAll("state", hkPoints);
		hkPoints();

		const btnReset = veT`<button class="ve-btn ve-btn-default">Reset</button>`
			.vee.onn("click", () => this._doReset());

		const btnRandom = veT`<button class="ve-btn ve-btn-default">Random</button>`
			.vee.onn("click", () => {
				this._doReset();

				let canIncrease = Parser.ABIL_ABVS.map(it => `pb_${it}`);
				const cpyBaseState = canIncrease.mergeMap(it => ({[it]: this._state[it]}));
				const cntRemaining = this._pb_getPointsRemaining(cpyBaseState);
				if (cntRemaining <= 0) return;

				for (let step = 0; step < 10000; ++step) {
					if (!canIncrease.length) break;

					const prop = RollerUtil.rollOnArray(canIncrease);
					if (!this._state.pb_rules.some(rule => rule.entity.score === cpyBaseState[prop] + 1)) {
						canIncrease = canIncrease.filter(it => it !== prop);
						continue;
					}

					const draftCpyBaseState = MiscUtil.copy(cpyBaseState);
					draftCpyBaseState[prop]++;

					const cntRemaining = this._pb_getPointsRemaining(draftCpyBaseState);

					if (cntRemaining > 0) {
						Object.assign(cpyBaseState, draftCpyBaseState);
					} else if (cntRemaining === 0) {
						this._proxyAssignSimple("state", draftCpyBaseState);
						break;
					} else {
						canIncrease = canIncrease.filter(it => it !== prop);
					}
				}
			});

		return veT`<div class="ve-flex ve-mobile-sm__flex-col ve-mb-2">
			<div class="ve-flex-v-center">
				<div class="ve-charbuilder-statgen__cell ve-mr-4 ve-mobile-sm__hidden"></div>

				<label class="ve-flex-col ve-mr-2">
					<div class="ve-mb-1 ve-text-center">Budget</div>
					${iptBudget}
				</label>

				<label class="ve-flex-col ve-mr-2">
					<div class="ve-mb-1 ve-text-center">Remain</div>
					${iptRemaining}
				</label>
			</div>

			<div class="ve-flex-v-center ve-mobile-sm__mt-2">
				<div class="ve-flex-col ve-mr-2">
					<div class="ve-mb-1 ve-text-center ve-mobile-sm__hidden">&nbsp;</div>
					${btnReset}
				</div>

				<div class="ve-flex-col">
					<div class="ve-mb-1 ve-text-center ve-mobile-sm__hidden">&nbsp;</div>
					${btnRandom}
				</div>
			</div>
		</div>`;
	}

	_render_getStgPbCustom () {
		const btnAddLower = veT`<button class="ve-btn ve-btn-default ve-btn-xs">Add Lower Score</button>`
			.vee.onn("click", () => {
				const prevSecondLowest = this._state.pb_rules[1];
				const prevLowest = this._state.pb_rules[0];
				const score = prevLowest.entity.score - 1;
				const deltaCostEstimate = prevSecondLowest ? prevLowest.entity.cost - prevSecondLowest.entity.cost : null;
				const deltaCost = deltaCostEstimate != null && deltaCostEstimate <= 0 ? deltaCostEstimate : 0;
				const cost = Math.max(prevLowest.entity.cost + deltaCost, 0);
				this._state.pb_rules = [this._getDefaultState_pb_rule(score, cost), ...this._state.pb_rules];
			});

		const btnAddHigher = veT`<button class="ve-btn ve-btn-default ve-btn-xs">Add Higher Score</button>`
			.vee.onn("click", () => {
				const prevSecondHighest = this._state.pb_rules.at(-2);
				const prevHighest = this._state.pb_rules.at(-1);
				const score = prevHighest.entity.score + 1;
				const deltaCostEstimate = prevSecondHighest ? prevHighest.entity.cost - prevSecondHighest.entity.cost : null;
				const deltaCost = deltaCostEstimate != null && deltaCostEstimate >= 0 ? deltaCostEstimate : 1;
				const cost = prevHighest.entity.cost + deltaCost;
				this._state.pb_rules = [...this._state.pb_rules, this._getDefaultState_pb_rule(score, cost)];
			});

		const btnResetRules = veT`<button class="ve-btn ve-btn-danger ve-btn-xs ve-mr-2">Reset</button>`
			.vee.onn("click", () => {
				this._state.pb_rules = this._getDefaultStatePointBuyCosts().pb_rules;
			});

		const menuCustom = ContextUtil.getMenu([
			new ContextUtil.Action(
				"Export as Code",
				async () => {
					await MiscUtil.pCopyTextToClipboard(this._serialize_pb_rules());
					JqueryUtil.showCopiedEffect(btnContext);
				},
			),
			new ContextUtil.Action(
				"Import from Code",
				async () => {
					const raw = await InputUiUtil.pGetUserString({title: "Enter Code", isCode: true});
					if (raw == null) return;
					const parsed = this._deserialize_pb_rules(raw);
					if (parsed == null) return;

					const {pb_rules, pb_budget} = parsed;
					this._proxyAssignSimple(
						"state",
						{
							pb_rules,
							pb_budget,
							pb_isCustom: true,
						},
					);
					JqueryUtil.doToast("Imported!");
				},
			),
		]);

		const btnContext = veT`<button class="ve-btn ve-btn-default ve-btn-xs" title="Menu"><span class="glyphicon glyphicon-option-vertical"></span></button>`
			.vee.onn("click", evt => ContextUtil.pOpenMenu(evt, menuCustom));

		const stgCustomCostControls = veT`<div class="ve-flex-col ve-mb-auto ve-ml-2 ve-mobile-sm__ml-0 ve-mobile-sm__mt-3">
			<div class="ve-btn-group-vertical ve-flex-col ve-mb-2">${btnAddLower}${btnAddHigher}</div>
			<div class="ve-flex-v-center">
				${btnResetRules}
				${btnContext}
			</div>
		</div>`;

		const stgCostRows = veT`<div class="ve-flex-col"></div>`;

		const renderableCollectionRules = new CharBuilderStatGenPbRules(
			this,
			stgCostRows,
		);
		const hkRules = () => {
			renderableCollectionRules.render();

			// region Clamp values between new min/max scores
			const {min: minScore, max: maxScore} = this._pb_getMinMaxScores();
			Parser.ABIL_ABVS.forEach(it => {
				const prop = `pb_${it}`;
				this._state[prop] = Math.min(maxScore, Math.max(minScore, this._state[prop]));
			});
			// endregion
		};
		this._addHookBase("pb_rules", hkRules);
		hkRules();

		let lastIsCustom = this._state.pb_isCustom;
		const hkIsCustomReset = () => {
			stgCustomCostControls.vee.toggle(this._state.pb_isCustom);

			if (lastIsCustom === this._state.pb_isCustom) return;
			lastIsCustom = this._state.pb_isCustom;

			// On resetting to non-custom, reset the rules
			if (!this._state.pb_isCustom) this._state.pb_rules = this._getDefaultStatePointBuyCosts().pb_rules;
		};
		this._addHookBase("pb_isCustom", hkIsCustomReset);
		hkIsCustomReset();

		return veT`<div class="ve-flex-col">
			<h4>Ability Score Point Cost</h4>

			<div class="ve-flex-col">
				<div class="ve-flex ve-mobile-sm__flex-col">
					<div class="ve-flex-col ve-mr-3 ve-mobile-sm__mr-0">
						<div class="ve-flex-v-center ve-mb-1">
							<div class="ve-charbuilder-statgen__col-cost ve-flex-vh-center ve-bold">Score</div>
							<div class="ve-charbuilder-statgen__col-cost ve-flex-vh-center ve-bold">Modifier</div>
							<div class="ve-charbuilder-statgen__col-cost ve-flex-vh-center ve-bold">Point Cost</div>
							<div class="ve-charbuilder-statgen__col-cost-delete"></div>
						</div>

						${stgCostRows}
					</div>

					${stgCustomCostControls}
				</div>
			</div>

			<hr class="ve-hr-4 ve-mb-2">

			<label class="ve-flex-v-center">
				${ComponentUiUtil.getCbBool(this, "pb_isCustom")}
				<div class="ve-ml-2">Custom Rules</div>
			</label>
		</div>`;
	}

	_serialize_pb_rules () {
		const out = [
			this._state.pb_budget,
			...MiscUtil.copyFast(this._state.pb_rules).map(it => [it.entity.score, it.entity.cost]),
		];
		return JSON.stringify(out);
	}

	static _DESERIALIZE_MSG_INVALID = "Code was not valid!";

	_deserialize_pb_rules (raw) {
		let json;
		try {
			json = JSON.parse(raw);
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to decode JSON! ${e.message}`});
			return null;
		}

		if (!(json instanceof Array)) return void JqueryUtil.doToast({type: "danger", content: this.constructor._DESERIALIZE_MSG_INVALID});

		const [budget, ...rules] = json;

		if (isNaN(budget) || !rules.length) return void JqueryUtil.doToast({type: "danger", content: this.constructor._DESERIALIZE_MSG_INVALID});

		if (
			!rules
				.every(it => it instanceof Array && it[0] != null && !isNaN(it[0]) && it[1] != null && !isNaN(it[1]))
		) return void JqueryUtil.doToast({type: "danger", content: this.constructor._DESERIALIZE_MSG_INVALID});

		return {
			pb_budget: Number(budget),
			pb_rules: rules.map(([score, cost]) => this._getDefaultState_pb_rule(Number(score), Number(cost))),
		};
	}

	_render_getStgNone () {
		const out = veT`<div class="ve-flex-v-center"><i>Please select a mode.</i></div>`;
		this._bindVisibleInModes(out, ["none"]);
		return out;
	}

	/** Show an element while one of the given modes is active. */
	_bindVisibleInModes (ele, modes) {
		const hk = () => ele.vee.toggle(modes.includes(this.mode));
		this._addHookMode(hk);
		hk();
	}

	_registerLockBase (ele) { this.registerLock(ele, ({builder}) => !!builder.statgenIxTab); }

	_render_getStgMain () {
		const stgRolledHeader = this._render_getStgRolledHeader();
		this._bindVisibleInModes(stgRolledHeader, ["rolled"]);

		const stgArrayHeader = this._render_getStgArrayHeader();
		this._bindVisibleInModes(stgArrayHeader, ["array"]);

		const stgManualHeader = this._render_getStgManualHeader();
		this._bindVisibleInModes(stgManualHeader, ["manual"]);

		const stgPbHeader = this._render_getStgPbHeader();
		const stgPbCustom = this._render_getStgPbCustom();
		const vrPbCustom = veT`<div class="ve-vr-5 ve-mobile-lg__hidden"></div>`;
		const hrPbCustom = veT`<hr class="ve-hr-5 ve-mobile-lg__visible">`;
		[stgPbHeader, stgPbCustom, vrPbCustom, hrPbCustom].forEach(ele => this._bindVisibleInModes(ele, ["pointbuy"]));

		const btnResetRolledOrArrayOrManual = veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-relative ve-charbuilder-statgen__btn-reset" title="Reset"><span class="glyphicon glyphicon-refresh"></span></button>`
			.vee.onn("click", () => this._doReset());
		this._bindVisibleInModes(btnResetRolledOrArrayOrManual, ["rolled", "array", "manual"]);

		const wrpsBase = Parser.ABIL_ABVS.map(ab => {
			// region Rolled
			const {propAbilSelectedRollIx} = this.constructor._rolled_getProps(ab);

			const selRolled = veT`<select class="ve-form-control ve-input-xs form-control--minimal ve-charbuilder-statgen__ipt ve-charbuilder-statgen__ipt--sel"></select>`
				.vee.onn("change", () => {
					const ix = Number(selRolled.vee.val());

					const nxtState = {
						...Parser.ABIL_ABVS
							.map(ab => this.constructor._rolled_getProps(ab).propAbilSelectedRollIx)
							.filter(prop => ix != null && this._state[prop] === ix)
							.mergeMap(prop => ({[prop]: null})),
						[propAbilSelectedRollIx]: ~ix ? ix : null,
					};
					this._proxyAssignSimple("state", nxtState);
				});
			veE({tag: "option", value: -1, txt: "\u2014"}).vee.appendTo(selRolled);

			let optionsRolled = [];
			const hkRolls = () => {
				optionsRolled.forEach(opt => opt.remove());

				this._state.rolled_rolls.forEach((it, i) => {
					const cntPrevRolls = this._state.rolled_rolls.slice(0, i).filter(r => r.total === it.total).length;
					const opt = veE({tag: "option", value: i, txt: `${it.total}${cntPrevRolls ? Parser.numberToSubscript(cntPrevRolls) : ""}`}).vee.appendTo(selRolled);
					optionsRolled.push(opt);
				});

				let nxtSelIx = this._state[propAbilSelectedRollIx];
				if (nxtSelIx >= this._state.rolled_rolls.length) nxtSelIx = null;
				selRolled.vee.val(`${nxtSelIx == null ? -1 : nxtSelIx}`);
				if ((nxtSelIx) !== this._state[propAbilSelectedRollIx]) this._state[propAbilSelectedRollIx] = nxtSelIx;
			};
			this._addHookBase("rolled_rolls", hkRolls);
			hkRolls();

			const hookIxRolled = () => {
				const ix = this._state[propAbilSelectedRollIx] == null ? -1 : this._state[propAbilSelectedRollIx];
				selRolled.vee.val(`${ix}`);
			};
			this._addHookBase(propAbilSelectedRollIx, hookIxRolled);
			hookIxRolled();

			this._bindVisibleInModes(selRolled, ["rolled"]);
			// endregion

			// region Array
			const {propAbilSelectedScoreIx} = this.constructor._array_getProps(ab);

			const selArray = veT`<select class="ve-form-control ve-input-xs form-control--minimal ve-charbuilder-statgen__ipt ve-charbuilder-statgen__ipt--sel"></select>`
				.vee.onn("change", () => {
					const ix = Number(selArray.vee.val());

					const nxtState = {
						...Parser.ABIL_ABVS
							.map(ab => this.constructor._array_getProps(ab).propAbilSelectedScoreIx)
							.filter(prop => ix != null && this._state[prop] === ix)
							.mergeMap(prop => ({[prop]: null})),
						[propAbilSelectedScoreIx]: ~ix ? ix : null,
					};
					this._proxyAssignSimple("state", nxtState);
				});
			veE({tag: "option", value: -1, txt: "\u2014"}).vee.appendTo(selArray);

			this.constructor._STANDARD_ARRAY.forEach((it, i) => veE({tag: "option", value: i, txt: it}).vee.appendTo(selArray));

			const hookIxArray = () => {
				const ix = this._state[propAbilSelectedScoreIx] == null ? -1 : this._state[propAbilSelectedScoreIx];
				selArray.vee.val(`${ix}`);
			};
			this._addHookBase(propAbilSelectedScoreIx, hookIxArray);
			hookIxArray();

			this._bindVisibleInModes(selArray, ["array"]);
			// endregion

			// region Point buy
			const propPb = `pb_${ab}`;
			const iptPb = ComponentUiUtil.getIptInt(
				this,
				propPb,
				0,
				{
					fallbackOnNaN: 0,
					min: 0,
					html: `<input class="ve-form-control form-control--minimal ve-charbuilder-statgen__ipt ve-text-right" type="number">`,
				},
			);

			const hkPb = () => {
				const {min: minScore, max: maxScore} = this._pb_getMinMaxScores();
				this._state[propPb] = Math.min(maxScore, Math.max(minScore, this._state[propPb]));
			};
			this._addHookBase(propPb, hkPb);
			hkPb();

			this._bindVisibleInModes(iptPb, ["pointbuy"]);
			// endregion

			// region Manual
			const {propAbilValue} = this.constructor._manual_getProps(ab);
			const iptManual = ComponentUiUtil.getIptInt(
				this,
				propAbilValue,
				0,
				{
					fallbackOnNaN: 0,
					html: `<input class="ve-form-control form-control--minimal ve-charbuilder-statgen__ipt ve-text-right" type="number">`,
				},
			);

			this._bindVisibleInModes(iptManual, ["manual"]);
			// endregion

			return veT`<label class="ve-my-1 ve-charbuilder-statgen__cell">
				${selRolled}
				${selArray}
				${iptPb}
				${iptManual}
			</label>`;
		});

		const wrpsUser = this._render_getWrpsUser();

		const metasTotalAndMod = this._render_getMetasTotalAndMod();

		const {wrpOuter: wrpSpeciesOuter, stgSel: stgSpeciesSel, dispTashas} = this._renderSpecies.render();
		const {wrpOuter: wrpBackgroundOuter, stgSel: stgBackgroundSel} = this._renderBackground.render();

		const wrpAsi = veT`<div class="ve-flex-col ve-w-100"></div>`;
		this._compAsi.render(wrpAsi);

		const wrpBaseTable = veT`<div class="ve-flex ve-mobile-lg__flex-col ve-w-100 ve-px-3">
				<div class="ve-flex-col">
					${stgPbHeader}

					<div class="ve-flex">
						<div class="ve-flex-col ve-mr-3">
							<div class="ve-my-1 ve-charbuilder-statgen__header"></div>
							<div class="ve-my-1 ve-charbuilder-statgen__header ve-flex-h-right">${btnResetRolledOrArrayOrManual}</div>

							${Parser.ABIL_ABVS.map(it => `<div class="ve-my-1 ve-bold ve-charbuilder-statgen__cell ve-flex-v-center ve-flex-h-right" title="${Parser.attAbvToFull(it)}">${it.toUpperCase()}</div>`)}
						</div>

						<div class="ve-flex-col ve-mr-3">
							<div class="ve-my-1 ve-charbuilder-statgen__header"></div>
							<div class="ve-my-1 ve-bold ve-charbuilder-statgen__header ve-flex-vh-center">Base</div>
							${wrpsBase}
						</div>

						${wrpBackgroundOuter}
						${wrpSpeciesOuter}

						<div class="ve-flex-col ve-mr-3">
							<div class="ve-my-1 ve-charbuilder-statgen__header"></div>
							<div class="ve-my-1 ve-charbuilder-statgen__header ve-flex-vh-center ve-help ve-muted" title="Input any additional/custom bonuses here">User</div>
							${wrpsUser}
						</div>

						<div class="ve-flex-col ve-mr-3">
							<div class="ve-my-1 ve-charbuilder-statgen__header"></div>
							<div class="ve-my-1 ve-charbuilder-statgen__header ve-flex-vh-center">Total</div>
							${metasTotalAndMod.map(it => it.wrpIptTotal)}
						</div>

						<div class="ve-flex-col ve-mr-3">
							<div class="ve-my-1 ve-charbuilder-statgen__header"></div>
							<div class="ve-my-1 ve-charbuilder-statgen__header ve-flex-vh-center" title="Modifier">Mod.</div>
							${metasTotalAndMod.map(it => it.wrpIptMod)}
						</div>
					</div>

					${stgBackgroundSel}
					${stgSpeciesSel}
				</div>

				${vrPbCustom}
				${hrPbCustom}

				${stgPbCustom}
			</div>`;

		[stgRolledHeader, stgArrayHeader, stgManualHeader, wrpBaseTable].forEach(ele => this._registerLockBase(ele));

		const out = veT`<div class="ve-flex-col ve-w-100">
			${stgRolledHeader}
			${stgArrayHeader}
			${stgManualHeader}

			${wrpBaseTable}

			<hr class="ve-hr-3">

			${dispTashas}

			${wrpAsi}
		</div>`;
		this._bindVisibleInModes(out, this.constructor.MODES.filter(mode => mode !== "none"));
		return out;
	}

	_render_getWrpsUser () {
		return Parser.ABIL_ABVS.map(ab => {
			const {propUserBonus} = this.constructor._common_getProps(ab);
			const ipt = ComponentUiUtil.getIptInt(
				this,
				propUserBonus,
				0,
				{
					fallbackOnNaN: 0,
					html: `<input class="ve-form-control form-control--minimal ve-charbuilder-statgen__ipt ve-text-right" type="number">`,
				},
			);
			return veT`<label class="ve-my-1 ve-charbuilder-statgen__cell">${ipt}</label>`;
		});
	}

	_render_getMetasTotalAndMod () {
		const metas = Parser.ABIL_ABVS.map(ab => {
			const iptTotal = veT`<input class="ve-form-control form-control--minimal ve-charbuilder-statgen__ipt ve-text-center" type="text" readonly>`;
			const iptMod = veT`<input class="ve-form-control form-control--minimal ve-charbuilder-statgen__ipt ve-text-center" type="text" readonly>`;

			return {
				ab,
				iptTotal,
				iptMod,
				wrpIptTotal: veT`<label class="ve-my-1 ve-charbuilder-statgen__cell">${iptTotal}</label>`,
				wrpIptMod: veT`<label class="ve-my-1 ve-charbuilder-statgen__cell">${iptMod}</label>`,
			};
		});

		const hk = () => {
			const scores = this.getScores();
			metas.forEach(({ab, iptTotal, iptMod}) => {
				const isOverLimit = scores[ab] > 20;
				iptTotal
					.vee.val(scores[ab])
					.vee.toggleClass("form-control--error", isOverLimit)
					.vee.tooltip(isOverLimit ? `In general, you can't increase an ability score above 20.` : "");
				iptMod.vee.val(Parser.getAbilityModifier(scores[ab]));
			});
		};
		this._addHookAll("state", hk);
		this._addHookMode(hk);
		hk();

		return metas;
	}

	/* -------------------------------------------- */

	static _common_getProps (ab) {
		return {
			propUserBonus: `common_${ab}_user`,
		};
	}

	static _rolled_getProps (ab) {
		return {
			propAbilSelectedRollIx: `rolled_${ab}_abilSelectedRollIx`,
		};
	}

	static _array_getProps (ab) {
		return {
			propAbilSelectedScoreIx: `array_${ab}_abilSelectedScoreIx`,
		};
	}

	static _manual_getProps (ab) {
		return {
			propAbilValue: `manual_${ab}_abilValue`,
		};
	}

	_pb_getRaceAbilityList () {
		const {race} = this;
		if (!race?.ability?.length) return null;

		return race.ability
			.map(fromRace => {
				if (
					this._state.common_isTashas
					&& this._state.common_isAllowTashasRules
				) {
					const weights = [];

					if (fromRace.choose && fromRace.choose.weighted && fromRace.choose.weighted.weights) {
						weights.push(...fromRace.choose.weighted.weights);
					}

					Parser.ABIL_ABVS.forEach(it => {
						if (fromRace[it]) weights.push(fromRace[it]);
					});

					if (fromRace.choose && fromRace.choose.from) {
						const count = fromRace.choose.count || 1;
						const amount = fromRace.choose.amount || 1;
						for (let i = 0; i < count; ++i) weights.push(amount);
					}

					weights.sort((a, b) => SortUtil.ascSort(b, a));

					fromRace = {
						choose: {
							weighted: {
								from: [...Parser.ABIL_ABVS],
								weights,
							},
						},
					};
				}

				return fromRace;
			});
	}

	_pb_getBackgroundAbilityList () {
		return this.background?.ability?.length ? this.background.ability : null;
	}

	_pb_getRaceAbility () {
		return this._pb_getRaceAbilityList()?.[this._state.common_ixAbilityScoreSetRace || 0];
	}

	_pb_getBackgroundAbility () {
		return this._pb_getBackgroundAbilityList()?.[this._state.common_ixAbilityScoreSetBackground || 0];
	}

	_pb_getPointsRemaining (baseState) {
		const spent = Parser.ABIL_ABVS.map(it => {
			const prop = `pb_${it}`;
			const score = baseState[prop];
			const rule = this._state.pb_rules.find(it => it.entity.score === score);
			if (!rule) return 0;
			return rule.entity.cost;
		}).reduce((a, b) => a + b, 0);

		return this._state.pb_budget - spent;
	}

	/** @return {?number} `null` if no mode is selected. */
	_getBaseScore (ab) {
		switch (this.mode) {
			case "rolled": return this._state.rolled_rolls[this._state[this.constructor._rolled_getProps(ab).propAbilSelectedRollIx]]?.total || 0;
			case "array": return this.constructor._STANDARD_ARRAY[this._state[this.constructor._array_getProps(ab).propAbilSelectedScoreIx]] || 0;
			case "pointbuy": return this._state[`pb_${ab}`];
			case "manual": return this._state[this.constructor._manual_getProps(ab).propAbilValue] || 0;
			default: return null;
		}
	}

	/** Get bonuses from the character's species, background, ability score increases, and feats. */
	_getBonuses () {
		const out = {...this._compAsi.getFormData().data};
		const add = (ab, amount) => out[ab] = (out[ab] || 0) + amount;

		[
			{
				fromEntity: this._pb_getRaceAbility(),
				choicesFrom: this._state.common_raceChoiceMetasFrom,
				choicesWeighted: this._state.common_raceChoiceMetasWeighted,
			},
			{
				fromEntity: this._pb_getBackgroundAbility(),
				choicesFrom: this._state.common_backgroundChoiceMetasFrom,
				choicesWeighted: this._state.common_backgroundChoiceMetasWeighted,
			},
		]
			.filter(({fromEntity}) => fromEntity)
			.forEach(({fromEntity, choicesFrom, choicesWeighted}) => {
				Parser.ABIL_ABVS.filter(ab => fromEntity[ab]).forEach(ab => add(ab, fromEntity[ab]));
				if (fromEntity.choose?.from) choicesFrom.forEach(({ability, amount}) => add(ability, amount));
				if (fromEntity.choose?.weighted?.weights) choicesWeighted.forEach(({ability, amount}) => add(ability, amount));
			});

		return out;
	}

	/* -------------------------------------------- */

	// region Save/load

	getSaveableState () {
		const out = super.getSaveableState();

		const handleEntity = ({propIxEntity, page, entities, propHash}) => {
			const ent = out.state[propIxEntity] == null || !~this._state[propIxEntity] ? null : entities[out.state[propIxEntity]];
			// The index may be out of range, e.g. for a malformed save
			if (!ent) {
				delete out.state[propIxEntity];
				// Maintain saved entities which are not loaded, e.g. homebrew
				if (this._unresolvedHashes[propHash]) out.state[propHash] = this._unresolvedHashes[propHash];
				return;
			}

			out.state[propHash] = UrlUtil.URL_TO_HASH_BUILDER[page](ent);
			delete out.state[propIxEntity];
		};

		handleEntity({
			propIxEntity: "common_ixRace",
			page: UrlUtil.PG_RACES,
			entities: this._parent.races,
			propHash: "_pb_raceHash",
		});

		handleEntity({
			propIxEntity: "common_ixBackground",
			page: UrlUtil.PG_BACKGROUNDS,
			entities: this._parent.backgrounds,
			propHash: "_pb_backgroundHash",
		});

		// Indices change with e.g. homebrew
		Object.keys(out.state)
			.filter(propIxFeat => this.constructor._RX_PROP_IX_FEAT.test(propIxFeat))
			.forEach(propIxFeat => {
				const feat = this.feats[out.state[propIxFeat]];
				delete out.state[propIxFeat];
				if (feat) out.state[this.constructor.getPropFeatHash(propIxFeat)] = UrlUtil.URL_TO_HASH_BUILDER[UrlUtil.PG_FEATS](feat);
			});
		Object.keys(this._unresolvedHashes)
			.filter(propHash => this.constructor._RX_PROP_FEAT_HASH.test(propHash))
			.forEach(propHash => out.state[propHash] ??= this._unresolvedHashes[propHash]);

		return out;
	}

	setStateFrom (saved, isOverwrite = false) {
		saved = MiscUtil.copy(saved);

		MiscUtil.getOrSet(saved, "state", {});

		saved.state.common_isAllowTashasRules = VetoolsConfig.get("styleSwitcher", "style") !== SITE_STYLE__ONE;

		// Trim the ASI/feat state to the max count of ASIs/feats
		const counts = {ability: saved.state.common_cntAsi || 0, custom: saved.state.common_cntFeatsCustom || 0};
		Object.keys(saved.state)
			.filter(k => {
				const m = /^_?common_asi_([a-z]+)_(\d+)_/.exec(k);
				return m && Number(m[2]) >= (counts[m[1]] || 0);
			})
			.forEach(k => delete saved.state[k]);

		this._unresolvedHashes = {};

		const handleEntityHash = ({propHash, page, entities, propIxEntity}) => {
			if (!saved.state?.[propHash]) return;

			const ixEntity = entities.findIndex(ent => {
				const hash = UrlUtil.URL_TO_HASH_BUILDER[page](ent);
				return hash === saved.state[propHash];
			});
			if (~ixEntity) saved.state[propIxEntity] = ixEntity;
			else this._unresolvedHashes[propHash] = saved.state[propHash];
		};

		handleEntityHash({
			propHash: "_pb_raceHash",
			page: UrlUtil.PG_RACES,
			entities: this._parent.races,
			propIxEntity: "common_ixRace",
		});

		handleEntityHash({
			propHash: "_pb_backgroundHash",
			page: UrlUtil.PG_BACKGROUNDS,
			entities: this._parent.backgrounds,
			propIxEntity: "common_ixBackground",
		});

		const featHashes = new Map(this.feats.map((feat, ix) => [UrlUtil.URL_TO_HASH_BUILDER[UrlUtil.PG_FEATS](feat), ix]));
		Object.keys(saved.state)
			.filter(propHash => this.constructor._RX_PROP_FEAT_HASH.test(propHash))
			.forEach(propHash => {
				const ixFeat = featHashes.get(saved.state[propHash]);
				if (ixFeat != null) saved.state[this.constructor._getPropIxFromHash(propHash)] = ixFeat;
				else this._unresolvedHashes[propHash] = saved.state[propHash];
			});

		const validKeys = new Set(Object.keys(this._getDefaultState()));
		const validKeyPrefixes = [
			this.constructor._PROP_PREFIX_ASI,
			this.constructor._PROP_PREFIX_ADDITIONAL_FEATS,
		];

		Object.keys(saved.state).filter(k => !validKeys.has(k) && !validKeyPrefixes.some(it => k.startsWith(it))).forEach(k => delete saved.state[k]);

		this._isSettingStateFromOverwrite = isOverwrite;
		try {
			super.setStateFrom(saved, isOverwrite);
		} finally {
			this._isSettingStateFromOverwrite = false;
		}
	}

	_pb_getMinMaxScores () {
		return {
			min: Math.min(...this._state.pb_rules.map(it => it.entity.score)),
			max: Math.max(...this._state.pb_rules.map(it => it.entity.score)),
		};
	}

	_getDefaultStateCommonResettable () {
		return {
			...Parser.ABIL_ABVS.mergeMap(ab => ({[this.constructor._common_getProps(ab).propUserBonus]: 0})),

			common_raceChoiceMetasFrom: [],
			common_raceChoiceMetasWeighted: [],

			common_backgroundChoiceMetasFrom: [],
			common_backgroundChoiceMetasWeighted: [],
		};
	}

	_getDefaultStateRolledResettable () {
		return {
			...Parser.ABIL_ABVS.mergeMap(ab => ({[this.constructor._rolled_getProps(ab).propAbilSelectedRollIx]: null})),
		};
	}

	_getDefaultStateArrayResettable () {
		return {
			...Parser.ABIL_ABVS.mergeMap(ab => ({[this.constructor._array_getProps(ab).propAbilSelectedScoreIx]: null})),
		};
	}

	_getDefaultStatePointBuyResettable () {
		return {
			pb_str: 8,
			pb_dex: 8,
			pb_con: 8,
			pb_int: 8,
			pb_wis: 8,
			pb_cha: 8,
		};
	}

	_getDefaultStatePointBuyCosts () {
		return {
			pb_rules: [
				{score: 8, cost: 0},
				{score: 9, cost: 1},
				{score: 10, cost: 2},
				{score: 11, cost: 3},
				{score: 12, cost: 4},
				{score: 13, cost: 5},
				{score: 14, cost: 7},
				{score: 15, cost: 9},
			].map(({score, cost}) => this._getDefaultState_pb_rule(score, cost)),
		};
	}

	_getDefaultState_pb_rule (score, cost) {
		return {
			id: CryptUtil.uid(),
			entity: {
				score,
				cost,
			},
		};
	}

	_getDefaultStateManualResettable () {
		return {
			...Parser.ABIL_ABVS.mergeMap(ab => ({[this.constructor._manual_getProps(ab).propAbilValue]: null})),
		};
	}

	_getDefaultState () {
		return {
			// region Common
			common_isAllowTashasRules: VetoolsConfig.get("styleSwitcher", "style") !== SITE_STYLE__ONE,
			common_isTashas: false,
			common_isShowTashasRules: false,
			common_ixRace: null,
			common_ixAbilityScoreSetRace: 0,

			common_ixBackground: null,
			common_ixAbilityScoreSetBackground: 0,

			common_pulseAsi: false, // Used as a general pulse for all changes in form data
			common_cntAsi: 0,
			common_cntFeatsCustom: 0,

			...this._getDefaultStateCommonResettable(),
			// endregion

			// region Rolled stats
			rolled_formula: "4d6dl1",
			rolled_rolls: [],
			...this._getDefaultStateRolledResettable(),
			// endregion

			// region Standard array
			...this._getDefaultStateArrayResettable(),
			// endregion

			// region Point buy
			...this._getDefaultStatePointBuyResettable(),
			...this._getDefaultStatePointBuyCosts(),

			pb_points: 27,
			pb_budget: 27,

			pb_isCustom: false,
			// endregion

			// region Manual
			...this._getDefaultStateManualResettable(),
			// endregion
		};
	}
}
