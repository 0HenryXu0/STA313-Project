import { cityLabel } from "../explore.js";
import { drawMapBase, drawMapCityLabel, drawMapSpike, loadMap } from "../geography.js";
import { cleanedCsv, createTooltip, interactiveMark, number } from "../shared.js";

const programs = ["OW", "ODSP"];
const programColor = program => program === "OW" ? "var(--ow)" : "var(--odsp)";
const percent = value => Number.isFinite(value) ? `${Math.round(value)}%` : "Unavailable";

export async function renderQ3(root, d3, explore) {
  const dotButton = root.querySelector("#dotViewButton");
  const mapButton = root.querySelector("#mapViewButton");
  const dotPanel = root.querySelector("#dotPanel");
  const mapPanel = root.querySelector("#mapPanel");
  const thresholdLegend = root.querySelector("#thresholdLegend");
  const mapError = root.querySelector("#mapError");
  const description = root.querySelector("#q3-description");
  const householdSelect = root.querySelector("#householdSelect");
  const dotSvg = d3.select(dotPanel.querySelector("svg"));
  const mapSvg = d3.select(mapPanel.querySelector("svg"));
  const tooltip = createTooltip(root);
  const money = d3.format("$,.0f");

  const rows = await cleanedCsv(d3, "Q3/rent_benefit_2025.csv", row => ({
    city: row.cma,
    household: row.household_type,
    program: row.program,
    rent: number(row.median_rent),
    benefit: number(row.monthly_benefit),
    burden: number(row.rent_burden_pct),
    gap: number(row.monthly_rent_gap),
    reliability: row.reliability,
  }));
  const households = d3.group(rows, row => row.household, row => row.city);
  let geography;
  let mapLoad;
  let showingMap = false;

  function details(city, selectedProgram) {
    const shown = selectedProgram ? [selectedProgram] : programs;
    return [cityLabel(city.key), shown.flatMap(program => {
      const record = city[program];
      if (!Number.isFinite(record.rent)) {
        return [`${program} · Rent unavailable · Benefit ${money(record.benefit)}`];
      }
      return [
        `${program} · ${percent(record.burden)} of the benefit`,
        `Rent ${money(record.rent)} · Benefit ${money(record.benefit)}`,
        `Rent minus benefit: ${money(record.gap)}`,
      ];
    }).concat(`CMHC reliability: ${city.OW.reliability === "NA" ? "Unavailable" : city.OW.reliability}`)];
  }

  function bind(selection, cityOf, programOf = () => undefined) {
    selection.attr("data-city", datum => cityOf(datum).key)
      .attr("aria-label", datum => details(cityOf(datum), programOf(datum)).flat().join(". "));
    interactiveMark(selection, tooltip, datum => details(cityOf(datum), programOf(datum)),
      datum => explore.selectCity(cityOf(datum).key));
  }

  function highlight() {
    const { city } = explore.state;
    const householdLabel = householdSelect.selectedOptions[0].textContent;
    const viewLabel = showingMap ? "Map" : "Dot plot";
    description.textContent = `${viewLabel} of 2025 median rent as a share of monthly benefits (${householdLabel}). ${cityLabel(city)} is highlighted.`;
    (showingMap ? mapSvg : dotSvg).attr("aria-label", description.textContent);
    dotSvg.selectAll(".city-row").classed("city-selected", row => row.key === city);
    for (const svg of [dotSvg, mapSvg]) {
      svg.selectAll("[data-city]").attr("aria-pressed", function () {
        return String(this.getAttribute("data-city") === city);
      });
    }
    const records = households.get(explore.state.household || "Single").get(city);
    const values = programs.map(program => `${program} ${percent(records.find(row => row.program === program).burden)}`);
    mapSvg.select(".q3-map-city").text(`${cityLabel(city)} · ${values.join(" · ")}`);
  }

  function draw() {
    tooltip.hide();
    const household = explore.state.household || "Single";
    const cities = Array.from(households.get(household), ([key, records]) => ({
      key, ...Object.fromEntries(records.map(row => [row.program, row])),
    }));

    if (!showingMap) drawDotPlot(dotSvg, d3, cities, bind);
    else if (geography) drawMap(mapSvg, d3, cities, geography, bind);
    highlight();
  }

  function showView(view) {
    showingMap = view === "map";
    dotPanel.hidden = showingMap;
    thresholdLegend.hidden = showingMap;
    mapPanel.hidden = !showingMap;
    dotButton.setAttribute("aria-pressed", String(!showingMap));
    mapButton.setAttribute("aria-pressed", String(showingMap));
    draw();

    if (!showingMap || mapLoad) return;
    mapError.hidden = true;
    mapLoad = loadMap(d3).then(result => {
      geography = result;
      if (showingMap) draw();
    }).catch(error => {
      console.error(error);
      mapError.hidden = false;
      mapLoad = undefined;
    });
  }

  dotButton.addEventListener("click", () => showView("dot"));
  mapButton.addEventListener("click", () => showView("map"));
  explore.subscribe(["household"], draw);
  explore.subscribe(["city"], highlight);
}

