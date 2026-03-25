import React, { useRef } from 'react';

const STORE_NAME = 'Grocery Store';

function formatMoney(n) {
  return Number(n).toFixed(2);
}

function formatDateDDMMYY(dateVal) {
  if (dateVal == null) return '';
  const d = typeof dateVal === 'string' ? new Date(dateVal) : dateVal;
  if (Number.isNaN(d.getTime())) return String(dateVal);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  return `${day}/${month}/${year}`;
}

export default function Receipt({ sale, onClose }) {
  const printRef = useRef(null);

  function handlePrint() {
    const content = printRef.current;
    if (!content) return;
    const win = window.open('', '_blank');
    win.document.write(`
      <!DOCTYPE html><html><head><title>Receipt ${sale.invoice_number}</title>
      <style>
        body { font-family: Arial, sans-serif; font-size: 12px; padding: 16px; max-width: 320px; margin: 0 auto; }
        .center { text-align: center; }
        .bold { font-weight: bold; }
        table { width: 100%; border-collapse: collapse; margin: 8px 0; }
        th, td { padding: 4px 0; border-bottom: 1px solid #eee; text-align: left; }
        th { font-size: 10px; text-transform: uppercase; color: #666; }
        .text-right { text-align: right; }
        .mt { margin-top: 12px; }
        .divider { border-top: 1px dashed #333; margin: 8px 0; }
      </style></head><body>${content.innerHTML}</body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => { win.print(); win.close(); }, 250);
  }

  if (!sale) return null;

  const balanceDue = Number(sale.total_amount) - Number(sale.paid_amount);

  return (
    <div className="rounded-lg bg-white border border-slate-200 shadow-lg overflow-hidden">
      <div ref={printRef} className="p-4 text-sm receipt-content">
        <div className="text-center font-semibold text-lg text-slate-900 mb-1">{STORE_NAME}</div>
        <div className="text-center text-xs text-slate-500 mb-3">Receipt</div>
        <div className="flex justify-between text-xs mb-2">
          <span>Invoice:</span>
          <span className="font-medium">{sale.invoice_number}</span>
        </div>
        <div className="flex justify-between text-xs mb-2">
          <span>Date:</span>
          <span>{formatDateDDMMYY(sale.sale_date)}</span>
        </div>
        {sale.customer_name && (
          <div className="flex justify-between text-xs mb-2">
            <span>Customer:</span>
            <span>{sale.customer_name}</span>
          </div>
        )}
        <table className="w-full text-xs mt-2">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-1 text-left">Item</th>
              <th className="py-1 text-right">Qty</th>
              <th className="py-1 text-right">Price</th>
              <th className="py-1 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {(sale.items || []).map(it => (
              <tr key={it.id} className="border-b border-slate-100">
                <td className="py-1">{it.product_name}</td>
                <td className="py-1 text-right">{formatMoney(it.quantity)}</td>
                <td className="py-1 text-right">{formatMoney(it.unit_price)}</td>
                <td className="py-1 text-right">{formatMoney(it.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="divider border-t border-dashed border-slate-300 my-2" />
        <div className="space-y-0.5 text-xs">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatMoney(sale.subtotal)}</span>
          </div>
          {Number(sale.discount_amount) > 0 && (
            <div className="flex justify-between">
              <span>Discount</span>
              <span>-{formatMoney(sale.discount_amount)}</span>
            </div>
          )}
          {Number(sale.tax_amount) > 0 && (
            <div className="flex justify-between">
              <span>Tax</span>
              <span>{formatMoney(sale.tax_amount)}</span>
            </div>
          )}
        </div>
        <div className="divider border-t border-dashed border-slate-300 my-2" />
        <div className="flex justify-between font-semibold text-sm">
          <span>Total</span>
          <span>{formatMoney(sale.total_amount)}</span>
        </div>
        <div className="flex justify-between text-xs mt-1">
          <span>Paid</span>
          <span>{formatMoney(sale.paid_amount)}</span>
        </div>
        {balanceDue > 0.001 && (
          <div className="flex justify-between text-xs text-amber-700 font-medium mt-0.5">
            <span>Balance due</span>
            <span>{formatMoney(balanceDue)}</span>
          </div>
        )}
        <div className="text-center text-[10px] text-slate-400 mt-3">Thank you</div>
      </div>
      <div className="flex gap-2 p-3 border-t border-slate-200 bg-slate-50 no-print">
        <button
          type="button"
          onClick={handlePrint}
          className="flex-1 rounded-md bg-blue-600 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Print / Save as PDF
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
        )}
      </div>
    </div>
  );
}
