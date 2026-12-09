import * as vscode from 'vscode';

export class ContrastFixProvider implements vscode.CodeActionProvider {
    public static readonly providedCodeActionKinds = [
        vscode.CodeActionKind.QuickFix
    ];

    public provideCodeActions(document: vscode.TextDocument, range: vscode.Range | vscode.Selection, context: vscode.CodeActionContext, token: vscode.CancellationToken): vscode.CodeAction[] {
        return context.diagnostics
            .filter(diagnostic => typeof diagnostic.code === 'string' && diagnostic.code.startsWith('nmd-contrast:'))
            .map(diagnostic => this.createFix(diagnostic));
    }

    private createFix(diagnostic: vscode.Diagnostic): vscode.CodeAction {
        // Format: nmd-contrast:${encodeURIComponent(rule.name)}:${issue.mode}:${issue.suggestion}
        const parts = (diagnostic.code as string).split(':');
        const ruleName = decodeURIComponent(parts[1]);
        const mode = parts[2];
        const suggestion = parts[3];

        const action = new vscode.CodeAction(`Apply high-contrast color (${suggestion}) to rule "${ruleName}"`, vscode.CodeActionKind.QuickFix);
        action.command = {
            command: 'nmdHighlighter.applyContrastFix',
            title: 'Apply NMD Contrast Fix',
            arguments: [ruleName, mode, suggestion]
        };
        action.diagnostics = [diagnostic];
        action.isPreferred = true;
        return action;
    }
}