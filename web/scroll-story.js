import { cleanedCsv, number } from "./shared.js";

const d3 = window.d3;
const get = id => document.getElementById(id);
const chapterIds = ["caseloads", "history", "cities", "budget"];
const chapters = chapterIds.map(get);
const programs = { OW: "Ontario Works", ODSP: "ODSP" };
const state = { city: "Toronto", program: "OW" };
const earlier = 2003;
const current = 2025;
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
const dollars = value => money.format(value);
const percent = value => `${Math.round(value * 10) / 10}%`;
const clamp = value => Math.max(0, Math.min(1, value));
const names = new Map([
  ["Ottawa--Gatineau", "Ottawa"],
  ["Kitchener--Cambridge--Waterloo", "Kitchener-Cambridge-Waterloo"],
  ["St. Catharines--Niagara", "St. Catharines-Niagara"],
]);
const compact = new Map([
  ["Greater Sudbury", "Sudbury"],
  ["Kitchener-Cambridge-Waterloo", "Kitchener–CW"],
  ["St. Catharines-Niagara", "St. Catharines"],
  ["Ottawa–Gatineau", "Ottawa–Gat."],
]);

function rentRow(row) {
  if (row.household_type !== "Single" || row.bedroom_type !== "1 Bedroom") return null;
  return {
    city: row.cma,
    program: row.program,
    year: Number(row.year),
    share: number(row.rent_burden_pct),
    rent: number(row.median_rent),
    income: number(row.monthly_benefit),
    essentials: number(row.non_shelter_monthly),
    shortfall: number(row.estimated_shortfall),
  };
}

function scrollBlend(centers, reduced) {
  const next = centers.findIndex(center => center > 0);
  const before = next < 0 ? centers.length - 1 : Math.max(0, next - 1);
  const after = next < 0 ? before : next;
  const raw = before === after ? 0 : -centers[before] / (centers[after] - centers[before]);
  // Hold each chart at its measured positions outside the middle of the scroll interval.
  const mix = reduced ? Number(raw >= .5) : clamp((raw - .29) / .42);
  return { before, after, mix, chapter: raw < .5 ? before : after };
}

