# Address Generator · 账单地址生成器

随着 ChatGPT、Gemini、Claude 等 AI 订阅服务的普及，订阅与绑卡时往往需要填写与当前出口 IP 地区一致的规范账单地址。**Address Generator** 是一款离线优先、支持 **Windows 桌面端** 与 **Android** 的轻量账单地址生成工具，帮助你一键生成格式合规的地区账单地址并快速复制填表。

![工作台预览](preview.png)

## 核心特性

- **按出口 IP 精准生成**：平时纯离线零请求；按需点击「检测当前出口 IP」（支持指定 IP 或本地代理端口）即可自动锁定同地区、同城市与合规邮编，点击「换一条」或批量生成时保持同城不跑偏，亦支持四国以外地区的动态合成。
- **覆盖 4 国 119 个一级行政区**：
  - **美国（51）**：全部 50 州 + DC 华盛顿特区，内置 5 个免税州（OR / DE / MT / NH / AK）一键筛选。
  - **日本（47）**：全部 47 都道府县，支持**英文罗马音**与**日文**一键切换。
  - **加拿大（13）**：全部 10 省 + 3 领地，邮编严格符合各省首字母规范。
  - **澳大利亚（8）**：全部 6 州 + 2 领地，匹配各州真实邮编段。
- **高频填表体验**：地址、城市、州/省缩写与全称、邮编、占位电话均支持**逐项一键复制**，也支持整段地址与 JSON 复制，并本地保留历史与固定记录。
- **桌面与移动双端**：Windows 端支持以 Edge 独立应用窗口启动或打包为无黑框 `.exe` 固定到任务栏；Android 端提供独立 Kotlin WebView 工程，支持通过 GitHub Actions 云端自动构建 APK。

## 快速开始

### Windows 桌面端
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\start.bat
```
服务默认监听 `http://127.0.0.1:18421`（可通过环境变量 `ADDRESS_GENERATOR_PORT` 修改）。如需打包无黑框独立 `.exe`：
```powershell
.\.venv\Scripts\python.exe -m pip install pyinstaller
.\build_exe.ps1
```

### Android APK
- 打开本仓库 **Actions → Build Android APK**，在成功运行的 **Artifacts** 中下载 `AddressGenerator-android-debug` 解压安装即可（支持 Android 7.0+）。

## 说明

本工具生成的街道、门牌与电话均为符合各国格式规范的合成模板，不采集任何真实个人隐私地址；仅供表单格式参考，若支付渠道开启 AVS 校验，请以发卡行登记的账单信息为准。
