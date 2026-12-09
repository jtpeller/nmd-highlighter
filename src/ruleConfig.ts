import * as vscode from 'vscode';
import { getColoredSvg, getSvgUri } from './icons';

export class NMDConfig {
    name: string;
    enabled: boolean;
    iconName: string;
    keywords: string[];
    fgColor: string;
    bgColor: string;
    iconColor: string;
    isTransparentBg: boolean;
    cssClass: string;
    svg?: string;
    svgUri?: vscode.Uri;
    private keywordRegex: RegExp | null = null;
    lineDecorationType: vscode.TextEditorDecorationType;
    fgDecorationType: vscode.TextEditorDecorationType;
    lineDecorationOptions: vscode.DecorationOptions[];
    fgDecorationOptions: vscode.DecorationOptions[];

    constructor(name: string = "", keywords: string[] = [], iconName: string, fgColor: string = "#FFFFFF",
        bgColor: string = "#00000000", enabled: boolean = true, iconColor: string = fgColor, index: number = 0) {
        this.name = name;
        this.enabled = enabled;
        this.keywords = keywords;
        this.isTransparentBg = bgColor === "#00000000" || bgColor === "transparent";
        const slug = name.toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/^-+|-+$/g, '') || `rule-${index}`;
        this.cssClass = `nmd-preview-${slug}-${index}`;

        const activeKeywords = keywords
            .filter(kw => kw && kw.length > 0)
            .sort((a, b) => b.length - a.length)
            .map(kw => kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

        if (activeKeywords.length > 0) {
            this.keywordRegex = new RegExp(`(?<=^|[^a-zA-Z0-9_])(?:${activeKeywords.join('|')})(?=[^a-zA-Z0-9_]|$)`);
        }

        this.iconName = iconName;
        this.fgColor = fgColor;
        this.bgColor = bgColor;
        this.iconColor = iconColor;
        this.svg = `data:image/svg+xml;utf8,${encodeURIComponent(getColoredSvg(iconName, this.iconColor))}`;
        this.svgUri = getSvgUri(iconName, this.iconColor);

        this.lineDecorationType = vscode.window.createTextEditorDecorationType({
            backgroundColor: this.isTransparentBg ? undefined : this.bgColor,
            gutterIconPath: this.svgUri,
            gutterIconSize: 'contain'
        });
        this.fgDecorationType = vscode.window.createTextEditorDecorationType({
            color: this.fgColor
        });

        this.lineDecorationOptions = [];
        this.fgDecorationOptions = [];
    }

    checkLine(line: string): boolean {
        return this.keywordRegex !== null && this.keywordRegex.test(line);
    }

    dispose() {
        this.lineDecorationType.dispose();
        this.fgDecorationType.dispose();
    }
}