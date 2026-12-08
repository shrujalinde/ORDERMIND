import React, { useState, useEffect } from 'react';
import {
  GitBranch,
  CheckCircle2,
  AlertTriangle,
  Lock,
  RotateCcw,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.ts';
import { formatCurrencyINR } from '../../lib/utilities/financialEngine.ts';
import { TextilePageHeader } from '../../components/layout/TextilePageHeader.tsx';

interface MaterialDistributionViewProps {
  orders: any[];
  batches: any[];
  allocations: any[];
  onRefresh: () => Promise<void>;
}

export const MaterialDistributionView: React.FC<MaterialDistributionViewProps> = ({
  orders,
  batches,
  allocations,
  onRefresh,
}) => {
  // Default to ORD-2026-103 which has 500m unallocated Cotton Oxford Fabric ready to allocate, or first order
  const defaultOrder =
    orders.find((o) => o.requirements?.some((r: any) => r.remainingQuantity > 0)) || orders[0];

  const [selectedOrderId, setSelectedOrderId] = useState<string>(defaultOrder?.id || '');
  const [selectedRequirementId, setSelectedRequirementId] = useState<string>('');
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [quantityToAllocate, setQuantityToAllocate] = useState<number>(500);
  const [allocationNotes, setAllocationNotes] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Release / Adjust Modal state
  const [releasingAllocation, setReleasingAllocation] = useState<any | null>(null);
  const [releaseQty, setReleaseQty] = useState<number>(0);
  const [releaseReason, setReleaseReason] = useState<string>(
    'Reallocating stock to higher-priority production order'
  );

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || orders[0];
  const orderReqs = selectedOrder?.requirements || [];

  useEffect(() => {
    if (selectedOrder && orderReqs.length > 0) {
      const unfulfilled = orderReqs.find((r: any) => r.remainingQuantity > 0) || orderReqs[0];
      setSelectedRequirementId(unfulfilled.id);
      if (unfulfilled.remainingQuantity > 0) {
        setQuantityToAllocate(unfulfilled.remainingQuantity);
      }
    }
  }, [selectedOrderId, orders.length]);

  const selectedRequirement =
    orderReqs.find((r: any) => r.id === selectedRequirementId) || orderReqs[0];

  // Compatible batches for selected requirement material
  const compatibleBatches = batches.filter(
    (b) => b.materialId === selectedRequirement?.materialId
  );

  useEffect(() => {
    if (compatibleBatches.length > 0) {
      const approvedWithStock =
        compatibleBatches.find(
          (b) =>
            (b.qualityInspectionStatus === 'Approved' ||
              b.qualityInspectionStatus === 'Partially approved') &&
            b.availableQuantity > 0
        ) || compatibleBatches[0];
      setSelectedBatchId(approvedWithStock.id);
    } else {
      setSelectedBatchId('');
    }
  }, [selectedRequirement?.id, batches.length]);

  const selectedBatch = batches.find((b) => b.id === selectedBatchId);

  const [reconciling, setReconciling] = useState(false);

  const handleReconcileLedger = async () => {
    setReconciling(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<any>('/api/allocations/reconcile', {
        method: 'POST',
      });
      await onRefresh();
      setSuccessMsg(
        `Ledger reconciliation verified: ${res.checkedBatchesCount} batches & ${res.checkedRequirementsCount} order requirements checked (${res.discrepanciesCount} discrepancies).`
      );
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to reconcile stock ledger.');
    } finally {
      setReconciling(false);
    }
  };

  const handleAllocateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedOrder || !selectedRequirement || !selectedBatch) {
      setErrorMsg('Please select a valid order, material requirement, and supplier batch.');
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `${selectedOrder.id}:${selectedRequirement.id}:${selectedBatch.id}:${quantityToAllocate}:${Math.floor(Date.now() / 5000)}`;
      await apiFetch('/api/allocations', {
        method: 'POST',
        body: JSON.stringify({
          orderId: selectedOrder.id,
          orderRequirementId: selectedRequirement.id,
          batchId: selectedBatch.id,
          quantityToAllocate,
          idempotencyKey,
          notes:
            allocationNotes ||
            `Allocated ${quantityToAllocate} ${selectedRequirement.unitOfMeasurement} from ${selectedBatch.batchReference}`,
        }),
      });
      setSuccessMsg(
        `Successfully reserved ${quantityToAllocate.toLocaleString('en-IN')} ${
          selectedRequirement.unitOfMeasurement
        } from batch ${selectedBatch.batchReference} for order ${
          selectedOrder.orderReference
        } via PostgreSQL row-locked transaction.`
      );
      setAllocationNotes('');
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Allocation rejected by business rule validation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReleaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!releasingAllocation) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/allocations/${releasingAllocation.id}/release`, {
        method: 'POST',
        body: JSON.stringify({
          releaseQuantity: releaseQty,
          reason: releaseReason,
        }),
      });
      setSuccessMsg(
        `Released ${releaseQty.toLocaleString('en-IN')} ${
          releasingAllocation.unitOfMeasurement
        } from ${releasingAllocation.batchReference} back to available inventory.`
      );
      setReleasingAllocation(null);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header with Cropped Textile Warehouse Banner */}
      <TextilePageHeader
        eyebrow="Approved Lot Allocation · Row-Locked PostgreSQL Reservation Engine"
        title="Material Distribution & Batch Allocation Workbench"
        subtitle="Connect approved supplier batches with customer order material requirements using PostgreSQL row-level locking (FOR UPDATE) to prevent concurrent over-allocation."
        imageUrl="/images/textile-warehouse-rolls.webp"
        imageAlt="Organized fabric rolls ready for production allocation in a garment warehouse"
        actions={
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={reconciling}
              onClick={handleReconcileLedger}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${reconciling ? 'animate-spin' : ''}`} />
              {reconciling ? 'Verifying Ledger...' : 'Verify & Reconcile Ledger'}
            </button>
            <div className="flex items-center gap-2 text-xs text-teal-800 bg-teal-50 border border-teal-200 px-3 py-2 rounded-lg">
              <Lock className="w-3.5 h-3.5 text-teal-600" />
              <span>Row-Level Transactional Locking Active</span>
            </div>
          </div>
        }
      />

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-600 hover:text-red-900 font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-teal-700 hover:text-teal-950 font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Interactive 4-Step Allocation Workbench */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="border-b border-slate-200 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Allocate Approved Supplier Batch to Order Requirement
            </h2>
            <p className="text-xs text-slate-500">
              Available batch quantity = Received − Rejected − Active Reserved − Consumed. Never
              allows negative stock or over-allocation.
            </p>
          </div>
        </div>

        <form onSubmit={handleAllocateSubmit} className="grid grid-cols-1 lg:grid-cols-4 gap-4 text-xs">
          {/* Step 1: Select Customer Order */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <label className="block font-semibold text-slate-800">
              1. Select Customer Order
            </label>
            <select
              value={selectedOrder?.id || ''}
              onChange={(e) => setSelectedOrderId(e.target.value)}
              aria-label="Select customer order for allocation"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-medium"
            >
              {orders
                .filter((o) => o.orderStatus !== 'Cancelled')
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderReference} — {o.productName}
                  </option>
                ))}
            </select>
            {selectedOrder && (
              <div className="text-[11px] text-slate-600 space-y-0.5 pt-1">
                <div>Customer: {selectedOrder.customerName}</div>
                <div>
                  Priority: <strong>{selectedOrder.priority}</strong> · Deadline:{' '}
                  <span className="font-mono-tabular">{selectedOrder.customerDeliveryDeadline}</span>
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Select Material Requirement */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <label className="block font-semibold text-slate-800">
              2. Select Order Material Requirement
            </label>
            <select
              value={selectedRequirement?.id || ''}
              onChange={(e) => {
                setSelectedRequirementId(e.target.value);
                const reqObj = orderReqs.find((r: any) => r.id === e.target.value);
                if (reqObj && reqObj.remainingQuantity > 0) {
                  setQuantityToAllocate(reqObj.remainingQuantity);
                }
              }}
              aria-label="Select order material requirement"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-medium"
            >
              {orderReqs.map((r: any) => (
                <option key={r.id} value={r.id}>
                  {r.materialCode} — Rem: {r.remainingQuantity.toLocaleString('en-IN')}{' '}
                  {r.unitOfMeasurement}
                </option>
              ))}
            </select>
            {selectedRequirement && (
              <div className="text-[11px] font-mono-tabular text-slate-600 space-y-0.5 pt-1">
                <div>
                  Required: {selectedRequirement.requiredQuantity.toLocaleString('en-IN')}{' '}
                  {selectedRequirement.unitOfMeasurement}
                </div>
                <div>
                  Already Reserved: {selectedRequirement.allocatedQuantity.toLocaleString('en-IN')}{' '}
                  {selectedRequirement.unitOfMeasurement}
                </div>
                <div className="font-semibold text-teal-700">
                  Remaining Needed: {selectedRequirement.remainingQuantity.toLocaleString('en-IN')}{' '}
                  {selectedRequirement.unitOfMeasurement}
                </div>
              </div>
            )}
          </div>

          {/* Step 3: Select Approved Supplier Batch */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <label className="block font-semibold text-slate-800">
              3. Select Supplier Batch
            </label>
            <select
              value={selectedBatch?.id || ''}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              aria-label="Select supplier batch"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-medium"
            >
              {compatibleBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchReference} — Avail: {b.availableQuantity.toLocaleString('en-IN')}{' '}
                  {b.unitOfMeasurement} ({b.qualityInspectionStatus})
                </option>
              ))}
            </select>
            {selectedBatch && (
              <div className="text-[11px] font-mono-tabular text-slate-600 space-y-0.5 pt-1">
                <div>Supplier: {selectedBatch.supplierName}</div>
                <div>
                  Available:{' '}
                  <strong className="text-teal-700">
                    {selectedBatch.availableQuantity.toLocaleString('en-IN')}{' '}
                    {selectedBatch.unitOfMeasurement}
                  </strong>{' '}
                  · Reserved: {selectedBatch.reservedQuantity.toLocaleString('en-IN')}
                </div>
                <div>
                  Quality: <strong>{selectedBatch.qualityInspectionStatus}</strong> · Cost:{' '}
                  {formatCurrencyINR(selectedBatch.unitPurchaseCost)}
                </div>
              </div>
            )}
          </div>

          {/* Step 4: Enter Quantity & Reserve */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <label className="block font-semibold text-slate-800">
                4. Quantity to Allocate ({selectedRequirement?.unitOfMeasurement || 'units'})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={quantityToAllocate}
                onChange={(e) => setQuantityToAllocate(parseFloat(e.target.value) || 0)}
                aria-label="Quantity to allocate"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono-tabular font-semibold text-slate-900"
              />
              <input
                type="text"
                value={allocationNotes}
                onChange={(e) => setAllocationNotes(e.target.value)}
                placeholder="Optional traceability note..."
                className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !selectedBatch}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
            >
              <GitBranch className="w-3.5 h-3.5" />
              {submitting ? 'Locking & Reserving...' : 'Reserve Material'}
            </button>
          </div>
        </form>
      </div>

      {/* Selected Order Material Requirements & Allocation Status Overview */}
      {selectedOrder && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Order Material Requirements for {selectedOrder.orderReference} ({selectedOrder.productName})
              </h2>
              <p className="text-xs text-slate-500">
                Click any requirement line to inspect eligible supplier batches and reserve stock
              </p>
            </div>
            <div className="text-xs font-mono-tabular text-slate-600">
              Customer: <strong className="text-slate-900">{selectedOrder.customerName}</strong> · Deadline:{' '}
              <strong className="text-slate-900">{selectedOrder.customerDeliveryDeadline}</strong>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Material Code & Name</th>
                  <th className="py-2.5 px-3 text-right">Required Qty</th>
                  <th className="py-2.5 px-3 text-right">Reserved Qty</th>
                  <th className="py-2.5 px-3 text-right">Remaining Needed</th>
                  <th className="py-2.5 px-3">Allocation Status</th>
                  <th className="py-2.5 px-4 text-right">Select</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {orderReqs.map((req: any) => {
                  const reqBatches = batches.filter((b) => b.materialId === req.materialId);
                  const hasApprovedStock = reqBatches.some(
                    (b) =>
                      (b.qualityInspectionStatus === 'Approved' ||
                        b.qualityInspectionStatus === 'Partially approved') &&
                      b.availableQuantity > 0
                  );
                  const reqStatus =
                    req.remainingQuantity <= 0
                      ? 'Fully Allocated'
                      : req.allocatedQuantity > 0
                        ? 'Partially Allocated'
                        : !hasApprovedStock && reqBatches.length > 0
                          ? 'Blocked'
                          : 'Pending';

                  return (
                    <tr
                      key={req.id}
                      onClick={() => {
                        setSelectedRequirementId(req.id);
                        if (req.remainingQuantity > 0) {
                          setQuantityToAllocate(req.remainingQuantity);
                        }
                      }}
                      className={`cursor-pointer transition-colors ${
                        selectedRequirement?.id === req.id ? 'bg-teal-50/50' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <span className="font-mono-tabular font-bold text-slate-900">
                          {req.materialCode}
                        </span>{' '}
                        — <span className="text-slate-700">{req.materialName}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-800">
                        {req.requiredQuantity.toLocaleString('en-IN')} {req.unitOfMeasurement}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-teal-700">
                        {req.allocatedQuantity.toLocaleString('en-IN')} {req.unitOfMeasurement}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-amber-700">
                        {req.remainingQuantity.toLocaleString('en-IN')} {req.unitOfMeasurement}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`font-semibold ${
                            reqStatus === 'Fully Allocated'
                              ? 'text-teal-700'
                              : reqStatus === 'Partially Allocated'
                                ? 'text-amber-600'
                                : reqStatus === 'Blocked'
                                  ? 'text-red-600'
                                  : 'text-slate-600'
                          }`}
                        >
                          {reqStatus}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRequirementId(req.id);
                            if (req.remainingQuantity > 0) {
                              setQuantityToAllocate(req.remainingQuantity);
                            }
                          }}
                          className="text-teal-700 font-semibold hover:underline"
                        >
                          {selectedRequirement?.id === req.id ? 'Selected' : 'Select Line'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Distribution & Traceable Allocations History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Material Distribution & Batch Allocation History Ledger ({allocations.length})
            </h2>
            <p className="text-xs text-slate-500">
              Full traceability linking supplier batches to customer order material requirements with
              statuses (Pending, Partially Allocated, Fully Allocated, Released, Blocked) and timestamps
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
            <span className="text-teal-700">
              Fully Allocated:{' '}
              {allocations.filter((a) => a.displayAllocationStatus === 'Fully Allocated').length}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-amber-700">
              Partially Allocated:{' '}
              {allocations.filter((a) => a.displayAllocationStatus === 'Partially Allocated').length}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-600">
              Pending: {allocations.filter((a) => a.displayAllocationStatus === 'Pending').length}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-500">
              Released: {allocations.filter((a) => a.allocationStatus === 'Released').length}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-red-600">
              Blocked: {allocations.filter((a) => a.displayAllocationStatus === 'Blocked').length}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Order Ref & Product</th>
                <th className="py-3 px-3">Required Material</th>
                <th className="py-3 px-3 text-right">Req. Qty</th>
                <th className="py-3 px-3">Supplier Batch & QA</th>
                <th className="py-3 px-3 text-right">Batch Avail.</th>
                <th className="py-3 px-3 text-right">Batch Reserved</th>
                <th className="py-3 px-3 text-right">Allocated Qty</th>
                <th className="py-3 px-3 text-right">Rem. Req.</th>
                <th className="py-3 px-3">Allocation Status</th>
                <th className="py-3 px-3">Timestamp</th>
                <th className="py-3 px-4 text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {allocations.map((a) => {
                const statusLabel =
                  a.displayAllocationStatus ||
                  (a.allocationStatus === 'Released'
                    ? 'Released'
                    : a.requirementRemainingQuantity > 0
                      ? 'Partially Allocated'
                      : 'Fully Allocated');

                const timestampStr = a.createdAt
                  ? new Date(a.createdAt).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '08 Dec, 09:30';

                return (
                  <tr key={a.id} className="hover:bg-slate-50/80">
                    <td className="py-3.5 px-4">
                      <div className="font-mono-tabular font-bold text-slate-900">
                        {a.orderReference}
                      </div>
                      <div className="text-[11px] text-slate-600 truncate max-w-[170px]">
                        {a.productName}
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="font-medium text-slate-900">{a.materialName}</div>
                      <div className="text-[11px] font-mono-tabular text-slate-500">
                        {a.materialCode}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                      {a.requiredQuantity.toLocaleString('en-IN')} {a.unitOfMeasurement}
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="font-mono-tabular font-semibold text-slate-900">
                        {a.batchReference}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                        {a.supplierName} · QA: {a.batchQualityStatus || 'Approved'}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular text-teal-700 font-medium">
                      {a.batchAvailableQuantity.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular text-slate-600">
                      {a.batchReservedQuantity.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular font-bold text-slate-900 whitespace-nowrap">
                      {a.allocatedQuantity.toLocaleString('en-IN')} {a.unitOfMeasurement}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular">
                      {a.requirementRemainingQuantity > 0 ? (
                        <span className="text-amber-600 font-semibold">
                          {a.requirementRemainingQuantity.toLocaleString('en-IN')}
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          statusLabel === 'Fully Allocated'
                            ? 'text-teal-700'
                            : statusLabel === 'Partially Allocated'
                              ? 'text-amber-600'
                              : statusLabel === 'Blocked'
                                ? 'text-red-600'
                                : statusLabel === 'Released'
                                  ? 'text-slate-400 line-through'
                                  : 'text-slate-600'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 font-mono-tabular text-[11px] text-slate-500 whitespace-nowrap">
                      <div>{timestampStr}</div>
                      <div className="text-[10px] text-slate-400">
                        {a.allocatedBy || 'Operations'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {a.allocationStatus === 'Reserved' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReleasingAllocation(a);
                            setReleaseQty(a.allocatedQuantity);
                          }}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Release / Adjust
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Release / Adjust Reservation Modal */}
      {releasingAllocation && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Release or Adjust Material Reservation
              </h3>
              <button
                type="button"
                onClick={() => setReleasingAllocation(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleReleaseSubmit} className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div>
                  Order: <strong>{releasingAllocation.orderReference}</strong> · Batch:{' '}
                  <strong className="font-mono-tabular">{releasingAllocation.batchReference}</strong>
                </div>
                <div>
                  Currently Reserved:{' '}
                  <strong className="font-mono-tabular">
                    {releasingAllocation.allocatedQuantity.toLocaleString('en-IN')}{' '}
                    {releasingAllocation.unitOfMeasurement}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Quantity to Release ({releasingAllocation.unitOfMeasurement}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={releasingAllocation.allocatedQuantity}
                  required
                  value={releaseQty}
                  onChange={(e) => setReleaseQty(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                />
                <span className="text-[11px] text-slate-500 mt-0.5 block">
                  Enter full amount ({releasingAllocation.allocatedQuantity}) to release completely,
                  or a partial amount to reduce the reservation.
                </span>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Controlled Business Reason *
                </label>
                <input
                  type="text"
                  required
                  value={releaseReason}
                  onChange={(e) => setReleaseReason(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setReleasingAllocation(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  {submitting ? 'Releasing...' : 'Confirm Release Reservation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
