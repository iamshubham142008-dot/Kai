const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('kai', {
  call: (op, args = {}, id) => ipcRenderer.invoke('request', op, args, id),
  listen: (fn) => {
    const sub = (_, event) => fn(event)
    ipcRenderer.on('update', sub)
    return () => ipcRenderer.off('update', sub)
  },
})
