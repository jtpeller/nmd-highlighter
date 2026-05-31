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
    svg?: string;
    svgUri?: vscode.Uri;
    private keywordRegexes: RegExp[] = [];
    decorationType: vscode.TextEditorDecorationType;
    decorationOptions: vscode.DecorationOptions[];

    constructor(name: string = "", keywords: string[] = [], iconName: string, fgColor: string = "#FFFFFF",
        bgColor: string = "#00000000", enabled: boolean = true, iconColor: string = fgColor) {
        this.name = name;
        this.enabled = enabled;
        this.keywords = keywords;
        this.keywordRegexes = keywords.map(kw => {
            const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return new RegExp(`(?<=^|[^a-zA-Z0-9_])${escaped}(?=[^a-zA-Z0-9_]|$)`);
        });
        this.iconName = iconName;
        this.fgColor = fgColor;
        this.bgColor = bgColor;
        this.iconColor = iconColor;
        this.svg = `data:image/svg+xml;utf8,${encodeURIComponent(getColoredSvg(iconName, this.iconColor))}`;
        this.svgUri = getSvgUri(iconName, this.iconColor);
        this.decorationType = vscode.window.createTextEditorDecorationType({
            backgroundColor: this.bgColor,
            color: this.fgColor,
            gutterIconPath: this.svgUri,
            gutterIconSize: 'contain'
        });
        this.decorationOptions = [];
    }

    checkLine(line: string) {
        return this.keywordRegexes.some(regex => regex.test(line));
    }
}