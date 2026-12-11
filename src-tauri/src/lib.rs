use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex, MutexGuard,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{
    image::Image,
    menu::{Menu, MenuBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::Color,
    AppHandle, Emitter, Manager, PhysicalPosition, RunEvent, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, Window, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_notification::NotificationExt;

const MAIN_LABEL: &str = "main";
const TRAY_ID: &str = "main";
const STORAGE_ERROR: &str = "저장 데이터를 읽지 못했습니다. 기존 파일은 그대로 보존했습니다.";

#[derive(Clone, Copy, PartialEq, Eq)]
enum ShortcutAction {
    ToggleMain,
    QuickMemo,
}

struct Inner {
    state: Value,
    snapshots: HashMap<String, HashSet<String>>,
    editors: HashMap<String, String>,
    editor_labels: HashMap<String, String>,
    registered_shortcuts: Vec<(Shortcut, ShortcutAction)>,
    bounds_generations: HashMap<String, u64>,
    bounds_threads: HashSet<String>,
    bounds_cancelled: HashSet<String>,
    tray_available: bool,
    quitting: bool,
}

struct AppState {
    inner: Mutex<Inner>,
    persist_lock: Mutex<()>,
    settings_lock: Arc<Mutex<()>>,
    window_create_lock: Arc<Mutex<()>>,
    data_file: PathBuf,
    log_file: PathBuf,
}

impl AppState {
    fn lock_inner(&self) -> MutexGuard<'_, Inner> {
        self.inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn lock_persist(&self) -> MutexGuard<'_, ()> {
        self.persist_lock
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn log(&self, message: &str) {
        append_log(&self.log_file, message);
    }
}

fn append_log(path: &Path, message: &str) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(file, "{} {}", iso8601_utc_now(), message);
    }
}

fn iso8601_utc_now() -> String {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or(0);
    let days = seconds.div_euclid(86_400);
    let day_seconds = seconds.rem_euclid(86_400);
    let hour = day_seconds / 3_600;
    let minute = (day_seconds % 3_600) / 60;
    let second = day_seconds % 60;

    // Howard Hinnant's civil-from-days algorithm.
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let day_of_era = z.rem_euclid(146_097);
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let mut year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_prime = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * month_prime + 2) / 5 + 1;
    let month = if month_prime < 10 {
        month_prime + 3
    } else {
        month_prime - 9
    };
    if month <= 2 {
        year += 1;
    }

    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.000Z")
}

fn defaults() -> Value {
    json!({
        "version": 2,
        "settings": {
            "satIcons": {
                "notes": "U10",
                "timer": "U4",
                "stopwatch": "U1",
                "pomodoro": "U8"
            },
            "fontScale": "medium",
            "reduceMotion": false,
            "shootingStars": true,
            "soundOn": true,
            "tray": true,
            "autostart": false,
            "alwaysOnTop": true,
            "lang": "ko",
            "hotkeys": {
                "quickMemo": "Control+Shift+Space",
                "toggle": "Control+Space"
            },
            "pomodoro": { "focus": 25, "break": 5 }
        },
        "folders": [],
        "notes": [],
        "todos": [],
        "ddays": [],
        "trash": [],
        "alarms": [{
            "id": "alarm1",
            "time": "09:00",
            "label": "기상",
            "enabled": false
        }],
        "pomodoroLog": {},
        "mainBounds": { "width": 340, "height": 340 }
    })
}

fn merge_object(defaults: &Value, raw: Option<&Value>) -> Value {
    let mut merged = defaults.as_object().cloned().unwrap_or_default();
    if let Some(raw_object) = raw.and_then(Value::as_object) {
        for (key, value) in raw_object {
            merged.insert(key.clone(), value.clone());
        }
    }
    Value::Object(merged)
}

fn merge_state(raw: &Value) -> Value {
    let defaults = defaults();
    let Some(raw_object) = raw.as_object() else {
        return defaults;
    };

    let mut merged = defaults.as_object().cloned().unwrap_or_default();
    for (key, value) in raw_object {
        merged.insert(key.clone(), value.clone());
    }
    merged.insert("version".to_string(), json!(2));

    let default_settings = defaults
        .get("settings")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let raw_settings = raw_object.get("settings");
    let mut settings = merge_object(&default_settings, raw_settings)
        .as_object()
        .cloned()
        .unwrap_or_default();
    for nested in ["satIcons", "hotkeys", "pomodoro"] {
        let nested_defaults = default_settings
            .get(nested)
            .cloned()
            .unwrap_or_else(|| json!({}));
        let nested_raw = raw_settings.and_then(|value| value.get(nested));
        settings.insert(
            nested.to_string(),
            merge_object(&nested_defaults, nested_raw),
        );
    }
    merged.insert("settings".to_string(), Value::Object(settings));

    for key in ["folders", "todos", "ddays", "trash"] {
        let value = raw_object
            .get(key)
            .filter(|value| value.is_array())
            .cloned()
            .unwrap_or_else(|| json!([]));
        merged.insert(key.to_string(), value);
    }

    let notes = raw_object
        .get("notes")
        .and_then(Value::as_array)
        .map(|notes| {
            notes
                .iter()
                .map(|note| {
                    if let Some(note_object) = note.as_object() {
                        let mut note = note_object.clone();
                        note.entry("pinned".to_string()).or_insert(json!(false));
                        note.entry("updatedAt".to_string()).or_insert(json!(0));
                        Value::Object(note)
                    } else {
                        note.clone()
                    }
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    merged.insert("notes".to_string(), Value::Array(notes));

    let alarms = raw_object
        .get("alarms")
        .filter(|value| value.as_array().is_some_and(|items| !items.is_empty()))
        .cloned()
        .unwrap_or_else(|| defaults["alarms"].clone());
    merged.insert("alarms".to_string(), alarms);

    let pomodoro_log = raw_object
        .get("pomodoroLog")
        .filter(|value| value.is_object())
        .cloned()
        .unwrap_or_else(|| json!({}));
    merged.insert("pomodoroLog".to_string(), pomodoro_log);

    let main_bounds = raw_object
        .get("mainBounds")
        .filter(|value| !value.is_null() && value.as_bool() != Some(false))
        .cloned()
        .unwrap_or_else(|| defaults["mainBounds"].clone());
    merged.insert("mainBounds".to_string(), main_bounds);

    Value::Object(merged)
}

fn setting<'a>(state: &'a Value, key: &str) -> Option<&'a Value> {
    state.get("settings").and_then(|settings| settings.get(key))
}

fn setting_bool(state: &Value, key: &str, fallback: bool) -> bool {
    setting(state, key)
        .and_then(Value::as_bool)
        .unwrap_or(fallback)
}

fn setting_string<'a>(state: &'a Value, key: &str) -> Option<&'a str> {
    setting(state, key).and_then(Value::as_str)
}

