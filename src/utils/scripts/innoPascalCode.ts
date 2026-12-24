import { SCRIPT_METADATA, type ScriptTemplateContext } from './scriptShared';

export function buildInnoPascalCodeSection(ctx: ScriptTemplateContext): string {
  const { isEn, safeName } = ctx;
  return `[Code]
var
  CleanInstallSelected: Boolean;
  DesktopShortcutCheck: TNewCheckBox;
  FinishedLayoutAdjusted: Boolean;

// ${isEn ? '1. Force-terminate running processes before checking or overwriting' : '1단계: 기존 실행 중인 앱을 강제 종료하고 파일 잠금을 해제'}
procedure ForceKillProcess(const ExeName: String);
var
  ResultCode: Integer;
  BaseName: String;
begin
  BaseName := ChangeFileExt(ExeName, '');
  Exec(ExpandConstant('{cmd}'), '/c taskkill.exe /F /T /IM "' + ExeName + '" >nul 2>&1', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('powershell.exe', '-NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Get-Process -Name ''' + BaseName + ''' -ErrorAction SilentlyContinue | Stop-Process -Force"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

procedure KillAllPowerProcesses();
begin
  ForceKillProcess('{#MyAppExeName}');
  ForceKillProcess('PowerNetworkScheduler.exe');
  ForceKillProcess('ApplySharedSchedules.exe');
  Sleep(250);
end;

function QueryUninstallPath(const RootKey: Integer; const SubKey: String; var OutPath, OutUninst: String): Boolean;
begin
  Result := False;
  OutPath := '';
  OutUninst := '';
  if not RegKeyExists(RootKey, SubKey) then Exit;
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
  KeyGuid, KeyLegacy: String;
begin
  Result := False;
  PrevPath := '';
  PrevUninst := '';
  KeyGuid := 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{${SCRIPT_METADATA.innoAppId}}_is1';
  KeyLegacy := 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{#MyAppName}';

  if QueryUninstallPath(HKLM, KeyGuid, PrevPath, PrevUninst) or
     QueryUninstallPath(HKCU, KeyGuid, PrevPath, PrevUninst) or
     QueryUninstallPath(HKCU, KeyLegacy, PrevPath, PrevUninst) or
     QueryUninstallPath(HKLM, KeyLegacy, PrevPath, PrevUninst) then
  begin
    Result := True;
    Exit;
  end;
end;

// ${isEn ? '2. Prompt Uninstall (Clean) vs Overwrite when previous install is found' : '2단계: 기존 설치 감지 시 삭제 후 재설치 / 덮어쓰기 선택 질의 후 라이선스 단계로 진입'}
function InitializeSetup(): Boolean;
var
  PrevPath, PrevUninst, UninstExe, PromptMsg: String;
  UserChoice, ResultCode: Integer;
begin
  Result := True;
  CleanInstallSelected := False;
  FinishedLayoutAdjusted := False;
  KillAllPowerProcesses();

  if GetExistingInstallInfo(PrevPath, PrevUninst) then
  begin
    if not WizardSilent() then
    begin
      if ActiveLanguage = 'korean' then
        PromptMsg := '[기존 버전 설치 감지]' + #13#10#13#10 + '이미 설치된 {#MyAppName}가 감지되었습니다.' + #13#10 + '경로: ' + PrevPath + #13#10#13#10 + '• [예]: 기존 앱 삭제 후 새로 설치' + #13#10 + '• [아니오]: 기존 파일 위에 덮어쓰기 설치' + #13#10 + '• [취소]: 설치 중단'
      else
        PromptMsg := '[Existing Installation Detected]' + #13#10#13#10 + '{#MyAppName} is already installed at: ' + PrevPath + #13#10#13#10 + '- [Yes]: Uninstall existing version first (Clean Install)' + #13#10 + '- [No]: Overwrite / upgrade existing installation' + #13#10 + '- [Cancel]: Exit setup';

      UserChoice := MsgBox(PromptMsg, mbConfirmation, MB_YESNOCANCEL);
      if UserChoice = IDYES then CleanInstallSelected := True
      else if UserChoice = IDCANCEL then begin Result := False; Exit; end;
    end;

    if CleanInstallSelected then
    begin
      UninstExe := AddBackslash(PrevPath) + 'unins000.exe';
      if FileExists(UninstExe) then
      begin
        Exec(UninstExe, '/SILENT /VERYSILENT /SUPPRESSMSGBOXES /NORESTART', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
        Sleep(800);
      end
      else if PrevUninst <> '' then
      begin
        Exec(ExpandConstant('{cmd}'), '/c ' + PrevUninst + ' --silent', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
        Sleep(800);
      end;
    end;
  end;
end;

procedure InitializeWizard();
begin
  // ${isEn ? '5. Desktop shortcut checkbox rendered on Finished page right after installation' : '5단계: 설치 완료 화면(wpFinished)에 바탕화면 바로가기 체크박스 생성'}
  DesktopShortcutCheck := TNewCheckBox.Create(WizardForm);
  DesktopShortcutCheck.Parent := WizardForm.FinishedPage;
  DesktopShortcutCheck.Caption := ExpandConstant('{cm:CreateDesktopIcon}');
  DesktopShortcutCheck.Checked := True;
  DesktopShortcutCheck.Visible := False;
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := (not WizardSilent()) and (PageID = wpSelectTasks);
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
  DesktopLnk, UserDesktopLnk: String;
begin
  Result := True;
  if CurPageID = wpFinished then
  begin
    DesktopLnk := ExpandConstant('{autodesktop}\\{#MyAppName}.lnk');
    UserDesktopLnk := ExpandConstant('{userdesktop}\\{#MyAppName}.lnk');
    if (DesktopShortcutCheck <> nil) and (not DesktopShortcutCheck.Checked) then
    begin
      if FileExists(DesktopLnk) then DeleteFile(DesktopLnk);
      if FileExists(UserDesktopLnk) then DeleteFile(UserDesktopLnk);
    end
    else if (DesktopShortcutCheck <> nil) and DesktopShortcutCheck.Checked then
    begin
      if not FileExists(DesktopLnk) then
        CreateShellLink(DesktopLnk, '{#MyAppName}', ExpandConstant('{app}\\{#MyAppExeName}'), '', ExpandConstant('{app}'), ExpandConstant('{app}\\${safeName}.ico'), 0, SW_SHOWNORMAL);
    end;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssInstall then
    KillAllPowerProcesses();
end;

function InitializeUninstall(): Boolean;
begin
  KillAllPowerProcesses();
  Result := True;
end;`;
}
