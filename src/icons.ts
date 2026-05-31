import * as vscode from 'vscode';

export const icons: { [key: string]: string } = {};

export const DEFAULT_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"></svg>';

export function getColoredSvg(iconName: string, color: string): string {
    const rawSvg = icons[iconName] || DEFAULT_SVG;
    return rawSvg.replace(/currentColor/g, color);
}

export function getSvgUri(iconName: string, color: string): vscode.Uri {
    return vscode.Uri.parse(`data:image/svg+xml;utf8,${encodeURIComponent(getColoredSvg(iconName, color))}`);
}