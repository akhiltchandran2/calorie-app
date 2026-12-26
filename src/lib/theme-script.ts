// Inline <head> script (rendered by the server layout, so this module has no
// "use client"). Before first paint it sets on <html>:
//   data-theme  light | dark      (saved mode, or the phone setting for "system")
//   data-style  minimal | classic (Minimal is the default)
//   data-skin   raw or vivid (each with its own Today layout and look), else absent.
//               A saved "glow" (retired Dec 2026) is cleared, so it opens as Minimal.
//   data-accent green | blue | violet | orange | rose (Minimal only)
// so the page never flashes the wrong look. It also re-applies the theme when
// the phone switches between light and dark while the mode is "system".
export const THEME_KEY = "theme";
export const STYLE_KEY = "style";
export const ACCENT_KEY = "accent";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

export const THEME_INIT_SCRIPT = `(function(){
var m=matchMedia("${DARK_QUERY}"),d=document.documentElement;
function get(k,f){try{return localStorage.getItem(k)||f}catch(e){return f}}
function apply(){var p=get("${THEME_KEY}","system");d.dataset.theme=p==="dark"||(p!=="light"&&m.matches)?"dark":"light"}
var st=get("${STYLE_KEY}","minimal");if(st==="glow"){try{localStorage.removeItem("${STYLE_KEY}")}catch(e){}st="minimal"}d.dataset.style=st==="classic"?"classic":"minimal";if(st==="raw"||st==="vivid")d.dataset.skin=st;
d.dataset.accent=get("${ACCENT_KEY}","green");
try{d.dataset.motion=JSON.parse(localStorage.getItem("prefs")||"{}").motion===false?"off":"on"}catch(e){d.dataset.motion="on"}
apply();
m.addEventListener("change",apply);
})()`;
