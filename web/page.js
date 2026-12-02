// Shared init for static sub-pages (docs, roadmap, changelog, token).
(function () {
  const page = document.body.dataset.page || "";
  FX.header(page); FX.footer();
  document.getElementById("motif")?.remove();
  FXA.waves(document.querySelector(".phero"));
  FXA.decode(document.querySelector(".phero h1"), 35);
  FXA.reveal();
  // Fill live numbers where a page asks for them: <span data-fx="gpus|offers|h100|updated">
  FX.load().then(({ data: D, live }) => {
    if (!D) return;
    const h = D.gpus.find((g) => g.gpu === D.headline) || D.gpus[0];
    const vals = {
      gpus: String(D.gpus.length),
      offers: D.gpus.reduce((a, g) => a + g.offers, 0).toLocaleString("en-US"),
      h100: FX.usd(h.index),
      updated: live ? new Date(D.updatedAt).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "snapshot " + D.updatedAt.slice(0, 10),
      providers: D.providers.map((p) => p.name).join(", "),
    };
    document.querySelectorAll("[data-fx]").forEach((el) => { el.textContent = vals[el.dataset.fx] ?? el.textContent; FXA.countUp(el); });
  });
})();
