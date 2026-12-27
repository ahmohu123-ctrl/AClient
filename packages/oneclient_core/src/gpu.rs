//! What this machine's graphics card can be asked to do.
//!
//! Sodium, and the mods that sit in the render path with it, officially support OpenGL 4.5:
//! Intel HD 500 (Skylake) and newer, NVIDIA 400 and newer, AMD HD 7000 and newer. A card
//! below that line does not fail politely - the game dies at startup with a native context
//! error, which is the worst possible first launch.
//!
//! So the launcher reads the display adapter before it picks a set of mods. On Windows the
//! adapter name and driver version come from the display class in the registry, which is
//! there whether or not the launcher's own window is on screen. When the card cannot be
//! read at all the answer is [`Renderer::Unknown`], and the caller installs the safe set:
//! a detection that guesses wrong is worse than one that admits it does not know.

/// Whether the fast renderer may be installed on this machine.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Renderer {
    /// The card is at or above the line the renderer supports.
    Supported,
    /// The card is below it, or its driver is too old for it.
    Unsupported,
    /// Nothing could be read. Treat as unsupported: the safe set, and say so.
    Unknown,
}

impl Renderer {
    pub fn allows_renderer_mods(self) -> bool {
        matches!(self, Self::Supported)
    }
}

/// What was found, and the sentence that explains it.
#[derive(Debug, Clone)]
pub struct Graphics {
    pub adapter: Option<String>,
    pub driver: Option<String>,
    pub renderer: Renderer,
    pub reason: &'static str,
}

impl Graphics {
    fn unknown(reason: &'static str) -> Self {
        Self {
            adapter: None,
            driver: None,
            renderer: Renderer::Unknown,
            reason,
        }
    }
}

/// The answer, read once. Reading the registry on every redraw of a screen that updates as
/// the first run provisions would be a read per frame for a fact that does not change while
/// the launcher is open. Settings has a button that calls [`refresh`] when a driver has
/// been updated.
pub fn detect_cached() -> Graphics {
    use std::sync::{OnceLock, RwLock};
    static CACHE: OnceLock<RwLock<Option<Graphics>>> = OnceLock::new();
    let lock = CACHE.get_or_init(|| RwLock::new(None));
    if let Ok(read) = lock.read()
        && let Some(found) = read.as_ref()
    {
        return found.clone();
    }
    let found = detect();
    if let Ok(mut write) = lock.write() {
        *write = Some(found.clone());
    }
    found
}

/// Read the card again, for the button that follows a driver update.
pub fn refresh() -> Graphics {
    use std::sync::{OnceLock, RwLock};
    static CACHE: OnceLock<RwLock<Option<Graphics>>> = OnceLock::new();
    let lock = CACHE.get_or_init(|| RwLock::new(None));
    let found = detect();
    if let Ok(mut write) = lock.write() {
        *write = Some(found.clone());
    }
    found
}

#[cfg(windows)]
pub use windows_impl::detect;

#[cfg(not(windows))]
pub fn detect() -> Graphics {
    Graphics::unknown("this launcher can only read a graphics card on Windows")
}

#[cfg(windows)]
mod windows_impl {
    use super::{Graphics, Renderer};
    use std::ffi::c_void;
    use windows_sys::Win32::Foundation::ERROR_SUCCESS;
    use windows_sys::Win32::System::Registry::{
        HKEY, HKEY_LOCAL_MACHINE, KEY_READ, REG_SZ, REG_VALUE_TYPE, RegCloseKey, RegEnumKeyExW,
        RegOpenKeyExW, RegQueryValueExW,
    };

    /// Every display adapter the machine has, as (name, driver version).
    fn adapters() -> Vec<(String, String)> {
        let mut found = Vec::new();
        let Some(root) = open_display_class() else {
            return found;
        };
        for index in 0..16u32 {
            let Some(sub) = open_subkey(root, index) else {
                continue;
            };
            let name = read_string(sub, "DriverDesc");
            let driver = read_string(sub, "DriverVersion");
            unsafe { RegCloseKey(sub) };
            if let Some(name) = name {
                found.push((name, driver.unwrap_or_default()));
            }
        }
        unsafe { RegCloseKey(root) };
        found
    }

