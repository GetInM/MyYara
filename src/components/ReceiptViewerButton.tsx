import { useEffect, useState } from 'react';
import { Download, Eye, FileText, X } from 'lucide-react';
import type { PaymentReceiptMeta } from '../lib/types';

interface ReceiptViewerButtonProps {
  receipt: PaymentReceiptMeta;
  authToken: string | null;
  compact?: boolean;
}

export function ReceiptViewerButton({
  receipt,
  authToken,
  compact = false,
}: ReceiptViewerButtonProps) {
  const [open, setOpen] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  const handleOpen = async () => {
    if (!authToken) return;
    setOpen(true);
    if (blobUrl) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(receipt.url, {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.message || 'Unable to load payment receipt.');
        return;
      }
      const blob = await res.blob();
      const nextUrl = URL.createObjectURL(blob);
      setBlobUrl(nextUrl);
    } catch {
      setError('Network error while loading receipt.');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setOpen(false);
  };

  const isImage = receipt.mimeType.startsWith('image/');
  const sizeKb = Math.max(1, Math.round(receipt.sizeBytes / 1024));

  return (
    <>
      <button
        type="button"
        data-testid={`view-receipt-${receipt.receiptId}`}
        onClick={() => void handleOpen()}
        className={`inline-flex items-center gap-1.5 font-medium text-[#003B8E] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer ${
          compact ? 'px-2.5 py-1 text-xs' : 'min-h-[38px] px-3.5 py-1.5 text-xs sm:text-sm'
        }`}
      >
        <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate max-w-[200px]">View Receipt ({receipt.filename})</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Payment receipt ${receipt.filename}`}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={handleClose}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#002B6B] truncate">{receipt.filename}</p>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {receipt.mimeType} · {sizeKb} KB
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {blobUrl && (
                  <a
                    href={blobUrl}
                    download={receipt.filename}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-[#003B8E] hover:bg-[#002B6B] rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close receipt preview"
                  className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-auto flex-1 flex items-center justify-center bg-slate-50">
              {loading && <p className="text-sm text-slate-600">Loading receipt...</p>}
              {error && (
                <p role="alert" className="text-sm font-medium text-red-700">
                  {error}
                </p>
              )}
              {!loading && !error && blobUrl && isImage && (
                <img
                  src={blobUrl}
                  alt={`Uploaded payment receipt ${receipt.filename}`}
                  className="max-w-full max-h-[68vh] rounded-lg border border-slate-200 object-contain bg-white"
                />
              )}
              {!loading && !error && blobUrl && !isImage && (
                <div className="text-center space-y-3 py-8">
                  <FileText className="w-10 h-10 text-[#003B8E] mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-slate-900">{receipt.filename}</p>
                  <p className="text-xs text-slate-600">
                    PDF receipt ready. Click Download above to save and inspect it.
                  </p>
                  <iframe
                    src={blobUrl}
                    title={`Receipt ${receipt.filename}`}
                    className="w-full min-w-[300px] sm:min-w-[540px] h-[52vh] rounded-lg border border-slate-200 bg-white"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
