import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Database,
  RotateCcw,
  Lock,
  History,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.ts';

interface SettingsViewProps {
  user: any;
  organization: any;
  onResetDemoData: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  organization,
  onResetDemoData,
}) => {
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  const loadLogs = async () => {
    try {
      const logs = await apiFetch<any[]>('/api/audit-logs');
      setAuditLogs(logs);
    } catch (err) {
      console.error('Failed to load audit logs:', err);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const handleReset = async () => {
    setResetting(true);
    try {
      await onResetDemoData();
      setConfirmReset(false);
      await loadLogs();
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Workspace Settings, Security & Audit Trail
        </h1>
        <p className="text-xs text-slate-600 mt-0.5">
          Organization isolation, PostgreSQL transaction governance, and synthetic demonstration
          reset controls.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Database className="w-4 h-4 text-teal-600" />
            Workspace & Multi-Tenant Isolation
          </div>
          <div className="text-xs text-slate-600 space-y-1.5">
            <div>
              Organization: <strong className="text-slate-900">{organization?.name}</strong>
            </div>
            <div>
              Default Currency: <strong className="font-mono-tabular">{organization?.currency}</strong>
            </div>
            <div>
              Active User: <strong className="text-slate-900">{user?.fullName}</strong> (
              {user?.email})
            </div>
            <p className="text-[11px] text-slate-500 pt-1">
              All organization-owned data is isolated server-side via PostgreSQL foreign keys and
              verified session tokens. Browser-supplied organization IDs are never trusted.
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Lock className="w-4 h-4 text-teal-600" />
            Transactional & AI Governance Rules
          </div>
          <ul className="text-xs text-slate-600 space-y-1.5 list-disc list-inside">
            <li>PostgreSQL row-level locking (<code className="font-mono-tabular">FOR UPDATE</code>) on batch allocations</li>
            <li>Decimal-safe integer-paise financial engine (zero AI arithmetic)</li>
            <li>Server-side Gemini API key confinement with Zod schema validation</li>
            <li>Human-in-the-loop review required for all extracted documents</li>
          </ul>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <RotateCcw className="w-4 h-4 text-teal-600" />
              Synthetic Demonstration Workspace Reset
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Restore the synthetic demo dataset (3 suppliers, 5 materials, 5 batches, 3 orders
              including the 5,000 shirts order ORD-2026-101, and the 6-day delay on BCH-FAB-001) to
              its initial state.
            </p>
          </div>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full py-2 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              Reset Synthetic Demo Data
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="flex-1 py-2 px-3 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleReset}
                className="flex-1 py-2 px-3 text-xs font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700"
              >
                {resetting ? 'Resetting...' : 'Confirm Reset'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Audit Trail Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center gap-2">
          <History className="w-4 h-4 text-slate-600" />
          <h2 className="text-sm font-bold text-slate-900">
            PostgreSQL Operational Audit Log ({auditLogs.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-3">Actor</th>
                <th className="py-3 px-3">Action</th>
                <th className="py-3 px-3">Entity</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4 font-mono-tabular text-slate-500 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-3 font-medium text-slate-800">{log.actorEmail}</td>
                  <td className="py-3 px-3 font-mono-tabular font-semibold text-teal-800">
                    {log.action}
                  </td>
                  <td className="py-3 px-3 font-mono-tabular text-slate-700">
                    {log.entityType}: {log.entityReference}
                  </td>
                  <td className="py-3 px-4 text-slate-600">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
