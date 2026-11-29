/**
 * Mereb Cloud - Minimal Developer Console
 * Focused on live multiplayer traction, instant AI/SDK integration, and leaderboard data.
 */
import { auth, CLOUD_EDGE_HOST } from './auth.js';

export class DashboardUI {
  constructor({ onNavigateHome, onLaunchGame }) {
    this.onNavigateHome = onNavigateHome;
    this.onLaunchGame = onLaunchGame;
    this.element = document.createElement('div');
    this.element.className = 'dashboard-root';

    this.currentView = 'overview'; // 'overview' | 'detail'
    this.selectedGameId = null;
    this.activeCodeTab = 'js'; // 'js' | 'godot' | 'unity'
    this.searchQuery = '';
    this.leaderboard = [];
    this.leaderboardLoadedFor = null;
    this.userMenuOpen = false;
    this.pollInterval = null;

    this._onDocumentClick = (e) => {
      if (this.userMenuOpen && !e.target.closest('.user-menu-wrap')) {
        this.userMenuOpen = false;
        const menu = this.element.querySelector('#user-dropdown-menu');
        if (menu) menu.classList.remove('open');
      }
    };
    document.addEventListener('click', this._onDocumentClick);

    auth.onChange(() => {
      this._processPendingClaimIfReady();
      this.render();
    });

    if (auth.isSignedIn()) {
      auth.syncWithEdge().then(() => {
        this._processPendingClaimIfReady();
        this.render();
      });
    }

    this.pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible' && auth.isSignedIn()) {
        auth.syncWithEdge();
      }
    }, 6000);

    this.render();
  }

  getElement() {
    return this.element;
  }

  destroy() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    document.removeEventListener('click', this._onDocumentClick);
  }

  async _processPendingClaimIfReady() {
    const pending = auth.getPendingClaim();
    if (!pending || !auth.isSignedIn() || this._claimingPending) return;
    this._claimingPending = true;
    try {
      const claimed = await auth.claimApp(pending.appId, pending.claimToken);
      this._showToast(`Claimed "${claimed.name || pending.appId}" into your console.`);
      this.selectedGameId = claimed.id;
      this.currentView = 'detail';
      this.leaderboardLoadedFor = null;
      this.render();
    } catch (err) {
      this._showToast(err.message || 'Could not claim game', 'error');
      auth.clearPendingClaim();
    } finally {
      this._claimingPending = false;
    }
  }

  async _loadLeaderboard(appId) {
    if (!appId) return;
    this.leaderboardLoadedFor = appId;
    try {
      this.leaderboard = await auth.fetchLeaderboard(appId);
    } catch {
      this.leaderboard = [];
    }
    this.render();
  }

  _escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  render() {
    const user = auth.getUser();
    const games = auth.getGames();
    const activeRooms = auth.getActiveRooms();
    const plan = auth.getPlan();
    const selectedGame = games.find(g => g.id === this.selectedGameId) || null;

    if (this.currentView === 'detail' && !selectedGame) {
      this.currentView = 'overview';
    }

    if (this.currentView === 'detail' && selectedGame && this.leaderboardLoadedFor !== selectedGame.id) {
      this._loadLeaderboard(selectedGame.id);
    }

    const filteredGames = games.filter(g =>
      (g.name || '').toLowerCase().includes(this.searchQuery.toLowerCase()) ||
      (g.id || '').toLowerCase().includes(this.searchQuery.toLowerCase())
    );

    const planLabel = plan === 'free' ? 'Free Forever' : plan.charAt(0).toUpperCase() + plan.slice(1);

    this.element.innerHTML = `
      <div class="dash-shell">
        <header class="dash-header">
          <div class="dash-header-inner">
            <div class="dash-brand" id="btn-dash-home" title="Back to Landing Page">
              <div class="dash-brand-icon">M</div>
              <div class="brand-titles">
                <span class="dash-logo-text">MEREB</span>
              </div>
            </div>

            <div class="dash-header-right">
              ${auth.isSignedIn() ? `
                <div class="user-menu-wrap">
                  <button class="user-pill-btn" id="btn-user-menu" type="button" aria-expanded="${this.userMenuOpen}">
                    <img src="${this._escapeHtml(user.avatar || 'https://api.dicebear.com/7.x/identicon/svg?seed=' + (user.username || 'user'))}" alt="Avatar" class="user-avatar" />
                    <span class="user-name">@${this._escapeHtml(user.username)}</span>
                    <svg class="user-chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>
                  </button>
                  <div class="user-dropdown ${this.userMenuOpen ? 'open' : ''}" id="user-dropdown-menu">
                    <div class="user-dropdown-meta">
                      <span class="user-dropdown-label">Plan</span>
                      <span class="user-dropdown-plan">${planLabel}</span>
                    </div>
                    <div class="user-dropdown-divider"></div>
                    <button class="user-dropdown-item" id="btn-menu-home" type="button">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
                      <span>Landing Page</span>
                    </button>
                    <button class="user-dropdown-item danger" id="btn-dash-logout" type="button">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              ` : `
                <button class="origin-btn origin-btn-primary origin-btn-sm" id="btn-dash-auth" type="button">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>
                  <span>Log in with GitHub</span>
                </button>
              `}
            </div>
          </div>
        </header>

        <main class="dash-content-area">
          ${this.currentView === 'overview'
            ? this._renderOverviewView({ games, filteredGames, activeRooms })
            : this._renderDetailView({ game: selectedGame, activeRooms })
          }
        </main>
      </div>
    `;

    this._bindEvents();
  }

  _renderOverviewView({ games, filteredGames, activeRooms }) {
    const pendingClaim = auth.getPendingClaim();

    if (games.length === 0) {
      return `
        <div class="dash-overview-clean">
          ${pendingClaim ? `
            <div class="claim-banner-clean">
              <div>
                <strong>Game ready to claim:</strong> <code>${this._escapeHtml(pendingClaim.appId)}</code>
              </div>
              <button class="origin-btn origin-btn-primary origin-btn-sm" id="btn-claim-pending-now" type="button">
                ${auth.isSignedIn() ? 'Claim Now' : 'Sign in to Claim'}
              </button>
            </div>
          ` : ''}

          <div class="dash-empty-card">
            <div class="dash-empty-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
            </div>
            <h2>No games in your console yet</h2>
            <p>Create a multiplayer endpoint to get your App ID and AI prompt, or claim a game you already integrated.</p>
            <div class="dash-empty-actions">
              <button class="origin-btn origin-btn-primary" id="btn-add-game-modal" type="button">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                <span>Create Game</span>
              </button>
              <button class="origin-btn" id="btn-claim-game-modal" type="button">
                <span>Claim existing App ID</span>
              </button>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="dash-overview-clean">
        ${pendingClaim ? `
          <div class="claim-banner-clean">
            <div>
              <strong>Game ready to claim:</strong> <code>${this._escapeHtml(pendingClaim.appId)}</code>
            </div>
            <button class="origin-btn origin-btn-primary origin-btn-sm" id="btn-claim-pending-now" type="button">
              ${auth.isSignedIn() ? 'Claim Now' : 'Sign in to Claim'}
            </button>
          </div>
        ` : ''}

        <div class="games-section-bar">
          <div class="section-title-group">
            <h1 class="section-title">Your Games</h1>
          </div>

          <div class="games-bar-right">
            ${games.length > 1 ? `
              <div class="search-input-wrap">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                <input type="text" id="games-search-input" class="games-search-input" placeholder="Search games..." value="${this._escapeHtml(this.searchQuery)}" />
              </div>
            ` : ''}

            <button class="origin-btn origin-btn-primary" id="btn-add-game-modal" type="button">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
              <span>New Game</span>
            </button>
          </div>
        </div>

        <div class="games-list-view">
          ${filteredGames.length === 0 ? `
            <div class="dash-empty-card" style="padding: 36px;">
              <p style="margin: 0;">No games match "${this._escapeHtml(this.searchQuery)}".</p>
            </div>
          ` : filteredGames.map(game => {
            const gameRooms = activeRooms.filter(r => r.appId === game.id);
            const ccu = game.activeCCU ?? gameRooms.reduce((sum, r) => sum + (r.playerCount || 0), 0);
            const roomCount = game.activeRooms ?? gameRooms.length;
            return `
              <div class="game-row-card" data-game-id="${this._escapeHtml(game.id)}">
                <div class="game-row-left">
                  <div class="game-avatar-box">
                    <span>${this._escapeHtml((game.name || 'G').charAt(0).toUpperCase())}</span>
                  </div>
                  <div class="game-meta">
                    <div class="game-title-row">
                      <h3 class="game-title">${this._escapeHtml(game.name)}</h3>
                      <span class="game-status-pill">Live</span>
                    </div>
                    <div class="game-id-row">
                      <code>${this._escapeHtml(game.id)}</code>
                      <span>•</span>
                      <span>${ccu} online</span>
                      <span>•</span>
                      <span>${roomCount} ${roomCount === 1 ? 'room' : 'rooms'}</span>
                    </div>
                  </div>
                </div>

                <div class="game-row-actions">
                  <button class="origin-copy-pill btn-copy-app-id" data-app-id="${this._escapeHtml(game.id)}" type="button">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                    <span>Copy App ID</span>
                  </button>

                  <button class="origin-btn origin-btn-sm btn-open-detail" data-game-id="${this._escapeHtml(game.id)}" type="button">
                    <span>Open</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  _renderDetailView({ game, activeRooms }) {
    if (!game) return '';

    const gameRooms = activeRooms.filter(r => r.appId === game.id);
    const liveCCU = game.activeCCU ?? gameRooms.reduce((sum, r) => sum + (r.playerCount || 0), 0);
    const liveRoomCount = game.activeRooms ?? gameRooms.length;
    const aiPrompt = this._buildAiPrompt(game);
    const codeSnippet = this._buildCodeSnippet(game, this.activeCodeTab);

    return `
      <div class="dash-detail-clean">
        <!-- Breadcrumb & Title -->
        <div class="detail-top-bar">
          <div class="detail-title-wrap">
            <button class="origin-btn origin-btn-sm" id="btn-back-overview" type="button">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
              <span>All Games</span>
            </button>
            <h1 class="detail-game-title">${this._escapeHtml(game.name)}</h1>
            <button class="origin-copy-pill btn-copy-app-id" data-app-id="${this._escapeHtml(game.id)}" type="button" title="Copy App ID">
              <code>${this._escapeHtml(game.id)}</code>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
            </button>
          </div>
          <button class="origin-btn origin-btn-sm btn-danger-ghost" id="btn-delete-game" data-game-id="${this._escapeHtml(game.id)}" type="button">
            Delete Game
          </button>
        </div>

        <!-- 1. Live Traction -->
        <section class="dash-section-card">
          <div class="dash-section-head">
            <div>
              <h2>Live Traction</h2>
              <p>Real-time WebRTC P2P rooms and players connected through Cloudflare Edge.</p>
            </div>
            <span class="game-status-pill">Live Edge</span>
          </div>

          <div class="traction-metrics-row">
            <div class="traction-stat">
              <span class="traction-stat-label">Players Online (CCU)</span>
              <span class="traction-stat-val">${liveCCU}</span>
            </div>
            <div class="traction-stat">
              <span class="traction-stat-label">Active Rooms</span>
              <span class="traction-stat-val">${liveRoomCount}</span>
            </div>
          </div>

          <div class="rooms-table-wrap">
            ${gameRooms.length === 0 ? `
              <div class="rooms-empty-inline">
                No active rooms right now — players will appear here as soon as they connect.
              </div>
            ` : `
              <table class="dash-clean-table">
                <thead>
                  <tr>
                    <th>Room ID</th>
                    <th>Players</th>
                    <th>Edge Region</th>
                  </tr>
                </thead>
                <tbody>
                  ${gameRooms.map(r => `
                    <tr>
                      <td><code>${this._escapeHtml(r.roomId || r.id || 'room')}</code></td>
                      <td>${r.playerCount || 1}</td>
                      <td>${this._escapeHtml(r.region || r.edgePoP || 'Global Edge')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </section>

        <!-- 2. Instant Integration -->
        <section class="dash-section-card">
          <div class="dash-section-head">
            <div>
              <h2>Instant Integration</h2>
              <p>Paste the AI prompt into Cursor, Claude, or Windsurf, or use the SDK directly.</p>
            </div>
            <button class="origin-btn origin-btn-primary origin-btn-sm" id="btn-copy-ai-prompt" type="button">
              Copy AI Prompt
            </button>
          </div>

          <pre class="dash-code-box" id="ai-prompt-preview">${this._escapeHtml(aiPrompt)}</pre>

          <div class="sdk-snippet-block">
            <div class="sdk-tabs-row">
              <div class="sdk-tabs">
                <button class="sdk-tab-btn ${this.activeCodeTab === 'js' ? 'active' : ''}" data-code-tab="js" type="button">JavaScript / Three.js</button>
                <button class="sdk-tab-btn ${this.activeCodeTab === 'godot' ? 'active' : ''}" data-code-tab="godot" type="button">Godot 4</button>
                <button class="sdk-tab-btn ${this.activeCodeTab === 'unity' ? 'active' : ''}" data-code-tab="unity" type="button">Unity WebGL</button>
              </div>
              <button class="origin-copy-pill" id="btn-copy-sdk-code" type="button">Copy Snippet</button>
            </div>
            <pre class="dash-code-box" id="sdk-code-preview">${this._escapeHtml(codeSnippet)}</pre>
          </div>
        </section>

        <!-- 3. Leaderboard Data -->
        <section class="dash-section-card">
          <div class="dash-section-head">
            <div>
              <h2>Leaderboard</h2>
              <p>Top player scores stored for <code>${this._escapeHtml(game.id)}</code>.</p>
            </div>
            <div style="display: flex; gap: 8px;">
              <button class="origin-btn origin-btn-sm" id="btn-refresh-leaderboard" type="button">Refresh</button>
              ${this.leaderboard.length > 0 ? `
                <button class="origin-btn origin-btn-sm btn-danger-ghost" id="btn-clear-leaderboard" type="button">Clear</button>
              ` : ''}
            </div>
          </div>

          ${this.leaderboard.length === 0 ? `
            <div class="rooms-empty-inline">
              No scores recorded yet. Submit scores via <code>POST ${CLOUD_EDGE_HOST}/api/apps/${this._escapeHtml(game.id)}/leaderboard</code>.
            </div>
          ` : `
            <table class="dash-clean-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Player</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                ${this.leaderboard.map((entry, idx) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td>${this._escapeHtml(entry.player || 'Anonymous')}</td>
                    <td><strong>${this._escapeHtml(entry.score ?? 0)}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `}
        </section>
      </div>
    `;
  }

  _buildAiPrompt(game) {
    return `Add real-time WebRTC P2P multiplayer to this game using Mereb Engine.
App ID: ${game.id}
Signaling Endpoint: ${CLOUD_EDGE_HOST}
SDK: ${CLOUD_EDGE_HOST}/sdk.js

Instructions:
1. Load Mereb SDK from ${CLOUD_EDGE_HOST}/sdk.js (or connect via WebSocket to ${CLOUD_EDGE_HOST.replace(/^http/, 'ws')}/matchmaking?appId=${game.id}).
2. Matchmake players into rooms automatically and sync player positions/actions over WebRTC DataChannels.
3. Submit end-of-match scores to POST ${CLOUD_EDGE_HOST}/api/apps/${game.id}/leaderboard with { player, score }.`;
  }

  _buildCodeSnippet(game, tab) {
    if (tab === 'godot') {
      return `# Godot 4 WebSocket Signaling
var ws := WebSocketPeer.new()
func _ready():
    ws.connect_to_url("${CLOUD_EDGE_HOST.replace(/^http/, 'ws')}/matchmaking?appId=${game.id}")`;
    }
    if (tab === 'unity') {
      return `// Unity WebGL / C# Signaling Endpoint
string appId = "${game.id}";
string signalingUrl = "${CLOUD_EDGE_HOST.replace(/^http/, 'ws')}/matchmaking?appId=" + appId;`;
    }
    return `import { MerebClient } from '${CLOUD_EDGE_HOST}/sdk.js';

const net = new MerebClient({ appId: '${game.id}' });
await net.joinOrCreate('default-room');
net.on('state', (peerId, state) => updateRemotePlayer(peerId, state));`;
  }

  _bindEvents() {
    // Logo -> Landing Page
    this.element.querySelector('#btn-dash-home')?.addEventListener('click', () => {
      if (this.onNavigateHome) this.onNavigateHome();
    });

    // User dropdown toggle
    this.element.querySelector('#btn-user-menu')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.userMenuOpen = !this.userMenuOpen;
      const menu = this.element.querySelector('#user-dropdown-menu');
      if (menu) menu.classList.toggle('open', this.userMenuOpen);
    });

    // Dropdown: Landing Page
    this.element.querySelector('#btn-menu-home')?.addEventListener('click', () => {
      this.userMenuOpen = false;
      if (this.onNavigateHome) this.onNavigateHome();
    });

    // Dropdown: Sign Out
    this.element.querySelector('#btn-dash-logout')?.addEventListener('click', async () => {
      this.userMenuOpen = false;
      await auth.logout();
      if (this.onNavigateHome) this.onNavigateHome();
    });

    // GitHub Login
    this.element.querySelector('#btn-dash-auth')?.addEventListener('click', async () => {
      try {
        await auth.loginWithGithub();
      } catch (err) {
        this._showToast(err.message || 'Sign in failed', 'error');
      }
    });

    // Pending claim banner CTA
    this.element.querySelector('#btn-claim-pending-now')?.addEventListener('click', async () => {
      if (!auth.isSignedIn()) {
        try {
          await auth.loginWithGithub();
        } catch (err) {
          this._showToast(err.message || 'Sign in failed', 'error');
        }
      } else {
        await this._processPendingClaimIfReady();
      }
    });

    // Search
    const searchInput = this.element.querySelector('#games-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        const pos = e.target.selectionStart;
        this.render();
        const nextInput = this.element.querySelector('#games-search-input');
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(pos, pos);
        }
      });
    }

    // Create / Claim modals
    this.element.querySelector('#btn-add-game-modal')?.addEventListener('click', () => {
      this._openCreateOrClaimModal('create');
    });

    this.element.querySelector('#btn-claim-game-modal')?.addEventListener('click', () => {
      this._openCreateOrClaimModal('claim');
    });

    // Open game detail
    this.element.querySelectorAll('.btn-open-detail').forEach(btn => {
      btn.addEventListener('click', () => {
        this.selectedGameId = btn.dataset.gameId;
        this.currentView = 'detail';
        this.leaderboardLoadedFor = null;
        this.render();
      });
    });

    // Copy App ID
    this.element.querySelectorAll('.btn-copy-app-id').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(btn.dataset.appId);
        this._showToast(`Copied ${btn.dataset.appId}`);
      });
    });

    // Back to overview
    this.element.querySelector('#btn-back-overview')?.addEventListener('click', () => {
      this.currentView = 'overview';
      this.render();
    });

    // Copy AI Prompt
    this.element.querySelector('#btn-copy-ai-prompt')?.addEventListener('click', () => {
      const pre = this.element.querySelector('#ai-prompt-preview');
      if (pre) {
        navigator.clipboard.writeText(pre.textContent);
        this._showToast('AI prompt copied to clipboard');
      }
    });

    // SDK Code tabs & copy
    this.element.querySelectorAll('[data-code-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeCodeTab = btn.dataset.codeTab;
        this.render();
      });
    });

    this.element.querySelector('#btn-copy-sdk-code')?.addEventListener('click', () => {
      const pre = this.element.querySelector('#sdk-code-preview');
      if (pre) {
        navigator.clipboard.writeText(pre.textContent);
        this._showToast('Code snippet copied');
      }
    });

    // Leaderboard refresh & clear
    this.element.querySelector('#btn-refresh-leaderboard')?.addEventListener('click', () => {
      if (this.selectedGameId) {
        this._loadLeaderboard(this.selectedGameId);
      }
    });

    this.element.querySelector('#btn-clear-leaderboard')?.addEventListener('click', async () => {
      if (!this.selectedGameId) return;
      await auth.clearLeaderboard(this.selectedGameId);
      this.leaderboard = [];
      this._showToast('Leaderboard cleared');
      this.render();
    });

    // Delete game
    this.element.querySelector('#btn-delete-game')?.addEventListener('click', async (e) => {
      const gameId = e.currentTarget.dataset.gameId;
      if (!confirm(`Delete "${gameId}"? This cannot be undone.`)) return;
      try {
        await auth.deleteApp(gameId);
        this.currentView = 'overview';
        this.selectedGameId = null;
        this._showToast('Game deleted');
        this.render();
      } catch (err) {
        this._showToast(err.message || 'Could not delete game', 'error');
      }
    });
  }

  _openCreateOrClaimModal(initialMode = 'create') {
    const check = auth.canAddGame();
    if (!check.allowed) {
      this._openUpgradeModal(check.message);
      return;
    }

    let mode = initialMode;
    const overlay = document.createElement('div');
    overlay.className = 'dash-modal-overlay';

    const renderModal = () => {
      overlay.innerHTML = `
        <div class="dash-modal-card">
          <div class="dash-modal-tabs">
            <button type="button" class="dash-modal-tab ${mode === 'create' ? 'active' : ''}" data-mode="create">New Game</button>
            <button type="button" class="dash-modal-tab ${mode === 'claim' ? 'active' : ''}" data-mode="claim">Claim App ID</button>
          </div>

          ${mode === 'create' ? `
            <h3>Create Multiplayer Game</h3>
            <p class="dash-modal-desc">Generates an App ID and ready-to-use AI prompt for your game.</p>
            <input type="text" id="modal-game-name" class="dash-modal-input" placeholder="e.g. Neon Drift Arena" autofocus />
            <div class="dash-modal-actions">
              <button type="button" class="origin-btn origin-btn-sm" id="modal-cancel">Cancel</button>
              <button type="button" class="origin-btn origin-btn-primary origin-btn-sm" id="modal-submit">Create Game</button>
            </div>
          ` : `
            <h3>Claim Existing Game</h3>
            <p class="dash-modal-desc">Paste the App ID and Claim Token generated by your AI integration prompt.</p>
            <input type="text" id="modal-claim-id" class="dash-modal-input" placeholder="App ID (e.g. app_abc123)" />
            <input type="text" id="modal-claim-token" class="dash-modal-input" placeholder="Claim Token (optional if link used)" style="margin-top: 10px;" />
            <div class="dash-modal-actions">
              <button type="button" class="origin-btn origin-btn-sm" id="modal-cancel">Cancel</button>
              <button type="button" class="origin-btn origin-btn-primary origin-btn-sm" id="modal-submit">Claim Game</button>
            </div>
          `}
        </div>
      `;

      overlay.querySelectorAll('.dash-modal-tab').forEach(t => {
        t.addEventListener('click', () => {
          mode = t.dataset.mode;
          renderModal();
        });
      });

      overlay.querySelector('#modal-cancel')?.addEventListener('click', () => overlay.remove());

      overlay.querySelector('#modal-submit')?.addEventListener('click', async () => {
        const btn = overlay.querySelector('#modal-submit');
        btn.disabled = true;
        try {
          if (mode === 'create') {
            const name = overlay.querySelector('#modal-game-name')?.value?.trim();
            if (!name) throw new Error('Please enter a game name');
            const created = await auth.createApp(name);
            this.selectedGameId = created.id;
            this.currentView = 'detail';
            this.leaderboardLoadedFor = null;
            this._showToast(`Created "${created.name}"`);
          } else {
            const appId = overlay.querySelector('#modal-claim-id')?.value?.trim();
            const token = overlay.querySelector('#modal-claim-token')?.value?.trim() || '';
            if (!appId) throw new Error('Please enter an App ID');
            const claimed = await auth.claimApp(appId, token);
            this.selectedGameId = claimed.id;
            this.currentView = 'detail';
            this.leaderboardLoadedFor = null;
            this._showToast(`Claimed "${claimed.name || appId}"`);
          }
          overlay.remove();
          this.render();
        } catch (err) {
          this._showToast(err.message || 'Action failed', 'error');
          btn.disabled = false;
        }
      });
    };

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.remove();
    });

    renderModal();
    document.body.appendChild(overlay);
  }

  _openUpgradeModal(message) {
    const overlay = document.createElement('div');
    overlay.className = 'dash-modal-overlay';
    overlay.innerHTML = `
      <div class="dash-modal-card">
        <h3>Upgrade to Studio</h3>
        <p class="dash-modal-desc">${this._escapeHtml(message)}</p>
        <div class="dash-modal-actions">
          <button type="button" class="origin-btn origin-btn-sm" id="upgrade-close">Close</button>
          <button type="button" class="origin-btn origin-btn-primary origin-btn-sm" id="upgrade-cta">Upgrade ($15/mo)</button>
        </div>
      </div>
    `;
    overlay.querySelector('#upgrade-close')?.addEventListener('click', () => overlay.remove());
    overlay.querySelector('#upgrade-cta')?.addEventListener('click', () => {
      overlay.remove();
      this._showToast('Studio & Team billing is opening soon — your first game is free forever!');
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.remove();
    });
    document.body.appendChild(overlay);
  }

  _showToast(message, type = 'info') {
    const existing = document.querySelector('.dash-toast-clean');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `dash-toast-clean ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('fade-out');
      setTimeout(() => toast.remove(), 220);
    }, 3000);
  }
}
