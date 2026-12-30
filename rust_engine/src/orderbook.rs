//! Modul penerjemah Orderbook & Kecepatan Transaksi (Orderbook Translator).
//! Mengubah angka antrean mentah Indodax menjadi metrik visual yang mudah dipahami pemula:
//! - Persentase Tekanan Beli (Buyer Pressure) vs Tekanan Jual (Seller Pressure)
//! - Deteksi Tembok Beli Terkuat (Support / Buy Wall) & Tembok Jual Terkuat (Resistance / Sell Wall)
//! - Status kecepatan pasar 1 menit terakhir ("Sepi", "Normal", "Ramai (Cocok Scalping)")

use crate::models::{
    parse_value_to_f64, IndodaxDepthRaw, IndodaxTradeRaw, MarketActivity, OrderbookAnalysis,
    PriceWall, WhaleTradeItem,
};

/// Menganalisis `top_n` antrean teratas (standar: 25 level) dari orderbook Indodax.
///
/// Mengapa menggunakan nilai Rupiah (`harga * volume_koin`) dan bukan jumlah koin saja?
/// Karena 1000 PEPE tidak sebanding nilainya dengan 1 SOL. Menggunakan total nilai Rupiah
/// memberikan gambaran akurat seberapa besar uang yang sedang menunggu di sisi Bid dan Ask.
pub fn analyze_orderbook(depth: &IndodaxDepthRaw, top_n: usize) -> OrderbookAnalysis {
    let mut total_bid_idr = 0.0_f64;
    let mut total_ask_idr = 0.0_f64;
    let mut strongest_buy_wall: Option<PriceWall> = None;
    let mut strongest_sell_wall: Option<PriceWall> = None;

    let buy_levels = depth.buy.iter().take(top_n);
    let sell_levels = depth.sell.iter().take(top_n);

    // 1. Proses antrean Beli (Bid) -> cari total Rupiah & Tembok Support terkuat
    for level in buy_levels {
        if level.len() < 2 {
            continue;
        }
        let price = parse_value_to_f64(&level[0]);
        let volume = parse_value_to_f64(&level[1]);
        let value_idr = price * volume;

        if !price.is_finite() || !volume.is_finite() || !value_idr.is_finite() || price <= 0.0 || volume <= 0.0 {
            continue;
        }

        total_bid_idr += value_idr;

        let is_stronger = match &strongest_buy_wall {
            Some(current) => value_idr > current.value_idr,
            None => true,
        };
        if is_stronger {
            strongest_buy_wall = Some(PriceWall {
                price,
                volume,
                value_idr,
            });
        }
    }

    // 2. Proses antrean Jual (Ask) -> cari total Rupiah & Tembok Resistance terkuat
    for level in sell_levels {
        if level.len() < 2 {
            continue;
        }
        let price = parse_value_to_f64(&level[0]);
        let volume = parse_value_to_f64(&level[1]);
        let value_idr = price * volume;

        if !price.is_finite() || !volume.is_finite() || !value_idr.is_finite() || price <= 0.0 || volume <= 0.0 {
            continue;
        }

        total_ask_idr += value_idr;

        let is_stronger = match &strongest_sell_wall {
            Some(current) => value_idr > current.value_idr,
            None => true,
        };
        if is_stronger {
            strongest_sell_wall = Some(PriceWall {
                price,
                volume,
                value_idr,
            });
        }
    }

    // 3. Hitung persentase Buyer vs Seller Pressure
    let total_idr = total_bid_idr + total_ask_idr;
    let (buyer_pressure_pct, seller_pressure_pct) = if total_idr > 0.0 {
        let buyer = ((total_bid_idr / total_idr) * 1000.0).round() / 10.0;
        let seller = ((100.0 - buyer) * 10.0).round() / 10.0;
        (buyer, seller)
    } else {
        (50.0, 50.0)
    };

    let depth_levels_used = depth.buy.len().min(top_n).max(depth.sell.len().min(top_n));

    OrderbookAnalysis {
        buyer_pressure_pct,
        seller_pressure_pct,
        total_bid_idr,
        total_ask_idr,
        strongest_buy_wall,
        strongest_sell_wall,
        depth_levels_used,
    }
}

