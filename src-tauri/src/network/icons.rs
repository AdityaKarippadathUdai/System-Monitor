use std::collections::HashMap;
use std::fs;
use std::path::Path;
#[cfg(target_os = "linux")]
use std::path::PathBuf;

const MAX_CACHE_ENTRIES: usize = 512;
const MAX_ICON_BYTES: usize = 262_144;

pub struct IconResolver {
    cache: HashMap<String, Option<String>>,
    #[cfg(target_os = "linux")]
    desktop_index: Option<HashMap<String, String>>,
}

impl IconResolver {
    pub fn new() -> Self {
        Self {
            cache: HashMap::new(),
            #[cfg(target_os = "linux")]
            desktop_index: None,
        }
    }

    pub fn resolve_icon(
        &mut self,
        application_key: &str,
        process_name: &str,
        executable_path: Option<&str>,
    ) -> Option<String> {
        if let Some(cached) = self.cache.get(application_key) {
            return cached.clone();
        }

        if self.cache.len() >= MAX_CACHE_ENTRIES {
            self.cache.clear();
        }

        let resolved = self.resolve_uncached(process_name, executable_path);
        self.cache
            .insert(application_key.to_string(), resolved.clone());
        resolved
    }

    fn resolve_uncached(
        &mut self,
        process_name: &str,
        executable_path: Option<&str>,
    ) -> Option<String> {
        #[cfg(target_os = "linux")]
        {
            self.resolve_linux_icon(process_name, executable_path)
        }
        #[cfg(target_os = "windows")]
        {
            let _ = process_name;
            executable_path.and_then(extract_windows_exe_icon)
        }
        #[cfg(not(any(target_os = "linux", target_os = "windows")))]
        {
            let _ = (process_name, executable_path);
            None
        }
    }

    #[cfg(target_os = "linux")]
    fn resolve_linux_icon(
        &mut self,
        process_name: &str,
        executable_path: Option<&str>,
    ) -> Option<String> {
        if self.desktop_index.is_none() {
            self.desktop_index = Some(build_linux_desktop_index());
        }

        let mut candidates: Vec<String> = Vec::new();
        if let Some(exe) = executable_path {
            if let Some(base) = Path::new(exe).file_name().and_then(|s| s.to_str()) {
                let lower = base.to_lowercase();
                if !lower.is_empty() {
                    candidates.push(lower);
                }
            }
        }
        let proc_clean = process_name.trim().to_lowercase();
        if !proc_clean.is_empty() && !candidates.contains(&proc_clean) {
            candidates.push(proc_clean.clone());
        }

        let index = self.desktop_index.as_ref()?;
        let mut icon_key: Option<String> = None;
        for cand in &candidates {
            if let Some(found) = index.get(cand) {
                icon_key = Some(found.clone());
                break;
            }
        }

        let icon_name = icon_key.unwrap_or(proc_clean);
        let icon_path = find_linux_icon_file(&icon_name)?;
        load_icon_data_url(&icon_path)
    }
}

