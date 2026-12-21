/**
 * The character sheet is a view of the Character Builder page (so that the site's data is loaded only once for the
 * list of characters, the builder, and the sheet). Send links to this page (`charsheet.html#<character ID>[,edit]`)
 * there.
 */
const [id, ...rest] = (window.location.hash.slice(1) || "").split(",");
window.location.replace(`charbuilder.html#${id ? ["sheet", id, ...rest].join(",") : "home"}`);