function drawDotPlot(svg, d3, cities, bind) {
  cities.sort((a, b) =>
    d3.descending(Number.isFinite(a.OW.burden) ? a.OW.burden : -Infinity,
      Number.isFinite(b.OW.burden) ? b.OW.burden : -Infinity) || d3.ascending(a.key, b.key)
  );
  svg.selectAll("*").remove();

  const width = 1120;
  const left = 230, right = 48;
  const top = 53, rowH = 35, bottom = 25;
  const height = top + cities.length * rowH + bottom;
  const maxValue = d3.max(cities.flatMap(city => [city.OW.burden, city.ODSP.burden]));
  const domainMax = Math.max(250, Math.ceil(maxValue / 50) * 50);
  const x = d3.scaleLinear().domain([0, domainMax]).range([left, width - right]);
  const ticks = d3.range(0, domainMax + 1, 50);
  const plotBottom = top + cities.length * rowH;

  svg.attr("viewBox", `0 0 ${width} ${height}`);
  const rows = svg.append("g").selectAll("g").data(cities).join("g")
    .attr("class", "city-row")
    .attr("transform", (_, i) => `translate(0,${top + i * rowH})`);
  rows.append("rect").attr("class", "row-background").attr("width", width).attr("height", rowH);
  rows.append("line").attr("x2", width).attr("y1", rowH).attr("y2", rowH).attr("stroke", "var(--line)");

  const grid = svg.append("g").attr("pointer-events", "none");
  grid.selectAll("line").data(ticks).join("line")
    .attr("x1", x).attr("x2", x).attr("y1", top - 8).attr("y2", plotBottom)
    .attr("stroke", value => value === 100 ? "var(--threshold)" : "var(--line)")
    .attr("stroke-width", value => value === 100 ? 1.5 : 1)
    .attr("stroke-dasharray", value => value === 100 ? "4 4" : null);
  svg.append("g").attr("transform", `translate(0,${top - 8})`)
    .call(d3.axisTop(x).tickValues(ticks).tickSize(0).tickFormat(percent))
    .call(axis => axis.select(".domain").remove())
    .call(axis => axis.selectAll("text").attr("font-size", 14)
      .attr("fill", value => value === 100 ? "var(--threshold)" : "var(--muted)").attr("dy", -3));

  const labels = rows.append("text").attr("class", "city-name").attr("x", 9).attr("y", 22)
    .attr("font-size", 14).attr("font-weight", 700).text(city => cityLabel(city.key));
  bind(labels, city => city);
  rows.filter(city => !Number.isFinite(city.OW.burden)).append("text")
    .attr("x", left + 8).attr("y", 22).attr("font-size", 14).text("Rent unavailable");

  const dots = rows.selectAll("circle").data(city => programs.map((program, i) => ({
    city, program, cy: i === 0 ? 10 : 25,
  })).filter(({ program }) => Number.isFinite(city[program].burden))).join("circle")
    .attr("cx", ({ city, program }) => x(city[program].burden)).attr("cy", dot => dot.cy)
    .attr("r", 5).attr("fill", ({ program }) => programColor(program))
    .attr("stroke", "var(--background)").attr("stroke-width", 1.4);
  bind(dots, dot => dot.city, dot => dot.program);
}

function drawMap(svg, d3, cities, geography, bind) {
  svg.selectAll("*").remove();
  const cityLocations = drawMapBase(svg, d3, geography);
  const spikeHeight = burden => burden * 0.24;
  const choices = svg.append("g").selectAll("g").data(cities).join("g").attr("class", "city-choice");
  choices.each(function (city) {
    const mark = d3.select(this);
    const { x, y } = cityLocations.get(city.key);
    const burdens = programs.map(program => city[program].burden);
    const tips = burdens.map((burden, index) => {
      const spikeX = x + (index === 0 ? -5 : 5);
      if (Number.isFinite(burden)) {
        return drawMapSpike(mark, spikeX, y, spikeHeight(burden), `burden-${programs[index].toLowerCase()}`);
      }
      mark.append("circle").attr("class", "missing-rent").attr("cx", spikeX).attr("cy", y).attr("r", 3.5);
      return y;
    });
    const tip = Math.min(...tips);
    mark.append("rect").attr("class", "map-hit-area").attr("x", x - 11).attr("y", tip - 4)
      .attr("width", 22).attr("height", y - tip + 8);

    const insetText = burdens.some(Number.isFinite) ? burdens.map(percent).join(" / ") : "Rent unavailable";
    drawMapCityLabel(mark, city.key, x, y, tip, { insetText });
  });
  bind(choices, city => city);

  svg.append("text").attr("class", "q3-map-city").attr("x", 15).attr("y", -670).attr("font-weight", 700);
  svg.append("text").attr("x", 353).attr("y", -122).attr("text-anchor", "middle")
    .attr("font-size", 12).text("Rent as a share of the benefit");
  for (const [x, value] of [[275, 100], [353, 150], [431, 200]]) {
    drawMapSpike(svg, x, -47, spikeHeight(value), "burden-scale");
    svg.append("text").attr("x", x).attr("y", -30).attr("text-anchor", "middle")
      .attr("font-size", 11).text(percent(value));
  }
}
