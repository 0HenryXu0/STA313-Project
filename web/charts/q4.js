import { cleanedCsv, number } from "../shared.js";

export async function renderQ4(root, d3) {
  const rows = await cleanedCsv(d3, "Q4/q4_shortfall_2025.csv", row => {
    if (row.year !== "2025" || row.program !== "OW" || row.household_type !== "Couple - 2 children") return null;
    return {
      city: row.cma,
      benefit: number(row.monthly_benefit),
      rent: number(row.median_rent),
      shortfall: number(row.estimated_shortfall),
      caution: row.reliability.includes("Use with Caution") ? "†" : "",
    };
  });
  rows.sort((a, b) => d3.descending(Number.isFinite(a.shortfall) ? a.shortfall : -Infinity,
    Number.isFinite(b.shortfall) ? b.shortfall : -Infinity) ||
    d3.ascending(a.city, b.city));

  const money = d3.format("$,.0f");
  const ranked = root.querySelector("#q4-ranking");
  const map = root.querySelector("#q4-map");
  const mapSvg = d3.select(map.querySelector("svg"));
  const mapError = map.querySelector(".q4-map-error");
  waterfall(d3.select(root.querySelector("#q4-budget")), d3, rows.find(row => row.city === "Toronto"), money);
  ranking(d3.select(ranked.querySelector("svg")), d3, rows, money);

  let mapLoad;
  const toggle = root.querySelector("button");
  toggle.addEventListener("click", () => {
    const showingMap = toggle.getAttribute("aria-pressed") === "true";
    toggle.setAttribute("aria-pressed", String(!showingMap));
    ranked.hidden = !showingMap;
    map.hidden = showingMap;
    if (showingMap || mapLoad) return;
    mapError.hidden = true;
    mapLoad = spikeMap(mapSvg, d3, rows, money).catch(error => {
      console.error(error);
      mapSvg.selectAll("*").remove();
      mapError.hidden = false;
      mapLoad = undefined;
    });
  });
}

function waterfall(svg, d3, toronto, money) {
  const afterRent = toronto.benefit - toronto.rent;
  const balance = -toronto.shortfall;
  const steps = [
    { name: "Core benefit", start: 0, end: toronto.benefit, color: "var(--ow)" },
    { name: "Rent", start: toronto.benefit, end: afterRent, color: "var(--rent)" },
    { name: "Other essentials", start: afterRent, end: balance, color: "var(--essentials)" },
    { name: "Shortfall", start: 0, end: balance, color: "var(--shortfall)" },
  ];
  const x = d3.scaleBand(steps.map(step => step.name), [58, 500]).padding(0.27);
  const y = d3.scaleLinear().domain([balance * 1.14, toronto.benefit * 1.2])
    .nice().range([366, 18]);

  svg.append("g").attr("transform", "translate(58,0)")
    .call(d3.axisLeft(y).ticks(6).tickFormat(money));
  svg.append("g").attr("transform", "translate(0,366)").call(d3.axisBottom(x).tickSize(0));
  svg.append("line").attr("x1", 58).attr("x2", 500)
    .attr("y1", y(0)).attr("y2", y(0)).attr("stroke", "var(--comparison)").attr("stroke-dasharray", "4 4");

  svg.selectAll(".connector").data(steps.slice(0, -1)).join("line")
    .attr("class", "connector")
    .attr("x1", step => x(step.name) + x.bandwidth()).attr("x2", (_, i) => x(steps[i + 1].name))
    .attr("y1", step => y(step.end)).attr("y2", step => y(step.end)).attr("stroke", "var(--comparison)");

  svg.selectAll("rect").data(steps).join("rect")
    .attr("x", step => x(step.name)).attr("width", x.bandwidth())
    .attr("y", step => y(Math.max(step.start, step.end)))
    .attr("height", step => Math.abs(y(step.end) - y(step.start))).attr("fill", step => step.color);

  svg.selectAll(".amount").data(steps).join("text").attr("class", "amount")
    .attr("x", step => x(step.name) + x.bandwidth() / 2)
    .attr("y", step => step.name === "Shortfall" ? y(step.end) + 18 : y(Math.max(step.end, step.start)) - 7)
    .attr("text-anchor", "middle").attr("font-size", 12)
    .text(step => step.name === "Shortfall" ? money(toronto.shortfall) : money(step.end - step.start));
}

function ranking(svg, d3, rows, money) {
  const x = d3.scaleLinear().domain([0, d3.max(rows, row => row.shortfall)]).range([181, 497]);
  const y = d3.scaleBand(rows.map(row => row.city), [12, 408]).padding(0.24);

  svg.append("g").attr("transform", `translate(${x(0)},0)`).call(d3.axisLeft(y).tickSize(0))
    .selectAll(".tick text").attr("font-size", 10);
  svg.append("g").attr("transform", "translate(0,414)").call(d3.axisBottom(x).ticks(4).tickFormat(money));
  svg.selectAll("rect").data(rows.filter(row => Number.isFinite(row.shortfall))).join("rect")
    .attr("x", x(0)).attr("y", row => y(row.city)).attr("height", y.bandwidth())
    .attr("width", row => x(row.shortfall) - x(0))
    .attr("fill", row => row.city === "Toronto" ? "var(--shortfall)" : "var(--comparison)");

  svg.selectAll(".amount").data(rows).join("text").attr("class", "amount")
    .attr("x", row => Number.isFinite(row.shortfall) ? x(row.shortfall) + 5 : x(0) + 5)
    .attr("y", row => y(row.city) + y.bandwidth() / 2).attr("dy", ".35em")
    .attr("font-size", 11).attr("font-weight", row => row.city === "Toronto" ? 700 : 400)
    .text(row => Number.isFinite(row.shortfall) ? money(row.shortfall) + row.caution : "Rent unavailable");
}

