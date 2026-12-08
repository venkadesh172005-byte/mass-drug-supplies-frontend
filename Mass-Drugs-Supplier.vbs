Set objShell = CreateObject("WScript.Shell")
Set objFSO = CreateObject("Scripting.FileSystemObject")

appDir = objFSO.GetParentFolderName(WScript.ScriptFullName)
psScript = appDir & "\serve-offline.ps1"

' Start the local offline server silently (0 = hidden window)
objShell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """", 0, False

' Brief pause so the local server is ready
WScript.Sleep 600

appUrl = "http://127.0.0.1:4173/"

' Prefer Microsoft Edge or Chrome in clean Desktop App Mode (no address bar/tabs)
edgePath1 = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
edgePath2 = "C:\Program Files\Microsoft\Edge\Application\msedge.exe"
chromePath1 = "C:\Program Files\Google\Chrome\Application\chrome.exe"
chromePath2 = "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"

If objFSO.FileExists(edgePath1) Then
  objShell.Run """" & edgePath1 & """ --app=" & appUrl, 1, False
ElseIf objFSO.FileExists(edgePath2) Then
  objShell.Run """" & edgePath2 & """ --app=" & appUrl, 1, False
ElseIf objFSO.FileExists(chromePath1) Then
  objShell.Run """" & chromePath1 & """ --app=" & appUrl, 1, False
ElseIf objFSO.FileExists(chromePath2) Then
  objShell.Run """" & chromePath2 & """ --app=" & appUrl, 1, False
Else
  objShell.Run appUrl, 1, False
End If
