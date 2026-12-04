import { cleanedCsv, number } from "./shared.js";

let geography;

export function loadMap(d3) {
  geography ??= cleanedCsv(d3, "Q4/q4-map-geography.csv", row => ({
    ...row, x: number(row.x), y: -number(row.y),
  })).catch(error => {
    geography = undefined;
    throw error;
  });
  return geography;
}

export function drawMapBase(svg, d3, geography) {
  svg.attr("viewBox", "-5 -693 689 705");
  svg.append("rect").attr("x", -5).attr("y", -693).attr("width", 689).attr("height", 705)
    .attr("fill", "var(--map-water)");
  const polygon = d3.line().x(point => point.x).y(point => point.y).curve(d3.curveLinearClosed);
  for (const region of ["main", "inset"]) {
    if (region === "inset") {
      svg.append("rect").attr("x", 479).attr("y", -195).attr("width", 189).attr("height", 185)
        .attr("fill", "var(--panel)").attr("stroke", "var(--map-border)");
    }
    const land = geography.filter(point => point.layer === "land" && point.window === region);
    const polygons = d3.groups(land, point => point.polygon_id, point => point.ring_id);
    svg.append("g").selectAll("path").data(polygons).join("path")
      .attr("d", ([, rings]) => rings.map(([, points]) => polygon(points)).join(""))
      .attr("fill-rule", "evenodd").attr("fill", "var(--map-land)").attr("stroke", "var(--map-border)");
  }
  svg.append("text").attr("x", 491).attr("y", -178).attr("font-size", 12).text("Thunder Bay inset");
  return d3.index(geography.filter(point => point.layer === "city"), point => point.cma);
}
