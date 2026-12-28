// node tests/overlay.mjs < snapshot.json
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Catalog} from '../cmd/sheet-overlay/gnome/lookup.js';
import {columns, syntax, suggestion} from '../cmd/sheet-overlay/gnome/format.js';
import {themes} from '../cmd/sheet-overlay/gnome/themes.js';

const db = new Catalog(JSON.parse(readFileSync(0, 'utf8')));
const names = (q, opts) => db.lookup(q, opts).cards.map(c => c.name).join(' ');
for (const [q, want] of Object.entries({
    'go map get arr sort': 'map-get arr-sort',
    'go map g': 'map-get',
    'go arr,sort': 'arr sort',
    'go for for cond struct func': 'for cond struct',
    'rust brrw': 'borrow',
    'rust interface': 'trait',
    'linux perf stat': 'stat',
    'k logs': 'logs-latest logs-oldest logs-follow',
    'kubectl logs previous': 'logs-previous',
    'k events last': 'events-last',
    'linux journ': 'journalctl',
    'linux journalctl xe': 'journalctl-xe',
    'docker logs latest': 'logs-latest',
    'logql logs oldest': 'logs-oldest',
    'cmp go rust struct': 'go / struct rust / struct',
    'cmp go rs interface': 'go / interface rs / trait',
    'cmp go rust ownership': '',
    'bash loop': 'for while',
    'j2 loop': 'for while loop-index',
    'alloy pipeline': 'source process write',
    'cmp sql mongo group': 'sql / group mongo / group',
})) assert.equal(names(q), want, q);
assert.equal(names('linux net', {page: 1, size: 1}), 'ss');
assert.equal(names('go for cond struct func', {page: -1}), 'func');
assert.equal(names('go map', {selected: 1}), 'map-set');
assert.match(db.lookup('help').note, /golang/);
assert.doesNotMatch(db.lookup('').note, /^perf /m);
assert.match(db.lookup('go help').note, /struct/);
assert.equal(db.lookup('kubectl', {limit: 9}).choices[4].text, 'kubectl logs ');
assert.equal(db.lookup('cmp go rs struc').choices[0].text, 'cmp go rs struct ');
assert.equal(db.lookup('k events ').choices[0].text, 'k events latest ');
assert.equal(db.lookup('go ', {limit: 5}).choices.length, 5);
const choices = db.lookup('linux journ').choices;
assert(choices.some(c => c.label === 'xe'));
assert(columns(choices, 5, 16).some(c => c.start === 3));
assert(suggestion(choices[0], true, themes.glacier).includes('>journ</span>'));
const html = syntax('echo "a # b"  # note\n<b>&</b>', themes.glacier, false);
assert.equal(html.split('\n')[0], 'echo "a # b"');
assert(html.includes('&lt;b&gt;&amp;&lt;/b&gt;'));
assert.equal(Object.keys(themes).length, 26);
for (const lang of ['go', 'rust', 'c']) {
    for (const [q, want] of Object.entries({
        '2d': '2d-fixed 2d-dynamic 2d-flat',
        'slc 2d': '2d-dynamic',
        'net': 'net-dns net-addr net-cidr',
        'socket': 'socket-tcp socket-udp socket-unix',
        'tcp frame': 'tcp-frame',
        'http': 'http-get http-post http-timeout',
        'websocket read': 'ws-read',
        'kernel epoll': 'kernel-epoll',
        'cuda launch': 'gpu-launch',
        'builtin seq': 'builtin-seq',
    })) assert.equal(names(lang + ' ' + q), want, lang + ' ' + q);
    const sockets = db.lookup(lang + ' socket', {limit: 9}).choices;
    assert.deepEqual(sockets.slice(0, 3).map(c => c.label), ['tcp', 'udp', 'unix']);
    assert.equal(db.lookup(lang + ' tcp fr').choices[0].text, lang + ' tcp frame ');
}
assert.equal(names('cmp go rust 2d flat'), 'go / 2d-flat rust / 2d-flat');
assert.equal(names('cmp c rust tcp frame'), 'c / tcp-frame rust / tcp-frame');
for (const topic of db.topics) {
    const root = db.lookup(topic.Name);
    for (const item of root.choices) db.lookup(item.text);
    for (const card of topic.Cards) db.lookup(topic.Name + ' ' + card.Name);
}
const cmd = 'kubectl exec api -- ls /  # list';
assert.equal(syntax(cmd, themes.glacier, false, 'kubernetes').split('\n')[0], 'kubectl exec api -- ls /');
assert.equal(syntax('.foo // .bar', themes.glacier, false, 'kubernetes'), '.foo // .bar');
assert.match(syntax('type Name string // alias', themes.glacier, false, 'golang'), /string\n<span/);
console.log('Sheet overlay passed for', db.topics.length, 'topics');
