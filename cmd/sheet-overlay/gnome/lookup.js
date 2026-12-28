// No Shell imports. This module also runs against a real snapshot in Node tests.
function score(key, q) {
    if (key === q) return 0;
    if (!q) return 1;
    if (key.startsWith(q)) return 10 + key.length;
    const at = key.indexOf(q);
    if (at >= 0) return 101 + at + key.length;
    if (q.length < 2) return Infinity;
    let pos = 0;
    for (const letter of q) {
        pos = key.indexOf(letter, pos) + 1;
        if (!pos) return Infinity;
    }
    return 200 + pos + key.length;
}

function rank(rows, q, limit) {
    const best = [];
    for (const row of rows) {
        let value = score(row.Name.toLowerCase(), q);
        for (const alias of row.Alias ?? []) {
            const v = score(alias.toLowerCase(), q);
            value = Math.min(value, v > 1 && v < 100 ? v + 4 : v);
        }
        if (!Number.isFinite(value)) continue;
        let i = best.length;
        while (i && best[i - 1].value > value) i--;
        if (i < limit) {
            best.splice(i, 0, {row, value});
            if (best.length > limit) best.pop();
        }
    }
    return best.map(hit => hit.row);
}

// Build command families from registered aliases and ordered -ops groups.
function build(topic, names) {
    const keys = new Map(), children = new Map(), labels = new Map();
    const nested = new Set(), owner = new Map();
    const rows = topic.Cards;
    for (const c of rows) {
        for (const k of [c.Name, ...(c.Alias ?? [])])
            keys.set(k.toLowerCase(), c);
        if (c.Name.includes(' '))
            labels.set(c, c.Alias?.find(a => !a.includes(' ')) ?? c.Name);
    }
    for (const c of rows) {
        const match = /^([^-]+)-(.+)$/.exec(c.Name);
        if (match && names.get(match[1]) === topic) labels.set(c, match[2]);
        const parent = c.Name.endsWith('-ops') && keys.get(c.Name.slice(0, -4));
        if (!parent || !c.Include?.length) continue;
        nested.add(c);
        const ops = [];
        for (const member of c.Include) {
            const child = keys.get(member.toLowerCase());
            if (!child.Name.includes('-')) continue;
            ops.push({Name: child.Name.replace(/^[^-]+-/, ''), original: child});
            nested.add(child);
            owner.set(child, parent);
        }
        children.set(parent, ops);
    }
    for (const c of rows) {
        const added = new Set();
        for (const alias of c.Alias ?? []) {
            const parts = alias.split(' ');
            if (parts.length !== 2) continue;
            const [k, verb] = parts, parent = keys.get(k);
            if (!parent || parent === c || added.has(parent) || keys.has(parent.Name + '-ops'))
                continue;
            const ops = children.get(owner.get(c) ?? parent) ?? [];
            if (!owner.has(c)) ops.push({Name: verb, original: c});
            children.set(parent, ops);
            added.add(parent);
            if (c.Name === k + '-' + verb) nested.add(c);
        }
    }
    return {topic: topic.Name, keys, children, labels, rows, roots: rows.filter(row => !nested.has(row))};
}

export class Catalog {
    constructor(sections) {
        this.names = new Map();
        this.menus = new Map();
        this.topics = sections.sort((a, b) => a.Name.localeCompare(b.Name));
        for (const topic of this.topics) {
            for (const name of [topic.Name, ...(topic.Alias ?? [])])
                this.names.set(name.toLowerCase(), topic);
        }
        this.directory = this.topics.filter(t => !t.Parent).map(t => {
            const aliases = (t.Alias ?? []).filter(a => a !== t.Name).sort();
            return t.Name.padEnd(15) + aliases.join(', ');
        }).join('\n');
    }

    menu(topic) {
        if (!this.menus.has(topic)) this.menus.set(topic, build(topic, this.names));
        return this.menus.get(topic);
    }

