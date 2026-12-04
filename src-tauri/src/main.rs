// ToolCrate — a pure-frontend Tauri shell. All tools run in the webview;
// no Rust commands are needed, which keeps the app fully offline by design.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running ToolCrate");
}
