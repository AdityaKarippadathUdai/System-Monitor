use std::process::Command;

pub fn probe_icmp(target_ip: &str, timeout_ms: u64) -> Option<f32> {
    if !is_valid_ip_literal(target_ip) {
        return None;
    }

    let mut cmd = Command::new("ping");
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let wait_ms = timeout_ms.clamp(200, 3000).to_string();
        cmd.creation_flags(0x08000000);
        cmd.args(["-n", "1", "-w", &wait_ms, target_ip]);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let wait_secs = ((timeout_ms + 999) / 1000).clamp(1, 3).to_string();
        cmd.args(["-c", "1", "-W", &wait_secs, target_ip]);
    }

    let output = cmd.output().ok()?;
    if !output.status.success() {
        return None;
    }

    parse_ping_rtt_ms(&String::from_utf8_lossy(&output.stdout))
}

pub fn parse_ping_rtt_ms(stdout: &str) -> Option<f32> {
    for token in stdout.split_whitespace() {
        let lower = token.to_lowercase();
        if let Some(val) = lower.strip_prefix("time=") {
            let num_str = val.trim_end_matches("ms");
            if let Ok(ms) = num_str.parse::<f32>() {
                if ms.is_finite() && ms >= 0.0 {
                    return Some((ms * 100.0).round() / 100.0);
                }
            }
        } else if lower.starts_with("time<1ms") {
            return Some(0.5);
        }
    }
    Some(1.0)
}

fn is_valid_ip_literal(raw: &str) -> bool {
    raw.parse::<std::net::IpAddr>().is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_linux_and_windows_ping_rtt() {
        let linux_out = "64 bytes from 192.168.1.1: icmp_seq=1 ttl=64 time=1.84 ms";
        assert_eq!(parse_ping_rtt_ms(linux_out), Some(1.84));

        let win_out = "Reply from 192.168.1.1: bytes=32 time<1ms TTL=64";
        assert_eq!(parse_ping_rtt_ms(win_out), Some(0.5));
    }
}
