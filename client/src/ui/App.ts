import {
  ADVENTURE_LEVELS,
  CHAOS_VARIANTS,
  CharacterExpression,
  CharacterId,
  COSMETIC_CATALOG,
  CosmeticId,
  GameMode,
  LevelDef,
  LevelResultPayload,
  PhysicsSnapshot,
  PlayerRole,
  RoomState,
} from '@two-hands/shared';
import { GameScene } from '../phaser/GameScene';
import { soundEngine } from '../services/audio';
import { crazyGames } from '../services/crazygames';
import { socket } from '../services/socketClient';
import { loadPrefs, PlayerPrefs, savePrefs } from '../services/storage';

type ScreenView = 'loading' | 'menu' | 'lobby' | 'gameplay' | 'level_complete' | 'game_over';

const EXPR_EMOJI: Record<CharacterExpression, string> = {
  happy: '😄',
  confused: '😵‍💫',
  surprised: '😲',
  frustrated: '😤',
  laughing: '😂',
  shocked: '😱',
  celebrating: '🎉',
  disappointed: '😅',
};

export class AppUI {
  private root: HTMLElement;
  private scene: GameScene;
  private prefs: PlayerPrefs;

  private screen: ScreenView = 'loading';
  private showHowToPlay = false;
  private showSettings = false;
  private showPauseMenu = false;

  private room: RoomState | null = null;
  private localPlayerId: string | null = null;
  private currentLevel: LevelDef | null = null;
  private latestSnapshot: PhysicsSnapshot | null = null;
  private lastResult: LevelResultPayload | null = null;
  private disconnectNotice: string | null = null;
  private toastMsg: string | null = null;
  private toastTimer: number | null = null;
  private forceTouchControls = false;

  private joinCodeInput = '';
  private socketConnected = false;

  constructor(root: HTMLElement, scene: GameScene) {
    this.root = root;
    this.scene = scene;
    this.prefs = loadPrefs();

    soundEngine.setMusicVolume(this.prefs.musicVolume);
    soundEngine.setSfxVolume(this.prefs.sfxVolume);
    soundEngine.setUserMuted(this.prefs.muted);

    this.bindSocketEvents();
    this.bindInputEmitters();
    this.boot();
  }

  private async boot(): Promise<void> {
    this.render();
    await crazyGames.init();

    soundEngine.setPlatformMuted(crazyGames.isPlatformAudioMuted());
    crazyGames.onMuteChange((muted) => {
      soundEngine.setPlatformMuted(muted);
      this.render();
    });

    const cgName = await crazyGames.getUsername();
    if (cgName && !this.prefs.playerName) {
      this.prefs.playerName = cgName;
      savePrefs(this.prefs);
    }
    if (!this.prefs.playerName) {
      this.prefs.playerName = `Player${Math.floor(100 + Math.random() * 899)}`;
      savePrefs(this.prefs);
    }

    const inviteRoom = crazyGames.getInviteRoomCode();
    if (inviteRoom) {
      this.joinCodeInput = inviteRoom;
    }

    crazyGames.onPlatformJoinRoom((code) => {
      this.joinCodeInput = code;
      if (this.screen === 'menu') {
        this.joinRoom(code);
      }
    });

    // Brief polished loading moment for portraits & audio setup
    setTimeout(() => {
      this.screen = 'menu';
      soundEngine.startMusic('menu');
      this.render();
      if (inviteRoom && socket.connected) {
        this.joinRoom(inviteRoom);
      }
    }, 850);
  }

  private bindInputEmitters(): void {
    this.scene.bindInputEmitters(
      (mover) => {
        if (this.room && this.screen === 'gameplay' && !this.showPauseMenu) {
          socket.emit('mover_input', mover);
        }
      },
      (arms) => {
        if (this.room && this.screen === 'gameplay' && !this.showPauseMenu) {
          socket.emit('arms_input', arms);
        }
      }
    );
  }

