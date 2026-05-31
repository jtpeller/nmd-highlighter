import * as vscode from 'vscode';
import { promises as fsPromises } from 'fs';
import * as path from 'path';
import { NMDConfig } from './ruleConfig';
import { icons, DEFAULT_SVG, getSvgUri } from './icons';
import { RuleConfig } from './types';
import { 
    logger, 
    getContrastRatio, 
    getDefaultColors, 
    getThemeModeName, 
    suggestHighContrastColor,
    getDiagnosticSeverity
} from './util';
import { getRuleGalleryHtml } from './ruleGallery';

export class NMDExtensionDirector {
    rules: NMDConfig[] = [];
    #timeout: NodeJS.Timeout | undefined = undefined;
    #context: vscode.ExtensionContext;
    #lastCss = "";
    private diagnosticCollection: vscode.DiagnosticCollection;
    contrastIssues: Map<string, { modeName: string, mode: vscode.ColorThemeKind, suggestion: string }[]> = new Map();

    constructor(context: vscode.ExtensionContext) {
        this.#context = context;
        this.diagnosticCollection = vscode.languages.createDiagnosticCollection('nmd-contrast');
        this.#context.subscriptions.push(this.diagnosticCollection);

        this.#context.subscriptions.push(
            vscode.window.onDidChangeActiveTextEditor((editor) => {
                this.triggerUpdateDecorations(editor);
            }),
            vscode.workspace.onDidChangeTextDocument((event) => {
                if (vscode.window.activeTextEditor && event.document === vscode.window.activeTextEditor.document) {
                    this.triggerUpdateDecorations(vscode.window.activeTextEditor);
                }
            }),
            vscode.workspace.onDidCloseTextDocument((doc) => {
                this.diagnosticCollection.delete(doc.uri);
            }),
            vscode.window.onDidChangeActiveColorTheme(() => {
                this.loadSettings();
            })
        );

