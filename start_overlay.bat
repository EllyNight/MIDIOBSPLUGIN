@echo off
setlocal
chcp 65001 > nul
title MIDI-Overlay Local Server (127.0.0.1:8765)

cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo [오류] .venv 가상환경을 찾을 수 없습니다.
    echo 프로젝트 루트에서 가상환경^(.venv^)과 requirements.txt 설치 후 다시 실행하세요.
    echo.
    pause
    exit /b 1
)

netstat -ano | findstr /R /C:"127\.0\.0\.1:8765 .*LISTENING" /C:"0\.0\.0\.0:8765 .*LISTENING" /C:"\[::\]:8765 .*LISTENING" > nul
if not errorlevel 1 (
    echo ========================================================
    echo   MIDI-Overlay 서버가 이미 8765 포트에서 실행 중입니다.
    echo   중복 실행을 방지하기 위해 이 창을 종료합니다.
    echo ========================================================
    echo   - 컨트롤 패널 : http://127.0.0.1:8765/control
    echo   - 오버레이    : http://127.0.0.1:8765/overlay
    echo.
    pause
    exit /b 0
)

echo ========================================================
echo   MIDI-Overlay 로컬 서버를 시작합니다...
echo ========================================================
echo   - 컨트롤 패널          : http://127.0.0.1:8765/control
echo   - 오버레이 (기본)      : http://127.0.0.1:8765/overlay
echo   - 오버레이 (직접 크기) : http://127.0.0.1:8765/overlay?mode=compact^&fit=1
echo.
echo   종료 방법: 이 창에서 Ctrl + C 를 누르거나 창을 닫으세요.
echo ========================================================
echo.

".venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8765
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if not "%EXIT_CODE%"=="0" (
    echo [오류] 서버가 비정상 종료되었습니다. ^(종료 코드: %EXIT_CODE%^)
    echo 위 로그를 확인한 뒤 아무 키나 눌러 창을 닫으세요.
    pause
)

exit /b %EXIT_CODE%
