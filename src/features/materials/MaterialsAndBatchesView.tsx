import React, { useState, useEffect } from 'react';
import {
  Plus,
  Search,
  Edit3,
  Eye,
  AlertTriangle,
  ArrowUpDown,
  X,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.ts';
import { formatCurrencyINR } from '../../lib/utilities/financialEngine.ts';
import {
  MaterialInputSchema,
  StockTransactionInputSchema,
  BatchInputSchema,
} from '../../lib/validation/schemas.ts';
import {
  TextilePageHeader,
  TextileEmptyState,
} from '../../components/layout/TextilePageHeader.tsx';

interface MaterialsAndBatchesViewProps {
  materials: any[];
  batches: any[];
  suppliers: any[];
  loading?: boolean;
  focusedBatchId?: string | null;
  onClearFocusedBatch?: () => void;
  onRefresh: () => Promise<void>;
}

export const MaterialsAndBatchesView: React.FC<MaterialsAndBatchesViewProps> = ({
  materials,
  batches,
  suppliers,
  loading = false,
  focusedBatchId = null,
  onClearFocusedBatch,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<'materials' | 'batches'>('materials');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockAlertFilter, setStockAlertFilter] = useState('All');
  const [batchQualityFilter, setBatchQualityFilter] = useState('All');
  const [selectedMaterial, setSelectedMaterial] = useState<any | null>(materials[0] || null);
  const [selectedBatch, setSelectedBatch] = useState<any | null>(batches[0] || null);

  // Page-level feedback banners
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  // Material Modal state
  const [showMaterialModal, setShowMaterialModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<any | null>(null);
  const [matForm, setMatForm] = useState({
    name: '',
    code: '',
    category: 'Woven Fabrics',
    description: '',
    unitOfMeasurement: 'meters',
    standardUnitCost: 150,
    reorderLevel: 1000,
    qualityStatus: 'Approved' as 'Approved' | 'Inspection Pending' | 'Alert',
  });

  // Inventory Transaction Modal state
  const [txMaterial, setTxMaterial] = useState<any | null>(null);
  const [txForm, setTxForm] = useState({
    movementType: 'Receipt' as 'Receipt' | 'Quality_Rejection' | 'Adjustment',
    quantityDelta: 500,
    referenceNote: '',
  });

  // Batch Modal state
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [editingBatch, setEditingBatch] = useState<any | null>(null);
  const [batchForm, setBatchForm] = useState({
    batchReference: '',
    supplierId: suppliers[0]?.id || '',
    materialId: materials[0]?.id || '',
    quantityReceived: 5000,
    quantityRejected: 0,
    unitPurchaseCost: 180,
    receivedDate: '2026-12-09',
    expectedAvailabilityDate: '2026-12-11',
    actualAvailabilityDate: '2026-12-11',
    qualityInspectionStatus: 'Approved' as
      | 'Pending inspection'
      | 'Approved'
      | 'Rejected'
      | 'Partially approved',
    batchStatus: 'Available' as
      | 'Expected'
      | 'Received'
      | 'Available'
      | 'Partially allocated'
      | 'Fully allocated'
      | 'Delayed'
      | 'Closed',
    notes: '',
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Deep-link cross-tab batch focus handler
  useEffect(() => {
    if (focusedBatchId && batches.length > 0) {
      const target = batches.find((b) => b.id === focusedBatchId);
      if (target) {
        setSubTab('batches');
        setSelectedBatch(target);
        setSearchQuery('');
        setBatchQualityFilter('All');
      }
      onClearFocusedBatch?.();
    }
  }, [focusedBatchId, batches, onClearFocusedBatch]);

  const categories = Array.from(new Set(materials.map((m) => m.category))).filter(Boolean);
  const totalLowStock = materials.filter((m) => m.isLowStock).length;
  const totalPendingInspectionBatches = batches.filter(
    (b) => b.qualityInspectionStatus === 'Pending inspection'
  ).length;
  const totalOverReservedBatches = batches.filter((b) => b.isOverReserved).length;

  const filteredMaterials = materials.filter((m) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      m.name.toLowerCase().includes(q) ||
      m.code.toLowerCase().includes(q) ||
      m.category.toLowerCase().includes(q);
    const matchesCat = categoryFilter === 'All' || m.category === categoryFilter;
    const matchesAlert =
      stockAlertFilter === 'All' ||
      (stockAlertFilter === 'LowStock' && m.isLowStock) ||
      (stockAlertFilter === 'Healthy' && !m.isLowStock);
    return matchesSearch && matchesCat && matchesAlert;
  });

  const filteredBatches = batches.filter((b) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      b.batchReference.toLowerCase().includes(q) ||
      (b.supplierName || '').toLowerCase().includes(q) ||
      (b.materialName || '').toLowerCase().includes(q) ||
      (b.materialCode || '').toLowerCase().includes(q) ||
      b.qualityInspectionStatus.toLowerCase().includes(q) ||
      b.batchStatus.toLowerCase().includes(q);
    const matchesQuality =
      batchQualityFilter === 'All' ||
      (batchQualityFilter === 'OverReserved' && b.isOverReserved) ||
      b.qualityInspectionStatus === batchQualityFilter;
    return matchesSearch && matchesQuality;
  });

  const activeMaterial =
    materials.find((m) => m.id === selectedMaterial?.id) || filteredMaterials[0] || null;
  const activeBatch =
    batches.find((b) => b.id === selectedBatch?.id) || filteredBatches[0] || null;

  const handleFocusBatchInTab = (batchId: string) => {
    const target = batches.find((b) => b.id === batchId);
    setSubTab('batches');
    setSearchQuery('');
    setBatchQualityFilter('All');
    if (target) {
      setSelectedBatch(target);
    }
  };

  const openCreateMaterial = () => {
    setEditingMaterial(null);
    setErrorMsg(null);
    setMatForm({
      name: '',
      code: `MAT-NEW-${Math.floor(100 + Math.random() * 899)}`,
      category: 'Woven Fabrics',
      description: '',
      unitOfMeasurement: 'meters',
      standardUnitCost: 150,
      reorderLevel: 1000,
      qualityStatus: 'Approved',
    });
    setShowMaterialModal(true);
  };

  const openEditMaterial = (mat: any) => {
    setEditingMaterial(mat);
    setErrorMsg(null);
    setMatForm({
      name: mat.name,
      code: mat.code,
      category: mat.category,
      description: mat.description || '',
      unitOfMeasurement: mat.unitOfMeasurement,
      standardUnitCost: Number(mat.standardUnitCost),
      reorderLevel: Number(mat.reorderLevel),
      qualityStatus: mat.qualityStatus,
    });
    setShowMaterialModal(true);
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setPageError(null);

    const parsed = MaterialInputSchema.safeParse(matForm);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues.map((i) => i.message).join(' · '));
      return;
    }

    setSubmitting(true);
    try {
      if (editingMaterial) {
        await apiFetch(`/api/materials/${editingMaterial.id}`, {
          method: 'PATCH',
          body: JSON.stringify(parsed.data),
        });
        setSuccessMsg(`Material "${parsed.data.code} — ${parsed.data.name}" updated in PostgreSQL.`);
      } else {
        const res = await apiFetch<{ data: any }>('/api/materials', {
          method: 'POST',
          body: JSON.stringify(parsed.data),
        });
        setSuccessMsg(`Material "${parsed.data.code} — ${parsed.data.name}" created in PostgreSQL.`);
        if (res?.data) {
          setSelectedMaterial(res.data);
        }
      }
      setShowMaterialModal(false);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save material.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStockTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txMaterial) return;
    setErrorMsg(null);
    setPageError(null);

    const parsed = StockTransactionInputSchema.safeParse(txForm);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues.map((i) => i.message).join(' · '));
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(`/api/materials/${txMaterial.id}/transactions`, {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setSuccessMsg(
        `Inventory transaction (${parsed.data.movementType}: ${parsed.data.quantityDelta} ${txMaterial.unitOfMeasurement}) recorded for ${txMaterial.code}.`
      );
      setTxMaterial(null);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to commit stock movement.');
    } finally {
      setSubmitting(false);
    }
  };

  const openCreateBatch = () => {
    setEditingBatch(null);
    setErrorMsg(null);
    setBatchForm({
      batchReference: `BCH-LOT-${Math.floor(100 + Math.random() * 899)}`,
      supplierId: suppliers[0]?.id || '',
      materialId: materials[0]?.id || '',
      quantityReceived: 4000,
      quantityRejected: 0,
      unitPurchaseCost: Number(materials[0]?.standardUnitCost || 180),
      receivedDate: '2026-12-09',
      expectedAvailabilityDate: '2026-12-11',
      actualAvailabilityDate: '2026-12-11',
      qualityInspectionStatus: 'Approved',
      batchStatus: 'Available',
      notes: '',
    });
    setShowBatchModal(true);
  };

  const openEditBatch = (batch: any) => {
    setEditingBatch(batch);
    setErrorMsg(null);
    setBatchForm({
      batchReference: batch.batchReference,
      supplierId: batch.supplierId,
      materialId: batch.materialId,
      quantityReceived: Number(batch.quantityReceived),
      quantityRejected: Number(batch.quantityRejected),
      unitPurchaseCost: Number(batch.unitPurchaseCost),
      receivedDate: batch.receivedDate,
      expectedAvailabilityDate: batch.expectedAvailabilityDate,
      actualAvailabilityDate: batch.actualAvailabilityDate,
      qualityInspectionStatus: batch.qualityInspectionStatus,
      batchStatus: batch.batchStatus,
      notes: batch.notes || '',
    });
    setShowBatchModal(true);
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setPageError(null);

    const parsed = BatchInputSchema.safeParse(batchForm);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues.map((i) => i.message).join(' · '));
      return;
    }

    if (parsed.data.quantityRejected > parsed.data.quantityReceived) {
      setErrorMsg('Rejected quantity cannot exceed received quantity.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingBatch) {
        const res = await apiFetch<{ data: any; overReservedOrdersFlagged?: string[] }>(
          `/api/batches/${editingBatch.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify(parsed.data),
          }
        );
        const flaggedOrders = res?.overReservedOrdersFlagged || [];
        if (flaggedOrders.length > 0) {
          setSuccessMsg(
            `Batch "${parsed.data.batchReference}" updated. Rejected stock deducted and ${flaggedOrders.length} over-reserved order(s) flagged at risk.`
          );
        } else {
          setSuccessMsg(
            `Supplier batch "${parsed.data.batchReference}" inspection and availability updated in PostgreSQL.`
          );
        }
        if (res?.data) {
          setSelectedBatch(res.data);
        }
      } else {
        const res = await apiFetch<{ data: any }>('/api/batches', {
          method: 'POST',
          body: JSON.stringify(parsed.data),
        });
        setSuccessMsg(
          `Supplier batch "${parsed.data.batchReference}" received and synced with material inventory.`
        );
        if (res?.data) {
          setSelectedBatch(res.data);
        }
      }
      setShowBatchModal(false);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save supplier batch.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Mode Switcher with Cropped Textile Warehouse Banner */}
      <TextilePageHeader
        eyebrow="Fabric Rolls, Trims & Lot Traceability · PostgreSQL Inventory Ledger"
        title="Materials, Inventory & Supplier Batches"
        subtitle="Track raw material stock movements, active reservations, quality rejections, and supplier batch inspection statuses."
        imageUrl="/images/textile-warehouse-rolls.webp"
        imageAlt="Industrial warehouse racks storing labeled woven fabric rolls and garment material batches"
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-[#111827] rounded-lg">
              <button
                type="button"
                onClick={() => setSubTab('materials')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  subTab === 'materials'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Materials & Inventory ({materials.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('batches')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  subTab === 'batches'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Supplier Batches ({batches.length})
              </button>
            </div>

            {subTab === 'materials' ? (
              <button
                type="button"
                onClick={openCreateMaterial}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add Material
              </button>
            ) : (
              <button
                type="button"
                onClick={openCreateBatch}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Log Supplier Batch
              </button>
            )}
          </div>
        }
      />

      {/* Dismissible Success Banner */}
      {successMsg && (
        <div
          role="status"
          className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-teal-900"
        >
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Dismiss success message"
            className="p-1 text-teal-700 hover:text-teal-950"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Dismissible Page Error Banner */}
      {pageError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-900"
        >
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{pageError}</span>
          </div>
          <button
            type="button"
            onClick={() => setPageError(null)}
            aria-label="Dismiss error message"
            className="p-1 text-red-700 hover:text-red-950"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Tracked Material SKUs</div>
          <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-0.5">
            {materials.length}
          </div>
          <div className="text-[11px] text-slate-500">Woven fabrics, trims, threads & packaging</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Low-Stock Warnings</div>
          <div className="text-xl font-bold font-mono-tabular text-amber-600 mt-0.5">
            {totalLowStock}
          </div>
          <div className="text-[11px] text-amber-700">Available stock below reorder level</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Supplier Batches</div>
          <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-0.5">
            {batches.length}
          </div>
          <div className="text-[11px] text-slate-500">
            {totalOverReservedBatches > 0
              ? `${totalOverReservedBatches} batch(es) over-reserved after QA rejection`
              : 'Full lot traceability to suppliers'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Pending Quality Inspections</div>
          <div className="text-xl font-bold font-mono-tabular text-amber-600 mt-0.5">
            {totalPendingInspectionBatches}
          </div>
          <div className="text-[11px] text-slate-500">Blocked from production allocation</div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              subTab === 'materials'
                ? 'Search materials by SKU code, name, or category...'
                : 'Search supplier batches by reference, supplier, material, or status...'
            }
            aria-label="Search materials or batches"
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-600"
          />
        </div>

        {subTab === 'materials' ? (
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter materials by category"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium"
            >
              <option value="All">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={stockAlertFilter}
              onChange={(e) => setStockAlertFilter(e.target.value)}
              aria-label="Filter materials by stock status"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium"
            >
              <option value="All">All Stock Levels</option>
              <option value="LowStock">Low-Stock Alerts Only</option>
              <option value="Healthy">Healthy Stock Only</option>
            </select>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={batchQualityFilter}
              onChange={(e) => setBatchQualityFilter(e.target.value)}
              aria-label="Filter batches by quality inspection status"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium"
            >
              <option value="All">All Inspection Statuses</option>
              <option value="Approved">Approved</option>
              <option value="Partially approved">Partially approved</option>
              <option value="Pending inspection">Pending inspection</option>
              <option value="Rejected">Rejected</option>
              <option value="OverReserved">Over-Reserved / Risk</option>
            </select>
          </div>
        )}
      </div>

      {/* SUB-VIEW 1: MATERIALS & INVENTORY */}
      {subTab === 'materials' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div
            className={`${
              activeMaterial ? 'lg:col-span-7' : 'lg:col-span-12'
            } bg-white border border-slate-200 rounded-xl overflow-hidden self-start`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Code & Material Name</th>
                    <th className="py-3 px-3">Unit Cost</th>
                    <th className="py-3 px-3 text-right">Available Qty</th>
                    <th className="py-3 px-3 text-right">Reserved Qty</th>
                    <th className="py-3 px-3 text-right">Rejected Qty</th>
                    <th className="py-3 px-3 text-right">Reorder Level</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {loading && materials.length === 0 ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="py-4 px-4">
                          <div className="h-3.5 w-24 bg-slate-200 rounded mb-1.5" />
                          <div className="h-3 w-36 bg-slate-100 rounded" />
                        </td>
                        <td className="py-4 px-3">
                          <div className="h-3.5 w-16 bg-slate-200 rounded" />
                        </td>
                        <td className="py-4 px-3 text-right">
                          <div className="h-3.5 w-20 bg-slate-200 rounded ml-auto" />
                        </td>
                        <td className="py-4 px-3 text-right">
                          <div className="h-3.5 w-14 bg-slate-200 rounded ml-auto" />
                        </td>
                        <td className="py-4 px-3 text-right">
                          <div className="h-3.5 w-12 bg-slate-200 rounded ml-auto" />
                        </td>
                        <td className="py-4 px-3 text-right">
                          <div className="h-3.5 w-14 bg-slate-200 rounded ml-auto" />
                        </td>
                        <td className="py-4 px-4 text-right">
                          <div className="h-6 w-20 bg-slate-200 rounded ml-auto" />
                        </td>
                      </tr>
                    ))
                  ) : filteredMaterials.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-2">
                        <TextileEmptyState
                          title="No matching materials found"
                          description={
                            searchQuery || categoryFilter !== 'All' || stockAlertFilter !== 'All'
                              ? 'No materials match your active filters. Reset filters or add a new raw material SKU.'
                              : 'Your material catalog is empty. Add your first material SKU to track stock.'
                          }
                          actions={
                            <>
                              {(searchQuery ||
                                categoryFilter !== 'All' ||
                                stockAlertFilter !== 'All') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSearchQuery('');
                                    setCategoryFilter('All');
                                    setStockAlertFilter('All');
                                  }}
                                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                                >
                                  Reset Filters
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={openCreateMaterial}
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                              >
                                Add Material
                              </button>
                            </>
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    filteredMaterials.map((m) => (
                      <tr
                        key={m.id}
                        onClick={() => setSelectedMaterial(m)}
                        className={`cursor-pointer hover:bg-slate-50/80 transition-colors ${
                          activeMaterial?.id === m.id ? 'bg-teal-50/50' : ''
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-mono-tabular font-bold text-slate-900">{m.code}</div>
                          <div className="text-slate-700 font-medium">{m.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {m.category} · Unit: {m.unitOfMeasurement}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 font-mono-tabular text-slate-800">
                          {formatCurrencyINR(m.standardUnitCost)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-tabular font-semibold">
                          <span className={m.isLowStock ? 'text-amber-600' : 'text-teal-700'}>
                            {m.currentAvailableQuantity.toLocaleString('en-IN')}{' '}
                            {m.unitOfMeasurement}
                          </span>
                          {m.isLowStock && (
                            <span className="block text-[10px] text-amber-700 font-semibold">
                              Low-Stock Alert
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-tabular text-blue-700 font-medium">
                          {m.reservedQuantity.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-tabular text-red-600">
                          {m.rejectedQuantity.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-tabular text-slate-500">
                          {m.reorderLevel.toLocaleString('en-IN')}
                        </td>
                        <td
                          className="py-3.5 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setSelectedMaterial(m)}
                              aria-label={`Inspect material ${m.code}`}
                              className="p-1.5 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                              title="View Batches & Dependent Orders"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setErrorMsg(null);
                                setTxMaterial(m);
                                setTxForm({
                                  movementType: 'Receipt',
                                  quantityDelta: 500,
                                  referenceNote: `Stock transaction on ${m.code}`,
                                });
                              }}
                              aria-label={`Record stock transaction for ${m.code}`}
                              className="p-1.5 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                              title="Record Inventory Transaction"
                            >
                              <ArrowUpDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditMaterial(m)}
                              aria-label={`Edit material ${m.code}`}
                              className="p-1.5 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                              title="Edit Material"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Material Inspector Dossier */}
          {activeMaterial && (
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start">
              <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                <div>
                  <span className="font-mono-tabular text-xs font-bold text-teal-700">
                    {activeMaterial.code} · {activeMaterial.category}
                  </span>
                  <h2 className="text-base font-bold text-slate-900">{activeMaterial.name}</h2>
                  <p className="text-xs text-slate-500">
                    {activeMaterial.description || 'Standard production specification material'}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditMaterial(activeMaterial)}
                    aria-label={`Edit ${activeMaterial.code} details`}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                  >
                    Edit SKU
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMaterial(null)}
                    aria-label="Close material inspector"
                    className="p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Low-stock alert banner if below reorder level */}
              {activeMaterial.isLowStock && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Low-Stock Reorder Alert</div>
                    <div>
                      Available balance ({activeMaterial.currentAvailableQuantity.toLocaleString('en-IN')}{' '}
                      {activeMaterial.unitOfMeasurement}) is at or below reorder threshold (
                      {activeMaterial.reorderLevel.toLocaleString('en-IN')}{' '}
                      {activeMaterial.unitOfMeasurement}).
                    </div>
                  </div>
                </div>
              )}

              {/* Stock Balance Summary Cards */}
              <div className="grid grid-cols-3 gap-2.5 text-xs font-mono-tabular">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-sans text-slate-500">Available Stock</div>
                  <div
                    className={`text-sm font-bold mt-0.5 ${
                      activeMaterial.isLowStock ? 'text-amber-600' : 'text-teal-700'
                    }`}
                  >
                    {activeMaterial.currentAvailableQuantity.toLocaleString('en-IN')}{' '}
                    {activeMaterial.unitOfMeasurement}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-sans text-slate-500">Reserved Stock</div>
                  <div className="text-sm font-bold text-blue-700 mt-0.5">
                    {activeMaterial.reservedQuantity.toLocaleString('en-IN')}{' '}
                    {activeMaterial.unitOfMeasurement}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-sans text-slate-500">Rejected Stock</div>
                  <div className="text-sm font-bold text-red-600 mt-0.5">
                    {activeMaterial.rejectedQuantity.toLocaleString('en-IN')}{' '}
                    {activeMaterial.unitOfMeasurement}
                  </div>
                </div>
              </div>

              {/* Material Batch History with Cross-Link */}
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    Material Batch History ({activeMaterial.batches?.length || 0})
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Std Cost: {formatCurrencyINR(activeMaterial.standardUnitCost)}/
                    {activeMaterial.unitOfMeasurement}
                  </span>
                </div>
                {!activeMaterial.batches || activeMaterial.batches.length === 0 ? (
                  <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-slate-500">
                    No supplier batches logged for this material SKU yet.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {activeMaterial.batches.map((b: any) => (
                      <div
                        key={b.id}
                        className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="font-mono-tabular font-bold text-slate-900">
                              {b.batchReference}
                            </span>
                            <span className="text-slate-500 ml-1.5">· {b.supplierName}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleFocusBatchInTab(b.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0"
                          >
                            <span>Inspect Batch</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono-tabular text-slate-600">
                          <div>
                            Rcvd:{' '}
                            <strong className="text-slate-900">
                              {Number(b.quantityReceived || 0).toLocaleString('en-IN')}
                            </strong>
                          </div>
                          <div>
                            Rsrv:{' '}
                            <strong className="text-blue-700">
                              {Number(b.reservedQuantity || 0).toLocaleString('en-IN')}
                            </strong>
                          </div>
                          <div>
                            Avail:{' '}
                            <strong className="text-teal-700">
                              {Number(b.availableQuantity || 0).toLocaleString('en-IN')}
                            </strong>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                          <span>
                            QA:{' '}
                            <strong
                              className={
                                b.qualityInspectionStatus === 'Approved'
                                  ? 'text-teal-700'
                                  : b.qualityInspectionStatus === 'Rejected'
                                    ? 'text-red-600'
                                    : 'text-amber-700'
                              }
                            >
                              {b.qualityInspectionStatus}
                            </strong>
                          </span>
                          <span className="font-mono-tabular">
                            Avail Date: {b.actualAvailabilityDate}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Customer Orders Requiring Material */}
              <div className="space-y-2 text-xs border-t border-slate-200 pt-3">
                <div className="font-semibold text-slate-800">
                  Customer Orders Requiring Material ({activeMaterial.requiringOrders?.length || 0})
                </div>
                {!activeMaterial.requiringOrders || activeMaterial.requiringOrders.length === 0 ? (
                  <div className="text-slate-500">No active customer orders require this SKU.</div>
                ) : (
                  <div className="space-y-1.5">
                    {activeMaterial.requiringOrders.map((ro: any, i: number) => (
                      <div
                        key={i}
                        className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between"
                      >
                        <div>
                          <div className="font-mono-tabular font-semibold text-slate-900">
                            {ro.orderReference}
                          </div>
                          <div className="text-[11px] text-slate-500">{ro.productName}</div>
                        </div>
                        <div className="text-right font-mono-tabular">
                          <div>
                            {ro.allocatedQuantity.toLocaleString('en-IN')} /{' '}
                            {ro.requiredQuantity.toLocaleString('en-IN')}{' '}
                            {activeMaterial.unitOfMeasurement}
                          </div>
                          <div className="text-[11px] text-teal-700">{ro.fulfillmentStatus}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 2: SUPPLIER BATCH MANAGEMENT */}
      {subTab === 'batches' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div
            className={`${
              activeBatch ? 'lg:col-span-8' : 'lg:col-span-12'
            } bg-white border border-slate-200 rounded-xl overflow-hidden self-start`}
          >
            <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Allocation Guardrail:{' '}
                <strong>Only Approved or Partially Approved batch stock</strong> can be allocated to
                customer orders. Pending inspection or rejected stock is blocked from allocation.
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Batch Ref & Price</th>
                    <th className="py-3 px-3">Supplier & Material</th>
                    <th className="py-3 px-3 text-right">Received</th>
                    <th className="py-3 px-3 text-right">Rejected</th>
                    <th className="py-3 px-3 text-right">Reserved</th>
                    <th className="py-3 px-3 text-right">Available Qty</th>
                    <th className="py-3 px-3">Expected vs Actual Date</th>
                    <th className="py-3 px-3">Quality Inspection</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {loading && batches.length === 0 ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="py-4 px-4">
                          <div className="h-3.5 w-24 bg-slate-200 rounded mb-1" />
                          <div className="h-3 w-16 bg-slate-100 rounded" />
                        </td>
                        <td className="py-4 px-3">
                          <div className="h-3.5 w-32 bg-slate-200 rounded mb-1" />
                          <div className="h-3 w-24 bg-slate-100 rounded" />
                        </td>
                        <td className="py-4 px-3 text-right">
                          <div className="h-3.5 w-14 bg-slate-200 rounded ml-auto" />
                        </td>
                        <td className="py-4 px-3 text-right">
                          <div className="h-3.5 w-12 bg-slate-200 rounded ml-auto" />
                        </td>
                        <td className="py-4 px-3 text-right">
                          <div className="h-3.5 w-14 bg-slate-200 rounded ml-auto" />
                        </td>
                        <td className="py-4 px-3 text-right">
                          <div className="h-3.5 w-16 bg-slate-200 rounded ml-auto" />
                        </td>
                        <td className="py-4 px-3">
                          <div className="h-3.5 w-24 bg-slate-200 rounded" />
                        </td>
                        <td className="py-4 px-3">
                          <div className="h-3.5 w-20 bg-slate-200 rounded" />
                        </td>
                        <td className="py-4 px-4 text-right">
                          <div className="h-6 w-14 bg-slate-200 rounded ml-auto" />
                        </td>
                      </tr>
                    ))
                  ) : filteredBatches.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 px-6 text-center">
                        <div className="max-w-sm mx-auto space-y-2">
                          <div className="text-sm font-semibold text-slate-900">
                            No matching supplier batches found
                          </div>
                          <p className="text-xs text-slate-500">
                            {searchQuery || batchQualityFilter !== 'All'
                              ? 'No supplier batches match your current search or quality inspection filter.'
                              : 'No supplier batches have been received yet. Log a batch to record incoming material quantities and prices.'}
                          </p>
                          <div className="pt-2 flex items-center justify-center gap-2">
                            {(searchQuery || batchQualityFilter !== 'All') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchQuery('');
                                  setBatchQualityFilter('All');
                                }}
                                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                              >
                                Reset Filters
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={openCreateBatch}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                            >
                              Log Supplier Batch
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredBatches.map((b) => (
                      <tr
                        key={b.id}
                        onClick={() => setSelectedBatch(b)}
                        className={`cursor-pointer hover:bg-slate-50/80 transition-colors ${
                          activeBatch?.id === b.id ? 'bg-teal-50/50' : ''
                        }`}
                      >
                        <td className="py-3.5 px-4 font-mono-tabular">
                          <div className="font-bold text-slate-900">{b.batchReference}</div>
                          <div className="text-[11px] text-slate-500">
                            {formatCurrencyINR(b.unitPurchaseCost)}/{b.unitOfMeasurement}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="font-semibold text-slate-900">{b.materialName}</div>
                          <div className="text-[11px] text-slate-500">{b.supplierName}</div>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-tabular text-slate-800">
                          {b.quantityReceived.toLocaleString('en-IN')} {b.unitOfMeasurement}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-tabular text-red-600">
                          {b.quantityRejected.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-tabular text-blue-700 font-medium">
                          {b.reservedQuantity.toLocaleString('en-IN')}
                          {b.isOverReserved && (
                            <span className="block text-[10px] text-red-600 font-semibold">
                              Over-Reserved (-{b.overReservedShortfallQty.toLocaleString('en-IN')})
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-tabular font-bold text-teal-700">
                          {b.availableQuantity.toLocaleString('en-IN')} {b.unitOfMeasurement}
                        </td>
                        <td className="py-3.5 px-3 font-mono-tabular">
                          <div className="text-slate-600">Exp: {b.expectedAvailabilityDate}</div>
                          <div
                            className={
                              b.delayDays > 0 ? 'text-red-600 font-semibold' : 'text-slate-900'
                            }
                          >
                            Act: {b.actualAvailabilityDate}{' '}
                            {b.delayDays > 0 ? `(+${b.delayDays}d)` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          {b.qualityInspectionStatus === 'Approved' ? (
                            <span className="inline-flex items-center gap-1 text-teal-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approved
                            </span>
                          ) : b.qualityInspectionStatus === 'Pending inspection' ? (
                            <span className="inline-flex items-center gap-1 text-amber-600 font-medium">
                              <Clock className="w-3.5 h-3.5" />
                              Pending inspection
                            </span>
                          ) : b.qualityInspectionStatus === 'Rejected' ? (
                            <span className="text-red-600 font-semibold">Rejected</span>
                          ) : (
                            <span className="text-amber-700 font-medium">
                              {b.qualityInspectionStatus}
                            </span>
                          )}
                          <div
                            className={`text-[11px] ${
                              b.batchStatus === 'Delayed' ? 'text-red-600 font-medium' : 'text-slate-500'
                            }`}
                          >
                            {b.batchStatus}
                          </div>
                        </td>
                        <td
                          className="py-3.5 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setSelectedBatch(b)}
                              aria-label={`Inspect batch ${b.batchReference}`}
                              className="p-1.5 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                              title="Inspect Batch & Quality Status"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditBatch(b)}
                              aria-label={`Edit batch ${b.batchReference}`}
                              className="p-1.5 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                              title="Update Quality Inspection & Availability"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Batch Details & Quality Inspection Dossier */}
          {activeBatch && (
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start">
              <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                <div>
                  <span className="font-mono-tabular text-xs font-bold text-teal-700">
                    {activeBatch.batchReference} · {activeBatch.materialCode}
                  </span>
                  <h2 className="text-base font-bold text-slate-900">{activeBatch.materialName}</h2>
                  <p className="text-xs text-slate-500">
                    Supplied by <strong className="text-slate-700">{activeBatch.supplierName}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditBatch(activeBatch)}
                    aria-label={`Update inspection for ${activeBatch.batchReference}`}
                    className="px-2.5 py-1 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
                  >
                    Record QA / Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBatch(null)}
                    aria-label="Close batch dossier"
                    className="p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Over-Reservation Risk Warning */}
              {activeBatch.isOverReserved && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 space-y-1 text-xs text-red-900">
                  <div className="font-semibold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                    Batch Over-Reserved After Quality Rejection
                  </div>
                  <p className="text-red-800">
                    Active order reservations ({activeBatch.reservedQuantity.toLocaleString('en-IN')}{' '}
                    {activeBatch.unitOfMeasurement}) exceed usable approved stock (
                    {activeBatch.usableApprovedQty.toLocaleString('en-IN')}{' '}
                    {activeBatch.unitOfMeasurement}) by{' '}
                    <strong className="font-mono-tabular">
                      {activeBatch.overReservedShortfallQty.toLocaleString('en-IN')}{' '}
                      {activeBatch.unitOfMeasurement}
                    </strong>
                    . Dependent customer orders have been flagged at risk.
                  </p>
                </div>
              )}

              {/* Batch Quantities & Price Breakdown */}
              <div className="grid grid-cols-2 gap-2.5 text-xs font-mono-tabular">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-sans text-slate-500">Quantity Received</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {activeBatch.quantityReceived.toLocaleString('en-IN')}{' '}
                    {activeBatch.unitOfMeasurement}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-sans text-slate-500">Unit Purchase Cost</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {formatCurrencyINR(activeBatch.unitPurchaseCost)} /{' '}
                    {activeBatch.unitOfMeasurement}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-sans text-slate-500">Rejected by QA</div>
                  <div className="font-bold text-red-600 mt-0.5">
                    {activeBatch.quantityRejected.toLocaleString('en-IN')}{' '}
                    {activeBatch.unitOfMeasurement}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-sans text-slate-500">Allocatable Available</div>
                  <div className="font-bold text-teal-700 mt-0.5">
                    {activeBatch.availableQuantity.toLocaleString('en-IN')}{' '}
                    {activeBatch.unitOfMeasurement}
                  </div>
                </div>
              </div>

              {/* Inspection & Availability Metadata */}
              <div className="space-y-1.5 text-xs border-t border-slate-200 pt-3">
                <div className="flex justify-between">
                  <span className="text-slate-500">Quality Inspection Status</span>
                  <span
                    className={`font-semibold ${
                      activeBatch.qualityInspectionStatus === 'Approved'
                        ? 'text-teal-700'
                        : activeBatch.qualityInspectionStatus === 'Rejected'
                          ? 'text-red-600'
                          : 'text-amber-700'
                    }`}
                  >
                    {activeBatch.qualityInspectionStatus}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Batch Operational Status</span>
                  <span className="font-semibold text-slate-900">{activeBatch.batchStatus}</span>
                </div>
                <div className="flex justify-between font-mono-tabular">
                  <span className="font-sans text-slate-500">Received Date</span>
                  <span className="text-slate-800">{activeBatch.receivedDate}</span>
                </div>
                <div className="flex justify-between font-mono-tabular">
                  <span className="font-sans text-slate-500">Expected Availability</span>
                  <span className="text-slate-800">{activeBatch.expectedAvailabilityDate}</span>
                </div>
                <div className="flex justify-between font-mono-tabular">
                  <span className="font-sans text-slate-500">Actual Availability</span>
                  <span
                    className={
                      activeBatch.delayDays > 0
                        ? 'text-red-600 font-semibold'
                        : 'text-slate-900 font-medium'
                    }
                  >
                    {activeBatch.actualAvailabilityDate}{' '}
                    {activeBatch.delayDays > 0 ? `(+${activeBatch.delayDays}d delay)` : '(On Time)'}
                  </span>
                </div>
              </div>

              {/* Active Order Reservations on This Batch */}
              <div className="space-y-2 text-xs border-t border-slate-200 pt-3">
                <div className="font-semibold text-slate-800">
                  Active Order Reservations ({activeBatch.allocations?.length || 0})
                </div>
                {!activeBatch.allocations || activeBatch.allocations.length === 0 ? (
                  <div className="text-slate-500">
                    No customer orders currently hold reservations on this batch.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {activeBatch.allocations.map((al: any, idx: number) => (
                      <div
                        key={al.allocationId || al.id || idx}
                        className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between"
                      >
                        <div>
                          <div className="font-mono-tabular font-bold text-slate-900">
                            {al.orderReference}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {al.customerName} · {al.productName}
                          </div>
                        </div>
                        <div className="text-right font-mono-tabular">
                          <div className="font-semibold text-blue-700">
                            {al.allocatedQuantity.toLocaleString('en-IN')}{' '}
                            {activeBatch.unitOfMeasurement}
                          </div>
                          <div
                            className={`text-[11px] ${
                              al.orderStatus === 'Delayed'
                                ? 'text-red-600 font-semibold'
                                : 'text-slate-500'
                            }`}
                          >
                            {al.orderStatus}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Material Add/Edit Modal */}
      {showMaterialModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingMaterial ? 'Edit Material' : 'Add New Material'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingMaterial ? 'Edit Material' : 'Add New Material'}
              </h2>
              <button
                type="button"
                onClick={() => setShowMaterialModal(false)}
                aria-label="Close material modal"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {errorMsg}
              </div>
            )}
            <form onSubmit={handleSaveMaterial} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Material Code *</label>
                  <input
                    type="text"
                    required
                    value={matForm.code}
                    onChange={(e) => setMatForm({ ...matForm, code: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Category *</label>
                  <input
                    type="text"
                    required
                    value={matForm.category}
                    onChange={(e) => setMatForm({ ...matForm, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Material Name *</label>
                <input
                  type="text"
                  required
                  value={matForm.name}
                  onChange={(e) => setMatForm({ ...matForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unit (UOM) *</label>
                  <input
                    type="text"
                    required
                    value={matForm.unitOfMeasurement}
                    onChange={(e) => setMatForm({ ...matForm, unitOfMeasurement: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Std Unit Cost (INR) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={matForm.standardUnitCost}
                    onChange={(e) =>
                      setMatForm({ ...matForm, standardUnitCost: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Reorder Level *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={matForm.reorderLevel}
                    onChange={(e) =>
                      setMatForm({ ...matForm, reorderLevel: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={matForm.description}
                  onChange={(e) => setMatForm({ ...matForm, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowMaterialModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  {submitting ? 'Saving...' : 'Save Material'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Valid Stock Movement Transaction Modal */}
      {txMaterial && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Record Inventory Transaction (${txMaterial.code})`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                Record Inventory Transaction ({txMaterial.code})
              </h2>
              <button
                type="button"
                onClick={() => setTxMaterial(null)}
                aria-label="Close transaction modal"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {errorMsg}
              </div>
            )}
            <form onSubmit={handleStockTransaction} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Transaction Type *</label>
                <select
                  value={txForm.movementType}
                  onChange={(e) =>
                    setTxForm({
                      ...txForm,
                      movementType: e.target.value as
                        | 'Receipt'
                        | 'Quality_Rejection'
                        | 'Adjustment',
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Receipt">Stock Receipt (+ Available)</option>
                  <option value="Quality_Rejection">
                    Quality Rejection (- Available, + Rejected)
                  </option>
                  <option value="Adjustment">Cycle Count Adjustment (+/-)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Quantity ({txMaterial.unitOfMeasurement}) *
                </label>
                <input
                  type="number"
                  required
                  value={txForm.quantityDelta}
                  onChange={(e) =>
                    setTxForm({ ...txForm, quantityDelta: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Audit Reference Note *
                </label>
                <input
                  type="text"
                  required
                  value={txForm.referenceNote}
                  onChange={(e) => setTxForm({ ...txForm, referenceNote: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setTxMaterial(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700"
                >
                  {submitting ? 'Recording...' : 'Commit Stock Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Batch Create/Edit Modal */}
      {showBatchModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            editingBatch
              ? `Update Supplier Batch ${editingBatch.batchReference}`
              : 'Log New Supplier Batch'
          }
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingBatch
                  ? `Update Supplier Batch ${editingBatch.batchReference}`
                  : 'Log New Supplier Batch'}
              </h2>
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                aria-label="Close batch modal"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {errorMsg}
              </div>
            )}
            <form onSubmit={handleSaveBatch} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Batch Reference *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingBatch)}
                    value={batchForm.batchReference}
                    onChange={(e) =>
                      setBatchForm({ ...batchForm, batchReference: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Unit Purchase Cost (INR) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={batchForm.unitPurchaseCost}
                    onChange={(e) =>
                      setBatchForm({
                        ...batchForm,
                        unitPurchaseCost: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              {!editingBatch && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Supplier *</label>
                    <select
                      value={batchForm.supplierId}
                      onChange={(e) =>
                        setBatchForm({ ...batchForm, supplierId: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Material *</label>
                    <select
                      value={batchForm.materialId}
                      onChange={(e) =>
                        setBatchForm({ ...batchForm, materialId: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.code} — {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Quantity Received *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={batchForm.quantityReceived}
                    onChange={(e) =>
                      setBatchForm({
                        ...batchForm,
                        quantityReceived: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Quantity Rejected (QA)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={batchForm.quantityRejected}
                    onChange={(e) =>
                      setBatchForm({
                        ...batchForm,
                        quantityRejected: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Received Date</label>
                  <input
                    type="date"
                    value={batchForm.receivedDate}
                    onChange={(e) => setBatchForm({ ...batchForm, receivedDate: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Expected Avail.</label>
                  <input
                    type="date"
                    value={batchForm.expectedAvailabilityDate}
                    onChange={(e) =>
                      setBatchForm({ ...batchForm, expectedAvailabilityDate: e.target.value })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Actual Avail.</label>
                  <input
                    type="date"
                    value={batchForm.actualAvailabilityDate}
                    onChange={(e) =>
                      setBatchForm({ ...batchForm, actualAvailabilityDate: e.target.value })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Quality Inspection Status *
                  </label>
                  <select
                    value={batchForm.qualityInspectionStatus}
                    onChange={(e) =>
                      setBatchForm({
                        ...batchForm,
                        qualityInspectionStatus: e.target.value as any,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Pending inspection">Pending inspection</option>
                    <option value="Approved">Approved</option>
                    <option value="Partially approved">Partially approved</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Batch Status *</label>
                  <select
                    value={batchForm.batchStatus}
                    onChange={(e) =>
                      setBatchForm({ ...batchForm, batchStatus: e.target.value as any })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Expected">Expected</option>
                    <option value="Received">Received</option>
                    <option value="Available">Available</option>
                    <option value="Partially allocated">Partially allocated</option>
                    <option value="Fully allocated">Fully allocated</option>
                    <option value="Delayed">Delayed</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>
              </div>

              {editingBatch && Number(editingBatch.reservedQuantity) > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                  Active order reservations on this batch:{' '}
                  <strong className="font-mono-tabular">
                    {Number(editingBatch.reservedQuantity).toLocaleString('en-IN')}{' '}
                    {editingBatch.unitOfMeasurement}
                  </strong>
                  . If quality rejection reduces usable stock below reserved stock, dependent orders
                  will be automatically flagged at risk.
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1">Batch Notes</label>
                <textarea
                  rows={2}
                  value={batchForm.notes}
                  onChange={(e) => setBatchForm({ ...batchForm, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowBatchModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  {submitting ? 'Saving Batch...' : 'Save Supplier Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