/// Menghitung frekuensi transaksi 60 detik terakhir DAN arus volume BELI vs JUAL riil (Rupiah)
/// dari seluruh riwayat transaksi live `/api/trades/{pair}` (hingga 500 transaksi terakhir).
/// Ini krusial untuk mendeteksi JEBAKAN VOLUME (volume besar tapi 65%+ adalah aksi JUAL/DUMPING).
pub fn analyze_trade_activity(trades: &[IndodaxTradeRaw], now_ts: i64) -> MarketActivity {
    let cutoff = now_ts - 60;
    let cutoff_15m = now_ts - 900;
    let mut trades_last_1m = 0usize;
    let mut trades_last_15m = 0usize;
    let mut buy_trades_1m = 0usize;
    let mut sell_trades_1m = 0usize;

    let mut total_buy_idr = 0.0_f64;
    let mut total_sell_idr = 0.0_f64;
    let mut total_buy_cnt = 0usize;
    let mut total_sell_cnt = 0usize;
    let mut all_vals: Vec<f64> = Vec::with_capacity(trades.len());
    let mut parsed_trades: Vec<(i64, bool, f64, f64, f64)> = Vec::with_capacity(trades.len());
    let mut largest_order_idr = 0.0_f64;
    let mut largest_order_side = "none".to_string();

    for trade in trades {
        let is_buy = trade.trade_type.eq_ignore_ascii_case("buy");
        if trade.date >= cutoff_15m {
            trades_last_15m += 1;
        }
        if trade.date >= cutoff {
            trades_last_1m += 1;
            if is_buy {
                buy_trades_1m += 1;
            } else {
                sell_trades_1m += 1;
            }
        }

        let val_idr = trade.price * trade.amount;
        if val_idr.is_finite() && val_idr > 0.0 {
            all_vals.push(val_idr);
            parsed_trades.push((trade.date, is_buy, trade.price, trade.amount, val_idr));
            if val_idr > largest_order_idr {
                largest_order_idr = val_idr;
                largest_order_side = if is_buy {
                    "buy".to_string()
                } else {
                    "sell".to_string()
                };
            }
            if is_buy {
                total_buy_idr += val_idr;
                total_buy_cnt += 1;
            } else {
                total_sell_idr += val_idr;
                total_sell_cnt += 1;
            }
        }
    }

    let whale_threshold = if !all_vals.is_empty() {
        all_vals.sort_by(|a, b| a.total_cmp(b));
        let median = all_vals[all_vals.len() / 2].max(100_000.0);
        (median * 4.0).clamp(2_500_000.0, 25_000_000.0)
    } else {
        5_000_000.0
    };

    let mut whale_buy_count = 0usize;
    let mut whale_sell_count = 0usize;
    let mut whale_list: Vec<WhaleTradeItem> = Vec::new();

    for &(t_time, is_buy, price, amount, value_idr) in &parsed_trades {
        let is_whale = value_idr >= whale_threshold;
        if is_whale {
            if is_buy {
                whale_buy_count += 1;
            } else {
                whale_sell_count += 1;
            }
            whale_list.push(WhaleTradeItem {
                time: t_time,
                side: if is_buy {
                    "buy".to_string()
                } else {
                    "sell".to_string()
                },
                price,
                amount,
                value_idr: value_idr.round(),
                is_whale: true,
            });
        }
    }

    // Jika belum ada transaksi melewati ambang paus, tampilkan 5 transaksi terbesar terakhir agar tape selalu informatif
    if whale_list.is_empty() && !parsed_trades.is_empty() {
        let mut by_val = parsed_trades.clone();
        by_val.sort_by(|a, b| b.4.total_cmp(&a.4));
        for &(t_time, is_buy, price, amount, value_idr) in by_val.iter().take(5) {
            whale_list.push(WhaleTradeItem {
                time: t_time,
                side: if is_buy {
                    "buy".to_string()
                } else {
                    "sell".to_string()
                },
                price,
                amount,
                value_idr: value_idr.round(),
                is_whale: false,
            });
        }
    }

    whale_list.sort_by(|a, b| b.time.cmp(&a.time).then_with(|| b.value_idr.total_cmp(&a.value_idr)));
    whale_list.truncate(6);

    let net_inflow_idr = (total_buy_idr - total_sell_idr).round();
    let total_vol_idr = total_buy_idr + total_sell_idr;
    let (buy_volume_pct, sell_volume_pct) = if total_vol_idr > 0.0 {
        let b = ((total_buy_idr / total_vol_idr) * 1000.0).round() / 10.0;
        let s = ((100.0 - b) * 10.0).round() / 10.0;
        (b, s)
    } else if total_buy_cnt + total_sell_cnt > 0 {
        let b = ((total_buy_cnt as f64 / (total_buy_cnt + total_sell_cnt) as f64) * 1000.0).round()
            / 10.0;
        let s = ((100.0 - b) * 10.0).round() / 10.0;
        (b, s)
    } else {
        (50.0, 50.0)
    };

    let (flow_bias, flow_label, order_direction_verdict) = if sell_volume_pct >= 62.0
        || (whale_sell_count >= whale_buy_count + 2 && net_inflow_idr < 0.0)
    {
        (
            "bearish".to_string(),
            format!(
                "BAHAYA DUMP: {:.0}% Volume JUAL ({} jual vs {} beli)",
                sell_volume_pct, total_sell_cnt, total_buy_cnt
            ),
            format!(
                "🚨 Distribusi Paus Jual ({} order besar jual) → Waspada Potensi Turun, Tahan Entry!",
                whale_sell_count.max(1)
            ),
        )
    } else if buy_volume_pct >= 60.0
        || (whale_buy_count >= whale_sell_count + 2 && net_inflow_idr > 0.0)
    {
        (
            "bullish".to_string(),
            format!(
                "Akumulasi BELI Kuat: {:.0}% Volume Beli ({} beli vs {} jual)",
                buy_volume_pct, total_buy_cnt, total_sell_cnt
            ),
            format!(
                "🐋 Akumulasi Paus Beli ({} order besar beli) → Momentum Positif, Potensi Naik",
                whale_buy_count.max(1)
            ),
        )
    } else {
        (
            "neutral".to_string(),
            format!(
                "Arus Seimbang ({:.0}% Beli / {:.0}% Jual)",
                buy_volume_pct, sell_volume_pct
            ),
            "⚖️ Arus Order Seimbang — Tunggu Lonjakan Beli Konfirmasi".to_string(),
        )
    };

    let (level, status) = if trades_last_1m > 12 || trades_last_15m >= 40 {
        ("busy".to_string(), "Ramai (Cocok Scalping)".to_string())
    } else if trades_last_1m >= 2 || trades_last_15m >= 6 || total_vol_idr >= 30_000_000.0 {
        ("normal".to_string(), "Aktif & Likuid".to_string())
    } else {
        ("quiet".to_string(), "Sepi (Waspada Spread)".to_string())
    };

    MarketActivity {
        trades_last_1m,
        buy_trades_1m,
        sell_trades_1m,
        status,
        level,
        buy_volume_pct,
        sell_volume_pct,
        flow_label,
        flow_bias,
        recent_buy_idr: total_buy_idr.round(),
        recent_sell_idr: total_sell_idr.round(),
        net_inflow_idr,
        whale_buy_count,
        whale_sell_count,
        largest_order_idr: largest_order_idr.round(),
        largest_order_side,
        order_direction_verdict,
        recent_whale_trades: whale_list,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn test_orderbook_wall_and_pressure() {
        let depth = IndodaxDepthRaw {
            buy: vec![
                vec![json!("1000000"), json!("2.0")],  // Rp 2.000.000
                vec![json!("999000"), json!("10.0")],  // Rp 9.990.000 -> Buy Wall terkuat
            ],
            sell: vec![
                vec![json!("1001000"), json!("4.0")],  // Rp 4.004.000 -> Sell Wall terkuat
            ],
        };

        let result = analyze_orderbook(&depth, 25);
        assert!(result.buyer_pressure_pct > 70.0);
        assert_eq!(result.strongest_buy_wall.unwrap().price, 999000.0);
        assert_eq!(result.strongest_sell_wall.unwrap().price, 1001000.0);
    }

    #[test]
    fn test_trade_activity_thresholds() {
        let now = 1_700_000_100;
        let trades: Vec<IndodaxTradeRaw> = (0..25)
            .map(|i| IndodaxTradeRaw {
                tid: json!(i),
                trade_type: if i % 2 == 0 { "buy".into() } else { "sell".into() },
                price: 1_000_000.0,
                amount: 0.1,
                date: now - (i as i64 * 2),
            })
            .collect();

        let activity = analyze_trade_activity(&trades, now);
        assert_eq!(activity.trades_last_1m, 25);
        assert_eq!(activity.level, "busy");
        assert_eq!(activity.status, "Ramai (Cocok Scalping)");
    }
}
