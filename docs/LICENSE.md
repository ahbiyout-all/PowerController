# PowerController 오픈소스 라이선스 고지 및 권리 규정
본 문서는 **PowerController v3.6.3 Commercial** (`AhBiYout` · `(주)청운정보시스템`)의 소유권 저작권 고지서 및 프로젝트에서 사용하고 있는 핵심 오픈소스 패키지 및 라이선스 고지 내용을 포함합니다.

---

## 1. PowerController 프로젝트 라이선스
본 애플리케이션의 자체 소스 코드 및 디자인에 대한 기본적인 라이선스는 다음과 같은 배포/이용 권한을 규정합니다.

*   일반적으로 개인적이고 비상업적인 용도 하에서는 무료로 자유롭게 수정 및 재배포가 가능합니다.
*   **상업적 이용 및 재구성**: 본 하이브리드 응용 프로그램을 상업적 목적으로 재가공, 패키징하여 판매 및 배포할 시에는 원저작권자의 동의 및 본 권인 라이선스 고지서가 프로그램 내 구성 요소(예: 정보 탭 또는 도움말 탭)에 반드시 노출되어야 합니다.

---

## 2. 외부 오픈소스 및 서드파티 라이선스 고지
PowerController는 안정적이고 고성능의 크로스 플랫폼 데스크톱 동작을 구현하기 위해 다음과 같은 훌륭한 오픈소스 라이선스를 활용하여 개발되었습니다.

### A. C++20 네이티브 호스트 · 9대 핵심 DLL · 서버 스택
*   **Microsoft Edge WebView2 SDK**
    *   **홈페이지**: https://developer.microsoft.com/en-us/microsoft-edge/webview2/
    *   **라이선스**: Microsoft Edge WebView2 SDK License Terms (Redistributable Runtime Loader)
*   **9대 핵심 순수 창작 C++ 네이티브 DLL (`native/*.cpp`)**
    *   **라이선스**: **MIT License** (Copyright (c) 2026 AhBiYout)
    *   *비고*: OS 전원 실행, 하드웨어 RTC 기상, 방화벽 COM 등록, 32스레드 ICMP/ARP 스캔, 암호화/서명 등을 외부 런타임 없이 수행합니다.
*   **Express & Node.js 22 LTS**
    *   **홈페이지**: https://expressjs.com/ / https://nodejs.org/
    *   **라이선스**: **MIT License**
    *   *비고*: 웹 관제 서버, LAN TCP/UDP 제어 브리지 및 RFC 6455 WebSocket 업그레이드 엔진 구동.
*   **Python 3 & Pillow (PIL)** *(개발·패키징 빌드 스크립트 전용)*
    *   **홈페이지**: https://python-pillow.org/
    *   **라이선스**: **PSF / HPND License**
    *   *비고*: `scripts/*.py` 버전 SSOT 동기화·로고/아이콘 asset 변환 빌드 스크립트에만 사용되며 최종 사용자 배포 바이너리에는 포함되지 않습니다.

### B. 프론트엔드 React/TypeScript 웹 스택
*   **React**
    *   **홈페이지**: https://react.dev/
    *   **라이선스**: **MIT License**
    *   *비고*: 메인 화면 UI 및 컴포넌트 라이프사이클 렌더링.

*   **Vite**
    *   **홈페이지**: https://vite.dev/
    *   **라이선스**: **MIT License**
    *   *비고*: 고속 프론트엔드 빌드 도구 및 HMR 제공 환경.

*   **Tailwind CSS**
    *   **홈페이지**: https://tailwindcss.com/
    *   **라이선스**: **MIT License**
    *   *비고*: 미려하고 고도로 최적화된 테마(윈도우 11 Fluent 다크, 심플 그레이, 아늑한 베이지) 유틸리티 클래스.

*   **lucide-react**
    *   **홈페이지**: https://lucide.dev/
    *   **라이선스**: **ISC License**
    *   *비고*: 직관적인 아이콘 표현 (전원 버튼, 스케줄 시계, 팔레트 등).

*   **Motion (Framer Motion)**
    *   **홈페이지**: https://motion.dev/
    *   **라이선스**: **MIT License**
    *   *비고*: 창 조작 및 상태 표시를 위한 부드러운 하드웨어 가속 애니메이션 효과.

---

## 3. 면책 조항 (Disclaimer of Warranty)
본 소프트웨어는 "있는 그대로(AS IS)" 제공되며, 명시적이거나 묵시적인 어떠한 종류의 보증도 제공하지 않습니다. 원저작자는 소프트웨어 사용 과정에서 발생할 수 있는 시스템 오동작, 중요 데이터 유실, 컴퓨터 갑작스러운 종료로 인한 문제 등에 대해 책임을 지지 않으므로 사용 전 예약 및 감시 타이머의 정확도를 개별 사전에 확인해 주시기 바랍니다.

---

# PowerController Open Source License & Rights Notice (English)
This document outlines the ownership copyright notice and open-source license disclosures for **PowerController**.

---

## 1. PowerController Project License
The application source code and design are governed by the following standard distribution terms:

*   Free for personal and non-commercial use, modification, and redistribution.
*   **Commercial Use & Packaging**: When commercially repackaging, bundling, or distributing this application, prior consent from the author and inclusion of this license notice within the application components (e.g., Information or Help dialog) are required.

---

## 2. Third-Party Open Source Disclosures

### A. C++20 Native Host, 9 Core DLLs & Server Stack
*   **Microsoft Edge WebView2 SDK**: Microsoft Edge WebView2 SDK License Terms - https://developer.microsoft.com/en-us/microsoft-edge/webview2/
*   **9 Pure Custom Core C++ Native DLLs (`native/*.cpp`)**: MIT License (Copyright (c) 2026 AhBiYout)
*   **Express & Node.js 22 LTS**: MIT License - https://expressjs.com/
*   **Python 3 & Pillow (PIL)** *(Build/Packaging Scripts Only)*: PSF / HPND License - https://python-pillow.org/ (Not bundled in end-user `.exe` binaries)

### B. Frontend React/TypeScript Web Stack
*   **React**: MIT License - https://react.dev/
*   **Vite**: MIT License - https://vite.dev/
*   **Tailwind CSS**: MIT License - https://tailwindcss.com/
*   **lucide-react**: ISC License - https://lucide.dev/
*   **Motion (Framer Motion)**: MIT License - https://motion.dev/

---

## 3. Disclaimer of Warranty
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
