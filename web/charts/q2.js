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
  const percent = value => `${Math.round(value)}%`;
  const money = d3.format("$,.2f");
  const available = (value, format) => Number.isFinite(value) ? format(value) : "Unavailable";
  const x = d3.scaleLinear().domain([2006, 2027.5]).range([55, 875]);
  const y = d3.scaleLinear().domain([0, 260]).range([195, 0]);
  const line = d3.line().defined(row => Number.isFinite(row.share))
    .x(row => x(row.year)).y(row => y(row.share));
  const nearestYear = d3.bisector(row => row.year).center;

  function details(row) {
    if (!row) return [cityLabel(explore.state.city), [yearNote.textContent]];
    return [`${cityLabel(row.city)} · ${row.year} · ${row.program}`, [
      `Median rent: ${available(row.rent, money)}`,
      `Monthly benefit: ${available(row.benefit, money)}`,
      `Rent / benefit: ${available(row.share, percent)}`,
      `Rent minus benefit: ${available(row.gap, money)}`,
      `CMHC reliability: ${row.reliability}`,
      `Benefit rate: ${row.rateStatus}`,
    ]];
  }

  function showAtPointer(event, series) {
    const [position] = d3.pointer(event, svg.node());
    tooltip.show(event, ...details(series[nearestYear(series, x.invert(position))]));
  }

  const yearNote = root.querySelector("#q2-year-note");

  function draw() {
    const { city, year } = explore.state;
    const place = cityLabel(city);
    const hasReference = Number(year) >= 2006 && Number(year) <= 2025;
    yearNote.textContent = hasReference
      ? `Dashed vertical lines mark ${year}.`
      : `No data for the ${year} reference year. Figure 2 covers 2006–2025.`;
    svg.attr("aria-label", `Rent compared with social assistance benefits in ${place}. ${yearNote.textContent}`);
    tooltip.hide();
    svg.selectAll("*").remove();
    for (const [program, label, offset] of [
      ["OW", "Ontario Works (OW)", 35],
      ["ODSP", "Ontario Disability Support Program (ODSP)", 265],
    ]) {
      const plot = svg.append("g").attr("transform", `translate(0,${offset})`);
      plot.append("text").attr("x", x(2006)).attr("y", -12).attr("font-weight", 600).text(label);
      if (program === "ODSP") {
        plot.append("rect").attr("x", x(2006)).attr("width", x(2014.5) - x(2006))
          .attr("height", y(0)).attr("fill", "var(--recession)");
        plot.append("text").attr("x", x(2006) + 8).attr("y", 18)
          .attr("font-size", 12).text("2006–2014 rates pending verification");
      }

      for (const benchmark of [30, 100]) {
        plot.append("line").attr("x1", x(2006)).attr("x2", x(2025))
          .attr("y1", y(benchmark)).attr("y2", y(benchmark))
          .attr("stroke", "var(--muted)").attr("stroke-dasharray", benchmark === 100 ? "6 4" : "2 4");
      }

      plot.append("g").attr("transform", `translate(${x(2006)},0)`)
        .call(d3.axisLeft(y).tickValues([0, 30, 100, 150, 200, 250]).tickFormat(percent));
      if (program === "ODSP") {
        plot.append("g").attr("transform", `translate(0,${y(0)})`)
          .call(d3.axisBottom(x).tickValues([2006, 2010, 2015, 2020, 2025]).tickFormat(d3.format("d")));
      }

      const byCity = programs.get(program);
      const selectedSeries = byCity.get(city);
      const reference = selectedSeries.find(row => row.year === Number(year));
      if (reference) {
        plot.append("line").attr("class", "year-guide").attr("x1", x(reference.year))
          .attr("x2", x(reference.year)).attr("y1", 0).attr("y2", y(0));
      }

      const hitArea = plot.append("rect").datum(reference ?? null)
        .attr("x", x(2006)).attr("width", x(2025) - x(2006)).attr("height", y(0)).attr("fill", "transparent")
        .attr("aria-label", row => details(row).flat().join(". "));
      interactiveMark(hitArea, tooltip, details);
      hitArea.on("pointerenter pointermove click", event => showAtPointer(event, selectedSeries));

      for (const [name, series] of [...byCity].sort(([a], [b]) => Number(a === city) - Number(b === city))) {
        const selected = name === city;
        const trace = line(series);
        plot.append("path").attr("d", trace).attr("class", "city-line")
          .classed("city-line-selected", selected).attr("pointer-events", "none")
          .attr("fill", "none").attr("stroke", selected ? "var(--accent)" : "var(--comparison-light)")
          .attr("stroke-width", selected ? 3 : 1.25);
        plot.append("path").datum(series).attr("d", trace).attr("class", "city-trace")
          .attr("fill", "none").attr("stroke", "transparent").attr("stroke-width", 9)
          .on("pointerenter pointermove", showAtPointer).on("pointerleave", tooltip.hide)
          .on("click", () => explore.selectCity(name));
      }

      const latest = selectedSeries.at(-1);
      if (Number.isFinite(latest.share)) {
        plot.append("text").attr("x", x(latest.year) + 9).attr("y", y(latest.share))
          .attr("dy", ".35em").attr("fill", "var(--accent)").attr("font-weight", 600)
          .text(percent(latest.share));
      }
      for (const row of new Set([latest, reference])) {
        if (!row || !Number.isFinite(row.share)) continue;
        const dot = plot.append("circle").datum(row).attr("cx", x(row.year)).attr("cy", y(row.share))
          .attr("r", 4.5).attr("fill", "var(--accent)").attr("stroke", "var(--background)")
          .attr("aria-label", details(row).flat().join(". "));
        interactiveMark(dot, tooltip, details);
      }
    }
    svg.append("text").attr("x", (x(2006) + x(2025)) / 2).attr("y", 507)
      .attr("text-anchor", "middle").text("Year");
  }

  explore.subscribe(["city", "year"], draw);
}
