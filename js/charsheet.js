// Redirect to the Character Builder page, which includes the character sheet
const [id, ...rest] = (window.location.hash.slice(1) || "").split(",");
window.location.replace(`charbuilder.html#${id ? ["sheet", id, ...rest].join(",") : "home"}`);
