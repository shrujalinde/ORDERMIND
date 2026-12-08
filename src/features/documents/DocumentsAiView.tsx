import React, { useState } from 'react';
import {
  FileText,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sparkles,
  FileCheck,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.ts';
import { formatCurrencyINR } from '../../lib/utilities/financialEngine.ts';

interface DocumentsAiViewProps {
  documents: any[];
  onRefresh: () => Promise<void>;
}

const SAMPLE_TEMPLATES = [
  {
    title: 'Arvind Fine Mills — 6-Day Delay Email on Batch BCH-FAB-001',
    type: 'Supplier Email' as const,
    sourceReference: 'arvind_delay_notice_dec08.eml · Page 1',
    rawText: `From: Rajeshwari Patel <dispatch@arvindfinemills-demo.in>
To: Procurement Desk <procurement@ordermind-demo.in>
Date: 2026-12-08
Subject: URGENT: 6-Day Dispatch Delay on Batch BCH-FAB-001 (40s Combed Cotton Oxford Fabric)

Dear Operations Team,
Our high-speed weaving loom #4 in Ahmedabad experienced a main gearbox failure.
Batch BCH-FAB-001 (15,000 meters of MAT-FAB-40OX 40s Combed Cotton Oxford Fabric at INR 180.00/meter, linked to order ORD-2026-101) cannot ship on the original availability date of 2026-12-10.
The revised availability date is 2026-12-16 (a 6-day delay).
Note: Formal Purchase Order Number and Customer End-Buyer Name are omitted in this dispatch email.
Regards,
Rajeshwari Patel, Arvind Fine Mills Pvt Ltd`,
  },
  {
    title: 'Reliance Lifestyle Retail — Purchase Order #PO-RLR-2026-901',
    type: 'Purchase Order' as const,
    sourceReference: 'reliance_po_901.pdf · Page 1 of 2',
    rawText: `PURCHASE ORDER: PO-RLR-2026-901
Customer: Reliance Lifestyle Retail Ltd, BKC Mumbai
Order Reference: ORD-2026-101
Document Date: 2026-12-05
Requested Delivery Date: 2026-12-18
Currency: INR
Line 1 (Page 1): ITEM-SHIRT-OX5000 | Executive Combed Cotton Oxford Shirts | Qty: 5000 units | Unit Price: INR 650.00 | Total: INR 32,50,000.00
Total Purchase Order Value: INR 32,50,000.00`,
  },
  {
    title: 'Coats & YKK Trims — Supplier Invoice #CY-INV-4410 (Partial Data)',
    type: 'Supplier Invoice' as const,
    sourceReference: 'coats_ykk_invoice_4410.pdf · Page 1',
    rawText: `SUPPLIER TAX INVOICE: CY-INV-4410
Supplier: Coats & YKK Industrial Trims India, Chennai
Invoice Date: 2026-12-07
Batch Reference: BCH-BTN-003
Line 1 (Page 1): MAT-TRM-BTN18 | 18L Mother-of-Pearl Shirt Buttons | Qty: 90000 units | Unit Price: INR 2.50 | Line Total: INR 2,25,000.00
Original Delivery Date: 2026-12-09
Total Invoice Amount: INR 2,25,000.00`,
  },
];

export const DocumentsAiView: React.FC<DocumentsAiViewProps> = ({ documents, onRefresh }) => {
  const [documentTitle, setDocumentTitle] = useState(SAMPLE_TEMPLATES[0].title);
  const [documentType, setDocumentType] = useState<
    'Purchase Order' | 'Supplier Invoice' | 'Supplier Email'
  >(SAMPLE_TEMPLATES[0].type);
  const [sourceReference, setSourceReference] = useState(SAMPLE_TEMPLATES[0].sourceReference);
  const [rawText, setRawText] = useState(SAMPLE_TEMPLATES[0].rawText);

  const [extracting, setExtracting] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [committingOrder, setCommittingOrder] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<any | null>(documents[0] || null);
  const [pdfFileName, setPdfFileName] = useState<string | null>(null);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);

  const activeDoc =
    documents.find((d) => d.id === selectedDoc?.id) || selectedDoc || documents[0] || null;
  const extracted = activeDoc?.extractedJson;

  // Human-editable correction state for extracted values
  const [editCustomerName, setEditCustomerName] = useState<string>(
    extracted?.customerName || 'Reliance Lifestyle Retail Ltd'
  );
  const [editOrderRef, setEditOrderRef] = useState<string>(
    extracted?.orderReference || 'ORD-2026-104'
  );
  const [editProductName, setEditProductName] = useState<string>(
    extracted?.lineItems?.[0]?.description || 'Executive Combed Cotton Oxford Shirts'
  );
  const [editQuantity, setEditQuantity] = useState<number>(
    Number(extracted?.lineItems?.[0]?.quantity) || 2500
  );
  const [editUnitPrice, setEditUnitPrice] = useState<number>(
    Number(extracted?.lineItems?.[0]?.unitPrice) || 650
  );
  const [editPaymentTerms, setEditPaymentTerms] = useState<string>('Net 30');
  const [editDeliveryDeadline, setEditDeliveryDeadline] = useState<string>(
    extracted?.revisedDeliveryDate || extracted?.originalDeliveryDate || '2026-12-24'
  );

  React.useEffect(() => {
    if (!extracted) return;
    setEditCustomerName(extracted.customerName || 'Reliance Lifestyle Retail Ltd');
    setEditOrderRef(extracted.orderReference || 'ORD-2026-104');
    setEditProductName(
      extracted.lineItems?.[0]?.description || 'Executive Combed Cotton Oxford Shirts'
    );
    setEditQuantity(Number(extracted.lineItems?.[0]?.quantity) || 2500);
    setEditUnitPrice(Number(extracted.lineItems?.[0]?.unitPrice) || 650);
    setEditDeliveryDeadline(
      extracted.revisedDeliveryDate || extracted.originalDeliveryDate || '2026-12-24'
    );
  }, [activeDoc?.id]);

  const handleLoadTemplate = (idx: number) => {
    const t = SAMPLE_TEMPLATES[idx];
    setDocumentTitle(t.title);
    setDocumentType(t.type);
    setSourceReference(t.sourceReference);
    setRawText(t.rawText);
    setPdfFileName(null);
    setPdfBase64(null);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handlePdfFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) {
      setPdfFileName(null);
      setPdfBase64(null);
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Invalid file type. Only PDF files (application/pdf) are accepted.');
      e.target.value = '';
      return;
    }
    if (file.size === 0) {
      setErrorMsg('Uploaded PDF file is empty (0 bytes).');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('PDF file exceeds the 5 MB maximum upload limit.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64Content = result.includes('base64,') ? result.split('base64,')[1] : result;
      setPdfFileName(`${file.name} (${(file.size / 1024).toFixed(1)} KB)`);
      setPdfBase64(base64Content);
      setSourceReference(`${file.name} · PDF Upload`);
      if (!documentTitle || SAMPLE_TEMPLATES.some((t) => t.title === documentTitle)) {
        setDocumentTitle(file.name.replace(/\.pdf$/i, ''));
      }
    };
    reader.onerror = () => {
      setErrorMsg('Failed to read selected PDF file.');
    };
    reader.readAsDataURL(file);
  };

  const handleExtractWithGemini = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setExtracting(true);
    try {
      const createdDoc = await apiFetch<any>('/api/ai/extract-document', {
        method: 'POST',
        body: JSON.stringify({
          documentTitle,
          documentType,
          sourceReference,
          rawText,
          ...(pdfBase64
            ? {
                pdfBase64,
                pdfMimeType: 'application/pdf',
              }
            : {}),
        }),
      });
      await onRefresh();
      setSelectedDoc(createdDoc);
      setSuccessMsg(
        `Extracted structured JSON from "${createdDoc.documentTitle}" into Pending Human Review state.`
      );
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setExtracting(false);
    }
  };

  const handleHumanReview = async (docId: string, status: 'Approved' | 'Rejected') => {
    setReviewingId(docId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const correctedJson = extracted
        ? {
            ...extracted,
            customerName: editCustomerName || extracted.customerName,
            orderReference: editOrderRef || extracted.orderReference,
            originalDeliveryDate: editDeliveryDeadline || extracted.originalDeliveryDate,
          }
        : undefined;

      const updated = await apiFetch<any>(`/api/documents/${docId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          reviewStatus: status,
          extractedJson: correctedJson,
        }),
      });
      await onRefresh();
      setSelectedDoc(updated);
      setSuccessMsg(
        `Human review completed: Document "${updated.documentTitle}" marked as ${status} with verified field values saved to PostgreSQL.`
      );
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setReviewingId(null);
    }
  };

  const handleCommitToOrder = async (docId: string) => {
    setCommittingOrder(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<any>(`/api/documents/${docId}/commit-order`, {
        method: 'POST',
        body: JSON.stringify({
          customerName: editCustomerName,
          orderReference: editOrderRef,
          productName: editProductName,
          orderedQuantity: editQuantity,
          sellingPricePerUnit: editUnitPrice,
          paymentTerms: editPaymentTerms,
          customerDeliveryDeadline: editDeliveryDeadline,
          sourceReference: activeDoc?.sourceReference || activeDoc?.documentTitle,
        }),
      });
      await onRefresh();
      if (res.document) {
        setSelectedDoc(res.document);
      }
      setSuccessMsg(
        `Confirmed Order ${res.order?.orderReference} created in PostgreSQL after human verification! Source Document Reference "${res.sourceReference}" recorded in database and audit log.`
      );
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setCommittingOrder(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Gemini Document Intelligence & Human Review Workbench
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Server-side Gemini API extraction for Purchase Orders, Supplier Invoices, and Supplier
            Delay Emails. Validated with Zod; uses <code className="font-mono-tabular">null</code>{' '}
            for missing fields and requires human approval before saving a confirmed order to
            PostgreSQL.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-700 font-semibold"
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
            className="text-teal-700 font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Split: Document Input & Gemini Extraction Form + Human Review Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 5 cols: Document Input & Sample Templates */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-sm font-bold text-slate-900">
              1. Source Document Input
            </h2>
            <div className="flex items-center gap-1">
              {SAMPLE_TEMPLATES.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleLoadTemplate(idx)}
                  className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                >
                  Sample {idx + 1}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleExtractWithGemini} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Document Title *</label>
              <input
                type="text"
                required
                value={documentTitle}
                onChange={(e) => setDocumentTitle(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Document Type *</label>
                <select
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Supplier Email">Supplier Email</option>
                  <option value="Purchase Order">Purchase Order</option>
                  <option value="Supplier Invoice">Supplier Invoice</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Source & Page Ref *
                </label>
                <input
                  type="text"
                  required
                  value={sourceReference}
                  onChange={(e) => setSourceReference(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <label className="block font-medium text-slate-700">
                  Upload PDF Purchase Order / Supplier Invoice (Max 5 MB)
                </label>
                {pdfFileName && (
                  <button
                    type="button"
                    onClick={() => {
                      setPdfFileName(null);
                      setPdfBase64(null);
                    }}
                    className="text-[11px] font-semibold text-red-600 hover:underline"
                  >
                    Clear PDF
                  </button>
                )}
              </div>
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={handlePdfFileSelect}
                aria-label="Upload PDF document for Gemini extraction"
                className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white hover:file:bg-slate-800"
              />
              {pdfFileName && (
                <div className="text-[11px] text-teal-700 font-medium">
                  Attached PDF: {pdfFileName} (Validated server-side for %PDF header & MIME type)
                </div>
              )}
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Raw Document Text / Email Body {pdfBase64 ? '(Optional supplemental notes)' : '*'}
              </label>
              <textarea
                rows={7}
                required={!pdfBase64}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular text-[11px] leading-relaxed"
              />
            </div>

            <button
              type="submit"
              disabled={extracting}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-teal-400" />
              {extracting
                ? 'Extracting & Validating with Zod on Server...'
                : 'Extract Structured JSON with Gemini'}
            </button>
          </form>
        </div>

        {/* Right 7 cols: Human Review Screen & Zod-Validated Structured JSON */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5 self-start">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <div className="text-[11px] font-semibold text-teal-700">
                2. Human-in-the-Loop Verification & Correction Workbench
              </div>
              <h2 className="text-base font-bold text-slate-900">
                {activeDoc ? activeDoc.documentTitle : 'Select or extract a document'}
              </h2>
            </div>

            {activeDoc && (
              <div className="flex items-center gap-2">
                <span
                  className={`text-xs font-semibold ${
                    activeDoc.reviewStatus === 'Approved'
                      ? 'text-teal-700'
                      : activeDoc.reviewStatus === 'Rejected'
                        ? 'text-red-600'
                        : 'text-amber-600'
                  }`}
                >
                  {activeDoc.reviewStatus}
                </span>
              </div>
            )}
          </div>

          {activeDoc && extracted ? (
            <div className="space-y-4 text-xs">
              {/* Executive Summary & Delay Detection Alert */}
              <div
                className={`p-3.5 rounded-lg border ${
                  extracted.disruptionRiskDetected
                    ? 'bg-red-50/60 border-red-200'
                    : 'bg-slate-50 border-slate-200'
                } space-y-1`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span
                    className={
                      extracted.disruptionRiskDetected ? 'text-red-900' : 'text-slate-900'
                    }
                  >
                    AI Document Summary & Delay Detection
                  </span>
                  {extracted.detectedDelayDays !== null && extracted.detectedDelayDays > 0 && (
                    <span className="font-mono-tabular text-red-700">
                      Detected Delay: +{extracted.detectedDelayDays} Days
                    </span>
                  )}
                </div>
                <p className="text-slate-700 leading-relaxed">{extracted.executiveSummary}</p>
                <div className="text-[11px] text-slate-500 pt-1">
                  Source Document:{' '}
                  <strong>{extracted.sourceDocumentName || activeDoc.sourceReference}</strong> ·
                  Page References: {extracted.pageReferences?.join(', ') || 'Page 1'}
                </div>
              </div>

              {/* Extracted Structured Fields Grid (showing explicit null for missing fields) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {[
                  { label: 'Document Type', val: extracted.documentType },
                  { label: 'Document Number', val: extracted.documentNumber },
                  { label: 'Supplier Name', val: extracted.supplierName },
                  { label: 'Customer Name', val: extracted.customerName },
                  { label: 'Batch Reference', val: extracted.batchReference },
                  { label: 'Order Reference', val: extracted.orderReference },
                  { label: 'Document Date', val: extracted.documentDate },
                  { label: 'Original Delivery Date', val: extracted.originalDeliveryDate },
                  { label: 'Revised Delivery Date', val: extracted.revisedDeliveryDate },
                  {
                    label: 'Detected Delay Days',
                    val:
                      extracted.detectedDelayDays !== null
                        ? `${extracted.detectedDelayDays} days`
                        : null,
                  },
                  { label: 'Currency', val: extracted.currency },
                  {
                    label: 'Total Amount',
                    val:
                      extracted.totalAmount !== null
                        ? formatCurrencyINR(extracted.totalAmount)
                        : null,
                  },
                ].map((field, idx) => (
                  <div
                    key={idx}
                    className={`p-2.5 rounded-lg border ${
                      field.val === null
                        ? 'bg-amber-50/40 border-amber-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="text-[10px] text-slate-500">{field.label}</div>
                    {field.val === null ? (
                      <div className="font-mono-tabular text-amber-700 font-semibold mt-0.5">
                        null (Missing in source)
                      </div>
                    ) : (
                      <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5 truncate">
                        {String(field.val)}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Missing Fields Identification Box */}
              {extracted.missingFields?.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 space-y-1">
                  <div className="font-semibold text-amber-900">
                    Missing Field Identification (Returned as null — Never Invented):
                  </div>
                  <div className="font-mono-tabular text-[11px] text-amber-800">
                    {extracted.missingFields.join(' · ')}
                  </div>
                </div>
              )}

              {/* Extracted Line Items */}
              {extracted.lineItems?.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-800">Extracted Line Items</div>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                          <th className="py-2 px-3">Item Code</th>
                          <th className="py-2 px-3">Description</th>
                          <th className="py-2 px-3 text-right">Qty</th>
                          <th className="py-2 px-3 text-right">Unit Price</th>
                          <th className="py-2 px-3 text-right">Total</th>
                          <th className="py-2 px-3">Page Ref</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs font-mono-tabular">
                        {extracted.lineItems.map((li: any, i: number) => (
                          <tr key={i}>
                            <td className="py-2 px-3 font-semibold">{li.itemCode ?? 'null'}</td>
                            <td className="py-2 px-3 font-sans">{li.description ?? 'null'}</td>
                            <td className="py-2 px-3 text-right">
                              {li.quantity ?? 'null'} {li.unit ?? ''}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {li.unitPrice !== null ? formatCurrencyINR(li.unitPrice) : 'null'}
                            </td>
                            <td className="py-2 px-3 text-right font-semibold">
                              {li.totalAmount !== null
                                ? formatCurrencyINR(li.totalAmount)
                                : 'null'}
                            </td>
                            <td className="py-2 px-3 font-sans text-[11px] text-slate-500">
                              {li.pageReference ?? 'Page 1'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Human Correction & Order Commitment Form */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-slate-900">
                      Human Field Correction & Confirmed Order Commitment
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Inspect or correct any extracted values below before committing a confirmed
                      order to PostgreSQL.
                    </div>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-teal-700 font-semibold">
                    Source Ref: {activeDoc.sourceReference}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Customer Name
                    </label>
                    <input
                      type="text"
                      value={editCustomerName}
                      onChange={(e) => setEditCustomerName(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Order Reference
                    </label>
                    <input
                      type="text"
                      value={editOrderRef}
                      onChange={(e) => setEditOrderRef(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Product Name
                    </label>
                    <input
                      type="text"
                      value={editProductName}
                      onChange={(e) => setEditProductName(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Ordered Qty
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={editQuantity}
                      onChange={(e) => setEditQuantity(parseFloat(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Unit Price (INR)
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      value={editUnitPrice}
                      onChange={(e) => setEditUnitPrice(parseFloat(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Payment Terms
                    </label>
                    <select
                      value={editPaymentTerms}
                      onChange={(e) => setEditPaymentTerms(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                    >
                      <option value="Advance 50%">Advance 50%</option>
                      <option value="Net 15">Net 15</option>
                      <option value="Net 30">Net 30</option>
                      <option value="Net 45">Net 45</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Delivery Deadline
                    </label>
                    <input
                      type="date"
                      value={editDeliveryDeadline}
                      onChange={(e) => setEditDeliveryDeadline(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono-tabular"
                    />
                  </div>
                </div>
              </div>

              {/* Human Approval / Rejection / Commit Order Actions */}
              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500">
                  Governance Rule: Never create a confirmed order from unverified AI output.
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={reviewingId === activeDoc.id || committingOrder}
                    onClick={() => handleHumanReview(activeDoc.id, 'Rejected')}
                    className="px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject Extraction
                  </button>
                  <button
                    type="button"
                    disabled={reviewingId === activeDoc.id || committingOrder}
                    onClick={() => handleHumanReview(activeDoc.id, 'Approved')}
                    className="px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Save Corrections & Approve
                  </button>
                  <button
                    type="button"
                    disabled={committingOrder}
                    onClick={() => handleCommitToOrder(activeDoc.id)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {committingOrder
                      ? 'Saving Confirmed Order...'
                      : 'Confirm & Save Order to PostgreSQL'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">
              Select a document below or run Gemini extraction on the left.
            </div>
          )}
        </div>
      </div>

      {/* Document Extraction Repository Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900">
            Extracted Document Repository & Human Review Queue ({documents.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Document Title</th>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3">Source Reference</th>
                <th className="py-3 px-3 text-right">Detected Delay</th>
                <th className="py-3 px-3">Human Review Status</th>
                <th className="py-3 px-4 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {documents.map((doc) => (
                <tr
                  key={doc.id}
                  onClick={() => setSelectedDoc(doc)}
                  className={`cursor-pointer hover:bg-slate-50/80 ${
                    activeDoc?.id === doc.id ? 'bg-teal-50/40' : ''
                  }`}
                >
                  <td className="py-3 px-4 font-semibold text-slate-900">{doc.documentTitle}</td>
                  <td className="py-3 px-3 text-slate-700">{doc.documentType}</td>
                  <td className="py-3 px-3 font-mono-tabular text-slate-600">
                    {doc.sourceReference}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-tabular">
                    {doc.detectedDelayDays && doc.detectedDelayDays > 0 ? (
                      <span className="text-red-600 font-semibold">
                        +{doc.detectedDelayDays} days
                      </span>
                    ) : (
                      <span className="text-slate-400">0 days</span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`font-semibold ${
                        doc.reviewStatus === 'Approved'
                          ? 'text-teal-700'
                          : doc.reviewStatus === 'Rejected'
                            ? 'text-red-600'
                            : 'text-amber-600'
                      }`}
                    >
                      {doc.reviewStatus}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedDoc(doc)}
                      className="text-teal-700 font-medium hover:underline inline-flex items-center gap-1"
                    >
                      <FileCheck className="w-3.5 h-3.5" />
                      Review JSON
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
