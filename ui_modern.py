"""
ui_modern.py
Shared zero-dependency Modern Dark Slate & High-DPI Tkinter UI primitives
for PowerController (main.py) and PowerNetworkScheduler (network_scheduler.py).
"""

import sys
import math

try:
    import tkinter as tk
    from tkinter import ttk
    TK_AVAILABLE = True
except ImportError:
    tk = None
    ttk = None
    TK_AVAILABLE = False


# =====================================================================
# 1. Windows High-DPI Awareness & Scaling Helpers
# =====================================================================
_DPI_INITIALIZED = False


def enable_high_dpi_awareness():
    """Enable Per-Monitor / System High-DPI awareness on Windows before tk.Tk()."""
    global _DPI_INITIALIZED
    if _DPI_INITIALIZED:
        return
    _DPI_INITIALIZED = True
    if sys.platform != "win32":
        return
    try:
        import ctypes
        try:
            # PROCESS_SYSTEM_DPI_AWARE (1) avoids jarring dynamic relayout jumps across mixed monitors
            # while giving razor-sharp rendering on 100%-200% displays.
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except Exception:
            try:
                ctypes.windll.user32.SetProcessDPIAware()
            except Exception:
                pass
    except Exception:
        pass


def get_dpi_scale(widget=None):
    """Return display scaling multiplier relative to 96 DPI (clamped safely)."""
    if not TK_AVAILABLE or widget is None:
        return 1.0
    try:
        dpi = float(widget.winfo_fpixels("1i"))
        scale = dpi / 96.0
        return max(1.0, min(2.5, scale))
    except Exception:
        return 1.0


def get_ui_font(lang="ko", size=9, weight="normal", mono=False, slant=None):
    """Return crisp native Windows UI or tabular monospace font tuple."""
    if mono:
        family = "Consolas"
    elif lang == "ko":
        family = "Malgun Gothic"
    else:
        family = "Segoe UI"

    styles = []
    if weight and weight != "normal":
        styles.append(weight)
    if slant:
        styles.append(slant)
    if styles:
        return (family, size, " ".join(styles))
    return (family, size)


# =====================================================================
# 2. Preview-Matched Dark Slate & Extended Theme Palette
# =====================================================================
SLATE_TOKENS = {
    "canvas_bg": "#020617",   # Deepest outer background (slate-950)
    "bg": "#0f172a",          # Main window surface (slate-900)
    "card": "#1e293b",        # Elevated card surface (slate-800)
    "subcard": "#162032",     # Nested subtle surface
    "input_bg": "#0b1221",    # Recessed input trough
    "border": "#334155",      # 1px hairline border (slate-700)
    "border_active": "#3b82f6",
    "text": "#f8fafc",        # Primary text (slate-50)
    "subtext": "#94a3b8",     # Muted text (slate-400)
    "blue": "#2563eb",        # Primary action blue
    "blue_hover": "#3b82f6",
    "red": "#dc2626",         # Shutdown / danger crimson
    "red_hover": "#ef4444",
    "green": "#10b981",       # Online / eco emerald
    "yellow": "#f59e0b",      # Alarm / amber warning
    "indigo": "#6366f1",      # Sleep mode indigo
    "secondary": "#334155",
    "hover": "#273549",
}


def _rounded_rect_points(x1, y1, x2, y2, r):
    """Generate polygon points for a smooth rounded rectangle on tk.Canvas."""
    r = max(2, min(r, (x2 - x1) / 2.0, (y2 - y1) / 2.0))
    return [
        x1 + r, y1,
        x2 - r, y1,
        x2, y1,
        x2, y1 + r,
        x2, y2 - r,
        x2, y2,
        x2 - r, y2,
        x1 + r, y2,
        x1, y2,
        x1, y2 - r,
        x1, y1 + r,
        x1, y1,
    ]


# =====================================================================
# 3. Canvas Rounded Card Container (Auto-Sizing & Theme-Aware)
# =====================================================================
_base_frame = tk.Frame if TK_AVAILABLE else object


