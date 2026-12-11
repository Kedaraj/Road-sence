import { io as socketIO, type Socket } from "socket.io-client";

// ─── CivicConnect Dynamic API Service ─────────────────────────────────────────
const isViteDev = typeof window !== 'undefined' && window.location.port === '8080';
const isRenderUnified = typeof window !== 'undefined' && window.location.hostname.endsWith('onrender.com');
const defaultProductionBackend = 'https://road-sence.onrender.com';

export const API_BASE = (import.meta as any).env?.VITE_API_BASE || (
  isViteDev
    ? `http://${window.location.hostname}:5001/api`
    : isRenderUnified
    ? '/api'
    : `${defaultProductionBackend}/api`
);

export const SOCKET_URL = (import.meta as any).env?.VITE_SOCKET_URL || (
  isViteDev
    ? `http://${window.location.hostname}:5001`
    : isRenderUnified
    ? (typeof window !== 'undefined' ? window.location.origin : '')
    : defaultProductionBackend
);

class ApiService {
  private token: string | null = localStorage.getItem("cc_token");

  private headers(): HeadersInit {
    const h: HeadersInit = { "Content-Type": "application/json" };
    const t = this.getToken();
    if (t) h["Authorization"] = `Bearer ${t}`;
    return h;
  }

  getToken(): string | null {
    if (!this.token) {
      this.token = localStorage.getItem("cc_token");
    }
    return this.token;
  }

  setToken(token: string) {
    this.token = token;
    localStorage.setItem("cc_token", token);
  }

  clearToken() {
    this.token = null;
    localStorage.removeItem("cc_token");
    localStorage.removeItem("cc_user");
  }

  getUser() {
    const u = localStorage.getItem("cc_user");
    try {
      return u ? JSON.parse(u) : null;
    } catch {
      return null;
    }
  }

  setUser(user: any) {
    localStorage.setItem("cc_user", JSON.stringify(user));
  }

  createSocket(): Socket {
    return socketIO(SOCKET_URL, {
      auth: { token: this.getToken() || undefined },
    });
  }

