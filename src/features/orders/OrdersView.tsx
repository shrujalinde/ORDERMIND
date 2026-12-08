import React, { useState } from 'react';
import {
  Plus,
  Search,
  Eye,
  Edit3,
  XCircle,
  AlertTriangle,
  CheckCircle2,
  X,
  Trash2,
  ExternalLink,
  Lock,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.ts';
import { formatCurrencyINR } from '../../lib/utilities/financialEngine.ts';
import { OrderInputSchema } from '../../lib/validation/schemas.ts';
import {
  TextilePageHeader,
  TextileEmptyState,
} from '../../components/layout/TextilePageHeader.tsx';

interface OrdersViewProps {
  orders: any[];
  materials: any[];
  loading?: boolean;
  onRefresh: () => Promise<void>;
  onInspectBatch?: (batchId: string) => void;
}

interface OrderRequirementRow {
  id?: string;
  materialId: string;
  requiredQuantity: number;
  allocatedQuantity?: number;
}

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  materials,
  loading = false,
  onRefresh,
  onInspectBatch,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [selectedOrder, setSelectedOrder] = useState<any | null>(orders[0] || null);

  // Page-level banners
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  // Create/Edit Order Modal with MULTIPLE Material Requirements
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingOrder, setEditingOrder] = useState<any | null>(null);
  const [confirmCancelOrder, setConfirmCancelOrder] = useState<any | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [orderForm, setOrderForm] = useState<{
    orderReference: string;
    customerName: string;
    customerContact: string;
    productName: string;
    productDescription: string;
    orderedQuantity: number;
    sellingPricePerUnit: number;
    orderDate: string;
    customerDeliveryDeadline: string;
    productionDurationDays: number;
    priority: 'Critical' | 'High' | 'Medium' | 'Low';
    orderStatus: any;
    paymentTerms: string;
    labourCost: number;
    overheadCost: number;
    shippingCost: number;
    lateDeliveryPenaltyPerDay: number;
    requirements: OrderRequirementRow[];
  }>({
    orderReference: `ORD-2026-${Math.floor(110 + Math.random() * 800)}`,
    customerName: '',
    customerContact: '',
    productName: '',
    productDescription: '',
    orderedQuantity: 1500,
    sellingPricePerUnit: 680,
    orderDate: '2026-12-09',
    customerDeliveryDeadline: '2026-12-24',
    productionDurationDays: 5,
    priority: 'High',
    orderStatus: 'Confirmed',
    paymentTerms: 'Net 30',
    labourCost: 140000,
    overheadCost: 65000,
    shippingCost: 18000,
    lateDeliveryPenaltyPerDay: 15000,
    requirements: [
      {
        materialId: materials[0]?.id || '',
        requiredQuantity: 2250,
        allocatedQuantity: 0,
      },
      {
        materialId: materials[1]?.id || materials[0]?.id || '',
        requiredQuantity: 13500,
        allocatedQuantity: 0,
      },
    ],
  });

  const filteredOrders = orders.filter((o) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      o.orderReference.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.productName.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'All' || o.orderStatus === statusFilter;
    const matchesPriority = priorityFilter === 'All' || o.priority === priorityFilter;
    return matchesSearch && matchesStatus && matchesPriority;
  });

  const openCreateOrderModal = () => {
    setEditingOrder(null);
    setFormError(null);
    setOrderForm({
      orderReference: `ORD-2026-${Math.floor(110 + Math.random() * 800)}`,
      customerName: '',
      customerContact: '',
      productName: '',
      productDescription: '',
      orderedQuantity: 1500,
      sellingPricePerUnit: 680,
      orderDate: '2026-12-09',
      customerDeliveryDeadline: '2026-12-24',
      productionDurationDays: 5,
      priority: 'High',
      orderStatus: 'Confirmed',
      paymentTerms: 'Net 30',
      labourCost: 140000,
      overheadCost: 65000,
      shippingCost: 18000,
      lateDeliveryPenaltyPerDay: 15000,
      requirements: [
        {
          materialId: materials[0]?.id || '',
          requiredQuantity: 2250,
          allocatedQuantity: 0,
        },
        {
          materialId: materials[1]?.id || materials[0]?.id || '',
          requiredQuantity: 13500,
          allocatedQuantity: 0,
        },
      ],
    });
    setShowCreateModal(true);
  };

  const openEditOrderModal = (o: any) => {
    setEditingOrder(o);
    setFormError(null);
    setOrderForm({
      orderReference: o.orderReference,
      customerName: o.customerName,
      customerContact: o.customerContact,
      productName: o.productName,
      productDescription: o.productDescription || '',
      orderedQuantity: Number(o.orderedQuantity),
      sellingPricePerUnit: Number(o.sellingPricePerUnit),
      orderDate: o.orderDate,
      customerDeliveryDeadline: o.customerDeliveryDeadline,
      productionDurationDays: Number(o.productionDurationDays),
      priority: o.priority,
      orderStatus: o.orderStatus,
      paymentTerms: o.paymentTerms,
      labourCost: Number(o.labourCost),
      overheadCost: Number(o.overheadCost),
      shippingCost: Number(o.shippingCost),
      lateDeliveryPenaltyPerDay: Number(o.lateDeliveryPenaltyPerDay),
      requirements:
        o.requirements && o.requirements.length > 0
          ? o.requirements.map((r: any) => ({
              id: r.id,
              materialId: r.materialId,
              requiredQuantity: Number(r.requiredQuantity),
              allocatedQuantity: Number(r.allocatedQuantity || 0),
            }))
          : [
              {
                materialId: materials[0]?.id || '',
                requiredQuantity: 1000,
                allocatedQuantity: 0,
              },
            ],
    });
    setShowCreateModal(true);
  };

  const handleAddRequirementRow = () => {
    setOrderForm((prev) => ({
      ...prev,
      requirements: [
        ...prev.requirements,
        {
          materialId: materials[0]?.id || '',
          requiredQuantity: 500,
          allocatedQuantity: 0,
        },
      ],
    }));
  };

  const handleRemoveRequirementRow = (idx: number) => {
    if (orderForm.requirements.length <= 1) return;
    const row = orderForm.requirements[idx];
    if (row.allocatedQuantity && row.allocatedQuantity > 0) {
      setFormError(
        `Cannot remove BOM requirement with ${row.allocatedQuantity} allocated units. Release batch allocations first.`
      );
      return;
    }
    setOrderForm((prev) => ({
      ...prev,
      requirements: prev.requirements.filter((_, i) => i !== idx),
    }));
  };

  const handleCreateOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setPageError(null);

    const parsed = OrderInputSchema.safeParse({
      ...orderForm,
      requirements: orderForm.requirements.map((r) => ({
        materialId: r.materialId,
        requiredQuantity: r.requiredQuantity,
      })),
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues.map((i) => i.message).join(' · '));
      return;
    }

    // Check that no allocated requirement is reduced below its allocatedQuantity
    for (const reqRow of orderForm.requirements) {
      if (
        reqRow.allocatedQuantity &&
        reqRow.allocatedQuantity > 0 &&
        reqRow.requiredQuantity < reqRow.allocatedQuantity
      ) {
        setFormError(
          `Required quantity (${reqRow.requiredQuantity}) cannot be less than already allocated quantity (${reqRow.allocatedQuantity}).`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      if (editingOrder) {
        await apiFetch(`/api/orders/${editingOrder.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...parsed.data,
            requirements: orderForm.requirements.map((r) => ({
              id: r.id,
              materialId: r.materialId,
              requiredQuantity: r.requiredQuantity,
            })),
          }),
        });
        setSuccessMsg(
          `Customer order "${orderForm.orderReference}" and BOM requirements updated in PostgreSQL.`
        );
      } else {
        const res = await apiFetch<{ data: any }>('/api/orders', {
          method: 'POST',
          body: JSON.stringify(parsed.data),
        });
        setSuccessMsg(
          `Customer order "${parsed.data.orderReference}" (${parsed.data.productName}) created with ${parsed.data.requirements.length} BOM requirement(s).`
        );
        if (res?.data) {
          setSelectedOrder(res.data);
        }
      }
      setShowCreateModal(false);
      await onRefresh();
    } catch (err: any) {
      setFormError(err.message || 'Failed to save order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!confirmCancelOrder) return;
    setSubmitting(true);
    setPageError(null);
    try {
      await apiFetch(`/api/orders/${confirmCancelOrder.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ orderStatus: 'Cancelled' }),
      });
      setSuccessMsg(
        `Order "${confirmCancelOrder.orderReference}" marked as Cancelled and any reserved batch stock released back to inventory.`
      );
      setConfirmCancelOrder(null);
      await onRefresh();
    } catch (err: any) {
      setPageError(err.message || 'Failed to cancel order.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeOrder =
    orders.find((o) => o.id === selectedOrder?.id) || filteredOrders[0] || null;

  return (
    <div className="space-y-6">
      {/* Header with Cropped Garment Manufacturing Banner */}
      <TextilePageHeader
        eyebrow="Garment Production Runs · Multi-Material BOM & Profitability"
        title="Customer Order Management"
        subtitle="Manage manufacturing orders, multi-material BOM requirements, allocated batches, contractual delivery deadlines, and order profitability."
        imageUrl="/images/textile-weaving-inspection.webp"
        imageAlt="Garment production floor and textile quality control workbench"
        actions={
          <button
            type="button"
            onClick={openCreateOrderModal}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Create Customer Order
          </button>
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

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search orders by reference (ORD-2026-101), customer, or product..."
            aria-label="Search customer orders"
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter orders by status"
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium"
          >
            <option value="All">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Confirmed">Confirmed</option>
            <option value="Material pending">Material pending</option>
            <option value="Ready for production">Ready for production</option>
            <option value="In production">In production</option>
            <option value="Delayed">Delayed</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Filter orders by priority"
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium"
          >
            <option value="All">All Priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>
      </div>

      {/* Main Split: Orders Table + Order Detail & Financial Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div
          className={`${
            activeOrder ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-white border border-slate-200 rounded-xl overflow-hidden self-start`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Order Ref & Product</th>
                  <th className="py-3 px-3 text-right">Qty & Revenue</th>
                  <th className="py-3 px-3">Deadline vs Est.</th>
                  <th className="py-3 px-3">Priority & Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {loading && orders.length === 0 ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="py-4 px-4">
                        <div className="h-3.5 w-28 bg-slate-200 rounded mb-1.5" />
                        <div className="h-3 w-40 bg-slate-100 rounded" />
                      </td>
                      <td className="py-4 px-3 text-right">
                        <div className="h-3.5 w-20 bg-slate-200 rounded ml-auto mb-1" />
                        <div className="h-3 w-24 bg-slate-100 rounded ml-auto" />
                      </td>
                      <td className="py-4 px-3">
                        <div className="h-3.5 w-24 bg-slate-200 rounded mb-1" />
                        <div className="h-3 w-24 bg-slate-100 rounded" />
                      </td>
                      <td className="py-4 px-3">
                        <div className="h-3.5 w-16 bg-slate-200 rounded mb-1" />
                        <div className="h-3 w-20 bg-slate-100 rounded" />
                      </td>
                      <td className="py-4 px-4 text-right">
                        <div className="h-6 w-20 bg-slate-200 rounded ml-auto" />
                      </td>
                    </tr>
                  ))
                ) : filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-2">
                      <TextileEmptyState
                        title="No matching customer orders found"
                        description={
                          searchQuery || statusFilter !== 'All' || priorityFilter !== 'All'
                            ? 'No orders match your current search or filter criteria. Reset filters or create a new customer order.'
                            : 'No customer manufacturing orders have been created yet.'
                        }
                        actions={
                          <>
                            {(searchQuery || statusFilter !== 'All' || priorityFilter !== 'All') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchQuery('');
                                  setStatusFilter('All');
                                  setPriorityFilter('All');
                                }}
                                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                              >
                                Reset Filters
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={openCreateOrderModal}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                            >
                              Create Customer Order
                            </button>
                          </>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((o) => {
                    const isSelected = activeOrder?.id === o.id;
                    const fin = o.financialSummary;
                    return (
                      <tr
                        key={o.id}
                        onClick={() => setSelectedOrder(o)}
                        className={`cursor-pointer hover:bg-slate-50/80 transition-colors ${
                          isSelected ? 'bg-teal-50/50' : ''
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-mono-tabular font-bold text-slate-900">
                            {o.orderReference}
                          </div>
                          <div className="font-medium text-slate-800">{o.productName}</div>
                          <div className="text-[11px] text-slate-500">{o.customerName}</div>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-tabular">
                          <div className="font-semibold text-slate-900">
                            {o.orderedQuantity.toLocaleString('en-IN')} units
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatCurrencyINR(fin?.revenue || 0)}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 font-mono-tabular">
                          <div className="text-slate-600">Due: {o.customerDeliveryDeadline}</div>
                          <div
                            className={
                              fin?.lateDays > 0 ? 'text-red-600 font-semibold' : 'text-teal-700'
                            }
                          >
                            Est: {o.projectedCompletionDate}{' '}
                            {fin?.lateDays > 0 ? `(+${fin.lateDays}d)` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div
                            className={`font-semibold ${
                              o.priority === 'Critical'
                                ? 'text-red-700'
                                : o.priority === 'High'
                                  ? 'text-amber-700'
                                  : 'text-slate-700'
                            }`}
                          >
                            {o.priority}
                          </div>
                          <div
                            className={`text-[11px] font-medium ${
                              o.orderStatus === 'Delayed'
                                ? 'text-red-600'
                                : o.orderStatus === 'Cancelled'
                                  ? 'text-slate-400'
                                  : 'text-slate-600'
                            }`}
                          >
                            {o.orderStatus}
                          </div>
                        </td>
                        <td
                          className="py-3.5 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setSelectedOrder(o)}
                              aria-label={`Inspect order ${o.orderReference}`}
                              className="p-1.5 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditOrderModal(o)}
                              aria-label={`Edit order ${o.orderReference}`}
                              className="p-1.5 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {o.orderStatus !== 'Cancelled' && (
                              <button
                                type="button"
                                onClick={() => setConfirmCancelOrder(o)}
                                aria-label={`Cancel order ${o.orderReference}`}
                                className="p-1.5 rounded hover:bg-red-50 text-slate-500 hover:text-red-600"
                                title="Cancel Order"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detailed Order Dossier Panel */}
        {activeOrder && (
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5 self-start">
            <div className="border-b border-slate-200 pb-3 flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-mono-tabular font-bold text-teal-700">
                  {activeOrder.orderReference} · {activeOrder.priority} Priority
                </div>
                <h2 className="text-base font-bold text-slate-900">{activeOrder.productName}</h2>
                <div className="text-xs text-slate-500">
                  {activeOrder.customerName} · {activeOrder.customerContact}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span
                  className={`text-xs font-semibold ${
                    activeOrder.orderStatus === 'Delayed'
                      ? 'text-red-600'
                      : activeOrder.orderStatus === 'Cancelled'
                        ? 'text-slate-400'
                        : 'text-teal-700'
                  }`}
                >
                  {activeOrder.orderStatus}
                </span>
                <button
                  type="button"
                  onClick={() => openEditOrderModal(activeOrder)}
                  className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline"
                >
                  Edit Order & BOM
                </button>
              </div>
            </div>

            {/* Delivery Schedule & Terms Strip */}
            <div className="grid grid-cols-3 gap-2 text-xs font-mono-tabular">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-sans text-slate-500">Order Date</div>
                <div className="font-semibold text-slate-900 mt-0.5">{activeOrder.orderDate}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-sans text-slate-500">Delivery Deadline</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {activeOrder.customerDeliveryDeadline}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-sans text-slate-500">Est. Completion</div>
                <div
                  className={`font-semibold mt-0.5 ${
                    activeOrder.financialSummary?.lateDays > 0 ? 'text-red-600' : 'text-teal-700'
                  }`}
                >
                  {activeOrder.projectedCompletionDate}
                </div>
              </div>
            </div>

            {/* Active Disruptions Affecting This Order */}
            {activeOrder.affectedByDisruptions?.length > 0 && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50/60 space-y-1 text-xs">
                <div className="font-semibold text-red-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  Disruption Propagated to Order
                </div>
                {activeOrder.affectedByDisruptions.map((d: any) => (
                  <div key={d.id} className="text-red-800">
                    Batch <strong className="font-mono-tabular">{d.batchReference}</strong>:{' '}
                    {d.title} ({d.delayDays > 0 ? `+${d.delayDays}d delay` : d.disruptionType})
                  </div>
                ))}
              </div>
            )}

            {/* Required Materials (Multiple BOM Requirements) */}
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  Required Materials ({activeOrder.requirements?.length || 0} BOM Items)
                </span>
                <span className="text-[11px] text-slate-500">
                  {activeOrder.isReadyForProduction
                    ? 'Ready for Production'
                    : 'Not Ready (Delay / Unfulfilled)'}
                </span>
              </div>
              <div className="space-y-2">
                {activeOrder.requirements?.map((r: any) => {
                  const pct =
                    r.requiredQuantity > 0
                      ? Math.min(100, Math.round((r.allocatedQuantity / r.requiredQuantity) * 100))
                      : 0;
                  return (
                    <div
                      key={r.id}
                      className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-mono-tabular font-semibold text-slate-900">
                            {r.materialCode}
                          </span>{' '}
                          <span className="text-slate-700">{r.materialName}</span>
                        </div>
                        <span
                          className={`font-semibold ${
                            r.fulfillmentStatus === 'Fulfilled'
                              ? 'text-teal-700'
                              : 'text-amber-600'
                          }`}
                        >
                          {r.fulfillmentStatus}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-600">
                        <span>
                          Allocated: {r.allocatedQuantity.toLocaleString('en-IN')} /{' '}
                          {r.requiredQuantity.toLocaleString('en-IN')} {r.unitOfMeasurement}
                        </span>
                        <span>Remaining: {r.remainingQuantity.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-600 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Allocated Supplier Batches with Cross-Link */}
            <div className="space-y-2 text-xs border-t border-slate-200 pt-3">
              <div className="font-semibold text-slate-800">
                Allocated Supplier Batches ({activeOrder.allocatedBatches?.length || 0})
              </div>
              {activeOrder.allocatedBatches?.length === 0 ? (
                <div className="text-slate-500">No batches allocated yet.</div>
              ) : (
                <div className="space-y-1.5">
                  {activeOrder.allocatedBatches?.map((ab: any) => (
                    <div
                      key={ab.allocationId}
                      className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular font-semibold text-slate-900">
                            {ab.batchReference}
                          </span>
                          <span className="text-slate-600">· {ab.materialName}</span>
                          {onInspectBatch && (
                            <button
                              type="button"
                              onClick={() => onInspectBatch(ab.batchId)}
                              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-teal-700 hover:text-teal-900"
                            >
                              <span>Inspect Batch</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {ab.supplierName} · Ready: {ab.actualAvailabilityDate}
                        </div>
                      </div>
                      <div className="text-right font-mono-tabular shrink-0">
                        <div className="font-semibold text-slate-900">
                          {ab.allocatedQuantity.toLocaleString('en-IN')} {ab.unitOfMeasurement}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          @ {formatCurrencyINR(ab.unitCostSnapshot)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Order Financial Summary */}
            {activeOrder.financialSummary && (
              <div className="space-y-2 text-xs border-t border-slate-200 pt-3">
                <div className="font-semibold text-slate-800">
                  Deterministic Order Financial Summary (INR)
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono-tabular">
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-sans text-slate-500">Order Revenue</div>
                    <div className="font-bold text-slate-900">
                      {formatCurrencyINR(activeOrder.financialSummary.revenue)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-sans text-slate-500">Material Cost</div>
                    <div className="font-bold text-slate-900">
                      {formatCurrencyINR(activeOrder.financialSummary.actualMaterialCost)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-sans text-slate-500">
                      Labour + Overhead + Ship
                    </div>
                    <div className="font-semibold text-slate-800">
                      {formatCurrencyINR(
                        activeOrder.financialSummary.labourCost +
                          activeOrder.financialSummary.overheadCost +
                          activeOrder.financialSummary.shippingCost
                      )}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-red-50/60 border border-red-200">
                    <div className="text-[11px] font-sans text-red-700">
                      Late Penalty ({activeOrder.financialSummary.lateDays}d)
                    </div>
                    <div className="font-bold text-red-700">
                      {formatCurrencyINR(activeOrder.financialSummary.lateDeliveryPenalty)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-sans text-slate-500">Original Est. Profit</div>
                    <div className="font-semibold text-slate-800">
                      {formatCurrencyINR(activeOrder.financialSummary.originalEstimatedProfit)} (
                      {activeOrder.financialSummary.originalGrossMarginPct}%)
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-teal-50/60 border border-teal-200">
                    <div className="text-[11px] font-sans text-teal-800">Revised Est. Profit</div>
                    <div className="font-bold text-teal-900">
                      {formatCurrencyINR(activeOrder.financialSummary.revisedEstimatedProfit)} (
                      {activeOrder.financialSummary.revisedGrossMarginPct}%)
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Order Modal */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            editingOrder
              ? `Edit Order ${editingOrder.orderReference}`
              : 'Create Customer Manufacturing Order'
          }
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-4 shadow-xl my-8">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingOrder
                  ? `Edit Order ${editingOrder.orderReference}`
                  : 'Create Customer Manufacturing Order'}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close order modal"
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

            <form onSubmit={handleCreateOrderSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Order Reference *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingOrder)}
                    value={orderForm.orderReference}
                    onChange={(e) =>
                      setOrderForm({ ...orderForm, orderReference: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={orderForm.customerName}
                    onChange={(e) => setOrderForm({ ...orderForm, customerName: e.target.value })}
                    placeholder="e.g. Aditya Birla Fashion & Retail"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer Contact *</label>
                  <input
                    type="text"
                    required
                    value={orderForm.customerContact}
                    onChange={(e) =>
                      setOrderForm({ ...orderForm, customerContact: e.target.value })
                    }
                    placeholder="Name · Phone/Email"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className={editingOrder ? 'sm:col-span-1' : 'sm:col-span-2'}>
                  <label className="block font-medium text-slate-700 mb-1">Product Name *</label>
                  <input
                    type="text"
                    required
                    value={orderForm.productName}
                    onChange={(e) => setOrderForm({ ...orderForm, productName: e.target.value })}
                    placeholder="e.g. 1,500 Formal Combed Cotton Dress Shirts"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Priority *</label>
                  <select
                    value={orderForm.priority}
                    onChange={(e) =>
                      setOrderForm({ ...orderForm, priority: e.target.value as any })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                {editingOrder && (
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Order Status *</label>
                    <select
                      value={orderForm.orderStatus}
                      onChange={(e) =>
                        setOrderForm({ ...orderForm, orderStatus: e.target.value as any })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Draft">Draft</option>
                      <option value="Confirmed">Confirmed</option>
                      <option value="Material pending">Material pending</option>
                      <option value="Ready for production">Ready for production</option>
                      <option value="In production">In production</option>
                      <option value="Delayed">Delayed</option>
                      <option value="Completed">Completed</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Ordered Qty *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={orderForm.orderedQuantity}
                    onChange={(e) =>
                      setOrderForm({
                        ...orderForm,
                        orderedQuantity: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Selling Price / Unit (INR) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={orderForm.sellingPricePerUnit}
                    onChange={(e) =>
                      setOrderForm({
                        ...orderForm,
                        sellingPricePerUnit: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Delivery Deadline *
                  </label>
                  <input
                    type="date"
                    required
                    value={orderForm.customerDeliveryDeadline}
                    onChange={(e) =>
                      setOrderForm({ ...orderForm, customerDeliveryDeadline: e.target.value })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Production Duration (Days) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={orderForm.productionDurationDays}
                    onChange={(e) =>
                      setOrderForm({
                        ...orderForm,
                        productionDurationDays: parseInt(e.target.value, 10) || 1,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Labour Cost (INR)</label>
                  <input
                    type="number"
                    min="0"
                    value={orderForm.labourCost}
                    onChange={(e) =>
                      setOrderForm({ ...orderForm, labourCost: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Overhead Cost (INR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={orderForm.overheadCost}
                    onChange={(e) =>
                      setOrderForm({ ...orderForm, overheadCost: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Shipping Cost (INR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={orderForm.shippingCost}
                    onChange={(e) =>
                      setOrderForm({ ...orderForm, shippingCost: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Late Penalty / Day (INR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={orderForm.lateDeliveryPenaltyPerDay}
                    onChange={(e) =>
                      setOrderForm({
                        ...orderForm,
                        lateDeliveryPenaltyPerDay: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              {/* Multiple Material Requirements Section (Enabled for both Create AND Edit Order) */}
              <div className="border-t border-slate-200 pt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-slate-800">
                      Order Material Requirements (Multi-Material BOM) *
                    </span>
                    {editingOrder && (
                      <p className="text-[11px] text-slate-500">
                        Unallocated BOM lines can be edited or removed; allocated lines are
                        protected.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleAddRequirementRow}
                    className="px-2.5 py-1 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 whitespace-nowrap shrink-0"
                  >
                    + Add Material Requirement
                  </button>
                </div>
                <div className="space-y-2">
                  {orderForm.requirements.map((reqRow, idx) => {
                    const isAllocated = Boolean(
                      reqRow.allocatedQuantity && reqRow.allocatedQuantity > 0
                    );
                    return (
                      <div key={reqRow.id || idx} className="flex items-center gap-2">
                        <select
                          value={reqRow.materialId}
                          disabled={isAllocated}
                          onChange={(e) => {
                            const updated = [...orderForm.requirements];
                            updated[idx] = { ...updated[idx], materialId: e.target.value };
                            setOrderForm({ ...orderForm, requirements: updated });
                          }}
                          aria-label={`BOM Material line ${idx + 1}`}
                          className="flex-1 px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600"
                        >
                          {materials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.code} — {m.name} ({m.unitOfMeasurement})
                            </option>
                          ))}
                        </select>
                        <div className="w-40">
                          <input
                            type="number"
                            min={isAllocated ? reqRow.allocatedQuantity : 1}
                            required
                            value={reqRow.requiredQuantity}
                            onChange={(e) => {
                              const updated = [...orderForm.requirements];
                              updated[idx] = {
                                ...updated[idx],
                                requiredQuantity: parseFloat(e.target.value) || 0,
                              };
                              setOrderForm({ ...orderForm, requirements: updated });
                            }}
                            aria-label={`Required quantity line ${idx + 1}`}
                            placeholder="Required Qty"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                          />
                          {isAllocated && (
                            <div className="text-[10px] font-mono-tabular text-teal-700 mt-0.5 flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5" />
                              <span>
                                Allocated: {reqRow.allocatedQuantity?.toLocaleString('en-IN')}
                              </span>
                            </div>
                          )}
                        </div>
                        {orderForm.requirements.length > 1 && (
                          <button
                            type="button"
                            disabled={isAllocated}
                            onClick={() => handleRemoveRequirementRow(idx)}
                            aria-label={`Remove BOM line ${idx + 1}`}
                            title={
                              isAllocated
                                ? 'Cannot remove BOM line with active batch allocations'
                                : 'Remove unallocated BOM line'
                            }
                            className="p-2 text-slate-400 hover:text-red-600 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  {submitting
                    ? 'Saving Order...'
                    : editingOrder
                      ? 'Save Order Updates'
                      : 'Create Customer Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Order Confirmation Dialog */}
      {confirmCancelOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Cancel Order ${confirmCancelOrder.orderReference}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Cancel Order {confirmCancelOrder.orderReference}?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to mark{' '}
              <strong>
                {confirmCancelOrder.orderReference} ({confirmCancelOrder.productName})
              </strong>{' '}
              as Cancelled? Any active reserved supplier batch allocations on this order will be
              automatically released back to available stock.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmCancelOrder(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Keep Order Active
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleCancelOrder}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                {submitting ? 'Cancelling...' : 'Confirm Cancel Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
