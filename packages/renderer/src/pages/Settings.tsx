import React, { useEffect, useState } from 'react';
import { API_URL, apiFetch } from '../api';
import { useFeedback } from '../components/FeedbackProvider';

export default function Settings({
  token,
  role,
  onLogout,
}: {
  token: string;
  role: string;
  onLogout: () => void;
}): React.JSX.Element {
  const { confirmDialog } = useFeedback();
  const [me, setMe] = useState<{ name?: string; email?: string; role?: string } | null>(null);
  const [health, setHealth] = useState<{ status?: string; database?: string } | null>(null);
  const [notifStatus, setNotifStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  useEffect(() => {
    apiFetch('/auth/me', token).then(setMe).catch(() => setMe(null));
    apiFetch('/health', token).then(setHealth).catch(() => setHealth(null));
  }, [token]);

  const requestNotif = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setNotifStatus(perm);
  };

  const handleLogoutClick = async () => {
    const ok = await confirmDialog({
      title: 'Log out',
      message: 'Are you sure you want to log out of your account?',
      confirmLabel: 'Log out',
      tone: 'danger',
    });
    if (ok) onLogout();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Account Profile</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-400">Name</p>
            <p className="mt-0.5 font-semibold text-slate-800">{me?.name ?? '—'}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-400">Email</p>
            <p className="mt-0.5 truncate font-semibold text-slate-800">{me?.email ?? '—'}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-400">Role</p>
            <p className="mt-0.5 font-semibold text-slate-800">{me?.role ?? role}</p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Follow-up Desktop Reminders</h2>
        <p className="mt-1 text-sm text-slate-500">
          Browser notification status: <strong className="text-slate-800">{notifStatus}</strong>
        </p>
        {notifStatus !== 'granted' && notifStatus !== 'unsupported' && (
          <button
            type="button"
            onClick={() => void requestNotif()}
            className="mt-3 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Enable Desktop Notifications
          </button>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Connection Status</h2>
        <div className="mt-2 space-y-1 text-sm text-slate-600">
          <p>
            API Endpoint:{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
              {API_URL || 'Not configured'}
            </code>
          </p>
          <p>
            API Health: <strong className="text-emerald-700">{health?.status ?? 'Checking…'}</strong> ·
            Database: <strong className="text-emerald-700">{health?.database ?? '—'}</strong>
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">Session</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Sign out of this device and return to the login screen.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleLogoutClick()}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700"
        >
          Log out
        </button>
      </div>
    </div>
  );
}