    fn open_display_class() -> Option<HKEY> {
        // {4d36e968-e325-11ce-bfc1-08002be10318} is the display adapter setup class.
        let path = to_wide(r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}");
        let mut key: HKEY = std::ptr::null_mut();
        let status = unsafe {
            RegOpenKeyExW(
                HKEY_LOCAL_MACHINE,
                path.as_ptr(),
                0,
                KEY_READ,
                &mut key,
            )
        };
        (status == ERROR_SUCCESS).then_some(key)
    }

    fn open_subkey(root: HKEY, index: u32) -> Option<HKEY> {
        let mut name = [0u16; 64];
        let mut len = name.len() as u32;
        let status = unsafe {
            RegEnumKeyExW(
                root,
                index,
                name.as_mut_ptr(),
                &mut len,
                std::ptr::null(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        if status != ERROR_SUCCESS {
            return None;
        }
        // Only the numbered instance keys hold an adapter; the class key's own values do not.
        if !name[..len as usize].iter().all(|c| matches!(*c, 0x30..=0x39)) {
            return None;
        }
        // The name the API wrote is not terminated, so it is copied into a wide string first.
        let sub = to_wide(&String::from_utf16_lossy(&name[..len as usize]));
        let mut key: HKEY = std::ptr::null_mut();
        let status = unsafe { RegOpenKeyExW(root, sub.as_ptr(), 0, KEY_READ, &mut key) };
        (status == ERROR_SUCCESS).then_some(key)
    }

    fn read_string(key: HKEY, value: &str) -> Option<String> {
        let name = to_wide(value);
        let mut kind: REG_VALUE_TYPE = 0;
        let mut size = 0u32;
        let status = unsafe {
            RegQueryValueExW(
                key,
                name.as_ptr(),
                std::ptr::null(),
                &mut kind,
                std::ptr::null_mut(),
                &mut size,
            )
        };
        if status != ERROR_SUCCESS || kind != REG_SZ || size == 0 {
            return None;
        }
        let mut buffer = vec![0u8; size as usize];
        let status = unsafe {
            RegQueryValueExW(
                key,
                name.as_ptr(),
                std::ptr::null(),
                &mut kind,
                buffer.as_mut_ptr(),
                &mut size,
            )
        };
        if status != ERROR_SUCCESS {
            return None;
        }
        let units: Vec<u16> = buffer
            .chunks_exact(2)
            .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
            .take_while(|unit| *unit != 0)
            .collect();
        Some(String::from_utf16_lossy(&units))
    }

    fn to_wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// Intel's Gen7 parts (Ivy Bridge, 2012) sit below Sodium's line whatever the driver does.
    fn old_intel(adapter: &str) -> bool {
        let name = adapter.to_ascii_lowercase();
        if !name.contains("intel") {
            return false;
        }
        // "hd graphics 4000", "hd graphics 2500", "hd graphics 3000", "hd graphics 2000",
        // "hd graphics" with no number is the 2010 Arrandale part.
        for model in ["2000", "2500", "3000", "4000"] {
            if name.contains(&format!("hd graphics {model}")) {
                return true;
            }
        }
        name.contains("gma ") || name.ends_with("hd graphics")
    }

    fn modern(adapter: &str) -> bool {
        let name = adapter.to_ascii_lowercase();
        name.contains("nvidia")
            || name.contains("geforce")
            || name.contains("radeon")
            || name.contains("amd ")
            || name.contains("arc ")
            || (name.contains("intel") && !old_intel(adapter))
    }

    pub fn detect() -> Graphics {
        let adapters = adapters();
        if adapters.is_empty() {
            return Graphics::unknown("no display adapter could be read");
        }
        // A machine with a discrete card and an integrated one should be judged on the best
        // of them: that is the one a game will pick.
        if let Some((name, driver)) = adapters.iter().find(|(name, _)| modern(name)) {
            return Graphics {
                adapter: Some(name.clone()),
                driver: Some(driver.clone()),
                renderer: Renderer::Supported,
                reason: "this graphics card is above the line the fast renderer supports",
            };
        }
        let (name, driver) = adapters[0].clone();
        Graphics {
            adapter: Some(name),
            driver: Some(driver),
            renderer: Renderer::Unsupported,
            reason: "this graphics card is below the line the fast renderer supports",
        }
    }

    #[allow(dead_code)]
    fn _assert_send(_: *mut c_void) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_never_gets_the_renderer() {
        assert!(!Renderer::Unknown.allows_renderer_mods());
    }

    #[test]
    fn only_supported_gets_the_renderer() {
        assert!(Renderer::Supported.allows_renderer_mods());
        assert!(!Renderer::Unsupported.allows_renderer_mods());
    }
}
