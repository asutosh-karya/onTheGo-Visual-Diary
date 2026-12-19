# Keepsake — On-The-Go Visual Diary

A mobile-first, private visual memory diary built with Next.js, Tailwind CSS, Framer Motion, and MongoDB. Capture moments in under 15 seconds with Polaroid-style cards, thoughts, Google Maps locations, and 30-second song clips.

## Features

- **Fast Mobile Capture**: Snap a photo directly from your camera or gallery, jot down a thought, pick a mood, and save in seconds.
- **Polaroid Timeline & Picture Book Mode**: Browse your memories in customizable layouts (Deck Grid, Scrapbook Masonry, Journal, Contact Sheet) and open any card in a full-screen Picture Book viewer with swipe/keyboard navigation and ambient color gradients extracted from each photo.
- **30-Second Song Clips**: Search and attach 30-second song previews via a cached iTunes Search API proxy, with smooth fade-in/out playback in Picture Book mode.
- **Automatic Location & Google Maps Links**: Server-proxied OpenStreetMap Nominatim reverse geocoding with one-tap Google Maps links.
- **Storage-Efficient Two-Bucket Architecture**:
  - Client-side adaptive WebP/JPEG compression (`<= 460 KB`) and SHA-256 content-addressed deduplication.
  - Bucket 1 (`memories`) stores lightweight metadata for fast cursor-based pagination.
  - Bucket 2 (`picture_blobs`) stores encoded image payloads, with automatic orphan cleanup on delete and a client-side IndexedDB LRU cache.
- **Private Single-Owner Auth**:
  - Google OAuth 2.0 restricted to a single allowed email (`ALLOWED_GOOGLE_EMAIL`).
  - First-time login prompts you to set your own username and password (hashed with salted `scrypt` in MongoDB) so future logins work with either Google or local credentials.
- **Customizable Appearance**: Warm Light / Candlelit Dark mode, 5 warm color palettes, 4 card designs, 4 deck layouts, and 4 journal font styles.

## Tech Stack

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript
- **Styling & Motion**: Tailwind CSS + Framer Motion + Lucide Icons
- **Database**: MongoDB (Atlas M0 free-tier friendly)
- **Validation**: Zod

## Getting Started

### 1. Prerequisites

- Node.js 20+
- A MongoDB database (e.g., [MongoDB Atlas](https://www.mongodb.com/atlas) free M0 cluster)
- A Google Cloud OAuth 2.0 Web Client ID (for Google Sign-In)

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Fill in `.env.local`:

```env
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB=keepsake_diary

# Generate a strong random 32+ character secret
SESSION_SECRET=replace-with-a-strong-random-secret-key

# Google OAuth 2.0 (Google Cloud Console -> APIs & Services -> Credentials)
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
ALLOWED_GOOGLE_EMAIL=your-email@gmail.com
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

In **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID (Web application)**:
- Add `http://localhost:3000` to **Authorized JavaScript origins**
- Add `http://localhost:3000/api/auth/google/callback` to **Authorized redirect URIs**

### 4. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), sign in with Google, and set your username and password in the first-time setup prompt.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript type checking |

## Deploying to Production

1. Set all environment variables from `.env.example` in your hosting provider (e.g., Vercel, Railway, Render).
2. Use a strong random `SESSION_SECRET` (at least 32 bytes).
3. Set `NEXT_PUBLIC_APP_URL` to your live `https://` domain (without a trailing slash).
4. Add `https://<your-domain>` and `https://<your-domain>/api/auth/google/callback` to your Google OAuth client's authorized origins and redirect URIs.
