export type NavigationTab =
  | 'overview'
  | 'orders'
  | 'suppliers'
  | 'materials'
  | 'distribution'
  | 'impact'
  | 'finance'
  | 'recovery'
  | 'documents'
  | 'settings';

export interface SupplierRecord {
  id: string;
  organizationId: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  category: string;
  paymentTerms: string;
  standardLeadTimeDays: number;
  notes: string;
  isActive: boolean;
  isAlternativeApproved: boolean;
  expediteCostPremiumPct: number;
  createdAt: string;
  batchesCount?: number;
  onTimeRatePct?: number;
  totalSuppliedQty?: number;
  outstandingDeliveries?: number;
  affectedOrdersCount?: number;
}

export interface MaterialRecord {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  category: string;
  description: string;
  unitOfMeasurement: string;
  standardUnitCost: number;
  reorderLevel: number;
  currentAvailableQuantity: number;
  reservedQuantity: number;
  rejectedQuantity: number;
  qualityStatus: string;
  preferredSupplierId: string | null;
  alternativeSupplierId: string | null;
  alternativeUnitCost: number | null;
  alternativeLeadTimeDays: number | null;
}

export interface SupplierBatchRecord {
  id: string;
  organizationId: string;
  batchReference: string;
  supplierId: string;
  supplierName?: string;
  materialId: string;
  materialName?: string;
  materialCode?: string;
  unitOfMeasurement?: string;
  quantityReceived: number;
  quantityRejected: number;
  reservedQuantity: number;
  consumedQuantity: number;
  availableQuantity: number;
  unitPurchaseCost: number;
  receivedDate: string;
  expectedAvailabilityDate: string;
  actualAvailabilityDate: string;
  delayDays: number;
  qualityInspectionStatus: 'Pending inspection' | 'Approved' | 'Rejected' | 'Partially approved';
  batchStatus:
    | 'Expected'
    | 'Received'
    | 'Available'
    | 'Partially allocated'
    | 'Fully allocated'
    | 'Delayed'
    | 'Closed';
  notes: string;
}

export interface OrderRequirementRecord {
  id: string;
  orderId: string;
  materialId: string;
  materialName?: string;
  materialCode?: string;
  unitOfMeasurement?: string;
  requiredQuantity: number;
  allocatedQuantity: number;
  remainingQuantity: number;
  fulfillmentStatus: 'Unallocated' | 'Partially Allocated' | 'Fulfilled';
}

export interface OrderRecord {
  id: string;
  organizationId: string;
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
  orderStatus:
    | 'Draft'
    | 'Confirmed'
    | 'Material pending'
    | 'Procurement in progress'
    | 'Ready for production'
    | 'In production'
    | 'Quality inspection'
    | 'Completed'
    | 'Delivered'
    | 'Delayed'
    | 'Cancelled';
  paymentTerms: string;
  labourCost: number;
  overheadCost: number;
  shippingCost: number;
  lateDeliveryPenaltyPerDay: number;
  additionalDisruptionCost: number;
  plannedProductionStart: string | null;
  projectedCompletionDate: string | null;
  requirements: OrderRequirementRecord[];
}

export interface BatchAllocationRecord {
  id: string;
  orderId: string;
  orderReference?: string;
  productName?: string;
  orderRequirementId: string;
  requiredQuantity?: number;
  batchId: string;
  batchReference?: string;
  supplierName?: string;
  materialId: string;
  materialName?: string;
  unitOfMeasurement?: string;
  allocatedQuantity: number;
  unitCostSnapshot: number;
  allocationStatus: 'Reserved' | 'Consumed' | 'Released';
  notes: string;
  allocatedBy: string;
  createdAt: string;
}

export interface DisruptionRecord {
  id: string;
  title: string;
  disruptionType:
    | 'Supplier delay'
    | 'Material shortage'
    | 'Quality rejection'
    | 'Procurement price increase'
    | 'Batch unavailability';
  severity: 'Critical' | 'High' | 'Medium';
  supplierId: string | null;
  supplierName?: string;
  batchId: string;
  batchReference?: string;
  materialId: string | null;
  materialName?: string;
  delayDays: number;
  shortageQuantity: number;
  rejectedQuantity: number;
  priceIncreasePct: number;
  status: 'Active' | 'Mitigating' | 'Resolved';
  description: string;
  detectedDate: string;
}

export interface OrderFinancialSummary {
  orderId: string;
  orderReference: string;
  productName: string;
  customerName: string;
  currency: string;
  revenue: number;
  originalMaterialCost: number;
  actualMaterialCost: number;
  procurementCostVariance: number;
  labourCost: number;
  overheadCost: number;
  shippingCost: number;
  additionalDisruptionCost: number;
  lateDays: number;
  lateDeliveryPenalty: number;
  originalTotalCost: number;
  revisedTotalCost: number;
  originalEstimatedProfit: number;
  revisedEstimatedProfit: number;
  profitReduction: number;
  originalGrossMarginPct: number;
  revisedGrossMarginPct: number;
  isAtRisk: boolean;
}

export interface CashFlowEntry {
  date: string;
  description: string;
  type: string;
  direction: 'Inflow' | 'Outflow';
  inflow: number;
  outflow: number;
  netFlow: number;
  cumulativeBalance: number;
  orderReference?: string;
}

export interface RecoveryScenarioEvaluation {
  id?: string;
  disruptionId: string;
  strategyCode: 'A' | 'B' | 'C' | 'D';
  strategyName: string;
  description: string;
  additionalMaterialCost: number;
  procurementCostDifference: number;
  revisedMaterialAvailabilityDate: string;
  revisedCompletionDate: string;
  deliveryStatus: 'On Time' | 'Minor Delay' | 'Late Penalty';
  revisedProfit: number;
  profitMarginPct: number;
  peakCashRequirement: number;
  ordersProtectedCount: number;
  fullyProtectedOrdersCount?: number;
  partiallyProtectedOrdersCount?: number;
  unprotectedOrdersCount?: number;
  remainingShortageQuantity?: number;
  feasibilityStatus?: 'Feasible' | 'Partially Feasible' | 'Infeasible';
  infeasibilityReason?: string | null;
  isSelected: boolean;
  selectedBy?: string | null;
  selectedAt?: string | null;
  managementNotes: string;
  aiExplanation?: string | null;
}

