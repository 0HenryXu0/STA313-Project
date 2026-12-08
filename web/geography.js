import { cityLabel } from "./explore.js";
import { cleanedCsv, number } from "./shared.js";

let geography;

export function loadMap(d3) {
  geography ??= cleanedCsv(d3, "Q4/q4-map-geography.csv?v=2", row => ({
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
  const land = geography.filter(point => point.layer === "land");
  for (const region of ["main", "inset"]) {
    if (region === "inset") {
      svg.append("rect").attr("x", 479).attr("y", -195).attr("width", 189).attr("height", 185)
        .attr("fill", "var(--panel)").attr("stroke", "var(--map-border)");
    }
    drawLand(svg, land.filter(point => point.window === region));
  }
  svg.append("text").attr("x", 491).attr("y", -178).attr("font-size", 12).text("Thunder Bay inset");
  const [southwest, northeast] = geography.filter(point => point.layer === "extent");
  const thunderBay = geography.find(point => point.layer === "locator");
  const outline = land.filter(point => point.window === "overview");
  if (southwest && northeast && thunderBay && outline.length) {
    drawOverview(svg, southwest, northeast, thunderBay, outline, drawLand);
  }
  return d3.index(geography.filter(point => point.layer === "city"), point => point.cma);

  function drawLand(panel, points) {
    const polygons = d3.groups(points, point => point.polygon_id, point => point.ring_id);
    panel.append("g").selectAll("path").data(polygons).join("path")
      .attr("d", ([, rings]) => rings.map(([, points]) => polygon(points)).join(""))
      .attr("fill-rule", "evenodd").attr("fill", "var(--map-land)").attr("stroke", "var(--map-boundary)");
  }
}

function drawOverview(svg, southwest, northeast, thunderBay, outline, drawLand) {
  const overview = svg.append("g").attr("class", "ontario-overview").attr("role", "img")
    .attr("aria-label", "Ontario overview. Thunder Bay is northwest of the area shown on the main map.");
  overview.append("rect").attr("x", 479).attr("y", -685).attr("width", 189).attr("height", 88)
    .attr("fill", "var(--background)").attr("stroke", "var(--map-border)");
  drawLand(overview, outline);
  overview.append("rect").attr("x", southwest.x).attr("y", northeast.y)
    .attr("width", northeast.x - southwest.x).attr("height", southwest.y - northeast.y)
    .attr("fill", "none").attr("stroke", "var(--comparison)").attr("stroke-dasharray", "3 2");
  overview.append("circle").attr("cx", thunderBay.x).attr("cy", thunderBay.y)
    .attr("r", 3.5).attr("fill", "var(--accent)").attr("stroke", "var(--background)");
  overview.append("text").attr("x", 577).attr("y", -664).attr("font-size", 11)
    .attr("font-weight", 700).text("Ontario overview");
  overview.append("circle").attr("cx", 582).attr("cy", -644).attr("r", 3.5).attr("fill", "var(--accent)");
  overview.append("text").attr("x", 592).attr("y", -640).attr("font-size", 11).text("Thunder Bay");
  overview.append("rect").attr("x", 577).attr("y", -629).attr("width", 10).attr("height", 8)
    .attr("fill", "none").attr("stroke", "var(--comparison)").attr("stroke-dasharray", "3 2");
  overview.append("text").attr("x", 592).attr("y", -621).attr("font-size", 11).text("Main map area");
}

const labelPositions = {
  Windsor: [94, 49, "start"], London: [155, 216, "end"], Brantford: [241, 198, "end"],
  Hamilton: [294, 209, "start"], "St. Catharines-Niagara": [368, 198, "start"],
  "Kitchener-Cambridge-Waterloo": [219, 287, "end"], Guelph: [233, 330, "end"],
  Toronto: [320, 416, "middle"], Oshawa: [383, 310, "start"], Barrie: [260, 431, "end"],
  Peterborough: [411, 437, "start"], Kingston: [520, 491, "end"],
  Ottawa: [574, 570, "start"], "Greater Sudbury": [174, 628, "start"],
};

export function drawMapSpike(mark, x, y, height, className) {
  const tip = y - height;
  mark.append("rect").attr("class", className).attr("x", x - 3.2).attr("y", tip)
    .attr("width", 6.4).attr("height", height);
  mark.append("line").attr("x1", x - 4.7).attr("x2", x + 4.7)
    .attr("y1", y).attr("y2", y).attr("stroke", "var(--comparison)");
  return tip;
}

export function drawMapCityLabel(mark, city, x, y, tip, { insetText, suffix = "", position = labelPositions[city] }) {
  if (city === "Thunder Bay") {
    return mark.append("text").attr("x", x + 15).attr("y", (y + tip) / 2).attr("font-size", 11)
      .text(insetText);
  }

  const [labelX, northLabel, anchor] = position;
  const labelY = -northLabel;
  mark.append("line").attr("x1", x).attr("y1", labelY < y ? tip : y)
    .attr("x2", labelX).attr("y2", labelY).attr("stroke", "var(--comparison)");
  const splitLabel = city === "Kitchener-Cambridge-Waterloo";
  const name = splitLabel ? "Kitchener–Cambridge" : cityLabel(city);
  const label = mark.append("text").attr("x", labelX).attr("y", labelY - 3)
    .attr("text-anchor", anchor).attr("font-size", 11).text(name + suffix);
  if (splitLabel) {
    label.append("tspan").attr("x", labelX).attr("dy", "1.2em").text("Waterloo");
  }
  return label;
}