async function start() {
  if (!d3) throw new Error("D3 did not load");
  const [cases, histories, comparison, budgets] = await Promise.all([
    cleanedCsv(d3, "Q1/cma_family_september.csv", row => {
      if (row.family_type !== "single" || ![String(earlier), String(current)].includes(row.year)) return null;
      return { city: names.get(row.cma) ?? row.cma, program: row.program, year: Number(row.year), share: number(row.share_pct) };
    }),
    cleanedCsv(d3, "Q2/q2_original_benefit_vs_rent_2006_2025.csv", rentRow),
    cleanedCsv(d3, "Q3/rent_benefit_2025.csv", rentRow),
    cleanedCsv(d3, "Q4/q4_shortfall_2025.csv", rentRow),
  ]);
  const caseIndex = d3.index(cases, row => row.city, row => row.program, row => row.year);
  const historiesIndex = d3.group(histories.sort((a, b) => a.year - b.year), row => row.city, row => row.program);
  const comparisonIndex = d3.index(comparison, row => row.city, row => row.program);
  const budgetIndex = d3.index(budgets, row => row.city, row => row.program);
  const cities = Array.from(comparisonIndex.keys()).sort(d3.ascending);
  const citySelect = get("city");
  const buttons = [...document.querySelectorAll("[data-program]")];
  const links = [...document.querySelectorAll(".chapter-nav a")];
  const captions = [
    ["Single adults as a share of cases", "September 2003 and 2025"],
    ["Median one-bedroom rent as % of benefit", "2006–2025"],
    ["Median one-bedroom rent as % of benefit", "October 2025"],
    ["Estimated monthly shortfall", "2025 · CAD"],
  ];
  const findings = [];
  let pendingFrame = 0;
  let active = -1;

  const stage = createStage(city => {
    if (city === state.city) return;
    state.city = city;
    rebuild();
  });

  d3.select(citySelect).selectAll("option").data(cities).join("option").text(city => city);
  citySelect.addEventListener("change", () => {
    state.city = citySelect.value;
    rebuild();
  });
  for (const button of buttons) button.addEventListener("click", () => {
    state.program = button.dataset.program;
    rebuild();
  });

  function rebuild() {
    citySelect.value = state.city;
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.program === state.program));
    const data = cities.map(city => {
      const caseSeries = caseIndex.get(city).get(state.program);
      return {
        city,
        prior: caseSeries.get(earlier).share,
        latest: caseSeries.get(current).share,
        history: historiesIndex.get(city).get(state.program),
        comparison: comparisonIndex.get(city),
        budget: budgetIndex.get(city).get(state.program),
      };
    });
    const selected = data.find(item => item.city === state.city);
    const first = selected.history.find(item => Number.isFinite(item.share));
    const latest = selected.history.at(-1);
    const program = programs[state.program];
    const place = selected.city === "Ottawa" ? "Ottawa–Gatineau" : selected.city;
    const owOver = data.filter(item => item.comparison.get("OW").share > 100).length;
    const odspOver = data.filter(item => item.comparison.get("ODSP").share > 100).length;
    findings[0] = `In ${place}, single adults accounted for ${percent(selected.prior)} of ${program} cases in 2003 and ${percent(selected.latest)} in 2025.`;
    findings[1] = `In ${selected.city}, rent took ${percent(first.share)} of the ${program} benefit in ${first.year} and ${percent(latest.share)} in 2025.`;
    findings[2] = `Rent exceeded the full Ontario Works benefit in ${owOver} of 15 metro areas and the ODSP benefit in ${odspOver}. In ${selected.city}, rent was ${dollars(latest.rent)}.`;
    findings[3] = `In ${selected.city}, a single adult receiving ${program} would need another ${dollars(selected.budget.shortfall)} each month.`;
    chapterIds.forEach((id, i) => { get(`finding-${id}`).textContent = findings[i]; });
    stage.layout(data);
    active = -1;
    frame();
  }

  function frame() {
    pendingFrame = 0;
    const viewport = document.documentElement.clientHeight;
    const centers = chapters.map(chapter => {
      const rect = chapter.getBoundingClientRect();
      return rect.top + rect.height / 2 - viewport / 2;
    });
    const { before, after, mix, chapter: currentChapter } = scrollBlend(centers, motion.matches);
    stage.paint(before, after, mix);
    if (currentChapter !== active) {
      active = currentChapter;
      get("plot-unit").textContent = captions[active][0];
      get("plot-date").textContent = captions[active][1];
      get("chart-description").textContent = findings[active];
      links.forEach((link, i) => {
        if (i === active) link.setAttribute("aria-current", "step");
        else link.removeAttribute("aria-current");
      });
    }
  }

  function queueFrame() {
    if (!pendingFrame) pendingFrame = requestAnimationFrame(frame);
  }

  get("story").hidden = false;
  get("load-status").hidden = true;
  rebuild();
  window.addEventListener("scroll", queueFrame, { passive: true });
  motion.addEventListener("change", queueFrame);
  new ResizeObserver(rebuild).observe(get("chart"));
}

