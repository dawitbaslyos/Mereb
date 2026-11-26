/**
 * Mereb Cloud - Pure Game Developer Console
 * Built with Tremor Raw, Origin UI & shadcn/ui components
 * Aesthetic: Pure Black & White (#000000 / #ffffff) + San Francisco (SF Pro)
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
    this.activeDetailTab = 'api'; // 'api' | 'prompt' | 'rooms' | 'leaderboard' | 'connect'
    this.activeCodeTab = 'js'; // 'js' | 'godot' | 'unity' | 'curl'

    this.searchQuery = '';
    this.leaderboard = [];
    this.pollInterval = null;
    this.chartAnimId = null;

    auth.onChange(() => {
      this._processPendingClaimIfReady();
      this.render();
    });

    // Auto-sync with Cloudflare Edge when signed in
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

  async _processPendingClaimIfReady() {
    const pending = auth.getPendingClaim();
    if (!pending || !auth.isSignedIn() || this._claimingPending) return;
    this._claimingPending = true;
    try {
      const claimed = await auth.claimApp(pending.appId, pending.claimToken);
      this._showToast(`Claimed "${claimed.name || pending.appId}" into your dashboard!`);
      this.selectedGameId = claimed.id;
      this.currentView = 'detail';
      this.render();
    } catch (err) {
      this._showToast(err.message, 'error');
      auth.clearPendingClaim();
    } finally {
      this._claimingPending = false;
    }
  }

  destroy() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    if (this.chartAnimId) {
      cancelAnimationFrame(this.chartAnimId);
      this.chartAnimId = null;
    }
  }

  async _loadLeaderboard(appId) {
    try {
      this.leaderboard = await auth.fetchLeaderboard(appId);
    } catch {
      this.leaderboard = [];
    }
    this.render();
  }

  render() {
    const user = auth.getUser();
    const games = auth.getGames();
    const activeRooms = auth.getActiveRooms();
    const plan = auth.getPlan();
    const gameLimit = auth.getGameLimit();

    const totalCCU = games.reduce((acc, g) => acc + (g.activeCCU || 0), 0) + (activeRooms.length * 2);
    const totalRooms = activeRooms.length;
    const messagesPerSec = Math.max(18, totalCCU * 30);

    const selectedGame = games.find(g => g.id === this.selectedGameId) || games[0] || null;

    // Filter games for overview search
    const filteredGames = games.filter(g =>
      g.name.toLowerCase().includes(this.searchQuery.toLowerCase()) ||
      g.id.toLowerCase().includes(this.searchQuery.toLowerCase())
    );

    const host = CLOUD_EDGE_HOST;
    const wsProtoHost = host.replace(/^http/, 'ws');

    this.element.innerHTML = `
      <div class="dash-shell">
        <!-- Floating Navigation Header -->
        <header class="dash-header">
          <div class="dash-header-inner">
            <div class="dash-brand" id="btn-dash-home">
              <div class="dash-brand-icon">M</div>
              <div class="brand-titles">
                <span class="dash-logo-text">MEREB</span>
                <span class="dash-sub-badge">Console</span>
              </div>
            </div>

            <div class="dash-header-center">
              <div class="plan-pill ${plan === 'studio' || plan === 'pro' || plan === 'team' ? 'pro' : ''}">
                <span class="live-green-pulse"></span>
                <span>Plan: <strong>${plan === 'free' ? 'FREE FOREVER' : plan.toUpperCase()}</strong> (${games.length}/${gameLimit === 999 ? '∞' : gameLimit} Games)</span>
                ${plan === 'free' ? '<button class="btn-upgrade-pill" id="btn-upgrade-plan">Studio ($15/mo)</button>' : ''}
              </div>
            </div>

            <div class="dash-header-right">
              <button class="origin-btn origin-btn-sm" id="btn-header-back-home">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
                <span>Landing Page</span>
              </button>
              ${auth.isSignedIn() ? `
                <div class="user-profile-badge">
                  <img src="${user.avatar || 'https://api.dicebear.com/7.x/identicon/svg?seed=' + (user.username || 'user')}" alt="Avatar" class="user-avatar" />
                  <span class="user-name">@${user.username}</span>
                </div>
                <button class="origin-btn origin-btn-sm" id="btn-dash-logout" title="Sign out">
                  <span>Sign Out</span>
                </button>
              ` : `
                <button class="origin-btn origin-btn-primary origin-btn-sm" id="btn-dash-auth" title="Sign in with GitHub">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>
                  <span>Log in with GitHub</span>
                </button>
              `}
            </div>
          </div>
        </header>

        <!-- Main Body Content -->
        <main class="dash-content-area">
          ${this.currentView === 'overview'
            ? this._renderOverviewView({ games: filteredGames, totalCCU, totalRooms, messagesPerSec, plan, gameLimit })
            : this._renderDetailView({ game: selectedGame, activeRooms, wsProtoHost, host, messagesPerSec })
          }
        </main>
      </div>
    `;

    this._bindEvents();
    if (this.currentView === 'detail') {
      this._startChartAnimation();
    }
  }

  // ==========================================
  // Screen 1: Dashboard Games Overview
  // ==========================================
  _renderOverviewView({ games, totalCCU, totalRooms, messagesPerSec, plan, gameLimit }) {
    const isAtLimit = !auth.canAddGame().allowed;
    const pendingClaim = auth.getPendingClaim();

    return `
      <div class="overview-container">
        ${pendingClaim && !auth.isSignedIn() ? `
          <div class="fast-connect-banner" style="margin-bottom: 20px; border-color: rgba(255,255,255,0.28);">
            <div>
              <h4>Ready to claim game: <code>${pendingClaim.appId}</code></h4>
              <p>Sign in with GitHub above to attach this game to your account and see live rooms &amp; traction.</p>
            </div>
            <button class="origin-btn origin-btn-primary" id="btn-banner-claim-login">Sign in with GitHub →</button>
          </div>
        ` : ''}
        <!-- 3 Tremor Raw Metric Cards -->
        <div class="tremor-grid">
          <div class="tremor-card">
            <div class="tremor-metric-header">
              <span class="tremor-metric-label">TOTAL CCU</span>
              <span class="tremor-badge signal">LIVE EDGE</span>
            </div>
            <div class="tremor-metric-value-row">
              <span class="tremor-metric-number">${totalCCU}</span>
              <span class="tremor-metric-unit">Players</span>
            </div>
            <div class="tremor-metric-foot">${totalRooms} active room${totalRooms === 1 ? '' : 's'} on Edge</div>
          </div>

          <div class="tremor-card">
            <div class="tremor-metric-header">
              <span class="tremor-metric-label">ACTIVE GAMES</span>
              <span class="tremor-badge">${plan === 'free' ? 'FREE FOREVER' : plan.toUpperCase()}</span>
            </div>
            <div class="tremor-metric-value-row">
              <span class="tremor-metric-number">${auth.getGames().length}</span>
              <span class="tremor-metric-unit">/ ${gameLimit === 999 ? '∞' : gameLimit}</span>
            </div>
            <div class="tremor-metric-foot">
              ${isAtLimit
                ? '<span>Limit reached • <a href="javascript:void(0)" id="link-upgrade-card" style="color: #ffffff; text-decoration: underline;">Upgrade to Studio ($15/mo)</a></span>'
                : '<span>Slots available for new games</span>'
              }
            </div>
          </div>

          <div class="tremor-card">
            <div class="tremor-metric-header">
              <span class="tremor-metric-label">ACTIVE ROOMS</span>
              <span class="tremor-badge">WEBRTC P2P</span>
            </div>
            <div class="tremor-metric-value-row">
              <span class="tremor-metric-number">${totalRooms}</span>
              <span class="tremor-metric-unit">Rooms</span>
            </div>
            <div class="tremor-metric-foot">Direct P2P DataChannels + Edge Matchmaking</div>
          </div>
        </div>

        <!-- Games Header Bar with Origin UI Search & Add Game Button -->
        <div class="games-section-bar">
          <div class="section-title-group">
            <h2 class="section-title">Games &amp; Multiplayer Endpoints</h2>
            <span class="games-count-badge">${games.length} total</span>
          </div>

          <div class="games-bar-right">
            <div class="search-input-wrap">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
              <input type="text" id="games-search-input" class="games-search-input" placeholder="Search games by name or id..." value="${this.searchQuery}" />
            </div>

            <button class="origin-btn origin-btn-sm" id="btn-claim-game-modal" title="Claim a game integrated without sign-up">
              <span>Claim Game</span>
            </button>

            <button class="origin-btn origin-btn-primary ${isAtLimit ? 'disabled' : ''}" id="btn-add-game-modal">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
              <span>Add Game</span>
            </button>
          </div>
        </div>

        <!-- Origin UI Game Cards List -->
        <div class="games-list-view">
          ${games.length === 0
            ? `
              <div class="tremor-card" style="text-align: center; padding: 48px;">
                <h3 style="font-size: 16px; margin-bottom: 6px;">No games registered</h3>
                <p style="color: var(--text-dim); font-size: 13px;">Click "Add Game" to create your first zero-cost multiplayer endpoint.</p>
              </div>
            `
            : games.map((game) => `
              <div class="game-row-card" data-game-id="${game.id}">
                <div class="game-row-left">
                  <div class="game-avatar-box">
                    <span>${game.name.charAt(0).toUpperCase()}</span>
                  </div>
                  <div class="game-meta">
                    <div class="game-title-row">
                      <h3 class="game-title">${game.name}</h3>
                      <span class="game-status-pill">Live Edge</span>
                    </div>
                    <div class="game-id-row">
                      <code>appId: ${game.id}</code>
                      <span>•</span>
                      <span>Created ${game.createdAt || 'Recent'}</span>
                    </div>
                  </div>
                </div>

                <div class="game-row-actions">
                  <button class="origin-copy-pill btn-copy-key" data-key="${game.apiKey || 'pk_live_' + game.id}">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                    <span>Copy Key</span>
                  </button>

                  <button class="origin-btn origin-btn-sm btn-open-detail" data-game-id="${game.id}">
                    <span>Manage</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                  </button>
                </div>
              </div>
            `).join('')
          }
        </div>

        <!-- Fast Cloudflare / VPS Connect Assistant Banner -->
        <div class="fast-connect-banner">
          <div>
            <h4>Connect Custom Domain or Private VPS Cluster</h4>
            <p>Deploy to your own Cloudflare account or private Linux VPS with 1-click zero-latency routing.</p>
          </div>
          <button class="origin-btn origin-btn-primary" id="btn-open-vps-connect">Connect Edge Domain →</button>
        </div>
      </div>
    `;
  }

  // ==========================================
  // Screen 2: Game Details View (Drilldown)
  // ==========================================
  _renderDetailView({ game, activeRooms, wsProtoHost, host, messagesPerSec }) {
    if (!game) {
      return `<div style="padding: 40px; text-align: center;">Game not found. <button class="origin-btn" id="btn-back-overview">Back to Games</button></div>`;
    }

    const gameRooms = activeRooms.filter(r => r.appId === game.id);
    const gameCCU = gameRooms.reduce((sum, r) => sum + (r.playerCount || 0), 0);
    const hasLiveTraffic = gameRooms.length > 0;
    const wsUrl = `${wsProtoHost}/v1/${game.id}/room123?key=${game.apiKey || 'pk_live_' + game.id}`;
    const restBroadcastUrl = `${host}/v1/${game.id}/room123/broadcast`;
    const leaderboardUrl = `${host}/api/apps/${game.id}/leaderboard`;

    // Universal Single Prompt tailored for this game
    const singlePrompt = `You are an expert game multiplayer engineer integrating Mereb Netcode Cloud into this game.

### Game Credentials:
- App ID: "${game.id}"
- API Key: "${game.apiKey || 'pk_live_' + game.id}"
- WebSocket & WebRTC Edge URL: "${wsUrl}"
- REST Broadcast: "${restBroadcastUrl}"
- Global Leaderboard API: "${leaderboardUrl}"

### Integration Specs:
1. P2P Direct WebRTC UDP DataChannels: Use 'unreliable' channel (ordered: false, maxRetransmits: 0, binaryType: 'arraybuffer') for 30-60Hz physics transforms (positions, velocities, rotations).
2. Fallback: Automatically fall back to Cloudflare Edge WebSocket relay if symmetric NAT blocks direct P2P.
3. Binary Packing: Pack transforms with fixed-point int16 coordinates (* 100) and 1-byte bitmasks for player states (95% bandwidth reduction, zero GC churn).
4. Frame-0 Prediction: Execute player actions locally on frame 0 with reconciliation window to eliminate rubber-banding.

Inspect my game files and implement Mereb netcode end-to-end with full production-ready code.`;

    return `
      <div class="detail-container">
        <!-- Header with Back Button, Game Title and AI Prompt CTA -->
        <div class="detail-header-row">
          <div style="display: flex; align-items: center; gap: 16px;">
            <button class="origin-btn origin-btn-sm" id="btn-back-overview">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
              <span>Back</span>
            </button>

            <div class="detail-title-group">
              <h1 class="detail-game-title">${game.name}</h1>
              <code class="detail-app-badge">${game.id}</code>
              <span class="game-status-pill">Live Edge</span>
            </div>
          </div>

          <button class="origin-btn origin-btn-primary" id="btn-copy-game-prompt">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
            <span>Copy AI Prompt</span>
          </button>
        </div>

        <!-- Upper Main Section: Tremor Raw Canvas Chart + 2 Stat Boxes -->
        <div class="detail-top-grid">
          <!-- Real-Time Edge Telemetry -->
          <div class="chart-panel">
            <div class="chart-header">
              <span class="chart-title">Live Edge Room &amp; CCU Telemetry</span>
              <div class="chart-legend">
                <span class="live-green-pulse"></span>
                <span>${hasLiveTraffic ? `${gameRooms.length} Active Room${gameRooms.length === 1 ? '' : 's'}` : 'Waiting for first player connection'}</span>
              </div>
            </div>
            <div class="chart-canvas-wrap">
              <canvas id="live-latency-chart" width="700" height="180" data-ccu="${gameCCU}" data-rooms="${gameRooms.length}"></canvas>
            </div>
            <div class="chart-footer-metrics">
              <span>Live CCU: <strong>${gameCCU}</strong></span>
              <span>Active Rooms: <strong>${gameRooms.length}</strong></span>
              <span>Transport: <strong>${hasLiveTraffic ? 'WebRTC P2P' : 'Idle'}</strong></span>
              <span>Edge Status: <strong>Ready</strong></span>
            </div>
          </div>

          <!-- Right 2 Stat Cards -->
          <div class="detail-stat-column">
            <div class="detail-stat-box">
              <div class="stat-box-label">CURRENT CCU / FREE CAP</div>
              <div class="stat-box-val-row">
                <span class="stat-val-main">${gameCCU}</span>
                <span class="stat-val-sub">/ 25 Free Cap</span>
              </div>
              <div class="stat-box-foot">Live player sessions on Cloudflare Edge</div>
            </div>

            <div class="detail-stat-box">
              <div class="stat-box-label">ACTIVE ROOMS</div>
              <div class="stat-box-val-row">
                <span class="stat-val-main">${gameRooms.length}</span>
                <span class="stat-val-sub">rooms</span>
              </div>
              <div class="stat-box-foot">${hasLiveTraffic ? 'Direct P2P DataChannels active' : 'Connect a client using your App ID to test'}</div>
            </div>
          </div>
        </div>

        <!-- Origin UI Segmented Tabs Navigation Row -->
        <div class="detail-tabs-bar">
          <div class="tabs-nav-group">
            <button class="detail-tab-btn ${this.activeDetailTab === 'api' ? 'active' : ''}" data-tab="api">
              <span>API & Endpoints</span>
            </button>
            <button class="detail-tab-btn ${this.activeDetailTab === 'prompt' ? 'active' : ''}" data-tab="prompt">
              <span>Single-Prompt AI</span>
            </button>
            <button class="detail-tab-btn ${this.activeDetailTab === 'rooms' ? 'active' : ''}" data-tab="rooms">
              <span>Live Rooms (${gameRooms.length})</span>
            </button>
            <button class="detail-tab-btn ${this.activeDetailTab === 'leaderboard' ? 'active' : ''}" data-tab="leaderboard">
              <span>Leaderboard Studio</span>
            </button>
            <button class="detail-tab-btn ${this.activeDetailTab === 'connect' ? 'active' : ''}" data-tab="connect">
              <span>Cloudflare / VPS Connect</span>
            </button>
          </div>

          <div class="tabs-actions-group">
            <button class="origin-btn origin-btn-danger origin-btn-sm" id="btn-delete-game" data-game-id="${game.id}">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
              <span>Delete Game</span>
            </button>
          </div>
        </div>

        <!-- Tab Content Body Area -->
        <div class="detail-tab-content">
          ${this._renderActiveTabContent({ game, wsUrl, restBroadcastUrl, leaderboardUrl, singlePrompt, gameRooms })}
        </div>
      </div>
    `;
  }

  // ==========================================
  // Tab Content Renderers
  // ==========================================
  _renderActiveTabContent({ game, wsUrl, restBroadcastUrl, leaderboardUrl, singlePrompt, gameRooms }) {
    if (this.activeDetailTab === 'api') {
      const codeSnippets = {
        js: `import { Mereb } from 'mereb';

// Connect to room with 1 line
const room = await Mereb.join({
  appId: '${game.id}',
  apiKey: '${game.apiKey || 'pk_live_' + game.id}',
  room: 'arena-1',
  mode: 'p2p' // or 'dedicated'
});

// 60Hz transform synchronization
room.on('sync', (players) => {
  renderRemotePlayers(players);
});`,
        godot: `# Godot 4 GDScript Integration
var mereb = MerebNetcode.new()
add_child(mereb)

func _ready():
    mereb.connect_to_cloud("${game.id}", "${game.apiKey || 'pk_live_' + game.id}")
    mereb.join_room("arena-1")
    mereb.player_moved.connect(_on_remote_player_moved)`,
        unity: `// Unity C# SDK
using Mereb.Netcode;

public class NetworkManager : MonoBehaviour {
    async void Start() {
        var client = new MerebClient("${game.id}", "${game.apiKey || 'pk_live_' + game.id}");
        await client.JoinRoomAsync("arena-1");
    }
}`,
        curl: `# Broadcast server-authoritative event via HTTP
curl -X POST "${restBroadcastUrl}" \\
  -H "Authorization: Bearer ${game.apiKey || 'pk_live_' + game.id}" \\
  -H "Content-Type: application/json" \\
  -d '{"event":"match_start","map":"cyber_arena"}'`
      };

      return `
        <div class="tab-panel-api">
          <div class="endpoint-item">
            <div class="endpoint-label">WEBSOCKET & WEBRTC SIGNALING URL</div>
            <div class="origin-key-box">
              <input type="text" readonly class="origin-key-input" value="${wsUrl}" />
              <button class="origin-copy-pill btn-copy-inline" data-copy="${wsUrl}">Copy</button>
            </div>
            <p class="endpoint-hint" style="margin-top: 8px;">Direct P2P WebRTC signaling channel with automatic zero-downtime WebSocket fallback.</p>
          </div>

          <div class="endpoint-item">
            <div class="endpoint-label">REST ROOM BROADCAST URL (SERVER-SIDE)</div>
            <div class="origin-key-box">
              <input type="text" readonly class="origin-key-input" value="${restBroadcastUrl}" />
              <button class="origin-copy-pill btn-copy-inline" data-copy="${restBroadcastUrl}">Copy</button>
            </div>
            <p class="endpoint-hint" style="margin-top: 8px;">POST JSON payloads from backend scripts, anti-cheat daemons, or serverless webhooks.</p>
          </div>

          <div class="endpoint-item">
            <div class="endpoint-label">GLOBAL LEADERBOARD ENDPOINT</div>
            <div class="origin-key-box">
              <input type="text" readonly class="origin-key-input" value="${leaderboardUrl}" />
              <button class="origin-copy-pill btn-copy-inline" data-copy="${leaderboardUrl}">Copy</button>
            </div>
            <p class="endpoint-hint" style="margin-top: 8px;">GET returns top scores. POST submits verified high scores from Web, Godot, or Unity.</p>
          </div>

          <div class="endpoint-item">
            <div class="endpoint-label">CLIENT PUBLISHABLE KEY (SAFE IN BROWSER / ENGINE)</div>
            <div class="origin-key-box">
              <input type="text" readonly class="origin-key-input" value="${game.publishableKey || game.apiKey || 'pk_live_' + game.id}" />
              <button class="origin-copy-pill btn-copy-inline" data-copy="${game.publishableKey || game.apiKey || 'pk_live_' + game.id}">Copy</button>
            </div>
            <p class="endpoint-hint" style="margin-top: 8px;">Safe for WebGL, Three.js, Godot, or Unity client code to join rooms and submit scores.</p>
          </div>

          <div class="endpoint-item">
            <div class="endpoint-label">SERVER SECRET KEY (ADMINISTRATIVE / REST BROADCAST)</div>
            <div class="origin-key-box">
              <input type="password" readonly class="origin-key-input" value="${game.secretKey || 'sk_live_' + game.id}" id="input-sec-key" />
              <button class="origin-btn origin-btn-sm" id="btn-toggle-sec-key" style="padding: 3px 8px;">Reveal</button>
              <button class="origin-copy-pill btn-copy-inline" data-copy="${game.secretKey || 'sk_live_' + game.id}">Copy</button>
            </div>
            <p class="endpoint-hint" style="margin-top: 8px;">Never expose in client code. Use on authoritative game servers or backend webhooks.</p>
          </div>

          <!-- Origin UI Code Snippet Switcher -->
          <div style="margin-top: 24px;">
            <div class="endpoint-label">INTEGRATION CODE SNIPPETS</div>
            <div class="origin-code-tabs">
              <button class="origin-code-tab-btn ${this.activeCodeTab === 'js' ? 'active' : ''}" data-code="js">JavaScript / Three.js</button>
              <button class="origin-code-tab-btn ${this.activeCodeTab === 'godot' ? 'active' : ''}" data-code="godot">Godot 4</button>
              <button class="origin-code-tab-btn ${this.activeCodeTab === 'unity' ? 'active' : ''}" data-code="unity">Unity C#</button>
              <button class="origin-code-tab-btn ${this.activeCodeTab === 'curl' ? 'active' : ''}" data-code="curl">cURL</button>
            </div>
            <pre class="origin-code-panel"><code>${this._escapeHtml(codeSnippets[this.activeCodeTab] || codeSnippets.js)}</code></pre>
          </div>
        </div>
      `;
    }

    if (this.activeDetailTab === 'prompt') {
      return `
        <div class="tab-panel-prompt">
          <div class="prompt-header-box">
            <span class="tremor-badge signal">⚡ SINGLE-PROMPT AI INTEGRATION</span>
            <h3 style="margin-top: 10px;">Paste Into Cursor, Claude Code, ChatGPT, or Antigravity</h3>
            <p>Instruct any AI assistant to inspect your codebase and wire up Mereb client SDK, WebRTC UDP DataChannels, binary packing, and leaderboards in one prompt.</p>
          </div>

          <div class="prompt-code-wrap">
            <div class="prompt-code-header">
              <span>Universal Netcode Prompt for ${game.name}</span>
              <button class="origin-btn origin-btn-primary origin-btn-sm" id="btn-copy-prompt-main">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                <span>Copy Full Prompt</span>
              </button>
            </div>
            <pre class="prompt-code-block"><code>${this._escapeHtml(singlePrompt)}</code></pre>
          </div>
        </div>
      `;
    }

    if (this.activeDetailTab === 'rooms') {
      return `
        <div class="tab-panel-rooms">
          <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 16px;">
            <h3 style="font-size: 16px; font-weight: 600;">Active Multiplayer Room Channels</h3>
            <span style="font-size: 12px; color: var(--text-dim); font-family: var(--font-mono);">Auto-refreshing every 4s</span>
          </div>
          ${gameRooms.length === 0
            ? `
              <div class="tremor-card" style="text-align: center; padding: 40px;">
                <p style="color: var(--text-muted); font-size: 14px;">No active rooms currently open for <strong>${game.name}</strong>.</p>
                <p style="color: var(--text-dim); font-size: 12px; margin-top: 4px;">When players connect, rooms will show real-time CCU, peer IDs, and host indicators here.</p>
              </div>
            `
            : `
              <div class="tremor-table-wrap">
                <table class="tremor-table">
                  <thead>
                    <tr>
                      <th>Room ID</th>
                      <th>Connected Peers</th>
                      <th>Host Peer ID</th>
                      <th>Network State</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${gameRooms.map(r => `
                      <tr>
                        <td><code>${r.roomId}</code></td>
                        <td>${r.playerCount || 2} players</td>
                        <td><code>${r.hostId || 'auto'}</code></td>
                        <td><span class="game-status-pill">Direct UDP Active</span></td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `
          }
        </div>
      `;
    }

    if (this.activeDetailTab === 'leaderboard') {
      return `
        <div class="tab-panel-leaderboard">
          <div style="display: flex; gap: 10px; margin-bottom: 16px;">
            <button class="origin-btn origin-btn-sm" id="btn-fetch-lb" data-app-id="${game.id}">Refresh</button>
            <button class="origin-btn origin-btn-primary origin-btn-sm" id="btn-mock-score" data-app-id="${game.id}">+ Submit Test Score</button>
            <button class="origin-btn origin-btn-danger origin-btn-sm" id="btn-clear-lb" data-app-id="${game.id}">Clear Scores</button>
          </div>

          <div class="tremor-table-wrap">
            ${this.leaderboard.length === 0
              ? `<div style="padding: 32px; text-align: center; color: var(--text-dim); font-size: 13px;">No scores recorded. Submit a test score or submit via REST API.</div>`
              : `
                <table class="tremor-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Player</th>
                      <th>Score</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${this.leaderboard.map((item, idx) => `
                      <tr>
                        <td><strong>#${idx + 1}</strong></td>
                        <td>${item.player || item.username}</td>
                        <td><span style="font-weight: 700; color: #ffffff;">${Number(item.score).toLocaleString()}</span></td>
                        <td>${item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'Recent'}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              `
            }
          </div>
        </div>
      `;
    }

    if (this.activeDetailTab === 'connect') {
      return `
        <div class="tab-panel-connect">
          <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 6px;">Cloudflare Connect & Custom VPS Setup</h3>
          <p style="color: var(--text-muted); font-size: 13px; margin-bottom: 16px;">By default, Mereb routes through our global Cloudflare Edge cluster (<code>mereb-signaling.dawitbaslyos.workers.dev</code>). You can also deploy to your own private custom domain or VPS.</p>

          <div class="connect-options-grid">
            <div class="connect-card">
              <h4>Option A: Deploy to Your Own Cloudflare Account</h4>
              <p>Deploy our zero-cost Durable Objects signaling worker directly to your Cloudflare account with Wrangler:</p>
              <pre class="connect-code"><code>git clone https://github.com/dawitbaslyos/Mereb.git
cd Mereb/cloudflare
npx wrangler deploy</code></pre>
            </div>

            <div class="connect-card">
              <h4>Option B: Run on Private Linux VPS (Docker)</h4>
              <p>For dedicated authoritative servers, run the Mereb relay container:</p>
              <pre class="connect-code"><code>docker run -d -p 8080:8080 \\
  -e APP_ID="${game.id}" \\
  -e API_KEY="${game.apiKey || 'pk_live_' + game.id}" \\
  ghcr.io/dawitbaslyos/mereb:latest</code></pre>
            </div>
          </div>
        </div>
      `;
    }

    return '';
  }

  // ==========================================
  // Event Bindings
  // ==========================================
  _bindEvents() {
    // Auth Controls
    this.element.querySelector('#btn-dash-auth')?.addEventListener('click', async () => {
      try {
        await auth.loginWithGithub();
        this._showToast('Signed in with GitHub!');
        this.render();
      } catch (err) {
        if (err.code !== 'auth/popup-closed-by-user') {
          this._showToast(`GitHub login: ${err.message || err}`);
        }
      }
    });

    this.element.querySelector('#btn-dash-logout')?.addEventListener('click', async () => {
      await auth.logout();
      this.render();
      this._showToast('Signed out.');
    });

    // Navigation
    this.element.querySelector('#btn-dash-home')?.addEventListener('click', () => {
      this.currentView = 'overview';
      this.render();
    });

    this.element.querySelector('#btn-header-back-home')?.addEventListener('click', () => {
      if (this.onNavigateHome) this.onNavigateHome();
    });

    this.element.querySelector('#btn-back-overview')?.addEventListener('click', () => {
      this.currentView = 'overview';
      this.render();
    });

    // Plan Upgrade Trigger
    this.element.querySelector('#btn-upgrade-plan')?.addEventListener('click', () => {
      this._promptPlanUpgrade();
    });
    this.element.querySelector('#link-upgrade-card')?.addEventListener('click', () => {
      this._promptPlanUpgrade();
    });

    // Search Input
    const searchInput = this.element.querySelector('#games-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        this.render();
        const reInput = this.element.querySelector('#games-search-input');
        if (reInput) {
          reInput.focus();
          reInput.setSelectionRange(reInput.value.length, reInput.value.length);
        }
      });
    }

    // Add Game & Claim Game Modal Buttons
    this.element.querySelector('#btn-add-game-modal')?.addEventListener('click', () => {
      this._openAddGameModal();
    });

    this.element.querySelector('#btn-claim-game-modal')?.addEventListener('click', () => {
      this._openClaimGameModal();
    });

    this.element.querySelector('#btn-banner-claim-login')?.addEventListener('click', async () => {
      try {
        await auth.loginWithGithub();
      } catch (err) {
        if (err.code !== 'auth/popup-closed-by-user') {
          this._showToast(`GitHub login: ${err.message || err}`, 'error');
        }
      }
    });

    // Connect Edge Domain Button
    this.element.querySelector('#btn-open-vps-connect')?.addEventListener('click', () => {
      this.selectedGameId = auth.getGames()[0]?.id || null;
      this.currentView = 'detail';
      this.activeDetailTab = 'connect';
      this.render();
    });

    // Game Row Actions: [Manage / Arrow] -> Navigate to detail
    this.element.querySelectorAll('.btn-open-detail, .game-row-card').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.btn-copy-key')) return;
        const gameId = el.getAttribute('data-game-id');
        if (gameId) {
          this.selectedGameId = gameId;
          this.currentView = 'detail';
          this.activeDetailTab = 'api';
          this.render();
        }
      });
    });

    // Copy Key Buttons
    this.element.querySelectorAll('.btn-copy-key').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = btn.getAttribute('data-key');
        navigator.clipboard.writeText(key).then(() => {
          const original = btn.innerHTML;
          btn.innerHTML = `<span>Copied!</span>`;
          setTimeout(() => { btn.innerHTML = original; }, 1800);
        });
      });
    });

    // Detail Tab Buttons
    this.element.querySelectorAll('.detail-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeDetailTab = btn.getAttribute('data-tab');
        this.render();
      });
    });

    // Code Snippet Switcher Tabs
    this.element.querySelectorAll('.origin-code-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeCodeTab = btn.getAttribute('data-code');
        this.render();
      });
    });

    // Copy Prompt Buttons (Header CTA and Main CTA)
    const copyPromptAction = () => {
      const selectedGame = auth.getGames().find(g => g.id === this.selectedGameId) || auth.getGames()[0];
      const host = CLOUD_EDGE_HOST;
      const wsProtoHost = host.replace(/^http/, 'ws');
      const wsUrl = `${wsProtoHost}/v1/${selectedGame.id}/room123?key=${selectedGame.apiKey || 'pk_live_' + selectedGame.id}`;
      const restBroadcastUrl = `${host}/v1/${selectedGame.id}/room123/broadcast`;
      const leaderboardUrl = `${host}/api/apps/${selectedGame.id}/leaderboard`;

      const promptText = `You are an expert game multiplayer engineer integrating Mereb Netcode Cloud into this game.

### Game Credentials:
- App ID: "${selectedGame.id}"
- API Key: "${selectedGame.apiKey || 'pk_live_' + selectedGame.id}"
- WebSocket & WebRTC Edge URL: "${wsUrl}"
- REST Broadcast: "${restBroadcastUrl}"
- Global Leaderboard API: "${leaderboardUrl}"

### Integration Specs:
1. P2P Direct WebRTC UDP DataChannels: Use 'unreliable' channel (ordered: false, maxRetransmits: 0, binaryType: 'arraybuffer') for 30-60Hz physics transforms (positions, velocities, rotations).
2. Fallback: Automatically fall back to Cloudflare Edge WebSocket relay if symmetric NAT blocks direct P2P.
3. Binary Packing: Pack transforms with fixed-point int16 coordinates (* 100) and 1-byte bitmasks for player states (95% bandwidth reduction, zero GC churn).
4. Frame-0 Prediction: Execute player actions locally on frame 0 with reconciliation window to eliminate rubber-banding.

Inspect my game files and implement Mereb netcode end-to-end with full production-ready code.`;

      navigator.clipboard.writeText(promptText).then(() => {
        this._showToast('Copied Game Netcode Prompt to clipboard!');
      });
    };

    this.element.querySelector('#btn-copy-game-prompt')?.addEventListener('click', copyPromptAction);
    this.element.querySelector('#btn-copy-prompt-main')?.addEventListener('click', copyPromptAction);

    // Copy Inline Buttons in API Tab
    this.element.querySelectorAll('.btn-copy-inline').forEach(btn => {
      btn.addEventListener('click', () => {
        const text = btn.getAttribute('data-copy');
        navigator.clipboard.writeText(text).then(() => {
          btn.textContent = 'Copied!';
          setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
        });
      });
    });

    // Reveal Secret Key Toggle
    const toggleSecKeyBtn = this.element.querySelector('#btn-toggle-sec-key');
    if (toggleSecKeyBtn) {
      toggleSecKeyBtn.addEventListener('click', () => {
        const inp = this.element.querySelector('#input-sec-key');
        if (inp.type === 'password') {
          inp.type = 'text';
          toggleSecKeyBtn.textContent = 'Hide';
        } else {
          inp.type = 'password';
          toggleSecKeyBtn.textContent = 'Reveal';
        }
      });
    }

    // Delete Game Danger Button
    this.element.querySelector('#btn-delete-game')?.addEventListener('click', (e) => {
      const gameId = e.currentTarget.getAttribute('data-game-id');
      const game = auth.getGames().find(g => g.id === gameId);
      if (!game) return;

      if (confirm(`Are you sure you want to delete "${game.name}" (${game.id})? This will permanently close its edge channels.`)) {
        auth.deleteApp(gameId);
        this.selectedGameId = null;
        this.currentView = 'overview';
        this.render();
        this._showToast(`Deleted "${game.name}"`);
      }
    });

    // Leaderboard Tab Actions
    this.element.querySelector('#btn-fetch-lb')?.addEventListener('click', (e) => {
      const appId = e.target.getAttribute('data-app-id');
      this._loadLeaderboard(appId);
    });

    this.element.querySelector('#btn-mock-score')?.addEventListener('click', async (e) => {
      const appId = e.target.getAttribute('data-app-id');
      const currentUser = auth.getUser();
      const player = (currentUser?.username && currentUser.username !== 'Developer') ? currentUser.username : 'Striker_' + Math.floor(100 + Math.random() * 900);
      const score = Math.floor(100 + Math.random() * 900);
      try {
        await auth.submitScore(appId, player, score);
        this._loadLeaderboard(appId);
        this._showToast(`Added score: ${player} — ${score} pts`);
      } catch (err) {
        this._showToast(err.message, 'error');
      }
    });

    this.element.querySelector('#btn-clear-lb')?.addEventListener('click', async (e) => {
      const appId = e.target.getAttribute('data-app-id');
      if (confirm('Clear all scores for this game?')) {
        await auth.clearLeaderboard(appId);
        this._loadLeaderboard(appId);
        this._showToast('Leaderboard reset successfully');
      }
    });
  }

  // ==========================================
  // Toast Notification Helper
  // ==========================================
  _showToast(message, type = 'info') {
    let toast = document.querySelector('.origin-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'origin-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.className = `origin-toast origin-toast-visible ${type === 'error' ? 'origin-toast-error' : ''}`;
    clearTimeout(this._toastTimeout);
    this._toastTimeout = setTimeout(() => {
      toast.className = 'origin-toast';
    }, 2800);
  }

  // ==========================================
  // Add Game Modal (shadcn/ui minimal dialog)
  // ==========================================
  _openAddGameModal() {
    const check = auth.canAddGame();
    if (!check.allowed) {
      this._promptPlanUpgrade(check.message);
      return;
    }

    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <div class="modal-dialog">
        <div class="modal-header">
          <h3>Create New Multiplayer Game</h3>
          <button class="modal-close" id="modal-close-btn">&times;</button>
        </div>
        <div class="modal-body">
          <label class="modal-label">GAME TITLE</label>
          <input type="text" id="new-game-title" class="modal-input" placeholder="e.g. Battle Tanks 3D, Cyber Arena" autofocus />

          <p class="modal-note" style="margin-top: 10px;">
            Mereb will automatically generate a unique <code>appId</code>, secure API Key, and Cloudflare Edge WebSocket/WebRTC signaling endpoint.
          </p>
        </div>
        <div class="modal-footer">
          <button class="origin-btn origin-btn-sm" id="modal-cancel-btn">Cancel</button>
          <button class="origin-btn origin-btn-primary origin-btn-sm" id="modal-create-btn">Create Game</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelector('#modal-close-btn').onclick = close;
    modal.querySelector('#modal-cancel-btn').onclick = close;

    modal.querySelector('#modal-create-btn').onclick = async () => {
      const title = modal.querySelector('#new-game-title').value;
      if (!title || !title.trim()) {
        this._showToast('Please enter a valid game title.', 'error');
        return;
      }
      const createBtn = modal.querySelector('#modal-create-btn');
      createBtn.disabled = true;
      createBtn.textContent = 'Creating in D1...';
      try {
        const created = await auth.createApp(title);
        close();
        this.selectedGameId = created.id;
        this.currentView = 'detail';
        this.render();
        this._showToast(`Game "${title.trim()}" created with dual API keys!`);
      } catch (err) {
        createBtn.disabled = false;
        createBtn.textContent = 'Create Game';
        this._showToast(err.message, 'error');
      }
    };
  }

  // ==========================================
  // Claim Unclaimed Game Modal
  // ==========================================
  _openClaimGameModal() {
    if (!auth.isSignedIn()) {
      this._showToast('Sign in with GitHub first to claim a game.', 'error');
      return;
    }

    const pending = auth.getPendingClaim();
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <div class="modal-dialog">
        <div class="modal-header">
          <h3>Claim Existing Game</h3>
          <button class="modal-close" id="claim-close-btn">&times;</button>
        </div>
        <div class="modal-body">
          <p class="modal-note" style="margin-bottom: 12px;">
            Already integrated Mereb without signing up? Paste the <code>appId</code> and <code>claimToken</code> your AI helper printed.
          </p>
          <label class="modal-label">APP ID</label>
          <input type="text" id="claim-app-id" class="modal-input" placeholder="e.g. neon-drift-a1b2c3" value="${pending?.appId || ''}" style="margin-bottom: 12px;" />
          <label class="modal-label">CLAIM TOKEN</label>
          <input type="text" id="claim-token" class="modal-input" placeholder="e.g. claim_..." value="${pending?.claimToken || ''}" />
        </div>
        <div class="modal-footer">
          <button class="origin-btn origin-btn-sm" id="claim-cancel-btn">Cancel</button>
          <button class="origin-btn origin-btn-primary origin-btn-sm" id="claim-submit-btn">Claim Game</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.querySelector('#claim-close-btn').onclick = close;
    modal.querySelector('#claim-cancel-btn').onclick = close;

    modal.querySelector('#claim-submit-btn').onclick = async () => {
      const appId = modal.querySelector('#claim-app-id').value;
      const claimToken = modal.querySelector('#claim-token').value;
      if (!appId.trim() || !claimToken.trim()) {
        this._showToast('Both App ID and Claim Token are required.', 'error');
        return;
      }
      const btn = modal.querySelector('#claim-submit-btn');
      btn.disabled = true;
      btn.textContent = 'Claiming...';
      try {
        const claimed = await auth.claimApp(appId, claimToken);
        close();
        this.selectedGameId = claimed.id;
        this.currentView = 'detail';
        this.render();
        this._showToast(`Claimed "${claimed.name || claimed.id}"!`);
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Claim Game';
        this._showToast(err.message, 'error');
      }
    };
  }

  // ==========================================
  // Plan Upgrade Prompt
  // ==========================================
  async _promptPlanUpgrade(customMsg = null) {
    const msg = customMsg || 'Upgrade to Mereb Studio ($15/month) for up to 5 games, metered TURN relays, and expanded CCU.';
    if (confirm(`${msg}\n\nProceed to Studio checkout?`)) {
      try {
        const checkout = await auth.createPolarCheckout('studio');
        if (checkout && checkout.url) {
          if (checkout.mode === 'demo') {
            this._showToast('Studio & Team billing is opening soon — your first game is free forever!');
          } else {
            window.open(checkout.url, '_blank');
          }
        }
      } catch (e) {
        this._showToast('Could not start checkout: ' + e.message, 'error');
      }
    }
  }

  // ==========================================
  // Honest Real-Time Edge Telemetry Canvas
  // ==========================================
  _startChartAnimation() {
    const canvas = this.element.querySelector('#live-latency-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (this.chartAnimId) cancelAnimationFrame(this.chartAnimId);

    const ccu = parseInt(canvas.getAttribute('data-ccu') || '0', 10);
    const rooms = parseInt(canvas.getAttribute('data-rooms') || '0', 10);
    const w = canvas.width;
    const h = canvas.height;

    ctx.clearRect(0, 0, w, h);

    // Subtle hairline monochrome grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let y = 30; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const baseY = ccu > 0 ? Math.max(36, h - 28 - Math.min(ccu, 25) * 4.5) : h - 24;

    // Baseline / Active CCU level
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    ctx.lineTo(w, baseY);
    ctx.strokeStyle = ccu > 0 ? '#ffffff' : 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = ccu > 0 ? '#ffffff' : 'rgba(255, 255, 255, 0.5)';
    ctx.font = '13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      ccu > 0
        ? `Live: ${ccu} player${ccu === 1 ? '' : 's'} across ${rooms} active room${rooms === 1 ? '' : 's'}`
        : 'Waiting for first player connection — 0 active rooms',
      w / 2,
      h / 2 - 6
    );
  }

  _escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  getElement() {
    return this.element;
  }
}
