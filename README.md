# Address Generator · 账单地址生成器

双击 **Address Generator.lnk** 或 `D:\Users\28418\address-generator\dist\AddressGenerator\AddressGenerator.exe`，即可在 Edge 独立窗口打开 http://127.0.0.1:18421 。无需安装 Python。移动到其他电脑时请复制整个 `dist\AddressGenerator` 文件夹，保留同级的 `_internal` 目录。

**固定到任务栏**　在开始菜单搜索 Address Generator，右键选择“固定到任务栏”。也可右键单击上述 exe，选择“显示更多选项”中的“固定到任务栏”。请选启动器，运行中的窗口属于 Edge。

关闭 Edge 后本地服务仍在运行，再次双击会复用服务。要完全退出，请在任务管理器的“详细信息”中结束 AddressGenerator.exe。源码启动可双击 `start.bat`，在控制台按 Ctrl+C 停止。端口冲突时可在项目目录的 PowerShell 中运行以下命令。

~~~powershell
$env:ADDRESS_GENERATOR_PORT = '18422'
.\dist\AddressGenerator\AddressGenerator.exe
~~~

![Edge 工作台](preview.png)

## 使用

- 选择美国、日本、加拿大或澳大利亚，再选择地区和城市，或保留随机。每次可生成 1、3、5 条。日本支持英文罗马音和日文。日本地区代码使用两位都道府县编号。
- 点击字段按钮复制单项。州省代码和全称可分开复制。整段包含电话，JSON 包含全部字段。“换一条”保留该卡的城市、语言与单元号开关。
- 最近 12 条和固定项保存在当前浏览器的 localStorage 中，按端口隔离。点击历史条目回看。清空历史保留固定项，取消固定后可清空。请勿在共享电脑存放敏感资料。
- 页面资源、切换和生成均在本机完成。只有点击 IP 查询按钮才会请求 ipwho.is，失败后尝试 ipapi.co。服务商可见查询出口和指定 IP。后端忽略环境代理，默认出口可能不同于浏览器。使用“指定 IP / 代理”输入本机 HTTP 或 HTTPS 代理，例如 http://127.0.0.1:7890 ，IP 留空即可探测该代理出口。支持 IPv4 和 IPv6。
- IP 查询会保留定位服务返回的城市和格式有效的邮编。四国内邮编无效或缺失时采用同地区样例，无法确定地区时提示手动选择。其他国家按查询结果动态生成。“换一条”和批量生成会保留城市和邮编，手动切换国家、地区、城市或免税筛选可解除锁定。

## 数据范围与限制

