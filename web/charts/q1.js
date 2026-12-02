import { cleanedCsv, number } from "../shared.js";

const families = {
  Single: { label: "Single adults", color: "var(--single-adults)" },
  "Single parent": { label: "Single parents", color: "var(--single-parents)" },
  Couple: { label: "Couples", color: "var(--couples)" },
};

const periods = [
  ["2008-10-01", "2010-01-01", "Recession", "var(--recession)"],
  ["2020-03-01", "2021-12-01", "Pandemic benefits", "var(--pandemic)"],
];

export async function renderQ1(root, d3) {

  const parseDate = d3.utcParse("%Y-%m-%d");
  const rows = await cleanedCsv(d3, "Q1/provincial_family_long.csv", row => ({
    program: row.program,
    family: row.family_type,
    date: parseDate(row.date),
    dateKey: row.date,
    share: number(row.share_pct),
  }));

  const x = d3.scaleUtc().domain(d3.extent(rows, row => row.date)).range([52, 411]);
  const y = d3.scaleLinear().domain([0, 100]).range([252, 25]);
  const line = d3.line().defined(row => Number.isFinite(row.share))
    .x(row => x(row.date)).y(row => y(row.share));
  const signed = d3.format("+.1f");
  for (const program of ["OW", "ODSP"]) {
    const svg = d3.select(root.querySelector(`#q1-${program.toLowerCase()}`));

    if (program === "OW") {
      for (const [start, end, name, fill] of periods) {
        const left = x(parseDate(start));
        const right = x(parseDate(end));
        svg.append("rect").attr("x", left).attr("y", y(100))
          .attr("width", right - left).attr("height", y(0) - y(100)).attr("fill", fill);
        svg.append("text").attr("x", (left + right) / 2).attr("y", 17)
          .attr("text-anchor", "middle").attr("font-size", 11).text(name);
      }
    }

    svg.append("g").attr("transform", "translate(52,0)")
      .call(d3.axisLeft(y).ticks(5).tickSize(-359).tickFormat(value => `${value}%`))
      .call(axis => axis.selectAll(".tick line").attr("stroke", "var(--line)"));
    svg.append("g").attr("transform", `translate(0,${y(0)})`)
      .call(d3.axisBottom(x).ticks(d3.utcYear.every(5)).tickFormat(d3.utcFormat("%Y")));

    const series = d3.group(rows.filter(row => row.program === program), row => row.family);
    for (const [family, { label: name, color }] of Object.entries(families)) {
      const points = series.get(family).sort((a, b) => a.date - b.date);
      const start = points.find(row => row.dateKey === "2003-09-01").share;
      const end = points.find(row => row.dateKey === "2025-09-01").share;
      const change = end - start;
      const latest = points.at(-1).share;
      const labelShare = program === "ODSP" ? ({ Couple: 18, "Single parent": 8 })[family] ?? latest : latest;

      svg.append("path").datum(points).attr("d", line).attr("fill", "none")
        .attr("stroke", color).attr("stroke-width", family === "Single" ? 3 : 2);
      const annotation = svg.append("text").attr("x", 422).attr("y", y(labelShare) - 3)
        .attr("fill", color).attr("font-size", 12);
      annotation.append("tspan").text(name);
      annotation.append("tspan").attr("x", 422).attr("dy", "1.2em")
        .text(`${signed(change)} pp (${signed(100 * change / start)}%)`);
    }
  }
}