  private async request<T = any>(path: string, options: RequestInit = {}): Promise<T> {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: { ...this.headers(), ...(options.headers || {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) {
        this.clearToken();
      }
      throw new Error(data.message || `Request failed (${res.status})`);
    }
    return data as T;
  }

  // Auth
  async login(email: string, password: string) {
    const data = await this.request("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    this.setToken(data.token);
    this.setUser(data);
    return data;
  }

  async register(
    name: string,
    email: string,
    password: string,
    role: string,
    extra?: { badge?: string; department?: string; phone?: string; inviteCode?: string }
  ) {
    const data = await this.request("/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password, role, ...extra }),
    });
    this.setToken(data.token);
    this.setUser(data);
    return data;
  }

  async getMe() {
    if (!this.getToken()) return null;
    try {
      const user = await this.request("/auth/me");
      this.setUser(user);
      return user;
    } catch {
      this.clearToken();
      return null;
    }
  }

  // Incidents
  async getIncidents(params?: Record<string, string>) {
    const qs = params ? "?" + new URLSearchParams(params).toString() : "";
    return this.request(`/incidents${qs}`);
  }

  async createIncident(data: any) {
    return this.request("/incidents", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateIncident(id: string, data: any) {
    return this.request(`/incidents/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async deleteIncident(id: string) {
    return this.request(`/incidents/${id}`, { method: "DELETE" });
  }

  // Alerts
  async getAlerts(params?: Record<string, string>) {
    const qs = params ? "?" + new URLSearchParams(params).toString() : "";
    return this.request(`/alerts${qs}`);
  }

  async createAlert(data: any) {
    return this.request("/alerts", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async resolveAlert(id: string) {
    return this.request(`/alerts/${id}/resolve`, { method: "PUT" });
  }

  // Complaints
  async getComplaints(params?: Record<string, string>) {
    const qs = params ? "?" + new URLSearchParams(params).toString() : "";
    return this.request(`/complaints${qs}`);
  }

  async updateComplaint(id: string, data: any) {
    return this.request(`/complaints/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  // Zones (Construction)
  async getZones(params?: Record<string, string>) {
    const qs = params ? "?" + new URLSearchParams(params).toString() : "";
    return this.request(`/zones${qs}`);
  }

  async createZone(data: any) {
    return this.request("/zones", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateZone(id: string, data: any) {
    return this.request(`/zones/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async deleteZone(id: string) {
    return this.request(`/zones/${id}`, { method: "DELETE" });
  }

  // Dashboard
  async getDashboardStats() {
    return this.request("/dashboard/stats");
  }

  async getAnalytics() {
    return this.request("/dashboard/analytics");
  }

  // Users
  async getUsers(params?: Record<string, string>) {
    const qs = params ? "?" + new URLSearchParams(params).toString() : "";
    return this.request(`/users${qs}`);
  }

  async updateUser(id: string, data: any) {
    const updated = await this.request(`/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
    const current = this.getUser();
    if (current && (current._id === id || current.id === id)) {
      this.setUser({ ...current, ...updated });
    }
    return updated;
  }

  // Locations
  async updateLocation(lat: number, lng: number) {
    await this.request("/locations", {
      method: "POST",
      body: JSON.stringify({ lat, lng }),
    });
  }

  async getActiveLocations() {
    return this.request("/locations/active");
  }
}

const CONSTRUCTION_ONLY_TYPES = new Set(['pothole', 'road_damage', 'waterlogging']);

/** Format an incident/alert issueType into a consistent label and icon for banners, toasts, and cards. */
export function formatIssueType(issueType?: string): { label: string; icon: string } {
  const map: Record<string, { label: string; icon: string }> = {
    accident: { label: 'Accident', icon: '🚗' },
    traffic_jam: { label: 'Traffic Jam', icon: '🚦' },
    traffic: { label: 'Traffic', icon: '🚦' },
    pothole: { label: 'Pothole', icon: '🕳️' },
    road_damage: { label: 'Road Damage', icon: '🛣️' },
    waterlogging: { label: 'Waterlogging', icon: '🌊' },
    illegal_parking: { label: 'Illegal Parking', icon: '🅿️' },
    medical: { label: 'Medical', icon: '🚑' },
    construction: { label: 'Construction', icon: '🚧' },
    crime: { label: 'Crime', icon: '🚨' },
    flood: { label: 'Flood', icon: '🌊' },
  };
  if (issueType && map[issueType]) return map[issueType];
  if (!issueType) return { label: 'Incident', icon: '⚠️' };
  const label = issueType.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  return { label, icon: '⚠️' };
}

/** Compute 0-100 work completion percentage for an incident. */
export function getWorkProgress(inc: any): number {
  if (typeof inc?.progress === 'number' && !Number.isNaN(inc.progress)) {
    return Math.max(0, Math.min(100, Math.round(inc.progress)));
  }
  if (inc?.status === 'resolved' || inc?.status === 'closed') return 100;
  if (inc?.status === 'in_progress' || inc?.status === 'assigned') return 50;
  return 0;
}

/** Synchronously open turn-by-turn directions in Google Maps (never delayed behind async geolocation so browsers never block it). */
export function openDirections(
  target?: { lat?: number | string | null; lng?: number | string | null; address?: string | null } | null
): boolean {
  if (!target) return false;
  const lat = target.lat !== undefined && target.lat !== null && target.lat !== '' ? Number(target.lat) : NaN;
  const lng = target.lng !== undefined && target.lng !== null && target.lng !== '' ? Number(target.lng) : NaN;

  let destination = '';
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    destination = `${lat},${lng}`;
  } else if (target.address && String(target.address).trim()) {
    destination = encodeURIComponent(String(target.address).trim());
  } else {
    return false;
  }

  const url = `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`;
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (!win) {
    window.location.href = url;
  }
  return true;
}

/** Determine whether an incident belongs only to Construction Authority & Admin (excluded from Police). */
export function isConstructionOnlyIncident(inc: any): boolean {
  return CONSTRUCTION_ONLY_TYPES.has(inc?.type);
}

/** Determine whether an incident dispatches/alerts Ambulance units (handles schemas using either ambulanceRequired or tags). */
export function isAmbulanceDispatched(inc: any): boolean {
  return Boolean(inc?.ambulanceRequired) || (Array.isArray(inc?.tags) && inc.tags.includes('ambulance_required'));
}

export const api = new ApiService();
export default api;
