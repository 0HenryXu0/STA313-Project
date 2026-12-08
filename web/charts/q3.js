import { cityLabel } from "../explore.js";
import { drawMapBase, drawMapCityLabel, loadMap } from "../geography.js";
import { cleanedCsv, createTooltip, interactiveMark, number } from "../shared.js";

const programs = ["OW", "ODSP"];
const programColor = program => program === "OW" ? "var(--ow)" : "var(--odsp)";
const percent = value => Number.isFinite(value) ? `${Math.round(value)}%` : "Unavailable";

export async function renderQ3(root, d3, explore) {
  const dotButton = root.querySelector("#dotViewButton");
  const mapButton = root.querySelector("#mapViewButton");
  const dotPanel = root.querySelector("#dotPanel");
  const mapPanel = root.querySelector("#mapPanel");
  const mapGuide = root.querySelector("#q3-map-guide");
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
  const comparisonForm = root.querySelector(".q3-compare-picker");
  const cityPicker = comparisonForm.querySelector("select");
  const addButton = comparisonForm.querySelector("button");
  const comparisonStatus = root.querySelector("#q3-compare-status");
  const comparisonTable = root.querySelector("#q3-compare-table");
  const sortField = root.querySelector("#q3-compare-sort-field");
  const sortPicker = sortField.querySelector("select");
  const comparedCities = new Set();
  const cityKeys = [...households.get("Single").keys()].sort((a, b) => cityLabel(a).localeCompare(cityLabel(b)));
  cityPicker.append(...cityKeys.map(city => new Option(cityLabel(city), city)));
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

  function bind(selection, cityOf, programOf = () => undefined, select = explore.selectCity) {
    selection.attr("data-city", datum => cityOf(datum).key)
      .attr("aria-label", datum => details(cityOf(datum), programOf(datum)).flat().join(". "));
    interactiveMark(selection, tooltip, datum => details(cityOf(datum), programOf(datum)),
      datum => select(cityOf(datum).key));
  }

  function updateComparison() {
    const records = households.get(explore.state.household || "Single");
    const burden = (city, program) => records.get(city).find(row => row.program === program).burden;
    const cities = [...comparedCities];
    const byName = (a, b) => cityLabel(a).localeCompare(cityLabel(b));
    const [sortKey, direction] = sortPicker.value.split(":");
    if (sortKey === "city") cities.sort(byName);
    if (direction) {
      const sign = direction === "asc" ? 1 : -1;
      const sortValue = city => {
        const value = burden(city, sortKey);
        return Number.isFinite(value) ? sign * value : Infinity;
      };
      cities.sort((a, b) => d3.ascending(sortValue(a), sortValue(b)) || byName(a, b));
    }
    const body = d3.select(comparisonTable).select("tbody");
    const entries = body.selectAll("tr").data(cities, city => city).join(enter => {
      const entry = enter.append("tr");
      entry.append("th").attr("scope", "row").text(cityLabel);
      for (const program of programs) entry.append("td").attr("data-program", program);
      entry.append("td").append("button").attr("type", "button")
        .attr("aria-label", city => `Remove ${cityLabel(city)} from comparison`).text("×")
        .on("click", (_, city) => {
          removeCity(city);
          cityPicker.focus();
        });
      return entry;
    });
    for (const program of programs) {
      entries.select(`td[data-program="${program}"]`)
        .text(city => percent(burden(city, program)));
    }
    comparisonTable.hidden = comparedCities.size === 0;
    sortField.hidden = comparisonTable.hidden;
    if (comparedCities.has(cityPicker.value)) cityPicker.value = "";
    for (const option of cityPicker.options) option.disabled = comparedCities.has(option.value);
    addButton.disabled = !cityPicker.value;
    mapSvg.selectAll(".city-choice").attr("aria-pressed", city => String(comparedCities.has(city.key)));
  }

  function addCity(city) {
    explore.selectCity(city);
    if (comparedCities.has(city)) return;
    comparedCities.add(city);
    comparisonStatus.textContent = `${cityLabel(city)} added to comparison.`;
    updateComparison();
  }

  function removeCity(city) {
    comparedCities.delete(city);
    comparisonStatus.textContent = comparedCities.size ? `${cityLabel(city)} removed.` : "No cities added yet.";
    updateComparison();
  }

  function toggleCity(city) {
    if (comparedCities.has(city)) removeCity(city);
    else addCity(city);
  }

  cityPicker.addEventListener("change", () => { addButton.disabled = !cityPicker.value; });
  sortPicker.addEventListener("change", updateComparison);
  comparisonForm.addEventListener("submit", event => {
    event.preventDefault();
    if (cityPicker.value) addCity(cityPicker.value);
    cityPicker.focus();
  });

  function highlight() {
    const { city } = explore.state;
    const householdLabel = householdSelect.selectedOptions[0].textContent;
    const viewLabel = showingMap ? "Map" : "Dot plot";
    description.textContent = `${viewLabel} of 2025 median rent as a share of monthly benefits (${householdLabel}). ${cityLabel(city)} is highlighted.`;
    (showingMap ? mapSvg : dotSvg).attr("aria-label", description.textContent);
    dotSvg.selectAll(".city-row").classed("city-selected", row => row.key === city);
    dotSvg.selectAll("[data-city]").attr("aria-pressed", function () {
      return String(this.getAttribute("data-city") === city);
    });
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
    else {
      if (geography) drawMap(mapSvg, d3, cities, geography, selection => bind(selection, city => city, undefined, toggleCity));
      updateComparison();
    }
    highlight();
  }

  function showView(view) {
    showingMap = view === "map";
    dotPanel.hidden = showingMap;
    thresholdLegend.hidden = showingMap;
    mapGuide.hidden = !showingMap;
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
  const top = 61, rowH = 35, bottom = 25;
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
  svg.append("text").attr("class", "axis-title").attr("x", (left + width - right) / 2)
    .attr("y", 20).attr("text-anchor", "middle").text("Rent as a share of benefits (%)");
  svg.append("text").attr("class", "axis-title").attr("x", 9).attr("y", 20).text("City");

  const labels = rows.append("text").attr("class", "city-name").attr("x", 9).attr("y", 22)
    .attr("font-size", 14).attr("font-weight", 700).text(city => cityLabel(city.key));
  bind(labels, city => city);
  rows.filter(city => !Number.isFinite(city.OW.burden)).append("text")
    .attr("x", left + 8).attr("y", 22).attr("font-size", 14).text("Rent unavailable");

  const rowCenter = 17;
  rows.filter(city => programs.every(program => Number.isFinite(city[program].burden)))
    .append("line").attr("class", "q3-gap").attr("aria-hidden", "true")
    .attr("x1", city => x(city.OW.burden)).attr("x2", city => x(city.ODSP.burden))
    .attr("y1", rowCenter).attr("y2", rowCenter)
    .attr("stroke", "var(--muted)").attr("stroke-opacity", .45).attr("stroke-width", 1.5);

  const dots = rows.selectAll("circle").data(city => programs.map(program => ({
    city, program, cy: rowCenter,
  })).filter(({ program }) => Number.isFinite(city[program].burden))).join("circle")
    .attr("cx", ({ city, program }) => x(city[program].burden)).attr("cy", dot => dot.cy)
    .attr("r", 5).attr("fill", ({ program }) => programColor(program))
    .attr("stroke", "var(--background)").attr("stroke-width", 1.4);
  bind(dots, dot => dot.city, dot => dot.program);
}

function drawMap(svg, d3, cities, geography, bind) {
  svg.selectAll("*").remove();
  const cityLocations = drawMapBase(svg, d3, geography);
  const radius = 7;
  const markerGap = 3;
  const markerOffset = radius + markerGap / 2;
  const checkRadius = 4.2;
  const thresholds = [100, 125, 150, 200];
  const colors = {
    OW: d3.scaleThreshold(thresholds, ["#d8eaf7", "#a5c7e5", "#70a0cb", "#356da3", "#133c68"]),
    ODSP: d3.scaleThreshold(thresholds, ["#fce2c1", "#fac17d", "#e89446", "#b65312", "#773007"]),
  };
  const markerOffsets = { "Kitchener-Cambridge-Waterloo": [-8, 0], Guelph: [0, -10] };
  const labelPositions = { Hamilton: [294, 184, "start"], Oshawa: [397, 310, "start"] };
  const choices = svg.append("g").selectAll("g").data(cities).join("g").attr("class", "city-choice");
  choices.each(function (city) {
    const mark = d3.select(this);
    const location = cityLocations.get(city.key);
    const [dx, dy] = markerOffsets[city.key] ?? [0, 0];
    const x = location.x + dx;
    const y = location.y + dy;
    const burdens = programs.map(program => city[program].burden);
    const inset = city.key === "Thunder Bay";
    const label = drawMapCityLabel(mark, city.key, x, y, y - radius, {
      insetText: "", position: labelPositions[city.key],
    })
      .attr("class", "q3-map-label");
    if (inset) label.attr("x", x + 25).attr("y", y + 4);

    const values = label.append("tspan").attr("x", label.attr("x")).attr("dy", inset ? 0 : "1.2em");
    if (burdens.some(Number.isFinite)) {
      values.append("tspan").attr("fill", programColor("OW")).text(percent(burdens[0]));
      values.append("tspan").text(" / ");
      values.append("tspan").attr("fill", programColor("ODSP")).text(percent(burdens[1]));
    } else {
      values.text("Rent unavailable");
    }

    burdens.forEach((burden, index) => {
      const circle = mark.append("circle").attr("cx", x + (index === 0 ? -markerOffset : markerOffset)).attr("cy", y);
      if (Number.isFinite(burden)) {
        const program = programs[index];
        circle.attr("class", `burden-${program.toLowerCase()}`).attr("r", radius)
          .attr("fill", colors[program](Math.round(burden))).attr("stroke", "var(--muted)").attr("stroke-width", .75);
      } else {
        circle.attr("class", "missing-rent").attr("r", 4);
      }
    });
    mark.append("rect").attr("class", "map-hit-area").attr("x", x - 21).attr("y", y - 11)
      .attr("width", 42).attr("height", 22).attr("rx", 4);
    const check = mark.append("g").attr("class", "q3-map-check").attr("aria-hidden", "true")
      .attr("transform", `translate(${x - markerOffset - radius - markerGap - checkRadius},${y})`);
    check.append("circle").attr("r", checkRadius).attr("fill", "#b9e58c")
      .attr("stroke", "#285437").attr("stroke-width", .875);
    check.append("path").attr("d", "M-2 0 L-.6 1.4 L2 -1.4").attr("fill", "none")
      .attr("stroke", "#285437").attr("stroke-width", 1.05)
      .attr("stroke-linecap", "round").attr("stroke-linejoin", "round");
  });
  bind(choices);

  svg.append("text").attr("class", "q3-map-city").attr("x", 15).attr("y", -670).attr("font-weight", 700);
  const legend = svg.append("g").attr("class", "burden-scale");
  const bandX = index => 234 + index * 53;
  const benchmarkX = bandX(0.5);
  legend.append("text").attr("x", 340).attr("y", -109).attr("text-anchor", "middle")
    .attr("font-size", 12).text("Rent as a share of the benefit (%)");
  legend.append("line").attr("class", "q3-map-benchmark")
    .attr("x1", benchmarkX).attr("x2", benchmarkX).attr("y1", -98).attr("y2", -47)
    .attr("stroke", "var(--threshold)").attr("stroke-width", 1.5).attr("stroke-dasharray", "4 4");
  for (const [index, program] of programs.entries()) {
    const y = -86 + index * 25;
    legend.append("text").attr("x", 209).attr("y", y + 4).attr("text-anchor", "end")
      .attr("font-size", 11).text(program);
    legend.append("g").attr("data-program", program).selectAll("circle").data(colors[program].range()).join("circle")
      .attr("cx", (_, i) => bandX(i)).attr("cy", y).attr("r", radius)
      .attr("fill", color => color).attr("stroke", "var(--muted)").attr("stroke-width", .75);
  }
  for (const [i, label] of ["<100", "100–124", "125–149", "150–199", "200+"].entries()) {
    legend.append("text").attr("x", bandX(i)).attr("y", -36).attr("text-anchor", "middle")
      .attr("font-size", 11).text(label);
  }
  legend.append("text").attr("x", 340).attr("y", -18).attr("text-anchor", "middle")
    .attr("fill", "var(--threshold)").attr("font-size", 11).text("100% = full monthly benefit");
}
