<div align="center">


<br/>

<img src="public/logo.png" alt="adu logo" width="96" />

### 🎵 *Your space for music.* 🎵

A little space for music 🌙 Discover your next favourite 💜, follow the lyrics 📝, watch the video 🎬, and keep a feeling 💫
**🔓 No account. No login. Just music. 🎶**

<br/>

[![React](https://img.shields.io/badge/⚛️_React-19-61DAFB?style=for-the-badge&labelColor=20232a)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/🟦_TypeScript-5.9-3178C6?style=for-the-badge&labelColor=1b1f2a)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/⚡_Vite-7-FFC517?style=for-the-badge&labelColor=646CFF)](https://vite.dev)
[![Tailwind](https://img.shields.io/badge/🌊_Tailwind-4-38BDF8?style=for-the-badge&labelColor=0f172a)](https://tailwindcss.com)
[![Supabase](https://img.shields.io/badge/🟢_Supabase-Postgres-3ECF8E?style=for-the-badge&labelColor=111827)](https://supabase.com)
[![Vercel](https://img.shields.io/badge/▲_Vercel-Deploy-ffffff?style=for-the-badge&labelColor=000000)](https://vercel.com)
[![License](https://img.shields.io/badge/📜_License-GPL--3.0-c1a4ed?style=for-the-badge&labelColor=2b1d44)](LICENSE)

<br/>

<img src="public/group.png" alt="adu artwork" width="860" />

</div>

<br/>

---

## ✨ What is adu?

> 🎧 **adu** is a calm, modern music player for the browser 🌌
> It blends 🎵 full songs, 🎬 music videos and 📝 synced lyrics into one quiet, dark-themed space,
> and it remembers what you love 💜, **without ever asking you to sign up** 🙅‍♀️

<p align="center">
  <img src="https://img.shields.io/badge/🌙_Dark_first-0b0b0d?style=flat-square" />
  <img src="https://img.shields.io/badge/💜_Lilac_accents-c1a4ed?style=flat-square" />
  <img src="https://img.shields.io/badge/🔓_No_login-22c55e?style=flat-square" />
  <img src="https://img.shields.io/badge/📱_Responsive-f97316?style=flat-square" />
  <img src="https://img.shields.io/badge/♿_Accessible-0ea5e9?style=flat-square" />
</p>

---

## 🎧 Features

<table>
<tr>
<td width="50%" valign="top">

### 🔍 Find your sound
🎵 Search millions of tracks
🌅 **Discover something new** feed refreshes every day
🎹 Pick a sound that feels like home

### 🎶 Mixes made for you
🔥 **Quick mixes** from what you like
☀️ **Your daily** rotation
🎲 Shuffle and repeat, your way

### 📝 Lyrics that follow along
⏱️ **Lyrics timing** control
🎚️ **Song time offset** for perfect sync
🫶 Lyrics pane right beside the song

</td>
<td width="50%" valign="top">

### 🎬 Music video, on demand
📺 Switch between official video versions
🌈 **Ambient mode** glows from the artwork
✂️ Auto-remove black bars & side borders

### 📚 Playlists with personality
🗂️ Create and edit playlists
🖼️ Pick or trim a cover
💖 **Liked songs** and 🕘 **History** always close

### ⚙️ Settings that feel like yours
🌐 Music language
🎚️ Quality and crossfade
▶️ Video autoplay and ⏭️ skip intro
🔄 Reset anytime

</td>
</tr>
</table>

---

## 🖼️ The Experience

| 🧩 Feature | 🌟 What you get |
| :--- | :--- |
| 🎛️ **Now Playing** | Full-screen player with artwork 🖼️, lyrics 📝, queue 📋 and volume 🔊 |
| 🏠 **Studio** | Discovery and library home with recommendations 🎯 and recent plays 🕘 |
| 💡 **Ambient mode** | A soft glow 🌈 borrowed from the current track's artwork |
| ⌨️ **Keyboard friendly** | Play, skip, seek, shuffle and repeat, all labelled for screen readers ♿ |
| 🌍 **Multi-language** | Switch music language and keep the same feeling 💫 |

---

## 🧱 Tech Stack

<table>
<tr>
<td align="center">⚛️<br/><b>React 19</b><br/><sub>UI</sub></td>
<td align="center">🟦<br/><b>TypeScript 5.9</b><br/><sub>Types</sub></td>
<td align="center">🛣️<br/><b>React Router 7</b><br/><sub>Routing</sub></td>
<td align="center">🎞️<br/><b>Framer Motion</b><br/><sub>Motion</sub></td>
</tr>
<tr>
<td align="center">🌟<br/><b>GSAP</b><br/><sub>Animation</sub></td>
<td align="center">🌊<br/><b>Tailwind 4</b><br/><sub>Styling</sub></td>
<td align="center">🎨<br/><b>Custom CSS</b><br/><sub>Themes</sub></td>
<td align="center">✒️<br/><b>Allura</b><br/><sub>Wordmark font</sub></td>
</tr>
<tr>
<td align="center">⚡<br/><b>Vite 7</b><br/><sub>Build</sub></td>
<td align="center">▲<br/><b>Vercel</b><br/><sub>Serverless API</sub></td>
<td align="center">🟢<br/><b>Supabase</b><br/><sub>Postgres</sub></td>
<td align="center">📺<br/><b>youtubei.js</b><br/><sub>Music source</sub></td>
</tr>
</table>

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U(["🎧 Listener browser"]) -->|"React app"| FE["⚛️ Vite + React UI"]
    FE -->|"/api/* + X-Listener-Id"| API[("▲ Vercel Serverless API")]
    API --> CAT["🔍 catalog · feed · video · stream · lyrics"]
    API --> LIB["💖 library · playlists"]
    CAT --> YT["📺 Music sources via youtubei.js"]
    CAT --> DB[("🟢 Supabase")]
    LIB --> DB
    DB --- T1["🎵 lf_tracks"]
    DB --- T2["🙋 lf_listeners"]
    DB --- T3["🗂️ lf_playlists"]
    DB --- T4["💾 lf_media"]
    DB --- T5["📰 lf_feed_cache"]

    classDef user fill:#22c55e,stroke:#166534,color:#052e16
    classDef front fill:#38bdf8,stroke:#0369a1,color:#082f49
    classDef api fill:#c1a4ed,stroke:#6d28d9,color:#2e1065
    classDef db fill:#3ecf8e,stroke:#047857,color:#022c22
    classDef src fill:#f97316,stroke:#9a3412,color:#431407
    class U user
    class FE front
    class API,CAT,LIB api
    class DB,T1,T2,T3,T4,T5 db
    class YT src
```

> 🔐 Each browser gets a private **listener ID** 🪪 stored in `localStorage` (`lf-visitor`).
> The API uses it as the only key for likes, history, settings and playlists. That's how adu works with **no account** 🙌

---

## 🚀 Getting Started

### 📋 Prerequisites

- 🟩 **Node.js** 20 or newer
- 📦 **npm** (the repo ships a `package-lock.json`)
- 🟢 A **Supabase** project (for the catalog, library and playlists)

### 1️⃣ Clone and install

```bash
git clone https://github.com/Adarshukumar/adu-music.git
cd adu-music
npm install
```

### 2️⃣ Configure environment variables 🔑

Create a `.env.local` file in the project root:

```bash
# 🟢 Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# ⏰ Optional: wake a paused Supabase project automatically
FULLSTACK_PROJECT_REF=your-project-ref
FULLSTACK_RESTORE_API_URL=https://your-restore-endpoint
```

> ⚠️🔐 **Never commit** `SUPABASE_SERVICE_ROLE_KEY`. It bypasses row-level security and must only live on the server (Vercel project settings or `.env.local`).

### 3️⃣ Run it 🏃

```bash
npm run dev
```

Open the URL Vite prints (usually 🌐 `http://localhost:5173`).

### 🧰 Scripts

| ⚡ Command | 🎯 What it does |
| :--- | :--- |
| `npm run dev` | 🔥 Start the Vite dev server with hot reload |
| `npm run build` | 🏗️ Type-check with `tsc -b`, then create a production build |
| `npm run preview` | 👀 Serve the production build locally |
| `npm run lint` | 🧹 Run ESLint across the project |

---

## 🗄️ Database

### First-time Supabase setup

A fresh Supabase project needs its tables and starter catalog before the API can serve music. In Supabase, open **SQL Editor → New query**, paste the complete contents of [`supabase/setup.sql`](supabase/setup.sql), and run it. The script is safe to rerun and creates the five `lf_` tables, enables row-level security, and seeds 33 starter tracks plus five editorial playlists.

Then add these values to Vercel under **adu-music → Settings → Environment Variables** for the environments you deploy (Production and Preview):

- `NEXT_PUBLIC_SUPABASE_URL` — Supabase Project URL.
- `SUPABASE_SERVICE_ROLE_KEY` — the server-side service-role/secret key. Keep it only in Vercel; never commit it or expose it in browser code.

After changing Vercel variables, trigger a new deployment so the functions pick them up. Verify the database/API at `/api/diagnostics`; the catalog endpoint is `/api/catalog?cached=1&all=1`.

adu uses five tables, all prefixed with `lf_`.

| 🗃️ Table | 💡 Purpose |
| :--- | :--- |
| 🎵 `lf_tracks` | Catalog of tracks (title, artist, language, artwork, video ID) |
| 🙋 `lf_listeners` | Per-listener likes, recent plays and settings, keyed by listener ID |
| 🗂️ `lf_playlists` | User-created playlists, including covers and track lists |
| 💾 `lf_media` | Cached stream and media metadata so repeat plays are fast ⚡ |
| 📰 `lf_feed_cache` | Cached discovery feed results per language |

---

## 🔌 API Reference

All routes live under `/api` and return JSON 🧾. Requests that touch personal data must send the `X-Listener-Id` header (a UUID 🪪).

| 🛣️ Route | 🔧 Method | 📝 Description |
| :--- | :---: | :--- |
| `/api/catalog` | `GET` | 🔍 Search and browse tracks, filtered by language |
| `/api/feed` | `GET` | 🌅 Discovery feed of tracks and playlists |
| `/api/video` | `GET` | 🎬 Find official music video versions for a track |
| `/api/stream` | `GET` | 🔊 Stream audio with range support |
| `/api/lyrics` | `GET` | 📝 Fetch synced or plain lyrics |
| `/api/library` | `GET` · `POST` | 💖 Read or update likes, recent plays and settings |
| `/api/playlists` | `GET` · `POST` · `PUT` · `DELETE` | 🗂️ Manage playlists and covers |
| `/api/diagnostics` | `GET` | 🩺 Health check for catalog, cache and music backend |
| `/api/db-wake` | internal | ⏰ Wakes a paused Supabase project |

---

## 📁 Project Structure

```text
📦 adu-music/
├── 🔌 api/                  # Vercel serverless functions
│   ├── 🧰 _lib/             # Shared helpers (identity, innertube, media, catalog store)
│   ├── catalog.js  feed.js  video.js  stream.js  lyrics.js
│   ├── library.js  playlists.js  diagnostics.js
│   └── db-client.js  db-wake.js
├── 🖼️ public/               # Static assets, fonts, licenses, favicon
├── ✨ src/
│   ├── 🧩 components/       # Studio, FullTrackPlayer, TrackExperience, lyrics & video UI
│   ├── 🛠️ lib/              # media helpers, artwork upgrades, flock core
│   ├── 🚪 App.tsx           # App shell, playback state and routing
│   └── 🎨 *.css             # Themes: base, studio, player, layout-refresh, preferences
├── ▲ vercel.json            # Vercel deployment config
└── ⚡ vite.config.ts
```

---

## ☁️ Deploy

adu is built for **Vercel** ▲. The frontend is served statically, and every file in `api/` becomes a serverless function.

1. 📤 Push the repo to GitHub
2. 🔗 Import it into Vercel. The framework preset is **Vite**
3. 🔑 Add `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` under **Settings → Environment Variables**
4. 🚀 Deploy. Every push to `main` redeploys automatically

---

## 🎨 Design

| 🎨 Colour | 🔖 Hex | 🪄 Used for |
| :---: | :--- | :--- |
| <img src="https://img.shields.io/badge/-%20-0b0b0d?style=flat-square" /> | `#0b0b0d` | 🌑 Base background |
| <img src="https://img.shields.io/badge/-%20-c1a4ed?style=flat-square" /> | `#c1a4ed` | 💜 Primary accent |
| <img src="https://img.shields.io/badge/-%20-b48ad5?style=flat-square" /> | `#b48ad5` | 🪻 Secondary accent |
| <img src="https://img.shields.io/badge/-%20-f1eaf7?style=flat-square" /> | `#f1eaf7` | 🤍 Text and wordmark |

- 🔤 **Type:** Allura script for the *adu* wordmark, with a modern sans for everything else ✍️
- 🎞️ **Motion:** a skippable opening animation, smooth transitions and an ambient glow that follows the music 🌠
- 🫶 **Tone:** quiet, personal and warm. The copy is short, and the app never pushes you to sign in 🌙

---

## 🤝 Contributing

Contributions, bug reports and ideas are welcome! 🙌

1. 🍴 Fork the repo
2. 🌿 Create a branch: `git checkout -b feature/your-idea`
3. 💬 Commit your changes: `git commit -m "✨ Add your idea"`
4. 🚀 Push and open a Pull Request

Please run `npm run lint` and `npm run build` before opening a PR 🧪

---

## 📜 License

Released under the **GNU General Public License v3.0** ⚖️. See [`LICENSE`](LICENSE) for details.
Third-party font licences are in [`public/licenses/`](public/licenses) 🔤

---

<div align="center">

<img src="https://readme-typing-svg.demolab.com?font=Allura&size=34&duration=3000&pause=800&color=C1A4ED&center=true&vCenter=true&width=600&lines=Stay+for+the+feeling+%F0%9F%8E%B6;Made+with+%F0%9F%92%9C+by+Adarshukumar" alt="typing footer" />

**Made with 🎵 💜 by [Adarshukumar](https://github.com/Adarshukumar)**

⭐ *If adu made you smile, drop a star!* ⭐

</div>
