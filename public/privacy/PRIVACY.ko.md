# 개인정보처리방침

**최종 업데이트:** 2026년 12월

**안내:** 이 번역은 기계 번역입니다. 내용에 차이가 있는 경우 영문판이 우선합니다.

## 개요

Circuit Weather는 모터스포츠 서킷의 실시간 기상 레이더를 표시하는 오픈소스 웹 애플리케이션입니다. 저희는 이 애플리케이션의 작동 방식과 이용자의 데이터가 처리되는 방식에 대해 투명성을 유지하고자 합니다.

## 데이터 수집

**Circuit Weather 자체는 어떠한 개인정보도 수집·저장·처리하지 않습니다.**

- 사용자 계정이나 회원가입이 없습니다.
- 쿠키, 광고 추적기, 사이트 간 추적을 사용하지 않습니다. 쿠키 없는 익명 방문 및 페이지 속도 통계만 수집합니다(아래 Cloudflare 참조).
- 사용자 정보 데이터베이스가 없습니다.

다만 이 애플리케이션은 제3자 서비스 및 인프라에 의존하며, 이들은 서비스 제공을 위해 표준 웹 요청 데이터(IP 주소, User Agent 등)를 처리할 수 있습니다.

## 인프라 및 캐싱

### Cloudflare

이 웹사이트는 **Cloudflare Workers**(Static Assets 사용)에서 호스팅되며, 웹사이트 제공과 API 구동을 모두 담당합니다.

