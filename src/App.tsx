import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  apiFetch,
  ensureAuthenticatedSession,
  signInWithGooglePopup,
  signOutToDemoSession,
} from './lib/apiClient.ts';
import { AppShell } from './components/layout/AppShell.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { OverviewView } from './features/dashboard/OverviewView.tsx';
import { OrdersView } from './features/orders/OrdersView.tsx';
import { SuppliersView } from './features/suppliers/SuppliersView.tsx';
import { MaterialsAndBatchesView } from './features/materials/MaterialsAndBatchesView.tsx';
import { MaterialDistributionView } from './features/allocation/MaterialDistributionView.tsx';
import { OrderImpactView } from './features/impact/OrderImpactView.tsx';
import { FinancialIntelligenceView } from './features/finance/FinancialIntelligenceView.tsx';
import { RecoveryScenariosView } from './features/recovery/RecoveryScenariosView.tsx';
import { DocumentsAiView } from './features/documents/DocumentsAiView.tsx';
import { SettingsView } from './features/settings/SettingsView.tsx';
import type { NavigationTab } from './types/index.ts';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavigationTab>('overview');
  const [focusedBatchId, setFocusedBatchId] = useState<string | null>(null);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [sessionInfo, setSessionInfo] = useState<{
    user: any;
    organization: any;
  } | null>(null);

  const [dashboardSummary, setDashboardSummary] = useState<any | null>(null);
  const [suppliersList, setSuppliersList] = useState<any[]>([]);
  const [materialsList, setMaterialsList] = useState<any[]>([]);
  const [batchesList, setBatchesList] = useState<any[]>([]);
  const [ordersList, setOrdersList] = useState<any[]>([]);
  const [allocationsList, setAllocationsList] = useState<any[]>([]);
  const [disruptionsList, setDisruptionsList] = useState<any[]>([]);
  const [financeData, setFinanceData] = useState<any | null>(null);
  const [documentsList, setDocumentsList] = useState<any[]>([]);

  const loadAllWorkspaceData = useCallback(async () => {
    try {
      setGlobalError(null);
      await ensureAuthenticatedSession();

      const [
        sessionRes,
        summaryRes,
        supRes,
        matRes,
        batchRes,
        ordRes,
        allocRes,
        disRes,
        finRes,
        docRes,
      ] = await Promise.all([
        apiFetch<any>('/api/auth/session'),
        apiFetch<any>('/api/dashboard/summary'),
        apiFetch<any[]>('/api/suppliers'),
        apiFetch<any[]>('/api/materials'),
        apiFetch<any[]>('/api/batches'),
        apiFetch<any[]>('/api/orders'),
        apiFetch<any[]>('/api/allocations'),
        apiFetch<any[]>('/api/disruptions'),
        apiFetch<any>('/api/finance/intelligence'),
        apiFetch<any[]>('/api/documents'),
      ]);

      setSessionInfo(sessionRes);
      setDashboardSummary(summaryRes);
      setSuppliersList(supRes);
      setMaterialsList(matRes);
      setBatchesList(batchRes);
      setOrdersList(ordRes);
      setAllocationsList(allocRes);
      setDisruptionsList(disRes);
      setFinanceData(finRes);
      setDocumentsList(docRes);
    } catch (err: any) {
      console.error('Failed to load ORDERMIND workspace:', err);
      setGlobalError(err.message || 'Failed to connect to PostgreSQL backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllWorkspaceData();
  }, [loadAllWorkspaceData]);

  const handleResetDemoData = async () => {
    await apiFetch('/api/demo/reset', { method: 'POST' });
    await loadAllWorkspaceData();
  };

  const handleGoogleSignIn = async () => {
    try {
      await signInWithGooglePopup();
      await loadAllWorkspaceData();
    } catch (err: any) {
      console.error('Google Sign-In failed:', err);
    }
  };

  const handleSignOut = async () => {
    await signOutToDemoSession();
    await loadAllWorkspaceData();
  };

  const searchResults = useMemo(() => {
    const q = globalSearchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      type: string;
      label: string;
      sublabel: string;
      targetTab: NavigationTab;
    }> = [];

    for (const o of ordersList) {
      if (
        o.orderReference.toLowerCase().includes(q) ||
        o.productName.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q)
      ) {
        results.push({
          type: 'Order',
          label: `${o.orderReference} — ${o.productName}`,
          sublabel: `${o.customerName} · ${o.orderStatus}`,
          targetTab: 'orders',
        });
      }
    }
    for (const b of batchesList) {
      if (
        b.batchReference.toLowerCase().includes(q) ||
        (b.materialName || '').toLowerCase().includes(q)
      ) {
        results.push({
          type: 'Batch',
          label: `${b.batchReference} (${b.materialName})`,
          sublabel: `Avail: ${b.availableQuantity} · ${b.batchStatus}`,
          targetTab: 'materials',
        });
      }
    }
    for (const s of suppliersList) {
      if (s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)) {
        const onTimeLabel =
          s.onTimeRatePct === null || s.onTimeRatePct === undefined
            ? 'Insufficient history'
            : `${s.onTimeRatePct}%`;
        results.push({
          type: 'Supplier',
          label: s.name,
          sublabel: `${s.category} · On-Time: ${onTimeLabel}`,
          targetTab: 'suppliers',
        });
      }
    }
    return results.slice(0, 8);
  }, [globalSearchQuery, ordersList, batchesList, suppliersList]);

  return (
    <ThemeProvider>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={sessionInfo?.user || null}
        organization={sessionInfo?.organization || null}
        activeDisruptionsCount={dashboardSummary?.kpis?.activeDisruptionsCount || 0}
        lowStockCount={dashboardSummary?.kpis?.lowStockMaterialsCount || 0}
        globalSearchQuery={globalSearchQuery}
        onGlobalSearchChange={setGlobalSearchQuery}
        searchResults={searchResults}
        onResetDemoData={handleResetDemoData}
        onGoogleSignIn={handleGoogleSignIn}
        onSignOut={handleSignOut}
      >
        {globalError && (
          <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between">
            <span>{globalError}</span>
            <button
              type="button"
              onClick={loadAllWorkspaceData}
              className="px-3 py-1.5 font-semibold bg-red-600 text-white rounded-lg"
            >
              Retry Connection
            </button>
          </div>
        )}

        {activeTab === 'overview' && (
          <OverviewView
            summary={dashboardSummary}
            loading={loading}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'orders' && (
          <OrdersView
            orders={ordersList}
            materials={materialsList}
            loading={loading}
            onRefresh={loadAllWorkspaceData}
            onInspectBatch={(batchId) => {
              setFocusedBatchId(batchId);
              setActiveTab('materials');
            }}
          />
        )}

        {activeTab === 'suppliers' && (
          <SuppliersView
            suppliers={suppliersList}
            loading={loading}
            onRefresh={loadAllWorkspaceData}
            onInspectBatch={(batchId) => {
              setFocusedBatchId(batchId);
              setActiveTab('materials');
            }}
          />
        )}

        {activeTab === 'materials' && (
          <MaterialsAndBatchesView
            materials={materialsList}
            batches={batchesList}
            suppliers={suppliersList}
            loading={loading}
            focusedBatchId={focusedBatchId}
            onClearFocusedBatch={() => setFocusedBatchId(null)}
            onRefresh={loadAllWorkspaceData}
          />
        )}

        {activeTab === 'distribution' && (
          <MaterialDistributionView
            orders={ordersList}
            batches={batchesList}
            allocations={allocationsList}
            onRefresh={loadAllWorkspaceData}
          />
        )}

        {activeTab === 'impact' && (
          <OrderImpactView
            disruptions={disruptionsList}
            batches={batchesList}
            onRefresh={loadAllWorkspaceData}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'finance' && (
          <FinancialIntelligenceView financeData={financeData} loading={loading} />
        )}

        {activeTab === 'recovery' && (
          <RecoveryScenariosView
            disruptions={disruptionsList}
            onRefresh={loadAllWorkspaceData}
          />
        )}

        {activeTab === 'documents' && (
          <DocumentsAiView documents={documentsList} onRefresh={loadAllWorkspaceData} />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            user={sessionInfo?.user}
            organization={sessionInfo?.organization}
            onResetDemoData={handleResetDemoData}
          />
        )}
      </AppShell>
    </ThemeProvider>
  );
}
