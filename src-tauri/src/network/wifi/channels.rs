use super::models::{
    WifiBand, WifiBandStatistics, WifiBandSummary, WifiChannel, WifiChannelAnalysis, WifiNetwork,
};
use std::collections::{BTreeMap, BTreeSet};

/// Maps operating center frequency in MHz to actual frequency band.
/// Never guesses band from SSID strings.
pub fn frequency_to_band(freq_mhz: Option<u32>) -> WifiBand {
    let Some(f) = freq_mhz else {
        return WifiBand::Unknown;
    };
    if (2400..=2500).contains(&f) {
        WifiBand::Band24Ghz
    } else if (4900..=5925).contains(&f) {
        WifiBand::Band5Ghz
    } else if f > 5925 && f <= 7125 {
        WifiBand::Band6Ghz
    } else {
        WifiBand::Unknown
    }
}

/// Converts IEEE 802.11 center frequency in MHz to canonical channel number.
pub fn frequency_to_channel(freq_mhz: Option<u32>) -> Option<u16> {
    let f = freq_mhz?;
    if f == 2484 {
        Some(14)
    } else if (2412..=2472).contains(&f) && (f - 2407) % 5 == 0 {
        Some(((f - 2407) / 5) as u16)
    } else if (5005..=5920).contains(&f) && (f - 5000) % 5 == 0 {
        Some(((f - 5000) / 5) as u16)
    } else if f == 5935 {
        Some(2)
    } else if (5955..=7115).contains(&f) && (f - 5950) % 5 == 0 {
        Some(((f - 5950) / 5) as u16)
    } else {
        None
    }
}

/// Fallback: convert channel number + optional hint band to approximate center frequency in MHz.
pub fn channel_to_frequency_mhz(channel: u16, band: WifiBand) -> Option<u32> {
    match band {
        WifiBand::Band24Ghz => {
            if channel == 14 {
                Some(2484)
            } else if (1..=13).contains(&channel) {
                Some(2407 + (channel as u32) * 5)
            } else {
                None
            }
        }
        WifiBand::Band5Ghz => {
            if (7..=177).contains(&channel) {
                Some(5000 + (channel as u32) * 5)
            } else {
                None
            }
        }
        WifiBand::Band6Ghz => {
            if channel == 2 {
                Some(5935)
            } else if (1..=233).contains(&channel) {
                Some(5950 + (channel as u32) * 5)
            } else {
                None
            }
        }
        WifiBand::Unknown => {
            if channel == 14 {
                Some(2484)
            } else if (1..=13).contains(&channel) {
                Some(2407 + (channel as u32) * 5)
            } else if (32..=177).contains(&channel) {
                Some(5000 + (channel as u32) * 5)
            } else {
                None
            }
        }
    }
}

/// Calculates whether two 2.4 GHz channels overlap in spectrum given channel widths.
/// Standard 20 MHz 2.4 GHz channels overlap when |a - b| <= 4 (22 MHz spacing across 5 MHz steps).
pub fn channels_overlap_24ghz(ch_a: u16, width_a: Option<u16>, ch_b: u16, width_b: Option<u16>) -> bool {
    let half_a_ch = if width_a.unwrap_or(20) >= 40 { 4 } else { 2 };
    let half_b_ch = if width_b.unwrap_or(20) >= 40 { 4 } else { 2 };
    let fa = if ch_a == 14 { 2484i32 } else { 2407 + (ch_a as i32) * 5 };
    let fb = if ch_b == 14 { 2484i32 } else { 2407 + (ch_b as i32) * 5 };
    let threshold_mhz = (half_a_ch + half_b_ch) * 5 + 2;
    (fa - fb).abs() < threshold_mhz
}

fn congestion_label(ap_count: usize, overlap_count: usize) -> String {
    let total = ap_count + overlap_count;
    if ap_count == 0 && overlap_count == 0 {
        "Clear (no nearby APs observed)".to_string()
    } else if total <= 2 {
        "Low observed AP density".to_string()
    } else if total <= 5 {
        "Moderate observed AP density".to_string()
    } else {
        "High observed AP density".to_string()
    }
}