fn hotkey_string(state: &Value, key: &str) -> Option<String> {
    state
        .get("settings")
        .and_then(|settings| settings.get("hotkeys"))
        .and_then(|hotkeys| hotkeys.get(key))
        .and_then(Value::as_str)
        .map(ToOwned::to_owned)
}

fn data_file_path(app: &AppHandle) -> PathBuf {
    #[cfg(windows)]
    {
        if let Some(app_data) = std::env::var_os("APPDATA") {
            if !app_data.is_empty() {
                return PathBuf::from(app_data)
                    .join("orbit-life")
                    .join("orbit-data.json");
            }
        }
    }

    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("orbit-life"))
        .join("orbit-data.json")
}

fn load_state(data_file: &Path, log_file: &Path) -> Value {
    match fs::read_to_string(data_file) {
        Ok(contents) => match serde_json::from_str::<Value>(&contents) {
            Ok(raw) if raw.is_object() => merge_state(&raw),
            Ok(_) => {
                append_log(
                    log_file,
                    "data load failed; keeping original file untouched: root is not an object",
                );
                let mut state = defaults();
                state["storageError"] = json!(STORAGE_ERROR);
                state
            }
            Err(error) => {
                append_log(
                    log_file,
                    &format!("data load failed; keeping original file untouched: {error}"),
                );
                let mut state = defaults();
                state["storageError"] = json!(STORAGE_ERROR);
                state
            }
        },
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => defaults(),
        Err(error) => {
            append_log(
                log_file,
                &format!("data load failed; keeping original file untouched: {error}"),
            );
            let mut state = defaults();
            state["storageError"] = json!(STORAGE_ERROR);
            state
        }
    }
}

fn backup_path(data_file: &Path, index: u8) -> PathBuf {
    let mut path = data_file.as_os_str().to_owned();
    path.push(format!(".bak{index}"));
    PathBuf::from(path)
}

fn rotate_backups(data_file: &Path) -> std::io::Result<()> {
    if !data_file.exists() {
        return Ok(());
    }
    let bak1 = backup_path(data_file, 1);
    let bak2 = backup_path(data_file, 2);
    let bak3 = backup_path(data_file, 3);
    if bak2.exists() {
        if bak3.exists() {
            fs::remove_file(&bak3)?;
        }
        fs::rename(&bak2, &bak3)?;
    }
    if bak1.exists() {
        if bak2.exists() {
            fs::remove_file(&bak2)?;
        }
        fs::rename(&bak1, &bak2)?;
    }
    fs::copy(data_file, bak1)?;
    Ok(())
}

fn persist_state(app_state: &AppState, state: &Value) -> Result<(), String> {
    if state.get("storageError").is_some() {
        return Ok(());
    }

    let result = (|| -> std::io::Result<()> {
        if let Some(parent) = app_state.data_file.parent() {
            fs::create_dir_all(parent)?;
        }
        if let Err(error) = rotate_backups(&app_state.data_file) {
            app_state.log(&format!("backup rotate failed: {error}"));
        }

        let mut temporary = app_state.data_file.as_os_str().to_owned();
        temporary.push(".tmp");
        let temporary = PathBuf::from(temporary);
        let contents = serde_json::to_string_pretty(state)
            .map_err(|error| std::io::Error::new(std::io::ErrorKind::InvalidData, error))?;
        {
            let mut file = fs::File::create(&temporary)?;
            file.write_all(contents.as_bytes())?;
            file.sync_all()?;
        }
        if let Err(error) = fs::rename(&temporary, &app_state.data_file) {
            let _ = fs::remove_file(&temporary);
            return Err(error);
        }
        Ok(())
    })();

    if let Err(error) = result {
        app_state.log(&format!("save failed: {error}"));
        return Err(error.to_string());
    }
    Ok(())
}

fn persist_current(app_state: &AppState) -> Result<(), String> {
    let _persist_guard = app_state.lock_persist();
    let state = app_state.lock_inner().state.clone();
    persist_state(app_state, &state)
}

#[derive(Clone, Copy, Debug)]
struct Bounds {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    physical_x: i32,
    physical_y: i32,
    scale: f64,
}

fn number(value: Option<&Value>) -> Option<f64> {
    value
        .and_then(Value::as_f64)
        .filter(|value| value.is_finite())
}

