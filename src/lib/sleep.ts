// "7 h 20 min", "45 min": sleep minutes as people say them.
export function sleepText(min: number) {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (!h) return `${rest} min`;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

// Short form for small tiles: "7h 20m".
export function sleepShort(min: number) {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return h ? `${h}h${rest ? ` ${rest}m` : ""}` : `${rest}m`;
}