  private bindSocketEvents(): void {
    socket.on('connect', () => {
      this.socketConnected = true;
      if (this.room && this.localPlayerId) {
        socket.emit(
          'reconnect_room',
          { roomCode: this.room.roomCode, playerId: this.localPlayerId },
          (res) => {
            if (res.ok && res.room) {
              this.room = res.room;
              this.disconnectNotice = null;
              this.render();
            }
          }
        );
      }
      this.render();
    });

    socket.on('disconnect', () => {
      this.socketConnected = false;
      this.render();
    });

    socket.on('room_state', (room) => {
      this.room = room;
      if (room.status === 'lobby' && this.screen !== 'lobby') {
        this.screen = 'lobby';
        this.showPauseMenu = false;
        this.disconnectNotice = null;
        crazyGames.gameplayStop();
        soundEngine.startMusic('menu');
        this.scene.drawMenuBackdrop();
      }
      if (room.status === 'paused') {
        this.scene.setPaused(true);
      } else if (room.status === 'playing') {
        this.scene.setPaused(false);
        this.showPauseMenu = false;
      }
      this.syncCrazyGamesRoom();
      this.render();
    });

    socket.on('game_started', ({ mode, level, snapshot }) => {
      this.currentLevel = level;
      this.latestSnapshot = snapshot;
      this.lastResult = null;
      this.showPauseMenu = false;
      this.disconnectNotice = null;
      this.screen = 'gameplay';

      const myRole = this.getLocalRole();
      const miloPlayer = this.room?.players.find((p) => p.role === 'mover');
      const theoPlayer = this.room?.players.find((p) => p.role === 'arms');
      this.scene.setCosmetics(miloPlayer?.cosmetics ?? [], theoPlayer?.cosmetics ?? []);
      this.scene.startLevel(level, snapshot, myRole);

      crazyGames.gameplayStart();
      this.syncCrazyGamesRoom();
      soundEngine.startMusic(mode === 'adventure' ? 'adventure' : 'chaos');
      this.render();
    });

    socket.on('physics_snapshot', (snap) => {
      this.latestSnapshot = snap;
      this.scene.applySnapshot(snap);
      if (snap.tick % 4 === 0) {
        this.updateHudOnly();
      }
    });

    socket.on('game_event', (ev) => {
      this.scene.handleGameEvent(ev);
    });

    socket.on('emote_event', ({ who, expr, label }) => {
      this.scene.showEmote(who, expr, label);
    });

    socket.on('level_result', (result) => {
      this.lastResult = result;
      this.screen = result.outcome === 'complete' ? 'level_complete' : 'game_over';
      crazyGames.gameplayStop();
      soundEngine.play(result.outcome === 'complete' ? 'victory' : 'game_over');
      soundEngine.startMusic('menu');

      // Save personal bests
      if (result.outcome === 'complete') {
        const key = `${result.mode}_${result.levelIndex}`;
        this.prefs.bestScores[key] = Math.max(this.prefs.bestScores[key] ?? 0, result.score);
        this.prefs.bestStars[key] = Math.max(this.prefs.bestStars[key] ?? 0, result.stars);
      }
      if (result.mode === 'endless' && result.score > this.prefs.bestEndlessScore) {
        this.prefs.bestEndlessScore = result.score;
      }
      savePrefs(this.prefs);
      this.render();
    });

    socket.on('partner_disconnected', ({ name, reconnectGraceSec }) => {
      this.disconnectNotice = `${name} disconnected! Waiting ${reconnectGraceSec}s for reconnection...`;
      this.render();
    });

    socket.on('partner_reconnected', ({ name }) => {
      this.disconnectNotice = null;
      this.showToast(`${name} reconnected! Back to the disaster!`);
      this.render();
    });

    socket.on('room_error', ({ message }) => {
      this.showToast(message);
    });
  }

  private syncCrazyGamesRoom(): void {
    if (!this.room) return;
    const joinable = this.room.status === 'lobby' && this.room.players.length < 2;
    crazyGames.updateRoom(this.room.roomCode, joinable, this.room.mode);
  }

  private getLocalRole(): PlayerRole {
    const me = this.room?.players.find((p) => p.playerId === this.localPlayerId);
    return me?.role ?? 'mover';
  }

  private isHost(): boolean {
    const me = this.room?.players.find((p) => p.playerId === this.localPlayerId);
    return Boolean(me?.isHost);
  }

  private showToast(msg: string): void {
    this.toastMsg = msg;
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.render();
    this.toastTimer = window.setTimeout(() => {
      this.toastMsg = null;
      this.render();
    }, 3200);
  }

  private createRoom(mode: GameMode = 'adventure'): void {
    soundEngine.unlock();
    soundEngine.play('click');
    if (!socket.connected) {
      this.showToast('Connecting to multiplayer server...');
      return;
    }
    socket.emit(
      'create_room',
      {
        playerName: this.prefs.playerName || 'Player 1',
        mode,
        cosmetics: this.prefs.equippedCosmetics,
      },
      (res) => {
        if (!res.ok || !res.room || !res.playerId) {
          this.showToast(res.error || 'Could not create room.');
          return;
        }
        this.room = res.room;
        this.localPlayerId = res.playerId;
        this.screen = 'lobby';
        this.syncCrazyGamesRoom();
        this.render();
      }
    );
  }

  private joinRoom(code: string): void {
    soundEngine.unlock();
    soundEngine.play('click');
    const clean = code.trim().toUpperCase();
    if (!clean) {
      this.showToast('Please enter a 5-letter room code.');
      return;
    }
    if (!socket.connected) {
      this.showToast('Connecting to multiplayer server...');
      return;
    }
    socket.emit(
      'join_room',
      {
        roomCode: clean,
        playerName: this.prefs.playerName || 'Player 2',
        cosmetics: this.prefs.equippedCosmetics,
      },
      (res) => {
        if (!res.ok || !res.room || !res.playerId) {
          this.showToast(res.error || 'Failed to join room.');
          return;
        }
        this.room = res.room;
        this.localPlayerId = res.playerId;
        this.screen = 'lobby';
        this.syncCrazyGamesRoom();
        this.render();
      }
    );
  }

  private leaveRoom(): void {
    soundEngine.play('click');
    socket.emit('leave_room');
    crazyGames.gameplayStop();
    crazyGames.leftRoom();
    this.room = null;
    this.localPlayerId = null;
    this.currentLevel = null;
    this.latestSnapshot = null;
    this.screen = 'menu';
    this.scene.drawMenuBackdrop();
    soundEngine.startMusic('menu');
    this.render();
  }

