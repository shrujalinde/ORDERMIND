import { z } from 'zod';

export const SupplierInputSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required'),
  contactPerson: z.string().trim().min(2, 'Contact person is required'),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().trim().min(5, 'Phone number is required'),
  address: z.string().trim().min(3, 'Address is required'),
  category: z.string().trim().min(2, 'Category is required'),
  paymentTerms: z.string().trim().min(2, 'Payment terms are required'),
  standardLeadTimeDays: z.coerce.number().int().min(1, 'Lead time must be at least 1 day').max(365),
  notes: z.string().optional().default(''),
  isActive: z.boolean().optional().default(true),
  isAlternativeApproved: z.boolean().optional().default(false),
  expediteCostPremiumPct: z.coerce.number().min(0).max(200).optional().default(12),
});

export const MaterialInputSchema = z.object({
  name: z.string().trim().min(2, 'Material name is required'),
  code: z.string().trim().min(2, 'Material code is required'),
  category: z.string().trim().min(2, 'Category is required'),
  description: z.string().optional().default(''),
  unitOfMeasurement: z.string().trim().min(1, 'Unit of measurement is required'),
  standardUnitCost: z.coerce.number().positive('Standard unit cost must be positive'),
  reorderLevel: z.coerce.number().min(0, 'Reorder level cannot be negative'),
  qualityStatus: z.enum(['Approved', 'Inspection Pending', 'Alert']).optional().default('Approved'),
  preferredSupplierId: z.string().uuid().nullable().optional(),
  alternativeSupplierId: z.string().uuid().nullable().optional(),
  alternativeUnitCost: z.coerce.number().positive().nullable().optional(),
  alternativeLeadTimeDays: z.coerce.number().int().positive().nullable().optional(),
});

export const StockTransactionInputSchema = z.object({
  movementType: z.enum(['Receipt', 'Quality_Rejection', 'Adjustment']),
  quantityDelta: z.coerce.number().refine((v) => v !== 0, 'Quantity delta cannot be zero'),
  referenceNote: z.string().trim().min(2, 'Reference note is required'),
});

export const BatchInputSchema = z.object({
  batchReference: z.string().trim().min(2, 'Batch reference is required'),
  supplierId: z.string().uuid('Valid supplier ID is required'),
  materialId: z.string().uuid('Valid material ID is required'),
  quantityReceived: z.coerce.number().positive('Quantity received must be greater than zero'),
  quantityRejected: z.coerce.number().min(0, 'Rejected quantity cannot be negative').default(0),
  unitPurchaseCost: z.coerce.number().positive('Unit purchase cost must be positive'),
  receivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format YYYY-MM-DD required'),
  expectedAvailabilityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format YYYY-MM-DD required'),
  actualAvailabilityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format YYYY-MM-DD required'),
  qualityInspectionStatus: z
    .enum(['Pending inspection', 'Approved', 'Rejected', 'Partially approved'])
    .default('Approved'),
  batchStatus: z
    .enum([
      'Expected',
      'Received',
      'Available',
      'Partially allocated',
      'Fully allocated',
      'Delayed',
      'Closed',
    ])
    .default('Available'),
  notes: z.string().optional().default(''),
});

export const OrderRequirementInputSchema = z.object({
  materialId: z.string().uuid('Valid material ID is required'),
  requiredQuantity: z.coerce.number().positive('Required quantity must be greater than zero'),
});

