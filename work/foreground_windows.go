package main

import (
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

var (
	user32                    = syscall.NewLazyDLL("user32.dll")
	kernel32                  = syscall.NewLazyDLL("kernel32.dll")
	getForegroundWindow       = user32.NewProc("GetForegroundWindow")
	getWindowThreadProcessID  = user32.NewProc("GetWindowThreadProcessId")
	queryFullProcessImageName = kernel32.NewProc("QueryFullProcessImageNameW")
)

func cs2InForeground() bool {
	window, _, _ := getForegroundWindow.Call()
	if window == 0 {
		return false
	}

	var pid uint32
	getWindowThreadProcessID.Call(window, uintptr(unsafe.Pointer(&pid)))
	if pid == 0 {
		return false
	}

	const processQueryLimitedInformation = 0x1000
	process, err := syscall.OpenProcess(processQueryLimitedInformation, false, pid)
	if err != nil {
		return false
	}
	defer syscall.CloseHandle(process)

	var name [1024]uint16
	length := uint32(len(name))
	ok, _, _ := queryFullProcessImageName.Call(uintptr(process), 0,
		uintptr(unsafe.Pointer(&name[0])), uintptr(unsafe.Pointer(&length)))
	return ok != 0 && strings.EqualFold(filepath.Base(syscall.UTF16ToString(name[:])), "cs2.exe")
}
