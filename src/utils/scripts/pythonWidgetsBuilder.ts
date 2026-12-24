import type { ScriptTemplateContext } from './scriptShared';

export function buildPythonWidgetsSection(ctx: ScriptTemplateContext): string {
  const { isEn, safeName } = ctx;
  return `    def create_widgets(self):
        """${isEn ? 'Build Tkinter GUI controls, spinboxes, and action buttons.' : 'Tkinter GUI 위젯, 시간 입력 스핀박스 및 실행 제어 버튼을 구성합니다.'}"""
        header_frame = tk.Frame(self.root, bg=DARK_BG, pady=6)
        header_frame.pack(fill="x", padx=15)

        title_text = "${isEn ? `⚡ ${safeName} · System Power Agent` : `⚡ ${safeName} · 스마트 전원 제어 (AhBiYout)`}"
        title_label = tk.Label(header_frame, text=title_text, font=("Arial", 11, "bold"), fg=TEXT_COLOR, bg=DARK_BG)
        title_label.pack(side="left")

        # ${isEn ? 'Top quick toggles: Always on Top & Windows Startup registration' : '상단 빠른 옵션: 창 항상 위 고정 및 Windows 시작 시 자동 실행'}
        options_frame = tk.Frame(self.root, bg=DARK_BG)
        options_frame.pack(fill="x", padx=15, pady=(0, 5))

        pin_btn = tk.Checkbutton(
            options_frame,
            text="${isEn ? '📌 Always on Top' : '📌 상단 고정'}",
            variable=self.always_on_top,
            command=self.toggle_always_on_top,
            bg=DARK_BG,
            fg=TEXT_COLOR,
            selectcolor=DARK_CARD,
            activebackground=DARK_BG,
            activeforeground=TEXT_COLOR,
            font=("Arial", 8, "bold")
        )
        pin_btn.pack(side="left")

        auto_start_btn = tk.Checkbutton(
            options_frame,
            text="${isEn ? '⚙️ Auto Start with Windows' : '⚙️ 시작 시 자동 실행'}",
            variable=self.auto_start,
            command=self.toggle_startup,
            bg=DARK_BG,
            fg=TEXT_COLOR,
            selectcolor=DARK_CARD,
            activebackground=DARK_BG,
            activeforeground=TEXT_COLOR,
            font=("Arial", 8, "bold")
        )
        auto_start_btn.pack(side="right")

        # ${isEn ? 'Power operation mode selector buttons' : '전원 동작 모드 선택 버튼 영역 (종료, 재시작, 절전, 화면끄기, 로그아웃)'}
        mode_frame = tk.Frame(self.root, bg=DARK_BG, pady=5)
        mode_frame.pack(fill="x", padx=15)

        self.mode_buttons = {}
        modes = [
            ("shutdown", "${isEn ? '🔴 Shutdown' : '🔴 종료'}"),
            ("restart", "${isEn ? '🔵 Restart' : '🔵 재시작'}"),
            ("sleep", "${isEn ? '🌙 Sleep' : '🌙 절전'}"),
            ("screenoff", "${isEn ? '💻 ScreenOff' : '💻 화면끔'}"),
            ("logout", "${isEn ? '🚪 Logout' : '🚪 로그아웃'}")
        ]

        for m_id, label in modes:
            btn = tk.Button(
                mode_frame,
                text=label,
                font=("Arial", 8, "bold"),
                bg=ACCENT_RED if m_id == "shutdown" else DARK_CARD,
                fg="white" if m_id == "shutdown" else TEXT_COLOR,
                relief="flat",
                pady=6,
                command=lambda m=m_id: self.set_mode(m)
            )
            btn.pack(side="left", expand=True, fill="x", padx=2)
            self.mode_buttons[m_id] = btn

        # ${isEn ? 'Execution mode switcher: Countdown Duration vs Fixed Clock Time' : '실행 방식 전환: 경과 시간 타이머 vs 특정 시각 정시 예약'}
        type_frame = tk.Frame(self.root, bg=DARK_BG, pady=5)
        type_frame.pack(fill="x", padx=15)

        self.btn_type_timer = tk.Button(
            type_frame,
            text="${isEn ? '⏳ Duration Timer' : '⏳ 시간 타이머 (후)'}",
            font=("Arial", 9, "bold"),
            bg=ACCENT_BLUE,
            fg="white",
            relief="flat",
            pady=4,
            command=lambda: self.set_run_type("timer")
        )
        self.btn_type_timer.pack(side="left", expand=True, fill="x", padx=5)

        self.btn_type_schedule = tk.Button(
            type_frame,
            text="${isEn ? '⏰ Schedule Clock' : '⏰ 특정 시각 예약 (정시)'}",
            font=("Arial", 9, "bold"),
            bg=DARK_CARD,
            fg=TEXT_COLOR,
            relief="flat",
            pady=4,
            command=lambda: self.set_run_type("schedule")
        )
        self.btn_type_schedule.pack(side="left", expand=True, fill="x", padx=5)

        # ${isEn ? 'Digital countdown display panel' : '디지털 카운트다운 LED 디스플레이 패널'}
        self.display_frame = tk.Frame(self.root, bg=DARK_CARD, bd=1, relief="solid")
        self.display_frame.pack(fill="x", padx=20, pady=10)

        self.lbl_timer = tk.Label(
            self.display_frame,
            text="00:30:00",
            font=("Courier", 32, "bold"),
            bg=DARK_CARD,
            fg="#60a5fa"
        )
        self.lbl_timer.pack(pady=10)

        # ${isEn ? 'Hour / Minute / Second spinbox input container' : '시 / 분 / 초 스핀박스 숫자 입력 필드'}
        self.input_parent_frame = tk.Frame(self.root, bg=DARK_BG)
        self.input_parent_frame.pack(fill="x", padx=20)

        self.lbl_input_guide = tk.Label(
            self.input_parent_frame,
            text="${isEn ? '[Duration] Enter hours/minutes/seconds before trigger:' : '[경과 시간 입력] 몇 시간/분/초 후에 전원을 제어할지 지정하십시오.'}",
            font=("Arial", 8, "bold"),
            fg="#9ca3af",
            bg=DARK_BG,
            anchor="w"
        )
        self.lbl_input_guide.pack(fill="x", pady=2)

        self.input_fields_frame = tk.Frame(self.input_parent_frame, bg=DARK_BG)
        self.input_fields_frame.pack(pady=5)

        self.lbl_field_1 = tk.Label(self.input_fields_frame, text="${isEn ? 'Hour' : '시 (H)'}", font=("Arial", 8), fg="#9ca3af", bg=DARK_BG)
        self.lbl_field_1.grid(row=0, column=0, padx=5)
        self.lbl_field_2 = tk.Label(self.input_fields_frame, text="${isEn ? 'Min' : '분 (M)'}", font=("Arial", 8), fg="#9ca3af", bg=DARK_BG)
        self.lbl_field_2.grid(row=0, column=1, padx=5)
        self.lbl_field_3 = tk.Label(self.input_fields_frame, text="${isEn ? 'Sec' : '초 (S)'}", font=("Arial", 8), fg="#9ca3af", bg=DARK_BG)
        self.lbl_field_3.grid(row=0, column=2, padx=5)

        self.ent_h = tk.Entry(self.input_fields_frame, width=5, font=("Arial", 12, "bold"), justify="center")
        self.ent_h.insert(0, "0")
        self.ent_h.grid(row=1, column=0, padx=5)

        self.ent_m = tk.Entry(self.input_fields_frame, width=5, font=("Arial", 12, "bold"), justify="center")
        self.ent_m.insert(0, "30")
        self.ent_m.grid(row=1, column=1, padx=5)

        self.ent_s = tk.Entry(self.input_fields_frame, width=5, font=("Arial", 12, "bold"), justify="center")
        self.ent_s.insert(0, "0")
        self.ent_s.grid(row=1, column=2, padx=5)

        self.bind_spin_interactions(self.ent_h, "h")
        self.bind_spin_interactions(self.ent_m, "m")
        self.bind_spin_interactions(self.ent_s, "s")

        # ${isEn ? 'Primary action controls: Start / Pause and Reset' : '주요 제어 버튼: 타이머 시작/일시정지 및 초기화(리셋)'}
        ctrl_frame = tk.Frame(self.root, bg=DARK_BG, pady=10)
        ctrl_frame.pack(fill="x", padx=20)

        self.btn_start = tk.Button(
            ctrl_frame,
            text="${isEn ? '▶ Start Timer' : '▶ 타이머 시작'}",
            font=("Arial", 10, "bold"),
            bg=ACCENT_BLUE,
            fg="white",
            relief="flat",
            command=self.start_timer
        )
        self.btn_start.pack(side="left", expand=True, fill="x", padx=2)

        self.btn_reset = tk.Button(
            ctrl_frame,
            text="${isEn ? '🔄 Reset' : '🔄 리셋'}",
            font=("Arial", 10, "bold"),
            bg="#374151",
            fg=TEXT_COLOR,
            relief="flat",
            command=self.reset_timer
        )
        self.btn_reset.pack(side="left", expand=True, fill="x", padx=2)

        credit_label = tk.Label(
            self.root,
            text="${isEn ? 'Developer/Copyright: AhBiYout · Cheongun Information System (cisnet.co.kr)' : '개발자/저작권: AhBiYout · (주)청운정보시스템 (cisnet.co.kr)'}",
            font=("Arial", 8),
            fg="#6b7280",
            bg=DARK_BG
        )
        credit_label.pack(side="bottom", pady=5)`;
}
