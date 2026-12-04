use std::fs;
use sysinfo::Process;

#[derive(Debug, Clone)]
pub struct LinuxProcessExtra {
    pub ppid: Option<u32>,
    pub start_time_secs: Option<u64>,
}

pub fn read_linux_process_extra(pid: u32, proc_ref: &Process) -> LinuxProcessExtra {
    let mut ppid = proc_ref.parent().map(|p| p.as_u32());
    let mut start_time_secs = Some(proc_ref.start_time()).filter(|&t| t > 0);

    if let Ok(stat) = fs::read_to_string(format!("/proc/{}/stat", pid)) {
        if let Some(rparen) = stat.rfind(')') {
            let after = stat[rparen + 1..].trim_start();
            let fields: Vec<&str> = after.split_whitespace().collect();
            // After ')': [0]=state, [1]=ppid, ..., [19]=starttime (field 22 of /proc/pid/stat)
            if ppid.is_none() {
                if let Some(p) = fields.get(1).and_then(|s| s.parse::<u32>().ok()) {
                    ppid = Some(p);
                }
            }
            if start_time_secs.is_none() {
                if let Some(ticks) = fields.get(19).and_then(|s| s.parse::<u64>().ok()) {
                    let clk_tck = unsafe { libc::sysconf(libc::_SC_CLK_TCK) }.max(1) as u64;
                    let btime = read_linux_boot_time().unwrap_or(0);
                    if btime > 0 {
                        start_time_secs = Some(btime.saturating_add(ticks / clk_tck));
                    }
                }
            }
        }
    }

    LinuxProcessExtra {
        ppid,
        start_time_secs,
    }
}

fn read_linux_boot_time() -> Option<u64> {
    let stat = fs::read_to_string("/proc/stat").ok()?;
    for line in stat.lines() {
        if let Some(rest) = line.strip_prefix("btime ") {
            return rest.trim().parse::<u64>().ok();
        }
    }
    None
}
