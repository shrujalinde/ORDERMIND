import React, { useState } from 'react';
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  Eye,
  AlertTriangle,
  CheckCircle2,
  X,
  ArrowRight,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.ts';
import { SupplierInputSchema } from '../../lib/validation/schemas.ts';
import { formatCurrencyINR } from '../../lib/utilities/financialEngine.ts';
import {
  TextilePageHeader,
  TextileEmptyState,
} from '../../components/layout/TextilePageHeader.tsx';

interface SuppliersViewProps {
  suppliers: any[];
  loading?: boolean;
  onRefresh: () => Promise<void>;
  onInspectBatch?: (batchId: string) => void;
}

export const SuppliersView: React.FC<SuppliersViewProps> = ({
  suppliers,
  loading = false,
  onRefresh,
  onInspectBatch,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(
    suppliers[0]?.id || null
  );
  const [editingSupplier, setEditingSupplier] = useState<any | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [confirmDeleteSupplier, setConfirmDeleteSupplier] = useState<any | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    contactPerson: '',
    email: '',
    phone: '',
    address: '',
    category: 'Textiles & Fabrics',
    paymentTerms: 'Net 30',
    standardLeadTimeDays: 7,
    expediteCostPremiumPct: 12,
    notes: '',
    isActive: true,
    isAlternativeApproved: false,
  });

  const categories = Array.from(new Set(suppliers.map((s) => s.category)));

  const filteredSuppliers = suppliers.filter((s) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      s.name.toLowerCase().includes(q) ||
      s.contactPerson.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q);
    const matchesCategory = categoryFilter === 'All' || s.category === categoryFilter;
    const matchesStatus =
      statusFilter === 'All' ||
      (statusFilter === 'Active' && s.isActive) ||
      (statusFilter === 'Inactive' && !s.isActive);
    return matchesSearch && matchesCategory && matchesStatus;
  });

  const selectedSupplier =
    suppliers.find((s) => s.id === selectedSupplierId) || null;

  const openCreateModal = () => {
    setEditingSupplier(null);
    setFormError(null);
    setFormData({
      name: '',
      contactPerson: '',
      email: '',
      phone: '',
      address: '',
      category: 'Textiles & Fabrics',
      paymentTerms: 'Net 30',
      standardLeadTimeDays: 7,
      expediteCostPremiumPct: 12,
      notes: '',
      isActive: true,
      isAlternativeApproved: false,
    });
    setShowModal(true);
  };

  const openEditModal = (sup: any) => {
    setEditingSupplier(sup);
    setFormError(null);
    setFormData({
      name: sup.name,
      contactPerson: sup.contactPerson,
      email: sup.email,
      phone: sup.phone,
      address: sup.address,
      category: sup.category,
      paymentTerms: sup.paymentTerms,
      standardLeadTimeDays: Number(sup.standardLeadTimeDays),
      expediteCostPremiumPct: Number(sup.expediteCostPremiumPct || 12),
      notes: sup.notes || '',
      isActive: Boolean(sup.isActive),
      isAlternativeApproved: Boolean(sup.isAlternativeApproved),
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setPageError(null);

    const parsed = SupplierInputSchema.safeParse(formData);
    if (!parsed.success) {
      setFormError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setSubmitting(true);
    try {
      if (editingSupplier) {
        const updated = await apiFetch<any>(`/api/suppliers/${editingSupplier.id}`, {
          method: 'PATCH',
          body: JSON.stringify(parsed.data),
        });
        setSuccessMsg(`Supplier "${updated.name}" updated and saved to PostgreSQL.`);
        setSelectedSupplierId(updated.id);
      } else {
        const created = await apiFetch<any>('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify(parsed.data),
        });
        setSuccessMsg(`Supplier "${created.name}" created and persisted to PostgreSQL.`);
        setSelectedSupplierId(created.id);
      }
      setShowModal(false);
      await onRefresh();
    } catch (err: any) {
      setFormError(err.message || 'Failed to save supplier.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteOrDeactivate = async () => {
    if (!confirmDeleteSupplier) return;
    setSubmitting(true);
    setPageError(null);
    try {
      const res = await apiFetch<any>(`/api/suppliers/${confirmDeleteSupplier.id}`, {
        method: 'DELETE',
      });
      if (res.deactivated) {
        setSuccessMsg(
          `Supplier "${confirmDeleteSupplier.name}" has historical batches and was safely marked Inactive.`
        );
      } else {
        setSuccessMsg(`Supplier "${confirmDeleteSupplier.name}" permanently deleted.`);
        if (selectedSupplierId === confirmDeleteSupplier.id) {
          setSelectedSupplierId(null);
        }
      }
      setConfirmDeleteSupplier(null);
      await onRefresh();
    } catch (err: any) {
      setPageError(err.message || 'Failed to delete or deactivate supplier.');
      setConfirmDeleteSupplier(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header with Cropped Textile Manufacturing Banner */}
      <TextilePageHeader
        eyebrow="Textile Mills & Trim Vendors · Live Batch Delivery Telemetry"
        title="Supplier Management"
        subtitle="Manage raw material vendors, lead times, recorded batch delivery performance, and supplier batch history."
        imageUrl="/images/textile-weaving-inspection.webp"
        imageAlt="Textile mill quality inspection table and woven fabric looms"
        actions={
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Supplier
          </button>
        }
      />

      {/* Feedback Banners: Success & Error States */}
      {successMsg && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
            <span className="font-medium">{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Dismiss success message"
            className="p-1 text-teal-700 hover:text-teal-950"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {pageError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span className="font-medium">{pageError}</span>
          </div>
          <button
            type="button"
            onClick={() => setPageError(null)}
            aria-label="Dismiss error message"
            className="p-1 text-red-700 hover:text-red-950"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filters & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search suppliers by name, contact person, email, or category..."
            aria-label="Search suppliers"
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter suppliers by category"
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium"
          >
            <option value="All">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['All', 'Active', 'Inactive'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content Split: Suppliers Table + Detail & Batch History Dossier */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div
          className={`${
            selectedSupplier ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-white border border-slate-200 rounded-xl overflow-hidden self-start`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Supplier & Contact</th>
                  <th className="py-3 px-3">Category & Terms</th>
                  <th className="py-3 px-3 text-right">Lead Time</th>
                  <th className="py-3 px-3 text-right">Batches</th>
                  <th className="py-3 px-3 text-right">On-Time %</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {loading ? (
                  Array.from({ length: 3 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="py-4 px-4">
                        <div className="h-3.5 bg-slate-200 rounded w-40 mb-1.5" />
                        <div className="h-2.5 bg-slate-100 rounded w-56" />
                      </td>
                      <td className="py-4 px-3">
                        <div className="h-3 bg-slate-200 rounded w-28" />
                      </td>
                      <td className="py-4 px-3 text-right">
                        <div className="h-3 bg-slate-200 rounded w-12 ml-auto" />
                      </td>
                      <td className="py-4 px-3 text-right">
                        <div className="h-3 bg-slate-200 rounded w-8 ml-auto" />
                      </td>
                      <td className="py-4 px-3 text-right">
                        <div className="h-3 bg-slate-200 rounded w-12 ml-auto" />
                      </td>
                      <td className="py-4 px-3">
                        <div className="h-3 bg-slate-200 rounded w-14" />
                      </td>
                      <td className="py-4 px-4 text-right">
                        <div className="h-6 bg-slate-200 rounded w-20 ml-auto" />
                      </td>
                    </tr>
                  ))
                ) : filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-2">
                      <TextileEmptyState
                        title="No suppliers match the current filters"
                        description="Clear active search/filter criteria or add a new raw material textile & trim supplier."
                        actions={
                          <>
                            {(searchQuery || categoryFilter !== 'All' || statusFilter !== 'All') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchQuery('');
                                  setCategoryFilter('All');
                                  setStatusFilter('All');
                                }}
                                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                              >
                                Reset Filters
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={openCreateModal}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                            >
                              Add Supplier
                            </button>
                          </>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filteredSuppliers.map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedSupplierId(s.id)}
                      className={`cursor-pointer hover:bg-slate-50/80 transition-colors ${
                        selectedSupplier?.id === s.id ? 'bg-teal-50/40' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">{s.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.contactPerson} · {s.email} · {s.phone}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="text-slate-800">{s.category}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.paymentTerms}
                          {s.isAlternativeApproved ? ' · Approved Alt' : ' · Primary Mill'}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                        {s.standardLeadTimeDays} days
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-tabular text-slate-800">
                        {s.batchesCount || 0}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-tabular font-semibold">
                        {s.onTimeRatePct === null || s.onTimeRatePct === undefined ? (
                          <span className="text-slate-500 font-sans text-[11px] italic">
                            Insufficient history
                          </span>
                        ) : (
                          <span
                            className={
                              s.onTimeRatePct < 80 ? 'text-amber-600' : 'text-teal-700'
                            }
                          >
                            {s.onTimeRatePct}%
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {s.isActive ? (
                          <span className="text-teal-700 font-medium">Active</span>
                        ) : (
                          <span className="text-slate-400">Inactive</span>
                        )}
                      </td>
                      <td
                        className="py-3.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedSupplierId(s.id)}
                            aria-label={`View details for ${s.name}`}
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                            title="Inspect Details & Batch History"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            aria-label={`Edit ${s.name}`}
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                            title="Edit Supplier"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSupplier(s)}
                            aria-label={`Deactivate or delete ${s.name}`}
                            className="p-1.5 rounded hover:bg-red-50 text-slate-500 hover:text-red-600"
                            title="Delete or Deactivate Supplier"
                          >
                            <Trash2 className="w-4 h-4" />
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

        {/* Supplier Details & Batch History Dossier */}
        {selectedSupplier && (
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5 self-start">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <div className="text-[11px] font-medium text-teal-700">
                  Supplier Dossier & Batch Delivery History
                </div>
                <h2 className="text-base font-bold text-slate-900">{selectedSupplier.name}</h2>
                <p className="text-xs text-slate-500">{selectedSupplier.address}</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEditModal(selectedSupplier)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded hover:bg-slate-200"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSupplierId(null)}
                  aria-label="Close supplier details"
                  className="p-1 rounded hover:bg-slate-100 text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Supplier Contact & Commercial Metadata */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Primary Contact</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {selectedSupplier.contactPerson}
                </div>
                <div className="text-[11px] text-slate-600 truncate">{selectedSupplier.email}</div>
                <div className="text-[11px] font-mono-tabular text-slate-600">
                  {selectedSupplier.phone}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Commercial Terms</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {selectedSupplier.paymentTerms} · {selectedSupplier.standardLeadTimeDays}d Lead
                </div>
                <div className="text-[11px] text-slate-600">
                  Expedite Premium: +{selectedSupplier.expediteCostPremiumPct}%
                </div>
                <div className="text-[11px] text-teal-700 font-medium">
                  {selectedSupplier.isActive ? 'Active Vendor' : 'Inactive Vendor'}
                </div>
              </div>
            </div>

            {/* Recorded Delivery KPIs */}
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">On-Time Rate</div>
                {selectedSupplier.onTimeRatePct === null ||
                selectedSupplier.onTimeRatePct === undefined ? (
                  <div className="text-xs font-semibold text-slate-500 italic mt-1">
                    Insufficient history
                  </div>
                ) : (
                  <div className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                    {selectedSupplier.onTimeRatePct}%
                  </div>
                )}
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Total Supplied</div>
                <div className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                  {(selectedSupplier.totalSuppliedQty || 0).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Outstanding</div>
                <div className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                  {selectedSupplier.outstandingDeliveries} lots
                </div>
              </div>
            </div>

            {/* Complete Supplier Batch History */}
            <div className="space-y-2 text-xs border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  Supplier Batch History ({selectedSupplier.batches?.length || 0})
                </span>
              </div>
              {!selectedSupplier.batches || selectedSupplier.batches.length === 0 ? (
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 text-center text-slate-500">
                  No supplier batches recorded for this vendor yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedSupplier.batches.map((b: any) => (
                    <div
                      key={b.id}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-mono-tabular font-bold text-slate-900">
                            {b.batchReference}
                          </span>
                          <span className="text-slate-600">
                            {' '}
                            · {b.materialCode} ({b.materialName})
                          </span>
                        </div>
                        <span
                          className={`font-semibold whitespace-nowrap ${
                            b.delayDays > 0 ? 'text-red-600' : 'text-teal-700'
                          }`}
                        >
                          {b.delayDays > 0 ? `Delayed +${b.delayDays}d` : b.batchStatus}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-slate-600">
                        <span>
                          Rec: {b.quantityReceived.toLocaleString('en-IN')} {b.unitOfMeasurement} ·
                          Rej: {b.quantityRejected?.toLocaleString('en-IN') || 0} · Avail:{' '}
                          {(b.availableQuantity ?? 0).toLocaleString('en-IN')}
                        </span>
                        <span>
                          @ {formatCurrencyINR(b.unitPurchaseCost || 0)}/{b.unitOfMeasurement}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                        <span className="font-mono-tabular">
                          Exp: {b.expectedAvailabilityDate} · Act: {b.actualAvailabilityDate} · QA:{' '}
                          {b.qualityInspectionStatus}
                        </span>
                        {onInspectBatch && (
                          <button
                            type="button"
                            onClick={() => onInspectBatch(b.id)}
                            className="text-teal-700 font-semibold hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            Inspect Batch
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Orders Affected by Supplier Disruptions */}
            <div className="space-y-2 text-xs border-t border-slate-200 pt-3">
              <div className="font-semibold text-slate-800">
                Orders Affected by Supplier Disruptions ({selectedSupplier.affectedOrders?.length || 0})
              </div>
              {selectedSupplier.affectedOrders?.length === 0 ? (
                <div className="text-teal-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Zero active order disruptions from this supplier.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedSupplier.affectedOrders?.map((o: any) => (
                    <div
                      key={o.id}
                      className="p-2.5 rounded-lg border border-red-200 bg-red-50/40 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-mono-tabular font-semibold text-red-900">
                          {o.orderReference} · {o.productName}
                        </div>
                        <div className="text-[11px] text-red-700">
                          Customer: {o.customerName} · Deadline: {o.customerDeliveryDeadline}
                        </div>
                      </div>
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedSupplier.notes && (
              <div className="text-xs text-slate-600 border-t border-slate-200 pt-3">
                <span className="font-semibold text-slate-800 block mb-1">Procurement Notes</span>
                {selectedSupplier.notes}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Supplier Modal */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="supplier-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 id="supplier-modal-title" className="text-base font-bold text-slate-900">
                {editingSupplier ? 'Edit Supplier' : 'Add New Supplier'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Supplier Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Raymond Luxury Cottons Ltd"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Contact Person *</label>
                  <input
                    type="text"
                    required
                    value={formData.contactPerson}
                    onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                    placeholder="e.g. Ananya Sharma"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="dispatch@supplier.in"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Phone *</label>
                  <input
                    type="text"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+91 22 4000 1200"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Category *</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Textiles & Fabrics">Textiles & Fabrics</option>
                    <option value="Trims & Hardware">Trims & Hardware</option>
                    <option value="Interlinings">Interlinings</option>
                    <option value="Packaging">Packaging</option>
                    <option value="Dyes & Chemicals">Dyes & Chemicals</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Payment Terms *</label>
                  <select
                    value={formData.paymentTerms}
                    onChange={(e) => setFormData({ ...formData, paymentTerms: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Net 15">Net 15</option>
                    <option value="Net 30">Net 30</option>
                    <option value="Net 45">Net 45</option>
                    <option value="Advance 50%">Advance 50%</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Standard Lead Time (Days) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    required
                    value={formData.standardLeadTimeDays}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        standardLeadTimeDays: parseInt(e.target.value, 10) || 1,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Expedite Cost Premium (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={formData.expediteCostPremiumPct}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        expediteCostPremiumPct: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Address *</label>
                <input
                  type="text"
                  required
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Industrial Area, City, State, PIN"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isActive}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  />
                  <span>Active Supplier</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isAlternativeApproved}
                    onChange={(e) =>
                      setFormData({ ...formData, isAlternativeApproved: e.target.checked })
                    }
                  />
                  <span>Approved Alternative Recovery Supplier</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  {submitting
                    ? 'Saving to PostgreSQL...'
                    : editingSupplier
                      ? 'Save Changes'
                      : 'Create Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete / Deactivate Modal */}
      {confirmDeleteSupplier && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Delete or Deactivate Supplier?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to remove <strong>{confirmDeleteSupplier.name}</strong>? If this
              supplier has linked batches in PostgreSQL, it will be safely marked inactive to
              preserve batch traceability.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteSupplier(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleDeleteOrDeactivate}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                {submitting ? 'Processing...' : 'Confirm Remove / Deactivate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