function createStage(selectCity) {
  const svg = d3.select("#chart");
  const defs = svg.append("defs");
  const reveal = defs.append("clipPath").attr("id", "show-traces").append("rect");
  const hatch = defs.append("pattern").attr("id", "uncovered-costs").attr("patternUnits", "userSpaceOnUse")
    .attr("width", 6).attr("height", 6).attr("patternTransform", "rotate(45)");
  hatch.append("line").attr("x1", 1).attr("x2", 1).attr("y2", 6).attr("stroke", "var(--chart)").attr("stroke-width", 2);
  const panels = chapterIds.map(() => svg.append("g").attr("visibility", "hidden").attr("aria-hidden", "true"));
  const dots = svg.append("g").attr("aria-hidden", "true");
  let positions;
  let markers;
  let historyReveal;
  let comparisonReveal;
  let tooltipChapter = -1;
  let width;
  let height;

  function layout(data) {
    width = Math.round(svg.node().clientWidth);
    height = Math.round(svg.node().clientHeight);
    if (!width || !height) return;
    const labels = width < 550 ? 94 : 165;
    const area = { labels, right: width - 22, bottom: height - 25, height, width };
    svg.attr("viewBox", `0 0 ${width} ${height}`);
    for (const panel of panels) panel.selectAll("*").remove();
    const caseloads = drawCaseloads(panels[0], data, area);
    const history = drawHistory(panels[1], data, area);
    const cities = drawComparison(panels[2], data, area);
    const budget = drawBudget(panels[3], data, area);
    positions = [caseloads, history.points, cities.points, budget];
    historyReveal = history.reveal;
    comparisonReveal = cities.reveal;
    markers = dots.selectAll("g").data(data, item => item.city).join(enter => {
      const marker = enter.append("g").attr("class", "city-dot");
      marker.append("circle").attr("class", "dot-hit").attr("r", 8);
      marker.append("circle").attr("class", "dot-mark").attr("stroke", "var(--chart)").attr("stroke-width", 1.2);
      marker.append("title");
      return marker;
    });
    markers.select(".dot-mark").attr("r", item => item.city === state.city ? 5.3 : 3.5);
    markers.on("click", (_, item) => selectCity(item.city));
    markers.filter(item => item.city === state.city).raise();
    tooltipChapter = -1;
  }

  function paint(before, after, mix) {
    if (!markers) return;
    const atRest = before === after || mix === 0 || mix === 1;
    const focus = mix < .5 ? before : after;
    const easing = d3.easeCubicInOut(mix);
    // Fade the old and new scales around the middle when the points are between measurements.
    const strengths = panels.map((panel, i) => {
      const strength = before === after ? Number(i === before)
        : i === before ? 1 - clamp(mix * 1.75) : i === after ? clamp((mix - .35) / .65) : 0;
      panel.attr("opacity", strength).attr("visibility", strength > 0 ? "visible" : "hidden");
      return strength;
    });
    const historyAmount = motion.matches ? strengths[1] : clamp((strengths[1] - .18) / .82);
    reveal.attr("x", historyReveal.right - historyReveal.width * historyAmount)
      .attr("width", historyReveal.width * historyAmount + 1).attr("height", height);
    comparisonReveal(strengths[2]);

    markers.attr("transform", item => {
      const from = positions[before].get(item.city);
      const to = positions[after].get(item.city);
      const x = from.x + (to.x - from.x) * easing;
      const rise = Math.min(36, Math.abs(to.x - from.x) * .095) * Math.sin(Math.PI * easing);
      const y = from.y + (to.y - from.y) * easing - rise;
      return `translate(${x},${y})`;
    }).style("pointer-events", atRest ? null : "none");
    markers.select(".dot-mark").attr("fill", item => item.city === state.city ? "var(--focus)"
      : focus === 2 && state.program === "ODSP" ? "var(--benefit)" : "var(--other)");
    if (focus !== tooltipChapter) {
      tooltipChapter = focus;
      markers.select("title").text(item => {
        const values = [percent(item.latest), percent(item.history.at(-1).share),
          `${percent(item.comparison.get("OW").share)} OW / ${percent(item.comparison.get("ODSP").share)} ODSP`,
          dollars(item.budget.shortfall)];
        return `${item.city} · ${values[focus]}`;
      });
    }
  }

  return { layout, paint };
}

function rowChart(panel, rows, area, scale, ticks, format, firstY = 15) {
  const axisY = area.bottom;
  const y = d3.scaleBand(rows.map(row => row.city), [firstY, axisY - 4]);
  const middle = city => y(city) + y.bandwidth() / 2;
  const guides = panel.append("g");
  guides.selectAll("line").data(ticks).join("line").attr("class", "grid")
    .attr("x1", scale).attr("x2", scale).attr("y1", firstY - 5).attr("y2", axisY);
  guides.selectAll("text").data(ticks).join("text").attr("x", scale).attr("y", axisY + 14)
    .attr("text-anchor", "middle").text(format);
  const rowLabels = panel.append("g").selectAll("text").data(rows).join("text")
    .attr("x", area.labels - 8).attr("y", row => middle(row.city)).attr("dy", ".35em").attr("text-anchor", "end")
    .attr("class", row => row.city === state.city ? "selected-label" : null)
    .style("font-size", `${Math.min(11, y.bandwidth() * .85)}px`);
  return { middle, rowLabels };
}

