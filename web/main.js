import { renderQ1 } from "./charts/q1.js";
import { renderQ2 } from "./charts/q2.js";
import { renderQ3 } from "./charts/q3.js";
import { renderQ4 } from "./charts/q4.js";
import { createExplore } from "./explore.js";

const explore = createExplore(document);

const charts = [
  ["q1", renderQ1],
  ["q2", renderQ2],
  ["q3", renderQ3],
  ["q4", renderQ4],
];

for (const [id, render] of charts) {
  const root = document.querySelector(`#${id}`);
  Promise.resolve().then(() => render(root, window.d3, explore)).catch(error => {
    console.error(error);
    root.querySelector(".chart-error").hidden = false;
  });
}
