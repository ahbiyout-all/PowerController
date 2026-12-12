; ===============================================================================
; PowerNetworkScheduler - Inno Setup 6 Compiler Script
; Dedicated 50-PC Network Fleet Control Tower (Independent Setup Package)
; Publisher: AhBiYout | Developer: AhBiYout
; ===============================================================================

#ifndef MyAppVersion
#define MyAppVersion "3.0.0"
#endif

#define MyAppName "PowerNetworkScheduler"
#define MyAppPublisher "AhBiYout"
#define MyAppURL "https://ahbiyoutvibe.blogspot.com/"
#define MyAppExeName "PowerNetworkScheduler.exe"
#define MyAppMutex "Global\PowerNetworkSchedulerV3Mutex"

[Setup]
; NOTE: Distinct AppId so PowerNetworkScheduler installs/updates/uninstalls completely independently of PowerController.
AppId={{8E4D2A19-6B31-4C88-A745-9D1E2F3B8420}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} v{#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
AllowNoIcons=yes
LicenseFile=docs\LICENSE_ko.txt
OutputDir=dist
OutputBaseFilename=PowerNetworkScheduler_Setup_v{#MyAppVersion}
SetupIconFile=PowerController.ico
Uninstallable=yes
CreateUninstallRegKey=yes
UninstallDisplayName={#MyAppName} v{#MyAppVersion}
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallFilesDir={app}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
LanguageDetectionMethod=uilanguage
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog
CloseApplications=force
RestartApplications=no
CloseApplicationsFilter=*.exe
ArchitecturesInstallIn64BitMode=x64compatible

; ===============================================================================
; Windows File Properties Metadata
; ===============================================================================
VersionInfoVersion={#MyAppVersion}.0
VersionInfoTextVersion={#MyAppVersion}
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription=PowerNetworkScheduler - 50대 네트워크 통합 관제 및 원격 스케줄러 설치 마법사
VersionInfoCopyright=Copyright (c) 2026 AhBiYout. All rights reserved.
VersionInfoProductName={#MyAppName} - Fleet Control Tower
VersionInfoProductVersion={#MyAppVersion}.0
VersionInfoProductTextVersion={#MyAppVersion}
VersionInfoOriginalFileName=PowerNetworkScheduler_Setup_v{#MyAppVersion}.exe

[Languages]
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"; LicenseFile: "docs\LICENSE_ko.txt"
Name: "english"; MessagesFile: "compiler:Default.isl"; LicenseFile: "docs\LICENSE_en.txt"

[CustomMessages]
korean.CreateDesktopIcon=바탕 화면에 바로가기 아이콘 생성(&D)
korean.CreateStartupIcon=Windows 시작 시 자동 실행 등록(&S)
korean.LaunchProgram=PowerNetworkScheduler 지금 바로 실행하기(&R)
korean.AdditionalTasksGroup=추가 작업 선택:
english.CreateDesktopIcon=Create a &desktop shortcut
english.CreateStartupIcon=Register to start automatically with &Windows
english.LaunchProgram=Launch PowerNetworkScheduler now
english.AdditionalTasksGroup=Additional shortcuts:

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalTasksGroup}"
Name: "startupicon"; Description: "{cm:CreateStartupIcon}"; GroupDescription: "{cm:AdditionalTasksGroup}"; Flags: unchecked

[Files]
; -------------------------------------------------------------------------------
; 1. Commercial v3.0 C++20 Win32 + WebView2 Binary (Network Control Tower Only)
; -------------------------------------------------------------------------------
Source: "dist\PowerNetworkScheduler.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "dist\index.html"; DestDir: "{app}\dist"; Flags: ignoreversion
Source: "dist\assets\*"; DestDir: "{app}\dist\assets"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "PowerController.png"; DestDir: "{app}\dist"; Flags: ignoreversion skipifsourcedoesntexist
Source: "PowerController.ico"; DestDir: "{app}\dist"; Flags: ignoreversion skipifsourcedoesntexist
Source: "dist\manifest.json"; DestDir: "{app}\dist"; Flags: ignoreversion skipifsourcedoesntexist
Source: "public\manifest.json"; DestDir: "{app}\dist"; Flags: ignoreversion skipifsourcedoesntexist
Source: "dist\WebView2Loader.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "WebView2Loader.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist

; -------------------------------------------------------------------------------
; 2. Native Network / Security DLL Engines & Brand Assets
; -------------------------------------------------------------------------------
Source: "PowerCoreNative.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "NetBeaconEngine.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "FirewallNative.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "SysPowerHook.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "ScheduleCrypto.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "CommanderTcpDispatcherNative.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "CommanderPingScannerNative.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "PowerExecNative.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "PowerController.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "PowerController.png"; DestDir: "{app}"; Flags: ignoreversion
Source: "docs\LICENSE_ko.txt"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "docs\LICENSE_en.txt"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\PowerController.ico"
Name: "{group}\{cm:ProgramOnTheWeb,{#MyAppName}}"; Filename: "{#MyAppURL}"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\PowerController.ico"; Tasks: desktopicon
Name: "{autostartup}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Parameters: "--startup --tray"; Tasks: startupicon

[Run]
; -------------------------------------------------------------------------------
; 1. Windows Defender Firewall 사전 무음 등록 (PowerNetworkScheduler 전용)
; -------------------------------------------------------------------------------
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler (Inbound)"" dir=in action=allow program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler (Outbound)"" dir=out action=allow program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler v{#MyAppVersion} (Inbound)"" dir=in action=allow program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler v{#MyAppVersion} (Outbound)"" dir=out action=allow program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden

Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler TCP 9988"" dir=in action=allow protocol=TCP localport=9988 enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler TCP 9989"" dir=in action=allow protocol=TCP localport=9989 enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler TCP 9990"" dir=in action=allow protocol=TCP localport=9990 enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler UDP 9985"" dir=in action=allow protocol=UDP localport=9985 enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler UDP 9986"" dir=in action=allow protocol=UDP localport=9986 enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler v{#MyAppVersion} TCP 9988"" dir=in action=allow protocol=TCP localport=9988 enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler v{#MyAppVersion} TCP 9989"" dir=in action=allow protocol=TCP localport=9989 enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler v{#MyAppVersion} TCP 9990"" dir=in action=allow protocol=TCP localport=9990 enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler v{#MyAppVersion} UDP 9985"" dir=in action=allow protocol=UDP localport=9985 enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""PowerNetworkScheduler v{#MyAppVersion} UDP 9986"" dir=in action=allow protocol=UDP localport=9986 enable=yes profile=any"; Flags: runhidden

; 프로그램 바로 실행 옵션 (완료 페이지 체크박스)
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram}"; Flags: nowait postinstall skipifsilent

; 셀프 업데이트(/SILENT /relaunch=1 /relaunchapp=PowerNetworkScheduler.exe) 완료 후 자동 재시작
Filename: "{app}\{#MyAppExeName}"; Flags: nowait; Check: ShouldAutoRelaunchApp('PowerNetworkScheduler.exe')

[UninstallRun]
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler (Inbound)"""; Flags: runhidden; RunOnceId: "DelFwRulePNSI"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler (Outbound)"""; Flags: runhidden; RunOnceId: "DelFwRulePNSO"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler v{#MyAppVersion} (Inbound)"""; Flags: runhidden; RunOnceId: "DelFwRulePNSVerI"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler v{#MyAppVersion} (Outbound)"""; Flags: runhidden; RunOnceId: "DelFwRulePNSVerO"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler TCP 9988"""; Flags: runhidden; RunOnceId: "DelFwRulePNSPortTCP"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler TCP 9989"""; Flags: runhidden; RunOnceId: "DelFwRulePNSPortTCP9989"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler TCP 9990"""; Flags: runhidden; RunOnceId: "DelFwRulePNSPortTCP9990"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler UDP 9985"""; Flags: runhidden; RunOnceId: "DelFwRulePNSPortUDP"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler UDP 9986"""; Flags: runhidden; RunOnceId: "DelFwRulePNSPortUDP9986"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler v{#MyAppVersion} TCP 9988"""; Flags: runhidden; RunOnceId: "DelFwRulePNSPortVerTCP"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler v{#MyAppVersion} TCP 9989"""; Flags: runhidden; RunOnceId: "DelFwRulePNSPortVerTCP9989"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler v{#MyAppVersion} TCP 9990"""; Flags: runhidden; RunOnceId: "DelFwRulePNSPortVerTCP9990"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler v{#MyAppVersion} UDP 9985"""; Flags: runhidden; RunOnceId: "DelFwRulePNSPortVerUDP"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""PowerNetworkScheduler v{#MyAppVersion} UDP 9986"""; Flags: runhidden; RunOnceId: "DelFwRulePNSPortVerUDP9986"

[UninstallDelete]
Type: files; Name: "{autodesktop}\{#MyAppName}.lnk"
Type: files; Name: "{userdesktop}\{#MyAppName}.lnk"
Type: files; Name: "{app}\*.log"
Type: files; Name: "{app}\*.tmp"
Type: files; Name: "{app}\*.old_*"
Type: dirifempty; Name: "{app}"

[Code]
var
  CleanInstallSelected: Boolean;
  DesktopShortcutCheck: TNewCheckBox;
  FinishedLayoutAdjusted: Boolean;

function IsKoreanUI(): Boolean;
begin
  Result := (ActiveLanguage = 'korean');
end;

function ShouldAutoRelaunchApp(const AppExeName: String): Boolean;
var
  ReqApp: String;
begin
  Result := False;
  if not WizardSilent() then
    Exit;
  if ExpandConstant('{param:relaunch|0}') <> '1' then
    Exit;
  ReqApp := ExpandConstant('{param:relaunchapp|PowerNetworkScheduler.exe}');
  Result := (CompareText(ReqApp, AppExeName) = 0);
end;

procedure ForceKillProcess(const ExeName: String);
var
  ResultCode: Integer;
  BaseName: String;
begin
  BaseName := ChangeFileExt(ExeName, '');
  Exec(ExpandConstant('{cmd}'), '/c taskkill.exe /F /T /IM "' + ExeName + '" >nul 2>&1', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('powershell.exe', '-NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Get-Process -Name ''' + BaseName + ''' -ErrorAction SilentlyContinue | Stop-Process -Force"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec(ExpandConstant('{cmd}'), '/c wmic process where "name=''' + ExeName + '''" call terminate >nul 2>&1', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

procedure KillAllSchedulerProcesses();
begin
  ForceKillProcess('PowerNetworkScheduler.exe');
  Sleep(250);
end;

procedure UnlockFileLock(const TargetExe: String);
var
  I: Integer;
  TempOldFile: String;
begin
  if not FileExists(TargetExe) then
    Exit;

  for I := 1 to 15 do
  begin
    TempOldFile := TargetExe + '.old_' + IntToStr(I);
    if FileExists(TempOldFile) then
      DeleteFile(TempOldFile);

    if RenameFile(TargetExe, TempOldFile) then
    begin
      DeleteFile(TempOldFile);
      Break;
    end;
    Sleep(150);
  end;
end;

procedure UnlockDirectoryBinaries(const TargetDir: String);
begin
  if (TargetDir = '') or (not DirExists(TargetDir)) then
    Exit;

  UnlockFileLock(AddBackslash(TargetDir) + '{#MyAppExeName}');
end;

function QueryUninstallPath(const RootKey: Integer; const SubKey: String; var OutPath, OutUninst: String): Boolean;
begin
  Result := False;
  OutPath := '';
  OutUninst := '';

  if not RegKeyExists(RootKey, SubKey) then
    Exit;

  if not RegQueryStringValue(RootKey, SubKey, 'Inno Setup: App Path', OutPath) then
    RegQueryStringValue(RootKey, SubKey, 'InstallLocation', OutPath);

  if not RegQueryStringValue(RootKey, SubKey, 'QuietUninstallString', OutUninst) then
    RegQueryStringValue(RootKey, SubKey, 'UninstallString', OutUninst);

  if (OutPath = '') and (OutUninst <> '') then
    OutPath := ExtractFileDir(RemoveQuotes(OutUninst));

  Result := (OutPath <> '') or (OutUninst <> '');
end;

function GetExistingInstallInfo(var PrevPath, PrevUninst: String): Boolean;
var
  KeyInnoGuid: String;
begin
  Result := False;
  PrevPath := '';
  PrevUninst := '';

  KeyInnoGuid := 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{8E4D2A19-6B31-4C88-A745-9D1E2F3B8420}_is1';

  if QueryUninstallPath(HKLM, KeyInnoGuid, PrevPath, PrevUninst) or
     QueryUninstallPath(HKCU, KeyInnoGuid, PrevPath, PrevUninst) then
  begin
    Result := True;
    Exit;
  end;

  if IsWin64 then
  begin
    if QueryUninstallPath(HKLM32, KeyInnoGuid, PrevPath, PrevUninst) or
       QueryUninstallPath(HKCU32, KeyInnoGuid, PrevPath, PrevUninst) then
    begin
      Result := True;
      Exit;
    end;
  end;

  if DirExists(ExpandConstant('{autopf}\{#MyAppName}')) and
     (FileExists(ExpandConstant('{autopf}\{#MyAppName}\{#MyAppExeName}')) or
      FileExists(ExpandConstant('{autopf}\{#MyAppName}\unins000.exe'))) then
  begin
    PrevPath := ExpandConstant('{autopf}\{#MyAppName}');
    Result := True;
  end;
end;

procedure SilentExec(const CommandLine: String);
var
  ResultCode: Integer;
begin
  Exec(ExpandConstant('{cmd}'), '/c ' + CommandLine, '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

procedure RegisterFirewallRulesSilently();
var
  AppDir, SchedExe, Ver: String;
begin
  AppDir := ExpandConstant('{app}');
  SchedExe := AddBackslash(AppDir) + '{#MyAppExeName}';
  Ver := '{#MyAppVersion}';

  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler (Inbound)" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler (Outbound)" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' (Inbound)" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' (Outbound)" >nul 2>&1');

  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler TCP 9988" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler TCP 9989" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler TCP 9990" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler UDP 9985" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler UDP 9986" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' TCP 9988" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' TCP 9989" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' TCP 9990" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' UDP 9985" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' UDP 9986" >nul 2>&1');

  if FileExists(SchedExe) then
  begin
    SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler (Inbound)" dir=in action=allow program="' + SchedExe + '" enable=yes profile=any >nul 2>&1');
    SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler (Outbound)" dir=out action=allow program="' + SchedExe + '" enable=yes profile=any >nul 2>&1');
    SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler v' + Ver + ' (Inbound)" dir=in action=allow program="' + SchedExe + '" enable=yes profile=any >nul 2>&1');
    SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler v' + Ver + ' (Outbound)" dir=out action=allow program="' + SchedExe + '" enable=yes profile=any >nul 2>&1');
  end;

  SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler TCP 9988" dir=in action=allow protocol=TCP localport=9988 enable=yes profile=any >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler TCP 9989" dir=in action=allow protocol=TCP localport=9989 enable=yes profile=any >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler TCP 9990" dir=in action=allow protocol=TCP localport=9990 enable=yes profile=any >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler UDP 9985" dir=in action=allow protocol=UDP localport=9985 enable=yes profile=any >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler UDP 9986" dir=in action=allow protocol=UDP localport=9986 enable=yes profile=any >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler v' + Ver + ' TCP 9988" dir=in action=allow protocol=TCP localport=9988 enable=yes profile=any >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler v' + Ver + ' TCP 9989" dir=in action=allow protocol=TCP localport=9989 enable=yes profile=any >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler v' + Ver + ' TCP 9990" dir=in action=allow protocol=TCP localport=9990 enable=yes profile=any >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler v' + Ver + ' UDP 9985" dir=in action=allow protocol=UDP localport=9985 enable=yes profile=any >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall add rule name="PowerNetworkScheduler v' + Ver + ' UDP 9986" dir=in action=allow protocol=UDP localport=9986 enable=yes profile=any >nul 2>&1');
end;

procedure RemoveFirewallRulesSilently();
var
  Ver: String;
begin
  Ver := '{#MyAppVersion}';
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler (Inbound)" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler (Outbound)" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' (Inbound)" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' (Outbound)" >nul 2>&1');

  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler TCP 9988" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler TCP 9989" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler TCP 9990" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler UDP 9985" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler UDP 9986" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' TCP 9988" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' TCP 9989" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' TCP 9990" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' UDP 9985" >nul 2>&1');
  SilentExec('netsh.exe advfirewall firewall delete rule name="PowerNetworkScheduler v' + Ver + ' UDP 9986" >nul 2>&1');
end;

function InitializeSetup(): Boolean;
var
  PrevPath, PrevUninst, UninstExe: String;
  PromptMsg: String;
  UserChoice, ResultCode: Integer;
begin
  Result := True;
  CleanInstallSelected := False;
  FinishedLayoutAdjusted := False;

  KillAllSchedulerProcesses();

  if GetExistingInstallInfo(PrevPath, PrevUninst) then
  begin
    if PrevPath <> '' then
      UnlockDirectoryBinaries(PrevPath);

    if not WizardSilent() then
    begin
      if IsKoreanUI() then
      begin
        PromptMsg :=
          '[기존 버전 설치 감지]' + #13#10#13#10 +
          '이 PC에 이미 PowerNetworkScheduler가 설치되어 있습니다.' + #13#10 +
          '  설치 경로: ' + PrevPath + #13#10#13#10 +
          '기존 앱을 먼저 삭제한 뒤 새로 설치(클린 설치)하시겠습니까?' + #13#10#13#10 +
          '  • [예 (Yes)]     : 기존 앱 삭제 후 새로 설치 (권장)' + #13#10 +
          '  • [아니오 (No)]  : 기존 파일 위에 덮어쓰기(업그레이드) 설치' + #13#10 +
          '  • [취소 (Cancel)]: 설치 취소';
      end
      else
      begin
        PromptMsg :=
          '[Existing Installation Detected]' + #13#10#13#10 +
          'PowerNetworkScheduler is already installed on this computer.' + #13#10 +
          '  Location: ' + PrevPath + #13#10#13#10 +
          'Would you like to uninstall the existing version before installing?' + #13#10#13#10 +
          '  - [Yes]    : Uninstall existing app first, then clean install (Recommended)' + #13#10 +
          '  - [No]     : Overwrite / upgrade over existing installation' + #13#10 +
          '  - [Cancel] : Exit setup';
      end;

      UserChoice := MsgBox(PromptMsg, mbConfirmation, MB_YESNOCANCEL);
      if UserChoice = IDYES then
        CleanInstallSelected := True
      else if UserChoice = IDCANCEL then
      begin
        Result := False;
        Exit;
      end;
    end
    else
    begin
      if (ExpandConstant('{param:clean|0}') = '1') or (ExpandConstant('{param:cleaninstall|0}') = '1') then
        CleanInstallSelected := True;
    end;

    if CleanInstallSelected then
    begin
      UninstExe := '';
      if PrevPath <> '' then
      begin
        if FileExists(AddBackslash(PrevPath) + 'unins000.exe') then
          UninstExe := AddBackslash(PrevPath) + 'unins000.exe'
        else if FileExists(AddBackslash(PrevPath) + 'unins001.exe') then
          UninstExe := AddBackslash(PrevPath) + 'unins001.exe';
      end;

      if UninstExe <> '' then
      begin
        Exec(UninstExe, '/SILENT /VERYSILENT /SUPPRESSMSGBOXES /NORESTART', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
        Sleep(800);
      end
      else if PrevUninst <> '' then
      begin
        Exec(ExpandConstant('{cmd}'), '/c ' + PrevUninst + ' --silent', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
        Sleep(800);
      end;

      if PrevPath <> '' then
        UnlockDirectoryBinaries(PrevPath);
    end;
  end;
end;

procedure InitializeWizard();
begin
  DesktopShortcutCheck := TNewCheckBox.Create(WizardForm);
  DesktopShortcutCheck.Parent := WizardForm.FinishedPage;
  DesktopShortcutCheck.Caption := ExpandConstant('{cm:CreateDesktopIcon}');
  DesktopShortcutCheck.Checked := True;
  DesktopShortcutCheck.Visible := False;
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := False;
  if (not WizardSilent()) and (PageID = wpSelectTasks) then
    Result := True;
end;

procedure CurPageChanged(CurPageID: Integer);
var
  OffsetY: Integer;
begin
  if (CurPageID = wpFinished) and (not WizardSilent()) and (DesktopShortcutCheck <> nil) then
  begin
    DesktopShortcutCheck.Left := WizardForm.RunList.Left;
    DesktopShortcutCheck.Width := WizardForm.RunList.Width;
    DesktopShortcutCheck.Height := ScaleY(20);

    if not FinishedLayoutAdjusted then
    begin
      FinishedLayoutAdjusted := True;
      DesktopShortcutCheck.Top := WizardForm.RunList.Top;
      OffsetY := ScaleY(24);
      if WizardForm.RunList.Visible then
      begin
        WizardForm.RunList.Top := WizardForm.RunList.Top + OffsetY;
        if WizardForm.RunList.Height > OffsetY + ScaleY(20) then
          WizardForm.RunList.Height := WizardForm.RunList.Height - OffsetY;
      end;
    end;
    DesktopShortcutCheck.Visible := True;
  end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  TargetDir, PromptMsg: String;
  DesktopLnk, UserDesktopLnk: String;
  UserChoice: Integer;
begin
  Result := True;
  if CurPageID = wpSelectDir then
  begin
    TargetDir := WizardDirValue;
    if (not CleanInstallSelected) and DirExists(TargetDir) and FileExists(AddBackslash(TargetDir) + '{#MyAppExeName}') then
    begin
      if IsKoreanUI() then
      begin
        PromptMsg :=
          '선택하신 폴더에 이미 PowerNetworkScheduler 프로그램 파일이 존재합니다.' + #13#10#13#10 +
          '  대상 경로: ' + TargetDir + #13#10#13#10 +
          '기존 파일을 덮어쓰기(업그레이드)하여 설치를 계속하시겠습니까?';
      end
      else
      begin
        PromptMsg :=
          'PowerNetworkScheduler already exists in the selected folder.' + #13#10#13#10 +
          '  Target folder: ' + TargetDir + #13#10#13#10 +
          'Overwrite existing files and continue installation?';
      end;
      UserChoice := MsgBox(PromptMsg, mbConfirmation, MB_OKCANCEL);
      if UserChoice <> IDOK then
      begin
        Result := False;
        Exit;
      end;
    end;
  end
  else if CurPageID = wpFinished then
  begin
    DesktopLnk := ExpandConstant('{autodesktop}\{#MyAppName}.lnk');
    UserDesktopLnk := ExpandConstant('{userdesktop}\{#MyAppName}.lnk');

    if (DesktopShortcutCheck <> nil) and (not DesktopShortcutCheck.Checked) then
    begin
      if FileExists(DesktopLnk) then DeleteFile(DesktopLnk);
      if FileExists(UserDesktopLnk) then DeleteFile(UserDesktopLnk);
    end
    else if (DesktopShortcutCheck <> nil) and DesktopShortcutCheck.Checked then
    begin
      if not FileExists(DesktopLnk) then
      begin
        CreateShellLink(
          DesktopLnk,
          '{#MyAppName}',
          ExpandConstant('{app}\{#MyAppExeName}'),
          '',
          ExpandConstant('{app}'),
          ExpandConstant('{app}\PowerController.ico'),
          0,
          SW_SHOWNORMAL
        );
      end;
    end;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssInstall then
  begin
    KillAllSchedulerProcesses();
    UnlockDirectoryBinaries(ExpandConstant('{app}'));
  end
  else if CurStep = ssPostInstall then
  begin
    RegisterFirewallRulesSilently();
  end;
end;

function InitializeUninstall(): Boolean;
begin
  KillAllSchedulerProcesses();
  UnlockDirectoryBinaries(ExpandConstant('{app}'));
  Result := True;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
  begin
    KillAllSchedulerProcesses();
    UnlockDirectoryBinaries(ExpandConstant('{app}'));
  end
  else if CurUninstallStep = usPostUninstall then
  begin
    RemoveFirewallRulesSilently();
  end;
end;