fn safe_bounds(
    app: &AppHandle,
    requested: Option<&Value>,
    fallback_width: f64,
    fallback_height: f64,
    min_width: f64,
    min_height: f64,
) -> Bounds {
    let requested_x = requested.and_then(|value| number(value.get("x")));
    let requested_y = requested.and_then(|value| number(value.get("y")));
    let requested_width = requested
        .and_then(|value| number(value.get("width")))
        .unwrap_or(fallback_width);
    let requested_height = requested
        .and_then(|value| number(value.get("height")))
        .unwrap_or(fallback_height);

    let monitors = app.available_monitors().unwrap_or_default();
    let work_areas = monitors
        .iter()
        .map(|monitor| {
            let scale = monitor.scale_factor().max(0.1);
            let area = monitor.work_area();
            Bounds {
                x: area.position.x as f64 / scale,
                y: area.position.y as f64 / scale,
                width: area.size.width as f64 / scale,
                height: area.size.height as f64 / scale,
                physical_x: area.position.x,
                physical_y: area.position.y,
                scale,
            }
        })
        .collect::<Vec<_>>();

    let Some(work_area) = (if let (Some(x), Some(y)) = (requested_x, requested_y) {
        work_areas
            .iter()
            .copied()
            .find(|area| {
                x >= area.x && y >= area.y && x < area.x + area.width && y < area.y + area.height
            })
            .or_else(|| {
                work_areas.iter().copied().min_by(|a, b| {
                    let distance = |area: &Bounds| {
                        let center_x = area.x + area.width / 2.0;
                        let center_y = area.y + area.height / 2.0;
                        (center_x - x).powi(2) + (center_y - y).powi(2)
                    };
                    distance(a)
                        .partial_cmp(&distance(b))
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
            })
    } else {
        app.primary_monitor()
            .ok()
            .flatten()
            .map(|monitor| {
                let scale = monitor.scale_factor().max(0.1);
                let area = monitor.work_area();
                Bounds {
                    x: area.position.x as f64 / scale,
                    y: area.position.y as f64 / scale,
                    width: area.size.width as f64 / scale,
                    height: area.size.height as f64 / scale,
                    physical_x: area.position.x,
                    physical_y: area.position.y,
                    scale,
                }
            })
            .or_else(|| work_areas.first().copied())
    }) else {
        return Bounds {
            x: requested_x.unwrap_or(80.0),
            y: requested_y.unwrap_or(80.0),
            width: requested_width.max(min_width),
            height: requested_height.max(min_height),
            physical_x: requested_x.unwrap_or(80.0).round() as i32,
            physical_y: requested_y.unwrap_or(80.0).round() as i32,
            scale: 1.0,
        };
    };

    let width = requested_width
        .max(min_width)
        .min(work_area.width.max(min_width));
    let height = requested_height
        .max(min_height)
        .min(work_area.height.max(min_height));
    let x = requested_x.unwrap_or(work_area.x + 80.0);
    let y = requested_y.unwrap_or(work_area.y + 80.0);
    let clamped_x = x
        .max(work_area.x)
        .min((work_area.x + work_area.width - width).max(work_area.x));
    let clamped_y = y
        .max(work_area.y)
        .min((work_area.y + work_area.height - height).max(work_area.y));
    Bounds {
        x: clamped_x,
        y: clamped_y,
        width,
        height,
        physical_x: work_area.physical_x
            + ((clamped_x - work_area.x) * work_area.scale).round() as i32,
        physical_y: work_area.physical_y
            + ((clamped_y - work_area.y) * work_area.scale).round() as i32,
        scale: work_area.scale,
    }
}

fn current_state(app: &AppHandle) -> Option<Value> {
    app.try_state::<AppState>()
        .map(|state| state.lock_inner().state.clone())
}

fn bounds_value(bounds: Bounds) -> Value {
    json!({
        "x": bounds.x.round(),
        "y": bounds.y.round(),
        "width": bounds.width.round(),
        "height": bounds.height.round()
    })
}

fn record_bounds_values(app: &AppHandle, label: &str, bounds: Bounds) {
    let Some(app_state) = app.try_state::<AppState>() else {
        return;
    };
    let label = label.to_string();

    let mut inner = app_state.lock_inner();
    if label == MAIN_LABEL {
        inner.state["mainBounds"] = json!({
            "x": bounds.x.round(),
            "y": bounds.y.round(),
            "width": 340,
            "height": 340
        });
    } else if let Some(note_id) = inner.editor_labels.get(&label).cloned() {
        if let Some(note) = inner
            .state
            .get_mut("notes")
            .and_then(Value::as_array_mut)
            .and_then(|notes| {
                notes
                    .iter_mut()
                    .find(|note| note.get("id").and_then(Value::as_str) == Some(&note_id))
            })
        {
            note["bounds"] = bounds_value(bounds);
        }
    }
}

fn record_window_bounds(app: &AppHandle, window: &Window) {
    let scale = window.scale_factor().unwrap_or(1.0).max(0.1);
    let (Ok(position), Ok(size)) = (window.outer_position(), window.outer_size()) else {
        return;
    };
    record_bounds_values(
        app,
        window.label(),
        Bounds {
            x: position.x as f64 / scale,
            y: position.y as f64 / scale,
            width: size.width as f64 / scale,
            height: size.height as f64 / scale,
            physical_x: position.x,
            physical_y: position.y,
            scale,
        },
    );
}

fn record_webview_bounds(app: &AppHandle, window: &WebviewWindow) {
    let scale = window.scale_factor().unwrap_or(1.0).max(0.1);
    let (Ok(position), Ok(size)) = (window.outer_position(), window.outer_size()) else {
        return;
    };
    record_bounds_values(
        app,
        window.label(),
        Bounds {
            x: position.x as f64 / scale,
            y: position.y as f64 / scale,
            width: size.width as f64 / scale,
            height: size.height as f64 / scale,
            physical_x: position.x,
            physical_y: position.y,
            scale,
        },
    );
}

fn schedule_bounds_persist(app: &AppHandle, label: &str) {
    let Some(app_state) = app.try_state::<AppState>() else {
        return;
    };
    let mut generation = {
        let mut inner = app_state.lock_inner();
        inner.bounds_cancelled.remove(label);
        let generation = {
            let generation = inner
                .bounds_generations
                .entry(label.to_string())
                .or_insert(0);
            *generation += 1;
            *generation
        };
        if !inner.bounds_threads.insert(label.to_string()) {
            return;
        }
        generation
    };
    let app = app.clone();
    let label = label.to_string();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(500));
        let Some(app_state) = app.try_state::<AppState>() else {
            return;
        };
        {
            let mut inner = app_state.lock_inner();
            if inner.bounds_cancelled.remove(&label) || inner.quitting {
                inner.bounds_threads.remove(&label);
                break;
            }
            let current = inner
                .bounds_generations
                .get(&label)
                .copied()
                .unwrap_or(generation);
            if current != generation {
                generation = current;
                continue;
            }
            inner.bounds_threads.remove(&label);
        }
        if let Some(window) = app.get_webview_window(&label) {
            record_webview_bounds(&app, &window);
            let _ = persist_current(&app_state);
        }
        break;
    });
}

