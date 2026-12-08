@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$WshShell = New-Object -ComObject WScript.Shell; $Desktop = [Environment]::GetFolderPath('Desktop'); $ShortcutPath = Join-Path $Desktop 'Mass Drugs Supplier.lnk'; $Shortcut = $WshShell.CreateShortcut($ShortcutPath); $Shortcut.TargetPath = 'wscript.exe'; $Shortcut.Arguments = '\"%~dp0Mass-Drugs-Supplier.vbs\"'; $Shortcut.WorkingDirectory = '%~dp0'; $Shortcut.Description = 'Mass Drugs Supplier - Offline Veterinary Warehouse & Billing'; $Shortcut.Save(); Write-Output ('Created: ' + $ShortcutPath)"