function labelCities(selection, area, caseload = false) {
  selection.text(item => {
    const city = caseload && item.city === "Ottawa" ? "Ottawa–Gatineau" : item.city;
    if (city === "Kitchener-Cambridge-Waterloo" && area.width >= 550) return "Kitchener–Waterloo";
    return area.width < 550 ? compact.get(city) ?? city : city;
  });
}

function rankedBy(data, value) {
  return [...data].sort((a, b) => value(b) - value(a) || d3.ascending(a.city, b.city));
}

function pointMap(data, x, y) {
  return new Map(data.map(item => [item.city, { x: x(item), y: y(item) }]));
}

function drawCaseloads(panel, data, area) {
  const x = d3.scaleLinear().domain([0, 100]).range([area.labels, area.right]);
  const order = rankedBy(data, item => item.latest);
  const { middle, rowLabels } = rowChart(panel, order, area, x,
    area.width < 440 ? [0, 50, 100] : [0, 25, 50, 75, 100], percent);
  labelCities(rowLabels, area, true);
  panel.selectAll("line.change").data(order).join("line").attr("class", "change link")
    .attr("x1", item => x(item.prior)).attr("x2", item => x(item.latest))
    .attr("y1", item => middle(item.city)).attr("y2", item => middle(item.city))
    .style("stroke", item => item.city === state.city ? "var(--focus)" : null);
  panel.selectAll("circle.past").data(order).join("circle").attr("class", "past")
    .attr("cx", item => x(item.prior)).attr("cy", item => middle(item.city)).attr("r", 3.3)
    .attr("fill", "var(--chart)").attr("stroke", item => item.city === state.city ? "var(--focus)" : "var(--other)");
  return pointMap(order, item => x(item.latest), item => middle(item.city));
}

function drawHistory(panel, data, area) {
  const left = 37;
  const right = area.right - 12;
  const top = 19;
  const x = d3.scaleLinear().domain([2006, current]).range([left, right]);
  const y = d3.scaleLinear().domain([0, 250]).range([area.bottom, top]);
  const levels = panel.append("g").selectAll("g").data([0, 50, 100, 150, 200, 250]).join("g")
    .attr("transform", value => `translate(0,${y(value)})`);
  levels.append("line").attr("class", value => value === 100 ? "threshold" : "grid").attr("x1", left).attr("x2", right);
  levels.append("text").attr("x", left - 5).attr("text-anchor", "end").attr("dy", ".35em").text(percent);
  panel.append("text").attr("x", left + 7).attr("y", y(100) - 7).text("Full benefit");
  panel.append("g").attr("transform", `translate(0,${area.bottom})`)
    .call(d3.axisBottom(x).tickValues(area.width < 425 ? [2006, 2015, 2025] : [2006, 2010, 2015, 2020, 2025])
      .tickFormat(d3.format("d")).tickSize(0).tickPadding(7)).select(".domain").remove();
  const line = d3.line().defined(row => Number.isFinite(row.share)).x(row => x(row.year)).y(row => y(row.share));
  const traces = panel.append("g").attr("clip-path", "url(#show-traces)");
  traces.selectAll("path").data(data).join("path").attr("class", "trace")
    .classed("selected", item => item.city === state.city).attr("d", item => line(item.history))
    .filter(item => item.city === state.city).raise();
  const selected = data.find(item => item.city === state.city).history.at(-1);
  panel.append("text").attr("class", "selected-label").attr("x", right - 7).attr("y", y(selected.share) - 9)
    .attr("text-anchor", "end").text(percent(selected.share));
  return {
    points: pointMap(data, () => right, item => y(item.history.at(-1).share)),
    reveal: { right: right + 2, width: right - left + 4 },
  };
}

