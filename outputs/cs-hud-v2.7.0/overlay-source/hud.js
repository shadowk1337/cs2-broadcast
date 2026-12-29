const { app, BrowserWindow, globalShortcut } = require('electron')

let browserWindow

function toggleHud() {
	if (! browserWindow || browserWindow.isDestroyed()) return
	if (browserWindow.isVisible()) browserWindow.hide()
	else browserWindow.showInactive()
}

if (! app.requestSingleInstanceLock()) {
	app.quit()
} else {
	app.on('second-instance', toggleHud)
	app.on('ready', () => {
		browserWindow = new BrowserWindow({
			alwaysOnTop: true,
			transparent: true,
			frame: false,
			fullscreen: true,
			show: false,
			webPreferences: { backgroundThrottling: false },
		})

		browserWindow.setIgnoreMouseEvents(true)
		browserWindow.once('ready-to-show', () => browserWindow.showInactive())
		browserWindow.loadURL(`http://${process.env.HOST || '127.0.0.1'}:${process.env.PORT || 31982}/hud?transparent&corners`)
		browserWindow.on('closed', () => app.quit())
		if (! globalShortcut.register('Ctrl+Alt+H', toggleHud)) {
			console.error('Ctrl+Alt+H is unavailable. Launch the overlay again to toggle it.')
		}
	})
}

app.on('will-quit', () => globalShortcut.unregisterAll())
app.on('window-all-closed', () => app.quit())
