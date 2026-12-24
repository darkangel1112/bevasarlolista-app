@echo off
chcp 65001 >nul
setlocal

cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
    echo Hiba: A Python nincs telepítve vagy nincs a PATH-ban.
    echo Töltsd le a python.org oldalról, és pipáld be az "Add Python to PATH" opciót.
    pause
    exit /b 1
)

if not exist ".env" if exist ".env.example" (
    copy ".env.example" ".env" >nul
    echo Létrejött a .env fájl a .env.example alapján. Igény szerint szerkeszd.
)

if not exist "data" mkdir "data"

echo Bevásárlólista szerver indítása...
python server.py

echo.
echo A szerver leállt.
pause
