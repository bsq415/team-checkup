@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在发布到 GitHub ...
git add -A
git diff --cached --quiet && (
  echo 没有需要发布的改动。
  pause
  exit /b 0
)
git commit -m "更新数据 %date% %time:~0,5%"
git push
if errorlevel 1 (
  echo.
  echo 发布失败：请检查网络，或在终端运行 gh auth login 重新登录 GitHub。
) else (
  echo.
  echo 发布成功！大约 1~2 分钟后网页更新：https://bsq415.github.io/team-checkup/
)
pause
