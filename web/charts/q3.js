import { cleanedCsv, number } from "../shared.js";

const PROGRAM_COLORS = {
  OW: "var(--ow)",
  ODSP: "var(--odsp)",
};

const CITY_LABELS = {
  Ottawa: "Ottawa–Gatineau",
  "St. Catharines-Niagara": "St. Catharines–Niagara",
  "Kitchener-Cambridge-Waterloo": "Kitchener–Cambridge–Waterloo",
};

export async function renderQ3(root, d3) {
  const household = root.querySelector("#householdSelect");
  const dotButton = root.querySelector("#dotViewButton");
  const mapButton = root.querySelector("#mapViewButton");
  const dotPanel = root.querySelector("#dotPanel");
  const mapPanel = root.querySelector("#mapPanel");
  const legend = root.querySelector("#dotLegend");
  const mapError = root.querySelector("#mapError");
  const dotSvg = d3.select(dotPanel.querySelector("svg"));
  const mapSvg = d3.select(mapPanel.querySelector("svg"));
  const tooltip = d3.select(root.querySelector("#tooltip"));
  const money = d3.format("$,.0f");

  const rows = await cleanedCsv(d3, "Q3/rent_benefit_2025.csv", row => ({
    city: row.cma,
    household: row.household_type,
    program: row.program,
    rent: optionalNumber(row.median_rent),
    benefit: optionalNumber(row.monthly_benefit),
    burden: optionalNumber(row.rent_burden_pct),
    gap: optionalNumber(row.monthly_rent_gap),
    reliability: row.reliability,
  }));
  const households = d3.group(rows, row => row.household, row => row.city);
  let mapAnchors;
  let mapLoad;
  let showingMap = false;

  function redraw() {
    const cities = Array.from(households.get(household.value) ?? [], ([city, records]) => {
      const programs = Object.fromEntries(records.map(row => [row.program, row]));
      return {
        key: city,
        label: CITY_LABELS[city] ?? city,
        OW: programs.OW,
        ODSP: programs.ODSP,
        worst: d3.max(records, row => row.burden),
        reliability: Array.from(new Set(records.map(row => row.reliability).filter(Boolean))).join(" / "),
      };
    });

    const tooltipEvents = { showTooltip, hideTooltip };
    if (!showingMap) {
      drawDotPlot(dotSvg, d3, cities, tooltipEvents);
    } else if (mapAnchors) {
      drawMap(mapSvg, d3, cities, mapAnchors, tooltipEvents);
    }
  }

  function showView(view) {
    showingMap = view === "map";
    dotPanel.hidden = showingMap;
    legend.hidden = showingMap;
    mapPanel.hidden = !showingMap;
    dotButton.setAttribute("aria-pressed", String(!showingMap));
    mapButton.setAttribute("aria-pressed", String(showingMap));
    hideTooltip();
    redraw();

    if (!showingMap || mapLoad) return;
    mapError.hidden = true;
    mapLoad = loadOntarioOutline(d3).then(geo => {
      mapAnchors = drawOntarioBase(mapSvg, d3, geo);
      if (showingMap) redraw();
    }).catch(error => {
      console.error(error);
      mapError.hidden = false;
      mapLoad = undefined;
    });
  }

  function showTooltip(event, city, program) {
    tooltip.selectAll("*").remove();
    tooltip.append("strong").text(city.label);

    for (const name of program ? [program] : ["OW", "ODSP"]) {
      const record = city[name];
      const details = tooltip.append("div").attr("class", "tooltip-program");
      details.append("b").text(name);
      if (!record) {
        details.append("span").text(" · No record");
        continue;
      }

      details.append("span").text(` · ${percent(record.burden)}`);
      for (const [label, value] of [
        ["Median rent", record.rent],
        ["Maximum benefit", record.benefit],
        ["Monthly rent gap", record.gap],
      ]) {
        details.append("div").text(`${label}: ${value == null ? "NA" : money(value)}`);
      }
    }

    tooltip.append("div").attr("class", "tooltip-reliability")
      .text(`CMHC reliability: ${city.reliability || "Not stated"}`);
    tooltip.classed("visible", true);

    const { width, height } = tooltip.node().getBoundingClientRect();
    const left = event.clientX + 13;
    const top = event.clientY + 13;
    tooltip
      .style("left", `${Math.max(8, left + width + 8 > window.innerWidth ? event.clientX - width - 13 : left)}px`)
      .style("top", `${Math.max(8, top + height + 8 > window.innerHeight ? event.clientY - height - 13 : top)}px`);
  }

  function hideTooltip() {
    tooltip.classed("visible", false);
  }

  dotButton.addEventListener("click", () => showView("dot"));
  mapButton.addEventListener("click", () => showView("map"));
  household.addEventListener("change", () => {
    hideTooltip();
    redraw();
  });
  redraw();
}