pub fn build_channel_analysis(networks: &[WifiNetwork], now_ms: u64) -> WifiChannelAnalysis {
    let observed: Vec<&WifiNetwork> = networks.iter().filter(|n| n.currently_observed).collect();
    let unknown_frequency_count = observed
        .iter()
        .filter(|n| n.band == WifiBand::Unknown || n.channel.is_none())
        .count();

    let mut channels_24 = build_band_channels(&observed, WifiBand::Band24Ghz);
    let channels_5 = build_band_channels(&observed, WifiBand::Band5Ghz);
    let channels_6 = build_band_channels(&observed, WifiBand::Band6Ghz);

    // Recommend least-crowded non-overlapping 2.4 GHz channel(s) from [1, 6, 11]
    let canonical_24 = [1u16, 6u16, 11u16];
    let mut scored: Vec<(u16, usize)> = canonical_24
        .iter()
        .map(|&ch| {
            let entry = channels_24.iter().find(|c| c.channel == ch);
            let score = entry
                .map(|c| c.nearby_ap_count * 2 + c.overlapping_ap_count)
                .unwrap_or(0);
            (ch, score)
        })
        .collect();
    scored.sort_by_key(|&(_, s)| s);
    let min_score = scored.first().map(|x| x.1).unwrap_or(0);
    let recommended_24ghz_channels: Vec<u16> = scored
        .into_iter()
        .filter(|&(_, s)| s == min_score)
        .map(|(ch, _)| ch)
        .collect();

    // Ensure canonical 2.4 GHz channels 1..=11 are present for clear spectrum chart axis
    let present_24: BTreeSet<u16> = channels_24.iter().map(|c| c.channel).collect();
    for ch in 1..=11u16 {
        if !present_24.contains(&ch) {
            let mut overlap_aps = 0usize;
            let mut overlap_chs = BTreeSet::new();
            for net in observed.iter().filter(|n| n.band == WifiBand::Band24Ghz) {
                if let Some(other_ch) = net.channel {
                    if channels_overlap_24ghz(ch, Some(20), other_ch, net.channel_width_mhz) {
                        overlap_aps += 1;
                        overlap_chs.insert(other_ch);
                    }
                }
            }
            channels_24.push(WifiChannel {
                channel: ch,
                frequency_mhz: channel_to_frequency_mhz(ch, WifiBand::Band24Ghz).unwrap_or(2412),
                band: WifiBand::Band24Ghz,
                band_label: WifiBand::Band24Ghz.label().to_string(),
                nearby_ap_count: 0,
                overlapping_ap_count: overlap_aps,
                overlapping_channels: overlap_chs.into_iter().collect(),
                is_non_overlapping_canonical: matches!(ch, 1 | 6 | 11),
                congestion_indicator: congestion_label(0, overlap_aps),
                strongest_signal_percent: None,
                strongest_rssi_dbm: None,
                observed_widths_mhz: Vec::new(),
                network_ids: Vec::new(),
            });
        }
    }
    channels_24.sort_by_key(|c| c.channel);

    WifiChannelAnalysis {
        channels_24ghz: channels_24,
        channels_5ghz: channels_5,
        channels_6ghz: channels_6,
        unknown_frequency_count,
        recommended_24ghz_channels,
        methodology_note: "Channel metrics show nearby AP counts and spectral channel overlap derived from observed scan beacons. A Wi-Fi scan does not measure real-time radio airtime utilization or non-Wi-Fi RF interference.".to_string(),
        regional_note: "5 GHz DFS channels (52–144), upper 5 GHz channels (149–177), and 6 GHz availability depend on your hardware capabilities and local regulatory domain.".to_string(),
        timestamp_ms: now_ms,
    }
}

