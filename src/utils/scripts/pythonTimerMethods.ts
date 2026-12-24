import type { ScriptTemplateContext } from './scriptShared';

export function buildPythonTimerMethods(ctx: ScriptTemplateContext): string {
  const { isEn } = ctx;
  return `    def bind_spin_interactions(self, entry, field_type):
        """${isEn ? 'Bind mouse wheel and Up/Down arrow keys to increment/decrement input fields.' : '마우스 휠 및 방향키(상/하) 입력으로 숫자를 증감할 수 있도록 바인딩합니다.'}"""
        entry.bind("<MouseWheel>", lambda event: self.handle_spin(event, entry, field_type, "wheel"))
        entry.bind("<Button-4>", lambda event: self.handle_spin(event, entry, field_type, "up"))
        entry.bind("<Button-5>", lambda event: self.handle_spin(event, entry, field_type, "down"))
        entry.bind("<Up>", lambda event: self.handle_spin(event, entry, field_type, "up"))
        entry.bind("<Down>", lambda event: self.handle_spin(event, entry, field_type, "down"))

    def handle_spin(self, event, entry, field_type, direction):
        if self.timer_running:
            return "break"

        delta = (1 if event.delta > 0 else -1) if direction == "wheel" else (1 if direction == "up" else -1)
        try:
            val = int(entry.get() or 0)
        except ValueError:
            val = 0

        if field_type == "h":
            min_val, max_val, wrap = (0, 23, True) if self.run_type == "schedule" else (0, 999, False)
        else:
            min_val, max_val, wrap = 0, 59, True

        new_val = val + delta
        if wrap:
            new_val = min_val if new_val > max_val else (max_val if new_val < min_val else new_val)
        else:
            new_val = max(min_val, min(max_val, new_val))

        entry.delete(0, tk.END)
        entry.insert(0, str(new_val))
        return "break"

    def toggle_always_on_top(self):
        self.root.attributes("-topmost", self.always_on_top.get())

    def get_mode_label(self, mode):
        if self.lang == "en":
            return {"shutdown": "Shutdown", "restart": "Restart", "sleep": "Sleep", "screenoff": "Screen Off", "logout": "Logout"}.get(mode, "Power Action")
        return {"shutdown": "종료", "restart": "재시작", "sleep": "절전", "screenoff": "화면 끄기", "logout": "로그아웃"}.get(mode, "전원 동작")

    def set_mode(self, mode):
        self.mode = mode
        for m_id, btn in self.mode_buttons.items():
            btn.configure(bg=(ACCENT_RED if mode == "shutdown" else ACCENT_BLUE) if m_id == mode else DARK_CARD, fg="white" if m_id == mode else TEXT_COLOR)

    def set_run_type(self, run_type):
        if self.timer_running:
            messagebox.showwarning(
                "${isEn ? 'Warning' : '오류'}",
                "${isEn ? 'Please stop or reset the running timer first.' : '예약이 이미 가동 중일 때는 변경할 수 없습니다. 리셋 후 변경하십시오.'}"
            )
            return

        self.run_type = run_type
        if run_type == "timer":
            self.btn_type_timer.configure(bg=ACCENT_BLUE, fg="white")
            self.btn_type_schedule.configure(bg=DARK_CARD, fg=TEXT_COLOR)
            self.lbl_input_guide.configure(text="${isEn ? '[Duration] Enter hours/minutes/seconds before trigger:' : '[경과 시간 입력] 몇 시간/분/초 후에 전원을 제어할지 지정하십시오.'}")
            self.lbl_field_1.configure(text="${isEn ? 'Hour' : '시 (H)'}")
            self.lbl_field_2.configure(text="${isEn ? 'Min' : '분 (M)'}")
            self.lbl_field_3.grid(row=0, column=2, padx=5)
            self.ent_s.grid(row=1, column=2, padx=5)
            self.btn_start.configure(text="${isEn ? '▶ Start Timer' : '▶ 타이머 시작'}")
        else:
            self.btn_type_timer.configure(bg=DARK_CARD, fg=TEXT_COLOR)
            self.btn_type_schedule.configure(bg=ACCENT_BLUE, fg="white")
            self.lbl_input_guide.configure(text="${isEn ? '[Clock Schedule] Specify target hour and minute (24h format):' : '[특정 예약 시각 지정] 24시 형식으로 실행할 시와 분을 입력하십시오.'}")
            self.lbl_field_1.configure(text="${isEn ? 'Hour (0-23)' : '시 (0~23)'}")
            self.lbl_field_2.configure(text="${isEn ? 'Min (0-59)' : '분 (0~59)'}")
            self.lbl_field_3.grid_forget()
            self.ent_s.grid_forget()
            self.btn_start.configure(text="${isEn ? '▶ Schedule Clock' : '▶ 특정 시각 예약'}")

    def start_timer(self):
        if self.timer_running:
            self.toggle_pause()
            return
        try:
            h = int(self.ent_h.get() or 0)
            m = int(self.ent_m.get() or 0)
            if self.run_type == "timer":
                s = int(self.ent_s.get() or 0)
                total = (h * 3600) + (m * 60) + s
                if total <= 0:
                    messagebox.showwarning("${isEn ? 'Error' : '오류'}", "${isEn ? 'Please set duration to at least 1 second.' : '시간을 1초 이상으로 입력하세요.'}")
                    return
                self.start_timer_with_seconds(total)
            else:
                if not (0 <= h <= 23) or not (0 <= m <= 59):
                    messagebox.showerror("${isEn ? 'Error' : '오류'}", "${isEn ? 'Hours must be 0-23 and minutes 0-59.' : '시는 0~23, 분은 0~59 사이로 입력하십시오.'}")
                    return
                now = datetime.datetime.now()
                target_time = now.replace(hour=h, minute=m, second=0, microsecond=0)
                if target_time <= now:
                    target_time += datetime.timedelta(days=1)
                total_seconds = int((target_time - now).total_seconds())
                mode_txt = self.get_mode_label(self.mode)
                date_str = target_time.strftime("${isEn ? '%Y-%m-%d %H:%M' : '%m월 %d일 %H시 %M분'}")
                if messagebox.askyesno(
                    "${isEn ? 'Confirm Schedule' : '예약 확인'}",
                    f"${isEn ? 'Scheduled Time: {date_str}\\nTrigger [{mode_txt}] at this time?' : '설정 시각: {date_str}\\n해당 시각에 [{mode_txt}] 작업을 시작하시겠습니까?'}"
                ):
                    self.start_timer_with_seconds(total_seconds)
        except ValueError:
            messagebox.showerror("${isEn ? 'Error' : '오류'}", "${isEn ? 'Please enter valid numbers only.' : '유효한 정수 숫자만 입력할 수 있습니다.'}")

    def start_timer_with_seconds(self, seconds):
        self.remaining_seconds = seconds
        self.timer_running = True
        self.timer_paused = False
        self.btn_start.configure(text="${isEn ? '⏸ Pause' : '⏸ 일시정지'}", bg="#eab308")
        self.update_countdown()

    def reset_timer(self):
        self.timer_running = False
        self.timer_paused = False
        self.btn_start.configure(text="${isEn ? '▶ Start Timer' : '▶ 타이머 시작'}", bg=ACCENT_BLUE, state="normal")
        self.lbl_timer.configure(text="00:30:00", fg="#60a5fa")

    def toggle_pause(self):
        if not self.timer_running:
            return
        self.timer_paused = not self.timer_paused
        if self.timer_paused:
            self.btn_start.configure(text="${isEn ? '▶ Resume' : '▶ 다시 시작'}", bg=ACCENT_BLUE)
            self.lbl_timer.configure(fg="#eab308")
        else:
            self.btn_start.configure(text="${isEn ? '⏸ Pause' : '⏸ 일시정지'}", bg="#eab308")
            self.lbl_timer.configure(fg="#60a5fa")
            self.update_countdown()

    def update_countdown(self):
        if not self.timer_running or self.timer_paused:
            return
        if self.remaining_seconds > 0:
            h, rem = divmod(self.remaining_seconds, 3600)
            m, s = divmod(rem, 60)
            self.lbl_timer.configure(text=f"{h:02d}:{m:02d}:{s:02d}")
            self.remaining_seconds -= 1
            self.root.after(1000, self.update_countdown)
        else:
            self.lbl_timer.configure(text="00:00:00", fg=ACCENT_RED)
            self.execute_power_action()`;
}
