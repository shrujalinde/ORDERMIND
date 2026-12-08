import type { CashFlowEntry, OrderFinancialSummary } from '../../types/index.ts';

/**
 * Decimal-safe arithmetic helpers using integer paise (1/100th of currency unit)
 * to eliminate IEEE-754 floating-point drift in financial calculations.
 */
export function toCents(amount: number | string): number {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (Number.isNaN(num)) return 0;
  return Math.round(num * 100);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export function safeAdd(...amounts: Array<number | string>): number {
  const totalCents = amounts.reduce<number>((sum, val) => sum + toCents(val), 0);
  return fromCents(totalCents);
}

export function safeSubtract(a: number | string, b: number | string): number {
  return fromCents(toCents(a) - toCents(b));
}

export function safeMultiply(quantity: number | string, unitAmount: number | string): number {
  const q = typeof quantity === 'string' ? parseFloat(quantity) : quantity;
  const uCents = toCents(unitAmount);
  if (Number.isNaN(q)) return 0;
  return fromCents(Math.round(q * uCents));
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffDaysIso(laterIso: string, earlierIso: string): number {
  const [y1, m1, d1] = laterIso.split('-').map(Number);
  const [y2, m2, d2] = earlierIso.split('-').map(Number);
  const t1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const t2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((t1 - t2) / (1000 * 60 * 60 * 24));
}

/**
 * Strictly validates that an input is a finite numeric value and enforces non-negative
 * or positive bounds so NaN, Infinity, or negative quantities/prices never silently coerce to zero.
 */
export function parseValidFiniteNumber(
  value: unknown,
  fieldName: string,
  options: { allowNegative?: boolean; allowZero?: boolean } = {}
): number {
  const { allowNegative = false, allowZero = true } = options;
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;

  if (!Number.isFinite(num)) {
    throw new Error(`Invalid numeric input for "${fieldName}": value must be a finite number.`);
  }
  if (!allowNegative && num < 0) {
    throw new Error(`Invalid numeric input for "${fieldName}": value (${num}) cannot be negative.`);
  }
  if (!allowZero && num === 0) {
    throw new Error(`Invalid numeric input for "${fieldName}": value cannot be zero.`);
  }
  return num;
}

export interface ParsedPaymentTerms {
  recognized: boolean;
  netDays: number;
  advanceFraction: number;
  warning: string | null;
}

/**
 * Parses explicit standard payment terms ('Net 0', 'Net 15', 'Net 30', 'Net 45', 'Advance 50%')
 * and flags any unrecognized payment terms instead of silently coercing without disclosure.
 */
export function parsePaymentTerms(paymentTerms: string, fallbackDays = 30): ParsedPaymentTerms {
  const normalized = (paymentTerms || '').trim();
  const netMatch = normalized.match(/^Net\s*(\d+)$/i);
  if (netMatch) {
    return {
      recognized: true,
      netDays: parseInt(netMatch[1], 10),
      advanceFraction: 0,
      warning: null,
    };
  }
  const advanceMatch = normalized.match(/^Advance\s*(\d+)%$/i);
  if (advanceMatch) {
    const pct = Math.min(100, Math.max(0, parseInt(advanceMatch[1], 10)));
    return {
      recognized: true,
      netDays: fallbackDays,
      advanceFraction: pct / 100,
      warning: null,
    };
  }
  if (/^(COD|Cash on Delivery|Immediate)$/i.test(normalized)) {
    return {
      recognized: true,
      netDays: 0,
      advanceFraction: 0,
      warning: null,
    };
  }
  return {
    recognized: false,
    netDays: fallbackDays,
    advanceFraction: 0,
    warning: `Unrecognized payment terms "${normalized || 'empty'}"; defaulted to Net ${fallbackDays} days.`,
  };
}

export function parsePaymentTermsDays(paymentTerms: string): number {
  return parsePaymentTerms(paymentTerms, 30).netDays;
}

export interface AllocationCostItem {
  allocatedQuantity: number;
  actualUnitCost: number;
  standardUnitCost: number;
  priceIncreasePct?: number;
}

export interface RequirementCostItem {
  requiredQuantity: number;
  allocatedQuantity: number;
  standardUnitCost: number;
}

export interface OrderFinancialInput {
  orderId: string;
  orderReference: string;
  productName: string;
  customerName: string;
  currency?: string;
  orderedQuantity: number;
  sellingPricePerUnit: number;
  labourCost: number;
  overheadCost: number;
  shippingCost: number;
  lateDeliveryPenaltyPerDay: number;
  additionalDisruptionCost: number;
  customerDeliveryDeadline: string;
  projectedCompletionDate: string;
  allocations: AllocationCostItem[];
  requirements: RequirementCostItem[];
}

/**
 * Deterministic Financial Intelligence Calculation for a Customer Order.
 *
 * Formulas enforced:
 * Revenue = Order quantity * Selling price per unit
 * Material cost = Sum of allocated material quantities * their actual purchase unit costs
 *                 (+ unallocated required quantity at standard unit cost for full order cost completeness)
 * Total cost = Material cost + Labour cost + Overhead cost + Shipping cost + Additional disruption costs + Late delivery penalties
 * Gross profit = Revenue - Total cost
 * Gross margin percentage = Gross profit / Revenue * 100
 */
export function calculateOrderFinancials(input: OrderFinancialInput): OrderFinancialSummary {
  const orderedQuantity = parseValidFiniteNumber(input.orderedQuantity, 'orderedQuantity', {
    allowNegative: false,
  });
  const sellingPricePerUnit = parseValidFiniteNumber(
    input.sellingPricePerUnit,
    'sellingPricePerUnit',
    { allowNegative: false }
  );
  const labourCost = parseValidFiniteNumber(input.labourCost, 'labourCost', {
    allowNegative: false,
  });
  const overheadCost = parseValidFiniteNumber(input.overheadCost, 'overheadCost', {
    allowNegative: false,
  });
  const shippingCost = parseValidFiniteNumber(input.shippingCost, 'shippingCost', {
    allowNegative: false,
  });
  const lateDeliveryPenaltyPerDay = parseValidFiniteNumber(
    input.lateDeliveryPenaltyPerDay,
    'lateDeliveryPenaltyPerDay',
    { allowNegative: false }
  );
  const additionalDisruptionCost = parseValidFiniteNumber(
    input.additionalDisruptionCost,
    'additionalDisruptionCost',
    { allowNegative: false }
  );

  const currency = input.currency || 'INR';
  const revenue = safeMultiply(orderedQuantity, sellingPricePerUnit);

  // Original baseline material cost at standard unit costs across all requirements
  let originalMaterialCost = 0;
  let unallocatedBaselineCost = 0;
  for (const req of input.requirements) {
    const reqQty = parseValidFiniteNumber(req.requiredQuantity, 'requiredQuantity', {
      allowNegative: false,
    });
    const allocQty = parseValidFiniteNumber(req.allocatedQuantity, 'allocatedQuantity', {
      allowNegative: false,
    });
    const stdCost = parseValidFiniteNumber(req.standardUnitCost, 'standardUnitCost', {
      allowNegative: false,
    });

    originalMaterialCost = safeAdd(originalMaterialCost, safeMultiply(reqQty, stdCost));
    const unallocatedQty = Math.max(0, reqQty - allocQty);
    if (unallocatedQty > 0) {
      unallocatedBaselineCost = safeAdd(
        unallocatedBaselineCost,
        safeMultiply(unallocatedQty, stdCost)
      );
    }
  }

  // Actual allocated material cost (including any active procurement price increase disruption)
  let allocatedMaterialCost = 0;
  let priceIncreaseExtraCost = 0;
  for (const alloc of input.allocations) {
    const allocQty = parseValidFiniteNumber(alloc.allocatedQuantity, 'allocatedQuantity', {
      allowNegative: false,
    });
    const actualUnit = parseValidFiniteNumber(alloc.actualUnitCost, 'actualUnitCost', {
      allowNegative: false,
    });
    const baseAllocCost = safeMultiply(allocQty, actualUnit);
    allocatedMaterialCost = safeAdd(allocatedMaterialCost, baseAllocCost);
    if (alloc.priceIncreasePct && alloc.priceIncreasePct > 0) {
      const pct = parseValidFiniteNumber(alloc.priceIncreasePct, 'priceIncreasePct', {
        allowNegative: false,
      });
      const surcharge = safeMultiply(baseAllocCost, pct / 100);
      priceIncreaseExtraCost = safeAdd(priceIncreaseExtraCost, surcharge);
    }
  }

  const actualMaterialCost =
    input.allocations.length > 0
      ? safeAdd(allocatedMaterialCost, unallocatedBaselineCost)
      : originalMaterialCost;

  const procurementCostVariance = safeSubtract(
    safeAdd(actualMaterialCost, priceIncreaseExtraCost),
    originalMaterialCost
  );

  const lateDays = Math.max(
    0,
    diffDaysIso(input.projectedCompletionDate, input.customerDeliveryDeadline)
  );
  const lateDeliveryPenalty = safeMultiply(lateDays, lateDeliveryPenaltyPerDay);

  const totalAdditionalDisruptionCost = safeAdd(
    additionalDisruptionCost,
    priceIncreaseExtraCost
  );

  const originalTotalCost = safeAdd(
    originalMaterialCost,
    labourCost,
    overheadCost,
    shippingCost
  );

  const revisedTotalCost = safeAdd(
    actualMaterialCost,
    labourCost,
    overheadCost,
    shippingCost,
    totalAdditionalDisruptionCost,
    lateDeliveryPenalty
  );

  const originalEstimatedProfit = safeSubtract(revenue, originalTotalCost);
  const revisedEstimatedProfit = safeSubtract(revenue, revisedTotalCost);
  const profitReduction = Math.max(0, safeSubtract(originalEstimatedProfit, revisedEstimatedProfit));

  const originalGrossMarginPct =
    revenue > 0 ? Number(((originalEstimatedProfit / revenue) * 100).toFixed(2)) : 0;
  const revisedGrossMarginPct =
    revenue > 0 ? Number(((revisedEstimatedProfit / revenue) * 100).toFixed(2)) : 0;

  return {
    orderId: input.orderId,
    orderReference: input.orderReference,
    productName: input.productName,
    customerName: input.customerName,
    currency,
    revenue,
    originalMaterialCost,
    actualMaterialCost,
    procurementCostVariance,
    labourCost,
    overheadCost,
    shippingCost,
    additionalDisruptionCost: totalAdditionalDisruptionCost,
    lateDays,
    lateDeliveryPenalty,
    originalTotalCost,
    revisedTotalCost,
    originalEstimatedProfit,
    revisedEstimatedProfit,
    profitReduction,
    originalGrossMarginPct,
    revisedGrossMarginPct,
    isAtRisk: lateDays > 0 || profitReduction > 0,
  };
}

export interface CashFlowScheduleInput {
  orders: Array<{
    orderReference: string;
    productName: string;
    orderDate: string;
    projectedCompletionDate: string;
    paymentTerms: string;
    revenue: number;
    labourCost: number;
    overheadCost: number;
    shippingCost: number;
    lateDeliveryPenalty: number;
    additionalDisruptionCost: number;
  }>;
  batches: Array<{
    batchReference: string;
    receivedDate: string;
    supplierPaymentTerms: string;
    quantityReceived: number;
    unitPurchaseCost: number;
  }>;
}

export interface CashFlowAnalysisResult {
  schedule: CashFlowEntry[];
  totalInflows: number;
  totalOutflows: number;
  netCashFlow: number;
  peakFundingRequirement: number;
  isCashFlowComplete: boolean;
  paymentTermsWarnings: string[];
  assumptions: {
    openingCashBalanceIncluded: boolean;
    creditFacilitiesIncluded: boolean;
    sameDayOrderingRule: string;
    modelDisclosure: string;
  };
}

/**
 * Deterministic dated cash flow schedule and peak funding requirement calculator.
 * Peak funding requirement = maximum negative cumulative cash excursion (reported as positive INR requirement).
 * On the same calendar date, outflows are processed before inflows to reflect conservative intraday working-capital peak.
 */
export function calculateCashFlowSchedule(input: CashFlowScheduleInput): CashFlowAnalysisResult {
  const rawEvents: Array<{
    date: string;
    description: string;
    type: string;
    direction: 'Inflow' | 'Outflow';
    amount: number;
    orderReference?: string;
  }> = [];
  const paymentTermsWarnings: string[] = [];

  for (const batch of input.batches) {
    const qty = parseValidFiniteNumber(batch.quantityReceived, 'batch.quantityReceived', {
      allowNegative: false,
    });
    const unitCost = parseValidFiniteNumber(batch.unitPurchaseCost, 'batch.unitPurchaseCost', {
      allowNegative: false,
    });
    const parsedTerms = parsePaymentTerms(batch.supplierPaymentTerms, 30);
    if (parsedTerms.warning) {
      paymentTermsWarnings.push(`Batch ${batch.batchReference}: ${parsedTerms.warning}`);
    }

    const totalBatchCost = safeMultiply(qty, unitCost);
    if (parsedTerms.advanceFraction > 0) {
      const advanceAmount = safeMultiply(totalBatchCost, parsedTerms.advanceFraction);
      const balanceAmount = safeSubtract(totalBatchCost, advanceAmount);
      if (advanceAmount > 0) {
        rawEvents.push({
          date: batch.receivedDate,
          description: `Supplier advance payment (${Math.round(parsedTerms.advanceFraction * 100)}%) for batch ${batch.batchReference}`,
          type: 'Supplier_Payment',
          direction: 'Outflow',
          amount: advanceAmount,
        });
      }
      if (balanceAmount > 0) {
        const payDate = addDaysIso(batch.receivedDate, parsedTerms.netDays);
        rawEvents.push({
          date: payDate,
          description: `Supplier balance payment for batch ${batch.batchReference} (${batch.supplierPaymentTerms})`,
          type: 'Supplier_Payment',
          direction: 'Outflow',
          amount: balanceAmount,
        });
      }
    } else {
      const payDate = addDaysIso(batch.receivedDate, parsedTerms.netDays);
      rawEvents.push({
        date: payDate,
        description: `Supplier payment for batch ${batch.batchReference} (${batch.supplierPaymentTerms})`,
        type: 'Supplier_Payment',
        direction: 'Outflow',
        amount: totalBatchCost,
      });
    }
  }

  for (const order of input.orders) {
    const opsCost = safeAdd(order.labourCost, order.overheadCost, order.shippingCost);
    if (opsCost > 0) {
      rawEvents.push({
        date: order.projectedCompletionDate,
        description: `Production labour, overhead & shipping for ${order.orderReference}`,
        type: 'Labour_Overhead',
        direction: 'Outflow',
        amount: opsCost,
        orderReference: order.orderReference,
      });
    }

    if (order.additionalDisruptionCost > 0) {
      rawEvents.push({
        date: order.projectedCompletionDate,
        description: `Disruption & procurement surcharge for ${order.orderReference}`,
        type: 'Disruption_Premium',
        direction: 'Outflow',
        amount: order.additionalDisruptionCost,
        orderReference: order.orderReference,
      });
    }

    const parsedOrderTerms = parsePaymentTerms(order.paymentTerms, 30);
    if (parsedOrderTerms.warning) {
      paymentTermsWarnings.push(`Order ${order.orderReference}: ${parsedOrderTerms.warning}`);
    }

    const netCustomerReceipt = Math.max(0, safeSubtract(order.revenue, order.lateDeliveryPenalty));
    if (parsedOrderTerms.advanceFraction > 0) {
      const advanceReceipt = safeMultiply(order.revenue, parsedOrderTerms.advanceFraction);
      const balanceReceipt = Math.max(0, safeSubtract(netCustomerReceipt, advanceReceipt));
      if (advanceReceipt > 0) {
        rawEvents.push({
          date: order.orderDate,
          description: `Customer advance receipt (${Math.round(parsedOrderTerms.advanceFraction * 100)}%) for ${order.orderReference} (${order.productName})`,
          type: 'Customer_Receipt',
          direction: 'Inflow',
          amount: advanceReceipt,
          orderReference: order.orderReference,
        });
      }
      if (balanceReceipt > 0) {
        const receiptDate = addDaysIso(order.projectedCompletionDate, parsedOrderTerms.netDays);
        rawEvents.push({
          date: receiptDate,
          description: `Customer balance receipt for ${order.orderReference} (${order.productName})`,
          type: 'Customer_Receipt',
          direction: 'Inflow',
          amount: balanceReceipt,
          orderReference: order.orderReference,
        });
      }
    } else {
      const receiptDate = addDaysIso(order.projectedCompletionDate, parsedOrderTerms.netDays);
      rawEvents.push({
        date: receiptDate,
        description: `Customer receipt for ${order.orderReference} (${order.productName})`,
        type: 'Customer_Receipt',
        direction: 'Inflow',
        amount: netCustomerReceipt,
        orderReference: order.orderReference,
      });
    }
  }

  // Sort chronologically; on same date, outflows precede inflows to capture conservative peak funding
  rawEvents.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.direction !== b.direction) return a.direction === 'Outflow' ? -1 : 1;
    return a.description.localeCompare(b.description);
  });

  let cumulativeBalance = 0;
  let minCumulativeBalance = 0;
  let totalInflows = 0;
  let totalOutflows = 0;

  const schedule: CashFlowEntry[] = rawEvents.map((ev) => {
    const inflow = ev.direction === 'Inflow' ? ev.amount : 0;
    const outflow = ev.direction === 'Outflow' ? ev.amount : 0;
    const netFlow = safeSubtract(inflow, outflow);
    cumulativeBalance = safeAdd(cumulativeBalance, netFlow);
    if (cumulativeBalance < minCumulativeBalance) {
      minCumulativeBalance = cumulativeBalance;
    }
    totalInflows = safeAdd(totalInflows, inflow);
    totalOutflows = safeAdd(totalOutflows, outflow);

    return {
      date: ev.date,
      description: ev.description,
      type: ev.type,
      direction: ev.direction,
      inflow,
      outflow,
      netFlow,
      cumulativeBalance,
      orderReference: ev.orderReference,
    };
  });

  const peakFundingRequirement = minCumulativeBalance < 0 ? Math.abs(minCumulativeBalance) : 0;

  return {
    schedule,
    totalInflows,
    totalOutflows,
    netCashFlow: safeSubtract(totalInflows, totalOutflows),
    peakFundingRequirement,
    isCashFlowComplete: paymentTermsWarnings.length === 0,
    paymentTermsWarnings,
    assumptions: {
      openingCashBalanceIncluded: false,
      creditFacilitiesIncluded: false,
      sameDayOrderingRule:
        'Same-day cash outflows are sequenced before same-day inflows to model conservative intraday liquidity exposure.',
      modelDisclosure:
        'Working-capital schedule models order- and batch-level direct cash flows starting from a zero opening cash baseline without external credit lines or revolving overdraft facilities.',
    },
  };
}

export function formatCurrencyINR(amount: number | string): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (Number.isNaN(num)) return 'INR 0';
  return `INR ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}
