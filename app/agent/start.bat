@echo off
chcp 65001 >nul
cd /d "%~dp0"
title TESTERA
where py >nul 2>nul && (set PY=py -3) || (set PY=python)
%PY% --version >nul 2>nul || (echo Python is not installed. Install it from python.org and tick "Add to PATH". & pause & exit /b 1)
if not exist config.json (echo config.json is missing. Download it from TESTERA settings into this folder. & pause & exit /b 1)
if not exist venv\Scripts\python.exe (echo First run: preparing, please wait... & %PY% -m venv venv)
if not exist venv\ready.txt (
  venv\Scripts\python.exe -m pip install --upgrade pip
  venv\Scripts\python.exe -m pip install -r requirements.txt || (echo Install failed. Check the internet and run again. & pause & exit /b 1)
  echo ok> venv\ready.txt
)
:run
venv\Scripts\python.exe testera_agent.py
echo Restarting in 5 seconds...
timeout /t 5 >nul
goto run
