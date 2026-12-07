# 隐私政策

**最后更新:** 2026年12月

**注意:** 本译文由机器翻译生成。如有歧义，以英文版本为准。

## 概述

Circuit Weather 是一个开源网站应用，用于显示 Formula 1 赛道的实时天气雷达。

## 数据收集

**Circuit Weather 本身不会收集、存储或处理个人数据。**

- 无用户账号或注册。
- 不使用 Cookie、广告追踪器，也不进行跨网站追踪。仅收集匿名、无 Cookie 的访问量和页面加载速度统计（见下文 Cloudflare）。
- 无用户信息数据库。

但应用依赖第三方服务与基础设施，这些服务可能会处理标准 Web 请求数据（如 IP 地址和 User Agent）。

## 基础设施与缓存

### Cloudflare

网站部署在 **Cloudflare Workers**。

- **隐私代理:** F1 赛历、赛道布局、Leaflet 资源、Mapbox GL JS 资源、雷达元数据和天气预警 (LibreWXR，RainViewer 作为备用) 通过 Worker 代理。雷达和卫星地图瓦片直接从 LibreWXR 或 RainViewer 加载 (见下文)。
- **边缘缓存:** API 响应在边缘节点缓存，以降低带宽和上游负载。
- **处理数据:** Cloudflare 会处理 IP 与请求元数据以完成分发和安全防护。
- **Web Analytics：** 我们使用 Cloudflare Web Analytics 统计访问量并测量页面加载速度。它不设置 Cookie，不使用你的 IP 地址或浏览器信息来识别你或生成指纹，只提供汇总数据（如页面浏览量、访问的页面、浏览器类型、国家/地区和加载时间）。
- **隐私政策:** [cloudflare.com/privacypolicy](https://www.cloudflare.com/privacypolicy/)

## 第三方服务

浏览器可能会直接连接部分第三方服务以渲染地图、瓦片和组件。

### 赛程数据

**OpenF1**

- **用途:** 当主要提供商不可用时提供备用 F1 赛程数据。
- **发送数据:** 您的浏览器直接连接到 OpenF1 API。作为此标准网络请求的一部分，您的 IP 地址对 OpenF1 可见。
- **隐私政策:** [openf1.org](https://openf1.org/)

### 天气数据

**Open-Meteo**

- **用途:** 提供赛段天气预报。
- **发送数据:** IP 地址与所选赛道坐标。
- **隐私政策:** [open-meteo.com/en/features#terms](https://open-meteo.com/en/features#terms)

**LibreWXR**

- **用途:** 降水雷达、1 小时降雨预报、卫星云图、闪电、雷暴单体和官方天气预警的主要来源。
- **发送数据:** IP 地址和您正在查看的地图区域：浏览器直接从 LibreWXR 加载雷达和卫星瓦片。雷达元数据和天气预警通过我们的 Worker 代理，仅向 LibreWXR 发送所选赛道的近似坐标。
- **隐私政策:** [librewxr.net](https://librewxr.net/)

**RainViewer**

- **用途:** 备用雷达图层，仅在 LibreWXR 不可用时使用。
- **发送数据:** 仅在使用 RainViewer 时，发送 IP 地址和您正在查看的地图区域：浏览器直接加载其雷达瓦片。雷达元数据通过 Worker 代理。
- **隐私政策:** [rainviewer.com/privacy](https://www.rainviewer.com/privacy.html)

### 地图与资源

**Mapbox**

- **用途:** 提供主要的地图背景瓦片和矢量渲染。
- **发送数据:** 您的浏览器直接连接到 Mapbox API（`api.mapbox.com` 和 `events.mapbox.com`）。您的 IP 地址和请求元数据作为标准 Web 请求的一部分对 Mapbox 可见。
- **隐私政策:** [mapbox.com/legal/privacy](https://www.mapbox.com/legal/privacy/)

**Carto (OpenStreetMap)**

- **用途:** 提供底图瓦片。
- **发送数据:** 浏览器会直接向 Carto 请求地图图片。
- **隐私政策:** [carto.com/privacy](https://carto.com/privacy/)

**公共 CDN**

- **Google Fonts**
- **FlagCDN**

### 社区支持

**Buy Me a Coffee**

- **用途:** 可选捐助。
- **发送数据:** 使用该组件时，可能会处理 Cookie 以及支付/会话数据。
- **隐私政策:** [buymeacoffee.com/privacy-policy](https://www.buymeacoffee.com/privacy-policy)

### 数据来源（代理）

- **Jolpica F1:** (24 小时边缘缓存；如数据源不可用，最近一次有效的副本将作为备用保留最多 30 天).
- **TheSportsDB:** 除 F1 外所有赛事的赛程与赛道数据 (根据各分站的远近，每小时到每月刷新一次；最近一次获取的副本将作为备用保留最多 180 天).
- **GitHub (bacinger/f1-circuits):** (24 小时边缘缓存).
- **LibreWXR:** 雷达元数据 (1 分钟缓存) 和天气预警 (5 分钟缓存). 为防 LibreWXR 不可用，会短期保留元数据 (30 分钟) 和预警 (1 小时) 的备份副本。
- **RainViewer:** 雷达元数据 (1 分钟缓存).
- **Leaflet (通过 Unpkg):** 地图交互库资产 (为了安全而进行代理, 1 年不可变缓存)。
- **Mapbox (通过 Mapbox CDN):** 地图交互库资产 (为了安全而进行代理, 1 年不可变缓存)。

## 本地存储

浏览器本地保存以下偏好：

- **theme:** `light` 或 `dark`
- **unit:** `metric` 或 `imperial`
- **language:** 您选择的语言
- **series:** 您上次选择的赛事系列（例如 `motogp`），下次访问时优先显示
- **autoAdvance:** `true` 或 `false`（记住页面是否自动切换到下一节）
- **windOverlay:** `true` 或 `false` (记住风场动画图层是否启用)
- **radarColour:** 所选雷达配色方案的编号
- **radarArrows, radarCells, radarLightning, radarSatellite:** `true` 或 `false` (记住启用了哪些额外的雷达图层)
- **weatherAlerts:** `true` 或 `false` (记住是否显示天气预警)
- **f1_schedule_cache:** 缓存 F1 赛程数据 (7天缓存)
- **series_schedule_cache:** 缓存除 F1 外所有赛事的赛程数据 (7天缓存；赛程仍在加载时为 5 分钟)
- **mapContextReloadAt:** 保存在会话存储 (sessionStorage) 中，关闭标签页时即被清除。记录地图在丢失图形上下文后最后一次重新加载页面的时间，以确保每分钟最多重新加载一次

这些数据仅保存在你的设备上，不会发送到我们的服务器。

## 开源

[github.com/circuit-weather/circuit-weather](https://github.com/circuit-weather/circuit-weather)

## 联系方式

如有隐私相关问题，请在 GitHub 提交 issue。
