import { NMDConfig } from './ruleConfig';
import { icons, getColoredSvg } from './icons';

export function getRuleGalleryHtml(rules: NMDConfig[]): string {
    const createNewRuleCard = `
        <div class="card" onclick="createRule()" title="Click to create a new rule">
            <div class="preview">
                <div class="icon-wrapper">
                    <svg width="16" height="16" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg" fill="currentColor">
                        <path d="M14 7H9V2H7v5H2v2h5v5h2V9h5V7z"/>
                    </svg>
                </div>
            </div>
            <div class="info">
                <div class="rule-key">Create new rule</div>
                <div class="rule-details">Add a custom highlighting rule.</div>
            </div>
        </div>`;

    const activeRulesHtml = rules.map(rule => {
        const coloredSvg = getColoredSvg(rule.iconName, rule.iconColor);
        return `
            <div class="card" onclick="editRule('${rule.name}')" title="Click to edit rule configuration">
                <div class="preview">
                    <div class="icon-wrapper">${coloredSvg}</div>
                </div>
                <div class="info">
                    <div class="rule-key">${rule.name}</div>
                    <div class="rule-details"><b>Enabled</b>: ${rule.enabled}</div>
                    <div class="rule-details"><b>Keywords</b>: ${rule.keywords.join(', ')}</div>
                    <div class="rule-details"><b>Icon</b>: ${rule.iconName}</div>
                    <div class="rule-details"><b>Icon Color</b>: ${rule.iconColor}</div>
                    <div class="rule-details"><b>Background</b>: ${rule.bgColor}</div>
                    <div class="rule-details"><b>Foreground</b>: ${rule.fgColor}</div>
                </div>
            </div>`;
    }).join('');

    const allIconsHtml = Object.keys(icons).sort().map(name => {
        const coloredSvg = getColoredSvg(name, 'var(--vscode-descriptionForeground)');
        return `
            <div class="lib-card" onclick="showPreview('${name}')" title="Click for a larger preview">
                <div class="lib-icon">${coloredSvg}</div>
                <div class="lib-name">${name}</div>
            </div>`;
    }).join('');

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <style>
        body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); padding: 20px; }
        .header-container { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--vscode-settings-headerForeground); padding-bottom: 5px; margin-bottom: 15px; }
        h2 { border-bottom: none; margin: 0; }
        h2.lib-header { border-bottom: 1px solid var(--vscode-settings-headerForeground); padding-bottom: 5px; margin-top: 40px; margin-bottom: 15px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 15px; margin-bottom: 40px; }
        .card { border: 1px solid var(--vscode-widget-border); border-radius: 4px; overflow: hidden; background: var(--vscode-editor-background); cursor: pointer; transition: transform 0.1s; }
        .card:hover { border-color: var(--vscode-focusBorder); transform: translateY(-2px); }
        .preview { height: 60px; display: flex; align-items: center; justify-content: center; border-bottom: 1px solid var(--vscode-widget-border); }
        .icon-wrapper { width: 32px; height: 32px; }
        .icon-wrapper svg { width: 100%; height: 100%; display: block; }
        .info { padding: 8px; }
        .rule-key { font-weight: bold; font-size: 1.1em; margin-bottom: 4px; color: var(--vscode-symbolIcon-keywordForeground); }
        .rule-details { font-size: 0.85em; color: var(--vscode-descriptionForeground); }
        
        .lib-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 10px; }
        .lib-card { display: flex; flex-direction: column; align-items: center; padding: 10px; border: 1px transparent solid; }
        .lib-card:hover { background: var(--vscode-list-hoverBackground); border-radius: 4px; }
        .lib-icon { width: 24px; height: 24px; margin-bottom: 8px; }
        .lib-icon svg { width: 100%; height: 100%; display: block; }
        .lib-name { font-size: 0.8em; text-align: center; }
        
        .reload-button { 
            background-color: var(--vscode-button-background); 
            color: var(--vscode-button-foreground); 
            border: none; 
            padding: 6px 14px; 
            cursor: pointer; 
            border-radius: 2px;
            font-size: 13px;
        }
        .reload-button:hover { background-color: var(--vscode-button-hoverBackground); }

        /* Overlay Styles */
        .overlay {
            display: none;
            position: fixed;
            top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0, 0, 0, 0.7);
            z-index: 1000;
            justify-content: center;
            align-items: center;
            cursor: pointer;
        }
        .overlay-content {
            background: var(--vscode-editor-background);
            padding: 40px;
            border-radius: 8px;
            text-align: center;
            border: 1px solid var(--vscode-widget-border);
            pointer-events: auto;
            box-shadow: 0 4px 20px rgba(0,0,0,0.5);
        }
        .big-icon { width: 128px; height: 128px; margin: 0 auto 20px auto; color: var(--vscode-foreground); }
        .big-icon svg { width: 100%; height: 100%; display: block; }
        .big-name { font-size: 1.5em; font-weight: bold; }
        .close-hint { margin-top: 15px; font-size: 0.8em; opacity: 0.6; }
    </style>
</head>
<body>
    <div class="header-container"><h2>Active Configuration</h2><button class="reload-button" onclick="reload()">Reload Settings</button></div>
    <p>Click on an active rule to edit its configuration.</p>
    <div class="grid">${activeRulesHtml}${createNewRuleCard}</div>
    <h2 class="lib-header">Available Icon Library</h2>
    <p>Click on an icon for a larger preview.</p>
    <div class="lib-grid">${allIconsHtml}</div>

    <div id="overlay" class="overlay" onclick="hidePreview()">
        <div class="overlay-content" onclick="event.stopPropagation()">
            <div id="big-icon" class="big-icon"></div>
            <div id="big-name" class="big-name"></div>
            <div class="close-hint">Click anywhere to close</div>
        </div>
    </div>

    <script>
        const vscode = acquireVsCodeApi();
        const iconData = ${JSON.stringify(icons)};

        function reload() { vscode.postMessage({ command: 'reload' }); }
        function editRule(ruleName) { vscode.postMessage({ command: 'edit', rule: ruleName }); }
        function createRule() { vscode.postMessage({ command: 'create' }); }

        function showPreview(name) {
            const overlay = document.getElementById('overlay');
            const iconContainer = document.getElementById('big-icon');
            const nameContainer = document.getElementById('big-name');
            
            // Replace currentColor with a visible theme color for the preview
            iconContainer.innerHTML = iconData[name].replace(/currentColor/g, 'var(--vscode-foreground)');
            nameContainer.innerText = name;
            overlay.style.display = 'flex';
        }

        function hidePreview() {
            document.getElementById('overlay').style.display = 'none';
        }
    </script>
</body>
</html>
`;
}