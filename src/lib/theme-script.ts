// Inline <head> script (rendered by the server layout, so this module has no
// "use client"). Before first paint it sets <html data-theme> (light or dark)
// and <html data-style> (classic or minimal) from the saved preferences, so the
// page never flashes the wrong look. It also re-applies the theme when the
// phone switches between light and dark while the preference is "system".
export const THEME_KEY = "theme";
export const STYLE_KEY = "style";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

export const THEME_INIT_SCRIPT = `(function(){
var m=matchMedia("${DARK_QUERY}"),d=document.documentElement;
function get(k,f){try{return localStorage.getItem(k)||f}catch(e){return f}}
function apply(){var p=get("${THEME_KEY}","system");d.dataset.theme=p==="dark"||(p!=="light"&&m.matches)?"dark":"light"}
d.dataset.style=get("${STYLE_KEY}","classic")==="minimal"?"minimal":"classic";
apply();
m.addEventListener("change",apply);
})()`;
