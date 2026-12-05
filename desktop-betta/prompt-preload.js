const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('promptApi', { submit: (v) => ipcRenderer.send('timer-custom', v), cancel: () => ipcRenderer.send('timer-custom-cancel') })
