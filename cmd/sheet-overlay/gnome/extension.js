import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ModalDialog, State} from 'resource:///org/gnome/shell/ui/modalDialog.js';
import {Catalog} from './lookup.js';
import {columns, suggestion, syntax} from './format.js';
import {themes} from './themes.js';

const binding = 'toggle-sheet-overlay';
const names = Object.keys(themes);
const mono = 'font-family: monospace; font-size: 11pt;';
function box(vertical = true, spacing = 0) {
    const props = {x_expand: true, style: 'spacing: ' + spacing + 'px;'};
    // St.BoxLayout switched from vertical to orientation in Shell 48.
    if ('orientation' in St.BoxLayout.prototype)
        props.orientation = vertical ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL;
    else
        props.vertical = vertical;
    return new St.BoxLayout(props);
}

function label(text, style, markup = false) {
    const item = new St.Label({style: mono + style, x_expand: true});
    const actor = item.clutter_text;
    actor.ellipsize = Pango.EllipsizeMode.NONE;
    actor.line_wrap = true;
    actor.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
    if (markup) actor.set_markup(text);
    else item.text = text;
    return item;
}

function background(hex, blend) {
    const rgb = hex.slice(1).match(/../g).map(x => parseInt(x, 16));
    return 'rgba(' + rgb.join(',') + ',' + (100 - blend) / 100 + ')';
}

export default class Sheet extends Extension {
    enable() {
        this.settings = this.getSettings();
        this.docked = false;
        this.reset();
        this.dirty = true;
        this.status = 'Loading offline catalog…';
        Main.wm.addKeybinding(binding, this.settings, Meta.KeyBindingFlags.NONE,
            Shell.ActionMode.NORMAL | Shell.ActionMode.POPUP, () => this.toggle());
    }

    disable() {
        Main.wm.removeKeybinding(binding);
        this.monitor?.cancel();
        this.monitor = null;
        this.pending?.cancel();
        this.pending = null;
        this.dialog?.close();
        this.dialog?.destroy();
        this.dialog = this.entry = this.scroll = this.body = this.footer = this.banner = null;
        this.settings = this.db = this.result = null;
    }

    reset() {
        this.selected = this.page = 0;
        this.focus = -1;
    }

