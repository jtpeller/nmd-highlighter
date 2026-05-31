import * as vscode from 'vscode';

export const logger = vscode.window.createOutputChannel("NMD Highlighter", { log: true });

export function getRelativeLuminance(color: string): number {
    let hex = color.replace(/^#/, '');
    let r = 0, g = 0, b = 0;

    if (hex.length === 3) {
        r = parseInt(hex[0] + hex[0], 16) / 255;
        g = parseInt(hex[1] + hex[1], 16) / 255;
        b = parseInt(hex[2] + hex[2], 16) / 255;
    } else if (hex.length >= 6) {
        r = parseInt(hex.substring(0, 2), 16) / 255;
        g = parseInt(hex.substring(2, 4), 16) / 255;
        b = parseInt(hex.substring(4, 6), 16) / 255;
    }

    const transform = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * transform(r) + 0.7152 * transform(g) + 0.0722 * transform(b);
}

export function getContrastRatio(fg: string, bg: string): number {
    const l1 = getRelativeLuminance(fg);
    const l2 = getRelativeLuminance(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
    let r = 0, g = 0, b = 0;
    hex = hex.replace(/^#/, '');
    if (hex.length === 3) {
        r = parseInt(hex[0] + hex[0], 16);
        g = parseInt(hex[1] + hex[1], 16);
        b = parseInt(hex[2] + hex[2], 16);
    } else if (hex.length >= 6) {
        r = parseInt(hex.substring(0, 2), 16);
        g = parseInt(hex.substring(2, 4), 16);
        b = parseInt(hex.substring(4, 6), 16);
    }
    return { r, g, b };
}

export function rgbToHex(r: number, g: number, b: number): string {
    const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = (g - b) / d + (g < b ? 6 : 0); break;
            case g: h = (b - r) / d + 2; break;
            case b: h = (r - g) / d + 4; break;
        }
        h /= 6;
    }
    return { h, s, l };
}

export function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
    let r, g, b;
    if (s === 0) { r = g = b = l; } else {
        const hue2rgb = (p: number, q: number, t: number) => {
            if (t < 0) t += 1; if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        r = hue2rgb(p, q, h + 1 / 3); g = hue2rgb(p, q, h); b = hue2rgb(p, q, h - 1 / 3);
    }
    return { r: r * 255, g: g * 255, b: b * 255 };
}

export function suggestHighContrastColor(fg: string, bg: string): string {
    const bgLum = getRelativeLuminance(bg);
    const rgb = hexToRgb(fg);
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    const targetContrast = 4.5;
    const step = 0.02;
    if (bgLum < 0.5) {
        for (let l = hsl.l; l <= 1.0; l += step) {
            const testRgb = hslToRgb(hsl.h, hsl.s, l);
            const testHex = rgbToHex(testRgb.r, testRgb.g, testRgb.b);
            if (getContrastRatio(testHex, bg) >= targetContrast) { return testHex; }
        }
        return "#FFFFFF";
    } else {
        for (let l = hsl.l; l >= 0.0; l -= step) {
            const testRgb = hslToRgb(hsl.h, hsl.s, l);
            const testHex = rgbToHex(testRgb.r, testRgb.g, testRgb.b);
            if (getContrastRatio(testHex, bg) >= targetContrast) { return testHex; }
        }
        return "#000000";
    }
}

export function getThemeModeName(kind: vscode.ColorThemeKind): string {
    switch (kind) {
        case vscode.ColorThemeKind.Light: return "Light";
        case vscode.ColorThemeKind.Dark: return "Dark";
        case vscode.ColorThemeKind.HighContrast: return "HC Dark";
        case vscode.ColorThemeKind.HighContrastLight: return "HC Light";
        default: return "Unknown";
    }
}

export function getDefaultColors(kind: vscode.ColorThemeKind): { fg: string; bg: string } {
    switch (kind) {
        case vscode.ColorThemeKind.Light:
        case vscode.ColorThemeKind.HighContrastLight:
            return { fg: "#000000", bg: "#00000000" };
        case vscode.ColorThemeKind.Dark:
        case vscode.ColorThemeKind.HighContrast:
        default:
            return { fg: "#FFFFFF", bg: "#00000000" };
    }
}

export function getDiagnosticSeverity(severity: string): vscode.DiagnosticSeverity | undefined {
    switch (severity) {
        case 'Error': return vscode.DiagnosticSeverity.Error;
        case 'Warning': return vscode.DiagnosticSeverity.Warning;
        case 'Information': return vscode.DiagnosticSeverity.Information;
        case 'Hint': return vscode.DiagnosticSeverity.Hint;
        default: return undefined;
    }
}