class RoundedCardFrame(_base_frame):
    """
    A Tkinter container drawn with a rounded Canvas background + 1px hairline border,
    housing an inner `self.body` Frame that grows smoothly with child widgets.
    """

    def __init__(
        self,
        parent,
        bg="#0f172a",
        card_bg="#1e293b",
        border_color="#334155",
        radius=12,
        padx=10,
        pady=8,
        border_width=1,
        title="",
        title_fg="#60a5fa",
        title_font=None,
        **kwargs,
    ):
        if not TK_AVAILABLE:
            return
        super().__init__(parent, bg=bg, bd=0, highlightthickness=0, **kwargs)
        self._outer_bg = bg
        self._card_bg = card_bg
        self._border_color = border_color
        self._radius = radius
        self._padx = padx
        self._pady = pady
        self._border_width = border_width

        self.canvas = tk.Canvas(self, bg=bg, bd=0, highlightthickness=0, height=40)
        self.canvas.pack(fill="both", expand=True)

        self.body = tk.Frame(self.canvas, bg=card_bg, bd=0, highlightthickness=0)
        self._rect_id = None
        self._win_id = self.canvas.create_window((padx, pady), window=self.body, anchor="nw")

        self.title_label = None
        if title is not None and title != "":
            self.title_label = tk.Label(
                self.body,
                text=title,
                bg=card_bg,
                fg=title_fg,
                font=title_font or get_ui_font("ko", 9, "bold"),
                anchor="w",
            )
            self.title_label.pack(fill="x", pady=(0, 4))
            self.title_label._ui_modern_managed = True

        # Mark internal widgets so recursive legacy theme updaters cooperate cleanly
        self._ui_modern_managed = True
        self.canvas._ui_modern_managed = True
        self.body._ui_modern_managed = True
        self._retheme_card = self.retheme_from_dict

        self.canvas.bind("<Configure>", self._on_canvas_configure)
        self.body.bind("<Configure>", self._on_body_configure)

    def set_title(self, text, fg=None, font=None):
        if self.title_label is None:
            self.title_label = tk.Label(
                self.body,
                text=text,
                bg=self._card_bg,
                fg=fg or "#60a5fa",
                font=font or get_ui_font("ko", 9, "bold"),
                anchor="w",
            )
            self.title_label.pack(fill="x", pady=(0, 4))
            self.title_label._ui_modern_managed = True
        else:
            kw = {"text": text}
            if fg is not None:
                kw["fg"] = fg
            if font is not None:
                kw["font"] = font
            self.title_label.configure(**kw)

    def _redraw_shape(self, w, h):
        if w < 8 or h < 8:
            return
        pts = _rounded_rect_points(1, 1, w - 2, h - 2, self._radius)
        if self._rect_id is None:
            self._rect_id = self.canvas.create_polygon(
                pts,
                smooth=True,
                splinesteps=16,
                fill=self._card_bg,
                outline=self._border_color,
                width=self._border_width,
            )
            self.canvas.tag_lower(self._rect_id)
        else:
            self.canvas.coords(self._rect_id, *pts)
            self.canvas.itemconfig(
                self._rect_id,
                fill=self._card_bg,
                outline=self._border_color,
                width=self._border_width,
            )

    def _on_canvas_configure(self, event):
        w = max(20, event.width)
        inner_w = max(10, w - (self._padx * 2))
        self.canvas.itemconfig(self._win_id, width=inner_w)
        req_h = max(24, self.body.winfo_reqheight() + (self._pady * 2))
        if abs(int(self.canvas.cget("height")) - req_h) > 1:
            self.canvas.configure(height=req_h)
        self._redraw_shape(w, max(event.height, req_h))

    def _on_body_configure(self, event=None):
        req_h = max(24, self.body.winfo_reqheight() + (self._pady * 2))
        cur_h = int(float(self.canvas.cget("height") or 0))
        if cur_h != req_h:
            self.canvas.configure(height=req_h)
        w = self.canvas.winfo_width()
        if w > 10:
            self._redraw_shape(w, req_h)

    def retheme(self, bg=None, card_bg=None, border_color=None):
        if bg is not None:
            self._outer_bg = bg
            super().configure(bg=bg)
            self.canvas.configure(bg=bg)
        if card_bg is not None:
            self._card_bg = card_bg
            self.body.configure(bg=card_bg)
            if self.title_label is not None:
                self.title_label.configure(bg=card_bg)
        if border_color is not None:
            self._border_color = border_color
        if self._rect_id is not None:
            self.canvas.itemconfig(
                self._rect_id,
                fill=self._card_bg,
                outline=self._border_color,
            )

    def retheme_from_dict(self, theme_dict, old_theme=None):
        new_bg = theme_dict.get("bg", self._outer_bg)
        new_card = theme_dict.get("card", self._card_bg)
        new_border = theme_dict.get("border", theme_dict.get("secondary", self._border_color))
        old_card = (old_theme or {}).get("card")
        old_bg = (old_theme or {}).get("bg")
        self.retheme(bg=new_bg, card_bg=new_card, border_color=new_border)
        self._sync_children_colors(self.body, theme_dict, old_card, old_bg)

    def _sync_children_colors(self, parent, theme_dict, old_card, old_bg):
        new_bg = theme_dict.get("bg", self._outer_bg)
        new_card = theme_dict.get("card", self._card_bg)
        new_input = theme_dict.get("input_bg", new_bg)
        new_text = theme_dict.get("text", "#f8fafc")
        new_sub = theme_dict.get("subtext", "#94a3b8")
        new_blue = theme_dict.get("blue", "#2563eb")
        new_red = theme_dict.get("red", "#dc2626")
        new_green = theme_dict.get("green", "#10b981")
        new_sec = theme_dict.get("secondary", "#334155")

        for child in parent.winfo_children():
            if getattr(child, "_ui_modern_managed", False):
                if hasattr(child, "_retheme_card"):
                    child._retheme_card(theme_dict)
                continue
            try:
                cfg = child.configure()
                if isinstance(child, (tk.Frame, tk.Label)):
                    cur_bg = child.cget("bg")
                    if cur_bg in (old_card, old_bg, "#1e293b", "#1f2937", "#334155", "#ffffff", "#faf6ee", "#0f172a"):
                        child.configure(bg=new_card)
                if isinstance(child, tk.Checkbutton):
                    child.configure(
                        bg=new_card,
                        activebackground=new_card,
                        selectcolor=new_input,
                        fg=new_text,
                        activeforeground=new_text,
                    )
                elif isinstance(child, tk.Label):
                    cur_fg = child.cget("fg")
                    if cur_fg in ("#9ca3af", "#94a3b8", "#6b7280", "#cbd5e1", "#8d795f", "#475569"):
                        child.configure(fg=new_sub)
                    elif cur_fg in ("#3b82f6", "#2563eb", "#60a5fa", "#475569", "#8c785c"):
                        child.configure(fg=new_blue)
                    elif cur_fg in ("#10b981", "#34d399", "#059669", "#4a5d4e"):
                        child.configure(fg=new_green)
                    elif cur_fg in ("#ef4444", "#dc2626", "#f87171", "#ba3c2a"):
                        child.configure(fg=new_red)
                    else:
                        child.configure(fg=new_text)
                elif isinstance(child, tk.Entry):
                    child.configure(
                        bg=new_input,
                        fg=new_text,
                        insertbackground=new_text,
                        highlightbackground=theme_dict.get("border", new_sec),
                    )
                elif isinstance(child, tk.Menubutton):
                    child.configure(
                        bg=new_input,
                        fg=new_text,
                        activebackground=new_blue,
                        activeforeground="white",
                        highlightbackground=theme_dict.get("border", new_sec),
                    )
                    try:
                        m = child.nametowidget(child.cget("menu"))
                        m.configure(bg=new_card, fg=new_text, activebackground=new_blue, activeforeground="white")
                    except Exception:
                        pass
            except Exception:
                pass
            self._sync_children_colors(child, theme_dict, old_card, old_bg)


