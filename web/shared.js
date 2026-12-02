export function cleanedCsv(d3, path, convert) {
  return d3.csv(new URL(`../datasets/cleaned/${path}`, import.meta.url), convert);
}

export function number(value) {
  return value == null || value.trim() === "" ? NaN : Number(value);
}