- **프라이버시 프록시:** 레이스 일정, 트랙 레이아웃, Leaflet 에셋, Mapbox GL JS 에셋, 레이더 메타데이터 및 기상 특보(LibreWXR, 예비로 RainViewer) 요청은 저희 Cloudflare Worker를 통해 프록시됩니다. 레이더 및 위성 지도 타일은 LibreWXR 또는 RainViewer에서 직접 불러옵니다(아래 참조).
- **고급 캐싱:** API 응답은 엣지에 캐시되어 대역폭 사용량과 원본 서버 부하를 줄입니다.
- **처리되는 데이터:** Cloudflare는 사이트 제공 및 보호를 위해 IP 주소와 요청 메타데이터를 처리합니다.
- **Web Analytics:** 방문 수를 세고 페이지 로딩 속도를 측정하기 위해 Cloudflare Web Analytics를 사용합니다. 쿠키를 설정하지 않으며, IP 주소나 브라우저 정보를 사용자 식별이나 핑거프린팅에 사용하지 않고, 합계(페이지뷰, 방문한 페이지, 브라우저 종류, 국가, 로딩 시간 등)만 제공합니다.
- **개인정보처리방침:** [cloudflare.com/privacypolicy](https://www.cloudflare.com/privacypolicy/)

## 제3자 서비스

이용자의 브라우저는 지도, 타일, 위젯을 위해 제3자 서비스에 직접 연결할 수 있습니다.

### 일정 데이터

**OpenF1**

- **목적:** 기본 제공자를 사용할 수 없을 때 대체 F1 일정 데이터를 제공합니다.
- **전송되는 데이터:** 브라우저가 OpenF1 API에 직접 연결합니다. 표준 웹 요청의 일부로 이용자의 IP 주소가 OpenF1에 노출됩니다.
- **개인정보처리방침:** [openf1.org](https://openf1.org/)

### 기상 데이터

**Open-Meteo**

- **목적:** 세션 기상 예보.
- **전송되는 데이터:** IP 주소(표준 웹 요청) 및 선택한 서킷 좌표.
- **개인정보처리방침:** [open-meteo.com/en/features#terms](https://open-meteo.com/en/features#terms)

**LibreWXR**

- **목적:** 강수 레이더, 1시간 강우 예보, 위성 구름, 낙뢰, 뇌우 세포 및 공식 기상 특보의 주요 제공원.
- **전송되는 데이터:** IP 주소 및 보고 있는 지도 영역. 브라우저가 레이더 및 위성 타일을 LibreWXR에서 직접 불러옵니다. 레이더 메타데이터와 기상 특보는 저희 Worker를 통해 프록시되며, LibreWXR에는 선택한 서킷의 반올림된 좌표만 전송됩니다.
- **개인정보처리방침:** [librewxr.net](https://librewxr.net/)

**RainViewer**

- **목적:** 예비 레이더 레이어(LibreWXR를 사용할 수 없을 때만 사용).
- **전송되는 데이터:** RainViewer를 사용하는 동안에만 IP 주소 및 보고 있는 지도 영역. 브라우저가 레이더 타일을 직접 불러옵니다. 레이더 메타데이터는 저희 Worker를 통해 프록시됩니다.
- **개인정보처리방침:** [rainviewer.com/privacy](https://www.rainviewer.com/privacy.html)

### 지도 및 에셋

**Mapbox**

- **목적:** 기본 지도 배경 타일과 벡터 렌더링을 제공합니다.
- **전송되는 데이터:** 브라우저가 Mapbox API(`api.mapbox.com` 및 `events.mapbox.com`)에 직접 연결합니다. 표준 웹 요청의 일부로 이용자의 IP 주소와 요청 메타데이터가 Mapbox에 노출됩니다.
- **개인정보처리방침:** [mapbox.com/legal/privacy](https://www.mapbox.com/legal/privacy/)

**Carto (OpenStreetMap)**

- **목적:** 베이스맵 타일.
- **전송되는 데이터:** 브라우저가 Carto에 지도 이미지를 직접 요청합니다.
- **개인정보처리방침:** [carto.com/privacy](https://carto.com/privacy/)

**공개 CDN**

- **Google Fonts:** 서체 에셋.
- **FlagCDN:** 국가 국기 아이콘.

### 커뮤니티 및 후원

**Buy Me a Coffee**

- **목적:** 선택적 후원.
- **전송되는 데이터:** 이용 시 쿠키 및 결제/세션 데이터가 Buy Me a Coffee에 의해 처리될 수 있습니다.
- **개인정보처리방침:** [buymeacoffee.com/privacy-policy](https://www.buymeacoffee.com/privacy-policy)

### 데이터 출처(프록시 경유)

- **Jolpica F1:** F1 일정 데이터(24시간 엣지 캐시; 소스를 사용할 수 없는 경우를 대비해 마지막 정상 사본을 최대 30일간 보관).
- **TheSportsDB:** 포뮬러 1을 제외한 모든 시리즈 일정 및 서킷 데이터(각 라운드가 얼마나 가까운지에 따라 1시간~1개월 간격으로 갱신; 마지막으로 가져온 사본을 대비용으로 최대 180일간 보관).
- **GitHub (bacinger/f1-circuits):** GeoJSON 트랙 파일(24시간 엣지 캐시).
- **LibreWXR:** 레이더 메타데이터(1분 캐시) 및 기상 특보(5분 캐시). LibreWXR를 사용할 수 없는 경우를 대비해 메타데이터(30분)와 특보(1시간)의 단기 백업 사본을 보관합니다.
- **RainViewer:** 레이더 메타데이터(1분 캐시).
- **Leaflet (Unpkg 경유):** 지도 상호작용 라이브러리 에셋(보안을 위해 프록시, 1년 immutable 캐시).
- **Mapbox (Mapbox CDN 경유):** 지도 상호작용 라이브러리 에셋(보안을 위해 프록시, 1년 immutable 캐시).

## 로컬 저장소

환경설정은 브라우저에 로컬로 저장됩니다:

- **theme:** `light` 또는 `dark`
- **unit:** `metric` 또는 `imperial`
- **language:** 선택한 언어
- **series:** 마지막으로 선택한 레이싱 시리즈 (예: `motogp`), 다음 방문 시 먼저 표시됩니다
- **autoAdvance:** `true` 또는 `false` (페이지가 다음 세션으로 자동 전환되는지 기억합니다)
- **windOverlay:** `true` 또는 `false`(바람 애니메이션 레이어의 활성화 여부를 기억합니다)
- **radarColour:** 선택한 레이더 색상 구성 번호
- **radarArrows, radarCells, radarLightning, radarSatellite:** `true` 또는 `false`(활성화된 추가 레이더 레이어를 기억합니다)
- **weatherAlerts:** `true` 또는 `false`(기상 특보 표시 여부를 기억합니다)
- **f1_schedule_cache:** F1 일정 데이터를 캐시합니다(7일 캐시)
- **series_schedule_cache:** 포뮬러 1을 제외한 모든 시리즈의 일정 데이터를 캐시합니다(7일 캐시; 일정을 아직 불러오는 중에는 5분)
- **mapContextReloadAt:** 세션 저장소(sessionStorage)에 저장되며 탭을 닫으면 삭제됩니다. 지도가 그래픽 컨텍스트를 잃은 뒤 페이지를 마지막으로 새로 고친 시각을 기록하여, 새로 고침이 1분에 한 번을 넘지 않도록 합니다

이 데이터는 이용자의 기기에 남아 있으며 저희 서버로 전송되지 않습니다.

## 오픈소스

[github.com/circuit-weather/circuit-weather](https://github.com/circuit-weather/circuit-weather)

## 문의

개인정보 관련 문의는 GitHub 이슈로 남겨 주시기 바랍니다.
