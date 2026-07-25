const loginView = document.getElementById("login-view");
const dashboard = document.getElementById("dashboard");
const loginForm = document.getElementById("login-form");
const loginError = document.getElementById("login-error");
const logoutBtn = document.getElementById("logout-btn");
const who = document.getElementById("who");
const cvStatus = document.getElementById("cv-status");
const cvForm = document.getElementById("cv-form");
const cvMsg = document.getElementById("cv-msg");
const certForm = document.getElementById("cert-form");
const certList = document.getElementById("cert-list");
const certMsg = document.getElementById("cert-msg");
const certId = document.getElementById("cert-id");
const certTitle = document.getElementById("cert-title");
const certMeta = document.getElementById("cert-meta");
const certPdf = document.getElementById("cert-pdf");
const certPreview = document.getElementById("cert-preview");
const certSubmit = document.getElementById("cert-submit");
const certCancel = document.getElementById("cert-cancel");
const analyticsList = document.getElementById("analytics-list");
const downloadList = document.getElementById("download-list");
const refreshAnalyticsBtn = document.getElementById("refresh-analytics");
const statVisits = document.getElementById("stat-visits");
const statDownloads = document.getElementById("stat-downloads");
const statUnique = document.getElementById("stat-unique");

async function api(url, options = {}) {
  const res = await fetch(url, { credentials: "include", ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

function showMsg(el, text, ok = true) {
  el.hidden = false;
  el.textContent = text;
  el.className = `msg ${ok ? "ok" : "bad"}`;
}

function setAuthed(user) {
  loginView.hidden = true;
  dashboard.hidden = false;
  who.textContent = user || "admin";
}

function setLoggedOut() {
  loginView.hidden = false;
  dashboard.hidden = true;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(str) {
  return escapeHtml(str).replaceAll("'", "&#39;");
}

async function refreshAnalytics() {
  const data = await api("/api/analytics");
  const totals = data.totals || {};
  statVisits.textContent = String(totals.visits ?? 0);
  statDownloads.textContent = String(totals.downloads ?? 0);
  statUnique.textContent = String(totals.uniqueVisitors ?? 0);
  if (downloadList) downloadList.hidden = true;

  const recent = data.recent || [];
  if (!analyticsList) return;
  if (!recent.length) {
    analyticsList.innerHTML = `<p class="muted">No visits yet. Open the portfolio, then click Refresh activity.</p>`;
    return;
  }

  analyticsList.innerHTML = recent
    .map((e) => {
      const isDownload = e.type === "cv_download";
      const label = isDownload ? "CV download" : e.isAdmin ? "Your visit" : "Visit";
      const badgeClass = isDownload ? "download" : "visit";
      const when = new Date(e.at).toLocaleString();
      const who = e.name || e.who || (e.isAdmin ? "You (admin test)" : "Anonymous visitor");
      const details = [
        e.email || null,
        e.company || null,
        e.location || "Unknown location",
        `${e.device || "Device"} · ${e.browser || "Browser"}`,
        `From ${e.referrerHost || "Direct"}`,
      ]
        .filter(Boolean)
        .join(" · ");
      return `
      <article class="activity-item">
        <span class="activity-badge ${badgeClass}">${label}</span>
        <div>
          <h3>${escapeHtml(who)}</h3>
          <p>${escapeHtml(details)}</p>
        </div>
        <span class="activity-time">${escapeHtml(when)}</span>
      </article>`;
    })
    .join("");
}

async function refreshContent() {
  const content = await api("/api/content");

  if (content.cv) {
    cvStatus.innerHTML = `
      Current CV:
      <a href="${content.cv.url}" target="_blank" rel="noopener">${escapeHtml(content.cv.originalName || content.cv.filename)}</a>
      <br /><small>Updated ${new Date(content.cv.updatedAt).toLocaleString()}</small>
    `;
  } else {
    cvStatus.textContent = "No CV uploaded yet.";
  }

  const certs = content.certifications || [];
  if (!certs.length) {
    certList.innerHTML = `<p class="muted">No certifications yet. Add a PDF above.</p>`;
    return;
  }

  certList.innerHTML = certs
    .map((c) => {
      const thumb = c.previewUrl
        ? `<img src="${escapeHtml(c.previewUrl)}" alt="" />`
        : `<div class="pdf-thumb">PDF</div>`;
      return `
      <article class="cert-item" data-id="${escapeHtml(c.id)}">
        ${thumb}
        <div>
          <h3>${escapeHtml(c.title)}</h3>
          <p>${escapeHtml(c.meta || "")}</p>
          <p><a href="${escapeHtml(c.pdfUrl || "#")}" target="_blank" rel="noopener">Open PDF</a> · ${escapeHtml(c.pdfName || "certificate.pdf")}</p>
        </div>
        <div class="cert-actions">
          <button type="button" class="btn ghost" data-edit='${escapeAttr(JSON.stringify(c))}'>Edit</button>
          <button type="button" class="btn danger" data-delete="${escapeHtml(c.id)}">Delete</button>
        </div>
      </article>`;
    })
    .join("");
}

function resetCertForm() {
  certForm.reset();
  certId.value = "";
  certSubmit.textContent = "Add certification";
  certCancel.hidden = true;
  certPdf.required = true;
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.hidden = true;
  const form = new FormData(loginForm);
  try {
    const data = await api("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: form.get("username"),
        password: form.get("password"),
      }),
    });
    setAuthed(data.username);
    await refreshContent();
    await refreshAnalytics();
  } catch (err) {
    loginError.hidden = false;
    loginError.textContent = err.message;
  }
});