fn cancel_bounds_persist(app: &AppHandle, label: &str) {
    if let Some(app_state) = app.try_state::<AppState>() {
        let mut inner = app_state.lock_inner();
        let generation = inner
            .bounds_generations
            .entry(label.to_string())
            .or_insert(0);
        *generation += 1;
        inner.bounds_cancelled.insert(label.to_string());
    }
}

fn create_main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    let create_lock = app
        .try_state::<AppState>()
        .map(|state| state.window_create_lock.clone());
    let _create_guard = create_lock
        .as_ref()
        .map(|lock| lock.lock().unwrap_or_else(|e| e.into_inner()));
    if let Some(window) = app.get_webview_window(MAIN_LABEL) {
        return Ok(window);
    }
    let state = current_state(app).unwrap_or_else(defaults);
    let bounds = safe_bounds(app, state.get("mainBounds"), 340.0, 340.0, 340.0, 340.0);
    let builder = WebviewWindowBuilder::new(app, MAIN_LABEL, WebviewUrl::App("index.html".into()))
        .title("Orbit Life")
        .inner_size(340.0, 340.0)
        .min_inner_size(340.0, 340.0)
        .max_inner_size(340.0, 340.0)
        .position(bounds.x, bounds.y)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .background_color(Color(0, 0, 0, 0))
        .always_on_top(setting_bool(&state, "alwaysOnTop", true))
        .visible(false);
    #[cfg(windows)]
    let builder = builder.additional_browser_args(
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection          --autoplay-policy=no-user-gesture-required          --disable-background-timer-throttling          --disable-backgrounding-occluded-windows          --disable-renderer-backgrounding",
    );
    let window = builder.build().map_err(|error| error.to_string())?;
    let _ = window.set_position(PhysicalPosition::new(bounds.physical_x, bounds.physical_y));
    let _ = window.show();
    let _ = window.set_focus();
    Ok(window)
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_LABEL) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    } else {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(error) = create_main_window(&app) {
                if let Some(state) = app.try_state::<AppState>() {
                    state.log(&format!("main window create failed: {error}"));
                }
            }
        });
    }
}

fn toggle_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_LABEL) {
        let visible = window.is_visible().unwrap_or(false);
        let minimized = window.is_minimized().unwrap_or(false);
        if visible && !minimized {
            let _ = window.hide();
            return;
        }
    }
    show_main(app);
}

fn percent_encode(value: &str) -> String {
    let mut encoded = String::new();
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                encoded.push(byte as char)
            }
            _ => encoded.push_str(&format!("%{byte:02X}")),
        }
    }
    encoded
}

fn editor_label(app: &AppHandle, note_id: &str) -> String {
    if let Some(state) = app.try_state::<AppState>() {
        let inner = state.lock_inner();
        if let Some(label) = inner.editors.get(note_id) {
            return label.clone();
        }
    }

    let hex = note_id
        .bytes()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    let base = if hex.len() <= 96 {
        format!("editor-{hex}")
    } else {
        // FNV-1a keeps very long imported IDs within a practical label length.
        let mut hash = 0xcbf29ce484222325_u64;
        for byte in note_id.bytes() {
            hash ^= byte as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
        format!("editor-{hash:016x}")
    };
    if let Some(state) = app.try_state::<AppState>() {
        let inner = state.lock_inner();
        if inner
            .editor_labels
            .get(&base)
            .is_none_or(|existing| existing == note_id)
        {
            return base;
        }
        for suffix in 2.. {
            let candidate = format!("{base}-{suffix}");
            if inner
                .editor_labels
                .get(&candidate)
                .is_none_or(|existing| existing == note_id)
            {
                return candidate;
            }
        }
    }
    base
}

fn create_editor_window(app: &AppHandle, note_id: &str) -> Result<(), String> {
    let create_lock = app
        .try_state::<AppState>()
        .map(|state| state.window_create_lock.clone());
    let _create_guard = create_lock
        .as_ref()
        .map(|lock| lock.lock().unwrap_or_else(|e| e.into_inner()));
    let label = editor_label(app, note_id);
    if let Some(window) = app.get_webview_window(&label) {
        if let Some(app_state) = app.try_state::<AppState>() {
            let mut inner = app_state.lock_inner();
            inner.editors.insert(note_id.to_string(), label.clone());
            inner
                .editor_labels
                .insert(label.clone(), note_id.to_string());
        }
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        return Ok(());
    }

    let state = current_state(app).unwrap_or_else(defaults);
    let Some(note) = state
        .get("notes")
        .and_then(Value::as_array)
        .and_then(|notes| {
            notes
                .iter()
                .find(|note| note.get("id").and_then(Value::as_str) == Some(note_id))
                .cloned()
        })
    else {
        return Ok(());
    };
    let bounds = safe_bounds(app, note.get("bounds"), 520.0, 440.0, 360.0, 300.0);
    let url = format!("index.html?editor={}", percent_encode(note_id));

    if let Some(app_state) = app.try_state::<AppState>() {
        let mut inner = app_state.lock_inner();
        inner.editors.insert(note_id.to_string(), label.clone());
        inner
            .editor_labels
            .insert(label.clone(), note_id.to_string());
    }

    let builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::App(url.into()))
        .title("Orbit Life")
        .inner_size(bounds.width, bounds.height)
        .min_inner_size(360.0, 300.0)
        .position(bounds.x, bounds.y)
        .decorations(false)
        .transparent(false)
        .background_color(Color(10, 10, 10, 255))
        .visible(false);
    #[cfg(windows)]
    let builder = builder.additional_browser_args(
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection          --autoplay-policy=no-user-gesture-required          --disable-background-timer-throttling          --disable-backgrounding-occluded-windows          --disable-renderer-backgrounding",
    );
    let window = match builder.build() {
        Ok(window) => window,
        Err(error) => {
            if let Some(app_state) = app.try_state::<AppState>() {
                let mut inner = app_state.lock_inner();
                inner.editors.remove(note_id);
                inner.editor_labels.remove(&label);
            }
            return Err(error.to_string());
        }
    };
    let _ = window.set_position(PhysicalPosition::new(bounds.physical_x, bounds.physical_y));
    let _ = window.show();
    let _ = window.set_focus();
    Ok(())
}

