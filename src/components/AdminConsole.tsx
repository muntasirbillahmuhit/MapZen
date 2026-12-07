import { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Database,
  Flag,
  MapPin,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/auth-context';

interface AdminStats {
  users: number;
  places: number;
  divisions: number;
  districts: number;
  upazilas: number;
  pendingContributions: number;
  openReports: number;
}

interface ProviderRow {
  providerKey: string;
  category: string;
  displayName: string;
  enabled: boolean;
  isPrimary: boolean;
  endpointUrl: string;
  envKeyName: string | null;
  secretConfigured: boolean;
  usageCount: number;
  errorCount: number;
  lastError: string | null;
}

interface AdminContribution {
  id: number;
  type: string;
  titleEn: string;
  titleBn: string | null;
  category: string;
  description: string;
  lat: number;
  lng: number;
  status: string;
  createdAt: string;
}

interface AdminReport {
  id: number;
  targetType: string;
  targetId: string;
  reason: string;
  details: string | null;
  status: string;
  createdAt: string;
}

interface AdminUserRow {
  uid: string;
  email: string;
  displayName: string | null;
  role: string;
  preferredLanguage: string;
}

interface AdminPlaceRow {
  id: number;
  nameEn: string;
  nameBn: string | null;
  categorySlug: string;
  lat: number;
  lng: number;
  source: string;
}

export function AdminConsole({ onClose }: { onClose: () => void }) {
  const { authFetch, profile } = useAuth();
  const [tab, setTab] = useState<'overview' | 'moderation' | 'places' | 'providers' | 'users'>('overview');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [contributions, setContributions] = useState<AdminContribution[]>([]);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [places, setPlaces] = useState<AdminPlaceRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: number; action: string; targetType: string; targetId: string; createdAt: string }>>([]);
  const [error, setError] = useState<string | null>(null);

  const [newPlace, setNewPlace] = useState({
    nameEn: '',
    nameBn: '',
    categorySlug: 'landmark',
    lat: '23.8103',
    lng: '90.4125',
    addressEn: '',
  });

  const loadAll = async () => {
    setError(null);
    try {
      const [ovRes, provRes, contRes, repRes, userRes, plRes, logRes] = await Promise.all([
        authFetch('/api/v1/admin/overview'),
        authFetch('/api/v1/admin/providers'),
        authFetch('/api/v1/admin/contributions'),
        authFetch('/api/v1/admin/reports'),
        authFetch('/api/v1/admin/users'),
        authFetch('/api/v1/admin/places'),
        authFetch('/api/v1/admin/audit-logs'),
      ]);
      if (!ovRes.ok) {
        setError('Administrator or moderator permissions required.');
        return;
      }
      setStats((await ovRes.json()).stats);
      if (provRes.ok) setProviders((await provRes.json()).providers || []);
      if (contRes.ok) setContributions((await contRes.json()).contributions || []);
      if (repRes.ok) setReports((await repRes.json()).reports || []);
      if (userRes.ok) setUsers((await userRes.json()).users || []);
      if (plRes.ok) setPlaces((await plRes.json()).places || []);
      if (logRes.ok) setAuditLogs((await logRes.json()).logs || []);
    } catch {
      setError('Failed to connect to admin APIs.');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleModerate = async (id: number, status: 'approved' | 'rejected') => {
    const res = await authFetch(`/api/v1/admin/contributions/${id}/moderate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) await loadAll();
  };

  const handleReportStatus = async (id: number, status: 'resolved' | 'dismissed') => {
    const res = await authFetch(`/api/v1/admin/reports/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) await loadAll();
  };

  const handleToggleProvider = async (key: string, enabled: boolean) => {
    const res = await authFetch(`/api/v1/admin/providers/${key}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (res.ok) await loadAll();
  };

  const handleChangeRole = async (uid: string, role: string) => {
    const res = await authFetch(`/api/v1/admin/users/${uid}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    if (res.ok) await loadAll();
  };

  const handleCreatePlace = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/v1/admin/places', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...newPlace,
        lat: Number(newPlace.lat),
        lng: Number(newPlace.lng),
      }),
    });
    if (res.ok) {
      setNewPlace({ nameEn: '', nameBn: '', categorySlug: 'landmark', lat: '23.8103', lng: '90.4125', addressEn: '' });
      await loadAll();
    }
  };

  const handleDeletePlace = async (id: number) => {
    const res = await authFetch(`/api/v1/admin/places/${id}`, { method: 'DELETE' });
    if (res.ok) await loadAll();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-50 flex flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="h-14 px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-8 shrink-0">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <ShieldCheck className="w-5 h-5 text-emerald-700" />
          <span className="text-sm font-bold text-slate-900">MapZen Admin</span>
        </div>

        <nav className="flex items-center gap-5 overflow-x-auto no-scrollbar text-xs font-medium">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'moderation', label: 'Moderation' },
              { id: 'places', label: 'Places' },
              { id: 'providers', label: 'API Providers' },
              { id: 'users', label: 'Users & Logs' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`py-1.5 border-b-2 whitespace-nowrap shrink-0 transition-colors ${
                tab === item.id
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <button
          onClick={onClose}
          className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <X className="w-4 h-4" />
          Back to Map
        </button>
      </header>

      <main className="flex-1 overflow-y-auto p-6 max-w-7xl w-full mx-auto space-y-6">
        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
            {error}
          </div>
        )}

        {tab === 'overview' && stats && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { label: 'Divisions', val: stats.divisions },
                { label: 'Districts', val: stats.districts },
                { label: 'Upazilas', val: stats.upazilas },
                { label: 'Verified Places', val: stats.places },
                { label: 'Users', val: stats.users },
                { label: 'Pending Edits', val: stats.pendingContributions },
                { label: 'Open Reports', val: stats.openReports },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="p-4 bg-white border border-slate-200 rounded-xl"
                >
                  <p className="text-xs text-slate-500">{kpi.label}</p>
                  <p className="text-2xl font-bold text-slate-900 font-mono-num mt-1">
                    {kpi.val}
                  </p>
                </div>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-700" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Geographic Coverage & Provider Health
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Provider</th>
                      <th className="py-2 pr-4 font-medium">Category</th>
                      <th className="py-2 pr-4 font-medium">State</th>
                      <th className="py-2 pr-4 font-medium text-right">Requests</th>
                      <th className="py-2 font-medium text-right">Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {providers.map((p) => (
                      <tr key={p.providerKey}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">{p.displayName}</td>
                        <td className="py-2.5 pr-4 capitalize text-slate-600">{p.category}</td>
                        <td className="py-2.5 pr-4">
                          {p.enabled ? (
                            <span className="text-emerald-700 font-medium">Active</span>
                          ) : (
                            <span className="text-slate-400">
                              {p.secretConfigured ? 'Disabled' : `Needs ${p.envKeyName}`}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono-num">{p.usageCount}</td>
                        <td className="py-2.5 text-right font-mono-num text-rose-600">{p.errorCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'moderation' && (
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-700" />
                Community Contributions ({contributions.length})
              </h2>
              <div className="divide-y divide-slate-100">
                {contributions.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No contributions submitted yet.</p>
                ) : (
                  contributions.map((c) => (
                    <div key={c.id} className="py-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900">{c.titleEn}</p>
                        <span className="text-[11px] font-medium capitalize text-slate-500">
                          {c.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">{c.description}</p>
                      <p className="text-[11px] text-slate-400 font-mono-num">
                        {c.type} · {c.lat.toFixed(5)}, {c.lng.toFixed(5)}
                      </p>
                      {c.status === 'pending' && (
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => handleModerate(c.id, 'approved')}
                            className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-medium flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve & Publish
                          </button>
                          <button
                            onClick={() => handleModerate(c.id, 'rejected')}
                            className="px-3 py-1 rounded-lg border border-slate-200 text-xs text-slate-700"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Flag className="w-4 h-4 text-rose-600" />
                Map & Place Reports ({reports.length})
              </h2>
              <div className="divide-y divide-slate-100">
                {reports.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No open reports.</p>
                ) : (
                  reports.map((r) => (
                    <div key={r.id} className="py-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900">{r.reason}</p>
                        <span className="text-[11px] capitalize text-slate-500">{r.status}</span>
                      </div>
                      {r.details && <p className="text-xs text-slate-600">{r.details}</p>}
                      {r.status === 'open' && (
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => handleReportStatus(r.id, 'resolved')}
                            className="px-3 py-1 rounded-lg bg-slate-900 text-white text-xs"
                          >
                            Mark Resolved
                          </button>
                          <button
                            onClick={() => handleReportStatus(r.id, 'dismissed')}
                            className="px-3 py-1 rounded-lg border border-slate-200 text-xs text-slate-700"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'places' && (
          <div className="grid lg:grid-cols-3 gap-6">
            <form
              onSubmit={handleCreatePlace}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit"
            >
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-700" />
                Add Verified Place
              </h2>
              <input
                type="text"
                required
                value={newPlace.nameEn}
                onChange={(e) => setNewPlace({ ...newPlace, nameEn: e.target.value })}
                placeholder="Name (English)"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={newPlace.nameBn}
                onChange={(e) => setNewPlace({ ...newPlace, nameBn: e.target.value })}
                placeholder="Name (Bangla)"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <select
                value={newPlace.categorySlug}
                onChange={(e) => setNewPlace({ ...newPlace, categorySlug: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="landmark">Landmark</option>
                <option value="hospital">Hospital</option>
                <option value="university">University</option>
                <option value="airport">Airport</option>
                <option value="railway_station">Railway Station</option>
                <option value="bus_terminal">Bus Terminal</option>
                <option value="tourist_attraction">Tourist Attraction</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.000001"
                  required
                  value={newPlace.lat}
                  onChange={(e) => setNewPlace({ ...newPlace, lat: e.target.value })}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono-num"
                />
                <input
                  type="number"
                  step="0.000001"
                  required
                  value={newPlace.lng}
                  onChange={(e) => setNewPlace({ ...newPlace, lng: e.target.value })}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono-num"
                />
              </div>
              <input
                type="text"
                value={newPlace.addressEn}
                onChange={(e) => setNewPlace({ ...newPlace, addressEn: e.target.value })}
                placeholder="Address"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
              >
                Save Verified Place
              </button>
            </form>

            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
              <h2 className="text-sm font-semibold text-slate-900 mb-3">
                Verified Database Places ({places.length})
              </h2>
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Name</th>
                    <th className="py-2 pr-3 font-medium">Category</th>
                    <th className="py-2 pr-3 font-medium">Coordinates</th>
                    <th className="py-2 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {places.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 pr-3">
                        <p className="font-medium text-slate-900">{p.nameEn}</p>
                        {p.nameBn && <p className="text-slate-500">{p.nameBn}</p>}
                      </td>
                      <td className="py-2 pr-3 capitalize text-slate-600">
                        {p.categorySlug.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2 pr-3 font-mono-num text-slate-600">
                        {p.lat.toFixed(4)}, {p.lng.toFixed(4)}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          onClick={() => handleDeletePlace(p.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600"
                          aria-label="Delete place"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'providers' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-700" />
                  Google Maps Platform Services
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Monitor and toggle Google Maps JavaScript, Places, Geocoding, and Routes integrations. API keys remain server-side in environment variables.
                </p>
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {providers.map((p) => (
                <div key={p.providerKey} className="py-3 flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900">{p.displayName}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {p.category} · {p.endpointUrl}
                      {p.envKeyName ? ` · Secret: ${p.envKeyName} (${p.secretConfigured ? 'Set' : 'Not set'})` : ' · No key required'}
                    </p>
                    {p.lastError && (
                      <p className="text-[11px] text-rose-600 mt-0.5">Last error: {p.lastError}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-4 text-xs">
                    <span className="font-mono-num text-slate-600">
                      {p.usageCount} req · {p.errorCount} err
                    </span>
                    <button
                      onClick={() => handleToggleProvider(p.providerKey, !p.enabled)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                        p.enabled
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {p.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-700" />
                Registered Users ({users.length})
              </h2>
              <div className="divide-y divide-slate-100">
                {users.map((u) => (
                  <div key={u.uid} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{u.displayName || u.email}</p>
                      <p className="text-slate-500 truncate">{u.email}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {u.role === 'super_admin' && (
                        <span className="px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 text-[10px] font-bold tracking-wide uppercase">
                          Owner
                        </span>
                      )}
                      <select
                        disabled={profile?.role !== 'super_admin' && (profile?.role !== 'admin' || u.role === 'super_admin')}
                        value={u.role}
                        onChange={(e) => handleChangeRole(u.uid, e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                      >
                        <option value="user">user</option>
                        <option value="moderator">moderator</option>
                        <option value="admin">admin</option>
                        {profile?.role === 'super_admin' && (
                          <option value="super_admin">super_admin</option>
                        )}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">Audit Logs</h2>
              <div className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <div key={log.id} className="py-2 text-xs flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800">
                      {log.action} · {log.targetType} #{log.targetId}
                    </span>
                    <span className="text-slate-400 font-mono-num">
                      {new Date(log.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
