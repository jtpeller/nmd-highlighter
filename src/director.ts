import * as vscode from 'vscode';
import { promises as fsPromises } from 'fs';
import * as path from 'path';
import { NMDConfig } from './ruleConfig';
import { icons, DEFAULT_SVG } from './icons';
import { RuleConfig } from './types';
import { parseInlineFormatting, computeComplementSpans } from './inlineParser';
import {
    logger,
    getContrastRatio,
    getDefaultColors,
    getThemeModeName,
    suggestHighContrastColor,
    getDiagnosticSeverity
} from './util';
import { getRuleGalleryHtml, serializeRulesForGallery } from './ruleGallery';

export class NMDExtensionDirector {
    rules: NMDConfig[] = [];
    #timeout: NodeJS.Timeout | undefined = undefined;
    #context: vscode.ExtensionContext;
    #lastCss = "";
    private contrastSeverity: vscode.DiagnosticSeverity | undefined = vscode.DiagnosticSeverity.Warning;
    private diagnosticCollection: vscode.DiagnosticCollection;
    private ruleGalleryPanel: vscode.WebviewPanel | undefined;
    contrastIssues: Map<string, { modeName: string, mode: vscode.ColorThemeKind, suggestion: string }[]> = new Map();

    // Shared editor formatting decorations to preserve Markdown styling inside highlighted lines
    private readonly boldDecorationType: vscode.TextEditorDecorationType;
    private readonly italicDecorationType: vscode.TextEditorDecorationType;
    private readonly strikethroughDecorationType: vscode.TextEditorDecorationType;
    private readonly inlineCodeDecorationType: vscode.TextEditorDecorationType;
    private readonly transparentLinkDecorationType: vscode.TextEditorDecorationType;
    private readonly opaqueLinkDecorationType: vscode.TextEditorDecorationType;

    constructor(context: vscode.ExtensionContext) {
        this.#context = context;
        this.diagnosticCollection = vscode.languages.createDiagnosticCollection('nmd-contrast');
        this.#context.subscriptions.push(this.diagnosticCollection);

        this.boldDecorationType = vscode.window.createTextEditorDecorationType({ fontWeight: 'bold' });
        this.italicDecorationType = vscode.window.createTextEditorDecorationType({ fontStyle: 'italic' });
        this.strikethroughDecorationType = vscode.window.createTextEditorDecorationType({ textDecoration: 'line-through' });
        this.inlineCodeDecorationType = vscode.window.createTextEditorDecorationType({
            backgroundColor: new vscode.ThemeColor('textCodeBlock.background'),
            borderRadius: '3px'
        });
        this.transparentLinkDecorationType = vscode.window.createTextEditorDecorationType({
            color: new vscode.ThemeColor('textLink.foreground'),
            textDecoration: 'underline',
            fontWeight: '600'
        });
        this.opaqueLinkDecorationType = vscode.window.createTextEditorDecorationType({
            textDecoration: 'underline',
            fontWeight: 'bold',
            backgroundColor: 'rgba(255, 255, 255, 0.16)',
            borderRadius: '3px'
        });

        this.#context.subscriptions.push(
            vscode.window.onDidChangeActiveTextEditor((editor) => {
                if (editor) {
                    this.triggerUpdateDecorations(editor);
                }
            }),
            vscode.window.onDidChangeVisibleTextEditors((editors) => {
                for (const editor of editors) {
                    if (this.isNmdDocument(editor.document)) {
                        this.applyRules(editor);
                    }
                }
            }),
            vscode.workspace.onDidChangeTextDocument((event) => {
                if (event.contentChanges.length === 0) return;
                if (!this.isNmdDocument(event.document)) return;
                const active = vscode.window.activeTextEditor;
                if (active && event.document === active.document) {
                    this.triggerUpdateDecorations(active);
                } else {
                    for (const editor of vscode.window.visibleTextEditors) {
                        if (editor.document === event.document) {
                            this.applyRules(editor);
                        }
                    }
                }
            }),
            vscode.workspace.onDidCloseTextDocument((doc) => {
                this.diagnosticCollection.delete(doc.uri);
            }),
            vscode.window.onDidChangeActiveColorTheme(() => {
                this.loadSettings();
            })
        );