fn emit_data_changed(app: &AppHandle, state: &Value) {
    if let Some(window) = app.get_webview_window(MAIN_LABEL) {
        let _ = window.emit("data-changed", state.clone());
    }
}

fn tray_menu(app: &AppHandle, state: &Value) -> tauri::Result<Menu<tauri::Wry>> {
    let english = setting_string(state, "lang") == Some("en");
    MenuBuilder::new(app)
        .text("open", if english { "Open" } else { "열기" })
        .text(
            "quick-memo",
            if english {
                "Quick memo"
            } else {
                "빠른 메모"
            },
        )
        .separator()
        .text("quit", if english { "Quit" } else { "종료" })
        .build()
}

fn refresh_tray_menu(app: &AppHandle, state: &Value) {
    let app = app.clone();
    let state = state.clone();
    let _ = app.clone().run_on_main_thread(move || {
        if let Some(tray) = app.tray_by_id(TRAY_ID) {
            match tray_menu(&app, &state) {
                Ok(menu) => {
                    if let Err(error) = tray.set_menu(Some(menu)) {
                        if let Some(app_state) = app.try_state::<AppState>() {
                            app_state.log(&format!("tray menu refresh failed: {error}"));
                        }
                    }
                }
                Err(error) => {
                    if let Some(app_state) = app.try_state::<AppState>() {
                        app_state.log(&format!("tray menu build failed: {error}"));
                    }
                }
            }
        }
    });
}

fn create_tray(app: &AppHandle, state: &Value) -> Result<(), String> {
    let menu = tray_menu(app, state).map_err(|error| error.to_string())?;
    let icon = Image::from_bytes(include_bytes!("../icons/tray.png"))
        .map_err(|error| error.to_string())?;
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("Orbit Life")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "quick-memo" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = open_quick_memo_internal(&app) {
                        if let Some(state) = app.try_state::<AppState>() {
                            state.log(&format!("quick memo failed: {error}"));
                        }
                    }
                });
            }
            "quit" => quit_internal(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main(tray.app_handle());
            }
        })
        .build(app)
        .map_err(|error| error.to_string())?;
    if let Some(app_state) = app.try_state::<AppState>() {
        app_state.lock_inner().tray_available = true;
    }
    Ok(())
}

fn normalize_hotkey(value: &str) -> String {
    value
        .split('+')
        .map(|part| match part.trim().to_ascii_lowercase().as_str() {
            "return" => "Enter".to_string(),
            "up" => "ArrowUp".to_string(),
            "down" => "ArrowDown".to_string(),
            "left" => "ArrowLeft".to_string(),
            "right" => "ArrowRight".to_string(),
            "win" | "windows" => "Super".to_string(),
            "cmdorctrl" | "commandorcontrol" => "CommandOrControl".to_string(),
            "plus" => "Equal".to_string(),
            other if other.starts_with("num") && other.len() == 4 => {
                format!("Numpad{}", &other[3..])
            }
            _ => part.trim().to_string(),
        })
        .collect::<Vec<_>>()
        .join("+")
}

fn register_hotkeys(app: &AppHandle, state: &Value) {
    let Some(app_state) = app.try_state::<AppState>() else {
        return;
    };
    let manager = app.global_shortcut();
    if let Err(error) = manager.unregister_all() {
        app_state.log(&format!("hotkey unregister failed: {error}"));
    }
    app_state.lock_inner().registered_shortcuts.clear();

    let candidates = [
        (hotkey_string(state, "toggle"), ShortcutAction::ToggleMain),
        (hotkey_string(state, "quickMemo"), ShortcutAction::QuickMemo),
    ];
    let mut registered: Vec<(Shortcut, ShortcutAction)> = Vec::new();
    for (shortcut_text, action) in candidates {
        let Some(shortcut_text) = shortcut_text.filter(|value| !value.trim().is_empty()) else {
            continue;
        };
        let shortcut = match normalize_hotkey(&shortcut_text).parse::<Shortcut>() {
            Ok(shortcut) => shortcut,
            Err(error) => {
                app_state.log(&format!(
                    "hotkey parse failed for {shortcut_text:?}: {error}"
                ));
                continue;
            }
        };
        if registered.iter().any(|(existing, _)| existing == &shortcut) {
            app_state.log(&format!("duplicate hotkey ignored: {shortcut_text}"));
            continue;
        }
        match manager.register(shortcut) {
            Ok(()) => registered.push((shortcut, action)),
            Err(error) => {
                app_state.log(&format!(
                    "hotkey register failed for {shortcut_text:?}: {error}"
                ));
            }
        }
    }
    app_state.lock_inner().registered_shortcuts = registered;
}

fn apply_autostart(app: &AppHandle, state: &Value) {
    let enabled = setting_bool(state, "autostart", false);
    let manager = app.autolaunch();
    let result = match manager.is_enabled() {
        Ok(current) if current == enabled => Ok(()),
        Ok(_) if enabled => manager.enable(),
        Ok(_) => manager.disable(),
        Err(error) => Err(error),
    };
    if let Err(error) = result {
        if let Some(app_state) = app.try_state::<AppState>() {
            app_state.log(&format!("autostart apply failed: {error}"));
        }
    }
}

