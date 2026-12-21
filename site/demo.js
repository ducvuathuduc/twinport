// Keep a static frame available for readers who prefer reduced motion.
(() => {
  const image = document.querySelector(".recording img");
  const button = document.querySelector(".recording button");
  if (!image || !button) return;
  const movie = image.src;
  const still = movie.replace(/\.gif$/, ".png");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  function setPlaying(playing) {
    image.src = playing ? movie : still;
    button.textContent = playing ? "Pause" : "Replay";
    button.setAttribute("aria-label", button.textContent + " recording");
  }
  if (reduced.matches) setPlaying(false);
  button.hidden = false;
  button.addEventListener("click", () => setPlaying(image.src !== movie));
  reduced.addEventListener("change", () => setPlaying(!reduced.matches));
})();
