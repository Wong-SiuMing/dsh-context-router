$ErrorActionPreference = "Stop"
if (!$env:DSH_INSTALL_DIR -or !$env:DSH_NODE_EXECUTABLE) { throw "Run from a DSH Desktop terminal with its runtime environment." }
$start = [System.Diagnostics.ProcessStartInfo]::new($env:DSH_NODE_EXECUTABLE)
$start.ArgumentList.Add((Join-Path $PSScriptRoot "desktop.cjs"))
$start.Environment['ELECTRON_RUN_AS_NODE'] = '1'
$start.UseShellExecute = $false
$start.RedirectStandardOutput = $true
$start.RedirectStandardError = $true
$start.StandardOutputEncoding = [System.Text.Encoding]::UTF8
$start.StandardErrorEncoding = [System.Text.Encoding]::UTF8
$process = [System.Diagnostics.Process]::Start($start)
$stderr = $process.StandardError.ReadToEndAsync()
$stdout = $process.StandardOutput.ReadToEndAsync()
if (!$process.WaitForExit(20000)) {
  $process.Kill($true)
  $process.WaitForExit()
  throw "Isolated checks exceeded 20 seconds"
}
[Console]::Out.Write($stdout.Result)
[Console]::Error.Write($stderr.Result)
exit $process.ExitCode
