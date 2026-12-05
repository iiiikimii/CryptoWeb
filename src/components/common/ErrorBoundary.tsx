/**
 * Error Boundary pelindung aplikasi (anti layar blank / crash).
 * Jika terjadi kesalahan runtime tak terduga di komponen mana pun, menampilkan
 * layar pemulihan ramah pengguna dengan tombol muat ulang instan.
 */

import React from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan tampilan tak terduga.',
    };
  }

  override componentDidCatch(_error: Error, _info: React.ErrorInfo): void {
    // Error ditangani dengan aman agar tidak memunculkan layar blank
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[#0B0E14] text-zinc-100 flex items-center justify-center p-5">
          <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#12161F] p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6 text-rose-400" />
            </div>
            <div className="space-y-1">
              <h1 className="text-base font-bold text-white">
                Tampilan Sedang Dipulihkan
              </h1>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {this.state.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-white text-zinc-950 font-bold text-xs hover:bg-zinc-200 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
