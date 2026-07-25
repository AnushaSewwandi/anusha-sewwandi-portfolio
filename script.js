(() => {
  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  const nav = document.querySelector(".nav");
  const toggle = document.querySelector(".nav-toggle");
  const menu = document.getElementById("menu");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  window.addEventListener(
    "scroll",
    () => nav?.classList.toggle("scrolled", window.scrollY > 12),
    { passive: true }
  );

  if (toggle && menu) {
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!open));
      toggle.setAttribute("aria-label", open ? "Open menu" : "Close menu");
      menu.classList.toggle("open", !open);
    });

    menu.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Open menu");
        menu.classList.remove("open");
      });
    });
  }

  const formatStat = (el, value) => {
    const suffix = el.dataset.suffix || "";
    const decimals = Number(el.dataset.decimals || 0);
    return `${decimals > 0 ? value.toFixed(decimals) : Math.round(value).toLocaleString()}${suffix}`;
  };

  const resetCount = (el) => {
    if (el._countRaf) {
      cancelAnimationFrame(el._countRaf);
      el._countRaf = 0;
    }
    el.textContent = formatStat(el, 0);
  };

  const animateCount = (el) => {
    const target = Number(el.dataset.count || 0);

    if (el._countRaf) {
      cancelAnimationFrame(el._countRaf);
      el._countRaf = 0;
    }

    if (reduceMotion) {
      el.textContent = formatStat(el, target);
      return;
    }

    const start = performance.now();
    const tick = (now) => {
      const t = Math.min((now - start) / 1200, 1);
      el.textContent = formatStat(el, target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) el._countRaf = requestAnimationFrame(tick);
      else el._countRaf = 0;
    };
    el._countRaf = requestAnimationFrame(tick);
  };

  // Hero stats: count up every time they enter view
  const heroStats = document.querySelectorAll(".hero .stat-num");
  const metrics = document.querySelector(".hero .metrics");
  if (heroStats.length) {
    if ("IntersectionObserver" in window && metrics) {
      const statsObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            const stats = entry.target.querySelectorAll(".stat-num");
            if (entry.isIntersecting) stats.forEach(animateCount);
            else stats.forEach(resetCount);
          });
        },
        { threshold: 0.35 }
      );
      statsObserver.observe(metrics);
    } else {
      heroStats.forEach(animateCount);
    }
  }

  const observeReveals = () => {
    document.querySelectorAll(".reveal").forEach((el) => {
      el.classList.add("visible");
    });
  };

  /* Side dots */
  const sectionTargets = [
    document.getElementById("top"),
    ...document.querySelectorAll("main .section"),
  ].filter(Boolean);
  const dots = document.querySelectorAll(".section-dots a");

  const setActiveDot = (id) => {
    dots.forEach((dot) => {
      const active = dot.dataset.section === id;
      dot.classList.toggle("active", active);
      if (active) dot.setAttribute("aria-current", "true");
      else dot.removeAttribute("aria-current");
    });
  };

  if ("IntersectionObserver" in window && sectionTargets.length) {
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActiveDot(entry.target.id || "top");
        });
      },
      { threshold: 0.35, rootMargin: "-12% 0px -35% 0px" }
    );
    sectionTargets.forEach((section) => sectionObserver.observe(section));
  }

  setActiveDot("top");

  /* Lightbox */
  const lightbox = document.getElementById("lightbox");
  const image = document.getElementById("lightbox-image");
  const pdfFrame = document.getElementById("lightbox-pdf");
  const title = document.getElementById("lightbox-title");
  const meta = document.getElementById("lightbox-meta");
  let lastFocus = null;

  const closeLightbox = () => {
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    document.body.style.overflow = "";
    if (pdfFrame) {
      pdfFrame.src = "about:blank";
      pdfFrame.hidden = true;
    }
    if (image) {
      image.src = "";
      image.hidden = true;
    }
    lastFocus?.focus();
  };

  const openLightbox = (card) => {
    if (!lightbox) return;
    lastFocus = card;
    const pdfUrl = card.dataset.pdf || "";
    const previewUrl = card.dataset.preview || "";

    if (title) title.textContent = card.dataset.title || "";
    if (meta) meta.textContent = card.dataset.meta || "";

    // Preview only — no download / open-in-new-tab controls
    if (pdfUrl && pdfFrame) {
      pdfFrame.hidden = false;
      if (image) image.hidden = true;
      pdfFrame.src = `${pdfUrl}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`;
    } else if (previewUrl && image) {
      image.hidden = false;
      if (pdfFrame) pdfFrame.hidden = true;
      image.src = previewUrl;
      image.alt = `Preview: ${card.dataset.title || "Certificate"}`;
    }

    lightbox.hidden = false;
    document.body.style.overflow = "hidden";
    lightbox.querySelector(".lightbox-close")?.focus();
  };

  const bindCertClicks = () => {
    document.querySelectorAll(".cert").forEach((card) => {
      card.addEventListener("click", () => openLightbox(card));
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openLightbox(card);
        }
      });
    });
  };

  lightbox?.querySelectorAll("[data-close]").forEach((el) => {
    el.addEventListener("click", closeLightbox);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeLightbox();
  });

  const escapeHtml = (str) =>
    String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");

  const applyContent = (content) => {
    if (content.cv?.url) {
      document.querySelectorAll(".js-cv-link").forEach((a) => {
        a.href = content.cv.url;
        a.setAttribute("download", content.cv.originalName || "CV.pdf");
      });
    }

    const list = document.getElementById("cert-list-public");
    if (!list) return;

    const certs = content.certifications || [];
    if (!certs.length) {
      list.innerHTML = `<p class="section-lead">Certifications will appear here soon.</p>`;
      return;
    }

    list.innerHTML = certs
      .map((c, i) => {
        const pdfUrl = c.pdfUrl || "";
        const titleText = escapeHtml(c.title || "Certificate");
        const metaText = escapeHtml(c.meta || "");
        return `
        <article class="cert glass reveal${i ? ` delay-${Math.min(i, 3)}` : ""}"
          role="button" tabindex="0"
          data-pdf="${escapeHtml(pdfUrl)}"
          data-preview="${escapeHtml(c.previewUrl || "")}"
          data-title="${titleText}"
          data-meta="${metaText}"
          aria-label="Preview certificate: ${titleText}">
          <h3>${titleText}</h3>
          ${metaText ? `<p>${metaText}</p>` : ""}
          <span class="cert-link">Preview</span>
        </article>`;
      })
      .join("");

    bindCertClicks();
    observeReveals();
  };

  observeReveals();

  /* Visitor + CV download tracking (no popup — download stays one click) */
  const getVisitorId = () => {
    try {
      let id = sessionStorage.getItem("visitorId");
      if (!id) {
        id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
        sessionStorage.setItem("visitorId", id);
      }
      return id;
    } catch {
      return `anon-${Date.now().toString(36)}`;
    }
  };

  const trackEvent = (type) => {
    const payload = JSON.stringify({
      type,
      visitorId: getVisitorId(),
      path: window.location.pathname + window.location.search,
      referrer: document.referrer || "",
    });
    try {
      if (navigator.sendBeacon) {
        const blob = new Blob([payload], { type: "application/json" });
        navigator.sendBeacon("/api/track", blob);
        return;
      }
    } catch (_) {}
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  };

  // One page-view ping per browser tab session
  try {
    if (!sessionStorage.getItem("visitTracked")) {
      sessionStorage.setItem("visitTracked", "1");
      trackEvent("page_view");
    }
  } catch {
    trackEvent("page_view");
  }

  document.addEventListener("click", (e) => {
    const link = e.target.closest(".js-cv-link");
    if (link) trackEvent("cv_download");
  });

  fetch("/api/content")
    .then((r) => r.json())
    .then(applyContent)
    .catch(() => {
      const list = document.getElementById("cert-list-public");
      if (list && !list.children.length) {
        list.innerHTML = `<p class="section-lead">Start the server with <code>npm start</code> to load certifications.</p>`;
      }
    });
})();