  private updateHudOnly(): void {
    if (this.screen !== 'gameplay' || !this.latestSnapshot) return;
    const scoreEl = document.getElementById('hud-score');
    const starsEl = document.getElementById('hud-stars');
    const progEl = document.getElementById('hud-progress-fill');
    const timerEl = document.getElementById('hud-timer');
    const miloBadge = document.getElementById('hud-milo-expr');
    const theoBadge = document.getElementById('hud-theo-expr');
    const disasterEl = document.getElementById('hud-disaster');

    const s = this.latestSnapshot;
    if (scoreEl) scoreEl.textContent = `${s.score}`;
    if (starsEl) starsEl.textContent = `⭐ ${s.collectiblesTaken.length}/${s.totalCollectibles}`;
    if (progEl) progEl.style.width = `${Math.round(s.progressRatio * 100)}%`;
    if (timerEl) {
      const ms = s.timeRemainingMs !== null ? s.timeRemainingMs : s.elapsedMs;
      timerEl.textContent = `${(ms / 1000).toFixed(1)}s`;
    }
    if (miloBadge) miloBadge.textContent = EXPR_EMOJI[s.creature.miloExpr] ?? '😄';
    if (theoBadge) theoBadge.textContent = EXPR_EMOJI[s.creature.theoExpr] ?? '😄';
    if (disasterEl) {
      if (s.activeDisaster) {
        disasterEl.style.display = 'block';
        disasterEl.textContent = `⚡ ${s.activeDisaster.label}`;
      } else {
        disasterEl.style.display = 'none';
      }
    }
  }

  public render(): void {
    this.root.classList.toggle('touch-enabled', this.forceTouchControls);
    let html = '';

    if (this.screen === 'loading') {
      html = this.renderLoading();
    } else if (this.screen === 'menu') {
      html = this.renderMenu();
    } else if (this.screen === 'lobby') {
      html = this.renderLobby();
    } else if (this.screen === 'gameplay') {
      html = this.renderGameplayHud();
    } else if (this.screen === 'level_complete') {
      html = this.renderLevelComplete();
    } else if (this.screen === 'game_over') {
      html = this.renderGameOver();
    }

    if (this.showHowToPlay) html += this.renderHowToPlayModal();
    if (this.showSettings) html += this.renderSettingsModal();
    if (this.toastMsg) html += `<div class="toast">${this.escape(this.toastMsg)}</div>`;

    this.root.innerHTML = html;
    this.attachDomListeners();
  }

  private renderLoading(): string {
    return `
      <div class="screen-wrap">
        <div class="card" style="text-align:center; max-width:600px;">
          <h1 class="logo-title">TWO HANDS, ONE DISASTER</h1>
          <p class="subtitle">Two players. One shared creature. Zero coordination.</p>
          <div class="duo-showcase">
            <div class="char-badge milo">
              <img class="portrait" src="./assets/milo-portrait.jpg" alt="Milo the Magician" />
              <div style="text-align:left">
                <strong style="color:#ffb703;">MILO</strong>
                <div style="font-size:0.85rem;color:#cbbde2;">The Magician · Movement</div>
              </div>
            </div>
            <div class="char-badge theo">
              <img class="portrait" src="./assets/theo-portrait.jpg" alt="Theo the Inventor" />
              <div style="text-align:left">
                <strong style="color:#72efdd;">THEO</strong>
                <div style="font-size:0.85rem;color:#cbbde2;">The Inventor · Dual Arms</div>
              </div>
            </div>
          </div>
          <div class="loader-bar"><div class="loader-fill"></div></div>
          <div style="font-size:0.9rem;color:#cbbde2;">Warming up wobbly physics &amp; invention gloves...</div>
        </div>
      </div>
    `;
  }

