import {
  FIREWALL_PORT_RULES,
  NATIVE_DLL_FILES,
  SCRIPT_METADATA,
  type ScriptTemplateContext,
} from './scriptShared';

export function buildInnoMetadataSection(ctx: ScriptTemplateContext): string {
  const { isEn, safeName, appVersion } = ctx;
  const languagesBlock = isEn
    ? `Name: "english"; MessagesFile: "compiler:Default.isl"; LicenseFile: "docs\\LICENSE_en.txt"
Name: "korean"; MessagesFile: "compiler:Languages\\Korean.isl"; LicenseFile: "docs\\LICENSE_ko.txt"`
    : `Name: "korean"; MessagesFile: "compiler:Languages\\Korean.isl"; LicenseFile: "docs\\LICENSE_ko.txt"
Name: "english"; MessagesFile: "compiler:Default.isl"; LicenseFile: "docs\\LICENSE_en.txt"`;

  return `; ===============================================================================
; ${safeName} v${appVersion} — ${isEn ? 'Inno Setup 6 Compiler Script' : 'Inno Setup 6 설치 마법사 컴파일 스크립트'}
; ${isEn ? 'Flow: Kill Running App -> Uninstall/Overwrite Prompt -> License -> Install -> Desktop Shortcut Check -> Launch' : '진행 순서: 기존 앱 강제 종료 -> 설치됨 감지 시 삭제/덮어쓰기 질의 -> 라이선스 선언 -> 설치 -> 바탕화면 바로가기 체크 -> 앱 실행'}
; ${isEn ? `Developer/Copyright: ${SCRIPT_METADATA.author} | Company: ${SCRIPT_METADATA.companyEn} (${SCRIPT_METADATA.companyUrl})` : `개발자/저작권: ${SCRIPT_METADATA.author} | 소속회사: ${SCRIPT_METADATA.companyKo} (${SCRIPT_METADATA.companyUrl})`}
; ${isEn ? `GitHub: ${SCRIPT_METADATA.githubUrl} | Official Blog: ${SCRIPT_METADATA.blogUrl}` : `GitHub 저장소: ${SCRIPT_METADATA.githubUrl} | 공식 구글 블로그: ${SCRIPT_METADATA.blogUrl}`}
; ===============================================================================

#ifndef MyAppVersion
#define MyAppVersion "${appVersion}"
#endif

#define MyAppName "${safeName}"
#define MyAppPublisher "${SCRIPT_METADATA.publisher}"
#define MyAppURL "${SCRIPT_METADATA.companyUrl}"
#define MyAppSupportURL "${SCRIPT_METADATA.githubUrl}"
#define MyAppUpdatesURL "${SCRIPT_METADATA.blogUrl}"
#define MyAppExeName "${safeName}.exe"

[Setup]
; ${isEn ? 'Uniquely identifies this application in Windows Add/Remove Programs (Apps & Features)' : 'Windows 프로그램 추가/제거(설치된 앱) 목록에서 이 앱을 고유하게 식별하는 GUID'}
AppId={{${SCRIPT_METADATA.innoAppId}}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} v{#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppSupportURL}
AppUpdatesURL={#MyAppUpdatesURL}
DefaultDirName={autopf}\\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
AllowNoIcons=yes
LicenseFile=${isEn ? 'docs\\LICENSE_en.txt' : 'docs\\LICENSE_ko.txt'}
OutputDir=dist
OutputBaseFilename=${safeName}_Setup_v{#MyAppVersion}
SetupIconFile=${safeName}.ico
; ${isEn ? 'Formal Windows Add/Remove Programs registration directives' : 'Windows 프로그램 추가/제거 정식 등록 지시어'}
Uninstallable=yes
CreateUninstallRegKey=yes
UninstallDisplayName={#MyAppName} v{#MyAppVersion}
UninstallDisplayIcon={app}\\{#MyAppExeName}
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
; ${isEn ? 'Windows File Properties (Details Tab) Version Metadata' : 'Windows 파일 속성 > 자세히 탭 버전 메타데이터 설정'}
; ===============================================================================
VersionInfoVersion={#MyAppVersion}.0
VersionInfoTextVersion={#MyAppVersion}
VersionInfoCompany=${SCRIPT_METADATA.companyKo} (${SCRIPT_METADATA.companyUrl})
VersionInfoDescription=${isEn ? `${safeName} - Smart System Power & Remote Shutdown Setup Wizard` : `${safeName} - 스마트 시스템 전원 제어 및 원격 종료 예약 설치 마법사`}
VersionInfoCopyright=${SCRIPT_METADATA.copyright}
VersionInfoProductName={#MyAppName} - Smart Shutdown Agent
VersionInfoProductVersion={#MyAppVersion}.0
VersionInfoProductTextVersion={#MyAppVersion}
VersionInfoOriginalFileName=${safeName}_Setup_v{#MyAppVersion}.exe

[Languages]
; ${isEn ? 'Primary language listed first determines the default wizard language' : '상단에 배치된 언어가 설치 마법사의 기본 언어로 우선 적용됩니다'}
${languagesBlock}

[CustomMessages]
; ${isEn ? 'Localized checkbox prompts for shortcuts, startup, and post-install launch' : '바탕화면 바로가기, 시작 프로그램 등록 및 앱 실행 옵션 다국어 메시지'}
english.CreateDesktopIcon=Create a &desktop shortcut
english.CreateStartupIcon=Register to start automatically with &Windows
english.LaunchProgram=Launch ${safeName} now
english.AdditionalTasksGroup=Additional tasks:
korean.CreateDesktopIcon=바탕 화면에 바로가기 아이콘 생성(&D)
korean.CreateStartupIcon=Windows 시작 시 자동 실행 등록(&S)
korean.LaunchProgram=${safeName} 지금 바로 실행하기(&R)
korean.AdditionalTasksGroup=추가 작업 선택:

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalTasksGroup}"
Name: "startupicon"; Description: "{cm:CreateStartupIcon}"; GroupDescription: "{cm:AdditionalTasksGroup}"; Flags: unchecked`;
}

