# Deployment Guide — Two Hands, One Disaster

The project has separate **frontend** (`client/`) and **multiplayer backend** (`server/`) packages, sharing types and level definitions from `shared/`.

## 1. Deploy the Multiplayer Backend (`server/`)

Host on Render, Railway, Fly.io, or any Node.js 20+ server supporting WebSockets:

- **Build command**: `npm install && npm run build:server`
- **Start command**: `npm run start`
- **Environment variables**:
  - `PORT=3001` (or platform-provided port)
  - `CLIENT_ORIGIN=https://your-frontend-domain.com` (or `*` during initial testing)
- **Health check endpoint**: `GET /health`

## 2. Build & Deploy the HTML5 Frontend (`client/`)

- Create `client/.env.production`:
  ```env
  VITE_SERVER_URL=https://your-multiplayer-server.com
  VITE_ENABLE_CRAZYGAMES_SDK=true
  ```
- **Build command**: `npm run build:client`
- Upload the generated `client/dist/` folder to CrazyGames, Netlify, Vercel, or itch.io.