# =====================================================================
# 4. Circular Countdown Progress Gauge (Preview Hero Widget)
# =====================================================================
_base_canvas = tk.Canvas if TK_AVAILABLE else object


class CircularTimerGauge(_base_canvas):
    """
    Smooth Canvas circular progress ring + digital HH:MM:SS readout + mode & target caption.
    Matches the preview's high-contrast countdown ring aesthetic.
    """

    def __init__(
        self,
        parent,
        size=192,
        stroke=10,
        bg="#1e293b",
        track_color="#0f172a",
        border_color="#334155",
        accent_color="#3b82f6",
        text_color="#f8fafc",
        subtext_color="#94a3b8",
        lang="ko",
        **kwargs,
    ):
        if not TK_AVAILABLE:
            return
        scale = get_dpi_scale(parent)
        self._size = int(size * min(1.35, max(1.0, scale)))
        self._stroke = max(7, int(stroke * min(1.25, max(1.0, scale))))
        super().__init__(
            parent,
            width=self._size,
            height=self._size,
            bg=bg,
            bd=0,
            highlightthickness=0,
            **kwargs,
        )
        self._ui_modern_managed = True
        self._bg = bg
        self._track_color = track_color
        self._border_color = border_color
        self._accent_color = accent_color
        self._text_color = text_color
        self._subtext_color = subtext_color
        self._lang = lang
        self._progress = 1.0
        self._time_text = "00:30:00"
        self._mode_text = "⚡ 종료" if lang == "ko" else "⚡ Shut down"
        self._sub_text = "대기 상태" if lang == "ko" else "Standby"

        self._build_items()

    def _build_items(self):
        s = self._size
        pad = self._stroke + 6
        cx = s / 2.0
        cy = s / 2.0

        # Subtle inner dial disk
        self._dial_id = self.create_oval(
            pad - 2, pad - 2, s - pad + 2, s - pad + 2,
            fill=self._track_color,
            outline=self._border_color,
            width=1,
        )
        # Background circular track
        self._track_id = self.create_oval(
            pad, pad, s - pad, s - pad,
            outline=self._border_color,
            width=self._stroke,
        )
        # Dynamic progress arc (start=90 top, sweeping clockwise -> negative extent)
        self._arc_id = self.create_arc(
            pad, pad, s - pad, s - pad,
            start=90,
            extent=-359.9,
            style="arc",
            outline=self._accent_color,
            width=self._stroke,
        )
        # Mode caption (top inside ring)
        self._mode_id = self.create_text(
            cx,
            cy - int(s * 0.20),
            text=self._mode_text,
            fill=self._accent_color,
            font=get_ui_font(self._lang, 9, "bold"),
        )
        # Hero digital HH:MM:SS readout (center)
        self._time_id = self.create_text(
            cx,
            cy + 2,
            text=self._time_text,
            fill=self._text_color,
            font=get_ui_font(self._lang, 22, "bold", mono=True),
        )
        # Target / status caption (bottom inside ring)
        self._sub_id = self.create_text(
            cx,
            cy + int(s * 0.22),
            text=self._sub_text,
            fill=self._subtext_color,
            font=get_ui_font(self._lang, 8),
        )

    def update_state(
        self,
        time_text=None,
        progress=None,
        accent_color=None,
        mode_text=None,
        sub_text=None,
        time_color=None,
        lang=None,
    ):
        if lang is not None and lang != self._lang:
            self._lang = lang
            self.itemconfig(self._mode_id, font=get_ui_font(lang, 9, "bold"))
            self.itemconfig(self._sub_id, font=get_ui_font(lang, 8))
        if time_text is not None:
            self._time_text = time_text
            self.itemconfig(self._time_id, text=time_text)
        if time_color is not None:
            self.itemconfig(self._time_id, fill=time_color)
        if accent_color is not None:
            self._accent_color = accent_color
            self.itemconfig(self._arc_id, outline=accent_color)
            self.itemconfig(self._mode_id, fill=accent_color)
        if mode_text is not None:
            self._mode_text = mode_text
            self.itemconfig(self._mode_id, text=mode_text)
        if sub_text is not None:
            self._sub_text = sub_text
            self.itemconfig(self._sub_id, text=sub_text)
        if progress is not None:
            p = max(0.0, min(1.0, float(progress)))
            self._progress = p
            extent = -359.9 if p >= 0.999 else (-0.1 if p <= 0.0 else -(p * 360.0))
            self.itemconfig(self._arc_id, extent=extent)

    def retheme(self, bg=None, track_color=None, border_color=None, text_color=None, subtext_color=None, accent_color=None):
        if bg is not None:
            self._bg = bg
            super().configure(bg=bg)
        if track_color is not None:
            self._track_color = track_color
            self.itemconfig(self._dial_id, fill=track_color)
        if border_color is not None:
            self._border_color = border_color
            self.itemconfig(self._dial_id, outline=border_color)
            self.itemconfig(self._track_id, outline=border_color)
        if text_color is not None:
            self._text_color = text_color
            self.itemconfig(self._time_id, fill=text_color)
        if subtext_color is not None:
            self._subtext_color = subtext_color
            self.itemconfig(self._sub_id, fill=subtext_color)
        if accent_color is not None:
            self._accent_color = accent_color
            self.itemconfig(self._arc_id, outline=accent_color)
            self.itemconfig(self._mode_id, fill=accent_color)

    def configure(self, cnf=None, **kw):
        text_val = kw.pop("text", None)
        fg_val = kw.pop("fg", kw.pop("foreground", None))
        bg_val = kw.pop("bg", kw.pop("background", None))
        font_val = kw.pop("font", None)
        if text_val is not None:
            self.update_state(time_text=text_val)
        if fg_val is not None:
            self.update_state(time_color=fg_val)
        if bg_val is not None:
            self.retheme(bg=bg_val)
        if font_val is not None:
            try:
                self.itemconfig(self._time_id, font=font_val)
            except Exception:
                pass
        if cnf or kw:
            return super().configure(cnf, **kw)

    config = configure

    def cget(self, key):
        if key == "text":
            return self._time_text
        if key in ("fg", "foreground"):
            return self._text_color
        return super().cget(key)


