import { cityLabel } from "../explore.js";
import { drawMapBase, loadMap } from "../geography.js";
import { cleanedCsv, createTooltip, interactiveMark, number } from "../shared.js";

const programs = ["OW", "ODSP"];
const programColor = program => program === "OW" ? "var(--ow)" : "var(--odsp)";
const percent = value => Number.isFinite(value) ? `${Math.round(value)}%` : "Unavailable";

const outlineUrls = [
  "https://cdn.jsdelivr.net/gh/codeforgermany/click_that_hood@main/public/data/canada.geojson",
  "https://raw.githubusercontent.com/codeforgermany/click_that_hood/main/public/data/canada.geojson",
];

const cityCentres = {
  "Thunder Bay": [-89.2477, 48.3809],
  "Greater Sudbury": [-80.9930, 46.4917],
  Ottawa: [-75.6972, 45.4215],
  Barrie: [-79.6903, 44.3894],
  Kingston: [-76.4860, 44.2312],
  Peterborough: [-78.3197, 44.3091],
  Oshawa: [-78.8658, 43.8971],
  Toronto: [-79.3832, 43.6532],
  "St. Catharines-Niagara": [-79.2469, 43.1594],
  Hamilton: [-79.8711, 43.2557],
  Guelph: [-80.2497, 43.5448],
  "Kitchener-Cambridge-Waterloo": [-80.4925, 43.4516],
  Brantford: [-80.2644, 43.1394],
  London: [-81.2453, 42.9849],
  Windsor: [-83.0364, 42.3149],
};

async function loadBasemap(d3) {
  for (const url of outlineUrls) {
    try {
      const geo = await d3.json(url, { signal: AbortSignal.timeout(3500) });
      const outline = geo.features.find(feature => (feature.properties.name ?? feature.properties.NAME) === "Ontario");
      if (outline) return { outline };
    } catch {
      // Try the next source before using the bundled city geography.
    }
  }
  return { geography: await loadMap(d3) };
}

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
  let basemap;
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
    mapSvg.select(".q3-map-city").text(`Selected city: ${cityLabel(city)}`);
  }

  function draw() {
    tooltip.hide();
    const household = explore.state.household || "Single";
    const cities = Array.from(households.get(household), ([key, records]) => ({
      key, ...Object.fromEntries(records.map(row => [row.program, row])),
    }));

    if (!showingMap) drawDotPlot(dotSvg, d3, cities, bind);
    else if (basemap) drawMap(mapSvg, d3, cities, basemap, bind);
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
    mapLoad = loadBasemap(d3).then(result => {
      basemap = result;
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

function drawMap(svg, d3, cities, { outline, geography }, bind) {
  svg.selectAll("*").remove();
  let anchors;
  if (outline) {
    const projection = d3.geoMercator().fitExtent([[24, 20], [976, 630]], outline);
    svg.attr("viewBox", "0 0 1000 650");
    svg.append("path").datum(outline).attr("d", d3.geoPath(projection))
      .attr("fill", "var(--map-land)").attr("stroke", "var(--map-border)");
    anchors = new Map(Object.entries(cityCentres).map(([key, coordinates]) => {
      const [x, y] = projection(coordinates);
      return [key, { x, y }];
    }));
  } else {
    anchors = drawMapBase(svg, d3, geography);
  }
  const nodes = cities.map(city => ({ city, anchor: anchors.get(city.key) }));
  // Keep nearby city markers legible while leader lines preserve their locations.
  const simulation = d3.forceSimulation(nodes)
    .force("x", d3.forceX(node => node.anchor.x).strength(.4))
    .force("y", d3.forceY(node => node.anchor.y).strength(.4))
    .force("collide", d3.forceCollide(12).iterations(3)).stop();
  simulation.tick(200);

  svg.append("g").selectAll("line").data(nodes).join("line").attr("class", "map-leader")
    .attr("x1", node => node.anchor.x).attr("y1", node => node.anchor.y)
    .attr("x2", node => node.x).attr("y2", node => node.y);
  const markers = svg.append("g").selectAll("g").data(nodes).join("g")
    .attr("class", "map-marker").attr("transform", node => `translate(${node.x},${node.y})`);
  markers.append("circle").attr("class", "map-target").attr("r", 11)
    .attr("fill", "transparent").attr("stroke", "transparent");
  for (const [i, program] of programs.entries()) {
    markers.append("circle").attr("cx", i === 0 ? -4.5 : 4.5).attr("r", 5.2)
      .attr("fill", node => Number.isFinite(node.city[program].burden) ? programColor(program) : "var(--background)")
      .attr("stroke", node => Number.isFinite(node.city[program].burden) ? "var(--background)" : programColor(program));
  }
  bind(markers, node => node.city);
  svg.append("text").attr("class", "q3-map-city").attr("x", 15).attr("y", outline ? 24 : -670)
    .attr("font-weight", 700);
}