        if (vscode.window.activeTextEditor) {
            this.triggerUpdateDecorations(vscode.window.activeTextEditor);
        }
    }

    public dispose() {
        if (this.#timeout) {
            clearTimeout(this.#timeout);
        }
        this.rules.forEach(rule => rule.decorationType.dispose());
        this.rules = [];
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

        for (const name of iconEnum as string[]) {
            const iconPath = path.join(iconFolder, `${name}.svg`);
            try {
                const data = await fsPromises.readFile(iconPath, 'utf8');
                icons[name] = data;
            } catch (err) {
                logger.error(`Asset Validation Failed: Icon "${name}" is missing at: ${iconPath}`);
                icons[name] = DEFAULT_SVG;
            }
        }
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
        this.rules.forEach(rule => rule.decorationType.dispose());
        this.rules = [];
        this.contrastIssues.clear();

        if (Object.keys(icons).length === 0) { await this.loadIcons(); }

        const themeKind = vscode.window.activeColorTheme.kind;
        const modesToCheck = [vscode.ColorThemeKind.Light, vscode.ColorThemeKind.Dark, vscode.ColorThemeKind.HighContrast, vscode.ColorThemeKind.HighContrastLight];

        const config = vscode.workspace.getConfiguration('NMDHighlighter');
        const rulesConfig = config.get<RuleConfig[]>('rules') || [];
        const ignoreAllContrast = config.get<boolean>('ignoreAllContrastWarnings') ?? false;

        const lowContrastRules: string[] = [];

        for (let ruleCfg of rulesConfig) {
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

            let iconColor = (bgColor !== "#00000000" && bgColor !== "transparent") ? bgColor : fgColor;
            this.rules.push(new NMDConfig(k, words, icon, fgColor, bgColor, enabled, iconColor));
        }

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

        this.triggerUpdateDecorations(vscode.window.activeTextEditor);
    }

    triggerUpdateDecorations(editor: vscode.TextEditor | undefined) {
        if (this.#timeout) { clearTimeout(this.#timeout); }
        this.#timeout = setTimeout(() => {
            if (editor && editor.document.fileName.toLowerCase().endsWith('.nmd')) {
                this.applyRules(editor);
            }
        }, 100);
    }

    applyRules(editor: vscode.TextEditor) {
        const diagnostics: vscode.Diagnostic[] = [];
        const config = vscode.workspace.getConfiguration('NMDHighlighter');
        const severityStr = config.get<string>('contrastDiagnosticSeverity') || 'Warning';
        const severity = getDiagnosticSeverity(severityStr);

        for (let rule of this.rules) { rule.decorationOptions = []; }
        for (let i = 0; i < editor.document.lineCount; i++) {
            const line = editor.document.lineAt(i);
            const text = line.text.trim();
            for (let rule of this.rules) {
                if (rule.enabled && rule.checkLine(text)) {
                    rule.decorationOptions.push({ range: line.range });

                    if (severity !== undefined && this.contrastIssues.has(rule.name)) {
                        const issues = this.contrastIssues.get(rule.name)!;
                        for (const issue of issues) {
                            const message = `NMD: Low contrast for rule "${rule.name}" in ${issue.modeName} mode. Suggestion: ${issue.suggestion}`;
                            const diag = new vscode.Diagnostic(line.range, message, severity);
                            diag.source = 'NMD Highlighter';
                            diag.code = `nmd-contrast:${rule.name}:${issue.mode}:${issue.suggestion}`;
                            diagnostics.push(diag);
                        }
                    }
                }
            }
        }
        for (let rule of this.rules) {
            editor.setDecorations(rule.decorationType, rule.enabled ? rule.decorationOptions : []);
        }
        this.diagnosticCollection.set(editor.document.uri, diagnostics);
    }

    generateCSS(): string {
        let css = `.nmd-block-wrapper { display: block; margin-top: 0; }
li:has(.nmd-line-inline) { list-style: none !important; margin-left: -1.6em; }
.nmd-line-inline { display: inline; line-height: inherit; }
.nmd-icon-inline { display: inline-block; width: 1em; height: 1em; margin-right: 6px; vertical-align: -0.15em; flex-shrink: 0; }
.nmd-icon-inline svg { width: 100%; height: 100%; display: block; }
.nmd-line-inline * { color: inherit !important; }
.nmd-line-inline code { padding: 0 3px; border-radius: 3px; }
.nmd-item-styled { border-radius: 4px; padding: 0 3px; }`;

        const themeDefaults = getDefaultColors(vscode.window.activeColorTheme.kind);

        this.rules.forEach(key => {
            const bg = key.bgColor || themeDefaults.bg;
            const isTransparent = bg === "#00000000" || bg === "transparent";
            const bgStyle = isTransparent ? "" : `background-color: ${bg} !important;`;
            css += `.nmd-preview-${key.name.toLowerCase()} { color: ${key.fgColor || themeDefaults.fg} !important; ${bgStyle} }`;
        });
        return css;
    }

    showRuleGallery() {
        const panel = vscode.window.createWebviewPanel('nmdRuleGallery', 'NMD Rule Gallery', vscode.ViewColumn.One, { enableScripts: true });
        panel.webview.html = getRuleGalleryHtml(this.rules);
        panel.webview.onDidReceiveMessage(async (message) => {
            if (message.command === 'reload') { await this.loadSettings(); panel.webview.html = getRuleGalleryHtml(this.rules); }
            else if (message.command === 'edit') {
                this.handleEditRule(message.rule).then(() => {
                    this.loadSettings().then(() => { panel.webview.html = getRuleGalleryHtml(this.rules); });
                });
            }
            else if (message.command === 'create') {
                this.handleCreateRule().then(() => {
                    this.loadSettings().then(() => { panel.webview.html = getRuleGalleryHtml(this.rules); });
                });
            }
        }, undefined, this.#context.subscriptions);
    }

    private async handleEditRule(ruleName: string) {
        const config = vscode.workspace.getConfiguration('NMDHighlighter');
        const rules = config.get<RuleConfig[]>('rules') || [];
        const ruleIndex = rules.findIndex(r => r.name === ruleName);
        if (ruleIndex === -1) { return; }
        const current = rules[ruleIndex];

        const action = await vscode.window.showQuickPick(
            ['Edit Keywords', 'Change Icon', 'Edit Colors', 'Toggle Enabled/Disabled', 'Toggle Accessibility Warnings'], 
            { placeHolder: `Editing Rule: ${ruleName}` }
        );
        if (!action) { return; }

        if (action === 'Edit Keywords') {
            const val = await vscode.window.showInputBox({ prompt: "Enter comma-separated keywords", value: (current.keywords || []).join(', ') });
            if (val !== undefined) { current.keywords = val.split(',').map(s => s.trim()).filter(s => s.length > 0); }
        } else if (action === 'Change Icon') {
            if (Object.keys(icons).length === 0) { await this.loadIcons(); }
            const pick = await vscode.window.showQuickPick(Object.keys(icons), { placeHolder: "Select a new icon from the library" });
            if (pick) { current.icon = pick; }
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

            if (!current.colors) { current.colors = {}; }
            if (!current.colors[themeKey]) { current.colors[themeKey] = {}; }
            
            const existingColor = isFg ? current.colors[themeKey]?.fg : current.colors[themeKey]?.bg;

            const hex = await vscode.window.showInputBox({ 
                prompt: `Enter a Hex color for the ${themeTarget} ${colorTarget} (e.g., #FF5733). Leave empty to use default.`,
                value: existingColor,
                validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$/.test(v) ? null : "Invalid Hex color format."
            });

            if (hex !== undefined) {
                if (isFg) { current.colors[themeKey]!.fg = hex || undefined; } 
                else { current.colors[themeKey]!.bg = hex || undefined; }
            }
        } else if (action === 'Toggle Enabled/Disabled') { current.enabled = !(current.enabled ?? true); }
        else if (action === 'Toggle Accessibility Warnings') { current.ignoreContrast = !(current.ignoreContrast ?? false); }

        rules[ruleIndex] = current;
        await config.update('rules', rules, vscode.ConfigurationTarget.Global);
        vscode.window.showInformationMessage(`NMD: Rule "${ruleName}" updated successfully.`);
    }

    private async handleCreateRule() {
        const config = vscode.workspace.getConfiguration('NMDHighlighter');
        const rules = config.get<RuleConfig[]>('rules') || [];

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
            validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$/.test(v) ? null : "Invalid Hex color format."
        });
        if (fgColor === undefined) { return; }

        const bgColor = await vscode.window.showInputBox({ 
            prompt: "Enter a Hex color for the highlight (Background). Leave empty for default.", 
            placeHolder: "e.g. #FF0000",
            validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$/.test(v) ? null : "Invalid Hex color format."
        });
        if (bgColor === undefined) { return; }

        let lightColors: { fg?: string; bg?: string } | undefined;
        let darkColors: { fg?: string; bg?: string } | undefined;

        const setOverrides = await vscode.window.showQuickPick(['No, I\'m done', 'Yes, set Light/Dark overrides'], { 
            placeHolder: 'Would you like to set different colors for Light and Dark themes?' 
        });

        if (setOverrides === 'Yes, set Light/Dark overrides') {
            const lfg = await vscode.window.showInputBox({ prompt: "Light Theme: Foreground color (Hex)", validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$/.test(v) ? null : "Invalid Hex color format." });
            const lbg = await vscode.window.showInputBox({ prompt: "Light Theme: Background color (Hex)", validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$/.test(v) ? null : "Invalid Hex color format." });
            if (lfg || lbg) { lightColors = { fg: lfg || undefined, bg: lbg || undefined }; }

            const dfg = await vscode.window.showInputBox({ prompt: "Dark Theme: Foreground color (Hex)", validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$/.test(v) ? null : "Invalid Hex color format." });
            const dbg = await vscode.window.showInputBox({ prompt: "Dark Theme: Background color (Hex)", validateInput: (v) => !v || /^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$/.test(v) ? null : "Invalid Hex color format." });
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
        await config.update('rules', rules, vscode.ConfigurationTarget.Global);
        vscode.window.showInformationMessage(`NMD: Rule "${newRule.name}" created successfully.`);
    }
}