export const CHARBUILDER_STEP_CLASS = "class";
export const CHARBUILDER_STEP_SPECIES = "species";
export const CHARBUILDER_STEP_BACKGROUND = "background";
export const CHARBUILDER_STEP_ABILITIES = "abilities";
export const CHARBUILDER_STEP_SPELLS = "spells";
export const CHARBUILDER_STEP_EQUIPMENT = "equipment";
export const CHARBUILDER_STEP_DETAILS = "details";
export const CHARBUILDER_STEP_OVERVIEW = "overview";

export const CHARBUILDER_STEPS = [
	{id: CHARBUILDER_STEP_CLASS, name: "Class", icon: "fa-shield-halved"},
	{id: CHARBUILDER_STEP_SPECIES, name: "Species", icon: "fa-dna"},
	{id: CHARBUILDER_STEP_BACKGROUND, name: "Background", icon: "fa-portrait"},
	{id: CHARBUILDER_STEP_ABILITIES, name: "Ability Scores", icon: "fa-tally"},
	{id: CHARBUILDER_STEP_SPELLS, name: "Spells", icon: "fa-book-sparkles"},
	{id: CHARBUILDER_STEP_EQUIPMENT, name: "Equipment", icon: "fa-sack"},
	{id: CHARBUILDER_STEP_DETAILS, name: "Details", icon: "fa-feather"},
	{id: CHARBUILDER_STEP_OVERVIEW, name: "Overview", icon: "fa-scroll"},
];

/** Step IDs used in old links, mapped to their current IDs. */
export const CHARBUILDER_STEP_ALIASES = {
	sheet: CHARBUILDER_STEP_OVERVIEW,
	// Proficiency and expertise choices are now made in the step of the class, species, background, or feat granting them
	proficiencies: CHARBUILDER_STEP_CLASS,
};

/** Steps which, for a character opened in the builder, are only shown with "Force Edit" on. */
export const CHARBUILDER_STEPS_FORCE_EDIT_ONLY = [CHARBUILDER_STEP_SPECIES, CHARBUILDER_STEP_BACKGROUND, CHARBUILDER_STEP_EQUIPMENT];

export const CHARBUILDER_STATUS_COMPLETE = "complete";
export const CHARBUILDER_STATUS_INCOMPLETE = "incomplete";
export const CHARBUILDER_STATUS_NONE = "none";

export const CHARBUILDER_SAVE_VERSION = 1;
export const CHARBUILDER_FILE_TYPE = "charbuilder";
