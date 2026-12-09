export interface TextSpan {
    start: number;
    end: number;
}

export interface InlineParseResult {
    excludedFromFg: TextSpan[];
    links: TextSpan[];
    code: TextSpan[];
    bold: TextSpan[];
    italic: TextSpan[];
    strikethrough: TextSpan[];
}

function overlapsAny(start: number, end: number, spans: TextSpan[]): boolean {
    for (const s of spans) {
        if (start < s.end && end > s.start) {
            return true;
        }
    }
    return false;
}

function mergeSpans(spans: TextSpan[]): TextSpan[] {
    if (spans.length <= 1) return spans;
    const sorted = [...spans].sort((a, b) => a.start - b.start || a.end - b.end);
    const merged: TextSpan[] = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
        const prev = merged[merged.length - 1];
        const curr = sorted[i];
        if (curr.start <= prev.end) {
            prev.end = Math.max(prev.end, curr.end);
        } else {
            merged.push({ start: curr.start, end: curr.end });
        }
    }
    return merged;
}

export function computeComplementSpans(lineLength: number, excluded: TextSpan[]): TextSpan[] {
    if (lineLength === 0) return [];
    if (excluded.length === 0) return [{ start: 0, end: lineLength }];

    const merged = mergeSpans(excluded);
    const result: TextSpan[] = [];
    let cursor = 0;

    for (const span of merged) {
        const s = Math.max(0, span.start);
        const e = Math.min(lineLength, span.end);
        if (s > cursor) {
            result.push({ start: cursor, end: s });
        }
        cursor = Math.max(cursor, e);
    }

    if (cursor < lineLength) {
        result.push({ start: cursor, end: lineLength });
    }
    return result;
}

function isWordChar(ch: string | undefined): boolean {
    return ch !== undefined && /[a-zA-Z0-9_]/.test(ch);
}

/**
 * Parses inline Markdown spans on a single line so editor decorations can preserve
 * code, math, links, bold, italic, and strikethrough formatting.
 */
