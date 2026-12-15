@echo off
chcp 65001 >nul
echo ============================================
echo   PMS - Project Management System (Windows)
echo ============================================
echo.

if not exist ".env" (
  if exist ".env.example" (
    copy ".env.example" ".env" >nul
    echo [INFO] Da tao file .env tu .env.example.
  )
)

if not exist "node_modules" (
  echo [1/3] Dang cai dat thu vien phu thuoc (npm install)...
  call npm install
  if errorlevel 1 (
    echo [LOI] Khong cai dat duoc thu vien. Vui long kiem tra Node.js >= 20.x.
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo [2/3] Dang build giao dien Production va PWA (npm run build)...
  call npm run build
  if errorlevel 1 (
    echo [LOI] Build that bai.
    pause
    exit /b 1
  )
)

echo [3/3] Dang khoi chay may chu PMS tai http://localhost:3000 ...
echo (Nhan Ctrl+C de dung may chu)
call npm start
pause