const mapBaseline = 3000;

async function spikeMap(svg, d3, rows, money) {
  const geography = await cleanedCsv(d3, "Q4/q4-map-geography.csv", row => ({
    ...row,
    x: number(row.x),
    y: number(row.y),
  }));

  svg.append("rect").attr("x", -5).attr("y", -693).attr("width", 689).attr("height", 705)
    .attr("fill", "var(--map-water)");
  const polygon = d3.line().x(point => point.x).y(point => -point.y).curve(d3.curveLinearClosed);
  for (const window of ["main", "inset"]) {
    if (window === "inset") {
      svg.append("rect").attr("x", 479).attr("y", -195).attr("width", 189).attr("height", 185)
        .attr("fill", "var(--panel)").attr("stroke", "var(--map-border)");
    }
    const land = geography.filter(point => point.layer === "land" && point.window === window);
    const polygons = d3.groups(land, point => point.polygon_id, point => point.ring_id);
    svg.append("g").selectAll("path").data(polygons).join("path")
      .attr("d", ([, rings]) => rings.map(([, points]) => polygon(points)).join(""))
      .attr("fill-rule", "evenodd").attr("fill", "var(--map-land)").attr("stroke", "var(--map-border)");
  }

  const cityLocations = d3.index(geography.filter(point => point.layer === "city"), point => point.cma);
  const labelPositions = {
    Windsor: [94, 49, "start"], London: [155, 216, "end"], Brantford: [241, 198, "end"],
    Hamilton: [294, 209, "start"], "St. Catharines-Niagara": [368, 198, "start"],
    "Kitchener-Cambridge-Waterloo": [219, 287, "end"], Guelph: [233, 330, "end"],
    Toronto: [320, 416, "middle"], Oshawa: [383, 310, "start"], Barrie: [260, 431, "end"],
    Peterborough: [411, 437, "start"], Kingston: [520, 491, "end"],
    Ottawa: [574, 584, "start"], "Greater Sudbury": [174, 628, "start"],
  };
  function spike(x, y, value, color) {
    const tip = y - (value - mapBaseline) * 0.042;
    const mark = svg.append("g");
    mark.append("rect").attr("x", x - 3.2).attr("y", Math.min(y, tip))
      .attr("width", 6.4).attr("height", Math.abs(tip - y)).attr("fill", color);
    mark.append("line").attr("x1", x - 4.7).attr("x2", x + 4.7)
      .attr("y1", y).attr("y2", y).attr("stroke", "var(--comparison)");
    return { mark, tip };
  }

  for (const row of rows) {
    const { x, y: northing } = cityLocations.get(row.city);
    const y = -northing;
    const color = row.city === "Toronto" ? "var(--shortfall)" : "var(--comparison)";
    let tip = y;
    if (Number.isFinite(row.shortfall)) {
      const bar = spike(x, y, row.shortfall, color);
      tip = bar.tip;
      bar.mark.append("title").text(`${row.city} · ${money(row.shortfall)}${row.caution}`);
    } else {
      svg.append("circle").attr("cx", x).attr("cy", y).attr("r", 4)
        .attr("fill", "var(--background)").attr("stroke", "var(--comparison)").append("title").text(`${row.city} · Rent unavailable`);
    }

    if (row.city === "Thunder Bay") {
      svg.append("text").attr("x", 491).attr("y", -178).attr("font-size", 12).text("Thunder Bay inset");
      svg.append("text").attr("x", x + 15).attr("y", (y + tip) / 2)
        .attr("font-size", 11).text(money(row.shortfall));
      continue;
    }

    const [labelX, northLabel, anchor] = labelPositions[row.city];
    const labelY = -northLabel;
    svg.append("line").attr("x1", x).attr("y1", labelY < y ? Math.min(y, tip) : Math.max(y, tip))
      .attr("x2", labelX).attr("y2", labelY).attr("stroke", "var(--comparison)");
    const name = row.city === "Kitchener-Cambridge-Waterloo" ? "Kitchener–Cambridge" : row.city;
    const label = svg.append("text").attr("x", labelX).attr("y", labelY - 3)
      .attr("text-anchor", anchor).attr("font-size", 11).text(name + row.caution);
    if (row.city === "Toronto") {
      label.attr("font-weight", 700).append("tspan").attr("x", labelX)
        .attr("dy", "1.2em").text(money(row.shortfall));
    }
    if (row.city === "Kitchener-Cambridge-Waterloo") {
      label.append("tspan").attr("x", labelX).attr("dy", "1.2em").text("Waterloo");
    }
  }

  svg.append("text").attr("x", 368).attr("y", -154).attr("text-anchor", "middle")
    .attr("font-size", 12).text("Monthly shortfall");
  for (const [x, value] of [[289, mapBaseline], [368, mapBaseline + 500], [447, mapBaseline + 1000]]) {
    spike(x, -47, value, "var(--comparison)");
    svg.append("text").attr("x", x).attr("y", -30).attr("text-anchor", "middle")
      .attr("font-size", 11).text(money(value));
  }
  svg.append("text").attr("x", 289).attr("y", -14).attr("text-anchor", "middle")
    .attr("font-size", 11).text("baseline");
}
