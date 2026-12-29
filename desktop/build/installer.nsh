; .sh3d belongs to Sweet Home 3D. This program is only added to "open with", which leaves alone what a double click does.
!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Classes\SourHouse3D.sh3d" "" "Sweet Home 3D"
  WriteRegStr SHELL_CONTEXT "Software\Classes\SourHouse3D.sh3d\DefaultIcon" "" "$appExe,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\SourHouse3D.sh3d\shell\open\command" "" '"$appExe" "%1"'
  WriteRegNone SHELL_CONTEXT "Software\Classes\.sh3d\OpenWithProgids" "SourHouse3D.sh3d"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
!macro customUnInstall
  DeleteRegKey SHELL_CONTEXT "Software\Classes\SourHouse3D.sh3d"
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.sh3d\OpenWithProgids" "SourHouse3D.sh3d"
!macroend
