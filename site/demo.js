// Condensed replay of the recorded two-call escape example. No candidate executes in the browser.
(() => {
  const terminal = document.querySelector(".terminal");
  if (!terminal) return;
  const buttons = [...terminal.querySelectorAll("button[data-scene]")];
  const panels = [...terminal.querySelectorAll("section[data-scene]")];
  function show(id) {
    for (const panel of panels) panel.hidden = panel.dataset.scene !== id;
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.scene === id));
  }
  for (const button of buttons) {
    button.addEventListener("click", () => show(button.dataset.scene));
    button.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      const step = event.key === "ArrowLeft" ? -1 : 1;
      const next = buttons[(buttons.indexOf(button) + step + buttons.length) % buttons.length];
      next.focus();
      show(next.dataset.scene);
    });
  }
})();