# =====================================================================
# 5. Hover Helper for Standard Buttons & Seat Tiles
# =====================================================================
def attach_hover_effect(widget, normal_bg, hover_bg, normal_fg=None, hover_fg=None, active_check=None):
    """Attach lightweight <Enter>/<Leave> color hover feedback to any tk widget."""
    if not TK_AVAILABLE or widget is None:
        return

    def _on_enter(_e):
        if callable(active_check) and active_check():
            return
        try:
            widget.configure(bg=hover_bg)
            if hover_fg is not None:
                widget.configure(fg=hover_fg)
        except Exception:
            pass

    def _on_leave(_e):
        if callable(active_check) and active_check():
            return
        try:
            widget.configure(bg=normal_bg)
            if normal_fg is not None:
                widget.configure(fg=normal_fg)
        except Exception:
            pass

    widget.bind("<Enter>", _on_enter, add="+")
    widget.bind("<Leave>", _on_leave, add="+")


# =====================================================================
# 6. Lightweight Rounded Seat Tile Canvas (for 50-PC Control Tower)
# =====================================================================
class SeatTileCanvas(_base_canvas):
    """High-density rounded PC tile rendered on a single Canvas for crisp 50-PC grids."""

    def __init__(
        self,
        parent,
        canvas_bg="#0b1120",
        tile_bg="#171c28",
        border_color="#334155",
        hover_border="#60a5fa",
        border_width=1,
        seat_text="#01",
        seat_fg="#e2e8f0",
        status_text="OFF",
        status_fg="#94a3b8",
        ip_text="192.168.0.1",
        ip_fg="#93c5fd",
        meta_text="-",
        meta_fg="#94a3b8",
        lang="ko",
        height=64,
        **kwargs,
    ):
        if not TK_AVAILABLE:
            return
        scale = get_dpi_scale(parent)
        h = int(height * min(1.3, max(1.0, scale)))
        super().__init__(
            parent,
            height=h,
            bg=canvas_bg,
            bd=0,
            highlightthickness=0,
            cursor="hand2",
            **kwargs,
        )
        self._tile_bg = tile_bg
        self._border_color = border_color
        self._hover_border = hover_border
        self._border_width = border_width
        self._radius = 9
        self._rect_id = None

        self._seat_id = self.create_text(8, 13, anchor="w", text=seat_text, fill=seat_fg, font=("Consolas", 8, "bold"))
        self._status_id = self.create_text(100, 13, anchor="e", text=status_text, fill=status_fg, font=("Consolas", 7, "bold"))
        self._ip_id = self.create_text(8, 32, anchor="w", text=ip_text, fill=ip_fg, font=("Consolas", 8, "bold"))
        self._meta_id = self.create_text(8, 50, anchor="w", text=meta_text, fill=meta_fg, font=get_ui_font(lang, 7))

        self.bind("<Configure>", self._on_resize)
        self.bind("<Enter>", lambda _e: self._set_hover(True))
        self.bind("<Leave>", lambda _e: self._set_hover(False))

    def _on_resize(self, event):
        w = max(60, event.width)
        h = max(48, event.height)
        pts = _rounded_rect_points(1, 1, w - 2, h - 2, self._radius)
        if self._rect_id is None:
            self._rect_id = self.create_polygon(
                pts,
                smooth=True,
                splinesteps=14,
                fill=self._tile_bg,
                outline=self._border_color,
                width=self._border_width,
            )
            self.tag_lower(self._rect_id)
        else:
            self.coords(self._rect_id, *pts)
        self.coords(self._status_id, w - 8, 13)

    def _set_hover(self, entering):
        if self._rect_id is not None:
            try:
                self.itemconfig(
                    self._rect_id,
                    outline=self._hover_border if entering else self._border_color,
                    width=max(1, self._border_width) if not entering else 2,
                )
            except Exception:
                pass

