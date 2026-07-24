# Anusha Sewwandi — Portfolio + Admin

Portfolio website with a **login admin panel** so you can upload/change your **CV** and **certifications**.

## Start the website

```bash
cd Documents\anusha-sewwandi-portfolio
npm install
npm start
```

Then open:

- Website: http://localhost:3000
- Admin: http://localhost:3000/admin

## Admin login (default)

Set in `.env`:

- **Username:** `admin`
- **Password:** `Anusha@2026`

Change these before sharing the site publicly.

## What you can manage in Admin

1. **CV** — upload a new PDF (replaces the Download CV button file)
2. **Certifications** — add / edit / delete
   - Title
   - Details (issuer, date, etc.)
   - Preview image (PNG/JPG) — visitors only see the preview

## Important

Always run with `npm start` (not by double-clicking `index.html`), so login and uploads work.

## Host online (recommended: Render)

This site needs Node.js (admin login + CV/certificate uploads), so use a Node host — not GitHub Pages alone.

### 1. Put the project on GitHub

1. Create a new empty GitHub repository (e.g. `anusha-sewwandi-portfolio`).
2. In this folder, run:

```bash
git init
git add .
git commit -m "Initial portfolio site"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/anusha-sewwandi-portfolio.git
git push -u origin main
```

### 2. Deploy on Render

1. Go to [https://render.com](https://render.com) and sign up (GitHub login is easiest).
2. **New → Web Service** → connect your GitHub repo.
3. Settings:
   - **Build command:** `npm install`
   - **Start command:** `npm start`
4. Add environment variables:

| Key | Value |
|---|---|
| `ADMIN_USERNAME` | your admin username |
| `ADMIN_PASSWORD` | a strong password |
| `SESSION_SECRET` | a long random string |

5. Click **Create Web Service**.

Your public URL will look like: `https://anusha-sewwandi-portfolio.onrender.com`

Admin: `https://YOUR-SITE.onrender.com/admin`

### Notes

- Free Render services sleep after inactivity; the first visit can take ~30–60 seconds.
- Uploaded CV/certificates are stored on the server disk. On the free plan they can be lost after redeploys — re-upload in Admin if that happens.
- Never commit your `.env` file (it stays local / secret on the host).