#[cfg(target_os = "linux")]
fn build_linux_desktop_index() -> HashMap<String, String> {
    let mut map = HashMap::new();
    let mut dirs = vec![
        PathBuf::from("/usr/share/applications"),
        PathBuf::from("/usr/local/share/applications"),
        PathBuf::from("/var/lib/flatpak/exports/share/applications"),
        PathBuf::from("/var/lib/snapd/desktop/applications"),
    ];
    if let Some(home) = std::env::var_os("HOME") {
        let h = PathBuf::from(home);
        dirs.push(h.join(".local/share/applications"));
        dirs.push(h.join(".local/share/flatpak/exports/share/applications"));
    }

    for dir in dirs {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("desktop") {
                continue;
            }
            let Ok(content) = fs::read_to_string(&path) else {
                continue;
            };
            let mut in_desktop_entry = false;
            let mut icon: Option<String> = None;
            let mut exec_bin: Option<String> = None;
            let mut wm_class: Option<String> = None;
            let mut name: Option<String> = None;

            for line in content.lines() {
                let t = line.trim();
                if t.starts_with('[') {
                    in_desktop_entry = t == "[Desktop Entry]";
                    continue;
                }
                if !in_desktop_entry || t.is_empty() || t.starts_with('#') {
                    continue;
                }
                if let Some((k, v)) = t.split_once('=') {
                    let val = v.trim();
                    match k.trim() {
                        "Icon" if icon.is_none() && !val.is_empty() => icon = Some(val.to_string()),
                        "Exec" if exec_bin.is_none() && !val.is_empty() => {
                            let first = val
                                .split_whitespace()
                                .find(|tok| !tok.contains('=') && *tok != "env")
                                .unwrap_or("");
                            let cleaned = first.trim_matches('"').trim_matches('\'');
                            if let Some(base) = Path::new(cleaned).file_name().and_then(|s| s.to_str()) {
                                if !base.is_empty() {
                                    exec_bin = Some(base.to_lowercase());
                                }
                            }
                        }
                        "StartupWMClass" if wm_class.is_none() && !val.is_empty() => {
                            wm_class = Some(val.to_lowercase());
                        }
                        "Name" if name.is_none() && !val.is_empty() => {
                            name = Some(val.to_lowercase());
                        }
                        _ => {}
                    }
                }
            }

            if let Some(icon_val) = icon {
                if let Some(bin) = exec_bin {
                    map.entry(bin).or_insert_with(|| icon_val.clone());
                }
                if let Some(wm) = wm_class {
                    map.entry(wm).or_insert_with(|| icon_val.clone());
                }
                if let Some(nm) = name {
                    map.entry(nm).or_insert_with(|| icon_val.clone());
                }
            }
        }
    }

    map
}

