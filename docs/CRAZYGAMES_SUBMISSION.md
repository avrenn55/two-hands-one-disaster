# CrazyGames Submission Checklist (SDK v3)

**Two Hands, One Disaster** integrates the official **CrazyGames HTML5 SDK v3** (`https://sdk.crazygames.com/crazygames-sdk-v3.js`) in `client/src/services/crazygames.ts`.

## Implemented Features

1. **SDK Initialization & Loading Signals**: `window.CrazyGames.SDK.init()` runs at boot, followed by `SDK.game.loadingStart()` and `SDK.game.loadingStop()` when entering the Main Menu, with safe fallback outside CrazyGames.
2. **User Information**: `SDK.user.getUser()` automatically pre-fills the player's CrazyGames username if signed in.
3. **Gameplay Signals**:
   - `SDK.game.gameplayStart()` fires when a level begins or resumes from pause.
   - `SDK.game.gameplayStop()` fires on pause, Level Complete, Game Over, or leaving back to Menu/Lobby.
   - `SDK.game.happytime()` fires on Level Complete.
4. **Multiplayer Rooms & Friend Invites**:
   - `SDK.game.updateRoom({ roomId, isJoinable, inviteParams })` keeps room joinability synced (joinable in 1/2 lobby, closed once 2/2 or in-game).
   - `SDK.game.leftRoom()` runs when leaving a room.
   - `SDK.game.inviteLink(...)` generates invite links for **Copy Invite Link**.
   - `SDK.game.getInviteParam('roomId')` and `addJoinRoomListener` handle direct friend joins.
5. **Audio Compliance**:
   - Reads `SDK.game.settings.muteAudio` and listens to `addSettingsChangeListener` (also supports `?muteAudio=true`).
   - Platform mute overrides user audio preferences for both music and SFX.
6. **Advertisements**:
   - **Never** shown during active gameplay.
   - `SDK.ad.requestAd('midgame', ...)` is triggered only between completed levels/matches (clicking **Next Level** or **Rematch**), muting and unmuting game audio automatically.

## Pre-Submission QA Checklist

1. Build client with `npm run build:client` and upload `client/dist/` ZIP to the CrazyGames Developer Portal Inspector.
2. Deploy the Node.js multiplayer backend (`server/`) and configure `VITE_SERVER_URL` in `client/.env.production` before building `client/dist/`.
3. Verify `?muteAudio=true` silences all audio.
4. Test joining a room across two browser sessions using an invite link.