    lookup(input, {selected = 0, page = 0, limit = 24, size = 3} = {}) {
        const choices = [], hits = [], seen = new Set(), missing = [];
        let [,lang, rest] = /^(\S*)\s*([\s\S]*)$/.exec(input.toLowerCase().trimStart());
        let topic = this.names.get(lang);
        const result = (note = '') => {
            const pages = Math.max(1, Math.ceil(hits.length / size));
            const index = ((page % pages) + pages) % pages;
            const cards = hits.slice(index * size, (index + 1) * size);
            return {choices, cards, note, page: index, pages, path: lang.toUpperCase()};
        };
        const suggest = (rows, fragment, prefix, menu) => {
            for (const row of rank(rows, fragment, limit - choices.length)) {
                const label = menu?.labels.get(row) ?? row.Name;
                const key = menu?.keys.get(label) === row ? label : row.Name;
                choices.push({label, text: prefix + key + ' ', card: row.original ?? row, fragment});
            }
        };
        const add = (menu, c, side = '') => {
            if (seen.has(c)) return;
            seen.add(c);
            if (c.Include?.length) {
                for (const key of c.Include) add(menu, menu.keys.get(key.toLowerCase()), side);
            } else {
                hits.push({name: side ? side + ' / ' + c.Name : c.Name, syntax: c.Syntax, topic: menu.topic, side});
            }
        };
        if (!lang || (['help', 'list', '--help'].includes(lang) && !rest))
            return result(this.directory);
        if (lang === 'cmp' || lang === 'compare') {
            const [a = '', b = '', ...tail] = rest.trim().split(/\s+/);
            const left = this.names.get(a), right = this.names.get(b);
            if (!left || !right) {
                suggest(this.topics, left ? b : a, left ? 'cmp ' + a + ' ' : 'cmp ');
                return result('cmp go rust struct');
            }
            if (left === right) return result('Choose different topics');
            const x = this.menu(left), y = this.menu(right), key = tail.join(' ');
            if (!x.keys.has(key) || !y.keys.has(key)) {
                const common = [...x.keys.keys()].filter(k => y.keys.has(k)).sort();
                suggest(common.map(Name => ({Name})), key, 'cmp ' + a + ' ' + b + ' ');
                return result(key ? 'No shared match · Tab to complete' : 'Choose a shared key');
            }
            add(x, x.keys.get(key), a);
            add(y, y.keys.get(key), b);
            return result();
        }
        if (!topic) {
            suggest(this.topics, lang, '');
            return result('Choose a topic');
        }
        const child = /^(\S+)\s+(.*)$/.exec(rest);
        if (child && this.names.get(child[1])?.Parent === topic.Name) {
            topic = this.names.get(child[1]);
            lang += ' ' + child[1];
            rest = child[2];
        }
        const menu = this.menu(topic);
        const {keys, rows, roots, children} = menu;
        if (rest.trimEnd() === 'help') {
            const tools = this.topics.filter(t => t.Parent === topic.Name).map(t => t.Name);
            return result((tools.length ? 'Tools · ' + tools.join('  ') + '\n' : '') +
                rows.map(c => c.Name).join('   '));
        }
        const full = keys.get(rest.trimEnd());
        if (full?.Name.includes(' ') && menu.labels.has(full)) {
            add(menu, full);
            return result();
        }
        const words = [...rest.matchAll(/[^,\s]+/g)];
        const prefix = word => lang + ' ' + rest.slice(0, word.index);
        const preview = () => {
            if (!choices.length) return false;
            add(menu, choices[selected % choices.length].card);
            return true;
        };
        const ops = (k, fragment, start) => {
            const list = children.get(keys.get(k));
            if (!list) return;
            const offset = choices.length;
            suggest(list, fragment, start);
            for (const choice of choices.slice(offset)) {
                if (keys.get(k + ' ' + choice.label) !== choice.card)
                    choice.text = start.replace(/[^,\s]+\s+$/, '') + choice.card.Name + ' ';
            }
        };
        const trailing = /[,\s]$/.test(rest);
        for (let i = 0; i < words.length; i++) {
            const word = words[i], next = words[i + 1], k = word[0], exact = keys.get(k);
            const pair = next && !rest.slice(word.index, next.index).includes(',');
            if (pair && keys.has(k + ' ' + next[0])) {
                add(menu, keys.get(k + ' ' + next[0]));
                i++;
                continue;
            }
            if (pair && i + 2 === words.length && !trailing &&
                (!keys.has(next[0]) || next[0].length === 1)) {
                ops(k, next[0], prefix(next));
                if (preview()) {
                    i++;
                    continue;
                }
            }
            if (i + 1 === words.length && !trailing) {
                if (children.has(exact)) {
                    ops(k, '', prefix(word) + k + ' ');
                    if (!selected || !preview()) add(menu, exact);
                } else {
                    suggest(rows, k, prefix(word), menu);
                    const first = choices[0];
                    if (first && k.length >= 2 && children.has(first.card) && first.label.startsWith(k)) {
                        choices.length = 1;
                        ops(first.label, '', first.text);
                    }
                    if (!preview()) missing.push(k);
                }
            } else if (exact) add(menu, exact);
            else missing.push(k);
        }
        if (!words.length || trailing) {
            const start = lang + ' ' + rest;
            if (words.length && !/,\s*$/.test(rest)) ops(words.at(-1)[0], '', start);
            if (!choices.length) suggest(roots, '', start, menu);
        }
        const response = result(missing.length ? 'Unknown: ' + missing.join(', ') : '');
        if (words.length && choices[0]?.fragment === '') response.path += ' / ' + words[0][0];
        return response;
    }
}
