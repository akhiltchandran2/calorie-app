// Inline <head> script (rendered by the server layout, so this module has no
// "use client"). It sets <html data-theme> before first paint so the page
// never flashes the wrong theme, and re-applies it when the phone switches
// between light and dark while the saved preference is "system".
export const THEME_KEY = "theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

export const THEME_INIT_SCRIPT = `(function(){
var m=matchMedia("${DARK_QUERY}");
function pref(){try{return localStorage.getItem("${THEME_KEY}")||"system"}catch(e){return "system"}}
function apply(){var p=pref();document.documentElement.dataset.theme=p==="dark"||(p!=="light"&&m.matches)?"dark":"light"}
apply();
m.addEventListener("change",apply);
})()`;
