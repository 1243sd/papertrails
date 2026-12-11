@echo off
chcp 65001 >nul
title 圣诞小屋 · 测试台
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo 没找到 Node.js：先去 https://nodejs.org 装一个（选 LTS 版），装完重新双击这个文件。
  pause
  exit /b 1
)

if not exist node_modules (
  echo 第一次运行：正在安装依赖，大概一两分钟……
  call npm install
  if errorlevel 1 ( echo 安装失败，看上面的报错。 & pause & exit /b 1 )
)

echo 正在打包礼物版和公开版（改过东西也会用最新的）……
call npm run gift
if errorlevel 1 ( echo. & echo 打包或自检没通过，看上面打了 ✗ 的那几行。 & pause & exit /b 1 )
call npm run check >nul
if errorlevel 1 ( echo. & echo 公开版自检没通过：运行 npm run check 看是哪一项。 & pause & exit /b 1 )

echo.
echo 正在打开测试台……
node scripts/tester/server.mjs
pause
