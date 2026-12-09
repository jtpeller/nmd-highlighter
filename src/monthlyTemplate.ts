export type MonthlyOrder = 'oldestFirst' | 'newestFirst';
export type WeekNumberingMode = 'perMonth' | 'yearWide';
export type FirstWeekRule = 'containsJan1' | 'isoMajority' | 'firstFullWeek' | 'firstFullWeekZero';

export interface MonthlyTemplateOptions {
    month: number; // 1-12
    year: number;
    includeWeekends: boolean;
    order: MonthlyOrder;
    firstDayIndex: number; // 0 (Sunday) - 6 (Saturday)
    weekNumbering: WeekNumberingMode;
    firstWeekRule: FirstWeekRule;
}

const MS_PER_DAY = 86_400_000;

function toUtcMs(year: number, monthIndex: number, day: number): number {
    return Date.UTC(year, monthIndex, day);
}

function getWeekStartUtcMs(year: number, monthIndex: number, day: number, firstDayIndex: number): number {
    const utcMs = toUtcMs(year, monthIndex, day);
    const dow = new Date(utcMs).getUTCDay();
    const offset = (dow - firstDayIndex + 7) % 7;
    return utcMs - offset * MS_PER_DAY;
}

function getWeek1StartUtcMs(year: number, firstDayIndex: number, rule: FirstWeekRule): number {
    const jan1Ms = toUtcMs(year, 0, 1);
    const jan1WeekStartMs = getWeekStartUtcMs(year, 0, 1, firstDayIndex);
    const daysInYear = 7 - Math.round((jan1Ms - jan1WeekStartMs) / MS_PER_DAY);

    switch (rule) {
        case 'containsJan1':
            return jan1WeekStartMs;
        case 'isoMajority':
            return daysInYear >= 4 ? jan1WeekStartMs : jan1WeekStartMs + 7 * MS_PER_DAY;
        case 'firstFullWeek':
        case 'firstFullWeekZero':
            return daysInYear === 7 ? jan1WeekStartMs : jan1WeekStartMs + 7 * MS_PER_DAY;
    }
}

export function getYearWideWeekNumber(year: number, monthIndex: number, day: number, firstDayIndex: number, rule: FirstWeekRule): number {
    const weekStartMs = getWeekStartUtcMs(year, monthIndex, day, firstDayIndex);
    const currentYearWeek1Ms = getWeek1StartUtcMs(year, firstDayIndex, rule);

    if (rule === 'isoMajority') {
        const nextYearWeek1Ms = getWeek1StartUtcMs(year + 1, firstDayIndex, rule);
        if (weekStartMs >= nextYearWeek1Ms) {
            return 1;
        }
    }

    if (weekStartMs < currentYearWeek1Ms) {
        if (rule === 'firstFullWeekZero') {
            return 0;
        }
        const prevYearWeek1Ms = getWeek1StartUtcMs(year - 1, firstDayIndex, rule);
        return Math.floor((weekStartMs - prevYearWeek1Ms) / (7 * MS_PER_DAY)) + 1;
    }

    return Math.floor((weekStartMs - currentYearWeek1Ms) / (7 * MS_PER_DAY)) + 1;
}

export function buildMonthlyTemplateContent(options: MonthlyTemplateOptions): string {
    const { month, year, includeWeekends, order, firstDayIndex, weekNumbering, firstWeekRule } = options;
    const monthIndex = month - 1;
    const lastDay = new Date(year, month, 0).getDate();
    const monthName = new Date(year, monthIndex, 1).toLocaleString('default', { month: 'long' });
    const monthPadded = String(month).padStart(2, '0');

    interface WeekGroup {
        weekStartMs: number;
        weekNumber: number;
        days: number[];
    }

    const weekGroups: WeekGroup[] = [];
    const groupMap = new Map<number, WeekGroup>();
    let perMonthCounter = 0;

    for (let d = 1; d <= lastDay; d++) {
        const dow = new Date(toUtcMs(year, monthIndex, d)).getUTCDay();
        if (!includeWeekends && (dow === 0 || dow === 6)) {
            continue;
        }

        const weekStartMs = getWeekStartUtcMs(year, monthIndex, d, firstDayIndex);
        let group = groupMap.get(weekStartMs);
        if (!group) {
            perMonthCounter++;
            const weekNumber = weekNumbering === 'perMonth'
                ? perMonthCounter
                : getYearWideWeekNumber(year, monthIndex, d, firstDayIndex, firstWeekRule);
            group = { weekStartMs, weekNumber, days: [] };
            groupMap.set(weekStartMs, group);
            weekGroups.push(group);
        }
        group.days.push(d);
    }

    if (order === 'newestFirst') {
        weekGroups.reverse();
        for (const group of weekGroups) {
            group.days.reverse();
        }
    }

    let content = `# ${monthName} ${year}\n\n`;

    weekGroups.forEach((group, idx) => {
        if (idx > 0) {
            content += `---\n\n---\n\n`;
        }
        content += `## Week ${group.weekNumber}\n\n`;
        for (const d of group.days) {
            content += `### ${monthPadded}/${String(d).padStart(2, '0')}\n\n\n`;
        }
    });

    return content;
}
