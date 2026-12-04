import { cityLabel } from "../explore.js";
import { drawMapBase, loadMap } from "../geography.js";
import { cleanedCsv, createTooltip, interactiveMark, number } from "../shared.js";

export async function renderQ4(root, d3, explore) {
  const rows = await cleanedCsv(d3, "Q4/q4_shortfall_2025.csv", row => ({
    city: row.cma,
    household: row.household_type,
    program: row.program,
    benefit: number(row.monthly_benefit),
    rent: number(row.median_rent),
    essentials: number(row.non_shelter_monthly),
    shortfall: number(row.estimated_shortfall),
    reliability: row.reliability,
    caution: row.reliability.includes("Use with Caution") ? "†" : "",
    mbmRegion: row.mbm_region,
  }));
  const scenarios = d3.group(rows, row => row.household, row => row.program);
  const maxShortfall = d3.max(rows, row => row.shortfall);
  const maxBenefit = d3.max(rows, row => row.benefit);
  const money = d3.format("$,.0f");
  const ranked = root.querySelector("#q4-ranking");
  const map = root.querySelector("#q4-map");
  const mapError = map.querySelector(".q4-map-error");
  const rankSvg = d3.select(ranked.querySelector("svg"));
  const mapSvg = d3.select(map.querySelector("svg"));
  const budgetSvg = d3.select(root.querySelector("#q4-budget"));
  const description = root.querySelector("#q4-description");
  const householdSelect = root.querySelector("#q4-household");
  const programSelect = root.querySelector("#q4-program");
  const buttons = [...root.querySelectorAll("[data-view]")];
  const tooltip = createTooltip(root);
  let geography;
  let mapLoad;
  let showingMap = false;
  let scenario;

  function details(row) {
    return [`${cityLabel(row.city)} · ${row.program}`, [
      `Core benefit: ${money(row.benefit)}`,
      `Median rent: ${Number.isFinite(row.rent) ? money(row.rent) : "Unavailable"}`,
      `Other essentials: ${money(row.essentials)}`,
      `Monthly shortfall: ${Number.isFinite(row.shortfall) ? money(row.shortfall) : "Unavailable"}`,
      `CMHC reliability: ${row.reliability === "NA" ? "Unavailable" : row.reliability}`,
      `Market Basket Measure: ${row.mbmRegion}`,
    ]];
  }

  function displayShortfall(row) {
    return Number.isFinite(row.shortfall) ? money(row.shortfall) + row.caution : "Rent unavailable";
  }

  function bind(selection) {
    selection.attr("aria-label", row => details(row).flat().join(". "));
    interactiveMark(selection, tooltip, details, row => explore.selectCity(row.city));
  }

  function highlight() {
    const { city } = explore.state;
    const row = scenario.find(record => record.city === city);
    const name = cityLabel(city);
    const title = root.querySelector("#q4-budget-title");
    const summary = root.querySelector("#q4-budget-summary");
    title.textContent = `${name} monthly budget`;
    budgetSvg.selectAll("*").remove();
    const missing = !Number.isFinite(row.shortfall);
    budgetSvg.attr("hidden", missing ? "" : null);
    summary.textContent = missing
      ? `Core benefit ${money(row.benefit)} · Other essentials ${money(row.essentials)}. Rent is unavailable for this household, so the shortfall cannot be estimated.`
      : `${displayShortfall(row)} estimated monthly shortfall`;
    if (!missing) {
      waterfall(budgetSvg, d3, row, money, [-maxShortfall * 1.14, maxBenefit * 1.15], tooltip);
    }
    for (const svg of [rankSvg, mapSvg]) {
      svg.selectAll(".city-choice").attr("aria-pressed", record => String(record.city === city));
    }
    mapSvg.select(".q4-map-city").text(`${name} · ${displayShortfall(row)}`);
  }

  function draw() {
    tooltip.hide();
    const { household, program } = explore.state;
    const householdLabel = householdSelect.selectedOptions[0].textContent;
    const programLabel = programSelect.selectedOptions[0].textContent;
    const comparisonLabel = showingMap ? "shortfall map" : "shortfall ranking";
    description.textContent = `2025 monthly budget and ${comparisonLabel} (${householdLabel} · ${programLabel}).`;
    (showingMap ? mapSvg : rankSvg).attr("aria-label", `2025 monthly ${comparisonLabel} by city (${householdLabel} · ${programLabel}).`);
    scenario = [...scenarios.get(household || "Couple - 2 children").get(program)]
      .sort((a, b) => d3.descending(Number.isFinite(a.shortfall) ? a.shortfall : -Infinity,
        Number.isFinite(b.shortfall) ? b.shortfall : -Infinity) || d3.ascending(a.city, b.city));
    root.querySelector("#q4-rent-note").hidden = !scenario.some(row => row.caution);
    if (!showingMap) ranking(rankSvg, d3, scenario, maxShortfall, money, displayShortfall, bind);
    else if (geography) spikeMap(mapSvg, d3, scenario, geography, money, bind);
    highlight();
  }

  function showView(view) {
    showingMap = view === "map";
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.view === view));
    ranked.hidden = showingMap;
    map.hidden = !showingMap;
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

  for (const button of buttons) {
    button.addEventListener("click", () => showView(button.dataset.view));
  }
  explore.subscribe(["household", "program"], draw);
  explore.subscribe(["city"], highlight);
}