    createDialog() {
        const dialog = new ModalDialog({
            destroyOnClose: false, shellReactive: true, actionMode: Shell.ActionMode.POPUP,
            shouldFadeIn: false, shouldFadeOut: false,
        });
        this.dialog = dialog;
        dialog.buttonLayout.hide();
        const content = dialog.contentLayout;
        content.set_style('padding: 14px; spacing: 10px;');
        this.banner = new St.Label();
        this.entry = new St.Entry({hint_text: 'go for cond struct', can_focus: true, x_expand: true});
        this.entry.clutter_text.set_max_length(512);
        this.scroll = new St.ScrollView({x_expand: true, y_expand: true, overlay_scrollbars: true});
        this.scroll.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);
        this.body = box(true, 8);
        if (this.scroll.set_child) this.scroll.set_child(this.body);
        else this.scroll.add_actor(this.body);
        this.footer = new St.Label();
        for (const actor of [this.banner, this.entry, this.scroll, this.footer])
            content.add_child(actor);
        dialog.setInitialKeyFocus(this.entry.clutter_text);
        this.entry.clutter_text.connect('text-changed', () => {
            this.reset();
            this.render();
        });
        dialog.connect('captured-event', (_, event) => {
            if (event.type() !== Clutter.EventType.KEY_PRESS) return Clutter.EVENT_PROPAGATE;
            return this.key(event) ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
        });
    }

    toggle() {
        if (this.dialog && this.dialog.state !== State.CLOSED) {
            this.dialog.close();
            return;
        }
        if (Main.actionMode !== Shell.ActionMode.NORMAL) return;
        if (!this.dialog) this.createDialog();
        this.layout();
        this.render(false);
        if (this.dialog.open()) this.load();
    }

    // Watch the directory, not the old inode. Both sync commands rename atomically.
    load() {
        if (!this.monitor) {
            const dir = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_cache_dir(), 'sheet']));
            try {
                this.monitor = dir.monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
                this.monitor.connect('changed', (_, file, other) => {
                    if (!this.settings || ![file, other].some(f => f?.get_basename() === 'catalog-v1.zip')) return;
                    this.dirty = true;
                    if (this.dialog?.visible) this.load();
                });
            } catch {
                this.dirty = true; // A cache on a filesystem without monitors.
            }
        }
        if (!this.dirty || this.pending) return;
        this.dirty = false;
        const token = new Gio.Cancellable();
        this.pending = token;
        const finish = (data, error) => {
            if (this.pending !== token) return;
            this.pending = null;
            try {
                if (error) throw error;
                this.db = new Catalog(JSON.parse(data));
                this.status = '';
            } catch (e) {
                this.status = 'Run sheet-overlay sync to refresh the catalog.';
                this.dirty = true;
                console.warn('Sheet: ' + e.message);
                this.render(false);
                return;
            }
            this.render(false);
            if (this.dirty) this.load();
        };
        try {
            const executable = this.dir.get_child('sheet-overlay').get_path();
            const proc = Gio.Subprocess.new([executable, 'snapshot'],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
            proc.communicate_utf8_async(null, token, (source, task) => {
                let output;
                try {
                    const [, stdout, stderr] = source.communicate_utf8_finish(task);
                    if (!source.get_successful()) throw new Error(stderr);
                    output = stdout;
                } catch (e) {
                    finish(null, e);
                    return;
                }
                finish(output);
            });
        } catch (e) {
            finish(null, e);
        }
    }

    layout() {
        const monitor = Main.layoutManager.currentMonitor ?? Main.layoutManager.primaryMonitor;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const width = Math.min(this.docked ? 370 : 920, Math.floor(monitor.width / scale * 0.92));
        const height = Math.floor(monitor.height / scale * (this.docked ? 0.88 : 0.76));
        this.cells = Math.max(20, Math.floor((width - 44) / 9.1));
        const theme = this.settings.get_string('theme');
        const name = names.includes(theme) ? theme : 'glacier';
        this.palette = themes[name];
        const [panel, , heading, , hint, accent] = this.palette;
        const fill = background(panel, this.settings.get_int('blend'));
        const frame = this.dialog.contentLayout.get_parent();
        frame.x_align = this.docked ? Clutter.ActorAlign.END : Clutter.ActorAlign.CENTER;
        frame.set_style(`width: ${width}px; max-width: ${width}px; height: ${Math.min(height, this.docked ? height : 640)}px;
            margin: 12px; padding: 0; border: 1px solid ${heading}; border-radius: 16px; background-color: ${fill};`);
        this.banner.text = 'SHEET   ·   ' + name;
        this.banner.set_style('color: ' + hint + '; font-size: 10pt;');
        this.entry.set_style(mono + `background-color: ${heading}; color: ${accent}; padding: 10px; border-radius: 8px;`);
        this.footer.text = this.docked ? 'Alt-M float   Alt-Z focus   Esc close' :
            'Tab complete    Alt-Z focus    Alt-Q quiet    Alt-F dock    Esc close';
        this.footer.set_style('color: ' + hint + '; font-size: 10pt;');
        this.footer.visible = !this.settings.get_boolean('quiet');
    }

    adjustment() {
        return this.scroll.vadjustment ?? this.scroll.get_vscroll_bar().get_adjustment();
    }

    render(resetScroll = true) {
        const [, card, heading, text, hint, accent] = this.palette;
        const body = this.body;
        body.destroy_all_children();
        if (resetScroll) this.adjustment().value = 0;
        if (this.status) body.add_child(label(this.status, 'color: ' + hint + ';'));
        if (!this.db) return;
        const size = this.settings.get_int('max-cards');
        const cap = this.settings.get_int('suggestions') || 24;
        const fit = Math.max(3, Math.floor(this.cells / 11) * 3);
        const limit = Math.min(cap, Math.max(fit, this.selected + 1));
        const result = this.db.lookup(this.entry.get_text(), {
            selected: this.selected, page: this.page, size, limit,
        });
        this.result = result;
        this.page = result.page;
        const {choices, cards, path, note, pages} = result;
        if (this.focus >= cards.length) this.focus = -1;
        if (this.selected >= choices.length) this.selected = 0;
        if (path && (choices.length || cards.length)) {
            const pager = pages > 1 ? '   ·   ' + (this.page + 1) + '/' + pages : '';
            body.add_child(label(path + pager, 'color: ' + hint + ';'));
        }
        if (choices.length) {
            const grid = box(false, 4);
            for (const {column, start} of columns(choices, this.selected, this.cells)) {
                const col = box();
                column.forEach((c, i) => {
                    const active = start + i === this.selected;
                    const style = active ? `background-color: ${heading}; color: ${accent};` : 'color: ' + hint + ';';
                    col.add_child(label(suggestion(c, active, this.palette), style, true));
                });
                grid.add_child(col);
            }
            body.add_child(grid);
        }
        if (note) body.add_child(label(note, 'color: ' + hint + ';'));
        const pair = this.cells >= 80 && this.focus < 0 && cards.length === 2 &&
            cards[0].side && cards[0].side !== cards[1].side;
        const parent = pair ? box(false, 8) : body;
        if (pair) body.add_child(parent);
        cards.forEach((c, i) => {
            const panel = box();
            panel.set_style(`background-color: ${card}; border-radius: 8px;`);
            const title = String(this.page * size + i + 1).padStart(2, '0') + '  ' + c.name;
            panel.add_child(label(title, `background-color: ${heading}; color: ${accent}; padding: 6px 10px; font-weight: bold;`));
            if (this.focus < 0 || this.focus === i) {
                panel.add_child(label(syntax(c.syntax, this.palette, this.settings.get_boolean('color'), c.topic),
                    'color: ' + text + '; padding: 10px;', true));
            }
            parent.add_child(panel);
        });
    }

    key(event) {
        const k = event.get_key_symbol();
        const ctrl = event.get_state() & Clutter.ModifierType.CONTROL_MASK;
        const alt = event.get_state() & Clutter.ModifierType.MOD1_MASK;
        const count = this.result?.choices.length ?? 0;
        if ([Clutter.KEY_Escape, Clutter.KEY_Return, Clutter.KEY_KP_Enter].includes(k) ||
            (ctrl && [Clutter.KEY_g, Clutter.KEY_c].includes(k))) {
            this.dialog.close();
        } else if (k === Clutter.KEY_Tab || (ctrl && k === Clutter.KEY_u)) {
            const value = k === Clutter.KEY_Tab ? this.result?.choices[this.selected]?.text : '';
            if (value !== undefined) {
                this.entry.set_text(value);
                this.entry.clutter_text.set_cursor_position(-1);
            }
        } else if (k === Clutter.KEY_Down || k === Clutter.KEY_Up ||
            (ctrl && [Clutter.KEY_n, Clutter.KEY_p].includes(k))) {
            if (!count) return true;
            const down = k === Clutter.KEY_Down || k === Clutter.KEY_n;
            this.selected = (this.selected + (down ? 1 : -1) + count) % count;
            this.page = 0;
            this.render();
        } else if (ctrl && [Clutter.KEY_Right, Clutter.KEY_Left].includes(k)) {
            this.page += k === Clutter.KEY_Right ? 1 : -1;
            this.render();
        } else if ([Clutter.KEY_Page_Up, Clutter.KEY_Page_Down].includes(k) ||
            (ctrl && [Clutter.KEY_d, Clutter.KEY_b].includes(k))) {
            const adj = this.adjustment();
            const down = k === Clutter.KEY_d || k === Clutter.KEY_Page_Down;
            adj.value += adj.page_size * (down ? 0.5 : -0.5);
        } else if (alt && k === Clutter.KEY_z) {
            const n = this.result?.cards.length ?? 0;
            this.focus = this.focus + 1 < n ? this.focus + 1 : -1;
            this.render();
        } else if (alt && [Clutter.KEY_m, Clutter.KEY_f].includes(k)) {
            if (this.docked === (k === Clutter.KEY_f)) this.dialog.close();
            else {
                this.docked = !this.docked;
                this.layout();
                this.render(false);
            }
        } else if (alt && [Clutter.KEY_t, Clutter.KEY_y, Clutter.KEY_q, Clutter.KEY_c].includes(k)) {
            if (k === Clutter.KEY_q || k === Clutter.KEY_c) {
                const option = k === Clutter.KEY_q ? 'quiet' : 'color';
                this.settings.set_boolean(option, !this.settings.get_boolean(option));
            } else {
                const i = names.indexOf(this.settings.get_string('theme'));
                this.settings.set_string('theme', names[(i + (k === Clutter.KEY_t ? 1 : -1) + names.length) % names.length]);
            }
            this.layout();
            this.render(false);
        } else return false;
        return true;
    }
}
