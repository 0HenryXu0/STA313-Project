import { cleanedCsv, number } from "../shared.js";

export async function renderQ2(root, d3) {
  const rows = await cleanedCsv(d3, "Q2/q2_original_benefit_vs_rent_2006_2025.csv", row => {
    if (row.household_type !== "Single" || row.bedroom_type !== "1 Bedroom") return null;
    return {
      city: row.cma,
      year: Number(row.year),
      program: row.program,
      share: number(row.rent_burden_pct),
      rent: number(row.median_rent),
      benefit: number(row.monthly_benefit),
    };
  });

  const programs = d3.group(rows, row => row.program, row => row.city);
  const cities = Array.from(new Set(rows.map(row => row.city))).sort(d3.ascending);
  const select = d3.select(root.querySelector("#q2-city"));
  select.selectAll("option").data(cities).join("option").text(city => city);
  select.property("value", "Toronto");

  const svg = d3.select(root.querySelector("#q2-trends"));
  const percent = value => `${d3.format(".0f")(value)}%`;
  const money = d3.format("$,.2f");
  const x = d3.scaleLinear().domain([2006, 2027.5]).range([55, 875]);
  const y = d3.scaleLinear().domain([0, 260]).range([195, 0]);
  const line = d3.line().defined(row => Number.isFinite(row.share))
    .x(row => x(row.year)).y(row => y(row.share));

  function draw() {
    const city = select.property("value");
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
      for (const name of [...cities.filter(name => name !== city), city]) {
        const selected = name === city;
        const series = byCity.get(name);
        plot.append("path").datum(series).attr("d", line)
          .attr("fill", "none").attr("stroke", selected ? "var(--accent)" : "var(--comparison-light)")
          .attr("stroke-width", selected ? 3 : 1.25);
      }

      const latest = byCity.get(city).find(row => row.year === 2025 && Number.isFinite(row.share));
      if (latest) {
        plot.append("circle").attr("cx", x(latest.year)).attr("cy", y(latest.share))
          .attr("r", 5).attr("fill", "var(--accent)").attr("tabindex", 0)
          .append("title").text(`${city} · ${latest.year} · ${program}
Median rent: ${money(latest.rent)}
Monthly benefit: ${money(latest.benefit)}
Rent / benefit: ${percent(latest.share)}`);
        plot.append("text").attr("x", x(latest.year) + 9).attr("y", y(latest.share))
          .attr("dy", ".35em").attr("fill", "var(--accent)").attr("font-weight", 600)
          .text(percent(latest.share));
      }
    }
    svg.append("text").attr("x", (x(2006) + x(2025)) / 2).attr("y", 507)
      .attr("text-anchor", "middle").text("Year");
  }

  select.on("change", draw);
  draw();
}