内置美国 51、日本 47、加拿大 13、澳大利亚 8 个一级行政区。华盛顿特区提供 Washington 的多个 ZIP 样例。邮编仅做格式校验，加拿大还校验省区首字母。城市样例以外的电话区号可能采用同地区代表区号。街道、门牌和单元号独立合成，无法排除与真实地址偶然重合。北美使用 [NANPA 保留号码](https://www.nanpa.com/numbering/555-line-numbers)，澳洲使用 [ACMA 示例号段](https://www.acma.gov.au/phone-numbers-use-tv-shows-films-and-creative-works)，日本使用带零占位的号码。四国以外使用合成街道和电话占位，电话格式参考本机 phonenumberslite 数据。请勿拨打。

美国“仅免税州”指[无州级一般销售税的五州](https://taxfoundation.org/data/all/state/sales-tax-rates/)，仍可能存在地方税。艾伯塔标签参考[加拿大税务局](https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-which-rate.html)。实际税费取决于交易和适用规定。模板仅供格式参考，不能保证可投递、支付成功或通过 AVS。实际结算请使用发卡行登记的真实账单信息。

## 环境与验证

当前目录已有 Python 3.12 虚拟环境。重建时在项目根目录运行前两行，验证时运行后三行。

~~~powershell
& 'C:\Users\28418\AppData\Local\Programs\Python\Python312\python.exe' -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\pytest.exe -v
& D:\node.exe tests\browser_smoke.mjs
~~~

pytest 模拟外部网络。冒烟脚本使用 Node 24、真实本机 Uvicorn 服务及独立无头 Edge，覆盖实际系统剪贴板内容，会替换当前剪贴板。GeoIP 联动使用模拟响应。脚本结束时回收测试进程、临时目录和端口。可设置 SMOKE_SCREENSHOT 指定截图输出路径。

## 重新打包

先退出已运行的 AddressGenerator.exe。在项目根目录打开 PowerShell 7，首次构建时安装 PyInstaller，之后只需运行第二行。脚本会替换原有输出目录，日志保存在 `build\pyinstaller.log`。

~~~powershell
.\.venv\Scripts\python.exe -m pip install pyinstaller
.\build_exe.ps1
~~~

图标已保存在 `assets/app.ico`。如需重绘，在虚拟环境中安装 Pillow 并运行 `.\.venv\Scripts\python.exe assets\make_icon.py`。测试服务时可给 exe 添加 `--no-browser` 跳过打开窗口。

launcher.py 是桌面入口。app.py 提供静态资源及 API，datasets.py、generator.py 和 geoip.py 分别管理地区、生成规则和联网查询。前端位于 static/，无需单独构建。

## Android APK 构建与安装

Android 版独立放在 `android/`，使用 Kotlin 和系统 WebView。支持 Android 7.0（API 24）及以上，请保持 Android System WebView 更新。Windows 版仍使用原来的启动及打包方式。

1. 将源码和 `.github/workflows/build-android-apk.yml` 一起提交到 GitHub，推送到 `main` 或 `master` 即触发构建。也可在仓库 **Actions → Build Android APK → Run workflow** 手动运行。
2. 等待任务成功，打开该次运行，在 **Artifacts** 下载 **AddressGenerator-android-debug**。工作流设置保留 90 天，实际期限受仓库策略限制。
3. 解压 ZIP，把 `AddressGenerator-android-debug.apk` 传到安卓手机，点开安装。若系统提示，仅为打开此文件的可信应用临时允许安装未知应用，完成后关闭该权限。

工作流使用 Python 3.12 校验地区数据、Node 24 测试引擎、Temurin JDK 17 和 Gradle 8.10.2 编译并验证 Debug 签名，无需配置 Secrets。不同运行的调试签名可能不同。若覆盖安装提示签名冲突，请先复制需要保留的记录，再卸载旧版重装。卸载会清除本机历史和固定记录。

### 离线与 IP 查询

生成、换一条、复制、查看历史和固定记录均在本机完成。只有点击查询时才向 ipwho.is 发起 HTTPS 请求，失败再尝试 ipapi.co，每个服务超时 6 秒。服务能看到当前网络出口及你指定的查询 IP。结果取决于手机实际网络路由、接口可用性及其地理数据库。缺失或无效的四国邮编会使用地区样例，界面会提示。手动选择国家、地区、城市或切换免税筛选可解除锁定。四国之外按接口返回的地区动态合成，地址仅供格式参考。

### 开发与验证

- 地区源文件为 `datasets.py`。修改后在根目录执行 `python scripts/sync_mobile_assets.py`，将生成的 `android/app/src/main/assets/www/regions-data.js` 一起提交。可用 `python scripts/sync_mobile_assets.py --check` 只读核对。
- 更新图标或国际电话模板时分别执行 `python scripts/mobile_icons.py`（Pillow）和 `python scripts/mobile_phones.py`（phonenumberslite）。
- 项目虚拟环境安装 requirements.txt 后运行 `python -m pytest -q`。Node 24 下运行 `node --test tests/mobile_engine.test.mjs`，Windows 已安装 Edge 时可运行 `node tests/mobile_smoke.mjs`。冒烟测试会写入系统剪贴板，使用模拟 IP 响应。
- 本地编译需 JDK 17、Android SDK Platform 35 和 Build Tools 35.0.0。配置 ANDROID_HOME 后在 `android/` 下执行 `.\gradlew.bat assembleDebug`，产物为 `app/build/outputs/apk/debug/app-debug.apk`。