  private renderMenu(): string {
    const totalStars = Object.values(this.prefs.bestStars).reduce((a, b) => a + b, 0);
    return `
      <div class="screen-wrap">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            <span style="font-size:0.85rem;font-weight:800;color:${this.socketConnected ? '#06d6a0' : '#ff595e'};">
              ● ${this.socketConnected ? 'Server Online' : 'Connecting...'}
            </span>
            <span style="font-size:0.9rem;font-weight:800;color:#ffd166;">
              ⭐ Stars: ${totalStars} &nbsp;|&nbsp; 🏆 Endless Best: ${this.prefs.bestEndlessScore}
            </span>
          </div>

          <h1 class="logo-title">TWO HANDS, ONE DISASTER</h1>
          <p class="subtitle">Team up online! Milo steers the feet, Theo grabs with both arms!</p>

          <div class="duo-showcase">
            <div class="char-badge milo">
              <img class="portrait" src="./assets/milo-portrait.jpg" alt="Milo" />
              <div>
                <div style="font-family:Fredoka,sans-serif;font-size:1.15rem;color:#ffb703;">MILO (Player 1)</div>
                <div style="font-size:0.85rem;color:#cbbde2;">Walk, Run, Jump &amp; Balance<br/><code>WASD</code> + <code>Space</code></div>
              </div>
            </div>
            <div class="char-badge theo">
              <img class="portrait" src="./assets/theo-portrait.jpg" alt="Theo" />
              <div>
                <div style="font-family:Fredoka,sans-serif;font-size:1.15rem;color:#72efdd;">THEO (Player 2)</div>
                <div style="font-size:0.85rem;color:#cbbde2;">Aim Arms, Grab, Pull &amp; Throw<br/><code>Arrows</code> + <code>Right Shift</code></div>
              </div>
            </div>
          </div>

          <div class="grid-2" style="margin-top:8px;">
            <div class="panel">
              <div style="font-weight:800;margin-bottom:8px;">Your Nickname</div>
              <input id="input-player-name" type="text" maxlength="18" value="${this.escape(this.prefs.playerName)}" style="width:100%;margin-bottom:10px;" />
              <button id="btn-create-room" class="btn-primary" style="width:100%;">✨ Create Online Room</button>
            </div>
            <div class="panel">
              <div style="font-weight:800;margin-bottom:8px;">Join Friend's Room</div>
              <div style="display:flex;gap:8px;margin-bottom:10px;">
                <input id="input-room-code" type="text" maxlength="8" placeholder="ROOM CODE" value="${this.escape(this.joinCodeInput)}" style="flex:1;text-transform:uppercase;" />
              </div>
              <button id="btn-join-room" class="btn-teal" style="width:100%;">🚀 Join Room</button>
            </div>
          </div>

          <div class="btn-row">
            <button id="btn-how-to-play" class="btn-secondary">📖 How to Play</button>
            <button id="btn-settings" class="btn-secondary">⚙️ Settings &amp; Cosmetics</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderLobby(): string {
    if (!this.room) return '';
    const r = this.room;
    const me = r.players.find((p) => p.playerId === this.localPlayerId);
    const partner = r.players.find((p) => p.playerId !== this.localPlayerId);
    const milo = r.players.find((p) => p.role === 'mover');
    const theo = r.players.find((p) => p.role === 'arms');
    const bothReady = r.players.length === 2 && r.players.every((p) => p.ready && p.connected);

    return `
      <div class="screen-wrap">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
            <div>
              <div style="font-size:0.85rem;color:#cbbde2;font-weight:800;">MULTIPLAYER ROOM</div>
              <span class="room-code-pill">${r.roomCode}</span>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button id="btn-copy-invite" class="btn-teal">🔗 Copy Invite Link</button>
              <button id="btn-leave-room" class="btn-secondary">🚪 Leave</button>
            </div>
          </div>

          <div class="grid-2" style="margin-top:16px;">
            <div class="panel" style="border-color:${milo ? 'rgba(242,140,40,0.85)' : 'rgba(255,255,255,0.15)'}">
              <div style="display:flex;align-items:center;gap:12px;">
                <img class="portrait" src="./assets/milo-portrait.jpg" alt="Milo" />
                <div style="flex:1;">
                  <div style="font-family:Fredoka,sans-serif;font-size:1.2rem;color:#ffb703;">MILO · Feet &amp; Jump</div>
                  <div style="font-weight:800;">${milo ? this.escape(milo.name) : 'Waiting for player...'}</div>
                  <div style="font-size:0.85rem;color:${milo?.ready ? '#06d6a0' : '#cbbde2'};">
                    ${milo ? (milo.ready ? '✅ READY!' : '⏳ Choosing...') : 'Open Seat'}
                  </div>
                </div>
              </div>
              <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:0.82rem;color:#cbbde2;">Controls: <code>WASD</code> + <code>Space</code></span>
                ${me?.role !== 'mover' ? '<button id="btn-pick-mover" class="btn-primary" style="padding:7px 12px;font-size:0.85rem;">Play as Milo</button>' : '<span style="color:#ffd166;font-weight:800;">YOU</span>'}
              </div>
            </div>

            <div class="panel" style="border-color:${theo ? 'rgba(46,196,182,0.85)' : 'rgba(255,255,255,0.15)'}">
              <div style="display:flex;align-items:center;gap:12px;">
                <img class="portrait" src="./assets/theo-portrait.jpg" alt="Theo" />
                <div style="flex:1;">
                  <div style="font-family:Fredoka,sans-serif;font-size:1.2rem;color:#72efdd;">THEO · Both Arms</div>
                  <div style="font-weight:800;">${theo ? this.escape(theo.name) : 'Waiting for player...'}</div>
                  <div style="font-size:0.85rem;color:${theo?.ready ? '#06d6a0' : '#cbbde2'};">
                    ${theo ? (theo.ready ? '✅ READY!' : '⏳ Choosing...') : 'Open Seat'}
                  </div>
                </div>
              </div>
              <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:0.82rem;color:#cbbde2;">Controls: <code>Arrows</code> + <code>Right Shift</code></span>
                ${me?.role !== 'arms' ? '<button id="btn-pick-arms" class="btn-teal" style="padding:7px 12px;font-size:0.85rem;">Play as Theo</button>' : '<span style="color:#72efdd;font-weight:800;">YOU</span>'}
              </div>
            </div>
          </div>

          <div class="panel" style="margin-top:14px;">
            <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
              <div>
                <label style="font-weight:800;margin-right:8px;">Game Mode:</label>
                <select id="select-mode" ${this.isHost() ? '' : 'disabled'}>
                  <option value="adventure" ${r.mode === 'adventure' ? 'selected' : ''}>🗺️ Co-op Adventure (5 Levels)</option>
                  <option value="chaos" ${r.mode === 'chaos' ? 'selected' : ''}>⚡ Chaos Challenge</option>
                  <option value="endless" ${r.mode === 'endless' ? 'selected' : ''}>🔥 Endless Disaster</option>
                </select>
              </div>
              ${
                r.mode === 'adventure'
                  ? `<div>
                      <label style="font-weight:800;margin-right:8px;">Level:</label>
                      <select id="select-level" ${this.isHost() ? '' : 'disabled'}>
                        ${ADVENTURE_LEVELS.map(
                          (lv, idx) =>
                            `<option value="${idx}" ${r.levelIndex === idx ? 'selected' : ''}>${idx + 1}. ${lv.name}</option>`
                        ).join('')}
                      </select>
                    </div>`
                  : r.mode === 'chaos'
                    ? `<div>
                        <label style="font-weight:800;margin-right:8px;">Challenge:</label>
                        <select id="select-chaos" ${this.isHost() ? '' : 'disabled'}>
                          ${CHAOS_VARIANTS.map(
                            (cv, idx) =>
                              `<option value="${idx}" ${r.chaosVariant === idx ? 'selected' : ''}>${cv.name}</option>`
                          ).join('')}
                        </select>
                      </div>`
                    : `<div style="color:#72efdd;font-weight:800;">Survive waves &amp; beat Best: ${r.bestEndlessScore}</div>`
              }
            </div>
          </div>

          <div class="btn-row" style="margin-top:18px;">
            <button id="btn-toggle-ready" class="${me?.ready ? 'btn-secondary' : 'btn-teal'}">
              ${me?.ready ? '✖ Cancel Ready' : '✅ Ready Up!'}
            </button>
            ${
              this.isHost()
                ? `<button id="btn-start-game" class="btn-primary" ${bothReady ? '' : 'disabled'}>
                    🎮 Start Game ${partner ? '' : '(Need 2 Players)'}
                   </button>`
                : `<div style="align-self:center;color:#cbbde2;font-weight:700;">Waiting for Host to start...</div>`
            }
          </div>
        </div>
      </div>
    `;
  }

  private renderGameplayHud(): string {
    const s = this.latestSnapshot;
    const lv = this.currentLevel;
    const role = this.getLocalRole();
    const roleBanner =
      role === 'mover'
        ? '<span style="color:#ffb703;font-weight:800;">YOU: MILO (WASD + Space)</span>'
        : '<span style="color:#72efdd;font-weight:800;">YOU: THEO (Arrows + Right Shift)</span>';

    const timeVal = s
      ? s.timeRemainingMs !== null
        ? s.timeRemainingMs
        : s.elapsedMs
      : 0;

    return `
      <div class="hud-top">
        <div class="hud-pill">
          <img class="portrait-sm" src="./assets/milo-portrait.jpg" alt="Milo" />
          <span id="hud-milo-expr" style="font-size:1.3rem;">${EXPR_EMOJI[s?.creature.miloExpr ?? 'happy']}</span>
          <img class="portrait-sm" src="./assets/theo-portrait.jpg" alt="Theo" />
          <span id="hud-theo-expr" style="font-size:1.3rem;">${EXPR_EMOJI[s?.creature.theoExpr ?? 'happy']}</span>
          <div style="font-size:0.82rem;line-height:1.2;">
            <div style="font-weight:800;">${this.escape(lv?.name ?? 'Level')}</div>
            <div>${roleBanner}</div>
          </div>
        </div>

        <div class="hud-pill">
          <div class="progress-track"><div id="hud-progress-fill" class="progress-fill" style="width:${Math.round((s?.progressRatio ?? 0) * 100)}%"></div></div>
          <span id="hud-stars" style="font-weight:800;color:#ffd166;">⭐ ${s?.collectiblesTaken.length ?? 0}/${s?.totalCollectibles ?? 0}</span>
          <span style="font-weight:800;">⏱️ <span id="hud-timer">${(timeVal / 1000).toFixed(1)}s</span></span>
          <span style="font-weight:800;color:#80ffdb;">🏆 <span id="hud-score">${s?.score ?? 0}</span></span>
        </div>

        <div class="hud-pill">
          <button id="btn-pause" class="btn-secondary" style="padding:6px 12px;font-size:0.9rem;">⏸️ Pause</button>
        </div>
      </div>

      <div id="hud-disaster" class="disaster-banner" style="display:${s?.activeDisaster ? 'block' : 'none'};">
        ⚡ ${s?.activeDisaster?.label ?? ''}
      </div>

      ${
        this.disconnectNotice
          ? `<div class="modal-backdrop">
              <div class="card" style="max-width:460px;text-align:center;">
                <h2 style="font-family:Fredoka,sans-serif;color:#ffd166;">Partner Disconnected</h2>
                <p>${this.escape(this.disconnectNotice)}</p>
                <button id="btn-return-lobby-dc" class="btn-secondary">Return to Lobby</button>
              </div>
            </div>`
          : ''
      }

      ${
        this.showPauseMenu
          ? `<div class="modal-backdrop">
              <div class="card" style="max-width:440px;text-align:center;">
                <h2 style="font-family:Fredoka,sans-serif;color:#ffd166;margin-top:0;">Game Paused</h2>
                <div class="btn-row" style="flex-direction:column;">
                  <button id="btn-resume" class="btn-primary">▶ Resume Disaster</button>
                  <button id="btn-pause-retry" class="btn-teal">🔄 Restart Level</button>
                  <button id="btn-pause-howto" class="btn-secondary">📖 Controls &amp; Guide</button>
                  <button id="btn-pause-settings" class="btn-secondary">⚙️ Audio Settings</button>
                  <button id="btn-pause-lobby" class="btn-danger">🏠 Return to Lobby</button>
                </div>
              </div>
            </div>`
          : ''
      }

      <div class="hud-bottom">
        ${
          role === 'mover'
            ? `<div class="touch-zone" id="touch-mover">
                <button class="touch-btn" data-m="left">◀</button>
                <button class="touch-btn" data-m="right">▶</button>
                <button class="touch-btn" data-m="jump">⬆</button>
                <button class="touch-btn" data-m="sprint" style="font-size:0.8rem;">RUN</button>
              </div>`
            : `<div class="touch-zone" id="touch-arms">
                <button class="touch-btn teal" data-a="left">⬅</button>
                <button class="touch-btn teal" data-a="up">⬆</button>
                <button class="touch-btn teal" data-a="down">⬇</button>
                <button class="touch-btn teal" data-a="right">➡</button>
                <button class="touch-btn" data-a="grab" style="width:74px;border-radius:18px;font-size:0.85rem;">GRAB</button>
              </div>`
        }

        <div class="emote-bar">
          <button class="emote-btn" data-emote="laughing" data-label="HAHA!">😂</button>
          <button class="emote-btn" data-emote="shocked" data-label="WHOA!">😱</button>
          <button class="emote-btn" data-emote="frustrated" data-label="HOLD ON!">😤</button>
          <button class="emote-btn" data-emote="celebrating" data-label="NICE!">🎉</button>
        </div>
      </div>
    `;
  }

  private renderLevelComplete(): string {
    const r = this.lastResult;
    if (!r) return '';
    const stars = '⭐'.repeat(r.stars) + '☆'.repeat(3 - r.stars);
    return `
      <div class="screen-wrap">
        <div class="card" style="text-align:center;max-width:580px;">
          <h1 class="logo-title">LEVEL COMPLETE!</h1>
          <p class="subtitle">${this.escape(r.levelName)}</p>
          <div class="duo-showcase">
            <img class="portrait" src="./assets/milo-portrait.jpg" alt="Milo celebrating" />
            <img class="portrait" src="./assets/theo-portrait.jpg" alt="Theo celebrating" />
          </div>
          <div class="stars-row">${stars}</div>
          <div class="panel" style="margin:10px 0;">
            <div><strong>Score:</strong> ${r.score} &nbsp;|&nbsp; <strong>Time:</strong> ${(r.elapsedMs / 1000).toFixed(1)}s</div>
            <div><strong>Collectibles:</strong> ${r.collectiblesCount} / ${r.totalCollectibles}</div>
            ${
              r.newlyUnlockedCosmetic
                ? `<div style="margin-top:8px;color:#06d6a0;font-weight:800;">🎁 Unlocked Cosmetic: ${this.escape(r.newlyUnlockedCosmetic.name)}!</div>`
                : ''
            }
          </div>
          <div class="btn-row">
            ${
              r.mode !== 'endless'
                ? '<button id="btn-next-level" class="btn-primary">➡ Next Level</button>'
                : ''
            }
            <button id="btn-rematch" class="btn-teal">🔄 Rematch</button>
            <button id="btn-result-lobby" class="btn-secondary">🏠 Lobby</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderGameOver(): string {
    const r = this.lastResult;
    if (!r) return '';
    return `
      <div class="screen-wrap">
        <div class="card" style="text-align:center;max-width:540px;">
          <h1 class="logo-title" style="filter:hue-rotate(-20deg);">DISASTER STRIKES!</h1>
          <p class="subtitle">${this.escape(r.reason || 'That did not go as planned!')}</p>
          <div class="duo-showcase">
            <img class="portrait" src="./assets/milo-portrait.jpg" alt="Milo" />
            <img class="portrait" src="./assets/theo-portrait.jpg" alt="Theo" />
          </div>
          <div class="panel">
            <div><strong>Score:</strong> ${r.score} &nbsp;|&nbsp; <strong>Survived:</strong> ${(r.elapsedMs / 1000).toFixed(1)}s</div>
            ${r.isNewBest ? '<div style="color:#ffd166;font-weight:800;">🏆 NEW ENDLESS HIGH SCORE!</div>' : ''}
          </div>
          <div class="btn-row">
            <button id="btn-retry" class="btn-primary">🔄 Retry Immediately</button>
            <button id="btn-result-lobby" class="btn-secondary">🏠 Return to Lobby</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderHowToPlayModal(): string {
    return `
      <div class="modal-backdrop">
        <div class="card" style="max-width:650px;">
          <h2 style="font-family:Fredoka,sans-serif;color:#ffd166;margin-top:0;">📖 How To Play</h2>
          <p><strong>Two players control ONE shared magical creature!</strong> Coordinate carefully—or cause hilarious disasters.</p>
          <div class="grid-2">
            <div class="panel">
              <strong style="color:#ffb703;">🎩 MILO (Player 1 — Movement)</strong>
              <ul>
                <li><code>A / D</code>: Walk Left / Right</li>
                <li><code>Left Shift</code>: Sprint</li>
                <li><code>Space</code> or <code>W</code>: Jump</li>
                <li>Pump left/right while Theo holds a rope to swing!</li>
              </ul>
            </div>
            <div class="panel">
              <strong style="color:#72efdd;">🔧 THEO (Player 2 — Dual Arms)</strong>
              <ul>
                <li><code>Arrow Keys</code>: Aim both physics arms</li>
                <li><code>Right Shift</code> (or <code>Enter</code>): Grab crates, ropes, cupboard doors &amp; flip wall levers!</li>
                <li>Press <code>Right Shift</code> while aiming with Arrows to <strong>Throw</strong>!</li>
              </ul>
            </div>
          </div>
          <div class="btn-row">
            <button id="btn-close-howto" class="btn-primary">Got It!</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderSettingsModal(): string {
    const totalStars = Object.values(this.prefs.bestStars).reduce((a, b) => a + b, 0);
    return `
      <div class="modal-backdrop">
        <div class="card" style="max-width:580px;">
          <h2 style="font-family:Fredoka,sans-serif;color:#ffd166;margin-top:0;">⚙️ Settings &amp; Cosmetics</h2>
          <div class="panel" style="margin-bottom:12px;">
            <div style="margin-bottom:10px;">
              <label><strong>Music Volume:</strong> ${Math.round(this.prefs.musicVolume * 100)}%</label><br/>
              <input id="range-music" type="range" min="0" max="100" value="${Math.round(this.prefs.musicVolume * 100)}" style="width:100%;" />
            </div>
            <div style="margin-bottom:10px;">
              <label><strong>SFX Volume:</strong> ${Math.round(this.prefs.sfxVolume * 100)}%</label><br/>
              <input id="range-sfx" type="range" min="0" max="100" value="${Math.round(this.prefs.sfxVolume * 100)}" style="width:100%;" />
            </div>
            <div style="display:flex;gap:16px;flex-wrap:wrap;">
              <label style="cursor:pointer;"><input id="chk-mute" type="checkbox" ${this.prefs.muted ? 'checked' : ''} /> Mute All Audio</label>
              <label style="cursor:pointer;"><input id="chk-touch" type="checkbox" ${this.forceTouchControls ? 'checked' : ''} /> Show On-Screen Touch Controls</label>
            </div>
          </div>

          <div class="panel">
            <strong>🎁 Unlockable Cosmetics (Your Stars: ⭐ ${totalStars})</strong>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;margin-top:8px;">
              ${COSMETIC_CATALOG.map((item) => {
                const unlocked = totalStars >= item.requiredStars || (this.room?.unlockedCosmetics.includes(item.id) ?? false);
                const equipped = this.prefs.equippedCosmetics.includes(item.id);
                return `
                  <div style="padding:8px;border-radius:10px;border:1.5px solid ${equipped ? '#ffd166' : 'rgba(255,255,255,0.12)'};background:rgba(255,255,255,0.04);">
                    <div style="font-weight:800;font-size:0.9rem;">${this.escape(item.name)}</div>
                    <div style="font-size:0.78rem;color:#cbbde2;">${unlocked ? item.description : `Requires ⭐ ${item.requiredStars} stars`}</div>
                    ${
                      unlocked
                        ? `<button class="btn-cosmetic ${equipped ? 'btn-primary' : 'btn-secondary'}" data-cosmetic="${item.id}" style="padding:4px 10px;font-size:0.8rem;margin-top:5px;">
                            ${equipped ? 'Equipped' : 'Equip'}
                           </button>`
                        : ''
                    }
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div class="btn-row">
            <button id="btn-close-settings" class="btn-primary">Done</button>
          </div>
        </div>
      </div>
    `;
  }

  private attachDomListeners(): void {
    const on = (id: string, fn: () => void) => {
      document.getElementById(id)?.addEventListener('click', fn);
    };

    on('btn-create-room', () => this.createRoom('adventure'));
    on('btn-join-room', () => this.joinRoom(this.joinCodeInput));
    on('btn-how-to-play', () => {
      soundEngine.play('click');
      this.showHowToPlay = true;
      this.render();
    });
    on('btn-settings', () => {
      soundEngine.play('click');
      this.showSettings = true;
      this.render();
    });
    on('btn-close-howto', () => {
      soundEngine.play('click');
      this.showHowToPlay = false;
      this.render();
    });
    on('btn-close-settings', () => {
      soundEngine.play('click');
      this.showSettings = false;
      this.render();
    });

    const nameEl = document.getElementById('input-player-name') as HTMLInputElement | null;
    nameEl?.addEventListener('input', () => {
      this.prefs.playerName = nameEl.value.slice(0, 18);
      savePrefs(this.prefs);
    });

    const codeEl = document.getElementById('input-room-code') as HTMLInputElement | null;
    codeEl?.addEventListener('input', () => {
      this.joinCodeInput = codeEl.value.toUpperCase();
    });

    on('btn-copy-invite', async () => {
      if (!this.room) return;
      soundEngine.play('click');
      const link = await crazyGames.getInviteLink(this.room.roomCode, this.room.mode);
      try {
        await navigator.clipboard.writeText(link);
        this.showToast('Invite link copied! Send it to your friend.');
      } catch {
        this.showToast(`Share Room Code: ${this.room.roomCode}`);
      }
    });

    on('btn-leave-room', () => this.leaveRoom());
    on('btn-pick-mover', () => {
      soundEngine.play('click');
      socket.emit('select_role', { role: 'mover' });
    });
    on('btn-pick-arms', () => {
      soundEngine.play('click');
      socket.emit('select_role', { role: 'arms' });
    });
    on('btn-toggle-ready', () => {
      soundEngine.play('click');
      const me = this.room?.players.find((p) => p.playerId === this.localPlayerId);
      socket.emit('toggle_ready', { ready: !me?.ready });
    });
    on('btn-start-game', () => {
      soundEngine.unlock();
      soundEngine.play('click');
      socket.emit('start_game');
    });

    document.getElementById('select-mode')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value as GameMode;
      socket.emit('update_room_config', { mode: val });
    });
    document.getElementById('select-level')?.addEventListener('change', (e) => {
      const idx = Number((e.target as HTMLSelectElement).value);
      socket.emit('update_room_config', { levelIndex: idx });
    });
    document.getElementById('select-chaos')?.addEventListener('change', (e) => {
      const idx = Number((e.target as HTMLSelectElement).value);
      socket.emit('update_room_config', { chaosVariant: idx });
    });

    on('btn-pause', () => {
      soundEngine.play('click');
      this.showPauseMenu = true;
      socket.emit('pause_game', { paused: true });
      this.render();
    });
    on('btn-resume', () => {
      soundEngine.play('click');
      this.showPauseMenu = false;
      socket.emit('pause_game', { paused: false });
      this.render();
    });
    on('btn-pause-retry', () => {
      soundEngine.play('click');
      this.showPauseMenu = false;
      socket.emit('retry_level');
    });
    on('btn-pause-howto', () => {
      soundEngine.play('click');
      this.showHowToPlay = true;
      this.render();
    });
    on('btn-pause-settings', () => {
      soundEngine.play('click');
      this.showSettings = true;
      this.render();
    });
    on('btn-pause-lobby', () => {
      soundEngine.play('click');
      this.showPauseMenu = false;
      socket.emit('return_lobby');
    });
    on('btn-return-lobby-dc', () => {
      soundEngine.play('click');
      socket.emit('return_lobby');
    });

    on('btn-next-level', async () => {
      soundEngine.play('click');
      await crazyGames.requestMidgameAd(
        () => soundEngine.setAdMuted(true),
        () => soundEngine.setAdMuted(false)
      );
      socket.emit('next_level');
    });
    on('btn-rematch', async () => {
      soundEngine.play('click');
      await crazyGames.requestMidgameAd(
        () => soundEngine.setAdMuted(true),
        () => soundEngine.setAdMuted(false)
      );
      socket.emit('retry_level');
    });
    on('btn-retry', () => {
      soundEngine.play('click');
      socket.emit('retry_level');
    });
    on('btn-result-lobby', () => {
      soundEngine.play('click');
      socket.emit('return_lobby');
    });

    // Settings controls
    document.getElementById('range-music')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value) / 100;
      this.prefs.musicVolume = v;
      soundEngine.setMusicVolume(v);
      savePrefs(this.prefs);
    });
    document.getElementById('range-sfx')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value) / 100;
      this.prefs.sfxVolume = v;
      soundEngine.setSfxVolume(v);
      savePrefs(this.prefs);
    });
    document.getElementById('chk-mute')?.addEventListener('change', (e) => {
      const muted = (e.target as HTMLInputElement).checked;
      this.prefs.muted = muted;
      soundEngine.setUserMuted(muted);
      savePrefs(this.prefs);
    });
    document.getElementById('chk-touch')?.addEventListener('change', (e) => {
      this.forceTouchControls = (e.target as HTMLInputElement).checked;
      this.render();
    });

    document.querySelectorAll<HTMLElement>('.btn-cosmetic').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.cosmetic as CosmeticId;
        const set = new Set(this.prefs.equippedCosmetics);
        if (set.has(cid)) set.delete(cid);
        else set.add(cid);
        this.prefs.equippedCosmetics = Array.from(set);
        savePrefs(this.prefs);
        if (this.room) {
          socket.emit('update_cosmetics', { cosmetics: this.prefs.equippedCosmetics });
        }
        this.render();
      });
    });

    // Emotes
    document.querySelectorAll<HTMLElement>('.emote-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const expr = btn.dataset.emote as CharacterExpression;
        const label = btn.dataset.label || '';
        socket.emit('send_emote', { expr, label });
      });
    });

    // Mobile Touch Controls
    const moverState = { left: false, right: false, up: false, down: false, jump: false, sprint: false };
    document.querySelectorAll<HTMLElement>('#touch-mover .touch-btn').forEach((btn) => {
      const key = btn.dataset.m as keyof typeof moverState;
      const set = (val: boolean) => {
        moverState[key] = val;
        this.scene.setTouchState({ mover: { ...moverState } });
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        set(true);
      });
      btn.addEventListener('pointerup', () => set(false));
      btn.addEventListener('pointercancel', () => set(false));
      btn.addEventListener('pointerleave', () => set(false));
    });

    const armsState = { aimX: 0, aimY: 0, grab: false, throwRequested: false };
    document.querySelectorAll<HTMLElement>('#touch-arms .touch-btn').forEach((btn) => {
      const act = btn.dataset.a;
      const set = (val: boolean) => {
        if (act === 'left') armsState.aimX = val ? -1 : 0;
        if (act === 'right') armsState.aimX = val ? 1 : 0;
        if (act === 'up') armsState.aimY = val ? -1 : 0;
        if (act === 'down') armsState.aimY = val ? 1 : 0;
        if (act === 'grab') {
          armsState.grab = val;
          if (val) armsState.throwRequested = false;
        }
        this.scene.setTouchState({ arms: { ...armsState } });
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        set(true);
      });
      btn.addEventListener('pointerup', () => set(false));
      btn.addEventListener('pointercancel', () => set(false));
      btn.addEventListener('pointerleave', () => set(false));
    });
  }

  private escape(s: string): string {
    return s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