fn build_band_channels(observed: &[&WifiNetwork], band: WifiBand) -> Vec<WifiChannel> {
    let band_nets: Vec<&&WifiNetwork> = observed.iter().filter(|n| n.band == band).collect();
    let mut by_ch: BTreeMap<u16, Vec<&WifiNetwork>> = BTreeMap::new();
    for &&net in &band_nets {
        if let Some(ch) = net.channel {
            by_ch.entry(ch).or_default().push(net);
        }
    }

    by_ch
        .into_iter()
        .map(|(ch, nets)| {
            let freq = nets
                .iter()
                .find_map(|n| n.frequency_mhz)
                .or_else(|| channel_to_frequency_mhz(ch, band))
                .unwrap_or(0);

            let mut overlap_aps = 0usize;
            let mut overlap_chs = BTreeSet::new();
            if band == WifiBand::Band24Ghz {
                for &&other in &band_nets {
                    if let Some(other_ch) = other.channel {
                        if other_ch != ch && channels_overlap_24ghz(ch, Some(20), other_ch, other.channel_width_mhz) {
                            overlap_aps += 1;
                            overlap_chs.insert(other_ch);
                        }
                    }
                }
            }

            let widths: BTreeSet<u16> = nets.iter().filter_map(|n| n.channel_width_mhz).collect();
            let strongest_sig = nets.iter().filter_map(|n| n.signal_percent).max();
            let strongest_rssi = nets.iter().filter_map(|n| n.rssi_dbm).max();

            WifiChannel {
                channel: ch,
                frequency_mhz: freq,
                band,
                band_label: band.label().to_string(),
                nearby_ap_count: nets.len(),
                overlapping_ap_count: overlap_aps,
                overlapping_channels: overlap_chs.into_iter().collect(),
                is_non_overlapping_canonical: band != WifiBand::Band24Ghz || matches!(ch, 1 | 6 | 11 | 14),
                congestion_indicator: congestion_label(nets.len(), overlap_aps),
                strongest_signal_percent: strongest_sig,
                strongest_rssi_dbm: strongest_rssi,
                observed_widths_mhz: widths.into_iter().collect(),
                network_ids: nets.iter().map(|n| n.id.clone()).collect(),
            }
        })
        .collect()
}

pub fn build_band_statistics(
    networks: &[WifiNetwork],
    supports_6ghz: Option<bool>,
    now_ms: u64,
) -> WifiBandStatistics {
    let observed: Vec<&WifiNetwork> = networks.iter().filter(|n| n.currently_observed).collect();
    let total = observed.len();
    let unknown_band_count = observed.iter().filter(|n| n.band == WifiBand::Unknown).count();

    let mut bands = Vec::new();
    for band in [WifiBand::Band24Ghz, WifiBand::Band5Ghz, WifiBand::Band6Ghz] {
        let matching: Vec<&&WifiNetwork> = observed.iter().filter(|n| n.band == band).collect();
        let count = matching.len();
        let share = if total > 0 {
            ((count as f32 / total as f32) * 1000.0).round() / 10.0
        } else {
            0.0
        };

        let sigs: Vec<f32> = matching
            .iter()
            .filter_map(|n| n.signal_percent.map(|s| s as f32))
            .collect();
        let avg_sig = if !sigs.is_empty() {
            Some(((sigs.iter().sum::<f32>() / sigs.len() as f32) * 10.0).round() / 10.0)
        } else {
            None
        };

        let rssis: Vec<f32> = matching
            .iter()
            .filter_map(|n| n.rssi_dbm.map(|r| r as f32))
            .collect();
        let avg_rssi = if !rssis.is_empty() {
            Some(((rssis.iter().sum::<f32>() / rssis.len() as f32) * 10.0).round() / 10.0)
        } else {
            None
        };

        let strongest = matching.iter().max_by_key(|n| {
            (
                n.rssi_dbm.unwrap_or(-200),
                n.signal_percent.map(|s| s as i32).unwrap_or(-1),
            )
        });

        let channels: BTreeSet<u16> = matching.iter().filter_map(|n| n.channel).collect();

        bands.push(WifiBandSummary {
            band,
            band_label: band.label().to_string(),
            ap_count: count,
            share_percent: share,
            average_signal_percent: avg_sig,
            average_rssi_dbm: avg_rssi,
            strongest_ap_ssid: strongest.map(|s| s.ssid.clone()),
            strongest_ap_bssid: strongest.and_then(|s| s.bssid.clone()),
            strongest_ap_signal_percent: strongest.and_then(|s| s.signal_percent),
            strongest_ap_rssi_dbm: strongest.and_then(|s| s.rssi_dbm),
            channels_observed: channels.into_iter().collect(),
        });
    }

    WifiBandStatistics {
        bands,
        total_networks: total,
        unknown_band_count,
        supports_6ghz,
        note: "Band classification is derived strictly from operating center frequency (MHz) reported by the OS wireless driver, never inferred from SSID names.".to_string(),
        timestamp_ms: now_ms,
    }
}
