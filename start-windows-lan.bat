@echo off
chcp 65001 >nul
title Robo-Loop Speedway Server (LAN)
cd /d "%~dp0"

echo ====================================================
echo   Robo-Loop Speedway - ตัวเปิดเซิร์ฟเวอร์วง LAN
echo ====================================================

where node >nul 2>&1
if errorlevel 1 (
  echo [ผิดพลาด] ยังไม่ได้ติดตั้ง Node.js 18 บนเครื่องนี้
  echo กรุณาติดตั้ง Node.js 18 LTS (สำหรับ Windows 8.1) แล้วลองใหม่อีกครั้ง
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo กำลังติดตั้งแพ็กเกจครั้งแรก กรุณารอสักครู่...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [ผิดพลาด] ติดตั้งแพ็กเกจไม่สำเร็จ
    pause
    exit /b 1
  )
)

if not exist "dist\client\index.html" (
  echo กำลังสร้างไฟล์หน้าเว็บ (chrome109)...
  call npm run build
  if errorlevel 1 (
    echo [ผิดพลาด] build ไม่สำเร็จ
    pause
    exit /b 1
  )
)

if "%TEACHER_PASSWORD%"=="" (
  echo.
  echo [แจ้งเตือน] ยังไม่ได้ตั้งตัวแปรสภาพแวดล้อม TEACHER_PASSWORD
  echo หน้า /teacher จะถูกปิดการเข้าถึงจนกว่าจะตั้งค่า TEACHER_PASSWORD
  set /p TEACHER_PASSWORD=กรุณาตั้งรหัสผ่านหน้าคุณครูสำหรับรอบนี้ (กด Enter เพื่อเปิดเฉพาะหน้านักเรียน): 
)

echo.
echo กำลังเปิดเซิร์ฟเวอร์ Robo-Loop Speedway บนพอร์ต 3000...
echo (หาก Windows Firewall ถาม ให้กด Allow access)
echo.
if not "%TEACHER_PASSWORD%"=="" (
  start "" "http://localhost:3000/teacher"
)
node server/index.js
pause
