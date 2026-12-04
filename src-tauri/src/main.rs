// ToolCrate — a pure-frontend Tauri shell. All tools run in the webview.
// The dialog + fs plugins exist for one reason: webviews don't handle
// blob-URL downloads, so "Download" in the app opens a native Save dialog
// and writes the file directly (see H.download in app.js).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .run(tauri::generate_context!())
        .expect("error while running ToolCrate");
}
