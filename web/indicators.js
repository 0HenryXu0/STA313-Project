import { cityLabel } from "./explore.js";
import { cleanedCsv, number } from "./shared.js";

const families = {
  "Single": { key: "single", label: "single adults", household: "Single adult · 1 bedroom" },
  "Single parent - 1 child": { key: "single_parent", label: "single parents", household: "Single parent + 1 child · 2 bedrooms" },
  "Couple - 2 children": { key: "couple", label: "couples", household: "Couple + 2 children · 3+ bedrooms" },
};

function ordinal(n) {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return n + (teen ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
}

function rankLabel(rank, total) {
  if (rank === 1) return `highest of ${total} cities`;
  if (rank === total) return `lowest of ${total} cities`;
  return `${ordinal(rank)} highest of ${total} cities`;
}

// Q1 uses StatCan CMA names ("Ottawa--Gatineau"); the rest of the site uses the short names.
const cityKey = name => {
  const city = name.replaceAll("--", "-");
  return city === "Ottawa-Gatineau" ? "Ottawa" : city;
};

export async function renderIndicators(root, d3, explore) {
  const [budgets, caseload] = await Promise.all([
    cleanedCsv(d3, "Q4/q4_shortfall_2025.csv", row => ({
      city: row.cma,
      household: row.household_type,
      program: row.program,
      benefit: number(row.monthly_benefit),
      rent: number(row.median_rent),
      burden: number(row.rent_burden_pct),
      cost: number(row.estimated_monthly_cost),
      shortfall: number(row.estimated_shortfall),
    })),
    cleanedCsv(d3, "Q1/cma_family_september.csv", row => row.year === "2025" ? {
      city: cityKey(row.cma),
      program: row.program,
      family: row.family_type,
      cases: number(row.family_cases),
      share: number(row.share_pct),
    } : null),
  ]);

  const budgetIndex = d3.index(budgets, row => row.city, row => row.household, row => row.program);
  const caseIndex = d3.index(caseload, row => row.city, row => row.program, row => row.family);
  const money = d3.format("$,.0f");
  const count = d3.format(",.0f");
  const percent = d3.format(".0f");

  const caption = root.querySelector("#indicators-caption");
  const tiles = Object.fromEntries([...root.querySelectorAll("[data-indicator]")]
    .map(tile => [tile.dataset.indicator, {
      value: tile.querySelector(".indicator-value"),
      note: tile.querySelector(".indicator-note"),
    }]));

  const dock = root.querySelector("#indicator-dock");
  const dockCaption = dock.querySelector(".dock-caption");
  const dockValues = Object.fromEntries([...dock.querySelectorAll("[data-dock]")]
    .map(item => [item.dataset.dock, item.querySelector("dd")]));

  function set(name, value, note) {
    tiles[name].value.textContent = value;
    tiles[name].note.textContent = note;
    dockValues[name].textContent = value;
  }

  function draw() {
    const { city, program } = explore.state;
    const household = explore.state.household || "Single";
    const family = families[household];
    const place = cityLabel(city);
    const row = budgetIndex.get(city)?.get(household)?.get(program);
    const cases = caseIndex.get(city)?.get(program)?.get(family.key);
    caption.textContent = `${place} · ${family.household} · ${program === "OW" ? "Ontario Works" : "ODSP"}`;
    dockCaption.textContent = `${place} · ${family.label[0].toUpperCase()}${family.label.slice(1, -1)} · ${program}`;

    if (cases && Number.isFinite(cases.cases)) {
      set("cases", count(cases.cases),
        `${percent(cases.share)}% of ${program} cases in ${place} are ${family.label} (Sep 2025)`);
    } else {
      set("cases", "No data", `${program} cases for ${family.label} in ${place}`);
    }

    if (row && Number.isFinite(row.benefit)) {
      set("benefit", money(row.benefit), `Maximum core ${program} benefit per month (July 2025 rates)`);
    } else {
      set("benefit", "No data", "Maximum core benefit per month");
    }

    if (row && Number.isFinite(row.burden)) {
      const ranked = budgets.filter(other => other.household === household && other.program === program &&
        Number.isFinite(other.burden)).sort((a, b) => b.burden - a.burden);
      const rank = ranked.findIndex(other => other.city === city) + 1;
      set("burden", `${percent(row.burden)}%`,
        `Median rent (${money(row.rent)}) as a share of the benefit · ${rankLabel(rank, ranked.length)}`);
    } else {
      set("burden", "No data", `Rent data unavailable for ${place}`);
    }

    if (row && Number.isFinite(row.shortfall)) {
      set("shortfall", money(row.shortfall),
        `Short each month: estimated basic living cost is ${money(row.cost)}`);
    } else {
      set("shortfall", "No data", `Basic living cost estimate unavailable for ${place}`);
    }
  }

  explore.subscribe(["city", "household", "program"], draw);
  dockOnScroll(root.querySelector(".key-indicators"), dock);
}

// Once the full tiles scroll out of view, show a compact copy that stays on screen:
// a rail in the left margin when there is room for it, otherwise a bar along the top.
function dockOnScroll(tiles, dock) {
  const content = document.querySelector("main");
  const railWidth = 232;

  function layout() {
    const margin = content.getBoundingClientRect().left;
    const rail = margin >= railWidth + 24;
    dock.classList.toggle("dock-rail", rail);
    dock.classList.toggle("dock-bar", !rail);
    if (rail) setOpen(false);
    dock.style.setProperty("--dock-width", `${Math.min(margin - 24, 260)}px`);
  }

  const toggle = dock.querySelector(".dock-change");
  const menu = dock.querySelector(".dock-controls");
  function setOpen(open) {
    dock.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    if (open && dock.classList.contains("dock-bar")) {
      // Line the menu's right edge up with the button's, keeping it on screen.
      const bar = dock.getBoundingClientRect();
      const button = toggle.getBoundingClientRect();
      const right = Math.min(bar.right - button.right, bar.width - menu.offsetWidth - 8);
      dock.style.setProperty("--menu-right", `${Math.max(8, right)}px`);
    }
  }
  toggle.addEventListener("click", () => setOpen(!dock.classList.contains("is-open")));
  document.addEventListener("click", event => {
    if (!dock.contains(event.target)) setOpen(false);
  });
  dock.addEventListener("keydown", event => {
    if (event.key === "Escape" && dock.classList.contains("is-open")) {
      setOpen(false);
      toggle.focus();
    }
  });

  function show(visible) {
    dock.classList.toggle("is-visible", visible);
    dock.inert = !visible;
    if (!visible) setOpen(false);
  }

  let queued = false;
  function update() {
    queued = false;
    show(tiles.getBoundingClientRect().bottom < 0);
  }
  function queue() {
    if (!queued) requestAnimationFrame(update);
    queued = true;
  }

  layout();
  update();
  window.addEventListener("resize", () => { layout(); queue(); });
  window.addEventListener("scroll", queue, { passive: true });
}
