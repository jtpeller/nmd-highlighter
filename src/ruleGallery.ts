import { NMDConfig } from './ruleConfig';
import { icons, getColoredSvg } from './icons';

export interface SerializedRuleItem {
    name: string;
    enabled: boolean;
    keywords: string[];
    iconName: string;
    iconColor: string;
    bgColor: string;
    fgColor: string;
    coloredSvg: string;
    contrastWarnings: string[];
}

export function serializeRulesForGallery(
    rules: NMDConfig[],
    contrastIssues: Map<string, { modeName: string; suggestion: string }[]>
): SerializedRuleItem[] {
    return rules.map(rule => {
        const issues = contrastIssues.get(rule.name) || [];
        return {
            name: rule.name,
            enabled: rule.enabled,
            keywords: rule.keywords,
            iconName: rule.iconName,
            iconColor: rule.iconColor,
            bgColor: rule.bgColor,
            fgColor: rule.fgColor,
            coloredSvg: getColoredSvg(rule.iconName, rule.iconColor),
            contrastWarnings: issues.map(i => `${i.modeName} (suggest ${i.suggestion})`)
        };
    });
}

function escapeHtml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderRuleCardsHtml(items: SerializedRuleItem[]): string {
    const total = items.length;
    return items.map((rule, index) => {
        const disabledClass = rule.enabled ? '' : ' is-disabled';
        const warningHtml = rule.contrastWarnings.length > 0
            ? `<span class="contrast-badge" title="Low contrast in: ${escapeHtml(rule.contrastWarnings.join(', '))}">!</span>`
            : '';

        return `
            <div class="card rule-card${disabledClass}" draggable="true" data-index="${index}" data-rule="${escapeHtml(rule.name)}" title="Click to edit rule configuration. Drag or use arrows to reorder.">
                <div class="card-toolbar">
                    <span class="priority-badge" title="Matching priority (lower number wins)">#${index + 1}${warningHtml}</span>
                    <div class="card-actions">
                        <button type="button" class="icon-btn move-left" data-action="move" data-from="${index}" data-to="${index - 1}" ${index === 0 ? 'disabled' : ''} title="Move higher priority">&#9664;</button>
                        <button type="button" class="icon-btn move-right" data-action="move" data-from="${index}" data-to="${index + 1}" ${index === total - 1 ? 'disabled' : ''} title="Move lower priority">&#9654;</button>
                        <button type="button" class="icon-btn toggle-btn" data-action="toggle" data-rule="${escapeHtml(rule.name)}" title="${rule.enabled ? 'Disable rule' : 'Enable rule'}">${rule.enabled ? 'On' : 'Off'}</button>
                        <button type="button" class="icon-btn delete-btn" data-action="delete" data-rule="${escapeHtml(rule.name)}" title="Delete rule">&times;</button>
                    </div>
                </div>
                <div class="preview">
                    <div class="icon-wrapper">${rule.coloredSvg}</div>
                </div>
                <div class="info">
                    <div class="rule-key">${escapeHtml(rule.name)}</div>
                    <div class="rule-details"><b>Enabled</b>: ${rule.enabled}</div>
                    <div class="rule-details"><b>Keywords</b>: ${escapeHtml(rule.keywords.join(', '))}</div>
                    <div class="rule-details"><b>Icon</b>: ${escapeHtml(rule.iconName)}</div>
                    <div class="rule-details"><b>Icon Color</b>: ${escapeHtml(rule.iconColor)}</div>
                    <div class="rule-details"><b>Background</b>: ${escapeHtml(rule.bgColor)}</div>
                    <div class="rule-details"><b>Foreground</b>: ${escapeHtml(rule.fgColor)}</div>
                </div>
            </div>`;
    }).join('');
}

