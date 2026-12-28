// Only trusted colors enter markup. Escape every character from the catalog.
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const tint = (s, color) => '<span foreground="' + color + '">' + escape(s) + '</span>';

export function suggestion(choice, active, palette) {
    const {label, fragment} = choice;
    const offset = fragment ? label.toLowerCase().indexOf(fragment) : -1;
    const prefix = active ? '›' : ' ';
    if (offset < 0) return prefix + escape(label);
    const end = offset + fragment.length;
    return prefix + escape(label.slice(0, offset)) + tint(label.slice(offset, end), palette[8]) +
        escape(label.slice(end));
}

const slash = new Set(['golang', 'rust', 'c', 'cpp', 'javascript', 'nodejs', 'terraform',
    'alloy', 'bevy', 'wgpu', 'tokio', 'mongodb']);
export function syntax(source, palette, color, topic) {
    const [, , , , hint, , keyword, string, literal] = palette;
    // Lightweight highlighting for display only. Quoted comment markers stay inline.
    const tokens = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`|(?:^|\s)(?:#|\/\/|--)(?=\s)|\b(?:let|mut|fn|struct|type|func|for|while|if|else|in|range|var|const|match|return|impl|async|await|def|class|select|from|where|true|false)\b|\b\d+(?:\.\d+)?\b|--?[a-z][\w-]*/gi;
    return source.trimEnd().split('\n').map(line => {
        let out = '', offset = 0;
        for (const found of line.matchAll(tokens)) {
            const token = found[0];
            out += escape(line.slice(offset, found.index));
            const marker = token.trim();
            if (marker === '#' || (marker === '//' && slash.has(topic)) ||
                (marker === '--' && ['postgres', 'sheet'].includes(topic))) {
                const note = line.slice(found.index).trimStart();
                return (out.trim() ? out.trimEnd() + '\n' : out) + tint(note, hint);
            }
            const tone = /^['"`]/.test(token) ? string : /^[-\d]/.test(token) ? literal : keyword;
            out += color ? tint(token, tone) : escape(token);
            offset = found.index + token.length;
        }
        return out + escape(line.slice(offset));
    }).join('\n');
}

// Never clip a shared prefix. Page complete columns as the selection moves.
export function columns(choices, selected, width) {
    let visible = [], used = 0;
    for (let start = 0; start < choices.length; start += 3) {
        const column = choices.slice(start, start + 3);
        const need = Math.max(...column.map(c => Array.from(c.label).length)) + 2;
        if (used && used + need > width) {
            if (selected < start) break;
            visible = [];
            used = 0;
        }
        visible.push({column, start});
        used += need;
    }
    return visible;
}
