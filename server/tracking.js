const fs = require("fs");
const path = require("path");
const https = require("https");
const http = require("http");

const MAX_EVENTS = 500;
const DEDUPE_MS = 30 * 60 * 1000; // 30 minutes between visit notifications per visitor

function createTracker({ eventsFile }) {
  function readEvents() {
    if (!fs.existsSync(eventsFile)) {
      return { events: [] };
    }
    try {
      return JSON.parse(fs.readFileSync(eventsFile, "utf8"));
    } catch {
      return { events: [] };
    }
  }

  function writeEvents(data) {
    fs.writeFileSync(eventsFile, JSON.stringify(data, null, 2));
  }

  function getClientIp(req) {
    const forwarded = req.headers["x-forwarded-for"];
    if (forwarded) {
      return String(forwarded).split(",")[0].trim();
    }
    return (
      req.headers["x-real-ip"] ||
      req.socket?.remoteAddress ||
      req.ip ||
      ""
    ).replace(/^::ffff:/, "");
  }

  function isBot(userAgent) {
    return /bot|crawler|spider|preview|slurp|bingpreview|facebookexternalhit|whatsapp|telegram|discordbot|linkedinbot|embedly|quora|pinterest|redditbot|applebot|yandex|baidu|semrush|ahrefs|petalbot|bytespider/i.test(
      userAgent || ""
    );
  }

  function parseDevice(userAgent) {
    const ua = userAgent || "";
    const mobile = /Mobile|Android|iPhone|iPad|iPod/i.test(ua);
    let browser = "Browser";
    if (/Edg\//i.test(ua)) browser = "Edge";
    else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Chrome";
    else if (/Firefox\//i.test(ua)) browser = "Firefox";
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
    else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = "Opera";
    return { device: mobile ? "Mobile" : "Desktop", browser };
  }

  function fetchJson(url, timeoutMs = 4000) {
    return new Promise((resolve) => {
      const lib = url.startsWith("https") ? https : http;
      const req = lib.get(url, { timeout: timeoutMs }, (res) => {
        let body = "";
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            resolve(null);
          }
        });
      });
      req.on("error", () => resolve(null));
      req.on("timeout", () => {
        req.destroy();
        resolve(null);
      });
    });
  }

  function postJson(url, payload) {
    return new Promise((resolve) => {
      try {
        const data = JSON.stringify(payload);
        const parsed = new URL(url);
        const lib = parsed.protocol === "https:" ? https : http;
        const req = lib.request(
          {
            hostname: parsed.hostname,
            port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
            path: parsed.pathname + parsed.search,
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Content-Length": Buffer.byteLength(data),
            },
            timeout: 5000,
          },
          (res) => {
            res.on("data", () => {});
            res.on("end", () => resolve(res.statusCode >= 200 && res.statusCode < 300));
          }
        );
        req.on("error", () => resolve(false));
        req.on("timeout", () => {
          req.destroy();
          resolve(false);
        });
        req.write(data);
        req.end();
      } catch {
        resolve(false);
      }
    });
  }

  async function lookupLocation(ip) {
    if (!ip || ip === "127.0.0.1" || ip === "::1" || ip.startsWith("192.168.") || ip.startsWith("10.")) {
      return { city: "Local", country: "Development", region: "" };
    }
    const data = await fetchJson(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city`);
    if (!data || data.status !== "success") {
      return { city: "Unknown", country: "Unknown", region: "" };
    }
    return {
      city: data.city || "Unknown",
      region: data.regionName || "",
      country: data.country || "Unknown",
    };
  }

  function formatLocation(loc) {
    return [loc.city, loc.region, loc.country].filter(Boolean).join(", ");
  }

  function shouldNotify(events, visitorKey, type) {
    const now = Date.now();
    return !events.some((e) => {
      if (e.visitorKey !== visitorKey || e.type !== type) return false;
      return now - new Date(e.at).getTime() < DEDUPE_MS;
    });
  }

  function whoLabel(event) {
    if (event.name) {
      const bits = [event.name];
      if (event.company) bits.push(event.company);
      return bits.join(" · ");
    }
    return "Unknown visitor";
  }

  async function sendDiscord(webhookUrl, event) {
    const isVisit = event.type === "page_view";
    const who = whoLabel(event);
    const title = isVisit
      ? `${who} opened your portfolio`
      : `${who} downloaded your CV`;
    const emoji = isVisit ? "👀" : "📄";
    const color = isVisit ? 0x0f766e : 0xb45309;
    const location = formatLocation(event.location);
    const from = event.referrerHost || "Direct / unknown";
    const fields = [
      { name: "Who", value: who, inline: false },
    ];
    if (event.email) fields.push({ name: "Email", value: event.email, inline: true });
    if (event.company) fields.push({ name: "Company / role", value: event.company, inline: true });
    fields.push(
      { name: "Location", value: location || "Unknown", inline: true },
      { name: "Device", value: `${event.device} · ${event.browser}`, inline: true },
      { name: "Came from", value: from, inline: false },
      { name: "Time", value: new Date(event.at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" }), inline: false }
    );

    return postJson(webhookUrl, {
      content: `${emoji} **${title}**`,
      embeds: [{ color, fields }],
    });
  }

  async function sendEmail(event) {
    const apiKey = process.env.RESEND_API_KEY;
    const to = process.env.NOTIFY_EMAIL;
    const from = process.env.NOTIFY_FROM_EMAIL || "Portfolio <onboarding@resend.dev>";
    if (!apiKey || !to) return false;

    const isVisit = event.type === "page_view";
    const who = whoLabel(event);
    const title = isVisit
      ? `${who} opened your portfolio`
      : `${who} downloaded your CV`;
    const location = formatLocation(event.location);
    const fromHost = event.referrerHost || "Direct / unknown";
    const html = `
      <h2>${title}</h2>
      <p><strong>Who:</strong> ${who}</p>
      ${event.email ? `<p><strong>Email:</strong> ${event.email}</p>` : ""}
      ${event.company ? `<p><strong>Company / role:</strong> ${event.company}</p>` : ""}
      <p><strong>Location:</strong> ${location}</p>
      <p><strong>Device:</strong> ${event.device} · ${event.browser}</p>
      <p><strong>Came from:</strong> ${fromHost}</p>
      <p><strong>Time:</strong> ${new Date(event.at).toLocaleString("en-LK", { timeZone: "Asia/Colombo" })}</p>
    `;

    return new Promise((resolve) => {
      const data = JSON.stringify({
        from,
        to: [to],
        subject: title,
        html,
      });
      const req = https.request(
        {
          hostname: "api.resend.com",
          path: "/emails",
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(data),
          },
          timeout: 5000,
        },
        (res) => {
          res.on("data", () => {});
          res.on("end", () => resolve(res.statusCode >= 200 && res.statusCode < 300));
        }
      );
      req.on("error", () => resolve(false));
      req.on("timeout", () => {
        req.destroy();
        resolve(false);
      });
      req.write(data);
      req.end();
    });
  }

  async function notify(event) {
    const webhook =
      process.env.DISCORD_WEBHOOK_URL ||
      process.env.NOTIFY_WEBHOOK_URL ||
      "";

    const jobs = [];
    if (webhook) jobs.push(sendDiscord(webhook, event));
    if (process.env.RESEND_API_KEY && process.env.NOTIFY_EMAIL) {
      jobs.push(sendEmail(event));
    }
    if (!jobs.length) return;
    await Promise.allSettled(jobs);
  }

  function parseReferrerHost(referrer) {
    if (!referrer) return "";
    try {
      return new URL(referrer).hostname.replace(/^www\./, "");
    } catch {
      return String(referrer).slice(0, 80);
    }
  }

  async function track(req, body = {}) {
    const type = body.type === "cv_download" ? "cv_download" : "page_view";
    const userAgent = String(req.headers["user-agent"] || "");
    if (isBot(userAgent)) {
      return { ok: true, skipped: "bot" };
    }

    const isAdmin = Boolean(req.session && req.session.authenticated);
    const ip = getClientIp(req);
    const visitorKey = String(body.visitorId || ip || "anonymous").slice(0, 80);
    const { device, browser } = parseDevice(userAgent);
    const referrer = String(body.referrer || req.headers.referer || "").slice(0, 500);
    const location = await lookupLocation(ip);
    const name = String(body.name || "").trim().slice(0, 120);
    const email = String(body.email || "").trim().slice(0, 160);
    const company = String(body.company || "").trim().slice(0, 160);

    const event = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      at: new Date().toISOString(),
      visitorKey,
      ip: ip || "unknown",
      name: name || "",
      email: email || "",
      company: company || "",
      isAdmin,
      location,
      device,
      browser,
      referrer,
      referrerHost: parseReferrerHost(referrer),
      path: String(body.path || "/").slice(0, 200),
    };

    const data = readEvents();
    // Always record. Skip phone/email alerts for your own admin session.
    // Always notify for identified CV downloads; dedupe anonymous page views.
    const notifyNow =
      !isAdmin &&
      (type === "cv_download" || shouldNotify(data.events, visitorKey, type));
    data.events.unshift(event);
    data.events = data.events.slice(0, MAX_EVENTS);
    writeEvents(data);

    console.log(
      `[track] ${type}${isAdmin ? " (admin)" : ""} from ${event.ip} · ${event.name || "anonymous"} · ${formatLocation(location)}`
    );

    if (notifyNow) {
      // Fire-and-forget so the visitor is not delayed
      notify(event).catch(() => {});
    }

    return { ok: true, notified: notifyNow, recorded: true };
  }

  function getAnalytics() {
    const data = readEvents();
    const events = data.events || [];
    const visits = events.filter((e) => e.type === "page_view").length;
    const downloads = events.filter((e) => e.type === "cv_download").length;
    const uniqueVisitors = new Set(events.map((e) => e.visitorKey)).size;
    const identified = events.filter((e) => e.name || e.email).length;

    return {
      totals: { visits, downloads, uniqueVisitors, identified, events: events.length },
      recent: events.slice(0, 50).map((e) => ({
        id: e.id,
        type: e.type,
        at: e.at,
        name: e.name || "",
        email: e.email || "",
        company: e.company || "",
        who: e.name || (e.isAdmin ? "You (admin test)" : "Anonymous visitor"),
        isAdmin: Boolean(e.isAdmin),
        location: formatLocation(e.location),
        device: e.device,
        browser: e.browser,
        referrerHost: e.referrerHost || "Direct",
        path: e.path,
      })),
      downloads: events
        .filter((e) => e.type === "cv_download")
        .slice(0, 50)
        .map((e) => ({
          id: e.id,
          at: e.at,
          name: e.name || "Unknown",
          email: e.email || "",
          company: e.company || "",
          location: formatLocation(e.location),
          device: e.device,
          browser: e.browser,
          referrerHost: e.referrerHost || "Direct",
        })),
    };
  }

  return { track, getAnalytics };
}

module.exports = { createTracker };