function drawComparison(panel, data, area) {
  const x = d3.scaleLinear().domain([0, 250]).range([area.labels, area.right]);
  const order = rankedBy(data, item => item.comparison.get("OW").share);
  const { middle, rowLabels } = rowChart(panel, order, area, x,
    area.width < 440 ? [0, 100, 250] : [0, 50, 100, 150, 200, 250], percent, 32);
  labelCities(rowLabels, area);
  panel.append("line").attr("class", "threshold").attr("x1", x(100)).attr("x2", x(100)).attr("y1", 24).attr("y2", area.bottom);
  const mateProgram = state.program === "OW" ? "ODSP" : "OW";
  const pickedX = item => x(item.comparison.get(state.program).share);
  const otherX = item => x(item.comparison.get(mateProgram).share);
  const pairs = panel.selectAll("line.pair").data(order).join("line").attr("class", "pair link")
    .attr("x1", pickedX).attr("y1", item => middle(item.city)).attr("y2", item => middle(item.city));
  const other = panel.selectAll("circle.other").data(order).join("circle").attr("class", "other")
    .attr("cy", item => middle(item.city)).attr("r", 3.6).attr("stroke", "var(--benefit)").attr("fill", "var(--chart)");
  panel.append("text").attr("x", area.labels).attr("y", 12)
    .text(`● ${state.program}    ○ ${mateProgram}`);
  return {
    points: pointMap(order, pickedX, item => middle(item.city)),
    reveal(progress) {
      const interpolate = item => pickedX(item) + (otherX(item) - pickedX(item)) * d3.easeCubicOut(progress);
      pairs.attr("x2", interpolate);
      other.attr("cx", interpolate);
    },
  };
}

function drawBudget(panel, data, area) {
  const selected = data.find(item => item.city === state.city).budget;
  const order = rankedBy(data, item => item.budget.shortfall);
  const compactChart = area.height < 345;
  const firstY = compactChart ? 78 : 111;
  const x = d3.scaleLinear().domain([0, 3000]).range([area.labels, area.right]);
  const { middle, rowLabels } = rowChart(panel, order, area, x,
    area.width < 440 ? [0, 1500, 3000] : [0, 1000, 2000, 3000], dollars, firstY);
  labelCities(rowLabels, area);
  panel.selectAll("line.shortfall").data(order).join("line").attr("class", "shortfall link")
    .attr("x1", x(0)).attr("x2", item => x(item.budget.shortfall))
    .attr("y1", item => middle(item.city)).attr("y2", item => middle(item.city))
    .style("stroke", item => item.city === state.city ? "var(--focus)" : null);

  const costs = d3.scaleLinear().domain([0, 3500]).range([12, area.right]);
  const budget = panel.append("g");
  const strips = [
    { x: 0, end: selected.rent, y: 18, fill: "var(--rent)" },
    { x: selected.rent, end: selected.rent + selected.essentials, y: 18, fill: "var(--essentials)" },
    { x: 0, end: selected.income, y: 47, fill: "var(--benefit)" },
    { x: selected.income, end: selected.rent + selected.essentials, y: 18, fill: "url(#uncovered-costs)" },
  ];
  budget.selectAll("rect").data(strips).join("rect")
    .attr("x", item => costs(item.x)).attr("width", item => costs(item.end) - costs(item.x))
    .attr("y", item => item.y).attr("height", 6).attr("fill", item => item.fill);
  const details = [
    [12, 12, `Rent ${dollars(selected.rent)} + essentials ${dollars(selected.essentials)}`],
    [12, 41, `Core benefit ${dollars(selected.income)}`],
  ];
  budget.selectAll("text").data(details).join("text").attr("x", item => item[0]).attr("y", item => item[1]).text(item => item[2]);
  budget.append("line").attr("class", "threshold").attr("x1", costs(selected.income)).attr("x2", costs(selected.income))
    .attr("y1", 16).attr("y2", 56);
  return pointMap(order, item => x(item.budget.shortfall), item => middle(item.city));
}

start().catch(error => {
  console.error(error);
  get("story").hidden = true;
  const status = get("load-status");
  status.hidden = false;
  status.textContent = "The charts couldn’t load. Serve this folder over HTTP and reload the page.";
});
