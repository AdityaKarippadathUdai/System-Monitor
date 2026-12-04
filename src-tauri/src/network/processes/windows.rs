use sysinfo::Process;

#[derive(Debug, Clone)]
pub struct WindowsProcessExtra {
    pub ppid: Option<u32>,
    pub start_time_secs: Option<u64>,
}

pub fn read_windows_process_extra(_pid: u32, proc_ref: &Process) -> WindowsProcessExtra {
    WindowsProcessExtra {
        ppid: proc_ref.parent().map(|p| p.as_u32()),
        start_time_secs: Some(proc_ref.start_time()).filter(|&t| t > 0),
    }
}
