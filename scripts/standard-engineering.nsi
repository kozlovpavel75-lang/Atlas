Unicode true
!include "x64.nsh"
!define PRODUCT "ATLAS Engineering"
!define ARP "Software\Microsoft\Windows\CurrentVersion\Uninstall\AtlasEngineering"
Name "${PRODUCT}"
OutFile "${SETUP}"
InstallDir "$LOCALAPPDATA\Programs\ATLAS Engineering"
RequestExecutionLevel user
SetCompressor /SOLID lzma

Page directory
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Function .onInit
  SetShellVarContext current
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "ATLAS Engineering requires Windows x64."
    Abort
  ${EndIf}
  ReadRegStr $0 HKCU "${ARP}" "InstallLocation"
  StrCmp $0 "" +2
  StrCpy $INSTDIR $0
FunctionEnd

Section "ATLAS Engineering"
  IfFileExists "$INSTDIR\portable.mode" 0 +3
  MessageBox MB_ICONSTOP "Choose a different folder. This folder contains ATLAS Portable."
  Abort
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\ATLAS Engineering.lnk" "$INSTDIR\ATLAS.exe"
  WriteRegStr HKCU "${ARP}" "DisplayName" "${PRODUCT}"
  WriteRegStr HKCU "${ARP}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${ARP}" "Publisher" "ATLAS"
  WriteRegStr HKCU "${ARP}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${ARP}" "DisplayIcon" "$INSTDIR\ATLAS.exe"
  WriteRegStr HKCU "${ARP}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${ARP}" "NoModify" 1
  WriteRegDWORD HKCU "${ARP}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  !include "${UNINSTALL_MANIFEST}"
  Delete "$SMPROGRAMS\ATLAS Engineering.lnk"
  Delete "$INSTDIR\Uninstall.exe"
  DeleteRegKey HKCU "${ARP}"
  RMDir "$INSTDIR"
SectionEnd