fn apply_main_settings(app: &AppHandle, previous: Option<&Value>, state: &Value) {
    let settings_lock = app
        .try_state::<AppState>()
        .map(|state| state.settings_lock.clone());
    let _settings_guard = settings_lock
        .as_ref()
        .map(|lock| lock.lock().unwrap_or_else(|e| e.into_inner()));
    let changed =
        |key: &str| previous.is_none_or(|previous| setting(previous, key) != setting(state, key));
    if changed("hotkeys") {
        register_hotkeys(app, state);
    }
    if changed("autostart") {
        apply_autostart(app, state);
    }
    if changed("lang") {
        refresh_tray_menu(app, state);
    }
    if changed("alwaysOnTop") {
        if let Some(window) = app.get_webview_window(MAIN_LABEL) {
            let _ = window.set_always_on_top(setting_bool(state, "alwaysOnTop", true));
        }
    }
}

fn base36(mut value: u128) -> String {
    if value == 0 {
        return "0".to_string();
    }
    let digits = b"0123456789abcdefghijklmnopqrstuvwxyz";
    let mut output = Vec::new();
    while value > 0 {
        output.push(digits[(value % 36) as usize]);
        value /= 36;
    }
    output.reverse();
    String::from_utf8(output).unwrap_or_else(|_| "0".to_string())
}

fn generated_id(prefix: &str) -> String {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0);
    let counter = COUNTER.fetch_add(1, Ordering::Relaxed) as u128;
    let process = std::process::id() as u128;
    format!(
        "{prefix}{}-{}-{}",
        base36(millis),
        base36(process),
        base36(counter)
    )
}

fn open_quick_memo_internal(app: &AppHandle) -> Result<(), String> {
    let app_state = app
        .try_state::<AppState>()
        .ok_or_else(|| "application state is not ready".to_string())?;
    let (note_id, state_snapshot) = {
        let _persist_guard = app_state.lock_persist();
        let mut inner = app_state.lock_inner();
        if let Some(error) = inner.state.get("storageError").and_then(Value::as_str) {
            return Err(error.to_string());
        }

        let previous_state = inner.state.clone();
        let english = setting_string(&inner.state, "lang") == Some("en");
        let quick_name = if english {
            "Quick Memo"
        } else {
            "빠른 메모"
        };
        if !inner
            .state
            .get("folders")
            .and_then(Value::as_array)
            .is_some_and(|folders| !folders.is_empty())
        {
            inner.state["folders"] = json!([{
                "id": generated_id("f"),
                "name": quick_name
            }]);
        }
        let folder_id = inner
            .state
            .get("folders")
            .and_then(Value::as_array)
            .and_then(|folders| {
                folders
                    .iter()
                    .find(|folder| {
                        matches!(
                            folder.get("name").and_then(Value::as_str),
                            Some(name) if name == quick_name
                                || name == "빠른 메모"
                                || name == "Quick Memo"
                        )
                    })
                    .or_else(|| folders.first())
            })
            .and_then(|folder| folder.get("id"))
            .cloned()
            .unwrap_or(Value::Null);

        let note_id = generated_id("n");
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or(0);
        let mut note = json!({
            "id": note_id,
            "title": "",
            "body": "",
            "html": "",
            "pinned": false,
            "updatedAt": now,
            "bounds": { "width": 520, "height": 440 }
        });
        if !folder_id.is_null() {
            note["folderId"] = folder_id;
        }
        if !inner.state.get("notes").is_some_and(Value::is_array) {
            inner.state["notes"] = json!([]);
        }
        if let Some(notes) = inner.state["notes"].as_array_mut() {
            notes.push(note);
        }
        let snapshot = inner.state.clone();
        drop(inner);
        if let Err(error) = persist_state(&app_state, &snapshot) {
            app_state.lock_inner().state = previous_state;
            return Err(error);
        }
        (note_id, snapshot)
    };

    emit_data_changed(app, &state_snapshot);
    create_editor_window(app, &note_id)
}

fn quit_internal(app: &AppHandle) {
    if let Some(app_state) = app.try_state::<AppState>() {
        app_state.lock_inner().quitting = true;
    }
    for (label, window) in app.webview_windows() {
        cancel_bounds_persist(app, &label);
        record_webview_bounds(app, &window);
    }
    if let Some(app_state) = app.try_state::<AppState>() {
        let _ = persist_current(&app_state);
    }
    app.exit(0);
}

#[tauri::command]
async fn load_data(window: WebviewWindow, state: State<'_, AppState>) -> Result<Value, String> {
    let mut inner = state.lock_inner();
    let note_ids = inner
        .state
        .get("notes")
        .and_then(Value::as_array)
        .map(|notes| {
            notes
                .iter()
                .filter_map(|note| {
                    note.get("id")
                        .and_then(Value::as_str)
                        .map(ToOwned::to_owned)
                })
                .collect::<HashSet<_>>()
        })
        .unwrap_or_default();
    inner.snapshots.insert(window.label().to_string(), note_ids);
    Ok(inner.state.clone())
}

