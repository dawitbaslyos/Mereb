/**
 * Mereb Cloud - Authentication, Game Catalog & Telemetry Service
 * Powered by Firebase Authentication (GitHub & Google) & Cloud Firestore.
 * Supports seamless SaaS onboarding, cloud multi-game management, and edge fallback.
 */

import {
  auth as firebaseAuth,
  db,
  signInWithGithub,
  signOutUser,
  onAuthStateChanged,
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  deleteDoc,
  serverTimestamp,
  query,
  orderBy,
  limit,
  addDoc
} from '../firebase.js';

const STORAGE_KEY_USER = 'mereb_cloud_user';
const STORAGE_KEY_PROJECTS = 'mereb_cloud_projects';
const STORAGE_KEY_GAMES = 'mereb_cloud_games';
const STORAGE_KEY_TOKEN = 'mereb_cloud_token';
export const CLOUD_EDGE_HOST = 'https://mereb-signaling.dawitbaslyos.workers.dev';

const DEFAULT_GAMES = [
  {
    id: 'app_starter',
    name: 'Starter App',
    apiKey: 'pk_live_mereb_starter_key',
    createdAt: '2026-10-22',
    status: 'active',
    apiLink: 'https://mereb-signaling.dawitbaslyos.workers.dev/api/apps/app_starter'
  }
];

export class AuthService {
  constructor() {
    this.listeners = new Set();
    this.token = this._loadToken();
    this.user = this._loadUser();
    this.projects = this._loadProjects();
    this.games = this._loadGames();
    this.activeRooms = [];
    this.recentLogs = [];
    this.cloudMetrics = {
      totalGames: 1,
      totalCCU: 0,
      totalActiveRooms: 0
    };

    // Listen reactively to Firebase Auth state changes
    onAuthStateChanged(firebaseAuth, async (fbUser) => {
      await this._handleFirebaseUserChange(fbUser);
    });
  }

