/**
 * Pengaman Modal Harian & Anti-Overtrading (Default Modal Rp 500.000).
 * Membantu pengguna disiplin menjaga modal agar tidak kembali rugi besar:
 * - Menghitung otomatis Porsi Aman per Transaksi (50% modal — anti all-in)
 * - Menghitung Batas Rugi per Transaksi (-1,5% SL) & Batas Rugi Maksimal Harian (-3% modal)
 * - Membatasi kuota maksimal 3 transaksi/hari agar modal tidak habis digerus fee Indodax (0,51%)
 * - Mencatat hasil Cuan/Rugi hari ini di `localStorage` (reset otomatis tiap hari WIB)
 *   dan menyalakan ALARM STOP TRADING jika batas rugi harian atau kuota tercapai.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  MinusCircle,
  PlusCircle,
  RotateCcw,
  ShieldCheck,
  Target,
  Trophy,
  Wallet,
} from 'lucide-react';
import { formatIdrAmount } from '../../utils/formatters';

interface RiskShieldPanelProps {
  capitalIdr: number;
  onChangeCapitalIdr: (next: number) => void;
}

interface DailyJournalState {
  dateWib: string;
  tradesCount: number;
  netPnlIdr: number;
}

const JOURNAL_STORAGE_KEY = 'indodax_daily_risk_journal_v1';
const DAILY_TARGET_KEY = 'indodax_daily_profit_target_v1';
const DEFAULT_DAILY_TARGET_IDR = 20_000;
const MAX_DAILY_TRADES = 3;
const SAFE_ENTRY_RATIO = 0.5; // 50% per posisi (Rp 250.000 dari Rp 500.000)
const DAILY_MAX_LOSS_PCT = 0.03; // Maks rugi harian 3% (Rp 15.000 dari Rp 500.000)
const PER_TRADE_SL_PCT = 0.015; // SL 1,5% per transaksi

function loadDailyTarget(): number {
  try {
    const raw = window.localStorage.getItem(DAILY_TARGET_KEY);
    if (!raw) return DEFAULT_DAILY_TARGET_IDR;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 5_000 && n <= 50_000_000
      ? Math.round(n)
      : DEFAULT_DAILY_TARGET_IDR;
  } catch {
    return DEFAULT_DAILY_TARGET_IDR;
  }
}

function getTodayWibDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function loadTodayJournal(): DailyJournalState {
  const today = getTodayWibDate();
  try {
    const raw = window.localStorage.getItem(JOURNAL_STORAGE_KEY);
    if (!raw) return { dateWib: today, tradesCount: 0, netPnlIdr: 0 };
    const parsed = JSON.parse(raw) as Partial<DailyJournalState>;
    if (
      parsed &&
      parsed.dateWib === today &&
      typeof parsed.tradesCount === 'number' &&
      Number.isFinite(parsed.tradesCount) &&
      parsed.tradesCount >= 0 &&
      typeof parsed.netPnlIdr === 'number' &&
      Number.isFinite(parsed.netPnlIdr)
    ) {
      return {
        dateWib: today,
        tradesCount: Math.min(50, Math.floor(parsed.tradesCount)),
        netPnlIdr: parsed.netPnlIdr,
      };
    }
    return { dateWib: today, tradesCount: 0, netPnlIdr: 0 };
  } catch {
    return { dateWib: today, tradesCount: 0, netPnlIdr: 0 };
  }
}

export const RiskShieldPanel: React.FC<RiskShieldPanelProps> = ({
  capitalIdr,
  onChangeCapitalIdr,
}) => {
  const [capitalText, setCapitalText] = useState<string>(() => String(capitalIdr));
  const [dailyTargetIdr, setDailyTargetIdr] = useState<number>(loadDailyTarget);
  const [targetText, setTargetText] = useState<string>(() => String(loadDailyTarget()));
  const [journal, setJournal] = useState<DailyJournalState>(loadTodayJournal);
  const [pnlInput, setPnlInput] = useState<string>('10000');

  useEffect(() => {
    setCapitalText(String(capitalIdr));
  }, [capitalIdr]);

  useEffect(() => {
    try {
      window.localStorage.setItem(JOURNAL_STORAGE_KEY, JSON.stringify(journal));
    } catch {
      // Abaikan jika localStorage diblokir
    }
  }, [journal]);

  const safeCapital = Number.isFinite(capitalIdr) && capitalIdr > 0 ? capitalIdr : 500_000;
  const safePerTradeIdr = Math.round(safeCapital * SAFE_ENTRY_RATIO);
  const maxLossPerTradeIdr = Math.round(safePerTradeIdr * PER_TRADE_SL_PCT);
  const targetProfitPerTradeIdr = Math.round(dailyTargetIdr / 2);
  const requiredNetPctPerTrade =
    safePerTradeIdr > 0 ? (targetProfitPerTradeIdr / safePerTradeIdr) * 100 : 2.0;
  const maxDailyLossIdr = Math.round(safeCapital * DAILY_MAX_LOSS_PCT);
  const feePerRoundTripIdr = Math.round(safePerTradeIdr * 0.0051);

  const isTargetAchieved = journal.netPnlIdr >= dailyTargetIdr;
  const targetProgressPct = Math.min(
    100,
    Math.max(0, Math.round((journal.netPnlIdr / Math.max(1, dailyTargetIdr)) * 100))
  );
  const remainingTargetIdr = Math.max(0, dailyTargetIdr - journal.netPnlIdr);

  const isLossLimitHit = journal.netPnlIdr <= -maxDailyLossIdr;
  const isTradeQuotaHit = journal.tradesCount >= MAX_DAILY_TRADES;
  const shouldStopToday = isLossLimitHit || isTradeQuotaHit || isTargetAchieved;

  const handleTargetBlur = () => {
    const cleaned = Number(targetText.replace(/[^0-9]/g, ''));
    if (Number.isFinite(cleaned) && cleaned >= 5_000) {
      const clamped = Math.min(50_000_000, Math.round(cleaned));
      setDailyTargetIdr(clamped);
      setTargetText(String(clamped));
      try {
        window.localStorage.setItem(DAILY_TARGET_KEY, String(clamped));
      } catch {
        // Abaikan
      }
    } else {
      setTargetText(String(dailyTargetIdr));
    }
  };

  const handleCapitalBlur = () => {
    const cleaned = Number(capitalText.replace(/[^0-9]/g, ''));
    if (Number.isFinite(cleaned) && cleaned >= 10_000) {
      const clamped = Math.min(1_000_000_000, Math.round(cleaned));
      onChangeCapitalIdr(clamped);
      setCapitalText(String(clamped));
    } else {
      setCapitalText(String(safeCapital));
    }
  };

  const handleLogResult = (isProfit: boolean) => {
    const raw = Number(pnlInput.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(raw) || raw <= 0) return;
    const delta = isProfit ? raw : -raw;
    const today = getTodayWibDate();
    setJournal((prev) =>
      prev.dateWib === today
        ? {
            dateWib: today,
            tradesCount: prev.tradesCount + 1,
            netPnlIdr: prev.netPnlIdr + delta,
          }
        : {
            dateWib: today,
            tradesCount: 1,
            netPnlIdr: delta,
          }
    );
  };

  const handleResetToday = () => {
    setJournal({ dateWib: getTodayWibDate(), tradesCount: 0, netPnlIdr: 0 });
  };

  return (
    <section
      className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${
        isTargetAchieved
          ? 'border-emerald-500/50 bg-gradient-to-br from-[#10261D] to-[#11171D]'
          : shouldStopToday
            ? 'border-rose-500/50 bg-gradient-to-br from-[#26121A] to-[#13141E]'
            : 'border-sky-500/25 bg-gradient-to-br from-[#121925] to-[#11151E]'
      }`}
    >
      {/* Header + Input Modal */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ShieldCheck
              className={`w-4 h-4 shrink-0 ${
                shouldStopToday ? 'text-rose-400' : 'text-sky-400'
              }`}
            />
            <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
              Pengaman Modal &amp; Anti-Overtrading Harian
            </h2>
          </div>
          <p className="text-[11px] sm:text-xs text-zinc-400">
            Aturan disiplin otomatis agar modal Anda tidak tergerus fee Indodax (0,51%) dan tidak
            pernah rugi besar lagi dalam 1 hari.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="risk-shield-capital"
              className="text-[11px] text-zinc-400 inline-flex items-center gap-1"
            >
              <Wallet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Modal (Rp):</span>
            </label>
            <input
              id="risk-shield-capital"
              type="text"
              inputMode="numeric"
              value={capitalText}
              onChange={(e) => setCapitalText(e.target.value)}
              onBlur={handleCapitalBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCapitalBlur();
              }}
              className="w-28 rounded-xl border border-white/[0.12] bg-[#0B0F17] focus:border-emerald-500/50 px-2.5 py-1.5 text-right font-mono num-tabular text-[16px] sm:text-xs font-bold text-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label
              htmlFor="risk-shield-target"
              className="text-[11px] text-zinc-400 inline-flex items-center gap-1"
            >
              <Target className="w-3.5 h-3.5 text-amber-400" />
              <span>Target/Hari (Rp):</span>
            </label>
            <input
              id="risk-shield-target"
              type="text"
              inputMode="numeric"
              value={targetText}
              onChange={(e) => setTargetText(e.target.value)}
              onBlur={handleTargetBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleTargetBlur();
              }}
              className="w-24 rounded-xl border border-amber-500/30 bg-[#0B0F17] focus:border-amber-400/60 px-2.5 py-1.5 text-right font-mono num-tabular text-[16px] sm:text-xs font-bold text-amber-300 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Progress Bar Target Profit Harian (Default Rp 20.000/Hari) */}
      <div className="rounded-xl bg-[#0B0F17] border border-white/[0.07] p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-white">
            <Trophy
              className={`w-4 h-4 ${isTargetAchieved ? 'text-emerald-400' : 'text-amber-400'}`}
            />
            <span>
              Progress Target Harian {formatIdrAmount(dailyTargetIdr)} ({targetProgressPct}%)
            </span>
          </div>
          <span className="text-[11px] font-mono text-zinc-400">
            {isTargetAchieved
              ? 'TARGET TERCAPAI — KUNCI CUAN!'
              : `Sisa ${formatIdrAmount(remainingTargetIdr)} lagi · Cukup 2x trade bersih +${requiredNetPctPerTrade.toFixed(1)}%`}
          </span>
        </div>
        <div className="h-2.5 rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isTargetAchieved
                ? 'bg-gradient-to-r from-emerald-500 to-teal-300'
                : 'bg-gradient-to-r from-amber-500 to-emerald-400'
            }`}
            style={{ width: `${targetProgressPct}%` }}
          />
        </div>
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          <strong>Strategi Anti-Rugi:</strong> Tidak setiap hari pasar kondusif — saat pasar merah,
          tahan modal (0 rugi = menang!). Saat ada sinyal 6/6 atau Whale Buy valid, cukup kejar{' '}
          <strong>2x profit bersih {formatIdrAmount(targetProfitPerTradeIdr)}</strong> lalu{' '}
          <strong>berhenti</strong> agar profit tidak tergerus balik.
        </p>
      </div>

      {/* Alarm TARGET TERCAPAI atau STOP RUGI */}
      {isTargetAchieved ? (
        <div className="rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3.5 py-3 flex items-start gap-2.5 text-xs text-emerald-100">
          <Trophy className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-extrabold text-emerald-300">
              🏆 TARGET HARIAN {formatIdrAmount(dailyTargetIdr)} TERCAPAI — STOP TRADING HARI INI!
            </div>
            <p className="text-emerald-100/90 leading-relaxed">
              Profit bersih Anda hari ini sudah <strong>{formatIdrAmount(journal.netPnlIdr, true)}</strong>.
              Tutup aplikasi Indodax dan nikmati hasilnya — jangan serakah agar cuan tidak balik jadi rugi!
            </p>
          </div>
        </div>
      ) : shouldStopToday ? (
        <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-3 flex items-start gap-2.5 text-xs text-rose-100">
          <AlertOctagon className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-extrabold text-rose-300">
              🛑 STOP TRADING HARI INI — BATAS KEAMANAN HARIAN TERCAPAI!
            </div>
            <p className="text-rose-100/90 leading-relaxed">
              {isLossLimitHit
                ? `Kerugian bersih hari ini (${formatIdrAmount(journal.netPnlIdr, true)}) sudah mencapai batas aman -3% (${formatIdrAmount(-maxDailyLossIdr)}). Tutup aplikasi Indodax sekarang — jangan balas dendam hari ini!`
                : `Anda sudah mencapai kuota maksimal ${MAX_DAILY_TRADES} transaksi hari ini. Berhenti dulu agar profit tidak habis terpotong fee & emosi.`}
            </p>
          </div>
        </div>
      ) : null}

      {/* 4 Kartu Aturan Modal Otomatis */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs font-mono num-tabular">
        <div className="rounded-xl bg-[#0B0F17] border border-sky-500/20 px-3 py-2.5">
          <div className="text-[10px] font-sans text-sky-300 font-semibold">
            Porsi Aman / Posisi (50%)
          </div>
          <div className="text-sm font-bold text-white mt-0.5">
            {formatIdrAmount(safePerTradeIdr)}
          </div>
          <div className="text-[10px] font-sans text-zinc-400 mt-0.5">
            Anti All-In · Fee PP ~{formatIdrAmount(feePerRoundTripIdr)}
          </div>
        </div>

        <div className="rounded-xl bg-[#0B0F17] border border-emerald-500/20 px-3 py-2.5">
          <div className="text-[10px] font-sans text-emerald-400 font-semibold">
            Target / Trade (2x = {formatIdrAmount(dailyTargetIdr)})
          </div>
          <div className="text-sm font-bold text-emerald-300 mt-0.5">
            +{formatIdrAmount(targetProfitPerTradeIdr)}
          </div>
          <div className="text-[10px] font-sans text-zinc-400 mt-0.5">
            Butuh +{requiredNetPctPerTrade.toFixed(1)}% bersih per posisi
          </div>
        </div>

        <div className="rounded-xl bg-[#0B0F17] border border-rose-500/20 px-3 py-2.5">
          <div className="text-[10px] font-sans text-rose-400 font-semibold">
            Cut Loss Maks / Trade (-1,5%)
          </div>
          <div className="text-sm font-bold text-rose-300 mt-0.5">
            -{formatIdrAmount(maxLossPerTradeIdr)}
          </div>
          <div className="text-[10px] font-sans text-zinc-400 mt-0.5">
            Batas rugi harian: -{formatIdrAmount(maxDailyLossIdr)}
          </div>
        </div>

        <div className="rounded-xl bg-[#0B0F17] border border-white/[0.08] px-3 py-2.5">
          <div className="text-[10px] font-sans text-zinc-400 font-semibold">
            Status Hari Ini ({journal.dateWib})
          </div>
          <div className="flex items-baseline justify-between gap-1 mt-0.5">
            <span
              className={`text-sm font-bold ${
                journal.netPnlIdr > 0
                  ? 'text-emerald-400'
                  : journal.netPnlIdr < 0
                    ? 'text-rose-400'
                    : 'text-white'
              }`}
            >
              {formatIdrAmount(journal.netPnlIdr, true)}
            </span>
            <span className="text-[11px] text-zinc-400">
              {journal.tradesCount}/{MAX_DAILY_TRADES} trx
            </span>
          </div>
          <div className="text-[10px] font-sans text-zinc-500 mt-0.5">
            {shouldStopToday ? 'Kuota/Batas Tercapai' : 'Sisa kuota aman aktif'}
          </div>
        </div>
      </div>

      {/* Jurnal Cepat 1-Klik Catat Cuan / Rugi Hari Ini */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-zinc-400 inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-zinc-500" />
            <span>Catat hasil trade (Rp):</span>
          </span>
          <input
            type="text"
            inputMode="numeric"
            value={pnlInput}
            onChange={(e) => setPnlInput(e.target.value)}
            aria-label="Nominal profit atau rugi dalam Rupiah"
            className="w-24 rounded-lg border border-white/[0.1] bg-[#0B0F17] px-2.5 py-1 text-right font-mono text-[16px] sm:text-xs text-white focus:outline-none focus:border-sky-400/50"
          />
          <button
            type="button"
            onClick={() => handleLogResult(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-semibold text-[11px] transition-colors"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Catat Cuan</span>
          </button>
          <button
            type="button"
            onClick={() => handleLogResult(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-semibold text-[11px] transition-colors"
          >
            <MinusCircle className="w-3.5 h-3.5" />
            <span>Catat Rugi</span>
          </button>
        </div>

        {(journal.tradesCount > 0 || journal.netPnlIdr !== 0) && (
          <button
            type="button"
            onClick={handleResetToday}
            className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Hari Ini</span>
          </button>
        )}
      </div>
    </section>
  );
};