function waterfall(svg, d3, row, money, domain, tooltip) {
  const afterRent = row.benefit - row.rent;
  const balance = -row.shortfall;
  const steps = [
    { name: "Core benefit", start: 0, end: row.benefit, color: "var(--benefit)" },
    { name: "Rent", start: row.benefit, end: afterRent, color: "var(--rent)" },
    { name: "Other essentials", start: afterRent, end: balance, color: "var(--essentials)" },
    { name: "Shortfall", start: 0, end: balance, color: "var(--shortfall)" },
  ];
  const x = d3.scaleBand(steps.map(step => step.name), [66, 500]).padding(0.27);
  const y = d3.scaleLinear().domain(domain).nice().range([366, 18]);

  svg.append("g").attr("transform", "translate(66,0)")
    .call(d3.axisLeft(y).ticks(6).tickFormat(money));
  svg.append("g").attr("transform", "translate(0,366)").call(d3.axisBottom(x).tickSize(0));
  svg.append("line").attr("x1", 66).attr("x2", 500)
    .attr("y1", y(0)).attr("y2", y(0)).attr("stroke", "var(--comparison)").attr("stroke-dasharray", "4 4");

  svg.selectAll(".connector").data(steps.slice(0, 2)).join("line").attr("class", "connector")
    .attr("x1", step => x(step.name) + x.bandwidth()).attr("x2", (_, i) => x(steps[i + 1].name))
    .attr("y1", step => y(step.end)).attr("y2", step => y(step.end)).attr("stroke", "var(--comparison)");

  const bars = svg.selectAll("rect").data(steps).join("rect")
    .attr("x", step => x(step.name)).attr("width", x.bandwidth())
    .attr("y", step => y(Math.max(step.start, step.end)))
    .attr("height", step => Math.abs(y(step.end) - y(step.start))).attr("fill", step => step.color);
  const amount = step => money(step.name === "Shortfall" ? row.shortfall : step.end - step.start);
  bars.attr("aria-label", step => `${step.name}: ${amount(step)}`);
  interactiveMark(bars, tooltip, step => [
    `${step.name}: ${amount(step)}`,
    step.name === "Rent" ? [`CMHC reliability: ${row.reliability}`] :
      step.name === "Other essentials" ? [`Market Basket Measure: ${row.mbmRegion}`] : [],
  ]);

  svg.selectAll(".amount").data(steps).join("text").attr("class", "amount")
    .attr("x", step => x(step.name) + x.bandwidth() / 2)
    .attr("y", step => step.name === "Shortfall" ? y(step.end) + 18 : y(Math.max(step.end, step.start)) - 7)
    .attr("text-anchor", "middle").attr("font-size", 12).text(amount);
}

function ranking(svg, d3, rows, maxShortfall, money, displayShortfall, bind) {
  svg.selectAll("*").remove();
  const x = d3.scaleLinear().domain([0, maxShortfall]).range([181, 505]);
  const y = d3.scaleBand(rows.map(row => row.city), [12, 408]).paddingInner(0.2);

  svg.append("g").attr("transform", "translate(0,414)").call(d3.axisBottom(x).ticks(4).tickFormat(money));
  const choices = svg.append("g").selectAll("g").data(rows).join("g")
    .attr("class", "city-choice").attr("transform", row => `translate(0,${y(row.city)})`);
  choices.append("rect").attr("class", "rank-target").attr("width", 570).attr("height", y.bandwidth());
  choices.append("text").attr("x", x(0) - 7).attr("y", y.bandwidth() / 2).attr("dy", ".35em")
    .attr("text-anchor", "end").attr("font-size", 11).text(row => cityLabel(row.city));
  choices.filter(row => Number.isFinite(row.shortfall)).append("rect").attr("class", "shortfall-bar")
    .attr("x", x(0)).attr("height", y.bandwidth()).attr("width", row => x(row.shortfall) - x(0));
  choices.append("text").attr("class", "amount")
    .attr("x", row => Number.isFinite(row.shortfall) ? x(row.shortfall) + 5 : x(0) + 5)
    .attr("y", y.bandwidth() / 2).attr("dy", ".35em").attr("font-size", 11).text(displayShortfall);
  bind(choices);
}

