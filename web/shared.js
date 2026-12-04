export function cleanedCsv(d3, path, convert) {
  return d3.csv(new URL(`../datasets/cleaned/${path}`, import.meta.url), convert);
}

export function number(value) {
  return value == null || value.trim() === "" ? NaN : Number(value);
}

export function createTooltip(root) {
  const element = document.createElement("div");
  element.className = "chart-tooltip";
  element.id = `${root.id}-tooltip`;
  element.setAttribute("role", "tooltip");
  element.hidden = true;
  root.append(element);
  let trigger;

  function hide() {
    element.hidden = true;
    trigger?.removeAttribute("aria-describedby");
    trigger = undefined;
  }

  function show(event, heading, lines) {
    if (trigger !== event.currentTarget) {
      hide();
      trigger = event.currentTarget;
      trigger.setAttribute("aria-describedby", element.id);
    }
    const title = document.createElement("strong");
    title.textContent = heading;
    element.replaceChildren(title, ...lines.map(line => {
      const detail = document.createElement("div");
      const parts = line.split(" · ");
      for (const [index, part] of parts.entries()) {
        if (index) detail.append(" · ");
        const field = part.match(/^([^:]+:)( )(.*)$/) ??
          part.match(/^(Rent|Benefit)( )(\$.*)$/);
        if (!field) {
          const rate = part.match(/^([+−-]?\d+(?:\.\d+)?%)(.*)$/);
          if (rate) {
            const value = document.createElement("b");
            value.textContent = rate[1];
            detail.append(value, rate[2]);
          } else if (index === 0 && parts.length > 1) {
            const label = document.createElement("strong");
            label.textContent = part;
            detail.append(label);
          } else {
            detail.append(part);
          }
          continue;
        }
        const [, labelText, space, valueText] = field;
        const label = document.createElement("strong");
        label.textContent = labelText;
        detail.append(label, space);
        if (/^[+−-]?\$?\d/.test(valueText)) {
          const value = document.createElement("b");
          value.textContent = valueText;
          detail.append(value);
        } else {
          detail.append(valueText);
        }
      }
      return detail;
    }));
    element.hidden = false;

    const anchor = trigger.getBoundingClientRect();
    const x = event.clientX || anchor.right;
    const y = event.clientY || anchor.top;
    const { width, height } = element.getBoundingClientRect();
    element.style.left = `${Math.max(8, Math.min(x + 13, window.innerWidth - width - 8))}px`;
    const above = y - height - 13;
    const top = y + height + 21 > window.innerHeight && above >= 8 ? above : y + 13;
    element.style.top = `${Math.max(8, Math.min(top, window.innerHeight - height - 8))}px`;
  }

  window.addEventListener("scroll", hide, { capture: true, passive: true });
  return { show, hide };
}

export function interactiveMark(selection, tooltip, details, activate) {
  function show(event, datum) {
    tooltip.show(event, ...details(datum));
  }

  selection.classed("interactive-mark", true)
    .attr("tabindex", 0).attr("role", activate ? "button" : "img")
    .on("pointerenter pointermove focus", show)
    .on("pointerleave blur", tooltip.hide)
    .on("click", (event, datum) => {
      activate?.(datum);
      show(event, datum);
    })
    .on("keydown", (event, datum) => {
      if (event.key === "Escape") tooltip.hide();
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activate?.(datum);
        show(event, datum);
      }
    });
}
