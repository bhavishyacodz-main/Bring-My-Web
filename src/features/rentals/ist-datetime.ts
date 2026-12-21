/** Format a Date as a datetime-local wall-clock value in India Standard Time. */
export function formatIstDateTimeLocal(value: Date) {
  const shifted = new Date(value.getTime() + 330 * 60 * 1000);
  const pad = (part: number) => String(part).padStart(2, "0");
  return shifted.getUTCFullYear() + "-" + pad(shifted.getUTCMonth() + 1) + "-" +
    pad(shifted.getUTCDate()) + "T" + pad(shifted.getUTCHours()) + ":" + pad(shifted.getUTCMinutes());
}
