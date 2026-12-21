; Atualização rápida. O instalador padrão fecha o app, apaga a versão antiga e só então descompacta a nova.
; Aqui a versão nova é descompactada ao lado, com o app ainda aberto. Quando fica pronta, o app fecha,
; as pastas trocam de nome (quase instantâneo) e ele abre de novo. O main.js espera o arquivo "pronto".

!include "getProcessInfo.nsh"
Var pid

!macro customCheckAppRunning
  !ifndef BUILD_UNINSTALLER
    ${if} ${isUpdated}
    ${andIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      !insertmacro trocaRapida
    ${endIf}
  !endif
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING
!macroend

!macro trocaRapida
  StrCpy $R8 "$INSTDIR-nova"
  StrCpy $R9 "$INSTDIR-antiga"
  StrCpy $launchLink "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  SetOutPath $PLUGINSDIR ; o instalador não pode ficar dentro da pasta que vai trocar de nome
  RMDir /r "$R8"
  RMDir /r "$R9"

  SetCompress off
  File /oname=$PLUGINSDIR\app-64.7z "${APP_64}"
  SetCompress "${COMPRESS}"
  SetOutPath "$R8"
  Nsis7z::Extract "$PLUGINSDIR\app-64.7z"
  ClearErrors
  File "/oname=${UNINSTALL_FILENAME}" "${UNINSTALLER_OUT_FILE}"
  SetOutPath $PLUGINSDIR

  ; Não descompactou inteira (disco cheio, por exemplo): fica na versão que já estava.
  ${if} ${Errors}
  ${orIfNot} ${FileExists} "$R8\${APP_EXECUTABLE_FILENAME}"
  ${orIfNot} ${FileExists} "$R8\resources\app.asar"
    RMDir /r "$R8"
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
    SetErrorLevel 2
    Quit
  ${endIf}

  !insertmacro copyFile "$EXEPATH" "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  FileOpen $0 "$R8\pronto" w
  FileClose $0

  ; Enquanto o app está aberto, o Windows não deixa a pasta trocar de nome. Tenta por até 30 segundos.
  StrCpy $R7 0
  ${do}
    ClearErrors
    Rename "$INSTDIR" "$R9"
    ${ifNot} ${Errors}
      Rename "$R8" "$INSTDIR"
      ${ifNot} ${Errors}
        Delete "$INSTDIR\pronto"
        ; O nome do app mudou: os atalhos antigos ganham o nome novo e continuam no mesmo lugar.
        ${if} $oldStartMenuLink != $newStartMenuLink
        ${andIf} ${FileExists} "$oldStartMenuLink"
          Rename "$oldStartMenuLink" "$newStartMenuLink"
          WinShell::UninstShortcut "$oldStartMenuLink"
          WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
        ${endIf}
        ${if} $oldDesktopLink != $newDesktopLink
        ${andIf} ${FileExists} "$oldDesktopLink"
          Rename "$oldDesktopLink" "$newDesktopLink"
          WinShell::UninstShortcut "$oldDesktopLink"
          WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
          System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
        ${endIf}
        ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "--updated"
        !insertmacro registryAddInstallInfo
        RMDir /r "$R9"
        !insertmacro quitSuccess
      ${endIf}
      Rename "$R9" "$INSTDIR"
    ${endIf}
    Sleep 100
    IntOp $R7 $R7 + 1
  ${loopUntil} $R7 >= 300

  ; Algo prendeu a pasta: segue pelo caminho padrão, mais lento.
  RMDir /r "$R8"
  ClearErrors
!macroend