export const OrderInputSchema = z.object({
  orderReference: z.string().trim().min(2, 'Order reference is required'),
  customerName: z.string().trim().min(2, 'Customer name is required'),
  customerContact: z.string().trim().min(3, 'Customer contact is required'),
  productName: z.string().trim().min(2, 'Product name is required'),
  productDescription: z.string().optional().default(''),
  orderedQuantity: z.coerce.number().positive('Ordered quantity must be positive'),
  sellingPricePerUnit: z.coerce.number().positive('Selling price per unit must be positive'),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format YYYY-MM-DD required'),
  customerDeliveryDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format YYYY-MM-DD required'),
  productionDurationDays: z.coerce.number().int().min(1, 'Duration must be at least 1 day'),
  priority: z.enum(['Critical', 'High', 'Medium', 'Low']).default('High'),
  orderStatus: z
    .enum([
      'Draft',
      'Confirmed',
      'Material pending',
      'Procurement in progress',
      'Ready for production',
      'In production',
      'Quality inspection',
      'Completed',
      'Delivered',
      'Delayed',
      'Cancelled',
    ])
    .default('Confirmed'),
  paymentTerms: z.string().trim().min(2).default('Net 30'),
  labourCost: z.coerce.number().min(0).default(0),
  overheadCost: z.coerce.number().min(0).default(0),
  shippingCost: z.coerce.number().min(0).default(0),
  lateDeliveryPenaltyPerDay: z.coerce.number().min(0).default(0),
  requirements: z
    .array(OrderRequirementInputSchema)
    .min(1, 'Every order must include at least one material requirement'),
});

export const AllocationInputSchema = z.object({
  orderId: z.string().uuid('Valid order ID is required'),
  orderRequirementId: z.string().uuid('Valid order material requirement ID is required'),
  batchId: z.string().uuid('Valid batch ID is required'),
  quantityToAllocate: z.coerce.number().positive('Quantity to allocate must be greater than zero'),
  notes: z.string().optional().default(''),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
});

export const AllocationReleaseSchema = z.object({
  releaseQuantity: z.coerce.number().positive('Release quantity must be greater than zero').optional(),
  reason: z.string().trim().min(2, 'Release reason is required').default('Manual planner release'),
});

export const DisruptionInputSchema = z.object({
  title: z.string().trim().min(3, 'Disruption title is required'),
  disruptionType: z.enum([
    'Supplier delay',
    'Material shortage',
    'Quality rejection',
    'Procurement price increase',
    'Batch unavailability',
  ]),
  severity: z.enum(['Critical', 'High', 'Medium']).default('Critical'),
  batchId: z.string().uuid('Affected supplier batch is required'),
  delayDays: z.coerce.number().int().min(0).default(0),
  shortageQuantity: z.coerce.number().min(0).default(0),
  rejectedQuantity: z.coerce.number().min(0).default(0),
  priceIncreasePct: z.coerce.number().min(0).default(0),
  description: z.string().optional().default(''),
  detectedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

// Zod schema for validating Gemini AI Document Extraction output
export const ExtractedDocumentItemSchema = z.object({
  itemCode: z.string().nullable(),
  description: z.string().nullable(),
  quantity: z.number().nullable(),
  unit: z.string().nullable(),
  unitPrice: z.number().nullable(),
  totalAmount: z.number().nullable(),
  pageReference: z.string().nullable(),
});

export const GeminiDocumentExtractionSchema = z.object({
  documentType: z.enum(['Purchase Order', 'Supplier Invoice', 'Supplier Email']),
  sourceDocumentName: z.string().nullable(),
  pageReferences: z.array(z.string()),
  documentNumber: z.string().nullable(),
  supplierName: z.string().nullable(),
  customerName: z.string().nullable(),
  batchReference: z.string().nullable(),
  orderReference: z.string().nullable(),
  documentDate: z.string().nullable(),
  originalDeliveryDate: z.string().nullable(),
  revisedDeliveryDate: z.string().nullable(),
  detectedDelayDays: z.number().int().nullable(),
  currency: z.string().nullable(),
  totalAmount: z.number().nullable(),
  lineItems: z.array(ExtractedDocumentItemSchema),
  missingFields: z.array(z.string()),
  disruptionRiskDetected: z.boolean(),
  executiveSummary: z.string(),
});

export type GeminiDocumentExtraction = z.infer<typeof GeminiDocumentExtractionSchema>;
