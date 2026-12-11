const { contextBridge, ipcRenderer } = require('electron');
const editorId = new URLSearchParams(location.search).get('editor');
contextBridge.exposeInMainWorld('orbit', {
  load: () => ipcRenderer.invoke('data:load'),
  save: value => ipcRenderer.invoke('data:save', value, editorId),
  openEditor: id => ipcRenderer.invoke('editor:open', id),
  editorId,
  closeEditor: () => ipcRenderer.send('editor:close'),
  closeMain: () => ipcRenderer.send('main:close'),
  hideMain: () => ipcRenderer.send('main:hide'),
  minimizeSelf: () => ipcRenderer.send('win:minimize-self'),
  pickImage: () => ipcRenderer.invoke('image:pick'),
  exportSave: (filename, content) => ipcRenderer.invoke('export:save', filename, content),
  notify: (title, body) => ipcRenderer.send('notify', title, body),
  openQuickMemo: () => ipcRenderer.send('quickmemo:open'),
  quit: () => ipcRenderer.send('app:quit'),
  log: message => ipcRenderer.send('log:error', String(message)),
  onData: cb => ipcRenderer.on('data:changed', (_, data) => cb(data))
});