        if (vscode.window.activeTextEditor && this.isNmdDocument(vscode.window.activeTextEditor.document)) {
            this.triggerUpdateDecorations(vscode.window.activeTextEditor);
        }
    }

    private isNmdDocument(doc: vscode.TextDocument): boolean {
        return doc.fileName.toLowerCase().endsWith('.nmd');
    }

    public dispose() {
        if (this.#timeout) {
            clearTimeout(this.#timeout);
        }
        this.rules.forEach(rule => rule.dispose());
        this.rules = [];
        this.boldDecorationType.dispose();
        this.italicDecorationType.dispose();
        this.strikethroughDecorationType.dispose();
        this.inlineCodeDecorationType.dispose();
        this.transparentLinkDecorationType.dispose();
        this.opaqueLinkDecorationType.dispose();
        this.ruleGalleryPanel?.dispose();
    }

    async loadIcons() {
        const iconFolder = path.join(this.#context.extensionPath, 'assets', 'icons');
        const packageJSON = this.#context.extension.packageJSON;
        const configContainer = Array.isArray(packageJSON?.contributes?.configuration)
            ? packageJSON.contributes.configuration[0]
            : packageJSON?.contributes?.configuration;

        const iconEnum = configContainer?.properties?.["NMDHighlighter.rules"]?.items?.properties?.icon?.enum;

        if (!iconEnum || !Array.isArray(iconEnum)) {
            logger.error("Initialization Error: Unable to find icon enum list in package.json.");
            return;
        }

        await Promise.all((iconEnum as string[]).map(async (name) => {
            const iconPath = path.join(iconFolder, `${name}.svg`);
            try {
                const data = await fsPromises.readFile(iconPath, 'utf8');
                icons[name] = data;
            } catch (err) {
                logger.error(`Asset Validation Failed: Icon "${name}" is missing at: ${iconPath}`);
                icons[name] = DEFAULT_SVG;
            }
        }));
    }

    private resolveColors(kind: vscode.ColorThemeKind, colors: RuleConfig['colors']): { fg?: string; bg?: string } {
        const c = colors || {};
        switch (kind) {
            case vscode.ColorThemeKind.HighContrast:
                return { fg: c.hcDark?.fg ?? c.dark?.fg ?? c.base?.fg, bg: c.hcDark?.bg ?? c.dark?.bg ?? c.base?.bg };
            case vscode.ColorThemeKind.HighContrastLight:
                return { fg: c.hcLight?.fg ?? c.light?.fg ?? c.base?.fg, bg: c.hcLight?.bg ?? c.light?.bg ?? c.base?.bg };
            case vscode.ColorThemeKind.Dark:
                return { fg: c.dark?.fg ?? c.base?.fg, bg: c.dark?.bg ?? c.base?.bg };
            case vscode.ColorThemeKind.Light:
            default:
                return { fg: c.light?.fg ?? c.base?.fg, bg: c.light?.bg ?? c.base?.bg };
        }
    }

    async loadSettings() {
        this.rules.forEach(rule => rule.dispose());
        this.rules = [];
        this.contrastIssues.clear();

        if (Object.keys(icons).length === 0) { await this.loadIcons(); }

        const themeKind = vscode.window.activeColorTheme.kind;
        const modesToCheck = [vscode.ColorThemeKind.Light, vscode.ColorThemeKind.Dark, vscode.ColorThemeKind.HighContrast, vscode.ColorThemeKind.HighContrastLight];

        const config = vscode.workspace.getConfiguration('NMDHighlighter');
        const rulesConfig = config.get<RuleConfig[]>('rules') || [];
        const ignoreAllContrast = config.get<boolean>('ignoreAllContrastWarnings') ?? false;
        const severityStr = config.get<string>('contrastDiagnosticSeverity') || 'Warning';
        this.contrastSeverity = getDiagnosticSeverity(severityStr);

        const lowContrastRules: string[] = [];

        rulesConfig.forEach((ruleCfg, idx) => {
            const k = ruleCfg.name;
            const enabled = ruleCfg.enabled ?? true;
            const words = ruleCfg.keywords ?? [];
            const icon = ruleCfg.icon ?? "exclaim";
            const ignoreContrast = ruleCfg.ignoreContrast ?? false;
            const colors = ruleCfg.colors || {};

            const activeRes = this.resolveColors(themeKind, colors);
            const activeDefaults = getDefaultColors(themeKind);
            const fgColor = activeRes.fg ?? activeDefaults.fg;
            const bgColor = activeRes.bg ?? activeDefaults.bg;

            if (enabled && !ignoreAllContrast && !ignoreContrast) {
                const issues: { modeName: string, mode: vscode.ColorThemeKind, suggestion: string }[] = [];
                for (const mode of modesToCheck) {
                    const res = this.resolveColors(mode, colors);
                    const defs = getDefaultColors(mode);
                    const f = res.fg ?? defs.fg;
                    const b = res.bg ?? defs.bg;

                    const isDark = mode === vscode.ColorThemeKind.Dark || mode === vscode.ColorThemeKind.HighContrast;
                    const effectiveBg = (b === "#00000000" || b === "transparent") ? (isDark ? "#1E1E1E" : "#FFFFFF") : b;

                    if (getContrastRatio(f, effectiveBg) < 4.5) {
                        const suggestion = suggestHighContrastColor(f, effectiveBg);
                        issues.push({ modeName: getThemeModeName(mode), mode, suggestion });
                        lowContrastRules.push(`${k} [${getThemeModeName(mode)}] (Suggest: ${suggestion})`);
                    }
                }
                if (issues.length > 0) {
                    this.contrastIssues.set(k, issues);
                }
            }

            const iconColor = (bgColor !== "#00000000" && bgColor !== "transparent") ? bgColor : fgColor;
            this.rules.push(new NMDConfig(k, words, icon, fgColor, bgColor, enabled, iconColor, idx));
        });

        if (lowContrastRules.length > 0) {
            logger.warn(`NMD Highlighter: Low contrast detected for rules: ${lowContrastRules.join('; ')}.`);
        }

        const cssContent = this.generateCSS();
        const stylePath = path.join(this.#context.extensionPath, './styles/nmd-styles.css');

        if (cssContent !== this.#lastCss) {
            try {
                await fsPromises.writeFile(stylePath, cssContent);
                logger.debug("NMD Extension successfully updated dynamic CSS!");
                this.#lastCss = cssContent;
            } catch (err) { logger.error("Failed to write dynamic CSS file: " + err); }
        }

        for (const editor of vscode.window.visibleTextEditors) {
            if (this.isNmdDocument(editor.document)) {
                this.applyRules(editor);
            }
        }

        this.syncRuleGallery();
    }

    triggerUpdateDecorations(editor: vscode.TextEditor | undefined) {
        if (!editor || !this.isNmdDocument(editor.document)) {
            return;
        }
        if (this.#timeout) { clearTimeout(this.#timeout); }
        this.#timeout = setTimeout(() => {
            if (editor && this.isNmdDocument(editor.document)) {
                this.applyRules(editor);
            }
        }, 100);
    }

    applyRules(editor: vscode.TextEditor) {
        const diagnostics: vscode.Diagnostic[] = [];
        const severity = this.contrastSeverity;

        for (const rule of this.rules) {
            rule.lineDecorationOptions = [];
            rule.fgDecorationOptions = [];
        }

        const boldRanges: vscode.Range[] = [];
        const italicRanges: vscode.Range[] = [];
        const strikethroughRanges: vscode.Range[] = [];
        const inlineCodeRanges: vscode.Range[] = [];
        const transparentLinkRanges: vscode.Range[] = [];
        const opaqueLinkRanges: vscode.Range[] = [];

        const lineCount = editor.document.lineCount;
        for (let i = 0; i < lineCount; i++) {
            const line = editor.document.lineAt(i);
            const rawText = line.text;
            const trimmed = rawText.trim();
            if (trimmed.length === 0) continue;

            for (const rule of this.rules) {
                if (!rule.enabled || !rule.checkLine(trimmed)) continue;

                rule.lineDecorationOptions.push({ range: line.range });

                const parsed = parseInlineFormatting(rawText);

                if (rule.isTransparentBg) {
                    const fgSpans = computeComplementSpans(rawText.length, parsed.excludedFromFg);
                    for (const span of fgSpans) {
                        rule.fgDecorationOptions.push({ range: new vscode.Range(i, span.start, i, span.end) });
                    }
                    for (const span of parsed.links) {
                        transparentLinkRanges.push(new vscode.Range(i, span.start, i, span.end));
                    }
                } else {
                    rule.fgDecorationOptions.push({ range: line.range });
                    for (const span of parsed.links) {
                        opaqueLinkRanges.push(new vscode.Range(i, span.start, i, span.end));
                    }
                }

                for (const span of parsed.code) {
                    inlineCodeRanges.push(new vscode.Range(i, span.start, i, span.end));
                }
                for (const span of parsed.bold) {
                    boldRanges.push(new vscode.Range(i, span.start, i, span.end));
                }
                for (const span of parsed.italic) {
                    italicRanges.push(new vscode.Range(i, span.start, i, span.end));
                }
                for (const span of parsed.strikethrough) {
                    strikethroughRanges.push(new vscode.Range(i, span.start, i, span.end));
                }

                if (severity !== undefined && this.contrastIssues.has(rule.name)) {
                    const issues = this.contrastIssues.get(rule.name)!;
                    const encodedRuleName = encodeURIComponent(rule.name);
                    for (const issue of issues) {
                        const message = `NMD: Low contrast for rule "${rule.name}" in ${issue.modeName} mode. Suggestion: ${issue.suggestion}`;
                        const diag = new vscode.Diagnostic(line.range, message, severity);
                        diag.source = 'NMD Highlighter';
                        diag.code = `nmd-contrast:${encodedRuleName}:${issue.mode}:${issue.suggestion}`;
                        diagnostics.push(diag);
                    }
                }

                // First matching rule wins (matches priority order and Markdown preview behavior)
                break;
            }
        }

        for (const rule of this.rules) {
            editor.setDecorations(rule.lineDecorationType, rule.enabled ? rule.lineDecorationOptions : []);
            editor.setDecorations(rule.fgDecorationType, rule.enabled ? rule.fgDecorationOptions : []);
        }

        editor.setDecorations(this.boldDecorationType, boldRanges);
        editor.setDecorations(this.italicDecorationType, italicRanges);
        editor.setDecorations(this.strikethroughDecorationType, strikethroughRanges);
        editor.setDecorations(this.inlineCodeDecorationType, inlineCodeRanges);
        editor.setDecorations(this.transparentLinkDecorationType, transparentLinkRanges);
        editor.setDecorations(this.opaqueLinkDecorationType, opaqueLinkRanges);

        this.diagnosticCollection.set(editor.document.uri, diagnostics);
    }

    generateCSS(): string {
        let css = `.nmd-block-wrapper{display:block;margin-top:0;}`
            + `ul>li:not(.task-list-item):has(>.nmd-line-inline:first-child),`
            + `ul>li:not(.task-list-item):has(>p:first-child>.nmd-line-inline:first-child){list-style:none!important;margin-left:-1.6em;}`
            + `.nmd-line-inline{display:inline;line-height:inherit;border-radius:4px;padding:1px 3px;}`
            + `.nmd-icon-inline{display:inline-block;width:1em;height:1em;margin-right:6px;vertical-align:-0.15em;flex-shrink:0;}`
            + `.nmd-icon-inline svg{width:100%;height:100%;display:block;}`
            + `.nmd-line-inline strong,.nmd-line-inline b,.nmd-line-inline em,.nmd-line-inline i,.nmd-line-inline s,.nmd-line-inline del{color:inherit;}`
            + `.nmd-line-inline code{padding:1px 4px;border-radius:3px;background-color:rgba(128,128,128,0.2);}`
            + `.nmd-line-inline.nmd-bg-solid code{color:inherit;background-color:rgba(0,0,0,0.22);}`
            + `.nmd-line-inline a{text-decoration:underline!important;text-underline-offset:2px;text-decoration-thickness:1.5px;font-weight:500;border-radius:3px;padding:0 2px;transition:background-color 0.12s ease;}`
            + `.nmd-line-inline a:hover{background-color:rgba(128,128,128,0.22);}`
            + `.nmd-line-inline.nmd-bg-transparent a{color:var(--vscode-textLink-foreground,#3794ff)!important;}`
            + `.nmd-line-inline.nmd-bg-solid a{color:inherit!important;background-color:rgba(255,255,255,0.16);text-decoration-thickness:2px;font-weight:600;}`
            + `.nmd-item-styled{border-radius:4px;padding:0 3px;}`;

        const themeDefaults = getDefaultColors(vscode.window.activeColorTheme.kind);

        this.rules.forEach(rule => {
            const bg = rule.bgColor || themeDefaults.bg;
            const isTransparent = bg === "#00000000" || bg === "transparent";
            const bgStyle = isTransparent ? "" : `background-color:${bg}!important;`;
            css += `.${rule.cssClass}{color:${rule.fgColor || themeDefaults.fg}!important;${bgStyle}}`;
        });
        return css;
    }

    private syncRuleGallery() {
        if (this.ruleGalleryPanel) {
            this.ruleGalleryPanel.webview.postMessage({
                command: 'sync',
                rules: serializeRulesForGallery(this.rules, this.contrastIssues)
            });
        }
    }

    showRuleGallery() {
        if (this.ruleGalleryPanel) {
            this.ruleGalleryPanel.reveal(vscode.ViewColumn.One);
            this.syncRuleGallery();
            return;
        }

        const panel = vscode.window.createWebviewPanel('nmdRuleGallery', 'NMD Rule Gallery', vscode.ViewColumn.One, { enableScripts: true });
        this.ruleGalleryPanel = panel;
        panel.webview.html = getRuleGalleryHtml(this.rules, this.contrastIssues);

        panel.onDidDispose(() => {
            if (this.ruleGalleryPanel === panel) {
                this.ruleGalleryPanel = undefined;
            }
        }, undefined, this.#context.subscriptions);

        panel.webview.onDidReceiveMessage(async (message) => {
            if (message.command === 'reload') {
                await this.loadSettings();
                panel.webview.html = getRuleGalleryHtml(this.rules, this.contrastIssues);
            } else if (message.command === 'edit') {
                await this.handleEditRule(message.rule);
            } else if (message.command === 'create') {
                await this.handleCreateRule();
            } else if (message.command === 'reorder') {
                await this.handleReorderRule(message.fromIndex, message.toIndex);
            } else if (message.command === 'toggle') {
                await this.handleToggleRule(message.rule);
            } else if (message.command === 'delete') {
                await this.handleDeleteRule(message.rule);
            }
        }, undefined, this.#context.subscriptions);
    }

    private getRulesConfigTarget(config: vscode.WorkspaceConfiguration): vscode.ConfigurationTarget {
        const inspected = config.inspect<RuleConfig[]>('rules');
        if (inspected?.workspaceFolderValue !== undefined) return vscode.ConfigurationTarget.WorkspaceFolder;
        if (inspected?.workspaceValue !== undefined) return vscode.ConfigurationTarget.Workspace;
        return vscode.ConfigurationTarget.Global;
    }

    private async handleReorderRule(fromIndex: number, toIndex: number) {
        if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)) return;
        const config = vscode.workspace.getConfiguration('NMDHighlighter');
        const rules = [...(config.get<RuleConfig[]>('rules') || [])];
        if (fromIndex < 0 || fromIndex >= rules.length || toIndex < 0 || toIndex >= rules.length || fromIndex === toIndex) {
            return;
        }

        const [moved] = rules.splice(fromIndex, 1);
        rules.splice(toIndex, 0, moved);
        await config.update('rules', rules, this.getRulesConfigTarget(config));
    }

    private async handleToggleRule(ruleName: string) {
        const config = vscode.workspace.getConfiguration('NMDHighlighter');
        const rules = [...(config.get<RuleConfig[]>('rules') || [])];
        const ruleIndex = rules.findIndex(r => r.name === ruleName);
        if (ruleIndex === -1) return;

        const current = { ...rules[ruleIndex] };
        current.enabled = !(current.enabled ?? true);
        rules[ruleIndex] = current;
        await config.update('rules', rules, this.getRulesConfigTarget(config));
    }

    private async handleDeleteRule(ruleName: string) {
        const confirm = await vscode.window.showWarningMessage(
            `Delete rule "${ruleName}"? This will remove it from your settings JSON.`,
            { modal: true },
            'Delete'
        );
        if (confirm !== 'Delete') return;

        const config = vscode.workspace.getConfiguration('NMDHighlighter');
        const rules = (config.get<RuleConfig[]>('rules') || []).filter(r => r.name !== ruleName);
        await config.update('rules', rules, this.getRulesConfigTarget(config));
        vscode.window.showInformationMessage(`NMD: Rule "${ruleName}" deleted.`);
    }

    private async handleEditRule(ruleName: string) {
        const config = vscode.workspace.getConfiguration('NMDHighlighter');
        const rules = [...(config.get<RuleConfig[]>('rules') || [])];
        const ruleIndex = rules.findIndex(r => r.name === ruleName);
        if (ruleIndex === -1) { return; }
        const current: RuleConfig = { ...rules[ruleIndex] };

        const action = await vscode.window.showQuickPick(
            ['Edit Keywords', 'Change Icon', 'Edit Colors', 'Toggle Enabled/Disabled', 'Toggle Accessibility Warnings'],
            { placeHolder: `Editing Rule: ${ruleName}` }
        );
        if (!action) { return; }

        if (action === 'Edit Keywords') {
            const val = await vscode.window.showInputBox({ prompt: "Enter comma-separated keywords", value: (current.keywords || []).join(', ') });
            if (val === undefined) return;
            current.keywords = val.split(',').map(s => s.trim()).filter(s => s.length > 0);
        } else if (action === 'Change Icon') {
            if (Object.keys(icons).length === 0) { await this.loadIcons(); }
            const pick = await vscode.window.showQuickPick(Object.keys(icons), { placeHolder: "Select a new icon from the library" });
            if (!pick) return;
            current.icon = pick;
        } else if (action === 'Edit Colors') {
            const themeTarget = await vscode.window.showQuickPick(['Base (Default)', 'Light', 'Dark', 'HC Light', 'HC Dark'], { placeHolder: 'Select theme mode to edit' });
            if (!themeTarget) { return; }

            const colorTarget = await vscode.window.showQuickPick(['Foreground', 'Background'], { placeHolder: `Editing ${themeTarget} Colors: Select target` });
            if (!colorTarget) { return; }

            const isFg = colorTarget === 'Foreground';
            const themeKey = themeTarget === 'Base (Default)' ? 'base' :
                             themeTarget === 'Light' ? 'light' :
                             themeTarget === 'Dark' ? 'dark' :
                             themeTarget === 'HC Light' ? 'hcLight' : 'hcDark';

            current.colors = { ...(current.colors || {}) };
            current.colors[themeKey] = { ...(current.colors[themeKey] || {}) };

            const existingColor = isFg ? current.colors[themeKey]?.fg : current.colors[themeKey]?.bg;

            const hex = await vscode.window.showInputBox({
                prompt: `Enter a Hex color for the ${themeTarget} ${colorTarget} (e.g., #FF5733). Leave empty to use default.`,
                value: existingColor,
                validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/.test(v) ? null : "Invalid Hex color format."
            });
            if (hex === undefined) return;

            if (isFg) { current.colors[themeKey]!.fg = hex || undefined; }
            else { current.colors[themeKey]!.bg = hex || undefined; }
        } else if (action === 'Toggle Enabled/Disabled') { current.enabled = !(current.enabled ?? true); }
        else if (action === 'Toggle Accessibility Warnings') { current.ignoreContrast = !(current.ignoreContrast ?? false); }

        rules[ruleIndex] = current;
        await config.update('rules', rules, this.getRulesConfigTarget(config));
        vscode.window.showInformationMessage(`NMD: Rule "${ruleName}" updated successfully.`);
    }

    private async handleCreateRule() {
        const config = vscode.workspace.getConfiguration('NMDHighlighter');
        const rules = [...(config.get<RuleConfig[]>('rules') || [])];

        const ruleName = await vscode.window.showInputBox({
            prompt: "Enter a unique name for the new rule",
            validateInput: (value) => {
                if (!value || value.trim().length === 0) { return "Name is required."; }
                if (rules.some(r => r.name.toLowerCase() === value.trim().toLowerCase())) { return "A rule with this name already exists."; }
                return null;
            }
        });
        if (!ruleName) { return; }

        const keywordsVal = await vscode.window.showInputBox({ prompt: "Enter comma-separated keywords for this rule", placeHolder: "e.g. TODO, PENDING" });
        if (keywordsVal === undefined) { return; }
        const keywords = keywordsVal.split(',').map(s => s.trim()).filter(s => s.length > 0);

        if (Object.keys(icons).length === 0) { await this.loadIcons(); }
        const iconPick = await vscode.window.showQuickPick(Object.keys(icons), { placeHolder: "Select an icon for the new rule" });
        if (!iconPick) { return; }

        const fgColor = await vscode.window.showInputBox({
            prompt: "Enter a Hex color for the text (Foreground). Leave empty for default.",
            placeHolder: "e.g. #FFFFFF",
            validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/.test(v) ? null : "Invalid Hex color format."
        });
        if (fgColor === undefined) { return; }

        const bgColor = await vscode.window.showInputBox({
            prompt: "Enter a Hex color for the highlight (Background). Leave empty for default.",
            placeHolder: "e.g. #FF0000",
            validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/.test(v) ? null : "Invalid Hex color format."
        });
        if (bgColor === undefined) { return; }

        let lightColors: { fg?: string; bg?: string } | undefined;
        let darkColors: { fg?: string; bg?: string } | undefined;

        const setOverrides = await vscode.window.showQuickPick(['No, I\'m done', 'Yes, set Light/Dark overrides'], {
            placeHolder: 'Would you like to set different colors for Light and Dark themes?'
        });
        if (!setOverrides) { return; }

        if (setOverrides === 'Yes, set Light/Dark overrides') {
            const lfg = await vscode.window.showInputBox({ prompt: "Light Theme: Foreground color (Hex)", validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/.test(v) ? null : "Invalid Hex color format." });
            if (lfg === undefined) return;
            const lbg = await vscode.window.showInputBox({ prompt: "Light Theme: Background color (Hex)", validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/.test(v) ? null : "Invalid Hex color format." });
            if (lbg === undefined) return;
            if (lfg || lbg) { lightColors = { fg: lfg || undefined, bg: lbg || undefined }; }

            const dfg = await vscode.window.showInputBox({ prompt: "Dark Theme: Foreground color (Hex)", validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/.test(v) ? null : "Invalid Hex color format." });
            if (dfg === undefined) return;
            const dbg = await vscode.window.showInputBox({ prompt: "Dark Theme: Background color (Hex)", validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/.test(v) ? null : "Invalid Hex color format." });
            if (dbg === undefined) return;
            if (dfg || dbg) { darkColors = { fg: dfg || undefined, bg: dbg || undefined }; }
        }

        const newRule: RuleConfig = {
            name: ruleName.trim(),
            enabled: true,
            keywords: keywords,
            icon: iconPick,
            ignoreContrast: false,
            colors: {
                base: { fg: fgColor || undefined, bg: bgColor || undefined },
                light: lightColors,
                dark: darkColors
            }
        };

        rules.push(newRule);
        await config.update('rules', rules, this.getRulesConfigTarget(config));
        vscode.window.showInformationMessage(`NMD: Rule "${newRule.name}" created successfully.`);
    }
}
