// Adapter (CU16, CU17): Web Share API si existe; si no, WhatsApp web o el portapapeles.

export type ShareOutcome = 'SHARED' | 'OPENED_WHATSAPP' | 'COPIED' | 'CANCELLED';

export async function shareText(text: string, title?: string): Promise<ShareOutcome> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text, ...(title ? { title } : {}) });
      return 'SHARED';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'CANCELLED';
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  return 'OPENED_WHATSAPP';
}

export async function shareLink(url: string, title: string): Promise<ShareOutcome> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ url, title });
      return 'SHARED';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'CANCELLED';
    }
  }
  await navigator.clipboard?.writeText(url);
  return 'COPIED';
}
