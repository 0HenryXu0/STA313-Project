import { cityLabel } from "../explore.js";
import { cleanedCsv, createTooltip, interactiveMark, number } from "../shared.js";

const families = {
  single: { label: "Single adults", color: "var(--single-adults)" },
  single_parent: { label: "Single parents", color: "var(--single-parents)" },
  couple: { label: "Couples", color: "var(--couples)" },
};

const periods = [
  ["2008-10-01", "2010-01-01", "Recession", "var(--recession)"],
  ["2020-03-01", "2021-12-01", "Pandemic benefits", "var(--pandemic)"],
];

export async function renderQ1(root, d3, explore) {
  const parseDate = d3.utcParse("%Y-%m-%d");
  const dateLabel = d3.utcFormat("%B %Y");
  const formatCount = d3.format(",.0f");
  const signedCount = d3.format("+,.0f");
  const signed = d3.format("+.1f");
  const percent = d3.format(".1f");
  const tooltip = createTooltip(root);
  const buttons = [...root.querySelectorAll("[data-measure]")];

  function parseRow(row) {
    const city = row.cma?.replaceAll("--", "-");
    return {
      city: city === "Ottawa-Gatineau" ? "Ottawa" : city ?? "",
      program: row.program,
      family: row.family_type.toLowerCase().replace(" ", "_"),
      date: parseDate(row.date),
      dateKey: row.date,
      count: number(row.family_cases),
      share: number(row.share_pct),
    };
  }

  const [province, metros] = await Promise.all([
    cleanedCsv(d3, "Q1/provincial_family_long.csv", parseRow),
    cleanedCsv(d3, "Q1/cma_family_long.csv", parseRow),
  ]);
  const byArea = d3.group([...province, ...metros], row => row.city, row => row.program);
  const x = d3.scaleUtc().domain(d3.extent(province, row => row.date)).range([60, 406]);
  const nearestQuarter = d3.bisector(row => row.date).center;
  let measure = "count";

  function draw() {
    tooltip.hide();
    const { area, year } = explore.state;
    const place = area ? cityLabel(area) : "Ontario";
    const isShare = measure === "share";
    const years = area ? "2003–2025" : "2003–2026";
    root.querySelector("#q1-description").textContent =
      `${isShare ? "Share of quarterly cases" : "Quarterly cases"} by family type in ${place}, ${years}. End labels compare September 2003 with September 2025.`;
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.measure === measure));
    }

    for (const [program, rows] of byArea.get(area)) {
      const svg = d3.select(root.querySelector(`#q1-${program.toLowerCase()}`));
      svg.selectAll("*").remove();
      svg.attr("aria-label", `${program} ${isShare ? "shares" : "case counts"} by family type in ${place}`);
      const y = d3.scaleLinear().domain([0, isShare ? 100 : d3.max(rows, row => row.count)])
        .nice(5).range([252, 26]);
      const line = d3.line().defined(row => Number.isFinite(row[measure]))
        .x(row => x(row.date)).y(row => y(row[measure]));

      if (program === "OW") {
        for (const [start, end, name, fill] of periods) {
          const left = x(parseDate(start));
          const right = x(parseDate(end));
          svg.append("rect").attr("x", left).attr("y", 26)
            .attr("width", right - left).attr("height", 226).attr("fill", fill);
          svg.append("text").attr("x", (left + right) / 2).attr("y", 17)
            .attr("text-anchor", "middle").attr("font-size", 11).text(name);
        }
      }

      svg.append("g").attr("transform", "translate(60,0)")
        .call(d3.axisLeft(y).ticks(5).tickSize(-346).tickFormat(isShare ? value => `${value}%` : formatCount))
        .call(axis => axis.selectAll(".tick line").attr("stroke", "var(--line)"));
      svg.append("g").attr("transform", "translate(0,252)")
        .call(d3.axisBottom(x).ticks(d3.utcYear.every(5)).tickFormat(d3.utcFormat("%Y")));

      const quarters = d3.groups(rows, row => row.dateKey).map(([key, records]) => ({
        key, date: records[0].date, records,
      })).sort((a, b) => a.date - b.date);
      const inYear = quarters.filter(quarter => quarter.key.startsWith(year));
      const reference = inYear.find(quarter => quarter.key.endsWith("09-01")) ?? inYear.at(-1);
      if (reference) {
        svg.append("line").attr("class", "year-guide")
          .attr("x1", x(reference.date)).attr("x2", x(reference.date)).attr("y1", 26).attr("y2", 252);
      }

      const series = d3.group(rows, row => row.family);
      const annotations = [];
      for (const [family, { label, color }] of Object.entries(families)) {
        const points = series.get(family).sort((a, b) => a.date - b.date);
        const start = points.find(row => row.dateKey === "2003-09-01")[measure];
        const end = points.find(row => row.dateKey === "2025-09-01")[measure];
        const change = end - start;
        const latest = points.findLast(row => Number.isFinite(row[measure]))[measure];

        svg.append("path").datum(points).attr("d", line).attr("fill", "none")
          .attr("stroke", color).attr("stroke-width", family === "single" ? 3 : 2);
        const delta = isShare ? `${signed(change)} pp` : signedCount(change);
        annotations.push({ label, color, y: y(latest) - 3, change: `${delta} (${signed(100 * change / start)}%)` });
      }

      annotations.sort((a, b) => a.y - b.y);
      let labelY = 238;
      for (const item of annotations.reverse()) {
        labelY = Math.min(item.y, labelY);
        const annotation = svg.append("text").attr("x", 418).attr("y", labelY)
          .attr("fill", item.color).attr("font-size", 12);
        annotation.append("tspan").text(item.label);
        annotation.append("tspan").attr("x", 418).attr("dy", "1.2em").text(item.change);
        labelY -= 29;
      }

      if (reference) {
        svg.append("g").selectAll("circle").data(reference.records.filter(row => Number.isFinite(row[measure])))
          .join("circle").attr("cx", x(reference.date)).attr("cy", row => y(row[measure]))
          .attr("r", 3.5).attr("fill", row => families[row.family].color).attr("stroke", "var(--background)");
      }

      function details(quarter) {
        return [`${place} · ${program} · ${dateLabel(quarter.date)}`, quarter.records.map(row =>
          `${families[row.family].label}: ${formatCount(row.count)} cases (${percent(row.share)}%)`)];
      }

      const hitArea = svg.append("rect").datum(reference ?? quarters.at(-1))
        .attr("x", 60).attr("y", 26).attr("width", 346).attr("height", 226).attr("fill", "transparent")
        .attr("aria-label", quarter => details(quarter).flat().join(". "));
      interactiveMark(hitArea, tooltip, details);
      hitArea.on("pointerenter pointermove click", event => {
        const [position] = d3.pointer(event, svg.node());
        const quarter = quarters[nearestQuarter(quarters, x.invert(position))];
        tooltip.show(event, ...details(quarter));
      });
    }
  }

  for (const button of buttons) {
    button.addEventListener("click", () => {
      measure = button.dataset.measure;
      draw();
    });
  }
  explore.subscribe(["area", "year"], draw);
}
