import * as vscode from 'vscode';
import { NMDExtensionDirector } from './director';
import { RuleConfig } from './types';
import { logger } from './util';
import { getColoredSvg } from './icons';
import { ContrastFixProvider } from './contrastFixProvider';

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
            const themeKind = parseInt(modeStr);
            const config = vscode.workspace.getConfiguration('NMDHighlighter');
            const rules = config.get<RuleConfig[]>('rules') || [];
            const ruleIndex = rules.findIndex(r => r.name === ruleName);
            if (ruleIndex === -1) return;

            const current = rules[ruleIndex];
            if (!current.colors) current.colors = {};

            let themeKey: keyof NonNullable<RuleConfig['colors']> = 'base';
            if (themeKind === vscode.ColorThemeKind.Light) themeKey = 'light';
            else if (themeKind === vscode.ColorThemeKind.Dark) themeKey = 'dark';
            else if (themeKind === vscode.ColorThemeKind.HighContrast) themeKey = 'hcDark';
            else if (themeKind === vscode.ColorThemeKind.HighContrastLight) themeKey = 'hcLight';

            if (!current.colors[themeKey]) current.colors[themeKey] = {};
            current.colors[themeKey]!.fg = newColor;

            rules[ruleIndex] = current;
            await config.update('rules', rules, vscode.ConfigurationTarget.Global);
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
    const now = new Date();
    const nextMonth = String(now.getMonth() + 2).padStart(2, '0');
    const currentYear = String(now.getFullYear() + (now.getMonth() === 11 ? 1 : 0));

    const dateInput = await vscode.window.showInputBox({ prompt: "Enter Month and Year (MM/YYYY)", placeHolder: `${nextMonth}/${currentYear}`, validateInput: (val) => /^(0[1-9]|1[0-2])\/\d{4}$/.test(val) ? null : "Use MM/YYYY" });
    if (!dateInput) return;

    const includeWeekends = await vscode.window.showQuickPick(["No", "Yes"], { placeHolder: "Include weekends?" });
    const isReverse = (await vscode.window.showQuickPick(["Newest First (31 to 1)", "Oldest First (1 to 31)"], { placeHolder: "Order" })) === "Newest First (31 to 1)";
    const firstDayName = await vscode.window.showQuickPick(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], { placeHolder: "Start Day" }) || "Monday";
    const firstDayIndex = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].indexOf(firstDayName);

    const [month, year] = dateInput.split('/').map(Number);
    const lastDay = new Date(year, month, 0).getDate();
    let days = Array.from({ length: lastDay }, (_, i) => i + 1);
    if (isReverse) days.reverse();

    let content = `# ${new Date(year, month - 1).toLocaleString('default', { month: 'long' })} ${year}\n\n## Notes\n\n`;
    days.forEach(d => {
        const current = new Date(year, month - 1, d);
        if (includeWeekends === "No" && (current.getDay() === 0 || current.getDay() === 6)) return;
        content += `### ${month.toString().padStart(2, '0')}/${d.toString().padStart(2, '0')}\n\n\n`;
        if (isReverse ? current.getDay() === firstDayIndex : current.getDay() === (firstDayIndex + 6) % 7) content += `---\n\n---\n\n`;
    });

    vscode.workspace.openTextDocument({ content, language: 'markdown' }).then(vscode.window.showTextDocument);
}

function extendMarkdownItInternal(md: any) {
    const defaultParagraphOpen = md.renderer.rules.paragraph_open || ((tokens: any, idx: any, options: any, env: any, self: any) => self.renderToken(tokens, idx, options));

    md.renderer.rules.paragraph_open = function (tokens: any, idx: any, options: any, env: any, self: any) {
        const nextToken = tokens[idx + 1];
        if (handler && nextToken?.type === 'inline') {
            const content = nextToken.content.trim();
            for (const rule of handler.rules) {
                if (rule.checkLine(content)) {
                    let isListItem = false;
                    if (nextToken.content.startsWith("- ")) { nextToken.content = nextToken.content.substring(2); isListItem = true; }
                    const isTransparent = rule.bgColor === "#00000000" || rule.bgColor === "transparent";
                    const coloredSvg = getColoredSvg(rule.iconName, rule.iconColor === rule.bgColor ? rule.fgColor : rule.iconColor);
                    tokens[idx].nmdCustom = true;
                    tokens[idx].nmdIsBlock = !isListItem;
                    return (isListItem ? "" : `<div class="nmd-block-wrapper">`) + `<span class="nmd-line-inline nmd-preview-${rule.name.toLowerCase()}" style="color: ${rule.fgColor} !important; background-color: ${isTransparent ? 'transparent' : rule.bgColor} !important; border-radius: 4px;"><span class="nmd-icon-inline">${coloredSvg}</span>`;
                }
            }
        }
        return defaultParagraphOpen(tokens, idx, options, env, self);
    };

    const defaultParagraphClose = md.renderer.rules.paragraph_close || ((tokens: any, idx: any, options: any, env: any, self: any) => self.renderToken(tokens, idx, options));
    md.renderer.rules.paragraph_close = function (tokens: any, idx: any, options: any, env: any, self: any) {
        const openToken = (idx > 1 && tokens[idx - 2].nmdCustom) ? tokens[idx - 2] : null;
        if (openToken) return openToken.nmdIsBlock ? "</span></div>" : "</span>";
        return defaultParagraphClose(tokens, idx, options, env, self);
    };
    return md;
}

export function deactivate(): Thenable<void> | undefined {
    if (handler) { handler.dispose(); }
    logger.info("NMD Highlighter: Deactivated.");
    return undefined;
}