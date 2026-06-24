use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{TrayIconBuilder, TrayIconEvent},
    Emitter, LogicalPosition, Manager,
};
use tauri_plugin_autostart::MacosLauncher;

#[cfg(windows)]
#[tauri::command]
fn raise_pet_window(window: tauri::WebviewWindow) -> Result<(), String> {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, HWND_TOPMOST,
        SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW,
        WS_EX_NOACTIVATE, WS_EX_TOPMOST,
    };

    if window.label() != "pet" {
        return Ok(());
    }

    let hwnd = window.hwnd().map_err(|error| error.to_string())?;
    unsafe {
        let styles = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        SetWindowLongPtrW(
            hwnd,
            GWL_EXSTYLE,
            styles | WS_EX_TOPMOST.0 as isize | WS_EX_NOACTIVATE.0 as isize,
        );
        SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
        )
        .map_err(|error| error.to_string())?;
    }

    Ok(())
}

#[cfg(not(windows))]
#[tauri::command]
fn raise_pet_window(_window: tauri::WebviewWindow) -> Result<(), String> {
    Ok(())
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .invoke_handler(tauri::generate_handler![raise_pet_window])
        .setup(|app| {
            let open_launcher = MenuItem::with_id(app, "open-launcher", "Open", true, None::<&str>)?;
            let focus_session = MenuItem::with_id(
                app,
                "focus-session",
                "Start Focus Session",
                true,
                None::<&str>,
            )?;
            let toggle_dnd = CheckMenuItem::with_id(
                app,
                "toggle-dnd",
                "Do Not Disturb",
                true,
                false,
                None::<&str>,
            )?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let tray_menu = Menu::with_items(
                app,
                &[
                    &open_launcher,
                    &PredefinedMenuItem::separator(app)?,
                    &focus_session,
                    &toggle_dnd,
                    &PredefinedMenuItem::separator(app)?,
                    &quit,
                ],
            )?;
            let mut tray = TrayIconBuilder::with_id("pet-launcher")
                .menu(&tray_menu)
                .tooltip("Pet Launcher")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open-launcher" => {
                        if let Some(launcher) = app.get_webview_window("launcher") {
                            let _ = launcher.show();
                            let _ = launcher.set_focus();
                        }
                    }
                    "focus-session" => {
                        let _ = app.emit("pet-focus-session-start", ());
                    }
                    "toggle-dnd" => {
                        let _ = app.emit("pet-toggle-dnd", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::DoubleClick { .. } = event {
                        if let Some(launcher) = tray.app_handle().get_webview_window("launcher") {
                            let _ = launcher.show();
                            let _ = launcher.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray = tray.icon(icon);
            }
            tray.build(app)?;

            if let (Some(pet), Some(monitor)) = (app.get_webview_window("pet"), app.primary_monitor()?) {
                let scale = monitor.scale_factor();
                let screen = monitor.size();
                let x = screen.width as f64 / scale - 264.0;
                let y = screen.height as f64 / scale - 324.0;
                pet.set_position(LogicalPosition::new(x.max(20.0), y.max(20.0)))?;
            }

            if std::env::args().any(|argument| argument == "--hidden") {
                if let Some(launcher) = app.get_webview_window("launcher") {
                    launcher.hide()?;
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Pet Launcher");
}