import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

const isTauri = () => Boolean(window.__TAURI_INTERNALS__);

function installWindowDragging() {
  document.addEventListener('mousedown', event => {
    if (event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest('.titlebar, .phead')) return;
    if (target.closest('button, input, select, textarea, a, [contenteditable="true"]')) return;
    getCurrentWindow().startDragging().catch(() => {});
  });
}

export function createTauriApi() {
  if (!isTauri()) return null;
  installWindowDragging();
  const editorId = new URLSearchParams(location.search).get('editor');
  return {
    editorId,
    load: () => invoke('load_data'),
    save: value => invoke('save_data', { value, editorId }),
    openEditor: id => invoke('open_editor', { id }),
    closeEditor: () => { invoke('close_editor').catch(() => {}); },
    closeMain: () => { invoke('close_main').catch(() => {}); },
    hideMain: () => { invoke('hide_main').catch(() => {}); },
    minimizeSelf: () => { invoke('minimize_self').catch(() => {}); },
    pickImage: () => invoke('pick_image'),
    exportSave: (filename, content) => invoke('export_save', { filename, content }),
    notify: (title, body) => { invoke('notify', { title, body }).catch(() => {}); },
    openQuickMemo: () => { invoke('open_quick_memo').catch(() => {}); },
    quit: () => { invoke('quit_app').catch(() => {}); },
    log: message => { invoke('log_error', { message: String(message) }).catch(() => {}); },
    onData: callback => {
      listen('data-changed', event => callback(event.payload)).catch(() => {});
    }
  };
}