  async _handleFirebaseUserChange(fbUser) {
    if (fbUser) {
      try {
        this.token = await fbUser.getIdToken();
        localStorage.setItem(STORAGE_KEY_TOKEN, this.token);
      } catch (err) {
        console.warn('Failed to retrieve Firebase ID token:', err);
      }

      const uid = fbUser.uid;
      const email = fbUser.email || '';
      const username = fbUser.displayName || (email ? email.split('@')[0] : `dev_${uid.slice(0, 6)}`);
      const avatar = fbUser.photoURL || `https://api.dicebear.com/7.x/identicon/svg?seed=${uid}`;

      let plan = 'free';

      // 1. Sync User Profile in Firestore
      try {
        const userRef = doc(db, 'users', uid);
        const userSnap = await getDoc(userRef);

        if (userSnap.exists()) {
          const data = userSnap.data();
          plan = data.plan || 'free';
          await setDoc(userRef, {
            email,
            username,
            name: fbUser.displayName || username,
            avatar,
            lastLoginAt: serverTimestamp()
          }, { merge: true });
        } else {
          await setDoc(userRef, {
            id: uid,
            email,
            username,
            name: fbUser.displayName || username,
            avatar,
            plan: 'free',
            provider: fbUser.providerData?.[0]?.providerId || 'firebase',
            createdAt: serverTimestamp(),
            lastLoginAt: serverTimestamp()
          });
        }
      } catch (fsErr) {
        console.warn('Firestore user profile sync notice:', fsErr);
      }

      this.user = {
        id: uid,
        username,
        name: fbUser.displayName || username,
        avatar,
        email,
        plan,
        isGuest: false,
        provider: fbUser.providerData?.[0]?.providerId || 'firebase'
      };

      try {
        localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(this.user));
      } catch {}

      // 2. Load User's Apps from Firestore
      await this.loadAppsFromFirestore(uid);

      // 3. Sync with Edge
      await this.syncWithEdge();
      this._notify();
    } else {
      this._resetToGuest();
      this._notify();
    }
  }

  async loadAppsFromFirestore(uid = this.user?.id) {
    if (!uid || this.user?.isGuest) return;
    try {
      const appsRef = collection(db, 'users', uid, 'apps');
      const snap = await getDocs(appsRef);
      if (!snap.empty) {
        const firestoreApps = [];
        snap.forEach(d => {
          firestoreApps.push({ id: d.id, ...d.data() });
        });
        this.games = firestoreApps;
        this._saveGames();
      } else if (this.games.length === 0 || (this.games.length === 1 && this.games[0].id === 'app_starter')) {
        const starter = DEFAULT_GAMES[0];
        await setDoc(doc(db, 'users', uid, 'apps', starter.id), {
          ...starter,
          ownerId: uid,
          createdAt: new Date().toISOString().split('T')[0]
        });
      }
    } catch (err) {
      console.warn('Firestore loadApps notice:', err);
    }
  }

  _loadToken() {
    try {
      return localStorage.getItem(STORAGE_KEY_TOKEN) || null;
    } catch {
      return null;
    }
  }

  getAuthHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }
    if (this.user?.id) {
      headers['X-Mereb-User-Id'] = this.user.id;
    }
    return headers;
  }

  _loadUser() {
    try {
      const data = localStorage.getItem(STORAGE_KEY_USER);
      if (data) return JSON.parse(data);
    } catch {}

    return {
      id: 'dev_local',
      username: 'Developer',
      name: 'Developer Workspace',
      avatar: 'https://api.dicebear.com/7.x/identicon/svg?seed=mereb',
      plan: 'free',
      isGuest: true
    };
  }

  _resetToGuest() {
    try {
      localStorage.removeItem(STORAGE_KEY_USER);
      localStorage.removeItem(STORAGE_KEY_TOKEN);
    } catch {}
    this.token = null;
    this.user = {
      id: 'dev_local',
      username: 'Developer',
      name: 'Developer Workspace',
      avatar: 'https://api.dicebear.com/7.x/identicon/svg?seed=mereb',
      plan: 'free',
      isGuest: true
    };
    this.games = [...DEFAULT_GAMES];
    this._saveGames();
  }

  _loadProjects() {
    try {
      const data = localStorage.getItem(STORAGE_KEY_PROJECTS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  }

  _saveProjects() {
    try {
      localStorage.setItem(STORAGE_KEY_PROJECTS, JSON.stringify(this.projects));
    } catch {}
  }

  _loadGames() {
    try {
      const data = localStorage.getItem(STORAGE_KEY_GAMES);
      if (data) return JSON.parse(data);
    } catch {}
    return [...DEFAULT_GAMES];
  }

  _saveGames() {
    try {
      localStorage.setItem(STORAGE_KEY_GAMES, JSON.stringify(this.games));
    } catch {}
  }

  getGames() {
    return this.games;
  }

  getCloudMetrics() {
    return this.cloudMetrics;
  }

  async syncWithEdge(host = CLOUD_EDGE_HOST) {
    if (!this.isSignedIn()) return;
    try {
      if (firebaseAuth.currentUser) {
        this.token = await firebaseAuth.currentUser.getIdToken();
      }
      const res = await fetch(`${host}/api/apps`, {
        headers: this.getAuthHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        const appList = data.apps || data.games;
        if (appList && Array.isArray(appList) && appList.length > 0) {
          const statsById = new Map(appList.map(a => [a.id, a]));
          // Merge edge telemetry into Firestore-backed games list
          const merged = this.games.map(g => {
            const edge = statsById.get(g.id);
            return edge ? { ...g, activeCCU: edge.activeCCU || 0, activeRooms: edge.activeRooms || 0 } : g;
          });
          for (const edgeApp of appList) {
            if (!merged.some(g => g.id === edgeApp.id)) {
              merged.push(edgeApp);
            }
          }
          this.games = merged;
          this._saveGames();
        }
        if (data.metrics) {
          this.cloudMetrics = data.metrics;
        }
        if (data.activeRooms) {
          this.activeRooms = data.activeRooms;
        }
        if (data.recentLogs) {
          this.recentLogs = data.recentLogs;
        }
        if (data.user && !this.user?.isGuest) {
          this.user = { ...this.user, plan: data.user.plan || this.user.plan };
          try { localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(this.user)); } catch {}
        }
        this._notify();
      }
    } catch (e) {
      console.warn('Edge catalog sync notice:', e.message);
    }
  }

  getActiveRooms() {
    return this.activeRooms || [];
  }

  getRecentLogs() {
    return this.recentLogs || [];
  }

  getPlan() {
    return this.user?.plan || 'free';
  }

  getGameLimit() {
    const plan = this.getPlan();
    if (plan === 'studio' || plan === 'pro') return 5;
    if (plan === 'team' || plan === 'enterprise') return 999;
    return 1;
  }

  canAddGame() {
    const limit = this.getGameLimit();
    if (this.games.length >= limit) {
      if (this.getPlan() === 'free') {
        return {
          allowed: false,
          limit,
          message: 'Free tier includes 1 game. Upgrade to Studio ($15/mo) for up to 5 games.'
        };
      }
      return {
        allowed: false,
        limit,
        message: 'Studio limit reached (5 games). Upgrade to Team ($40/mo) for unlimited games.'
      };
    }
    return { allowed: true, limit };
  }

  setPendingClaim(appId, claimToken) {
    try {
      sessionStorage.setItem('mereb_pending_claim', JSON.stringify({ appId, claimToken }));
    } catch {}
  }

  getPendingClaim() {
    try {
      const raw = sessionStorage.getItem('mereb_pending_claim');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  clearPendingClaim() {
    try {
      sessionStorage.removeItem('mereb_pending_claim');
    } catch {}
  }

  async claimApp(appId, claimToken, host = CLOUD_EDGE_HOST) {
    if (!this.isSignedIn()) {
      this.setPendingClaim(appId, claimToken);
      throw new Error('Please sign in with GitHub to claim this game.');
    }
    if (firebaseAuth.currentUser) {
      this.token = await firebaseAuth.currentUser.getIdToken();
    }
    const res = await fetch(`${host}/api/apps/claim`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ appId: appId.trim(), claimToken: claimToken.trim() })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Could not claim game');
    }
    const claimed = data.app;
    if (claimed) {
      try {
        await setDoc(doc(db, 'users', this.user.id, 'apps', claimed.id), {
          ...claimed,
          ownerId: this.user.id,
          updatedAt: serverTimestamp()
        }, { merge: true });
      } catch (fsErr) {
        console.warn('Firestore claim save notice:', fsErr);
      }
      this.games = this.games.filter(g => g.id !== claimed.id);
      this.games.unshift(claimed);
      this._saveGames();
      this.clearPendingClaim();
      this._notify();
    }
    return claimed;
  }

  async setPlan(plan) {
    if (!this.user) {
      this.user = this._loadUser();
    }
    this.user.plan = plan;
    try {
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(this.user));
    } catch {}
    this._notify();
  }

  async createApp(name, host = CLOUD_EDGE_HOST) {
    if (!name || !name.trim()) throw new Error('App title is required');

    const check = this.canAddGame();
    if (!check.allowed) {
      throw new Error(check.message);
    }

    const trimmed = name.trim();
    let createdApp = null;

    try {
      const res = await fetch(`${host}/api/apps`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ name: trimmed })
      });
      if (res.ok) {
        const data = await res.json();
        createdApp = data.app || data.game;
      }
    } catch (err) {
      console.warn('Edge app create notice, using local/firestore fallback:', err);
    }

    if (!createdApp) {
      const id = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || `app-${Date.now().toString(36)}`;
      const pubKey = `pk_live_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      const secKey = `sk_live_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      createdApp = {
        id,
        name: trimmed,
        publishableKey: pubKey,
        secretKey: secKey,
        publishableKeyDisplay: `${pubKey.slice(0, 10)}...`,
        secretKeyDisplay: `${secKey.slice(0, 10)}...`,
        apiKey: pubKey,
        createdAt: new Date().toISOString().split('T')[0],
        activeCCU: 0,
        activeRooms: 0,
        status: 'active',
        apiLink: `${host}/api/apps/${id}`
      };
    }

    // Persist to Firestore if authenticated
    if (this.user && !this.user.isGuest) {
      try {
        await setDoc(doc(db, 'users', this.user.id, 'apps', createdApp.id), {
          ...createdApp,
          ownerId: this.user.id,
          updatedAt: serverTimestamp()
        }, { merge: true });
      } catch (fsErr) {
        console.warn('Firestore app persistence notice:', fsErr);
      }
    }

    this.games = this.games.filter(g => g.id !== createdApp.id);
    this.games.unshift(createdApp);
    this._saveGames();
    this._notify();

    return createdApp;
  }

  async createPolarCheckout(plan = 'pro', host = CLOUD_EDGE_HOST) {
    try {
      const res = await fetch(`${host}/api/billing/polar/checkout`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({
          plan,
          userId: this.user?.id || 'dev_local',
          email: this.user?.email || ''
        })
      });
      if (res.ok) {
        return await res.json();
      }
    } catch (err) {
      console.warn('Polar checkout initiation warning:', err);
    }
    return { 
      status: 'ok', 
      mode: 'demo', 
      message: 'Polar checkout ready. Configure POLAR_CHECKOUT_PRO_URL in cloudflare/.dev.vars to connect live billing.',
      url: 'https://polar.sh/'
    };
  }

  async syncSubscription(host = CLOUD_EDGE_HOST) {
    if (!this.user?.id || this.user.isGuest) return;
    try {
      const res = await fetch(`${host}/api/billing/subscription?userId=${encodeURIComponent(this.user.id)}`, {
        headers: this.getAuthHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        if (data.plan && data.plan !== this.user.plan) {
          await this.setPlan(data.plan);
        }
      }
    } catch {}
  }

  addGame(name, _genre, _maxPlayers, host) {
    return this.createApp(name, host);
  }

  async deleteApp(appId, host = CLOUD_EDGE_HOST) {
    this.games = this.games.filter(g => g.id !== appId);
    this._saveGames();
    this._notify();

    if (this.user && !this.user.isGuest) {
      try {
        await deleteDoc(doc(db, 'users', this.user.id, 'apps', appId));
      } catch (fsErr) {
        console.warn('Firestore deleteApp notice:', fsErr);
      }
    }

    try {
      fetch(`${host}/api/apps/${appId}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      }).catch(() => {});
    } catch {}
  }

  deleteGame(gameId, host) {
    return this.deleteApp(gameId, host);
  }

  async fetchLeaderboard(appId, host = CLOUD_EDGE_HOST) {
    // 1. Try Firestore
    try {
      const lbCol = collection(db, 'apps', appId, 'leaderboard');
      const q = query(lbCol, orderBy('score', 'desc'), limit(50));
      const snap = await getDocs(q);
      if (!snap.empty) {
        return snap.docs.map(d => d.data());
      }
    } catch (e) {
      // Fallback to edge
    }

    // 2. Fallback to Cloudflare edge
    try {
      const res = await fetch(`${host}/api/apps/${appId}/leaderboard`, {
        headers: this.getAuthHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        return data.leaderboard || [];
      }
    } catch (e) {
      console.warn('Failed to fetch leaderboard:', e);
    }
    return [];
  }

  async submitScore(appId, player, score, host = CLOUD_EDGE_HOST) {
    // 1. Record to Firestore
    try {
      const lbCol = collection(db, 'apps', appId, 'leaderboard');
      await addDoc(lbCol, {
        player: String(player).slice(0, 64),
        score: Number(score),
        timestamp: Date.now()
      });
    } catch (fsErr) {
      console.warn('Firestore submitScore notice:', fsErr);
    }

    // 2. Record to Cloudflare Edge
    try {
      const res = await fetch(`${host}/api/apps/${appId}/leaderboard`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ player, score })
      });
      if (res.ok) {
        return await res.json();
      }
    } catch {}

    return { status: 'ok', player, score };
  }

  async clearLeaderboard(appId, host = CLOUD_EDGE_HOST) {
    try {
      const res = await fetch(`${host}/api/apps/${appId}/leaderboard`, {
        method: 'DELETE',
        headers: this.getAuthHeaders()
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  getUser() {
    return this.user;
  }

  isAuthenticated() {
    return this.isSignedIn();
  }

  isSignedIn() {
    return !!(this.user && !this.user.isGuest && this.user.id && this.user.id !== 'dev_local');
  }

  /**
   * Primary SaaS Login: Sign in with GitHub via clean popup
   */
  async loginWithGithub() {
    const { user, error } = await signInWithGithub();
    if (error) {
      console.error('GitHub login failed:', error);
      throw error;
    }
    return user;
  }

  /**
   * Legacy redirect callback handler (kept for compatibility)
   */
  async handleAuthCallback(code, host = CLOUD_EDGE_HOST) {
    return this.user;
  }

  /**
   * Sign out current user
   */
  async logout() {
    await signOutUser();
    this._resetToGuest();
    this._notify();
  }

  getProjects() {
    return this.projects;
  }

  createProject(name) {
    if (!name || !name.trim()) throw new Error('Project name is required');

    const randomSuffix = Math.random().toString(36).substring(2, 10);
    const newProj = {
      id: 'proj_' + randomSuffix,
      name: name.trim(),
      apiKey: 'pk_live_mereb_' + randomSuffix + Math.random().toString(36).substring(2, 6),
      createdAt: new Date().toISOString().split('T')[0],
      activeRooms: 0,
      totalMatches: 0,
      avgPingMs: 22,
      region: 'Global Edge (Auto)'
    };

    this.projects.push(newProj);
    this._saveProjects();
    this._notify();
    return newProj;
  }

  deleteProject(projectId) {
    this.projects = this.projects.filter(p => p.id !== projectId);
    this._saveProjects();
    this._notify();
  }

  upgradePlan() {
    return this.setPlan('pro');
  }

  onChange(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  _notify() {
    for (const listener of this.listeners) {
      try {
        listener(this.user, this.projects);
      } catch (e) {
        console.error('Auth listener error:', e);
      }
    }
  }
}

export const auth = new AuthService();