export function buildInnoFilesAndFirewallSection(ctx: ScriptTemplateContext): string {
  const { isEn, safeName } = ctx;
  const dllLines = NATIVE_DLL_FILES.map(
    (dll) => `Source: "${dll}"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist`
  ).join('\n');

  const fwAddLines = FIREWALL_PORT_RULES.map(
    ({ protocol, port }) =>
      `Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""${safeName} ${protocol} ${port}"" dir=in action=allow protocol=${protocol} localport=${port} enable=yes profile=any"; Flags: runhidden`
  ).join('\n');

  const fwDeleteLines = FIREWALL_PORT_RULES.map(
    ({ protocol, port, deleteRunOnceId }) =>
      `Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""${safeName} ${protocol} ${port}"""; Flags: runhidden; RunOnceId: "${deleteRunOnceId}"`
  ).join('\n');

  return `[Files]
; ${isEn ? '1. Unpacked PyInstaller multi-file directory distribution (--onedir)' : '1. PyInstaller 폴더형 개별 파일 배포 트리 (--onedir 출력물)'}
Source: "dist\\${safeName}\\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs skipifsourcedoesntexist

; ${isEn ? '2. Standalone single-file binaries & enterprise network commander' : '2. 단독 실행 바이너리 및 사내 네트워크 통합 제어 타워'}
Source: "dist\\${safeName}.exe"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "dist\\PowerNetworkScheduler.exe"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "dist\\ApplySharedSchedules.exe"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist

; ${isEn ? '3. Native C/C++ DLL engines, runtime scripts, icons, and EULA documents' : '3. 순수 창작 C/C++ 네이티브 DLL 엔진, 보조 스크립트, 아이콘 및 라이선스 문서'}
${dllLines}
Source: "native_bridge.py"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "${safeName}.ico"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "${safeName}.png"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "docs\\LICENSE_en.txt"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "docs\\LICENSE_ko.txt"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist

[Icons]
; ${isEn ? 'Start Menu, Desktop, and Windows Startup shortcuts' : '시작 메뉴, 바탕화면 및 Windows 시작프로그램 바로가기 생성'}
Name: "{group}\\{#MyAppName}"; Filename: "{app}\\{#MyAppExeName}"; IconFilename: "{app}\\${safeName}.ico"
Name: "{group}\\{cm:ProgramOnTheWeb,{#MyAppName}}"; Filename: "{#MyAppURL}"
Name: "{group}\\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\\{#MyAppName}"; Filename: "{app}\\{#MyAppExeName}"; IconFilename: "{app}\\${safeName}.ico"; Tasks: desktopicon
Name: "{autostartup}\\{#MyAppName}"; Filename: "{app}\\{#MyAppExeName}"; Parameters: "--startup --tray"; Tasks: startupicon

[Run]
; ${isEn ? 'Silently pre-register Windows Defender Firewall rules for TCP 9988/9989/9990 & UDP 9985/9986' : '설치 중 Windows 방화벽 팝업 차단을 위해 TCP 9988/9989/9990 및 UDP 9985/9986 규칙을 무음 사전 등록'}
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""${safeName} (Inbound)"" dir=in action=allow program=""{app}\\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden
Filename: "netsh"; Parameters: "advfirewall firewall add rule name=""${safeName} (Outbound)"" dir=out action=allow program=""{app}\\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden
${fwAddLines}

; ${isEn ? 'Launch application checkbox on Finished page (postinstall)' : '설치 완료 화면에서 바로 앱 실행 체크박스 제공'}
Filename: "{app}\\{#MyAppExeName}"; Description: "{cm:LaunchProgram}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
; ${isEn ? 'Cleanly remove registered firewall rules on uninstall' : '프로그램 제거 시 등록했던 방화벽 예외 규칙을 모두 깔끔하게 삭제'}
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""${safeName} (Inbound)"""; Flags: runhidden; RunOnceId: "DelFwRuleIn"
Filename: "netsh"; Parameters: "advfirewall firewall delete rule name=""${safeName} (Outbound)"""; Flags: runhidden; RunOnceId: "DelFwRuleOut"
${fwDeleteLines}

[UninstallDelete]
Type: files; Name: "{autodesktop}\\{#MyAppName}.lnk"
Type: files; Name: "{userdesktop}\\{#MyAppName}.lnk"
Type: files; Name: "{app}\\*.log"
Type: files; Name: "{app}\\*.tmp"
Type: dirifempty; Name: "{app}"`;
}
