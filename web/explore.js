const cities = [
  "Barrie", "Brantford", "Greater Sudbury", "Guelph", "Hamilton", "Kingston",
  "Kitchener-Cambridge-Waterloo", "London", "Oshawa", "Ottawa", "Peterborough",
  "St. Catharines-Niagara", "Thunder Bay", "Toronto", "Windsor",
];

export const cityLabel = city => city === "Ottawa" ? "Ottawa–Gatineau" : city.replaceAll("-", "–");

const yearOptions = firstYear => Array.from({ length: 2025 - firstYear + 1 }, (_, i) => {
  const year = String(firstYear + i);
  return [year, year];
});

const options = {
  city: cities.map(city => [city, cityLabel(city)]),
  household: [
    ["Single", "Single adult · 1 bedroom"],
    ["Single parent - 1 child", "Single parent + 1 child · 2 bedrooms"],
    ["Couple - 2 children", "Couple + 2 children · 3+ bedrooms"],
  ],
  program: [["OW", "Ontario Works"], ["ODSP", "ODSP"]],
  year: yearOptions(2003),
  rentYear: yearOptions(2006),
};

export function createExplore(root) {
  const state = { city: "Toronto", area: "", household: "", program: "OW", year: "2025", rentYear: "2025" };
  const subscribers = [];

  function update(values) {
    const changed = Object.keys(values).filter(key => state[key] !== values[key]);
    if (!changed.length) return;
    Object.assign(state, values);
    for (const [keys, draw] of subscribers) {
      if (keys.some(key => changed.includes(key))) draw();
    }
  }

  function subscribe(keys, draw) {
    subscribers.push([keys, draw]);
    draw();
  }

  function selectCity(city) {
    update({ city, area: city });
  }

  for (const select of root.querySelectorAll("select[data-filter]")) {
    const { filter, default: fallback, province } = select.dataset;
    const isArea = province !== undefined;
    const key = isArea ? "area" : filter;
    const choices = [...options[filter]];
    if (isArea) choices.unshift(["", "Ontario"]);
    select.replaceChildren(...choices.map(([value, label]) => new Option(label, value)));
    subscribe([key], () => { select.value = state[key] || fallback || ""; });
    select.addEventListener("change", () => {
      if (filter === "city" && select.value) selectCity(select.value);
      else update({ [key]: select.value });
    });
  }

  return { state, subscribe, selectCity };
}
