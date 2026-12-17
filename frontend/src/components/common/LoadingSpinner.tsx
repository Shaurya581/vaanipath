import { Loader2 } from 'lucide-react';

export function LoadingSpinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-6 text-[#0F2A4A]" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-[#0D9488]" aria-hidden="true" />
      {label && <span className="text-sm font-medium">{label}</span>}
    </div>
  );
}
