import { GameMode } from '@two-hands/shared';

interface CrazyGamesSDKWindow extends Window {
  CrazyGames?: {
    SDK?: {
      init: () => Promise<void>;
      user: {
        getUser: () => Promise<{ username: string; profilePictureUrl?: string } | null>;
      };
      game: {
        loadingStart?: () => void;
        loadingStop?: () => void;
        gameplayStart: () => void;
        gameplayStop: () => void;
        happytime?: () => void;
        isInstantMultiplayer?: boolean;
        settings?: {
          muteAudio?: boolean;
          disableChat?: boolean;
        };
        addSettingsChangeListener?: (
          cb: (settings: { muteAudio?: boolean; disableChat?: boolean }) => void
        ) => void;
        updateRoom: (data: {
          roomId?: string;
          isJoinable: boolean;
          inviteParams?: Record<string, string>;
        }) => void;
        leftRoom: () => void;
        inviteLink: (params: Record<string, string>) => Promise<string> | string;
        getInviteParam: (key: string) => string | null;
        addJoinRoomListener?: (cb: (inviteParams: Record<string, string>) => void) => void;
      };
      ad: {
        requestAd: (
          type: 'midgame' | 'rewarded',
          callbacks: {
            adStarted?: () => void;
            adFinished?: () => void;
            adError?: (error: unknown) => void;
          }
        ) => void;
      };
    };
  };
}

class CrazyGamesBridge {
  private initialized = false;
  private sdkAvailable = false;
  private platformMuteAudio = false;
  private platformDisableChat = false;
  private muteListeners = new Set<(muted: boolean) => void>();
  private chatDisableListeners = new Set<(disabled: boolean) => void>();
  private joinRoomListeners = new Set<(roomCode: string) => void>();
  private gameplayActive = false;