export function parseInlineFormatting(line: string): InlineParseResult {
    const excludedFromFg: TextSpan[] = [];
    const links: TextSpan[] = [];
    const code: TextSpan[] = [];
    const bold: TextSpan[] = [];
    const italic: TextSpan[] = [];
    const strikethrough: TextSpan[] = [];

    const len = line.length;
    if (len === 0) {
        return { excludedFromFg, links, code, bold, italic, strikethrough };
    }

    // Opaque spans: inline code (`...`) and inline LaTeX ($...$ / $$...$$)
    const opaqueSpans: TextSpan[] = [];
    let i = 0;
    while (i < len) {
        const ch = line[i];
        if (ch === '\\') {
            i += 2;
            continue;
        }
        if (ch === '`') {
            let tickCount = 1;
            while (i + tickCount < len && line[i + tickCount] === '`') {
                tickCount++;
            }
            const closeSearch = '`'.repeat(tickCount);
            let searchPos = i + tickCount;
            let foundEnd = -1;
            while (searchPos < len) {
                const idx = line.indexOf(closeSearch, searchPos);
                if (idx === -1) break;
                // Ensure exact backtick run length
                const beforeOk = idx === 0 || line[idx - 1] !== '`';
                const afterOk = idx + tickCount >= len || line[idx + tickCount] !== '`';
                if (beforeOk && afterOk) {
                    foundEnd = idx + tickCount;
                    break;
                }
                searchPos = idx + 1;
            }
            if (foundEnd !== -1) {
                const span = { start: i, end: foundEnd };
                code.push(span);
                opaqueSpans.push(span);
                excludedFromFg.push(span);
                i = foundEnd;
                continue;
            }
            i += tickCount;
            continue;
        }
        if (ch === '$') {
            const isDouble = i + 1 < len && line[i + 1] === '$';
            if (isDouble) {
                let searchPos = i + 2;
                let foundEnd = -1;
                while (searchPos < len) {
                    const idx = line.indexOf('$$', searchPos);
                    if (idx === -1) break;
                    if (line[idx - 1] !== '\\') {
                        foundEnd = idx + 2;
                        break;
                    }
                    searchPos = idx + 2;
                }
                if (foundEnd !== -1) {
                    const span = { start: i, end: foundEnd };
                    opaqueSpans.push(span);
                    excludedFromFg.push(span);
                    i = foundEnd;
                    continue;
                }
                i += 2;
                continue;
            } else {
                const nextCh = line[i + 1];
                if (nextCh && !/\s/.test(nextCh)) {
                    let searchPos = i + 1;
                    let foundEnd = -1;
                    while (searchPos < len) {
                        const idx = line.indexOf('$', searchPos);
                        if (idx === -1) break;
                        const escaped = line[idx - 1] === '\\';
                        const isDoubleClose = idx + 1 < len && line[idx + 1] === '$';
                        if (!escaped && !isDoubleClose && !/\s/.test(line[idx - 1])) {
                            foundEnd = idx + 1;
                            break;
                        }
                        searchPos = idx + 1;
                    }
                    if (foundEnd !== -1) {
                        const span = { start: i, end: foundEnd };
                        opaqueSpans.push(span);
                        excludedFromFg.push(span);
                        i = foundEnd;
                        continue;
                    }
                }
            }
        }
        i++;
    }

    // Links: [label](url), <https://...>, and bare URLs
    // Track link destination ranges so emphasis markers inside URLs aren't parsed as italic/bold.
    const urlSpans: TextSpan[] = [];

    // Markdown inline links [label](dest)
    i = 0;
    while (i < len) {
        if (line[i] === '\\') {
            i += 2;
            continue;
        }
        if (line[i] === '[' && (i === 0 || line[i - 1] !== '!') && !overlapsAny(i, i + 1, opaqueSpans)) {
            // Find matching closing ] allowing one level of [] or inline code
            let depth = 1;
            let j = i + 1;
            let labelEnd = -1;
            while (j < len) {
                if (line[j] === '\\') {
                    j += 2;
                    continue;
                }
                if (line[j] === '[') depth++;
                else if (line[j] === ']') {
                    depth--;
                    if (depth === 0) {
                        labelEnd = j;
                        break;
                    }
                }
                j++;
            }
            if (labelEnd !== -1 && labelEnd + 1 < len && line[labelEnd + 1] === '(') {
                let pDepth = 1;
                let k = labelEnd + 2;
                let urlEnd = -1;
                while (k < len) {
                    if (line[k] === '\\') {
                        k += 2;
                        continue;
                    }
                    if (line[k] === '(') pDepth++;
                    else if (line[k] === ')') {
                        pDepth--;
                        if (pDepth === 0) {
                            urlEnd = k + 1;
                            break;
                        }
                    }
                    k++;
                }
                if (urlEnd !== -1 && !overlapsAny(i, urlEnd, opaqueSpans)) {
                    excludedFromFg.push({ start: i, end: urlEnd });
                    if (labelEnd > i + 1) {
                        links.push({ start: i + 1, end: labelEnd });
                    }
                    urlSpans.push({ start: labelEnd + 1, end: urlEnd });
                    i = urlEnd;
                    continue;
                }
            }
        }
        i++;
    }

    // Autolinks <https://...> or <mailto:...>
    const autoLinkRegex = /<(https?:\/\/[^\s<>]+|mailto:[^\s<>]+)>/g;
    let match: RegExpExecArray | null;
    while ((match = autoLinkRegex.exec(line)) !== null) {
        const start = match.index;
        const end = start + match[0].length;
        if (!overlapsAny(start, end, opaqueSpans) && !overlapsAny(start, end, urlSpans)) {
            excludedFromFg.push({ start, end });
            links.push({ start: start + 1, end: end - 1 });
            urlSpans.push({ start, end });
        }
    }

    // Bare URLs
    const bareUrlRegex = /https?:\/\/[^\s<>"'`\]]+/g;
    while ((match = bareUrlRegex.exec(line)) !== null) {
        let start = match.index;
        let raw = match[0];
        // Strip trailing punctuation and unmatched closing parens
        while (raw.length > 0) {
            const last = raw[raw.length - 1];
            if (/[.,;:!?]/.test(last)) {
                raw = raw.slice(0, -1);
            } else if (last === ')') {
                const opens = (raw.match(/\(/g) || []).length;
                const closes = (raw.match(/\)/g) || []).length;
                if (closes > opens) {
                    raw = raw.slice(0, -1);
                } else {
                    break;
                }
            } else {
                break;
            }
        }
        const end = start + raw.length;
        if (raw.length > 8 && !overlapsAny(start, end, opaqueSpans) && !overlapsAny(start, end, urlSpans)) {
            excludedFromFg.push({ start, end });
            links.push({ start, end });
            urlSpans.push({ start, end });
        }
    }

    // Emphasis & Strikethrough (skip opaque spans and URLs)
    const noEmphasisSpans = mergeSpans([...opaqueSpans, ...urlSpans]);

    const scanDelimited = (delim: string, requireWordBoundary: boolean, target: TextSpan[], alsoTarget?: TextSpan[]) => {
        const dLen = delim.length;
        let idx = 0;
        while (idx <= len - dLen * 2) {
            if (line[idx] === '\\') {
                idx += 2;
                continue;
            }
            if (line.startsWith(delim, idx) && !overlapsAny(idx, idx + dLen, noEmphasisSpans)) {
                // Ensure we don't match a shorter delimiter when part of a longer run of the same char
                const delimChar = delim[0];
                const prevSame = idx > 0 && line[idx - 1] === delimChar;
                const nextSame = idx + dLen < len && line[idx + dLen] === delimChar;
                if (prevSame || nextSame) {
                    idx++;
                    continue;
                }
                if (requireWordBoundary && isWordChar(line[idx - 1])) {
                    idx++;
                    continue;
                }
                const afterOpen = line[idx + dLen];
                if (!afterOpen || /\s/.test(afterOpen)) {
                    idx += dLen;
                    continue;
                }

                let search = idx + dLen;
                let closeIdx = -1;
                while (search <= len - dLen) {
                    if (line[search] === '\\') {
                        search += 2;
                        continue;
                    }
                    if (line.startsWith(delim, search) && !overlapsAny(search, search + dLen, noEmphasisSpans)) {
                        const cPrevSame = line[search - 1] === delimChar;
                        const cNextSame = search + dLen < len && line[search + dLen] === delimChar;
                        const beforeClose = line[search - 1];
                        const boundaryOk = !requireWordBoundary || !isWordChar(line[search + dLen]);
                        if (!cPrevSame && !cNextSame && beforeClose && !/\s/.test(beforeClose) && boundaryOk) {
                            closeIdx = search;
                            break;
                        }
                    }
                    search++;
                }

                if (closeIdx !== -1) {
                    const innerSpan = { start: idx + dLen, end: closeIdx };
                    if (innerSpan.end > innerSpan.start) {
                        target.push(innerSpan);
                        if (alsoTarget) {
                            alsoTarget.push(innerSpan);
                        }
                    }
                    idx = closeIdx + dLen;
                    continue;
                }
            }
            idx++;
        }
    };

    scanDelimited('~~', false, strikethrough);
    scanDelimited('***', false, bold, italic);
    scanDelimited('___', true, bold, italic);
    scanDelimited('**', false, bold);
    scanDelimited('__', true, bold);
    scanDelimited('*', false, italic);
    scanDelimited('_', true, italic);

    return {
        excludedFromFg: mergeSpans(excludedFromFg),
        links,
        code,
        bold,
        italic,
        strikethrough
    };
}
