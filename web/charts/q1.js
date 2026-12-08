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

const comparison = ["2003-09-01", "2025-09-01"];

export async function renderQ1(root, d3, explore) {
  const parseDate = d3.utcParse("%Y-%m-%d");
  const dateLabel = d3.utcFormat("%B %Y");
  const formatCount = d3.format(",.0f");
  const signedCount = d3.format("+,.0f");
  const signed = d3.format("+.1f");
  const percent = d3.format(".1f");
  const tooltip = createTooltip(root);
  const buttons = [...root.querySelectorAll("[data-measure]")];
  const description = root.querySelector("#q1-description");
  const monthSelect = root.querySelector("#q1-month");
  const monthName = month => monthSelect.querySelector(`option[value="${month}"]`).textContent;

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
  const left = 68, right = 406;
  const x = d3.scaleUtc().domain(d3.extent(province, row => row.date)).range([left, right]);
  const nearestQuarter = d3.bisector(row => row.date).center;
  let measure = "count";

  function draw() {
    tooltip.hide();
    const { area, year } = explore.state;
    const place = area ? cityLabel(area) : "Ontario";
    const isShare = measure === "share";
    const month = monthSelect.value;
    const measureLabel = isShare ? "Share of social assistance cases" : "Social assistance case counts";
    const programs = byArea.get(area);
    description.textContent = `Cases by family type, quarterly, 2003-2025. Labels show the changes from Sep 2003 to Sept 2025. The marked quarter is ${monthName(month)} ${year}. Panels have their own scales.`;
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.measure === measure));
    }

    for (const [program, rows] of programs) {
      const svg = d3.select(root.querySelector(`#q1-${program.toLowerCase()}`));
      const programName = root.querySelector(`#q1-${program.toLowerCase()}-title`).textContent;
      svg.selectAll("*").remove();
      const y = d3.scaleLinear().domain([0, isShare ? 100 : d3.max(rows, row => row.count)])
        .nice(5).range([252, 26]);
      const line = d3.line().defined(row => Number.isFinite(row[measure]))
        .x(row => x(row.date)).y(row => y(row[measure]));

      for (const [start, end, name, fill] of periods) {
        const left = x(parseDate(start));
        const right = x(parseDate(end));
        svg.append("rect").attr("x", left).attr("y", 26)
          .attr("width", right - left).attr("height", 226).attr("fill", fill);
        svg.append("text").attr("x", (left + right) / 2).attr("y", 17)
          .attr("text-anchor", "middle").attr("font-size", 11).text(name);
      }

      svg.append("g").attr("transform", `translate(${left},0)`)
        .call(d3.axisLeft(y).ticks(5).tickSize(left - right).tickFormat(isShare ? value => `${value}%` : formatCount))
        .call(axis => axis.selectAll(".tick line").attr("stroke", "var(--line)"));
      svg.append("g").attr("transform", "translate(0,252)")
        .call(d3.axisBottom(x).ticks(d3.utcYear.every(5)).tickFormat(d3.utcFormat("%Y")));
      svg.append("text").attr("class", "axis-title").attr("x", (left + right) / 2).attr("y", 290)
        .attr("text-anchor", "middle").text("Year");
      svg.append("text").attr("class", "axis-title").attr("transform", "translate(12,139) rotate(-90)")
        .attr("text-anchor", "middle").text(isShare ? "Share of cases (%)" : "Number of cases");

      const quarters = d3.groups(rows, row => row.dateKey).map(([key, records]) => ({
        key, date: records[0].date, records,
      })).sort((a, b) => a.date - b.date);
      const inYear = quarters.filter(quarter => quarter.key.startsWith(year) &&
        quarter.records.some(row => Number.isFinite(row[measure])));
      const reference = inYear.find(quarter => quarter.key.endsWith(`-${month}-01`));
      const referenceLabel = reference ? dateLabel(reference.date) : "";
      const referenceStatus = reference
        ? `Reference quarter is ${referenceLabel}.`
        : `No data for ${monthName(month)} ${year}.`;
      svg.attr("aria-label", `${programName}. ${measureLabel} by family type in ${place}. ${referenceStatus}`);
      if (reference) {
        svg.append("line").attr("class", "year-guide")
          .attr("x1", x(reference.date)).attr("x2", x(reference.date)).attr("y1", 26).attr("y2", 252);
      }

      const series = d3.group(rows, row => row.family);
      const annotations = [];
      for (const [family, { label, color }] of Object.entries(families)) {
        const points = series.get(family).sort((a, b) => a.date - b.date);
        const [start, end] = comparison.map(key => points.find(row => row.dateKey === key)[measure]);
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
        if (!quarter) return [`${place} · ${programName}`, [referenceStatus]];
        const lines = quarter.records.filter(row => Number.isFinite(row[measure])).map(row => {
          const value = isShare ? `${percent(row.share)}%` : `${formatCount(row.count)} cases`;
          return `${families[row.family].label}: ${value}`;
        });
        return [`${place} · ${programName} · ${dateLabel(quarter.date)}`, lines];
      }

      const hitArea = svg.append("rect").datum(reference ?? null)
        .attr("x", left).attr("y", 26).attr("width", right - left).attr("height", 226).attr("fill", "transparent")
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
  monthSelect.addEventListener("change", draw);
  explore.subscribe(["area", "year"], draw);
}
