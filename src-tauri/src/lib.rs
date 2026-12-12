pub mod commands;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(commands::ai_workers::WorkerState::default())
        .manage(commands::ffmpeg_export::ExportState::default())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            commands::media::pick_video_file,
            commands::presets_io::list_custom_presets,
            commands::presets_io::save_custom_preset,
            commands::presets_io::delete_custom_preset,
            commands::presets_io::import_preset_json,
            commands::presets_io::export_preset_json,
            commands::presets_io::list_custom_fonts,
            commands::presets_io::import_custom_font,
            commands::model_manager::list_models,
            commands::model_manager::download_model,
            commands::model_manager::delete_model,
            commands::ai_workers::run_transcription,
            commands::ai_workers::run_translation,
            commands::ai_workers::run_segmentation,
            commands::ai_workers::cancel_ai_worker,
            commands::ffmpeg_export::probe_ffmpeg_encoders,
            commands::ffmpeg_export::pick_export_path,
            commands::ffmpeg_export::write_export_text_file,
            commands::ffmpeg_export::start_ffmpeg_export,
            commands::ffmpeg_export::write_ffmpeg_frame,
            commands::ffmpeg_export::finish_ffmpeg_export,
            commands::ffmpeg_export::cancel_ffmpeg_export,
            commands::projects_io::save_project_as,
            commands::projects_io::save_project_to_path,
            commands::projects_io::open_project_dialog,
            commands::projects_io::open_project_from_path,
            commands::projects_io::list_recent_projects,
            commands::projects_io::remove_recent_project,
            commands::projects_io::rename_project_file,
            commands::projects_io::duplicate_project_file,
            commands::projects_io::check_file_exists,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Caption Studio");
}
