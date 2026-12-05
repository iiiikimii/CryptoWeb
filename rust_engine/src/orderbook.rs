//! Modul penerjemah Orderbook & Kecepatan Transaksi (Orderbook Translator).
//! Mengubah angka antrean mentah Indodax menjadi metrik visual yang mudah dipahami pemula:
//! - Persentase Tekanan Beli (Buyer Pressure) vs Tekanan Jual (Seller Pressure)
//! - Deteksi Tembok Beli Terkuat (Support / Buy Wall) & Tembok Jual Terkuat (Resistance / Sell Wall)
//! - Status kecepatan pasar 1 menit terakhir ("Sepi", "Normal", "Ramai (Cocok Scalping)")

use crate::models::{
    parse_value_to_f64, IndodaxDepthRaw, IndodaxTradeRaw, MarketActivity, OrderbookAnalysis,
    PriceWall,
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

/// Menghitung frekuensi transaksi dalam 60 detik terakhir dari endpoint `/api/trades/{pair}`.
///
/// Klasifikasi kecepatan pasar untuk scalping:
/// - `<= 5` transaksi/menit  -> `"Sepi"` (kurang likuid, rawan spread lebar)
/// - `6..=20` transaksi/menit -> `"Normal"` (pergerakan wajar)
/// - `> 20` transaksi/menit  -> `"Ramai (Cocok Scalping)"` (likuiditas tinggi, eksekusi cepat)
pub fn analyze_trade_activity(trades: &[IndodaxTradeRaw], now_ts: i64) -> MarketActivity {
    let cutoff = now_ts - 60;
    let mut trades_last_1m = 0usize;
    let mut buy_trades_1m = 0usize;
    let mut sell_trades_1m = 0usize;

    for trade in trades {
        if trade.date >= cutoff {
            trades_last_1m += 1;
            if trade.trade_type.eq_ignore_ascii_case("buy") {
                buy_trades_1m += 1;
            } else {
                sell_trades_1m += 1;
            }
        }
    }

    let (level, status) = if trades_last_1m > 20 {
        ("busy".to_string(), "Ramai (Cocok Scalping)".to_string())
    } else if trades_last_1m >= 6 {
        ("normal".to_string(), "Normal".to_string())
    } else {
        ("quiet".to_string(), "Sepi".to_string())
    };

    MarketActivity {
        trades_last_1m,
        buy_trades_1m,
        sell_trades_1m,
        status,
        level,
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
