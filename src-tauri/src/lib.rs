// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// ToolCrate — a pure-frontend Tauri shell. All tools run in the webview.
// The dialog + fs plugins exist for one reason: webviews don't handle
// blob-URL downloads, so "Download" in the app opens a native Save dialog
// and writes the file directly (see H.download in app.js).
// The opener plugin exists for the Android update check: it hands the
// release APK URL to the system browser (see checkForUpdatesAndroid in
// app.js). Nothing else in the app opens external URLs.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .run(tauri::generate_context!())
        .expect("error while running ToolCrate");
}