#[tauri::command]
async fn save_data(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    value: Value,
    editor_id: Option<String>,
) -> Result<bool, String> {
    let Some(next_object) = value.as_object().cloned() else {
        return Err("save data must be an object".to_string());
    };
    let window_label = window.label().to_string();
    let is_editor = editor_id.is_some();

    let (snapshot, previous_state) = {
        let _persist_guard = state.lock_persist();
        let mut inner = state.lock_inner();
        let previous_state = inner.state.clone();
        let previous_snapshot = inner.snapshots.get(&window_label).cloned();
        if let Some(error) = inner.state.get("storageError").and_then(Value::as_str) {
            return Err(error.to_string());
        }

        if let Some(editor_id) = editor_id.as_deref() {
            if inner.editor_labels.get(&window_label).map(String::as_str) != Some(editor_id) {
                return Err("editor window does not own this note".to_string());
            }
            let incoming = next_object
                .get("notes")
                .and_then(Value::as_array)
                .and_then(|notes| {
                    notes
                        .iter()
                        .find(|note| note.get("id").and_then(Value::as_str) == Some(editor_id))
                        .cloned()
                });
            let Some(incoming) = incoming else {
                return Err("editor note was not included in save data".to_string());
            };
            let Some(current) = inner
                .state
                .get_mut("notes")
                .and_then(Value::as_array_mut)
                .and_then(|notes| {
                    notes
                        .iter_mut()
                        .find(|note| note.get("id").and_then(Value::as_str) == Some(editor_id))
                })
            else {
                return Err("editor note no longer exists".to_string());
            };
            let preserved_bounds = current.get("bounds").cloned();
            let preserved_pinned = current.get("pinned").cloned();
            let Some(incoming_object) = incoming.as_object() else {
                return Err("editor note must be an object".to_string());
            };
            if !current.is_object() {
                *current = json!({});
            }
            if let Some(current_object) = current.as_object_mut() {
                for (key, value) in incoming_object {
                    current_object.insert(key.clone(), value.clone());
                }
                match preserved_bounds {
                    Some(bounds) => {
                        current_object.insert("bounds".to_string(), bounds);
                    }
                    None => {
                        current_object.remove("bounds");
                    }
                }
                match preserved_pinned {
                    Some(pinned) => {
                        current_object.insert("pinned".to_string(), pinned);
                    }
                    None => {
                        current_object.remove("pinned");
                    }
                }
            }
        } else {
            let known = inner
                .snapshots
                .get(&window_label)
                .cloned()
                .unwrap_or_default();
            let incoming_notes = next_object
                .get("notes")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let incoming_ids = incoming_notes
                .iter()
                .filter_map(|note| {
                    note.get("id")
                        .and_then(Value::as_str)
                        .map(ToOwned::to_owned)
                })
                .collect::<HashSet<_>>();
            let removed = known
                .difference(&incoming_ids)
                .cloned()
                .collect::<HashSet<_>>();
            let current_notes = inner
                .state
                .get("notes")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let current_ids = current_notes
                .iter()
                .filter_map(|note| {
                    note.get("id")
                        .and_then(Value::as_str)
                        .map(ToOwned::to_owned)
                })
                .collect::<HashSet<_>>();
            let added = incoming_notes
                .iter()
                .filter(|note| {
                    note.get("id")
                        .and_then(Value::as_str)
                        .is_some_and(|id| !known.contains(id) && !current_ids.contains(id))
                })
                .cloned()
                .collect::<Vec<_>>();
            let mut merged_notes = current_notes
                .into_iter()
                .filter(|note| {
                    note.get("id")
                        .and_then(Value::as_str)
                        .is_none_or(|id| !removed.contains(id))
                })
                .map(|mut current| {
                    if let Some(incoming) = incoming_notes.iter().find(|note| {
                        note.get("id") == current.get("id")
                            && note.get("id").and_then(Value::as_str).is_some()
                    }) {
                        current["pinned"] = json!(incoming
                            .get("pinned")
                            .and_then(Value::as_bool)
                            .unwrap_or(false));
                        if let Some(folder_id) = incoming.get("folderId") {
                            if !folder_id.is_null() {
                                current["folderId"] = folder_id.clone();
                            }
                        }
                    }
                    current
                })
                .collect::<Vec<_>>();
            merged_notes.extend(added);

            let current_folders = inner
                .state
                .get("folders")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let preserved_main_bounds = inner
                .state
                .get("mainBounds")
                .cloned()
                .unwrap_or_else(|| defaults()["mainBounds"].clone());
            let mut next_state = inner.state.as_object().cloned().unwrap_or_default();
            for (key, value) in next_object {
                next_state.insert(key, value);
            }
            next_state.insert("mainBounds".to_string(), preserved_main_bounds);
            let referenced_folder_ids = merged_notes
                .iter()
                .filter_map(|note| note.get("folderId").and_then(Value::as_str))
                .collect::<HashSet<_>>();
            let mut folders = next_state
                .get("folders")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            for folder in current_folders {
                let folder_id = folder.get("id").and_then(Value::as_str);
                if folder_id.is_some_and(|id| {
                    referenced_folder_ids.contains(id)
                        && !folders
                            .iter()
                            .any(|existing| existing.get("id").and_then(Value::as_str) == Some(id))
                }) {
                    folders.push(folder);
                }
            }
            next_state.insert("folders".to_string(), Value::Array(folders));
            next_state.insert("notes".to_string(), Value::Array(merged_notes));
            inner.state = Value::Object(next_state);
            inner.snapshots.insert(window_label.clone(), incoming_ids);
        }

        let snapshot = inner.state.clone();
        drop(inner);
        if let Err(error) = persist_state(&state, &snapshot) {
            let mut inner = state.lock_inner();
            inner.state = previous_state.clone();
            match previous_snapshot {
                Some(previous_snapshot) => {
                    inner
                        .snapshots
                        .insert(window_label.clone(), previous_snapshot);
                }
                None => {
                    inner.snapshots.remove(&window_label);
                }
            }
            return Err(error);
        }
        (snapshot, previous_state)
    };

    if is_editor {
        emit_data_changed(&app, &snapshot);
    } else {
        apply_main_settings(&app, Some(&previous_state), &snapshot);
    }
    Ok(true)
}

#[tauri::command]
async fn open_editor(app: AppHandle, id: String) -> Result<(), String> {
    create_editor_window(&app, &id)
}

#[tauri::command]
async fn close_editor(window: WebviewWindow) -> Result<(), String> {
    window.close().map_err(|error| error.to_string())
}

