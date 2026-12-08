import { cityLabel } from "../explore.js";
import { cleanedCsv, createTooltip, interactiveMark, number } from "../shared.js";

export async function renderQ2(root, d3, explore) {
  const rows = await cleanedCsv(d3, "Q2/q2_original_benefit_vs_rent_2006_2025.csv", row => {
    if (row.household_type !== "Single" || row.bedroom_type !== "1 Bedroom") return null;
    return {
      city: row.cma,
      year: Number(row.year),
      program: row.program,
      share: number(row.rent_burden_pct),
      rent: number(row.median_rent),
      benefit: number(row.monthly_benefit),
      gap: number(row.monthly_rent_gap),
      reliability: row.reliability,
      rateStatus: row.source_status,
    };
  });

  const programs = d3.group(rows.sort((a, b) => a.year - b.year), row => row.program, row => row.city);
  const svg = d3.select(root.querySelector("#q2-trends"));
  const tooltip = createTooltip(root);
  const comparisonSelect = root.querySelector("#q2-comparison");
  const programSelect = root.querySelector("#q2-program");
  const yearNote = root.querySelector("#q2-year-note");
  const benchmarkNote = root.querySelector("#q2-benchmark-note");
  const primaryLegend = root.querySelector(".q2-primary");
  const comparisonLegend = root.querySelector(".q2-comparison");
  const cities = [...programs.get("OW").keys()];
  comparisonSelect.replaceChildren(...cities.map(city => new Option(cityLabel(city), city)));
  let previousCity = explore.state.city;
  comparisonSelect.value = previousCity === "Ottawa" ? "Toronto" : "Ottawa";

  const percent = d3.format(".1f");
  const money = d3.format("$,.2f");
  const available = (value, format) => Number.isFinite(value) ? format(value) : "Unavailable";
  const left = 70;
  const right = 830;
  const top = 22;
  const bottom = 305;
  const affordabilityBenchmark = 30;
  const x = d3.scaleLinear().domain(d3.extent(rows, row => row.year)).range([left, right]);
  const y = d3.scaleLinear().range([bottom, top]);
  const line = d3.line().defined(row => Number.isFinite(row.share))
    .x(row => x(row.year)).y(row => y(row.share));

  function draw() {
    const { city, program, rentYear: year } = explore.state;
    const isOdsp = program === "ODSP";
    benchmarkNote.hidden = !isOdsp;
    svg.attr("aria-describedby", isOdsp ? benchmarkNote.id : null);
    if (comparisonSelect.value === city) comparisonSelect.value = previousCity;
    previousCity = city;
    for (const option of comparisonSelect.options) option.disabled = option.value === city;

    const comparisonCity = comparisonSelect.value;
    const place = cityLabel(city);
    const comparisonPlace = cityLabel(comparisonCity);
    const programLabel = programSelect.selectedOptions[0].textContent;
    primaryLegend.textContent = place;
    comparisonLegend.textContent = comparisonPlace;

    const byCity = programs.get(program);
    const selected = [
      { rows: byCity.get(city), city, color: "var(--accent)", dash: null },
      { rows: byCity.get(comparisonCity), city: comparisonCity, color: "var(--couples)", dash: "7 4" },
    ];
    const context = [...byCity].filter(([name]) => name !== city && name !== comparisonCity)
      .map(([name, records]) => ({ rows: records, city: name, color: "var(--comparison-light)", muted: true }));
    const byYear = d3.group(selected.flatMap(trend => trend.rows), row => row.year);
    const years = d3.sort(byYear.keys());
    const [firstYear, lastYear] = x.domain();
    const reference = byYear.get(Number(year));
    yearNote.textContent = reference
      ? `The vertical guide marks ${year}.`
      : `No data for the ${year} reference year. Figure 2 covers ${firstYear}–${lastYear}.`;
    svg.attr("aria-label", `Rent as a share of ${programLabel} benefits in ${place} and ${comparisonPlace}. ${yearNote.textContent}`);

    const [min, max] = d3.extent([...byCity.values()].flat(), row => row.share);
    const padding = Math.max((max - min) * 0.1, 2);
    const lowerBound = isOdsp ? Math.min(min, affordabilityBenchmark) : min;
    y.domain([Math.max(0, lowerBound - padding), max + padding]).nice(6);
    const [low, high] = y.domain();
    const benchmarks = [affordabilityBenchmark, 100].filter(value => value >= low && value <= high);

    tooltip.hide();
    svg.selectAll("*").remove();
    if (isOdsp) {
      svg.append("rect").attr("x", left).attr("y", top).attr("width", x(2014.5) - left)
        .attr("height", bottom - top).attr("fill", "var(--recession)");
      svg.append("text").attr("x", left + 9).attr("y", top + 18)
        .attr("font-size", 13).text("2006–2014 rates pending verification");
    }

    svg.append("g").attr("class", "q2-axis q2-grid").attr("transform", `translate(${left},0)`)
      .call(d3.axisLeft(y).ticks(6).tickSize(left - right).tickFormat(value => `${value}%`));
    svg.append("g").attr("class", "q2-axis").attr("transform", `translate(0,${bottom})`)
      .call(d3.axisBottom(x).tickValues([2006, 2010, 2015, 2020, 2025]).tickFormat(d3.format("d")));
    svg.append("text").attr("class", "axis-title").attr("x", (left + right) / 2).attr("y", 349)
      .attr("text-anchor", "middle").text("Year");
    svg.append("text").attr("class", "axis-title")
      .attr("transform", `translate(14,${(top + bottom) / 2}) rotate(-90)`)
      .attr("text-anchor", "middle").text("Rent as a share of benefits (%)");

    svg.selectAll(".q2-benchmark").data(benchmarks).join("line").attr("class", "q2-benchmark")
      .attr("x1", left).attr("x2", right).attr("y1", value => y(value)).attr("y2", value => y(value))
      .attr("stroke", "var(--threshold)").attr("stroke-dasharray", "5 4");
    if (isOdsp) {
      svg.append("text").attr("x", left + 9).attr("y", y(affordabilityBenchmark) - 7)
        .attr("fill", "var(--threshold)").attr("font-size", 13).text("30% affordability reference");
    }

    if (reference) {
      svg.append("line").attr("class", "year-guide").attr("x1", x(Number(year)))
        .attr("x2", x(Number(year))).attr("y1", top).attr("y2", bottom);
    }

    function details(records) {
      if (!records) return [`${place} and ${comparisonPlace} · ${programLabel}`, [yearNote.textContent]];
      return [`${records[0].year} · ${programLabel}`, records.flatMap(row => [
        `${cityLabel(row.city)} · Rent / benefit: ${available(row.share, value => `${percent(value)}%`)}`,
        `Median rent: ${available(row.rent, money)} · Benefit: ${available(row.benefit, money)}`,
        `Rent minus benefit: ${available(row.gap, money)}`,
        `CMHC reliability: ${row.reliability} · Benefit rate: ${row.rateStatus}`,
      ])];
    }

    function pointerYear(event) {
      const [position] = d3.pointer(event, svg.node());
      return years[d3.bisectCenter(years, x.invert(position))];
    }

    function showComparison(event) {
      tooltip.show(event, ...details(byYear.get(pointerYear(event))));
    }

    const hitArea = svg.append("rect").datum(reference ?? null)
      .attr("x", left).attr("y", top).attr("width", right - left).attr("height", bottom - top)
      .attr("fill", "transparent").attr("aria-label", records => details(records).flat().join(". "));
    interactiveMark(hitArea, tooltip, details);
    hitArea.on("pointerenter pointermove click", showComparison);

    for (const trend of [...context, ...selected]) {
      const path = line(trend.rows);
      svg.append("path").attr("class", "q2-series").attr("data-city", trend.city)
        .classed("q2-context-series", !!trend.muted)
        .attr("d", path).attr("fill", "none").attr("pointer-events", "none").attr("stroke", trend.color)
        .attr("stroke-width", trend.muted ? 1.25 : 2.75)
        .attr("stroke-dasharray", trend.dash ?? null);
      const trace = svg.append("path").attr("class", "q2-trace").classed("q2-context-trace", !!trend.muted)
        .attr("data-city", trend.city).attr("d", path).attr("fill", "none")
        .attr("stroke", "transparent").attr("stroke-width", trend.muted ? 8 : 10)
        .on("pointerleave", tooltip.hide);
      if (trend.muted) {
        trace.on("pointerenter pointermove", event => {
          const hoveredYear = pointerYear(event);
          const row = trend.rows.find(record => record.year === hoveredYear);
          tooltip.show(event, ...details([row]));
        }).on("click", () => explore.selectCity(trend.city));
      } else {
        trace.on("pointerenter pointermove click", showComparison);
        const point = trend.rows.find(row => row.year === Number(year));
        if (point && Number.isFinite(point.share)) {
          svg.append("circle").attr("cx", x(point.year)).attr("cy", y(point.share))
            .attr("r", 4.5).attr("fill", trend.color).attr("stroke", "var(--background)")
            .attr("pointer-events", "none");
        }
      }
    }
  }

  comparisonSelect.addEventListener("change", draw);
  explore.subscribe(["city", "program", "rentYear"], draw);
}
