<#
.SYNOPSIS
  PowerController Computer Lab Silent Deployment & Preflight Helper (GPO / Intune / WinRM)
.PARAMETER InstallerPath
  Path to PowerController_Setup_v*.exe
.PARAMETER DisableFastStartup
  Optional switch to disable Windows Fast Startup so Wake-on-LAN works reliably after shutdown.
.PARAMETER RegisterWakeTaskTime
  Optional HH:mm daily time to create a Windows Scheduled Task with -WakeToRun (wakes from Sleep/Hibernate).
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $false)]
  [string]$InstallerPath = "",
  [switch]$DisableFastStartup,
  [string]$RegisterWakeTaskTime = ""
)

$ErrorActionPreference = "Stop"

if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Error "Run this script as Administrator."
  exit 1
}

if ($InstallerPath -ne "") {
  if (-not (Test-Path $InstallerPath)) {
    Write-Error "Installer not found: $InstallerPath"
    exit 1
  }
  Write-Host "[1/4] Installing PowerController silently..."
  $proc = Start-Process -FilePath $InstallerPath -ArgumentList "/VERYSILENT", "/NORESTART", "/SUPPRESSMSGBOXES" -Wait -PassThru
  if ($proc.ExitCode -ne 0) {
    Write-Error "Installer exited with code $($proc.ExitCode)"
    exit $proc.ExitCode
  }
}

Write-Host "[2/4] Ensuring Windows Firewall rules for Protocol v3.0 (TCP 9988/9989/9990, UDP 9986)..."
$rules = @(
  @{ Name = "PowerController v3.0 TCP 9988"; Proto = "TCP"; Port = 9988 },
  @{ Name = "PowerController v3.0 TCP 9989"; Proto = "TCP"; Port = 9989 },
  @{ Name = "PowerController v3.0 TCP 9990"; Proto = "TCP"; Port = 9990 },
  @{ Name = "PowerController v3.0 UDP 9986"; Proto = "UDP"; Port = 9986 }
)
foreach ($r in $rules) {
  if (-not (Get-NetFirewallRule -DisplayName $r.Name -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName $r.Name -Direction Inbound -Action Allow -Protocol $r.Proto -LocalPort $r.Port -Profile Private,Domain | Out-Null
  }
}

if ($DisableFastStartup) {
  Write-Host "[3/4] Disabling Windows Fast Startup for reliable Wake-on-LAN..."
  $regPath = "HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Power"
  Set-ItemProperty -Path $regPath -Name "HiberbootEnabled" -Type DWord -Value 0
} else {
  Write-Host "[3/4] Skipping Fast Startup change (pass -DisableFastStartup to disable)."
}

if ($RegisterWakeTaskTime -match "^\d{2}:\d{2}$") {
  Write-Host "[4/4] Registering daily Wake-Timer task at $RegisterWakeTaskTime..."
  $action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c echo PowerController Wake"
  $trigger = New-ScheduledTaskTrigger -Daily -At $RegisterWakeTaskTime
  $settings = New-ScheduledTaskSettingsSet -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  Register-ScheduledTask -TaskName "PowerController_DailyWake" -Action $action -Trigger $trigger -Settings $settings -User "SYSTEM" -RunLevel Highest -Force | Out-Null
} else {
  Write-Host "[4/4] Checking active wake timers..."
  powercfg /waketimers
}

Write-Host "Deployment helper completed."