refreshAnalyticsBtn.addEventListener("click", async () => {
  try {
    await refreshAnalytics();
  } catch (err) {
    analyticsList.innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
  }
});

logoutBtn.addEventListener("click", async () => {
  await api("/api/logout", { method: "POST" });
  setLoggedOut();
});

cvForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(cvForm);
  try {
    await api("/api/cv", { method: "POST", body: fd });
    showMsg(cvMsg, "CV uploaded successfully.");
    cvForm.reset();
    await refreshContent();
  } catch (err) {
    showMsg(cvMsg, err.message, false);
  }
});

certForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = certId.value;
  const fd = new FormData();
  fd.append("title", certTitle.value.trim());
  fd.append("meta", certMeta.value.trim());
  if (certPdf.files[0]) fd.append("pdf", certPdf.files[0]);
  if (certPreview.files[0]) fd.append("preview", certPreview.files[0]);

  try {
    if (id) {
      await api(`/api/certifications/${id}`, { method: "PUT", body: fd });
      showMsg(certMsg, "Certification updated.");
    } else {
      if (!certPdf.files[0]) throw new Error("Certificate PDF is required");
      await api("/api/certifications", { method: "POST", body: fd });
      showMsg(certMsg, "Certification added.");
    }
    resetCertForm();
    await refreshContent();
  } catch (err) {
    showMsg(certMsg, err.message, false);
  }
});

certCancel.addEventListener("click", () => {
  resetCertForm();
  certMsg.hidden = true;
});

certList.addEventListener("click", async (e) => {
  const editBtn = e.target.closest("[data-edit]");
  const deleteBtn = e.target.closest("[data-delete]");

  if (editBtn) {
    const cert = JSON.parse(editBtn.getAttribute("data-edit"));
    certId.value = cert.id;
    certTitle.value = cert.title || "";
    certMeta.value = cert.meta || "";
    certPdf.required = false;
    certSubmit.textContent = "Save changes";
    certCancel.hidden = false;
    certTitle.focus();
    return;
  }

  if (deleteBtn) {
    const id = deleteBtn.getAttribute("data-delete");
    if (!confirm("Delete this certification?")) return;
    try {
      await api(`/api/certifications/${id}`, { method: "DELETE" });
      showMsg(certMsg, "Certification deleted.");
      resetCertForm();
      await refreshContent();
    } catch (err) {
      showMsg(certMsg, err.message, false);
    }
  }
});

(async () => {
  try {
    const me = await api("/api/me");
    if (me.authenticated) {
      setAuthed(me.username);
      await refreshContent();
      await refreshAnalytics();
    } else {
      setLoggedOut();
    }
  } catch {
    setLoggedOut();
  }
})();