function optionalNumber(value) {
  const parsed = number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function percent(value) {
  return value == null ? "NA" : `${Math.round(value)}%`;
}

function drawDotPlot(svg, d3, cities, { showTooltip, hideTooltip }) {
  cities.sort((a, b) =>
    d3.descending(a.worst ?? -Infinity, b.worst ?? -Infinity) ||
    d3.ascending(a.label, b.label)
  );

  if (!cities.length)
    throw new Error("No data found for the selected household type.");

  svg.selectAll("*").remove();

  const width = 1120;
  const left = 230, right = 48;
  const top = 53, rowH = 35, bottom = 25;
  const height = top + cities.length * rowH + bottom;

  const maxValue = d3.max(cities, d =>
    Math.max(d.OW?.burden ?? 0, d.ODSP?.burden ?? 0)
  ) || 250;

  const domainMax = Math.max(250, Math.ceil(maxValue / 50) * 50);

  const x = d3.scaleLinear()
    .domain([0, domainMax])
    .range([left, width - right]);

  const ticks = d3.range(0, domainMax + 1, 50);
  const plotBottom = top + cities.length * rowH;

  svg.attr("viewBox", `0 0 ${width} ${height}`)
    .attr("preserveAspectRatio", "xMidYMid meet");

  svg.append("g")
    .selectAll("line.grid")
    .data(ticks)
    .join("line")
    .attr("x1", d => x(d))
    .attr("x2", d => x(d))
    .attr("y1", top - 8)
    .attr("y2", plotBottom)
    .attr("stroke", d => d === 100 ? "var(--threshold)" : "var(--line)")
    .attr("stroke-width", d => d === 100 ? 1.5 : 1)
    .attr("stroke-dasharray", d => d === 100 ? "4 4" : null);

  svg.append("g")
    .attr("transform", `translate(0,${top - 8})`)
    .call(
      d3.axisTop(x)
        .tickValues(ticks)
        .tickSize(0)
        .tickFormat(d => `${d}%`)
    )
    .call(g => g.select(".domain").remove())
    .call(g => g.selectAll("text")
      .attr("font-size", 10)
      .attr("fill", "var(--muted)")
      .attr("dy", -3)
    );

  svg.append("text")
    .attr("x", x(100) + 5)
    .attr("y", top - 15)
    .attr("fill", "var(--threshold)")
    .attr("font-size", 8)
    .attr("font-weight", 800)
    .text("100%");

  const rows = svg.selectAll("g.city-row")
    .data(cities, d => d.key)
    .join("g")
    .attr("class", "city-row")
    .attr("transform", (d, i) => `translate(0,${top + i * rowH})`);

  rows.filter((d, i) => i % 2 === 0)
    .append("rect")
    .attr("x", 0)
    .attr("y", 0)
    .attr("width", width)
    .attr("height", rowH)
    .attr("fill", "var(--panel)");

  rows.append("line")
    .attr("x1", 0).attr("x2", width)
    .attr("y1", rowH).attr("y2", rowH)
    .attr("stroke", "var(--line)");

  // City names remain visible; numerical details appear on hover.
  rows.append("text")
    .attr("x", 9)
    .attr("y", 21)
    .attr("fill", "var(--ink)")
    .attr("font-size", 11)
    .attr("font-weight", 700)
    .style("cursor", "default")
    .text(d => d.label)
    .on("mousemove", (event, city) => showTooltip(event, city))
    .on("mouseleave", hideTooltip);

  rows.each(function (city) {
    const row = d3.select(this);

    ["OW", "ODSP"].forEach((program, i) => {
      const record = city[program];
      if (!record || record.burden == null) return;

      const cx = x(record.burden);
      const cy = i === 0 ? 10 : 25;

      const dot = row.append("circle")
        .attr("cx", cx)
        .attr("cy", cy)
        .attr("r", 5)
        .attr("fill", PROGRAM_COLORS[program])
        .attr("stroke", "var(--background)")
        .attr("stroke-width", 1.4)
        .style("cursor", "pointer")
        .on("mousemove", event =>
          showTooltip(event, city, program)
        )
        .on("mouseleave", hideTooltip);

      dot.append("title")
        .text(`${city.label} · ${program} · ${percent(record.burden)}`);
    });
  });
}

const ONTARIO_GEOJSON_URLS = [
  "https://cdn.jsdelivr.net/gh/codeforgermany/click_that_hood@main/public/data/canada.geojson",
  "https://raw.githubusercontent.com/codeforgermany/click_that_hood/main/public/data/canada.geojson"
];

const MAP_W = 1000, MAP_H = 650;
// Approximate city-centre coordinates (longitude, latitude).
// These are not CMA centroids.

const CITY_ANCHORS = {
  "Thunder Bay": [-89.2477, 48.3809],
  "Greater Sudbury": [-80.9930, 46.4917],
  "Ottawa": [-75.6972, 45.4215],
  "Barrie": [-79.6903, 44.3894],
  "Kingston": [-76.4860, 44.2312],
  "Peterborough": [-78.3197, 44.3091],
  "Oshawa": [-78.8658, 43.8971],
  "Toronto": [-79.3832, 43.6532],
  "St. Catharines-Niagara": [-79.2469, 43.1594],
  "Hamilton": [-79.8711, 43.2557],
  "Guelph": [-80.2497, 43.5448],
  "Kitchener-Cambridge-Waterloo": [-80.4925, 43.4516],
  "Brantford": [-80.2644, 43.1394],
  "London": [-81.2453, 42.9849],
  "Windsor": [-83.0364, 42.3149]
};

async function loadOntarioOutline(d3) {
  let lastError = null;

  for (const url of ONTARIO_GEOJSON_URLS) {
    try {
      const geo = await d3.json(url);

      const feature = geo?.features?.find(f =>
        (f.properties?.name ?? f.properties?.NAME)?.toLowerCase() === "ontario"
      );

      if (!feature)
        throw new Error("Ontario was not found in the GeoJSON file.");

      return feature;
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(lastError?.message || "Could not load the Ontario outline.");
}

function drawOntarioBase(svg, d3, geo) {
  svg.selectAll("*").remove();

  const projection = d3.geoMercator()
    .fitExtent([[24, 20], [MAP_W - 24, MAP_H - 20]], geo);

  const path = d3.geoPath(projection);

  svg.append("path")
    .datum(geo)
    .attr("class", "map-base")
    .attr("d", path);

  const anchors = Object.entries(CITY_ANCHORS)
    .map(([key, coordinates]) => {
      const [anchorX, anchorY] = projection(coordinates);
      return { key, anchorX, anchorY };
    });

  return anchors;
}

function drawMap(svg, d3, cities, anchors, { showTooltip, hideTooltip }) {

  if (!cities.length)
    throw new Error("No data found for the selected household type.");

  const byKey = new Map(cities.map(city => [city.key, city]));

  const nodes = anchors
    .map(anchor => ({ ...anchor, city: byKey.get(anchor.key) }))
    .filter(d => d.city);

  // Prevent nearby city markers from overlapping.
  const simulation = d3.forceSimulation(nodes)
    .force("x", d3.forceX(d => d.anchorX).strength(.38))
    .force("y", d3.forceY(d => d.anchorY).strength(.38))
    .force("collide", d3.forceCollide(10).iterations(3))
    .stop();

  for (let i = 0; i < 200; i++) simulation.tick();

  nodes.forEach(d => {
    d.x = Math.max(12, Math.min(MAP_W - 12, d.x));
    d.y = Math.max(12, Math.min(MAP_H - 12, d.y));
  });

  svg.selectAll(".city-markers").remove();

  const layer = svg.append("g")
    .attr("class", "city-markers");

  layer.selectAll("line.map-leader")
    .data(nodes)
    .join("line")
    .attr("class", "map-leader")
    .attr("x1", d => d.anchorX)
    .attr("y1", d => d.anchorY)
    .attr("x2", d => d.x)
    .attr("y2", d => d.y);

  const markers = layer.selectAll("g.map-marker")
    .data(nodes, d => d.key)
    .join("g")
    .attr("class", "map-marker")
    .attr("transform", d => `translate(${d.x},${d.y})`)
    .attr("tabindex", 0)
    .attr("role", "img")
    .attr("aria-label", d =>
      `${d.city.label}. OW ${percent(d.city.OW?.burden)}. ODSP ${percent(d.city.ODSP?.burden)}.`
    )
    .on("mousemove", (event, d) => showTooltip(event, d.city))
    .on("mouseleave", hideTooltip)
    .on("focus", (event, d) => {
      const rect = event.currentTarget.getBoundingClientRect();
      showTooltip(
        { clientX: rect.right, clientY: rect.top },
        d.city
      );
    })
    .on("blur", hideTooltip);

  markers.append("circle")
    .attr("class", "ow-dot")
    .attr("cx", -4.5)
    .attr("r", 5.2);

  markers.append("circle")
    .attr("class", "odsp-dot")
    .attr("cx", 4.5)
    .attr("r", 5.2);

  markers.append("circle")
    .attr("r", 12)
    .attr("fill", "transparent")
    .attr("stroke", "none")
    .style("pointer-events", "all");
}
