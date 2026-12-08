import { useEffect, useMemo, useRef, useState } from "react";
import { Cake, Calendar, ChevronLeft, ChevronRight } from "lucide-react";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function parseDate(val: string): { year: number; month: number; day: number } | null {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(val.trim());
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    if (month < 0 || month > 11 || day < 1 || day > 31) return null;
    return { year, month, day };
}

function pad2(n: number) {
    return n < 10 ? `0${n}` : String(n);
}

interface DatePickerInputProps {
    value: string;
    placeholder?: string;
    required?: boolean;
    icon?: string;
    classic?: boolean;
    themeColor?: string;
    onChange: (val: string) => void;
}

export function DatePickerInput({
    value,
    placeholder = "YYYY-MM-DD",
    required,
    icon,
    classic,
    themeColor = "#C69C57",
    onChange,
}: DatePickerInputProps) {
    const [text, setText] = useState(value);
    const [open, setOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    const today = useMemo(() => {
        const d = new Date();
        return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() };
    }, []);

    const parsed = useMemo(() => parseDate(text), [text]);
    const [viewYear, setViewYear] = useState(parsed?.year ?? today.year);
    const [viewMonth, setViewMonth] = useState(parsed?.month ?? today.month);

    useEffect(() => {
        setText(value);
        const p = parseDate(value);
        if (p) {
            setViewYear(p.year);
            setViewMonth(p.month);
        }
    }, [value]);

    useEffect(() => {
        if (!open) return;
        const onDocClick = (e: MouseEvent) => {
            if (!containerRef.current?.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", onDocClick);
        return () => document.removeEventListener("mousedown", onDocClick);
    }, [open]);

    const days = useMemo(() => {
        const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
        const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
        const daysInPrev = new Date(viewYear, viewMonth, 0).getDate();
        const cells: Array<{ year: number; month: number; day: number; outside: boolean }> = [];

        for (let i = firstDayOfWeek - 1; i >= 0; i--) {
            const d = daysInPrev - i;
            const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
            const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
            cells.push({ year: prevYear, month: prevMonth, day: d, outside: true });
        }
        for (let d = 1; d <= daysInMonth; d++) {
            cells.push({ year: viewYear, month: viewMonth, day: d, outside: false });
        }
        const rem = 42 - cells.length;
        for (let d = 1; d <= rem; d++) {
            const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
            const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
            cells.push({ year: nextYear, month: nextMonth, day: d, outside: true });
        }
        return cells;
    }, [viewYear, viewMonth]);

    function pickDate(y: number, m: number, d: number) {
        const formatted = `${y}-${pad2(m + 1)}-${pad2(d)}`;
        setText(formatted);
        onChange(formatted);
        setOpen(false);
    }

    function prevMonth() {
        if (viewMonth === 0) {
            setViewMonth(11);
            setViewYear((y) => y - 1);
        } else {
            setViewMonth((m) => m - 1);
        }
    }

    function nextMonth() {
        if (viewMonth === 11) {
            setViewMonth(0);
            setViewYear((y) => y + 1);
        } else {
            setViewMonth((m) => m + 1);
        }
    }

    const IconComp = icon === "cake" ? Cake : Calendar;

    return (
        <div className="relative w-full" ref={containerRef}>
            <div className="relative flex items-center">
                <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setOpen((o) => !o)}
                    className="absolute left-3 flex items-center justify-center focus:outline-none"
                    style={{ color: classic ? `${themeColor}B8` : undefined }}
                    aria-label="选择日期"
                >
                    <IconComp className="size-4" />
                </button>
                <input
                    type="text"
                    required={required}
                    value={text}
                    placeholder={placeholder}
                    onFocus={() => setOpen(true)}
                    onChange={(e) => {
                        const v = e.target.value;
                        setText(v);
                        onChange(v);
                        const p = parseDate(v);
                        if (p) {
                            setViewYear(p.year);
                            setViewMonth(p.month);
                        }
                    }}
                    className={
                        classic
                            ? "h-[38px] w-full rounded-[2px] border border-[#D4D4D4] bg-white pr-3 pl-9 text-[14px] text-black placeholder:text-black/45 transition-colors outline-none hover:border-[#C69C57] focus:border-[#C69C57]"
                            : "border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-9 w-full rounded-md border py-1 pr-3 pl-9 text-sm shadow-xs transition-colors focus-visible:ring-1 focus-visible:outline-none"
                    }
                />
            </div>

            {open && (
                <div className="absolute top-full left-0 z-50 mt-1.5 w-[272px] rounded-md border border-[#E2DDD8] bg-white p-3 text-[#333333] shadow-lg">
                    <div className="mb-2.5 flex items-center justify-between gap-2 text-xs font-semibold">
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={() => setViewYear((y) => y - 1)}
                                className="rounded p-1 hover:bg-[#F5F1EC]"
                            >
                                <ChevronLeft className="size-3.5" />
                            </button>
                            <span className="w-11 text-center tabular-nums">{viewYear}</span>
                            <button
                                type="button"
                                onClick={() => setViewYear((y) => y + 1)}
                                className="rounded p-1 hover:bg-[#F5F1EC]"
                            >
                                <ChevronRight className="size-3.5" />
                            </button>
                        </div>
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={prevMonth}
                                className="rounded p-1 hover:bg-[#F5F1EC]"
                            >
                                <ChevronLeft className="size-3.5" />
                            </button>
                            <span className="w-9 text-center">{MONTHS[viewMonth]}</span>
                            <button
                                type="button"
                                onClick={nextMonth}
                                className="rounded p-1 hover:bg-[#F5F1EC]"
                            >
                                <ChevronRight className="size-3.5" />
                            </button>
                        </div>
                    </div>

                    <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium text-[#8C857B]">
                        {WEEKDAYS.map((w) => (
                            <div key={w} className="py-1">
                                {w}
                            </div>
                        ))}
                    </div>

                    <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
                        {days.map((c, idx) => {
                            const isSelected =
                                parsed &&
                                parsed.year === c.year &&
                                parsed.month === c.month &&
                                parsed.day === c.day;
                            const isToday =
                                today.year === c.year &&
                                today.month === c.month &&
                                today.day === c.day;

                            return (
                                <button
                                    key={idx}
                                    type="button"
                                    onClick={() => pickDate(c.year, c.month, c.day)}
                                    className={`relative flex h-8 w-8 flex-col items-center justify-center rounded-sm transition-colors ${
                                        c.outside ? "text-[#C5BFB8]" : "text-[#333333]"
                                    } ${isSelected ? "font-semibold text-white" : "hover:bg-[#C69C57]/15"}`}
                                    style={isSelected ? { backgroundColor: themeColor } : undefined}
                                >
                                    <span>{c.day}</span>
                                    {isToday && !isSelected && (
                                        <span
                                            className="absolute bottom-0.5 size-1 rounded-full"
                                            style={{ backgroundColor: themeColor }}
                                        />
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