#[cfg(target_os = "linux")]
fn find_linux_icon_file(icon_name: &str) -> Option<PathBuf> {
    if icon_name.is_empty() {
        return None;
    }
    let direct = Path::new(icon_name);
    if direct.is_absolute() && direct.is_file() {
        return Some(direct.to_path_buf());
    }

    let mut roots = vec![
        PathBuf::from("/usr/share/icons/hicolor"),
        PathBuf::from("/usr/share/icons/Adwaita"),
        PathBuf::from("/usr/share/icons/breeze/apps"),
        PathBuf::from("/usr/share/pixmaps"),
    ];
    if let Some(home) = std::env::var_os("HOME") {
        roots.insert(0, PathBuf::from(home).join(".local/share/icons/hicolor"));
    }

    let sizes = ["scalable/apps", "128x128/apps", "64x64/apps", "48x48/apps", "32x32/apps", "256x256/apps"];
    let exts = ["svg", "png"];

    for root in &roots {
        if root.ends_with("pixmaps") {
            for ext in exts {
                let candidate = root.join(format!("{}.{}", icon_name, ext));
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
            continue;
        }

        for size_dir in sizes {
            for ext in exts {
                let candidate = root.join(size_dir).join(format!("{}.{}", icon_name, ext));
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }

    None
}

#[cfg(target_os = "linux")]
fn load_icon_data_url(path: &Path) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() == 0 || meta.len() > MAX_ICON_BYTES as u64 {
        return None;
    }
    let ext = path.extension().and_then(|e| e.to_str())?.to_lowercase();
    let bytes = fs::read(path).ok()?;
    match ext.as_str() {
        "png" => Some(format!("data:image/png;base64,{}", base64_encode(&bytes))),
        "ico" => Some(format!("data:image/x-icon;base64,{}", base64_encode(&bytes))),
        "svg" => {
            let text = String::from_utf8_lossy(&bytes);
            if text.to_lowercase().contains("<script") {
                return None;
            }
            Some(format!("data:image/svg+xml;base64,{}", base64_encode(&bytes)))
        }
        _ => None,
    }
}

#[cfg(target_os = "windows")]
fn extract_windows_exe_icon(exe_path: &str) -> Option<String> {
    let path = Path::new(exe_path);
    if !path.is_file() {
        return None;
    }
    // Limit file read carefully using metadata before reading; read PE headers incrementally or bounded
    let data = fs::read(path).ok()?;
    if data.len() < 128 || &data[0..2] != b"MZ" {
        return None;
    }

    let e_lfanew = u32::from_le_bytes(data.get(0x3C..0x40)?.try_into().ok()?) as usize;
    if data.get(e_lfanew..e_lfanew + 4)? != b"PE\0\0" {
        return None;
    }

    let coff_off = e_lfanew + 4;
    let num_sections = u16::from_le_bytes(data.get(coff_off + 2..coff_off + 4)?.try_into().ok()?) as usize;
    let opt_size = u16::from_le_bytes(data.get(coff_off + 16..coff_off + 18)?.try_into().ok()?) as usize;
    let opt_off = coff_off + 20;
    let magic = u16::from_le_bytes(data.get(opt_off..opt_off + 2)?.try_into().ok()?);

    let data_dir_off = match magic {
        0x10B => opt_off + 96,  // PE32
        0x20B => opt_off + 112, // PE32+
        _ => return None,
    };

    // Resource table is data directory index 2 (offset + 16)
    let rsrc_rva = u32::from_le_bytes(data.get(data_dir_off + 16..data_dir_off + 20)?.try_into().ok()?);
    let rsrc_size = u32::from_le_bytes(data.get(data_dir_off + 20..data_dir_off + 24)?.try_into().ok()?);
    if rsrc_rva == 0 || rsrc_size == 0 {
        return None;
    }

    let sec_table_off = opt_off + opt_size;
    let mut sections: Vec<(u32, u32, u32)> = Vec::with_capacity(num_sections);
    for i in 0..num_sections {
        let s = sec_table_off + i * 40;
        let virt_size = u32::from_le_bytes(data.get(s + 8..s + 12)?.try_into().ok()?);
        let virt_addr = u32::from_le_bytes(data.get(s + 12..s + 16)?.try_into().ok()?);
        let raw_size = u32::from_le_bytes(data.get(s + 16..s + 20)?.try_into().ok()?);
        let raw_ptr = u32::from_le_bytes(data.get(s + 20..s + 24)?.try_into().ok()?);
        let span = virt_size.max(raw_size);
        sections.push((virt_addr, span, raw_ptr));
    }

    let rva_to_off = |rva: u32| -> Option<usize> {
        for &(va, span, raw_ptr) in &sections {
            if rva >= va && rva < va.saturating_add(span) {
                return Some((raw_ptr + (rva - va)) as usize);
            }
        }
        None
    };

    let rsrc_base = rva_to_off(rsrc_rva)?;

    let read_dir_entries = |dir_off: usize| -> Option<Vec<(u32, bool, usize)>> {
        let named = u16::from_le_bytes(data.get(dir_off + 12..dir_off + 14)?.try_into().ok()?) as usize;
        let id_cnt = u16::from_le_bytes(data.get(dir_off + 14..dir_off + 16)?.try_into().ok()?) as usize;
        let total = named.saturating_add(id_cnt).min(512);
        let mut out = Vec::with_capacity(total);
        for idx in 0..total {
            let e_off = dir_off + 16 + idx * 8;
            let name_or_id = u32::from_le_bytes(data.get(e_off..e_off + 4)?.try_into().ok()?);
            let offset_val = u32::from_le_bytes(data.get(e_off + 4..e_off + 8)?.try_into().ok()?);
            let is_subdir = (offset_val & 0x8000_0000) != 0;
            let target = rsrc_base + (offset_val & 0x7FFF_FFFF) as usize;
            out.push((name_or_id, is_subdir, target));
        }
        Some(out)
    };

    let read_data_entry = |entry_off: usize| -> Option<&[u8]> {
        let data_rva = u32::from_le_bytes(data.get(entry_off..entry_off + 4)?.try_into().ok()?);
        let size = u32::from_le_bytes(data.get(entry_off + 4..entry_off + 8)?.try_into().ok()?) as usize;
        if size == 0 || size > MAX_ICON_BYTES {
            return None;
        }
        let off = rva_to_off(data_rva)?;
        data.get(off..off + size)
    };

    let root_entries = read_dir_entries(rsrc_base)?;
    let rt_icon_dir = root_entries.iter().find(|e| e.0 == 3 && e.1)?.2;
    let rt_group_dir = root_entries.iter().find(|e| e.0 == 14 && e.1)?.2;

    // Grab first group icon
    let group_names = read_dir_entries(rt_group_dir)?;
    let first_group_sub = group_names.first().filter(|e| e.1)?.2;
    let group_langs = read_dir_entries(first_group_sub)?;
    let group_data_entry = group_langs.first().filter(|e| !e.1)?.2;
    let group_bytes = read_data_entry(group_data_entry)?;
    if group_bytes.len() < 6 {
        return None;
    }

    let icon_count = u16::from_le_bytes(group_bytes.get(4..6)?.try_into().ok()?) as usize;
    if icon_count == 0 {
        return None;
    }

    // Pick best icon entry (prefer 32..=64 px, highest bit count)
    let mut best_id: Option<u16> = None;
    let mut best_score: u32 = 0;
    let mut best_meta: (u8, u8, u16, u16) = (32, 32, 1, 32);

    for i in 0..icon_count.min(32) {
        let off = 6 + i * 14;
        if off + 14 > group_bytes.len() {
            break;
        }
        let w = group_bytes[off];
        let h = group_bytes[off + 1];
        let planes = u16::from_le_bytes([group_bytes[off + 4], group_bytes[off + 5]]);
        let bpp = u16::from_le_bytes([group_bytes[off + 6], group_bytes[off + 7]]);
        let icon_id = u16::from_le_bytes([group_bytes[off + 12], group_bytes[off + 13]]);
        let px = if w == 0 { 256u32 } else { w as u32 };
        let size_score = if px == 48 || px == 64 { 100 } else if px == 32 { 80 } else if px == 256 { 60 } else { px };
        let score = size_score * 100 + (bpp as u32);
        if best_id.is_none() || score > best_score {
            best_score = score;
            best_id = Some(icon_id);
            best_meta = (w, h, planes.max(1), bpp.max(32));
        }
    }

    let target_icon_id = best_id? as u32;
    let icon_ids = read_dir_entries(rt_icon_dir)?;
    let icon_sub = icon_ids
        .iter()
        .find(|e| e.0 == target_icon_id && e.1)
        .or_else(|| icon_ids.first().filter(|e| e.1))?
        .2;
    let icon_langs = read_dir_entries(icon_sub)?;
    let icon_data_entry = icon_langs.first().filter(|e| !e.1)?.2;
    let raw_icon = read_data_entry(icon_data_entry)?;

    if raw_icon.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some(format!("data:image/png;base64,{}", base64_encode(raw_icon)));
    }

    // Wrap raw DIB in a standard 22-byte .ico container
    let (w, h, planes, bpp) = best_meta;
    let size_u32 = raw_icon.len() as u32;
    let mut ico = Vec::with_capacity(22 + raw_icon.len());
    ico.extend_from_slice(&0u16.to_le_bytes()); // reserved
    ico.extend_from_slice(&1u16.to_le_bytes()); // type = ICO
    ico.extend_from_slice(&1u16.to_le_bytes()); // count = 1
    ico.push(w);
    ico.push(h);
    ico.push(0); // color count
    ico.push(0); // reserved
    ico.extend_from_slice(&planes.to_le_bytes());
    ico.extend_from_slice(&bpp.to_le_bytes());
    ico.extend_from_slice(&size_u32.to_le_bytes());
    ico.extend_from_slice(&22u32.to_le_bytes()); // offset of image data
    ico.extend_from_slice(raw_icon);

    Some(format!("data:image/x-icon;base64,{}", base64_encode(&ico)))
}

fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3F) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3F) as usize] as char
        } else {
            '='
        });
    }
    out
}
