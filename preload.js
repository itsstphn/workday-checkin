const { contextBridge, ipcRenderer } = require('electron');

// This is the ONLY bridge between the sandboxed popup window (renderer)
// and the main process. We deliberately expose just one function —
// the popup can't reach the filesystem, Node, or anything else directly.
contextBridge.exposeInMainWorld('checkin', {
  submit: (answerText) => ipcRenderer.invoke('submit-checkin', answerText)
});
