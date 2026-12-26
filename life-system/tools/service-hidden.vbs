' service-hidden.vbs
' Generic fully-hidden launcher for Windows Scheduled Tasks and shortcuts.
'
' Usage:
'   wscript.exe //B //Nologo service-hidden.vbs "<exe>" ["arg1" "arg2" ...]
'
' Why this exists:
'   powershell.exe is a console application. "-WindowStyle Hidden" only hides
'   the console AFTER PowerShell has started, so a conhost black window still
'   flashes when Task Scheduler launches it. wscript.exe is a GUI-subsystem
'   host; WScript.Shell.Run with window style 0 creates the child process with
'   SW_HIDE from the very beginning, so no console window is ever shown.
'
' The wrapper waits for the child to exit (bWaitOnReturn = True) and returns
' its exit code, so Task Scheduler keeps the real exit code of the script.

Option Explicit

' Quote an argument when it contains characters that need quoting on the
' CreateProcess command line. WScript.Arguments already strips the outer
' quotes from the original command line, so we re-add them here.
Function QuoteArg(s)
    Dim needQuote
    needQuote = False

    If Len(s) = 0 Then
        needQuote = True
    ElseIf InStr(s, " ") > 0 Or InStr(s, Chr(9)) > 0 Then
        needQuote = True
    ElseIf InStr(s, "&") > 0 Or InStr(s, "(") > 0 Or InStr(s, ")") > 0 Then
        needQuote = True
    ElseIf InStr(s, "^") > 0 Or InStr(s, "%") > 0 Or InStr(s, "!") > 0 Then
        needQuote = True
    End If

    If needQuote Then
        QuoteArg = """" & s & """"
    Else
        QuoteArg = s
    End If
End Function

Dim args, shell, cmd, i, rc

Set args = WScript.Arguments
If args.Count < 1 Then
    WScript.Quit 2
End If

Set shell = CreateObject("WScript.Shell")

cmd = QuoteArg(args(0))
For i = 1 To args.Count - 1
    cmd = cmd & " " & QuoteArg(args(i))
Next

' 0 = hidden window, True = wait until the child exits and return its code.
rc = shell.Run(cmd, 0, True)

WScript.Quit rc