export function getRuleGalleryHtml(
    rules: NMDConfig[],
    contrastIssues: Map<string, { modeName: string; suggestion: string }[]> = new Map()
): string {
    const serialized = serializeRulesForGallery(rules, contrastIssues);

    const createNewRuleCard = `
        <div class="card create-card" id="create-rule-card" title="Click to create a new rule">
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

    const activeRulesHtml = renderRuleCardsHtml(serialized);

    const allIconsHtml = Object.keys(icons).sort().map(name => {
        const coloredSvg = getColoredSvg(name, 'var(--vscode-descriptionForeground)');
        return `
            <div class="lib-card" data-icon="${escapeHtml(name)}" title="Click for a larger preview">
                <div class="lib-icon">${coloredSvg}</div>
                <div class="lib-name">${escapeHtml(name)}</div>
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
        .subtitle { color: var(--vscode-descriptionForeground); margin-top: 0; margin-bottom: 15px; font-size: 0.92em; }
        h2.lib-header { border-bottom: 1px solid var(--vscode-settings-headerForeground); padding-bottom: 5px; margin-top: 40px; margin-bottom: 15px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 15px; margin-bottom: 40px; }
        .card { border: 1px solid var(--vscode-widget-border); border-radius: 4px; overflow: hidden; background: var(--vscode-editor-background); cursor: pointer; transition: transform 0.1s, border-color 0.1s, opacity 0.15s; display: flex; flex-direction: column; }
        .card:hover { border-color: var(--vscode-focusBorder); transform: translateY(-2px); }
        .card.is-disabled { opacity: 0.55; }
        .card.dragging { opacity: 0.4; transform: scale(0.98); }
        .card.drag-over { border: 2px dashed var(--vscode-focusBorder); box-shadow: 0 0 0 2px var(--vscode-focusBorder); }
        .card-toolbar { display: flex; justify-content: space-between; align-items: center; padding: 4px 6px; border-bottom: 1px solid var(--vscode-widget-border); background: var(--vscode-sideBar-background, rgba(128,128,128,0.08)); }
        .priority-badge { font-size: 0.78em; font-weight: bold; color: var(--vscode-descriptionForeground); display: inline-flex; align-items: center; gap: 4px; }
        .contrast-badge { display: inline-flex; align-items: center; justify-content: center; width: 14px; height: 14px; border-radius: 50%; background: var(--vscode-editorWarning-foreground, #cca700); color: #000; font-size: 10px; font-weight: bold; }
        .card-actions { display: flex; align-items: center; gap: 3px; }
        .icon-btn { background: transparent; color: var(--vscode-foreground); border: 1px solid transparent; border-radius: 3px; cursor: pointer; font-size: 11px; line-height: 1; padding: 3px 5px; opacity: 0.8; }
        .icon-btn:hover:not(:disabled) { background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,0.22)); border-color: var(--vscode-widget-border); opacity: 1; }
        .icon-btn:disabled { opacity: 0.25; cursor: default; }
        .icon-btn.delete-btn:hover:not(:disabled) { color: var(--vscode-errorForeground, #f14c4c); }
        .preview { height: 60px; display: flex; align-items: center; justify-content: center; border-bottom: 1px solid var(--vscode-widget-border); }
        .create-card .preview { flex: 0 0 60px; }
        .icon-wrapper { width: 32px; height: 32px; }
        .icon-wrapper svg { width: 100%; height: 100%; display: block; }
        .info { padding: 8px; word-break: break-word; }
        .rule-key { font-weight: bold; font-size: 1.1em; margin-bottom: 4px; color: var(--vscode-symbolIcon-keywordForeground); }
        .rule-details { font-size: 0.85em; color: var(--vscode-descriptionForeground); }

        .lib-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 10px; }
        .lib-card { display: flex; flex-direction: column; align-items: center; padding: 10px; border: 1px transparent solid; cursor: pointer; }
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
    <div class="header-container"><h2>Active Configuration</h2><button class="reload-button" id="reload-btn">Reload Settings</button></div>
    <p class="subtitle">Click a rule to edit. Drag cards or use the &#9664;/&#9654; buttons to reorder matching priority (updates your settings JSON).</p>
    <div class="grid" id="rules-grid">${activeRulesHtml}${createNewRuleCard}</div>
    <h2 class="lib-header">Available Icon Library</h2>
    <p class="subtitle">Click on an icon for a larger preview.</p>
    <div class="lib-grid" id="icon-grid">${allIconsHtml}</div>

    <div id="overlay" class="overlay">
        <div class="overlay-content" id="overlay-content">
            <div id="big-icon" class="big-icon"></div>
            <div id="big-name" class="big-name"></div>
            <div class="close-hint">Click anywhere to close</div>
        </div>
    </div>

    <script>
        const vscode = acquireVsCodeApi();
        const iconData = ${JSON.stringify(icons)};
        let dragFromIndex = null;

        function escapeHtml(str) {
            return String(str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        function renderRules(items) {
            const grid = document.getElementById('rules-grid');
            const createCard = document.getElementById('create-rule-card');
            const total = items.length;
            const cardsHtml = items.map((rule, index) => {
                const disabledClass = rule.enabled ? '' : ' is-disabled';
                const warningHtml = rule.contrastWarnings && rule.contrastWarnings.length > 0
                    ? '<span class="contrast-badge" title="Low contrast in: ' + escapeHtml(rule.contrastWarnings.join(', ')) + '">!</span>'
                    : '';
                return '<div class="card rule-card' + disabledClass + '" draggable="true" data-index="' + index + '" data-rule="' + escapeHtml(rule.name) + '" title="Click to edit rule configuration. Drag or use arrows to reorder.">'
                    + '<div class="card-toolbar">'
                    + '<span class="priority-badge" title="Matching priority (lower number wins)">#' + (index + 1) + warningHtml + '</span>'
                    + '<div class="card-actions">'
                    + '<button type="button" class="icon-btn move-left" data-action="move" data-from="' + index + '" data-to="' + (index - 1) + '"' + (index === 0 ? ' disabled' : '') + ' title="Move higher priority">&#9664;</button>'
                    + '<button type="button" class="icon-btn move-right" data-action="move" data-from="' + index + '" data-to="' + (index + 1) + '"' + (index === total - 1 ? ' disabled' : '') + ' title="Move lower priority">&#9654;</button>'
                    + '<button type="button" class="icon-btn toggle-btn" data-action="toggle" data-rule="' + escapeHtml(rule.name) + '" title="' + (rule.enabled ? 'Disable rule' : 'Enable rule') + '">' + (rule.enabled ? 'On' : 'Off') + '</button>'
                    + '<button type="button" class="icon-btn delete-btn" data-action="delete" data-rule="' + escapeHtml(rule.name) + '" title="Delete rule">&times;</button>'
                    + '</div></div>'
                    + '<div class="preview"><div class="icon-wrapper">' + rule.coloredSvg + '</div></div>'
                    + '<div class="info">'
                    + '<div class="rule-key">' + escapeHtml(rule.name) + '</div>'
                    + '<div class="rule-details"><b>Enabled</b>: ' + rule.enabled + '</div>'
                    + '<div class="rule-details"><b>Keywords</b>: ' + escapeHtml(rule.keywords.join(', ')) + '</div>'
                    + '<div class="rule-details"><b>Icon</b>: ' + escapeHtml(rule.iconName) + '</div>'
                    + '<div class="rule-details"><b>Icon Color</b>: ' + escapeHtml(rule.iconColor) + '</div>'
                    + '<div class="rule-details"><b>Background</b>: ' + escapeHtml(rule.bgColor) + '</div>'
                    + '<div class="rule-details"><b>Foreground</b>: ' + escapeHtml(rule.fgColor) + '</div>'
                    + '</div></div>';
            }).join('');

            grid.innerHTML = cardsHtml;
            grid.appendChild(createCard);
            bindRuleEvents();
        }

        function bindRuleEvents() {
            const cards = document.querySelectorAll('.rule-card');
            cards.forEach(card => {
                card.addEventListener('click', (e) => {
                    const btn = e.target.closest('button[data-action]');
                    if (btn) {
                        e.stopPropagation();
                        const action = btn.dataset.action;
                        if (action === 'move') {
                            const fromIndex = parseInt(btn.dataset.from, 10);
                            const toIndex = parseInt(btn.dataset.to, 10);
                            vscode.postMessage({ command: 'reorder', fromIndex, toIndex });
                        } else if (action === 'toggle') {
                            vscode.postMessage({ command: 'toggle', rule: btn.dataset.rule });
                        } else if (action === 'delete') {
                            vscode.postMessage({ command: 'delete', rule: btn.dataset.rule });
                        }
                        return;
                    }
                    vscode.postMessage({ command: 'edit', rule: card.dataset.rule });
                });

                card.addEventListener('dragstart', (e) => {
                    dragFromIndex = parseInt(card.dataset.index, 10);
                    card.classList.add('dragging');
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(dragFromIndex));
                });

                card.addEventListener('dragend', () => {
                    dragFromIndex = null;
                    document.querySelectorAll('.rule-card').forEach(c => c.classList.remove('dragging', 'drag-over'));
                });

                card.addEventListener('dragover', (e) => {
                    if (dragFromIndex === null) return;
                    const targetIndex = parseInt(card.dataset.index, 10);
                    if (targetIndex !== dragFromIndex) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        card.classList.add('drag-over');
                    }
                });

                card.addEventListener('dragleave', () => {
                    card.classList.remove('drag-over');
                });

                card.addEventListener('drop', (e) => {
                    e.preventDefault();
                    card.classList.remove('drag-over');
                    const toIndex = parseInt(card.dataset.index, 10);
                    if (dragFromIndex !== null && !Number.isNaN(toIndex) && dragFromIndex !== toIndex) {
                        vscode.postMessage({ command: 'reorder', fromIndex: dragFromIndex, toIndex });
                    }
                });
            });
        }

        document.getElementById('reload-btn').addEventListener('click', () => {
            vscode.postMessage({ command: 'reload' });
        });
        document.getElementById('create-rule-card').addEventListener('click', () => {
            vscode.postMessage({ command: 'create' });
        });
        document.querySelectorAll('.lib-card').forEach(el => {
            el.addEventListener('click', () => showPreview(el.dataset.icon));
        });
        document.getElementById('overlay').addEventListener('click', hidePreview);
        document.getElementById('overlay-content').addEventListener('click', (e) => e.stopPropagation());

        window.addEventListener('message', (event) => {
            const msg = event.data;
            if (msg && msg.command === 'sync') {
                renderRules(msg.rules || []);
            }
        });

        function showPreview(name) {
            const overlay = document.getElementById('overlay');
            const iconContainer = document.getElementById('big-icon');
            const nameContainer = document.getElementById('big-name');
            iconContainer.innerHTML = iconData[name].replace(/currentColor/g, 'var(--vscode-foreground)');
            nameContainer.innerText = name;
            overlay.style.display = 'flex';
        }

        function hidePreview() {
            document.getElementById('overlay').style.display = 'none';
        }

        bindRuleEvents();
    </script>
</body>
</html>
`;
}
