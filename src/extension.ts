import * as vscode from 'vscode';
import { NMDExtensionDirector } from './director';
import { RuleConfig } from './types';
import { logger } from './util';
import { getColoredSvg } from './icons';
import { ContrastFixProvider } from './contrastFixProvider';
import {
    buildMonthlyTemplateContent,
    FirstWeekRule,
    MonthlyOrder,
    WeekNumberingMode
} from './monthlyTemplate';

export let handler: NMDExtensionDirector;

export function activate(context: vscode.ExtensionContext) {
    logger.debug("NMD Highlighter: Activating...!");
    handler = new NMDExtensionDirector(context);

    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(async e => {
        if (e.affectsConfiguration('NMDHighlighter.rules') ||
            e.affectsConfiguration('NMDHighlighter.ignoreAllContrastWarnings') ||
            e.affectsConfiguration('NMDHighlighter.contrastDiagnosticSeverity')
        ) {
            handler.loadSettings();
        }
    }));

    handler.loadSettings().catch(err => logger.error(err));

    context.subscriptions.push(
        vscode.commands.registerCommand('nmdHighlighter.insertTimestamp', insertTimestamp),
        vscode.commands.registerCommand('nmdHighlighter.insertRightArrow', insertRightArrow),
        vscode.commands.registerCommand('nmdHighlighter.insertDefinitionTemplate', insertDefinitionTemplate),
        vscode.commands.registerCommand('nmdHighlighter.generateMonthlyTemplate', generateMonthlyTemplate),
        vscode.commands.registerCommand('nmdHighlighter.showRuleGallery', () => handler.showRuleGallery()),
        vscode.commands.registerCommand('nmdHighlighter.applyContrastFix', async (ruleName: string, modeStr: string, newColor: string) => {
            const themeKind = parseInt(modeStr, 10);
            const config = vscode.workspace.getConfiguration('NMDHighlighter');
            const rules = [...(config.get<RuleConfig[]>('rules') || [])];
            const ruleIndex = rules.findIndex(r => r.name === ruleName);
            if (ruleIndex === -1) return;

            const current: RuleConfig = { ...rules[ruleIndex], colors: { ...(rules[ruleIndex].colors || {}) } };

            let themeKey: keyof NonNullable<RuleConfig['colors']> = 'base';
            if (themeKind === vscode.ColorThemeKind.Light) themeKey = 'light';
            else if (themeKind === vscode.ColorThemeKind.Dark) themeKey = 'dark';
            else if (themeKind === vscode.ColorThemeKind.HighContrast) themeKey = 'hcDark';
            else if (themeKind === vscode.ColorThemeKind.HighContrastLight) themeKey = 'hcLight';

            current.colors![themeKey] = { ...(current.colors![themeKey] || {}), fg: newColor };
            rules[ruleIndex] = current;

            const inspected = config.inspect<RuleConfig[]>('rules');
            const target = inspected?.workspaceFolderValue !== undefined
                ? vscode.ConfigurationTarget.WorkspaceFolder
                : inspected?.workspaceValue !== undefined
                    ? vscode.ConfigurationTarget.Workspace
                    : vscode.ConfigurationTarget.Global;

            await config.update('rules', rules, target);
            vscode.window.showInformationMessage(`NMD: Applied high-contrast color ${newColor} to rule "${ruleName}" for ${themeKey} theme.`);
        })
    );

    context.subscriptions.push(
        vscode.languages.registerCodeActionsProvider('markdown', new ContrastFixProvider(), {
            providedCodeActionKinds: ContrastFixProvider.providedCodeActionKinds
        })
    );

    return { extendMarkdownIt: (md: any) => extendMarkdownItInternal(md) };
}

async function insertTimestamp() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;

    const rules = vscode.workspace.getConfiguration('NMDHighlighter').get<RuleConfig[]>('rules') || [];
    const selection = await vscode.window.showQuickPick(rules.map(r => r.name), { placeHolder: 'Select a log category' });

    const now = new Date();
    const timeStr = `[${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}]`;
    const textToInsert = selection ? `${timeStr} ${selection}: ` : `${timeStr} `;
    editor.edit(editBuilder => editBuilder.insert(editor.selection.active, textToInsert.toUpperCase()));
}

async function insertRightArrow() {
    const editor = vscode.window.activeTextEditor;
    if (editor) editor.edit(editBuilder => editBuilder.insert(editor.selection.active, "$\\rightarrow$"));
}

async function insertDefinitionTemplate() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;

    const defaultColor = vscode.workspace.getConfiguration('NMDHighlighter').get<string>('definitionColor') || "red";
    await editor.insertSnippet(new vscode.SnippetString(`$\\\\textcolor{${defaultColor}}{\\\\textnormal{\${1:WORD}}} \\\\rightarrow\$ $0`));
}