#[tauri::command]
async fn close_main(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(MAIN_LABEL) {
        window.close().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn hide_main(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(MAIN_LABEL) {
        window.hide().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn minimize_self(window: WebviewWindow) -> Result<(), String> {
    window.minimize().map_err(|error| error.to_string())
}

#[tauri::command]
async fn pick_image(window: WebviewWindow) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file_path) = window
            .dialog()
            .file()
            .set_parent(&window)
            .add_filter("Images", &["png", "jpg", "jpeg", "gif", "webp"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file_path.into_path().map_err(|error| error.to_string())?;
        let extension = path
            .extension()
            .and_then(|extension| extension.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        let mime = match extension.as_str() {
            "jpg" | "jpeg" => "image/jpeg",
            "png" => "image/png",
            "gif" => "image/gif",
            "webp" => "image/webp",
            _ => "application/octet-stream",
        };
        let bytes = fs::read(path).map_err(|error| error.to_string())?;
        Ok(Some(format!(
            "data:{mime};base64,{}",
            STANDARD.encode(bytes)
        )))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn export_save(
    window: WebviewWindow,
    filename: String,
    content: String,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file_path) = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name(&filename)
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file_path.into_path().map_err(|error| error.to_string())?;
        fs::write(&path, content).map_err(|error| error.to_string())?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn notify(app: AppHandle, title: String, body: String) {
    if let Err(error) = app.notification().builder().title(title).body(body).show() {
        if let Some(state) = app.try_state::<AppState>() {
            state.log(&format!("notify failed: {error}"));
        }
    }
}

#[tauri::command]
async fn open_quick_memo(app: AppHandle) -> Result<(), String> {
    open_quick_memo_internal(&app)
}

#[tauri::command]
async fn quit_app(app: AppHandle) {
    quit_internal(&app);
}

#[tauri::command]
async fn log_error(state: State<'_, AppState>, message: String) -> Result<(), String> {
    state.log(&message);
    Ok(())
}

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    let action = app.try_state::<AppState>().and_then(|state| {
                        state
                            .lock_inner()
                            .registered_shortcuts
                            .iter()
                            .find(|(registered, _)| registered == shortcut)
                            .map(|(_, action)| *action)
                    });
                    match action {
                        Some(ShortcutAction::ToggleMain) => toggle_main(app),
                        Some(ShortcutAction::QuickMemo) => {
                            let app = app.clone();
                            tauri::async_runtime::spawn(async move {
                                if let Err(error) = open_quick_memo_internal(&app) {
                                    if let Some(state) = app.try_state::<AppState>() {
                                        state.log(&format!("quick memo failed: {error}"));
                                    }
                                }
                            });
                        }
                        None => {}
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            let app_handle = app.handle().clone();
            let data_file = data_file_path(&app_handle);
            let log_file = data_file
                .parent()
                .map(|parent| parent.join("orbit.log"))
                .unwrap_or_else(|| PathBuf::from("orbit.log"));
            let initial_state = load_state(&data_file, &log_file);
            app.manage(AppState {
                inner: Mutex::new(Inner {
                    state: initial_state.clone(),
                    snapshots: HashMap::new(),
                    editors: HashMap::new(),
                    editor_labels: HashMap::new(),
                    registered_shortcuts: Vec::new(),
                    bounds_generations: HashMap::new(),
                    bounds_threads: HashSet::new(),
                    bounds_cancelled: HashSet::new(),
                    tray_available: false,
                    quitting: false,
                }),
                persist_lock: Mutex::new(()),
                settings_lock: Arc::new(Mutex::new(())),
                window_create_lock: Arc::new(Mutex::new(())),
                data_file,
                log_file,
            });

            create_main_window(&app_handle)
                .map_err(|error| Box::<dyn std::error::Error>::from(error))?;
            if let Err(error) = create_tray(&app_handle, &initial_state) {
                if let Some(state) = app_handle.try_state::<AppState>() {
                    state.log(&format!("tray failed: {error}"));
                }
            }
            let setup_handle = app_handle.clone();
            let setup_state = initial_state.clone();
            tauri::async_runtime::spawn(async move {
                register_hotkeys(&setup_handle, &setup_state);
                apply_autostart(&setup_handle, &setup_state);
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            match event {
                WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                    schedule_bounds_persist(app, window.label());
                }
                WindowEvent::CloseRequested { api, .. } => {
                    cancel_bounds_persist(app, window.label());
                    record_window_bounds(app, window);
                    if let Some(state) = app.try_state::<AppState>() {
                        let _ = persist_current(&state);
                    }
                    if window.label() == MAIN_LABEL {
                        let (tray_enabled, quitting) = app
                            .try_state::<AppState>()
                            .map(|state| {
                                let inner = state.lock_inner();
                                (
                                    setting_bool(&inner.state, "tray", true)
                                        && inner.tray_available,
                                    inner.quitting,
                                )
                            })
                            .unwrap_or((true, false));
                        if tray_enabled && !quitting {
                            api.prevent_close();
                            let _ = window.hide();
                        }
                    }
                }
                WindowEvent::Destroyed => {
                    if app.get_webview_window(window.label()).is_none() {
                        if let Some(state) = app.try_state::<AppState>() {
                            let mut inner = state.lock_inner();
                            inner.snapshots.remove(window.label());
                            inner.bounds_generations.remove(window.label());
                            if let Some(note_id) = inner.editor_labels.remove(window.label()) {
                                inner.editors.remove(&note_id);
                            }
                        }
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            load_data,
            save_data,
            open_editor,
            close_editor,
            close_main,
            hide_main,
            minimize_self,
            pick_image,
            export_save,
            notify,
            open_quick_memo,
            quit_app,
            log_error
        ])
        .build(tauri::generate_context!())
        .expect("error while building Orbit Life");

    app.run(|app, event| {
        if let RunEvent::ExitRequested { code, api, .. } = event {
            if code.is_none() {
                let (tray_enabled, quitting) = app
                    .try_state::<AppState>()
                    .map(|state| {
                        let inner = state.lock_inner();
                        (
                            setting_bool(&inner.state, "tray", true) && inner.tray_available,
                            inner.quitting,
                        )
                    })
                    .unwrap_or((true, false));
                if tray_enabled && !quitting {
                    api.prevent_exit();
                }
            }
        }
    });
}
