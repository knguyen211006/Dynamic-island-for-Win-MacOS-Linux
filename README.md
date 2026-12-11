<p align="center">
  <img src="assets/icon.png" alt="Axiom Island Icon" width="96" height="96" />
</p>

# Axiom Island — Dynamic Island cho Windows, macOS & Linux

**Axiom Island** là ứng dụng **Dynamic Island** đa nền tảng chạy nổi ở đỉnh màn hình cho **Windows**, **macOS** và **Linux**, xây dựng bằng **Electron 35**, **React 19**, **TypeScript 5.7**, **Vite 6** và bộ máy vật lý lò xo **RK4** 60fps.

![Version](https://img.shields.io/badge/version-v1.3.0-0ea5e9?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-10b981?style=flat-square)
![Electron](https://img.shields.io/badge/Electron-35-47848f?style=flat-square)
![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-f59e0b?style=flat-square)

---

## Tải về và dùng ngay (Không cần biết code)

Chọn đúng loại máy tính bạn đang dùng, bấm nút tải rồi mở lên cài như phần mềm bình thường:

### 1. Máy tính Windows (Windows 10 / 11)

[![Tải cho Windows](https://img.shields.io/badge/T%E1%BA%A3i%20cho%20Windows-B%E1%BA%A3n%20c%C3%A0i%20%C4%91%E1%BA%B7t%20(.exe)-0078D4?style=for-the-badge&logo=windows11&logoColor=white)](https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux/releases/latest/download/Axiom-Island-Windows-Setup.exe)

**Cách cài (3 bước):**
1. Bấm nút xanh ở trên để tải tệp về máy.
2. Mở tệp vừa tải rồi bấm **Next → Install → Finish**.
3. Thanh **Dynamic Island** sẽ tự xuất hiện ở chính giữa đỉnh màn hình.

> **Nếu trình duyệt hoặc Windows hiện cảnh báo** (do ứng dụng miễn phí chưa mua chứng chỉ ký số trả phí của Microsoft):
> - Trên **Microsoft Edge** (*"isn't commonly downloaded"*): di chuột vào tệp tải → bấm **`...`** → **Keep** → bấm mũi tên **`⌄`** trên nút **`Delete ⌄`** → chọn **Keep anyway**.
> - Khi mở tệp cài thấy bảng xanh (*"Windows protected your PC"*): bấm **More info** (Thông tin thêm) → bấm **Run anyway** (Vẫn chạy) là cài bình thường.

*(Không muốn cài đặt? Tải [**bản chạy trực tiếp (Portable)**](https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux/releases/latest/download/Axiom-Island-Windows-Portable.exe), tải về mở lên là dùng luôn).*

---

### 2. Máy tính Mac (MacBook / iMac)

[![Tải cho Mac đời mới (Chip M1–M4)](https://img.shields.io/badge/T%E1%BA%A3i%20cho%20macOS-Mac%20Chip%20M1%E2%80%93M4%20(Khuy%C3%AAn%20d%C3%B9ng)-111827?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux/releases/latest/download/Axiom-Island-macOS-arm64.dmg)
[![Tải cho Mac đời cũ (Chip Intel)](https://img.shields.io/badge/T%E1%BA%A3i%20cho%20macOS-Mac%20Chip%20Intel-4B5563?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux/releases/latest/download/Axiom-Island-macOS-x64.dmg)

> **Không biết máy mình dùng chip gì?** Bấm biểu tượng quả táo **** ở góc trên bên trái màn hình → **About This Mac**: thấy **Apple M1 / M2 / M3 / M4** thì chọn nút đầu tiên; thấy **Intel** thì chọn nút thứ hai.

**Cách cài (3 bước):**
1. Mở tệp `.dmg` vừa tải về.
2. Kéo biểu tượng **Axiom Island** thả vào thư mục **Applications**.
3. Mở **Axiom Island** trong **Applications** để dùng.

<details>
<summary>Nếu macOS báo "Ứng dụng bị hỏng" hoặc "Không thể mở vì nhà phát triển chưa xác minh" (bấm xem cách mở)</summary>

Do ứng dụng miễn phí chưa đăng ký chứng chỉ Apple Developer (99 USD/năm), bạn chỉ cần mở **Terminal** trên Mac, dán dòng này rồi nhấn Enter (chỉ cần làm 1 lần duy nhất):

```bash
xattr -cr "/Applications/Axiom Island.app"
```

Sau đó mở lại **Axiom Island** như bình thường.

</details>

---

### 3. Máy tính Linux

[![Tải cho Ubuntu / Debian](https://img.shields.io/badge/T%E1%BA%A3i%20cho%20Linux-Ubuntu%20%2F%20Debian%20(.deb)-E95420?style=for-the-badge&logo=ubuntu&logoColor=white)](https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux/releases/latest/download/Axiom-Island-Linux-amd64.deb)
[![Tải cho mọi bản Linux khác](https://img.shields.io/badge/T%E1%BA%A3i%20cho%20Linux-M%E1%BB%8Di%20b%E1%BA%A3n%20Linux%20(.AppImage)-334155?style=for-the-badge&logo=linux&logoColor=white)](https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux/releases/latest/download/Axiom-Island-Linux-x86_64.AppImage)

- **Ubuntu / Linux Mint / Debian**: Tải tệp `.deb`, nhấp đúp để cài đặt (hoặc chạy `sudo apt install ./Axiom-Island-Linux-amd64.deb`).
- **Các bản Linux khác (Fedora, Arch...)**: Tải tệp `.AppImage`, nhấp chuột phải → **Properties → Permissions** → bật **Allow executing file as program** rồi mở lên chạy ngay.

<details>
<summary>Xem thêm các bản tải khác (Tiện ích đồng bộ YouTube, Linux ARM64, .tar.gz, trang Releases)</summary>

- [**Tiện ích Chrome/Edge đồng bộ lời YouTube 100% (.zip)**](https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux/releases/latest/download/Axiom-Island-YouTube-Sync-Extension.zip) — giải nén rồi nạp vào `chrome://extensions` (Developer mode → Load unpacked)
- [Linux AppImage (ARM64)](https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux/releases/latest/download/Axiom-Island-Linux-arm64.AppImage)
- [Linux Archive (.tar.gz x64)](https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux/releases/latest/download/Axiom-Island-Linux-x64.tar.gz)
- [Xem tất cả phiên bản trên GitHub Releases](https://github.com/knguyen211006/Dynamic-island-for-Win-MacOS-Linux/releases)

</details>

---

## Điểm nổi bật

- **Chuyển động lò xo RK4 mượt mà & Cá nhân hóa sâu**: Hỗ trợ giao diện **Tối / Sáng**, kiểu **Viên thuốc (Pill)** hoặc **Tai thỏ (Notch)**, **Skin ảnh nền đảo** (Misty, Cyber, Sakura, Forest hoặc ảnh riêng), **Thú ảo tương tác** (6 loài miễn phí: Puff, Bear, Mochi, Soot, Fox, Axolotl) ngủ khi rảnh & reo mừng khi AI xong việc, và nút **Ẩn khỏi chụp/quay/chia sẻ màn hình** (`setContentProtection`).
- **Cắt vùng bo tròn gốc trên Windows 11**: Kết hợp `BrowserWindow.setShape` theo từng khung hình RK4 cùng Win32 `StripOverlayChrome` để loại bỏ hoàn toàn viền mờ/dải tiêu đề của DWM.
- **Đa ngôn ngữ tức thì**: Hỗ trợ **Tiếng Việt**, **English** hoặc **Theo hệ điều hành (`System`)** — chuyển đổi trực tiếp trong Cài đặt hoặc menu Khay hệ thống mà không cần khởi động lại.
- **Tích hợp sâu với từng hệ điều hành**: Không phụ thuộc dịch vụ đám mây bên thứ ba cho các thao tác cốt lõi (âm lượng, media, pin, CPU/RAM/mạng, độ sáng, micro, Bluetooth).

---

## Các phân hệ tính năng

### 1. Media & Lời bài hát
- Điều khiển phát/tạm dừng, chuyển bài trực tiếp từ hệ điều hành (Spotify, trình duyệt, trình phát nhạc...), bấm vào ảnh bìa để quay lại đúng nơi đang phát.
- Hiển thị ảnh bìa HD, **4 kiểu sóng nhạc** (`Equalizer`, `Neon`, `Aurora`, `Waveform`), thanh tiến độ và lời bài hát đồng bộ qua **LRCLIB** (khớp chuẩn cho Spotify / Apple Music / bản thu âm).
- **Đồng bộ lời chuẩn 100% cho MV YouTube & Web AI (Tiện ích tích hợp sẵn trong app)**: Bấm ngay nút **`Bật YT 100%`** trong tab Nhạc (hoặc **`Web AI`** trong tab AI) — ứng dụng tự bung sẵn tiện ích Chrome/Edge/Brave/Arc và chép `chrome://extensions`, chỉ cần bấm *Load unpacked* để đồng bộ phụ đề gốc từng mili-giây trên YouTube lẫn thông báo trả lời từ **ChatGPT / Claude / Gemini / DeepSeek / Perplexity / Grok Web**.

### 2. Giám sát AI đang chạy & Chuông thông báo (AI Monitor)
- **Quét đúng AI & Model đang chạy thật** đa nền tảng (Windows / macOS / Linux): hiển thị rõ model đang xử lý thực tế từ **Ollama (`/api/ps`)**, **LM Studio / vLLM / llama.cpp / Jan (`/v1/models`)**, cùng phiên làm việc thời gian thực của **Antigravity**, **Codex**, **Claude Code**, **Gemini CLI**, **VS Code Copilot Chat**, **Cursor**, **Windsurf**, **Cline**, **Roo Code** và **Web AI** (**ChatGPT, Claude, Gemini, DeepSeek, Perplexity, Grok, Copilot Web**); gom gọn các app chỉ mở ở nền để không rối mắt.
- **Hàng đợi nhiều task & Tự phát hiện AI hỏi lại**: Hỗ trợ nhận nhiều thông báo task liên tục không bị nuốt (kèm badge hàng đợi `+N` và nút chuyển nhanh), tự phân biệt khi AI **hoàn thành task** vs **đang hỏi lại / chờ xác nhận** (hỗ trợ cả tiếng Việt & tiếng Anh) để phát chuông đôi **Ting-Ting**, sáng viền nhấp nháy và ưu tiên hiện ngay trên đỉnh màn hình.
- **Trả lời 2 chiều & Duyệt AI trực tiếp trên đảo**: Nhập câu trả lời trực tiếp trên thẻ thông báo để **gửi thẳng vào ChatGPT / Claude / Gemini / DeepSeek Web**, duyệt/từ chối `POST /ai/ask`, hoặc tự chép & nhảy thẳng sang đúng cửa sổ **Codex / VS Code / Antigravity / Cursor** đa nền tảng.
- **Nút tắt/bật chuông 1 chạm & Tự cài CLI Hook**: Bật/tắt chuông ở mọi nơi (`>chuong` / `>bell`) và bấm **`CLI Hook`** để tự nối hook cho Claude Code.

### 3. Ghi chú Pro & Ghi âm (Notes)
- Ghi chú nhanh dạng sổ tay có tìm kiếm, ghim, **checklist bấm đánh dấu**, **đính kèm ảnh** (bấm để ghim nổi lên desktop) và **đặt lịch nhắc hằng ngày (`HH:mm`)**.
- Ghi âm giọng nói (**Voice Memos**) và phát lại ngay trong island.

### 4. Tiện ích Đời sống (Life Hub — 18 công cụ)
- **Vườn uống nước (Water Garden)**: Đặt mục tiêu uống nước mỗi ngày, bấm tưới để nuôi cây (**Cây vườn, Thông Noel, Hoa hồng, Cây đào**) lớn qua 5 giai đoạn tới lúc nở hoa kèm nhắc nhẹ mỗi 60 phút.
- **Tài chính & QR**: Tạo mã **VietQR** chuẩn EMVCo (hỗ trợ nhập tiền nhanh kiểu `45k`, `1tr5`), **Thu Chi 3s**, **Chia Bill**, quản lý **Gói gia hạn**, **Tính Sale chồng tầng & so sánh đơn giá**.
- **Dịch • Âm lịch • Thói quen**: **Dịch nhanh**, **Âm lịch Việt Nam** (UTC+7), theo dõi **Habit Streak**, **Đồng hồ thế giới**.
- **Báo thức • Wi-Fi • Chữ**: **Báo thức tự nhiên** (`15p`, `30s`, `1h30p`, `21:30`, `7h15`), **Nhiều bộ đếm giờ song song**, **Tạo QR Wi-Fi**, **Xóa tham số tracking URL**, **Công cụ xử lý văn bản**.
- **Thư giãn • Ăn gì • Nhà**: **Vòng quay quyết định**, **Hít thở 4-7-8**, **Đèn Softbox gọi video**, **Bộ đếm (Tallies)**, **Ghim ảnh nhanh**, kích hoạt nhanh **Webhook Smart Home**.

### 5. Hệ thống (System)
- Theo dõi trực tiếp CPU, RAM, tốc độ mạng Upload/Download, pin, thời tiết và thiết bị Bluetooth mới kết nối.
- Thanh trượt điều chỉnh âm lượng, độ sáng màn hình, bật/tắt micro, chuyển nhanh đầu ra âm thanh và chế độ **Giữ sáng màn hình (Caffeine)**.

### 6. Tập trung (Focus)
- Bộ đếm giờ Tập trung / Pomodoro.
- Bàn trộn âm thanh nền ngoại tuyến (Web Audio synth: mưa, lửa trại, sóng biển, tiếng ồn hồng...).
- Đồng bộ lịch họp từ tệp/URL `.ics`.
- **Chế độ Zen (Thư giãn nhanh)**: Bật giữ sáng màn hình, bật Không làm phiền, tạm dừng nhạc đang phát và mở tiếng mưa nhẹ (không tự kích hoạt đồng hồ Focus và không tắt loa tổng).

### 7. Khay Tệp Thông Minh (Smart Shelf)
- Kéo thả tệp trực tiếp vào thanh island để giữ tạm hoặc thao tác nhanh.
- Chuyển ảnh sang WebP & xóa EXIF, nén nhanh ZIP ra Desktop, trích xuất chữ từ ảnh (OCR).
- **Truyền LAN (LAN Drop)**: Quét mã QR trên điện thoại để gửi/nhận tệp 2 chiều qua cùng mạng Wi-Fi cục bộ.

### 8. Công cụ (Tools) & Bảng lệnh (`Ctrl/Cmd + K`)
- **Clipboard nâng cao (RAM riêng tư)**: Lưu cả **văn bản & ảnh**, phân loại theo **thư mục màu**, tự bỏ qua mật khẩu/API key từ trình quản lý mật khẩu, nhấn `Ctrl/Cmd + Shift + V` để mở dán nhanh.
- **Bookmark tệp & thư mục**: Ghim lối tắt tệp/thư mục hay dùng theo danh mục để mở tức thì.
- **Bộ công cụ PDF & Văn phòng 100% Offline**: **Ảnh → PDF**, **Gộp PDF**, **Tách trang PDF**, **Sắp xếp / Xoay trang PDF**, **Nén tối ưu PDF**, và **Word / Excel / PowerPoint → PDF** (qua LibreOffice hoặc MS Office cục bộ).
- **Chụp chú thích • Ghim ảnh nổi • Quay màn hình**: Chụp màn hình vẽ mũi tên/khung/bút/chữ rồi chép, lưu PNG hoặc **ghim ảnh nổi luôn nằm trên desktop**; **quay màn hình** kèm âm thanh máy & mic có đếm ngược 3s và chấm đỏ `REC` trên đảo.
- **Webcam Mirror**: Soi nhanh camera trước cuộc họp (kèm đèn trợ sáng).
- **Dev Ports & Docker**: Liệt kê các cổng đang mở và container Docker đang chạy.
- **Live Activity Webhook & Plugins**: Nhận thông báo tiến trình từ script/CI cục bộ và mở rộng qua thư mục plugin.
- **Command Palette (`Ctrl/Cmd + K`)**: Tính toán, chuyển đổi nhanh và điều hướng mọi tab (`>ai`, `>chuong`, `>pdf`, `>record`, `>bookmarks`, `>water`, `>privacy`...).

---

## Kiến trúc Adapter theo Hệ điều hành

| Hệ điều hành | Adapter | Cơ chế tích hợp gốc |
| --- | --- | --- |
| **Windows** | `src/main/platform/windows.ts` | Cầu nối PowerShell NDJSON chạy nền: WinRT SMTC (media), CoreAudio COM (`IAudioEndpointVolume` / mic), WMI/CIM (pin, độ sáng), WinRT OCR và Win32 `StripOverlayChrome` + `setShape`. |
| **macOS** | `src/main/platform/macos.ts` | Căn sát tai thỏ (`0px`), AppleScript (Spotify / Apple Music), `pmset` (pin), Apple Vision OCR gốc (VI+EN), độ sáng `DisplayServices` + đổi loa `CoreAudio` / Homebrew 1-click và quay âm thanh nội bộ qua `ScreenCaptureKit`. |
| **Linux** | `src/main/platform/linux.ts` | MPRIS2 (`playerctl`), PipeWire (`wpctl`) / PulseAudio (`pactl`), `/sys/class/power_supply`, `ss` fallback, `autostart .desktop`, hỗ trợ cả X11 & Wayland (`grim`+`slurp`, `flameshot`). |

---

## Dành cho lập trình viên (Chạy từ mã nguồn)

> Nếu bạn chỉ muốn sử dụng ứng dụng, hãy tải trực tiếp ở mục [**Tải về và dùng ngay**](#tải-về-và-dùng-ngay-không-cần-biết-code) phía trên, không cần làm các bước dưới đây.

### Yêu cầu hệ thống
- **Node.js** `>= 20`
- **pnpm** `>= 10` (khuyến nghị `pnpm 12`)

### Chạy ở môi trường phát triển
```bash
# 1. Cài đặt dependencies
pnpm install

# 2. Chạy chế độ dev (Vite + tsup watch + Electron hot-reload)
pnpm dev

# 3. Hoặc build bản production và khởi chạy ngay
pnpm start
```

### Danh sách lệnh chính
```bash
pnpm typecheck      # Kiểm tra kiểu TypeScript (tsc --noEmit)
pnpm build          # Typecheck + build Electron main/preload + build Vite renderer
pnpm start          # Build và mở Axiom Island
pnpm pack           # Đóng gói thư mục chưa nén (kiểm tra nhanh)
pnpm dist:win       # Đóng gói bộ cài Windows (NSIS Installer + Portable .exe)
pnpm dist:mac       # Đóng gói macOS (.dmg arm64 & x64)
pnpm dist:linux     # Đóng gói Linux (AppImage, .deb, .tar.gz)
pnpm dist:linux:tar # Đóng gói nhanh Linux (.tar.gz x64)
```

> **Lưu ý khi phát hành**: Bộ cài đóng gói trong `release/` không được đẩy vào nhánh Git mã nguồn. Mỗi phiên bản phát hành tạo một tag riêng dạng `v*` (ví dụ `v1.1.0`, `v1.2.0`...) để luôn giữ nguyên các bản phát hành trước đó trên GitHub Releases; GitHub Actions trong [`.github/workflows/release.yml`](.github/workflows/release.yml) sẽ tự động build bản cài cho Windows, macOS và Linux kèm tiện ích đồng bộ YouTube.

---

## Phím tắt & Cử chỉ

| Thao tác | Chức năng |
| --- | --- |
| `Ctrl/Cmd + Shift + Space` | Mở rộng / Thu gọn island (có thể đổi trong Cài đặt) |
| `Ctrl/Cmd + Shift + I` | Ẩn / Hiện hoàn toàn island |
| `Ctrl/Cmd + K` | Mở Bảng lệnh nhanh (Command Palette) |
| `Esc` | Đóng Bảng lệnh hoặc thu gọn island |
| **Click ra ngoài desktop** | Tự động thu gọn island (khi không bật Ghim) |
| **Rê chuột lên mép trên** | Mở nhanh dạng xem trước (Hover-to-Peek) |
| **Cuộn chuột trên thanh pill** | Tăng / giảm âm lượng hệ thống trực tiếp (`±4%`) |
| **Kéo thả tệp vào pill** | Thêm nhanh vào Khay Tệp Thông Minh (Shelf) |

---

## Localhost Live Activity Webhook

Ứng dụng mở sẵn một HTTP server nội bộ tại `http://127.0.0.1:47821` (tự chuyển cổng phụ nếu cổng mặc định đang bận) để nhận thông báo trực tiếp từ terminal, CI/CD hoặc script cá nhân:

- `GET /health` — Kiểm tra trạng thái server và cổng đang chạy
- `GET /ai` — Lấy danh sách AI đang chạy, lịch sử thông báo và trạng thái chuông
- `POST /ai` — Gửi request/thông báo từ AI (hỗ trợ JSON tự do, Claude Code hook & Codex hook) → reo chuông **Ting-Ting** + nhấp nháy Dynamic Island
- `POST /ai/bell` — Bật/tắt chuông thông báo (`{"enabled": false}` hoặc `{"muted": true}`)
- `DELETE /ai/alert` — Đóng thông báo AI đang nhấp nháy
- `GET /activities` — Lấy danh sách Live Activity đang hiển thị
- `POST /activity` — Đẩy một Live Activity mới lên island
- `POST /media-sync` — Đồng bộ mốc thời gian, ảnh bìa HD & phụ đề gốc trực tiếp từ tiện ích Chrome/Edge YouTube
- `DELETE /activity/:id` — Đóng một Live Activity theo `id`

Ví dụ gửi request AI để báo **Ting-Ting** + nhấp nháy Dynamic Island:

```bash
curl -X POST http://127.0.0.1:47821/ai \
  -H "Content-Type: application/json" \
  -d '{"agent":"Claude Code","status":"waiting","title":"AI cần xác nhận","message":"Đã xử lý xong — bấm để kiểm tra"}'
```

---

## Cấu trúc thư mục

```text
├── .github/workflows/   # CI đóng gói đa nền tảng Windows / macOS / Linux
├── assets/              # Biểu tượng ứng dụng đa nền tảng (.ico, .icns, .png)
├── extensions/          # Tiện ích Chrome/Edge đồng bộ lời & phụ đề trực tiếp từ YouTube
├── scripts/             # Launcher khởi động Electron sạch biến môi trường
├── src/
│   ├── main/            # Tiến trình chính Electron (Window, Tray, IPC)
│   │   ├── platform/    # Adapter gốc cho Windows, macOS, Linux
│   │   └── services/    # Weather, Lyrics, Calendar, LAN Drop, Notes, Webhook...
│   ├── preload/         # Cầu nối contextBridge an toàn giữa Main & Renderer
│   ├── renderer/        # Giao diện React 19, i18n, RK4 Spring, Web Audio synth
│   │   ├── components/  # 8 tab chính (gồm AI Monitor), Command Palette và 4 nhóm Life Hub
│   │   └── utils/       # Command Engine, formatters, xử lý ảnh WebP
│   └── shared/          # Kiểu dữ liệu, hằng số, i18n, thuật toán bo góc & tiện ích
├── LICENSE              # Giấy phép mã nguồn mở MIT
├── electron-builder.yml # Cấu hình đóng gói installer đa nền tảng
├── package.json
├── tsconfig.json
├── tsup.config.ts
└── vite.config.ts
```

---

## Giấy phép

Phát hành theo giấy phép [**MIT**](LICENSE).