async function generateMonthlyTemplate() {
    const config = vscode.workspace.getConfiguration('NMDHighlighter');
    const defaultOrder = config.get<MonthlyOrder>('monthlyTemplate.defaultOrder') || 'oldestFirst';
    const defaultIncludeWeekends = config.get<boolean>('monthlyTemplate.defaultIncludeWeekends') ?? false;
    const defaultStartDay = config.get<string>('monthlyTemplate.defaultStartDay') || 'Monday';
    const defaultWeekNumbering = config.get<WeekNumberingMode>('monthlyTemplate.weekNumbering') || 'perMonth';
    const defaultFirstWeekRule = config.get<FirstWeekRule>('monthlyTemplate.firstWeekRule') || 'isoMajority';

    const now = new Date();
    const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const nextMonth = String(nextMonthDate.getMonth() + 1).padStart(2, '0');
    const nextYear = String(nextMonthDate.getFullYear());
    const defaultDateStr = `${nextMonth}/${nextYear}`;

    const dateInput = await vscode.window.showInputBox({
        prompt: "Enter Month and Year (MM/YYYY)",
        value: defaultDateStr,
        placeHolder: defaultDateStr,
        validateInput: (val) => /^(0[1-9]|1[0-2])\/\d{4}$/.test(val) ? null : "Use MM/YYYY"
    });
    if (!dateInput) return;

    const weekendOptions = defaultIncludeWeekends ? ["Yes", "No"] : ["No", "Yes"];
    const includeWeekendsPick = await vscode.window.showQuickPick(weekendOptions, { placeHolder: "Include weekends?" });
    if (!includeWeekendsPick) return;
    const includeWeekends = includeWeekendsPick === "Yes";

    const oldestLabel = "Oldest First (1 to 31)";
    const newestLabel = "Newest First (31 to 1)";
    const orderOptions = defaultOrder === 'newestFirst' ? [newestLabel, oldestLabel] : [oldestLabel, newestLabel];
    const orderPick = await vscode.window.showQuickPick(orderOptions, { placeHolder: "Order (defaults to Oldest First)" });
    if (!orderPick) return;
    const order: MonthlyOrder = orderPick === newestLabel ? 'newestFirst' : 'oldestFirst';

    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const orderedDays = [
        defaultStartDay,
        ...["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].filter(d => d !== defaultStartDay)
    ];
    const firstDayName = await vscode.window.showQuickPick(orderedDays, { placeHolder: "Start Day of Week" });
    if (!firstDayName) return;
    const firstDayIndex = dayNames.indexOf(firstDayName);

    const perMonthItem = { label: "Per-Month Weeks", description: "Week 1, Week 2, ... resetting each month", value: 'perMonth' as WeekNumberingMode };
    const yearWideItem = { label: "Year-Wide Weeks", description: "Week 1 - 52/53 across the calendar year", value: 'yearWide' as WeekNumberingMode };
    const weekModeOptions = defaultWeekNumbering === 'yearWide' ? [yearWideItem, perMonthItem] : [perMonthItem, yearWideItem];
    const weekModePick = await vscode.window.showQuickPick(weekModeOptions, { placeHolder: "Week Numbering Style" });
    if (!weekModePick) return;

    let firstWeekRule: FirstWeekRule = defaultFirstWeekRule;
    if (weekModePick.value === 'yearWide') {
        const firstWeekItems: { label: string; description: string; value: FirstWeekRule }[] = [
            { label: "4+ Days in New Year (ISO 8601 Style)", description: "First week with at least 4 days in the new year is Week 1", value: 'isoMajority' },
            { label: "Contains Jan 1 (First Partial Week)", description: "Week containing January 1 is always Week 1", value: 'containsJan1' },
            { label: "First Full Week (Prior Days -> Prev Year)", description: "First full week starting on Start Day is Week 1; earlier Jan days use prev year's last week", value: 'firstFullWeek' },
            { label: "First Full Week (Prior Days -> Week 0)", description: "First full week starting on Start Day is Week 1; earlier Jan days are Week 0", value: 'firstFullWeekZero' }
        ];
        const sortedFirstWeekItems = [
            ...firstWeekItems.filter(item => item.value === defaultFirstWeekRule),
            ...firstWeekItems.filter(item => item.value !== defaultFirstWeekRule)
        ];
        const firstWeekPick = await vscode.window.showQuickPick(sortedFirstWeekItems, { placeHolder: "How should Week 1 of the year be determined?" });
        if (!firstWeekPick) return;
        firstWeekRule = firstWeekPick.value;
    }

    const [month, year] = dateInput.split('/').map(Number);
    const content = buildMonthlyTemplateContent({
        month,
        year,
        includeWeekends,
        order,
        firstDayIndex,
        weekNumbering: weekModePick.value,
        firstWeekRule
    });

    const doc = await vscode.workspace.openTextDocument({ content, language: 'markdown' });
    await vscode.window.showTextDocument(doc);
}

function getInlineSegmentText(tokens: any[]): string {
    let text = '';
    for (const child of tokens) {
        if (child.type === 'text' || child.type === 'code_inline' || child.type === 'math_inline') {
            text += child.content;
        } else if (child.type === 'link_open' || child.type === 'link_close') {
            text += ' ';
        } else if (child.nesting !== 0 && child.markup) {
            text += child.markup;
        }
    }
    return text.trim();
}

function cloneOpenToken(state: any, tok: any): any {
    const cloned = new state.Token(tok.type, tok.tag, tok.nesting);
    cloned.markup = tok.markup;
    cloned.attrs = tok.attrs ? tok.attrs.map((a: [string, string]) => [...a]) : null;
    cloned.meta = tok.meta;
    cloned.block = tok.block;
    cloned.hidden = tok.hidden;
    return cloned;
}

function makeCloseToken(state: any, openTok: any): any {
    const closeType = openTok.type.endsWith('_open')
        ? openTok.type.slice(0, -5) + '_close'
        : openTok.type;
    return new state.Token(closeType, openTok.tag, -1);
}

function extendMarkdownItInternal(md: any) {
    md.core.ruler.push('nmd_highlighter', (state: any) => {
        if (!handler || handler.rules.length === 0) return;
        const enabledRules = handler.rules.filter(r => r.enabled);
        if (enabledRules.length === 0) return;

        for (const token of state.tokens) {
            if (token.type !== 'inline' || !token.children || token.children.length === 0) {
                continue;
            }

            // Fast bail-out if no enabled rule matches anywhere in this inline block
            if (!enabledRules.some(r => r.checkLine(token.content))) {
                continue;
            }

            // Split inline children into logical lines at softbreak / hardbreak
            const segments: { tokens: any[]; breakToken: any | null }[] = [];
            let current: any[] = [];
            for (const child of token.children) {
                if (child.type === 'softbreak' || child.type === 'hardbreak') {
                    segments.push({ tokens: current, breakToken: child });
                    current = [];
                } else {
                    current.push(child);
                }
            }
            segments.push({ tokens: current, breakToken: null });

            let anyMatched = false;
            const matchedRules = segments.map(seg => {
                const segText = getInlineSegmentText(seg.tokens);
                if (!segText) return null;
                for (const rule of enabledRules) {
                    if (rule.checkLine(segText)) {
                        anyMatched = true;
                        return rule;
                    }
                }
                return null;
            });

            if (!anyMatched) continue;

            const newChildren: any[] = [];
            const openTags: any[] = [];

            segments.forEach((seg, idx) => {
                const rule = matchedRules[idx];

                if (rule) {
                    // Close any open formatting tags from previous unhighlighted line before opening wrapper span
                    for (let i = openTags.length - 1; i >= 0; i--) {
                        newChildren.push(makeCloseToken(state, openTags[i]));
                    }

                    const coloredSvg = getColoredSvg(rule.iconName, rule.iconColor === rule.bgColor ? rule.fgColor : rule.iconColor);
                    const bgClass = rule.isTransparentBg ? 'nmd-bg-transparent' : 'nmd-bg-solid';
                    const openHtml = new state.Token('html_inline', '', 0);
                    openHtml.content = `<span class="nmd-line-inline ${rule.cssClass} ${bgClass}" style="color: ${rule.fgColor} !important; background-color: ${rule.isTransparentBg ? 'transparent' : rule.bgColor} !important;"><span class="nmd-icon-inline">${coloredSvg}</span>`;
                    newChildren.push(openHtml);

                    for (const openTok of openTags) {
                        newChildren.push(cloneOpenToken(state, openTok));
                    }
                }

                for (const child of seg.tokens) {
                    if (child.nesting === 1) {
                        openTags.push(child);
                    } else if (child.nesting === -1 && openTags.length > 0) {
                        openTags.pop();
                    }
                    newChildren.push(child);
                }

                if (rule) {
                    for (let i = openTags.length - 1; i >= 0; i--) {
                        newChildren.push(makeCloseToken(state, openTags[i]));
                    }
                    const closeHtml = new state.Token('html_inline', '', 0);
                    closeHtml.content = '</span>';
                    newChildren.push(closeHtml);

                    if (seg.breakToken) {
                        newChildren.push(seg.breakToken);
                        if (!matchedRules[idx + 1]) {
                            for (const openTok of openTags) {
                                newChildren.push(cloneOpenToken(state, openTok));
                            }
                        }
                    }
                } else if (seg.breakToken) {
                    newChildren.push(seg.breakToken);
                }
            });

            token.children = newChildren;
        }
    });

    return md;
}

export function deactivate(): Thenable<void> | undefined {
    if (handler) { handler.dispose(); }
    logger.info("NMD Highlighter: Deactivated.");
    return undefined;
}