  public async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    const enabled = import.meta.env.VITE_ENABLE_CRAZYGAMES_SDK !== 'false';
    const w = window as CrazyGamesSDKWindow;

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('muteAudio') === 'true') {
      this.platformMuteAudio = true;
    }
    if (urlParams.get('disableChat') === 'true') {
      this.platformDisableChat = true;
    }

    if (!enabled || !w.CrazyGames?.SDK) {
      this.sdkAvailable = false;
      return;
    }

    try {
      await w.CrazyGames.SDK.init();
      this.sdkAvailable = true;

      const settings = w.CrazyGames.SDK.game.settings;
      if (settings?.muteAudio) {
        this.platformMuteAudio = true;
        this.notifyMute();
      }
      if (settings?.disableChat) {
        this.platformDisableChat = true;
        this.notifyChatDisable();
      }

      w.CrazyGames.SDK.game.addSettingsChangeListener?.((newSettings) => {
        const nextMute = Boolean(newSettings.muteAudio);
        const nextDisableChat = Boolean(newSettings.disableChat);
        if (nextMute !== this.platformMuteAudio) {
          this.platformMuteAudio = nextMute;
          this.notifyMute();
        }
        if (nextDisableChat !== this.platformDisableChat) {
          this.platformDisableChat = nextDisableChat;
          this.notifyChatDisable();
        }
      });

      w.CrazyGames.SDK.game.addJoinRoomListener?.((params) => {
        const code = params?.roomId || params?.roomCode;
        if (code) {
          this.joinRoomListeners.forEach((cb) => cb(code.toUpperCase()));
        }
      });
    } catch {
      this.sdkAvailable = false;
    }
  }

  public isSdkActive(): boolean {
    return this.sdkAvailable;
  }

  public isPlatformAudioMuted(): boolean {
    return this.platformMuteAudio;
  }

  public isChatDisabled(): boolean {
    return this.platformDisableChat;
  }

  public onMuteChange(cb: (muted: boolean) => void): () => void {
    this.muteListeners.add(cb);
    return () => this.muteListeners.delete(cb);
  }

  public onChatDisableChange(cb: (disabled: boolean) => void): () => void {
    this.chatDisableListeners.add(cb);
    return () => this.chatDisableListeners.delete(cb);
  }

  public onPlatformJoinRoom(cb: (roomCode: string) => void): () => void {
    this.joinRoomListeners.add(cb);
    return () => this.joinRoomListeners.delete(cb);
  }

  private notifyMute(): void {
    this.muteListeners.forEach((cb) => cb(this.platformMuteAudio));
  }

  private notifyChatDisable(): void {
    this.chatDisableListeners.forEach((cb) => cb(this.platformDisableChat));
  }

  public async getUsername(): Promise<string | null> {
    const w = window as CrazyGamesSDKWindow;
    if (!this.sdkAvailable || !w.CrazyGames?.SDK?.user) return null;
    try {
      const user = await w.CrazyGames.SDK.user.getUser();
      return user?.username ?? null;
    } catch {
      return null;
    }
  }

  public isInstantMultiplayer(): boolean {
    const w = window as CrazyGamesSDKWindow;
    return Boolean(this.sdkAvailable && w.CrazyGames?.SDK?.game?.isInstantMultiplayer);
  }

  public getInviteRoomCode(): string | null {
    const urlParams = new URLSearchParams(window.location.search);
    const urlRoom = urlParams.get('room') || urlParams.get('roomId');
    if (urlRoom) return urlRoom.trim().toUpperCase();

    const w = window as CrazyGamesSDKWindow;
    if (!this.sdkAvailable || !w.CrazyGames?.SDK?.game?.getInviteParam) return null;
    try {
      const param =
        w.CrazyGames.SDK.game.getInviteParam('roomId') ||
        w.CrazyGames.SDK.game.getInviteParam('room');
      return param ? param.trim().toUpperCase() : null;
    } catch {
      return null;
    }
  }

  public updateRoom(roomCode: string, isJoinable: boolean, mode?: GameMode): void {
    const w = window as CrazyGamesSDKWindow;
    if (!this.sdkAvailable || !w.CrazyGames?.SDK?.game?.updateRoom) return;
    try {
      w.CrazyGames.SDK.game.updateRoom({
        roomId: roomCode,
        isJoinable,
        inviteParams: {
          roomId: roomCode,
          ...(mode ? { mode } : {}),
        },
      });
    } catch {
      // Ignore outside portal
    }
  }

  public leftRoom(): void {
    const w = window as CrazyGamesSDKWindow;
    if (!this.sdkAvailable || !w.CrazyGames?.SDK?.game?.leftRoom) return;
    try {
      w.CrazyGames.SDK.game.leftRoom();
    } catch {
      // Ignore
    }
  }

  public async getInviteLink(roomCode: string, mode: GameMode): Promise<string> {
    const fallbackUrl = new URL(window.location.href);
    fallbackUrl.searchParams.set('room', roomCode);

    const w = window as CrazyGamesSDKWindow;
    if (!this.sdkAvailable || !w.CrazyGames?.SDK?.game?.inviteLink) {
      return fallbackUrl.toString();
    }
    try {
      const link = await Promise.resolve(
        w.CrazyGames.SDK.game.inviteLink({
          roomId: roomCode,
          mode,
        })
      );
      return link || fallbackUrl.toString();
    } catch {
      return fallbackUrl.toString();
    }
  }

  public loadingStart(): void {
    const w = window as CrazyGamesSDKWindow;
    if (!this.sdkAvailable || !w.CrazyGames?.SDK?.game?.loadingStart) return;
    try {
      w.CrazyGames.SDK.game.loadingStart();
    } catch {
      // Ignore
    }
  }

  public loadingStop(): void {
    const w = window as CrazyGamesSDKWindow;
    if (!this.sdkAvailable || !w.CrazyGames?.SDK?.game?.loadingStop) return;
    try {
      w.CrazyGames.SDK.game.loadingStop();
    } catch {
      // Ignore
    }
  }

  public happytime(): void {
    const w = window as CrazyGamesSDKWindow;
    if (!this.sdkAvailable || !w.CrazyGames?.SDK?.game?.happytime) return;
    try {
      w.CrazyGames.SDK.game.happytime();
    } catch {
      // Ignore
    }
  }

  public gameplayStart(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    const w = window as CrazyGamesSDKWindow;
    if (!this.sdkAvailable || !w.CrazyGames?.SDK?.game?.gameplayStart) return;
    try {
      w.CrazyGames.SDK.game.gameplayStart();
    } catch {
      // Ignore
    }
  }

  public gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    const w = window as CrazyGamesSDKWindow;
    if (!this.sdkAvailable || !w.CrazyGames?.SDK?.game?.gameplayStop) return;
    try {
      w.CrazyGames.SDK.game.gameplayStop();
    } catch {
      // Ignore
    }
  }

  /**
   * Only called between completed levels or matches — never during active gameplay.
   * Disabled in Basic Launch builds unless VITE_ENABLE_CRAZYGAMES_ADS === 'true'.
   */
  public requestMidgameAd(onPauseAudio: () => void, onResumeAudio: () => void): Promise<void> {
    if (import.meta.env.VITE_ENABLE_CRAZYGAMES_ADS !== 'true') {
      return Promise.resolve();
    }
    const w = window as CrazyGamesSDKWindow;
    if (!this.sdkAvailable || !w.CrazyGames?.SDK?.ad?.requestAd) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      try {
        w.CrazyGames!.SDK!.ad.requestAd('midgame', {
          adStarted: () => onPauseAudio(),
          adFinished: () => {
            onResumeAudio();
            resolve();
          },
          adError: () => {
            onResumeAudio();
            resolve();
          },
        });
      } catch {
        onResumeAudio();
        resolve();
      }
    });
  }
}

export const crazyGames = new CrazyGamesBridge();