const labelPositions = {
  Windsor: [94, 49, "start"], London: [155, 216, "end"], Brantford: [241, 198, "end"],
  Hamilton: [294, 209, "start"], "St. Catharines-Niagara": [368, 198, "start"],
  "Kitchener-Cambridge-Waterloo": [219, 287, "end"], Guelph: [233, 330, "end"],
  Toronto: [320, 416, "middle"], Oshawa: [383, 310, "start"], Barrie: [260, 431, "end"],
  Peterborough: [411, 437, "start"], Kingston: [520, 491, "end"],
  Ottawa: [574, 584, "start"], "Greater Sudbury": [174, 628, "start"],
};

function spikeMap(svg, d3, rows, geography, money, bind) {
  svg.selectAll("*").remove();
  const cityLocations = drawMapBase(svg, d3, geography);
  const baseline = Math.floor(d3.min(rows, row => row.shortfall) / 500) * 500;

  function spike(mark, x, y, value) {
    const tip = y - (value - baseline) * 0.042;
    mark.append("rect").attr("class", "shortfall-bar").attr("x", x - 3.2).attr("y", tip)
      .attr("width", 6.4).attr("height", y - tip);
    mark.append("line").attr("x1", x - 4.7).attr("x2", x + 4.7)
      .attr("y1", y).attr("y2", y).attr("stroke", "var(--comparison)");
    return tip;
  }

  const choices = svg.append("g").selectAll("g").data(rows).join("g").attr("class", "city-choice");
  choices.each(function (row) {
    const mark = d3.select(this);
    const { x, y } = cityLocations.get(row.city);
    let tip = y;
    if (Number.isFinite(row.shortfall)) {
      tip = spike(mark, x, y, row.shortfall);
    } else {
      mark.append("circle").attr("class", "missing-rent").attr("cx", x).attr("cy", y).attr("r", 4);
    }
    mark.append("rect").attr("class", "map-hit-area").attr("x", x - 7).attr("y", tip - 4)
      .attr("width", 14).attr("height", y - tip + 8);

    if (row.city === "Thunder Bay") {
      mark.append("text").attr("x", x + 15).attr("y", (y + tip) / 2).attr("font-size", 11)
        .text(Number.isFinite(row.shortfall) ? money(row.shortfall) + row.caution : "Rent unavailable");
      return;
    }

    const [labelX, northLabel, anchor] = labelPositions[row.city];
    const labelY = -northLabel;
    mark.append("line").attr("x1", x).attr("y1", labelY < y ? tip : y)
      .attr("x2", labelX).attr("y2", labelY).attr("stroke", "var(--comparison)");
    const name = row.city === "Kitchener-Cambridge-Waterloo" ? "Kitchener–Cambridge" : cityLabel(row.city);
    const label = mark.append("text").attr("x", labelX).attr("y", labelY - 3)
      .attr("text-anchor", anchor).attr("font-size", 11).text(name + row.caution);
    if (row.city === "Kitchener-Cambridge-Waterloo") {
      label.append("tspan").attr("x", labelX).attr("dy", "1.2em").text("Waterloo");
    }
  });
  bind(choices);

  svg.append("text").attr("class", "q4-map-city").attr("x", 15).attr("y", -670).attr("font-weight", 700);
  svg.append("text").attr("x", 353).attr("y", -154).attr("text-anchor", "middle")
    .attr("font-size", 12).text(`Monthly shortfall above ${money(baseline)}`);
  for (const [x, value] of [[275, baseline], [353, baseline + 500], [431, baseline + 1000]]) {
    spike(svg, x, -47, value);
    svg.append("text").attr("x", x).attr("y", -30).attr("text-anchor", "middle")
      .attr("font-size", 11).text(money(value));
  }
  svg.append("text").attr("x", 275).attr("y", -14).attr("text-anchor", "middle")
    .attr("font-size", 11).text("baseline");
}
